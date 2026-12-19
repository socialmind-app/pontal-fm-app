// =====================================================================
//  Pontal FM — relatório de audiência para anunciantes (relatorio.html)
//  Abre de dois jeitos:
//    ?t=<chave>   link que a rádio manda para o anunciante (só totais)
//    sem chave    dentro do painel, com o login da equipe
//  Outros: &dias=7|30|90   &b=<banner> (só o anúncio daquela empresa)   &pdf=1
// =====================================================================
(function () {
  "use strict";
  var C = window.RADIO_CONFIG || {};
  var API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:3011" : String(C.api || "https://pontal-fm-servidor.onrender.com").replace(/\/+$/, "");
  var q = new URLSearchParams(location.search);
  var DIAS = [7, 30, 90].indexOf(+q.get("dias")) >= 0 ? +q.get("dias") : 30;
  var $ = function (id) { return document.getElementById(id); };
  var nf = new Intl.NumberFormat("pt-BR");
  var FUSO = "America/Sao_Paulo";
  var corpo = $("rlCorpo");

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function num(v, rotulo, destaque) { var d = el("div", "rl-num" + (destaque ? " destaque" : "")); d.appendChild(el("b", null, v)); d.appendChild(el("span", null, rotulo)); return d; }
  function secao(titulo, ajuda) { var s = el("section", "rl-sec"); s.appendChild(el("h2", null, titulo)); if (ajuda) s.appendChild(el("p", "rl-ajuda", ajuda)); corpo.appendChild(s); return s; }
  function grade(itens) { var g = el("div", "rl-nums"); itens.forEach(function (i) { if (i) g.appendChild(i); }); return g; }
  function dataBR(iso, comHora) {
    var o = { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" };
    if (comHora) { o.hour = "2-digit"; o.minute = "2-digit"; }
    return new Date(iso).toLocaleString("pt-BR", o).replace(",", " às");
  }
  function horaSP(ms) { return +new Intl.DateTimeFormat("en-US", { timeZone: FUSO, hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)); }

  // gráfico de barras simples (SVG), com rótulo embaixo de algumas barras
  function barras(titulo, dados, cor, rotular) {
    var box = el("div", "rl-grafico"); box.appendChild(el("h3", null, titulo));
    var W = 760, H = 170, base = 140, n = dados.length || 1, gap = 4, bw = (W - gap * (n - 1)) / n;
    var max = Math.max(1, Math.max.apply(null, dados.map(function (d) { return d.v; })));
    var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", titulo);
    dados.forEach(function (d, i) {
      var x = i * (bw + gap), hgt = Math.max(d.v > 0 ? 3 : 0, (d.v / max) * (base - 18));
      var r = document.createElementNS(NS, "rect");
      r.setAttribute("x", x); r.setAttribute("y", base - hgt); r.setAttribute("width", bw); r.setAttribute("height", hgt); r.setAttribute("rx", Math.min(4, bw / 3));
      r.setAttribute("fill", d.forte ? cor : cor + "66");
      var tt = document.createElementNS(NS, "title"); tt.textContent = d.l + ": " + nf.format(d.v); r.appendChild(tt);
      svg.appendChild(r);
      if (rotular(i, n)) {
        var t = document.createElementNS(NS, "text");
        t.setAttribute("x", x + bw / 2); t.setAttribute("y", H - 8); t.setAttribute("text-anchor", "middle");
        t.setAttribute("font-size", "13"); t.setAttribute("fill", "#6b7084"); t.textContent = d.l; svg.appendChild(t);
      }
    });
    box.appendChild(svg); return box;
  }

  // ---------- ouvintes da rádio ao vivo (o robô anota a cada 30 minutos) ----------
  function radio(hist) {
    var corte = Date.now() - DIAS * 86400000;
    var am = (hist || []).map(function (x) { return { t: x[0] * 1000, v: +x[1] || 0 }; }).filter(function (x) { return x.t > corte; });
    var s = secao("Rádio ao vivo", "Quantas pessoas ouvem a Pontal ao mesmo tempo, pela internet (site, app e outros aplicativos de rádio). Medido a cada 30 minutos, 24 horas por dia.");
    if (am.length < 6) { s.appendChild(el("p", "rl-vazio", "Ainda juntando as medições deste período. Volte a abrir este relatório em 1 ou 2 dias.")); return; }
    var soma = 0, pico = am[0], porHora = [];
    for (var i = 0; i < 24; i++) porHora.push([]);
    am.forEach(function (x) { soma += x.v; if (x.v > pico.v) pico = x; porHora[horaSP(x.t)].push(x.v); });
    var media = soma / am.length;
    var medias = porHora.map(function (a, h) { return { h: h, v: a.length ? a.reduce(function (t, y) { return t + y; }, 0) / a.length : 0 }; });
    var top = medias.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, 3).filter(function (x) { return x.v > 0; });
    var fmt1 = function (v) { return v < 10 ? v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : nf.format(Math.round(v)); };
    s.appendChild(grade([
      num(fmt1(media), "ouvintes ao mesmo tempo, em média", true),
      num(nf.format(pico.v), "recorde do período (" + dataBR(new Date(pico.t).toISOString(), true) + ")"),
      top.length ? num(top.map(function (x) { return x.h; }).sort(function (a, b) { return a - b; }).map(function (h) { return h + "h"; }).join(" · "), "horários com mais ouvintes") : null
    ]));
    var fortes = {}; top.forEach(function (x) { fortes[x.h] = 1; });
    s.appendChild(barras("Média de ouvintes por hora do dia", medias.map(function (x) { return { l: x.h + "h", v: Math.round(x.v * 10) / 10, forte: fortes[x.h] }; }), "#f26a10",
      function (i) { return i % 3 === 0; }));
  }

  function desenhar(R, hist) {
    corpo.innerHTML = "";
    var periodo = "Últimos " + R.dias + " dias";
    $("rlTitulo").textContent = R.anunciante ? "Relatório para " + R.anunciante : "Pontal FM Linhares";
    $("rlQuando").textContent = periodo + " · atualizado em " + dataBR(R.gerado, true);
    document.title = (R.anunciante ? R.anunciante + " · " : "") + "Relatório de audiência · Pontal FM";

    // anúncios primeiro quando o relatório é de uma empresa
    function anuncios() {
      var titulo = R.anunciante ? "Seu anúncio no site e no app" : "Anúncios no site e no app";
      var desde = R.bannersDesde ? "A contagem dos anúncios começou em " + dataBR(R.bannersDesde) + ". " : "";
      var s = secao(titulo, desde + "Conta quando pelo menos metade do anúncio aparece na tela de alguém, e cada toque no anúncio.");
      if (!R.banners.length) { s.appendChild(el("p", "rl-vazio", R.bannersDesde || R.anunciante ? "Ainda sem números para este período. Eles aparecem aqui assim que o anúncio for visto." : "A contagem dos anúncios acabou de começar. Os números aparecem aqui nos próximos dias.")); return; }
      if (R.anunciante) {
        var b = R.banners[0];
        s.appendChild(grade([
          num(nf.format(b.vezes), "vezes que o anúncio apareceu", true),
          num(nf.format(b.pessoas), "pessoas diferentes viram"),
          num(nf.format(b.cliques), b.cliques === 1 ? "toque no anúncio" : "toques no anúncio"),
          b.vezes ? num((b.cliques / b.vezes * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%", "das vezes, a pessoa tocou") : null
        ]));
        return;
      }
      var t = el("table", "rl-tabela"), th = el("tr");
      ["Anunciante", "Apareceu", "Pessoas", "Toques"].forEach(function (x, i) { th.appendChild(el("th", i ? "n" : null, x)); });
      var thead = el("thead"); thead.appendChild(th); t.appendChild(thead);
      var tb = el("tbody");
      R.banners.forEach(function (b) {
        var tr = el("tr"); tr.appendChild(el("td", null, b.anunciante));
        [b.vezes, b.pessoas, b.cliques].forEach(function (v, i) { var td = el("td", "n"); if (i === 0) td.appendChild(el("b", null, nf.format(v))); else td.textContent = nf.format(v); tr.appendChild(td); });
        tb.appendChild(tr);
      });
      t.appendChild(tb); s.appendChild(t);
    }
    if (R.anunciante) anuncios();

    radio(hist);

    var S = R.site, s2 = secao("Site e app", "Quem abriu o site pontalfmlinhares.com.br, o app da rádio ou uma reportagem da Pontal.");
    s2.appendChild(grade([
      num(nf.format(S.pessoas), "pessoas diferentes", true),
      num(nf.format(S.visualizacoes), "telas e páginas vistas"),
      num(nf.format(S.plays), "vezes que deram play na rádio"),
      num(nf.format(S.leituras), "leituras de reportagens")
    ]));
    if (S.porDia && S.porDia.length > 1) {
      var mapa = {}; S.porDia.forEach(function (d) { mapa[d.dia] = d.pessoas; });
      var dias = [], hoje = new Date();
      for (var i = Math.min(R.dias, 30) - 1; i >= 0; i--) {
        var d = new Date(hoje.getTime() - i * 86400000);
        var k = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
        dias.push({ l: k.slice(8) + "/" + k.slice(5, 7), v: mapa[k] || 0, forte: true });
      }
      s2.appendChild(barras("Pessoas por dia" + (R.dias > 30 ? " (últimos 30 dias)" : ""), dias, "#0b4fc4", function (i, n) { return n <= 7 || i % 5 === 0 || i === n - 1; }));
    }

    var s3 = secao("Comunidade da rádio", "Ouvintes que se cadastraram, recebem os avisos no celular e participam.");
    var insta = R.instagram && R.instagram.seguidores ? num(nf.format(R.instagram.seguidores), "seguidores no Instagram (em " + R.instagram.em.split("-").reverse().join("/") + ")", true) : null;
    s3.appendChild(grade([
      insta,
      num(nf.format(R.cadastrados), "ouvintes cadastrados no app" + (R.cadastradosNovos ? " (+" + nf.format(R.cadastradosNovos) + " no período)" : ""), !insta),
      num(nf.format(R.avisos), "celulares recebem os avisos da rádio"),
      num(nf.format(R.comentarios + R.recados), "comentários e recados no período"),
      num(nf.format(R.noticias), "reportagens publicadas pela Pontal")
    ]));

    if (R.lidas && R.lidas.length) {
      var s4 = secao("Reportagens mais lidas", null), ol = el("ol", "rl-lista");
      R.lidas.forEach(function (n) { var li = el("li"); li.appendChild(el("span", null, n.titulo)); li.appendChild(el("em", null, nf.format(n.leituras) + (n.leituras === 1 ? " leitura" : " leituras") + (n.ouviram ? " · " + nf.format(n.ouviram) + " ouviram a rádio" : ""))); ol.appendChild(li); });
      s4.appendChild(ol);
    }
    if (!R.anunciante) anuncios();
  }

  function carregar() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-dias]"), function (b) { b.classList.toggle("on", +b.dataset.dias === DIAS); });
    $("rlQuando").textContent = "Carregando os números…";
    var t = q.get("t"), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    var url = API + (t ? "/api/relatorio/publico?t=" + encodeURIComponent(t) + "&" : "/api/relatorio?") + "dias=" + DIAS + (q.get("b") ? "&b=" + encodeURIComponent(q.get("b")) : "");
    var pedido = fetch(url, { cache: "no-store", headers: !t && cr ? { Authorization: "Bearer " + cr } : {} })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || "Não deu para carregar."); return j; }); });
    var audiencia = fetch("dados/audiencia.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    Promise.all([pedido, audiencia]).then(function (x) {
      desenhar(x[0], x[1]);
      if (q.get("pdf") === "1") { q.delete("pdf"); history.replaceState(null, "", "?" + q.toString()); setTimeout(function () { window.print(); }, 600); }
    }).catch(function (e) {
      corpo.innerHTML = "";
      var msg = /fetch|network/i.test(e.message) ? "Sem conexão com o servidor da rádio agora. Tente de novo em 1 minuto." : (!t && !cr ? "Este link está incompleto. Peça o link do relatório à rádio." : e.message);
      $("rlQuando").textContent = "";
      corpo.appendChild(el("p", "rl-vazio rl-erro", msg));
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-dias]"), function (b) {
    b.addEventListener("click", function () { DIAS = +b.dataset.dias; q.set("dias", DIAS); history.replaceState(null, "", "?" + q.toString()); carregar(); });
  });
  $("rlPdf").addEventListener("click", function () { window.print(); });
  carregar();
})();
