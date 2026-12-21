// Estimation des calories à partir des ingrédients (valeurs moyennes pour 100 g, produits crus sauf mention).
import { normalizeName, familyOf, toBase } from './ingredients.js';

// [nom normalisé (singulier, sans accents), kcal / 100 g, poids d'une pièce en g (facultatif)]
const TABLE = [
  // Légumes & herbes
  ['carotte', 41, 80], ['oignon', 40, 100], ['echalote', 72, 30], ['ail', 149, 5], ['tomate', 18, 120],
  ['tomate cerise', 18, 15], ['tomates concassee', 25], ['tomate concassee', 25], ['concentre de tomate', 82], ['coulis de tomate', 35],
  ['concombre', 15, 300], ['poivron', 26, 150], ['courgette', 17, 200], ['aubergine', 25, 250], ['brocoli', 34, 400],
  ['chou fleur', 25, 600], ['chou', 25, 800], ['epinard', 23], ['salade', 15, 300], ['laitue', 15, 300], ['roquette', 25],
  ['poireau', 31, 150], ['celeri', 16, 40], ['champignon', 22, 20], ['pomme de terre', 77, 150], ['patate douce', 86, 200],
  ['betterave', 43, 100], ['avocat', 160, 150], ['gingembre', 80, 20], ['persil', 36, 30], ['ciboulette', 30, 20],
  ['coriandre', 23, 20], ['basilic', 23, 20], ['menthe', 44, 0.5], ['thym', 100, 1], ['romarin', 131, 1], ['laurier', 313, 0.2],
  ['haricot vert', 31], ['petit pois', 81], ['mais', 86], ['courge', 45, 1000], ['butternut', 45, 1000], ['potiron', 26, 1000],
  ['radis', 16, 10], ['fenouil', 31, 250], ['navet', 28, 100], ['olive', 145, 4],
  // Fruits
  ['pomme', 52, 150], ['poire', 57, 170], ['banane', 89, 120], ['orange', 47, 150], ['citron', 29, 100],
  ['citron vert', 30, 60], ['citron confit', 30, 80], ['pois gourmand', 42], ['kiwi', 61, 75], ['fraise', 32, 15], ['framboise', 52, 4], ['myrtille', 57, 1],
  ['fruits rouge', 45], ['fruit rouge', 45], ['mangue', 60, 300], ['datte', 282, 10], ['ananas', 50, 900],
  ['raisin', 69], ['abricot', 48, 40], ['peche', 39, 150], ['cerise', 63, 8], ['melon', 34, 800], ['raisin sec', 299],
  // Viandes, poissons, œufs, tofu
  ['poulet', 150, 150], ['blanc de poulet', 120, 150], ['cuisse de poulet', 190, 200], ['dinde', 115, 120],
  ['boeuf', 160], ['boeuf hache', 210], ['steak hache', 210, 100], ['rumsteck', 140], ['veau', 130], ['porc', 200],
  ['agneau', 230], ['canard', 200], ['jambon', 115, 40], ['lardon', 300], ['bacon', 300, 15], ['saucisse', 280, 80],
  ['chorizo', 450], ['saumon', 200, 130], ['cabillaud', 82, 140], ['colin', 80, 140], ['thon', 130], ['crevette', 85, 10],
  ['moule', 86], ['sardine', 200, 25], ['maquereau', 200], ['truite', 140, 130], ['oeuf', 145, 55], ['tofu', 120],
  // Crèmerie
  ['lait', 47], ['lait entier', 65], ['lait d amande', 20], ['lait d avoine', 45], ['lait de soja', 40], ['beurre', 745, 5], ['creme fraiche', 300], ['creme liquide', 290], ['creme', 290],
  ['fromage', 350], ['emmental', 380], ['gruyere', 400], ['comte', 410], ['parmesan', 390], ['feta', 265],
  ['mozzarella', 250, 125], ['chevre', 290], ['mascarpone', 430], ['ricotta', 150], ['yaourt', 60, 125],
  ['yaourt grec', 120, 150], ['fromage blanc', 75], ['fromage frais', 250], ['skyr', 60, 150],
  // Féculents (secs)
  ['riz', 350], ['pate', 355], ['spaghetti', 355], ['tagliatelle', 355], ['penne', 355], ['quinoa', 368],
  ['lentille', 330], ['lentille corail', 340], ['pois chiche', 140], ['pois chiche sec', 360], ['haricot rouge', 120],
  ['haricot blanc', 120], ['semoule', 360], ['boulgour', 350], ['couscous', 360], ['farine', 360],
  ['farine de sarrasin', 340], ['flocon d avoine', 370], ['avoine', 370], ['pain', 260, 30], ['pain de mie', 260, 25], ['brioche', 400, 35], ['lasagne', 355],
  ['baguette', 270, 250], ['pate brisee', 410, 230], ['pate feuilletee', 400, 230], ['pate sablee', 450, 230],
  ['tortilla', 300, 60], ['biscuit a la cuillere', 390, 6], ['biscuit', 450, 8], ['granola', 450], ['maizena', 380],
  // Épicerie
  ['huile', 900], ['huile de coco', 860], ['lait de coco', 190], ['creme de coco', 330], ['sucre', 400],
  ['sucre roux', 390], ['miel', 304], ['sirop d erable', 260], ['sirop', 280], ['confiture', 250], ['chocolat', 540],
  ['chocolat noir', 550], ['pepite de chocolat', 500], ['cacao', 380], ['amande', 580], ['poudre d amande', 600],
  ['noix', 650, 5], ['noix de coco', 660], ['pecan', 690], ['noix de pecan', 690], ['graine de courge', 560], ['noisette', 630], ['cajou', 580], ['pistache', 570], ['cacahuete', 570], ['graine de sesame', 570],
  ['sesame', 570], ['graine de chia', 490], ['chia', 490], ['graine', 550], ['tahini', 600], ['beurre de cacahuete', 600],
  ['mayonnaise', 680], ['moutarde', 150], ['ketchup', 110], ['vinaigre', 20], ['sauce soja', 60], ['tamari', 60],
  ['bouillon', 5], ['vin', 82], ['vin blanc', 82], ['vin rouge', 85], ['biere', 43], ['jus', 45],
  ['levure', 100], ['agar', 0], ['gelatine', 0], ['extrait de vanille', 288], ['vanille', 0],
  // Épices et produits sans calories notables
  ['curcuma', 350], ['cumin', 375], ['curry', 325], ['pate de curry', 120], ['paprika', 280], ['cannelle', 250], ['muscade', 525],
  ['origan', 265], ['garam masala', 380], ['piment', 300], ['epice', 300], ['herbe', 100],
  ['sel', 0], ['poivre', 0], ['eau', 0], ['cafe', 2], ['the', 1], ['glacon', 0],
];

const ENTRIES = TABLE.map(([k, kcal, piece]) => ({ k, words: k.split(' '), kcal, piece }))
  .sort((a, b) => b.words.length - a.words.length || b.k.length - a.k.length);

// Poids moyens des unités "à la pièce" (en g)
const UNIT_G = {
  'c. à soupe': 15, 'c. à café': 5, pincée: 0.5, gousse: 5, tranche: 30, brin: 1, feuille: 0.5, botte: 25,
  bouquet: 30, branche: 40, pavé: 130, dos: 140, cuisse: 200, sachet: 10, boîte: 400, verre: 200, tasse: 240,
  pot: 125, cube: 10, filet: 5, poignée: 30, noisette: 5, morceau: 30, tablette: 200, paquet: 500, barquette: 250,
  rouleau: 230, zeste: 2, trait: 5, carré: 10, brique: 200, bocal: 300, tige: 5, escalope: 120, boule: 100, bol: 250,
};

function findEntry(name) {
  const n = ' ' + normalizeName(name).replace(/'/g, ' ').replace(/-/g, ' ') + ' ';
  return ENTRIES.find((e) => n.includes(' ' + e.k + ' ')) || null;
}

/** Poids en grammes d'un ingrédient, ou null si inconnu. */
function grams(ing, entry) {
  if (ing.qty == null) return null;
  const fam = familyOf(ing.unit);
  if (fam === 'mass') return toBase(ing.qty, ing.unit);
  if (fam === 'vol') return toBase(ing.qty, ing.unit) * (entry?.k.startsWith('huile') ? 0.92 : 1);
  if (ing.unit) {
    if (ing.unit === 'c. à soupe' && entry?.k.startsWith('huile')) return ing.qty * 13.5;
    const g = UNIT_G[ing.unit];
    return g != null ? ing.qty * g : null;
  }
  return entry?.piece != null ? ing.qty * entry.piece : null;
}

const cache = new WeakMap();

/** { perPortion, total, unknown: [noms], estimated: true } */
export function estimateKcal(recipe) {
  if (cache.has(recipe)) return cache.get(recipe);
  let total = 0;
  const unknown = [];
  for (const ing of recipe.ingredients || []) {
    if (!ing || ing.qty == null) continue; // "sel, poivre", "huile pour la cuisson"… : négligeable
    const entry = findEntry(ing.name);
    const g = entry ? grams(ing, entry) : null;
    if (!entry || g == null) { unknown.push(ing.name); continue; }
    const qtyAvg = ing.qty2 != null ? (ing.qty + ing.qty2) / 2 / ing.qty : 1;
    total += (g * qtyAvg * entry.kcal) / 100;
  }
  const servings = +recipe.servings || 1;
  const res = { total: Math.round(total), perPortion: Math.round(total / servings), unknown };
  cache.set(recipe, res);
  return res;
}

/** Calories par portion : valeur saisie à la main si elle existe, sinon estimation. */
export function kcalInfo(recipe) {
  const manual = +recipe.kcal;
  if (manual > 0) return { perPortion: Math.round(manual), estimated: false, unknown: [] };
  const est = estimateKcal(recipe);
  const counted = (recipe.ingredients || []).filter((i) => i?.qty != null).length;
  if (!counted || est.unknown.length >= counted) return null;
  return { perPortion: est.perPortion, estimated: true, unknown: est.unknown };
}

export const LIGHT_KCAL = 450;
