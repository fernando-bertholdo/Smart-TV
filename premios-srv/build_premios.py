#!/usr/bin/env python3
"""Prototype of the companion's awards cache: Wikidata rows -> ready-to-show pt-BR text per title.
Usage: build_premios.py awards.json types.json premios.json
Entry: {card, short, line1, line2, wins, noms, groups:[{ceremony, year, awards:[{name, won}]}]}"""
import json, re, sys
from collections import defaultdict, OrderedDict

# key, singular, plural, regex, prestige
FAMS = [
    ('oscar', 'Oscar', 'Oscars', r'\b(Oscar|Óscar|Academy Award)', 100),
    ('emmy', 'Emmy', 'Emmys', r'\bEmmy', 98),
    ('palma', 'Palma de Ouro', None, r'(Palma de Ouro|Palme d.Or)', 95),
    ('leao', 'Leão de Ouro', None, r'(Leão de Ouro|Golden Lion)', 90),
    ('urso', 'Urso de Ouro', None, r'(Urso de Ouro|Golden Bear)', 89),
    ('globo', 'Globo de Ouro', 'Globos de Ouro', r'(Globo de Ouro|Golden Globe)', 80),
    ('bafta', 'BAFTA', 'BAFTAs', r'(BAFTA|British Academy)', 75),
    ('cannes', 'prêmio em Cannes', 'prêmios em Cannes', r'(Cannes)', 70),
    ('veneza', 'prêmio em Veneza', 'prêmios em Veneza', r'(Veneza|Venice|Leão de Prata|Silver Lion)', 65),
    ('berlim', 'prêmio em Berlim', 'prêmios em Berlim', r'(Berlim|Berlin|Urso de Prata|Silver Bear)', 64),
]
F = {k: (s, p, pr) for k, s, p, _, pr in FAMS}
CEREMONY = {'oscar': 'Oscar', 'emmy': 'Emmy', 'palma': 'Festival de Cannes', 'cannes': 'Festival de Cannes',
            'leao': 'Festival de Veneza', 'veneza': 'Festival de Veneza', 'urso': 'Festival de Berlim',
            'berlim': 'Festival de Berlim', 'globo': 'Globo de Ouro', 'bafta': 'BAFTA'}
EN = {  # common English labels Wikidata still has for Emmy/Globe/BAFTA categories
    r'outstanding drama series': 'Melhor Série Dramática', r'outstanding comedy series': 'Melhor Série de Comédia',
    r'outstanding limited( or anthology)? series': 'Melhor Minissérie', r'outstanding directing': 'Direção',
    r'outstanding writing': 'Roteiro', r'outstanding lead actor': 'Ator', r'outstanding lead actress': 'Atriz',
    r'outstanding supporting actor': 'Ator Coadjuvante', r'outstanding supporting actress': 'Atriz Coadjuvante',
    r'outstanding guest actor': 'Ator Convidado', r'outstanding guest actress': 'Atriz Convidada',
    r'main title design': 'Abertura', r'visual effects': 'Efeitos Visuais', r'sound editing': 'Edição de Som',
    r'sound mixing': 'Mixagem de Som', r'cinematography': 'Fotografia', r'casting': 'Elenco', r'music': 'Música',
    r'special achievement': 'Prêmio Especial', r'production design|art direction': 'Design de Produção',
}
PT = {'melhor diretor': 'Direção', 'melhor direção': 'Direção', 'melhor filme estrangeiro': 'Filme Internacional',
      'melhor filme internacional': 'Filme Internacional', 'melhor edição': 'Montagem', 'melhor montagem': 'Montagem',
      'melhor direção de arte': 'Design de Produção', 'melhores efeitos visuais': 'Efeitos Visuais',
      'melhor maquiagem e penteados': 'Maquiagem e Penteado', 'melhor filme de animação': 'Animação',
      'melhor roteiro original': 'Roteiro Original', 'melhor roteiro adaptado': 'Roteiro Adaptado',
      'melhor fotografia': 'Fotografia', 'melhor trilha sonora': 'Trilha Sonora', 'melhor canção original': 'Canção Original',
      'melhor figurino': 'Figurino', 'melhor som': 'Som', 'melhor ator': 'Ator', 'melhor atriz': 'Atriz',
      'melhor ator coadjuvante': 'Ator Coadjuvante', 'melhor atriz coadjuvante': 'Atriz Coadjuvante'}

def family(label):
    for k, s, p, rx, pr in FAMS:
        if re.search(rx, label, re.I): return k
    return None

def tidy(s):
    s = s.strip(' -–,')
    small = {'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'a', 'o'}
    words = s.split()
    return ' '.join(w if (i and w.lower() in small) else (w[:1].upper() + w[1:]) for i, w in enumerate(words))

def category(label, fam):
    if fam in ('palma', 'leao', 'urso'): return F[fam][0]
    l = label
    low = l.lower()
    for rx, pt in EN.items():
        if re.search(rx, low) and re.search(r'outstanding|award for|special|design|effects|editing|mixing|cinematography|casting|music', low):
            suffix = ''
            if 'drama' in low and 'series' not in rx: suffix = ' (Drama)'
            elif 'comedy' in low and 'series' not in rx: suffix = ' (Comédia)'
            elif 'limited' in low and 'series' not in rx: suffix = ' (Minissérie)'
            return pt + suffix
    l = re.sub(r'^(Oscar|Óscar|Academy Award|Prêmio|Premiad[oa]s com o|Primetime( Emmy Award)?|Emmy( Internacional| Award)?|Globo de Ouro|Golden Globe Award|BAFTA( Award)?)\b\s*', '', l, flags=re.I)
    l = re.sub(r'^(Emmy|Primetime)\s*', '', l, flags=re.I)
    l = re.sub(r'^(de|da|do|para|for)\s+', '', l, flags=re.I)
    l = re.sub(r'secundári([oa])', r'coadjuvante', l, flags=re.I)
    l = re.sub(r'\bnuma\b', 'em', l, flags=re.I)
    low = l.lower().strip()
    if low in PT: return PT[low]
    m = re.match(r'(melhor .+?) em (série|minissérie)(?: de)? (dramática|de comédia|comédia|limitada)', low)
    if m:
        what = m.group(1); kind = m.group(3)
        tag = {'dramática': 'Drama', 'de comédia': 'Comédia', 'comédia': 'Comédia', 'limitada': 'Minissérie'}[kind]
        what = re.sub(r'^melhor ', '', what)
        return f'{tidy(what)} ({tag})'
    m = re.match(r'melhor (série|minissérie)( de)? ?(dramática|comédia|limitada)?', low)
    if m: return tidy(low)
    if low.startswith('internacional de melhor série'): return 'Emmy Internacional: ' + tidy(low.split('de ', 1)[1])
    if re.search(r'[a-z]', low) and not re.search(r'[áéíóúãõç]|melhor', low) and re.search(r'\b(the|for|of|and|award)\b', low):
        return None  # untranslated English we can't map
    return tidy(re.sub(r'^melhor ', 'Melhor ', l)) if low.startswith('melhor ') else tidy(l)

TOP_RX = r'^(Melhor Filme|Melhor Série Dramática|Melhor Série de Comédia|Melhor Minissérie)$'
RANK = [TOP_RX, r'^Direção', r'^(Ator|Atriz)( \(|$)', r'^Roteiro', r'^(Ator|Atriz) Coadjuvante', r'^Filme Internacional|^Animação']
def cat_rank(c):
    for i, rx in enumerate(RANK):
        if re.search(rx, c): return i
    return 9

def plural(fk, n):
    s, p, _ = F[fk]
    return s if n == 1 or not p else p

def join_pt(xs):
    return xs[0] if len(xs) == 1 else ', '.join(xs[:-1]) + ' e ' + xs[-1]

def build(aw, types):
    by = defaultdict(lambda: defaultdict(dict))
    for b in aw['raw']:
        imdb = b['imdb']['value']; lab = b.get('awardLabel', {}).get('value', '')
        if re.fullmatch(r'Q\d+', lab): continue
        fk = family(lab)
        if not fk: continue
        won = b['won']['value'] == 'true'
        yr = int(b['when']['value'][:4]) if 'when' in b else None
        cat = category(lab, fk) or '(outra categoria)'
        cur = by[imdb][(fk, yr)]
        cur[cat] = cur.get(cat, False) or won
    out = {}
    for imdb, groups in by.items():
        t = types.get(imdb)
        if not t: continue
        series = t[0] == 'tv'
        g_m, g_f = ('Vencedora', 'Indicada') if series else ('Vencedor', 'Indicado')
        fams = defaultdict(lambda: {'w': OrderedDict(), 'n': OrderedDict()})
        gl = []
        for (fk, yr), cats in groups.items():
            for c, w in cats.items():
                d = fams[fk]['w' if w else 'n']; d[c] = d.get(c, 0) + 1
            gl.append({'ceremony': CEREMONY[fk], 'year': yr, 'awards': sorted(
                [{'name': c, 'won': w} for c, w in cats.items() if c != '(outra categoria)'], key=lambda a: (not a['won'], cat_rank(a['name']), a['name']))})
        nw = {k: sum(v['w'].values()) for k, v in fams.items()}
        nn = {k: sum(v['n'].values()) + nw[k] for k, v in fams.items()}
        main = max(fams, key=lambda k: (nw[k] > 0 and F[k][2] >= 95, F[k][2] if nw[k] or k in ('oscar', 'emmy') else 0, nw[k]))
        festival_win = next((k for k in ('palma', 'leao', 'urso') if nw.get(k)), None)
        # card: one phrase, plus a festival top prize when there is one
        if nw[main]:
            card = f'{g_m} do {F[main][0]}' if nw[main] == 1 else f'{g_m} de {nw[main]} {plural(main, nw[main])}'
            if main in ('palma', 'leao', 'urso'): card = f'{g_m} {"da" if main == "palma" else "do"} {F[main][0]}'
        else:
            card = f'{g_f} ao {F[main][0]}' if nn[main] == 1 else f'{g_f} a {nn[main]} {plural(main, nn[main])}'
        if festival_win and festival_win != main: card += f' · {F[festival_win][0]}'
        short = card.split(' · ')[0]
        # seal: small caps line, the award in gold, and the best won category (or festival prize) under it
        if nw[main]:
            seal_top = (g_m + (' DE' if nw[main] > 1 else (' DA' if main == 'palma' else ' DO'))).upper()
            seal_main = f'{nw[main]} {plural(main, nw[main])}' if nw[main] > 1 else F[main][0]
        else:
            seal_top = (g_f + (' A' if nn[main] > 1 else ' AO')).upper()
            seal_main = f'{nn[main]} {plural(main, nn[main])}' if nn[main] > 1 else F[main][0]
        best_won = next((c for c in fams[main]['w'] if re.search(TOP_RX, c)), None)
        seal_sub = (best_won or (F[festival_win][0] if festival_win and festival_win != main else '')).upper()
        # drawer line 1: what it won; line 2: the top categories and the nominations
        wins_txt = []
        if nw[main]: wins_txt.append(f'{nw[main]} {plural(main, nw[main])}')
        if festival_win and festival_win != main: wins_txt.append(f'a {F[festival_win][0]}' if festival_win == 'palma' else f'o {F[festival_win][0]}')
        others = [k for k in fams if k not in (main, festival_win) and nw[k] and k in ('globo', 'bafta', 'emmy', 'oscar')]
        if wins_txt:
            line1 = 'Venceu ' + join_pt(wins_txt + [f'{nw[k]} {plural(k, nw[k])}' for k in others][:max(0, 3 - len(wins_txt))])
        else:
            line1 = f'{nn[main]} {"indicação" if nn[main] == 1 else "indicações"} ao {F[main][0]}'
        cats_w = sorted(fams[main]['w'], key=cat_rank)
        cats_w = [c for c in cats_w if c != '(outra categoria)']
        bits = []
        if cats_w: bits.append(join_pt(cats_w[:3]) + (f' e mais {len(cats_w) - 3}' if len(cats_w) > 3 else ''))
        if not nw[main]:
            cats_n = [c for c in sorted(fams[main]['n'], key=cat_rank) if c != '(outra categoria)']
            if cats_n: bits.append(join_pt(cats_n[:3]) + (f' e mais {len(cats_n) - 3}' if len(cats_n) > 3 else ''))
        elif nn[main] > nw[main]:
            top_nom = next((c for c in fams[main]['n'] if re.search(TOP_RX, c)), None)
            nb = f'{nn[main]} indicações ao {F[main][0]}'
            if top_nom and top_nom not in fams[main]['w']: nb += f', incluindo {top_nom}'
            bits.append(nb)
        line2 = ' · '.join(bits)
        gl = [g for g in gl if g['awards']]
        gl.sort(key=lambda g: (-F[[k for k, v in CEREMONY.items() if v == g['ceremony']][0]][2], -(g['year'] or 0)))
        out[f'{t[0]}:{t[1]}'] = {'card': card, 'short': short, 'seal': {'top': seal_top, 'main': seal_main, 'sub': seal_sub},
                                 'icon': ({'kind': main, 'won': nw[main] > 0, 'n': nw[main] or nn[main]} if main in ('oscar', 'emmy') else None), 'badge': short, 'line1': line1, 'line2': line2,
                                 'wins': sum(nw.values()), 'noms': sum(nn.values()), 'groups': gl}
    return out

if __name__ == '__main__':
    aw = json.load(open(sys.argv[1])); types = json.load(open(sys.argv[2]))
    res = build(aw, types)
    json.dump(res, open(sys.argv[3], 'w'), ensure_ascii=False)
    print(len(res), 'titles with awards')
    for k, v in res.items(): print(k, '|', v['card'], '|', v['line1'], '|', v['line2'])
