// =====================================================================
//  Pontal FM — previsão do tempo
//  Mostra o tempo AGORA, a máxima e a mínima de hoje e os próximos 3 dias.
//  Começa com Linhares. Se a pessoa tocar em "Ver a da minha cidade",
//  o aparelho pergunta se pode usar a localização; a cidade mais perto é
//  achada AQUI NO APARELHO e só as coordenadas do centro da cidade vão
//  para o serviço de tempo (a localização da pessoa não sai do celular).
//  Dados: MET Norway (api.met.no), grátis, inclusive para empresas,
//  pedindo só o crédito "MET Norway".
//  Lista de cidades: assets/cidades.json (IBGE, via kelvins/municipios-brasileiros).
// =====================================================================
(function () {
  "use strict";
  var API = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
  var PADRAO = { nome: "Linhares", uf: "ES", lat: -19.395, lon: -40.064 };
  var CHAVE_CIDADE = "pontal-tempo-cidade2";
  var CHAVE_CACHE = "pontal-tempo-cache2";
  var DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

  function ler(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* cheio */ } }
  function cidade() { var c = ler(CHAVE_CIDADE); return c && typeof c.lat === "number" ? c : PADRAO; }
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }

  // código do céu (MET Norway) → texto em português e desenho
  function ceu(codigo) {
    var c = String(codigo || ""), noite = /_night$/.test(c), b = c.replace(/_(day|night|polartwilight)$/, "");
    if (/thunder/.test(b)) return ["Chuva com trovoadas", "⛈️"];
    if (/^(light)?rainshowers|^heavyrainshowers/.test(b)) return ["Pancadas de chuva", "🌦️"];
    if (b === "lightrain") return ["Chuva fraca", "🌧️"];
    if (b === "heavyrain") return ["Chuva forte", "🌧️"];
    if (/rain|sleet|snow/.test(b)) return ["Chuva", "🌧️"];
    if (b === "fog") return ["Neblina", "🌫️"];
    if (b === "cloudy") return ["Nublado", "☁️"];
    if (b === "partlycloudy") return ["Parcialmente nublado", noite ? "☁️" : "⛅"];
    if (b === "fair") return ["Poucas nuvens", noite ? "🌙" : "🌤️"];
    if (b === "clearsky") return ["Céu limpo", noite ? "🌙" : "☀️"];
    return ["Tempo firme", "🌤️"];
  }
  function diaLocal(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function nomeDoDia(iso) {
    var hoje = new Date(); hoje.setHours(12, 0, 0, 0);
    var p = iso.split("-"), b = new Date(+p[0], +p[1] - 1, +p[2], 12);
    var dif = Math.round((b - hoje) / 864e5);
    if (dif === 0) return "Hoje";
    if (dif === 1) return "Amanhã";
    return DIAS[b.getDay()];
  }

  // transforma a previsão hora a hora em: agora, hoje e próximos dias
  function resumir(j) {
    var serie = (j && j.properties && j.properties.timeseries) || [];
    if (!serie.length) throw new Error("vazio");
    var agoraMs = Date.now(), atual = serie[0];
    for (var i = 0; i < serie.length; i++) { if (new Date(serie[i].time).getTime() <= agoraMs + 30 * 60000) atual = serie[i]; else break; }
    var dias = {}, ordem = [];
    serie.forEach(function (s) {
      var d = new Date(s.time), k = diaLocal(d), t = s.data.instant.details.air_temperature;
      if (!dias[k]) { dias[k] = { data: k, min: t, max: t, ceu: null, distancia: 99 }; ordem.push(k); }
      var x = dias[k];
      if (t < x.min) x.min = t;
      if (t > x.max) x.max = t;
      // o céu do dia: o resumo de 6 horas mais perto do meio-dia
      var r = (s.data.next_6_hours || s.data.next_12_hours || {}).summary;
      var dist = Math.abs(d.getHours() - 11);
      if (r && dist < x.distancia) { x.ceu = r.symbol_code; x.distancia = dist; }
    });
    var hoje = diaLocal(new Date());
    var lista = ordem.filter(function (k) { return k >= hoje; }).map(function (k) {
      var x = dias[k]; return { data: k, min: Math.round(x.min), max: Math.round(x.max), ceu: x.ceu };
    });
    var r1 = (atual.data.next_1_hours || atual.data.next_6_hours || {}).summary;
    return {
      agora: { temp: Math.round(atual.data.instant.details.air_temperature), ceu: r1 ? r1.symbol_code : "" },
      hoje: lista[0] && lista[0].data === hoje ? lista[0] : null,
      proximos: lista.filter(function (x) { return x.data > hoje; }).slice(0, 3)
    };
  }

  function previsao(c) {
    var chave = c.lat.toFixed(3) + "," + c.lon.toFixed(3);
    var cache = ler(CHAVE_CACHE);
    if (cache && cache.chave === chave && Date.now() - cache.em < 30 * 60000) return Promise.resolve(resumir(cache.dados));
    return fetch(API + "?lat=" + c.lat.toFixed(3) + "&lon=" + c.lon.toFixed(3))
      .then(function (r) { if (!r.ok) throw new Error("tempo"); return r.json(); })
      .then(function (j) {
        var resumo = resumir(j);   // confere antes de guardar
        gravar(CHAVE_CACHE, { chave: chave, em: Date.now(), dados: { properties: { timeseries: j.properties.timeseries.slice(0, 120) } } });
        return resumo;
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
  function localizar() {
    return new Promise(function (ok, falhou) {
      if (!navigator.geolocation) return falhou("sem gps");
      navigator.geolocation.getCurrentPosition(function (pos) { ok(pos.coords); }, function (e) { falhou(e && e.code === 1 ? "negado" : "erro"); },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 6 * 36e5 });
    }).then(function (co) {
      return cidades().then(function (l) {
        var c = maisPerto(co.latitude, co.longitude, l);
        if (!c) throw new Error("longe");
        var nova = { nome: c[0], uf: c[1], lat: c[2], lon: c[3], auto: true };
        gravar(CHAVE_CIDADE, nova);
        return nova;
      });
    });
  }

  // ---------- desenho ----------
  var CSS = "" +
    ".tempo{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px 16px;border-radius:18px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);color:inherit}" +
    ".tempo-agora{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 200px}" +
    ".tempo-ico{font-size:36px;line-height:1}" +
    ".tempo-temp{font-size:26px;font-weight:800;white-space:nowrap;line-height:1.1}" +
    ".tempo-desc{display:block;font-size:13px;opacity:.8}" +
    ".tempo-hoje{display:block;font-size:12.5px;opacity:.65;margin-top:2px}" +
    ".tempo-onde{display:block;font-size:12px;font-weight:700;color:#ffb36b;text-transform:uppercase;letter-spacing:.04em}" +
    ".tempo-dias{display:flex;gap:8px}" +
    ".tempo-dia{text-align:center;font-size:12px;min-width:52px;padding:6px 4px;border-radius:12px;background:rgba(255,255,255,.05)}" +
    ".tempo-dia b{display:block;font-size:11px;opacity:.7;font-weight:700}.tempo-dia span{display:block;font-size:18px;margin:2px 0}" +
    ".tempo-btn{font:inherit;font-size:12.5px;font-weight:700;padding:8px 12px;border-radius:999px;border:1px solid rgba(255,179,107,.5);background:transparent;color:#ffb36b;cursor:pointer;white-space:nowrap}" +
    ".tempo-btn[disabled]{opacity:.6;cursor:default}" +
    ".tempo-fonte{flex-basis:100%;font-size:10.5px;opacity:.45;margin:-4px 0 0}" +
    "@media (max-width:520px){.tempo-dias{flex:1 1 100%;justify-content:space-between}.tempo-dia{flex:1}}";

  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }

  function montar(caixa) {
    if (!document.getElementById("tempo-css")) {
      var st = document.createElement("style"); st.id = "tempo-css"; st.textContent = CSS; document.head.appendChild(st);
    }
    caixa.classList.add("tempo");
    caixa.setAttribute("aria-label", "Previsão do tempo");
    function desenhar(c, p, aviso) {
      caixa.innerHTML = "";
      var a = ceu(p.agora.ceu);
      var agora = el("div", "tempo-agora");
      var ico = el("span", "tempo-ico", a[1]); ico.setAttribute("aria-hidden", "true");
      var txt = el("div");
      txt.appendChild(el("span", "tempo-onde", "Agora em " + c.nome + " · " + c.uf));
      txt.appendChild(el("span", "tempo-temp", p.agora.temp + "°"));
      txt.appendChild(el("span", "tempo-desc", a[0]));
      // de manhã mostra a máxima e a mínima do dia; depois das 14h, o que ainda vem pela frente
      if (p.hoje) txt.appendChild(el("span", "tempo-hoje", new Date().getHours() < 14
        ? "Hoje: máx. " + p.hoje.max + "° · mín. " + p.hoje.min + "°"
        : "Esta noite: mín. " + p.hoje.min + "°"));
      agora.appendChild(ico); agora.appendChild(txt);
      caixa.appendChild(agora);
      var lista = el("div", "tempo-dias");
      p.proximos.forEach(function (d) {
        var s = ceu(d.ceu);
        var x = el("div", "tempo-dia"); x.title = s[0];
        x.appendChild(el("b", null, nomeDoDia(d.data)));
        var e = el("span", null, s[1]); e.setAttribute("aria-hidden", "true"); x.appendChild(e);
        x.appendChild(document.createTextNode(d.max + "° / " + d.min + "°"));
        lista.appendChild(x);
      });
      caixa.appendChild(lista);
      var bt = el("button", "tempo-btn", aviso || (c.auto ? "📍 Atualizar minha cidade" : "📍 Ver a da minha cidade"));
      bt.type = "button";
      bt.addEventListener("click", function () {
        bt.disabled = true; bt.textContent = "Procurando…";
        localizar().then(function (nova) { return previsao(nova).then(function (d) { desenhar(nova, d); }); })
          .catch(function (e) {
            bt.disabled = false;
            bt.textContent = e === "negado" ? "Localização bloqueada. Libere nas configurações" : "Não achei agora. Tentar de novo";
          });
      });
      caixa.appendChild(bt);
      caixa.appendChild(el("p", "tempo-fonte", "Previsão: MET Norway"));
    }
    var c = cidade();
    previsao(c).then(function (d) { desenhar(c, d); }).catch(function () {
      if (c !== PADRAO) return previsao(PADRAO).then(function (d) { desenhar(PADRAO, d); });
      caixa.hidden = true;
    }).catch(function () { caixa.hidden = true; });
    // se a pessoa já deixou usar a localização antes, atualiza sozinho (sem perguntar de novo)
    if (c.auto && navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: "geolocation" }).then(function (p) {
        if (p.state !== "granted") return;
        localizar().then(function (nova) {
          if (nova.nome !== c.nome || nova.uf !== c.uf) previsao(nova).then(function (d) { desenhar(nova, d); });
        }).catch(function () { /* fica a guardada */ });
      }).catch(function () { /* navegador antigo */ });
    }
    // atualiza o "agora" a cada 30 minutos enquanto a tela está aberta
    setInterval(function () {
      if (document.hidden) return;
      var atual = cidade();
      previsao(atual).then(function (d) { desenhar(atual, d); }).catch(function () { /* fica o que está */ });
    }, 30 * 60000);
  }

  function iniciar() {
    var caixas = document.querySelectorAll("[data-tempo]");
    for (var i = 0; i < caixas.length; i++) montar(caixas[i]);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
