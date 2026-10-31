"use strict";
/* MicioShop · Area staff, linea REGALI (richieste, proposte versionate, ordini, consegne, partner, catalogo, messaggi, incassi, regole).
   Ogni azione passa da funzioni del database che controllano ruolo, stati e importi: qui c'è solo l'interfaccia. */
window.StaffRegali = function (ctx) {
  const { st, isMgr, reload } = ctx;
  const G = window.RG, ce = G.ce;
  const toCents = v => { const n = Number(String(v ?? "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const centsIn = c => c == null ? "" : (Number(c) / 100).toFixed(2).replace(".", ",");
  const waNum = p => { let d = digits(p); if (d.startsWith("00")) d = d.slice(2); if (d.length <= 10) d = "39" + d; return d; };
  const pill = (t, cls = "") => `<span class="pill ${cls}">${esc(t)}</span>`;
  const FUL_CLS = { da_confermare: "nuovo", confermato: "confermato", in_preparazione: "confermato", pronto_ritiro: "confermato", in_consegna: "in_consegna", consegnato: "consegnato", consegna_fallita: "annullato", annullato: "annullato" };
  const PAY_CLS = { pagato: "consegnato", in_attesa: "nuovo", non_pagato: "nuovo", fallito: "annullato", parzialmente_rimborsato: "in_pausa", rimborsato: "annullato" };
  const filt = st.filt.rg = st.filt.rg || { req: "aperte", ord: "attivi", day: todayRome(), q: "" };
  const cache = st.cache.rg = st.cache.rg || {};
  const partners = async () => (cache.partners = ok(await sb.from("partners").select("*").order("name")));
  const link = path => location.origin + location.pathname.replace(/index\.html$/, "") + "#/" + path;
  const bandLabel = id => ((S.settings.regali || {}).fasce || []).find(b => b.id === id)?.label || id;
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast("Copiato"); } catch { prompt("Copia il testo:", t); } };
  const fail = e => toast(errMsg(e), 1);
  const PLACE = { casa: "Appartamento", condominio: "Condominio con portineria", casa_indipendente: "Casa indipendente o villa", attivita: "Attività o negozio", ufficio: "Ufficio", altro: "Altro" };

  /* =========== OGGI =========== */
  async function vOggi() {
    const d = await rpc("gift_dashboard"), m = d.mese, cfg = S.settings.regali || {};
    const k = (n, l, tab, warn) => `<a class="card kpi rg-kpi ${n && warn ? "warn" : ""}" href="#/staff/${tab}"><small>${l}</small><b>${n}</b></a>`;
    return `${cfg.configurazioneDaConfermare ? `<div class="note warn" style="margin-bottom:14px"><b>Regole da confermare.</b> Costi di consegna, fasce, capacità e margini sono valori iniziali: controllali in <a href="#/staff/regole">Regole regali</a>.</div>` : ""}
      <h3>Da fare</h3>
      <div class="kpis">
        ${k(d.richieste_nuove, "Richieste da verificare", "richieste", 1)}${k(d.bozze_da_inviare, "Proposte in bozza da inviare", "richieste", 1)}
        ${k(d.preventivi_in_scadenza, "Proposte in scadenza (12 ore)", "richieste", 1)}${k(d.in_attesa_pagamento, "In attesa di pagamento", "regali")}
        ${k(d.da_preparare, "Pagati da preparare", "regali", 1)}${k(d.consegne_oggi, "Consegne di oggi", "consegne")}
        ${k(d.ritardi, "In ritardo", "regali", 1)}${k(d.eccezioni, "Eccezioni da risolvere", "regali", 1)}
        ${k(d.rimborsi_da_fare, "Annullati da rimborsare", "regali", 1)}${k(d.partner_da_confermare, "Partner da confermare", "regali", 1)}
        ${k(d.bozze_messaggi, "Messaggi da mandare", "messaggi", 1)}
      </div>
      <h3>Questo mese <span class="small muted">(solo ordini pagati)</span></h3>
      <div class="kpis">
        <div class="card kpi"><small>Incassi lordi (pagamenti − rimborsi)</small><b>${ce(m.incassi_lordi)}</b></div>
        <div class="card kpi"><small>Ricavi netti (senza IVA)</small><b>${ce(m.ricavi_netti)}</b></div>
        <div class="card kpi"><small>Costi (partner e stimati)</small><b>${ce(m.costi)}</b></div>
        <div class="card kpi"><small>Margine</small><b>${ce(m.margine)}</b></div>
        <div class="card kpi"><small>Ordini pagati</small><b>${m.ordini_pagati}</b></div>
      </div>
      <p class="small muted">Le proposte non pagate non entrano mai negli incassi. Per partire: <a href="#/staff/partner">aggiungi il primo partner</a>, poi <a href="#/staff/catalogo">la prima offerta</a>.</p>`;
  }

  /* =========== RICHIESTE E PROPOSTE =========== */
  async function vRichieste() {
    const sel = "id,code,status,zone,day,band,occasion,budget_cents,budget_indicato,buyer_name,recipient_name,created_at,chosen_offer_id,quotes(code,status,current_version,quote_versions(version,status,gross_cents,margin_pct,valid_until))";
    let q = sb.from("gift_requests").select(sel).order("created_at", { ascending: false }).limit(300);
    if (filt.req === "aperte") q = q.in("status", ["nuova", "in_lavorazione", "preventivo_inviato"]);
    const rows = ok(await q), t = filt.q.trim().toLowerCase();
    const list = rows.filter(r => !t || [r.code, r.buyer_name, r.recipient_name, r.zone].join(" ").toLowerCase().includes(t));
    const lastV = r => { const vs = (r.quotes?.[0]?.quote_versions || []).slice().sort((a, b) => b.version - a.version); return vs[0]; };
    return `<div class="sbar"><div class="chips">${[["aperte", "Aperte"], ["tutte", "Tutte"]].map(([k, l]) => `<button class="chip ${filt.req === k ? "on" : ""}" data-act="rgfreq" data-v="${k}">${l}</button>`).join("")}</div>
      <label class="search" style="max-width:260px"><span class="sr">Cerca</span>${ICO.search}<input class="in" id="rgq" type="search" placeholder="Codice, nome…" value="${esc(filt.q)}"></label></div>
      ${list.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Richiesta</th><th>Consegna</th><th>Per / da</th><th>Budget</th><th>Proposta</th><th>Stato</th><th></th></tr></thead><tbody>
      ${list.map(r => { const v = lastV(r); return `<tr><td><b>${esc(r.code)}</b><div class="tiny muted">${fmtDT(r.created_at)}</div></td>
        <td>${fmtDate(r.day, { weekday: "short", day: "numeric", month: "short" })}<div class="tiny muted">${esc(r.zone)} · ${esc(bandLabel(r.band))}</div></td>
        <td>${esc(r.recipient_name)}<div class="tiny muted">da ${esc(r.buyer_name)} · ${esc(G.OCC[r.occasion] || r.occasion)}</div></td>
        <td class="num">${r.budget_indicato === false ? '<span class="small muted">libero</span>' : ce(r.budget_cents)}</td>
        <td>${v ? `${pill(G.QV[v.status], v.status === "accettato" ? "consegnato" : v.status === "bozza" ? "nuovo" : "")}<div class="tiny muted">v${v.version} · ${ce(v.gross_cents)} · margine ${Number(v.margin_pct).toFixed(0)}%</div>` : `<span class="small muted">${r.chosen_offer_id ? "Offerta scelta" : "Su misura"}</span>`}</td>
        <td>${pill(G.REQ[r.status] || r.status)}</td><td><button class="btn btn-ghost btn-xs" data-act="rgreq" data-id="${r.id}">Apri</button></td></tr>`; }).join("")}</tbody></table></div>`
      : `<div class="empty"><div class="big">🎁</div><p>Nessuna richiesta ${filt.req === "aperte" ? "aperta" : ""}. Le richieste arrivano dal configuratore del sito.</p></div>`}`;
  }

  async function reqModal(id) {
    const [r, vs, offers, opts] = await Promise.all([
      sb.from("gift_requests").select("*, quotes(id,code,status)").eq("id", id).single().then(ok),
      sb.from("quote_versions").select("*, quote_items(*), quotes!inner(request_id)").eq("quotes.request_id", id).order("version", { ascending: false }).then(ok),
      sb.from("offers").select("id,code,title,price_cents,cost_cents,vat_rate,availability,published,partner_id,category,includes_wrap").order("title").then(ok),
      sb.from("offer_options").select("*").eq("active", true).order("sort").then(ok)
    ]);
    cache.offers = offers; cache.opts = opts; cache.req = r;
    const chosen = offers.find(o => o.id === r.chosen_offer_id), pr = r.prefs || {};
    const list = a => (a || []).length ? a.join(", ") : "—";
    const m = modal(`${mh(`Richiesta ${esc(r.code)}`, `${esc(G.REQ[r.status])} · ricevuta ${fmtDT(r.created_at)}`)}
      <div class="rg-two">
        <div><h3>Il brief</h3><table class="rg-tbl small">
          <tr><td>Consegna</td><td><b>${fmtDate(r.day)}</b> · ${esc(bandLabel(r.band))} · ${esc(r.zone)}${r.address_area ? " · " + esc(r.address_area) : ""}</td></tr>
          ${r.place_type || r.access_notes ? `<tr><td>Luogo</td><td>${esc(PLACE[r.place_type] || r.place_type || "")}${r.access_notes ? `<br><span class="small">${esc(r.access_notes)}</span>` : ""}</td></tr>` : ""}
          <tr><td>Idea di prezzo</td><td>${r.budget_indicato === false ? "Nessuna: decidiamo noi" : `<b>circa ${ce(r.budget_cents)}</b> tutto compreso`}</td></tr>
          <tr><td>Occasione</td><td>${esc(G.OCC[r.occasion] || r.occasion)}${r.occasion_note ? ` · «${esc(r.occasion_note)}»` : ""}</td></tr>
          <tr><td>Relazione</td><td>${esc(G.REL[r.relation] || "—")}${r.age_band ? " · " + esc(G.AGE[r.age_band] || r.age_band) : ""}</td></tr>
          <tr><td>Gusti</td><td>${esc(list((pr.categories || []).map(c => G.CAT[c] || c)))}${pr.personalizzato ? " · personalizzato" : ""}<br>Colori: ${esc(list(pr.colors))} · Stile: ${esc(list(pr.styles))}</td></tr>
          <tr><td>Da evitare</td><td>${esc(list([...(pr.avoid || []).map(a => G.AVOID[a] || a), ...(pr.avoid_categories || []).map(c => G.CAT[c] || c)]))}</td></tr>
          ${pr.note ? `<tr><td>Note</td><td>${esc(pr.note)}</td></tr>` : ""}
          ${r.story ? `<tr><td>Chi è</td><td>${esc(r.story)}</td></tr>` : ""}
          ${r.chosen_idea ? `<tr><td>Idea scelta</td><td><b>${esc(r.chosen_idea.title)}</b><br><span class="small">${esc(r.chosen_idea.description || "")}</span></td></tr>` : ""}
          ${(r.ai_ideas || []).length ? `<tr><td>Idee viste</td><td class="small">${r.ai_ideas.map(x => `${r.chosen_idea && r.chosen_idea.title === x.title ? "✓ " : ""}${esc(x.title)}`).join(" · ")}</td></tr>` : ""}
          <tr><td>Offerta scelta</td><td>${chosen ? esc(chosen.title) : r.chosen_idea ? "Nessuna: da realizzare l'idea scelta" : "Nessuna: proposta su misura"}</td></tr>
          <tr><td>Biglietto</td><td>${r.card_text ? `«${esc(r.card_text)}»${r.card_signature ? " — " + esc(r.card_signature) : ""} ${r.card_approved ? pill("approvato", "consegnato") : pill("da approvare", "nuovo")}` : "—"}</td></tr>
        </table></div>
        <div><h3>Contatti</h3><table class="rg-tbl small">
          <tr><td>Acquirente</td><td><b>${esc(r.buyer_name)}</b><br><a href="tel:${esc(digits(r.buyer_phone))}">${esc(r.buyer_phone)}</a>${r.buyer_email ? `<br><a href="mailto:${esc(r.buyer_email)}">${esc(r.buyer_email)}</a>` : ""}</td></tr>
          <tr><td>Destinatario</td><td><b>${esc(r.recipient_name)}</b>${r.recipient_phone ? ` · ${esc(r.recipient_phone)}` : ""}<br>${esc(r.recipient_address)}${r.recipient_notes ? `<br>${esc(r.recipient_notes)}` : ""}</td></tr>
          ${r.authorized_contact ? `<tr><td>Referente</td><td>${esc(r.authorized_contact)}</td></tr>` : ""}${r.delivery_instructions ? `<tr><td>Indicazioni</td><td>${esc(r.delivery_instructions)}</td></tr>` : ""}
          <tr><td>Sorpresa</td><td>${r.surprise ? "Sì: contattare il destinatario solo per la consegna, senza svelare" : "No"}</td></tr>
          ${r.billing ? `<tr><td>Fattura</td><td>${esc([r.billing.name, r.billing.tax_id, r.billing.address, r.billing.sdi].filter(Boolean).join(" · "))}</td></tr>` : ""}
          <tr><td>Marketing</td><td>${r.consent_marketing ? "Acconsente (solo l'acquirente)" : "No"}</td></tr>
        </table>
        <label class="f" style="margin-top:8px"><span>Note interne</span><textarea class="in" id="rq_notes">${esc(r.staff_notes || "")}</textarea></label>
        <div class="row" style="gap:8px"><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgreqsave" data-id="${r.id}">Salva note</button>
          ${["nuova", "in_lavorazione", "preventivo_inviato"].includes(r.status) ? `<button class="btn btn-bad btn-sm" style="flex:0" data-act="rgreqclose" data-id="${r.id}">Chiudi richiesta</button>` : ""}</div></div>
      </div>
      ${G.aiOn() && (S.settings.regali.ai || {}).staff !== false ? `<div class="rg-aibox"><h3>✦ Assistente</h3>
        <p class="small muted">Riassume la richiesta, cerca nel catalogo e scrive bozze di messaggi. Non cambia prezzi, non invia nulla e non vede telefoni, email o indirizzi.</p>
        <div class="row" style="gap:8px;justify-content:flex-start;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgaibrief" data-id="${r.id}">Analizza la richiesta</button>
          <input class="in" id="rg_aipurp" maxlength="300" placeholder="Messaggio per… (es. chiedere il colore preferito)" style="flex:1;min-width:200px">
          <button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgaimsg" data-id="${r.id}">Scrivi messaggio</button></div>
        <div id="rg_aiout"></div></div>` : ""}
      <h3 style="margin-top:16px">Proposte</h3>
      ${vs.length ? vs.map(v => versionBox(v, r)).join("") : `<p class="muted small">Ancora nessuna proposta.</p>`}
      ${["nuova", "in_lavorazione", "preventivo_inviato"].includes(r.status) ? `<div id="qb" class="card pad" style="margin-top:12px">${builder(r, vs[0])}</div>` : ""}`, { wide: true, noFocus: true });
    m.dataset.req = r.id; bindBuilder(m, r);
  }
  function versionBox(v, r) {
    const items = (v.quote_items || []).sort((a, b) => a.sort - b.sort);
    const lowM = v.margin_pct < (S.settings.regali?.margineMinPct ?? 25) || v.margin_cents < (S.settings.regali?.margineMinCent ?? 800);
    return `<div class="card pad rg-vbox ${v.status}">
      <div class="sbar" style="justify-content:space-between;margin:0 0 6px"><b>Versione ${v.version} ${pill(G.QV[v.status], v.status === "accettato" ? "consegnato" : v.status === "bozza" ? "nuovo" : v.status === "superato" || v.status === "scaduto" ? "annullato" : "")}</b>
        <span class="small muted">${fmtDate(v.day, { weekday: "short", day: "numeric", month: "short" })} · ${esc(bandLabel(v.band))}${v.valid_until ? " · valida fino al " + fmtDT(v.valid_until) : ""}</span></div>
      <table class="t small"><tbody>${items.map(i => `<tr><td>${esc(i.description)}${i.qty > 1 ? " × " + i.qty : ""}${i.price_override_reason ? `<div class="tiny muted">prezzo forzato: ${esc(i.price_override_reason)}</div>` : ""}</td><td class="tiny muted">IVA ${Number(i.vat_rate)}%</td><td class="num tiny muted">costo ${ce(i.cost_cents)}</td><td class="num">${ce(i.gross_cents)}</td></tr>`).join("")}</tbody></table>
      <div class="rg-vtot"><span>Totale <b>${ce(v.gross_cents)}</b> (netto ${ce(v.net_cents)} + IVA ${ce(v.vat_cents)})</span>
        <span class="${lowM ? "rg-bad" : ""}">Costi ${ce(v.cost_cents)} · margine <b>${ce(v.margin_cents)} (${Number(v.margin_pct).toFixed(1)}%)</b></span>
        ${v.over_budget && r.budget_indicato !== false ? `<span class="rg-bad">Supera l'idea di prezzo del cliente (${ce(r.budget_cents)})</span>` : ""}${v.pickups > 1 ? `<span>${v.pickups} punti di ritiro</span>` : ""}</div>
      ${v.change_reason ? `<p class="small"><b>Motivo del cambio:</b> ${esc(v.change_reason)}</p>` : ""}${v.override_reason ? `<p class="small"><b>Inviata con eccezione:</b> ${esc(v.override_reason)}</p>` : ""}
      <div class="row" style="gap:8px;flex-wrap:wrap;justify-content:flex-start">
        ${v.status === "bozza" ? `<button class="btn btn-warm btn-sm" style="flex:0" data-act="rgqsend" data-id="${v.id}">Invia al cliente</button>` : ""}
        ${["pronto", "accettato", "scaduto"].includes(v.status) ? `<button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgcopy" data-v="${esc(link("p/" + v.token))}">Copia link proposta</button>` : ""}
      </div></div>`;
  }
  function builder(r, last) {
    const o = cache.offers, opts = cache.opts;
    const rows = last && last.status !== "accettato" ? (last.quote_items || []).sort((a, b) => a.sort - b.sort).map(i => ({ kind: i.kind, offer_id: i.offer_id, option_id: i.option_id, qty: i.qty, unit: i.unit_cents, description: i.description, cost: i.cost_cents, vat: i.vat_rate }))
      : [...(r.chosen_offer_id ? [{ kind: "offerta", offer_id: r.chosen_offer_id, qty: 1 }] : []), { kind: "consegna", qty: 1 }];
    cache.rows = rows;
    return `<h3>${last ? "Nuova versione" : "Prepara la proposta"}</h3>
      <p class="small muted">I prezzi dei prodotti vengono dal listino; per cambiarli serve un motivo. Il totale, l'IVA per riga e il margine li calcola il database.</p>
      <div id="qrows"></div>
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start;margin:8px 0">${[["offerta", "+ Offerta"], ["opzione", "+ Opzione"], ["confezione", "+ Confezione"], ["servizio", "+ Servizio"], ["consegna", "+ Consegna"], ["urgenza", "+ Urgenza"], ["sconto", "+ Sconto"], ["altro", "+ Altro"]]
        .map(([k, l]) => `<button type="button" class="btn btn-ghost btn-xs" style="flex:0" data-qadd="${k}">${l}</button>`).join("")}</div>
      <div class="row"><label class="f"><span>Giorno</span><input class="in" type="date" id="qb_day" value="${esc(last?.day || r.day)}"></label>
        <label class="f"><span>Fascia</span><select class="in" id="qb_band">${((S.settings.regali || {}).fasce || []).map(b => `<option value="${esc(b.id)}" ${(last?.band || r.band) === b.id ? "selected" : ""}>${esc(b.label)}</option>`).join("")}</select></label>
        <label class="f"><span>Valida per (ore)</span><input class="in" type="number" id="qb_hours" min="1" max="336" value="${S.settings.regali?.validitaPreventivoOre || 48}"></label></div>
      ${last ? `<label class="f"><span>Motivo del cambio (lo vede il cliente)</span><input class="in" id="qb_reason" maxlength="300" placeholder="Per esempio: il mazzo rosa non è disponibile, proponiamo…"></label>` : ""}
      <label class="f"><span>Nota per il cliente (facoltativa)</span><input class="in" id="qb_note" maxlength="500"></label>
      <button class="btn btn-pri" data-act="rgqbuild" data-id="${r.id}">Calcola e salva la bozza</button>`;
  }
  function rowsHtml() {
    const o = cache.offers || [], opts = cache.opts || [];
    return cache.rows.map((x, i) => {
      const free = ["urgenza", "sconto", "altro"].includes(x.kind);
      return `<div class="rg-qrow" data-i="${i}">
        <span class="pill">${esc(x.kind)}</span>
        ${x.kind === "offerta" ? `<select class="in" data-qf="offer_id"><option value="">Scegli offerta…</option>${o.map(f => `<option value="${f.id}" ${x.offer_id === f.id ? "selected" : ""}>${esc(f.title)} · ${ce(f.price_cents)}${f.published ? "" : " (non pubblicata)"}</option>`).join("")}</select>` : ""}
        ${["opzione", "confezione"].includes(x.kind) ? `<select class="in" data-qf="option_id"><option value="">Scegli…</option>${opts.filter(p => x.kind === "confezione" ? p.kind === "confezione" : p.kind !== "confezione").map(p => `<option value="${p.id}" ${x.option_id === p.id ? "selected" : ""}>${esc(p.name)} · ${ce(p.price_cents)}</option>`).join("")}</select>` : ""}
        ${free ? `<input class="in" data-qf="description" placeholder="Descrizione" value="${esc(x.description || "")}" maxlength="120">` : ""}
        ${["servizio", "consegna"].includes(x.kind) ? `<span class="small muted" style="flex:1">${x.kind === "consegna" ? "Tariffa del comune" : "Tariffa del servizio"} (modificabile)</span>` : ""}
        <input class="in mini" data-qf="qty" type="number" min="1" max="50" value="${x.qty || 1}" title="Quantità" ${["sconto", "consegna", "servizio"].includes(x.kind) ? "hidden" : ""}>
        <input class="in mini" data-qf="unit" placeholder="${free ? "€" : "€ listino"}" value="${x.unit != null && (free || x.override) ? centsIn(Math.abs(x.unit)) : ""}" title="Prezzo unitario IVA inclusa">
        ${free && x.kind !== "sconto" ? `<input class="in mini" data-qf="cost" placeholder="costo €" value="${x.cost != null ? centsIn(x.cost) : ""}" title="Costo interno">` : ""}
        ${free ? `<select class="in mini" data-qf="vat" title="IVA">${[22, 10, 5, 4, 0].map(v => `<option ${Number(x.vat ?? 22) === v ? "selected" : ""} value="${v}">${v}%</option>`).join("")}</select>` : ""}
        <input class="in" data-qf="override_reason" placeholder="Motivo se cambi il prezzo" value="${esc(x.override_reason || "")}" ${free || ["servizio", "consegna"].includes(x.kind) ? "hidden" : ""}>
        <button type="button" class="btn btn-ghost btn-xs" data-qdel="${i}" aria-label="Togli">✕</button></div>`;
    }).join("");
  }
  function bindBuilder(m, r) {
    const box = $("#qrows", m); if (!box) return;
    const draw = () => { box.innerHTML = rowsHtml(); };
    draw();
    m.addEventListener("click", e => {
      const a = e.target.closest("[data-qadd]"); if (a) { cache.rows.push({ kind: a.dataset.qadd, qty: 1, vat: 22 }); draw(); }
      const d = e.target.closest("[data-qdel]"); if (d) { cache.rows.splice(+d.dataset.qdel, 1); draw(); }
      const q = e.target.closest("[data-qaioffer]"); if (q) { cache.rows.unshift({ kind: "offerta", offer_id: q.dataset.qaioffer, qty: 1 }); draw(); toast("Aggiunta alla bozza: controlla e salva"); }
    });
    m.addEventListener("input", e => {
      const f = e.target.dataset.qf; if (!f) return; const i = +e.target.closest(".rg-qrow").dataset.i, x = cache.rows[i];
      if (f === "unit") { x.unit = e.target.value === "" ? null : toCents(e.target.value); x.override = e.target.value !== ""; }
      else if (f === "cost") x.cost = e.target.value === "" ? null : toCents(e.target.value);
      else if (f === "qty") x.qty = +e.target.value;
      else x[f] = e.target.value;
    });
    m.addEventListener("change", e => { const f = e.target.dataset.qf; if (f && e.target.tagName === "SELECT") { const i = +e.target.closest(".rg-qrow").dataset.i; cache.rows[i][f] = f === "vat" ? +e.target.value : e.target.value; } });
  }
  async function buildQuote(el) {
    const m = el.closest(".modal"), reqId = el.dataset.id;
    const items = cache.rows.map(x => {
      const it = { kind: x.kind, qty: x.qty || 1 };
      if (x.kind === "offerta") it.offer_id = x.offer_id || null;
      if (["opzione", "confezione"].includes(x.kind)) it.option_id = x.option_id || null;
      if (x.unit != null && !Number.isNaN(x.unit) && (x.override || ["urgenza", "sconto", "altro"].includes(x.kind))) it.unit_cents = Math.abs(x.unit);
      if (["urgenza", "sconto", "altro"].includes(x.kind)) { it.description = x.description; it.vat_rate = x.vat ?? 22; if (x.cost != null) it.cost_cents = x.cost; }
      if (x.override_reason) it.override_reason = x.override_reason;
      return it;
    });
    if (items.some(i => i.kind === "offerta" && !i.offer_id)) return toast("Scegli l'offerta in ogni riga «offerta»", 1);
    el.disabled = true;
    try {
      await rpc("gift_quote_build", { p_request: reqId, p: { day: $("#qb_day", m).value, band: $("#qb_band", m).value, valid_hours: +$("#qb_hours", m).value || null,
        change_reason: $("#qb_reason", m)?.value || null, note_for_client: $("#qb_note", m).value || null, items } });
      toast("Bozza salvata: controlla totale e margine, poi inviala"); reqModal(reqId);
    } catch (e) { el.disabled = false; fail(e); }
  }
  async function sendQuote(el) {
    const reqId = el.closest(".modal").dataset.req;
    const go = async ov => {
      try {
        const r = await rpc("gift_quote_send", { p_version: el.dataset.id, p_override: ov });
        const req = ok(await sb.from("gift_requests").select("buyer_phone,buyer_email,code").eq("id", reqId).single());
        const body = r.body.replace("{LINK}", link("p/" + r.token));
        modal(`${mh("Proposta pronta da inviare")}
          <p>La proposta è attiva. <b>Il messaggio non parte da solo</b>: mandalo tu con uno dei pulsanti, poi segnalo come inviato in «Messaggi».</p>
          <textarea class="in" rows="6" id="msgbody">${esc(body)}</textarea>
          <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
            <a class="btn btn-pri" style="flex:0" target="_blank" rel="noopener" href="https://wa.me/${waNum(req.buyer_phone)}?text=${encodeURIComponent(body)}">WhatsApp</a>
            ${req.buyer_email ? `<a class="btn btn-ghost" style="flex:0" href="mailto:${esc(req.buyer_email)}?subject=${encodeURIComponent("La proposta per il tuo regalo · " + req.code)}&body=${encodeURIComponent(body)}">Email</a>` : ""}
            <button class="btn btn-ghost" style="flex:0" data-act="rgcopy" data-v="${esc(body)}">Copia</button></div>`);
      } catch (e) {
        const msg = errMsg(e);
        if (/scrivi il motivo/i.test(msg)) {
          const why = await ask("Inviare comunque?", { label: msg + " — Motivo (resta nel registro):", required: 5, okText: "Invia con motivo" });
          if (why) go(why);
        } else fail(e);
      }
    };
    go(null);
  }

  /* =========== ORDINI REGALO =========== */
  async function vRegali() {
    let q = sb.from("gift_orders").select("id,code,day,band,zone,total_cents,payment_status,fulfillment_status,exception,paid_cents,refunded_cents,driver_id,rname:snapshot->recipient->>name,bname:snapshot->buyer->>name,pay_link,pay_deadline").order("day").limit(500);
    const f = filt.ord;
    if (f === "attivi") q = q.not("fulfillment_status", "in", "(consegnato,annullato)");
    if (f === "pagare") q = q.eq("payment_status", "in_attesa").neq("fulfillment_status", "annullato");
    if (f === "preparare") q = q.eq("payment_status", "pagato").in("fulfillment_status", ["confermato", "in_preparazione", "pronto_ritiro"]);
    if (f === "eccezioni") q = q.not("exception", "is", null);
    if (f === "rimborsi") q = q.eq("fulfillment_status", "annullato").gt("paid_cents", 0);
    const rows = ok(await q).filter(o => f !== "rimborsi" || o.paid_cents > o.refunded_cents);
    return `<div class="sbar"><div class="chips">${[["attivi", "Attivi"], ["pagare", "Da pagare"], ["preparare", "Da preparare"], ["eccezioni", "Eccezioni"], ["rimborsi", "Da rimborsare"], ["tutti", "Tutti"]]
      .map(([k, l]) => `<button class="chip ${f === k ? "on" : ""}" data-act="rgford" data-v="${k}">${l}</button>`).join("")}</div></div>
      ${rows.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Ordine</th><th>Consegna</th><th>Per / da</th><th>Totale</th><th>Pagamento</th><th>Stato</th><th></th></tr></thead><tbody>
      ${rows.map(o => `<tr class="${o.exception ? "rg-exc" : ""}"><td><b>${esc(o.code)}</b>${o.exception ? `<div class="tiny rg-bad">${esc(G.EXC[o.exception] || o.exception)}</div>` : ""}</td>
        <td>${fmtDate(o.day, { weekday: "short", day: "numeric", month: "short" })}<div class="tiny muted">${esc(o.zone)} · ${esc(bandLabel(o.band))}</div></td>
        <td>${esc(o.rname || "")}<div class="tiny muted">da ${esc(o.bname || "")}</div></td><td class="num">${ce(o.total_cents)}</td>
        <td>${pill(G.PAY[o.payment_status], PAY_CLS[o.payment_status])}${o.payment_status === "in_attesa" ? `<div class="tiny muted">${o.pay_link ? "link inviato" : "manca il link"} · entro ${fmtDT(o.pay_deadline)}</div>` : ""}</td>
        <td>${pill(G.FUL[o.fulfillment_status], FUL_CLS[o.fulfillment_status])}</td><td><button class="btn btn-ghost btn-xs" data-act="rgord" data-id="${o.id}">Apri</button></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty"><div class="big">📦</div><p>Nessun ordine in questa vista.</p></div>`}`;
  }
  const NEXT = { da_confermare: [], confermato: ["in_preparazione"], in_preparazione: ["pronto_ritiro", "in_consegna"], pronto_ritiro: ["in_consegna"], consegna_fallita: ["in_consegna"] };
  async function ordModal(id) {
    const [o, ev, pay, po, att, drivers] = await Promise.all([
      sb.from("gift_orders").select("*").eq("id", id).single().then(ok),
      sb.from("fulfillment_events").select("*").eq("gift_order_id", id).order("at").then(ok),
      sb.from("payment_events").select("*").eq("gift_order_id", id).order("at").then(ok),
      sb.from("partner_orders").select("*, partners(name,phone)").eq("gift_order_id", id).then(ok),
      sb.from("delivery_attempts").select("*").eq("gift_order_id", id).order("at").then(ok),
      sb.from("profiles").select("id,name,role,active").eq("active", true).then(ok)
    ]);
    cache.ord = o;
    const sn = o.snapshot, rc = sn.recipient || {}, by = sn.buyer || {}, live = o.fulfillment_status !== "annullato";
    const partnerIds = [...new Set((sn.items || []).map(i => i.partner_id).filter(Boolean))];
    const pl = cache.partners || await partners();
    const outstanding = o.total_cents - o.paid_cents;
    modal(`${mh(`Ordine ${esc(o.code)}`, `${esc(G.FUL[o.fulfillment_status])} · ${esc(G.PAY[o.payment_status])} · proposta ${esc(sn.quote)} v${sn.version}`)}
      ${o.exception ? `<div class="note bad" style="margin-bottom:10px"><b>${esc(G.EXC[o.exception] || o.exception)}.</b> ${o.exception === "pagamento_dopo_scadenza" ? "Conferma solo se la fascia è libera (o concorda un'altra data), altrimenti rimborsa." : o.exception === "partner_rifiuta" ? "Proponi un'alternativa (nuova proposta da approvare) o rimborsa." : ""}
        <div class="row" style="gap:6px;margin-top:6px;justify-content:flex-start"><button class="btn btn-pri btn-xs" style="flex:0" data-act="rgexc" data-v="conferma">Conferma la fascia</button><button class="btn btn-ghost btn-xs" style="flex:0" data-act="rgexc" data-v="chiudi">Chiudi eccezione</button></div></div>` : ""}
      <div class="rg-two">
        <div><h3>Contenuto (fotografia della proposta accettata)</h3>
          <table class="t small"><tbody>${(sn.items || []).map(i => `<tr><td>${esc(i.description)}${i.qty > 1 ? " × " + i.qty : ""}</td><td class="tiny muted">IVA ${Number(i.vat_rate)}%</td><td class="num">${ce(i.gross_cents)}</td></tr>`).join("")}
          <tr><td><b>Totale</b></td><td class="tiny muted">IVA ${ce(o.vat_cents)}</td><td class="num"><b>${ce(o.total_cents)}</b></td></tr></tbody></table>
          <p class="small">Costo stimato ${ce(o.cost_est_cents)} · effettivo <input class="in mini" id="oc_cost" value="${centsIn(o.cost_actual_cents)}" placeholder="€"> <button class="btn btn-ghost btn-xs" data-act="rgcost">Salva</button></p>
          ${sn.card?.text ? `<div class="rg-ticket sm"><p>${esc(sn.card.text).replace(/\n/g, "<br>")}</p><div class="rg-ticket-sign">${esc(sn.card.signature || "")}</div></div>
            <label class="check small"><input type="checkbox" id="oc_card" ${o.card_printed ? "checked" : ""} data-act="rgcard"> Biglietto stampato</label>` : `<p class="small muted">Senza biglietto.</p>`}
          <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start;margin-top:8px"><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgprint" data-v="regalo">Scheda regalo (senza prezzi)</button><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgprint" data-v="operativa">Scheda operativa</button></div>
        </div>
        <div><h3>Consegna</h3><table class="rg-tbl small">
          <tr><td>Quando</td><td><b>${fmtDate(o.day)}</b> · ${esc(bandLabel(o.band))} · ${esc(o.zone)}</td></tr>
          <tr><td>A</td><td><b>${esc(rc.name)}</b>${rc.phone ? ` · <a href="tel:${esc(digits(rc.phone))}">${esc(rc.phone)}</a>` : ""}<br>${esc(rc.address)}${rc.notes ? " · " + esc(rc.notes) : ""}</td></tr>
          ${rc.authorized ? `<tr><td>Referente</td><td>${esc(rc.authorized)}</td></tr>` : ""}${rc.instructions ? `<tr><td>Indicazioni</td><td>${esc(rc.instructions)}</td></tr>` : ""}
          <tr><td>Sorpresa</td><td>${rc.surprise ? "Sì" : "No"}</td></tr>
          <tr><td>Acquirente</td><td>${esc(by.name)} · <a href="tel:${esc(digits(by.phone))}">${esc(by.phone)}</a>${by.email ? ` · ${esc(by.email)}` : ""}</td></tr>
          <tr><td>Autista</td><td><select class="in" id="oc_drv" data-act="rgdrv"><option value="">—</option>${drivers.map(d => `<option value="${d.id}" ${o.driver_id === d.id ? "selected" : ""}>${esc(d.name)}</option>`).join("")}</select></td></tr></table>
          <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">${live ? (NEXT[o.fulfillment_status] || []).map(s => `<button class="btn btn-pri btn-sm" style="flex:0" data-act="rgst" data-v="${s}">${esc(G.FUL[s])}</button>`).join("") : ""}
            ${o.fulfillment_status === "da_confermare" && o.payment_status !== "pagato" && live ? `<button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgst" data-v="in_preparazione" data-ov="1" title="Solo per eccezioni motivate">Prepara prima del pagamento…</button>` : ""}
            ${o.fulfillment_status === "in_consegna" ? `<button class="btn btn-ok btn-sm" style="flex:0" data-act="rgatt" data-v="consegnato">Consegnato</button><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgatt" data-v="destinatario_assente">Non riuscita…</button>` : ""}
            ${live && o.fulfillment_status !== "consegnato" ? `<button class="btn btn-bad btn-sm" style="flex:0" data-act="rgst" data-v="annullato">Annulla…</button>` : ""}</div>
        </div>
      </div>
      <div class="rg-two" style="margin-top:12px">
        <div class="card pad"><h3>Pagamento</h3>
          ${o.payment_status === "in_attesa" || o.payment_status === "fallito" ? `<p class="small">Da pagare: <b>${ce(outstanding)}</b> entro ${fmtDT(o.pay_deadline)}</p>
            <label class="f"><span>Link di pagamento (https)</span><input class="in" id="oc_link" value="${esc(o.pay_link || "")}" placeholder="https://…"></label>
            <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start"><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rglink">Salva link</button>
              ${o.pay_link ? `<a class="btn btn-ghost btn-sm" style="flex:0" target="_blank" rel="noopener" href="https://wa.me/${waNum(by.phone)}?text=${encodeURIComponent(`Ciao ${(by.name || "").split(" ")[0]}, ecco il link per pagare il regalo ${o.code} (${ce(o.total_cents)}): ${o.pay_link} — il regalo è riservato fino al ${fmtDT(o.pay_deadline)}. Puoi seguirlo qui: ${link("t/" + o.token)}`)}">Manda su WhatsApp</a>` : ""}</div>
            <hr><p class="small muted">Segna «pagato» solo dopo averlo verificato nel pannello del sistema di pagamento: il ritorno sul sito o uno screenshot non bastano.</p>
            <div class="row"><label class="f"><span>Riferimento transazione</span><input class="in" id="oc_ref" placeholder="ID del pagamento"></label><label class="f"><span>Importo €</span><input class="in" id="oc_amt" value="${centsIn(outstanding)}"></label></div>
            <button class="btn btn-ok btn-sm" data-act="rgpaid">Pagamento verificato</button>` : `<p>${pill(G.PAY[o.payment_status], PAY_CLS[o.payment_status])} incassati ${ce(o.paid_cents)}${o.refunded_cents ? ` · rimborsati ${ce(o.refunded_cents)}` : ""}</p>`}
          ${o.paid_cents > o.refunded_cents ? `<details style="margin-top:8px"><summary class="small"><b>Rimborso</b></summary><div class="row"><label class="f"><span>Importo €</span><input class="in" id="oc_ramt" value="${centsIn(o.paid_cents - o.refunded_cents)}"></label><label class="f"><span>Motivo</span><input class="in" id="oc_rwhy"></label></div>
            <p class="small muted">Prima fai il rimborso nel sistema di pagamento, poi registralo qui.</p><button class="btn btn-bad btn-sm" data-act="rgrefund">Registra rimborso</button></details>` : ""}
          ${pay.length ? `<table class="t small" style="margin-top:8px"><tbody>${pay.map(p => `<tr><td>${fmtDT(p.at)}</td><td>${esc(p.kind)}</td><td>${esc(p.reference || p.reason || "")}</td><td class="num">${ce(p.amount_cents)}</td></tr>`).join("")}</tbody></table>` : ""}
        </div>
        <div class="card pad"><h3>Partner</h3>
          ${partnerIds.length ? partnerIds.map(pid => { const p = pl.find(x => x.id === pid) || {}, cur = po.find(x => x.partner_id === pid && x.status !== "annullato");
            return `<div class="rg-po"><b>${esc(p.name || "Partner")}</b> ${cur ? pill(cur.status) : pill("da richiedere", "nuovo")}${p.phone ? ` · <a href="tel:${esc(digits(p.phone))}">${esc(p.phone)}</a>` : ""}
              <div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-start;margin-top:4px">${["richiesto", "accettato", "rifiutato", "pronto", "ritirato"].map(s => `<button class="btn btn-ghost btn-xs" style="flex:0" data-act="rgpo" data-p="${pid}" data-v="${s}">${s}</button>`).join("")}</div></div>`; }).join("")
            : `<p class="small muted">Nessun partner nelle righe (servizio interno).</p>`}
          <h3 style="margin-top:10px">Tentativi di consegna</h3>${att.length ? att.map(a => `<div class="small">${fmtDT(a.at)} · <b>${esc(a.outcome)}</b>${a.note ? " · " + esc(a.note) : ""}</div>`).join("") : `<p class="small muted">Nessuno.</p>`}
        </div>
      </div>
      <label class="f" style="margin-top:10px"><span>Note interne</span><textarea class="in" id="oc_notes">${esc(o.internal_notes || "")}</textarea></label><button class="btn btn-ghost btn-sm" data-act="rgonotes">Salva note</button>
      <h3 style="margin-top:14px">Cronologia</h3><div class="events">${ev.map(e => `<div><span class="tiny muted">${fmtDT(e.at)}</span> ${esc(e.kind)}${e.to_status ? " → " + esc(G.FUL[e.to_status] || e.to_status) : ""}${e.reason ? " · " + esc(e.reason) : ""} <span class="tiny muted">${esc(e.actor?.name || e.actor?.role || "")}</span></div>`).join("")}</div>`, { wide: true, noFocus: true });
  }
  const refreshOrd = () => { ordModal(cache.ord.id); reload(); };
  function printSheet(kind) {
    const o = cache.ord, sn = o.snapshot, rc = sn.recipient || {}, priv = kind === "operativa";
    const w = window.open("", "_blank"); if (!w) return toast("Consenti le finestre per stampare", 1);
    w.document.write(`<!doctype html><html lang="it"><meta charset="utf-8"><title>${esc(o.code)}</title><style>body{font:14px/1.5 system-ui;margin:24px}h1{font-size:20px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ddd;padding:6px}.card{border:1px dashed #999;padding:16px;margin:16px 0;font-size:16px}</style>
      <h1>${priv ? "Scheda operativa (riservata)" : "Scheda regalo"} · ${esc(o.code)}</h1>
      <p><b>Consegna:</b> ${fmtDate(o.day)} · ${esc(bandLabel(o.band))} · ${esc(o.zone)}<br><b>Per:</b> ${esc(rc.name)}${priv ? ` · ${esc(rc.phone || "")}<br>${esc(rc.address)} ${esc(rc.notes || "")}<br>${esc(rc.instructions || "")} ${rc.authorized ? "· Referente: " + esc(rc.authorized) : ""}` : ""}${rc.surprise ? "<br><b>SORPRESA</b>: non svelare il contenuto" : ""}</p>
      <table>${(sn.items || []).filter(i => priv || ["offerta", "opzione", "confezione"].includes(i.kind)).map(i => `<tr><td>${esc(i.description)}</td><td>× ${i.qty}</td>${priv ? `<td style="text-align:right">${ce(i.gross_cents)}</td>` : ""}</tr>`).join("")}${priv ? `<tr><td><b>Totale</b></td><td></td><td style="text-align:right"><b>${ce(o.total_cents)}</b></td></tr>` : ""}</table>
      ${sn.card?.text ? `<div class="card">${esc(sn.card.text).replace(/\n/g, "<br>")}<p style="text-align:right"><i>${esc(sn.card.signature || "")}</i></p></div>` : ""}
      ${priv ? `<p><b>Acquirente:</b> ${esc(sn.buyer?.name)} · ${esc(sn.buyer?.phone)}</p><p><b>Pagamento:</b> ${esc(G.PAY[o.payment_status])}</p>` : "<p><i>Nella confezione non va mai il prezzo né questa scheda.</i></p>"}
      <script>print()<\/script>`);
    w.document.close();
  }

  /* =========== CONSEGNE =========== */
  async function vConsegne() {
    const jobs = await rpc("driver_gift_jobs", { p_day: filt.day });
    const by = {}; jobs.forEach(j => (by[j.band_label] = by[j.band_label] || []).push(j));
    return `<div class="sbar"><button class="btn btn-ghost btn-sm" data-act="sgday" data-v="-1" aria-label="Giorno prima">←</button><input class="in" type="date" id="rgday" value="${esc(filt.day)}" style="width:auto">
      <button class="btn btn-ghost btn-sm" data-act="sgday" data-v="1" aria-label="Giorno dopo">→</button><b>${fmtDate(filt.day)}</b></div>
      ${jobs.length ? Object.entries(by).map(([b, list]) => `<h3>${esc(b)}</h3>${list.map(j => `<div class="card pad rg-job">
        <div class="sbar" style="justify-content:space-between;margin:0"><b>${esc(j.code)} · ${esc(j.recipient.name)}</b>${pill(G.FUL[j.status], FUL_CLS[j.status])}</div>
        <p class="small">📍 <a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.recipient.address + ", " + j.zone)}">${esc(j.recipient.address)}, ${esc(j.zone)}</a>${j.recipient.notes ? ` · <b>${esc(j.recipient.notes)}</b>` : ""}
          ${j.recipient.phone ? `<br>📞 <a href="tel:${esc(digits(j.recipient.phone))}">${esc(j.recipient.phone)}</a>` : ""}${j.recipient.authorized ? `<br>Se assente: ${esc(j.recipient.authorized)}` : ""}${j.recipient.instructions ? `<br>${esc(j.recipient.instructions)}` : ""}${j.recipient.surprise ? `<br><b>Sorpresa:</b> non svelare il contenuto` : ""}</p>
        ${j.pickups.length ? `<p class="small">Ritiro: ${j.pickups.map(p => `${esc(p.partner)} (${esc(p.address || "")}) · ${esc(p.status)}`).join("; ")}</p>` : ""}
        <p class="small muted">${j.items.map(i => esc(i.description) + (i.qty > 1 ? " × " + i.qty : "")).join(" · ")}</p>
        <div class="row" style="gap:6px;justify-content:flex-start">${["in_preparazione", "pronto_ritiro", "consegna_fallita"].includes(j.status) ? `<button class="btn btn-pri btn-sm" style="flex:0" data-act="rgjst" data-id="${j.id}">Parto per la consegna</button>` : ""}
          ${j.status === "in_consegna" ? `<button class="btn btn-ok btn-sm" style="flex:0" data-act="rgjatt" data-id="${j.id}" data-v="consegnato">Consegnato</button><button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgjatt" data-id="${j.id}" data-v="destinatario_assente">Non riuscita…</button>` : ""}
          ${isMgr() ? `<button class="btn btn-ghost btn-sm" style="flex:0" data-act="rgord" data-id="${j.id}">Apri ordine</button>` : ""}</div></div>`).join("")}`).join("")
      : `<div class="empty"><div class="big">🚐</div><p>Nessuna consegna confermata per questo giorno.</p></div>`}`;
  }

  /* =========== PARTNER =========== */
  async function vPartner() {
    const [rows, po] = await Promise.all([partners(), sb.from("partner_orders").select("partner_id,status").then(ok)]);
    const rel = id => { const a = po.filter(x => x.partner_id === id), okk = a.filter(x => ["accettato", "pronto", "ritirato"].includes(x.status)).length, no = a.filter(x => x.status === "rifiutato").length; return a.length ? `${okk}/${a.length} accettati${no ? ` · ${no} rifiuti` : ""}` : "—"; };
    const AG = { da_verificare: "nuovo", in_trattativa: "in_pausa", attivo: "consegnato", sospeso: "annullato", chiuso: "annullato" };
    return `<div class="sbar"><button class="btn btn-pri btn-sm" data-act="rgpnew">+ Nuovo partner</button><span class="small muted">Un partner entra nelle proposte solo con accordo «attivo». Nessun account partner richiesto.</span></div>
      ${rows.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Partner</th><th>Accordo</th><th>Zone</th><th>Preavviso</th><th>Affidabilità</th><th>Verificato</th><th></th></tr></thead><tbody>
      ${rows.map(p => `<tr><td><b>${esc(p.name)}</b><div class="tiny muted">${esc(p.kind)}${p.phone ? " · " + esc(p.phone) : ""}</div></td><td>${pill(p.agreement_status.replace("_", " "), AG[p.agreement_status])}${p.agreement_valid_until ? `<div class="tiny muted">fino al ${fmtDate(p.agreement_valid_until, { day: "numeric", month: "short", year: "2-digit" })}</div>` : ""}</td>
        <td class="small">${p.zones.length ? p.zones.map(esc).join(", ") : "tutte"}</td><td>${p.lead_time_hours} h</td><td class="small">${rel(p.id)}</td><td class="small">${p.verified_at ? fmtDT(p.verified_at) : "—"}</td>
        <td><button class="btn btn-ghost btn-xs" data-act="rgpedit" data-id="${p.id}">Modifica</button></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="empty"><div class="big">🤝</div><p>Nessun partner. Aggiungi il primo negozio con cui hai un accordo: fiorista, pasticceria, artigiano…</p></div>`}`;
  }
  function partnerModal(p) {
    p = p || { name: "", kind: "fiorista", categories: [], zones: [], open_days: [1, 2, 3, 4, 5, 6], lead_time_hours: 24, agreement_status: "da_verificare", closures: [] };
    const zones = ((S.settings.regali || {}).zone || []).map(z => z.comune);
    const inp = (k, l, t = "text", v = p[k]) => `<label class="f"><span>${l}</span><input class="in" id="pp_${k}" type="${t}" value="${esc(v ?? "")}"></label>`;
    const m = modal(`${mh(p.id ? "Modifica partner" : "Nuovo partner", "Solo dati verificati: un risultato trovato online resta «da verificare» finché non hai un accordo")}
      <div class="row">${inp("name", "Nome del negozio")}<label class="f"><span>Tipo</span><select class="in" id="pp_kind">${["fiorista", "pasticceria", "artigiano", "negozio_casa", "cartoleria", "altro"].map(k => `<option ${p.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label></div>
      <div class="row">${inp("contact_name", "Referente")}${inp("phone", "Telefono", "tel")}${inp("email", "Email", "email")}</div>
      <div class="row">${inp("address", "Indirizzo")}${inp("pickup_address", "Indirizzo di ritiro (se diverso)")}</div>
      <div class="row"><label class="f"><span>Accordo</span><select class="in" id="pp_agreement_status">${["da_verificare", "in_trattativa", "attivo", "sospeso", "chiuso"].map(k => `<option ${p.agreement_status === k ? "selected" : ""} value="${k}">${k.replace("_", " ")}</option>`).join("")}</select></label>
        ${inp("agreement_valid_until", "Accordo valido fino al", "date")}${inp("lead_time_hours", "Preavviso minimo (ore)", "number")}${inp("daily_capacity", "Ordini max al giorno", "number")}</div>
      ${inp("agreement_note", "Condizioni dell'accordo (sconto, pagamento, resi…)")}
      <div class="rg-field"><span class="rg-lbl">Categorie</span><div class="chips wrap">${Object.entries(G.CAT).map(([k, l]) => `<label class="check small"><input type="checkbox" data-pc="${k}" ${p.categories.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div></div>
      <div class="rg-field"><span class="rg-lbl">Comuni serviti (nessuno = tutti)</span><div class="chips wrap">${zones.map(z => `<label class="check small"><input type="checkbox" data-pz="${esc(z)}" ${p.zones.includes(z) ? "checked" : ""}> ${esc(z)}</label>`).join("")}</div></div>
      <div class="rg-field"><span class="rg-lbl">Giorni di apertura</span><div class="chips wrap">${[1, 2, 3, 4, 5, 6, 7].map(d => `<label class="check small"><input type="checkbox" data-pd="${d}" ${p.open_days.includes(d) ? "checked" : ""}> ${DAYS[d]}</label>`).join("")}</div></div>
      <div class="row">${inp("hours", "Orari")}${inp("closures", "Giorni di chiusura (AAAA-MM-GG, separati da virgola)", "text", (p.closures || []).join(", "))}</div>
      <div class="row">${inp("source_url", "Fonte (sito o scheda)", "url")}</div>
      <label class="f"><span>Note interne</span><textarea class="in" id="pp_notes">${esc(p.notes || "")}</textarea></label>
      <label class="check"><input type="checkbox" id="pp_verify"> Ho verificato oggi contatti, accordo e listino</label>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn btn-ghost" style="flex:0" data-act="close">Indietro</button><button class="btn btn-pri" style="flex:0" id="pp_save">Salva</button></div>`, { wide: true });
    $("#pp_save", m).onclick = async () => {
      const v = k => $("#pp_" + k, m).value.trim();
      const row = { name: v("name"), kind: v("kind"), contact_name: v("contact_name") || null, phone: v("phone") || null, email: v("email") || null, address: v("address") || null, pickup_address: v("pickup_address") || null,
        agreement_status: v("agreement_status"), agreement_valid_until: v("agreement_valid_until") || null, agreement_note: v("agreement_note") || null,
        lead_time_hours: +v("lead_time_hours") || 0, daily_capacity: v("daily_capacity") === "" ? null : +v("daily_capacity"), hours: v("hours") || null,
        closures: v("closures").split(",").map(x => x.trim()).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)), source_url: v("source_url") || null, notes: $("#pp_notes", m).value.trim() || null,
        categories: $$("[data-pc]", m).filter(x => x.checked).map(x => x.dataset.pc), zones: $$("[data-pz]", m).filter(x => x.checked).map(x => x.dataset.pz),
        open_days: $$("[data-pd]", m).filter(x => x.checked).map(x => +x.dataset.pd) };
      if ($("#pp_verify", m).checked) row.verified_at = new Date().toISOString();
      if (row.name.length < 2) return toast("Scrivi il nome", 1);
      try { if (p.id) ok(await sb.from("partners").update(row).eq("id", p.id)); else ok(await sb.from("partners").insert(row)); toast("Partner salvato"); closeModal(); cache.partners = null; reload(); } catch (e) { fail(e); }
    };
  }

  /* =========== CATALOGO =========== */
  async function vCatalogo() {
    const [rows, pl, opts, pub] = await Promise.all([sb.from("offers").select("*").order("sort").order("title").then(ok), partners(),
      sb.from("offer_options").select("*").order("sort").then(ok), crpc("gift_catalog")]);
    cache.offerRows = rows; cache.allOpts = opts;
    const pubState = Object.fromEntries(pub.map(o => [o.id, o.state]));
    const why = o => { const p = pl.find(x => x.id === o.partner_id) || {};
      if (!o.published) return "non pubblicata"; if (["non_attiva", "esaurita"].includes(o.availability)) return o.availability.replace("_", " ");
      if (p.agreement_status !== "attivo") return "partner non attivo"; if (o.valid_until && o.valid_until < todayRome()) return "listino scaduto"; return ""; };
    const wraps = opts.filter(x => !x.offer_id);
    return `<div class="sbar"><button class="btn btn-pri btn-sm" data-act="rgonew" ${pl.length ? "" : "disabled"}>+ Nuova offerta</button>${pl.length ? "" : `<span class="small muted">Prima aggiungi un partner.</span>`}
      <span class="small muted">«Confermata» vale solo con verifica recente e listino con scadenza; altrimenti il cliente la vede «da confermare».</span></div>
      ${rows.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Offerta</th><th>Partner</th><th>Prezzo</th><th>Costo</th><th>Margine</th><th>Disponibilità</th><th>Sul sito</th><th></th></tr></thead><tbody>
      ${rows.map(o => { const net = Math.round(o.price_cents * 100 / (100 + Number(o.vat_rate))), mg = net - o.cost_cents, s = pubState[o.id];
        return `<tr><td><b>${esc(o.title)}</b><div class="tiny muted">${esc(G.CAT[o.category])} · ${esc(o.code)}</div></td><td class="small">${esc(pl.find(p => p.id === o.partner_id)?.name || "")}</td>
        <td class="num">${ce(o.price_cents)}<div class="tiny muted">IVA ${Number(o.vat_rate)}%</div></td><td class="num">${ce(o.cost_cents)}</td><td class="num ${mg / net < 0.25 ? "rg-bad" : ""}">${ce(mg)}<div class="tiny muted">${net ? Math.round(mg / net * 100) : 0}%</div></td>
        <td class="small">${esc(o.availability.replace("_", " "))}${o.valid_until ? `<div class="tiny muted">fino al ${fmtDate(o.valid_until, { day: "numeric", month: "short" })}</div>` : ""}<div class="tiny muted">verificata ${o.last_verified_at ? fmtDT(o.last_verified_at) : "mai"}</div></td>
        <td>${s ? pill(s === "pronto" ? "pronta" : "da confermare", s === "pronto" ? "consegnato" : "in_pausa") : `<span class="tiny muted">${esc(why(o)) || "—"}</span>`}</td>
        <td><button class="btn btn-ghost btn-xs" data-act="rgoedit" data-id="${o.id}">Modifica</button> <button class="btn btn-ghost btn-xs" data-act="rgover" data-id="${o.id}" title="Verificata oggi con il partner">✓ verificata</button></td></tr>`; }).join("")}</tbody></table></div>`
      : `<div class="empty"><div class="big">🗂️</div><p>Catalogo vuoto. Finché è vuoto, il sito raccoglie richieste su misura senza mostrare offerte inventate.</p></div>`}
      <h3 style="margin-top:18px">Stili di confezione (per tutte le offerte)</h3>
      <div class="tablewrap"><table class="t"><tbody>${wraps.map(w => `<tr><td><b>${esc(w.name)}</b><div class="tiny muted">${esc(w.description || "")}</div></td><td class="num">${ce(w.price_cents)}</td><td class="num tiny muted">costo ${ce(w.cost_cents)}</td><td>${w.active ? "attiva" : "spenta"}</td><td><button class="btn btn-ghost btn-xs" data-act="rgoptedit" data-id="${w.id}">Modifica</button></td></tr>`).join("") || `<tr><td class="muted small">Nessuna: il configuratore mostra «confezione standard».</td></tr>`}</tbody></table></div>
      <button class="btn btn-ghost btn-sm" data-act="rgoptnew" data-v="" style="margin-top:8px">+ Stile di confezione</button>`;
  }
  function offerModal(o) {
    const pl = cache.partners || [];
    o = o || { title: "", category: "fiori", partner_id: pl[0]?.id, price_cents: null, cost_cents: null, vat_rate: 22, availability: "su_richiesta", contents: [], styles: [], colors: [], occasions: [], contains: [], lead_time_hours: 24, image_is_illustrative: true, published: false, sort: 100 };
    const inp = (k, l, t = "text", v = o[k], extra = "") => `<label class="f"><span>${l}</span><input class="in" id="of_${k}" type="${t}" value="${esc(v ?? "")}" ${extra}></label>`;
    const tags = (key, map) => `<div class="chips wrap">${Object.entries(map).map(([k, l]) => `<label class="check small"><input type="checkbox" data-of-${key}="${k}" ${(o[key] || []).includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div>`;
    const myOpts = (cache.allOpts || []).filter(x => x.offer_id && x.offer_id === o.id);
    const m = modal(`${mh(o.id ? "Modifica offerta" : "Nuova offerta", "Pubblica solo ciò che il partner ti ha confermato: niente foto o descrizioni inventate")}
      <div class="row">${inp("title", "Titolo")}<label class="f"><span>Partner</span><select class="in" id="of_partner_id">${pl.map(p => `<option value="${p.id}" ${o.partner_id === p.id ? "selected" : ""}>${esc(p.name)} (${esc(p.agreement_status)})</option>`).join("")}</select></label>
        <label class="f"><span>Categoria</span><select class="in" id="of_category">${Object.entries(G.CAT).map(([k, l]) => `<option value="${k}" ${o.category === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      ${inp("summary", "Frase breve")}
      <label class="f"><span>Descrizione</span><textarea class="in" id="of_description">${esc(o.description || "")}</textarea></label>
      ${inp("contents", "Contenuto (separato da virgole)", "text", (o.contents || []).join(", "))}
      <div class="row">${inp("price", "Prezzo di vendita € (IVA inclusa)", "text", centsIn(o.price_cents), 'inputmode="decimal"')}${inp("cost", "Costo dal partner € (riservato)", "text", centsIn(o.cost_cents), 'inputmode="decimal"')}
        <label class="f"><span>IVA</span><select class="in" id="of_vat_rate">${[22, 10, 5, 4, 0].map(v => `<option value="${v}" ${Number(o.vat_rate) === v ? "selected" : ""}>${v}%</option>`).join("")}</select><small>Fiori e piante di solito 10%: verifica con il commercialista</small></label></div>
      <div class="row"><label class="f"><span>Disponibilità</span><select class="in" id="of_availability">${[["confermata", "Confermata"], ["su_richiesta", "Su richiesta"], ["esaurita", "Esaurita"], ["non_attiva", "Non attiva"]].map(([k, l]) => `<option value="${k}" ${o.availability === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        ${inp("valid_until", "Listino valido fino al", "date")}${inp("lead_time_hours", "Preavviso (ore)", "number")}${inp("daily_capacity", "Pezzi max al giorno", "number")}</div>
      <div class="rg-field"><span class="rg-lbl">Occasioni (nessuna = tutte)</span>${tags("occasions", G.OCC)}</div>
      <div class="rg-field"><span class="rg-lbl">Stile</span>${tags("styles", G.STYLE)}</div>
      <div class="rg-field"><span class="rg-lbl">Colori</span>${tags("colors", G.COLOR)}</div>
      <div class="rg-field"><span class="rg-lbl">Contiene (dalla scheda approvata del produttore)</span>${tags("contains", G.AVOID)}</div>
      ${inp("allergens_note", "Ingredienti e allergeni come da scheda (lascia vuoto se non hai la scheda)")}
      <div class="row"><label class="check"><input type="checkbox" id="of_includes_wrap" ${o.includes_wrap ? "checked" : ""}> Confezione già inclusa</label><label class="check"><input type="checkbox" id="of_personalizable" ${o.personalizable ? "checked" : ""}> Personalizzabile</label></div>
      ${inp("personalization_note", "Cosa si può personalizzare e da quando non si può più cambiare")}
      <div class="rg-field"><span class="rg-lbl">Foto</span>${o.image_path ? `<img src="${esc(G.img(o.image_path))}" alt="" style="max-width:160px;border-radius:12px">` : ""}
        <input type="file" id="of_file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG o WebP, massimo 3 MB. Solo foto di cui hai i diritti.</small>
        <label class="check small"><input type="checkbox" id="of_image_is_illustrative" ${o.image_is_illustrative ? "checked" : ""}> È una foto di esempio (non il prodotto esatto)</label>${inp("image_rights_note", "Diritti della foto (chi l'ha scattata, autorizzazione)")}</div>
      <div class="row"><label class="check"><input type="checkbox" id="of_published" ${o.published ? "checked" : ""}> Pubblicata sul sito</label><label class="check"><input type="checkbox" id="of_verify"> Verificata oggi con il partner (prezzo e disponibilità)</label>${inp("sort", "Ordine", "number")}</div>
      ${o.id ? `<h3>Opzioni di questa offerta</h3>${myOpts.map(x => `<div class="small">${esc(x.kind)} · <b>${esc(x.name)}</b> · ${ce(x.price_cents)} ${x.active ? "" : "(spenta)"} <button class="lnk" data-act="rgoptedit" data-id="${x.id}">modifica</button></div>`).join("") || `<p class="small muted">Nessuna.</p>`}<button class="btn btn-ghost btn-xs" data-act="rgoptnew" data-v="${o.id}">+ Opzione</button>` : ""}
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn btn-ghost" style="flex:0" data-act="close">Indietro</button><button class="btn btn-pri" style="flex:0" id="of_save">Salva</button></div>`, { wide: true });
    $("#of_save", m).onclick = async () => {
      const v = k => ($("#of_" + k, m).value || "").trim(), cb = k => $("#of_" + k, m).checked, tg = k => $$(`[data-of-${k}]`, m).filter(x => x.checked).map(x => x.getAttribute(`data-of-${k}`));
      const row = { title: v("title"), partner_id: v("partner_id"), category: v("category"), summary: v("summary") || null, description: $("#of_description", m).value.trim() || null,
        contents: v("contents").split(",").map(x => x.trim()).filter(Boolean), price_cents: toCents(v("price")), cost_cents: toCents(v("cost")), vat_rate: +v("vat_rate"),
        availability: v("availability"), valid_until: v("valid_until") || null, lead_time_hours: +v("lead_time_hours") || 0, daily_capacity: v("daily_capacity") === "" ? null : +v("daily_capacity"),
        occasions: tg("occasions"), styles: tg("styles"), colors: tg("colors"), contains: tg("contains"), allergens_note: v("allergens_note") || null,
        includes_wrap: cb("includes_wrap"), personalizable: cb("personalizable"), personalization_note: v("personalization_note") || null,
        image_is_illustrative: cb("image_is_illustrative"), image_rights_note: v("image_rights_note") || null, published: cb("published"), sort: +v("sort") || 100 };
      if (cb("verify")) row.last_verified_at = new Date().toISOString();
      if (row.title.length < 3) return toast("Scrivi il titolo", 1);
      if (!(row.price_cents > 0) || !(row.cost_cents >= 0)) return toast("Prezzo e costo devono essere importi validi", 1);
      if (row.availability === "confermata" && !row.valid_until) return toast("Per «confermata» serve la data di validità del listino", 1);
      const file = $("#of_file", m).files[0];
      try {
        if (file) {
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) return toast("Foto non valida: JPG, PNG o WebP fino a 3 MB", 1);
          const path = `regali/${crypto.randomUUID()}.${file.type.split("/")[1].replace("jpeg", "jpg")}`;
          const { error } = await sb.storage.from("media").upload(path, file, { contentType: file.type, upsert: false }); if (error) throw error;
          row.image_path = path;
        }
        if (o.id) ok(await sb.from("offers").update(row).eq("id", o.id)); else ok(await sb.from("offers").insert(row));
        toast("Offerta salvata"); closeModal(); reload();
      } catch (e) { fail(e); }
    };
  }
  function optModal(x, offerId) {
    x = x || { kind: offerId ? "aggiunta" : "confezione", name: "", price_cents: 0, cost_cents: 0, vat_rate: 22, active: true, sort: 100, offer_id: offerId || null };
    const m = modal(`${mh(x.id ? "Modifica opzione" : "Nuova opzione")}
      <div class="row"><label class="f"><span>Tipo</span><select class="in" id="ox_kind">${(x.offer_id ? ["aggiunta", "incisione", "confezione"] : ["confezione"]).map(k => `<option ${x.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label><label class="f"><span>Nome</span><input class="in" id="ox_name" value="${esc(x.name)}"></label></div>
      <label class="f"><span>Descrizione</span><input class="in" id="ox_desc" value="${esc(x.description || "")}"></label>
      <div class="row"><label class="f"><span>Prezzo € (IVA incl.)</span><input class="in" id="ox_price" value="${centsIn(x.price_cents)}"></label><label class="f"><span>Costo €</span><input class="in" id="ox_cost" value="${centsIn(x.cost_cents)}"></label>
        <label class="f"><span>IVA</span><select class="in" id="ox_vat">${[22, 10, 5, 4, 0].map(v => `<option value="${v}" ${Number(x.vat_rate) === v ? "selected" : ""}>${v}%</option>`).join("")}</select></label></div>
      <label class="check"><input type="checkbox" id="ox_active" ${x.active ? "checked" : ""}> Attiva</label>
      <div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" style="flex:0" data-act="close">Indietro</button><button class="btn btn-pri" style="flex:0" id="ox_save">Salva</button></div>`);
    $("#ox_save", m).onclick = async () => {
      const row = { kind: $("#ox_kind", m).value, name: $("#ox_name", m).value.trim(), description: $("#ox_desc", m).value.trim() || null, price_cents: toCents($("#ox_price", m).value || 0),
        cost_cents: toCents($("#ox_cost", m).value || 0), vat_rate: +$("#ox_vat", m).value, active: $("#ox_active", m).checked, offer_id: x.offer_id };
      if (!row.name) return toast("Scrivi il nome", 1);
      try { if (x.id) ok(await sb.from("offer_options").update(row).eq("id", x.id)); else ok(await sb.from("offer_options").insert(row)); toast("Salvato"); closeModal(); reload(); } catch (e) { fail(e); }
    };
  }

  /* =========== MESSAGGI (bozze, invio manuale) =========== */
  async function vMessaggi() {
    const rows = ok(await sb.from("notification_outbox").select("*").order("created_at", { ascending: false }).limit(200));
    const ids = { gift_request: [], quote_version: [], gift_order: [] }; rows.forEach(r => ids[r.related_type]?.push(r.related_id));
    const [rq, qv, go] = await Promise.all([
      ids.gift_request.length ? sb.from("gift_requests").select("id,buyer_phone,buyer_email,token").in("id", ids.gift_request).then(ok) : [],
      ids.quote_version.length ? sb.from("quote_versions").select("id,token,quotes(gift_requests(buyer_phone,buyer_email))").in("id", ids.quote_version).then(ok) : [],
      ids.gift_order.length ? sb.from("gift_orders").select("id,token,snapshot->buyer").in("id", ids.gift_order).then(ok) : []]);
    const info = r => {
      if (r.related_type === "gift_request") { const x = rq.find(y => y.id === r.related_id); return x && { phone: x.buyer_phone, email: x.buyer_email, link: link("t/" + x.token) }; }
      if (r.related_type === "quote_version") { const x = qv.find(y => y.id === r.related_id), b = x?.quotes?.gift_requests; return x && { phone: b?.buyer_phone, email: b?.buyer_email, link: link("p/" + x.token) }; }
      const x = go.find(y => y.id === r.related_id); return x && { phone: x.buyer?.phone, email: x.buyer?.email, link: link("t/" + x.token) };
    };
    const open = rows.filter(r => r.status === "bozza"), done = rows.filter(r => r.status !== "bozza").slice(0, 30);
    const card = r => { const i = info(r) || {}, body = r.body.replace("{LINK}", i.link || "");
      return `<div class="card pad rg-msg"><div class="sbar" style="justify-content:space-between;margin:0"><b>${esc(r.subject || "")}</b><span class="tiny muted">${esc(r.channel)} · ${fmtDT(r.created_at)}</span></div>
        <p class="small">${esc(body)}</p>
        ${r.status === "bozza" ? `<div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-start">
          ${r.channel === "whatsapp" && i.phone ? `<a class="btn btn-pri btn-xs" style="flex:0" target="_blank" rel="noopener" href="https://wa.me/${waNum(i.phone)}?text=${encodeURIComponent(body)}">Apri WhatsApp</a>` : ""}
          ${r.channel === "email" && i.email ? `<a class="btn btn-pri btn-xs" style="flex:0" href="mailto:${esc(i.email)}?subject=${encodeURIComponent(r.subject || "")}&body=${encodeURIComponent(body)}">Apri email</a>` : ""}
          <button class="btn btn-ghost btn-xs" style="flex:0" data-act="rgmsg" data-id="${r.id}" data-v="inviato_manualmente">Segna inviato</button><button class="btn btn-ghost btn-xs" style="flex:0" data-act="rgmsg" data-id="${r.id}" data-v="annullato">Scarta</button></div>`
          : `<span class="tiny muted">${r.status === "inviato_manualmente" ? "Inviato " + fmtDT(r.sent_at) : "Scartato"}</span>`}</div>`; };
    return `<div class="note" style="margin-bottom:12px">Email e WhatsApp automatici non sono collegati: il sito prepara i messaggi e tu li invii con un tocco. Nessun messaggio parte da solo e nessuno va mai a chi riceve il regalo.</div>
      <h3>Da mandare (${open.length})</h3>${open.map(card).join("") || `<p class="muted small">Nessun messaggio in attesa.</p>`}
      ${done.length ? `<h3 style="margin-top:14px">Ultimi gestiti</h3>${done.map(card).join("")}` : ""}`;
  }

  /* =========== INCASSI =========== */
  async function vIncassi() {
    const month = filt.month || todayRome().slice(0, 7);
    const d0 = month + "-01", d1 = new Date(+month.slice(0, 4), +month.slice(5, 7), 1).toLocaleDateString("sv-SE");
    const [d, pe] = await Promise.all([rpc("gift_dashboard", { p_month: d0 }), sb.from("payment_events").select("*, gift_orders(code)").gte("at", d0).lt("at", d1).order("at").then(ok)]);
    cache.pe = pe; const m = d.mese;
    return `<div class="sbar"><input class="in" type="month" id="rgmonth" value="${esc(month)}" style="width:auto"><button class="btn btn-ghost btn-sm" data-act="rgcsv">⬇ Movimenti (CSV)</button><a class="btn btn-ghost btn-sm" href="#/staff/incassipet">Incassi negozio pet</a></div>
      <div class="kpis"><div class="card kpi"><small>Incassi lordi</small><b>${ce(m.incassi_lordi)}</b></div><div class="card kpi"><small>Ricavi netti</small><b>${ce(m.ricavi_netti)}</b></div>
        <div class="card kpi"><small>Costi</small><b>${ce(m.costi)}</b></div><div class="card kpi"><small>Margine</small><b>${ce(m.margine)}</b></div></div>
      <p class="small muted">Incassi = pagamenti verificati − rimborsi nel mese. Ricavi netti e margine riguardano gli ordini pagati nel mese. Le proposte non pagate non sono conteggiate.</p>
      ${pe.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Data</th><th>Ordine</th><th>Tipo</th><th>Riferimento</th><th>Importo</th><th>Registrato da</th></tr></thead><tbody>${pe.map(p => `<tr><td>${fmtDT(p.at)}</td><td>${esc(p.gift_orders?.code)}</td><td>${esc(p.kind)}</td><td class="small">${esc(p.reference || p.reason || "")}</td><td class="num">${p.kind === "rimborso" ? "−" : ""}${ce(p.amount_cents)}</td><td class="small">${esc(p.actor?.name || "")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nessun movimento nel mese.</p>`}`;
  }

  /* =========== REGOLE REGALI =========== */
  let RC = null, RU = null;
  async function vRegole() {
    const s = ok(await sb.from("settings").select("data").eq("id", 1).maybeSingle()).data;
    RC = JSON.parse(JSON.stringify(s.regali || {})); RC._line = s.businessLine || "pet";
    try { RU = await rpc("ai_usage"); } catch (e) { RU = null; }
    return rulesForm();
  }
  function rulesForm() {
    const c = RC, n = (k, l, h = "", eurv) => `<label class="f"><span>${l}</span><input class="in" data-rc="${k}" ${eurv ? 'data-eur="1" inputmode="decimal"' : 'type="number"'} value="${eurv ? centsIn(c[k]) : esc(c[k] ?? "")}">${h ? `<small>${h}</small>` : ""}</label>`;
    return `<div class="card pad block"><h3>Vetrina</h3>
        <div class="chips">${[["regali", "Regali (nuovo servizio)"], ["pet", "Negozio pet (versione precedente)"]].map(([k, l]) => `<button class="chip ${c._line === k ? "on" : ""}" data-act="rgline" data-v="${k}">${l}</button>`).join("")}</div>
        <p class="small muted">Cambiare vetrina non cancella nulla: serve anche per tornare indietro in caso di problemi.</p>
        <label class="check"><input type="checkbox" data-rcb="configurazioneDaConfermare" ${c.configurazioneDaConfermare ? "checked" : ""}> Mostra l'avviso «regole da confermare» nella scheda Oggi</label></div>
      <div class="card pad block"><h3>Comuni e consegna</h3>
        <div class="tablewrap"><table class="t"><thead><tr><th>Comune</th><th>Consegna €</th><th>Giorni</th><th>Vie o frazioni escluse</th><th></th></tr></thead><tbody>
        ${(c.zone || []).map((z, i) => `<tr><td><input class="in" data-rz="${i}" data-k="comune" value="${esc(z.comune)}"></td><td><input class="in mini" data-rz="${i}" data-k="consegnaCent" value="${centsIn(z.consegnaCent)}"></td>
          <td>${[1, 2, 3, 4, 5, 6, 7].map(d => `<label class="check tiny"><input type="checkbox" data-rz="${i}" data-d="${d}" ${(z.giorni || []).includes(d) ? "checked" : ""}>${DAYS[d]}</label>`).join(" ")}</td>
          <td><input class="in" data-rz="${i}" data-k="esclusioni" value="${esc((z.esclusioni || []).join(", "))}" placeholder="separate da virgola"></td><td><button class="btn btn-ghost btn-xs" data-act="rgzdel" data-i="${i}">✕</button></td></tr>`).join("")}</tbody></table></div>
        <button class="btn btn-ghost btn-sm" data-act="rgzadd">+ Comune</button>
        <h3 style="margin-top:14px">Fasce orarie e capacità</h3>
        <div class="tablewrap"><table class="t"><thead><tr><th>Etichetta</th><th>Ora d'inizio</th><th>Consegne max per comune</th></tr></thead><tbody>
        ${(c.fasce || []).map((f, i) => `<tr><td><input class="in" data-rf="${i}" data-k="label" value="${esc(f.label)}"></td><td><input class="in mini" type="number" data-rf="${i}" data-k="inizio" value="${f.inizio}"></td><td><input class="in mini" type="number" data-rf="${i}" data-k="capacita" value="${f.capacita}"></td></tr>`).join("")}</tbody></table></div></div>
      <div class="card pad block"><h3>Prezzi, tempi e margini</h3>
        <div class="row">${n("servizioCent", "Servizio € per regalo", "0 = incluso nei prezzi", 1)}${n("ivaServizi", "IVA su servizio e consegna %")}${n("preavvisoOre", "Preavviso minimo (ore)")}${n("giorniPrenotabili", "Giorni prenotabili in avanti")}</div>
        <div class="row">${n("budgetMinCent", "Budget minimo €", "", 1)}${n("budgetMaxCent", "Budget massimo automatico €", "Oltre: proposta su misura", 1)}${n("validitaPreventivoOre", "Validità proposta (ore)")}${n("pagamentoEntroOre", "Pagare entro (ore dall'accettazione)")}</div>
        <div class="row">${n("margineMinPct", "Margine minimo %")}${n("margineMinCent", "Margine minimo €", "", 1)}${n("costoPagamentoPct", "Commissione pagamento %", "Per stimare il margine")}${n("costoLogisticaCent", "Costo logistica € per ordine", "", 1)}</div>
        <div class="row">${n("verificaMaxGiorni", "Una verifica vale (giorni)", "Poi l'offerta torna «da confermare»")}${n("maxPuntiRitiro", "Punti di ritiro max per regalo")}</div></div>
      <div class="card pad block"><h3>✦ Assistente IA</h3>
        <label class="check"><input type="checkbox" data-rab="attiva" ${c.ai?.attiva ? "checked" : ""}> <b>Attiva l'assistente</b> (racconto dei gusti, ordine delle proposte, testi del biglietto)</label>
        <label class="check"><input type="checkbox" data-rab="staff" ${c.ai?.staff !== false ? "checked" : ""}> Aiuto allo staff nelle richieste (riassunto, offerte dal catalogo, bozze di messaggi)</label>
        <div class="row"><label class="f"><span>Modello</span><input class="in" data-ra="modello" value="${esc(c.ai?.modello || "claude-haiku-5-5")}"><small>Veloce ed economico: claude-haiku-5-5</small></label>
          <label class="f"><span>Richieste max al mese</span><input class="in" type="number" min="0" data-ra="maxMese" value="${esc(c.ai?.maxMese ?? 1500)}"><small>Tetto di spesa</small></label>
          <label class="f"><span>Richieste max per cliente all'ora</span><input class="in" type="number" min="1" data-ra="maxOraCliente" value="${esc(c.ai?.maxOraCliente ?? 12)}"></label></div>
        ${RU ? `<p class="small">Questo mese: <b>${RU.mese}</b> richieste${RU.errori ? ` (${RU.errori} non riuscite)` : ""} · token ${RU.input_tokens} in / ${RU.output_tokens} out${RU.ultimo_errore ? ` · ultimo errore: «${esc(RU.ultimo_errore)}»` : ""}</p>` : ""}
        <p class="small muted">La chiave Anthropic si inserisce solo in Supabase → Edge Functions → Secrets (nome ANTHROPIC_API_KEY), mai qui. L'assistente non decide prezzi, disponibilità né pagamenti e non riceve telefoni, email o indirizzi.</p></div>
      <div class="sbar"><button class="btn btn-pri" data-act="rgrsave">Salva le regole</button></div>`;
  }
  function readRules() {
    $$("[data-rc]").forEach(el => { RC[el.dataset.rc] = el.dataset.eur ? toCents(el.value || 0) : (el.value === "" ? null : Number(el.value)); });
    $$("[data-rcb]").forEach(el => { RC[el.dataset.rcb] = el.checked; });
    RC.ai = RC.ai || {};
    $$("[data-rab]").forEach(el => { RC.ai[el.dataset.rab] = el.checked; });
    $$("[data-ra]").forEach(el => { RC.ai[el.dataset.ra] = el.type === "number" ? Math.max(0, Number(el.value || 0)) : el.value.trim(); });
    $$("[data-rz][data-k]").forEach(el => { const z = RC.zone[+el.dataset.rz], k = el.dataset.k; z[k] = k === "consegnaCent" ? toCents(el.value || 0) : k === "esclusioni" ? el.value.split(",").map(x => x.trim()).filter(Boolean) : el.value.trim(); });
    RC.zone.forEach((z, i) => { z.giorni = $$(`[data-rz="${i}"][data-d]`).filter(x => x.checked).map(x => +x.dataset.d); });
    $$("[data-rf]").forEach(el => { const f = RC.fasce[+el.dataset.rf], k = el.dataset.k; f[k] = k === "label" ? el.value.trim() : Number(el.value); });
  }

  /* =========== ARCHIVIO PET =========== */
  function vArchivio() {
    return `<p class="muted">Lo storico del negozio pet resta consultabile com'era: ordini, abbonamenti, prodotti e incassi non sono stati modificati.</p>
      <div class="rg-arch">${[["giro", "Giro pet", "Consegne del negozio pet"], ["ordini", "Ordini pet", "Storico ordini e reclami"], ["abbonamenti", "Abbonamenti", "Abbonamenti pet (nessuno viene convertito)"],
        ["magazzino", "Magazzino", "Prodotti pet (nascosti nella vetrina regali)"], ["promozioni", "Promozioni e codici", "Codici sconto e proposte pet (ferme)"], ["incassipet", "Incassi pet", "Rendiconti mensili del negozio pet"]]
        .map(([k, t, d]) => `<a class="card pad" href="#/staff/${k}"><b>${t}</b><span class="small muted">${d}</span></a>`).join("")}</div>`;
  }

  /* =========== azioni =========== */
  const VIEWS = { oggi: vOggi, richieste: vRichieste, regali: vRegali, consegne: vConsegne, partner: vPartner, catalogo: vCatalogo, messaggi: vMessaggi, incassi: vIncassi, regole: vRegole, archivio: vArchivio };
  const ACT = {
    rgfreq: el => { filt.req = el.dataset.v; reload(); },
    rgford: el => { filt.ord = el.dataset.v; reload(); },
    rgreq: el => reqModal(el.dataset.id).catch(fail),
    rgreqsave: async el => { try { ok(await sb.from("gift_requests").update({ staff_notes: $("#rq_notes").value.trim() || null }).eq("id", el.dataset.id)); toast("Salvato"); } catch (e) { fail(e); } },
    rgreqclose: async el => { if (!confirm("Chiudere la richiesta? Il cliente non potrà più accettare proposte.")) return; try { ok(await sb.from("gift_requests").update({ status: "chiusa" }).eq("id", el.dataset.id)); closeModal(); reload(); } catch (e) { fail(e); } },
    rgqbuild: el => buildQuote(el),
    rgaibrief: async el => {
      const out = $("#rg_aiout"); el.disabled = true; out.innerHTML = `<p class="small"><span class="spin"></span> Analizzo…</p>`;
      try { const a = await G.ai("brief", { request_id: el.dataset.id }, sb);
        out.innerHTML = `<p style="margin-top:10px">${esc(a.summary)}</p>
          ${a.offers.length ? `<p class="small"><b>Dal catalogo:</b></p><ul class="small">${a.offers.map(o => `<li><b>${esc(o.title)}</b> — ${esc(o.reason)} <button type="button" class="btn btn-ghost btn-xs" data-qaioffer="${esc(o.id)}">+ Aggiungi alla bozza</button></li>`).join("")}</ul>` : `<p class="small muted">Nessuna offerta del catalogo è adatta.</p>`}
          ${a.idea ? `<p class="small"><b>Come realizzarla:</b> ${esc(a.idea)}</p>` : ""}
          ${a.questions.length ? `<p class="small"><b>Da chiedere al cliente:</b></p><ul class="small">${a.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}`;
      } catch (e) { out.innerHTML = ""; fail(e); } finally { el.disabled = false; }
    },
    rgaimsg: async el => {
      const out = $("#rg_aiout"), purpose = $("#rg_aipurp").value.trim();
      if (!purpose) return toast("Scrivi a cosa serve il messaggio", 1);
      el.disabled = true; out.innerHTML = `<p class="small"><span class="spin"></span> Scrivo…</p>`;
      try { const a = await G.ai("messaggio", { request_id: el.dataset.id, purpose }, sb); const r = cache.req || {};
        out.innerHTML = `<label class="f" style="margin-top:10px"><span>Bozza (modificabile, non viene inviata da sola)</span><textarea class="in" id="rg_aitxt" rows="4">${esc(a.text)}</textarea></label>
          <div class="row" style="gap:8px;justify-content:flex-start"><button type="button" class="btn btn-ghost btn-sm" style="flex:0" data-act="rgaicopy">Copia</button>
          ${r.buyer_phone ? `<button type="button" class="btn btn-pri btn-sm" style="flex:0" data-act="rgaiwa">Apri WhatsApp</button>` : ""}</div>
          ${a.text.includes("{LINK}") ? `<p class="tiny muted">Sostituisci {LINK} con il link della proposta prima di inviare.</p>` : ""}`;
      } catch (e) { out.innerHTML = ""; fail(e); } finally { el.disabled = false; }
    },
    rgaicopy: () => copy($("#rg_aitxt").value),
    rgaiwa: () => { const r = cache.req || {}; window.open(`https://wa.me/${waNum(r.buyer_phone)}?text=${encodeURIComponent($("#rg_aitxt").value)}`, "_blank", "noopener"); },
    rgqsend: el => sendQuote(el),
    rgcopy: el => copy(el.dataset.v),
    rgord: el => ordModal(el.dataset.id).catch(fail),
    rglink: async () => { try { await rpc("gift_set_paylink", { p_order: cache.ord.id, p_link: $("#oc_link").value }); toast("Link salvato"); refreshOrd(); } catch (e) { fail(e); } },
    rgpaid: async () => {
      const ref = $("#oc_ref").value.trim(), amt = toCents($("#oc_amt").value);
      if (!ref) return toast("Scrivi il riferimento del pagamento", 1);
      if (!confirm(`Confermi di aver verificato nel sistema di pagamento l'incasso di ${ce(amt)} (rif. ${ref})?`)) return;
      try { const r = await rpc("gift_mark_paid", { p_order: cache.ord.id, p_amount: amt, p_reference: ref, p_key: `pay-${cache.ord.id}-${ref}` });
        toast(r.exception ? "Pagamento registrato, ma arrivato dopo la scadenza: verifica la fascia" : "Pagamento registrato: ordine confermato"); refreshOrd(); } catch (e) { fail(e); }
    },
    rgrefund: async () => {
      const amt = toCents($("#oc_ramt").value), why = $("#oc_rwhy").value.trim();
      if (!why) return toast("Scrivi il motivo", 1);
      if (!confirm(`Registrare un rimborso di ${ce(amt)}?`)) return;
      try { await rpc("gift_refund", { p_order: cache.ord.id, p_amount: amt, p_reason: why, p_key: `ref-${cache.ord.id}-${cache.ord.refunded_cents}-${amt}` }); toast("Rimborso registrato"); refreshOrd(); } catch (e) { fail(e); }
    },
    rgst: async el => {
      const to = el.dataset.v, ov = !!el.dataset.ov; let why = null;
      if (to === "annullato") { why = await ask("Annullare l'ordine?", { label: "Motivazione (obbligatoria). Ricorda di rimborsare se già pagato.", required: 5, okText: "Annulla ordine", danger: true }); if (!why) return; }
      if (ov) { why = await ask("Preparare prima del pagamento?", { label: "Solo per eccezioni: scrivi il motivo (resta nel registro)", required: 5, okText: "Procedi" }); if (!why) return; }
      try { await rpc("gift_order_transition", { p_order: cache.ord.id, p_to: to, p_reason: why, p_override: ov }); toast("Fatto"); refreshOrd(); } catch (e) { fail(e); }
    },
    rgatt: async el => {
      const v = el.dataset.v; let note = null;
      if (v !== "consegnato") { note = await ask("Consegna non riuscita", { label: "Che cosa è successo?", required: 3, okText: "Registra" }); if (!note) return; }
      try { await rpc("gift_delivery_attempt", { p_order: cache.ord.id, p_outcome: v, p_note: note }); toast("Registrato"); refreshOrd(); } catch (e) { fail(e); }
    },
    rgexc: async el => {
      const why = await ask(el.dataset.v === "conferma" ? "Confermare la fascia?" : "Chiudere l'eccezione?", { label: "Come l'hai risolta con il cliente?", required: 5, okText: "Conferma" }); if (!why) return;
      try { await rpc("gift_resolve_exception", { p_order: cache.ord.id, p_action: el.dataset.v, p_reason: why }); toast("Fatto"); refreshOrd(); } catch (e) { fail(e); }
    },
    rgpo: async el => { try { let cost = null; if (el.dataset.v === "accettato") { const c = prompt("Costo concordato con il partner (€), facoltativo"); if (c) cost = toCents(c); }
      await rpc("gift_partner_order", { p_order: cache.ord.id, p_partner: el.dataset.p, p_status: el.dataset.v, p_cost: cost, p_note: null }); toast("Aggiornato"); refreshOrd(); } catch (e) { fail(e); } },
    rgcost: async () => { try { await rpc("gift_order_note", { p_order: cache.ord.id, p: { cost_actual_cents: toCents($("#oc_cost").value) } }); toast("Costo salvato"); } catch (e) { fail(e); } },
    rgonotes: async () => { try { await rpc("gift_order_note", { p_order: cache.ord.id, p: { internal_notes: $("#oc_notes").value } }); toast("Note salvate"); } catch (e) { fail(e); } },
    rgcard: async el => { try { await rpc("gift_order_note", { p_order: cache.ord.id, p: { card_printed: el.checked } }); } catch (e) { fail(e); } },
    rgdrv: () => {},
    rgprint: el => printSheet(el.dataset.v),
    sgday: el => { filt.day = addDays(filt.day, +el.dataset.v); reload(); },
    rgjst: async el => { try { await rpc("gift_order_transition", { p_order: el.dataset.id, p_to: "in_consegna" }); reload(); } catch (e) { fail(e); } },
    rgjatt: async el => { const v = el.dataset.v; let note = null;
      if (v !== "consegnato") { note = await ask("Consegna non riuscita", { label: "Che cosa è successo?", required: 3, okText: "Registra" }); if (!note) return; }
      try { await rpc("gift_delivery_attempt", { p_order: el.dataset.id, p_outcome: v, p_note: note }); toast("Registrato"); reload(); } catch (e) { fail(e); } },
    rgpnew: () => partnerModal(null),
    rgpedit: el => partnerModal((cache.partners || []).find(p => p.id === el.dataset.id)),
    rgonew: () => offerModal(null),
    rgoedit: el => offerModal((cache.offerRows || []).find(o => o.id === el.dataset.id)),
    rgover: async el => { try { ok(await sb.from("offers").update({ last_verified_at: new Date().toISOString() }).eq("id", el.dataset.id)); toast("Segnata come verificata oggi"); reload(); } catch (e) { fail(e); } },
    rgoptnew: el => optModal(null, el.dataset.v || null),
    rgoptedit: el => optModal((cache.allOpts || []).find(x => x.id === el.dataset.id)),
    rgmsg: async el => { try { await rpc("outbox_set", { p_id: el.dataset.id, p_status: el.dataset.v }); reload(); } catch (e) { fail(e); } },
    rgcsv: () => {
      const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [["Data", "Ordine", "Tipo", "Riferimento", "Importo"].map(q).join(";"), ...(cache.pe || []).map(p => [p.at.slice(0, 16).replace("T", " "), p.gift_orders?.code, p.kind, p.reference || p.reason, ((p.kind === "rimborso" ? -1 : 1) * p.amount_cents / 100).toFixed(2).replace(".", ",")].map(q).join(";"))];
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })); a.download = `regali-movimenti-${filt.month || todayRome().slice(0, 7)}.csv`; a.click();
    },
    rgline: el => { readRules(); RC._line = el.dataset.v; $("#spane").innerHTML = rulesForm(); },
    rgzadd: () => { readRules(); RC.zone.push({ comune: "", giorni: [1, 2, 3, 4, 5, 6], consegnaCent: 0, esclusioni: [] }); $("#spane").innerHTML = rulesForm(); },
    rgzdel: el => { readRules(); RC.zone.splice(+el.dataset.i, 1); $("#spane").innerHTML = rulesForm(); },
    rgrsave: async el => {
      readRules();
      if (RC.zone.some(z => !z.comune || !z.giorni.length)) return toast("Ogni comune deve avere un nome e almeno un giorno", 1);
      if (RC.fasce.some(f => !(f.inizio >= 0 && f.inizio <= 23) || !(f.capacita >= 0))) return toast("Controlla ore e capacità delle fasce", 1);
      const line = RC._line;
      if (line !== (S.settings.businessLine || "pet") && !confirm(line === "pet" ? "Tornare alla vetrina del negozio pet?" : "Attivare la vetrina Regali?")) return;
      el.disabled = true;
      try {
        const cur = ok(await sb.from("settings").select("data").eq("id", 1).maybeSingle()).data;
        const rc = { ...RC }; delete rc._line;
        cur.regali = rc; cur.businessLine = line;
        ok(await sb.from("settings").update({ data: cur }).eq("id", 1));
        S.settings = cur; toast("Regole salvate"); setTimeout(() => location.reload(), 600);
      } catch (e) { el.disabled = false; fail(e); }
    }
  };
  /* campi che si aggiornano da soli */
  document.addEventListener("change", async e => {
    const el = e.target;
    if (el.id === "rgday") { filt.day = el.value || todayRome(); reload(); }
    if (el.id === "rgmonth") { filt.month = el.value; reload(); }
    if (el.id === "oc_drv") { try { await rpc("gift_assign_driver", { p_order: cache.ord.id, p_driver: el.value || null }); toast("Autista assegnato"); reload(); } catch (x) { fail(x); } }
  });
  document.addEventListener("input", e => { if (e.target.id === "rgq") { filt.q = e.target.value; clearTimeout(e.target._t); e.target._t = setTimeout(async () => { const pos = e.target.selectionStart; await reload(); const n = $("#rgq"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 300); } });
  return { VIEWS, ACT };
};
