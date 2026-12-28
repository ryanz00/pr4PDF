// Filtros de digitalização. Trabalham direto no buffer RGBA, sem dependências.
//
// Cada página passa por duas etapas:
//   1. applyFilter  – pesada (estima a iluminação do papel e remove sombras)
//   2. applyLut     – leve (brilho e contraste), roda ao vivo enquanto o usuário arrasta

/**
 * Mapa de iluminação do papel numa grade grosseira: para cada célula, a cor do
 * papel ali. Células que não parecem papel (fotos, blocos escuros) são
 * preenchidas pelas vizinhas, para não serem "clareadas" por engano.
 */
function paperMap(px, w, h) {
  const cell = Math.max(6, Math.round(Math.max(w, h) / 72));
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), n = gw * gh;
  const map = new Float32Array(n * 3);
  const lum = new Float32Array(n);
  const step = Math.max(1, Math.floor(cell / 9));

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const x0 = gx * cell, y0 = gy * cell;
      const x1 = Math.min(w, x0 + cell), y1 = Math.min(h, y0 + cell);
      let sum = 0, cnt = 0;
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
        const p = (y * w + x) * 4;
        sum += px[p] * 0.299 + px[p + 1] * 0.587 + px[p + 2] * 0.114; cnt++;
      }
      const mean = sum / cnt;
      let r = 0, g = 0, b = 0, c = 0; // média só da metade clara = papel, sem a tinta
      for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
        const p = (y * w + x) * 4;
        if (px[p] * 0.299 + px[p + 1] * 0.587 + px[p + 2] * 0.114 >= mean - 0.5) {
          r += px[p]; g += px[p + 1]; b += px[p + 2]; c++;
        }
      }
      const i = gy * gw + gx;
      map[i * 3] = r / c; map[i * 3 + 1] = g / c; map[i * 3 + 2] = b / c;
      lum[i] = (r * 0.299 + g * 0.587 + b * 0.114) / c;
    }
  }

  // Cor de referência do papel: média das células entre os percentis 60 e 95.
  const order = Array.from(lum.keys()).sort((a, b) => lum[a] - lum[b]);
  let R = 0, G = 0, B = 0, k = 0;
  for (let i = Math.floor(n * 0.6); i < Math.max(Math.floor(n * 0.6) + 1, n * 0.95); i++) {
    const c = order[Math.min(i, n - 1)] * 3;
    R += map[c]; G += map[c + 1]; B += map[c + 2]; k++;
  }
  R = Math.max(R / k, 1); G = Math.max(G / k, 1); B = Math.max(B / k, 1);
  const refL = R * 0.299 + G * 0.587 + B * 0.114;

  // Quais células são papel? Parte das claras e cresce para as vizinhas enquanto
  // a luz muda aos poucos (sombra). Mudança brusca é impressão: foto, tarja, tabela.
  const neutral = (i) => {
    const r = map[i * 3] / R, g = map[i * 3 + 1] / G, b = map[i * 3 + 2] / B;
    const hi = Math.max(r, g, b, 0.01);
    return (hi - Math.min(r, g, b)) / hi < 0.24;
  };
  const valid = new Uint8Array(n);
  const queue = [];
  for (let i = 0; i < n; i++) if (lum[i] > refL * 0.86 && neutral(i)) { valid[i] = 1; queue.push(i); }
  const any = queue.length > 0;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % gw, y = (i / gw) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      const j = ny * gw + nx;
      if (!valid[j] && lum[j] > lum[i] * 0.76 && lum[j] > refL * 0.12 && neutral(j)) { valid[j] = 1; queue.push(j); }
    }
  }
  if (!any) for (let i = 0; i < n; i++) { map[i * 3] = R; map[i * 3 + 1] = G; map[i * 3 + 2] = B; valid[i] = 1; }

  // Preenche as células inválidas a partir das bordas.
  let pending = [];
  for (let i = 0; i < n; i++) if (!valid[i]) pending.push(i);
  while (pending.length) {
    const next = [], filled = [];
    for (const i of pending) {
      const x = i % gw, y = (i / gw) | 0;
      let r = 0, g = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const j = ny * gw + nx;
        if (valid[j]) { r += map[j * 3]; g += map[j * 3 + 1]; b += map[j * 3 + 2]; c++; }
      }
      if (c) filled.push([i, r / c, g / c, b / c]); else next.push(i);
    }
    for (const [i, r, g, b] of filled) { map[i * 3] = r; map[i * 3 + 1] = g; map[i * 3 + 2] = b; valid[i] = 1; }
    pending = next;
  }

  // Suaviza (3×3) para não deixar degraus entre as células.
  let cur = map;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(n * 3);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (let ch = 0; ch < 3; ch++) {
      let s = 0, ws = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const wt = (dx ? 1 : 2) * (dy ? 1 : 2);
        s += cur[(ny * gw + nx) * 3 + ch] * wt; ws += wt;
      }
      out[(y * gw + x) * 3 + ch] = s / ws;
    }
    cur = out;
  }
  return { map: cur, gw, gh, cell };
}

/** Percorre a imagem chamando fn(linha, bgR, bgG, bgB) com o papel interpolado. */
function eachRow(w, h, pm, fn) {
  const { map, gw, gh, cell } = pm;
  const row = new Float32Array(w * 3);
  const xi = new Int32Array(w), xj = new Int32Array(w), xf = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const g = Math.min(gw - 1, Math.max(0, (x + 0.5) / cell - 0.5));
    xi[x] = g | 0; xj[x] = Math.min(gw - 1, xi[x] + 1); xf[x] = g - xi[x];
  }
  for (let y = 0; y < h; y++) {
    const g = Math.min(gh - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = g | 0, y1 = Math.min(gh - 1, y0 + 1), fy = g - y0;
    for (let x = 0; x < w; x++) {
      const fx = xf[x];
      const a = (y0 * gw + xi[x]) * 3, b = (y0 * gw + xj[x]) * 3;
      const c = (y1 * gw + xi[x]) * 3, d = (y1 * gw + xj[x]) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const top = map[a + ch] + (map[b + ch] - map[a + ch]) * fx;
        const bot = map[c + ch] + (map[d + ch] - map[c + ch]) * fx;
        row[x * 3 + ch] = top + (bot - top) * fy;
      }
    }
    fn(y, row);
  }
}

/** Nitidez sobre a luminância; não cria franjas coloridas. */
function sharpen(px, w, h, amount) {
  const L = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < L.length; i++, p += 4) L[i] = (px[p] * 77 + px[p + 1] * 150 + px[p + 2] * 29) >> 8;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const blur = (L[i] * 4 + (L[i - 1] + L[i + 1] + L[i - w] + L[i + w]) * 2
        + L[i - w - 1] + L[i - w + 1] + L[i + w - 1] + L[i + w + 1]) / 16;
      const d = (L[i] - blur) * amount;
      if (d > 1.5 || d < -1.5) { const p = i * 4; px[p] += d; px[p + 1] += d; px[p + 2] += d; }
    }
  }
}

function magic(px, w, h) {
  const BLACK = 0.14, WHITE = 0.9, SAT = 1.05;
  eachRow(w, h, paperMap(px, w, h), (y, bg) => {
    let p = y * w * 4;
    for (let x = 0, q = 0; x < w; x++, p += 4, q += 3) {
      const r = (px[p] / bg[q] - BLACK) / (WHITE - BLACK);
      const g = (px[p + 1] / bg[q + 1] - BLACK) / (WHITE - BLACK);
      const b = (px[p + 2] / bg[q + 2] - BLACK) / (WHITE - BLACK);
      const l = r * 0.299 + g * 0.587 + b * 0.114;
      px[p] = (l + (r - l) * SAT) * 255;
      px[p + 1] = (l + (g - l) * SAT) * 255;
      px[p + 2] = (l + (b - l) * SAT) * 255;
    }
  });
  sharpen(px, w, h, 0.9);
}

function gray(px, w, h) {
  const BLACK = 0.08, WHITE = 0.94;
  eachRow(w, h, paperMap(px, w, h), (y, bg) => {
    let p = y * w * 4;
    for (let x = 0, q = 0; x < w; x++, p += 4, q += 3) {
      const l = (px[p] / bg[q]) * 0.299 + (px[p + 1] / bg[q + 1]) * 0.587 + (px[p + 2] / bg[q + 2]) * 0.114;
      px[p] = px[p + 1] = px[p + 2] = ((l - BLACK) / (WHITE - BLACK)) * 255;
    }
  });
  sharpen(px, w, h, 0.6);
}

/**
 * Preto e branco: limiar adaptativo por imagem integral. Aqui sai a distância
 * de cada pixel ao limiar (128 = em cima dele); a LUT faz o corte final, então
 * "brilho" engrossa ou afina o traço em vez de só clarear.
 */
function blackWhite(px, w, h) {
  const n = w * h;
  const L = new Float32Array(n);
  eachRow(w, h, paperMap(px, w, h), (y, bg) => {
    let p = y * w * 4, i = y * w;
    for (let x = 0, q = 0; x < w; x++, p += 4, q += 3, i++) {
      L[i] = Math.min(1.1, (px[p] / bg[q]) * 0.299 + (px[p + 1] / bg[q + 1]) * 0.587 + (px[p + 2] / bg[q + 2]) * 0.114);
    }
  });
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = 0; x < w; x++) { acc += L[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + acc; }
  }
  const r = Math.max(6, Math.round(Math.max(w, h) / 90));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const t = Math.min(0.8, Math.max(0.6, mean * 0.87));
      const i = y * w + x, p = i * 4;
      px[p] = px[p + 1] = px[p + 2] = 128 + (L[i] - t) * 320;
    }
  }
}

export function applyFilter(px, w, h, filter) {
  if (filter === 'magic') magic(px, w, h);
  else if (filter === 'gray') gray(px, w, h);
  else if (filter === 'bw') blackWhite(px, w, h);
  return px;
}

/** Tabela de brilho/contraste (ambos de -100 a 100) para o filtro. */
export function buildLut(filter, brightness, contrast) {
  const lut = new Uint8ClampedArray(256);
  if (filter === 'bw') {
    const slope = 4 * (contrast >= 0 ? 1 + contrast / 25 : 1 + contrast / 135);
    for (let i = 0; i < 256; i++) lut[i] = 128 + (i - 128 + brightness * 0.6) * slope;
  } else {
    const k = contrast >= 0 ? 1 + (contrast / 100) * 1.6 : 1 + (contrast / 100) * 0.75;
    for (let i = 0; i < 256; i++) lut[i] = 128 + (i - 128) * k + brightness * 0.9;
  }
  return lut;
}

export const lutIsNeutral = (filter, b, c) => filter !== 'bw' && b === 0 && c === 0;

/** Aplica a tabela de `src` em `dst` (podem ser o mesmo buffer). */
export function applyLut(src, dst, lut) {
  for (let p = 0; p < src.length; p += 4) {
    dst[p] = lut[src[p]]; dst[p + 1] = lut[src[p + 1]]; dst[p + 2] = lut[src[p + 2]]; dst[p + 3] = 255;
  }
}
