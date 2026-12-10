#!/usr/bin/env node
/**
 * ONE-SHOT. Remove ONE secret binding from ONE Worker and prove it came out alone.
 *
 * Written 2026-12-10 for the owner's order to delete the relay Worker's
 * BallDontLie key (NO-BDL-A; "Delete it", the answer to the 2026-12-09 report that
 * `worker-secret-names.yml` run 48360717380 listed the binding as PRESENT on
 * field-relay-nba). This file and the workflow that runs it are removed in the
 * commit after the run is read; the log in outbox/ is the record.
 *
 * WHY THE SHAPE IS NARROW. A generic "delete any secret from any Worker" tool
 * would be one wrong input from taking the relay down (RELAY_SHARED_SECRET gates
 * every cron self-call). So: one Worker (the relay), upper-case binding names
 * only, never the control secret, only a secret_text binding, and a delete is
 * attempted only after the list has been read and trusted.
 *
 * WHAT IT PROVES, in the order it checks:
 *   1. the list before is readable and TRUSTED (the control FIELD_MCP_SECRET, put
 *      onto the relay by every deploy, is in it; same control as
 *      scripts/worker-secret-names.sh);
 *   2. the name is bound there as secret_text (otherwise nothing is deleted);
 *   3. DELETE .../secrets/<name> was sent once (never retried);
 *   4. the list after is readable and trusted, and lacks the name;
 *   5. the set difference before-minus-after is EXACTLY {name} and nothing was
 *      added: no other binding went with it. Names are compared, never values
 *      (the API returns none);
 *   6. the Worker still answers: GET <base>/health is HTTP 200.
 * Any other result exits 1.
 *
 * COVERAGE (Rule 91), printed in the run's own output: one name on one Worker.
 * It does not read what the deleted value was, does not look at any other
 * Worker, and does not prove that no consumer reads the name (the repository grep
 * and the deployed-code identity were measured separately and are recorded in the
 * session doc).
 *
 * usage: node scripts/retire-worker-secret.mjs <SECRET_NAME> <worker>
 *        node scripts/retire-worker-secret.mjs --self-test
 * env:   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID (never printed)
 */

export const CONTROL = { worker: 'field-relay-nba', name: 'FIELD_MCP_SECRET' };
export const BASES = { 'field-relay-nba': 'https://field-relay-nba.jeffunglesbee.workers.dev' };
const NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;

/** A Worker's secret list as a Map name -> type, or { ok:false, why }. */
export function parseList(body, worker) {
  if (!body || body.success !== true || !Array.isArray(body.result)) {
    return { ok: false, why: 'the answer is not a successful list' };
  }
  const map = new Map();
  for (const r of body.result) if (r && typeof r.name === 'string') map.set(r.name, String(r.type || ''));
  if (worker === CONTROL.worker && !map.has(CONTROL.name)) {
    return { ok: false, why: `the control ${CONTROL.name} is missing from the list, so the list is not what this thinks it is` };
  }
  return { ok: true, map };
}

const verdict = (v, why) => ({ verdict: v, why });

/** Pure. before/after are parseList results; deleted = { sent, status, success }; health = { status }. */
export function judge({ name, worker, before, after, deleted, health }) {
  if (!NAME_RE.test(String(name))) return verdict('REFUSED', `"${name}" is not an upper-case binding name`);
  if (!(worker in BASES)) return verdict('REFUSED', `"${worker}" is not a Worker this script is allowed to change`);
  if (worker === CONTROL.worker && name === CONTROL.name) return verdict('REFUSED', 'the control secret is never retired by this script');
  if (!before || !before.ok) return verdict('REFUSED', `the list before is unreadable: ${before && before.why}`);
  if (!before.map.has(name)) return verdict('NOTHING-TO-DO', `${name} is not bound on ${worker}; nothing was sent`);
  const type = before.map.get(name);
  if (type !== 'secret_text') return verdict('REFUSED', `${name} is bound as "${type}", not secret_text; nothing was sent`);
  if (!deleted || !deleted.sent) return verdict('FAILED', 'the delete was never sent');
  if (!after || !after.ok) return verdict('FAILED', `the list after is unreadable: ${after && after.why}`);
  if (after.map.has(name)) return verdict('FAILED', `${name} is still bound after the delete (the delete answered HTTP ${deleted.status}, success=${deleted.success})`);
  const removed = [...before.map.keys()].filter(k => !after.map.has(k)).sort();
  const added = [...after.map.keys()].filter(k => !before.map.has(k)).sort();
  // The name is in before (checked above) and not in after (checked above), so it is always in
  // `removed`: more than one entry means another binding went with it. Tests of `removed[0]` and of
  // `!== 1` were dead logic under that invariant, and a mutation of them could never be caught by any
  // input (both survived the first mutation runs), so the condition is the one that can differ.
  if (removed.length > 1 || added.length) {
    return verdict('FAILED', `before-minus-after is not exactly {${name}}: removed [${removed.join(', ')}], added [${added.join(', ')}]`);
  }
  if (!health || health.status !== 200) return verdict('FAILED', `the Worker's /health answered ${health && health.status}, not 200`);
  return verdict('RETIRED', `${name} is gone from ${worker}, nothing else went with it, and /health answers 200`);
}

export const exitCodeOf = (v) => (v === 'RETIRED' || v === 'NOTHING-TO-DO' ? 0 : 1);

async function getJson(fetchImpl, url, init) {
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(30000) });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { status: res.status, body };
}

/** The whole flow with an injectable fetch, so every branch can be run offline. */
export async function run({ name, worker, token, account, fetchImpl = fetch, healthTries = 3, pause = (ms) => new Promise(r => setTimeout(r, ms)) }) {
  const out = [];
  const say = (s) => out.push(s);
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${worker}/secrets`;
  const auth = { Authorization: `Bearer ${token}` };
  say(`=== retire worker secret  worker=${worker}  name=${name} ===`);

  const b = await getJson(fetchImpl, api, { headers: auth });
  const before = parseList(b.body, worker);
  say(`  before: HTTP ${b.status}; ${before.ok ? `${before.map.size} secret(s) listed; control ${worker === CONTROL.worker ? CONTROL.name + ' present' : 'n/a'}; ${name} ${before.map.has(name) ? 'PRESENT (' + before.map.get(name) + ')' : 'ABSENT'}` : 'UNREADABLE: ' + before.why}`);

  let deleted = { sent: false, status: 0, success: false };
  const pre = judge({ name, worker, before, after: null, deleted });
  if (pre.verdict === 'REFUSED' || pre.verdict === 'NOTHING-TO-DO') {
    say(`  delete: not sent`);
    return finish(out, pre, before, null, null);
  }

  const d = await getJson(fetchImpl, `${api}/${encodeURIComponent(name)}`, { method: 'DELETE', headers: auth });
  deleted = { sent: true, status: d.status, success: !!(d.body && d.body.success === true) };
  const errs = d.body && Array.isArray(d.body.errors) ? d.body.errors.map(e => `${e.code}:${String(e.message).slice(0, 80)}`).join('; ') : '';
  say(`  delete: sent once; HTTP ${d.status}; success=${deleted.success}${errs ? '; errors: ' + errs : ''}`);

  const a = await getJson(fetchImpl, api, { headers: auth });
  const after = parseList(a.body, worker);
  say(`  after : HTTP ${a.status}; ${after.ok ? `${after.map.size} secret(s) listed; ${name} ${after.map.has(name) ? 'PRESENT' : 'ABSENT'}` : 'UNREADABLE: ' + after.why}`);
  if (before.ok && after.ok) {
    const removed = [...before.map.keys()].filter(k => !after.map.has(k)).sort();
    const added = [...after.map.keys()].filter(k => !before.map.has(k)).sort();
    say(`  names compared before against after: removed [${removed.join(', ')}]; added [${added.join(', ')}]`);
  }

  let health = { status: 0, bytes: 0 };
  for (let i = 1; i <= healthTries; i++) {
    try {
      const res = await fetchImpl(`${BASES[worker]}/health`, { signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      health = { status: res.status, bytes: text.length };
    } catch { health = { status: 0, bytes: 0 }; }
    if (health.status === 200) break;
    if (i < healthTries) await pause(5000);
  }
  say(`  health: GET ${BASES[worker]}/health -> HTTP ${health.status}, ${health.bytes} bytes`);

  return finish(out, judge({ name, worker, before, after, deleted, health }), before, after, health);
}

function finish(out, j, before, after, health) {
  out.push(`  verdict: ${j.verdict}: ${j.why}`);
  out.push(`  coverage: one name on one Worker; the other bindings were compared by name before and after, never by value (the API returns none).`);
  return { out, verdict: j.verdict, code: exitCodeOf(j.verdict) };
}

// ---------------------------------------------------------------------------
// SELF-TEST. Every verdict is reached, on purpose, by an input built to reach it,
// and the RETIRED path is also reached through the whole flow on a stub of the API.
// A check that has only ever passed has proven nothing (Rule 90).
// ---------------------------------------------------------------------------
function stubApi({ secrets, deleteMode = 'ok', healthStatus = 200, listOk = true }) {
  const state = new Map(secrets.map(([n, t]) => [n, t]));
  const calls = [];
  const json = (status, body) => ({ status, json: async () => body, text: async () => JSON.stringify(body) });
  const listBody = () => ({ success: true, errors: [], result: [...state].map(([name, type]) => ({ name, type })) });
  const fetchImpl = async (url, init = {}) => {
    const method = init.method || 'GET';
    calls.push(`${method} ${url.replace(/^https:\/\/[^/]+/, '')}`);
    if (url.includes('/health')) return { status: healthStatus, text: async () => 'ok-body', json: async () => ({}) };
    const m = url.match(/\/secrets\/([^/?]+)$/);
    if (method === 'DELETE' && m) {
      const n = decodeURIComponent(m[1]);
      if (deleteMode === 'ok') { state.delete(n); return json(200, { success: true, errors: [], result: null }); }
      if (deleteMode === 'refused') return json(403, { success: false, errors: [{ code: 10000, message: 'Authentication error' }], result: null });
      if (deleteMode === 'lies') return json(200, { success: true, errors: [], result: null });
      if (deleteMode === 'takes-two') { state.delete(n); state.delete('RELAY_SHARED_SECRET'); return json(200, { success: true, errors: [], result: null }); }
    }
    if (method === 'GET') return listOk ? json(200, listBody()) : json(500, { success: false, errors: [{ code: 1, message: 'boom' }], result: null });
    return json(404, { success: false });
  };
  return { fetchImpl, calls, state };
}

const R = (names) => ({ ok: true, map: new Map(names.map(n => [n, 'secret_text'])) });

async function selfTest() {
  let n = 0, bad = 0;
  const eq = (label, got, want) => {
    n++;
    if (JSON.stringify(got) === JSON.stringify(want)) console.log(`  PASS  ${label} -> ${JSON.stringify(got)}`);
    else { bad++; console.log(`  FAIL  ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
  };
  const C = 'FIELD_MCP_SECRET', K = 'RELAY_SHARED_SECRET', T = 'TARGET_SECRET';
  const base = { name: T, worker: 'field-relay-nba', deleted: { sent: true, status: 200, success: true }, health: { status: 200 } };

  // judge, one case per verdict and per way to fail
  eq('retired: only the name left, health 200', judge({ ...base, before: R([C, K, T]), after: R([C, K]) }).verdict, 'RETIRED');
  eq('nothing to do: not bound before', judge({ ...base, before: R([C, K]), after: R([C, K]) }).verdict, 'NOTHING-TO-DO');
  eq('refused: the before list is unreadable', judge({ ...base, before: { ok: false, why: 'x' }, after: R([C]) }).verdict, 'REFUSED');
  eq('refused: bound as another type', judge({ ...base, before: { ok: true, map: new Map([[C, 'secret_text'], [T, 'secret_key']]) }, after: R([C]) }).verdict, 'REFUSED');
  eq('refused: a lower-case name', judge({ ...base, name: 'target', before: R([C, T]), after: R([C]) }).verdict, 'REFUSED');
  eq('refused: the control secret', judge({ ...base, name: C, before: R([C, K]), after: R([K]) }).verdict, 'REFUSED');
  eq('refused: a Worker not on the list', judge({ ...base, worker: 'field-claude-proxy', before: R([T]), after: R([]) }).verdict, 'REFUSED');
  eq('failed: still bound after the delete', judge({ ...base, before: R([C, K, T]), after: R([C, K, T]) }).verdict, 'FAILED');
  eq('failed: another binding went with it', judge({ ...base, before: R([C, K, T]), after: R([C]) }).verdict, 'FAILED');
  // The next case exists because a mutation survived the first draft: with the name sorting
  // AFTER the other removed binding, removed[0] !== name caught the collateral by accident of
  // alphabetical order. With the name sorting FIRST, only the length check can catch it.
  eq('failed: another binding went with it, sorting after the name', judge({ ...base, name: 'AAA_RETIRED', before: R(['AAA_RETIRED', C, K]), after: R([C]) }).verdict, 'FAILED');
  eq('failed: a binding appeared', judge({ ...base, before: R([C, T]), after: R([C, K]) }).verdict, 'FAILED');
  eq('failed: the after list is unreadable', judge({ ...base, before: R([C, T]), after: { ok: false, why: 'x' } }).verdict, 'FAILED');
  eq('failed: health is not 200', judge({ ...base, before: R([C, K, T]), after: R([C, K]), health: { status: 503 } }).verdict, 'FAILED');
  eq('failed: the delete was never sent', judge({ ...base, before: R([C, K, T]), after: R([C, K]), deleted: { sent: false } }).verdict, 'FAILED');
  eq('exit codes: only RETIRED and NOTHING-TO-DO are 0', ['RETIRED', 'NOTHING-TO-DO', 'REFUSED', 'FAILED'].map(exitCodeOf), [0, 0, 1, 1]);

  // parseList: a list that cannot be trusted
  eq('parseList: success false', parseList({ success: false, result: [] }, 'field-claude-proxy').ok, false);
  eq('parseList: relay list without the control is untrusted', parseList({ success: true, result: [{ name: K, type: 'secret_text' }] }, 'field-relay-nba').ok, false);
  eq('parseList: relay list with the control is trusted', parseList({ success: true, result: [{ name: C, type: 'secret_text' }] }, 'field-relay-nba').ok, true);

  // the whole flow on a stub of the API
  const flow = async (label, opts, want, wantCalls) => {
    const s = stubApi(opts);
    const r = await run({ name: T, worker: 'field-relay-nba', token: 'TOKEN-NOT-PRINTED', account: 'ACCT', fetchImpl: s.fetchImpl, healthTries: 1, pause: async () => {} });
    eq(`flow ${label}: verdict`, r.verdict, want);
    if (wantCalls) eq(`flow ${label}: requests sent`, s.calls.map(c => c.split(' ')[0] + ' ' + c.split('/').slice(-1)[0]), wantCalls);
    eq(`flow ${label}: the token is never printed`, r.out.join('\n').includes('TOKEN-NOT-PRINTED'), false);
    return r;
  };
  const sec = [[C, 'secret_text'], [K, 'secret_text'], [T, 'secret_text']];
  await flow('normal', { secrets: sec }, 'RETIRED', ['GET secrets', 'DELETE ' + T, 'GET secrets', 'GET health']);
  await flow('the delete is refused', { secrets: sec, deleteMode: 'refused' }, 'FAILED', null);
  await flow('the delete answers ok and changes nothing', { secrets: sec, deleteMode: 'lies' }, 'FAILED', null);
  await flow('the delete takes a second binding', { secrets: sec, deleteMode: 'takes-two' }, 'FAILED', null);
  await flow('health is down', { secrets: sec, healthStatus: 503 }, 'FAILED', null);
  const nothing = await flow('not bound', { secrets: [[C, 'secret_text'], [K, 'secret_text']] }, 'NOTHING-TO-DO', ['GET secrets']);
  eq('flow not bound: no DELETE was sent', nothing.out.some(l => l.includes('delete: sent')), false);
  await flow('the list is unreadable', { secrets: sec, listOk: false }, 'REFUSED', ['GET secrets']);

  console.log(`self-test: ${n - bad}/${n}`);
  console.log('COVERAGE: the verdict function and the flow, both against synthetic data and a stub of the API. It does not call Cloudflare and does not prove the real API answers these shapes.');
  process.exit(bad ? 1 : 0);
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  if (args[0] === '--self-test') {
    await selfTest();
  } else {
    const [name, worker] = args;
    const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (!name || !worker || !token || !account) {
      console.error('usage: retire-worker-secret.mjs <SECRET_NAME> <worker>   (env CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID)');
      process.exit(2);
    }
    const r = await run({ name, worker, token, account });
    console.log(r.out.join('\n'));
    process.exit(r.code);
  }
}
