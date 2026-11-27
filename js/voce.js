"use strict";
/* Timbro · studio vocale privato
   Tutto è dietro l'accesso dello staff. Il motore vocale (ElevenLabs) si raggiunge solo dalla funzione server «voce»:
   la chiave non è mai nel browser. Una voce si clona solo con il consenso registrato a voce dalla persona. */
const SUPABASE_URL = "https://bttchebcnkbohqhiqyyf.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0dGNoZWJjbmtib2hxaGlxeXlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTM4NjcsImV4cCI6MjEwODkyOTg2N30.tylUqCS15Gxnlmpn8n1xG65tk4zGRJ2YqKQHg6cBOBM";
const STAFF_DOMAIN = "micioshop.app";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

/* ===== utilità ===== */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const digits = v => String(v ?? "").replace(/\D/g, "");
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const fmtDT = d => new Date(d).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const errMsg = e => { const m = (e && (e.message || e.error_description)) || String(e || ""); return /Failed to fetch|NetworkError|Load failed/i.test(m) ? "Connessione assente: controlla la rete e riprova" : m || "Qualcosa è andato storto"; };
let toastT; function toast(msg, err) { const t = $("#toast"); t.textContent = msg; t.className = "on" + (err ? " err" : ""); clearTimeout(toastT); toastT = setTimeout(() => t.className = "", err ? 5200 : 2600); }
const fail = e => toast(errMsg(e), 1);
const ok = r => { if (r.error) throw r.error; return r.data; };
const rpc = async (fn, args) => ok(await sb.rpc(fn, args || {}));
async function api(action, body) {
  const { data } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/voce`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + (data && data.session ? data.session.access_token : ""), "Content-Type": "application/json" }, body: JSON.stringify({ action, ...(body || {}) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || "Il servizio non risponde");
  return j;
}
function ask({ title, text, input, value, okText = "Conferma", danger }) {
  return new Promise(res => {
    const m = $("#modal"); m.hidden = false;
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${text ? `<p class="muted" style="margin-top:8px">${text}</p>` : ""}
      ${input ? `<input class="in" id="askv" value="${esc(value || "")}" maxlength="120" style="margin-top:12px">` : ""}
      <div class="row" style="margin-top:18px;justify-content:flex-end"><button class="btn btn-ghost" id="askno">Annulla</button><button class="btn ${danger ? "btn-bad" : "btn-pri"}" id="askok">${esc(okText)}</button></div></div>`;
    const done = v => { m.hidden = true; m.innerHTML = ""; res(v); };
    $("#askno").onclick = () => done(null); m.onclick = e => { if (e.target === m) done(null); };
    $("#askok").onclick = () => done(input ? $("#askv").value.trim() : true);
    if (input) { const i = $("#askv"); i.focus(); i.select(); i.onkeydown = e => { if (e.key === "Enter") $("#askok").click(); }; } else $("#askok").focus();
  });
}
const hue = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const avatar = id => { const h = hue(id); return `style="--c1:hsl(${h} 90% 65%);background:radial-gradient(circle at 30% 25%,hsl(${h} 100% 82%),hsl(${h} 85% 60%) 45%,hsl(${(h + 70) % 360} 90% 60%))"`; };
const ICON = {
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="#fff"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  dl: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/></svg>',
  bin: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
  pen: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
};

/* ===== audio: microfono, WAV, qualità ===== */
const AC = window.AudioContext || window.webkitAudioContext;
const Mic = {
  stream: null, ctx: null, an: null, node: null, chunks: [], on: false, buf: null,
  async open() {
    if (this.ctx) { if (this.ctx.state === "suspended") await this.ctx.resume(); return; }
    if (!navigator.mediaDevices || !AC) throw new Error("Questo browser non permette di registrare: prova con Chrome o Safari aggiornati");
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { throw new Error(e && e.name === "NotAllowedError" ? "Microfono bloccato: consenti l'uso del microfono nelle impostazioni del browser e riprova" : "Non trovo un microfono collegato"); }
    this.ctx = new AC();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 1024; src.connect(this.an); this.buf = new Float32Array(this.an.fftSize);
    const code = 'class C extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor("cap",C)';
    const u = URL.createObjectURL(new Blob([code], { type: "application/javascript" }));
    await this.ctx.audioWorklet.addModule(u); URL.revokeObjectURL(u);
    this.node = new AudioWorkletNode(this.ctx, "cap");
    this.node.port.onmessage = e => { if (this.on) this.chunks.push(e.data); };
    const mute = this.ctx.createGain(); mute.gain.value = 0;
    src.connect(this.node); this.node.connect(mute); mute.connect(this.ctx.destination);
  },
  start() { this.chunks = []; this.on = true; this.t0 = performance.now(); },
  stop() { this.on = false; const n = this.chunks.reduce((s, c) => s + c.length, 0), out = new Float32Array(n); let o = 0; for (const c of this.chunks) { out.set(c, o); o += c.length; } this.chunks = []; return { pcm: out, rate: this.ctx.sampleRate }; },
  level() { if (!this.an) return 0; this.an.getFloatTimeDomainData(this.buf); let s = 0; for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i]; return Math.sqrt(s / this.buf.length); },
  close() { this.on = false; if (this.stream) this.stream.getTracks().forEach(t => t.stop()); if (this.ctx) this.ctx.close().catch(() => {}); this.stream = this.ctx = this.an = this.node = null; }
};
function wavBlob(pcm, rate) {
  const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([b], { type: "audio/wav" });
}
/* controllo di qualità: durata, volume, distorsione, rumore di fondo */
function analyze(pcm, rate, minSec) {
  const dur = pcm.length / rate, fr = Math.floor(rate * 0.03), lv = []; let clip = 0;
  for (let i = 0; i + fr <= pcm.length; i += fr) { let s = 0; for (let j = i; j < i + fr; j++) { const x = pcm[j]; s += x * x; if (x > 0.985 || x < -0.985) clip++; } lv.push(Math.sqrt(s / fr)); }
  lv.sort((a, b) => a - b);
  const noise = lv[Math.floor(lv.length * 0.1)] || 0, speech = lv[Math.floor(lv.length * 0.9)] || 0, snr = 20 * Math.log10((speech + 1e-6) / (noise + 1e-6)), clipPct = clip / Math.max(1, pcm.length) * 100;
  let verdict = "ok", msg = "Registrazione buona";
  if (dur < minSec) { verdict = "bad"; msg = `Troppo corta: servono almeno ${minSec} secondi`; }
  else if (speech < 0.0015) { verdict = "bad"; msg = "Non si sente nulla: controlla il microfono e riprova"; }
  else if (clipPct > 0.4) { verdict = "warn"; msg = "La voce distorce: allontana un po' il telefono"; }
  else if (snr < 10) { verdict = "warn"; msg = "Si sente un po' di rumore di fondo: va bene lo stesso, ma in silenzio viene meglio"; }
  else if (speech < 0.02) msg = "Registrazione pulita (volume regolato in automatico)";
  return { dur, verdict, msg };
}
/* il volume non conta: si porta la voce a un livello uniforme senza toccare il timbro (guadagno massimo ×30) */
function levelUp(pcm) {
  let peak = 0; for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; }
  const g = peak > 0 ? Math.min(30, 0.89 / peak) : 1;
  if (g > 1.05) for (let i = 0; i < pcm.length; i++) pcm[i] *= g;
  return pcm;
}
/* sfera animata che reagisce al suono */
let levelSource = null;
function orb(canvas) {
  const c = canvas.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1); let lv = 0, t = Math.random() * 10;
  (function frame() {
    if (!canvas.isConnected) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); t += 0.016;
    const target = Math.min(1, (Mic.on ? Mic.level() * 6 : levelSource ? levelSource() : 0)); lv += (target - lv) * 0.22;
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.27;
    for (let k = 2; k >= 0; k--) {
      const rr = R * (1 + k * 0.17 + lv * (0.22 + k * 0.24)); c.beginPath();
      for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2, n = Math.sin(a * 3 + t * 1.2 + k) * 0.045 + Math.sin(a * 5 - t * 0.9 + k * 2) * 0.03 * (1 + lv * 4) + Math.sin(a * 9 + t * 2.4) * 0.018 * lv * 6, r = rr * (1 + n); c[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      c.closePath();
      const g = c.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, rr * 1.15); g.addColorStop(0, "#c9bcff"); g.addColorStop(0.4, "#7c5cff"); g.addColorStop(0.75, "#ff5e7a"); g.addColorStop(1, "#ffb347");
      c.globalAlpha = k === 0 ? 1 : 0.24 - k * 0.07; c.fillStyle = g; c.fill();
    }
    c.globalAlpha = 1; requestAnimationFrame(frame);
  })();
}
/* lettore con forma d'onda */
let decodeCtx = null, playing = null; const blobCache = new Map();
async function fetchPath(path) {
  if (blobCache.has(path)) return blobCache.get(path);
  const s = ok(await sb.storage.from("voci").createSignedUrl(path, 3600));
  const r = await fetch(s.signedUrl); if (!r.ok) throw new Error("Audio non trovato");
  const b = await r.blob(); blobCache.set(path, b); return b;
}
async function mountPlayer(el, src, opt = {}) {
  el.innerHTML = `<div class="player"><span class="spin"></span><span class="small muted">Carico l'audio…</span><span></span></div>`;
  let blob; try { blob = src instanceof Blob ? src : await fetchPath(src); } catch (e) { el.innerHTML = `<div class="note bad">${esc(errMsg(e))}</div>`; return null; }
  const N = 56; let peaks = new Array(N).fill(0.3);
  try { decodeCtx = decodeCtx || new AC(); const ab = await decodeCtx.decodeAudioData(await blob.arrayBuffer()), d = ab.getChannelData(0), st = Math.floor(d.length / N) || 1;
    peaks = peaks.map((_, i) => { let m = 0; for (let j = i * st; j < (i + 1) * st && j < d.length; j += 16) m = Math.max(m, Math.abs(d[j])); return m; }); const mx = Math.max(...peaks, 0.01); peaks = peaks.map(p => Math.max(0.08, p / mx)); } catch (e) { /* formato non decodificabile: si sente lo stesso */ }
  const url = URL.createObjectURL(blob), audio = new Audio(url);
  el.innerHTML = `<div class="player"><button class="pp" type="button" aria-label="Ascolta">${ICON.play}</button><div class="wave" role="slider" aria-label="Posizione" tabindex="0">${peaks.map(p => `<i style="height:${Math.round(p * 100)}%"></i>`).join("")}</div><span class="t">0:00</span></div>`;
  const pp = $(".pp", el), bars = $$(".wave i", el), tt = $(".t", el);
  const paint = () => { const k = audio.duration ? audio.currentTime / audio.duration : 0; bars.forEach((b, i) => b.classList.toggle("p", i / N < k)); tt.textContent = mmss(audio.currentTime) + " / " + mmss(audio.duration || 0); };
  audio.onloadedmetadata = paint; audio.ontimeupdate = paint;
  audio.onplay = () => { if (playing && playing !== audio) playing.pause(); playing = audio; pp.innerHTML = ICON.pause; levelSource = () => audio.paused ? 0 : (peaks[Math.floor((audio.currentTime / (audio.duration || 1)) * N)] || 0) * 0.55; };
  audio.onpause = audio.onended = () => { pp.innerHTML = ICON.play; if (audio.ended) { audio.currentTime = 0; paint(); } };
  pp.onclick = () => audio.paused ? audio.play().catch(() => {}) : audio.pause();
  $(".wave", el).onclick = e => { const r = e.currentTarget.getBoundingClientRect(); if (audio.duration) { audio.currentTime = (e.clientX - r.left) / r.width * audio.duration; paint(); } };
  if (opt.autoplay) audio.play().catch(() => {});
  return { audio, blob };
}
function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || "audio"; document.body.appendChild(a); a.click(); a.remove(); }

/* ===== stato e accesso ===== */
const S = { me: null, mfa: false, voices: [], conn: null };
async function loadMe() {
  const { data: { session } } = await sb.auth.getSession(); S.me = null; S.mfa = false;
  if (!session) return;
  const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (a && a.nextLevel === "aal2" && a.currentLevel !== "aal2") { S.mfa = true; return; }
  const p = ok(await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle());
  if (p && p.active && ["tecnico", "titolare"].includes(p.role)) { S.me = p; S.aal2 = !!a && a.currentLevel === "aal2"; } else await sb.auth.signOut();
}
const vLogin = () => `<div class="login"><div class="box"><div class="orbwrap"><canvas data-orb></canvas></div><h1>Timbro</h1><p class="muted">Il tuo studio vocale privato</p>
  ${S.mfa ? `<form id="mfaf"><label class="f"><span>Codice di Google Authenticator</span><input class="in" id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" required></label>
      <button class="btn btn-pri btn-block" data-act="mfa">Entra</button><p class="small" style="text-align:center;margin-top:12px"><button type="button" class="lnk" data-act="logout">Cambia account</button></p></form>`
    : `<form id="loginf"><label class="f"><span>Nome utente</span><input class="in" id="lu" autocomplete="username" autocapitalize="off" spellcheck="false" required></label>
      <label class="f"><span>Password</span><input class="in" id="lp" type="password" autocomplete="current-password" required></label>
      <button class="btn btn-pri btn-block" data-act="login">Entra</button></form>`}
  <p class="tiny muted" style="margin-top:18px">Accesso riservato. Nessuna voce viene clonata senza il consenso della persona.</p></div></div>`;

/* ===== struttura ===== */
const NAV = [["", "Voci", '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-4 3.5-6 7-6s6.2 2 7 6"/>'], ["studio", "Studio", '<path d="M4 12h2M8 7v10M12 4v16M16 8v8M20 11v2"/>'],
  ["archivio", "Archivio", '<rect x="4" y="5" width="16" height="4" rx="1.5"/><path d="M6 9v10h12V9M10 13h4"/>'], ["impostazioni", "Altro", '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>']];
const shell = (page, inner) => `<div class="shell"><nav class="nav" aria-label="Menu"><a class="brand" href="#/"><i></i>Timbro</a>
    <svg width="0" height="0" style="position:absolute"><defs><linearGradient id="navg" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#b9a4ff"/><stop offset="1" stop-color="#ff5e7a"/></linearGradient></defs></svg>
    ${NAV.map(([k, l, d]) => `<a href="#/${k}" class="${page === k ? "on" : ""}" ${page === k ? 'aria-current="page"' : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${l}</a>`).join("")}</nav>
  <div class="page"><div class="top"><a class="brand" href="#/"><i></i>Timbro</a></div>${inner}</div></div>`;
const route = () => { const p = location.hash.replace(/^#\/?/, "").split("/"); return { page: p[0] || "", arg: p[1] || "" }; };
async function loadVoices() { S.voices = ok(await sb.from("voices").select("*").neq("status", "eliminata").order("created_at")); return S.voices; }
const ready = () => S.voices.filter(v => v.status === "pronta");
const consentBadge = v => v.is_mine && !v.consent_path ? "" : v.consent_verified === true ? `<span class="badge ok">✓ consenso verificato</span>` : v.consent_path ? `<span class="badge warn">consenso da riascoltare</span>` : `<span class="badge bad">senza consenso</span>`;

/* ===== VOCI ===== */
async function vVoci() {
  await loadVoices();
  const st = { bozza: ["Da completare", "warn"], in_clonazione: ["In preparazione…", "warn"], pronta: ["Pronta", "ok"], errore: ["Da rifare", "bad"] };
  return `<h1>Le tue voci</h1><p class="muted" style="margin:6px 0 18px">Ogni voce nasce da una registrazione guidata e dal consenso letto a voce dalla persona.</p>
    ${!S.aal2 ? `<div class="note warn">Proteggi lo studio con il codice di Google Authenticator: <a href="#/impostazioni">attivalo in Altro</a>.</div>` : ""}
    <div class="grid">${S.voices.map(v => `<div class="card voice"><div class="row" style="justify-content:space-between"><div class="av" ${avatar(v.id)}></div><span class="badge ${st[v.status][1]}">${st[v.status][0]}</span></div>
        <div><h3>${esc(v.name)}</h3><div class="small muted">${v.is_mine ? "La mia voce" : "Voce di " + esc(v.person_name)}${v.sample_seconds ? ` · ${mmss(v.sample_seconds)} registrati` : ""}</div></div>
        <div>${consentBadge(v)}</div>${v.status === "errore" && v.error ? `<p class="small bad" style="margin:0">${esc(v.error)}</p>` : ""}
        <div class="acts">${v.status === "pronta" ? `<a class="btn btn-pri btn-sm" href="#/studio/${v.id}">Apri lo studio</a>` : `<a class="btn btn-pri btn-sm" href="#/nuova/${v.id}">${v.status === "bozza" ? "Continua" : "Registra di nuovo"}</a>`}
          ${v.consent_path ? `<button class="btn btn-sm" data-act="consenso" data-id="${v.id}">Ascolta il consenso</button>` : ""}
          <button class="btn btn-sm iconbtn" data-act="rinomina" data-id="${v.id}" aria-label="Rinomina">${ICON.pen}</button><button class="btn btn-sm iconbtn btn-bad" data-act="elimina" data-id="${v.id}" aria-label="Elimina la voce">${ICON.bin}</button></div>
        <div data-slot="c${v.id}"></div></div>`).join("")}
      <a class="card voice new" href="#/nuova"><div><div class="plus">+</div><b>Nuova voce</b><div class="small muted">Registrazione guidata, circa 5 minuti</div></div></a></div>`;
}

/* ===== NUOVA VOCE (procedura guidata) ===== */
/* prima si parla liberamente (più naturale), poi qualche lettura facoltativa per dare varietà di toni */
const PASSI = [
  { t: "Presentati", libero: true, spunti: ["Come ti chiami e di dove sei", "Che lavoro fai e come ci sei arrivato", "Cosa ti piace fare nel tempo libero"] },
  { t: "Una giornata tipo", libero: true, spunti: ["A che ora ti svegli e cosa fai per prima cosa", "Il lavoro, gli impegni, le persone che senti", "Come passi la sera e cosa ti fa finire bene la giornata"] },
  { t: "Un bel ricordo", libero: true, spunti: ["Un viaggio, una festa o una giornata speciale", "Dov'eri, con chi, cosa è successo", "Perché te lo ricordi ancora"] },
  { t: "Di quello che vuoi", libero: true, spunti: ["Qualsiasi argomento: lavoro, sport, una notizia, un'idea", "Puoi saltare da un discorso all'altro", "Parla con il tuo ritmo di sempre, anche con le pause"] },
  { t: "Racconto", testo: "Quella mattina il porto era ancora addormentato. Le barche dondolavano piano e l'aria sapeva di sale e di pane appena sfornato. Un vecchio pescatore sistemava le reti senza alzare lo sguardo, come se il mare gli avesse già raccontato tutto quello che c'era da sapere." },
  { t: "Domande e pause", testo: "Ti sei mai chiesto perché certe voci si ricordano per sempre? Sarà il timbro, il ritmo, oppure quel modo particolare di fare una pausa... proprio prima della parola giusta? Io credo che dipenda da una cosa sola: da quanto chi parla crede davvero in quello che dice." },
  { t: "Numeri e nomi", testo: "L'appuntamento è per giovedì ventisei novembre, alle diciassette e trenta, in via Garibaldi quarantadue, al terzo piano. Ricordati di portare due copie del documento, il codice numero ottomilacinquecentoventi e di chiamare la signora Bianchi, oppure il dottor Ferrari, entro le dodici." }
];
const W = { step: 0, voice: null, name: "", person: "", mine: true, consent: null, takes: [], idx: 0, log: [], demo: null, error: null, done: false };
const resetW = () => Object.assign(W, { step: 0, voice: null, name: "", person: "", mine: true, consent: null, takes: [], idx: 0, log: [], demo: null, error: null, done: false, busy: false });
const takeSecs = () => W.takes.reduce((s, t) => s + (t ? t.q.dur : 0), 0);
async function vNuova(arg) {
  if (arg && (!W.voice || W.voice.id !== arg)) { resetW(); const v = ok(await sb.from("voices").select("*").eq("id", arg).maybeSingle()); if (!v || v.status === "eliminata") { location.hash = "#/"; return ""; } W.voice = v; W.name = v.name; W.person = v.person_name; W.mine = v.is_mine; W.step = v.is_mine ? 2 : 1; }
  const head = `<p class="small"><a href="#/" data-act="wexit">← Voci</a></p><div class="steps">${[0, 1, 2, 3].map(i => `<i class="${i <= W.step ? "on" : ""}"></i>`).join("")}</div>`;
  const recUI = (kind, has, free) => `<div class="orbwrap"><canvas data-orb></canvas><button class="orbbtn" type="button" data-act="rec" data-kind="${kind}" aria-label="Registra">${ICON.mic}</button></div>
    <div class="timer" id="timer">0:00</div><div class="meter"><i id="meter"></i></div><p class="small muted" style="text-align:center;margin-top:8px" id="rechint">${has ? "Tocca per registrare di nuovo" : free ? "Tocca la sfera e parla come se lo raccontassi a un amico" : "Tocca la sfera e leggi il testo ad alta voce"}</p>`;
  if (W.step === 0) return head + `<h1>Nuova voce</h1><p class="muted" style="margin:6px 0 16px">Per la tua voce basta parlare qualche minuto. Per la voce di un'altra persona serve anche il suo consenso detto a voce.</p>
    <div class="card"><div class="seg" style="margin-bottom:16px"><button type="button" class="${W.mine ? "on" : ""}" data-act="wmine" data-v="1">È la mia voce</button><button type="button" class="${W.mine ? "" : "on"}" data-act="wmine" data-v="0">Di un'altra persona</button></div>
      ${W.mine ? "" : `<label class="f"><span>Nome e cognome della persona</span><input class="in" id="w_person" value="${esc(W.person)}" maxlength="80" autocomplete="off" placeholder="Come lo pronuncerà nella frase di consenso"></label>`}
      <label class="f"><span>Nome della voce nell'app</span><input class="in" id="w_name" value="${esc(W.name)}" maxlength="60" placeholder="${W.mine ? "Per esempio: La mia voce" : "Per esempio: Voce di Luca"}"></label>
      ${W.mine ? "" : `<div class="note warn">Registra solo persone presenti e d'accordo. Clonare la voce di qualcuno senza il suo consenso è vietato: l'app controlla che la frase di consenso si senta davvero nella registrazione.</div>`}
      <button class="btn btn-pri btn-block" data-act="wstart">Avanti</button></div>
    <div class="note" style="margin-top:14px"><b>Per un risultato fedele:</b> stanza silenziosa, telefono a 15–20 cm dalla bocca, voce naturale. Le cuffie con microfono vanno benissimo.</div>`;
  if (W.step === 1) return head + `<h1>Il consenso</h1><p class="muted" style="margin:6px 0 4px">${W.mine ? "Leggi" : esc(W.person.split(" ")[0]) + " deve leggere"} questa frase ad alta voce. Resta registrata insieme alla voce.</p>
    <div class="prompter"><small>Frase di consenso</small>${esc(W.voice.consent_text)}</div>
    ${recUI("consent", !!W.consent)}
    ${W.consent ? `<div class="card" style="margin-top:14px"><div data-slot="consent"></div><p class="small ${W.consent.q.verdict === "ok" ? "ok" : W.consent.q.verdict === "bad" ? "bad" : "warnc"}" style="margin:10px 0 0">${esc(W.consent.q.msg)}</p></div>` : ""}
    <button class="btn btn-pri btn-block" style="margin-top:16px" data-act="wnext" ${W.consent && W.consent.q.verdict !== "bad" ? "" : "disabled"}>Avanti</button>`;
  if (W.step === 2) { const secs = takeSecs(), p = PASSI[W.idx], cur = W.takes[W.idx], n = W.takes.filter(Boolean).length;
    return head + `<h1>Parliamo un po'</h1><p class="muted" style="margin:6px 0 4px">Niente da imparare: rispondi con calma, come viene. Più parli, più la voce sarà fedele: l'ideale sono <b>almeno 2 minuti</b> in tutto. Le letture in fondo sono facoltative.</p>
    <div class="row" style="align-items:center;gap:18px;margin:10px 0"><div class="ring" style="--p:${Math.min(100, secs / 120 * 100)}"><b>${mmss(secs)}<small>di 2:00</small></b></div>
      <div class="takes" style="flex:1;min-width:210px;margin:0">${PASSI.map((x, i) => `<button type="button" class="take ${i === W.idx ? "on" : ""} ${W.takes[i] ? "done" : ""}" data-act="wpick" data-i="${i}"><i class="n">${W.takes[i] ? "✓" : i + 1}</i><span>${x.t}${x.libero ? "" : ` <small class="muted">· lettura</small>`}</span>${W.takes[i] ? `<small class="muted">${mmss(W.takes[i].q.dur)}</small>` : ""}</button>`).join("")}</div></div>
    ${p.libero ? `<div class="prompter"><small>${W.idx + 1} di ${PASSI.length} · parla liberamente</small>${esc(p.t)}<ul class="spunti">${p.spunti.map(x => `<li>${esc(x)}</li>`).join("")}</ul><span class="small muted">Non serve seguire l'ordine: sono solo spunti. Da 30 secondi a 2 minuti.</span></div>`
      : `<div class="prompter"><small>${W.idx + 1} di ${PASSI.length} · lettura facoltativa · ${esc(p.t)}</small>${esc(p.testo)}</div>`}
    ${recUI("take", !!cur, p.libero)}
    ${cur ? `<div class="card" style="margin-top:14px"><div data-slot="take"></div><p class="small ${cur.q.verdict === "ok" ? "ok" : cur.q.verdict === "bad" ? "bad" : "warnc"}" style="margin:10px 0 0">${esc(cur.q.msg)}</p></div>` : ""}
    <div class="row" style="margin-top:16px"><button class="btn" style="flex:1" data-act="wback">Indietro</button><button class="btn btn-pri" style="flex:2" data-act="wnext" ${secs >= 45 && n >= 2 ? "" : "disabled"}>${secs >= 45 && n >= 2 ? "Crea la voce" : "Servono almeno 2 registrazioni"}</button></div>
    ${secs >= 45 && secs < 110 ? `<p class="small muted" style="text-align:center;margin-top:8px">Puoi già creare la voce, ma con un po' più di voce viene meglio.</p>` : ""}`; }
  return head + `<h1>${W.done ? "La voce è pronta" : W.error ? "Qualcosa non è andato" : "Sto creando la voce…"}</h1>
    <div class="orbwrap" style="margin-top:10px"><canvas data-orb></canvas></div>
    ${W.done ? "" : `<div class="progress"><i style="width:${W.pct || 4}%"></i></div>`}
    <ul class="small muted" style="padding-left:18px">${W.log.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
    ${W.error ? `<div class="note bad">${esc(W.error)}</div><div class="row"><button class="btn" style="flex:1" data-act="wredo">${/consenso/i.test(W.error) ? "Rifai il consenso" : "Torna alle registrazioni"}</button><button class="btn btn-pri" style="flex:1" data-act="wretry">Riprova</button></div>` : ""}
    ${W.done ? `<div class="card result"><p style="margin-bottom:10px"><b>Ascolta: è la voce di ${esc(W.person.split(" ")[0])}, generata.</b></p><div data-slot="demo"></div>${W.demoErr ? `<p class="small warnc">${esc(W.demoErr)}</p>` : ""}</div>
      <a class="btn btn-pri btn-block" style="margin-top:16px" href="#/studio/${W.voice.id}">Apri lo studio</a>` : ""}`;
}
async function createVoice() {
  W.step = 3; W.error = null; W.log = []; W.pct = 4; W.busy = true; paint();
  const step = (t, pct) => { W.log.push(t); W.pct = pct; paint(); };
  try {
    const id = W.voice.id, ts = Date.now().toString(36), takes = W.takes.filter(Boolean), up = async (path, blob) => { const r = await sb.storage.from("voci").upload(path, blob, { contentType: "audio/wav" }); if (r.error) throw r.error; return path; };
    if (W.consent) step("Carico la registrazione del consenso", 10);
    const cpath = W.consent ? await up(`v/${id}/consenso-${ts}.wav`, W.consent.blob) : null, paths = [];
    for (let i = 0; i < takes.length; i++) { step(`Carico la registrazione ${i + 1} di ${takes.length}`, 12 + Math.round((i + 1) / takes.length * 38)); paths.push(await up(`v/${id}/lettura-${i + 1}-${ts}.wav`, takes[i].blob)); }
    await rpc("voce_set_audio", { p_voice: id, p_consent: cpath, p_samples: paths, p_seconds: Math.round(takeSecs()) });
    step(W.consent ? "Controllo il consenso e creo la voce (può volerci un minuto)" : "Creo la voce (può volerci un minuto)", 62);
    await api("clona", { voice_id: id });
    step("Preparo un primo ascolto", 88);
    W.demoErr = null;
    try { W.demo = await api("parla", { voice_id: id, title: "Primo ascolto", text: `Ciao! Sono la voce digitale di ${W.person.split(" ")[0]}. Da adesso posso leggere qualsiasi testo, oppure ripetere quello che dici tu, con questo timbro. Che te ne pare?` }); }
    catch (e) { W.demo = null; W.demoErr = "La voce è pronta, ma il primo ascolto non è riuscito: " + errMsg(e); }
    W.done = true; W.demoFresh = true; W.busy = false; W.pct = 100; W.log.push("Fatto"); paint();
  } catch (e) { W.error = errMsg(e); W.busy = false; paint(); }
}

/* ===== STUDIO ===== */
const PRESET = { naturale: ["Naturale", { stability: 0.5, similarity_boost: 0.8, style: 0, speed: 1 }], espressiva: ["Espressiva", { stability: 0.3, similarity_boost: 0.8, style: 0.35, speed: 1 }], narratore: ["Narratore", { stability: 0.72, similarity_boost: 0.85, style: 0.1, speed: 0.95 }] };
const MODELLI = { eleven_multilingual_v2: "Fedele (consigliato)", eleven_v3: "Espressivo (più recitato)", eleven_flash_v2_5: "Veloce (consuma la metà)" };
const St = { voice: null, mode: "scrivi", text: sessionStorage.getItem("tb_testo") || "", preset: "naturale", set: { ...PRESET.naturale[1] }, model: "eleven_multilingual_v2", result: null, src: null, busy: false, clean: false, recent: [] };
async function vStudio(arg) {
  await loadVoices(); const rs = ready();
  if (!rs.length) return `<h1>Studio</h1><div class="card empty" style="margin-top:16px"><div class="orbwrap" style="width:160px;height:160px"><canvas data-orb></canvas></div><p>Non c'è ancora nessuna voce pronta.</p><a class="btn btn-pri" href="#/nuova">Crea la prima voce</a></div>`;
  const v = rs.find(x => x.id === arg) || rs.find(x => x.id === St.voice) || rs[0];
  if (St.voice !== v.id) { St.voice = v.id; St.result = null; St.src = null; const s = v.settings || {}; if (s.set) { St.set = { ...PRESET.naturale[1], ...s.set }; St.preset = s.preset || ""; St.model = MODELLI[s.model] ? s.model : St.model; } }
  St.recent = ok(await sb.from("voice_clips").select("id,title,kind,audio_path,created_at").eq("voice_id", v.id).order("created_at", { ascending: false }).limit(4));
  const sl = (k, l, min, max, step, hint) => `<label class="sl"><span>${l}</span><output id="o_${k}">${Number(St.set[k]).toFixed(2)}</output><input type="range" min="${min}" max="${max}" step="${step}" value="${St.set[k]}" data-set="${k}"><small>${hint}</small></label>`;
  return `<h1>Studio</h1>
    <div class="voicepick" style="margin-top:14px">${rs.map(x => `<button type="button" class="vp ${x.id === v.id ? "on" : ""}" data-act="svoice" data-id="${x.id}"><i ${avatar(x.id)}></i>${esc(x.name)}</button>`).join("")}</div>
    <div style="text-align:center;margin:6px 0 14px"><div class="seg"><button type="button" class="${St.mode === "scrivi" ? "on" : ""}" data-act="smode" data-v="scrivi">Scrivi</button><button type="button" class="${St.mode === "parla" ? "on" : ""}" data-act="smode" data-v="parla">Parla</button></div></div>
    ${St.mode === "scrivi" ? `<div class="card"><label class="sr" for="s_text">Testo da far leggere</label><textarea class="in" id="s_text" rows="7" maxlength="5000" placeholder="Scrivi o incolla il testo: ${esc(v.name)} lo leggerà per te.">${esc(St.text)}</textarea>
        <div class="row" style="justify-content:space-between;margin:8px 0 12px"><div class="chips">${Object.entries(PRESET).map(([k, p]) => `<button type="button" class="chip ${St.preset === k ? "on" : ""}" data-act="spreset" data-v="${k}">${p[0]}</button>`).join("")}</div><span class="small muted count" id="s_count">${St.text.length} / 5000</span></div>
        <details class="adv"><summary>Regolazioni</summary>
          ${sl("stability", "Stabilità", 0, 1, 0.01, "Bassa: più emozione e variazione. Alta: più uniforme.")}${sl("similarity_boost", "Somiglianza", 0, 1, 0.01, "Quanto deve restare vicina alla voce registrata.")}
          ${sl("style", "Enfasi", 0, 1, 0.01, "Accentua lo stile di chi parla. A zero è più naturale.")}${sl("speed", "Velocità", 0.7, 1.2, 0.01, "1.00 è la velocità normale.")}
          <label class="f"><span>Motore</span><select class="in" id="s_model">${Object.entries(MODELLI).map(([k, l]) => `<option value="${k}" ${St.model === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></details>
        <button class="btn btn-pri btn-block" data-act="sgen" ${St.busy ? "disabled" : ""}>${St.busy ? `<span class="spin"></span> Genero la voce…` : "Genera la voce"}</button></div>`
      : `<div class="card" style="text-align:center"><p class="muted">Parla tu: intonazione e pause restano le tue, il timbro diventa quello di <b>${esc(v.name)}</b>.</p>
        <div class="orbwrap"><canvas data-orb></canvas><button class="orbbtn" type="button" data-act="rec" data-kind="parla" aria-label="Registra">${ICON.mic}</button></div>
        <div class="timer" id="timer">${St.src ? mmss(St.src.q.dur) : "0:00"}</div><div class="meter"><i id="meter"></i></div><p class="small muted" id="rechint" style="margin-top:8px">${St.src ? "Tocca per registrare di nuovo" : "Tocca la sfera e parla (fino a 2 minuti)"}</p>
        ${St.src ? `<div style="text-align:left;margin-top:12px"><p class="small muted" style="margin-bottom:6px">La tua registrazione</p><div data-slot="src"></div>${St.src.q.verdict !== "ok" ? `<p class="small ${St.src.q.verdict === "bad" ? "bad" : "warnc"}" style="margin-top:8px">${esc(St.src.q.msg)}</p>` : ""}
          <label class="row small" style="margin:12px 0;gap:8px"><input type="checkbox" id="s_clean" ${St.clean ? "checked" : ""}> Togli il rumore di fondo</label>
          <button class="btn btn-pri btn-block" data-act="sconv" ${St.busy || St.src.q.verdict === "bad" ? "disabled" : ""}>${St.busy ? `<span class="spin"></span> Trasformo…` : `Trasforma nella voce di ${esc(v.name)}`}</button></div>` : ""}</div>`}
    ${St.result ? `<div class="card result" style="margin-top:14px"><div class="h row" style="justify-content:space-between;margin-bottom:10px"><b>${esc(St.result.title)}</b><div class="row"><button class="btn btn-sm iconbtn" data-act="cdl" data-path="${esc(St.result.audio_path)}" data-name="${esc(v.name + " - " + St.result.title)}" aria-label="Scarica">${ICON.dl}</button></div></div><div data-slot="result"></div></div>` : ""}
    ${St.recent.length ? `<h2 style="margin:22px 0 10px">Ultimi audio di ${esc(v.name)}</h2>${St.recent.map(c => clipCard(c, v.name)).join("")}<p class="small"><a href="#/archivio">Tutto l'archivio →</a></p>` : ""}`;
}
const clipCard = (c, vname) => `<div class="card clip" data-clip="${c.id}"><div class="h"><div><b>${esc(c.title || "Senza titolo")}</b><span class="small muted">${esc(vname || "")} · ${c.kind === "tts" ? "da testo" : "da parlato"} · ${fmtDT(c.created_at)}</span></div>
    <div class="acts"><button class="btn btn-sm iconbtn" data-act="cplay" data-path="${esc(c.audio_path)}" aria-label="Ascolta">${ICON.play.replace("<svg", '<svg width="18" height="18" fill="currentColor"')}</button>
      <button class="btn btn-sm iconbtn" data-act="cdl" data-path="${esc(c.audio_path)}" data-name="${esc((vname || "voce") + " - " + (c.title || "audio"))}" aria-label="Scarica">${ICON.dl}</button>
      <button class="btn btn-sm iconbtn" data-act="cren" data-id="${c.id}" data-t="${esc(c.title || "")}" aria-label="Rinomina">${ICON.pen}</button>
      <button class="btn btn-sm iconbtn btn-bad" data-act="cdel" data-id="${c.id}" aria-label="Elimina">${ICON.bin}</button></div></div><div data-slot="p${c.id}"></div></div>`;

/* ===== ARCHIVIO ===== */
async function vArchivio() {
  const rows = ok(await sb.from("voice_clips").select("id,title,kind,audio_path,created_at,chars,voices(name)").order("created_at", { ascending: false }).limit(150));
  return `<h1>Archivio</h1><p class="muted" style="margin:6px 0 16px">Tutti gli audio generati. Restano privati: si ascoltano solo da qui.</p>
    ${rows.length ? rows.map(c => clipCard(c, c.voices && c.voices.name)).join("") : `<div class="card empty">Ancora nessun audio. Vai nello <a href="#/studio">Studio</a> e genera il primo.</div>`}`;
}

/* ===== ALTRO (collegamento, sicurezza, account) ===== */
async function vImpostazioni() {
  const { data: f } = await sb.auth.mfa.listFactors(); const has = ((f && f.totp) || []).some(x => x.status === "verified");
  return `<h1>Altro</h1>
    <div class="card" style="margin-top:16px"><h2>Motore vocale</h2><div id="conn" style="margin-top:10px"><span class="spin"></span> <span class="muted small">Controllo il collegamento…</span></div></div>
    <div class="card" style="margin-top:14px"><h2>Sicurezza</h2>
      ${has ? `<p style="margin-top:8px"><span class="badge ok">✓ Google Authenticator attivo</span></p><p class="small muted">A ogni accesso viene chiesto il codice di 6 cifre.</p>`
        : `<p class="muted" style="margin-top:8px">Aggiungi il codice di Google Authenticator: senza il tuo telefono nessuno entra nello studio, anche conoscendo la password.</p><div id="mfabox"><button class="btn btn-pri" data-act="mfastart">Attiva Google Authenticator</button></div>`}</div>
    <div class="card" style="margin-top:14px"><h2>Account</h2><p class="muted" style="margin-top:8px">Sei entrato come <b>${esc(S.me.username)}</b>.</p><button class="btn" data-act="logout">Esci</button></div>
    <p class="tiny muted" style="margin-top:18px">Timbro è uno strumento privato. Le registrazioni e gli audio stanno in un archivio riservato; per generare la voce vengono elaborati da ElevenLabs. Usa solo voci di persone che hanno dato il consenso e non usare le voci generate per far credere che una persona abbia detto cose che non ha detto.</p>`;
}
async function loadConn() {
  const el = $("#conn"); if (!el) return;
  try { const c = await api("stato"), pct = c.caratteri_limite ? Math.min(100, c.caratteri_usati / c.caratteri_limite * 100) : 0;
    el.innerHTML = `<p><span class="badge ok">✓ Collegato</span> <span class="small muted">piano ${esc(c.piano || "")}</span></p>
      <p class="small" style="margin-bottom:6px">Caratteri usati questo mese: <b>${Number(c.caratteri_usati || 0).toLocaleString("it-IT")}</b> di ${Number(c.caratteri_limite || 0).toLocaleString("it-IT")}</p><div class="bar"><i style="width:${pct}%"></i></div>
      <p class="small muted" style="margin-top:8px">Voci clonate: ${c.voci_usate ?? "?"} di ${c.voci_limite ?? "?"}${c.rinnovo ? ` · i caratteri si rinnovano il ${new Date(c.rinnovo * 1000).toLocaleDateString("it-IT", { day: "numeric", month: "long" })}` : ""}</p>
      ${c.clonazione ? "" : `<div class="note warn">Il tuo piano ElevenLabs non comprende la clonazione della voce: serve almeno il piano Starter.</div>`}`;
  } catch (e) {
    el.innerHTML = `<div class="note bad">${esc(errMsg(e))}</div><ol class="howto small"><li>Crea un account su <b>elevenlabs.io</b> e scegli un piano che comprende la clonazione della voce (dallo Starter in su).</li>
      <li>In ElevenLabs apri <b>Developers → API Keys</b> e crea una chiave (permessi: Text to Speech, Speech to Speech, Speech to Text, Voices, User).</li>
      <li>In Supabase, progetto MicioShop → <b>Edge Functions → Secrets</b>, aggiungi <code>ELEVENLABS_API_KEY</code> con la chiave.</li><li>Torna qui: deve comparire «Collegato».</li></ol><button class="btn btn-sm" data-act="reconn">Controlla di nuovo</button>`;
  }
}

/* ===== disegno della pagina ===== */
const VIEWS = { "": vVoci, nuova: vNuova, studio: vStudio, archivio: vArchivio, impostazioni: vImpostazioni };
let painting = 0;
async function paint() {
  const my = ++painting, app = $("#app"), r = route();
  if (!S.me) { app.innerHTML = vLogin(); mountAll(); return; }
  if (!VIEWS[r.page]) { location.replace("#/"); return; }
  let html; try { html = await VIEWS[r.page](r.arg); } catch (e) { html = `<div class="note bad">${esc(errMsg(e))}</div><button class="btn" onclick="location.reload()">Riprova</button>`; }
  if (my !== painting) return;
  app.innerHTML = shell(r.page, html); mountAll();
  if (r.page === "impostazioni") loadConn();
}
function mountAll() {
  $$("canvas[data-orb]").forEach(orb);
  const slot = (n, src, o) => { const el = $(`[data-slot="${n}"]`); if (el && src) mountPlayer(el, src, o); };
  if (W.consent) slot("consent", W.consent.blob); if (W.takes[W.idx]) slot("take", W.takes[W.idx].blob);
  if (W.done && W.demo) slot("demo", W.demo.audio_path, { autoplay: W.demoFresh }); W.demoFresh = false;
  if (St.src) slot("src", St.src.blob); if (St.result) slot("result", St.result.audio_path, { autoplay: St.result.fresh }); if (St.result) St.result.fresh = false;
}
let recT = null, lastPage = "";
function stopRecUI() { clearInterval(recT); recT = null; }
async function toggleRec(btn) {
  const kind = btn.dataset.kind, max = { consent: 30, take: PASSI[W.idx] && PASSI[W.idx].libero ? 150 : 60, parla: 120 }[kind], min = { consent: 4, take: 8, parla: 1.5 }[kind];
  if (Mic.on) {
    stopRecUI(); const { pcm, rate } = Mic.stop(), q = analyze(pcm, rate, min), rec = { blob: wavBlob(levelUp(pcm), rate), q };
    if (kind === "consent") W.consent = rec; else if (kind === "take") { W.takes[W.idx] = q.verdict === "bad" ? null : rec; if (q.verdict === "bad") toast(q.msg, 1); else if (W.idx < PASSI.length - 1 && !W.takes[W.idx + 1] && q.verdict === "ok") { /* resta qui per riascoltare */ } }
    else { St.src = rec; St.result = null; }
    paint(); return;
  }
  try { if (playing) playing.pause(); await Mic.open(); } catch (e) { return fail(e); }
  Mic.start(); btn.classList.add("rec"); btn.innerHTML = ICON.stop; btn.setAttribute("aria-label", "Ferma la registrazione");
  const hint = $("#rechint"); if (hint) hint.textContent = "Sto registrando… tocca per fermare";
  recT = setInterval(() => { const s = (performance.now() - Mic.t0) / 1000, t = $("#timer"), m = $("#meter"); if (t) t.textContent = mmss(s); if (m) m.style.width = Math.min(100, Mic.level() * 420) + "%"; if (s >= max) { const b = $(".orbbtn.rec"); if (b) toggleRec(b); } }, 80);
}

/* ===== azioni ===== */
const ACT = {
  login: async (el, e) => { e.preventDefault(); const u = $("#lu").value.trim(), p = $("#lp").value; if (!u || !p) return toast("Scrivi nome utente e password", 1);
    el.disabled = true; const { error } = await sb.auth.signInWithPassword({ email: `${u.toLowerCase()}@${STAFF_DOMAIN}`, password: p });
    if (error) { el.disabled = false; return toast(/fetch/i.test(error.message) ? errMsg(error) : "Nome utente o password non corretti", 1); }
    await loadMe(); if (!S.me && !S.mfa) { el.disabled = false; return toast("Questo account non può entrare nello studio", 1); } paint(); },
  mfa: async (el, e) => { e.preventDefault(); const code = digits($("#lc").value); if (code.length !== 6) return toast("Il codice ha 6 cifre", 1); el.disabled = true;
    const { data: f } = await sb.auth.mfa.listFactors(); const t = ((f && f.totp) || []).find(x => x.status === "verified");
    const { error } = t ? await sb.auth.mfa.challengeAndVerify({ factorId: t.id, code }) : { error: 1 };
    if (error) { el.disabled = false; return toast("Codice non valido o scaduto: usa quello nuovo", 1); } await loadMe(); paint(); },
  logout: async () => { Mic.close(); await sb.auth.signOut(); S.me = null; S.mfa = false; resetW(); blobCache.clear(); location.hash = "#/"; paint(); },
  mfastart: async () => { try { const { data: f } = await sb.auth.mfa.listFactors(); for (const x of ((f && f.all) || []).filter(x => x.status !== "verified")) await sb.auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Google Authenticator " + new Date().toLocaleDateString("it-IT"), issuer: "Timbro" }); if (error) throw error;
      $("#mfabox").innerHTML = `<ol class="howto small"><li>Apri Google Authenticator e tocca +</li><li>Inquadra il codice QR (o inserisci la chiave)</li><li>Scrivi qui il codice di 6 cifre</li></ol><div class="qr"><img src="${data.totp.qr_code}" alt="Codice QR per Google Authenticator"></div>
        <p class="tiny muted" style="word-break:break-all">Chiave: <code>${esc(data.totp.secret)}</code></p><div class="row"><input class="in" id="mfacode" inputmode="numeric" maxlength="7" placeholder="123456" style="flex:1"><button class="btn btn-pri" data-act="mfaok" data-f="${data.id}">Conferma</button></div>`; } catch (e) { fail(e); } },
  mfaok: async el => { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: el.dataset.f, code: digits($("#mfacode").value) }); if (error) return toast("Codice non valido: controlla l'ora del telefono e riprova", 1); toast("Google Authenticator attivo"); await loadMe(); paint(); },
  reconn: () => { $("#conn").innerHTML = `<span class="spin"></span>`; loadConn(); },
  /* voci */
  consenso: async el => { const v = S.voices.find(x => x.id === el.dataset.id), s = $(`[data-slot="c${v.id}"]`); if (s.innerHTML) { s.innerHTML = ""; return; } await mountPlayer(s, v.consent_path, { autoplay: true });
    if (v.consent_transcript) s.insertAdjacentHTML("beforeend", `<p class="tiny muted" style="margin-top:6px">Trascrizione: «${esc(v.consent_transcript)}»</p>`); },
  rinomina: async el => { const v = S.voices.find(x => x.id === el.dataset.id), n = await ask({ title: "Rinomina la voce", input: true, value: v.name, okText: "Salva" }); if (!n) return; try { await rpc("voce_rename", { p_voice: v.id, p_name: n }); paint(); } catch (e) { fail(e); } },
  elimina: async el => { const v = S.voices.find(x => x.id === el.dataset.id);
    if (!await ask({ title: `Eliminare «${v.name}»?`, text: "La voce viene cancellata dal motore vocale insieme alle registrazioni e al consenso. Gli audio già generati restano nell'archivio finché non li elimini. Non si può annullare.", okText: "Elimina", danger: true })) return;
    el.disabled = true; try { await api("elimina_voce", { voice_id: v.id }); if (St.voice === v.id) St.voice = null; toast("Voce eliminata"); paint(); } catch (e) { el.disabled = false; fail(e); } },
  /* procedura guidata */
  wmine: el => { if ($("#w_person")) W.person = $("#w_person").value; W.name = $("#w_name").value; W.mine = el.dataset.v === "1"; paint(); },
  wstart: async el => { W.person = W.mine ? (S.me.name || S.me.username || "Eddy") : $("#w_person").value.trim(); W.name = $("#w_name").value.trim() || (W.mine ? "La mia voce" : "Voce di " + W.person.split(" ")[0]);
    if (!W.mine && W.person.split(/\s+/).filter(Boolean).length < 2) return toast("Scrivi nome e cognome della persona", 1);
    el.disabled = true; try { W.voice = await rpc("voce_create", { p: { name: W.name, person_name: W.person, is_mine: W.mine } }); W.step = W.mine ? 2 : 1; paint(); } catch (e) { el.disabled = false; fail(e); } },
  wnext: () => { if (Mic.on) return toast("Ferma prima la registrazione", 1); if (W.step === 1) { W.step = 2; paint(); scrollTo(0, 0); } else if (W.step === 2) { Mic.close(); createVoice(); scrollTo(0, 0); } },
  wback: () => { if (Mic.on) return; W.step = W.mine ? 0 : 1; if (W.mine) { W.voice = null; W.takes = []; } paint(); },
  wpick: el => { if (Mic.on) return toast("Ferma prima la registrazione", 1); W.idx = +el.dataset.i; paint(); },
  wretry: () => createVoice(),
  wredo: () => { W.step = /consenso/i.test(W.error || "") ? 1 : 2; if (W.step === 1) W.consent = null; W.error = null; paint(); },
  wexit: () => { if (W.done) resetW(); },
  rec: el => toggleRec(el),
  /* studio */
  svoice: el => { if (Mic.on) return; location.hash = "#/studio/" + el.dataset.id; },
  smode: el => { if (Mic.on) return toast("Ferma prima la registrazione", 1); keepText(); St.mode = el.dataset.v; St.result = null; paint(); },
  spreset: el => { keepText(); St.preset = el.dataset.v; St.set = { ...PRESET[St.preset][1] }; paint(); },
  sgen: async () => { keepText(); const text = St.text.trim(); if (text.length < 2) return toast("Scrivi il testo da far leggere", 1);
    St.busy = true; paint(); try { const r = await api("parla", { voice_id: St.voice, text, model: St.model, settings: St.set }); St.result = { audio_path: r.audio_path, title: text.slice(0, 60), fresh: true };
      rpc("voce_settings", { p_voice: St.voice, p: { set: St.set, preset: St.preset, model: St.model } }).catch(() => {}); } catch (e) { fail(e); } St.busy = false; paint(); },
  sconv: async () => { if (!St.src) return; St.clean = $("#s_clean").checked; St.busy = true; paint();
    try { const path = `src/${(crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, "")}.wav`;
      const up = await sb.storage.from("voci").upload(path, St.src.blob, { contentType: "audio/wav" }); if (up.error) throw up.error;
      const r = await api("trasforma", { voice_id: St.voice, source_path: path, settings: St.set, pulizia: St.clean, title: "Parlato del " + new Date().toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) });
      St.result = { audio_path: r.audio_path, title: "La tua frase, con la voce clonata", fresh: true }; } catch (e) { fail(e); } St.busy = false; paint(); },
  /* audio generati */
  cplay: async el => { const s = $(`[data-slot^="p"]`, el.closest("[data-clip]")); if (s.innerHTML) { s.innerHTML = ""; if (playing) playing.pause(); return; } await mountPlayer(s, el.dataset.path, { autoplay: true }); },
  cdl: async el => { try { el.disabled = true; download(await fetchPath(el.dataset.path), el.dataset.name + ".mp3"); } catch (e) { fail(e); } el.disabled = false; },
  cren: async el => { const t = await ask({ title: "Titolo dell'audio", input: true, value: el.dataset.t, okText: "Salva" }); if (!t) return; try { ok(await sb.from("voice_clips").update({ title: t }).eq("id", el.dataset.id)); paint(); } catch (e) { fail(e); } },
  cdel: async el => { if (!await ask({ title: "Eliminare questo audio?", text: "Viene cancellato per sempre.", okText: "Elimina", danger: true })) return;
    try { await api("elimina_clip", { clip_id: el.dataset.id }); if (St.result) St.result = null; toast("Audio eliminato"); paint(); } catch (e) { fail(e); } }
};
function keepText() { const t = $("#s_text"); if (t) { St.text = t.value; sessionStorage.setItem("tb_testo", St.text); } const m = $("#s_model"); if (m) St.model = m.value; }
document.addEventListener("click", e => { const el = e.target.closest("[data-act]"); if (!el || el.disabled) return; const f = ACT[el.dataset.act]; if (f) { if (el.tagName !== "A") e.preventDefault(); Promise.resolve(f(el, e)).catch(fail); } });
document.addEventListener("submit", e => e.preventDefault());
document.addEventListener("input", e => {
  if (e.target.id === "s_text") { St.text = e.target.value; sessionStorage.setItem("tb_testo", St.text); const c = $("#s_count"); if (c) c.textContent = St.text.length + " / 5000"; }
  if (e.target.dataset.set) { St.set[e.target.dataset.set] = Number(e.target.value); St.preset = ""; $("#o_" + e.target.dataset.set).textContent = Number(e.target.value).toFixed(2); $$(".chip.on").forEach(c => c.classList.remove("on")); }
});
addEventListener("hashchange", () => { const r = route(); if (Mic.on) { Mic.stop(); stopRecUI(); } if (r.page !== lastPage) { Mic.close(); if (playing) playing.pause(); } if (r.page !== "nuova" && W.done) resetW(); lastPage = r.page; keepText(); paint(); scrollTo(0, 0); });
addEventListener("beforeunload", e => { if (W.voice && !W.done && (W.consent || W.takes.some(Boolean)) && W.step < 3) { e.preventDefault(); e.returnValue = ""; } });

(async function start() {
  try { await loadMe(); } catch (e) { /* senza rete si vede comunque l'accesso */ }
  lastPage = route().page; paint();
})();
