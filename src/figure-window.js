// Figure-window record: does a stored game brief keep the window the prompt gave a leader's number?
// CC-CMD-2026-08-23-finality-dimension (field-laboratory docs/), ask A3, STAGE 2, owner ruling 2026-12-18:
// "We want whatever gets us the most information without deleting or overwriting anything."
//
// THE DEFECT IT MEASURES (A3, F5). The model is told, in the prompt's own labelled line, which number is a
// season figure and which a game figure: `Season leaders: NYR: Alexis Lafreniere 14 Goals ...` (pre-game) or
// `Game leaders: STL: Mason McTavish 2 Goals ...` (in play and after). The number itself carries no window.
// Stage 1 (field-laboratory scripts/figure-window-census.mjs, 30 days, 2026-11-18..12-17) measured the briefs
// as stored and found 33 of 49 NHL "this season" goal figures were the player's game goals. A stored brief is
// overwritten by the next cycle, and the prompt is not stored, so stage 1 could not see what the model was
// shown. This records it at the one moment both are in hand: the queue consumer, with the text it just wrote and
// the leaders the job carried.
//
// WHAT THIS DOES NOT DO (the owner's ruling, and Rule 47): it changes no `brief_text`, `quality_score` or
// `scoring_version`, retries nothing, rewrites nothing and refuses nothing. It INSERTS one row per consumer write
// into its own table and never updates or deletes one: a later cycle for the same game adds a row. The verdict is
// evidence, not a ruling; every row keeps the text it judged and the leaders it was judged against, so a later
// reader can overrule any verdict with a better rule (`rules_version` says which rule wrote the row).
//
// WHAT IT COVERS, said where it is read (Rule 91): the briefs the queue consumer writes for a `game-brief` job,
// the dominant writer and not the other nine. A row is `compared` when the sport is NBA or NHL and the job carried
// the prompt's leaders line; `no-comparator` for an NBA or NHL job that did not (the World Cup and NHL post-game
// prompts carry none); `sport-not-judged` for any other sport. Every consumer write gets a row, so the
// denominator of any rate is the row count and not a guess.
//
// The pure functions below are PORTED from scripts/figure-window-census.mjs in field-laboratory (stage 1), with
// the same behaviour; that file is where they were measured against 354 real box scores. Behaviour is pinned
// here by scripts/check-figure-window-record.mjs.

export const FIGURE_WINDOW_RULES_VERSION = 1;
/** The sports the pairing is built and read for. Other sports are recorded as `sport-not-judged`, not guessed at. */
export const JUDGED_SPORTS = ['NBA', 'NHL'];
/**
 * A leader category label (ESPN's shortDisplayName, lower-cased) -> the count unit a brief names it by. Read off the
 * live scoreboards of 2026-12-18 (48 events): NBA after the game Pts/Reb/Ast, NHL in every state Goals/Assists/Points.
 * NBA pre-game PPG/RPG/APG are per-game averages and are NOT here on purpose: a count figure is never an average.
 * An NBA in-play label set was not live at the read; a label not in this map is counted in `items_total` and not in
 * `items_counted`, so an unmapped label shows as a gap in the row and is not silently treated as a match.
 */
export const UNIT_OF_CAT = { goals: 'goal', assists: 'assist', points: 'point', pts: 'point', reb: 'rebound', ast: 'assist' };
export const COVERAGES = ['compared', 'no-comparator', 'sport-not-judged'];
export const VERDICTS = [
  'GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW',
  'GAME-LEADER-GAME-WINDOW', 'SEASON-LEADER-SEASON-WINDOW', 'LEADER-NO-WINDOW',
  'VALUE-DIFFERS', 'LEADER-OTHER-CATEGORY', 'NO-LEADER-NAMED', 'AMBIGUOUS-PLAYER', 'AVERAGE', 'NO-COMPARATOR',
];
/** The two verdicts where the brief's window word contradicts the label the prompt put on the same number. */
export const MISLABEL_VERDICTS = new Set(['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW']);

const deburr = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Sentences of a brief. Pure. */
export const sentencesOf = text => String(text ?? '').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);

/** Clause boundaries inside a sentence: [start, end) pairs, split at , ; : ( ) and dashes. Pure. */
export const clausesOf = s => {
  const out = []; let start = 0;
  for (const m of s.matchAll(/[,;:()\u2013\u2014]/g)) { out.push([start, m.index]); start = m.index + 1; }
  out.push([start, s.length]); return out;
};

const WINDOWS = [
  ['THIS_SEASON', /\b(this season|on the year|this year)\b/gi],
  ['GAME', /\b(tonight|this game|today|in regulation|in the (?:first|second|third|fourth|final|opening) (?:quarter|period|frame|half))\b/gi],
];
/** Is this window phrase the end of a record ("24-7-4 record this season")? Then it dates the record, not a figure beside it. Pure. */
export const attachedToRecord = (s, at) => /(\d+-\d+(?:-\d+)?\s+(?:home\s+|road\s+)?(?:record|mark)?\s*|\b(?:record|mark)\s*)$/i.test(s.slice(Math.max(0, at - 30), at));
/** Every window phrase of a sentence that dates a figure (not a record), with its place. Pure. */
export const windowsOf = s => WINDOWS.flatMap(([kind, re]) => [...s.matchAll(re)].map(m => ({ kind, at: m.index, end: m.index + m[0].length }))).filter(w => !attachedToRecord(s, w.at)).sort((a, b) => a.at - b.at);

/** Count figures ("22 points", "2 goals") with unit and place; an average ("per game", "a game") has `average: true`. Pure. */
export const figuresOf = s => [...s.matchAll(/(?<![\d.])(\d{1,3})\s+(points?|rebounds?|assists?|goals?)\b(\s+(?:per game|a game|a night|per night))?/gi)]
  .map(m => ({ value: Number(m[1]), unit: m[2].toLowerCase().replace(/s$/, ''), at: m.index, end: m.index + m[1].length + 1 + m[2].length, average: Boolean(m[3]) }));

/** The window that governs a figure, { kind, from }: its own clause's nearest following phrase, else nearest preceding, else a phrase opening the sentence. `{ kind: 'NONE' }` when none. Pure. */
export const windowFor = (s, fig) => {
  const [cs, ce] = clausesOf(s).find(([a, b]) => fig.at >= a && fig.at < b + 1) ?? [0, s.length];
  const here = windowsOf(s).filter(w => w.at >= cs && w.end <= ce);
  const after = here.find(w => w.at >= fig.end);
  if (after) return { kind: after.kind, from: 'following' };
  const before = [...here].reverse().find(w => w.end <= fig.at);
  if (before) return { kind: before.kind, from: 'preceding' };
  const lead = windowsOf(s).find(w => w.at < 12 && w.at < fig.at);
  return lead ? { kind: lead.kind, from: 'lead' } : { kind: 'NONE', from: null };
};

/** The leader a figure belongs to: the latest leader name before it in the sentence (a surname alone counts, an accent does not matter). `players`: [{ name, ... }]. Pure. */
export const playerFor = (s, fig, players) => {
  const hay = deburr(s);
  const found = [];
  for (const p of players) {
    const full = deburr(p.name), last = full.split(/\s+/).slice(-1)[0];
    for (const token of new Set([full, last])) {
      if (token.length < 3) continue;
      for (const m of hay.matchAll(new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'))) if (m.index < fig.at) found.push({ p, at: m.index, len: token.length });
    }
  }
  if (found.length === 0) return null;
  const latest = Math.max(...found.map(f => f.at));
  const names = [...new Set(found.filter(f => f.at === latest).map(f => f.p.name))];
  return names.length === 1 ? { player: found.find(f => f.at === latest).p } : { ambiguous: names };
};

/** The verdict for a figure equal to a leader's value: the prompt's label for that number against the brief's window word. Pure. */
export const verdictOf = ({ leaderWindow, window }) => {
  if (window === 'NONE') return 'LEADER-NO-WINDOW';
  if (leaderWindow === 'Game') return window === 'THIS_SEASON' ? 'GAME-LEADER-WITH-SEASON-WINDOW' : 'GAME-LEADER-GAME-WINDOW';
  return window === 'GAME' ? 'SEASON-LEADER-WITH-GAME-WINDOW' : 'SEASON-LEADER-SEASON-WINDOW';
};

/** The leaders the prompt carried, as players with the count items that have a unit. `leaders`: { window, groups:[{ abbr, items:[{ player, value, cat }] }] }. Pure. */
export const playersOfLeaders = leaders => {
  const byName = new Map();
  let total = 0, counted = 0;
  for (const g of leaders?.groups ?? []) for (const it of g.items ?? []) {
    total++;
    const unit = UNIT_OF_CAT[String(it.cat ?? '').toLowerCase()];
    const entry = byName.get(it.player) ?? { name: it.player, team: g.abbr ?? '', items: [] };
    byName.set(it.player, entry);
    const num = Number(it.value);
    if (unit && Number.isFinite(num) && String(it.value).trim() !== '') { counted++; entry.items.push({ unit, value: num, raw: String(it.value), cat: it.cat }); }
  }
  return { players: [...byName.values()], total, counted };
};

/**
 * Judge every count figure of one brief against the leaders its prompt carried. Pure.
 * @returns {{ coverage, leaders_window, items_total, items_counted, figures, n_figures, n_mislabel }}
 */
export function judgeBrief({ text, sport, leaders }) {
  if (!JUDGED_SPORTS.includes(sport)) {
    return { coverage: 'sport-not-judged', leaders_window: null, items_total: 0, items_counted: 0, figures: [], n_figures: 0, n_mislabel: 0 };
  }
  if (leaders != null && leaders.window !== 'Season' && leaders.window !== 'Game') {
    throw new Error(`figure-window: leaders.window must be 'Season' or 'Game', got ${JSON.stringify(leaders.window)}`);
  }
  const compared = leaders != null;
  const { players, total, counted } = compared ? playersOfLeaders(leaders) : { players: [], total: 0, counted: 0 };
  const figures = [];
  for (const s of sentencesOf(text)) for (const fig of figuresOf(s)) {
    const base = { sentence: s.slice(0, 260), unit: fig.unit, value: fig.value };
    if (fig.average) { figures.push({ ...base, window: 'NONE', windowFrom: null, player: null, leaderValue: null, verdict: 'AVERAGE' }); continue; }
    const { kind: window, from: windowFrom } = windowFor(s, fig);
    const row = { ...base, window, windowFrom, player: null, leaderValue: null };
    if (!compared) { figures.push({ ...row, verdict: 'NO-COMPARATOR' }); continue; }
    const who = playerFor(s, fig, players);
    if (who === null) { figures.push({ ...row, verdict: 'NO-LEADER-NAMED' }); continue; }
    if (who.ambiguous) { figures.push({ ...row, verdict: 'AMBIGUOUS-PLAYER', candidates: who.ambiguous }); continue; }
    row.player = who.player.name;
    const items = who.player.items.filter(it => it.unit === fig.unit);
    if (items.length === 0) { figures.push({ ...row, verdict: 'LEADER-OTHER-CATEGORY' }); continue; }
    const match = items.find(it => it.value === fig.value);
    if (!match) { figures.push({ ...row, leaderValue: items[0].raw, verdict: 'VALUE-DIFFERS' }); continue; }
    figures.push({ ...row, leaderValue: match.raw, verdict: verdictOf({ leaderWindow: leaders.window, window }) });
  }
  return {
    coverage: compared ? 'compared' : 'no-comparator',
    leaders_window: compared ? leaders.window : null,
    items_total: total, items_counted: counted,
    figures, n_figures: figures.length, n_mislabel: figures.filter(f => MISLABEL_VERDICTS.has(f.verdict)).length,
  };
}

// ── the table: insert-only ──────────────────────────────────────────────────────────────────────────────────
// Every runtime CREATE TABLE in this repo is on ARCHIVE_DB (budget-helpers.js). There is no UPSERT, UPDATE or
// DELETE anywhere in this file, by design and by check: a second write for the same game adds a row.
export const FIGURE_WINDOW_DDL = [
  `CREATE TABLE IF NOT EXISTS figure_window_records (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
     date TEXT NOT NULL,
     brief_id TEXT NOT NULL,
     game_id TEXT,
     sport TEXT,
     brief_type TEXT,
     job_id TEXT,
     cycle_id TEXT,
     rules_version INTEGER NOT NULL,
     coverage TEXT NOT NULL,
     leaders_window TEXT,
     leaders_json TEXT,
     items_total INTEGER NOT NULL,
     items_counted INTEGER NOT NULL,
     brief_text TEXT NOT NULL,
     figures_json TEXT NOT NULL,
     n_figures INTEGER NOT NULL,
     n_mislabel INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_figure_window_records_date ON figure_window_records (date, id)`,
  `CREATE INDEX IF NOT EXISTS idx_figure_window_records_brief ON figure_window_records (brief_id, id)`,
];
export const FIGURE_WINDOW_INSERT = `INSERT INTO figure_window_records
  (date, brief_id, game_id, sport, brief_type, job_id, cycle_id, rules_version, coverage, leaders_window, leaders_json,
   items_total, items_counted, brief_text, figures_json, n_figures, n_mislabel)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

const _ready = new WeakSet();
/** Create the table and its indexes once per D1 binding. Idempotent. */
export async function ensureFigureWindowTable(env) {
  if (!env.ARCHIVE_DB || _ready.has(env.ARCHIVE_DB)) return;
  for (const ddl of FIGURE_WINDOW_DDL) await env.ARCHIVE_DB.prepare(ddl).run();
  _ready.add(env.ARCHIVE_DB);
}

/**
 * Judge one brief and INSERT the record. The caller wraps this in try/catch (a record must never break brief
 * delivery) and calls it after the briefs row is written, so `briefId` names a row that exists.
 * @param rec { briefId, date, gameId, sport, briefType, jobId, cycleId, text, leaders }
 */
export async function writeFigureWindowRecord(env, rec) {
  if (!env.ARCHIVE_DB) return null;
  const j = judgeBrief({ text: rec.text, sport: rec.sport, leaders: rec.leaders ?? null });
  await ensureFigureWindowTable(env);
  await env.ARCHIVE_DB.prepare(FIGURE_WINDOW_INSERT).bind(
    rec.date, rec.briefId, rec.gameId ?? null, rec.sport ?? null, rec.briefType ?? null, rec.jobId ?? null, rec.cycleId ?? null,
    FIGURE_WINDOW_RULES_VERSION, j.coverage, j.leaders_window, rec.leaders == null ? null : JSON.stringify(rec.leaders),
    j.items_total, j.items_counted, String(rec.text ?? ''), JSON.stringify(j.figures), j.n_figures, j.n_mislabel,
  ).run();
  return j;
}

export const FIGURE_WINDOW_COVERS =
  'One row per briefs write by the game-brief queue consumer (the other nine briefs writers write none). ' +
  "Figures are compared against the prompt's leaders line only for NBA and NHL jobs that carried it (coverage 'compared'); " +
  "an NBA or NHL job without it is 'no-comparator' and any other sport is 'sport-not-judged'. " +
  'A verdict is evidence, not a ruling: brief_text and leaders are kept so any row can be re-judged.';

/** GET /quality/figure-window: rows plus the aggregates under the same filter, so the denominator prints with the answer. Read-only. */
export async function readFigureWindowRecords(env, { date, sport, coverage, limit, offset } = {}) {
  if (date != null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: 400, body: { ok: false, error: 'date must be YYYY-MM-DD' } };
  if (coverage != null && !COVERAGES.includes(coverage)) return { status: 400, body: { ok: false, error: `coverage must be one of ${COVERAGES.join(', ')}` } };
  await ensureFigureWindowTable(env);
  const lim = Math.max(1, Math.min(200, Number.isFinite(Number(limit)) && limit != null ? Math.trunc(Number(limit)) : 50));
  const off = Math.max(0, Number.isFinite(Number(offset)) && offset != null ? Math.trunc(Number(offset)) : 0);
  const clauses = ['1=1']; const binds = [];
  if (date) { clauses.push('date = ?'); binds.push(date); }
  if (sport) { clauses.push('sport = ?'); binds.push(sport); }
  if (coverage) { clauses.push('coverage = ?'); binds.push(coverage); }
  const where = clauses.join(' AND ');
  const agg = await env.ARCHIVE_DB.prepare(
    `SELECT COUNT(*) AS rows_total,
            COALESCE(SUM(coverage = 'compared'), 0) AS compared,
            COALESCE(SUM(coverage = 'no-comparator'), 0) AS no_comparator,
            COALESCE(SUM(coverage = 'sport-not-judged'), 0) AS sport_not_judged,
            COALESCE(SUM(n_figures), 0) AS figures,
            COALESCE(SUM(n_mislabel), 0) AS mislabels
     FROM figure_window_records WHERE ${where}`).bind(...binds).first();
  const r = await env.ARCHIVE_DB.prepare(
    `SELECT id, recorded_at, date, brief_id, game_id, sport, brief_type, job_id, cycle_id, rules_version, coverage, leaders_window,
            leaders_json, items_total, items_counted, brief_text, figures_json, n_figures, n_mislabel
     FROM figure_window_records WHERE ${where} ORDER BY id ASC LIMIT ? OFFSET ?`).bind(...binds, lim, off).all();
  const results = r.results.map(({ leaders_json, figures_json, ...row }) => ({
    ...row, leaders: leaders_json == null ? null : JSON.parse(leaders_json), figures: JSON.parse(figures_json),
  }));
  const total = agg?.rows_total ?? 0;
  return { status: 200, body: {
    ok: true, covers: FIGURE_WINDOW_COVERS, rules_version: FIGURE_WINDOW_RULES_VERSION,
    filter: { date: date ?? null, sport: sport ?? null, coverage: coverage ?? null },
    coverage: { rows: total, compared: agg?.compared ?? 0, no_comparator: agg?.no_comparator ?? 0, sport_not_judged: agg?.sport_not_judged ?? 0, figures: agg?.figures ?? 0, mislabels: agg?.mislabels ?? 0 },
    total, count: results.length, offset: off, hasMore: off + results.length < total, results,
  } };
}
