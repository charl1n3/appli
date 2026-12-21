// Petits utilitaires d'affichage partagés par toutes les pages.
import { categoryById, dietById, DIETS } from './data.js';
import { recipeTags, totalTime } from './store.js';
import { kcalInfo } from './nutrition.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), ms);
}
window.addEventListener('toast', (e) => toast(e.detail));

export const fmtTime = (min) => {
  min = +min || 0;
  if (!min) return '';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
};

export const kcalText = (r, { short = false } = {}) => {
  const k = kcalInfo(r);
  if (!k) return '';
  return `${k.estimated ? '≈ ' : ''}${k.perPortion} kcal${short ? '' : ' / portion'}`;
};

export function thumb(r, cls = '') {
  const cat = categoryById(r.category);
  if (r.image) return `<div class="thumb ${cls} cat-${cat.id}"><img src="${esc(r.image)}" alt="" loading="lazy" onerror="this.remove()"><span>${r.emoji || cat.emoji}</span></div>`;
  return `<div class="thumb ${cls} cat-${cat.id}"><span>${r.emoji || cat.emoji}</span></div>`;
}

export function tagChips(r, max = 99) {
  const tags = recipeTags(r).map(dietById).filter(Boolean);
  const shown = tags.slice(0, max);
  return shown.map((d) => `<span class="tag" title="${esc(d.label)}">${d.emoji} ${esc(d.label)}</span>`).join('')
    + (tags.length > max ? `<span class="tag more">+${tags.length - max}</span>` : '');
}

export function recipeCard(r, { extra = '' } = {}) {
  const t = totalTime(r);
  const meta = [fmtTime(t) && `⏱️ ${fmtTime(t)}`, kcalText(r, { short: true }) && `🔥 ${kcalText(r, { short: true })}`].filter(Boolean).join(' · ');
  return `<a class="card recipe-card" href="#/recette/${encodeURIComponent(r.id)}">
    ${thumb(r)}
    <div class="card-body">
      <div class="card-title">${r.favorite ? '⭐ ' : ''}${r.carnet ? '<span title="Carnet partagé">👨‍👩‍👧</span> ' : ''}${esc(r.title || 'Sans titre')}</div>
      <div class="card-meta">${esc(categoryById(r.category).label)}${meta ? ' · ' + meta : ''}</div>
      <div class="tags mini">${tagChips(r, 3)}</div>
      ${extra}
    </div>
  </a>`;
}

export function dietChips(selected, { name = 'diet', exclude = [] } = {}) {
  return `<div class="chips scroll">${
    DIETS.filter((d) => !exclude.includes(d.id)).map((d) => `<button type="button" class="chip ${selected.includes(d.id) ? 'on' : ''}" data-${name}="${d.id}">${d.emoji} ${esc(d.label)}</button>`).join('')
  }</div>`;
}

export function emptyState(emoji, title, text, actions = '') {
  return `<div class="empty"><div class="empty-emoji">${emoji}</div><h3>${esc(title)}</h3><p>${text}</p>${actions}</div>`;
}

/** Fenêtre modale simple. Renvoie l'élément racine ; close() pour fermer. */
export function modal(html, { onClose } = {}) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal-backdrop"></div><div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  root.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const close = () => {
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 200);
    onClose?.();
  };
  wrap.querySelector('.modal-backdrop').addEventListener('click', close);
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  wrap.close = close;
  return wrap;
}

export function confirmModal(text, okLabel = 'Confirmer', danger = true) {
  return new Promise((resolve) => {
    let answered = false;
    const m = modal(`<p class="confirm-text">${esc(text)}</p>
      <div class="row end"><button class="btn ghost" data-close>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`,
    { onClose: () => { if (!answered) resolve(false); } });
    m.querySelector('[data-ok]').addEventListener('click', () => { answered = true; resolve(true); m.close(); });
  });
}

export function stepper(value, { min = 1, max = 50, label = 'personnes', id = 'persons' } = {}) {
  return `<div class="stepper" data-stepper="${id}">
    <button type="button" class="step-btn" data-step="-1" aria-label="Moins">−</button>
    <span class="step-val"><b>${value}</b> ${esc(label)}</span>
    <button type="button" class="step-btn" data-step="1" aria-label="Plus">+</button>
  </div>`;
}

export function bindStepper(root, id, get, set, { min = 1, max = 50 } = {}) {
  const el = root.querySelector(`[data-stepper="${id}"]`);
  if (!el) return;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const v = Math.min(max, Math.max(min, get() + +b.dataset.step));
    set(v);
    el.querySelector('b').textContent = v;
  });
}

export async function shareOrCopy(text, title = 'Mes recettes') {
  if (navigator.share) {
    try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  await navigator.clipboard.writeText(text);
  toast('📋 Copié dans le presse-papiers');
}

// Retour arrière : dans l'historique si on a navigué dans l'appli, sinon vers la liste.
let navCounter = () => 0;
export const setNavCounter = (fn) => { navCounter = fn; };
export function goBack(fallback = '#/recettes') {
  if (navCounter() > 0) history.back();
  else location.hash = fallback;
}
