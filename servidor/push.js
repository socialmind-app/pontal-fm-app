// Avisos no celular (notificações) da Pontal FM.
// - O ouvinte toca no sininho de um programa e recebe um aviso quando ele começa.
// - O painel manda um aviso para todo mundo que ativou as notificações.
// As chaves das notificações são criadas pelo próprio servidor e ficam só no banco.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const webpush = require("web-push");
const banco = require("./banco");

let PUBLICA = null;
let enviarUm = (sub, corpo) => webpush.sendNotification(sub, corpo, { TTL: 1800, urgency: "high" });

async function preparar() {
  const ler = async () => {
    const r = await banco.query("SELECT chave, valor FROM config WHERE chave IN ('push_publica', 'push_privada')");
    const o = {}; r.rows.forEach(x => { o[x.chave] = x.valor; }); return o;
  };
  let k = await ler();
  if (!k.push_publica || !k.push_privada) {
    const novas = webpush.generateVAPIDKeys();
    await banco.query("INSERT INTO config (chave, valor) VALUES ('push_publica', $1), ('push_privada', $2) ON CONFLICT (chave) DO NOTHING",
      [novas.publicKey, novas.privateKey]);
    k = await ler();
  }
  PUBLICA = k.push_publica;
  webpush.setVapidDetails("https://pontalfmlinhares.com.br", k.push_publica, k.push_privada);
}
function chavePublica() { return PUBLICA; }

// ----- inscrições -----
function validarInscricao(sub) {
  if (!sub || typeof sub !== "object") return null;
  const ep = String(sub.endpoint || "");
  const keys = sub.keys || {};
  if (!/^https:\/\/[^\s]+$/.test(ep) || ep.length > 1000) return null;
  if (typeof keys.p256dh !== "string" || typeof keys.auth !== "string" || keys.p256dh.length > 200 || keys.auth.length > 100) return null;
  return { endpoint: ep, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}
function limparProgramas(lista) {
  if (!Array.isArray(lista)) return [];
  const out = [];
  for (const p of lista) {
    const s = String(p || "").trim().slice(0, 80);
    if (s && out.indexOf(s) < 0) out.push(s);
    if (out.length >= 60) break;
  }
  return out;
}
async function inscrever(sub, programas) {
  await banco.query(
    `INSERT INTO push_inscritos (endpoint, dados, programas) VALUES ($1, $2, $3)
     ON CONFLICT (endpoint) DO UPDATE SET dados = EXCLUDED.dados, programas = EXCLUDED.programas, atualizado = now()`,
    [sub.endpoint, JSON.stringify(sub), JSON.stringify(programas)]);
}
async function sair(endpoint) { await banco.query("DELETE FROM push_inscritos WHERE endpoint = $1", [String(endpoint || "")]); }

async function resumo() {
  const t = (await banco.query("SELECT count(*)::int AS n FROM push_inscritos")).rows[0].n;
  const p = (await banco.query(
    `SELECT prog AS programa, count(*)::int AS n FROM push_inscritos, jsonb_array_elements_text(programas) AS prog
     GROUP BY prog ORDER BY n DESC, prog`)).rows;
  return { inscritos: t, programas: p };
}

// ----- envio -----
async function enviarPara(linhas, aviso) {
  const corpo = JSON.stringify(aviso);
  let enviados = 0, falhas = 0;
  for (let i = 0; i < linhas.length; i += 25) {
    await Promise.all(linhas.slice(i, i + 25).map(async l => {
      const sub = typeof l.dados === "string" ? JSON.parse(l.dados) : l.dados;
      try { await enviarUm(sub, corpo); enviados++; }
      catch (e) {
        falhas++;
        // 404/410: a pessoa desinstalou ou bloqueou; tira da lista
        if (e && (e.statusCode === 404 || e.statusCode === 410)) await sair(l.endpoint).catch(() => {});
      }
    }));
  }
  return { enviados, falhas };
}
async function enviarParaTodos(titulo, msg) {
  const linhas = (await banco.query("SELECT endpoint, dados FROM push_inscritos")).rows;
  return enviarPara(linhas, { titulo, corpo: msg, url: "./ouvinte.html", tag: "aviso-" + Date.now() });
}

// ----- programação: avisa quando um programa começa -----
const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function agoraEmSP(d) {
  const p = {};
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).forEach(x => { p[x.type] = x.value; });
  return { data: p.year + "-" + p.month + "-" + p.day, dia: SEMANA.indexOf(p.weekday), min: (+p.hour) * 60 + (+p.minute) };
}
function paraMin(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m ? (+m[1]) * 60 + (+m[2]) : -1; }

let gradeArquivo = null, gradeArquivoEm = 0;
async function gradePadrao() {
  if (gradeArquivo && Date.now() - gradeArquivoEm < 6 * 36e5) return gradeArquivo;
  const ler = txt => { const ctx = { window: {} }; vm.runInNewContext(txt, ctx, { timeout: 1000 }); return ctx.window.RADIO_CONFIG && ctx.window.RADIO_CONFIG.programacao; };
  let g = null;
  try { g = ler(fs.readFileSync(path.join(__dirname, "..", "config.js"), "utf8")); } catch (e) { /* sem o arquivo aqui */ }
  if (!g) {
    try { const r = await fetch("https://pontalfmlinhares.com.br/config.js", { signal: AbortSignal.timeout(15000) }); if (r.ok) g = ler(await r.text()); } catch (e) { /* sem internet */ }
  }
  if (g) { gradeArquivo = g; gradeArquivoEm = Date.now(); }
  return g;
}
async function gradeAtual() {
  const r = await banco.query("SELECT dados->'programacao' AS p FROM documentos WHERE chave = 'conteudo'");
  const p = r.rows[0] && r.rows[0].p;
  if (p && Array.isArray(p.todos) && p.todos.length) return p;
  return gradePadrao();
}

let conferindo = false;
async function conferirProgramas(quando) {
  if (conferindo) return 0;
  conferindo = true;
  try {
    const n = agoraEmSP(quando || new Date());
    const g = await gradeAtual();
    if (!g) return 0;
    const lista = g[DIAS[n.dia]] || g.todos || [];
    let total = 0;
    for (const p of lista) {
      const ini = paraMin(p.inicio);
      if (ini < 0 || !p.programa || n.min < ini || n.min >= ini + 15) continue;
      const chave = n.data + "|" + p.inicio + "|" + p.programa;
      const novo = await banco.query("INSERT INTO push_enviados (chave) VALUES ($1) ON CONFLICT (chave) DO NOTHING RETURNING chave", [chave]);
      if (!novo.rows.length) continue;   // já avisou
      const linhas = (await banco.query("SELECT endpoint, dados FROM push_inscritos WHERE programas @> $1::jsonb", [JSON.stringify([p.programa])])).rows;
      if (!linhas.length) continue;
      const r = await enviarPara(linhas, {
        titulo: p.programa + " começou!",
        corpo: "Está no ar agora na Pontal FM. Toque para ouvir.",
        url: "./ouvinte.html", tag: "programa"
      });
      total += r.enviados;
      console.log("aviso de programa:", p.programa, r);
    }
    await banco.query("DELETE FROM push_enviados WHERE criado < now() - interval '3 days'");
    return total;
  } finally { conferindo = false; }
}

// ----- notícia nova de Linhares: avisa quem pediu (no máximo 3 por dia, das 7h às 21h, 2 h de intervalo) -----
const AVISO_NOTICIAS = "__noticias_linhares";
let buscarNoticias = async () => {
  const r = await fetch("https://pontalfmlinhares.com.br/dados/noticias.json?t=" + Date.now(), { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("notícias " + r.status);
  return (await r.json()).noticias || [];
};
let conferindoNoticias = false;
async function conferirNoticias(quando) {
  if (conferindoNoticias) return 0;
  conferindoNoticias = true;
  try {
    const agora = quando || new Date();
    const n = agoraEmSP(agora);
    const lista = (await buscarNoticias()).filter(x => x && x.area === "regiao" && x.link && x.titulo);
    if (!lista.length) return 0;
    // primeira vez: só marca o que já existe, para não mandar um monte de aviso de uma vez
    const ini = await banco.query("INSERT INTO push_enviados (chave) VALUES ('noticia-iniciado') ON CONFLICT (chave) DO NOTHING RETURNING chave");
    const novas = [];
    for (const x of lista) {
      const r = await banco.query("INSERT INTO push_enviados (chave) VALUES ($1) ON CONFLICT (chave) DO NOTHING RETURNING chave", ["noticia|" + x.link]);
      if (r.rows.length) novas.push(x);
    }
    if (ini.rows.length || !novas.length) return 0;
    if (n.min < 7 * 60 || n.min >= 21 * 60) return 0;
    const recentes = novas.filter(x => !x.data || agora - new Date(x.data) < 6 * 36e5)
      .sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
    if (!recentes.length) return 0;
    const hoje = (await banco.query("SELECT count(*)::int AS n, max(criado) AS ultimo FROM push_enviados WHERE chave LIKE $1", ["noticia-envio|" + n.data + "|%"])).rows[0];
    if (hoje.n >= 3 || (hoje.ultimo && agora - new Date(hoje.ultimo) < 2 * 36e5)) return 0;
    const x = recentes[0];
    await banco.query("INSERT INTO push_enviados (chave, criado) VALUES ($1, $2) ON CONFLICT (chave) DO NOTHING", ["noticia-envio|" + n.data + "|" + x.link, agora]);
    const linhas = (await banco.query("SELECT endpoint, dados FROM push_inscritos WHERE programas @> $1::jsonb", [JSON.stringify([AVISO_NOTICIAS])])).rows;
    if (!linhas.length) return 0;
    const r = await enviarPara(linhas, { titulo: "Notícia de Linhares", corpo: x.titulo, url: "./ouvinte.html#/noticias", tag: "noticia" });
    console.log("aviso de notícia:", x.titulo, r);
    return r.enviados;
  } finally { conferindoNoticias = false; }
}

module.exports = {
  conferirNoticias, AVISO_NOTICIAS, _trocarNoticias: f => { buscarNoticias = f; },
  preparar, chavePublica, validarInscricao, limparProgramas, inscrever, sair, resumo,
  enviarParaTodos, conferirProgramas, gradeAtual, DIAS,
  _trocarEnvio: f => { enviarUm = f; }
};
