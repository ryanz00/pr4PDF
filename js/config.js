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

export const JSPDF = {
  url: 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
  integrity: 'sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3',
  local: './vendor/jspdf.umd.min.js',
};

export function repoUrl() {
  if (REPO_URL) return REPO_URL;
  const user = location.hostname.match(/^([^.]+)\.github\.io$/)?.[1];
  const repo = location.pathname.split('/')[1];
  if (!user) return 'https://github.com/';
  return `https://github.com/${user}/${repo || `${user}.github.io`}`;
}
