// Stockage local sur le téléphone (IndexedDB) : aucune donnée ne part sur Internet.
import { BUILTIN_RECIPES } from './data.js';
import { parseIngredient } from './ingredients.js';
import { kcalInfo, LIGHT_KCAL } from './nutrition.js';

const DB_NAME = 'mes-recettes';
const STORE = 'kv';
let dbPromise;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function idb(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}
const idbGet = (key) => idb('readonly', (s) => s.get(key));
const idbSet = (key, value) => idb('readwrite', (s) => s.put(value, key));

export const DEFAULT_SETTINGS = {
  persons: 4,
  diets: [],
  proxy: '',
  publicProxy: true,
  autoTranslate: true,
  pseudo: '',
};

const DEFAULT_MENU = () => ({
  startDate: mondayOf(new Date()).toISOString().slice(0, 10),
  persons: null,
  meals: { matin: false, midi: true, gouter: false, soir: true },
  courses: { entree: false, plat: true, dessert: false },
  diets: null,
  onlyMine: false,
  slots: {},
});

export function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return d;
}

export const state = {
  recipes: [],
  shopping: [],
  menu: DEFAULT_MENU(),
  settings: { ...DEFAULT_SETTINGS },
  draft: null, // recette en cours d'import, pas encore enregistrée
  carnet: null, // carnet partagé rejoint : { code, name, pseudo, lastSync, pendingDeletes }
};

const builtins = BUILTIN_RECIPES.map((r) => ({
  ...r,
  ingredients: r.ingredients.map(parseIngredient),
}));

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export async function loadState() {
  try {
    const [recipes, shopping, menu, settings, carnet] = await Promise.all(
      ['recipes', 'shopping', 'menu', 'settings', 'carnet'].map(idbGet),
    );
    state.recipes = Array.isArray(recipes) ? recipes : [];
    state.shopping = Array.isArray(shopping) ? shopping : [];
    state.menu = menu ? { ...DEFAULT_MENU(), ...menu } : DEFAULT_MENU();
    state.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    state.carnet = carnet || null;
  } catch (e) {
    console.error('Lecture du stockage impossible', e);
  }
  // Demande au navigateur de ne pas effacer les données (surtout utile sur iPhone).
  navigator.storage?.persist?.().catch(() => {});
}

const timers = {};
export function save(key) {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(() => {
    idbSet(key, JSON.parse(JSON.stringify(state[key]))).catch((e) => {
      console.error(e);
      window.dispatchEvent(new CustomEvent('toast', { detail: '⚠️ Enregistrement impossible : stockage plein ?' }));
    });
  }, 150);
}

// ---------- Recettes ----------
export const allRecipes = () => [...state.recipes, ...builtins];
export const builtinRecipes = () => builtins;
export const getRecipe = (id) => state.recipes.find((r) => r.id === id) || builtins.find((r) => r.id === id) || null;

export function saveRecipe(recipe) {
  const now = Date.now();
  if (!recipe.id || recipe.builtin) {
    recipe = { ...recipe, id: uid(), builtin: false, createdAt: now };
    state.recipes.unshift(recipe);
  } else {
    const i = state.recipes.findIndex((r) => r.id === recipe.id);
    recipe.updatedAt = now;
    if (recipe.carnet && state.carnet) {
      recipe.dirty = now; // à envoyer au carnet partagé
      recipe.editor = state.carnet.pseudo;
    }
    if (i >= 0) state.recipes[i] = recipe; else state.recipes.unshift(recipe);
  }
  save('recipes');
  if (recipe.carnet) window.dispatchEvent(new CustomEvent('carnet-dirty'));
  return recipe;
}

export function deleteRecipe(id) {
  const r = state.recipes.find((x) => x.id === id);
  state.recipes = state.recipes.filter((x) => x.id !== id);
  save('recipes');
  if (r?.carnet && state.carnet) {
    state.carnet.pendingDeletes.push(id); // supprimée aussi pour les autres membres
    save('carnet');
    window.dispatchEvent(new CustomEvent('carnet-dirty'));
  }
}

export const totalTime = (r) => (+r.prepTime || 0) + (+r.cookTime || 0);
export const recipeTags = (r) => {
  const t = [...(r.tags || [])];
  const tt = totalTime(r);
  if (tt > 0 && tt <= 30 && !t.includes('rapide')) t.push('rapide');
  const k = kcalInfo(r);
  if (k && k.perPortion <= LIGHT_KCAL && !t.includes('leger')) t.push('leger');
  return t;
};
export const matchesDiets = (r, diets) => {
  const t = recipeTags(r);
  return (diets || []).every((d) => t.includes(d));
};

// ---------- Sauvegarde / restauration ----------
export function exportData() {
  return {
    app: 'mes-recettes', version: 1, exportedAt: new Date().toISOString(),
    recipes: state.recipes, shopping: state.shopping, menu: state.menu, settings: state.settings,
  };
}

export function importData(data, { merge = true } = {}) {
  if (!data || !Array.isArray(data.recipes)) throw new Error('Fichier de sauvegarde invalide');
  if (merge) {
    const ids = new Set(state.recipes.map((r) => r.id));
    for (const r of data.recipes) if (!ids.has(r.id)) state.recipes.push(r);
  } else {
    state.recipes = data.recipes;
    if (Array.isArray(data.shopping)) state.shopping = data.shopping;
    if (data.menu) state.menu = { ...DEFAULT_MENU(), ...data.menu };
    if (data.settings) state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
  }
  ['recipes', 'shopping', 'menu', 'settings'].forEach(save);
  return data.recipes.length;
}

export function resetMenu() {
  state.menu = DEFAULT_MENU();
  save('menu');
}
