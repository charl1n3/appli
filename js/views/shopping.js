// Page « Liste de courses » : articles regroupés par rayon, à cocher.
import { state, save } from '../store.js';
import { addManualItem, groupedShopping, itemText, shoppingAsText } from '../shopping.js';
import { esc, $, toast, emptyState, confirmModal, shareOrCopy } from '../ui.js';

export function render(el) {
  const draw = () => {
    const groups = groupedShopping();
    const remaining = state.shopping.filter((i) => !i.checked).length;
    const checked = state.shopping.length - remaining;
    $('#count', el).textContent = state.shopping.length ? `${remaining} article${remaining > 1 ? 's' : ''} à acheter${checked ? ` · ${checked} dans le panier` : ''}` : '';
    $('#tools', el).classList.toggle('hidden', !state.shopping.length);
    $('#slist', el).innerHTML = groups.length
      ? groups.map(([rayon, items]) => `
        <section class="rayon">
          <h4>${esc(rayon)}</h4>
          <ul>${items.map((it) => `
            <li class="${it.checked ? 'done' : ''}" data-id="${it.id}">
              <label class="check"><input type="checkbox" ${it.checked ? 'checked' : ''}>
                <span><b>${esc(itemText(it).qty)}</b> ${esc(itemText(it).name)}${it.sources.length ? `<small>${esc(it.sources.slice(0, 2).join(' · '))}${it.sources.length > 2 ? ` +${it.sources.length - 2}` : ''}</small>` : ''}</span>
              </label>
              <button class="icon-btn del" aria-label="Supprimer">✕</button>
            </li>`).join('')}</ul>
        </section>`).join('')
      : emptyState('🛒', 'Ta liste est vide', 'Ajoute des articles ci-dessus, ou le bouton « Ajouter aux courses » d’une recette ou d’un menu.');
  };

  el.innerHTML = `
    <form class="add-item" id="add">
      <input id="item" placeholder="Ajouter : « 1 l de lait », « pain »…" autocomplete="off" enterkeyhint="done">
      <button class="btn primary" type="submit">＋</button>
    </form>
    <p class="small muted" id="count"></p>
    <div id="slist"></div>
    <div class="row center wrap" id="tools">
      <button class="btn small" id="share">📤 Partager la liste</button>
      <button class="btn small ghost" id="clear-checked">🧹 Retirer les articles cochés</button>
      <button class="btn small ghost danger-text" id="clear-all">🗑️ Tout vider</button>
    </div>`;

  $('#add', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#item', el).value.trim();
    if (!v) return;
    addManualItem(v);
    $('#item', el).value = '';
    draw();
  });
  $('#slist', el).addEventListener('change', (e) => {
    const li = e.target.closest('li[data-id]');
    const it = state.shopping.find((i) => i.id === li?.dataset.id);
    if (!it) return;
    it.checked = e.target.checked;
    save('shopping');
    li.classList.toggle('done', it.checked);
    setTimeout(draw, 250);
  });
  $('#slist', el).addEventListener('click', (e) => {
    const b = e.target.closest('.del');
    if (!b) return;
    const id = b.closest('li').dataset.id;
    state.shopping = state.shopping.filter((i) => i.id !== id);
    save('shopping');
    draw();
  });
  $('#share', el).addEventListener('click', () => {
    const txt = shoppingAsText();
    if (!txt) return toast('Rien à partager');
    shareOrCopy('🛒 Liste de courses\n\n' + txt, 'Liste de courses');
  });
  $('#clear-checked', el).addEventListener('click', () => {
    state.shopping = state.shopping.filter((i) => !i.checked);
    save('shopping');
    draw();
  });
  $('#clear-all', el).addEventListener('click', async () => {
    if (!(await confirmModal('Vider toute la liste de courses ?', 'Vider'))) return;
    state.shopping = [];
    save('shopping');
    draw();
  });
  draw();
  return { title: 'Liste de courses' };
}
