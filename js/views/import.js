// Page d'import : lien (Marmiton, blog…), vidéo (Instagram, TikTok, YouTube) ou texte collé.
import { state } from '../store.js';
import { buildDraft, fetchRecipeFromUrl, fromJsonLd, videoInfo, firstUrl, bookmarkletCode, draftIsEnglish, translateDraft,
  parseRecipeText, videoAiAvailable, fetchVideoRecipe } from '../importer.js';
import { esc, $, toast } from '../ui.js';

const isIosSafariTab = () => navigator.standalone === false; // iPhone/iPad, hors appli installée

// Ouvre le brouillon ; s'il est en anglais, il est d'abord traduit en français.
async function goToDraft(draft, onStatus) {
  const hash = location.hash;
  if (state.settings.autoTranslate !== false && draftIsEnglish(draft)) {
    onStatus?.('<span class="spinner"></span> 🌍 Recette en anglais détectée, traduction en français…');
    try {
      draft = await translateDraft(draft);
    } catch (e) {
      console.warn(e);
      toast('Traduction impossible pour le moment : recette gardée en anglais');
    }
    onStatus?.('');
    if (location.hash !== hash) return; // on a quitté la page entre-temps
  }
  delete draft.rawIngredients;
  state.draft = draft;
  location.hash = '#/nouvelle?draft=1';
}

export const appUrl = () => location.origin + location.pathname;

export function render(el, params, query) {
  // Arrivée depuis le favori « Importer dans Mes recettes » (bookmarklet)
  const d = query.get('d');
  if (d) {
    let data;
    try { data = JSON.parse(d); } catch { data = null; }
    if (data) {
      if (isIosSafariTab()) {
        // Sur iPhone, l'appli installée et Safari ne partagent pas leurs données : on passe par le presse-papiers.
        const code = 'RECETTE:' + JSON.stringify(data);
        el.innerHTML = `<div class="notice">📱 <b>Presque fini !</b><br>Sur iPhone, l’appli installée ne voit pas les données de Safari.
          Copie la recette, puis ouvre l’appli « Mes recettes » → ＋ → <i>Coller un texte</i>.</div>
          <h3>${esc(data.name || 'Recette')}</h3>
          <button class="btn primary big" id="copy">📋 Copier la recette</button>
          <p class="small muted">Ou bien <a href="#" id="here">l’enregistrer dans Safari</a> (si tu n’utilises pas l’appli installée).</p>`;
        $('#copy', el).addEventListener('click', async () => {
          await navigator.clipboard.writeText(code);
          toast('📋 Copié ! Ouvre maintenant l’appli');
        });
        $('#here', el).addEventListener('click', (e) => { e.preventDefault(); goToDraft(buildDraft({ data: fromJsonLd(data, data.url) })); });
        return { title: 'Importer', back: true };
      }
      el.innerHTML = '<div id="status" class="status"></div>';
      goToDraft(buildDraft({ data: fromJsonLd(data, data.url) }), (html) => { $('#status', el).innerHTML = html; });
      return { title: 'Importer', back: true };
    }
  }

  const prefillUrl = query.get('url') || '';
  const prefillText = query.get('text') || '';
  const textMode = query.get('mode') === 'texte';

  el.innerHTML = `
    <div class="import">
      <p class="lead">Ajoute une recette trouvée ailleurs : un lien de site de recettes, une vidéo, ou du texte copié.</p>

      <label class="field"><span>🔗 Lien de la recette ou de la vidéo</span>
        <input id="url" type="url" inputmode="url" placeholder="https://www.marmiton.org/recettes/…" value="${esc(prefillUrl)}"></label>
      <div id="url-hint" class="small muted"></div>

      <label class="field"><span>📋 Texte de la recette <small>(${videoAiAvailable('https://www.instagram.com/reel/x/') ? 'facultatif' : 'facultatif pour un site, conseillé pour une vidéo'})</small></span>
        <textarea id="text" rows="${textMode ? 10 : 5}" placeholder="Colle ici la description de la vidéo Insta/TikTok, une liste d’ingrédients, un message…">${esc(prefillText)}</textarea></label>

      <button class="btn primary big" id="go">✨ Importer</button>
      <div id="status" class="status"></div>

      <details class="help">
        <summary>💡 Comment ça marche ?</summary>
        <ul>
          <li><b>Sites de recettes</b> (Marmiton, 750g, Cuisine AZ, CuisineActuelle, la plupart des blogs) : colle le lien, le titre, les ingrédients, les étapes, les temps et la photo sont récupérés automatiquement.</li>
          <li><b>Instagram, TikTok, YouTube</b> : ${videoAiAvailable('https://www.instagram.com/reel/x/')
    ? 'colle simplement le lien : l’IA regarde la vidéo (ce qui est dit et écrit à l’écran) et rédige la recette en français. Pour TikTok, seule la description est lue.'
    : 'une vidéo ne contient pas la recette « en texte ». Colle le lien <i>et</i> la description de la vidéo (ouvre la publication → copie le texte sous la vidéo). Les ingrédients sont détectés, et la vidéo reste visible dans la fiche.'}</li>
          <li><b>Depuis l’appli Instagram ou Marmiton sur Android</b> : bouton Partager → « Mes recettes » (une fois l’appli installée).</li>
          <li>Si un site refuse l’import par lien, utilise le favori ci-dessous ou colle simplement le texte de la recette.</li>
        </ul>
      </details>

      <details class="help">
        <summary>⭐ Le favori « Importer dans Mes recettes »</summary>
        <p>Un favori spécial qui récupère la recette de la page ouverte, sur n’importe quel site, sans passer par Internet.</p>
        <ol>
          <li>Copie ce code : <button class="btn small" id="copy-bm">📋 Copier le code du favori</button></li>
          <li>Ajoute n’importe quelle page en favori, puis modifie ce favori : nom « Importer recette », et remplace l’adresse par le code copié.</li>
          <li>Sur une page de recette, ouvre tes favoris et touche « Importer recette ».</li>
        </ol>
        <p class="small muted">Sur ordinateur, tu peux aussi glisser ce bouton dans la barre de favoris : <a class="btn small" id="bm-link" href="#">⭐ Importer recette</a></p>
      </details>
    </div>`;

  const bm = bookmarkletCode(appUrl());
  $('#bm-link', el).setAttribute('href', bm);
  $('#bm-link', el).addEventListener('click', (e) => { e.preventDefault(); toast('Glisse ce bouton dans ta barre de favoris'); });
  $('#copy-bm', el).addEventListener('click', async () => { await navigator.clipboard.writeText(bm); toast('📋 Code du favori copié'); });

  const urlInput = $('#url', el);
  const hint = () => {
    const v = videoInfo(urlInput.value.trim());
    $('#url-hint', el).innerHTML = !v ? ''
      : videoAiAvailable(urlInput.value.trim()) ? `🤖 Vidéo ${esc(v.platform)} : l’IA va lire la recette dans la vidéo.`
        : `🎬 Vidéo ${esc(v.platform)} : pense à coller la description dans le champ texte pour récupérer les ingrédients.`;
  };
  urlInput.addEventListener('input', hint);
  hint();

  const status = (html, cls = '') => { $('#status', el).className = 'status ' + cls; $('#status', el).innerHTML = html; };

  const run = async () => {
    let url = urlInput.value.trim();
    let text = $('#text', el).value;
    // Code copié depuis le favori sur iPhone
    const codeMatch = text.match(/RECETTE:(\{[\s\S]*\})/);
    if (codeMatch) {
      try {
        const data = JSON.parse(codeMatch[1]);
        return goToDraft(buildDraft({ data: fromJsonLd(data, data.url) }), status);
      } catch { /* on continue avec le texte brut */ }
    }
    if (!url) url = firstUrl(text) || '';
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!url && !text.trim()) return toast('Colle un lien ou un texte');
    if (url && text.includes(url)) text = text.replace(url, '');

    const video = videoInfo(url);
    // Vidéo sans recette lisible dans le texte : on la fait regarder par l'IA
    if (video && videoAiAvailable(url) && !parseRecipeText(text).ingredients.length) {
      $('#go', el).disabled = true;
      status('<span class="spinner"></span> 🤖 L’IA regarde la vidéo pour trouver la recette… (jusqu’à 1 minute)');
      try {
        const data = await fetchVideoRecipe(url, text);
        status('');
        return await goToDraft(buildDraft({ url, data }), status);
      } catch (e) {
        console.warn(e);
        status(`😕 ${esc(e.message)}<br>Tu peux coller la description de la vidéo dans le champ texte, ou continuer et remplir la recette toi-même.
          <div class="row"><button class="btn small" id="anyway">Continuer quand même</button></div>`, 'error');
        $('#anyway', el)?.addEventListener('click', () => goToDraft(buildDraft({ url, text }), status));
        return;
      } finally {
        $('#go', el).disabled = false;
      }
    }
    if (!url || video) {
      if (video && !text.trim()) toast(`Vidéo ${video.platform} ajoutée : complète les ingrédients`);
      return goToDraft(buildDraft({ url, text }), status);
    }
    $('#go', el).disabled = true;
    status('<span class="spinner"></span> Récupération de la recette…');
    try {
      const data = await fetchRecipeFromUrl(url);
      status('');
      if (data.partial) toast('Recette partiellement récupérée : complète les ingrédients');
      await goToDraft(buildDraft({ url, text, data }), status);
    } catch (e) {
      console.warn(e);
      status(`😕 Impossible de lire ce lien automatiquement (site protégé ou hors connexion).<br>
        Ouvre la recette, copie son texte et colle-le dans le champ ci-dessus, ou utilise le favori « Importer recette ».
        <div class="row"><button class="btn small" id="anyway">Continuer quand même avec ce lien</button></div>`, 'error');
      $('#anyway', el)?.addEventListener('click', () => goToDraft(buildDraft({ url, text }), status));
    } finally {
      $('#go', el).disabled = false;
    }
  };
  $('#go', el).addEventListener('click', run);

  // Arrivée depuis le menu Partager d'Android : on lance directement
  if (query.get('auto') && (prefillUrl || prefillText)) setTimeout(run, 50);

  return { title: 'Importer une recette', back: true };
}
