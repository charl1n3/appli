// Traduction des recettes en anglais vers le français, avec conversion des mesures américaines
// (cups, oz, lb, °F, inches) en mesures françaises (g, ml, °C, cm).
import { parseNumber } from './ingredients.js';

// ---------- Détection de l'anglais ----------
const EN_WORDS = /\b(the|and|with|until|add|cups?|tablespoons?|teaspoons?|tbsp|tsp|bake|stir|mix|into|large|chopped|minced|oven|preheat|whisk|pinch|salt|pepper|sugar|flour|butter|eggs?|then|about|or|of|to|in|for|your|this|is)\b/gi;
const FR_WORDS = /\b(le|la|les|et|avec|dans|jusqu|ajouter|ajoutez|cuill[eè]re|cuire|m[ée]langer|des|du|une|pour|four|beurre|farine|sucre|sel|poivre|œufs?|oeufs?|puis|est|sur|au|aux|en)\b/gi;

export function isEnglish(text) {
  const t = String(text || '');
  const en = (t.match(EN_WORDS) || []).length;
  const fr = (t.match(FR_WORDS) || []).length;
  return en >= 3 && en > fr * 1.5;
}

// ---------- Conversion des unités ----------
const QTY = '(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])';
const RANGE = '(?:\\s*(?:-|–|to)\\s*(\\d+(?:[.,]\\d+)?|\\d+\\/\\d+))?';

// [regex de l'unité anglaise, unité française, facteur] ; facteur null = cas particulier (cup)
const EN_UNITS = [
  ['cups?|c\\.', 'cup', null],
  ['tablespoons?|tbsps?\\.?|tbs\\.?|T', 'c. à soupe', 1],
  ['teaspoons?|tsps?\\.?|t', 'c. à café', 1],
  ['fl\\.?\\s?oz\\.?|fluid ounces?', 'ml', 29.57],
  ['ounces?|oz\\.?', 'g', 28.35],
  ['pounds?|lbs?\\.?', 'g', 453.6],
  ['quarts?|qts?\\.?', 'ml', 946],
  ['pints?|pts?\\.?', 'ml', 473],
  ['sticks?', 'g', 113],
  ['kilograms?|kgs?', 'kg', 1],
  ['grams?|g', 'g', 1],
  ['milliliters?|millilitres?|ml', 'ml', 1],
  ['liters?|litres?|l', 'l', 1],
  ['cloves?', 'gousse', 1],
  ['pinch(?:es)?', 'pincée', 1],
  ['dash(?:es)?', 'trait', 1],
  ['cans?|tins?', 'boîte', 1],
  ['slices?', 'tranche', 1],
  ['bunch(?:es)?', 'botte', 1],
  ['sprigs?', 'brin', 1],
  ['handfuls?', 'poignée', 1],
  ['packages?|pkgs?\\.?|packets?', 'paquet', 1],
  ['jars?', 'pot', 1],
];
const EN_UNIT_RE = EN_UNITS.map(([re]) => re).join('|');
const EN_LINE = new RegExp(`^${QTY}${RANGE}\\s*(?:\\(([^)]*)\\)\\s*)?(?:(${EN_UNIT_RE})(?=[\\s.,]|$)\\.?)?\\s*(?:of\\s+)?(.*)$`, 'i');

// Poids d'une cup (≈ 240 ml) selon l'ingrédient ; les liquides restent en ml.
const LIQUIDS = /milk|water|broth|stock|cream(?!\s*cheese)|juice|oil|wine|vinegar|sauce|coffee|tea\b|beer|buttermilk/i;
const CUP_GRAMS = [
  ['powdered sugar|icing sugar|confectioners', 120], ['brown sugar', 220], ['sugar', 200],
  ['almond flour|almond meal', 96], ['flour', 125], ['cornstarch|corn starch', 128], ['cocoa', 85],
  ['peanut butter', 250], ['butter', 227], ['oats', 90], ['quinoa', 170], ['rice', 185], ['lentils', 190],
  ['chocolate chips|chips', 170], ['parmesan', 100], ['cheese', 110], ['almonds', 140], ['walnuts', 120],
  ['pecans', 110], ['nuts', 130], ['honey', 340], ['maple syrup', 320], ['syrup', 330], ['yogurt|yoghurt', 245],
  ['sour cream', 240], ['blueberries|berries', 150], ['raspberries', 125], ['strawberries', 150],
  ['spinach', 30], ['breadcrumbs|bread crumbs|panko', 110], ['coconut', 80], ['raisins', 150],
  ['chickpeas', 165], ['beans', 180], ['corn', 165], ['peas', 145], ['pasta', 100], ['cream cheese', 230],
];

const round5 = (v) => (v >= 20 ? Math.round(v / 5) * 5 : Math.round(v * 10) / 10);

/** "2 cups all-purpose flour" → { qty: 250, unit: 'g', name: 'all-purpose flour' } (nom encore en anglais) */
export function convertEnglishIngredient(line) {
  const text = String(line || '').replace(/^[\s•\-–*·]+/, '').trim();
  const m = text.match(EN_LINE);
  if (!m || parseNumber(m[1]) == null) return { qty: null, qty2: null, unit: '', name: text };
  let qty = parseNumber(m[1]);
  let qty2 = m[2] ? parseNumber(m[2]) : null;
  let name = (m[5] || '').replace(/^\([^)]*\)\s*/, '').replace(/^of\s+/i, '').trim();
  // « 1 (14 oz) can » : on garde le poids de la boîte, converti
  const pack = (m[3] || '').match(/^\s*([\d.]+)\s*-?\s*(oz|ounces?|g|ml)\b/i);
  if (pack && (!m[4] || /^(?:cans?|tins?|packages?|pkgs?|packets?|jars?)\.?$/i.test(m[4]))) name += ` (${/^o/i.test(pack[2]) ? Math.round((pack[1] * 28.35) / 5) * 5 : pack[1]} ${/ml/i.test(pack[2]) ? 'ml' : 'g'})`;
  if (!m[4]) return { qty, qty2, unit: '', name };
  const def = EN_UNITS.find(([re]) => new RegExp(`^(?:${re})\\.?$`, m[4] === 'T' || m[4] === 't' ? '' : 'i').test(m[4]));
  if (!def) return { qty, qty2, unit: '', name };
  let [, unit, factor] = def;
  if (unit === 'cup') {
    if (LIQUIDS.test(name)) { unit = 'ml'; factor = 240; } else {
      const g = CUP_GRAMS.find(([re]) => new RegExp(re, 'i').test(name));
      if (g) { unit = 'g'; factor = g[1]; } else { unit = 'ml'; factor = 240; }
    }
  }
  qty = factor === 1 ? qty : round5(qty * factor);
  if (qty2 != null) qty2 = factor === 1 ? qty2 : round5(qty2 * factor);
  return { qty, qty2, unit, name };
}

const toC = (f) => `${Math.round(((f - 32) * 5) / 9 / 10) * 10} °C`;
const cm = (inch) => {
  const v = inch * 2.54;
  return `${String(v >= 3 ? Math.round(v) : Math.round(v * 2) / 2).replace('.', ',')} cm`;
};

/** Convertit les mesures dans un texte libre (étapes) : °F → °C, inches → cm, cups/oz/lb → ml/g. */
export function convertEnglishText(text) {
  return String(text || '')
    .replace(/(\d{3})\s*(?:°|º|degrees?\s*)\s*F(?:ahrenheit)?\b/gi, (_, f) => toC(f))
    .replace(/(\d{3})\s?F\b/g, (_, f) => toC(f))
    .replace(/(\d+)\s*[x×]\s*(\d+)[- ]?(?:inch(?:es)?|in\.|″|")/gi, (_, a, b) => `${Math.round(a * 2.54)} x ${Math.round(b * 2.54)} cm`)
    .replace(new RegExp(`${QTY}[- ]?(?:inch(?:es)?|in\\.|″)(?![a-z])`, 'gi'), (all, q) => (parseNumber(q) == null ? all : cm(parseNumber(q))))
    .replace(new RegExp(`${QTY}\\s*(cups?|ounces?|oz|pounds?|lbs?)\\b`, 'gi'), (all, q, u) => {
      const v = parseNumber(q);
      if (v == null) return all;
      if (/cup/i.test(u)) return `${round5(v * 240)} ml`;
      if (/oz|ounce/i.test(u)) return `${round5(v * 28.35)} g`;
      return `${round5(v * 453.6)} g`;
    });
}

// ---------- Services de traduction ----------
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé')), ms))]);

// 1. Traducteur intégré au navigateur (Chrome récent sur ordinateur) : rien n'est envoyé sur Internet.
async function browserTranslate(lines) {
  if (!('Translator' in self)) throw new Error('indisponible');
  const opts = { sourceLanguage: 'en', targetLanguage: 'fr' };
  // Seulement si le modèle de traduction est déjà installé (sinon téléchargement long)
  if ((await withTimeout(self.Translator.availability(opts), 2000)) !== 'available') throw new Error('indisponible');
  const t = await withTimeout(self.Translator.create(opts), 4000);
  return withTimeout(Promise.all(lines.map((l) => (l.trim() ? t.translate(l) : ''))), 10000);
}

// 2. Google Traduction (service gratuit, sans clé)
async function googleTranslate(lines) {
  const out = [];
  // Paquets de lignes pour rester sous la longueur maximale d'une adresse
  const chunks = [];
  let cur = [];
  for (const l of lines) {
    if (cur.length && (cur.join('\n') + '\n' + l).length > 1500) { chunks.push(cur); cur = []; }
    cur.push(l);
  }
  if (cur.length) chunks.push(cur);
  for (const chunk of chunks) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&q=${encodeURIComponent(chunk.join('\n'))}`;
    const res = await withTimeout(fetch(url), 10000);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const parts = (data[0] || []).map((s) => s[0]).join('').split('\n');
    if (parts.length !== chunk.length) {
      // Découpage différent : on traduit ligne par ligne
      for (const l of chunk) out.push(l.trim() ? (await googleTranslate([l]))[0] : '');
    } else out.push(...parts);
  }
  return out;
}

// 3. MyMemory (service gratuit de secours, limité à quelques milliers de caractères par jour)
async function myMemoryTranslate(lines) {
  return Promise.all(lines.map(async (l) => {
    if (!l.trim()) return '';
    const res = await withTimeout(fetch(`https://api.mymemory.translated.net/get?langpair=en|fr&q=${encodeURIComponent(l.slice(0, 480))}`), 10000);
    const data = await res.json();
    if (data.responseStatus !== 200) throw new Error(data.responseDetails || 'Erreur MyMemory');
    return data.responseData.translatedText;
  }));
}

export async function translateLines(lines) {
  let lastError;
  for (const fn of [browserTranslate, googleTranslate, myMemoryTranslate]) {
    try { return await fn(lines); } catch (e) { lastError = e; }
  }
  throw lastError || new Error('Traduction impossible');
}

// ---------- Traduction d'une recette complète ----------
const lowerFirst = (s) => (s && !/^[A-ZÀ-Ý]{2}/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * { title, ingredientLines: [texte anglais], steps: [texte anglais] }
 * → { title, ingredients: [{qty, qty2, unit, name}], steps }
 */
export async function translateRecipe({ title = '', ingredientLines = [], steps = [] }) {
  const ings = ingredientLines.map(convertEnglishIngredient);
  const stepTexts = steps.map(convertEnglishText);
  const lines = [title, ...ings.map((i) => i.name), ...stepTexts].map((l) => String(l || '').replace(/\n/g, ' '));
  const tr = await translateLines(lines);
  return {
    title: tr[0] || title,
    ingredients: ings.map((ing, k) => ({ ...ing, name: lowerFirst((tr[1 + k] || ing.name).trim()) })),
    steps: stepTexts.map((s, k) => (tr[1 + ings.length + k] || s).trim()),
  };
}
