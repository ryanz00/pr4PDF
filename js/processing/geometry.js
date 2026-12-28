// Geometria pura: homografia, proporção real da folha e utilidades de quadrilátero.
// Um "quad" é sempre [topo-esq, topo-dir, base-dir, base-esq], cada ponto {x, y}.

export const FULL_QUAD = Object.freeze([
  { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
]);

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function quadArea(q) {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2; // positivo = sentido horário na tela (y para baixo)
}

/** Verdadeiro se o quad é convexo, está na ordem certa e não é degenerado. */
export function isValidQuad(q, minArea = 0.002) {
  if (quadArea(q) < minArea) return false;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross <= 1e-6) return false;
  }
  return true;
}

/**
 * Homografia que leva o quadrado unitário (0,0)-(1,1) ao quad.
 * Devolve [a,b,c,d,e,f,g,h] onde
 *   x = (a·u + b·v + c) / (g·u + h·v + 1)
 *   y = (d·u + e·v + f) / (g·u + h·v + 1)
 */
export function squareToQuad(q) {
  const [p0, p1, p2, p3] = q;
  const dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy3 = p0.y - p1.y + p2.y - p3.y;
  let g = 0, h = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x;
    const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  return [
    p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x,
    p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y,
    g, h,
  ];
}

/**
 * Proporção largura/altura REAL da folha fotografada em ângulo
 * (método de Zhang & He para quadro branco). Medir só os lados na foto
 * achataria o documento quando a câmera está inclinada.
 */
export function estimateAspect(q, imgW, imgH) {
  const w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  const h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const naive = w / h;

  const cx = imgW / 2, cy = imgH / 2;
  const m = (p) => [p.x - cx, p.y - cy, 1];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const m1 = m(q[0]), m2 = m(q[1]), m3 = m(q[3]), m4 = m(q[2]);
  const c14 = cross(m1, m4);
  const k2 = dot(c14, m3) / dot(cross(m2, m4), m3);
  const k3 = dot(c14, m2) / dot(cross(m3, m4), m2);
  const n2 = m2.map((v, i) => k2 * v - m1[i]);
  const n3 = m3.map((v, i) => k3 * v - m1[i]);

  const long = Math.max(imgW, imgH);
  const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  let f = Math.sqrt(f2);
  // A foto só revela a distância focal quando há fuga nas duas direções. Sem
  // isso, ou com valor impossível, usa a típica de celular (~26 mm).
  const revealed = Math.abs(k2 - 1) > 0.06 && Math.abs(k3 - 1) > 0.06;
  if (!revealed || !(f > long * 0.5 && f < long * 2.2)) f = long * 0.76;

  const len = (n) => Math.sqrt((n[0] * n[0] + n[1] * n[1]) / (f * f) + n[2] * n[2]);
  let r = len(n2) / len(n3);
  if (!Number.isFinite(r) || r <= 0) r = naive;
  r = Math.min(naive * 1.8, Math.max(naive / 1.8, r));

  // Muito perto de A4 ou Carta: assume o papel exato, para preencher a página.
  for (const std of [210 / 297, 297 / 210, 8.5 / 11, 11 / 8.5]) {
    if (Math.abs(r / std - 1) < 0.022) return std;
  }
  return r;
}

/** Tamanho em pixels da página corrigida, sem inventar resolução. */
export function outputSize(q, imgW, imgH, maxLong) {
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  let h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const r = estimateAspect(q, imgW, imgH);
  if (w / h > r) h = w / r; else w = h * r;
  const k = Math.min(1, maxLong / Math.max(w, h));
  return { w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(h * k)) };
}

/** Recorta e endireita: amostra `src` (RGBA) dentro do quad, com interpolação bilinear. */
export function warp(src, sw, sh, quad, dw, dh) {
  const out = new Uint8ClampedArray(dw * dh * 4);
  const [a, b, c, d, e, f, g, h] = squareToQuad(quad);
  const maxX = sw - 1.001, maxY = sh - 1.001;
  const stride = sw * 4;
  let o = 0;
  for (let y = 0; y < dh; y++) {
    const v = (y + 0.5) / dh;
    let nx = b * v + c, ny = e * v + f, nz = h * v + 1;
    const du = 1 / dw;
    nx += a * du * 0.5; ny += d * du * 0.5; nz += g * du * 0.5;
    for (let x = 0; x < dw; x++) {
      let sx = nx / nz - 0.5, sy = ny / nz - 0.5;
      if (sx < 0) sx = 0; else if (sx > maxX) sx = maxX;
      if (sy < 0) sy = 0; else if (sy > maxY) sy = maxY;
      const ix = sx | 0, iy = sy | 0;
      const fx = sx - ix, fy = sy - iy;
      const w11 = fx * fy, w10 = fx - w11, w01 = fy - w11, w00 = 1 - fx - fy + w11;
      const p = iy * stride + ix * 4, p2 = p + stride;
      out[o] = src[p] * w00 + src[p + 4] * w10 + src[p2] * w01 + src[p2 + 4] * w11;
      out[o + 1] = src[p + 1] * w00 + src[p + 5] * w10 + src[p2 + 1] * w01 + src[p2 + 5] * w11;
      out[o + 2] = src[p + 2] * w00 + src[p + 6] * w10 + src[p2 + 2] * w01 + src[p2 + 6] * w11;
      out[o + 3] = 255;
      o += 4;
      nx += a * du; ny += d * du; nz += g * du;
    }
  }
  return out;
}
