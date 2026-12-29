#!/usr/bin/env node
// A `wrangler tail --format json` event carries the request whole, and the file it is kept in is committed to this
// public repo. Cloudflare redacts only some header names and X-FIELD-Relay, which carries the shared secret, is not one
// of them. So no header VALUE and no query string is written: the header names stay.
//
//   node scripts/tail-scrub.mjs --self-test

import { readFileSync } from 'node:fs';

export function scrubTailEvent(ev) {
  const req = ev?.event?.request;
  if (!req) return ev;
  const url = typeof req.url === 'string' ? req.url.split('?')[0] : req.url;
  return { ...ev, event: { ...ev.event, request: { method: req.method, url, headerNames: Object.keys(req.headers ?? {}) } } };
}

if (process.argv[1]?.endsWith('tail-scrub.mjs') && process.argv.includes('--self-test')) {
  const PLANTED = 'planted-value-8d1f0a';
  let fails = 0, n = 0;
  const check = (label, ok) => { n++; if (!ok) fails++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}`); };
  const ev = { outcome: 'ok', logs: [{ message: ['alarm'] }], event: { request: { method: 'POST', url: `https://r.example/d1/execute?token=${PLANTED}`,
    headers: { 'x-field-relay': PLANTED, 'content-type': 'application/json' }, cf: { city: PLANTED } } } };
  const before = JSON.stringify(ev);
  const out = JSON.stringify(scrubTailEvent(ev));
  check('no value from the request headers, the query or the cf block is written', !out.includes(PLANTED));
  check('the header names, the method and the path stay', out.includes('x-field-relay') && out.includes('"POST"') && out.includes('/d1/execute'));
  check('the rest of the event stays', out.includes('"outcome":"ok"') && out.includes('alarm'));
  check('the event that was passed in is not changed', JSON.stringify(ev) === before);
  const alarm = { outcome: 'ok', event: { scheduledTime: 1 } };
  check('an event with no request is written as it came', JSON.stringify(scrubTailEvent(alarm)) === JSON.stringify(alarm));
  const probe = readFileSync(new URL('./probe-ambient-capture.mjs', import.meta.url), 'utf8');
  const writes = probe.match(/tailOut\.write\([^\n]*/g) ?? [];
  check('the capture probe writes events only through the scrub', writes.length === 1 && writes[0].startsWith('tailOut.write(JSON.stringify(scrubTailEvent(ev))'));
  console.log(`self-test: ${n - fails}/${n}`);
  process.exit(fails ? 1 : 0);
}
