"use strict";
/* MicioShop · Area staff, linea FELPE (ordini, controllo immagini, Printful, grafiche, modelli, messaggi, incassi, impostazioni).
   Importi, stati e permessi li decide il database; Printful si raggiunge solo dalla funzione server "printful". */
window.StaffFelpe = function (ctx) {
  const { st, reload } = ctx;
  const ce = c => eur(Number(c || 0) / 100);
  const toCents = v => { const n = Number(String(v ?? "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const centsIn = c => c == null ? "" : (Number(c) / 100).toFixed(2).replace(".", ",");
  const waNum = p => { let d = digits(p); if (d.startsWith("00")) d = d.slice(2); if (d.length <= 10) d = "39" + d; return d; };
  const pill = (t, cls = "") => `<span class="pill ${cls}">${esc(t)}</span>`;
  const fail = e => toast(errMsg(e), 1);
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast("Copiato"); } catch { prompt("Copia il testo:", t); } };
  const link = path => location.origin + location.pathname.replace(/index\.html$/, "") + "#/" + path;
  const pub = p => `${SUPABASE_URL}/storage/v1/object/public/felpe/${String(p).split("/").map(encodeURIComponent).join("/")}`;
  const STATUS = { ricevuto: "Ricevuto", da_approvare: "Immagine da controllare", pronto_stampa: "Pronto per la stampa", bozza_printful: "Bozza su Printful",
    in_produzione: "In stampa", spedito: "Spedito", consegnato: "Consegnato", annullato: "Annullato", problema: "Problema" };
  const ST_CLS = { ricevuto: "nuovo", da_approvare: "nuovo", pronto_stampa: "confermato", bozza_printful: "confermato", in_produzione: "in_consegna", spedito: "in_consegna", consegnato: "consegnato", annullato: "annullato", problema: "annullato" };
  const PAY = { in_attesa: "Da pagare", pagato: "Pagato", parzialmente_rimborsato: "Rimborsato in parte", rimborsato: "Rimborsato" };
  const PAY_CLS = { in_attesa: "nuovo", pagato: "consegnato", parzialmente_rimborsato: "in_pausa", rimborsato: "annullato" };
  /* nomi dei colori Printful in italiano (quelli che vede il cliente) */
  const IT = { "Black": "Nero", "White": "Bianco", "Navy": "Blu navy", "Navy Blazer": "Blu navy", "Dark Heather": "Grigio scuro mélange", "Sport Grey": "Grigio sport", "Ash": "Grigio cenere",
    "Charcoal": "Antracite", "Carbon Grey": "Grigio carbone", "Red": "Rosso", "Cardinal Red": "Rosso cardinale", "Maroon": "Bordeaux", "Royal": "Blu royal", "Light Blue": "Azzurro", "Carolina Blue": "Azzurro Carolina",
    "Indigo Blue": "Blu indaco", "Forest Green": "Verde foresta", "Military Green": "Verde militare", "Irish Green": "Verde", "Light Pink": "Rosa chiaro", "Heliconia": "Fucsia", "Azalea": "Rosa azalea",
    "Purple": "Viola", "Gold": "Giallo oro", "Orange": "Arancione", "Sand": "Sabbia", "Tan": "Beige", "Brown": "Marrone", "Dark Chocolate": "Cioccolato", "Heather Grey": "Grigio mélange", "Athletic Heather": "Grigio atletico",
    "Graphite Heather": "Grafite mélange", "Safety Green": "Verde fluo", "Safety Orange": "Arancione fluo", "Safety Pink": "Rosa fluo", "Bone": "Avorio", "Vintage Black": "Nero vintage", "Team Purple": "Viola" };
  const itName = n => IT[n] || n;
  const filt = st.filt.fe = st.filt.fe || { s: "da_fare", q: "" };
  const cache = st.cache.fe = st.cache.fe || {};

  async function pf(action, body = {}) {
    const { data } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/printful`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + (data && data.session ? data.session.access_token : ""), "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Printful non risponde");
    return j;
  }

  /* =========== ORDINI =========== */
  async function vOrdini() {
    const [d, rows] = await Promise.all([rpc("felpe_dashboard"), sb.from("apparel_orders").select("id,code,created_at,buyer_name,city,total_cents,payment_status,status,pay_link,items").order("created_at", { ascending: false }).limit(300).then(ok)]);
    const k = (n, l, warn) => `<div class="card kpi ${n && warn ? "warn" : ""}"><small>${l}</small><b>${n}</b></div>`;
    const todo = o => ["da_approvare", "pronto_stampa", "bozza_printful", "problema"].includes(o.status) || (o.payment_status === "in_attesa" && o.status === "ricevuto");
    const q = filt.q.trim().toLowerCase();
    const list = rows.filter(o => filt.s === "tutti" || (filt.s === "da_fare" ? todo(o) : filt.s === "corso" ? ["in_produzione", "spedito"].includes(o.status) : o.status === filt.s))
      .filter(o => !q || `${o.code} ${o.buyer_name} ${o.city}`.toLowerCase().includes(q));
    return `<div class="kpis">${k(d.da_approvare, "Immagini da controllare", 1)}${k(d.senza_link, "Senza link di pagamento", 1)}${k(d.in_attesa_pagamento, "In attesa di pagamento")}
        ${k(d.pronti_stampa, "Pagati da mandare in stampa", 1)}${k(d.bozze_printful, "Bozze da confermare su Printful", 1)}${k(d.in_produzione, "In stampa")}${k(d.problemi, "Problemi", 1)}</div>
      <div class="sbar" style="flex-wrap:wrap;gap:8px">
        <div class="chips">${[["da_fare", "Da fare"], ["corso", "In stampa e spediti"], ["consegnato", "Consegnati"], ["annullato", "Annullati"], ["tutti", "Tutti"]].map(([v, l]) => `<button class="chip ${filt.s === v ? "on" : ""}" data-act="fefilt" data-v="${v}">${l}</button>`).join("")}</div>
        <input class="in" id="feq" placeholder="Cerca codice, nome, città" value="${esc(filt.q)}" style="max-width:260px">
      </div>
      ${list.length ? `<div class="card"><table class="tbl"><thead><tr><th>Ordine</th><th>Cliente</th><th class="num">Pezzi</th><th class="num">Totale</th><th>Pagamento</th><th>Stato</th><th></th></tr></thead><tbody>
        ${list.map(o => `<tr><td><b>${esc(o.code)}</b><div class="tiny muted">${fmtDT(o.created_at)}</div></td><td>${esc(o.buyer_name)}<div class="tiny muted">${esc(o.city)}</div></td>
          <td class="num">${o.items.reduce((s, i) => s + (+i.qty || 0), 0)}${o.items.some(i => i.upload_path) ? ` <span title="Con immagine del cliente">📷</span>` : ""}</td><td class="num">${ce(o.total_cents)}</td>
          <td>${pill(PAY[o.payment_status], PAY_CLS[o.payment_status])}${o.payment_status === "in_attesa" && !o.pay_link && o.status !== "annullato" ? `<div class="tiny bad">senza link</div>` : ""}</td>
          <td>${pill(STATUS[o.status], ST_CLS[o.status])}</td><td><button class="btn btn-ghost btn-xs" data-act="feord" data-id="${o.id}">Apri</button></td></tr>`).join("")}</tbody></table></div>`
        : `<p class="muted">Nessun ordine${filt.s === "da_fare" ? " da gestire adesso" : ""}.</p>`}`;
  }

  async function orderModal(id) {
    const o = ok(await sb.from("apparel_orders").select("*").eq("id", id).maybeSingle());
    const [items, ev, mm] = await Promise.all([sb.from("apparel_order_items").select("*").eq("order_id", id).order("sort").then(ok),
      sb.from("apparel_events").select("*").eq("order_id", id).order("at", { ascending: false }).then(ok), sb.from("apparel_models").select("id,colors").then(ok)]);
    const signed = {};
    await Promise.all(items.filter(i => i.upload_path).map(async i => { const r = await sb.storage.from("felpe-clienti").createSignedUrl(i.upload_path, 3600); signed[i.id] = r.data && r.data.signedUrl; }));
    const dd = items.some(i => i.design_id) ? ok(await sb.from("designs").select("id,image_path").in("id", items.filter(i => i.design_id).map(i => i.design_id))) : [];
    const hex = i => ((mm.find(m => m.id === i.model_id) || {}).colors || []).find(c => c.name === i.color)?.hex;
    const live = o.status !== "annullato", paid = o.payment_status === "pagato", pfc = o.printful_costs, track = link("f/" + o.token);
    const marg = pfc && pfc.total ? o.net_cents - Math.round(Number(pfc.total) * 100) : null;
    const payMsg = `Ciao ${o.buyer_name.split(" ")[0]}, ecco il link per pagare il tuo ordine ${o.code} di ${ce(o.total_cents)} (IVA inclusa): ${o.pay_link || "[LINK]"} . Appena risulta pagato lo mandiamo in stampa. Puoi seguire l'ordine qui: ${track} — MicioShop`;
    modal(`${mh(`Ordine ${esc(o.code)}`, `${fmtDT(o.created_at)} · ${STATUS[o.status]} · ${PAY[o.payment_status]}`)}
      <div class="mb">
        ${o.status === "problema" ? `<div class="note bad" style="margin-bottom:10px">Printful segnala un problema (${esc(o.printful_status || "")}). Controlla l'ordine sul pannello Printful.</div>` : ""}
        <h3>Felpe</h3>
        ${items.map(i => `<div class="fe-mline" style="display:grid;grid-template-columns:110px 1fr;gap:12px;align-items:start;margin-bottom:12px">
          ${Felpe.hoodie(hex(i) || "#1b1b1b", i.design_id ? pub((dd.find(x => x.id === i.design_id) || {}).image_path || "") : signed[i.id] || "", { area: !!i.upload_path })}
          <div><b>${esc(i.title)}</b><div class="small">${esc(i.color)} · taglia ${esc(i.size)} · ${i.qty} pz · ${ce(i.gross_cents)} <span class="muted">(variante Printful ${esc(i.variant_id)})</span></div>
          ${i.upload_path ? `<div style="margin-top:8px">${signed[i.id] ? `<a href="${esc(signed[i.id])}" target="_blank" rel="noopener"><img class="fe-upimg" src="${esc(signed[i.id])}" alt="Immagine del cliente" data-dim="${i.id}"></a><div class="tiny muted" id="dim_${i.id}"></div>` : `<div class="note bad">Immagine non trovata</div>`}
            <div style="margin-top:6px">${i.upload_ok === true ? pill("Approvata", "consegnato") : i.upload_ok === false ? `${pill("Rifiutata", "annullato")} <span class="small">${esc(i.upload_note || "")}</span>` : pill("Da controllare", "nuovo")}
            ${live && !["in_produzione", "spedito", "consegnato", "bozza_printful"].includes(o.status) ? `<button class="btn btn-ok btn-xs" data-act="feup" data-id="${i.id}" data-o="${o.id}" data-v="1">✓ Va bene</button> <button class="btn btn-ghost btn-xs" data-act="feup" data-id="${i.id}" data-o="${o.id}" data-v="0">Non stampabile…</button>` : ""}</div></div>` : ""}
          </div></div>`).join("")}
        <div class="fe-tot"><div><span>Felpe</span><span>${ce(o.subtotal_cents)}</span></div><div><span>Spedizione</span><span>${ce(o.shipping_cents)}</span></div>
          <div class="big"><span>Totale</span><span>${ce(o.total_cents)}</span></div><div class="small muted"><span>IVA ${esc(o.vat_rate)}%</span><span>${ce(o.vat_cents)}</span></div><div class="small muted"><span>Imponibile</span><span>${ce(o.net_cents)}</span></div>
          ${pfc && pfc.total ? `<div class="small"><span>Costo Printful (${esc(pfc.currency || "EUR")}, IVA Printful compresa)</span><span>${esc(pfc.total)}</span></div><div class="small"><b>Margine indicativo</b><b>${ce(marg)}</b></div>` : ""}
          ${o.refunded_cents ? `<div class="small bad"><span>Rimborsato</span><span>${ce(o.refunded_cents)}</span></div>` : ""}</div>

        <h3 style="margin-top:16px">Spedizione e contatti</h3>
        <p>${esc(o.ship_name)}<br>${esc(o.address1)}${o.address2 ? `, ${esc(o.address2)}` : ""}<br>${esc(o.zip)} ${esc(o.city)} (${esc(o.province)}) · ${esc(o.country)}</p>
        <p><a href="mailto:${esc(o.buyer_email)}">${esc(o.buyer_email)}</a> · <a href="tel:${esc(digits(o.buyer_phone))}">${esc(o.buyer_phone || "")}</a>${o.notes ? `<br><span class="small">Note: ${esc(o.notes)}</span>` : ""}</p>
        <p class="small"><a href="${esc(track)}" target="_blank" rel="noopener">Pagina dell'ordine del cliente</a> · <button class="lnk" data-act="fecopy" data-v="${esc(track)}">copia link</button></p>

        <h3 style="margin-top:16px">1 · Pagamento</h3>
        ${o.payment_status === "in_attesa" && live ? `
          ${o.status === "da_approvare" ? `<p class="small muted">Prima controlla le immagini, poi manda il link.</p>` : ""}
          <div class="row" style="gap:8px;align-items:flex-end"><label class="f" style="flex:1"><span>Link di pagamento (Stripe, PayPal, banca…)</span><input class="in" id="fe_link" placeholder="https://…" value="${esc(o.pay_link || "")}"></label><button class="btn btn-ghost btn-sm" style="flex:0" data-act="felink" data-id="${o.id}">Salva link</button></div>
          ${o.pay_link ? `<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start;margin-top:8px">
            <a class="btn btn-pri btn-xs" style="flex:0" href="mailto:${esc(o.buyer_email)}?subject=${encodeURIComponent("Pagamento ordine " + o.code)}&body=${encodeURIComponent(payMsg)}">Invia per email</a>
            ${o.buyer_phone ? `<a class="btn btn-ghost btn-xs" style="flex:0" target="_blank" rel="noopener" href="https://wa.me/${waNum(o.buyer_phone)}?text=${encodeURIComponent(payMsg)}">WhatsApp</a>` : ""}
            <button class="btn btn-ok btn-xs" style="flex:0" data-act="fepaid" data-id="${o.id}">✓ Segna pagato</button></div>` : ""}`
          : `<p>${pill(PAY[o.payment_status], PAY_CLS[o.payment_status])} ${o.paid_at ? `<span class="small">il ${fmtDT(o.paid_at)} · rif. ${esc(o.paid_ref || "")}</span>` : ""}</p>`}

        <h3 style="margin-top:16px">2 · Stampa e spedizione (Printful)</h3>
        ${!live ? `<p class="muted small">Ordine annullato.</p>` : `
          <p class="small">${o.printful_order_id ? `Ordine Printful n. <b>${esc(o.printful_order_id)}</b> · stato «${esc(o.printful_status || "")}» · <a href="https://www.printful.com/dashboard/default/orders" target="_blank" rel="noopener">apri Printful</a>` : "Non ancora inviato a Printful."}</p>
          <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">
            ${!o.printful_order_id ? `<button class="btn btn-ghost btn-sm" style="flex:0" data-act="fepf" data-a="stima" data-id="${o.id}">Calcola costo Printful</button>` : ""}
            ${o.status === "pronto_stampa" ? `<button class="btn btn-pri btn-sm" style="flex:0" data-act="fepf" data-a="invia" data-id="${o.id}">Crea bozza su Printful</button>` : ""}
            ${o.status === "bozza_printful" ? `<button class="btn fe-btn btn-sm" style="flex:0" data-act="fepfok" data-id="${o.id}">Conferma e manda in stampa</button>` : ""}
            ${o.printful_order_id ? `<button class="btn btn-ghost btn-sm" style="flex:0" data-act="fepf" data-a="aggiorna" data-id="${o.id}">Aggiorna stato</button>` : ""}
            ${o.status === "spedito" ? `<button class="btn btn-ok btn-sm" style="flex:0" data-act="fedone" data-id="${o.id}">Segna consegnato</button>` : ""}
          </div>
          ${!paid ? `<p class="tiny muted">Si manda in stampa solo dopo il pagamento.</p>` : o.status === "pronto_stampa" ? `<p class="tiny muted">La bozza non costa nulla: Printful addebita la tua carta solo quando confermi.</p>` : ""}
          ${o.tracking_url ? `<p class="small">Spedito${o.carrier ? ` con ${esc(o.carrier)}` : ""}: <a href="${esc(o.tracking_url)}" target="_blank" rel="noopener">${esc(o.tracking_number || "segui")}</a></p>` : ""}`}

        <h3 style="margin-top:16px">Note interne</h3>
        <textarea class="in" id="fe_note" rows="2">${esc(o.staff_notes || "")}</textarea>
        <div class="row" style="gap:6px;justify-content:flex-start;margin-top:8px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" style="flex:0" data-act="fenote" data-id="${o.id}">Salva note</button>
          ${live && !["in_produzione", "spedito", "consegnato"].includes(o.status) ? `<button class="btn btn-ghost btn-sm bad" style="flex:0" data-act="fecancel" data-id="${o.id}">Annulla ordine…</button>` : ""}
          ${["pagato", "parzialmente_rimborsato"].includes(o.payment_status) ? `<button class="btn btn-ghost btn-sm" style="flex:0" data-act="ferefund" data-id="${o.id}" data-max="${o.total_cents - o.refunded_cents}">Rimborso…</button>` : ""}</div>

        <details style="margin-top:14px"><summary class="small">Registro (${ev.length})</summary><ul class="small">${ev.map(e => `<li>${fmtDT(e.at)} · ${esc(e.kind)}${e.detail ? ` <span class="muted">${esc(JSON.stringify(e.detail)).slice(0, 160)}</span>` : ""}</li>`).join("")}</ul></details>
      </div>`, { wide: true });
    $$("img[data-dim]").forEach(im => { const f = () => { const t = $("#dim_" + im.dataset.dim); if (t) { const w = im.naturalWidth, h = im.naturalHeight, mp = (S.settings.felpe || {}).minPx || { w: 1800, h: 2400 };
      const r = Math.min(w / mp.w, h / mp.h); t.innerHTML = `${w}×${h} pixel · ${r >= 1 ? "ottima" : r >= .5 ? "<b>accettabile</b>" : "<b class=\"bad\">bassa: rischio stampa sgranata</b>"}`; } };
      if (im.complete) f(); else im.addEventListener("load", f); });
  }

  /* =========== GRAFICHE =========== */
  async function vGrafiche() {
    const [dd, mm] = await Promise.all([sb.from("designs").select("*").order("sort").order("created_at", { ascending: false }).then(ok), sb.from("apparel_models").select("*").order("sort").then(ok)]);
    cache.designs = dd; cache.models = mm;
    const m0 = mm.find(m => m.active) || mm[0];
    return `<div class="sbar" style="justify-content:space-between"><p class="muted small" style="margin:0;max-width:44em">Carica le grafiche in PNG (meglio con sfondo trasparente), almeno 3600×4800 pixel per una stampa nitida a tutta area. Il file che carichi è quello che va in stampa.</p>
        <label class="btn btn-pri btn-sm" style="flex:0">+ Nuova grafica<input type="file" id="fe_newd" accept="image/png,image/jpeg" hidden></label></div>
      ${!mm.length ? `<div class="note warn" style="margin:10px 0">Prima crea almeno un modello di felpa in <a href="#/staff/fmodelli">Modelli felpa</a>.</div>` : ""}
      <div class="fe-grid" style="margin-top:12px">${dd.map(d => { const col = m0 && ((d.colors.length && (m0.colors || []).find(c => d.colors.includes(c.name))) || (m0.colors || [])[0]);
        return `<div class="card pad" style="${d.active ? "" : "opacity:.55"}">${Felpe.hoodie(col ? col.hex : "#1b1b1b", pub(d.image_path))}
          <b>${esc(d.title)}</b><div class="small muted">${d.extra_cents ? `+${ce(d.extra_cents)} · ` : ""}${d.active ? "in vendita" : "nascosta"}${d.tags.length ? ` · ${d.tags.map(esc).join(", ")}` : ""}</div>
          <div class="row" style="gap:6px;margin-top:8px;justify-content:flex-start"><button class="btn btn-ghost btn-xs" style="flex:0" data-act="fedes" data-id="${d.id}">Modifica</button>
          <button class="btn btn-ghost btn-xs" style="flex:0" data-act="fedtog" data-id="${d.id}">${d.active ? "Nascondi" : "Metti in vendita"}</button></div></div>`; }).join("") || `<p class="muted">Nessuna grafica ancora.</p>`}</div>`;
  }
  function designModal(d) {
    const cols = [...new Set((cache.models || []).flatMap(m => (m.colors || []).map(c => c.name)))];
    modal(`${mh(d.id ? "Modifica grafica" : "Nuova grafica")}
      <div class="mb">${d._preview ? `<img class="fe-upimg" src="${esc(d._preview)}" alt="" style="max-height:220px;margin-bottom:10px">` : ""}
        <label class="f"><span>Titolo</span><input class="in" id="fd_t" maxlength="80" value="${esc(d.title || "")}"></label>
        <label class="f"><span>Descrizione (facoltativa)</span><textarea class="in" id="fd_d" rows="2" maxlength="400">${esc(d.description || "")}</textarea></label>
        <div class="row"><label class="f"><span>Sovrapprezzo (€)</span><input class="in" id="fd_x" inputmode="decimal" value="${esc(centsIn(d.extra_cents || 0))}"><small>Si somma al prezzo del modello</small></label>
          <label class="f"><span>Ordine in vetrina</span><input class="in" id="fd_s" type="number" value="${esc(d.sort || 0)}"></label></div>
        <label class="f"><span>Etichette (separate da virgola)</span><input class="in" id="fd_g" value="${esc((d.tags || []).join(", "))}" placeholder="gatti, mare, ironiche"></label>
        ${cols.length ? `<div class="f"><span>Colori di felpa consigliati (nessuno = tutti)</span><div class="chips" style="flex-wrap:wrap">${cols.map(c => `<label class="check" style="margin-right:12px"><input type="checkbox" data-fdc="${esc(c)}" ${(d.colors || []).includes(c) ? "checked" : ""}> ${esc(c)}</label>`).join("")}</div></div>` : ""}
        <label class="check"><input type="checkbox" id="fd_a" ${d.active !== false ? "checked" : ""}> In vendita</label>
        <div class="sbar" style="margin-top:12px"><button class="btn btn-pri" data-act="fedsave" data-id="${esc(d.id || "")}">Salva</button></div></div>`);
  }

  /* =========== MODELLI =========== */
  async function vModelli() {
    const mm = ok(await sb.from("apparel_models").select("*").order("sort"));
    cache.models = mm;
    return `<div class="sbar" style="justify-content:space-between"><p class="muted small" style="margin:0;max-width:46em">Il modello è la felpa «vuota» di Printful: il numero 146 è la Unisex Heavy Blend Hoodie (Gildan 18500). Scegli i colori che vuoi vendere: varianti e taglie arrivano direttamente da Printful.</p>
        <button class="btn btn-pri btn-sm" style="flex:0" data-act="femod" data-id="">+ Nuovo modello</button></div>
      ${mm.map(m => `<div class="card pad" style="margin-top:10px;${m.active ? "" : "opacity:.6"}"><div class="sbar" style="justify-content:space-between;margin:0">
          <div><b>${esc(m.name)}</b> ${m.active ? pill("In vendita", "consegnato") : pill("Spento", "annullato")}<div class="small muted">Printful n. ${esc(m.printful_product_id || "—")} · prezzo ${ce(m.price_cents)} IVA inclusa · costo indicativo ${ce(m.cost_cents)} · taglie ${esc(m.sizes.join(" "))}</div>
            <div class="fe-colors" style="margin-top:6px">${(m.colors || []).map(c => `<span class="fe-sw" style="--sw:${esc(c.hex)};width:22px;height:22px;cursor:default" title="${esc(c.name)} · ${Object.keys(c.variants || {}).length} taglie"></span>`).join("") || `<span class="small bad">Nessun colore: carica da Printful</span>`}</div></div>
          <button class="btn btn-ghost btn-sm" style="flex:0" data-act="femod" data-id="${m.id}">Modifica</button></div></div>`).join("") || `<p class="muted" style="margin-top:12px">Nessun modello. Crea il primo: ti basta il numero del prodotto Printful.</p>`}`;
  }
  function modelModal(m) {
    cache.edit = JSON.parse(JSON.stringify(m)); cache.pfcat = null;
    modal(`${mh(m.id ? "Modifica modello" : "Nuovo modello di felpa")}
      <div class="mb">
        <label class="f"><span>Nome in vetrina</span><input class="in" id="fm_n" value="${esc(m.name || "Felpa con cappuccio")}"></label>
        <label class="f"><span>Descrizione (materiale, vestibilità, misure)</span><textarea class="in" id="fm_d" rows="3">${esc(m.description || "")}</textarea></label>
        <div class="row"><label class="f"><span>Prezzo di vendita (€, IVA inclusa)</span><input class="in" id="fm_p" inputmode="decimal" value="${esc(centsIn(m.price_cents || 4490))}"></label>
          <label class="f"><span>Costo Printful indicativo (€)</span><input class="in" id="fm_c" inputmode="decimal" value="${esc(centsIn(m.cost_cents || 0))}"><small>Solo per i tuoi conti</small></label></div>
        <div class="row" style="align-items:flex-end"><label class="f"><span>Numero prodotto Printful</span><input class="in" id="fm_pf" type="number" value="${esc(m.printful_product_id || 146)}"></label>
          <label class="f"><span>Posizione di stampa</span><input class="in" id="fm_pl" value="${esc(m.placement || "front")}"><small>front = davanti</small></label>
          <button class="btn btn-ghost btn-sm" style="flex:0;margin-bottom:14px" data-act="fepfcat">Carica colori e taglie da Printful</button></div>
        <div id="fm_cols">${colorsEditor(cache.edit)}</div>
        <div class="row"><label class="f"><span>Ordine in vetrina</span><input class="in" id="fm_s" type="number" value="${esc(m.sort || 0)}"></label></div>
        <label class="check"><input type="checkbox" id="fm_a" ${m.active ? "checked" : ""}> In vendita</label>
        <div class="sbar" style="margin-top:12px"><button class="btn btn-pri" data-act="femsave" data-id="${esc(m.id || "")}">Salva</button></div></div>`, { wide: true });
  }
  function colorsEditor(m) {
    const cat = cache.pfcat;
    if (cat) {
      const on = new Set((m.colors || []).map(c => c.name));
      return `<p class="small"><b>${esc(cat.product.title)}</b> (${esc(cat.product.brand || "")} ${esc(cat.product.model || "")}) · ${cat.colors.length} colori · posizioni: ${esc((cat.product.placements || []).join(", "))}. Spunta i colori da vendere (prezzo base Printful per taglia tra parentesi):</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px;max-height:300px;overflow:auto">${cat.colors.map((c, i) => `<label class="check" style="font-weight:500"><input type="checkbox" data-fmc="${i}" ${on.has(itName(c.name)) ? "checked" : ""}>
          <span class="fe-sw" style="--sw:${esc(c.hex)};width:20px;height:20px;cursor:default"></span> ${esc(itName(c.name))}${IT[c.name] ? ` <span class="tiny muted">${esc(c.name)}</span>` : ""} <span class="tiny muted">(${esc(Object.values(c.prices)[0] || "")})</span></label>`).join("")}</div>`;
    }
    return (m.colors || []).length ? `<p class="small">Colori in vendita: ${m.colors.map(c => `<span class="fe-sw" style="--sw:${esc(c.hex)};width:18px;height:18px;cursor:default;vertical-align:middle"></span> ${esc(c.name)}`).join(" · ")}</p><p class="tiny muted">Per cambiarli premi «Carica colori e taglie da Printful».</p>`
      : `<p class="small muted">Premi «Carica colori e taglie da Printful» per scegliere i colori (serve Printful collegato in Impostazioni).</p>`;
  }

  /* =========== MESSAGGI =========== */
  async function vMessaggi() {
    const rows = ok(await sb.from("notification_outbox").select("*").eq("related_type", "apparel_order").order("created_at", { ascending: false }).limit(200));
    const ids = [...new Set(rows.map(r => r.related_id))];
    const oo = ids.length ? ok(await sb.from("apparel_orders").select("id,token,buyer_email,buyer_phone,code").in("id", ids)) : [];
    const open = rows.filter(r => r.status === "bozza"), done = rows.filter(r => r.status !== "bozza").slice(0, 30);
    const card = r => { const o = oo.find(x => x.id === r.related_id) || {}, body = r.body.replace("{LINK}", link("f/" + o.token));
      return `<div class="card pad" style="margin-bottom:10px"><div class="sbar" style="justify-content:space-between;margin:0"><b>${esc(r.subject || "")}</b><span class="tiny muted">${esc(r.channel)} · ${fmtDT(r.created_at)}</span></div>
        <p class="small">${esc(body)}</p>
        ${r.status === "bozza" ? `<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">
          ${o.buyer_email ? `<a class="btn btn-pri btn-xs" style="flex:0" href="mailto:${esc(o.buyer_email)}?subject=${encodeURIComponent(r.subject || "")}&body=${encodeURIComponent(body)}">Apri email</a>` : ""}
          ${o.buyer_phone ? `<a class="btn btn-ghost btn-xs" style="flex:0" target="_blank" rel="noopener" href="https://wa.me/${waNum(o.buyer_phone)}?text=${encodeURIComponent(body)}">WhatsApp</a>` : ""}
          <button class="btn btn-ghost btn-xs" style="flex:0" data-act="femsg" data-id="${r.id}" data-v="inviato_manualmente">Segna inviato</button><button class="btn btn-ghost btn-xs" style="flex:0" data-act="femsg" data-id="${r.id}" data-v="annullato">Scarta</button></div>`
          : `<span class="tiny muted">${r.status === "inviato_manualmente" ? "Inviato " + fmtDT(r.sent_at) : "Scartato"}</span>`}</div>`; };
    return `<div class="note" style="margin-bottom:12px">Le email automatiche non sono ancora collegate: il sito prepara i messaggi (ordine ricevuto, link di pagamento, spedizione) e tu li invii con un tocco.</div>
      <h3>Da mandare (${open.length})</h3>${open.map(card).join("") || `<p class="muted small">Nessun messaggio in attesa.</p>`}
      ${done.length ? `<h3 style="margin-top:14px">Ultimi gestiti</h3>${done.map(card).join("")}` : ""}`;
  }

  /* =========== INCASSI =========== */
  async function vIncassi() {
    const m = cache.month || todayRome().slice(0, 7);
    const d = await rpc("felpe_dashboard", { p_month: m + "-01" }), x = d.mese;
    const from = m + "-01", to = addDays(new Date(+m.slice(0, 4), +m.slice(5, 7), 1).toLocaleDateString("sv-SE"), 0);
    const rows = ok(await sb.from("apparel_orders").select("code,paid_at,buyer_name,total_cents,net_cents,vat_cents,refunded_cents,printful_costs,paid_ref").gte("paid_at", from).lt("paid_at", to).order("paid_at"));
    cache.csv = rows;
    return `<div class="sbar"><input class="in" type="month" id="fe_month" value="${esc(m)}" style="max-width:200px"><button class="btn btn-ghost btn-sm" style="flex:0" data-act="fecsv">Scarica CSV</button></div>
      <div class="kpis"><div class="card kpi"><small>Ordini pagati</small><b>${x.ordini_pagati}</b></div><div class="card kpi"><small>Incassato (IVA inclusa, meno rimborsi)</small><b>${ce(x.incassato)}</b></div>
        <div class="card kpi"><small>Imponibile</small><b>${ce(x.imponibile)}</b></div><div class="card kpi"><small>Costi Printful</small><b>${ce(x.costo_printful)}</b></div>
        <div class="card kpi"><small>Margine indicativo (imponibile − Printful)</small><b>${ce(x.imponibile - x.costo_printful)}</b></div></div>
      ${rows.length ? `<div class="card"><table class="tbl"><thead><tr><th>Data</th><th>Ordine</th><th>Cliente</th><th class="num">Totale</th><th class="num">IVA</th><th class="num">Imponibile</th><th class="num">Printful</th></tr></thead><tbody>
        ${rows.map(o => `<tr><td>${fmtDT(o.paid_at)}</td><td>${esc(o.code)}</td><td>${esc(o.buyer_name)}</td><td class="num">${ce(o.total_cents)}${o.refunded_cents ? `<div class="tiny bad">−${ce(o.refunded_cents)}</div>` : ""}</td><td class="num">${ce(o.vat_cents)}</td><td class="num">${ce(o.net_cents)}</td><td class="num">${o.printful_costs && o.printful_costs.total ? esc(o.printful_costs.total) : "—"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nessun ordine pagato in questo mese.</p>`}`;
  }

  /* =========== IMPOSTAZIONI =========== */
  async function vImpostazioni() {
    const s = ok(await sb.from("settings").select("data").eq("id", 1).maybeSingle()).data, f = s.felpe || {};
    cache.set = s;
    const eurIn = (k, l, h) => `<label class="f"><span>${l}</span><input class="in" data-fse="${k}" inputmode="decimal" value="${esc(centsIn(f[k] || 0))}">${h ? `<small>${h}</small>` : ""}</label>`;
    return `<div class="card pad block"><h3>Printful</h3>
        <ol class="small" style="padding-left:18px;margin:6px 0 12px">
          <li>Su <a href="https://www.printful.com/dashboard/settings/billing" target="_blank" rel="noopener">Printful → Impostazioni → Fatturazione</a> aggiungi una carta: Printful la addebita solo quando confermi un ordine.</li>
          <li>Su <a href="https://developers.printful.com/tokens" target="_blank" rel="noopener">developers.printful.com/tokens</a> crea un token privato (accesso «Orders», «Products/Catalog», «Webhooks»; scegli il tuo negozio).</li>
          <li>In Supabase, progetto MicioShop → Edge Functions → Secrets, aggiungi <code>PRINTFUL_TOKEN</code> con il token.</li>
          <li>Torna qui e premi «Verifica collegamento», poi «Attiva avvisi di spedizione».</li></ol>
        <div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap"><button class="btn btn-pri btn-sm" style="flex:0" data-act="fepfstato">Verifica collegamento</button>
          <button class="btn btn-ghost btn-sm" style="flex:0" data-act="fepfhook">Attiva avvisi di spedizione</button></div><div id="fe_pfres" class="small" style="margin-top:8px"></div></div>
      <div class="card pad block"><h3>Vendita</h3>
        <label class="check" style="margin-bottom:10px"><input type="checkbox" id="fs_open" ${f.aperto !== false ? "checked" : ""}> <span>Ordini online aperti</span></label>
        <div class="row">${eurIn("spedizioneCent", "Spedizione (€)", "Quanto paga il cliente")}${eurIn("gratisDaCent", "Spedizione gratis da (€)", "0 = mai")}${eurIn("personalizzazioneCent", "Sovrapprezzo foto del cliente (€)")}</div>
        <div class="row"><label class="f"><span>IVA (%)</span><input class="in" id="fs_iva" type="number" step="0.1" value="${esc(f.ivaRate ?? 22)}"><small>Vale per i nuovi ordini</small></label>
          <label class="f"><span>Felpe massime per ordine</span><input class="in" id="fs_max" type="number" min="1" max="50" value="${esc(f.maxPezzi ?? 10)}"></label>
          <label class="f"><span>Tempi di consegna mostrati</span><input class="in" id="fs_tempi" value="${esc(f.tempi || "7–12 giorni lavorativi")}"></label></div>
        <div class="row"><label class="f"><span>Immagine cliente: larghezza minima consigliata (px)</span><input class="in" id="fs_w" type="number" value="${esc((f.minPx || {}).w || 1800)}"></label>
          <label class="f"><span>Altezza minima consigliata (px)</span><input class="in" id="fs_h" type="number" value="${esc((f.minPx || {}).h || 2400)}"></label></div>
        <div class="sbar"><button class="btn btn-pri" data-act="fesave">Salva</button></div></div>`;
  }

  /* =========== azioni =========== */
  async function pfAct(el, a) {
    el.disabled = true; const t = el.textContent; el.innerHTML = `<span class="spin"></span>`;
    try { const r = await pf(a, { order_id: el.dataset.id });
      toast(a === "stima" ? `Costo Printful: ${r.costs.total} ${r.costs.currency}` : a === "invia" ? "Bozza creata su Printful: controlla e conferma" : a === "conferma" ? "Confermato: la felpa va in stampa" : "Stato aggiornato");
      orderModal(el.dataset.id); reload(); } catch (e) { el.disabled = false; el.textContent = t; fail(e); }
  }
  const ACT = {
    fefilt: el => { filt.s = el.dataset.v; reload(); },
    feord: el => orderModal(el.dataset.id).catch(fail),
    fecopy: el => copy(el.dataset.v),
    feup: async el => {
      let note = null;
      if (el.dataset.v === "0") { note = await ask("Perché non è stampabile?", { label: "Lo diremo al cliente", placeholder: "Per esempio: immagine troppo piccola, si vedrebbe sgranata", required: 1 }); if (note === null) return; }
      try { await rpc("felpe_review_upload", { p_item: el.dataset.id, p_ok: el.dataset.v === "1", p_note: note }); toast(el.dataset.v === "1" ? "Immagine approvata" : "Immagine rifiutata: avvisa il cliente"); orderModal(el.dataset.o); reload(); } catch (e) { fail(e); }
    },
    felink: async el => { try { await rpc("felpe_set_paylink", { p_order: el.dataset.id, p_link: $("#fe_link").value.trim() }); toast("Link salvato: ora mandalo al cliente"); orderModal(el.dataset.id); reload(); } catch (e) { fail(e); } },
    fepaid: async el => {
      const ref = await ask("Pagamento ricevuto?", { label: "Riferimento del pagamento (ID transazione, causale…)", required: 1, textarea: false, okText: "Segna pagato" }); if (ref === null) return;
      try { await rpc("felpe_mark_paid", { p_order: el.dataset.id, p_reference: ref }); toast("Pagato"); orderModal(el.dataset.id); reload(); } catch (e) { fail(e); }
    },
    fepf: el => pfAct(el, el.dataset.a),
    fepfok: async el => {
      if (!confirm("Confermi l'ordine su Printful? Printful addebita ora la tua carta e manda la felpa in stampa. Dopo non si può più modificare.")) return;
      pfAct(el, "conferma");
    },
    fedone: async el => { try { await rpc("felpe_mark_delivered", { p_order: el.dataset.id }); toast("Consegnato"); orderModal(el.dataset.id); reload(); } catch (e) { fail(e); } },
    fenote: async el => { try { await rpc("felpe_note", { p_order: el.dataset.id, p_note: $("#fe_note").value }); toast("Note salvate"); } catch (e) { fail(e); } },
    fecancel: async el => {
      const why = await ask("Annullare l'ordine?", { label: "Motivazione (obbligatoria)", required: 1, okText: "Annulla ordine", danger: true }); if (why === null) return;
      try { await rpc("felpe_cancel", { p_order: el.dataset.id, p_reason: why }); toast("Ordine annullato"); closeModal(); reload(); } catch (e) { fail(e); }
    },
    ferefund: async el => {
      const v = await ask(`Rimborso (massimo ${ce(+el.dataset.max)})`, { label: "Importo in euro", required: 1, textarea: false, okText: "Avanti" }); if (v === null) return;
      const why = await ask("Motivo del rimborso", { label: "Obbligatorio", required: 1, okText: "Registra rimborso" }); if (why === null) return;
      try { await rpc("felpe_refund", { p_order: el.dataset.id, p_amount: toCents(v), p_reason: why }); toast("Rimborso registrato: ricordati di farlo dal gestore del pagamento"); orderModal(el.dataset.id); reload(); } catch (e) { fail(e); }
    },
    fedes: el => designModal(cache.designs.find(d => d.id === el.dataset.id)),
    fedtog: async el => { const d = cache.designs.find(x => x.id === el.dataset.id); try { ok(await sb.from("designs").update({ active: !d.active }).eq("id", d.id)); reload(); } catch (e) { fail(e); } },
    fedsave: async el => {
      const title = $("#fd_t").value.trim(), x = toCents($("#fd_x").value || 0);
      if (!title) return toast("Scrivi il titolo", 1); if (!(x >= 0)) return toast("Sovrapprezzo non valido", 1);
      const row = { title, description: $("#fd_d").value.trim() || null, extra_cents: x, sort: +$("#fd_s").value || 0, active: $("#fd_a").checked,
        tags: $("#fd_g").value.split(",").map(s => s.trim().toLowerCase()).filter(Boolean), colors: $$("[data-fdc]").filter(c => c.checked).map(c => c.dataset.fdc) };
      el.disabled = true;
      try {
        if (el.dataset.id) ok(await sb.from("designs").update(row).eq("id", el.dataset.id));
        else {
          const f = cache.newFile; if (!f) throw new Error("Scegli prima il file");
          const path = `grafiche/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${f.type === "image/png" ? "png" : "jpg"}`;
          const up = await sb.storage.from("felpe").upload(path, f, { contentType: f.type, upsert: false }); if (up.error) throw up.error;
          ok(await sb.from("designs").insert({ ...row, image_path: path })); cache.newFile = null;
        }
        closeModal(); toast("Grafica salvata"); reload();
      } catch (e) { el.disabled = false; fail(e); }
    },
    femod: el => modelModal(el.dataset.id ? cache.models.find(m => m.id === el.dataset.id) : { active: false, sizes: [], colors: [] }),
    fepfcat: async el => {
      el.disabled = true; el.innerHTML = `<span class="spin"></span> Carico…`;
      try { cache.pfcat = await pf("catalogo", { product_id: +$("#fm_pf").value }); $("#fm_cols").innerHTML = colorsEditor(cache.edit); if (!$("#fm_n").value.trim()) $("#fm_n").value = cache.pfcat.product.title; }
      catch (e) { fail(e); } finally { el.disabled = false; el.textContent = "Carica colori e taglie da Printful"; }
    },
    femsave: async el => {
      const m = cache.edit, price = toCents($("#fm_p").value), cost = toCents($("#fm_c").value || 0);
      if (!$("#fm_n").value.trim()) return toast("Scrivi il nome", 1); if (!(price > 0)) return toast("Prezzo non valido", 1);
      let colors = m.colors || [], sizes = m.sizes && m.sizes.length ? m.sizes : ["S", "M", "L", "XL", "2XL"];
      if (cache.pfcat) {
        const pick = $$("[data-fmc]").filter(c => c.checked).map(c => cache.pfcat.colors[+c.dataset.fmc]);
        colors = pick.map(c => ({ name: itName(c.name), hex: c.hex, variants: c.variants, printful_name: c.name }));
        sizes = cache.pfcat.sizes.filter(z => pick.some(c => c.variants[z]));
      }
      if ($("#fm_a").checked && !colors.length) return toast("Per metterlo in vendita scegli almeno un colore", 1);
      const row = { name: $("#fm_n").value.trim(), description: $("#fm_d").value.trim() || null, price_cents: price, cost_cents: cost >= 0 ? cost : 0, printful_product_id: +$("#fm_pf").value || null,
        placement: $("#fm_pl").value.trim() || "front", colors, sizes, sort: +$("#fm_s").value || 0, active: $("#fm_a").checked };
      el.disabled = true;
      try { if (el.dataset.id) ok(await sb.from("apparel_models").update(row).eq("id", el.dataset.id)); else ok(await sb.from("apparel_models").insert(row));
        closeModal(); toast("Modello salvato"); reload(); } catch (e) { el.disabled = false; fail(e); }
    },
    femsg: async el => { try { await rpc("outbox_set", { p_id: el.dataset.id, p_status: el.dataset.v }); reload(); } catch (e) { fail(e); } },
    fecsv: () => {
      const rows = cache.csv || [], q = v => `"${String(v ?? "").replace(/"/g, '""')}"`, n = c => (Number(c || 0) / 100).toFixed(2).replace(".", ",");
      const csv = ["Data;Ordine;Cliente;Totale;IVA;Imponibile;Rimborsato;Costo Printful;Riferimento pagamento", ...rows.map(o => [fmtDT(o.paid_at), o.code, o.buyer_name, n(o.total_cents), n(o.vat_cents), n(o.net_cents), n(o.refunded_cents), o.printful_costs?.total || "", o.paid_ref].map(q).join(";"))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `felpe-incassi-${cache.month || todayRome().slice(0, 7)}.csv`; a.click();
    },
    fepfstato: async el => { const out = $("#fe_pfres"); out.innerHTML = `<span class="spin"></span>`;
      try { const r = await pf("stato"); out.innerHTML = `<span class="ok">✓ Collegato a Printful: ${r.stores.map(s => esc(s.name)).join(", ")}</span>`; } catch (e) { out.innerHTML = `<span class="bad">${esc(errMsg(e))}</span>`; } },
    fepfhook: async el => { const out = $("#fe_pfres"); out.innerHTML = `<span class="spin"></span>`;
      try { await pf("webhook_setup"); out.innerHTML = `<span class="ok">✓ Avvisi attivi: quando Printful spedisce, l'ordine si aggiorna da solo con il tracciamento.</span>`; } catch (e) { out.innerHTML = `<span class="bad">${esc(errMsg(e))}</span>`; } },
    fesave: async el => {
      const s = cache.set, f = s.felpe || {};
      $$("[data-fse]").forEach(i => { f[i.dataset.fse] = Math.max(0, toCents(i.value || 0) || 0); });
      Object.assign(f, { aperto: $("#fs_open").checked, ivaRate: Number($("#fs_iva").value), maxPezzi: Math.max(1, +$("#fs_max").value || 10), tempi: $("#fs_tempi").value.trim() || "7–12 giorni lavorativi",
        minPx: { w: Math.max(300, +$("#fs_w").value || 1800), h: Math.max(300, +$("#fs_h").value || 2400) } });
      if (!(f.ivaRate >= 0 && f.ivaRate <= 30)) return toast("IVA non valida", 1);
      s.felpe = f; el.disabled = true;
      try { ok(await sb.from("settings").update({ data: s }).eq("id", 1)); S.settings = s; toast("Impostazioni salvate"); } catch (e) { fail(e); } finally { el.disabled = false; }
    }
  };
  document.addEventListener("change", async e => {
    if (e.target.id === "fe_newd") {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      if (!["image/png", "image/jpeg"].includes(f.type)) return toast("Usa PNG o JPG", 1);
      if (f.size > 25 * 1024 * 1024) return toast("Il file supera 25 MB", 1);
      cache.newFile = f; designModal({ title: f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), active: true, _preview: URL.createObjectURL(f) });
      e.target.value = "";
    }
    if (e.target.id === "fe_month") { cache.month = e.target.value; reload(); }
  });
  document.addEventListener("input", e => { if (e.target.id === "feq") { filt.q = e.target.value; clearTimeout(e.target._t); e.target._t = setTimeout(async () => { const pos = e.target.selectionStart; await reload(); const n = $("#feq"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 300); } });

  const VIEWS = { fordini: vOrdini, fgrafiche: vGrafiche, fmodelli: vModelli, fmessaggi: vMessaggi, fincassi: vIncassi, fimpostazioni: vImpostazioni };
  return { VIEWS, ACT };
};
