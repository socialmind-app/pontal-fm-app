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

const paragrafos = (s) => String(s || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n");

// a matéria inteira, no site (o app é para quem já instalou)
function pagina(n, foto, outras) {
  const titulo = n.titulo || "Notícia da Pontal FM";
  const resumo = n.resumo || String(n.texto || "").slice(0, 180);
  const noApp = `../ouvinte.html#/noticia/${n.id}`;
  const url = `${SITE}/n/${n.id}.html`;
  const zap = "https://wa.me/?text=" + encodeURIComponent(titulo + " " + url);
  const fonte = n.fonte
    ? `<p class="mt-fonte">Fonte: ${/^https?:\/\//.test(n.fonteLink || "") ? `<a href="${esc(n.fonteLink)}" target="_blank" rel="noopener">${esc(n.fonte)}</a>` : esc(n.fonte)}</p>` : "";
  const mais = outras.length ? `<section class="mt-mais"><h2>Mais notícias da Pontal</h2>${outras.map((o) =>
    `<a href="${esc(o.id)}.html">${esc(o.titulo)}<small>${esc([o.categoria, o.data].filter(Boolean).join(" · "))}</small></a>`).join("")}</section>` : "";
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)} · Pontal FM Linhares</title>
<meta name="description" content="${esc(resumo)}">
<meta name="theme-color" content="#070b18">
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
<link rel="stylesheet" href="../landing.css">
<link rel="stylesheet" href="../materia.css">
</head>
<body class="materia">
<header class="top">
  <div class="wrap top-in">
    <a class="brand" href="../" aria-label="Pontal FM Linhares, início">
      <img src="../assets/icon-192.png" alt="" width="40" height="40">
      <span><b>Pontal FM</b><small>Linhares · ES</small></span>
    </a>
    <a class="mt-ouvir" href="../">▶ Ouvir ao vivo</a>
  </div>
</header>
<main class="wrap mt">
  <a class="mt-voltar" href="../#noticias">‹ Notícias</a>
  <article>
    ${foto !== LOGO ? `<img class="mt-foto" src="${esc(foto)}" alt="">` : ""}
    <p class="mt-meta">${esc([n.categoria, n.data].filter(Boolean).join(" · "))}</p>
    <h1>${esc(titulo)}</h1>
    <p class="mt-lead">${esc(resumo)}</p>
    <div class="mt-texto">
${paragrafos(n.texto)}
    </div>
    ${fonte}
    <div class="mt-acoes">
      <a class="mt-btn mt-zap" href="${esc(zap)}" target="_blank" rel="noopener">Mandar no WhatsApp</a>
      <button class="mt-btn" type="button" id="mtCopiar">Copiar link</button>
    </div>
  </article>
  <section class="mt-com">
    <h2 id="mtComTit">Comentários</h2>
    <div id="mtComLista"><p class="mt-vazio">Carregando…</p></div>
    <a class="mt-btn mt-comentar" href="${esc(noApp)}">Comentar</a>
    <p class="mt-dica">Para comentar, é só fazer o cadastro rápido da Pontal. Todo comentário passa pela aprovação da rádio.</p>
  </section>
  ${mais}
</main>
<footer class="mt-rodape wrap">© Pontal FM Linhares · na sua sintonia.</footer>
<script>
(function () {
  var ID = ${JSON.stringify(n.id)}, API = ${JSON.stringify(API)};
  var b = document.getElementById("mtCopiar");
  b.onclick = function () {
    var u = ${JSON.stringify(url)};
    if (navigator.share) { navigator.share({ title: document.title, url: u }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { b.textContent = "Link copiado!"; });
  };
  function quando(d) { d = new Date(d); return isNaN(d) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }
  var lista = document.getElementById("mtComLista");
  fetch(API + "/api/comentarios?noticia=" + encodeURIComponent(ID)).then(function (r) { return r.json(); }).then(function (j) {
    var cs = (j && j.comentarios) || [];
    document.getElementById("mtComTit").textContent = cs.length ? "Comentários (" + cs.length + ")" : "Comentários";
    lista.innerHTML = "";
    if (!cs.length) { lista.innerHTML = '<p class="mt-vazio">Ninguém comentou ainda. Seja o primeiro!</p>'; return; }
    cs.forEach(function (c) {
      var d = document.createElement("div"); d.className = "mt-c";
      var p = document.createElement("p"); p.textContent = c.texto; d.appendChild(p);
      var s = document.createElement("small");
      s.textContent = c.nome + (c.bairro ? " · " + c.bairro : "") + " · " + quando(c.criado);
      d.appendChild(s); lista.appendChild(d);
    });
  }).catch(function () { lista.innerHTML = '<p class="mt-vazio">Os comentários não carregaram agora.</p>'; });
})();
</script>
</body>
</html>
`;
}

const K = await lerConteudo();
if (!K) { console.log("compartilhar: servidor não respondeu; páginas não criadas desta vez"); process.exit(0); }
await mkdir("n", { recursive: true });
const todas = (K.noticias || []).filter((n) => idOk(n.id) && n.titulo);
const lista = [];
for (const n of todas) {
  const foto = await guardarFoto(n);
  const outras = todas.filter((o) => o.id !== n.id).slice(0, 4);
  await writeFile(`n/${n.id}.html`, pagina(n, foto, outras));
  lista.push({ id: n.id, titulo: n.titulo, resumo: n.resumo || "", categoria: n.categoria || "", data: n.data || "", foto: foto === LOGO ? "" : foto });
}
// lista para a página inicial do site mostrar as matérias da Pontal primeiro
await writeFile("n/lista.json", JSON.stringify({ noticias: lista }));
const feitas = lista.length;
console.log(`compartilhar: ${feitas} página(s) de notícia criada(s)`);
