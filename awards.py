#!/usr/bin/env python3
"""Awards (won/nominated, with ceremony year and category) for the IMDb ids of the recorded items,
from Wikidata in ONE query. Usage: python3 awards.py out/  (reads out/fx/*.json, writes out/awards.json)"""
import sys, os, json, glob, time, urllib.request, urllib.parse, re
out = sys.argv[1]; imdb = {}
for f in glob.glob(out + '/fx/*.json'):
    try: d = json.load(open(f))
    except Exception: continue
    def walk(o):
        if isinstance(o, dict):
            pid = (o.get('ProviderIds') or {}).get('Imdb') if isinstance(o.get('ProviderIds'), dict) else None
            if pid and re.fullmatch(r'tt\d+', pid): imdb[pid] = o.get('Name')
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(d)
print('imdb ids', len(imdb))
FAM = {'Q19020': 'Oscar', 'Q1011547': 'Globo de Ouro', 'Q732997': 'BAFTA', 'Q123737': 'Emmy', 'Q42369': 'Cannes', 'Q49024': 'Veneza', 'Q130871': 'Berlim'}
vals = ' '.join('"%s"' % i for i in imdb)
q = """SELECT ?imdb ?award ?awardLabel ?won ?when ?fam WHERE {
 VALUES ?imdb { %s } ?w wdt:P345 ?imdb .
 { ?w p:P166 ?st . ?st ps:P166 ?award . BIND(true AS ?won) } UNION { ?w p:P1411 ?st . ?st ps:P1411 ?award . BIND(false AS ?won) }
 OPTIONAL { ?st pq:P585 ?when } OPTIONAL { ?award wdt:P361|wdt:P31 ?fam }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "pt-br,pt,en". } }""" % vals
url = 'https://query.wikidata.org/sparql?' + urllib.parse.urlencode({'query': q, 'format': 'json'})
t = time.time()
r = urllib.request.Request(url, headers={'Accept': 'application/sparql-results+json', 'User-Agent': 'homelab-premios-harness/1.0 (personal media server)'})
res = json.loads(urllib.request.urlopen(r, timeout=120).read())
print('wikidata s', round(time.time() - t, 1), 'rows', len(res['results']['bindings']))
json.dump({'imdb': imdb, 'raw': res['results']['bindings']}, open(out + '/awards.json', 'w'), ensure_ascii=False)
