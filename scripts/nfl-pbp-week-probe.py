#!/usr/bin/env python3
"""Probe (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 2, Rule 68 PRE-BUILD): does nflverse's
play-by-play parquet for the current season carry the columns a last-4-weeks EPA window needs, and what do
they hold? Read-only: it fetches the same file jubilant-bassoon's build_team_epa reads and prints what is in it.
Writes outbox/nfl-pbp-week-probe-<stamp>.json. Coverage is printed beside every claim (Rule 91)."""
import io, json, sys, time, urllib.request, collections
import pyarrow.parquet as pq

BASE = "https://github.com/nflverse/nflverse-data/releases/download"
NEED = ["posteam", "defteam", "epa", "play", "success", "pass", "rush", "week", "season_type", "game_id"]
out = {"probedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "files": {}}
year = int(sys.argv[1]) if len(sys.argv) > 1 else 2026
for cand in (year, year - 1):
    url = f"{BASE}/pbp/play_by_play_{cand}.parquet"
    rec = {"url": url}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "FIELD-Sports-Intelligence/1.0", "Accept": "application/octet-stream"})
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
        tbl = pq.read_table(io.BytesIO(data))
        rec.update(bytes=len(data), rows=tbl.num_rows, columns=len(tbl.column_names), present={c: (c in tbl.column_names) for c in NEED})
        if all(rec["present"].values()):
            df = tbl.select(NEED).to_pydict()
            n = tbl.num_rows
            qual = [i for i in range(n) if df["play"][i] == 1 and (df["pass"][i] == 1 or df["rush"][i] == 1) and df["epa"][i] is not None]
            weeks = collections.Counter(df["week"][i] for i in qual)
            rec.update(
                qualifyingPlays=len(qual),
                weekNullAmongQualifying=sum(1 for i in qual if df["week"][i] is None),
                weekMin=min((w for w in weeks if w is not None), default=None),
                weekMax=max((w for w in weeks if w is not None), default=None),
                playsPerWeek={str(k): v for k, v in sorted(weeks.items(), key=lambda kv: (kv[0] is None, kv[0]))},
                seasonTypes=dict(collections.Counter(df["season_type"][i] for i in qual)),
                teams=len({df["posteam"][i] for i in qual if df["posteam"][i]}),
                weekType=str(tbl.schema.field("week").type),
                gamesPerTeamByWeek=None,
            )
            gw = collections.defaultdict(set)
            for i in qual:
                for t in (df["posteam"][i], df["defteam"][i]):
                    if t and df["week"][i] is not None: gw[t].add(df["week"][i])
            wmax = rec["weekMax"]
            if wmax is not None:
                last4 = {t: len([w for w in ws if w >= wmax - 3]) for t, ws in gw.items()}
                rec["gamesInLast4Weeks"] = dict(collections.Counter(last4.values()))
        out["files"][str(cand)] = rec
        print(f"{cand}: rows {rec.get('rows')}, week present {rec.get('present', {}).get('week')}, weeks {rec.get('weekMin')}..{rec.get('weekMax')}, qualifying plays {rec.get('qualifyingPlays')}, week null among them {rec.get('weekNullAmongQualifying')}")
        print(f"      season types {rec.get('seasonTypes')}; teams {rec.get('teams')}; games per team in the last 4 weeks {rec.get('gamesInLast4Weeks')}")
    except Exception as e:
        rec["error"] = f"{type(e).__name__}: {e}"[:300]
        out["files"][str(cand)] = rec
        print(f"{cand}: FAILED {rec['error']}")
    if rec.get("rows"):
        break
import os
os.makedirs("outbox", exist_ok=True)
path = f"outbox/nfl-pbp-week-probe-{time.strftime('%Y%m%dT%H%M', time.gmtime())}.json"
json.dump(out, open(path, "w"), indent=1)
print(f"COVERAGE: read {sum(1 for v in out['files'].values() if v.get('rows'))} of {len(out['files'])} attempted file(s); wrote {path}")
sys.exit(0 if any(v.get("rows") for v in out["files"].values()) else 1)
