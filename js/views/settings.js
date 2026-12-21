// Page « Réglages » : préférences, sauvegarde des données, installation.
import { state, save, exportData, importData } from '../store.js';
import { RELAIS } from '../config.js';
import { relayBase, RELAY_VERSION } from '../importer.js';
import { esc, $, toast, dietChips, stepper, bindStepper, confirmModal } from '../ui.js';

export function render(el) {
  const s = state.settings;
  el.innerHTML = `
    <section class="block">
      <h3>👥 Nombre de personnes par défaut</h3>
      ${stepper(s.persons, { label: 'personnes' })}
    </section>

    <section class="block">
      <h3>🥗 Mes régimes habituels</h3>
      <p class="small muted">Pré-sélectionnés dans les Idées et les Menus.</p>
      <div id="sdiets">${dietChips(s.diets)}</div>
    </section>

    <section class="block">
      <h3>👨‍👩‍👧 Carnet partagé</h3>
      <p class="small muted">${state.carnet ? `Tu fais partie du carnet <b>« ${esc(state.carnet.name)} »</b>.` : 'Partage des recettes avec tes proches : vous voyez toutes les mêmes recettes, sur chaque téléphone.'}</p>
      <a class="btn" href="#/carnet">${state.carnet ? 'Ouvrir le carnet' : 'Créer ou rejoindre un carnet'}</a>
    </section>

    <section class="block">
      <h3>💾 Sauvegarde</h3>
      <p class="small muted">Tes recettes sont enregistrées <b>uniquement sur cet appareil</b>. Exporte-les de temps en temps (dans Fichiers, Drive, par mail…) pour ne rien perdre et pour les transférer sur un autre téléphone.</p>
      <div class="row wrap">
        <button class="btn" id="export">⬇️ Exporter mes données</button>
        <label class="btn">⬆️ Importer une sauvegarde<input type="file" id="import-file" accept="application/json,.json" hidden></label>
      </div>
      <p class="small muted" id="storage"></p>
    </section>

    <section class="block">
      <h3>🌍 Recettes en anglais</h3>
      <label class="switch"><input type="checkbox" id="auto-translate" ${s.autoTranslate !== false ? 'checked' : ''}> <span>Traduire automatiquement en français les recettes importées</span></label>
      <p class="small muted">Les cups, oz, lb et °F sont convertis en grammes, ml et °C. Le texte de la recette est envoyé au service gratuit Google Traduction (sauf si ton navigateur sait traduire tout seul).</p>
    </section>

    <section class="block">
      <h3>🔗 Import par lien</h3>
      <label class="switch"><input type="checkbox" id="public-proxy" ${s.publicProxy !== false ? 'checked' : ''}> <span>Utiliser un relais public pour lire les sites de recettes</span></label>
      <p class="small muted">Les sites comme Marmiton ne peuvent pas être lus directement depuis une page web. L’appli passe donc par un relais gratuit (allorigins.win, corsproxy.io) : seule l’adresse de la recette lui est envoyée.</p>
      <label class="field"><span>Mon relais Cloudflare <small>(lecture des vidéos par l’IA, voir README)</small></span>
        <input id="proxy" type="url" inputmode="url" placeholder="${esc(RELAIS.url || 'https://mon-relais.workers.dev')}" value="${esc(s.proxy || '')}"></label>
      <div class="row"><button class="btn small" id="relay-test">🤖 Tester le relais</button> <span class="small muted" id="relay-state">${
    relayBase() ? (s.proxy ? 'Relais personnel réglé.' : 'Relais de l’appli réglé.') : 'Aucun relais : les vidéos ne sont pas lues par l’IA.'}</span></div>
    </section>

    <section class="block">
      <h3>📱 Installer l’appli sur le téléphone</h3>
      <ul class="small">
        <li><b>iPhone</b> : ouvre ce site dans Safari → bouton Partager <span aria-hidden="true">⬆️</span> → « Sur l’écran d’accueil ».</li>
        <li><b>Android</b> : dans Chrome → menu ⋮ → « Installer l’application » (ou « Ajouter à l’écran d’accueil »).</li>
      </ul>
      <p class="small muted">Une fois installée, l’appli fonctionne même sans connexion.</p>
    </section>

    <section class="block">
      <h3>🧹 Zone sensible</h3>
      <button class="btn ghost danger-text" id="wipe">Effacer toutes mes données</button>
    </section>
    <p class="small muted center">Mes recettes · version <span id="ver"></span></p>`;

  bindStepper(el, 'persons', () => s.persons, (v) => { s.persons = v; save('settings'); });
  $('#sdiets', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-diet]');
    if (!b) return;
    const id = b.dataset.diet;
    s.diets = s.diets.includes(id) ? s.diets.filter((d) => d !== id) : [...s.diets, id];
    b.classList.toggle('on');
    save('settings');
  });
  $('#auto-translate', el).addEventListener('change', (e) => { s.autoTranslate = e.target.checked; save('settings'); });
  $('#public-proxy', el).addEventListener('change', (e) => { s.publicProxy = e.target.checked; save('settings'); });
  $('#proxy', el).addEventListener('change', (e) => { s.proxy = e.target.value.trim(); save('settings'); toast('Enregistré'); });
  $('#relay-test', el).addEventListener('click', async () => {
    const out = $('#relay-state', el);
    if (!relayBase()) { out.textContent = 'Aucun relais réglé.'; return; }
    out.textContent = 'Test…';
    try {
      const res = await fetch(relayBase() + '/ping');
      const d = await res.json();
      out.textContent = !res.ok ? `❌ ${d.error || res.status}`
        : !d.ia ? '⚠️ Relais OK, mais la clé Gemini n’est pas réglée'
          : (d.version || 0) < RELAY_VERSION ? '⚠️ Relais à mettre à jour : recolle le code de worker/relais-cloudflare.js sur Cloudflare'
            : '✅ Relais OK, IA prête (vidéos et photos)';
    } catch { out.textContent = '❌ Relais injoignable (adresse incorrecte ou pas de connexion)'; }
  });

  $('#export', el).addEventListener('click', async () => {
    const json = JSON.stringify(exportData(), null, 1);
    const name = `mes-recettes-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Sauvegarde Mes recettes' }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('#import-file', el).addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const replace = await confirmModal('Remplacer toutes tes données par cette sauvegarde ? (Annuler = ajouter seulement les recettes manquantes)', 'Remplacer');
      const n = importData(data, { merge: !replace });
      toast(`✅ ${n} recette(s) dans la sauvegarde`);
    } catch (err) {
      toast('❌ ' + err.message);
    }
    e.target.value = '';
  });
  $('#wipe', el).addEventListener('click', async () => {
    if (!(await confirmModal('Effacer toutes tes recettes, ta liste de courses et tes menus ? Pense à exporter avant !', 'Tout effacer'))) return;
    state.recipes = []; state.shopping = []; state.menu = { ...state.menu, slots: {} };
    ['recipes', 'shopping', 'menu'].forEach(save);
    toast('Données effacées');
  });

  (async () => {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    if (est) $('#storage', el).textContent = `Espace utilisé : ${(est.usage / 1048576).toFixed(1)} Mo${persisted ? ' · stockage protégé ✅' : ''}`;
  })();
  $('#ver', el).textContent = window.APP_VERSION || '';
  return { title: 'Réglages', back: true };
}
