// Guarda a "casca" do app para abrir rápido e funcionar mesmo com internet fraca.
// O áudio ao vivo e o "tocando agora" nunca passam pelo cache.
var CACHE = "pontal-fm-v43";
var SHELL = [
  "./",
  "index.html",
  "landing.css",
  "landing.js",
  "ouvinte.html",
  "styles.css",
  "app.js",
  "musica.js",
  "conteudo-online.js",
  "config.js",
  "visitas.js",
  "cadastro.js",
  "tempo.js",
  "conteudo.js",
  "manifest.webmanifest",
  "assets/logo-800.jpg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  var url = new URL(req.url);
  // só arquivos do próprio app; stream e metadados vão direto para a rede
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // rede primeiro (pega atualizações da programação), cache se estiver sem internet
  e.respondWith(
    fetch(req, { cache: "no-cache" }).then(function (res) {
      if (res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || caches.match(new URL(req.url).pathname.indexOf("ouvinte") > -1 ? "ouvinte.html" : "index.html");
      });
    })
  );
});

// avisos no celular (programa começando, recados do painel)
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { corpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Pontal FM Linhares", {
    body: d.corpo || "",
    icon: "assets/icon-192.png",
    badge: "assets/icon-192.png",
    tag: d.tag || "pontal",
    data: { url: d.url || "./ouvinte.html" }
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || "./ouvinte.html", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (lista) {
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].url.indexOf("ouvinte") > -1 && "focus" in lista[i]) return lista[i].focus();
    }
    return self.clients.openWindow(url);
  }));
});
