// Analyse des ingrédients ("200 g de farine"), mise à l'échelle et regroupement pour la liste de courses.

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

// fam : famille utilisée pour additionner. f : facteur vers l'unité de base (g ou ml).
const UNITS = [
  { u: 'kg', fam: 'mass', f: 1000, re: 'kg|kilos?|kilogrammes?' },
  { u: 'g', fam: 'mass', f: 1, re: 'g|gr|grs|grammes?' },
  { u: 'mg', fam: 'mass', f: 0.001, re: 'mg' },
  { u: 'l', fam: 'vol', f: 1000, re: 'l|litres?' },
  { u: 'dl', fam: 'vol', f: 100, re: 'dl' },
  { u: 'cl', fam: 'vol', f: 10, re: 'cl' },
  { u: 'ml', fam: 'vol', f: 1, re: 'ml' },
  { u: 'c. à soupe', fam: 'cas', re: 'c\\.?\\s?à\\.?\\s?s(?:oupe)?\\.?|cuill?(?:è|e)re?s?\\s+à\\s+soupe|cuil\\.?\\s?à\\s?s(?:oupe)?\\.?|càs|cas|cs|c\\.s\\.?|tbsp' },
  { u: 'c. à café', fam: 'cac', re: 'c\\.?\\s?à\\.?\\s?c(?:afé)?\\.?|cuill?(?:è|e)re?s?\\s+à\\s+café|cuil\\.?\\s?à\\s?c(?:afé)?\\.?|càc|cac|cc|c\\.c\\.?|tsp' },
  ...['pincée', 'sachet', 'tranche', 'gousse', 'boîte', 'verre', 'tasse', 'brin', 'feuille', 'botte', 'bouquet',
    'poignée', 'filet', 'pot', 'cube', 'branche', 'pavé', 'dos', 'cuisse', 'tablette', 'paquet', 'bol', 'barquette',
    'boule', 'rouleau', 'zeste', 'trait', 'noisette', 'carré', 'brique', 'bocal', 'tige', 'escalope', 'filet']
    .filter((v, i, a) => a.indexOf(v) === i)
    .map((u) => ({ u, fam: 'u:' + u, re: u.replace('î', '[îi]').replace('é', '[ée]') + '(?:s|x)?' })),
  { u: 'morceau', fam: 'u:morceau', re: 'morceaux?' },
];

const QTY = '(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])';
const RANGE = '(?:\\s*(?:-|–|à)\\s*(\\d+(?:[.,]\\d+)?))?';
const UNIT_RE = UNITS.map((x) => x.re).join('|');
const LINE_RE = new RegExp(`^${QTY}${RANGE}\\s*(?:(${UNIT_RE})(?=[\\s.,]|$)\\.?)?\\s*(?:de\\s+|d['’]\\s*)?(.*)$`, 'i');
const AFTER_RE = new RegExp(`^(.+?)\\s*[:–-]\\s*${QTY}\\s*(?:(${UNIT_RE})(?=[\\s.,]|$)\\.?)?\\s*$`, 'i');

export function parseNumber(s) {
  if (!s) return null;
  s = s.trim();
  if (FRACTIONS[s] != null) return FRACTIONS[s];
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return +m[1] + m[2] / m[3];
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return m[2] > 0 ? m[1] / m[2] : null;
  m = s.match(/^(\d+(?:[.,]\d+)?)\s*([½¼¾⅓⅔⅛])?$/);
  if (m) return parseFloat(m[1].replace(',', '.')) + (m[2] ? FRACTIONS[m[2]] : 0);
  return null;
}

function unitFor(raw) {
  if (!raw) return null;
  const r = raw.toLowerCase();
  return UNITS.find((x) => new RegExp(`^(?:${x.re})\\.?$`, 'i').test(r)) || null;
}

const cleanLine = (line) => line
  .replace(/^[\s•\-–—*·▪◦►✓✔✅👉➡️→]+/u, '')
  .replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')
  .replace(/\s+/g, ' ')
  .trim();

/** "200 g de farine" → { qty: 200, qty2: null, unit: 'g', name: 'farine' } */
export function parseIngredient(line) {
  const text = cleanLine(String(line || ''));
  if (!text) return null;
  let m = text.match(LINE_RE);
  if (m) {
    const qty = parseNumber(m[1]);
    const unit = unitFor(m[3]);
    const name = (m[4] || '').trim();
    if (qty != null && (name || unit)) {
      return { qty, qty2: m[2] ? parseNumber(m[2]) : null, unit: unit ? unit.u : '', name: name || '' };
    }
  }
  m = text.match(AFTER_RE);
  if (m) {
    const qty = parseNumber(m[2]);
    if (qty != null) return { qty, qty2: null, unit: unitFor(m[3])?.u || '', name: m[1].trim() };
  }
  return { qty: null, qty2: null, unit: '', name: text };
}

export const looksLikeIngredient = (line) => {
  const p = parseIngredient(line);
  return !!p && p.qty != null && p.name.length < 70;
};

// ---------- Pluriels simples ----------
const INVARIABLE = new Set(['pois', 'riz', 'noix', 'jus', 'maïs', 'ananas', 'radis', 'cassis', 'anis', 'bois', 'gras',
  'frais', 'épais', 'gros', 'dos', 'brebis', 'lait', 'sel', 'persil', 'thym', 'mais', 'epais', 'pres', 'tamis', 'coulis']);
const STOP = new Set(['de', 'd', 'du', 'des', 'à', 'au', 'aux', 'en', 'pour', 'sans', 'avec', 'et', 'ou', '(']);

function pluralWord(w) {
  const low = w.toLowerCase();
  if (INVARIABLE.has(low) || /[sxz]$/i.test(w)) return w;
  if (/eau$/i.test(w)) return w + 'x';
  return w + 's';
}
function singularWord(w) {
  const low = w.toLowerCase();
  if (INVARIABLE.has(low) || w.length <= 3) return w;
  if (/eaux$/i.test(w)) return w.slice(0, -1);
  if (/[^s]s$/i.test(w)) return w.slice(0, -1);
  return w;
}
function changeNumber(name, plural) {
  const words = name.split(' ');
  let stop = false;
  return words.map((w) => {
    if (stop) return w;
    if (STOP.has(w.toLowerCase()) || /^d['’]/i.test(w) || w.startsWith('(')) { stop = true; return w; }
    return plural ? pluralWord(w) : singularWord(w);
  }).join(' ');
}

// ---------- Affichage des quantités ----------
const FRAC_TXT = [[0.25, '¼'], [0.5, '½'], [0.75, '¾']];
const fmtDec = (n, d = 1) => {
  const r = Math.round(n * 10 ** d) / 10 ** d;
  return String(r).replace('.', ',');
};
function fmtFraction(v, step) {
  const r = Math.round(v / step) * step;
  if (r <= 0) return fmtFraction(v, step / 2 >= 0.125 ? step / 2 : 0.125);
  const int = Math.floor(r + 1e-9);
  const frac = r - int;
  if (frac < 1e-6) return String(int);
  const f = FRAC_TXT.find(([x]) => Math.abs(x - frac) < 0.01);
  if (f) return (int ? int + ' ' : '') + f[1];
  if (Math.abs(frac - 1 / 3) < 0.02) return (int ? int + ' ' : '') + '⅓';
  if (Math.abs(frac - 2 / 3) < 0.02) return (int ? int + ' ' : '') + '⅔';
  return fmtDec(r, 2);
}
function roundGrams(v) {
  if (v < 10) return fmtDec(v, 1);
  if (v < 100) return String(Math.round(v));
  return String(Math.round(v / 5) * 5);
}

/** Renvoie le texte de la quantité seule, ex. "250 g", "1 ½ c. à soupe", "3". */
export function formatQty(value, unit, origUnit = unit) {
  if (value == null) return '';
  const def = UNITS.find((x) => x.u === unit);
  if (def?.fam === 'mass') {
    const g = value * def.f;
    if (g >= 1000) return fmtDec(g / 1000, 2) + ' kg';
    return roundGrams(g) + ' g';
  }
  if (def?.fam === 'vol') {
    const ml = value * def.f;
    if (ml >= 1000) return fmtDec(ml / 1000, 2) + ' l';
    if (origUnit === 'ml') return roundGrams(ml) + ' ml';
    const cl = ml / 10;
    return (cl < 10 ? fmtDec(cl, 1) : String(Math.round(cl))) + ' cl';
  }
  if (def) {
    const step = value < 2 ? 0.25 : value < 10 ? 0.5 : 1;
    const txt = fmtFraction(value, step);
    const plural = value >= 2 && !/^(c\. à)/.test(def.u);
    return `${txt} ${plural ? pluralWord(def.u) : def.u}`;
  }
  // Pas d'unité : un nombre d'éléments (œufs, oignons…)
  const step = value < 1 ? 0.25 : value < 5 ? 0.5 : 1;
  return fmtFraction(value, step);
}

/** Texte complet d'un ingrédient pour un facteur de portions donné. */
export function formatIngredient(ing, factor = 1) {
  if (!ing) return { qty: '', name: '' };
  if (ing.qty == null) return { qty: '', name: ing.name };
  const v = ing.qty * factor;
  let qty = formatQty(v, ing.unit);
  if (ing.qty2 != null) {
    const num = qty.match(/^(?:\d[\d,]*(?: [¼½¾⅓⅔])?|[¼½¾⅓⅔])/);
    qty = (num ? num[0] : qty) + '-' + formatQty(ing.qty2 * factor, ing.unit);
  }
  let name = ing.name;
  if (!ing.unit && name) {
    if (v >= 2 && ing.qty < 2) name = changeNumber(name, true);
    else if (v < 2 && ing.qty >= 2) name = changeNumber(name, false);
  }
  if (ing.unit && name) {
    if (!/^[A-ZÀ-Ý]{2}/.test(name)) name = name.charAt(0).toLowerCase() + name.slice(1);
    // « d'huile » mais « de yaourt », « de haricots » (h aspiré)
    const elide = /^[aeiouhéèêâîôûœ]/i.test(name) && !/^(?:haricot|hareng|homard|hachis|haddock|houmous|hot)/i.test(name);
    name = (elide ? "d'" : 'de ') + name;
  }
  return { qty, name };
}

export const ingredientToText = (ing, factor = 1) => {
  const { qty, name } = formatIngredient(ing, factor);
  return [qty, name].filter(Boolean).join(' ');
};

// ---------- Regroupement (liste de courses) ----------
export const stripAccents = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function normalizeName(name) {
  return stripAccents(String(name || '').toLowerCase())
    .replace(/\(.*?\)/g, ' ')
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9' ]/g, ' ')
    .split(/\s+/).filter(Boolean).map(singularWord).join(' ')
    .trim();
}

export function familyOf(unit) {
  const def = UNITS.find((x) => x.u === unit);
  return def ? def.fam : 'count';
}

/** Valeur dans l'unité de base de la famille (g, ml) ou telle quelle. */
export function toBase(qty, unit) {
  const def = UNITS.find((x) => x.u === unit);
  return def?.f ? qty * def.f : qty;
}
export const baseUnit = (fam, unit) => (fam === 'mass' ? 'g' : fam === 'vol' ? 'ml' : unit);

const RAYONS = [
  ['Fruits & légumes', 'carotte oignon echalote ail tomate concombre poivron courgette aubergine brocoli chou epinard salade roquette laitue poireau celeri pomme poire banane orange citron kiwi fraise framboise myrtille mangue avocat betterave patate pomme de terre champignon gingembre persil ciboulette coriandre menthe basilic thym romarin herbe fruits rouges raisin ananas abricot peche cerise melon pasteque radis navet fenouil courge potiron butternut haricot vert petit pois citron vert datte'],
  ['Viandes & poissons', 'poulet boeuf veau porc agneau dinde canard jambon lardon bacon saucisse steak hache viande saumon cabillaud thon crevette poisson moule truite colin merlu sardine maquereau rumsteck escalope'],
  ['Crèmerie & œufs', 'oeuf lait beurre creme fromage yaourt yogourt feta mozzarella parmesan emmental comte chevre mascarpone ricotta gruyere skyr fromage blanc'],
  ['Épices & condiments', 'sel poivre curcuma cumin curry paprika cannelle muscade piment origan garam masala epice vinaigre moutarde mayonnaise ketchup sauce soja tamari herbes de provence laurier vanille extrait bouillon'],
  ['Épicerie sucrée', 'sucre chocolat cacao miel sirop confiture levure farine poudre d amande biscuit pepite agar vanille flocon avoine granola compote'],
  ['Épicerie salée', 'riz pate spaghetti lentille pois chiche haricot rouge quinoa semoule boulgour couscous huile tomates concassees concentre conserve noix amande noisette cajou graine sesame chia tofu lait de coco tahini olive mais chapelure lasagne coulis'],
  ['Boulangerie', 'pain baguette brioche pate brisee pate feuilletee pate sablee tortilla wrap'],
  ['Surgelés', 'surgele glace congele'],
  ['Boissons', 'eau jus vin biere cafe the'],
];
const RAYON_INDEX = RAYONS.flatMap(([rayon, words]) => words.split(' ')
  .filter((w) => w.length > 2 && !['des', 'les', 'aux'].includes(w))
  .map((w) => [w, rayon]));

export const RAYON_ORDER = [...RAYONS.map((r) => r[0]), 'Autre'];

// Expressions à plusieurs mots testées en premier (ex. "lait de coco" ≠ "lait").
const PHRASES = [
  ['surgele', 'Surgelés'],
  ['lait de coco', 'Épicerie salée'], ['lait d amande', 'Épicerie salée'], ['pomme de terre', 'Fruits & légumes'],
  ['pate brisee', 'Boulangerie'], ['pate feuilletee', 'Boulangerie'], ['pate sablee', 'Boulangerie'],
  ['tomates concassees', 'Épicerie salée'], ['tomate concassee', 'Épicerie salée'], ['concentre de tomate', 'Épicerie salée'],
  ['huile', 'Épicerie salée'], ['poudre d amande', 'Épicerie sucrée'], ['pois chiche', 'Épicerie salée'],
  ['haricot rouge', 'Épicerie salée'], ['fromage blanc', 'Crèmerie & œufs'], ['biscuit a la cuillere', 'Épicerie sucrée'],
  ['flocon d avoine', 'Épicerie sucrée'], ['citron vert', 'Fruits & légumes'], ['bouillon', 'Épices & condiments'],
  ['banane congelee', 'Surgelés'], ['beurre de cacahuete', 'Épicerie salée'], ['lait d avoine', 'Épicerie salée'],
  ['raisin sec', 'Épicerie sucrée'], ['pate de curry', 'Épices & condiments'], ['pois gourmand', 'Fruits & légumes'],
  ['noix de coco', 'Épicerie sucrée'], ['fruit rouge', 'Fruits & légumes'], ['coulis', 'Épicerie salée'],
  ['gingembre en poudre', 'Épices & condiments'], ['sucre de coco', 'Épicerie sucrée'], ['cafe', 'Boissons'], ['eau', 'Boissons'], ['graine', 'Épicerie salée'],
];

export function guessRayon(name) {
  const n = ' ' + normalizeName(name).replace(/'/g, ' ') + ' ';
  for (const [p, r] of PHRASES) if (n.includes(' ' + p + ' ') || n.includes(' ' + p + 's ')) return r;
  const words = n.trim().split(' ');
  for (const w of words) {
    const hit = RAYON_INDEX.find(([k]) => k === w);
    if (hit) return hit[1];
  }
  return 'Autre';
}

// ---------- Détection automatique de régimes (exclusions) ----------
const CONTAINS = {
  gluten: 'farine ble pate pates spaghetti tagliatelle penne lasagne pain baguette brioche semoule boulgour couscous orge seigle epeautre chapelure biscuit gateau biere panko tortilla wrap granola',
  glutenOk: 'pate de curry|farine de sarrasin|farine de riz|farine de mais|farine de pois chiche|maizena|fecule|sans gluten|tamari',
  lactose: 'lait beurre creme fromage yaourt yogourt feta mozzarella parmesan emmental comte chevre mascarpone ricotta gruyere skyr fromage blanc',
  lactoseOk: 'lait de coco|lait d amande|lait d avoine|lait de soja|lait de riz|beurre de cacahuete|creme de coco|sans lactose',
  meat: 'poulet boeuf veau porc agneau dinde canard jambon lardon bacon saucisse steak hache viande chorizo rumsteck escalope cuisse gelatine',
  fish: 'saumon cabillaud thon crevette poisson moule truite colin merlu sardine maquereau anchois',
  animal: 'oeuf miel lait beurre creme fromage yaourt feta mozzarella parmesan emmental mascarpone',
  egg: 'oeuf mayonnaise',
  nuts: 'noix amande noisette cajou pistache pecan macadamia praline',
  sugar: 'sucre sirop miel confiture chocolat au lait pepite',
};
const has = (text, list) => list.split(' ').some((w) => new RegExp(`(^| )${w}s?( |$)`).test(text));
const hasPhrase = (text, list) => list.split('|').some((p) => text.includes(' ' + p));

/** Suggère les régimes "sans …" compatibles d'après la liste d'ingrédients. */
export function suggestTags(ingredients) {
  const names = ingredients.map((i) => ' ' + normalizeName(i.name).replace(/'/g, ' ') + ' ');
  const any = (fn) => names.some(fn);
  const out = [];
  const glutenHit = any((n) => (has(n.trim(), CONTAINS.gluten) || n.includes(' sauce soja ')) && !hasPhrase(n, CONTAINS.glutenOk));
  if (!glutenHit) out.push('sans-gluten');
  const lactoseHit = any((n) => has(n.trim(), CONTAINS.lactose) && !hasPhrase(n, CONTAINS.lactoseOk));
  if (!lactoseHit) out.push('sans-lactose');
  const meat = any((n) => has(n.trim(), CONTAINS.meat) || has(n.trim(), CONTAINS.fish));
  if (!meat) out.push('vegetarien');
  if (!meat && !any((n) => has(n.trim(), CONTAINS.animal) && !hasPhrase(n, CONTAINS.lactoseOk))) out.push('vegan');
  if (!any((n) => has(n.trim(), CONTAINS.egg))) out.push('sans-oeuf');
  if (!any((n) => has(n.trim(), CONTAINS.nuts))) out.push('sans-fruits-a-coque');
  if (!any((n) => has(n.trim(), CONTAINS.sugar))) out.push('sans-sucre');
  return out;
}

/** Texte d'un article de liste de courses : "14 gousses d'ail", "4 avocats", "500 g de farine". */
export function formatItem(qty, unit, name) {
  if (qty == null) return { qty: '', name };
  let n = name;
  if (!unit) n = changeNumber(n, qty >= 2);
  return formatIngredient({ qty, qty2: null, unit, name: n }, 1);
}
