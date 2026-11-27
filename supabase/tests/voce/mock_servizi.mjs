// Servizi finti per provare lo studio vocale in locale (nessuna chiamata vera):
// · porta 3003: ponte /rest/v1 → PostgREST locale (3001) + archivio file in memoria (/storage/v1)
// · porta 3005: finto ElevenLabs (clonazione, testo→voce, voce→voce, trascrizione, abbonamento)
import http from "node:http";
import { execFileSync } from "node:child_process";
const files = new Map(), log = [];
const state = { stt: "Io, Mario Rossi, acconsento che la mia voce venga registrata e clonata con l'intelligenza artificiale, per uso privato in questa applicazione.", sttStatus: 200, chars: 1200 };
function wav(seconds = 1.2, freq = 220) {   // un tono vero, così il browser lo sa riprodurre e disegnare
  const sr = 22050, n = Math.floor(sr * seconds), b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * 2 * Math.PI * freq * (1 + .3 * Math.sin(i / 3000))) * 9000 * Math.abs(Math.sin(i / 2500))), 44 + i * 2);
  return b;
}
const body = q => new Promise(ok => { const c = []; q.on("data", x => c.push(x)); q.on("end", () => ok(Buffer.concat(c))); });
http.createServer(async (q, s) => {
  const u = decodeURIComponent(q.url.split("?")[0]), b = await body(q), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  if (q.method === "OPTIONS") { s.writeHead(200, cors); return s.end(); }
  if (u.startsWith("/__state")) { if (b.length) Object.assign(state, JSON.parse(b)); s.writeHead(200, cors); return s.end(JSON.stringify({ state, files: [...files.keys()], log })); }
  let m = u.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
  if (m && q.method === "POST") { s.writeHead(200, { ...cors, "content-type": "application/json" }); return s.end(JSON.stringify({ signedURL: `/object/sign/${m[1]}/${m[2]}?token=prova` })); }
  if (m && q.method === "GET") { const f = files.get(m[1] + "/" + m[2]); s.writeHead(f ? 200 : 404, { ...cors, "content-type": f ? f.type : "text/plain" }); return s.end(f ? f.data : ""); }
  m = u.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
  if (m && q.method === "POST") {
    files.set(m[1] + "/" + m[2], { data: b, type: q.headers["content-type"] || "application/octet-stream" });
    try { execFileSync("psql", ["-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "micio", "-qc", `insert into storage.objects(bucket_id, name) values ('${m[1].replace(/'/g, "")}', '${m[2].replace(/'/g, "")}')`]); } catch {}
    s.writeHead(200, { ...cors, "content-type": "application/json" }); return s.end(JSON.stringify({ Key: m[1] + "/" + m[2] }));
  }
  if (m && q.method === "GET") { const f = files.get(m[1] + "/" + m[2]); s.writeHead(f ? 200 : 404, { ...cors, "content-type": f ? f.type : "text/plain" }); return s.end(f ? f.data : ""); }
  m = u.match(/^\/storage\/v1\/object\/([^/]+)$/);
  if (m && q.method === "DELETE") { for (const p of JSON.parse(b || "{}").prefixes || []) files.delete(m[1] + "/" + p); s.writeHead(200, { ...cors, "content-type": "application/json" }); return s.end("[]"); }
  const h = { ...q.headers }; delete h.host; delete h["content-length"];
  const r = await fetch("http://127.0.0.1:3001" + q.url.replace(/^\/rest\/v1/, ""), { method: q.method, headers: h, body: q.method === "GET" ? undefined : b });
  s.writeHead(r.status, { ...cors, "content-type": "application/json" }); s.end(await r.text());
}).listen(3003);

http.createServer(async (q, s) => {
  const b = await body(q), u = q.url.split("?")[0], json = (st, o) => { s.writeHead(st, { "content-type": "application/json" }); s.end(JSON.stringify(o)); };
  if (q.headers["xi-api-key"] !== "el-finta") return json(401, { detail: { status: "invalid_api_key", message: "Invalid API key" } });
  const text = b.toString("latin1");
  log.push({ m: q.method, u: q.url, ct: q.headers["content-type"], size: b.length, files: (text.match(/filename="/g) || []).length, json: (q.headers["content-type"] || "").includes("json") ? JSON.parse(b) : null,
    fields: Object.fromEntries([...text.matchAll(/name="([a-z_]+)"\r\n\r\n([^\r]*)\r\n/g)].map(x => [x[1], x[2]])) });
  if (u === "/v1/user/subscription") return json(200, { tier: "starter", character_count: state.chars, character_limit: 30000, voice_slots_used: 1, voice_limit: 10, can_use_instant_voice_cloning: true, next_character_count_reset_unix: 1798761600 });
  if (u === "/v1/speech-to-text") return state.sttStatus === 200 ? json(200, { text: state.stt, language_code: "ita" }) : json(state.sttStatus, { detail: { status: "missing_permissions", message: "no" } });
  if (u === "/v1/voices/add") return json(200, { voice_id: "EL" + Math.random().toString(36).slice(2, 10), requires_verification: false });
  if (u.startsWith("/v1/text-to-speech/")) { state.chars += (JSON.parse(b).text || "").length; s.writeHead(200, { "content-type": "audio/mpeg" }); return s.end(wav(1.6, 180)); }
  if (u.startsWith("/v1/speech-to-speech/")) return json(404, { detail: "Not Found" });
  if (u.startsWith("/v1/voice-changer/")) { s.writeHead(200, { "content-type": "audio/mpeg" }); return s.end(wav(1.4, 260)); }
  if (u.startsWith("/v1/voices/") && q.method === "DELETE") return json(200, { status: "ok" });
  json(404, { detail: "Not Found" });
}).listen(3005);
