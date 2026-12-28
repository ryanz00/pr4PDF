// Área de edição: ajuste dos 4 cantos com lupa e resultado com filtro ao vivo.
import { store } from './store.js';
import { $, $$, toast } from './ui.js';
import { detectCorners, freeCanvas, getSource, makeCanvas, renderPage } from './images.js';
import { FULL_QUAD, isValidQuad } from './processing/geometry.js';
import { applyLut, buildLut, lutIsNeutral } from './processing/filters.js';

const stage = $('#stage'), canvas = $('#stageCanvas'), quadEl = $('#quad'), poly = $('polygon', quadEl);
const handles = $$('.handle', stage), loupe = $('#loupe'), busy = $('#stageBusy');
const NAMES = ['superior esquerdo', 'superior direito', 'inferior direito', 'inferior esquerdo'];
const PAD = 26; // folga para alcançar cantos na beirada da foto

let mode = 'empty';   // empty | crop | result
let source = null;    // foto original decodificada
let view = null;      // onde a imagem está desenhada, em px de CSS
let preview = null;   // resultado filtrado, antes de brilho/contraste
let shown = null;     // canvas com o resultado já com brilho/contraste
let job = 0;          // descarta respostas atrasadas

const page = () => store.current;
export const editorMode = () => mode;

function setBusy(text) { busy.hidden = !text; if (text) $('#stageBusyText').textContent = text; }

function setMode(next) {
  mode = next;
  const crop = mode === 'crop';
  $('#empty').hidden = mode !== 'empty';
  $('#toolsCrop').hidden = !crop;
  $('#toolsResult').hidden = mode !== 'result';
  $('#stageTip').hidden = !crop;
  quadEl.style.display = crop ? '' : 'none';
  for (const h of handles) h.hidden = !crop;
  canvas.hidden = mode === 'empty';
  $('#edTitle').textContent = mode === 'result' ? 'Resultado da página' : 'Ajuste de perspectiva (4 pontos)';
}

// ---------- desenho ----------
function fit(w, h, pad, top = pad, bottom = pad) {
  const W = stage.clientWidth, H = stage.clientHeight;
  const s = Math.min((W - pad * 2) / w, (H - top - bottom) / h);
  return { s, cx: W / 2, cy: top + (H - top - bottom) / 2 };
}

function prepCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, stage.clientWidth, stage.clientHeight);
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

function drawCrop() {
  if (!source || !page()) return;
  const r = page().rotation, side = r % 180 !== 0;
  const w = source.naturalWidth, h = source.naturalHeight;
  const tip = $('#stageTip'), room = tip.offsetHeight + 22, onTop = tip.offsetTop < stage.clientHeight / 2; // a dica não cobre a foto
  view = { ...fit(side ? h : w, side ? w : h, PAD, onTop ? room : PAD, onTop ? PAD : room), r, w, h };
  const ctx = prepCanvas();
  ctx.translate(view.cx, view.cy); ctx.rotate((r * Math.PI) / 180); ctx.scale(view.s, view.s);
  ctx.drawImage(source, -w / 2, -h / 2);
  placeHandles();
}

function drawResult() {
  if (!shown) return;
  const v = fit(shown.width, shown.height, 16);
  const ctx = prepCanvas();
  const w = shown.width * v.s, h = shown.height * v.s, x = v.cx - w / 2, y = v.cy - h / 2;
  ctx.fillStyle = '#0a0a0a'; ctx.fillRect(x + 3, y + 4, w + 1, h + 1); ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.drawImage(shown, x, y, w, h);
}

const redraw = () => (mode === 'crop' ? drawCrop() : mode === 'result' ? drawResult() : null);

// Foto (0..1) ⇄ tela, considerando a rotação da página.
function toScreen(p) {
  const x = (p.x - 0.5) * view.w * view.s, y = (p.y - 0.5) * view.h * view.s;
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][view.r / 90];
  return { x: view.cx + x * c - y * s, y: view.cy + x * s + y * c };
}
function toPhoto(p) {
  const x = p.x - view.cx, y = p.y - view.cy;
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][view.r / 90];
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return { x: clamp((x * c + y * s) / (view.w * view.s) + 0.5), y: clamp((-x * s + y * c) / (view.h * view.s) + 0.5) };
}

function placeHandles() {
  const pts = page().corners.map(toScreen);
  poly.setAttribute('points', pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  handles.forEach((h, i) => {
    h.style.transform = `translate(${pts[i].x}px, ${pts[i].y}px)`;
    h.setAttribute('aria-label', `Canto ${NAMES[(i + view.r / 90) % 4]}. Use as setas para mover.`);
  });
}

function drawLoupe(i) {
  const D = loupe.width, ctx = loupe.getContext('2d');
  const dpr = D / 132, zoom = Math.max(view.s * 2.6, 0.55); // px de tela por px da foto
  const pts = page().corners, p = pts[i];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#e4e0d5'; ctx.fillRect(0, 0, D, D);
  ctx.translate(D / 2, D / 2); ctx.scale(dpr * zoom, dpr * zoom); ctx.rotate((view.r * Math.PI) / 180);
  ctx.translate(-p.x * view.w, -p.y * view.h);
  const half = 100 / zoom; // recorta só o trecho visível
  const sx = Math.max(0, p.x * view.w - half), sy = Math.max(0, p.y * view.h - half);
  const sw = Math.min(view.w, p.x * view.w + half) - sx, sh = Math.min(view.h, p.y * view.h + half) - sy;
  if (sw > 0 && sh > 0) ctx.drawImage(source, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.strokeStyle = '#2fa5ff'; ctx.lineWidth = 2.5 / zoom; ctx.beginPath();
  const a = pts[(i + 3) % 4], b = pts[(i + 1) % 4];
  ctx.moveTo(a.x * view.w, a.y * view.h); ctx.lineTo(p.x * view.w, p.y * view.h); ctx.lineTo(b.x * view.w, b.y * view.h); ctx.stroke();
  ctx.setTransform(1, 0, 0, 1, D / 2, D / 2);
  for (const [w, c] of [[8, '#fff'], [4, '#ff5c5c']]) {
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath();
    ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.moveTo(0, -18); ctx.lineTo(0, 18); ctx.stroke();
  }
  // Fica acima do dedo; perto do topo, vai para o lado.
  const s = toScreen(p), R = 66, W = stage.clientWidth, H = stage.clientHeight;
  let x = s.x - R, y = s.y - R - 108;
  if (y < 4) { y = Math.min(Math.max(4, s.y - R), H - 136); x = s.x < W / 2 ? s.x + 46 : s.x - 46 - 132; }
  loupe.style.transform = `translate(${Math.min(Math.max(4, x), W - 136)}px, ${y}px)`;
}

// ---------- cantos ----------
function moveCorner(i, screen) {
  const p = toPhoto(screen);
  const next = page().corners.map((c, j) => (j === i ? p : c));
  if (!isValidQuad(next)) return; // não deixa os lados se cruzarem
  page().corners = next;
  placeHandles();
}

handles.forEach((h, i) => {
  let grab = null;
  h.addEventListener('pointerdown', (e) => {
    if (e.button || !view) return;
    e.preventDefault(); h.setPointerCapture(e.pointerId); h.focus({ preventScroll: true });
    const s = toScreen(page().corners[i]);
    grab = { dx: s.x - e.clientX, dy: s.y - e.clientY }; // mantém a distância do dedo ao ponto
    h.classList.add('on'); stage.classList.add('dragging');
    loupe.hidden = false; drawLoupe(i);
  });
  h.addEventListener('pointermove', (e) => {
    if (!grab) return;
    moveCorner(i, { x: e.clientX + grab.dx, y: e.clientY + grab.dy });
    drawLoupe(i);
  });
  const end = () => {
    if (!grab) return;
    grab = null; h.classList.remove('on'); stage.classList.remove('dragging'); loupe.hidden = true;
    store.updatePage(page().id, { corners: page().corners, review: false });
  };
  h.addEventListener('pointerup', end);
  h.addEventListener('pointercancel', end);
  h.addEventListener('lostpointercapture', end);

  h.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const s = toScreen(page().corners[i]), k = e.shiftKey ? 12 : 2;
    moveCorner(i, { x: s.x + d[0] * k, y: s.y + d[1] * k });
    loupe.hidden = false; drawLoupe(i);
    store.updatePage(page().id, { corners: page().corners, review: false });
  });
  h.addEventListener('keyup', () => { if (!grab) loupe.hidden = true; });
  h.addEventListener('blur', () => { if (!grab) loupe.hidden = true; });
});

// ---------- modos ----------
export async function showCrop() {
  const id = page()?.id, my = ++job;
  if (!id) return showEmpty();
  setMode('crop');
  const wait = setTimeout(() => setBusy('Abrindo…'), 150);
  try {
    const img = await getSource(id);
    if (my !== job) return;
    source = img; drawCrop();
  } catch { if (my === job) toast('Não foi possível abrir esta foto.', { error: true }); } finally {
    clearTimeout(wait); if (my === job) setBusy('');
  }
}

export async function showResult() {
  const p = page(), my = ++job;
  if (!p) return showEmpty();
  if (mode !== 'result') { shown = null; prepCanvas(); }
  setMode('result');
  const wait = setTimeout(() => setBusy('Aplicando filtro…'), 120);
  try {
    const long = Math.round(Math.min(1800, Math.max(1400, stage.clientHeight * Math.min(window.devicePixelRatio || 1, 2.5))));
    const data = await renderPage(p, long, { tone: false });
    if (my !== job) return;
    preview = { data, id: p.id, filter: p.filter };
    applyTone();
  } catch (e) { if (my === job) toast('Não foi possível processar esta página.', { error: true }); console.error(e); } finally {
    clearTimeout(wait); if (my === job) setBusy('');
  }
}

export function showEmpty() {
  job++; source = preview = shown = null; view = null;
  setBusy(''); setMode('empty');
}

/** Brilho e contraste sobre o resultado já filtrado; leve o bastante para rodar ao vivo. */
export function applyTone() {
  const p = page();
  if (mode !== 'result' || !preview || !p || preview.id !== p.id || preview.filter !== p.filter) return;
  const { data } = preview;
  if (!shown || shown.width !== data.width || shown.height !== data.height) {
    if (shown) freeCanvas(shown);
    shown = makeCanvas(data.width, data.height);
  }
  let out = data;
  if (!lutIsNeutral(p.filter, p.brightness, p.contrast)) {
    out = new ImageData(data.width, data.height);
    applyLut(data.data, out.data, buildLut(p.filter, p.brightness, p.contrast));
  }
  shown.getContext('2d').putImageData(out, 0, 0);
  drawResult();
}

export function rotate(dir) {
  const p = page();
  if (!p) return;
  store.updatePage(p.id, { rotation: (p.rotation + dir * 90 + 360) % 360 });
  if (mode === 'crop') drawCrop(); else showResult();
}

export async function autoCrop() {
  const p = page();
  if (!p || !source) return;
  const my = job;
  setBusy('Procurando a folha…');
  try {
    const corners = await detectCorners(source, source.naturalWidth, source.naturalHeight);
    if (my !== job || page() !== p) return;
    if (corners) {
      store.updatePage(p.id, { corners, review: false }); drawCrop();
    } else toast('Não achei as bordas da folha. Ajuste os cantos à mão.');
  } finally { if (my === job) setBusy(''); }
}

export function fullPhoto() {
  store.updatePage(page().id, { corners: FULL_QUAD.map((c) => ({ ...c })), review: false });
  drawCrop();
}

export function confirmCrop() {
  if (page().review) store.updatePage(page().id, { review: false }, { visual: false });
  return showResult();
}

new ResizeObserver(redraw).observe(stage);
