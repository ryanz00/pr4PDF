// Ponto de entrada: liga a interface ao documento.
import { store } from './store.js';
import * as db from './db.js';
import { IMPORT_LIMITS, QUALITIES, repoUrl } from './config.js';
import { framed } from './guard.js';
import { $, $$, confirmDialog, formatBytes, plural, toast, wireSheet } from './ui.js';
import { detectCorners, forgetSources, normalizePhoto } from './images.js';
import * as editor from './editor.js';
import { refreshThumb, renderGrid } from './pages.js';
import { openCamera } from './camera.js';
import { openLibrary } from './library.js';
import { buildPdf, canShare, download, loadJsPdf, safeName, share } from './exporter.js';

const root = document.documentElement;
const isPhone = () => matchMedia('(max-width: 1179px)').matches;
const calm = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

// ---------- adicionar páginas ----------
let queue = Promise.resolve();

async function addPhoto(blob) {
  const { photo, img } = await normalizePhoto(blob);
  const corners = await detectCorners(img, img.naturalWidth, img.naturalHeight).catch(() => null);
  const page = await store.addPage(photo, { corners, detected: !!corners });
  refreshThumb(page.id, 0);
  return page;
}

function enqueue(blobs) {
  const task = queue.then(async () => {
    const added = [];
    let failed = 0, full = false;
    const note = blobs.length > 1 ? toast('', { time: 0 }) : null;
    for (let i = 0; i < blobs.length; i++) {
      note?.update(`Importando ${i + 1} de ${blobs.length}…`);
      try { added.push(await addPhoto(blobs[i])); } catch (e) {
        console.error(e); failed++;
        if (e?.name === 'QuotaExceededError') { full = true; break; }
      }
    }
    note?.close();
    if (full) toast('Acabou o espaço do navegador. Exclua PDFs antigos em "Meus PDFs" e tente de novo.', { error: true, time: 8000 });
    else if (failed) toast(`${plural(failed, 'arquivo não abriu', 'arquivos não abriram')}. Use fotos em JPG, PNG ou WebP, de até ${IMPORT_LIMITS.bytes / 1e6} MB.`, { error: true, time: 6500 });
    return added;
  });
  queue = task.catch(() => {});
  return task;
}

async function importFiles(files) {
  const images = [...files].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|bmp|gif|avif)$/i.test(f.name));
  if (!images.length) { if (files.length) toast('Só dá para adicionar imagens.', { error: true }); return; }
  // SEGURANÇA: limita o lote para não travar a aba nem encher o armazenamento.
  if (images.length > IMPORT_LIMITS.files) { toast(`Importe até ${IMPORT_LIMITS.files} imagens por vez.`, { error: true }); return; }
  $('#stageBusyText').textContent = 'Abrindo…'; $('#stageBusy').hidden = false;
  const added = await enqueue(images);
  $('#stageBusy').hidden = true;
  if (!added.length) return;
  store.select(added[0].id);
  await editor.showCrop();
  if (added.length > 1) toast(`${added.length} páginas adicionadas. Confira o corte de cada uma.`);
  toEditor();
}

const toEditor = () => { if (isPhone()) $('.editor').scrollIntoView({ behavior: calm(), block: 'start' }); };

function useCamera() {
  let shots = [];
  openCamera({
    onShot: (blob) => { shots.push(enqueue([blob])); },
    onNative: () => $('#fileCamera').click(),
    onClose: async (count) => {
      if (!count) return;
      const pages = (await Promise.all(shots)).flat();
      shots = [];
      if (!pages.length) return;
      store.select(pages[0].id);
      await editor.showCrop();
      toEditor();
    },
  });
}

const pickFiles = () => $('#fileGallery').click();
for (const input of [$('#fileGallery'), $('#fileCamera')]) {
  input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; importFiles(files); });
}

// Arrastar e soltar, e colar da área de transferência
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
window.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; $('#drop').hidden = false; } });
window.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; $('#drop').hidden = true; importFiles(e.dataTransfer.files);
});
window.addEventListener('paste', (e) => { if (e.clipboardData?.files.length) { e.preventDefault(); importFiles(e.clipboardData.files); } });

// ---------- botões ----------
const actions = {
  camera: useCamera,
  gallery: pickFiles,
  rotL: () => editor.rotate(-1),
  rotR: () => editor.rotate(1),
  auto: editor.autoCrop,
  full: editor.fullPhoto,
  crop: editor.showCrop,
  confirm: async () => { await editor.confirmCrop(); $('#toolsResult [data-act="crop"]').focus({ preventScroll: true }); },
  goExport: () => { $('#export').scrollIntoView({ behavior: calm(), block: 'start' }); $('#exTitle').focus({ preventScroll: true }); },
};
document.addEventListener('click', (e) => { actions[e.target.closest('[data-act]')?.dataset.act]?.(); });

$('#btnNew').addEventListener('click', async () => {
  if (store.order.length) {
    const ok = await confirmDialog({
      title: 'Começar um novo scan?',
      text: `${plural(store.order.length, 'página deste rascunho será apagada', 'páginas deste rascunho serão apagadas')}. Os PDFs já gerados continuam em "Meus PDFs".`,
      ok: 'Apagar e começar',
    });
    if (!ok) return;
    try { await store.reset(); forgetSources(); } catch { return toast('Não foi possível limpar o rascunho.', { error: true }); }
  }
  useCamera();
});
$('#btnLibrary').addEventListener('click', openLibrary);
$('#linkRepo').href = repoUrl();

function openPage(id) {
  store.select(id);
  const p = store.current;
  if (p.review) editor.showCrop(); else editor.showResult();
}
$('#grid').addEventListener('addpage', () => (matchMedia('(pointer: coarse)').matches ? useCamera() : pickFiles()));
$('#grid').addEventListener('openpage', (e) => { openPage(e.detail); toEditor(); });
const step = (d) => { const id = store.order[store.order.indexOf(store.doc.currentId) + d]; if (id) openPage(id); };
$('#pgPrev').addEventListener('click', () => step(-1));
$('#pgNext').addEventListener('click', () => step(1));

// ---------- filtros ----------
const tone = { brightness: $('#brightness'), contrast: $('#contrast') };

function syncFilters() {
  const p = store.current;
  if (!p) return;
  $(`#filters input[value="${p.filter}"]`).checked = true;
  for (const [key, el] of Object.entries(tone)) {
    el.value = p[key];
    el.style.setProperty('--v', `${(p[key] + 100) / 2}%`);
    el.nextElementSibling.textContent = p[key] > 0 ? `+${p[key]}` : String(p[key]).replace('-', '−');
  }
  $('#btnResetTone').disabled = !p.brightness && !p.contrast;
}

// Mexer no filtro com os cantos abertos confirma o corte e mostra o resultado.
const seeResult = () => (editor.editorMode() === 'crop' ? editor.confirmCrop() : editor.showResult());

$('#filters').addEventListener('change', (e) => {
  store.updatePage(store.current.id, { filter: e.target.value });
  syncFilters(); seeResult();
});

let frame = 0;
function changeTone(patch) {
  store.updatePage(store.current.id, patch);
  syncFilters();
  if (editor.editorMode() === 'crop') editor.confirmCrop();
  else { cancelAnimationFrame(frame); frame = requestAnimationFrame(editor.applyTone); }
}
for (const [key, el] of Object.entries(tone)) {
  el.addEventListener('input', () => {
    let v = Number(el.value);
    if (Math.abs(v) < 4) v = 0; // encaixa no centro
    changeTone({ [key]: v });
  });
}
$('#btnResetTone').addEventListener('click', () => changeTone({ brightness: 0, contrast: 0 }));
$('#btnApplyAll').addEventListener('click', () => {
  const { filter, brightness, contrast } = store.current;
  const before = store.list.map((p) => [p.id, { filter: p.filter, brightness: p.brightness, contrast: p.contrast }]);
  for (const id of store.order) store.updatePage(id, { filter, brightness, contrast });
  toast('Tratamento aplicado a todas as páginas.', {
    action: 'Desfazer',
    onAction: () => { for (const [id, v] of before) store.updatePage(id, v); syncFilters(); if (store.current) seeResult(); },
  });
});

// ---------- estado → tela ----------
function syncShell() {
  const n = store.order.length, i = store.order.indexOf(store.doc.currentId);
  root.classList.toggle('has-pages', n > 0);
  $('#workCol').hidden = !n;
  $('#barExport').hidden = !n; $('#barCount').textContent = n;
  $('#barExport').setAttribute('aria-label', `Ir para gerar PDF, ${plural(n, 'página', 'páginas')}`);
  $('#btnApplyAll').hidden = n < 2;
  $('#pager').hidden = n < 2;
  $('#pgLabel').textContent = `Pág. ${i + 1} de ${n}`;
  $('#pgPrev').disabled = i <= 0; $('#pgNext').disabled = i >= n - 1;
}
store.addEventListener('pages', () => { renderGrid(); syncShell(); });
store.addEventListener('select', () => {
  renderGrid(); syncShell(); syncFilters();
  if (!store.current) editor.showEmpty();
});
store.addEventListener('page', ({ detail }) => {
  if (detail.visual) refreshThumb(detail.id);
  if ('review' in detail.patch) $(`.card[data-id="${detail.id}"] .badge`)?.toggleAttribute('hidden', !detail.patch.review);
});
let warned = false;
store.addEventListener('saveerror', (e) => {
  console.error(e.detail);
  if (!warned) toast('O rascunho não está sendo salvo. Gere o PDF antes de fechar.', { error: true, time: 9000 });
  warned = true;
});
window.addEventListener('pagehide', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });

// Excluir a página aberta (ou desfazer) abre a que ficou no lugar.
store.addEventListener('reopen', ({ detail: id }) => { if (id) openPage(id); });

// ---------- exportar ----------
const form = $('#exportForm'), nameInput = $('#docName'), xp = $('#dlgExport');
let last = null;    // último PDF gerado e a "assinatura" do conteúdo
let abort = null;

function syncDoc() {
  if (document.activeElement !== nameInput) nameInput.value = store.doc.name;
  form.elements.format.value = store.doc.format;
  form.elements.quality.value = store.doc.quality;
  $('#qualityHint').textContent = QUALITIES[store.doc.quality].hint;
}
store.addEventListener('doc', syncDoc);
form.addEventListener('change', (e) => {
  if (e.target.name === 'format' || e.target.name === 'quality') store.setDoc({ [e.target.name]: e.target.value });
});
nameInput.addEventListener('input', () => store.setDoc({ name: nameInput.value }));
nameInput.addEventListener('blur', async () => {
  const name = nameInput.value.trim() ? safeName(nameInput.value) : await store.suggestName();
  store.setDoc({ name }); nameInput.value = name;
});
nameInput.addEventListener('focus', loadEarly);
function loadEarly() { loadJsPdf().catch(() => {}); }

const signature = () => JSON.stringify([store.doc.format, store.doc.quality, store.list.map((p) => [p.id, p.corners, p.rotation, p.filter, p.brightness, p.contrast])]);

wireSheet(xp, () => !abort);
xp.addEventListener('cancel', (e) => { if (abort) { e.preventDefault(); abort.abort(); } });
$('#xpCancel').addEventListener('click', () => abort?.abort());
$('#xpDownload').addEventListener('click', () => { download(last.blob, last.name); });
$('#xpShare').addEventListener('click', async () => {
  const r = await share(last.blob, last.name);
  if (r === 'ok') xp.close();
  if (r === 'blocked') toast('O compartilhamento não abriu. Baixe o PDF e envie por lá.', { error: true });
});

/** Gera (ou reaproveita) o PDF. Devolve null se o usuário cancelar ou der erro. */
async function makePdf() {
  const sig = signature(), name = safeName(store.doc.name);
  if (last?.sig === sig) {
    if (last.name !== name) { last.name = name; db.putPdf({ ...last.record, name }).catch(() => {}); last.record.name = name; }
    return last;
  }
  abort = new AbortController();
  const { signal } = abort;
  $('#xpProgress').hidden = false; $('#xpReady').hidden = true;
  $('#xpBar').value = 0; $('#xpText').textContent = 'Preparando…';
  xp.showModal(); $('#xpCancel').focus();
  try {
    await queue; // espera fotos que ainda estão entrando
    const pages = store.list.map((p) => ({ ...p }));
    const blob = await buildPdf(pages, { format: store.doc.format, quality: store.doc.quality, title: name }, (i, n) => {
      $('#xpBar').value = i / n;
      $('#xpText').textContent = i < n ? `Página ${i + 1} de ${n}` : 'Finalizando o arquivo…';
    }, signal);
    const record = { id: crypto.randomUUID?.() || String(Date.now()), name, blob, pages: pages.length, thumb: pages[0].thumb, createdAt: Date.now() };
    await db.putPdf(record).catch(() => toast('PDF gerado, mas não coube em "Meus PDFs". Baixe antes de sair.', { error: true, time: 7000 }));
    last = { sig, blob, name, record, count: pages.length };
    return last;
  } catch (e) {
    if (e.name !== 'AbortError') { console.error(e); toast('Não foi possível gerar o PDF. Tente a qualidade Equilibrada.', { error: true, time: 7000 }); }
    xp.close();
    return null;
  } finally { abort = null; }
}

function showReady(note) {
  $('#xpProgress').hidden = true; $('#xpReady').hidden = false;
  $('#xpName').textContent = `${last.name}.pdf`;
  $('#xpMeta').textContent = `${plural(last.count, 'página', 'páginas')} · ${formatBytes(last.blob.size)}`;
  $('#xpNote').textContent = note;
  $('#xpShare').hidden = !canShare();
  if (!xp.open) xp.showModal();
  $('#xpReadyTitle').focus();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (abort || !store.order.length) return;
  if (!await makePdf()) return;
  download(last.blob, last.name);
  showReady('O download começou. Uma cópia ficou em "Meus PDFs".');
});
$('#btnShare').addEventListener('click', async () => {
  if (abort || !store.order.length) return;
  if (!await makePdf()) return;
  if (!canShare()) return showReady('Este navegador não compartilha arquivos. Baixe o PDF e envie pelo aplicativo que preferir.');
  // O navegador só abre o menu logo após um toque. Se a geração demorou, pede outro.
  const r = await share(last.blob, last.name);
  if (r === 'ok') { if (xp.open) xp.close(); return; }
  showReady(r === 'blocked' ? 'Tudo certo. Toque em Compartilhar para escolher o aplicativo.' : 'O PDF continua aqui se quiser enviar ou baixar.');
});

// ---------- PWA ----------
let installEvent = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; $('#btnInstall').hidden = false; });
$('#btnInstall').addEventListener('click', async () => { await installEvent?.prompt(); $('#btnInstall').hidden = true; });
if ('serviceWorker' in navigator && !framed) navigator.serviceWorker.register('./sw.js').catch(console.warn);

// ---------- início ----------
async function init() {
  if (framed) return; // dentro de um site de terceiros o app não inicia
  let restored = false;
  try { await store.load(); restored = store.order.length > 0; } catch (e) {
    console.error(e);
    toast('Este navegador não deixa salvar o rascunho (modo privado?). Gere o PDF antes de fechar.', { error: true, time: 9000 });
    store.doc.name ||= 'pr4pdf_documento_01';
  }
  root.classList.add('ready');
  syncDoc(); renderGrid(); syncShell();
  if (restored) {
    syncFilters(); openPage(store.doc.currentId);
    for (const p of store.list) if (!p.thumb) refreshThumb(p.id, 0);
    toast(`Rascunho recuperado: ${plural(store.order.length, 'página', 'páginas')}.`);
  } else editor.showEmpty();
  navigator.storage?.persist?.().catch(() => {}); // pede para o navegador não apagar o rascunho
}
init();
