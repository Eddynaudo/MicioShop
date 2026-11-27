// Timbro · studio vocale privato (Supabase Edge Function "voce")
// Azioni (solo staff, verificato dal database con il suo token): stato, clona, parla, trasforma, elimina_voce, elimina_clip.
// Il motore è ElevenLabs: la chiave ELEVENLABS_API_KEY sta solo nei Secrets di Supabase, mai nel browser.
// Regola fissa: la voce di un'altra persona si clona solo con la registrazione del consenso e la frase riconosciuta; la propria voce non lo richiede.

const URL_DB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const KEY = Deno.env.get("ELEVENLABS_API_KEY") ?? "";
const EL = Deno.env.get("ELEVENLABS_API_URL") ?? "https://api.elevenlabs.io";
const ORIGINS = ["https://www.micioshop.com", "https://micioshop.com", "http://localhost:8080", "http://127.0.0.1:8080", "http://127.0.0.1:8781"];
const MODELS: Record<string, { lang: boolean }> = { eleven_multilingual_v2: { lang: false }, eleven_v3: { lang: true }, eleven_flash_v2_5: { lang: true }, eleven_turbo_v2_5: { lang: true } };
const STS_MODEL = "eleven_multilingual_sts_v2";
const MAX_CHARS = 5000;

class Fail extends Error { constructor(msg: string, public status = 400) { super(msg); } }
const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, n);
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Content-Type": "application/json" };
}
async function rpc(fn: string, args: unknown, auth = SERVICE) {
  const r = await fetch(`${URL_DB}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: auth === SERVICE ? SERVICE : (ANON || SERVICE), Authorization: `Bearer ${auth}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Fail(clean(j?.message ?? "Errore del database", 200), r.status === 401 || /Permesso/.test(j?.message ?? "") ? 403 : 400);
  return j;
}
const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const okPath = (p: unknown) => typeof p === "string" && /^[A-Za-z0-9_./-]+$/.test(p) && !p.includes("..");
async function download(path: string) {
  const r = await fetch(`${URL_DB}/storage/v1/object/voci/${enc(path)}`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
  if (!r.ok) throw new Fail("Non trovo una registrazione nell'archivio: caricala di nuovo");
  return new Blob([await r.arrayBuffer()], { type: r.headers.get("content-type") ?? "audio/wav" });
}
async function upload(path: string, data: ArrayBuffer, type: string) {
  const r = await fetch(`${URL_DB}/storage/v1/object/voci/${enc(path)}`, { method: "POST", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": type, "x-upsert": "true" }, body: data });
  if (!r.ok) throw new Fail("Non riesco a salvare l'audio generato", 500);
}
async function remove(paths: string[]) {
  const list = paths.filter(okPath);
  if (!list.length) return;
  await fetch(`${URL_DB}/storage/v1/object/voci`, { method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: list }) }).catch(() => {});
}

async function el(method: string, path: string, body?: BodyInit, json = false): Promise<Response> {
  if (!KEY) throw new Fail("Il motore vocale non è collegato: manca la chiave ELEVENLABS_API_KEY nei Secrets di Supabase", 503);
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 120000);
  try {
    const r = await fetch(EL + path, { method, signal: ctl.signal, headers: json ? { "xi-api-key": KEY, "Content-Type": "application/json" } : { "xi-api-key": KEY }, body });
    if (!r.ok) {
      const j: any = await r.json().catch(() => ({}));
      const d = j?.detail; const st = typeof d === "object" && !Array.isArray(d) ? d?.status : ""; const msg = typeof d === "string" ? d : Array.isArray(d) ? d[0]?.msg : d?.message;
      const it: Record<string, string> = { quota_exceeded: "Hai finito i caratteri del mese su ElevenLabs", invalid_api_key: "La chiave ElevenLabs non è valida", voice_limit_reached: "Hai raggiunto il numero massimo di voci del tuo piano ElevenLabs",
        can_not_use_instant_voice_cloning: "Il tuo piano ElevenLabs non comprende la clonazione della voce: serve almeno il piano Starter", missing_permissions: "La chiave ElevenLabs non ha i permessi necessari" + (/speech-to-text/.test(path) ? " (Speech to Text)" : /voices/.test(path) ? " (Voices: scrittura)" : /text-to-speech/.test(path) ? " (Text to Speech)" : /speech-to-speech|voice-changer/.test(path) ? " (Speech to Speech / Voice Changer)" : /user/.test(path) ? " (User: lettura)" : ""),
        voice_not_found: "La voce non esiste più su ElevenLabs: ricreala" };
      const e = new Fail(it[st] ?? `Il motore vocale risponde ${r.status}${msg ? ": " + clean(msg, 160) : ""}`, r.status === 401 ? 502 : 400) as Fail & { el?: number; st?: string };
      e.el = r.status; e.st = st; throw e;
    }
    return r;
  } catch (e) {
    if (e instanceof Fail) throw e;
    throw new Fail((e as Error).name === "AbortError" ? "Il motore vocale ci sta mettendo troppo: riprova" : "Motore vocale non raggiungibile", 502);
  } finally { clearTimeout(tm); }
}
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

async function voiceOf(id: unknown) {
  const v = await rpc("voce_srv_get", { p_voice: id });
  if (!v || v.status === "eliminata") throw new Fail("Voce non trovata");
  return v;
}
function settings(s: any) {
  return { stability: num(s?.stability, 0, 1, 0.5), similarity_boost: num(s?.similarity_boost, 0, 1, 0.8), style: num(s?.style, 0, 1, 0), use_speaker_boost: s?.use_speaker_boost !== false, speed: num(s?.speed, 0.7, 1.2, 1) };
}

async function act(action: string, body: any, uid: string) {
  if (action === "stato") {
    const j: any = await (await el("GET", "/v1/user/subscription")).json();
    return { ok: true, piano: j.tier, caratteri_usati: j.character_count, caratteri_limite: j.character_limit, voci_usate: j.voice_slots_used, voci_limite: j.voice_limit,
      clonazione: j.can_use_instant_voice_cloning !== false, rinnovo: j.next_character_count_reset_unix ?? null };
  }

  if (action === "clona") {
    const v = await voiceOf(body.voice_id);
    if (!v.consent_path && !v.is_mine) throw new Fail("Manca la registrazione del consenso: la voce di un'altra persona si clona solo con il suo consenso");
    if (!(v.sample_paths ?? []).length || v.sample_seconds < 30) throw new Fail("Servono almeno 30 secondi di registrazione");
    await rpc("voce_srv_set", { p_voice: v.id, p: { status: "in_clonazione", error: null, event: "clonazione_avviata" } });
    try {
      // 1) il consenso: la frase deve sentirsi davvero nella registrazione
      let transcript = "", verified: boolean | null = null;
      if (v.consent_path) try {   // la propria voce non ha consenso da controllare
        const f = new FormData(); f.append("model_id", "scribe_v1"); f.append("language_code", "ita"); f.append("file", await download(v.consent_path), "consenso.wav");
        const j: any = await (await el("POST", "/v1/speech-to-text", f)).json();
        transcript = clean(j.text, 1000);
        const t = norm(transcript), last = norm(v.person_name).split(" ").filter((w: string) => w.length > 2);
        verified = /(acconsent|autorizz|do il consenso|consenso)/.test(t) && /voce/.test(t) && (last.length === 0 || last.some((w: string) => t.includes(w)));
      } catch (e) {
        const x = e as Fail & { el?: number; st?: string };
        if (x.el !== 403 && x.el !== 404 && x.st !== "missing_permissions") throw e;   // trascrizione non disponibile nel piano: il consenso resta registrato, da riascoltare
      }
      if (v.consent_path) await rpc("voce_srv_set", { p_voice: v.id, p: { consent_transcript: transcript, consent_verified: verified, event: "consenso_controllato" } });
      if (verified === false) throw new Fail(`Nella registrazione del consenso non riconosco la frase («${clean(transcript, 120) || "silenzio"}»). Fai rileggere la frase di consenso alla persona, con nome e cognome.`);
      // 2) la clonazione
      if (v.eleven_voice_id) await el("DELETE", `/v1/voices/${encodeURIComponent(v.eleven_voice_id)}`).catch(() => {});
      const f = new FormData();
      f.append("name", clean(v.name, 60)); f.append("description", "Timbro · voce privata"); f.append("remove_background_noise", body.pulizia === false ? "false" : "true");
      f.append("labels", JSON.stringify({ language: "it" }));
      let i = 0; for (const p of v.sample_paths) f.append("files", await download(p), `campione-${++i}.wav`);
      const j: any = await (await el("POST", "/v1/voices/add", f)).json();
      if (!j.voice_id) throw new Fail("Il motore vocale non ha restituito la voce", 502);
      await rpc("voce_srv_set", { p_voice: v.id, p: { status: "pronta", eleven_voice_id: j.voice_id, error: null, event: "clonata" } });
      return { ok: true, consenso_verificato: verified };
    } catch (e) {
      const f = e instanceof Fail ? e : new Fail("Errore imprevisto durante la clonazione", 500);
      await rpc("voce_srv_set", { p_voice: v.id, p: { status: v.eleven_voice_id ? "pronta" : "errore", error: f.message, event: "clonazione_fallita" } }).catch(() => {});
      throw f;
    }
  }

  if (action === "parla") {
    const v = await voiceOf(body.voice_id);
    if (v.status !== "pronta" || !v.eleven_voice_id) throw new Fail("Questa voce non è ancora pronta");
    const text = clean(body.text, MAX_CHARS + 1);
    if (text.length < 2) throw new Fail("Scrivi il testo da far leggere");
    if (text.length > MAX_CHARS) throw new Fail(`Il testo supera ${MAX_CHARS} caratteri: dividilo in più parti`);
    const model = MODELS[body.model] ? body.model : "eleven_multilingual_v2", vs = settings(body.settings);
    const payload: Record<string, unknown> = { text, model_id: model, voice_settings: vs };
    if (MODELS[model].lang) payload.language_code = "it";
    const r = await el("POST", `/v1/text-to-speech/${encodeURIComponent(v.eleven_voice_id)}?output_format=mp3_44100_128`, JSON.stringify(payload), true);
    const path = `clip/${crypto.randomUUID()}.mp3`;
    await upload(path, await r.arrayBuffer(), "audio/mpeg");
    const id = await rpc("voce_srv_clip", { p: { voice_id: v.id, kind: "tts", title: clean(body.title, 120) || text.slice(0, 60), text, audio_path: path, model, settings: vs, chars: text.length, created_by: uid } });
    return { clip_id: id, audio_path: path, chars: text.length };
  }

  if (action === "trasforma") {
    const v = await voiceOf(body.voice_id);
    if (v.status !== "pronta" || !v.eleven_voice_id) throw new Fail("Questa voce non è ancora pronta");
    if (!okPath(body.source_path) || !String(body.source_path).startsWith("src/")) throw new Fail("Registrazione non valida");
    const vs = settings(body.settings);
    const mk = async () => { const f = new FormData(); f.append("model_id", STS_MODEL); f.append("voice_settings", JSON.stringify(vs)); f.append("remove_background_noise", body.pulizia ? "true" : "false");
      f.append("audio", await download(body.source_path), "voce.wav"); return f; };
    let r: Response;
    try { r = await el("POST", `/v1/speech-to-speech/${encodeURIComponent(v.eleven_voice_id)}?output_format=mp3_44100_128`, await mk()); }
    catch (e) { if ((e as Fail & { el?: number }).el !== 404) throw e; r = await el("POST", `/v1/voice-changer/${encodeURIComponent(v.eleven_voice_id)}?output_format=mp3_44100_128`, await mk()); }
    const path = `clip/${crypto.randomUUID()}.mp3`;
    await upload(path, await r.arrayBuffer(), "audio/mpeg");
    const id = await rpc("voce_srv_clip", { p: { voice_id: v.id, kind: "sts", title: clean(body.title, 120) || "Parlato", source_path: body.source_path, audio_path: path, model: STS_MODEL, settings: vs, chars: 0, created_by: uid } });
    return { clip_id: id, audio_path: path };
  }

  if (action === "elimina_voce") {
    const v = await voiceOf(body.voice_id);
    if (v.eleven_voice_id) await el("DELETE", `/v1/voices/${encodeURIComponent(v.eleven_voice_id)}`).catch((e) => { if ((e as Fail & { el?: number }).el !== 404 && (e as Fail & { el?: number }).el !== 400) throw e; });
    await remove([...(v.sample_paths ?? []), v.consent_path].filter(Boolean));
    await rpc("voce_srv_set", { p_voice: v.id, p: { status: "eliminata", eleven_voice_id: null, event: "eliminata" } });
    return { ok: true };
  }
  throw new Fail("Azione non valida");
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Metodo non consentito" }), { status: 405, headers: h });
  try {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt || (await rpc("voce_staff_ok", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
    let uid = ""; try { uid = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub ?? ""; } catch { uid = ""; }
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    if (action === "elimina_clip") {   // la riga la cancella il database con il token dello staff; qui si toglie il file
      const p = await rpc("voce_clip_delete", { p_clip: body.clip_id }, jwt);
      if (p) await remove([p]);
      return new Response(JSON.stringify({ ok: true }), { headers: h });
    }
    return new Response(JSON.stringify(await act(action, body, uid)), { headers: h });
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail("Errore imprevisto", 500);
    return new Response(JSON.stringify({ error: f.message }), { status: f.status, headers: h });
  }
});
