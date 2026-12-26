import json, subprocess
f = 'scripts/fixtures/game-line-variants-golden.json'
def load(rev): return json.loads(subprocess.run(['git','show',f'{rev}:{f}'], capture_output=True, text=True, check=True).stdout)
def fp(c):
    comp = c['event']['competitions'][0]
    return (c['label'], c['event'].get('id'), comp.get('status',{}).get('type',{}).get('detail'), c['event'].get('date'))
a, b = load('7f4ca3c64')['cases'], load('HEAD')['cases']
B = {}
for c in b: B.setdefault(fp(c), []).append(c)
unmatched, changed, inputs = [], [], 0
for c in a:
    l = B.get(fp(c))
    if not l: unmatched.append(c['label']); continue
    d = l.pop(0)
    if c['event'] != d['event']: inputs += 1
    if c['line'] != d['line'] or c['leaders'] != d['leaders']: changed.append((c, d))
new = [c for l in B.values() for c in l]
print(f'pinned cases {len(a)} | found today {len(a)-len(unmatched)} | unmatched {unmatched} | output changed {len(changed)} | output same {len(a)-len(unmatched)-len(changed)} | inputs edited {inputs} | new cases {len(new)}')
for c, d in changed:
    x, y = str(c['line']).split(' · '), str(d['line']).split(' · ')
    print('-', c['label'], '| line', 'same' if c['line']==d['line'] else 'differs', '| leaders record', 'same' if c['leaders']==d['leaders'] else 'differs')
    for s in [s for s in x if s not in y]: print('     was:', s[:170])
    for s in [s for s in y if s not in x]: print('     now:', s[:170])
print('new cases:', [c['label'] for c in new])
