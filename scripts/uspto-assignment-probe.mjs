// Task 3 of CC-CMD-2026-10-14-push-cron-gambit-path.md: read the USPTO's own recorded assignment
// document for US 9,421,446, 9,744,427 and 10,328,326, not a search summary.
//
// WHAT RUN 1 AND 2 MEASURED (2026-12-07, outbox/uspto-assignment-probe-20261207T0250*.json and ...0252*.json):
// assignment.uspto.gov and assignment-api.uspto.gov do not resolve (ENOTFOUND) from a runner. The USPTO
// announced those legacy applications would cease on 2025-10-20, replaced by Assignment Search inside
// Assignment Center. The data API (api.uspto.gov) needs a key from a USPTO.gov account with MFA.
//
// THIS VERSION asks Assignment Center's public download route for the recorded document at the
// reel/frame numbers Google Patents printed in its legal-events lists, then reads the text of the PDF.
//   '446: 040486/0308 (assignment effective 2016-12-01)    '326: 046623/0178 (recorded 2018-08-13)
// The '427's reel/frame was not in its saved page, so it is looked for INSIDE those documents.
//
// COVERAGE IS PRINTED, NOT IMPLIED (Rule 91). A CONTROL (a reel/frame from the USPTO's own API
// documentation sample, which is Pacific Biosciences) must download with content and must NOT mention
// RUWT, or a "yes" for the others proves nothing (Rule 90).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const DOCS = [
  { label: "'446 (040486/0308)", rf: '040486/0308' },
  { label: "'326 (046623/0178)", rf: '046623/0178' },
  { label: 'control (066070/0442, not RUWT)', rf: '066070/0442', control: true },
];
const NUMBERS = { "'446": ['12274081', '9421446', '9,421,446'], "'427": ['14957209', '9744427', '9,744,427'], "'326": ['15660607', '10328326', '10,328,326'] };

const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z');
fs.mkdirSync('outbox', { recursive: true });

import dns from 'node:dns/promises';
const reach = [];
for (const h of ['assignmentcenter.uspto.gov', 'assignment-api.uspto.gov', 'patents.google.com']) {
  const row = { host: h };
  try { row.dns = (await dns.lookup(h, { all: true })).length; } catch (e) { row.dnsError = e.code; }
  try { const r = await fetch(`https://${h}/`, { headers: { 'User-Agent': UA }, redirect: 'manual', signal: AbortSignal.timeout(20000) }); row.status = r.status; row.location = r.headers.get('location'); }
  catch (e) { row.status = null; row.cause = e.cause && e.cause.code; }
  reach.push(row);
}

// DISCOVERY (run 3 measured: the download route answers a structured JSON 404, "No reel/frame found", for the
// control too, so the path shape is wrong or the document is not public). Read the app's own JavaScript for the
// routes it calls rather than guess them.
const discovery = { pages: [], scripts: [], routes: [], context: [] };
const routeSet = new Set();
// Run 5: the root main bundle is a 255-byte stub that loads chunks, and the /ipas/search/ copies are the HTML shell
// again. So: take the scripts from the ROOT page only and follow every relative .js reference breadth-first.
{
  const root = 'https://assignmentcenter.uspto.gov/';
  const queue = [], seen = new Set();
  try {
    const r = await fetch(root, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
    const html = await r.text();
    discovery.pages.push({ pageUrl: root, status: r.status, bytes: html.length });
    for (const m of html.matchAll(/(?:src|href)="([^"]+\.js)"/gi)) queue.push(new URL(m[1], root).href);
  } catch (e) { discovery.pages.push({ pageUrl: root, error: String(e.message) }); }
  while (queue.length && seen.size < 60) {
    const src = queue.shift();
    if (seen.has(src)) continue;
    seen.add(src);
    try {
      const jr = await fetch(src, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      const js = await jr.text();
      discovery.scripts.push({ src, status: jr.status, bytes: js.length });
      if (/^\s*<!doctype|^\s*<html/i.test(js)) continue;
      for (const m of js.matchAll(/["'`]((?:\.{1,2}\/)?[A-Za-z0-9_\-]+\.js)["'`]/g)) queue.push(new URL(m[1], src).href);
      for (const m of js.matchAll(/\/search\/patent|\/search\/authorizedPatent|api\/v2\/provider/g)) {
        (discovery.context = discovery.context || []).push({ src, match: m[0], around: js.slice(Math.max(0, m.index - 700), m.index + 700) });
      }
      for (const m of js.matchAll(/["'`]([^"'`\s]{3,160})["'`]/g)) {
        const v = m[1];
        if (/(?:^|\/)(?:api|public|ipas)(?:\/|$)|\/api\/|assignment|reel|download|search/i.test(v) && /[\/]/.test(v) && !/\.(?:css|svg|png|woff2?)$/i.test(v)) routeSet.add(v);
      }
    } catch (e) { discovery.scripts.push({ src, error: String(e.message) }); }
  }
}
discovery.routes = [...routeSet].sort();

// The control, asked several ways, to tell "wrong path shape" from "not public".
const variants = [];
for (const rf of ['066070/0442', '66070/442', '066070/442']) {
  for (const tail of ['download/patent', 'download/patents', 'download']) {
    const url = `https://assignmentcenter.uspto.gov/ipas/search/api/v2/public/${tail}/${rf}`;
    try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: AbortSignal.timeout(30000) }); const b = Buffer.from(await r.arrayBuffer()); variants.push({ url, status: r.status, ct: r.headers.get('content-type'), bytes: b.length, head: b.slice(0, 90).toString('utf8').replace(/\s+/g, ' ') }); }
    catch (e) { variants.push({ url, error: String(e.message) }); }
  }
}

const results = [];
for (const d of DOCS) {
  const url = `https://assignmentcenter.uspto.gov/ipas/search/api/v2/public/download/patent/${d.rf}`;
  const row = { ...d, url };
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/pdf,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
    const buf = Buffer.from(await r.arrayBuffer());
    row.status = r.status; row.contentType = r.headers.get('content-type'); row.bytes = buf.length;
    row.isPdf = buf.slice(0, 5).toString() === '%PDF-';
    if (r.status === 200 && buf.length > 0) {
      const pdf = `outbox/uspto-assignment-${d.rf.replace('/', '-')}-${ts}.${row.isPdf ? 'pdf' : 'bin'}`;
      fs.writeFileSync(pdf, buf); row.savedAs = pdf;
      if (row.isPdf) {
        try { row.text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 20e6 }); }
        catch (e) { row.textError = String(e.message).slice(0, 200); }
      } else row.head = buf.slice(0, 400).toString('utf8');
    } else row.head = buf.slice(0, 400).toString('utf8');
  } catch (e) { row.status = null; row.error = String(e.message); row.cause = e.cause && { code: e.cause.code, message: String(e.cause.message) }; }
  if (row.text) {
    const t = row.text;
    row.textChars = t.length;
    row.mentionsRuwt = /ruwt/i.test(t);
    row.ruwtLines = t.split('\n').filter(l => /ruwt/i.test(l)).map(l => l.trim()).slice(0, 8);
    row.numbersFound = Object.fromEntries(Object.entries(NUMBERS).map(([k, v]) => [k, v.filter(n => t.includes(n))]));
    row.conveyance = (t.match(/conveyance[^\n]*\n?[^\n]*/i) || [''])[0].trim();
    row.assigneeLines = t.split('\n').filter(l => /assignee|receiving party|name:|address/i.test(l)).map(l => l.trim()).slice(0, 12);
  }
  results.push(row);
}

const got = results.filter(r => r.status === 200 && r.bytes > 0);
const control = results.find(r => r.control);
const summary = {
  reachability: reach.map(r => `${r.host}: dns=${r.dns ?? r.dnsError} status=${r.status} ${r.cause || ''}`),
  asked: results.length,
  answered200WithContent: got.length,
  textExtracted: results.filter(r => r.text).length,
  controlValid: !!(control && control.status === 200 && control.bytes > 0 && control.text && control.mentionsRuwt === false),
  perDocument: results.map(r => ({ label: r.label, status: r.status, bytes: r.bytes, isPdf: r.isPdf, mentionsRuwt: r.mentionsRuwt, numbersFound: r.numbersFound })),
};
summary.coverage = `asked ${results.length} downloads (2 for RUWT patents' reel/frames, 1 control); ${got.length} answered 200 with content; ${summary.textExtracted} yielded PDF text`;
summary.done = summary.controlValid && results.filter(r => !r.control).every(r => r.mentionsRuwt);

const out = `outbox/uspto-assignment-probe-${ts}.json`;
fs.writeFileSync(out, JSON.stringify({ probedAt: new Date().toISOString(), summary, reach, discovery, variants, results: results.map(({ text, ...r }) => r) }, null, 2));
console.log(summary.reachability.join('\n'));
console.log(summary.coverage);
console.log(JSON.stringify(summary.perDocument));
console.log('discovered routes:', discovery.routes.length, discovery.routes.slice(0, 40).join(' | '));
console.log('variants:', variants.map(v => v.status + ' ' + v.url.split('/public/')[1]).join(' ; '));
console.log('controlValid:', summary.controlValid, ' done:', summary.done);
console.log('wrote', out);
