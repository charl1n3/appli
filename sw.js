// Service worker : garde l'appli en cache pour qu'elle marche sans connexion.
const VERSION = 'v1.6.0';
const CACHE = `recettes-${VERSION}`;
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/app.js', './js/store.js', './js/data.js', './js/ingredients.js', './js/nutrition.js', './js/importer.js', './js/translate.js',
  './js/shopping.js', './js/ui.js', './js/config.js', './js/carnet.js',
  './js/views/recipes.js', './js/views/recipe-detail.js', './js/views/recipe-form.js', './js/views/import.js',
  './js/views/ideas.js', './js/views/menus.js', './js/views/shopping.js', './js/views/settings.js', './js/views/carnet.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fichiers de l'appli : réponse immédiate depuis le cache, mise à jour en arrière-plan.
  if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
      const network = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { e.waitUntil(network); return cached; }
      const res = await network;
      return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
    })());
    return;
  }

  // Le reste (photos d'autres sites, relais d'import) passe directement par le réseau.
});
