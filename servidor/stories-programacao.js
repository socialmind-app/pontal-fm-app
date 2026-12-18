// =====================================================================
//  Pontal FM — Stories da programação (pedido da Lorrana em 18/12/2026)
//  Lê a grade do painel e, para cada programa que começa entre 6h e 21h,
//  manda um Story "Daqui a pouco no ar" para a Fila do Upost, agendado
//  para 15 minutos antes do programa. A arte é desenhada aqui (sem IA,
//  custo zero). Roda junto com o toque das 8h do Upost e agenda as
//  próximas 26 horas; nunca manda o mesmo programa/dia duas vezes.
// =====================================================================
"use strict";

const ANTES_MIN = 15;          // minutos antes do programa
const PRIMEIRA_HORA = 6;       // programas que começam a partir das 6h...
const ULTIMA_HORA = 21;        // ...e antes das 21h
const JANELA_H = 26;           // agenda o que sai nas próximas 26 horas
const CHAVE = "stories_enviados";
const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

let agora = () => new Date();

function paraMin(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m ? (+m[1]) * 60 + (+m[2]) : -1; }

/** Data (aaaa-mm-dd) e dia da semana em Brasília. */
function diaSP(d) {
  const data = d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const dia = new Date(data + "T12:00:00-03:00").getUTCDay();
  return { data, dia };
}

/** Os Stories que devem ser agendados agora: [{ id, programa, inicio, fim, quando }] */
const CORES = ["azul", "laranja", "branco"];

function planejar(grade, d) {
  const t0 = (d || agora()).getTime();
  const lista = [];
  for (const soma of [0, 1, 2]) {
    const { data, dia } = diaSP(new Date(t0 + soma * 864e5));
    const programas = (grade && (grade[DIAS[dia]] || grade.todos)) || [];
    const nDia = Math.floor(Date.parse(data + "T12:00:00Z") / 864e5);
    let ordem = 0;
    for (const p of programas) {
      const ini = paraMin(p.inicio);
      if (!p.programa || ini < PRIMEIRA_HORA * 60 || ini >= ULTIMA_HORA * 60) continue;
      const estilo = CORES[(nDia + ordem++) % CORES.length];
      const hh = String(Math.floor(ini / 60)).padStart(2, "0"), mm = String(ini % 60).padStart(2, "0");
      const quando = new Date(new Date(data + "T" + hh + ":" + mm + ":00-03:00").getTime() - ANTES_MIN * 60000);
      if (quando.getTime() < t0 + 8 * 60000 || quando.getTime() > t0 + JANELA_H * 36e5) continue;
      lista.push({ id: "st-" + data.replace(/-/g, "") + "-" + hh + mm, programa: String(p.programa).slice(0, 60), inicio: p.inicio, fim: p.fim, quando, estilo });
    }
  }
  return lista.sort((a, b) => a.quando - b.quando);
}

let rodando = false;

/** dep = { grade(), arte, upost, guardarFotos, base, lerConfig, gravarConfig } */
// refazer = troca a arte dos Stories que já estão agendados e ainda não saíram (ex.: mudou o modelo da arte)
async function rodar(dep, opcoes) {
  const refazer = Boolean(opcoes && opcoes.refazer);
  if (rodando) return { pulado: "já está rodando" };
  if (!dep.upost.ligado()) return { pulado: "Upost desligado" };
  rodando = true;
  try {
    const grade = await dep.grade();
    if (!grade) return { pulado: "sem programação" };
    let feitos = [];
    try { feitos = JSON.parse((await dep.lerConfig(CHAVE)) || "[]"); } catch (e) { feitos = []; }
    const novos = planejar(grade).filter(s => refazer ? feitos.includes(s.id) : !feitos.includes(s.id));
    const enviados = [], falhas = [];
    for (const s of novos) {
      try {
        const jpg = await dep.arte.gerarStory(s);
        const imagem = await dep.guardarFotos("data:image/jpeg;base64," + Buffer.from(jpg).toString("base64"), dep.base, { n: 0 });
        const r = await dep.upost.enviarStory({ id: s.id, imagem, quando: s.quando, legenda: "Story: daqui a pouco no ar, " + s.programa + " (" + s.inicio + ")", trocarArte: refazer });
        if (r.ok) { if (!refazer) feitos.push(s.id); enviados.push(s.id); } else falhas.push(s.id + " (" + r.status + ")");
      } catch (e) { falhas.push(s.id + " (" + e.message + ")"); }
    }
    await dep.gravarConfig(CHAVE, JSON.stringify(feitos.slice(-200)));
    if (enviados.length || falhas.length) console.log("[stories]", enviados.length, "agendados", falhas.length ? "| falhas: " + falhas.join(", ") : "");
    return { ok: true, agendados: enviados, falhas };
  } finally {
    rodando = false;
  }
}

module.exports = { rodar, planejar, _trocarAgora(f) { agora = f || (() => new Date()); } };
