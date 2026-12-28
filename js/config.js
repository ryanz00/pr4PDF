// Ajustes do pr4PDF num lugar só.

/** Link do botão GitHub. Vazio = descobre sozinho quando publicado em usuario.github.io/repo. */
export const REPO_URL = '';

export const DEFAULT_FILTER = 'magic';

/** Lado maior (px) e compressão JPEG de cada qualidade. 3508 px = A4 a 300 dpi. */
export const QUALITIES = {
  high: { long: 3508, jpeg: 0.9, hint: 'Até 300 dpi, conforme a resolução da foto. Melhor para imprimir.' },
  balanced: { long: 2339, jpeg: 0.8, hint: 'Cerca de 200 dpi. Boa leitura na tela e no papel.' },
  compact: { long: 1560, jpeg: 0.6, hint: 'Cerca de 130 dpi. Arquivo pequeno para WhatsApp e e-mail.' },
};

/** Tamanhos em pontos (1/72 pol). `null` = página do tamanho da imagem. */
export const FORMATS = { a4: [595.28, 841.89], letter: [612, 792], fit: null };

/** Limite de cada foto guardada: cabe no canvas do iPhone e sobra para 300 dpi. */
export const MAX_SOURCE = { long: 4096, area: 12.6e6 };

// SEGURANÇA: jsPDF 4.2.1 servido deste próprio site, sem CDN. Nenhum terceiro
// recebe o IP de quem usa nem pode trocar o código. Ao atualizar, confira avisos
// em https://github.com/parallax/jsPDF/security/advisories
export const JSPDF_URL = './vendor/jspdf.umd.min.js';

/** SEGURANÇA: tetos de importação, para um arquivo hostil não esgotar a memória. */
export const IMPORT_LIMITS = { files: 100, bytes: 80e6, pixels: 210e6 };

export function repoUrl() {
  if (REPO_URL) return REPO_URL;
  const user = location.hostname.match(/^([^.]+)\.github\.io$/)?.[1];
  const repo = location.pathname.split('/')[1];
  if (!user) return 'https://github.com/';
  return `https://github.com/${user}/${repo || `${user}.github.io`}`;
}
