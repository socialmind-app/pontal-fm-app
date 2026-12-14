# Pontal FM Linhares — site, app e painel

Site oficial e app (PWA) da **Pontal FM Linhares**, rádio online de Linhares (ES). *Na sua sintonia.*

- **Site / app do ouvinte:** `index.html` — player ao vivo, programação, notícias, podcasts, ofertas, sorteios, eventos, recados, equipe, contato e anuncie. Pode ser instalado no celular.
- **Painel da direção:** `painel/` — audiência ao vivo do servidor, indicadores, anunciantes, publicidade, conteúdo do site, notificações, sorteios, campanhas e teste de escuta.

## Onde mudar cada coisa

| O quê | Arquivo |
|---|---|
| Link do stream, WhatsApp, redes sociais, programação | `config.js` |
| Banners, ofertas, sorteio, spot em áudio, notícias, eventos, recados, podcasts, equipe, texto "Sobre" | `conteudo.js` (ou pelo painel → botão "Baixar conteudo.js") |
| Logo e ícones | `assets/` |

Itens com `exemplo: true` (ou `demo: true`) aparecem com o selo **EXEMPLO** até serem trocados pelos reais.

## Publicação

Publicado com GitHub Pages a partir da branch `main`. Não precisa de build: são arquivos estáticos.
