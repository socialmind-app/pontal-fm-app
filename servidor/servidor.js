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
//    SITE_ANTIGO_USUARIO / SITE_ANTIGO_SENHA  login do painel do site antigo
//                   (audiohd), para juntar as visitas de lá com as do site novo
// =====================================================================
"use strict";
const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const banco = require("./banco");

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
  const contagem = { n: 0 };
  const limpo = await guardarFotos(c, enderecoPublico(req), contagem);
  const atualizado = await gravarDocumento("conteudo", limpo, u.email);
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
const EVENTOS = ["ver", "play", "ping"];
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

// ---------------------------------------------------------------------
//  Site antigo (audiohd): o servidor entra no painel de lá com o login
//  guardado no Render e copia os números do Dashboard. Guarda por 10 min.
// ---------------------------------------------------------------------
const ANTIGO_URL = "https://www.pontalfmlinhares.audiohd.com.br/admin/index.php";
const MESES = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
function hojeEmSP() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return p; // AAAA-MM-DD
}
function lerPainelAntigo(html, hoje) {
  if (!/Estat[íi]sticas de hoje/.test(html)) throw new Error("não entrou no painel antigo");
  const num = (rotulo) => {
    const m = new RegExp('<p class="num">\\s*([^<]*?)\\s*</p>\\s*<p class="desc">\\s*' + rotulo).exec(html);
    if (!m) return null;
    const n = Number(m[1].replace("%", "").replace(",", "."));
    return isNaN(n) ? null : n;
  };
  const [ano, mesHoje, diaHoje] = (hoje || hojeEmSP()).split("-").map(Number);
  const semana = [];
  const re = /title="(\d+) - ([A-Z][a-z]{2}) (\d{1,2})"/g; let m;
  while ((m = re.exec(html))) {
    const mes = MESES[m[2]]; if (!mes) continue;
    const a = (mes > mesHoje || (mes === mesHoje && +m[3] > diaHoje)) ? ano - 1 : ano;   // virada de ano
    semana.push({ dia: a + "-" + String(mes).padStart(2, "0") + "-" + String(m[3]).padStart(2, "0"), visitantes: +m[1] });
  }
  const paginas = [];
  const parte = (html.split(/Top p[áa]ginas/)[1] || "").split(/Top Refer/)[0];
  const rp = /(\d+)\s*<a[^>]*>([^<]*)<\/a>/g;
  while ((m = rp.exec(parte))) paginas.push({ p: m[2].trim(), n: +m[1] });
  return {
    online: num("Online"), visitantes: num("Visitantes"), visualizacoes: num("Visualiza[^<]*P[áa]ginas"),
    porVisita: num("Visualiza[^<]*por visita"), rejeicao: num("Taxa de rejei"), semana, paginas
  };
}
function guardarCookies(pote, r) {
  const lista = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [];
  lista.forEach(c => { const kv = c.split(";")[0]; const i = kv.indexOf("="); if (i > 0) pote[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); });
}
function cookies(pote) { return Object.keys(pote).map(k => k + "=" + pote[k]).join("; "); }
let buscarAntigo = async function () {
  const pote = {};
  const tempo = () => (typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined);
  let r = await fetch(ANTIGO_URL, { redirect: "manual", signal: tempo() }); guardarCookies(pote, r); await r.text();
  r = await fetch(ANTIGO_URL, {
    method: "POST", redirect: "manual", signal: tempo(),
    headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: cookies(pote) },
    body: new URLSearchParams({ login: "1", user: String(process.env.SITE_ANTIGO_USUARIO || "").trim(), pass: String(process.env.SITE_ANTIGO_SENHA || "").trim() }).toString()
  });
  guardarCookies(pote, r);
  const resposta = await r.text();
  if (/senha est[áa] incorreta|usu[áa]rio n[ãa]o encontrado|login-error\"[^>]*>\s*[^<\s]/i.test(resposta)) {
    const m = /id="login-error"[^>]*>\s*([^<]{3,80})/.exec(resposta);
    throw new Error("o site antigo recusou o login: " + (m ? m[1].trim() : "usuário ou senha errados"));
  }
  r = await fetch(ANTIGO_URL + "?p=dashboard", { headers: { Cookie: cookies(pote) }, signal: tempo() });
  return lerPainelAntigo(await r.text());
};
let antigoGuardado = null, antigoEm = 0, antigoBuscando = null;
async function estatisticasAntigo() {
  if (!process.env.SITE_ANTIGO_USUARIO || !process.env.SITE_ANTIGO_SENHA) return { erro: "sem-login" };
  if (antigoGuardado && Date.now() - antigoEm < 10 * 60000) return antigoGuardado;
  if (!antigoBuscando) {
    antigoBuscando = buscarAntigo()
      .then(d => { d.lido = new Date().toISOString(); antigoGuardado = d; antigoEm = Date.now(); return d; })
      .catch(e => { console.error("site antigo:", e.message); return antigoGuardado || { erro: "falhou" }; })
      .finally(() => { antigoBuscando = null; });
  }
  return antigoBuscando;
}

app.get("/api/estatisticas", rota(async (req) => {
  await exigirLogin(req);
  const [novo, antigo] = await Promise.all([estatisticasNovo(), estatisticasAntigo()]);
  return { novo, antigo, hoje: hojeEmSP() };
}));

// ---------------------------------------------------------------------
async function iniciar() {
  await banco.preparar();
  SEGREDO = process.env.SEGREDO_SESSAO || await banco.segredo();
  if (!ADMINS.length) console.warn("ATENÇÃO: ADMIN_EMAILS vazio — ninguém consegue entrar no painel.");
  if (!CODIGO) console.warn("ATENÇÃO: CODIGO_ACESSO vazio — não dá para criar senha.");
  app.listen(PORTA, () => console.log("Servidor da Pontal FM na porta " + PORTA + (banco.local ? " (banco local de teste)" : "")));
}
if (require.main === module) iniciar().catch(e => { console.error(e); process.exit(1); });
module.exports = { app, iniciar, lerPainelAntigo, _trocarConferirGoogle: f => { conferirGoogle = f; }, _zerarTentativas: () => tentativas.clear(),
  _trocarBuscarAntigo: f => { buscarAntigo = f; antigoGuardado = null; antigoEm = 0; } };
