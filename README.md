<p align="center">
  <a href="https://ryanz00.github.io/pr4PDF/"><img src="./assets/readme/banner.svg" alt="pr4PDF: do papel ao PDF" width="100%"></a>
</p>

<h3 align="center">Digitalize documentos e gere PDFs direto no navegador</h3>

<p align="center">Sem cadastro, sem marca d'água e sem enviar seus arquivos para ninguém.</p>

<p align="center">
  <a href="https://ryanz00.github.io/pr4PDF/"><img src="https://img.shields.io/badge/Abrir_o_pr4PDF-ff5c5c?style=for-the-badge" alt="Abrir o pr4PDF"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/100%25_local-0a0a0a?style=flat-square" alt="100% local">
  <img src="https://img.shields.io/badge/PWA-funciona_offline-2fa5ff?style=flat-square" alt="PWA, funciona offline">
  <img src="https://img.shields.io/badge/JavaScript-puro-ffc531?style=flat-square" alt="JavaScript puro">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-GPL--3.0-4ccb72?style=flat-square" alt="Licença GPL-3.0"></a>
</p>

---

## Seus arquivos permanecem no seu computador

> [!IMPORTANT]
> **Esta é a principal política do pr4PDF.** As fotos, os documentos e os PDFs ficam no computador ou celular de quem usa. O app não tem servidor que receba arquivos, e nenhum documento é enviado, copiado ou analisado fora do aparelho.

Como isso é garantido:

- **Processamento local.** Recorte, filtros e criação do PDF rodam no próprio navegador.
- **Armazenamento local.** O rascunho e a lista "Meus PDFs" ficam no navegador do usuário (IndexedDB).
- **Envio bloqueado.** A política de segurança da página (CSP) proíbe requisições de dados para qualquer endereço.
- **Sem rastreamento.** Não há contas, anúncios nem ferramentas de análise.

O app não carrega nada de terceiros: código, fonte e a biblioteca que monta o PDF vêm deste próprio site. Um arquivo só sai do aparelho quando o próprio usuário decide baixar e enviar ou tocar em **Compartilhar**.

> [!NOTE]
> Limpar os dados do site no navegador apaga o rascunho e a lista "Meus PDFs". Baixe os PDFs importantes.

## O que ele faz

| | |
|---|---|
| **Câmera** | Captura várias páginas em sequência e contorna a folha ao vivo |
| **Importação** | Várias imagens de uma vez, por seleção, arrastando ou colando |
| **Auto-recorte** | Encontra a folha na foto e corrige a perspectiva |
| **Ajuste manual** | Quatro cantos arrastáveis, com lupa de precisão |
| **Filtros** | Original, Magic Color, escala de cinza e P&B / Xerox, com brilho e contraste |
| **Páginas** | Reordenar, girar, editar de novo e excluir com opção de desfazer |
| **PDF** | A4, Carta ou no tamanho da imagem, em três qualidades |
| **Rascunho** | Salvo sozinho: dá para fechar e continuar depois |

## Como usar

1. Abra **[ryanz00.github.io/pr4PDF](https://ryanz00.github.io/pr4PDF/)**.
2. Toque em **Câmera** ou **Galeria** e adicione as páginas.
3. Confira os cantos, toque em **Confirmar** e escolha o filtro.
4. Dê um nome ao arquivo e toque em **Gerar PDF**.

### Instalar como aplicativo

- **Android (Chrome):** menu ⋮ → **Instalar aplicativo** ou **Adicionar à tela inicial**
- **iPhone (Safari):** Compartilhar → **Adicionar à Tela de Início**
- **Computador (Chrome ou Edge):** ícone de instalar na barra de endereço

Depois da primeira visita, o app abre e gera PDFs mesmo sem internet.

## Como funciona

```mermaid
flowchart LR
    A[Foto] --> B[Detecta a folha]
    B --> C[Corrige a perspectiva]
    C --> D[Remove sombras e aplica o filtro]
    D --> E[Monta o PDF]
```

Tudo acontece no navegador. As etapas pesadas de imagem rodam em um Web Worker, para a tela não travar.

- **Detecção da folha:** bordas, transformada de Hough e escolha do melhor quadrilátero, sem OpenCV
- **Perspectiva:** homografia com estimativa da proporção real do papel
- **Magic Color:** mapa da iluminação do papel, que separa sombra de impressão
- **Tecnologias:** HTML, CSS, JavaScript (ES Modules), Canvas, IndexedDB, Service Worker e jsPDF

## Rodar no seu computador

Não há etapa de build. Baixe o projeto e abra com um servidor local:

```bash
git clone https://github.com/ryanz00/pr4PDF.git
cd pr4PDF
python -m http.server 8080
```

Depois acesse `http://localhost:8080`. No VS Code, a extensão **Live Server** faz o mesmo.

Abrir o `index.html` com dois cliques não funciona, porque o navegador bloqueia módulos JavaScript fora de um servidor. A câmera exige HTTPS ou `localhost`.

<details>
<summary><strong>Publicar a sua própria cópia no GitHub Pages</strong></summary>

<br>

1. Faça um **fork** deste repositório.
2. Abra **Settings → Pages**.
3. Em **Build and deployment**, escolha **Deploy from a branch**, a branch `main` e a pasta `/ (root)`.
4. Salve e aguarde um ou dois minutos. O endereço será `https://SEU_USUARIO.github.io/pr4PDF/`.

O botão **GitHub** do app encontra o endereço do repositório sozinho. Com domínio próprio, preencha `REPO_URL` em `js/config.js`. Troque também os endereços das tags `og:` no `index.html`.

**Ao atualizar:** a versão nova aparece na segunda vez que o app é aberto, porque a primeira ainda usa a cópia offline. Se criar um arquivo novo, inclua o caminho na lista `SHELL` do `sw.js`.

</details>

<details>
<summary><strong>Estrutura do projeto</strong></summary>

<br>

```
pr4PDF/
├── index.html          página, ícones e diálogos
├── styles.css          visual e responsividade
├── manifest.json       instalação como aplicativo
├── sw.js               funcionamento offline
├── js/
│   ├── app.js          liga a interface ao documento
│   ├── config.js       qualidades, formatos e links
│   ├── store.js        documento atual e salvamento automático
│   ├── db.js           IndexedDB
│   ├── images.js       fotos, miniaturas e conversa com o worker
│   ├── editor.js       quatro cantos, lupa e prévia
│   ├── camera.js       câmera com contorno ao vivo
│   ├── pages.js        miniaturas e reordenação
│   ├── exporter.js     PDF, download e compartilhamento
│   ├── library.js      Meus PDFs
│   ├── ui.js           avisos e confirmação
│   ├── guard.js        impede o uso dentro de outros sites
│   ├── validate.js     confere os dados lidos do navegador
│   └── processing/     detecção, perspectiva e filtros (Web Worker)
├── vendor/             jsPDF, servido pelo próprio site
└── assets/             fonte, ícones e banner
```

</details>

## Limites conhecidos

- A nitidez do PDF depende da foto. "Alta (300 dpi)" é o teto e não aumenta uma imagem pequena.
- No iPhone, a câmera do app captura o quadro do vídeo. Para a melhor qualidade, fotografe com o app Câmera e importe pela **Galeria**.
- Fotos HEIC podem não abrir fora do iPhone. Nesse caso, converta para JPG.
- O PDF contém imagens, sem reconhecimento de texto (OCR).

## Encontrou um problema?

Abra uma [issue](https://github.com/ryanz00/pr4PDF/issues) dizendo o aparelho, o navegador e o que aconteceu. Issues são públicas: **não anexe documentos pessoais**. Para falhas de segurança, siga o [SECURITY.md](./SECURITY.md).

## Autor e licença

Criado por **[Ryan de Souza](https://github.com/ryanz00)**.

Distribuído sob a licença [GPL-3.0](./LICENSE): você pode usar, estudar e modificar, desde que as versões distribuídas mantenham o código aberto e os créditos.

Inclui [jsPDF](https://github.com/parallax/jsPDF) (MIT) e a fonte Roboto Condensed ([SIL OFL 1.1](./assets/fonts/OFL.txt)).
