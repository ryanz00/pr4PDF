// Miniaturas: abrir, reordenar (arrastar ou botões) e excluir.
import { store } from './store.js';
import { $, $$, icon, toast } from './ui.js';
import { renderThumb } from './images.js';

const grid = $('#grid');
const urls = new Map(); // id → { blob, url }

function thumbUrl(page) {
  if (!page.thumb) return '';
  const u = urls.get(page.id);
  if (u?.blob === page.thumb) return u.url;
  if (u) URL.revokeObjectURL(u.url);
  const url = URL.createObjectURL(page.thumb);
  urls.set(page.id, { blob: page.thumb, url });
  return url;
}

export function renderGrid() {
  const list = store.list, focus = document.activeElement?.closest?.('.card') ? document.activeElement : null;
  const back = focus && { id: focus.closest('.card').dataset.id, act: focus.dataset.pg };
  for (const [id, u] of urls) if (!store.pages.has(id)) { URL.revokeObjectURL(u.url); urls.delete(id); }

  grid.replaceChildren(...list.map((p, i) => {
    const li = document.createElement('li');
    const n = i + 1, sel = p.id === store.doc.currentId;
    li.className = `card${sel ? ' sel' : ''}`;
    li.dataset.id = p.id;
    // SEGURANÇA (XSS): só entram aqui números calculados e endereços blob: criados pelo
    // próprio app. Texto digitado pelo usuário nunca deve ser colocado neste modelo.
    li.innerHTML = `
      <button class="card-open" type="button" data-pg="open" aria-label="Editar página ${n}"${sel ? ' aria-current="true"' : ''}>
        <span class="thumb">${p.thumb ? `<img alt="" src="${thumbUrl(p)}">` : '<span class="spin"></span>'}</span>
        <span class="card-label">Pág. ${n}</span>
      </button>
      ${p.review ? '<span class="badge">Revisar corte</span>' : ''}
      <div class="card-tools">
        <button type="button" data-pg="prev" aria-label="Mover página ${n} para antes"${i ? '' : ' disabled'}>${icon('prev')}</button>
        <button type="button" data-pg="grip" class="grip" aria-label="Arrastar página ${n} para reordenar"${list.length > 1 ? '' : ' disabled'} tabindex="-1">${icon('grip')}</button>
        <button type="button" data-pg="next" aria-label="Mover página ${n} para depois"${n < list.length ? '' : ' disabled'}>${icon('next')}</button>
        <button type="button" data-pg="del" aria-label="Excluir página ${n}">${icon('trash')}</button>
      </div>`;
    return li;
  }));

  const add = document.createElement('li');
  add.innerHTML = `<button class="add" type="button" data-pg="add">${icon('plus')} Adicionar página</button>`;
  grid.append(add);

  if (back) { // redesenhar não pode derrubar o foco de quem usa teclado
    const card = $(`.card[data-id="${back.id}"]`, grid);
    const b = card && $(`[data-pg="${back.act}"]`, card);
    (b && !b.disabled ? b : card && $('.card-open', card))?.focus({ preventScroll: true });
  }
}

// ---------- miniaturas em segundo plano ----------
const pending = new Map();
let chain = Promise.resolve();
export function refreshThumb(id, delay = 280) {
  clearTimeout(pending.get(id));
  pending.set(id, setTimeout(() => {
    pending.delete(id);
    chain = chain.then(async () => {
      const page = store.pages.get(id);
      if (!page) return;
      const thumb = await renderThumb(page);
      if (!store.pages.has(id)) return;
      store.updatePage(id, { thumb }, { visual: false });
      const holder = $(`.card[data-id="${id}"] .thumb`, grid);
      if (holder) { const img = new Image(); img.alt = ''; img.src = thumbUrl(page); holder.replaceChildren(img); }
    }).catch(console.error);
  }, delay));
}

export function deletePage(id) {
  const removed = store.removePage(id);
  if (!removed) return;
  const next = $$('.card-open', grid)[Math.min(removed.index, store.order.length - 1)];
  if (next) next.focus({ preventScroll: true }); else $('#edTitle').focus();
  toast(`Página ${removed.index + 1} excluída.`, { action: 'Desfazer', onAction: removed.undo, onEnd: removed.commit });
}

grid.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pg]');
  if (!b) return;
  if (b.dataset.pg === 'add') return grid.dispatchEvent(new CustomEvent('addpage'));
  const id = b.closest('.card').dataset.id, i = store.order.indexOf(id);
  if (b.dataset.pg === 'open') { if (!suppressClick) grid.dispatchEvent(new CustomEvent('openpage', { detail: id })); }
  if (b.dataset.pg === 'prev') store.move(id, i - 1);
  if (b.dataset.pg === 'next') store.move(id, i + 1);
  if (b.dataset.pg === 'del') deletePage(id);
});

// ---------- arrastar para reordenar ----------
// No toque, só a alça arrasta, para não brigar com a rolagem. No mouse, a miniatura também.
let drag = null, suppressClick = false;

grid.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.grip'), open = e.target.closest('.card-open');
  if (e.button || !(grip && !grip.disabled) && !(open && e.pointerType === 'mouse')) return;
  if (store.order.length < 2) return;
  const card = e.target.closest('.card');
  suppressClick = false;
  drag = { card, id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, on: false, scroll: window.scrollY };
  if (grip) e.preventDefault();
});

function beginDrag() {
  drag.on = true; suppressClick = true;
  drag.card.setPointerCapture(drag.id);
  drag.card.classList.add('drag');
  const r = drag.card.getBoundingClientRect();
  drag.ox = drag.x - r.left; drag.oy = drag.y - r.top;
  requestAnimationFrame(tick);
}

/** Posição de layout do cartão, sem o transform do arraste. */
const slot = (card) => {
  const g = grid.getBoundingClientRect();
  return { left: g.left + card.offsetLeft, top: g.top + card.offsetTop, w: card.offsetWidth, h: card.offsetHeight };
};

function placeDrag() {
  const cards = $$('.card', grid), me = drag.card;
  const cx = drag.cx - drag.ox + me.offsetWidth / 2, cy = drag.cy - drag.oy + me.offsetHeight / 2;
  for (const other of cards) {
    if (other === me) continue;
    const s = slot(other);
    if (cx > s.left && cx < s.left + s.w && cy > s.top && cy < s.top + s.h) {
      const after = cards.indexOf(me) < cards.indexOf(other);
      const before = new Map(cards.map((c) => [c, slot(c)]));
      other[after ? 'after' : 'before'](me);
      for (const c of cards) { // os vizinhos deslizam para o novo lugar
        if (c === me) continue;
        const a = before.get(c), b = slot(c);
        if (a.left !== b.left || a.top !== b.top) c.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      break;
    }
  }
  const s = slot(me);
  me.style.transform = `translate(${drag.cx - drag.ox - s.left}px, ${drag.cy - drag.oy - s.top}px) rotate(2deg)`;
}

function tick() {
  if (!drag?.on) return;
  const edge = 90, bottom = window.innerHeight - 80;
  const v = drag.cy < edge ? drag.cy - edge : drag.cy > bottom - edge ? drag.cy - (bottom - edge) : 0;
  if (v) window.scrollBy(0, v * 0.16);
  placeDrag();
  requestAnimationFrame(tick);
}

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.cx = e.clientX; drag.cy = e.clientY;
  if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) beginDrag();
});

function endDrag(cancel) {
  if (!drag) return;
  const { card, on } = drag;
  drag = null;
  if (!on) return;
  card.classList.remove('drag'); card.style.transform = '';
  setTimeout(() => { suppressClick = false; }, 0);
  if (cancel) return renderGrid();
  store.move(card.dataset.id, $$('.card', grid).indexOf(card));
}
window.addEventListener('pointerup', (e) => { if (e.pointerId === drag?.id) endDrag(false); });
window.addEventListener('pointercancel', (e) => { if (e.pointerId === drag?.id) endDrag(true); });
grid.addEventListener('dragstart', (e) => e.preventDefault());
grid.addEventListener('contextmenu', (e) => { if (drag) e.preventDefault(); });
