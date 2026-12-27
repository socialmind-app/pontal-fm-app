// =====================================================================
//  Pontal FM — "Reportagem do dia" (pedido da Lorrana em 18/12/2026)
//  Todo dia às 8h, sem ninguém olhar:
//   1. escolhe 1 notícia que o robô achou, de fonte confiável, de hoje,
//      e NUNCA notícia policial ou de tragédia;
//   2. a IA (Claude) escreve com as palavras da Pontal e cita a fonte;
//   3. publica no site e no app (vira a primeira das Notícias da Pontal);
//   4. monta a arte de jornal com a foto (só de órgão oficial / divulgação,
//      sempre com o crédito). Desde 20/12 (pedido da Lorrana): SEM FOTO NÃO SAI.
//      Procura foto em até 15 notícias; se nenhuma tiver, não publica no dia;
//   5. manda para o Upost já AGENDADA para sair no Instagram às 12h.
//  Desde 23/12 (pedido da Lorrana): no SITE podem sair várias notícias de Linhares
//  por dia (rodar com { soSite: true }, ao longo do dia); no INSTAGRAM, só a das 8h.
//  Quem acorda o servidor às 8h é o Upost (POST /api/reportagem-do-dia).
//  Não repete no mesmo dia e nunca usa a mesma notícia duas vezes.
// =====================================================================
"use strict";

const LISTA = "https://pontalfmlinhares.com.br/dados/noticias.json";
const SITE = "https://pontalfmlinhares.com.br";
const HORA_INSTAGRAM = 12; // 12h de Brasília (post no feed)
const STORY_DEPOIS_MIN = 30; // Story de chamada 30 min DEPOIS do post (12h30), para levar ao link

// fontes em que a rádio confia (as mesmas que o robô lê, sem sites desconhecidos)
const CONFIAVEIS = /^(a gazeta|folha vit[oó]ria|tribuna online|es hoje|norte not[ií]cia|ag[eê]ncia brasil|linhares\.es\.gov\.br|prefeitura de linhares|brasil 61)$/i;
// nada de polícia, crime, acidente ou morte: na dúvida, fica de fora
const SENSIVEL = /pol[ií]cia|policial|pres[oa]s?\b|pris[aã]o|crime|criminos|assassin|homic[ií]d|latroc|mort[eoa]s?\b|morre|morreu|óbito|obito|tiro|baleado|disparo|tr[aá]fico|drogas?\b|maconha|coca[ií]na|roubo|furto|assalt|estupro|abuso|apreend|suspeit|delegacia|esfaque|facada|agress|viol[eê]ncia|acidente|batida|capot|atropel|v[ií]tima|corpo encontrado|corpo .{0,40}encontrad|decomposi|inc[eê]ndio|explos|desaparecid|sequestr|feminic|golpe|fraude|investiga|operação|operacao|mandado/i;
// crédito de foto que pode ir para o Instagram da rádio (órgão oficial / divulgação / licença aberta)
const FOTO_LIBERADA = /prefeitura|governo|divulga[cç][aã]o|secom|secretaria|assessoria|c[aâ]mara|assembleia|ales\b|ag[eê]ncia brasil|tv brasil|pmes|pm\/es|corpo de bombeiros|cbmes|detran|incaper|iema|sesa|sedu|minist[eé]rio|pal[aá]cio/i;
const FONTE_OFICIAL = { "linhares.es.gov.br": "Prefeitura de Linhares", "prefeitura de linhares": "Prefeitura de Linhares", "agência brasil": "Agência Brasil", "agencia brasil": "Agência Brasil" };
// não é notícia: horóscopo, tarot, simpatias, colunas de opinião e artigos (19/12: saiu "Tarot do sábado")
const NAO_E_NOTICIA = /previs[aã]o do tempo|astrolog|hor[oó]scopo|tarot|\bsignos?\b|numerolog|simpatias?\b|\bzod[ií]ac/i;
const LINK_NAO_E_NOTICIA = /\/(astrologia|horoscopo|colunas?|colunistas?|artigos?|opiniao)\//i;
function eNoticia(n) {
  return !NAO_E_NOTICIA.test(n.titulo + " " + (n.resumo || "")) && !LINK_NAO_E_NOTICIA.test(n.link || "");
}
const HORAS_NOVA = 15; // "notícia velha não" (Lorrana, 24/12): só o que saiu nas últimas 15 horas
const SITE_POR_DIA = 6; // máximo de notícias só para o site, além da reportagem das 8h
const PROCURAR_FOTO = 15; // em quantas notícias o robô procura foto liberada
const NAO_E_FOTO =/patrocin|modelo|banner|logo|publicidade|anuncio|anúncio|\.gif|\.svg/i;

let baixar = async (url, tipo) => {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PontalFM/1.0)" }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  if (tipo === "bytes") return { bytes: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get("content-type") || "" };
  return r.text();
};
let agora = () => new Date();

function hojeSP(d) { return (d || agora()).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }); }
function dataBR(d) { const [a, m, dia] = hojeSP(d).split("-"); return dia + "/" + m + "/" + a; }

/** Hora cheia de hoje em Brasília (Brasília não tem horário de verão: UTC-3). */
function horaDeHoje(h, d) { return new Date(hojeSP(d) + "T" + String(h).padStart(2, "0") + ":00:00-03:00"); }
function meioDia(d) { return horaDeHoje(HORA_INSTAGRAM, d); }

function texto(html) {
  return String(html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#8211;|&ndash;/g, "–").replace(/\s+/g, " ");
}

/** As notícias que podem virar a reportagem do dia, da melhor para a pior. */
function candidatas(lista, usados, d) {
  const limite = (d || agora()).getTime() - HORAS_NOVA * 60 * 60 * 1000;
  const ordemArea = { regiao: 0, es: 1, brasil: 2 };
  return (lista.noticias || [])
    .filter(n => n && n.link && n.titulo && /^https:\/\//.test(n.link))
    .filter(n => !n.policial && CONFIAVEIS.test(String(n.fonte || "").trim()))
    .filter(n => !SENSIVEL.test(n.titulo + " " + (n.resumo || "")))
    .filter(eNoticia)
    .filter(n => !usados.has(n.link))
    .filter(n => { const t = Date.parse(n.data); return !isNaN(t) && t >= limite; })
    .sort((a, b) => (ordemArea[a.area] ?? 3) - (ordemArea[b.area] ?? 3) || Date.parse(b.data) - Date.parse(a.data));
}

// ---- ir atrás da foto oficial: o mesmo assunto no feed da Prefeitura de Linhares ----
const FEED_OFICIAL = "https://linhares.es.gov.br/feed/";
const PALAVRAS_VAZIAS = new Set("para com sem pelo pela pelos pelas como mais menos entre sobre apos após ate até este esta estes estas esse essa isso nesta neste nesse nessa desde quando onde que dos das nos nas uma umas uns por seu sua seus suas ser sao são tem têm vai vão foi foram ano anos hoje ainda tambem também linhares cidade municipio município".split(" "));
function palavras(s) {
  return new Set(String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/).filter(w => w.length >= 4 && !PALAVRAS_VAZIAS.has(w)));
}
let feedCache = null, feedEm = 0;
async function itensOficiais() {
  if (feedCache && Date.now() - feedEm < 30 * 60000) return feedCache;
  const xml = await baixar(FEED_OFICIAL);
  feedCache = (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(it => {
    const solto = it.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#8211;/g, "–");
    const titulo = ((solto.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || "").trim();
    const imagem = ((solto.match(/https:\/\/linhares\.es\.gov\.br\/wp-content\/uploads\/[^"' <>]+?\.(?:jpe?g|png)/i) || [])[0]) || "";
    const cr = (solto.match(/Fotos?\s*:\s*([^<|"]{3,60})/i) || [])[1];
    const link = ((it.match(/<link>(?:<!\[CDATA\[)?\s*(https:\/\/linhares\.es\.gov\.br\/[^<\]\s]+)/i) || [])[1]) || "";
    const data = Date.parse(((it.match(/<pubDate>([^<]+)<\/pubDate>/i) || [])[1] || "").trim());
    const resumo = texto((solto.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/) || [])[1]).trim().slice(0, 220);
    return { titulo: texto(titulo).trim(), imagem, credito: cr ? cr.trim().replace(/\s+/g, " ") : "", link, resumo, data };
  }).filter(x => x.titulo && x.imagem && !NAO_E_FOTO.test(x.imagem));
  feedEm = Date.now();
  return feedCache;
}
// edital, licitação e aviso legal não interessam ao ouvinte
const BUROCRACIA = /\bedital\b|licita[cç][aã]o|preg[aã]o|convoca[cç][aã]o|homologa/i;
/**
 * Junta na lista do robô o que a Prefeitura publicou até agora. O GitHub atrasa horas para
 * rodar o robô; assim a reportagem das 8h não depende dele (23/12, pedido da Lorrana).
 */
async function comPrefeitura(lista) {
  let itens = [];
  try { itens = await itensOficiais(); } catch (e) { console.error("[reportagem do dia] site da Prefeitura:", e.message); }
  const noticias = lista.noticias || [];
  const jaTem = new Set(noticias.map(n => n && n.link));
  const novas = itens.filter(i => i.link && !isNaN(i.data) && !jaTem.has(i.link) && !BUROCRACIA.test(i.titulo))
    .map(i => ({ titulo: i.titulo, resumo: i.resumo, link: i.link, imagem: i.imagem, credito: (i.credito ? i.credito.replace(/\/?\s*Prefeitura de Linhares\s*$/i, "") + "/" : "") + "Prefeitura de Linhares", fonte: "Prefeitura de Linhares", area: "regiao", data: new Date(i.data).toISOString(), direto: true }));
  return Object.assign({}, lista, { noticias: noticias.concat(novas) });
}
/** A foto oficial da mesma notícia, se a Prefeitura publicou o assunto. */
async function fotoOficialParecida(n) {
  let itens = [];
  try { itens = await itensOficiais(); } catch (e) { return null; }
  const p = palavras(n.titulo + " " + (n.resumo || ""));
  let melhor = null, nota = 0;
  for (const it of itens) {
    const q = palavras(it.titulo);
    if (!q.size) continue;
    let iguais = 0; for (const w of q) if (p.has(w)) iguais++;
    const s = iguais / q.size;
    if (iguais >= 3 && s >= 0.45 && s > nota) { melhor = it; nota = s; }
  }
  if (!melhor) return null;
  try {
    const f = await baixar(melhor.imagem, "bytes");
    if (!/^image\/(jpeg|png)/.test(f.tipo) || f.bytes.length < 5000 || f.bytes.length > 3 * 1024 * 1024) return null;
    const credito = melhor.credito ? melhor.credito.replace(/\/?\s*Prefeitura de Linhares\s*$/i, "") + "/Prefeitura de Linhares" : "Prefeitura de Linhares";
    return { bytes: f.bytes, tipo: f.tipo.split(";")[0], credito };
  } catch (e) { return null; }
}

/** Foto liberada: a da própria matéria (se o crédito for oficial) ou, senão, a da Prefeitura sobre o mesmo assunto. */
async function fotoLiberada(n) {
  return (await fotoDaMateria(n)) || (await fotoOficialParecida(n));
}

/** Foto liberada da matéria: { bytes, tipo, credito } ou null. Só com crédito oficial/divulgação. */
async function fotoDaMateria(n) {
  // Prefeitura: o crédito já vem do feed; usa a cópia guardada pelo robô ou, senão, a original
  if (n.credito && FOTO_LIBERADA.test(n.credito) && /^https:\/\/linhares\.es\.gov\.br\//.test(n.link)) {
    n.semFoto = "";
    for (const url of [n.fotoPontal, n.imagem]) {
      if (!url || !/^https:\/\/(pontalfmlinhares\.com\.br|linhares\.es\.gov\.br)\//.test(url)) continue;
      try {
        const f = await baixar(url, "bytes");
        if (/^image\/(jpeg|png)/.test(f.tipo) && f.bytes.length >= 5000 && f.bytes.length <= 3 * 1024 * 1024) return { bytes: f.bytes, tipo: f.tipo.split(";")[0], credito: n.credito };
        n.semFoto += "[" + url.slice(8, 28) + ": " + f.tipo + " " + f.bytes.length + "]";
      } catch (e) { n.semFoto += "[" + url.slice(8, 28) + ": " + e.message + "]"; }
    }
  }
  if (!n.imagem || NAO_E_FOTO.test(n.imagem)) { n.semFoto = "sem imagem"; return null; }
  let pagina = "";
  try { pagina = await baixar(n.link); } catch (e) { n.semFoto = "página: " + e.message; }
  if (!pagina) {
    try {
      const xml = await baixar(new URL(n.link).origin + "/feed/");
      const item = (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).find(it => it.includes(n.link));
      pagina = (item || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    } catch (e) { /* sem feed */ }
  }
  // o crédito termina no fim da legenda (a próxima marcação do HTML)
  // os sites escrevem "Foto:", "Fotos:", "Crédito:" ou "Imagem:"; olha todos e fica com o primeiro liberado
  const limpa = pagina.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  const achados = [...limpa.matchAll(/(?:fotos?|cr[eé]ditos?|imagem)\s*:\s*([^<|•"]{3,90})</gi)].map(m => {
    let c = m[1].split(/\s{2,}|\.\s/)[0].trim();
    if (c.length > 70) c = c.slice(0, 70).replace(/\s+\S*$/, "");
    return c;
  }).filter(Boolean);
  // site oficial (Prefeitura, Agência Brasil): a foto é do próprio órgão
  const dono = FONTE_OFICIAL[String(n.fonte || "").toLowerCase()];
  let credito = achados.find(c => FOTO_LIBERADA.test(c)) || "";
  if (!credito && dono && achados[0]) credito = achados[0] + "/" + dono;
  if (!credito || !FOTO_LIBERADA.test(credito)) { n.semFoto = (pagina ? "" : n.semFoto + "; ") + "crédito não liberado: " + (achados[0] || "nenhum"); return null; }
  try {
    const f = await baixar(n.imagem, "bytes");
    if (!/^image\/(jpeg|png)/.test(f.tipo) || f.bytes.length < 5000 || f.bytes.length > 3 * 1024 * 1024) { n.semFoto = "imagem recusada: " + f.tipo + " " + f.bytes.length; return null; }
    return { bytes: f.bytes, tipo: f.tipo.split(";")[0], credito };
  } catch (e) { n.semFoto = "imagem: " + e.message; return null; }
}

function categoria(area) { return area === "regiao" ? "Linhares" : area === "brasil" ? "Brasil" : "Espírito Santo"; }

/** A Pontal já contou esse assunto nos últimos dias? (outro site ou a Prefeitura falando da mesma coisa) */
function jaContada(n, publicadas, d) {
  const p = palavras(n.titulo);
  if (p.size < 3) return false;
  const limite = (d || agora()).getTime() - 10 * 86400000;
  return (publicadas || []).some(x => {
    if (!x || !x.titulo) return false;
    const m = /^n(\d{13})/.exec(String(x.id || ""));
    if (m && Number(m[1]) < limite) return false;
    const q = palavras(x.titulo + " " + (x.resumo || ""));
    let iguais = 0; for (const w of p) if (q.has(w)) iguais++;
    return iguais >= 3 && iguais / p.size >= 0.5;
  });
}

let rodando = false;

/**
 * Faz a reportagem do dia. dep = { redacao, upost, arte, lerDocumento, gravarDocumento, lerConfig, gravarConfig, guardarFotos, base }
 * Devolve um resumo do que aconteceu (para o log e para os testes).
 */
async function rodar(dep, opcoes) {
  const forcar = Boolean(opcoes && opcoes.forcar);
  let soSite = Boolean(opcoes && opcoes.soSite);
  let segundaChance = false;
  if (rodando) return { pulado: "já está rodando" };
  const hoje = hojeSP();
  const horaAgora = Number(agora().toLocaleString("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }));
  // a reportagem da manhã não achou notícia boa? às 10h tenta de novo (ainda dá tempo do Instagram das 12h)
  if (soSite && !forcar && horaAgora >= 9 && horaAgora < 12 && (await dep.lerConfig("auto_dia")) === hoje) {
    const d = await dep.lerDocumento("conteudo");
    const jaSaiu = ((d && d.dados && d.dados.noticias) || []).some(n => n && n.automatica && !n.soSite && n.data === dataBR());
    if (!jaSaiu) { soSite = false; segundaChance = true; }
  }
  let doSite = { dia: hoje, n: 0, hora: -1 };
  if (soSite) {
    try { const g = JSON.parse((await dep.lerConfig("auto_site")) || "null"); if (g && g.dia === hoje) doSite = g; } catch (e) { /* começa do zero */ }
    if (doSite.n >= SITE_POR_DIA) return { pulado: "já publicou o máximo de notícias no site hoje" };
    if (!forcar && doSite.hora === horaAgora) return { pulado: "já olhou nesta hora" };
  }
  if (!soSite && !forcar && !segundaChance && (await dep.lerConfig("auto_dia")) === hoje) return { pulado: "já fez hoje" };
  if (!dep.redacao.ligada()) return { pulado: "IA desligada" };
  rodando = true;
  try {
    if (soSite) { doSite.hora = horaAgora; await dep.gravarConfig("auto_site", JSON.stringify(doSite)); }
    else await dep.gravarConfig("auto_dia", hoje); // trava: mesmo com erro, não tenta de novo o dia todo
    let usados = [];
    try { usados = JSON.parse((await dep.lerConfig("auto_usadas")) || "[]"); } catch (e) { usados = []; }
    const doc = await dep.lerDocumento("conteudo");
    if (!doc) return { pulado: "sem conteúdo" };
    let conteudo = doc.dados;
    const jaNoSite = new Set((conteudo.noticias || []).map(n => n.fonteLink).filter(Boolean));
    const usadosSet = new Set(usados.concat([...jaNoSite]));
    const lista = await comPrefeitura(JSON.parse(await baixar(LISTA + "?t=" + Date.now())));
    // a equipe pode escolher a notícia (link) e trocar a reportagem de hoje (substituir = id da antiga)
    const escolhida = opcoes && typeof opcoes.link === "string" ? opcoes.link : "";
    let opcoesN;
    if (escolhida) {
      const achada = (lista.noticias || []).find(n => n && n.link === escolhida);
      if (!achada || !achada.titulo || !CONFIAVEIS.test(String(achada.fonte || "").trim()) || achada.policial
        || SENSIVEL.test(achada.titulo + " " + (achada.resumo || "")) || !eNoticia(achada)) return { pulado: "essa notícia não pode ser usada" };
      if (jaNoSite.has(achada.link)) return { pulado: "essa notícia já está no site" };
      opcoesN = [achada];
      if (!(await fotoLiberada(achada).catch(() => null))) return { pulado: "essa notícia não tem foto liberada" };
    } else {
      opcoesN = candidatas(lista, usadosSet).filter(n => (!soSite || n.area === "regiao") && !jaContada(n, conteudo.noticias));
    }
    if (!opcoesN.length) return { pulado: "nenhuma notícia boa hoje" };

    // vai atrás das fotos nas melhores notícias: só entra notícia COM foto liberada (sem foto não sai)
    const fotos = new Map();
    for (const c of opcoesN.slice(0, PROCURAR_FOTO)) {
      const f = await fotoLiberada(c).catch(() => null);
      if (f) fotos.set(c.link, f);
      if (fotos.size >= 3) break; // 3 com foto já bastam (a IA tenta até 3)
    }
    let ordem = opcoesN.filter(c => fotos.has(c.link));
    // Instagram: preferência para Linhares (Lorrana, 26/12). De manhã cedo só vale notícia daqui;
    // se não tiver, espera a segunda chance das 10h, que aceita notícia do Estado.
    if (!soSite && !forcar && !segundaChance && horaAgora < 10 && ordem.length) {
      ordem = ordem.filter(c => c.area === "regiao");
      if (!ordem.length) { console.log("[reportagem do dia] sem notícia de Linhares ainda; tenta de novo às 10h"); return { pulado: "sem notícia de Linhares ainda; tenta de novo às 10h" }; }
    }
    if (!ordem.length) { console.log("[reportagem do dia] nenhuma notícia com foto liberada hoje; não publica sem foto"); return { pulado: "nenhuma notícia com foto liberada hoje", motivos: opcoesN.slice(0, PROCURAR_FOTO).map(c => c.titulo.slice(0, 70) + " → " + (c.semFoto || "?")) }; }

    // tenta até 3 notícias (a IA pode falhar ou a matéria pode estar fora do ar)
    let n = null, escrita = null;
    for (const c of ordem.slice(0, 3)) {
      try { escrita = await dep.redacao.escrever(c.link, c.direto ? c : null); n = c; break; }
      catch (e) { console.error("[reportagem do dia] não deu para escrever", c.link, e.message); } // não descarta: pode dar certo na próxima vez
    }
    if (!n) { await dep.gravarConfig("auto_usadas", JSON.stringify(usados.slice(-300))); return { pulado: "a IA não conseguiu escrever" }; }
    // segurança extra: se o texto escrito falar de polícia/tragédia, não publica
    if (SENSIVEL.test(escrita.titulo + " " + escrita.resumo)) {
      usados.push(n.link);
      await dep.gravarConfig("auto_usadas", JSON.stringify(usados.slice(-300)));
      return { pulado: "assunto sensível" };
    }

    const foto = fotos.get(n.link) || null;
    const id = "n" + agora().getTime();
    const noticia = {
      id, titulo: escrita.titulo, resumo: escrita.resumo,
      texto: escrita.texto + (foto ? "\n\nFoto: " + foto.credito.replace(/^fotos?:\s*/i, "") : ""),
      categoria: categoria(n.area), data: dataBR(), fonte: n.fonte, fonteLink: n.link,
      imagem: foto ? "data:" + foto.tipo + ";base64," + foto.bytes.toString("base64") : "",
      exemplo: false, automatica: true
    };
    if (soSite) noticia.soSite = true;

    // lê de novo antes de gravar: a equipe pode ter mexido no painel enquanto a IA escrevia
    const fresco = await dep.lerDocumento("conteudo");
    if (fresco && fresco.dados) conteudo = fresco.dados;

    // 1) site e app (se for troca, a reportagem antiga sai do site)
    const substituir = opcoes && typeof opcoes.substituir === "string" ? opcoes.substituir : "";
    conteudo.noticias = [noticia].concat((conteudo.noticias || []).filter(x => !(substituir && x && x.id === substituir && x.automatica)));
    const contagem = { n: 0 };
    const limpo = await dep.guardarFotos(conteudo, dep.base, contagem);
    await dep.gravarDocumento("conteudo", limpo, "reportagem-do-dia");
    usados.push(n.link);
    await dep.gravarConfig("auto_usadas", JSON.stringify(usados.slice(-300)));
    const publicada = limpo.noticias[0];

    if (soSite) {
      doSite.n++;
      await dep.gravarConfig("auto_site", JSON.stringify(doSite));
      await dep.upost.jaEnviada(id, dep.lerConfig, dep.gravarConfig); // não vira rascunho na Fila
      console.log("[notícia do site]", publicada.titulo, "|", n.fonte, "| foto:", foto ? foto.credito : "sem");
      return { ok: true, id, titulo: publicada.titulo, fonte: n.fonte, foto: Boolean(foto), instagram: "só no site", pulou: opcoesN.filter(c => c.semFoto).slice(0, 6).map(c => c.titulo.slice(0, 50) + " → " + c.semFoto), uso: escrita.uso || null, link: SITE + "/n/" + id + ".html" };
    }

    // 2) arte e Instagram (pelo Upost, agendada para as 12h)
    let instagram = "não enviado";
    if (dep.upost.ligado()) {
      const jpg = await dep.arte.gerarArte({
        area: n.area, titulo: publicada.titulo, resumo: publicada.resumo, texto: escrita.texto,
        credito: foto ? foto.credito : "", foto: foto ? foto.bytes : null, data: agora()
      });
      const arteUrl = await dep.guardarFotos("data:image/jpeg;base64," + Buffer.from(jpg).toString("base64"), dep.base, contagem);
      const r = await dep.upost.enviarAgendada(publicada, arteUrl, meioDia(), dep.lerConfig, dep.gravarConfig);
      instagram = r.ok ? "agendada para as 12h" : "o Upost recusou (" + r.status + ")";
      // Story de chamada DEPOIS do post do feed (12h30); se já passou, daqui a 15 min
      try {
        let quando = new Date(meioDia().getTime() + STORY_DEPOIS_MIN * 60000);
        if (quando.getTime() < agora().getTime() + 10 * 60000) quando = new Date(agora().getTime() + 15 * 60000);
        const st = await dep.arte.gerarStoryNoticia({ area: n.area, titulo: publicada.titulo, foto: foto ? foto.bytes : null, credito: foto ? foto.credito : "" });
        const stUrl = await dep.guardarFotos("data:image/jpeg;base64," + Buffer.from(st).toString("base64"), dep.base, contagem);
        const rs = await dep.upost.enviarStory({ id: id + "-st", imagem: stUrl, quando, legenda: "Story: chamada da reportagem " + publicada.titulo });
        instagram += rs.ok ? " + Story de chamada" : " (Story recusado: " + rs.status + ")";
      } catch (e) { console.error("[reportagem do dia] Story:", e.message); }
    }
    console.log("[reportagem do dia]", publicada.titulo, "|", n.fonte, "| foto:", foto ? foto.credito : "sem", "| Instagram:", instagram);
    return { ok: true, id, titulo: publicada.titulo, fonte: n.fonte, foto: Boolean(foto), instagram, uso: escrita.uso || null, link: SITE + "/n/" + id + ".html" };
  } finally {
    rodando = false;
  }
}

module.exports = {
  rodar, candidatas, comPrefeitura, jaContada, eNoticia, palavras, fotoLiberada, meioDia, SENSIVEL, FOTO_LIBERADA,
  _trocar(b, a) { if (b) baixar = b; if (a) agora = a; feedCache = null; }
};
