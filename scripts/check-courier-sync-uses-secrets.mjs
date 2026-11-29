#!/usr/bin/env node
// Every Courier /secret sync must carry a shell variable, never a literal.
//
// The Courier (workers/field-deploy) writes a named GitHub Actions secret into
// a named repo, authenticated by OIDC. deploy.yml uses it four times. The value
// it sends is a shell expansion of `${{ secrets.X }}`, which is the whole point:
// the credential passes through the runner's memory and lands in no file.
//
// The regression this guards is small and tempting. RELAY_SHARED_SECRET is not
// set in this repository yet, so its sync step exits 1 with a message saying so.
// The one-line "fix" for that red step is to paste the value in place of the
// variable -- which would put the credential back into a committed workflow, in
// a repo where it already appears 27 times in src/index.js, days after
// field-laboratory's check:secrets failed for exactly that and was fixed.
//
// It also fails if the RELAY_SHARED_SECRET sync disappears: deleting the step is
// the other way to make a red step green, and field-laboratory's
// check:sport-vocabulary goes permanently blind if it does.
//
// --self-test mutates this workflow in memory and requires the check to go red.
// A regex over a 1,100-line YAML file proves nothing until it has been shown to
// fail on the thing it names.

import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

// Every workflow that calls the Courier, not just the first one. Added
// bootstrap-relay-secret.yml on 2026-08-24: it makes the same POST and was
// invisible to this check, which is the coverage gap that lets the next literal
// land in the file nobody scans.
// set-field-tonight-secret.yml added 2026-11-29. It was created 2026-11-27 (82fa59b5) as a one-shot for the field-tonight
// CLOUDFLARE_API_TOKEN sync and never added here, so this check's "every workflow calling the Courier is scanned" step went red
// and, being a pre-deploy gate, stopped every relay deploy after it: runs 1135 to 1139 (the four Phase 3 journalism commits among
// them) never reached "Deploy to Cloudflare Workers". It sends `$CF_TOKEN`, a variable, so scanning it passes; the self-test now
// proves a literal pasted into IT is caught (1c), which a join of the files never mutated.
const ONE_SHOT = '.github/workflows/set-field-tonight-secret.yml'
const WFS = [
  '.github/workflows/deploy.yml',
  ONE_SHOT,
]
const COURIER = 'field-deploy.jeffunglesbee.workers.dev/secret'

// THE RELAY SECRET'S SYNC MOVED INTO A SCRIPT, 2026-10-13. deploy.yml and the
// rotation both write it to field-laboratory AND jubilant-bassoon through
// scripts/distribute-relay-secret.sh, so the same two invariants are checked
// there: the value is the $RELAY_SECRET variable, never a literal, and deploy.yml
// still calls it for field-laboratory. bootstrap-relay-secret.yml left WFS the
// same day: it extracted the secret from src/index.js, which no longer holds it.
const SCRIPT = 'scripts/distribute-relay-secret.sh'
export const scriptVerdict = (scriptText, deployText) => ({
  posts: scriptText.includes(COURIER),
  valueIsVariable: /--arg value "\$RELAY_SECRET"/.test(scriptText),
  literalValue: /--arg value "[^$"][^"]*"/.test(scriptText),
  labCalled: /bash scripts\/distribute-relay-secret\.sh[^\n]*\bfield-laboratory\b/.test(deployText),
})

/**
 * Every Courier sync in the file, as { name, repo, value }. `value` is the raw
 * text between the escaped quotes -- a shell expansion begins with `$`.
 */
export const syncs = (yaml) => {
  const out = []
  const re = /\\"repo\\":\\"([^"\\]+)\\",\\"name\\":\\"([^"\\]+)\\",\\"value\\":\\"([^"\\]*)\\"/g
  let m
  while ((m = re.exec(yaml)) !== null) out.push({ repo: m[1], name: m[2], value: m[3] })
  return out
}

export const verdict = (list, sv = null) => {
  const literal = list.filter(s => !s.value.startsWith('$'))
  if (sv && sv.literalValue) literal.push({ name: 'RELAY_SHARED_SECRET', repo: SCRIPT, value: '(literal)' })
  const inline = list.some(s => s.name === 'RELAY_SHARED_SECRET' && s.repo === 'field-laboratory')
  const viaScript = !!(sv && sv.posts && sv.valueIsVariable && sv.labCalled)
  return { literal, hasRelaySync: inline || viaScript, total: list.length + (sv && sv.posts ? 1 : 0) }
}

let fail = 0
const check = (name, cond, detail = '') => {
  if (cond) console.log(`  ok   ${name}`)
  else { fail++; console.log(`  FAIL ${name}${detail ? '\n       ' + detail : ''}`) }
}

// Concatenated: the invariant is over the set of Courier calls in the repo, and
// which file each lives in does not change whether it may carry a literal.
const yaml = WFS.map(f => readFileSync(f, 'utf8')).join('\n')
const script = readFileSync(SCRIPT, 'utf8')

// Every workflow naming the Courier must be in WFS, or a new one can add an
// unscanned call. This is the check that keeps WFS honest.
const unscanned = execSync(
  `grep -rl ${JSON.stringify(COURIER)} .github/workflows/ || true`, { encoding: 'utf8' })
  .split('\n').map(x => x.trim()).filter(Boolean)
  .filter(f => !WFS.includes(f))

if (process.argv.includes('--self-test')) {
  console.log('self-test: the check rejects its own negative controls')

  // 1. A literal pasted in place of the variable, in the script that now sends it.
  const pasted = script.replace('--arg value "$RELAY_SECRET"', '--arg value "some-literal-value"')
  const a = verdict(syncs(yaml), scriptVerdict(pasted, yaml))
  check('a pasted literal is caught',
    pasted !== script && a.literal.length === 1 && a.literal[0].name === 'RELAY_SHARED_SECRET',
    `mutation changed nothing, or the check did not see it: ${JSON.stringify(a.literal)}`)

  // 1b. A literal pasted into an inline sync is still caught.
  const pastedInline = yaml.replace('\\"value\\":\\"$CF_TOKEN\\"', '\\"value\\":\\"some-literal-value\\"')
  const a2 = verdict(syncs(pastedInline), scriptVerdict(script, pastedInline))
  check('a pasted literal in an inline sync is caught',
    pastedInline !== yaml && a2.literal.length >= 1,
    `mutation changed nothing, or the check did not see it: ${JSON.stringify(a2.literal)}`)

  // 1c. A literal pasted into the field-tonight one-shot. Cases 1 and 1b mutate the FIRST match in the joined text, which is
  //     deploy.yml's; before this case nothing had ever shown the check can see a literal in the one-shot.
  const oneShotText = readFileSync(ONE_SHOT, 'utf8')
  const pastedOneShot = yaml.replace(oneShotText, () => oneShotText.replace('\\"value\\":\\"$CF_TOKEN\\"', () => '\\"value\\":\\"some-literal-value\\"'))
  const a3 = verdict(syncs(pastedOneShot), scriptVerdict(script, pastedOneShot))
  check('a pasted literal in the field-tonight one-shot is caught',
    pastedOneShot !== yaml && a3.literal.some(x => x.repo === 'field-tonight'),
    `mutation changed nothing, or the check did not see it: ${JSON.stringify(a3.literal)}`)

  // 2. The field-laboratory write deleted from deploy.yml.
  const dropped = yaml.replace(/(bash scripts\/distribute-relay-secret\.sh[^\n]*?)\s*\bfield-laboratory\b/, '$1')
  const b = verdict(syncs(dropped), scriptVerdict(script, dropped))
  check('a deleted RELAY_SHARED_SECRET sync is caught',
    dropped !== yaml && b.hasRelaySync === false,
    'removing the step is the other way to turn a red step green')

  // 3. Control: the real file must pass, or a check that reds everything would
  //    satisfy 1 and 2 while saying nothing.
  const c = verdict(syncs(yaml), scriptVerdict(script, yaml))
  check('the real workflow passes',
    c.literal.length === 0 && c.hasRelaySync === true,
    `literals=${JSON.stringify(c.literal)} relaySync=${c.hasRelaySync}`)
  check('and it found the syncs at all',
    c.total >= 4, `parsed ${c.total} Courier sync(s) — the pattern stopped matching`)
  check('and every workflow calling the Courier is in WFS',
    unscanned.length === 0, `unscanned: ${unscanned.join(', ')}`)
} else {
  console.log('Courier secret syncs carry variables, not values')
  const v = verdict(syncs(yaml), scriptVerdict(script, yaml))
  check(`${v.total} sync(s) parsed`, v.total >= 4,
    'the pattern stopped matching — a sync could be unchecked')
  check('no sync sends a literal', v.literal.length === 0,
    v.literal.map(s => `${s.name} → ${s.repo} sends a literal`).join('\n       '))
  check('RELAY_SHARED_SECRET still syncs to field-laboratory', v.hasRelaySync,
    'without it check:sport-vocabulary there is permanently blind')
  check('every workflow calling the Courier is scanned', unscanned.length === 0,
    `not in WFS: ${unscanned.join(', ')} — its Courier calls are unchecked`)
  if (!yaml.includes(COURIER)) { fail++; console.log('  FAIL the Courier endpoint is gone from this workflow') }
}

console.log(fail ? `\n${fail} failed` : '\nall passed')
process.exit(fail ? 1 : 0)
