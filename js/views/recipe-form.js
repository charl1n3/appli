// Formulaire de création / modification d'une recette (aussi utilisé après un import).
import { CATEGORIES, DIETS } from '../data.js';
import { state, getRecipe, saveRecipe } from '../store.js';
import { parseIngredient, ingredientToText, suggestTags } from '../ingredients.js';
import { estimateKcal } from '../nutrition.js';
import { isEnglish, translateRecipe } from '../translate.js';
import { videoAiAvailable, fetchVideoRecipe } from '../importer.js';
import { esc, $, $$, toast, emptyState, goBack } from '../ui.js';

function resizeImage(file, max = 900) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function render(el, params, query) {
  let r;
  let isDraft = false;
  if (params.id) {
    r = getRecipe(decodeURIComponent(params.id));
    if (!r || r.builtin) {
      el.innerHTML = emptyState('🤷', 'Recette introuvable', '', '<a class="btn primary" href="#/recettes">Retour</a>');
      return { title: 'Modifier', back: true };
    }
    r = structuredClone(r);
  } else if (query.get('draft') && state.draft) {
    r = structuredClone(state.draft);
    isDraft = true;
  } else {
    r = { title: '', category: query.get('cat') || 'plat', servings: state.settings.persons || 4, ingredients: [], steps: [], tags: [] };
  }
  let image = r.image || '';

  const selectableDiets = DIETS.filter((d) => !d.auto);
  el.innerHTML = `
    <form class="form" id="rform" autocomplete="off">
      ${isDraft ? `<div class="notice ok">✨ Recette importée${r.video ? ` depuis ${esc(r.video)}` : ''} : vérifie et complète avant d’enregistrer.${
    !r.ingredients?.length ? '<br><b>Aucun ingrédient trouvé.</b> Copie la description de la vidéo ou la liste d’ingrédients et colle-la ci-dessous.' : ''}${
    r.translated ? '<br>🌍 Traduite de l’anglais (mesures américaines converties en grammes, ml et °C).' : ''}${
    r.ai ? '<br>🤖 Recette rédigée par l’IA d’après la vidéo : relis bien les quantités.' : ''}</div>` : ''}
      ${videoAiAvailable(r.sourceUrl) && !r.ingredients?.length ? `<div class="notice translate-bar" id="ai-bar">🤖 La recette est dans la vidéo ?
        <button type="button" class="btn small primary" id="ai-read">Lire la vidéo avec l’IA</button></div>` : ''}
      <div class="notice translate-bar hidden" id="translate-bar">🌍 Cette recette semble être en anglais.
        <button type="button" class="btn small primary" id="translate">Traduire en français</button></div>

      <label class="field"><span>Nom de la recette *</span>
        <input name="title" required value="${esc(r.title)}" placeholder="Ex. Lasagnes de mamie"></label>

      <div class="field"><span>Catégorie</span>
        <div class="segmented" id="cat">${CATEGORIES.map((c) => `<button type="button" data-cat="${c.id}" class="${r.category === c.id ? 'on' : ''}">${c.emoji} ${c.label}</button>`).join('')}</div>
      </div>

      <div class="row3">
        <label class="field"><span>Personnes</span><input name="servings" type="number" min="1" max="100" inputmode="numeric" value="${esc(r.servings || '')}"></label>
        <label class="field"><span>Préparation (min)</span><input name="prepTime" type="number" min="0" inputmode="numeric" value="${esc(r.prepTime || '')}"></label>
        <label class="field"><span>Cuisson (min)</span><input name="cookTime" type="number" min="0" inputmode="numeric" value="${esc(r.cookTime || '')}"></label>
      </div>

      <div class="field"><span>Photo</span>
        <div class="photo-row">
          <div class="photo-preview" id="photo-preview">📷${image ? `<img src="${esc(image)}" alt="" onerror="this.remove()">` : ''}</div>
          <div class="col">
            <label class="btn small">📷 Choisir une photo<input type="file" accept="image/*" id="photo" hidden></label>
            <button type="button" class="btn small ghost ${image ? '' : 'hidden'}" id="photo-del">Retirer</button>
          </div>
        </div>
      </div>

      <label class="field"><span>Ingrédients <small>(un par ligne, ex. « 200 g de farine »)</small></span>
        <textarea name="ingredients" rows="8" placeholder="200 g de farine&#10;3 œufs&#10;25 cl de lait&#10;1 pincée de sel">${esc((r.ingredients || []).map((i) => ingredientToText(i)).join('\n'))}</textarea></label>
      <details class="paste-help"><summary>📋 Coller une recette entière (description Insta, texte…)</summary>
        <textarea id="paste" rows="5" placeholder="Colle ici le texte : les ingrédients et les étapes seront détectés automatiquement."></textarea>
        <button type="button" class="btn small" id="paste-go">Analyser le texte</button>
      </details>

      <label class="field"><span>Étapes <small>(une par ligne)</small></span>
        <textarea name="steps" rows="8" placeholder="Préchauffer le four à 180 °C.&#10;Mélanger la farine et les œufs…">${esc((r.steps || []).join('\n'))}</textarea></label>

      <label class="field"><span>Calories par portion <small>(laisser vide = estimation auto)</small></span>
        <input name="kcal" type="number" min="0" inputmode="numeric" value="${esc(r.kcal || '')}" id="kcal"></label>

      <div class="field"><span>Régimes & options</span>
        <div class="chips wrap" id="tags">${selectableDiets.map((d) => `<button type="button" class="chip ${(r.tags || []).includes(d.id) ? 'on' : ''}" data-tag="${d.id}">${d.emoji} ${esc(d.label)}</button>`).join('')}</div>
        <button type="button" class="btn small ghost" id="detect">🔎 Détecter d’après les ingrédients</button>
        ${r.tagsSuggested ? '<p class="small muted">Les régimes « sans … » ont été pré-cochés d’après les ingrédients : vérifie-les.</p>' : ''}
        <p class="small muted">« Rapide » et « Léger » sont calculés automatiquement (temps et kcal).</p>
      </div>

      <label class="field"><span>Lien de la recette d’origine</span>
        <input name="sourceUrl" type="url" inputmode="url" value="${esc(r.sourceUrl || '')}" placeholder="https://…"></label>

      <label class="field"><span>Notes</span>
        <textarea name="notes" rows="3" placeholder="Astuces, variantes…">${esc(r.notes || '')}</textarea></label>

      <div class="sticky-save"><button class="btn primary big" type="submit">💾 Enregistrer</button></div>
    </form>`;

  const form = $('#rform', el);
  let category = r.category || 'plat';
  let tags = new Set(r.tags || []);

  const readIngredients = () => form.ingredients.value.split('\n').map((l) => l.trim()).filter(Boolean).map(parseIngredient).filter(Boolean);
  const updateKcalPlaceholder = () => {
    const est = estimateKcal({ ingredients: readIngredients(), servings: +form.servings.value || 1 });
    $('#kcal', el).placeholder = est.total ? `Estimation : ≈ ${est.perPortion} kcal` : 'Ex. 450';
  };
  form.ingredients.addEventListener('input', updateKcalPlaceholder);
  form.servings.addEventListener('input', updateKcalPlaceholder);
  updateKcalPlaceholder();

  $('#cat', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    category = b.dataset.cat;
    $$('#cat button', el).forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#tags', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    const t = b.dataset.tag;
    tags.has(t) ? tags.delete(t) : tags.add(t);
    b.classList.toggle('on', tags.has(t));
  });
  $('#detect', el).addEventListener('click', () => {
    const ings = readIngredients();
    if (!ings.length) return toast('Ajoute d’abord des ingrédients');
    const auto = new Set(['sans-gluten', 'sans-lactose', 'vegetarien', 'vegan', 'sans-oeuf', 'sans-fruits-a-coque', 'sans-sucre']);
    const sug = suggestTags(ings);
    for (const t of auto) { if (sug.includes(t)) tags.add(t); else tags.delete(t); }
    $$('#tags [data-tag]', el).forEach((b) => b.classList.toggle('on', tags.has(b.dataset.tag)));
    toast('Régimes mis à jour : vérifie-les 👀');
  });
  // Traduction manuelle (recette en anglais tapée ou collée)
  const lines = (v) => v.split('\n').map((l) => l.trim()).filter(Boolean);
  const checkEnglish = () => {
    const en = isEnglish([form.title.value, form.ingredients.value, form.steps.value].join('\n'));
    $('#translate-bar', el).classList.toggle('hidden', !en);
  };
  ['title', 'ingredients', 'steps'].forEach((n) => form[n].addEventListener('change', checkEnglish));
  checkEnglish();
  $('#translate', el).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Traduction…';
    try {
      const t = await translateRecipe({ title: form.title.value.trim(), ingredientLines: lines(form.ingredients.value), steps: lines(form.steps.value) });
      form.title.value = t.title;
      form.ingredients.value = t.ingredients.map((i) => ingredientToText(i)).join('\n');
      form.steps.value = t.steps.join('\n');
      updateKcalPlaceholder();
      $('#translate-bar', el).classList.add('hidden');
      toast('🌍 Traduit en français : vérifie les quantités');
    } catch (err) {
      console.warn(err);
      toast('Traduction impossible (pas de connexion ?)');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Traduire en français';
    }
  });

  // Lecture de la vidéo par l'IA (relais Cloudflare + Gemini)
  $('#ai-read', el)?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> L’IA regarde la vidéo…';
    try {
      const d = await fetchVideoRecipe(form.sourceUrl.value.trim() || r.sourceUrl);
      if (d.title && !form.title.value.trim()) form.title.value = d.title;
      if (d.servings) form.servings.value = d.servings;
      if (d.prepTime && !form.prepTime.value) form.prepTime.value = d.prepTime;
      if (d.cookTime && !form.cookTime.value) form.cookTime.value = d.cookTime;
      form.ingredients.value = d.ingredients.map((i) => ingredientToText(i)).join('\n');
      form.steps.value = d.steps.join('\n');
      form.notes.value = [form.notes.value.trim(), d.notes].filter(Boolean).join('\n');
      if (d.category) $(`#cat [data-cat="${d.category}"]`, el)?.click();
      if (d.image && !image) {
        image = d.image;
        $('#photo-preview', el).innerHTML = `<img src="${esc(image)}" alt="">`;
        $('#photo-del', el).classList.remove('hidden');
      }
      updateKcalPlaceholder();
      $('#ai-bar', el).remove();
      toast('🤖 Recette trouvée : vérifie les quantités');
    } catch (err) {
      toast('😕 ' + err.message);
      btn.disabled = false;
      btn.textContent = 'Lire la vidéo avec l’IA';
    }
  });

  $('#paste-go', el).addEventListener('click', async () => {
    const { parseRecipeText } = await import('../importer.js');
    const p = parseRecipeText($('#paste', el).value);
    if (p.ingredients.length) form.ingredients.value = [form.ingredients.value.trim(), ...p.ingredients.map((i) => ingredientToText(i))].filter(Boolean).join('\n');
    if (p.steps.length) form.steps.value = [form.steps.value.trim(), ...p.steps].filter(Boolean).join('\n');
    if (p.title && !form.title.value) form.title.value = p.title;
    if (p.servings && !form.servings.value) form.servings.value = p.servings;
    updateKcalPlaceholder();
    checkEnglish();
    toast(`${p.ingredients.length} ingrédient(s) et ${p.steps.length} étape(s) détectés`);
    $('.paste-help', el).open = false;
  });

  $('#photo', el).addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      image = await resizeImage(f);
      $('#photo-preview', el).innerHTML = `<img src="${image}" alt="">`;
      $('#photo-del', el).classList.remove('hidden');
    } catch { toast('Impossible de lire cette image'); }
  });
  $('#photo-del', el).addEventListener('click', () => {
    image = '';
    $('#photo-preview', el).textContent = '📷';
    $('#photo-del', el).classList.add('hidden');
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    if (!title) return toast('Donne un nom à ta recette');
    const recipe = {
      ...r,
      title,
      category,
      servings: +form.servings.value || state.settings.persons || 4,
      prepTime: +form.prepTime.value || null,
      cookTime: +form.cookTime.value || null,
      kcal: +form.kcal.value || null,
      image,
      ingredients: readIngredients(),
      steps: form.steps.value.split('\n').map((s) => s.trim()).filter(Boolean),
      tags: [...tags],
      sourceUrl: form.sourceUrl.value.trim(),
      notes: form.notes.value.trim(),
    };
    delete recipe.tagsSuggested;
    delete recipe.video;
    delete recipe.partial;
    delete recipe.description;
    if (isDraft) delete recipe.id;
    const saved = saveRecipe(recipe);
    if (isDraft) state.draft = null;
    toast('✅ Recette enregistrée');
    if (params.id) goBack(`#/recette/${saved.id}`);
    else location.replace(`#/recette/${saved.id}`);
  });

  return { title: params.id ? 'Modifier la recette' : isDraft ? 'Vérifier l’import' : 'Nouvelle recette', back: true };
}
