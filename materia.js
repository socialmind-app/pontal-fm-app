// =====================================================================
//  Pontal FM — página da matéria no site (n/<id>.html)
//  Player da rádio (toca sozinho quando o navegador deixa; senão, no
//  primeiro toque na página), "Tocando agora", copiar link e os
//  comentários aprovados da matéria.
// =====================================================================
(function () {
  "use strict";
  var eu = document.currentScript;
  var ID = eu.getAttribute("data-id"), URL_MATERIA = eu.getAttribute("data-url");
  // no computer de teste (localhost) usa o servidor de teste, para não mexer nos dados de verdade
  var API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://localhost:3011" : "https://pontal-fm-servidor.onrender.com";
  var STREAM = "https://stm23.voxhd.com.br:12594/;", META = "https://stm23.voxhd.com.br:12594/stats?sid=1&json=1";
  var $ = function (id) { return document.getElementById(id); };

  // ---------- contagem (só números, sem nome): matéria lida e anúncio visto/tocado ----------
  var visitante = (function () {
    var id = "";
    try { id = localStorage.getItem("pontal-visitante") || ""; } catch (e) { /* sem acesso */ }
    if (!/^[a-z0-9]{8,40}$/i.test(id)) {
      id = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 24);
      try { localStorage.setItem("pontal-visitante", id); } catch (e) { /* cheio */ }
    }
    return id;
  })();
  function contar(evento, pagina) {
    try {
      fetch(API + "/api/visita", { method: "POST", mode: "cors", keepalive: true, headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ v: visitante, e: evento, p: pagina }) }).catch(function () {});
    } catch (e) { /* sem internet */ }
  }
  if (ID) contar("ver", "/n/" + String(ID).replace(/[^\w-]/g, ""));
  var vistos = {};
  var olho = window.IntersectionObserver ? new IntersectionObserver(function (itens) {
    itens.forEach(function (it) {
      var bid = it.target.getAttribute("data-b");
      if (!it.isIntersecting || vistos[bid]) return;
      vistos[bid] = 1; olho.unobserve(it.target); contar("anuncio", "/b/" + bid);
    });
  }, { threshold: 0.5 }) : null;
  Array.prototype.forEach.call(document.querySelectorAll(".pub[data-b]"), function (el) {
    var bid = el.getAttribute("data-b").replace(/[^\w-]/g, "");
    if (!bid) return;
    if (olho) olho.observe(el);
    el.addEventListener("click", function () { contar("clique", "/b/" + bid); });
  });

  // ---------- copiar / compartilhar ----------
  var b = $("mtCopiar");
  if (b) b.onclick = function () {
    if (navigator.share) { navigator.share({ title: document.title, url: URL_MATERIA }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(URL_MATERIA).then(function () { b.textContent = "Link copiado!"; });
  };

  // ---------- rádio ----------
  var noAr = null;   // programa que está no ar agora (preenchido mais abaixo)
  function rotH(s) { var p = String(s).split(":"); var h = p[0] === "24" ? 0 : +p[0]; return p[1] === "00" ? h + "h" : h + "h" + p[1]; }
  var au = $("mtAudio"), ico = $("mtIco"), som = $("mtSom"), tocando = false, musica = "";
  function mostrar() {
    ico.textContent = tocando ? "❚❚" : "▶";
    $("mtPlayer").classList.toggle("on", tocando);
    som.textContent = tocando ? (musica ? "Tocando: " + musica : "Tocando agora") : (noAr ? "No ar: " + noAr.programa + " · até " + rotH(noAr.fim) : "Toque para ouvir a rádio");
    var cv = $("mtOuvindo");
    if (cv) { cv.classList.toggle("on", tocando); $("mtOuvIco").textContent = tocando ? "❚❚" : "▶"; $("mtOuvTxt").textContent = tocando ? "Você está ouvindo a Pontal FM" : "Leia ouvindo a Pontal FM ao vivo"; }
  }
  var pedindo = false;
  function tocar() {
    if (tocando) return Promise.resolve();
    pedindo = true; som.textContent = "Conectando…";
    au.src = STREAM;
    var p = au.play();
    if (!p || !p.then) p = Promise.resolve();
    return p.then(function () { tocando = true; pedindo = false; mostrar(); },
      function (er) { pedindo = false; mostrar(); throw er; });
  }
  function parar() { au.pause(); au.removeAttribute("src"); au.load(); tocando = false; mostrar(); }
  var contouPlay = false;   // quem leu a matéria e ligou a rádio (conta 1 vez por página aberta)
  au.addEventListener("playing", function () {
    tocando = true; mostrar();
    if (!contouPlay && ID) { contouPlay = true; contar("play", "/n/" + String(ID).replace(/[^\w-]/g, "")); }
  });
  au.addEventListener("error", function () { if (au.getAttribute("src")) { tocando = false; som.textContent = "Não conectou. Toque para tentar de novo"; } });
  if ($("mtOuvindo")) $("mtOuvindo").onclick = function (e) { e.stopPropagation(); if (tocando) parar(); else tocar().catch(function () {}); };
  $("mtPlay").onclick = function (e) { e.stopPropagation(); if (tocando) parar(); else tocar().catch(function () {}); };
  // celular só libera o som num toque completo (quando o dedo sai da tela): tenta a cada toque até conseguir
  var EVENTOS = ["touchend", "click", "keydown"];
  function primeiro(e) {
    if (tocando || pedindo) return;
    if (e && e.target && e.target.closest && (e.target.closest("#mtPlay") || e.target.closest("#mtOuvindo"))) return;   // o botão cuida dele mesmo
    tocar().then(soltar, function () {});
  }
  function soltar() { EVENTOS.forEach(function (ev) { document.removeEventListener(ev, primeiro, true); }); }
  EVENTOS.forEach(function (ev) { document.addEventListener(ev, primeiro, true); });
  tocar().then(soltar, function () {});

  // ---------- "No ar agora" e aviso quando o programa começa ----------
  var RC = window.RADIO_CONFIG || {};
  var grade = RC.programacao || null;
  var DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  function minutos(s) { var p = String(s || "").split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function agoraSP() {
    var parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
    var get = function (t) { for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value; return ""; };
    return { dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), min: (parseInt(get("hour"), 10) % 24) * 60 + parseInt(get("minute"), 10) };
  }
  function atualizarNoAr() {
    if (!grade) return;
    var n = agoraSP(), lista = grade[DIAS[n.dia]] || grade.todos || [];
    noAr = null;
    for (var i = 0; i < lista.length; i++) {
      var p = lista[i];
      if (p && p.programa && n.min >= minutos(p.inicio) && n.min < minutos(p.fim)) { noAr = p; break; }
    }
    var linha = $("mtNoAr");
    if (linha) {
      linha.hidden = !noAr;
      if (noAr) {
        linha.innerHTML = "";
        linha.appendChild(document.createElement("i"));
        linha.appendChild(document.createTextNode("No ar agora"));
        var nm = document.createElement("b"); nm.textContent = noAr.programa; linha.appendChild(nm);
        var h = document.createElement("span"); h.textContent = "· " + rotH(noAr.inicio) + " às " + rotH(noAr.fim);
        linha.appendChild(h);
      }
    }
    mostrar(); desenharAviso();
  }

  // aviso no celular: usa a mesma lista do app (os dois juntos, no mesmo aparelho)
  var AVISOS_KEY = "pontal-avisos-programas", API_AVISOS = String(RC.api || "").replace(/\/+$/, "") || API;
  function avisosLista() { try { return JSON.parse(localStorage.getItem(AVISOS_KEY) || "[]"); } catch (e) { return []; } }
  function guardarAvisos(l) { try { localStorage.setItem(AVISOS_KEY, JSON.stringify(l)); } catch (e) { /* cheio */ } }
  var podeAvisar = ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window) && location.protocol === "https:";
  function desenharAviso() {
    var b = $("mtAviso");
    if (!b) return;
    if (!podeAvisar || !noAr || (window.Notification && Notification.permission === "denied")) { b.hidden = true; return; }
    var on = avisosLista().indexOf(noAr.programa) > -1;
    b.hidden = false;
    b.classList.toggle("on", on);
    b.textContent = on ? "🔔 Aviso ligado: te chamo quando o " + noAr.programa + " começar"
      : "🔔 Me avise quando o " + noAr.programa + " começar";
  }
  function chaveBytes(b64) {
    var pad = "=".repeat((4 - b64.length % 4) % 4);
    var s = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function enviarInscricao(sub) {
    return fetch(API_AVISOS + "/api/push/inscrever", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sub: sub.toJSON ? sub.toJSON() : sub, programas: avisosLista() })
    }).then(function (r) { if (!r.ok) throw new Error("servidor"); });
  }
  function ativarAvisos() {
    return Promise.resolve(Notification.requestPermission()).then(function (perm) {
      if (perm !== "granted") throw "negado";
      return navigator.serviceWorker.register("../sw.js", { scope: "../" }).then(function () {
        return Promise.race([navigator.serviceWorker.ready, new Promise(function (_, n) { setTimeout(function () { n("demora"); }, 15000); })]);
      });
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) {
        if (s) return s;
        return fetch(API_AVISOS + "/api/push/chave").then(function (r) { return r.json(); }).then(function (j) {
          if (!j || !j.chave) throw "servidor";
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(j.chave) });
        });
      });
    }).then(enviarInscricao);
  }
  if ($("mtAviso")) $("mtAviso").onclick = function (e) {
    e.stopPropagation();
    if (!noAr) return;
    var nome = noAr.programa, lista = avisosLista(), b = $("mtAviso");
    if (lista.indexOf(nome) > -1) {
      guardarAvisos(lista.filter(function (x) { return x !== nome; })); desenharAviso();
      navigator.serviceWorker.getRegistration("../").then(function (reg) { return reg && reg.pushManager.getSubscription(); })
        .then(function (s) { if (s) return enviarInscricao(s); }).catch(function () {});
      return;
    }
    lista.push(nome); guardarAvisos(lista);
    b.textContent = "Ligando o aviso…";
    ativarAvisos().then(function () {
      desenharAviso();
    }, function (er) {
      guardarAvisos(avisosLista().filter(function (x) { return x !== nome; }));
      desenharAviso();
      b.hidden = false;
      b.textContent = er === "negado" ? "Os avisos estão bloqueados neste celular." : "Não deu para ligar o aviso agora. Tente de novo.";
    });
  };

  atualizarNoAr();
  setInterval(atualizarNoAr, 60000);
  // a programação editada no painel vale no lugar da que está no config.js
  fetch(API + "/api/conteudo").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    var p = d && d.conteudo && d.conteudo.programacao;
    if (p && Array.isArray(p.todos) && p.todos.length) { grade = p; atualizarNoAr(); }
  }).catch(function () {});

  // ---------- convite para instalar o app (some para quem já instalou) ----------
  (function () {
    var inst = $("mtInstalar");
    if (!inst) return;
    var instalado = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
    if (instalado) return;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var pedido = null;
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(function () {});
    if (ios) {
      inst.hidden = false;
      inst.onclick = function () { $("mtInstTxt").textContent = "No Safari, toque em Compartilhar (o quadrado com a seta) e depois em “Adicionar à Tela de Início”."; inst.classList.add("on"); };
    }
    window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); pedido = e; inst.hidden = false; });
    window.addEventListener("appinstalled", function () { inst.hidden = true; });
    if (!ios) inst.onclick = function () {
      if (!pedido) return;
      pedido.prompt();
      pedido.userChoice.then(function (r) { pedido = null; if (r && r.outcome === "accepted") inst.hidden = true; });
    };
  })();

  // nome da música tocando (vinhetas, spots e chamadas não aparecem)
  function limpar(t) {
    t = String(t || "").replace(/(\.(mp3|mpeg|mpga|m4a|wav))+$/i, "").replace(/_/g, " ")
      .replace(/^\d{1,3}[\s.\-]+/, "").replace(/\s*\(\d{1,2}\)$/, "").trim();
    if (t.indexOf(" ") < 0) t = t.replace(/-+/g, " ").trim();   // "TOCA-O-SEU-CORACAO" vira "TOCA O SEU CORACAO"
    if (!t || /^(jingle|vinheta|comercial|propaganda|spot|chamada|id |prefixo|hora certa|apresenta|radiosnet|tema de)/i.test(t) || /pontal\s*fm|vinheta|chamada|comercial|\bspot\b|propaganda/i.test(t)) return "";
    if (/[a-zà-ú]/.test(t)) return t;
    return t.toLowerCase().replace(/(^|[\s\-(])([a-zà-ú0-9])/g, function (m, a, c) { return a + c.toUpperCase(); });
  }
  function meta() {
    var cb = "__mt" + Date.now(), s = document.createElement("script");
    window[cb] = function (d) { delete window[cb]; s.remove(); musica = limpar(d && d.songtitle); mostrar(); };
    s.onerror = function () { s.remove(); };
    s.src = META + "&callback=" + cb;
    document.head.appendChild(s);
  }
  meta(); setInterval(meta, 30000);

  // ---------- comentários aprovados ----------
  function quando(d) { d = new Date(d); return isNaN(d) ? "" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }
  var lista = $("mtComLista");
  fetch(API + "/api/comentarios?noticia=" + encodeURIComponent(ID)).then(function (r) { return r.json(); }).then(function (j) {
    var cs = (j && j.comentarios) || [];
    $("mtComTit").textContent = cs.length ? "Comentários (" + cs.length + ")" : "Comentários";
    lista.innerHTML = "";
    if (!cs.length) { lista.innerHTML = '<p class="mt-vazio">Ninguém comentou ainda. Seja o primeiro!</p>'; return; }
    cs.forEach(function (c) {
      var d = document.createElement("div"); d.className = "mt-c";
      var p = document.createElement("p"); p.textContent = c.texto; d.appendChild(p);
      var s = document.createElement("small");
      s.textContent = c.nome + (c.bairro ? " · " + c.bairro : "") + " · " + quando(c.criado);
      d.appendChild(s); lista.appendChild(d);
    });
  }).catch(function () { lista.innerHTML = '<p class="mt-vazio">Os comentários não carregaram agora.</p>'; });

  // ---------- comentar aqui mesmo no site ----------
  // usa o mesmo cadastro do app (fica guardado neste aparelho): quem já se cadastrou só escreve
  var f = $("mtForm");
  if (!f) return;
  function perfil() { try { return JSON.parse(localStorage.getItem("pontal-perfil") || "{}") || {}; } catch (e) { return {}; } }
  function idVisitante() {
    var id = "";
    try { id = localStorage.getItem("pontal-visitante") || ""; } catch (e) { /* sem acesso */ }
    if (!/^[a-z0-9]{8,40}$/i.test(id)) {
      id = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 24);
      try { localStorage.setItem("pontal-visitante", id); } catch (e) { /* cheio */ }
    }
    return id;
  }
  var trocar = false;
  function desenharForm() {
    var p = perfil(), tem = !!(p.nome && p.whatsapp) && !trocar;
    $("mtCampos").hidden = tem;
    var q = $("mtQuem"); q.hidden = !tem; q.innerHTML = "";
    if (tem) {
      q.appendChild(document.createTextNode(f.anonimo.checked ? "Vai aparecer como: Anônimo " : "Comentando como " + p.nome + (p.bairro ? " · " + p.bairro : "") + " "));
      var x = document.createElement("button"); x.type = "button"; x.textContent = "não sou eu";
      x.onclick = function () { trocar = true; desenharForm(); };
      q.appendChild(x);
    } else {
      f.nome.value = f.nome.value || p.nome || ""; f.bairro.value = f.bairro.value || p.bairro || ""; f.whatsapp.value = f.whatsapp.value || p.whatsapp || "";
    }
    $("mtDica").textContent = f.anonimo.checked
      ? "Seu nome e bairro não aparecem para ninguém. Só a rádio sabe quem comentou. Todo comentário passa pela aprovação da rádio."
      : "Todo comentário passa pela aprovação da rádio antes de aparecer. Seu WhatsApp não aparece para ninguém.";
  }
  f.anonimo.onchange = desenharForm;
  f.hidden = false; desenharForm();
  var enviando = false;
  f.onsubmit = function (e) {
    e.preventDefault();
    if (enviando) return;
    var p = perfil(), usarCampos = !$("mtCampos").hidden;
    var nome = usarCampos ? f.nome.value.trim() : p.nome, bairro = usarCampos ? f.bairro.value.trim() : p.bairro;
    var zap = String(usarCampos ? f.whatsapp.value : p.whatsapp).replace(/\D/g, "");
    var txt = f.texto.value.trim();
    if (nome.length < 2) { alert("Escreva o seu nome."); f.nome.focus(); return; }
    if (zap.length < 10) { alert("Escreva o seu WhatsApp com DDD."); f.whatsapp.focus(); return; }
    if (txt.length < 3) { alert("Escreva o seu comentário."); f.texto.focus(); return; }
    enviando = true; $("mtEnviar").disabled = true; $("mtEnviar").textContent = "Enviando…";
    var id = idVisitante();
    var novo = { nome: nome, bairro: bairro, cidade: p.cidade || "Linhares", whatsapp: zap, foto: p.foto || "", desde: p.desde || Date.now() };
    try { localStorage.setItem("pontal-perfil", JSON.stringify(novo)); } catch (x) { /* cheio */ }
    var json = function (u, corpo) {
      return fetch(API + u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); });
    };
    json("/api/ouvintes", { id: id, nome: nome, bairro: bairro, cidade: novo.cidade, whatsapp: zap })
      .then(function () { return json("/api/comentarios", { id: id, noticia: ID, texto: txt, anonimo: f.anonimo.checked }); })
      .then(function (r) {
        if (!r.ok) throw new Error((r.j && r.j.erro) || "Não deu para enviar agora.");
        var ok = document.createElement("p"); ok.className = "mt-ok";
        ok.textContent = "Comentário enviado! Ele aparece aqui depois que a rádio aprovar.";
        f.parentNode.insertBefore(ok, f); f.texto.value = ""; trocar = false; desenharForm();
      })
      .catch(function (er) { alert(er && er.message && er.message !== "Failed to fetch" ? er.message : "Sem internet agora. Tente de novo."); })
      .then(function () { enviando = false; $("mtEnviar").disabled = false; $("mtEnviar").textContent = "Enviar comentário"; });
  };
})();
