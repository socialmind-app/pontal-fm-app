// =====================================================================
//  Pontal FM — arte do Instagram no modelo "página de jornal"
//  Faixa colorida com a editoria, título, "Por Pontal FM", resumo, foto
//  com crédito (só foto liberada: órgão oficial / divulgação) e a logo
//  nova pequena no canto de baixo, com o fundo azul atrás.
//  Sem foto liberada, o texto ocupa a largura toda (nunca foto de jornal).
//  Usa @napi-rs/canvas e a fonte Open Sans (as duas grátis).
// =====================================================================
"use strict";

const path = require("path");
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");

const FONTES = path.join(path.dirname(require.resolve("@expo-google-fonts/open-sans/package.json")));
GlobalFonts.registerFromPath(path.join(FONTES, "400Regular/OpenSans_400Regular.ttf"), "OpenSans");
GlobalFonts.registerFromPath(path.join(FONTES, "400Regular_Italic/OpenSans_400Regular_Italic.ttf"), "OpenSansItalic");
GlobalFonts.registerFromPath(path.join(FONTES, "700Bold/OpenSans_700Bold.ttf"), "OpenSansBold");
GlobalFonts.registerFromPath(path.join(FONTES, "800ExtraBold/OpenSans_800ExtraBold.ttf"), "OpenSansExtra");

const LOGO = path.join(__dirname, "arte", "logo-pontal.png");
const W = 1080, H = 1350, M = 70, GAP = 46, COL = Math.floor((W - 2 * M - GAP) / 2);
const TEXTO = "#282830", CINZA = "#80808a", TITULO = "#18181e";

const EDITORIAS = {
  regiao: { nome: "LINHARES", cor: "#c8291f" },
  es: { nome: "ESPÍRITO SANTO", cor: "#1e5bd8" },
  brasil: { nome: "BRASIL", cor: "#3f8f3a" }
};
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function escurecer(hex, q) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.max(0, v - q));
  return "rgb(" + c.join(",") + ")";
}

function quebrar(ctx, txt, larg) {
  const linhas = [];
  let atual = "";
  for (const p of String(txt || "").split(/\s+/).filter(Boolean)) {
    const t = atual ? atual + " " + p : p;
    if (ctx.measureText(t).width <= larg || !atual) atual = t;
    else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function arredondado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function dataBonita(d) {
  const x = d instanceof Date ? d : new Date();
  const [a, m, dia] = x.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).split("-").map(Number);
  return dia + " de " + MESES[m - 1] + " de " + a;
}

/**
 * Monta a arte e devolve um JPEG (Buffer).
 * r = { area, titulo, resumo, texto, credito, foto (Buffer|null), data (Date) }
 */
async function gerarArte(r) {
  const ed = EDITORIAS[r.area] || EDITORIAS.es;
  const cv = createCanvas(W, H);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);

  // faixa da editoria
  ctx.fillStyle = ed.cor; ctx.fillRect(0, 0, W, 150);
  ctx.fillStyle = "#fff";
  for (let k = 0; k < 3; k++) { arredondado(ctx, M, 50 + k * 22, 62, 6, 3); ctx.fill(); }
  ctx.font = "66px OpenSansExtra"; ctx.textBaseline = "top";
  let tam = 66;
  while (ctx.measureText(ed.nome).width > W - 2 * M - 300 && tam > 40) { tam -= 2; ctx.font = tam + "px OpenSansExtra"; }
  ctx.fillText(ed.nome, (W - ctx.measureText(ed.nome).width) / 2, 75 - tam * 0.68);
  ctx.fillStyle = escurecer(ed.cor, 28); arredondado(ctx, W - M - 110, 42, 110, 66, 33); ctx.fill();
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(W - M - 56, 72, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(W - M - 45, 84); ctx.lineTo(W - M - 32, 97); ctx.stroke();

  const topo = 215, FH = 700;
  const comFoto = Boolean(r.foto);
  const larguraTexto = comFoto ? COL : W - 2 * M;
  const txtX = M;

  // foto (cobrindo o quadro, cortada no centro) e crédito
  if (comFoto) {
    const fx = M + COL + GAP;
    const img = await loadImage(r.foto);
    const esc = Math.max(COL / img.width, FH / img.height);
    const sw = COL / esc, sh = FH / esc;
    ctx.save(); arredondado(ctx, fx, topo, COL, FH, 16); ctx.clip();
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, fx, topo, COL, FH);
    ctx.restore();
    ctx.fillStyle = CINZA; ctx.font = "23px OpenSansItalic";
    const cred = "Foto: " + String(r.credito || "").replace(/^fotos?:\s*/i, "");
    let c = cred;
    while (ctx.measureText(c).width > COL && c.length > 10) c = c.slice(0, -2);
    ctx.fillText(c === cred ? c : c + "…", fx, topo + FH + 14);
  }

  // título (diminui até caber em 5 linhas)
  const base = topo + FH + 78;
  let tt = comFoto ? 52 : 66, linhasT;
  do {
    ctx.font = tt + "px OpenSansBold";
    linhasT = quebrar(ctx, r.titulo, larguraTexto);
    if (linhasT.length <= (comFoto ? 5 : 4)) break;
    tt -= 3;
  } while (tt > 34);
  let y = topo - 10;
  ctx.fillStyle = TITULO;
  for (const l of linhasT) { ctx.fillText(l, txtX, y); y += Math.round(tt * 1.12); }
  y += 14;
  ctx.fillStyle = CINZA; ctx.font = "27px OpenSansItalic"; ctx.fillText("Por Pontal FM", txtX, y); y += 56;

  // resumo e, se couber inteiro, o primeiro parágrafo
  ctx.font = "28px OpenSans"; ctx.fillStyle = TEXTO;
  const paragrafos = [r.resumo].concat(String(r.texto || "").split(/\n\s*\n/).slice(0, 2)).filter(Boolean);
  for (const par of paragrafos) {
    const ls = quebrar(ctx, par, larguraTexto);
    if (y + ls.length * 39 > base - 34) break;
    for (const l of ls) { ctx.fillText(l, txtX, y); y += 39; }
    y += 20;
  }

  // linha e data
  ctx.strokeStyle = "#a0a0a6"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(M, base); ctx.lineTo(M + COL, base); ctx.stroke();
  ctx.fillStyle = CINZA; ctx.font = "25px OpenSansItalic";
  ctx.fillText(dataBonita(r.data), M + COL + GAP + 30, base - 18);

  // rodapé: logo nova pequena no canto (fundo azul, senão a frase branca some) + chamada
  const logo = await loadImage(LOGO);
  const lw = 290, lh = Math.round(logo.height * lw / logo.width);
  const pw = lw + 36, ph = lh + 28, px = M, py = H - 60 - ph + 10;
  ctx.fillStyle = "#0d2056"; arredondado(ctx, px, py, pw, ph, 18); ctx.fill();
  ctx.drawImage(logo, px + 18, py + 14, lw, lh);
  ctx.font = "28px OpenSansBold"; ctx.fillStyle = ed.cor;
  const ch = "Leia a reportagem completa no site";
  ctx.fillText(ch, W - M - ctx.measureText(ch).width, py + ph / 2 - 34);
  ctx.font = "24px OpenSans"; ctx.fillStyle = CINZA;
  const s2 = "pontalfmlinhares.com.br";
  ctx.fillText(s2, W - M - ctx.measureText(s2).width, py + ph / 2 + 4);

  return cv.encode("jpeg", 92);
}

module.exports = { gerarArte, EDITORIAS };

// ---------------------------------------------------------------------
//  Story da programação (1080×1920): "Daqui a pouco no ar"
//  Fundo azul da Pontal, logo grande, nome do programa e horário.
//  Nada de enfeite. Topo e rodapé livres (o Instagram põe botões ali).
// ---------------------------------------------------------------------
function horaBonita(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ""));
  if (!m) return "";
  const h = +m[1], min = m[2];
  if (h === 24 || (h === 0 && min === "00")) return "meia-noite";
  return h + "h" + (min === "00" ? "" : min);
}

async function gerarStory(p) {
  const SW = 1080, SH = 1920;
  const cv = createCanvas(SW, SH);
  const ctx = cv.getContext("2d");
  // azul, laranja ou branco (o mesmo padrão dos posts da rádio), para os Stories não saírem todos iguais
  const es = ESTILOS_RADIO[p.estilo] || ESTILOS_RADIO.azul;
  const fundo = ctx.createLinearGradient(0, 0, 0, SH);
  fundo.addColorStop(0, es.fundo[0]); fundo.addColorStop(1, es.fundo[1]);
  ctx.fillStyle = fundo; ctx.fillRect(0, 0, SW, SH);
  ctx.textBaseline = "top";

  const logo = await logoVazada(p.estilo);
  const lw = 680, lh = Math.round(logo.height * lw / logo.width);
  ctx.drawImage(logo, (SW - lw) / 2, 300, lw, lh);

  // selo
  let y = 300 + lh + 150;
  ctx.font = "44px OpenSansExtra";
  const selo = String(p.chamada || "DAQUI A POUCO NO AR").toUpperCase();
  const sw = ctx.measureText(selo).width + 90;
  ctx.fillStyle = es.selo; arredondado(ctx, (SW - sw) / 2, y, sw, 92, 46); ctx.fill();
  ctx.fillStyle = es.seloTexto; ctx.fillText(selo, (SW - sw) / 2 + 45, y + 18);
  y += 92 + 70;

  // nome do programa (diminui até caber em 3 linhas)
  let tam = 118, linhas;
  do { ctx.font = tam + "px OpenSansExtra"; linhas = quebrar(ctx, p.programa, SW - 160); if (linhas.length <= 3) break; tam -= 6; } while (tam > 60);
  ctx.fillStyle = es.titulo;
  for (const l of linhas) { ctx.fillText(l, (SW - ctx.measureText(l).width) / 2, y); y += Math.round(tam * 1.12); }
  y += 40;

  // horário
  const ini = horaBonita(p.inicio), fim = horaBonita(p.fim);
  const hora = ini && fim ? "das " + ini + " às " + fim : ini ? "às " + ini : "";
  if (hora) { ctx.font = "64px OpenSansBold"; ctx.fillStyle = es.destaque; ctx.fillText(hora, (SW - ctx.measureText(hora).width) / 2, y); }

  // onde ouvir
  const base = SH - 470;
  ctx.font = "46px OpenSans"; ctx.fillStyle = es.texto;
  const l1 = "Ouça ao vivo no app e no site";
  ctx.fillText(l1, (SW - ctx.measureText(l1).width) / 2, base);
  ctx.font = "54px OpenSansBold"; ctx.fillStyle = es.titulo;
  const l2 = "pontalfmlinhares.com.br";
  ctx.fillText(l2, (SW - ctx.measureText(l2).width) / 2, base + 72);
  ctx.font = "40px OpenSansItalic"; ctx.fillStyle = es.destaque;
  const l3 = "link na bio";
  ctx.fillText(l3, (SW - ctx.measureText(l3).width) / 2, base + 150);

  return cv.encode("jpeg", 90);
}

module.exports.gerarStory = gerarStory;

// ---------------------------------------------------------------------
//  Story de chamada da reportagem (1080×1920): editoria, foto liberada
//  (se houver, com crédito), título e "leia no site, link na bio".
// ---------------------------------------------------------------------
async function gerarStoryNoticia(r) {
  const ed = EDITORIAS[r.area] || EDITORIAS.es;
  const SW = 1080, SH = 1920, MX = 90;
  const cv = createCanvas(SW, SH);
  const ctx = cv.getContext("2d");
  const fundo = ctx.createLinearGradient(0, 0, 0, SH);
  fundo.addColorStop(0, "#0a3aae"); fundo.addColorStop(1, "#0d2056");
  ctx.fillStyle = fundo; ctx.fillRect(0, 0, SW, SH);
  ctx.textBaseline = "top";

  const logo = await loadImage(LOGO);
  const lw = 420, lh = Math.round(logo.height * lw / logo.width);
  ctx.drawImage(logo, (SW - lw) / 2, 250, lw, lh);
  let y = 250 + lh + 70;

  // selo: "Nova reportagem · Linhares"
  ctx.font = "40px OpenSansExtra";
  const selo = "NOVA REPORTAGEM · " + ed.nome;
  const sw = Math.min(SW - 2 * MX, ctx.measureText(selo).width + 80);
  ctx.fillStyle = "#f06a0c"; arredondado(ctx, (SW - sw) / 2, y, sw, 84, 42); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillText(selo, (SW - ctx.measureText(selo).width) / 2, y + 16);
  y += 84 + 60;

  const base = SH - 470;
  const livre = base - 70 - y; // espaço entre o selo e o "leia"

  // título: mede antes, para a foto ocupar só o que sobra
  const maxLinhas = r.foto ? 4 : 6;
  let tam = r.foto ? 64 : 84, linhas, FH = 0;
  for (;;) {
    ctx.font = tam + "px OpenSansExtra";
    linhas = quebrar(ctx, r.titulo, SW - 2 * MX);
    const altT = linhas.length * Math.round(tam * 1.15);
    FH = r.foto ? Math.min(620, livre - altT - 90) : 0;
    if ((linhas.length <= maxLinhas && (!r.foto || FH >= 380) && altT <= livre) || tam <= 40) break;
    tam -= 4;
  }

  // foto (só a liberada) com crédito
  if (r.foto && FH > 200) {
    const FW = SW - 2 * MX;
    const img = await loadImage(r.foto);
    const esc = Math.max(FW / img.width, FH / img.height);
    const sw2 = FW / esc, sh2 = FH / esc;
    ctx.save(); arredondado(ctx, MX, y, FW, FH, 24); ctx.clip();
    ctx.drawImage(img, (img.width - sw2) / 2, (img.height - sh2) / 2, sw2, sh2, MX, y, FW, FH);
    ctx.restore();
    ctx.font = "26px OpenSansItalic"; ctx.fillStyle = "rgba(255,255,255,0.75)";
    let c = "Foto: " + String(r.credito || "").replace(/^fotos?:\s*/i, "");
    while (ctx.measureText(c).width > FW && c.length > 10) c = c.slice(0, -2);
    ctx.fillText(c, MX, y + FH + 14);
    y += FH + 80;
  } else {
    y += Math.max(0, Math.round((livre - linhas.length * Math.round(tam * 1.15)) / 2) - 20);
  }

  ctx.font = tam + "px OpenSansExtra"; ctx.fillStyle = "#fff";
  for (const l of linhas) { ctx.fillText(l, MX, y); y += Math.round(tam * 1.15); }

  // onde ler
  ctx.font = "46px OpenSansBold"; ctx.fillStyle = "#ffd23f";
  const l1 = "Leia a reportagem completa";
  ctx.fillText(l1, (SW - ctx.measureText(l1).width) / 2, base);
  ctx.font = "50px OpenSansBold"; ctx.fillStyle = "#fff";
  const l2 = "pontalfmlinhares.com.br";
  ctx.fillText(l2, (SW - ctx.measureText(l2).width) / 2, base + 72);
  ctx.font = "40px OpenSansItalic"; ctx.fillStyle = "#ffd23f";
  const l3 = "link na bio";
  ctx.fillText(l3, (SW - ctx.measureText(l3).width) / 2, base + 148);

  return cv.encode("jpeg", 90);
}

module.exports.gerarStoryNoticia = gerarStoryNoticia;

// ---------------------------------------------------------------------
//  Post da rádio no feed (1080×1350): selo, título grande e até 4 linhas
//  (ex.: a programação do dia). Três fundos para o feed não ficar igual:
//  azul, laranja e branco. Logo em cima, "onde ouvir" embaixo. Sem enfeite.
//  p = { estilo: "azul"|"laranja"|"branco", selo, titulo, linhas: [[hora, texto]] | [texto], rodape? }
// ---------------------------------------------------------------------
const ESTILOS_RADIO = {
  azul: { fundo: ["#0a3aae", "#0d2056"], titulo: "#ffffff", texto: "#ffffff", destaque: "#ffd23f", selo: "#f06a0c", seloTexto: "#ffffff", logoFundo: null },
  laranja: { fundo: ["#f47a1f", "#e0560a"], titulo: "#ffffff", texto: "#ffffff", destaque: "#0d2056", selo: "#0d2056", seloTexto: "#ffffff", logoFundo: "#0d2056" },
  branco: { fundo: ["#ffffff", "#f3f5fa"], titulo: "#0d2056", texto: "#282830", destaque: "#f06a0c", selo: "#0a3aae", seloTexto: "#ffffff", logoFundo: "#0d2056" }
};

// logo vazada (sem caixa). No fundo branco, a frase branca "na sua sintonia." vira azul-escura, senão some.
async function logoVazada(estilo) {
  const logo = await loadImage(LOGO);
  if (estilo !== "branco") return logo;
  const c2 = createCanvas(logo.width, logo.height), x2 = c2.getContext("2d");
  x2.drawImage(logo, 0, 0);
  const corte = Math.floor(logo.height * 0.8); // a frase fica embaixo da faixa "LINHARES"
  const img = x2.getImageData(0, corte, logo.width, logo.height - corte), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 40 && d[i] > 190 && d[i + 1] > 190 && d[i + 2] > 190) { d[i] = 13; d[i + 1] = 32; d[i + 2] = 86; }
  }
  x2.putImageData(img, 0, corte);
  return c2;
}

async function gerarPostRadio(p) {
  const PW = 1080, PH = 1350, MX = 90;
  const es = ESTILOS_RADIO[p.estilo] || ESTILOS_RADIO.azul;
  const cv = createCanvas(PW, PH);
  const ctx = cv.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, PH);
  g.addColorStop(0, es.fundo[0]); g.addColorStop(1, es.fundo[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, PW, PH);
  ctx.textBaseline = "top";

  const desenho = await logoVazada(p.estilo);
  const lw = 360, lh = Math.round(desenho.height * lw / desenho.width);
  let ly = 70;
  ctx.drawImage(desenho, (PW - lw) / 2, ly, lw, lh); ly += lh;
  let y = ly + 60;

  // selo
  if (p.selo) {
    ctx.font = "36px OpenSansExtra";
    const s = String(p.selo).toUpperCase();
    const sw = ctx.measureText(s).width + 70;
    ctx.fillStyle = es.selo; arredondado(ctx, (PW - sw) / 2, y, sw, 74, 37); ctx.fill();
    ctx.fillStyle = es.seloTexto; ctx.fillText(s, (PW - sw) / 2 + 35, y + 14);
    y += 74 + 44;
  }

  const rodapeY = PH - 150;
  const linhas = p.linhas || [];
  const altLinhas = linhas.length * 74 + (linhas.length ? 30 : 0);

  // título (diminui até caber)
  let tam = 92, tl;
  for (;;) {
    ctx.font = tam + "px OpenSansExtra";
    tl = quebrar(ctx, p.titulo, PW - 2 * MX);
    const alt = tl.length * Math.round(tam * 1.1);
    if ((tl.length <= 3 && y + alt + altLinhas <= rodapeY - 40) || tam <= 44) break;
    tam -= 4;
  }
  const blocoAlt = tl.length * Math.round(tam * 1.1) + altLinhas;
  y += Math.max(0, Math.round((rodapeY - 40 - y - blocoAlt) / 2));
  ctx.fillStyle = es.titulo;
  for (const l of tl) { ctx.fillText(l, (PW - ctx.measureText(l).width) / 2, y); y += Math.round(tam * 1.1); }
  y += 30;

  // linhas: [hora, texto] fica "hora  texto" com a hora destacada; texto simples fica centralizado
  for (const ln of linhas) {
    if (Array.isArray(ln)) {
      ctx.font = "44px OpenSansExtra"; const h = ln[0]; const hw = ctx.measureText(h + "  ").width;
      ctx.font = "44px OpenSans"; let tx = ln[1];
      while (ctx.measureText(tx).width + hw > PW - 2 * MX && tx.length > 5) tx = tx.slice(0, -2);
      const total = hw + ctx.measureText(tx).width, x0 = (PW - total) / 2;
      ctx.font = "44px OpenSansExtra"; ctx.fillStyle = es.destaque; ctx.fillText(h, x0, y);
      ctx.font = "44px OpenSans"; ctx.fillStyle = es.texto; ctx.fillText(tx, x0 + hw, y);
    } else {
      ctx.font = "46px OpenSansBold"; ctx.fillStyle = es.destaque;
      ctx.fillText(ln, (PW - ctx.measureText(ln).width) / 2, y);
    }
    y += 74;
  }

  // onde ouvir
  ctx.font = "34px OpenSans"; ctx.fillStyle = es.texto;
  const r1 = p.rodape || "Ouça ao vivo no app e no site";
  ctx.fillText(r1, (PW - ctx.measureText(r1).width) / 2, rodapeY);
  ctx.font = "40px OpenSansBold"; ctx.fillStyle = es.titulo;
  const r2 = "pontalfmlinhares.com.br";
  ctx.fillText(r2, (PW - ctx.measureText(r2).width) / 2, rodapeY + 50);

  return cv.encode("jpeg", 92);
}

module.exports.gerarPostRadio = gerarPostRadio;
