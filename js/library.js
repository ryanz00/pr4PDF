// "Meus PDFs": tudo o que já foi gerado neste navegador.
import * as db from './db.js';
import { $, confirmDialog, formatBytes, icon, plural, toast, wireSheet } from './ui.js';
import { canShare, download, share } from './exporter.js';

const dlg = $('#dlgLibrary'), list = $('#libList');
let items = [], urls = [];
wireSheet(dlg);

async function render() {
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  try { items = await db.listPdfs(); } catch { items = []; toast('Não foi possível abrir a lista.', { error: true }); }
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
    li.innerHTML = `${url ? `<img alt="" src="${url}">` : '<span></span>'}
      <div><strong></strong><small>${plural(it.pages, 'página', 'páginas')} · ${formatBytes(it.blob.size)} · ${date}</small></div>
      <div class="lib-actions">
        <button class="btn yellow" type="button" data-lib="get">Baixar</button>
        ${sharing ? `<button class="btn icon" type="button" data-lib="share">${icon('share')}</button>` : ''}
        <button class="btn icon" type="button" data-lib="del">${icon('trash')}</button>
      </div>`;
    $('strong', li).textContent = `${it.name}.pdf`;
    $('[data-lib="get"]', li).setAttribute('aria-label', `Baixar ${it.name}`);
    $('[data-lib="share"]', li)?.setAttribute('aria-label', `Compartilhar ${it.name}`);
    $('[data-lib="del"]', li).setAttribute('aria-label', `Excluir ${it.name}`);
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
