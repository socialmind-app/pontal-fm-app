// =====================================================================
//  Pontal FM — "Tocando agora" e capa do disco
//  Usado pelo app (ouvinte.html) e pela página de entrada (index.html).
//  Lê o nome da música mandado pela rádio e procura a capa no catálogo
//  público do iTunes. Só aceita a capa se artista E música baterem.
// =====================================================================
(function () {
  "use strict";
  var C = window.RADIO_CONFIG;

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
    // nome com tracinho no lugar do espaço ("20-TOCA-O-SEU-CORACAO-"): vira "20 TOCA O SEU CORACAO"
    if (s.indexOf(" ") < 0 && /-/.test(s)) s = s.replace(/-+/g, " ").trim();
    s = s.replace(/\s*\(\d{1,2}\)$/, "").replace(/[\s\-–]+$/, "").trim();   // "(1)" de arquivo copiado
    if (!s || s.toUpperCase() === C.nome.toUpperCase()) return null;
    if (C.ignorarMetadados && C.ignorarMetadados.test(s)) return null;
    var parts = s.split(/\s+-\s+/);
    // tira número de faixa do começo ("11 Nome da música")
    parts = parts.map(function (p) { return p.replace(/^(\d{2,3}[\s.\-]+|\d[.\-]\s*)(?=\D)/, ""); });
    parts = parts.filter(function (p) { return !/^\d{1,3}\.?$/.test(p); });   // "08 - Música": o 08 é a faixa, não o cantor
    if (C.ignorarMetadados && parts.length && C.ignorarMetadados.test(parts[0])) return null;   // "15 CHAMADA" também é vinheta
    if (parts.length >= 2) return { artist: smartCase(parts.shift()), title: smartCase(parts.join(" - ")) };
    return { artist: "", title: smartCase(parts[0] || s) };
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

  var CAPA_KEY = "pontal-capas2";   // trocado em 16/12/2026: as buscas antigas sem cantor ficavam salvas como "sem capa"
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
          // a rádio mandou só o nome da música (sem cantor): aceita quando o nome bate inteirinho
          // e não é curto demais (nome curto como "Menina" tem muitas músicas iguais)
          if (!r && !sg.artist && alvo.length >= 10) {
            r = res.filter(function (x) { return x.artworkUrl100 && normTxt(limpaFaixa(x.trackName)) === alvo; })[0];
            if (r) return { img: img(r), artist: String(r.artistName).split(/\s+&\s+/)[0], title: limpaFaixa(r.trackName) };
          }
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

  window.PontalMusica = { parseSong: parseSong, jsonp: jsonp, buscarCapa: buscarCapa };
})();
