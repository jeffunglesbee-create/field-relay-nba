#!/usr/bin/env node
// gio-journalism-real-rows-2026-12-27.mjs — the route handler run on 22 REAL rows of the live archive (not fixtures).
//
// What this is: 22 rows of regular_season_games (NBA, Wizards / Trail Blazers games, 2026-11-30 .. 2026-12-26) read from D1
// `field-archive` (cc49101c-0569-4d41-8e7a-be139cde4f26) on 2026-12-27, with opening_odds reduced to its moneyline (the only part
// parseImpliedHomeWinProb reads), run through handleV2GioJournalismRoute with a stub ARCHIVE_DB that returns them.
// What it is not: it does not run the deployed Worker (the post-deploy probe does), and `briefs` is stubbed empty, so the rematch
// callback leg is NOT exercised by real data here (callback: null in the output). The rows are a sample of 22 of 542 NBA rows.
// Why it exists: scripts/check-gio-journalism.mjs uses ISO stamps and long team names; the archive stores "YYYY-MM-DD HH:MM:SS"
// and short names ("Wizards"). This run is where the stamp mismatch showed (asOf served without a zone), now row J11 there.
// Run: node outbox/gio-journalism-real-rows-2026-12-27.mjs
import { handleV2GioJournalismRoute, countNumerals } from '../src/gio-journalism.js';
const R = [
 ['401910187','2026-12-26','Wizards','Trail Blazers',123,113,52,186,-224,'2026-12-26 20:33:17'],
 ['401910174','2026-12-23','Wizards','Cavaliers',112,125,57,258,-319,'2026-12-24 02:30:26'],
 ['401910175','2026-12-23','Celtics','Trail Blazers',107,104,74,-413,324,'2026-12-24 03:30:26'],
 ['401910169','2026-12-22','Wizards','Raptors',109,102,70,-112,-105,'2026-12-23 02:45:29'],
 ['401910162','2026-12-21','Nets','Trail Blazers',112,95,52,214,-261,'2026-12-22 03:15:26'],
 ['401910149','2026-12-20','Nets','Wizards',105,102,70,-148,125,'2026-12-20 22:45:25'],
 ['401910145','2026-12-19','Hornets','Trail Blazers',108,119,74,150,-179,'2026-12-20 01:45:27'],
 ['401910135','2026-12-18','Wizards','Knicks',108,105,61,216,-263,'2026-12-19 02:45:25'],
 ['401910130','2026-12-17','Pacers','Trail Blazers',100,108,52,109,-129,'2026-12-18 02:45:26'],
 ['401910117','2026-12-16','Celtics','Wizards',119,114,70,-610,447,'2026-12-17 10:00:35'],
 ['401910116','2026-12-15','Trail Blazers','Nuggets',111,120,52,102,-121,'2026-12-16 10:00:38'],
 ['401910107','2026-12-14','Celtics','Wizards',134,103,52,-423,331,'2026-12-15 10:00:33'],
 ['401910091','2026-12-12','Wizards','Hornets',90,96,70,-113,-105,'2026-12-13 02:45:26'],
 ['401910097','2026-12-12','Trail Blazers','Hawks',114,121,52,-117,-101,'2026-12-13 10:00:54'],
 ['401937109','2026-12-10','Wizards','Pacers',106,105,70,164,-197,'2026-12-11 02:30:26'],
 ['401938765','2026-12-10','Mavericks','Trail Blazers',129,95,52,-119,101,'2026-12-11 10:00:31'],
 ['401937099','2026-12-06','Knicks','Wizards',112,115,61,-494,378,'2026-12-07 01:45:25'],
 ['401909453','2026-12-05','Trail Blazers','Grizzlies',88,102,52,-174,146,'2026-12-06 10:00:54'],
 ['401910086','2026-12-03','Heat','Wizards',125,121,62,-478,368,'2026-12-04 10:00:37'],
 ['401910089','2026-12-03','Trail Blazers','Jazz',118,109,61,-406,319,'2026-12-04 10:00:38'],
 ['401910074','2026-12-01','Trail Blazers','Timberwolves',104,113,70,-141,119,'2026-12-02 10:00:37'],
 ['401910061','2026-11-30','Hornets','Wizards',115,103,52,-148,125,'2026-12-01 02:30:25'],
].map(([e,date,home,away,hs,as,d,mh,ma,fin]) => ({ id:`NBA_${date}_e${e}`, sport:'NBA', league:'NBA', date, home, away, home_score:hs, away_score:as, drama_peak:d, opening_odds: JSON.stringify({moneyline:{home:mh,away:ma}}), espn_event_id:e, finalized_at:fin }));
const db = { prepare(sql){ return { bind(){ return {
  async first(){ return sql.includes('WHERE (espn_event_id = ? OR id = ?)') ? R[0] : null; },
  async all(){ return sql.includes('FROM briefs') ? { results: [] } : { results: R }; } }; } }; } };
const res = await handleV2GioJournalismRoute({ url:new URL('https://r.test/v2/gio/journalism?sport=nba&date=2026-12-26&event=401910187'), env:{ARCHIVE_DB:db}, corsHeaders:{} });
console.log('status', res.status, 'cache', res.headers.get('Cache-Control'));
const d = await res.json();
console.log('keys', Object.keys(d).join(','));
console.log('shape', JSON.stringify(d.storyShape ?? d.shape ?? d.brief?.shape));
const clauses = d.brief?.clauses ?? [];
console.log('clauses', clauses.length, '| numerals total', clauses.reduce((n,c)=>n+countNumerals(c.text),0));
for (const c of clauses) console.log(` - [${c.role}/${c.receipt?.claimKind}] ${c.text} | asOf ${c.receipt?.asOf} | sample ${c.receipt?.sample}`);
console.log('analyses', JSON.stringify(Object.fromEntries(Object.entries(d.analyses ?? {}).map(([k,v])=>[k, v?.status]))));
console.log('threads', (d.threads ?? d.beatNotebook ?? []).length);
console.log('DELIVERY', JSON.stringify(d.analyses.delivery, null, 1).slice(0, 900));
console.log('THREAD summaries', JSON.stringify((d.beatNotebook ?? []).map(t => [t.team, t.topic, t.verdict, t.sample]), null, 0));
const skel = (v, depth=0) => Array.isArray(v) ? (v.length ? [skel(v[0], depth+1)] : []) : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k,x]) => [k, depth>3 ? typeof x : skel(x, depth+1)])) : (v === null ? 'null' : typeof v);
console.log('SKELETON', JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => !['analyses'].includes(k)).map(([k,v]) => [k, skel(v)]))));
console.log('ANALYSES', JSON.stringify(Object.fromEntries(Object.entries(d.analyses).map(([k,v]) => [k, Object.keys(v)]))));
console.log('SCORE/WINDOW/CALLBACK', JSON.stringify([d.score, d.archiveWindow, d.callback, d.provenance]));
console.log('THREADS (full)', JSON.stringify(d.beatNotebook, null, 1));
