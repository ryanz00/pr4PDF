// Ponte entre fotos (Blob), canvas e o worker de processamento.
import { IMPORT_LIMITS, MAX_SOURCE } from './config.js';
import * as db from './db.js';
import { outputSize } from './processing/geometry.js';

// ---------- worker ----------
let seq = 0;
const waiting = new Map();

/** Sobe o worker e confirma que responde; sem suporte, processa na própria página. */
const engine = new Promise((resolve) => {
  const fallback = () => resolve(import('./processing/tasks.js').then((m) => async (type, args) => m.runTask(type, args).result));
  try {
    const worker = new Worker(new URL('./processing/worker.js', import.meta.url), { type: 'module' });
    worker.onerror = () => { worker.terminate(); fallback(); };
    worker.onmessage = ({ data }) => {
      if (data.ready) {
        resolve((type, args) => new Promise((ok, fail) => {
          const id = ++seq;
          waiting.set(id, { ok, fail });
          worker.postMessage({ id, type, args }, [args.buffer]);
        }));
        return;
      }
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) job.fail(new Error(data.error)); else job.ok(data.result);
    };
  } catch { fallback(); }
});
const run = async (type, args) => (await engine)(type, args);

// ---------- utilidades ----------
export async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    // SEGURANÇA: lê as dimensões antes de descompactar. Uma imagem de poucos KB pode
    // se expandir para vários GB na memória ("bomba de descompressão").
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('Imagem inválida')); img.src = url; });
    if (!img.naturalWidth) throw new Error('Imagem vazia');
    if (img.naturalWidth * img.naturalHeight > IMPORT_LIMITS.pixels) throw new Error('Imagem grande demais');
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

/** Devolve a memória do canvas na hora; o Safari do iPhone tem um teto baixo. */
export const freeCanvas = (c) => { c.width = 0; c.height = 0; };

export const toJpeg = (canvas, q) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Sem memória para a imagem'))), 'image/jpeg', q);
});

function pixels(source, sx, sy, sw, sh, w, h) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  freeCanvas(c);
  return data;
}

// ---------- fotos ----------
/**
 * SEGURANÇA: decide pelo conteúdo, não pelo nome nem pelo tipo declarado (os dois são
 * fáceis de falsificar). SVG fica de fora: é um documento que aceita scripts e links.
 */
export async function isPhoto(file) {
  if (!file.size || file.size > IMPORT_LIMITS.bytes) return false;
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...b);
  return (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)        // JPEG
    || text.startsWith('\x89PNG\r\n\x1a\n')
    || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP')
    || text.startsWith('GIF8') || text.startsWith('BM')
    || text.slice(4, 8) === 'ftyp'                                // HEIC e AVIF
    || text.startsWith('II*\0') || text.startsWith('MM\0*');      // TIFF (Safari)
}

/** Prepara uma foto para guardar: aplica a rotação da câmera e limita o tamanho. */
export async function normalizePhoto(blob) {
  if (!await isPhoto(blob)) throw new Error('Arquivo não é uma foto aceita');
  const img = await loadImage(blob);
  const w = img.naturalWidth, h = img.naturalHeight;
  const k = Math.min(1, MAX_SOURCE.long / Math.max(w, h), Math.sqrt(MAX_SOURCE.area / (w * h)));
  if (k === 1 && blob.type === 'image/jpeg' && blob.size < 9e6) return { photo: new Blob([blob], { type: 'image/jpeg' }), img };
  const c = makeCanvas(w * k, h * k);
  const ctx = c.getContext('2d', { alpha: false });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const photo = await toJpeg(c, 0.94);
  freeCanvas(c);
  return { photo, img };
}

// As duas últimas fotos abertas ficam decodificadas; as demais, só no banco.
const cache = new Map();
export function getSource(id) {
  let entry = cache.get(id);
  if (entry) cache.delete(id);
  else {
    entry = db.getPhoto(id).then((blob) => { if (!blob) throw new Error('Foto não encontrada'); return loadImage(blob); });
    entry.catch(() => cache.delete(id));
  }
  cache.set(id, entry);
  while (cache.size > 2) cache.delete(cache.keys().next().value);
  return entry;
}
export const forgetSources = () => cache.clear();

/** Procura a folha. Aceita imagem ou vídeo. Devolve cantos em 0..1 ou null. */
export async function detectCorners(source, w, h, size = 480) {
  const k = Math.min(1, size / Math.max(w, h));
  const d = pixels(source, 0, 0, w, h, w * k, h * k);
  const res = await run('detect', { buffer: d.data.buffer, width: d.width, height: d.height });
  return res && res.score >= 0.46 ? res.quad : null;
}

/** Cantos na ordem em que aparecem depois de girar a página. */
export const rotatedCorners = (page) => {
  const s = page.rotation / 90;
  return [0, 1, 2, 3].map((j) => page.corners[(j - s + 4) % 4]);
};

/**
 * Página pronta: recortada, endireitada, girada e filtrada.
 * `tone: false` deixa brilho/contraste de fora (o editor aplica ao vivo).
 */
export async function renderPage(page, maxLong, { tone = true } = {}) {
  const img = await getSource(page.id);
  const W = img.naturalWidth, H = img.naturalHeight;
  const quad = rotatedCorners(page).map((p) => ({ x: p.x * W, y: p.y * H }));
  const full = outputSize(quad, W, H, Infinity);
  const out = outputSize(quad, W, H, maxLong);

  // Lê só a região do recorte, já reduzida quando a saída é menor.
  const k = Math.min(1, (1.2 * Math.max(out.w, out.h)) / Math.max(full.w, full.h));
  const xs = quad.map((p) => p.x), ys = quad.map((p) => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 3), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 3);
  const x1 = Math.min(W, Math.ceil(Math.max(...xs)) + 3), y1 = Math.min(H, Math.ceil(Math.max(...ys)) + 3);
  const d = pixels(img, x0, y0, x1 - x0, y1 - y0, (x1 - x0) * k, (y1 - y0) * k);
  const kx = d.width / (x1 - x0), ky = d.height / (y1 - y0);

  const r = await run('render', {
    buffer: d.data.buffer, width: d.width, height: d.height,
    quad: quad.map((p) => ({ x: (p.x - x0) * kx, y: (p.y - y0) * ky })),
    outW: out.w, outH: out.h, filter: page.filter,
    lut: tone ? { brightness: page.brightness, contrast: page.contrast } : null,
  });
  return new ImageData(new Uint8ClampedArray(r.buffer), r.width, r.height);
}

export async function renderJpeg(page, maxLong, quality) {
  const data = await renderPage(page, maxLong);
  const c = makeCanvas(data.width, data.height);
  c.getContext('2d', { alpha: false }).putImageData(data, 0, 0);
  const blob = await toJpeg(c, quality);
  freeCanvas(c);
  return { blob, width: data.width, height: data.height };
}

/** Miniatura: filtra num tamanho legível e só depois reduz, senão o texto some. */
export async function renderThumb(page) {
  const data = await renderPage(page, 900);
  const big = makeCanvas(data.width, data.height);
  big.getContext('2d', { alpha: false }).putImageData(data, 0, 0);
  const k = Math.min(1, 380 / Math.max(data.width, data.height));
  const small = makeCanvas(data.width * k, data.height * k);
  const ctx = small.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(big, 0, 0, small.width, small.height);
  const blob = await toJpeg(small, 0.82);
  freeCanvas(big); freeCanvas(small);
  return blob;
}
