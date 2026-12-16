#!/usr/bin/env python3
"""Prototype of the companion's awards cache: Wikidata rows -> ready-to-show pt-BR text per title.
Input: awards.json from awards.py ({imdb: {tt: name}, raw: [bindings]}) + a map imdb->(type,tmdb).
Output: {"movie:680": {card, short, badge, line1, line2, headline, wins, noms, groups:[...]}}"""
import json, re, sys
from collections import defaultdict

FAMS = [  # (key, display, regex on label (pt or en), prestige)
    ('oscar', 'Oscar', r'\b(Oscar|Óscar|Academy Award)', 100),
    ('palma', 'Palma de Ouro', r'(Palma de Ouro|Palme d.Or)', 95),
    ('cannes', 'Cannes', r'(Cannes)', 70),
    ('leao', 'Leão de Ouro', r'(Leão de Ouro|Golden Lion)', 85),
    ('veneza', 'Veneza', r'(Veneza|Venice|Leão de Prata|Silver Lion)', 65),
    ('urso', 'Urso de Ouro', r'(Urso de Ouro|Golden Bear)', 84),
    ('berlim', 'Berlim', r'(Berlim|Berlin|Urso de Prata|Silver Bear)', 64),
    ('emmy', 'Emmy', r'\bEmmy', 90),
    ('globo', 'Globo de Ouro', r'(Globo de Ouro|Golden Globe)', 80),
    ('bafta', 'BAFTA', r'(BAFTA|British Academy)', 75),
]
CEREMONY = {'oscar': 'Oscar', 'palma': 'Festival de Cannes', 'cannes': 'Festival de Cannes', 'leao': 'Festival de Veneza',
            'veneza': 'Festival de Veneza', 'urso': 'Festival de Berlim', 'berlim': 'Festival de Berlim',
            'emmy': 'Emmy', 'globo': 'Globo de Ouro', 'bafta': 'BAFTA'}
TOP = [r'(melhor filme|best picture)', r'(melhor série|best (drama|comedy|limited) series|outstanding (drama|comedy|limited))']

def family(label):
    for k, disp, rx, p in FAMS:
        if re.search(rx, label, re.I): return k, disp, p
    return None

def category(label, fam):
    l = label
    l = re.sub(r'^(Oscar|Óscar|Prêmio Emmy( do Primetime)?|Emmy( Award)?|Prêmio Globo de Ouro|Globo de Ouro|BAFTA|Prêmio BAFTA)\s*(de|da|do|para|for)?\s*', '', l, flags=re.I)
    l = re.sub(r'^Academy Award for ', '', l, flags=re.I)
    l = re.sub(r'^(Golden Globe Award|Primetime Emmy Award|BAFTA Award) for ', '', l, flags=re.I)
    l = l.strip(' -–')
    if fam in ('palma', 'leao', 'urso'): return {'palma': 'Palma de Ouro', 'leao': 'Leão de Ouro', 'urso': 'Urso de Ouro'}[fam]
    return (l[:1].upper() + l[1:]) if l else label

def build(aw, types):
    by = defaultdict(lambda: defaultdict(dict))  # imdb -> (fam,year) -> cat -> won
    for b in aw['raw']:
        imdb = b['imdb']['value']; lab = b.get('awardLabel', {}).get('value', '')
        if re.fullmatch(r'Q\d+', lab): continue
        f = family(lab)
        if not f: continue
        won = b['won']['value'] == 'true'
        yr = int(b['when']['value'][:4]) if 'when' in b else None
        cat = category(lab, f[0])
        cur = by[imdb][(f[0], yr)]
        cur[cat] = cur.get(cat, False) or won
    out = {}
    for imdb, groups in by.items():
        t = types.get(imdb)
        if not t: continue
        series = t[0] == 'tv'
        fams = defaultdict(lambda: {'w': [], 'n': []})
        gl = []
        for (fk, yr), cats in groups.items():
            for c, w in cats.items(): fams[fk]['w' if w else 'n'].append(c)
            gl.append({'fam': fk, 'ceremony': CEREMONY[fk], 'year': yr,
                       'awards': sorted([{'name': c, 'won': w} for c, w in cats.items()], key=lambda a: (not a['won'], a['name']))})
        prest = {k: p for k, _, _, p in FAMS}
        disp = {k: d for k, d, _, _ in FAMS}
        wins = sum(len(v['w']) for v in fams.values()); noms = sum(len(v['n']) + len(v['w']) for v in fams.values())
        def top(cats): return any(re.search(rx, c, re.I) for rx in TOP for c in cats)
        ranked = sorted(fams.items(), key=lambda kv: (-(len(kv[1]['w']) > 0), -prest[kv[0]] - (20 if top(kv[1]['w']) else 0)))
        # card line: best two families, wins first
        parts = []
        for fk, v in ranked:
            if len(parts) == 2: break
            if v['w']:
                if fk in ('palma', 'leao', 'urso'): parts.append(disp[fk])
                elif fk in ('cannes', 'veneza', 'berlim'): parts.append(f'Premiado em {disp[fk]}')
                else:
                    n = len(v['w']); g = 'Vencedora' if series else 'Vencedor'
                    parts.append(f'{g} do {disp[fk]}' if n == 1 else f'{n} {disp[fk]}s' if fk not in ('bafta',) else f'{n} BAFTAs')
            elif not parts or not any(fams[k]['w'] for k, _ in ranked):
                n = len(v['n']); g = 'Indicada' if series else 'Indicado'
                parts.append(f'{g} ao {disp[fk]}' if n == 1 else f'{n} indicações ao {disp[fk]}')
        if not parts: continue
        card = ' · '.join(parts)
        # drawer lines
        ow = fams.get('oscar') or fams.get('emmy')
        main = 'oscar' if 'oscar' in fams else ('emmy' if 'emmy' in fams else ranked[0][0])
        mv = fams[main]
        line1_bits = []
        if mv['w']:
            n = len(mv['w']); line1_bits.append(f'Venceu {n} {disp[main]}' + ('s' if n > 1 and main != 'bafta' else ''))
        others_w = [disp[k] if k in ('palma', 'leao', 'urso') else f'{len(v["w"])} {disp[k]}' for k, v in ranked if k != main and v['w']]
        if others_w: line1_bits.append(others_w[0] if len(others_w) == 1 else f'{others_w[0]} e mais {len(others_w)-1} premiações')
        if line1_bits: line1 = (' e '.join(line1_bits[:2])).replace('Venceu ', 'Venceu ', 1)
        else:
            n = len(mv['n']); line1 = f'{n} indicaç{"ões" if n > 1 else "ão"} ao {disp[main]}'
        if line1.startswith(tuple(f'{i} ' for i in range(1, 100))) and not line1.startswith('Venceu'):
            pass
        l2 = []
        if mv['w']: l2.append(', '.join(mv['w'][:3]) + ('…' if len(mv['w']) > 3 else ''))
        tn = len(mv['n']) + len(mv['w'])
        if mv['w'] and tn > len(mv['w']): l2.append(f'{tn} indicações ao {disp[main]}' + (', incluindo ' + next(c for c in mv['n'] if re.search(TOP[1 if series else 0], c, re.I)) if any(re.search(TOP[1 if series else 0], c, re.I) for c in mv['n']) else ''))
        headline = card
        gl.sort(key=lambda g: (-prest[g['fam']], -(g['year'] or 0)))
        out[f'{t[0]}:{t[1]}'] = {'card': card, 'short': parts[0], 'badge': parts[0], 'line1': line1, 'line2': ' · '.join(l2),
                                 'headline': headline, 'wins': wins, 'noms': noms, 'groups': gl}
    return out

if __name__ == '__main__':
    aw = json.load(open(sys.argv[1])); types = json.load(open(sys.argv[2]))
    res = build(aw, types)
    json.dump(res, open(sys.argv[3], 'w'), ensure_ascii=False)
    print(len(res), 'titles with awards')
    for k, v in list(res.items())[:15]: print(k, '|', v['card'], '|', v['line1'], '|', v['line2'])
