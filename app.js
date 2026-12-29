(function () {
  "use strict";

  var C = window.RADIO_CONFIG;
  // conteúdo: última versão guardada (ou conteudo.js); o servidor atualiza depois
  var K = window.PontalOnline.inicial();

  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var body = document.body;
  var audio = $("audio");

  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name, extra) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("class", "i" + (extra ? " " + extra : ""));
    var u = document.createElementNS(ns, "use");
    u.setAttribute("href", "#i-" + name);
    s.appendChild(u);
    return s;
  }
  function whatsLink(text, number) {
    var n = (number || C.whatsapp || "").replace(/\D/g, "");
    return "https://wa.me/" + n + "?text=" + encodeURIComponent(text || "");
  }

  // registro simples de uso (vai para o banco de dados quando ele existir)
  function track(evento, dados) {
    try {
      var q = JSON.parse(localStorage.getItem("pontal-eventos") || "[]");
      q.push({ e: evento, d: dados || null, t: Date.now() });
      localStorage.setItem("pontal-eventos", JSON.stringify(q.slice(-300)));
    } catch (e) { /* ignora */ }
  }

  var toastTimer;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  // ===================================================================
  //  PLAYER (com anúncio em áudio antes do ao vivo)
  // ===================================================================
  var wantPlay = false;
  var mode = "live";             // "ad" enquanto toca o spot
  var retries = 0, retryTimer = null, ignorePauseUntil = 0;
  var playStartedAt = 0;

  function setState(state, text) {
    if (window.PontalVisita && !document.documentElement.classList.contains("modo-embed")) window.PontalVisita.tocando(state !== "idle");
    body.classList.toggle("is-playing", state === "playing");
    body.classList.toggle("is-loading", state === "loading");
    $("npStatus").textContent = text;
    $$("[data-toggle]").forEach(function (b) {
      b.setAttribute("aria-label", state === "idle" ? "Ouvir ao vivo" : "Pausar");
    });
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = state === "idle" ? "paused" : "playing";
    }
  }

  function setSrc(src) {
    ignorePauseUntil = Date.now() + 1000;
    audio.src = src;
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function (err) {
        if (err && err.name === "NotAllowedError") {
          wantPlay = false;
          setState("idle", "Toque para ouvir");
        }
      });
    }
  }

  function startStream() {
    clearTimeout(retryTimer);
    mode = "live";
    $("npAdTag").hidden = true;
    setSrc(C.stream);
    renderNow();
  }

  function adDue() {
    var ad = K.audioAnuncio;
    if (!ad || !ad.ativo || !ad.arquivo) return false;
    var last = parseInt(localStorage.getItem("pontal-ultimo-spot") || "0", 10);
    return Date.now() - last > (ad.intervaloMinutos || 30) * 60000;
  }

  function play() {
    wantPlay = true;
    retries = 0;
    playStartedAt = Date.now();
    track("play");
    if (window.PontalVisita) window.PontalVisita.play("/app");
    if (adDue()) {
      mode = "ad";
      localStorage.setItem("pontal-ultimo-spot", String(Date.now()));
      track("spot", { anunciante: K.audioAnuncio.anunciante });
      setState("loading", "Anúncio");
      $("npAdTag").hidden = false;
      setSrc(K.audioAnuncio.arquivo);
      renderNow();
    } else {
      setState("loading", "Conectando…");
      startStream();
    }
    pollMeta();
  }

  function stop() {
    if (wantPlay && playStartedAt) {
      track("escuta", { segundos: Math.round((Date.now() - playStartedAt) / 1000) });
    }
    wantPlay = false;
    mode = "live";
    $("npAdTag").hidden = true;
    clearTimeout(retryTimer);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    setState("idle", "Pausado");
    renderNow();
  }

  function toggle() { if (wantPlay) stop(); else play(); }

  // Aberto por cima do site (modo-embed): quem toca é o site. Os botões daqui
  // (e o timer de desligar) só mandam o recado, e assim a rádio nunca para ao trocar de tela.
  var EMBED = document.documentElement.classList.contains("modo-embed");
  function avisarSite(o) { try { window.parent.postMessage(o, location.origin); } catch (e) { /* sem site */ } }
  if (EMBED) {
    play = function () { wantPlay = true; setState("loading", "Conectando…"); avisarSite({ pontal: "tocar" }); };
    stop = function () { wantPlay = false; setState("idle", "Pausado"); avisarSite({ pontal: "parar" }); };
    toggle = function () { if (wantPlay) stop(); else play(); };
    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin || !e.data || e.data.pontal !== "estado") return;
      wantPlay = !!(e.data.tocando || e.data.carregando);
      if (typeof e.data.volume === "number") { $("volume").value = e.data.volume; $("volumeDesk").value = e.data.volume; }
      setState(e.data.tocando ? "playing" : e.data.carregando ? "loading" : "idle",
        e.data.tocando ? "Ao vivo" : e.data.carregando ? "Conectando…" : "Pausado");
    });
    avisarSite({ pontal: "pronto" });
  }

  function scheduleRetry() {
    if (!wantPlay) return;
    clearTimeout(retryTimer);
    retries++;
    setState("loading", navigator.onLine === false ? "Sem internet. Aguardando…" : "Reconectando…");
    retryTimer = setTimeout(startStream, Math.min(2000 * retries, 10000));
  }

  audio.addEventListener("playing", function () {
    retries = 0;
    setState("playing", mode === "ad" ? "Anúncio · o ao vivo começa já" : "Ao vivo");
  });
  audio.addEventListener("waiting", function () { if (wantPlay) setState("loading", "Carregando…"); });
  audio.addEventListener("error", function () {
    if (!wantPlay || !audio.getAttribute("src")) return;
    if (mode === "ad") startStream(); else scheduleRetry();
  });
  audio.addEventListener("ended", function () {
    if (mode === "ad") startStream(); else scheduleRetry();
  });
  audio.addEventListener("stalled", function () { if (wantPlay && audio.paused && mode === "live") scheduleRetry(); });
  audio.addEventListener("pause", function () {
    if (Date.now() < ignorePauseUntil) return;
    if (wantPlay && audio.getAttribute("src") && !audio.ended && !audio.error) {
      wantPlay = false;
      setState("idle", "Pausado");
    }
  });
  window.addEventListener("online", function () { if (wantPlay && mode === "live") { retries = 0; startStream(); } });

  $$("[data-toggle]").forEach(function (b) { b.addEventListener("click", toggle); });

  // tocar sozinho ao abrir (o navegador pode bloquear: aí começa no primeiro toque)
  if (!EMBED) (function () {
    var eventos = ["click", "touchend", "keydown"];
    var pausou = false;
    function desligarAuto() {
      eventos.forEach(function (ev) { document.removeEventListener(ev, aoTocarNaTela, true); });
    }
    function aoTocarNaTela(e) {
      if (pausou || !audio.paused) { desligarAuto(); return; }
      var alvo = e && e.target && e.target.closest ? e.target : null;
      if (alvo && alvo.closest("[data-toggle], #heroPlay, input[type=range]")) return;
      if (!wantPlay) play();
    }
    audio.addEventListener("playing", desligarAuto);
    $$("[data-toggle], #heroPlay").forEach(function (b) {
      b.addEventListener("click", function () { if (wantPlay) pausou = true; }, true);
    });
    eventos.forEach(function (ev) { document.addEventListener(ev, aoTocarNaTela, true); });
    setTimeout(function () { if (!wantPlay) play(); }, 300);
  })();
  $("heroPlay").addEventListener("click", function () {
    if (!wantPlay && window.innerWidth < 1000) openPlayer();
    toggle();
  });
  document.addEventListener("keydown", function (e) {
    if (e.code === "Space" && (e.target === document.body)) { e.preventDefault(); toggle(); }
    if (e.key === "Escape") { closePlayer(); closeSheets(); }
  });

  // volume da rádio (dois controles: player em tela cheia e barra do computador),
  // separado do volume do celular. No iPhone o Safari não deixa mudar audio.volume,
  // então lá o som passa por um "botão de ganho" (Web Audio).
  var vols = [$("volume"), $("volumeDesk")];
  var volume = parseFloat(localStorage.getItem("pontal-volume"));
  if (isNaN(volume)) volume = 1;
  vols.forEach(function (v) { v.value = volume; });
  var somCtx = null, ganho = null;
  if (isIOS && !EMBED) {
    audio.crossOrigin = "anonymous";
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* ok */ }
  }
  function aplicarVolume() {
    if (EMBED) return;                               // dentro do site, quem toca é o site
    if (!isIOS) { audio.volume = volume; return; }
    if (!ganho && volume >= 0.999) return;
    if (!ganho) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        somCtx = new AC();
        var fonte = somCtx.createMediaElementSource(audio);
        ganho = somCtx.createGain();
        fonte.connect(ganho); ganho.connect(somCtx.destination);
      } catch (e) { ganho = null; return; }
    }
    if (somCtx.state !== "running") somCtx.resume();
    ganho.gain.value = volume;
  }
  aplicarVolume();
  vols.forEach(function (v) {
    v.addEventListener("input", function () {
      volume = parseFloat(v.value);
      vols.forEach(function (o) { if (o !== v) o.value = v.value; });
      localStorage.setItem("pontal-volume", v.value);
      if (EMBED) avisarSite({ pontal: "volume", v: volume }); else aplicarVolume();
    });
  });
  audio.addEventListener("play", function () { if (somCtx && somCtx.state !== "running") somCtx.resume(); });

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", play);
    navigator.mediaSession.setActionHandler("pause", stop);
    try { navigator.mediaSession.setActionHandler("stop", stop); } catch (e) { /* opcional */ }
  }

  // player em tela cheia
  var np = $("np");
  function openPlayer() {
    np.classList.add("open");
    np.setAttribute("aria-hidden", "false");
    setTimeout(function () { $("npClose").focus(); }, 300);
  }
  function closePlayer() {
    np.classList.remove("open");
    np.setAttribute("aria-hidden", "true");
  }
  $("miniOpen").addEventListener("click", openPlayer);
  $("npClose").addEventListener("click", closePlayer);
  // arrastar para baixo fecha
  var touchY = null;
  np.addEventListener("touchstart", function (e) { if (np.scrollTop <= 0) touchY = e.touches[0].clientY; }, { passive: true });
  np.addEventListener("touchend", function (e) {
    if (touchY != null && e.changedTouches[0].clientY - touchY > 90) closePlayer();
    touchY = null;
  });

  // ===================================================================
  //  PROGRAMAÇÃO
  // ===================================================================
  var DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  var DIAS_CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

  function nowAtRadio() {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: C.fuso, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(new Date());
    var get = function (t) { return (parts.find(function (p) { return p.type === t; }) || {}).value; };
    var h = parseInt(get("hour"), 10) % 24;
    return {
      day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")),
      minutes: h * 60 + parseInt(get("minute"), 10),
      hour: h
    };
  }
  function toMin(s) { var p = s.split(":"); return +p[0] * 60 + +p[1]; }
  function label(s) {
    var p = s.split(":");
    var h = p[0] === "24" ? 0 : +p[0];
    return p[1] === "00" ? h + "h" : h + "h" + p[1];
  }
  function grade(day) { return C.programacao[DIAS[day]] || C.programacao.todos || []; }

  var currentProgram = null;
  var selectedDay = null;

  // ----- avisos no celular: sininho de cada programa -----
  var API_AVISOS = (window.PontalOnline && window.PontalOnline.api) || "";
  var AVISOS_KEY = "pontal-avisos-programas";
  // aberto dentro da página inicial (app instalado): quem pede a permissão é a janela principal
  var JAN = window;
  try { if (window.parent !== window && window.parent.location.origin === location.origin) JAN = window.parent; } catch (e) { /* outro site */ }
  function programasAvisar() { try { return JSON.parse(localStorage.getItem(AVISOS_KEY) || "[]"); } catch (e) { return []; } }
  function guardarProgramas(l) { try { localStorage.setItem(AVISOS_KEY, JSON.stringify(l)); } catch (e) { /* cheio */ } }
  function ehIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function instalado() { return (JAN.matchMedia && JAN.matchMedia("(display-mode: standalone)").matches) || JAN.navigator.standalone === true; }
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
      body: JSON.stringify({ sub: sub.toJSON ? sub.toJSON() : sub, programas: programasAvisar() })
    }).then(function (r) { if (!r.ok) throw new Error("servidor"); });
  }
  // pede a permissão (tem que ser logo no toque) e inscreve este aparelho
  function ativarAvisos() {
    if (!API_AVISOS) return Promise.reject("nao");
    if (!("serviceWorker" in JAN.navigator) || !("PushManager" in JAN) || !("Notification" in JAN)) {
      return Promise.reject(ehIOS() && !instalado() ? "ios" : "nao");
    }
    return Promise.resolve(JAN.Notification.requestPermission()).then(function (perm) {
      if (perm !== "granted") throw "negado";
      // se o aparelho não terminar de preparar em 15 s, avisa em vez de ficar travado
      return Promise.race([JAN.navigator.serviceWorker.ready, new Promise(function (_, n) { setTimeout(function () { n("demora"); }, 15000); })]);
    }).then(function (reg) {
      return reg.pushManager.getSubscription().then(function (s) {
        if (s) return s;
        return fetch(API_AVISOS + "/api/push/chave").then(function (r) { return r.json(); }).then(function (j) {
          if (!j || !j.chave) throw "servidor";
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(j.chave) });
        });
      });
    }).then(function (sub) { return enviarInscricao(sub).then(function () { return sub; }); });
  }
  function explicarAviso(e) {
    if (e === "ios") toast("No iPhone, primeiro instale o app: toque em Compartilhar e depois em “Adicionar à Tela de Início”. Depois abra pelo ícone e toque no sininho de novo.");
    else if (e === "negado") toast("Os avisos estão bloqueados. Libere as notificações da Pontal FM nas configurações do aparelho.");
    else if (e === "nao") toast("Este aparelho não aceita avisos por aqui.");
    else toast("Não deu para ativar agora. Confira a internet e tente de novo.");
  }
  // "Me avise das notícias de Linhares": usa a mesma inscrição dos sininhos
  var AVISO_NOTICIAS = "__noticias_linhares";
  function desenharAvisoNoticias() {
    var b = $("avisoNoticias"); if (!b) return;
    var on = programasAvisar().indexOf(AVISO_NOTICIAS) > -1;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.lastChild.textContent = on ? "Aviso de notícias de Linhares ligado" : "Me avise das notícias de Linhares";
  }
  if ($("avisoNoticias")) {
    desenharAvisoNoticias();
    $("avisoNoticias").addEventListener("click", function () {
      var lista = programasAvisar();
      if (lista.indexOf(AVISO_NOTICIAS) > -1) {
        guardarProgramas(lista.filter(function (x) { return x !== AVISO_NOTICIAS; }));
        desenharAvisoNoticias();
        toast("Pronto, não vou mais avisar das notícias.");
        if ("serviceWorker" in JAN.navigator) JAN.navigator.serviceWorker.ready
          .then(function (reg) { return reg.pushManager.getSubscription(); })
          .then(function (s) { if (s) return enviarInscricao(s); }).catch(function () { /* tenta depois */ });
        return;
      }
      lista.push(AVISO_NOTICIAS); guardarProgramas(lista);
      ativarAvisos().then(function () {
        desenharAvisoNoticias();
        toast("Combinado! Te aviso quando sair notícia importante de Linhares (no máximo 3 por dia).");
        track("aviso_noticias");
      }).catch(function (e) {
        guardarProgramas(programasAvisar().filter(function (x) { return x !== AVISO_NOTICIAS; }));
        desenharAvisoNoticias();
        explicarAviso(e);
      });
    });
  }
  function sinoDoPrograma(nome) {
    var on = programasAvisar().indexOf(nome) > -1;
    var b = el("button", "sino" + (on ? " on" : ""));
    b.type = "button";
    b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", on ? "Parar de avisar quando " + nome + " começar" : "Me avise quando " + nome + " começar");
    b.title = on ? "Aviso ligado" : "Me avise quando começar";
    b.appendChild(icon("bell"));
    b.addEventListener("click", function () {
      var lista = programasAvisar();
      if (lista.indexOf(nome) > -1) {
        guardarProgramas(lista.filter(function (x) { return x !== nome; }));
        renderDay();
        toast("Pronto, não vou mais avisar de " + nome + ".");
        if ("serviceWorker" in JAN.navigator) JAN.navigator.serviceWorker.ready
          .then(function (reg) { return reg.pushManager.getSubscription(); })
          .then(function (s) { if (s) return enviarInscricao(s); }).catch(function () { /* tenta depois */ });
        return;
      }
      lista.push(nome); guardarProgramas(lista);
      ativarAvisos().then(function () {
        renderDay();
        toast("Combinado! Te aviso quando " + nome + " começar.");
        track("aviso_programa", { programa: nome });
      }).catch(function (e) {
        guardarProgramas(programasAvisar().filter(function (x) { return x !== nome; }));
        renderDay();
        explicarAviso(e);
      });
    });
    return b;
  }

  function renderPrograms() {
    var now = nowAtRadio();
    var list = grade(now.day);
    currentProgram = null;
    list.forEach(function (p) {
      if (now.minutes >= toMin(p.inicio) && now.minutes < toMin(p.fim)) currentProgram = p;
    });

    // saudação
    var nome = (perfil().nome || "").split(" ")[0];
    var saud = now.hour < 5 ? "Boa madrugada" : now.hour < 12 ? "Bom dia" : now.hour < 18 ? "Boa tarde" : "Boa noite";
    $("hello").textContent = saud + (nome ? ", " + nome : "");
    $("helloSub").textContent = "Pontal FM Linhares · " + C.slogan;

    // hero
    $("heroProgram").textContent = currentProgram ? currentProgram.programa : C.nome;
    $("heroSub").textContent = currentProgram
      ? label(currentProgram.inicio) + " às " + label(currentProgram.fim) + " · " + C.slogan
      : C.slogan;

    // cartões "Hoje na Pontal" a partir do programa atual
    var wrap = $("progHome");
    wrap.innerHTML = "";
    var startIdx = Math.max(0, list.indexOf(currentProgram));
    list.slice(startIdx).concat(list.slice(0, startIdx)).slice(0, 6).forEach(function (p) {
      var c = el("div", "prog-card" + (p === currentProgram ? " now" : ""));
      c.appendChild(el("span", "t", label(p.inicio) + " – " + label(p.fim)));
      c.appendChild(el("strong", null, p.programa));
      if (p === currentProgram) {
        var b = el("span", "badge-live sm");
        b.appendChild(el("span", "dot"));
        b.appendChild(document.createTextNode("NO AR"));
        c.appendChild(b);
      }
      wrap.appendChild(c);
    });

    if (selectedDay === null) selectedDay = now.day;
    renderDay();
    renderNow();
  }

  function renderDayChips() {
    var wrap = $("dayChips");
    var today = nowAtRadio().day;
    for (var i = 0; i < 7; i++) {
      var d = (today + i) % 7;
      var b = el("button", null, i === 0 ? "Hoje" : DIAS_CURTO[d]);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.dataset.day = d;
      b.addEventListener("click", function (e) {
        selectedDay = +e.currentTarget.dataset.day;
        renderDay();
      });
      wrap.appendChild(b);
    }
  }

  function renderDay() {
    var now = nowAtRadio();
    $$("#dayChips button").forEach(function (b) {
      b.setAttribute("aria-selected", String(+b.dataset.day === selectedDay));
    });
    var ul = $("progList");
    ul.innerHTML = "";
    grade(selectedDay).forEach(function (p) {
      var li = el("li");
      var isToday = selectedDay === now.day;
      var ini = toMin(p.inicio), fim = toMin(p.fim);
      if (isToday && now.minutes >= ini && now.minutes < fim) li.className = "now";
      else if (isToday && now.minutes >= fim) li.className = "past";
      var th = el("div", "thumb");
      th.appendChild(icon(li.className === "now" ? "radio" : "mic"));
      var info = el("div", "info");
      info.appendChild(el("strong", null, p.programa));
      var sp = K.patrocinioProgramas && K.patrocinioProgramas[p.programa];
      info.appendChild(el("small", null, label(p.inicio) + " – " + label(p.fim) + (sp ? " · Oferecimento " + sp : "")));
      li.appendChild(th);
      li.appendChild(info);
      li.appendChild(sinoDoPrograma(p.programa));
      if (li.className === "now") {
        var b = el("span", "badge-live sm");
        b.appendChild(el("span", "dot"));
        b.appendChild(document.createTextNode("NO AR"));
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
  }

  // ===================================================================
  //  TOCANDO AGORA (metadados Shoutcast via JSONP)
  // ===================================================================
  var song = null, metaFails = 0, metaTimer = null;
  var M = window.PontalMusica, parseSong = M.parseSong, jsonp = M.jsonp, buscarCapa = M.buscarCapa;

  function pollMeta() {
    clearTimeout(metaTimer);
    if (!C.metadados || metaFails >= 5) return;
    jsonp(C.metadados).then(function (data) {
      metaFails = 0;
      var next = parseSong(data && data.songtitle);
      if (JSON.stringify(next) !== JSON.stringify(song)) {
        song = next; capa = null; renderNow();
        if (song) {
          var pedido = song;
          buscarCapa(song).then(function (c) { if (song === pedido && c) { capa = c; renderNow(); } });
        }
      }
    }).catch(function () { metaFails++; }).then(function () {
      metaTimer = setTimeout(pollMeta, wantPlay ? 12000 : 30000);
    });
  }

  // ===================================================================
  //  CAPA DO DISCO da música tocando (catálogo público do iTunes)
  //  Só aceita o resultado se o artista E a música batem com o que a
  //  rádio mandou; senão fica a logo. Também corrige o nome exibido
  //  quando o arquivo da rádio vem sem o traço (ex.: "D'ARBYWISHING WELL").
  // ===================================================================
  var LOGO_CAPA = "assets/icon-512.png";
  var capa = null;
  function mostrarArte(src) {
    var wrap = document.querySelector(".np-art-wrap");
    if (wrap) wrap.classList.toggle("is-cover", src !== LOGO_CAPA);
    $$("#miniOpen img, .np-art").forEach(function (im) {
      if (im.getAttribute("src") === src) return;
      im.onerror = function () { im.onerror = null; im.src = LOGO_CAPA; if (wrap) wrap.classList.remove("is-cover"); };
      im.src = src;
    });
  }

  function renderNow() {
    var title, artist;
    var temCapa = mode !== "ad" && song && capa;
    if (mode === "ad") {
      title = "Mensagem do patrocinador";
      artist = K.audioAnuncio.anunciante;
    } else if (temCapa) {
      title = capa.title;
      artist = capa.artist;
    } else if (song) {
      title = song.title;
      artist = song.artist || C.nome;
    } else {
      title = currentProgram ? currentProgram.programa : C.nome;
      artist = C.nome;
    }
    $("npTitle").textContent = title;
    $("npArtist").textContent = artist;
    $("miniTitle").textContent = title;
    $("miniSub").textContent = mode === "ad" ? "Anúncio" : (song ? artist + " · Ao vivo" : "Ao vivo · " + C.slogan);
    mostrarArte(temCapa ? capa.img : LOGO_CAPA);

    var prog = $("npProgram");
    prog.innerHTML = "";
    if (currentProgram) {
      prog.appendChild(document.createTextNode("No ar: "));
      prog.appendChild(el("strong", null, currentProgram.programa));
      prog.appendChild(document.createTextNode(" · até " + label(currentProgram.fim)));
    }
    var sp = currentProgram && K.patrocinioProgramas && K.patrocinioProgramas[currentProgram.programa];
    var spEl = $("npSponsor");
    spEl.hidden = !sp;
    if (sp) {
      spEl.innerHTML = "";
      spEl.appendChild(icon("megaphone"));
      spEl.appendChild(document.createTextNode("Oferecimento: "));
      spEl.appendChild(el("strong", null, sp));
    }

    if ("mediaSession" in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: title, artist: artist,
        album: currentProgram ? currentProgram.programa + " · " + C.nome : C.nome,
        artwork: temCapa ? [{ src: capa.img, sizes: "600x600", type: "image/jpeg" }] : [
          { src: "assets/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "assets/icon-512.png", sizes: "512x512", type: "image/png" }
        ]
      });
    }
  }

  // ===================================================================
  //  PUBLICIDADE: banners e ofertas
  // ===================================================================
  function demoTag() { var t = el("span", "tag-demo", "EXEMPLO"); return t; }

  var bannersQtd = 0;
  function renderBanners() {
    var wrap = $("carousel"), dots = $("carouselDots");
    wrap.innerHTML = ""; dots.innerHTML = "";
    var list = (K.banners || []).filter(function (b) { return b.ativo; });
    list.forEach(function (b, i) {
      var a = el("a", "banner" + (b.imagem ? " has-img" : ""));
      a.style.background = "linear-gradient(135deg," + b.cores[0] + "," + b.cores[1] + ")";
      if (b.imagem) a.appendChild(coverImg(b.imagem, "banner-img"));
      if (b.link === "anuncie") {
        a.href = "#/anuncie";            // primeiro mostra os tipos de anúncio; o WhatsApp vem depois
      } else if (b.link) {
        a.href = b.link;
        a.target = "_blank"; a.rel = "noopener";
      } else {
        a.href = "#";
      }
      if (b.link !== "anuncie" && window.PontalVisita) window.PontalVisita.banner(a, b.id);
      a.addEventListener("click", function (e) {
        track("banner_clique", { id: b.id });
        if (a.getAttribute("href") === "#") { e.preventDefault(); toast(b.anunciante + " — " + b.texto); }
      });
      if (b.arte) {                      // só a arte do patrocinador, sem texto por cima
        a.className = "banner so-arte"; a.style.background = "#0b1224";
        a.setAttribute("aria-label", b.anunciante || "Patrocinador");
        a.appendChild(coverImg(b.arte, "arte-fundo"));
        var art = coverImg(b.arte, "arte"); art.alt = b.anunciante || ""; a.appendChild(art);
        wrap.appendChild(a);
        dots.appendChild(el("span", i === 0 ? "on" : ""));
        track("banner_exibicao", { id: b.id });
        return;
      }
      var sp = el("span", "sp", b.link === "anuncie" ? "Pontal FM" : "Patrocinado · " + b.anunciante);
      if (K.demo && b.link !== "anuncie") sp.appendChild(demoTag());
      var top = el("div");
      top.appendChild(sp);
      top.appendChild(el("h3", null, b.titulo));
      top.appendChild(el("p", null, b.texto));
      a.appendChild(top);
      a.appendChild(el("span", "banner-cta", b.botao));
      wrap.appendChild(a);
      dots.appendChild(el("span", i === 0 ? "on" : ""));
      track("banner_exibicao", { id: b.id });
    });
    dots.hidden = list.length < 2;
    bannersQtd = list.length;
    wrap.scrollLeft = 0;
    if (wrap.dataset.pronto) return;      // rolagem automática já ligada
    wrap.dataset.pronto = "1";
    // pontos + rolagem automática
    var idx = 0;
    wrap.addEventListener("scroll", function () {
      idx = Math.round(wrap.scrollLeft / wrap.clientWidth);
      Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? "on" : ""; });
    }, { passive: true });
    var paused = false;
    wrap.addEventListener("pointerdown", function () { paused = true; });
    setInterval(function () {
      if (paused || !bannersQtd || document.hidden) return;
      idx = (idx + 1) % bannersQtd;
      wrap.scrollTo({ left: idx * (wrap.clientWidth + 12), behavior: "smooth" });
    }, 5000);
  }

  function offerCard(o) {
    var b = el("button", "offer");
    b.type = "button";
    var top = el("div", "offer-top" + (o.imagem ? " has-img" : ""));
    top.style.background = "linear-gradient(135deg," + (o.cor || "#338ced") + ", rgba(0,0,0,.25))";
    if (o.imagem) top.appendChild(coverImg(o.imagem, "offer-img"));
    top.appendChild(el("span", "cat", o.categoria));
    top.appendChild(el("span", "off", o.desconto));
    var bd = el("div", "offer-body");
    var emp = el("small", null, o.empresa + " ");
    if (K.demo) emp.appendChild(demoTag());
    bd.appendChild(emp);
    bd.appendChild(el("strong", null, o.oferta));
    if (o.preco) bd.appendChild(el("span", "price", o.preco));
    b.appendChild(top);
    b.appendChild(bd);
    b.addEventListener("click", function () { openCoupon(o); });
    return b;
  }

  function renderOffers() {
    var list = (K.ofertas || []).filter(function (o) { return o.ativo; });
    var home = $("ofertasHome"), all = $("ofertasAll");
    home.innerHTML = ""; all.innerHTML = "";
    list.forEach(function (o) { home.appendChild(offerCard(o)); all.appendChild(offerCard(o)); });
    home.closest(".block").hidden = !list.length;
    if (!list.length) all.appendChild(emptyBox("tag", "As ofertas exclusivas para ouvintes da Pontal aparecem aqui em breve. Fique ligado!"));
  }

  function renderRaffle() {
    var s = K.sorteio;
    var box = $("raffle");
    if (!s || !s.ativo || !s.titulo) { box.hidden = true; $("sorteioQuickTxt").textContent = "Em breve · fique ligado"; return; }
    box.hidden = false;
    $("raffleTitle").textContent = s.titulo;
    $("raffleDesc").textContent = s.descricao;
    $("raffleMeta").textContent = "Oferecimento " + s.patrocinador + " · Sorteio dia " + s.data + (K.demo ? " · EXEMPLO" : "");
    $("sorteioQuickTxt").textContent = s.titulo;
    var pr = perfil();
    var nome = pr.nome ? " Meu nome é " + pr.nome + (pr.bairro ? ", do bairro " + pr.bairro : "") + (pr.cidade ? ", de " + pr.cidade : "") + "." : "";
    $("raffleBtn").href = whatsLink(s.palavraChave + "!" + nome);
    $("raffleBtn").onclick = function () { track("sorteio_participar"); };
  }

  // cupom
  var cpCurrent = null;
  function openCoupon(o) {
    cpCurrent = o;
    track("oferta_clique", { id: o.id });
    $("cpEmpresa").textContent = o.empresa + (K.demo ? " · EXEMPLO" : "");
    $("cpOferta").textContent = o.oferta + (o.preco ? " — " + o.preco : "");
    $("cpValidade").textContent = "Válido até " + o.validade;
    $("cpCode").textContent = o.cupom;
    var w = $("cpWhats");
    w.hidden = !o.whatsapp;
    if (o.whatsapp) w.href = whatsLink("Olá! Vi a oferta na Pontal FM: " + o.oferta + ". Cupom " + o.cupom, o.whatsapp);
    openSheet("couponSheet");
  }
  $("cpCopy").addEventListener("click", function () {
    if (!cpCurrent) return;
    (navigator.clipboard ? navigator.clipboard.writeText(cpCurrent.cupom) : Promise.reject())
      .then(function () { toast("Cupom copiado!"); }, function () { toast("Cupom: " + cpCurrent.cupom); });
  });

  // ===================================================================
  //  FOLHAS, ABAS E BOTÕES
  // ===================================================================
  function openSheet(id) {
    closeSheets();
    $("sheetBackdrop").hidden = false;
    $(id).hidden = false;
  }
  function closeSheets() {
    $("sheetBackdrop").hidden = true;
    $$(".sheet").forEach(function (s) { s.hidden = true; });
  }
  $("sheetBackdrop").addEventListener("click", closeSheets);

  // ---------- rotas (#/noticias, #/noticia/n1 ...) ----------
  var SECOES = [
    { id: "inicio", nome: "Início", icone: "home" },
    { id: "programacao", nome: "Programação", icone: "calendar" },
    { id: "noticias", nome: "Notícias", icone: "news" },
    { id: "podcasts", nome: "Podcasts", icone: "podcast", desc: "Programas para ouvir depois" },
    { id: "ofertas", nome: "Ofertas & Sorteios", icone: "tag" },
    { id: "eventos", nome: "Eventos", icone: "star", desc: "Agenda da rádio" },
    { id: "recados", nome: "Recados", icone: "message", desc: "Mande um alô" },
    { id: "galeria", nome: "Galeria", icone: "image", desc: "Fotos e bastidores" },
    { sep: true },
    { id: "equipe", nome: "Equipe", icone: "users", desc: "Locutores e direção" },
    { id: "sobre", nome: "Sobre", icone: "info", desc: "Nossa história" },
    { id: "contato", nome: "Contato", icone: "phone", desc: "Fale com a rádio" },
    { id: "anuncie", nome: "Anuncie", icone: "megaphone", desc: "Sua marca na Pontal" },
    { id: "conta", nome: "Sua conta", icone: "user", desc: "Cadastro, notificações e timer" }
  ];
  var TAB_DE = { noticia: "noticias", podcasts: "mais", eventos: "mais", recados: "mais", galeria: "mais", equipe: "mais", sobre: "mais", contato: "mais", anuncie: "mais", conta: "mais" };
  var SIDE_DE = { noticia: "noticias", mais: "inicio" };

  function route() {
    var parts = (location.hash.replace(/^#\/?/, "") || "inicio").split("/");
    var name = parts[0];
    if (!document.querySelector('[data-view="' + name + '"]')) name = "inicio";
    if (name === "noticia") renderArticle(parts[1]);
    $$(".view").forEach(function (v) { v.classList.toggle("active", v.dataset.view === name); });
    var tab = TAB_DE[name] || name;
    $$(".tab").forEach(function (t) {
      var on = t.dataset.tab === tab;
      t.classList.toggle("active", on);
      if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    var side = SIDE_DE[name] || name;
    $$("#sideLinks a").forEach(function (a) {
      var on = a.dataset.sec === side;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    var sec = SECOES.filter(function (x) { return x.id === name; })[0];
    document.title = (sec && name !== "inicio" ? sec.nome + " · " : "") + "Pontal FM Linhares · Na sua sintonia";
    window.scrollTo(0, 0);
    closePlayer();
    closeSheets();
    track("pagina", { p: name });
  }
  window.addEventListener("hashchange", route);
  // seta de voltar (modo card): volta para onde a pessoa estava; se abriu direto, vai para o site
  var bVoltar = $("voltarCard");
  if (bVoltar) bVoltar.addEventListener("click", function () {
    if (EMBED) { avisarSite({ pontal: "fechar" }); return; }
    var veioDoSite = document.referrer && document.referrer.indexOf(location.origin) === 0;
    if (veioDoSite && history.length > 1) history.back();
    else location.href = "./#tudo";
  });
  function goTab(name) { location.hash = "#/" + name; }

  // compartilhar
  $$("[data-share]").forEach(function (b) {
    b.addEventListener("click", function () {
      var data = { title: C.nome, text: "Estou ouvindo a " + C.nome + " ao vivo! Ouça você também:", url: location.href.split("#")[0] };
      track("compartilhar");
      if (navigator.share) navigator.share(data).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(data.text + " " + data.url).then(function () { toast("Link copiado! É só colar e enviar."); });
      else toast(data.url);
    });
  });

  // links
  // o pedido já vai com o nome e o bairro de quem se cadastrou
  function textoPedido() {
    var ap = window.PontalPerfil ? window.PontalPerfil.apresentacao() : "";
    return ap ? "Olá, Pontal FM! " + ap + " Quero pedir uma música: " : C.mensagemWhatsapp;
  }
  var pedido = whatsLink(textoPedido());
  $("pedidoCard").href = pedido;
  $("pedidoCard").addEventListener("click", function () { this.href = whatsLink(textoPedido()); track("pedido_musica"); });
  var LINKS = {
    pedido: pedido,
    whatsapp: whatsLink("Olá, Pontal FM!"),
    instagram: C.instagram,
    facebook: C.facebook,
    email: "mailto:" + C.email
  };
  $$("[data-link]").forEach(function (a) {
    a.href = LINKS[a.dataset.link] || "#";
    if (a.dataset.link === "pedido") a.addEventListener("click", function () { a.href = whatsLink(textoPedido()); track("pedido_musica"); });
  });
  $$("[data-anuncie]").forEach(function (a) { a.href = whatsLink("Olá! Quero anunciar minha empresa na Pontal FM."); });
  $("mailTxt").textContent = C.email;
  $("whatsTxt").textContent = formatPhone(C.whatsapp);
  $("frase").textContent = C.frase;
  $("year").textContent = new Date().getFullYear();

  function formatPhone(n) {
    var d = (n || "").replace(/\D/g, "").replace(/^55/, "");
    return d.length === 11 ? "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7) : d;
  }

  // ===================================================================
  //  CADASTRO (local até existir banco de dados)
  // ===================================================================
  function perfil() {
    try { return JSON.parse(localStorage.getItem("pontal-perfil") || "{}"); } catch (e) { return {}; }
  }
  var form = $("cadastroForm");
  function fillForm() {
    var p = perfil();
    ["nome", "cidade", "bairro"].forEach(function (k) { if (p[k]) form.elements[k].value = p[k]; });
    if (p.whatsapp) form.elements.whatsapp.value = formatPhone(p.whatsapp);
    if (p.nome) $("cadastroTitle").textContent = "Seu cadastro";
    desenharQuemPublica();
  }
  fillForm();
  // cadastro feito pelo card que aparece ao abrir
  window.addEventListener("pontal-perfil", function () { fillForm(); renderPrograms(); renderRaffle(); });
  $("fotoBtn").addEventListener("click", function () {
    if (window.PontalPerfil) window.PontalPerfil.abrir(function () { toast("Cadastro atualizado!"); });
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var dados = {
      nome: form.elements.nome.value.trim(),
      cidade: form.elements.cidade.value.trim(),
      bairro: form.elements.bairro.value.trim(),
      whatsapp: form.elements.whatsapp.value
    };
    var p = window.PontalPerfil ? window.PontalPerfil.salvar(dados) : dados;
    if (!window.PontalPerfil) localStorage.setItem("pontal-perfil", JSON.stringify(p));
    track("cadastro", { cidade: p.cidade });
    $("cadastroTitle").textContent = "Seu cadastro";
    toast("Cadastro salvo! Obrigado, " + p.nome.split(" ")[0] + ".");
    renderPrograms();
    renderRaffle();
  });

  // notificações
  function notifLabel() {
    if (!("Notification" in JAN)) return ehIOS() && !instalado() ? "No iPhone, instale o app para receber avisos" : "Não disponível neste aparelho";
    return JAN.Notification.permission === "granted" ? "Ativadas" :
      JAN.Notification.permission === "denied" ? "Bloqueadas nas configurações do aparelho" : "Avisos de promoções e programas";
  }
  $("notifTxt").textContent = notifLabel();
  $("notifBtn").addEventListener("click", function () {
    ativarAvisos().then(function () {
      $("notifTxt").textContent = notifLabel();
      toast("Avisos ativados! Toque no sininho de um programa para saber quando ele começa.");
      track("notificacao_ativada");
    }).catch(function (e) { $("notifTxt").textContent = notifLabel(); explicarAviso(e); });
  });
  // mantém a inscrição em dia no servidor (1 vez por dia)
  (function () {
    var hoje = new Date().toDateString();
    if (!API_AVISOS || !("serviceWorker" in JAN.navigator) || !("PushManager" in JAN) || localStorage.getItem("pontal-avisos-dia") === hoje) return;
    if (!("Notification" in JAN) || JAN.Notification.permission !== "granted") return;
    JAN.navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (s) { if (s) return enviarInscricao(s).then(function () { localStorage.setItem("pontal-avisos-dia", hoje); }); })
      .catch(function () { /* tenta amanhã */ });
  })();

  // ===================================================================
  //  TIMER PARA DESLIGAR
  // ===================================================================
  var sleepTimer = null, sleepEnd = 0, sleepTick = null;
  $$("[data-sleep-open]").forEach(function (b) { b.addEventListener("click", function () { openSheet("sleepSheet"); }); });
  function sleepStatus(txt) {
    $$(".sleep-status").forEach(function (s) { s.textContent = txt; });
    $$(".sleep-dot").forEach(function (d) { d.hidden = !sleepTimer; });
  }
  $$("#sleepOptions button").forEach(function (b) {
    b.addEventListener("click", function () {
      var min = +b.dataset.min;
      clearTimeout(sleepTimer); clearInterval(sleepTick); sleepTimer = null;
      $$("#sleepOptions button").forEach(function (x) { x.classList.remove("active"); });
      closeSheets();
      if (!min) { sleepStatus("Desligado"); toast("Timer desligado"); return; }
      b.classList.add("active");
      sleepEnd = Date.now() + min * 60000;
      sleepTimer = setTimeout(function () {
        stop(); sleepTimer = null; clearInterval(sleepTick);
        sleepStatus("Desligado");
        toast("Boa noite! A rádio foi desligada pelo timer.");
      }, min * 60000);
      var upd = function () { sleepStatus("Desliga em " + Math.max(1, Math.round((sleepEnd - Date.now()) / 60000)) + " min"); };
      upd();
      sleepTick = setInterval(upd, 30000);
      toast("A rádio vai desligar em " + b.textContent + ".");
      if (!wantPlay) play();
    });
  });

  // ===================================================================
  //  INSTALAR
  // ===================================================================
  var deferredPrompt = null;
  var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  // o convite para instalar aparece em "Mais" e também no início (só para quem ainda não instalou)
  function mostrarInstalar(sim) {
    sim = false; // pedido da rádio: o ouvinte não vê convite para baixar/instalar
    $("installRow").hidden = !sim;
    if ($("installCard")) $("installCard").hidden = !sim;
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferredPrompt = e; mostrarInstalar(true);
  });
  function instalar() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () { deferredPrompt = null; mostrarInstalar(false); });
    } else if (isIOS) {
      toast("No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.");
    }
  }
  $("installRow").addEventListener("click", instalar);
  if ($("installCard")) $("installCard").addEventListener("click", instalar);
  window.addEventListener("appinstalled", function () { mostrarInstalar(false); track("app_instalado"); });
  if (isIOS && !standalone) {
    mostrarInstalar(true);
    $("installTxt").textContent = "Compartilhar › Adicionar à Tela de Início";
    if ($("installCardTxt")) $("installCardTxt").textContent = "No Safari: Compartilhar › Adicionar à Tela de Início.";
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }

  // ===================================================================
  //  SITE: notícias, podcasts, galeria, recados, eventos, equipe...
  // ===================================================================
  function exTag(item) { return item && item.exemplo ? el("span", "tag-demo inline", "EXEMPLO") : null; }
  function slug(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]+/g, ""); }
  var CAT_ICON = { promocao: "gift", programacao: "calendar", linhares: "pin" };
  // parágrafos do texto; @perfil vira link do Instagram e https://... vira link
  var LINKS = /(^|[\s(])@([a-z0-9_.]{2,30}[a-z0-9_])|https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/gi;
  function paragraphs(box, text) {
    String(text || "").split(/\n{2,}/).forEach(function (p) {
      p = p.trim(); if (!p) return;
      var par = el("p"), ult = 0, m;
      LINKS.lastIndex = 0;
      while ((m = LINKS.exec(p))) {
        var ini = m.index + (m[1] ? m[1].length : 0), url, txt;
        if (m[2]) { url = "https://www.instagram.com/" + m[2] + "/"; txt = "@" + m[2]; } else { url = m[0]; txt = m[0]; }
        par.appendChild(document.createTextNode(p.slice(ult, ini)));
        var a = el("a", null, txt); a.href = url; a.target = "_blank"; a.rel = "noopener";
        par.appendChild(a); ult = m.index + m[0].length;
      }
      par.appendChild(document.createTextNode(p.slice(ult)));
      box.appendChild(par);
    });
  }

  // imagem de capa (banner, oferta, notícia). Se não carregar, some e fica a cor.
  function coverImg(src, cls) {
    var img = document.createElement("img");
    img.className = cls; img.alt = ""; img.loading = "lazy"; img.decoding = "async";
    img.onerror = function () { img.remove(); };
    img.src = src;
    return img;
  }
  function newsCard(n) {
    var a = el("a", "news cat-" + slug(n.categoria));
    a.href = "#/noticia/" + n.id;
    var cover = el("div", "news-cover");
    cover.appendChild(icon(CAT_ICON[slug(n.categoria)] || "radio"));
    if (n.imagem) cover.appendChild(coverImg(n.imagem, "cover-img"));
    var body = el("div", "news-body");
    var meta = el("span", "meta", n.categoria + " · " + n.data);
    var t = exTag(n); if (t) meta.appendChild(t);
    body.appendChild(meta);
    body.appendChild(el("strong", null, n.titulo));
    body.appendChild(el("p", null, n.resumo));
    a.appendChild(cover); a.appendChild(body);
    return a;
  }
  // ---- notícias automáticas (o robô atualiza dados/noticias.json a cada 30 min) ----
  var AUTO = null, filtroNews = "todas";
  var AREAS = [["todas", "Todas"], ["regiao", "Linhares"], ["es", "Espírito Santo"], ["brasil", "Brasil"]];
  var AREA_NOME = { regiao: "Linhares", es: "ES", brasil: "Brasil" };
  function carregarNoticiasAuto() {
    fetch("dados/noticias.json", { cache: "no-cache" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.noticias && d.noticias.length) { AUTO = d; renderNews(); } })
      .catch(function () { /* sem internet: fica só com as da Pontal */ });
  }
  function haQuanto(iso) {
    var min = Math.round((Date.now() - new Date(iso)) / 60000);
    if (min < 1) return "agora";
    if (min < 60) return "há " + min + " min";
    var hr = Math.round(min / 60);
    if (hr < 24) return "há " + hr + " h";
    if (hr < 48) return "ontem";
    return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  }
  function autoCard(n) {
    var a = el("a", "news news-auto area-" + n.area);
    a.href = n.link; a.target = "_blank"; a.rel = "noopener";
    var cover = el("div", "news-cover");
    cover.appendChild(icon(n.area === "regiao" ? "pin" : "news"));
    if (n.imagem) {
      var img = document.createElement("img");
      img.alt = ""; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; img.decoding = "async";
      img.onerror = function () { img.remove(); };
      img.src = n.imagem;
      cover.appendChild(img);
    }
    var body = el("div", "news-body");
    var meta = el("span", "meta", n.fonte + " · " + haQuanto(n.data));
    if (n.area === "regiao") meta.appendChild(el("span", "tag-area", "Linhares"));
    if (n.policial) meta.appendChild(el("span", "tag-area tag-pol", "Polícia"));
    body.appendChild(meta);
    body.appendChild(el("strong", null, n.titulo));
    if (n.resumo) body.appendChild(el("p", null, n.resumo));
    var go = el("span", "news-src", "Ler no " + n.fonte);
    go.appendChild(icon("external"));
    body.appendChild(go);
    a.appendChild(cover); a.appendChild(body);
    a.addEventListener("click", function () { track("noticia_externa", { fonte: n.fonte }); });
    return a;
  }
  function renderNews() {
    var list = K.noticias || [];
    var auto = AUTO ? AUTO.noticias : [];
    var home = $("newsHome"), all = $("newsAll");
    home.innerHTML = ""; all.innerHTML = "";
    // início: até 2 da Pontal + automáticas (região primeiro) até completar 4
    var destaque = auto.filter(function (n) { return n.area === "regiao" && !n.policial; }).concat(auto.filter(function (n) { return n.area !== "regiao" && !n.policial; }));
    list.slice(0, 2).forEach(function (n) { home.appendChild(newsCard(n)); });
    destaque.slice(0, 4 - Math.min(2, list.length)).forEach(function (n) { home.appendChild(autoCard(n)); });
    home.closest(".block").hidden = !home.children.length;
    list.forEach(function (n) { all.appendChild(newsCard(n)); });
    if (!list.length) all.appendChild(emptyBox("news", "Nenhuma notícia da Pontal publicada ainda."));

    var blk = $("autoBlock");
    blk.hidden = !auto.length;
    if (!auto.length) return;
    var chips = $("newsChips"); chips.innerHTML = "";
    AREAS.forEach(function (a) {
      var qtd = a[0] === "todas" ? auto.length : auto.filter(function (n) { return n.area === a[0]; }).length;
      if (!qtd) return;
      var b = el("button", null, a[1]); b.type = "button"; b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(filtroNews === a[0]));
      b.addEventListener("click", function () { filtroNews = a[0]; renderNews(); });
      chips.appendChild(b);
    });
    var box = $("newsAuto"); box.innerHTML = "";
    auto.filter(function (n) { return filtroNews === "todas" || n.area === filtroNews; })
      .forEach(function (n) { box.appendChild(autoCard(n)); });
    $("autoNote").textContent = "Manchetes de " + (AUTO.fontes || []).join(", ") + ". Atualizadas sozinhas " + haQuanto(AUTO.atualizado) +
      ". Ao tocar, a matéria completa abre no site de origem.";
  }
  function renderArticle(id) {
    var n = (K.noticias || []).filter(function (x) { return x.id === id; })[0];
    var box = $("article");
    box.innerHTML = "";
    if (!n) { box.appendChild(emptyBox("news", "Notícia não encontrada.")); return; }
    var cover = el("div", "art-cover cat-" + slug(n.categoria));
    cover.appendChild(icon(CAT_ICON[slug(n.categoria)] || "radio"));
    if (n.imagem) cover.appendChild(coverImg(n.imagem, "cover-img"));
    box.appendChild(cover);
    var meta = el("p", "meta", n.categoria + " · " + n.data);
    var t = exTag(n); if (t) meta.appendChild(t);
    box.appendChild(meta);
    box.appendChild(el("h1", null, n.titulo));
    box.appendChild(el("p", "lead", n.resumo));
    var text = el("div", "text"); paragraphs(text, n.texto); box.appendChild(text);
    if (n.fonte) {
      var fonte = el("p", "art-fonte", "Fonte: ");
      if (/^https?:\/\//.test(n.fonteLink || "")) {
        var fl = el("a", null, n.fonte); fl.href = n.fonteLink; fl.target = "_blank"; fl.rel = "noopener";
        fonte.appendChild(fl);
      } else fonte.appendChild(document.createTextNode(n.fonte));
      box.appendChild(fonte);
    }
    var actions = el("div", "art-actions");
    var sh = el("button", "btn btn-ghost"); sh.type = "button";
    sh.appendChild(icon("share")); sh.appendChild(document.createTextNode("Compartilhar"));
    // link de compartilhar: a página n/<id>.html mostra a foto e o título da reportagem no WhatsApp.
    // Ela é criada pelo robô em até 30 minutos depois de publicar; antes disso, vai o link normal.
    var linkBonito = location.origin + "/n/" + encodeURIComponent(n.id) + ".html", temBonito = false;
    if (window.fetch) fetch(linkBonito, { method: "HEAD", cache: "no-store" }).then(function (r) { temBonito = r.ok; }).catch(function () {});
    sh.addEventListener("click", function () {
      var url = temBonito ? linkBonito : location.href;
      if (navigator.share) navigator.share({ title: n.titulo, text: n.titulo, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(n.titulo + " " + url).then(function () { toast("Link copiado!"); });
      track("noticia_compartilhada", { id: n.id });
    });
    actions.appendChild(sh);
    box.appendChild(actions);
    box.appendChild(comentarios(n.id));
    track("noticia_lida", { id: n.id });
  }

  // ---------- comentários da matéria (quem tem cadastro comenta; pode ser anônimo) ----------
  function comentarios(noticia) {
    var API = (window.PontalOnline && window.PontalOnline.api) || "";
    var sec = el("section", "comentarios");
    var tit = el("h2", "com-titulo", "Comentários");
    sec.appendChild(tit);
    var form = el("form", "card form com-form");
    var quem = el("div", "recado-quem"); quem.hidden = true;
    var ta = el("textarea"); ta.name = "texto"; ta.maxLength = 500; ta.placeholder = "O que você achou desta notícia?";
    var lab = el("label", "com-anonimo");
    var cb = el("input"); cb.type = "checkbox"; cb.name = "anonimo";
    lab.appendChild(cb); lab.appendChild(document.createTextNode(" Comentar como anônimo"));
    var btn = el("button", "btn btn-primary"); btn.type = "submit";
    var dica = el("p", "hint");
    form.appendChild(quem); form.appendChild(ta); form.appendChild(lab); form.appendChild(btn); form.appendChild(dica);
    sec.appendChild(form);
    var lista = el("div", "com-lista");
    sec.appendChild(lista);
    var itens = [], meus = [];   // meus: o que a pessoa mandou agora e ainda espera aprovação

    function desenharForm() {
      var P = window.PontalPerfil, p = perfil(), ok = P && P.completo();
      quem.innerHTML = ""; quem.hidden = !ok;
      if (ok) {
        if (cb.checked) quem.appendChild(el("span", null, "Vai aparecer como: Anônimo"));
        else {
          var im = el("img", "note-avatar"); im.src = p.foto; im.alt = ""; quem.appendChild(im);
          quem.appendChild(el("span", null, p.nome + (p.bairro ? " · " + p.bairro : "")));
        }
      }
      btn.textContent = ok ? "Enviar comentário" : "Fazer cadastro para comentar";
      dica.textContent = cb.checked
        ? "Seu nome, foto e bairro não aparecem para ninguém. Só a rádio sabe quem comentou. Todo comentário passa pela aprovação da rádio antes de aparecer."
        : "Todo comentário passa pela aprovação da rádio antes de aparecer. Seja respeitoso.";
    }
    function desenharLista() {
      lista.innerHTML = "";
      tit.textContent = itens.length ? "Comentários (" + itens.length + ")" : "Comentários";
      meus.forEach(function (c) {
        var card = noteCard(c); card.classList.add("com-aguardando");
        card.appendChild(el("p", "com-espera", "Aguardando aprovação da rádio. Só você está vendo."));
        lista.appendChild(card);
      });
      if (!itens.length && !meus.length) { lista.appendChild(el("p", "hint", "Ninguém comentou ainda. Seja o primeiro!")); return; }
      itens.forEach(function (c) { lista.appendChild(noteCard(c)); });
    }
    function buscar() {
      if (!API || !window.fetch) return;
      fetch(API + "/api/comentarios?noticia=" + encodeURIComponent(noticia), { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && Array.isArray(j.comentarios)) { itens = j.comentarios; desenharLista(); } })
        .catch(function () { /* sem internet */ });
    }
    cb.addEventListener("change", desenharForm);
    var enviando = false;
    form.onsubmit = function (e) {
      e.preventDefault();
      var P = window.PontalPerfil;
      if (!P || !P.completo()) {
        if (P) P.abrir(function () { desenharForm(); toast("Prontinho! Agora é só escrever o comentário."); ta.focus(); });
        return;
      }
      var txt = ta.value.trim();
      if (txt.length < 3) { toast("Escreva o seu comentário."); ta.focus(); return; }
      if (enviando || !API) return;
      enviando = true; btn.disabled = true; btn.textContent = "Enviando…";
      function postar() {
        return fetch(API + "/api/comentarios", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: P.idVisitante(), noticia: noticia, texto: txt, anonimo: cb.checked }) })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; }); });
      }
      postar().then(function (res) {
        if (res.status === 403) return P.enviado().then(postar);   // o servidor ainda não tinha o cadastro
        return res;
      }).then(function (res) {
        if (res.status !== 200) throw new Error((res.j && res.j.erro) || "Não deu para comentar agora.");
        meus.unshift(res.j.comentario); desenharLista();
        ta.value = "";
        track("comentario_enviado", { id: noticia });
        toast("Comentário enviado! Ele aparece aqui depois que a rádio aprovar.");
      }).catch(function (er) {
        toast(er && er.message && er.message !== "Failed to fetch" ? er.message : "Sem internet agora. Tente de novo.");
      }).then(function () { enviando = false; btn.disabled = false; desenharForm(); });
    };
    desenharForm(); desenharLista(); buscar();
    return sec;
  }

  function emptyBox(ic, msg, linkText, href) {
    var d = el("div", "empty");
    d.appendChild(icon(ic));
    d.appendChild(el("p", null, msg));
    if (linkText) {
      var a = el("a", "btn btn-ghost", linkText); a.href = href; a.target = "_blank"; a.rel = "noopener";
      d.appendChild(a);
    }
    return d;
  }

  function renderPodcasts() {
    var box = $("podList"); box.innerHTML = "";
    var list = K.podcasts || [];
    if (!list.length) { box.appendChild(emptyBox("podcast", "Os podcasts da Pontal aparecem aqui em breve.")); return; }
    list.forEach(function (p) {
      var row = el("div", "pod");
      var art = el("div", "pod-art"); art.appendChild(icon("podcast"));
      var info = el("div", "pod-info");
      info.appendChild(el("strong", null, p.titulo));
      var sm = el("small", null, p.programa + " · " + p.data + " · " + p.duracao);
      var t = exTag(p); if (t) sm.appendChild(t);
      info.appendChild(sm);
      var btn;
      if (p.audio) {
        btn = el("button", "pod-play"); btn.type = "button"; btn.setAttribute("aria-label", "Ouvir " + p.titulo);
        btn.appendChild(icon("play", "i-fill"));
        btn.addEventListener("click", function () {
          if (wantPlay) stop();
          var a = info.querySelector("audio");
          if (!a) { a = el("audio"); a.controls = true; a.src = p.audio; info.appendChild(a); }
          a.play(); track("podcast_play", { id: p.id });
        });
      } else if (p.link) {
        btn = el("a", "pod-play"); btn.href = p.link; btn.target = "_blank"; btn.rel = "noopener";
        btn.setAttribute("aria-label", "Ouvir " + p.titulo);
        btn.appendChild(icon("play", "i-fill"));
      } else {
        btn = el("span", "pod-play"); btn.setAttribute("aria-disabled", "true"); btn.title = "Em breve";
        btn.appendChild(icon("clock"));
      }
      row.appendChild(art); row.appendChild(info); row.appendChild(btn);
      box.appendChild(row);
    });
  }

  function renderGallery() {
    var box = $("gallery"); box.innerHTML = "";
    var list = K.galeria || [];
    if (!list.length) {
      box.appendChild(emptyBox("image", "As fotos da Pontal estão no nosso Instagram. Em breve, aqui também!", "Ver no Instagram", C.instagram));
      return;
    }
    list.forEach(function (g) {
      var f = el("figure");
      var img = el("img"); img.src = g.src; img.alt = g.legenda || "Foto da Pontal FM"; img.loading = "lazy";
      f.appendChild(img);
      if (g.legenda) f.appendChild(el("figcaption", null, g.legenda));
      box.appendChild(f);
    });
  }

  function quandoFoi(iso) {
    var d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
    if (!(s >= 0)) return "";
    if (s < 60) return "agora";
    if (s < 3600) return "há " + Math.floor(s / 60) + " min";
    if (s < 86400) return "há " + Math.floor(s / 3600) + " h";
    return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
  }
  function noteCard(r) {
    var n = el("article", "note" + (r.foto ? " note-foto" : ""));
    n.appendChild(el("p", null, r.texto));
    var f = el("footer");
    if (r.foto) {
      var im = el("img", "note-avatar"); im.src = r.foto; im.alt = ""; im.loading = "lazy"; im.width = 32; im.height = 32;
      f.appendChild(im);
    }
    f.appendChild(el("strong", null, r.nome));
    var lugar = r.bairro || r.cidade;
    var quando = r.criado ? quandoFoi(r.criado) : r.data;
    f.appendChild(document.createTextNode((lugar ? " · " + lugar : "") + (quando ? " · " + quando : "")));
    var t = exTag(r); if (t) f.appendChild(t);
    n.appendChild(f);
    return n;
  }
  // recados que os ouvintes publicaram pelo app (vêm do servidor)
  var recadosAbertos = [];
  var API_MURAL = (window.PontalOnline && window.PontalOnline.api) || "";
  function buscarMural() {
    if (!API_MURAL || !window.fetch) return;
    fetch(API_MURAL + "/api/recados", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && Array.isArray(j.recados)) { recadosAbertos = j.recados; renderWall(); } })
      .catch(function () { /* sem internet */ });
  }
  function desenharQuemPublica() {
    var P = window.PontalPerfil, p = perfil(), ok = P && P.completo();
    var quem = $("recadoQuem"), ta = $("recadoForm").elements.texto;
    quem.hidden = !ok; quem.innerHTML = "";
    if (ok) {
      var im = el("img", "note-avatar"); im.src = p.foto; im.alt = ""; quem.appendChild(im);
      quem.appendChild(el("span", null, p.nome + (p.bairro ? " · " + p.bairro : "")));
    }
    $("recadoBtn").textContent = ok ? "Publicar no mural" : "Fazer cadastro para publicar";
    $("recadoHint").textContent = ok
      ? "Seu recado aparece no mural na hora. Seja gentil: a rádio pode tirar recados que não combinam com o mural."
      : "Para publicar, faça seu cadastro com foto. Seu recado aparece no mural na hora, com sua foto, nome e bairro.";
    ta.disabled = false;
  }
  function renderWall() {
    var list = recadosAbertos.concat(K.recados || []);
    var home = $("wallHome"), all = $("wallAll");
    home.innerHTML = ""; all.innerHTML = "";
    list.slice(0, 2).forEach(function (r) { home.appendChild(noteCard(r)); });
    list.forEach(function (r) { all.appendChild(noteCard(r)); });
    if (!list.length) {
      all.appendChild(emptyBox("message", "Seja o primeiro a deixar um recado!"));
      var a = el("a", "note"); a.href = "#/recados"; a.style.display = "block"; a.style.textDecoration = "none";
      a.appendChild(el("p", null, "Mande um alô para quem você gosta. Os recados escolhidos aparecem aqui e podem ir ao ar!"));
      home.appendChild(a);
    }
  }
  $("recadoZap").addEventListener("click", function () {
    var pf = perfil(), txt = $("recadoForm").elements.texto.value.trim();
    this.href = whatsLink("RECADO PARA LER NO AR\n" + (pf.nome ? "Nome: " + pf.nome + (pf.bairro ? "\nBairro: " + pf.bairro : "") + "\n\n" : "") + txt);
    track("recado_whatsapp");
  });
  var publicando = false;
  $("recadoForm").onsubmit = (function (e) {
    e.preventDefault();
    var f = e.target, P = window.PontalPerfil;
    if (!P || !P.completo()) {
      if (P) P.abrir(function () { desenharQuemPublica(); toast("Prontinho! Agora é só escrever e publicar."); f.elements.texto.focus(); });
      return;
    }
    var txt = f.elements.texto.value.trim();
    if (txt.length < 3) { toast("Escreva o seu recado."); f.elements.texto.focus(); return; }
    if (publicando || !API_MURAL) return;
    publicando = true; $("recadoBtn").disabled = true; $("recadoBtn").textContent = "Publicando…";
    function postar() {
      return fetch(API_MURAL + "/api/recados", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: P.idVisitante(), texto: txt }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; }); });
    }
    postar().then(function (res) {
      // o servidor ainda não tinha o cadastro com foto: manda de novo e tenta outra vez
      if (res.status === 403) return P.enviado().then(postar);
      return res;
    }).then(function (res) {
      if (res.status !== 200) throw new Error((res.j && res.j.erro) || "Não deu para publicar agora.");
      recadosAbertos.unshift(res.j.recado); renderWall();
      f.elements.texto.value = "";
      track("recado_publicado");
      toast("Recado publicado no mural!");
    }).catch(function (er) {
      toast(er && er.message && er.message !== "Failed to fetch" ? er.message : "Sem internet agora. Tente de novo.");
    }).then(function () { publicando = false; $("recadoBtn").disabled = false; desenharQuemPublica(); });
  });
  buscarMural();
  setInterval(function () { if (!document.hidden && !(window.PontalDescanso && window.PontalDescanso()) && /recados|inicio|^#?\/?$/.test(location.hash || "")) buscarMural(); }, 60000);

  var MESES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function eventCard(ev) {
    var d = el("article", "event");
    var p = String(ev.data || "").split("/");
    var date = el("div", "event-date");
    date.appendChild(el("b", null, p[0] || "?"));
    date.appendChild(el("small", null, MESES_CURTO[(+p[1] || 1) - 1]));
    var info = el("div", "event-info");
    info.appendChild(el("strong", null, ev.titulo));
    var sm = el("small");
    sm.appendChild(icon("clock")); sm.appendChild(document.createTextNode(ev.hora + " "));
    sm.appendChild(icon("pin")); sm.appendChild(document.createTextNode(ev.local));
    var t = exTag(ev); if (t) sm.appendChild(t);
    info.appendChild(sm);
    if (ev.descricao) info.appendChild(el("p", null, ev.descricao));
    d.appendChild(date); d.appendChild(info);
    return d;
  }
  function renderEvents() {
    var list = K.eventos || [];
    var home = $("eventsHome"), all = $("eventsAll");
    home.innerHTML = ""; all.innerHTML = "";
    list.slice(0, 2).forEach(function (ev) { home.appendChild(eventCard(ev)); });
    list.forEach(function (ev) { all.appendChild(eventCard(ev)); });
    home.closest(".block").hidden = !list.length;
    if (!list.length) all.appendChild(emptyBox("star", "Nenhum evento agendado no momento. Acompanhe a Pontal no Instagram para não perder nada!", "Ver no Instagram", C.instagram));
  }

  function renderTeam() {
    var box = $("team"); box.innerHTML = "";
    if (!(K.equipe || []).length) box.appendChild(emptyBox("users", "Em breve você conhece aqui as vozes da Pontal FM."));
    (K.equipe || []).forEach(function (m) {
      var c = el("article", "member");
      var av = el("div", "avatar");
      if (m.foto) { var img = el("img"); img.src = m.foto; img.alt = m.nome; av.appendChild(img); }
      else av.textContent = (m.nome || "?").split(" ").map(function (w) { return w[0]; }).slice(0, 2).join("").toUpperCase();
      c.appendChild(av);
      c.appendChild(el("strong", null, m.nome));
      c.appendChild(el("small", null, m.funcao + (m.programa ? " · " + m.programa : "")));
      var t = exTag(m); if (t) c.appendChild(t);
      box.appendChild(c);
    });
  }

  function renderAbout() {
    var box = $("aboutText"); box.innerHTML = "";
    paragraphs(box, (K.sobre && K.sobre.texto) || C.frase);
    $("cidadeTxt").textContent = "Pontal FM Linhares · " + ((K.sobre && K.sobre.cidade) || "Linhares - ES") + " · Rádio online 24 horas";
  }

  $("contatoForm").onsubmit = (function (e) {
    e.preventDefault();
    var f = e.target;
    var via = (e.submitter && e.submitter.dataset.via) || "whats";
    var txt = f.elements.texto.value.trim();
    var nome = f.elements.nome.value.trim();
    var assunto = f.elements.assunto.value;
    if (via === "email") {
      location.href = "mailto:" + C.email + "?subject=" + encodeURIComponent("[Site] " + assunto + " - " + nome) + "&body=" + encodeURIComponent(txt + "\n\n" + nome);
    } else {
      window.open(whatsLink(assunto.toUpperCase() + "\nNome: " + nome + "\n\n" + txt), "_blank", "noopener");
    }
    track("contato", { via: via, assunto: assunto });
  });

  // cada opção da tela Anuncie tem o seu valor; a rádio troca os valores no painel (Anunciantes → Preços no app)
  var PLANOS = [
    { id: "banner", icone: "image", titulo: "Banner no site e no app", preco: "R$ 80 por mês", texto: "Uma imagem da sua empresa que passa no carrossel da tela inicial do app e do site da Pontal. Quem toca no banner vai direto para o seu WhatsApp, Instagram ou site.", itens: ["Fica no ar o mês inteiro, 24 horas por dia", "Aparece para quem ouve a rádio pelo celular e pelo computador", "Você manda a foto ou a arte; se não tiver, a rádio ajuda a montar", "Pode trocar a imagem 1 vez por mês (uma promoção nova, por exemplo)"] },
    { id: "spot", icone: "volume", titulo: "Spot em áudio", preco: "R$ 400 por mês", texto: "Um comercial em áudio de até 30 segundos falando da sua empresa, que toca no meio da programação da rádio.", itens: ["Toca 5 vezes por dia, de segunda a sábado, em horários diferentes", "Quem ouve no rádio, no app e no site escuta", "A rádio grava com a voz dos locutores: R$ 100, uma vez só (se já tiver o áudio pronto, não paga)", "Pode trocar o texto do comercial 1 vez por mês"] },
    { id: "patrocinio", icone: "mic", titulo: "Patrocínio de programa", preco: "R$ 750 por mês", texto: "O pacote mais completo: sua empresa vira a patrocinadora de um programa da Pontal e aparece na rádio, no app, no site e nas redes sociais.", itens: ["Nome citado ao vivo pelo locutor na abertura e no encerramento do programa", "Chamadas do programa durante o dia com o nome da sua empresa (“Tarde Pontal, oferecimento de…”)", "Nome da empresa no player do app e na programação, no horário do programa", "Banner no site e no app o mês inteiro", "2 posts no feed e 4 stories por mês nas redes da Pontal", "Você escolhe o programa (conforme o que estiver livre)", "Só 1 patrocinador por programa: sua marca fica sozinha"] },
    { id: "oferta", icone: "tag", titulo: "Oferta exclusiva", preco: "R$ 50 por mês", texto: "Sua empresa dá um desconto ou um brinde só para quem ouve a Pontal. A oferta aparece na aba Ofertas do app, e o ouvinte vai até você para aproveitar. Exemplo: “Pizzaria do João: 10% de desconto para ouvintes da Pontal”.", itens: ["Você escolhe a oferta: um desconto, um brinde ou frete grátis", "A rádio coloca a oferta na aba Ofertas do app, com a foto, o que você está dando e um botão para o seu WhatsApp", "Ela fica lá o mês inteiro, para todo mundo que abre o app", "Para pegar a oferta, o cliente fala “vim pela Pontal” ou mostra a tela do celular", "Assim você vê quantos clientes chegaram pela rádio: dá para medir se o anúncio está funcionando", "Dá para trocar a oferta 1 vez por mês"] },
    { id: "redes", icone: "insta", titulo: "Redes sociais da Pontal", preco: "A partir de R$ 50", texto: "A Pontal divulga a sua empresa no Instagram e no Facebook da rádio, para os seguidores dela.", itens: ["1 stories por dia, de segunda a sábado, com link para o seu WhatsApp: R$ 50 por semana", "1 post por semana no feed do Instagram e do Facebook, que fica no perfil: R$ 100", "1 Reels por semana, gravado pela rádio na sua empresa e publicado em parceria com o seu perfil: R$ 200", "Todos os posts pagos saem marcados como publicidade paga"] }
  ];
  function precoDo(p) {
    var v = K.precosAnuncio && K.precosAnuncio[p.id];
    return v != null && String(v).trim() !== "" ? String(v).trim() : p.preco;
  }
  function itensDo(p) {
    var v = K.precosAnuncio && K.precosAnuncio[p.id + "_itens"];
    if (v != null && String(v).trim() !== "") return String(v).split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
    return p.itens;
  }
  function renderPlans() {
    var box = $("plans"); box.innerHTML = "";
    PLANOS.forEach(function (p) {
      var c = el("article", "plan");
      var ic = el("div", "p-icon"); ic.appendChild(icon(p.icone));
      c.appendChild(ic);
      c.appendChild(el("h3", null, p.titulo));
      var preco = precoDo(p);
      if (preco) c.appendChild(el("p", "plan-preco", preco));
      var tx = K.precosAnuncio && K.precosAnuncio[p.id + "_texto"];
      c.appendChild(el("p", null, tx && String(tx).trim() ? String(tx).trim() : p.texto));
      if (itensDo(p).length) c.appendChild(el("p", "plan-como", "Como funciona:"));
      var ul = el("ul"); itensDo(p).forEach(function (i) { ul.appendChild(el("li", null, i)); });
      c.appendChild(ul);
      // cada tipo tem seu botão: a mensagem já chega dizendo o que a empresa quer
      var go = el("a", "btn btn-ghost plan-cta");
      go.href = whatsLink("Olá, Pontal FM! Quero anunciar minha empresa com: " + p.titulo + (preco ? " (" + preco + ")" : "") + ". Como faço?");
      go.target = "_blank"; go.rel = "noopener";
      go.appendChild(icon("whats"));
      go.appendChild(document.createTextNode("Quero esse"));
      go.addEventListener("click", function () { track("anuncie_clique", { plano: p.titulo }); });
      c.appendChild(go);
      box.appendChild(c);
    });
  }

  function renderMenus() {
    var side = $("sideLinks"), grid = $("menuGrid");
    side.innerHTML = ""; grid.innerHTML = "";
    SECOES.forEach(function (s) {
      if (s.sep) { side.appendChild(el("div", "sep")); return; }
      // "Início" volta para o site da rádio (a página principal)
      var a = el("a"); a.href = "#/" + s.id; a.dataset.sec = s.id;
      a.appendChild(icon(s.icone)); a.appendChild(document.createTextNode(s.nome));
      side.appendChild(a);
      if (s.desc) {
        var m = el("a", "menu-item"); m.href = "#/" + s.id;
        m.appendChild(icon(s.icone));
        m.appendChild(el("strong", null, s.nome));
        m.appendChild(el("small", null, s.desc));
        grid.appendChild(m);
      }
    });
  }

  // ===================================================================
  //  INÍCIO
  // ===================================================================
  renderMenus();
  renderNews();
  renderPodcasts();
  renderGallery();
  renderWall();
  renderEvents();
  renderTeam();
  renderAbout();
  renderPlans();
  carregarNoticiasAuto();
  setInterval(carregarNoticiasAuto, 15 * 60000);
  renderDayChips();
  renderPrograms();
  renderBanners();
  renderOffers();
  renderRaffle();
  setInterval(renderPrograms, 60000);
  pollMeta();
  setState("idle", "Toque para ouvir");
  route();

  // o que o painel salvar aparece aqui sem precisar recarregar
  window.PontalOnline.acompanhar(function (novo) {
    K = novo;
    renderNews(); renderPodcasts(); renderGallery(); renderWall(); renderEvents();
    renderTeam(); renderAbout(); renderBanners(); renderOffers(); renderRaffle(); renderPlans();
    var p = (location.hash.replace(/^#\/?/, "") || "").split("/");
    if (p[0] === "noticia") renderArticle(p[1]);
  });
  track("abriu_app");
})();
