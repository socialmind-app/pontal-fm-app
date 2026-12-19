// =====================================================================
//  Pontal FM — página de entrada (site)
//  Player ao vivo, música tocando com capa, programação de hoje,
//  últimas notícias e botão de instalar o app.
//  Tudo vem do config.js; não precisa mexer aqui.
// =====================================================================
(function () {
  "use strict";
  var C = window.RADIO_CONFIG;
  var M = window.PontalMusica;
  var $ = function (id) { return document.getElementById(id); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var LOGO = "assets/icon-512.png";
  var DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

  function whats(texto) {
    return "https://wa.me/" + String(C.whatsapp || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(texto || "");
  }
  var toastT = null;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 4500);
  }

  // ---------- horário da rádio ----------
  function agora() {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: C.fuso, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(new Date());
    var get = function (t) { return (parts.find(function (p) { return p.type === t; }) || {}).value; };
    var h = parseInt(get("hour"), 10) % 24;
    return { dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), min: h * 60 + parseInt(get("minute"), 10) };
  }
  function toMin(s) { var p = s.split(":"); return +p[0] * 60 + +p[1]; }
  function rot(s) { var p = s.split(":"); var h = p[0] === "24" ? 0 : +p[0]; return p[1] === "00" ? h + "h" : h + "h" + p[1]; }

  var programa = null;
  function renderGrade() {
    var n = agora();
    var lista = C.programacao[DIAS[n.dia]] || C.programacao.todos || [];
    var ol = $("grade"); ol.innerHTML = "";
    programa = null;
    lista.forEach(function (p) {
      var ini = toMin(p.inicio), fim = toMin(p.fim);
      var li = document.createElement("li");
      var h = document.createElement("span"); h.className = "h";
      var nome = document.createElement("span"); nome.className = "p"; nome.textContent = p.programa;
      if (n.min >= ini && n.min < fim) {
        programa = p; li.className = "now";
        h.innerHTML = '<span class="dot"></span>';
        h.appendChild(document.createTextNode("NO AR · " + rot(p.inicio) + " às " + rot(p.fim)));
      } else {
        if (n.min >= fim) li.className = "past";
        h.textContent = rot(p.inicio) + " às " + rot(p.fim);
      }
      li.appendChild(h); li.appendChild(nome); ol.appendChild(li);
    });
    $("onAirName").textContent = programa ? programa.programa : C.nome;
    $("onAirTime").textContent = programa ? "· " + rot(programa.inicio) + " às " + rot(programa.fim) : "";
    if (!song) mostrar();
  }

  // ---------- player (com o spot do anunciante antes do ao vivo, igual ao app) ----------
  var audio = null, tocando = false, carregando = false, modo = "live";
  var pararAuto = function () {};   // desliga o "toca no primeiro toque" quando a rádio começa
  // volume da rádio, separado do volume do celular. No iPhone o Safari não deixa
  // mudar audio.volume, então lá o som passa por um "botão de ganho" (Web Audio).
  var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var volume = 1, somCtx = null, ganho = null;
  try { var vs = parseFloat(localStorage.getItem("pontal-volume")); if (!isNaN(vs)) volume = Math.min(1, Math.max(0, vs)); } catch (e) { /* sem memória */ }
  function aplicarVolume() {
    if (!audio) return;
    if (!IOS) { audio.volume = volume; return; }
    if (!ganho && volume >= 0.999) return;          // no máximo não precisa do ganho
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
  function mudarVolume(v) {
    volume = Math.min(1, Math.max(0, v));
    try { localStorage.setItem("pontal-volume", String(volume)); } catch (e) { /* sem memória */ }
    $$(".js-vol").forEach(function (r) { if (Math.abs(r.value - volume) > 0.001) r.value = volume; });
    aplicarVolume(); avisarTela();
  }
  $$(".js-vol").forEach(function (r) {
    r.value = volume;
    r.addEventListener("input", function () { mudarVolume(parseFloat(r.value)); });
  });
  function spotDaVez() {
    var ad = conteudo && conteudo.audioAnuncio;
    if (!ad || !ad.ativo || !ad.arquivo) return null;
    var ultimo = 0;
    try { ultimo = parseInt(localStorage.getItem("pontal-ultimo-spot") || "0", 10); } catch (e) { /* sem memória */ }
    return Date.now() - ultimo > (ad.intervaloMinutos || 30) * 60000 ? ad : null;
  }
  function aoVivo() {
    modo = "live"; carregando = true; setBotoes();
    audio.src = C.stream;
    audio.play().catch(function () { carregando = false; setBotoes(); });
  }
  function setBotoes() {
    avisarTela();
    if (window.PontalVisita) window.PontalVisita.tocando(tocando || carregando);
    $$(".js-play").forEach(function (b) {
      b.querySelector("use").setAttribute("href", tocando || carregando ? "#i-pause" : "#i-play");
      var txt = b.querySelector("span");
      if (txt) txt.textContent = carregando ? "Conectando..." : tocando ? "Pausar" : "Ouvir agora";
      b.setAttribute("aria-label", tocando ? "Pausar" : "Ouvir ao vivo");
    });
    document.body.classList.toggle("playing", tocando);
    $("dockSub").textContent = modo === "ad" && (tocando || carregando) ? "Anúncio · o ao vivo começa já" :
      carregando ? "Conectando..." : tocando ? "Tocando ao vivo" : "Toque para ouvir";
  }
  function play() {
    if (!audio) {
      audio = new Audio();
      audio.preload = "none";
      if (IOS) {
        audio.crossOrigin = "anonymous";   // precisa disso para o volume funcionar no iPhone
        try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* ok */ }
      }
      aplicarVolume();
      audio.addEventListener("playing", function () { tocando = true; carregando = false; setBotoes(); pararAuto(); });
      audio.addEventListener("waiting", function () { carregando = true; setBotoes(); });
      audio.addEventListener("pause", function () { tocando = false; carregando = false; setBotoes(); });
      audio.addEventListener("ended", function () { if (modo === "ad") aoVivo(); });
      audio.addEventListener("error", function () {
        if (modo === "ad" && audio.getAttribute("src")) { aoVivo(); return; }   // spot falhou: vai direto ao vivo
        if (!carregando && !tocando) return;
        tocando = false; carregando = false; setBotoes();
        toast("Não foi possível conectar agora. Tente de novo em instantes.");
      });
    }
    var ad = spotDaVez();
    if (ad) {
      modo = "ad";
      try { localStorage.setItem("pontal-ultimo-spot", String(Date.now())); } catch (e) { /* sem memória */ }
      audio.src = ad.arquivo;
    } else {
      modo = "live";
      audio.src = C.stream;   // ao tirar o src na pausa, o play seguinte volta para o ao vivo
    }
    carregando = true; setBotoes();
    if (window.PontalVisita) window.PontalVisita.play("/");
    if (somCtx && somCtx.state !== "running") somCtx.resume();
    audio.play().catch(function () { carregando = false; setBotoes(); });
    pollMeta();
  }
  function pause() {
    if (!audio) return;
    modo = "live";
    audio.pause(); audio.removeAttribute("src"); audio.load();
    tocando = false; carregando = false; setBotoes();
  }
  var pausouSozinho = false;   // a pessoa apertou pausar: nunca mais toca sozinho nesta visita
  $$(".js-play").forEach(function (b) {
    b.addEventListener("click", function () {
      if (tocando || carregando) { pausouSozinho = true; pause(); } else play();
    });
  });

  // ---------- tocar sozinho ao abrir o link ----------
  // O navegador pode bloquear som automático (sobretudo no celular). Então:
  // tenta tocar na hora; se bloquear, começa no primeiro toque em qualquer lugar.
  // Rolar a página não vale como permissão no celular, então continua tentando
  // a cada toque até a rádio começar de verdade (ou a pessoa apertar pausar).
  (function () {
    var eventos = ["click", "touchend", "keydown"];
    function desligarAuto() {
      eventos.forEach(function (ev) { document.removeEventListener(ev, aoTocarNaTela, true); });
    }
    function aoTocarNaTela(e) {
      if (tocando || pausouSozinho) { desligarAuto(); return; }
      var alvo = e && e.target && e.target.closest ? e.target : null;
      if (alvo && alvo.closest(".js-play, .js-vol")) return;   // esses já cuidam do som
      if (!carregando) play();
    }
    eventos.forEach(function (ev) { document.addEventListener(ev, aoTocarNaTela, true); });
    pararAuto = desligarAuto;
    setTimeout(function () { if (!tocando && !carregando && !pausouSozinho) play(); }, 300);
  })();

  // ---------- telas do app abertas POR CIMA do site ----------
  // Trocar de página desliga o som. Então cada card abre a tela do app numa
  // camada por cima, e a rádio continua tocando aqui embaixo.
  var camada = null, quadro = null;
  function avisarTela() {
    if (quadro && quadro.contentWindow) {
      quadro.contentWindow.postMessage({ pontal: "estado", tocando: tocando, carregando: carregando, volume: volume }, location.origin);
    }
  }
  function abrirTela(hash) {
    if (!camada) {
      camada = document.createElement("div"); camada.className = "tela-app";
      quadro = document.createElement("iframe"); quadro.title = C.nome;
      quadro.src = "ouvinte.html?card=1&embed=1" + hash;
      camada.appendChild(quadro); document.body.appendChild(camada);
    } else {
      try { quadro.contentWindow.location.replace("ouvinte.html?card=1&embed=1" + hash); }
      catch (e) { quadro.src = "ouvinte.html?card=1&embed=1" + hash; }
    }
    camada.hidden = false;
    document.documentElement.classList.add("com-tela");
    try { history.pushState({ telaApp: true }, ""); } catch (e) { /* sem histórico */ }
    setTimeout(avisarTela, 300);
  }
  function fecharTela() {
    if (!camada || camada.hidden) return;
    camada.hidden = true;
    document.documentElement.classList.remove("com-tela");
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="ouvinte.html?card=1#"]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    abrirTela(a.getAttribute("href").slice(a.getAttribute("href").indexOf("#")));
  });
  // voltar do celular (gesto ou botão) fecha a tela em vez de sair do site
  window.addEventListener("popstate", function () { fecharTela(); });
  window.addEventListener("message", function (e) {
    if (e.origin !== location.origin || !e.data || !e.data.pontal) return;
    var t = e.data.pontal;
    if (t === "fechar") fecharTela();
    else if (t === "tocar") { if (!tocando && !carregando) play(); }
    else if (t === "parar") pause();
    else if (t === "pronto") avisarTela();
    else if (t === "volume" && typeof e.data.v === "number") mudarVolume(e.data.v);
  });

  // ---------- tocando agora + capa ----------
  var song = null, capa = null, metaT = null, falhas = 0;
  function mostrar() {
    var titulo, artista, img = LOGO;
    if (song && capa) { titulo = capa.title; artista = capa.artist; img = capa.img; }
    else if (song) { titulo = song.title; artista = song.artist || C.nome; }
    else { titulo = programa ? programa.programa : C.nome; artista = C.slogan; }
    $("npTitle").textContent = titulo;
    $("npArtist").textContent = artista;
    $("npProg").textContent = (programa ? programa.programa : C.nome) + " · ao vivo";
    $("dockTitle").textContent = song ? titulo + (song.artist || capa ? " · " + artista : "") : "Pontal FM ao vivo";
    var im = $("npArt");
    if (im.getAttribute("src") !== img) {
      im.onerror = function () { im.onerror = null; im.src = LOGO; };
      im.src = img;
    }
    if ("mediaSession" in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: titulo, artist: artista, album: C.nome,
        artwork: [{ src: img, sizes: img === LOGO ? "512x512" : "600x600", type: img === LOGO ? "image/png" : "image/jpeg" }]
      });
    }
  }
  function pollMeta() {
    clearTimeout(metaT);
    if (!C.metadados || falhas >= 5) return;
    M.jsonp(C.metadados).then(function (d) {
      falhas = 0;
      var novo = M.parseSong(d && d.songtitle);
      if (JSON.stringify(novo) !== JSON.stringify(song)) {
        song = novo; capa = null; mostrar();
        if (song) {
          var pedido = song;
          M.buscarCapa(song).then(function (c) { if (song === pedido && c) { capa = c; mostrar(); } });
        }
      }
    }).catch(function () { falhas++; }).then(function () {
      metaT = setTimeout(pollMeta, tocando ? 12000 : 30000);
    });
  }

  // ---------- banners (os mesmos do app: o que o painel salvou) ----------
  var conteudo = window.PontalOnline.inicial();
  var wrap = $("carousel"), dots = $("carouselDots");
  var qtd = 0, idx = 0, parado = false;
  function porTela() { var b = wrap.firstElementChild; return b ? Math.max(1, Math.round(wrap.clientWidth / b.offsetWidth)) : 1; }
  function paginas() { return Math.max(1, qtd - porTela() + 1); }
  function atualizaDots() {
    var n = paginas();
    dots.hidden = n < 2;
    Array.prototype.forEach.call(dots.children, function (d, i) { d.style.display = i < n ? "" : "none"; });
  }
  function banners() {
    var lista = (conteudo.banners || []).filter(function (b) { return b.ativo; });
    wrap.innerHTML = ""; dots.innerHTML = ""; wrap.scrollLeft = 0; idx = 0;
    qtd = lista.length;
    $("banners").hidden = !qtd;
    lista.forEach(function (b, i) {
      var a = document.createElement("a");
      a.className = "banner" + (b.imagem ? " has-img" : "");
      var cores = b.cores || ["#ff7a1a", "#0b60de"];
      a.style.background = "linear-gradient(135deg," + cores[0] + "," + cores[1] + ")";
      if (b.imagem) {
        var im = document.createElement("img");
        im.className = "banner-img"; im.alt = ""; im.loading = "lazy"; im.decoding = "async";
        im.onerror = function () { im.remove(); a.classList.remove("has-img"); };
        im.src = b.imagem; a.appendChild(im);
      }
      if (b.link === "anuncie") a.href = "#anuncie";
      else if (b.link) { a.href = b.link; a.target = "_blank"; a.rel = "noopener"; }
      else a.href = "ouvinte.html";
      if (b.link !== "anuncie" && window.PontalVisita) window.PontalVisita.banner(a, b.id);
      if (b.arte) {                      // só a arte do patrocinador, sem texto por cima
        a.className = "banner so-arte"; a.style.background = "#0b1224";
        a.setAttribute("aria-label", b.anunciante || "Patrocinador");
        ["arte-fundo", "arte"].forEach(function (cls) {
          var im = document.createElement("img");
          im.className = cls; im.alt = cls === "arte" ? (b.anunciante || "") : ""; im.loading = "lazy"; im.decoding = "async";
          im.src = b.arte; a.appendChild(im);
        });
        wrap.appendChild(a);
        var d0 = document.createElement("span"); if (i === 0) d0.className = "on"; dots.appendChild(d0);
        return;
      }
      var top = document.createElement("div");
      var sp = document.createElement("span"); sp.className = "sp";
      sp.textContent = b.link === "anuncie" ? "Pontal FM" : "Patrocinado · " + (b.anunciante || "");
      var h = document.createElement("h3"); h.textContent = b.titulo || "";
      top.appendChild(sp); top.appendChild(h);
      if (b.texto) { var p = document.createElement("p"); p.textContent = b.texto; top.appendChild(p); }
      a.appendChild(top);
      if (b.botao) { var cta = document.createElement("span"); cta.className = "banner-cta"; cta.textContent = b.botao; a.appendChild(cta); }
      wrap.appendChild(a);
      var d = document.createElement("span"); if (i === 0) d.className = "on"; dots.appendChild(d);
    });
    wrap.classList.toggle("solo", qtd === 1);
    atualizaDots();
  }
  // pontinhos e troca automática a cada 5 segundos (ligados uma vez só)
  wrap.addEventListener("scroll", function () {
    var b = wrap.firstElementChild; if (!b) return;
    idx = Math.round(wrap.scrollLeft / (b.offsetWidth + 16));
    Array.prototype.forEach.call(dots.children, function (d, i) { d.className = i === idx ? "on" : ""; });
  }, { passive: true });
  // no computador para enquanto o mouse está em cima; no celular, para só enquanto o dedo mexe e volta a passar depois de 6 s
  var voltar = null;
  function pausar(ms) { parado = true; clearTimeout(voltar); if (ms) voltar = setTimeout(function () { parado = false; }, ms); }
  wrap.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") pausar(0); });
  wrap.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { clearTimeout(voltar); parado = false; } });
  wrap.addEventListener("touchstart", function () { pausar(0); }, { passive: true });
  wrap.addEventListener("touchend", function () { pausar(6000); }, { passive: true });
  wrap.addEventListener("touchcancel", function () { pausar(6000); }, { passive: true });
  window.addEventListener("resize", atualizaDots);
  setInterval(function () {
    var n = paginas();
    if (parado || n < 2 || document.hidden) return;
    idx = (idx + 1) % n;
    var b = wrap.firstElementChild;
    wrap.scrollTo({ left: idx * (b.offsetWidth + 16), behavior: "smooth" });
  }, 5000);

  // ---------- notícias (mesmo arquivo que o robô atualiza para o app) ----------
  function haQuanto(iso) {
    var min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (!(min >= 0)) return "";
    if (min < 60) return "há " + Math.max(1, min) + " min";
    var h = Math.round(min / 60); if (h < 24) return "há " + h + " h";
    var d = Math.round(h / 24); return d === 1 ? "ontem" : "há " + d + " dias";
  }
  // as reportagens da Pontal vêm do servidor (o que o painel salvou), então aparecem na hora em que são publicadas.
  // A página bonita n/<id>.html é feita pelo robô depois; enquanto ela não existe, o link abre a matéria no app.
  var jornais = null, listaPaginas = null;
  function reportagens() {
    var comPagina = {};
    ((listaPaginas && listaPaginas.noticias) || []).forEach(function (n) { comPagina[n.id] = n; });
    var doServidor = ((conteudo && conteudo.noticias) || []).filter(function (n) {
      return n && n.id && n.titulo && !n.exemplo;
    });
    var base = doServidor.length ? doServidor : ((listaPaginas && listaPaginas.noticias) || []);
    return base.map(function (n) {
      var pg = comPagina[n.id];
      return {
        titulo: n.titulo, imagem: n.imagem || (pg && pg.foto) || "", nossa: true,
        link: pg ? "n/" + n.id + ".html" : "ouvinte.html#/noticia/" + encodeURIComponent(n.id),
        quando: [n.categoria, n.data].filter(Boolean).join(" · ")
      };
    });
  }
  function noticias() {
    var pega = function (u) { return fetch(u, { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    Promise.all([pega("dados/noticias.json"), pega("n/lista.json")]).then(function (rs) {
      jornais = rs[0] || {}; listaPaginas = rs[1];
      desenharNoticias();
    });
  }
  function desenharNoticias() {
    if (!jornais) return;
    (function () {
      var j = jornais;
      var lista = (j && j.noticias) || [];
      var nossas = reportagens();
      if (!lista.length && !nossas.length) return;
      // destaque da página inicial: Linhares primeiro, sem as policiais
      var reg = lista.filter(function (n) { return n.area === "regiao" && !n.policial; });
      var resto = lista.filter(function (n) { return n.area !== "regiao" && !n.policial; });
      var top = nossas.slice(0, 2);
      var dos = reg.concat(resto).filter(function (n) { return n.imagem; });
      if (dos.length < 3) dos = reg.concat(resto);
      top = top.concat(dos).slice(0, 3);
      var box = $("news"); box.innerHTML = "";
      top.forEach(function (n) {
        var a = document.createElement("a");
        a.className = "nc"; a.href = n.link;
        if (!n.nossa) { a.target = "_blank"; a.rel = "noopener"; }
        var im = document.createElement("div"); im.className = "nc-img";
        if (n.imagem) im.style.backgroundImage = "url(\"" + String(n.imagem).replace(/"/g, "%22") + "\")";
        var body = document.createElement("div"); body.className = "nc-body";
        var meta = document.createElement("div"); meta.className = "nc-meta";
        if (n.nossa || n.area === "regiao") { var tg = document.createElement("span"); tg.className = "nc-tag"; tg.textContent = n.nossa ? "Pontal" : "Linhares"; meta.appendChild(tg); }
        meta.appendChild(document.createTextNode(n.nossa ? n.quando : haQuanto(n.data)));
        var h = document.createElement("h3"); h.textContent = n.titulo;
        var src = document.createElement("span"); src.className = "src"; src.textContent = n.nossa ? "Ler a reportagem ›" : "Ler no " + n.fonte + " ›";
        body.appendChild(meta); body.appendChild(h); body.appendChild(src);
        a.appendChild(im); a.appendChild(body); box.appendChild(a);
      });
      $("newsNote").textContent = (j.fontes || []).length ? "Reportagens da Pontal e notícias de " + j.fontes.join(", ") + ". Atualizadas automaticamente." : "Reportagens da Pontal FM.";
      $("noticias").hidden = false;
    })();
  }

  // ---------- instalar ----------
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var android = /android/i.test(navigator.userAgent);
  if (ios) $("stepsAndroid").hidden = true;
  if (android) $("stepsIos").hidden = true;
  // quem já abriu pelo ícone instalado não precisa ver o "Como instalar"
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
    $("instalar").hidden = true;
    $("app").hidden = true;
    if ($("tileInstalar")) $("tileInstalar").hidden = true;
  }
  // card "Instalar no celular": rola até o passo a passo (e corrige se a página
  // mudar de altura no caminho, por causa das imagens que carregam depois)
  if ($("tileInstalar")) $("tileInstalar").addEventListener("click", function (e) {
    e.preventDefault();
    var alvo = $("app");
    alvo.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(function () { alvo.scrollIntoView({ behavior: "smooth", block: "start" }); }, 700);
  });
  var pedidoInstalar = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); pedidoInstalar = e;
    $("btnInstall").hidden = false;
    $("stepsAndroid").hidden = true; $("stepsIos").hidden = true;
  });
  $("btnInstall").addEventListener("click", function () {
    if (!pedidoInstalar) return;
    pedidoInstalar.prompt();
    pedidoInstalar.userChoice.then(function (r) {
      pedidoInstalar = null; $("btnInstall").hidden = true;
      if (r && r.outcome === "accepted") toast("Pronto! A Pontal FM está no seu celular.");
      else { $("stepsAndroid").hidden = ios; $("stepsIos").hidden = android; }
    });
  });
  window.addEventListener("appinstalled", function () { $("btnInstall").hidden = true; });
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }

  // ---------- contatos ----------
  $("frase").textContent = C.frase;
  $("adWhats").href = whats("Olá, Pontal FM! Quero anunciar minha empresa na rádio. Pode me passar os valores?");
  $("ftWhats").href = whats("Olá, Pontal FM!");
  $("ftInsta").href = C.instagram; $("ftFace").href = C.facebook;
  $("ftMail").href = "mailto:" + C.email; $("ftMailTxt").textContent = C.email;
  $("ano").textContent = new Date().getFullYear();
  if (!C.whatsapp) { $("adWhats").hidden = true; $("ftWhats").hidden = true; }

  // ---------- Tudo da Pontal: mostra o sorteio quando tem ----------
  function tiles() {
    var s = conteudo.sorteio;
    $("tileSorteio").textContent = s && s.ativo && s.titulo ? "Sorteio: " + s.titulo : "Cupons do comércio e prêmios";
  }

  // ---------- início ----------
  renderGrade();
  setInterval(renderGrade, 60000);
  setBotoes();
  banners();
  tiles();
  window.PontalOnline.acompanhar(function (novo) { conteudo = novo; banners(); tiles(); desenharNoticias(); });
  pollMeta();
  noticias();
})();
