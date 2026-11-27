"""Prova della funzione server «voce» con servizi finti (vedi README). Richiede bridge.py per firmare i token di prova."""
import sys, json, time, subprocess, urllib.request, os
S = os.environ.get("SCRATCH", "/tmp/claude-0/-home-claude/db42261b-f7ea-5a94-9488-841555fb3baa/scratchpad")
sys.path.insert(0, S)
from bridge import jwt
SRV = jwt({"role": "service_role", "exp": int(time.time()) + 3600}); ANON = jwt({"role": "anon", "exp": int(time.time()) + 3600})
STAFF = jwt({"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated", "aal": "aal1", "exp": int(time.time()) + 3600})
DRV = jwt({"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated", "aal": "aal1", "exp": int(time.time()) + 3600})
env = f"SUPABASE_URL=http://127.0.0.1:3003 SUPABASE_SERVICE_ROLE_KEY={SRV} SUPABASE_ANON_KEY={ANON} ELEVENLABS_API_KEY=el-finta ELEVENLABS_API_URL=http://127.0.0.1:3005"
fn = subprocess.Popen(f"{env} {S}/denoinst/node_modules/.bin/deno run --allow-net --allow-env {os.path.dirname(os.path.abspath(__file__))}/../../functions/voce/index.ts", shell=True, stdout=subprocess.DEVNULL, stderr=open(S + "/voce_fn.log", "w")); time.sleep(3)
def sql(q): return subprocess.run(["psql", "-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "micio", "-Atc", q], capture_output=True, text=True).stdout.strip()
def http(url, data=None, headers=None, method=None):
    r = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(r) as x: b = x.read(); return x.status, (json.loads(b) if b[:1] in b"[{\"tfn0123456789" and b else b)
    except urllib.error.HTTPError as e:
        b = e.read(); return e.code, (json.loads(b) if b else {})
def call(body, tok=STAFF): return http("http://127.0.0.1:8000/", json.dumps(body).encode(), {"authorization": "Bearer " + tok, "content-type": "application/json", "origin": "https://www.micioshop.com"})
def rest(fn_, args, tok=STAFF): return http("http://127.0.0.1:3001/rpc/" + fn_, json.dumps(args).encode(), {"authorization": "Bearer " + tok, "content-type": "application/json"})
def put(path, data=b"RIFFxxxxWAVEfake"): return http("http://127.0.0.1:3003/storage/v1/object/voci/" + path, data, {"content-type": "audio/wav"})
def state(**k): return http("http://127.0.0.1:3003/__state", json.dumps(k).encode() if k else None)[1]
ok = n = 0
def check(name, cond, info=""):
    global ok, n; n += 1; ok += bool(cond); print(("OK   " if cond else "FAIL ") + name, "" if cond else info)

s, r = rest("voce_create", {"p": {"name": "Voce di prova", "person_name": "Mario Rossi", "is_mine": True}}, ANON); check("il pubblico non crea voci", s >= 400, (s, r))
s, r = rest("voce_create", {"p": {"name": "Voce di prova", "person_name": "Mario Rossi", "is_mine": True}}, DRV); check("l'autista non crea voci", s >= 400, (s, r))
s, v = rest("voce_create", {"p": {"name": "Voce di prova", "person_name": "Mario Rossi", "is_mine": False}})
check("voce creata con frase di consenso con nome e data", s == 200 and "Io, Mario Rossi, acconsento" in v["consent_text"] and v["status"] == "bozza", (s, v))
vid = v["id"]; pre = f"v/{vid}/"
s, r = call({"action": "clona", "voice_id": vid}); check("senza consenso non si clona", s == 400 and "consenso" in r["error"], (s, r))
put(pre + "consenso.wav"); put(pre + "c1.wav"); put(pre + "c2.wav"); put("v/altra/c9.wav")
s, r = rest("voce_set_audio", {"p_voice": vid, "p_consent": None, "p_samples": [pre + "c1.wav", pre + "c2.wav"], "p_seconds": 95}); check("voce di un'altra persona: senza consenso rifiutata", s >= 400 and "consenso" in str(r), (s, r))
s, r = rest("voce_set_audio", {"p_voice": vid, "p_consent": pre + "consenso.wav", "p_samples": ["v/altra/c9.wav"], "p_seconds": 90}); check("campioni fuori dalla cartella della voce rifiutati", s >= 400, (s, r))
s, r = rest("voce_set_audio", {"p_voice": vid, "p_consent": pre + "consenso.wav", "p_samples": [pre + "c1.wav", pre + "manca.wav"], "p_seconds": 90}); check("campione non caricato rifiutato", s >= 400, (s, r))
s, r = rest("voce_set_audio", {"p_voice": vid, "p_consent": pre + "consenso.wav", "p_samples": [pre + "c1.wav"], "p_seconds": 12}); check("meno di 30 secondi rifiutati", s >= 400, (s, r))
s, r = rest("voce_set_audio", {"p_voice": vid, "p_consent": pre + "consenso.wav", "p_samples": [pre + "c1.wav", pre + "c2.wav"], "p_seconds": 95}); check("audio registrato", s in (200, 204), (s, r))
s, r = call({"action": "stato"}, ANON); check("funzione: pubblico bloccato", s == 403, (s, r))
s, r = call({"action": "stato"}, DRV); check("funzione: autista bloccato", s == 403, (s, r))
s, r = call({"action": "stato"}); check("stato: piano e caratteri", s == 200 and r["caratteri_limite"] == 30000 and r["clonazione"], (s, r))
state(stt="Buongiorno, oggi parliamo del tempo.")
s, r = call({"action": "clona", "voice_id": vid}); check("consenso non riconosciuto → niente clonazione", s == 400 and "non riconosco" in r["error"] and sql(f"select status || '|' || consent_verified from voices where id='{vid}'") == "errore|false", (s, r))
state(stt="io Luca Bianchi acconsento che la mia voce venga clonata")
s, r = call({"action": "clona", "voice_id": vid}); check("consenso con il nome di un'altra persona → rifiutato", s == 400, (s, r))
state(stt="Io, Mario Rossi, acconsento che la mia voce venga registrata e clonata con l'intelligenza artificiale.")
s, r = call({"action": "parla", "voice_id": vid, "text": "Ciao"}); check("voce non pronta: niente testo→voce", s == 400, (s, r))
s, r = call({"action": "clona", "voice_id": vid}); L = state()["log"]; add = [x for x in L if x["u"] == "/v1/voices/add"][-1]
check("clonata: 2 campioni inviati, consenso verificato", s == 200 and r["consenso_verificato"] is True and add["files"] == 2 and sql(f"select status || '|' || (eleven_voice_id is not null) || '|' || consent_verified from voices where id='{vid}'") == "pronta|true|true", (s, r, add))
s, r = call({"action": "parla", "voice_id": vid, "text": "Ciao, questa è la mia voce.", "model": "modello_inventato", "settings": {"stability": 9, "speed": 5, "style": 0.3}})
tts = [x for x in state()["log"] if x["u"].startswith("/v1/text-to-speech/")][-1]["json"]
check("testo→voce: audio salvato, modello e valori riportati nei limiti", s == 200 and r["audio_path"].startswith("clip/") and tts["model_id"] == "eleven_multilingual_v2" and tts["voice_settings"]["stability"] == 1 and tts["voice_settings"]["speed"] == 1.2
      and ("voci/" + r["audio_path"]) in state()["files"] and "language_code" not in tts, (s, r, tts))
clip = r["clip_id"]; clip_path = r["audio_path"]
s, r = call({"action": "parla", "voice_id": vid, "text": "Prova con il modello veloce", "model": "eleven_flash_v2_5"}); tts = [x for x in state()["log"] if x["u"].startswith("/v1/text-to-speech/")][-1]["json"]
check("modello veloce: lingua italiana indicata", s == 200 and tts["language_code"] == "it", (s, tts))
s, r = call({"action": "parla", "voice_id": vid, "text": "x" * 5001}); check("testo troppo lungo rifiutato", s == 400, (s, r))
put("src/abc123.wav")
s, r = call({"action": "trasforma", "voice_id": vid, "source_path": "v/altra/c9.wav"}); check("voce→voce: percorso non valido rifiutato", s == 400, (s, r))
s, r = call({"action": "trasforma", "voice_id": vid, "source_path": "src/abc123.wav"}); L = state()["log"]
check("voce→voce: riprova sull'indirizzo nuovo e salva l'audio", s == 200 and r["audio_path"].startswith("clip/") and any(x["u"].startswith("/v1/voice-changer/") for x in L) and [x for x in L if x["u"].startswith("/v1/voice-changer/")][-1]["fields"].get("model_id") == "eleven_multilingual_sts_v2", (s, r))
check("archivio: 3 clip registrate con chi le ha create", sql(f"select count(*) || '|' || count(created_by) from voice_clips where voice_id='{vid}'") == "3|3")
s, r = call({"action": "elimina_clip", "clip_id": clip}, DRV); check("l'autista non elimina clip", s == 403, (s, r))
s, r = call({"action": "elimina_clip", "clip_id": clip}); check("clip eliminata con il suo file", s == 200 and ("voci/" + clip_path) not in state()["files"] and sql(f"select count(*) from voice_clips where id='{clip}'") == "0", (s, r))
# trascrizione non disponibile nel piano: si procede, consenso da riascoltare
s, v2 = rest("voce_create", {"p": {"name": "Seconda", "person_name": "Anna Verdi", "is_mine": False}}); v2 = v2["id"]; put(f"v/{v2}/consenso.wav"); put(f"v/{v2}/c1.wav")
rest("voce_set_audio", {"p_voice": v2, "p_consent": f"v/{v2}/consenso.wav", "p_samples": [f"v/{v2}/c1.wav"], "p_seconds": 60})
state(sttStatus=403); s, r = call({"action": "clona", "voice_id": v2}); state(sttStatus=200)
check("trascrizione non disponibile: clonata, consenso «da riascoltare»", s == 200 and r["consenso_verificato"] is None and sql(f"select status || '|' || coalesce(consent_verified::text, 'null') from voices where id='{v2}'") == "pronta|null", (s, r))
s, r = call({"action": "elimina_voce", "voice_id": vid}); f = state()["files"]
check("voce eliminata: tolta dal motore, registrazioni e consenso cancellati", s == 200 and not any(x.startswith("voci/" + pre) for x in f) and any(x["m"] == "DELETE" for x in state()["log"]) and sql(f"select status || '|' || coalesce(eleven_voice_id, '-') || '|' || cardinality(sample_paths) from voices where id='{vid}'") == "eliminata|-|0", (s, r, f))
s, r = call({"action": "parla", "voice_id": vid, "text": "Ciao"}); check("voce eliminata non più utilizzabile", s == 400, (s, r))
check("registro non cancellabile", "Non si cancella" in subprocess.run(["psql", "-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "micio", "-c", "delete from voice_events"], capture_output=True, text=True).stderr)
s, m = rest("voce_create", {"p": {"name": "La mia voce", "person_name": "Eddy", "is_mine": True}}); mid = m["id"]; mp = f"v/{mid}/"
put(mp + "a1.wav"); put(mp + "a2.wav")
s, r = rest("voce_set_audio", {"p_voice": mid, "p_consent": None, "p_samples": [mp + "a1.wav", mp + "a2.wav"], "p_seconds": 80}); check("la mia voce: audio senza consenso accettato", s in (200, 204), (s, r))
n_stt = len([x for x in state()["log"] if x["u"] == "/v1/speech-to-text"])
s, r = call({"action": "clona", "voice_id": mid}); check("la mia voce: clonata senza trascrizione del consenso", s == 200 and r["consenso_verificato"] is None and len([x for x in state()["log"] if x["u"] == "/v1/speech-to-text"]) == n_stt and sql(f"select status from voices where id='{mid}'") == "pronta", (s, r))
print(f"RISULTATO: {ok}/{n}"); fn.terminate()
