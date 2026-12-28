// Peças de interface compartilhadas: avisos, confirmação e formatação.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const box = $('#toasts');
if (box.showPopover) box.popover = 'manual';

/**
 * Aviso curto. Com `action`, mostra um botão (ex.: Desfazer).
 * `onEnd` roda quando some sem o botão ter sido usado.
 */
export function toast(message, { action, onAction, onEnd, error = false, time = action ? 6500 : 3800 } = {}) {
  // Reabrir o popover o traz para cima de qualquer diálogo aberto.
  if (box.showPopover) { try { box.hidePopover(); } catch { /* já fechado */ } box.showPopover(); }
  const el = document.createElement('div');
  el.className = `toast${error ? ' err' : ''}`;
  const text = document.createElement('span');
  text.textContent = message;
  el.append(text);
  let timer, done = false;
  const close = (used) => {
    if (done) return;
    done = true; clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
    if (!used) onEnd?.();
  };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action;
    b.onclick = () => { close(true); onAction(); };
    el.append(b);
  }
  box.append(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  if (time) timer = setTimeout(close, time);
  return { close, update: (m) => { text.textContent = m; } };
}

export function confirmDialog({ title, text, ok }) {
  const dlg = $('#dlgConfirm');
  $('#cfTitle').textContent = title;
  $('#cfText').textContent = text;
  $('#cfOk').textContent = ok;
  dlg.returnValue = '';
  dlg.showModal();
  $('#cfCancel').focus();
  return new Promise((resolve) => {
    $('#cfOk').onclick = () => dlg.close('ok');
    $('#cfCancel').onclick = () => dlg.close();
    dlg.onclose = () => resolve(dlg.returnValue === 'ok');
  });
}

/** Fecha ao tocar fora ou no X. */
export function wireSheet(dlg, canClose = () => true) {
  dlg.addEventListener('click', (e) => {
    if ((e.target === dlg || e.target.closest('[data-close]')) && canClose()) dlg.close();
  });
}

export function formatBytes(n) {
  if (n < 1e6) return `${Math.max(1, Math.round(n / 1000))} KB`;
  return `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
