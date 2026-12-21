// Page « Mes recettes » : liste, recherche et filtres.
import { CATEGORIES } from '../data.js';
import { state, matchesDiets } from '../store.js';
import { stripAccents } from '../ingredients.js';
import { esc, $, $$, recipeCard, dietChips, emptyState, modal } from '../ui.js';

const filters = { q: '', cat: '', diets: [], fav: false, shared: false, showDiets: false };

const norm = (s) => stripAccents(String(s || '').toLowerCase());

function matches(r) {
  if (filters.cat && r.category !== filters.cat) return false;
  if (filters.fav && !r.favorite) return false;
  if (filters.shared && !r.carnet) return false;
  if (!matchesDiets(r, filters.diets)) return false;
  if (filters.q) {
    const hay = norm([r.title, r.notes, ...(r.ingredients || []).map((i) => i.name)].join(' '));
    return norm(filters.q).split(/\s+/).every((w) => hay.includes(w));
  }
  return true;
}

export function openAddMenu() {
  const m = modal(`<h3>Ajouter une recette</h3>
    <div class="action-list">
      <a class="action" href="#/nouvelle" data-close><span>✍️</span><div><b>Créer une recette</b><small>Écrire la recette moi-même</small></div></a>
      <a class="action" href="#/importer" data-close><span>🔗</span><div><b>Importer depuis un lien</b><small>Marmiton, 750g, blog, Instagram, TikTok, YouTube…</small></div></a>
      <a class="action" href="#/importer?mode=photo" data-close><span>📷</span><div><b>Depuis une photo</b><small>Livre de cuisine, recette écrite à la main, capture d’écran…</small></div></a>
      <a class="action" href="#/importer?mode=texte" data-close><span>📋</span><div><b>Coller un texte</b><small>La description d’une vidéo, un message, des notes…</small></div></a>
      <a class="action" href="#/idees" data-close><span>💡</span><div><b>Piocher dans les idées</b><small>Des recettes prêtes à ajouter</small></div></a>
      <a class="action" href="#/carnet" data-close><span>👨‍👩‍👧</span><div><b>Carnet partagé</b><small>${state.carnet ? `« ${esc(state.carnet.name)} »` : 'Partager des recettes avec tes proches'}</small></div></a>
    </div>`);
  return m;
}

export function render(el) {
  const draw = () => {
    const list = state.recipes.filter(matches);
    const total = state.recipes.length;
    $('#rlist', el).innerHTML = !total
      ? emptyState('📖', 'Pas encore de recettes', 'Crée ta première recette, importe-la depuis un lien (Marmiton, Instagram…) ou pioche dans les idées.',
        `<div class="row center wrap"><button class="btn primary" data-add>➕ Ajouter une recette</button><a class="btn ghost" href="#/idees">💡 Voir les idées</a></div>`)
      : list.length
        ? `<p class="muted small">${list.length} recette${list.length > 1 ? 's' : ''}</p><div class="grid">${list.map((r) => recipeCard(r)).join('')}</div>`
        : emptyState('🔍', 'Aucun résultat', 'Essaie avec moins de filtres.');
  };

  el.innerHTML = `
    <div class="searchbar">
      <input type="search" id="q" placeholder="Recette, ingrédient…" value="${esc(filters.q)}" autocomplete="off">
      <button class="icon-btn ${filters.showDiets || filters.diets.length ? 'on' : ''}" id="toggle-diets" aria-label="Filtres">⚙︎<span class="badge ${filters.diets.length ? '' : 'hidden'}">${filters.diets.length}</span></button>
    </div>
    <div class="chips scroll" id="cats">
      <button class="chip ${!filters.cat && !filters.fav ? 'on' : ''}" data-cat="">Toutes</button>
      <button class="chip ${filters.fav ? 'on' : ''}" data-fav>⭐ Favoris</button>
      ${state.carnet ? `<button class="chip ${filters.shared ? 'on' : ''}" data-shared>👨‍👩‍👧 Carnet</button>` : ''}
      ${CATEGORIES.map((c) => `<button class="chip ${filters.cat === c.id ? 'on' : ''}" data-cat="${c.id}">${c.emoji} ${c.plural}</button>`).join('')}
    </div>
    <div id="diets" class="${filters.showDiets || filters.diets.length ? '' : 'hidden'}">${dietChips(filters.diets)}</div>
    <div id="rlist"></div>
    <button class="fab" data-add aria-label="Ajouter une recette">＋</button>`;

  $('#q', el).addEventListener('input', (e) => { filters.q = e.target.value; draw(); });
  $('#toggle-diets', el).addEventListener('click', () => {
    filters.showDiets = !filters.showDiets;
    $('#diets', el).classList.toggle('hidden', !filters.showDiets && !filters.diets.length);
  });
  $('#cats', el).addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.hasAttribute('data-fav')) { filters.fav = !filters.fav; filters.shared = false; filters.cat = ''; }
    else if (b.hasAttribute('data-shared')) { filters.shared = !filters.shared; filters.fav = false; filters.cat = ''; }
    else { filters.cat = b.dataset.cat; filters.fav = false; filters.shared = false; }
    $$('#cats .chip', el).forEach((c) => c.classList.toggle('on',
      c.hasAttribute('data-fav') ? filters.fav : c.hasAttribute('data-shared') ? filters.shared
        : (c.dataset.cat === filters.cat && !filters.fav && !filters.shared)));
    draw();
  });
  $('#diets', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-diet]');
    if (!b) return;
    const id = b.dataset.diet;
    filters.diets = filters.diets.includes(id) ? filters.diets.filter((d) => d !== id) : [...filters.diets, id];
    b.classList.toggle('on');
    const badge = $('#toggle-diets .badge', el);
    badge.textContent = filters.diets.length;
    badge.classList.toggle('hidden', !filters.diets.length);
    draw();
  });
  el.addEventListener('click', (e) => { if (e.target.closest('[data-add]')) openAddMenu(); });
  draw();
  return { title: 'Mes recettes' };
}
