// Estado do documento atual. Toda mudança é salva sozinha no IndexedDB.
import * as db from './db.js';
import { DEFAULT_FILTER } from './config.js';
import { FULL_QUAD } from './processing/geometry.js';
import { cleanDoc, cleanPage } from './validate.js';

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

class Store extends EventTarget {
  doc = { name: '', format: 'a4', quality: 'high', order: [], trash: [], currentId: null };
  pages = new Map();
  #timers = new Map();

  get order() { return this.doc.order; }
  get list() { return this.doc.order.map((id) => this.pages.get(id)); }
  get current() { return this.pages.get(this.doc.currentId) || null; }

  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  async load() {
    const [doc, pages] = await Promise.all([db.getDoc(), db.getPages()]);
    // SEGURANÇA: o que vem do banco também é entrada não confiável (ver validate.js).
    for (const p of (pages || []).map(cleanPage)) if (p) this.pages.set(p.id, p);
    Object.assign(this.doc, cleanDoc(doc));
    // Excluídas cujo "Desfazer" ainda estava na tela quando o app fechou.
    for (const id of this.doc.trash) { this.pages.delete(id); db.deletePage(id).catch(() => {}); }
    this.doc.trash = [];
    // Se o navegador fechou no meio de uma gravação, reconcilia ordem e páginas.
    const known = new Set(this.doc.order);
    this.doc.order = this.doc.order.filter((id) => this.pages.has(id));
    for (const p of [...this.pages.values()].sort((a, b) => a.createdAt - b.createdAt)) if (!known.has(p.id)) this.doc.order.push(p.id);
    if (!this.pages.has(this.doc.currentId)) this.doc.currentId = this.doc.order[0] || null;
    if (!this.doc.name) this.doc.name = await this.suggestName();
  }

  async suggestName() {
    const n = (await db.countPdfs().catch(() => 0)) + 1;
    return `pr4pdf_documento_${String(n).padStart(2, '0')}`;
  }

  // Junta gravações seguidas (arrastar um controle gera dezenas por segundo).
  #save(key, fn, delay = 250) {
    clearTimeout(this.#timers.get(key)?.t);
    const run = () => { this.#timers.delete(key); return fn().catch((e) => this.emit('saveerror', e)); };
    this.#timers.set(key, { t: setTimeout(run, delay), run });
  }
  flush() { for (const { t, run } of [...this.#timers.values()]) { clearTimeout(t); run(); } }
  saveDoc() { this.#save('doc', () => db.putDoc(structuredClone(this.doc))); }
  savePage(id) { this.#save(id, () => (this.pages.has(id) ? db.putPage(this.pages.get(id)) : Promise.resolve())); }

  setDoc(patch) { Object.assign(this.doc, patch); this.saveDoc(); this.emit('doc', patch); }

  select(id) {
    if (!this.pages.has(id)) return;
    this.doc.currentId = id; this.saveDoc(); this.emit('select', id);
  }

  async addPage(photo, { corners, detected, thumb }) {
    const page = {
      id: uid(), createdAt: Date.now(), rotation: 0,
      corners: (corners || FULL_QUAD).map((p) => ({ ...p })),
      review: !detected, filter: DEFAULT_FILTER, brightness: 0, contrast: 0, thumb: thumb || null,
    };
    await db.addPage(page, photo);
    this.pages.set(page.id, page);
    this.doc.order.push(page.id);
    this.saveDoc();
    this.emit('pages');
    return page;
  }

  /** `visual` = mudou a aparência, então a miniatura precisa ser refeita. */
  updatePage(id, patch, { visual = true } = {}) {
    const page = this.pages.get(id);
    if (!page) return;
    Object.assign(page, patch);
    this.savePage(id);
    this.emit('page', { id, patch, visual });
  }

  /** Remove da lista e devolve uma função que desfaz. A foto só sai do banco em `commit`. */
  removePage(id) {
    const index = this.doc.order.indexOf(id);
    const page = this.pages.get(id);
    if (index < 0) return null;
    this.doc.order.splice(index, 1);
    this.pages.delete(id);
    if (this.doc.currentId === id) this.doc.currentId = this.doc.order[Math.min(index, this.doc.order.length - 1)] || null;
    this.doc.trash.push(id);
    this.saveDoc();
    this.emit('pages'); this.emit('select', this.doc.currentId); this.emit('reopen', this.doc.currentId);
    return {
      index,
      undo: () => {
        this.pages.set(id, page);
        this.doc.order.splice(Math.min(index, this.doc.order.length), 0, id);
        this.doc.trash = this.doc.trash.filter((t) => t !== id);
        this.doc.currentId = id;
        this.saveDoc(); this.savePage(id);
        this.emit('pages'); this.emit('select', id); this.emit('reopen', id);
      },
      commit: () => {
        this.doc.trash = this.doc.trash.filter((t) => t !== id);
        this.saveDoc();
        return db.deletePage(id).catch(() => {});
      },
    };
  }

  move(id, to) {
    const from = this.doc.order.indexOf(id);
    to = Math.max(0, Math.min(this.doc.order.length - 1, to));
    if (from < 0 || from === to) return;
    this.doc.order.splice(from, 1);
    this.doc.order.splice(to, 0, id);
    this.saveDoc(); this.emit('pages');
  }

  async reset() {
    for (const { t } of this.#timers.values()) clearTimeout(t);
    this.#timers.clear();
    await db.clearDraft();
    this.pages.clear();
    this.doc.order = []; this.doc.trash = []; this.doc.currentId = null;
    this.doc.name = await this.suggestName();
    this.saveDoc();
    this.emit('doc', {}); this.emit('pages'); this.emit('select', null);
  }
}

export const store = new Store();
