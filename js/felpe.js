"use strict";
/* MicioShop · Felpe con la tua immagine (vetrina pubblica)
   Attiva quando settings.businessLine = "felpe". Prezzi, varianti, IVA e spedizione li decide il database;
   stampa e spedizione le fa Printful dopo che lo staff ha controllato l'ordine pagato. */
window.Felpe = (() => {
  const F = { cat: null, sel: {}, up: null, quote: null, track: {}, busy: false };
  const LSK = "ms_felpe_cart", LSO = "ms_felpe_ordini";
  const ce = c => eur(Number(c || 0) / 100);
  const cfg = () => (F.cat && F.cat.config) || {};
  const models = () => (F.cat && F.cat.models) || [];
  const designs = () => (F.cat && F.cat.designs) || [];
  const cart = () => LS.get(LSK, []);
  const setCart = c => { LS.set(LSK, c); badge(); };
  const badge = () => { const n = cart().reduce((s, l) => s + l.qty, 0); const b = $("#cartN"); if (b) b.textContent = n; };
  const imgUrl = p => p ? `${SUPABASE_URL}/storage/v1/object/public/felpe/${String(p).split("/").map(encodeURIComponent).join("/")}` : "";
  const STATUS = { ricevuto: "Ricevuto", da_approvare: "Controlliamo la tua immagine", pronto_stampa: "Pagato, pronto per la stampa", bozza_printful: "In preparazione per la stampa",
    in_produzione: "In stampa", spedito: "Spedito", consegnato: "Consegnato", annullato: "Annullato", problema: "Lo stiamo verificando" };
  const PAYST = { in_attesa: "In attesa di pagamento", pagato: "Pagato", parzialmente_rimborsato: "Rimborsato in parte", rimborsato: "Rimborsato" };

  /* ===== felpa disegnata (anteprima indicativa) ===== */
  const PRINT = { x: 140, y: 150, w: 120, h: 160 };
  function hoodie(hex, img, opts = {}) {
    const c = hex || "#1b1b1b", dark = luminance(c) < .45, line = dark ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.18)";
    const id = "h" + Math.random().toString(36).slice(2, 8);
    return `<svg class="fe-hoodie" viewBox="0 0 400 440" role="img" aria-label="${esc(opts.label || "Anteprima della felpa")}">
      <defs><clipPath id="${id}"><rect x="${PRINT.x}" y="${PRINT.y}" width="${PRINT.w}" height="${PRINT.h}"/></clipPath>
        <linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".14"/><stop offset=".25" stop-color="#000" stop-opacity="0"/><stop offset=".75" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient></defs>
      <ellipse cx="200" cy="428" rx="150" ry="8" fill="#000" opacity=".08"/>
      <path d="M128 104C150 96 170 92 200 92s50 4 72 12l46 20c16 8 24 22 28 40l24 154c2 12-4 20-16 22l-32 4c-10 1-16-4-18-14l-12-92v166c0 10-8 16-18 16H126c-10 0-18-6-18-16V238l-12 92c-2 10-8 15-18 14l-32-4c-12-2-18-10-16-22l24-154c4-18 12-32 28-40z" fill="${c}" stroke="${line}" stroke-width="2"/>
      <path d="M128 104C150 96 170 92 200 92s50 4 72 12l46 20c16 8 24 22 28 40l24 154c2 12-4 20-16 22l-32 4c-10 1-16-4-18-14l-12-92v166c0 10-8 16-18 16H126c-10 0-18-6-18-16V238l-12 92c-2 10-8 15-18 14l-32-4c-12-2-18-10-16-22l24-154c4-18 12-32 28-40z" fill="url(#${id}g)"/>
      <path d="M150 102c0-40 22-62 50-62s50 22 50 62c-12 12-28 18-50 18s-38-6-50-18z" fill="${c}" stroke="${line}" stroke-width="2"/>
      <path d="M168 100c2-26 16-38 32-38s30 12 32 38c-10 6-20 8-32 8s-22-2-32-8z" fill="#000" opacity=".22"/>
      <path d="M190 112l-4 58M210 112l4 58" stroke="${dark ? "#e9e6df" : "#3a3a3a"}" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      <path d="M150 334h100l12 50H138z" fill="none" stroke="${line}" stroke-width="2"/>
      <path d="M108 398h184v6c0 10-8 16-18 16H126c-10 0-18-6-18-16z" fill="#000" opacity=".1"/>
      <path d="M46 336l34 4M320 340l34-4" stroke="${line}" stroke-width="6"/>
      ${img ? `<g clip-path="url(#${id})"><image href="${esc(img)}" x="${PRINT.x}" y="${PRINT.y}" width="${PRINT.w}" height="${PRINT.h}" preserveAspectRatio="xMidYMin meet"/></g>` : ""}
      ${opts.area ? `<rect x="${PRINT.x}" y="${PRINT.y}" width="${PRINT.w}" height="${PRINT.h}" fill="none" stroke="${dark ? "#fff" : "#000"}" stroke-opacity=".35" stroke-dasharray="6 5"/>` : ""}
    </svg>`;
  }
  function luminance(hex) {
    const h = String(hex).replace("#", ""); const f = h.length === 3 ? h.split("").map(x => x + x).join("") : h.padEnd(6, "0");
    const [r, g, b] = [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) / 255);
    return .2126 * r + .7152 * g + .0722 * b;
  }

  /* ===== impostazione pagina ===== */
  function setup() {
    document.documentElement.dataset.line = "felpe";
    const nav = $(".top .nav");
    if (nav) nav.innerHTML = [["grafiche", "Grafiche"], ["crea", "Con la tua foto"], ["come", "Come funziona"], ["ordini", "I miei ordini"]].map(([k, l]) => `<a href="#/${k}" data-nav="${k}">${l}</a>`).join("");
    const m = $(".mnav");
    if (m) m.innerHTML = [["home", "", "Home", '<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'],
      ["grafiche", "grafiche", "Grafiche", '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M20 16l-5-5-9 9"/>'],
      ["crea", "crea", "La tua foto", '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'],
      ["carrello", "carrello", "Carrello", '<path d="M5 7h14l-1.4 10.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/>'],
      ["ordini", "ordini", "Ordini", '<path d="M3 7h13v10H3z"/><path d="M16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>']]
      .map(([k, h, l, d]) => `<a href="#/${h}" data-nav="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${l}</a>`).join("");
    const b = $(".brand b"); if (b) b.innerHTML = `<i>Micio<span>Shop</span></i><small>Felpe con la tua immagine</small>`;
    const mine = $(".minebtn"); if (mine) mine.setAttribute("href", "#/ordini");
    const acc = $("#acclink"); if (acc) acc.hidden = true;
    document.title = "MicioShop · Felpe con la tua immagine";
    const md = document.querySelector('meta[name="description"]'); if (md) md.content = "Felpe con cappuccio con le nostre grafiche o con la tua foto: stampate su richiesta e spedite a casa in tutta Italia. Prezzo con IVA e spedizione chiaro prima di ordinare.";
    badge();
    document.addEventListener("change", onChange);
    document.addEventListener("input", onInput);
  }
  function footer() {
    const st = S.settings, wa = digits(st.whatsapp), c = company();
    return `<div class="wrap">
      <div><a class="brand" href="#/"><img src="img/logo.webp" alt="" width="52" height="52"><b>Micio<span>Shop</span></b></a>
        <p class="muted" style="margin-top:10px;max-width:30em">Felpe con le nostre grafiche o con la tua foto, stampate su richiesta e spedite a casa in tutta Italia.</p></div>
      <div><b>Negozio</b><a href="#/grafiche">Grafiche</a><a href="#/crea">Con la tua foto</a><a href="#/come">Come funziona</a><a href="#/ordini">I miei ordini</a><a href="#/carrello">Carrello</a></div>
      <div><b>Contatti</b>${st.telefono ? `<a href="tel:${esc(digits(st.telefono))}">${esc(st.telefono)}</a>` : ""}${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ""}${st.email ? `<a href="mailto:${esc(st.email)}">${esc(st.email)}</a>` : ""}<a href="#/info">Condizioni di vendita</a><a href="#/privacy">Privacy</a><a href="#/cookie">Cookie</a><a href="#/staff">Area staff</a></div>
      <div class="legal">© ${new Date().getFullYear()} ${esc(c.name)}${c.piva ? ` · P.IVA ${esc(c.piva)}` : ""}${c.sede ? ` · ${esc(c.sede)}` : ""}${st.pec ? ` · PEC ${esc(st.pec)}` : ""}</div>
    </div>`;
  }

  async function load() { F.cat = await crpc("felpe_catalog"); }

  /* ===== router ===== */
  const TITLES = { home: "", grafiche: "Grafiche", felpa: "La felpa", crea: "Felpa con la tua foto", carrello: "Carrello", f: "Il tuo ordine", ordini: "I miei ordini", come: "Come funziona", info: "Condizioni di vendita", privacy: "Informativa privacy", cookie: "Cookie policy" };
  async function render(r, isNew) {
    const app = $("#app");
    const pages = { home: pHome, grafiche: pGrafiche, felpa: () => pFelpa(r.arg), crea: pCrea, carrello: pCarrello, f: () => pTrack(r.arg), ordini: pOrdini, come: pCome, info: pInfo, privacy: pPrivacy, cookie: pCookie };
    if (!pages[r.page]) { location.replace("#/"); return true; }
    if (!F.cat && ["home", "grafiche", "felpa", "crea", "carrello", "come"].includes(r.page)) {
      app.innerHTML = `<div class="loading"><span class="spin"></span> Un attimo…</div>`;
      try { await load(); } catch (e) { app.innerHTML = errBox(e); return true; }
    }
    if (isNew) F.sel = {};
    try { app.innerHTML = await pages[r.page](); } catch (e) { app.innerHTML = errBox(e); }
    if (r.page === "carrello") refreshQuote();
    if (isNew) { scrollTo(0, 0); document.title = (TITLES[r.page] ? TITLES[r.page] + " · " : "") + "MicioShop · Felpe con la tua immagine"; }
    return true;
  }
  const errBox = e => `<div class="wrap empty"><div class="big">🧵</div><h2>Non riusciamo a caricare la pagina</h2><p>${esc(errMsg(e))}</p><button class="btn btn-pri" onclick="location.reload()">Riprova</button></div>`;
  const head = (h, sub) => `<div class="fe-head"><div class="wrap"><h1>${h}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div></div>`;

  /* ===== home ===== */
  function pHome() {
    const mm = models(), dd = designs().slice(0, 6), m0 = mm[0], from = mm.length ? Math.min(...mm.map(m => m.price_cents)) : 0, c = cfg();
    const hexes = m0 ? m0.colors.map(x => x.hex) : ["#1b1b1b"];
    return `<section class="fe-hero"><div class="wrap">
        <div class="fe-hero-txt">
          <p class="fe-kicker">Stampate su richiesta · spedite in tutta Italia</p>
          <h1>Felpe con <em>la tua</em> immagine.</h1>
          <p class="fe-lead">Scegli una delle nostre grafiche o carica una tua foto: la stampiamo su una felpa con cappuccio e te la spediamo a casa.${from ? ` Da <b>${ce(from)}</b> IVA inclusa.` : ""}</p>
          <div class="fe-cta"><a class="btn fe-btn" href="#/crea">Crea con la tua foto</a><a class="btn btn-ghost" href="#/grafiche">Guarda le grafiche</a></div>
        </div>
        <div class="fe-hero-art">${hoodie(hexes[0] || "#1b1b1b", dd[0] ? imgUrl(dd[0].image_path) : "", { area: !dd[0] })}<div class="fe-swatches">${hexes.slice(0, 6).map(h => `<span style="background:${esc(h)}"></span>`).join("")}</div></div>
      </div></section>
      <section class="wrap fe-steps">
        <div><b>1</b><h3>Scegli</h3><p>Una grafica del negozio o la tua foto, poi colore e taglia.</p></div>
        <div><b>2</b><h3>Paghi con un link</h3><p>Controlliamo l'ordine e ti mandiamo il link per pagare. Prima non paghi nulla.</p></div>
        <div><b>3</b><h3>Stampiamo e spediamo</h3><p>La felpa viene stampata solo per te e arriva in ${esc(c.tempi || "pochi giorni")}.</p></div>
      </section>
      ${!mm.length ? `<section class="wrap"><div class="note">Stiamo preparando il catalogo: le felpe saranno ordinabili a breve. Scrivici per informazioni.</div></section>` : ""}
      ${dd.length ? `<section class="wrap"><div class="fe-sec"><h2>Le nostre grafiche</h2><a href="#/grafiche">Tutte →</a></div><div class="fe-grid">${dd.map(card).join("")}</div></section>` : ""}
      <section class="wrap fe-band">
        <div><h3>Prezzo chiaro</h3><p>IVA inclusa${c.spedizioneCent ? `, spedizione ${ce(c.spedizioneCent)}${c.gratisDaCent ? ` (gratis da ${ce(c.gratisDaCent)})` : ""}` : ""}. Lo vedi tutto prima di ordinare.</p></div>
        <div><h3>Stampa di qualità</h3><p>Stampa diretta su tessuto, fatta da Printful, laboratorio specializzato in stampa su richiesta.</p></div>
        <div><h3>La tua foto, controllata</h3><p>Prima della stampa guardiamo che la tua immagine sia nitida: se non lo è, te lo diciamo.</p></div>
      </section>`;
  }
  function card(d) {
    const m = models()[0]; if (!m) return "";
    const col = pickColor(m, d), price = m.price_cents + (d.extra_cents || 0);
    return `<a class="fe-card" href="#/felpa/${esc(d.id)}">${hoodie(col.hex, imgUrl(d.image_path), { label: d.title })}<div class="fe-card-b"><h3>${esc(d.title)}</h3><span>${models().length > 1 ? "da " : ""}${ce(price)}</span></div></a>`;
  }
  const pickColor = (m, d) => (d && d.colors && d.colors.length && m.colors.find(c => d.colors.includes(c.name))) || m.colors[0] || { name: "", hex: "#1b1b1b", sizes: [] };

  function pGrafiche() {
    const dd = designs(), tags = [...new Set(dd.flatMap(d => d.tags || []))], t = F.sel.tag || "";
    const list = t ? dd.filter(d => (d.tags || []).includes(t)) : dd;
    return `${head("Grafiche", "Scegli la grafica, poi colore e taglia. Vuoi qualcosa di tuo? <a href=\"#/crea\">Carica la tua foto</a>.")}
      <div class="wrap" style="padding-bottom:40px">
        ${tags.length ? `<div class="chips wrap" style="margin-bottom:14px">${chip("ftag", "", !t, "Tutte")}${tags.map(x => chip("ftag", x, t === x, cap(x))).join("")}</div>` : ""}
        ${list.length && models().length ? `<div class="fe-grid">${list.map(card).join("")}</div>` : `<div class="note">Le grafiche arrivano a breve. Intanto puoi <a href="#/crea">creare la tua felpa con una foto</a>.</div>`}
      </div>`;
  }
  const chip = (act, v, on, label) => `<button type="button" class="chip ${on ? "on" : ""}" data-act="${act}" data-v="${esc(v)}" aria-pressed="${on}">${esc(label)}</button>`;

  /* ===== scelta modello, colore, taglia ===== */
  function selFor(d) {
    const mm = models(); if (!mm.length) return null;
    const s = F.sel;
    let m = mm.find(x => x.id === s.model) || mm[0];
    let col = m.colors.find(c => c.name === s.color) || pickColor(m, d);
    let size = col.sizes.includes(s.size) ? s.size : "";
    F.sel = { ...s, model: m.id, color: col.name, size, qty: Math.max(1, Math.min(10, +s.qty || 1)) };
    return { m, col, size, qty: F.sel.qty };
  }
  function options(x, extra) {
    const mm = models();
    return `${mm.length > 1 ? `<div class="fe-opt"><span class="fe-lbl">Modello</span><div class="chips wrap">${mm.map(m => chip("fmodel", m.id, m.id === x.m.id, m.name)).join("")}</div></div>` : ""}
      ${x.m.description ? `<p class="small muted">${esc(x.m.description)}</p>` : ""}
      <div class="fe-opt"><span class="fe-lbl">Colore: <b>${esc(x.col.name)}</b></span><div class="fe-colors">${x.m.colors.map(c => `<button type="button" class="fe-sw ${c.name === x.col.name ? "on" : ""}" data-act="fcolor" data-v="${esc(c.name)}" style="--sw:${esc(c.hex)}" aria-label="${esc(c.name)}" aria-pressed="${c.name === x.col.name}"></button>`).join("")}</div></div>
      <div class="fe-opt"><span class="fe-lbl">Taglia</span><div class="chips wrap">${x.m.sizes.map(z => `<button type="button" class="chip ${z === x.size ? "on" : ""}" data-act="fsize" data-v="${esc(z)}" ${x.col.sizes.includes(z) ? "" : "disabled title=\"Non disponibile in questo colore\""}>${esc(z)}</button>`).join("")}</div>
        <a class="small" href="#/come" style="display:inline-block;margin-top:6px">Come scegliere la taglia</a></div>
      <div class="fe-opt fe-qty"><span class="fe-lbl">Quantità</span><div class="stepper"><button type="button" data-act="fqty" data-v="-1" aria-label="Meno">−</button><span>${x.qty}</span><button type="button" data-act="fqty" data-v="1" aria-label="Più">+</button></div></div>
      ${extra || ""}`;
  }
  function pFelpa(id) {
    const d = designs().find(x => x.id === id);
    if (!d) return `${head("Grafica non trovata")}<div class="wrap"><p><a href="#/grafiche">← Torna alle grafiche</a></p></div>`;
    const x = selFor(d); if (!x) return `${head(esc(d.title))}<div class="wrap"><div class="note">Le felpe saranno ordinabili a breve.</div></div>`;
    const unit = x.m.price_cents + (d.extra_cents || 0);
    return `<div class="wrap fe-prod">
      <div class="fe-prod-art">${hoodie(x.col.hex, imgUrl(d.image_path), { label: d.title })}<p class="tiny muted">Anteprima indicativa: posizione e proporzioni reali possono variare leggermente.</p></div>
      <div class="fe-prod-info">
        <p class="small"><a href="#/grafiche">← Grafiche</a></p>
        <h1>${esc(d.title)}</h1>
        ${d.description ? `<p>${esc(d.description)}</p>` : ""}
        <p class="fe-price">${ce(unit)} <small>IVA inclusa</small></p>
        ${options(x)}
        <button class="btn fe-btn btn-block" data-act="fadd" data-d="${esc(d.id)}" ${x.size ? "" : "disabled"}>${x.size ? `Aggiungi al carrello · ${ce(unit * x.qty)}` : "Scegli la taglia"}</button>
        <p class="small muted" style="margin-top:10px">Stampata su richiesta e spedita in ${esc(cfg().tempi || "pochi giorni")}. Spedizione ${ce(cfg().spedizioneCent)}.</p>
      </div></div>`;
  }

  /* ===== con la tua foto ===== */
  function quality(w, h) {
    const mp = cfg().minPx || { w: 1800, h: 2400 };
    const r = Math.min(w / mp.w, h / mp.h);
    if (r >= 1) return { ok: true, cls: "ok", t: "Ottima per la stampa" };
    if (r >= .5) return { ok: true, cls: "warn", t: "Accettabile: stampata grande potrebbe risultare un po' morbida" };
    return { ok: false, cls: "bad", t: `Troppo piccola (${w}×${h} pixel): servirebbe almeno ${Math.round(mp.w / 2)}×${Math.round(mp.h / 2)}. Prova con la foto originale, non quella ricevuta in chat.` };
  }
  function pCrea() {
    const x = selFor(null);
    if (!x) return `${head("Felpa con la tua foto")}<div class="wrap"><div class="note">Le felpe saranno ordinabili a breve.</div></div>`;
    const u = F.up, unit = x.m.price_cents + (cfg().personalizzazioneCent || 0);
    return `<div class="wrap fe-prod">
      <div class="fe-prod-art">${hoodie(x.col.hex, u ? u.thumb : "", { area: true, label: "Anteprima con la tua immagine" })}<p class="tiny muted">Anteprima indicativa. L'area tratteggiata è quella di stampa sul davanti.</p></div>
      <div class="fe-prod-info">
        <h1>La tua foto sulla felpa</h1>
        <p>Carica un'immagine (JPG o PNG, fino a 25 MB). Funzionano meglio foto nitide e disegni con sfondo trasparente.</p>
        <label class="fe-drop ${u ? "has" : ""}"><input type="file" id="fup" accept="image/png,image/jpeg" hidden>
          ${u ? `<img src="${esc(u.thumb)}" alt=""><span><b>${esc(u.name)}</b><br><span class="small">${u.w}×${u.h} pixel · tocca per cambiarla</span></span>` : `<span class="fe-drop-ico">＋</span><span><b>Scegli la tua immagine</b><br><span class="small muted">dal telefono o dal computer</span></span>`}
        </label>
        ${u ? `<p class="fe-q ${u.q.cls}">${esc(u.q.t)}</p>` : ""}
        <p class="fe-price">${ce(unit)} <small>IVA inclusa · personalizzazione compresa</small></p>
        ${options(x, `<label class="check" style="margin:12px 0"><input type="checkbox" id="frights" ${F.sel.rights ? "checked" : ""}> Dichiaro che l'immagine è mia o che ho il diritto di usarla, e che non contiene contenuti offensivi o marchi di altri.</label>`)}
        <button class="btn fe-btn btn-block" data-act="faddup" ${x.size && u && u.q.ok ? "" : "disabled"}>${!u ? "Carica prima l'immagine" : !u.q.ok ? "Immagine troppo piccola" : !x.size ? "Scegli la taglia" : `Aggiungi al carrello · ${ce(unit * x.qty)}`}</button>
        <p class="small muted" style="margin-top:10px">Prima della stampa controlliamo l'immagine: se non è stampabile ti scriviamo, e non paghi nulla finché non è tutto a posto.</p>
      </div></div>`;
  }
  async function onFile(file) {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) return toast("Usa un'immagine JPG o PNG", 1);
    if (file.size > 25 * 1024 * 1024) return toast("L'immagine supera 25 MB", 1);
    const url = URL.createObjectURL(file);
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; }).catch(() => null);
    if (!img) { URL.revokeObjectURL(url); return toast("Non riusciamo a leggere questa immagine", 1); }
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    const thumb = cv.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", .82);
    URL.revokeObjectURL(url);
    F.up = { file, name: file.name, w: img.naturalWidth, h: img.naturalHeight, q: quality(img.naturalWidth, img.naturalHeight), thumb: thumb.length < 450000 ? thumb : cv.toDataURL("image/jpeg", .7) };
    reRender();
  }

  /* ===== carrello e cassa ===== */
  const lineKey = l => [l.model_id, l.design_id || l.upload_path, l.color, l.size].join("|");
  function addLine(l) {
    const c = cart(), k = lineKey(l), ex = c.find(x => lineKey(x) === k);
    const max = cfg().maxPezzi || 10, tot = c.reduce((s, x) => s + x.qty, 0) + l.qty;
    if (tot > max) return toast(`Massimo ${max} felpe per ordine: per quantità maggiori scrivici`, 1), false;
    if (ex) ex.qty = Math.min(10, ex.qty + l.qty); else c.push(l);
    setCart(c); return true;
  }
  const itemsForServer = () => cart().map(l => ({ model_id: l.model_id, design_id: l.design_id || null, upload_path: l.upload_path || null, color: l.color, size: l.size, qty: l.qty }));
  async function refreshQuote() {
    const box = $("#fe_tot"); if (!box) return;
    if (!cart().length) { box.innerHTML = ""; return; }
    try { F.quote = await crpc("felpe_quote", { p_items: itemsForServer() }); box.innerHTML = totBox(F.quote); }
    catch (e) { box.innerHTML = `<div class="note bad">${esc(errMsg(e))}</div>`; }
  }
  const totBox = q => `<div class="fe-tot">
      <div><span>Felpe (${q.pieces})</span><span>${ce(q.subtotal_cents)}</span></div>
      <div><span>Spedizione</span><span>${q.shipping_cents ? ce(q.shipping_cents) : "gratis"}</span></div>
      <div class="big"><span>Totale</span><span>${ce(q.total_cents)}</span></div>
      <div class="small muted"><span>di cui IVA ${esc(q.vat_rate)}%</span><span>${ce(q.vat_cents)}</span></div>
      <div class="small muted"><span>Imponibile</span><span>${ce(q.net_cents)}</span></div></div>`;
  function pCarrello() {
    const c = cart(), mm = models(), dd = designs(), co = LS.get("ms_felpe_dati", {}), anyUp = c.some(l => l.upload_path);
    if (!c.length) return `${head("Carrello")}<div class="wrap empty"><div class="big">🧥</div><h2>Il carrello è vuoto</h2><p><a class="btn fe-btn" href="#/grafiche">Scegli una grafica</a> <a class="btn btn-ghost" href="#/crea">Usa la tua foto</a></p></div>`;
    const open = cfg().aperto !== false;
    return `${head("Carrello", "Controlla le felpe e scrivi dove spedirle. Non paghi adesso: ti mandiamo il link per pagare dopo aver controllato l'ordine.")}
      <div class="wrap fe-cart">
        <div>
          ${c.map((l, i) => { const m = mm.find(x => x.id === l.model_id), d = dd.find(x => x.id === l.design_id), col = m && m.colors.find(x => x.name === l.color);
            return `<div class="fe-line">${hoodie(col ? col.hex : "#1b1b1b", d ? imgUrl(d.image_path) : l.thumb || "", { label: l.title })}
              <div><b>${esc(l.title)}</b><div class="small muted">${esc(l.color)} · taglia ${esc(l.size)}${m ? "" : " · <span class=\"bad\">non più disponibile</span>"}</div>
                <div class="stepper sm"><button type="button" data-act="fcq" data-i="${i}" data-v="-1" aria-label="Meno">−</button><span>${l.qty}</span><button type="button" data-act="fcq" data-i="${i}" data-v="1" aria-label="Più">+</button></div></div>
              <button type="button" class="lnk" data-act="fcdel" data-i="${i}">Togli</button></div>`; }).join("")}
          <div id="fe_tot"><div class="loading"><span class="spin"></span></div></div>
        </div>
        <form class="card pad fe-form" id="fe_co" autocomplete="on">
          <h2>Dati e spedizione</h2>
          <label class="f"><span>Nome e cognome</span><input class="in" name="name" autocomplete="name" value="${esc(co.name || "")}" required></label>
          <div class="row"><label class="f"><span>Email</span><input class="in" name="email" type="email" autocomplete="email" value="${esc(co.email || "")}" required></label>
            <label class="f"><span>Cellulare</span><input class="in" name="phone" type="tel" autocomplete="tel" value="${esc(co.phone || "")}" required><small>Serve al corriere</small></label></div>
          <label class="f"><span>Indirizzo</span><input class="in" name="address1" autocomplete="address-line1" placeholder="Via e numero civico" value="${esc(co.address1 || "")}" required></label>
          <label class="f"><span>Interno, scala, presso (facoltativo)</span><input class="in" name="address2" autocomplete="address-line2" value="${esc(co.address2 || "")}"></label>
          <div class="row"><label class="f"><span>CAP</span><input class="in" name="zip" inputmode="numeric" maxlength="5" autocomplete="postal-code" value="${esc(co.zip || "")}" required></label>
            <label class="f" style="flex:2"><span>Città</span><input class="in" name="city" autocomplete="address-level2" value="${esc(co.city || "")}" required></label>
            <label class="f"><span>Provincia</span><input class="in" name="province" maxlength="2" placeholder="GE" style="text-transform:uppercase" value="${esc(co.province || "")}" required></label></div>
          <label class="f"><span>Note (facoltative)</span><input class="in" name="notes" maxlength="300" value=""></label>
          <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
          <label class="check"><input type="checkbox" name="remember" ${co.name ? "checked" : ""}> Ricorda i miei dati su questo dispositivo</label>
          ${anyUp ? `<label class="check"><input type="checkbox" name="declare_rights" required> Confermo di avere i diritti sulle immagini che ho caricato.</label>` : ""}
          <label class="check"><input type="checkbox" name="accept_terms" required> Accetto le <a href="#/info" target="_blank">condizioni di vendita</a>.</label>
          <label class="check"><input type="checkbox" name="accept_privacy" required> Ho letto l'<a href="#/privacy" target="_blank">informativa privacy</a>.</label>
          <label class="check"><input type="checkbox" name="accept_marketing"> Voglio ricevere novità e sconti via email (facoltativo).</label>
          ${open ? `<button class="btn fe-btn btn-block" data-act="forder">Invia l'ordine</button>` : `<div class="note warn">Gli ordini online sono momentaneamente chiusi. Scrivici per informazioni.</div>`}
          <p class="small muted" style="margin-top:8px">Dopo l'invio ti mandiamo il link per pagare. Stampiamo e spediamo solo dopo il pagamento.</p>
        </form>
      </div>`;
  }
  async function placeOrder(btn) {
    const f = $("#fe_co"); if (!f) return;
    if (!f.reportValidity()) return;
    const v = Object.fromEntries(new FormData(f)), bool = k => !!f.elements[k] && f.elements[k].checked;
    const p = { ...v, province: String(v.province || "").toUpperCase(), accept_terms: bool("accept_terms"), accept_privacy: bool("accept_privacy"), accept_marketing: bool("accept_marketing"),
      declare_rights: bool("declare_rights"), items: itemsForServer() };
    delete p.remember;
    btn.disabled = true; btn.innerHTML = `<span class="spin"></span> Invio…`;
    try {
      const r = await crpc("felpe_order_create", { p });
      if (bool("remember")) LS.set("ms_felpe_dati", { name: v.name, email: v.email, phone: v.phone, address1: v.address1, address2: v.address2, zip: v.zip, city: v.city, province: p.province });
      else LS.set("ms_felpe_dati", {});
      const o = LS.get(LSO, []); o.unshift(r.token); LS.set(LSO, [...new Set(o)].slice(0, 40));
      setCart([]); location.hash = "#/f/" + r.token; toast("Ordine inviato: grazie!");
    } catch (e) { toast(errMsg(e), 1); btn.disabled = false; btn.textContent = "Invia l'ordine"; }
  }

  /* ===== stato ordine ===== */
  const FLOW = ["ricevuto", "pagato", "in_produzione", "spedito", "consegnato"];
  function step(o) {
    if (["spedito", "consegnato"].includes(o.status)) return FLOW.indexOf(o.status);
    if (["in_produzione", "bozza_printful"].includes(o.status)) return 2;
    if (o.payment_status === "pagato") return 1;
    return 0;
  }
  async function pTrack(token) {
    let o; try { o = await crpc("felpe_track", { p_token: token }); } catch (e) { return `${head("Ordine non trovato")}<div class="wrap"><div class="note bad">${esc(errMsg(e))}</div></div>`; }
    const o2 = LS.get(LSO, []); if (!o2.includes(token)) { o2.unshift(token); LS.set(LSO, o2.slice(0, 40)); }
    const s = step(o), stop = ["annullato", "problema"].includes(o.status);
    const labels = ["Ricevuto", "Pagato", "In stampa", "Spedito", "Consegnato"];
    const refused = o.items.filter(i => i.custom && i.upload_ok === false);
    return `${head(`Ordine ${esc(o.code)}`, `${STATUS[o.status] || o.status} · ${PAYST[o.payment_status] || ""}`)}
      <div class="wrap" style="max-width:860px;padding-bottom:40px">
        ${stop ? `<div class="note ${o.status === "annullato" ? "bad" : "warn"}">${o.status === "annullato" ? `Ordine annullato${o.cancel_reason ? `: ${esc(o.cancel_reason)}` : ""}.` : "C'è un intoppo con la stampa o la spedizione: lo stiamo verificando e ti scriviamo noi."}</div>`
          : `<ol class="fe-flow">${labels.map((l, i) => `<li class="${i < s ? "done" : i === s ? "now" : ""}"><span></span>${l}</li>`).join("")}</ol>`}
        ${o.status === "da_approvare" && !refused.length ? `<div class="note">Stiamo controllando che la tua immagine sia stampabile. Poi ti mandiamo il link per pagare.</div>` : ""}
        ${refused.length ? `<div class="note warn"><b>La tua immagine non è stampabile così:</b> ${refused.map(i => esc(i.upload_note || "")).join(" · ")}. Rispondi alla nostra email o scrivici su WhatsApp con una versione migliore.</div>` : ""}
        ${o.pay_link ? `<div class="card pad fe-pay"><div><b>Da pagare: ${ce(o.total_cents)}</b><div class="small muted">Pagamento sicuro tramite link. Appena risulta pagato mandiamo in stampa.</div></div><a class="btn fe-btn" href="${esc(o.pay_link)}" target="_blank" rel="noopener">Paga ora</a></div>`
          : o.payment_status === "in_attesa" && !stop && o.status !== "da_approvare" ? `<div class="note">Ti mandiamo a breve il link per pagare (lo trovi anche qui).</div>` : ""}
        ${o.tracking_url ? `<div class="card pad fe-pay"><div><b>Spedito${o.carrier ? ` con ${esc(o.carrier)}` : ""}</b><div class="small muted">${o.tracking_number ? `Numero ${esc(o.tracking_number)}` : ""}</div></div><a class="btn btn-ghost" href="${esc(o.tracking_url)}" target="_blank" rel="noopener">Segui la spedizione</a></div>` : ""}
        <div class="card pad" style="margin-top:14px">
          ${o.items.map(i => `<div class="fe-tline"><div>${esc(i.title)}<div class="small muted">${esc(i.color)} · ${esc(i.size)} · ${i.qty} pz</div></div><b>${ce(i.gross_cents)}</b></div>`).join("")}
          ${totBox({ pieces: o.items.reduce((s, i) => s + i.qty, 0), subtotal_cents: o.subtotal_cents, shipping_cents: o.shipping_cents, total_cents: o.total_cents, vat_rate: o.vat_rate, vat_cents: o.vat_cents, net_cents: o.net_cents })}
          <p class="small muted">Spedizione a ${esc(o.ship.name)}, ${esc(o.ship.zip)} ${esc(o.ship.city)} (${esc(o.ship.province)}) · tempi indicativi: ${esc(o.tempi || "")}.</p>
        </div>
        <p class="small muted" style="margin-top:12px">Conserva questo link per seguire l'ordine. Domande? Scrivici citando il codice ${esc(o.code)}.</p>
      </div>`;
  }
  async function pOrdini() {
    const toks = LS.get(LSO, []);
    if (!toks.length) return `${head("I miei ordini")}<div class="wrap empty"><div class="big">📦</div><h2>Nessun ordine su questo dispositivo</h2><p>Gli ordini fatti da qui compaiono in questa pagina. Hai il link dell'email? Aprilo per vedere lo stato.</p></div>`;
    const rows = await Promise.all(toks.slice(0, 20).map(t => crpc("felpe_track", { p_token: t }).then(o => ({ t, o })).catch(() => null)));
    return `${head("I miei ordini", "Ordini fatti da questo dispositivo.")}<div class="wrap" style="max-width:760px;padding-bottom:40px">${rows.filter(Boolean).map(({ t, o }) =>
      `<a class="card pad fe-ord" href="#/f/${esc(t)}"><div><b>${esc(o.code)}</b><div class="small muted">${fmtDT(o.created_at)} · ${o.items.reduce((s, i) => s + i.qty, 0)} felpe</div></div><div style="text-align:right"><b>${ce(o.total_cents)}</b><div class="small">${esc(STATUS[o.status] || o.status)}</div></div></a>`).join("")}</div>`;
  }

  /* ===== informazioni ===== */
  function pCome() {
    const c = cfg();
    return `${head("Come funziona", "Dalla grafica alla tua porta, senza sorprese.")}
      <div class="wrap" style="max-width:820px;padding-bottom:40px"><div class="card pad doc">
        <h2>1. Scegli la felpa</h2><p>Una grafica del negozio oppure una tua immagine. Poi colore e taglia. Il prezzo che vedi comprende IVA e personalizzazione; la spedizione è ${c.spedizioneCent ? ce(c.spedizioneCent) : "indicata nel carrello"}${c.gratisDaCent ? `, gratis da ${ce(c.gratisDaCent)}` : ""}.</p>
        <h2>2. Ci mandi l'ordine</h2><p>Non paghi subito. Se hai caricato una tua immagine la controlliamo (nitidezza, dimensioni, contenuto). Poi ti mandiamo per email il link per pagare: lo trovi anche nella pagina dell'ordine.</p>
        <h2>3. Stampiamo e spediamo</h2><p>Dopo il pagamento la felpa viene stampata solo per te da Printful, laboratorio specializzato in stampa su richiesta, e spedita con corriere all'indirizzo che hai indicato. Tempi indicativi: <b>${esc(c.tempi || "7–12 giorni lavorativi")}</b>. Quando parte ricevi il numero per seguirla.</p>
        <h2>La taglia giusta</h2><p>Le felpe hanno vestibilità unisex. Il modo più sicuro: misura in piano una felpa che ti sta bene (da ascella ad ascella e lunghezza) e confrontala con le misure indicate nella scheda del modello. Se sei tra due taglie, scegli la più grande per una vestibilità comoda. Dubbi? Scrivici prima di ordinare.</p>
        <h2>La tua immagine</h2><ul><li>Formati JPG o PNG, fino a 25 MB.</li><li>Più è grande, meglio è: l'ideale è almeno ${esc((c.minPx || {}).w || 1800)}×${esc((c.minPx || {}).h || 2400)} pixel. Le foto ricevute in chat sono spesso compresse: usa l'originale.</li><li>Per disegni e scritte, un PNG con sfondo trasparente dà il risultato migliore.</li><li>Puoi caricare solo immagini tue o che hai il diritto di usare: niente marchi, personaggi o foto di altri senza permesso.</li></ul>
        <h2>Cura</h2><p>Lava al rovescio in acqua fredda, niente asciugatrice e non stirare sulla stampa.</p>
      </div></div>`;
  }
  function pInfo() {
    const c = company(), st = S.settings, f = cfg();
    return `${head("Condizioni di vendita", "Felpe stampate su richiesta.")}
      <div class="wrap" style="max-width:820px;padding-bottom:40px"><div class="note warn" style="margin-bottom:12px">Bozza da far verificare da un consulente prima dell'avvio delle vendite.</div><div class="card pad doc">
        <h2>1. Venditore</h2><p><b>${esc(c.name)}</b>${c.sede ? `, ${esc(c.sede)}` : ""}${c.piva ? `, P.IVA ${esc(c.piva)}` : ""}. Email ${esc(st.email || c.mail)}${st.pec ? `, PEC ${esc(st.pec)}` : ""}.</p>
        <h2>2. Prodotti</h2><p>Felpe stampate su richiesta con grafiche del negozio o con un'immagine fornita dal cliente. Le anteprime sul sito sono indicative: colori e posizione della stampa possono variare leggermente rispetto allo schermo.</p>
        <h2>3. Prezzi e pagamento</h2><p>I prezzi sono in euro e comprendono l'IVA (${esc(f.ivaRate || 22)}%). La spedizione è indicata nel carrello prima dell'ordine. L'ordine si paga in anticipo tramite il link che inviamo dopo averlo controllato; il contratto si conclude con il pagamento. Se non paghi, l'ordine non viene stampato e decade.</p>
        <h2>4. Produzione e spedizione</h2><p>La stampa e la spedizione sono affidate al nostro partner Printful. Tempi indicativi: ${esc(f.tempi || "7–12 giorni lavorativi")} dal pagamento, per spedizioni in Italia. Ricevi il numero di tracciamento quando il pacco parte.</p>
        <h2>5. Immagini del cliente</h2><p>Caricando un'immagine dichiari di esserne l'autore o di avere il diritto di usarla e che non lede diritti di terzi (diritto d'autore, marchi, immagine delle persone). Possiamo rifiutare immagini non stampabili o con contenuti illeciti, offensivi o protetti: in quel caso ti avvisiamo e, se hai già pagato, ti rimborsiamo.</p>
        <h2>6. Diritto di recesso</h2><p><b>Felpe con la tua immagine:</b> sono beni confezionati su misura e chiaramente personalizzati, quindi il diritto di recesso è escluso (art. 59, comma 1, lettera c, Codice del Consumo).</p>
        <p><b>Felpe con le nostre grafiche:</b> hai 14 giorni dalla consegna per recedere, scrivendoci a ${esc(st.email || c.mail)}. La felpa va restituita non indossata, non lavata e integra entro 14 giorni dalla comunicazione; le spese di restituzione sono a tuo carico. Rimborsiamo entro 14 giorni dal ricevimento della felpa, con lo stesso mezzo di pagamento.</p>
        <h2>7. Difetti e garanzia</h2><p>Si applica la garanzia legale di conformità (articoli 128 e seguenti del Codice del Consumo). Se la felpa arriva difettosa, con un errore di stampa o diversa da quella ordinata, scrivici entro 30 giorni dalla consegna con una foto: la ristampiamo gratuitamente o ti rimborsiamo. Non sono difetti le piccole differenze di colore rispetto allo schermo e le variazioni di posizione della stampa entro pochi centimetri.</p>
        <h2>8. Reclami e controversie</h2><p>Per reclami scrivi a ${esc(st.email || c.mail)}. Puoi anche usare la piattaforma europea per la risoluzione delle controversie online. Foro del consumatore secondo la legge italiana.</p>
      </div></div>`;
  }
  function pPrivacy() {
    const c = company(), st = S.settings, mail = `<a href="mailto:${esc(st.emailPrivacy || c.mail)}">${esc(st.emailPrivacy || c.mail)}</a>`;
    return `${head("Informativa privacy", "Ai sensi degli articoli 13 e 14 del Regolamento (UE) 2016/679 (GDPR). Ultimo aggiornamento: 25 novembre 2026.")}
      <div class="wrap" style="max-width:820px;padding-bottom:40px"><div class="note warn" style="margin-bottom:12px">Bozza da validare con un consulente privacy prima dell'avvio delle vendite.</div><div class="card pad doc">
        <h2>1. Titolare del trattamento</h2><p><b>${esc(c.name)}</b>${c.sede ? `<br>Sede: ${esc(c.sede)}` : ""}${c.piva ? `<br>P.IVA ${esc(c.piva)}` : ""}<br>Email: ${mail}${st.pec ? `<br>PEC: ${esc(st.pec)}` : ""}</p>
        <h2>2. Quali dati trattiamo</h2><ul>
          <li><b>Dati per l'ordine e la spedizione:</b> nome e cognome, email, cellulare, indirizzo di consegna, note.</li>
          <li><b>Immagini che carichi</b> per personalizzare la felpa.</li>
          <li><b>Dati dell'ordine e del pagamento:</b> felpe scelte, importi, stato, riferimento del pagamento (non vediamo né conserviamo i dati della tua carta).</li>
          <li><b>Dati tecnici:</b> indirizzo IP e informazioni del browser nei registri tecnici dei fornitori che ospitano sito e database.</li>
          <li><b>Comunicazioni</b> che ci invii per email, telefono o WhatsApp.</li></ul>
        <h2>3. Perché e su quale base</h2><ol class="lett" type="a">
          <li><b>Gestire l'ordine:</b> controllare le immagini, inviarti il link di pagamento, far stampare e spedire la felpa, darti assistenza. Base: <b>contratto</b> (art. 6.1.b).</li>
          <li><b>Obblighi di legge</b> fiscali e contabili. Base: <b>obbligo di legge</b> (art. 6.1.c).</li>
          <li><b>Sicurezza</b> del sito, prevenzione di abusi e gestione di contestazioni. Base: <b>legittimo interesse</b> (art. 6.1.f).</li>
          <li><b>Novità e sconti via email</b>, solo se spunti la casella. Base: <b>consenso</b> (art. 6.1.a), revocabile in ogni momento.</li></ol>
        <p>Nome, email, cellulare e indirizzo sono necessari per spedire: senza non possiamo accettare l'ordine.</p>
        <h2>4. A chi li comunichiamo</h2><ul>
          <li><b>Printful</b> (Printful Latvia AS e società del gruppo Printful, anche negli Stati Uniti), che stampa e spedisce la felpa: riceve nome, indirizzo, telefono, email, le felpe ordinate e l'immagine da stampare. Agisce come responsabile del trattamento.</li>
          <li><b>Corrieri</b> incaricati da Printful per la consegna.</li>
          <li>Il <b>gestore del link di pagamento</b>, che tratta i dati del pagamento come titolare autonomo secondo la propria informativa.</li>
          <li>Fornitori tecnici nominati responsabili (art. 28): Supabase (database e archivio immagini), GitHub (pubblicazione del sito); il nostro consulente fiscale.</li>
          <li>Autorità pubbliche, solo se previsto dalla legge.</li></ul>
        <p>I dati non vengono venduti né diffusi.</p>
        <h2>5. Trasferimenti fuori dall'UE</h2><p>Alcuni fornitori (Printful, GitHub, Supabase) possono trattare dati negli Stati Uniti o nel Regno Unito, con le garanzie degli articoli 44 e seguenti del GDPR (decisioni di adeguatezza, incluso il Data Privacy Framework UE-USA, o clausole contrattuali tipo).</p>
        <h2>6. Per quanto tempo</h2><ul>
          <li>Ordini e documenti contabili: 10 anni (art. 2220 Codice civile).</li>
          <li>Immagini caricate: fino a 90 giorni dopo la consegna, per gestire eventuali ristampe; poi le cancelliamo. Le immagini caricate senza completare l'ordine vengono cancellate periodicamente.</li>
          <li>Email per novità e sconti: finché non revochi il consenso, e comunque non oltre 24 mesi dall'ultimo acquisto.</li>
          <li>Dati salvati sul tuo dispositivo (carrello, «ricorda i miei dati»): finché non li cancelli. Vedi la <a href="#/cookie">cookie policy</a>.</li></ul>
        <h2>7. I tuoi diritti</h2><p>Puoi chiedere accesso, rettifica, cancellazione, limitazione, portabilità e opporti al trattamento (articoli 15-21 GDPR) scrivendo a ${mail}; rispondiamo entro 30 giorni. Puoi presentare reclamo al <b>Garante per la protezione dei dati personali</b> (<a href="https://www.garanteprivacy.it" target="_blank" rel="noopener">www.garanteprivacy.it</a>).</p>
        <h2>8. Minori</h2><p>Gli ordini sono riservati a persone maggiorenni.</p>
      </div></div>`;
  }
  function pCookie() {
    const c = company();
    const items = [["ms_felpe_cart", "Felpe nel carrello (anche l'anteprima ridotta della tua immagine)", "Finché svuoti il carrello o ordini"], ["ms_felpe_ordini", "Link agli ordini fatti da questo dispositivo", "Finché li cancelli"],
      ["ms_felpe_dati", "Dati di spedizione, solo se scegli «Ricorda i miei dati»", "Finché togli la spunta"], ["ms_cookie", "La tua scelta su questo avviso", "12 mesi"], ["sb-…", "Accesso all'area staff (solo per il personale)", "Fino all'uscita"]];
    return `${head("Cookie policy", "Ultimo aggiornamento: 25 novembre 2026.")}
      <div class="wrap" style="max-width:820px;padding-bottom:40px"><div class="card pad doc">
        <p>Il sito di <b>${esc(c.name)}</b> usa <b>solo strumenti tecnici</b>, necessari a farlo funzionare. Non usiamo cookie di profilazione, statistica o pubblicità e il sito non carica servizi di terze parti (anche i caratteri sono ospitati da noi). Per questi strumenti tecnici non serve il consenso (art. 122 del Codice privacy).</p>
        <h2>Cosa salviamo sul tuo dispositivo</h2>
        <table class="tbl"><thead><tr><th>Nome</th><th>A cosa serve</th><th>Durata</th></tr></thead><tbody>${items.map(([k, a, d]) => `<tr><td><code>${esc(k)}</code></td><td>${esc(a)}</td><td>${esc(d)}</td></tr>`).join("")}</tbody></table>
        <p>Puoi cancellare tutto dalle impostazioni del browser o con il pulsante 🍪 in basso. Il pagamento avviene sul sito del gestore del link, che applica la propria cookie policy.</p>
      </div></div>`;
  }

  /* ===== azioni ===== */
  const reRender = () => render(route(), false);
  const ACT = {
    ftag: el => { F.sel.tag = el.dataset.v; reRender(); },
    fmodel: el => { F.sel.model = el.dataset.v; reRender(); },
    fcolor: el => { F.sel.color = el.dataset.v; reRender(); },
    fsize: el => { F.sel.size = el.dataset.v; reRender(); },
    fqty: el => { F.sel.qty = Math.max(1, Math.min(10, (F.sel.qty || 1) + +el.dataset.v)); reRender(); },
    fadd: el => {
      const d = designs().find(x => x.id === el.dataset.d), x = selFor(d); if (!d || !x || !x.size) return;
      if (addLine({ model_id: x.m.id, design_id: d.id, color: x.col.name, size: x.size, qty: x.qty, title: `${x.m.name} · ${d.title}` })) { toast("Aggiunta al carrello"); el.outerHTML = `<a class="btn fe-btn btn-block" href="#/carrello">Vai al carrello →</a>`; }
    },
    faddup: async el => {
      const x = selFor(null), u = F.up; if (!x || !x.size || !u || !u.q.ok) return;
      if (!$("#frights") || !$("#frights").checked) return toast("Conferma di avere i diritti sull'immagine", 1);
      el.disabled = true; el.innerHTML = `<span class="spin"></span> Carico l'immagine…`;
      const ext = u.file.type === "image/png" ? "png" : "jpg";
      const rnd = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "");
      const path = `up/${rnd}.${ext}`;
      const { error } = await sbc.storage.from("felpe-clienti").upload(path, u.file, { contentType: u.file.type, upsert: false });
      if (error) { el.disabled = false; el.textContent = "Riprova"; return toast("Caricamento non riuscito: " + errMsg(error), 1); }
      if (addLine({ model_id: x.m.id, upload_path: path, color: x.col.name, size: x.size, qty: x.qty, title: `${x.m.name} · con la tua immagine`, thumb: u.thumb })) {
        F.up = null; F.sel.rights = false; toast("Aggiunta al carrello"); location.hash = "#/carrello";
      } else { el.disabled = false; el.textContent = "Aggiungi al carrello"; }
    },
    fcq: el => { const c = cart(), l = c[+el.dataset.i]; if (!l) return; const n = l.qty + +el.dataset.v, tot = c.reduce((s, x) => s + x.qty, 0) + +el.dataset.v;
      if (+el.dataset.v > 0 && tot > (cfg().maxPezzi || 10)) return toast(`Massimo ${cfg().maxPezzi || 10} felpe per ordine`, 1);
      if (n < 1) c.splice(+el.dataset.i, 1); else l.qty = Math.min(10, n); setCart(c); reRender(); },
    fcdel: el => { const c = cart(); c.splice(+el.dataset.i, 1); setCart(c); reRender(); },
    forder: el => placeOrder(el)
  };
  function onChange(e) {
    if (e.target.id === "fup") onFile(e.target.files && e.target.files[0]);
    if (e.target.id === "frights") F.sel.rights = e.target.checked;
  }
  function onInput(e) { if (e.target.name === "province" && e.target.closest("#fe_co")) e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ""); }

  return { render, setup, footer, ACT, load, badge, hoodie, F };
})();
