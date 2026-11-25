// MicioShop · Felpe · collegamento a Printful (Supabase Edge Function "printful")
// Azioni dello staff (token dello staff verificato dal database): stato, catalogo, stima, invia (bozza), conferma, aggiorna, webhook_setup.
// Notifiche di Printful (spedizione, problemi): POST ?k=<chiave> senza token, chiave derivata dal segreto del server.
// La chiave PRINTFUL_TOKEN sta solo nei Secrets di Supabase: mai nel browser.
// Printful addebita la carta del negozio solo alla CONFERMA dell'ordine: prima lo creiamo in bozza.

const URL_DB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const TOKEN = Deno.env.get("PRINTFUL_TOKEN") ?? "";
const PF = Deno.env.get("PRINTFUL_API_URL") ?? "https://api.printful.com";
const ORIGINS = ["https://www.micioshop.com", "https://micioshop.com", "http://localhost:8080", "http://127.0.0.1:8080", "http://127.0.0.1:8781"];

class Fail extends Error { constructor(msg: string, public status = 400) { super(msg); } }
const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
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
async function hookKey() {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SERVICE + "|printful-webhook"));
  return [...new Uint8Array(b)].slice(0, 16).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function pf(method: string, path: string, body?: unknown) {
  if (!TOKEN) throw new Fail("Printful non è collegato: manca la chiave PRINTFUL_TOKEN nei Secrets di Supabase", 503);
  const r = await fetch(PF + path, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = typeof j?.result === "string" ? j.result : j?.error?.message ?? "";
    throw new Fail(`Printful risponde ${r.status}${m ? ": " + clean(m, 200) : ""}`, r.status === 401 ? 502 : 400);
  }
  return j.result;
}
const STATUS: Record<string, string> = { draft: "bozza_printful", pending: "in_produzione", inprocess: "in_produzione", partial: "in_produzione", onhold: "problema", failed: "problema", canceled: "problema", fulfilled: "spedito" };
const costsOf = (c: any) => c ? { currency: c.currency, subtotal: c.subtotal, shipping: c.shipping, vat: c.vat, tax: c.tax, total: c.total } : undefined;

async function fileUrl(it: any) {
  if (it.design_path) return `${URL_DB}/storage/v1/object/public/felpe/${String(it.design_path).split("/").map(encodeURIComponent).join("/")}`;
  if (!it.upload_path) throw new Fail("Riga senza immagine");
  if (it.upload_ok !== true) throw new Fail("Prima approva l'immagine del cliente");
  const r = await fetch(`${URL_DB}/storage/v1/object/sign/felpe-clienti/${String(it.upload_path).split("/").map(encodeURIComponent).join("/")}`,
    { method: "POST", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 1209600 }) });
  const j: any = await r.json().catch(() => ({}));
  const u = j.signedURL ?? j.signedUrl;
  if (!r.ok || !u) throw new Fail("Non riesco a preparare il link dell'immagine del cliente");
  return u.startsWith("http") ? u : `${URL_DB}/storage/v1${u.startsWith("/") ? "" : "/"}${u}`;
}
async function build(orderId: string, forReal: boolean) {
  const d = await rpc("felpe_printful_payload", { p_order: orderId });
  const o = d.order;
  if (forReal) {
    if (o.status === "annullato") throw new Fail("Ordine annullato");
    if (o.payment_status !== "pagato") throw new Fail("Si manda in stampa solo un ordine pagato");
    if (o.printful_order_id) throw new Fail("L'ordine è già su Printful");
    if (o.status !== "pronto_stampa") throw new Fail("L'ordine non è pronto per la stampa (controlla le immagini)");
  }
  const items = [];
  for (const it of d.items) {
    if (!it.variant_id) throw new Fail(`Manca la variante Printful per «${it.title}»: controlla il modello nell'Admin`);
    items.push({ variant_id: it.variant_id, quantity: it.qty, retail_price: (it.unit_cents / 100).toFixed(2), name: clean(it.title, 100), external_id: String(it.id).replace(/-/g, "").slice(0, 32),
      files: [{ type: it.placement || "front", url: forReal || it.design_path ? await fileUrl(it) : "https://example.com/anteprima.png" }] });
  }
  const rc = Object.fromEntries(Object.entries(o.recipient).filter(([, v]) => v != null && v !== ""));
  return { o, body: { external_id: o.code, shipping: "STANDARD", recipient: rc, items } };
}

async function staff(action: string, body: any) {
  if (action === "stato") {
    const s = await pf("GET", "/stores");
    return { ok: true, stores: (Array.isArray(s) ? s : [s]).map((x: any) => ({ id: x?.id, name: x?.name, type: x?.type })) };
  }
  if (action === "catalogo") {
    const id = Number(body.product_id);
    if (!Number.isInteger(id) || id <= 0) throw new Fail("Numero prodotto Printful non valido");
    const r = await pf("GET", `/products/${id}`);
    const colors: Record<string, any> = {};
    for (const v of r.variants ?? []) {
      const c = colors[v.color] ??= { name: v.color, hex: v.color_code, variants: {}, prices: {}, stock: {} };
      c.variants[v.size] = v.id; c.prices[v.size] = v.price; c.stock[v.size] = v.in_stock;
    }
    const sizes = [...new Set((r.variants ?? []).map((v: any) => v.size))];
    return { product: { id: r.product?.id, title: r.product?.title, brand: r.product?.brand, model: r.product?.model, image: r.product?.image, currency: r.product?.currency,
      placements: (r.product?.files ?? []).map((f: any) => f.type) }, sizes, colors: Object.values(colors) };
  }
  if (action === "stima") {
    const { body: b } = await build(body.order_id, false);
    const r = await pf("POST", "/orders/estimate-costs", b);
    await rpc("felpe_printful_set", { p_order: body.order_id, p: { costs: costsOf(r.costs), event: "stima" } });
    return { costs: costsOf(r.costs) };
  }
  if (action === "invia") {
    const { body: b } = await build(body.order_id, true);
    const r = await pf("POST", "/orders?confirm=false", b);
    await rpc("felpe_printful_set", { p_order: body.order_id, p: { printful_order_id: r.id, printful_status: r.status, costs: costsOf(r.costs), status: "bozza_printful", event: "bozza_printful" } });
    return { printful_order_id: r.id, costs: costsOf(r.costs), dashboard: r.dashboard_url };
  }
  if (action === "conferma") {
    const d = await rpc("felpe_printful_payload", { p_order: body.order_id });
    if (!d.order.printful_order_id) throw new Fail("Prima crea la bozza su Printful");
    if (d.order.payment_status !== "pagato") throw new Fail("L'ordine non risulta pagato");
    const r = await pf("POST", `/orders/${d.order.printful_order_id}/confirm`);
    await rpc("felpe_printful_set", { p_order: body.order_id, p: { printful_status: r.status, costs: costsOf(r.costs), status: STATUS[r.status] ?? "in_produzione", event: "confermato_printful" } });
    return { status: r.status, costs: costsOf(r.costs) };
  }
  if (action === "aggiorna") {
    const d = await rpc("felpe_printful_payload", { p_order: body.order_id });
    if (!d.order.printful_order_id) throw new Fail("L'ordine non è ancora su Printful");
    const r = await pf("GET", `/orders/${d.order.printful_order_id}`);
    const sh = (r.shipments ?? [])[0];
    await rpc("felpe_printful_set", { p_order: body.order_id, p: { printful_status: r.status, costs: costsOf(r.costs), status: STATUS[r.status], event: "aggiornato",
      carrier: sh?.carrier, tracking_number: sh?.tracking_number, tracking_url: sh?.tracking_url } });
    return { status: r.status, shipments: (r.shipments ?? []).length };
  }
  if (action === "webhook_setup") {
    const url = `${URL_DB}/functions/v1/printful?k=${await hookKey()}`;
    await pf("POST", "/webhooks", { url, types: ["package_shipped", "package_returned", "order_failed", "order_canceled", "order_put_hold", "order_remove_hold", "order_updated"] });
    return { ok: true };
  }
  throw new Fail("Azione non valida");
}

async function webhook(ev: any) {
  const o = ev?.data?.order ?? {};
  const code = clean(o.external_id, 32);
  if (!code) return;
  const id = await rpc("felpe_order_by_code", { p_code: code });
  if (!id) return;
  const t = String(ev.type ?? "");
  const sh = ev?.data?.shipment ?? {};
  const p: Record<string, unknown> = { printful_status: o.status, event: t };
  if (t === "package_shipped") Object.assign(p, { status: "spedito", carrier: sh.carrier, tracking_number: sh.tracking_number, tracking_url: sh.tracking_url });
  else if (["order_failed", "order_canceled", "order_put_hold", "package_returned"].includes(t)) Object.assign(p, { status: "problema", reason: clean(ev?.data?.reason, 200) });
  else if (t === "order_remove_hold" || t === "order_updated") { if (STATUS[o.status] && STATUS[o.status] !== "spedito") p.status = STATUS[o.status]; }
  await rpc("felpe_printful_set", { p_order: id, p });
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Metodo non consentito" }), { status: 405, headers: h });
  const k = new URL(req.url).searchParams.get("k");
  try {
    if (k !== null) {
      if (k !== await hookKey()) return new Response("{}", { status: 403, headers: h });
      await webhook(await req.json().catch(() => ({})));
      return new Response(JSON.stringify({ ok: true }), { headers: h });
    }
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt || (await rpc("felpe_staff_ok", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
    const body = await req.json().catch(() => ({}));
    return new Response(JSON.stringify(await staff(String(body.action ?? ""), body)), { headers: h });
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail("Errore imprevisto", 500);
    return new Response(JSON.stringify({ error: f.message }), { status: f.status, headers: h });
  }
});
