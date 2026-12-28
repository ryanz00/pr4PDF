// Monta o PDF com jsPDF e cuida de baixar e compartilhar.
import { FORMATS, JSPDF_URL, QUALITIES } from './config.js';
import { renderJpeg } from './images.js';

let loading = null;

function script(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => (window.jspdf ? resolve(window.jspdf.jsPDF) : reject(new Error('jsPDF inválido')));
    s.onerror = () => { s.remove(); reject(new Error('jsPDF não carregou')); };
    document.head.append(s);
  });
}

/** Baixado só quando for exportar, sempre deste site. */
export function loadJsPdf() {
  loading ??= script(JSPDF_URL);
  loading.catch(() => { loading = null; });
  return loading;
}

/**
 * SEGURANÇA: o nome vira arquivo no aparelho de quem recebe. Remove separadores de
 * pasta (path traversal), caracteres invisíveis ou que invertem o texto (disfarçam a
 * extensão, como "relatorio\u202Efdp.exe") e nomes reservados do Windows (CON, NUL...).
 */
export function safeName(name) {
  const clean = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s]+$/g, '').slice(0, 80).trim() || 'pr4pdf_documento';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean) ? `_${clean}` : clean;
}

/** @returns {Promise<Blob>} */
export async function buildPdf(pages, { format, quality, title }, onProgress, signal) {
  const JsPDF = await loadJsPdf();
  const q = QUALITIES[quality], paper = FORMATS[format];
  let pdf = null;
  for (let i = 0; i < pages.length; i++) {
    signal.throwIfAborted();
    onProgress(i, pages.length);
    const { blob, width, height } = await renderJpeg(pages[i], q.long, q.jpeg);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    signal.throwIfAborted();

    const land = width > height;
    let pw, ph;
    if (paper) [pw, ph] = land ? [paper[1], paper[0]] : paper;
    else { const k = FORMATS.a4[1] / Math.max(width, height); pw = width * k; ph = height * k; }
    const orientation = pw > ph ? 'landscape' : 'portrait';
    if (!pdf) pdf = new JsPDF({ unit: 'pt', format: [pw, ph], orientation, putOnlyUsedFonts: true });
    else pdf.addPage([pw, ph], orientation);

    let k = Math.min(pw / width, ph / height);
    let w = width * k, h = height * k;
    if (Math.abs((width / height) / (pw / ph) - 1) < 0.012) { w = pw; h = ph; } // diferença invisível: preenche
    pdf.addImage(bytes, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h, `p${i}`, 'NONE');
  }
  onProgress(pages.length, pages.length);
  pdf.setProperties({ title, creator: 'pr4PDF' });
  return pdf.output('blob');
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.pdf`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

const asFile = (blob, name) => new File([blob], `${name}.pdf`, { type: 'application/pdf' });

export const canShare = () => {
  try { return !!navigator.canShare?.({ files: [asFile(new Blob(['x']), 'x')] }); } catch { return false; }
};

/** @returns {Promise<'ok'|'cancel'|'blocked'>} 'blocked' = precisa de um novo toque do usuário */
export async function share(blob, name) {
  try { await navigator.share({ files: [asFile(blob, name)], title: name }); return 'ok'; } catch (e) {
    if (e.name === 'AbortError') return 'cancel';
    return 'blocked';
  }
}
