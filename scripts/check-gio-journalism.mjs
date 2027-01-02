#!/usr/bin/env node
/**
 * check-gio-journalism.mjs — Tests and mutation checks for src/gio-journalism.js
 * (`field.gio.journalism.v1`: archive-backed analyses, nimble editorial shaping, click-for-claim receipts).
 *
 * Usage:
 *   node scripts/check-gio-journalism.mjs
 *   node scripts/check-gio-journalism.mjs --mutate
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const HERE = fileURLToPath(import.meta.url);
const SRC_PATH = fileURLToPath(new URL('../src/gio-journalism.js', import.meta.url));
const MOD_PATH = process.env.GIO_JOURNALISM_MODULE || SRC_PATH;

const mod = await import(pathToFileURL(MOD_PATH).href);
const {
  countNumerals,
  parseImpliedHomeWinProb,
  computeArchiveOutlier,
  computeRematchMemory,
  computeExpectationDelivery,
  computeBeatNotebook,
  classifyStoryShape,
  enforceNumeralBudget,
  assembleGioJournalism,
  formatEditorialPromptPacket,
  handleV2GioJournalismRoute,
} = mod;

const ASSEMBLED = '2026-12-26T20:00:00Z';

function makeGame(id, date, home, away, hs, as, extras = {}) {
  return {
    id,
    sport: 'nba',
    league: 'NBA',
    date,
    home,
    away,
    home_score: hs,
    away_score: as,
    drama_peak: extras.drama ?? null,
    opening_odds: extras.odds ?? null,
    espn_event_id: extras.espn ?? id,
    finalized_at: `${date}T05:00:00Z`,
    ...extras,
  };
}

const peers = Array.from({ length: 12 }, (_, idx) => {
  const day = `2026-11-${String(idx + 1).padStart(2, '0')}`;
  return makeGame(`nba_${idx + 1}`, day, 'Boston Celtics', 'Miami Heat', idx % 2 === 0 ? 112 : 104, idx % 2 === 0 ? 103 : 110, {
    drama: 25 + idx * 3,
  });
});

const priorMeeting = makeGame('nba_prev', '2026-11-18', 'Boston Celtics', 'Brooklyn Nets', 115, 103, {
  drama: 34,
  espn: '401800001',
});

const priorBriefs = [
  {
    game_id: '401800001',
    date: '2026-11-18',
    brief_type: 'game_recap',
    brief_text: 'Boston controlled the glass early and never let Brooklyn close within six. Tatum finished with 31.',
    created_at: '2026-11-19T05:10:00Z',
    updated_at: '2026-11-19T05:10:00Z',
  },
];

const tonightUpset = makeGame('nba_tonight', '2026-12-26', 'Brooklyn Nets', 'Boston Celtics', 109, 107, {
  drama: 88,
  odds: JSON.stringify({ moneyline: { home: 240, away: -290 } }),
  espn: '401910999',
  // The row says the game went past regulation: with the market upset above, that is what makes it a late heist (J6).
  went_to_ot: 1,
});

const homeRoadPeers = [
  makeGame('hr1', '2026-11-01', 'Brooklyn Nets', 'Orlando Magic', 114, 102, { drama: 30 }),
  makeGame('hr2', '2026-11-05', 'Brooklyn Nets', 'Atlanta Hawks', 118, 106, { drama: 32 }),
  makeGame('hr3', '2026-11-09', 'Brooklyn Nets', 'Chicago Bulls', 112, 101, { drama: 28 }),
  makeGame('hr4', '2026-11-12', 'Miami Heat', 'Brooklyn Nets', 116, 102, { drama: 35 }),
  makeGame('hr5', '2026-11-15', 'New York Knicks', 'Brooklyn Nets', 119, 104, { drama: 31 }),
  makeGame('hr6', '2026-11-19', 'Philadelphia 76ers', 'Brooklyn Nets', 115, 100, { drama: 29 }),
];

const roadBreak = makeGame('hr_tonight', '2026-12-26', 'Boston Celtics', 'Brooklyn Nets', 105, 111, {
  drama: 78,
  odds: JSON.stringify({ impliedWinProb: { home: 0.71, away: 0.29 } }),
});

const rows = [];
function check(id, desc, fn) {
  try {
    fn();
    rows.push({ id, desc, ok: true });
  } catch (err) {
    rows.push({ id, desc, ok: false, error: err?.message || String(err) });
  }
}

check('J1', 'outlier refuses fewer than 10 archived peer games', () => {
  const res = computeArchiveOutlier(tonightUpset, peers.slice(0, 5), ASSEMBLED);
  assert.equal(res.status, 'insufficient');
  assert.equal(res.have, 5);
  assert.equal(res.need, 10);
});

check('J2', 'outlier finds top-15% drama game against 12 archived peers', () => {
  const res = computeArchiveOutlier(tonightUpset, peers, ASSEMBLED);
  assert.equal(res.status, 'found');
  assert.equal(res.claimKind, 'measured');
  assert.equal(res.sample, 12);
  assert.ok(res.facts.length >= 2);
});

check('J3', 'rematch memory reverses home/away and extracts FIELD prior brief callback', () => {
  const { analysis, callback, flipped } = computeRematchMemory(tonightUpset, [priorMeeting, ...peers], priorBriefs, ASSEMBLED);
  assert.equal(analysis.status, 'found');
  assert.equal(flipped, true);
  assert.ok(callback);
  assert.equal(callback.date, '2026-11-18');
  assert.equal(callback.excerpt, 'Boston controlled the glass early and never let Brooklyn close within six.');
});

check('J4', 'expectation delivery parses opening_odds moneyline and marks upset as inferred with alternatives', () => {
  const prob = parseImpliedHomeWinProb(tonightUpset);
  assert.ok(prob !== null && prob < 0.35);
  const res = computeExpectationDelivery(tonightUpset, peers, ASSEMBLED);
  assert.equal(res.status, 'found');
  assert.equal(res.upset, true);
  assert.equal(res.claimKind, 'inferred');
  assert.ok(res.alternatives.length >= 1);
});

check('J5', 'beat notebook detects a broken home/road split when a road-weak team wins away', () => {
  const threads = computeBeatNotebook('Brooklyn Nets', roadBreak, homeRoadPeers, ASSEMBLED);
  const hr = threads.find((t) => t.topic === 'Home and road split');
  assert.ok(hr);
  assert.equal(hr.verdict, 'broken');
  assert.equal(hr.sample, 6);
});

// The two labels that once read the drama peak are chosen without it (open decision B1; owner, 2027-01-01: "B1-B5, picks approved"). Measured on
// the deployed relay's 470 finished games of 2026-12-18 to 2027-01-01 (read 2027-01-02): 21 carried "Late heist" under the drama rule, and of
// the 15 that ESPN's period scores could check, the underdog led going into the last period in 5.
check('J6', 'a market upset is a late heist only when the row says the game went past regulation, and the drama peak is not read', () => {
  const upset = { rematchFlipped: false, marketUpset: true, threads: [] };
  // went_to_ot as D1 hands it over (1, 0 or NULL), and the camelCase spelling.
  assert.deepEqual(classifyStoryShape({ ...tonightUpset, went_to_ot: 1 }, upset), { key: 'late_heist', label: 'Late heist' });
  assert.equal(classifyStoryShape({ ...tonightUpset, went_to_ot: undefined, wentToOt: true }, upset).key, 'late_heist');
  // A row that says the game ended in regulation, or does not say, is not late, however high its drama peak (88 here).
  assert.equal(classifyStoryShape({ ...tonightUpset, went_to_ot: 0 }, upset).key, 'routine_hold');
  assert.equal(classifyStoryShape({ ...tonightUpset, went_to_ot: null }, upset).key, 'routine_hold');
  const { went_to_ot: _notSaid, ...unsaid } = tonightUpset;
  assert.equal(classifyStoryShape(unsaid, upset).key, 'routine_hold');
  // The drama peak is not read: an upset past regulation with no peak, or a low one, is still a late heist.
  assert.equal(classifyStoryShape({ ...tonightUpset, drama_peak: null }, upset).key, 'late_heist');
  assert.equal(classifyStoryShape({ ...tonightUpset, drama_peak: 10 }, upset).key, 'late_heist');
  // Past regulation without a market upset is not a heist.
  assert.equal(classifyStoryShape(tonightUpset, { ...upset, marketUpset: false }).key, 'routine_hold');
  // It outranks a rematch flip, as it did; without the flag the flip is what is left.
  assert.equal(classifyStoryShape(tonightUpset, { ...upset, rematchFlipped: true }).key, 'late_heist');
  assert.equal(classifyStoryShape({ ...tonightUpset, went_to_ot: 0 }, { ...upset, rematchFlipped: true }).key, 'rematch_flip');
});

check('J7', 'assembled field.gio.journalism.v1 obeys numeral budget and equips every clause with a click-for-claim receipt', () => {
  const doc = assembleGioJournalism({ game: tonightUpset, peers: [priorMeeting, ...peers], priorBriefs, assembledAt: ASSEMBLED });
  assert.equal(doc.schema, 'field.gio.journalism.v1');
  assert.ok(doc.brief.clauses.length >= 2);
  assert.ok(doc.brief.numeralCount <= doc.brief.numeralBudget);
  assert.equal(doc.brief.numeralCount, countNumerals(doc.brief.text));
  for (const c of doc.brief.clauses) {
    assert.ok(c.id && c.text && c.role);
    assert.ok(c.receipt && c.receipt.claimKind && c.receipt.method && c.receipt.asOf);
    assert.ok(Array.isArray(c.receipt.facts) && c.receipt.facts.length > 0);
  }
  const packet = formatEditorialPromptPacket(doc);
  assert.ok(packet.includes('[GIO ARCHIVE EDITORIAL BRIEF'));
  assert.ok(packet.includes('Story shape: Late heist'));
  assert.ok(packet.includes('Prior FIELD brief callback'));
});

check('J8', 'enforceNumeralBudget trims excess numeric clauses while keeping the lead', () => {
  const r = enforceNumeralBudget([
    { id: 'c1', text: 'Lead with 1 number.' },
    { id: 'c2', text: 'Second with 2 and 3.' },
    { id: 'c3', text: 'Third with 4 and 5.' },
  ], 3);
  assert.equal(r.clauses.length, 2);
  assert.equal(r.numeralCount, 3);
});

check('J9', 'HTTP route returns 400 on missing params and 503 when ARCHIVE_DB is absent', async () => {
  const r400 = await handleV2GioJournalismRoute({
    url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26'),
    env: {},
  });
  assert.equal(r400.status, 400);
  const r503 = await handleV2GioJournalismRoute({
    url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26&event=401910999'),
    env: {},
  });
  assert.equal(r503.status, 503);
});

check('J10', 'HTTP route queries ARCHIVE_DB and returns 200 field.gio.journalism.v1', async () => {
  const fakeDb = {
    prepare(sql) {
      return {
        bind() {
          return {
            async first() {
              if (sql.includes('WHERE (espn_event_id = ? OR id = ?)')) return tonightUpset;
              return null;
            },
            async all() {
              if (sql.includes('FROM regular_season_games')) return { results: [priorMeeting, ...peers] };
              if (sql.includes('FROM briefs')) return { results: priorBriefs };
              return { results: [] };
            },
          };
        },
      };
    },
  };
  const r200 = await handleV2GioJournalismRoute({
    url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26&event=401910999'),
    env: { ARCHIVE_DB: fakeDb },
  });
  assert.equal(r200.status, 200);
  const body = await r200.json();
  assert.equal(body.schema, 'field.gio.journalism.v1');
  assert.equal(body.callback.date, '2026-11-18');
});

check('J11', 'a row stamped the way D1 stamps it ("YYYY-MM-DD HH:MM:SS", UTC, no zone) is served as an ISO-8601 instant in every asOf and fetchedAt', () => {
  // Shape copied from the live archive row NBA_2026-12-26_e401910187 (read 2026-12-27): finalized_at has a space and no zone.
  const realStamp = '2026-12-26 20:33:17';
  const game = { ...tonightUpset, finalized_at: realStamp };
  const stampedPeers = peers.map((p) => ({ ...p, finalized_at: `${p.date} 05:00:00` }));
  const doc = assembleGioJournalism({ game, peers: stampedPeers, priorBriefs, assembledAt: ASSEMBLED });
  const seen = [];
  (function walk(v) {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if ((k === 'asOf' || k === 'fetchedAt') && typeof x === 'string') seen.push(x);
        else walk(x);
      }
    }
  })(doc);
  assert.ok(seen.length >= 4, `expected the document to carry several stamps, found ${seen.length}`);
  const bad = seen.filter((x) => !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(x));
  assert.deepEqual(bad, [], 'every stamp must be an ISO-8601 UTC instant');
  assert.ok(seen.includes('2026-12-26T20:33:17Z'), 'the game\'s own finalized_at must appear, marked UTC');
});

check('J12', 'beat-thread wording on real short team names: a margin that climbed is never "pulling away", and a name ending in s takes a bare apostrophe', () => {
  // Shape of the live archive (2026-12-27): short names ("Wizards", "Trail Blazers"), and a side whose margin climbed while still losing.
  const mk = (i, home, away, hs, as) => makeGame(`b${i}`, `2026-12-${String(i + 1).padStart(2, '0')}`, home, away, hs, as, { drama: 50 });
  const blazers = [-11, -34, -14, -9, -9, -7, -9, -3, 11, 8].map((m, i) => (m >= 0 ? mk(i, 'Trail Blazers', 'Hawks', 100 + m, 100) : mk(i, 'Trail Blazers', 'Hawks', 100, 100 - m)));
  const tonight = makeGame('b_tonight', '2026-12-26', 'Wizards', 'Trail Blazers', 123, 113, { drama: 52 });
  const threads = computeBeatNotebook('Trail Blazers', tonight, [...blazers, tonight], ASSEMBLED);
  const drift = threads.find((t) => t.topic === 'Recent form drift');
  assert.ok(drift, 'the margin climbed by well over 4.5 points, so there is a drift thread');
  assert.equal(drift.verdict, 'broken');
  assert.ok(!/pulling away/i.test(drift.summary), `a side still losing was written as pulling away: ${drift.summary}`);
  assert.equal(drift.summary, "A climb in Trail Blazers' scoring margin stalled tonight");
  const wizards = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => mk(i, 'Wizards', 'Hawks', 100 + (i > 4 ? 12 : 2), 100));
  const up = computeBeatNotebook('Wizards', tonight, [...wizards, tonight], ASSEMBLED).find((t) => t.topic === 'Recent form drift');
  assert.ok(up, 'the Wizards climb from +2 to +12 is a drift thread');
  assert.equal(up.summary, "Wizards' recent climb in scoring margin held up again tonight");
  assert.ok(!/s's/.test(up.summary), 'no "s\'s"');
});

check('J13', 'a callback excerpt is the first SENTENCE: a decimal point or a name suffix does not end it', () => {
  // Real archive text (briefs rows read 2026-12-27): the pre-game note for Nets-Pelicans, and a live line naming a "Jr.".
  const decimals = 'Julius Randle averages 22.0 PPG and 4.6 APG this season for the Nets as they host the Pelicans at Barclays Center. The Pelicans enter the matchup with a 3-7 road record.';
  const suffix = 'Zion Williamson scored 31 and Michael Porter Jr. added 24 as New Orleans beat Brooklyn. Brooklyn missed 14 threes.';
  const mk = (text) => computeRematchMemory(
    makeGame('g_now', '2026-12-26', 'Nets', 'Pelicans', 113, 110),
    [makeGame('401937110', '2026-12-10', 'Nets', 'Pelicans', 100, 102, { espn: '401937110' })],
    [{ game_id: '401937110', date: '2026-12-10', brief_type: 'game_recap', brief_text: text, created_at: '2026-12-10 10:01:58' }],
    ASSEMBLED
  ).callback.excerpt;
  assert.equal(mk(decimals), 'Julius Randle averages 22.0 PPG and 4.6 APG this season for the Nets as they host the Pelicans at Barclays Center.');
  assert.equal(mk(suffix), 'Zion Williamson scored 31 and Michael Porter Jr. added 24 as New Orleans beat Brooklyn.');
  assert.equal(mk('One short note without an ending'), 'One short note without an ending');
});

check('J14', 'the callback names the meeting by the archived game\'s date, the same date the lead names, not by the date the brief was filed under', () => {
  // Real rows: the Nets-Pelicans game of 2026-12-10 has a pre_game brief filed under date 2026-12-11 (briefs.date), and a recap.
  const prior = makeGame('NBA_2026-12-10_e401937110', '2026-12-10', 'Nets', 'Pelicans', 100, 102, { espn: '401937110' });
  const r = computeRematchMemory(
    makeGame('g_now', '2026-12-26', 'Nets', 'Pelicans', 113, 110), [prior],
    [{ game_id: '401937110', date: '2026-12-11', brief_type: 'game_recap', brief_text: 'New Orleans closed on a 12-2 run.', created_at: '2026-12-11 02:00:00' }],
    ASSEMBLED
  );
  assert.equal(r.callback.date, '2026-12-10');
  assert.ok(r.analysis.statement.includes('2026-12-10'), 'the lead and the callback must name the same day');
});

check('J15', 'a line written while the game was on, and a preview, are never quoted as the note on a meeting', () => {
  const prior = makeGame('NBA_2026-12-10_e401937110', '2026-12-10', 'Nets', 'Pelicans', 100, 102, { espn: '401937110' });
  const now = makeGame('g_now', '2026-12-26', 'Nets', 'Pelicans', 113, 110);
  const live = { game_id: '401937110', date: '2026-12-10', brief_type: 'game_live', brief_text: 'New Orleans trails the Nets 102-100 with 2:15 remaining.', created_at: '2026-12-11 02:46:36' };
  const pre = { game_id: '401937110', date: '2026-12-11', brief_type: 'pre_game', brief_text: 'Julius Randle averages 22.0 PPG.', created_at: '2026-12-10 10:01:58' };
  const recap = { game_id: '401937110', date: '2026-12-10', brief_type: 'game_recap', brief_text: 'New Orleans won it late.', created_at: '2026-12-10 04:00:00' };
  assert.equal(computeRematchMemory(now, [prior], [live, pre], ASSEMBLED).callback, null, 'only a live line and a preview exist: no callback');
  assert.equal(computeRematchMemory(now, [prior], [live, pre, recap], ASSEMBLED).callback.excerpt, 'New Orleans won it late.', 'an older recap beats a newer live line');
});

// Await async checks if any (all checks above that are async must be awaited cleanly)
for (const r of rows) {
  if (!r.ok) {
    console.error(`FAIL ${r.id}: ${r.desc} — ${r.error}`);
  }
}

// Re-run async route tests properly awaited:
const asyncFailures = [];
async function runAsyncChecks() {
  try {
    const r400 = await handleV2GioJournalismRoute({
      url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26'),
      env: {},
    });
    assert.equal(r400.status, 400);
    const r503 = await handleV2GioJournalismRoute({
      url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26&event=401910999'),
      env: {},
    });
    assert.equal(r503.status, 503);

    const fakeDb = {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() {
                if (sql.includes('WHERE (espn_event_id = ? OR id = ?)')) return tonightUpset;
                return null;
              },
              async all() {
                if (sql.includes('FROM regular_season_games')) return { results: [priorMeeting, ...peers] };
                if (sql.includes('FROM briefs')) return { results: priorBriefs };
                return { results: [] };
              },
            };
          },
        };
      },
    };
    const r200 = await handleV2GioJournalismRoute({
      url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26&event=401910999'),
      env: { ARCHIVE_DB: fakeDb },
    });
    assert.equal(r200.status, 200);
    const body = await r200.json();
    assert.equal(body.schema, 'field.gio.journalism.v1');
    assert.equal(body.callback.date, '2026-11-18');

    // ADR-002 amnesty zone: the same row with its scores and drama but no finalized_at is refused, not served.
    for (const unfinalized of [null, '']) {
      const unfinalizedDb = {
        prepare(sql) {
          return {
            bind() {
              return {
                async first() {
                  if (sql.includes('WHERE (espn_event_id = ? OR id = ?)')) return { ...tonightUpset, finalized_at: unfinalized };
                  return null;
                },
                async all() {
                  if (sql.includes('FROM regular_season_games')) return { results: [priorMeeting, ...peers] };
                  if (sql.includes('FROM briefs')) return { results: priorBriefs };
                  return { results: [] };
                },
              };
            },
          };
        },
      };
      const rGuard = await handleV2GioJournalismRoute({
        url: new URL('https://relay.test/v2/gio/journalism?sport=nba&date=2026-12-26&event=401910999'),
        env: { ARCHIVE_DB: unfinalizedDb },
      });
      assert.equal(rGuard.status, 404, `finalized_at ${JSON.stringify(unfinalized)} must not be served`);
      const guardBody = await rGuard.json();
      assert.equal(guardBody.error, 'game not finalized in the archive');
      assert.equal(guardBody.schema, undefined, 'no journalism object may ride along with the refusal');
    }
  } catch (err) {
    asyncFailures.push(err?.message || String(err));
  }
}

await runAsyncChecks();

check('J16', 'the two close-game notes are about close games decided by the final margin, never how a game finished, and stay true after a draw', () => {
  // The margins are all the notebook reads: nothing here says who led late, so no sentence may.
  const mk = (id, day, hs, as) => makeGame(id, day, 'Arsenal', 'Chelsea', hs, as, { sport: 'soccer', league: 'EPL' });
  const wins = [1, 2, 3, 4, 5].map((i) => mk(`c${i}`, `2026-12-0${i}`, 2, 1));
  const losses = [1, 2, 3, 4, 5].map((i) => mk(`c${i}`, `2026-12-0${i}`, 1, 2));
  // What is said after a close loss, a close win, a one-sided win and a draw.
  const notes = (priors) => [[0, 1], [1, 0], [4, 0], [1, 1]].map(([hs, as]) =>
    computeBeatNotebook('Arsenal', mk('t', '2026-12-26', hs, as), priors, ASSEMBLED).map((t) => [t.topic, t.verdict, t.summary]));
  const broke = 'Arsenal had been winning close games across the archive but did not win this one';
  const again = 'Arsenal again failed to win a close game, extending an archived pattern';
  assert.deepEqual(notes(wins), [
    [['Close wins', 'broken', broke]],
    [['Close wins', 'confirmed', 'Arsenal won another close game']],
    [['Close wins', 'open', 'Arsenal has built a habit of winning close games across the archive']],
    [['Close wins', 'broken', broke]],
  ]);
  assert.deepEqual(notes(losses), [
    [['Close losses', 'confirmed', again]],
    [['Close losses', 'broken', 'Arsenal had been losing close games across the archive before winning this one']],
    [['Close losses', 'open', 'Close games have repeatedly gone against Arsenal in the archive']],
    [['Close losses', 'confirmed', again]],
  ]);
});

check('J17', 'a level final score is labelled "Level finish" and never a hold: only a score that was read counts, the other labels keep their order, and the served object and the writer\'s packet both say it', () => {
  const mk = (hs, as, extras = {}) => makeGame('t', '2026-12-26', 'Arsenal', 'Chelsea', hs, as, { sport: 'soccer', league: 'EPL', ...extras });
  assert.deepEqual(classifyStoryShape(mk(3, 3)), { key: 'level_finish', label: 'Level finish' });
  assert.deepEqual(classifyStoryShape(mk(0, 0)), { key: 'level_finish', label: 'Level finish' });
  // D1 can hand a score over as text, and the classifier also accepts the camelCase spelling.
  assert.equal(classifyStoryShape(mk('2', '2')).key, 'level_finish');
  assert.equal(classifyStoryShape({ homeScore: 1, awayScore: 1 }).key, 'level_finish');
  // A decided match with nothing else to say keeps the default, by either side.
  assert.deepEqual(classifyStoryShape(mk(2, 1)), { key: 'routine_hold', label: 'Routine hold' });
  assert.equal(classifyStoryShape(mk(1, 2)).key, 'routine_hold');
  // A score that was never read is not a draw: the margin reads a missing score as 0, the label must not.
  assert.equal(classifyStoryShape(mk(null, null)).key, 'routine_hold');
  assert.equal(classifyStoryShape(mk(0, null)).key, 'routine_hold');
  assert.equal(classifyStoryShape(mk(null, 0)).key, 'routine_hold');
  assert.equal(classifyStoryShape({}).key, 'routine_hold');
  // The label takes only the default's place: a draw that ends a habit of close wins is still a quiet crack.
  assert.equal(classifyStoryShape(mk(1, 1), { threads: [{ verdict: 'broken' }] }).key, 'quiet_crack');
  assert.equal(classifyStoryShape(mk(1, 1), { threads: [{ verdict: 'confirmed' }, { verdict: 'open' }] }).key, 'level_finish');

  // The real row, whole, as the deployed relay served it on 2026-12-31: Man City 3, Chelsea 3 on 2026-12-12. The deployed route labelled it
  // "Routine hold" that day, above the lead "Man City and Chelsea finished level without an archived outlier to separate them."
  const real = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-archive-row-epl-man-city-chelsea-2026-12-12.json', import.meta.url)), 'utf8')).row;
  assert.deepEqual([real.id, real.home_score, real.away_score, Boolean(real.finalized_at)], ['EPL_2026-12-12_e401878742', 3, 3, true]);
  const doc = assembleGioJournalism({ game: real, peers: [], priorBriefs: [], assembledAt: ASSEMBLED });
  assert.deepEqual(doc.storyShape, { key: 'level_finish', label: 'Level finish' });
  assert.equal(doc.brief.clauses[0].text, 'Man City and Chelsea finished level without an archived outlier to separate them.');
  const packet = formatEditorialPromptPacket(doc);
  assert.ok(packet.includes('Story shape: Level finish'), packet);
  assert.ok(!packet.includes('Routine hold'), packet);
  // The same row with a winner is what the default still describes.
  const decided = assembleGioJournalism({ game: { ...real, home_score: 3, away_score: 2 }, peers: [], priorBriefs: [], assembledAt: ASSEMBLED });
  assert.deepEqual(decided.storyShape, { key: 'routine_hold', label: 'Routine hold' });
  assert.ok(formatEditorialPromptPacket(decided).includes('Story shape: Routine hold'));
});

check('J20', 'a win by 15 or more is wire to wire only when the period scores show the winner ahead after every period, and the drama peak is not read', () => {
  // Made-up games: a 120-100 final (or 110-100) with period scores that add up to it. The drama peak of 88 is there on purpose: under the old
  // rule a peak of 35 or more kept the label off.
  const blowout = (hls, als, extras = {}) => ({
    ...makeGame('b', '2026-12-26', 'Brooklyn Nets', 'Boston Celtics', 120, 100, { drama: 88, ...extras }), homeLinescores: hls, awayLinescores: als,
  });
  assert.deepEqual(classifyStoryShape(blowout([30, 30, 30, 30], [25, 25, 25, 25])), { key: 'wire_to_wire', label: 'Wire to wire' });
  // The loser ahead after the first period, or level after it, is not the winner ahead throughout.
  assert.equal(classifyStoryShape(blowout([20, 40, 30, 30], [25, 25, 25, 25])).key, 'routine_hold');
  assert.equal(classifyStoryShape(blowout([25, 35, 30, 30], [25, 25, 25, 25])).key, 'routine_hold');
  // No period scores (what the archive row has), or lists of different lengths, prove nothing, whatever the drama peak.
  assert.equal(classifyStoryShape(blowout(undefined, undefined, { drama: null })).key, 'routine_hold');
  assert.equal(classifyStoryShape(blowout([], [], { drama: 10 })).key, 'routine_hold');
  assert.equal(classifyStoryShape(blowout([30, 30, 30, 30], [25, 25, 25])).key, 'routine_hold');
  assert.equal(classifyStoryShape(blowout([30, 30, 30], [25, 25, 25, 25])).key, 'routine_hold');
  // Period scores are read as numbers: the same scores as text give the same answer.
  assert.equal(classifyStoryShape(blowout(['30', '30', '30', '30'], ['25', '25', '25', '25'])).key, 'wire_to_wire');
  // A period score that is not there proves nothing, on either side. (These two lists cannot add up to the final score; each half's margin is
  // kept equal so that the second-half rule, which is asked first, stays out of it.)
  assert.equal(classifyStoryShape(blowout([30, 30, 30, 30], [null, 25, 25, 0])).key, 'routine_hold');
  assert.equal(classifyStoryShape(blowout([60, null, 35, 25], [25, 25, 25, 25])).key, 'routine_hold');
  // The winner's period scores are the ones read, home or away.
  const away = { ...makeGame('b', '2026-12-26', 'Brooklyn Nets', 'Boston Celtics', 100, 120), homeLinescores: [25, 25, 25, 25], awayLinescores: [30, 30, 30, 30] };
  assert.equal(classifyStoryShape(away).key, 'wire_to_wire');
  assert.equal(classifyStoryShape({ ...away, homeLinescores: [35, 15, 25, 25] }).key, 'routine_hold');
  // The margin of 15 stays.
  const ten = { ...makeGame('b', '2026-12-26', 'Brooklyn Nets', 'Boston Celtics', 110, 100), homeLinescores: [30, 30, 25, 25], awayLinescores: [25, 25, 25, 25] };
  assert.equal(classifyStoryShape(ten).key, 'routine_hold');
});

check('J21', 'two real rows of one night: the upset that went past regulation is served and written as a late heist, and the 5-1 upset the drama rule also called one is not', () => {
  // Both rows whole, as the deployed relay served them on 2027-01-02. Islanders 3, Golden Knights 2 went past regulation (went_to_ot 1, peak 95);
  // Blackhawks 5, Senators 1 did not (went_to_ot 0, peak 70). Each away side was the market's underdog, and the deployed route labelled both
  // "Late heist" that day.
  const fx = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-archive-rows-story-label-2026-12-18.json', import.meta.url)), 'utf8'));
  const late = fx.past_regulation;
  const early = fx.regulation;
  assert.deepEqual([late.id, late.home_score, late.away_score, late.went_to_ot, late.drama_peak], ['NHL_2026-12-18_e401892960', 2, 3, 1, 95]);
  assert.deepEqual([early.id, early.home_score, early.away_score, early.went_to_ot, early.drama_peak], ['NHL_2026-12-18_e401891810', 1, 5, 0, 70]);
  const docLate = assembleGioJournalism({ game: late, peers: [], priorBriefs: [], assembledAt: ASSEMBLED });
  const docEarly = assembleGioJournalism({ game: early, peers: [], priorBriefs: [], assembledAt: ASSEMBLED });
  // The market's underdog won both, read from each row's own opening odds.
  assert.equal(docLate.analyses.delivery.upset, true);
  assert.equal(docEarly.analyses.delivery.upset, true);
  assert.deepEqual(docLate.storyShape, { key: 'late_heist', label: 'Late heist' });
  assert.deepEqual(docEarly.storyShape, { key: 'routine_hold', label: 'Routine hold' });
  assert.ok(formatEditorialPromptPacket(docLate).includes('Story shape: Late heist'));
  const packetEarly = formatEditorialPromptPacket(docEarly);
  assert.ok(packetEarly.includes('Story shape: Routine hold'), packetEarly);
  assert.ok(!packetEarly.includes('Late heist'), packetEarly);
});

// The texts in J18 and J19 are stored write-ups, whole, read from the deployed relay's slates on 2026-12-31 (the game id and day of each is
// beside it). In the rows that go through `quoted`, only the text is real: the two game rows around it are this file's helper rows.
const quoted = (text) => computeRematchMemory(
  makeGame('g_now', '2026-12-26', 'Nets', 'Pelicans', 113, 110),
  [makeGame('401937110', '2026-12-10', 'Nets', 'Pelicans', 100, 102, { espn: '401937110' })],
  [{ game_id: '401937110', date: '2026-12-10', brief_type: 'game_recap', brief_text: text, created_at: '2026-12-10 10:01:58' }],
  ASSEMBLED
).callback.excerpt;

check('J18', 'a quoted sentence does not stop at an initial: a player\'s (plain or accented), a club\'s ("D.C. United") or a venue\'s ("U.S. Bank Stadium", "Allen E. Paulson Stadium")', () => {
  // The real rows of Preston 1, Boro 3 (2026-12-12), whole. On 2026-12-31 the deployed route served this match as
  // `In Preston's previous outing against Portsmouth on 2026-12-09, FIELD noted: "R."`: the stored recap opens with a player's initial.
  const fx = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-archive-rows-preston-boro-quote-2026-12-12.json', import.meta.url)), 'utf8'));
  assert.deepEqual(
    [fx.game.id, fx.prior.id, fx.served.teamCallbacks[0].excerpt],
    ['EFL Championship_2026-12-12_e401880094', 'EFL Championship_2026-12-09_e401880102', 'R.']
  );
  const whole = 'R. Kavuma-Mcqueen secured a 1-0 win for Portsmouth at Deepdale tonight by scoring in the 84th minute.';
  const recap = fx.priorBriefs.find((b) => b.brief_type === 'game_recap');
  assert.ok(recap.brief_text.startsWith(`${whole} Portsmouth moves to`), 'the fixture\'s recap must be the one the route quoted');
  const doc = assembleGioJournalism({ game: fx.game, peers: [fx.prior], priorBriefs: fx.priorBriefs, assembledAt: ASSEMBLED });
  assert.equal(doc.teamCallbacks[0].excerpt, whole);
  assert.ok(doc.brief.text.endsWith(`In Preston's previous outing against Portsmouth on 2026-12-09, FIELD noted: "${whole}"`), doc.brief.text);
  assert.ok(formatEditorialPromptPacket(doc).includes(`Prior FIELD brief callback (Preston v Portsmouth, 2026-12-09): "${whole}"`), 'the writer\'s packet quotes the same whole sentence');

  // Two initials after lower-case words (Ligue 1, 401876378, 2026-12-04).
  assert.equal(
    quoted("PSG secured a 2-0 win over Toulouse at Stadium Municipal de Toulouse as an M. McKenzie own goal at 15' this season and an F. Torres strike at 30' this season decided the match. S. Mayulu received a red card at 64' this season, forcing PSG to finish with 10 men."),
    "PSG secured a 2-0 win over Toulouse at Stadium Municipal de Toulouse as an M. McKenzie own goal at 15' this season and an F. Torres strike at 30' this season decided the match."
  );
  // "St." and an initial in one sentence (MLS, 401937600, 2026-12-06).
  assert.equal(
    quoted('St. Louis defeated Dallas 2-0 tonight at Toyota Stadium after O. Urhoghide received a red card in the 65th minute. D. Polvara scored in the 68th minute and S. Becher added a goal in the 77th minute.'),
    'St. Louis defeated Dallas 2-0 tonight at Toyota Stadium after O. Urhoghide received a red card in the 65th minute.'
  );
  // An accented initial, last of five (La Liga, 401882849, 2026-10-10).
  assert.equal(
    quoted('Athletic dismantled Rayo 5-0 at the Estadio de Vallecas behind goals from B. Gerenabarrena, O. Sancet, I. Ruiz de Galarreta, A. Laporte, and Á. Berenguer this match. Athletic improves to a 6-5-4 record this season, while Rayo falls to a 5-3-7 record this season.'),
    'Athletic dismantled Rayo 5-0 at the Estadio de Vallecas behind goals from B. Gerenabarrena, O. Sancet, I. Ruiz de Galarreta, A. Laporte, and Á. Berenguer this match.'
  );
  // A club's initials (MLS, 761803, 2026-09-13).
  assert.equal(
    quoted('Atlanta and D.C. United played to a 0-0 draw tonight at Audi Field. Atlanta enters this match with a 6-5-14 record this season, while D.C. United holds a 6-11-7 record this season.'),
    'Atlanta and D.C. United played to a 0-0 draw tonight at Audi Field.'
  );
  // A venue's initials: the deployed route served this one as "... defeating Atlanta 28-14 at U.S." on 2026-12-31 (NFL, 401873084, 2026-11-29).
  assert.equal(
    quoted('Minnesota improved to 8-3 this season by defeating Atlanta 28-14 at U.S. Bank Stadium. The Vikings outscored the Falcons 14-0 in both the first and fourth quarters this season.'),
    'Minnesota improved to 8-3 this season by defeating Atlanta 28-14 at U.S. Bank Stadium.'
  );
  // A middle initial in a venue's name; the recap is one sentence (CFB, 401856806, 2026-09-26).
  const oneSentence = "Houston's balanced offense overwhelmed Georgia Southern 42-28 tonight at Allen E. Paulson Stadium, improving the Cougars to 3-1 this season while the Eagles fell to 1-3 and remained winless in Sun Belt Conference play.";
  assert.equal(quoted(oneSentence), oneSentence);
});

check('J19', 'a lone capital that names a group or a division still ends the sentence ("the top spot in Group C.", "standing in Serie A."), and so does a word in capitals ("on ESPN.")', () => {
  // FIFA World Cup, 1489406, 2026-06-25.
  assert.equal(
    quoted('Brazil’s 3-0 victory in Miami was a masterclass in patience, with Vinícius Júnior opening the scoring in the 7th minute before Matheus Cunha added insurance to cement the top spot in Group C. While Scotland’s defensive discipline held firm for stretches, the sheer technical depth of this Brazilian side eventually overwhelmed them.'),
    'Brazil’s 3-0 victory in Miami was a masterclass in patience, with Vinícius Júnior opening the scoring in the 7th minute before Matheus Cunha added insurance to cement the top spot in Group C.'
  );
  // A preview stored 2026-10-26 under type epl_match, with no game id.
  assert.equal(
    quoted('AS Roma hosts Cagliari at Stadio Olimpico seeking to climb from their current 11th place standing in Serie A. Cagliari enters the match sitting 19th, needing points to escape the relegation zone after failing to secure a win in their last five league fixtures.'),
    'AS Roma hosts Cagliari at Stadio Olimpico seeking to climb from their current 11th place standing in Serie A.'
  );
  // WNBA, 401857011, 2026-06-21.
  assert.equal(
    quoted('Liberty hold an 11-5 record entering this matchup against the 7-8 Sparks at crypto.com Arena on ESPN. Breanna Stewart leads New York with 19.5 PPG this season, while Kelsey Plum anchors Los Angeles with 25.0 PPG this season.'),
    'Liberty hold an 11-5 record entering this matchup against the 7-8 Sparks at crypto.com Arena on ESPN.'
  );
});

const failed = rows.filter((r) => !r.ok);
if (failed.length || asyncFailures.length) {
  for (const r of failed) console.error(`FAIL ${r.id} ${r.desc}: ${r.error}`);
  for (const e of asyncFailures) console.error('ASYNC FAIL:', e);
  process.exit(1);
}

if (!process.argv.includes('--mutate')) {
  console.log(`check-gio-journalism: ${rows.length} of ${rows.length} passed`);
  process.exit(0);
}

// ── Mutation checks (Rule 90) ────────────────────────────────────────────────
const MUTATIONS = [
  ['M1 outlier min sample lowered to 1', 'const OUTLIER_MIN_SAMPLE = 10;', 'const OUTLIER_MIN_SAMPLE = 1;'],
  ['M2 numeral budget disabled', 'if (kept.length === 0 || used + n <= maxTotal)', 'if (true)'],
  ['M3 upset marked measured instead of inferred', "claimKind: 'inferred',\n      statement: `${dogTeam} flipped", "claimKind: 'measured',\n      statement: `${dogTeam} flipped"],
  ['M4 route missing event param check', 'if (!sportParam || !date || !event)', 'if (!sportParam || !date)'],
  ['M5 finality guard removed', 'if (!game.finalized_at) {', 'if (false) {'],
  ['M6 D1 stamps left without a zone', "return m ? `${m[1]}T${m[2]}Z` : v;", 'return v;'],
  ['M7 a climb that stalled is written as pulling away again', "summary = `A climb in ${possessive(teamName)} scoring margin stalled tonight`;", "summary = `A stretch where ${teamName} had been pulling away from opponents stalled tonight`;"],
  ['M9 a decimal point ends the sentence again', "const end = /[.!?](?=\\s|$)/g;", "const end = /[.!?]/g;"],
  ['M10 the callback date is the day the brief was filed under again', "date: String(meeting.date).slice(0, 10),", "date: String(matchingBrief.date || latestDate).slice(0, 10),"],
  ['M11 a live line may be quoted again', "&& !CALLBACK_SKIPPED_BRIEF_TYPES.includes(String(b.brief_type ?? '')))", ")"],
  ['M12 a name suffix ends the sentence again', "if (m[0] === '.' && NOT_A_SENTENCE_END.test(head)) continue;", ""],
  ['M13 a record of close losses is called late-game leaks again', "topic: 'Close losses'", "topic: 'Late-game leaks'"],
  ['M14 a close win is written as a nerve held in a tight finish again', ': verdict === \'confirmed\' ? `${teamName} won another close game`', ': verdict === \'confirmed\' ? `${teamName} once again held its nerve in a tight finish`'],
  ['M8 a name ending in s takes s-apostrophe-s again', "const possessive = (name) => (/s$/i.test(String(name)) ? `${name}'` : `${name}'s`);", "const possessive = (name) => `${name}'s`;"],
  ['M15 a level finish is a routine hold again', "let key = level ? 'level_finish' : 'routine_hold';", "let key = 'routine_hold';"],
  ['M16 a row with no score counts as a draw', 'const level = hsRead !== null && asRead !== null && hsRead === asRead;', 'const level = hs === as;'],
  ['M17 the level label outranks a broken close-win habit', "else if (broken && margin <= 6) key = 'quiet_crack';", "else if (broken && margin <= 6 && !level) key = 'quiet_crack';"],
  ['M18 the level key is served under the default label', "level_finish: 'Level finish',", "level_finish: 'Routine hold',"],
  ['M19 a decided game takes the level label', "let key = level ? 'level_finish' : 'routine_hold';", "let key = level ? 'routine_hold' : 'level_finish';"],
  ['M20 an initial ends the sentence again', "    if (m[0] === '.' && AN_INITIAL.test(head) && !A_LETTERED_NAME.test(head)) continue;\n", ""],
  ['M21 a lettered group or division is read as an initial', " && !A_LETTERED_NAME.test(head)) continue;", ") continue;"],
  ['M22 only an unaccented capital counts as an initial', "const AN_INITIAL = /(?:^|[^\\p{L}\\p{N}_])\\p{Lu}\\.$/u;", "const AN_INITIAL = /\\b[A-Z]\\.$/;"],
  ['M23 a word in capitals counts as an initial', "const AN_INITIAL = /(?:^|[^\\p{L}\\p{N}_])\\p{Lu}\\.$/u;", "const AN_INITIAL = /\\p{Lu}\\.$/u;"],
  ['M24 Serie A is read as an initial', "(?:Group|Serie)\\s\\p{Lu}", "(?:Group)\\s\\p{Lu}"],
  ['M25 Group C is read as an initial', "(?:Group|Serie)\\s\\p{Lu}", "(?:Serie)\\s\\p{Lu}"],
  ['M26 the late heist reads the drama peak again', "if (marketUpset && pastRegulation) key = 'late_heist';", "if (marketUpset && (finite(game.drama_peak ?? game.dramaPeak) ?? 0) >= 65) key = 'late_heist';"],
  ['M27 any market upset is a late heist', "if (marketUpset && pastRegulation) key = 'late_heist';", "if (marketUpset) key = 'late_heist';"],
  ['M28 a game past regulation is a late heist without a market upset', "if (marketUpset && pastRegulation) key = 'late_heist';", "if (pastRegulation) key = 'late_heist';"],
  ['M29 a row that does not say counts as past regulation', 'const pastRegulation = finite(game.went_to_ot ?? game.wentToOt) === 1;', 'const pastRegulation = finite(game.went_to_ot ?? game.wentToOt) !== 0;'],
  ['M30 the camelCase spelling of the flag is not read', 'const pastRegulation = finite(game.went_to_ot ?? game.wentToOt) === 1;', 'const pastRegulation = finite(game.went_to_ot) === 1;'],
  ['M31 wire to wire reads the drama peak again', "else if (margin >= 15 && aheadAfterEveryPeriod) key = 'wire_to_wire';", "else if (margin >= 15 && (finite(game.drama_peak ?? game.dramaPeak) ?? 0) < 35) key = 'wire_to_wire';"],
  ['M32 a wide margin alone is wire to wire', "else if (margin >= 15 && aheadAfterEveryPeriod) key = 'wire_to_wire';", "else if (margin >= 15) key = 'wire_to_wire';"],
  ['M33 wire to wire on any margin', "else if (margin >= 15 && aheadAfterEveryPeriod) key = 'wire_to_wire';", "else if (margin >= 1 && aheadAfterEveryPeriod) key = 'wire_to_wire';"],
  ['M34 a row with no period scores reads as ahead throughout', 'if (hls.length > 0 && hls.length === als.length) {', 'if (hls.length === als.length) {'],
  ['M35 period lists of different lengths are compared anyway', 'if (hls.length > 0 && hls.length === als.length) {', 'if (hls.length > 0) {'],
  ['M36 level after a period counts as ahead', 'return w > l; });', 'return w >= l; });'],
  ['M37 wire to wire always reads the home side', 'const [winner, loser] = hs > as ? [hls, als] : [als, hls];', 'const [winner, loser] = [hls, als];'],
  ['M38 a missing period score of the losing side counts as nothing scored', 'l += finite(loser[i]) ?? NaN;', 'l += finite(loser[i]) ?? 0;'],
  ['M39 a missing period score of the winning side is skipped', 'w += finite(n) ?? NaN;', 'w += finite(n) ?? 30;'],
  ['M40 period scores given as text are not read', 'w += finite(n) ?? NaN;', "w += typeof n === 'number' ? n : NaN;"],
];

const src = readFileSync(SRC_PATH, 'utf8');
let caught = 0;
for (const [name, from, to] of MUTATIONS) {
  const occurrences = src.split(from).length - 1;
  assert.equal(occurrences, 1, `mutation anchor must appear once: ${name}`);
  const tmp = path.join(path.dirname(SRC_PATH), `.gio-journalism-mutant-${Date.now()}.mjs`);
  writeFileSync(tmp, src.replace(from, to), 'utf8');
  try {
    const res = spawnSync(process.execPath, [HERE], {
      env: { ...process.env, GIO_JOURNALISM_MODULE: tmp },
      encoding: 'utf8',
    });
    if (res.status === 0) {
      console.error(`MUTANT SURVIVED: ${name}`);
      process.exit(1);
    }
    caught++;
  } finally {
    unlinkSync(tmp);
  }
}
console.log(`check-gio-journalism --mutate: ${caught} of ${MUTATIONS.length} mutants caught`);
