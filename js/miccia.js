"use strict";
/* SunMex · messaggi che esplodono un minuto dopo l'apertura.
   Il contenuto di un messaggio non arriva mai al telefono prima dell'apertura: lo consegna il database (mi_open) e da lì parte il minuto.
   Un sito non può impedire del tutto screenshot e foto: qui il messaggio si vede solo tenendo premuto, a strisce alternate,
   con il nome di chi guarda in filigrana, e si oscura appena si esce dall'app. */
const SUPABASE_URL = "https://bttchebcnkbohqhiqyyf.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM";
const STAFF_DOMAIN = "micioshop.app";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

/* ===== lingua: italiano o inglese (scelta salvata sul dispositivo; la prima volta decide la lingua del browser) ===== */
const LANG = (() => { let l = null; try { l = localStorage.getItem("mi_lang"); } catch (e) { /* memoria non disponibile */ } return l === "en" || l === "it" ? l : /^it\b/i.test(navigator.language || "it") ? "it" : "en"; })();
const EN = LANG === "en" && window.EN ? window.EN : null, LOC = EN ? "en-GB" : "it-IT";
document.documentElement.lang = EN ? "en" : "it"; if (EN) document.title = "SunMex · protected documents for businesses and clients";
/* in inglese ogni testo che compare a schermo passa da qui: voce identica nel dizionario, poi le regole con parti variabili, poi i pezzi separati da « · » */
function tr(s) {
  if (!EN) return s; const k = s.replace(/\s+/g, " ").trim(); if (!k || !/[A-Za-zÀ-ÿ]/.test(k)) return s;
  const one = x => { if (Object.prototype.hasOwnProperty.call(EN.D, x)) return EN.D[x]; for (const [r, t] of EN.R) if (r.test(x)) return x.replace(r, t); return null; };
  let o = one(k); if (o === null && k.includes(" · ")) { let hit = false; o = k.split(" · ").map(x => { const y = one(x.trim()); if (y !== null) hit = true; return y === null ? x : y; }).join(" · "); if (!hit) o = null; }
  if (o === null) { if (window.__miss) window.__miss.add(k); return s; }
  return (/^\s/.test(s) ? " " : "") + o + (/\s$/.test(s) ? " " : "");
}
if (EN) (() => {
  const txt = n => { const p = n.parentElement; if (!p || p.closest("[data-ni],script,style")) return; const v = n.nodeValue, o = tr(v); if (o !== v) n.nodeValue = o; };
  const att = e => { for (const a of ["placeholder", "aria-label", "alt"]) { const v = e.getAttribute(a); if (v) { const o = tr(v); if (o !== v) e.setAttribute(a, o); } } };
  const walk = root => { if (root.nodeType === 3) return txt(root); if (root.nodeType !== 1 || root.closest("[data-ni]")) return; att(root); const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n; while ((n = w.nextNode())) n.nodeType === 3 ? txt(n) : att(n); };
  new MutationObserver(ms => { for (const m of ms) { if (m.type === "characterData") txt(m.target); else m.addedNodes.forEach(walk); } }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  walk(document.body);
})();

/* ===== utilità ===== */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const digits = v => String(v ?? "").replace(/\D/g, "");
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const hhmm = d => new Date(d).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
const fmtDT = d => new Date(d).toLocaleString(LOC, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtD = d => d ? new Date(d).toLocaleDateString(LOC, { day: "numeric", month: "short", year: "2-digit" }) : "mai";
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1).replace(".", EN ? "." : ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => ((Math.random() * 16) | (c === "y" ? 8 : 0)).toString(16));
const IT = [[/Invalid login credentials/i, "Email o password non corretti"], [/Email not confirmed/i, "Devi prima confermare l'email: apri il link che ti abbiamo mandato"], [/User already registered/i, "Questa email è già registrata: accedi"],
  [/Password should be at least/i, "La password deve avere almeno 8 caratteri"], [/rate limit|security purposes/i, "Troppi tentativi: aspetta un minuto e riprova"], [/Failed to fetch|NetworkError|Load failed/i, "Connessione assente: controlla la rete e riprova"],
  [/different from the old/i, "La nuova password deve essere diversa dalla precedente"], [/invalid.*email|valid email/i, "Email non valida"], [/expired|invalid.*link|otp/i, "Il link è scaduto o già usato: richiedine uno nuovo"]];
const errMsg = e => { const m = (e && (e.message || e.error_description)) || String(e || ""); for (const [r, t] of IT) if (r.test(m)) return t; return m || "Qualcosa è andato storto"; };
let toastT; function toast(msg, err) { const t = $("#toast"); t.textContent = msg; t.className = "on" + (err ? " err" : ""); clearTimeout(toastT); toastT = setTimeout(() => t.className = "", err ? 5000 : 2400); }
const fail = e => toast(errMsg(e), 1);
const ok = r => { if (r.error) throw r.error; return r.data; };
const rpc = async (fn, args) => ok(await sb.rpc(fn, args || {}));
async function api(action, body) {
  const { data } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/miccia`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + (data && data.session ? data.session.access_token : SUPABASE_KEY), "Content-Type": "application/json" }, body: JSON.stringify({ action, ...(body || {}) }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || j.message || "Il servizio non risponde"); return j;
}
function sheet(html) { const m = $("#modal"); m.hidden = false; m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.onclick = e => { if (e.target === m) closeSheet(); }; }
function closeSheet() { const m = $("#modal"); m.hidden = true; m.innerHTML = ""; if (m._res) { const r = m._res; m._res = null; r(null); } }
function ask({ title, text, input, value, okText = "Conferma", danger }) {
  return new Promise(res => {
    sheet(`<h2>${esc(title)}</h2>${text ? `<p class="muted" style="margin-top:8px">${text}</p>` : ""}${input ? `<input class="in" id="askv" value="${esc(value || "")}" maxlength="60" style="margin-top:12px">` : ""}
      <div class="row" style="margin-top:18px"><button class="btn grow" id="askno">Annulla</button><button class="btn grow ${danger ? "btn-bad" : "btn-pri"}" id="askok">${esc(okText)}</button></div>`);
    const m = $("#modal"); m._res = res; const done = v => { m._res = null; closeSheet(); res(v); };
    $("#askno").onclick = () => done(null); $("#askok").onclick = () => done(input ? $("#askv").value.trim() : true);
    if (input) { const i = $("#askv"); i.focus(); i.select(); i.onkeydown = e => { if (e.key === "Enter") $("#askok").click(); }; }
  });
}
const put = (el, h) => { if (!el || el._h === h) return false; const first = el._h === undefined; el._h = h; if (!first) el.classList.add("still"); el.innerHTML = h; return true; };
const avUrl = (id, v) => `${SUPABASE_URL}/storage/v1/object/public/sunmex-foto/a/${id}.jpg?v=${encodeURIComponent(v)}`;
const avatar = (u, cls = "") => `<span class="av ${cls} ${u.is_help ? "help" : ""} ${u.online ? "on" : ""} ${u.avatar && !u.is_help ? "pic" : ""}" style="--h:${u.hue ?? 24}">${u.avatar && !u.is_help ? `<img src="${avUrl(u.other || u.id, u.avatar)}" alt="" loading="lazy" decoding="async">` : u.is_help ? "?" : esc((u.name || "?").trim().charAt(0).toUpperCase())}</span>`;
const I = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>', ppl: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3-5.5 6.5-5.5s5.900 1.900 6.500 5.500M16 5a3.500 3.500 0 010 7M18 14.800c2 .700 3.200 2.400 3.600 5.200"/></svg>',
  me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.200 3.800-6.500 8-6.500s7.200 2.300 8 6.500"/></svg>', adm: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.500-3.200 8-8 9-4.800-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><path d="M20 11l-8.500 8.500a5 5 0 01-7-7L13 4a3.500 3.500 0 015 5l-8.500 8.500a2 2 0 01-3-3L14 7"/></svg>', mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-3-6z"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', srch: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/></svg>'
};
I.eye = '<svg viewBox="0 0 24 24"><path d="M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const pwIn = (id, ac, extra = "") => `<div class="pw"><input class="in" id="${id}" type="password" autocomplete="${ac}" ${extra}><button type="button" class="eye" data-act="eye" aria-label="Mostra la password">${I.eye}</button></div>`;   // campo password con l'occhio per vederla
const KIND = { text: ["✉️", "Messaggio"], photo: ["📷", "Foto"], audio: ["🎙️", "Vocale"], video: ["🎬", "Video"], file: ["📎", "Documento"] };

/* ===== suoni ed esplosioni ===== */
let actx = null; const AC = window.AudioContext || window.webkitAudioContext;
function tone(f, d, type = "sine", v = 0.08, to) { try { actx = actx || new AC(); const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.value = f; if (to) o.frequency.exponentialRampToValueAtTime(to, actx.currentTime + d); g.gain.value = v; g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d); o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + d); } catch (e) { /* senza audio va bene lo stesso */ } }
const sfx = { in: () => { tone(880, 0.12, "triangle"); setTimeout(() => tone(1320, 0.16, "triangle"), 90); }, out: () => tone(420, 0.18, "sine", 0.06, 1100), bang: () => { tone(160, 0.5, "sawtooth", 0.16, 30); tone(70, 0.6, "square", 0.1, 25); } };
function boom(x, y, big) {
  const c = $("#boom"), g = c.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * dpr; c.height = innerHeight * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const n = big ? 150 : 60, P = Array.from({ length: n }, () => { const a = Math.random() * Math.PI * 2, s = (big ? 4 : 2) + Math.random() * (big ? 15 : 8); return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, r: 1.5 + Math.random() * (big ? 5 : 3), l: 1, h: 10 + Math.random() * 45 }; });
  const t0 = performance.now(); sfx.bang(); if (navigator.vibrate) navigator.vibrate(big ? [70, 40, 160] : 50);
  if (big) { document.body.classList.add("shake"); setTimeout(() => document.body.classList.remove("shake"), 460); }
  (function f(t) {
    const k = (t - t0) / (big ? 1100 : 700); g.clearRect(0, 0, innerWidth, innerHeight); if (k >= 1) return;
    if (big && k < 0.25) { g.fillStyle = `rgba(255,150,40,${0.55 * (1 - k * 4)})`; g.fillRect(0, 0, innerWidth, innerHeight); }
    g.globalCompositeOperation = "lighter";
    for (const p of P) { p.x += p.vx; p.y += p.vy; p.vy += 0.28; p.vx *= 0.985; p.l = 1 - k; g.beginPath(); g.fillStyle = `hsla(${p.h},100%,${55 + p.l * 25}%,${p.l})`; g.arc(p.x, p.y, p.r * (0.4 + p.l), 0, 7); g.fill(); }
    g.globalCompositeOperation = "source-over"; requestAnimationFrame(f);
  })(t0);
}

/* le fiamme del logo non ripartono da capo quando cambia schermata: ogni nuovo logo riprende dal punto in cui è arrivato l'orologio */
new MutationObserver(() => { const t = (-performance.now() / 1000).toFixed(2) + "s"; for (const l of document.querySelectorAll(".logo:not([data-lt])")) { l.dataset.lt = "1"; l.style.setProperty("--lt", t); } }).observe(document.body, { childList: true, subtree: true });

/* ===== stato ===== */
const S = { skind: "attivita", invite: null, inviteBiz: null, me: null, mfa: false, recovery: false, land: true, bot: [], region: /^Europe\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Rome") ? "eu" : "world", view: "chats", auth: "login", sent: "", other: null, chats: [], msgs: [], off: 0, people: [], q: "", admin: null, aq: "", unread: -1, busy: false, rec: null };
const now = () => Date.now() + S.off;
const secsLeft = exp => (new Date(exp).getTime() - now()) / 1000;

async function loadMe() { S.loading = (S.loading || 0) + 1; try { await loadMe0(); } finally { S.loading--; } }   // S.loading: mentre si carica, l'evento di accesso non fa ripartire tutto una seconda volta
async function loadMe0() {
  S.me = null; S.mfa = false;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (a && a.nextLevel === "aal2" && a.currentLevel !== "aal2") { S.mfa = true; return; }
  const me = await rpc("mi_me", {}); S.off = new Date(me.now).getTime() - Date.now(); S.me = me; S.aal2 = !!a && a.currentLevel === "aal2";
  if (!me.blocked && me.access) { subscribe(); api("pulisci").catch(() => {}); }
}
let chan = null;
function subscribe() { try { if (chan) sb.removeChannel(chan); chan = sb.channel("miccia-" + S.me.id).on("postgres_changes", { event: "*", schema: "public", table: "mi_signals", filter: "user_id=eq." + S.me.id }, () => tick()).subscribe(); } catch (e) { /* resta il controllo periodico */ } }

/* ===== cielo stellato: stelle che brillano e una cometa ogni tanto (20 fotogrammi al secondo, fermo se la pagina non si vede) ===== */
(function sky() {
  const c = $("#sky"); if (!c) return; const g = c.getContext("2d"); let W = 0, H = 0, stars = [], comet = null, next = 2500, last = 0; const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function draw(t) {
    g.clearRect(0, 0, W, H);
    for (const s of stars) { const a = 0.3 + 0.7 * Math.abs(Math.sin(s.p + t * 0.001 * s.s)); g.globalAlpha = a; g.fillStyle = s.o ? "#ffb066" : "#fff"; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fill();
      if (s.r > 1.4 && a > 0.8) { g.globalAlpha = a * 0.45; g.fillRect(s.x - 5, s.y - 0.4, 10, 0.8); g.fillRect(s.x - 0.4, s.y - 5, 0.8, 10); } }
    if (comet) { comet.x += comet.vx; comet.y += comet.vy; comet.l -= 0.011; const tx = comet.x - comet.vx * 18, ty = comet.y - comet.vy * 18, gr = g.createLinearGradient(comet.x, comet.y, tx, ty);
      gr.addColorStop(0, `rgba(255,240,210,${Math.max(0, comet.l)})`); gr.addColorStop(0.25, `rgba(255,150,50,${Math.max(0, comet.l) * 0.6})`); gr.addColorStop(1, "rgba(255,90,0,0)");
      g.globalAlpha = 1; g.strokeStyle = gr; g.lineWidth = 2.2; g.lineCap = "round"; g.beginPath(); g.moveTo(comet.x, comet.y); g.lineTo(tx, ty); g.stroke();
      if (comet.l <= 0 || comet.y > H + 80 || comet.x > W + 200 || comet.x < -200) comet = null; }
    g.globalAlpha = 1;
  }
  function size() { const d = Math.min(1.5, devicePixelRatio || 1); W = innerWidth; H = innerHeight; c.width = W * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0);
    stars = Array.from({ length: Math.min(170, Math.round(W * H / 5200)) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() < 0.07 ? 1.6 : Math.random() * 0.9 + 0.3, p: Math.random() * 6.28, s: 0.5 + Math.random() * 1.9, o: Math.random() < 0.14 })); draw(0); }
  function loop(t) { requestAnimationFrame(loop); if (document.hidden || t - last < 50) return; last = t;
    if (!comet && t > next) { const l = Math.random() < 0.5; comet = { x: l ? -20 : W * (0.35 + Math.random() * 0.7), y: Math.random() * H * 0.45, vx: (l ? 1 : -1) * (5 + Math.random() * 4), vy: 2.4 + Math.random() * 2.6, l: 1 }; next = t + 5000 + Math.random() * 9000; }
    draw(t); }
  let rT; addEventListener("resize", () => { clearTimeout(rT); rT = setTimeout(size, 150); }); size(); if (!still) requestAnimationFrame(loop);
})();

/* ===== domande frequenti: le stesse nella home e nella guida dentro l'app ===== */
const FAQ_IT = [
  ["Che cos'è SunMex?", "È il canale riservato tra un'attività e i suoi clienti. Documenti, IBAN, buste paga, foto e messaggi arrivano protetti: chi li riceve li apre, li salva se gli servono, e un minuto dopo l'apertura si cancellano dai nostri server. Niente resta in giro in chat o caselle email.", "cos cosa serve sunmex app canale"],
  ["A chi serve?", "A chi riceve dati e documenti dai clienti: consulenti del credito e mutui, agenzie immobiliari, commercialisti, studi legali, assicurazioni, uffici del personale, negozi che mandano codici al proprio staff.", "chi serve attività professionisti mutui agenzia commercialista avvocato negozio"],
  ["Come funziona per un'attività?", "Iscrivi l'attività con nome e cognome del titolare, cellulare, partita IVA e PEC (l'Assistenza la verifica), attivi l'abbonamento e ricevi il tuo link di invito. Lo mandi ai clienti (anche via WhatsApp o email): chi lo apre si iscrive gratis ed è subito collegato a te.", "attività iscrivere invito link codice clienti invitare"],
  ["Come funziona per un cliente?", "Apri il link che ti ha mandato l'attività, scegli nome e password: è gratis. Puoi scrivere solo alle attività che ti hanno invitato e all'assistenza. Se hai un codice attività, lo inserisci in «Attività».", "cliente gratis invito link codice iscriversi"],
  ["Come funziona il minuto?", "Il messaggio resta chiuso finché il destinatario non lo apre. Da quel momento ha 60 secondi: si può chiudere e riaprire, ma il tempo non si ferma. Poi viene cancellato dai nostri server, allegati compresi. Se non viene mai aperto si cancella dopo 7 giorni.", "minuto secondi cancella scade dura timer tempo"],
  ["Cosa resta dopo la cancellazione?", "Solo la ricevuta: chi ha mandato che tipo di messaggio (testo, foto, documento…), quando, e quando è stato aperto. Mai il contenuto. Serve all'attività per sapere che il documento è arrivato; le ricevute si cancellano dopo 12 mesi.", "ricevuta resta traccia prova consegna archivio storico"],
  ["Esiste un archivio o un backup?", "No. SunMex non tiene copie dei contenuti: testi, foto, vocali, video e documenti vengono cancellati e non si recuperano, nemmeno chiedendo all'assistenza. Se un documento ti serve, scaricalo mentre è aperto: la copia sul tuo dispositivo è tua.", "archivio backup copia salvati recuperare conservati"],
  ["Si possono fare screenshot o foto?", "Lo schermo è protetto: il contenuto si vede solo tenendo premuto il dito, a strisce che si alternano velocissime, con nome ed email di chi guarda in filigrana, e si oscura appena esci dall'app. Sul computer, il tasto di cattura lo cancella subito. Nessuna app web può però impedire del tutto una foto fatta con un altro telefono: per questo c'è la filigrana.", "screenshot foto cattura schermo fotografare protezione"],
  ["Cosa posso mandare?", "Testi, foto, video, messaggi vocali e documenti fino a 25 MB.", "mandare inviare foto video vocale audio file documento pdf allegato"],
  ["Chi può leggere i messaggi?", "Solo il destinatario. Dopo l'invio nemmeno chi l'ha mandato può rivederlo, e l'assistenza vede solo quanti messaggi ci sono, non cosa dicono.", "leggere privacy chi vede assistenza privato sicurezza"],
  ["Posso ritirare un messaggio?", "Sì, finché non è stato aperto: tocca «Ritira» sotto il messaggio e sparisce senza che nessuno lo legga.", "ritirare ritiro annullare sbagliato messaggio"],
  ["Cosa vuol dire «attività verificata»?", "Che abbiamo controllato i dati dell'attività (ragione sociale e partita IVA). Ogni attività deve comunque avere una partita IVA valida e una PEC confermata con un codice, prima di poter attivare SunMex. La spunta ✓ compare accanto al nome. Se l'attività cambia la partita IVA, la spunta va ricontrollata.", "verificata spunta verifica partita iva fiducia"],
  ["Posso bloccare o segnalare qualcuno?", "Sì: apri la conversazione e tocca ⋯ in alto. «Blocca» impedisce a quella persona di scriverti; «Segnala» avvisa l'assistenza. Puoi anche scollegarti da un'attività o togliere un cliente. Le persone bloccate le sblocchi dal Profilo.", "bloccare blocco segnalare abuso scollegare togliere cliente"],
  ["Quanto costa?", "Per i clienti è gratis. L'attività ha un abbonamento: in Europa 20 € + IVA al mese, oppure 200 € + IVA all'anno (2 mesi in omaggio); nel resto del mondo 20 $ al mese o 200 $ all'anno. Si paga con carta su Stripe, la fattura arriva per email a ogni rinnovo e si disdice quando vuoi.", "costa prezzo pagare pagamento euro dollari abbonamento mensile annuale gratis stripe carta iva fattura"],
  ["Come disdico l'abbonamento?", "In Profilo tocca «Gestisci abbonamento»: si apre la pagina sicura di Stripe dove puoi disdire, passare da mensile ad annuale o cambiare carta. Se disdici resti attivo fino alla fine del periodo già pagato, poi l'accesso si sospende; i periodi già pagati non si rimborsano.", "disdire disdetta annullare abbonamento cambiare carta rinnovo mensile annuale portale"],
  ["Come la installo sul telefono?", "Su iPhone apri il sito con Safari, tocca Condividi e poi «Aggiungi alla schermata Home». Su Android apri il menu di Chrome e scegli «Installa app». Si aprirà come una normale app.", "installare scaricare telefono home iphone android icona"],
  ["Ricevo le notifiche?", "Sì: installa SunMex sul telefono e in Profilo attiva «Notifiche». L'avviso non contiene mai il contenuto. Su iPhone funzionano solo dopo aver aggiunto l'app alla schermata Home; con «Prova» verifichi che arrivino.", "notifiche notifica avviso suono push"],
  ["Posso proteggerla con Face ID o impronta?", "Sì: in Profilo attiva «Face ID o impronta». Da quel momento, su quel telefono, l'app si apre solo con il tuo volto o la tua impronta.", "face id impronta blocco volto biometria sblocco"],
  ["Posso mettere una foto o il logo?", "Sì: in Profilo tocca il cerchio e scegli un'immagine. Per le attività è il logo che vedono i clienti.", "foto immagine logo profilo avatar"],
  ["Ho dimenticato la password", "Nella schermata di accesso tocca «Password dimenticata?»: ricevi per email un link per sceglierne una nuova.", "password dimenticata accesso recuperare reset"],
  ["Come elimino il mio account?", "In Profilo tocca «Elimina il mio account»: spariscono per sempre profilo, conversazioni, collegamenti e ricevute. Se hai un abbonamento disdicilo prima da «Gestisci abbonamento»: eliminare l'account non lo ferma da solo. I periodi già pagati non si rimborsano.", "eliminare account cancellare dati rimborso"],
  ["Come contatto l'assistenza?", "In cima alle chat trovi sempre «Assistenza»: scrivici da lì.", "assistenza aiuto help contatto problema supporto"]
];
const FAQ = EN ? EN.FAQ : FAQ_IT;
const langBtn = cls => `<button type="button" class="${cls}" data-act="lang" data-ni>${EN ? "Italiano" : "English"}</button>`;
const fmtPrice = (c, cur) => { const n = (c / 100).toLocaleString(LOC, { minimumFractionDigits: c % 100 ? 2 : 0 }); return EN ? (cur === "usd" ? "$" : "€") + n : n + (cur === "usd" ? " $" : " €"); };
const PAESI = [["IT", "Italia"], ["AT", "Austria"], ["BE", "Belgio"], ["BG", "Bulgaria"], ["CY", "Cipro"], ["HR", "Croazia"], ["DK", "Danimarca"], ["EE", "Estonia"], ["FI", "Finlandia"], ["FR", "Francia"], ["DE", "Germania"], ["GR", "Grecia"], ["IE", "Irlanda"], ["LV", "Lettonia"], ["LT", "Lituania"], ["LU", "Lussemburgo"], ["MT", "Malta"], ["NL", "Paesi Bassi"], ["PL", "Polonia"], ["PT", "Portogallo"], ["CZ", "Repubblica Ceca"], ["RO", "Romania"], ["SK", "Slovacchia"], ["SI", "Slovenia"], ["ES", "Spagna"], ["SE", "Svezia"], ["HU", "Ungheria"],
  ["CH", "Svizzera"], ["GB", "Regno Unito"], ["NO", "Norvegia"], ["AL", "Albania"], ["US", "Stati Uniti"], ["CA", "Canada"], ["MX", "Messico"], ["BR", "Brasile"], ["AR", "Argentina"], ["AU", "Australia"], ["JP", "Giappone"], ["CN", "Cina"], ["IN", "India"], ["AE", "Emirati Arabi Uniti"], ["IL", "Israele"], ["TR", "Turchia"], ["ZA", "Sudafrica"], ["XX", "Altro paese"]];

/* ===== home di presentazione ===== */
function vLanding() {
  return `<div class="land"><header class="lhead"><div class="logo sm"><i></i></div><div class="brand grow gt" style="font-size:1.35rem">SunMex</div>${langBtn("lnk small")}<button class="btn btn-sm" data-act="amode" data-v="login">Accedi</button></header>
    <section class="lhero"><div class="logo huge"><i></i></div><span class="pill">Per professionisti e attività</span><h1>Documenti dei clienti,<br><span class="gt">senza lasciare tracce</span></h1>
      <p>Il canale riservato tra te e i tuoi clienti. IBAN, documenti d'identità, buste paga, foto e codici arrivano protetti: li apri, li salvi se ti servono, e dopo un minuto si cancellano da soli. Niente più dati sensibili dimenticati in chat ed email.</p>
      <div class="cta"><button class="btn btn-pri" data-act="amode" data-v="signup" data-k="attivita">Iscrivi la tua attività</button><button class="btn" data-act="amode" data-v="signup" data-k="cliente">Sono un cliente</button></div></section>
    <section class="lsec"><div class="lgrid">
      <div class="lcard"><b class="e">🏠</b><h3>Mutui e immobili</h3><p>Il cliente ti manda buste paga, CUD, documento e codice fiscale per la pratica. Tu li scarichi, dal server spariscono.</p></div>
      <div class="lcard"><b class="e">📑</b><h3>Studi e uffici</h3><p>Commercialisti, avvocati, assicurazioni, personale: dati e documenti dei clienti senza archivi paralleli in WhatsApp.</p></div>
      <div class="lcard"><b class="e">🔑</b><h3>Negozi e staff</h3><p>Codici dell'allarme, password del Wi-Fi o del gestionale ai dipendenti, senza restare nelle chat di gruppo.</p></div></div></section>
    <section class="lsec"><div class="privbox"><h2>🔒 Meno dati in giro, <span class="gt">meno rischi</span></h2>
      <ul><li><b>Nessun archivio.</b> Testi, foto, vocali, video e documenti si cancellano dai nostri server un minuto dopo l'apertura; quelli mai aperti dopo 7 giorni. Niente backup da cui recuperarli.</li>
        <li><b>Resta solo la ricevuta.</b> Chi ha mandato cosa e quando è stato aperto, mai il contenuto: sai che il documento è arrivato.</li>
        <li><b>Solo tra te e i tuoi clienti.</b> Nessun elenco pubblico: il cliente entra con il tuo invito e scrive solo a chi lo ha invitato.</li>
        <li><b>Attività verificate.</b> Controlliamo ragione sociale e partita IVA: i clienti vedono la spunta ✓ accanto al tuo nome.</li>
        <li><b>Nessuno legge.</b> Il contenuto lo vede solo chi lo riceve: non chi l'ha mandato dopo l'invio, non l'assistenza.</li></ul>
      <p class="tiny muted">Aiuta a ridurre i dati personali conservati, come chiede il GDPR. Un documento che scarichi resta sul tuo dispositivo e ne rispondi tu; nessuna app può impedire una foto fatta con un altro telefono, per questo il nome di chi guarda compare in filigrana.</p></div></section>
    <section class="lsec"><h2>Come funziona</h2><ol class="steps">
      <li><b>Iscrivi l'attività</b><span>Titolare, cellulare, partita IVA e PEC confermata con un codice. Poi attivi l'abbonamento, mensile o annuale.</span></li>
      <li><b>Invita i clienti</b><span>Manda il tuo link di invito anche via WhatsApp o email: il cliente si iscrive gratis ed è collegato a te.</span></li>
      <li><b>Ricevete in modo protetto</b><span>Documenti, foto e messaggi restano chiusi finché non vengono aperti. Si leggono tenendo premuto.</span></li>
      <li><b>Si cancellano da soli</b><span>Un minuto dopo l'apertura il contenuto sparisce. Resta solo la ricevuta.</span></li></ol></section>
    <section class="lsec"><div class="price"><h2>Abbonamento per l'attività</h2><div class="big gt" style="margin:12px 0 4px">20 €<small class="persub"> + IVA / mese</small></div><div class="muted">oppure <b>200 € + IVA all'anno: 2 mesi in omaggio</b><br>nel resto del mondo 20 $ al mese o 200 $ all'anno · disdici quando vuoi · per i clienti è gratis</div>
      <ul><li>Clienti illimitati con il tuo link di invito</li><li>Documenti, foto, vocali e video protetti</li><li>Ricevute di consegna e lettura</li><li>Pagamento sicuro con Stripe e fattura a ogni rinnovo</li></ul>
      <button class="btn btn-pri btn-block" data-act="amode" data-v="signup" data-k="attivita">Iscrivi la tua attività</button></div></section>
    <section class="lsec"><h2>Domande frequenti</h2>${FAQ.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</section>
    <footer class="lfoot"><button class="lnk small" data-act="privacy">Privacy (GDPR)</button> · <button class="lnk small" data-act="cookie">Cookie</button> · <button class="lnk small" data-act="terms">Condizioni</button><br>
      Myvikon S.r.l. · P.IVA 02530810999 · Via XX Settembre 3/5, 16121 Genova<br>info@sunmex.site · PEC myvikon@pec.it</footer></div>`;
}

/* ===== attivazione dell'accesso (abbonamento mensile o annuale con Stripe) ===== */
function vPay() {
  const me = S.me, w = me.region === "world", bl = me.billing || {}, iso = bl.country_iso || (w ? "US" : "IT"), y = S.plan === "anno";
  const scaduto = me.subscribed && me.paid_until && new Date(me.paid_until) < new Date();
  const net = w ? (y ? me.usd_y : me.usd) : (y ? me.net_eur_y : me.net_eur), gross = w ? net : (y ? me.gross_eur_y : me.gross_eur), cur = w ? "usd" : "eur";
  return `<div class="auth"><div class="hero"><div class="logo big"><i></i></div><h1 class="gt" style="font-size:2rem">Ciao ${esc(me.name)}!</h1><p class="muted">${scaduto ? "Il tuo abbonamento è scaduto: rinnovalo per tornare dai tuoi clienti." : "Manca solo un passo per entrare."}</p></div>
    <div class="box price"><h2>${scaduto ? "Rinnova SunMex" : "Attiva SunMex"}</h2>
      <div class="seg" style="margin:14px 0 6px"><button type="button" class="${w ? "" : "on"}" data-act="preg" data-v="eu">Europa · €</button><button type="button" class="${w ? "on" : ""}" data-act="preg" data-v="world">Resto del mondo · $</button></div>
      <div class="seg" style="margin:6px 0 6px"><button type="button" class="${y ? "" : "on"}" data-act="pplan" data-v="mese">Mensile</button><button type="button" class="${y ? "on" : ""}" data-act="pplan" data-v="anno">Annuale · 2 mesi in omaggio</button></div>
      <div class="big gt" style="margin:12px 0 4px">${fmtPrice(net, cur)}<small class="persub">${w ? "" : " + IVA"} / ${y ? "anno" : "mese"}</small></div>
      <div class="muted">${w ? "senza IVA" : `${fmtPrice(gross, cur)} IVA ${me.vat_rate}% inclusa`} · ${y ? "si rinnova ogni anno" : "si rinnova ogni mese"} · disdici quando vuoi</div>
      <ul><li>${y ? "Paghi 10 mesi, ne usi 12" : "Nessun vincolo: disdici quando vuoi"}</li><li>Clienti illimitati, gratis per loro</li><li>Pagamento sicuro con carta su Stripe</li><li>Fattura per email a ogni rinnovo</li></ul>
      <div style="text-align:left"><h3 style="margin:6px 0 10px">Dati per la fattura</h3>
        <label class="f"><span>Nome e cognome o ragione sociale</span><input class="in" id="bn" maxlength="120" autocomplete="name" value="${esc(bl.name || me.name || "")}"></label>
        <label class="f"><span>Indirizzo</span><input class="in" id="bs" maxlength="160" autocomplete="street-address" value="${esc(bl.street || "")}"></label>
        <div class="row" style="flex-wrap:nowrap;align-items:flex-start"><label class="f" style="width:38%"><span>CAP</span><input class="in" id="bz" maxlength="16" autocomplete="postal-code" value="${esc(bl.postal_code || "")}"></label><label class="f grow"><span>Città</span><input class="in" id="bc" maxlength="80" autocomplete="address-level2" value="${esc(bl.city || (me.biz || {}).citta || "")}"></label></div>
        <div class="row" style="flex-wrap:nowrap;align-items:flex-start"><label class="f grow"><span>Paese</span><select class="in" id="bco">${PAESI.map(([c, n]) => `<option value="${c}" ${c === iso ? "selected" : ""}>${n}</option>`).join("")}</select></label><label class="f" style="width:30%"><span>Provincia</span><input class="in" id="bp" maxlength="4" placeholder="GE" value="${esc(bl.province || "")}"></label></div>
        <label class="f"><span>Codice fiscale o partita IVA (facoltativo)</span><input class="in" id="bt" maxlength="20" autocapitalize="characters" spellcheck="false" value="${esc(bl.vat_number || bl.tax_code || (me.biz || {}).piva || "")}"></label></div>
      <label class="chk" style="text-align:left"><input type="checkbox" id="payok"><span>Chiedo l'attivazione immediata del servizio e so che, una volta attivato, non potrò più esercitare il diritto di recesso per il periodo pagato; l'abbonamento si rinnova da solo finché non lo disdico (<button type="button" class="lnk" style="padding:0" data-act="terms">condizioni</button>).</span></label>
      <button class="btn btn-pri btn-block" data-act="pay">Abbonati · ${fmtPrice(gross, cur)} / ${y ? "anno" : "mese"}</button>
      <button class="btn btn-block" style="margin-top:10px" data-act="paid">Ho già pagato</button></div>
    <p class="small muted" style="margin-top:16px;text-align:center">Accesso come ${esc(me.email)} · <button class="lnk small" data-act="logout">Esci</button></p></div>`;
}
async function checkPaid(session_id) {
  toast("Controllo il pagamento…");
  try { await api("verifica", session_id ? { session_id } : {}); await loadMe(); S.view = "chats"; render(); if (S.me && S.me.access) { boom(innerWidth / 2, innerHeight / 2.4, true); toast("Pagamento ricevuto: benvenuto su SunMex! La fattura ti arriva per email."); loadChats().catch(() => {}); setTimeout(onboarding, 2600); } }
  catch (e) { fail(e); }
}

/* ===== guida: un piccolo bot che risponde alle domande sul funzionamento (tutto dentro l'app, senza server) ===== */
const BOT = { name: "Guida SunMex", bot: true };
function botAnswer(text) {
  const words = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(w => w.length > 2); let best = null, score = 0;
  for (const f of FAQ) { const keys = (f[2] + " " + f[0]).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); let n = 0; for (const w of words) if (keys.includes(w)) n += w.length > 4 ? 2 : 1; if (n > score) { score = n; best = f; } }
  if (/^(ciao|salve|buongiorno|buonasera|hey|ehi|hello|hi|good (morning|evening))\b/i.test(text.trim()) && score < 2) return "Ciao! Sono la guida di SunMex. Chiedimi come funziona il minuto, cosa puoi mandare, quanto costa… oppure tocca una delle domande qui sotto.";
  if (/grazie|thank/i.test(text) && score < 2) return "Di niente! Se ti serve altro sono qui.";
  return best && score >= 2 ? best[1] : "Questa non la so. Prova con una delle domande qui sotto, oppure scrivi all'Assistenza: la trovi in cima alle chat e ti risponde una persona.";
}
const botHtml = () => S.bot.map(m => m.me ? `<div class="b botme" data-ni>${esc(m.t)}</div>` : `<div class="b bot">${m.wait ? `<span class="dots"><i></i><i></i><i></i></span>` : esc(m.t)}</div>`).join("");
function vBot() {
  if (!S.bot.length) S.bot.push({ t: `Ciao ${S.me.name}! Sono la guida di SunMex ☀️ Ti spiego come funziona l'app: tocca una domanda o scrivimela.` });
  return `<header class="top"><button class="iconbtn" data-act="go" data-v="chats" aria-label="Indietro">${I.back}</button><span class="av sm bot">🤖</span><div class="grow"><b>Guida SunMex</b><div class="tiny muted">Risponde subito · non è una persona</div></div></header>
    <div class="msgs" id="msgs">${botHtml()}</div><div class="chips">${FAQ.map((f, i) => `<button data-act="botq" data-i="${i}">${esc(f[0])}</button>`).join("")}</div>
    <div class="composer"><textarea class="in" id="btx" rows="1" maxlength="300" placeholder="Fai una domanda…"></textarea><button class="cbtn send" data-act="botsend" aria-label="Invia">${I.send}</button></div>`;
}
function botAsk(q) {
  q = q.trim(); if (!q) return; S.bot.push({ me: true, t: q }, { wait: true }); const el = $("#msgs"); el.innerHTML = botHtml(); el.scrollTop = el.scrollHeight; sfx.out();
  setTimeout(() => { S.bot.pop(); S.bot.push({ t: botAnswer(q) }); if (S.view !== "bot") return; const e = $("#msgs"); e.innerHTML = botHtml(); $$(".b", e).slice(0, -1).forEach(b => b.style.animation = "none"); e.scrollTop = e.scrollHeight; sfx.in(); }, 650);
}

/* ===== sul telefono: installazione, blocco con Face ID / impronta, notifiche ===== */
const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* memoria non disponibile */ } } };
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const Dev = {
  installed: () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
  ios: () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  canBio: () => !!(window.PublicKeyCredential && navigator.credentials), lockKey: () => "mi_lock_" + (S.me ? S.me.id : ""), hasLock: () => !!LS.get(Dev.lockKey()),
  canPush: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window, hasPush: () => LS.get("mi_push") === (S.me ? S.me.id : "-"),
  mobile: () => matchMedia("(pointer:coarse)").matches, need: () => !!(S.me && S.me.access) && Dev.mobile() && !(Dev.installed() && Dev.hasPush()),   // finché l'app non è installata con le notifiche attive
  evt: null
};
const SS = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* non disponibile */ } } };
addEventListener("beforeinstallprompt", e => { e.preventDefault(); Dev.evt = e; });
async function bioOn() {   // registra questo telefono: da qui in poi l'app si apre solo con Face ID o impronta
  if (!Dev.canBio() || !(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))) throw new Error("Questo dispositivo non ha Face ID o impronta disponibili per il browser");
  const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "SunMex", id: location.hostname }, user: { id: new TextEncoder().encode(S.me.id), name: S.me.email, displayName: S.me.name },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none" } });
  LS.set(Dev.lockKey(), b64u(c.rawId));
}
async function bioAsk() { await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, allowCredentials: [{ type: "public-key", id: unb64u(LS.get(Dev.lockKey())) }], userVerification: "required", timeout: 60000 } }); }
async function pushOn() {
  if (!Dev.canPush()) throw new Error(Dev.ios() && !Dev.installed() ? "Su iPhone le notifiche funzionano solo dopo aver aggiunto SunMex alla schermata Home" : "Questo browser non supporta le notifiche");
  if (await Notification.requestPermission() !== "granted") throw new Error("Notifiche non consentite: attivale nelle impostazioni del telefono");
  const reg = await navigator.serviceWorker.ready, key = (await api("vapid")).key, sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
  await rpc("mi_push_save", { p_endpoint: sub.endpoint }); LS.set("mi_push", S.me.id);
}
async function pushOff() { try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) { await rpc("mi_push_off", { p_endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch (e) { /* già spente */ } LS.set("mi_push", null); }
const devRows = short => {
  const row = (ic, t, sub, btn) => `<div class="drow"><span class="dic">${ic}</span><div class="grow"><b>${t}</b><div class="small muted">${sub}</div></div>${btn}</div>`, done = `<span class="tag g">✓ attivo</span>`;
  return row("📲", "Installa l'app", Dev.installed() ? "SunMex è installata su questo dispositivo." : Dev.ios() ? "In Safari tocca Condividi <b>⬆︎</b> e poi «Aggiungi alla schermata Home»." : Dev.evt ? "Aggiungila alla schermata Home: si apre come una vera app." : "Apri il menu del browser (⋮) e scegli «Installa app» o «Aggiungi a schermata Home».", Dev.installed() ? done : Dev.evt ? `<button class="btn btn-sm btn-pri" data-act="dinstall">Installa</button>` : "")
    + (short ? "" : row("🔐", "Face ID o impronta", Dev.hasLock() ? "L'app si apre solo con il tuo volto o la tua impronta." : "Blocca l'app: per aprirla servirà il tuo volto o la tua impronta.", Dev.hasLock() ? `<button class="btn btn-sm" data-act="dbio" data-v="0">Togli</button>` : `<button class="btn btn-sm btn-pri" data-act="dbio" data-v="1">Attiva</button>`))
    + row("🔔", "Notifiche", Dev.hasPush() ? "Ricevi un avviso quando arriva un messaggio, anche ad app chiusa." : "Ricevi un avviso quando arriva un messaggio (mai il contenuto).", Dev.hasPush() ? `<button class="btn btn-sm" data-act="dtest">Prova</button> <button class="btn btn-sm" data-act="dpush" data-v="0">Spegni</button>` : `<button class="btn btn-sm btn-pri" data-act="dpush" data-v="1">Attiva</button>`);
};
function onboarding() { sheet(`<h2>Porta SunMex sul telefono</h2><p class="muted small" style="margin:6px 0 4px">Tre passi per usarla al meglio: installala, proteggila e attiva gli avvisi.</p><div id="devbox">${devRows()}</div><button class="btn btn-block" style="margin-top:14px" data-act="sheetx">Fatto</button>`); SS.set("mi_onb", "1"); }
const refreshDev = () => $$("#devbox").forEach(b => b.innerHTML = devRows(b.dataset.short === "1"));
const vLock = () => `<div class="auth" style="justify-content:center"><div class="hero"><div class="logo big"><i></i></div><h1 class="gt" style="font-size:2rem">SunMex è bloccata</h1><p class="muted">Sblocca con Face ID o impronta.</p></div>
  <div class="box" style="text-align:center"><button class="btn btn-pri btn-block" data-act="unlock">🔐 Sblocca</button><p class="small" style="margin-top:16px"><button class="lnk small" data-act="logout">Esci ed entra con la password</button></p></div></div>`;
async function unlock(silent) { try { await bioAsk(); S.locked = false; render(); loadChats().catch(() => {}); } catch (e) { if (!silent) toast("Sblocco non riuscito: riprova", 1); } }

// il service worker sceglie il testo dell'avviso (che arriva senza contenuto) in base allo stato salvato qui
let swSt = "";
function swState() {
  const v = !S.me ? "" : S.me.is_admin ? "tecnico" : isBiz() && !S.me.access && !S.me.biz_ready && (S.me.biz || {}).pec ? "attesa-pec" : "";
  if (v === swSt || !("caches" in window)) return; swSt = v;
  caches.open("sunmex-stato").then(c => v ? c.put("/stato", new Response(v)) : c.delete("/stato")).catch(() => {});
}
// attività in attesa della PEC: si ricontrolla ogni 20 secondi e quando si torna nell'app
async function pecCheck() {
  if (document.hidden || !S.me || S.me.access || !isBiz() || S.me.biz_ready || !(S.me.biz || {}).pec) return;
  try { await loadMe(); if (S.me.pec_ok) { render(); toast("PEC confermata: ora puoi attivare SunMex"); } } catch (e) { /* riprova al prossimo giro */ }
}
setInterval(pecCheck, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) pecCheck(); });

/* ===== accesso ===== */
function vAuth() {
  const hero = `<div class="hero"><div class="logo big"><i></i></div><h1 class="gt">SunMex</h1><p class="muted">Il canale riservato tra attività e clienti.</p></div>`;
  if (S.recovery) return `<div class="auth">${hero}<form class="box card" id="f"><h2 style="margin-bottom:14px">${S.invited ? "Benvenuto! Scegli la tua password" : "Nuova password"}</h2><label class="f"><span>Scegli una password (almeno 8 caratteri)</span>${pwIn("np", "new-password", 'minlength="8" required')}</label><button class="btn btn-pri btn-block" data-act="newpass">Salva ed entra</button></form></div>`;
  if (S.mfa) return `<div class="auth">${hero}<form class="box card" id="f"><label class="f"><span>Codice di Google Authenticator</span><input class="in" id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" required></label><button class="btn btn-pri btn-block" data-act="mfa">Entra</button><p class="small" style="text-align:center;margin:12px 0 0"><button type="button" class="lnk" data-act="logout">Cambia account</button></p></form></div>`;
  if (S.me && S.me.blocked) return `<div class="auth">${hero}<div class="box card" style="text-align:center"><h2>Account sospeso</h2><p class="muted" style="margin-top:8px">Il tuo account è stato sospeso dall'assistenza.</p><button class="btn btn-block" data-act="logout">Esci</button></div></div>`;
  if (S.sent) return `<div class="auth">${hero}<div class="box card" style="text-align:center"><div style="font-size:3rem">📬</div><h2>Controlla la posta</h2><p class="muted" style="margin-top:8px">${S.sent}</p><button class="btn btn-block" data-act="amode" data-v="login">Torna all'accesso</button></div></div>`;
  const f = S.auth;
  return `<div class="auth">${hero}
    <div class="box card">${f === "forgot" ? `<h2 style="margin-bottom:14px">Password dimenticata</h2>` : `<div class="seg"><button type="button" class="${f === "login" ? "on" : ""}" data-act="amode" data-v="login">Accedi</button><button type="button" class="${f === "signup" ? "on" : ""}" data-act="amode" data-v="signup">Registrati</button></div>`}
    <form id="f" novalidate>
      ${f === "signup" && S.inviteBiz ? `<div class="invcard">${avatar({ ...S.inviteBiz, kind: "attivita" })}<div class="grow"><span class="tiny muted">Ti ha invitato</span><br><b>${esc(S.inviteBiz.name)}</b>${S.inviteBiz.verified ? ` <span class="vbadge" title="Attività verificata">✓</span>` : ""}${S.inviteBiz.categoria ? `<div class="tiny muted">${esc(S.inviteBiz.categoria)}</div>` : ""}</div></div>` : ""}
      ${f === "signup" && !S.inviteBiz ? `<div class="seg" style="margin-bottom:12px"><button type="button" class="${S.skind === "attivita" ? "on" : ""}" data-act="skind" data-v="attivita">Attività</button><button type="button" class="${S.skind === "cliente" ? "on" : ""}" data-act="skind" data-v="cliente">Cliente</button></div>
        <p class="tiny muted" style="margin:-4px 0 12px">${S.skind === "attivita" ? "Per professionisti e negozi: ricevi un link per invitare i tuoi clienti. Abbonamento mensile o annuale, i clienti sono gratis." : "Gratis. Di solito entri con il link che ti manda l'attività: così sei già collegato a lei."}</p>` : ""}
      ${f === "signup" ? `<label class="f"><span>${S.skind === "attivita" && !S.inviteBiz ? "Nome dell'attività (lo vedranno i clienti)" : "Il tuo nome (lo vedrà l'attività)"}</span><input class="in" id="sn" maxlength="40" autocomplete="${S.skind === "attivita" && !S.inviteBiz ? "organization" : "name"}" required></label>` : ""}
      ${f === "signup" && S.skind === "attivita" && !S.inviteBiz ? `<label class="f"><span>Nome e cognome del titolare</span><input class="in" id="stit" maxlength="80" autocomplete="name"></label><label class="f"><span>Cellulare</span><input class="in" id="scel" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="333 123 4567"></label>` : ""}
      <label class="f"><span>Email</span><input class="in" id="se" type="${f === "login" ? "text" : "email"}" inputmode="email" autocomplete="${f === "login" ? "username" : "email"}" autocapitalize="off" spellcheck="false" required></label>
      ${f !== "forgot" ? `<label class="f"><span>Password${f === "signup" ? " (almeno 8 caratteri)" : ""}</span>${pwIn("sp", f === "signup" ? "new-password" : "current-password", "required")}</label>` : ""}
      ${f === "signup" && S.skind === "attivita" && !S.inviteBiz ? `<label class="f" style="margin-bottom:6px"><span>Dove ti trovi?</span></label><div class="seg"><button type="button" class="${S.region === "eu" ? "on" : ""}" data-act="sreg" data-v="eu">Europa · €</button><button type="button" class="${S.region === "world" ? "on" : ""}" data-act="sreg" data-v="world">Resto del mondo · $</button></div>` : ""}
      ${f === "signup" ? `<label class="chk"><input type="checkbox" id="spr"><span>Ho letto l'<button type="button" class="lnk" style="padding:0" data-act="privacy">informativa sulla privacy</button> e accetto le <button type="button" class="lnk" style="padding:0" data-act="terms">condizioni d'uso e di vendita</button>.</span></label>` : ""}
      <button class="btn btn-pri btn-block" data-act="${f}">${f === "login" ? "Entra" : f === "signup" ? (S.skind === "attivita" && !S.inviteBiz ? "Iscrivi l'attività" : "Crea il mio account gratis") : "Mandami il link"}</button>
    </form>
    <p class="small" style="text-align:center;margin:14px 0 0">${f === "login" ? `<button type="button" class="lnk" data-act="amode" data-v="forgot">Password dimenticata?</button>` : f === "forgot" ? `<button type="button" class="lnk" data-act="amode" data-v="login">Torna all'accesso</button>` : ""}</p></div>
    <p class="tiny muted" style="margin-top:18px;text-align:center"><button type="button" class="lnk tiny" data-act="home">← Home</button> · ${langBtn("lnk tiny")} · <button type="button" class="lnk tiny" data-act="privacy">Privacy</button> · <button type="button" class="lnk tiny" data-act="terms">Condizioni</button></p></div>`;
}

/* ===== schermate principali ===== */
const nav = () => { const u = S.chats.reduce((s, c) => s + c.unread, 0); return `<nav class="nav">${[["chats", "Chat", I.chat], ["people", S.me.is_help ? "Persone" : isBiz() ? "Clienti" : "Attività", I.ppl], ["profile", "Profilo", I.me]].concat(S.me.is_admin ? [["admin", "Tecnico", I.adm]] : [])
  .map(([k, l, ic]) => `<button class="${S.view === k ? "on" : ""}" data-act="go" data-v="${k}">${ic}${l}${k === "chats" && u ? `<span class="dot">${u}</span>` : ""}</button>`).join("")}</nav>`; };
const vb = u => u && u.kind === "attivita" && u.verified ? ` <span class="vbadge" title="Attività verificata">✓</span>` : "";
const isBiz = () => S.me && S.me.kind === "attivita" && !S.me.is_help;
// partita IVA: italiana con cifra di controllo (anche con IT davanti) o di un altro Paese UE con il prefisso; fuori Europa basta un numero fiscale
const PIVA_UE = /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI|CH|GB|NO|SM)[0-9A-Z]{8,12}$/;
function pivaOk(v, world) {
  v = String(v || "").toUpperCase().replace(/[\s.\-]/g, ""); if (world) return /^[0-9A-Z]{5,20}$/.test(v); if (/^IT\d{11}$/.test(v)) v = v.slice(2);
  if (/^\d{11}$/.test(v)) { if (v === "00000000000") return false; let t = 0; for (let i = 0; i < 11; i++) { let d = +v[i]; if (i % 2) { d *= 2; if (d > 9) d -= 9; } t += d; } return t % 10 === 0; }
  return PIVA_UE.test(v);
}
const cellOk = v => { v = String(v || "").replace(/[\s.\-/()]/g, "").replace(/^00/, "+"); return /^3\d{8,9}$/.test(v) || /^\+393\d{8,9}$/.test(v) || (/^\+\d{8,15}$/.test(v) && !/^\+39/.test(v)); };
const titOk = v => String(v || "").trim().split(/\s+/).filter(w => /\p{L}{2,}/u.test(w)).length >= 2;
const bizFields = () => { const b = S.me.biz || {}, w = S.me.region === "world"; return `
      <label class="f"><span>Nome e cognome del titolare</span><input class="in" id="btit" maxlength="80" autocomplete="name" value="${esc(b.titolare || "")}"></label>
      <label class="f"><span>Cellulare</span><input class="in" id="bcel" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="333 123 4567" value="${esc(b.cell || "")}"></label>
      <label class="f"><span>${w ? "Partita IVA o numero fiscale dell'attività" : "Partita IVA"}</span><input class="in" id="bpiva" maxlength="20" inputmode="${w ? "text" : "numeric"}" value="${esc(b.piva || "")}" autocapitalize="characters" spellcheck="false"></label>
      <label class="f"><span>${w ? "PEC o email dell'attività" : "PEC"} ${S.me.pec_mail ? "(ti mandiamo un codice per confermarla)" : "(la controlla l'Assistenza)"}</span><input class="in" id="bpec" type="email" inputmode="email" maxlength="120" autocapitalize="off" spellcheck="false" value="${esc(b.pec || "")}"></label>
      ${w ? "" : `<label class="f"><span>Codice SDI (facoltativo, per la fattura elettronica)</span><input class="in" id="bsdi" maxlength="7" autocapitalize="characters" spellcheck="false" value="${esc(b.sdi || "")}"></label>`}
      <label class="f"><span>Settore (es. Consulenza mutui, Agenzia immobiliare)</span><input class="in" id="bcat" maxlength="60" value="${esc(b.categoria || "")}"></label>
      <label class="f"><span>Città</span><input class="in" id="bcit" maxlength="60" value="${esc(b.citta || "")}"></label>`; };
// riquadro per confermare la PEC con il codice
const pecBox = () => { const b = S.me.biz || {}; if (!b.pec) return ""; if (S.me.pec_ok) return `<p class="small" style="margin:10px 0 0"><span class="tag g">✓ PEC confermata</span> ${esc(b.pec)}</p>`;
  return `<div class="pecbox"><p class="small" style="margin:0 0 10px">${S.pecSent ? `Ti abbiamo mandato un codice a <b>${esc(b.pec)}</b>: guardalo nella casella PEC.` : `La PEC <b>${esc(b.pec)}</b> non è ancora confermata: ti mandiamo un codice di 6 cifre, così siamo sicuri che sia tua.`}</p>
    ${S.pecSent ? `<label class="f"><span>Codice ricevuto sulla PEC</span><input class="in" id="pcode" inputmode="numeric" maxlength="7" autocomplete="one-time-code" placeholder="123456"></label><button class="btn btn-pri btn-block" data-act="pecok">Conferma la PEC</button>` : ""}
    <button class="btn btn-block" style="margin-top:8px" data-act="pecsend">${S.pecSent ? "Mandami un altro codice" : "Mandami il codice sulla PEC"}</button></div>`; };
// PEC in attesa: la conferma l'Assistenza (finché l'invio dei codici non è attivo); intanto app sul telefono e notifiche, per sapere quando si può andare avanti
const pecWait = full => { const b = S.me.biz || {}; return `<div class="pecbox"><p style="margin:0 0 6px"><b>⏳ PEC in verifica</b></p>
    <p class="small" style="margin:0 0 10px">L'Assistenza controlla che <b>${esc(b.pec)}</b> sia davvero della tua attività e la conferma, di solito entro un giorno lavorativo.${full ? " Finché non è confermata non puoi andare avanti." : ""}</p>
    ${full ? `<p class="small" style="margin:0 0 4px"><b>Intanto installa SunMex sul telefono e attiva le notifiche:</b> ti arriva un avviso appena la PEC è confermata.</p><div id="devbox" data-short="1">${devRows(true)}</div>` : ""}
    <p class="tiny muted" style="margin:10px 0 0">Domande? Scrivi a <a href="mailto:info@sunmex.site?subject=${encodeURIComponent("Conferma PEC · " + S.me.name)}">info@sunmex.site</a></p></div>`; };
// prima del pagamento: i dati dell'attività e la PEC confermata
function vBizSetup() {
  const me = S.me, b = me.biz || {}, saved = !!(b.titolare && b.cell && b.piva && b.pec);
  return `<div class="auth"><div class="hero"><div class="logo big"><i></i></div><h1 class="gt" style="font-size:2rem">Ciao ${esc(me.name)}!</h1><p class="muted">Prima di attivare SunMex ci servono i dati della tua attività: così i tuoi clienti sanno che dietro c'è un'attività vera.</p></div>
    <div class="box card"><div class="steps3"><span class="${saved ? "done" : "on"}">1 · Dati</span><span class="${saved ? "on" : ""}">2 · PEC</span><span>3 · Pagamento</span></div>
      ${saved && !me.pec_mail ? pecWait(true) + `<p class="tiny muted" style="margin:16px 0 8px">I tuoi dati (puoi correggerli):</p>` : ""}
      ${bizFields()}
      <button class="btn ${saved ? "" : "btn-pri"} btn-block" data-act="bizsave" data-pec="1">${saved ? "Salva le modifiche" : me.pec_mail ? "Salva e mandami il codice sulla PEC" : "Salva e manda la PEC in verifica"}</button>
      ${saved && me.pec_mail ? pecBox() : ""}
      <p class="tiny muted" style="margin:12px 0 0">Il titolare, il cellulare e la PEC li vede solo l'assistenza, mai i clienti. Se hai già pagato: <button type="button" class="lnk tiny" data-act="paid">controlla il pagamento</button>.</p></div>
    <p class="small muted" style="margin-top:16px;text-align:center">Accesso come ${esc(me.email)} · <button class="lnk small" data-act="logout">Esci</button></p></div>`;
}
const inviteUrl = () => `${location.origin}/?a=${S.me.code}`;
const topBar = (title, extra = "") => `<header class="top"><div class="logo sm"><i></i></div><div class="brand grow gt">${title}</div>${extra}</header>`;
function chatsHtml() {
  const list = S.chats.slice(); const help = S.me.help_id && !S.me.is_help && !list.some(c => c.other === S.me.help_id);
  const row = (c, i) => { const sub = c.unread ? `🔒 ${c.unread === 1 ? "1 messaggio da aprire" : c.unread + " messaggi da aprire"}` : c.burning ? "⏳ Aperto, si cancella a breve" : c.sent ? `✓ ${c.sent === 1 ? "1 tuo messaggio in attesa" : c.sent + " tuoi messaggi in attesa"}` : c.is_help ? "Scrivici per qualsiasi cosa" : "Nessun messaggio in sospeso";
    return `<button class="item ${c.unread ? "hot" : ""}" style="animation-delay:${Math.min(i, 8) * 40}ms" data-act="open" data-id="${c.other}">${avatar(c)}<span class="grow"><b>${esc(c.name)}</b>${vb(c)}<span class="sub">${sub}</span></span>${c.unread ? `<span class="badge">${c.unread}</span>` : ""}</button>`; };
  const nudge = !Dev.need() ? "" : `<button class="item nudge" data-act="onb"><span class="av bot">📲</span><span class="grow"><b>${Dev.installed() ? "Attiva le notifiche" : "Installa SunMex sul telefono"}</b><span class="sub">${Dev.installed() ? "Altrimenti non ti accorgi dei nuovi messaggi" : "Così senti le notifiche quando ti scrivono"}</span></span></button>`;
  const guida = nudge;
  return guida + (help ? row({ other: S.me.help_id, name: "Assistenza", is_help: true, unread: 0, burning: 0, sent: 0 }, 0) : "") + list.map(row).join("") +
    (list.length < 2 ? `<div class="empty" style="padding-top:26px"><p>${isBiz() ? "Invita i tuoi clienti dalla scheda «Clienti»: con il tuo link si iscrivono gratis e sono collegati a te." : S.me.is_help ? "Tocca + per scrivere a qualcuno." : "Tocca + per scrivere alle attività che ti hanno invitato."}<br>Ogni messaggio si cancella un minuto dopo l'apertura.</p></div>` : "");
}
const vChats = () => topBar("SunMex") + `<div class="scroll" id="list">${chatsHtml()}</div><button class="fab" data-act="go" data-v="people" aria-label="Nuova chat">${I.plus}</button><button class="botfab" data-act="go" data-v="bot" aria-label="Guida SunMex" title="Guida SunMex">?</button>` + nav();
const peopleHtml = () => S.people.length ? S.people.map((u, i) => `<button class="item" style="animation-delay:${Math.min(i, 10) * 30}ms" data-act="open" data-id="${u.id}">${avatar(u)}<span class="grow"><b>${esc(u.name)}</b>${vb(u)}<span class="sub">${u.is_help ? "Assistenza · scrivici per qualsiasi cosa" : [u.kind === "attivita" && u.categoria ? esc(u.categoria) : u.my_client ? "Cliente" : "", u.online ? "In linea" : ""].filter(Boolean).join(" · ") || "Tocca per scrivere"}</span></span></button>`).join("")
  : `<div class="empty"><p>${S.q ? "Nessuno con questo nome." : isBiz() ? "Ancora nessun cliente: manda il tuo link di invito." : "Ancora nessuna attività: apri il link che ti ha mandato l'attività o inserisci il suo codice qui sopra."}</p></div>`;
const peopleTop = () => S.me.is_help ? "" : isBiz() ? `<div class="card invbox"><h2>Invita i tuoi clienti</h2><p class="small muted" style="margin:6px 0 10px">Manda questo link (anche via WhatsApp o email): il cliente si iscrive gratis ed è subito collegato a te.</p>
    <div class="invlink" data-ni>${esc(inviteUrl())}</div><div class="row" style="margin-top:10px"><button class="btn btn-pri grow" data-act="ishare">Condividi il link</button><button class="btn grow" data-act="icopy">Copia</button></div>
    <p class="tiny muted" style="margin:10px 0 0">Codice attività: <b data-ni>${esc(S.me.code || "")}</b></p></div>`
  : `<div class="card invbox"><h2>Aggiungi un'attività</h2><p class="small muted" style="margin:6px 0 10px">Hai un codice attività? Scrivilo qui. Di solito basta aprire il link che ti ha mandato l'attività.</p>
    <div class="row" style="flex-wrap:nowrap"><input class="in grow" id="jcode" maxlength="8" placeholder="ABCD2345" autocapitalize="characters" spellcheck="false" autocomplete="off"><button class="btn btn-pri" data-act="join">Aggiungi</button></div></div>`;
const vPeople = () => topBar(S.me.is_help ? "Persone" : isBiz() ? "Clienti" : "Attività") + `<div class="scroll">${peopleTop()}<div class="search">${I.srch}<input class="in" id="pq" placeholder="Cerca per nome" value="${esc(S.q)}" autocomplete="off"></div><div id="plist">${peopleHtml()}</div></div>` + nav();

function msgHtml(m) {
  const [ic, lb] = KIND[m.kind], extra = m.kind === "audio" && m.meta.secs ? " · " + mmss(m.meta.secs) : m.meta.size && m.kind !== "text" ? " · " + kb(m.meta.size) : "";
  const fuse = m.expires_at ? `<div class="fuse"><i style="width:${Math.max(0, secsLeft(m.expires_at) / 60 * 100)}%"></i></div>` : "";
  if (m.mine) return `<div class="b me ${m.expires_at ? "burn" : ""}" data-m="${m.id}" ${m.expires_at ? `data-exp="${m.expires_at}"` : ""}><div class="k"><span class="ic">${m.expires_at ? "⏳" : "🔒"}</span><span>${lb} ${m.kind === "photo" ? "protetta" : "protetto"}${extra}</span></div>
      <div class="st">${hhmm(m.at)} · ${m.expires_at ? `Aperto: si cancella tra <b class="cd">${Math.max(0, Math.ceil(secsLeft(m.expires_at)))}</b> s` : `Non ancora aperto <button class="lnk tiny" style="padding:0 4px" data-act="unsend" data-id="${m.id}">Ritira</button>`}</div>${fuse}</div>`;
  return `<div class="b you ${m.expires_at ? "burn" : "sealed"}" role="button" tabindex="0" data-act="read" data-id="${m.id}" data-m="${m.id}" ${m.expires_at ? `data-exp="${m.expires_at}"` : ""}><div class="k"><span class="ic">${m.expires_at ? "⏳" : ic}</span><span>${m.expires_at ? "Tocca per rivederlo" : lb + extra + " · tocca per aprire"}</span></div>
      <div class="st">${hhmm(m.at)} · ${m.expires_at ? `si cancella tra <b class="cd">${Math.max(0, Math.ceil(secsLeft(m.expires_at)))}</b> s` : "Si cancellerà un minuto dopo l'apertura"}</div>${fuse}</div>`;
}
/* ricevute: dei messaggi già cancellati restano solo tipo e orari */
const logHtml = () => (S.log || []).length ? `<div class="loghead">Ricevute · il contenuto non c'è più</div>` + S.log.map(g => `<div class="logrow ${g.mine ? "me" : ""}">${KIND[g.kind] ? KIND[g.kind][0] : "✉️"} ${g.mine ? "Hai mandato" : "Hai ricevuto"} ${(KIND[g.kind] ? KIND[g.kind][1] : "").toLowerCase()} · ${fmtDT(g.at)}${g.opened_at ? ` · aperto ${hhmm(g.opened_at)}` : " · mai aperto"} · cancellato</div>`).join("") : "";
const msgsHtml = () => S.thrLoad ? `<div class="empty"><span class="spin"></span></div>` : logHtml() + (S.msgs.length ? S.msgs.map(msgHtml).join("") : `<div class="hintbox">${(S.log || []).length ? "" : `<div class="logo big"><i></i></div>`}<p><b>Nessun messaggio in sospeso.</b></p><p>Quello che mandi resta chiuso finché ${esc(S.other.name)} non lo apre. Da quel momento ha un minuto, poi si cancella. Resta solo la ricevuta.</p></div>`);
function vThread() {
  const o = S.other;
  return `<header class="top"><button class="iconbtn" data-act="go" data-v="chats" aria-label="Indietro">${I.back}</button>${avatar(o, "sm")}<div class="grow"><b>${esc(o.name)}</b>${vb(o)}<div class="tiny muted" id="ostat">${o.is_help ? "Assistenza" : o.online ? "In linea" : "Non in linea"}</div></div>${o.is_help ? "" : `<button class="iconbtn" data-act="tmenu" aria-label="Altre azioni">⋯</button>`}</header>
    <div class="msgs" id="msgs">${msgsHtml()}</div>
    <div class="composer" id="composer">${composerHtml()}</div>`;
}
const composerHtml = () => S.other && S.other.can_write === false ? `<p class="small muted" style="margin:6px auto;text-align:center">Non siete collegati: per scrivervi serve l'invito dell'attività.</p>` : S.rec ? `<button class="cbtn" data-act="reccancel" aria-label="Annulla">${I.x}</button><div class="recbar"><i></i><span id="rect">0:00</span><div class="lv" id="reclv">${"<u></u>".repeat(18)}</div></div><button class="cbtn send" data-act="recsend" aria-label="Invia il vocale">${I.send}</button>`
  : `<button class="cbtn" data-act="attach" aria-label="Allega">${I.clip}</button><textarea class="in" id="tx" rows="1" maxlength="4000" placeholder="Scrivi un messaggio…"></textarea><button class="cbtn" data-act="rec" id="micb" aria-label="Registra un vocale">${I.mic}</button><button class="cbtn send" data-act="send" id="sendb" aria-label="Invia" hidden>${I.send}</button>
     <input type="file" id="fmedia" accept="image/*,video/*" hidden><input type="file" id="fcam" accept="image/*" capture="environment" hidden><input type="file" id="ffile" hidden>`;

const blockedHtml = () => S.blocked && S.blocked.length ? `<h3 style="margin:14px 0 6px">Persone bloccate</h3>${S.blocked.map(u => `<div class="drow">${avatar(u, "sm")}<div class="grow"><b>${esc(u.name)}</b></div><button class="btn btn-sm" data-act="unblock" data-id="${u.id}">Sblocca</button></div>`).join("")}` : "";
const fmtDay = t => new Date(t).toLocaleDateString(LOC, { day: "numeric", month: "long", year: "numeric" });
// abbonamento dell'attività: piano, scadenza e portale di Stripe per disdire o cambiare carta
const subCard = () => { const me = S.me; if (!me.subscribed && !me.paid_until) return ""; const exp = me.paid_until && new Date(me.paid_until) < new Date(), off = ["canceled", "unpaid", "incomplete_expired"].includes(me.sub_status);
  return `<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2>Abbonamento</h2>${exp ? `<span class="tag r">Scaduto</span>` : off ? `<span class="tag">Disdetto</span>` : me.sub_status === "past_due" ? `<span class="tag r">Pagamento non riuscito</span>` : `<span class="tag g">Attivo</span>`}</div>
    <p class="small" style="margin:8px 0 12px">${me.plan === "anno" ? "Annuale" : "Mensile"}${me.paid_until ? ` · ${exp ? "scaduto il" : off ? "attivo fino al" : "prossimo rinnovo il"} <b>${fmtDay(me.paid_until)}</b>` : ""}</p>
    ${me.portal ? `<a class="btn btn-block" style="text-decoration:none" href="${esc(me.portal)}?prefilled_email=${encodeURIComponent(me.email)}" target="_blank" rel="noopener">Gestisci abbonamento</a><p class="tiny muted" style="margin:8px 0 0">Si apre la pagina sicura di Stripe: entri con la tua email e puoi disdire, passare ad annuale o cambiare carta. La fattura di ogni rinnovo ti arriva per email.</p>` : ""}</div>`; };
const bizCard = () => `<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2>La tua attività</h2>${S.me.verified ? `<span class="tag g">✓ Verificata</span>` : `<span class="tag">In attesa di verifica</span>`}</div>
      <p class="tiny muted" style="margin:6px 0 10px">Il nome dell'attività è quello qui sopra. Titolare, cellulare e PEC li vede solo l'assistenza; con partita IVA e ragione sociale controllate i clienti vedono la spunta ✓.</p>
      ${bizFields()}
      <button class="btn btn-pri btn-block" data-act="bizsave">Salva i dati dell'attività</button>
      ${S.me.pec_mail || S.me.pec_ok ? pecBox() : (S.me.biz || {}).pec ? pecWait(false) : ""}
      <p class="tiny muted" style="margin:12px 0 0">Il tuo link di invito è nella scheda «Clienti».</p></div>`;
async function loadBlocked() { S.blocked = await rpc("mi_blocked_list"); const b = $("#blkbox"); if (b) b.innerHTML = blockedHtml(); }
function vProfile() {
  const me = S.me;
  return topBar("Profilo") + `<div class="scroll"><div class="card" style="text-align:center"><button type="button" class="pavbtn" data-act="pfoto" aria-label="Cambia la foto del profilo"><span id="pav">${avatar(me, "lg")}</span><span class="pavcam">📷</span></button>
      <div class="small" style="margin:-4px 0 12px"><button type="button" class="lnk small" data-act="pfoto">${me.avatar ? "Cambia foto" : "Aggiungi una foto"}</button>${me.avatar ? ` · <button type="button" class="lnk small" data-act="pfotox">Togli</button>` : ""}</div>
      <input type="file" id="favatar" accept="image/*" hidden>
      <label class="f" style="text-align:left"><span>Il tuo nome</span><input class="in" id="pn" maxlength="40" value="${esc(me.name)}"></label>
      <label class="f" style="text-align:left"><span>Colore</span><input type="range" class="hue" id="ph" min="0" max="360" value="${me.hue}"></label>
      <button class="btn btn-pri btn-block" data-act="psave">Salva</button><p class="tiny muted" style="margin:12px 0 0">${esc(me.email)}</p></div>
    <div class="card" style="margin-top:14px"><h2>Come funziona</h2><ol class="how small muted"><li>Il messaggio resta <b>chiuso</b> finché chi lo riceve non lo apre.</li><li>Dall'apertura ha <b>60 secondi</b>, poi si cancella per sempre dai nostri server. Resta solo la ricevuta.</li><li>Si legge solo <b>tenendo premuto</b>: appena esci dall'app lo schermo si oscura.</li><li>Finché non è stato aperto puoi <b>ritirarlo</b>.</li></ol>
      <p class="tiny muted" style="margin:0">Nessuna app web può impedire del tutto una foto fatta con un altro telefono: il nome di chi guarda compare in filigrana proprio per scoraggiarla.</p></div>
    <div class="card" style="margin-top:14px"><h2>Password</h2><label class="f" style="margin-top:8px"><span>Nuova password (almeno 8 caratteri)</span>${pwIn("cp", "new-password")}</label><button class="btn" data-act="chpass">Cambia password</button></div>
    ${isBiz() ? subCard() + bizCard() : ""}
    <div class="card" style="margin-top:14px"><h2>Privacy</h2><p class="small muted" style="margin:8px 0 0">${isBiz() ? "Ti scrivono solo i clienti che hai invitato." : "Ti scrivono solo le attività che ti hanno invitato."} Per bloccare o segnalare qualcuno apri la conversazione e tocca ⋯ in alto.</p>
      <div id="blkbox">${blockedHtml()}</div></div>
    <div class="card" style="margin-top:14px"><h2>Su questo dispositivo</h2><div id="devbox" style="margin-top:6px">${devRows()}</div></div>
    ${me.is_admin ? `<div class="card" style="margin-top:14px"><h2>Sicurezza</h2>${S.hasMfa ? `<p style="margin-top:8px" class="okc">✓ Google Authenticator attivo</p>` : `<p class="muted small" style="margin-top:8px">Proteggi l'area Tecnico con il codice di Google Authenticator.</p><div id="mfabox"><button class="btn" data-act="mfastart">Attiva Google Authenticator</button></div>`}</div>` : ""}
    <div class="card" style="margin-top:14px"><div class="row"><button class="btn grow" data-act="go" data-v="bot">Guida</button><button class="btn grow" data-act="logout">Esci</button></div>
      <p class="small" style="text-align:center;margin:12px 0 0"><button class="lnk small" data-act="privacy">Privacy</button> · <button class="lnk small" data-act="cookie">Cookie</button> · <button class="lnk small" data-act="terms">Condizioni</button> · ${langBtn("lnk small")}</p>
      ${me.is_admin ? "" : `<button class="btn btn-bad btn-block btn-sm" style="margin-top:12px" data-act="delme">Elimina il mio account</button>`}</div></div>` + nav();
}
function funnelHtml() {   // a che punto è ogni iscrizione: registrato → email confermata → entrato → pagato → fattura
  const a = S.admin, f = (a && a.funnel) || []; if (!f.length) return `<div class="card" style="margin-bottom:14px"><h2>Iscrizioni in tempo reale</h2><p class="muted small" style="margin:8px 0 0">Ancora nessuna iscrizione negli ultimi 30 giorni.</p></div>`;
  const step = (on, l, bad) => `<span class="st ${on ? "on" : bad ? "bad" : ""}">${on ? "✓" : bad ? "!" : "·"} ${l}</span>`;
  return `<div class="card" style="margin-bottom:14px"><div class="row" style="justify-content:space-between"><h2>Iscrizioni in tempo reale</h2><span class="tiny muted"><i class="live"></i> aggiornato ${hhmm(a.now)}</span></div>
    ${f.slice(0, 30).map(x => `<div class="frow"><div class="row" style="justify-content:space-between;gap:6px"><b>${esc(x.name || "—")}</b><span class="tiny muted">${fmtDT(x.created_at)} · ${x.region === "world" ? "$" : "€"}</span></div><div class="tiny muted" style="word-break:break-all">${esc(x.email)}</div>
      <div class="fsteps">${step(true, "Registrato")}${step(x.confirmed, "Email confermata")}${step(x.entered, "Entrato")}${x.free && !x.paid_at ? step(true, "Gratuito") : step(!!x.paid_at, "Pagato")}${x.free && !x.paid_at ? "" : step(x.invoiced, "Fattura", !!x.paid_at && !x.invoiced)}</div></div>`).join("")}</div>`;
}
function adminHtml() {
  const a = S.admin; if (!a) return `<div class="empty"><span class="spin"></span></div>`;
  const s = a.stats, q = S.aq.toLowerCase(), us = a.users.filter(u => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  const money = [s.incasso_eur ? fmtPrice(s.incasso_eur, "eur") : "", s.incasso_usd ? fmtPrice(s.incasso_usd, "usd") : ""].filter(Boolean).join(" + ") || "0 €";
  const pay = u => u.staff ? "" : u.paid_until ? `<span class="tag ${new Date(u.paid_until) > new Date() ? "g" : "r"}">${u.plan === "anno" ? "annuale" : "mensile"} fino al ${new Date(u.paid_until).toLocaleDateString(LOC)}${["canceled", "unpaid"].includes(u.sub_status) ? " · disdetto" : u.sub_status === "past_due" ? " · rinnovo non pagato" : ""}</span>${u.invoiced ? "" : `<span class="tag r">fattura da fare</span>`}` : u.paid_at ? `<span class="tag g">pagato ${fmtPrice(u.paid_amount || 0, u.paid_currency)}</span>${u.invoiced ? `<span class="tag g">fattura ${esc(u.invoice_number || "")}</span>` : `<span class="tag r">fattura da fare</span>`}` : u.free ? `<span class="tag">gratuito</span>` : `<span class="tag r">non ha pagato</span>`;
  const reps = (a.reports || []).length ? `<div class="card" style="margin-bottom:14px;border-color:rgba(255,77,77,.45)"><h2>⚠️ Segnalazioni da vedere</h2>${a.reports.map(r => `<div class="frow"><b>${esc(r.who || "—")}</b> <span class="tiny muted">segnalato da ${esc(r.from || "—")} · ${fmtDT(r.at)}</span><div class="small" style="margin:4px 0">${esc(r.reason || "")}</div><div class="tiny muted" style="word-break:break-all">${esc(r.who_email || "")}</div><div class="acts" style="margin-top:6px">${r.who_id ? `<button class="btn btn-sm" data-act="open" data-id="${r.who_id}">Scrivi</button><button class="btn btn-sm" data-act="ablock" data-id="${r.who_id}">Sospendi</button>` : ""}<button class="btn btn-sm" data-act="arepdone" data-id="${r.id}">Archivia</button></div></div>`).join("")}</div>` : "";
  const pw = a.users.filter(u => u.kind === "attivita" && !u.is_help && u.biz && u.biz.pec && !u.pec_ok);
  const pecs = pw.length ? `<div class="card" style="margin-bottom:14px;border-color:rgba(255,160,40,.5)"><h2>📮 PEC da confermare (${pw.length})</h2><p class="tiny muted" style="margin:4px 0 8px">Controlla che la PEC sia dell'attività (per esempio sul registro INI-PEC o con una telefonata al titolare), poi conferma: l'attività riceve un avviso e può pagare.</p>${pw.map(u => `<div class="frow"><div class="grow"><b>${esc(u.name)}</b> <span class="tiny muted">${esc(u.email)}</span><div class="tiny">${esc([u.biz.titolare, u.biz.cell, u.biz.piva ? "P.IVA " + u.biz.piva : "", "PEC " + u.biz.pec].filter(Boolean).join(" · "))}</div></div><button class="btn btn-sm btn-pri" data-act="apec" data-id="${u.id}">Conferma PEC</button></div>`).join("")}</div>` : "";
  return `${pecs}${reps}<div id="afun">${funnelHtml()}</div><div class="stats" id="astats">${[["attivita", "Attività"], ["verificate", "Verificate"], ["clienti", "Clienti"], ["online", "In linea"], ["nuovi_7g", "Nuovi in 7 giorni"], ["abbonati", "Abbonati attivi"], ["gratuiti", "Gratuiti"], ["da_pagare", "Devono pagare"], ["in_attesa", "Messaggi chiusi"], ["in_fiamme", "Aperti, in cancellazione"], ["segnalazioni", "Segnalazioni"], ["bloccati", "Sospesi"]].map(([k, l], i) => `<div style="animation-delay:${i * 50}ms"><b class="gt">${s[k]}</b><span>${l}</span></div>`).join("")}</div>
    <p class="tiny muted">Incassato: <b>${money}</b>. I messaggi non sono leggibili nemmeno da qui: vedi solo quanti ce ne sono.</p>
    <details class="faq" ${a.config.pay_link && a.config.pay_link_y ? "" : "open"}><summary>Pagamenti ${a.config.pay_link && a.config.pay_link_y ? "· attivi" : "· da collegare"}</summary><div style="padding:0 16px 16px">
      <p class="tiny muted" style="margin:0 0 10px">Abbonamento: ${fmtPrice(a.config.net_eur, "eur")} + IVA al mese (${fmtPrice(a.config.gross_eur, "eur")}) o ${fmtPrice(a.config.net_eur_y, "eur")} + IVA all'anno (${fmtPrice(a.config.gross_eur_y, "eur")}); fuori Europa ${fmtPrice(a.config.usd, "usd")} o ${fmtPrice(a.config.usd_y, "usd")}. Ultimi 30 giorni: <b>${fmtPrice(s.incasso_30g || 0, "eur")}</b>.</p>
      <label class="f"><span>Link Stripe · mensile in euro</span><input class="in" id="apl" value="${esc(a.config.pay_link)}" placeholder="https://buy.stripe.com/…" autocomplete="off" spellcheck="false"></label>
      <label class="f"><span>Link Stripe · annuale in euro</span><input class="in" id="aply" value="${esc(a.config.pay_link_y)}" placeholder="https://buy.stripe.com/…" autocomplete="off" spellcheck="false"></label>
      <label class="f"><span>Link Stripe · mensile in dollari</span><input class="in" id="aplu" value="${esc(a.config.pay_link_usd)}" placeholder="https://buy.stripe.com/…" autocomplete="off" spellcheck="false"></label>
      <label class="f"><span>Link Stripe · annuale in dollari</span><input class="in" id="apluy" value="${esc(a.config.pay_link_usd_y)}" placeholder="https://buy.stripe.com/…" autocomplete="off" spellcheck="false"></label>
      <label class="f"><span>Portale clienti di Stripe (disdetta e carta)</span><input class="in" id="aport" value="${esc(a.config.portal)}" placeholder="https://billing.stripe.com/p/login/…" autocomplete="off" spellcheck="false"></label>
      <button class="btn btn-pri btn-sm" data-act="acfg">Salva i link</button> <button class="btn btn-sm" data-act="astato">Controlla i collegamenti</button>
      <p class="tiny muted" style="margin:10px 0 0">I quattro link devono portare dopo il pagamento a <b style="-webkit-user-select:text;user-select:text">${location.origin}/?pagato={CHECKOUT_SESSION_ID}</b>. L'attività entra quando Stripe conferma il pagamento; i rinnovi si controllano da soli ogni 6 ore e fanno la loro fattura.</p></div></details>
    <details class="faq"><summary>Nuovo account gratuito</summary><div style="padding:0 16px 16px">
      <label class="f"><span>Nome</span><input class="in" id="an" maxlength="40" autocomplete="off"></label><label class="f"><span>Email</span><input class="in" id="ae" type="email" autocomplete="off" autocapitalize="off"></label>
      <label class="f"><span>Password provvisoria (facoltativa)</span><input class="in" id="ap" autocomplete="off" placeholder="Vuota = gli arriva l'invito per email"></label>
      <button class="btn btn-pri btn-sm" data-act="anew">Crea account gratuito</button></div></details>
    ${us.map(u => `<div class="urow ${u.blocked ? "blk" : ""}"><div class="row">${avatar(u, "sm")}<div class="grow"><b>${esc(u.name)}</b>${u.staff ? `<span class="tag">staff</span>` : u.is_help ? "" : u.kind === "cliente" ? `<span class="tag">cliente</span>` : `<span class="tag">attività · ${u.clients || 0} clienti</span>${u.verified ? `<span class="tag g">✓ verificata</span>` : `<span class="tag r">da verificare</span>`}${u.pec_ok ? `<span class="tag g">PEC ✓</span>` : `<span class="tag r">PEC da confermare</span>`}`}${u.kind === "cliente" ? "" : pay(u)}${u.blocked ? `<span class="tag r">sospeso</span>` : ""}${u.confirmed === false ? `<span class="tag r">email non confermata</span>` : ""}
        <div class="small muted" style="word-break:break-all;-webkit-user-select:text;user-select:text">${esc(u.email)}</div>${u.kind === "attivita" && u.biz ? `<div class="tiny muted">${esc([u.biz.titolare, u.biz.cell, u.biz.piva ? "P.IVA " + u.biz.piva : "", u.biz.pec ? "PEC " + u.biz.pec : "", u.biz.sdi ? "SDI " + u.biz.sdi : "", u.biz.categoria, u.biz.citta].filter(Boolean).join(" · "))}</div>` : ""}<div class="tiny muted">Iscritto il ${fmtD(u.created_at)} · visto ${u.online ? "adesso" : fmtD(u.last_seen)} · ${u.chats} chat · ${u.pending} in sospeso</div></div></div>
      <div class="acts">${u.id === S.me.id ? "" : `<button class="btn btn-sm" data-act="open" data-id="${u.id}">Scrivi</button>`}<button class="btn btn-sm" data-act="aren" data-id="${u.id}">Rinomina</button>${u.kind === "attivita" && !u.staff && !u.is_help ? `<button class="btn btn-sm" data-act="aver" data-id="${u.id}">${u.verified ? "Togli verifica" : "✓ Verifica"}</button>${u.biz && u.biz.pec ? `<button class="btn btn-sm" data-act="apec" data-id="${u.id}">${u.pec_ok ? "Togli conferma PEC" : "Conferma PEC a mano"}</button>` : ""}` : ""}
        ${u.staff ? "" : `${u.free && !u.paid_at ? `<button class="btn btn-sm" data-act="ainv" data-id="${u.id}">Manda invito</button>` : ""}<button class="btn btn-sm" data-act="apass" data-id="${u.id}">Mail nuova password</button>${u.paid_at && !u.invoiced ? `<button class="btn btn-sm" data-act="afat" data-id="${u.id}">Fai la fattura</button>` : ""}${u.paid_at ? "" : `<button class="btn btn-sm" data-act="afree" data-id="${u.id}">${u.free ? "Togli gratuito" : "Rendi gratuito"}</button>`}<button class="btn btn-sm" data-act="ablock" data-id="${u.id}">${u.blocked ? "Riattiva" : "Sospendi"}</button><button class="btn btn-sm btn-bad" data-act="adel" data-id="${u.id}">Elimina</button>`}</div></div>`).join("") || `<div class="empty">Nessun iscritto trovato.</div>`}`;
}
const vAdmin = () => topBar("Tecnico") + `<div class="scroll"><div class="search">${I.srch}<input class="in" id="aq" placeholder="Cerca per nome o email" value="${esc(S.aq)}" autocomplete="off"></div><div id="alist">${adminHtml()}</div></div>` + nav();

/* ===== disegno e aggiornamenti ===== */
function render() {
  const app = $("#app"); swState();
  if (!S.me || S.me.blocked || S.mfa || S.recovery) { app.innerHTML = S.land && !S.me && !S.mfa && !S.recovery && !S.sent ? vLanding() : vAuth(); return; }
  if (!S.me.access) { app.innerHTML = isBiz() && !S.me.biz_ready ? vBizSetup() : vPay(); return; }
  if (S.locked) { app.innerHTML = vLock(); return; }
  app.innerHTML = ({ chats: vChats, people: vPeople, thread: vThread, profile: vProfile, admin: vAdmin, bot: vBot }[S.view] || vChats)();
  S.navH = S.me && S.me.access ? nav() : ""; for (const [id, f] of [["#list", chatsHtml], ["#plist", peopleHtml], ["#alist", adminHtml]]) { const e = $(id); if (e) e._h = f(); }   // quello che è già a schermo: gli aggiornamenti toccano la pagina solo se cambia qualcosa
  if (S.view === "bot") { const m = $("#msgs"); m.scrollTop = m.scrollHeight; }
  if (S.view === "thread") { const m = $("#msgs"); m.scrollTop = m.scrollHeight; }
}
async function go(v, arg) {
  if (S.rec) stopRec(false); closeVault(); S.view = v;
  if (v === "thread") { S.other = arg; S.msgs = []; S.log = []; S.thrLoad = true; render(); await loadThread(true); return; }
  render();
  if (v === "chats") loadChats(); if (v === "people") loadPeople(); if (v === "admin") loadAdmin();
  if (v === "profile") loadBlocked().catch(() => {});
  if (v === "profile" && S.me.is_admin) { const { data: f } = await sb.auth.mfa.listFactors(); const has = ((f && f.totp) || []).some(x => x.status === "verified"); if (has !== S.hasMfa) { S.hasMfa = has; if (S.view === "profile") render(); } }
}
async function loadChats() {
  const j = await rpc("mi_chats_list"); S.off = new Date(j.now).getTime() - Date.now(); S.chats = j.chats;
  const u = S.chats.reduce((s, c) => s + c.unread, 0); if (S.unread >= 0 && u > S.unread) { sfx.in(); if (navigator.vibrate) navigator.vibrate(40); } S.unread = u;
  document.title = (u ? `(${u}) ` : "") + "SunMex"; try { if (navigator.setAppBadge) u ? navigator.setAppBadge(u) : navigator.clearAppBadge(); } catch (e) { /* non disponibile */ }
  if (S.view === "chats") { put($("#list"), chatsHtml()); const n = $(".nav"), nh = nav(); if (n && S.navH !== nh) { S.navH = nh; n.outerHTML = nh; } }
}
async function loadPeople() { S.people = await rpc("mi_directory", { p_q: S.q }); put($("#plist"), peopleHtml()); }
async function loadAdmin(light) { S.admin = await rpc("mi_admin_users"); const el = $("#alist"); if (!el) return;
  if (light && $("#afun")) { put($("#afun"), funnelHtml()); const tmp = document.createElement("div"); tmp.innerHTML = adminHtml(); const ns = $("#astats", tmp), os = $("#astats"); if (ns && os) { if (os._h === undefined) os._h = os.innerHTML; put(os, ns.innerHTML); } return; }   // aggiornamento leggero: non tocca i campi che stai compilando
  put(el, adminHtml()); }
async function loadThread(first) {
  const oid = S.other.id; let j; try { j = await rpc("mi_thread", { p_other: oid }); } finally { if (first) S.thrLoad = false; } if (S.view !== "thread" || S.other.id !== oid) return;
  S.off = new Date(j.now).getTime() - Date.now(); const prev = S.msgs, el = $("#msgs"); const cw = (S.other && S.other.can_write === false) !== (j.other.can_write === false); S.other = j.other; S.msgs = j.messages; S.log = j.log || []; if (cw && $("#composer")) $("#composer").innerHTML = composerHtml();   // il campo di scrittura si ridisegna solo se cambia il permesso, mai mentre scrivi
  const st = $("#ostat"); if (st) st.textContent = j.other.is_help ? "Assistenza" : j.other.online ? "In linea" : "Non in linea";
  const ids = new Set(S.msgs.map(m => m.id)), gone = prev.filter(m => !ids.has(m.id)), old = new Set(prev.map(m => m.id)), fresh = S.msgs.filter(m => !old.has(m.id));
  for (const m of gone) { const b = $(`[data-m="${m.id}"]`, el); if (b && !b.classList.contains("boom")) explodeBubble(b); }
  if (!first && fresh.some(m => !m.mine)) { sfx.in(); if (navigator.vibrate) navigator.vibrate(40); }
  const sig = JSON.stringify([S.msgs.map(m => [m.id, m.opened_at]), S.log.length]);
  if (el._sig === sig && !first) return; el._sig = sig;
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  setTimeout(() => { if (S.view !== "thread" || !$("#msgs")) return; const e2 = $("#msgs"); e2.innerHTML = msgsHtml().replace(/class="b /g, (s, i, all) => s); if (!first) $$(".b", e2).forEach(b => { if (old.has(b.dataset.m)) b.style.animation = "none"; });
    if (near || first || fresh.some(m => m.mine)) e2.scrollTop = e2.scrollHeight; }, gone.length ? 520 : 0);
}
function explodeBubble(b) { const r = b.getBoundingClientRect(); b.classList.add("boom"); boom(r.left + r.width / 2, r.top + r.height / 2, false); }
let ticking = false;
async function tick() { if (!S.me || S.me.blocked || !S.me.access || S.locked || document.hidden || ticking) return; ticking = true; try { if (S.view === "thread") await loadThread(); else if (S.view === "chats") await loadChats(); else if (S.view === "people") await loadPeople(); else if (S.view === "admin") await loadAdmin(true); } catch (e) { if (/non attivo/i.test(errMsg(e))) { await loadMe().catch(() => {}); render(); } } ticking = false; }
setInterval(tick, 3500);
setInterval(() => {   // micce: conto alla rovescia di ogni messaggio aperto
  for (const b of $$(".b[data-exp]")) { const s = secsLeft(b.dataset.exp), cd = $(".cd", b), f = $(".fuse i", b); if (cd) cd.textContent = Math.max(0, Math.ceil(s)); if (f) f.style.width = Math.max(0, s / 60 * 100) + "%";
    if (s <= 0 && !b.classList.contains("boom")) { explodeBubble(b); S.msgs = S.msgs.filter(m => m.id !== b.dataset.m); setTimeout(() => { b.remove(); if (S.view === "thread" && !S.msgs.length) { const e = $("#msgs"); if (e) { e.innerHTML = msgsHtml(); e._sig = "[]"; } } api("pulisci").catch(() => {}); }, 540); } }
  if (V.open) vaultTick();
}, 250);

/* ===== stanza blindata: il messaggio aperto ===== */
const V = { open: false, id: null, exp: null, urls: [], media: null };
function watermark() { const t = `${S.me.name} · ${S.me.email} · ${new Date(now()).toLocaleString(LOC)}`; return Array.from({ length: 60 }, () => `<span>${esc(t)}</span>`).join(""); }
async function readMsg(id) {
  if (S.busy) return; S.busy = true;
  try {
    const d = await rpc("mi_open", { p_msg: id }); S.off = new Date(d.now).getTime() - Date.now();
    let blob = null; if (d.path) { const r = await sb.storage.from("miccia").download(d.path); if (r.error) throw new Error("Non riesco a scaricare l'allegato: forse è già stato cancellato"); blob = r.data; }
    await showVault(d, blob); loadThread().catch(() => {});
  } catch (e) { fail(e); loadThread().catch(() => {}); }
  S.busy = false;
}
async function showVault(d, blob) {
  closeVault(); const v = $("#vault"); V.open = true; V.id = d.id; V.exp = d.expires_at; V.media = null; let inner = "", cls = "";
  if (d.kind === "text") inner = esc(d.body);
  else if (d.kind === "photo") inner = `<canvas id="vc"></canvas>`;
  else if (d.kind === "video") { const u = URL.createObjectURL(blob); V.urls.push(u); inner = `<video id="vv" src="${u}" playsinline webkit-playsinline loop disablepictureinpicture disableremoteplayback controlslist="nodownload noplaybackrate"></video>`; }
  else if (d.kind === "audio") { cls = "vaudio"; inner = `<div class="aud"><button class="pp" id="vpp" type="button" aria-label="Ascolta">▶</button><b id="vat">${mmss(d.meta.secs || 0)}</b><span class="small muted">Vocale · si ascolta finché il tempo non scade</span></div>`; }
  else { cls = "vaudio"; inner = `<div class="aud"><div style="font-size:3.4rem">📎</div><b style="word-break:break-all">${esc(d.meta.name || "File")}</b><span class="small muted">${kb(d.meta.size || blob.size)}</span><button class="btn btn-pri" id="vdl" type="button">Scarica</button><span class="tiny muted">Un documento scaricato resta sul tuo dispositivo: qui si cancella solo la copia sui nostri server.</span></div>`; }
  v.innerHTML = `<div class="vtop"><button class="iconbtn" data-act="vclose" aria-label="Chiudi">${I.x}</button><div class="vfuse"><i id="vf"></i></div><b class="vt" id="vt">60</b></div>
    <div class="vstage ${cls}" id="vs"><div class="vcontent" id="vcn"${d.kind === "text" ? " data-ni" : ""}>${inner}</div><div class="vslice"></div><div class="vmark" data-ni>${watermark()}</div><div class="vlock">🔒</div><div class="vhint">Tieni premuto per ${d.kind === "video" ? "guardare" : "leggere"}</div></div>
    <div class="vbot"><button class="btn btn-block" data-act="vburn">🗑️ Cancella adesso</button></div>`;
  v.hidden = false; vaultTick();
  const st = $("#vs");
  if (d.kind === "photo") { const img = await (window.createImageBitmap ? createImageBitmap(blob) : new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob); })); const c = $("#vc"); if (c) { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); } }
  if (d.kind === "audio") { const u = URL.createObjectURL(blob); V.urls.push(u); const a = new Audio(u); V.media = a; const pp = $("#vpp"); pp.onclick = () => a.paused ? a.play().catch(() => {}) : a.pause(); a.onplay = () => { pp.textContent = "❚❚"; pp.classList.add("on"); }; a.onpause = a.onended = () => { pp.textContent = "▶"; pp.classList.remove("on"); }; a.ontimeupdate = () => { const t = $("#vat"); if (t) t.textContent = mmss(a.currentTime) + " / " + mmss(isFinite(a.duration) ? a.duration : d.meta.secs || 0); }; }
  if (d.kind === "file") $("#vdl").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = (d.meta.name || "file").replace(/[\\/:*?"<>|]+/g, "_"); document.body.appendChild(a); a.click(); a.remove(); };
  if (d.kind === "video") V.media = $("#vv");
  if (!cls) {   // si vede solo tenendo premuto
    const hold = on => { if (!V.open) return; st.classList.toggle("hold", on); if (d.kind === "video" && V.media) on ? V.media.play().catch(() => {}) : V.media.pause(); };
    V.hold = hold;
    st.onpointerdown = e => { if (e.pointerType === "touch" && !e.isPrimary) return hold(false); try { st.setPointerCapture(e.pointerId); } catch (x) { /* non serve */ } hold(true); };
    st.onpointerup = st.onpointercancel = st.onlostpointercapture = () => hold(false);
    st.ontouchstart = e => { if (e.touches.length > 1) hold(false); };
  } else V.hold = null;
}
function vaultTick() { if (!V.open) return; const s = secsLeft(V.exp), t = $("#vt"), f = $("#vf"); if (t) { t.textContent = Math.max(0, Math.ceil(s)); t.classList.toggle("last", s <= 10); } if (f) f.style.width = Math.max(0, s / 60 * 100) + "%"; if (s <= 0) explodeVault(); }
function closeVault() { if (!V.open) return; V.open = false; if (V.media) { try { V.media.pause(); } catch (e) { /* già fermo */ } } V.urls.forEach(u => URL.revokeObjectURL(u)); V.urls = []; V.media = null; const v = $("#vault"); v.hidden = true; v.innerHTML = ""; }
function explodeVault(msg) { if (!V.open) return; const id = V.id; closeVault(); boom(innerWidth / 2, innerHeight / 2, true); S.msgs = S.msgs.filter(m => m.id !== id); const b = $(`[data-m="${id}"]`); if (b) b.remove(); if (msg) toast(msg, 1); setTimeout(() => { loadThread().catch(() => {}); api("pulisci").catch(() => {}); }, 300); }
async function burnNow(msg) { if (!V.open) return; const id = V.id; explodeVault(msg); try { await rpc("mi_burn", { p_msg: id }); } catch (e) { /* esploderà comunque allo scadere */ } }
/* difese contro le catture */
const veil = on => { document.body.classList.toggle("veil", on); if (on && V.hold) V.hold(false); };
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => { if (document.hidden) { hiddenAt = Date.now(); if (S.me && S.me.access) sb.rpc("mi_away").then(() => {}, () => {}); veil(true); closeVault(); } else { veil(false); if (S.me && S.me.access && Dev.hasLock() && !S.locked && hiddenAt && Date.now() - hiddenAt > 30000) { S.locked = true; closeSheet(); render(); unlock(true); } else tick(); } });
addEventListener("blur", () => veil(true)); addEventListener("focus", () => veil(false)); addEventListener("pagehide", () => closeVault()); addEventListener("beforeprint", () => closeVault());
const capKey = e => e.key === "PrintScreen" || e.code === "PrintScreen" || ((e.metaKey || e.ctrlKey) && e.shiftKey && /^[sS345]$/.test(e.key)) || ((e.metaKey || e.ctrlKey) && /^[pP]$/.test(e.key));
addEventListener("keydown", e => { if (V.open && capKey(e)) { e.preventDefault(); burnNow("Tentativo di cattura: messaggio cancellato"); } });
addEventListener("keyup", e => { if (V.open && capKey(e)) burnNow("Tentativo di cattura: messaggio cancellato"); try { if (e.key === "PrintScreen" && navigator.clipboard) navigator.clipboard.writeText("").catch(() => {}); } catch (x) { /* non permesso */ } });
for (const ev of ["contextmenu", "dragstart", "copy", "cut"]) document.addEventListener(ev, e => { if (V.open || !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });

/* ===== invio ===== */
async function sendText() {
  const tx = $("#tx"), body = tx.value.trim(); if (!body || S.busy) return; S.busy = true; const b = $("#sendb"); b.classList.add("fly"); setTimeout(() => b.classList.remove("fly"), 460);
  try { await rpc("mi_send", { p_to: S.other.id, p_kind: "text", p_body: body }); tx.value = ""; fitTx(); sfx.out(); await loadThread(); } catch (e) { fail(e); }
  S.busy = false; if ($("#tx")) $("#tx").focus();
}
async function sendMedia(kind, blob, meta) {
  if (blob.size > 25 * 1048576) return toast("Il file supera 25 MB", 1);
  toast("Invio in corso…"); S.busy = true;
  try {
    const mx = /\.([A-Za-z0-9]{1,8})$/.exec(meta.name || ""), ext = (mx ? mx[1] : (blob.type.split("/")[1] || "bin").split(";")[0]).toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const path = `m/${S.me.id}/${uuid()}.${ext}`, up = await sb.storage.from("miccia").upload(path, blob, { contentType: blob.type || "application/octet-stream" }); if (up.error) throw up.error;
    await rpc("mi_send", { p_to: S.other.id, p_kind: kind, p_path: path, p_meta: { size: blob.size, mime: blob.type, ...meta } }); sfx.out(); toast("Inviato"); await loadThread();
  } catch (e) { fail(e); }
  S.busy = false;
}
async function shrink(file) {   // le foto si rimpiccioliscono prima dell'invio
  try { const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, "image/jpeg", 0.85)) || file; } catch (e) { return file; }
}
async function picked(input, forceFile) {
  const f = input.files && input.files[0]; input.value = ""; if (!f) return; closeSheet();
  if (!forceFile && f.type.startsWith("image/")) return sendMedia("photo", await shrink(f), { name: "foto.jpg" });
  if (!forceFile && f.type.startsWith("video/")) return sendMedia("video", f, { name: f.name });
  if (!forceFile && f.type.startsWith("audio/")) return sendMedia("audio", f, { name: f.name });
  return sendMedia("file", f, { name: f.name });
}
function fitTx() { const tx = $("#tx"); if (!tx) return; tx.style.height = "auto"; tx.style.height = Math.min(130, tx.scrollHeight) + "px"; const has = !!tx.value.trim(); $("#sendb").hidden = !has; $("#micb").hidden = has; }
/* vocali */
async function startRec() {
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast("Questo browser non registra i vocali", 1);
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast("Consenti l'uso del microfono per mandare un vocale", 1); }
  const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find(t => MediaRecorder.isTypeSupported(t)) || "", mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [];
  mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  actx = actx || new AC(); const an = actx.createAnalyser(); an.fftSize = 64; actx.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.frequencyBinCount);
  S.rec = { mr, stream, chunks, t0: Date.now(), type: mr.mimeType || type, timer: setInterval(() => { const s = (Date.now() - S.rec.t0) / 1000, t = $("#rect"); if (t) t.textContent = mmss(s); an.getByteFrequencyData(buf); $$("#reclv u").forEach((u, i) => u.style.height = Math.max(3, buf[i + 1] / 255 * 26) + "px"); if (s >= 120) stopRec(true); }, 90) };
  mr.start(200); $("#composer").innerHTML = composerHtml();
}
function stopRec(send) {
  const r = S.rec; if (!r) return; S.rec = null; clearInterval(r.timer); const secs = (Date.now() - r.t0) / 1000;
  r.mr.onstop = () => { r.stream.getTracks().forEach(t => t.stop()); if (send && secs >= 0.7) sendMedia("audio", new Blob(r.chunks, { type: (r.type || "audio/webm").split(";")[0] }), { secs: Math.round(secs), name: "vocale" }); else if (send) toast("Vocale troppo corto", 1); };
  try { r.mr.stop(); } catch (e) { r.stream.getTracks().forEach(t => t.stop()); }
  const c = $("#composer"); if (c) c.innerHTML = composerHtml();
}

/* ===== testi legali ===== */
const OKBTN = `<button class="btn btn-pri btn-block" style="margin-top:14px" data-act="sheetx">Ho capito</button>`;
const PRIVACY = `<div class="legal"><h2>Informativa sulla privacy (GDPR)</h2><p class="tiny muted">Regolamento (UE) 2016/679 · aggiornata al 28 novembre 2026</p>
  <h3>Titolare del trattamento</h3><p>Myvikon S.r.l., P.IVA 02530810999, Via XX Settembre 3/5, 16121 Genova. Email: info@sunmex.site · PEC: myvikon@pec.it.</p>
  <h3>Quali dati trattiamo</h3><p>Email, nome scelto, foto o logo del profilo se lo carichi, tipo di account (attività o cliente), i collegamenti tra attività e clienti, per le attività nome e cognome del titolare, cellulare, partita IVA, PEC (con la data in cui è stata confermata), codice SDI se lo indichi, settore e città, le persone che hai bloccato, le segnalazioni che fai, password (conservata cifrata), data di iscrizione e ultimo accesso, accettazione di questa informativa. Per chi paga: i dati di fatturazione che inserisci (nome, indirizzo, eventuale codice fiscale o partita IVA), data, importo, valuta e codice del pagamento (mai i dati della carta, che restano a Stripe). I messaggi e gli allegati restano sui server solo fino alla cancellazione: un minuto dopo l'apertura, oppure 7 giorni se nessuno li apre. Poi non sono recuperabili. Di ogni messaggio resta una ricevuta senza contenuto (chi l'ha mandato, il tipo, quando è stato mandato, aperto e cancellato), visibile solo ai due interessati.</p>
  <h3>Perché e su quale base</h3><p>Per fornirti il servizio di messaggistica e gestire il pagamento (esecuzione del contratto, art. 6.1.b), per la sicurezza del servizio (legittimo interesse, art. 6.1.f) e per gli obblighi fiscali legati al pagamento (obbligo di legge, art. 6.1.c). Nessuna pubblicità, nessuna profilazione, nessuna cessione a terzi.</p>
  <h3>Chi può vederli</h3><p>Ti vedono solo le attività o i clienti a cui sei collegato, e solo nome, foto e (per le attività) settore e città: mai la tua email. Chi apre il link di invito di un'attività ne vede nome, settore, città e logo. L'assistenza vede nome, email, date e stato del pagamento, non il contenuto dei messaggi. Fornitori che trattano i dati per nostro conto: Supabase (database e archivio), GitHub Pages (pubblicazione del sito), Stripe Payments Europe Ltd. (pagamenti), Fatture in Cloud di TeamSystem S.p.A. (emissione e invio della fattura). Alcuni di questi fornitori possono trattare dati anche fuori dall'Unione Europea con le garanzie previste dal GDPR (clausole contrattuali standard).</p>
  <h3>Per quanto tempo</h3><p>I dati dell'account e i collegamenti finché non li elimini; le ricevute per 12 mesi; le segnalazioni per il tempo necessario a gestirle; i dati del pagamento per il tempo richiesto dalla legge fiscale (10 anni); i messaggi come indicato sopra.</p>
  <h3>I tuoi diritti</h3><p>Puoi accedere ai tuoi dati, correggerli, cancellarli, limitarne o opporti al trattamento e chiederne la portabilità. Nome e cancellazione dell'account si gestiscono dal Profilo; per il resto scrivi a info@sunmex.site. Puoi presentare reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).</p>
  <h3>Età</h3><p>Il servizio è riservato a chi ha compiuto 18 anni.</p>${OKBTN}</div>`;
const COOKIE = `<div class="legal"><h2>Cookie policy</h2>
  <h3>Cosa usa SunMex</h3><p>SunMex non usa cookie di profilazione, pubblicitari o di statistica, e non carica servizi di terze parti nel tuo browser. Per questo non compare nessun banner di consenso.</p>
  <h3>Strumenti tecnici</h3><p>Per tenerti collegato l'app salva nel tuo dispositivo (memoria locale del browser) il codice della sessione di accesso. È uno strumento tecnico indispensabile, esente da consenso; sparisce quando esci dall'account o cancelli i dati del sito. Per aprirsi più in fretta l'app conserva anche una copia delle proprie pagine, mai dei messaggi.</p>
  <h3>Pagamento</h3><p>Quando paghi vieni portato sulla pagina di Stripe (stripe.com), che usa i propri cookie tecnici e antifrode secondo la sua informativa.</p>
  <h3>Come cancellarli</h3><p>Dalle impostazioni del browser puoi cancellare i dati del sito in qualsiasi momento: dovrai solo accedere di nuovo.</p>${OKBTN}</div>`;
const TERMS = `<div class="legal"><h2>Condizioni d'uso e di vendita</h2>
  <h3>Chi vende</h3><p>Myvikon S.r.l., P.IVA 02530810999, Via XX Settembre 3/5, 16121 Genova · info@sunmex.site · PEC myvikon@pec.it.</p>
  <h3>Il servizio</h3><p>SunMex è un servizio digitale per scambiare messaggi e documenti tra un'attività e i propri clienti: ogni messaggio viene cancellato un minuto dopo l'apertura e resta solo una ricevuta senza contenuto. L'attività si iscrive e invita i clienti con il proprio link; i clienti si iscrivono gratis. È riservato ai maggiorenni. L'attività resta titolare dei dati dei propri clienti che decide di scaricare e conservare, e ne risponde.</p>
  <h3>Prezzo e pagamento</h3><p>Per i clienti il servizio è gratuito. L'attività sottoscrive un abbonamento: in Europa 20 € + IVA al mese (24,40 € con IVA 22%) oppure 200 € + IVA all'anno (244 € con IVA 22%, pari a 2 mesi in omaggio); fuori dall'Europa 20 $ al mese o 200 $ all'anno, senza IVA. Si paga con carta tramite Stripe, in anticipo per ogni periodo; a ogni pagamento ricevi la fattura per email. L'abbonamento si rinnova automaticamente alla fine di ogni periodo finché non lo disdici. Se un rinnovo non va a buon fine l'accesso resta attivo per 3 giorni, poi si sospende fino al pagamento.</p>
  <h3>Disdetta</h3><p>Puoi disdire quando vuoi da Profilo → «Gestisci abbonamento» (pagina sicura di Stripe): l'abbonamento non si rinnova più e resti attivo fino alla fine del periodo già pagato. Lo stesso vale per il passaggio da mensile ad annuale o il cambio della carta. Eliminare l'account non disdice l'abbonamento da solo: disdicilo prima.</p>
  <h3>Recesso</h3><p>Trattandosi di un servizio digitale attivato subito su tua richiesta espressa, con l'attivazione perdi il diritto di recesso previsto per gli acquisti a distanza (art. 59 del Codice del consumo) per il periodo pagato; resta sempre possibile disdire i rinnovi successivi. I periodi già pagati non si rimborsano. Se il pagamento è andato a buon fine ma l'accesso non si attiva, scrivi all'assistenza: lo attiviamo o ti rimborsiamo.</p>
  <h3>Regole d'uso</h3><p>Niente minacce, molestie, materiale illecito, pubblicità non richiesta o usi contrari alla legge. Chiunque può segnalare un abuso dalla conversazione. L'assistenza può sospendere o eliminare gli account che violano queste regole, senza rimborso, e collaborare con le autorità quando la legge lo richiede. Le attività dichiarano dati veri: la spunta «verificata» indica che abbiamo controllato ragione sociale e partita IVA.</p>
  <h3>Limiti del servizio</h3><p>Lo schermo protetto riduce il rischio che un messaggio venga catturato, ma nessuna app web può impedire una foto fatta con un altro dispositivo: non garantiamo che un contenuto non possa essere copiato da chi lo riceve. I file scaricati dal destinatario restano sul suo dispositivo. Il servizio è fornito senza garanzia di disponibilità continua.</p>
  <h3>Legge e foro</h3><p>Si applica la legge italiana. Per i consumatori è competente il giudice del luogo di residenza; puoi usare anche la piattaforma europea di risoluzione online delle controversie.</p>${OKBTN}</div>`;

/* ===== azioni ===== */
const authBusy = (el, on) => { el.disabled = on; };
const ACT = {
  amode: el => { S.auth = el.dataset.v; if (el.dataset.k) S.skind = el.dataset.k; S.sent = ""; S.land = false; render(); scrollTo(0, 0); },
  privacy: () => sheet(EN ? EN.PRIVACY : PRIVACY), cookie: () => sheet(EN ? EN.COOKIE : COOKIE), terms: () => sheet(EN ? EN.TERMS : TERMS),
  lang: () => { LS.set("mi_lang", EN ? "it" : "en"); location.reload(); }, sheetx: () => closeSheet(),
  home: () => { S.land = true; S.sent = ""; render(); },
  unlock: () => unlock(false), onb: () => onboarding(),
  tmenu: () => { const o = S.other, n = esc(o.name); sheet(`<h2 style="margin-bottom:14px">${n}</h2>
      ${o.my_client ? `<button class="btn btn-block" style="margin-bottom:10px" data-act="unlink" data-id="${o.id}">Togli dai tuoi clienti</button>` : o.kind === "attivita" && !isBiz() ? `<button class="btn btn-block" style="margin-bottom:10px" data-act="unlink" data-id="${o.id}">Scollegati da questa attività</button>` : ""}
      <button class="btn btn-block" style="margin-bottom:10px" data-act="report" data-id="${o.id}">⚠️ Segnala all'assistenza</button>
      <button class="btn btn-bad btn-block" data-act="block" data-id="${o.id}">🚫 Blocca ${n}</button><p class="tiny muted" style="margin:12px 0 0;text-align:center">Bloccando, non potrà più scriverti, non vi vedrete più nelle liste e i messaggi non ancora aperti tra voi si cancellano subito. Puoi sbloccarlo dal Profilo.</p><button class="btn btn-block" style="margin-top:12px" data-act="sheetx">Annulla</button>`); },
  unlink: async el => { const n = S.other ? S.other.name : ""; if (!await ask({ title: isBiz() ? `Togliere ${n} dai tuoi clienti?` : `Scollegarti da ${n}?`, text: "Non potrete più scrivervi finché non userete di nuovo l'invito. I messaggi già mandati restano fino alla loro cancellazione.", okText: "Conferma" })) return; await rpc("mi_unlink", { p_other: el.dataset.id }); toast("Collegamento tolto"); go("chats"); },
  report: async el => { closeSheet(); const r = await ask({ title: "Segnala all'assistenza", text: "Scrivi in breve cosa è successo (senza dati sensibili). L'assistenza non vede i messaggi.", input: true, value: "", okText: "Segnala" }); if (r === null) return; await rpc("mi_report", { p_other: el.dataset.id, p_reason: r || "Segnalazione" }); toast("Segnalazione inviata: grazie"); },
  ishare: async () => { const u = inviteUrl(), t = `${S.me.name} ti invita su SunMex per scambiare documenti e messaggi protetti: ${u}`; try { if (navigator.share) { await navigator.share({ title: "SunMex", text: t, url: u }); return; } } catch (e) { if (e && e.name === "AbortError") return; } ACT.icopy(); },
  icopy: async () => { try { await navigator.clipboard.writeText(inviteUrl()); toast("Link copiato"); } catch (e) { toast("Copia il link qui sopra tenendolo premuto", 1); } },
  join: async () => { const c = $("#jcode").value.trim(); if (c.length < 6) return toast("Scrivi il codice dell'attività", 1); const r = await rpc("mi_join", { p_code: c }); toast(`Collegato a ${r.name}`); $("#jcode").value = ""; await loadPeople(); },
  bizsave: async el => { const g = id => ($(id) || { value: "" }).value.trim(), w = S.me.region === "world", p = { titolare: g("#btit"), cell: g("#bcel"), piva: g("#bpiva"), pec: g("#bpec").toLowerCase(), sdi: g("#bsdi"), categoria: g("#bcat"), citta: g("#bcit") };
    if (!titOk(p.titolare)) return toast("Scrivi nome e cognome del titolare", 1); if (!cellOk(p.cell)) return toast("Scrivi un numero di cellulare valido", 1);
    if (!pivaOk(p.piva, w)) return toast(w ? "Scrivi la partita IVA o il numero fiscale dell'attività" : "Partita IVA non valida: controlla le cifre", 1);
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(p.pec)) return toast(w ? "Scrivi una PEC o un'email dell'attività valida" : "Scrivi un indirizzo PEC valido", 1); if (p.sdi && !/^[A-Z0-9]{7}$/i.test(p.sdi)) return toast("Il codice SDI ha 7 caratteri", 1);
    const oldPec = (S.me.biz || {}).pec; await rpc("mi_biz_save", { p }); if (oldPec !== p.pec) S.pecSent = false; await loadMe();
    if (el.dataset.pec === "1" && S.me.pec_mail && !S.me.pec_ok && !S.pecSent) return ACT.pecsend(el); render(); toast(S.me.pec_ok ? "Dati dell'attività salvati" : S.me.pec_mail ? "Dati salvati: ora conferma la PEC con il codice" : "Dati salvati: la PEC è in verifica"); },
  pecsend: async el => { el.disabled = true; try { const r = await api("pec_codice"); S.pecSent = true; render(); toast("Codice mandato a " + r.pec); const c = $("#pcode"); if (c) { c.scrollIntoView({ block: "center", behavior: "smooth" }); c.focus({ preventScroll: true }); } } catch (e) { el.disabled = false; render(); fail(e); } },
  pecok: async () => { const c = ($("#pcode").value || "").replace(/\D/g, ""); if (c.length !== 6) return toast("Il codice ha 6 cifre", 1); await rpc("mi_pec_confirm", { p_code: c }); S.pecSent = false; await loadMe(); render(); toast(S.me.access ? "PEC confermata" : "PEC confermata: ora puoi attivare SunMex"); },
  apec: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!u.pec_ok && !await ask({ title: `Confermare la PEC di ${u.name}?`, text: `Fallo solo se hai controllato che <b>${esc(u.biz.pec)}</b> sia davvero di questa attività (per esempio con il registro INI-PEC).`, okText: "Conferma" })) return;
    await rpc("mi_admin_pec", { p_id: u.id, p_ok: !u.pec_ok }); toast(u.pec_ok ? "Conferma della PEC tolta" : "PEC confermata"); await loadAdmin(); },
  skind: el => { S.skind = el.dataset.v; render(); },
  block: async el => { const n = S.other ? S.other.name : ""; closeSheet(); await rpc("mi_block", { p_other: el.dataset.id, p_on: true }); toast(`${n} è bloccato`); go("chats"); },
  unblock: async el => { await rpc("mi_block", { p_other: el.dataset.id, p_on: false }); toast("Sbloccato"); await loadBlocked(); },
  pfoto: () => $("#favatar").click(),
  pfotox: async () => { await rpc("mi_profile", { p: { avatar: null } }); await sb.storage.from("sunmex-foto").remove([`a/${S.me.id}.jpg`]).catch(() => {}); S.me.avatar = null; render(); toast("Foto tolta"); },
  dtest: async el => { el.disabled = true; toast("Tra 8 secondi arriva un avviso di prova: esci dall'app per vederlo"); try { const r = await api("prova", { secs: 8 }); const okN = r.invii.filter(x => x.ok).length;
      toast(okN ? `Avviso consegnato al servizio di notifiche (${okN} dispositivo${okN > 1 ? "i" : ""}). Se non l'hai visto, controlla le notifiche e la modalità Full immersion del telefono.` : `Il servizio di notifiche ha rifiutato l'avviso (codice ${r.invii.map(x => x.status).join(", ")}): spegni e riattiva le notifiche qui sopra.`, !okN); } catch (e) { fail(e); } el.disabled = false; },
  eye: el => { const i = el.previousElementSibling, show = i.type === "password"; i.type = show ? "text" : "password"; el.classList.toggle("on", show); i.focus(); },
  chpass: async el => { const i = $("#cp"), p = i.value; if (p.length < 8) return toast("La password deve avere almeno 8 caratteri", 1); el.disabled = true; const { error } = await sb.auth.updateUser({ password: p }); el.disabled = false; if (error) return fail(error); i.value = ""; i.type = "password"; toast("Password cambiata"); },
  dinstall: async () => { if (!Dev.evt) return; Dev.evt.prompt(); await Dev.evt.userChoice.catch(() => {}); Dev.evt = null; refreshDev(); },
  dbio: async el => { if (el.dataset.v === "1") { await bioOn(); toast("Blocco attivo: servirà il tuo volto o la tua impronta"); } else { await bioAsk(); LS.set(Dev.lockKey(), null); toast("Blocco tolto"); } refreshDev(); },
  dpush: async el => { if (el.dataset.v === "1") { await pushOn(); toast("Notifiche attive"); } else { await pushOff(); toast("Notifiche spente"); } refreshDev(); },
  sreg: el => { S.region = el.dataset.v; $$("[data-act=sreg]").forEach(b => b.classList.toggle("on", b.dataset.v === S.region)); },
  preg: async el => { await rpc("mi_region", { p_region: el.dataset.v }); await loadMe(); render(); },
  pay: async () => { const co = $("#bco"), t = $("#bt").value.replace(/\s/g, "").toUpperCase(), isVat = /^([A-Z]{2})?\d{8,12}$/.test(t);
    await rpc("mi_billing", { p: { name: $("#bn").value, street: $("#bs").value, postal_code: $("#bz").value, city: $("#bc").value, province: $("#bp").value, country: co.options[co.selectedIndex].text, country_iso: co.value === "XX" ? "" : co.value, tax_code: isVat ? "" : t, vat_number: isVat ? t : "" } });
    if (!$("#payok").checked) return toast("Spunta la casella per chiedere l'attivazione immediata", 1); const link = S.plan === "anno" ? S.me.pay_link_y : S.me.pay_link; if (!link) return toast("I pagamenti non sono ancora attivi: riprova più tardi", 1);
    location.href = link + (link.includes("?") ? "&" : "?") + "client_reference_id=" + S.me.id + "&prefilled_email=" + encodeURIComponent(S.me.email) + "&locale=" + LANG; },
  pplan: el => { S.plan = el.dataset.v; render(); },
  paid: () => checkPaid(),
  botq: el => botAsk(FAQ[+el.dataset.i][0]), botsend: () => { const t = $("#btx"); botAsk(t.value); t.value = ""; },
  anew: async () => { const n = $("#an").value.trim(), e = $("#ae").value.trim().toLowerCase(), p = $("#ap").value; if (n.length < 2) return toast("Scrivi il nome", 1); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast("Email non valida", 1);
    const r = await api("crea_utente", { name: n, email: e, password: p }); toast(p ? "Account gratuito creato: comunicagli la password" : r.mail ? "Account creato: gli è arrivato l'invito per email" : "Account creato, ma la mail non è partita: usa «Manda invito»"); await loadAdmin(); },
  acfg: async () => { await rpc("mi_admin_config", { p: { pay_link: $("#apl").value.trim(), pay_link_y: $("#aply").value.trim(), pay_link_usd: $("#aplu").value.trim(), pay_link_usd_y: $("#apluy").value.trim(), portal: $("#aport").value.trim() } }); toast("Link di pagamento salvati"); await loadAdmin(); },
  astato: async el => { el.disabled = true; try { const r = await api("stato"), li = (ok, t, e) => `<li>${ok ? "✅" : "❌"} <b>${t}</b>${ok ? "" : `<br><span class="small muted">${esc(e || "")}</span>`}</li>`;
      sheet(`<h2>Collegamenti</h2><ul class="how" style="list-style:none;padding:0;margin:12px 0">${li(r.stripe, "Stripe: lettura dei pagamenti", r.stripe_err)}${li(r.abbonamenti, "Stripe: lettura di abbonamenti e rinnovi", r.abbonamenti_err)}${li(r.fic, "Fatture in Cloud: accesso", r.fic_err)}${r.fic ? li(r.iva22, "Aliquota IVA 22%", "Su Fatture in Cloud non trovo l'aliquota 22%") + li(r.iva0, "Aliquota 0% non soggetta (N2.1) per le vendite fuori Europa", "Va creata in Fatture in Cloud → Impostazioni → Aliquote IVA, altrimenti le fatture in dollari non partono") + li(r.conto, "Conto di saldo", "Non blocca: la fattura parte lo stesso ma su Fatture in Cloud risulta «da incassare». Per segnarla pagata crea un conto di saldo (es. «Stripe») in Impostazioni → Conti di saldo") : ""}</ul>${OKBTN}`); } catch (e) { fail(e); } el.disabled = false; },
  ainv: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!await ask({ title: `Mandare l'invito a ${u.name}?`, text: `Arriverà a <b>${esc(u.email)}</b> con il link per scegliere la password, entrare e installare l'app.`, okText: "Manda" })) return;
    const r = await api("invita", { id: u.id }); toast(r.tipo === "invito" ? "Invito inviato" : "Aveva già attivato l'account: gli è partita la mail per la nuova password"); },
  aver: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!u.verified && !await ask({ title: `Verificare ${u.name}?`, text: `Conferma di aver controllato ragione sociale e partita IVA${u.biz && u.biz.piva ? ` (<b>${esc(u.biz.piva)}</b>)` : " (non ancora inserita)"}. I clienti vedranno la spunta ✓.`, okText: "Verifica" })) return;
    await rpc("mi_admin_save", { p_id: u.id, p: { verified: !u.verified } }); toast(u.verified ? "Verifica tolta" : "Attività verificata"); await loadAdmin(); },
  arepdone: async el => { await rpc("mi_admin_report_done", { p_id: +el.dataset.id }); toast("Segnalazione archiviata"); await loadAdmin(); },
  afat: async el => { el.disabled = true; try { const r = await api("fattura", { id: el.dataset.id }); toast(r.gia ? "La fattura c'era già" : "Fattura " + (r.numero || "") + " creata" + (r.email ? " e inviata" : "")); } catch (e) { fail(e); } await loadAdmin(); },
  afree: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); await rpc("mi_admin_save", { p_id: u.id, p: { free: !u.free } }); toast(u.free ? "Accesso gratuito tolto" : "Accesso gratuito attivato"); await loadAdmin(); },
  login: async el => { const u = $("#se").value.trim(), p = $("#sp").value; if (!u || !p) return toast("Scrivi email e password", 1); authBusy(el, true);
    const { error } = await sb.auth.signInWithPassword({ email: u.includes("@") ? u.toLowerCase() : `${u.toLowerCase()}@${STAFF_DOMAIN}`, password: p }); if (error) { authBusy(el, false); return fail(error); }
    try { await loadMe(); } catch (e) { authBusy(el, false); return fail(e); } S.view = "chats"; render(); if (S.me && !S.me.blocked && S.me.access) { loadChats().catch(() => {}); maybeOnboard(); } },
  signup: async el => { const n = $("#sn").value.trim(), e = $("#se").value.trim().toLowerCase(), p = $("#sp").value;
    const biz = !S.inviteBiz && S.skind === "attivita", tit = biz ? $("#stit").value.trim() : "", cel = biz ? $("#scel").value.trim() : "";
    if (n.length < 2) return toast(biz ? "Scrivi il nome dell'attività" : "Scrivi il tuo nome", 1); if (biz && !titOk(tit)) return toast("Scrivi nome e cognome del titolare", 1); if (biz && !cellOk(cel)) return toast("Scrivi un numero di cellulare valido", 1); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast("Email non valida", 1); if (p.length < 8) return toast("La password deve avere almeno 8 caratteri", 1); if (!$("#spr").checked) return toast("Per iscriverti accetta l'informativa sulla privacy", 1);
    authBusy(el, true); const { data, error } = await sb.auth.signUp({ email: e, password: p, options: { data: { name: n, privacy: true, app: "miccia", region: S.region, lang: LANG, kind: S.inviteBiz ? "cliente" : S.skind, ...(biz ? { titolare: tit, cell: cel } : {}), ...(S.invite ? { invite: S.invite } : {}) }, emailRedirectTo: location.origin + "/" } }); authBusy(el, false);
    if (error) return fail(error); if (data.user && data.user.identities && data.user.identities.length === 0) return toast("Questa email è già registrata: accedi", 1);
    if (data.session) { await loadMe(); S.view = "chats"; render(); if (S.me && S.me.access) loadChats().catch(() => {}); return; }
    S.sent = `Ti abbiamo mandato un link a <b>${esc(e)}</b>. Aprilo per attivare l'account, poi torna qui ed entra. Se non lo trovi guarda nello spam.`; render(); },
  forgot: async el => { const e = $("#se").value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast("Scrivi la tua email", 1); authBusy(el, true);
    const { error } = await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + "/" }); authBusy(el, false); if (error) return fail(error);
    S.sent = `Se <b>${esc(e)}</b> è registrata, riceverai un link per scegliere una nuova password.`; render(); },
  newpass: async el => { const p = $("#np").value; if (p.length < 8) return toast("La password deve avere almeno 8 caratteri", 1); authBusy(el, true); const { error } = await sb.auth.updateUser({ password: p }); authBusy(el, false); if (error) return fail(error);
    S.recovery = false; const inv = S.invited; S.invited = false; await loadMe(); S.view = "chats"; render(); toast(inv ? "Password salvata: benvenuto su SunMex!" : "Password cambiata"); if (S.me && S.me.access) { loadChats().catch(() => {}); maybeOnboard(); } },
  mfa: async el => { const code = digits($("#lc").value); if (code.length !== 6) return toast("Il codice ha 6 cifre", 1); authBusy(el, true); const { data: f } = await sb.auth.mfa.listFactors(); const t = ((f && f.totp) || []).find(x => x.status === "verified");
    const { error } = t ? await sb.auth.mfa.challengeAndVerify({ factorId: t.id, code }) : { error: 1 }; if (error) { authBusy(el, false); return toast("Codice non valido o scaduto: usa quello nuovo", 1); } await loadMe(); S.view = "chats"; render(); if (S.me && S.me.access) loadChats().catch(() => {}); },
  logout: async () => { closeVault(); if (chan) { try { sb.removeChannel(chan); } catch (e) { /* già chiuso */ } chan = null; } await sb.auth.signOut(); await pushOff(); Object.assign(S, { me: null, mfa: false, chats: [], msgs: [], unread: -1, view: "chats", auth: "login", sent: "", admin: null, land: true, bot: [], locked: false }); document.title = "SunMex"; render(); },
  mfastart: async () => { const { data: f } = await sb.auth.mfa.listFactors(); for (const x of ((f && f.all) || []).filter(x => x.status !== "verified")) await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Google Authenticator " + new Date().toLocaleDateString(LOC), issuer: "SunMex" }); if (error) return fail(error);
    $("#mfabox").innerHTML = `<ol class="how small"><li>Apri Google Authenticator e tocca +</li><li>Inquadra il codice QR</li><li>Scrivi qui il codice di 6 cifre</li></ol><div class="qr"><img src="${data.totp.qr_code}" alt="Codice QR"></div><p class="tiny muted" style="word-break:break-all;-webkit-user-select:text;user-select:text">Chiave: ${esc(data.totp.secret)}</p><div class="row"><input class="in grow" id="mfacode" inputmode="numeric" maxlength="7" placeholder="123456"><button class="btn btn-pri" data-act="mfaok" data-f="${data.id}">Conferma</button></div>`; },
  mfaok: async el => { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: el.dataset.f, code: digits($("#mfacode").value) }); if (error) return toast("Codice non valido: controlla l'ora del telefono", 1); toast("Google Authenticator attivo"); S.hasMfa = true; await loadMe(); render(); },
  go: el => go(el.dataset.v),
  open: async el => { const id = el.dataset.id, u = S.chats.find(c => c.other === id) || S.people.find(p => p.id === id) || (S.admin && S.admin.users.find(p => p.id === id)) || { name: id === S.me.help_id ? "Assistenza" : "…", is_help: id === S.me.help_id };
    await go("thread", { id, name: u.name, hue: u.hue, is_help: u.is_help, online: u.online }); },
  read: el => readMsg(el.dataset.id),
  unsend: async el => { if (!await ask({ title: "Ritirare il messaggio?", text: "Non è ancora stato aperto: sparirà senza che nessuno lo legga.", okText: "Ritira" })) return; await rpc("mi_burn", { p_msg: el.dataset.id }); await loadThread(); api("pulisci").catch(() => {}); },
  vclose: () => closeVault(), vburn: () => burnNow(),
  send: () => sendText(),
  attach: () => sheet(`<h2 style="margin-bottom:14px">Cosa vuoi mandare?</h2><div class="opts"><button data-act="pick" data-v="fmedia"><b>🖼️</b>Foto o video</button><button data-act="pick" data-v="fcam"><b>📷</b>Scatta</button><button data-act="pick" data-v="ffile"><b>📎</b>Documento</button></div><p class="tiny muted" style="margin:14px 0 0;text-align:center">Fino a 25 MB. Si cancella un minuto dopo l'apertura.</p>`),
  pick: el => $("#" + el.dataset.v).click(),
  rec: () => startRec(), reccancel: () => stopRec(false), recsend: () => stopRec(true),
  psave: async () => { const n = $("#pn").value.trim(); await rpc("mi_profile", { p: { name: n, hue: +$("#ph").value } }); S.me.name = n; S.me.hue = +$("#ph").value; toast("Salvato"); },
  delme: async () => { if (!await ask({ title: "Eliminare il tuo account?", text: "Spariscono per sempre profilo, conversazioni e messaggi. Non si può annullare." + (S.me.subscribed && !["canceled"].includes(S.me.sub_status) ? "<br><br><b>Prima disdici l'abbonamento</b> da Profilo → «Gestisci abbonamento»: eliminare l'account non lo ferma da solo." : ""), okText: "Elimina", danger: true })) return; await api("elimina_me"); await ACT.logout(); toast("Account eliminato"); },
  aren: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id), n = await ask({ title: "Nome dell'iscritto", input: true, value: u.name, okText: "Salva" }); if (!n) return; await rpc("mi_admin_save", { p_id: u.id, p: { name: n } }); if (u.id === S.me.id) S.me.name = n; await loadAdmin(); },
  ablock: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!u.blocked && !await ask({ title: `Sospendere ${u.name}?`, text: "Non potrà più entrare né scrivere. I suoi messaggi non ancora aperti vengono cancellati.", okText: "Sospendi", danger: true })) return; await rpc("mi_admin_save", { p_id: u.id, p: { blocked: !u.blocked } }); toast(u.blocked ? "Account riattivato" : "Account sospeso"); await loadAdmin(); },
  apass: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!await ask({ title: "Mandare la mail per la nuova password?", text: `Arriverà a <b>${esc(u.email)}</b> con un link per sceglierne una nuova.`, okText: "Manda" })) return; const { error } = await sb.auth.resetPasswordForEmail(u.email, { redirectTo: location.origin + "/" }); if (error) return fail(error); toast("Mail inviata"); },
  adel: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!await ask({ title: `Eliminare ${u.name}?`, text: "Account, conversazioni e messaggi spariscono per sempre. Non si può annullare.", okText: "Elimina", danger: true })) return; await api("elimina_utente", { id: u.id }); toast("Iscritto eliminato"); await loadAdmin(); }
};
document.addEventListener("click", e => { const el = e.target.closest("[data-act]"); if (!el || el.disabled) return; const f = ACT[el.dataset.act]; if (f) { e.preventDefault(); Promise.resolve().then(() => f(el, e)).catch(fail); } });
document.addEventListener("submit", e => { e.preventDefault(); const b = $("button[data-act]", e.target); if (b && !b.disabled) b.click(); });
document.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && e.target.id === "tx" && matchMedia("(pointer:fine)").matches) { e.preventDefault(); sendText(); }
  if (e.key === "Enter" && !e.shiftKey && e.target.id === "btx") { e.preventDefault(); ACT.botsend(); } if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".b.you")) { e.preventDefault(); readMsg(e.target.dataset.id); } if (e.key === "Escape") { if (V.open) closeVault(); else if (!$("#modal").hidden) closeSheet(); } });
let qT; document.addEventListener("input", e => {
  const t = e.target; if (t.id === "tx") fitTx();
  if (t.id === "pq") { S.q = t.value; clearTimeout(qT); qT = setTimeout(() => loadPeople().catch(fail), 220); }
  if (t.id === "aq") { S.aq = t.value; put($("#alist"), adminHtml()); }
  if (t.id === "ph" || t.id === "pn") { const a = $("#pav"); if (a) a.innerHTML = avatar({ id: S.me.id, avatar: S.me.avatar, name: $("#pn").value, hue: +$("#ph").value, is_help: S.me.is_help }, "lg"); }
});
document.addEventListener("change", e => { const t = e.target; if (t.id === "fmedia" || t.id === "fcam") picked(t, false); if (t.id === "ffile") picked(t, true);
  if (t.id === "favatar") setPhoto(t).catch(fail);
  if (t.id === "pvis") rpc("mi_profile", { p: { visible: t.checked } }).then(() => { S.me.visible = t.checked; render(); toast(t.checked ? "Ora tutti possono trovarti" : "Sei nascosto: ti scrive solo chi ha già una conversazione con te"); }, e2 => { t.checked = !t.checked; fail(e2); }); });
/* foto del profilo: si ritaglia quadrata a 256 px e si carica al posto di quella vecchia */
async function setPhoto(input) {
  const f = input.files && input.files[0]; input.value = ""; if (!f) return; if (!f.type.startsWith("image/")) return toast("Scegli un'immagine", 1);
  toast("Carico la foto…"); const img = await createImageBitmap(f), side = Math.min(img.width, img.height), c = document.createElement("canvas"); c.width = c.height = 256;
  c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85)); if (!blob) throw new Error("Non riesco a leggere questa immagine");
  const up = await sb.storage.from("sunmex-foto").upload(`a/${S.me.id}.jpg`, blob, { contentType: "image/jpeg", upsert: true, cacheControl: "60" }); if (up.error) throw up.error;
  const v = String(Date.now()); await rpc("mi_profile", { p: { avatar: v } }); S.me.avatar = v; render(); toast("Foto aggiornata");
}

/* ===== avvio ===== */
sb.auth.onAuthStateChange((ev) => {
  if (ev === "PASSWORD_RECOVERY") { S.recovery = true; setTimeout(render, 0); }
  if (ev === "SIGNED_IN" && !S.me && !S.booting && !S.loading) setTimeout(async () => { if (S.me || S.loading) return; try { await loadMe(); render(); if (S.me && !S.me.blocked && S.me.access && !S.recovery) loadChats().catch(() => {}); } catch (e) { /* si riprova all'accesso */ } }, 0);
  if (ev === "SIGNED_OUT" && S.me) { S.me = null; setTimeout(render, 0); }
});
(async function start() {
  S.booting = true; const h = new URLSearchParams(location.hash.replace(/^#/, "")); const linkErr = h.get("error_description");
  if (h.get("type") === "recovery") S.recovery = true;
  if (h.get("type") === "invite") { S.recovery = true; S.invited = true; }   // invito del Tecnico: prima di entrare si sceglie la password
  try { await loadMe(); } catch (e) { /* senza rete si vede comunque l'accesso */ }
  S.booting = false; if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  render(); if (linkErr) toast(errMsg(linkErr.replace(/\+/g, " ")), 1);
  const q = new URLSearchParams(location.search), cs = q.get("pagato"), inv = (q.get("a") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  if (inv) await openInvite(inv);
  if (cs) { history.replaceState(null, "", location.pathname); if (S.me && !S.me.access) await checkPaid(cs); else if (!S.me) { S.land = false; render(); toast("Pagamento fatto? Accedi e tocca «Ho già pagato»"); } }
  if (S.me && S.me.access && Dev.hasLock()) { S.locked = true; render(); unlock(true); }
  else if (S.me && !S.me.blocked && S.me.access && !S.recovery) loadChats().catch(() => {});
  maybeOnboard(); pushSync();
})();
/* link di invito di un'attività (?a=CODICE): chi non ha l'account si iscrive come cliente, chi ce l'ha si collega */
async function openInvite(code) {
  history.replaceState(null, "", location.pathname);
  let b = null; try { const r = await sb.rpc("mi_biz_public", { p_code: code }); b = r.data; } catch (e) { /* senza rete niente invito */ }
  if (!b) return toast("Il link di invito non è valido o l'attività non è più attiva", 1);
  if (!S.me) { S.invite = code; S.inviteBiz = b; S.skind = "cliente"; S.land = false; S.auth = "signup"; render(); return; }
  if (!S.me.access || S.me.id === b.id) return;
  if (await ask({ title: `Collegarti a ${b.name}?`, text: "Potrete scambiarvi messaggi e documenti protetti.", okText: "Collegati" })) { try { await rpc("mi_join", { p_code: code }); toast(`Collegato a ${b.name}`); loadChats().catch(() => {}); } catch (e) { fail(e); } }
}
/* a ogni apertura: se le notifiche erano attive, si controlla che l'iscrizione del telefono sia ancora quella giusta (iOS a volte la cambia) */
async function pushSync() {
  try { if (!S.me || !S.me.access || !Dev.canPush() || Notification.permission !== "granted" || !Dev.hasPush()) return;
    const reg = await navigator.serviceWorker.ready, key = (await api("vapid")).key; let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(key) });
    await rpc("mi_push_save", { p_endpoint: sub.endpoint }); } catch (e) { /* si riprova alla prossima apertura */ }
}
function maybeOnboard() { if (Dev.need() && !S.me.is_admin && !S.locked && !SS.get("mi_onb")) setTimeout(() => { if (Dev.need() && $("#modal").hidden && !V.open && !SS.get("mi_onb")) onboarding(); }, 1800); }   // a ogni apertura, finché l'app non è installata con le notifiche attive
