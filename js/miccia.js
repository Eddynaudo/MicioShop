"use strict";
/* Miccia · messaggi che esplodono un minuto dopo l'apertura.
   Il contenuto di un messaggio non arriva mai al telefono prima dell'apertura: lo consegna il database (mi_open) e da lì parte il minuto.
   Un sito non può impedire del tutto screenshot e foto: qui il messaggio si vede solo tenendo premuto, a strisce alternate,
   con il nome di chi guarda in filigrana, e si oscura appena si esce dall'app. */
const SUPABASE_URL = "https://bttchebcnkbohqhiqyyf.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM";
const STAFF_DOMAIN = "micioshop.app";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

/* ===== utilità ===== */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const digits = v => String(v ?? "").replace(/\D/g, "");
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const hhmm = d => new Date(d).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const fmtD = d => d ? new Date(d).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "2-digit" }) : "mai";
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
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
const avatar = (u, cls = "") => `<span class="av ${cls} ${u.is_help ? "help" : ""} ${u.online ? "on" : ""}" style="--h:${u.hue ?? 24}">${u.is_help ? "?" : esc((u.name || "?").trim().charAt(0).toUpperCase())}</span>`;
const I = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>', ppl: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3-5.5 6.5-5.5s5.900 1.900 6.500 5.500M16 5a3.500 3.500 0 010 7M18 14.800c2 .700 3.200 2.400 3.600 5.200"/></svg>',
  me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.200 3.800-6.500 8-6.500s7.200 2.300 8 6.500"/></svg>', adm: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.500-3.200 8-8 9-4.800-1-8-4.500-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><path d="M20 11l-8.500 8.500a5 5 0 01-7-7L13 4a3.500 3.500 0 015 5l-8.500 8.500a2 2 0 01-3-3L14 7"/></svg>', mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-3-6z"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', srch: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/></svg>'
};
const KIND = { text: ["✉️", "Messaggio"], photo: ["📷", "Foto"], audio: ["🎙️", "Vocale"], video: ["🎬", "Video"], file: ["📎", "File"] };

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

/* ===== stato ===== */
const S = { me: null, mfa: false, recovery: false, view: "chats", auth: "login", sent: "", other: null, chats: [], msgs: [], off: 0, people: [], q: "", admin: null, aq: "", unread: -1, busy: false, rec: null };
const now = () => Date.now() + S.off;
const secsLeft = exp => (new Date(exp).getTime() - now()) / 1000;

async function loadMe() {
  S.me = null; S.mfa = false;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (a && a.nextLevel === "aal2" && a.currentLevel !== "aal2") { S.mfa = true; return; }
  const me = await rpc("mi_me", {}); S.off = new Date(me.now).getTime() - Date.now(); S.me = me; S.aal2 = !!a && a.currentLevel === "aal2";
  if (!me.blocked) { subscribe(); api("pulisci").catch(() => {}); }
}
let chan = null;
function subscribe() { try { if (chan) sb.removeChannel(chan); chan = sb.channel("miccia-" + S.me.id).on("postgres_changes", { event: "*", schema: "public", table: "mi_signals", filter: "user_id=eq." + S.me.id }, () => tick()).subscribe(); } catch (e) { /* resta il controllo periodico */ } }

/* ===== accesso ===== */
function vAuth() {
  const hero = `<div class="hero"><div class="logo big"><i></i></div><h1 class="gt">Miccia</h1><p class="muted">Messaggi che esplodono dopo un minuto.</p></div>`;
  if (S.recovery) return `<div class="auth">${hero}<form class="box card" id="f"><h2 style="margin-bottom:14px">Nuova password</h2><label class="f"><span>Scegli una password (almeno 8 caratteri)</span><input class="in" id="np" type="password" autocomplete="new-password" minlength="8" required></label><button class="btn btn-pri btn-block" data-act="newpass">Salva ed entra</button></form></div>`;
  if (S.mfa) return `<div class="auth">${hero}<form class="box card" id="f"><label class="f"><span>Codice di Google Authenticator</span><input class="in" id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" required></label><button class="btn btn-pri btn-block" data-act="mfa">Entra</button><p class="small" style="text-align:center;margin:12px 0 0"><button type="button" class="lnk" data-act="logout">Cambia account</button></p></form></div>`;
  if (S.me && S.me.blocked) return `<div class="auth">${hero}<div class="box card" style="text-align:center"><h2>Account sospeso</h2><p class="muted" style="margin-top:8px">Il tuo account è stato sospeso dall'assistenza.</p><button class="btn btn-block" data-act="logout">Esci</button></div></div>`;
  if (S.sent) return `<div class="auth">${hero}<div class="box card" style="text-align:center"><div style="font-size:3rem">📬</div><h2>Controlla la posta</h2><p class="muted" style="margin-top:8px">${S.sent}</p><button class="btn btn-block" data-act="amode" data-v="login">Torna all'accesso</button></div></div>`;
  const f = S.auth;
  return `<div class="auth">${hero}<div class="feat"><div><b>💣</b>Esplode 60 secondi dopo l'apertura</div><div><b>🛡️</b>Schermo protetto dalle catture</div><div><b>🎙️</b>Testi, foto, vocali, video</div></div>
    <div class="box card">${f === "forgot" ? `<h2 style="margin-bottom:14px">Password dimenticata</h2>` : `<div class="seg"><button type="button" class="${f === "login" ? "on" : ""}" data-act="amode" data-v="login">Accedi</button><button type="button" class="${f === "signup" ? "on" : ""}" data-act="amode" data-v="signup">Registrati</button></div>`}
    <form id="f" novalidate>
      ${f === "signup" ? `<label class="f"><span>Il tuo nome (lo vedranno gli altri)</span><input class="in" id="sn" maxlength="40" autocomplete="name" required></label>` : ""}
      <label class="f"><span>Email</span><input class="in" id="se" type="${f === "login" ? "text" : "email"}" inputmode="email" autocomplete="${f === "login" ? "username" : "email"}" autocapitalize="off" spellcheck="false" required></label>
      ${f !== "forgot" ? `<label class="f"><span>Password${f === "signup" ? " (almeno 8 caratteri)" : ""}</span><input class="in" id="sp" type="password" autocomplete="${f === "signup" ? "new-password" : "current-password"}" required></label>` : ""}
      ${f === "signup" ? `<label class="chk"><input type="checkbox" id="spr"><span>Ho letto l'<button type="button" class="lnk" style="padding:0" data-act="privacy">informativa sulla privacy</button> e accetto le regole d'uso.</span></label>` : ""}
      <button class="btn btn-pri btn-block" data-act="${f}">${f === "login" ? "Entra" : f === "signup" ? "Crea il mio account" : "Mandami il link"}</button>
    </form>
    <p class="small" style="text-align:center;margin:14px 0 0">${f === "login" ? `<button type="button" class="lnk" data-act="amode" data-v="forgot">Password dimenticata?</button>` : f === "forgot" ? `<button type="button" class="lnk" data-act="amode" data-v="login">Torna all'accesso</button>` : ""}</p></div>
    <p class="tiny muted" style="margin-top:18px;text-align:center"><button type="button" class="lnk tiny" data-act="privacy">Privacy</button> · Myvikon S.r.l.</p></div>`;
}

/* ===== schermate principali ===== */
const nav = () => { const u = S.chats.reduce((s, c) => s + c.unread, 0); return `<nav class="nav">${[["chats", "Chat", I.chat], ["people", "Persone", I.ppl], ["profile", "Profilo", I.me]].concat(S.me.is_admin ? [["admin", "Tecnico", I.adm]] : [])
  .map(([k, l, ic]) => `<button class="${S.view === k ? "on" : ""}" data-act="go" data-v="${k}">${ic}${l}${k === "chats" && u ? `<span class="dot">${u}</span>` : ""}</button>`).join("")}</nav>`; };
const topBar = (title, extra = "") => `<header class="top"><div class="logo sm"><i></i></div><div class="brand grow gt">${title}</div>${extra}</header>`;
function chatsHtml() {
  const list = S.chats.slice(); const help = S.me.help_id && !S.me.is_help && !list.some(c => c.other === S.me.help_id);
  const row = (c, i) => { const sub = c.unread ? `💣 ${c.unread === 1 ? "1 messaggio da aprire" : c.unread + " messaggi da aprire"}` : c.burning ? "🔥 Sta bruciando…" : c.sent ? `✓ ${c.sent === 1 ? "1 tuo messaggio in attesa" : c.sent + " tuoi messaggi in attesa"}` : c.is_help ? "Scrivici per qualsiasi cosa" : "Nessun messaggio in sospeso";
    return `<button class="item ${c.unread ? "hot" : ""}" style="animation-delay:${Math.min(i, 8) * 40}ms" data-act="open" data-id="${c.other}">${avatar(c)}<span class="grow"><b>${esc(c.name)}</b><span class="sub">${sub}</span></span>${c.unread ? `<span class="badge">${c.unread}</span>` : ""}</button>`; };
  if (!list.length && !help) return `<div class="empty"><div class="logo big"><i></i></div><h2>Ancora nessuna chat</h2><p style="margin-top:8px">Tocca + e scegli a chi scrivere.</p></div>`;
  return (help ? row({ other: S.me.help_id, name: "Assistenza", is_help: true, unread: 0, burning: 0, sent: 0 }, 0) : "") + list.map(row).join("") +
    (list.length < 2 ? `<div class="empty" style="padding-top:26px"><p>Tocca + per scrivere a qualcuno.<br>Ogni messaggio esplode un minuto dopo l'apertura.</p></div>` : "");
}
const vChats = () => topBar("Miccia") + `<div class="scroll" id="list">${chatsHtml()}</div><button class="fab" data-act="go" data-v="people" aria-label="Nuova chat">${I.plus}</button>` + nav();
const peopleHtml = () => S.people.length ? S.people.map((u, i) => `<button class="item" style="animation-delay:${Math.min(i, 10) * 30}ms" data-act="open" data-id="${u.id}">${avatar(u)}<span class="grow"><b>${esc(u.name)}</b><span class="sub">${u.is_help ? "Assistenza · scrivici per qualsiasi cosa" : u.online ? "In linea" : "Tocca per scrivere"}</span></span></button>`).join("")
  : `<div class="empty"><p>${S.q ? "Nessuno con questo nome." : "Ancora nessun altro iscritto: invita qualcuno a registrarsi."}</p></div>`;
const vPeople = () => topBar("Persone") + `<div class="scroll"><div class="search">${I.srch}<input class="in" id="pq" placeholder="Cerca per nome" value="${esc(S.q)}" autocomplete="off"></div><div id="plist">${peopleHtml()}</div></div>` + nav();

function msgHtml(m) {
  const [ic, lb] = KIND[m.kind], extra = m.kind === "audio" && m.meta.secs ? " · " + mmss(m.meta.secs) : m.meta.size && m.kind !== "text" ? " · " + kb(m.meta.size) : "";
  const fuse = m.expires_at ? `<div class="fuse"><i style="width:${Math.max(0, secsLeft(m.expires_at) / 60 * 100)}%"></i></div>` : "";
  if (m.mine) return `<div class="b me ${m.expires_at ? "burn" : ""}" data-m="${m.id}" ${m.expires_at ? `data-exp="${m.expires_at}"` : ""}><div class="k"><span class="ic">${m.expires_at ? "🔥" : "💣"}</span><span>${lb} ${m.kind === "photo" ? "sigillata" : "sigillato"}${extra}</span></div>
      <div class="st">${hhmm(m.at)} · ${m.expires_at ? `Aperto: esplode tra <b class="cd">${Math.max(0, Math.ceil(secsLeft(m.expires_at)))}</b> s` : `Non ancora aperto <button class="lnk tiny" style="padding:0 4px" data-act="unsend" data-id="${m.id}">Ritira</button>`}</div>${fuse}</div>`;
  return `<div class="b you ${m.expires_at ? "burn" : "sealed"}" role="button" tabindex="0" data-act="read" data-id="${m.id}" data-m="${m.id}" ${m.expires_at ? `data-exp="${m.expires_at}"` : ""}><div class="k"><span class="ic">${m.expires_at ? "🔥" : ic}</span><span>${m.expires_at ? "Tocca per rivederlo" : lb + extra + " · tocca per aprire"}</span></div>
      <div class="st">${hhmm(m.at)} · ${m.expires_at ? `esplode tra <b class="cd">${Math.max(0, Math.ceil(secsLeft(m.expires_at)))}</b> s` : "Esploderà un minuto dopo l'apertura"}</div>${fuse}</div>`;
}
const msgsHtml = () => S.msgs.length ? S.msgs.map(msgHtml).join("") : `<div class="hintbox"><div class="logo big"><i></i></div><p><b>Nessun messaggio in sospeso.</b></p><p>Quello che scrivi resta sigillato finché ${esc(S.other.name)} non lo apre. Da quel momento ha un minuto, poi esplode per sempre.</p></div>`;
function vThread() {
  const o = S.other;
  return `<header class="top"><button class="iconbtn" data-act="go" data-v="chats" aria-label="Indietro">${I.back}</button>${avatar(o, "sm")}<div class="grow"><b>${esc(o.name)}</b><div class="tiny muted" id="ostat">${o.is_help ? "Assistenza" : o.online ? "In linea" : "Non in linea"}</div></div></header>
    <div class="msgs" id="msgs">${msgsHtml()}</div>
    <div class="composer" id="composer">${composerHtml()}</div>`;
}
const composerHtml = () => S.rec ? `<button class="cbtn" data-act="reccancel" aria-label="Annulla">${I.x}</button><div class="recbar"><i></i><span id="rect">0:00</span><div class="lv" id="reclv">${"<u></u>".repeat(18)}</div></div><button class="cbtn send" data-act="recsend" aria-label="Invia il vocale">${I.send}</button>`
  : `<button class="cbtn" data-act="attach" aria-label="Allega">${I.clip}</button><textarea class="in" id="tx" rows="1" maxlength="4000" placeholder="Scrivi un messaggio…"></textarea><button class="cbtn" data-act="rec" id="micb" aria-label="Registra un vocale">${I.mic}</button><button class="cbtn send" data-act="send" id="sendb" aria-label="Invia" hidden>${I.send}</button>
     <input type="file" id="fmedia" accept="image/*,video/*" hidden><input type="file" id="fcam" accept="image/*" capture="environment" hidden><input type="file" id="ffile" hidden>`;

function vProfile() {
  const me = S.me;
  return topBar("Profilo") + `<div class="scroll"><div class="card" style="text-align:center"><div style="display:grid;place-items:center;margin-bottom:12px" id="pav">${avatar(me, "lg")}</div>
      <label class="f" style="text-align:left"><span>Il tuo nome</span><input class="in" id="pn" maxlength="40" value="${esc(me.name)}"></label>
      <label class="f" style="text-align:left"><span>Colore</span><input type="range" class="hue" id="ph" min="0" max="360" value="${me.hue}"></label>
      <button class="btn btn-pri btn-block" data-act="psave">Salva</button><p class="tiny muted" style="margin:12px 0 0">${esc(me.email)}</p></div>
    <div class="card" style="margin-top:14px"><h2>Come funziona</h2><ol class="how small muted"><li>Il messaggio resta <b>sigillato</b> finché chi lo riceve non lo apre.</li><li>Dall'apertura ha <b>60 secondi</b>, poi esplode e viene cancellato per sempre dai nostri server.</li><li>Si legge solo <b>tenendo premuto</b>: appena esci dall'app lo schermo si oscura.</li><li>Finché non è stato aperto puoi <b>ritirarlo</b>.</li></ol>
      <p class="tiny muted" style="margin:0">Nessuna app web può impedire del tutto una foto fatta con un altro telefono: il nome di chi guarda compare in filigrana proprio per scoraggiarla.</p></div>
    ${me.is_admin ? `<div class="card" style="margin-top:14px"><h2>Sicurezza</h2>${S.hasMfa ? `<p style="margin-top:8px" class="okc">✓ Google Authenticator attivo</p>` : `<p class="muted small" style="margin-top:8px">Proteggi l'area Tecnico con il codice di Google Authenticator.</p><div id="mfabox"><button class="btn" data-act="mfastart">Attiva Google Authenticator</button></div>`}</div>` : ""}
    <div class="card" style="margin-top:14px"><div class="row"><button class="btn grow" data-act="privacy">Privacy</button><button class="btn grow" data-act="logout">Esci</button></div>
      ${me.is_admin ? "" : `<button class="btn btn-bad btn-block btn-sm" style="margin-top:12px" data-act="delme">Elimina il mio account</button>`}</div></div>` + nav();
}
function adminHtml() {
  const a = S.admin; if (!a) return `<div class="empty"><span class="spin"></span></div>`;
  const s = a.stats, q = S.aq.toLowerCase(), us = a.users.filter(u => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  return `<div class="stats">${[["iscritti", "Iscritti"], ["online", "In linea"], ["nuovi_7g", "Nuovi in 7 giorni"], ["in_attesa", "Messaggi sigillati"], ["in_fiamme", "In fiamme"], ["bloccati", "Sospesi"]].map(([k, l], i) => `<div style="animation-delay:${i * 50}ms"><b class="gt">${s[k]}</b><span>${l}</span></div>`).join("")}</div>
    <p class="tiny muted">I messaggi non sono leggibili nemmeno da qui: vedi solo quanti ce ne sono.</p>
    ${us.map(u => `<div class="urow ${u.blocked ? "blk" : ""}"><div class="row">${avatar(u, "sm")}<div class="grow"><b>${esc(u.name)}</b>${u.staff ? `<span class="tag">staff</span>` : ""}${u.blocked ? `<span class="tag r">sospeso</span>` : ""}${u.confirmed === false ? `<span class="tag r">email non confermata</span>` : ""}
        <div class="small muted" style="word-break:break-all;-webkit-user-select:text;user-select:text">${esc(u.email)}</div><div class="tiny muted">Iscritto il ${fmtD(u.created_at)} · visto ${u.online ? "adesso" : fmtD(u.last_seen)} · ${u.chats} chat · ${u.pending} in sospeso</div></div></div>
      <div class="acts">${u.id === S.me.id ? "" : `<button class="btn btn-sm" data-act="open" data-id="${u.id}">Scrivi</button>`}<button class="btn btn-sm" data-act="aren" data-id="${u.id}">Rinomina</button>
        ${u.staff ? "" : `<button class="btn btn-sm" data-act="apass" data-id="${u.id}">Mail nuova password</button><button class="btn btn-sm" data-act="ablock" data-id="${u.id}">${u.blocked ? "Riattiva" : "Sospendi"}</button><button class="btn btn-sm btn-bad" data-act="adel" data-id="${u.id}">Elimina</button>`}</div></div>`).join("") || `<div class="empty">Nessun iscritto trovato.</div>`}`;
}
const vAdmin = () => topBar("Tecnico") + `<div class="scroll"><div class="search">${I.srch}<input class="in" id="aq" placeholder="Cerca per nome o email" value="${esc(S.aq)}" autocomplete="off"></div><div id="alist">${adminHtml()}</div></div>` + nav();

/* ===== disegno e aggiornamenti ===== */
function render() {
  const app = $("#app");
  if (!S.me || S.me.blocked || S.mfa || S.recovery) { app.innerHTML = vAuth(); return; }
  app.innerHTML = ({ chats: vChats, people: vPeople, thread: vThread, profile: vProfile, admin: vAdmin }[S.view] || vChats)();
  if (S.view === "thread") { const m = $("#msgs"); m.scrollTop = m.scrollHeight; }
}
async function go(v, arg) {
  if (S.rec) stopRec(false); closeVault(); S.view = v;
  if (v === "thread") { S.other = arg; S.msgs = []; render(); await loadThread(true); return; }
  render();
  if (v === "chats") loadChats(); if (v === "people") loadPeople(); if (v === "admin") loadAdmin();
  if (v === "profile" && S.me.is_admin) { const { data: f } = await sb.auth.mfa.listFactors(); const has = ((f && f.totp) || []).some(x => x.status === "verified"); if (has !== S.hasMfa) { S.hasMfa = has; if (S.view === "profile") render(); } }
}
async function loadChats() {
  const j = await rpc("mi_chats_list"); S.off = new Date(j.now).getTime() - Date.now(); S.chats = j.chats;
  const u = S.chats.reduce((s, c) => s + c.unread, 0); if (S.unread >= 0 && u > S.unread) { sfx.in(); if (navigator.vibrate) navigator.vibrate(40); } S.unread = u;
  document.title = (u ? `(${u}) ` : "") + "Miccia"; try { if (navigator.setAppBadge) u ? navigator.setAppBadge(u) : navigator.clearAppBadge(); } catch (e) { /* non disponibile */ }
  if (S.view === "chats") { const el = $("#list"), h = chatsHtml(); if (el && el._h !== h) { const first = el._h === undefined; el._h = h; if (!first) el.innerHTML = h.replace(/class="item /g, 'style="animation:none" class="item '); else el.innerHTML = h; } const n = $(".nav"); if (n) n.outerHTML = nav(); }
}
async function loadPeople() { S.people = await rpc("mi_directory", { p_q: S.q }); const el = $("#plist"); if (el) el.innerHTML = peopleHtml(); }
async function loadAdmin() { S.admin = await rpc("mi_admin_users"); const el = $("#alist"); if (el) el.innerHTML = adminHtml(); }
async function loadThread(first) {
  const oid = S.other.id, j = await rpc("mi_thread", { p_other: oid }); if (S.view !== "thread" || S.other.id !== oid) return;
  S.off = new Date(j.now).getTime() - Date.now(); const prev = S.msgs, el = $("#msgs"); S.other = j.other; S.msgs = j.messages;
  const st = $("#ostat"); if (st) st.textContent = j.other.is_help ? "Assistenza" : j.other.online ? "In linea" : "Non in linea";
  const ids = new Set(S.msgs.map(m => m.id)), gone = prev.filter(m => !ids.has(m.id)), old = new Set(prev.map(m => m.id)), fresh = S.msgs.filter(m => !old.has(m.id));
  for (const m of gone) { const b = $(`[data-m="${m.id}"]`, el); if (b && !b.classList.contains("boom")) explodeBubble(b); }
  if (!first && fresh.some(m => !m.mine)) { sfx.in(); if (navigator.vibrate) navigator.vibrate(40); }
  const sig = JSON.stringify(S.msgs.map(m => [m.id, m.opened_at]));
  if (el._sig === sig && !first) return; el._sig = sig;
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
  setTimeout(() => { if (S.view !== "thread" || !$("#msgs")) return; const e2 = $("#msgs"); e2.innerHTML = msgsHtml().replace(/class="b /g, (s, i, all) => s); if (!first) $$(".b", e2).forEach(b => { if (old.has(b.dataset.m)) b.style.animation = "none"; });
    if (near || first || fresh.some(m => m.mine)) e2.scrollTop = e2.scrollHeight; }, gone.length ? 520 : 0);
}
function explodeBubble(b) { const r = b.getBoundingClientRect(); b.classList.add("boom"); boom(r.left + r.width / 2, r.top + r.height / 2, false); }
let ticking = false;
async function tick() { if (!S.me || S.me.blocked || document.hidden || ticking) return; ticking = true; try { if (S.view === "thread") await loadThread(); else if (S.view === "chats") await loadChats(); else if (S.view === "people") await loadPeople(); } catch (e) { if (/non attivo/i.test(errMsg(e))) { await loadMe().catch(() => {}); render(); } } ticking = false; }
setInterval(tick, 3500);
setInterval(() => {   // micce: conto alla rovescia di ogni messaggio aperto
  for (const b of $$(".b[data-exp]")) { const s = secsLeft(b.dataset.exp), cd = $(".cd", b), f = $(".fuse i", b); if (cd) cd.textContent = Math.max(0, Math.ceil(s)); if (f) f.style.width = Math.max(0, s / 60 * 100) + "%";
    if (s <= 0 && !b.classList.contains("boom")) { explodeBubble(b); S.msgs = S.msgs.filter(m => m.id !== b.dataset.m); setTimeout(() => { b.remove(); if (S.view === "thread" && !S.msgs.length) { const e = $("#msgs"); if (e) { e.innerHTML = msgsHtml(); e._sig = "[]"; } } api("pulisci").catch(() => {}); }, 540); } }
  if (V.open) vaultTick();
}, 250);

/* ===== stanza blindata: il messaggio aperto ===== */
const V = { open: false, id: null, exp: null, urls: [], media: null };
function watermark() { const t = `${S.me.name} · ${S.me.email} · ${new Date(now()).toLocaleString("it-IT")}`; return Array.from({ length: 60 }, () => `<span>${esc(t)}</span>`).join(""); }
async function readMsg(id) {
  if (S.busy) return; S.busy = true;
  try {
    const d = await rpc("mi_open", { p_msg: id }); S.off = new Date(d.now).getTime() - Date.now();
    let blob = null; if (d.path) { const r = await sb.storage.from("miccia").download(d.path); if (r.error) throw new Error("Non riesco a scaricare l'allegato: forse è già esploso"); blob = r.data; }
    await showVault(d, blob); loadThread().catch(() => {});
  } catch (e) { fail(e); loadThread().catch(() => {}); }
  S.busy = false;
}
async function showVault(d, blob) {
  closeVault(); const v = $("#vault"); V.open = true; V.id = d.id; V.exp = d.expires_at; V.media = null; let inner = "", cls = "";
  if (d.kind === "text") inner = esc(d.body);
  else if (d.kind === "photo") inner = `<canvas id="vc"></canvas>`;
  else if (d.kind === "video") { const u = URL.createObjectURL(blob); V.urls.push(u); inner = `<video id="vv" src="${u}" playsinline webkit-playsinline loop disablepictureinpicture disableremoteplayback controlslist="nodownload noplaybackrate"></video>`; }
  else if (d.kind === "audio") { cls = "vaudio"; inner = `<div class="aud"><button class="pp" id="vpp" type="button" aria-label="Ascolta">▶</button><b id="vat">${mmss(d.meta.secs || 0)}</b><span class="small muted">Vocale · si ascolta finché la miccia brucia</span></div>`; }
  else { cls = "vaudio"; inner = `<div class="aud"><div style="font-size:3.4rem">📎</div><b style="word-break:break-all">${esc(d.meta.name || "File")}</b><span class="small muted">${kb(d.meta.size || blob.size)}</span><button class="btn btn-pri" id="vdl" type="button">Scarica</button><span class="tiny muted">Un file scaricato resta sul telefono: qui esplode solo la copia sui nostri server.</span></div>`; }
  v.innerHTML = `<div class="vtop"><button class="iconbtn" data-act="vclose" aria-label="Chiudi">${I.x}</button><div class="vfuse"><i id="vf"></i></div><b class="vt" id="vt">60</b></div>
    <div class="vstage ${cls}" id="vs"><div class="vcontent" id="vcn">${inner}</div><div class="vslice"></div><div class="vmark">${watermark()}</div><div class="vlock">🔒</div><div class="vhint">Tieni premuto per ${d.kind === "video" ? "guardare" : "leggere"}</div></div>
    <div class="vbot"><button class="btn btn-block" data-act="vburn">💥 Fai esplodere adesso</button></div>`;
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
document.addEventListener("visibilitychange", () => { if (document.hidden) { veil(true); closeVault(); } else { veil(false); tick(); } });
addEventListener("blur", () => veil(true)); addEventListener("focus", () => veil(false)); addEventListener("pagehide", () => closeVault()); addEventListener("beforeprint", () => closeVault());
const capKey = e => e.key === "PrintScreen" || e.code === "PrintScreen" || ((e.metaKey || e.ctrlKey) && e.shiftKey && /^[sS345]$/.test(e.key)) || ((e.metaKey || e.ctrlKey) && /^[pP]$/.test(e.key));
addEventListener("keydown", e => { if (V.open && capKey(e)) { e.preventDefault(); burnNow("Tentativo di cattura: messaggio distrutto"); } });
addEventListener("keyup", e => { if (V.open && capKey(e)) burnNow("Tentativo di cattura: messaggio distrutto"); try { if (e.key === "PrintScreen" && navigator.clipboard) navigator.clipboard.writeText("").catch(() => {}); } catch (x) { /* non permesso */ } });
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

/* ===== privacy ===== */
const PRIVACY = `<div class="legal"><h2>Informativa sulla privacy</h2>
  <h3>Chi tratta i dati</h3><p>Myvikon S.r.l., P.IVA 02530810999, Via XX Settembre 3/5, 16121 Genova. Email: info@myvikon.it · PEC: myvikon@pec.it.</p>
  <h3>Quali dati</h3><p>Email, nome scelto, password (cifrata), data di iscrizione e ultimo accesso. I messaggi e gli allegati restano sui server solo fino all'esplosione: un minuto dopo l'apertura, oppure dopo 7 giorni se nessuno li apre. Poi vengono cancellati e non sono recuperabili.</p>
  <h3>Perché</h3><p>Per farti usare il servizio di messaggistica (esecuzione del contratto) e per la sicurezza del servizio. Nessuna pubblicità, nessuna profilazione, nessun servizio di terze parti nel browser: solo strumenti tecnici.</p>
  <h3>Chi può vederli</h3><p>Gli altri iscritti vedono solo il tuo nome, mai la tua email. L'assistenza vede nome, email e date di accesso, non il contenuto dei messaggi. I dati sono ospitati da Supabase (database e archivio) e il sito da GitHub Pages.</p>
  <h3>I tuoi diritti</h3><p>Puoi cambiare nome o eliminare l'account dal Profilo in qualsiasi momento: con l'account spariscono conversazioni e messaggi. Per accesso, rettifica, cancellazione o reclami scrivi a info@myvikon.it; puoi rivolgerti anche al Garante per la protezione dei dati personali.</p>
  <h3>Regole d'uso</h3><p>Niente minacce, molestie, materiale illecito o spam. L'assistenza può sospendere o eliminare gli account che violano queste regole. Lo schermo protetto riduce il rischio di catture ma non può impedire una foto fatta con un altro dispositivo.</p>
  <button class="btn btn-pri btn-block" style="margin-top:14px" data-act="sheetx">Ho capito</button></div>`;

/* ===== azioni ===== */
const authBusy = (el, on) => { el.disabled = on; };
const ACT = {
  amode: el => { S.auth = el.dataset.v; S.sent = ""; render(); },
  privacy: () => sheet(PRIVACY), sheetx: () => closeSheet(),
  login: async el => { const u = $("#se").value.trim(), p = $("#sp").value; if (!u || !p) return toast("Scrivi email e password", 1); authBusy(el, true);
    const { error } = await sb.auth.signInWithPassword({ email: u.includes("@") ? u.toLowerCase() : `${u.toLowerCase()}@${STAFF_DOMAIN}`, password: p }); if (error) { authBusy(el, false); return fail(error); }
    try { await loadMe(); } catch (e) { authBusy(el, false); return fail(e); } S.view = "chats"; render(); if (S.me && !S.me.blocked) loadChats().catch(() => {}); },
  signup: async el => { const n = $("#sn").value.trim(), e = $("#se").value.trim().toLowerCase(), p = $("#sp").value;
    if (n.length < 2) return toast("Scrivi il tuo nome", 1); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast("Email non valida", 1); if (p.length < 8) return toast("La password deve avere almeno 8 caratteri", 1); if (!$("#spr").checked) return toast("Per iscriverti accetta l'informativa sulla privacy", 1);
    authBusy(el, true); const { data, error } = await sb.auth.signUp({ email: e, password: p, options: { data: { name: n, privacy: true, app: "miccia" }, emailRedirectTo: location.origin + "/" } }); authBusy(el, false);
    if (error) return fail(error); if (data.user && data.user.identities && data.user.identities.length === 0) return toast("Questa email è già registrata: accedi", 1);
    if (data.session) { await loadMe(); S.view = "chats"; render(); loadChats().catch(() => {}); toast("Benvenuto, " + n + "!"); return; }
    S.sent = `Ti abbiamo mandato un link a <b>${esc(e)}</b>. Aprilo per attivare l'account, poi torna qui ed entra. Se non lo trovi guarda nello spam.`; render(); },
  forgot: async el => { const e = $("#se").value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast("Scrivi la tua email", 1); authBusy(el, true);
    const { error } = await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + "/" }); authBusy(el, false); if (error) return fail(error);
    S.sent = `Se <b>${esc(e)}</b> è registrata, riceverai un link per scegliere una nuova password.`; render(); },
  newpass: async el => { const p = $("#np").value; if (p.length < 8) return toast("La password deve avere almeno 8 caratteri", 1); authBusy(el, true); const { error } = await sb.auth.updateUser({ password: p }); authBusy(el, false); if (error) return fail(error);
    S.recovery = false; await loadMe(); S.view = "chats"; render(); toast("Password cambiata"); },
  mfa: async el => { const code = digits($("#lc").value); if (code.length !== 6) return toast("Il codice ha 6 cifre", 1); authBusy(el, true); const { data: f } = await sb.auth.mfa.listFactors(); const t = ((f && f.totp) || []).find(x => x.status === "verified");
    const { error } = t ? await sb.auth.mfa.challengeAndVerify({ factorId: t.id, code }) : { error: 1 }; if (error) { authBusy(el, false); return toast("Codice non valido o scaduto: usa quello nuovo", 1); } await loadMe(); S.view = "chats"; render(); loadChats().catch(() => {}); },
  logout: async () => { closeVault(); if (chan) { try { sb.removeChannel(chan); } catch (e) { /* già chiuso */ } chan = null; } await sb.auth.signOut(); Object.assign(S, { me: null, mfa: false, chats: [], msgs: [], unread: -1, view: "chats", auth: "login", sent: "", admin: null }); document.title = "Miccia"; render(); },
  mfastart: async () => { const { data: f } = await sb.auth.mfa.listFactors(); for (const x of ((f && f.all) || []).filter(x => x.status !== "verified")) await sb.auth.mfa.unenroll({ factorId: x.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Google Authenticator " + new Date().toLocaleDateString("it-IT"), issuer: "Miccia" }); if (error) return fail(error);
    $("#mfabox").innerHTML = `<ol class="how small"><li>Apri Google Authenticator e tocca +</li><li>Inquadra il codice QR</li><li>Scrivi qui il codice di 6 cifre</li></ol><div class="qr"><img src="${data.totp.qr_code}" alt="Codice QR"></div><p class="tiny muted" style="word-break:break-all;-webkit-user-select:text;user-select:text">Chiave: ${esc(data.totp.secret)}</p><div class="row"><input class="in grow" id="mfacode" inputmode="numeric" maxlength="7" placeholder="123456"><button class="btn btn-pri" data-act="mfaok" data-f="${data.id}">Conferma</button></div>`; },
  mfaok: async el => { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: el.dataset.f, code: digits($("#mfacode").value) }); if (error) return toast("Codice non valido: controlla l'ora del telefono", 1); toast("Google Authenticator attivo"); S.hasMfa = true; await loadMe(); render(); },
  go: el => go(el.dataset.v),
  open: async el => { const id = el.dataset.id, u = S.chats.find(c => c.other === id) || S.people.find(p => p.id === id) || (S.admin && S.admin.users.find(p => p.id === id)) || { name: id === S.me.help_id ? "Assistenza" : "…", is_help: id === S.me.help_id };
    await go("thread", { id, name: u.name, hue: u.hue, is_help: u.is_help, online: u.online }); },
  read: el => readMsg(el.dataset.id),
  unsend: async el => { if (!await ask({ title: "Ritirare il messaggio?", text: "Non è ancora stato aperto: sparirà senza che nessuno lo legga.", okText: "Ritira" })) return; await rpc("mi_burn", { p_msg: el.dataset.id }); await loadThread(); api("pulisci").catch(() => {}); },
  vclose: () => closeVault(), vburn: () => burnNow(),
  send: () => sendText(),
  attach: () => sheet(`<h2 style="margin-bottom:14px">Cosa vuoi mandare?</h2><div class="opts"><button data-act="pick" data-v="fmedia"><b>🖼️</b>Foto o video</button><button data-act="pick" data-v="fcam"><b>📷</b>Scatta</button><button data-act="pick" data-v="ffile"><b>📎</b>File</button></div><p class="tiny muted" style="margin:14px 0 0;text-align:center">Fino a 25 MB. Esplode un minuto dopo l'apertura.</p>`),
  pick: el => $("#" + el.dataset.v).click(),
  rec: () => startRec(), reccancel: () => stopRec(false), recsend: () => stopRec(true),
  psave: async () => { const n = $("#pn").value.trim(); await rpc("mi_profile", { p: { name: n, hue: +$("#ph").value } }); S.me.name = n; S.me.hue = +$("#ph").value; toast("Salvato"); },
  delme: async () => { if (!await ask({ title: "Eliminare il tuo account?", text: "Spariscono per sempre profilo, conversazioni e messaggi. Non si può annullare.", okText: "Elimina", danger: true })) return; await api("elimina_me"); await ACT.logout(); toast("Account eliminato"); },
  aren: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id), n = await ask({ title: "Nome dell'iscritto", input: true, value: u.name, okText: "Salva" }); if (!n) return; await rpc("mi_admin_save", { p_id: u.id, p: { name: n } }); if (u.id === S.me.id) S.me.name = n; await loadAdmin(); },
  ablock: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!u.blocked && !await ask({ title: `Sospendere ${u.name}?`, text: "Non potrà più entrare né scrivere. I suoi messaggi non ancora aperti vengono cancellati.", okText: "Sospendi", danger: true })) return; await rpc("mi_admin_save", { p_id: u.id, p: { blocked: !u.blocked } }); toast(u.blocked ? "Account riattivato" : "Account sospeso"); await loadAdmin(); },
  apass: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!await ask({ title: "Mandare la mail per la nuova password?", text: `Arriverà a <b>${esc(u.email)}</b> con un link per sceglierne una nuova.`, okText: "Manda" })) return; const { error } = await sb.auth.resetPasswordForEmail(u.email, { redirectTo: location.origin + "/" }); if (error) return fail(error); toast("Mail inviata"); },
  adel: async el => { const u = S.admin.users.find(x => x.id === el.dataset.id); if (!await ask({ title: `Eliminare ${u.name}?`, text: "Account, conversazioni e messaggi spariscono per sempre. Non si può annullare.", okText: "Elimina", danger: true })) return; await api("elimina_utente", { id: u.id }); toast("Iscritto eliminato"); await loadAdmin(); }
};
document.addEventListener("click", e => { const el = e.target.closest("[data-act]"); if (!el || el.disabled) return; const f = ACT[el.dataset.act]; if (f) { e.preventDefault(); Promise.resolve().then(() => f(el, e)).catch(fail); } });
document.addEventListener("submit", e => { e.preventDefault(); const b = $("button[data-act]", e.target); if (b && !b.disabled) b.click(); });
document.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && e.target.id === "tx" && matchMedia("(pointer:fine)").matches) { e.preventDefault(); sendText(); } if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".b.you")) { e.preventDefault(); readMsg(e.target.dataset.id); } if (e.key === "Escape") { if (V.open) closeVault(); else if (!$("#modal").hidden) closeSheet(); } });
let qT; document.addEventListener("input", e => {
  const t = e.target; if (t.id === "tx") fitTx();
  if (t.id === "pq") { S.q = t.value; clearTimeout(qT); qT = setTimeout(() => loadPeople().catch(fail), 220); }
  if (t.id === "aq") { S.aq = t.value; $("#alist").innerHTML = adminHtml(); }
  if (t.id === "ph" || t.id === "pn") { const a = $("#pav"); if (a) a.innerHTML = avatar({ name: $("#pn").value, hue: +$("#ph").value, is_help: S.me.is_help }, "lg"); }
});
document.addEventListener("change", e => { const t = e.target; if (t.id === "fmedia" || t.id === "fcam") picked(t, false); if (t.id === "ffile") picked(t, true); });

/* ===== avvio ===== */
sb.auth.onAuthStateChange((ev) => {
  if (ev === "PASSWORD_RECOVERY") { S.recovery = true; setTimeout(render, 0); }
  if (ev === "SIGNED_IN" && !S.me && !S.booting) setTimeout(async () => { try { await loadMe(); render(); if (S.me && !S.me.blocked && !S.recovery) loadChats().catch(() => {}); } catch (e) { /* si riprova all'accesso */ } }, 0);
  if (ev === "SIGNED_OUT" && S.me) { S.me = null; setTimeout(render, 0); }
});
(async function start() {
  S.booting = true; const h = new URLSearchParams(location.hash.replace(/^#/, "")); const linkErr = h.get("error_description");
  if (h.get("type") === "recovery") S.recovery = true;
  try { await loadMe(); } catch (e) { /* senza rete si vede comunque l'accesso */ }
  S.booting = false; if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  render(); if (linkErr) toast(errMsg(linkErr.replace(/\+/g, " ")), 1);
  if (S.me && !S.me.blocked && !S.recovery) loadChats().catch(() => {});
})();
