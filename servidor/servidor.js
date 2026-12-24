// =====================================================================
//  Servidor da Pontal FM (roda no Render; banco de dados no Neon)
//
//  - O painel entra com e-mail e senha e salva direto aqui.
//  - O site e o app leem o conteúdo daqui (banners, ofertas, notícias...).
//  - As fotos escolhidas no painel ficam guardadas no banco e são
//    servidas em /img/<código>.
//
//  Variáveis no Render:
//    DATABASE_URL   endereço do banco do Neon (obrigatório em produção)
//    ADMIN_EMAILS   e-mails que podem entrar no painel, separados por vírgula
//    CODIGO_ACESSO  código para criar ou trocar a senha (primeiro acesso)
// =====================================================================
"use strict";
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const banco = require("./banco");
const push = require("./push");
const redacao = require("./redacao");
const upost = require("./upost");
const reportagemDoDia = require("./reportagem-do-dia");
const arteJornal = require("./arte-jornal");
const storiesProgramacao = require("./stories-programacao");
const roboSite = require("./robo-site");

const PORTA = process.env.PORT || 3000;
const ADMINS = String(process.env.ADMIN_EMAILS || "").split(/[,;\s]+/).map(e => e.trim().toLowerCase()).filter(Boolean);
const CODIGO = String(process.env.CODIGO_ACESSO || "").trim();
// "ID do cliente" do Google (não é segredo): liga o botão "Entrar com o Google" no painel
const GOOGLE_ID = String(process.env.GOOGLE_CLIENT_ID || "23008496793-keeq3k40rp0opn8an121v07iahbt32gi.apps.googleusercontent.com").trim();
const DIAS_SESSAO = 60;

// documentos que o painel guarda (só quem entrou com senha lê e grava)
const PRIVADOS = ["anunciantes", "notificacoes", "ganhadores", "participantes", "campanhas"];

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", true);

// o site, o app e o painel ficam em outro endereço (GitHub Pages)
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: "25mb" }));

class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const rota = fn => async (req, res) => {
  try { const r = await fn(req, res); if (!res.headersSent) res.json(r === undefined ? { ok: true } : r); }
  catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) res.status(e.status || 500).json({ erro: e.status ? e.message : "Deu um erro no servidor. Tente de novo." });
  }
};

// ---------------------------------------------------------------------
//  Sessão: um "crachá" assinado que o painel guarda e manda a cada pedido
// ---------------------------------------------------------------------
let SEGREDO = null;
function b64(s) { return Buffer.from(s).toString("base64url"); }
function assinar(dados) { return crypto.createHmac("sha256", SEGREDO).update(dados).digest("base64url"); }
function criarCracha(email) {
  const corpo = b64(JSON.stringify({ e: email, x: Date.now() + DIAS_SESSAO * 864e5 }));
  return corpo + "." + assinar(corpo);
}
function lerCracha(t) {
  const [corpo, sig] = String(t || "").split(".");
  if (!corpo || !sig) return null;
  const esperado = assinar(corpo);
  if (sig.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) return null;
  try { const d = JSON.parse(Buffer.from(corpo, "base64url").toString()); return d.x > Date.now() ? d : null; } catch (e) { return null; }
}
async function exigirLogin(req) {
  const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const d = lerCracha(t);
  if (!d) throw new Error401();
  const email = String(d.e).toLowerCase();
  if (!ADMINS.includes(email)) throw new Error401();
  const u = (await banco.query("SELECT email, nome, senha_em FROM usuarios WHERE email = $1", [email])).rows[0];
  if (!u) throw new Error401();
  return u;
}
function Error401() { return new Erro(401, "Entre de novo no painel."); }

// limite de tentativas de senha (por endereço de internet)
const tentativas = new Map();
function conferirTentativas(req) {
  const k = req.ip || "?";
  const agora = Date.now();
  const t = (tentativas.get(k) || []).filter(x => agora - x < 15 * 60000);
  if (t.length >= 10) throw new Erro(429, "Muitas tentativas. Espere 15 minutos e tente de novo.");
  t.push(agora); tentativas.set(k, t);
}

// ---------------------------------------------------------------------
//  Fotos: o painel manda a foto dentro do conteúdo (data:image/...);
//  aqui ela vira um arquivo no banco e o conteúdo passa a ter o link.
// ---------------------------------------------------------------------
const TIPOS = { "image/jpeg": 1, "image/png": 1, "image/webp": 1, "image/gif": 1 };
function enderecoPublico(req) {
  if (process.env.URL_PUBLICA) return process.env.URL_PUBLICA.replace(/\/$/, "");
  return (req.get("x-forwarded-proto") || req.protocol).split(",")[0] + "://" + req.get("host");
}
async function guardarFotos(obj, base, contagem) {
  if (typeof obj === "string") {
    const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(obj);
    if (!m) return obj;
    if (!TIPOS[m[1]]) throw new Erro(400, "Formato de imagem não aceito. Use JPG ou PNG.");
    const bytes = Buffer.from(m[2], "base64");
    if (bytes.length > 3 * 1024 * 1024) throw new Erro(413, "Imagem grande demais (máximo 3 MB).");
    const id = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 32);
    await banco.query("INSERT INTO imagens (id, tipo, dados) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING", [id, m[1], bytes]);
    contagem.n++;
    return base + "/img/" + id + (m[1] === "image/png" ? ".png" : m[1] === "image/webp" ? ".webp" : m[1] === "image/gif" ? ".gif" : ".jpg");
  }
  if (Array.isArray(obj)) { const out = []; for (const x of obj) out.push(await guardarFotos(x, base, contagem)); return out; }
  if (obj && typeof obj === "object") { const out = {}; for (const k of Object.keys(obj)) out[k] = await guardarFotos(obj[k], base, contagem); return out; }
  return obj;
}

async function lerDocumento(chave) {
  return (await banco.query("SELECT dados, atualizado, autor FROM documentos WHERE chave = $1", [chave])).rows[0] || null;
}
async function gravarDocumento(chave, dados, autor) {
  // notícias mudaram? acorda o robô que monta a página branca de notícias
  if (chave === "conteudo") {
    const antes = await lerDocumento("conteudo").catch(() => null);
    roboSite.aoGravar(antes && antes.dados, dados);
  }
  const r = (await banco.query(
    `INSERT INTO documentos (chave, dados, atualizado, autor) VALUES ($1, $2, now(), $3)
     ON CONFLICT (chave) DO UPDATE SET dados = EXCLUDED.dados, atualizado = now(), autor = EXCLUDED.autor
     RETURNING atualizado`, [chave, JSON.stringify(dados), autor])).rows[0];
  // guarda as últimas versões, para desfazer um erro se precisar
  await banco.query("INSERT INTO versoes (chave, dados, autor) VALUES ($1, $2, $3)", [chave, JSON.stringify(dados), autor]);
  await banco.query(
    `DELETE FROM versoes WHERE chave = $1 AND id NOT IN (SELECT id FROM versoes WHERE chave = $1 ORDER BY id DESC LIMIT 60)`, [chave]);
  return r.atualizado;
}

// ---------------------------------------------------------------------
//  Rotas
// ---------------------------------------------------------------------
app.get("/", (req, res) => res.type("text").send("Servidor da Pontal FM no ar."));
app.get("/api/saude", rota(async () => { await banco.query("SELECT 1"); return { ok: true, hora: new Date().toISOString() }; }));

// conteúdo público do site e do app
app.get("/api/conteudo", rota(async (req, res) => {
  const d = await lerDocumento("conteudo");
  res.setHeader("Cache-Control", "no-cache");
  if (!d) return { conteudo: null };
  return { conteudo: d.dados, atualizado: d.atualizado };
}));

app.put("/api/conteudo", rota(async (req) => {
  const u = await exigirLogin(req);
  const c = req.body && req.body.conteudo;
  if (!c || typeof c !== "object" || !Array.isArray(c.banners)) throw new Erro(400, "Conteúdo inválido.");
  // painel aberto há um tempo não apaga as notícias que o robô publicou depois que ele abriu
  const lido = Date.parse(String((req.body && req.body.lido) || ""));
  if (!isNaN(lido) && Array.isArray(c.noticias)) {
    const atual = await lerDocumento("conteudo");
    const tem = new Set(c.noticias.map(n => n && n.id));
    const novas = ((atual && atual.dados && atual.dados.noticias) || []).filter(n => {
      const m = n && n.automatica && !tem.has(n.id) && /^n(\d{13})$/.exec(String(n.id));
      return m && Number(m[1]) > lido;
    });
    if (novas.length) c.noticias = novas.concat(c.noticias);
  }
  const contagem = { n: 0 };
  const limpo = await guardarFotos(c, enderecoPublico(req), contagem);
  const atualizado = await gravarDocumento("conteudo", limpo, u.email);
  // reportagem nova vai como rascunho para a Fila do Upost (sem esperar, para o painel não ficar lento)
  upost.aoSalvar(limpo.noticias, lerConfig, gravarConfig).catch(e => console.error("[upost]", e.message));
  return { ok: true, conteudo: limpo, atualizado, fotos: contagem.n };
}));

// fotos
app.get("/img/:id", async (req, res) => {
  try {
    const id = String(req.params.id).replace(/\.(jpg|png|webp|gif)$/, "");
    if (!/^[a-f0-9]{32}$/.test(id)) return res.sendStatus(404);
    const r = (await banco.query("SELECT tipo, dados FROM imagens WHERE id = $1", [id])).rows[0];
    if (!r) return res.sendStatus(404);
    res.setHeader("Content-Type", r.tipo);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(Buffer.from(r.dados));
  } catch (e) { console.error(e); res.sendStatus(500); }
});

// dados do painel (anunciantes, sorteios, campanhas...)
app.get("/api/painel", rota(async (req) => {
  await exigirLogin(req);
  const rows = (await banco.query("SELECT chave, dados FROM documentos WHERE chave = ANY($1)", [PRIVADOS])).rows;
  const out = {}; rows.forEach(r => { out[r.chave] = r.dados; });
  return { dados: out };
}));
app.put("/api/painel/:chave", rota(async (req) => {
  const u = await exigirLogin(req);
  const chave = String(req.params.chave);
  if (!PRIVADOS.includes(chave)) throw new Erro(404, "Não encontrado.");
  const dados = req.body ? req.body.dados : undefined;
  if (dados === undefined) throw new Erro(400, "Faltaram os dados.");
  const atualizado = await gravarDocumento(chave, dados, u.email);
  return { ok: true, atualizado };
}));

// login
app.post("/api/entrar", rota(async (req) => {
  conferirTentativas(req);
  const email = String((req.body && req.body.email) || "").trim().toLowerCase();
  const senha = String((req.body && req.body.senha) || "");
  const u = (await banco.query("SELECT email, nome, senha FROM usuarios WHERE email = $1", [email])).rows[0];
  if (!ADMINS.includes(email) || !u || !u.senha || !(await bcrypt.compare(senha, u.senha))) {
    if (ADMINS.includes(email) && (!u || !u.senha)) throw new Erro(401, "Esse e-mail ainda não tem senha. Toque em “Primeiro acesso”.");
    throw new Erro(401, "E-mail ou senha errados.");
  }
  await banco.query("UPDATE usuarios SET ultimo_acesso = now() WHERE email = $1", [email]);
  return { cracha: criarCracha(email), nome: u.nome || "", email };
}));

// primeiro acesso ou "esqueci a senha": precisa do código de acesso
app.post("/api/primeiro-acesso", rota(async (req) => {
  conferirTentativas(req);
  const b = req.body || {};
  const email = String(b.email || "").trim().toLowerCase();
  const codigo = String(b.codigo || "").trim();
  const senha = String(b.senha || "");
  const nome = String(b.nome || "").trim().slice(0, 60);
  if (!CODIGO) throw new Erro(403, "O código de acesso ainda não foi configurado no servidor.");
  if (!ADMINS.includes(email)) throw new Erro(403, "Esse e-mail não tem permissão para entrar no painel.");
  const ok = codigo.length === CODIGO.length && crypto.timingSafeEqual(Buffer.from(codigo), Buffer.from(CODIGO));
  if (!ok) throw new Erro(403, "Código de acesso errado.");
  if (senha.length < 8) throw new Erro(400, "A senha precisa ter pelo menos 8 letras ou números.");
  const hash = await bcrypt.hash(senha, 10);
  await banco.query(
    `INSERT INTO usuarios (email, nome, senha, senha_em) VALUES ($1, $2, $3, now())
     ON CONFLICT (email) DO UPDATE SET senha = EXCLUDED.senha, senha_em = now(), nome = COALESCE(NULLIF(EXCLUDED.nome, ''), usuarios.nome)`,
    [email, nome, hash]);
  return { cracha: criarCracha(email), nome, email };
}));

// ---------------------------------------------------------------------
//  Entrar com o Google: o painel manda o "cartão" que o Google deu;
//  aqui o próprio Google confirma quem é. Só entra quem está em ADMIN_EMAILS.
// ---------------------------------------------------------------------
let conferirGoogle = async (credencial) => {
  const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credencial));
  return r.ok ? r.json() : null;
};
app.get("/api/config", rota(async () => ({ google: GOOGLE_ID || null })));
app.post("/api/entrar-google", rota(async (req) => {
  conferirTentativas(req);
  if (!GOOGLE_ID) throw new Erro(403, "O login com o Google ainda não foi ligado no servidor.");
  const cred = String((req.body && req.body.credencial) || "");
  if (!cred || cred.length > 5000) throw new Erro(400, "Faltou o login do Google.");
  let d = null;
  try { d = await conferirGoogle(cred); } catch (e) { d = null; }
  const valido = d && d.aud === GOOGLE_ID &&
    (d.iss === "accounts.google.com" || d.iss === "https://accounts.google.com") &&
    (d.email_verified === true || d.email_verified === "true") &&
    Number(d.exp) * 1000 > Date.now();
  if (!valido) throw new Erro(401, "Não deu para confirmar o login do Google. Tente de novo.");
  const email = String(d.email || "").trim().toLowerCase();
  if (!ADMINS.includes(email)) throw new Erro(403, "Esse e-mail do Google não tem permissão para entrar no painel.");
  const nome = String(d.name || "").trim().slice(0, 60);
  await banco.query(
    `INSERT INTO usuarios (email, nome, ultimo_acesso) VALUES ($1, $2, now())
     ON CONFLICT (email) DO UPDATE SET nome = COALESCE(NULLIF(usuarios.nome, ''), EXCLUDED.nome), ultimo_acesso = now()`,
    [email, nome]);
  return { cracha: criarCracha(email), nome, email };
}));

app.get("/api/eu", rota(async (req) => { const u = await exigirLogin(req); return { email: u.email, nome: u.nome || "" }; }));

// ---------------------------------------------------------------------
//  Visitas do site novo (sem nome, sem e-mail: só um código aleatório
//  que o próprio celular cria). O site manda texto puro para não precisar
//  de pedido extra de permissão do navegador.
// ---------------------------------------------------------------------
const FUSO = "America/Sao_Paulo";
function hojeEmSP() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); // AAAA-MM-DD
}
const EVENTOS = ["ver", "play", "ping", "anuncio", "clique"];   // anuncio = banner apareceu na tela; clique = tocou no banner
const visitasPorIp = new Map();
app.post("/api/visita", express.text({ type: "*/*", limit: "2kb" }), rota(async (req) => {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  b = b || {};
  const v = String(b.v || "");
  if (!/^[a-z0-9]{8,40}$/i.test(v) || !EVENTOS.includes(b.e)) throw new Erro(400, "Visita inválida.");
  const pagina = String(b.p || "/").replace(/[^\w\/#\-.]/g, "").slice(0, 80) || "/";
  // no máximo 60 avisos por minuto do mesmo endereço (o resto é ignorado em silêncio)
  const k = req.ip || "?", agora = Date.now();
  if (visitasPorIp.size > 5000) visitasPorIp.clear();
  const t = (visitasPorIp.get(k) || []).filter(x => agora - x < 60000);
  if (t.length >= 60) return { ok: true };
  t.push(agora); visitasPorIp.set(k, t);
  await banco.query("INSERT INTO presenca (visitante, visto) VALUES ($1, now()) ON CONFLICT (visitante) DO UPDATE SET visto = now()", [v]);
  if (b.e !== "ping") await banco.query("INSERT INTO visitas (visitante, pagina, evento) VALUES ($1, $2, $3)", [v, pagina, b.e]);
  return { ok: true };
}));

async function estatisticasNovo() {
  const um = async (sql) => (await banco.query(sql)).rows;
  const hojeSql = `(criado AT TIME ZONE '${FUSO}')::date = (now() AT TIME ZONE '${FUSO}')::date`;
  const [hoje] = await um(`SELECT count(DISTINCT visitante)::int AS visitantes,
      count(*) FILTER (WHERE evento = 'ver')::int AS visualizacoes,
      count(*) FILTER (WHERE evento = 'play')::int AS plays
    FROM visitas WHERE ${hojeSql}`);
  const [on] = await um(`SELECT count(*)::int AS n FROM presenca WHERE visto > now() - interval '5 minutes'`);
  const semana = await um(`SELECT to_char((criado AT TIME ZONE '${FUSO}')::date, 'YYYY-MM-DD') AS dia, count(DISTINCT visitante)::int AS visitantes
    FROM visitas WHERE criado > now() - interval '8 days' GROUP BY 1 ORDER BY 1`);
  const paginas = await um(`SELECT pagina AS p, count(*)::int AS n FROM visitas
    WHERE evento = 'ver' AND ${hojeSql} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`);
  return { online: on.n, visitantes: hoje.visitantes, visualizacoes: hoje.visualizacoes, plays: hoje.plays, semana, paginas };
}

app.get("/api/estatisticas", rota(async (req) => {
  await exigirLogin(req);
  return { novo: await estatisticasNovo(), hoje: hojeEmSP() };
}));

// ---------------------------------------------------------------------
//  Relatório para anunciantes: só totais (nenhum nome, nenhum telefone).
//  A rádio manda o link para quem vai anunciar; ele se atualiza sozinho.
// ---------------------------------------------------------------------
async function lerConfig(chave) {
  const r = (await banco.query("SELECT valor FROM config WHERE chave = $1", [chave])).rows[0];
  return r ? r.valor : null;
}
async function gravarConfig(chave, valor) {
  await banco.query("INSERT INTO config (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor", [chave, valor]);
}
async function relatorio(diasPedido, bannerId) {
  const dias = [7, 30, 90].includes(+diasPedido) ? +diasPedido : 30;
  const desde = `now() - interval '${dias} days'`;
  const um = async (sql, p) => (await banco.query(sql, p || [])).rows;
  const doc = await lerDocumento("conteudo");
  const K = (doc && doc.dados) || {};
  const [site] = await um(`SELECT count(DISTINCT visitante)::int AS pessoas,
      count(*) FILTER (WHERE evento = 'ver')::int AS visualizacoes,
      count(*) FILTER (WHERE evento = 'play')::int AS plays,
      count(*) FILTER (WHERE evento = 'ver' AND pagina LIKE '/n/%')::int AS leituras
    FROM visitas WHERE evento IN ('ver', 'play') AND criado > ${desde}`);
  const porDia = await um(`SELECT to_char((criado AT TIME ZONE '${FUSO}')::date, 'YYYY-MM-DD') AS dia, count(DISTINCT visitante)::int AS pessoas
    FROM visitas WHERE evento IN ('ver', 'play') AND criado > ${desde} GROUP BY 1 ORDER BY 1`);
  const titulos = {}; (K.noticias || []).forEach(n => { if (n && n.id) titulos[n.id] = n.titulo || ""; });
  const lidas = (await um(`SELECT substring(pagina from 4) AS id, count(*) FILTER (WHERE evento = 'ver')::int AS n,
      count(*) FILTER (WHERE evento = 'play')::int AS ouviram FROM visitas
      WHERE evento IN ('ver', 'play') AND pagina LIKE '/n/%' AND criado > ${desde} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`))
    .filter(x => titulos[x.id]).slice(0, 5).map(x => ({ titulo: titulos[x.id], leituras: x.n, ouviram: x.ouviram }));
  const nomes = {}; (K.banners || []).forEach(b => { if (b && b.id) nomes[b.id] = b.anunciante || b.titulo || "Anunciante"; });
  let banners = (await um(`SELECT substring(pagina from 4) AS id,
      count(*) FILTER (WHERE evento = 'anuncio')::int AS vezes,
      count(DISTINCT visitante) FILTER (WHERE evento = 'anuncio')::int AS pessoas,
      count(*) FILTER (WHERE evento = 'clique')::int AS cliques
    FROM visitas WHERE evento IN ('anuncio', 'clique') AND pagina LIKE '/b/%' AND criado > ${desde} GROUP BY 1 ORDER BY 2 DESC`))
    .map(x => ({ id: x.id, anunciante: nomes[x.id] || "Anúncio que saiu do ar", vezes: x.vezes, pessoas: x.pessoas, cliques: x.cliques }));
  if (bannerId) banners = banners.filter(x => x.id === bannerId);
  const [inicio] = await um("SELECT min(criado) AS em FROM visitas WHERE evento = 'anuncio'");
  const [cad] = await um(`SELECT count(*)::int AS total, count(*) FILTER (WHERE criado > ${desde})::int AS novos FROM ouvintes`);
  const [avisos] = await um("SELECT count(*)::int AS n FROM push_inscritos");
  const [com] = await um(`SELECT count(*)::int AS n FROM comentarios WHERE aprovado AND NOT oculto AND criado > ${desde}`);
  const [rec] = await um(`SELECT count(*)::int AS n FROM recados WHERE NOT oculto AND criado > ${desde}`);
  let insta = null; try { insta = JSON.parse(await lerConfig("relatorio_instagram") || "null"); } catch (e) { insta = null; }
  return {
    dias, gerado: new Date().toISOString(),
    anunciante: bannerId ? (nomes[bannerId] || "Anunciante") : null,
    site: Object.assign(site, { porDia }), lidas, banners,
    bannersDesde: inicio && inicio.em ? new Date(inicio.em).toISOString() : null,
    cadastrados: cad.total, cadastradosNovos: cad.novos, avisos: avisos.n,
    comentarios: com.n, recados: rec.n,
    noticias: (K.noticias || []).filter(n => n && !n.exemplo).length,
    instagram: insta
  };
}
const idBanner = (s) => (/^[\w-]{1,40}$/.test(String(s || "")) ? String(s) : "");
app.get("/api/relatorio", rota(async (req) => {
  await exigirLogin(req);
  return relatorio(req.query.dias, idBanner(req.query.b));
}));
// o link que vai para o anunciante: tem uma chave secreta, sem precisar de senha
app.post("/api/relatorio/link", rota(async (req) => {
  await exigirLogin(req);
  let chave = await lerConfig("relatorio_chave");
  if (!chave || (req.body && req.body.novo)) { chave = crypto.randomBytes(12).toString("base64url"); await gravarConfig("relatorio_chave", chave); }
  return { chave };
}));
app.get("/api/relatorio/publico", rota(async (req, res) => {
  const chave = await lerConfig("relatorio_chave");
  const t = String(req.query.t || "");
  if (!chave || t.length !== chave.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(chave))) throw new Erro(404, "Este link de relatório não vale mais. Peça um novo à rádio.");
  res.setHeader("Cache-Control", "no-cache");
  return relatorio(req.query.dias, idBanner(req.query.b));
}));
app.put("/api/relatorio/instagram", rota(async (req) => {
  await exigirLogin(req);
  const n = Math.round(Number(req.body && req.body.seguidores));
  if (!(n >= 0 && n < 1e8)) throw new Erro(400, "Número de seguidores inválido.");
  await gravarConfig("relatorio_instagram", JSON.stringify({ seguidores: n, em: hojeEmSP() }));
  return { ok: true };
}));

// ---------------------------------------------------------------------
//  Avisos no celular (notificações)
// ---------------------------------------------------------------------
const pushPorIp = new Map();
function limitePush(req) {
  const k = req.ip || "?"; const agora = Date.now();
  const t = (pushPorIp.get(k) || []).filter(x => agora - x < 60000);
  if (t.length >= 30) throw new Erro(429, "Muitos pedidos. Tente daqui a pouco.");
  t.push(agora); pushPorIp.set(k, t);
  if (pushPorIp.size > 5000) pushPorIp.clear();
}
app.get("/api/push/chave", rota(async () => ({ chave: push.chavePublica() })));
app.post("/api/push/inscrever", rota(async (req) => {
  limitePush(req);
  const sub = push.validarInscricao(req.body && req.body.sub);
  if (!sub) throw new Erro(400, "Inscrição inválida.");
  await push.inscrever(sub, push.limparProgramas(req.body.programas));
  return { ok: true };
}));
app.post("/api/push/sair", rota(async (req) => {
  limitePush(req);
  await push.sair(req.body && req.body.endpoint);
  return { ok: true };
}));
app.get("/api/push/resumo", rota(async (req) => { await exigirLogin(req); return push.resumo(); }));
let ultimoAviso = { txt: "", em: 0 };
app.post("/api/push/enviar", rota(async (req) => {
  await exigirLogin(req);
  const titulo = String((req.body && req.body.titulo) || "").trim().slice(0, 60);
  const msg = String((req.body && req.body.msg) || "").trim().slice(0, 160);
  if (!titulo || !msg) throw new Erro(400, "Preencha o título e a mensagem.");
  // evita mandar o mesmo aviso duas vezes sem querer
  if (ultimoAviso.txt === titulo + msg && Date.now() - ultimoAviso.em < 120000) throw new Erro(409, "Esse aviso acabou de ser enviado.");
  ultimoAviso = { txt: titulo + msg, em: Date.now() };
  return push.enviarParaTodos(titulo, msg);
}));

// ---------------------------------------------------------------------
//  Ouvintes cadastrados (card do app)
// ---------------------------------------------------------------------
const texto = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
app.post("/api/ouvintes", rota(async (req) => {
  limitePush(req);
  const b = req.body || {};
  const id = String(b.id || "");
  if (!/^[a-z0-9]{8,40}$/i.test(id)) throw new Erro(400, "Cadastro inválido.");
  const nome = texto(b.nome, 60);
  if (nome.length < 2) throw new Erro(400, "Escreva o nome.");
  const whats = String(b.whatsapp || "").replace(/\D/g, "").slice(0, 15);
  // foto de perfil: só JPG pequeno (o app já diminui antes de mandar)
  let foto = null;
  if (b.foto) {
    const f = String(b.foto);
    if (!/^data:image\/jpeg;base64,/.test(f) || f.length > 600000) throw new Erro(400, "Foto inválida. Tente outra.");
    foto = await guardarFotos(f, enderecoPublico(req), { n: 0 });
  }
  await banco.query(
    `INSERT INTO ouvintes (id, nome, bairro, cidade, whatsapp, foto) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, bairro = EXCLUDED.bairro, cidade = EXCLUDED.cidade, whatsapp = EXCLUDED.whatsapp,
       foto = COALESCE(EXCLUDED.foto, ouvintes.foto), atualizado = now()`,
    [id, nome, texto(b.bairro, 60), texto(b.cidade, 60) || "Linhares", whats, foto]);
  return { ok: true, foto };
}));
app.get("/api/ouvintes", rota(async (req) => {
  await exigirLogin(req);
  // a mesma pessoa pode se cadastrar no navegador e no app instalado: mostra só uma vez por WhatsApp
  const r = await banco.query(
    `SELECT nome, bairro, cidade, whatsapp, foto, criado FROM (
       SELECT DISTINCT ON (COALESCE(NULLIF(whatsapp, ''), id)) nome, bairro, cidade, whatsapp, foto, criado, atualizado
       FROM ouvintes ORDER BY COALESCE(NULLIF(whatsapp, ''), id), (foto IS NOT NULL) DESC, atualizado DESC
     ) x ORDER BY criado DESC LIMIT 5000`);
  return { ouvintes: r.rows };
}));

// ---------------------------------------------------------------------
//  Mural aberto: quem tem cadastro com foto publica recado pelo app
// ---------------------------------------------------------------------
const PALAVRAS_PROIBIDAS = /\b(porra|caralho|buceta|puta|puto|merda|fdp|vagabund[ao]|viad[oa]|cuz[aã]o|arrombad[oa]|desgra[cç]ad[oa]|piranha|corno|otari[oa]|babaca|pau no cu|vai se foder|foda-se|fod[ae]r)\b/i;
const TEM_LINK = /(https?:\/\/|www\.|\.(com|net|org|br|io|me|ly)\b|@\w{3,})/i;
// ---------- notícia escrita com IA (a equipe revisa antes de publicar) ----------
app.get("/api/redacao", rota(async (req) => { await exigirLogin(req); return { ligada: redacao.ligada() }; }));
app.post("/api/redacao", rota(async (req) => {
  await exigirLogin(req);
  const link = String((req.body || {}).link || "");
  if (!/^https:\/\//.test(link)) throw new Erro(400, "Escolha uma notícia da lista.");
  try { return await redacao.escrever(link); }
  catch (e) { if (e.status) throw new Erro(e.status, e.message); console.error("redacao:", e.message); throw new Erro(502, "A IA não respondeu agora. Tente de novo em instantes."); }
}));

// Reportagem do dia: o Upost chama às 8h (com a chave da ligação Rádio → Upost).
// A equipe logada no painel também pode chamar para testar (?forcar=1 faz mesmo se já fez hoje).
function chaveDoUpost(req) {
  const certa = upost.chave();
  const enviada = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (certa.length < 20 || enviada.length !== certa.length) return false;
  return crypto.timingSafeEqual(Buffer.from(enviada), Buffer.from(certa));
}
app.post("/api/reportagem-do-dia", rota(async (req, res) => {
  let forcar = false, link = "", substituir = "";
  if (!chaveDoUpost(req)) {
    await exigirLogin(req); forcar = req.query.forcar === "1";
    // trocar a reportagem de hoje por uma notícia escolhida pela equipe: { link, substituir }
    const corpo = req.body || {};
    if (typeof corpo.link === "string" && /^https:\/\//.test(corpo.link)) { link = corpo.link.slice(0, 400); forcar = true; }
    if (typeof corpo.substituir === "string" && /^n\d{6,20}$/.test(corpo.substituir)) substituir = corpo.substituir;
  }
  const dep = { redacao, upost, arte: arteJornal, lerDocumento, gravarDocumento, lerConfig, gravarConfig, guardarFotos, base: enderecoPublico(req) };
  // notícia só para o site e o app (várias por dia; não vai para o Instagram)
  if (req.query.site === "1") {
    if (req.query.esperar === "1") return await reportagemDoDia.rodar(dep, { soSite: true, forcar, link });
    reportagemDoDia.rodar(dep, { soSite: true }).then(r => console.log("[notícia do site]", JSON.stringify(r))).catch(e => console.error("[notícia do site]", e.message));
    res.status(202);
    return { ok: true, recebido: true };
  }
  if (req.query.esperar === "1") return await reportagemDoDia.rodar(dep, { forcar, link, substituir });
  if (link) throw new Erro(400, "Para escolher a notícia, use ?esperar=1.");
  reportagemDoDia.rodar(dep, { forcar }).then(r => console.log("[reportagem do dia]", JSON.stringify(r))).catch(e => console.error("[reportagem do dia]", e.message));
  // no mesmo toque das 8h, agenda os Stories da programação das próximas horas
  storiesProgramacao.rodar(depStories(req)).catch(e => console.error("[stories]", e.message));
  res.status(202);
  return { ok: true, recebido: true };
}));

// Stories da programação ("Daqui a pouco no ar"), agendados no Upost 15 min antes de cada programa
function depStories(req) {
  return { grade: () => push.gradeAtual(), arte: arteJornal, upost, guardarFotos, base: enderecoPublico(req), lerConfig, gravarConfig };
}
app.post("/api/stories-programacao", rota(async (req, res) => {
  if (!chaveDoUpost(req)) await exigirLogin(req);
  // teste: 1 Story do próximo programa, para sair em 7 minutos (só a equipe logada)
  if (req.query.teste === "1") {
    await exigirLogin(req);
    const grade = await push.gradeAtual();
    const prox = storiesProgramacao.planejar(grade, new Date(Date.now() - 24 * 36e5)).concat(storiesProgramacao.planejar(grade))
      .find(s => s.quando.getTime() + 15 * 60000 > Date.now()) || { programa: "Pontal FM", inicio: "", fim: "" };
    const jpg = await arteJornal.gerarStory(prox);
    const imagem = await guardarFotos("data:image/jpeg;base64," + Buffer.from(jpg).toString("base64"), enderecoPublico(req), { n: 0 });
    const r = await upost.enviarStory({ id: "st-teste-" + Date.now(), imagem, quando: new Date(Date.now() + 7 * 60000), legenda: "Story de teste: " + prox.programa });
    return { ok: r.ok, status: r.status, programa: prox.programa, imagem };
  }
  const dep = depStories(req);
  // refazer=1: troca a arte dos Stories já agendados que ainda não saíram (só a equipe logada)
  if (req.query.refazer === "1") { await exigirLogin(req); return await storiesProgramacao.rodar(dep, { refazer: true }); }
  if (req.query.esperar === "1") return await storiesProgramacao.rodar(dep);
  storiesProgramacao.rodar(dep).catch(e => console.error("[stories]", e.message));
  res.status(202);
  return { ok: true, recebido: true };
}));

// Story de chamada de uma reportagem já publicada no site (só a equipe logada).
// { id, quando? } → arte do Story com a foto e o crédito da própria notícia, agendada (padrão: daqui a 12 min).
app.post("/api/story-noticia", rota(async (req) => {
  await exigirLogin(req);
  const corpo = req.body || {};
  const doc = await lerDocumento("conteudo");
  const n = ((doc && doc.dados && doc.dados.noticias) || []).find(x => x && x.id === String(corpo.id || ""));
  if (!n) throw new Erro(404, "Notícia não encontrada.");
  let foto = null;
  const img = String(n.imagem || "");
  try {
    if (img.startsWith("data:")) foto = Buffer.from(img.split(",")[1], "base64");
    else if (/^https:\/\//.test(img)) { const r = await fetch(img, { signal: AbortSignal.timeout(15000) }); if (r.ok) foto = Buffer.from(await r.arrayBuffer()); }
  } catch (e) { foto = null; }
  const m = /\n\s*Fotos?:\s*([^\n]+)\s*$/i.exec(String(n.texto || ""));
  const cat = String(n.categoria || "");
  const area = /linhares|regi/i.test(cat) ? "regiao" : /esp[ií]rito|estado|\bes\b/i.test(cat) ? "es" : "brasil";
  const st = await arteJornal.gerarStoryNoticia({ area, titulo: n.titulo, foto, credito: foto && m ? m[1].trim() : "" });
  const imagem = await guardarFotos("data:image/jpeg;base64," + Buffer.from(st).toString("base64"), enderecoPublico(req), { n: 0 });
  let quando = corpo.quando ? new Date(corpo.quando) : new Date(Date.now() + 12 * 60000);
  if (Number.isNaN(quando.getTime()) || quando.getTime() < Date.now() + 6 * 60000) quando = new Date(Date.now() + 12 * 60000);
  const r = await upost.enviarStory({ id: n.id + "-st", imagem, quando, legenda: "Story: chamada da reportagem " + n.titulo });
  return { ok: r.ok, status: r.status, titulo: n.titulo, quando: quando.toISOString(), imagem, comFoto: Boolean(foto) };
}));

// Posts da rádio planejados (aprovados pela Lorrana): gera as artes e manda para a Fila do Upost, agendados.
// Só a equipe logada. Lê o plano do arquivo (ex.: posts-radio-dezembro.json). Não repete (o Upost ignora id repetido).
app.post("/api/posts-radio", rota(async (req) => {
  await exigirLogin(req);
  const lote = String((req.body || {}).lote || "");
  if (!/^[a-z0-9-]{3,30}$/.test(lote)) throw new Erro(400, "Lote inválido.");
  let plano;
  try { plano = JSON.parse(fs.readFileSync(path.join(__dirname, "posts-radio-" + lote + ".json"), "utf8")); }
  catch (e) { throw new Erro(404, "Esse lote não existe."); }
  const base = enderecoPublico(req), resultado = [];
  for (const p of plano) {
    const quando = new Date(p.quando);
    if (!(quando.getTime() > Date.now() + 15 * 60000)) { resultado.push({ id: p.id, pulado: "horário já passou" }); continue; }
    const jpg = await arteJornal.gerarPostRadio(p.arte);
    const imagem = await guardarFotos("data:image/jpeg;base64," + Buffer.from(jpg).toString("base64"), base, { n: 0 });
    const r = await upost.enviarPost({ id: p.id, legenda: p.legenda, imagem, quando });
    resultado.push({ id: p.id, ok: r.ok, status: r.status });
  }
  return { total: plano.length, enviados: resultado.filter(x => x.ok).length, resultado };
}));

app.get("/api/recados", rota(async (req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  const r = await banco.query("SELECT id, nome, bairro, foto, texto, criado FROM recados WHERE NOT oculto ORDER BY criado DESC LIMIT 60");
  return { recados: r.rows };
}));
app.post("/api/recados", rota(async (req) => {
  limitePush(req);
  const b = req.body || {};
  const id = String(b.id || "");
  if (!/^[a-z0-9]{8,40}$/i.test(id)) throw new Erro(400, "Faça seu cadastro para publicar.");
  const o = (await banco.query("SELECT nome, bairro, foto FROM ouvintes WHERE id = $1", [id])).rows[0];
  if (!o || !o.foto) throw new Erro(403, "Faça seu cadastro com foto para publicar no mural.");
  const t = texto(b.texto, 280).replace(/\s+/g, " ");
  if (t.length < 3) throw new Erro(400, "Escreva o seu recado.");
  if (TEM_LINK.test(t)) throw new Erro(400, "O recado não pode ter link nem @.");
  if (PALAVRAS_PROIBIDAS.test(t)) throw new Erro(400, "Esse recado tem palavras que não podem ir para o mural.");
  const n = (await banco.query("SELECT count(*)::int AS n FROM recados WHERE ouvinte = $1 AND criado > now() - interval '1 day'", [id])).rows[0].n;
  if (n >= 5) throw new Erro(429, "Você já mandou 5 recados hoje. Volte amanhã!");
  const r = (await banco.query(
    "INSERT INTO recados (ouvinte, nome, bairro, foto, texto) VALUES ($1, $2, $3, $4, $5) RETURNING id, nome, bairro, foto, texto, criado",
    [id, o.nome, o.bairro, o.foto, t])).rows[0];
  return { ok: true, recado: r };
}));
app.get("/api/recados/todos", rota(async (req) => {
  await exigirLogin(req);
  const r = await banco.query(
    `SELECT r.id, r.nome, r.bairro, r.foto, r.texto, r.criado, r.oculto, o.whatsapp
     FROM recados r LEFT JOIN ouvintes o ON o.id = r.ouvinte ORDER BY r.criado DESC LIMIT 300`);
  return { recados: r.rows };
}));
app.post("/api/recados/:id/ocultar", rota(async (req) => {
  await exigirLogin(req);
  const id = String(req.params.id);
  if (!/^\d{1,15}$/.test(id)) throw new Erro(400, "Recado inválido.");
  await banco.query("UPDATE recados SET oculto = $2 WHERE id = $1", [id, !!(req.body && req.body.oculto)]);
  return { ok: true };
}));

// ---------------------------------------------------------------------
//  Comentários nas notícias: quem tem cadastro comenta; pode ser anônimo
//  (para os outros aparece "Anônimo", mas a rádio vê no painel quem foi)
// ---------------------------------------------------------------------
const ID_NOTICIA = /^[a-z0-9_-]{1,60}$/i;
const publico = (c) => c.anonimo
  ? { id: c.id, nome: "Anônimo", bairro: null, foto: null, texto: c.texto, criado: c.criado, anonimo: true }
  : { id: c.id, nome: c.nome, bairro: c.bairro, foto: c.foto, texto: c.texto, criado: c.criado, anonimo: false };
app.get("/api/comentarios", rota(async (req, res) => {
  res.setHeader("Cache-Control", "no-cache");
  const noticia = String(req.query.noticia || "");
  if (!ID_NOTICIA.test(noticia)) throw new Erro(400, "Notícia inválida.");
  const r = await banco.query(
    "SELECT id, nome, bairro, foto, anonimo, texto, criado FROM comentarios WHERE noticia = $1 AND aprovado AND NOT oculto ORDER BY criado DESC LIMIT 100", [noticia]);
  return { comentarios: r.rows.map(publico) };
}));
app.post("/api/comentarios", rota(async (req) => {
  limitePush(req);
  const b = req.body || {};
  const id = String(b.id || ""), noticia = String(b.noticia || "");
  if (!/^[a-z0-9]{8,40}$/i.test(id)) throw new Erro(400, "Faça seu cadastro para comentar.");
  if (!ID_NOTICIA.test(noticia)) throw new Erro(400, "Notícia inválida.");
  const o = (await banco.query("SELECT nome, bairro, foto FROM ouvintes WHERE id = $1", [id])).rows[0];
  if (!o) throw new Erro(403, "Faça seu cadastro para comentar.");
  const t = texto(b.texto, 500).replace(/\s+/g, " ");
  if (t.length < 3) throw new Erro(400, "Escreva o seu comentário.");
  if (TEM_LINK.test(t)) throw new Erro(400, "O comentário não pode ter link nem @.");
  if (PALAVRAS_PROIBIDAS.test(t)) throw new Erro(400, "Esse comentário tem palavras que não podem ser publicadas.");
  const n = (await banco.query("SELECT count(*)::int AS n FROM comentarios WHERE ouvinte = $1 AND criado > now() - interval '1 day'", [id])).rows[0].n;
  if (n >= 10) throw new Erro(429, "Você já fez 10 comentários hoje. Volte amanhã!");
  const r = (await banco.query(
    "INSERT INTO comentarios (noticia, ouvinte, nome, bairro, foto, anonimo, texto) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, nome, bairro, foto, anonimo, texto, criado",
    [noticia, id, o.nome, o.bairro, o.foto, !!b.anonimo, t])).rows[0];
  return { ok: true, comentario: publico(r), aguardando: true };
}));
app.get("/api/comentarios/todos", rota(async (req) => {
  await exigirLogin(req);
  const r = await banco.query(
    `SELECT c.id, c.noticia, c.nome, c.bairro, c.foto, c.anonimo, c.texto, c.criado, c.oculto, c.aprovado, o.whatsapp
     FROM comentarios c LEFT JOIN ouvintes o ON o.id = c.ouvinte
     ORDER BY (NOT c.aprovado AND NOT c.oculto) DESC, c.criado DESC LIMIT 300`);
  return { comentarios: r.rows };
}));
// aprovar põe no ar; recusar tira (sem apagar)
app.post("/api/comentarios/:id/aprovar", rota(async (req) => {
  await exigirLogin(req);
  const id = String(req.params.id);
  if (!/^\d{1,15}$/.test(id)) throw new Erro(400, "Comentário inválido.");
  const sim = !(req.body && req.body.aprovado === false);
  await banco.query("UPDATE comentarios SET aprovado = $2, oculto = $3 WHERE id = $1", [id, sim, !sim]);
  return { ok: true };
}));
app.post("/api/comentarios/:id/ocultar", rota(async (req) => {
  await exigirLogin(req);
  const id = String(req.params.id);
  if (!/^\d{1,15}$/.test(id)) throw new Erro(400, "Comentário inválido.");
  await banco.query("UPDATE comentarios SET oculto = $2 WHERE id = $1", [id, !!(req.body && req.body.oculto)]);
  return { ok: true };
}));

// ---------------------------------------------------------------------
async function iniciar() {
  await banco.preparar();
  SEGREDO = process.env.SEGREDO_SESSAO || await banco.segredo();
  await push.preparar();
  // confere a programação a cada 30 segundos e avisa quem pediu quando um programa começa
  const conferir = () => push.conferirProgramas().catch(e => console.error("avisos:", e.message));
  setInterval(conferir, 30000).unref();
  setTimeout(conferir, 5000).unref();
  // notícia nova de Linhares: confere a cada 10 minutos
  const noticias = () => push.conferirNoticias().catch(e => console.error("avisos de notícia:", e.message));
  setInterval(noticias, 10 * 60000).unref();
  setTimeout(noticias, 60000).unref();
  if (!ADMINS.length) console.warn("ATENÇÃO: ADMIN_EMAILS vazio — ninguém consegue entrar no painel.");
  if (!CODIGO) console.warn("ATENÇÃO: CODIGO_ACESSO vazio — não dá para criar senha.");
  app.listen(PORTA, () => console.log("Servidor da Pontal FM na porta " + PORTA + (banco.local ? " (banco local de teste)" : "")));
}
if (require.main === module) iniciar().catch(e => { console.error(e); process.exit(1); });
module.exports = { app, iniciar, push, redacao, upost, _trocarConferirGoogle: f => { conferirGoogle = f; }, _zerarTentativas: () => tentativas.clear() };
