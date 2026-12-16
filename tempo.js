// =====================================================================
//  Pontal FM — previsão do tempo
//  Começa com Linhares. Se a pessoa tocar em "Ver a da minha cidade",
//  o aparelho pergunta se pode usar a localização; a cidade mais perto é
//  achada AQUI NO APARELHO (a localização não vai para nenhum site).
//  A previsão vem do CPTEC/INPE pela BrasilAPI (grátis, sem chave).
//  Lista de cidades: assets/cidades.json (IBGE, via kelvins/municipios-brasileiros).
// =====================================================================
(function () {
  "use strict";
  var API = "https://brasilapi.com.br/api/cptec/v1";
  var PADRAO = { nome: "Linhares", uf: "ES", id: 2985 };
  var CHAVE_CIDADE = "pontal-tempo-cidade";
  var CHAVE_CACHE = "pontal-tempo-cache";
  var DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

  function ler(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* cheio */ } }
  function cidade() { var c = ler(CHAVE_CIDADE); return c && c.id ? c : PADRAO; }
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }

  function emoji(desc) {
    var d = semAcento(desc);
    if (/tempestade|trovoada/.test(d)) return "⛈️";
    if (/chuv|pancada|instavel|garoa/.test(d)) return "🌧️";
    if (/predominio de sol/.test(d)) return "🌤️";
    if (/parcialmente|variacao/.test(d)) return "⛅";
    if (/claro|sol/.test(d)) return "☀️";
    if (/nevoeiro|neblina/.test(d)) return "🌫️";
    if (/nublado|encoberto/.test(d)) return "☁️";
    return "🌤️";
  }
  function hojeISO() {
    var p = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return p.year + "-" + p.month + "-" + p.day;
  }
  function nomeDoDia(iso) {
    var hoje = hojeISO();
    if (iso === hoje) return "Hoje";
    var a = new Date(hoje + "T12:00:00Z"), b = new Date(iso + "T12:00:00Z");
    var dif = Math.round((b - a) / 864e5);
    if (dif === 1) return "Amanhã";
    return DIAS[b.getUTCDay()];
  }

  function previsao(c) {
    var cache = ler(CHAVE_CACHE);
    if (cache && cache.id === c.id && Date.now() - cache.em < 3 * 36e5) return Promise.resolve(cache.dados);
    return fetch(API + "/clima/previsao/" + c.id + "/4")
      .then(function (r) { if (!r.ok) throw new Error("tempo"); return r.json(); })
      .then(function (j) {
        var dias = (j.clima || []).filter(function (d) { return d.data >= hojeISO(); });
        if (!dias.length) throw new Error("vazio");
        gravar(CHAVE_CACHE, { id: c.id, em: Date.now(), dados: dias });
        return dias;
      });
  }

  // ---------- localização → cidade mais perto (tudo no aparelho) ----------
  var listaCidades = null;
  function cidades() {
    if (listaCidades) return Promise.resolve(listaCidades);
    var base = (document.querySelector('script[src*="tempo.js"]') || {}).src || location.href;
    return fetch(new URL("assets/cidades.json", base).href).then(function (r) { return r.json(); }).then(function (l) { listaCidades = l; return l; });
  }
  function maisPerto(lat, lon, lista) {
    var melhor = null, menor = Infinity, k = Math.cos(lat * Math.PI / 180);
    for (var i = 0; i < lista.length; i++) {
      var dy = lista[i][2] - lat, dx = (lista[i][3] - lon) * k, d = dx * dx + dy * dy;
      if (d < menor) { menor = d; melhor = lista[i]; }
    }
    return melhor;
  }
  function idNoCptec(nome, uf) {
    return fetch(API + "/cidade/" + encodeURIComponent(nome))
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (l) {
        var alvo = semAcento(nome);
        var c = (l || []).filter(function (x) { return x.estado === uf && semAcento(x.nome) === alvo; })[0]
          || (l || []).filter(function (x) { return x.estado === uf; })[0];
        if (!c) throw new Error("sem cidade");
        return { nome: c.nome, uf: uf, id: c.id };
      });
  }
  function localizar() {
    return new Promise(function (ok, falhou) {
      if (!navigator.geolocation) return falhou("sem gps");
      navigator.geolocation.getCurrentPosition(function (pos) { ok(pos.coords); }, function (e) { falhou(e && e.code === 1 ? "negado" : "erro"); },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 6 * 36e5 });
    }).then(function (co) {
      return cidades().then(function (l) {
        var c = maisPerto(co.latitude, co.longitude, l);
        if (!c) throw new Error("longe");
        var atual = cidade();
        if (semAcento(atual.nome) === semAcento(c[0]) && atual.uf === c[1]) return atual;
        return idNoCptec(c[0], c[1]);
      });
    }).then(function (c) { c.auto = true; gravar(CHAVE_CIDADE, c); return c; });
  }

  // ---------- desenho ----------
  var CSS = "" +
    ".tempo{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px 16px;border-radius:18px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:inherit}" +
    ".tempo-agora{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 200px}" +
    ".tempo-ico{font-size:34px;line-height:1}" +
    ".tempo-temp{font-size:22px;font-weight:800;white-space:nowrap}.tempo-temp small{font-size:14px;font-weight:600;opacity:.6;margin-left:4px}" +
    ".tempo-desc{display:block;font-size:13px;opacity:.75}" +
    ".tempo-onde{display:block;font-size:12px;font-weight:700;color:#ffb36b;text-transform:uppercase;letter-spacing:.04em}" +
    ".tempo-dias{display:flex;gap:8px}" +
    ".tempo-dia{text-align:center;font-size:12px;min-width:52px;padding:6px 4px;border-radius:12px;background:rgba(255,255,255,.05)}" +
    ".tempo-dia b{display:block;font-size:11px;opacity:.7;font-weight:700}.tempo-dia span{display:block;font-size:18px;margin:2px 0}" +
    ".tempo-btn{font:inherit;font-size:12.5px;font-weight:700;padding:8px 12px;border-radius:999px;border:1px solid rgba(255,179,107,.5);background:transparent;color:#ffb36b;cursor:pointer;white-space:nowrap}" +
    ".tempo-btn[disabled]{opacity:.6;cursor:default}" +
    ".tempo-fonte{flex-basis:100%;font-size:10.5px;opacity:.45;margin:-4px 0 0}" +
    "@media (max-width:520px){.tempo-dias{flex:1 1 100%;justify-content:space-between}.tempo-dia{flex:1}}";

  function montar(caixa) {
    if (!document.getElementById("tempo-css")) {
      var st = document.createElement("style"); st.id = "tempo-css"; st.textContent = CSS; document.head.appendChild(st);
    }
    caixa.classList.add("tempo");
    caixa.setAttribute("aria-label", "Previsão do tempo");
    function desenhar(c, dias, aviso) {
      caixa.innerHTML = "";
      var h = dias[0];
      var agora = document.createElement("div"); agora.className = "tempo-agora";
      var ico = document.createElement("span"); ico.className = "tempo-ico"; ico.setAttribute("aria-hidden", "true"); ico.textContent = emoji(h.condicao_desc);
      var txt = document.createElement("div");
      var onde = document.createElement("span"); onde.className = "tempo-onde"; onde.textContent = nomeDoDia(h.data) + " em " + c.nome + " · " + c.uf;
      var temp = document.createElement("span"); temp.className = "tempo-temp"; temp.textContent = h.max + "°";
      var min = document.createElement("small"); min.textContent = "mín. " + h.min + "°"; temp.appendChild(min);
      var desc = document.createElement("span"); desc.className = "tempo-desc"; desc.textContent = h.condicao_desc;
      txt.appendChild(onde); txt.appendChild(temp); txt.appendChild(desc);
      agora.appendChild(ico); agora.appendChild(txt);
      caixa.appendChild(agora);
      var lista = document.createElement("div"); lista.className = "tempo-dias";
      dias.slice(1, 4).forEach(function (d) {
        var x = document.createElement("div"); x.className = "tempo-dia"; x.title = d.condicao_desc;
        var b = document.createElement("b"); b.textContent = nomeDoDia(d.data);
        var e = document.createElement("span"); e.setAttribute("aria-hidden", "true"); e.textContent = emoji(d.condicao_desc);
        x.appendChild(b); x.appendChild(e); x.appendChild(document.createTextNode(d.max + "° / " + d.min + "°"));
        lista.appendChild(x);
      });
      caixa.appendChild(lista);
      var bt = document.createElement("button"); bt.type = "button"; bt.className = "tempo-btn";
      bt.textContent = aviso || (c.auto ? "📍 Atualizar minha cidade" : "📍 Ver a da minha cidade");
      bt.addEventListener("click", function () {
        bt.disabled = true; bt.textContent = "Procurando…";
        localizar().then(function (nova) { return previsao(nova).then(function (d) { desenhar(nova, d); }); })
          .catch(function (e) {
            bt.disabled = false;
            bt.textContent = e === "negado" ? "Localização bloqueada. Libere nas configurações" : "Não achei agora. Tentar de novo";
          });
      });
      caixa.appendChild(bt);
      var fonte = document.createElement("p"); fonte.className = "tempo-fonte"; fonte.textContent = "Previsão: CPTEC/INPE";
      caixa.appendChild(fonte);
    }
    var c = cidade();
    previsao(c).then(function (d) { desenhar(c, d); }).catch(function () {
      if (c.id !== PADRAO.id) return previsao(PADRAO).then(function (d) { desenhar(PADRAO, d); });
      caixa.hidden = true;
    }).catch(function () { caixa.hidden = true; });
    // se a pessoa já deixou usar a localização antes, atualiza sozinho (sem perguntar de novo)
    if (c.auto && navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "geolocation" }).then(function (p) {
        if (p.state !== "granted") return;
        localizar().then(function (nova) { if (nova.id !== c.id) previsao(nova).then(function (d) { desenhar(nova, d); }); }).catch(function () { /* fica a guardada */ });
      }).catch(function () { /* navegador antigo */ });
    }
  }

  function iniciar() {
    var caixas = document.querySelectorAll("[data-tempo]");
    for (var i = 0; i < caixas.length; i++) montar(caixas[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
