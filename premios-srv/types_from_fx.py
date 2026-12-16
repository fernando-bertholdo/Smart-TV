#!/usr/bin/env python3
"""imdb -> [type, tmdb] from the recorded Jellyfin JSON (out/fx). Usage: types_from_fx.py out > types.json"""
import sys, json, glob
t = {}
def walk(o):
    if isinstance(o, dict):
        p = o.get('ProviderIds') if isinstance(o.get('ProviderIds'), dict) else None
        if p and p.get('Imdb') and p.get('Tmdb') and o.get('Type') in ('Movie', 'Series'):
            t[p['Imdb']] = ['tv' if o['Type'] == 'Series' else 'movie', p['Tmdb']]
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
for f in glob.glob(sys.argv[1] + '/fx/*.json'):
    try: walk(json.load(open(f)))
    except Exception: pass
json.dump(t, sys.stdout)
