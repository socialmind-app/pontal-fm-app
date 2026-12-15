# Pontal FM Linhares — site, app e painel

Site oficial e app (PWA) da **Pontal FM Linhares**, rádio online de Linhares (ES). *Na sua sintonia.*

- **Site e app do ouvinte (endereço principal):** `index.html` + `landing.css` + `landing.js` — apresenta a rádio, mostra os banners (cadastrados no painel), toca ao vivo (com o spot do anunciante antes, quando estiver ligado), mostra a música com capa, a programação de hoje, as últimas notícias, a seção "Tudo da Pontal", o anuncie e ensina a instalar. É ele que se instala no celular: quem abre pelo ícone instalado cai nesta mesma página.
- **Páginas completas do ouvinte:** `ouvinte.html` (endereço `/ouvinte`) + `app.js` + `styles.css` — ofertas e sorteios, eventos, recados, podcasts, galeria, equipe, sobre, contato, anuncie, todas as notícias e "Sua conta". Abertas pelos atalhos de "Tudo da Pontal"; o botão "Início" volta para o site.
- **Entrada da equipe:** `app.html` (endereço `/app`) leva para o painel. Quem ainda tem o ícone do app antigo de ouvinte e abre por ele vai para o site.
- **Tocando agora e capa do disco:** `musica.js` — usado pelo site e pelas páginas do ouvinte.
- **App da equipe (painel):** `painel/` — audiência ao vivo do servidor, indicadores, anunciantes, publicidade, conteúdo do site, notificações, sorteios, campanhas e teste de escuta. Pode ser instalado no celular com o ícone "Pontal Equipe" (`painel/manifest.webmanifest`, ícones em `painel/icones/`).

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

## Servidor e banco de dados (Render + Neon)

Com o servidor ligado, o painel pede e-mail e senha e **tudo o que for mudado vai direto para o site e o app** (sem baixar `conteudo.js`).

- **Código:** `servidor/` (Node). Testes: `cd servidor && npm install && npm run teste` (usa um banco de teste, não o Neon).
- **Render:** criado pelo arquivo `render.yaml` (New → Blueprint → este repositório). Plano grátis; deixe um "despertador" chamando `https://<servidor>/api/saude` a cada 5 minutos para ele não dormir.
- **Neon:** banco Postgres grátis. O endereço (connection string) vai na variável `DATABASE_URL` do Render.
- **Variáveis no Render:** `DATABASE_URL`, `ADMIN_EMAILS` (quem pode entrar, separados por vírgula) e `CODIGO_ACESSO` (o Render cria sozinho; serve para criar a senha no primeiro acesso ou trocar uma senha esquecida).
- **Entrar com o Google (opcional):** crie um "ID do cliente OAuth" (tipo Aplicativo da Web) no Google Cloud, com a origem `https://pontalfmlinhares.com.br`, e coloque o ID no `servidor.js` (ou em `GOOGLE_CLIENT_ID` no Render). Já está ligado com o projeto "Pontal FM" do Google Cloud (conta do suporte). O botão aparece sozinho no painel. Só entra quem está em `ADMIN_EMAILS`; o e-mail e a senha continuam funcionando.
- **Ligar no site:** coloque o endereço do servidor em `config.js` → `api`.
- **Como funciona:** o site e o app abrem na hora com a última versão guardada no aparelho e depois buscam a versão nova no servidor. As fotos escolhidas no painel ficam no banco e são servidas em `/img/...`. O servidor guarda as últimas 60 versões de cada coisa, para desfazer um erro.
