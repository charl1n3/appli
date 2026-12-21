// Carnet partagé : synchronisation des recettes entre plusieurs téléphones via Firestore (API REST).
// Chaque carnet est identifié par un code secret ; les recettes sont stockées dans carnets/{code}/recettes/{id}.
import { FIREBASE } from './config.js';
import { state, save } from './store.js';

export const carnetConfigured = () => !!FIREBASE.projectId;

const host = () => FIREBASE.host || 'https://firestore.googleapis.com';
const root = () => `${host()}/v1/projects/${FIREBASE.projectId}/databases/(default)/documents`;
const docName = (path) => `projects/${FIREBASE.projectId}/databases/(default)/documents/${path}`;
const withKey = (url) => (FIREBASE.apiKey ? `${url}${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(FIREBASE.apiKey)}` : url);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(withKey(root() + path), {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `Erreur ${res.status}`;
    try { msg = (await res.json()).error?.message || msg; } catch { /* réponse non JSON */ }
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return res.json();
}
const commit = (writes) => api(':commit', { method: 'POST', body: { writes } });
const serverTime = (field) => ({ fieldPath: field, setToServerValue: 'REQUEST_TIME' });

// ---------- Code du carnet ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I pour éviter les confusions
export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
export const normalizeCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12).replace(/(.{4})(?=.)/g, '$1-');

// ---------- Création / adhésion ----------
function setCarnet(c) {
  state.carnet = { lastSync: null, pendingDeletes: [], lastSyncAt: null, lastError: null, ...c };
  save('carnet');
}

export async function createCarnet(name, pseudo) {
  const code = newCode();
  await commit([{
    update: { name: docName(`carnets/${code}/meta/info`), fields: { name: { stringValue: name }, createdBy: { stringValue: pseudo } } },
    updateTransforms: [serverTime('createdAt')],
  }]);
  setCarnet({ code, name, pseudo });
  return code;
}

export async function joinCarnet(rawCode, pseudo) {
  const code = normalizeCode(rawCode);
  if (code.length !== 14) throw new Error('Le code doit contenir 12 lettres ou chiffres.');
  let info;
  try {
    info = await api(`/carnets/${code}/meta/info`);
  } catch (e) {
    if (e.status === 404) throw new Error('Aucun carnet ne correspond à ce code. Vérifie-le.');
    throw e;
  }
  setCarnet({ code, name: info.fields?.name?.stringValue || 'Carnet partagé', pseudo });
  await sync();
}

/** Quitte le carnet. keep = garder une copie personnelle des recettes du carnet. */
export function leaveCarnet({ keep = true } = {}) {
  if (keep) {
    for (const r of state.recipes) if (r.carnet) unlink(r);
  } else {
    state.recipes = state.recipes.filter((r) => !r.carnet);
  }
  state.carnet = null;
  save('recipes');
  save('carnet');
}

function unlink(r) {
  delete r.carnet; delete r.dirty; delete r.syncedAt; delete r.author; delete r.editor;
}

// ---------- Partager / retirer une recette ----------
export function shareRecipe(r) {
  if (!state.carnet) return;
  r.carnet = true;
  r.author = r.author || state.carnet.pseudo;
  r.editor = state.carnet.pseudo;
  r.dirty = Date.now();
  save('recipes');
  scheduleSync();
}

export function unshareRecipe(r) {
  if (!state.carnet || !r.carnet) return;
  state.carnet.pendingDeletes.push(r.id);
  unlink(r);
  save('recipes');
  save('carnet');
  scheduleSync();
}

// ---------- Synchronisation ----------
const SYNCED_OUT = ['favorite', 'dirty', 'syncedAt', 'carnet', 'author', 'editor'];

function recipeWrite(r) {
  const data = { ...r };
  SYNCED_OUT.forEach((k) => delete data[k]);
  let json = JSON.stringify(data);
  if (json.length > 850000) json = JSON.stringify({ ...data, image: '' }); // photo trop lourde pour être partagée
  return {
    update: {
      name: docName(`carnets/${state.carnet.code}/recettes/${r.id}`),
      fields: {
        json: { stringValue: json },
        author: { stringValue: r.author || state.carnet.pseudo },
        editor: { stringValue: r.editor || state.carnet.pseudo },
        deleted: { booleanValue: false },
      },
    },
    updateTransforms: [serverTime('updatedAt')],
  };
}

const tombstone = (id) => ({
  update: {
    name: docName(`carnets/${state.carnet.code}/recettes/${id}`),
    fields: { deleted: { booleanValue: true }, editor: { stringValue: state.carnet.pseudo } },
  },
  updateTransforms: [serverTime('updatedAt')],
});

let running = null;
let timer = null;

export function scheduleSync(delay = 1200) {
  clearTimeout(timer);
  timer = setTimeout(() => sync(), delay);
}

export function sync() {
  if (!state.carnet || !carnetConfigured()) return Promise.resolve({ changed: 0 });
  if (running) return running;
  running = doSync()
    .then((res) => {
      state.carnet.lastError = null;
      return res;
    })
    .catch((e) => {
      if (state.carnet) state.carnet.lastError = navigator.onLine === false ? 'Hors connexion' : e.message;
      return { changed: 0, error: e };
    })
    .finally(() => {
      running = null;
      if (state.carnet) { state.carnet.lastSyncAt = Date.now(); save('carnet'); }
      window.dispatchEvent(new CustomEvent('carnet-sync'));
    });
  return running;
}

async function doSync() {
  const c = state.carnet;
  const code = c.code;

  // 1. Envoi des changements locaux
  const dirty = state.recipes.filter((r) => r.carnet && r.dirty).map((r) => [r, r.dirty]);
  const deletes = [...c.pendingDeletes];
  const writes = [...dirty.map(([r]) => recipeWrite(r)), ...deletes.map(tombstone)];
  for (let i = 0; i < writes.length; i += 10) await commit(writes.slice(i, i + 10));
  for (const [r, version] of dirty) if (r.dirty === version) delete r.dirty;
  c.pendingDeletes = c.pendingDeletes.filter((id) => !deletes.includes(id));

  // 2. Réception des changements des autres (uniquement ce qui a changé depuis la dernière fois)
  const rows = await api(`/carnets/${code}:runQuery`, {
    method: 'POST',
    body: {
      structuredQuery: {
        from: [{ collectionId: 'recettes' }],
        where: { fieldFilter: { field: { fieldPath: 'updatedAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: c.lastSync || '1970-01-01T00:00:00Z' } } },
        orderBy: [{ field: { fieldPath: 'updatedAt' } }],
      },
    },
  });
  if (state.carnet?.code !== code) return { changed: 0 }; // carnet quitté pendant la synchro

  let changed = 0;
  let maxTime = c.lastSync;
  for (const row of rows) {
    const d = row.document;
    if (!d) continue;
    const id = d.name.split('/').pop();
    const f = d.fields || {};
    const updatedAt = f.updatedAt?.timestampValue;
    if (updatedAt && (!maxTime || updatedAt > maxTime)) maxTime = updatedAt;
    const i = state.recipes.findIndex((r) => r.id === id);
    const local = i >= 0 ? state.recipes[i] : null;
    if (local?.dirty) continue; // modification locale pas encore envoyée : elle passera au prochain tour
    if (f.deleted?.booleanValue) {
      if (local?.carnet) { state.recipes.splice(i, 1); changed++; }
      continue;
    }
    if (local && local.syncedAt === updatedAt) continue;
    let data;
    try { data = JSON.parse(f.json?.stringValue || '{}'); } catch { continue; }
    const recipe = {
      ...data, id, carnet: true, builtin: false,
      author: f.author?.stringValue || '', editor: f.editor?.stringValue || '',
      syncedAt: updatedAt, favorite: local?.favorite || false,
    };
    if (local) state.recipes[i] = recipe; else state.recipes.unshift(recipe);
    changed++;
  }
  c.lastSync = maxTime;
  save('recipes');
  return { changed };
}

export const carnetRecipes = () => state.recipes.filter((r) => r.carnet);
export const carnetMembers = () => {
  const names = new Set(carnetRecipes().map((r) => r.author).filter(Boolean));
  if (state.carnet?.pseudo) names.add(state.carnet.pseudo);
  return [...names];
};
