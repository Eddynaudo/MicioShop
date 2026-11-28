// Miccia · funzione server (Supabase Edge Function "miccia")
// Azioni: pulisci (toglie dall'archivio i file dei messaggi esplosi), elimina_me (cancella il proprio account),
// elimina_utente (solo Tecnico: cancella un iscritto), crea_utente (solo Tecnico: account gratuito),
// verifica (controlla su Stripe il pagamento una tantum e attiva l'accesso). Chi può fare cosa lo decide il database.
// La chiave di Stripe (STRIPE_SECRET_KEY, meglio se limitata alla sola lettura delle Checkout Sessions) sta solo nei Secrets di Supabase.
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

// ===== pagamento una tantum =====
const STRIPE = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const STRIPE_URL = Deno.env.get("STRIPE_API_URL") ?? "https://api.stripe.com";
const PRICE: Record<string, number> = { eur: 1200, usd: 1500 };
async function stripe(path: string) {
  if (!STRIPE) throw new Fail("I pagamenti non sono ancora collegati: scrivi all'assistenza", 503);
  const r = await fetch(STRIPE_URL + path, { headers: { Authorization: `Bearer ${STRIPE}` } });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(r.status === 404 ? "Pagamento non trovato" : "Stripe non risponde: riprova tra poco", r.status === 404 ? 404 : 502);
  return j;
}
const pagata = (s: any) => s && s.mode === "payment" && s.status === "complete" && s.payment_status === "paid" && PRICE[s.currency] !== undefined && Number(s.amount_total) >= PRICE[s.currency];
async function verifica(body: any, uid: string, jwt: string) {
  const me = await rpc("mi_me", {}, jwt);
  if (me.access) return { ok: true, access: true };
  let s: any = null;
  const sid = String(body.session_id ?? "");
  if (sid) {
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(sid)) throw new Fail("Riferimento del pagamento non valido");
    s = await stripe(`/v1/checkout/sessions/${sid}`);
    const mine = s.client_reference_id === uid || String(s.customer_details?.email ?? "").toLowerCase() === me.email;
    if (!mine) throw new Fail("Questo pagamento appartiene a un altro account", 403);
  } else {   // «Ho già pagato»: si cerca tra i pagamenti completati con la stessa email o lo stesso account
    const l = await stripe(`/v1/checkout/sessions?status=complete&limit=20&customer_details[email]=${encodeURIComponent(me.email)}`);
    s = (l.data ?? []).find((x: any) => pagata(x) && (!x.client_reference_id || x.client_reference_id === uid)) ?? null;
    if (!s) throw new Fail("Non trovo ancora un pagamento a tuo nome. Se hai appena pagato aspetta un minuto e riprova.", 404);
  }
  if (!pagata(s)) throw new Fail("Il pagamento non risulta completato", 402);
  await rpc("mi_srv_paid", { p_user: uid, p_ref: s.id, p_amount: Number(s.amount_total), p_currency: s.currency });
  return { ok: true, access: true };
}
// ===== account gratuito creato dal Tecnico =====
async function creaUtente(body: any, uid: string, jwt: string) {
  if ((await rpc("mi_is_admin", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
  const name = String(body.name ?? "").trim().slice(0, 40), email = String(body.email ?? "").trim().toLowerCase(), pw = String(body.password ?? "");
  if (name.length < 2) throw new Fail("Scrivi il nome");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Fail("Email non valida");
  if (pw && pw.length < 8) throw new Fail("La password provvisoria deve avere almeno 8 caratteri");
  const password = pw || crypto.randomUUID() + "Aa1!";
  const r = await fetch(`${URL_DB}/auth/v1/admin/users`, { method: "POST", headers: SRV, body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { name, app: "miccia", creato_da: "tecnico" } }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(/already|registered|exists/i.test(JSON.stringify(j)) ? "Questa email è già registrata" : "Non riesco a creare l'account: riprova", 400);
  await rpc("mi_srv_free", { p_user: j.id ?? j.user?.id, p_name: name, p_by: uid });
  let mail = false;
  if (!pw) {   // senza password provvisoria: parte la mail per sceglierla
    const m = await fetch(`${URL_DB}/auth/v1/recover`, { method: "POST", headers: { apikey: ANON || SERVICE, "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    mail = m.ok;
  }
  return { ok: true, mail };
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
    if (action === "verifica") return new Response(JSON.stringify(await verifica(body, uid, jwt)), { headers: h });
    if (action === "crea_utente") return new Response(JSON.stringify(await creaUtente(body, uid, jwt)), { headers: h });
    if (action === "elimina_me") return new Response(JSON.stringify(await elimina(uid, jwt)), { headers: h });
    if (action === "elimina_utente") return new Response(JSON.stringify(await elimina(String(body.id ?? ""), jwt)), { headers: h });
    throw new Fail("Azione non valida");
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail("Errore imprevisto", 500);
    return new Response(JSON.stringify({ error: f.message }), { status: f.status, headers: h });
  }
});
