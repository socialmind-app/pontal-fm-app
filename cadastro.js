// =====================================================================
//  Pontal FM — card de cadastro rápido (nome, bairro e WhatsApp)
//  Aparece uma vez, logo depois que a pessoa abre o app (não no site),
//  flutuando no meio da tela com o fundo embaçado. Assim ninguém precisa
//  procurar "Sua conta" para se cadastrar. Os dados entram sozinhos no
//  pedido de música, no recado e no sorteio, e vão para a lista do painel.
// =====================================================================
(function () {
  "use strict";
  var C = window.RADIO_CONFIG || {};
  var API = String(C.api || "").replace(/\/+$/, "");
  var CHAVE = "pontal-perfil";
  var ADIADO = "pontal-cadastro-adiado";

  function get() { try { return JSON.parse(localStorage.getItem(CHAVE) || "{}") || {}; } catch (e) { return {}; } }
  function soNumeros(s) { return String(s || "").replace(/\D/g, ""); }
  function idVisitante() {
    var id = "";
    try { id = localStorage.getItem("pontal-visitante") || ""; } catch (e) { /* sem acesso */ }
    if (!/^[a-z0-9]{8,40}$/i.test(id)) {
      id = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 24);
      try { localStorage.setItem("pontal-visitante", id); } catch (e) { /* cheio */ }
    }
    return id;
  }
  // guarda no aparelho e manda para a lista do painel
  function salvar(dados) {
    var atual = get();
    var p = {
      nome: String(dados.nome || "").trim().slice(0, 60),
      bairro: String(dados.bairro || "").trim().slice(0, 60),
      cidade: String(dados.cidade || atual.cidade || "Linhares").trim().slice(0, 60),
      whatsapp: soNumeros(dados.whatsapp).slice(0, 15),
      foto: dados.foto || atual.foto || "",
      desde: atual.desde || Date.now()
    };
    try { localStorage.setItem(CHAVE, JSON.stringify(p)); } catch (e) { /* cheio */ }
    try { window.dispatchEvent(new CustomEvent("pontal-perfil", { detail: p })); } catch (e) { /* navegador antigo */ }
    if (API && window.fetch && p.nome) {
      envio = fetch(API + "/api/ouvintes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: idVisitante(), nome: p.nome, bairro: p.bairro, cidade: p.cidade, whatsapp: p.whatsapp, foto: /^data:image\/jpeg/.test(p.foto) ? p.foto : undefined })
      }).then(function (r) { if (!r.ok) throw new Error("cadastro"); }).catch(function () { envio = null; /* sem internet: fica no aparelho e manda de novo depois */ });
    }
    return p;
  }
  var envio = null;
  // garante que o servidor já tem o cadastro (para publicar no mural)
  function enviado() {
    if (envio) return envio;
    var p = get();
    if (!p.nome) return Promise.reject("sem cadastro");
    salvar(p);
    return envio || Promise.reject("sem internet");
  }
  function completo() { var p = get(); return !!(p.nome && p.whatsapp && p.foto); }

  // diminui a foto para 320 x 320 (recorte quadrado do centro), em JPG leve
  function prepararFoto(arquivo) {
    return new Promise(function (ok, falhou) {
      if (!arquivo || !/^image\//.test(arquivo.type || "image/")) return falhou("tipo");
      var url = URL.createObjectURL(arquivo);
      var img = new Image();
      img.onload = function () {
        var lado = Math.min(img.naturalWidth, img.naturalHeight);
        if (!lado) { URL.revokeObjectURL(url); return falhou("vazia"); }
        var c = document.createElement("canvas"); c.width = c.height = 320;
        var ctx = c.getContext("2d");
        ctx.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 320, 320);
        URL.revokeObjectURL(url);
        ok(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); falhou("ler"); };
      img.src = url;
    });
  }
  // "Aqui é a Ana, do bairro Centro."
  function apresentacao() {
    var p = get();
    if (!p.nome) return "";
    return "Aqui é " + p.nome + (p.bairro ? ", do bairro " + p.bairro : "") + (p.cidade && !/^linhares$/i.test(p.cidade) ? " (" + p.cidade + ")" : "") + ".";
  }

  // ---------- o card ----------
  var CSS = "" +
    ".cad-fundo{position:fixed;inset:0;z-index:9998;background:rgba(4,10,24,.55);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:20px;opacity:0;transition:opacity .25s}" +
    ".cad-fundo.on{opacity:1}" +
    ".cad-card{width:100%;max-width:380px;background:linear-gradient(180deg,#14213d,#0b1428);color:#fff;border:1px solid rgba(255,255,255,.1);border-radius:24px;padding:26px 22px 20px;box-shadow:0 24px 60px rgba(0,0,0,.5);transform:translateY(16px) scale(.97);transition:transform .3s cubic-bezier(.2,.8,.2,1);font-family:inherit;max-height:calc(100vh - 40px);overflow:auto}" +
    ".cad-fundo.on .cad-card{transform:none}" +
    ".cad-topo{display:flex;align-items:center;gap:12px;margin-bottom:6px}" +
    ".cad-ico{flex:none;width:44px;height:44px;border-radius:14px;background:linear-gradient(135deg,#ff7a1a,#ffb020);display:grid;place-items:center;font-size:22px}" +
    ".cad-card h2{margin:0;font-size:20px;line-height:1.2;font-weight:800;color:#fff}" +
    ".cad-card p.cad-sub{margin:6px 0 16px;color:rgba(255,255,255,.72);font-size:14px;line-height:1.45}" +
    ".cad-card form{display:flex;flex-direction:column;gap:12px}" +
    ".cad-card label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:rgba(255,255,255,.85)}" +
    ".cad-card input{font:inherit;font-size:16px;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;outline:none}" +
    ".cad-card input:focus{border-color:#ff7a1a;box-shadow:0 0 0 3px rgba(255,122,26,.25)}" +
    ".cad-card input::placeholder{color:rgba(255,255,255,.4)}" +
    ".cad-salvar{margin-top:4px;font:inherit;font-weight:800;font-size:16px;padding:14px;border:0;border-radius:14px;color:#fff;background:linear-gradient(135deg,#ff7a1a,#ff9a1a);cursor:pointer}" +
    ".cad-depois{font:inherit;font-size:14px;padding:8px;border:0;background:none;color:rgba(255,255,255,.6);cursor:pointer}" +
    ".cad-aviso{margin:2px 0 0;font-size:11.5px;line-height:1.4;color:rgba(255,255,255,.5);text-align:center}" +
    ".cad-erro{margin:-4px 0 0;font-size:13px;color:#ff9a8a;min-height:0}" +
    ".cad-foto{align-self:center;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;font-size:13px;font-weight:700;color:#ffb36b}" +
    ".cad-foto input{position:absolute;width:1px;height:1px;opacity:0}" +
    ".cad-bola{width:92px;height:92px;border-radius:50%;border:2px dashed rgba(255,179,107,.7);background:rgba(255,255,255,.06) center/cover no-repeat;display:grid;place-items:center;font-size:30px}" +
    ".cad-bola.tem{border:3px solid #ff7a1a;font-size:0}";

  var aberto = null;
  function fechar() {
    if (!aberto) return;
    var f = aberto; aberto = null;
    f.classList.remove("on");
    document.removeEventListener("keydown", tecla);
    setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 260);
  }
  function tecla(e) { if (e.key === "Escape") adiar(); }
  function adiar() {
    try { localStorage.setItem(ADIADO, String(Date.now())); } catch (e) { /* ignora */ }
    fechar();
  }
  function campo(rotulo, nome, tipo, dica, extra) {
    var l = document.createElement("label");
    l.appendChild(document.createTextNode(rotulo));
    var i = document.createElement("input");
    i.name = nome; i.type = tipo || "text"; i.placeholder = dica || "";
    i.maxLength = nome === "whatsapp" ? 20 : 60;
    for (var k in (extra || {})) i.setAttribute(k, extra[k]);
    l.appendChild(i);
    return l;
  }
  function abrir(aoSalvar) {
    if (aberto) return;
    if (!document.getElementById("cad-css")) {
      var st = document.createElement("style"); st.id = "cad-css"; st.textContent = CSS; document.head.appendChild(st);
    }
    var p = get();
    var fundo = document.createElement("div"); fundo.className = "cad-fundo";
    fundo.setAttribute("role", "dialog"); fundo.setAttribute("aria-modal", "true"); fundo.setAttribute("aria-labelledby", "cad-titulo");
    var card = document.createElement("div"); card.className = "cad-card";
    card.innerHTML = '<div class="cad-topo"><div class="cad-ico" aria-hidden="true">🎙️</div><h2 id="cad-titulo">Faça parte da Pontal!</h2></div>' +
      '<p class="cad-sub">Cadastre-se para pedir música, publicar recados no mural e participar dos sorteios sem digitar tudo de novo.</p>';
    var f = document.createElement("form"); f.noValidate = true;
    var fotoAtual = p.foto || "";
    var lf = document.createElement("label"); lf.className = "cad-foto";
    var bola = document.createElement("span"); bola.className = "cad-bola"; bola.textContent = "📷";
    var legenda = document.createElement("span"); legenda.textContent = "Tirar ou escolher sua foto";
    var arq = document.createElement("input"); arq.type = "file"; arq.accept = "image/*"; arq.setAttribute("aria-label", "Sua foto");
    function mostrarFoto(src) { bola.style.backgroundImage = "url(" + src + ")"; bola.classList.add("tem"); legenda.textContent = "Trocar foto"; }
    if (fotoAtual) mostrarFoto(fotoAtual);
    arq.addEventListener("change", function () {
      var a = arq.files && arq.files[0]; if (!a) return;
      legenda.textContent = "Preparando…";
      prepararFoto(a).then(function (d) { fotoAtual = d; mostrarFoto(d); erro.textContent = ""; })
        .catch(function () { legenda.textContent = "Tirar ou escolher sua foto"; erro.textContent = "Não deu para usar essa foto. Tente outra."; });
    });
    lf.appendChild(bola); lf.appendChild(legenda); lf.appendChild(arq);
    f.appendChild(lf);
    f.appendChild(campo("Seu nome", "nome", "text", "Ex.: Maria Souza", { autocomplete: "name", required: "" }));
    f.appendChild(campo("Bairro", "bairro", "text", "Ex.: Centro", { autocomplete: "address-level3", required: "" }));
    f.appendChild(campo("WhatsApp", "whatsapp", "tel", "(27) 99999-9999", { autocomplete: "tel-national", inputmode: "tel", required: "" }));
    var erro = document.createElement("p"); erro.className = "cad-erro"; erro.setAttribute("role", "alert"); f.appendChild(erro);
    var bt = document.createElement("button"); bt.type = "submit"; bt.className = "cad-salvar"; bt.textContent = "Quero participar"; f.appendChild(bt);
    var depois = document.createElement("button"); depois.type = "button"; depois.className = "cad-depois"; depois.textContent = "Agora não"; f.appendChild(depois);
    var av = document.createElement("p"); av.className = "cad-aviso";
    av.textContent = "Sua foto, nome e bairro aparecem nos recados que você publicar. O WhatsApp fica só com a rádio, para falar com você sobre pedidos e promoções.";
    f.appendChild(av);
    card.appendChild(f); fundo.appendChild(card);
    if (p.nome) f.elements.nome.value = p.nome;
    if (p.bairro) f.elements.bairro.value = p.bairro;
    if (p.whatsapp) f.elements.whatsapp.value = p.whatsapp;

    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = { nome: f.elements.nome.value.trim(), bairro: f.elements.bairro.value.trim(), whatsapp: f.elements.whatsapp.value };
      var n = soNumeros(v.whatsapp).replace(/^55(?=\d{10,11}$)/, "");
      if (v.nome.length < 2) { erro.textContent = "Escreva seu nome."; f.elements.nome.focus(); return; }
      if (!v.bairro) { erro.textContent = "Escreva seu bairro."; f.elements.bairro.focus(); return; }
      if (n.length < 10 || n.length > 11) { erro.textContent = "Confira o WhatsApp, com o DDD. Ex.: 27 99999-9999"; f.elements.whatsapp.focus(); return; }
      if (!fotoAtual) { erro.textContent = "Coloque sua foto. Ela aparece junto com os seus recados no mural."; return; }
      v.whatsapp = n; v.foto = fotoAtual;
      var salvo = salvar(v);
      fechar();
      if (typeof aoSalvar === "function") aoSalvar(salvo);
    });
    depois.addEventListener("click", adiar);
    fundo.addEventListener("click", function (e) { if (e.target === fundo) adiar(); });
    document.addEventListener("keydown", tecla);
    document.body.appendChild(fundo);
    aberto = fundo;
    requestAnimationFrame(function () { requestAnimationFrame(function () { fundo.classList.add("on"); }); });
  }

  // abre sozinho uma vez: quem já se cadastrou não vê mais; quem tocou em "Agora não" vê de novo depois de 7 dias
  function talvezAbrir() {
    if (document.documentElement.classList.contains("modo-embed")) return;   // aberto por cima do site: não mostra
    if (!/ouvinte(\.html)?$/i.test(location.pathname)) return;                 // só no app, nunca na página inicial do site
    if (completo()) return;
    var adiado = 0; try { adiado = +localStorage.getItem(ADIADO) || 0; } catch (e) { /* ignora */ }
    if (Date.now() - adiado < 7 * 864e5) return;
    setTimeout(function () { if (!completo()) abrir(function (p) { mostrarObrigado(p); }); }, 2500);
  }
  function mostrarObrigado(p) {
    var t = document.getElementById("toast");
    var msg = "Prontinho, " + p.nome.split(" ")[0] + "! Seu cadastro está feito.";
    if (t) {
      t.textContent = msg; t.hidden = false; t.classList.add("show");
      setTimeout(function () { t.classList.remove("show"); if (t.getAttribute("role") === "status" && !t.hasAttribute("aria-live")) t.hidden = true; }, 3500);
    }
  }

  window.PontalPerfil = { get: get, salvar: salvar, abrir: abrir, apresentacao: apresentacao, completo: completo, enviado: enviado, idVisitante: idVisitante, prepararFoto: prepararFoto };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", talvezAbrir);
  else talvezAbrir();
})();
