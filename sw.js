/* SunMex · service worker: l'app si apre subito anche con rete lenta.
   Pagina e codice: prima la rete, poi la copia salvata. Icone e caratteri: prima la copia salvata.
   Le chiamate a Supabase (messaggi, allegati) non passano mai di qui: nessun messaggio viene salvato in cache. */
const V = "sunmex-v53";
const SHELL = ["./", "index.html", "css/miccia.css?v=53", "css/cockpit.css?v=53", "js/miccia.js?v=53", "js/en.js?v=53", "js/cockpit.js?v=53", "fonts/fredoka-latin-600-normal.woff2", "fonts/nunito-latin-400-normal.woff2", "fonts/nunito-latin-700-normal.woff2", "vendor/supabase.js", "img/icon-192.png", "manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== "sunmex-stato").map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (/\.(png|ico|woff2)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); return res; })));
    return;
  }
  e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); } return res; })
    .catch(() => caches.match(req).then(hit => hit || caches.match("index.html"))));
});

/* avviso: arriva senza contenuto. Il testo è fisso e dipende solo dallo stato che l'app ha lasciato in «sunmex-stato»:
   attività in attesa della PEC → «PEC confermata»; Tecnico → messaggio o richiesta da controllare; tutti gli altri → nuovo messaggio */
const TXT = { "attesa-pec": "✅ La tua PEC è stata confermata: apri SunMex per attivarlo · Your email has been confirmed",
  tecnico: "🔒 Nuovo messaggio o attività da controllare · New message or request to check" };
self.addEventListener("push", e => { e.waitUntil(caches.open("sunmex-stato").then(c => c.match("/stato")).then(r => r ? r.text() : "").catch(() => "").then(st =>
  self.registration.showNotification("SunMex", { body: TXT[st] || "🔒 Hai un nuovo messaggio protetto · New protected message", icon: "img/icon-192.png", badge: "img/badge.png", tag: "miccia", renotify: true }))); });
self.addEventListener("notificationclick", e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { for (const c of cs) if ("focus" in c) return c.focus(); return self.clients.openWindow("/?app=1"); })); });
