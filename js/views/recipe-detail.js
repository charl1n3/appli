// Fiche recette : portions ajustables, kcal, ingrédients à cocher, étapes, vidéo d'origine.
import { categoryById } from '../data.js';
import { state, getRecipe, saveRecipe, deleteRecipe, totalTime, save } from '../store.js';
import { formatIngredient, ingredientToText } from '../ingredients.js';
import { kcalInfo, estimateKcal } from '../nutrition.js';
import { videoInfo } from '../importer.js';
import { addRecipeToShopping } from '../shopping.js';
import { shareRecipe, unshareRecipe } from '../carnet.js';
import { esc, $, $$, thumb, tagChips, fmtTime, toast, confirmModal, stepper, bindStepper, emptyState, shareOrCopy } from '../ui.js';

let wakeLock = null;
async function setWakeLock(on) {
  try {
    if (on && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      return true;
    }
    await wakeLock?.release();
    wakeLock = null;
  } catch { return false; }
  return false;
}
export const releaseWakeLock = () => setWakeLock(false);

export function render(el, { id }) {
  const r = getRecipe(decodeURIComponent(id));
  if (!r) {
    el.innerHTML = emptyState('🤷', 'Recette introuvable', 'Elle a peut-être été supprimée.', '<a class="btn primary" href="#/recettes">Retour aux recettes</a>');
    return { title: 'Recette', back: true };
  }
  let persons = r.servings || state.settings.persons || 4;
  const cat = categoryById(r.category);
  const video = videoInfo(r.sourceUrl);
  const kcal = kcalInfo(r);
  const est = estimateKcal(r);

  const ingList = () => (r.ingredients || []).map((ing, i) => {
    const { qty, name } = formatIngredient(ing, persons / (r.servings || persons));
    return `<li><label class="check"><input type="checkbox" data-ing="${i}"><span><b>${esc(qty)}</b> ${esc(name)}</span></label></li>`;
  }).join('');

  el.innerHTML = `
    <article class="recipe">
      <div class="hero">${thumb(r, 'big')}</div>
      <h2 class="recipe-title">${esc(r.title || 'Sans titre')}</h2>
      <div class="meta-row">
        <span class="pill cat-${cat.id}">${cat.emoji} ${cat.label}</span>
        ${r.prepTime ? `<span class="pill">🔪 ${fmtTime(r.prepTime)}</span>` : ''}
        ${r.cookTime ? `<span class="pill">🔥 Cuisson ${fmtTime(r.cookTime)}</span>` : ''}
        ${totalTime(r) && r.prepTime && r.cookTime ? `<span class="pill">⏱️ ${fmtTime(totalTime(r))}</span>` : ''}
      </div>
      ${kcal ? `<div class="kcal-box">
        <div><span class="kcal-num">${kcal.estimated ? '≈ ' : ''}${kcal.perPortion}</span> kcal <span class="muted">par portion</span></div>
        <div class="small muted">${kcal.estimated
    ? `Estimation à partir des ingrédients${est.unknown.length ? ` · non comptés : ${esc(est.unknown.slice(0, 4).join(', '))}${est.unknown.length > 4 ? '…' : ''}` : ''}`
    : 'Valeur saisie'} · <b id="kcal-total">${kcal.perPortion * persons}</b> kcal pour <span class="p-count">${persons}</span> pers.</div>
      </div>` : ''}
      <div class="tags">${tagChips(r)}</div>

      ${r.builtin ? `<div class="notice">💡 Recette d’idée fournie avec l’appli. Ajoute-la à tes recettes pour la modifier.</div>` : ''}
      ${!r.builtin && state.carnet ? (r.carnet
    ? `<div class="notice carnet-notice"><span>👨‍👩‍👧 Dans le carnet <b>« ${esc(state.carnet.name)} »</b>${r.author ? ` · ajoutée par ${esc(r.author)}` : ''}${r.editor && r.editor !== r.author ? ` · modifiée par ${esc(r.editor)}` : ''}</span>
         <button class="btn small ghost" id="unshare">Retirer du carnet</button></div>`
    : `<div class="notice carnet-notice"><span>🔒 Recette privée</span> <button class="btn small" id="share-carnet">👨‍👩‍👧 Partager dans le carnet</button></div>`) : ''}

      <div class="actions-bar">
        <button class="btn primary" id="to-shop">🛒 Ajouter aux courses</button>
        ${r.builtin
    ? '<button class="btn" id="adopt">➕ Ajouter à mes recettes</button>'
    : `<button class="btn icon" id="fav" aria-label="Favori">${r.favorite ? '⭐' : '☆'}</button>
           <a class="btn icon" href="#/recette/${encodeURIComponent(r.id)}/modifier" aria-label="Modifier">✏️</a>`}
        <button class="btn icon" id="share" aria-label="Partager">📤</button>
      </div>

      <section class="block">
        <div class="block-head">
          <h3>Ingrédients</h3>
          ${stepper(persons, { label: persons > 1 ? 'personnes' : 'personne' })}
        </div>
        <ul class="ing-list" id="ings">${ingList() || '<li class="muted">Aucun ingrédient</li>'}</ul>
        <p class="small muted" id="scale-note">${r.servings ? `Recette d’origine pour ${r.servings} pers. Les quantités s’ajustent automatiquement.` : ''}</p>
      </section>

      <section class="block">
        <div class="block-head"><h3>Préparation</h3>
          <label class="switch small"><input type="checkbox" id="wake"> <span>🔆 Écran allumé</span></label>
        </div>
        <ol class="steps">${(r.steps || []).map((s, i) => `<li data-step="${i}"><span>${esc(s)}</span></li>`).join('') || '<li class="muted">Aucune étape</li>'}</ol>
        <p class="small muted">Touche une étape pour la marquer comme faite.</p>
      </section>

      ${r.notes ? `<section class="block"><h3>Notes</h3><p class="notes">${esc(r.notes).replace(/\n/g, '<br>')}</p></section>` : ''}

      ${r.sourceUrl ? `<section class="block">
        <h3>Source</h3>
        ${video?.embed ? `<div id="video-slot"><button class="btn" id="show-video">▶️ Afficher la vidéo ${esc(video.platform)}</button></div>` : ''}
        <a class="link" href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">🔗 Ouvrir la recette d’origine${video ? ` (${esc(video.platform)})` : ''}</a>
      </section>` : ''}

      ${!r.builtin ? `<div class="row center danger-zone"><button class="btn ghost danger-text" id="delete">🗑️ Supprimer la recette</button></div>` : ''}
    </article>`;

  bindStepper(el, 'persons', () => persons, (v) => {
    persons = v;
    $('#ings', el).innerHTML = ingList();
    $('.step-val', el).lastChild.textContent = v > 1 ? ' personnes' : ' personne';
    if ($('#kcal-total', el)) { $('#kcal-total', el).textContent = kcal.perPortion * persons; $('.p-count', el).textContent = persons; }
  });

  $('#ings', el).addEventListener('change', (e) => e.target.closest('li')?.classList.toggle('done', e.target.checked));
  $$('.steps li[data-step]', el).forEach((li) => li.addEventListener('click', () => li.classList.toggle('done')));

  $('#to-shop', el).addEventListener('click', () => {
    addRecipeToShopping(r, persons);
    toast(`🛒 Ingrédients ajoutés pour ${persons} pers.`);
  });
  $('#adopt', el)?.addEventListener('click', () => {
    const copy = saveRecipe({ ...structuredClone(r), id: null, builtin: false, servings: r.servings });
    toast('✅ Ajoutée à tes recettes');
    location.hash = `#/recette/${copy.id}`;
  });
  $('#fav', el)?.addEventListener('click', (e) => {
    r.favorite = !r.favorite;
    save('recipes');
    e.currentTarget.textContent = r.favorite ? '⭐' : '☆';
    toast(r.favorite ? '⭐ Ajoutée aux favoris' : 'Retirée des favoris');
  });
  $('#share', el).addEventListener('click', () => {
    const f = persons / (r.servings || persons);
    const txt = `${r.title} (${persons} pers.)\n\nIngrédients :\n${(r.ingredients || []).map((i) => '• ' + ingredientToText(i, f)).join('\n')}\n\nPréparation :\n${(r.steps || []).map((s, i) => `${i + 1}. ${s}`).join('\n')}${r.sourceUrl ? `\n\nSource : ${r.sourceUrl}` : ''}`;
    shareOrCopy(txt, r.title);
  });
  $('#wake', el).addEventListener('change', async (e) => {
    const ok = await setWakeLock(e.target.checked);
    if (e.target.checked && !ok) { e.target.checked = false; toast('Cette fonction n’est pas disponible sur ce navigateur'); }
  });
  $('#show-video', el)?.addEventListener('click', () => {
    $('#video-slot', el).innerHTML = `<div class="video ${video.platform === 'YouTube' ? 'wide' : 'tall'}"><iframe src="${esc(video.embed)}" allowfullscreen loading="lazy" allow="encrypted-media; picture-in-picture"></iframe></div>`;
  });
  $('#share-carnet', el)?.addEventListener('click', () => {
    shareRecipe(r);
    toast('👨‍👩‍👧 Recette partagée dans le carnet');
    render(el, { id });
  });
  $('#unshare', el)?.addEventListener('click', async () => {
    if (!(await confirmModal('Retirer cette recette du carnet ? Elle disparaîtra chez les autres membres, mais tu gardes ta copie.', 'Retirer'))) return;
    unshareRecipe(r);
    toast('Recette retirée du carnet');
    render(el, { id });
  });
  $('#delete', el)?.addEventListener('click', async () => {
    const msg = r.carnet && state.carnet
      ? `Supprimer « ${r.title} » ? Elle sera supprimée pour tous les membres du carnet.`
      : `Supprimer « ${r.title} » ? Cette action est définitive.`;
    if (await confirmModal(msg, 'Supprimer')) {
      deleteRecipe(r.id);
      toast('Recette supprimée');
      location.hash = '#/recettes';
    }
  });
  return { title: r.builtin ? 'Idée de recette' : 'Recette', back: true };
}
