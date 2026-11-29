// SunMex · funzione server (Supabase Edge Function "miccia")
// Azioni: pulisci (toglie dall'archivio i file dei messaggi esplosi), elimina_me (cancella il proprio account),
// elimina_utente (solo Tecnico: cancella un iscritto), crea_utente (solo Tecnico: account gratuito), invita (solo Tecnico: mail di invito),
// verifica (controlla su Stripe il primo pagamento dell'abbonamento, attiva l'accesso e manda la fattura con Fatture in Cloud), rinnovi (ogni 6 ore: rinnovi pagati, accesso prolungato e fattura),
// fattura (solo Tecnico: rifà una fattura non riuscita), pec_codice (manda alla PEC dell'attività il codice per confermarla), stato (solo Tecnico: controlla i collegamenti), vapid, spingi e prova (notifiche sul telefono). Chi può fare cosa lo decide il database.
// La chiave di Stripe (STRIPE_SECRET_KEY, meglio se limitata alla sola lettura di Checkout Sessions, Subscriptions e Invoices) sta solo nei Secrets di Supabase.
const URL_DB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const ORIGINS = ["https://www.sunmex.site", "https://sunmex.site", "https://www.micioshop.com", "https://micioshop.com", "http://localhost:8080", "http://127.0.0.1:8080", "http://127.0.0.1:8783"];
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
  await fetch(`${URL_DB}/storage/v1/object/sunmex-foto`, { method: "DELETE", headers: SRV, body: JSON.stringify({ prefixes: [`a/${id}.jpg`] }) }).catch(() => {});   // via anche la foto del profilo
  return { ok: true };
}

// ===== abbonamento dell'attività (mensile o annuale) =====
const STRIPE = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const STRIPE_URL = Deno.env.get("STRIPE_API_URL") ?? "https://api.stripe.com";
// importo minimo (IVA esclusa) di un pagamento valido: 20 € o 20 $ al mese, 200 € o 200 $ all'anno
const MIN: Record<string, number> = { eur: 2000, usd: 2000 };
async function stripe(path: string) {
  if (!STRIPE) throw new Fail("I pagamenti non sono ancora collegati: scrivi all'assistenza", 503);
  const r = await fetch(STRIPE_URL + path, { headers: { Authorization: `Bearer ${STRIPE}` } });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(r.status === 404 ? "Pagamento non trovato" : r.status === 403 ? "La chiave Stripe non ha il permesso per questa lettura" : "Stripe non risponde: riprova tra poco", r.status === 404 ? 404 : 502);
  return j;
}
const iso = (t: number | null | undefined) => t ? new Date(Number(t) * 1000).toISOString() : null;
// pagata = completata e pagata, e arriva da uno dei link di SunMex o ha almeno l'importo minimo
const pagata = (s: any, pr: any) => s && ["payment", "subscription"].includes(s.mode) && s.status === "complete" && s.payment_status === "paid" &&
  ((!!s.payment_link && [pr?.plink_eur, pr?.plink_eur_y, pr?.plink_usd, pr?.plink_usd_y].includes(s.payment_link)) ||
   (MIN[s.currency] !== undefined && Number(s.amount_subtotal ?? s.amount_total) >= MIN[s.currency]));
// legge l'abbonamento su Stripe: piano, inizio e fine del periodo pagato
function periodo(sub: any) {
  const it = sub?.items?.data?.[0] ?? {}, anno = it?.price?.recurring?.interval === "year";
  const from = sub?.current_period_start ?? it?.current_period_start, until = sub?.current_period_end ?? it?.current_period_end;
  const fallback = new Date(); fallback.setMonth(fallback.getMonth() + (anno ? 12 : 1));
  return { plan: anno ? "anno" : "mese", from: iso(from) ?? new Date().toISOString(), until: iso(until) ?? fallback.toISOString() };
}
async function verifica(body: any, uid: string, jwt: string) {
  const me = await rpc("mi_me", {}, jwt);
  if (me.access && me.subscribed) return { ok: true, access: true };
  let s: any = null;
  const pr = await rpc("mi_prices", {});
  const sid = String(body.session_id ?? "");
  if (sid) {
    if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(sid)) throw new Fail("Riferimento del pagamento non valido");
    s = await stripe(`/v1/checkout/sessions/${sid}`);
    const mine = s.client_reference_id === uid || String(s.customer_details?.email ?? "").toLowerCase() === me.email;
    if (!mine) throw new Fail("Questo pagamento appartiene a un altro account", 403);
  } else {   // «Ho già pagato»: si cerca tra i pagamenti completati con la stessa email o lo stesso account
    const l = await stripe(`/v1/checkout/sessions?status=complete&limit=20&customer_details[email]=${encodeURIComponent(me.email)}`);
    s = (l.data ?? []).find((x: any) => pagata(x, pr) && (!x.client_reference_id || x.client_reference_id === uid)) ?? null;
    if (!s) throw new Fail("Non trovo ancora un pagamento a tuo nome. Se hai appena pagato aspetta un minuto e riprova.", 404);
  }
  if (!pagata(s, pr)) throw new Fail("Il pagamento non risulta completato", 402);
  if (s.mode === "subscription") {
    // se la chiave non può leggere l'abbonamento, chi ha pagato entra lo stesso: il periodo si ricava dal link usato (mensile o annuale)
    let sub: any = null; try { sub = await stripe(`/v1/subscriptions/${s.subscription}`); } catch { sub = null; }
    const anno = [pr?.plink_eur_y, pr?.plink_usd_y].includes(s.payment_link), fine = new Date(); fine.setMonth(fine.getMonth() + (anno ? 12 : 1));
    const p = sub ? periodo(sub) : { plan: anno ? "anno" : "mese", from: new Date().toISOString(), until: fine.toISOString() };
    await rpc("mi_srv_sub", { p: { user: uid, ref: s.invoice ?? s.id, amount: Number(s.amount_total), currency: s.currency, plan: p.plan, sub: sub?.id ?? s.subscription, customer: sub?.customer ?? s.customer, status: sub?.status ?? "active", from: p.from, until: p.until } });
  } else {   // vecchia una tantum (link non più attivi): resta valida
    await rpc("mi_srv_paid", { p_user: uid, p_ref: s.id, p_amount: Number(s.amount_total), p_currency: s.currency });
  }
  const f = await fattura(uid).catch(() => ({ ok: false }));   // la fattura non blocca mai l'accesso: se non riesce, il Tecnico la rifà
  return { ok: true, access: true, fattura: f.ok === true };
}
// rinnovi: ogni 6 ore si ricontrollano su Stripe gli abbonamenti in scadenza; un rinnovo pagato prolunga l'accesso e fa la sua fattura
async function rinnovi() {
  const due: any[] = await rpc("mi_srv_due", {});
  let n = 0;
  for (const d of due) {
    try {
      const sub = await stripe(`/v1/subscriptions/${d.sub}?expand[]=latest_invoice`), p = periodo(sub), inv = sub.latest_invoice;
      if (inv && typeof inv === "object" && inv.status === "paid" && Number(inv.amount_paid) > 0) {
        const r = await rpc("mi_srv_sub", { p: { user: d.id, ref: inv.id, amount: Number(inv.amount_paid), currency: inv.currency, plan: p.plan, sub: sub.id, customer: sub.customer, status: sub.status, from: p.from, until: p.until } });
        if (r?.nuovo) { n++; await fattura(d.id).catch(() => ({ ok: false })); }
      } else await rpc("mi_srv_sub_status", { p_user: d.id, p_status: sub.status, p_until: null });   // non pagato: niente proroga
    } catch { /* si riprova al giro dopo */ }
  }
  return n;
}
// ===== fattura automatica con Fatture in Cloud =====
// FIC_ACCESS_TOKEN sta solo nei Secrets di Supabase (FIC_COMPANY_ID è facoltativo). Aliquote e conto si trovano da soli; si possono fissare con
// FIC_VAT_ID_EU, FIC_VAT_ID_EXTRA e FIC_PAYMENT_ACCOUNT_ID.
const FIC = Deno.env.get("FIC_ACCESS_TOKEN") ?? "", FIC_URL = Deno.env.get("FIC_API_URL") ?? "https://api-v2.fattureincloud.it";
let FIC_CO = Deno.env.get("FIC_COMPANY_ID") ?? "";
// senza FIC_COMPANY_ID l'azienda si ricava dal token (quella di Myvikon se il token ne vede più di una)
async function ficCompany() {
  if (FIC_CO) return FIC_CO;
  const r = await fetch(`${FIC_URL}/user/companies`, { headers: { Authorization: `Bearer ${FIC}`, Accept: "application/json" } }); const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(`Fatture in Cloud ${r.status}: token non valido o senza permessi`, 502);
  const cs: any[] = j?.data?.companies ?? [], c = cs.find((x) => String(x.vat_number ?? "").includes("02530810999") || /myvikon/i.test(String(x.name ?? ""))) ?? cs[0];
  if (!c) throw new Fail("Fatture in Cloud: il token non vede nessuna azienda", 502);
  FIC_CO = String(c.id); return FIC_CO;
}
async function fic(method: string, path: string, body?: unknown) {
  const r = await fetch(`${FIC_URL}/c/${await ficCompany()}${path}`, { method, headers: { Authorization: `Bearer ${FIC}`, "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(`Fatture in Cloud ${r.status}: ${String(j?.error?.message ?? j?.error?.validation_result ? JSON.stringify(j.error.validation_result ?? j.error.message) : "errore").slice(0, 220)}`, 502);
  return j;
}
// aliquota 0% «non soggetta» per le vendite fuori dall'Europa: natura N2.1/N2.x, o descrizione «art. 7-ter / non soggetta»
const zero = (v: any) => Number(v.value) === 0 && !v.is_disabled;
const testo = (v: any) => [v.description, v.notes, v.ei_description, v.name].filter(Boolean).join(" ");
const nonRev = (v: any) => !/^N6/i.test(String(v.ei_type ?? "")) && !/invers/i.test(testo(v));   // mai l'inversione contabile
const n2 = (v: any) => nonRev(v) && (/^N2/i.test(String(v.ei_type ?? "")) || /7.?ter|non sogg/i.test(testo(v)));
const n21 = (v: any) => nonRev(v) && (/^N2\.1/i.test(String(v.ei_type ?? "")) || /7.?ter/i.test(testo(v)));
// fa le fatture di tutti i pagamenti dell'iscritto che non ne hanno ancora una (il primo, i rinnovi, o la vecchia una tantum)
async function fattura(uid: string) {
  const u = await rpc("mi_srv_user", { p_user: uid });
  if (!u || !u.paid_at) throw new Fail("Pagamento non ancora registrato");
  const pend: any[] = [...(u.pending ?? [])];
  if (!u.payments && !u.invoice_id) pend.push({ id: null, ref: u.paid_ref, amount: u.paid_amount, currency: u.paid_currency, plan: null });
  if (!pend.length) return { ok: true, gia: true };
  const save = (p: any, id: string | null, num: string | null, err: string | null) => p.id
    ? rpc("mi_srv_pay_invoice", { p_id: p.id, p_inv: id, p_number: num, p_err: err }) : rpc("mi_srv_invoice", { p_user: uid, p_id: id, p_number: num, p_err: err });
  if (!FIC) { for (const p of pend) await save(p, null, null, "Fatture in Cloud non è ancora collegato"); return { ok: false }; }
  let last: any = { ok: true };
  for (const p of pend) { last = await unaFattura(u, p, save); if (!last.ok) break; }
  return last;
}
const giorno = (t: string | null) => t ? new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(t)) : "";
async function unaFattura(u: any, p: any, save: (p: any, id: string | null, num: string | null, err: string | null) => Promise<unknown>) {
  try {
    const b = u.billing ?? {}, usd = p.currency === "usd", gross = Number(p.amount) / 100;
    const vats: any[] = (await fic("GET", "/info/vat_types?fieldset=detailed")).data ?? [], on = (v: any) => !v.is_disabled;
    const fixed = Deno.env.get(usd ? "FIC_VAT_ID_EXTRA" : "FIC_VAT_ID_EU");
    const vat = fixed ? vats.find((v) => String(v.id) === fixed) ?? { id: Number(fixed), value: usd ? 0 : 22 }
      : usd ? vats.find((v) => zero(v) && n21(v)) ?? vats.find((v) => zero(v) && n2(v))
      : vats.find((v) => on(v) && Number(v.value) === 22);
    if (!vat) throw new Fail(usd ? "Su Fatture in Cloud manca un'aliquota 0% «non soggetta» (natura N2.1) per le vendite fuori dall'Europa" : "Su Fatture in Cloud non trovo l'aliquota 22%");
    const accs: any[] = (await fic("GET", "/info/payment_accounts")).data ?? [], accId = Deno.env.get("FIC_PAYMENT_ACCOUNT_ID");
    const acc = accId ? { id: Number(accId) } : accs.find((a) => /stripe/i.test(a.name ?? "")) ?? accs[0];
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());
    const italy = String(b.country_iso ?? "").toUpperCase() === "IT" || /^ital/i.test(b.country ?? "");
    const dal = p.from && p.until ? (italy ? ` dal ${giorno(p.from)} al ${giorno(p.until)}` : ` from ${giorno(p.from)} to ${giorno(p.until)}`) : "";
    const voce = p.plan === "anno" ? (italy ? "SunMex · abbonamento annuale" : "SunMex · yearly subscription") + dal
      : p.plan === "mese" ? (italy ? "SunMex · abbonamento mensile" : "SunMex · monthly subscription") + dal
      : italy ? "SunMex · accesso per sempre (pagamento una tantum)" : "SunMex · lifetime access (one-time payment)";
    const mk = (einv: boolean) => ({ data: {
      type: "invoice",
      entity: { name: b.name ?? u.name, address_street: b.street ?? "", address_postal_code: b.postal_code ?? "", address_city: b.city ?? "", address_province: b.province ?? "", country: b.country ?? (italy ? "Italia" : ""),
        ...(b.country_iso ? { country_iso: b.country_iso } : {}), email: u.email, tax_code: b.tax_code ?? "", vat_number: b.vat_number ?? "", e_invoice: einv, ...(einv ? { ei_code: italy ? (/^[A-Z0-9]{7}$/.test(u.biz?.sdi ?? "") ? u.biz.sdi : "0000000") : "XXXXXXX" } : {}), ...(einv && italy && u.biz?.pec ? { certified_email: u.biz.pec } : {}) },
      date: today, currency: { id: usd ? "USD" : "EUR" }, language: italy ? { code: "it", name: "Italiano" } : { code: "en", name: "English" },
      subject: `SunMex ${p.ref ?? ""}`.trim(), visible_subject: "SunMex", e_invoice: einv, ...(einv ? { ei_data: { payment_method: "MP08" } } : {}),
      use_gross_prices: true,   // l'importo pagato è IVA compresa: l'imponibile lo calcola Fatture in Cloud, così il totale torna sempre con quanto pagato
      items_list: [{ name: voce, qty: 1, gross_price: gross, vat: { id: vat.id } }],
      payments_list: [acc ? { amount: gross, due_date: today, paid_date: today, status: "paid", payment_account: { id: acc.id } } : { amount: gross, due_date: today, status: "not_paid" }],
    } });
    const einv = italy ? !!(b.tax_code || b.vat_number) : true;   // fattura elettronica solo se ci sono i dati per farla
    let doc: any;
    try { doc = (await fic("POST", "/issued_documents", mk(einv))).data; }
    catch (e) { if (!einv) throw e; doc = (await fic("POST", "/issued_documents", mk(false))).data; }
    const num = `${doc.number ?? ""}${doc.numeration ?? ""}`;
    let err: string | null = null;
    try {   // invio per email all'iscritto, con il PDF allegato
      const ed: any = (await fic("GET", `/issued_documents/${doc.id}/email`)).data ?? {};
      await fic("POST", `/issued_documents/${doc.id}/email`, { data: { ...(ed.default_sender_email?.id ? { sender_id: ed.default_sender_email.id } : { sender_email: ed.default_sender_email?.email }), recipient_email: u.email,
        subject: ed.subject || "La tua fattura SunMex", body: ed.body || "In allegato la fattura del tuo abbonamento SunMex. Grazie!", include: { document: true, delivery_note: false, attachment: false, accompanying_invoice: false }, attach_pdf: true, send_copy: false } });
    } catch (e) { err = "Fattura creata ma email non inviata: " + (e as Error).message; }
    await save(p, String(doc.id), num, err);
    return { ok: true, numero: num, email: !err };
  } catch (e) {
    await save(p, null, null, (e as Error).message).catch(() => {});
    return { ok: false, error: (e as Error).message };
  }
}
// ===== controllo dei collegamenti (solo Tecnico): dice se le chiavi nei Secrets funzionano, senza mai mostrarle =====
async function stato() {
  const out: any = { stripe: false, abbonamenti: false, fic: false };
  if (!STRIPE) out.stripe_err = "Manca STRIPE_SECRET_KEY nei Secrets";
  else {
    try { await stripe("/v1/checkout/sessions?limit=1"); out.stripe = true; } catch { out.stripe_err = "La chiave Stripe non è valida o non può leggere le Checkout Sessions"; }
    try { await stripe("/v1/subscriptions?limit=1"); await stripe("/v1/invoices?limit=1"); out.abbonamenti = true; }
    catch { out.abbonamenti_err = "La chiave Stripe non può leggere abbonamenti e fatture: su Stripe, nella chiave limitata, metti «Lettura» su Subscriptions e Invoices"; }
  }
  if (!FIC) out.fic_err = "Manca FIC_ACCESS_TOKEN nei Secrets";
  else try {
    const vats: any[] = (await fic("GET", "/info/vat_types?fieldset=detailed")).data ?? [], on = (v: any) => !v.is_disabled;
    out.fic = true; out.iva22 = vats.some((v) => on(v) && Number(v.value) === 22); out.iva0 = vats.some((v) => zero(v) && n2(v));
    out.conto = (((await fic("GET", "/info/payment_accounts")).data ?? []) as any[]).length > 0;
  } catch (e) { out.fic_err = (e as Error).message; }
  return out;
}
// ===== notifiche sul telefono (web push senza contenuto: solo «hai un nuovo messaggio») =====
// Le chiavi VAPID le genera questa funzione la prima volta e restano nel database, leggibili solo dal server.
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const PUSH_OK = new RegExp(`^([a-z0-9-]+\\.)*(googleapis\\.com|push\\.services\\.mozilla\\.com|push\\.apple\\.com|notify\\.windows\\.com${Deno.env.get("PUSH_TEST_HOST") ? "|" + Deno.env.get("PUSH_TEST_HOST")!.replace(/[.:]/g, "\\$&") : ""})$`);
async function vapid() {
  let v = await rpc("mi_srv_vapid", {});
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = await rpc("mi_srv_vapid", { p_pub: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey))), p_priv: await crypto.subtle.exportKey("jwk", kp.privateKey) });
  }
  return v as { pub: string; priv: JsonWebKey };
}
async function spingi() {
  const eps: string[] = await rpc("mi_srv_push_take", {});
  if (!eps.length) return 0;
  return (await manda(eps)).filter((x) => x.ok).length;
}
// manda l'avviso (senza contenuto) a ogni dispositivo e annota la risposta del servizio di notifiche (Apple, Google, Mozilla, Microsoft)
async function manda(eps: string[]) {
  const out: { host: string; status: number; ok: boolean }[] = [];
  const v = await vapid(), key = await crypto.subtle.importKey("jwk", v.priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const enc = (o: unknown) => b64u(new TextEncoder().encode(JSON.stringify(o))), gone: string[] = [];
  for (const ep of eps) {
    try {
      const u = new URL(ep); if (!PUSH_OK.test(u.host) || (u.protocol !== "https:" && !Deno.env.get("PUSH_TEST_HOST"))) { gone.push(ep); continue; }
      const head = `${enc({ typ: "JWT", alg: "ES256" })}.${enc({ aud: u.origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:info@sunmex.site" })}`;
      const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head)));
      const r = await fetch(ep, { method: "POST", body: new Uint8Array(0), headers: { TTL: "86400", Urgency: "high", "Content-Length": "0", Authorization: `vapid t=${head}.${b64u(sig)}, k=${v.pub}` } });
      await r.body?.cancel();
      if (r.status === 404 || r.status === 410) gone.push(ep);
      out.push({ host: u.host, status: r.status, ok: r.ok });
      await rpc("mi_srv_push_status", { p_endpoint: ep, p_status: r.status }).catch(() => {});
    } catch { out.push({ host: "?", status: 0, ok: false }); }
  }
  if (gone.length) await rpc("mi_srv_push_gone", { p_endpoints: gone });
  return out;
}
// avviso di prova sui miei dispositivi: parte dopo qualche secondo, così si fa in tempo a uscire dall'app per vederlo
async function prova(jwt: string, secs: number) {
  const eps: string[] = await rpc("mi_push_mine", {}, jwt);
  if (!eps.length) throw new Fail("Su questo account non ci sono dispositivi con le notifiche attive", 404);
  await new Promise((r) => setTimeout(r, Math.min(15, Math.max(0, secs)) * 1000));
  return { ok: true, invii: await manda(eps) };
}
// ===== PEC dell'attività confermata con un codice =====
// la mail parte dalla casella indicata nei Secrets (SMTP_HOST, SMTP_PORT=465, SMTP_USER, SMTP_PASS, SMTP_FROM facoltativo): meglio una PEC, così arriva anche alle PEC che accettano solo PEC
async function mandaMail(to: string, subject: string, text: string) {
  const test = Deno.env.get("MAIL_TEST_URL");   // solo nei test locali
  if (test) { const r = await fetch(test, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, subject, text }) }); if (!r.ok) throw new Error("mail di prova"); return; }
  const host = Deno.env.get("SMTP_HOST"), user = Deno.env.get("SMTP_USER"), pass = Deno.env.get("SMTP_PASS");
  if (!host || !user || !pass) throw new Fail("L'invio dei codici PEC non è ancora attivo: scrivi all'Assistenza, conferma la PEC a mano", 503);
  const port = Number(Deno.env.get("SMTP_PORT") ?? 465);
  const nodemailer: any = (await import("npm:nodemailer@6.9.16")).default;
  const t = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
  await t.sendMail({ from: `SunMex <${Deno.env.get("SMTP_FROM") ?? user}>`, to, subject, text });
}
async function pecCodice(jwt: string) {
  const me = await rpc("mi_me", {}, jwt);   // chi chiede lo dice il database, non il browser
  if (!me?.id) throw new Fail("Accedi per continuare", 403);
  const c = await rpc("mi_srv_pec_code", { p_user: me.id });
  const text = `Gentile ${c.titolare ?? ""},\n\nper confermare la PEC dell'attività «${c.name}» su SunMex scrivi questo codice nell'app:\n\n    ${c.code}\n\nIl codice vale 30 minuti. Se non hai chiesto tu l'iscrizione a SunMex ignora questo messaggio: senza il codice la PEC non viene collegata.\n\nSunMex · Myvikon S.r.l. · info@sunmex.site\n\n---\nTo confirm this certified email (PEC) on SunMex, enter the code above in the app. It is valid for 30 minutes.`;
  try { await mandaMail(c.pec, `SunMex · codice di conferma PEC ${c.code}`, text); }
  catch (e) { if (e instanceof Fail) throw e; throw new Fail("Non riesco a mandare il codice alla PEC adesso: riprova tra qualche minuto", 502); }
  return { ok: true, pec: c.pec };
}
// ===== account gratuito creato dal Tecnico =====
// invito: mail con il link per scegliere la password ed entrare nell'app (chi ha già attivato l'account riceve invece la mail per la nuova password)
const SITE = Deno.env.get("APP_URL") ?? "https://www.sunmex.site/";
async function invito(email: string, data?: unknown) {
  const r = await fetch(`${URL_DB}/auth/v1/invite?redirect_to=${encodeURIComponent(SITE)}`, { method: "POST", headers: SRV, body: JSON.stringify({ email, ...(data ? { data } : {}) }) });
  const j: any = await r.json().catch(() => ({}));
  return { ok: r.ok, id: j.id ?? j.user?.id, j };
}
async function invita(id: string, jwt: string) {
  if ((await rpc("mi_is_admin", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Fail("Iscritto non valido");
  const u = await rpc("mi_srv_user", { p_user: id });
  if (!u?.email) throw new Fail("Iscritto non trovato", 404);
  if ((await invito(u.email)).ok) return { ok: true, tipo: "invito" };
  const m = await fetch(`${URL_DB}/auth/v1/recover?redirect_to=${encodeURIComponent(SITE)}`, { method: "POST", headers: { apikey: ANON || SERVICE, "Content-Type": "application/json" }, body: JSON.stringify({ email: u.email }) });
  if (!m.ok) throw new Fail("Non riesco a mandare la mail adesso: riprova tra qualche minuto", 502);
  return { ok: true, tipo: "password" };
}
async function creaUtente(body: any, uid: string, jwt: string) {
  if ((await rpc("mi_is_admin", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
  const name = String(body.name ?? "").trim().slice(0, 40), email = String(body.email ?? "").trim().toLowerCase(), pw = String(body.password ?? "");
  if (name.length < 2) throw new Fail("Scrivi il nome");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Fail("Email non valida");
  if (pw && pw.length < 8) throw new Fail("La password provvisoria deve avere almeno 8 caratteri");
  if (!pw) {   // senza password provvisoria: parte l'invito per email, la password la sceglie la persona
    const i = await invito(email, { name, app: "miccia", creato_da: "tecnico" });
    if (!i.ok || !i.id) throw new Fail(/already|registered|exists/i.test(JSON.stringify(i.j)) ? "Questa email è già registrata" : "Non riesco a creare l'account: riprova", 400);
    await rpc("mi_srv_free", { p_user: i.id, p_name: name, p_by: uid });
    return { ok: true, mail: true };
  }
  const password = pw;
  const r = await fetch(`${URL_DB}/auth/v1/admin/users`, { method: "POST", headers: SRV, body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { name, app: "miccia", creato_da: "tecnico" } }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(/already|registered|exists/i.test(JSON.stringify(j)) ? "Questa email è già registrata" : "Non riesco a creare l'account: riprova", 400);
  await rpc("mi_srv_free", { p_user: j.id ?? j.user?.id, p_name: name, p_by: uid });
  return { ok: true, mail: false };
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
    if (action === "spingi") return new Response(JSON.stringify({ ok: true, avvisi: await spingi() }), { headers: h });
    if (action === "rinnovi") return new Response(JSON.stringify({ ok: true, rinnovati: await rinnovi() }), { headers: h });
    let uid = ""; try { uid = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub ?? ""; } catch { uid = ""; }
    if (!uid) throw new Fail("Accedi per continuare", 403);
    if (action === "vapid") return new Response(JSON.stringify({ key: (await vapid()).pub }), { headers: h });
    if (action === "verifica") return new Response(JSON.stringify(await verifica(body, uid, jwt)), { headers: h });
    if (action === "fattura") {   // il Tecnico rifà una fattura non riuscita
      if ((await rpc("mi_is_admin", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
      const f: any = await fattura(String(body.id ?? "")); if (!f.ok) throw new Fail(f.error ?? "Fattura non riuscita: controlla il collegamento con Fatture in Cloud", 502);
      return new Response(JSON.stringify(f), { headers: h });
    }
    if (action === "stato") {
      if ((await rpc("mi_is_admin", {}, jwt)) !== true) throw new Fail("Permesso negato", 403);
      return new Response(JSON.stringify(await stato()), { headers: h });
    }
    if (action === "prova") return new Response(JSON.stringify(await prova(jwt, Number(body.secs ?? 8))), { headers: h });
    if (action === "pec_codice") return new Response(JSON.stringify(await pecCodice(jwt)), { headers: h });
    if (action === "invita") return new Response(JSON.stringify(await invita(String(body.id ?? ""), jwt)), { headers: h });
    if (action === "crea_utente") return new Response(JSON.stringify(await creaUtente(body, uid, jwt)), { headers: h });
    if (action === "elimina_me") return new Response(JSON.stringify(await elimina(uid, jwt)), { headers: h });
    if (action === "elimina_utente") return new Response(JSON.stringify(await elimina(String(body.id ?? ""), jwt)), { headers: h });
    throw new Fail("Azione non valida");
  } catch (e) {
    const f = e instanceof Fail ? e : new Fail("Errore imprevisto", 500);
    return new Response(JSON.stringify({ error: f.message }), { status: f.status, headers: h });
  }
});
