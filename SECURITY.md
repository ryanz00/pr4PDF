# Segurança

## Relatar uma falha

Issues são públicas. Se encontrar uma vulnerabilidade, abra uma [issue](https://github.com/ryanz00/pr4PDF/issues) pedindo um contato privado, **sem descrever a falha e sem anexar documentos**.

Só a versão publicada na branch `main` recebe correções.

## Como o pr4PDF protege os documentos

- **Sem servidor.** Não há contas, banco de dados remoto nem envio de arquivos.
- **Sem terceiros.** Todo o código vem do próprio site.
- **CSP restritiva.** Só roda código do próprio site e a página não pode fazer requisições de dados (`connect-src 'none'`).
- **Entrada verificada.** O tipo da imagem é conferido pelo conteúdo, com limites de tamanho e de resolução. SVG é recusado.
- **Dados locais verificados.** O que é lido do navegador é validado antes do uso.
- **Localização removida.** O PDF não leva os metadados da foto, como o GPS.

## O que ele não protege

- **Aparelho compartilhado.** O rascunho e "Meus PDFs" ficam no navegador sem criptografia. Quem usa o mesmo perfil do navegador consegue abri-los.
- **Outros sites no mesmo endereço.** Todas as páginas em `usuario.github.io` compartilham o armazenamento do navegador. Só publique ali páginas em que você confia, ou use um domínio próprio para o pr4PDF.
- **Extensões do navegador** com permissão para ler páginas.
- **Cabeçalhos HTTP.** O GitHub Pages não permite configurar `X-Frame-Options` nem `Permissions-Policy`. O bloqueio de iframe é feito por JavaScript.

## Manutenção

O `jsPDF` fica em `vendor/` e não é atualizado sozinho. De tempos em tempos, confira os [avisos de segurança do jsPDF](https://github.com/parallax/jsPDF/security/advisories).

Versão atual: **4.2.1**, idêntica à publicada no npm. SHA-256 do arquivo:

```
e6551fcdc32f09d6853b2c5126d18d01d9447e0da618a41a11ebeee0f6c20d54
```
