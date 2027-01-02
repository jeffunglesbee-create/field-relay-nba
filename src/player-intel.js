/**
 * player-intel.js: GET /v2/gio/player, one player's record (player plan step 6; field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md).
 *
 * The record is made by the laboratory's analyses, run here as they are. src/player-intel.bundle.js is the laboratory's built file (the same bytes as
 * field-laboratory test/player-intel.bundle.mjs): it holds the analyses and the reading of the player tables, so which matches count, what is
 * compared and how a sentence is worded are decided in one place. Nothing in this file computes a figure or words a sentence. It checks what was
 * asked, brings the built file its rows and the one stored file it asks for, and turns its answer into a response.
 *
 * Reads, and writes nothing: D1 bsd_player_match and bsd_player_match_status (src/player-rows.js) and regular_season_games; R2
 * bsd/<competition>/<event>/stats.json, the shot list of the player's last match, and only the full-time copy of it.
 * The route does not read the stored team sheets and match events the first reader (src/gio-r2-depth.js, loadPlayerRunFromArchive) reads, and it
 * never falls back to them: a read that fails is a failed answer.
 *
 * Pull only. The record holds separate measures: no drama score, no combined rating and nothing that says what to watch.
 */

import { record, LEAGUES, READS } from './player-intel.bundle.js';
import { matchFileKey } from './player-rows.js';
import { countsAsShot, isOnTarget } from './shot-figures.js';

export const SCHEMA = 'field.gio.player.v2';

/** The first 12 characters of the sha256 of src/player-intel.bundle.js. scripts/check-player-intel.mjs fails when the file's are others. */
export const ANALYSIS_MARK = '65571c66b18d';

export const NAME_MAX = 80;

const reply = (body, status, corsHeaders, more = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', ...more } });

/**
 * What the caller asked for, or why it cannot be answered. The tables hold no names, so the name in the record's sentences is the caller's: it is
 * bounded here and said to be the caller's in the answer, and it is checked against nothing.
 */
export function askOf(url) {
  const id = url.searchParams.get('playerId');
  const given = url.searchParams.get('name');
  const league = url.searchParams.get('league');
  if (id === null || !/^[1-9][0-9]{0,14}$/.test(id)) return { ok: false, why: 'playerId must be a whole number above 0' };
  if (given === null) return { ok: false, why: 'name is required: the player tables hold no names' };
  const name = given.trim();
  if (name === '') return { ok: false, why: 'name is required: the player tables hold no names' };
  if (name.length > NAME_MAX) return { ok: false, why: `name must be ${NAME_MAX} characters or fewer` };
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) return { ok: false, why: 'name must hold no control character' };
  if (league !== null && !LEAGUES.includes(league)) return { ok: false, why: `league must be one of: ${LEAGUES.join(', ')}` };
  return { ok: true, ask: { playerId: Number(id), name, ...(league !== null ? { league } : {}) } };
}

/** What the built file is brought: the rows of its statements, the shot list of one match, the relay's shot rules and the time. */
function bringOf(env, now) {
  const db = env.ARCHIVE_DB;
  const bucket = env.FIELD_DATA;
  return {
    now,
    rules: { countsAsShot, isOnTarget },
    // One batch a list of statements, so the rows of one list are of one moment.
    async run(reads) {
      const answers = await db.batch(reads.map((r) => db.prepare(r.sql).bind(...r.params)));
      return Object.fromEntries(reads.map((r, i) => {
        const rows = answers?.[i]?.results;
        if (!Array.isArray(rows)) throw new Error(`the ${r.name} read gave no list of rows`);
        return [r.name, rows];
      }));
    },
    // `final: 'true'` is what src/bsd-finalize.js writes on the full-time copy; a copy without it is the in-play capture, which is not read.
    async shotList(competition, eventId) {
      const held = await bucket.get(matchFileKey(competition, eventId, 'stats'));
      if (!held || held.customMetadata?.final !== 'true') return undefined;
      return JSON.parse(await held.text())?.shotmap;
    },
  };
}

// STAGED — called by the player view (player plan step 7, field-tonight). Until that page exists the route's one reader is step 6's own done-read.
// What unblocks it and the commands that verify it: outbox/cc-session-2027-01-02-player-plan-step-6.md.
/**
 * HTTP handler: `GET /v2/gio/player?playerId=<BSD player id>&name=<display name>[&league=<league key>]`
 */
export async function handleV2GioPlayerRoute({ url, env, corsHeaders = {}, now = () => new Date().toISOString() }) {
  const asked = askOf(url);
  if (!asked.ok) return reply({ ok: false, error: asked.why }, 400, corsHeaders);
  if (!env?.ARCHIVE_DB || !env?.FIELD_DATA) return reply({ ok: false, error: 'archive or R2 data store unavailable' }, 503, corsHeaders);

  const player = { id: asked.ask.playerId, name: asked.ask.name, nameFrom: 'caller' };
  const analysis = { mark: ANALYSIS_MARK, reads: READS };
  try {
    const assembledAt = now();
    const got = await record(asked.ask, bringOf(env, assembledAt));
    if (got.status === 'no_rows') {
      return reply({ schema: SCHEMA, ok: false, status: 'no_rows', player, analysis, error: 'no stored row for this player' }, 404, corsHeaders);
    }
    if (got.status !== 'ok') return reply({ ok: false, error: 'player record refused', detail: String(got.why) }, 500, corsHeaders);
    return reply(
      { schema: SCHEMA, ok: true, status: 'ok', player, analysis, assembledAt, reads: got.reads, record: got.record },
      200, corsHeaders, { 'Cache-Control': 'public, max-age=300' },
    );
  } catch (err) {
    return reply({ ok: false, error: 'player read failed', detail: String(err?.message || err) }, 500, corsHeaders);
  }
}
