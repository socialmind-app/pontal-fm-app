// =====================================================================
//  Pontal FM — páginas de compartilhar de cada notícia da Pontal
//  Para cada notícia escrita pela rádio (no painel), cria n/<id>.html
//  com título, resumo e foto da reportagem nas "etiquetas de prévia"
//  (Open Graph). O WhatsApp, o Instagram e o Facebook leem essas
//  etiquetas e mostram a reportagem no link, e não a capa da rádio.
//  O link abre a matéria inteira no site (o app é para quem já instalou).
//  Roda junto com o robô (a cada 30 minutos e a cada publicação).
// =====================================================================
import { writeFile, mkdir } from "node:fs/promises";

const SITE = "https://pontalfmlinhares.com.br";
const API = "https://pontal-fm-servidor.onrender.com";
const LOGO = SITE + "/assets/logo-800.jpg";

const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const idOk = (id) => /^[a-z0-9_-]{1,60}$/i.test(String(id || ""));

async function buscar(url, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { signal: c.signal }); } finally { clearTimeout(t); }
}

// o servidor grátis "dorme": tenta algumas vezes, com tempo para acordar
async function lerConteudo() {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await buscar(API + "/api/conteudo", 70000);
      if (r.ok) { const j = await r.json(); if (j && j.conteudo) return j.conteudo; }
    } catch (e) { /* tenta de novo */ }
  }
  return null;
}

// guarda a foto junto da página (abre rápido e não depende do servidor estar acordado)
async function guardarFoto(n) {
  const v = String(n.imagem || "");
  try {
    if (/^data:image\/(jpeg|png|webp);base64,/.test(v)) {
      const ext = v.slice(11, v.indexOf(";")).replace("jpeg", "jpg");
      await writeFile(`n/${n.id}.${ext}`, Buffer.from(v.split(",")[1], "base64"));
      return `${SITE}/n/${n.id}.${ext}`;
    }
    if (/^https?:\/\//.test(v)) {
      const r = await buscar(v, 30000);
      const tipo = r.headers.get("content-type") || "";
      if (r.ok && /^image\/(jpeg|png|webp)/.test(tipo)) {
        const ext = tipo.includes("png") ? "png" : tipo.includes("webp") ? "webp" : "jpg";
        await writeFile(`n/${n.id}.${ext}`, Buffer.from(await r.arrayBuffer()));
        return `${SITE}/n/${n.id}.${ext}`;
      }
      return v;
    }
    if (v) return SITE + "/" + v.replace(/^\/+/, "");
  } catch (e) { /* sem foto: usa a logo */ }
  return LOGO;
}

const separar = (s) => String(s || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
// @perfil vira link do Instagram e https://... vira link (o texto já vem escapado)
const linkar = (s) => s
  .replace(/(^|[\s(])@([a-z0-9_.]{2,30}[a-z0-9_])/gi, (m, a, u) => `${a}<a href="https://www.instagram.com/${u}/" target="_blank" rel="noopener">@${u}</a>`)
  .replace(/(^|[\s(])(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/gi, (m, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const P = (p) => `<p>${linkar(esc(p)).replace(/\n/g, "<br>")}</p>`;
const ZAP_RADIO = "5527996956874";
const diaISO = (d) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(d || "")); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
// "selo" de notícia (NewsArticle): ajuda o Google a mostrar a matéria como notícia
function seloNoticia(n, titulo, resumo, foto, url) {
  const dia = diaISO(n.data);
  const j = { "@context": "https://schema.org", "@type": "NewsArticle", headline: String(titulo).slice(0, 110), description: resumo,
    image: [foto], mainEntityOfPage: url, inLanguage: "pt-BR", articleSection: n.categoria || undefined,
    datePublished: dia ? dia + "T08:00:00-03:00" : undefined,
    author: { "@type": "Organization", name: "Pontal FM Linhares", url: SITE + "/" },
    publisher: { "@type": "Organization", name: "Pontal FM Linhares", logo: { "@type": "ImageObject", url: SITE + "/assets/icon-512.png" } } };
  return JSON.stringify(j).replace(/</g, "\\u003c");
}

// espaço de publicidade: banner de um anunciante do painel ou o convite "Anuncie aqui"
function publicidade(b) {
  if (!b) {
    const txt = encodeURIComponent("Olá, Pontal FM! Quero anunciar minha empresa nas reportagens do site.");
    return `<a class="pub pub-vazio" href="https://wa.me/${ZAP_RADIO}?text=${txt}" target="_blank" rel="noopener">
      <span class="pub-rot">Publicidade</span><b>Sua marca aqui</b><small>Anuncie nas reportagens da Pontal FM. Toque para falar com a rádio.</small></a>`;
  }
  const arte = /^https?:\/\//.test(b.arte) ? b.arte : SITE + "/" + String(b.arte).replace(/^\/+/, "");
  const link = /^https?:\/\//.test(b.link || "") ? b.link : SITE + "/ouvinte.html#/anuncie";
  return `<a class="pub" data-b="${esc(b.id || "")}" href="${esc(link)}" target="_blank" rel="noopener sponsored">
      <span class="pub-rot">Publicidade</span><img src="${esc(arte)}" alt="${esc(b.anunciante || "Anunciante")}" loading="lazy"></a>`;
}

// a matéria inteira, no site (o app é para quem já instalou)
function pagina(n, foto, outras, anuncios, desloca) {
  const titulo = n.titulo || "Notícia da Pontal FM";
  const resumo = n.resumo || String(n.texto || "").slice(0, 180);
  const url = `${SITE}/n/${n.id}.html`;
  const zap = "https://wa.me/?text=" + encodeURIComponent(titulo + " " + url);
  // 3 espaços de anúncio; cada matéria começa por um anunciante diferente, para revezar
  const pub = (k) => publicidade(anuncios.length ? anuncios[(desloca + k) % anuncios.length] : null);
  const ps = separar(n.texto), meio = Math.max(1, Math.ceil(ps.length / 2));
  // "Leia também": outra reportagem pequena em destaque no meio do texto
  const mini = (o) => `<img src="${esc(o.foto)}" alt="" loading="lazy"${o.foto === LOGO ? ' class="mt-logo"' : ""}>`;
  const destaque = outras[0] ? `<a class="mt-leia" href="${esc(outras[0].id)}.html">${mini(outras[0])}
      <span><small>Leia também</small><b>${esc(outras[0].titulo)}</b></span></a>` : "";
  const corte = Math.min(2, Math.max(1, meio - 1));
  const texto = [
    ps.slice(0, corte).map(P).join("\n"), destaque,
    ps.slice(corte, meio).map(P).join("\n"), pub(1),
    ps.slice(meio).map(P).join("\n"),
  ].filter(Boolean).join("\n");
  const fonte = n.fonte
    ? `<p class="mt-fonte">Fonte: ${/^https?:\/\//.test(n.fonteLink || "") ? `<a href="${esc(n.fonteLink)}" target="_blank" rel="noopener">${esc(n.fonte)}</a>` : esc(n.fonte)}</p>` : "";
  const mais = outras.length ? `<section class="mt-mais"><h2>Mais notícias da Pontal</h2>${outras.map((o) =>
    `<a href="${esc(o.id)}.html">${mini(o)}<span>${esc(o.titulo)}<small>${esc([o.categoria, o.data].filter(Boolean).join(" · "))}</small></span></a>`).join("")}<p class="mt-todas"><a href="../noticias.html">Ver todas as notícias da Pontal ›</a></p></section>` : "";
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)} · Pontal FM Linhares</title>
<meta name="description" content="${esc(resumo)}">
<meta name="theme-color" content="#ffffff">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Pontal FM Linhares">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(resumo)}">
<meta property="og:image" content="${esc(foto)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${url}">
<link rel="icon" type="image/png" href="../assets/icon-192.png">
<link rel="manifest" href="../manifest.webmanifest">
<link rel="apple-touch-icon" href="../assets/icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Pontal FM">
<script type="application/ld+json">${seloNoticia(n, titulo, resumo, foto, url)}</script>
<link rel="stylesheet" href="../materia.css?v=8">
</head>
<body>
<header class="mt-topo">
  <div class="mt-larg mt-topo-in">
    <a class="mt-marca" href="../" aria-label="Pontal FM Linhares, início">
      <img src="../assets/icon-192.png" alt="" width="38" height="38">
      <span><b>Pontal FM</b><small>Linhares · ES</small></span>
    </a>
    <a class="mt-ouvir" href="../">Site da rádio</a>
  </div>
</header>
<main class="mt-larg mt">
  <a class="mt-voltar" href="../#noticias">‹ Notícias</a>
  <article>
    <p class="mt-meta">${esc([n.categoria, n.data].filter(Boolean).join(" · "))}</p>
    <h1>${esc(titulo)}</h1>
    <p class="mt-lead">${esc(resumo)}</p>
    <p class="mt-noar" id="mtNoAr" hidden></p>
    <button type="button" class="mt-ouvindo" id="mtOuvindo"><span class="mt-ouv-ico" id="mtOuvIco">▶</span><span id="mtOuvTxt">Leia ouvindo a Pontal FM ao vivo</span></button>
    <button type="button" class="mt-aviso" id="mtAviso" hidden></button>
    ${foto !== LOGO ? `<img class="mt-foto" src="${esc(foto)}" alt="">` : ""}
    ${pub(0)}
    <div class="mt-texto">
${texto}
    </div>
    ${fonte}
    <div class="mt-acoes">
      <a class="mt-btn mt-zap" href="${esc(zap)}" target="_blank" rel="noopener">Mandar no WhatsApp</a>
      <button class="mt-btn" type="button" id="mtCopiar">Copiar link</button>
    </div>
    <div class="mt-cards">
      <a class="mt-card" href="https://wa.me/${ZAP_RADIO}?text=${encodeURIComponent("Olá, Pontal FM! Quero pedir uma música: ")}" target="_blank" rel="noopener"><span class="mt-card-ic">🎵</span><span><b>Peça sua música</b><small>Mande o pedido no WhatsApp da rádio e ouça tocar ao vivo.</small></span></a>
      <button class="mt-card" type="button" id="mtInstalar" hidden><span class="mt-card-ic">📲</span><span><b>Tenha a Pontal no seu celular</b><small id="mtInstTxt">Instale o app de graça e ouça com um toque.</small></span></button>
    </div>
  </article>
  ${pub(2)}
  <section class="mt-com">
    <h2 id="mtComTit">Comentários</h2>
    <div id="mtComLista"><p class="mt-vazio">Carregando…</p></div>
    <form class="mt-form" id="mtForm" hidden>
      <p class="mt-quem" id="mtQuem" hidden></p>
      <div id="mtCampos">
        <label>Seu nome<input name="nome" maxlength="60" autocomplete="name"></label>
        <div class="mt-2col">
          <label>Bairro<input name="bairro" maxlength="60"></label>
          <label>WhatsApp<input name="whatsapp" inputmode="tel" maxlength="20" placeholder="(27) 99999-9999" autocomplete="tel"></label>
        </div>
      </div>
      <label>Seu comentário<textarea name="texto" maxlength="500" placeholder="O que você achou desta notícia?"></textarea></label>
      <label class="mt-anon"><input type="checkbox" name="anonimo"> Comentar como anônimo</label>
      <button class="mt-btn mt-comentar" type="submit" id="mtEnviar">Enviar comentário</button>
      <p class="mt-dica" id="mtDica">Todo comentário passa pela aprovação da rádio antes de aparecer. Seu WhatsApp não aparece para ninguém.</p>
    </form>
  </section>
  ${mais}
  <footer class="mt-rodape">© Pontal FM Linhares · na sua sintonia.</footer>
</main>

<!-- player da rádio: começa a tocar sozinho quando o navegador deixa; senão, no primeiro toque na página -->
<div class="mt-player" id="mtPlayer">
  <button type="button" class="mt-play" id="mtPlay" aria-label="Ouvir a Pontal FM ao vivo"><span id="mtIco">▶</span></button>
  <div class="mt-pl-txt"><b><i class="mt-aovivo"></i>Pontal FM ao vivo</b><small id="mtSom">Toque para ouvir a rádio</small></div>
</div>
<audio id="mtAudio" preload="none"></audio>

<script src="../config.js"></script>
<script src="../materia.js?v=7" data-id="${esc(n.id)}" data-url="${esc(url)}"></script>
</body>
</html>
`;
}

const K = await lerConteudo();
if (!K) { console.log("compartilhar: servidor não respondeu; páginas não criadas desta vez"); process.exit(0); }
await mkdir("n", { recursive: true });
const todas = (K.noticias || []).filter((n) => idOk(n.id) && n.titulo);
// anunciantes: os banners ativos do painel (com arte), os mesmos do carrossel do app
const anuncios = (K.banners || []).filter((b) => b && b.ativo !== false && b.arte && b.anunciante !== "Anuncie aqui");
// primeiro guarda a foto de todas, para cada matéria poder mostrar as outras com foto
const fotos = {};
for (const n of todas) fotos[n.id] = await guardarFoto(n);
const lista = [];
for (const n of todas) {
  const foto = fotos[n.id];
  const outras = todas.filter((o) => o.id !== n.id).slice(0, 4).map((o) => ({ ...o, foto: fotos[o.id] }));
  await writeFile(`n/${n.id}.html`, pagina(n, foto, outras, anuncios, lista.length));
  lista.push({ id: n.id, titulo: n.titulo, resumo: n.resumo || "", categoria: n.categoria || "", data: n.data || "", foto: foto === LOGO ? "" : foto });
}
// lista para a página inicial do site mostrar as matérias da Pontal primeiro
await writeFile("n/lista.json", JSON.stringify({ noticias: lista }));

// página com todas as notícias da Pontal (o Google e o ouvinte acham tudo num lugar só)
const itens = todas.map((n) => {
  const f = fotos[n.id];
  return `<a href="n/${esc(n.id)}.html"><img src="${esc(f)}" alt="" loading="lazy"${f === LOGO ? ' class="mt-logo"' : ""}><span>${esc(n.titulo)}<small>${esc([n.categoria, n.data].filter(Boolean).join(" · "))}</small></span></a>`;
}).join("\n    ");
await writeFile("noticias.html", `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Notícias de Linhares · Pontal FM Linhares</title>
<meta name="description" content="Todas as reportagens da Pontal FM sobre Linhares, o Espírito Santo e o Brasil.">
<meta name="theme-color" content="#ffffff">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Pontal FM Linhares">
<meta property="og:title" content="Notícias de Linhares · Pontal FM">
<meta property="og:description" content="Todas as reportagens da Pontal FM sobre Linhares, o Espírito Santo e o Brasil.">
<meta property="og:image" content="${LOGO}">
<meta property="og:url" content="${SITE}/noticias.html">
<link rel="canonical" href="${SITE}/noticias.html">
<link rel="icon" type="image/png" href="assets/icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="stylesheet" href="materia.css?v=8">
</head>
<body>
<header class="mt-topo">
  <div class="mt-larg mt-topo-in">
    <a class="mt-marca" href="./" aria-label="Pontal FM Linhares, início">
      <img src="assets/icon-192.png" alt="" width="38" height="38">
      <span><b>Pontal FM</b><small>Linhares · ES</small></span>
    </a>
    <a class="mt-ouvir" href="./">Ouvir ao vivo</a>
  </div>
</header>
<main class="mt-larg mt">
  <h1>Notícias de Linhares</h1>
  <p class="mt-lead">Todas as reportagens da Pontal FM, da mais nova para a mais antiga.</p>
  <section class="mt-mais">
    ${itens}
  </section>
  <footer class="mt-rodape">© Pontal FM Linhares · na sua sintonia.</footer>
</main>
</body>
</html>
`);

// mapa do site (sitemap) para o Google achar as matérias mais rápido
const endereco = (loc, dia, freq, prio) => `  <url><loc>${esc(loc)}</loc>${dia ? `<lastmod>${dia}</lastmod>` : ""}<changefreq>${freq}</changefreq><priority>${prio}</priority></url>`;
const enderecos = [
  endereco(SITE + "/", "", "hourly", "1.0"),
  endereco(SITE + "/noticias.html", "", "hourly", "0.9"),
  endereco(SITE + "/ouvinte.html", "", "weekly", "0.5"),
  ...lista.map((n) => endereco(`${SITE}/n/${n.id}.html`, diaISO(n.data), "weekly", "0.8")),
];
await writeFile("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${enderecos.join("\n")}\n</urlset>\n`);
const feitas = lista.length;
console.log(`compartilhar: ${feitas} página(s) de notícia criada(s)`);
