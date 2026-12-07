// Task 3 of CC-CMD-2026-10-14-push-cron-gambit-path.md, third route. Runs 1-7 of uspto-assignment-probe.mjs
// measured: the legacy assignment hosts are gone (ENOTFOUND), the Assignment Center download route answers a
// structured 404 even for its own documentation's sample, and the search API is in a lazily loaded chunk a plain
// fetch never reaches. So: drive the public search page in a real browser and record the JSON it fetches.
//
// COVERAGE IS PRINTED (Rule 91) and a CONTROL patent that is not RUWT's must come back without RUWT (Rule 90).
import fs from 'node:fs';
import { chromium } from 'playwright';

const TARGETS = [
  { label: "'446", n: '9421446' }, { label: "'427", n: '9744427' }, { label: "'326", n: '10328326' },
  { label: 'control (not RUWT)', n: '9000000', control: true },
];
const ts = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z');
fs.mkdirSync('outbox', { recursive: true });

const browser = await chromium.launch();
const results = [];
for (const t of TARGETS) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' });
  const page = await ctx.newPage();
  const api = [];
  page.on('response', async r => {
    const u = r.url();
    if (!/assignmentcenter\.uspto\.gov/.test(u) || /\.(js|css|svg|png|woff2?|ico)(\?|$)/.test(u)) return;
    let body = ''; try { body = (await r.text()).slice(0, 30000); } catch { /* not readable */ }
    api.push({ url: u, status: r.status(), method: r.request().method(), post: (r.request().postData() || '').slice(0, 600), bytes: body.length, body });
  });
  const row = { ...t };
  try {
    await page.goto('https://assignmentcenter.uspto.gov/search/patent', { waitUntil: 'networkidle', timeout: 60000 });
    row.landedUrl = page.url();
    row.inputs = await page.$$eval('input,select,textarea,button', els => els.slice(0, 40).map(e => ({ tag: e.tagName, type: e.type, id: e.id, name: e.name, placeholder: e.placeholder, aria: e.getAttribute('aria-label'), text: (e.innerText || '').slice(0, 40) })));
    // Try the first plausible text box for the number, then Enter.
    const box = await page.$('input[type="text"], input:not([type]), input[type="search"]');
    if (box) { await box.fill(t.n); await box.press('Enter'); row.filled = true; }
    await page.waitForTimeout(9000);
    await page.screenshot({ path: `outbox/uspto-assignment-browser-${t.n}-${ts}.png`, fullPage: false });
    row.pageText = (await page.innerText('body')).replace(/\s+/g, ' ').slice(0, 4000);
  } catch (e) { row.error = String(e.message).slice(0, 300); }
  row.apiCalls = api.map(({ body, ...a }) => a);
  row.apiBodies = api.filter(a => a.bytes > 0).map(a => ({ url: a.url, body: a.body.slice(0, 6000) }));
  const all = (row.pageText || '') + JSON.stringify(row.apiBodies);
  row.mentionsRuwt = /ruwt/i.test(all);
  row.ruwtContext = [...all.matchAll(/.{0,140}ruwt.{0,140}/gis)].slice(0, 4).map(m => m[0]);
  results.push(row);
  await ctx.close();
}
await browser.close();

const control = results.find(r => r.control);
const summary = {
  asked: results.length,
  controlValid: !!(control && !control.error && control.filled && control.mentionsRuwt === false),
  perTarget: results.map(r => ({ label: r.label, filled: !!r.filled, apiCalls: r.apiCalls.length, mentionsRuwt: r.mentionsRuwt, error: r.error })),
};
summary.coverage = `searched ${results.length} patent numbers (3 RUWT patents, 1 control) in a real browser; ${results.filter(r => r.filled).length} had a search box filled`;
summary.done = summary.controlValid && results.filter(r => !r.control).every(r => r.mentionsRuwt);
const out = `outbox/uspto-assignment-browser-probe-${ts}.json`;
fs.writeFileSync(out, JSON.stringify({ probedAt: new Date().toISOString(), summary, results }, null, 2));
console.log(summary.coverage); console.log(JSON.stringify(summary.perTarget)); console.log('controlValid:', summary.controlValid, ' done:', summary.done); console.log('wrote', out);
