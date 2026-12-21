// Page « Carnet partagé » : créer ou rejoindre un carnet, inviter, choisir les recettes à partager.
import { state, save } from '../store.js';
import {
  carnetConfigured, createCarnet, joinCarnet, leaveCarnet, normalizeCode, sync,
  shareRecipe, carnetRecipes, carnetMembers,
} from '../carnet.js';
import { esc, $, toast, recipeCard, modal, confirmModal, shareOrCopy, emptyState, thumb } from '../ui.js';

const appUrl = () => location.origin + location.pathname;

function ago(ts) {
  if (!ts) return 'jamais';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 10) return 'à l’instant';
  if (s < 60) return `il y a ${s} s`;
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function renderSetup(el, query) {
  const code = normalizeCode(query.get('code') || '');
  el.innerHTML = `
    <p class="lead">Un carnet partagé, c’est une collection de recettes commune à plusieurs téléphones (par exemple toi et ta famille). Chacune peut ajouter, modifier ou supprimer les recettes du carnet, et tout le monde voit les changements.</p>
    <section class="block">
      <h3>✨ Créer un carnet</h3>
      <label class="field"><span>Nom du carnet</span><input id="c-name" value="Carnet de famille" maxlength="40"></label>
      <label class="field"><span>Ton prénom <small>(visible par les membres)</small></span><input id="c-pseudo" value="${esc(state.settings.pseudo || '')}" maxlength="24" placeholder="Ex. Léa"></label>
      <button class="btn primary big" id="create">Créer le carnet</button>
    </section>
    <section class="block" id="join-block">
      <h3>🔑 Rejoindre un carnet</h3>
      <p class="small muted">Quelqu’un t’a envoyé un code ? Entre-le ici.</p>
      <label class="field"><span>Code du carnet</span><input id="j-code" value="${esc(code)}" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" class="code-input"></label>
      <label class="field"><span>Ton prénom <small>(visible par les membres)</small></span><input id="j-pseudo" value="${esc(state.settings.pseudo || '')}" maxlength="24" placeholder="Ex. Maman"></label>
      <button class="btn primary big" id="join">Rejoindre</button>
    </section>
    <p class="small muted">🔒 Seules les personnes qui ont le code peuvent voir le carnet : ne le partage qu’avec tes proches. Tes autres recettes restent privées sur ton téléphone.</p>`;

  $('#j-code', el).addEventListener('input', (e) => { e.target.value = normalizeCode(e.target.value); });
  const busy = (btn, on, label) => { btn.disabled = on; btn.innerHTML = on ? '<span class="spinner"></span> Un instant…' : label; };

  $('#create', el).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const name = $('#c-name', el).value.trim() || 'Carnet de famille';
    const pseudo = $('#c-pseudo', el).value.trim();
    if (!pseudo) return toast('Indique ton prénom');
    state.settings.pseudo = pseudo;
    save('settings');
    busy(btn, true);
    try {
      await createCarnet(name, pseudo);
      toast('✅ Carnet créé');
      if (state.recipes.length) setTimeout(() => openShareMany(() => render(el, {}, new URLSearchParams())), 300);
      render(el, {}, new URLSearchParams());
    } catch (err) {
      toast('❌ ' + (navigator.onLine ? err.message : 'Pas de connexion internet'));
      busy(btn, false, 'Créer le carnet');
    }
  });
  $('#join', el).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const pseudo = $('#j-pseudo', el).value.trim();
    if (!pseudo) return toast('Indique ton prénom');
    state.settings.pseudo = pseudo;
    save('settings');
    busy(btn, true);
    try {
      await joinCarnet($('#j-code', el).value, pseudo);
      toast(`✅ Bienvenue dans « ${state.carnet.name} »`);
      render(el, {}, new URLSearchParams());
    } catch (err) {
      toast('❌ ' + (navigator.onLine ? err.message : 'Pas de connexion internet'));
      busy(btn, false, 'Rejoindre');
    }
  });
  if (code) $('#join-block', el).scrollIntoView({ block: 'center' });
}

/** Fenêtre pour choisir plusieurs de mes recettes à mettre dans le carnet. */
export function openShareMany(onDone) {
  const mine = state.recipes.filter((r) => !r.carnet);
  if (!mine.length) return toast('Toutes tes recettes sont déjà dans le carnet');
  const md = modal(`<h3>Partager des recettes dans le carnet</h3>
    <p class="small muted">Choisis les recettes que les membres pourront voir et modifier.</p>
    <div class="row"><button class="btn small ghost" id="all">Tout sélectionner</button></div>
    <div class="pick-list">${mine.map((r) => `<label class="pick">${thumb(r, 'xs')}<span>${esc(r.title)}</span><input type="checkbox" value="${esc(r.id)}" class="pick-check"></label>`).join('')}</div>
    <div class="row end"><button class="btn ghost" data-close>Annuler</button><button class="btn primary" id="ok">Partager</button></div>`);
  $('#all', md).addEventListener('click', () => md.querySelectorAll('.pick-check').forEach((c) => { c.checked = true; }));
  $('#ok', md).addEventListener('click', () => {
    const ids = [...md.querySelectorAll('.pick-check:checked')].map((c) => c.value);
    for (const id of ids) { const r = state.recipes.find((x) => x.id === id); if (r) shareRecipe(r); }
    md.close();
    if (ids.length) toast(`👨‍👩‍👧 ${ids.length} recette${ids.length > 1 ? 's' : ''} partagée${ids.length > 1 ? 's' : ''}`);
    onDone?.();
  });
}

export function render(el, params, query) {
  if (!carnetConfigured()) {
    el.innerHTML = emptyState('🔧', 'Carnet partagé pas encore activé',
      'Il faut d’abord relier l’appli à un projet Firebase gratuit (voir le README, section « Carnet partagé »).');
    return { title: 'Carnet partagé', back: true };
  }
  if (!state.carnet) {
    renderSetup(el, query);
    return { title: 'Carnet partagé', back: true };
  }

  const draw = () => {
    const c = state.carnet;
    if (!c || !$('#c-stats', el)) return;
    const list = carnetRecipes();
    $('#c-stats', el).innerHTML = `${list.length} recette${list.length > 1 ? 's' : ''} · membres : ${esc(carnetMembers().join(', '))}`;
    $('#c-sync', el).innerHTML = c.lastError
      ? `⚠️ ${esc(c.lastError)} · dernier essai ${ago(c.lastSyncAt)}`
      : `✅ Synchronisé ${ago(c.lastSyncAt)}`;
    $('#c-list', el).innerHTML = list.length
      ? `<div class="grid">${list.map((r) => recipeCard(r, { extra: r.author ? `<span class="badge-mine">Ajoutée par ${esc(r.author)}</span>` : '' })).join('')}</div>`
      : emptyState('📭', 'Le carnet est vide', 'Partage tes recettes avec le bouton ci-dessus, ou depuis une fiche recette.');
  };

  const c = state.carnet;
  el.innerHTML = `
    <section class="block carnet-head">
      <h3>👨‍👩‍👧 ${esc(c.name)}</h3>
      <p class="small muted" id="c-stats"></p>
      <div class="code-box"><span class="small muted">Code d’invitation</span><b>${esc(c.code)}</b></div>
      <div class="row wrap">
        <button class="btn primary" id="invite">📤 Inviter quelqu’un</button>
        <button class="btn" id="copy">📋 Copier le code</button>
      </div>
      <p class="small muted" id="c-sync"></p>
      <div class="row wrap">
        <button class="btn small" id="sync">🔄 Synchroniser</button>
        <button class="btn small" id="share-many">➕ Partager mes recettes</button>
      </div>
    </section>
    <div id="c-list"></div>
    <div class="row center"><button class="btn small ghost danger-text" id="leave">Quitter le carnet</button></div>`;

  $('#invite', el).addEventListener('click', () => shareOrCopy(
    `Rejoins mon carnet de recettes « ${c.name} » 🍲\n\n1. Ouvre ${appUrl()} et installe l’appli (Partager → Sur l’écran d’accueil)\n2. Dans l’appli : ⚙️ Réglages → Carnet partagé → Rejoindre\n3. Entre le code : ${c.code}`,
    'Carnet de recettes',
  ));
  $('#copy', el).addEventListener('click', async () => { await navigator.clipboard.writeText(c.code); toast('📋 Code copié'); });
  $('#sync', el).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const res = await sync();
    btn.disabled = false;
    toast(res.error ? '⚠️ Synchronisation impossible' : res.changed ? `🔄 ${res.changed} recette(s) mise(s) à jour` : '✅ Tout est à jour');
    draw();
  });
  $('#share-many', el).addEventListener('click', () => openShareMany(draw));
  $('#leave', el).addEventListener('click', async () => {
    if (!(await confirmModal('Quitter le carnet ? Tu gardes une copie de ses recettes sur ton téléphone, mais tu ne verras plus les changements des autres.', 'Quitter'))) return;
    leaveCarnet({ keep: true });
    toast('Tu as quitté le carnet');
    render(el, params, new URLSearchParams());
  });

  // La page peut avoir changé entre-temps : on arrête d'écouter dès qu'elle n'est plus affichée
  const onSync = () => { if ($('#c-stats', el)) draw(); else window.removeEventListener('carnet-sync', onSync); };
  window.addEventListener('carnet-sync', onSync);
  draw();
  sync();
  return { title: 'Carnet partagé', back: true };
}
