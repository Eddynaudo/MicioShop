import sys, json, time, subprocess, urllib.request
sys.path.insert(0, "..")
from bridge import jwt
S = "/tmp/claude-0/-home-claude/db42261b-f7ea-5a94-9488-841555fb3baa/scratchpad"
SRV = jwt({"role": "service_role", "exp": int(time.time()) + 3600}); ANON = jwt({"role": "anon", "exp": int(time.time()) + 3600})
STAFF = jwt({"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated", "aal": "aal1", "exp": int(time.time()) + 3600})
DRV = jwt({"sub": "00000000-0000-0000-0000-0000000000f2", "role": "authenticated", "aal": "aal1", "exp": int(time.time()) + 3600})
env = f"SUPABASE_URL=http://127.0.0.1:3003 SUPABASE_SERVICE_ROLE_KEY={SRV} SUPABASE_ANON_KEY={ANON} PRINTFUL_TOKEN=pf-finto PRINTFUL_API_URL=http://127.0.0.1:3004"
fn = subprocess.Popen(f"{env} {S}/denoinst/node_modules/.bin/deno run --allow-net --allow-env /home/claude/micioshop/supabase/functions/printful/index.ts", shell=True, stdout=subprocess.DEVNULL, stderr=open("pf.log", "w")); time.sleep(3)
def sql(q): return subprocess.run(["psql", "-h", "/tmp", "-p", "5433", "-U", "postgres", "-d", "micio", "-Atc", q], capture_output=True, text=True).stdout.strip()
def call(body, tok=STAFF, q=""):
    r = urllib.request.Request("http://127.0.0.1:8000/" + q, data=json.dumps(body).encode(), headers={"authorization": "Bearer " + tok if tok else "", "content-type": "application/json", "origin": "https://www.micioshop.com"})
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.loads(x.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
ok = n = 0
def check(name, cond, info=""):
    global ok, n; n += 1; ok += bool(cond); print(("OK   " if cond else "FAIL ") + name, "" if cond else info)
# ordine con foto approvata e pagato
oid = sql("select id from apparel_orders where status = 'ricevuto' and rights_declared_at is not null limit 1")
sql(f"update apparel_orders set payment_status = 'pagato', paid_at = now(), paid_ref = 'TX-F', status = 'pronto_stampa' where id = '{oid}'")
s, r = call({"action": "stato"}, ANON); check("pubblico bloccato", s == 403, (s, r))
s, r = call({"action": "stato"}, DRV); check("autista bloccato", s == 403, (s, r))
s, r = call({"action": "stato"}); check("stato: negozio Printful collegato", s == 200 and r["stores"][0]["name"] == "MicioShop", (s, r))
s, r = call({"action": "catalogo", "product_id": 146}); check("catalogo 146: colori con varianti per taglia", s == 200 and r["colors"][0]["variants"]["M"] == 5531 and "front" in r["product"]["placements"], (s, r))
s, r = call({"action": "stima", "order_id": oid}); check("stima costi salvata", s == 200 and r["costs"]["total"] == "40.00" and sql(f"select printful_costs->>'total' from apparel_orders where id='{oid}'") == "40.00", (s, r))
s, r = call({"action": "conferma", "order_id": oid}); check("conferma senza bozza rifiutata", s == 400, (s, r))
s, r = call({"action": "invia", "order_id": oid}); check("bozza creata su Printful", s == 200 and r["printful_order_id"] == 777001 and sql(f"select status from apparel_orders where id='{oid}'") == "bozza_printful", (s, r))
log = json.loads(urllib.request.urlopen("http://127.0.0.1:3004/__log").read())
sent = [x for x in log if x["u"] == "/orders?confirm=false"][-1]["b"]
check("all'ordine Printful: codice, indirizzo, variante, file firmato (foto privata)", sent["external_id"].startswith("FE") and sent["recipient"]["state_code"] == "GE" and sent["items"][0]["variant_id"] == 5532
      and "object/sign/felpe-clienti/up/" in sent["items"][0]["files"][0]["url"], sent)
s, r = call({"action": "invia", "order_id": oid}); check("seconda bozza impossibile", s == 400, (s, r))
s, r = call({"action": "conferma", "order_id": oid}); check("conferma → in produzione", s == 200 and sql(f"select status from apparel_orders where id='{oid}'") == "in_produzione", (s, r))
code = sql(f"select code from apparel_orders where id='{oid}'")
s, r = call({"type": "package_shipped", "data": {"shipment": {"carrier": "GLS", "tracking_number": "X1", "tracking_url": "https://gls.example/X1"}, "order": {"external_id": code, "status": "fulfilled"}}}, None, "?k=sbagliata")
check("notifica con chiave sbagliata rifiutata", s == 403, (s, r))
import hashlib
key = hashlib.sha256((SRV + "|printful-webhook").encode()).hexdigest()[:32]
s, r = call({"type": "package_shipped", "data": {"shipment": {"carrier": "GLS", "tracking_number": "X1", "tracking_url": "https://gls.example/X1"}, "order": {"external_id": code, "status": "fulfilled"}}}, None, "?k=" + key)
check("notifica spedizione → spedito con tracciamento", s == 200 and sql(f"select status || '|' || tracking_url from apparel_orders where id='{oid}'") == "spedito|https://gls.example/X1", (s, r))
s, r = call({"action": "webhook_setup"}); log = json.loads(urllib.request.urlopen("http://127.0.0.1:3004/__log").read())
check("registrazione notifiche con chiave", s == 200 and ("k=" + key) in [x for x in log if x["u"] == "/webhooks"][-1]["b"]["url"], (s, r))
code2 = sql("""select public.felpe_order_create('{"name":"Non Pagante","email":"np@example.com","phone":"3331231234","address1":"Via 2","city":"Lavagna","zip":"16033","province":"GE","accept_terms":true,"accept_privacy":true,"items":[{"model_id":"30000000-0000-0000-0000-000000000001","design_id":"40000000-0000-0000-0000-000000000001","color":"Nero","size":"S","qty":1}]}')->>'code'""")
oid2 = sql(f"select id from apparel_orders where code = '{code2}'")
s, r = call({"action": "invia", "order_id": oid2}); check("non pagato: niente stampa", s == 400 and "pagato" in r["error"], (s, r))
print(f"RISULTATO: {ok}/{n}"); fn.terminate()
