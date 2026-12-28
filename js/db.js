// IndexedDB: rascunho atual (metadados e fotos separados) e PDFs gerados.

let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('pr4pdf', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('meta');                       // documento atual
      db.createObjectStore('pages', { keyPath: 'id' });   // cantos, filtro, miniatura
      db.createObjectStore('photos');                     // foto original de cada página
      db.createObjectStore('pdfs', { keyPath: 'id' });    // biblioteca
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Banco bloqueado por outra aba'));
  });
  return opening;
}

/** Abre uma transação, executa `fn(stores...)` e espera ela terminar de gravar. */
async function tx(names, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(names, mode);
    const req = fn(...names.map((n) => t.objectStore(n)));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = t.onabort = () => reject(t.error || new Error('Falha ao gravar'));
  });
}

export const getDoc = () => tx(['meta'], 'readonly', (m) => m.get('doc'));
export const putDoc = (doc) => tx(['meta'], 'readwrite', (m) => { m.put(doc, 'doc'); });
export const getPages = () => tx(['pages'], 'readonly', (p) => p.getAll());
export const putPage = (page) => tx(['pages'], 'readwrite', (p) => { p.put(page); });
export const getPhoto = (id) => tx(['photos'], 'readonly', (p) => p.get(id));

export const addPage = (page, photo) => tx(['pages', 'photos'], 'readwrite', (p, f) => {
  p.put(page); f.put(photo, page.id);
});
export const deletePage = (id) => tx(['pages', 'photos'], 'readwrite', (p, f) => {
  p.delete(id); f.delete(id);
});
export const clearDraft = () => tx(['meta', 'pages', 'photos'], 'readwrite', (m, p, f) => {
  m.clear(); p.clear(); f.clear();
});

export const listPdfs = async () => (await tx(['pdfs'], 'readonly', (p) => p.getAll())).sort((a, b) => b.createdAt - a.createdAt);
export const putPdf = (pdf) => tx(['pdfs'], 'readwrite', (p) => { p.put(pdf); });
export const deletePdf = (id) => tx(['pdfs'], 'readwrite', (p) => { p.delete(id); });
export const countPdfs = () => tx(['pdfs'], 'readonly', (p) => p.count());
