(function () {
  "use strict";

  var C = window.RADIO_CONFIG;
  var ORIGINAL = JSON.parse(JSON.stringify(window.RADIO_CONTEUDO));
  var K = loadConteudo();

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
    return h("span", { class: kind === "real" ? "tag-real" : "tag-demo", text: kind === "real" ? "AO VIVO" : "EXEMPLO" });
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
      h("div", { class: "k-label" }, [h("span", { text: o.label }), tag(o.kind)]), val, foot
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
  //  DADOS DE EXEMPLO (até ligar o banco de dados)
  // ===================================================================
  var R = rng(42);
  var programas = (C.programacao.todos || []).map(function (p) { return p.programa; });
  var shape = [8, 6, 5, 4, 4, 6, 14, 26, 31, 28, 27, 34, 38, 33, 29, 27, 30, 36, 39, 33, 25, 21, 16, 11];
  var DEMO = {
    porHora: shape.map(function (v) { return Math.round(v * 1.6 + R() * 4); }),
    mesesLabels: (function () { var m = new Date().getMonth(); var out = []; for (var i = 11; i >= 0; i--) out.push(MESES[(m - i + 12) % 12]); return out; })(),
    unicosMes: [212, 238, 251, 274, 301, 322, 349, 371, 402, 436, 468, 526],
    cadastrosMes: [18, 24, 21, 30, 35, 29, 41, 44, 52, 58, 63, 86],
    receitaMes: [3200, 3200, 3900, 4100, 4100, 4800, 5200, 5200, 5900, 6400, 6900, 7450],
    retornoSemana: [34, 36, 35, 38, 39, 37, 40, 41, 43, 42, 44, 42],
    cidades: [
      { name: "Linhares", value: 812 }, { name: "Sooretama", value: 143 }, { name: "Rio Bananal", value: 97 },
      { name: "Aracruz", value: 74 }, { name: "São Mateus", value: 61 }, { name: "Colatina", value: 48 },
      { name: "Jaguaré", value: 31 }, { name: "Vitória", value: 27 }, { name: "Outras", value: 55 }
    ],
    dispositivos: [{ name: "Android", value: 64 }, { name: "iPhone", value: 21 }, { name: "Computador", value: 15 }]
  };
  var progVals = { "Forró Pontal": 41, "Pontal Sampaxé": 37, "Pontal Musical": 33, "Serestão da Pontal": 30, "Pontal Gospel Manhã": 26,
    "Pontal Gospel Noite": 22, "Pontal Hits": 18, "Pontal Flash Back": 12, "Pontal Madrugada Rock": 7, "Domingão Sertanejo": 6 };
  DEMO.programas = programas.map(function (p) { return { name: p, value: progVals[p] || Math.round(10 + R() * 20) }; })
    .sort(function (a, b) { return b.value - a.value; });
  DEMO.locutores = DEMO.programas.slice(0, 6).map(function (p, i) {
    return { name: "Locutor(a) " + String.fromCharCode(65 + i) + " · " + p.name, value: Math.round(p.value * (1.1 + R() * .3) * 10) / 10 };
  });
  var dias = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  var horas = []; for (var hh = 0; hh < 24; hh++) horas.push(hh + "h");
  DEMO.heat = dias.map(function (d, di) {
    return shape.map(function (v) { return Math.round(v * (di >= 5 ? .8 : 1) * (di === 4 ? 1.15 : 1) * (0.85 + R() * .3)); });
  });

  var nomes = ["Maria Aparecida", "José Carlos", "Ana Paula", "João Batista", "Francisca Souza", "Antônio Pereira", "Juliana Lima",
    "Marcos Vinícius", "Patrícia Rocha", "Luiz Fernando", "Sandra Regina", "Carlos Eduardo", "Rosângela Alves", "Paulo Henrique",
    "Cláudia Martins", "Rafael Santos", "Simone Ribeiro", "Diego Ferreira", "Eliane Costa", "Wesley Oliveira"];
  var cidadesLista = ["Linhares", "Linhares", "Linhares", "Sooretama", "Rio Bananal", "Aracruz", "São Mateus", "Linhares"];
  DEMO.cadastros = nomes.slice(0, 8).map(function (n, i) {
    var d = new Date(Date.now() - i * 86400000 * (0.6 + R()));
    return { nome: n, cidade: cidadesLista[i % cidadesLista.length], data: d.toLocaleDateString("pt-BR"), origem: i % 3 ? "App" : "Sorteio" };
  });
  DEMO.participantes = nomes.map(function (n, i) { return { nome: n, cidade: cidadesLista[(i * 3) % cidadesLista.length] }; });

  DEMO.anunciantes = [
    { empresa: "Supermercado Bom Preço", plano: "Banner + patrocínio", valor: 1800, venc: "05", status: "pago", imp: 18420, cliques: 612, cupons: 0 },
    { empresa: "Auto Center Linhares", plano: "Banner + patrocínio", valor: 1500, venc: "10", status: "pago", imp: 15230, cliques: 388, cupons: 0 },
    { empresa: "Pizzaria Forno a Lenha", plano: "Oferta + spot", valor: 950, venc: "10", status: "pendente", imp: 9870, cliques: 455, cupons: 96 },
    { empresa: "Ótica Visão Clara", plano: "Oferta", valor: 600, venc: "15", status: "pago", imp: 7340, cliques: 198, cupons: 21 },
    { empresa: "Studio Bella", plano: "Oferta", valor: 600, venc: "15", status: "atrasado", imp: 6905, cliques: 276, cupons: 38 },
    { empresa: "Academia Força Total", plano: "Oferta + spot", valor: 1100, venc: "20", status: "pago", imp: 8120, cliques: 301, cupons: 44 },
    { empresa: "Açougue Boi de Ouro", plano: "Sorteio", valor: 900, venc: "25", status: "pendente", imp: 5410, cliques: 0, cupons: 0 }
  ];
  DEMO.anunciantes.forEach(function (a) { a.ctr = a.imp ? a.cliques / a.imp * 100 : 0; });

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
      function done() { delete window[cb]; sc.remove(); clearTimeout(t); }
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
    liveHooks.push(function () {
      if (!live.stats) return;
      k1.val.textContent = nf.format(live.stats.currentlisteners);
      k2.val.textContent = nf.format(live.stats.peaklisteners);
      k3.val.textContent = mmss(live.stats.averagetime);
      k4.val.textContent = nf.format(live.stats.uniquelisteners);
    });

    var mesIdx = DEMO.unicosMes.length - 1;
    var cres = (DEMO.unicosMes[mesIdx] / DEMO.unicosMes[mesIdx - 1] - 1) * 100;
    g.appendChild(kpi({ label: "Usuários cadastrados", kind: "demo", value: nf.format(1284), foot: h("span", null, [h("span", { class: "delta-up", text: "+" + DEMO.cadastrosMes[mesIdx] }), " novos este mês"]) }).el);
    g.appendChild(kpi({ label: "Taxa de retorno (7 dias)", kind: "demo", value: "42%", foot: "Ouvintes que voltaram na semana" }).el);
    g.appendChild(kpi({ label: "Crescimento mensal", kind: "demo", value: "+" + pct(cres), foot: "Ouvintes únicos no mês" }).el);
    g.appendChild(kpi({ label: "Receita do mês", kind: "demo", value: money.format(DEMO.receitaMes[mesIdx]), foot: delta((DEMO.receitaMes[mesIdx] / DEMO.receitaMes[mesIdx - 1] - 1) * 100) }).el);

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

    var peak = DEMO.porHora.indexOf(Math.max.apply(null, DEMO.porHora));
    g.appendChild(card({
      title: "Horário de maior audiência", desc: "Pico médio às " + peak + "h", kind: "demo", span: 4,
      render: function (b) {
        var top = DEMO.porHora.map(function (v, i) { return { name: i + "h às " + (i + 1) + "h", value: v }; })
          .sort(function (a, c) { return c.value - a.value; }).slice(0, 5);
        hbars(b, top, function (v) { return v + " ouvintes"; });
      }
    }).el);

    g.appendChild(card({
      title: "Audiência média por horário", desc: "Ouvintes simultâneos em média, por hora do dia", kind: "demo", span: 12,
      render: function (b) {
        barChart(b, { values: DEMO.porHora, labels: horas, highlight: peak, maxTicks: 12, fmtV: function (v) { return v + " ouvintes"; },
          tipLabels: horas.map(function (x, i) { return i + "h às " + (i + 1) + "h"; }), aria: "Audiência média por horário" });
      },
      table: function () { return table([{ key: "h", label: "Hora" }, { key: "v", label: "Ouvintes", num: true }], DEMO.porHora.map(function (v, i) { return { h: i + "h", v: v }; })); }
    }).el);

    g.appendChild(card({
      title: "Crescimento mensal", desc: "Ouvintes únicos por mês", kind: "demo", span: 6,
      render: function (b) { lineChart(b, { values: DEMO.unicosMes, labels: DEMO.mesesLabels, maxTicks: 12, fmtV: function (v) { return nf.format(v) + " ouvintes"; } }); },
      table: function () { return table([{ key: "m", label: "Mês" }, { key: "v", label: "Ouvintes únicos", num: true }], DEMO.unicosMes.map(function (v, i) { return { m: DEMO.mesesLabels[i], v: v }; })); }
    }).el);
    g.appendChild(card({
      title: "Programas mais ouvidos", desc: "Média de ouvintes simultâneos no programa", kind: "demo", span: 6,
      render: function (b) { hbars(b, DEMO.programas.slice(0, 6), function (v) { return v + " ouvintes"; }); }
    }).el);
  };

  // ---------- AUDIÊNCIA ----------
  PAGES.audiencia = function (g) {
    g.appendChild(card({
      title: "Mapa de audiência da semana", desc: "Cada quadrado é uma hora; quanto mais claro, mais ouvintes", kind: "demo", span: 12,
      render: function (b) { heatmap(b, dias, horas, DEMO.heat, function (v) { return v + " ouvintes em média"; }); },
      table: function () {
        var cols = [{ key: "d", label: "Dia" }].concat(horas.map(function (x, i) { return { key: "h" + i, label: x, num: true }; }));
        return table(cols, dias.map(function (d, di) { var r = { d: d }; DEMO.heat[di].forEach(function (v, i) { r["h" + i] = v; }); return r; }));
      }
    }).el);
    g.appendChild(card({
      title: "Programas mais ouvidos", desc: "Média de ouvintes simultâneos", kind: "demo", span: 6,
      render: function (b) { hbars(b, DEMO.programas, function (v) { return v + " ouvintes"; }); }
    }).el);
    g.appendChild(card({
      title: "Locutores mais populares", desc: "Média de ouvintes durante o programa", kind: "demo", span: 6,
      render: function (b) { hbars(b, DEMO.locutores, function (v) { return nf.format(v) + " ouvintes"; }); }
    }).el);
    g.appendChild(card({
      title: "Cidades dos ouvintes", desc: "Ouvintes únicos no mês por cidade", kind: "demo", span: 6,
      render: function (b) { hbars(b, DEMO.cidades, function (v) { return nf.format(v); }); }
    }).el);
    g.appendChild(card({
      title: "Tempo médio de escuta por programa", kind: "demo", span: 6,
      render: function (b) {
        b.appendChild(table([{ key: "p", label: "Programa" }, { key: "t", label: "Tempo médio", num: true }, { key: "o", label: "Ouvintes", num: true }],
          DEMO.programas.slice(0, 7).map(function (p, i) { return { p: p.name, t: (38 - i * 3) + " min", o: p.value }; })));
      }
    }).el);
  };

  // ---------- OUVINTES ----------
  PAGES.ouvintes = function (g) {
    var n = DEMO.cadastrosMes.length - 1;
    g.appendChild(kpi({ label: "Cadastrados", kind: "demo", value: nf.format(1284), foot: "Total no app" }).el);
    g.appendChild(kpi({ label: "Novos cadastros", kind: "demo", value: nf.format(DEMO.cadastrosMes[n]), foot: delta((DEMO.cadastrosMes[n] / DEMO.cadastrosMes[n - 1] - 1) * 100) }).el);
    g.appendChild(kpi({ label: "Retorno em 7 dias", kind: "demo", value: "42%", foot: "Voltaram a ouvir na semana" }).el);
    g.appendChild(kpi({ label: "Retorno em 30 dias", kind: "demo", value: "61%", foot: "Voltaram a ouvir no mês" }).el);
    g.appendChild(card({
      title: "Novos cadastros por mês", kind: "demo", span: 6,
      render: function (b) { barChart(b, { values: DEMO.cadastrosMes, labels: DEMO.mesesLabels, highlight: n, fmtV: function (v) { return v + " cadastros"; } }); },
      table: function () { return table([{ key: "m", label: "Mês" }, { key: "v", label: "Cadastros", num: true }], DEMO.cadastrosMes.map(function (v, i) { return { m: DEMO.mesesLabels[i], v: v }; })); }
    }).el);
    g.appendChild(card({
      title: "Taxa de retorno semanal", desc: "% de ouvintes que voltam em até 7 dias", kind: "demo", span: 6,
      render: function (b) { lineChart(b, { values: DEMO.retornoSemana, labels: DEMO.mesesLabels, color: "var(--series-3)", fmtY: function (v) { return v + "%"; }, fmtV: function (v) { return v + "%"; } }); },
      table: function () { return table([{ key: "m", label: "Mês" }, { key: "v", label: "Retorno", num: true, fmt: function (v) { return v + "%"; } }], DEMO.retornoSemana.map(function (v, i) { return { m: DEMO.mesesLabels[i], v: v }; })); }
    }).el);
    g.appendChild(card({
      title: "Últimos cadastros", kind: "demo", span: 8,
      render: function (b) {
        b.appendChild(table([{ key: "nome", label: "Nome" }, { key: "cidade", label: "Cidade" }, { key: "origem", label: "Origem" }, { key: "data", label: "Data", num: true }], DEMO.cadastros));
      }
    }).el);
    g.appendChild(card({
      title: "Como ouvem", desc: "% dos ouvintes por aparelho", kind: "demo", span: 4,
      render: function (b) { hbars(b, DEMO.dispositivos, function (v) { return v + "%"; }); }
    }).el);
  };

  // ---------- ANUNCIANTES & FINANCEIRO ----------
  PAGES.anunciantes = function (g) {
    var A = DEMO.anunciantes;
    var total = A.reduce(function (t, a) { return t + a.valor; }, 0);
    var receber = A.filter(function (a) { return a.status !== "pago"; }).reduce(function (t, a) { return t + a.valor; }, 0);
    var atras = A.filter(function (a) { return a.status === "atrasado"; });
    g.appendChild(kpi({ label: "Receita contratada / mês", kind: "demo", value: money.format(total), foot: A.length + " anunciantes ativos" }).el);
    g.appendChild(kpi({ label: "A receber", kind: "demo", value: money.format(receber), foot: "Pendentes e atrasados" }).el);
    g.appendChild(kpi({ label: "Em atraso", kind: "demo", value: money.format(atras.reduce(function (t, a) { return t + a.valor; }, 0)), foot: atras.map(function (a) { return a.empresa; }).join(", ") || "Nenhum" }).el);
    var imp = A.reduce(function (t, a) { return t + a.imp; }, 0), cl = A.reduce(function (t, a) { return t + a.cliques; }, 0);
    g.appendChild(kpi({ label: "Cliques nos anúncios", kind: "demo", value: nf.format(cl), foot: "CTR médio " + pct(cl / imp * 100) + " · " + nf.format(imp) + " exibições" }).el);

    g.appendChild(card({
      title: "Receita de publicidade por mês", kind: "demo", span: 7,
      render: function (b) { barChart(b, { values: DEMO.receitaMes, labels: DEMO.mesesLabels, highlight: DEMO.receitaMes.length - 1, fmtY: function (v) { return "R$" + nf.format(v / 1000) + "k"; }, fmtV: money.format }); },
      table: function () { return table([{ key: "m", label: "Mês" }, { key: "v", label: "Receita", num: true, fmt: money.format }], DEMO.receitaMes.map(function (v, i) { return { m: DEMO.mesesLabels[i], v: v }; })); }
    }).el);
    g.appendChild(card({
      title: "Desempenho por anunciante", desc: "Cliques no mês (banner, oferta e cupom)", kind: "demo", span: 5,
      render: function (b) {
        hbars(b, A.filter(function (a) { return a.cliques; }).sort(function (a, c) { return c.cliques - a.cliques; })
          .map(function (a) { return { name: a.empresa, value: a.cliques }; }), function (v) { return nf.format(v) + " cliques"; });
      }
    }).el);
    g.appendChild(card({
      title: "Contratos e pagamentos", desc: "Empresas locais que pagam para divulgar no app e na rádio", kind: "demo", span: 12,
      render: function (b) {
        b.appendChild(table([
          { key: "empresa", label: "Empresa" }, { key: "plano", label: "Plano" },
          { key: "valor", label: "Valor/mês", num: true, fmt: money.format }, { key: "venc", label: "Vence dia", num: true },
          { key: "st", label: "Pagamento" }, { key: "imp", label: "Exibições", num: true, fmt: nf.format },
          { key: "cliques", label: "Cliques", num: true, fmt: nf.format }, { key: "ctr", label: "CTR", num: true, fmt: pct },
          { key: "cupons", label: "Cupons usados", num: true, fmt: nf.format }
        ], A.map(function (a) { var r = Object.assign({}, a); r.st = statusBadge(a.status); return r; })));
      }
    }).el);
  };

  // ---------- PUBLICIDADE (edita o conteúdo do app) ----------
  PAGES.publicidade = function (g) {
    var bar = h("section", { class: "card span-12" }, [
      h("div", { class: "card-head" }, [
        h("div", null, [h("h2", { text: "Publicar alterações" }), h("p", { text: "As mudanças valem neste navegador na hora. Para todos os ouvintes, baixe o arquivo e envie para o site do app (ou peça para o Claude publicar)." })]),
        h("div", { class: "card-tools" }, [
          h("button", { class: "btn", type: "button", onclick: function () { if (confirm("Voltar ao conteúdo original? Suas edições neste navegador serão descartadas.")) { K = JSON.parse(JSON.stringify(ORIGINAL)); saveConteudo(); renderPage("publicidade"); } } }, ["Restaurar original"]),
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
        var sw = h("div", { class: "swatch" }); sw.style.background = "linear-gradient(135deg," + b.cores[0] + "," + b.cores[1] + ")";
        list.appendChild(h("div", { class: "item" }, [sw,
          h("div", { class: "it-main" }, [h("strong", { text: b.titulo }), h("small", { text: b.anunciante + " · " + b.texto })]),
          toggle(b.ativo, "Banner ativo", function (v) { b.ativo = v; saveConteudo(); }),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover banner", onclick: function () { K.banners.splice(i, 1); saveConteudo(); drawBanners(); } }, [icon("trash")])
        ]));
      });
      bCard.body.appendChild(list);
      var f = h("form", { class: "form" }, [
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
        K.banners.push({ id: "b" + Date.now(), anunciante: v.anunciante || "Pontal FM", titulo: v.titulo, texto: v.texto, botao: v.botao || "Saiba mais", link: v.link, cores: [v.c1, v.c2], ativo: true });
        saveConteudo(); drawBanners(); toast("Banner adicionado.");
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
      K.ofertas.forEach(function (o, i) {
        var sw = h("div", { class: "swatch" }); sw.style.background = o.cor;
        list.appendChild(h("div", { class: "item" }, [sw,
          h("div", { class: "it-main" }, [h("strong", { text: o.empresa + " · " + o.desconto }), h("small", { text: o.oferta + " · cupom " + o.cupom + " · até " + o.validade })]),
          toggle(o.ativo, "Oferta ativa", function (v) { o.ativo = v; saveConteudo(); }),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover oferta", onclick: function () { K.ofertas.splice(i, 1); saveConteudo(); drawOffers(); } }, [icon("trash")])
        ]));
      });
      oCard.body.appendChild(list);
      var f = h("form", { class: "form" }, [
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
        v.id = "o" + Date.now(); v.ativo = true; v.cupom = (v.cupom || "PONTAL").toUpperCase();
        K.ofertas.push(v); saveConteudo(); drawOffers(); toast("Oferta adicionada.");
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

  // ---------- CONTEÚDO DO SITE ----------
  function publishBar() {
    return h("section", { class: "card span-12" }, [
      h("div", { class: "card-head" }, [
        h("div", null, [h("h2", { text: "Publicar alterações" }), h("p", { text: "As mudanças aparecem na hora neste navegador. Para valer no site de todos, baixe o arquivo e envie para o site (ou peça para o Claude publicar)." })]),
        h("div", { class: "card-tools" }, [h("button", { class: "btn btn-primary", type: "button", onclick: exportConteudo }, [icon("download"), "Baixar conteudo.js"])])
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
        list.appendChild(h("div", { class: "item" }, [
          h("div", { class: "it-main" }, [h("strong", { text: o.line1(it) }), h("small", { text: o.line2(it) + (it.exemplo ? " · EXEMPLO" : "") })]),
          h("button", { class: "btn btn-sm btn-icon", type: "button", "aria-label": "Remover", onclick: function () {
            if (!confirm("Remover “" + o.line1(it) + "”?")) return;
            arr.splice(i, 1); saveConteudo(); draw(); toast("Removido.");
          } }, [icon("trash")])
        ]));
      });
      c.body.appendChild(list);
      var f = h("form", { class: "form" });
      var row = null;
      o.fields.forEach(function (fd) {
        var node = fd.area
          ? h("label", null, [fd.label, h("textarea", { name: fd.name, placeholder: fd.ph || "" })])
          : field(fd.label, fd.name, fd.value ? fd.value() : "", fd.type, fd.ph);
        if (fd.half) {
          if (!row) { row = h("div", { class: "row2" }); f.appendChild(row); }
          row.appendChild(node);
          if (row.children.length === 2) row = null;
        } else { row = null; f.appendChild(node); }
      });
      f.appendChild(h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("plus"), o.addLabel])]));
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var v = formData(f);
        var miss = o.fields.filter(function (fd) { return fd.req && !v[fd.name]; });
        if (miss.length) { toast("Preencha: " + miss.map(function (m) { return m.label; }).join(", ")); return; }
        var item = o.build(v);
        if (o.prepend) arr.unshift(item); else arr.push(item);
        saveConteudo(); draw(); toast("Adicionado.");
      });
      c.body.appendChild(h("h3", { text: o.addLabel, style: "margin:16px 0 10px;font-size:14px;font-weight:700" }));
      c.body.appendChild(f);
    }
    draw();
    return c.el;
  }
  function hoje() { return new Date().toLocaleDateString("pt-BR"); }

  PAGES.site = function (g) {
    g.appendChild(publishBar());
    g.appendChild(manager({
      title: "Notícias", desc: "Aparecem na página inicial e em Notícias", key: "noticias", span: 12, prepend: true, addLabel: "Publicar notícia",
      line1: function (n) { return n.titulo; }, line2: function (n) { return n.categoria + " · " + n.data; },
      fields: [
        { label: "Título", name: "titulo", req: true },
        { label: "Categoria", name: "categoria", half: true, ph: "Pontal FM, Linhares, Promoção, Programação" },
        { label: "Data", name: "data", half: true, value: hoje },
        { label: "Resumo (1 frase)", name: "resumo", req: true },
        { label: "Texto completo", name: "texto", area: true, ph: "Deixe uma linha em branco entre os parágrafos" }
      ],
      build: function (v) { return { id: "n" + Date.now(), titulo: v.titulo, categoria: v.categoria || "Pontal FM", data: v.data || hoje(), resumo: v.resumo, texto: v.texto || v.resumo, exemplo: false }; }
    }));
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
      line1: function (m) { return m.nome; }, line2: function (m) { return m.funcao + (m.programa ? " · " + m.programa : ""); },
      fields: [
        { label: "Nome", name: "nome", req: true },
        { label: "Função", name: "funcao", half: true, ph: "Locutor(a)" },
        { label: "Programa", name: "programa", half: true },
        { label: "Foto (assets/equipe/...)", name: "foto" }
      ],
      build: function (v) { return { nome: v.nome, funcao: v.funcao || "Locutor(a)", programa: v.programa, foto: v.foto, exemplo: false }; }
    }));
    g.appendChild(manager({
      title: "Galeria", desc: "Coloque as fotos em assets/galeria/ e cadastre aqui", key: "galeria", addLabel: "Adicionar foto",
      line1: function (f) { return f.legenda || f.src; }, line2: function (f) { return f.src; },
      fields: [
        { label: "Arquivo da foto", name: "src", req: true, ph: "assets/galeria/foto1.jpg" },
        { label: "Legenda", name: "legenda" }
      ],
      build: function (v) { return { src: v.src, legenda: v.legenda }; }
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
    try { var x = JSON.parse(localStorage.getItem(NOTIF_KEY) || "null"); if (x) return x; } catch (e) { /* */ }
    return [
      { titulo: "Sorteio no ar!", msg: "Participe do sorteio do Kit Churrasco. Mande QUERO O KIT no WhatsApp.", publico: "Todos", quando: "12/12 18:00", status: "enviada", aberturas: 31, demo: true },
      { titulo: "Forró Pontal começando", msg: "Às 11h tem Forró Pontal. Aumenta o som!", publico: "Linhares", quando: "11/12 10:55", status: "enviada", aberturas: 24, demo: true },
      { titulo: "Oferta relâmpago", msg: "Pizza grande + refri por R$ 49,90 só hoje com o cupom PONTAL25.", publico: "Cadastrados", quando: "15/12 17:30", status: "agendada", aberturas: null, demo: true }
    ];
  }
  PAGES.notificacoes = function (g) {
    var fCard = card({ title: "Nova notificação", desc: "Aparece no celular de quem ativou as notificações do app", span: 5 });
    var f = h("form", { class: "form" }, [
      field("Título", "titulo", "", "text", "Ex.: Sorteio no ar!"),
      h("label", null, ["Mensagem", h("textarea", { name: "msg", maxlength: "160", placeholder: "Até 160 caracteres" })]),
      h("div", { class: "row2" }, [
        h("label", null, ["Público", h("select", { name: "publico" }, ["Todos", "Cadastrados", "Linhares", "Outras cidades"].map(function (o) { return h("option", { text: o }); }))]),
        h("label", null, ["Quando", h("input", { name: "quando", type: "datetime-local" })])
      ]),
      h("div", { class: "form-actions" }, [h("button", { class: "btn btn-primary", type: "submit" }, [icon("send"), "Enviar / agendar"])])
    ]);
    fCard.body.appendChild(f);
    var lCard = card({ title: "Histórico", span: 7 });
    function drawList() {
      lCard.body.innerHTML = "";
      lCard.body.appendChild(table([
        { key: "titulo", label: "Título" }, { key: "publico", label: "Público" }, { key: "quando", label: "Quando" },
        { key: "st", label: "Situação" }, { key: "ab", label: "Aberturas", num: true }
      ], notifs().map(function (n) {
        return { titulo: n.titulo + (n.demo ? " (exemplo)" : ""), publico: n.publico, quando: n.quando, st: statusBadge(n.status), ab: n.aberturas == null ? "—" : n.aberturas };
      })));
    }
    f.addEventListener("submit", function (e) {
      e.preventDefault(); var v = formData(f);
      if (!v.titulo || !v.msg) { toast("Preencha título e mensagem."); return; }
      var when = v.quando ? new Date(v.quando) : new Date();
      var list = notifs();
      list.unshift({ titulo: v.titulo, msg: v.msg, publico: v.publico, quando: when.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }), status: v.quando && when > new Date() ? "agendada" : "enviada", aberturas: null });
      localStorage.setItem(NOTIF_KEY, JSON.stringify(list));
      f.reset(); drawList();
      toast("Registrada. O envio real para os celulares começa quando o servidor de notificações for ligado.");
    });
    drawList();
    g.appendChild(fCard.el);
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

    var dr = card({ title: "Sortear ganhador", desc: DEMO.participantes.length + " participantes", kind: "demo", span: 7 });
    var box = h("div", { class: "draw-box" }, [h("div", { class: "draw-name", text: "Pronto para sortear" }), h("div", { class: "draw-city", text: so.titulo })]);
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
    btn.addEventListener("click", function () {
      var P = DEMO.participantes, i = 0, n = 26 + Math.floor(Math.random() * 10);
      box.classList.remove("winner"); btn.disabled = true;
      (function spin() {
        var p = P[Math.floor(Math.random() * P.length)];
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

    g.appendChild(card({
      title: "Participantes", desc: "Quem mandou a palavra-chave no WhatsApp", kind: "demo", span: 12,
      render: function (b) { b.appendChild(table([{ key: "nome", label: "Nome" }, { key: "cidade", label: "Cidade" }], DEMO.participantes)); }
    }).el);
  };

  // ---------- CAMPANHAS ----------
  var CAMP_KEY = "pontal-painel-campanhas";
  function campanhas() {
    try { var x = JSON.parse(localStorage.getItem(CAMP_KEY) || "null"); if (x) return x; } catch (e) { /* */ }
    return [
      { nome: "Natal Premiado Pontal", anunciante: "Supermercado Bom Preço", inicio: "01/12", fim: "24/12", meta: 500, atual: 342, unidade: "participações", status: "ativa" },
      { nome: "Kit Churrasco de Fim de Ano", anunciante: "Açougue Boi de Ouro", inicio: "10/12", fim: "28/12", meta: 300, atual: 118, unidade: "participações", status: "ativa" },
      { nome: "Verão Pontal 2027", anunciante: "Auto Center Linhares", inicio: "05/01", fim: "28/02", meta: 1000, atual: 0, unidade: "cupons", status: "agendada" },
      { nome: "Aniversário da Pontal", anunciante: "Pontal FM", inicio: "01/11", fim: "30/11", meta: 400, atual: 431, unidade: "cadastros", status: "encerrada" }
    ];
  }
  PAGES.campanhas = function (g) {
    campanhas().forEach(function (c) {
      var p = Math.min(100, c.atual / c.meta * 100);
      var bar = h("div", { class: "progress" }, [h("span")]); bar.firstChild.style.width = p + "%";
      g.appendChild(h("section", { class: "card camp span-6" }, [
        h("div", { class: "card-head" }, [h("div", null, [h("h2", { text: c.nome }), h("p", { text: c.anunciante + " · " + c.inicio + " a " + c.fim })]), h("div", { class: "card-tools" }, [tag("demo"), statusBadge(c.status)])]),
        h("div", { class: "camp-meta" }, [h("span", { text: nf.format(c.atual) + " de " + nf.format(c.meta) + " " + c.unidade }), h("strong", { text: Math.round(p) + "%" })]),
        bar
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
      list.appendChild(row("Tocando agora (bruto)", d.songtitle || "—"));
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
  function saveConteudo() { localStorage.setItem("pontal-conteudo", JSON.stringify(K)); }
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
  var holder = $("pages");
  function renderPage(name) {
    liveHooks = [];
    holder.innerHTML = "";
    var grid = h("div", { class: "grid page active" });
    PAGES[name](grid);
    holder.appendChild(grid);
    $("pageTitle").textContent = TITLES[name];
    $("pageSub").textContent = SUBS[name];
    document.title = TITLES[name] + " · Painel Pontal FM";
    Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (b) {
      var on = b.dataset.page === name;
      b.classList.toggle("active", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    liveHooks.forEach(function (fn) { fn(); });
    if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  }
  Array.prototype.forEach.call(document.querySelectorAll("#nav button"), function (b) {
    b.addEventListener("click", function () { renderPage(b.dataset.page); window.scrollTo(0, 0); });
  });

  var start = (location.hash || "#geral").slice(1);
  renderPage(PAGES[start] ? start : "geral");
  pollLive();
})();
