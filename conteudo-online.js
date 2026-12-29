// =====================================================================
//  Pontal FM — conteúdo vindo do servidor (o que o painel salvou)
//  Usado pelo app (ouvinte.html) e pela página de entrada (index.html).
//
//  1. Abre na hora com a última versão guardada neste aparelho
//     (ou com o conteudo.js, na primeira vez).
//  2. Busca a versão mais nova no servidor e, se mudou, atualiza a tela.
//  Assim ninguém espera, mesmo se o servidor estiver "acordando".
// =====================================================================
(function () {
  "use strict";
  var C = window.RADIO_CONFIG || {};
  var API = String(C.api || "").replace(/\/+$/, "");
  var CHAVE = "pontal-conteudo-online";

  function base() { return window.RADIO_CONTEUDO || {}; }
  // a programação editada no painel vale no lugar da que está no config.js
  function aplicar(c) {
    var p = c && c.programacao;
    if (p && Array.isArray(p.todos) && p.todos.length) C.programacao = p;
    return c;
  }
  function guardado() {
    try {
      var x = JSON.parse(localStorage.getItem(CHAVE) || "null");
      return x && x.conteudo && Array.isArray(x.conteudo.banners) ? x : null;
    } catch (e) { return null; }
  }
  function inicial() { return aplicar(inicial0()); }
  function inicial0() {
    if (API) {
      var g = guardado();
      return g ? Object.assign({}, base(), g.conteudo) : base();
    }
    // sem servidor: vale a prévia que o painel deixou neste aparelho
    try {
      var s = JSON.parse(localStorage.getItem("pontal-conteudo") || "null");
      if (s && s.banners) return Object.assign({}, base(), s);
    } catch (e) { /* ignora */ }
    return base();
  }
  var buscando = false;
  function buscar(quandoMudar) {
    if (!API || !window.fetch || buscando) return;
    buscando = true;
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 90000);
    fetch(API + "/api/conteudo", { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.conteudo || !Array.isArray(j.conteudo.banners)) return;
        var antes = guardado();
        if (antes && JSON.stringify(antes.conteudo) === JSON.stringify(j.conteudo)) return;
        try { localStorage.setItem(CHAVE, JSON.stringify({ conteudo: j.conteudo, atualizado: j.atualizado })); } catch (e) { /* cheio */ }
        quandoMudar(aplicar(Object.assign({}, base(), j.conteudo)));
      })
      .catch(function () { /* sem internet ou servidor acordando: fica a versão guardada */ })
      .then(function () { clearTimeout(t); buscando = false; });
  }
  // busca ao abrir, quando a pessoa volta para o app e a cada 5 minutos
  function acompanhar(quandoMudar) {
    buscar(quandoMudar);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) buscar(quandoMudar); });
    setInterval(function () { if (!document.hidden && !(window.PontalDescanso && window.PontalDescanso())) buscar(quandoMudar); }, 5 * 60000);
  }
  window.PontalOnline = { api: API, inicial: inicial, acompanhar: acompanhar };
})();
