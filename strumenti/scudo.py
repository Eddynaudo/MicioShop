#!/usr/bin/env python3
"""Scudo del sito: scrive in ogni pagina le regole del browser (Content-Security-Policy).

Con queste regole il browser esegue solo il codice del sito (e dei servizi elencati qui sotto):
se qualcuno riuscisse a infilare codice estraneo in una pagina, il browser non lo fa partire.
In più: niente plugin, niente <base> estranei, moduli solo verso il sito, pagina non incorniciabile.

Uso:  python3 strumenti/scudo.py [cartella]      (cartella = dove stanno le pagine; di norma «.»)
Va rilanciato ogni volta che cambia uno <script> scritto dentro una pagina: la pubblicazione lo fa da sola.
"""
import base64, hashlib, json, os, re, sys

RADICE = sys.argv[1] if len(sys.argv) > 1 else '.'
CONF = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'scudo.json')))
SCRIPT = re.compile(r'<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>', re.S | re.I)
META = re.compile(r'\n?<meta http-equiv="Content-Security-Policy"[^>]*>', re.I)
KILLER = '<script id="frame-killer">if(window.top!==window.self){try{window.top.location=window.self.location}catch(e){document.documentElement.style.display="none"}}</script>'

def regole(html, extra):
    imp = []
    for attr, corpo in SCRIPT.findall(html):
        if 'ld+json' in attr: continue
        h = "'sha256-" + base64.b64encode(hashlib.sha256(corpo.encode('utf-8')).digest()).decode() + "'"
        if h not in imp: imp.append(h)
    e = lambda k: ' '.join(CONF.get(k, []) + extra.get(k, []))
    return '; '.join(x.strip() for x in [
        "default-src 'self'",
        "script-src 'self' " + ' '.join(imp) + ' ' + e('script'),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data:",
        "connect-src 'self' " + e('connect'),
        "frame-src 'self' blob: data: " + e('frame'),
        "media-src 'self' blob: data: " + e('media'),
        "worker-src 'self' blob:", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
    ])

fatte = 0
for cartella, sotto, files in os.walk(RADICE):
    sotto[:] = [d for d in sotto if d not in ('.git', 'node_modules', 'supabase', 'docs', '_site') or (d == '_site' and cartella != RADICE)]
    for f in files:
        if not f.endswith('.html') or f.startswith('google'): continue
        p = os.path.join(cartella, f); rel = os.path.relpath(p, RADICE).replace(os.sep, '/')
        html = open(p, encoding='utf-8').read()
        if '<head' not in html.lower(): continue
        html = META.sub('', html)
        if 'frame-killer' not in html and rel not in CONF.get('senza_killer', []):
            html = re.sub(r'(<meta charset="?utf-8"?>)', lambda m: m.group(1) + '\n' + KILLER, html, count=1, flags=re.I)
        if 'name="referrer"' not in html:
            html = re.sub(r'(<meta charset="?utf-8"?>)', lambda m: m.group(1) + '\n<meta name="referrer" content="strict-origin-when-cross-origin">', html, count=1, flags=re.I)
        meta = '<meta http-equiv="Content-Security-Policy" content="' + regole(html, CONF.get('pagine', {}).get(rel, {})) + '">'
        nuovo, n = re.subn(r'(<meta charset="?utf-8"?>)', lambda m: m.group(1) + '\n' + meta, html, count=1, flags=re.I)
        if not n: print('SALTATA (manca <meta charset>):', rel); continue
        if nuovo != open(p, encoding='utf-8').read(): open(p, 'w', encoding='utf-8').write(nuovo)
        fatte += 1
print('Scudo scritto in', fatte, 'pagine')
