// Miccia · funzione server (Supabase Edge Function "miccia")
// Azioni: pulisci (toglie dall'archivio i file dei messaggi esplosi), elimina_me (cancella il proprio account),
// elimina_utente (solo Tecnico: cancella un iscritto). Chi può fare cosa lo decide il database (mi_can_delete).
const URL_DB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const ORIGINS = ["https://www.micioshop.com", "https://micioshop.com", "http://localhost:8080", "http://127.0.0.1:8080", "http://127.0.0.1:8783"];
const SRV = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

class Fail extends Error { constructor(msg: string, public status = 400) { super(msg); } }
function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return { "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Content-Type": "application/json" };
}
async function rpc(fn: string, args: unknown, jwt?: string) {
  const r = await fetch(`${URL_DB}/rest/v1/rpc/${fn}`, { method: "POST", headers: jwt ? { apikey: ANON || SERVICE, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" } : SRV, body: JSON.stringify(args) });
  const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) throw new Fail(String(j?.message ?? "Errore del database").slice(0, 200), /Permesso|Accedi/.test(j?.message ?? "") ? 403 : 400);
  return j;
}
// toglie dall'archivio i file dei messaggi cancellati (al massimo 3 giri da 200)
async function pulisci() {
  let done: string[] = [], tot = 0;
  for (let i = 0; i < 3; i++) {
    const list: string[] = await rpc("mi_srv_trash", { p_done: done });
    if (!list.length) break;
    const r = await fetch(`${URL_DB}/storage/v1/object/miccia`, { method: "DELETE", headers: SRV, body: JSON.stringify({ prefixes: list }) });
    if (!r.ok) break;
    done = list; tot += list.length;
  }
  if (done.length) await rpc("mi_srv_trash", { p_done: done });
  return tot;
}
async function elimina(id: string, jwt: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Fail("Iscritto non valido");
  if ((await rpc("mi_can_delete", { p_id: id }, jwt)) !== true) throw new Fail("Permesso negato", 403);
  const r = await fetch(`${URL_DB}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: SRV });
  if (!r.ok && r.status !== 404) throw new Fail("Non riesco a eliminare l'account: riprova", 502);
  await pulisci().catch(() => 0);
  return { ok: true };
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Metodo non consentito" }), { status: 405, headers: h });
  try {
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "pulisci");
    if (action === "pulisci") return new Response(JSON.stringify({ ok: true, tolti: await pulisci() }), { headers: h });
    let uid = ""; try { uid = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub ?? ""; } catch { uid = ""; }
    if (!uid) throw new Fail("Accedi per continuare", 403);
    if (action === "elimina_me") return new Response(JSON.stringify(await elimina(uid, jwt)), { headers: h });
    if (action === "elimina_utente") return new Response(JSON.stringify(await elimina(String(body.id ?? ""), jwt)), { headers: h });
    throw new Fail("Azione non valida");
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail("Errore imprevisto", 500);
    return new Response(JSON.stringify({ error: f.message }), { status: f.status, headers: h });
  }
});
