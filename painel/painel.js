(function () {
  "use strict";

  var C = window.RADIO_CONFIG;
  var NUVEM = !!(window.PontalNuvem && window.PontalNuvem.ligada);   // salva direto no servidor
  var ORIGINAL = JSON.parse(JSON.stringify(window.RADIO_CONTEUDO));
  var K = loadConteudo();
  if (K && K.programacao && Array.isArray(K.programacao.todos)) C.programacao = K.programacao;

  // ===================================================================
  //  UTILITÁRIOS
  // ===================================================================
  var $ = function (id) { return document.getElementById(id); };
  var NS = "http://www.w3.org/2000/svg";
  var nf = new Intl.NumberFormat("pt-BR");
  var money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  var pct = function (v) { return nf.format(Math.round(v * 10) / 10) + "%"; };
  var MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function s(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]);
    });
    return n;
  }
  function icon(name) {
    var svg = s("svg", { class: "i" });
    var u = s("use", { href: "#i-" + name });
    svg.appendChild(u);
    return svg;
  }
  function tag(kind) {
    var m = { real: ["tag-real", "AO VIVO"], hist: ["tag-real", "REAL"], manual: ["tag-man", "VOCÊS PREENCHEM"], db: ["tag-demo", "AGUARDA BANCO"] }[kind] || ["tag-demo", String(kind).toUpperCase()];
    return h("span", { class: m[0], text: m[1] });
  }
  var toastTimer;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  // números de exemplo estáveis (sempre os mesmos)
  function rng(seed) { return function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; }

  // tooltip
  var tip = $("tooltip");
  function showTip(x, y, title, value) {
    tip.innerHTML = "";
    tip.appendChild(h("small", { text: title }));
    tip.appendChild(h("strong", { text: value }));
    tip.hidden = false;
    var w = tip.offsetWidth, hh = tip.offsetHeight;
    var left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2));
    var top = y - hh - 12 < 8 ? y + 16 : y - hh - 12;
    tip.style.left = left + "px"; tip.style.top = top + "px";
  }
  function hideTip() { tip.hidden = true; }

  // ===================================================================
  //  GRÁFICOS (SVG feitos à mão: linhas 2px, barras arredondadas, grade discreta)
  // ===================================================================
  function niceMax(v) {
    if (v <= 0) return 4;
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    var n = v / p;
    var step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
    return step * p;
  }

  function lineChart(box, o) {
    box.innerHTML = "";
    var vals = o.values;
    if (!vals.length) { box.appendChild(h("div", { class: "chart-empty", text: o.empty || "Sem dados ainda." })); return; }
    var W = 640, H = o.height || 220, L = 40, R = 12, T = 12, B = 26;
    var max = niceMax(Math.max.apply(null, vals.concat([o.minMax || 1])));
    var x = function (i) { return L + (vals.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (vals.length - 1)); };
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": o.aria || "" });
    for (var g = 0; g <= 4; g++) {
      var gv = max * g / 4, gy = y(gv);
      svg.appendChild(s("line", { class: g === 0 ? "baseline" : "gridline", x1: L, x2: W - R, y1: gy, y2: gy }));
      svg.appendChild(s("text", { class: "tick", x: L - 8, y: gy + 4, "text-anchor": "end", text: (o.fmtY || nf.format)(gv) }));
    }
    var every = Math.ceil(vals.length / (o.maxTicks || 8));
    o.labels.forEach(function (lb, i) {
      if (i % every !== 0 && i !== vals.length - 1) return;
      if (i !== vals.length - 1 && vals.length - 1 - i < every * .6) return;
      svg.appendChild(s("text", { class: "tick", x: x(i), y: H - 6, "text-anchor": i === 0 ? "start" : i === vals.length - 1 ? "end" : "middle", text: lb }));
    });
    var d = vals.map(function (v, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }).join(" ");
    var color = o.color || "var(--series-1)";
    svg.appendChild(s("path", { class: "area", d: d + " L" + x(vals.length - 1) + " " + y(0) + " L" + x(0) + " " + y(0) + " Z", fill: color }));
    svg.appendChild(s("path", { class: "line", d: d, stroke: color }));
    // último ponto marcado
    var li = vals.length - 1;
    svg.appendChild(s("circle", { class: "marker", cx: x(li), cy: y(vals[li]), r: 4.5, fill: color }));
    // camada de hover
    var cross = s("line", { class: "cross", y1: T, y2: H - B, visibility: "hidden" });
    var dot = s("circle", { class: "marker", r: 5, fill: color, visibility: "hidden" });
    svg.appendChild(cross); svg.appendChild(dot);
    var hit = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
    svg.appendChild(hit);
    function move(ev) {
      var rect = svg.getBoundingClientRect();
      var px = (ev.clientX - rect.left) * W / rect.width;
      var i = Math.max(0, Math.min(vals.length - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, vals.length - 1)))));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
      dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(vals[i])); dot.setAttribute("visibility", "visible");
      showTip(rect.left + x(i) * rect.width / W, rect.top + y(vals[i]) * rect.height / H, o.labels[i], (o.fmtV || nf.format)(vals[i]));
    }
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); hideTip(); });
    var wrap = h("div", { class: "chart" }); wrap.appendChild(svg); box.appendChild(wrap);
  }

  function barChart(box, o) {
    box.innerHTML = "";
    var vals = o.values;
    var W = 640, H = o.height || 220, L = 40, R = 8, T = 18, B = 26;
    var max = niceMax(Math.max.apply(null, vals));
    var slot = (W - L - R) / vals.length, gap = Math.max(2, slot * .22), bw = slot - gap;
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": o.aria || "" });
    for (var g = 0; g <= 4; g++) {
      var gv = max * g / 4;
      svg.appendChild(s("line", { class: g === 0 ? "baseline" : "gridline", x1: L, x2: W - R, y1: y(gv), y2: y(gv) }));
      svg.appendChild(s("text", { class: "tick", x: L - 8, y: y(gv) + 4, "text-anchor": "end", text: (o.fmtY || nf.format)(gv) }));
    }
    var every = Math.ceil(vals.length / (o.maxTicks || 12));
    var hi = o.highlight != null ? o.highlight : -1;
    vals.forEach(function (v, i) {
      var bx = L + i * slot + gap / 2, by = y(v), bh = Math.max(0, y(0) - by);
      var r = Math.min(4, bw / 2, bh);
      // topo arredondado, base reta na linha de base
      var d = "M" + bx + " " + y(0) + " V" + (by + r) + " Q" + bx + " " + by + " " + (bx + r) + " " + by +
        " H" + (bx + bw - r) + " Q" + (bx + bw) + " " + by + " " + (bx + bw) + " " + (by + r) + " V" + y(0) + " Z";
      var p = s("path", { class: "bar" + (i === hi ? " hl" : ""), d: d, fill: i === hi ? "var(--series-2)" : (o.color || "var(--series-1)") });
      svg.appendChild(p);
      if (i === hi) svg.appendChild(s("text", { class: "label", x: bx + bw / 2, y: by - 6, "text-anchor": "middle", text: (o.fmtV || nf.format)(v) }));
      if (i % every === 0) svg.appendChild(s("text", { class: "tick", x: bx + bw / 2, y: H - 6, "text-anchor": "middle", text: o.labels[i] }));
      // área de toque maior que a barra
      var hit = s("rect", { x: L + i * slot, y: T, width: slot, height: H - T - B, fill: "transparent" });
      hit.addEventListener("pointermove", function () {
        var rect = svg.getBoundingClientRect();
        p.classList.add("hl-hover");
        showTip(rect.left + (bx + bw / 2) * rect.width / W, rect.top + by * rect.height / H, o.tipLabels ? o.tipLabels[i] : o.labels[i], (o.fmtV || nf.format)(v));
      });
      hit.addEventListener("pointerleave", hideTip);
      svg.appendChild(hit);
    });
    var wrap = h("div", { class: "chart" }); wrap.appendChild(svg); box.appendChild(wrap);
  }

  function hbars(box, items, fmt) {
    box.innerHTML = "";
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }));
    var list = h("div", { class: "hbars" });
    items.forEach(function (it) {
      var fill = h("div", { class: "hb-fill" }); fill.style.width = (it.value / max * 100) + "%";
      list.appendChild(h("div", { class: "hbar" }, [
        h("span", { class: "hb-name", text: it.name }),
        h("span", { class: "hb-val", text: (fmt || nf.format)(it.value) }),
        h("div", { class: "hb-track" }, [fill])
      ]));
    });
    box.appendChild(list);
  }

  function heatmap(box, rows, cols, data, fmt) {
    box.innerHTML = "";
    var W = 640, L = 40, T = 4, cw = (W - L - 4) / cols.length, ch = 22, H = T + rows.length * ch + 22;
    var max = Math.max.apply(null, data.map(function (r) { return Math.max.apply(null, r); }));
    // rampa sequencial azul (claro = pouco, escuro sobre fundo escuro = muito -> usamos claro = muito)
    var ramp = ["#16204a", "#0f4a96", "#1757ac", "#1b64be", "#2370cd", "#338ced", "#519ced", "#84b9f3", "#b6d5f8"];
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Mapa de calor de audiência por dia e horário" });
    rows.forEach(function (rname, ri) {
      svg.appendChild(s("text", { class: "tick", x: L - 8, y: T + ri * ch + ch / 2 + 4, "text-anchor": "end", text: rname }));
      cols.forEach(function (cname, ci) {
        var v = data[ri][ci];
        var idx = Math.min(ramp.length - 1, Math.floor(v / max * (ramp.length - 1) + .0001));
        var cell = s("rect", { x: L + ci * cw + 1, y: T + ri * ch + 1, width: cw - 2, height: ch - 2, rx: 3, fill: ramp[idx] });
        cell.addEventListener("pointermove", function () {
          var rect = svg.getBoundingClientRect();
          showTip(rect.left + (L + ci * cw + cw / 2) * rect.width / W, rect.top + (T + ri * ch) * rect.height / H, rname + " · " + cname, fmt(v));
        });
        cell.addEventListener("pointerleave", hideTip);
        svg.appendChild(cell);
      });
    });
    cols.forEach(function (c, ci) {
      if (ci % 3 === 0) svg.appendChild(s("text", { class: "tick", x: L + ci * cw + cw / 2, y: H - 4, "text-anchor": "middle", text: c }));
    });
    var wrap = h("div", { class: "chart" }); wrap.appendChild(svg); box.appendChild(wrap);
    var lg = h("div", { class: "legend" }, [h("span", { text: "Menos" })]);
    ramp.forEach(function (c) { var i = h("i"); i.style.background = c; lg.appendChild(i); });
    lg.appendChild(h("span", { text: "Mais ouvintes" }));
    box.appendChild(lg);
  }

  function table(cols, rows) {
    var thead = h("tr", null, cols.map(function (c) { return h("th", { class: c.num ? "num" : null, text: c.label }); }));
    var tb = h("tbody", null, rows.map(function (r) {
      return h("tr", null, cols.map(function (c) {
        var v = r[c.key];
        var td = h("td", { class: c.num ? "num" : null });
        if (v instanceof Node) td.appendChild(v); else td.textContent = c.fmt ? c.fmt(v) : v;
        return td;
      }));
    }));
    return h("div", { class: "table-wrap" }, [h("table", null, [h("thead", null, [thead]), tb])]);
  }

  // cartão padrão com botão "Tabela" (acessibilidade: dado sempre legível sem cor)
  function card(o) {
    var body = h("div");
    var tools = h("div", { class: "card-tools" }, [o.kind ? tag(o.kind) : null]);
    var tbl = null;
    if (o.table) {
      tbl = h("div", { class: "data-table", hidden: "hidden" });
      tools.appendChild(h("button", {
        class: "btn btn-sm btn-icon", type: "button", title: "Ver como tabela", "aria-label": "Ver como tabela",
        onclick: function () {
          if (tbl.hidden) { tbl.innerHTML = ""; tbl.appendChild(o.table()); tbl.hidden = false; } else tbl.hidden = true;
        }
      }, [icon("table")]));
    }
    var c = h("section", { class: "card span-" + (o.span || 6) }, [
      h("div", { class: "card-head" }, [h("div", null, [h("h2", { text: o.title }), o.desc ? h("p", { text: o.desc }) : null]), tools]),
      body, tbl
    ]);
    if (o.render) o.render(body);
    return { el: c, body: body };
  }

  function kpi(o) {
    var val = h("div", { class: "k-value", text: o.value });
    var foot = h("div", { class: "k-foot" });
    if (o.foot) foot.appendChild(typeof o.foot === "string" ? document.createTextNode(o.foot) : o.foot);
    var c = h("section", { class: "card kpi span-3" }, [
      h("div", { class: "k-label" }, [h("span", { text: o.label }), o.kind ? tag(o.kind) : null]), val, foot
    ]);
    return { el: c, val: val, foot: foot };
  }
  function delta(v, suffix) {
    return h("span", null, [h("span", { class: v >= 0 ? "delta-up" : "delta-down", text: (v >= 0 ? "▲ " : "▼ ") + pct(Math.abs(v)) }), " " + (suffix || "vs. mês anterior")]);
  }
  function statusBadge(st) {
    var map = { pago: ["st-good", "check", "Pago"], pendente: ["st-warn", "clock", "Pendente"], atrasado: ["st-crit", "alert", "Atrasado"],
      ativa: ["st-good", "check", "Ativa"], agendada: ["st-warn", "clock", "Agendada"], encerrada: ["st-off", "check", "Encerrada"],
      enviada: ["st-good", "check", "Enviada"],
      ok: ["st-good", "check", "OK"], atencao: ["st-warn", "alert", "Atenção"], falha: ["st-crit", "alert", "Falha"] };
    var m = map[st] || ["st-off", "clock", st];
    return h("span", { class: "status " + m[0] }, [icon(m[1]), m[2]]);
  }

  // ===================================================================
  //  HISTÓRICO REAL DE AUDIÊNCIA
  //  Vem de dois lugares: dados/audiencia.json (um robô no GitHub anota
  //  quantos ouvintes há a cada ~30 min, 24h por dia) + as leituras feitas
  //  enquanto este painel está aberto.
  // ===================================================================
  var DIAS_GRADE = ["segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo"];
  function gradeDo(dow) { return C.programacao[DIAS_GRADE[dow]] || C.programacao.todos || []; }
  var programas = [];
  Object.keys(C.programacao).forEach(function (k) {
    (C.programacao[k] || []).forEach(function (p) { if (programas.indexOf(p.programa) < 0) programas.push(p.programa); });
  });
  var dias = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  var horas = []; for (var hh = 0; hh < 24; hh++) horas.push(hh + "h");
  var historico = [];
  var SLOT = 30 * 60000;
  var fmtParts = new Intl.DateTimeFormat("en-GB", { timeZone: C.fuso || "America/Sao_Paulo", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" });
  var WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  function partes(t) {
    var o = {}; fmtParts.formatToParts(new Date(t)).forEach(function (p) { o[p.type] = p.value; });
    return { h: +o.hour % 24, min: +o.minute, dow: WD[o.weekday], mes: o.year + "-" + o.month, dia: o.year + "-" + o.month + "-" + o.day };
  }
  function programaDe(pt) {
    var hm = String(pt.h).padStart(2, "0") + ":" + String(pt.min).padStart(2, "0");
    var p = gradeDo(pt.dow).filter(function (x) { return hm >= x.inicio && hm < x.fim; })[0];
    return p ? p.programa : null;
  }
  // média por intervalo de 30 min (as leituras de 10 em 10 s do painel não pesam mais que as do robô)
  function slots() {
    var m = {};
    historico.concat(samples).forEach(function (x) { var k = Math.floor(x.t / SLOT); (m[k] = m[k] || []).push(x.v); });
    return Object.keys(m).map(function (k) { return { t: +k * SLOT + SLOT / 2, v: media(m[k]) }; })
      .sort(function (a, b) { return a.t - b.t; });
  }
  function media(a) { return a.length ? a.reduce(function (s2, v) { return s2 + v; }, 0) / a.length : 0; }
  function um(v) { return Math.round(v * 10) / 10; }
  function analise() {
    var S = slots(), corte = Date.now() - 30 * 86400000;
    var rec = S.filter(function (x) { return x.t > corte; });
    var porHoraL = horas.map(function () { return []; });
    var heatL = dias.map(function () { return horas.map(function () { return []; }); });
    var progL = {}, mesL = {}, diasSet = {};
    rec.forEach(function (x) {
      var p = partes(x.t);
      porHoraL[p.h].push(x.v); heatL[p.dow][p.h].push(x.v);
      var pr = programaDe(p); if (pr) (progL[pr] = progL[pr] || []).push(x.v);
      diasSet[p.dia] = 1;
    });
    S.forEach(function (x) { var p = partes(x.t); (mesL[p.mes] = mesL[p.mes] || []).push(x.v); });
    var meses = Object.keys(mesL).sort().slice(-12);
    return {
      n: rec.length, dias: Object.keys(diasSet).length,
      desde: S.length ? new Date(S[0].t) : null,
      mediaGeral: um(media(rec.map(function (x) { return x.v; }))),
      porHora: porHoraL.map(function (a) { return um(media(a)); }),
      temHora: porHoraL.map(function (a) { return a.length > 0; }),
      heat: heatL.map(function (r) { return r.map(function (a) { return um(media(a)); }); }),
      programas: Object.keys(progL).map(function (k) { return { name: k, value: um(media(progL[k])) }; }).sort(function (a, b) { return b.value - a.value; }),
      meses: meses.map(function (k) { var pp = k.split("-"); return { label: MESES[+pp[1] - 1] + "/" + pp[0].slice(2), v: um(media(mesL[k])) }; })
    };
  }
  function carregarHistorico() {
    return fetch("../dados/audiencia.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : []; })
      .then(function (d) { historico = (d || []).map(function (x) { return { t: x[0] * 1000, v: x[1] }; }); })
      .catch(function () { historico = []; });
  }
  function semDados(b, msg) {
    b.appendChild(h("div", { class: "empty-state" }, [icon("clock"), h("p", { text: msg })]));
  }
  var MSG_HIST = "Ainda juntando dados. O robô da rádio anota quantas pessoas estão ouvindo a cada 30 minutos, 24 horas por dia. Em 1 ou 2 dias este gráfico começa a aparecer.";
  var MSG_BANCO = "Ainda sem dados. Este número depende do banco de dados de ouvintes (cadastro pelo app), que é a próxima etapa do projeto.";
  // ===================================================================
  //  DADOS REAIS: servidor Shoutcast da rádio
  // ===================================================================
  var live = { stats: null, ok: null };
  var SAMPLES_KEY = "pontal-painel-amostras";
  var samples = (function () { try { return JSON.parse(localStorage.getItem(SAMPLES_KEY) || "[]"); } catch (e) { return []; } })();
  var liveHooks = [];

  function jsonp(url) {
    return new Promise(function (resolve, reject) {
      var cb = "__painel_" + Date.now() + "_" + Math.floor(Math.random() * 1e4);
      var sc = document.createElement("script");
      var t = setTimeout(function () { done(); reject(new Error("timeout")); }, 8000);
      function done() { window[cb] = function () {}; setTimeout(function () { delete window[cb]; }, 60000); sc.remove(); clearTimeout(t); }
      window[cb] = function (d) { done(); resolve(d); };
      sc.onerror = function () { done(); reject(new Error("erro")); };
      sc.src = url + (url.indexOf("?") > -1 ? "&" : "?") + "callback=" + cb;
      document.head.appendChild(sc);
    });
  }
  function pollLive() {
    jsonp(C.metadados).then(function (d) {
      live.stats = d; live.ok = true;
      samples.push({ t: Date.now(), v: d.currentlisteners || 0 });
      var cutoff = Date.now() - 24 * 3600000;
      samples = samples.filter(function (x) { return x.t > cutoff; }).slice(-3000);
      try { localStorage.setItem(SAMPLES_KEY, JSON.stringify(samples)); } catch (e) { /* cheio */ }
    }).catch(function () { live.ok = false; }).then(function () {
      var chip = $("liveChip");
      chip.className = "live-chip " + (live.ok ? "on" : "off");
      $("liveChipTxt").textContent = live.ok
        ? (live.stats.currentlisteners + " ouvindo agora · atualizado " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }))
        : "Servidor da rádio sem resposta";
      liveHooks.forEach(function (fn) { fn(); });
      setTimeout(pollLive, 10000);
    });
  }
  function mmss(sec) {
    sec = Math.round(sec || 0);
    var hrs = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60;
    return hrs ? hrs + "h" + String(m).padStart(2, "0") : m + "min " + String(s2).padStart(2, "0") + "s";
  }
  function uptime(sec) {
    var d = Math.floor(sec / 86400), hrs = Math.floor(sec % 86400 / 3600);
    return d ? d + " dias e " + hrs + "h" : hrs + "h" + String(Math.floor(sec % 3600 / 60)).padStart(2, "0");
  }

  // ===================================================================
  //  PÁGINAS
  // ===================================================================
  var PAGES = {};
  var SUBS = {
    geral: "Resumo da rádio em tempo real e indicadores do mês",
    audiencia: "Quando e onde a Pontal é mais ouvida",
    ouvintes: "Cadastros, retorno e comportamento dos ouvintes",
    anunciantes: "Grupo financeiro: contratos, pagamentos e desempenho",
    publicidade: "Banners, ofertas, patrocínios e anúncios em áudio do app",
    site: "Notícias, eventos, recados, podcasts, equipe e o texto Sobre",
    notificacoes: "Avisos enviados para o celular dos ouvintes",
    sorteios: "Sorteio em andamento, participantes e ganhadores",
    campanhas: "Campanhas promocionais e metas",
    teste: "Confere se a transmissão está chegando bem aos ouvintes"
  };
  var TITLES = {
    geral: "Visão geral", audiencia: "Audiência", ouvintes: "Ouvintes", anunciantes: "Anunciantes & financeiro",
    publicidade: "Publicidade", site: "Conteúdo do site", notificacoes: "Notificações", sorteios: "Sorteios", campanhas: "Campanhas", teste: "Teste de escuta"
  };

  // ---------- VISÃO GERAL ----------
  PAGES.geral = function (g) {
    var k1 = kpi({ label: "Ouvintes agora", kind: "real", value: "—", foot: "Conectados neste momento" });
    var k2 = kpi({ label: "Pico de ouvintes", kind: "real", value: "—", foot: "Desde que o servidor ligou" });
    var k3 = kpi({ label: "Tempo médio de escuta", kind: "real", value: "—", foot: "Por ouvinte conectado" });
    var k4 = kpi({ label: "Ouvintes únicos", kind: "real", value: "—", foot: "Aparelhos diferentes agora" });
    [k1, k2, k3, k4].forEach(function (k) { g.appendChild(k.el); });
    visitasDoSite(g);
    liveHooks.push(function () {
      if (!live.stats) return;
      k1.val.textContent = nf.format(live.stats.currentlisteners);
      k2.val.textContent = nf.format(live.stats.peaklisteners);
      k3.val.textContent = mmss(live.stats.averagetime);
      k4.val.textContent = nf.format(live.stats.uniquelisteners);
    });

    var A = analise();
    var temHist = A.n >= 6;
    var pico = A.porHora.indexOf(Math.max.apply(null, A.porHora));
    var cres = A.meses.length >= 2 && A.meses[A.meses.length - 2].v ? (A.meses[A.meses.length - 1].v / A.meses[A.meses.length - 2].v - 1) * 100 : null;
    g.appendChild(kpi({ label: "Média de ouvintes", kind: "hist", value: temHist ? nf.format(A.mediaGeral) : "—", foot: temHist ? "Últimos 30 dias · " + A.dias + (A.dias === 1 ? " dia" : " dias") + " de dados" : "Juntando dados…" }).el);
    g.appendChild(kpi({ label: "Horário de pico", kind: "hist", value: temHist ? pico + "h às " + (pico + 1) + "h" : "—", foot: temHist ? nf.format(A.porHora[pico]) + " ouvintes em média" : "Juntando dados…" }).el);
    g.appendChild(kpi({ label: "Programa mais ouvido", kind: "hist", value: temHist && A.programas[0] ? A.programas[0].name : "—", foot: temHist && A.programas[0] ? nf.format(A.programas[0].value) + " ouvintes em média" : "Juntando dados…" }).el);
    g.appendChild(kpi({ label: "Crescimento mensal", kind: "hist", value: cres == null ? "—" : (cres >= 0 ? "+" : "") + pct(cres), foot: cres == null ? "Aparece a partir do 2º mês" : "Média de ouvintes vs. mês anterior" }).el);

    var liveCard = card({
      title: "Ouvintes simultâneos", desc: "Atualiza a cada 10 segundos enquanto o painel está aberto · últimas 2 horas", kind: "real", span: 8,
      table: function () {
        return table([{ key: "h", label: "Horário" }, { key: "v", label: "Ouvintes", num: true }],
          samples.slice(-30).reverse().map(function (x) { return { h: new Date(x.t).toLocaleTimeString("pt-BR"), v: x.v }; }));
      }
    });
    function drawLive() {
      var win = samples.filter(function (x) { return x.t > Date.now() - 2 * 3600000; });
      lineChart(liveCard.body, {
        values: win.map(function (x) { return x.v; }),
        labels: win.map(function (x) { return new Date(x.t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); }),
        minMax: 4, fmtV: function (v) { return nf.format(v) + " ouvintes"; },
        empty: "Coletando os primeiros dados do servidor…", aria: "Ouvintes simultâneos nas últimas 2 horas"
      });
    }
    liveHooks.push(drawLive);
    g.appendChild(liveCard.el);

    g.appendChild(card({
      title: "Horários de maior audiência", desc: "Média de ouvintes nos últimos 30 dias", kind: "hist", span: 4,
      render: function (b) {
        if (!temHist) return semDados(b, MSG_HIST);
        var top = A.porHora.map(function (v, i) { return { name: i + "h às " + (i + 1) + "h", value: v, ok: A.temHora[i] }; })
          .filter(function (x) { return x.ok; }).sort(function (a, c) { return c.value - a.value; }).slice(0, 5);
        hbars(b, top, function (v) { return nf.format(v) + " ouvintes"; });
      }
    }).el);

    g.appendChild(card({
      title: "Audiência média por horário", desc: "Ouvintes simultâneos em média, por hora do dia · últimos 30 dias", kind: "hist", span: 12,
      render: function (b) {
        if (!temHist) return semDados(b, MSG_HIST);
        barChart(b, { values: A.porHora, labels: horas, highlight: pico, maxTicks: 12, fmtV: function (v) { return nf.format(v) + " ouvintes"; },
          tipLabels: horas.map(function (x, i) { return i + "h às " + (i + 1) + "h"; }), aria: "Audiência média por horário" });
      },
      table: function () { return table([{ key: "h", label: "Hora" }, { key: "v", label: "Ouvintes", num: true }], A.porHora.map(function (v, i) { return { h: i + "h", v: A.temHora[i] ? v : "—" }; })); }
    }).el);

    g.appendChild(card({
      title: "Crescimento mensal", desc: "Média de ouvintes simultâneos por mês", kind: "hist", span: 6,
      render: function (b) {
        if (A.meses.length < 2) return semDados(b, "O gráfico de crescimento aparece a partir do segundo mês de dados" + (A.desde ? " (dados desde " + A.desde.toLocaleDateString("pt-BR") + ")." : "."));
        lineChart(b, { values: A.meses.map(function (m) { return m.v; }), labels: A.meses.map(function (m) { return m.label; }), maxTicks: 12, fmtV: function (v) { return nf.format(v) + " ouvintes"; } });
      },
      table: function () { return table([{ key: "m", label: "Mês" }, { key: "v", label: "Média de ouvintes", num: true }], A.meses.map(function (m) { return { m: m.label, v: m.v }; })); }
    }).el);
    g.appendChild(card({
      title: "Programas mais ouvidos", desc: "Média de ouvintes simultâneos durante o programa", kind: "hist", span: 6,
      render: function (b) { if (!temHist) return semDados(b, MSG_HIST); hbars(b, A.programas.slice(0, 6), function (v) { return nf.format(v) + " ouvintes"; }); }
    }).el);
  };

  // ---------- VISITAS DO SITE (pontalfmlinhares.com.br) ----------
  function visitasDoSite(g) {
    var API = String(C.api || "").replace(/\/+$/, "");
    var cracha = "";
    try { cracha = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    if (!API || !cracha) return;
    var v1 = kpi({ label: "No site agora", kind: "real", value: "—", foot: "Carregando…" });
    var v2 = kpi({ label: "Visitantes hoje", kind: "real", value: "—", foot: "Carregando…" });
    var v3 = kpi({ label: "Páginas vistas hoje", kind: "real", value: "—", foot: "Carregando…" });
    var v4 = kpi({ label: "Plays hoje", kind: "real", value: "—", foot: "Carregando…" });
    [v1, v2, v3, v4].forEach(function (k) { g.appendChild(k.el); });
    var semana = card({ title: "Visitantes do site na semana", desc: "Pessoas diferentes por dia no site e no app", kind: "real", span: 8 });
    var paginas = card({ title: "Páginas mais vistas hoje", desc: "O que as pessoas mais abrem", kind: "real", span: 4 });
    g.appendChild(semana.el); g.appendChild(paginas.el);
    semana.body.appendChild(h("p", { class: "muted", text: "Carregando…" }));

    var n = function (x) { return typeof x === "number" ? x : 0; };
    function desenhar(d) {
      var N = d.novo || {};
      v1.val.textContent = nf.format(n(N.online)); v1.foot.textContent = "Com o site ou o app aberto agora";
      v2.val.textContent = nf.format(n(N.visitantes)); v2.foot.textContent = "Pessoas diferentes que entraram hoje";
      v3.val.textContent = nf.format(n(N.visualizacoes)); v3.foot.textContent = "Telas abertas hoje";
      v4.val.textContent = nf.format(n(N.plays)); v4.foot.textContent = "Vezes que deram play na rádio";

      var base = new Date((d.hoje || new Date().toISOString().slice(0, 10)) + "T12:00:00");
      var mapa = {};
      (N.semana || []).forEach(function (x) { mapa[x.dia] = x.visitantes; });
      var linhas = [];
      for (var i = 6; i >= 0; i--) {
        var dt = new Date(base.getTime() - i * 864e5);
        var k = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
        linhas.push({ label: dt.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit" }).replace(".", ""),
          longo: dt.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }), v: n(mapa[k]) });
      }
      semana.body.innerHTML = "";
      barChart(semana.body, {
        values: linhas.map(function (l) { return l.v; }), labels: linhas.map(function (l) { return l.label; }),
        tipLabels: linhas.map(function (l) { return l.longo; }),
        highlight: 6, fmtV: function (v) { return nf.format(v) + " visitantes"; }, aria: "Visitantes do site por dia na última semana"
      });
      semana.body.appendChild(table([{ key: "d", label: "Dia" }, { key: "v", label: "Visitantes", num: true }],
        linhas.slice().reverse().map(function (l) { return { d: l.longo, v: l.v }; })));

      var nomes = { "/": "Página inicial", "/app": "App" };
      var lista = (N.paginas || []).map(function (p) {
        return { name: nomes[p.p] || p.p.replace(/^\/(tela|app)\//, "Tela: "), value: p.n };
      });
      paginas.body.innerHTML = "";
      if (!lista.length) semDados(paginas.body, "Ninguém abriu o site hoje ainda.");
      else hbars(paginas.body, lista.slice(0, 8), function (v) { return nf.format(v) + (v === 1 ? " vez" : " vezes"); });
    }
    function buscar(primeira) {
      if (!primeira && !v1.el.isConnected) return clearInterval(timer);
      fetch(API + "/api/estatisticas", { headers: { Authorization: "Bearer " + cracha }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(desenhar)
        .catch(function () {
          [v1, v2, v3, v4].forEach(function (k) { if (k.val.textContent === "—") k.foot.textContent = "Não deu para carregar agora."; });
        });
    }
    var timer = setInterval(buscar, 120000);
    buscar(true);   // a tela ainda está sendo montada: busca já, sem conferir
  }

  // ---------- AUDIÊNCIA ----------
  PAGES.audiencia = function (g) {
    var A = analise();
    var temHist = A.n >= 6;
    g.appendChild(card({
      title: "Mapa de audiência da semana", desc: "Cada quadrado é uma hora; quanto mais claro, mais ouvintes · últimos 30 dias", kind: "hist", span: 12,
      render: function (b) { if (!temHist) return semDados(b, MSG_HIST); heatmap(b, dias, horas, A.heat, function (v) { return nf.format(v) + " ouvintes em média"; }); },
      table: function () {
        var cols = [{ key: "d", label: "Dia" }].concat(horas.map(function (x, i) { return { key: "h" + i, label: x, num: true }; }));
        return table(cols, dias.map(function (d, di) { var r = { d: d }; A.heat[di].forEach(function (v, i) { r["h" + i] = v; }); return r; }));
      }
    }).el);
    g.appendChild(card({
      title: "Programas mais ouvidos", desc: "Média de ouvintes simultâneos", kind: "hist", span: 6,
      render: function (b) { if (!temHist) return semDados(b, MSG_HIST); hbars(b, A.programas, function (v) { return nf.format(v) + " ouvintes"; }); }
    }).el);
    g.appendChild(card({
      title: "Locutores mais populares", desc: "Média de ouvintes durante o programa de cada locutor", kind: "hist", span: 6,
      render: function (b) {
        var eq = (K.equipe || []).filter(function (m) { return m.programa; });
        if (!eq.length) return semDados(b, "Cadastre a equipe em “Conteúdo do site”, com o programa de cada locutor, para ver este ranking.");
        if (!temHist) return semDados(b, MSG_HIST);
        var vals = {}; A.programas.forEach(function (p) { vals[p.name] = p.value; });
        var list = eq.filter(function (m) { return vals[m.programa] != null; })
          .map(function (m) { return { name: m.nome + " · " + m.programa, value: vals[m.programa] }; })
          .sort(function (a, c) { return c.value - a.value; });
        if (!list.length) return semDados(b, "Os programas da equipe ainda não têm dados de audiência.");
        hbars(b, list, function (v) { return nf.format(v) + " ouvintes"; });
      }
    }).el);
    g.appendChild(card({
      title: "Cidades dos ouvintes", desc: "Ouvintes por cidade", kind: "db", span: 6,
      render: function (b) { semDados(b, MSG_BANCO); }
    }).el);
    g.appendChild(card({
      title: "De onde vêm estes números", kind: "hist", span: 6,
      render: function (b) {
        b.appendChild(table([{ key: "a", label: "Item" }, { key: "b", label: "Valor", num: true }], [
          { a: "Dados desde", b: A.desde ? A.desde.toLocaleDateString("pt-BR") : "—" },
          { a: "Dias com dados (últimos 30)", b: nf.format(A.dias) },
          { a: "Leituras de meia em meia hora", b: nf.format(A.n) },
          { a: "Fonte", b: "Servidor da rádio" }
        ]));
      }
    }).el);
  };

  // ---------- OUVINTES ----------
  PAGES.ouvintes = function (g) {
    ["Cadastrados", "Novos cadastros no mês", "Retorno em 7 dias", "Retorno em 30 dias"].forEach(function (l) {
      g.appendChild(kpi({ label: l, kind: "db", value: "—", foot: "Aguardando o banco de dados" }).el);
    });
    g.appendChild(card({
      title: "Como esses números vão funcionar", kind: "db", span: 12,
      render: function (b) {
        b.appendChild(h("p", { class: "sub", style: "line-height:1.6", text: "Quando o banco de dados for ligado, cada ouvinte que se cadastrar no app aparece aqui com nome, cidade e data. Também passam a ser contados: quantos voltam a ouvir na semana e no mês, de quais cidades e por qual aparelho (Android, iPhone ou computador). Nada aqui é inventado: enquanto o banco não estiver ligado, estes números ficam em branco." }));
      }
    }).el);
    ["Novos cadastros por mês", "Taxa de retorno", "Últimos cadastros", "Como ouvem"].forEach(function (t) {
      g.appendChild(card({ title: t, kind: "db", span: 6, render: function (b) { semDados(b, MSG_BANCO); } }).el);
    });
  };

  // ---------- ANUNCIANTES & FINANCEIRO ----------
  var ANUN_KEY = "pontal-painel-anunciantes";
  var PLANOS = ["Banner no app", "Spot em áudio", "Patrocínio de programa", "Oferta exclusiva", "Sorteio", "Pacote completo"];
  function anunciantes() { try { return JSON.parse(localStorage.getItem(ANUN_KEY) || "[]"); } catch (e) { return []; } }
  function salvarAnunciantes(a) { localStorage.setItem(ANUN_KEY, JSON.stringify(a)); }
  PAGES.anunciantes = function (g) {
    var A = anunciantes();
    var soma = function (l) { return l.reduce(function (t, a) { return t + (+a.valor || 0); }, 0); };
    var receber = A.filter(function (a) { return a.status !== "pago"; });
    var atras = A.filter(function (a) { return a.status === "atrasado"; });
    g.appendChild(kpi({ label: "Receita contratada / mês", kind: "manual", value: money.format(soma(A)), foot: A.length + (A.length === 1 ? " anunciante" : " anunciantes") }).el);
    g.appendChild(kpi({ label: "Já recebido", kind: "manual", value: money.format(soma(A) - soma(receber)), foot: "Marcados como pagos" }).el);
    g.appendChild(kpi({ label: "A receber", kind: "manual", value: money.format(soma(receber)), foot: "Pendentes e atrasados" }).el);
    g.appendChild(kpi({ label: "Em atraso", kind: "manual", value: money.format(soma(atras)), foot: atras.map(function (a) { return a.empresa; }).join(", ") || "Nenhum" }).el);

    var tc = card({ title: "Contratos e pagamentos", desc: "Empresas locais que pagam para divulgar no app e na rádio · " + (NUVEM ? "fica salvo no banco da rádio" : "fica salvo neste navegador"), kind: "manual", span: 12 });
    if (!A.length) semDados(tc.body, "Nenhum anunciante cadastrado ainda. Use o formulário abaixo para adicionar o primeiro.");
    else {
      tc.body.appendChild(table([
        { key: "empresa", label: "Empresa" }, { key: "plano", label: "Plano" }, { key: "contato", label: "WhatsApp" },
        { key: "valor", label: "Valor/mês", num: true, fmt: money.format }, { key: "venc", label: "Vence dia", num: true },
        { key: "st", label: "Pagamento" }, { key: "x", label: "" }
      ], A.map(function (a, i) {
        var sel = h("select", { "aria-label": "Situação do pagamento de " + a.empresa }, [["pago", "Pago"], ["pendente", "Pendente"], ["atrasado", "Atrasado"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
        sel.value = a.status || "pendente";
        sel.addEventListener("change", function () { A[i].status = sel.value; salvarAnunciantes(A); renderPage("anunciantes"); });
        var del = h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover " + a.empresa, onclick: function () {
          if (!confirm("Remover " + a.empresa + "?")) return; A.splice(i, 1); salvarAnunciantes(A); renderPage("anunciantes");
        } }, [icon("trash")]);
        var ed = botaoEditar(function () { editarAnunciante(i); });
        return { empresa: a.empresa, plano: a.plano, contato: a.contato || "—", valor: +a.valor || 0, venc: a.venc || "—", st: h("span", { class: "row-status" }, [statusBadge(sel.value), sel]), x: h("span", { class: "ordem" }, [ed, del]) };
      })));
      tc.body.appendChild(h("div", { class: "form-actions", style: "margin-top:12px" }, [h("button", { class: "btn", type: "button", onclick: function () {
        if (!confirm("Começar um novo mês? Todos voltam para “Pendente”.")) return;
        A.forEach(function (a) { a.status = "pendente"; }); salvarAnunciantes(A); renderPage("anunciantes");
      } }, ["Novo mês: marcar todos como pendente"])]));
    }
    g.appendChild(tc.el);

    var fc = card({ title: "Novo anunciante", span: 7 });
    var f = h("form", { class: "form" }, [
      field("Empresa", "empresa"),
      h("div", { class: "row2" }, [
        h("label", null, ["Plano", h("select", { name: "plano" }, PLANOS.map(function (p) { return h("option", { text: p }); }))]),
        field("WhatsApp do contato", "contato", "", "tel", "27 99999-9999")
      ]),
      h("div", { class: "row2" }, [field("Valor por mês (R$)", "valor", "", "number", "500"), field("Vence todo dia", "venc", "10", "number")]),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("plus"), "Adicionar anunciante"])])
    ]);
    var editando = -1;
    var botaoForm = f.querySelector("button[type=submit]");
    function editarAnunciante(i) {
      var a = A[i]; editando = i;
      ["empresa", "plano", "contato", "valor", "venc"].forEach(function (k) { if (f.elements[k]) f.elements[k].value = a[k] == null ? "" : a[k]; });
      fc.el.querySelector(".card-head h2").textContent = "Editar " + a.empresa;
      botaoForm.lastChild.textContent = "Salvar alterações";
      fc.el.scrollIntoView({ behavior: "smooth", block: "start" });
      f.elements.empresa.focus();
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault(); var v = formData(f);
      if (!v.empresa || !v.valor) { toast("Preencha a empresa e o valor."); return; }
      if (editando >= 0) {
        Object.assign(A[editando], { empresa: v.empresa, plano: v.plano, contato: v.contato, valor: +v.valor, venc: v.venc });
        salvarAnunciantes(A); renderPage("anunciantes"); toast("Alterações salvas."); return;
      }
      A.push({ empresa: v.empresa, plano: v.plano, contato: v.contato, valor: +v.valor, venc: v.venc, status: "pendente" });
      salvarAnunciantes(A); renderPage("anunciantes"); toast("Anunciante adicionado.");
    });
    fc.body.appendChild(f);
    g.appendChild(fc.el);
    g.appendChild(card({
      title: "Desempenho dos anúncios", desc: "Cliques em banners, ofertas e cupons", kind: "db", span: 5,
      render: function (b) { semDados(b, "Os cliques em banners e ofertas passam a ser contados quando o banco de dados for ligado. Assim você mostra ao anunciante quantas pessoas viram e clicaram."); }
    }).el);
  };

  // ---------- PUBLICIDADE (edita o conteúdo do app) ----------
  // valores que aparecem em cada opção da tela "Anuncie" do app
  var OPCOES_ANUNCIO = [
    { id: "banner", texto: "Uma imagem da sua empresa que passa no carrossel da tela inicial do app e do site da Pontal. Quem toca no banner vai direto para o seu WhatsApp, Instagram ou site.", nome: "Banner no site e no app", preco: "R$ 80 por mês", itens: "Fica no ar o mês inteiro, 24 horas por dia\nAparece para quem ouve a rádio pelo celular e pelo computador\nVocê manda a foto ou a arte; se não tiver, a rádio ajuda a montar\nPode trocar a imagem 1 vez por mês (uma promoção nova, por exemplo)" },
    { id: "spot", texto: "Um comercial em áudio de até 30 segundos falando da sua empresa, que toca no meio da programação da rádio.", nome: "Spot em áudio", preco: "R$ 400 por mês", itens: "Toca 5 vezes por dia, de segunda a sábado, em horários diferentes\nQuem ouve no rádio, no app e no site escuta\nA rádio grava com a voz dos locutores: R$ 100, uma vez só (se já tiver o áudio pronto, não paga)\nPode trocar o texto do comercial 1 vez por mês" },
    { id: "patrocinio", texto: "O pacote mais completo: sua empresa vira a patrocinadora de um programa da Pontal e aparece na rádio, no app, no site e nas redes sociais.", nome: "Patrocínio de programa", preco: "R$ 750 por mês", itens: "Nome citado ao vivo pelo locutor na abertura e no encerramento do programa\nChamadas do programa durante o dia com o nome da sua empresa (“Tarde Pontal, oferecimento de…”)\nNome da empresa no player do app e na programação, no horário do programa\nBanner no site e no app o mês inteiro\n2 posts no feed e 4 stories por mês nas redes da Pontal\nVocê escolhe o programa (conforme o que estiver livre)\nSó 1 patrocinador por programa: sua marca fica sozinha" },
    { id: "oferta", texto: "Sua empresa dá um desconto ou um brinde só para quem ouve a Pontal. A oferta aparece na aba Ofertas do app, e o ouvinte vai até você para aproveitar. Exemplo: “Pizzaria do João: 10% de desconto para ouvintes da Pontal”.", nome: "Oferta exclusiva", preco: "R$ 50 por mês", itens: "Você escolhe a oferta: um desconto, um brinde ou frete grátis\nA rádio coloca a oferta na aba Ofertas do app, com a foto, o que você está dando e um botão para o seu WhatsApp\nEla fica lá o mês inteiro, para todo mundo que abre o app\nPara pegar a oferta, o cliente fala “vim pela Pontal” ou mostra a tela do celular\nAssim você vê quantos clientes chegaram pela rádio: dá para medir se o anúncio está funcionando\nDá para trocar a oferta 1 vez por mês" },
    { id: "redes", texto: "A Pontal divulga a sua empresa no Instagram e no Facebook da rádio, para os seguidores dela.", nome: "Redes sociais da Pontal", preco: "A partir de R$ 50", itens: "1 stories por dia, de segunda a sábado, com link para o seu WhatsApp: R$ 50 por semana\n1 post por semana no feed do Instagram e do Facebook, que fica no perfil: R$ 100\n1 Reels por semana, gravado pela rádio na sua empresa e publicado em parceria com o seu perfil: R$ 200\nTodos os posts pagos saem marcados como publicidade paga" }
  ];
  PAGES.precosAnuncio = function (g) {
    var c = card({ title: "Preços na tela Anuncie", desc: "Cada opção mostra o seu valor no app. Mude aqui e salve: vale na hora para todo mundo.", span: 12 });
    g.appendChild(c.el);
    var P = K.precosAnuncio || {};
    var f = h("form", { class: "form" });
    OPCOES_ANUNCIO.forEach(function (o) {
      var preco = h("input", { name: o.id, type: "text", placeholder: o.preco });
      preco.value = P[o.id] != null && P[o.id] !== "" ? P[o.id] : o.preco;
      var itens = h("textarea", { name: o.id + "_itens", rows: "5", placeholder: o.itens });
      var texto = h("textarea", { name: o.id + "_texto", rows: "3", placeholder: o.texto });
      texto.value = P[o.id + "_texto"] != null && P[o.id + "_texto"] !== "" ? P[o.id + "_texto"] : o.texto;
      itens.value = P[o.id + "_itens"] != null && P[o.id + "_itens"] !== "" ? P[o.id + "_itens"] : o.itens;
      f.appendChild(h("h3", { text: o.nome, style: "margin:14px 0 6px;font-size:15px;font-weight:800" }));
      f.appendChild(h("div", { class: "row2" }, [
        h("label", null, ["Valor", preco]),
        h("label", null, ["Explicação (o que é)", texto])
      ]));
      f.appendChild(h("label", null, ["Como funciona (uma linha para cada item)", itens]));
    });
    f.appendChild(h("div", { class: "form-actions" }, [
      h("button", { class: "btn", type: "button", onclick: function () {
        if (!confirm("Voltar todos os valores para os sugeridos?")) return;
        delete K.precosAnuncio; if (saveConteudo()) { toast("Valores sugeridos de volta."); renderPage("anunciantes/precos"); }
      } }, ["Voltar aos sugeridos"]),
      h("button", { class: "btn btn-primary", type: "submit" }, [icon("check"), "Salvar preços"])
    ]));
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = formData(f), novo = {};
      OPCOES_ANUNCIO.forEach(function (o) { novo[o.id] = (v[o.id] || "").trim(); novo[o.id + "_itens"] = (v[o.id + "_itens"] || "").trim(); novo[o.id + "_texto"] = (v[o.id + "_texto"] || "").trim(); });
      var antes = K.precosAnuncio;
      K.precosAnuncio = novo;
      if (!saveConteudo()) { K.precosAnuncio = antes; return; }
      toast("Preços salvos. Já aparecem no app.");
    });
    c.body.appendChild(f);
    c.body.appendChild(h("p", { class: "sub hint", text: "Dica: deixe o valor vazio para não mostrar preço naquela opção (o botão continua chamando no WhatsApp)." }));
  };

  PAGES.publicidade = function (g) {
    var bar = h("section", { class: "card span-12" }, [
      h("div", { class: "card-head" }, [
        h("div", null, [h("h2", { text: NUVEM ? "Salvo direto no site" : "Publicar alterações" }), h("p", { text: NUVEM ? "Tudo o que você muda aqui vai sozinho para o site e o aplicativo. Veja o aviso “Tudo salvo” no canto da tela." : "As mudanças valem neste navegador na hora. Para todos os ouvintes, baixe o arquivo e envie para o site do app (ou peça para o Claude publicar)." })]),
        h("div", { class: "card-tools" }, [
          NUVEM ? null : h("button", { class: "btn", type: "button", onclick: function () { if (confirm("Voltar ao conteúdo original? Suas edições neste navegador serão descartadas.")) { K = JSON.parse(JSON.stringify(ORIGINAL)); saveConteudo(); renderPage("publicidade"); } } }, ["Restaurar original"]),
          h("button", { class: "btn btn-primary", type: "button", onclick: exportConteudo }, [icon("download"), "Baixar conteudo.js"])
        ])
      ])
    ]);
    g.appendChild(bar);

    // banners
    var bCard = card({ title: "Banners do app", desc: "Carrossel patrocinado na tela inicial", span: 6 });
    function drawBanners() {
      bCard.body.innerHTML = "";
      var list = h("div", { class: "items" });
      K.banners.forEach(function (b, i) {
        var campo = b.arte ? "arte" : "imagem";
        var sw = thumbEdit(b, TAM_BANNER, drawBanners, campo); if (!b.imagem && !b.arte) sw.style.background = "linear-gradient(135deg," + b.cores[0] + "," + b.cores[1] + ")";
        var linha = h("div", { class: "item" });
        [sw,
          h("div", { class: "it-main" }, [h("strong", { text: b.titulo }), h("small", { text: b.anunciante + " · " + (b.link ? "com link" : "sem link") })]),
          toggle(b.ativo, "Banner ativo", function (v) { b.ativo = v; saveConteudo(); }),
          botoesOrdem(K.banners, i, drawBanners),
          botaoEditar(function () {
            abrirEdicao(linha, {
              campos: CAMPOS_BANNER, cancelar: drawBanners,
              valores: { anunciante: b.anunciante, titulo: b.titulo, texto: b.texto, botao: b.botao, link: b.link, c1: (b.cores || [])[0] || "#ff7a1a", c2: (b.cores || [])[1] || "#0b60de" },
              imagem: { valor: b[campo], tam: TAM_BANNER, rotulo: b.arte ? "Arte do patrocinador (aparece inteira, sem texto por cima)" : "Imagem do banner (opcional: sem imagem, usa as cores)" },
              aoSalvar: function (v, img) {
                if (!salvarOuDesfazer(b, function () {
                  b.anunciante = v.anunciante || "Pontal FM"; b.titulo = v.titulo; b.texto = v.texto; b.botao = v.botao || "Saiba mais"; b.link = v.link; b.cores = [v.c1, v.c2];
                  if (img) b[campo] = img; else if (campo === "arte") delete b.arte; else b.imagem = "";
                })) return false;
                drawBanners();
              }
            });
          }),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover banner", onclick: function () { if (!confirm("Remover o banner “" + b.titulo + "”?")) return; K.banners.splice(i, 1); saveConteudo(); drawBanners(); } }, [icon("trash")])
        ].forEach(function (x) { linha.appendChild(x); });
        list.appendChild(linha);
      });
      bCard.body.appendChild(list);
      bCard.body.appendChild(h("p", { class: "sub hint", text: "Toque na miniatura de um banner para trocar a imagem dele." }));
      var bImg = imagePicker("", TAM_BANNER);
      var f = h("form", { class: "form" }, [
        h("label", null, ["Imagem do banner (opcional: sem imagem, usa as cores)", bImg.el]),
        h("div", { class: "row2" }, [field("Anunciante", "anunciante"), field("Título", "titulo")]),
        field("Texto", "texto"),
        h("div", { class: "row2" }, [field("Botão", "botao", "Saiba mais"), field("Link (opcional)", "link")]),
        h("div", { class: "row2" }, [field("Cor 1", "c1", "#ff7a1a", "color"), field("Cor 2", "c2", "#0b60de", "color")]),
        h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("plus"), "Adicionar banner"])])
      ]);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var v = formData(f);
        if (!v.titulo) { toast("Preencha o título."); return; }
        K.banners.push({ id: "b" + Date.now(), anunciante: v.anunciante || "Pontal FM", titulo: v.titulo, texto: v.texto, botao: v.botao || "Saiba mais", link: v.link, cores: [v.c1, v.c2], imagem: bImg.get(), ativo: true });
        if (!saveConteudo()) { K.banners.pop(); return; }
        drawBanners(); toast("Banner adicionado.");
      });
      bCard.body.appendChild(h("h3", { class: "sub", text: "Novo banner", style: "margin:16px 0 10px;font-weight:700;color:var(--text)" }));
      bCard.body.appendChild(f);
    }
    drawBanners();
    g.appendChild(bCard.el);

    // ofertas
    var oCard = card({ title: "Ofertas exclusivas", desc: "Cupons de empresas locais para os ouvintes", span: 6 });
    function drawOffers() {
      oCard.body.innerHTML = "";
      var list = h("div", { class: "items" });
      if (!K.ofertas.length) list.appendChild(h("p", { class: "sub", text: "Nenhuma oferta ainda." }));
      K.ofertas.forEach(function (o, i) {
        var sw = thumbEdit(o, TAM_OFERTA, drawOffers); if (!o.imagem) sw.style.background = o.cor;
        var linha = h("div", { class: "item" });
        [sw,
          h("div", { class: "it-main" }, [h("strong", { text: o.empresa + " · " + o.desconto }), h("small", { text: o.oferta + " · cupom " + o.cupom + " · até " + o.validade })]),
          toggle(o.ativo, "Oferta ativa", function (v) { o.ativo = v; saveConteudo(); }),
          botoesOrdem(K.ofertas, i, drawOffers),
          botaoEditar(function () {
            abrirEdicao(linha, {
              campos: CAMPOS_OFERTA, valores: o, cancelar: drawOffers,
              imagem: { valor: o.imagem, tam: TAM_OFERTA, rotulo: "Foto do produto ou da loja" },
              aoSalvar: function (v, img) {
                if (!salvarOuDesfazer(o, function () {
                  CAMPOS_OFERTA.forEach(function (fd) { o[fd.name] = v[fd.name]; });
                  o.cupom = (o.cupom || "PONTAL").toUpperCase(); o.imagem = img || "";
                })) return false;
                drawOffers();
              }
            });
          }),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover oferta", onclick: function () { if (!confirm("Remover a oferta de " + o.empresa + "?")) return; K.ofertas.splice(i, 1); saveConteudo(); drawOffers(); } }, [icon("trash")])
        ].forEach(function (x) { linha.appendChild(x); });
        list.appendChild(linha);
      });
      oCard.body.appendChild(list);
      if (K.ofertas.length) oCard.body.appendChild(h("p", { class: "sub hint", text: "Toque na miniatura de uma oferta para trocar a imagem dela." }));
      var oImg = imagePicker("", TAM_OFERTA);
      var f = h("form", { class: "form" }, [
        h("label", null, ["Foto do produto ou da loja", oImg.el]),
        h("div", { class: "row2" }, [field("Empresa", "empresa"), field("Categoria", "categoria", "Comércio")]),
        field("Oferta", "oferta"),
        h("div", { class: "row2" }, [field("Preço (opcional)", "preco"), field("Desconto", "desconto", "-20%")]),
        h("div", { class: "row2" }, [field("Cupom", "cupom"), field("Válido até", "validade", "31/12")]),
        h("div", { class: "row2" }, [field("WhatsApp da loja (opcional)", "whatsapp"), field("Cor", "cor", "#338ced", "color")]),
        h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("plus"), "Adicionar oferta"])])
      ]);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var v = formData(f);
        if (!v.empresa || !v.oferta) { toast("Preencha empresa e oferta."); return; }
        v.id = "o" + Date.now(); v.ativo = true; v.cupom = (v.cupom || "PONTAL").toUpperCase(); v.imagem = oImg.get();
        K.ofertas.push(v);
        if (!saveConteudo()) { K.ofertas.pop(); return; }
        drawOffers(); toast("Oferta adicionada.");
      });
      oCard.body.appendChild(h("h3", { class: "sub", text: "Nova oferta", style: "margin:16px 0 10px;font-weight:700;color:var(--text)" }));
      oCard.body.appendChild(f);
    }
    drawOffers();
    g.appendChild(oCard.el);

    // anúncio em áudio
    var a = K.audioAnuncio;
    var aCard = card({ title: "Publicidade em áudio", desc: "Spot que toca antes do ao vivo quando o ouvinte aperta play", span: 6 });
    var prev = h("audio", { controls: "controls", preload: "none", src: "../" + a.arquivo, style: "width:100%;margin:4px 0 12px" });
    var af = h("form", { class: "form" }, [
      h("div", { class: "item" }, [h("div", { class: "it-main" }, [h("strong", { text: a.anunciante }), h("small", { text: a.arquivo })]),
        toggle(a.ativo, "Spot ativo", function (v) { a.ativo = v; saveConteudo(); })]),
      prev,
      h("div", { class: "row2" }, [field("Anunciante", "anunciante", a.anunciante), field("Repetir no máximo a cada (min)", "intervaloMinutos", String(a.intervaloMinutos), "number")]),
      field("Arquivo do spot (pasta assets/spots)", "arquivo", a.arquivo),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, ["Salvar"])])
    ]);
    af.addEventListener("submit", function (e) {
      e.preventDefault(); var v = formData(af);
      a.anunciante = v.anunciante; a.arquivo = v.arquivo; a.intervaloMinutos = parseInt(v.intervaloMinutos, 10) || 30;
      saveConteudo(); toast("Spot salvo.");
    });
    aCard.body.appendChild(af);
    g.appendChild(aCard.el);

    // patrocínio de programas
    var pCard = card({ title: "Patrocínio de programas", desc: "Aparece como “Oferecimento” no player e na programação", span: 6 });
    var pf = h("form", { class: "form" });
    programas.forEach(function (p) {
      pf.appendChild(field(p, p, (K.patrocinioProgramas || {})[p] || "", "text", "Sem patrocinador"));
    });
    pf.appendChild(h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, ["Salvar patrocínios"])]));
    pf.addEventListener("submit", function (e) {
      e.preventDefault(); var v = formData(pf); var out = {};
      Object.keys(v).forEach(function (k) { if (v[k]) out[k] = v[k]; });
      K.patrocinioProgramas = out; saveConteudo(); toast("Patrocínios salvos.");
    });
    pCard.body.appendChild(pf);
    g.appendChild(pCard.el);
  };

  // ---------- EDITAR ITENS (lápis em cada item) ----------
  // monta os campos de um formulário a partir de uma lista simples
  function montarCampos(f, campos, valores) {
    var row = null;
    campos.forEach(function (fd) {
      var v = valores && valores[fd.name] != null ? String(valores[fd.name]) : (fd.value ? fd.value() : "");
      var node;
      if (fd.area) { var ta = h("textarea", { name: fd.name, placeholder: fd.ph || "" }); ta.value = v; node = h("label", null, [fd.label, ta]); }
      else if (fd.options) {
        var sel = h("select", { name: fd.name }, fd.options.map(function (o) { return h("option", { text: o }); }));
        sel.value = v || fd.options[0]; node = h("label", null, [fd.label, sel]);
      } else node = field(fd.label, fd.name, v, fd.type, fd.ph);
      if (fd.half) {
        if (!row) { row = h("div", { class: "row2" }); f.appendChild(row); }
        row.appendChild(node);
        if (row.children.length === 2) row = null;
      } else { row = null; f.appendChild(node); }
    });
  }
  // abre o formulário preenchido no lugar do item; aoSalvar(valores, imagem) devolve false para não fechar
  function abrirEdicao(linha, o) {
    var f = h("form", { class: "form edicao" });
    var pick = null;
    if (o.imagem) { pick = imagePicker(o.imagem.valor || "", o.imagem.tam); f.appendChild(h("label", null, [o.imagem.rotulo || "Imagem", pick.el])); }
    montarCampos(f, o.campos, o.valores);
    f.appendChild(h("div", { class: "form-actions" }, [
      h("button", { class: "btn", type: "button", onclick: function () { o.cancelar(); } }, ["Cancelar"]),
      h("button", { class: "btn btn-primary", type: "submit" }, [icon("check"), "Salvar alterações"])
    ]));
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = formData(f);
      var miss = o.campos.filter(function (fd) { return fd.req && !v[fd.name]; });
      if (miss.length) { toast("Preencha: " + miss.map(function (m) { return m.label; }).join(", ")); return; }
      if (o.aoSalvar(v, pick ? pick.get() : null) === false) return;
      toast("Alterações salvas.");
    });
    linha.innerHTML = "";
    linha.classList.add("editando");
    linha.appendChild(f);
    var primeiro = f.querySelector("input:not([type=file]):not([type=color]), textarea");
    if (primeiro) primeiro.focus();
    linha.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  // botões de lápis e de subir/descer
  function botaoEditar(fn) {
    return h("button", { class: "btn btn-sm btn-icon", type: "button", title: "Editar", "aria-label": "Editar", onclick: fn }, [icon("edit")]);
  }
  function botoesOrdem(arr, i, depois) {
    function mover(d) {
      var j = i + d; if (j < 0 || j >= arr.length) return;
      var x = arr[i]; arr[i] = arr[j]; arr[j] = x;
      if (!saveConteudo()) { arr[j] = arr[i]; arr[i] = x; return; }
      depois();
    }
    return h("span", { class: "ordem" }, [
      h("button", { class: "btn btn-sm btn-icon", type: "button", title: "Subir", "aria-label": "Subir", disabled: i === 0 ? "disabled" : null, onclick: function () { mover(-1); } }, [icon("up")]),
      h("button", { class: "btn btn-sm btn-icon", type: "button", title: "Descer", "aria-label": "Descer", disabled: i === arr.length - 1 ? "disabled" : null, onclick: function () { mover(1); } }, [icon("down")])
    ]);
  }
  // salva uma mudança; se não der, desfaz
  function salvarOuDesfazer(item, mudar) {
    var antes = JSON.stringify(item);
    mudar();
    if (!saveConteudo()) { var velho = JSON.parse(antes); Object.keys(item).forEach(function (k) { delete item[k]; }); Object.assign(item, velho); return false; }
    return true;
  }
  var CAMPOS_BANNER = [
    { label: "Anunciante", name: "anunciante", half: true }, { label: "Título", name: "titulo", half: true, req: true },
    { label: "Texto", name: "texto" },
    { label: "Botão", name: "botao", half: true }, { label: "Link (WhatsApp, site, Instagram…)", name: "link", half: true, ph: "https://" },
    { label: "Cor 1", name: "c1", half: true, type: "color" }, { label: "Cor 2", name: "c2", half: true, type: "color" }
  ];
  var CAMPOS_OFERTA = [
    { label: "Empresa", name: "empresa", half: true, req: true }, { label: "Categoria", name: "categoria", half: true },
    { label: "Oferta", name: "oferta", req: true },
    { label: "Preço (opcional)", name: "preco", half: true }, { label: "Desconto", name: "desconto", half: true },
    { label: "Cupom", name: "cupom", half: true }, { label: "Válido até", name: "validade", half: true },
    { label: "WhatsApp da loja (opcional)", name: "whatsapp", half: true }, { label: "Cor", name: "cor", half: true, type: "color" }
  ];

  // ---------- PROGRAMAÇÃO ----------
  var DIAS_EDIT = [["todos", "Segunda a sexta"], ["sabado", "Sábado"], ["domingo", "Domingo"]];
  var diaEditando = "todos";
  PAGES.programacao = function (g) {
    var P = K.programacao && Array.isArray(K.programacao.todos) ? K.programacao : JSON.parse(JSON.stringify(C.programacao));
    var c = card({ title: "Programação", desc: "Os horários que aparecem no site e no app. Para um programa que vai até meia-noite, use 24:00.", span: 12 });
    function hora(s) { return /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(s); }
    function draw() {
      c.body.innerHTML = "";
      var seletor = h("div", { class: "abas abas-dia" });
      DIAS_EDIT.forEach(function (d) {
        seletor.appendChild(h("button", { type: "button", class: "aba" + (d[0] === diaEditando ? " on" : ""), onclick: function () { diaEditando = d[0]; draw(); } }, [d[1]]));
      });
      c.body.appendChild(seletor);
      var lista = (P[diaEditando] || []).map(function (x) { return { inicio: x.inicio, fim: x.fim, programa: x.programa }; });
      var tabela = h("div", { class: "grade-edit" });
      function linhas() {
        tabela.innerHTML = "";
        tabela.appendChild(h("div", { class: "ge-row ge-head" }, [h("span", { text: "Começa" }), h("span", { text: "Termina" }), h("span", { text: "Programa" }), h("span")]));
        lista.forEach(function (x, i) {
          var a = h("input", { value: x.inicio, placeholder: "08:00", inputmode: "numeric", "aria-label": "Começa" });
          var b = h("input", { value: x.fim, placeholder: "10:00", inputmode: "numeric", "aria-label": "Termina" });
          var p = h("input", { value: x.programa, placeholder: "Nome do programa", "aria-label": "Programa" });
          a.addEventListener("input", function () { x.inicio = a.value.trim(); });
          b.addEventListener("input", function () { x.fim = b.value.trim(); });
          p.addEventListener("input", function () { x.programa = p.value.trim(); });
          tabela.appendChild(h("div", { class: "ge-row" }, [a, b, p,
            h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Tirar este horário", onclick: function () { lista.splice(i, 1); linhas(); } }, [icon("trash")])]));
        });
      }
      linhas();
      c.body.appendChild(tabela);
      c.body.appendChild(h("div", { class: "form-actions" }, [
        h("button", { class: "btn", type: "button", onclick: function () {
          var ult = lista[lista.length - 1];
          lista.push({ inicio: ult ? ult.fim : "", fim: "", programa: "" }); linhas();
        } }, [icon("plus"), "Adicionar horário"]),
        h("button", { class: "btn btn-primary", type: "button", onclick: function () {
          var limpa = lista.filter(function (x) { return x.programa || x.inicio || x.fim; });
          var erro = limpa.filter(function (x) { return !hora(x.inicio) || !hora(x.fim) || !x.programa || x.inicio >= x.fim; })[0];
          if (erro) { toast("Confira o horário de “" + (erro.programa || "sem nome") + "”: use 08:00 e o fim depois do começo."); return; }
          limpa.sort(function (x, y) { return x.inicio < y.inicio ? -1 : 1; });
          var antes = K.programacao;
          P[diaEditando] = limpa;
          K.programacao = P;
          if (!saveConteudo()) { K.programacao = antes; return; }
          C.programacao = P;
          toast("Programação salva. Já aparece no site e no app.");
          draw();
        } }, [icon("check"), "Salvar programação"])
      ]));
    }
    draw();
    g.appendChild(c.el);
  };

  // ---------- CONTEÚDO DO SITE ----------
  function publishBar() {
    return h("section", { class: "card span-12" }, [
      h("div", { class: "card-head" }, [
        h("div", null, [h("h2", { text: NUVEM ? "Salvo direto no site" : "Publicar alterações" }), h("p", { text: NUVEM ? "Tudo o que você muda aqui vai sozinho para o site e o aplicativo. Veja o aviso “Tudo salvo” no canto da tela." : "As mudanças aparecem na hora neste navegador. Para valer no site de todos, baixe o arquivo e envie para o site (ou peça para o Claude publicar)." })]),
        h("div", { class: "card-tools" }, [h("button", { class: "btn" + (NUVEM ? "" : " btn-primary"), type: "button", onclick: exportConteudo }, [icon("download"), NUVEM ? "Baixar cópia" : "Baixar conteudo.js"])])
      ])
    ]);
  }

  // lista editável genérica: itens + formulário de novo item
  function manager(o) {
    var c = card({ title: o.title, desc: o.desc, span: o.span || 6 });
    function draw() {
      c.body.innerHTML = "";
      var list = h("div", { class: "items" });
      var arr = K[o.key] || (K[o.key] = []);
      if (!arr.length) list.appendChild(h("p", { class: "sub", text: "Nenhum item ainda." }));
      arr.forEach(function (it, i) {
        var linha = h("div", { class: "item" });
        [
          o.imagem ? thumbEdit(it, o.imagem, draw, o.campoImagem) : null,
          h("div", { class: "it-main" }, [h("strong", { text: o.line1(it) }), h("small", { text: o.line2(it) + (it.exemplo ? " · EXEMPLO" : "") })]),
          botoesOrdem(arr, i, draw),
          botaoEditar(function () {
            var campoImg = o.campoImagem || "imagem";
            abrirEdicao(linha, {
              campos: o.fields, valores: it, cancelar: draw,
              imagem: o.imagem ? { valor: it[campoImg], tam: o.imagem, rotulo: o.rotuloImagem || "Imagem (opcional)" } : null,
              aoSalvar: function (v, img) {
                if (o.imagemObrigatoria && !img) { toast("Escolha a foto primeiro."); return false; }
                if (!salvarOuDesfazer(it, function () {
                  o.fields.forEach(function (fd) { it[fd.name] = v[fd.name]; });
                  if (o.imagem) it[campoImg] = img || "";
                  it.exemplo = false;
                })) return false;
                draw();
              }
            });
          }),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover", onclick: function () {
            if (!confirm("Remover “" + o.line1(it) + "”?")) return;
            arr.splice(i, 1); saveConteudo(); draw(); toast("Removido.");
          } }, [icon("trash")])
        ].forEach(function (x) { if (x) linha.appendChild(x); });
        list.appendChild(linha);
      });
      c.body.appendChild(list);
      var f = h("form", { class: "form" });
      var pick = null;
      if (o.imagem) {
        if (arr.length) c.body.appendChild(h("p", { class: "sub hint", text: "Toque na miniatura de um item para trocar a imagem dele." }));
        pick = imagePicker("", o.imagem);
        f.appendChild(h("label", null, [o.rotuloImagem || "Imagem (opcional)", pick.el]));
      }
      montarCampos(f, o.fields, null);
      f.appendChild(h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("plus"), o.addLabel])]));
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var v = formData(f);
        var miss = o.fields.filter(function (fd) { return fd.req && !v[fd.name]; });
        if (miss.length) { toast("Preencha: " + miss.map(function (m) { return m.label; }).join(", ")); return; }
        if (o.imagemObrigatoria && pick && !pick.get()) { toast("Escolha a foto primeiro."); return; }
        var item = o.build(v);
        if (pick && pick.get()) item[o.campoImagem || "imagem"] = pick.get();
        if (o.prepend) arr.unshift(item); else arr.push(item);
        if (!saveConteudo()) { if (o.prepend) arr.shift(); else arr.pop(); return; }
        draw(); toast("Adicionado.");
      });
      c.body.appendChild(h("h3", { text: o.addLabel, style: "margin:16px 0 10px;font-size:14px;font-weight:700" }));
      c.body.appendChild(f);
    }
    draw();
    return c.el;
  }
  function hoje() { return new Date().toLocaleDateString("pt-BR"); }

  // relatório para anunciantes: um link que se atualiza sozinho (só totais, sem nome de ninguém)
  function relatorioAnunciantes(g) {
    var API = String(C.api || "").replace(/\/+$/, ""), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    var PAGINA = new URL("../relatorio.html", location.href).href;
    var chave = "";
    var c = card({ title: "Relatório para anunciantes", desc: "Escolha o período e para quem é. O link mostra sempre os números do dia em que a pessoa abrir.", span: 12 });
    g.appendChild(c.el);
    if (!cr || !API) { semDados(c.body, "Entre no painel com o seu e-mail para gerar o link do relatório."); return; }
    var bans = (K.banners || []).filter(function (b) { return b && b.id && b.link !== "anuncie" && b.anunciante !== "Anuncie aqui"; });
    var selDias = h("select", { name: "dias" }, [["30", "Últimos 30 dias"], ["7", "Últimos 7 dias"], ["90", "Últimos 90 dias"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    var selQuem = h("select", { name: "quem" }, [h("option", { value: "", text: "Geral (para quem vai anunciar)" })].concat(bans.map(function (b) {
      return h("option", { value: b.id, text: "Só o anúncio de " + (b.anunciante || b.titulo || "anunciante") + (b.ativo ? "" : " (fora do ar)") });
    })));
    var form = h("div", { class: "form" }, [h("div", { class: "row2" }, [h("label", null, ["Período", selDias]), h("label", null, ["Para quem é", selQuem])])]);
    c.body.appendChild(form);
    function link(extra) {
      var u = PAGINA + "?t=" + encodeURIComponent(chave) + "&dias=" + selDias.value + (selQuem.value ? "&b=" + encodeURIComponent(selQuem.value) : "");
      return u + (extra || "");
    }
    function nomeQuem() { var o = selQuem.options[selQuem.selectedIndex]; return selQuem.value ? o.textContent.replace(/^Só o anúncio de /, "").replace(/ \(fora do ar\)$/, "") : ""; }
    var btZap = h("button", { class: "btn btn-primary", type: "button", text: "Mandar pelo WhatsApp", onclick: function () {
      var txt = selQuem.value
        ? "Olá! Aqui estão os números do anúncio da " + nomeQuem() + " na Pontal FM Linhares, junto com a audiência da rádio. O relatório se atualiza sozinho: " + link()
        : "Olá! Este é o relatório de audiência da Pontal FM Linhares, com os ouvintes da rádio, as visitas ao site e ao app e os números dos anúncios. Ele se atualiza sozinho: " + link();
      window.open("https://wa.me/?text=" + encodeURIComponent(txt), "_blank", "noopener");
    } });
    var btCopiar = h("button", { class: "btn", type: "button", text: "Copiar link", onclick: function () {
      (navigator.clipboard ? navigator.clipboard.writeText(link()) : Promise.reject()).then(function () { toast("Link copiado. É só colar na conversa."); }, function () { prompt("Copie o link:", link()); });
    } });
    var btAbrir = h("button", { class: "btn", type: "button", text: "Abrir", onclick: function () { window.open(link(), "_blank", "noopener"); } });
    var btPdf = h("button", { class: "btn", type: "button", text: "Baixar PDF", onclick: function () { window.open(link("&pdf=1"), "_blank", "noopener"); } });
    var botoes = h("div", { class: "form-actions", style: "justify-content:flex-start;flex-wrap:wrap;margin-top:12px" }, [btZap, btCopiar, btAbrir, btPdf]);
    [btZap, btCopiar, btAbrir, btPdf].forEach(function (b) { b.disabled = true; });
    c.body.appendChild(botoes);
    var dica = h("p", { class: "sub hint", text: "Gerando o link…" });
    c.body.appendChild(dica);
    var previa = h("iframe", { title: "Prévia do relatório", style: "width:100%;height:1150px;border:1px solid var(--border, #2a3550);border-radius:14px;margin-top:14px;background:#fff" });
    c.body.appendChild(previa);
    function atualizar() { if (chave) previa.src = link(); }
    selDias.addEventListener("change", atualizar); selQuem.addEventListener("change", atualizar);
    function pedirChave(nova) {
      return fetch(API + "/api/relatorio/link", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + cr }, body: JSON.stringify({ novo: !!nova }) })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (j) {
          chave = j.chave; [btZap, btCopiar, btAbrir, btPdf].forEach(function (b) { b.disabled = false; });
          dica.textContent = "Quem receber o link vê só os totais: nenhum nome nem telefone de ouvinte."; atualizar();
        })
        .catch(function () { dica.textContent = "Não deu para gerar o link agora. Confira a internet e abra esta tela de novo."; });
    }
    pedirChave(false);

    // seguidores do Instagram (o painel não consegue puxar sozinho)
    var ci = card({ title: "Seguidores no Instagram", desc: "Digite o número que aparece no perfil da rádio. Ele entra no relatório com a data de hoje.", kind: "manual", span: 6 });
    var inp = h("input", { type: "number", min: "0", inputmode: "numeric", placeholder: "Ex.: 5200", "aria-label": "Seguidores no Instagram" });
    var salvar = h("button", { class: "btn btn-primary", type: "button", text: "Salvar", onclick: function () {
      var n = Math.round(+inp.value);
      if (!(n >= 0) || inp.value === "") { toast("Digite só o número de seguidores."); return; }
      fetch(API + "/api/relatorio/instagram", { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer " + cr }, body: JSON.stringify({ seguidores: n }) })
        .then(function (r) { if (!r.ok) throw 0; toast("Seguidores salvos no relatório."); atualizar(); })
        .catch(function () { toast("Não deu para salvar agora. Tente de novo."); });
    } });
    ci.body.appendChild(h("div", { class: "form" }, [h("div", { class: "row2" }, [inp, salvar])]));
    g.appendChild(ci.el);

    var ct = card({ title: "Trocar o link", desc: "Se um link foi parar com quem não devia, gere outro. Os links que você já mandou param de abrir.", span: 6 });
    ct.body.appendChild(h("button", { class: "btn", type: "button", text: "Gerar um link novo", onclick: function () {
      if (!confirm("Gerar um link novo? Os relatórios que você já mandou vão parar de abrir.")) return;
      pedirChave(true).then(function () { toast("Link novo pronto."); });
    } }));
    g.appendChild(ct.el);
  }

  // notícias de Linhares que o robô achou: a equipe escreve a versão da Pontal (à mão ou com IA)
  function paraReescrever(cardNoticias) {
    var c = card({ title: "Escrever notícia a partir dos jornais", desc: "Escolha uma notícia de Linhares. A versão da Pontal abre dentro do app e leva a fonte no final.", span: 12 });
    var API = String(C.api || "").replace(/\/+$/, ""), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    var iaLigada = false;
    function formulario() { var fs = cardNoticias.querySelectorAll("form:not(.edicao)"); return fs[fs.length - 1]; }
    function preencher(v, aviso) {
      var f = formulario(); if (!f) return;
      ["titulo", "resumo", "texto", "fonte", "fonteLink"].forEach(function (k) { if (f.elements[k] && v[k] != null) f.elements[k].value = v[k]; });
      if (f.elements.categoria) f.elements.categoria.value = "Linhares";
      if (f.elements.data) f.elements.data.value = hoje();
      f.scrollIntoView({ block: "start", behavior: "smooth" });
      setTimeout(function () { if (f.elements.titulo) f.elements.titulo.focus({ preventScroll: true }); }, 400);
      toast(aviso);
    }
    var lista = h("div", { class: "items" }, [h("p", { class: "sub", text: "Carregando as notícias…" })]);
    var aviso = h("p", { class: "sub hint" });
    c.body.appendChild(aviso);
    c.body.appendChild(lista);
    function desenhar(L) {
      lista.innerHTML = "";
      if (!L.length) { semDados(lista, "O robô ainda não trouxe notícias de Linhares. Tente de novo daqui a pouco."); return; }
      L.forEach(function (n) {
        var quando = new Date(n.data).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
        var bIA = h("button", { class: "btn btn-sm btn-primary", type: "button" }, ["✨ Escrever com IA"]);
        var bMao = h("button", { class: "btn btn-sm", type: "button" }, [icon("edit"), "Escrever eu"]);
        bMao.addEventListener("click", function () {
          preencher({ titulo: n.titulo, resumo: n.resumo || "", texto: "", fonte: n.fonte, fonteLink: n.link },
            "Reescreva com as palavras da Pontal antes de publicar.");
        });
        bIA.addEventListener("click", function () {
          if (!iaLigada) { toast("A IA ainda não foi ligada. Use “Escrever eu” por enquanto."); return; }
          bIA.disabled = true; bIA.textContent = "Escrevendo…";
          fetch(API + "/api/redacao", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", Authorization: "Bearer " + cr }, body: JSON.stringify({ link: n.link }) })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.erro || "Não deu certo agora."); return j; }); })
            .then(function (j) {
              preencher({ titulo: j.titulo, resumo: j.resumo, texto: j.texto, fonte: j.fonte, fonteLink: j.link },
                j.so_resumo ? "Pronto! O site do jornal não abriu, então a IA usou só o resumo. Confira bem." : "Pronto! Leia e confira os fatos antes de publicar.");
            })
            .catch(function (e) { toast(e.message); })
            .then(function () { bIA.disabled = false; bIA.textContent = "✨ Escrever com IA"; });
        });
        var a = h("a", { href: n.link, target: "_blank", rel: "noopener", text: "ver matéria" });
        lista.appendChild(h("div", { class: "item" }, [
          h("div", { class: "it-main" }, [h("strong", { text: n.titulo }), h("small", null, [n.fonte + " · " + quando + " · ", a])]),
          bIA, bMao
        ]));
      });
    }
    fetch("../dados/noticias.json", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) { desenhar((d.noticias || []).filter(function (n) { return n.area === "regiao"; }).slice(0, 15)); })
      .catch(function () { lista.innerHTML = ""; semDados(lista, "Não consegui carregar as notícias agora."); });
    if (API && cr) {
      fetch(API + "/api/redacao", { headers: { Authorization: "Bearer " + cr }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (j) {
          iaLigada = !!j.ligada;
          aviso.textContent = iaLigada ? "A IA escreve um rascunho com as palavras da Pontal. Sempre leia e confira antes de publicar."
            : "A IA ainda não foi ligada (falta colar a chave da Pontal no servidor). Por enquanto, toque em “Escrever eu”.";
        }).catch(function () { aviso.textContent = "Toque em “Escrever eu” para começar com o título e a fonte já preenchidos."; });
    } else aviso.textContent = "Toque em “Escrever eu” para começar com o título e a fonte já preenchidos.";
    return c.el;
  }

  PAGES.site = function (g) {
    g.appendChild(publishBar());
    var cardNoticias = manager({
      title: "Notícias da Pontal", desc: "Aparecem na página inicial e em Notícias, antes das notícias automáticas", key: "noticias", span: 12, prepend: true, addLabel: "Publicar notícia", imagem: TAM_NOTICIA,
      line1: function (n) { return n.titulo; }, line2: function (n) { return n.categoria + " · " + n.data; },
      fields: [
        { label: "Título", name: "titulo", req: true },
        { label: "Categoria", name: "categoria", half: true, ph: "Pontal FM, Linhares, Promoção, Programação" },
        { label: "Data", name: "data", half: true, value: hoje },
        { label: "Resumo (1 frase)", name: "resumo", req: true },
        { label: "Texto completo", name: "texto", area: true, ph: "Deixe uma linha em branco entre os parágrafos" },
        { label: "Fonte (de onde veio)", name: "fonte", half: true, ph: "Ex.: A Gazeta. Deixe vazio se é da Pontal" },
        { label: "Link da fonte", name: "fonteLink", half: true, ph: "https://…" }
      ],
      build: function (v) {
        var n = { id: "n" + Date.now(), titulo: v.titulo, categoria: v.categoria || "Pontal FM", data: v.data || hoje(), resumo: v.resumo, texto: v.texto || v.resumo, exemplo: false };
        if (v.fonte) n.fonte = v.fonte;
        if (/^https?:\/\//.test(v.fonteLink || "")) n.fonteLink = v.fonteLink;
        return n;
      }
    });
    g.appendChild(paraReescrever(cardNoticias));
    g.appendChild(cardNoticias);
    g.appendChild(manager({
      title: "Eventos", desc: "Agenda da rádio", key: "eventos", addLabel: "Adicionar evento",
      line1: function (e) { return e.titulo; }, line2: function (e) { return e.data + " às " + e.hora + " · " + e.local; },
      fields: [
        { label: "Evento", name: "titulo", req: true },
        { label: "Data (dd/mm/aaaa)", name: "data", half: true, req: true },
        { label: "Hora", name: "hora", half: true, ph: "18:00" },
        { label: "Local", name: "local", ph: "Ao vivo na Pontal FM" },
        { label: "Descrição", name: "descricao" }
      ],
      build: function (v) { return { id: "e" + Date.now(), titulo: v.titulo, data: v.data, hora: v.hora || "", local: v.local || "Ao vivo na Pontal FM", descricao: v.descricao, exemplo: false }; }
    }));
    g.appendChild(manager({
      title: "Mural de recados", desc: "Publique os recados que chegam pelo WhatsApp", key: "recados", prepend: true, addLabel: "Publicar recado",
      line1: function (r) { return r.nome + (r.cidade ? " · " + r.cidade : ""); }, line2: function (r) { return r.texto; },
      fields: [
        { label: "Nome", name: "nome", half: true, req: true },
        { label: "Cidade", name: "cidade", half: true, value: function () { return "Linhares"; } },
        { label: "Recado", name: "texto", area: true, req: true }
      ],
      build: function (v) { var d = new Date(); return { nome: v.nome, cidade: v.cidade, texto: v.texto, data: String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0"), exemplo: false }; }
    }));
    g.appendChild(manager({
      title: "Podcasts", desc: "Link do YouTube/Spotify ou arquivo de áudio", key: "podcasts", prepend: true, addLabel: "Adicionar podcast",
      line1: function (p) { return p.titulo; }, line2: function (p) { return p.programa + " · " + p.duracao + (p.link || p.audio ? "" : " · sem áudio"); },
      fields: [
        { label: "Título", name: "titulo", req: true },
        { label: "Programa", name: "programa", half: true },
        { label: "Duração", name: "duracao", half: true, ph: "30 min" },
        { label: "Link (YouTube, Spotify…)", name: "link", ph: "https://" },
        { label: "Ou arquivo de áudio (assets/podcasts/...)", name: "audio" }
      ],
      build: function (v) { return { id: "p" + Date.now(), titulo: v.titulo, programa: v.programa || "Pontal FM", data: hoje(), duracao: v.duracao || "", link: v.link, audio: v.audio, exemplo: false }; }
    }));
    g.appendChild(manager({
      title: "Equipe", desc: "Locutores e direção", key: "equipe", addLabel: "Adicionar pessoa",
      imagem: TAM_EQUIPE, campoImagem: "foto", rotuloImagem: "Foto da pessoa (opcional)",
      line1: function (m) { return m.nome; }, line2: function (m) { return m.funcao + (m.programa ? " · " + m.programa : ""); },
      fields: [
        { label: "Nome", name: "nome", req: true },
        { label: "Função", name: "funcao", half: true, ph: "Locutor(a)" },
        { label: "Programa", name: "programa", half: true }
      ],
      build: function (v) { return { nome: v.nome, funcao: v.funcao || "Locutor(a)", programa: v.programa, foto: "", exemplo: false }; }
    }));
    g.appendChild(manager({
      title: "Galeria", desc: "Fotos da rádio, dos eventos e dos bastidores", key: "galeria", addLabel: "Adicionar foto",
      imagem: TAM_GALERIA, campoImagem: "src", rotuloImagem: "Foto", imagemObrigatoria: true,
      line1: function (f) { return f.legenda || "Foto sem legenda"; }, line2: function () { return "Galeria"; },
      fields: [
        { label: "Legenda (opcional)", name: "legenda" }
      ],
      build: function (v) { return { src: "", legenda: v.legenda }; }
    }));
    var so = K.sobre || (K.sobre = { texto: "", cidade: "Linhares - ES" });
    var sc = card({ title: "Sobre a rádio", desc: "Texto da página Sobre", span: 12 });
    var ta = h("textarea", { name: "texto", style: "min-height:160px" }); ta.value = so.texto;
    var sf = h("form", { class: "form" }, [h("label", null, ["Texto", ta]), field("Cidade", "cidade", so.cidade),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, ["Salvar"])])]);
    sf.addEventListener("submit", function (e) { e.preventDefault(); var v = formData(sf); so.texto = v.texto; so.cidade = v.cidade; saveConteudo(); toast("Texto salvo."); });
    sc.body.appendChild(sf);
    g.appendChild(sc.el);
  };

  // ---------- NOTIFICAÇÕES ----------
  var NOTIF_KEY = "pontal-painel-notificacoes";
  function notifs() {
    try { var x = JSON.parse(localStorage.getItem(NOTIF_KEY) || "null"); if (x) return x.filter(function (n) { return !n.demo; }); } catch (e) { /* */ }
    return [];
  }
  PAGES.notificacoes = function (g) {
    var API = String(C.api || "").replace(/\/+$/, "");
    var cr = ""; try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    function pedirApi(metodo, caminho, corpo) {
      return fetch(API + caminho, { method: metodo, cache: "no-store", headers: { "Content-Type": "application/json", Authorization: "Bearer " + cr }, body: corpo ? JSON.stringify(corpo) : undefined })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.erro || "Não deu certo agora."); return j; }); });
    }
    var total = null;

    var fCard = card({ title: "Mandar um aviso agora", desc: "Chega no celular de todo mundo que ativou os avisos do app", span: 5 });
    var f = h("form", { class: "form" }, [
      field("Título", "titulo", "", "text", "Ex.: Sorteio no ar!"),
      h("label", null, ["Mensagem", h("textarea", { name: "msg", maxlength: "160", placeholder: "Até 160 caracteres. Ex.: Ligue agora e concorra a um vale-compras." })]),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("send"), "Enviar aviso"])])
    ]);
    f.elements.titulo.maxLength = 60;
    fCard.body.appendChild(f);
    fCard.body.appendChild(h("p", { class: "sub hint", text: "Use com carinho: aviso demais faz as pessoas desligarem. Os avisos de programa começando saem sozinhos, para quem tocou no sininho do programa." }));

    var qCard = card({ title: "Quem recebe avisos", desc: "Pessoas que ativaram os avisos e os programas mais pedidos", span: 7 });
    function drawQuem() {
      qCard.body.innerHTML = "";
      if (!API || !cr) return semDados(qCard.body, "Entre no painel para ver quem recebe avisos.");
      qCard.body.appendChild(h("p", { class: "sub", text: "Carregando…" }));
      pedirApi("GET", "/api/push/resumo").then(function (d) {
        total = d.inscritos;
        qCard.body.innerHTML = "";
        qCard.body.appendChild(h("div", { class: "kpi-linha" }, [h("strong", { class: "k-big", text: String(d.inscritos) }), h("span", { class: "sub", text: d.inscritos === 1 ? " pessoa recebe os avisos" : " pessoas recebem os avisos" })]));
        if (!d.programas.length) { qCard.body.appendChild(h("p", { class: "sub", text: "Ninguém pediu aviso de programa ainda. No app, cada programa tem um sininho para isso." })); return; }
        qCard.body.appendChild(table([{ key: "programa", label: "Programa" }, { key: "n", label: "Pediram aviso", num: true }], d.programas.map(function (p) {
          return { programa: p.programa === "__noticias_linhares" ? "📰 Notícias de Linhares" : p.programa, n: p.n };
        })));
      }).catch(function (e) { qCard.body.innerHTML = ""; semDados(qCard.body, e.message); });
    }

    var lCard = card({ title: "Avisos enviados", span: 12 });
    function drawList() {
      lCard.body.innerHTML = "";
      if (!notifs().length) return semDados(lCard.body, "Nenhum aviso enviado ainda. Os que você mandar aparecem aqui.");
      lCard.body.appendChild(table([
        { key: "titulo", label: "Título" }, { key: "msg", label: "Mensagem" }, { key: "quando", label: "Quando" }, { key: "ab", label: "Chegou para", num: true }
      ], notifs().map(function (n) {
        return { titulo: n.titulo, msg: n.msg || "", quando: n.quando, ab: n.enviados == null ? "—" : n.enviados };
      })));
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault(); var v = formData(f);
      if (!v.titulo || !v.msg) { toast("Preencha título e mensagem."); return; }
      if (!API || !cr) { toast("Entre no painel primeiro."); return; }
      var quem = total == null ? "todos que ativaram os avisos" : (total === 1 ? "1 pessoa" : total + " pessoas");
      if (!confirm("Mandar este aviso agora para " + quem + "?\n\n" + v.titulo + "\n" + v.msg)) return;
      var bt = f.querySelector("button[type=submit]"); bt.disabled = true;
      pedirApi("POST", "/api/push/enviar", { titulo: v.titulo, msg: v.msg }).then(function (r) {
        var list = notifs();
        list.unshift({ titulo: v.titulo, msg: v.msg, quando: new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), status: "enviada", enviados: r.enviados });
        localStorage.setItem(NOTIF_KEY, JSON.stringify(list.slice(0, 100)));
        f.reset(); drawList(); drawQuem();
        toast(r.enviados ? "Aviso enviado para " + r.enviados + (r.enviados === 1 ? " pessoa." : " pessoas.") : "Ninguém ativou os avisos ainda, então não foi para ninguém.");
      }).catch(function (er) { toast(er.message); }).then(function () { bt.disabled = false; });
    });
    drawList(); drawQuem();
    g.appendChild(fCard.el);
    g.appendChild(qCard.el);
    g.appendChild(lCard.el);
  };

  // ---------- SORTEIOS ----------
  var WIN_KEY = "pontal-painel-ganhadores";
  PAGES.sorteios = function (g) {
    var so = K.sorteio;
    var cfg = card({ title: "Sorteio em andamento", desc: "Aparece na aba Ofertas do app", span: 5 });
    var f = h("form", { class: "form" }, [
      h("div", { class: "item" }, [h("div", { class: "it-main" }, [h("strong", { text: "Mostrar no app" })]), toggle(so.ativo, "Sorteio ativo", function (v) { so.ativo = v; saveConteudo(); })]),
      field("Prêmio", "titulo", so.titulo), field("Descrição", "descricao", so.descricao),
      h("div", { class: "row2" }, [field("Patrocinador", "patrocinador", so.patrocinador), field("Data do sorteio", "data", so.data)]),
      field("Palavra para participar (WhatsApp)", "palavraChave", so.palavraChave),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, ["Salvar"])])
    ]);
    f.addEventListener("submit", function (e) { e.preventDefault(); Object.assign(so, formData(f)); saveConteudo(); toast("Sorteio salvo."); });
    cfg.body.appendChild(f);
    g.appendChild(cfg.el);

    var P = participantes();
    var dr = card({ title: "Sortear ganhador", desc: P.length + (P.length === 1 ? " participante" : " participantes"), kind: "manual", span: 7 });
    var box = h("div", { class: "draw-box" }, [h("div", { class: "draw-name", text: P.length ? "Pronto para sortear" : "Sem participantes" }), h("div", { class: "draw-city", text: P.length ? so.titulo : "Cole a lista de participantes abaixo" })]);
    var btn = h("button", { class: "btn btn-primary", type: "button" }, [icon("gift"), "Sortear agora"]);
    box.appendChild(btn);
    dr.body.appendChild(box);
    var winners = h("div", { style: "margin-top:16px" });
    function drawWinners() {
      winners.innerHTML = "";
      var w = JSON.parse(localStorage.getItem(WIN_KEY) || "[]");
      if (!w.length) return;
      winners.appendChild(h("h3", { text: "Ganhadores", style: "font-size:13px;color:var(--text-2);margin-bottom:6px" }));
      winners.appendChild(table([{ key: "nome", label: "Nome" }, { key: "cidade", label: "Cidade" }, { key: "premio", label: "Prêmio" }, { key: "data", label: "Data", num: true }], w));
    }
    btn.disabled = !P.length;
    btn.addEventListener("click", function () {
      if (!P.length) return;
      var i = 0, n = 26 + Math.floor(Math.random() * 10);
      box.classList.remove("winner"); btn.disabled = true;
      (function spin() {
        var p = P[(crypto.getRandomValues(new Uint32Array(1))[0]) % P.length];
        box.querySelector(".draw-name").textContent = p.nome;
        box.querySelector(".draw-city").textContent = p.cidade;
        if (++i < n) { setTimeout(spin, 40 + i * 6); return; }
        box.classList.add("winner"); btn.disabled = false;
        var w = JSON.parse(localStorage.getItem(WIN_KEY) || "[]");
        w.unshift({ nome: p.nome, cidade: p.cidade, premio: so.titulo, data: new Date().toLocaleDateString("pt-BR") });
        localStorage.setItem(WIN_KEY, JSON.stringify(w.slice(0, 20)));
        drawWinners(); toast("Ganhador(a): " + p.nome + "!");
      })();
    });
    dr.body.appendChild(winners);
    drawWinners();
    g.appendChild(dr.el);

    var pc = card({ title: "Participantes", desc: "Quem mandou a palavra-chave no WhatsApp. Um por linha, no formato: Nome - Cidade", kind: "manual", span: 12 });
    var ta = h("textarea", { name: "lista", style: "min-height:180px", placeholder: "Maria da Silva - Linhares\nJoão Souza - Sooretama" });
    ta.value = localStorage.getItem(PART_KEY) || "";
    var pf = h("form", { class: "form" }, [h("label", null, ["Lista de participantes", ta]),
      h("div", { class: "form-actions" }, [
        h("button", { class: "btn", type: "button", onclick: function () { if (confirm("Apagar a lista de participantes?")) { localStorage.removeItem(PART_KEY); renderPage("sorteios"); } } }, ["Limpar lista"]),
        h("button", { class: "btn btn-primary", type: "submit" }, ["Salvar lista"])
      ])]);
    pf.addEventListener("submit", function (e) { e.preventDefault(); localStorage.setItem(PART_KEY, ta.value); renderPage("sorteios"); toast(participantes().length + " participantes salvos."); });
    pc.body.appendChild(pf);
    g.appendChild(pc.el);
  };
  var PART_KEY = "pontal-painel-participantes";
  function participantes() {
    var vistos = {};
    return (localStorage.getItem(PART_KEY) || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean)
      .map(function (l) { var p = l.split(/\s+[-–—]\s+|\s*[;,|]\s*/); return { nome: p[0], cidade: p[1] || "" }; })
      .filter(function (p) { var k = p.nome.toLowerCase(); if (vistos[k]) return false; vistos[k] = 1; return true; });
  }

  // ---------- CAMPANHAS ----------
  var CAMP_KEY = "pontal-painel-campanhas";
  function campanhas() {
    try { var x = JSON.parse(localStorage.getItem(CAMP_KEY) || "null"); if (x) return x; } catch (e) { /* */ }
    return [];
  }
  PAGES.campanhas = function (g) {
    var lista = campanhas();
    if (!lista.length) {
      var ec = card({ title: "Campanhas", span: 12 });
      semDados(ec.body, "Nenhuma campanha ainda. Crie a primeira no formulário abaixo e acompanhe a meta aqui.");
      g.appendChild(ec.el);
    }
    lista.forEach(function (c, idx) {
      var p = Math.min(100, c.atual / c.meta * 100);
      var bar = h("div", { class: "progress" }, [h("span")]); bar.firstChild.style.width = p + "%";
      var inp = h("input", { type: "number", min: "0", value: String(c.atual), "aria-label": "Resultado atual de " + c.nome, style: "width:110px" });
      var stSel = h("select", { "aria-label": "Situação de " + c.nome }, [["agendada", "Agendada"], ["ativa", "Ativa"], ["encerrada", "Encerrada"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
      stSel.value = c.status;
      function salvar() { lista[idx].atual = +inp.value || 0; lista[idx].status = stSel.value; localStorage.setItem(CAMP_KEY, JSON.stringify(lista)); renderPage("campanhas"); }
      g.appendChild(h("section", { class: "card camp span-6" }, [
        h("div", { class: "card-head" }, [h("div", null, [h("h2", { text: c.nome }), h("p", { text: c.anunciante + " · " + c.inicio + " a " + c.fim })]), h("div", { class: "card-tools" }, [statusBadge(c.status)])]),
        h("div", { class: "camp-meta" }, [h("span", { text: nf.format(c.atual) + " de " + nf.format(c.meta) + " " + c.unidade }), h("strong", { text: Math.round(p) + "%" })]),
        bar,
        h("div", { class: "camp-edit" }, [h("label", null, ["Resultado atual ", inp]), stSel,
          h("button", { class: "btn btn-sm", type: "button", onclick: salvar }, ["Atualizar"]),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover " + c.nome, onclick: function () {
            if (!confirm("Remover a campanha " + c.nome + "?")) return; lista.splice(idx, 1); localStorage.setItem(CAMP_KEY, JSON.stringify(lista)); renderPage("campanhas");
          } }, [icon("trash")])])
      ]));
    });
    var fc = card({ title: "Nova campanha", span: 12 });
    var f = h("form", { class: "form" }, [
      h("div", { class: "row2" }, [field("Nome", "nome"), field("Anunciante", "anunciante", "Pontal FM")]),
      h("div", { class: "row2" }, [field("Início", "inicio", "", "text", "dd/mm"), field("Fim", "fim", "", "text", "dd/mm")]),
      h("div", { class: "row2" }, [field("Meta", "meta", "100", "number"), field("Medida", "unidade", "participações")]),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("plus"), "Criar campanha"])])
    ]);
    f.addEventListener("submit", function (e) {
      e.preventDefault(); var v = formData(f);
      if (!v.nome) { toast("Dê um nome para a campanha."); return; }
      var list = campanhas();
      list.unshift({ nome: v.nome, anunciante: v.anunciante, inicio: v.inicio, fim: v.fim, meta: +v.meta || 100, atual: 0, unidade: v.unidade, status: "agendada" });
      localStorage.setItem(CAMP_KEY, JSON.stringify(list));
      renderPage("campanhas"); toast("Campanha criada.");
    });
    fc.body.appendChild(f);
    g.appendChild(fc.el);
  };

  // ---------- TESTE DE ESCUTA ----------
  PAGES.teste = function (g) {
    var sc = card({ title: "Situação do servidor", desc: "Lido direto do servidor de transmissão", kind: "real", span: 6 });
    var list = h("div", { class: "check-list" });
    sc.body.appendChild(list);
    function row(label, val, st) {
      return h("div", { class: "check" }, [h("span", { class: "c-label", text: label }), st ? statusBadge(st) : null, h("span", { class: "c-val", text: val })]);
    }
    function drawStatus() {
      list.innerHTML = "";
      var d = live.stats;
      if (!d) { list.appendChild(row("Servidor", live.ok === false ? "Sem resposta" : "Consultando…", live.ok === false ? "falha" : null)); return; }
      list.appendChild(row("Transmissão", d.streamstatus === 1 ? "No ar" : "Fora do ar", d.streamstatus === 1 ? "ok" : "falha"));
      list.appendChild(row("Qualidade (bitrate)", d.bitrate + " kbps", +d.bitrate >= 96 ? "ok" : "atencao"));
      list.appendChild(row("Taxa de amostragem", nf.format(d.samplerate) + " Hz"));
      list.appendChild(row("Formato", d.content === "audio/mpeg" ? "MP3" : d.content));
      list.appendChild(row("Ouvintes agora", nf.format(d.currentlisteners) + " (pico " + d.peaklisteners + ")"));
      list.appendChild(row("No ar sem parar há", uptime(d.streamuptime)));
      list.appendChild(row("Música tocando agora", d.songtitle || "—"));
    }
    liveHooks.push(drawStatus);
    drawStatus();
    g.appendChild(sc.el);

    var tc = card({ title: "Teste de escuta", desc: "Conecta como um ouvinte e mede quanto tempo o áudio leva para começar", kind: "real", span: 6 });
    var res = h("div", { class: "check-list" });
    var btn = h("button", { class: "btn btn-primary", type: "button" }, [icon("play"), "Iniciar teste"]);
    var audio = $("testAudio");
    var t0 = 0, timer = null, testing = false;
    function endTest(ok, msg) {
      clearTimeout(timer); testing = false;
      res.innerHTML = "";
      res.appendChild(row("Resultado", msg, ok ? "ok" : "falha"));
      if (ok) {
        var secs = (performance.now() - t0) / 1000;
        res.appendChild(row("Tempo até começar a tocar", nf.format(Math.round(secs * 10) / 10) + " s", secs < 3 ? "ok" : secs < 6 ? "atencao" : "falha"));
        res.appendChild(row("Avaliação", secs < 3 ? "Ótimo" : secs < 6 ? "Aceitável" : "Lento"));
      }
      btn.lastChild.textContent = "Testar de novo";
      setTimeout(function () { audio.pause(); audio.removeAttribute("src"); audio.load(); }, ok ? 4000 : 0);
    }
    btn.addEventListener("click", function () {
      if (testing) return;
      testing = true;
      res.innerHTML = ""; res.appendChild(row("Conectando ao ao vivo…", "aguarde"));
      t0 = performance.now();
      audio.volume = 0.6;
      audio.src = C.stream;
      audio.play().catch(function () { endTest(false, "O navegador bloqueou o áudio"); });
      timer = setTimeout(function () { endTest(false, "Não começou em 15 s"); }, 15000);
    });
    audio.addEventListener("playing", function () { if (testing) endTest(true, "Áudio chegando normalmente (você vai ouvir 4 s)"); });
    audio.addEventListener("error", function () { if (testing) endTest(false, "Erro ao conectar na transmissão"); });
    tc.body.appendChild(btn);
    tc.body.appendChild(h("div", { style: "height:14px" }));
    tc.body.appendChild(res);
    g.appendChild(tc.el);
  };

  // ===================================================================
  //  FORMULÁRIOS E CONTEÚDO
  // ===================================================================
  function field(label, name, value, type, placeholder) {
    return h("label", null, [label, h("input", { name: name, type: type || "text", value: value || "", placeholder: placeholder || "" })]);
  }
  function formData(f) {
    var o = {};
    Array.prototype.forEach.call(f.elements, function (e) { if (e.name) o[e.name] = e.value.trim(); });
    return o;
  }
  function toggle(on, label, fn) {
    var inp = h("input", { type: "checkbox", "aria-label": label });
    inp.checked = !!on;
    inp.addEventListener("change", function () { fn(inp.checked); toast(inp.checked ? "Ativado" : "Desativado"); });
    return h("span", { class: "switch" }, [inp, h("span")]);
  }
  function loadConteudo() {
    try { var x = JSON.parse(localStorage.getItem("pontal-conteudo") || "null"); if (x && x.banners) return Object.assign(JSON.parse(JSON.stringify(window.RADIO_CONTEUDO)), x); } catch (e) { /* */ }
    return JSON.parse(JSON.stringify(window.RADIO_CONTEUDO));
  }
  function saveConteudo() {
    try { localStorage.setItem("pontal-conteudo", JSON.stringify(K)); return true; }
    catch (e) { toast("Espaço cheio: remova algumas imagens antigas ou use fotos menores."); return false; }
  }

  // ---------- IMAGENS ----------
  // A foto escolhida é reduzida aqui mesmo (sem enviar para lugar nenhum) e
  // guardada junto do conteúdo. Vai para o site no arquivo conteudo.js.
  function reduzirImagem(file, maxW, maxH) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type)) { reject(new Error("tipo")); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var r = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
        var w = Math.round(img.naturalWidth * r), hgt = Math.round(img.naturalHeight * r);
        var cv = document.createElement("canvas"); cv.width = w; cv.height = hgt;
        cv.getContext("2d").drawImage(img, 0, 0, w, hgt);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL("image/jpeg", 0.8));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("formato")); };
      img.src = url;
    });
  }
  function srcImg(v) { return !v ? "" : /^(data:|https?:)/.test(v) ? v : "../" + v; }
  function formato(tam) { return tam[0] === tam[1] ? "quadrada" : tam[0] > tam[1] ? "deitada" : "em pé"; }
  // link de uma imagem que já está na internet (site da loja, Instagram aberto no navegador...)
  function pedirLink(ok) {
    var u = prompt("Cole aqui o link da imagem (começa com https://).\nDica: no navegador, toque e segure a foto e escolha “Copiar endereço da imagem”.");
    if (u === null) return;
    u = u.trim();
    if (!/^https://S+$/i.test(u)) { toast("Esse link não parece de imagem. Ele precisa começar com https://"); return; }
    toast("Conferindo a imagem…");
    var im = new Image();
    im.onload = function () { ok(u); toast("Imagem pronta."); };
    im.onerror = function () { toast("Não consegui abrir esse link. Tente escolher a foto pela galeria."); };
    im.src = u;
  }
  // campo "Imagem": prévia + escolher + remover. get() devolve o valor atual.
  function imagePicker(atual, tam, onChange) {
    var val = atual || "";
    var prev = h("div", { class: "img-prev" });
    var inp = h("input", { type: "file", accept: "image/*", hidden: "hidden" });
    var rm = h("button", { class: "btn btn-sm", type: "button" }, ["Remover"]);
    function show() {
      prev.innerHTML = "";
      if (val) { var im = h("img", { alt: "" }); im.src = srcImg(val); prev.appendChild(im); }
      else prev.appendChild(h("span", { text: "Sem imagem" }));
      rm.hidden = !val;
    }
    inp.addEventListener("change", function () {
      var f = inp.files[0]; if (!f) return;
      toast("Preparando a imagem…");
      reduzirImagem(f, tam[0], tam[1]).then(function (d) { val = d; show(); if (onChange) onChange(val); toast("Imagem pronta."); })
        .catch(function () { toast("Não consegui abrir essa imagem. Use JPG ou PNG."); });
      inp.value = "";
    });
    rm.addEventListener("click", function () { val = ""; show(); if (onChange) onChange(val); });
    show();
    var el = h("div", { class: "img-field" }, [prev, h("div", { class: "img-actions" }, [
      h("button", { class: "btn btn-sm btn-primary", type: "button", onclick: function () { inp.click(); } }, [icon("image"), "Escolher foto"]),
      h("button", { class: "btn btn-sm", type: "button", onclick: function () {
        pedirLink(function (u) { val = u; show(); if (onChange) onChange(val); });
      } }, ["Colar link da internet"]),
      rm, inp,
      h("small", { class: "sub", text: "No celular abre a galeria ou a câmera. Tamanho ideal: " + tam[0] + " × " + tam[1] + " px (" + formato(tam) + ")" })
    ])]);
    return { el: el, get: function () { return val; } };
  }
  // miniatura clicável na lista, para trocar a imagem de um item que já existe
  function thumbEdit(item, tam, redraw, campo) {
    campo = campo || "imagem";
    var inp = h("input", { type: "file", accept: "image/*", hidden: "hidden" });
    var b = h("button", { class: "thumb-edit", type: "button", title: "Trocar imagem", "aria-label": "Trocar imagem" }, [inp]);
    if (item[campo]) { var im = h("img", { alt: "" }); im.src = srcImg(item[campo]); b.appendChild(im); }
    else b.appendChild(icon("image"));
    b.addEventListener("click", function (e) { if (e.target !== inp) inp.click(); });
    inp.addEventListener("change", function () {
      var f = inp.files[0]; if (!f) return;
      reduzirImagem(f, tam[0], tam[1]).then(function (d) {
        var antes = item[campo]; item[campo] = d;
        if (!saveConteudo()) item[campo] = antes; else toast("Imagem trocada.");
        redraw();
      }).catch(function () { toast("Não consegui abrir essa imagem. Use JPG ou PNG."); });
    });
    return b;
  }
  var TAM_BANNER = [1200, 600], TAM_OFERTA = [800, 450], TAM_NOTICIA = [1000, 560], TAM_EQUIPE = [600, 600], TAM_GALERIA = [1200, 1200];
  function exportConteudo() {
    var txt = "// Conteúdo comercial da Pontal FM — gerado pelo painel em " + new Date().toLocaleString("pt-BR") + "\n" +
      "window.RADIO_CONTEUDO = " + JSON.stringify(K, null, 2) + ";\n";
    var a = h("a", { href: URL.createObjectURL(new Blob([txt], { type: "text/javascript" })), download: "conteudo.js" });
    document.body.appendChild(a); a.click(); a.remove();
    toast("Arquivo conteudo.js baixado.");
  }

  // ===================================================================
  //  NAVEGAÇÃO
  // ===================================================================
  //  O painel tem 6 seções. Cada uma junta pedaços das telas antigas
  //  (que continuam fazendo o trabalho de salvar) em abas simples.
  var holder = $("pages");

  // nomes antigos -> onde estão agora (as telas antigas chamam renderPage("anunciantes") etc.)
  var ALIAS = {
    geral: "inicio", ouvintes: "audiencia/radio", site: "conteudo/noticias", publicidade: "conteudo/banners",
    notificacoes: "avisos/avisos", sorteios: "avisos/sorteios", campanhas: "anunciantes/campanhas",
    teste: "transmissao/teste", anunciantes: "anunciantes/contratos"
  };
  // quadros que só aparecem quando têm o que mostrar
  var SOMEM_VAZIOS = ["Crescimento mensal", "Cidades dos ouvintes", "Locutores mais populares", "Desempenho dos anúncios", "Como esses números vão funcionar"];
  function tituloDe(el) {
    var t = el.querySelector && el.querySelector(".card-head h2, .k-label span");
    return t ? t.textContent.trim() : "";
  }
  // desenha uma tela antiga e fica só com os quadros pedidos
  function pegar(nome, g, manter, tirar) {
    var tmp = h("div");
    PAGES[nome](tmp);
    Array.prototype.slice.call(tmp.children).forEach(function (c) {
      var t = tituloDe(c);
      if (t === "Salvo direto no site") return;                       // o aviso "Tudo salvo" já mostra isso
      if (t === "Publicar alterações") { g.appendChild(c); return; }  // só sem servidor
      if (manter && manter.indexOf(t) < 0) return;
      if (tirar && tirar.indexOf(t) >= 0) return;
      if (SOMEM_VAZIOS.indexOf(t) >= 0 && c.querySelector(".empty-state")) return;
      g.appendChild(c);
    });
  }
  function ajuda(g, txt) { g.appendChild(h("p", { class: "ajuda span-12", text: txt })); }

  // barra de abas no alto da seção
  function abas(g, secao, lista, atual) {
    var aba = lista.filter(function (a) { return a.id === atual; })[0] || lista[0];
    var barra = h("div", { class: "abas span-12", role: "tablist" });
    lista.forEach(function (a) {
      barra.appendChild(h("button", {
        type: "button", role: "tab", class: "aba" + (a === aba ? " on" : ""), "aria-selected": a === aba ? "true" : "false",
        onclick: function () { renderPage(secao + "/" + a.id); }
      }, [a.nome]));
    });
    g.appendChild(barra);
    if (aba.ajuda) ajuda(g, aba.ajuda);
    aba.desenhar(g);
    return aba.id;
  }

  // números do site para o Início (visitantes e plays de hoje)
  function numerosDoSite(pronto) {
    var API = String(C.api || "").replace(/\/+$/, ""), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    if (!API || !cr) return;
    fetch(API + "/api/estatisticas", { headers: { Authorization: "Bearer " + cr }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d && d.novo) pronto(d.novo); }).catch(function () { /* sem rede */ });
  }

  // ---------- BOLETIM DE NOTÍCIAS PARA O LOCUTOR ----------
  var BOLETIM_AREAS = [["regiao", "Linhares", 4], ["es", "Espírito Santo", 2], ["brasil", "Brasil", 2]];
  function frasePrincipal(resumo, titulo) {
    var r = String(resumo || "").replace(/\s+/g, " ").trim();
    if (!r) return "";
    var m = r.match(/^.+?[.!?](?=\s|$)/);
    var f = m ? m[0] : "";
    if (!f || f.length < 25 || f.length > 260) return "";
    if (titulo && f.toLowerCase().indexOf(String(titulo).toLowerCase().slice(0, 30)) === 0) return "";
    return f;
  }
  function boletim(g) {
    var c = card({ title: "Boletim de notícias", desc: "Pronto para ler no ar. Sempre citando de onde veio a notícia.", span: 12 });
    g.appendChild(c.el);
    c.body.appendChild(h("p", { class: "sub", text: "Carregando as notícias…" }));
    var marcadas = {};
    fetch("../dados/noticias.json", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) {
        var L = d.noticias || [];
        c.body.innerHTML = "";
        if (!L.length) { semDados(c.body, "O robô ainda não trouxe notícias. Tente de novo daqui a pouco."); return; }
        var quando = d.atualizado ? new Date(d.atualizado).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
        if (quando) c.body.appendChild(h("p", { class: "sub hint", text: "Notícias atualizadas em " + quando + "." }));
        var colunas = h("div", { class: "boletim" });
        var escolha = h("div", { class: "boletim-escolha" });
        var saida = h("textarea", { class: "boletim-texto", "aria-label": "Texto do boletim", rows: "18" });
        function montarTexto() {
          var agora = new Date();
          var dia = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
          var hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
          var partes = ["Boletim Pontal FM. Hoje é " + dia + "" + ", " + hora.replace(":", "h") + ".", ""];
          BOLETIM_AREAS.forEach(function (a) {
            var itens = L.filter(function (n) { return n.area === a[0] && marcadas[n.link]; });
            if (!itens.length) return;
            partes.push(a[0] === "regiao" ? "Aqui em Linhares:" : a[0] === "es" ? "No Espírito Santo:" : "No Brasil:");
            itens.forEach(function (n) {
              var f = frasePrincipal(n.resumo, n.titulo);
              partes.push("• " + n.titulo.replace(/\s*[;:]\s*veja.*$/i, "") + ". " + (f ? f + " " : "") + "A informação é de " + (n.fonte || "fonte local") + ".");
            });
            partes.push("");
          });
          partes.push("Essas foram as notícias da Pontal FM. Mais notícias no app e no site pontalfmlinhares.com.br.");
          saida.value = partes.join("\n");
        }
        BOLETIM_AREAS.forEach(function (a) {
          var itens = L.filter(function (n) { return n.area === a[0]; }).slice(0, 12);
          if (!itens.length) return;
          escolha.appendChild(h("h3", { class: "boletim-area", text: a[1] }));
          itens.forEach(function (n, i) {
            if (i < a[2]) marcadas[n.link] = true;
            var cb = h("input", { type: "checkbox" }); cb.checked = !!marcadas[n.link];
            cb.addEventListener("change", function () { if (cb.checked) marcadas[n.link] = true; else delete marcadas[n.link]; montarTexto(); });
            escolha.appendChild(h("label", { class: "boletim-item" }, [cb, h("span", null, [
              h("strong", { text: n.titulo }),
              h("small", { text: (n.fonte || "") + (n.policial ? " · Polícia" : "") + (n.data ? " · " + new Date(n.data).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "") })
            ])]));
          });
        });
        var copiar = h("button", { class: "btn btn-primary", type: "button", onclick: function () {
          var ok = function () { toast("Boletim copiado. É só colar onde quiser."); };
          if (navigator.clipboard) navigator.clipboard.writeText(saida.value).then(ok, function () { saida.select(); document.execCommand("copy"); ok(); });
          else { saida.select(); document.execCommand("copy"); ok(); }
        } }, [icon("copy"), "Copiar boletim"]);
        var ouvir = ("speechSynthesis" in window) ? h("button", { class: "btn", type: "button", onclick: function () {
          if (speechSynthesis.speaking) { speechSynthesis.cancel(); ouvir.lastChild.textContent = "Ouvir uma prévia"; return; }
          var u = new SpeechSynthesisUtterance(saida.value.replace(/•/g, "")); u.lang = "pt-BR"; u.rate = 1.05;
          u.onend = function () { ouvir.lastChild.textContent = "Ouvir uma prévia"; };
          speechSynthesis.speak(u); ouvir.lastChild.textContent = "Parar prévia";
        } }, [icon("play"), "Ouvir uma prévia"]) : null;
        colunas.appendChild(escolha);
        colunas.appendChild(h("div", { class: "boletim-saida" }, [saida, h("div", { class: "form-actions", style: "justify-content:flex-start;gap:10px" }, [copiar, ouvir])]));
        c.body.appendChild(colunas);
        montarTexto();
      })
      .catch(function () { c.body.innerHTML = ""; semDados(c.body, "Não deu para carregar as notícias agora. Tente de novo em instantes."); });
  }

  // ---------- RECADOS PUBLICADOS PELOS OUVINTES ----------
  function recadosDosOuvintes(g) {
    var API = String(C.api || "").replace(/\/+$/, ""), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    var c = card({ title: "Recados publicados pelos ouvintes", desc: "Aparecem no mural na hora. Você pode tirar do mural e voltar quando quiser.", span: 12 });
    g.appendChild(c.el);
    if (!API || !cr) { semDados(c.body, "Entre no painel para ver os recados."); return; }
    function carregar() {
      fetch(API + "/api/recados/todos", { headers: { Authorization: "Bearer " + cr }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (d) {
          var L = d.recados || [];
          c.body.innerHTML = "";
          if (!L.length) { semDados(c.body, "Nenhum recado publicado ainda."); return; }
          var list = h("div", { class: "items" });
          L.forEach(function (r) {
            var bt = h("button", { class: "btn btn-sm", type: "button", onclick: function () {
              bt.disabled = true;
              fetch(API + "/api/recados/" + r.id + "/ocultar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + cr }, body: JSON.stringify({ oculto: !r.oculto }) })
                .then(function (x) { if (!x.ok) throw 0; toast(r.oculto ? "Recado de volta no mural." : "Recado tirado do mural."); carregar(); })
                .catch(function () { bt.disabled = false; toast("Não deu agora. Tente de novo."); });
            } }, [r.oculto ? "Voltar ao mural" : "Tirar do mural"]);
            var foto = h("img", { src: r.foto || "", alt: "", class: "avatar-redondo" });
            list.appendChild(h("div", { class: "item" + (r.oculto ? " apagado" : "") }, [foto,
              h("div", { class: "it-main" }, [
                h("strong", { text: r.nome + (r.bairro ? " · " + r.bairro : "") + (r.oculto ? " · fora do mural" : "") }),
                h("small", { class: "texto-inteiro", text: r.texto + " · " + new Date(r.criado).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })
              ]), bt]));
          });
          c.body.appendChild(list);
        })
        .catch(function () { c.body.innerHTML = ""; semDados(c.body, "Não deu para carregar agora. Tente de novo em instantes."); });
    }
    c.body.appendChild(h("p", { class: "sub", text: "Carregando…" }));
    carregar();
  }

  // ---------- COMENTÁRIOS NAS NOTÍCIAS ----------
  function comentariosDasNoticias(g) {
    var API = String(C.api || "").replace(/\/+$/, ""), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    var c = card({ title: "Comentários nas notícias", desc: "Nenhum comentário aparece no app sem você aprovar. Quem comenta como anônimo aparece como “Anônimo” para os outros, mas aqui você vê quem foi.", span: 12 });
    g.appendChild(c.el);
    if (!API || !cr) { semDados(c.body, "Entre no painel para ver os comentários."); return; }
    function tituloDa(id) {
      var n = ((typeof K !== "undefined" && K && K.noticias) || []).filter(function (x) { return x.id === id; })[0];
      return n ? n.titulo : "Notícia removida";
    }
    function carregar() {
      fetch(API + "/api/comentarios/todos", { headers: { Authorization: "Bearer " + cr }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
        .then(function (d) {
          var L = d.comentarios || [];
          c.body.innerHTML = "";
          if (!L.length) { semDados(c.body, "Nenhum comentário ainda."); return; }
          var list = h("div", { class: "items" });
          var pend = L.filter(function (r) { return !r.aprovado && !r.oculto; }).length;
          c.body.appendChild(h("p", { class: "sub", text: pend ? pend + (pend > 1 ? " comentários esperando" : " comentário esperando") + " a sua aprovação." : "Nenhum comentário esperando aprovação." }));
          function mudar(r, aprovar, msg, bts) {
            bts.forEach(function (b) { b.disabled = true; });
            fetch(API + "/api/comentarios/" + r.id + "/aprovar", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + cr }, body: JSON.stringify({ aprovado: aprovar }) })
              .then(function (x) { if (!x.ok) throw 0; toast(msg); carregar(); })
              .catch(function () { bts.forEach(function (b) { b.disabled = false; }); toast("Não deu agora. Tente de novo."); });
          }
          L.forEach(function (r) {
            var pendente = !r.aprovado && !r.oculto, bts = [];
            if (pendente) {
              bts.push(h("button", { class: "btn btn-sm btn-primary", type: "button", onclick: function () { mudar(r, true, "Comentário aprovado: já aparece na notícia.", bts); } }, ["Aprovar"]));
              bts.push(h("button", { class: "btn btn-sm", type: "button", onclick: function () { mudar(r, false, "Comentário recusado. Ele não aparece no app.", bts); } }, ["Recusar"]));
            } else if (r.aprovado) {
              bts.push(h("button", { class: "btn btn-sm", type: "button", onclick: function () { mudar(r, false, "Comentário tirado do ar.", bts); } }, ["Tirar do ar"]));
            } else {
              bts.push(h("button", { class: "btn btn-sm", type: "button", onclick: function () { mudar(r, true, "Comentário aprovado: já aparece na notícia.", bts); } }, ["Aprovar"]));
            }
            var foto = h("img", { src: r.foto || "", alt: "", class: "avatar-redondo" });
            var estado = pendente ? " · ESPERANDO APROVAÇÃO" : r.aprovado ? " · no ar" : " · recusado";
            var quem = r.nome + (r.bairro ? " · " + r.bairro : "") + (r.anonimo ? " · comentou como anônimo" : "") + (r.whatsapp ? " · " + r.whatsapp : "") + estado;
            list.appendChild(h("div", { class: "item" + (pendente ? "" : r.aprovado ? "" : " apagado") }, [foto,
              h("div", { class: "it-main" }, [
                h("strong", { text: quem }),
                h("small", { class: "texto-inteiro", text: "“" + r.texto + "” · em: " + tituloDa(r.noticia) + " · " + new Date(r.criado).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) })
              ]), h("div", { style: "display:flex;gap:6px;flex-wrap:wrap" }, bts)]));
          });
          c.body.appendChild(list);
        })
        .catch(function () { c.body.innerHTML = ""; semDados(c.body, "Não deu para carregar agora. Tente de novo em instantes."); });
    }
    c.body.appendChild(h("p", { class: "sub", text: "Carregando…" }));
    carregar();
  }

  // ---------- OUVINTES CADASTRADOS (card do app) ----------
  function ouvintesCadastrados(g) {
    var API = String(C.api || "").replace(/\/+$/, ""), cr = "";
    try { cr = localStorage.getItem("pontal-painel-cracha") || ""; } catch (e) { /* ignora */ }
    var c = card({ title: "Ouvintes cadastrados", desc: "Quem preencheu o cadastro no app ou no site. Bom para sorteios e para falar com o ouvinte.", span: 12 });
    g.appendChild(c.el);
    if (!API || !cr) { semDados(c.body, "Entre no painel para ver os cadastros."); return; }
    c.body.appendChild(h("p", { class: "sub", text: "Carregando…" }));
    function fone(n) { var d = String(n || "").replace(/^55/, ""); return d.length === 11 ? "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7) : d.length === 10 ? "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6) : d; }
    fetch(API + "/api/ouvintes", { headers: { Authorization: "Bearer " + cr }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (d) {
        var L = d.ouvintes || [];
        c.body.innerHTML = "";
        if (!L.length) { semDados(c.body, "Ninguém se cadastrou ainda. O cadastro aparece sozinho para quem abre o app ou o site."); return; }
        var busca = h("input", { type: "search", placeholder: "Procurar por nome ou bairro", "aria-label": "Procurar", style: "flex:1;min-width:180px" });
        var baixar = h("button", { class: "btn", type: "button", onclick: function () {
          var linhas = [["Nome", "Bairro", "Cidade", "WhatsApp", "Cadastro"]].concat(L.map(function (o) {
            return [o.nome, o.bairro || "", o.cidade || "", fone(o.whatsapp), new Date(o.criado).toLocaleDateString("pt-BR")];
          }));
          var csv = "﻿" + linhas.map(function (l) { return l.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(";"); }).join("\r\n");
          var a = document.createElement("a");
          a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
          a.download = "ouvintes-pontal-fm.csv"; document.body.appendChild(a); a.click(); a.remove();
        } }, [icon("download"), "Baixar planilha"]);
        c.body.appendChild(h("div", { class: "kpi-linha" }, [h("strong", { class: "k-big", text: String(L.length) }), h("span", { class: "sub", text: L.length === 1 ? " ouvinte cadastrado" : " ouvintes cadastrados" })]));
        c.body.appendChild(h("div", { class: "form-actions", style: "justify-content:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:12px" }, [busca, baixar]));
        var caixa = h("div");
        c.body.appendChild(caixa);
        function desenhar() {
          var q = busca.value.trim().toLowerCase();
          var V = L.filter(function (o) { return !q || (o.nome + " " + (o.bairro || "")).toLowerCase().indexOf(q) > -1; });
          caixa.innerHTML = "";
          caixa.appendChild(table([
            { key: "f", label: "" }, { key: "nome", label: "Nome" }, { key: "bairro", label: "Bairro" }, { key: "w", label: "WhatsApp" }, { key: "quando", label: "Cadastro" }
          ], V.slice(0, 500).map(function (o) {
            var n = String(o.whatsapp || "");
            return {
              f: o.foto ? h("img", { src: o.foto, alt: "", class: "avatar-redondo", loading: "lazy" }) : "",
              nome: o.nome, bairro: o.bairro || "—",
              w: n ? h("a", { href: "https://wa.me/55" + n.replace(/^55/, ""), target: "_blank", rel: "noopener", text: fone(n) }) : "—",
              quando: new Date(o.criado).toLocaleDateString("pt-BR")
            };
          })));
          if (V.length > 500) caixa.appendChild(h("p", { class: "sub hint", text: "Mostrando 500. Baixe a planilha para ver todos." }));
        }
        busca.addEventListener("input", desenhar);
        desenhar();
      })
      .catch(function () { c.body.innerHTML = ""; semDados(c.body, "Não deu para carregar agora. Tente de novo em instantes."); });
  }

  var SECOES = {
    inicio: {
      titulo: "Início", sub: "Como a rádio está agora e atalhos para o que mais se faz",
      desenhar: function (g) {
        var k1 = kpi({ label: "Ouvindo agora", value: "—", foot: "Pessoas com a rádio tocando" });
        var k2 = kpi({ label: "No ar agora", value: "—", foot: "Pela programação" });
        var k3 = kpi({ label: "Visitantes hoje", value: "—", foot: "No site e no app" });
        var k4 = kpi({ label: "Plays hoje", value: "—", foot: "Vezes que deram play" });
        [k1, k2, k3, k4].forEach(function (k) { g.appendChild(k.el); });
        var agora = programaDe(partes(Date.now()));
        k2.val.textContent = agora || "—";
        k2.val.classList.add("k-texto");
        liveHooks.push(function () { if (live.stats) k1.val.textContent = nf.format(live.stats.currentlisteners); });
        numerosDoSite(function (n) {
          k3.val.textContent = nf.format(n.visitantes || 0);
          k4.val.textContent = nf.format(n.plays || 0);
        });

        // atalhos
        var at = card({ title: "O que você quer fazer?", span: 4 });
        [["Publicar uma notícia", "conteudo/noticias", "plus"], ["Trocar um banner", "conteudo/banners", "image"], ["Colocar uma oferta", "conteudo/ofertas", "gift"],
          ["Mandar aviso no celular", "avisos/avisos", "send"], ["Boletim para ler no ar", "transmissao/boletim", "send"], ["Cadastrar anunciante", "anunciantes/contratos", "briefcase"], ["Fazer um sorteio", "avisos/sorteios", "gift"]]
          .forEach(function (x) {
            at.body.appendChild(h("button", { class: "atalho", type: "button", onclick: function () { renderPage(x[1]); window.scrollTo(0, 0); } }, [icon(x[2]), x[0]]));
          });
        g.appendChild(at.el);
        pegar("geral", g, ["Ouvintes simultâneos"]);
        var grafico = g.lastChild;
        if (grafico && grafico.querySelector) {
          grafico.querySelector(".card-head h2").textContent = "Ouvintes nas últimas 2 horas";
          grafico.querySelector(".card-head p").textContent = "Atualiza sozinho a cada 10 segundos";
        }
      }
    },
    audiencia: {
      titulo: "Audiência", sub: "Quantas pessoas ouvem a rádio e visitam o site",
      desenhar: function (g, aba) {
        return abas(g, "audiencia", [
          { id: "radio", nome: "Ouvintes da rádio", ajuda: "Números do servidor da rádio. Os gráficos usam a média dos últimos 30 dias.",
            desenhar: function (gg) {
              pegar("geral", gg, null, ["Ouvintes simultâneos", "Horários de maior audiência", "No site agora", "Visitantes hoje", "Páginas vistas hoje", "Plays hoje", "Visitantes do site na semana", "Páginas mais vistas hoje"]);
              pegar("audiencia", gg, ["Mapa de audiência da semana", "Locutores mais populares"]);
            } },
          { id: "site", nome: "Site e app", ajuda: "Quem abriu o site pontalfmlinhares.com.br ou o app. Aqui são só números, sem nome de ninguém.",
            desenhar: function (gg) { visitasDoSite(gg); } },
          { id: "cadastrados", nome: "Ouvintes cadastrados", ajuda: "Nome, bairro e WhatsApp de quem se cadastrou pelo card que aparece no app.",
            desenhar: function (gg) { ouvintesCadastrados(gg); } }
        ], aba);
      }
    },
    conteudo: {
      titulo: "Conteúdo do app", sub: "Tudo o que o ouvinte vê no site e no app",
      desenhar: function (g, aba) {
        var ajudaSalva = NUVEM ? " Tudo o que você muda vai sozinho para o site." : "";
        return abas(g, "conteudo", [
          { id: "programacao", nome: "Programação", ajuda: "Os horários dos programas em cada dia." + ajudaSalva, desenhar: function (gg) { pegar("programacao", gg); } },
          { id: "noticias", nome: "Notícias", ajuda: "Notícias da Pontal aparecem antes das notícias automáticas." + ajudaSalva, desenhar: function (gg) { pegar("site", gg, ["Escrever notícia a partir dos jornais", "Notícias da Pontal"]); comentariosDasNoticias(gg); } },
          { id: "banners", nome: "Banners", ajuda: "Artes dos patrocinadores que passam no alto do app." + ajudaSalva, desenhar: function (gg) { pegar("publicidade", gg, ["Banners do app"]); } },
          { id: "ofertas", nome: "Ofertas", ajuda: "Descontos e cupons das lojas parceiras para os ouvintes." + ajudaSalva, desenhar: function (gg) { pegar("publicidade", gg, ["Ofertas exclusivas"]); } },
          { id: "eventos", nome: "Eventos", ajuda: "Shows, festas e ações da rádio." + ajudaSalva, desenhar: function (gg) { pegar("site", gg, ["Eventos"]); } },
          { id: "recados", nome: "Recados", ajuda: "Os ouvintes cadastrados publicam recados direto no app. Se algum não combinar com o mural, toque em “Tirar do mural”.", desenhar: function (gg) { recadosDosOuvintes(gg); pegar("site", gg, ["Mural de recados"]); } },
          { id: "podcasts", nome: "Podcasts", ajuda: "Programas gravados para ouvir quando quiser." + ajudaSalva, desenhar: function (gg) { pegar("site", gg, ["Podcasts"]); } },
          { id: "equipe", nome: "Equipe", ajuda: "Locutores e equipe da rádio, com foto." + ajudaSalva, desenhar: function (gg) { pegar("site", gg, ["Equipe"]); } },
          { id: "galeria", nome: "Galeria", ajuda: "Fotos da rádio e dos eventos." + ajudaSalva, desenhar: function (gg) { pegar("site", gg, ["Galeria"]); } },
          { id: "sobre", nome: "Sobre", ajuda: "O texto de apresentação da rádio." + ajudaSalva, desenhar: function (gg) { pegar("site", gg, ["Sobre a rádio"]); } }
        ], aba);
      }
    },
    anunciantes: {
      titulo: "Anunciantes", sub: "Quem anuncia, quanto paga e o que está no ar",
      desenhar: function (g, aba) {
        return abas(g, "anunciantes", [
          { id: "contratos", nome: "Contratos e pagamentos", ajuda: "Cadastre cada anunciante e marque quando pagar.", desenhar: function (gg) { pegar("anunciantes", gg); } },
          { id: "relatorio", nome: "Relatório para anunciantes", ajuda: "Os números reais da rádio, do site, do app e dos banners num link que se atualiza sozinho. Mande para quem vai fechar publicidade ou para quem já anuncia.", desenhar: function (gg) { relatorioAnunciantes(gg); } },
          { id: "precos", nome: "Preços no app", ajuda: "Os valores que aparecem para as empresas na tela Anuncie do app.", desenhar: function (gg) { PAGES.precosAnuncio(gg); } },
          { id: "patrocinios", nome: "Patrocínio de programas", desenhar: function (gg) { pegar("publicidade", gg, ["Patrocínio de programas"]); } },
          { id: "audio", nome: "Anúncios em áudio", desenhar: function (gg) { pegar("publicidade", gg, ["Publicidade em áudio"]); } },
          { id: "campanhas", nome: "Campanhas", desenhar: function (gg) { pegar("campanhas", gg); } }
        ], aba);
      }
    },
    avisos: {
      titulo: "Avisos e sorteios", sub: "Falar com os ouvintes pelo celular e sortear prêmios",
      desenhar: function (g, aba) {
        return abas(g, "avisos", [
          { id: "avisos", nome: "Avisos no celular", ajuda: "O aviso chega no celular de quem instalou o app e aceitou receber.", desenhar: function (gg) { pegar("notificacoes", gg); } },
          { id: "sorteios", nome: "Sorteios", desenhar: function (gg) { pegar("sorteios", gg); } }
        ], aba);
      }
    },
    transmissao: {
      titulo: "Transmissão", sub: "Boletim de notícias para ler no ar e teste da transmissão",
      desenhar: function (g, aba) {
        return abas(g, "transmissao", [
          { id: "boletim", nome: "Boletim para ler no ar", ajuda: "Notícias do robô (atualizadas a cada 30 minutos), já no jeito de ler no microfone. Marque as que quer e copie.",
            desenhar: function (gg) { boletim(gg); } },
          { id: "teste", nome: "Rádio no ar", ajuda: "Confere se a rádio está no ar e chegando bem aos ouvintes.",
            desenhar: function (gg) { pegar("teste", gg); } }
        ], aba);
      }
    }
  };

  function renderPage(name) {
    name = String(name || "inicio");
    if (ALIAS[name]) name = ALIAS[name];
    var pedacos = name.split("/"), secao = SECOES[pedacos[0]] ? pedacos[0] : "inicio";
    liveHooks = [];
    holder.innerHTML = "";
    var grid = h("div", { class: "grid page active" });
    var aba = SECOES[secao].desenhar(grid, pedacos[1]);
    holder.appendChild(grid);
    $("pageTitle").textContent = SECOES[secao].titulo;
    if ($("menuAtual")) $("menuAtual").textContent = SECOES[secao].titulo;
    $("pageSub").textContent = SECOES[secao].sub;
    document.title = SECOES[secao].titulo + " · Painel Pontal FM";
    Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (b) {
      var on = b.dataset.page === secao;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    liveHooks.forEach(function (fn) { fn(); });
    var hash = "#" + secao + (aba ? "/" + aba : "");
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }
  // celular: o menu abre numa gaveta pelo botão "Menu" e fecha ao escolher ou tocar fora
  var menuBtn = $("menuBtn"), menuFundo = $("menuFundo");
  function menu(abrir) {
    document.body.classList.toggle("menu-aberto", abrir);
    if (menuFundo) menuFundo.hidden = !abrir;
    if (menuBtn) { menuBtn.setAttribute("aria-expanded", abrir ? "true" : "false"); menuBtn.setAttribute("aria-label", abrir ? "Fechar o menu" : "Abrir o menu"); }
  }
  if (menuBtn) menuBtn.addEventListener("click", function () { menu(!document.body.classList.contains("menu-aberto")); });
  if (menuFundo) menuFundo.addEventListener("click", function () { menu(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") menu(false); });
  Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (b) {
    b.addEventListener("click", function () { menu(false); renderPage(b.dataset.page); window.scrollTo(0, 0); });
  });

  renderPage((location.hash || "#inicio").slice(1));
  carregarHistorico().then(function () {
    var atual = (location.hash || "#inicio").slice(1);
    if (historico.length && (/^inicio/.test(atual) || /^audiencia(\/radio)?$/.test(atual))) renderPage(atual);
  });
  pollLive();
})();
