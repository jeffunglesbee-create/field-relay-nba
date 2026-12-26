import json, subprocess, datetime as dt, concurrent.futures as cf, collections
def get(u):
    r = subprocess.run(['curl','-s','--compressed','-m','30',u], capture_output=True, text=True).stdout
    try: return json.loads(r)
    except Exception: return None
leagues = 'eng.1 usa.1 uefa.champions uefa.europa uefa.europa.conf eng.2 eng.3 eng.4 sco.2 esp.1 ita.1 ger.1 fra.1 eng.league_cup eng.trophy ned.1 por.1 mex.1 bra.1'.split()
start = dt.date(2026,11,28)
days = [(start + dt.timedelta(i)).strftime('%Y%m%d') for i in range(28)]
def one(job):
    lg, day = job
    d = get(f'https://site.api.espn.com/apis/site/v2/sports/soccer/{lg}/scoreboard?dates={day}')
    if d is None or 'events' not in d: return [('ERR', lg, day)]
    out = []
    for e in d['events']:
        c = e['competitions'][0]
        if not c['status']['type'].get('completed'): continue
        score = sum(int(x.get('score') or 0) for x in c['competitors'])
        det = c.get('details')
        goals = None if det is None else sum(1 for x in det if (x.get('scoringPlay') or 'goal' in str((x.get('type') or {}).get('text','')).lower()) and not x.get('shootout'))
        out.append(('OK', lg, day, e['id'], score, goals))
    return out
with cf.ThreadPoolExecutor(8) as ex:
    rows = [r for res in ex.map(one, [(l, x) for l in leagues for x in days]) for r in res]
ok = [r for r in rows if r[0] == 'OK']
json.dump(ok, open('goals.json','w'))
nolist = [r for r in ok if r[5] is None]
short = [r for r in ok if r[5] is not None and r[5] != r[4]]
print('finished matches:', len(ok), '| unread league-days:', len(rows) - len(ok))
print('no details list:', len(nolist), '| list with goal count differing from the score:', len(short))
print('by league (no list):', dict(collections.Counter(r[1] for r in nolist)))
print('by league (differs):', dict(collections.Counter(r[1] for r in short)))
for r in short[:8]: print(r)
