// =====================================================================
//  Robô da Pontal FM. Roda sozinho no GitHub a cada 30 minutos:
//   1. lê as manchetes de sites de notícia confiáveis (RSS) e grava
//      dados/noticias.json (título, resumo curto, fonte e link original);
//   2. anota quantos ouvintes estão conectados agora em
//      dados/audiencia.json (alimenta os gráficos do painel).
//  Rodar à mão: node robo/robo.mjs
// =====================================================================
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const FONTES = [
  { nome: "A Gazeta", url: "https://www.agazeta.com.br/rss", area: "es" },
  { nome: "Folha Vitória", url: "https://www.folhavitoria.com.br/feed/", area: "es" },
  { nome: "Tribuna Online", url: "https://tribunaonline.com.br/feed", area: "es" },
  { nome: "ES Hoje", url: "https://eshoje.com.br/feed/", area: "es" },
  { nome: "Norte Notícia", url: "https://nortenoticia.com.br/feed/", area: "es" },
  { nome: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml", area: "brasil" },
  // Prefeitura de Linhares direto do site dela (o Bing só trazia algumas, e com atraso)
  { nome: "Prefeitura de Linhares", url: "https://linhares.es.gov.br/feed/", area: "regiao" },
  // Linhares direto dos jornais (página só de Linhares de cada um)
  { nome: "A Gazeta", url: "https://www.agazeta.com.br/tema/linhares/rss", area: "regiao" },
  { nome: "Tribuna Online", url: "https://tribunaonline.com.br/tag/linhares/feed", area: "regiao" },
  { nome: "Folha Vitória", url: "https://www.folhavitoria.com.br/local/linhares/feed/", area: "regiao" },
  // Linhares: o Bing Notícias junta G1, A Gazeta, Tribuna, Folha Vitória, prefeitura e sites da cidade
  // (manda a foto e o link direto do site de cada notícia)
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+ES&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+Esp%C3%ADrito+Santo&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+pol%C3%ADcia&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+preso&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+Pol%C3%ADcia+Civil&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+PM&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+crime&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+prefeitura&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true },
  { nome: "Bing Notícias", url: "https://www.bing.com/news/search?q=Linhares+ES+not%C3%ADcias&format=rss&setlang=pt-BR&cc=BR", area: "regiao", busca: true }
];
const STATS = "https://stm23.voxhd.com.br:12594/stats?sid=1&json=1";

// Linhares (e os distritos): vão para a aba "Linhares"
const LINHARES = /\b(linhares|regenc[ií]a|pontal do ipiranga|povoa[çc][aã]o|bebedouro|desengano|rio quartel|s[aã]o rafael|baixo quartel)\b/i;
// Notícia policial: de Linhares entra (com a etiqueta "Polícia"); de fora fica de fora
const POLICIAL = /(pol[ií]cia|policia(l|is)|\bpm\b|preso|presa|presos|pris[aã]o|apreens|apreendid|tr[aá]fico|droga|assalt|roub|furt|crime|criminos|suspeit|delegacia|homic[ií]d|assassin|morto a tiros|mortos a tiros|baleado|tiroteio|latroc[ií]n|feminic[ií]d|esfaque|execu[çc][aã]o|chacina|foragid|mandado|flagrante)/i;
// Fora de Linhares, continua como antes: só as policiais pesadas ficam de fora
const PESADO = /(assassin|homic[ií]d|latroc[ií]n|feminic[ií]d|esfaque|chacina|corpo (é|e) encontrado|morto a tiros|mortos a tiros|baleado|execu[çc][aã]o)/i;
// Nunca entra, nem de Linhares: crimes sexuais, suicídio, cenas pesadas e avisos burocráticos
const EVITAR_SEMPRE = /(estupr|abuso sexual|abusad|pedofil|pornograf|suic[ií]d|decapit|carboniz|cad[aá]ver|tortur|editais e avisos|publicidade legal|publica[çc][aã]o legal|edital de|hor[oó]scopo|resultado da (mega|lotof|quina)|bbb ?\d|fofoca)/i;

// matérias que a própria Pontal publicou no painel: a mesma notícia de outro site não entra
const API_PONTAL = "https://pontal-fm-servidor.onrender.com";
async function materiasDaPontal() {
  for (let i = 0; i < 2; i++) {   // o servidor grátis "dorme": dá tempo para ele acordar
    const c = new AbortController(); const tm = setTimeout(() => c.abort(), 70000);
    try {
      const r = await fetch(API_PONTAL + "/api/conteudo", { signal: c.signal });
      if (r.ok) { const j = await r.json(); return ((j && j.conteudo && j.conteudo.noticias) || []).filter((n) => n && n.titulo); }
    } catch { /* tenta de novo */ } finally { clearTimeout(tm); }
  }
  console.log("✗ Matérias da Pontal: servidor não respondeu (segue sem tirar as repetidas)");
  return [];
}
// data da matéria da Pontal ("16/12/2026"); sem data, vale como recente
function dataPontal(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || ""));
  return m ? new Date(+m[3], +m[2] - 1, +m[1], 12) : new Date();
}

const MAX_TOTAL = 60, MAX_POR_FONTE = 15, MAX_RESUMO = 220;

function entidades(s) {
  const nomeadas = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ccedil: "ç", atilde: "ã", otilde: "õ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", acirc: "â", ecirc: "ê", ocirc: "ô", agrave: "à", Aacute: "Á", Eacute: "É", Ccedil: "Ç" };
  return s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => nomeadas[n] ?? m);
}
function semCdata(s) { return (s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"); }
function semTags(s) { return s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "); }
function texto(s) {
  // alguns sites (Agência Brasil) mandam o HTML "escondido" (&lt;p&gt;): limpa duas vezes
  return entidades(semTags(entidades(semTags(semCdata(s))))).replace(/\s+/g, " ").trim();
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
  const raw = entidades(semCdata(item)).replace(/&amp;/g, "&");
  const achados = [];
  for (const re of [/<media:content[^>]+url="([^"]+)"/gi, /<media:thumbnail[^>]+url="([^"]+)"/gi, /<enclosure[^>]+url="([^"]+)"[^>]*type="image/gi, /<img[^>]+src="([^"]+)"/gi]) {
    let m; while ((m = re.exec(raw))) achados.push(entidades(m[1]));
  }
  // pula logotipos, ícones e "pixels" de contagem
  return achados.find((u) => /^https:\/\//.test(u) && !/\.svg(\?|$)|logo|\/ebc\.(png|gif)|pixel|1x1|gravatar/i.test(u)) || "";
}
function chave(t) { return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70); }

async function baixar(url) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PontalFM-robo/1.0)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.text();
}

// foto principal da página da notícia (para os sites que não mandam a foto no feed)
async function fotoDaPagina(url) {
  try {
    const html = (await baixar(url)).slice(0, 300000);
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const u = m ? entidades(m[1]) : "";
    return /^https:\/\//.test(u) && !/logo|\.svg/i.test(u) ? u : "";
  } catch { return ""; }
}

// O site da Prefeitura não mostra a foto para o servidor da rádio, só para este robô. Então ele guarda
// uma cópia (dados/fotos) com o crédito, para a reportagem automática usar.
const DA_PREFEITURA = /^https:\/\/linhares\.es\.gov\.br\//;
const COPIAS = "https://pontalfmlinhares.com.br/dados/fotos/";
async function baixarFoto(url) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PontalFM-robo/1.0)" }, signal: AbortSignal.timeout(12000) });
  const tipo = (r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(jpeg|png)$/.test(tipo)) throw new Error("HTTP " + r.status + " " + tipo);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length < 5000 || bytes.length > 3 * 1024 * 1024) throw new Error("tamanho " + bytes.length);
  return bytes;
}
async function copiarFoto(n) {
  const nome = createHash("sha1").update(n.imagem).digest("hex").slice(0, 20) + (/\.png$/i.test(n.imagem) ? ".png" : ".jpg");
  // a Prefeitura às vezes recusa: primeiro a cópia que já está no nosso site; depois a original, com calma
  let erro = "";
  for (const [url, espera] of [[COPIAS + nome, 0], [n.imagem, 0], [n.imagem, 4000]]) {
    if (espera) await new Promise((x) => setTimeout(x, espera));
    try {
      const bytes = await baixarFoto(url);
      await mkdir("dados/fotos", { recursive: true });
      await writeFile("dados/fotos/" + nome, bytes);
      n.fotoPontal = COPIAS + nome;
      return;
    } catch (e) { erro = e.message; }
  }
  console.log(`✗ foto da Prefeitura (${erro}): ${n.titulo.slice(0, 60)}`);
}

async function noticias() {
  const todas = [];
  for (const f of FONTES) {
    try {
      const xml = await baixar(f.url);
      const itens = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
      let n = 0;
      for (const it of itens) {
        let titulo = texto(tag(it, "title"));
        let link = texto(tag(it, "link")) || texto(tag(it, "guid"));
        let foto = "";
        if (f.busca) {
          // o Bing manda um link de clique com o endereço verdadeiro dentro (url=...)
          const real = /[?&]url=([^&]+)/.exec(link);
          if (real) { try { link = decodeURIComponent(real[1]); } catch { /* mantém */ } }
          const im = texto(tag(it, "News:Image"));
          if (/^https?:\/\/www\.bing\.com\/th\?/.test(im)) foto = im.replace(/^http:/, "https:") + "&w=640&h=360&c=7";
        }
        if (!titulo || !/^https?:\/\//.test(link)) continue;
        let resumo = cortar(texto(tag(it, "description")), MAX_RESUMO);
        let fonte = f.nome;
        if (f.busca) {
          const src = texto(tag(it, "News:Source"));
          if (src) fonte = src;
        }
        if (/^\s*[a-z0-9.-]+\.(com|br|net)/i.test(fonte)) fonte = fonte.replace(/^www\./, "");
        const tudo = titulo + " " + resumo;
        if (EVITAR_SEMPRE.test(tudo)) continue;
        const deLinhares = LINHARES.test(tudo);
        if (f.busca && !deLinhares) continue;             // resultado da busca que não é de Linhares
        if (!deLinhares && PESADO.test(tudo)) continue;   // crime pesado de fora não entra
        const policial = deLinhares && POLICIAL.test(tudo);
        const data = new Date(texto(tag(it, "pubDate")) || texto(tag(it, "dc:date")) || Date.now());
        // Linhares: até 10 dias (tem menos notícia); o resto: até 4 dias
        if (isNaN(data) || Date.now() - data > (deLinhares ? 10 : 4) * 86400000) continue;
        const n0 = { titulo, resumo, link, fonte, area: deLinhares ? "regiao" : f.area, data: data.toISOString(), imagem: imagem(it) || foto };
        if (policial) n0.policial = true;
        if (f.nome === "Prefeitura de Linhares" && n0.imagem) {
          const cr = /Fotos?\s*:\s*([^<|"]{3,60})/i.exec(entidades(semCdata(it)));
          n0.credito = (cr ? cr[1].replace(/\s+/g, " ").trim().replace(/\/?\s*Prefeitura de Linhares\s*$/i, "") + "/" : "") + "Prefeitura de Linhares";
        }
        todas.push(n0);
        if (++n >= MAX_POR_FONTE) break;
      }
      console.log(`✓ ${f.nome}: ${n} notícias`);
    } catch (e) {
      console.log(`✗ ${f.nome}: ${e.message}`);
    }
  }
  const vistos = new Set();
  // a mesma notícia em jornais diferentes (títulos parecidos, mesma semana): fica só a primeira
  const VAZIAS = new Set("de da do das dos em no na nos nas para por com que um uma e o a os as ao se sua seu apos após é foi sao são es".split(" "));
  const palavras = (t) => new Set(String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((p) => p.length > 2 && !VAZIAS.has(p)));
  const guardadas = [];
  // mesmo assunto que uma matéria da Pontal (até 15 dias de diferença): palavras do título que
  // não são só o nome da cidade. Ex.: "Projeto Praia Acessível retorna a Pontal do Ipiranga"
  const COMUNS = new Set("linhares espirito santo prefeitura municipal cidade estado norte capixaba".split(" "));
  const daPontal = (await materiasDaPontal()).map((m) => ({
    data: dataPontal(m.data), titulo: m.titulo,
    p: new Set([...palavras(m.titulo)].filter((x) => !COMUNS.has(x))),
  }));
  const repetePontal = (n) => {
    const p = [...palavras(n.titulo)].filter((x) => !COMUNS.has(x));
    if (!p.length) return null;
    return daPontal.find((m) => {
      if (Math.abs(m.data - new Date(n.data)) > 15 * 86400000) return false;
      const iguais = p.filter((x) => m.p.has(x)).length;
      return iguais >= 3 && iguais / Math.min(p.length, m.p.size || 1) >= 0.5;
    });
  };
  let tiradas = 0;
  const parecida = (n) => {
    const p = palavras(n.titulo);
    return guardadas.some((g) => {
      if (Math.abs(new Date(g.data) - new Date(n.data)) > 3 * 86400000) return false;
      let iguais = 0; p.forEach((x) => { if (g.p.has(x)) iguais++; });
      return iguais / Math.min(p.size, g.p.size || 1) >= 0.5 && iguais >= 4;
    });
  };
  // assunto repetido: vale a versão da Prefeitura (tem foto liberada); no resto, a mais nova
  const oficial = (n) => (n.credito ? 0 : 1);
  const unicas = todas.sort((a, b) => oficial(a) - oficial(b) || b.data.localeCompare(a.data))
    .filter((n) => {
      const k = chave(n.titulo); if (vistos.has(k)) return false; vistos.add(k);
      const igual = repetePontal(n);
      if (igual) { tiradas++; console.log(`  – já tem matéria da Pontal: "${n.titulo}" (= "${igual.titulo}")`); return false; }
      if (parecida(n)) return false;
      guardadas.push({ data: n.data, p: palavras(n.titulo) });
      return true;
    });
  if (daPontal.length) console.log(`✓ Matérias da Pontal: ${daPontal.length} (tirei ${tiradas} notícia(s) repetida(s) de outros sites)`);
  // Linhares tem lugar garantido (até 40); o resto completa até o total
  const daCidade = unicas.filter((n) => n.area === "regiao").slice(0, 40);
  const outras = unicas.filter((n) => n.area !== "regiao").slice(0, MAX_TOTAL);
  const lista = daCidade.concat(outras).sort((a, b) => b.data.localeCompare(a.data));
  // sem foto: busca a foto principal na página da notícia, até 20
  const semFoto = lista.filter((n) => !n.imagem && /^https:\/\//.test(n.link)).slice(0, 20);
  await Promise.all(semFoto.map(async (n) => { n.imagem = await fotoDaPagina(n.link); }));
  for (const n of lista.filter((x) => x.credito && DA_PREFEITURA.test(x.imagem))) await copiarFoto(n);
  console.log(`✓ Fotos da Prefeitura guardadas: ${lista.filter((n) => n.fotoPontal).length}`);
  return { atualizado: new Date().toISOString(), fontes: [...new Set(FONTES.map((f) => f.nome))], noticias: lista };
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
