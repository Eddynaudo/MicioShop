/* MicioShop · service worker: l'app si apre subito anche con rete lenta.
   Pagina e codice: prima la rete, poi la copia salvata. Immagini: prima la copia salvata.
   Le chiamate al database (Supabase) non passano mai di qui. */
const V = "micioshop-v14";
const SHELL = ["./", "index.html", "css/app.css?v=12", "js/app.js?v=12", "js/regali.js?v=12", "js/staff-regali.js?v=12", "js/staff.js?v=12", "fonts/fraunces-latin-500-normal.woff2", "fonts/fredoka-latin-600-normal.woff2", "fonts/nunito-latin-400-normal.woff2", "vendor/supabase.js", "img/logo.webp", "img/icon-192.png", "manifest.webmanifest"];

self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const isImg = /\.(png|jpe?g|webp|svg|ico|woff2)$/.test(url.pathname);
  if (isImg) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); return res; })));
    return;
  }
  e.respondWith(fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)); } return res; })
    .catch(() => caches.match(req).then(hit => hit || caches.match("index.html"))));
});
