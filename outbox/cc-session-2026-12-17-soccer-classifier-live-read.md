# Session 2026-12-17: production read of the 12-11 soccer classifier and goal-tally fix, and the label-coverage gap

Rule 67 entry for the section "Read 2026-12-17" at the end of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`.
Docs only: no file under `src/`, `scripts/` or `.github/` changed; every D1 statement of this read was a `SELECT` (the ten quoted in section 1 each reported `rows_written` 0); no workflow was dispatched for it.

## Manifest

| what | value |
|---|---|
| commit | the commit that carries this entry; docs and outbox only, and `deploy.yml` filters on `src/**`, `wrangler.toml` and `workers/**`, so no Worker deploy |
| owner's words | "Is soccer classifier and goal tally from 12-11 complete?" (2026-12-17), answered in chat; then "Yes" to appending today's observations and the name-list gap to the CC-CMD and pushing that one docs commit to main |
| relay source read | origin/main `2ee96d3` for the probes and the listing of 5.3; `scripts/drama-backfill.mjs` last changed by `3c1290c61`. Re-run on `ec9106d` (origin/main when this entry was written), the label probe (5.2) printed the same lines apart from the path of the sliced file, and the listing of 5.3 had the same files and line text, line numbers aside |
| laboratory source read | origin/main `18185284` |
| other trees searched (5.3) | field-playground origin/main `172bef7`; jubilant-bassoon origin/main `d709eb01` |
| D1 | `field-archive` (`cc49101c-0569-4d41-8e7a-be139cde4f26`), `SELECT` only; the ten statements of section 1 were sent between 17:28Z and 17:38Z on 2026-12-17 |
| run logs | 13 job logs of `drama-backfill.yml`, fetched between 17:09Z and 17:11Z on 2026-12-17: the 12 runs on the fixed script, and the scheduled run 48771385068 (2026-12-11T11:15Z, before the fixes) for contrast |
| probes | the two below; read-only; their text is in this file and they are not committed as tools, because the check they stand in for is proposed and not built |

## Premises tested before they were written down (Rule 100)

| premise | the one command | result |
|---|---|---|
| the AFLW row (`classifySport('AFLW')` is `other`) is an instance of the gap | `SELECT ... WHERE sport = 'AFLW'` (1.9) | **Refuted.** Its `espn_event_id` is `aflapi:9081`, not an ESPN id, and `docs/CC-CMD-2026-11-22-aflw-live-source.md` records that ESPN serves no AFLW. Dropped from the CC-CMD |
| the anchor `  const LEAGUES = [` is unique in `src/index.js` | `once()` in the label probe (5.1) | **Refuted.** It occurs twice: the cron table (two-space indent) and a table in the `/journalism/context-probe` handler (ten-space indent). The probe's anchor is a newline and two spaces before the text. The sibling check `scripts/check-seeded-labels-classify.mjs` uses `indexOf` on the two-space text and takes the first hit, which is the cron table because it comes first in the file |
| the scheduled workflow runs every 2 hours | the REST run list (section 4) | **Refuted.** 11 scheduled runs in 5.4 days; gaps 6.7 to 21.0 h, median 13.6 h |
| `finalized_at` is the moment the match ended | the 25 rows (1.7, section 3) | **Refuted as stated.** For 24 of 25 rows it equals the kickoff plus 120 minutes within a minute, and for the 25th plus 135.4 minutes, so it is not a measured end of match. Its meaning beyond that pattern was not examined; the waits in section 3 are measured from it and say so |
| a label the relay can archive falls through `classifySport` today | the label probe (5.2) | **Refuted.** 19 of 19, 19 of 19 and 32 of 32; the exposure is latent |
| `classifySport` is named by 3 relay files and 4 laboratory files | an unrestricted `git grep` of each tree (5.3) | **Refuted.** The first count came from a search limited to `scripts/` and `.github/` (and `src/` in the relay). Unrestricted, with `docs/`, `outbox/` and `HANDOFF.md` left out: 3 in the relay, 5 in the laboratory (the fifth is a comment in `src/Desk.fs`) and 4 in the playground. The CC-CMD sentence was corrected before this commit |
| some check ties the label tables to `classifySport` | the same `git grep`, and a count of the table names in each file (5.3) | **Refuted.** None of the 12 files names `LEAGUES` or `SOCCER_LEAGUE_LABELS` beside it as code; `src/Desk.fs` names `SOCCER_LEAGUE_LABELS` in two comments about the relay's labels it carries, and `classifySport` in a third comment |
| the 12 runs wrote what D1 holds | the join (section 3) | **Held.** 25 of 25, 0 extra |

## 1. D1 reads (SQL as sent; the result under each)

### 1.1 Finals of the five competitions dated 2026-12-11 or later

```sql
SELECT sport, date, COUNT(*) AS n, MIN(drama_peak) AS min_peak, MAX(drama_peak) AS max_peak, SUM(CASE WHEN substr(drama_arc,1,1) = '[' THEN 1 ELSE 0 END) AS arc_starts_bracket FROM regular_season_games WHERE sport IN ('Serie A','EFL Championship','FA Cup','EFL Cup','EFL Trophy') AND date >= '2026-12-11' AND home_score IS NOT NULL GROUP BY sport, date ORDER BY sport, date
```

9 groups, 25 rows, `arc_starts_bracket` equal to `n` in every group, `min_peak` 52 (no row at 0), `max_peak` 70.

| sport | date | n | peak range |
|---|---|---|---|
| EFL Championship | 2026-12-11 | 1 | 52 |
| EFL Championship | 2026-12-12 | 10 | 52 to 63 |
| EFL Championship | 2026-12-13 | 1 | 62 |
| EFL Cup | 2026-12-15 | 1 | 52 |
| EFL Cup | 2026-12-16 | 2 | 52 |
| Serie A | 2026-12-11 | 1 | 63 |
| Serie A | 2026-12-12 | 3 | 52 to 70 |
| Serie A | 2026-12-13 | 4 | 52 to 62 |
| Serie A | 2026-12-14 | 2 | 52 to 62 |

FA Cup and EFL Trophy: no row.

### 1.2 NotScored rows by sport

```sql
SELECT sport, COUNT(*) AS n, MIN(date) AS first_date, MAX(date) AS last_date FROM regular_season_games WHERE drama_peak = 0 AND drama_arc = 'null' GROUP BY sport ORDER BY n DESC
```

The five competitions: EFL Championship 240, Serie A 140, EFL Trophy 107, EFL Cup 81, FA Cup 60: **628**, dated 2026-08-07 to 2026-12-09, as the CC-CMD counted on 2026-12-11. The same query also returns sports that are not in this CC-CMD and were not examined: CFB 906, NHL 653, NBA 470, NFL 256, golf 142, CFL 53, MLB 30, PGA Tour 26, WNBA 3, AFL 2, AFLW 1. `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` (2026-11-03) counted the same MLB 30, WNBA 3 and AFL 2 as zeros in sports the script scores, cause not established, and calls the zeros of the sports `classifySport` calls `other` `the intended "cannot be scored" mark`.

### 1.3 NULL `drama_peak` rows

```sql
SELECT sport, COUNT(*) AS n, SUM(CASE WHEN home_score IS NOT NULL THEN 1 ELSE 0 END) AS with_final FROM regular_season_games WHERE drama_peak IS NULL GROUP BY sport ORDER BY n DESC
```

508 rows in 13 sports (MLS 424, MLB 25, UEFA Europa Conference League 18, WNBA 16, NHL 8, La Liga 6, NBA 3, EFL Trophy 2, IPL 2, EFL Cup 1, EFL League Two 1, NFL 1, PGA Tour 1); `with_final` is 0 in every sport.

### 1.4 Client-shaped arcs

```sql
SELECT sport, COUNT(*) AS n FROM regular_season_games WHERE drama_arc LIKE '{%' GROUP BY sport
```

No row.

### 1.5 The empty-series arc

```sql
SELECT CASE WHEN date < '2026-12-11' THEN 'before_12_11' ELSE 'since_12_11' END AS window, COUNT(*) AS n, SUM(CASE WHEN home_score = 0 AND away_score = 0 THEN 1 ELSE 0 END) AS zero_zero, SUM(CASE WHEN NOT (home_score = 0 AND away_score = 0) THEN 1 ELSE 0 END) AS not_zero_zero FROM regular_season_games WHERE drama_arc = '[52,52,52,52,52,52,52,52,52,52,52,52,52,52,57,57,62,62,70]' AND home_score IS NOT NULL GROUP BY 1
```

`before_12_11`: n 173, zero_zero 139, not_zero_zero 34 (the CC-CMD's figures of 2026-12-11). `since_12_11`: n 4, zero_zero 4, not_zero_zero 0.

### 1.6 Soccer finals dated 2026-12-12 by arc shape

```sql
SELECT sport, substr(drama_arc,1,1) AS shape, COUNT(*) AS n FROM regular_season_games WHERE date = '2026-12-12' AND drama_peak IS NOT NULL AND sport IN ('EFL League Two','EFL League One','EFL Championship','Bundesliga','EPL','La Liga','Serie A','Ligue 1') GROUP BY sport, shape ORDER BY sport
```

Bundesliga 5, EFL Championship 10, EFL League One 11, EFL League Two 12, EPL 4, La Liga 4, Ligue 1 5, Serie A 3: 54 rows, all `[`.

### 1.7 The 25 rows, with the times used in section 3

```sql
SELECT espn_event_id, drama_peak, sport, home, away, date, home_score, away_score, substr(drama_arc,1,1) AS arc_first FROM regular_season_games WHERE sport IN ('Serie A','EFL Championship','FA Cup','EFL Cup','EFL Trophy') AND date >= '2026-12-11' AND home_score IS NOT NULL ORDER BY sport, date, espn_event_id
SELECT espn_event_id, sport, date, start_time, finalized_at, created_at FROM regular_season_games WHERE sport IN ('Serie A','EFL Championship','EFL Cup') AND date >= '2026-12-11' AND home_score IS NOT NULL ORDER BY sport, date, espn_event_id LIMIT 30
```

The two results were merged by event id into `d1-final-rows.tsv` (tab-separated: event, peak, sport, date, home, away, home score, away score, start_time, finalized_at):

```
401880099	52	EFL Championship	2026-12-11	Bolton	Wrexham	1	0	2026-12-11T20:00Z	2026-12-11 22:00:25
401880089	62	EFL Championship	2026-12-12	Wolves	Millwall	1	1	2026-12-12T15:00Z	2026-12-12 17:00:38
401880090	52	EFL Championship	2026-12-12	West Ham	Bristol City	2	0	2026-12-12T15:00Z	2026-12-12 17:00:37
401880091	55	EFL Championship	2026-12-12	Stoke	West Brom	1	0	2026-12-12T12:30Z	2026-12-12 14:30:29
401880092	52	EFL Championship	2026-12-12	Sheffield Utd	Burnley	3	0	2026-12-12T15:00Z	2026-12-12 17:00:35
401880093	63	EFL Championship	2026-12-12	QPR	Watford	3	2	2026-12-12T12:30Z	2026-12-12 14:30:28
401880094	52	EFL Championship	2026-12-12	Preston	Boro	1	3	2026-12-12T12:30Z	2026-12-12 14:30:26
401880095	62	EFL Championship	2026-12-12	Portsmouth	Birmingham	0	1	2026-12-12T15:00Z	2026-12-12 17:00:34
401880097	62	EFL Championship	2026-12-12	Charlton	Swansea	1	1	2026-12-12T15:00Z	2026-12-12 17:00:32
401880098	52	EFL Championship	2026-12-12	Cardiff	Southampton	4	1	2026-12-12T15:00Z	2026-12-12 17:00:31
401880100	52	EFL Championship	2026-12-12	Blackburn	Derby	0	1	2026-12-12T15:00Z	2026-12-12 17:00:29
401880096	62	EFL Championship	2026-12-13	Lincoln City	Norwich City	2	2	2026-12-13T14:00Z	2026-12-13 16:00:29
401932185	52	EFL Cup	2026-12-15	Man City	Bradford	5	0	2026-12-15T20:00Z	2026-12-15 22:00:25
401932163	52	EFL Cup	2026-12-16	C Palace	Sunderland	1	0	2026-12-16T19:30Z	2026-12-16 21:30:27
401932187	52	EFL Cup	2026-12-16	Liverpool	Bournemouth	4	2	2026-12-16T20:00Z	2026-12-16 22:00:30
401874775	63	Serie A	2026-12-11	Udinese	Frosinone	2	3	2026-12-11T19:45Z	2026-12-11 21:45:25
401874820	70	Serie A	2026-12-12	Cagliari	Venezia	0	0	2026-12-12T14:00Z	2026-12-12 16:00:25
401874821	57	Serie A	2026-12-12	Como	Bologna	2	1	2026-12-12T19:45Z	2026-12-12 21:45:24
401874982	52	Serie A	2026-12-12	Lecce	Sassuolo	0	1	2026-12-12T17:00Z	2026-12-12 19:00:31
401874761	52	Serie A	2026-12-13	Parma	Fiorentina	1	0	2026-12-13T17:00Z	2026-12-13 19:00:26
401874766	62	Serie A	2026-12-13	Inter Milan	Torino	3	3	2026-12-13T14:00Z	2026-12-13 16:00:26
401875007	57	Serie A	2026-12-13	Lazio	AS Roma	2	1	2026-12-13T11:30Z	2026-12-13 13:45:25
401875028	62	Serie A	2026-12-13	Napoli	Milan	1	1	2026-12-13T19:45Z	2026-12-13 21:45:33
401874783	62	Serie A	2026-12-14	Juventus	Monza	1	2	2026-12-14T19:45Z	2026-12-14 21:45:24
401875032	52	Serie A	2026-12-14	Atalanta	Genoa	3	0	2026-12-14T17:30Z	2026-12-14 19:30:25
```

### 1.8 Every sport label D1 holds

```sql
SELECT sport, COUNT(*) AS n, SUM(CASE WHEN home_score IS NOT NULL THEN 1 ELSE 0 END) AS scored, SUM(CASE WHEN drama_peak = 0 AND drama_arc = 'null' THEN 1 ELSE 0 END) AS notscored FROM regular_season_games GROUP BY sport ORDER BY n DESC
```

32 labels, saved as `d1-sports.tsv` (tab-separated: sport, rows, scored, NotScored):

```
MLB	1358	1333	30
CFB	906	906	906
MLS	754	330	0
NHL	661	653	653
NBA	473	470	470
UEFA Champions League	297	297	0
UEFA Europa League	297	297	0
WNBA	263	247	3
UEFA Europa Conference League	261	243	0
NFL	257	256	256
EFL Championship	252	252	240
EFL League Two	227	226	0
EFL League One	219	219	0
EPL	176	176	0
La Liga	174	168	0
Serie A	150	150	140
golf	142	142	142
AFL	138	138	2
Ligue 1	128	128	0
Bundesliga	117	117	0
EFL Trophy	109	107	107
FIFA World Cup	103	103	0
EFL Cup	85	84	81
FA Cup	60	60	60
CFL	53	53	53
UEFA Europa Conference League Qualifying	48	48	0
PGA Tour	27	26	26
UEFA Europa League Qualifying	24	24	0
wnba	23	23	0
UEFA Champions League Qualifying	11	11	0
IPL	2	0	0
AFLW	1	1	1
```

### 1.9 The AFLW row

```sql
SELECT id, sport, date, home, away, home_score, away_score, drama_peak, drama_arc, espn_event_id, finalized_at, created_at FROM regular_season_games WHERE sport = 'AFLW'
```

One row: `AFLW_2026-11-27_northmelbourne_melbourne`, 44 to 18, `drama_peak` 0, `drama_arc` `'null'`, `espn_event_id` `aflapi:9081`. Not an instance of the gap: see the premises table.

## 2. The 12 runs

The runs, newest first, from `gh api -X GET "repos/jeffunglesbee-create/field-relay-nba/actions/workflows/drama-backfill.yml/runs?per_page=16" --jq '.workflow_runs[] | [.id, .event, .status, .conclusion, .head_sha[0:9], .created_at] | @tsv'`: 50079586582 (2026-12-17T14:45Z), 50005059991 (07:55Z), 49948509572 (01:12Z), 49872887638 (2026-12-16T18:31Z), 49738465977 (06:51Z), 49552403984 (2026-12-15T13:34Z), 49336993405 (2026-12-14T16:36Z), 49191910296 (01:28Z), 49092179373 (2026-12-13T09:21Z), 49027446238 (2026-12-12T21:17Z), 48932798513 (04:49Z), 48856101386 (2026-12-11T19:14Z, workflow_dispatch); all `completed` and `success`. No run newer than 50079586582 existed at the read.

Retrieval of one log (verified for run 50079586582: job 154396364132, named `backfill`, the run's only job; the result is byte-identical, 14,226 bytes, to the copy read here):

```
RUN=50079586582
JOB=$(gh api -X GET repos/jeffunglesbee-create/field-relay-nba/actions/runs/$RUN/jobs --jq '.jobs[0].id')
gh api repos/jeffunglesbee-create/field-relay-nba/actions/jobs/$JOB/logs > run-$RUN.log
```

## 3. Join of D1 to the logs, and what the logs say (probe 1)

`labels.txt` (section 5.1) is the relay's 19 soccer labels, one per line. The script was run as `python3 -I join-d1-to-logs.py d1-final-rows.tsv LOGDIR labels.txt`, where LOGDIR holds the 13 files `run-RUNID.log`; exit 0.

```python
#!/usr/bin/env python3
"""READ-ONLY probe, 2026-12-17. Not a gate; not committed as a tool.

Joins the D1 finals of the five soccer competitions dated on or after the fix to
the [ok] lines of the drama-backfill run logs, by ESPN event id, and counts what
the logs say. It shows that D1 holds what the runner logged. It does NOT
recompute a peak.

usage: python3 -I join-d1-to-logs.py <d1-final-rows.tsv> <log-dir> <labels.txt>
  d1-final-rows.tsv  event, peak, sport, date, home, away, home_score, away_score,
                     start_time, finalized_at
  labels.txt         one soccer label per line (the relay's own 19)
"""
import collections
import datetime as dt
import glob
import os
import re
import statistics
import sys

tsv, logdir, labels_path = sys.argv[1:4]
labels = {l.strip() for l in open(labels_path, encoding='utf-8') if l.strip()}

TS = re.compile(r'^\ufeff?(?P<t>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})[\d.]*Z ')
OK = re.compile(r'\[ok\] (?P<sport>.+?) \| (?P<match>.+?) \((?P<date>\d{4}-\d{2}-\d{2})\) '
                r'\[event=(?P<ev>[^\]]+)\] \S+ drama_peak=(?P<peak>\d+)')
SKIP = re.compile(r'\[skip\] (?P<sport>.+?) \| (?P<match>.+?) \((?P<date>\d{4}-\d{2}-\d{2})\) '
                  r'\[event=(?P<ev>[^\]]+)\]')
WIN = re.compile(r'Soccer retry window: (\d+) days; a soccer game dated before '
                 r'(\d{4}-\d{2}-\d{2}) is not read')
DONE = re.compile(r'=== Done: (\d+) processed, (\d+) errors, (\d+) deferred ===')
FLAGS = ['disagree', '[stale]', 'all deferred', 'TallyMismatch']

runs = []
for path in sorted(glob.glob(os.path.join(logdir, 'run-*.log'))):
    r = dict(id=re.search(r'run-(\d+)\.log$', path).group(1), ok=[], skip=[],
             win=None, done=None, flags=collections.Counter())
    for raw in open(path, encoding='utf-8'):
        raw = raw.rstrip('\n')
        tm = TS.match(raw)
        stamp = tm.group('t') if tm else None
        line = TS.sub('', raw)
        m = OK.search(line)
        if m:
            r['ok'].append(dict(m.groupdict(), ts=stamp))
        m = SKIP.search(line)
        if m:
            r['skip'].append(m.groupdict())
        m = WIN.search(line)
        if m:
            r['win'] = (int(m.group(1)), m.group(2))
        m = DONE.search(line)
        if m:
            r['done'] = tuple(int(x) for x in m.groups())
        for f in FLAGS:
            if f in line:
                r['flags'][f] += 1
    runs.append(r)

fixed = [r for r in runs if r['win'] is not None]
print(f'logs read: {len(runs)}; with the 7-day window line (the fixed script): {len(fixed)}')
print('run id       cutoff      [ok] [skip]  done (processed, errors, deferred)')
for r in runs:
    cut = r['win'][1] if r['win'] else '(none: pre-fix)'
    print(f"{r['id']}  {cut:<16}{len(r['ok']):>4} {len(r['skip']):>6}  {r['done']}")

flag_tot = collections.Counter()
for r in fixed:
    flag_tot.update(r['flags'])
print('flag lines in the fixed runs: ' + ', '.join(f'{f!r} {flag_tot[f]}' for f in FLAGS))
print('fixed runs whose Done line reads 0 errors and 0 deferred: '
      f"{sum(1 for r in fixed if r['done'] and r['done'][1] == 0 and r['done'][2] == 0)} of {len(fixed)}")

ok_by = collections.Counter(o['sport'] for r in fixed for o in r['ok'])
print(f"[ok] lines in the fixed runs: {sum(ok_by.values())}; by label: "
      + ', '.join(f'{k} {v}' for k, v in ok_by.most_common()))
print('[ok] labels outside the 19 soccer labels: '
      + (', '.join(sorted(k for k in ok_by if k not in labels)) or 'none'))
skip_soccer_fixed = [s for r in fixed for s in r['skip'] if s['sport'] in labels]
skip_soccer_all = [s for r in runs for s in r['skip'] if s['sport'] in labels]
print(f"[skip] lines in the fixed runs: {sum(len(r['skip']) for r in fixed)}; "
      f"carrying one of the 19 soccer labels: {len(skip_soccer_fixed)}")
print(f"[skip] lines in all {len(runs)} logs carrying one of the 19 soccer labels: {len(skip_soccer_all)}")

rows = [l.rstrip('\n').split('\t') for l in open(tsv, encoding='utf-8') if l.strip()]
ok_all = [(r['id'], o) for r in fixed for o in r['ok']]
five = {'EFL Championship', 'Serie A', 'FA Cup', 'EFL Cup', 'EFL Trophy'}
print()
print(f'D1 rows read: {len(rows)}')
hdr = 'event      label             date        final  D1  log  run id       verdict'
print(hdr)
bad = 0
seen = set()
waits = []
fin_minus_start = []
for ev, peak, sport, date, home, away, hs, as_, start, fin in rows:
    hits = [(rid, o) for rid, o in ok_all if o['ev'] == ev]
    seen.add(ev)
    if len(hits) != 1:
        verdict = f'FAIL: {len(hits)} [ok] lines'
        bad += 1
        rid, lp = '-', '-'
    else:
        rid, o = hits[0]
        lp = o['peak']
        problems = []
        if o['peak'] != peak:
            problems.append('peak')
        if o['sport'] != sport:
            problems.append('label')
        if o['date'] != date:
            problems.append('date')
        if o['match'] != f'{home} vs {away}':
            problems.append('names')
        verdict = 'match' if not problems else 'FAIL: ' + ','.join(problems)
        t_ok = dt.datetime.strptime(o['ts'], '%Y-%m-%dT%H:%M:%S')
        t_fin = dt.datetime.strptime(fin, '%Y-%m-%d %H:%M:%S')
        t_start = dt.datetime.strptime(start, '%Y-%m-%dT%H:%MZ')
        waits.append((t_ok - t_fin).total_seconds() / 3600)
        fin_minus_start.append(((t_fin - t_start).total_seconds() / 60, ev))
        bad += bool(problems)
    print(f'{ev}  {sport:<16}  {date}  {hs}-{as_}   {peak:>3} {lp:>4}  {rid}  {verdict}')

log_only = [(rid, o) for rid, o in ok_all if o['sport'] in five and o['date'] >= '2026-12-11'
            and o['ev'] not in seen]
five_ok = [1 for rid, o in ok_all if o['sport'] in five]
print()
print(f'D1 rows with exactly one matching [ok] line, same label, date, names and peak: '
      f'{len(rows) - bad} of {len(rows)}')
print(f'[ok] lines of the five competitions in the fixed runs: {len(five_ok)}; '
      f'not among the D1 rows: {len(log_only)}')
print()
print(f'wait, hours from the row\'s finalized_at (UTC) to its [ok] log line (UTC): n={len(waits)}, '
      f'min {min(waits):.1f}, median {statistics.median(waits):.1f}, max {max(waits):.1f}')
m = [x for x, _ in fin_minus_start]
print(f'finalized_at minus start_time, minutes: min {min(m):.1f}, median {statistics.median(m):.1f}, max {max(m):.1f}; '
      f"rows not within 120 +- 1: {[ev for x, ev in fin_minus_start if abs(x - 120) > 1] or 'none'}")
sys.exit(1 if (bad or log_only) else 0)
```

Output:

```
logs read: 13; with the 7-day window line (the fixed script): 12
run id       cutoff      [ok] [skip]  done (processed, errors, deferred)
48771385068  (none: pre-fix)   18     25  (43, 0, 0)
48856101386  2026-12-04         0      1  (1, 0, 0)
48932798513  2026-12-05         5      2  (7, 0, 0)
49027446238  2026-12-05        48      9  (57, 0, 0)
49092179373  2026-12-06         7     11  (18, 0, 0)
49191910296  2026-12-07        21     34  (55, 0, 0)
49336993405  2026-12-07         0      8  (8, 0, 0)
49552403984  2026-12-08         4     18  (22, 0, 0)
49738465977  2026-12-09         5      3  (8, 0, 0)
49872887638  2026-12-09         0     12  (12, 0, 0)
49948509572  2026-12-10         2      0  (2, 0, 0)
50005059991  2026-12-10         0      4  (4, 0, 0)
50079586582  2026-12-10         0     14  (14, 0, 0)
flag lines in the fixed runs: 'disagree' 0, '[stale]' 0, 'all deferred' 0, 'TallyMismatch' 0
fixed runs whose Done line reads 0 errors and 0 deferred: 12 of 12
[ok] lines in the fixed runs: 92; by label: EFL League One 14, EFL League Two 13, EFL Championship 12, Serie A 10, La Liga 10, EPL 10, Ligue 1 9, Bundesliga 9, EFL Cup 3, MLS 2
[ok] labels outside the 19 soccer labels: none
[skip] lines in the fixed runs: 116; carrying one of the 19 soccer labels: 0
[skip] lines in all 13 logs carrying one of the 19 soccer labels: 0

D1 rows read: 25
event      label             date        final  D1  log  run id       verdict
401880099  EFL Championship  2026-12-11  1-0    52   52  48932798513  match
401880089  EFL Championship  2026-12-12  1-1    62   62  49027446238  match
401880090  EFL Championship  2026-12-12  2-0    52   52  49027446238  match
401880091  EFL Championship  2026-12-12  1-0    55   55  49027446238  match
401880092  EFL Championship  2026-12-12  3-0    52   52  49027446238  match
401880093  EFL Championship  2026-12-12  3-2    63   63  49027446238  match
401880094  EFL Championship  2026-12-12  1-3    52   52  49027446238  match
401880095  EFL Championship  2026-12-12  0-1    62   62  49027446238  match
401880097  EFL Championship  2026-12-12  1-1    62   62  49027446238  match
401880098  EFL Championship  2026-12-12  4-1    52   52  49027446238  match
401880100  EFL Championship  2026-12-12  0-1    52   52  49027446238  match
401880096  EFL Championship  2026-12-13  2-2    62   62  49191910296  match
401932185  EFL Cup           2026-12-15  5-0    52   52  49738465977  match
401932163  EFL Cup           2026-12-16  1-0    52   52  49948509572  match
401932187  EFL Cup           2026-12-16  4-2    52   52  49948509572  match
401874775  Serie A           2026-12-11  2-3    63   63  48932798513  match
401874820  Serie A           2026-12-12  0-0    70   70  49027446238  match
401874821  Serie A           2026-12-12  2-1    57   57  49092179373  match
401874982  Serie A           2026-12-12  0-1    52   52  49027446238  match
401874761  Serie A           2026-12-13  1-0    52   52  49191910296  match
401874766  Serie A           2026-12-13  3-3    62   62  49191910296  match
401875007  Serie A           2026-12-13  2-1    57   57  49191910296  match
401875028  Serie A           2026-12-13  1-1    62   62  49191910296  match
401874783  Serie A           2026-12-14  1-2    62   62  49552403984  match
401875032  Serie A           2026-12-14  3-0    52   52  49552403984  match

D1 rows with exactly one matching [ok] line, same label, date, names and peak: 25 of 25
[ok] lines of the five competitions in the fixed runs: 25; not among the D1 rows: 0

wait, hours from the row's finalized_at (UTC) to its [ok] log line (UTC): n=25, min 2.3, median 6.5, max 18.1
finalized_at minus start_time, minutes: min 120.4, median 120.5, max 135.4; rows not within 120 +- 1: ['401875007']
```

What it shows: D1 holds what the runner logged for all 25 finals, and the logs hold no `[ok]` line of these competitions that D1 lacks. What it does not show: that any peak is the right peak. A peak is the output of `computeDramaRetroactive` on the rebuilt states; this probe compares the stored value with the logged one.

## 4. The schedule

```
gh api -X GET "repos/jeffunglesbee-create/field-relay-nba/actions/workflows/drama-backfill.yml/runs?per_page=100&event=schedule&created=>=2026-12-12" --jq '.workflow_runs[] | [.id, .created_at] | @tsv'
```

11 scheduled runs (48932798513, 49027446238, 49092179373, 49191910296, 49336993405, 49552403984, 49738465977, 49872887638, 49948509572, 50005059991, 50079586582), 2026-12-12T04:49:01Z to 2026-12-17T14:45:46Z; consecutive gaps in hours 16.5, 12.1, 16.1, 15.1, 21.0, 17.3, 11.7, 6.7, 6.7, 6.8 (minimum 6.7, median 13.6, maximum 21.0); the cron is `0 */2 * * *`. Re-run before this commit, the command returned the same 11 ids and gaps. This repeats the measurement of the D3 section of the CC-CMD (17 runs in 7 days against 84 nominal) on the days since.

## 5. The label-coverage probe (probe 2)

### 5.1 `labels.txt` and the script

`labels.txt` is the 19 distinct labels of the soccer rows of the cron `LEAGUES` table, one per line, sorted. Made, and checked byte-identical to the file by `diff`, with:

```
git show 2ee96d3:src/index.js | sed -n '8902,9046p' | grep -a "sport:'soccer'" | sed -E "s/.*label:'([^']+)'.*/\1/" | sort -u > labels.txt
```

(lines 8902 to 9046 of that file are the table, from `const LEAGUES = [` to its closing `];`; the probe below re-derives the same set from an anchor and not from line numbers):

```
Bundesliga
EFL Championship
EFL Cup
EFL League One
EFL League Two
EFL Trophy
EPL
FA Cup
FIFA World Cup
La Liga
Ligue 1
MLS
Serie A
UEFA Champions League
UEFA Champions League Qualifying
UEFA Europa Conference League
UEFA Europa Conference League Qualifying
UEFA Europa League
UEFA Europa League Qualifying
```

`label-coverage.mjs`, run as `node label-coverage.mjs src/index.js scripts/drama-backfill.mjs d1-sports.tsv` on the two files at `2ee96d3`; exit 0:

```js
// READ-ONLY probe, 2026-12-17. Not a gate; not committed as a tool.
//
// Does the backfill's classifySport call every soccer label the relay can archive
// "soccer"? The label authorities are the relay's own tables; classifySport is
// sliced out of scripts/drama-backfill.mjs by an anchor that must occur once and
// evaluated, not retyped.
//
// node label-coverage.mjs <src/index.js> <scripts/drama-backfill.mjs> <d1-sports.tsv>
import { readFileSync } from 'node:fs'

const [idxPath, bfPath, tsvPath] = process.argv.slice(2)
const idx = readFileSync(idxPath, 'utf8')
const bf = readFileSync(bfPath, 'utf8')
const once = (s, t) => {
  const n = s.split(t).length - 1
  if (n !== 1) throw new Error(`anchor occurs ${n} times, not once: ${JSON.stringify(t)}`)
  return s.indexOf(t)
}

const i0 = once(bf, 'function classifySport(sport) {')
const i1 = bf.indexOf('\n}\n', i0) + 3
const classifySport = new Function(bf.slice(i0, i1) + '\nreturn classifySport')()
console.log(`classifySport: ${bf.slice(i0, i1).split('\n').length - 1} lines, sliced from ${bfPath}`)

// A. the LEAGUES table (the slice scripts/check-seeded-labels-classify.mjs uses)
// '\n' + two spaces: a deeper-indented `const LEAGUES = [` exists at another line of src/index.js
const j0 = once(idx, '\n  const LEAGUES = [') + 1
const blk = idx.slice(j0, idx.indexOf('\n  ];', j0))
const rows = [...blk.matchAll(/\{sport:'([^']+)',\s*league:'([^']+)',\s*label:'([^']+)'/g)]
  .map(m => ({ sport: m[1], league: m[2], label: m[3] }))
const leaguesSoccer = [...new Set(rows.filter(r => r.sport === 'soccer').map(r => r.label))]
const clsA = leaguesSoccer.map(l => [l, classifySport(l)])
const otherA = clsA.filter(([, c]) => c !== 'soccer')
console.log(`A. LEAGUES: ${rows.length} rows, ${rows.filter(r => r.sport === 'soccer').length} soccer rows, ` +
  `${leaguesSoccer.length} distinct soccer labels: checked ${clsA.length} of ${leaguesSoccer.length}; ` +
  `soccer ${clsA.length - otherA.length}; not soccer ${otherA.length}${otherA.length ? ' -> ' + otherA.map(([l, c]) => `${l}=${c}`).join(', ') : ''}`)

// B. SOCCER_LEAGUE_LABELS values
const k0 = once(idx, 'const SOCCER_LEAGUE_LABELS = {')
const kblk = idx.slice(k0, idx.indexOf('\n}', k0))
const slv = kblk.split('\n').map(l => l.match(/^\s*[A-Za-z0-9_]+:\s*'([^']+)'/)).filter(Boolean).map(m => m[1])
const clsB = slv.map(l => [l, classifySport(l)])
const otherB = clsB.filter(([, c]) => c !== 'soccer')
console.log(`B. SOCCER_LEAGUE_LABELS: ${slv.length} entries, ${new Set(slv).size} distinct: checked ${clsB.length} of ${slv.length}; ` +
  `soccer ${clsB.length - otherB.length}; not soccer ${otherB.length}${otherB.length ? ' -> ' + otherB.map(([l, c]) => `${l}=${c}`).join(', ') : ''}`)
const setA = new Set(leaguesSoccer), setB = new Set(slv)
console.log(`C. in A not in B: ${[...setA].filter(l => !setB.has(l)).join(', ') || 'none'}; in B not in A: ${[...setB].filter(l => !setA.has(l)).join(', ') || 'none'}`)

// D. every sport label D1 holds
const d1 = readFileSync(tsvPath, 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'))
const byClass = {}
for (const [sport, n, scored, notscored] of d1) {
  const c = classifySport(sport)
  ;(byClass[c] ||= []).push(`${sport} (${n} rows, ${notscored} NotScored)`)
}
console.log(`D. D1 sport labels: checked ${d1.length} of ${d1.length} distinct labels`)
for (const [c, l] of Object.entries(byClass)) console.log(`   ${c}: ${l.length}: ${l.join('; ')}`)
const soccerLabels = new Set([...setA, ...setB])
const otherInD1 = (byClass.other || []).map(s => s.replace(/ \(.*/, ''))
console.log(`   D1 labels classified other that are in a soccer table: ${otherInD1.filter(l => soccerLabels.has(l)).join(', ') || 'none'}`)

// E. SAMPLE, not a census: hypothetical names, none is in D1 or in either table
const sample = ['Serie A', 'EFL Championship', 'FA Cup', 'EFL Cup', 'EFL Trophy',
  'Scottish Premiership', 'Primeira Liga', 'Liga MX', 'Pro League',
  'Copa del Rey', 'Coppa Italia', 'DFB Pokal', 'Coupe de France', 'Eredivisie', 'Scottish Cup', 'Community Shield']
console.log(`E. SAMPLE of ${sample.length} hand-picked names (hypothetical unless listed above), NOT a census:`)
console.log('   ' + sample.map(n => `${n}=${classifySport(n)}`).join('; '))
```

### 5.2 Output

```
classifySport: 15 lines, sliced from /tmp/claude-0/-home-user/7beb3c5b-25a3-51d8-aaa5-0e60686228de/scratchpad/soccer/drama-backfill.mjs
A. LEAGUES: 26 rows, 19 soccer rows, 19 distinct soccer labels: checked 19 of 19; soccer 19; not soccer 0
B. SOCCER_LEAGUE_LABELS: 19 entries, 19 distinct: checked 19 of 19; soccer 19; not soccer 0
C. in A not in B: none; in B not in A: none
D. D1 sport labels: checked 32 of 32 distinct labels
   mlb: 1: MLB (1358 rows, 30 NotScored)
   other: 9: CFB (906 rows, 906 NotScored); NHL (661 rows, 653 NotScored); NBA (473 rows, 470 NotScored); NFL (257 rows, 256 NotScored); golf (142 rows, 142 NotScored); CFL (53 rows, 53 NotScored); PGA Tour (27 rows, 26 NotScored); IPL (2 rows, 0 NotScored); AFLW (1 rows, 1 NotScored)
   soccer: 19: MLS (754 rows, 0 NotScored); UEFA Champions League (297 rows, 0 NotScored); UEFA Europa League (297 rows, 0 NotScored); UEFA Europa Conference League (261 rows, 0 NotScored); EFL Championship (252 rows, 240 NotScored); EFL League Two (227 rows, 0 NotScored); EFL League One (219 rows, 0 NotScored); EPL (176 rows, 0 NotScored); La Liga (174 rows, 0 NotScored); Serie A (150 rows, 140 NotScored); Ligue 1 (128 rows, 0 NotScored); Bundesliga (117 rows, 0 NotScored); EFL Trophy (109 rows, 107 NotScored); FIFA World Cup (103 rows, 0 NotScored); EFL Cup (85 rows, 81 NotScored); FA Cup (60 rows, 60 NotScored); UEFA Europa Conference League Qualifying (48 rows, 0 NotScored); UEFA Europa League Qualifying (24 rows, 0 NotScored); UEFA Champions League Qualifying (11 rows, 0 NotScored)
   wnba: 2: WNBA (263 rows, 3 NotScored); wnba (23 rows, 0 NotScored)
   afl: 1: AFL (138 rows, 2 NotScored)
   D1 labels classified other that are in a soccer table: none
E. SAMPLE of 16 hand-picked names (hypothetical unless listed above), NOT a census:
   Serie A=soccer; EFL Championship=soccer; FA Cup=soccer; EFL Cup=soccer; EFL Trophy=soccer; Scottish Premiership=soccer; Primeira Liga=soccer; Liga MX=soccer; Pro League=soccer; Copa del Rey=other; Coppa Italia=other; DFB Pokal=other; Coupe de France=other; Eredivisie=other; Scottish Cup=other; Community Shield=other
```

A is the table the cron writes the archive from, B the table that names the labels, C the comparison, D every label D1 holds (the denominator is printed: 32 of 32), E a sample. E is **not a census**: its seven `other` names are hypothetical and are in neither table nor D1; it shows what a name outside the nine substrings and the five exact names does, and nothing about which names will be added.

### 5.3 Where `classifySport` is named

`git grep -n classifySport REV -- . ':!docs' ':!outbox' ':!HANDOFF.md'` in three trees, with the line numbers dropped from the listing below (a line number rots; the grep gives it again) and each line cut at 170 characters. Counts of files: relay 3, laboratory 5, playground 4.

Relay at `2ee96d3` (the same files and line text at `ec9106d`, line numbers aside):

```
scripts/drama-backfill.mjs | function classifySport(sport) {
scripts/drama-backfill.mjs | const sport = classifySport(game.sport);
scripts/probe-soccer-keyevents-coverage.mjs | // stored as NotScored (drama_peak 0, drama_arc null) because classifySport returns 'other' for those names, does
scripts/probe-soccer-keyevents-coverage.mjs | console.log(`classifySport / soccerLeagueSlug today, from the backfill's own source:`);
scripts/probe-soccer-keyevents-coverage.mjs | for (const [name] of FIVE) console.log(`  ${name}: ${real.classifySport(name)} / ${real.soccerLeagueSlug(name)}`);
scripts/soccer-keyevents-coverage-lib.mjs | ['function classifySport', '// === FIFA rankings (in-memory cache) ==='],
scripts/soccer-keyevents-coverage-lib.mjs | '\nreturn { computeDramaRetroactive, fetchSoccerHistoricalStates, classifySport, soccerLeagueSlug };';
```

Laboratory at `18185284`:

```
scripts/check-client-soccer-reader.mjs | const synthRelay = "x\nfunction classifySport(s) { return s === 'MLS' ? 'soccer' : 'other'; }\n// === FIFA rankings (in-memory cache) ===\ny";
scripts/check-client-soccer-reader.mjs | ['B12 the sliced classifier is replaced by one that answers soccer for everything', "'\\nreturn classifySport;'", "'\\nreturn () => \\'soccer\\';'", 'every sport is in th ...
scripts/client-soccer-reader-lib.mjs | const CLASSIFIER_FROM = 'function classifySport';
scripts/client-soccer-reader-lib.mjs | * The relay's own `classifySport`, sliced out of scripts/drama-backfill.mjs by two anchors that must each occur
scripts/client-soccer-reader-lib.mjs | const code = sliceBetween(relaySrc, CLASSIFIER_FROM, CLASSIFIER_TO) + '\nreturn classifySport;';
scripts/drama-reading-check.mjs | // drama_arc = null` for every game it cannot score: a sport `classifySport`
scripts/probe-client-soccer-reader.mjs | // (drama_peak > 0, espn_event_id, home_score and away_score present) whose name the relay's own `classifySport` (sliced
scripts/probe-client-soccer-reader.mjs | const classifySport = loadRelayClassifier(readFileSync(RELAY_SRC, 'utf8'));
scripts/probe-client-soccer-reader.mjs | const canary = { 'Serie A': classifySport('Serie A'), MLB: classifySport('MLB'), NBA: classifySport('NBA'), 'FIFA World Cup': classifySport('FIFA World Cup') };
scripts/probe-client-soccer-reader.mjs | throw new Error(`the relay's classifySport does not answer as expected: ${fmt(canary)}`);
scripts/probe-client-soccer-reader.mjs | const soccerSports = census.filter((r) => classifySport(r.sport) === 'soccer');
src/Desk.fs | /// `drama_peak = 0, drama_arc = null` for every sport `classifySport` calls
```

Playground at `172bef7`:

```
.github/workflows/golf-zero-leakage-probe.yml | # golf's drama_peak is 0 because classifySport() returns 'other', which has no
scripts/probe-anomaly-baseline-hygiene.mjs | // naive check) but whose drama is never computed at all -- classifySport()
scripts/probe-golf-zero-leakage.mjs | // classifySport() in field-relay-nba returns 'other' for it, which has no
scripts/probe-golf-zero-leakage.mjs | log('These games have no computed drama at all -- classifySport() returns \'other\' for')
src/data/anomalyBaseline.js | //   4. Exclude the golf family entirely. `classifySport()` in the relay
```

jubilant-bassoon at `d709eb01` holds a different function of the same name, `function classifySport(game, espnScore){` in `src/legacy/field.js`, its synced copy in `index.html`, and smoke assertions that quote it (`field_smoke.js`, `smoke.js`); it takes a game and a score, not a label, and is not the backfill's.

The listing is the relay's definition, the code that slices it out, probes that print or census it (the laboratory's probe asserts four names as a canary), fixture text, and comments. The count of lines naming `SOCCER_LEAGUE_LABELS` or `LEAGUES` in each of the 12 files: 0 in every one except `src/Desk.fs`, 2, both in comments about the relay's labels it carries. None runs the tables' labels through `classifySport`. The sibling checks tie those tables to other things: `scripts/check-seeded-labels-classify.mjs` to `detectSportClass`, `scripts/check-leagues-label-contract.mjs` to `SOCCER_LEAGUE_LABELS` and `V2_LEAGUES`.

## 6. The laboratory's proof, re-run on a clean tree

Run between 17:13Z and 17:17Z on 2026-12-17 in a tree holding the laboratory's two scripts, `cmp`-identical to field-laboratory `18185284`, and, under its `.relay-src/scripts/`, the relay's `drama-backfill.mjs` and `reset-drama-refused-read.mjs`, `cmp`-identical to origin/main `ec9106d` when this entry was written (no commit touched either file since `2bb273f`). No credential was passed.

`python3 -I scripts/check-drama-backfill.py`:

```
ok   scores
ok   refused_read
ok   absent_event
ok   next_run_scores_it
ok   all_deferred
ok   kept_behaviour
ok   refused_write
ok   five_competitions
ok   penalty_goals_count
ok   tally_guard
ok   soccer_retry_window
ok   reset_row

158 of 158 checks passed in 12 scenarios
check exit=0
```

`python3 -I scripts/mutate-drama-backfill.py --jobs 4`, the first line of its output and the last 8; the per-mutation lines between them are not reproduced:

```
baseline: 10 scenarios green on the clean scripts
...

58 of 58 mutations caught (54 of the backfill, 4 of the reset).
COVERAGE: which failures are stored and which are retried, the loop's end, the error count, each reader's status,
the two writes, the soccer goal filter (a converted penalty counts, a saved or missed one does not), the five exact
competition names and their slug, and the tally guard (both sides, the unreadable final, the log line, the loop's end).
It does NOT cover the AFL reader (it fetches ESPN directly), the FIFA-ranking lookup,
or the recompute posts' headers.
mutate exit=0
```

## 7. Not observed, not measured

- A `[disagree]` refusal and a `[stale]` line on real data: nothing differed and nothing was stale. Shown by fixtures and the self-test only.
- An FA Cup or EFL Trophy final after the fix: none exists (FA Cup latest NotScored row 2026-12-07, EFL Trophy 2026-12-09; no scored row of either dated 2026-12-11 or later).
- Whether a visitor's browser tried to score one of these finals: a lost write leaves no trace in D1.
- A re-derivation of any peak: section 3 compares the stored value with the logged one.
- What `finalized_at` means beyond the 120-minute pattern in 25 values.
- The cause of the NotScored rows of MLB (30), WNBA (3) and AFL (2): counted in `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` with the cause not established, not examined here.

## 8. Open, each with its unblock (Rule 74)

1. **The label-coverage check (proposed, not built).** Blocked by: the owner's word. Unblocked when the owner says to build it. Built in field-laboratory first (LAB-FIRST-A), then wired in the relay's `guards.yml` and `deploy.yml` beside `check-seeded-labels-classify.mjs`. Specification and done condition are in the CC-CMD section "Read 2026-12-17"; the read that stands in for it today is probe 2 above, whose A and B lines must read `checked 19 of 19` with `not soccer 0`.
2. **D4** (the 628 NotScored finals, the 34 empty-series rows with a non-0-0 final, the wider short-tally class; Rule 45 and `'326`): the owner and counsel. Nothing was reset or rewritten.
3. **The CC-CMD's other open items, unchanged:** a span cap; D-1 and D-2 of the 2026-12-04 addendum; Task 4 (trigger: an `all deferred` log line and more than 20 NULL finals; both 0 in this read).
