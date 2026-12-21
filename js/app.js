// Point d'entrée : chargement des données, navigation entre les pages, mode hors ligne.
import { loadState } from './store.js';
import { $, $$, goBack, setNavCounter } from './ui.js';
import * as recipes from './views/recipes.js';
import * as detail from './views/recipe-detail.js';
import * as form from './views/recipe-form.js';
import * as importView from './views/import.js';
import * as ideas from './views/ideas.js';
import * as menus from './views/menus.js';
import * as shopping from './views/shopping.js';
import * as settings from './views/settings.js';
import * as carnetView from './views/carnet.js';
import { sync, scheduleSync } from './carnet.js';

window.APP_VERSION = '1.6.0';

const ROUTES = [
  [/^\/?$/, recipes, 'recettes'],
  [/^\/recettes$/, recipes, 'recettes'],
  [/^\/recette\/([^/]+)\/modifier$/, form, 'recettes', ['id']],
  [/^\/recette\/([^/]+)$/, detail, 'recettes', ['id']],
  [/^\/nouvelle$/, form, 'recettes'],
  [/^\/importer$/, importView, 'recettes'],
  [/^\/idees$/, ideas, 'idees'],
  [/^\/menus$/, menus, 'menus'],
  [/^\/courses$/, shopping, 'courses'],
  [/^\/reglages$/, settings, ''],
  [/^\/carnet$/, carnetView, 'recettes'],
];

let firstRoute = true;
let navCount = 0;
setNavCounter(() => navCount);

function route() {
  const hash = location.hash.replace(/^#/, '') || '/recettes';
  const [path, qs] = hash.split('?');
  const query = new URLSearchParams(qs || '');
  const found = ROUTES.find(([re]) => re.test(path)) || ROUTES[1];
  const [re, view, tab, names = []] = found;
  const match = path.match(re) || [];
  const params = Object.fromEntries(names.map((n, i) => [n, match[i + 1]]));

  detail.releaseWakeLock();
  const el = $('#view');
  el.innerHTML = '';
  el.className = 'view';
  const info = view.render(el, params, query) || {};
  $('#page-title').textContent = info.title || 'Mes recettes';
  document.title = info.title ? `${info.title} · Mes recettes` : 'Mes recettes';
  $('#back-btn').classList.toggle('hidden', !info.back);
  $('#settings-btn').classList.toggle('hidden', !!info.back);
  $$('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  if (!firstRoute) window.scrollTo(0, 0);
  firstRoute = false;
}

// Partage depuis une autre appli (Android) : ?title=…&text=…&url=…
function handleShareTarget() {
  const p = new URLSearchParams(location.search);
  if (!p.has('url') && !p.has('text') && !p.has('title')) return;
  const url = p.get('url') || '';
  const text = [p.get('title'), p.get('text')].filter(Boolean).join('\n');
  history.replaceState(null, '', `${location.pathname}#/importer?auto=1&url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
}

async function start() {
  await loadState();
  handleShareTarget();
  $('#back-btn').addEventListener('click', () => goBack());
  window.addEventListener('hashchange', () => { navCount++; route(); });
  route();
  document.body.classList.add('ready');

  // Carnet partagé : synchro au démarrage, au retour dans l'appli, toutes les 30 s et après chaque modification
  window.addEventListener('carnet-dirty', () => scheduleSync());
  window.addEventListener('carnet-sync', () => {
    // Rafraîchit la liste des recettes si elle est affichée (jamais pendant une saisie)
    const onList = /^(#\/?|#\/recettes)?$/.test(location.hash);
    if (onList && !document.querySelector('.modal-wrap') && document.activeElement?.id !== 'q') route();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
  window.addEventListener('online', () => sync());
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 30000);
  sync();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service worker non enregistré', e));
  }
}

start();
