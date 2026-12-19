#!/usr/bin/env node
// Checks for src/bsd-paging.js against fake vendors that behave the five ways a paging parameter can. Usage: node scripts/check-bsd-paging.mjs
import { readAllPages, rowsOf } from '../src/bsd-paging.js';
import { readFileSync } from 'node:fs';

const bad = [];
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, country_code: i % 2 ? 'US' : 'GB', channel_name: `C${i + 1}` }));
const ALL = mk(121);
// a vendor: size = its default page size; honorsLimit; paging = 'none' | 'page' | 'offset' | 'next'
const vendor = ({ size = 50, honorsLimit = false, paging = 'none', limitRefused = false, total = ALL.length } = {}) => {
  const log = [];
  const rows = ALL.slice(0, total);
  const get = async (q) => {
    log.push(q);
    if (q.limit !== undefined && limitRefused) return { status: 400, json: undefined };
    const lim = q.limit !== undefined && honorsLimit ? q.limit : size;
    let start = 0;
    if (q.url) start = Number(new URL(q.url).searchParams.get('o'));
    else if (q.page !== undefined) { if (paging !== 'page') return { status: 200, json: { count: total, results: rows.slice(0, lim) } }; start = (q.page - 1) * lim; }
    else if (q.offset !== undefined) { if (paging !== 'offset') return { status: 200, json: { count: total, results: rows.slice(0, lim) } }; start = q.offset; }
    const results = rows.slice(start, start + lim);
    const json = { count: total, results };
    if (paging === 'next' && start + lim < total) json.next = `https://v.example/b?o=${start + lim}`;
    return { status: 200, json };
  };
  return { get, log };
};

eq('rowsOf: an array', rowsOf([1]), [1]);
eq('rowsOf: results', rowsOf({ results: [2] }), [2]);
eq('rowsOf: an empty results is a real answer', rowsOf({ results: [] }), []);
eq('rowsOf: data', rowsOf({ data: [3] }), [3]);
eq('rowsOf: an unknown shape is null', rowsOf({ x: 1 }), null);
eq('rowsOf: a non-array results is null', rowsOf({ results: 'x' }), null);

{ const v = vendor({ honorsLimit: true }); const r = await readAllPages(v.get);
  eq('a vendor that honours limit: one call, all rows, complete', [r.rows.length, r.complete, r.strategy, r.calls], [121, true, null, 1]); }
{ const v = vendor({ paging: 'next' }); const r = await readAllPages(v.get);
  eq('next links are followed to the end', [r.rows.length, r.complete, r.strategy], [121, true, 'next']); }
{ const v = vendor({ paging: 'page' }); const r = await readAllPages(v.get);
  eq('a page parameter is found', [r.rows.length, r.complete, r.strategy], [121, true, 'page']); }
{ const v = vendor({ paging: 'offset' }); const r = await readAllPages(v.get);
  eq('an offset parameter is found', [r.rows.length, r.complete, r.strategy], [121, true, 'offset']); }
{ const v = vendor({ paging: 'none' }); const r = await readAllPages(v.get);
  eq('a vendor with no usable parameter: the first page, complete false, no duplicates', [r.rows.length, r.complete, r.strategy, new Set(r.rows.map((x) => x.id)).size], [50, false, null, 50]);
  eq('and it stopped (bounded calls)', r.calls <= 10, true); }
{ const v = vendor({ paging: 'page', limitRefused: true }); const r = await readAllPages(v.get);
  eq('a vendor that refuses limit is asked again without it', [r.ok, r.rows.length, r.complete], [true, 121, true]); }
{ const v = vendor({ honorsLimit: true, total: 46 }); const r = await readAllPages(v.get);
  eq('a short listing is whole after one call', [r.rows.length, r.complete, r.calls], [46, true, 1]); }
{ const r = await readAllPages(async () => ({ status: 500, json: undefined })); eq('a failing first read is reported, not swallowed', [r.ok, r.status], [false, 500]); }
{ const r = await readAllPages(async () => ({ status: 200, json: [{ id: 1 }] })); eq('a bare array states no count: complete is null, not true', [r.rows.length, r.complete], [1, null]); }
{ const r = await readAllPages(async () => ({ status: 200, json: { weird: true } })); eq('an unknown shape is no rows and unknown completeness', [r.rows.length, r.complete], [0, null]); }
{ // a vendor that answers the same page for every request must not duplicate or loop
  let n = 0; const r = await readAllPages(async () => { n++; return { status: 200, json: { count: 121, results: ALL.slice(0, 50) } }; });
  eq('a vendor repeating one page adds nothing', [r.rows.length, r.complete, n <= 10], [50, false, true]); }

{ // a vendor with endless fresh rows: the call bound stops it and the result says incomplete
  let n = 0; const r = await readAllPages(async (q) => { n++; const base = (q.page ?? 1) * 1000; return { status: 200, json: { count: 1000000, results: Array.from({ length: 50 }, (_, i) => ({ id: base + i + n * 100000 })) } }; });
  eq('an endless vendor is stopped by the call bound', [n <= 10, r.complete], [true, false]); }

// wiring in src/index.js
const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
eq('index.js imports readAllPages', /import \{[^}]*readAllPages[^}]*\} from '\.\/bsd-paging\.js'/.test(src), true);
eq('the broadcasts route reads every page through its own page getter', /const all = await readAllPages\(getPage\);/.test(src), true);
eq('the route states completeness from the read', /'X-Broadcast-Complete': all\.complete === null \? 'unknown' : String\(all\.complete\),/.test(src), true);
eq('the route names the paging strategy that worked', /'X-Broadcast-Paging': all\.strategy \?\? 'none',/.test(src), true);

if (bad.length) { console.error('check-bsd-paging FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('check-bsd-paging: ok (five vendor behaviours, bounded, no duplicates, completeness stated, route wired)');
