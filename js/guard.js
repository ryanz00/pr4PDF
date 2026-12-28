// SEGURANÇA (clickjacking): outro site poderia abrir o app num iframe invisível e levar
// o usuário a tocar em "Usar câmera" ou "Compartilhar" sem perceber. O certo seria o
// cabeçalho `frame-ancestors`, mas o GitHub Pages não permite cabeçalhos próprios.
export const framed = window.top !== window.self;

if (framed) {
  document.documentElement.classList.add('framed');
  const link = document.createElement('a');
  link.href = location.href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Abrir o pr4PDF em uma aba própria';
  document.querySelector('.boot p').replaceChildren('Por segurança, o pr4PDF não funciona dentro de outros sites. ', link);
}
