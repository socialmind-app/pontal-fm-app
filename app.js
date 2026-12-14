(function () {
  "use strict";

  var C = window.RADIO_CONFIG;
  // o painel pode ter editado o conteúdo neste navegador
  var K = (function () {
    try {
      var saved = JSON.parse(localStorage.getItem("pontal-conteudo") || "null");
      if (saved && saved.banners) return Object.assign({}, window.RADIO_CONTEUDO, saved);
    } catch (e) { /* ignora */ }
    return window.RADIO_CONTEUDO;
  })();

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
  $("heroPlay").addEventListener("click", function () {
    if (!wantPlay && window.innerWidth < 1000) openPlayer();
    toggle();
  });
  document.addEventListener("keydown", function (e) {
    if (e.code === "Space" && (e.target === document.body)) { e.preventDefault(); toggle(); }
    if (e.key === "Escape") { closePlayer(); closeSheets(); }
  });

  // volume (dois controles: player em tela cheia e barra do computador)
  if (isIOS) {
    $("volumeRow").hidden = true;
  } else {
    var vols = [$("volume"), $("volumeDesk")];
    var saved = parseFloat(localStorage.getItem("pontal-volume"));
    if (!isNaN(saved)) vols.forEach(function (v) { v.value = saved; });
    audio.volume = parseFloat(vols[0].value);
    vols.forEach(function (v) {
      v.addEventListener("input", function () {
        audio.volume = parseFloat(v.value);
        vols.forEach(function (o) { if (o !== v) o.value = v.value; });
        localStorage.setItem("pontal-volume", v.value);
      });
    });
  }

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
  var KEEP_UPPER = /^(DJ|MC|FM|AM|AC\/DC|UB40|R&B|II|III|IV|MPB)$/;

  function smartCase(s) {
    if (/[a-zà-ú]/.test(s)) return s;
    return s.toLowerCase().replace(/(^|[\s(\-/&])([a-zà-ú0-9])/g, function (m, sep, ch) {
      return sep + ch.toUpperCase();
    }).split(" ").map(function (w) {
      return KEEP_UPPER.test(w.toUpperCase()) ? w.toUpperCase() : w;
    }).join(" ");
  }
  function parseSong(raw) {
    if (!raw) return null;
    var s = String(raw).replace(/(\.(mp3|mpeg|mpga|aac|m4a|wav|ogg|flac|wma))+$/i, "")
      .replace(/([A-Za-z])_(T|S|LL|RE|VE|D|M)\b/gi, "$1'$2")   // DON_T → DON'T
      .replace(/_/g, " ").replace(/\s+/g, " ").trim();
    if (!s || s.toUpperCase() === C.nome.toUpperCase()) return null;
    if (C.ignorarMetadados && C.ignorarMetadados.test(s)) return null;
    var parts = s.split(/\s+-\s+/);
    // tira número de faixa do começo ("11 Nome da música")
    parts = parts.map(function (p) { return p.replace(/^\d{1,3}[\s.\-]+(?=\D)/, ""); });
    if (parts.length >= 2) return { artist: smartCase(parts.shift()), title: smartCase(parts.join(" - ")) };
    return { artist: "", title: smartCase(s) };
  }
  function jsonp(url) {
    return new Promise(function (resolve, reject) {
      var cb = "__pontal_cb_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
      var script = document.createElement("script");
      var t = setTimeout(function () { done(); reject(new Error("timeout")); }, 8000);
      // se a resposta chegar atrasada (depois do tempo limite), é ignorada sem erro
      function done() { window[cb] = function () {}; setTimeout(function () { delete window[cb]; }, 60000); script.remove(); clearTimeout(t); }
      window[cb] = function (data) { done(); resolve(data); };
      script.onerror = function () { done(); reject(new Error("erro")); };
      script.src = url + (url.indexOf("?") > -1 ? "&" : "?") + "callback=" + cb;
      document.head.appendChild(script);
    });
  }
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
  var CAPA_KEY = "pontal-capas";
  var capaCache = (function () { try { return JSON.parse(localStorage.getItem(CAPA_KEY) || "{}"); } catch (e) { return {}; } })();
  function normTxt(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/\(.*?\)|\[.*?\]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
  }
  function limpaFaixa(t) {
    return String(t || "")
      .replace(/\s*[\(\[][^)\]]*(remaster|version|vers[aã]o|edit|mono|stereo|ao vivo|live)[^)\]]*[\)\]]/ig, "")
      .replace(/\s+-\s+.*(remaster|version|vers[aã]o|edit|mono|stereo).*$/i, "").trim();
  }
  function confere(r, alvo) {
    var t = normTxt(limpaFaixa(r.trackName));
    var a = normTxt(String(r.artistName || "").split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\be\b)\s*/i)[0]);
    return t.length >= 3 && a.length >= 2 && alvo.indexOf(t) > -1 && alvo.indexOf(a) > -1;
  }
  function consultasCapa(sg) {
    var base = (sg.artist ? sg.artist + " " + sg.title : sg.title).replace(/\(.*?\)|\[.*?\]/g, " ").replace(/\s+/g, " ").trim();
    var w = base.split(" ");
    var q = [{ termo: base }];
    // nome grudado (sem traço): busca pelo começo (o artista) e pelo fim (a música)
    if (!sg.artist && w.length >= 3) {
      q.push({ termo: w.slice(0, 2).join(" "), porArtista: true });
      q.push({ termo: w.slice(-3).join(" ") });
    }
    return q;
  }
  // tira do fim do texto n letras/números (para separar o artista do nome grudado)
  function semFinal(s, n) {
    var k = s.length, c = 0;
    while (k > 0 && c < n) { k--; if (normTxt(s[k])) c++; }
    return s.slice(0, k).replace(/[\s\-–—]+$/, "").trim();
  }
  function buscarCapa(sg) {
    var alvo = normTxt(sg.artist + " " + sg.title);
    if (!alvo || alvo.length < 5) return Promise.resolve(null);
    if (Object.prototype.hasOwnProperty.call(capaCache, alvo)) return Promise.resolve(capaCache[alvo]);
    var qs = consultasCapa(sg), i = 0, falhou = false;
    function prox() {
      if (i >= qs.length) return null;
      var q = qs[i++];
      var url = "https://itunes.apple.com/search?media=music&entity=song&country=BR&limit=" + (q.porArtista ? 100 : 25) + "&term=" + encodeURIComponent(q.termo);
      return jsonp(url).then(function (d) { return (d && d.results) || []; }, function () { falhou = true; return []; })
        .then(function (res) {
          var img = function (r) { return r.artworkUrl100.replace(/\/\d+x\d+bb\./, "/600x600bb."); };
          var r = res.filter(function (x) { return x.artworkUrl100 && confere(x, alvo); })[0];
          if (r) {
            var vistos = {};
            var artista = String(r.artistName).split(/\s+&\s+/).filter(function (p) { var k = normTxt(p); if (vistos[k]) return false; vistos[k] = 1; return true; }).join(" & ");
            return { img: img(r), artist: artista, title: limpaFaixa(r.trackName) };
          }
          // nome grudado: a música encontrada pelo artista tem que bater com o FINAL do texto da rádio.
          // O artista mostrado é o que a rádio mandou (o cantor pode ter mudado de nome no iTunes).
          if (q.porArtista) {
            r = res.filter(function (x) {
              var t = normTxt(limpaFaixa(x.trackName));
              return x.artworkUrl100 && t.length >= 6 && alvo.length > t.length + 3 && alvo.slice(-t.length) === t;
            })[0];
            if (r) {
              var t = normTxt(limpaFaixa(r.trackName));
              return { img: img(r), artist: semFinal(sg.title, t.length), title: limpaFaixa(r.trackName) };
            }
          }
          return prox();
        });
    }
    return Promise.resolve(prox()).then(function (c) {
      if (c || !falhou) {
        capaCache[alvo] = c;
        var ks = Object.keys(capaCache); if (ks.length > 300) ks.slice(0, ks.length - 300).forEach(function (k) { delete capaCache[k]; });
        try { localStorage.setItem(CAPA_KEY, JSON.stringify(capaCache)); } catch (e) { /* cheio */ }
      }
      return c;
    });
  }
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
      a.addEventListener("click", function (e) {
        track("banner_clique", { id: b.id });
        if (a.getAttribute("href") === "#") { e.preventDefault(); toast(b.anunciante + " — " + b.texto); }
      });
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
    // pontos + rolagem automática
    var idx = 0;
    wrap.addEventListener("scroll", function () {
      idx = Math.round(wrap.scrollLeft / wrap.clientWidth);
      Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? "on" : ""; });
    }, { passive: true });
    var paused = false;
    wrap.addEventListener("pointerdown", function () { paused = true; });
    setInterval(function () {
      if (paused || !list.length || document.hidden) return;
      idx = (idx + 1) % list.length;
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
    var nome = perfil().nome ? " Meu nome é " + perfil().nome + (perfil().cidade ? ", de " + perfil().cidade : "") + "." : "";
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
  var pedido = whatsLink(C.mensagemWhatsapp);
  $("pedidoCard").href = pedido;
  $("pedidoCard").addEventListener("click", function () { track("pedido_musica"); });
  var LINKS = {
    pedido: pedido,
    whatsapp: whatsLink("Olá, Pontal FM!"),
    instagram: C.instagram,
    facebook: C.facebook,
    email: "mailto:" + C.email
  };
  $$("[data-link]").forEach(function (a) {
    a.href = LINKS[a.dataset.link] || "#";
    if (a.dataset.link === "pedido") a.addEventListener("click", function () { track("pedido_musica"); });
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
  (function fillForm() {
    var p = perfil();
    ["nome", "cidade", "bairro"].forEach(function (k) { if (p[k]) form.elements[k].value = p[k]; });
    if (p.nome) $("cadastroTitle").textContent = "Seu cadastro";
  })();
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var p = {
      nome: form.elements.nome.value.trim(),
      cidade: form.elements.cidade.value.trim(),
      bairro: form.elements.bairro.value.trim(),
      desde: perfil().desde || Date.now()
    };
    localStorage.setItem("pontal-perfil", JSON.stringify(p));
    track("cadastro", { cidade: p.cidade });
    $("cadastroTitle").textContent = "Seu cadastro";
    toast("Cadastro salvo! Obrigado, " + p.nome.split(" ")[0] + ".");
    renderPrograms();
    renderRaffle();
  });

  // notificações
  function notifLabel() {
    if (!("Notification" in window)) return "Não disponível neste aparelho";
    return Notification.permission === "granted" ? "Ativadas" :
      Notification.permission === "denied" ? "Bloqueadas nas configurações do aparelho" : "Avisos de promoções e programas";
  }
  $("notifTxt").textContent = notifLabel();
  $("notifBtn").addEventListener("click", function () {
    if (!("Notification" in window)) { toast("Seu aparelho não permite notificações por aqui."); return; }
    Notification.requestPermission().then(function () {
      $("notifTxt").textContent = notifLabel();
      if (Notification.permission === "granted") { toast("Notificações ativadas!"); track("notificacao_ativada"); }
    });
  });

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
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferredPrompt = e; $("installRow").hidden = false;
  });
  $("installRow").addEventListener("click", function () {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () { deferredPrompt = null; $("installRow").hidden = true; });
    } else if (isIOS) {
      toast("Toque em Compartilhar e depois em “Adicionar à Tela de Início”.");
    }
  });
  window.addEventListener("appinstalled", function () { $("installRow").hidden = true; track("app_instalado"); });
  if (isIOS && !standalone) {
    $("installRow").hidden = false;
    $("installTxt").textContent = "Compartilhar › Adicionar à Tela de Início";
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
  function paragraphs(box, text) {
    String(text || "").split(/\n{2,}/).forEach(function (p) { if (p.trim()) box.appendChild(el("p", null, p.trim())); });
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
  var AREAS = [["todas", "Todas"], ["regiao", "Região"], ["es", "Espírito Santo"], ["brasil", "Brasil"]];
  var AREA_NOME = { regiao: "Região", es: "ES", brasil: "Brasil" };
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
    if (n.area === "regiao") meta.appendChild(el("span", "tag-area", "Região"));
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
    var destaque = auto.filter(function (n) { return n.area === "regiao"; }).concat(auto.filter(function (n) { return n.area !== "regiao"; }));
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
    var actions = el("div", "art-actions");
    var sh = el("button", "btn btn-ghost"); sh.type = "button";
    sh.appendChild(icon("share")); sh.appendChild(document.createTextNode("Compartilhar"));
    sh.addEventListener("click", function () {
      var url = location.href;
      if (navigator.share) navigator.share({ title: n.titulo, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(n.titulo + " " + url).then(function () { toast("Link copiado!"); });
    });
    actions.appendChild(sh);
    box.appendChild(actions);
    track("noticia_lida", { id: n.id });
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

  function noteCard(r) {
    var n = el("article", "note");
    n.appendChild(el("p", null, r.texto));
    var f = el("footer");
    f.appendChild(el("strong", null, r.nome));
    f.appendChild(document.createTextNode((r.cidade ? " · " + r.cidade : "") + (r.data ? " · " + r.data : "")));
    var t = exTag(r); if (t) f.appendChild(t);
    n.appendChild(f);
    return n;
  }
  function renderWall() {
    var list = K.recados || [];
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
  $("recadoForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target;
    var msg = "RECADO PARA O MURAL\nNome: " + f.elements.nome.value.trim() + "\nCidade: " + f.elements.cidade.value.trim() + "\n\n" + f.elements.texto.value.trim();
    window.open(whatsLink(msg), "_blank", "noopener");
    track("recado_enviado");
    toast("Abrindo o WhatsApp da rádio…");
    f.elements.texto.value = "";
  });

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

  $("contatoForm").addEventListener("submit", function (e) {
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

  var PLANOS = [
    { icone: "image", titulo: "Banner no site e no app", texto: "Sua marca no carrossel da tela inicial, com link para seu WhatsApp ou site.", itens: ["Aparece para todos que abrem o app e o site", "Com a foto do seu produto ou da sua loja"] },
    { icone: "volume", titulo: "Spot em áudio", texto: "Seu comercial toca na rádio e antes do ao vivo no app.", itens: ["Gravação do spot com a voz da rádio", "Inserções ao longo da programação"] },
    { icone: "mic", titulo: "Patrocínio de programa", texto: "“Oferecimento” do seu programa favorito, citado pelo locutor.", itens: ["Nome no player e na programação", "Chamadas ao vivo"] },
    { icone: "tag", titulo: "Oferta exclusiva", texto: "Cupom de desconto só para quem ouve a Pontal.", itens: ["Vitrine na aba Ofertas", "Botão direto para seu WhatsApp"] }
  ];
  function renderPlans() {
    var box = $("plans"); box.innerHTML = "";
    PLANOS.forEach(function (p) {
      var c = el("article", "plan");
      var ic = el("div", "p-icon"); ic.appendChild(icon(p.icone));
      c.appendChild(ic);
      c.appendChild(el("h3", null, p.titulo));
      c.appendChild(el("p", null, p.texto));
      var ul = el("ul"); p.itens.forEach(function (i) { ul.appendChild(el("li", null, i)); });
      c.appendChild(ul);
      // cada tipo tem seu botão: a mensagem já chega dizendo o que a empresa quer
      var go = el("a", "btn btn-ghost plan-cta");
      go.href = whatsLink("Olá, Pontal FM! Quero anunciar minha empresa com: " + p.titulo + ". Pode me passar os valores?");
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
  track("abriu_app");
})();
