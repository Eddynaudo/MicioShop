"use strict";
/* MicioShop · Regali personalizzati e sorprese a domicilio (vetrina pubblica)
   Attivo quando settings.businessLine = "regali". Il negozio pet resta nel codice (app.js) per lo storico e il ritorno indietro.
   Prezzi, disponibilità, date e capacità li decide il database: qui c'è solo l'interfaccia. */
window.RG = {
  OCC: { solo_pensiero: "Solo perché ti penso", compleanno: "Compleanno", anniversario: "Anniversario", grazie: "Per dire grazie", nuova_casa: "Nuova casa", sorpresa: "Una sorpresa", altro: "Altro" },
  REL: { partner: "Partner", amico: "Amico o amica", famiglia: "Famiglia", collega: "Collega", cliente: "Cliente", altro: "Altro" },
  AGE: { "": "Preferisco non dirlo", giovane: "Fino a 18 anni", adulto: "Adulto", senior: "Over 65" },
  CAT: { fiori: "Fiori e piante", casa: "Casa e relax", dolci: "Dolci confezionati", artigianato: "Artigianato e personalizzati" },
  STYLE: { elegante: "Elegante", allegro: "Allegro", romantico: "Romantico", naturale: "Naturale", minimal: "Essenziale", classico: "Classico" },
  COLOR: { bianco: "Bianco", rosa: "Rosa", rosso: "Rosso", giallo: "Giallo", arancio: "Arancio", blu: "Blu", verde: "Verde", viola: "Viola", neutri: "Toni neutri" },
  AVOID: { alimenti: "Alimenti", profumazioni: "Profumazioni", alcol: "Alcol", frutta_a_guscio: "Frutta a guscio", glutine: "Glutine", lattosio: "Lattosio" },
  REQ: { nuova: "Ricevuta", in_lavorazione: "La stiamo preparando", preventivo_inviato: "Proposta inviata", accettata: "Proposta accettata", chiusa: "Chiusa", annullata: "Annullata" },
  QV: { bozza: "Bozza", da_verificare: "Da verificare", pronto: "Inviata", accettato: "Accettata", scaduto: "Scaduta", annullato: "Annullata", superato: "Superata" },
  PAY: { non_pagato: "Non pagato", in_attesa: "In attesa di pagamento", pagato: "Pagato", fallito: "Pagamento non riuscito", parzialmente_rimborsato: "Rimborsato in parte", rimborsato: "Rimborsato" },
  FUL: { da_confermare: "Da confermare", confermato: "Confermato", in_preparazione: "In preparazione", pronto_ritiro: "Pronto per il ritiro", in_consegna: "In consegna", consegnato: "Consegnato", consegna_fallita: "Consegna non riuscita", annullato: "Annullato" },
  EXC: { pagamento_dopo_scadenza: "Pagato dopo la scadenza della prenotazione", scadenza_pagamento: "Non pagato entro la scadenza", partner_rifiuta: "Il partner ha rifiutato", pagato_dopo_annullo: "Pagato dopo l'annullamento" },
  ce: c => eur(Number(c || 0) / 100),
  /* assistente IA: tutto passa dalla funzione server regali-ai (la chiave non è mai nel browser) */
  aiOn: () => !!(S.settings.regali && S.settings.regali.ai && S.settings.regali.ai.attiva),
  ai: async (task, body, client) => {
    let tok = SUPABASE_KEY;
    try { const { data } = await (client || sbc).auth.getSession(); if (data && data.session) tok = data.session.access_token; } catch (e) {}
    const r = await fetch(`${SUPABASE_URL}/functions/v1/regali-ai`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ task, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "L'assistente non è disponibile in questo momento");
    return j;
  },
  AI_NOTE: "Usiamo un servizio di intelligenza artificiale (Anthropic) solo quando premi il pulsante. Non inviamo nomi completi, telefoni o indirizzi.",
  img: p => p ? `${SUPABASE_URL}/storage/v1/object/public/media/${String(p).split("/").map(encodeURIComponent).join("/")}` : "",
  /* illustrazioni originali (non sono foto di prodotti) */
  art(cat, big) {
    const P = {
      fiori: `<rect width="200" height="200" fill="#f6ead8"/><path d="M100 185V105" stroke="#3f6b4a" stroke-width="5"/><path d="M100 150c-22-6-34-22-34-22s22-6 34 10M100 132c20-4 32-20 32-20s-20-4-32 10" fill="#5e8d63"/><g fill="#c8693a"><circle cx="100" cy="78" r="16"/><circle cx="78" cy="92" r="14"/><circle cx="122" cy="92" r="14"/><circle cx="86" cy="62" r="12"/><circle cx="114" cy="62" r="12"/></g><circle cx="100" cy="82" r="8" fill="#f2c14e"/><path d="M70 150h60l-10 38H80z" fill="#16355f"/>`,
      casa: `<rect width="200" height="200" fill="#ebeef4"/><rect x="62" y="96" width="76" height="80" rx="10" fill="#16355f"/><rect x="74" y="108" width="52" height="56" rx="6" fill="#f6ead8"/><path d="M100 64c10 10 10 20 0 28-10-8-10-18 0-28z" fill="#e9a23b"/><path d="M100 92v14" stroke="#16355f" stroke-width="4"/><path d="M40 176h120" stroke="#c8693a" stroke-width="5" stroke-linecap="round"/>`,
      dolci: `<rect width="200" height="200" fill="#f8e9e2"/><rect x="44" y="92" width="112" height="72" rx="12" fill="#c8693a"/><rect x="44" y="80" width="112" height="22" rx="8" fill="#16355f"/><path d="M100 80v84" stroke="#f2c14e" stroke-width="7"/><path d="M100 80c-16-26-40-18-30-4 6 8 30 4 30 4zm0 0c16-26 40-18 30-4-6 8-30 4-30 4z" fill="#f2c14e"/>`,
      artigianato: `<rect width="200" height="200" fill="#eef0e6"/><path d="M58 150c0-40 18-70 42-70s42 30 42 70z" fill="#c8693a"/><ellipse cx="100" cy="150" rx="42" ry="10" fill="#16355f"/><path d="M76 118h48M70 134h60" stroke="#f6ead8" stroke-width="4" stroke-linecap="round"/><path d="M128 52l18-18M138 62l14-6" stroke="#16355f" stroke-width="5" stroke-linecap="round"/>`,
      regalo: `<rect width="200" height="200" fill="#f6ead8"/><rect x="46" y="88" width="108" height="78" rx="10" fill="#16355f"/><rect x="40" y="70" width="120" height="26" rx="8" fill="#1f477d"/><path d="M100 70v96" stroke="#c8693a" stroke-width="10"/><path d="M100 70c-20-34-52-22-40-4 8 10 40 4 40 4zm0 0c20-34 52-22 40-4-8 10-40 4-40 4z" fill="#c8693a"/>`
    };
    return `<svg viewBox="0 0 200 200" ${big ? "" : 'width="100%" height="100%"'} preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrazione">${P[cat] || P.regalo}</svg>`;
  }
};

window.Regali = (() => {
  const G = window.RG, ce = G.ce;
  const R = { cfg: null, cat: null, loading: null, sugg: null, view: null, track: null };
  const D0 = () => ({ step: 1, zone: "", area: "", day: "", band: "", relation: "", age: "", rname: "", occasion: "", occ_note: "", budget: "", place: "", access: "",
    cats: [], colors: [], styles: [], avoid: [], avoid_cats: [], personal: false, prefs_note: "", wrap: "",
    offer: null, options: [], exclude: [], story: "", storySum: "", tone: "affettuoso", ideas: [], idea: null, card: { text: "", signature: "", source: "cliente", approved: false },
    surprise: true, discreet: true, buyer: {}, recipient: {}, invoice: false, billing: {}, terms: false, privacy: false, marketing: false });
  let D = Object.assign(D0(), LS.get("ms_gift_draft", {}));
  const save = () => LS.set("ms_gift_draft", D);
  const links = () => LS.get("ms_gift_links", []);
  const addLink = (code, token, kind) => { const l = links().filter(x => x.code !== code); l.unshift({ code, token, kind, at: Date.now() }); LS.set("ms_gift_links", l.slice(0, 30)); };
  const STEPS = ["Dove e quando", "Per chi", "Occasione", "Budget", "Gusti", "Proposte", "Biglietto", "Contatti", "Riepilogo"];

  async function load(force) {
    if (R.cfg && R.cat && !force) return;
    if (!R.loading) R.loading = Promise.all([crpc("gift_config"), crpc("gift_catalog")]).then(([c, k]) => { R.cfg = c; R.cat = k || []; }).finally(() => { R.loading = null; });
    return R.loading;
  }
  const bandLabel = id => (R.cfg?.fasce || []).find(b => b.id === id)?.label || id;
  const offerArt = o => o.image_path
    ? `<img src="${esc(G.img(o.image_path))}" alt="${esc(o.title)}" loading="lazy">${o.image_is_illustrative ? `<span class="rg-tag">Foto di esempio</span>` : ""}`
    : `${G.art(o.category)}<span class="rg-tag">Illustrazione, non è la foto del prodotto</span>`;
  const stateBadge = s => s === "pronto" ? `<span class="rg-badge ok">Prezzo e disponibilità confermati</span>` : `<span class="rg-badge wait">Da confermare</span>`;
  const chip = (act, v, on, label, extra = "") => `<button type="button" class="rg-chip ${on ? "on" : ""}" data-act="${act}" data-v="${esc(v)}" aria-pressed="${on ? "true" : "false"}" ${extra}>${label}</button>`;

  /* ===== testata, menu e piè di pagina della linea Regali ===== */
  function setup() {
    document.documentElement.dataset.line = "regali";
    if (S.settings.demo && !$("#rgdemo")) { const d = document.createElement("div"); d.id = "rgdemo"; d.className = "rg-demo"; d.textContent = "Dimostrazione — non acquistabile: partner e prodotti sono inventati"; document.body.prepend(d); }
    const nav = $(".top .nav");
    if (nav) nav.innerHTML = [["crea", "Crea il regalo"], ["idee", "Idee regalo"], ["come", "Come funziona"], ["consegne", "Dove consegniamo"], ["regali", "I miei regali"]]
      .map(([k, l]) => `<a href="#/${k}" data-nav="${k}">${l}</a>`).join("");
    const m = $(".mnav");
    if (m) m.innerHTML = [["home", "", "Home", '<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'],
      ["crea", "crea", "Crea", '<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M3 9h18M12 9v11M12 9c-2-4-6-4-5-1 1 2 5 1 5 1zm0 0c2-4 6-4 5-1-1 2-5 1-5 1z"/>'],
      ["idee", "idee", "Idee", '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>'],
      ["regali", "regali", "I miei", '<path d="M4 7h16v13H4z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/>'],
      ["account", "account", "Account", '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>']]
      .map(([k, h, l, d]) => `<a href="#/${h}" data-nav="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${l}</a>`).join("");
    const b = $(".brand b"); if (b) b.innerHTML = `<i>Micio<span>Shop</span></i><small>Regali personalizzati e sorprese a domicilio</small>`;
    document.title = "MicioShop · Regali personalizzati e sorprese a domicilio";
    const md = document.querySelector('meta[name="description"]'); if (md) md.content = "Tu scegli il pensiero, noi curiamo il regalo: regali personalizzati con biglietto e consegna a domicilio a Chiavari e Lavagna. Prezzo finale chiaro prima di pagare.";
  }
  function footer() {
    const st = S.settings, wa = digits(st.whatsapp), c = company();
    return `<div class="wrap">
      <div><a class="brand" href="#/"><img src="img/logo.webp" alt="" width="52" height="52"><b>Micio<span>Shop</span></b></a>
        <p class="muted" style="margin-top:10px;max-width:30em">Tu scegli il pensiero. Noi curiamo il regalo. Consegne a Chiavari e Lavagna.</p></div>
      <div><b>Regali</b><a href="#/crea">Crea il regalo</a><a href="#/idee">Idee regalo</a><a href="#/come">Come funziona</a><a href="#/consegne">Dove consegniamo</a><a href="#/regali">I miei regali</a></div>
      <div><b>Contatti</b>${st.telefono ? `<a href="tel:${esc(digits(st.telefono))}">${esc(st.telefono)}</a>` : ""}${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ""}${st.email ? `<a href="mailto:${esc(st.email)}">${esc(st.email)}</a>` : ""}<a href="#/info">Condizioni di vendita</a><a href="#/privacy">Privacy</a><a href="#/cookie">Cookie</a><a href="#/staff">Area staff</a></div>
      <div class="legal">© ${new Date().getFullYear()} ${esc(c.name)}${c.piva ? ` - P.IVA ${esc(c.piva)}` : ""}</div>
    </div>`;
  }

  /* ===== router ===== */
  const TITLES = { home: "", crea: "Crea il regalo", idee: "Idee regalo", come: "Come funziona", consegne: "Dove consegniamo", regali: "I miei regali", t: "Il tuo regalo", p: "La tua proposta", info: "Condizioni di vendita", account: "Il mio account", privacy: "Informativa privacy", cookie: "Cookie policy" };
  async function render(r, isNew) {
    const app = $("#app");
    const pages = { home: pHome, crea: pCrea, idee: pIdee, come: pCome, consegne: pZone, regali: pMiei, t: () => pTrack(r.arg), p: () => pQuote(r.arg), info: pInfo };
    const shared = { privacy: pagePrivacy, cookie: pageCookie, account: () => pageAccount(r.arg) };
    if (!pages[r.page] && !shared[r.page]) { location.replace("#/"); return true; }
    if (pages[r.page] && ["home", "crea", "idee", "consegne", "come"].includes(r.page) && (!R.cfg || !R.cat)) {
      app.innerHTML = `<div class="loading"><span class="spin"></span> Un attimo…</div>`;
      try { await load(); } catch (e) { app.innerHTML = errBox(e); return true; }
    }
    try { app.innerHTML = await (pages[r.page] || shared[r.page])(); }
    catch (e) { app.innerHTML = errBox(e); }
    after(r.page);
    if (isNew) { scrollTo(0, 0); document.title = (TITLES[r.page] ? TITLES[r.page] + " · " : "") + "MicioShop · Regali personalizzati e sorprese a domicilio"; }
    return true;
  }
  const errBox = e => `<div class="wrap empty"><div class="big">✉️</div><h2>Non riusciamo a caricare la pagina</h2><p>${esc(errMsg(e))}</p><button class="btn btn-pri" onclick="location.reload()">Riprova</button></div>`;
  function after(page) {
    if (page === "crea") { const t = $("#rg_card"); if (t) cardPreview(); }
  }

  /* ===== home ===== */
  function pHome() {
    const ex = (R.cat || []).filter(o => o.state === "pronto" && o.from_total_cents).slice(0, 3);
    return `
    <section class="rg-hero"><div class="wrap">
      <div class="rg-hero-txt">
        <p class="rg-eyebrow">Regali personalizzati e sorprese a domicilio</p>
        <h1>Tu scegli il pensiero.<br><em>Noi curiamo il regalo.</em></h1>
        <p class="rg-lead">Ci dici a chi è, che cosa ama e quanto vuoi spendere. Ti proponiamo regali davvero disponibili, con il prezzo finale già comprensivo di confezione, biglietto e consegna. Lo portiamo noi, a Chiavari e Lavagna.</p>
        <div class="rg-cta"><a class="btn btn-warm btn-lg" href="#/crea">Troviamo il regalo giusto</a><a class="btn btn-ghost btn-lg" href="#/come">Come funziona</a></div>
        <ul class="rg-promise"><li>Prezzo finale prima di pagare</li><li>Paghi solo una proposta confermata</li><li>Biglietto scritto da te, mai il prezzo nel pacco</li></ul>
      </div>
      <div class="rg-hero-art" aria-hidden="true">${heroArt()}</div>
    </div></section>
    <section class="rg-sec"><div class="wrap">
      <h2 class="rg-h2">Per quale occasione?</h2>
      <div class="rg-occ">${Object.entries(G.OCC).map(([k, l]) => `<a href="#/crea" class="rg-occ-i" data-act="rgocc" data-v="${k}"><span>${l}</span></a>`).join("")}</div>
    </div></section>
    ${ex.length ? `<section class="rg-sec"><div class="wrap"><div class="rg-head"><h2 class="rg-h2">Alcune idee pronte</h2><a href="#/idee">Tutte le idee →</a></div>
      <div class="rg-grid">${ex.map(offerCard).join("")}</div></div></section>` : ""}
    <section class="rg-sec rg-steps-sec"><div class="wrap">
      <h2 class="rg-h2">Come funziona</h2>
      <ol class="rg-steps">
        <li><b>Racconti il pensiero</b><span>A chi è, com'è, l'occasione e i suoi gusti. Più ci racconti, più l'idea sarà azzeccata. Bastano pochi minuti, senza registrarti.</span></li>
        <li><b>Ricevi la proposta</b><span>Fino a tre idee realizzabili in quella data, oppure una proposta su misura preparata da noi. Vedi il totale con tutto incluso.</span></li>
        <li><b>Confermi e lo portiamo</b><span>Approvi il biglietto, paghi con un link sicuro e consegniamo nella fascia scelta. Ti avvisiamo a consegna fatta.</span></li>
      </ol>
    </div></section>
    ${coverage()}
    <section class="rg-sec"><div class="wrap" style="max-width:820px"><h2 class="rg-h2">Domande frequenti</h2>${faq()}</div></section>
    <section class="rg-sec"><div class="wrap"><div class="rg-band"><div><h2>Un pensiero, senza pensieri.</h2><p>Anche senza ricorrenza: a volte il regalo più bello è quello che non si aspetta nessuno.</p></div><a class="btn btn-warm btn-lg" href="#/crea">Inizia ora</a></div></div></section>`;
  }
  function heroArt() {
    return `<svg viewBox="0 0 420 420" role="img" aria-label="Illustrazione di un regalo con un gatto">
      <circle cx="210" cy="210" r="190" fill="#f1e2cc"/>
      <path d="M96 318c40-14 80-14 120 0s80 14 120 0" stroke="#e5cfae" stroke-width="10" fill="none" stroke-linecap="round"/>
      <rect x="120" y="190" width="180" height="130" rx="14" fill="#16355f"/><rect x="108" y="160" width="204" height="44" rx="12" fill="#1f477d"/>
      <path d="M210 160v160" stroke="#c8693a" stroke-width="18"/><path d="M108 182h204" stroke="#c8693a" stroke-width="0"/>
      <path d="M210 160c-34-58-92-38-72-8 14 18 72 8 72 8zm0 0c34-58 92-38 72-8-14 18-72 8-72 8z" fill="#c8693a"/>
      <rect x="236" y="236" width="70" height="44" rx="6" fill="#fbf7f0" transform="rotate(-8 271 258)"/><path d="M246 252h44M246 264h30" stroke="#c8693a" stroke-width="4" stroke-linecap="round" transform="rotate(-8 271 258)"/>
      <g transform="translate(250 96)"><path d="M10 64c0-30 16-46 38-46s38 16 38 46" fill="#141218"/><path d="M14 34l-4-28 22 16M82 34l4-28-22 16" fill="#141218"/>
        <circle cx="34" cy="44" r="5" fill="#f2c14e"/><circle cx="62" cy="44" r="5" fill="#f2c14e"/><path d="M44 56l4 4 4-4" stroke="#f1e2cc" stroke-width="2" fill="none"/>
        <path d="M18 64h60" stroke="#141218" stroke-width="10" stroke-linecap="round"/></g>
      <path d="M86 140c6-16 22-20 30-8-12 2-20 10-30 8zM330 300c10-12 26-10 30 4-12-2-22 2-30-4z" fill="#5e8d63"/>
    </svg>`;
  }
  function coverage() {
    const c = R.cfg || {};
    return `<section class="rg-sec"><div class="wrap"><div class="rg-cover">
      <div><h2 class="rg-h2">Dove e quando consegniamo</h2><p class="muted">Partiamo da ${(c.zone || []).map(z => esc(z.comune)).join(" e ")}; a breve da Recco a Sestri Levante. Hai esigenze particolari? Scrivici: accettiamo le richieste e le valutiamo.</p><a class="btn btn-pri btn-sm" href="#/consegne" style="margin-top:14px;display:inline-flex;flex:0">Dove consegniamo →</a></div>
      <ul>${(c.zone || []).map(z => `<li><b>${esc(z.comune)}</b><span>Consegna ${ce(z.consegnaCent)}</span></li>`).join("")}
        ${(c.fasce || []).map(f => `<li><b>Fascia</b><span>${esc(f.label)}</span></li>`).join("")}
        <li><b>Preavviso</b><span>almeno ${esc(c.preavvisoOre || 24)} ore</span></li></ul>
    </div></div></section>`;
  }
  const FAQ = [
    ["Posso fare un regalo senza una ricorrenza?", "Certo. «Solo perché ti penso» è una delle occasioni che puoi scegliere: niente date da indicare, nessun profilo obbligatorio."],
    ["Devo indicare quanto spendere?", "No, è facoltativo. Se hai un'idea di prezzo scrivila (regalo, confezione, servizio e consegna compresi) e ne teniamo conto; il prezzo finale lo definiamo noi in base all'idea e lo vedi nella proposta prima di pagare."],
    ["Come funziona la sorpresa?", "Se scegli «sorpresa», contattiamo chi riceve solo per accordarci sulla consegna, senza svelare il regalo. Nel pacco non mettiamo mai il prezzo: le ricevute arrivano solo a te."],
    ["Quando mi confermate?", "Se scegli un'idea con prezzo e disponibilità confermati, ti mandiamo la proposta da approvare in poche ore lavorative. Per le richieste su misura verifichiamo con il negozio partner e ti rispondiamo appena possibile, prima della scadenza utile per la data."],
    ["E se un prodotto non è disponibile?", "Non lo sostituiamo di nascosto: ti proponiamo un'alternativa con l'eventuale nuovo totale e procediamo solo se l'approvi. Se non va bene, ti rimborsiamo."],
    ["E se chi riceve non è in casa?", "Proviamo a contattare il referente che ci hai indicato. Se la consegna non riesce ti avvisiamo e concordiamo un nuovo passaggio."],
    ["In quali zone e orari consegnate?", "Per ora a Chiavari e Lavagna, in due fasce orarie. Le date disponibili le vedi nel primo passo."],
    ["Posso annullare?", "Prima del pagamento sì, senza costi. Dopo, dipende dal tipo di prodotto: fiori e articoli personalizzati non si possono restituire una volta preparati. Trovi tutto nelle condizioni di vendita."],
    ["La foto è il prodotto esatto?", "Quando la foto è un esempio lo scriviamo. Fiori e prodotti artigianali possono variare leggermente per colore e forma; il contenuto è quello descritto nella proposta."]
  ];
  const faq = (n) => (n ? FAQ.slice(0, n) : FAQ).map(([q, a], i) => `<details class="rg-faq" ${i === 0 ? "open" : ""}><summary>${q}</summary><p>${a}</p></details>`).join("");

  function offerCard(o) {
    return `<article class="rg-card">
      <div class="rg-art">${offerArt(o)}</div>
      <div class="rg-body"><div class="rg-meta">${esc(G.CAT[o.category] || "")}</div><h3>${esc(o.title)}</h3>
        ${o.summary ? `<p class="muted">${esc(o.summary)}</p>` : ""}
        ${o.contents?.length ? `<p class="small">Contiene: ${o.contents.map(esc).join(", ")}</p>` : ""}
        <div class="rg-foot">${o.from_total_cents ? `<span class="rg-price">da ${ce(o.from_total_cents)}<small>tutto compreso</small></span>` : `<span class="small muted">Prezzo nella proposta</span>`}${stateBadge(o.state)}</div>
        <button class="btn btn-pri btn-block" data-act="rgpick" data-id="${esc(o.id)}">Scegli questa idea</button></div>
    </article>`;
  }

  /* ===== idee regalo ===== */
  function pIdee() {
    const f = R.ideeCat || "";
    const list = (R.cat || []).filter(o => !f || o.category === f);
    return `${pageHead("Idee regalo", "Solo idee realmente disponibili presso i nostri partner. Il prezzo «da» comprende regalo, servizio e consegna più economica.")}
    <div class="wrap" style="padding-bottom:34px">
      <div class="chips" role="group" aria-label="Categorie">${chip("rgcat", "", !f, "Tutte")}${Object.entries(G.CAT).map(([k, l]) => chip("rgcat", k, f === k, l)).join("")}</div>
      ${list.length ? `<div class="rg-grid" style="margin-top:16px">${list.map(offerCard).join("")}</div>`
        : `<div class="rg-empty"><div>${G.art("regalo", 1)}</div><div><h2>Stiamo selezionando i primi negozi</h2>
           <p>Non pubblichiamo idee finché prezzo e disponibilità non sono confermati con il negozio partner. Intanto puoi raccontarci il tuo pensiero: ti prepariamo una proposta su misura, senza impegno.</p>
           <a class="btn btn-warm" href="#/crea">Racconta il tuo pensiero</a></div></div>`}
    </div>`;
  }

  /* ===== come funziona ===== */
  function pCome() {
    return `${pageHead("Come funziona", "Un servizio semplice e trasparente: sai sempre che cosa compri, quanto costa e quando arriva.")}
    <div class="wrap" style="max-width:860px;padding-bottom:34px">
      <ol class="rg-steps rg-steps-lg">
        <li><b>Raccontaci il pensiero</b><span>Comune, via, giorno e fascia; a chi è e com'è; l'occasione; se vuoi, un'idea di prezzo; che cosa ama e che cosa evitare. Non chiediamo età precisa né genere.</span></li>
        <li><b>Scegli tra proposte vere</b><span>Ti mostriamo idee pensate per quella persona e, se ci sono, i regali già pronti nei negozi partner. Scegli quella che ti piace: la valutiamo noi e ti mandiamo la proposta con il prezzo.</span></li>
        <li><b>Personalizzi</b><span>Scrivi il biglietto (o parti da un suggerimento), lo rileggi nell'anteprima e lo approvi: stampiamo esattamente quello. Scegli la confezione con il suo prezzo indicato.</span></li>
        <li><b>Ricevi la proposta definitiva</b><span>Con contenuto, data, fascia e totale con IVA. Ha una scadenza: se qualcosa cambia ti mandiamo una nuova versione da approvare.</span></li>
        <li><b>Paghi e consegniamo</b><span>Paghi con un link sicuro. Prepariamo il regalo solo dopo il pagamento e lo consegniamo noi. Ti avvisiamo a consegna fatta.</span></li>
      </ol>
      <h2 class="rg-h2" style="margin-top:28px">Gli stati del tuo regalo</h2>
      <div class="rg-states"><span>Ricevuta</span><span>Proposta inviata</span><span>Accettata</span><span>Pagato</span><span>In preparazione</span><span>In consegna</span><span>Consegnato</span></div>
      <p class="muted small">Finché non vedi «Pagato» e «Confermato», la data non è garantita: la proposta indica fino a quando è valida.</p>
      <h2 class="rg-h2" style="margin-top:28px">Domande frequenti</h2>${faq()}
      <div style="margin-top:22px"><a class="btn btn-warm btn-lg" href="#/crea">Troviamo il regalo giusto</a></div>
    </div>`;
  }
  function pZone() {
    const c = R.cfg || {};
    const days = {}; (c.giorni || []).forEach(g => { (days[g.zone] = days[g.zone] || []).push(g); });
    return `${pageHead("Dove consegniamo", "Consegniamo noi, a mano, nella fascia oraria scelta.")}
    <div class="wrap" style="max-width:860px;padding-bottom:34px">
      <div class="rg-zones">${(c.zone || []).map(z => `<div class="card pad"><h3>${esc(z.comune)}</h3><p>Consegna <b>${ce(z.consegnaCent)}</b> · prossimi giorni disponibili:</p>
        <p class="small">${(days[z.comune] || []).slice(0, 8).map(g => fmtDate(g.day, { weekday: "short", day: "numeric", month: "short" })).join(" · ") || "nessuno nei prossimi giorni"}</p>
        ${(z.esclusioni || []).length ? `<p class="small muted">Non consegniamo in: ${z.esclusioni.map(esc).join(", ")}</p>` : ""}</div>`).join("")}</div>
      <div class="card pad" style="margin-top:14px"><h3>Fasce orarie</h3><p>${(c.fasce || []).map(f => esc(f.label)).join(" · ")}</p>
        <p class="small muted">Preavviso minimo ${esc(c.preavvisoOre || 24)} ore; alcuni prodotti ne richiedono di più (lo vedi nella proposta). Domeniche e giorni di chiusura esclusi.</p></div>
      <div class="card pad rg-soon" style="margin-top:14px"><h3>Presto da Recco a Sestri Levante</h3><p>A breve la zona di consegna si allargherà a tutta la costa da <b>Recco</b> a <b>Sestri Levante</b>.</p></div>
      <div class="card pad" style="margin-top:14px"><h3>Hai un'esigenza particolare?</h3><p>Un altro comune, un orario speciale, una consegna fuori dal solito: scrivici. Accettiamo le richieste e le valutiamo una per una; ti diciamo noi se si può fare e quanto costa.</p>${contactBtns("Ciao, ho un'esigenza particolare per la consegna di un regalo: ")}</div>
    </div>`;
  }
  function contactBtns(text) {
    const st = S.settings, wa = digits(st.whatsapp);
    return `<div class="row" style="gap:8px;flex-wrap:wrap">${wa ? `<a class="btn btn-pri btn-sm" style="flex:0" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(text)}">Scrivici su WhatsApp</a>` : ""}${st.email ? `<a class="btn btn-ghost btn-sm" style="flex:0" href="mailto:${esc(st.email)}?subject=${encodeURIComponent("Richiesta regalo")}">Scrivici un'email</a>` : ""}</div>`;
  }

  /* ===== configuratore ===== */
  function pCrea() {
    const s = Math.min(Math.max(1, D.step), 9);
    const bar = `<div class="rg-progress" aria-label="Passo ${s} di 9"><div class="rg-pbar"><i style="width:${Math.round((s - 1) / 8 * 100)}%"></i></div>
      <ol>${STEPS.map((l, i) => `<li class="${i + 1 === s ? "on" : i + 1 < s ? "done" : ""}">${i + 1 < s ? `<button type="button" data-act="rgstep" data-v="${i + 1}">${l}</button>` : `<span>${l}</span>`}</li>`).join("")}</ol></div>`;
    const body = [null, s1, s2, s3, s4, s5, s6, s7, s8, s9][s]();
    return `<div class="rg-flow"><div class="wrap" style="max-width:860px">
      <div class="rg-flow-head"><p class="rg-eyebrow">Passo ${s} di 9</p><button type="button" class="lnk small" data-act="rgreset">Ricomincia</button></div>
      ${bar}<form class="card pad rg-step" id="rgform" novalidate>${body}</form></div></div>`;
  }
  const nav = (next = "Avanti", opts = {}) => `<div class="rg-nav">${D.step > 1 ? `<button type="button" class="btn btn-ghost" data-act="rgback">Indietro</button>` : "<span></span>"}
    <button type="button" class="btn ${opts.warm ? "btn-warm" : "btn-pri"}" data-act="${opts.act || "rgnext"}" ${opts.disabled ? "disabled" : ""}>${next}</button></div>`;
  const PLACES = { casa: "Appartamento", condominio: "Condominio con portineria", casa_indipendente: "Casa indipendente o villa", attivita: "Attività o negozio", ufficio: "Ufficio", altro: "Altro" };
  function s1() {
    const c = R.cfg || {}, days = (c.giorni || []).filter(g => g.zone === D.zone && g.bands.some(b => b.ok));
    const z = (c.zone || []).find(x => x.comune === D.zone);
    const day = days.find(g => g.day === D.day);
    return `<h1 class="rg-q">Dove e quando lo consegniamo?</h1>
      <p class="muted">Partiamo da Chiavari e Lavagna. Il giorno e la fascia ci servono per proporti solo regali che arrivano davvero in tempo.</p>
      <div class="rg-field"><span class="rg-lbl">Comune</span><div class="chips">${(c.zone || []).map(x => chip("rgzone", x.comune, D.zone === x.comune, esc(x.comune))).join("")}${chip("rgzone", "__altro", D.zone === "__altro", "Altro comune")}</div></div>
      ${D.zone === "__altro" ? `<div class="note" style="margin-top:10px">A breve consegneremo da Recco a Sestri Levante. Per altri comuni o esigenze particolari scrivici: accettiamo la richiesta e la valutiamo noi.</div>${contactBtns("Ciao, vorrei un regalo con consegna a ")}` : ""}
      ${z ? `<label class="f"><span>Via o frazione <b class="rg-req">*</b></span><input class="in" data-rg="area" value="${esc(D.area)}" maxlength="80" placeholder="Per esempio: Corso Garibaldi, oppure frazione Sanguineto" autocomplete="address-line1">
        <small>Ci serve per organizzare il giro delle consegne.${(z.esclusioni || []).length ? ` Non consegniamo in: ${z.esclusioni.map(esc).join(", ")}.` : ""}</small></label>
      <div class="rg-field"><span class="rg-lbl">Che tipo di luogo è? <b class="rg-req">*</b></span><div class="chips wrap">${Object.entries(PLACES).map(([k, l]) => chip("rgset", k, D.place === k, l, 'data-k="place"')).join("")}</div></div>
      <label class="f"><span>Dettagli della zona e dell'ingresso</span><textarea class="in" data-rg="access" maxlength="300" rows="2" placeholder="Per esempio: cancello verde in fondo alla salita, entrata dal cortile, negozio aperto 9–13, parcheggio difficile">${esc(D.access)}</textarea><small>Entrate particolari, scale, cancelli, orari dell'attività: tutto ciò che aiuta chi consegna.</small></label>
      <div class="rg-field"><span class="rg-lbl">Giorno</span>${days.length ? `<div class="chips rg-days">${days.map(g => chip("rgday", g.day, D.day === g.day,
          `<b>${fmtDate(g.day, { day: "numeric" })}</b><small>${fmtDate(g.day, { weekday: "short", month: "short" })}</small>`, g.bands.some(b => b.ok) ? "" : "disabled")).join("")}</div>`
        : `<p class="muted">Nessun giorno disponibile nelle prossime settimane.</p>`}</div>
      ${day ? `<div class="rg-field"><span class="rg-lbl">Fascia oraria</span><div class="chips">${day.bands.map(b => chip("rgband", b.id, D.band === b.id, esc(bandLabel(b.id)) + (b.ok ? "" : " · piena"), b.ok ? "" : "disabled")).join("")}</div></div>` : ""}` : ""}
      ${nav("Avanti", { disabled: !(z && D.day && D.band && D.place) })}`;
  }
  function s2() {
    return `<h1 class="rg-q">Per chi è il regalo?</h1>
      <div class="rg-field"><span class="rg-lbl">Che cosa è per te</span><div class="chips">${Object.entries(G.REL).map(([k, l]) => chip("rgset", k, D.relation === k, l, 'data-k="relation"')).join("")}</div></div>
      <label class="f"><span>Nome (facoltativo, lo usiamo solo per il biglietto e la consegna)</span><input class="in" data-rg="rname" value="${esc(D.rname)}" maxlength="60"></label>
      <div class="rg-field"><span class="rg-lbl">Fascia d'età (facoltativa)</span><div class="chips">${Object.entries(G.AGE).map(([k, l]) => chip("rgset", k, D.age === k, l, 'data-k="age"')).join("")}</div></div>
      ${nav("Avanti", { disabled: !D.relation })}`;
  }
  function s3() {
    return `<h1 class="rg-q">C'è un'occasione?</h1><p class="muted">Va benissimo anche «solo perché ti penso»: raccontaci il motivo.</p>
      <div class="rg-occ rg-occ-sm">${Object.entries(G.OCC).map(([k, l]) => `<button type="button" class="rg-occ-i ${D.occasion === k ? "on" : ""}" data-act="rgset" data-k="occasion" data-v="${k}" aria-pressed="${D.occasion === k}"><span>${l}</span></button>`).join("")}</div>
      <label class="f" style="margin-top:12px"><span>Raccontaci l'occasione <b class="rg-req">*</b></span><textarea class="in" data-rg="occ_note" maxlength="600" rows="3" placeholder="Per esempio: compie 40 anni, ha appena cambiato lavoro, vogliamo festeggiare il suo coraggio…">${esc(D.occ_note)}</textarea><small>Più dettagli ci dai, più l'idea sarà azzeccata · <span id="rg_cnt_occ">${D.occ_note.length}</span>/600</small></label>
      ${nav("Avanti", { disabled: !D.occasion })}`;
  }
  function s4() {
    const c = R.cfg || {}, min = (c.budgetMinCent || 2500) / 100, max = (c.budgetMaxCent || 100000) / 100;
    const none = D.budget === "" || D.budget == null, v = Number(D.budget), bad = !none && !(v > 0);
    return `<h1 class="rg-q">Avevi un'idea di prezzo?</h1>
      <p class="rg-hint"><b>Facoltativo.</b> Il prezzo lo definiamo noi in base all'idea e lo vedi nella proposta prima di pagare: adesso non paghi nulla. Se hai una cifra in mente (regalo, confezione e consegna compresi) ne teniamo conto.</p>
      <div class="chips">${chip("rgbud", "", none, "Nessuna idea, decidete voi")}${[30, 50, 80, 120, 200].map(x => chip("rgbud", x, !none && v === x, "circa " + x + " €")).join("")}</div>
      <div class="rg-budget"><input type="range" min="${min}" max="${Math.min(max, 400)}" step="5" value="${Math.min(Math.max(v || 50, min), Math.min(max, 400))}" data-rg="budget" aria-label="Idea di prezzo">
        <label class="rg-eur"><span class="sr">Idea di prezzo in euro</span><input class="in" inputmode="decimal" data-rg="budget" value="${esc(D.budget)}" placeholder="—"><b>€</b></label></div>
      <p id="rg_bud_err" class="rg-err" ${bad ? "" : "hidden"}>Scrivi una cifra in euro, oppure scegli «Nessuna idea».</p>
      ${nav("Avanti", { disabled: bad })}`;
  }
  function s5() {
    const c = R.cfg || {};
    const cats = [...Object.entries(G.CAT), ["personalizzati", "Regali personalizzati"], ["non_so", "Non so, consigliatemi voi"]];
    return `<h1 class="rg-q">Chi è e che cosa gli o le piace?</h1><p class="muted">Il racconto è indispensabile; le opzioni sotto sono facoltative.</p>
      <div class="rg-ai"><div class="rg-ai-h"><span class="rg-ai-ico" aria-hidden="true">✦</span><div><b>Raccontaci chi è <span class="rg-req">*</span></b><span class="small muted">Carattere, passioni, abitudini, cosa lo o la fa sorridere: è da qui che nascono le idee migliori.</span></div></div>
        <textarea class="in" data-rg="story" maxlength="800" rows="4" placeholder="Per esempio: mia sorella, 35 anni, fa l'infermiera e corre sempre; adora le piante, il rosa antico e le colazioni lente la domenica; non beve alcolici">${esc(D.story || "")}</textarea>
        <small class="muted"><span id="rg_cnt_story">${(D.story || "").length}</span>/800 · almeno una frase</small>
        ${G.aiOn() ? `<div class="row" style="gap:8px;justify-content:flex-start;align-items:center"><button type="button" class="btn btn-ghost btn-sm" style="flex:0" data-act="rggusti">✦ Compila le preferenze con l'assistente</button>${D.storySum ? `<span class="small">Ho capito: ${esc(D.storySum)}</span>` : ""}</div>
        <small class="muted">${G.AI_NOTE}</small>` : ""}</div>
      <div class="rg-field"><span class="rg-lbl">Tipo di regalo</span><div class="chips wrap">${cats.map(([k, l]) => chip("rgtog", k, k === "personalizzati" ? D.personal : D.cats.includes(k), l, 'data-k="cats"')).join("")}</div></div>
      <div class="rg-field"><span class="rg-lbl">Colori preferiti</span><div class="chips wrap">${Object.entries(G.COLOR).map(([k, l]) => chip("rgtog", k, D.colors.includes(k), `<i class="rg-dot c-${k}"></i>${l}`, 'data-k="colors"')).join("")}</div></div>
      <div class="rg-field"><span class="rg-lbl">Stile</span><div class="chips wrap">${Object.entries(G.STYLE).map(([k, l]) => chip("rgtog", k, D.styles.includes(k), l, 'data-k="styles"')).join("")}</div></div>
      <div class="rg-field"><span class="rg-lbl">Da evitare</span><div class="chips wrap">${Object.entries(G.AVOID).map(([k, l]) => chip("rgtog", k, D.avoid.includes(k), l, 'data-k="avoid"')).join("")}
        ${Object.entries(G.CAT).map(([k, l]) => chip("rgtog", k, D.avoid_cats.includes(k), "No " + l.toLowerCase(), 'data-k="avoid_cats"')).join("")}</div>
        <small class="muted">Non ti chiediamo diagnosi: escludiamo i prodotti che, secondo la scheda approvata dal negozio, contengono ciò che indichi. Per allergie importanti verifica sempre la scheda nella proposta.</small></div>
      ${(c.confezioni || []).length ? `<div class="rg-field"><span class="rg-lbl">Confezione</span><div class="chips wrap">${chip("rgset", "", !D.wrap, "Quella standard", 'data-k="wrap"')}${c.confezioni.map(w => chip("rgset", w.id, D.wrap === w.id, `${esc(w.name)} · ${w.price_cents ? "+" + ce(w.price_cents) : "inclusa"}`, 'data-k="wrap"')).join("")}</div></div>` : ""}
      <label class="f"><span>Altro da sapere (facoltativo)</span><input class="in" data-rg="prefs_note" maxlength="300" value="${esc(D.prefs_note)}" placeholder="Per esempio: niente fiori recisi, ama le piante grasse"></label>
      ${nav("Mostrami le proposte", { warm: true })}`;
  }
  const suggArgs = () => ({ zone: D.zone, day: D.day, band: D.band, budget_cents: D.budget === "" ? null : Math.round(Number(D.budget) * 100), occasion: D.occasion, relation: D.relation,
    prefs: { categories: D.cats, colors: D.colors, styles: D.styles, avoid: D.avoid, avoid_categories: D.avoid_cats, personalizzato: D.personal }, wrap_option_id: D.wrap || null, exclude: D.exclude });
  const ideasKey = () => JSON.stringify([D.story, D.occ_note, D.occasion, D.relation, D.age, D.budget, D.cats, D.colors, D.styles, D.avoid, D.avoid_cats, D.personal, D.zone, D.day]);
  function s6() {
    if (G.aiOn()) return s6ai();
    const res = R.sugg;
    if (!res) { getSugg(); return `<div class="loading"><span class="spin"></span> Cerchiamo le idee giuste…</div>`; }
    if (res.error) return `<h1 class="rg-q">Qualcosa da sistemare</h1><div class="note bad">${esc(res.error)}</div>${nav("Riprova", { act: "rgresugg" })}`;
    const pr = res.proposals || [], dg = res.diagnostic || {};
    if (!pr.length) {
      const why = { catalogo_vuoto: ["Stiamo selezionando i primi negozi partner.", "Non mostriamo idee finché prezzo e disponibilità non sono confermati. Raccontaci il tuo pensiero: ti prepariamo noi una proposta su misura entro il tuo budget, senza impegno."],
        preferenze: ["Nessuna idea pubblicata corrisponde a tutti i filtri.", "Prova a togliere qualche preferenza, oppure chiedici una proposta su misura."],
        data: ["Per quella data serve più preavviso o i negozi sono chiusi.", "Scegli un giorno più avanti, oppure chiedici una proposta su misura."],
        budget: [`Con ${ce(Math.round(D.budget * 100))} non troviamo idee pronte.`, dg.minimo_possibile_cents ? `La più vicina costa ${ce(dg.minimo_possibile_cents)} tutto compreso. Vuoi alzare il budget, cambiare categoria o chiederci una proposta su misura?` : "Vuoi cambiare budget o categoria?"] }[dg.motivo] || ["Nessuna idea pronta.", "Ti prepariamo noi una proposta su misura."];
      return `<h1 class="rg-q">${why[0]}</h1><p>${why[1]}</p>
        <div class="rg-alt">${dg.motivo === "budget" ? `<button type="button" class="btn btn-ghost" data-act="rgstep" data-v="4">Cambia budget</button>` : ""}
          ${dg.motivo === "data" ? `<button type="button" class="btn btn-ghost" data-act="rgstep" data-v="1">Cambia data</button>` : ""}
          ${["preferenze", "budget"].includes(dg.motivo) ? `<button type="button" class="btn btn-ghost" data-act="rgstep" data-v="5">Cambia gusti</button>` : ""}</div>
        ${nav("Continua con una proposta su misura", { warm: true, act: "rgcustom" })}`;
    }
    return `<h1 class="rg-q">Ecco ${pr.length === 1 ? "un'idea" : pr.length + " idee"} per te</h1>
      ${propCards(pr, res)}
      <div class="rg-alt"><button type="button" class="btn btn-ghost" data-act="rgstep" data-v="5">Cambia un dettaglio</button>
        <button type="button" class="btn btn-ghost" data-act="rgmore">Mostrami alternative</button>
        <button type="button" class="btn btn-ghost" data-act="rgcustom">Preferisco una proposta su misura</button></div>
      <div class="rg-nav"><button type="button" class="btn btn-ghost" data-act="rgback">Indietro</button><span></span></div>`;
  }
  function propCards(pr, res) {
    return `
      <p class="muted">${D.budget !== "" ? `Tutte entro ${ce(Math.round(D.budget * 100))}, consegnabili` : "Consegnabili"} il ${fmtDate(D.day, { day: "numeric", month: "long" })} nella fascia ${esc(bandLabel(D.band))}.</p>
      ${res.ai ? `<p class="small muted">✦ Ordinate dall'assistente in base a ciò che ci hai raccontato. Prezzi, contenuti e disponibilità sono quelli confermati dai negozi.</p>` : ""}
      <div class="rg-props">${pr.map(p => {
        const o = p.offer;
        return `<article class="rg-prop ${D.offer === o.id ? "on" : ""}">
          <div class="rg-art">${offerArt(o)}</div>
          <div class="rg-body"><div class="rg-meta">${esc(G.CAT[o.category] || "")} ${stateBadge(p.state)}</div><h3>${esc(o.title)}</h3>
            ${o.description ? `<p>${esc(o.description)}</p>` : o.summary ? `<p>${esc(o.summary)}</p>` : ""}
            ${o.contents?.length ? `<p class="small"><b>Contiene:</b> ${o.contents.map(esc).join(", ")}</p>` : ""}
            ${o.allergens_note ? `<p class="small"><b>Ingredienti e allergeni (scheda del negozio):</b> ${esc(o.allergens_note)}</p>` : ""}
            ${p.ai_reason ? `<p class="rg-aiwhy"><span aria-hidden="true">✦</span> ${esc(p.ai_reason)}</p>` : ""}
            ${p.reasons?.length ? `<ul class="rg-why">${p.reasons.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
            <table class="rg-break">${p.breakdown.map(b => `<tr><td>${esc(b.label)}</td><td>${b.cents ? ce(b.cents) : "incluso"}</td></tr>`).join("")}<tr class="tot"><td>Totale, IVA inclusa</td><td>${ce(p.total_cents)}</td></tr></table>
            ${p.state !== "pronto" ? `<p class="small muted">Il negozio deve confermare prezzo e disponibilità: ti mandiamo la proposta definitiva prima di pagare.</p>` : ""}
            <button type="button" class="btn ${D.offer === o.id ? "btn-warm" : "btn-pri"} btn-block" data-act="rgchoose" data-id="${esc(o.id)}">${D.offer === o.id ? "Scelta ✓ · Avanti" : "Scegli"}</button></div>
        </article>`; }).join("")}</div>`;
  }
  function s6ai() {
    if (!R.sugg) getSugg();
    if ((!D.ideas.length || D.ideasKey !== ideasKey()) && !R.ideasLoading && !R.ideasErr) getIdeas();
    const res = R.sugg || {}, pr = res.proposals || [], who = String(D.rname || "").trim().split(/\s+/)[0];
    const ideas = R.ideasLoading && D.ideasKey !== ideasKey() ? [] : D.ideas;
    return `<h1 class="rg-q">Idee per ${who ? esc(who) : "il tuo regalo"}</h1>
      <p class="muted">Pensate su ciò che ci hai raccontato. Sono idee, non ancora prodotti: scegli quella che ti piace, la realizziamo noi con i negozi della zona e ti mandiamo la proposta con il prezzo prima di pagare.</p>
      ${R.ideasErr ? `<div class="note warn">${esc(R.ideasErr)} <button type="button" class="lnk" data-act="rgidearetry">Riprova</button></div>` : ""}
      ${R.ideasLoading ? `<div class="loading"><span class="spin"></span> L'assistente sta pensando alle idee…</div>` : ""}
      <div class="rg-ideas">${ideas.map((x, i) => `<article class="rg-idea ${D.idea && D.idea.title === x.title ? "on" : ""}">
        <div class="rg-idea-art">${G.art(x.category === "altro" ? "regalo" : x.category)}</div>
        <div class="rg-body"><h3>${esc(x.title)}</h3><p>${esc(x.description)}</p>
          ${x.why ? `<p class="rg-aiwhy"><span aria-hidden="true">✦</span> ${esc(x.why)}</p>` : ""}
          <button type="button" class="btn ${D.idea && D.idea.title === x.title ? "btn-warm" : "btn-pri"} btn-block" data-act="rgidea" data-v="${i}">${D.idea && D.idea.title === x.title ? "Scelta ✓ · Avanti" : "Scelgo questa idea"}</button></div>
      </article>`).join("")}</div>
      ${ideas.length && !R.ideasLoading ? `<div class="rg-alt"><button type="button" class="btn btn-ghost" data-act="rgideamore">✦ Altre idee</button>
        <button type="button" class="btn btn-ghost" data-act="rgstep" data-v="5">Cambia il racconto</button>
        <button type="button" class="btn btn-ghost" data-act="rgcustom">Nessuna mi convince: decidete voi</button></div>` : ""}
      ${pr.length ? `<h2 class="rg-h2" style="margin-top:22px">Già pronti nei negozi partner</h2><p class="muted small">Con prezzo e disponibilità confermati dal negozio.</p>${propCards(pr, res)}` : ""}
      <p class="small muted" style="margin-top:12px">${G.AI_NOTE}</p>
      <div class="rg-nav"><button type="button" class="btn btn-ghost" data-act="rgback">Indietro</button>${D.idea || D.offer ? `<button type="button" class="btn btn-warm" data-act="rgnext">Avanti</button>` : "<span></span>"}</div>`;
  }
  async function getIdeas(more) {
    R.ideasLoading = true; R.ideasErr = null; if (route().page === "crea" && D.step === 6) render(route(), false);
    const key = ideasKey();
    try {
      const r = await G.ai("idee", { occasion: D.occasion, occasion_note: D.occ_note, relation: D.relation, age: D.age, recipient_first_name: String(D.rname || "").trim().split(/\s+/)[0],
        story: D.story, note: D.prefs_note, zone: D.zone, day: D.day, place_type: D.place, budget_cents: D.budget === "" ? null : Math.round(Number(D.budget) * 100),
        prefs: { categories: D.cats, colors: D.colors, styles: D.styles, avoid: D.avoid, avoid_categories: D.avoid_cats, personalizzato: D.personal },
        exclude: more ? (D.seen || []).slice(-12) : [] });
      const keep = D.idea && D.ideasKey === key ? [D.idea] : [];
      if (!keep.length) D.idea = null;
      D.ideas = [...keep, ...(r.ideas || []).filter(x => !keep.some(k => k.title === x.title))].slice(0, 6);
      D.seen = [...new Set([...(D.seen || []), ...D.ideas.map(x => x.title)])].slice(-20);
      D.ideasKey = key; save();
    } catch (e) { R.ideasErr = errMsg(e); }
    R.ideasLoading = false;
    if (route().page === "crea" && D.step === 6) render(route(), false);
  }
  async function getSugg() {
    let res = null;
    if (G.aiOn()) { try { res = await G.ai("consiglia", { args: suggArgs(), text: [D.story, D.prefs_note, D.occ_note].filter(Boolean).join(". ") }); } catch (e) { res = null; } }
    try { R.sugg = res && !res.error ? res : await crpc("gift_suggest", { p: suggArgs() }); }
    catch (e) { R.sugg = { error: errMsg(e) }; }
    if (route().page === "crea" && D.step === 6) render(route(), false);
  }
  const SUGGEST_CARDS = {
    solo_pensiero: ["Ho visto questo e ho pensato a te.", "Nessuna occasione, solo voglia di farti sorridere."],
    compleanno: ["Buon compleanno! Che questo nuovo anno ti somigli: bello, sorprendente e pieno di cose buone.", "Tanti auguri, con tutto l'affetto di sempre."],
    anniversario: ["Un altro anno insieme, e la voglia di festeggiarlo ancora.", "Grazie per ogni giorno di questo viaggio."],
    grazie: ["Grazie, davvero. Un piccolo pensiero per un grande gesto.", "Non bastava dirlo: volevo che restasse qualcosa."],
    nuova_casa: ["Benvenuti nella nuova casa: che sia piena di luce e di belle giornate.", "Per i primi giorni nella casa nuova, con affetto."],
    sorpresa: ["Sorpresa! Oggi è un giorno qualunque, e per questo speciale.", "Un pensiero inaspettato, solo per te."],
    altro: ["Con affetto, per te.", "Un pensiero per te."]
  };
  const TONES = { affettuoso: "Affettuoso", divertente: "Simpatico", elegante: "Elegante", semplice: "Semplice", romantico: "Romantico" };
  function s7() {
    const o = selOffer();
    const opts = (o?.options || []).filter(x => x.kind !== "confezione");
    const sug = SUGGEST_CARDS[D.occasion] || SUGGEST_CARDS.altro;
    return `<h1 class="rg-q">Il biglietto${o ? " e i dettagli" : ""}</h1>
      <p class="muted">Scrivilo tu o parti da un suggerimento. Lo stampiamo esattamente come lo approvi qui.</p>
      <div class="rg-cardwrap"><div>
        <label class="f"><span>Testo del biglietto</span><textarea class="in" id="rg_card" data-rg="card.text" maxlength="600" rows="5" placeholder="Scrivi qui il tuo messaggio">${esc(D.card.text)}</textarea><small><span id="rg_cnt_card">${D.card.text.length}</span>/600</small></label>
        ${G.aiOn() ? `<div class="rg-ai"><div class="rg-ai-h"><span class="rg-ai-ico" aria-hidden="true">✦</span><div><b>Scrivilo con l'assistente</b><span class="small muted">Scegli il tono: ti proponiamo tre testi da modificare come vuoi.</span></div></div>
          <div class="chips wrap">${Object.entries(TONES).map(([k, l]) => chip("rgset", k, D.tone === k, l, 'data-k="tone"')).join("")}</div>
          <button type="button" class="btn btn-ghost btn-sm" data-act="rgcardai" style="margin-top:8px">✦ Proponi tre testi</button>
          ${(R.cardOpts || []).length ? `<div class="rg-aiopts">${R.cardOpts.map((t, i) => `<button type="button" class="rg-aiopt" data-act="rgcardpick" data-v="${i}">${esc(t)}</button>`).join("")}</div>` : ""}
          <small class="muted">${G.AI_NOTE}</small></div>` : ""}
        <div class="rg-sugg"><span class="small muted">Suggerimenti (modificabili):</span>${sug.map((t, i) => `<button type="button" class="rg-chip" data-act="rgsugg" data-v="${i}">${esc(t.slice(0, 42))}${t.length > 42 ? "…" : ""}</button>`).join("")}</div>
        <label class="f"><span>Firma</span><input class="in" data-rg="card.signature" maxlength="80" value="${esc(D.card.signature)}" placeholder="Per esempio: Giulia (lascia vuoto per non firmare)"></label>
        <label class="check"><input type="checkbox" data-rgb="card.approved" ${D.card.approved ? "checked" : ""}><span>Ho riletto il biglietto: <b>approvo il testo per la stampa</b></span></label>
      </div><div class="rg-cardprev" id="rg_prev" aria-live="polite"></div></div>
      ${o ? `<div class="rg-field"><span class="rg-lbl">Confezione</span><p>${o.includes_wrap ? "Confezione inclusa nell'idea scelta." : D.wrap ? "Confezione scelta: " + esc((R.cfg.confezioni || []).find(w => w.id === D.wrap)?.name || "") : "Confezione semplice inclusa nel servizio."}</p></div>` : ""}
      ${opts.length ? `<div class="rg-field"><span class="rg-lbl">Aggiunte (facoltative)</span>${opts.map(x => `<label class="check"><input type="checkbox" data-act="rgopt" data-id="${esc(x.id)}" ${D.options.includes(x.id) ? "checked" : ""}><span>${esc(x.name)} · <b>${x.price_cents ? "+" + ce(x.price_cents) : "inclusa"}</b>${x.description ? `<br><span class="small muted">${esc(x.description)}</span>` : ""}</span></label>`).join("")}</div>` : ""}
      ${o?.personalizable ? `<div class="note small">Questa idea si può personalizzare${o.personalization_note ? ": " + esc(o.personalization_note) : ""}. Ti mostriamo l'anteprima nella proposta; una volta avviata la produzione non si può più modificare.</div>` : ""}
      ${nav("Avanti", { disabled: !!D.card.text.trim() && !D.card.approved })}`;
  }
  function cardPreview() {
    const el = $("#rg_prev"); if (!el) return;
    el.innerHTML = `<div class="rg-ticket"><div class="rg-ticket-top">${D.rname ? `Per ${esc(D.rname)}` : "&nbsp;"}</div><p>${esc(D.card.text || "Il tuo messaggio apparirà qui.").replace(/\n/g, "<br>")}</p><div class="rg-ticket-sign">${esc(D.card.signature)}</div></div><p class="small muted" style="text-align:center">Anteprima del biglietto. Nel pacco non mettiamo mai il prezzo.</p>`;
  }
  function s8() {
    const b = D.buyer, r = D.recipient, f = (k, l, attrs = "", obj = "buyer", v) => `<label class="f"><span>${l}</span><input class="in" data-rg="${obj}.${k}" value="${esc(v ?? (obj === "buyer" ? b : obj === "recipient" ? r : D.billing)[k] ?? "")}" ${attrs}></label>`;
    return `<h1 class="rg-q">Chi regala e chi riceve</h1>
      <fieldset class="rg-fs"><legend>Tu, che fai il regalo</legend><p class="small muted">Ti scriviamo solo per questo regalo: proposta, link di pagamento, ricevuta.</p>
        <div class="row">${f("name", "Nome e cognome", 'autocomplete="name" maxlength="120"')}${f("phone", "Cellulare", 'type="tel" autocomplete="tel" maxlength="40"')}</div>
        ${f("email", "Email (per ricevuta e proposta)", 'type="email" autocomplete="email" maxlength="160"')}</fieldset>
      <fieldset class="rg-fs"><legend>Chi riceve il regalo</legend>
        <div class="row">${f("name", "Nome e cognome", 'maxlength="120"', "recipient", r.name ?? D.rname)}${f("phone", "Telefono (facoltativo, solo per la consegna)", 'type="tel" maxlength="40"', "recipient")}</div>
        ${f("address", `Indirizzo a ${esc(D.zone)}`, 'maxlength="300" autocomplete="off"', "recipient")}
        <div class="row">${f("notes", "Citofono, scala, piano", 'maxlength="200"', "recipient")}${f("authorized", "Se non c'è, a chi possiamo lasciarlo?", 'maxlength="120" placeholder="Per esempio: portiere, vicino al 2° piano"', "recipient")}</div>
        ${f("instructions", "Indicazioni per la consegna (facoltative)", 'maxlength="300"', "recipient")}
        <label class="check"><input type="checkbox" data-rgb="surprise" ${D.surprise ? "checked" : ""}><span><b>È una sorpresa</b>: contattiamo chi riceve solo per accordare la consegna, senza svelare il regalo.</span></label>
      </fieldset>
      <label class="check"><input type="checkbox" data-rgb="invoice" ${D.invoice ? "checked" : ""}><span>Mi serve la fattura</span></label>
      ${D.invoice ? `<fieldset class="rg-fs"><legend>Dati per la fattura</legend><div class="row">${f("name", "Intestazione", 'maxlength="120"', "billing")}${f("tax_id", "Codice fiscale o partita IVA", 'maxlength="30"', "billing")}</div>
        <div class="row">${f("address", "Indirizzo di fatturazione", 'maxlength="200"', "billing")}${f("sdi", "Codice destinatario o PEC (facoltativo)", 'maxlength="60"', "billing")}</div></fieldset>` : ""}
      ${nav("Vai al riepilogo")}`;
  }
  function selOffer() { return D.offer ? ((R.sugg?.proposals || []).find(p => p.offer.id === D.offer)?.offer || (R.cat || []).find(o => o.id === D.offer)) : null; }
  function s9() {
    const o = selOffer(), p = (R.sugg?.proposals || []).find(x => x.offer.id === D.offer);
    const z = (R.cfg?.zone || []).find(x => x.comune === D.zone) || {};
    const opt = (o?.options || []).filter(x => D.options.includes(x.id));
    const est = p ? p.total_cents + opt.reduce((a, x) => a + x.price_cents, 0) : null;
    const row = (l, v) => `<tr><td>${l}</td><td>${v}</td></tr>`;
    return `<h1 class="rg-q">Riepilogo</h1>
      <div class="rg-sum">
        <table class="rg-tbl">
          ${row("Consegna", `${fmtDate(D.day)} · ${esc(bandLabel(D.band))} · ${esc(D.zone)}`)}
          ${row("Per", `${esc(D.recipient.name || D.rname || "")} · ${esc(G.REL[D.relation] || "")}`)}
          ${row("Occasione", esc(G.OCC[D.occasion] || ""))}
          ${row("Luogo", `${esc(D.area)} · ${esc(PLACES[D.place] || "")}`)}
          ${row("Idea di prezzo", D.budget !== "" ? "circa " + ce(Math.round(D.budget * 100)) + " tutto compreso" : "Nessuna: decidete voi")}
          ${row("Regalo", o ? esc(o.title) : D.idea ? `Idea: <b>${esc(D.idea.title)}</b> <span class="small muted">— la realizziamo noi</span>` : "Proposta su misura preparata da noi")}
          ${opt.length ? row("Aggiunte", opt.map(x => `${esc(x.name)} (+${ce(x.price_cents)})`).join(", ")) : ""}
          ${row("Biglietto", D.card.text.trim() ? `«${esc(D.card.text.trim().slice(0, 120))}${D.card.text.length > 120 ? "…" : ""}»${D.card.signature ? " — " + esc(D.card.signature) : ""} · approvato` : "Senza biglietto")}
          ${row("Sorpresa", D.surprise ? "Sì" : "No")}
        </table>
        <div class="rg-totbox">${p ? `${p.breakdown.map(b => `<div><span>${esc(b.label)}</span><span>${b.cents ? ce(b.cents) : "incluso"}</span></div>`).join("")}${opt.map(x => `<div><span>${esc(x.name)}</span><span>${ce(x.price_cents)}</span></div>`).join("")}
          <div class="tot"><span>Totale, IVA inclusa</span><span>${ce(est)}</span></div>
          <p class="small">${p.state === "pronto" ? "Prezzo e disponibilità confermati oggi. Ti mandiamo la proposta da approvare con il link di pagamento: la data è garantita solo dopo il pagamento." : "Da confermare con il negozio: ti mandiamo la proposta definitiva prima di pagare."}</p>`
          : `<div class="tot"><span>Prezzo</span><span>lo definiamo noi</span></div><p class="small">${D.idea ? "Valutiamo l'idea con i negozi della zona" : "Prepariamo una proposta su misura"}${D.budget !== "" ? " tenendo conto della tua idea di prezzo" : ""} e ti mandiamo la proposta con il prezzo finale (consegna ${ce(z.consegnaCent)} compresa) da approvare. Non paghi nulla adesso.</p>`}</div>
      </div>
      <input type="text" name="website" id="rg_hp" class="rg-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <label class="check"><input type="checkbox" data-rgb="terms" ${D.terms ? "checked" : ""}><span>Accetto le <a href="#/info" target="_blank">condizioni di vendita</a> <span class="muted">(obbligatorio)</span></span></label>
      <label class="check"><input type="checkbox" data-rgb="privacy" ${D.privacy ? "checked" : ""}><span>Ho letto l'<a href="#/privacy" target="_blank">informativa privacy</a> e sono maggiorenne <span class="muted">(obbligatorio)</span></span></label>
      <label class="check"><input type="checkbox" data-rgb="marketing" ${D.marketing ? "checked" : ""}><span>Voglio ricevere idee e promozioni di MicioShop via email o WhatsApp <span class="muted">(facoltativo; chi riceve il regalo non riceverà mai messaggi promozionali)</span></span></label>
      ${nav("Invia la richiesta", { warm: true, act: "rgsend", disabled: !(D.terms && D.privacy) })}`;
  }
  async function send(el) {
    if (!navigator.onLine) return toast("Sei offline: collegati a internet per inviare la richiesta", 1);
    const p = { zone: D.zone, address_area: D.area, place_type: D.place, access_notes: D.access, story: D.story, day: D.day, band: D.band, relation: D.relation, age_band: D.age, occasion: D.occasion, occasion_note: D.occ_note,
      ai_ideas: D.ideas, chosen_idea: D.offer ? null : D.idea,
      budget_cents: D.budget === "" ? null : Math.round(Number(D.budget) * 100), prefs: { categories: D.cats, colors: D.colors, styles: D.styles, avoid: D.avoid, avoid_categories: D.avoid_cats, personalizzato: D.personal, note: D.prefs_note },
      wrap_option_id: D.wrap || null, offer_id: D.offer, option_ids: D.options,
      card: { text: D.card.text.trim() || null, signature: D.card.signature, source: D.card.source, approved: D.card.approved },
      surprise: D.surprise, discreet_contact: D.surprise, buyer: D.buyer, recipient: { ...D.recipient, name: D.recipient.name || D.rname },
      billing: D.invoice ? D.billing : null, accept_terms: D.terms, accept_privacy: D.privacy, accept_marketing: D.marketing, website: ($("#rg_hp") || {}).value || "" };
    el.disabled = true; el.innerHTML = `<span class="spin"></span> Invio…`;
    try {
      const r = await crpc("gift_request_create", { p });
      addLink(r.code, r.token, "richiesta");
      D = D0(); save(); R.sugg = null;
      sessionStorage.setItem("ms_gift_new", r.code);
      location.hash = "#/t/" + r.token;
    } catch (e) { el.disabled = false; el.textContent = "Invia la richiesta"; toast(errMsg(e), 1); }
  }
  function validStep() {
    const b = D.buyer, r = D.recipient;
    if (D.step === 8) {
      if (!b.name?.trim()) return "Scrivi il tuo nome";
      if (digits(b.phone).length < 6) return "Scrivi il tuo cellulare";
      if (b.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) return "Email non valida";
      if (!(r.name || D.rname || "").trim()) return "Scrivi il nome di chi riceve";
      if (!r.address?.trim()) return "Scrivi l'indirizzo di consegna";
      const z = (R.cfg?.zone || []).find(x => x.comune === D.zone);
      const ex = (z?.esclusioni || []).find(e => (r.address + " " + D.area).toLowerCase().includes(String(e).toLowerCase()));
      if (ex) return `In ${ex} non consegniamo: scrivici per valutare`;
    }
    if (D.step === 1 && !String(D.area || "").trim()) return "Scrivi la via o la frazione: ci serve per il giro delle consegne";
    if (D.step === 1 && !D.place) return "Indica che tipo di luogo è";
    if (D.step === 3 && String(D.occ_note || "").trim().length < 15) return "Raccontaci un po' di più l'occasione (almeno una frase)";
    if (D.step === 5 && String(D.story || "").trim().length < 20) return "Raccontaci chi è la persona che riceve il regalo (almeno una frase)";
    if (D.step === 7 && D.card.text.trim() && !D.card.approved) return "Approva il testo del biglietto";
    return null;
  }

  /* ===== stato del regalo e proposta ===== */
  async function pTrack(token) {
    const t = await crpc("gift_track", { p_token: token });
    const r = t.request, q = t.quote, o = t.order, isNew = sessionStorage.getItem("ms_gift_new") === r.code;
    if (isNew) sessionStorage.removeItem("ms_gift_new");
    if (o) addLink(r.code, o.token, "ordine"); else addLink(r.code, token, "richiesta");
    const steps = [["Richiesta ricevuta", true], ["Proposta inviata", !!q], ["Proposta accettata", !!o], ["Pagato", o && ["pagato", "parzialmente_rimborsato", "rimborsato"].includes(o.payment_status)],
      ["In preparazione", o && ["in_preparazione", "pronto_ritiro", "in_consegna", "consegnato"].includes(o.fulfillment_status)], ["In consegna", o && ["in_consegna", "consegnato"].includes(o.fulfillment_status)], ["Consegnato", o?.fulfillment_status === "consegnato"]];
    return `${pageHead(isNew ? "Richiesta inviata, grazie!" : "Il tuo regalo", `Codice ${esc(r.code)}${o ? " · ordine " + esc(o.code) : ""}`)}
    <div class="wrap" style="max-width:820px;padding-bottom:34px">
      ${isNew ? `<div class="note ok" style="margin-bottom:14px">Abbiamo ricevuto la richiesta. Verifichiamo disponibilità e prezzo e ti mandiamo la proposta da approvare${r.budget_cents ? " tenendo conto della tua idea di prezzo (" + ce(r.budget_cents) + ")" : ""}. <b>Salva questa pagina</b>: la trovi anche in «I miei regali» su questo dispositivo.</div>` : ""}
      ${o?.fulfillment_status === "annullato" ? `<div class="note bad">Ordine annullato.</div>` : ""}
      ${o?.exception ? `<div class="note warn">Stiamo verificando il tuo ordine: ti contattiamo noi a breve.</div>` : ""}
      <ol class="rg-timeline">${steps.map(([l, d]) => `<li class="${d ? "done" : ""}">${l}</li>`).join("")}</ol>
      <div class="card pad"><table class="rg-tbl">
        <tr><td>Consegna</td><td>${fmtDate(o?.day || r.day)} · ${esc(o?.band_label || r.band_label || "")} · ${esc(r.zone)}</td></tr>
        <tr><td>Per</td><td>${esc(r.recipient_name)}</td></tr><tr><td>Occasione</td><td>${esc(G.OCC[r.occasion] || r.occasion)}</td></tr>
        ${o ? `<tr><td>Pagamento</td><td>${esc(G.PAY[o.payment_status])}</td></tr><tr><td>Stato</td><td>${esc(G.FUL[o.fulfillment_status])}</td></tr>` : `<tr><td>Stato</td><td>${esc(G.REQ[r.status] || r.status)}</td></tr>`}
      </table>
      ${o ? `<h3 style="margin-top:14px">Il tuo ordine</h3><table class="rg-break">${(o.items || []).map(i => `<tr><td>${esc(i.description)}${i.qty > 1 ? " × " + i.qty : ""}</td><td>${ce(i.gross_cents)}</td></tr>`).join("")}<tr class="tot"><td>Totale, IVA inclusa</td><td>${ce(o.total_cents)}</td></tr><tr><td class="small muted">di cui IVA</td><td class="small muted">${ce(o.vat_cents)}</td></tr></table>` : ""}
      ${o?.pay_link ? `<a class="btn btn-warm btn-block" style="margin-top:14px" href="${esc(o.pay_link)}" target="_blank" rel="noopener">Paga ${ce(o.total_cents)} in modo sicuro</a><p class="small muted">Prenotazione valida fino al ${fmtDT(o.pay_deadline)}. Lo stato diventa «Pagato» quando riceviamo la conferma dal sistema di pagamento.</p>`
        : o && o.payment_status === "in_attesa" ? `<p class="note" style="margin-top:12px">Ti mandiamo a breve il link per pagare. La prenotazione è valida fino al ${fmtDT(o.pay_deadline)}.</p>` : ""}
      ${q && !o ? `<a class="btn btn-warm btn-block" style="margin-top:14px" href="#/p/${esc(q.token)}">${q.status === "scaduto" ? "Vedi la proposta (scaduta)" : `Guarda la proposta · ${ce(q.gross_cents)}`}</a>` : ""}
      </div>
      <p class="small muted" style="margin-top:12px">Domande? ${contactBtns("Ciao, ho una domanda sul regalo " + r.code)}</p>
    </div>`;
  }
  async function pQuote(token) {
    const v = await crpc("quote_view", { p_token: token });
    if (v.superato) return `${pageHead("Questa proposta è stata aggiornata")}<div class="wrap" style="max-width:640px;padding-bottom:34px"><p>Ti abbiamo mandato una versione nuova: le condizioni precedenti non sono più valide.</p>${v.nuova ? `<a class="btn btn-warm" href="#/p/${esc(v.nuova)}">Apri la proposta aggiornata</a>` : ""}</div>`;
    const open = v.status === "pronto" && !v.order;
    return `${pageHead("La tua proposta", `${esc(v.code)} · versione ${v.version}`)}
    <div class="wrap" style="max-width:860px;padding-bottom:34px"><div class="rg-quote">
      <div>
        ${v.change_reason ? `<div class="note warn" style="margin-bottom:12px"><b>Cosa è cambiato:</b> ${esc(v.change_reason)}</div>` : ""}
        ${v.note_for_client ? `<div class="note" style="margin-bottom:12px">${esc(v.note_for_client)}</div>` : ""}
        ${v.items.filter(i => i.kind === "offerta").map(i => `<div class="card pad rg-qitem">${i.image_path ? `<div class="rg-art sm"><img src="${esc(G.img(i.image_path))}" alt="">${i.image_is_illustrative ? `<span class="rg-tag">Foto di esempio</span>` : ""}</div>` : ""}
          <div><h3>${esc(i.description)}</h3>${i.contents?.length ? `<p class="small"><b>Contiene:</b> ${i.contents.map(esc).join(", ")}</p>` : ""}${i.allergens_note ? `<p class="small"><b>Ingredienti e allergeni:</b> ${esc(i.allergens_note)}</p>` : ""}</div></div>`).join("")}
        ${v.card_text ? `<div class="rg-ticket" style="margin-top:12px"><div class="rg-ticket-top">Per ${esc(v.recipient_name)}</div><p>${esc(v.card_text).replace(/\n/g, "<br>")}</p><div class="rg-ticket-sign">${esc(v.card_signature || "")}</div></div>` : ""}
      </div>
      <aside class="card pad">
        <p><b>Consegna</b><br>${fmtDate(v.day)} · ${esc(v.band_label || "")} · ${esc(v.zone)}</p>
        <table class="rg-break">${v.items.map(i => `<tr><td>${esc(i.description)}${i.qty > 1 ? " × " + i.qty : ""}</td><td>${ce(i.gross_cents)}</td></tr>`).join("")}
          <tr class="tot"><td>Totale, IVA inclusa</td><td>${ce(v.gross_cents)}</td></tr><tr><td class="small muted">di cui IVA</td><td class="small muted">${ce(v.vat_cents)}</td></tr></table>
        ${v.over_budget ? `<div class="note warn small">Attenzione: il totale supera l'idea di prezzo che avevi indicato (${ce(v.budget_cents)}).</div>` : ""}
        ${v.order ? `<a class="btn btn-warm btn-block" href="#/t/${esc(v.order.token)}">Vai al tuo ordine ${esc(v.order.code)}</a>`
          : v.status === "scaduto" ? `<div class="note bad">Proposta scaduta. Scrivici e te ne prepariamo una aggiornata.</div>`
          : open ? `<p class="small muted">Valida fino al ${fmtDT(v.valid_until)}.${v.slot_left ? "" : " <b>La fascia risulta piena: scrivici.</b>"}</p>
            <label class="check"><input type="checkbox" id="rg_acc"><span>Confermo la proposta e accetto le <a href="#/info" target="_blank">condizioni di vendita</a></span></label>
            <button class="btn btn-warm btn-block" data-act="rgaccept" data-t="${esc(token)}">Confermo la proposta</button>
            <p class="small muted">Dopo la conferma ti mandiamo il link per pagare. Prepariamo il regalo solo a pagamento ricevuto.</p>`
          : `<div class="note">Stato: ${esc(G.QV[v.status] || v.status)}</div>`}
      </aside></div></div>`;
  }

  /* ===== i miei regali ===== */
  async function pMiei() {
    let mine = [];
    if (S.cust) { try { mine = await crpc("my_gifts"); } catch { /* sessione scaduta */ } }
    const loc = links().filter(l => !mine.some(m => m.code === l.code));
    const row = (code, token, title, sub) => `<a class="card pad rg-mine" href="#/t/${esc(token)}"><div><b>${esc(title)}</b><div class="small muted">${sub}</div></div><span>›</span></a>`;
    return `${pageHead("I miei regali", S.cust ? "Collegati al tuo account e a questo dispositivo." : "Salvati su questo dispositivo. Accedi per ritrovarli ovunque.")}
    <div class="wrap" style="max-width:720px;padding-bottom:34px">
      ${mine.map(m => row(m.code, m.order?.token || m.token, `${m.code} · per ${m.recipient_name}`, `${fmtDate(m.day)} · ${m.order ? G.FUL[m.order.fulfillment_status] + " · " + G.PAY[m.order.payment_status] : G.REQ[m.status] || m.status}`)).join("")}
      ${loc.map(l => row(l.code, l.token, l.code, `${l.kind === "ordine" ? "Ordine" : "Richiesta"} del ${new Date(l.at).toLocaleDateString("it-IT")}`)).join("")}
      ${!mine.length && !loc.length ? `<div class="rg-empty"><div>${G.art("regalo", 1)}</div><div><h2>Ancora nessun regalo</h2><p>Quando invii una richiesta la trovi qui.</p><a class="btn btn-warm" href="#/crea">Crea il tuo primo regalo</a></div></div>` : ""}
      ${!S.cust ? `<p style="margin-top:16px"><a href="#/account">Accedi o crea un account</a> per ritrovarli su ogni dispositivo.</p>` : ""}
    </div>`;
  }

  /* ===== condizioni di vendita (bozza da validare) ===== */
  function pInfo() {
    const c = company(), st = S.settings, mail = `<a href="mailto:${esc(c.mail)}">${esc(c.mail)}</a>`;
    return `${pageHead("Condizioni di vendita", "Testo in bozza, da validare con un consulente prima del lancio.")}
    <div class="wrap" style="max-width:820px;padding-bottom:34px"><div class="card pad doc">
      <div class="note warn">Bozza da validare: queste condizioni descrivono il funzionamento del servizio ma non sono ancora state verificate da un legale.</div>
      <h2>Chi vende</h2><p><b>${esc(c.name)}</b>${c.sede ? `, ${esc(c.sede)}` : ""}${c.piva ? `, P.IVA ${esc(c.piva)}` : ""}. Email: ${mail}${st.telefono ? `, telefono ${esc(st.telefono)}` : ""}. MicioShop è l'unico venditore: i negozi partner sono nostri fornitori.</p>
      <h2>Come si conclude l'acquisto</h2><p>La richiesta inviata dal sito non è un ordine. Ti mandiamo una proposta con contenuto, data, fascia oraria, totale con IVA e scadenza. Il contratto si conclude quando confermi la proposta; la consegna è garantita solo dopo il pagamento, entro la scadenza indicata. Se cambia un prezzo o un contenuto, ti mandiamo una nuova versione da approvare: non modifichiamo mai un ordine già pagato senza il tuo consenso.</p>
      <h2>Prezzi e pagamento</h2><p>I prezzi sono in euro, IVA inclusa, e comprendono tutto ciò che è indicato nella proposta (regalo, confezione, servizio, consegna). Paghi in anticipo con un link di pagamento sicuro; non accettiamo pagamenti alla consegna. Il prezzo non è mai inserito nella confezione: le ricevute arrivano solo a chi acquista.</p>
      <h2>Consegna</h2><p>Consegniamo noi nel comune, giorno e fascia della proposta. Se chi riceve non è presente, contattiamo il referente indicato; se la consegna non riesce concordiamo un nuovo passaggio. Eventuali costi di un secondo passaggio dovuto a dati errati ti vengono comunicati prima.</p>
      <h2>Prodotti diversi dalla foto</h2><p>Quando un'immagine è un esempio lo indichiamo. Fiori, piante e prodotti artigianali possono variare per colore e forma senza cambiare valore e contenuto descritto.</p>
      <h2>Se un prodotto non è disponibile</h2><p>Ti proponiamo un'alternativa di valore pari o superiore; procediamo solo se l'approvi, altrimenti ti rimborsiamo per intero.</p>
      <h2>Annullamento e recesso</h2>
      <ul><li>Prima del pagamento puoi annullare senza costi.</li>
        <li>Dopo il pagamento hai il diritto di recesso di 14 giorni (art. 52 Codice del Consumo), <b>salvo le eccezioni dell'art. 59</b>: prodotti personalizzati o confezionati su misura (biglietti, incisioni, composizioni su richiesta), beni che si deteriorano rapidamente (fiori recisi, piante, dolci freschi), beni sigillati aperti per motivi igienici.</li>
        <li>Per i prodotti che rientrano nel recesso, il rimborso avviene entro 14 giorni dalla comunicazione, con lo stesso mezzo di pagamento.</li>
        <li>Se annulliamo noi (prodotto non disponibile senza alternativa approvata, impossibilità di consegna), ti rimborsiamo per intero.</li></ul>
      <h2>Garanzia</h2><p>Restano i diritti di garanzia legale (art. 128 e seguenti Codice del Consumo) per prodotti difettosi o non conformi: segnalaci il problema con una foto appena te ne accorgi.</p>
      <h2>Allergeni e ingredienti</h2><p>Mostriamo ingredienti e allergeni solo come indicati nella scheda approvata del produttore o del negozio. Per allergie o intolleranze verifica sempre l'etichetta.</p>
      <h2>Dati personali</h2><p>Leggi l'<a href="#/privacy">informativa privacy</a>. I dati di chi riceve il regalo li usiamo solo per la consegna.</p>
    </div></div>`;
  }

  /* ===== account (parte del cliente collegato) ===== */
  function accountExtra() { return `<p style="margin-top:14px"><a class="btn btn-ghost" href="#/regali">I miei regali</a></p>`; }

  /* ===== azioni ===== */
  const reRender = () => render(route(), false);
  function setPath(path, val) { const k = path.split("."); let o = D; while (k.length > 1) { const x = k.shift(); o[x] = o[x] || {}; o = o[x]; } o[k[0]] = val; save(); }
  const ACT = {
    rgocc: el => { D = { ...D0(), occasion: el.dataset.v, step: 1 }; save(); },
    rgpick: el => { const o = (R.cat || []).find(x => x.id === el.dataset.id); D = { ...D0(), offer: o.id, cats: [o.category], step: 1 }; save(); R.sugg = null; location.hash = "#/crea"; },
    rgcat: el => { R.ideeCat = el.dataset.v; reRender(); },
    rgreset: () => { if (!confirm("Ricominciare da capo?")) return; D = D0(); save(); R.sugg = null; reRender(); },
    rgstep: el => { D.step = +el.dataset.v; if (D.step === 6) R.sugg = null; save(); reRender(); },
    rgback: () => { D.step = Math.max(1, D.step - 1); save(); reRender(); scrollTo(0, 0); },
    rgnext: () => { const e = validStep(); if (e) return toast(e, 1); D.step = Math.min(9, D.step + 1); if (D.step === 6) { R.sugg = null; D.exclude = []; } save(); reRender(); scrollTo(0, 0); },
    rgzone: el => { D.zone = el.dataset.v; D.day = ""; D.band = ""; save(); reRender(); },
    rgday: el => { D.day = el.dataset.v; D.band = ""; save(); reRender(); },
    rgband: el => { D.band = el.dataset.v; save(); reRender(); },
    rgset: el => { D[el.dataset.k] = el.dataset.v; save(); reRender(); },
    rgbud: el => { D.budget = el.dataset.v === "" ? "" : +el.dataset.v; save(); reRender(); },
    rgtog: el => { const k = el.dataset.k, v = el.dataset.v;
      if (k === "cats" && v === "personalizzati") D.personal = !D.personal;
      else { const a = D[k]; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); }
      save(); reRender(); },
    rgresugg: () => { R.sugg = null; reRender(); },
    rgmore: () => { (R.sugg?.proposals || []).forEach(p => { if (!D.exclude.includes(p.offer.id)) D.exclude.push(p.offer.id); }); D.offer = null; R.sugg = null; save(); reRender(); },
    rgchoose: el => { if (D.offer === el.dataset.id) { D.step = 7; save(); reRender(); scrollTo(0, 0); return; } D.offer = el.dataset.id; D.idea = null; D.options = []; save(); reRender(); },
    rgidea: el => { const x = D.ideas[+el.dataset.v]; if (!x) return; if (D.idea && D.idea.title === x.title) { D.step = 7; save(); reRender(); scrollTo(0, 0); return; } D.idea = x; D.offer = null; D.options = []; save(); reRender(); },
    rgideamore: () => getIdeas(true),
    rgidearetry: () => { R.ideasErr = null; getIdeas(); },
    rgcustom: () => { D.offer = null; D.idea = null; D.options = []; D.step = 7; save(); reRender(); scrollTo(0, 0); },
    rgsugg: el => { const t = (SUGGEST_CARDS[D.occasion] || SUGGEST_CARDS.altro)[+el.dataset.v]; D.card.text = t; D.card.source = "suggerito"; D.card.approved = false; save(); reRender(); },
    rggusti: async el => {
      if ((D.story || "").trim().length < 8) return toast("Scrivi almeno una frase su chi riceve il regalo", 1);
      el.disabled = true; el.innerHTML = '<span class="spin"></span> Ci penso…';
      try { const r = await G.ai("gusti", { text: D.story });
        const add = (k, v) => { D[k] = [...new Set([...(D[k] || []), ...(v || [])])]; };
        add("cats", r.categories); add("colors", r.colors); add("styles", r.styles); add("avoid", r.avoid); add("avoid_cats", r.avoid_categories);
        if (r.personalizzato) D.personal = true; D.storySum = r.summary || ""; save(); reRender(); toast("Preferenze compilate: controllale");
      } catch (e) { el.disabled = false; el.textContent = "✦ Compila con l'assistente"; toast(errMsg(e), 1); }
    },
    rgcardai: async el => {
      el.disabled = true; el.innerHTML = '<span class="spin"></span> Scrivo…';
      try { const r = await G.ai("biglietto", { occasion: D.occasion, occasion_note: D.occ_note, relation: D.relation, recipient_first_name: String(D.rname || "").trim().split(/\s+/)[0], tone: D.tone, note: D.story });
        R.cardOpts = r.options || []; reRender();
      } catch (e) { el.disabled = false; el.textContent = "✦ Proponi tre testi"; toast(errMsg(e), 1); }
    },
    rgcardpick: el => { const t = (R.cardOpts || [])[+el.dataset.v]; if (!t) return; D.card.text = t; D.card.source = "suggerito"; D.card.approved = false; save(); reRender(); },
    rgopt: el => { const i = D.options.indexOf(el.dataset.id); if (el.checked && i < 0) D.options.push(el.dataset.id); if (!el.checked && i >= 0) D.options.splice(i, 1); save(); },
    rgsend: el => send(el),
    rgaccept: async el => {
      if (!$("#rg_acc")?.checked) return toast("Spunta la conferma per procedere", 1);
      if (!navigator.onLine) return toast("Sei offline: collegati a internet per confermare", 1);
      el.disabled = true;
      try { const r = await crpc("quote_accept", { p_token: el.dataset.t, p: { accept_terms: true } }); addLink(r.code, r.token, "ordine"); location.hash = "#/t/" + r.token; }
      catch (e) { el.disabled = false; toast(errMsg(e), 1); }
    }
  };
  /* campi del configuratore: salvataggio continuo della bozza */
  document.addEventListener("input", e => {
    const el = e.target, k = el.dataset && el.dataset.rg; if (!k || route().page !== "crea") return;
    if (k === "budget") {
      const v = String(el.value).replace(",", "."); D.budget = v === "" ? "" : Number(v); save();
      $$('[data-rg="budget"]').forEach(x => { if (x !== el) x.value = D.budget; });
      const bad = D.budget !== "" && !(D.budget > 0);
      const er = $("#rg_bud_err"); if (er) er.hidden = !bad; const nb = $('[data-act="rgnext"]'); if (nb) nb.disabled = bad;
      $$('[data-act="rgbud"]').forEach(b => b.classList.toggle("on", b.dataset.v === "" ? D.budget === "" : +b.dataset.v === D.budget));
      return;
    }
    setPath(k, el.value);
    if (k === "occ_note") { const c = $("#rg_cnt_occ"); if (c) c.textContent = el.value.length; }
    if (k === "story") { const c = $("#rg_cnt_story"); if (c) c.textContent = el.value.length; }
    if (k === "card.text") { D.card.approved = false; D.card.source = "cliente"; const b = $('[data-rgb="card.approved"]'); if (b) b.checked = false; const c = $("#rg_cnt_card"); if (c) c.textContent = el.value.length; const nb = $('[data-act="rgnext"]'); if (nb) nb.disabled = !!el.value.trim(); save(); }
    if (k.startsWith("card.")) cardPreview();
  });
  document.addEventListener("change", e => {
    const el = e.target, k = el.dataset && el.dataset.rgb; if (!k) return;
    setPath(k, el.checked);
    if (k === "card.approved") { const nb = $('[data-act="rgnext"]'); if (nb) nb.disabled = !!D.card.text.trim() && !el.checked; }
    if (["terms", "privacy"].includes(k)) { const nb = $('[data-act="rgsend"]'); if (nb) nb.disabled = !(D.terms && D.privacy); }
    if (k === "invoice") reRender();
  });

  return { render, setup, footer, ACT, load, accountExtra, R };
})();
