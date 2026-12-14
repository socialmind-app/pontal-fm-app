// =====================================================================
//  Robô da Pontal FM. Roda sozinho no GitHub a cada 30 minutos:
//   1. lê as manchetes de sites de notícia confiáveis (RSS) e grava
//      dados/noticias.json (título, resumo curto, fonte e link original);
//   2. anota quantos ouvintes estão conectados agora em
//      dados/audiencia.json (alimenta os gráficos do painel).
//  Rodar à mão: node robo/robo.mjs
// =====================================================================
import { readFile, writeFile, mkdir } from "node:fs/promises";

const FONTES = [
  { nome: "A Gazeta", url: "https://www.agazeta.com.br/rss", area: "es" },
  { nome: "Folha Vitória", url: "https://www.folhavitoria.com.br/feed/", area: "es" },
  { nome: "Tribuna Online", url: "https://tribunaonline.com.br/feed", area: "es" },
  { nome: "ES Hoje", url: "https://eshoje.com.br/feed/", area: "es" },
  { nome: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml", area: "brasil" }
];
const STATS = "https://stm23.voxhd.com.br:12594/stats?sid=1&json=1";

// Região da rádio: notícias que citam estas cidades ganham destaque
const REGIAO = /\b(linhares|sooretama|rio bananal|jaguar[eé]|aracruz|s[aã]o mateus|colatina|governador lindenberg|marilândia|ibira[çc]u|jo[aã]o neiva|regenc[ií]a|pontal do ipiranga|norte do es|norte capixaba)\b/i;
// Rádio de família: deixa de fora notícias policiais pesadas e avisos burocráticos
const EVITAR = /(estupr|abuso sexual|abusad|pedofil|pornograf|assassin|homic[ií]d|latroc[ií]n|feminic[ií]d|esfaque|decapit|carboniz|chacina|suic[ií]d|cad[aá]ver|corpo (é|e) encontrado|morto a tiros|mortos a tiros|baleado|execu[çc][aã]o|tortur|editais e avisos|publicidade legal|publica[çc][aã]o legal|edital de|hor[oó]scopo|resultado da (mega|lotof|quina)|bbb ?\d|fofoca)/i;

const MAX_TOTAL = 60, MAX_POR_FONTE = 15, MAX_RESUMO = 220;

function entidades(s) {
  const nomeadas = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ccedil: "ç", atilde: "ã", otilde: "õ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", acirc: "â", ecirc: "ê", ocirc: "ô", agrave: "à", Aacute: "Á", Eacute: "É", Ccedil: "Ç" };
  return s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => nomeadas[n] ?? m);
}
function semCdata(s) { return (s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"); }
function texto(s) {
  return entidades(semCdata(s).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}
function tag(item, nome) {
  const m = item.match(new RegExp("<" + nome + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/" + nome + ">", "i"));
  return m ? m[1] : "";
}
function cortar(s, n) {
  if (s.length <= n) return s;
  const c = s.slice(0, n); const i = c.lastIndexOf(" ");
  return (i > n * 0.6 ? c.slice(0, i) : c).replace(/[\s,;:.–-]+$/, "") + "…";
}
function imagem(item) {
  const raw = semCdata(item);
  const m = raw.match(/<media:content[^>]+url="([^"]+)"/i) || raw.match(/<media:thumbnail[^>]+url="([^"]+)"/i)
    || raw.match(/<enclosure[^>]+url="([^"]+)"[^>]*type="image/i) || raw.match(/<img[^>]+src="([^"]+)"/i);
  const u = m ? entidades(m[1]) : "";
  return /^https:\/\//.test(u) ? u : "";
}
function chave(t) { return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70); }

async function baixar(url) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PontalFM-robo/1.0)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.text();
}

async function noticias() {
  const todas = [];
  for (const f of FONTES) {
    try {
      const xml = await baixar(f.url);
      const itens = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
      let n = 0;
      for (const it of itens) {
        const titulo = texto(tag(it, "title"));
        const link = texto(tag(it, "link")) || texto(tag(it, "guid"));
        if (!titulo || !/^https?:\/\//.test(link)) continue;
        const resumo = cortar(texto(tag(it, "description")), MAX_RESUMO);
        if (EVITAR.test(titulo) || EVITAR.test(resumo)) continue;
        const data = new Date(texto(tag(it, "pubDate")) || texto(tag(it, "dc:date")) || Date.now());
        if (isNaN(data) || Date.now() - data > 4 * 86400000) continue;
        const regiao = REGIAO.test(titulo + " " + resumo);
        todas.push({ titulo, resumo, link, fonte: f.nome, area: regiao ? "regiao" : f.area, data: data.toISOString(), imagem: imagem(it) });
        if (++n >= MAX_POR_FONTE) break;
      }
      console.log(`✓ ${f.nome}: ${n} notícias`);
    } catch (e) {
      console.log(`✗ ${f.nome}: ${e.message}`);
    }
  }
  const vistos = new Set();
  const lista = todas.sort((a, b) => b.data.localeCompare(a.data))
    .filter((n) => { const k = chave(n.titulo); if (vistos.has(k)) return false; vistos.add(k); return true; })
    .slice(0, MAX_TOTAL);
  return { atualizado: new Date().toISOString(), fontes: FONTES.map((f) => f.nome), noticias: lista };
}

async function audiencia() {
  let hist = [];
  try { hist = JSON.parse(await readFile("dados/audiencia.json", "utf8")); } catch { /* primeira vez */ }
  try {
    const d = JSON.parse(await baixar(STATS));
    hist.push([Math.floor(Date.now() / 1000), Number(d.currentlisteners) || 0]);
    console.log(`✓ Audiência agora: ${d.currentlisteners} ouvintes`);
  } catch (e) {
    console.log(`✗ Audiência: ${e.message}`);
  }
  const corte = Date.now() / 1000 - 400 * 86400; // guarda ~13 meses
  return hist.filter((x) => x[0] > corte);
}

await mkdir("dados", { recursive: true });
const n = await noticias();
// se todas as fontes falharem, mantém as notícias anteriores
if (n.noticias.length) await writeFile("dados/noticias.json", JSON.stringify(n));
else console.log("Nenhuma notícia nova: mantendo o arquivo anterior.");
await writeFile("dados/audiencia.json", JSON.stringify(await audiencia()));
console.log(`Pronto: ${n.noticias.length} notícias.`);
