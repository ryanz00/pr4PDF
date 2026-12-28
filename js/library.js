// "Meus PDFs": tudo o que já foi gerado neste navegador.
import * as db from './db.js';
import { $, confirmDialog, formatBytes, icon, plural, toast, wireSheet } from './ui.js';
import { canShare, download, safeName, share } from './exporter.js';
import { cleanPdf } from './validate.js';

const dlg = $('#dlgLibrary'), list = $('#libList');
let items = [], urls = [];
wireSheet(dlg);

async function render() {
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  try { items = (await db.listPdfs()).map(cleanPdf).filter(Boolean).map((it) => ({ ...it, name: safeName(it.name) })); } catch { items = []; toast('Não foi possível abrir a lista.', { error: true }); }
  if (!items.length) {
    list.innerHTML = '<li class="none">Nenhum PDF ainda. Os que você gerar aparecem aqui.</li>';
    return;
  }
  const sharing = canShare();
  list.replaceChildren(...items.map((it) => {
    const li = document.createElement('li');
    li.dataset.id = it.id;
    const url = it.thumb ? URL.createObjectURL(it.thumb) : '';
    if (url) urls.push(url);
    const date = new Date(it.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    // SEGURANÇA (XSS): textos entram por textContent, nunca montados como HTML.
    const thumb = document.createElement(url ? 'img' : 'span');
    if (url) { thumb.alt = ''; thumb.src = url; }
    const info = document.createElement('div'), title = document.createElement('strong'), meta = document.createElement('small');
    title.textContent = `${it.name}.pdf`;
    meta.textContent = `${plural(it.pages, 'página', 'páginas')} · ${formatBytes(it.blob.size)} · ${date}`;
    info.append(title, meta);
    const actions = document.createElement('div');
    actions.className = 'lib-actions';
    const add = (act, label, cls) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = `btn ${cls}`; b.dataset.lib = act;
      b.setAttribute('aria-label', `${label} ${it.name}`);
      if (act === 'get') b.textContent = label; else b.innerHTML = icon(act === 'del' ? 'trash' : 'share'); // ícone fixo do código
      actions.append(b);
    };
    add('get', 'Baixar', 'yellow');
    if (sharing) add('share', 'Compartilhar', 'icon');
    add('del', 'Excluir', 'icon');
    li.append(thumb, info, actions);
    return li;
  }));
}

list.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-lib]');
  if (!b) return;
  const it = items.find((x) => x.id === b.closest('li').dataset.id);
  if (b.dataset.lib === 'get') download(it.blob, it.name);
  if (b.dataset.lib === 'share' && await share(it.blob, it.name) === 'blocked') toast('O compartilhamento não abriu. Baixe o PDF e envie por lá.', { error: true });
  if (b.dataset.lib === 'del') {
    const ok = await confirmDialog({ title: 'Excluir este PDF?', text: `"${it.name}.pdf" sai da lista e não dá para recuperar. Cópias já baixadas continuam no aparelho.`, ok: 'Excluir' });
    if (!ok) return;
    await db.deletePdf(it.id).catch(() => toast('Não foi possível excluir.', { error: true }));
    await render();
    $('[data-close]', dlg).focus();
  }
});

export async function openLibrary() { await render(); dlg.showModal(); dlg.scrollTop = 0; }
