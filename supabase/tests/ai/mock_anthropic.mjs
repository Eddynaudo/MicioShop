// finto Anthropic + proxy /rest/v1 -> PostgREST
import http from "node:http";
const last = [];
http.createServer((q, s) => { let b = ""; q.on("data", c => b += c); q.on("end", () => {
  const j = JSON.parse(b || "{}"); last.push(j); const sys = j.system || "", u = j.messages?.[0]?.content || "";
  if (q.url === "/last") { s.end(JSON.stringify(last.slice(-1)[0] || {})); return; }
  if (!q.headers["x-api-key"]) { s.writeHead(401); s.end("{}"); return; }
  let out;
  if (sys.includes("biglietto")) out = { options: ["Buon compleanno, Anna: che sia un anno pieno di cose belle.", "Tanti auguri! Un piccolo pensiero per una persona grande.", "x"] };
  else if (sys.includes("ricava le preferenze")) out = { categories: ["fiori", "inventata"], colors: ["rosa"], styles: ["romantico", "boh"], avoid: ["alcol"], avoid_categories: [], personalizzato: false, summary: "Ama i fiori rosa" };
  else if (sys.includes("Proponi 4 idee")) out = { ideas: [
    { title: "Kit colazione lenta", description: "Tazza artigianale, biscotti della pasticceria e un vasetto di miele del Tigullio.", why: "Ama le colazioni della domenica", category: "dolci", partner: "Negozio inventato" },
    { title: "Piantina e vaso dipinto", description: "Una pianta grassa in un vaso dipinto a mano nei toni del rosa antico.", why: "Adora le piante e il rosa", category: "fiori", partner: "" },
    { title: "", description: "senza titolo" }, { title: "Cesto relax", description: "Candela, tisane e plaid leggero.", why: "Per staccare dopo i turni", category: "inventata" }] };
  else if (sys.includes("Ordinale")) { const ids = [...u.matchAll(/id=([0-9a-f-]{36})/g)].map(m => m[1]); out = { ranking: [{ id: "00000000-dead-beef-0000-000000000000", reason: "inventata" }, ...ids.reverse().map(id => ({ id, reason: "Perfetta per lei: " + id.slice(0, 4) }))] }; }
  else if (sys.includes("Aiuti lo staff")) { const ids = [...u.matchAll(/id=([0-9a-f-]{36})/g)].map(m => m[1]); out = { summary: "Cliente vuole fiori.", offers: [{ id: "fake", reason: "no" }, ...(ids[0] ? [{ id: ids[0], reason: "nel budget" }] : [])], idea: "Pianta in vaso", questions: ["Colore preferito?"] }; }
  else if (sys.includes("WhatsApp")) out = { text: "Ciao! Ecco la proposta: {LINK} — MicioShop" };
  s.writeHead(200, { "content-type": "application/json" });
  const content = j.tools ? [{ type: "tool_use", id: "t1", name: j.tool_choice?.name, input: out }] : [{ type: "text", text: "Ecco: " + JSON.stringify(out) }];
  if (!j.tools?.[0]?.input_schema?.properties) { s.end(JSON.stringify({ content: [{ type: "text", text: "senza schema" }], stop_reason: "end_turn" })); return; }
  s.end(JSON.stringify({ content, stop_reason: "tool_use", usage: { input_tokens: 120, output_tokens: 40 } }));
}); }).listen(3002);
http.createServer((q, s) => { const path = q.url.replace(/^\/rest\/v1/, ""); let b = []; q.on("data", c => b.push(c)); q.on("end", async () => {
  const h = { ...q.headers }; delete h.host; delete h["content-length"];
  const r = await fetch("http://127.0.0.1:3001" + path, { method: q.method, headers: h, body: q.method === "GET" ? undefined : Buffer.concat(b) });
  s.writeHead(r.status, { "content-type": "application/json" }); s.end(await r.text());
}); }).listen(3003);
