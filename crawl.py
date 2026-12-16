#!/usr/bin/env python3
"""Read-only recorder of real Jellyfin/Moonbase responses for the Moonfin UI harness.
Usage: JF=http://100.74.107.90:8096 JF_TOKEN=... JF_UID=... python3 crawl.py seeds.txt out/
- Never writes to the server: GET only (POST lines in seeds are skipped).
- One request at a time with a short pause, and it waits while anyone is playing something.
- Saves JSON under out/fx/, Jellyfin images under out/fx/, TMDB CDN images under out/tmdb/.
The token is read from the environment and never printed or saved."""
import sys, os, re, json, time, hashlib, urllib.request, urllib.parse
JF = os.environ['JF'].rstrip('/'); TOK = os.environ['JF_TOKEN']; UID = os.environ['JF_UID']
seeds, out = sys.argv[1], sys.argv[2]
os.makedirs(out + '/fx', exist_ok=True); os.makedirs(out + '/tmdb', exist_ok=True)
H = {'Authorization': f'MediaBrowser Client="Moonfin", Device="harness", DeviceId="harness-premios", Version="1.0", Token="{TOK}"'}
def key(m, p):
    s = re.sub(r'[^A-Za-z0-9]+', '_', m + ' ' + p)
    return s if len(s) <= 120 else s[:100] + '_' + hashlib.md5(s.encode()).hexdigest()[:12]
def get(url, hdr=True, timeout=60):
    r = urllib.request.Request(url, headers=H if hdr else {'User-Agent': 'Mozilla/5.0'})
    t = time.time()
    with urllib.request.urlopen(r, timeout=timeout) as x:
        b = x.read(); return b, x.headers.get('Content-Type', ''), time.time() - t
def busy():
    try:
        s = json.loads(get(JF + '/Sessions?ActiveWithinSeconds=120')[0])
        return any(x.get('NowPlayingItem') for x in s)
    except Exception: return False
stats = []
def fetch_path(pq):
    p = pq.replace('{uid}', UID)
    path = p.split('?')[0]
    for _ in range(60):
        if not busy(): break
        print('someone is watching, waiting 60 s'); time.sleep(60)
    try: b, ct, dt = get(JF + p)
    except Exception as e: print('ERR', p[:120], e); return None
    stats.append({'path': p[:200], 'bytes': len(b), 'ms': round(dt * 1000)})
    ext = '.json' if 'json' in ct or b[:1] in (b'{', b'[') else ('.png' if 'png' in ct else '.jpg')
    open(f'{out}/fx/{key("GET", p)}{ext}', 'wb').write(b)
    pk = f'{out}/fx/{key("GET", path)}{ext}'
    if '?' in p and (ext != '.json' or not os.path.exists(pk)): open(pk, 'wb').write(b)
    time.sleep(0.15)
    return json.loads(b) if ext == '.json' else None
def items_of(d):
    if isinstance(d, list): return [x for x in d if isinstance(x, dict)]
    if isinstance(d, dict):
        r = [d] if 'Id' in d and 'Type' in d else []
        for k in ('Items', 'items', 'results', 'Results'):
            if isinstance(d.get(k), list): r += [x for x in d[k] if isinstance(x, dict)]
        return r
    return []
TM = set()
def scan_tmdb(o):
    if isinstance(o, dict): [scan_tmdb(v) for v in o.values()]
    elif isinstance(o, list): [scan_tmdb(v) for v in o]
    elif isinstance(o, str):
        m = re.search(r'image\.tmdb\.org/t/p/[^/]+/([A-Za-z0-9_]+\.(?:jpg|png|svg))', o)
        if m: TM.add(m.group(1))
        elif re.fullmatch(r'/[A-Za-z0-9_]{20,}\.(jpg|png|svg)', o): TM.add(o[1:])
queue = [l.strip() for l in open(seeds) if l.strip() and not l.startswith('#')]
seen, imgs, ids = set(), set(), set()
while queue:
    q = queue.pop(0)
    if q.startswith('POST ') or q in seen: continue
    seen.add(q); d = fetch_path(q)
    if d is None: continue
    scan_tmdb(d)
    for it in items_of(d):
        i = it.get('Id')
        if not i: continue
        ids.add(i)
        for t in (it.get('ImageTags') or {}): imgs.add((i, t))
        if it.get('BackdropImageTags'): imgs.add((i, 'Backdrop'))
        for k, t in (('SeriesId', 'Primary'), ('ParentBackdropItemId', 'Backdrop'), ('ParentLogoItemId', 'Logo'), ('ParentThumbItemId', 'Thumb'), ('SeriesId', 'Logo'), ('SeriesId', 'Backdrop')):
            if it.get(k): imgs.add((it[k], t))
for i, t in sorted(imgs)[:900]:
    for sfx in ([t, t + '/0'] if t == 'Backdrop' else [t]):
        fetch_path(f'/Items/{i}/Images/{sfx}?maxWidth=800&quality=80')
for f in sorted(TM)[:500]:
    if os.path.exists(f'{out}/tmdb/{f}'): continue
    try:
        b, ct, dt = get(f'https://image.tmdb.org/t/p/w780/{f}', hdr=False); open(f'{out}/tmdb/{f}', 'wb').write(b); time.sleep(0.05)
    except Exception as e: print('tmdb ERR', f, e)
json.dump({'ids': sorted(ids)}, open(f'{out}/ids.json', 'w'))
json.dump(stats, open(f'{out}/stats-{int(time.time())}.json', 'w'))
print('done', len(seen), 'json', len(imgs), 'images', len(TM), 'tmdb')
