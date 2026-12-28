// SEGURANÇA: valida o que é lido do IndexedDB antes de usar.
// O banco é dividido com qualquer página publicada em usuario.github.io e pode ser
// alterado por extensões ou ficar corrompido. Sem esta checagem, um único valor
// inválido derrubava o app em toda abertura.
import { DEFAULT_FILTER, FORMATS, QUALITIES } from './config.js';
import { FULL_QUAD, isValidQuad } from './processing/geometry.js';

const FILTERS = ['original', 'magic', 'gray', 'bw'];
const okId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
const number = (v, min, max, fallback = 0) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
// Só aceita chaves próprias: "constructor" e afins existem em todo objeto.
const oneOf = (table, key, fallback) => (typeof key === 'string' && Object.hasOwn(table, key) ? key : fallback);
const ids = (list) => (Array.isArray(list) ? [...new Set(list.filter(okId))] : []);

function corners(value) {
  const ok = Array.isArray(value) && value.length === 4
    && value.every((p) => p && [p.x, p.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) && isValidQuad(value);
  return (ok ? value : FULL_QUAD).map(({ x, y }) => ({ x, y }));
}

/** Página com só os campos conhecidos, ou null se nem o identificador serve. */
export function cleanPage(p) {
  if (!p || !okId(p.id)) return null;
  return {
    id: p.id,
    createdAt: number(p.createdAt, 0, Number.MAX_SAFE_INTEGER),
    rotation: [0, 90, 180, 270].includes(p.rotation) ? p.rotation : 0,
    corners: corners(p.corners),
    review: p.review === true,
    filter: FILTERS.includes(p.filter) ? p.filter : DEFAULT_FILTER,
    brightness: Math.round(number(p.brightness, -100, 100)),
    contrast: Math.round(number(p.contrast, -100, 100)),
    thumb: p.thumb instanceof Blob ? p.thumb : null,
  };
}

export function cleanDoc(d) {
  return {
    name: typeof d?.name === 'string' ? d.name.slice(0, 80) : '',
    format: oneOf(FORMATS, d?.format, 'a4'),
    quality: oneOf(QUALITIES, d?.quality, 'high'),
    order: ids(d?.order),
    trash: ids(d?.trash),
    currentId: okId(d?.currentId) ? d.currentId : null,
  };
}

/** PDF guardado em "Meus PDFs", ou null se estiver corrompido. */
export function cleanPdf(p) {
  if (!p || !okId(p.id) || !(p.blob instanceof Blob)) return null;
  return {
    id: p.id, blob: p.blob,
    name: typeof p.name === 'string' ? p.name : '',
    pages: Math.round(number(p.pages, 1, 9999, 1)),
    createdAt: number(p.createdAt, 0, 8.64e15),
    thumb: p.thumb instanceof Blob ? p.thumb : null,
  };
}
