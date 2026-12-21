// Liste de courses : ajout d'ingrédients avec regroupement des quantités.
import { state, save, uid } from './store.js';
import { parseIngredient, normalizeName, familyOf, toBase, baseUnit, guessRayon, formatItem, RAYON_ORDER } from './ingredients.js';

// "Sel, poivre" → deux articles
function splitPlain(ing) {
  if (ing.qty == null && /,| et /.test(ing.name) && ing.name.length < 40) {
    return ing.name.split(/,| et /).map((n) => n.trim()).filter(Boolean)
      .map((n) => ({ qty: null, unit: '', name: n.charAt(0).toUpperCase() + n.slice(1) }));
  }
  return [ing];
}

function addOne(ing, source) {
  const fam = familyOf(ing.unit);
  const key = normalizeName(ing.name);
  if (!key) return;
  const existing = state.shopping.find((it) => !it.checked && it.key === key && it.fam === fam);
  const qty = ing.qty == null ? null : toBase(ing.qty, ing.unit);
  if (existing) {
    if (qty != null) existing.qty = (existing.qty || 0) + qty;
    if (source && !existing.sources.includes(source)) existing.sources.push(source);
    return;
  }
  state.shopping.push({
    id: uid(), key, fam, name: ing.name, qty, unit: baseUnit(fam, ing.unit),
    rayon: guessRayon(ing.name), checked: false, sources: source ? [source] : [],
  });
}

export function addRecipeToShopping(recipe, persons) {
  const factor = persons / (recipe.servings || persons || 1);
  for (const ing of recipe.ingredients || []) {
    for (const part of splitPlain(ing)) {
      addOne({ ...part, qty: part.qty == null ? null : part.qty * factor }, recipe.title);
    }
  }
  save('shopping');
}

export function addManualItem(text) {
  const ing = parseIngredient(text);
  if (!ing || !ing.name) return;
  addOne(ing, '');
  save('shopping');
}

export const itemText = (it) => formatItem(it.qty, it.unit, it.name);

export function groupedShopping() {
  const groups = new Map(RAYON_ORDER.map((r) => [r, []]));
  for (const it of state.shopping) {
    if (!groups.has(it.rayon)) groups.set(it.rayon, []);
    groups.get(it.rayon).push(it);
  }
  for (const list of groups.values()) list.sort((a, b) => a.checked - b.checked || a.name.localeCompare(b.name, 'fr'));
  return [...groups.entries()].filter(([, l]) => l.length);
}

export function shoppingAsText() {
  return groupedShopping().map(([rayon, items]) => {
    const lines = items.filter((i) => !i.checked).map((i) => { const t = itemText(i); return `• ${[t.qty, t.name].filter(Boolean).join(' ')}`; });
    return lines.length ? `${rayon}\n${lines.join('\n')}` : '';
  }).filter(Boolean).join('\n\n');
}
