// =====================================================================
//  Pontal FM — "Escrever com IA"
//  A equipe escolhe no painel uma notícia de Linhares que o robô achou.
//  O servidor lê a matéria no site do jornal e a IA (Claude, da Anthropic)
//  escreve uma versão com as palavras da Pontal, sem copiar frases e sem
//  inventar nada. A equipe revisa e só então publica, com a fonte no final.
//
//  A chave é da conta da PONTAL (não a do Upost), colada no Render em
//  ANTHROPIC_API_KEY. Sem a chave, o botão avisa "IA ainda não ligada".
// =====================================================================
"use strict";

const MODELO = process.env.PONTAL_MODELO_IA || "claude-haiku-5-5";
const LISTA = "https://pontalfmlinhares.com.br/dados/noticias.json";
const MAX_POR_DIA = 40;

let chamarIA = chamarAnthropic;      // trocado nos testes
let baixarTexto = baixarDaInternet;  // trocado nos testes
const usoPorDia = new Map();
let ultimoUso = null; // quantos "pedaços de texto" (tokens) a última chamada usou

// preço do Claude Haiku 5.5 (dólares por 1 milhão de tokens): entrada 0,10 e saída 0,50
const PRECO = { entrada: 0.1, saida: 0.5 };
function custoDoUso(u) {
  if (!u) return null;
  const entrada = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  const saida = u.output_tokens || 0;
  return { entrada, saida, dolares: Math.round(((entrada * PRECO.entrada + saida * PRECO.saida) / 1e6) * 1e6) / 1e6 };
}

function ligada() { return !!String(process.env.ANTHROPIC_API_KEY || "").trim() || chamarIA !== chamarAnthropic; }

async function baixarDaInternet(url) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PontalFM/1.0)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.text();
}

function entidades(s) {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

// só os parágrafos da matéria (sem menu, propaganda e rodapé)
function textoDaMateria(html) {
  const limpo = String(html).replace(/<(script|style|noscript|svg|header|footer|nav|aside|form)[\s\S]*?<\/\1>/gi, " ");
  function juntar(re) {
    const paragrafos = [];
    let m;
    while ((m = re.exec(limpo))) {
      const t = entidades(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      if (t.length >= 40 && !/cookies|newsletter|todos os direitos|leia tamb[eé]m|siga (o|a|nosso|no)\b|whatsapp do|clique aqui/i.test(t)) paragrafos.push(t);
    }
    return paragrafos.join("\n");
  }
  let texto = juntar(/<p[^>]*>([\s\S]*?)<\/p>/gi);
  // alguns sites escrevem a matéria em títulos pequenos (h3) em vez de parágrafos
  if (texto.length < 200) texto = juntar(/<(?:p|h[2-4])[^>]*>([\s\S]*?)<\/(?:p|h[2-4])>/gi);
  return texto.slice(0, 7000);
}

// muitos jornais publicam a matéria inteira no feed oficial (WordPress: /feed/)
async function textoDoFeed(link) {
  const u = new URL(link);
  const xml = await baixarTexto(u.origin + "/feed/");
  const itens = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const item = itens.find((it) => it.includes(link) || it.includes(link.replace(/\/$/, "")));
  if (!item) return "";
  const m = item.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i) || item.match(/<description>([\s\S]*?)<\/description>/i);
  if (!m) return "";
  const html = m[1].replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "");
  return textoDaMateria(html.includes("<p") ? html : "<p>" + html + "</p>");
}

const SISTEMA = `Você é redator da Pontal FM, rádio de Linhares (ES). Reescreva a notícia para o app da rádio.
Regras:
- Use SOMENTE os fatos da matéria recebida. Não invente nomes, números, datas, falas nem detalhes.
- Escreva com as suas palavras. Não copie frases da matéria.
- Português do Brasil, simples, direto e próximo do ouvinte de Linhares, sem sensacionalismo.
- Em casos de polícia: diga "suspeito" quando a matéria disser; não exponha vítimas, especialmente crianças.
- Não cite o nome do jornal no texto (a fonte é mostrada à parte).
- Título com até 90 caracteres. Resumo com 1 frase. Texto com 3 a 5 parágrafos curtos.
Responda APENAS com um JSON assim: {"titulo":"...","resumo":"...","texto":"parágrafo 1\\n\\nparágrafo 2"}`;

async function chamarAnthropic(sistema, pedido) {
  const chave = String(process.env.ANTHROPIC_API_KEY || "").trim();
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": chave, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODELO, max_tokens: 5000, system: sistema, messages: [{ role: "user", content: pedido }] }),
    signal: AbortSignal.timeout(60000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "HTTP " + r.status);
  ultimoUso = j.usage || null;
  if (j.stop_reason && j.stop_reason !== "end_turn") console.error("[ia] parou por", j.stop_reason);
  return (j.content || []).map((c) => c.text || "").join("");
}

function hojeSP() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); }

// devolve { titulo, resumo, texto, fonte, link } ou lança erro com mensagem para a equipe
// daPrefeitura: notícia que o próprio servidor acabou de ler no site da Prefeitura (pode ainda não estar na lista)
async function escrever(link, daPrefeitura) {
  if (!ligada()) { const e = new Error("A IA ainda não foi ligada. Cole a chave da Anthropic da Pontal no Render."); e.status = 503; throw e; }
  const dia = hojeSP(), usados = usoPorDia.get(dia) || 0;
  if (usados >= MAX_POR_DIA) { const e = new Error("Chegou ao limite de " + MAX_POR_DIA + " notícias com IA hoje."); e.status = 429; throw e; }
  // só notícia que está na lista do robô (o servidor não lê qualquer endereço)
  let n = daPrefeitura && daPrefeitura.link === link && /^https:\/\/linhares\.es\.gov\.br\//.test(link) ? daPrefeitura : null;
  if (!n) {
    const lista = JSON.parse(await baixarTexto(LISTA + "?t=" + Date.now()));
    n = (lista.noticias || []).find((x) => x.link === link);
  }
  if (!n) { const e = new Error("Essa notícia não está mais na lista. Atualize a página."); e.status = 404; throw e; }
  let materia = "";
  try { materia = textoDaMateria(await baixarTexto(n.link)); } catch (e) { /* site fora do ar: tenta o feed */ }
  if (materia.length < 200) materia = (await textoDoFeed(n.link).catch(() => "")) || materia;
  const soResumo = materia.length < 200;
  if (soResumo) materia = [n.titulo, n.resumo, materia].filter(Boolean).join("\n");
  const pedido = `Título original: ${n.titulo}\nResumo original: ${n.resumo || ""}\n\nMatéria:\n${materia}`;
  usoPorDia.clear(); usoPorDia.set(dia, usados + 1);
  ultimoUso = null;
  const resposta = await chamarIA(SISTEMA, pedido);
  const uso = custoDoUso(ultimoUso);
  if (uso) console.log("[ia] escreveu com", uso.entrada, "tokens de entrada e", uso.saida, "de saída = US$", uso.dolares);
  const m = resposta.match(/\{[\s\S]*\}/);
  let j = null;
  try { j = m && JSON.parse(m[0]); } catch (e) {
    // às vezes a IA quebra a linha dentro do texto: conserta e tenta de novo
    try { j = JSON.parse(m[0].replace(/\r?\n/g, "\\n").replace(/\{\\n\s*/g, "{").replace(/,\\n\s*"/g, ',"').replace(/\\n\s*\}/g, "}")); } catch (e2) { j = null; }
  }
  if (!j || !j.titulo || !j.texto) { const e = new Error("A IA não conseguiu escrever agora. Tente de novo."); e.status = 502; throw e; }
  const limpar = (s, max) => String(s || "").replace(/\r/g, "").trim().slice(0, max);
  return {
    titulo: limpar(j.titulo, 140), resumo: limpar(j.resumo, 300), texto: limpar(j.texto, 6000),
    fonte: n.fonte, link: n.link, so_resumo: soResumo, uso
  };
}

module.exports = {
  ligada, escrever, textoDaMateria,
  _trocar(ia, baixar) { chamarIA = ia || chamarAnthropic; baixarTexto = baixar || baixarDaInternet; usoPorDia.clear(); }
};
