#!/usr/bin/env node
// Which Worker binding does an Actions secret become? The one decision sync-secret-to-worker.yml could not make while it only wrote
// same-name secrets to the two Workers this repo deploys.
//
// Written 2026-12-12 (docs/CC-CMD-2026-12-12-pat-regenerated-install.md, task 4, option ii). The Courier Worker `field-deploy` authenticates
// its callers by GitHub OIDC but acts on GitHub with its OWN Worker secret `GITHUB_PAT`, set once by hand and never since. The owner
// regenerated the classic token; the new value is the Actions secret `RELAY_GH_PAT`; the Courier still holds the dead one and answers
// `Public key 401: Bad credentials` on every /secret sync. GitHub forbids Actions secret names that start with GITHUB_, which is why the
// value lives under RELAY_GH_PAT and the Worker binding is named GITHUB_PAT: the two names differ, so this is a MAP, not a copy.
//
// THE RULES, each of them a refusal when broken:
//   field-relay-nba, field-claude-proxy   binding = the Actions secret's own name (the behaviour the workflow always had), and the name must
//                                         be a plain identifier so it cannot break the JSON body it is interpolated into.
//   field-deploy                          ONLY RELAY_GH_PAT, and it lands as GITHUB_PAT. Any other secret name is refused: this Worker can
//                                         write secrets into other repos, so a stray dispatch must not be able to hand it a Cloudflare token.
//   anything else                         refused.
//
// Prints one line, `binding=<NAME>`, on success (the workflow appends it to $GITHUB_OUTPUT) and a reason on stderr with exit 1 otherwise.
//
// Usage:  node scripts/worker-secret-target.mjs <worker> <secret_name>
//         node scripts/worker-secret-target.mjs --self-test

import { fileURLToPath } from 'node:url';

export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const COURIER = 'field-deploy';
export const COURIER_PAIR = { secret: 'RELAY_GH_PAT', binding: 'GITHUB_PAT' };
export const SAME_NAME_WORKERS = ['field-relay-nba', 'field-claude-proxy'];

// resolveBinding(): returns { ok: true, binding } or { ok: false, reason }.
export function resolveBinding(worker, secretName) {
  if (typeof secretName !== 'string' || !IDENT.test(secretName)) return { ok: false, reason: `secret name ${JSON.stringify(secretName)} is not a plain identifier` };
  if (worker === COURIER) {
    if (secretName !== COURIER_PAIR.secret) return { ok: false, reason: `${COURIER} accepts only ${COURIER_PAIR.secret} (it becomes ${COURIER_PAIR.binding}); '${secretName}' is refused` };
    return { ok: true, binding: COURIER_PAIR.binding };
  }
  if (SAME_NAME_WORKERS.includes(worker)) return { ok: true, binding: secretName };
  return { ok: false, reason: `unknown worker ${JSON.stringify(worker)}` };
}

// ---------------------------------------------------------------- self-test
function selfTest() {
  let fail = 0;
  const check = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`}`);
  };
  const bindingOf = (w, s) => { const r = resolveBinding(w, s); return r.ok ? r.binding : null; };
  const refused = (w, s) => resolveBinding(w, s).ok === false;

  // The mapping the whole change exists for.
  check('T1  field-deploy + RELAY_GH_PAT -> GITHUB_PAT', bindingOf('field-deploy', 'RELAY_GH_PAT'), 'GITHUB_PAT');
  // The behaviour the workflow always had, which must not move.
  check('T2a relay keeps the secret name (RELAY_SHARED_SECRET)', bindingOf('field-relay-nba', 'RELAY_SHARED_SECRET'), 'RELAY_SHARED_SECRET');
  check('T2b relay keeps RELAY_GH_PAT as RELAY_GH_PAT (no remap outside the Courier)', bindingOf('field-relay-nba', 'RELAY_GH_PAT'), 'RELAY_GH_PAT');
  check('T2c proxy keeps the secret name', bindingOf('field-claude-proxy', 'RELAY_SHARED_SECRET'), 'RELAY_SHARED_SECRET');
  check('T2d a same-name worker keeps case and digits exactly (Mixed_case_9)', bindingOf('field-relay-nba', 'Mixed_case_9'), 'Mixed_case_9');
  // The Courier takes one pair and nothing else.
  check('T3a field-deploy refuses CLOUDFLARE_API_TOKEN', refused('field-deploy', 'CLOUDFLARE_API_TOKEN'), true);
  check('T3b field-deploy refuses FIELD_MCP_SECRET', refused('field-deploy', 'FIELD_MCP_SECRET'), true);
  check('T3c field-deploy refuses GITHUB_PAT as an Actions name (the binding name is not a source name)', refused('field-deploy', 'GITHUB_PAT'), true);
  check('T3d field-deploy refuses a near-miss (RELAY_GH_PAT2)', refused('field-deploy', 'RELAY_GH_PAT2'), true);
  // Unknown Workers.
  check('T4a unknown worker refused', refused('field-evil', 'RELAY_GH_PAT'), true);
  check('T4b empty worker refused', refused('', 'RELAY_GH_PAT'), true);
  check('T4c undefined worker refused', refused(undefined, 'RELAY_GH_PAT'), true);
  // The name is interpolated into a JSON body, so it must be a plain identifier.
  check('T5a a quote in the name is refused', refused('field-relay-nba', 'A","type":"x'), true);
  check('T5b a space in the name is refused', refused('field-relay-nba', 'A B'), true);
  check('T5c a newline in the name is refused', refused('field-relay-nba', 'A\nB'), true);
  check('T5d an empty name is refused', refused('field-relay-nba', ''), true);
  check('T5e a leading digit is refused', refused('field-relay-nba', '1ABC'), true);
  check('T5f a non-string name is refused', refused('field-relay-nba', undefined), true);
  // A refusal carries a reason, never a binding.
  const r = resolveBinding('field-deploy', 'CLOUDFLARE_API_TOKEN');
  check('T6  a refusal has a reason and no binding', [r.ok, typeof r.reason, 'binding' in r], [false, 'string', false]);

  console.log(fail === 0 ? '\nself-test: all passed' : `\nself-test: ${fail} FAILED`);
  return fail === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  if (args[0] === '--self-test') process.exit(selfTest());
  const [worker, secretName] = args;
  const r = resolveBinding(worker, secretName);
  if (!r.ok) { console.error(`worker-secret-target: ${r.reason}`); process.exit(1); }
  console.log(`binding=${r.binding}`);
}
