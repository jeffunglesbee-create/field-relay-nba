#!/usr/bin/env bash
# Rotate RELAY_SHARED_SECRET everywhere it lives, on a runner, with no human ever
# holding the new value. docs/CC-CMD-2026-08-25-rotate-relay-secret.md step 3.
#
# The document gave this step to a person because it needs Cloudflare and GitHub
# credentials. A runner has both, and a person adds only risk: the value would
# pass through a clipboard, a dashboard and a memory, and the rule is that it
# must never be typed into a chat or a file. Here it exists only in the run's
# memory, and it is printed once: in the ::add-mask:: command that tells the
# runner to hide it, on stdout, which no file receives.
#
# ORDER, and why:
#   1. both Workers (relay, then proxy). The relay's gates and its self-call
#      headers read the same binding, so the relay is consistent with itself
#      the moment it changes; the proxy follows a second later.
#   2. this repo's Actions secret, through the Courier.
#   3. the siblings' Actions secrets (field-laboratory, jubilant-bassoon).
#   4. a live probe: the NEW value passes both gates, the OLD one is refused by
#      both. The refusal is the half that proves a rotation rather than a
#      second valid value added beside the first.
# ANY failure from step 1 on writes the OLD value back to every place already
# changed and exits non-zero. A half-rotated state, where the Workers and the
# callers disagree, is the one outcome this must never leave behind.
#
# Apart from that command it prints only status lines and the SHA-256 of the new
# value, which goes into docs/exposed-secrets.sha256 at a count of 0 so the value
# can never be committed.
#
# --rotate-logged <file> is what the workflow runs: it makes the value, masks it,
# runs --rotate with its output copied to <file> (which the workflow commits to
# this public repo), and deletes <file> if it holds the value.
#
# A relay deploy keeps the value it was queued with and copies it to the siblings
# near its end, so two more modes guard that: --refuse-while-deploying (the
# workflow, before rotating) and --is-current (deploy.yml, before copying).
#
# --self-test runs every path against a fake transport: success, and a failure
# at each step, asserting what was rolled back.
set -u
WORKERS=(field-relay-nba field-claude-proxy)
SIBLINGS=(field-laboratory jubilant-bassoon)
CURL=${CURL:-curl}                 # injectable, for --self-test
PROBE=${PROBE:-scripts/probe-relay-secret-gates.sh}
SETTLE=${SETTLE:-15}
RELAY=${RELAY_BASE:-https://field-relay-nba.jeffunglesbee.workers.dev}
GH=${GH:-gh}

put_worker() {  # worker value -> 0 on HTTP 200/201
  local code
  code=$($CURL -s --max-time 30 -o /dev/null -w '%{http_code}' -X PUT \
    "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/workers/scripts/$1/secrets" \
    -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" -H 'Content-Type: application/json' \
    -d "$(jq -cn --arg v "$2" '{name:"RELAY_SHARED_SECRET",text:$v,type:"secret_text"}')")
  [ "$code" = 200 ] || [ "$code" = 201 ]
}
put_repo() {  # repo value -> 0 when the Courier says ok
  local out
  out=$($CURL -s --max-time 30 -X POST https://field-deploy.jeffunglesbee.workers.dev/secret \
    -H "Authorization: Bearer ${OIDC_TOKEN}" -H 'Content-Type: application/json' \
    -d "$(jq -cn --arg r "$1" --arg v "$2" '{repo:$r,name:"RELAY_SHARED_SECRET",value:$v}')")
  printf '%s' "$out" | grep -q '"ok":true'
}

CHANGED=()   # every place already holding the NEW value, in write order
rollback() {
  echo "ROLLBACK: writing the OLD value back to ${#CHANGED[@]} place(s)"
  local bad=0
  for place in "${CHANGED[@]}"; do
    case "$place" in
      worker:*) put_worker "${place#worker:}" "$OLD" && echo "  restored ${place}" || { echo "  FAILED to restore ${place}"; bad=1; } ;;
      repo:*)   put_repo   "${place#repo:}"   "$OLD" && echo "  restored ${place}" || { echo "  FAILED to restore ${place}"; bad=1; } ;;
    esac
  done
  [ "$bad" = 0 ] && echo "ROLLBACK complete: every place holds the old value again" \
                 || echo "ROLLBACK INCOMPLETE — the places above that failed to restore need a human"
  exit 1
}

rotate() {
  : "${OLD:?the current value is required (secrets.RELAY_SHARED_SECRET)}"
  : "${CLOUDFLARE_API_TOKEN:?}" "${CLOUDFLARE_ACCOUNT_ID:?}" "${OIDC_TOKEN:?}"
  # Made by logged(), outside the pipeline that writes the committed log.
  NEW=${NEW_SECRET:?the new value is required: run --rotate-logged, which makes and masks it}
  [ ${#NEW} -ge 32 ] || { echo "the new value is too short; nothing changed"; exit 1; }
  [ "$NEW" != "$OLD" ] || { echo "the new value equals the old; nothing changed"; exit 1; }

  for w in "${WORKERS[@]}"; do
    if put_worker "$w" "$NEW"; then CHANGED+=("worker:$w"); echo "  worker $w: new value written"
    else echo "  worker $w: write FAILED"; CHANGED+=("worker:$w"); rollback; fi
  done
  for r in field-relay-nba "${SIBLINGS[@]}"; do
    if put_repo "$r" "$NEW"; then CHANGED+=("repo:$r"); echo "  repo $r: new value written"
    else echo "  repo $r: write FAILED"; CHANGED+=("repo:$r"); rollback; fi
  done

  echo "  settling ${SETTLE}s before the live probe"
  sleep "$SETTLE"
  if ! RELAY_SHARED_SECRET="$NEW" OLD_SECRET="$OLD" bash "$PROBE"; then
    echo "  the live probe FAILED with the new value"
    rollback
  fi
  echo "ROTATED: the new value is live in ${#CHANGED[@]} places and the old one is refused"
  echo "new value sha256: $(printf '%s' "$NEW" | sha256sum | cut -d' ' -f1)"
}

logged() {  # the path of the log the workflow commits
  local log=${1:?the path of the log to write} new rc
  new=${NEW_OVERRIDE:-$(openssl rand -hex 24)}
  [ ${#new} -ge 32 ] || { echo "could not make a new value; nothing changed"; exit 1; }
  # Stdout only, never the log: this command carries the value.
  [ -n "${GITHUB_ACTIONS:-}" ] && echo "::add-mask::$new"
  { echo "=== relay secret rotation  utc=$(date -u +%FT%TZ) ==="
    NEW_SECRET="$new" bash "$0" --rotate
  } 2>&1 | tee "$log"
  rc=${PIPESTATUS[0]}
  # The last check before the next step commits the log. What --rotate did stands.
  if grep -qF -- "$new" "$log"; then
    rm -f "$log"
    echo "the log held the new value, so it was deleted; the lines above say what the rotation did"
    exit 1
  fi
  exit "$rc"
}

is_current() {  # 0 only when the relay accepts RELAY_SHARED_SECRET now
  local code
  code=$($CURL -sS --max-time 30 -o /dev/null -w '%{http_code}' -X POST "$RELAY/d1/execute" \
    -H "X-FIELD-Relay: ${RELAY_SHARED_SECRET:?}" -H 'Content-Type: application/json' -d '{"sql":"SELECT 1 AS ok"}')
  [ "$code" = 200 ]
}

refuse_while_deploying() {  # 0 only when every run of deploy.yml has finished
  local left
  left=$($GH api "repos/${GITHUB_REPOSITORY:?}/actions/workflows/deploy.yml/runs?per_page=30" \
    --jq '[.workflow_runs[] | select(.status != "completed")] | length') \
    || { echo "could not list the relay's deploy runs; nothing changed"; return 1; }
  [ "$left" = 0 ] && return 0
  echo "relay deploy runs not finished: $left. Each would copy the current secret back over the new one."
  echo "Nothing changed. Run this again when the deploy has finished."
  return 1
}

if [ "${1:-}" = "--self-test" ]; then
  T=$(mktemp -d)
  cat > "$T/fake-curl" <<'FAKE'
#!/usr/bin/env bash
# Records each call as "<kind> <target> <value>" and fails the call named in FAIL_AT.
args="$*"; kind=""; target=""
# The relay's own route: 200 only for the value named in FAKE_CURRENT.
case "$args" in */d1/execute*)
  [ -n "${FAKE_DOWN:-}" ] && exit 7
  case "$args" in *"X-FIELD-Relay: ${FAKE_CURRENT} "*) printf 200 ;; *) printf 401 ;; esac; exit 0 ;; esac
case "$args" in
  *workers/scripts/*) kind=worker; target=$(printf '%s' "$args" | sed -E 's#.*workers/scripts/([^/]+)/secrets.*#\1#') ;;
  *field-deploy*)     kind=repo;   target=$(printf '%s' "$args" | sed -E 's#.*"repo":"([^"]+)".*#\1#') ;;
esac
value=$(printf '%s' "$args" | sed -E 's#.*"(text|value)":"([^"]+)".*#\2#')
n=$(( $(wc -l < "$CALLS" 2>/dev/null || echo 0) + 1 ))
echo "$kind $target $value" >> "$CALLS"
if [ "${FAIL_AT:-}" = "$kind:$target" ] && [ "$value" != "$OLD" ]; then
  [ "$kind" = worker ] && printf 500 || printf '{"ok":false}'; exit 0
fi
[ "$kind" = worker ] && printf 200 || printf '{"ok":true}'
FAKE
  chmod +x "$T/fake-curl"
  printf '#!/usr/bin/env bash\n[ "${PROBE_FAIL:-}" = 1 ] && exit 1; exit 0\n' > "$T/fake-probe"; chmod +x "$T/fake-probe"
  # Every case runs as it does on a runner, with GITHUB_ACTIONS set. The first run
  # made there (52442546525) failed 0/6 on a line no local run had ever printed.
  printf '#!/usr/bin/env bash\necho "probe saw $RELAY_SHARED_SECRET"; exit 0\n' > "$T/leaky-probe"; chmod +x "$T/leaky-probe"
  fails=0; n=0
  run() {  # label, FAIL_AT, PROBE_FAIL, want_exit, want_final_values_all
    n=$((n + 1)); : > "$T/calls"
    out=$(GITHUB_ACTIONS=true CURL="$T/fake-curl" PROBE="$T/fake-probe" SETTLE=0 CALLS="$T/calls" FAIL_AT="$2" PROBE_FAIL="$3" \
      OLD=old-value-0123456789abcdef0123 NEW_SECRET=new-value-fedcba9876543210fedcba98 \
      CLOUDFLARE_API_TOKEN=t CLOUDFLARE_ACCOUNT_ID=a OIDC_TOKEN=o bash "$0" --rotate 2>&1); rc=$?
    # The LAST value written to each place is what that place holds now.
    final=$(awk '{last[$1" "$2]=$3} END {for (k in last) print k, last[k]}' "$T/calls" | sort)
    held=$(printf '%s\n' "$final" | awk '{print $3}' | sort -u | tr '\n' ' ')
    places=$(printf '%s\n' "$final" | grep -c .)
    ok=1
    [ "$rc" = "$4" ] || ok=0
    # Success must reach all five places; a failure must not leave any place it
    # touched on the new value, whichever places those were.
    [ "$4" != 0 ] || [ "$places" = 5 ] || ok=0
    [ "$held" = "$5 " ] || ok=0
    printf '%s' "$out" | grep -q 'new-value-fedcba' && ok=0   # the value is never printed
    if [ "$ok" = 1 ]; then echo "  ok   $1 (exit $rc; every place holds $5)"
    else echo "  FAIL $1: exit $rc want $4; places hold [$held] want [$5]"; fails=$((fails + 1)); fi
  }
  run 'success writes the new value everywhere'          ''                    0 0 'new-value-fedcba9876543210fedcba98'
  run 'the relay Worker write fails'                     'worker:field-relay-nba'    0 1 'old-value-0123456789abcdef0123'
  run 'the proxy Worker write fails'                     'worker:field-claude-proxy' 0 1 'old-value-0123456789abcdef0123'
  run 'this repo secret write fails'                     'repo:field-relay-nba'      0 1 'old-value-0123456789abcdef0123'
  run 'a sibling write fails'                            'repo:jubilant-bassoon'     0 1 'old-value-0123456789abcdef0123'
  run 'the live probe fails after every write'           ''                    1 1 'old-value-0123456789abcdef0123'
  # --rotate-logged is what the workflow runs, and its log is committed to this
  # public repo. The value may appear on stdout in the mask command and nowhere
  # in the log.
  logged_case() {  # label, probe, PROBE_FAIL, want_exit, line the log must hold ('' = no log may be left)
    n=$((n + 1)); : > "$T/calls"; rm -f "$T/log"
    out=$(GITHUB_ACTIONS=true CURL="$T/fake-curl" PROBE="$2" SETTLE=0 CALLS="$T/calls" FAIL_AT="" PROBE_FAIL="$3" \
      OLD=old-value-0123456789abcdef0123 NEW_OVERRIDE=new-value-fedcba9876543210fedcba98 \
      CLOUDFLARE_API_TOKEN=t CLOUDFLARE_ACCOUNT_ID=a OIDC_TOKEN=o bash "$0" --rotate-logged "$T/log" 2>&1); rc=$?
    ok=1
    [ "$rc" = "$4" ] || ok=0
    [ "$(printf '%s\n' "$out" | head -n 1)" = '::add-mask::new-value-fedcba9876543210fedcba98' ] || ok=0
    if [ -n "$5" ]; then
      grep -q -- "$5" "$T/log" 2>/dev/null || ok=0
      grep -q 'new-value-fedcba' "$T/log" 2>/dev/null && ok=0
      [ "$(printf '%s\n' "$out" | grep -c 'new-value-fedcba')" = 1 ] || ok=0
    else
      [ ! -e "$T/log" ] || ok=0
    fi
    if [ "$ok" = 1 ]; then echo "  ok   $1 (exit $rc)"; else echo "  FAIL $1: exit $rc want $4"; fails=$((fails + 1)); fi
  }
  logged_case 'a logged success keeps the value out of the log'   "$T/fake-probe"  '' 0 'ROTATED'
  logged_case 'a logged rollback keeps the value out of the log'  "$T/fake-probe"  1  1 'ROLLBACK complete'
  logged_case 'a log that holds the value is deleted, and fails'  "$T/leaky-probe" '' 1 ''
  # The script can only keep the log clean if the workflow lets it write the log.
  n=$((n + 1)); wf="$(dirname "$0")/../.github/workflows/rotate-relay-secret.yml"
  if grep -q 'rotate-relay-secret\.sh --rotate-logged ' "$wf" && ! grep -Eq 'rotate-relay-secret\.sh --rotate($|[^-])' "$wf"; then
    echo "  ok   the workflow runs --rotate-logged and never --rotate"
  else echo "  FAIL the workflow must run --rotate-logged and never --rotate"; fails=$((fails + 1)); fi
  # A relay deploy keeps the value it was queued with and copies it to the two
  # sibling repos about half an hour later.
  row() {  # label, got exit, want exit
    n=$((n + 1))
    if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1: exit $2 want $3"; fails=$((fails + 1)); fi
  }
  current() {  # the value this run holds, the value the relay accepts, [down] -> exit code of --is-current
    CURL="$T/fake-curl" CALLS="$T/calls" RELAY_SHARED_SECRET="$1" FAKE_CURRENT="$2" FAKE_DOWN="${3:-}" bash "$0" --is-current >/dev/null 2>&1; echo $?
  }
  row 'a value the relay accepts is current'            "$(current held-value held-value)"      0
  row 'a value rotated away is not current'             "$(current held-value newer-value)"     1
  row 'no answer from the relay is not current'         "$(current held-value held-value down)" 1
  printf '#!/usr/bin/env bash\n[ -n "${FAKE_GH_FAILS:-}" ] && exit 1; echo "$FAKE_UNFINISHED"\n' > "$T/fake-gh"; chmod +x "$T/fake-gh"
  deploying() {  # unfinished deploy runs, [gh fails] -> exit code of --refuse-while-deploying
    GH="$T/fake-gh" GITHUB_REPOSITORY=o/r FAKE_UNFINISHED="$1" FAKE_GH_FAILS="${2:-}" bash "$0" --refuse-while-deploying >/dev/null 2>&1; echo $?
  }
  row 'with no deploy unfinished the rotation may start' "$(deploying 0)"     0
  row 'an unfinished deploy refuses the rotation'        "$(deploying 1)"     1
  row 'a list that cannot be read refuses the rotation'  "$(deploying 0 yes)" 1
  # The two places those are used.
  root="$(dirname "$0")/.."
  row 'the rotation workflow refuses before it rotates' "$(awk '/--refuse-while-deploying/{g=NR} /--rotate-logged "/{r=NR} END{print (g && r && g<r) ? 0 : 1}' "$root/.github/workflows/rotate-relay-secret.yml")" 0
  row 'deploy.yml copies the secret only when it is current' "$(awk '/--is-current; then/{g=NR} /^ *bash scripts\/distribute-relay-secret\.sh/{d=NR; c++} /run: bash scripts\/distribute-relay-secret\.sh/{u=1} END{print (c==1 && !u && g && d==g+1) ? 0 : 1}' "$root/.github/workflows/deploy.yml")" 0
  rm -rf "$T"
  echo "self-test: $((n - fails))/$n"
  [ "$fails" = 0 ]; exit $?
fi

if [ "${1:-}" = "--rotate" ]; then rotate; exit 0; fi
if [ "${1:-}" = "--rotate-logged" ]; then logged "${2:-}"; fi
if [ "${1:-}" = "--is-current" ]; then is_current; exit $?; fi
if [ "${1:-}" = "--refuse-while-deploying" ]; then refuse_while_deploying; exit $?; fi
echo "usage: rotate-relay-secret.sh --rotate-logged <file> | --rotate | --is-current | --refuse-while-deploying | --self-test"; exit 2
