// Task 3 of CC-CMD-2026-10-14-push-cron-gambit-path.md: read the USPTO's own assignment record for
// US 9,421,446, 9,744,427 and 10,328,326, not a search summary.
//
// WHY A RUNNER: assignment.uspto.gov is a JavaScript app (a fetch returns "Loading...", measured
// 2026-12-07) and this sandbox's curl cannot reach it. A GitHub Actions runner has open egress.
//
// COVERAGE IS PRINTED, NOT IMPLIED (Rule 91): the result says how many endpoints were asked, how many
// answered, and for each of the three patents whether the word RUWT appears in the answer. A CONTROL
// (a patent that is not RUWT's) must answer 200 with content and NOT mention RUWT, or a "yes" for the
// three proves nothing (Rule 90).
import fs from 'node:fs';

const TARGETS = [
  { label: "'446", n: '9421446' },
  { label: "'427", n: '9744427' },
  { label: "'326", n: '10328326' },
  { label: 'control (not RUWT)', n: '9000000' },
];
const BASES = [
  n => `https://assignment-api.uspto.gov/patent/lookup?query=${n}&filter=PatentNumber`,
];
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const ACCEPTS = ['application/json', 'application/xml', 'text/html'];

const results = [];
for (const t of TARGETS) {
  for (const mk of BASES) {
    for (const accept of ACCEPTS) {
      const url = mk(t.n);
      const row = { target: t.label, number: t.n, url, accept };
      try {
        const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
        const body = await r.text();
        Object.assign(row, {
          status: r.status, contentType: r.headers.get('content-type'), bytes: body.length,
          mentionsRuwt: /ruwt/i.test(body), head: body.slice(0, 1500),
        });
        row.ruwtContext = [...body.matchAll(/.{0,160}ruwt.{0,160}/gis)].slice(0, 3).map(m => m[0]);
      } catch (e) {
        Object.assign(row, { status: null, error: String(e && e.message || e) });
      }
      results.push(row);
    }
  }
}

const answered = results.filter(r => r.status === 200 && r.bytes > 0);
const forTarget = lbl => results.filter(r => r.target === lbl && r.status === 200 && r.bytes > 0);
const summary = {
  asked: results.length,
  answered200WithContent: answered.length,
  perTarget: Object.fromEntries(TARGETS.map(t => [t.label, {
    answered: forTarget(t.label).length,
    mentionsRuwt: forTarget(t.label).some(r => r.mentionsRuwt),
  }])),
};
const c = summary.perTarget['control (not RUWT)'];
summary.controlValid = c.answered > 0 && c.mentionsRuwt === false;
summary.done = summary.controlValid && ["'446", "'427", "'326"].every(l => summary.perTarget[l].mentionsRuwt);
summary.coverage = `asked ${results.length} requests (${TARGETS.length} patents x ${BASES.length} endpoint x ${ACCEPTS.length} Accept headers); ${answered.length} answered 200 with content`;

const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z');
fs.mkdirSync('outbox', { recursive: true });
const out = `outbox/uspto-assignment-probe-${ts}.json`;
fs.writeFileSync(out, JSON.stringify({ probedAt: new Date().toISOString(), summary, results }, null, 2));
console.log(summary.coverage);
console.log(JSON.stringify(summary.perTarget));
console.log('controlValid:', summary.controlValid, ' done:', summary.done);
console.log('wrote', out);
