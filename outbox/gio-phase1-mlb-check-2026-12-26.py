import json, subprocess, collections
R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
E = 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb'
def get(u):
    r = subprocess.run(['curl','-s','--compressed','-m','45',u], capture_output=True, text=True).stdout
    try: return json.loads(r)
    except Exception: return None
games = []
for day in ['20260404','20260418','20260509','20260530','20260620','20260711','20260801','20260822','20260912','20260926','20261003','20261027']:
    d = get(f'{E}/scoreboard?dates={day}') or {}
    games += [(day, e['id']) for e in d.get('events', []) if e['competitions'][0]['status']['type'].get('completed')][:5]
c = collections.Counter(); bad = []; omitted = collections.Counter(); errs = []
def num(v):
    try: return float(str(v).replace(',',''))
    except Exception: return None
def ip(v):
    w, _, t = str(v).partition('.'); return int(w) + int(t or 0)/3
for day, ev in games:
    g = get(f'{R}/v2/gio?sport=mlb&date={day[:4]}-{day[4:6]}-{day[6:]}&event={ev}')
    s = get(f'{E}/summary?event={ev}')
    if not g or not g.get('competitors') or not s: errs.append((day, ev, str(g)[:90])); continue
    c['games'] += 1
    teams = {t['homeAway']: t for t in s['boxscore']['teams']}
    for side in ('away','home'):
        served = g['competitors'][side].get('statistics')
        if not served: errs.append((day, ev, side+' no statistics')); continue
        c['sides'] += 1
        raw = {(gr['name'], x['name']): x for gr in teams[side]['statistics'] for x in gr['stats']}
        got = {(x['group'], x['name']): x for x in served}
        for k, x in got.items():
            c['figures'] += 1
            y = raw.get(k)
            if not y or x['value'] != y['displayValue'] or x['label'] != (y.get('displayName') or None): bad.append(('differs from ESPN', day, ev, side, k, x['value'], y and y['displayValue']))
        V = lambda gr, n: num(raw[(gr,n)]['displayValue']) if (gr,n) in raw else None
        def chk(gr, name, fn, places):
            if (gr,name) not in got: omitted[f'{gr}.{name}'] += 1; return
            try: exp = fn()
            except ZeroDivisionError: bad.append(('served with zero divisor', day, ev, side, name, got[(gr,name)]['value'])); return
            c['recomputed'] += 1
            v = num(got[(gr,name)]['value'])
            if v is None or abs(v - exp) > 0.5 * 10**-places + 1e-9: bad.append(('ratio', day, ev, side, f'{gr}.{name}', got[(gr,name)]['value'], round(exp, places+2)))
        b = lambda n: V('batting', n)
        obp = lambda: (b('hits')+b('walks')+b('hitByPitch'))/(b('atBats')+b('walks')+b('hitByPitch')+b('sacFlies'))
        slg = lambda: b('totalBases')/b('atBats')
        chk('batting','avg', lambda: b('hits')/b('atBats'), 3); chk('batting','onBasePct', obp, 3); chk('batting','slugAvg', slg, 3)
        chk('batting','OPS', lambda: round(obp(),3)+round(slg(),3), 2); chk('batting','isolatedPower', lambda: slg()-b('hits')/b('atBats'), 2)
        chk('batting','totalBases', lambda: b('hits')+b('doubles')+2*b('triples')+3*b('homeRuns'), 0)
        chk('batting','extraBaseHits', lambda: b('doubles')+b('triples')+b('homeRuns'), 0)
        innings = lambda: ip(raw[('pitching','innings')]['displayValue'])
        p = lambda n: V('pitching', n)
        chk('pitching','ERA', lambda: 9*p('earnedRuns')/innings(), 2); chk('pitching','WHIP', lambda: (p('walks')+p('hits'))/innings(), 2)
        chk('pitching','strikeoutsPerNineInnings', lambda: 9*p('strikeouts')/innings(), 1)
        chk('pitching','strikeoutToWalkRatio', lambda: p('strikeouts')/p('walks'), 1)
        if p('walks') == 0: c['sides with no walks'] += 1; c['K/BB served on them'] += ('pitching','strikeoutToWalkRatio') in got
print(dict(c)); print('figures per side: basic', len([x for x in served if not x['advanced']]), 'advanced', len([x for x in served if x['advanced']]))
print('omitted ratios:', dict(omitted))
print('mismatches:', len(bad)); [print('  ', x) for x in bad[:12]]
print('unreadable:', len(errs), errs[:4])
json.dump({'games': games, 'counts': c, 'bad': bad, 'omitted': omitted, 'errors': errs}, open('mlb/result.json','w'), default=str)
