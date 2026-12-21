// Page « Idées » : suggestions par catégorie (entrée, plat, dessert, goûter) avec filtres de régimes.
import { CATEGORIES } from '../data.js';
import { state, allRecipes, builtinRecipes, matchesDiets } from '../store.js';
import { esc, $, $$, recipeCard, dietChips, emptyState } from '../ui.js';

let current = { cat: 'plat', diets: null, source: 'all', seed: Math.random() };

// Mélange stable pendant la session (pour ne pas tout réordonner à chaque filtre)
function shuffled(list, seed) {
  const a = [...list];
  let s = Math.floor(seed * 2 ** 31) || 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function render(el) {
  if (current.diets === null) current.diets = [...(state.settings.diets || [])];

  const pool = () => {
    const base = current.source === 'mine' ? state.recipes : current.source === 'app' ? builtinRecipes() : allRecipes();
    return base.filter((r) => r.category === current.cat && matchesDiets(r, current.diets));
  };

  const draw = () => {
    const list = shuffled(pool(), current.seed);
    $('#ideas', el).innerHTML = list.length
      ? `<div class="grid">${list.map((r) => recipeCard(r, { extra: r.builtin ? '' : '<span class="badge-mine">Ma recette</span>' })).join('')}</div>`
      : emptyState('🥲', 'Aucune idée avec ces filtres', 'Retire un filtre ou ajoute tes propres recettes.');
  };

  el.innerHTML = `
    <div class="segmented big" id="cats">${CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${current.cat === c.id ? 'on' : ''}">${c.emoji}<small>${c.plural}</small></button>`).join('')}</div>
    <div id="diets">${dietChips(current.diets)}</div>
    <div class="row between">
      <div class="segmented small" id="source">
        <button data-src="all" class="${current.source === 'all' ? 'on' : ''}">Tout</button>
        <button data-src="app" class="${current.source === 'app' ? 'on' : ''}">Idées</button>
        <button data-src="mine" class="${current.source === 'mine' ? 'on' : ''}">Les miennes</button>
      </div>
      <button class="btn small" id="surprise">🎲 Au hasard</button>
    </div>
    <div id="ideas"></div>`;

  $('#cats', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    current.cat = b.dataset.cat;
    $$('#cats button', el).forEach((x) => x.classList.toggle('on', x === b));
    draw();
  });
  $('#source', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-src]');
    if (!b) return;
    current.source = b.dataset.src;
    $$('#source button', el).forEach((x) => x.classList.toggle('on', x === b));
    draw();
  });
  $('#diets', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-diet]');
    if (!b) return;
    const id = b.dataset.diet;
    current.diets = current.diets.includes(id) ? current.diets.filter((d) => d !== id) : [...current.diets, id];
    b.classList.toggle('on');
    draw();
  });
  $('#surprise', el).addEventListener('click', () => {
    const list = pool();
    if (!list.length) return;
    const pick = list[Math.floor(Math.random() * list.length)];
    location.hash = `#/recette/${encodeURIComponent(pick.id)}`;
  });
  draw();
  return { title: 'Idées de recettes' };
}
