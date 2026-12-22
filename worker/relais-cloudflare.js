// Relais de l'appli « Mes recettes », à déployer gratuitement sur Cloudflare Workers (voir le README).
//
// Il fait deux choses :
//  1. GET  /?url=…   récupère la page d'un site de recettes (Marmiton…) et la renvoie à l'appli ;
//  2. POST /video    { url, text } : récupère une vidéo Instagram ou YouTube (ou la description d'un TikTok)
//                    et la fait « regarder » par l'IA Gemini de Google, qui renvoie la recette en français ;
//  3. POST /photo    formulaire avec une ou plusieurs photos (champ « image ») : Gemini lit la recette
//                    sur les photos (livre de cuisine, fiche écrite à la main, capture d'écran).
//
// Réglages du worker (Settings → Variables and Secrets) :
//  - GEMINI_API_KEY  (Secret) : clé gratuite créée sur https://aistudio.google.com/apikey
//  - ALLOWED_ORIGINS (Text)   : adresse de ton appli, ex. https://charl1n3.github.io
//                               (plusieurs adresses possibles, séparées par des virgules) :
//                               les autres sites ne peuvent pas utiliser ton relais.
//  - GEMINI_MODEL    (Text, facultatif) : modèle Gemini à utiliser (par défaut gemini-flash-latest).

const VERSION = 5; // l'appli vérifie ce numéro pour savoir si le relais est à jour
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const API = 'https://generativelanguage.googleapis.com';
const MAX_VIDEO = 60 * 1024 * 1024; // 60 Mo
const MAX_PHOTO = 10 * 1024 * 1024; // 10 Mo par photo
const MAX_PHOTOS = 6;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export default {
  async fetch(request, env, ctx) {
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed.length ? (allowed.includes(origin) ? origin : allowed[0]) : '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept, Content-Type',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });

    if (allowed.length && origin && !allowed.includes(origin)) return json({ error: 'Ce relais est réservé à l’appli Mes recettes.' }, 403);

    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    try {
      if (path.endsWith('/video')) {
        if (request.method !== 'POST') throw new HttpError(405, 'Utilise POST');
        if (!env.GEMINI_API_KEY) throw new HttpError(500, 'La clé GEMINI_API_KEY n’est pas réglée dans le worker.');
        const body = await request.json().catch(() => ({}));
        return json(await videoRecipe(String(body.url || ''), String(body.text || ''), env, ctx));
      }
      if (path.endsWith('/photo')) {
        if (request.method !== 'POST') throw new HttpError(405, 'Utilise POST');
        if (!env.GEMINI_API_KEY) throw new HttpError(500, 'La clé GEMINI_API_KEY n’est pas réglée dans le worker.');
        const form = await request.formData().catch(() => null);
        if (!form) throw new HttpError(400, 'Photos manquantes');
        return json(await photoRecipe(form.getAll('image').filter((f) => typeof f === 'object'), String(form.get('text') || ''), env, ctx));
      }
      if (path.endsWith('/ping')) return json({ ok: true, ia: !!env.GEMINI_API_KEY, version: VERSION });
      if (path.endsWith('/models') && env.GEMINI_API_KEY) return json({ models: await geminiModels(env) });
      if (request.method === 'POST') throw new HttpError(404, 'Route inconnue : le relais n’est peut-être pas à jour.');
      return await relayPage(request, cors);
    } catch (e) {
      return json({ error: e.message || 'Erreur du relais' }, e.status || 500);
    }
  },
};

// ---------- 1. Relais de pages web ----------
async function relayPage(request, cors) {
  const target = new URL(request.url).searchParams.get('url');
  if (!target || !/^https?:\/\//i.test(target)) throw new HttpError(400, 'Paramètre ?url= manquant');
  const res = await fetch(target, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9', Accept: 'text/html' }, redirect: 'follow' });
  const type = res.headers.get('content-type') || '';
  if (!type.includes('html')) throw new HttpError(415, 'Ce lien ne renvoie pas une page web');
  return new Response(await res.text(), { status: res.status, headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8' } });
}

// ---------- 2. Recette à partir d'une vidéo ----------
async function videoRecipe(url, text, env, ctx) {
  if (!/^https?:\/\//i.test(url)) throw new HttpError(400, 'Lien manquant');
  let media;
  if (/instagram\.com/i.test(url)) media = await instagram(url);
  else if (/youtube\.com|youtu\.be/i.test(url)) media = await youtube(url);
  else if (/tiktok\.com/i.test(url)) media = await tiktok(url);
  else throw new HttpError(400, 'Seuls les liens Instagram, YouTube et TikTok sont pris en charge.');

  const caption = [media.caption, text].filter(Boolean).join('\n\n').slice(0, 8000);
  const parts = [];
  const uploaded = [];
  try {
    if (media.youtube) parts.push({ fileData: { fileUri: media.youtube } });
    for (const m of media.files || []) {
      const file = await uploadToGemini(m.url, m.type, env);
      if (file) { uploaded.push(file); parts.push({ fileData: { fileUri: file.uri, mimeType: file.mimeType } }); }
    }
    if (!parts.length && !caption) throw new HttpError(422, 'Impossible de récupérer cette vidéo (publication privée ou supprimée ?).');
    const usedVideo = parts.length > 0;
    parts.push({ text: prompt(caption, usedVideo) });
    const recipe = await askGemini(parts, env);
    if (!recipe.isRecipe || !recipe.ingredients?.length) throw new HttpError(422, 'L’IA n’a pas trouvé de recette dans cette vidéo.');
    return { ...recipe, caption: media.caption || '', image: media.thumb ? await dataUrl(media.thumb) : '', usedVideo };
  } finally {
    deleteFiles(uploaded, env, ctx);
  }
}

// Les fichiers envoyés à Gemini sont supprimés tout de suite (sinon ils le sont automatiquement après 48 h)
function deleteFiles(files, env, ctx) {
  for (const f of files) {
    ctx.waitUntil(fetch(`${API}/v1beta/${f.name}`, { method: 'DELETE', headers: { 'x-goog-api-key': env.GEMINI_API_KEY } }).catch(() => {}));
  }
}

// ---------- 3. Recette à partir de photos ----------
async function photoRecipe(images, text, env, ctx) {
  if (!images.length) throw new HttpError(400, 'Aucune photo reçue');
  if (images.length > MAX_PHOTOS) throw new HttpError(400, `${MAX_PHOTOS} photos au maximum`);
  const parts = [];
  const uploaded = [];
  try {
    for (const img of images) {
      if (img.size > MAX_PHOTO) throw new HttpError(413, 'Photo trop lourde (10 Mo au maximum).');
      const type = (img.type || 'image/jpeg').split(';')[0];
      if (!type.startsWith('image/')) throw new HttpError(415, 'Ce fichier n’est pas une image.');
      const file = await uploadBytes(await img.arrayBuffer(), type, env);
      uploaded.push(file);
      parts.push({ fileData: { fileUri: file.uri, mimeType: file.mimeType } });
    }
    parts.push({ text: photoPrompt(text.slice(0, 4000), images.length) });
    const recipe = await askGemini(parts, env);
    if (!recipe.isRecipe || !recipe.ingredients?.length) throw new HttpError(422, 'L’IA n’a pas trouvé de recette lisible sur cette photo.');
    return recipe;
  } finally {
    deleteFiles(uploaded, env, ctx);
  }
}

function photoPrompt(text, count) {
  return `Tu es l'assistant d'une appli de recettes française.
${count > 1 ? `Voici ${count} photos d'une même recette (plusieurs pages, dans l'ordre).` : 'Voici la photo d’une recette.'}
Il peut s'agir d'une page de livre ou de magazine, d'une fiche écrite à la main, d'une capture d'écran ou d'un emballage.
Lis attentivement tout le texte, y compris l'écriture manuscrite, et recopie la recette fidèlement.
${text ? `Précision de l'utilisateur : « ${text} »
` : ''}
Rédige la recette EN FRANÇAIS (traduis-la si elle est dans une autre langue).
- Ingrédients : un par ligne, au format « 200 g de farine », « 2 œufs », « 1 c. à soupe d'huile d'olive ».
  Garde les quantités écrites ; convertis seulement les cups, oz et lb en unités françaises.
- Étapes : dans l'ordre, une étape par élément, sans numéro, avec les temps et les températures en °C.
- servings : nombre de personnes indiqué (sinon estime-le). prepTime et cookTime en minutes (0 si inconnu).
- category : petitdej, entree, plat, dessert ou gouter.
- notes : astuces ou variantes écrites sur la photo, et les mots que tu n'as pas pu lire. Chaîne vide sinon.
- isRecipe : false s'il n'y a pas de recette lisible sur la photo.`;
}

function prompt(caption, hasMedia) {
  return `Tu es l'assistant d'une appli de recettes française.
${hasMedia ? 'Regarde cette vidéo (ou ces images) de recette : écoute ce qui est dit, lis le texte affiché à l’écran, observe les gestes.' : 'Voici le texte d’une publication de recette.'}
${caption ? `Description de la publication :\n"""\n${caption}\n"""\n` : ''}
Rédige la recette complète, EN FRANÇAIS, même si la vidéo est dans une autre langue.
- Ingrédients : un par ligne, au format « 200 g de farine », « 2 œufs », « 1 c. à soupe d'huile d'olive ».
  Utilise des unités françaises (g, kg, ml, cl, l, c. à soupe, c. à café, pincée, pièces) ; convertis les cups, oz et lb.
  Si une quantité n'est ni dite ni écrite, estime une quantité raisonnable d'après ce que tu vois.
- Étapes : phrases courtes à l'infinitif, dans l'ordre, avec les temps et les températures en °C.
- servings : nombre de personnes (estime-le si besoin). prepTime et cookTime en minutes (0 si inconnu).
- category : petitdej, entree, plat, dessert ou gouter.
- notes : astuces utiles, et précise quelles quantités tu as estimées. Chaîne vide sinon.
- isRecipe : false si ce n'est pas une recette de cuisine.`;
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    isRecipe: { type: 'BOOLEAN' },
    title: { type: 'STRING' },
    category: { type: 'STRING', enum: ['petitdej', 'entree', 'plat', 'dessert', 'gouter'] },
    servings: { type: 'INTEGER' },
    prepTime: { type: 'INTEGER' },
    cookTime: { type: 'INTEGER' },
    ingredients: { type: 'ARRAY', items: { type: 'STRING' } },
    steps: { type: 'ARRAY', items: { type: 'STRING' } },
    notes: { type: 'STRING' },
  },
  required: ['isRecipe', 'title', 'category', 'servings', 'ingredients', 'steps'],
};

// Modèles Gemini disponibles pour la clé, du plus adapté au moins adapté (liste gardée quelques heures)
let modelCache = null;
async function geminiModels(env) {
  // « lite » d'abord : bien plus rapide et beaucoup moins souvent surchargé, et assez précis pour lire une recette
  const fixed = [env.GEMINI_MODEL, 'gemini-flash-lite-latest', 'gemini-flash-latest'].filter(Boolean);
  if (!modelCache || Date.now() - modelCache.at > 6 * 3600e3) {
    try {
      const res = await fetch(`${API}/v1beta/models?pageSize=1000`, { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } });
      const data = await res.json();
      const names = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((n) => /flash/.test(n) && !/image|tts|audio|live|embed|thinking|robotics|computer|exp/.test(n));
      const version = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
      // Versions stables d'abord (les plus récentes en tête), puis les « preview »
      names.sort((a, b) => (/preview/.test(a) - /preview/.test(b)) || version(b) - version(a) || /lite/.test(a) - /lite/.test(b));
      if (names.length) modelCache = { at: Date.now(), names };
    } catch { /* on garde la liste fixe */ }
  }
  return [...new Set([...fixed, ...(modelCache?.names || ['gemini-2.5-flash', 'gemini-2.5-flash-lite'])])];
}

// Erreurs passagères chez Google : on essaie un autre modèle
const BUSY = /high demand|overloaded|unavailable|try again later|internal error/i;

async function askGemini(parts, env) {
  const all = await geminiModels(env);
  const started = Date.now();
  let busy = 0;
  let quota = 0;
  let lastError = new HttpError(502, 'Aucun modèle Gemini disponible');
  // Jusqu'à 6 essais, 35 s au plus chacun, sans dépasser 1 min 50 en tout
  const tries = [...all.slice(0, 5), all[0]];
  for (let k = 0; k < tries.length; k++) {
    const model = tries[k];
    if (k === tries.length - 1) {
      if (!busy) break;
      await new Promise((r) => setTimeout(r, 3000)); // dernier essai après une courte pause
    }
    const left = 110000 - (Date.now() - started);
    if (left < 8000) break;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), Math.min(35000, left));
    let res;
    let data;
    try {
      res = await fetch(`${API}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2 },
        }),
        signal: abort.signal,
      });
      data = await res.json().catch(() => ({}));
    } catch {
      busy++; // trop lent : on passe au modèle suivant
      continue;
    } finally {
      clearTimeout(timer);
    }
    const msg = data.error?.message || '';
    if (/API key/i.test(msg)) throw new HttpError(500, 'La clé Gemini du relais n’est pas valide.');
    if (res.status === 404) { lastError = new HttpError(502, `Modèle Gemini ${model} introuvable`); continue; }
    if (res.status === 429) { quota++; continue; } // limite propre à chaque modèle : on passe au suivant
    if (res.status >= 500 || BUSY.test(msg)) { busy++; continue; }
    if (!res.ok) { lastError = new HttpError(502, 'Gemini : ' + (msg || res.status)); continue; }
    const out = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    if (!out) {
      if (data.promptFeedback?.blockReason) throw new HttpError(502, `Gemini a refusé de répondre (${data.promptFeedback.blockReason})`);
      lastError = new HttpError(502, 'Gemini n’a rien répondu');
      continue;
    }
    try { return { ...JSON.parse(out), model }; } catch { lastError = new HttpError(502, 'Réponse de Gemini illisible'); }
  }
  if (busy) throw new HttpError(503, 'Gemini est surchargé en ce moment chez Google : réessaie dans quelques minutes.');
  if (quota) throw new HttpError(429, 'Limite gratuite de Gemini atteinte pour aujourd’hui : réessaie plus tard.');
  throw lastError;
}

// Envoie une vidéo ou une image à Gemini (API Files) et attend qu'elle soit prête.
async function uploadToGemini(url, type, env) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) return null;
  if (+(res.headers.get('content-length') || 0) > MAX_VIDEO) throw new HttpError(413, 'Vidéo trop longue pour être analysée.');
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_VIDEO) throw new HttpError(413, 'Vidéo trop longue pour être analysée.');
  return uploadBytes(bytes, (res.headers.get('content-type') || type).split(';')[0], env);
}

async function uploadBytes(bytes, mimeType, env) {
  const start = await fetch(`${API}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': env.GEMINI_API_KEY,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.byteLength),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'recette' } }),
  });
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    const msg = (await start.json().catch(() => ({}))).error?.message || start.status;
    if (/API key/i.test(String(msg))) throw new HttpError(500, 'La clé Gemini du relais n’est pas valide.');
    throw new HttpError(502, 'Envoi à Gemini impossible : ' + msg);
  }
  const up = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
    body: bytes,
  });
  let { file } = await up.json().catch(() => ({}));
  // Une vidéo est préparée par Google quelques secondes avant de pouvoir être lue
  for (let i = 0; file && file.state === 'PROCESSING' && i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    file = await (await fetch(`${API}/v1beta/${file.name}`, { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } })).json();
  }
  if (!file || file.state === 'FAILED') throw new HttpError(502, 'Gemini n’a pas pu lire la vidéo.');
  if (file.state === 'PROCESSING') throw new HttpError(504, 'La vidéo met trop de temps à être préparée : réessaie.');
  return file;
}

// ---------- Plateformes ----------
async function instagram(url) {
  const m = url.match(/instagram\.com\/(?:[\w.]+\/)?(p|reels?|tv)\/([\w-]+)/i);
  if (!m) throw new HttpError(400, 'Lien Instagram non reconnu');
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  const res = await fetch(`https://www.instagram.com/${kind}/${m[2]}/embed/captioned/`, { headers: { 'User-Agent': UA, 'Accept-Language': 'fr-FR,fr;q=0.9' } });
  if (!res.ok) throw new HttpError(502, `Instagram ne répond pas (${res.status})`);
  return parseInstagramEmbed(await res.text());
}

function parseInstagramEmbed(html) {
  const out = { caption: '', thumb: '', files: [] };
  const ctxMatch = html.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/);
  let media = null;
  if (ctxMatch) {
    try { media = JSON.parse(JSON.parse(`"${ctxMatch[1]}"`))?.gql_data?.shortcode_media || null; } catch { media = null; }
  }
  if (media) {
    out.caption = media.edge_media_to_caption?.edges?.[0]?.node?.text || '';
    const thumbs = media.thumbnail_resources || media.display_resources || [];
    out.thumb = (thumbs.find((t) => t.config_width >= 480) || thumbs[thumbs.length - 1] || {}).src || media.display_url || '';
    const children = media.edge_sidecar_to_children?.edges?.map((e) => e.node) || [media];
    for (const c of children.slice(0, 6)) {
      if (c.video_url) out.files.push({ url: c.video_url, type: 'video/mp4' });
      else if (c.display_url) out.files.push({ url: c.display_url, type: 'image/jpeg' });
    }
    // Une seule vidéo suffit : on n'envoie pas en plus les images d'un carrousel mixte
    const firstVideo = out.files.find((f) => f.type.startsWith('video'));
    if (firstVideo) out.files = [firstVideo];
  } else {
    // Autre présentation de la page : on lit au moins la description et l'image
    const cap = html.match(/<div class="Caption">([\s\S]*?)<div class="CaptionComments">/);
    if (cap) {
      out.caption = cap[1].replace(/<a class="CaptionUsername"[\s\S]*?<\/a>/, '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')
        .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    }
    const img = html.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/);
    if (img) { out.thumb = img[1].replace(/&amp;/g, '&'); out.files.push({ url: out.thumb, type: 'image/jpeg' }); }
  }
  return out;
}

async function youtube(url) {
  const out = { youtube: url, caption: '', thumb: '' };
  try {
    const o = await (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`)).json();
    out.caption = o.title || '';
    out.thumb = o.thumbnail_url || '';
  } catch { /* pas grave : Gemini regarde quand même la vidéo */ }
  return out;
}

async function tiktok(url) {
  // TikTok ne laisse pas télécharger ses vidéos : on lit la description, où la recette est souvent écrite
  const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new HttpError(502, 'TikTok ne répond pas');
  const o = await res.json();
  return { caption: o.title || '', thumb: o.thumbnail_url || '', files: [] };
}

// Miniature renvoyée à l'appli en data URL (les liens d'images Instagram expirent après quelques jours)
async function dataUrl(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) return '';
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 400000) return url;
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return `data:${(res.headers.get('content-type') || 'image/jpeg').split(';')[0]};base64,${btoa(bin)}`;
  } catch { return ''; }
}
