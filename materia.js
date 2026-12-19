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
  var au = $("mtAudio"), ico = $("mtIco"), som = $("mtSom"), tocando = false, musica = "";
  function mostrar() {
    ico.textContent = tocando ? "❚❚" : "▶";
    $("mtPlayer").classList.toggle("on", tocando);
    som.textContent = tocando ? (musica ? "Tocando: " + musica : "Tocando agora") : "Toque para ouvir a rádio";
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
