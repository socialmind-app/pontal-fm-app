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
