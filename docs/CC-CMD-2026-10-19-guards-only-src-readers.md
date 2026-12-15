# Claude Code Command — six src-reading guards do not stop a deploy

**Date:** 2026-10-19
**Repo:** field-relay-nba
**Branch:** main. Commit directly; do not create a feature branch or a PR.
**Confidence gate:** >= 95 before any commit
**Status:** PARTIAL — TASK 1 applied to one step of twelve: the `/v2/gio` check was copied into `deploy.yml` on 2026-12-15 (`9fafd901`, the owner's "yes"); the other eleven steps the census prints are not dispatched.
**Filed by:** CC, from the 2026-10-19 adversarial review of
`docs/CC-CMD-2026-10-18-odds-gate-reads-wrapper-bodies.md`. That CC-CMD moved
the twelve odds guards onto the deploy path. These six are outside its scope
(Rule 69). This is Rule 87.4's second CC-CMD for them.

---

## What was measured, 2026-10-19

`guards.yml` has `paths-ignore: src/**`, and it is a separate workflow from
`deploy.yml`. So a guard that reads `src/` and runs only in `guards.yml` never
runs on a src-only push, and `deploy.yml` deploys without it. The census:

```
python3 - <<'EOF'
import yaml,re,os
g=yaml.safe_load(open('.github/workflows/guards.yml'))
d=open('.github/workflows/deploy.yml').read()
for j in g['jobs'].values():
    for st in j['steps']:
        r=st.get('run') or ''
        scripts=sorted(set(re.findall(r'scripts/[\w./-]+\.(?:mjs|js|sh|py|cjs)',r)))
        reads=[s for s in scripts if os.path.exists(s) and re.search(r"['\"`(]\.?\.?/?src/|readFileSync\([^)]*src", open(s,errors='ignore').read())]
        if reads and any(s not in d for s in scripts): print(st.get('name'))
EOF
```

At `f4b4e5eb` it printed nine steps. Three are odds guards, and they were
copied into `deploy.yml` by the odds-gate CC-CMD:
- `check-wc-lambdas-gated`;
- `check-reconcile-tally`;
- `check-script-created-tables`.

The six left are:

| guards.yml step | scripts not in deploy.yml | note |
|---|---|---|
| the relay's gates read the secret from env and fail closed | check-relay-secret-gates.mjs | security-relevant: a src-only push could reintroduce a hardcoded secret gate |
| no out-of-scope vendor is back in the relay | check-no-foreign-domain.mjs | |
| a route claims no host from a function it does not call | mutate-provenance-shadowing.mjs | the step runs only this mutation script; TASK 0 must find which check it exercises and whether that check is in deploy.yml |
| The on-ice reconstruction still refuses what contradicts situationCode | check-nhl-onice.mjs, nhl-shiftcharts-probe.mjs | read the probe for network use before copying |
| The hockey WP scorer still refuses what it cannot read | check-hockey-wp.mjs and four companions | read the probe and train scripts for network use before copying |
| every BSD frame the contract declares matches the captures | check-bsd-frame-contract.mjs, mutate-bsd-frame-contract.mjs | its live part fetches a list (HTTP 0 in the sandbox, green on the runner); decide whether the deploy should depend on that host |

**Note 2026-11-26 (BUILD-ON-A, from `docs/CC-CMD-2026-11-23-bsd-frame-census-ceiling.md`, Task 2).** The last row's live part (the read of the BSD captures) moved out of `guards.yml` to `bsd-frame-census.yml`, which runs on a schedule. The step now runs only the self-test and the mutations, both offline (a review measured the self-test at about 0.06 s and the mutation harness at about 60 s), so the objection in that row, that the deploy would depend on the relay host, no longer applies to what remains. The same review ran three mutations of the declaration in `src/index.js` against the self-test (restoring the 2026-10-10 frame, changing a frame, renaming a key) and each turned it red, so the self-test pins the declaration; it recommended copying it into `deploy.yml` before the deploy step, so that a src-only push, the only push that edits the declaration and runs neither `guards.yml` nor the census at once, is pinned too. Nothing was built; the choice is TASK 1's.

## TASK 0 — probe each before copying (Rule 100)

1. Re-run the census at HEAD; the list may have changed.
2. For each step:
   - run it offline in a fresh committed copy, and record its rc and its
     time;
   - grep its scripts for `fetch(`, `curl`, `https://` and `git ` (any network
     or git-history use).
3. Run `node scripts/mutate-deploy-odds-wrappers.mjs` once as the reference
   for the harness pattern.

## TASK 1 — the choice

- **Recommended:** copy each step that runs offline and fast into
  `deploy.yml` before "Deploy to Cloudflare Workers", verbatim, as the
  odds-gate CC-CMD did. Put the security one (relay secret gates) first.
- A step that needs network: decide per step whether the deploy should wait
  on that host. Do not copy it silently.
- Then update the `guards.yml` header, which counts "six other src-reading
  guards".

## Done condition (Rule 89 artifacts)

1. The census prints only the steps TASK 1 deliberately left out, each with
   its reason written beside it in `guards.yml`.
2. For each copied guard, one mutant of the `src/` file it reads turns a
   `deploy.yml` step red. Show this with a mutation run, anchors asserted
   unique, and commit the log.
3. One green `deploy.yml` run on the commit, with its run id recorded.

## FORBIDDEN

- No change to `src/` behaviour.
- Do not loosen any guard to make it fit the deploy path.

## Addendum 2026-12-15 (BUILD-ON-A): the census at HEAD prints twelve steps, and the newest is the `/v2/gio` check

The census above, re-run at `8d98e56` (TASK 0, item 1: "the list may have changed"), prints **twelve** steps, not six. In printed order:

```
the relay's gates read the secret from env and fail closed
NHL leaders probe - it runs against a stub vendor, its controls can fail, and the mutants turn it red
no out-of-scope vendor is back in the relay
a route claims no host from a function it does not call
The dead-pair ledger can fail, and nothing re-buys a pair that cannot pay
A re-bought pair keeps both purchases in the spend the watches subtract
The on-ice reconstruction still refuses what contradicts situationCode
The hockey WP scorer still refuses what it cannot read
the BSD frame check's self-test and mutations pass (the census itself runs in bsd-frame-census.yml)
the BSD WS recorder fails when it is broken on purpose
the vendor watch judges the window, not the UTC day
GET /v2/gio asks for sport, date and event, in every combination, and the check can fail
```

The last is new. `scripts/check-gio-v1.mjs` (the `/v2/gio` request table and its six mutants; it imports `src/gio-v1.js`) was added to `guards.yml` on 2026-12-15 (`8d98e56`) on the owner's "yes" to one `guards.yml` step, and `deploy.yml` does not carry it (`git grep -n check-gio-v1 -- .github` names `guards.yml` only). The other eleven were not examined in that session; TASK 0, item 2 is still open for them.

- **Measured 2026-12-15 (Rule 73), from the push history:** `c2d119e` touched only `src/index.js`. The runs that push started are `Deploy RELAY Worker` and `cbb archive on a real SQL engine`; no `Repo guards` run. A push that touches only `src/` therefore starts a deploy without the new step.
- **TASK 0, item 2, done for the new step (tree `05cf800`):** `rc` 0 in 1.03 s under `bash -e` on a fresh clone with no `node_modules`. `grep -n -E 'fetch\(|curl|https?://|git ' scripts/check-gio-v1.mjs` finds the `spawnSync` of `process.execPath` (the mutation mode's own runs) and the stub URLs `example.com` and `relay.example`, no network call and no git use; `src/gio-v1.js` has no imports.
- **TASK 1, applied to the new step:** it runs offline and fast, so the recommended copy is one step in `deploy.yml` before "Deploy to Cloudflare Workers", as `check-v2-games-final-word.mjs` is carried in both workflows. Not done: `deploy.yml` is the sole deploy path (Rule 39) and the owner's "yes" named `guards.yml` only. `docs/CC-CMD-2026-12-15-deploy-gates-report-all-reds.md` Task 1 landed as `491d303` (06:19Z), so the copy carries `if: always()` like the other 157 pre-deploy gates, and `scripts/check-doc-checks-always-run.py` requires it (rule D1).
- **Unblock (Rule 74):** the owner says yes to that one `deploy.yml` step. **Verify (Rule 89):** `git grep -n check-gio-v1 -- .github` names `guards.yml` and `deploy.yml`, and the next `Deploy RELAY Worker` run on a push that touches `src/` lists the step `success`.
- **A count in two places is stale:** the `guards.yml` header ("six other src-reading guards") and the comment above the new step ("the same gap for six other guards") both repeat this document's 2026-10-19 count. Both are literally true of what this document recorded then; neither is the HEAD count.

## Addendum 2026-12-15 (second, BUILD-ON-A): TASK 1 applied to the `/v2/gio` step; the census prints eleven

The owner said "yes" to one question: add the `check-gio-v1` step to `deploy.yml` before "Deploy to Cloudflare Workers". Searched first (BUILD-ON-A), because the owner asked whether another session had done it: `git grep check-gio-v1` over `origin/main` and over the four other remote branches finds it in `guards.yml` only (`8d98e568`), and `deploy.yml` had one commit that day, the `always()` one (`491d303b`). Built as `9fafd901`: the step verbatim from `guards.yml` (same name, same `run`), `if: always()` (rule D1 of `scripts/check-doc-checks-always-run.py`, which now prints `COVERAGE: 158 of 158`), after the final-word gate. The two stale counts the previous addendum names (the `guards.yml` header and the comment above the step) were corrected in the same commit.
- **Census at the pushed head, re-run here:** eleven steps, the twelve listed above without `GET /v2/gio asks for sport, ...`.
- **Done condition 2 (Rule 90), met for this step:** `outbox/deploy-gio-step-mutations-2026-12-15.log`, each half run on a committed `git archive` copy. Before (parent `7229fa99`): with the guard's event test deleted from `src/gio-v1.js`, 0 of the 6 `deploy.yml` steps that read that file through the route scanner turned red, so the weakened guard would have shipped. After (`9fafd901`): the step, read out of that copy's `deploy.yml`, ran green on the control in 0.73 s and turned red on 7 of 7 weakened guards (the first failing row named each time), stayed green on 2 edits that change nothing, the source was restored by hash and `git status` was empty.
- **Done condition 3, met 2026-12-15 11:04Z (Rule 89):** a green `deploy.yml` run that carries the step. `Deploy RELAY Worker` run 49519220661 on `135c502c` (the other session's `/v2/gio` change, the first deploy after `9fafd901`): the `deploy` job 197 of 197 steps `success` in 33.8 minutes; the step (job step 67) `success` in 1.0 s, printing `checked 27 of 27 request combinations`, `check-gio-v1 PASS` and `mutations: 12 of 12 caught` (that session had extended the check from 6 to 12 mutations); `Deploy to Cloudflare Workers` (step 161) `success` in 16.0 s; the `verify` job 19 of 19. The wording is a run "on the commit"; `9fafd901` itself deployed nothing (no `src/`, `wrangler.toml` or `workers/` change, and no dispatch), so the run is on its first descendant that did. Read from the run's job steps and its job log with `gh api`; the step's lines are in the log between its `##[group]Run node scripts/check-gio-v1.mjs` and the next group.
- **Done condition 1 and the other eleven steps, not built:** each needs the owner's per-step choice (TASK 1). A census does not stop the next one: the `/v2/gio` step was the twelfth until someone re-ran it. A ratchet on the census (the count may not rise above eleven; a new guards-only reader needs a `deploy.yml` copy or a reason written in `guards.yml`) would turn that into a red. Not built, because it needs the same per-step decisions. Unblocked by the owner's word on the eleven.
