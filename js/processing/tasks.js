// Tarefas pesadas. Rodam no Web Worker; sem suporte a worker, rodam na própria página.
import { warp } from './geometry.js';
import { applyFilter, applyLut, buildLut, lutIsNeutral } from './filters.js';
import { detectDocument } from './detect.js';

export function runTask(type, a) {
  if (type === 'detect') {
    return { result: detectDocument(new Uint8ClampedArray(a.buffer), a.width, a.height), transfer: [] };
  }
  if (type === 'render') {
    const px = warp(new Uint8ClampedArray(a.buffer), a.width, a.height, a.quad, a.outW, a.outH);
    applyFilter(px, a.outW, a.outH, a.filter);
    if (a.lut && !lutIsNeutral(a.filter, a.lut.brightness, a.lut.contrast)) {
      applyLut(px, px, buildLut(a.filter, a.lut.brightness, a.lut.contrast));
    }
    return { result: { buffer: px.buffer, width: a.outW, height: a.outH }, transfer: [px.buffer] };
  }
  throw new Error(`Tarefa desconhecida: ${type}`);
}
