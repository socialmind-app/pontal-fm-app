# Pontal FM Linhares — site, app e painel

Site oficial e app (PWA) da **Pontal FM Linhares**, rádio online de Linhares (ES). *Na sua sintonia.*

- **Site (página de entrada):** `index.html` + `landing.css` + `landing.js` — apresenta a rádio, mostra os mesmos banners do app (cadastrados no painel), toca ao vivo, mostra a música com capa, a programação de hoje, as últimas notícias, o anuncie e ensina a instalar o app. Os botões "Abrir o app" levam para `app.html`.
- **App do ouvinte:** `app.html` (endereço `/app`) — player ao vivo, programação, notícias, podcasts, ofertas, sorteios, eventos, recados, equipe, contato e anuncie. Pode ser instalado no celular; quem abre pelo ícone instalado vai direto para ele.
- **Tocando agora e capa do disco:** `musica.js` — usado pelo site e pelo app.
- **Painel da direção:** `painel/` — audiência ao vivo do servidor, indicadores, anunciantes, publicidade, conteúdo do site, notificações, sorteios, campanhas e teste de escuta.

## Onde mudar cada coisa

| O quê | Arquivo |
|---|---|
| Link do stream, WhatsApp, redes sociais, programação | `config.js` |
| Banners, ofertas, sorteio, spot em áudio, notícias, eventos, recados, podcasts, equipe, texto "Sobre" | `conteudo.js` (ou pelo painel → botão "Baixar conteudo.js") |
| Logo e ícones | `assets/` |

Imagens de banners, ofertas e notícias: no painel, botão **Escolher imagem** (ou toque na miniatura de um item para trocar). A foto é reduzida no próprio navegador e vai junto no `conteudo.js`.

## Robô (notícias automáticas + audiência)

`robo/robo.mjs` roda sozinho no GitHub a cada 30 minutos (`.github/workflows/site.yml`):

- lê as manchetes de A Gazeta, Folha Vitória, Tribuna Online, ES Hoje e Agência Brasil e grava `dados/noticias.json` (título, resumo curto, fonte e link para a matéria original). Notícias que citam Linhares e região ganham o selo "Região"; notícias policiais pesadas ficam de fora (lista `EVITAR`);
- anota quantos ouvintes estão conectados e guarda o histórico na branch `dados`, que alimenta os gráficos do painel.

Para mudar as fontes, edite a lista `FONTES` no começo do arquivo. Se o robô parar (o GitHub pausa tarefas automáticas de repositórios sem atividade por 60 dias), reative em **Actions → Publicar site e atualizar notícias → Enable workflow**.

## Publicação

Publicado com GitHub Pages pelo próprio robô (GitHub Actions), a cada mudança na branch `main` e a cada 30 minutos. Não precisa de build: são arquivos estáticos.
