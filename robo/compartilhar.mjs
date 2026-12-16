// =====================================================================
//  Pontal FM — páginas de compartilhar de cada notícia da Pontal
//  Para cada notícia escrita pela rádio (no painel), cria n/<id>.html
//  com título, resumo e foto da reportagem nas "etiquetas de prévia"
//  (Open Graph). O WhatsApp, o Instagram e o Facebook leem essas
//  etiquetas e mostram a reportagem no link, e não a capa da rádio.
//  Quem abre o link é levado na hora para a matéria dentro do app.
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

function pagina(n, foto) {
  const titulo = n.titulo || "Notícia da Pontal FM";
  const resumo = n.resumo || String(n.texto || "").slice(0, 180);
  const destino = `../ouvinte.html#/noticia/${n.id}`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · Pontal FM Linhares</title>
<meta name="description" content="${esc(resumo)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Pontal FM Linhares">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(resumo)}">
<meta property="og:image" content="${esc(foto)}">
<meta property="og:url" content="${SITE}/n/${esc(n.id)}.html">
<meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${SITE}/n/${esc(n.id)}.html">
<style>body{margin:0;font-family:system-ui,sans-serif;background:#0a1026;color:#fff;display:grid;place-items:center;min-height:100vh;padding:20px;box-sizing:border-box}
main{max-width:520px;text-align:center}img{width:100%;border-radius:14px}a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:#f47a20;color:#fff;font-weight:700;text-decoration:none}</style>
<script>location.replace(${JSON.stringify(destino)});</script>
</head>
<body>
<main>
<img src="${esc(foto)}" alt="">
<h1>${esc(titulo)}</h1>
<p>${esc(resumo)}</p>
<a href="${esc(destino)}">Ler a reportagem no app da Pontal</a>
</main>
</body>
</html>
`;
}

const K = await lerConteudo();
if (!K) { console.log("compartilhar: servidor não respondeu; páginas não criadas desta vez"); process.exit(0); }
await mkdir("n", { recursive: true });
let feitas = 0;
for (const n of (K.noticias || [])) {
  if (!idOk(n.id) || !n.titulo) continue;
  const foto = await guardarFoto(n);
  await writeFile(`n/${n.id}.html`, pagina(n, foto));
  feitas++;
}
console.log(`compartilhar: ${feitas} página(s) de notícia criada(s)`);
