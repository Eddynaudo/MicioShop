"use strict";
/* MicioShop · negozio (catalogo, carrello, cassa, abbonamenti, i miei ordini)
   Database: Supabase, progetto "MicioShop". La chiave qui sotto è quella pubblica (anon):
   cosa si può leggere e scrivere lo decidono le regole del database, non il browser. */
const SUPABASE_URL = "https://bttchebcnkbohqhiqyyf.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM";
const STAFF_DOMAIN = "micioshop.app";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});
/* Account dei clienti: sessione separata da quella dello staff, ricordata sul telefono */
const sbc = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: window.localStorage, storageKey: "ms-cliente", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

/* ===== utilità ===== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = n => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(Number(n || 0));
const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const DAYS = ["", "lun", "mar", "mer", "gio", "ven", "sab", "dom"];
const DAYS_LONG = ["", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
const parseDate = s => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
const fmtDate = (s, o = { weekday: "long", day: "numeric", month: "long" }) => s ? parseDate(s).toLocaleDateString("it-IT", o) : "";
const fmtDT = s => s ? new Date(s).toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const todayRome = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const digits = s => String(s || "").replace(/\D/g, "");
const cap = s => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* spazio pieno o navigazione privata */ } }
};
function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e);
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return "Connessione assente: controlla internet e riprova";
  return m;
}
async function rpc(fn, args) { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw new Error(errMsg(error)); return data; }
async function crpc(fn, args) { const { data, error } = await sbc.rpc(fn, args || {}); if (error) throw new Error(errMsg(error)); return data; }
function ok(r) { if (r.error) throw new Error(errMsg(r.error)); return r.data; }
let toastT;
function toast(msg, bad) {
  let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.className = "toast" + (bad ? " bad" : ""); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, bad ? 5000 : 2600);
}
function modal(html, opts = {}) {
  closeModal();
  const ov = document.createElement("div"); ov.className = "ov"; ov.id = "ov";
  ov.innerHTML = `<div class="modal ${opts.wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div>`;
  ov.addEventListener("click", e => { if (e.target === ov) closeModal(); });
  document.body.appendChild(ov); document.body.style.overflow = "hidden";
  const f = ov.querySelector("input,textarea,select,button:not(.x)"); if (f && !opts.noFocus) setTimeout(() => f.focus(), 50);
  return ov.firstElementChild;
}
function closeModal() { const o = $("#ov"); if (o) o.remove(); document.body.style.overflow = ""; }
addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });
const mh = (title, sub) => `<div class="mh"><div><h2 style="margin:0">${title}</h2>${sub ? `<div class="muted small">${sub}</div>` : ""}</div><button class="x" data-act="close" aria-label="Chiudi">×</button></div>`;
function ask(title, { label = "", placeholder = "", required = 0, okText = "Conferma", danger = false, textarea = true } = {}) {
  return new Promise(res => {
    const m = modal(`${mh(esc(title))}<label class="f"><span>${esc(label)}</span>${textarea
      ? `<textarea class="in" id="askv" placeholder="${esc(placeholder)}"></textarea>`
      : `<input class="in" id="askv" placeholder="${esc(placeholder)}">`}</label>
      <div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" data-act="close" style="flex:0">Indietro</button>
      <button class="btn ${danger ? "btn-bad" : "btn-pri"}" id="askok" style="flex:0">${esc(okText)}</button></div>`);
    $("#askok", m).onclick = () => { const v = $("#askv", m).value.trim(); if (v.length < required) { toast(`Scrivi almeno ${required} caratteri`, 1); return; } closeModal(); res(v); };
    const obs = new MutationObserver(() => { if (!document.body.contains(m)) { obs.disconnect(); res(null); } });
    obs.observe(document.body, { childList: true });
  });
}

/* ===== catalogo e illustrazioni ===== */
const CATS = { umido: "Umido", secco: "Crocchette", lettiera: "Lettiere", snack: "Snack", accessori: "Accessori" };
const CAT_ORDER = ["umido", "secco", "lettiera", "snack", "accessori"];
const STATUS = { nuovo: "Ricevuto", confermato: "Confermato", in_consegna: "In consegna", consegnato: "Consegnato", annullato: "Annullato", rimborsato: "Rimborsato" };
const SUBST = { attivo: "Attivo", in_pausa: "In pausa", annullato: "Annullato" };
const PAY = { carta_online: "Carta", alla_consegna: "Alla consegna", link_pagamento: "Link di pagamento" };
const PAYST = { pagato: "Pagato", da_incassare: "Da incassare", incassato: "Incassato", rimborsato: "Rimborsato", in_attesa: "In attesa di pagamento" };
const ART = {
  umido: ["#fde8f3", "#c66be0", "#9b3fbb"], secco: ["#e6f0ff", "#0b4fb3", "#5bd8e6"], dieta: ["#e4f6ee", "#1d8a4e", "#9be0bd"],
  lettiera: ["#f3efe4", "#8a7a5c", "#e3d8bf"], snack: ["#fbfdc9", "#c66be0", "#eef500"], accessori: ["#f5eafa", "#0b4fb3", "#c66be0"]
};
function petMark(dog, x, y, fill) {
  return dog
    ? `<g transform="translate(${x} ${y})" fill="${fill}"><ellipse cx="-11" cy="-2" rx="6" ry="11" transform="rotate(18 -11 -2)"/><ellipse cx="11" cy="-2" rx="6" ry="11" transform="rotate(-18 11 -2)"/><circle cx="0" cy="2" r="12"/><circle cx="0" cy="7" r="3" fill="#fff"/></g>`
    : `<g transform="translate(${x} ${y})" fill="${fill}"><path d="M-13 10 V-6 L-12 -16 L-4 -8 H4 L12 -16 L13 -6 V10 Q0 18 -13 10z"/><circle cx="-5" cy="1" r="2.2" fill="#7ad36b"/><circle cx="5" cy="1" r="2.2" fill="#7ad36b"/></g>`;
}
function art(p, alt = "") {
  if (p.image_url) return `<img src="${esc(p.image_url)}" alt="${esc(alt)}" loading="lazy">`;
  const [bg, a, b] = ART[p.category] || ART.secco, dog = p.species === "cane", ink = "#141218";
  const size = esc(p.size || ""), lab = `<text x="100" y="${p.category === "umido" ? 128 : 150}" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="600" font-size="15" fill="${ink}">${size}</text>`;
  let body;
  if (p.category === "secco" || p.category === "dieta") {
    body = `<path d="M56 54h88l10 20v92a12 12 0 0 1-12 12H58a12 12 0 0 1-12-12V74z" fill="${a}"/><rect x="54" y="44" width="92" height="14" rx="4" fill="${b}"/>
      <rect x="64" y="86" width="72" height="76" rx="14" fill="#fff"/>${petMark(dog, 100, 112, ink)}${lab}
      ${p.category === "dieta" ? `<g fill="${a}"><rect x="128" y="64" width="10" height="26" rx="3"/><rect x="120" y="72" width="26" height="10" rx="3"/></g>` : ""}`;
  } else if (p.category === "umido") {
    body = `<rect x="52" y="78" width="96" height="76" rx="12" fill="${a}"/><ellipse cx="100" cy="78" rx="48" ry="12" fill="${b}"/><ellipse cx="100" cy="76" rx="38" ry="7" fill="#fff" opacity=".35"/>
      <rect x="52" y="98" width="96" height="40" fill="#fff"/>${petMark(dog, 70, 118, ink)}<text x="118" y="123" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="600" font-size="12" fill="${ink}">${size}</text>`;
  } else if (p.category === "lettiera") {
    body = `<path d="M50 70h100l-10 100H60z" fill="${a}"/><rect x="44" y="58" width="112" height="18" rx="6" fill="${b}"/><path d="M80 58q20-26 40 0" stroke="${b}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <rect x="66" y="100" width="68" height="64" rx="12" fill="#fff"/>${petMark(dog, 100, 122, ink)}${lab.replace('y="150"', 'y="156"')}`;
  } else if (p.category === "snack") {
    body = `<path d="M60 56h80q8 0 8 8v100q0 10-10 10H62q-10 0-10-10V64q0-8 8-8z" fill="${b}"/><rect x="52" y="56" width="96" height="16" rx="6" fill="${a}"/>
      <path d="M78 112q22-26 44 0q-22 26-44 0z" fill="${a}"/><path d="M122 112l12-10v20z" fill="${a}"/><circle cx="90" cy="108" r="3" fill="#fff"/>${lab}`;
  } else {
    body = `<circle cx="100" cy="104" r="46" fill="${a}"/><g stroke="${b}" stroke-width="5" fill="none" stroke-linecap="round"><path d="M62 84q38 10 72 54"/><path d="M58 108q42 2 82-26"/><path d="M80 146q10-40 46-80"/></g>
      <path d="M140 140q26 6 24 30" stroke="${a}" stroke-width="5" fill="none" stroke-linecap="round"/>${size ? lab.replace('y="150"', 'y="178"') : ""}`;
  }
  return `<svg viewBox="0 0 200 200" role="img" aria-label="${esc(alt || p.name)}"><rect width="200" height="200" fill="${bg}"/>${body}</svg>`;
}

/* ===== stato ===== */
const S = {
  settings: {}, products: [], byId: {}, ready: false,
  cart: LS.get("ms_cart", []), sub: LS.get("ms_sub", { on: false, weeks: 4 }),
  coupon: null, me: LS.get("ms_me", null), dates: {},
  filt: { gatto: { cat: "", tag: "", q: "" }, cane: { cat: "", tag: "", q: "" } },
  co: null, phoneOrder: sessionStorage.getItem("ms_phone") === "1", lastHash: null, installEvt: null, cust: null, custLoaded: false, recovery: false
};
const tokens = k => LS.get(k, []);
const addToken = (k, t) => { const a = tokens(k); if (!a.includes(t)) { a.unshift(t); LS.set(k, a.slice(0, 60)); } };

async function loadCatalog() {
  const [st, pr] = await Promise.all([
    sb.from("settings").select("data").eq("id", 1).maybeSingle(),
    sb.from("products").select("*").order("sort").order("name")
  ]);
  S.settings = ok(st)?.data || {};
  S.products = (ok(pr) || []).filter(p => CATS[p.category]); // categorie non più vendute (es. diete veterinarie) restano fuori dal negozio
  S.byId = Object.fromEntries(S.products.map(p => [p.id, p]));
  S.cart = S.cart.filter(l => S.byId[l.id]);
  S.ready = true;
}
const zones = () => S.settings.zone || [];
const zoneDays = z => (z.giorni || []).map(d => DAYS[d]).join(" e ");

/* ===== carrello ===== */
/* Sezione cane: si accende e spegne dall'area staff (Impostazioni o Magazzino). Lo staff negli ordini telefonici la vede sempre. */
const isRegali = () => S.settings.businessLine === "regali" && !!window.Regali;
const isFelpe = () => S.settings.businessLine === "felpe" && !!window.Felpe;
const dogOn = () => S.settings.caneAttivo !== false || !!S.phoneOrder;
function saveCart() { LS.set("ms_cart", S.cart); LS.set("ms_sub", S.sub); updateCartBadge(); }
function qtyOf(id) { return (S.cart.find(l => l.id === id) || {}).qty || 0; }
function setQty(id, q) {
  const p = S.byId[id]; if (!p) return;
  q = Math.max(0, Math.min(20, q));
  if (q > 0 && !S.phoneOrder && q > p.stock) { toast(`Ne abbiamo solo ${Math.max(p.stock, 0)} disponibili`, 1); q = Math.max(0, p.stock); }
  const l = S.cart.find(x => x.id === id);
  if (q === 0) S.cart = S.cart.filter(x => x.id !== id); else if (l) l.qty = q; else S.cart.push({ id, qty: q });
  saveCart();
}
function updateCartBadge() { if (isFelpe()) return window.Felpe.badge(); const n = S.cart.reduce((s, l) => s + l.qty, 0); $("#cartN").textContent = n; }
function cartLines() { return S.cart.map(l => ({ ...l, p: S.byId[l.id] })).filter(l => l.p); }
function subPossible() { return cartLines().some(l => l.p.subscribable); }
function totals() {
  const st = S.settings, lines = cartLines();
  const sub = round2(lines.reduce((s, l) => s + Number(l.p.price) * l.qty, 0));
  const subOn = S.sub.on && subPossible();
  const pSub = subOn ? Number(st.scontoAbbonamento || 0) : 0, pCpn = S.coupon ? Number(S.coupon.percent) : 0;
  const pct = Math.min(pSub + pCpn, 50), disc = round2(sub * pct / 100);
  const soglia = Number(st.sogliaConsegnaGratis || 0), fee = sub > 0 && (sub - disc) < soglia ? Number(st.costoConsegna || 0) : 0;
  const total = round2(sub - disc + fee), rate = Number(st.ivaPercent || 22), taxable = round2(total / (1 + rate / 100));
  return { lines, sub, subOn, pSub, pCpn, disc, fee, soglia, total, rate, taxable, vat: round2(total - taxable), missing: Math.max(0, round2(soglia - (sub - disc))), feeByDisc: fee > 0 && disc > 0 && sub >= soglia, min: Number(st.ordineMinimo || 0) };
}
function stepper(id, q) {
  return `<span class="stepper"><button data-act="qty" data-id="${esc(id)}" data-d="-1" aria-label="Togli uno">−</button><span>${q}</span><button data-act="qty" data-id="${esc(id)}" data-d="1" aria-label="Aggiungi uno">+</button></span>`;
}
function buyCtl(p) {
  if (p.stock <= 0 && !S.phoneOrder) return `<span class="soldout">Esaurito</span>`;
  const q = qtyOf(p.id);
  return q ? stepper(p.id, q) : `<button class="addbtn" data-act="add" data-id="${esc(p.id)}" aria-label="Aggiungi ${esc(p.name)} al carrello">+</button>`;
}

/* ===== componenti pagina ===== */
function prodCard(p) {
  const tags = [p.subscribable ? "↻ abbonamento" : "", ...(p.tags || []).filter(t => t !== "adulto").slice(0, 1)].filter(Boolean);
  return `<article class="card prod">
    <a class="art" href="#/p/${esc(p.id)}" aria-label="${esc(p.name)}">${art(p)}</a>
    ${tags.length ? `<div class="tags">${tags.map(t => `<span>${esc(t)}</span>`).join("")}</div>` : ""}
    <div class="body">
      <div class="brandline">${esc(p.brand || CATS[p.category])}</div>
      <h3><a href="#/p/${esc(p.id)}" style="color:inherit;text-decoration:none">${esc(p.name)}</a></h3>
      <div class="size">${esc(p.size || "")}</div>
      <div class="pfoot"><span class="price">${eur(p.price)}</span><span data-buy="${esc(p.id)}">${buyCtl(p)}</span></div>
    </div></article>`;
}
function refreshBuy() { $$("[data-buy]").forEach(el => { const p = S.byId[el.dataset.buy]; if (p) el.innerHTML = buyCtl(p); }); }

const ICO = {
  home: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M10 20v-5h4v5"/></svg>`,
  van: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h12v9H3z"/><path d="M15 10h3l3 3v3h-6"/><circle cx="7" cy="17.5" r="1.7"/><circle cx="17.5" cy="17.5" r="1.7"/></svg>`,
  loop: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  trash: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`
};
function promises() {
  const st = S.settings;
  return `<div class="promises">
    <div class="promise"><span class="ico" style="background:var(--lilac-soft);color:var(--lilac-d)">${ICO.home}</span><div><b>Fino in casa</b>Anche al quarto piano senza ascensore.</div></div>
    <div class="promise"><span class="ico" style="background:var(--sky-soft);color:var(--blue)">${ICO.van}</span><div><b>Giri fissi</b>Ogni comune ha il suo giorno, ${esc(st.fasciaOraria || "al mattino")}.</div></div>
    <div class="promise"><span class="ico" style="background:var(--lemon-soft);color:#5b5d00">${ICO.loop}</span><div><b>Abbonamento −${esc(st.scontoAbbonamento || 0)}%</b>Si rinnova da solo, salti quando vuoi.</div></div>
  </div>`;
}
function zonesHtml() {
  return `<div class="zones">${zones().map(z => `<div class="zone"><b>${esc(z.comune)}</b><span class="days">${(z.giorni || []).map(d => `<span>${DAYS_LONG[d]}</span>`).join("")}</span></div>`).join("")}</div>`;
}
const pageHead = (h, sub) => `<div class="shop-head"><div class="wrap"><h1>${h}</h1>${sub ? `<p class="muted" style="max-width:46em">${sub}</p>` : ""}</div></div>`;

/* ===== pagine ===== */
function pageHome() {
  const st = S.settings, feat = S.products.filter(p => p.featured && p.available && p.species === "gatto").slice(0, 8);
  const dogs = dogOn() ? S.products.filter(p => p.species === "cane" && p.available).length : 0;
  return `
  <section class="hero"><div class="wrap">
    <div>
      <h1>La pappa del tuo micio, <span>portata fino in casa</span>.</h1>
      <p class="lead">Cibo, lettiera e snack consegnati da noi, con il nostro furgone, fino alla porta di casa. A Recco, Santa Margherita, Rapallo, Chiavari, Lavagna e Sestri Levante.</p>
      <div class="ctas"><a class="btn btn-lilac" href="#/gatto">Scegli la pappa</a><a class="btn btn-ghost" href="#/abbonamento">Come funziona l'abbonamento</a></div>
      ${promises()}
    </div>
    <div class="hero-img">
      <picture><source type="image/webp" srcset="img/hero-900.webp 900w, img/hero-1600.webp 1600w" sizes="(max-width:900px) 100vw, 560px">
      <img src="img/hero-900.jpg" srcset="img/hero-900.jpg 900w, img/hero-1600.jpg 1600w" sizes="(max-width:900px) 100vw, 560px" alt="Un gattino bianco a pancia in su che guarda in alto: ti senti osservato? Bene! La pappa?" width="1977" height="1327" fetchpriority="high"></picture>
      <div class="hero-badge"><i>🚚</i>Consegna gratis da ${eur(st.sogliaConsegnaGratis)}</div>
    </div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="sec-head"><h2>Come funziona</h2></div>
    <div class="steps">
      <div class="card step"><h3>Scegli la pappa</h3><p>Umido, crocchette, lettiere e snack.</p></div>
      <div class="card step"><h3>Scegli il giorno</h3><p>Ogni comune ha il suo giro fisso. Ordina entro le ${esc(st.oraLimite || 12)} per avere la consegna già dal giorno dopo.</p></div>
      <div class="card step"><h3>Te la portiamo in casa</h3><p>Fascia ${esc(st.fasciaOraria || "del mattino")}. Il giorno prima ti scriviamo su WhatsApp.</p></div>
      <div class="card step"><h3>Si rinnova da solo</h3><p>Con l'abbonamento non ci pensi più: salti, sposti o metti in pausa dal telefono.</p></div>
    </div>
  </div></section>

  ${feat.length ? `<section class="sec" style="padding-top:0"><div class="wrap">
    <div class="sec-head"><div><h2>I più scelti</h2><p class="muted">I formati scorta: pesanti da portare, leggeri per te.</p></div><a class="btn btn-ghost btn-sm" href="#/gatto">Tutto per il gatto →</a></div>
    <div class="grid">${feat.map(prodCard).join("")}</div>
  </div></section>` : ""}

  <section class="sec" style="padding-top:0"><div class="wrap">
    <div class="band">
      <div>
        <h2>Abbonati e non restare mai senza</h2>
        <p>Scegli i prodotti e ogni quante settimane riceverli. Il resto lo facciamo noi.</p>
        <ul><li>Sconto del ${esc(st.scontoAbbonamento || 0)}% su ogni consegna</li><li>Ogni 2, 4 o 6 settimane, nel giorno del tuo comune</li><li>Salti, sposti o metti in pausa quando vuoi, senza vincoli</li></ul>
        <a class="btn btn-lemon" href="#/abbonamento">Scopri l'abbonamento</a>
      </div>
      <div style="text-align:center"><div class="big">−${esc(st.scontoAbbonamento || 0)}%</div><p style="margin:6px 0 0">su ogni consegna in abbonamento</p></div>
    </div>
  </div></section>

  <section class="sec" style="padding-top:0" id="zone"><div class="wrap">
    <div class="sec-head"><div><h2>Dove e quando consegniamo</h2><p class="muted">Consegna ${eur(st.costoConsegna)}, gratis da ${eur(st.sogliaConsegnaGratis)} di spesa. Fascia oraria ${esc(st.fasciaOraria || "")}.</p></div></div>
    ${zonesHtml()}
  </div></section>

  ${dogs ? `<section class="sec" style="padding-top:0"><div class="wrap"><div class="dogband">
    <div style="flex:1"><h3>Hai anche un cane?</h3><p>Una piccola selezione per lui: crocchette in sacchi grandi, umido e snack. Arriva insieme alla pappa del gatto.</p></div>
    <a class="btn btn-blue" href="#/cane">Vedi i prodotti per cani</a></div></div></section>` : ""}`;
}

function pageShop(species) {
  const f = S.filt[species], all = S.products.filter(p => p.species === species && (p.available || S.phoneOrder));
  const cats = CAT_ORDER.filter(c => all.some(p => p.category === c));
  const inCat = all.filter(p => !f.cat || p.category === f.cat);
  const tags = [...new Set(inCat.flatMap(p => p.tags || []))].filter(t => t !== "adulto").sort();
  const q = f.q.trim().toLowerCase();
  const list = inCat.filter(p => (!f.tag || (p.tags || []).includes(f.tag)) && (!q || [p.name, p.brand, p.description, p.size, ...(p.tags || [])].join(" ").toLowerCase().includes(q)));
  const cat = species === "gatto";
  return `${pageHead(cat ? "Per il tuo gatto" : "Per il tuo cane",
      cat ? "Umido, crocchette, lettiere e snack. Tutto arriva insieme, nel giorno di consegna del tuo comune."
          : "Una piccola selezione per il cane: i sacchi grandi te li portiamo in casa, insieme alla pappa del gatto.")}
  <div class="wrap">
    ${dogOn() ? `<div class="species"><a href="#/gatto" class="${cat ? "on" : ""}">🐱 Gatto</a><a href="#/cane" class="${!cat ? "on" : ""}">🐶 Cane</a></div>` : ""}
    <div class="chips" role="group" aria-label="Categorie">
      <button class="chip ${!f.cat ? "on" : ""}" data-act="cat" data-v="">Tutti</button>
      ${cats.map(c => `<button class="chip ${f.cat === c ? "on" : ""}" data-act="cat" data-v="${c}">${CATS[c]}</button>`).join("")}
    </div>
    <div class="tools">
      <label class="search"><span class="sr">Cerca</span>${ICO.search}<input class="in" id="q" type="search" placeholder="Cerca: salmone, sterilizzato…" value="${esc(f.q)}"></label>
      ${tags.length ? `<div class="chips" role="group" aria-label="Filtri">${tags.map(t => `<button class="chip ${f.tag === t ? "on" : ""}" data-act="tag" data-v="${esc(t)}">${esc(cap(t))}</button>`).join("")}</div>` : ""}
    </div>
    <div id="plist">${list.length ? `<div class="grid">${list.map(prodCard).join("")}</div>`
      : `<div class="empty"><div class="big">🔎</div><p>Nessun prodotto con questi filtri.</p><button class="btn btn-ghost btn-sm" data-act="clearf">Togli i filtri</button></div>`}</div>
  </div>`;
}

function pageProduct(id) {
  const p = S.byId[id];
  if (!p) return `<div class="wrap empty"><div class="big">🐾</div><p>Prodotto non trovato.</p><a class="btn btn-ghost" href="#/gatto">Torna al negozio</a></div>`;
  const st = S.settings;
  return `<div class="wrap">
    <p style="margin:18px 0 0"><a href="#/${p.species}" class="small">← ${p.species === "gatto" ? "Tutto per il gatto" : "Tutto per il cane"}</a></p>
    <div class="pdet">
      <div class="art">${art(p)}</div>
      <div>
        <div class="muted small" style="font-weight:800;text-transform:uppercase;letter-spacing:.04em">${esc(p.brand || "")} · ${CATS[p.category]}</div>
        <h1 style="font-size:clamp(1.6rem,3.4vw,2.3rem);margin-top:6px">${esc(p.name)}</h1>
        <div class="muted">${esc(p.size || "")}</div>
        <div class="buy"><span class="price">${eur(p.price)}</span><span data-buy="${esc(p.id)}">${buyCtl(p)}</span></div>
        ${p.description ? `<p>${esc(p.description)}</p>` : ""}
        ${(p.tags || []).length ? `<div class="chips" style="margin:8px 0">${p.tags.map(t => `<span class="pill">${esc(cap(t))}</span>`).join("")}</div>` : ""}
        <div class="facts">
          <div>${ICO.home}<span>Consegna fino in casa nel giorno fisso del tuo comune</span></div>
          ${p.subscribable ? `<div>${ICO.loop}<span>Disponibile in abbonamento con lo sconto del ${esc(st.scontoAbbonamento || 0)}%</span></div>` : ""}
          ${p.stock > 0 && p.stock <= 3 ? `<div class="note warn">Ultimi ${p.stock} pezzi disponibili.</div>` : ""}
        </div>
        <p style="margin-top:22px"><a class="btn btn-lilac" href="#/carrello">Vai al carrello</a></p>
      </div>
    </div></div>`;
}

function summaryBox(t, extra = "") {
  return `<div class="card pad sum">
    <h3>Riepilogo</h3>
    <div class="tr"><span>Prodotti</span><span>${eur(t.sub)}</span></div>
    ${t.disc ? `<div class="tr disc"><span>Sconto ${[t.pSub ? `abbonamento ${t.pSub}%` : "", t.pCpn ? `codice ${S.coupon.code} ${t.pCpn}%` : ""].filter(Boolean).join(" + ")}</span><span>−${eur(t.disc)}</span></div>` : ""}
    <div class="tr"><span>Consegna in casa${t.feeByDisc ? ` <span class="danger" role="img" aria-label="Attenzione"><svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><path d="M12 2 1 21h22L12 2zm0 6c.6 0 1 .4 1 1v5a1 1 0 0 1-2 0V9c0-.6.4-1 1-1zm0 9.2a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"/></svg></span>` : ""}</span><span>${t.fee ? eur(t.fee) : "Gratis"}</span></div>
    <div class="tr tot"><span>Totale</span><span>${eur(t.total)}</span></div>
    <div class="tr tiny muted"><span>di cui IVA ${t.rate}%</span><span>${eur(t.vat)}</span></div>
    ${t.feeByDisc ? `<div class="dangerbox" role="alert"><span class="danger" aria-hidden="true"><svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><path d="M12 2 1 21h22L12 2zm0 6c.6 0 1 .4 1 1v5a1 1 0 0 1-2 0V9c0-.6.4-1 1-1zm0 9.2a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"/></svg></span><div><b>Attenzione: è lo sconto a farti pagare la consegna.</b> Con ${t.pSub && t.pCpn ? "gli sconti" : t.pSub ? "lo sconto abbonamento" : "lo sconto"} la spesa scende a ${eur(round2(t.sub - t.disc))}, sotto i ${eur(t.soglia)} della consegna gratis, quindi si aggiungono ${eur(t.fee)}. Aggiungi almeno <b>${eur(t.missing)}</b> di prodotti e la consegna torna gratis: risparmi davvero.</div></div>` : ""}
    ${t.fee && t.missing > 0 ? `<div style="margin-top:10px"><div class="small">Ti mancano <b>${eur(t.missing)}</b> per la consegna gratis</div><div class="progress"><i style="width:${Math.min(100, Math.round((t.sub - t.disc) / t.soglia * 100))}%"></i></div></div>` : ""}
    ${extra}
  </div>`;
}

function pageCart() {
  const t = totals(), st = S.settings;
  if (!t.lines.length) return `<div class="wrap empty"><div class="big">🧺</div><h2>Il carrello è vuoto</h2><p>Il tuo micio ti guarda. Con quegli occhi.</p><a class="btn btn-lilac" href="#/gatto">Scegli la pappa</a></div>`;
  const subOk = subPossible(), excluded = t.lines.filter(l => !l.p.subscribable);
  return `<div class="wrap"><div class="two">
    <div>
      <h1 style="font-size:2rem">Il tuo carrello</h1>
      <div class="card pad">${t.lines.map(l => `<div class="line">
        <a class="thumb" href="#/p/${esc(l.id)}">${art(l.p)}</a>
        <div><b>${esc(l.p.name)}</b><span class="muted small">${esc(l.p.size || "")} · ${eur(l.p.price)}</span></div>
        <div class="r"><b>${eur(l.p.price * l.qty)}</b>${stepper(l.id, l.qty)}</div></div>`).join("")}
      </div>
      ${subOk ? `<div class="subbox">
        <label class="check"><input type="checkbox" data-act="subon" ${S.sub.on ? "checked" : ""}><span><b>Ricevilo in abbonamento e risparmia il ${esc(st.scontoAbbonamento || 0)}%</b><br><span class="small muted" style="font-weight:600">Te lo riportiamo in automatico. Salti, sposti o annulli quando vuoi.</span></span></label>
        ${S.sub.on ? `<div class="freq" role="group" aria-label="Ogni quante settimane">${[2, 4, 6].map(w => `<button class="chip ${S.sub.weeks === w ? "on" : ""}" data-act="weeks" data-v="${w}">ogni ${w} settimane</button>`).join("")}</div>
          ${excluded.length ? `<p class="small muted" style="margin:10px 0 0">Non entrano nell'abbonamento (arrivano solo questa volta): ${excluded.map(l => esc(l.p.name)).join(", ")}.</p>` : ""}` : ""}
      </div>` : ""}
      <div class="card pad">
        <b>Hai un codice sconto?</b> <span class="small muted">Te l'ha dato il tuo veterinario, toelettatore o un amico.</span>
        ${S.coupon ? `<div class="note ok" style="margin-top:10px;display:flex;justify-content:space-between;gap:10px;align-items:center"><span>Codice <b>${esc(S.coupon.code)}</b>: −${S.coupon.percent}%${S.coupon.first_order_only ? " sul primo ordine" : ""}</span><button class="lnk" data-act="nocoupon">Togli</button></div>`
          : `<div class="cpn"><input class="in" id="cpn" placeholder="Es. VET-RAPALLO" autocapitalize="characters"><button class="btn btn-ghost" data-act="coupon">Applica</button></div>`}
      </div>
    </div>
    <div>${summaryBox(t, `
      ${t.sub < t.min ? `<div class="note warn" style="margin-top:12px">L'ordine minimo è di ${eur(t.min)}.</div>` : ""}
      ${shopOpen() ? `<a class="btn btn-pri btn-block" style="margin-top:14px" href="#/cassa" ${t.sub < t.min ? `aria-disabled="true" data-act="nomin"` : ""}>Scegli giorno e consegna →</a>`
        : `<div class="note" style="margin-top:12px">🚀 <b>Siamo in fase di avvio.</b> Gli ordini apriranno a breve: lascia un recapito e ti avvisiamo noi, con lo sconto nuovo cliente del ${esc(S.settings.scontoBenvenuto || 10)}% sul primo ordine.</div>
           <a class="btn btn-lilac btn-block" style="margin-top:12px" href="#/avvio">Avvisami e prenota lo sconto</a>`}
      <a class="btn btn-ghost btn-block" style="margin-top:8px" href="#/gatto">Continua a scegliere</a>`)}</div>
  </div></div>`;
}

/* ----- cassa ----- */
function initCheckout() {
  const me = S.cust ? { customer_name: S.cust.name, phone: S.cust.phone, email: S.cust.email, city: S.cust.city, address: S.cust.address, address_notes: S.cust.address_notes, pets: (S.me || {}).pets } : (S.me || {});
  if (!S.co) S.co = {
    customer_name: S.phoneOrder ? "" : me.customer_name || "", phone: S.phoneOrder ? "" : me.phone || "", email: S.phoneOrder ? "" : me.email || "",
    city: S.phoneOrder ? "" : me.city || "", address: S.phoneOrder ? "" : me.address || "", address_notes: S.phoneOrder ? "" : me.address_notes || "",
    delivery_date: "", payment: "link_pagamento",
    pets: S.phoneOrder ? [] : (me.pets || []), notes: "", remember: !S.phoneOrder, privacy: false, busy: false
  };
  if (S.co.city && !S.dates[S.co.city]) loadDates(S.co.city);
}
async function loadDates(city) {
  try {
    S.dates[city] = await crpc("delivery_dates", { p_city: city, p_count: 6 });
    if (S.co && S.co.city === city && !S.dates[city].includes(S.co.delivery_date)) S.co.delivery_date = S.dates[city][0] || "";
  } catch (e) { S.dates[city] = []; toast(errMsg(e), 1); }
  if (route().page === "cassa") renderDates();
}
function datesHtml() {
  const c = S.co;
  if (!c.city) return `<p class="muted small" style="margin:0">Scegli prima il comune: ti mostriamo i giorni del giro.</p>`;
  const ds = S.dates[c.city];
  if (!ds) return `<div class="loading" style="padding:14px 0"><span class="spin"></span></div>`;
  if (!ds.length) return `<div class="note warn">Nessun giorno disponibile per ${esc(c.city)} nelle prossime settimane.</div>`;
  const z = zones().find(x => x.comune === c.city);
  return `<p class="small muted" style="margin:0 0 10px">A ${esc(c.city)} passiamo il ${esc(zoneDays(z || {}))}, ${esc(S.settings.fasciaOraria || "")}.</p>
    <div class="chips" role="radiogroup" aria-label="Giorno di consegna">${ds.map(d => `<button class="chip date ${c.delivery_date === d ? "on" : ""}" role="radio" aria-checked="${c.delivery_date === d}" data-act="date" data-v="${d}"><small>${fmtDate(d, { weekday: "short" })}</small><b>${parseDate(d).getDate()}</b><small>${fmtDate(d, { month: "short" })}</small></button>`).join("")}</div>`;
}
function renderDates() { const el = $("#dates"); if (el) el.innerHTML = datesHtml(); }
function petsHtml() {
  return S.co.pets.map((p, i) => `<div class="pet">
    <input class="in" placeholder="Nome (es. Briciola)" value="${esc(p.nome)}" data-pet="${i}" data-k="nome" aria-label="Nome">
    <select class="in" data-pet="${i}" data-k="specie" aria-label="Specie"><option value="gatto" ${p.specie !== "cane" ? "selected" : ""}>Gatto</option><option value="cane" ${p.specie === "cane" ? "selected" : ""}>Cane</option></select>
    <button class="iconbtn" data-act="petdel" data-i="${i}" aria-label="Togli">${ICO.trash}</button></div>`).join("");
}
function pageCheckout() {
  const t = totals(), c = S.co, st = S.settings;
  if (!t.lines.length) return pageCart();
  const field = (k, label, attrs = "", hint = "") => `<label class="f"><span>${label}</span><input class="in" data-co="${k}" value="${esc(c[k])}" ${attrs}>${hint ? `<small>${hint}</small>` : ""}</label>`;
  return `<div class="wrap"><div class="two">
    <form id="coform" novalidate>
      <h1 style="font-size:2rem">${S.phoneOrder ? "Ordine telefonico" : "Consegna e pagamento"}</h1>
      <div class="card pad block"><h2><i>1</i>Dove te la portiamo</h2>
        <div class="row">${field("customer_name", "Nome e cognome", 'autocomplete="name" required')}${field("phone", "Cellulare", 'type="tel" autocomplete="tel" inputmode="tel" required', "Ti scriviamo su WhatsApp il giorno prima")}</div>
        <div class="row">
          <label class="f"><span>Comune</span><select class="in" data-co="city" required><option value="">Scegli…</option>${zones().map(z => `<option ${c.city === z.comune ? "selected" : ""}>${esc(z.comune)}</option>`).join("")}</select><small>Consegniamo solo in questi comuni</small></label>
          ${field("address", "Via e numero civico", 'autocomplete="street-address" required')}
        </div>
        ${field("address_notes", "Scala, piano, citofono", 'placeholder="Es. scala B, 4° piano senza ascensore, citofono Rossi"')}
        ${field("email", "Email (facoltativa)", 'type="email" autocomplete="email"', "Per ricevere il riepilogo")}
      </div>
      <div class="card pad block"><h2><i>2</i>Quando</h2><div id="dates">${datesHtml()}</div>
        <p class="tiny muted" style="margin:10px 0 0">Ordini entro le ${esc(st.oraLimite || 12)}: consegna già dal giorno dopo, se è il giorno del tuo comune.</p></div>
      <div class="card pad block"><h2><i>3</i>Per chi è la pappa <span class="small muted" style="font-family:var(--body);font-weight:600">(facoltativo)</span></h2>
        <div class="pets" id="pets">${petsHtml()}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-act="petadd">+ Aggiungi un animale</button>
      </div>
      <div class="card pad block"><h2><i>4</i>Pagamento</h2>
        <div class="pay">
          <label class="payopt ${c.payment === "link_pagamento" ? "on" : ""}"><input type="radio" name="pay" value="link_pagamento" data-co="payment" ${c.payment === "link_pagamento" ? "checked" : ""}><span><b>Link di pagamento</b><span class="small muted">Dopo la conferma ti mandiamo su WhatsApp o per email un link sicuro: paghi con carta, Apple Pay o Google Pay. Prepariamo e consegniamo l'ordine solo dopo il pagamento.</span></span></label>
        </div>
        ${S.sub.on && subPossible() ? `<p class="small muted" style="margin:10px 0 0">Per l'abbonamento funziona allo stesso modo: a ogni consegna ricevi il link per pagarla.</p>` : ""}
        <label class="f" style="margin-top:12px"><span>Note per noi (facoltative)</span><textarea class="in" data-co="notes" placeholder="Es. lasciare al vicino se non ci sono">${esc(c.notes)}</textarea></label>
        ${S.phoneOrder ? "" : `<label class="check" style="margin-bottom:10px"><input type="checkbox" data-co="remember" ${c.remember ? "checked" : ""}><span class="small">Ricorda i miei dati su questo telefono</span></label>
        <label class="check"><input type="checkbox" data-co="privacy" ${c.privacy ? "checked" : ""}><span class="small">Ho letto l'<a href="#/privacy" target="_blank">informativa privacy</a> e le <a href="#/info" target="_blank">condizioni di vendita</a></span></label>`}
      </div>
    </form>
    <div>${summaryBox(t, `
      ${t.subOn ? `<div class="note" style="margin-top:12px">↻ Abbonamento ogni <b>${S.sub.weeks} settimane</b>: le prossime consegne arrivano da sole, con lo sconto.</div>` : ""}
      <button class="btn btn-pri btn-block" style="margin-top:14px" data-act="placeorder" ${c.busy ? "disabled" : ""}>${c.busy ? `<span class="spin"></span> Invio…` : `Conferma l'ordine · ${eur(t.total)}`}</button>
      <a class="btn btn-ghost btn-block" style="margin-top:8px" href="#/carrello">Torna al carrello</a>`)}</div>
  </div></div>`;
}
const shopOpen = () => S.phoneOrder || S.settings.ordiniAperti !== false;
async function placeOrder() {
  const c = S.co, t = totals();
  if (c.busy) return;
  const need = [["customer_name", "nome e cognome"], ["phone", "cellulare"], ["city", "comune"], ["address", "indirizzo"]].filter(([k]) => !String(c[k] || "").trim());
  if (need.length) return toast("Manca: " + need.map(x => x[1]).join(", "), 1);
  if (digits(c.phone).length < 6) return toast("Controlla il numero di cellulare", 1);
  if (!c.delivery_date) return toast("Scegli il giorno di consegna", 1);
  if (!S.phoneOrder && !c.privacy) return toast("Serve il consenso per usare i dati della consegna", 1);
  if (t.sub < t.min) return toast(`L'ordine minimo è di ${eur(t.min)}`, 1);
  c.busy = true; render();
  try {
    const p = {
      customer_name: c.customer_name.trim(), phone: c.phone.trim(), email: c.email.trim(), city: c.city, address: c.address.trim(), address_notes: c.address_notes.trim(),
      delivery_date: c.delivery_date, payment: c.payment, notes: c.notes.trim(), coupon: S.coupon ? S.coupon.code : null,
      pets: c.pets.filter(x => x.nome && x.nome.trim()), items: S.cart.map(l => ({ id: l.id, qty: l.qty })),
      every_weeks: t.subOn ? S.sub.weeks : null, source: S.phoneOrder ? "telefono" : "sito"
    };
    const o = await (S.phoneOrder ? rpc : crpc)("place_order", { p });
    if (!S.phoneOrder) {
      addToken("ms_orders", o.token);
      if (o.subscription) addToken("ms_subs", o.subscription.token);
      if (c.remember) S.me = { customer_name: p.customer_name, phone: p.phone, email: p.email, city: p.city, address: p.address, address_notes: p.address_notes, pets: p.pets };
      else S.me = null;
      LS.set("ms_me", S.me);
    }
    sessionStorage.setItem("ms_last", JSON.stringify(o));
    S.cart = []; S.coupon = null; S.sub.on = false; S.co = null; saveCart();
    S.products.forEach(pr => { const it = (o.items || []).find(i => i.product_id === pr.id); if (it) pr.stock -= it.qty; });
    if (S.phoneOrder) { setPhoneOrder(false); toast(`Ordine telefonico ${o.code} inserito`); location.hash = "#/staff/giro"; return; }
    if (S.cust) loadCustomer();
    location.hash = "#/grazie/" + o.code;
  } catch (e) { c.busy = false; render(); toast(errMsg(e), 1); }
}
function setPhoneOrder(on) {
  S.phoneOrder = on; sessionStorage.setItem("ms_phone", on ? "1" : "0"); S.co = null;
  if (on) { S.cart = []; S.coupon = null; S.sub.on = false; saveCart(); }
  renderPhoneBar();
}
function renderPhoneBar() {
  $("#phonebar").innerHTML = S.phoneOrder ? `<div class="phonebar">📞 Stai inserendo un ordine telefonico · <button class="lnk" data-act="phoneoff">Annulla</button></div>`
    : (S.ready && !isRegali() && !isFelpe() && !shopOpen() ? `<div class="phonebar launch">🚀 MicioShop apre a breve · <a href="#/avvio">lascia il contatto e ricevi −${esc(S.settings.scontoBenvenuto || 10)}% sul primo ordine</a></div>` : "");
}
const AUTH_ERR = [[/invalid login/i, "Email o password non corretti"], [/already registered|already been registered/i, "Questa email è già registrata: accedi"],
  [/not confirmed/i, "Conferma prima la tua email: controlla la posta"], [/rate limit|too many/i, "Troppi tentativi: riprova tra qualche minuto"],
  [/at least 6|weak|password should/i, "La password è troppo corta: almeno 8 caratteri"], [/invalid.*email|email.*invalid/i, "Email non valida"]];
const authErr = e => { const m = errMsg(e); const hit = AUTH_ERR.find(([r]) => r.test(m)); return hit ? hit[1] : m; };

/* ----- grazie, i miei ordini ----- */
function installHint() {
  if (matchMedia("(display-mode: standalone)").matches) return "";
  if (S.installEvt) return `<button class="btn btn-ghost btn-sm" data-act="install">📲 Aggiungi MicioShop alla schermata Home</button>`;
  if (/iphone|ipad/i.test(navigator.userAgent)) return `<p class="small muted">📲 Su iPhone: tocca Condividi e poi «Aggiungi alla schermata Home» per riordinare in un tocco.</p>`;
  return "";
}
function pageThanks(code) {
  let o = null; try { o = JSON.parse(sessionStorage.getItem("ms_last") || "null"); } catch { /* niente */ }
  if (!o || o.code !== code) return `<div class="wrap thanks"><div class="tick">✓</div><h1>Ordine ${esc(code)} ricevuto</h1><p><a class="btn btn-lilac" href="#/miei">Vedi i miei ordini</a></p></div>`;
  const st = S.settings;
  return `<div class="wrap" style="max-width:720px">
    <div class="thanks"><div class="tick">✓</div><h1>Grazie, ${esc(o.customer_name.split(" ")[0])}!</h1>
      <p class="lead muted">Ordine <b>${esc(o.code)}</b> ricevuto. Te lo portiamo <b>${fmtDate(o.delivery_date)}</b>, ${esc(st.fasciaOraria || "")}.</p></div>
    <div class="card pad">
      <ul style="margin:0 0 10px;padding-left:18px">${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} <span class="muted">${esc(i.size || "")}</span></li>`).join("")}</ul>
      <div class="muted small">${esc(o.address)}, ${esc(o.city)}${o.address_notes ? ` · ${esc(o.address_notes)}` : ""}</div>
      <div style="display:flex;justify-content:space-between;margin-top:12px;font-weight:800"><span>Totale (${PAY[o.payment].toLowerCase()})</span><span>${eur(o.total)}</span></div>
    </div>
    ${o.subscription ? `<div class="note ok" style="margin-top:12px">↻ Abbonamento <b>${esc(o.subscription.code)}</b> attivo: le stesse cose arrivano da sole ogni ${o.subscription.every_weeks} settimane. Prossima consegna <b>${fmtDate(o.subscription.next_date)}</b>. Puoi saltarla o metterla in pausa da «I miei ordini».</div>` : ""}
    ${o.payment === "link_pagamento" ? `<div class="note warn" style="margin-top:12px">💳 <b>Pagamento:</b> a breve ti mandiamo su WhatsApp${o.email ? " e per email" : ""} il link per pagare ${eur(o.total)} con carta, Apple Pay o Google Pay. Lo trovi anche in «I miei ordini».</div>` : ""}
    <div class="note" style="margin-top:12px">Il giorno prima ti scriviamo su WhatsApp. Se non ci sei, scrivici nelle note dove lasciare la pappa.</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:22px 0">${installHint()}<a class="btn btn-lilac" href="#/miei">I miei ordini</a><a class="btn btn-ghost" href="#/">Torna alla home</a></div>
  </div>`;
}
const TRACK = ["nuovo", "confermato", "in_consegna", "consegnato"];
function orderCard(o) {
  const today = todayRome(), canCancel = ["nuovo", "confermato"].includes(o.status) && o.delivery_date > today;
  const canIssue = o.status === "consegnato" && !o.customer_dispute && o.delivered_at && (Date.now() - new Date(o.delivered_at)) < 7 * 864e5;
  const idx = TRACK.indexOf(o.status);
  return `<div class="card pad ord">
    <div class="hd"><div><div class="when">${["annullato", "rimborsato"].includes(o.status) ? "Ordine " + esc(o.code) : (o.status === "consegnato" ? "Consegnato " : "Consegna ") + fmtDate(o.delivery_date)}</div>
      <div class="muted small">${esc(o.code)} · ${esc(o.city)}${o.subscription_code ? ` · <span class="pill sub">↻ ${esc(o.subscription_code)}</span>` : ""}</div></div>
      <span class="pill ${o.status}">${STATUS[o.status]}</span></div>
    ${idx >= 0 ? `<div class="track" aria-hidden="true">${TRACK.map((s, i) => `<div class="${i <= idx ? "on" : ""}">${STATUS[s]}</div>`).join("")}</div>` : ""}
    <ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} <span>${esc(i.size || "")}</span></li>`).join("")}</ul>
    <div style="display:flex;justify-content:space-between;font-weight:800"><span>${PAY[o.payment]} · ${PAYST[o.payment_status]}</span><span>${eur(o.total)}</span></div>
    ${o.payment_status === "in_attesa" && !["annullato", "rimborsato"].includes(o.status) ? (o.pay_link
      ? `<a class="btn btn-lilac btn-sm" style="margin-top:10px" href="${esc(o.pay_link)}" target="_blank" rel="noopener">💳 Paga ora ${eur(o.total)}</a>`
      : `<div class="note warn small" style="margin-top:8px">Ti mandiamo a breve il link per pagare.</div>`) : ""}
    ${o.status_reason ? `<div class="note bad" style="margin-top:8px">${esc(o.status_reason)}</div>` : ""}
    ${o.customer_dispute ? `<div class="note warn" style="margin-top:8px">Hai segnalato: ${esc(o.customer_dispute)}</div>` : ""}
    ${canCancel || canIssue ? `<div class="acts">${canCancel ? `<button class="btn btn-bad btn-sm" data-act="ocancel" data-t="${o.token}">Annulla l'ordine</button>` : ""}${canIssue ? `<button class="btn btn-ghost btn-sm" data-act="oissue" data-t="${o.token}">Segnala un problema</button>` : ""}</div>` : ""}
  </div>`;
}
function subCard(s) {
  const est = round2(s.lines.filter(l => l.available).reduce((a, l) => a + Number(l.price) * l.qty, 0) * (1 - Number(S.settings.scontoAbbonamento || 0) / 100));
  return `<div class="card pad ord" style="border:2px solid var(--lilac)">
    <div class="hd"><div><div class="when">↻ Ogni ${s.every_weeks} settimane</div><div class="muted small">${esc(s.code)} · ${esc(s.city)}</div></div><span class="pill ${s.status}">${SUBST[s.status]}</span></div>
    ${s.status === "attivo" ? `<p style="margin:10px 0 0">Prossima consegna: <b>${fmtDate(s.next_date)}</b></p>` : ""}
    ${s.last_issue ? `<div class="note warn" style="margin-top:8px">Ultimo rinnovo non riuscito: ${esc(s.last_issue)}. Ti contattiamo noi.</div>` : ""}
    <ul>${s.lines.map(l => `<li>${l.qty} × ${esc(l.name || "Prodotto non più disponibile")} <span>${esc(l.size || "")}</span>${l.available ? "" : ` <b style="color:var(--bad)">· non disponibile</b>`}</li>`).join("")}</ul>
    <div style="display:flex;justify-content:space-between;font-weight:800"><span>Circa, a consegna (sconto incluso)</span><span>${eur(est)}</span></div>
    ${s.status !== "annullato" ? `<div class="acts">
      ${s.status === "attivo" ? `<button class="btn btn-ghost btn-sm" data-act="sskip" data-t="${s.token}">Salta la prossima</button><button class="btn btn-ghost btn-sm" data-act="sdate" data-t="${s.token}">Cambia giorno</button>` : ""}
      <button class="btn btn-ghost btn-sm" data-act="sedit" data-t="${s.token}">Prodotti e frequenza</button>
      ${s.status === "attivo" ? `<button class="btn btn-ghost btn-sm" data-act="spause" data-t="${s.token}">Metti in pausa</button>` : `<button class="btn btn-lilac btn-sm" data-act="sresume" data-t="${s.token}">Riattiva</button>`}
      <button class="btn btn-bad btn-sm" data-act="scancel" data-t="${s.token}">Annulla</button></div>` : `<div class="muted small" style="margin-top:8px">${esc(s.status_reason || "")}</div>`}
  </div>`;
}
let MINE = { orders: [], subs: [], loaded: false };
async function loadMine() {
  const [o, s] = await Promise.all([
    tokens("ms_orders").length ? crpc("my_orders", { p_tokens: tokens("ms_orders") }) : [],
    tokens("ms_subs").length ? crpc("my_subscriptions", { p_tokens: tokens("ms_subs") }) : []
  ]);
  MINE = { orders: o || [], subs: s || [], loaded: true };
}
function pageMine() {
  if (!MINE.loaded) { loadMine().then(render).catch(e => { MINE.loaded = true; toast(errMsg(e), 1); render(); }); return `<div class="loading"><span class="spin"></span> Carico i tuoi ordini…</div>`; }
  const subs = MINE.subs.filter(s => s.status !== "annullato"), old = MINE.subs.filter(s => s.status === "annullato");
  const open = MINE.orders.filter(o => !["consegnato", "annullato", "rimborsato"].includes(o.status)), done = MINE.orders.filter(o => !open.includes(o));
  if (!MINE.orders.length && !MINE.subs.length) return `<div class="wrap empty"><div class="big">📦</div><h2>Nessun ordine su questo telefono</h2><p>Gli ordini fatti da questo telefono compaiono qui. Per un ordine fatto altrove scrivici su WhatsApp.</p><a class="btn btn-lilac" href="#/gatto">Scegli la pappa</a></div>`;
  return `${pageHead("I miei ordini", "Salvati su questo telefono. Per qualsiasi cambio dell'ultimo minuto scrivici su WhatsApp.")}
  <div class="wrap" style="max-width:820px;padding-bottom:30px">
    ${subs.length ? `<h2 style="font-size:1.3rem">Abbonamenti</h2>${subs.map(subCard).join("")}` : ""}
    ${open.length ? `<h2 style="font-size:1.3rem;margin-top:20px">In arrivo</h2>${open.map(orderCard).join("")}` : ""}
    ${done.length ? `<h2 style="font-size:1.3rem;margin-top:20px">Ordini passati</h2>${done.map(orderCard).join("")}` : ""}
    ${old.length ? `<details style="margin-top:14px"><summary class="muted">Abbonamenti annullati (${old.length})</summary>${old.map(subCard).join("")}</details>` : ""}
    <p style="text-align:center;margin-top:20px">${installHint()}</p>
  </div>`;
}
async function subAct(token, action, value) {
  try { await crpc("subscription_action", { p_token: token, p_id: null, p_action: action, p_value: value ?? null }); toast("Fatto"); await loadMine(); render(); }
  catch (e) { toast(errMsg(e), 1); }
}
async function subDateModal(s, onPick) {
  const m = modal(`${mh("Scegli il giorno", `Giri di ${esc(s.city)}`)}<div id="sd" class="loading" style="padding:20px 0"><span class="spin"></span></div>`);
  try {
    const ds = await crpc("delivery_dates", { p_city: s.city, p_count: 8 });
    $("#sd", m).outerHTML = `<div class="chips" style="flex-wrap:wrap">${ds.map(d => `<button class="chip date ${d === s.next_date ? "on" : ""}" data-pick="${d}"><small>${fmtDate(d, { weekday: "short" })}</small><b>${parseDate(d).getDate()}</b><small>${fmtDate(d, { month: "short" })}</small></button>`).join("")}</div>`;
    $$("[data-pick]", m).forEach(b => b.onclick = () => { closeModal(); onPick(b.dataset.pick); });
  } catch (e) { closeModal(); toast(errMsg(e), 1); }
}
function subEditModal(s, onSave) {
  const st = S.settings, avail = S.products.filter(p => p.subscribable && p.available);
  let lines = s.lines.filter(l => l.available).map(l => ({ id: l.id, qty: l.qty })), weeks = s.every_weeks;
  const draw = () => {
    m.innerHTML = `${mh("Prodotti e frequenza", esc(s.code))}
      <div class="chips" style="margin-bottom:12px">${[2, 4, 6].map(w => `<button class="chip ${weeks === w ? "on" : ""}" data-w="${w}">ogni ${w} settimane</button>`).join("")}</div>
      <div>${lines.map((l, i) => { const p = S.byId[l.id]; return p ? `<div class="line" style="grid-template-columns:48px 1fr auto"><span class="thumb" style="width:48px;height:48px">${art(p)}</span><div><b>${esc(p.name)}</b><span class="muted small">${esc(p.size || "")} · ${eur(p.price)}</span></div>
        <span class="stepper"><button data-i="${i}" data-d="-1">−</button><span>${l.qty}</span><button data-i="${i}" data-d="1">+</button></span></div>` : ""; }).join("")}</div>
      <label class="f" style="margin-top:12px"><span>Aggiungi un prodotto</span><select class="in" id="addp"><option value="">Scegli…</option>${(dogOn() ? ["gatto", "cane"] : ["gatto"]).map(sp => `<optgroup label="${sp === "gatto" ? "Gatto" : "Cane"}">${avail.filter(p => p.species === sp && !lines.some(l => l.id === p.id)).map(p => `<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.size || "")} · ${eur(p.price)}</option>`).join("")}</optgroup>`).join("")}</select></label>
      <p class="small muted">Sconto abbonamento del ${esc(st.scontoAbbonamento || 0)}% già incluso a ogni consegna.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" data-act="close" style="flex:0">Indietro</button><button class="btn btn-pri" id="savesub" style="flex:0">Salva</button></div>`;
    $$("[data-w]", m).forEach(b => b.onclick = () => { weeks = +b.dataset.w; draw(); });
    $$("[data-i]", m).forEach(b => b.onclick = () => { const l = lines[+b.dataset.i]; l.qty = Math.max(0, Math.min(20, l.qty + +b.dataset.d)); if (!l.qty) lines.splice(+b.dataset.i, 1); draw(); });
    $("#addp", m).onchange = e => { if (e.target.value) { lines.push({ id: e.target.value, qty: 1 }); draw(); } };
    $("#savesub", m).onclick = async () => { if (!lines.length) return toast("Serve almeno un prodotto", 1); closeModal(); await onSave(lines, weeks); };
  };
  const m = modal("", { noFocus: true }); draw();
}

function pageSubscription() {
  const st = S.settings;
  return `${pageHead("L'abbonamento MicioShop", `Scegli la pappa e la lettiera una volta: arrivano da sole ogni 2, 4 o 6 settimane, nel giorno del tuo comune, con lo sconto del ${esc(st.scontoAbbonamento || 0)}%.`)}
  <div class="wrap">
    <div class="steps" style="margin-top:6px">
      <div class="card step"><h3>Riempi il carrello</h3><p>Cibo, lettiera, snack${dogOn() ? ": per gatto e cane" : " per il tuo gatto"}.</p></div>
      <div class="card step"><h3>Spunta «abbonamento»</h3><p>Nel carrello scegli ogni quante settimane. Lo sconto vale già dal primo ordine.</p></div>
      <div class="card step"><h3>Arriva da solo</h3><p>Due giorni prima prepariamo il tuo ordine. Il giorno prima ti avvisiamo su WhatsApp.</p></div>
      <div class="card step"><h3>Lo gestisci tu</h3><p>Da «I miei ordini» salti, sposti il giorno, cambi prodotti o metti in pausa.</p></div>
    </div>
    <div class="sec" style="padding-bottom:10px"><h2>Domande frequenti</h2>
      <div class="card pad">
        <details open><summary><b>C'è un vincolo o un minimo di durata?</b></summary><p class="muted">No. Puoi annullare quando vuoi, anche dopo la prima consegna.</p></details>
        <details><summary><b>Come pago?</b></summary><p class="muted">Prima di ogni consegna ti mandiamo un link sicuro per pagare con carta, Apple Pay o Google Pay. Consegniamo solo gli ordini già pagati: alla porta non si paga.</p></details>
        <details><summary><b>Se vado in vacanza?</b></summary><p class="muted">Metti in pausa e riattiva al rientro: la consegna riparte dal primo giro utile del tuo comune.</p></details>
        <details><summary><b>E se il mio gatto cambia dieta?</b></summary><p class="muted">Cambi i prodotti dell'abbonamento in qualsiasi momento.</p></details>
        <details><summary><b>Non ci sono quando passate</b></summary><p class="muted">Scrivi nelle note dove lasciare la pappa (vicino, portineria) o scrivici su WhatsApp e spostiamo la consegna.</p></details>
      </div>
    </div>
    <p style="text-align:center;margin:20px 0 34px"><button class="btn btn-lilac" data-act="startsub">Scegli i prodotti per l'abbonamento</button></p>
  </div>`;
}
function pageZones() {
  const st = S.settings, ch = (st.chiusure || []).filter(d => d >= todayRome()).slice(0, 6);
  return `${pageHead("Dove e quando consegniamo", `Portiamo noi la pappa fino alla porta di casa, con il nostro furgone. Ogni comune ha il suo giorno, fascia ${esc(st.fasciaOraria || "")}.`)}
  <div class="wrap" style="padding-bottom:34px">${zonesHtml()}
    <div class="card pad" style="margin-top:16px">
      <div class="tr" style="display:flex;justify-content:space-between;padding:6px 0"><span>Costo della consegna</span><b>${eur(st.costoConsegna)}</b></div>
      <div style="display:flex;justify-content:space-between;padding:6px 0"><span>Consegna gratis da</span><b>${eur(st.sogliaConsegnaGratis)}</b></div>
      <div style="display:flex;justify-content:space-between;padding:6px 0"><span>Ordine minimo</span><b>${eur(st.ordineMinimo)}</b></div>
      <div style="display:flex;justify-content:space-between;padding:6px 0"><span>Per la consegna dal giorno dopo</span><b>entro le ${esc(st.oraLimite || 12)}</b></div>
    </div>
    ${ch.length ? `<p class="small muted" style="margin-top:12px">Giorni senza consegne: ${ch.map(d => fmtDate(d, { day: "numeric", month: "long" })).join(", ")}.</p>` : ""}
    <p class="muted" style="margin-top:12px">Abiti in un comune vicino? Scrivici: stiamo allargando i giri.</p>
  </div>`;
}
/* ----- società, condizioni, privacy, cookie ----- */
function company() {
  const st = S.settings;
  return { name: st.ragioneSociale || "Myvikon S.r.l.", piva: st.partitaIva || "", sede: st.sede || "", mail: st.emailPrivacy || st.email || "" };
}
const PRIVACY_DATE = "31 ottobre 2026";
const aiOnP = () => !!(S.settings.regali && S.settings.regali.ai && S.settings.regali.ai.attiva);
/* Consensi facoltativi: testi uguali in iscrizione, lista d'attesa e profilo (informativa, punti d ed e) */
const CONSENT_D = `Dichiaro di essere maggiorenne e di acconsentire al trattamento dei miei dati personali per ricevere materiale pubblicitario/promozionale via posta ordinaria, email, sms, attraverso il mio account www.micioshop.com o tramite applicazione mobile come da punto d.) dell'<a href="#/privacy" target="_blank">Informativa</a> <span class="muted">(facoltativo)</span>`;
const CONSENT_E = `Dichiaro di essere maggiorenne e di acconsentire al trattamento dei miei dati personali per l'invio di offerte promozionali personalizzate in base alle mie abitudini di acquisto come da punto e.) dell'<a href="#/privacy" target="_blank">Informativa</a> <span class="muted">(facoltativo)</span>`;
const consentBoxes = (pre, c = {}, last = 16) => `<label class="check" style="margin-bottom:10px"><input type="checkbox" id="${pre}_promo" ${c.promo_ok ? "checked" : ""}><span class="small">${CONSENT_D}</span></label>
  <label class="check" style="margin-bottom:${last}px"><input type="checkbox" id="${pre}_profiling" ${c.profiling_ok ? "checked" : ""}><span class="small">${CONSENT_E}</span></label>`;
function pageInfo() {
  const st = S.settings, c = company(), mail = `<a href="mailto:${esc(c.mail)}">${esc(c.mail)}</a>`, wa = digits(st.whatsapp);
  return `${pageHead("Condizioni di vendita e consegna", `Ultimo aggiornamento: ${PRIVACY_DATE}.`)}
  <div class="wrap" style="max-width:820px;padding-bottom:34px"><div class="card pad doc">
    <h2>Chi vende</h2><p>MicioShop è un servizio di <b>${esc(c.name)}</b>${c.sede ? `, con sede in ${esc(c.sede)}` : ""}${c.piva ? `, P.IVA ${esc(c.piva)}` : ""}. Email: ${mail}${st.telefono ? `, telefono ${esc(st.telefono)}` : ""}.</p>
    <h2>Prezzi e pagamenti</h2><p>Tutti i prezzi sono in euro, IVA inclusa. Il totale mostrato alla conferma è quello che paghi. Dopo l'ordine ti mandiamo un link sicuro per pagare in anticipo con carta, Apple Pay o Google Pay. Prepariamo e consegniamo l'ordine solo quando risulta pagato; non accettiamo pagamenti alla consegna. Se il pagamento non arriva entro il giorno prima della consegna, l'ordine passa al primo giro utile dopo il pagamento.</p>
    <h2>Consegne</h2><p>Consegniamo noi, con il nostro furgone, nel giorno fisso del tuo comune, nella fascia ${esc(st.fasciaOraria || "indicata")}. Puoi annullare un ordine gratis fino al giorno prima della consegna da «I miei ordini» o scrivendoci.</p>
    <h2>Abbonamenti</h2><p>Nessun vincolo: puoi saltare una consegna, cambiare prodotti, mettere in pausa o annullare quando vuoi. Ogni consegna dell'abbonamento è un acquisto a sé: le regole sui resi qui sotto valgono per ciascuna.</p>

    <h2 id="resi">Resi e diritto di recesso</h2>
    <h3>Controlla la merce quando te la consegniamo</h3>
    <p>I prodotti non arrivano chiusi in un cartone: il nostro autista te li consegna sciolti, a mano, e li vedi uno per uno. Per questo ti chiediamo di <b>controllarli subito, davanti all'autista</b>: sacchi, buste, lattine e confezioni di lettiera devono essere chiusi, interi, non bucati né ammaccati, e con la data di scadenza leggibile.</p>
    <ul>
      <li>Se qualcosa non va, <b>dillo all'autista al momento</b>: lo riportiamo indietro e te lo sostituiamo o non te lo facciamo pagare.</li>
      <li>Ritirando la merce senza segnalare nulla <b>confermi che le confezioni erano integre all'esterno</b> al momento della consegna. Non possiamo quindi accettare segnalazioni successive di danni visibili sulla confezione (sacco bucato o strappato, lattina ammaccata, busta aperta), perché dopo la consegna non possiamo sapere come sono avvenuti.</li>
      <li>Se non sei in casa e ci autorizzi a lasciare la merce a un vicino, al portiere o davanti alla porta, il controllo lo fa chi la riceve, o lo fai tu appena la trovi: in quel caso segnalaci subito eventuali danni con una foto.</li>
    </ul>
    <p>Restano sempre i tuoi diritti di <b>garanzia legale</b> (articoli 128 e seguenti del Codice del Consumo) per i difetti che non si vedono dall'esterno: per esempio un prodotto già scaduto, guasto o non conforme all'interno di una confezione integra. Scrivici appena te ne accorgi, con una foto e il lotto stampato sulla confezione: lo sostituiamo o ti rimborsiamo.</p>

    <h3>Ripensamento: 14 giorni</h3>
    <p>Se acquisti come privato hai <b>14 giorni dal giorno della consegna</b> per recedere senza dare spiegazioni (articoli 52 e seguenti del Codice del Consumo).</p>
    <ul>
      <li><b>Come fare:</b> scrivici entro i 14 giorni a ${mail}${wa ? ` o su <a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ""}, indicando il numero d'ordine e i prodotti. Puoi usare anche il modulo qui sotto, ma non è obbligatorio.</li>
      <li><b>Restituzione:</b> entro 14 giorni dalla tua comunicazione puoi riportarci i prodotti oppure possiamo ritirarli noi nel primo giro utile del tuo comune. Il ritiro costa quanto la consegna (${eur(st.costoConsegna || 0)}); è gratis se il ritiro avviene insieme a una tua nuova consegna.</li>
      <li><b>Rimborso:</b> entro 14 giorni dalla tua comunicazione, con lo stesso mezzo di pagamento, comprese le spese della consegna originaria. Possiamo aspettare a rimborsare finché non abbiamo ricevuto indietro i prodotti.</li>
    </ul>

    <h3>Cosa NON si può rendere</h3>
    <p>Il diritto di ripensamento <b>non vale</b> (articolo 59 del Codice del Consumo) per:</p>
    <ul>
      <li><b>Cibo, snack, integratori e lettiera aperti</b>, o con la chiusura o il sigillo rotti: sono prodotti sigillati che, una volta aperti, non si possono rivendere per motivi igienici e di tutela della salute degli animali. Anche un sacco aperto e richiuso, o da cui manca una parte del contenuto, non si può rendere.</li>
      <li><b>Prodotti freschi, refrigerati o che scadono a breve</b>, che rischiano di deteriorarsi rapidamente.</li>
      <li><b>Prodotti fatti su misura o personalizzati</b> su tua richiesta (per esempio con il nome del tuo animale).</li>
    </ul>

    <h3>Quando NON hai diritto al reso</h3>
    <ul>
      <li>Se sono passati <b>più di 14 giorni</b> dalla consegna senza che tu ci abbia scritto.</li>
      <li>Se il prodotto rientra tra quelli che <b>non si possono rendere</b> (vedi sopra).</li>
      <li>Se acquisti <b>non come privato</b> ma per un'attività, un'associazione o un ente (per esempio con partita IVA, per un allevamento, una pensione o un'associazione di volontari): il diritto di ripensamento è riservato ai consumatori.</li>
      <li>Per i <b>danni visibili sulla confezione</b> non segnalati al momento della consegna (vedi «Controlla la merce»).</li>
    </ul>
    <p>Gli accessori (ciotole, giochi, tiragraffi, trasportini) si possono rendere se sono integri e nella loro confezione. Se li restituisci usati più di quanto serve per provarli, o rovinati, possiamo trattenere dal rimborso la perdita di valore.</p>

    <h3>Modulo di recesso (facoltativo)</h3>
    <p class="small">Destinatario: ${esc(c.name)}${c.sede ? `, ${esc(c.sede)}` : ""}, ${esc(c.mail)}<br>
    Con la presente notifico il recesso dal mio contratto di vendita dei seguenti beni: … · Ordinato il … / ricevuto il … · Numero d'ordine … · Nome e cognome … · Indirizzo … · Firma (solo se il modulo è inviato su carta) · Data …</p>

    <h2>I tuoi dati</h2><p>Leggi l'<a href="#/privacy">informativa privacy</a> e la <a href="#/cookie">cookie policy</a>.</p>
  </div></div>`;
}
function pagePrivacy() {
  const c = company(), mail = `<a href="mailto:${esc(c.mail)}">${esc(c.mail)}</a>`;
  return `${pageHead("Informativa privacy", `Ai sensi degli articoli 13 e 14 del Regolamento (UE) 2016/679 (GDPR). Ultimo aggiornamento: ${PRIVACY_DATE}.`)}
  ${isRegali() ? `<div class="wrap" style="max-width:820px"><div class="note warn" style="margin-bottom:12px">Bozza da validare con un consulente privacy prima del lancio del servizio Regali.</div></div>` : ""}
  <div class="wrap" style="max-width:820px;padding-bottom:34px"><div class="card pad doc">
    <h2>1. Titolare del trattamento</h2>
    <p><b>${esc(c.name)}</b>${c.sede ? `<br>Sede: ${esc(c.sede)}` : ""}${c.piva ? `<br>P.IVA ${esc(c.piva)}` : ""}<br>Email: ${mail}</p>
    <h2>2. Quali dati trattiamo</h2>
    <ul>
      <li><b>Dati per la consegna:</b> nome e cognome, cellulare, comune, indirizzo, scala, piano e citofono, email (facoltativa).</li>
      <li><b>Dati dell'ordine e dell'abbonamento:</b> prodotti, importi, data di consegna, frequenza, note, eventuali segnalazioni.</li>
      <li><b>Nomi dei tuoi animali</b>, se scegli di indicarli.</li>
      <li><b>Pagamento:</b> per i pagamenti con carta conserviamo solo il circuito e le ultime 4 cifre. Il numero completo della carta non viene salvato da noi.</li>
      <li><b>Dati tecnici:</b> indirizzo IP e informazioni del browser nei registri tecnici dei fornitori che ospitano il sito e il database.</li>
      <li><b>Comunicazioni</b> che ci invii per telefono, WhatsApp o email.</li>
      <li><b>Account cliente</b>, se ti iscrivi: email e password (la password è conservata solo in forma cifrata dal fornitore del servizio di accesso), dati di consegna e preferenze.</li>
      <li><b>Lista d'attesa</b>, se lasci un recapito prima dell'apertura: nome, cellulare o email, comune.</li>
      ${isRegali() ? `<li><b>Regali:</b> le preferenze che indichi (occasione, gusti, cose da evitare, budget), il testo del biglietto e la firma, eventuali dati per la fattura.</li>
      <li><b>Dati di chi riceve il regalo</b>, forniti da chi acquista: nome, indirizzo, telefono (facoltativo), indicazioni per la consegna. Li usiamo solo per consegnare, non per promozioni; chi riceve può esercitare i suoi diritti scrivendoci (art. 14 GDPR).</li>` : ""}
    </ul>
    <h2>3. Perché li trattiamo e su quale base</h2>
    <ol class="lett" type="a">
      <li><b>Ordini, abbonamenti e account:</b> preparare, consegnare e gestire ordini e abbonamenti, avvisarti della consegna, gestire il tuo account cliente e darti assistenza; avvisarti dell'apertura e darti lo sconto di benvenuto se lasci il recapito nella lista d'attesa. Base: <b>esecuzione del contratto o di tue richieste</b> (art. 6.1.b GDPR).</li>
      <li><b>Obblighi di legge:</b> adempimenti fiscali e contabili. Base: <b>obbligo di legge</b> (art. 6.1.c).</li>
      <li><b>Sicurezza e statistiche interne:</b> proteggere il sito, prevenire abusi e frodi, gestire eventuali contestazioni, riconoscere in forma aggregata quale partner (veterinario, toelettatore) ti ha dato un codice sconto. Base: <b>legittimo interesse</b> (art. 6.1.f).</li>
      <li><b>Marketing:</b> inviarti materiale pubblicitario e promozionale (offerte, sconti, novità) via posta ordinaria, email, sms, attraverso il tuo account su www.micioshop.com o tramite applicazione mobile. Base: <b>consenso</b> (art. 6.1.a), facoltativo.</li>
      <li><b>Offerte personalizzate (profilazione):</b> analizzare le tue abitudini di acquisto (prodotti, quantità, frequenza, comune) per inviarti offerte promozionali su misura, per esempio quando sta per finire la pappa che compri di solito. Base: <b>consenso</b> (art. 6.1.a), facoltativo e distinto da quello del punto d).</li>
    </ol>
    <p>I consensi dei punti d) ed e) sono facoltativi: se non li dai puoi comunque iscriverti e ordinare. Puoi revocarli in ogni momento da «Il mio account» o scrivendoci, senza conseguenze sugli ordini; la revoca non tocca quanto fatto prima. Non prendiamo decisioni basate unicamente su trattamenti automatizzati che producano effetti giuridici su di te (art. 22).</p>
    <h2>4. Obbligo di fornire i dati</h2>
    <p>Nome, cellulare e indirizzo sono necessari per consegnare l'ordine: senza non possiamo accettarlo. Email, nomi degli animali e note sono facoltativi.</p>
    <h2>5. Chi può vedere i dati</h2>
    <ul>
      <li>Il personale autorizzato di ${esc(c.name)} e gli autisti, ciascuno solo per le consegne a lui assegnate.</li>
      ${isRegali() ? `<li>I negozi partner che preparano il regalo ricevono solo ciò che serve a prepararlo (contenuto e data), non i tuoi contatti.</li>
      ${aiOnP() ? `<li><b>Assistente con intelligenza artificiale:</b> solo se premi i pulsanti «✦» (compila le preferenze, proponi testi per il biglietto) inviamo ad Anthropic PBC (Stati Uniti), nominata responsabile del trattamento, il testo che scrivi e le scelte del configuratore (occasione, rapporto, gusti, budget, nome di battesimo di chi riceve). Non inviamo telefoni, email, indirizzi né cognomi; Anthropic non usa questi testi per addestrare i suoi modelli e li conserva solo per un periodo limitato, per sicurezza, secondo i suoi termini; noi non li conserviamo (registriamo solo quante richieste sono state fatte). Le proposte restano scelte tra le offerte vere dei negozi e puoi sempre modificarle. Lo staff usa lo stesso assistente, senza i tuoi contatti, per preparare la proposta.</li>` : ""}` : ""}
      <li>I fornitori che ci aiutano a erogare il servizio, nominati responsabili del trattamento (art. 28): Supabase (database e accesso dello staff), GitHub (pubblicazione del sito), il nostro consulente fiscale e, quando attivo, il gestore dei pagamenti con carta.</li>
      <li>Autorità pubbliche, solo se previsto dalla legge.</li>
    </ul>
    <p>I dati non vengono venduti né diffusi.</p>
    <h2>6. Trasferimenti fuori dall'Unione europea</h2>
    <p>Il database è ospitato da Supabase su server nel Regno Unito; il sito è pubblicato tramite GitHub (Stati Uniti)${isRegali() && aiOnP() ? "; l'assistente con intelligenza artificiale è fornito da Anthropic (Stati Uniti)" : ""}. Questi trasferimenti avvengono solo con le garanzie previste dagli articoli 44 e seguenti del GDPR: decisioni di adeguatezza della Commissione europea (compreso il Data Privacy Framework UE-USA) o clausole contrattuali tipo.</p>
    <h2>7. Per quanto tempo</h2>
    <ul>
      <li>Ordini e documenti contabili: 10 anni, come previsto dall'art. 2220 del Codice civile.</li>
      <li>Abbonamenti: per tutta la durata e poi come gli ordini a cui si riferiscono.</li>
      <li>Segnalazioni e comunicazioni: per il tempo necessario a gestirle e fino a 2 anni dopo.</li>
      <li>Account cliente: finché non chiedi di cancellarlo.</li>
      <li>Marketing (punto d): finché non revochi il consenso e comunque non oltre 24 mesi dall'ultimo contatto o acquisto. Offerte personalizzate (punto e): finché non revochi il consenso, usando le abitudini di acquisto degli ultimi 12 mesi.</li>
      <li>Lista d'attesa: fino all'apertura del negozio e comunque non oltre 24 mesi, se non diventi cliente.</li>
      <li>Dati salvati sul tuo telefono (carrello, «ricorda i miei dati»): finché non li cancelli. Vedi la <a href="#/cookie">cookie policy</a>.</li>
    </ul>
    <h2>8. I tuoi diritti</h2>
    <p>Puoi chiedere in ogni momento di accedere ai tuoi dati, correggerli, cancellarli, limitarne l'uso, riceverli in un formato leggibile (portabilità) e opporti al trattamento basato sul legittimo interesse e al marketing (articoli 15-21 GDPR). Scrivi a ${mail}: rispondiamo entro 30 giorni. Alcuni dati degli ordini devono restare conservati per obbligo fiscale anche se chiedi la cancellazione.</p>
    <p>Hai anche il diritto di presentare reclamo al <b>Garante per la protezione dei dati personali</b> (<a href="https://www.garanteprivacy.it" target="_blank" rel="noopener">www.garanteprivacy.it</a>).</p>
    <h2>9. Minori</h2>
    <p>Il servizio è rivolto a persone maggiorenni. Per iscriverti e per dare i consensi dei punti d) ed e) dichiari di avere almeno 18 anni.</p>
    <h2>10. Modifiche</h2>
    <p>Potremo aggiornare questa informativa: la data in alto indica l'ultima versione.</p>
  </div></div>`;
}
const STORAGE_ITEMS = [
  ["ms_cart", "Prodotti nel carrello", "Finché svuoti il carrello"],
  ["ms_sub", "Scelta «abbonamento» e frequenza nel carrello", "Finché la cambi"],
  ["ms_me", "Dati di consegna, solo se spunti «Ricorda i miei dati»", "Finché li cancelli"],
  ["ms_orders, ms_subs", "Codici per mostrarti «I miei ordini» su questo telefono", "Finché li cancelli"],
  ["ms_gift_draft", "Bozza del regalo che stai creando, per non perdere i dati se chiudi la pagina", "Finché invii la richiesta o ricominci"],
  ["ms_gift_links", "Link ai tuoi regali, per ritrovarli in «I miei regali» su questo dispositivo", "Finché li cancelli"],
  ["ms_cookie", "Ricorda che hai letto l'avviso sui cookie", "12 mesi"],
  ["ms_last, ms_phone", "Riepilogo dell'ultimo ordine (memoria della scheda)", "Fino alla chiusura della scheda"],
  ["ms-cliente", "Accesso al tuo account cliente, se ti iscrivi", "Finché esci dall'account"],
  ["sb-…-auth-token", "Sessione di accesso, solo per lo staff nell'area riservata", "Fino alla chiusura della scheda"],
  ["Cache dell'app", "Copia di pagine e immagini per aprire il sito più in fretta", "Fino al prossimo aggiornamento"]
];
function pageCookie() {
  const c = company();
  return `${pageHead("Cookie policy", `Ultimo aggiornamento: ${PRIVACY_DATE}.`)}
  <div class="wrap" style="max-width:820px;padding-bottom:34px"><div class="card pad doc">
    <h2>In breve</h2>
    <p>MicioShop usa <b>solo strumenti tecnici</b>, necessari a far funzionare il negozio: il carrello, «I miei ordini», i dati che ci chiedi di ricordare e l'accesso dello staff. <b>Non</b> usiamo cookie di profilazione, di statistica o di pubblicità, e il sito non carica servizi di terze parti (anche i caratteri sono ospitati da noi).${isRegali() && aiOnP() ? " L'assistente con intelligenza artificiale, se lo usi, passa dal nostro server: il browser non si collega ad altri servizi e non salva cookie per questo (vedi l'<a href=\"#/privacy\">informativa privacy</a>)." : ""}</p>
    <p>Per questi strumenti tecnici la legge non richiede il consenso (art. 122 del Codice privacy e Linee guida del Garante del 10 giugno 2021): ti mostriamo comunque un avviso al primo accesso.</p>
    <h2>Cosa salviamo sul tuo dispositivo</h2>
    <div class="tablewrap"><table class="t"><thead><tr><th>Nome</th><th>A cosa serve</th><th>Durata</th></tr></thead>
      <tbody>${STORAGE_ITEMS.map(r => `<tr><td><code>${esc(r[0])}</code></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody></table></div>
    <p class="small muted">Sono salvati nella memoria del browser (localStorage e sessionStorage), non inviati ad altri siti.</p>
    <h2>Link esterni</h2>
    <p>Il pulsante WhatsApp apre il sito o l'app di WhatsApp solo quando lo tocchi: da quel momento vale l'informativa di WhatsApp.</p>
    <h2>Come cancellarli</h2>
    <p>Puoi cancellarli dalle impostazioni del browser, oppure qui sotto. Attenzione: perderai il carrello e l'elenco dei tuoi ordini su questo telefono (gli ordini restano validi).</p>
    <p><button class="btn btn-bad btn-sm" data-act="wipe">Cancella i dati salvati su questo dispositivo</button></p>
    <h2>Titolare</h2>
    <p>${esc(c.name)}${c.sede ? `, ${esc(c.sede)}` : ""}${c.piva ? `, P.IVA ${esc(c.piva)}` : ""}. Per domande: <a href="mailto:${esc(c.mail)}">${esc(c.mail)}</a>. Leggi anche l'<a href="#/privacy">informativa privacy</a>.</p>
  </div></div>`;
}
function cookieSeen() { const v = LS.get("ms_cookie", null); return v && Date.now() - v.at < 365 * 864e5; }
function showCookieBar() {
  if (cookieSeen() || $("#cookiebar")) return;
  const d = document.createElement("div"); d.id = "cookiebar"; d.className = "cookiebar"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Privacy e cookie");
  d.innerHTML = `<h3>🍪 Privacy e cookie</h3><p>Usiamo solo strumenti tecnici per far funzionare il negozio (carrello, i tuoi ordini). Nessun cookie pubblicitario o di profilazione, nessun servizio di terze parti.</p>
    <div class="row"><button class="btn btn-pri btn-sm" data-act="cookieok">Ho capito</button><button class="btn btn-ghost btn-sm" data-act="gdpr">Dettagli</button></div>`;
  document.body.appendChild(d);
}
function gdprPanel() {
  const c = company();
  modal(`${mh("🍪 Privacy e cookie", esc(c.name))}
    <p class="small muted">Questo sito usa solo strumenti tecnici. Ecco cosa è attivo:</p>
    <div class="cats">
      <div><span><b>Necessari</b><small>Carrello, i miei ordini, dati ricordati, accesso staff</small></span><span class="pill attivo">Sempre attivi</span></div>
      <div><span><b>Statistiche</b><small>Conteggio delle visite</small></span><span class="pill">Non usati</span></div>
      <div><span><b>Marketing e profilazione</b><small>Pubblicità, tracciamento</small></span><span class="pill">Non usati</span></div>
    </div>
    <div class="row" style="gap:8px"><a class="btn btn-ghost btn-sm" href="#/privacy" data-act="close-nav">Informativa privacy</a><a class="btn btn-ghost btn-sm" href="#/cookie" data-act="close-nav">Cookie policy</a><button class="btn btn-pri btn-sm" data-act="cookieok">Ho capito</button></div>
    <p class="tiny muted" style="margin-top:12px">Titolare: ${esc(c.name)}${c.piva ? ` · P.IVA ${esc(c.piva)}` : ""} · <a href="mailto:${esc(c.mail)}">${esc(c.mail)}</a></p>`, { noFocus: true });
}
function footer() {
  if (isFelpe()) return window.Felpe.footer();
  if (isRegali()) return window.Regali.footer();
  const st = S.settings, wa = digits(st.whatsapp), c = company();
  return `<div class="wrap">
    <div><a class="brand" href="#/"><img src="img/logo.webp" alt="" width="64" height="64"><b>Micio<span>Shop</span></b></a><p class="muted" style="margin-top:10px;max-width:30em">${esc(st.slogan || "")} Recco, Santa Margherita, Rapallo, Chiavari, Lavagna e Sestri Levante.</p></div>
    <div><b>Negozio</b><a href="#/gatto">Per il gatto</a><a href="#/cane" data-dog>Per il cane</a><a href="#/abbonamento">Abbonamento</a><a href="#/consegne">Dove consegniamo</a><a href="#/miei">I miei ordini</a></div>
    <div><b>Contatti</b>${st.telefono ? `<a href="tel:${esc(digits(st.telefono))}">📞 ${esc(st.telefono)}</a>` : ""}${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ""}${st.email ? `<a href="mailto:${esc(st.email)}">✉️ ${esc(st.email)}</a>` : ""}<a href="#/info">Condizioni di vendita</a><a href="#/privacy">Privacy</a><a href="#/cookie">Cookie</a><a href="#/staff">Area staff</a></div>
    <div class="legal">© ${new Date().getFullYear()} ${esc(c.name)}${c.piva ? ` - P.IVA ${esc(c.piva)}` : ""}</div>
  </div>`;
}

/* ----- negozio in avvio: lista d'attesa con sconto di benvenuto ----- */
function pageLaunch() {
  const st = S.settings, c = S.cust || {}, me = S.me || {};
  const done = sessionStorage.getItem("ms_waitlist");
  if (done) return `<div class="wrap" style="max-width:640px"><div class="thanks"><div class="tick">🎉</div><h1>Sei in lista!</h1>
    <p class="lead muted">Ti contatteremo appena MicioShop apre. Il tuo sconto nuovo cliente sul primo ordine:</p>
    <div class="card pad" style="display:inline-block;margin:6px auto 18px"><div class="muted small">Codice</div><div style="font-family:var(--head);font-size:2rem;font-weight:600;letter-spacing:.06em">${esc(done)}</div><div class="small">−${esc(st.scontoBenvenuto || 10)}% sul primo ordine</div></div>
    <p>${S.cust ? "" : `<a class="btn btn-lilac" href="#/account">Crea il tuo account</a> `}<a class="btn btn-ghost" href="#/gatto">Continua a guardare</a></p>
    ${S.cust ? "" : `<p class="small muted">Con l'account sei il primo a sapere di promozioni e sconti, e ritrovi i tuoi ordini su ogni dispositivo.</p>`}</div></div>`;
  return `${pageHead("MicioShop apre a breve 🚀", `Stiamo preparando furgone e magazzino. Lascia un recapito: ti contattiamo appena è tutto pronto, con uno sconto del ${esc(st.scontoBenvenuto || 10)}% sul tuo primo ordine.`)}
  <div class="wrap" style="max-width:640px;padding-bottom:34px"><form class="card pad" id="wlform" novalidate>
    <div class="row"><label class="f"><span>Nome e cognome</span><input class="in" id="wl_name" autocomplete="name" value="${esc(c.name || me.customer_name || "")}"></label>
      <label class="f"><span>Comune</span><select class="in" id="wl_city"><option value="">Scegli…</option>${zones().map(z => `<option ${(c.city || me.city) === z.comune ? "selected" : ""}>${esc(z.comune)}</option>`).join("")}<option value="Altro">Altro comune</option></select></label></div>
    <div class="row"><label class="f"><span>Cellulare</span><input class="in" id="wl_phone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(c.phone || me.phone || "")}"></label>
      <label class="f"><span>Email</span><input class="in" id="wl_email" type="email" autocomplete="email" value="${esc(c.email || me.email || "")}"></label></div>
    <p class="tiny muted" style="margin:-4px 0 12px">Basta uno dei due: cellulare o email.</p>
    <label class="check" style="margin-bottom:10px"><input type="checkbox" id="wl_privacy"><span class="small">Dichiaro di aver letto l'<a href="#/privacy" target="_blank">Informativa privacy</a> e accetto di essere contattato per l'apertura <span class="muted">(obbligatorio)</span></span></label>
    ${consentBoxes("wl")}
    <button class="btn btn-lilac btn-block" data-act="waitlist">Avvisami e dammi lo sconto</button>
  </form></div>`;
}

/* ----- account cliente ----- */
async function loadCustomer() {
  try {
    const { data: { session } } = await sbc.auth.getSession();
    S.cust = session ? await crpc("my_customer") : null;
  } catch { S.cust = null; }
  S.custLoaded = true; updateAccountLink();
}
function updateAccountLink() {
  const a = $("#acclink"); if (!a) return;
  a.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span class="acct">${S.cust ? esc(S.cust.name.split(" ")[0]) : "Accedi"}</span>`;
}
function pageAccount(arg) {
  if (!S.custLoaded) { loadCustomer().then(render); return `<div class="loading"><span class="spin"></span></div>`; }
  if (arg === "password" || S.recovery) return `${pageHead("Scegli una nuova password")}
    <div class="wrap" style="max-width:480px;padding-bottom:34px"><form class="card pad" novalidate>
      <label class="f"><span>Nuova password</span><input class="in" id="np1" type="password" autocomplete="new-password"><small>Almeno 8 caratteri</small></label>
      <label class="f"><span>Ripeti la password</span><input class="in" id="np2" type="password" autocomplete="new-password"></label>
      <button class="btn btn-pri btn-block" data-act="newpw">Salva la password</button></form></div>`;
  if (!S.cust) {
    const reg = arg === "iscriviti";
    return `${pageHead(reg ? "Iscriviti a MicioShop" : "Accedi", reg ? isRegali() ? "Con l'account ritrovi i tuoi regali su ogni dispositivo e ricompili i dati più in fretta." : "Con l'account ritrovi ordini e abbonamenti su ogni dispositivo, e sei il primo a sapere di promozioni e sconti." : "Bentornato! Accedi per vedere ordini, abbonamenti e i tuoi dati.")}
    <div class="wrap" style="max-width:520px;padding-bottom:34px">
      <div class="species"><a href="#/account" class="${!reg ? "on" : ""}">Accedi</a><a href="#/account/iscriviti" class="${reg ? "on" : ""}">Iscriviti</a></div>
      <form class="card pad" novalidate>
        ${reg ? `<label class="f"><span>Nome e cognome</span><input class="in" id="ac_name" autocomplete="name"></label>
          <div class="row"><label class="f"><span>Cellulare</span><input class="in" id="ac_phone" type="tel" autocomplete="tel"></label>
          <label class="f"><span>Comune</span><select class="in" id="ac_city"><option value="">Scegli…</option>${zones().map(z => `<option>${esc(z.comune)}</option>`).join("")}<option value="Altro">Altro comune</option></select></label></div>` : ""}
        <label class="f"><span>Email</span><input class="in" id="ac_email" type="email" autocomplete="email"></label>
        <label class="f"><span>Password</span><input class="in" id="ac_pw" type="password" autocomplete="${reg ? "new-password" : "current-password"}">${reg ? "<small>Almeno 8 caratteri</small>" : ""}</label>
        ${reg ? `<label class="check" style="margin-bottom:10px"><input type="checkbox" id="ac_privacy"><span class="small">Dichiaro di aver letto l'<a href="#/privacy" target="_blank">Informativa privacy</a> e di essere maggiorenne <span class="muted">(obbligatorio)</span></span></label>
          ${consentBoxes("ac")}
          <button class="btn btn-lilac btn-block" data-act="signup">Crea il mio account</button>`
        : `<button class="btn btn-pri btn-block" data-act="signin">Accedi</button>
          <p style="text-align:center;margin:14px 0 0"><button class="lnk small" data-act="forgot">Password dimenticata?</button></p>`}
      </form></div>`;
  }
  const c = S.cust, st = S.settings, subs = (c.subscriptions || []).filter(x => x.status !== "annullato"), ords = c.orders || [];
  return `${pageHead(`Ciao ${esc(c.name.split(" ")[0])}!`, esc(c.email || ""))}
  <div class="wrap" style="max-width:820px;padding-bottom:34px">
    ${isRegali() ? window.Regali.accountExtra() : ""}
    ${!isRegali() && c.welcome_code && !ords.length ? `<div class="note ok" style="margin-bottom:14px">🎁 Il tuo sconto nuovo cliente: codice <b>${esc(c.welcome_code)}</b>, −${esc(st.scontoBenvenuto || 10)}% sul primo ordine.</div>` : ""}
    ${subs.length ? `<h2 style="font-size:1.3rem">Abbonamenti</h2>${subs.map(subCard).join("")}` : ""}
    ${isRegali() && !ords.length ? "" : `<h2 style="font-size:1.3rem;margin-top:10px">${isRegali() ? "Ordini del negozio pet" : "I tuoi ordini"}</h2>
    ${ords.length ? ords.map(orderCard).join("") : `<div class="card pad muted">Nessun ordine per ora.</div>`}`}
    <h2 style="font-size:1.3rem;margin-top:22px">I tuoi dati</h2>
    <form class="card pad" novalidate>
      <div class="row"><label class="f"><span>Nome e cognome</span><input class="in" id="me_name" value="${esc(c.name)}"></label><label class="f"><span>Cellulare</span><input class="in" id="me_phone" type="tel" value="${esc(c.phone || "")}"></label></div>
      <div class="row"><label class="f"><span>Comune</span><select class="in" id="me_city"><option value="">Scegli…</option>${zones().map(z => `<option ${c.city === z.comune ? "selected" : ""}>${esc(z.comune)}</option>`).join("")}<option ${c.city === "Altro" ? "selected" : ""} value="Altro">Altro comune</option></select></label>
        <label class="f"><span>Via e numero civico</span><input class="in" id="me_addr" value="${esc(c.address || "")}"></label></div>
      <label class="f"><span>Scala, piano, citofono</span><input class="in" id="me_addn" value="${esc(c.address_notes || "")}"></label>
      ${consentBoxes("me", c, 14)}
      <div class="row" style="justify-content:space-between"><button class="btn btn-pri" data-act="mesave" style="flex:0">Salva</button><button class="btn btn-ghost" data-act="signout" style="flex:0">Esci</button></div>
    </form>
    <p class="small muted" style="margin-top:12px">Per cambiare email o cancellare l'account scrivi a ${esc(company().mail)}.</p>
  </div>`;
}

/* ===== area staff: tema scuro e testata ridotta ===== */
function adminTheme() { try { return localStorage.getItem("ms_admin_tema") === "chiaro" ? "light" : "dark"; } catch { return "dark"; } }
function applyAdmin(on) {
  const h = document.documentElement;
  if (on) { h.dataset.admin = "1"; h.dataset.theme = adminTheme(); delete h.dataset.line; } else { delete h.dataset.admin; delete h.dataset.theme; if (S.ready && isFelpe()) h.dataset.line = "felpe"; else if (S.ready && isRegali()) h.dataset.line = "regali"; }
  const b = $("#themebtn"); if (b) b.innerHTML = h.dataset.theme === "dark" ? "☀️ <span>Chiaro</span>" : "🌙 <span>Scuro</span>";
  const br = $(".brand"); if (br) br.setAttribute("href", on ? "#/staff" : "#/");
  const m = document.querySelector("meta[name=theme-color]"); if (m) m.content = on && h.dataset.theme === "dark" ? "#121016" : "#0b4fb3";
}

/* ===== navigazione ===== */
function route() { const h = location.hash.replace(/^#\/?/, ""); const [page = "", arg = ""] = h.split("/"); return { page: page || "home", arg: decodeURIComponent(arg) }; }
async function render() {
  const app = $("#app"), r = route();
  const isNew = S.lastHash !== location.hash; S.lastHash = location.hash;
  document.body.dataset.page = r.page;
  applyAdmin(r.page === "staff");
  if (S.ready && isFelpe() && r.page !== "staff") { $$("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === r.page)); await window.Felpe.render(r, isNew); return; }
  if (S.ready && isRegali() && r.page !== "staff") { $$("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === r.page)); await window.Regali.render(r, isNew); return; }
  const dog = !S.ready || dogOn(); document.documentElement.toggleAttribute("data-nocane", !dog);
  if (!dog && S.ready) {
    if (r.page === "cane" || (r.page === "p" && S.byId[r.arg]?.species === "cane")) { location.replace("#/gatto"); return; }
    const before = S.cart.length; S.cart = S.cart.filter(l => S.byId[l.id]?.species !== "cane");
    if (S.cart.length !== before) { saveCart(); toast("Per ora vendiamo solo prodotti per il gatto: abbiamo tolto dal carrello quelli per il cane"); }
  }
  $$("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === r.page || (r.page === "p" && S.byId[r.arg]?.species === a.dataset.nav)));
  if (!S.ready) return;
  if (r.page === "staff") { await window.Staff.render(r.arg, isNew); if (isNew) scrollTo(0, 0); return; }
  if (r.page === "miei" && isNew) MINE.loaded = false;
  if (r.page === "cassa" && !shopOpen()) { location.replace("#/avvio"); return; }
  if (r.page === "cassa") initCheckout();
  const pages = { home: pageHome, gatto: () => pageShop("gatto"), cane: () => pageShop("cane"), p: () => pageProduct(r.arg), carrello: pageCart, cassa: pageCheckout,
    grazie: () => pageThanks(r.arg), miei: pageMine, avvio: pageLaunch, account: () => pageAccount(r.arg), abbonamento: pageSubscription, consegne: pageZones, info: pageInfo, privacy: pagePrivacy, cookie: pageCookie };
  app.innerHTML = (pages[r.page] || pageHome)();
  if (isNew) { scrollTo(0, 0); document.title = titleFor(r); }
}
function titleFor(r) {
  const t = { gatto: "Per il gatto", cane: "Per il cane", carrello: "Carrello", cassa: "Consegna e pagamento", miei: "I miei ordini", abbonamento: "Abbonamento", consegne: "Dove consegniamo", info: "Condizioni di vendita", avvio: "Apriamo a breve", account: "Il mio account", privacy: "Informativa privacy", cookie: "Cookie policy", grazie: "Ordine ricevuto" }[r.page];
  if (r.page === "p" && S.byId[r.arg]) return S.byId[r.arg].name + " · MicioShop";
  return t ? t + " · MicioShop" : "MicioShop · La pappa del tuo micio, portata fino in casa";
}

/* ===== azioni ===== */
const ACT = {
  close: closeModal,
  waitlist: async (el) => {
    const v = id => ($("#" + id)?.value || "").trim(), p = { name: v("wl_name"), phone: v("wl_phone"), email: v("wl_email"), city: v("wl_city"), promo_ok: $("#wl_promo").checked, profiling_ok: $("#wl_profiling").checked, privacy: $("#wl_privacy").checked };
    if (!p.name) return toast("Scrivi il tuo nome", 1);
    if (!p.phone && !p.email) return toast("Lascia il cellulare o l'email", 1);
    if (!p.privacy) return toast("Serve il consenso per poterti contattare", 1);
    el.disabled = true;
    try { const r = await crpc("join_waitlist", { p }); sessionStorage.setItem("ms_waitlist", r.code); scrollTo(0, 0); render(); }
    catch (e) { el.disabled = false; toast(errMsg(e), 1); }
  },
  signup: async (el) => {
    const v = id => ($("#" + id)?.value || "").trim(), email = v("ac_email"), pw = $("#ac_pw").value;
    if (!v("ac_name")) return toast("Scrivi nome e cognome", 1);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast("Email non valida", 1);
    if (pw.length < 8) return toast("La password deve avere almeno 8 caratteri", 1);
    if (!$("#ac_privacy").checked) return toast("Per iscriverti spunta la casella dell'Informativa privacy", 1);
    el.disabled = true;
    const { data, error } = await sbc.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin + "/",
      data: { tipo: "cliente", name: v("ac_name"), phone: v("ac_phone"), city: v("ac_city"), privacy: true, promo_ok: $("#ac_promo").checked, profiling_ok: $("#ac_profiling").checked } } });
    if (error) { el.disabled = false; return toast(authErr(error), 1); }
    if (!data.session) { el.closest("form").innerHTML = `<div class="note ok">📧 Ti abbiamo mandato un'email a <b>${esc(email)}</b>: apri il link per confermare l'account, poi accedi.</div>`; return; }
    await loadCustomer(); toast("Benvenuto in MicioShop! 🐾"); location.hash = "#/account"; render();
  },
  signin: async (el) => {
    const email = ($("#ac_email").value || "").trim(), pw = $("#ac_pw").value;
    if (!email || !pw) return toast("Scrivi email e password", 1);
    el.disabled = true;
    const { error } = await sbc.auth.signInWithPassword({ email, password: pw });
    if (error) { el.disabled = false; return toast(authErr(error), 1); }
    await loadCustomer(); S.co = null; render();
  },
  forgot: async () => {
    const email = ($("#ac_email").value || "").trim();
    if (!email) return toast("Scrivi prima la tua email", 1);
    const { error } = await sbc.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/" });
    if (error) return toast(authErr(error), 1);
    toast("Se l'email è registrata, ti arriva un link per scegliere una nuova password");
  },
  newpw: async (el) => {
    const a = $("#np1").value, b = $("#np2").value;
    if (a.length < 8) return toast("Almeno 8 caratteri", 1);
    if (a !== b) return toast("Le due password non coincidono", 1);
    el.disabled = true;
    const { error } = await sbc.auth.updateUser({ password: a });
    if (error) { el.disabled = false; return toast(authErr(error), 1); }
    S.recovery = false; toast("Password aggiornata"); await loadCustomer(); location.hash = "#/account";
  },
  mesave: async (el) => {
    const v = id => ($("#" + id)?.value || "").trim();
    el.disabled = true;
    try { S.cust = await crpc("customer_save_me", { p: { name: v("me_name"), phone: v("me_phone"), city: v("me_city"), address: v("me_addr"), address_notes: v("me_addn"), promo_ok: $("#me_promo").checked, profiling_ok: $("#me_profiling").checked } }); S.co = null; toast("Dati salvati"); render(); }
    catch (e) { el.disabled = false; toast(errMsg(e), 1); }
  },
  signout: async () => { await sbc.auth.signOut(); S.cust = null; S.co = null; updateAccountLink(); location.hash = "#/"; toast("Sei uscito dal tuo account"); },
  "close-nav": () => closeModal(),
  gdpr: () => gdprPanel(),
  cookieok: () => { LS.set("ms_cookie", { at: Date.now(), v: 1 }); const b = $("#cookiebar"); if (b) b.remove(); closeModal(); },
  wipe: () => {
    if (!confirm("Cancellare carrello, dati ricordati ed elenco dei tuoi ordini da questo telefono?")) return;
    ["ms_cart", "ms_sub", "ms_me", "ms_orders", "ms_subs", "ms_cookie", "ms-cliente"].forEach(k => { try { localStorage.removeItem(k); } catch { /* niente */ } });
    ["ms_last", "ms_phone"].forEach(k => sessionStorage.removeItem(k));
    if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k)));
    S.cart = []; S.me = null; S.sub = { on: false, weeks: 4 }; S.coupon = null; MINE = { orders: [], subs: [], loaded: false }; updateCartBadge();
    toast("Dati cancellati da questo dispositivo"); showCookieBar();
  },
  add: el => { setQty(el.dataset.id, qtyOf(el.dataset.id) + 1); refreshBuy(); toast("Aggiunto al carrello 🐾"); },
  qty: el => { setQty(el.dataset.id, qtyOf(el.dataset.id) + Number(el.dataset.d)); if (["carrello", "cassa"].includes(route().page)) render(); else refreshBuy(); },
  cat: el => { const f = S.filt[route().page]; f.cat = el.dataset.v; f.tag = ""; render(); },
  tag: el => { const f = S.filt[route().page]; f.tag = f.tag === el.dataset.v ? "" : el.dataset.v; render(); },
  clearf: () => { S.filt[route().page] = { cat: "", tag: "", q: "" }; render(); },
  subon: el => { S.sub.on = el.checked; saveCart(); render(); },
  weeks: el => { S.sub.weeks = +el.dataset.v; saveCart(); render(); },
  coupon: async () => {
    const v = ($("#cpn")?.value || "").trim(); if (!v) return toast("Scrivi il codice", 1);
    try { S.coupon = await crpc("coupon_info", { p_code: v, p_phone: S.me?.phone || null }); toast("Codice applicato"); render(); } catch (e) { toast(errMsg(e), 1); }
  },
  nocoupon: () => { S.coupon = null; render(); },
  nomin: (el, e) => { e.preventDefault(); toast(`L'ordine minimo è di ${eur(S.settings.ordineMinimo)}`, 1); },
  date: el => { S.co.delivery_date = el.dataset.v; renderDates(); },
  petadd: () => { if (S.co.pets.length >= 6) return; S.co.pets.push({ nome: "", specie: "gatto" }); $("#pets").innerHTML = petsHtml(); $$("#pets input").at(-1).focus(); },
  petdel: el => { S.co.pets.splice(+el.dataset.i, 1); $("#pets").innerHTML = petsHtml(); },
  placeorder: (el, e) => { e.preventDefault(); placeOrder(); },
  theme: () => { const next = adminTheme() === "dark" ? "chiaro" : "scuro"; try { localStorage.setItem("ms_admin_tema", next); } catch {} applyAdmin(true); },
  phoneoff: () => { setPhoneOrder(false); location.hash = "#/staff/giro"; },
  startsub: () => { S.sub.on = true; saveCart(); location.hash = "#/gatto"; toast("Aggiungi i prodotti: nel carrello trovi l'abbonamento già attivo"); },
  install: async () => { if (!S.installEvt) return; S.installEvt.prompt(); await S.installEvt.userChoice.catch(() => {}); S.installEvt = null; render(); },
  ocancel: async el => {
    const why = await ask("Annullare l'ordine?", { label: "Vuoi dirci perché? (facoltativo)", okText: "Sì, annulla l'ordine", danger: true });
    if (why === null) return;
    try { await crpc("customer_update", { p_token: el.dataset.t, p_action: "annulla", p_text: why }); toast("Ordine annullato"); await loadMine(); render(); } catch (e) { toast(errMsg(e), 1); }
  },
  oissue: async el => {
    const why = await ask("Segnala un problema", { label: "Cosa non va?", placeholder: "Es. manca un sacco di lettiera", required: 5, okText: "Invia" });
    if (!why) return;
    try { await crpc("customer_update", { p_token: el.dataset.t, p_action: "problema", p_text: why }); toast("Grazie, ti contattiamo al più presto"); await loadMine(); render(); } catch (e) { toast(errMsg(e), 1); }
  },
  sskip: el => { const s = MINE.subs.find(x => x.token === el.dataset.t); if (confirm(`Saltare la consegna di ${fmtDate(s.next_date)}?`)) subAct(el.dataset.t, "salta"); },
  sdate: el => { const s = MINE.subs.find(x => x.token === el.dataset.t); subDateModal(s, d => subAct(el.dataset.t, "data", d)); },
  sedit: el => { const s = MINE.subs.find(x => x.token === el.dataset.t); subEditModal(s, async (lines, w) => { if (w !== s.every_weeks) await crpc("subscription_action", { p_token: s.token, p_id: null, p_action: "frequenza", p_value: String(w) }).catch(e => toast(errMsg(e), 1)); await subAct(s.token, "prodotti", JSON.stringify(lines)); }); },
  spause: el => subAct(el.dataset.t, "pausa"),
  sresume: el => subAct(el.dataset.t, "riattiva"),
  scancel: async el => { const why = await ask("Annullare l'abbonamento?", { label: "Vuoi dirci perché? (facoltativo)", okText: "Sì, annulla", danger: true }); if (why !== null) subAct(el.dataset.t, "annulla", why); }
};
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const fn = ACT[el.dataset.act] || (window.Staff && window.Staff.ACT[el.dataset.act]) || (window.Felpe && window.Felpe.ACT[el.dataset.act]) || (window.Regali && window.Regali.ACT[el.dataset.act]);
  if (!fn) return;
  if (el.tagName === "BUTTON" || el.dataset.act === "nomin") e.preventDefault();
  fn(el, e);
});
document.addEventListener("change", e => {
  const el = e.target;
  if (el.matches("[data-act=subon]")) return; // gestito dal click
  if (el.dataset.co && S.co) {
    const k = el.dataset.co;
    S.co[k] = el.type === "checkbox" ? el.checked : el.value;
    if (k === "city") { S.co.delivery_date = ""; if (S.dates[el.value]) { S.co.delivery_date = S.dates[el.value][0] || ""; renderDates(); } else { renderDates(); loadDates(el.value); } }
    if (k === "payment") render();
  }
  if (el.dataset.pet !== undefined && S.co) S.co.pets[+el.dataset.pet][el.dataset.k] = el.value;
});
document.addEventListener("input", e => {
  const el = e.target;
  if (el.id === "q") {
    const f = S.filt[route().page]; f.q = el.value;
    clearTimeout(el._t); el._t = setTimeout(() => { const pos = el.selectionStart; render(); const q = $("#q"); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }, 220);
  }
  if (el.dataset.co && S.co && el.type !== "checkbox" && el.type !== "radio") S.co[el.dataset.co] = el.value;
  if (el.dataset.pet !== undefined && S.co) S.co.pets[+el.dataset.pet][el.dataset.k] = el.value;
  if (el.id === "cc") { const d = digits(el.value).slice(0, 19); el.value = d.replace(/(.{4})/g, "$1 ").trim(); S.co.card.num = el.value; }
  if (el.id === "ccexp") { let d = digits(el.value).slice(0, 4); if (d.length > 2) d = d.slice(0, 2) + "/" + d.slice(2); el.value = d; S.co.card.exp = d; }
  if (el.id === "cccvc") { el.value = digits(el.value).slice(0, 4); S.co.card.cvc = el.value; }
});
document.addEventListener("submit", e => e.preventDefault());
addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.installEvt = e; });

/* ===== avvio ===== */
(async function start() {
  updateCartBadge(); renderPhoneBar();
  sbc.auth.onAuthStateChange((ev) => {
    if (ev === "PASSWORD_RECOVERY") { S.recovery = true; location.hash = "#/account/password"; }
    if (ev === "SIGNED_IN" || ev === "SIGNED_OUT") setTimeout(() => loadCustomer().then(() => { if (["account", "avvio", "cassa"].includes(route().page)) render(); }), 0);
  });
  try { await loadCatalog(); }
  catch (e) { $("#app").innerHTML = `<div class="wrap empty"><div class="big">😿</div><h2>Non riusciamo a caricare il negozio</h2><p>${esc(errMsg(e))}</p><button class="btn btn-lilac" onclick="location.reload()">Riprova</button></div>`; return; }
  if (isFelpe()) window.Felpe.setup();
  else if (isRegali()) window.Regali.setup();
  $("#foot").innerHTML = footer();
  renderPhoneBar(); loadCustomer();
  const wa = digits(S.settings.whatsapp); if (wa) { const a = $("#wa"); a.href = `https://wa.me/${wa}`; a.hidden = false; }
  addEventListener("hashchange", render);
  render();
  const g = document.createElement("button"); g.className = "gdprbtn"; g.dataset.act = "gdpr"; g.title = "Privacy e cookie"; g.setAttribute("aria-label", "Privacy e cookie"); g.textContent = "🍪";
  document.body.appendChild(g);
  showCookieBar();
})();
