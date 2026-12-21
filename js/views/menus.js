// Page « Menus » : génération des menus de la semaine, avec verrouillage et choix manuel.
import { categoryById } from '../data.js';
import { state, save, allRecipes, getRecipe, matchesDiets, resetMenu, mondayOf, totalTime } from '../store.js';
import { stripAccents } from '../ingredients.js';
import { kcalInfo } from '../nutrition.js';
import { addRecipeToShopping } from '../shopping.js';
import { esc, $, toast, dietChips, stepper, bindStepper, modal, confirmModal, thumb, fmtTime } from '../ui.js';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
// Le petit-déj et le goûter ont un seul « plat » ; midi et soir suivent la composition choisie.
const MEALS = [
  { id: 'matin', label: '🥐 Petit-déj', only: 'petitdej' },
  { id: 'midi', label: '☀️ Midi' },
  { id: 'gouter', label: '🍪 Goûter', only: 'gouter' },
  { id: 'soir', label: '🌙 Soir' },
];
const COURSE_ORDER = ['entree', 'plat', 'dessert'];
const coursesOf = (meal) => (meal.only ? [meal.only] : COURSE_ORDER.filter((c) => state.menu.courses[c]));

const m = () => state.menu;
const persons = () => m().persons || state.settings.persons || 4;
const diets = () => m().diets ?? state.settings.diets ?? [];

function slotKey(day, meal, course) { return `${day}-${meal}-${course}`; }

function candidates(course) {
  const base = m().onlyMine ? state.recipes : allRecipes();
  return base.filter((r) => r.category === course && matchesDiets(r, diets()));
}

function activeSlots() {
  const list = [];
  for (let d = 0; d < 7; d++) for (const meal of MEALS) {
    if (!m().meals[meal.id]) continue;
    for (const c of coursesOf(meal)) list.push({ d, meal: meal.id, course: c, key: slotKey(d, meal.id, c) });
  }
  return list;
}

function pickFor(course, used) {
  const pool = candidates(course);
  if (!pool.length) return null;
  const fresh = pool.filter((r) => !used.has(r.id));
  const from = fresh.length ? fresh : pool;
  // Les recettes perso et favorites ont un peu plus de chances d'être choisies
  const weights = from.map((r) => (r.favorite ? 3 : !r.builtin ? 2 : 1));
  let x = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < from.length; i++) { x -= weights[i]; if (x <= 0) return from[i]; }
  return from[from.length - 1];
}

function generate({ onlyEmpty = false } = {}) {
  const used = new Set(Object.values(m().slots).filter((s) => s.locked).map((s) => s.recipeId));
  let missing = 0;
  for (const s of activeSlots()) {
    const cur = m().slots[s.key];
    if (cur?.locked || (onlyEmpty && cur?.recipeId)) { if (cur?.recipeId) used.add(cur.recipeId); continue; }
    const r = pickFor(s.course, used);
    if (r) { m().slots[s.key] = { recipeId: r.id, locked: false }; used.add(r.id); } else { delete m().slots[s.key]; missing++; }
  }
  save('menu');
  if (missing) toast('Pas assez de recettes pour certains repas avec ces filtres');
}

function openPicker(key, course, onPick) {
  const all = candidates(course);
  const md = modal(`<h3>Choisir : ${esc(categoryById(course).label.toLowerCase())}</h3>
    <input type="search" id="pick-q" placeholder="Rechercher…" autocomplete="off">
    <div class="pick-list" id="pick-list"></div>
    <div class="row end"><button class="btn ghost" data-close>Fermer</button></div>`);
  const drawList = (q = '') => {
    const nq = stripAccents(q.toLowerCase());
    const list = all.filter((r) => stripAccents(r.title.toLowerCase()).includes(nq));
    $('#pick-list', md).innerHTML = list.map((r) => `<button class="pick" data-id="${esc(r.id)}">${thumb(r, 'xs')}<span>${esc(r.title)}<small>${[fmtTime(totalTime(r)), kcalInfo(r) ? `${kcalInfo(r).estimated ? '≈' : ''}${kcalInfo(r).perPortion} kcal` : '', r.builtin ? 'Idée' : 'Ma recette'].filter(Boolean).join(' · ')}</small></span></button>`).join('')
      || '<p class="muted">Aucune recette ne correspond aux filtres.</p>';
  };
  drawList();
  $('#pick-q', md).addEventListener('input', (e) => drawList(e.target.value));
  $('#pick-list', md).addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (!b) return;
    onPick(b.dataset.id);
    md.close();
  });
}

export function render(el) {
  const start = new Date(m().startDate + 'T12:00:00');
  const dayDate = (d) => { const x = new Date(start); x.setDate(x.getDate() + d); return x; };
  const fmtDay = (d) => dayDate(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const todayIdx = Math.floor((mondayOf(new Date()) - mondayOf(start)) / 864e5) === 0 ? (new Date().getDay() + 6) % 7 : -1;

  const courseRow = (d, meal, course) => {
    const key = slotKey(d, meal, course);
    const s = m().slots[key];
    const r = s && getRecipe(s.recipeId);
    const label = categoryById(course).label;
    if (!r) return `<div class="slot empty" data-key="${key}" data-course="${course}"><span class="slot-label">${label}</span><button class="btn small ghost" data-act="pick">＋ Choisir</button></div>`;
    const k = kcalInfo(r);
    return `<div class="slot ${s.locked ? 'locked' : ''}" data-key="${key}" data-course="${course}">
      <a class="slot-main" href="#/recette/${encodeURIComponent(r.id)}">${thumb(r, 'xs')}<span>${['petitdej', 'gouter'].includes(course) ? '' : `<small class="slot-label">${label}</small>`}${esc(r.title)}${k ? `<small>${k.estimated ? '≈' : ''}${k.perPortion} kcal</small>` : ''}</span></a>
      <div class="slot-actions">
        <button class="icon-btn" data-act="lock" aria-label="${s.locked ? 'Déverrouiller' : 'Garder'}">${s.locked ? '🔒' : '🔓'}</button>
        <button class="icon-btn" data-act="reroll" aria-label="Autre idée">🔄</button>
        <button class="icon-btn" data-act="clear" aria-label="Retirer">✕</button>
      </div>
    </div>`;
  };

  const dayKcal = (d) => {
    let sum = 0;
    for (const meal of MEALS) for (const c of coursesOf(meal)) {
      if (!m().meals[meal.id]) continue;
      const s = m().slots[slotKey(d, meal.id, c)];
      const r = s && getRecipe(s.recipeId);
      const k = r && kcalInfo(r);
      if (k) sum += k.perPortion;
    }
    return sum;
  };

  const drawWeek = () => {
    const hasMeals = activeSlots().length > 0;
    $('#week', el).innerHTML = !hasMeals ? '<p class="muted">Choisis au moins un repas et un plat dans les options.</p>' : DAYS.map((name, d) => `
      <section class="day ${d === todayIdx ? 'today' : ''}">
        <header><h4>${name} <small>${fmtDay(d)}</small></h4>${dayKcal(d) ? `<span class="small muted">≈ ${dayKcal(d)} kcal/pers.</span>` : ''}</header>
        ${MEALS.filter((x) => m().meals[x.id]).map((meal) => `
          <div class="meal"><div class="meal-label">${meal.label}</div>
            ${coursesOf(meal).map((c) => courseRow(d, meal.id, c)).join('')}
          </div>`).join('')}
      </section>`).join('');
  };

  const filled = () => activeSlots().filter((s) => m().slots[s.key]?.recipeId).length;

  el.innerHTML = `
    <div class="menu-head">
      <div class="row between wrap">
        <div><b>Semaine du ${start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</b></div>
        ${stepper(persons(), { label: 'pers.' })}
      </div>
      <details class="menu-options" ${filled() ? '' : 'open'}>
        <summary>⚙️ Options du menu</summary>
        <div class="field"><span>Repas</span><div class="chips">
          ${MEALS.map((x) => `<button class="chip ${m().meals[x.id] ? 'on' : ''}" data-meal="${x.id}">${x.label}</button>`).join('')}
        </div></div>
        <div class="field"><span>Composition du midi et du soir</span><div class="chips">
          ${COURSE_ORDER.map((c) => `<button class="chip ${m().courses[c] ? 'on' : ''}" data-course-opt="${c}">${categoryById(c).emoji} ${categoryById(c).label}</button>`).join('')}
        </div></div>
        <div class="field"><span>Régimes</span><div id="mdiets">${dietChips(diets())}</div></div>
        <label class="switch"><input type="checkbox" id="only-mine" ${m().onlyMine ? 'checked' : ''}> <span>Uniquement mes recettes</span></label>
      </details>
      <div class="row wrap">
        <button class="btn primary" id="gen">✨ ${filled() ? 'Régénérer' : 'Générer la semaine'}</button>
        <button class="btn" id="to-shop">🛒 Tout ajouter aux courses</button>
      </div>
      <p class="small muted">🔒 garde un repas lors de la régénération · 🔄 propose une autre idée</p>
    </div>
    <div id="week"></div>
    <div class="row center wrap"><button class="btn small ghost" id="new-week">📅 Nouvelle semaine</button></div>`;

  bindStepper(el, 'persons', persons, (v) => { m().persons = v; save('menu'); });

  el.querySelector('.menu-options').addEventListener('click', (e) => {
    const b = e.target.closest('[data-meal],[data-course-opt],[data-diet]');
    if (!b) return;
    if (b.dataset.meal) m().meals[b.dataset.meal] = !m().meals[b.dataset.meal];
    if (b.dataset.courseOpt) m().courses[b.dataset.courseOpt] = !m().courses[b.dataset.courseOpt];
    if (b.dataset.diet) {
      const cur = diets();
      m().diets = cur.includes(b.dataset.diet) ? cur.filter((x) => x !== b.dataset.diet) : [...cur, b.dataset.diet];
    }
    b.classList.toggle('on');
    save('menu');
    if (b.dataset.meal || b.dataset.courseOpt) { generate({ onlyEmpty: true }); drawWeek(); }
  });
  $('#only-mine', el).addEventListener('change', (e) => { m().onlyMine = e.target.checked; save('menu'); });

  $('#gen', el).addEventListener('click', () => {
    generate();
    drawWeek();
    $('#gen', el).textContent = '✨ Régénérer';
    toast('✨ Menu généré');
  });
  $('#to-shop', el).addEventListener('click', () => {
    const slots = activeSlots().map((s) => m().slots[s.key]).filter((s) => s?.recipeId);
    if (!slots.length) return toast('Le menu est vide');
    for (const s of slots) { const r = getRecipe(s.recipeId); if (r) addRecipeToShopping(r, persons()); }
    toast(`🛒 ${slots.length} recette${slots.length > 1 ? 's' : ''} ajoutée${slots.length > 1 ? 's' : ''} aux courses`);
  });
  $('#new-week', el).addEventListener('click', async () => {
    if (filled() && !(await confirmModal('Commencer une nouvelle semaine ? Le menu actuel sera effacé (les options sont gardées).', 'Nouvelle semaine', false))) return;
    const keep = { persons: m().persons, meals: m().meals, courses: m().courses, diets: m().diets, onlyMine: m().onlyMine };
    resetMenu();
    Object.assign(state.menu, keep);
    save('menu');
    render(el);
  });

  $('#week', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    e.preventDefault();
    const slot = b.closest('.slot');
    const { key, course } = slot.dataset;
    const act = b.dataset.act;
    if (act === 'pick') return openPicker(key, course, (id) => { m().slots[key] = { recipeId: id, locked: true }; save('menu'); drawWeek(); });
    if (act === 'lock') m().slots[key].locked = !m().slots[key].locked;
    if (act === 'clear') delete m().slots[key];
    if (act === 'reroll') {
      const used = new Set(Object.values(m().slots).map((s) => s.recipeId));
      const r = pickFor(course, used);
      if (r) m().slots[key] = { recipeId: r.id, locked: false };
    }
    save('menu');
    drawWeek();
  });

  drawWeek();
  return { title: 'Menus de la semaine' };
}

