// =====================================================================
//  Painel da Pontal FM — login e salvamento direto no servidor
//
//  Com o servidor configurado (config.js → api), o painel só abre depois
//  de entrar com e-mail e senha. Tudo o que for mudado no painel é
//  enviado sozinho para o servidor, e o site e o app mostram na hora.
//  Sem servidor configurado, o painel funciona como antes (só neste aparelho).
// =====================================================================
(function () {
  "use strict";
  var C = window.RADIO_CONFIG || {};
  var API = String(C.api || "").replace(/\/+$/, "");
  var CRACHA = "pontal-painel-cracha";
  var PENDENTE = "pontal-painel-pendente";
  // dado guardado no aparelho → nome no servidor
  var MAPA = {
    "pontal-conteudo": "conteudo",
    "pontal-painel-anunciantes": "anunciantes",
    "pontal-painel-notificacoes": "notificacoes",
    "pontal-painel-ganhadores": "ganhadores",
    "pontal-painel-participantes": "participantes",
    "pontal-painel-campanhas": "campanhas"
  };

  function carregarPainel() {
    var s = document.createElement("script");
    s.src = "painel.js?v=47";
    document.body.appendChild(s);
  }
  window.PontalNuvem = { ligada: !!API };
  if (!API) { carregarPainel(); return; }

  var ls = window.localStorage;
  var setOrig = Storage.prototype.setItem;
  var remOrig = Storage.prototype.removeItem;
  function guardar(k, v) { try { setOrig.call(ls, k, v); } catch (e) { /* cheio */ } }
  function el(tag, attrs, filhos) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "onclick") n.addEventListener("click", attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (filhos || []).forEach(function (f) { if (f) n.appendChild(typeof f === "string" ? document.createTextNode(f) : f); });
    return n;
  }

  // ---------- conversa com o servidor ----------
  function cracha() { return ls.getItem(CRACHA) || ""; }
  function pedir(metodo, caminho, corpo) {
    var h = { "Content-Type": "application/json" };
    if (cracha()) h.Authorization = "Bearer " + cracha();
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, 100000);
    return fetch(API + caminho, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        clearTimeout(t);
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.erro || "Erro " + r.status); e.status = r.status; throw e; }
          return j;
        });
      }, function (e) { clearTimeout(t); var x = new Error("Sem conexão com o servidor."); x.rede = true; throw x; });
  }

  // ---------- selo "salvo no site" ----------
  var selo = el("div", { class: "nuvem-selo", role: "status" });
  var seloTxt = el("span");
  var sair = el("button", { class: "nuvem-sair", type: "button", text: "Sair", onclick: function () {
    if (Object.keys(pendentes()).length && !confirm("Ainda tem coisa sendo salva. Sair mesmo assim?")) return;
    remOrig.call(ls, CRACHA); location.reload();
  } });
  selo.appendChild(el("span", { class: "nuvem-ponto" })); selo.appendChild(seloTxt); selo.appendChild(sair);
  function status(tipo, txt) { selo.className = "nuvem-selo " + tipo; seloTxt.textContent = txt; }

  // ---------- fila do que falta mandar ----------
  function pendentes() { try { return JSON.parse(ls.getItem(PENDENTE) || "{}"); } catch (e) { return {}; } }
  function marcar(k) { var p = pendentes(); p[k] = 1; guardar(PENDENTE, JSON.stringify(p)); agendar(); }
  function desmarcar(k) { var p = pendentes(); delete p[k]; guardar(PENDENTE, JSON.stringify(p)); }

  var timer = null, enviando = false;
  function agendar(ms) { clearTimeout(timer); status("salvando", "Salvando…"); timer = setTimeout(enviar, ms == null ? 700 : ms); }
  function tentarDepois(ms) { clearTimeout(timer); timer = setTimeout(enviar, ms); }   // mantém o aviso de erro na tela
  function enviar() {
    if (enviando) { tentarDepois(800); return; }
    var chaves = Object.keys(pendentes());
    if (!chaves.length) { status("ok", "Tudo salvo no site e no app"); return; }
    enviando = true;
    status("salvando", "Salvando no site…");
    var k = chaves[0], valor = ls.getItem(k), nome = MAPA[k], p;
    if (nome === "conteudo") {
      var c = null; try { c = JSON.parse(valor || "null"); } catch (e) { /* */ }
      if (!c) { desmarcar(k); enviando = false; enviar(); return; }
      p = pedir("PUT", "/api/conteudo", { conteudo: c, lido: ls.getItem("pontal-conteudo-lido") || "" }).then(function (j) {
        // as fotos viraram links: guarda a versão leve (se ninguém mexeu enquanto enviava)
        if (ls.getItem(k) === valor) { guardar(k, JSON.stringify(j.conteudo)); desmarcar(k); }
      });
    } else {
      p = pedir("PUT", "/api/painel/" + nome, { dados: { bruto: valor } }).then(function () {
        if (ls.getItem(k) === valor) desmarcar(k);
      });
    }
    p.then(function () { enviando = false; enviar(); }, function (e) {
      enviando = false;
      if (e.status === 401) { mostrarLogin("Sua sessão acabou. Entre de novo — o que você mudou não se perdeu."); return; }
      if (e.rede) { status("erro", "Sem internet: ainda não salvou. Vou tentar de novo sozinho"); tentarDepois(15000); return; }
      status("erro", "Não salvou: " + e.message); tentarDepois(30000);
    });
  }

  // a partir daqui, tudo o que o painel guardar no aparelho vai também para o servidor
  function ligarEspiao() {
    Storage.prototype.setItem = function (k, v) {
      setOrig.call(this, k, v);
      if (this === ls && MAPA[k]) marcar(k);
    };
    Storage.prototype.removeItem = function (k) {
      remOrig.call(this, k);
      if (this === ls && MAPA[k]) {
        if (k === "pontal-painel-participantes") { setOrig.call(ls, k, ""); marcar(k); }
        else desmarcar(k);
      }
    };
  }

  // ---------- trazer do servidor o que está salvo ----------
  function baixarTudo() {
    status("salvando", "Carregando do servidor…");
    var p = pendentes();
    return Promise.all([pedir("GET", "/api/conteudo"), pedir("GET", "/api/painel")]).then(function (r) {
      var conteudo = r[0].conteudo, dados = r[1].dados || {};
      if (!p["pontal-conteudo"]) {
        if (conteudo) { guardar("pontal-conteudo", JSON.stringify(conteudo)); guardar("pontal-conteudo-lido", String(r[0].atualizado || "")); }
        else if (ls.getItem("pontal-conteudo")) p["pontal-conteudo"] = 1;   // servidor vazio: sobe o que tem aqui
      }
      Object.keys(MAPA).forEach(function (k) {
        var nome = MAPA[k];
        if (nome === "conteudo" || p[k]) return;
        var d = dados[nome];
        if (d && typeof d.bruto === "string") guardar(k, d.bruto);
        else if (!d && ls.getItem(k)) p[k] = 1;                              // primeira vez: sobe o que tem aqui
      });
      guardar(PENDENTE, JSON.stringify(p));
    });
  }

  // ---------- tela de entrar ----------
  var tela = null;
  function campo(rotulo, nome, tipo, extra) {
    var inp = el("input", Object.assign({ name: nome, type: tipo || "text", required: "required" }, extra || {}));
    return el("label", null, [rotulo, inp]);
  }
  function mostrarLogin(aviso) {
    if (tela) tela.remove();
    document.body.classList.add("nuvem-fechado");
    var msg = el("p", { class: "nuvem-msg", role: "alert" });
    if (aviso) msg.textContent = aviso;
    var emailSalvo = ls.getItem("pontal-painel-email") || "";

    var fEntrar = el("form", { class: "form" }, [
      campo("E-mail", "email", "email", { autocomplete: "username", value: emailSalvo }),
      campo("Senha", "senha", "password", { autocomplete: "current-password" }),
      el("button", { class: "btn btn-primary", type: "submit", text: "Entrar" })
    ]);
    var fPrimeiro = el("form", { class: "form", hidden: "hidden" }, [
      el("p", { class: "nuvem-dica", text: "Use o código de acesso que você recebeu. Ele serve para criar a senha na primeira vez ou para trocar uma senha esquecida." }),
      campo("Seu nome", "nome", "text", { autocomplete: "name" }),
      campo("E-mail", "email", "email", { autocomplete: "username", value: emailSalvo }),
      campo("Código de acesso", "codigo", "text", { autocomplete: "off", autocapitalize: "off", spellcheck: "false" }),
      campo("Crie uma senha (mínimo 8)", "senha", "password", { autocomplete: "new-password", minlength: "8" }),
      campo("Repita a senha", "senha2", "password", { autocomplete: "new-password", minlength: "8" }),
      el("button", { class: "btn btn-primary", type: "submit", text: "Criar senha e entrar" })
    ]);
    fPrimeiro.querySelector("[name=nome]").removeAttribute("required");
    var trocar = el("button", { class: "nuvem-link", type: "button", text: "Primeiro acesso ou esqueci a senha", onclick: function () {
      var abrir = fPrimeiro.hidden;
      fPrimeiro.hidden = !abrir; fEntrar.hidden = abrir;
      trocar.textContent = abrir ? "Já tenho senha: entrar" : "Primeiro acesso ou esqueci a senha";
      msg.textContent = "";
    } });

    function ocupado(f, sim, txt) {
      var b = f.querySelector("button[type=submit]");
      b.disabled = sim; if (txt) b.textContent = txt;
    }
    function aposEntrar(j) {
      guardar(CRACHA, j.cracha);
      guardar("pontal-painel-email", j.email);
      msg.textContent = "";
      abrirPainel();
    }
    function erro(f, e, txtBotao) {
      ocupado(f, false, txtBotao);
      msg.textContent = e.rede ? "Não consegui falar com o servidor. Confira a internet e tente de novo." : e.message;
    }
    var lento = null;
    function avisarLento() { clearTimeout(lento); lento = setTimeout(function () { msg.textContent = "O servidor estava descansando e está acordando. Pode levar até 1 minuto…"; }, 6000); }

    fEntrar.addEventListener("submit", function (e) {
      e.preventDefault();
      ocupado(fEntrar, true, "Entrando…"); avisarLento();
      pedir("POST", "/api/entrar", { email: fEntrar.email.value.trim(), senha: fEntrar.senha.value })
        .then(function (j) { clearTimeout(lento); aposEntrar(j); }, function (er) { clearTimeout(lento); erro(fEntrar, er, "Entrar"); });
    });
    fPrimeiro.addEventListener("submit", function (e) {
      e.preventDefault();
      if (fPrimeiro.senha.value !== fPrimeiro.senha2.value) { msg.textContent = "As duas senhas não estão iguais."; return; }
      ocupado(fPrimeiro, true, "Criando…"); avisarLento();
      pedir("POST", "/api/primeiro-acesso", { nome: fPrimeiro.nome.value, email: fPrimeiro.email.value.trim(), codigo: fPrimeiro.codigo.value.trim(), senha: fPrimeiro.senha.value })
        .then(function (j) { clearTimeout(lento); aposEntrar(j); }, function (er) { clearTimeout(lento); erro(fPrimeiro, er, "Criar senha e entrar"); });
    });

    // botão "Entrar com o Google" (aparece quando o servidor tem o ID do Google)
    var caixaGoogle = el("div", { class: "nuvem-google", hidden: "hidden" }, [
      el("div", { class: "nuvem-google-btn" }),
      el("p", { class: "nuvem-ou", text: "ou entre com e-mail e senha" })
    ]);
    function ligarGoogle() {
      pedir("GET", "/api/config").then(function (j) {
        if (!j || !j.google) return;
        function desenhar() {
          if (!window.google || !google.accounts || !google.accounts.id || !caixaGoogle.isConnected) return;
          google.accounts.id.initialize({
            client_id: j.google,
            // No Chrome, o próprio navegador mostra as contas (sem janelinha que pode ficar branca).
            use_fedcm_for_button: true,
            use_fedcm_for_prompt: true,
            itp_support: true,
            callback: function (resp) {
              msg.textContent = "Entrando com o Google…"; avisarLento();
              pedir("POST", "/api/entrar-google", { credencial: resp.credential })
                .then(function (r) { clearTimeout(lento); aposEntrar(r); }, function (er) {
                  clearTimeout(lento);
                  msg.textContent = er.rede ? "Não consegui falar com o servidor. Confira a internet e tente de novo." : er.message;
                });
            }
          });
          google.accounts.id.renderButton(caixaGoogle.querySelector(".nuvem-google-btn"),
            { theme: "filled_black", size: "large", shape: "pill", text: "signin_with", locale: "pt-BR", width: 280 });
          caixaGoogle.hidden = false;
        }
        if (window.google && google.accounts && google.accounts.id) { desenhar(); return; }
        var s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = desenhar;
        document.head.appendChild(s);
      }, function () { /* sem servidor agora: fica só e-mail e senha */ });
    }

    tela = el("div", { class: "nuvem-tela" }, [
      el("div", { class: "nuvem-caixa card" }, [
        el("img", { src: "../assets/icon-192.png", alt: "", width: "64", height: "64" }),
        el("h1", { text: "Painel da Pontal FM" }),
        el("p", { class: "nuvem-sub", text: "Entre para mexer no site e no aplicativo." }),
        msg, caixaGoogle, fEntrar, fPrimeiro, trocar
      ])
    ]);
    document.body.appendChild(tela);
    ligarGoogle();
    (emailSalvo ? fEntrar.senha : fEntrar.email).focus();
  }

  var painelAberto = false;
  function abrirPainel() {
    if (tela) { tela.remove(); tela = null; }
    if (painelAberto) { document.body.classList.remove("nuvem-fechado"); enviar(); return; }
    var espera = el("div", { class: "nuvem-tela" }, [el("div", { class: "nuvem-caixa card" }, [
      el("img", { src: "../assets/icon-192.png", alt: "", width: "64", height: "64" }),
      el("p", { class: "nuvem-sub", text: "Carregando o painel…" })
    ])]);
    document.body.appendChild(espera);
    var lento = setTimeout(function () {
      espera.querySelector(".nuvem-sub").textContent = "O servidor estava descansando e está acordando. Pode levar até 1 minuto…";
    }, 6000);
    baixarTudo().then(function () {
      clearTimeout(lento);
      espera.remove();
      document.body.classList.remove("nuvem-fechado");
      painelAberto = true;
      ligarEspiao();
      carregarPainel();
      document.body.appendChild(selo);
      enviar();
    }, function (e) {
      clearTimeout(lento);
      espera.remove();
      if (e.status === 401) { remOrig.call(ls, CRACHA); mostrarLogin(); return; }
      mostrarLogin(e.rede ? "Não consegui falar com o servidor. Confira a internet e tente de novo." : e.message);
    });
  }

  // avisa se tentar fechar com coisa sem salvar
  window.addEventListener("beforeunload", function (e) {
    if (painelAberto && Object.keys(pendentes()).length) { e.preventDefault(); e.returnValue = ""; }
  });

  document.body.classList.add("nuvem-fechado");
  if (cracha()) abrirPainel(); else mostrarLogin();
})();
