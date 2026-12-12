#!/usr/bin/env node
// Which kind of GitHub token does a secret hold, and is it the one that was exposed?
//
// Written 2026-12-12 for the exposed-PAT question (codex incident exposed-pat-pre-rule80-history).
// The owner showed the settings page of a CLASSIC token named "FIELD Deploy": scopes repo and
// workflow, nothing else, expires 2027-05-16. Then said it was rotated. This asks the one
// question GitHub will answer about a token without a second credential: GET /user.
//
// WHAT IT PRINTS, AND ONLY THIS: the HTTP status, the login (public), the token CLASS (from a
// fixed prefix table, never a character of the value), the scopes header, the expiry header, and a
// verdict. The value is read from the environment, sent in one Authorization header, and never
// printed; any error text that carries it is scrubbed first (self-test case E5 plants it).
//
// HEADERS ARE READ CASE-INSENSITIVELY. outbox/create-field-laboratory-20260809T200051Z.json holds
// x_oauth_scopes: null for this same secret, and that null is NOT a measurement: the workflow that
// wrote it did `dict(r.headers).get("x-oauth-scopes")`, a case-sensitive lookup on a dict keyed
// by the server's own spelling (X-OAuth-Scopes), so it misses a header that is present. This file
// uses fetch's Headers.get, which is case-insensitive, and self-test case E3 puts the header in
// three spellings.
//
// WHAT A MATCH DOES NOT PROVE. A regenerated classic token keeps its scopes and may be given the
// same expiry, so "matches the exposed profile" cannot tell the old value from a regenerated one.
// A 401 can (the old value is dead). The verdict text says which of the two it is entitled to.
//
// COVERAGE (Rule 91), printed in the output: one secret, in one repository's Actions. It says
// nothing about the same secret in the other repos, the Deploy Courier Worker, or any other holder.
//
// Exit codes: 0 verdict reached and the token is dead or a different profile; 3 the exposed profile
// still authenticates (red on purpose); 1 inconclusive (missing value, network failure, odd status).
//
// Usage:  node scripts/pat-identity-probe.mjs [--env NAME] [--json FILE]      the probe
//         node scripts/pat-identity-probe.mjs --require-dead FILE             exit 0 only if that probe record says DEAD (4 if not, 1 if unreadable)
//         node scripts/pat-identity-probe.mjs --self-test                      the proof
// isLiveRecord() is exported for scripts/register-secret-hash.mjs, which imports it (no CLI flag of its own).

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const EXPOSED = Object.freeze({
  kind: 'classic',
  scopes: Object.freeze(['repo', 'workflow']),
  expiry: '2027-05-16',
  source: 'settings page shown by the owner 2026-12-12 (token "FIELD Deploy")',
});

// Fixed prefixes GitHub documents for its token formats. Only the CLASS leaves this function.
const PREFIX_CLASS = [
  ['github_pat_', 'fine-grained personal access token'],
  ['ghp_', 'classic personal access token'],
  ['gho_', 'OAuth access token'],
  ['ghu_', 'GitHub App user token'],
  ['ghs_', 'GitHub App installation token'],
  ['ghr_', 'GitHub App refresh token'],
];
export function classOfValue(value) {
  for (const [prefix, label] of PREFIX_CLASS) if (value.startsWith(prefix)) return label;
  return 'unrecognised format';
}

const DAY_MS = 24 * 60 * 60 * 1000;
// The settings page shows the date in the viewer's zone and the header is UTC, so the same expiry can
// differ by a day. Within one day counts as the same date; the raw header is printed beside it.
export function sameExpiry(headerValue, wantedDate) {
  if (headerValue === null) return false;
  const got = /^(\d{4}-\d{2}-\d{2})/.exec(headerValue);
  if (got === null) return false;
  const a = Date.parse(`${got[1]}T00:00:00Z`);
  const b = Date.parse(`${wantedDate}T00:00:00Z`);
  return Math.abs(a - b) <= DAY_MS;
}

export function parseScopes(headerValue) {
  if (headerValue === null) return null;
  return headerValue.split(',').map((s) => s.trim()).filter((s) => s.length > 0).sort();
}

export function sameSet(a, b) {
  if (a === null) return false;
  const x = [...a].sort();
  const y = [...b].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

// verdict(): the whole decision, from facts only. The wording says what the facts entitle us to say.
export function verdict(f) {
  if (f.status === 401) {
    return { code: 'DEAD', exit: 0, text: 'GitHub refuses this value (401). The secret holds a token that no longer authenticates: the exposed token cannot be this secret\'s current value if it was revoked, and anything that uses this secret is failing.' };
  }
  if (f.status !== 200) {
    return { code: 'INCONCLUSIVE', exit: 1, text: `GET /user answered ${f.status}, which this probe does not interpret. Nothing is concluded.` };
  }
  if (f.scopesHeader === null) {
    return { code: 'DIFFERENT-PROFILE', exit: 0, text: `Authenticates, and sends no X-OAuth-Scopes header: not a classic personal access token (class by prefix: ${f.valueClass}). The exposed token was classic, so this is not it.` };
  }
  const scopesMatch = sameSet(f.scopes, EXPOSED.scopes);
  const expiryMatches = sameExpiry(f.expiryHeader, EXPOSED.expiry);
  if (scopesMatch && expiryMatches) {
    return { code: 'MATCHES-EXPOSED-PROFILE', exit: 3, text: 'Authenticates as a classic token with scopes repo and workflow expiring on the exposed date. This is the exposed profile. It cannot tell the exposed value from a regenerated token given the same scopes and expiry; a 401 is the only proof the old value is dead.' };
  }
  return { code: 'DIFFERENT-PROFILE', exit: 0, text: `Authenticates as a classic token, but not the exposed profile (scopes match: ${scopesMatch}; expiry matches: ${expiryMatches}).` };
}

// scrub(): any text that is about to be printed has the value removed first.
export function scrub(text, secret) {
  if (secret.length === 0) return text;
  return text.split(secret).join('[value removed]');
}

// isDeadRecord(): the gate the dead-value workflow stands on. A probe record (the --json file) says DEAD or it does not; a file that
// is not a probe record is an error and not a "no", so a truncated or wrong file cannot read as a clean answer either way.
export function isDeadRecord(record) {
  if (record === null || typeof record !== 'object' || typeof record.verdict !== 'string') throw new Error('not a probe record: it has no verdict');
  return record.verdict === 'DEAD';
}

// isLiveRecord(): the gate register-secret-hash.mjs stands on, the mirror of isDeadRecord. A value may be filed as "the NEW secret" only if a
// fresh GET /user answered 200 AND the verdict is DIFFERENT-PROFILE. MATCHES-EXPOSED-PROFILE is also a 200 and is shut on purpose: a live token
// with the exposed profile may be the old value still authenticating, and the file must never call that the new one. A record without a verdict
// and a numeric status is an error and not a "no" (a truncated or wrong file cannot read as a clean answer either way).
export function isLiveRecord(record) {
  if (record === null || typeof record !== 'object' || typeof record.verdict !== 'string' || typeof record.status !== 'number') throw new Error('not a probe record: it needs a text verdict and a numeric status');
  return record.verdict === 'DIFFERENT-PROFILE' && record.status === 200;
}

// probe(): one GET, with the fetch function passed in so the self-test can drive it.
export async function probe(secret, doFetch) {
  const facts = {
    status: null, login: null, valueClass: classOfValue(secret),
    scopesHeader: null, scopes: null, expiryHeader: null, error: null,
  };
  let res;
  try {
    res = await doFetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'field-relay-nba-pat-identity-probe',
      },
    });
  } catch (e) {
    facts.error = scrub(String(e && e.message), secret);
    return facts;
  }
  facts.status = res.status;
  facts.scopesHeader = res.headers.get('x-oauth-scopes');
  facts.scopes = parseScopes(facts.scopesHeader);
  facts.expiryHeader = res.headers.get('github-authentication-token-expiration');
  if (res.status === 200) {
    const body = await res.json();
    facts.login = typeof body.login === 'string' ? body.login : null;
  }
  return facts;
}

export function render(f) {
  const v = f.error === null ? verdict(f) : { code: 'INCONCLUSIVE', exit: 1, text: `The request did not complete: ${f.error}` };
  const show = (x) => (x === null ? '(header absent)' : JSON.stringify(x));
  const lines = [
    `pat-identity-probe  ${new Date().toISOString()}`,
    `HTTP status          ${f.status === null ? '(no response)' : f.status}`,
    `login                ${f.login === null ? '(none)' : f.login}`,
    `class by prefix      ${f.valueClass}`,
    `X-OAuth-Scopes       ${show(f.scopesHeader)}`,
    `token expiry header  ${show(f.expiryHeader)}`,
    `exposed profile      ${EXPOSED.kind}; scopes ${EXPOSED.scopes.join(', ')}; expires ${EXPOSED.expiry}  (${EXPOSED.source})`,
    `VERDICT              ${v.code}`,
    v.text,
    'COVERAGE             checked 1 secret (RELAY_GH_PAT) in this repository\'s Actions. NOT checked: the same secret in the other four repositories, the Deploy Courier Worker, any Worker secret, any other holder of the old value.',
  ];
  return { text: lines.join('\n'), exit: v.exit, code: v.code };
}

// ---------------------------------------------------------------- self-test
// Built at run time: a 40-character ghp_ literal would be the shape of a real token in a committed file.
const CANARY = ['ghp', 'CANARY'.repeat(6) + '0000'].join('_');
function stubResponse(status, headers, body) {
  return { status, headers: new Headers(headers), json: async () => body };
}
async function selfTest() {
  let fail = 0;
  const check = (name, ok, detail) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`); };
  const run = async (resp, secret = CANARY) => render(await probe(secret, async () => resp));

  // E1 the exposed profile, header spelled as GitHub spells it
  let r = await run(stubResponse(200, { 'X-OAuth-Scopes': 'repo, workflow', 'github-authentication-token-expiration': '2027-05-16 00:00:00 UTC' }, { login: 'someone' }));
  check('E1 classic, repo+workflow, 2027-05-16 -> MATCHES-EXPOSED-PROFILE, exit 3', r.code === 'MATCHES-EXPOSED-PROFILE' && r.exit === 3, r.code);

  // E2 same scopes, different expiry
  r = await run(stubResponse(200, { 'x-oauth-scopes': 'repo, workflow', 'github-authentication-token-expiration': '2027-09-01 00:00:00 UTC' }, { login: 'someone' }));
  check('E2 same scopes, other expiry -> DIFFERENT-PROFILE, exit 0', r.code === 'DIFFERENT-PROFILE' && r.exit === 0, r.code);

  // E3 header present in three spellings must read the same (the 2026-08-09 lookup bug)
  for (const spelling of ['X-OAuth-Scopes', 'x-oauth-scopes', 'X-OAUTH-SCOPES']) {
    r = await run(stubResponse(200, { [spelling]: 'repo, workflow', 'github-authentication-token-expiration': '2027-05-16 00:00:00 UTC' }, { login: 'someone' }));
    check(`E3 header spelled ${spelling} is read`, r.code === 'MATCHES-EXPOSED-PROFILE', r.code);
  }

  // E4 no scopes header: not classic
  r = await run(stubResponse(200, { 'github-authentication-token-expiration': '2027-05-16 00:00:00 UTC' }, { login: 'someone' }), 'github_pat_ABCDEF');
  check('E4 no X-OAuth-Scopes -> DIFFERENT-PROFILE, says not classic', r.code === 'DIFFERENT-PROFILE' && /not a classic/.test(r.text), r.code);

  // E5 401, and a network error whose message carries the value
  r = await run(stubResponse(401, {}, { message: 'Bad credentials' }));
  check('E5a 401 -> DEAD, exit 0', r.code === 'DEAD' && r.exit === 0, r.code);
  const errResult = render(await probe(CANARY, async () => { throw new Error(`connect failed for Bearer ${CANARY}`); }));
  check('E5b network error -> INCONCLUSIVE, exit 1', errResult.code === 'INCONCLUSIVE' && errResult.exit === 1, errResult.code);
  check('E5c the value is not in a printed error', !errResult.text.includes(CANARY), 'value leaked');

  // E6 the value never appears in any rendering
  const outs = [await run(stubResponse(200, { 'x-oauth-scopes': 'repo' }, { login: 'someone' })), await run(stubResponse(403, {}, {})), await run(stubResponse(401, {}, {}))];
  check('E6 the value is in no rendering', outs.every((o) => !o.text.includes(CANARY)), 'value leaked');

  // E7 an odd status is inconclusive, not DEAD
  r = await run(stubResponse(503, {}, {}));
  check('E7 503 -> INCONCLUSIVE, exit 1', r.code === 'INCONCLUSIVE' && r.exit === 1, r.code);

  // E8 expiry one day off (viewer time zone) still the same date; two days off is not
  check('E8a expiry 2027-05-15 counts as the same date', sameExpiry('2027-05-15 23:00:00 UTC', EXPOSED.expiry), 'rejected');
  check('E8b expiry 2027-05-18 does not', !sameExpiry('2027-05-18 00:00:00 UTC', EXPOSED.expiry), 'accepted');
  check('E8c a missing expiry header does not match', !sameExpiry(null, EXPOSED.expiry), 'accepted');

  // E9 a scope set that is a superset or subset is not the exposed profile
  r = await run(stubResponse(200, { 'x-oauth-scopes': 'repo, workflow, delete_repo', 'github-authentication-token-expiration': '2027-05-16 00:00:00 UTC' }, { login: 'someone' }));
  check('E9a superset of scopes -> DIFFERENT-PROFILE', r.code === 'DIFFERENT-PROFILE', r.code);
  r = await run(stubResponse(200, { 'x-oauth-scopes': 'repo', 'github-authentication-token-expiration': '2027-05-16 00:00:00 UTC' }, { login: 'someone' }));
  check('E9b subset of scopes -> DIFFERENT-PROFILE', r.code === 'DIFFERENT-PROFILE', r.code);

  // E10 prefix classes, and only classes
  check('E10 prefix table', classOfValue('ghp_x') === 'classic personal access token' && classOfValue('github_pat_x') === 'fine-grained personal access token' && classOfValue('zzz') === 'unrecognised format', 'wrong class');

  // E12 the dead-value gate: only the verdict DEAD opens it, and a file that is not a probe record is an error
  check('E12a DEAD opens the gate', isDeadRecord({ verdict: 'DEAD' }) === true, 'closed');
  check('E12b MATCHES-EXPOSED-PROFILE keeps it shut (a live token is never filed as the dead one)', isDeadRecord({ verdict: 'MATCHES-EXPOSED-PROFILE' }) === false, 'open');
  check('E12c DIFFERENT-PROFILE keeps it shut', isDeadRecord({ verdict: 'DIFFERENT-PROFILE' }) === false, 'open');
  check('E12d INCONCLUSIVE keeps it shut', isDeadRecord({ verdict: 'INCONCLUSIVE' }) === false, 'open');
  for (const [name, bad] of [['an empty object', {}], ['null', null], ['a verdict that is not text', { verdict: 7 }]]) {
    let threw = false;
    try { isDeadRecord(bad); } catch (e) { threw = true; }
    check(`E12e ${name} is an error, not a no`, threw, 'returned an answer');
  }

  // E13 the live-value gate: only a 200 whose verdict is DIFFERENT-PROFILE opens it
  check('E13a a 200 DIFFERENT-PROFILE opens the gate', isLiveRecord({ verdict: 'DIFFERENT-PROFILE', status: 200 }) === true, 'closed');
  check('E13b MATCHES-EXPOSED-PROFILE keeps it shut (the old value still authenticating is never filed as the new one)', isLiveRecord({ verdict: 'MATCHES-EXPOSED-PROFILE', status: 200 }) === false, 'open');
  check('E13c DEAD keeps it shut', isLiveRecord({ verdict: 'DEAD', status: 401 }) === false, 'open');
  check('E13d INCONCLUSIVE keeps it shut', isLiveRecord({ verdict: 'INCONCLUSIVE', status: 503 }) === false, 'open');
  check('E13e DIFFERENT-PROFILE without a 200 keeps it shut', isLiveRecord({ verdict: 'DIFFERENT-PROFILE', status: 403 }) === false, 'open');
  for (const [name, bad] of [['an empty object', {}], ['null', null], ['a verdict with no status', { verdict: 'DIFFERENT-PROFILE' }], ['a status that is text', { verdict: 'DIFFERENT-PROFILE', status: '200' }]]) {
    let threw = false;
    try { isLiveRecord(bad); } catch (e) { threw = true; }
    check(`E13f ${name} is an error, not a no`, threw, 'returned an answer');
  }

  // E11 the output states its own coverage
  check('E11 the rendering carries a COVERAGE line naming what was not checked', /COVERAGE .*checked 1 secret.*NOT checked/.test(r.text), 'no coverage line');

  console.log(`\nself-test: ${fail === 0 ? 'ALL PASS' : `${fail} FAILED`}`);
  return fail === 0 ? 0 : 1;
}

// ---------------------------------------------------------------- main
async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) process.exit(await selfTest());
  const gateAt = argv.indexOf('--require-dead');
  if (gateAt !== -1) {
    let dead;
    try { dead = isDeadRecord(JSON.parse(fs.readFileSync(argv[gateAt + 1], 'utf8'))); }
    catch (e) { console.log(`pat-identity-probe --require-dead: cannot decide from ${argv[gateAt + 1]}: ${e.message}`); process.exit(1); }
    console.log(dead ? 'dead-value gate: the probe record says DEAD; proceeding' : 'dead-value gate: the probe record does not say DEAD; NOT proceeding');
    process.exit(dead ? 0 : 4);
  }
  const at = argv.indexOf('--env');
  const name = at === -1 ? 'RELAY_GH_PAT' : argv[at + 1];
  const jsonAt = argv.indexOf('--json');
  const secret = process.env[name];
  if (secret === undefined || secret.length === 0) {
    console.log(`pat-identity-probe: the environment variable ${name} is not set or is empty. Nothing was sent.`);
    process.exit(1);
  }
  const facts = await probe(secret, fetch);
  const out = render(facts);
  console.log(out.text);
  if (jsonAt !== -1) {
    const record = { at: new Date().toISOString(), verdict: out.code, status: facts.status, login: facts.login, valueClass: facts.valueClass, scopesHeader: facts.scopesHeader, expiryHeader: facts.expiryHeader, exposedProfile: EXPOSED };
    fs.writeFileSync(argv[jsonAt + 1], JSON.stringify(record, null, 2) + '\n');
  }
  process.exit(out.exit);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
