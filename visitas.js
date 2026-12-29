// =====================================================================
//  Contador de visitas do site e do app (vai para o painel da rádio).
//  Não guarda nome nem e-mail: só um código aleatório criado no próprio
//  celular, para saber quantas pessoas diferentes entraram.
//    ver  = abriu o site ou uma tela      play = deu play na rádio
//    ping = continua com o site aberto (para o "online agora")
// =====================================================================
(function () {
  "use strict";
  // de madrugada (meia-noite às 6h de Brasília) o servidor descansa, para economizar as horas
  // grátis do Render: os avisos repetidos param. Abrir o site e dar play continuam contando.
  window.PontalDescanso = function () { return (new Date().getUTCHours() + 21) % 24 < 6; };
  var C = window.RADIO_CONFIG || {};
  var API = String(C.api || "").replace(/\/+$/, "");
  var embed = /[?&]embed=1/.test(location.search) && window.parent !== window;
  var tocando = false;
  var nada = function () {};
  window.PontalVisita = { ver: nada, play: nada, banner: nada, tocando: function (s) { tocando = !!s; } };
  if (!API || !window.fetch || location.protocol === "file:") return;

  var id = "";
  try {
    id = localStorage.getItem("pontal-visitante") || "";
    if (!/^[a-z0-9]{8,40}$/i.test(id)) {
      id = (Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 24);
      localStorage.setItem("pontal-visitante", id);
    }
  } catch (e) { id = (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 20); }

  function enviar(evento, pagina) {
    try {
      fetch(API + "/api/visita", {
        method: "POST", mode: "cors", keepalive: true,
        headers: { "Content-Type": "text/plain" },   // texto puro: sem pedido extra do navegador
        body: JSON.stringify({ v: id, e: evento, p: pagina || "/" })
      }).catch(nada);
    } catch (e) { /* sem internet: tudo bem */ }
  }

  // banner de anunciante: conta 1 vez quando pelo menos metade dele aparece na tela
  // (cada banner conta no máximo 1 vez cada vez que a página abre) e conta cada toque
  var jaVistos = {};
  var obs = window.IntersectionObserver ? new IntersectionObserver(function (itens) {
    itens.forEach(function (it) {
      var bid = it.target.getAttribute("data-banner");
      if (!it.isIntersecting || !bid || jaVistos[bid] || document.hidden) return;
      jaVistos[bid] = 1; obs.unobserve(it.target); enviar("anuncio", "/b/" + bid);
    });
  }, { threshold: 0.5 }) : null;
  function banner(el, bid) {
    bid = String(bid || "").replace(/[^\w-]/g, "").slice(0, 40);
    if (!el || !bid || embed) return;
    el.setAttribute("data-banner", bid);
    if (obs) obs.observe(el); else if (!jaVistos[bid]) { jaVistos[bid] = 1; enviar("anuncio", "/b/" + bid); }
    el.addEventListener("click", function () { enviar("clique", "/b/" + bid); });
  }

  window.PontalVisita = {
    banner: banner,
    ver: function (p) { enviar("ver", p); },
    play: function (p) { enviar("play", p || "/"); },
    tocando: function (s) { tocando = !!s; }
  };

  // telas abertas por cima do site e o app: conta cada tela vista
  var app = /ouvinte\.html$/.test(location.pathname);
  function telaAtual() { return (location.hash.replace(/^#\/?/, "") || "inicio").split(/[/?]/)[0].replace(/[^\w-]/g, "").slice(0, 30); }
  if (app) {
    var prefixo = embed ? "/tela/" : "/app/";
    enviar("ver", prefixo + telaAtual());
    window.addEventListener("hashchange", function () { enviar("ver", prefixo + telaAtual()); });
  } else if (!embed) {
    enviar("ver", "/");
  }

  // "online agora": avisa a cada 2 minutos enquanto o site está aberto na tela ou tocando
  if (!embed) {
    setInterval(function () { if ((!document.hidden || tocando) && !window.PontalDescanso()) enviar("ping"); }, 120000);
  }
})();
