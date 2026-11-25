"use strict";
/* MicioShop · Area staff (tecnico, titolare, autista)
   Accesso con nome utente e password (+ codice di Google Authenticator se attivo).
   Ogni permesso è controllato dal database: qui c'è solo l'interfaccia. */
window.Staff = (() => {
  const st = { me: undefined, mfa: false, tab: null, day: null, timer: null, drivers: [], filt: { ordini: { s: "aperti", q: "" }, abbonamenti: { s: "attivo", q: "" }, magazzino: { sp: "", cat: "", low: false, q: "" } }, month: null, cache: {} };
  const ROLE = { tecnico: "Tecnico", titolare: "Titolare", autista: "Autista" };
  const TABS_MGR = [["giro", "Giro del giorno"], ["ordini", "Ordini"], ["abbonamenti", "Abbonamenti"], ["clienti", "Clienti"], ["magazzino", "Magazzino"], ["promozioni", "Promozioni e codici"], ["incassi", "Incassi"], ["impostazioni", "Impostazioni"], ["account", "Account"], ["sicurezza", "Sicurezza"]];
  const TABS_DRV = [["giro", "Il mio giro"], ["sicurezza", "Sicurezza"]];
  /* Linea Regali: schede nuove in testa, quelle del negozio pet restano raggiungibili dall'«Archivio pet» */
  const regali = () => S.settings.businessLine === "regali" && !!window.StaffRegali;
  /* Linea Felpe: l'unica attiva sul sito (negozio pet e Regali tolti) */
  const felpe = () => S.settings.businessLine === "felpe" && !!window.StaffFelpe;
  const TABS_FE_MGR = [["fordini", "Ordini"], ["fgrafiche", "Grafiche"], ["fmodelli", "Modelli felpa"], ["fmessaggi", "Messaggi"], ["clienti", "Clienti"], ["fincassi", "Incassi"],
    ["fimpostazioni", "Impostazioni"], ["account", "Account"], ["sicurezza", "Sicurezza"]];
  const PET_TABS = ["giro", "ordini", "abbonamenti", "magazzino", "promozioni", "incassipet"];
  const TABS_RG_MGR = [["oggi", "Oggi"], ["richieste", "Richieste e proposte"], ["regali", "Ordini regalo"], ["consegne", "Consegne"], ["partner", "Partner"], ["catalogo", "Catalogo"],
    ["messaggi", "Messaggi"], ["clienti", "Clienti"], ["incassi", "Incassi"], ["regole", "Regole regali"], ["impostazioni", "Impostazioni"], ["account", "Account"], ["sicurezza", "Sicurezza"], ["archivio", "Archivio pet"]];
  const TABS_RG_DRV = [["consegne", "Le mie consegne"], ["giro", "Giro pet"], ["sicurezza", "Sicurezza"]];
  const isMgr = () => st.me && ["tecnico", "titolare"].includes(st.me.role);
  const ORDER_SEL = "*, order_items(*), driver:profiles!orders_driver_id_fkey(name)";

  /* ----- accesso ----- */
  async function loadMe() {
    const { data: { session } } = await sb.auth.getSession();
    st.me = null; st.mfa = false;
    if (!session) return;
    const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (a && a.nextLevel === "aal2" && a.currentLevel !== "aal2") { st.mfa = true; return; }
    const p = ok(await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle());
    if (p && p.active) st.me = p; else await sb.auth.signOut();
  }
  const loginView = () => `<div class="wrap"><div class="card pad login">
    <h1 style="font-size:1.8rem">Area staff</h1><p class="muted">Per titolare, autisti e tecnico.</p>
    <form id="loginf"><label class="f"><span>Nome utente</span><input class="in" id="lu" autocomplete="username" autocapitalize="off" required></label>
    <label class="f"><span>Password</span><input class="in" id="lp" type="password" autocomplete="current-password" required></label>
    <button class="btn btn-pri btn-block" data-act="slogin">Entra</button></form>
    <p class="small" style="margin-top:14px"><a href="#/">← Torna al negozio</a></p></div></div>`;
  const mfaView = () => `<div class="wrap"><div class="card pad login">
    <h1 style="font-size:1.6rem">Codice di verifica</h1><p class="muted">Apri Google Authenticator e scrivi il codice di 6 cifre di MicioShop.</p>
    <label class="f"><span>Codice</span><input class="in" id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="7" style="font-size:1.4rem;letter-spacing:.3em;text-align:center"></label>
    <button class="btn btn-pri btn-block" data-act="smfa">Verifica</button>
    <p class="small" style="margin-top:14px"><button class="lnk" data-act="slogout">Esci</button></p></div></div>`;

  /* ----- guscio ----- */
  function shell(tabs, tab) {
    return `<div class="wrap staff">
      <div class="sbar" style="justify-content:space-between">
        <div><h1 style="font-size:1.6rem;margin:0">Area staff</h1><div class="muted small">${esc(st.me.name)} · ${ROLE[st.me.role]}</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${isMgr() && !regali() && !felpe() ? `<button class="btn btn-lilac btn-sm" data-act="sphone">📞 Ordine telefonico</button>` : ""}${isMgr() && regali() ? `<a class="btn btn-ghost btn-sm" href="#/crea" target="_blank" rel="noopener">+ Richiesta per un cliente</a>` : ""}<button class="btn btn-ghost btn-sm" data-act="slogout" title="Esci dall'area staff e torna al negozio">Esci</button></div>
      </div>
      <nav class="stabs" aria-label="Sezioni staff">${tabs.filter(t => !t[2]).map(([k, l]) => `<a href="#/staff/${k}" class="${k === tab ? "on" : ""}">${l}${k === "ordini" && st.cache.disputes ? `<span class="b">${st.cache.disputes}</span>` : ""}${k === "promozioni" && st.cache.proposals ? `<span class="b">${st.cache.proposals}</span>` : ""}${k === "oggi" && st.cache.rgTodo ? `<span class="b">${st.cache.rgTodo}</span>` : ""}${k === "fordini" && st.cache.feTodo ? `<span class="b">${st.cache.feTodo}</span>` : ""}</a>`).join("")}${tabs.some(t => t[2] && t[0] === tab) ? `<a href="#/staff/${tab}" class="on">Archivio pet · ${PET_LABEL[tab]}</a>` : ""}</nav>
      <div id="spane"><div class="loading"><span class="spin"></span></div></div></div>`;
  }
  async function render(tab, isNew) {
    if (st.me === undefined) await loadMe();
    const app = $("#app");
    clearInterval(st.timer);
    if (!st.me) { app.innerHTML = st.mfa ? mfaView() : loginView(); return; }
    const tabs = felpe() ? (isMgr() ? TABS_FE_MGR : [["sicurezza", "Sicurezza"]]) : regali() ? (isMgr() ? [...TABS_RG_MGR, ...PET_TABS.map(k => [k, "", 1])] : TABS_RG_DRV) : (isMgr() ? TABS_MGR : TABS_DRV);
    if (felpe() && isMgr() && isNew) { try { const d = await rpc("felpe_dashboard"); st.cache.feTodo = d.da_approvare + d.senza_link + d.pronti_stampa + d.bozze_printful + d.problemi; } catch { st.cache.feTodo = 0; } }
    else if (regali() && isMgr() && isNew) { try { const d = await rpc("gift_dashboard"); st.cache.rgTodo = d.richieste_nuove + d.bozze_da_inviare + d.eccezioni + d.da_preparare; } catch { st.cache.rgTodo = 0; } }
    else if (isMgr() && isNew) { try { st.cache.promos = await rpc("promo_list"); st.cache.proposals = st.cache.promos.filter(x => x.status === "proposta").length; } catch { st.cache.proposals = 0; } }
    if (tab === "codici") tab = "promozioni";
    if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
    st.tab = tab;
    if (isNew || !$("#spane")) app.innerHTML = shell(tabs, tab);
    await paint();
    if (["giro", "ordini", "oggi", "consegne"].includes(tab)) st.timer = setInterval(() => { if (document.visibilityState === "visible" && !$("#ov") && route().page === "staff") paint(true); }, 30000);
  }
  async function paint(silent) {
    const pane = $("#spane"); if (!pane) return;
    if (!silent) pane.innerHTML = `<div class="loading"><span class="spin"></span></div>`;
    try { const y = scrollY; pane.innerHTML = await VIEWS[st.tab](); if (silent) scrollTo(0, y); }
    catch (e) { pane.innerHTML = `<div class="note bad">${esc(errMsg(e))}</div>`; }
  }
  const reload = () => paint(true);

  /* ----- ordini: pezzi riutilizzati ----- */
  const mapsUrl = o => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address}, ${o.zip} ${o.city}`)}`;
  const waNum = p => { let d = digits(p); if (d.startsWith("00")) d = d.slice(2); if (d.length <= 10) d = "39" + d; return d; };
  const waMsg = o => `Ciao ${o.customer_name.split(" ")[0]}, sono MicioShop 🐱 La tua consegna ${o.code} arriva ${fmtDate(o.delivery_date)}, ${S.settings.fasciaOraria || ""}. Totale ${eur(o.total)}${o.payment_status === "da_incassare" ? " da pagare alla consegna" : ""}${o.payment_status === "in_attesa" && o.pay_link ? `. Puoi pagare qui: ${o.pay_link}` : ""}. A presto!`;
  const payMsg = (o, link) => `Ciao ${o.customer_name.split(" ")[0]}, sono MicioShop 🐱 Ecco il link per pagare il tuo ordine ${o.code} di ${eur(o.total)} (consegna ${fmtDate(o.delivery_date)}): ${link} Grazie!`;
  function orderBox(o, opts = {}) {
    const mgr = isMgr(), live = !["annullato", "rimborsato"].includes(o.status), cash = o.payment_status === "da_incassare" && live, topay = o.payment_status === "in_attesa" && live;
    const acts = [];
    if (mgr && o.status === "nuovo") acts.push(`<button class="btn btn-sm btn-pri" data-act="ost" data-id="${o.id}" data-s="confermato">Conferma</button>`);
    if (o.status === "confermato" && (mgr || o.driver_id === st.me.id)) acts.push(`<button class="btn btn-sm btn-blue" data-act="ost" data-id="${o.id}" data-s="in_consegna">🚚 Parto</button>`);
    if (o.status === "in_consegna" || (mgr && o.status === "confermato")) acts.push(`<button class="btn btn-sm btn-ok" data-act="odone" data-id="${o.id}">✓ Consegnato</button>`);
    if (o.status === "in_consegna") acts.push(`<button class="btn btn-sm btn-ghost" data-act="ofail" data-id="${o.id}">Non consegnato</button>`);
    acts.push(`<a class="btn btn-sm btn-ghost" href="${mapsUrl(o)}" target="_blank" rel="noopener">📍 Mappa</a>`);
    acts.push(`<a class="btn btn-sm btn-ghost" href="tel:${esc(digits(o.phone))}">📞 Chiama</a>`);
    if (!["consegnato", "annullato", "rimborsato"].includes(o.status)) acts.push(`<a class="btn btn-sm btn-ghost" href="https://wa.me/${waNum(o.phone)}?text=${encodeURIComponent(waMsg(o))}" target="_blank" rel="noopener">💬 WhatsApp</a>`);
    if (mgr) acts.push(`<button class="btn btn-sm btn-ghost" data-act="odet" data-id="${o.id}">Dettagli</button>`);
    return `<div class="card oc ${cash || topay ? "cash" : ""}">
      <div class="t"><div><div class="who">${esc(o.customer_name)}</div><div class="code">${esc(o.code)}${opts.showDate ? ` · ${fmtDate(o.delivery_date, { weekday: "short", day: "numeric", month: "short" })}` : ""}${o.source !== "sito" ? ` · ${o.source === "abbonamento" ? "↻ abbonamento" : "📞 telefono"}` : ""}${o.driver ? ` · 🚚 ${esc(o.driver.name)}` : ""}</div></div>
        <div style="text-align:right"><span class="pill ${o.status}">${STATUS[o.status]}</span><div style="font-weight:800;margin-top:4px">${eur(o.total)}</div><div class="tiny ${cash || topay ? "" : "muted"}" style="${cash || topay ? "font-weight:800;color:var(--warn)" : ""}">${cash ? "Da incassare" : topay ? (o.pay_link ? "Link inviato · NON pagato: non consegnare" : "NON pagato: manda il link") : PAYST[o.payment_status]}</div></div></div>
      <div class="addr">📍 ${esc(o.address)}, ${esc(o.city)}${o.address_notes ? ` · <b>${esc(o.address_notes)}</b>` : ""}</div>
      <div class="items">${(o.order_items || []).map(i => `${i.qty} × ${esc(i.name)} <span>(${esc(i.size || "")})</span>`).join(" · ")}</div>
      ${(o.pets || []).length ? `<div class="small">🐾 ${o.pets.map(p => esc(p.nome)).join(", ")}</div>` : ""}
      ${o.notes ? `<div class="small" style="margin-top:4px">📝 ${esc(o.notes)}</div>` : ""}
      ${o.delivery_note ? `<div class="note warn small" style="margin-top:6px">${esc(o.delivery_note)}</div>` : ""}
      ${o.customer_dispute ? `<div class="note bad small" style="margin-top:6px">⚠️ Il cliente segnala: ${esc(o.customer_dispute)}</div>` : ""}
      ${o.status_reason ? `<div class="note bad small" style="margin-top:6px">${esc(o.status_reason)}</div>` : ""}
      <div class="acts">${acts.join("")}</div></div>`;
  }
  async function getOrder(id) { return ok(await sb.from("orders").select(ORDER_SEL).eq("id", id).maybeSingle()); }
  async function setOrder(id, patch, msg) {
    try { ok(await sb.from("orders").update(patch).eq("id", id)); toast(msg || "Fatto"); closeModal(); await reload(); }
    catch (e) { toast(errMsg(e), 1); }
  }
  async function loadDrivers() { if (isMgr()) st.drivers = ok(await sb.from("profiles").select("id,name,role,active").eq("active", true).order("role").order("name")); }

  /* ----- giro del giorno ----- */
  const zoneOrder = c => { const i = zones().findIndex(z => z.comune === c); return i < 0 ? 99 : i; };
  async function vGiro() {
    if (!st.day) { st.day = todayRome(); if (parseDate(st.day).getDay() === 0) st.day = addDays(st.day, 1); }
    const day = st.day, mgr = isMgr();
    const [orders, load] = await Promise.all([
      sb.from("orders").select(ORDER_SEL).eq("delivery_date", day).order("created_at").then(ok),
      rpc("load_list", { p_date: day }),
      mgr ? loadDrivers() : null
    ]);
    const live = orders.filter(o => !["annullato", "rimborsato"].includes(o.status)), dead = orders.length - live.length;
    const todo = live.filter(o => o.status !== "consegnato");
    const cash = live.filter(o => o.payment_status === "da_incassare").reduce((s, o) => s + Number(o.total), 0);
    const nuovi = live.filter(o => o.status === "nuovo").length;
    const cities = [...new Set(live.map(o => o.city))].sort((a, b) => zoneOrder(a) - zoneOrder(b));
    const dayZones = zones().filter(z => (z.giorni || []).includes(((parseDate(day).getDay() + 6) % 7) + 1)).map(z => z.comune);
    return `${mgr && st.cache.proposals ? `<div class="alertbar">🔔 ${st.cache.proposals === 1 ? "C'è 1 promozione da decidere" : `Ci sono ${st.cache.proposals} promozioni da decidere`} <a class="btn btn-lilac btn-sm" href="#/staff/promozioni">Guarda e decidi</a></div>` : ""}
      <div class="sbar">
        <div class="daypick"><button class="btn btn-ghost btn-sm" data-act="dshift" data-d="-1" aria-label="Giorno prima">←</button>
          <input class="in" type="date" id="dayin" value="${day}" aria-label="Giorno">
          <button class="btn btn-ghost btn-sm" data-act="dshift" data-d="1" aria-label="Giorno dopo">→</button>
          <button class="btn btn-ghost btn-sm" data-act="dtoday">Oggi</button></div>
        <b style="text-transform:capitalize">${fmtDate(day)}</b><span class="muted small">${dayZones.length ? "Giro: " + dayZones.map(esc).join(", ") : "Nessun giro previsto"}</span>
      </div>
      <div class="kpis">
        <div class="card kpi"><small>Consegne</small><b>${live.length}</b></div>
        <div class="card kpi"><small>Da fare</small><b>${todo.length}</b></div>
        <div class="card kpi"><small>Da incassare</small><b>${eur(cash)}</b></div>
        <div class="card kpi"><small>Pezzi da caricare</small><b>${load.reduce((s, l) => s + l.qty, 0)}</b></div>
      </div>
      ${mgr && live.length ? `<div class="sbar noprint">
        ${nuovi ? `<button class="btn btn-pri btn-sm" data-act="dconfirm">Conferma tutti i nuovi (${nuovi})</button>` : ""}
        <select class="in" id="drvsel" style="width:auto"><option value="">Assegna il giro a…</option>${st.drivers.map(d => `<option value="${d.id}">${esc(d.name)} (${ROLE[d.role]})</option>`).join("")}</select>
        <button class="btn btn-ghost btn-sm" data-act="dassign">Assegna</button>
        <button class="btn btn-ghost btn-sm" data-act="dprint">🖨 Stampa</button></div>` : ""}
      ${load.length ? `<details class="card pad" style="margin-bottom:14px" ${matchMedia("(min-width:900px)").matches ? "open" : ""}><summary><b>Lista di carico del furgone</b> <span class="muted small">(${load.length} prodotti)</span></summary>
        <div class="tablewrap" style="margin-top:10px;border:0"><table class="t"><thead><tr><th class="num">Q.tà</th><th>Prodotto</th><th>Formato</th></tr></thead>
        <tbody>${load.map(l => `<tr><td class="num"><b>${l.qty}</b></td><td>${l.species === "cane" ? "🐶 " : ""}${esc(l.name)}</td><td>${esc(l.size || "")}</td></tr>`).join("")}</tbody></table></div></details>` : ""}
      ${!live.length ? `<div class="empty"><div class="big">🗓️</div><p>${mgr ? "Nessuna consegna per questo giorno." : "Nessuna consegna assegnata a te per questo giorno."}</p></div>` : ""}
      ${cities.map(c => { const list = live.filter(o => o.city === c).sort((a, b) => (a.status === "consegnato") - (b.status === "consegnato") || a.address.localeCompare(b.address));
        return `<div class="cityh">${esc(c)} <span>${list.length} consegne</span></div><div class="olist">${list.map(o => orderBox(o)).join("")}</div>`; }).join("")}
      ${dead ? `<p class="muted small" style="margin-top:14px">${dead} ordini annullati o rimborsati per questo giorno non sono mostrati.</p>` : ""}`;
  }

  /* ----- ordini ----- */
  async function vOrdini() {
    const f = st.filt.ordini;
    let q = sb.from("orders").select(ORDER_SEL).order("delivery_date", { ascending: f.s === "aperti" }).order("created_at", { ascending: false }).limit(300);
    if (f.s === "aperti") q = q.in("status", ["nuovo", "confermato", "in_consegna"]);
    else if (f.s === "segnalati") q = q.not("customer_dispute", "is", null);
    else if (f.s !== "tutti") q = q.eq("status", f.s);
    const rows = ok(await q), t = f.q.trim().toLowerCase();
    const list = rows.filter(o => !t || [o.code, o.customer_name, o.phone, o.city, o.address].join(" ").toLowerCase().includes(t));
    const FS = [["aperti", "Da consegnare"], ["nuovo", "Nuovi"], ["consegnato", "Consegnati"], ["annullato", "Annullati"], ["rimborsato", "Rimborsati"], ["segnalati", "Segnalati dal cliente"], ["tutti", "Tutti"]];
    return `<div class="sbar">
      <div class="chips">${FS.map(([k, l]) => `<button class="chip ${f.s === k ? "on" : ""}" data-act="ofilt" data-v="${k}">${l}</button>`).join("")}</div>
      <label class="search" style="max-width:300px"><span class="sr">Cerca</span>${ICO.search}<input class="in" id="oq" type="search" placeholder="Codice, nome, telefono…" value="${esc(f.q)}"></label></div>
      ${list.length ? `<div class="olist">${list.map(o => orderBox(o, { showDate: true })).join("")}</div>` : `<div class="empty"><p>Nessun ordine.</p></div>`}`;
  }
  async function orderDetail(id) {
    const o = await getOrder(id); if (!o) return toast("Ordine non trovato", 1);
    const ev = ok(await sb.from("order_events").select("*").eq("order_id", id).order("id"));
    await loadDrivers();
    const open = ["nuovo", "confermato"].includes(o.status);
    const m = modal(`${mh(`${esc(o.code)} · ${esc(o.customer_name)}`, `${STATUS[o.status]} · consegna ${fmtDate(o.delivery_date)} · ${o.source}`)}
      <div class="row">
        <div><b>Cliente</b><div class="small">${esc(o.customer_name)}<br><a href="tel:${esc(digits(o.phone))}">${esc(o.phone)}</a>${o.email ? `<br>${esc(o.email)}` : ""}</div></div>
        <div><b>Indirizzo</b><div class="small">${esc(o.address)}, ${esc(o.zip)} ${esc(o.city)}${o.address_notes ? `<br>${esc(o.address_notes)}` : ""}</div></div>
      </div>
      <div class="tablewrap" style="margin:14px 0"><table class="t"><tbody>
        ${(o.order_items || []).map(i => `<tr><td>${i.qty} × ${esc(i.name)} <span class="muted">${esc(i.size || "")}</span></td><td class="num">${eur(i.unit_price * i.qty)}</td></tr>`).join("")}
        <tr><td>Prodotti</td><td class="num">${eur(o.subtotal)}</td></tr>
        ${Number(o.discount) ? `<tr><td>Sconto · ${esc(o.discount_label || "")}</td><td class="num">−${eur(o.discount)}</td></tr>` : ""}
        <tr><td>Consegna</td><td class="num">${eur(o.delivery_fee)}</td></tr>
        <tr><td><b>Totale</b> · ${PAY[o.payment]}${o.card_last4 ? ` ${esc(o.card_brand || "")} ••${esc(o.card_last4)}` : ""} · ${PAYST[o.payment_status]}</td><td class="num"><b>${eur(o.total)}</b></td></tr>
        <tr><td class="muted">Imponibile · IVA ${Number(o.vat_rate)}%</td><td class="num muted">${eur(o.taxable)} · ${eur(o.vat_amount)}</td></tr>
      </tbody></table></div>
      ${o.payment_status === "in_attesa" && !["annullato", "rimborsato"].includes(o.status) ? `<div class="card pad" style="margin-bottom:14px;background:var(--warn-soft);border-color:#f2d9a8">
        <b>💳 Pagamento con link</b>
        <p class="small muted" style="margin:4px 0 10px">Crea il link di pagamento per ${eur(o.total)} (Stripe, SumUp, PayPal…), incollalo qui e mandalo al cliente. Quando arriva il pagamento, segna l'ordine come pagato.</p>
        <label class="f"><span>Link di pagamento</span><input class="in" id="opaylink" type="url" placeholder="https://…" value="${esc(o.pay_link || "")}"></label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-ghost btn-sm" data-act="opaysave" data-id="${o.id}">Salva il link</button>
          <button class="btn btn-ghost btn-sm" data-act="opaywa" data-id="${o.id}">💬 Manda su WhatsApp</button>
          ${o.email ? `<button class="btn btn-ghost btn-sm" data-act="opaymail" data-id="${o.id}">✉️ Manda per email</button>` : ""}
          <button class="btn btn-ok btn-sm" data-act="opaid" data-id="${o.id}">✓ Segna come pagato</button>
        </div></div>` : ""}
      ${open ? `<div class="row">
        <label class="f"><span>Data di consegna</span><input class="in" type="date" id="odate" value="${o.delivery_date}"></label>
        <label class="f"><span>Autista</span><select class="in" id="odrv"><option value="">Nessuno</option>${st.drivers.map(d => `<option value="${d.id}" ${o.driver_id === d.id ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select></label></div>
        <label class="f"><span>Indirizzo</span><input class="in" id="oaddr" value="${esc(o.address)}"></label>
        <label class="f"><span>Scala, piano, citofono</span><input class="in" id="oaddn" value="${esc(o.address_notes || "")}"></label>` : ""}
      <label class="f"><span>Note interne</span><textarea class="in" id="onotes">${esc(o.notes || "")}</textarea></label>
      <div class="acts" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-pri btn-sm" data-act="osave" data-id="${o.id}">Salva modifiche</button>
        ${["nuovo", "confermato", "in_consegna"].includes(o.status) ? `<button class="btn btn-bad btn-sm" data-act="ocanc" data-id="${o.id}" data-s="annullato">Annulla ordine</button>` : ""}
        ${o.status === "consegnato" ? `<button class="btn btn-bad btn-sm" data-act="ocanc" data-id="${o.id}" data-s="rimborsato">Rimborsa</button>` : ""}
      </div>
      <h3 style="margin-top:18px">Registro</h3>
      <div class="events">${ev.map(e => `<div><time>${fmtDT(e.at)}</time>${esc(e.action)}${e.to_status && e.action === "cambio stato" ? ` → ${STATUS[e.to_status] || e.to_status}` : ""} <span class="muted">· ${esc(e.actor_name || e.actor_role)}</span>${e.reason ? `<div class="muted">“${esc(e.reason)}”</div>` : ""}</div>`).join("")}</div>
      <p class="tiny muted">Il registro non si può modificare. Gli ordini non si cancellano: si annullano o si rimborsano con una motivazione.</p>`, { wide: true, noFocus: true });
    m.dataset.order = JSON.stringify({ id: o.id, delivery_date: o.delivery_date, driver_id: o.driver_id, open });
    st.cache.order = o;
  }

  /* ----- abbonamenti ----- */
  async function vAbbonamenti() {
    const f = st.filt.abbonamenti;
    let q = sb.from("subscriptions").select("*").order("next_date").limit(500);
    if (f.s !== "tutti") q = q.eq("status", f.s);
    const rows = ok(await q), t = f.q.trim().toLowerCase();
    st.cache.subs = rows;
    const list = rows.filter(s => !t || [s.code, s.customer_name, s.phone, s.city].join(" ").toLowerCase().includes(t));
    const pct = Number(S.settings.scontoAbbonamento || 0);
    const est = s => round2(s.items.reduce((a, i) => a + Number(S.byId[i.id]?.price || 0) * i.qty, 0) * (1 - pct / 100));
    const monthly = rows.filter(s => s.status === "attivo").reduce((a, s) => a + est(s) * (52 / 12) / s.every_weeks, 0);
    return `<div class="kpis">
        <div class="card kpi"><small>Mostrati</small><b>${rows.length}</b></div>
        ${f.s === "attivo" ? `<div class="card kpi"><small>Valore medio al mese</small><b>${eur(monthly)}</b></div>` : ""}
      </div>
      <div class="sbar">
        <div class="chips">${[["attivo", "Attivi"], ["in_pausa", "In pausa"], ["annullato", "Annullati"], ["tutti", "Tutti"]].map(([k, l]) => `<button class="chip ${f.s === k ? "on" : ""}" data-act="afilt" data-v="${k}">${l}</button>`).join("")}</div>
        <label class="search" style="max-width:280px"><span class="sr">Cerca</span>${ICO.search}<input class="in" id="aq" type="search" placeholder="Codice, nome, comune…" value="${esc(f.q)}"></label>
        <button class="btn btn-ghost btn-sm" data-act="arun">Crea ora gli ordini in scadenza</button>
      </div>
      <p class="small muted">Ogni mattina il sistema crea da solo gli ordini degli abbonamenti che si consegnano entro ${esc(S.settings.anticipoAbbonamenti || 2)} giorni.</p>
      ${list.length ? `<div class="olist">${list.map(s => `<div class="card oc">
        <div class="t"><div><div class="who">${esc(s.customer_name)}</div><div class="code">${esc(s.code)} · ${esc(s.city)} · ogni ${s.every_weeks} settimane · ${s.orders_count} consegne</div></div>
          <div style="text-align:right"><span class="pill ${s.status}">${SUBST[s.status]}</span><div style="font-weight:800;margin-top:4px">~${eur(est(s))}</div></div></div>
        ${s.status === "attivo" ? `<div class="addr">Prossima consegna: <b>${fmtDate(s.next_date)}</b></div>` : ""}
        <div class="items">${s.items.map(i => `${i.qty} × ${esc(S.byId[i.id]?.name || "prodotto eliminato")}`).join(" · ")}</div>
        <div class="small muted">📍 ${esc(s.address)} · <a href="tel:${esc(digits(s.phone))}">${esc(s.phone)}</a> · ${PAY[s.payment]}</div>
        ${s.last_issue ? `<div class="note warn small" style="margin-top:6px">Ultimo rinnovo non riuscito: ${esc(s.last_issue)}</div>` : ""}
        ${s.status_reason && s.status === "annullato" ? `<div class="small muted">${esc(s.status_reason)}</div>` : ""}
        ${s.status !== "annullato" ? `<div class="acts">
          ${s.status === "attivo" ? `<button class="btn btn-ghost btn-sm" data-act="aact" data-id="${s.id}" data-a="salta">Salta la prossima</button><button class="btn btn-ghost btn-sm" data-act="adate" data-id="${s.id}">Cambia giorno</button>` : ""}
          <button class="btn btn-ghost btn-sm" data-act="aedit" data-id="${s.id}">Prodotti e frequenza</button>
          ${s.status === "attivo" ? `<button class="btn btn-ghost btn-sm" data-act="aact" data-id="${s.id}" data-a="pausa">Pausa</button>` : `<button class="btn btn-lilac btn-sm" data-act="aact" data-id="${s.id}" data-a="riattiva">Riattiva</button>`}
          <button class="btn btn-bad btn-sm" data-act="acancel" data-id="${s.id}">Annulla</button></div>` : ""}
      </div>`).join("")}</div>` : `<div class="empty"><p>Nessun abbonamento.</p></div>`}`;
  }
  async function subStaff(id, action, value) {
    try { await rpc("subscription_action", { p_token: null, p_id: id, p_action: action, p_value: value ?? null }); toast("Fatto"); await reload(); }
    catch (e) { toast(errMsg(e), 1); }
  }

  /* ----- magazzino ----- */
  async function vMagazzino() {
    const rows = ok(await sb.from("products").select("*").order("species", { ascending: false }).order("sort").order("name"));
    S.products = rows; S.byId = Object.fromEntries(rows.map(p => [p.id, p]));
    const f = st.filt.magazzino, t = f.q.trim().toLowerCase();
    const list = rows.filter(p => (!f.sp || p.species === f.sp) && (!f.cat || p.category === f.cat) && (!f.low || p.stock <= p.min_stock)
      && (!t || [p.name, p.brand, p.size].join(" ").toLowerCase().includes(t)));
    const low = rows.filter(p => p.available && p.stock <= p.min_stock).length;
    const dogOnNow = S.settings.caneAttivo !== false;
    return `<div class="card pad dogswitch"><div><b>🐶 Sezione cane: ${dogOnNow ? `<span class="pill attivo">attiva</span>` : `<span class="pill annullato">disattivata</span>`}</b>
        <div class="small muted">${dogOnNow ? "I clienti vedono la voce «Cane», i prodotti per cani e il riquadro in home." : "I clienti vedono solo il gatto. I prodotti per cani restano qui in magazzino, pronti da riaccendere."}</div></div>
        <button class="btn btn-sm ${dogOnNow ? "btn-ghost" : "btn-pri"}" data-act="dogtoggle">${dogOnNow ? "Disattiva" : "Attiva"}</button></div>
      <div class="sbar">
      <button class="btn btn-pri btn-sm" data-act="pnew">+ Nuovo prodotto</button>
      <select class="in" id="msp" style="width:auto"><option value="">Gatto e cane</option><option value="gatto" ${f.sp === "gatto" ? "selected" : ""}>Gatto</option><option value="cane" ${f.sp === "cane" ? "selected" : ""}>Cane</option></select>
      <select class="in" id="mcat" style="width:auto"><option value="">Tutte le categorie</option>${CAT_ORDER.map(c => `<option value="${c}" ${f.cat === c ? "selected" : ""}>${CATS[c]}</option>`).join("")}</select>
      <label class="check small"><input type="checkbox" id="mlow" ${f.low ? "checked" : ""}> Da riordinare ${low ? `<span class="pill annullato">${low}</span>` : ""}</label>
      <label class="search" style="max-width:240px"><span class="sr">Cerca</span>${ICO.search}<input class="in" id="mq" type="search" placeholder="Cerca prodotto" value="${esc(f.q)}"></label></div>
      <p class="small muted">Prezzi IVA inclusa. Scorta e prezzo si salvano appena li cambi. La scorta scende da sola a ogni ordine e risale se un ordine viene annullato.</p>
      <div class="tablewrap"><table class="t"><thead><tr><th></th><th>Prodotto</th><th class="num">Prezzo €</th><th class="num">Scorta</th><th class="num">Minimo</th><th>In vendita</th><th>Abbon.</th><th></th></tr></thead>
      <tbody>${list.map(p => `<tr>
        <td><div class="thumb40">${art(p)}</div></td>
        <td><b>${esc(p.name)}</b><div class="tiny muted">${p.species === "cane" ? "🐶" : "🐱"} ${CATS[p.category]} · ${esc(p.size || "")}${p.featured ? " · ⭐ in evidenza" : ""}</div></td>
        <td class="num"><input class="in mini" type="number" step="0.10" min="0" value="${Number(p.price).toFixed(2)}" data-pf="price" data-id="${esc(p.id)}" aria-label="Prezzo"></td>
        <td class="num"><input class="in mini ${p.stock <= p.min_stock ? "low" : ""}" type="number" step="1" value="${p.stock}" data-pf="stock" data-id="${esc(p.id)}" aria-label="Scorta"></td>
        <td class="num"><input class="in mini" type="number" step="1" min="0" value="${p.min_stock}" data-pf="min_stock" data-id="${esc(p.id)}" aria-label="Scorta minima"></td>
        <td><input type="checkbox" ${p.available ? "checked" : ""} data-pf="available" data-id="${esc(p.id)}" aria-label="In vendita" style="width:20px;height:20px;accent-color:var(--lilac-d)"></td>
        <td><input type="checkbox" ${p.subscribable ? "checked" : ""} data-pf="subscribable" data-id="${esc(p.id)}" aria-label="In abbonamento" style="width:20px;height:20px;accent-color:var(--lilac-d)"></td>
        <td><button class="btn btn-ghost btn-xs" data-act="pedit" data-id="${esc(p.id)}">Modifica</button></td></tr>`).join("")}</tbody></table></div>`;
  }
  function productModal(p) {
    const isNew = !p; p = p || { species: "gatto", category: "umido", brand: "", name: "", description: "", size: "", price: "", tags: [], stock: 0, min_stock: 3, subscribable: true, available: true, featured: false, sort: 100, image_url: null };
    const m = modal(`${mh(isNew ? "Nuovo prodotto" : "Modifica prodotto")}
      <div class="row"><label class="f"><span>Per</span><select class="in" id="pf_species"><option value="gatto" ${p.species === "gatto" ? "selected" : ""}>Gatto</option><option value="cane" ${p.species === "cane" ? "selected" : ""}>Cane</option></select></label>
        <label class="f"><span>Categoria</span><select class="in" id="pf_category">${CAT_ORDER.map(c => `<option value="${c}" ${p.category === c ? "selected" : ""}>${CATS[c]}</option>`).join("")}</select></label></div>
      <label class="f"><span>Nome</span><input class="in" id="pf_name" value="${esc(p.name)}" placeholder="Es. Crocchette sterilizzato · tacchino"></label>
      <div class="row"><label class="f"><span>Marca o linea</span><input class="in" id="pf_brand" value="${esc(p.brand || "")}"></label>
        <label class="f"><span>Formato</span><input class="in" id="pf_size" value="${esc(p.size || "")}" placeholder="Es. 1,5 kg · 12 × 85 g"></label></div>
      <label class="f"><span>Descrizione</span><textarea class="in" id="pf_description">${esc(p.description || "")}</textarea></label>
      <div class="row"><label class="f"><span>Prezzo IVA inclusa (€)</span><input class="in" id="pf_price" type="number" step="0.10" min="0" value="${p.price}"></label>
        <label class="f"><span>Scorta</span><input class="in" id="pf_stock" type="number" step="1" value="${p.stock}"></label>
        <label class="f"><span>Scorta minima</span><input class="in" id="pf_min_stock" type="number" step="1" min="0" value="${p.min_stock}"></label></div>
      <div class="row"><label class="f"><span>Etichette (separate da virgola)</span><input class="in" id="pf_tags" value="${esc((p.tags || []).join(", "))}" placeholder="sterilizzato, kitten, monoproteico"></label>
        <label class="f" style="flex:0 1 120px"><span>Ordine</span><input class="in" id="pf_sort" type="number" value="${p.sort}"></label></div>
      <div style="display:grid;gap:8px;margin-bottom:12px">
        <label class="check"><input type="checkbox" id="pf_available" ${p.available ? "checked" : ""}> In vendita sul sito</label>
        <label class="check"><input type="checkbox" id="pf_subscribable" ${p.subscribable ? "checked" : ""}> Si può mettere in abbonamento</label>
        <label class="check"><input type="checkbox" id="pf_featured" ${p.featured ? "checked" : ""}> In evidenza nella home</label></div>
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px"><div class="thumb40" style="width:72px;height:72px" id="pf_prev">${art(p)}</div>
        <div><label class="btn btn-ghost btn-sm" style="cursor:pointer">📷 Carica foto<input type="file" id="pf_file" accept="image/jpeg,image/png,image/webp" hidden></label>
        ${p.image_url ? `<button class="lnk small" id="pf_noimg" style="margin-left:8px">Togli la foto</button>` : ""}<div class="tiny muted">JPG, PNG o WebP, massimo 5 MB. Meglio quadrata.</div></div></div>
      <div class="row" style="justify-content:space-between">${isNew ? "<span></span>" : `<button class="btn btn-bad btn-sm" id="pf_del" style="flex:0">Elimina</button>`}
        <span style="display:flex;gap:8px;flex:0"><button class="btn btn-ghost" data-act="close">Indietro</button><button class="btn btn-pri" id="pf_save">Salva</button></span></div>`, { noFocus: true });
    let imageUrl = p.image_url, file = null;
    $("#pf_file", m).onchange = e => { file = e.target.files[0]; if (file) { if (file.size > 5242880) { file = null; return toast("La foto supera i 5 MB", 1); } $("#pf_prev", m).innerHTML = `<img src="${URL.createObjectURL(file)}" alt="">`; } };
    if ($("#pf_noimg", m)) $("#pf_noimg", m).onclick = () => { imageUrl = null; file = null; $("#pf_prev", m).innerHTML = art({ ...p, image_url: null }); };
    if ($("#pf_del", m)) $("#pf_del", m).onclick = async () => {
      if (!confirm("Eliminare il prodotto? Se è in qualche abbonamento verrà saltato. In alternativa togli la spunta «In vendita».")) return;
      try { ok(await sb.from("products").delete().eq("id", p.id)); toast("Prodotto eliminato"); closeModal(); reload(); } catch (e) { toast(errMsg(e), 1); }
    };
    $("#pf_save", m).onclick = async () => {
      const g = k => $("#pf_" + k, m), btn = $("#pf_save", m);
      const row = { species: g("species").value, category: g("category").value, name: g("name").value.trim(), brand: g("brand").value.trim() || null, size: g("size").value.trim() || null,
        description: g("description").value.trim() || null, price: Number(g("price").value), stock: parseInt(g("stock").value || "0", 10), min_stock: Math.max(0, parseInt(g("min_stock").value || "0", 10)),
        tags: g("tags").value.split(",").map(x => x.trim().toLowerCase()).filter(Boolean), sort: parseInt(g("sort").value || "100", 10),
        available: g("available").checked, subscribable: g("subscribable").checked, featured: g("featured").checked };
      if (!row.name) return toast("Scrivi il nome del prodotto", 1);
      if (!(row.price >= 0) || g("price").value === "") return toast("Prezzo non valido", 1);
      btn.disabled = true;
      try {
        if (file) {
          const ext = (file.type.split("/")[1] || "jpg").replace("jpeg", "jpg"), path = `prodotti/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
          const up = await sb.storage.from("media").upload(path, file, { contentType: file.type, upsert: false }); if (up.error) throw up.error;
          imageUrl = sb.storage.from("media").getPublicUrl(path).data.publicUrl;
        }
        row.image_url = imageUrl;
        if (isNew) ok(await sb.from("products").insert(row)); else ok(await sb.from("products").update(row).eq("id", p.id));
        toast("Prodotto salvato"); closeModal(); reload();
      } catch (e) { btn.disabled = false; toast(errMsg(e), 1); }
    };
  }

  /* ----- clienti ----- */
  const SRC = { iscrizione: "Iscritto", lista_attesa: "Lista d'attesa", ordine: "Cliente", staff: "Inserito dallo staff", regalo: "Regalo" };
  async function vClienti() {
    const f = st.filt.clienti || (st.filt.clienti = { s: "tutti", q: "" });
    const rows = ok(await sb.from("customers").select("*").order("created_at", { ascending: false }).limit(1000));
    st.cache.customers = rows;
    const t = f.q.trim().toLowerCase();
    const list = rows.filter(c => (f.s === "tutti" || (f.s === "promo" ? c.promo_ok : f.s === "account" ? !!c.auth_id : c.source === f.s))
      && (!t || [c.name, c.email, c.phone, c.city].join(" ").toLowerCase().includes(t)));
    const n = k => rows.filter(k).length;
    return `<div class="kpis">
        <div class="card kpi"><small>Clienti in tutto</small><b>${rows.length}</b></div>
        <div class="card kpi"><small>Con account</small><b>${n(c => c.auth_id)}</b></div>
        <div class="card kpi"><small>In lista d'attesa</small><b>${n(c => c.source === "lista_attesa")}</b></div>
        <div class="card kpi"><small>Accettano promozioni</small><b>${n(c => c.promo_ok)}</b></div>
      </div>
      <div class="sbar">
        <div class="chips">${[["tutti", "Tutti"], ["account", "Con account"], ["lista_attesa", "Lista d'attesa"], ["promo", "Accettano promozioni"]].map(([k, l]) => `<button class="chip ${f.s === k ? "on" : ""}" data-act="cfilt" data-v="${k}">${l}</button>`).join("")}</div>
        <label class="search" style="max-width:280px"><span class="sr">Cerca</span>${ICO.search}<input class="in" id="cq" type="search" placeholder="Nome, email, telefono, comune…" value="${esc(f.q)}"></label>
        <button class="btn btn-pri btn-sm" data-act="cnew">+ Nuovo cliente</button>
        <button class="btn btn-ghost btn-sm" data-act="ccsv">⬇ Contatti per le promozioni (CSV)</button>
      </div>
      ${list.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Nome</th><th>Contatti</th><th>Comune</th><th>Stato</th><th>Promo</th><th>Dal</th><th></th></tr></thead>
      <tbody>${list.map(c => `<tr><td><b>${esc(c.name)}</b></td><td class="small">${c.phone ? `<a href="tel:${esc(digits(c.phone))}">${esc(c.phone)}</a><br>` : ""}${esc(c.email || "")}</td>
        <td>${esc(c.city || "")}</td><td><span class="pill ${c.auth_id ? "attivo" : c.source === "lista_attesa" ? "nuovo" : ""}">${c.auth_id ? "Account" : SRC[c.source]}</span></td>
        <td>${c.promo_ok ? "✓" : "—"}</td><td class="small">${fmtDate(c.created_at.slice(0, 10), { day: "numeric", month: "short", year: "2-digit" })}</td>
        <td><button class="btn btn-ghost btn-xs" data-act="copen" data-id="${c.id}">Apri</button></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty"><div class="big">🐾</div><p>Nessun cliente per ora. Chi lascia il contatto nella pagina «Apriamo a breve» o si iscrive compare qui.</p></div>`}`;
  }
  function newCustomerModal() {
    const towns = (S.settings.zone || []).map(z => z.comune).filter(Boolean);
    const m = modal(`${mh("Nuovo cliente", "Per chi conosci di persona o ti chiama: lo trovi poi in Clienti e in Account")}
      <div class="row"><label class="f"><span>Nome e cognome *</span><input class="in" id="nc_name" autocomplete="off"></label><label class="f"><span>Cellulare</span><input class="in" id="nc_phone" type="tel" autocomplete="off"></label></div>
      <div class="row"><label class="f"><span>Email</span><input class="in" id="nc_email" type="email" autocomplete="off" autocapitalize="off"></label>
        <label class="f"><span>Comune</span><input class="in" id="nc_city" list="nc_towns" autocomplete="off" placeholder="Scegli o scrivi"><datalist id="nc_towns">${towns.map(t => `<option value="${esc(t)}">`).join("")}</datalist></label></div>
      <div class="row"><label class="f"><span>Indirizzo</span><input class="in" id="nc_addr" autocomplete="off"></label><label class="f"><span>Scala, piano, citofono</span><input class="in" id="nc_addn" autocomplete="off"></label></div>
      <label class="f"><span>Note interne (il cliente non le vede)</span><textarea class="in" id="nc_notes" placeholder="Es. conosciuto al mercato di Chiavari, ha due gatti anziani"></textarea></label>
      <p class="small muted" style="margin:0 0 8px">Serve almeno il cellulare o l'email.</p>
      <label class="check" style="margin-bottom:6px"><input type="checkbox" id="nc_promo"> <span>Il cliente, maggiorenne, acconsente a ricevere materiale promozionale (punto d dell'informativa)</span></label>
      <label class="check" style="margin-bottom:8px"><input type="checkbox" id="nc_profiling"> <span>Il cliente, maggiorenne, acconsente a offerte personalizzate in base ai suoi acquisti (punto e)</span></label>
      <label class="check" style="margin-bottom:14px"><input type="checkbox" id="nc_login"> <span>Crea anche il suo accesso al sito e mandagli l'email per scegliere la password <small class="muted">(serve l'email)</small></span></label>
      <div class="row" style="justify-content:flex-end"><span style="display:flex;gap:8px;flex:0"><button class="btn btn-ghost" data-act="close">Indietro</button><button class="btn btn-pri" id="nc_save">Crea cliente</button></span></div>`);
    $("#nc_save", m).onclick = async () => {
      const v = id => ($("#" + id, m).value || "").trim(), btn = $("#nc_save", m);
      const p = { name: v("nc_name"), phone: v("nc_phone"), email: v("nc_email").toLowerCase(), city: v("nc_city"), address: v("nc_addr"), address_notes: v("nc_addn"),
        staff_notes: v("nc_notes"), promo_ok: $("#nc_promo", m).checked, profiling_ok: $("#nc_profiling", m).checked, create_login: $("#nc_login", m).checked };
      if (!p.name) return toast("Scrivi nome e cognome", 1);
      if (!p.phone && !p.email) return toast("Serve almeno il cellulare o l'email", 1);
      if (p.create_login && !p.email) return toast("Per creare l'accesso serve l'email del cliente", 1);
      btn.disabled = true;
      try {
        await rpc("staff_customer_create", { p });
        let msg = "Cliente creato";
        if (p.create_login) {
          const { error } = await sb.auth.resetPasswordForEmail(p.email, { redirectTo: location.origin + "/" });
          msg = error ? "Cliente creato, ma l'email non è partita: riprova da «🔑 Invia email per nuova password»" : `Cliente creato: email per la password inviata a ${p.email}`;
        }
        toast(msg); closeModal(); reload();
      } catch (e) { btn.disabled = false; toast(errMsg(e), 1); }
    };
  }
  async function customerModal(id) {
    const c = st.cache.customers.find(x => x.id === id); if (!c) return;
    const [ords, subs] = await Promise.all([
      sb.from("orders").select("id,code,delivery_date,status,total,payment_status").eq("customer_id", id).order("created_at", { ascending: false }).then(ok),
      sb.from("subscriptions").select("code,status,every_weeks,next_date").eq("customer_id", id).then(ok)
    ]);
    const spent = ords.filter(o => o.status === "consegnato").reduce((a, o) => a + Number(o.total), 0);
    modal(`${mh(esc(c.name), `${c.auth_id ? "Account cliente" : SRC[c.source]} · dal ${fmtDate(c.created_at.slice(0, 10), { day: "numeric", month: "long", year: "numeric" })}`)}
      <div class="kpis" style="margin-bottom:10px"><div class="card kpi"><small>Ordini</small><b>${ords.length}</b></div><div class="card kpi"><small>Speso</small><b>${eur(spent)}</b></div><div class="card kpi"><small>Abbonamenti</small><b>${subs.filter(x => x.status !== "annullato").length}</b></div></div>
      <div class="row"><label class="f"><span>Nome e cognome</span><input class="in" id="cu_name" value="${esc(c.name)}"></label><label class="f"><span>Cellulare</span><input class="in" id="cu_phone" value="${esc(c.phone || "")}"></label></div>
      <div class="row"><label class="f"><span>Email</span><input class="in" id="cu_email" type="email" value="${esc(c.email || "")}" ${c.auth_id ? "disabled" : ""}>${c.auth_id ? "<small>È l'email di accesso: la cambia il cliente</small>" : ""}</label>
        <label class="f"><span>Comune</span><input class="in" id="cu_city" value="${esc(c.city || "")}"></label></div>
      <div class="row"><label class="f"><span>Indirizzo</span><input class="in" id="cu_addr" value="${esc(c.address || "")}"></label><label class="f"><span>Scala, piano, citofono</span><input class="in" id="cu_addn" value="${esc(c.address_notes || "")}"></label></div>
      <label class="f"><span>Note interne (il cliente non le vede)</span><textarea class="in" id="cu_notes">${esc(c.staff_notes || "")}</textarea></label>
      <p class="small muted" style="margin:0 0 6px">Consensi: cambiali solo se te lo chiede il cliente.</p>
      <label class="check" style="margin-bottom:6px"><input type="checkbox" id="cu_promo" ${c.promo_ok ? "checked" : ""}> <span>Materiale promozionale (punto d)${c.promo_at ? ` <small class="muted">· ${c.promo_ok ? "dato" : "revocato"} il ${fmtDate(c.promo_at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</small>` : ""}</span></label>
      <label class="check" style="margin-bottom:12px"><input type="checkbox" id="cu_profiling" ${c.profiling_ok ? "checked" : ""}> <span>Offerte personalizzate in base agli acquisti (punto e)${c.profiling_at ? ` <small class="muted">· ${c.profiling_ok ? "dato" : "revocato"} il ${fmtDate(c.profiling_at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</small>` : ""}</span></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <button class="btn btn-pri btn-sm" data-act="csave" data-id="${c.id}">Salva</button>
        ${c.phone ? `<a class="btn btn-ghost btn-sm" href="https://wa.me/${waNum(c.phone)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ""}
        ${c.email ? `<a class="btn btn-ghost btn-sm" href="mailto:${esc(c.email)}">✉️ Email</a>` : ""}
        ${c.auth_id && c.email ? `<button class="btn btn-ghost btn-sm" data-act="creset" data-id="${c.id}">🔑 Invia email per nuova password</button>` : ""}
      </div>
      ${c.welcome_code ? `<p class="small">Codice di benvenuto: <b>${esc(c.welcome_code)}</b></p>` : ""}
      <h3>Ordini</h3>${ords.length ? `<div class="tablewrap"><table class="t"><tbody>${ords.map(o => `<tr><td><button class="lnk" data-act="odet" data-id="${o.id}">${esc(o.code)}</button></td><td>${fmtDate(o.delivery_date, { day: "numeric", month: "short" })}</td><td><span class="pill ${o.status}">${STATUS[o.status]}</span></td><td class="small">${PAYST[o.payment_status]}</td><td class="num">${eur(o.total)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted small">Nessun ordine.</p>`}
      ${subs.length ? `<h3 style="margin-top:14px">Abbonamenti</h3><div class="small">${subs.map(x => `${esc(x.code)} · ogni ${x.every_weeks} settimane · ${SUBST[x.status]}${x.status === "attivo" ? ` · prossima ${fmtDate(x.next_date, { day: "numeric", month: "short" })}` : ""}`).join("<br>")}</div>` : ""}`, { wide: true, noFocus: true });
  }

  /* ----- promozioni: consigli, approvazione, risultati, codici partner ----- */
  function estHtml(e, pct) {
    if (!e || e.ordini_stimati === undefined) return "";
    const pctLeft = Math.max(0, Math.round((e.margine_ipotizzato - pct / 100) / e.margine_ipotizzato * 100));
    return `<div class="est">
      <div><small>Persone raggiunte</small><b>${e.raggiunti + e.abbonati + e.lista_attesa}</b><div class="tiny muted">${e.raggiunti} promo · ${e.abbonati} abbonati · ${e.lista_attesa} in attesa</div></div>
      <div><small>Ordini stimati</small><b>${e.ordini_stimati}</b></div>
      <div><small>Incasso stimato</small><b>${eur(e.incasso_stimato)}</b></div>
      <div><small>Costo dello sconto</small><b>${eur(e.costo_sconto)}</b></div>
      <div><small>Guadagno per ordine</small><b>${eur(e.guadagno_per_ordine_dopo)}</b><div class="tiny muted">invece di ${eur(e.guadagno_per_ordine_prima)} (resta il ${pctLeft}%)</div></div>
    </div>
    ${e.ordini_stimati === 0 ? `<p class="tiny muted">Stima a zero perché per ora non ci sono clienti, abbonati o iscritti alla lista d'attesa: la stima si aggiorna da sola ogni giorno.</p>` : `<p class="tiny muted">Stima con scontrino medio ${eur(e.scontrino_medio)} e margine lordo ipotizzato del ${Math.round(e.margine_ipotizzato * 100)}%.</p>`}`;
  }
  async function vPromozioni() {
    const y = Number(todayRome().slice(0, 4)), today = todayRome();
    const [promos, codes, used, cal1, cal2] = await Promise.all([
      rpc("promo_list"),
      sb.from("coupons").select("*").order("created_at", { ascending: false }).then(ok),
      sb.from("orders").select("coupon_code,total").not("coupon_code", "is", null).neq("status", "annullato").then(ok),
      rpc("promo_templates", { y }), rpc("promo_templates", { y: y + 1 })
    ]);
    st.cache.promos = promos; st.cache.proposals = promos.filter(x => x.status === "proposta").length;
    const cal = [...cal1, ...cal2].filter(t => t.end_date >= today).slice(0, 9);
    const use = {}; used.forEach(o => { use[o.coupon_code] = use[o.coupon_code] || { n: 0, t: 0 }; use[o.coupon_code].n++; use[o.coupon_code].t += Number(o.total); });
    const card = p => `<div class="card pad promo ${p.status}" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0">${esc(p.title)}</h3>
        <div class="small muted">${fmtDate(p.start_date, { day: "numeric", month: "long" })} → ${fmtDate(p.end_date, { day: "numeric", month: "long", year: "numeric" })} · codice <b>${esc(p.code)}</b> · −${Number(p.percent)}% · ${esc(p.target || "")}</div></div>
        <span class="pill ${p.status === "approvata" ? "attivo" : p.status === "proposta" ? "nuovo" : "annullato"}">${{ proposta: "Da decidere", approvata: "Approvata", rifiutata: "Rifiutata" }[p.status]}</span></div>
      <p style="margin:10px 0 4px"><b>Perché:</b> ${esc(p.reason)}</p>
      <p class="small" style="margin:0"><b>Il mio consiglio:</b> ${esc(p.advice || "")}</p>
      ${p.status === "proposta" ? `${estHtml(p.estimate, Number(p.percent))}
        <div class="row" style="align-items:flex-end">
          <label class="f" style="flex:0 1 120px;margin:0"><span>Sconto %</span><input class="in" type="number" min="1" max="50" id="pp_${p.id}" value="${Number(p.percent)}"></label>
          <label class="f" style="flex:0 1 170px;margin:0"><span>Dal</span><input class="in" type="date" id="ps_${p.id}" value="${p.start_date}"></label>
          <label class="f" style="flex:0 1 170px;margin:0"><span>Al</span><input class="in" type="date" id="pe_${p.id}" value="${p.end_date}"></label>
          <span style="display:flex;gap:8px;flex:1 1 220px"><button class="btn btn-ok" data-act="pok" data-id="${p.id}">✓ Approva</button><button class="btn btn-ghost" data-act="pno" data-id="${p.id}">Rifiuta</button></span>
        </div>` : ""}
      ${p.status === "approvata" ? `<div class="est">
        <div><small>Ordini con il codice</small><b>${p.results.ordini}</b><div class="tiny muted">stimati ${p.estimate.ordini_stimati ?? "—"}</div></div>
        <div><small>Incasso</small><b>${eur(p.results.incasso)}</b><div class="tiny muted">stimato ${eur(p.estimate.incasso_stimato)}</div></div>
        <div><small>Sconti concessi</small><b>${eur(p.results.sconti)}</b></div>
        <div><small>Clienti nuovi</small><b>${p.results.nuovi_clienti}</b></div></div>
        <p class="tiny muted">${p.end_date < today ? "Promozione conclusa." : p.start_date > today ? "Non ancora iniziata: i risultati arrivano dal " + fmtDate(p.start_date, { day: "numeric", month: "long" }) + "." : "In corso: i numeri si aggiornano da soli."} Approvata da ${esc(p.decided_by || "")}.</p>` : ""}
    </div>`;
    const open = promos.filter(p => p.status === "proposta"), done = promos.filter(p => p.status !== "proposta");
    return `${open.length ? `<div class="alertbar">🔔 ${open.length === 1 ? "C'è 1 promozione da decidere" : `Ci sono ${open.length} promozioni da decidere`}: guarda la stima e dammi l'ok.</div>` : ""}
      <h2 style="font-size:1.3rem">Consigli da decidere</h2>
      ${open.length ? open.map(card).join("") : `<div class="card pad muted" style="margin-bottom:12px">Nessuna proposta in sospeso. Ti propongo una promozione circa 5 settimane prima di ogni momento buono dell'anno.</div>`}
      ${done.length ? `<h2 style="font-size:1.3rem;margin-top:18px">Promozioni decise e risultati</h2>${done.map(card).join("")}` : ""}
      <h2 style="font-size:1.3rem;margin-top:18px">Calendario dei momenti buoni</h2>
      <p class="small muted">Con un margine lordo intorno al 30%, sconti oltre il 15% su tutto il catalogo si mangiano metà del guadagno: meglio sconti mirati (formati scorta, nuovi abbonamenti, primo ordine) e periodi brevi.</p>
      <div class="cal">${cal.map(t => `<div><b>${esc(t.title)}</b><span class="small muted">${fmtDate(t.start_date, { day: "numeric", month: "short" })} → ${fmtDate(t.end_date, { day: "numeric", month: "short", year: "numeric" })} · −${Number(t.percent)}%</span><div class="tiny" style="margin-top:4px">${esc(t.target)}</div></div>`).join("")}</div>
      <h2 style="font-size:1.3rem;margin-top:22px">Codici partner e sconti</h2>
      <div class="card pad" style="margin-bottom:14px">
        <h3>Nuovo codice partner</h3><p class="small muted">Per veterinari, toelettatori, volontari delle colonie: il cliente lo scrive nel carrello. Così sai chi ti porta clienti.</p>
        <div class="row"><label class="f"><span>Codice</span><input class="in" id="cp_code" placeholder="VET-RAPALLO" style="text-transform:uppercase"></label>
          <label class="f" style="flex:0 1 130px"><span>Sconto %</span><input class="in" id="cp_pct" type="number" min="1" max="50" value="10"></label>
          <label class="f"><span>Partner</span><input class="in" id="cp_partner" placeholder="Ambulatorio veterinario …"></label></div>
        <div class="row" style="align-items:center"><label class="check"><input type="checkbox" id="cp_first" checked> Solo sul primo ordine del cliente</label>
          <span style="flex:0"><button class="btn btn-pri" data-act="cpadd">Crea codice</button></span></div></div>
      ${codes.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Codice</th><th>Tipo</th><th>Partner o periodo</th><th class="num">Sconto</th><th class="num">Ordini</th><th class="num">Venduto</th><th>Attivo</th></tr></thead>
      <tbody>${codes.map(c => `<tr><td><b>${esc(c.code)}</b>${c.first_order_only ? `<div class="tiny muted">solo primo ordine</div>` : ""}</td><td class="small">${{ partner: "Partner", benvenuto: "Benvenuto", promo: "Promozione" }[c.kind] || c.kind}</td>
        <td class="small">${esc(c.partner || c.title || "")}${c.valid_from ? `<br>${fmtDate(c.valid_from, { day: "numeric", month: "short" })} → ${fmtDate(c.valid_to, { day: "numeric", month: "short" })}` : ""}</td><td class="num">${Number(c.percent)}%</td>
        <td class="num">${use[c.code]?.n || 0}</td><td class="num">${eur(use[c.code]?.t || 0)}</td>
        <td><input type="checkbox" ${c.active ? "checked" : ""} data-cp="${esc(c.code)}" aria-label="Attivo" style="width:20px;height:20px;accent-color:var(--lilac-d)"></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }

  /* ----- incassi ----- */
  async function vIncassi() {
    if (!st.month) st.month = todayRome().slice(0, 7);
    const r = await rpc("month_report", { p_month: st.month + "-01" });
    const k = (l, v) => `<div class="card kpi"><small>${l}</small><b>${v}</b></div>`;
    return `<div class="sbar"><label class="f" style="margin:0"><span class="sr">Mese</span><input class="in" type="month" id="mon" value="${st.month}" style="width:auto"></label>
        <b style="text-transform:capitalize">${parseDate(st.month + "-01").toLocaleDateString("it-IT", { month: "long", year: "numeric" })}</b>
        <button class="btn btn-ghost btn-sm" data-act="csv">⬇ Esporta ordini (CSV per il commercialista)</button></div>
      <div class="kpis">${k("Consegnato (IVA incl.)", eur(r.totale))}${k("Imponibile", eur(r.imponibile))}${k("IVA", eur(r.iva))}${k("Consegne", r.consegnati)}${k("Scontrino medio", eur(r.scontrino_medio))}
        ${k("Con carta", eur(r.carta))}${k("Alla consegna", eur(r.alla_consegna))}${k("Sconti fatti", eur(r.sconti))}${k("Costi consegna incassati", eur(r.costi_consegna))}${k("Rimborsi", `${eur(r.rimborsi)} <span class="small muted">(${r.rimborsi_n})</span>`)}</div>
      <div class="kpis">${k("Abbonati attivi", r.abbonati_attivi)}${k("In pausa", r.abbonati_in_pausa)}${k("Nuovi abbonati nel mese", r.nuovi_abbonati)}${k("Disdette nel mese", r.disdette)}${k("Consegne da abbonamento", r.da_abbonamento)}${k("Ordini annullati", r.annullati)}</div>
      <div class="row" style="align-items:flex-start">
        <div class="card pad"><h3>Per comune</h3>${r.per_comune.length ? `<table class="t"><tbody>${r.per_comune.map(c => `<tr><td>${esc(c.comune)}</td><td class="num">${c.ordini}</td><td class="num">${eur(c.totale)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nessuna consegna.</p>`}</div>
        <div class="card pad"><h3>Prodotti più venduti</h3>${r.top_prodotti.length ? `<table class="t"><tbody>${r.top_prodotti.map(p => `<tr><td>${esc(p.name)} <span class="muted small">${esc(p.size || "")}</span></td><td class="num">${p.qty}</td><td class="num">${eur(p.totale)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">Nessuna vendita.</p>`}</div>
      </div>`;
  }
  async function exportCsv() {
    const m0 = st.month + "-01", d = parseDate(m0); d.setMonth(d.getMonth() + 1); const m1 = d.toLocaleDateString("sv-SE");
    const rows = ok(await sb.from("orders").select("code,delivery_date,delivered_at,customer_name,city,source,payment,payment_status,status,subtotal,discount,delivery_fee,total,vat_rate,taxable,vat_amount")
      .gte("delivery_date", m0).lt("delivery_date", m1).order("delivery_date"));
    const head = ["Codice", "Data consegna", "Consegnato il", "Cliente", "Comune", "Origine", "Pagamento", "Stato pagamento", "Stato", "Prodotti", "Sconto", "Consegna", "Totale", "Aliquota IVA", "Imponibile", "IVA"];
    const num = v => String(Number(v).toFixed(2)).replace(".", ",");
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [head.map(q).join(";"), ...rows.map(o => [o.code, o.delivery_date, o.delivered_at ? fmtDT(o.delivered_at) : "", o.customer_name, o.city, o.source, PAY[o.payment], PAYST[o.payment_status], STATUS[o.status],
      num(o.subtotal), num(o.discount), num(o.delivery_fee), num(o.total), num(o.vat_rate), num(o.taxable), num(o.vat_amount)].map(q).join(";"))];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `micioshop-ordini-${st.month}.csv`; a.click(); toast(`${rows.length} ordini esportati`);
  }

  /* ----- impostazioni ----- */
  let SET = null;
  async function vImpostazioni() {
    SET = JSON.parse(JSON.stringify(ok(await sb.from("settings").select("data").eq("id", 1).maybeSingle()).data));
    return setForm();
  }
  function setForm() {
    const s = SET, inp = (k, l, t = "text", h = "") => `<label class="f"><span>${l}</span><input class="in" data-set="${k}" type="${t}" ${t === "number" ? 'step="0.01"' : ""} value="${esc(s[k] ?? "")}">${h ? `<small>${h}</small>` : ""}</label>`;
    const chk = (k, l, h) => `<label class="check" style="margin-bottom:10px"><input type="checkbox" data-setb="${k}" ${s[k] ? "checked" : ""}><span>${l}${h ? `<br><span class="small muted" style="font-weight:600">${h}</span>` : ""}</span></label>`;
    return `<div class="card pad block"><h3>Apertura e pagamenti</h3>
        ${chk("ordiniAperti", "Ordini aperti", "Spento: i clienti vedono prodotti e carrello, ma al posto della cassa trovano la pagina «Apriamo a breve» per lasciare il contatto. Lo staff può sempre inserire ordini telefonici.")}
        ${chk("caneAttivo", "Sezione cane attiva", "Spento: spariscono la voce «Cane», i prodotti per cani e il riquadro del cane in home; il sito non accetta ordini con prodotti per cani. Gli abbonamenti già attivi non cambiano e negli ordini telefonici li vedi sempre.")}
        <div class="row">${inp("scontoBenvenuto", "Sconto di benvenuto %", "number", "Per chi lascia il contatto o si iscrive, sul primo ordine")}${inp("codiceBenvenuto", "Codice di benvenuto", "text", "Il codice da usare nel carrello")}</div></div>
      <div class="card pad block"><h3>Negozio e contatti</h3>
        <div class="row">${inp("negozio", "Nome")}${inp("slogan", "Slogan")}</div>
        <div class="row">${inp("telefono", "Telefono")}${inp("whatsapp", "WhatsApp", "text", "Con prefisso, es. 39 333 1234567: mostra il pulsante verde")}${inp("email", "Email", "email")}</div>
        <div class="row">${inp("ragioneSociale", "Ragione sociale")}${inp("partitaIva", "Partita IVA")}</div>
        <div class="row">${inp("sede", "Sede legale")}${inp("emailPrivacy", "Email per la privacy", "email", "Compare in informativa privacy e cookie")}</div></div>
      <div class="card pad block"><h3>Prezzi e consegna</h3>
        <div class="row">${inp("ivaPercent", "IVA %", "number", "Vale per i nuovi ordini")}${inp("ordineMinimo", "Ordine minimo €", "number")}${inp("costoConsegna", "Costo consegna €", "number")}${inp("sogliaConsegnaGratis", "Consegna gratis da €", "number")}</div>
        <div class="row">${inp("scontoAbbonamento", "Sconto abbonamento %", "number")}${inp("oraLimite", "Ora limite per il giorno dopo", "number", "Es. 12 = ordini entro le 12:00")}${inp("anticipoAbbonamenti", "Giorni di anticipo abbonamenti", "number", "Quando creare l'ordine prima della consegna")}${inp("fasciaOraria", "Fascia oraria")}</div></div>
      <div class="card pad block"><h3>Comuni e giorni di consegna</h3>
        <div class="tablewrap"><table class="t"><thead><tr><th>Comune</th><th>CAP</th>${[1, 2, 3, 4, 5, 6].map(d => `<th>${DAYS[d]}</th>`).join("")}<th></th></tr></thead>
        <tbody>${(s.zone || []).map((z, i) => `<tr><td><input class="in" data-z="${i}" data-zk="comune" value="${esc(z.comune)}" style="min-width:160px"></td><td><input class="in mini" data-z="${i}" data-zk="cap" value="${esc((z.cap || []).join(", "))}"></td>
          ${[1, 2, 3, 4, 5, 6].map(d => `<td><input type="checkbox" data-z="${i}" data-zd="${d}" ${(z.giorni || []).includes(d) ? "checked" : ""} style="width:20px;height:20px;accent-color:var(--lilac-d)" aria-label="${DAYS_LONG[d]}"></td>`).join("")}
          <td><button class="iconbtn" data-act="zdel" data-i="${i}" aria-label="Togli comune">${ICO.trash}</button></td></tr>`).join("")}</tbody></table></div>
        <button class="btn btn-ghost btn-sm" style="margin-top:10px" data-act="zadd">+ Aggiungi comune</button></div>
      <div class="card pad block"><h3>Giorni senza consegne</h3><p class="small muted">Festività o ferie: nessun ordine e nessun abbonamento viene messo in questi giorni.</p>
        <div class="chips" style="flex-wrap:wrap;margin-bottom:10px">${(s.chiusure || []).slice().sort().map(d => `<span class="chip">${fmtDate(d, { day: "numeric", month: "short", year: "numeric" })} <button class="lnk" data-act="cdel" data-v="${d}" aria-label="Togli">×</button></span>`).join("") || `<span class="muted small">Nessuno</span>`}</div>
        <div class="row" style="max-width:420px"><input class="in" type="date" id="cadd"><button class="btn btn-ghost" data-act="cadd" style="flex:0">Aggiungi</button></div></div>
      <button class="btn btn-pri" data-act="setsave">Salva le impostazioni</button>`;
  }
  function readSetForm() {
    $$("[data-setb]").forEach(el => { SET[el.dataset.setb] = el.checked; });
    $$("[data-set]").forEach(el => { const k = el.dataset.set; SET[k] = el.type === "number" ? (el.value === "" ? null : Number(el.value)) : el.value.trim(); });
    $$("[data-zk]").forEach(el => { const z = SET.zone[+el.dataset.z]; if (el.dataset.zk === "cap") z.cap = el.value.split(",").map(x => x.trim()).filter(Boolean); else z.comune = el.value.trim(); });
    SET.zone.forEach((z, i) => { z.giorni = $$(`[data-z="${i}"][data-zd]`).filter(c => c.checked).map(c => +c.dataset.zd); });
  }

  /* ----- account ----- */
  async function vAccount() {
    const [rows, custs] = await Promise.all([
      sb.from("profiles").select("*").order("active", { ascending: false }).order("role").order("name").then(ok),
      sb.from("customers").select("*").order("created_at", { ascending: false }).limit(1000).then(ok)
    ]);
    st.cache.customers = custs;
    const cl = custs.slice(0, 15);
    return `<h3>Staff</h3><div class="sbar"><button class="btn btn-pri btn-sm" data-act="unew">+ Nuovo account</button>
      <span class="small muted">${st.me.role === "titolare" ? "Il titolare può creare e modificare gli account degli autisti." : "Il tecnico gestisce tutti gli account."}</span></div>
      <div class="tablewrap"><table class="t"><thead><tr><th>Nome</th><th>Utente</th><th>Ruolo</th><th>Telefono</th><th>Stato</th><th></th></tr></thead>
      <tbody>${rows.map(u => `<tr><td><b>${esc(u.name)}</b>${u.id === st.me.id ? ` <span class="pill">tu</span>` : ""}</td><td>${esc(u.username)}</td><td>${ROLE[u.role]}</td><td>${esc(u.phone || "")}</td>
        <td>${u.active ? `<span class="pill attivo">Attivo</span>` : `<span class="pill annullato">Disattivato</span>`}</td>
        <td>${st.me.role === "tecnico" || u.role === "autista" ? `<button class="btn btn-ghost btn-xs" data-act="uedit" data-id="${u.id}">Modifica</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <h3 style="margin-top:22px">Clienti <span class="pill">${custs.length}</span></h3>
      <div class="sbar"><button class="btn btn-pri btn-sm" data-act="cnew">+ Nuovo cliente</button><a class="btn btn-ghost btn-sm" href="#/staff/clienti">Apri Clienti</a>
        <span class="small muted">${custs.filter(c => c.auth_id).length} con accesso al sito${custs.length > cl.length ? ` · qui gli ultimi ${cl.length}` : ""}</span></div>
      ${cl.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Nome</th><th>Accesso (email)</th><th>Cellulare</th><th>Comune</th><th>Stato</th><th></th></tr></thead>
      <tbody>${cl.map(c => `<tr><td><b>${esc(c.name)}</b></td><td class="small">${esc(c.email || "—")}</td><td>${esc(c.phone || "")}</td><td>${esc(c.city || "")}</td>
        <td><span class="pill ${c.auth_id ? "attivo" : ""}">${c.auth_id ? "Account" : SRC[c.source]}</span></td>
        <td><button class="btn btn-ghost btn-xs" data-act="copen" data-id="${c.id}">Apri</button></td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted small">Nessun cliente per ora.</p>`}`;
  }
  async function userModal(id) {
    const u = id ? ok(await sb.from("profiles").select("*").eq("id", id).maybeSingle()) : { username: "", name: "", phone: "", role: "autista", active: true };
    const roles = st.me.role === "tecnico" ? ["autista", "titolare", "tecnico"] : ["autista"];
    const m = modal(`${mh(id ? "Modifica account" : "Nuovo account")}
      <div class="row"><label class="f"><span>Nome e cognome</span><input class="in" id="u_name" value="${esc(u.name)}"></label><label class="f"><span>Telefono</span><input class="in" id="u_phone" value="${esc(u.phone || "")}"></label></div>
      <div class="row"><label class="f"><span>Nome utente</span><input class="in" id="u_user" value="${esc(u.username)}" autocapitalize="off"></label>
        <label class="f"><span>Ruolo</span><select class="in" id="u_role" ${u.id === st.me.id ? "disabled" : ""}>${roles.map(r => `<option value="${r}" ${u.role === r ? "selected" : ""}>${ROLE[r]}</option>`).join("")}</select></label></div>
      <label class="f"><span>${id ? "Nuova password (lascia vuoto per non cambiarla)" : "Password"}</span><input class="in" id="u_pw" type="text" autocomplete="new-password"><small><button class="lnk" type="button" id="u_gen">Genera una password sicura</button></small></label>
      ${id && u.id !== st.me.id ? `<label class="check" style="margin-bottom:12px"><input type="checkbox" id="u_active" ${u.active ? "checked" : ""}> Account attivo</label>` : ""}
      <div class="row" style="justify-content:space-between">${id && u.id !== st.me.id ? `<button class="btn btn-bad btn-sm" id="u_del" style="flex:0">Elimina</button>` : "<span></span>"}
        <span style="display:flex;gap:8px;flex:0"><button class="btn btn-ghost" data-act="close">Indietro</button><button class="btn btn-pri" id="u_save">Salva</button></span></div>`);
    $("#u_gen", m).onclick = () => { $("#u_pw", m).value = genPw(); };
    if ($("#u_del", m)) $("#u_del", m).onclick = async () => { if (!confirm("Eliminare l'account? Se ha già fatto consegne verrà solo disattivato.")) return; try { await rpc("staff_delete", { p_id: id }); toast("Fatto"); closeModal(); reload(); } catch (e) { toast(errMsg(e), 1); } };
    $("#u_save", m).onclick = async () => {
      const p = { id: id || null, username: $("#u_user", m).value.trim(), name: $("#u_name", m).value.trim(), phone: $("#u_phone", m).value.trim(), role: $("#u_role", m).value,
        active: $("#u_active", m) ? $("#u_active", m).checked : true }, pw = $("#u_pw", m).value;
      if (pw) p.password = pw;
      try { await rpc("staff_save", { p }); toast("Account salvato"); closeModal(); reload(); } catch (e) { toast(errMsg(e), 1); }
    };
  }
  function genPw() {
    const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%+=?", r = crypto.getRandomValues(new Uint32Array(20));
    let p = Array.from(r, x => a[x % a.length]).join("");
    if (!/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/[0-9]/.test(p) || !/[!#%+=?]/.test(p)) return genPw();
    return p;
  }

  /* ----- sicurezza ----- */
  async function vSicurezza() {
    const s = await rpc("my_security");
    return `<div class="row" style="align-items:flex-start">
      <div class="card pad"><h3>Password</h3><p class="small muted">Almeno 12 caratteri con maiuscole, minuscole, numeri o simboli.</p>
        <label class="f"><span>Password attuale</span><input class="in" id="pw0" type="password" autocomplete="current-password"></label>
        <label class="f"><span>Nuova password</span><input class="in" id="pw1" type="text" autocomplete="new-password"><small><button class="lnk" data-act="pwgen">Genera una password sicura</button> · salvala nel gestore password del telefono</small></label>
        <button class="btn btn-pri" data-act="pwsave">Cambia password</button></div>
      <div class="card pad"><h3>Google Authenticator</h3>
        ${s.mfa ? `<div class="note ok">Attivo: a ogni accesso ti chiediamo il codice di 6 cifre.</div><p class="small muted" style="margin-top:10px">Telefono perso? L'accesso si sblocca dal pannello Supabase cancellando il fattore dell'utente.</p>`
          : `<p class="small muted">Protegge l'area staff anche se qualcuno scopre la password. Si attiva una volta sola.</p><div id="mfabox"><button class="btn btn-lilac" data-act="mfastart">Attiva Google Authenticator</button></div>`}
      </div></div>`;
  }

  const PET_LABEL = { giro: "Giro", ordini: "Ordini", abbonamenti: "Abbonamenti", magazzino: "Magazzino", promozioni: "Promozioni", incassipet: "Incassi" };
  const VIEWS = { incassipet: () => vIncassi(), giro: vGiro, ordini: vOrdini, abbonamenti: vAbbonamenti, clienti: vClienti, magazzino: vMagazzino, promozioni: vPromozioni, incassi: vIncassi, impostazioni: vImpostazioni, account: vAccount, sicurezza: vSicurezza };

  /* ----- azioni ----- */
  const ACT = {
    slogin: async (el, e) => {
      e.preventDefault(); const u = $("#lu").value.trim(), p = $("#lp").value;
      if (!u || !p) return toast("Scrivi nome utente e password", 1);
      el.disabled = true;
      const { error } = await sb.auth.signInWithPassword({ email: `${u.toLowerCase()}@${STAFF_DOMAIN}`, password: p });
      if (error) { el.disabled = false; return toast(/fetch/i.test(error.message) ? errMsg(error) : "Nome utente o password non corretti", 1); }
      await loadMe();
      if (!st.me && !st.mfa) { el.disabled = false; return toast("Account non attivo", 1); }
      render(route().arg, true);
    },
    smfa: async el => {
      const code = digits($("#lc").value); if (code.length !== 6) return toast("Il codice ha 6 cifre", 1);
      el.disabled = true;
      const { data: f } = await sb.auth.mfa.listFactors(); const t = (f?.totp || []).find(x => x.status === "verified");
      const { error } = t ? await sb.auth.mfa.challengeAndVerify({ factorId: t.id, code }) : { error: 1 };
      if (error) { el.disabled = false; return toast("Codice non valido o scaduto: usa quello nuovo", 1); }
      await loadMe(); render(route().arg, true);
    },
    slogout: async () => { clearInterval(st.timer); await sb.auth.signOut(); st.me = null; st.mfa = false; setPhoneOrder(false); location.hash = "#/"; toast("Sei uscito dall'area staff"); },
    sphone: () => { setPhoneOrder(true); location.hash = "#/gatto"; toast("Aggiungi i prodotti al carrello, poi vai alla cassa"); },
    dshift: el => { st.day = addDays(st.day, +el.dataset.d); paint(); },
    dtoday: () => { st.day = todayRome(); paint(); },
    dprint: () => print(),
    dconfirm: async () => { try { const n = await rpc("confirm_day", { p_date: st.day }); toast(`${n} ordini confermati`); reload(); } catch (e) { toast(errMsg(e), 1); } },
    dassign: async () => {
      const d = $("#drvsel").value; if (!d) return toast("Scegli a chi assegnare il giro", 1);
      try { const n = await rpc("assign_day", { p_date: st.day, p_driver: d }); toast(`${n} consegne assegnate`); reload(); } catch (e) { toast(errMsg(e), 1); }
    },
    ost: el => setOrder(el.dataset.id, { status: el.dataset.s }, el.dataset.s === "in_consegna" ? "Buon giro! 🚚" : "Fatto"),
    odone: async el => {
      const o = await getOrder(el.dataset.id);
      if (o.payment_status === "da_incassare" && !confirm(`Hai incassato ${eur(o.total)} da ${o.customer_name}?`)) return;
      setOrder(o.id, { status: "consegnato" }, "Consegnato ✓");
    },
    ofail: async el => {
      const why = await ask("Consegna non riuscita", { label: "Cosa è successo?", placeholder: "Es. nessuno in casa, citofono non funziona", required: 3, okText: "Registra" });
      if (why) setOrder(el.dataset.id, { status: "confermato", delivery_note: `${fmtDT(new Date().toISOString())} · ${why}` }, "Registrato: l'ordine torna da consegnare");
    },
    odet: el => orderDetail(el.dataset.id),
    osave: async el => {
      const m = $("#ov .modal"), info = JSON.parse(m.dataset.order), patch = { notes: $("#onotes").value.trim() || null };
      if (info.open) {
        const d = $("#odate").value; if (d && d !== info.delivery_date) patch.delivery_date = d;
        const drv = $("#odrv").value || null; if (drv !== info.driver_id) patch.driver_id = drv;
        patch.address = $("#oaddr").value.trim(); patch.address_notes = $("#oaddn").value.trim() || null;
        if (!patch.address) return toast("L'indirizzo non può essere vuoto", 1);
      }
      setOrder(el.dataset.id, patch, "Modifiche salvate");
    },
    ocanc: async el => {
      const s = el.dataset.s, why = await ask(s === "rimborsato" ? "Rimborsa l'ordine" : "Annulla l'ordine", { label: "Motivazione (resta nel registro)", required: 5, okText: s === "rimborsato" ? "Rimborsa" : "Annulla l'ordine", danger: true });
      if (why) setOrder(el.dataset.id, { status: s, status_reason: why }, s === "rimborsato" ? "Ordine rimborsato" : "Ordine annullato");
    },
    ofilt: el => { st.filt.ordini.s = el.dataset.v; paint(); },
    afilt: el => { st.filt.abbonamenti.s = el.dataset.v; paint(); },
    arun: async () => { try { const r = await rpc("run_subscriptions", {}); toast(`Ordini creati: ${r.ordini_creati}${r.problemi ? ` · problemi: ${r.problemi}` : ""}`); reload(); } catch (e) { toast(errMsg(e), 1); } },
    aact: el => subStaff(el.dataset.id, el.dataset.a),
    adate: el => { const s = st.cache.subs.find(x => x.id === el.dataset.id); subDateModal(s, d => subStaff(s.id, "data", d)); },
    aedit: el => {
      const s = st.cache.subs.find(x => x.id === el.dataset.id);
      const lines = s.items.map(i => ({ id: i.id, qty: i.qty, available: !!S.byId[i.id]?.available }));
      subEditModal({ ...s, lines }, async (ls, w) => { if (w !== s.every_weeks) await rpc("subscription_action", { p_token: null, p_id: s.id, p_action: "frequenza", p_value: String(w) }).catch(e => toast(errMsg(e), 1)); await subStaff(s.id, "prodotti", JSON.stringify(ls)); });
    },
    acancel: async el => { const why = await ask("Annullare l'abbonamento?", { label: "Motivazione", okText: "Annulla abbonamento", danger: true }); if (why !== null) subStaff(el.dataset.id, "annulla", why || "Annullato dallo staff"); },
    pnew: () => productModal(null),
    pedit: el => productModal(S.byId[el.dataset.id]),
    cfilt: el => { (st.filt.clienti = st.filt.clienti || { s: "tutti", q: "" }).s = el.dataset.v; paint(); },
    copen: el => customerModal(el.dataset.id),
    cnew: () => newCustomerModal(),
    dogtoggle: async el => {
      const on = S.settings.caneAttivo === false;
      if (!on && !confirm("Disattivare la sezione cane? I clienti vedranno solo i prodotti per il gatto.")) return;
      el.disabled = true;
      try {
        const cur = ok(await sb.from("settings").select("data").eq("id", 1).maybeSingle()).data;
        cur.caneAttivo = on; ok(await sb.from("settings").update({ data: cur }).eq("id", 1));
        S.settings = cur; $("#foot").innerHTML = footer(); toast(on ? "Sezione cane attivata" : "Sezione cane disattivata"); reload();
      } catch (e) { el.disabled = false; toast(errMsg(e), 1); }
    },
    csave: async el => {
      const v = id => ($("#" + id)?.value || "").trim(), c = st.cache.customers.find(x => x.id === el.dataset.id);
      const patch = { name: v("cu_name"), phone: v("cu_phone") || null, city: v("cu_city") || null, address: v("cu_addr") || null, address_notes: v("cu_addn") || null, staff_notes: v("cu_notes") || null, promo_ok: $("#cu_promo").checked, profiling_ok: $("#cu_profiling").checked };
      if (!c.auth_id) patch.email = v("cu_email").toLowerCase() || null;
      if (!patch.name) return toast("Il nome non può essere vuoto", 1);
      try { ok(await sb.from("customers").update(patch).eq("id", c.id)); toast("Cliente salvato"); closeModal(); reload(); } catch (e) { toast(/duplicate/i.test(e.message) ? "Questa email è già di un altro cliente" : errMsg(e), 1); }
    },
    creset: async el => {
      const c = st.cache.customers.find(x => x.id === el.dataset.id);
      if (!confirm(`Mandare a ${c.email} l'email per scegliere una nuova password?`)) return;
      const { error } = await sb.auth.resetPasswordForEmail(c.email, { redirectTo: location.origin + "/" });
      if (error) return toast(errMsg(error), 1);
      toast("Email inviata a " + c.email);
    },
    ccsv: () => {
      const rows = (st.cache.customers || []).filter(c => c.promo_ok);
      const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [["Nome", "Email", "Cellulare", "Comune", "Stato", "Dal", "Consenso promozioni dal", "Offerte personalizzate"].map(q).join(";"), ...rows.map(c => [c.name, c.email, c.phone, c.city, c.auth_id ? "Account" : SRC[c.source], c.created_at.slice(0, 10), (c.promo_at || "").slice(0, 10), c.profiling_ok ? "sì" : "no"].map(q).join(";"))];
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
      a.download = `micioshop-contatti-promozioni-${todayRome()}.csv`; a.click(); toast(`${rows.length} contatti esportati`);
    },
    pok: async el => {
      const id = el.dataset.id, pct = Number($("#pp_" + id).value), a = $("#ps_" + id).value, b = $("#pe_" + id).value;
      if (!confirm(`Approvi la promozione: −${pct}% dal ${fmtDate(a, { day: "numeric", month: "long" })} al ${fmtDate(b, { day: "numeric", month: "long" })}? Il codice si attiva da solo in quelle date.`)) return;
      try { await rpc("promo_decide", { p_id: id, p_approve: true, p_percent: pct, p_start: a, p_end: b }); toast("Promozione approvata: codice creato"); reload(); } catch (e) { toast(errMsg(e), 1); }
    },
    pno: async el => { try { await rpc("promo_decide", { p_id: el.dataset.id, p_approve: false }); toast("Proposta rifiutata"); reload(); } catch (e) { toast(errMsg(e), 1); } },
    opaysave: async el => {
      const link = ($("#opaylink").value || "").trim();
      if (link && !/^https:\/\/\S+$/.test(link)) return toast("Il link deve iniziare con https://", 1);
      try { ok(await sb.from("orders").update({ pay_link: link || null }).eq("id", el.dataset.id)); st.cache.order.pay_link = link || null; toast("Link salvato: il cliente lo vede in «I miei ordini»"); } catch (e) { toast(errMsg(e), 1); }
    },
    opaywa: async el => {
      const o = st.cache.order, link = ($("#opaylink").value || "").trim();
      if (!/^https:\/\/\S+$/.test(link)) return toast("Incolla prima il link di pagamento", 1);
      if (link !== o.pay_link) await ACT.opaysave(el);
      window.open(`https://wa.me/${waNum(o.phone)}?text=${encodeURIComponent(payMsg(o, link))}`, "_blank", "noopener");
    },
    opaymail: async el => {
      const o = st.cache.order, link = ($("#opaylink").value || "").trim();
      if (!/^https:\/\/\S+$/.test(link)) return toast("Incolla prima il link di pagamento", 1);
      if (link !== o.pay_link) await ACT.opaysave(el);
      location.href = `mailto:${encodeURIComponent(o.email)}?subject=${encodeURIComponent("MicioShop · pagamento ordine " + o.code)}&body=${encodeURIComponent(payMsg(o, link))}`;
    },
    opaid: el => { const o = st.cache.order; if (confirm(`Confermi di aver ricevuto ${eur(o.total)} per l'ordine ${o.code}?`)) setOrder(el.dataset.id, { payment_status: "pagato" }, "Pagamento registrato"); },
    cpadd: async () => {
      const row = { code: $("#cp_code").value.trim().toUpperCase(), percent: Number($("#cp_pct").value), partner: $("#cp_partner").value.trim() || null, first_order_only: $("#cp_first").checked };
      if (!/^[A-Z0-9-]{3,20}$/.test(row.code)) return toast("Codice: 3-20 caratteri tra lettere, numeri e trattino", 1);
      if (!(row.percent > 0 && row.percent <= 50)) return toast("Sconto tra 1 e 50%", 1);
      try { ok(await sb.from("coupons").insert(row)); toast("Codice creato"); reload(); } catch (e) { toast(/duplicate/i.test(e.message) ? "Questo codice esiste già" : errMsg(e), 1); }
    },
    csv: () => exportCsv().catch(e => toast(errMsg(e), 1)),
    zadd: () => { readSetForm(); SET.zone.push({ comune: "", cap: [], giorni: [] }); $("#spane").innerHTML = setForm(); },
    zdel: el => { readSetForm(); SET.zone.splice(+el.dataset.i, 1); $("#spane").innerHTML = setForm(); },
    cadd: () => { readSetForm(); const v = $("#cadd").value; if (!v) return; SET.chiusure = [...new Set([...(SET.chiusure || []), v])]; $("#spane").innerHTML = setForm(); },
    cdel: el => { readSetForm(); SET.chiusure = (SET.chiusure || []).filter(d => d !== el.dataset.v); $("#spane").innerHTML = setForm(); },
    setsave: async el => {
      readSetForm();
      if (SET.zone.some(z => !z.comune || !z.giorni.length)) return toast("Ogni comune deve avere un nome e almeno un giorno", 1);
      el.disabled = true;
      SET.codiceBenvenuto = String(SET.codiceBenvenuto || "BENVENUTO10").toUpperCase().replace(/[^A-Z0-9-]/g, "");
      if (!(Number(SET.scontoBenvenuto) > 0 && Number(SET.scontoBenvenuto) <= 50)) { el.disabled = false; return toast("Sconto di benvenuto tra 1 e 50%", 1); }
      try {
        ok(await sb.from("coupons").upsert({ code: SET.codiceBenvenuto, percent: Number(SET.scontoBenvenuto), first_order_only: true, kind: "benvenuto", title: "Benvenuto", active: true }, { onConflict: "code" }));
        ok(await sb.from("settings").update({ data: SET }).eq("id", 1)); S.settings = JSON.parse(JSON.stringify(SET)); S.dates = {}; $("#foot").innerHTML = footer(); toast("Impostazioni salvate"); }
      catch (e) { toast(errMsg(e), 1); }
      el.disabled = false;
    },
    unew: () => userModal(null),
    uedit: el => userModal(el.dataset.id),
    pwgen: () => { $("#pw1").value = genPw(); },
    pwsave: async () => { try { await rpc("change_my_password", { p_current: $("#pw0").value, p_new: $("#pw1").value }); toast("Password cambiata"); reload(); } catch (e) { toast(errMsg(e), 1); } },
    mfastart: async () => {
      try {
        const { data: f } = await sb.auth.mfa.listFactors();
        for (const x of (f?.all || []).filter(x => x.status !== "verified")) await sb.auth.mfa.unenroll({ factorId: x.id });
        const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Google Authenticator " + new Date().toLocaleDateString("it-IT"), issuer: "MicioShop" });
        if (error) throw error;
        $("#mfabox").innerHTML = `<ol class="small" style="padding-left:18px"><li>Apri Google Authenticator e tocca +</li><li>Inquadra il codice QR (o inserisci la chiave)</li><li>Scrivi qui il codice di 6 cifre</li></ol>
          <div class="qr"><img src="${data.totp.qr_code}" alt="Codice QR per Google Authenticator"></div>
          <p class="tiny muted" style="word-break:break-all">Chiave: <code>${esc(data.totp.secret)}</code></p>
          <div class="row"><input class="in" id="mfacode" inputmode="numeric" maxlength="7" placeholder="123456"><button class="btn btn-pri" data-act="mfaok" data-f="${data.id}" style="flex:0">Conferma</button></div>`;
      } catch (e) { toast(errMsg(e), 1); }
    },
    mfaok: async el => {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: el.dataset.f, code: digits($("#mfacode").value) });
      if (error) return toast("Codice non valido: controlla l'ora del telefono e riprova", 1);
      toast("Google Authenticator attivo"); reload();
    }
  };

  /* campi che si salvano da soli */
  document.addEventListener("change", async e => {
    const el = e.target;
    if (el.id === "dayin" && el.value) { st.day = el.value; paint(); }
    if (el.id === "mon" && el.value) { st.month = el.value; paint(); }
    if (el.id === "msp") { st.filt.magazzino.sp = el.value; paint(true); }
    if (el.id === "mcat") { st.filt.magazzino.cat = el.value; paint(true); }
    if (el.id === "mlow") { st.filt.magazzino.low = el.checked; paint(true); }
    if (el.dataset.pf) {
      const k = el.dataset.pf, v = el.type === "checkbox" ? el.checked : (k === "price" ? Number(el.value) : parseInt(el.value || "0", 10));
      if (k === "price" && !(v >= 0)) return toast("Prezzo non valido", 1);
      try { ok(await sb.from("products").update({ [k]: v }).eq("id", el.dataset.id)); const p = S.byId[el.dataset.id]; if (p) p[k] = v; toast("Salvato"); if (k === "stock" || k === "min_stock") el.closest("tr").querySelector('[data-pf="stock"]').classList.toggle("low", p.stock <= p.min_stock); }
      catch (err) { toast(errMsg(err), 1); }
    }
    if (el.dataset.cp) { try { ok(await sb.from("coupons").update({ active: el.checked }).eq("code", el.dataset.cp)); toast(el.checked ? "Codice attivo" : "Codice disattivato"); } catch (err) { toast(errMsg(err), 1); } }
  });
  document.addEventListener("input", e => {
    const el = e.target, map = { oq: ["ordini"], aq: ["abbonamenti"], mq: ["magazzino"], cq: ["clienti"] }[el.id];
    if (!map) return;
    (st.filt[map[0]] = st.filt[map[0]] || { s: "tutti", q: "" }).q = el.value;
    clearTimeout(el._t); el._t = setTimeout(async () => { const pos = el.selectionStart, id = el.id; await paint(true); const n = $("#" + id); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 300);
  });
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "lc") ACT.smfa($("[data-act=smfa]")); });
  sb.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") { st.me = null; } });

  /* estensione Regali (js/staff-regali.js): viste e azioni aggiuntive */
  if (window.StaffRegali) {
    const ext = window.StaffRegali({ st, isMgr, reload, paint, render, SRC });
    const petIncassi = VIEWS.incassi;
    Object.assign(VIEWS, ext.VIEWS);
    VIEWS.incassi = (...a) => (regali() ? ext.VIEWS.incassi : petIncassi)(...a);
    Object.assign(ACT, ext.ACT);
  }
  /* estensione Felpe (js/staff-felpe.js) */
  if (window.StaffFelpe) {
    const ext = window.StaffFelpe({ st, isMgr, reload, paint, render });
    Object.assign(VIEWS, ext.VIEWS);
    Object.assign(ACT, ext.ACT);
  }
  return { render, ACT };
})();
