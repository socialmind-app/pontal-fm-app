// =====================================================================
//  Pontal FM → Upost
//  Quando uma reportagem NOVA é publicada no painel, ela vai para a Fila
//  do Upost (login da Pontal) como RASCUNHO, já com a legenda e a foto.
//  Nada é postado sozinho: a Lorrana confere e aprova no Upost.
//
//  Só as reportagens da própria Pontal (as do painel). As notícias que o
//  robô acha em outros sites não vão.
//
//  Variável no Render (pontal-fm-servidor):
//    UPOST_FILA_CHAVE  a mesma chave colada no Upost (PONTAL_FILA_CHAVE)
//  Sem a chave, nada é enviado e o painel funciona igual.
// =====================================================================
"use strict";

const ENDERECO = process.env.UPOST_FILA_URL || "https://upost.com.br/api/fila/pontal";
const SITE = "https://pontalfmlinhares.com.br";
const CHAVE_ENVIADAS = "upost_enviadas";

let enviar = enviarDeVerdade; // trocado nos testes

function chave() { return String(process.env.UPOST_FILA_CHAVE || "").trim(); }
function ligado() { return !!chave() || enviar !== enviarDeVerdade; }

/** Legenda do post: título, resumo, onde ler, fonte e crédito da foto. Sem hashtags. */
function legenda(n) {
  const partes = [String(n.titulo || "").trim()];
  if (n.resumo) partes.push(String(n.resumo).trim());
  partes.push("Leia a reportagem completa no site e no app da Pontal FM. O link está na bio.");
  const rodape = [];
  if (n.fonte) rodape.push("Fonte: " + String(n.fonte).trim());
  const foto = /Foto:\s*([^\n]+)/i.exec(String(n.texto || ""));
  if (foto) rodape.push("Foto: " + foto[1].trim().replace(/\.$/, ""));
  if (rodape.length) partes.push(rodape.join("\n"));
  return partes.filter(Boolean).join("\n\n");
}

async function enviarDeVerdade(corpo) {
  const r = await fetch(ENDERECO, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + chave() },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(40000)
  });
  return { ok: r.ok, status: r.status };
}

/**
 * Chamado depois que o painel salva o conteúdo.
 * Na primeira vez só anota as reportagens que já existem (elas não vão),
 * para não encher a Fila com notícias antigas.
 */
async function aoSalvar(noticias, lerConfig, gravarConfig) {
  if (!ligado() || !Array.isArray(noticias)) return { enviadas: 0 };
  const validas = noticias.filter(n => n && typeof n.id === "string" && n.titulo && String(n.exemplo) !== "true");
  let ja = null;
  try { ja = JSON.parse((await lerConfig(CHAVE_ENVIADAS)) || "null"); } catch (e) { ja = null; }
  if (!Array.isArray(ja)) {
    await gravarConfig(CHAVE_ENVIADAS, JSON.stringify(validas.map(n => n.id)));
    return { enviadas: 0, primeiraVez: true };
  }
  const novas = validas.filter(n => !ja.includes(n.id)).slice(0, 5);
  let enviadas = 0;
  for (const n of novas) {
    try {
      const r = await enviar({
        id: n.id,
        legenda: legenda(n),
        imagem: n.imagem || "",
        link: SITE + "/n/" + n.id + ".html"
      });
      if (r.ok) { ja.push(n.id); enviadas++; }
      else console.error("[upost] a Fila recusou a reportagem", n.id, r.status);
    } catch (e) { console.error("[upost] não deu para enviar", n.id, e.message); }
  }
  if (enviadas) await gravarConfig(CHAVE_ENVIADAS, JSON.stringify(ja.slice(-500)));
  return { enviadas };
}

/** Anota que essa notícia não precisa ir para a Fila (já foi, ou é só do site). */
async function jaEnviada(id, lerConfig, gravarConfig) {
  let ja = null;
  try { ja = JSON.parse((await lerConfig(CHAVE_ENVIADAS)) || "null"); } catch (e) { ja = null; }
  if (Array.isArray(ja) && !ja.includes(id)) { ja.push(id); await gravarConfig(CHAVE_ENVIADAS, JSON.stringify(ja.slice(-500))); }
}

/**
 * Reportagem do dia (automática): vai com a ARTE pronta e AGENDADA (o Upost publica sozinho no horário).
 * Anota o id para o painel não mandar de novo como rascunho.
 */
async function enviarAgendada(n, arteUrl, quando, lerConfig, gravarConfig) {
  if (!ligado()) return { ok: false, status: 0 };
  const r = await enviar({
    id: n.id,
    legenda: legenda(n),
    imagem: arteUrl,
    link: SITE + "/n/" + n.id + ".html",
    agendarPara: quando.toISOString()
  });
  await jaEnviada(n.id, lerConfig, gravarConfig);
  if (!r.ok) console.error("[upost] a Fila recusou a reportagem do dia", n.id, r.status);
  return r;
}

/** Story da programação ("Daqui a pouco no ar"): vai com a arte, agendado. */
async function enviarStory(s) {
  if (!ligado()) return { ok: false, status: 0 };
  return enviar({ id: s.id, legenda: s.legenda, imagem: s.imagem, agendarPara: s.quando.toISOString(), tipo: "STORY", ...(s.trocarArte ? { trocarArte: true } : {}) });
}

/** Post da rádio planejado (arte pronta, agendado para o dia e hora do plano). */
async function enviarPost(s) {
  if (!ligado()) return { ok: false, status: 0 };
  return enviar({ id: s.id, legenda: s.legenda, imagem: s.imagem, link: SITE + "/", agendarPara: s.quando.toISOString(), origem: "radio" });
}

module.exports = { aoSalvar, jaEnviada, enviarAgendada, enviarStory, enviarPost, legenda, ligado, chave, _trocarEnviar: f => { enviar = f; } };
