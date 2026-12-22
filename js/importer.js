// Import de recettes : lien d'un site (Marmiton…), vidéo (Instagram, TikTok, YouTube) ou texte collé.
import { parseIngredient, looksLikeIngredient, suggestTags } from './ingredients.js';
import { state } from './store.js';
import { isEnglish, translateRecipe } from './translate.js';
import { RELAIS } from './config.js';

// ---------- Vidéos ----------
export function videoInfo(url) {
  if (!url) return null;
  let m = url.match(/instagram\.com\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/i);
  if (m) return { platform: 'Instagram', embed: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed/captioned/` };
  m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/i);
  if (m) return { platform: 'YouTube', embed: `https://www.youtube-nocookie.com/embed/${m[1]}` };
  m = url.match(/tiktok\.com\/.*\/video\/(\d+)/i);
  if (m) return { platform: 'TikTok', embed: `https://www.tiktok.com/embed/v2/${m[1]}` };
  if (/tiktok\.com|vm\.tiktok/i.test(url)) return { platform: 'TikTok', embed: null };
  if (/pinterest\.|pin\.it/i.test(url)) return { platform: 'Pinterest', embed: null };
  if (/facebook\.com|fb\.watch/i.test(url)) return { platform: 'Facebook', embed: null };
  return null;
}

export const firstUrl = (text) => (String(text || '').match(/https?:\/\/[^\s<>"']+/i) || [null])[0];

// ---------- Texte libre (description Insta, notes, copier-coller) ----------
const H_INGR = /^(?:les\s+)?ingr[ée]dients?\b\s*[:：]?/i;
const H_STEPS = /^(?:la\s+)?(?:pr[ée]paration|[ée]tapes?|instructions?|recette|m[ée]thode|method|directions?|steps?|how to make|d[ée]roul[ée]|progression)\b\s*[:：]?/i;
const STEP_NUM = /^(?:(?:[ée]tape|step)\s*)?\d+\s*[.)/:-]\s*|^(?:[ée]tape|step)\s*\d+\s*/i;
const SERVINGS = /(?:pour|portions?\s*[:：]?|serves|servings?\s*[:：]?|makes|yields?\s*[:：]?)\s*(\d+)\s*(?:personnes?|pers\.?|parts?|portions?|people|servings?)?/i;
const HASHTAGS = /(^|\s)#[\p{L}\d_]+/gu;
const LEADING_SYMBOLS = /^[\s\p{Extended_Pictographic}\uFE0F\u200D•\-–—*·▪◦►✓✔➡→]+/u;

export function parseRecipeText(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n')
    .map((l) => l.replace(HASHTAGS, ' ').trim())
    .filter((l) => l && !/^[@#]/.test(l) && !/^(?:\.|…)+$/.test(l));
  const out = { title: '', servings: null, ingredients: [], steps: [], prepTime: null, cookTime: null };
  const servingsMatch = raw.match(SERVINGS);
  if (servingsMatch) out.servings = +servingsMatch[1];
  const prep = raw.match(/(?:pr[ée]paration|prep(?:aration)?(?:\s*time)?)\s*[:：]?\s*(\d+)\s*(min|h)/i);
  if (prep) out.prepTime = prep[2].toLowerCase() === 'h' ? +prep[1] * 60 : +prep[1];
  const cook = raw.match(/(?:cuisson|cook(?:ing)?(?:\s*time)?|bake(?:\s*time)?)\s*[:：]?\s*(\d+)\s*(min|h)/i);
  if (cook) out.cookTime = cook[2].toLowerCase() === 'h' ? +cook[1] * 60 : +cook[1];

  const hasHeaders = lines.some((l) => H_INGR.test(l.replace(LEADING_SYMBOLS, '')));
  let mode = hasHeaders ? 'intro' : 'auto';
  const intro = [];
  for (const line0 of lines) {
    const line = line0.replace(LEADING_SYMBOLS, '').trim();
    if (!line) continue;
    if (H_INGR.test(line)) {
      mode = 'ingr';
      const rest = line.replace(H_INGR, '').trim();
      if (rest && !SERVINGS.test(rest)) out.ingredients.push(rest);
      continue;
    }
    if (H_STEPS.test(line) && line.length < 40) { mode = 'steps'; continue; }
    if (/^(?:pr[ée]paration|cuisson|repos|temps|prep|cook|total|bake)(?:\s*time)?\s*[:：]?\s*\d+/i.test(line)) continue;
    if (mode === 'intro') { intro.push(line); continue; }
    if (mode === 'ingr') {
      if (STEP_NUM.test(line) && !looksLikeIngredient(line.replace(STEP_NUM, ''))) { mode = 'steps'; out.steps.push(line.replace(STEP_NUM, '')); continue; }
      out.ingredients.push(line);
      continue;
    }
    if (mode === 'steps') { out.steps.push(line.replace(STEP_NUM, '')); continue; }
    // Sans titres : on devine ligne par ligne
    if (!STEP_NUM.test(line) && (looksLikeIngredient(line) || (/^\s*[•\-–*]/.test(line0) && line.length < 45))) out.ingredients.push(line);
    else if (!out.title && !out.ingredients.length && line.length < 90) out.title = line;
    else out.steps.push(line.replace(STEP_NUM, ''));
  }
  if (!out.title && intro.length) out.title = intro.find((l) => l.length < 90 && !SERVINGS.test(l)) || '';
  out.title = out.title.replace(/[\s\p{Extended_Pictographic}\uFE0F\u200D!:.]+$/u, '').trim();
  out.rawIngredients = out.ingredients.map((l) => l.trim()).filter(Boolean);
  out.ingredients = out.ingredients.map(parseIngredient).filter(Boolean);
  // Étapes trop courtes collées ensemble (ex. retours à la ligne au milieu d'une phrase)
  out.steps = out.steps.filter((s) => s.length > 2);
  return out;
}

// ---------- Données structurées (JSON-LD schema.org/Recipe, utilisé par Marmiton, 750g, etc.) ----------
const decode = (s) => {
  if (typeof s !== 'string') return '';
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${s}`, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

export function isoMinutes(d) {
  if (!d || typeof d !== 'string') return null;
  const m = d.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const v = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return v || null;
}

function findRecipeNode(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipeNode(n); if (r) return r; } return null; }
  const type = [].concat(node['@type'] || []);
  if (type.some((t) => String(t).toLowerCase() === 'recipe')) return node;
  if (node['@graph']) return findRecipeNode(node['@graph']);
  if (node.mainEntity) return findRecipeNode(node.mainEntity);
  return null;
}

function flattenInstructions(ins) {
  if (!ins) return [];
  if (typeof ins === 'string') return decode(ins).split(/(?<=\.)\s+(?=[A-ZÀ-Ý])|\n+/).filter(Boolean);
  if (Array.isArray(ins)) return ins.flatMap(flattenInstructions);
  if (ins.itemListElement) return flattenInstructions(ins.itemListElement);
  if (ins.text) return [decode(ins.text)];
  if (ins.name) return [decode(ins.name)];
  return [];
}

const imageUrl = (img) => {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return imageUrl(img[0]);
  return img.url || img.contentUrl || '';
};

function guessCategory(text) {
  const t = String(text || '').toLowerCase();
  if (/entr[ée]e|ap[ée]ritif|soupe|velout|salade|\bsoup|salad|starter|appetizer/.test(t)) return 'entree';
  if (/dessert|g[aâ]teau|tarte sucr|cr[èe]me|mousse|glace|sorbet|brownie|fondant|tiramisu|cheesecake|crumble|clafoutis|flan\b|panna cotta|\bcake|\bpie\b|ice cream/.test(t)) return 'dessert';
  if (/petit[- ]d[ée]j|brunch|porridge|granola|muesli|overnight|pain perdu|smoothie bowl|breakfast|oatmeal|french toast/.test(t)) return 'petitdej';
  if (/go[uû]ter|boisson|smoothie|biscuit|cookie|muffin|cr[êe]pe|pancake|gaufre|madeleine|banana bread|snack|waffle/.test(t)) return 'gouter';
  if (/plat|principal|accompagnement|d[îi]ner|d[ée]jeuner/.test(t)) return 'plat';
  return '';
}

/** Convertit un objet Recipe (JSON-LD) en brouillon de recette. */
export function fromJsonLd(r, url = '') {
  const yieldTxt = [].concat(r.recipeYield || []).map(String).join(' ');
  const servings = +(yieldTxt.match(/\d+/) || [0])[0] || null;
  const rawIngredients = [].concat(r.recipeIngredient || r.ingredients || []).map((s) => decode(String(s)).trim()).filter(Boolean);
  const ingredients = rawIngredients.map(parseIngredient).filter(Boolean);
  const cat = guessCategory([].concat(r.recipeCategory || []).join(' ')) || guessCategory(r.name);
  return {
    title: decode(r.name || ''),
    category: cat || 'plat',
    servings,
    prepTime: isoMinutes(r.prepTime),
    cookTime: isoMinutes(r.cookTime) ?? (isoMinutes(r.totalTime) && isoMinutes(r.prepTime) ? isoMinutes(r.totalTime) - isoMinutes(r.prepTime) : null),
    ingredients,
    rawIngredients,
    steps: flattenInstructions(r.recipeInstructions).filter((s) => s.length > 1),
    image: imageUrl(r.image),
    sourceUrl: r.url || url,
    kcal: parseInt(String(r.nutrition?.calories || ''), 10) || null, // schema.org : par portion
  };
}

export function parseHtml(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const node = findRecipeNode(JSON.parse(s.textContent));
      if (node) return fromJsonLd(node, url);
    } catch { /* JSON invalide : on continue */ }
  }
  const meta = (p) => doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.content || '';
  const title = meta('og:title') || doc.title || '';
  if (!title) return null;
  return { title: decode(title), image: meta('og:image'), sourceUrl: url, ingredients: [], steps: [], partial: true, description: decode(meta('og:description')) };
}

// ---------- Récupération d'une page web ----------
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** Version minimale du relais (worker/relais-cloudflare.js) dont l'appli a besoin. */
export const RELAY_VERSION = 4;
const OUTDATED = 'Ton relais Cloudflare n’est pas à jour : recolle le code de worker/relais-cloudflare.js sur Cloudflare (Edit code → Deploy).';
// Message d'erreur renvoyé par le relais (un ancien relais ne connaît pas toutes les routes)
const relayError = (data, res) => (/url= manquant|Route inconnue/.test(data.error || '') || (res.status === 404 && !data.error)
  ? OUTDATED : data.error || `Erreur du relais (${res.status})`);

/** Adresse du relais Cloudflare : celle des réglages, sinon celle de js/config.js. */
export const relayBase = () => ((state.settings.proxy || '').trim() || (RELAIS.url || '').trim()).replace(/\/+$/, '');

function proxyUrls(url) {
  const list = [];
  const own = relayBase();
  if (own) list.push(own.includes('{url}') ? own.replace('{url}', encodeURIComponent(url)) : `${own}${own.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`);
  if (state.settings.publicProxy !== false) {
    list.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`);
    list.push(`https://corsproxy.io/?url=${encodeURIComponent(url)}`);
  }
  return list;
}

export async function fetchRecipeFromUrl(url) {
  const attempts = [url, ...proxyUrls(url)];
  let lastError;
  for (const u of attempts) {
    try {
      const res = await withTimeout(fetch(u, { headers: { Accept: 'text/html' } }), 12000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      if (html.length < 300) throw new Error('page vide');
      const draft = parseHtml(html, url);
      if (draft && !draft.partial) return draft;
      if (draft) lastError = Object.assign(new Error('partial'), { draft });
    } catch (e) {
      if (!lastError || lastError.message !== 'partial') lastError = e;
    }
  }
  if (lastError?.draft) return lastError.draft;
  throw lastError || new Error('Échec');
}

// ---------- Lecture d'une vidéo par l'IA (relais Cloudflare + Gemini) ----------
export const AI_PLATFORMS = ['Instagram', 'YouTube', 'TikTok'];
export const videoAiAvailable = (url) => !!relayBase() && AI_PLATFORMS.includes(videoInfo(url)?.platform);

/** Demande au relais de faire lire la vidéo par Gemini. Renvoie des données de brouillon. */
export async function fetchVideoRecipe(url, text = '') {
  const base = relayBase();
  if (!base) throw new Error('Relais non configuré');
  let res;
  try {
    res = await withTimeout(fetch(`${base}/video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, text }),
    }), 170000);
  } catch (e) {
    throw new Error(e.message === 'timeout' ? 'L’IA met trop de temps à répondre.' : 'Pas de connexion avec le relais.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(relayError(data, res));
  return aiToDraft(data, url, data.usedVideo ? '🤖 Recette lue dans la vidéo par l’IA : vérifie les quantités.' : '🤖 Recette mise en forme par l’IA à partir de la description.');
}

// Réduit une photo avant l'envoi (le texte reste lisible, l'envoi est plus rapide)
function photoToBlob(file, max = 2000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(src);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image illisible'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(src); reject(new Error('Cette image ne peut pas être lue')); };
    img.src = src;
  });
}

/** Envoie une ou plusieurs photos de recette au relais : Gemini lit la recette. */
export async function fetchPhotoRecipe(files, text = '') {
  const base = relayBase();
  if (!base) throw new Error('Relais non configuré');
  const form = new FormData();
  for (const [i, f] of [...files].slice(0, 6).entries()) form.append('image', await photoToBlob(f), `photo-${i + 1}.jpg`);
  if (text.trim()) form.append('text', text.trim());
  let res;
  try {
    res = await withTimeout(fetch(`${base}/photo`, { method: 'POST', body: form }), 170000);
  } catch (e) {
    throw new Error(e.message === 'timeout' ? 'L’IA met trop de temps à répondre.' : 'Pas de connexion avec le relais.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(relayError(data, res));
  return aiToDraft(data, '', '📷 Recette lue sur une photo par l’IA : vérifie les quantités.');
}

function aiToDraft(data, url, note) {
  const rawIngredients = (data.ingredients || []).map((s) => String(s).trim()).filter(Boolean);
  return {
    title: data.title || '',
    category: CATEGORY_IDS.includes(data.category) ? data.category : '',
    servings: data.servings || null,
    prepTime: data.prepTime || null,
    cookTime: data.cookTime || null,
    ingredients: rawIngredients.map(parseIngredient).filter(Boolean),
    rawIngredients,
    steps: (data.steps || []).map((s) => String(s).trim()).filter(Boolean),
    image: data.image || '',
    sourceUrl: url,
    notes: [data.notes, note].filter(Boolean).join('\n'),
    ai: true,
  };
}
const CATEGORY_IDS = ['petitdej', 'entree', 'plat', 'dessert', 'gouter'];

// ---------- Traduction des recettes en anglais ----------
/** La recette du brouillon est-elle en anglais ? */
export function draftIsEnglish(draft) {
  const lines = draft.rawIngredients?.length ? draft.rawIngredients : (draft.ingredients || []).map((i) => i.name);
  return isEnglish([draft.title, ...lines, ...(draft.steps || [])].join('\n'));
}

/** Traduit le brouillon en français (titre, ingrédients avec conversion des cups/oz/°F, étapes). */
export async function translateDraft(draft) {
  const ingredientLines = draft.rawIngredients?.length
    ? draft.rawIngredients
    : (draft.ingredients || []).map((i) => [i.qty, i.unit, i.name].filter((x) => x != null && x !== '').join(' '));
  const t = await translateRecipe({ title: draft.title, ingredientLines, steps: draft.steps || [] });
  const out = { ...draft, title: t.title, ingredients: t.ingredients, steps: t.steps, translated: true };
  delete out.rawIngredients;
  out.category = (draft.category && draft.category !== 'plat') ? draft.category : (guessCategory(out.title) || guessCategory(draft.title) || 'plat');
  if (out.ingredients.length) { out.tags = suggestTags(out.ingredients); out.tagsSuggested = true; }
  const note = '🌍 Recette traduite automatiquement de l’anglais : vérifie les quantités.';
  out.notes = out.notes ? `${out.notes}\n${note}` : note;
  return out;
}

// ---------- Construction du brouillon final ----------
export function buildDraft({ url = '', text = '', data = null } = {}) {
  let draft = { title: '', category: 'plat', servings: null, prepTime: null, cookTime: null, ingredients: [], steps: [], image: '', sourceUrl: url, notes: '' };
  if (data) draft = { ...draft, ...data };
  if (text && text.trim()) {
    const p = parseRecipeText(text);
    draft.title = draft.title || p.title;
    draft.servings = draft.servings || p.servings;
    draft.prepTime = draft.prepTime || p.prepTime;
    draft.cookTime = draft.cookTime || p.cookTime;
    if (!draft.ingredients.length) { draft.ingredients = p.ingredients; draft.rawIngredients = p.rawIngredients; }
    if (!draft.steps.length) draft.steps = p.steps;
  }
  if (!draft.category || (draft.category === 'plat' && !draft.ai)) draft.category = guessCategory(draft.title) || 'plat';
  draft.servings = draft.servings || state.settings.persons || 4;
  draft.tags = draft.ingredients.length ? suggestTags(draft.ingredients) : [];
  draft.tagsSuggested = draft.ingredients.length > 0;
  const v = videoInfo(draft.sourceUrl);
  if (v) draft.video = v.platform;
  return draft;
}

/** Code du favori (bookmarklet) à lancer depuis une page de recette. */
export function bookmarkletCode(appUrl) {
  const js = `(()=>{let r;const f=x=>{if(!x||typeof x!='object')return;if(Array.isArray(x)){for(const y of x){const z=f(y);if(z)return z}return}const t=[].concat(x['@type']||[]).map(String);if(t.some(v=>v.toLowerCase()=='recipe'))return x;return f(x['@graph'])||f(x.mainEntity)};for(const s of document.querySelectorAll('script[type="application/ld+json"]')){try{r=r||f(JSON.parse(s.textContent))}catch(e){}}if(!r){alert('Aucune recette trouvée sur cette page.');return}const st=x=>!x?[]:typeof x=='string'?[x]:Array.isArray(x)?x.flatMap(st):x.itemListElement?st(x.itemListElement):[x.text||x.name||''];const im=x=>!x?'':typeof x=='string'?x:Array.isArray(x)?im(x[0]):x.url||'';const o={name:r.name,recipeYield:r.recipeYield,recipeIngredient:r.recipeIngredient,recipeInstructions:st(r.recipeInstructions),prepTime:r.prepTime,cookTime:r.cookTime,totalTime:r.totalTime,image:im(r.image),recipeCategory:r.recipeCategory,url:location.href};location.href=${JSON.stringify(appUrl)}+'#/importer?d='+encodeURIComponent(JSON.stringify(o))})()`;
  return 'javascript:' + encodeURI(js).replace(/#/g, '%23');
}
