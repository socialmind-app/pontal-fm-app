// =====================================================================
//  Pontal FM — acorda o robô do site quando uma notícia muda
//  A página branca de notícias (noticias.html e n/<id>.html) é montada
//  pelo robô do GitHub. Ele roda a cada 30 minutos, mas o GitHub às
//  vezes atrasa horas. Então, quando uma reportagem é publicada ou
//  editada, o servidor pede ao GitHub para rodar o robô na hora.
//  Precisa da variável GITHUB_ROBO_TOKEN no Render (uma chave do GitHub
//  com permissão só de "Actions" neste repositório). Sem ela, não faz nada.
// =====================================================================
const crypto = require("crypto");

const REPO = process.env.GITHUB_ROBO_REPO || "socialmind-app/pontal-fm-app";
const ARQUIVO = "site.yml";
const ESPERA = 60 * 1000; // junta várias edições seguidas numa rodada só

let relogio = null;

// "impressão digital" das reportagens: muda quando entra, sai ou é editada uma notícia
function assinatura(noticias) {
  const partes = (Array.isArray(noticias) ? noticias : [])
    .filter(n => n && !n.exemplo)
    .map(n => [n.id, n.titulo, n.resumo, n.texto, n.imagem, n.categoria, n.data].join("\u0001"));
  return crypto.createHash("sha1").update(partes.join("\u0002")).digest("hex");
}

async function rodarAgora() {
  const token = String(process.env.GITHUB_ROBO_TOKEN || "").trim();
  if (!token) return;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${ARQUIVO}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "pontal-fm-servidor",
      },
      body: JSON.stringify({ ref: "main" }),
    });
    if (r.status === 204) console.log("[robo-site] robô do site acordado");
    else console.error("[robo-site] GitHub respondeu", r.status);
  } catch (e) {
    console.error("[robo-site]", e.message);
  }
}

/** Chame depois de gravar o conteúdo, com o de antes e o novo. Só acorda o robô se as notícias mudaram. */
function aoGravar(antes, depois) {
  if (assinatura(antes && antes.noticias) === assinatura(depois && depois.noticias)) return;
  if (relogio) clearTimeout(relogio);
  relogio = setTimeout(() => { relogio = null; rodarAgora(); }, ESPERA);
}

module.exports = { aoGravar, assinatura };
