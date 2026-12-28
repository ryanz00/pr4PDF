# pr4PDF

Digitalizador de documentos que roda inteiro no navegador. Fotografa ou importa folhas, endireita, limpa a imagem e gera um PDF sem marca d'água. Nenhuma foto sai do aparelho.

## Publicar no GitHub Pages

1. Crie um repositório no GitHub, por exemplo `pr4PDF`. Em conta gratuita ele precisa ser **público** para usar o Pages.
2. Envie **todo o conteúdo desta pasta** para a raiz do repositório. O `index.html` fica na raiz, não dentro de outra pasta.
   - Pelo site: **Add file → Upload files**, arraste os arquivos e pastas e clique em **Commit changes**.
   - Pelo terminal, dentro da pasta:
     ```bash
     git init -b main
     git add .
     git commit -m "pr4PDF"
     git remote add origin https://github.com/SEU_USUARIO/pr4PDF.git
     git push -u origin main
     ```
3. No repositório, abra **Settings → Pages**.
4. Em **Build and deployment**, escolha **Deploy from a branch**, a branch `main` e a pasta `/ (root)`. Clique em **Save**.
5. Aguarde um ou dois minutos e acesse `https://SEU_USUARIO.github.io/pr4PDF/`.

O botão **GitHub** do topo descobre o endereço do repositório sozinho. Se usar domínio próprio, preencha `REPO_URL` em `js/config.js`.

## Instalar no celular

- **Android (Chrome):** menu ⋮ → **Instalar aplicativo** ou **Adicionar à tela inicial**.
- **iPhone (Safari):** botão Compartilhar → **Adicionar à Tela de Início**.

Depois da primeira visita, o app abre e gera PDF mesmo sem internet.

## Testar no computador

Abrir o `index.html` com dois cliques **não funciona**: o navegador bloqueia módulos JavaScript em `file://`. Use um servidor local:

- **VS Code:** extensão *Live Server* → **Go Live**.
- **Python:** `python -m http.server 8080` dentro da pasta, depois abra `http://localhost:8080`.

A câmera só funciona em HTTPS ou em `localhost`. Para testar a câmera do celular, publique no GitHub Pages.

## Atualizar o app

Envie os arquivos alterados para o repositório. A versão nova aparece na **segunda** vez que o app é aberto, porque a primeira ainda usa a cópia offline. Se criar um arquivo novo, acrescente o caminho na lista `SHELL` do `sw.js`.

## Estrutura

```
pr4PDF/
├── index.html              página, ícones e diálogos
├── styles.css              visual e responsividade
├── manifest.json           instalação como aplicativo
├── sw.js                   funcionamento offline
├── .nojekyll               publica os arquivos sem processamento
├── js/
│   ├── app.js              liga a interface ao documento
│   ├── config.js           qualidades, formatos, links
│   ├── store.js            documento atual e salvamento automático
│   ├── db.js               IndexedDB
│   ├── images.js           fotos, miniaturas e conversa com o worker
│   ├── editor.js           4 cantos, lupa e prévia
│   ├── camera.js           câmera com contorno ao vivo
│   ├── pages.js            miniaturas e reordenação
│   ├── exporter.js         PDF, download e compartilhamento
│   ├── library.js          Meus PDFs
│   ├── ui.js               avisos e confirmação
│   └── processing/         roda em Web Worker
│       ├── worker.js
│       ├── tasks.js
│       ├── geometry.js     homografia e proporção real da folha
│       ├── detect.js       auto-recorte
│       └── filters.js      Magic Color, cinza e P&B
├── vendor/                 cópia local do jsPDF, usada se a CDN falhar
└── assets/                 fonte e ícones
```

## Privacidade

As fotos, o rascunho e os PDFs ficam no IndexedDB do navegador. A regra de segurança (CSP) no `index.html` impede que o código da página envie dados a outros servidores. O único acesso externo é baixar o jsPDF da CDN, com verificação de integridade.

Limpar os dados do site apaga o rascunho e a lista "Meus PDFs". Guarde fora do navegador o que for importante.

## Limites

- A nitidez do PDF depende da foto. "Alta (300 dpi)" é o teto, não aumenta uma foto pequena.
- No iPhone, a câmera dentro do app captura o quadro do vídeo. Para resolução máxima, fotografe com o app Câmera e use **Galeria**.
- Fotos HEIC abrem no iPhone. Em outros aparelhos, converta para JPG antes.
- O PDF contém imagens, sem reconhecimento de texto (OCR).

## Créditos

[jsPDF](https://github.com/parallax/jsPDF) (MIT) · Roboto Condensed (SIL OFL 1.1, em `assets/fonts/OFL.txt`)
