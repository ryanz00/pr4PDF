// Auto-recorte: encontra a folha na foto sem OpenCV (que pesaria vários MB).
// Bordas → linhas de Hough → melhor quadrilátero por apoio de borda e contraste.

import { isValidQuad, quadArea } from './geometry.js';

/** Fechamento morfológico (máximo seguido de mínimo): apaga o texto, mantém a folha. */
function close(src, w, h, r) {
  const pass = (inp, pick) => {
    const a = new Float32Array(w * h), b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = inp[y * w + x];
      for (let j = Math.max(0, x - r); j <= Math.min(w - 1, x + r); j++) m = pick(m, inp[y * w + j]);
      a[y * w + x] = m;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = a[y * w + x];
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) m = pick(m, a[j * w + x]);
      b[y * w + x] = m;
    }
    return b;
  };
  return pass(pass(src, Math.max), Math.min);
}

function blur(src, w, h) {
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  const at = (v, max) => (v < 0 ? 0 : v > max ? max : v);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w;
    a[o + x] = (src[o + at(x - 2, w - 1)] + src[o + at(x + 2, w - 1)]
      + 4 * (src[o + at(x - 1, w - 1)] + src[o + at(x + 1, w - 1)]) + 6 * src[o + x]) / 16;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    b[y * w + x] = (a[at(y - 2, h - 1) * w + x] + a[at(y + 2, h - 1) * w + x]
      + 4 * (a[at(y - 1, h - 1) * w + x] + a[at(y + 1, h - 1) * w + x]) + 6 * a[y * w + x]) / 16;
  }
  return b;
}

/**
 * @param {Uint8ClampedArray} px RGBA já reduzido (lado maior ≈ 480 px)
 * @returns {{quad: {x:number,y:number}[], score: number} | null} quad em 0..1
 */
export function detectDocument(px, w, h) {
  const n = w * h;
  const gx = new Float32Array(n), gy = new Float32Array(n), mag = new Float32Array(n);

  // Gradiente do canal mais forte: acha papel branco em mesa clara mas colorida.
  const radius = Math.max(2, Math.round(Math.max(w, h) / 110));
  for (let ch = 0; ch < 3; ch++) {
    let c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = px[i * 4 + ch];
    c = blur(close(c, w, h, radius), w, h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const dx = (c[i - w + 1] + 2 * c[i + 1] + c[i + w + 1] - c[i - w - 1] - 2 * c[i - 1] - c[i + w - 1]) / 8;
      const dy = (c[i + w - 1] + 2 * c[i + w] + c[i + w + 1] - c[i - w - 1] - 2 * c[i - w] - c[i - w + 1]) / 8;
      const m = Math.hypot(dx, dy);
      if (m > mag[i]) { mag[i] = m; gx[i] = dx; gy[i] = dy; }
    }
  }

  // Afina as bordas (supressão de não máximos).
  const pts = [];
  const MIN = 1.6;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, m = mag[i];
    if (m < MIN) continue;
    const ux = gx[i] / m, uy = gy[i] / m;
    const sx = Math.abs(ux) > 0.38 ? Math.sign(ux) : 0, sy = Math.abs(uy) > 0.38 ? Math.sign(uy) : 0;
    const a = mag[i + sy * w + sx], b = mag[i - sy * w - sx];
    if (m < a || m <= b) continue;
    const off = (a - b) / (2 * Math.max(1e-6, 2 * m - a - b)); // pico subpixel
    const len = Math.hypot(sx, sy);
    pts.push({ x: x + off * sx * (len ? 1 : 0), y: y + off * sy * (len ? 1 : 0), m, ux, uy });
  }
  if (pts.length < 40) return null;

  // Hough com ângulo completo (0–360°), para separar claro→escuro de escuro→claro.
  const diag = Math.ceil(Math.hypot(w, h));
  const NT = 360, RB = 1.5, NR = Math.ceil((2 * diag) / RB) + 2;
  const acc = new Float32Array(NT * NR);
  const cos = new Float32Array(NT), sin = new Float32Array(NT);
  for (let t = 0; t < NT; t++) { cos[t] = Math.cos((t * Math.PI) / 180); sin[t] = Math.sin((t * Math.PI) / 180); }
  for (const p of pts) {
    const t0 = Math.round((Math.atan2(p.uy, p.ux) * 180) / Math.PI);
    const vote = Math.min(3, Math.sqrt(p.m));
    for (let d = -4; d <= 4; d++) {
      const t = (t0 + d + 720) % 360;
      acc[t * NR + Math.round((p.x * cos[t] + p.y * sin[t] + diag) / RB)] += vote * (1 - Math.abs(d) / 7);
    }
  }

  const peaks = [];
  const minVote = Math.min(w, h) * 0.12;
  for (let t = 0; t < NT; t++) for (let r = 1; r < NR - 1; r++) {
    const v = acc[t * NR + r];
    if (v < minVote) continue;
    const s = v + 0.5 * (acc[t * NR + r - 1] + acc[t * NR + r + 1]);
    peaks.push({ t, rho: r * RB - diag, v: s });
  }
  peaks.sort((a, b) => b.v - a.v);

  const lines = [];
  for (const p of peaks) {
    if (lines.length >= 52) break;
    const dup = lines.some((l) => {
      const dt = Math.abs(((p.t - l.t0 + 540) % 360) - 180);
      return dt < 7 && Math.abs(p.rho - l.rho0) < 7;
    });
    if (dup) continue;
    // Piso e azulejo geram dezenas de paralelas: limita por direção, senão elas
    // ocupam todas as vagas e a borda da folha fica de fora.
    const parallel = lines.reduce((c, l) => c + (Math.abs(((p.t - l.t0 + 540) % 360) - 180) <= 5 ? 1 : 0), 0);
    if (parallel >= 7) continue;
    const l = refine(p);
    // Picos vizinhos costumam convergir para a mesma borda depois do ajuste.
    const same = lines.some((o) => o.nx * l.nx + o.ny * l.ny > 0.998
      && Math.abs((o.rho - l.rho) - ((o.nx - l.nx) * w + (o.ny - l.ny) * h) / 2) < 2.5);
    if (!same) lines.push(l);
  }

  /** Ajusta a linha aos pontos por mínimos quadrados e mede onde ela tem borda. */
  function refine(p) {
    let nx = cos[p.t], ny = sin[p.t], rho = p.rho;
    for (let it = 0; it < 3; it++) {
      const tol = it === 0 ? 3.5 : 2;
      let sw = 0, mx = 0, my = 0;
      const near = [];
      for (const q of pts) {
        if (Math.abs(q.x * nx + q.y * ny - rho) > tol || q.ux * nx + q.uy * ny < 0.95) continue;
        const wt = Math.min(4, q.m);
        near.push([q, wt]); sw += wt; mx += q.x * wt; my += q.y * wt;
      }
      if (near.length < 8) break;
      mx /= sw; my /= sw;
      let xx = 0, xy = 0, yy = 0;
      for (const [q, wt] of near) { const dx = q.x - mx, dy = q.y - my; xx += wt * dx * dx; xy += wt * dx * dy; yy += wt * dy * dy; }
      const ang = 0.5 * Math.atan2(2 * xy, xx - yy); // direção da linha
      let ax = -Math.sin(ang), ay = Math.cos(ang);
      if (ax * nx + ay * ny < 0) { ax = -ax; ay = -ay; }
      nx = ax; ny = ay; rho = mx * nx + my * ny;
    }
    const hit = new Uint8Array(2 * diag + 1);
    for (const q of pts) {
      if (Math.abs(q.x * nx + q.y * ny - rho) > 2.2 || q.ux * nx + q.uy * ny < 0.9) continue;
      const s = Math.round(-q.x * ny + q.y * nx) + diag;
      for (let d = -2; d <= 2; d++) if (s + d >= 0 && s + d < hit.length) hit[s + d] = 1;
    }
    const cum = new Float32Array(hit.length + 1);
    for (let i = 0; i < hit.length; i++) cum[i + 1] = cum[i] + hit[i];
    return { nx, ny, rho, t0: p.t, rho0: p.rho, cum, border: false };
  }

  // As bordas da própria foto contam (fraco) para folhas cortadas pelo enquadramento.
  const edge = (nx, ny, rho) => ({ nx, ny, rho, border: true });
  lines.push(edge(1, 0, 0), edge(-1, 0, -(w - 1)), edge(0, 1, 0), edge(0, -1, -(h - 1)));

  const N = lines.length;
  const X = new Float32Array(N * N), Y = new Float32Array(N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = lines[i], b = lines[j];
    const det = a.nx * b.ny - b.nx * a.ny;
    if (Math.abs(det) < 0.45) { X[i * N + j] = NaN; continue; }
    X[i * N + j] = (a.rho * b.ny - b.rho * a.ny) / det;
    Y[i * N + j] = (a.nx * b.rho - b.nx * a.rho) / det;
  }
  const support = (l, a, b) => {
    if (l.border) return 0.42;
    let s1 = -a.x * l.ny + a.y * l.nx + diag, s2 = -b.x * l.ny + b.y * l.nx + diag;
    if (s1 > s2) [s1, s2] = [s2, s1];
    s1 = Math.max(0, Math.round(s1)); s2 = Math.min(l.cum.length - 1, Math.round(s2));
    return s2 - s1 < 4 ? 0 : (l.cum[s2] - l.cum[s1]) / (s2 - s1);
  };

  // Uma folha acaba nos cantos; piso, mesa e teclado continuam. Mede quanto a
  // borda se prolonga além de cada canto.
  const overshoot = (l, a, b) => {
    if (l.border) return 0;
    const len = Math.hypot(a.x - b.x, a.y - b.y) * 0.18;
    const ex = (p, q) => {
      const k = len / Math.max(1, Math.hypot(p.x - q.x, p.y - q.y));
      return { x: p.x + (p.x - q.x) * k, y: p.y + (p.y - q.y) * k };
    };
    return (support(l, a, ex(a, b)) + support(l, b, ex(b, a))) / 2;
  };

  /** Fração do trecho a→b com borda de qualquer polaridade. */
  const anyEdge = (a, b) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 3) return 1;
    const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
    const hit = new Uint8Array(Math.ceil(len) + 1);
    for (const p of pts) {
      const s = (p.x - a.x) * dx + (p.y - a.y) * dy;
      if (s < 0 || s > len || Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) > 3) continue;
      if (Math.abs(p.ux * dy - p.uy * dx) < 0.85) continue;
      for (let d = -1; d <= 1; d++) if (s + d >= 0 && s + d <= len) hit[Math.round(s + d)] = 1;
    }
    return hit.reduce((x, y) => x + y, 0) / hit.length;
  };

  // Lados opostos = linhas de normais opostas. O gradiente aponta para o lado
  // claro: se aponta para dentro nos dois, é papel claro sobre fundo escuro.
  const pairs = [];
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
    const a = lines[i], b = lines[j];
    const d = a.nx * b.nx + a.ny * b.ny;
    if (Math.abs(d) < 0.72) continue;
    pairs.push([i, j, d < 0]);
  }
  const horiz = pairs.filter(([i, j]) => Math.abs(lines[i].ny) + Math.abs(lines[j].ny) >= Math.abs(lines[i].nx) + Math.abs(lines[j].nx));
  const vert = pairs.filter((p) => !horiz.includes(p));

  const mx = w * 0.04, my = h * 0.04;
  let best = null;
  for (const [i, j] of horiz) for (const [k, l] of vert) {
    const P = (a, b) => ({ x: X[a * N + b], y: Y[a * N + b] });
    // i/j = topo/base e k/l = esquerda/direita, na ordem que aparecem na foto.
    const mid = (ln) => (ln.rho - ln.nx * w / 2) / ln.ny;
    const midV = (ln) => (ln.rho - ln.ny * h / 2) / ln.nx;
    const [T, B] = mid(lines[i]) < mid(lines[j]) ? [i, j] : [j, i];
    const [L, R] = midV(lines[k]) < midV(lines[l]) ? [k, l] : [l, k];
    const q = [P(T, L), P(T, R), P(B, R), P(B, L)];
    if (q.some((p) => !(p.x > -mx && p.x < w + mx && p.y > -my && p.y < h + my))) continue;
    const area = quadArea(q) / n;
    if (area < 0.1 || !isValidQuad(q, 0)) continue;

    const ls = [lines[T], lines[R], lines[B], lines[L]];
    const borders = ls.reduce((s, x) => s + (x.border ? 1 : 0), 0);
    if (borders > 2) continue;
    const c = { x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 };
    let sum = 0, min = 1, inward = 0, over = 0;
    for (let s = 0; s < 4; s++) {
      const v = support(ls[s], q[s], q[(s + 1) % 4]);
      sum += v; if (v < min) min = v;
      over += overshoot(ls[s], q[s], q[(s + 1) % 4]) / 4;
      if (!ls[s].border && ls[s].nx * c.x + ls[s].ny * c.y - ls[s].rho > 0) inward++;
    }
    const real = 4 - borders;
    if (min < 0.3) continue;
    const quality = 0.55 * (sum / 4) + 0.45 * min;
    const polarity = 0.72 + 0.28 * (Math.max(inward, (real - inward) * 0.8) / real);
    const score = quality * polarity * (1 - 0.45 * over) * (0.55 + 0.45 * Math.sqrt(Math.min(1, area / 0.6)));
    if (!best || score > best.score) best = { q, score, ids: [T, R, B, L] };
  }
  if (!best || best.score < 0.4) return null;

  // Cabeçalho ou rodapé colorido: a faixa encosta na borda da folha e a linha de
  // dentro costuma ganhar. Se houver outra borda completa logo por fora, usa ela.
  const c0 = { x: (best.q[0].x + best.q[2].x) / 2, y: (best.q[0].y + best.q[2].y) / 2 };
  for (let s = 0; s < 4; s++) {
    const cur = lines[best.ids[s]];
    if (cur.border) continue;
    const sgn = cur.nx * c0.x + cur.ny * c0.y > cur.rho ? 1 : -1;
    const reach = Math.hypot(best.q[(s + 3) % 4].x - best.q[s].x, best.q[(s + 3) % 4].y - best.q[s].y) * 0.14;
    let pick = null;
    for (let k = 0; k < N; k++) {
      const l = lines[k];
      if (l.border || k === best.ids[s] || Math.abs(l.nx * cur.nx + l.ny * cur.ny) < 0.985) continue;
      const m = { x: (best.q[s].x + best.q[(s + 1) % 4].x) / 2, y: (best.q[s].y + best.q[(s + 1) % 4].y) / 2 };
      const gap = -(l.rho - l.nx * m.x - l.ny * m.y) * (l.nx * cur.nx + l.ny * cur.ny > 0 ? 1 : -1) * sgn;
      if (gap < 3 || gap > reach) continue;
      const ids = best.ids.slice(); ids[s] = k;
      const [T, R, B, L] = ids;
      const q = [[T, L], [T, R], [B, R], [B, L]].map(([a, b]) => ({ x: X[a * N + b], y: Y[a * N + b] }));
      if (q.some((p) => !(p.x > -mx && p.x < w + mx && p.y > -my && p.y < h + my)) || !isValidQuad(q, 0)) continue;
      const own = support(l, q[s], q[(s + 1) % 4]);
      // Os dois lados vizinhos precisam continuar tendo borda no trecho novo.
      const a = anyEdge(best.q[s], q[s]);
      const b = anyEdge(best.q[(s + 1) % 4], q[(s + 1) % 4]);
      if (own > 0.6 && overshoot(l, q[s], q[(s + 1) % 4]) < 0.4 && a > 0.45 && b > 0.45 && a + b > 1.1 && (!pick || gap > pick.gap)) pick = { gap, ids, q };
    }
    if (pick) { best.ids = pick.ids; best.q = pick.q; }
  }

  const quad = best.q.map((p) => ({
    x: Math.min(1, Math.max(0, (p.x + 0.5) / w)),
    y: Math.min(1, Math.max(0, (p.y + 0.5) / h)),
  }));
  return isValidQuad(quad, 0.05) ? { quad, score: best.score } : null;
}
