#!/usr/bin/env node
/**
 * mutate-v2-gio-soccer-live-verify.mjs — the self-test of scripts/v2-gio-soccer-live-verify.mjs has to be able to fail (Rule 90).
 *
 * Each mutation breaks one thing the verifier asserts, in a copy of the script, and runs that copy's `--self-test`. The mutation counts as
 * CAUGHT only if the self-test exits non-zero. Every anchor must occur exactly once in the source and the mutation must change it: a
 * mutation that did not apply would report the clean script's pass as a miss, and this script stops on it instead (Rule 90's corollary).
 *
 *   node scripts/mutate-v2-gio-soccer-live-verify.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'v2-gio-soccer-live-verify.mjs');
const source = fs.readFileSync(SRC, 'utf8');
const READ_CHECKS = [
  'status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'espn_id_matches_slate', 'bsd_origin_named', 'bsd_id_agrees_with_origin',
  'bsd_source_follows_need', 'bsd_not_asked_when_espn_answered', 'groups_complete', 'absent_is_null_not_zero', 'venue_has_a_named_source',
  'lineups_asked_for_a_stored_id', 'unavailable_fields_coherent', 'scoreboard_facts_coherent', 'live_facts_coherent',
];
const CONTROL_CHECKS = ['status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'bsd_not_applicable', 'unavailable_absent'];
const SWITCH_ONLY_CHECKS = ['switch_header_says_off', 'not_stored', 'summary_left_out', 'no_group_from_espn_summary', 'bsd_asked_and_answered', 'city_is_bsds', 'same_game_as_the_ordinary_read', 'no_scoreboard_fact_with_espn_off'];
const REFUSAL_CHECKS = ['status_as_designed', 'is_an_error_not_a_gio', 'not_stored', 'no_switch_header'];

// [name, anchor, replacement]
const mutations = [
  // 1. every read check forced true at the point checkRead returns, and every control check at the point checkControl returns
  ...READ_CHECKS.map((k) => [`checkRead: ${k} always true`, "  return c;\n}\n\n// A game of a league BSD does not cover", `  c.${k} = true;\n  return c;\n}\n\n// A game of a league BSD does not cover`]),
  ...CONTROL_CHECKS.map((k) => [`checkControl: ${k} always true`, "  return c;\n}\n\n// The switched read of a game", `  c.${k} = true;\n  return c;\n}\n\n// The switched read of a game`]),
  // 1b. the switched read's own checks, and the refusals' checks, each forced true where the function returns
  ...SWITCH_ONLY_CHECKS.map((k) => [`checkSwitch: ${k} always true`, "  return c;\n}\n\n// A refused switch request", `  c.${k} = true;\n  return c;\n}\n\n// A refused switch request`]),
  ...REFUSAL_CHECKS.map((k) => [`checkRefusal: ${k} always true`, "  return c;\n}\n\n// The admin bearer, from the environment", `  c.${k} = true;\n  return c;\n}\n\n// The admin bearer, from the environment`]),
  // 2. the three run checks
  // Fetch times (2026-12-25).
  ['fetch_times never fails', 'c.fetch_times = fetchTimesCoherent(g);', 'c.fetch_times = true;'],
  ['fetch_times does not look at the live groups', 'export const TIMED_GROUPS = [...BOARD_GROUPS, ...LIVE_GROUPS];', 'export const TIMED_GROUPS = [...BOARD_GROUPS];'],
  ['fetch_times: a group with no source may carry a time', 'if (x.source === null) return x.fetchedAt === null;', 'if (x.source === null) return true;'],
  ['fetch_times: any text is a time', 'if (!ISO_TIME.test(x.fetchedAt)) return false;', ''],
  ['fetch_times: a time after assembly is accepted', 'if (age < -FETCH_SKEW_MS) return false;', ''],
  ['fetch_times: any age is accepted', 'return age <= FETCH_HORIZON_MS;', 'return true;'],
  ['run: gio_was_read always true', 'gio_was_read: out.coverage.gioReads > 0,', 'gio_was_read: true,'],
  ['run: stored_id_read_exists always true', 'stored_id_read_exists: out.reads.some((r) => r.storedId && r.ok),', 'stored_id_read_exists: true,'],
  ['run: a stored-id read counts even when it failed its checks', 'out.reads.some((r) => r.storedId && r.ok)', 'out.reads.some((r) => r.storedId)'],
  ['run: every_control_read_ok always true', 'every_control_read_ok: out.controls.every((r) => r.ok),', 'every_control_read_ok: true,'],
  // 2b. the switch's run checks
  ['run: switch_secret_present always true', 'switch_secret_present: out.switch.secretPresent,', 'switch_secret_present: true,'],
  ['run: switched_read_exists always true', 'switched_read_exists: out.switch.read !== null && out.switch.read.ok,', 'switched_read_exists: true,'],
  ['run: a switched read counts even when it failed its checks', 'switched_read_exists: out.switch.read !== null && out.switch.read.ok,', 'switched_read_exists: out.switch.read !== null,'],
  ['run: a switch check is true without a switched read', '`switched_${k}`, out.switch.read !== null && out.switch.read.checks[k] === true]', '`switched_${k}`, out.switch.read === null || out.switch.read.checks[k] === true]'],
  ['run: the refusals need not all have been read', 'out.switch.refusals.length === REFUSALS.length && out.switch.refusals.every((x) => x.checks[k] === true)', 'out.switch.refusals.every((x) => x.checks[k] === true)'],
  // 2c. the scoreboard facts (step 2a): the run check, then one clause at a time of the two new checks
  ['run: scoreboard_read_exists always true', 'scoreboard_read_exists: out.reads.some((r) => r.boardServed && r.ok),', 'scoreboard_read_exists: true,'],
  ['run: a read with the facts counts even when it failed its checks', 'out.reads.some((r) => r.boardServed && r.ok)', 'out.reads.some((r) => r.boardServed)'],
  ['run: one short name is enough to count as read', ".every((s) => typeof s?.shortName === 'string') &&", ".some((s) => typeof s?.shortName === 'string') &&"],
  ['run: a read with no status words counts as having the facts', " && typeof r.body?.status?.detail === 'string';", ';'],
  // 2d. the live facts (step 2b): one clause at a time of live_facts_coherent, and the switched read's two new clauses
  ['live: a live fact beside an unread scoreboard passes', "    if (LIVE_BLOCKS.some((k) => g[k] !== null && !(k === 'scoring' && fromBsd)) || sides.some((s) => s.teamLeaders !== null)) return false;", ''],
  ['live: any status passes', "if (st !== null && !(isObj(st) && isTextOrNull(st.detail)", "if (false && !(isObj(st) && isTextOrNull(st.detail)"],
  ['live: an empty status word passes', 'isObj(st) && isTextOrNull(st.detail) && ', 'isObj(st) && '],
  ['live: a period may be a text', '(st.period === null || Number.isInteger(st.period)) && ', ''],
  ['live: a status with nothing in it passes', ' && Object.values(st).some((v) => v !== null))) return false;', ')) return false;'],
  ['live: any situation key passes', 'Object.keys(sit).every((k) => SITUATION_WORDS.includes(k)) && ', ''],
  ['live: a situation with nothing in it passes', 'Object.values(sit).some((v) => v !== null) && ', ''],
  ['live: goals may be anything', ' && Array.isArray(sc.goals) && Array.isArray(sc.redCards)', ''],
  ['live: a block need not agree with its group', "if (!beside(groups.status, st !== null) || !beside(groups.situation, sit !== null)) return false;", ''],
  ['live: the empty word is not held to empty lists', "if (none ? !(groups.scoring.state === 'empty' && SCORING_SOURCES.includes(groups.scoring.source)) : !beside(groups.scoring, sc !== null, SCORING_SOURCES)) return false;", ''],
  ['live: any scoreboard block passes', 'if (board !== null && !(isObj(board)', 'if (false && !(isObj(board)'],
  ['live: any leader list passes', 'return sides.every((s) => s.teamLeaders === null || (', 'return true || sides.every((s) => s.teamLeaders === null || ('],
  ['live: an empty leader list passes', 's.teamLeaders.length >= 1 && ', ''],
  ['live: more than three leaders pass', ' && s.teamLeaders.length <= 3', ''],
  ['live: a leader with no name passes', 'text(l.player) && ', ''],
  ['live: any leader window passes', " && ['season', 'game', null].includes(l.window)", ''],
  ['switch: a live block served with ESPN off passes', '&& LIVE_BLOCKS.every((k) => g[k] === null || byBsd(k)) && ', '&& '],
  ['switch: a live group ok with ESPN off passes', " && LIVE_GROUPS.every((k) => isObj(groups[k]) && (!['ok', 'empty'].includes(groups[k].state) || byBsd(k)))", ''],
  ['facts: a side without one of the four keys passes', 'if (!sides.every((s) => SIDE_FACTS.every((k) => k in s))) return false;', ''],
  ['facts: an empty short name passes', 'if (!sides.every((s) => isTextOrNull(s.shortName))) return false;', ''],
  ['facts: any rank passes', 'if (!sides.every((s) => s.rank === null || (Number.isInteger(s.rank) && s.rank >= 1 && s.rank <= 25))) return false;', ''],
  ['facts: a missing or empty round or note passes', "if (!['round', 'note'].every((k) => k in g.context && isTextOrNull(g.context[k]))) return false;", ''],
  ['facts: a round is not a value beside the scoreboard group', 'g.context.round !== null || g.context.note !== null', 'g.context.note !== null'],
  ['facts: a note is not a value beside the scoreboard group', 'g.context.round !== null || g.context.note !== null', 'g.context.round !== null'],
  ['facts: a group that is not ok may name a source', 'return x.source === null && !beside[k];', 'return !beside[k];'],
  ['facts: a group that is not ok may have a value beside it', 'return x.source === null && !beside[k];', 'return x.source === null;'],
  ['facts: an ok group may name any source', "return x.source === 'espn_scoreboard' && (k === 'scoreboard' || beside[k]);", "return k === 'scoreboard' || beside[k];"],
  ['facts: an ok group needs no value beside it', "return x.source === 'espn_scoreboard' && (k === 'scoreboard' || beside[k]);", "return x.source === 'espn_scoreboard';"],
  ['same game: the scoreboard facts are compared too', '!SIDE_FACTS.includes(k) && ', ''],
  ['same game: the summary figures are compared too', ' && !SUMMARY_SIDE_FACTS.includes(k)', ''],
  ['switch: a round served with ESPN off passes', '&& g.context.round === null && g.context.note === null', '&& g.context.note === null'],
  ['switch: a note served with ESPN off passes', '&& g.context.round === null && g.context.note === null', '&& g.context.round === null'],
  ['switch: a scoreboard group ok with ESPN off passes', "&& BOARD_GROUPS.every((k) => isObj(groups[k]) && groups[k].state !== 'ok')", ''],
  ['switch: side facts served with ESPN off pass', '&& [g.competitors?.away, g.competitors?.home].every((s) => isObj(s) && SIDE_FACTS.every((k) => s[k] === null) && (scoredByBsd || s.shootoutScore === null));', ';'],
  ['switch: team figures of the summary served with ESPN off pass', 'isObj(s) && SUMMARY_SIDE_FACTS.every((k) => s[k] === null)', 'isObj(s)'],
  // 3. clauses inside the checks
  ['clause: a switched read of another game passes (competitors)', ' && slateSides(g) === slateSides(ordinary);', ';'],
  ['clause: a switched read with another identity passes', 'JSON.stringify(g.identity) === JSON.stringify(ordinary.identity) && ', ''],
  ['clause: a city credited to ESPN passes as a group without ESPN', " && x.source !== 'espn_summary' && x.citySource !== 'espn_summary')", " && x.source !== 'espn_summary')"],
  ['clause: a city that is not BSD\'s passes', " && groups?.venue?.citySource === 'bsd';\n  c.same_game", ';\n  c.same_game'],
  ['clause: a missing city passes as BSD\'s', "typeof g.venue?.city === 'string' && g.venue.city.length > 0 && groups?.venue?.citySource === 'bsd'", "groups?.venue?.citySource === 'bsd'"],
  ['clause: BSD asked but unanswered passes', "c.bsd_asked_and_answered = sources?.bsd === 'ok';", "c.bsd_asked_and_answered = sources !== null && 'bsd' in sources;"],
  ['clause: a cacheable switched read passes', "c.switch_header_says_off = res.switchHeader === 'off';\n  c.not_stored = res.cacheControl === 'no-store';", "c.switch_header_says_off = res.switchHeader === 'off';\n  c.not_stored = typeof res.cacheControl === 'string';"],
  ['switch: the section is off unless asked for', 'withSwitch = true, switchSecret = \'\' }', 'withSwitch = false, switchSecret = \'\' }'],
  ['switch: a request is sent with no bearer in the environment', 'if (secretPresent && pick >= 0) {', 'if (pick >= 0) {'],
  ['switch: the bearer is written to the artifact', 'const sw = { secretPresent, asked: null, read: null, refusals: [] };', 'const sw = { secretPresent, secret: switchSecret, asked: null, read: null, refusals: [] };'],
  ['switch: the refusal with no bearer sends the bearer', "f.auth === null ? {} : { Authorization: f.auth === 'secret' ? `Bearer ${switchSecret}` : f.auth }", '{ Authorization: `Bearer ${switchSecret}` }'],
  ['switch: the wrong-bearer refusal sends the right one', "f.auth === 'secret' ? `Bearer ${switchSecret}` : f.auth", '`Bearer ${switchSecret}`'],
  ['switch: the third refusal sends off', "value: 'on', auth: 'secret'", "value: 'off', auth: 'secret'"],
  ['switch: the third refusal is expected to be a 200', "want: 400, value: 'on'", "want: 200, value: 'on'"],
  ['switch: no-bearer is expected to be a 200', "want: 401, value: 'off', auth: null", "want: 200, value: 'off', auth: null"],
  ['switch: the switched read is taken from a game whose ordinary read failed', 'out.reads.findIndex((r) => r.storedId && r.ok)', 'out.reads.findIndex((r) => r.storedId)'],
  ['switch: the bearer is not read from the environment', "typeof env?.FIELD_MCP_SECRET === 'string' ? env.FIELD_MCP_SECRET : ''", "''"],
  ['clause: a stored id may be any string', "typeof idn?.providerIds?.bsd === 'string' && /^\\d+$/.test(idn.providerIds.bsd)", "typeof idn?.providerIds?.bsd === 'string'"],
  ['clause: an origin other than stored may carry an id', ': idn?.providerIds?.bsd === null;', ': true;'],
  ['clause: the injuries-count-null clause removed', "(stateOf('injuries') === 'ok' ? isCounts(g.context?.injuriesCount) : g.context?.injuriesCount === null) &&", ''],
  ['clause: the market-null clause removed', "(stateOf('market') === 'ok' ? isObj(g.market) : g.market === null) &&", ''],
  ['clause: the linescores-null clause removed', "(stateOf('linescores') === 'ok' ? ls.some((x) => x !== null && x !== undefined) : ls.every((x) => x === null)) &&", ''],
  ['clause: the leaders-empty clause removed', "(stateOf('leaders') === 'ok' ? Array.isArray(g.leaders) && g.leaders.length > 0 : Array.isArray(g.leaders) && g.leaders.length === 0) &&", ''],
  ['clause: the indoor-null clause removed', '(summaryOk ? true : g.venue?.indoor === null);', 'true;'],
  ['clause: injuries counts need not be both teams', "isObj(v) && Number.isInteger(v.away) && v.away >= 0 && Number.isInteger(v.home) && v.home >= 0", "isObj(v) && Number.isInteger(v.away) && v.away >= 0"],
  ['clause: ESPN as a venue source needs no summary', " && (vsrc !== 'espn_summary' || summaryOk)", ''],
  ['clause: BSD as a venue source needs no BSD source', " && (vsrc !== 'bsd' || bsdAsked)", ''],
  ['clause: a named venue with the group unavailable', "? stateOf('venue') === 'ok' && ['espn_summary'", "? ['espn_summary'"],
  ['clause: a venue group ok with no name', ": (vn === null || vn === undefined) && stateOf('venue') === 'unavailable';", ": (vn === null || vn === undefined);"],
  ['clause: the control may carry a BSD id', "g.identity?.bsd === 'not_applicable' && g.identity?.providerIds?.bsd === null &&", "g.identity?.bsd === 'not_applicable' &&"],
  ['clause: the control may carry a BSD reason', " && isObj(g.provenance?.groups?.venue) && !('bsd' in g.provenance.groups.venue);", ';'],
  ['clause: the control may carry a BSD source', "isObj(g.provenance?.sources) && !('bsd' in g.provenance.sources) &&", ''],
  // 4. the loops and the run
  ['loop: a game that is not final is a candidate', "x.state === 'final'", 'true'],
  ['loop: a game with no ESPN event id is a candidate', "typeof x.espnEventId === 'string' && ", ''],
  ['loop: the scan does not stop at three games', 'if (candidates.length >= MAX_GIO) break scan;', ''],
  ['loop: a limit of eight slate reads leaves the third day unreached', 'if (candidates.length >= MAX_GIO) break scan;', 'if (candidates.length >= MAX_GIO || out.coverage.coveredSlateReads >= 8) break scan;'],
  ['loop: the control reads every control sport', '        break control;\n      }\n    }\n  }', '      }\n    }\n  }'],
  ['loop: the control slate reads are not capped', 'if (out.coverage.controlSlateReads >= MAX_CONTROL_SLATES) break control;', ''],
  ['loop: the days read include today', 'const DAYS_BACK = [1, 2, 3];', 'const DAYS_BACK = [0, 1, 2];'],
  ['run: ok ignores the checks', 'out.ok = Object.values(out.checks).every(Boolean);', 'out.ok = true;'],
  ['crash: a thrown script reports ok', 'error: `${e.name}: ${e.message}`, slates: [], reads: [], controls: [], checks: {}, ok: false', 'error: `${e.name}: ${e.message}`, slates: [], reads: [], controls: [], checks: {}, ok: true'],
  ['date: the ET day is the UTC day', "export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York',", "export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC',"],
  ['date: addDays adds one fewer day', 'new Date(Date.UTC(y, m - 1, d + n))', 'new Date(Date.UTC(y, m - 1, d + n - 1))'],
  ["clause: BSD may be asked for a game with no stored id", "? idn?.bsd === 'archive_stored' && venueReasonOk && venueAccounted && (", "? true && venueReasonOk && venueAccounted && ("],
  ["clause: any text is a venue reason", "(BSD_REASONS.includes(venue.bsd) && !venueFromBsd);", "(true && !venueFromBsd);"],
  ["clause: a venue reason may stand beside a venue value of BSD's", "(BSD_REASONS.includes(venue.bsd) && !venueFromBsd);", "BSD_REASONS.includes(venue.bsd);"],
  ["clause: an incomplete venue needs no account of BSD", "const venueAccounted = venueComplete || venueFromBsd || BSD_REASONS.includes(venue.bsd);", "const venueAccounted = true;"],
  ["clause: a venue with no name counts as complete", "const venueComplete = typeof g.venue?.name === 'string' && g.venue.name !== '' && typeof g.venue?.city === 'string'", "const venueComplete = typeof g.venue?.city === 'string'"],
  ["clause: a venue with no city counts as complete", "&& typeof g.venue?.city === 'string' && g.venue.city !== '';", "&& true;"],
  ["clause: a BSD venue name is not a BSD value", "const venueFromBsd = venue.source === 'bsd' || venue.citySource === 'bsd';", "const venueFromBsd = venue.citySource === 'bsd';"],
  ["clause: a BSD venue city is not a BSD value", "const venueFromBsd = venue.source === 'bsd' || venue.citySource === 'bsd';", "const venueFromBsd = venue.source === 'bsd';"],
  ["clause: BSD ok needs neither a list nor a venue value of its", "(sources.bsd === 'ok' && (inj.source === 'bsd' || venueFromBsd || scoringFromBsd)) ||", "(sources.bsd === 'ok') ||"],
  ["clause: BSD ok on a list alone is not enough", "(sources.bsd === 'ok' && (inj.source === 'bsd' || venueFromBsd || scoringFromBsd)) ||", "(sources.bsd === 'ok' && (venueFromBsd || scoringFromBsd)) ||"],
  ["clause: BSD unavailable needs no lineups reason", "(sources.bsd === 'unavailable' && LINEUP_REASONS.includes(inj.bsd) && !venueFromBsd && inj.source !== 'bsd' && !scoringFromBsd))", "(sources.bsd === 'unavailable' && !venueFromBsd && inj.source !== 'bsd' && !scoringFromBsd))"],
  ["clause: BSD unavailable may carry a venue value of its", "(sources.bsd === 'unavailable' && LINEUP_REASONS.includes(inj.bsd) && !venueFromBsd && inj.source !== 'bsd' && !scoringFromBsd))", "(sources.bsd === 'unavailable' && LINEUP_REASONS.includes(inj.bsd) && inj.source !== 'bsd' && !scoringFromBsd))"],
  ["clause: BSD unavailable may carry a list", "(sources.bsd === 'unavailable' && LINEUP_REASONS.includes(inj.bsd) && !venueFromBsd && inj.source !== 'bsd' && !scoringFromBsd))", "(sources.bsd === 'unavailable' && LINEUP_REASONS.includes(inj.bsd) && !venueFromBsd && !scoringFromBsd))"],
  ["clause: a BSD venue reason needs no BSD source", ": groups !== null && !('bsd' in venue) && !venueFromBsd && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;", ": groups !== null && !venueFromBsd && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;"],
  ["clause: a BSD venue value needs no BSD source", ": groups !== null && !('bsd' in venue) && !venueFromBsd && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;", ": groups !== null && !('bsd' in venue) && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;"],
  ["clause: a lineups reason needs no BSD source", ": groups !== null && !('bsd' in venue) && !venueFromBsd && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;", ": groups !== null && !('bsd' in venue) && !venueFromBsd && inj.source !== 'bsd' && !scoringFromBsd;"],
  ["clause: a list from BSD needs no BSD source", ": groups !== null && !('bsd' in venue) && !venueFromBsd && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;", ": groups !== null && !('bsd' in venue) && !venueFromBsd && !('bsd' in inj) && !scoringFromBsd;"],
  ["clause: BSD is not asked only when ESPN gave the city too", "venue.source === 'espn_summary' && venue.citySource === 'espn_summary' && (", "venue.source === 'espn_summary' && ("],
  ["clause: a BSD reason on a venue ESPN answered passes", "('bsd' in venue || (isObj(venue.conflict) && 'bsd' in venue.conflict))", "(isObj(venue.conflict) && 'bsd' in venue.conflict)"],
  ["clause: a BSD conflict on a venue ESPN answered passes", "('bsd' in venue || (isObj(venue.conflict) && 'bsd' in venue.conflict))", "('bsd' in venue)"],
  ["clause: lineups need not be asked for a stored id", "? bsdAsked && (inj.source === 'bsd' || LINEUP_REASONS.includes(inj.bsd))", "? (inj.source === 'bsd' || LINEUP_REASONS.includes(inj.bsd))"],
  ["clause: a stored id needs no trace of the lineups on the injuries group", "? bsdAsked && (inj.source === 'bsd' || LINEUP_REASONS.includes(inj.bsd))", "? bsdAsked"],
  ["clause: a lineups reason outside the four counts as a trace", "? bsdAsked && (inj.source === 'bsd' || LINEUP_REASONS.includes(inj.bsd))", "? bsdAsked && (inj.source === 'bsd' || typeof inj.bsd === 'string')"],
  ["clause: a game with no stored id may carry a lineups reason", ": !('bsd' in inj) && inj.source !== 'bsd');", ": inj.source !== 'bsd');"],
  ["clause: a game with no stored id may take its injuries from BSD", ": !('bsd' in inj) && inj.source !== 'bsd');", ": !('bsd' in inj));"],
  ["clause: lineups_asked does not need the groups", "c.lineups_asked_for_a_stored_id = groups !== null && (idn?.bsd", "c.lineups_asked_for_a_stored_id = (idn?.bsd"],
  ["coherent: the injuries group need not be an object", "if (!isObj(c) || !isObj(grp)) return false;", "if (!isObj(c)) return false;"],
  ["coherent: the context need not be an object", "if (!isObj(c) || !isObj(grp)) return false;", "if (!isObj(grp)) return false;"],
  ["coherent: the counts and the list may be served apart", "if ((sus === null) !== (list === null)) return false;", ""],
  ["coherent: the lineup state may be any text", "if ('lineupStatus' in grp && !(typeof grp.lineupStatus === 'string' && LINEUP_STATUS.test(grp.lineupStatus))) return false;", ""],
  ["coherent: the lineup state may stand with no beta", "if ('lineupStatus' in grp !== 'beta' in grp) return false;", ""],
  ["coherent: beta may be any value", "if ('beta' in grp && grp.beta !== null && typeof grp.beta !== 'boolean') return false;", ""],
  ["coherent: the lineups reason may be any text", "if ('bsd' in grp && !LINEUP_REASONS.includes(grp.bsd)) return false;", ""],
  ["coherent: uncounted and dropped may be zero", "for (const k of ['uncounted', 'dropped']) if (k in grp && !(Number.isInteger(grp[k]) && grp[k] > 0)) return false;", ""],
  ["coherent: no list may name BSD as its source", "if (list === null) return grp.source !== 'bsd' && !('uncounted' in grp);", "if (list === null) return !('uncounted' in grp);"],
  ["coherent: no list may carry an uncounted", "if (list === null) return grp.source !== 'bsd' && !('uncounted' in grp);", "if (list === null) return grp.source !== 'bsd';"],
  ["coherent: the list may be anything", "if (!isObj(list) || !Array.isArray(list.away) || !Array.isArray(list.home) || !isCounts(sus) || !isCounts(c.injuriesCount)) return false;", "if (!isCounts(sus) || !isCounts(c.injuriesCount)) return false;"],
  ["coherent: a side may not be a list", "!Array.isArray(list.away) || !Array.isArray(list.home) ||", ""],
  ["coherent: the suspension counts may be anything", "|| !isCounts(sus) || !isCounts(c.injuriesCount)) return false;", "|| !isCounts(c.injuriesCount)) return false;"],
  ["coherent: the injury counts may be anything", "|| !isCounts(sus) || !isCounts(c.injuriesCount)) return false;", "|| !isCounts(sus)) return false;"],
  ["coherent: a listed player may have no name", "if (!isObj(e) || typeof e.name !== 'string' || e.name.trim() === '') return false;", "if (!isObj(e)) return false;"],
  ["coherent: a listed player may have a blank name", "typeof e.name !== 'string' || e.name.trim() === '') return false;", "typeof e.name !== 'string') return false;"],
  ["coherent: a status may be any value", "if (e.status !== null && typeof e.status !== 'string') return false;", ""],
  ["coherent: a reason may be blank", "if (e.reason !== null && !(typeof e.reason === 'string' && e.reason.trim() !== '')) return false;", "if (e.reason !== null && typeof e.reason !== 'string') return false;"],
  ["coherent: a reason may be any value", "if (e.reason !== null && !(typeof e.reason === 'string' && e.reason.trim() !== '')) return false;", ""],
  ["coherent: the injury count need not be the list's", "if (list[side].filter((e) => e.status === 'injured').length !== c.injuriesCount[side]) return false;", ""],
  ["coherent: the suspension count need not be the list's", "if (list[side].filter((e) => e.status === 'suspended').length !== sus[side]) return false;", ""],
  ["coherent: the injury recount counts suspended players", "list[side].filter((e) => e.status === 'injured').length", "list[side].filter((e) => e.status === 'suspended').length"],
  ["coherent: an empty list passes", "if (total === 0) return false;", ""],
  ["coherent: uncounted need not agree", "return uncounted === (grp.uncounted ?? 0) && grp.source === 'bsd'", "return grp.source === 'bsd'"],
  ["coherent: uncounted ignores the suspension counts", "const uncounted = total - c.injuriesCount.away - c.injuriesCount.home - sus.away - sus.home;", "const uncounted = total - c.injuriesCount.away - c.injuriesCount.home;"],
  ["coherent: a list need not be the group's source", "&& grp.source === 'bsd' && grp.state === 'ok' && typeof grp.lineupStatus", "&& grp.state === 'ok' && typeof grp.lineupStatus"],
  ["coherent: a list may sit under a group that is not ok", "&& grp.source === 'bsd' && grp.state === 'ok' && typeof grp.lineupStatus", "&& grp.source === 'bsd' && typeof grp.lineupStatus"],
  ["coherent: a list needs no lineup state", "&& grp.state === 'ok' && typeof grp.lineupStatus === 'string' && !('bsd' in grp);", "&& grp.state === 'ok' && !('bsd' in grp);"],
  ["coherent: a list may carry the reason BSD gave nothing", "typeof grp.lineupStatus === 'string' && !('bsd' in grp);", "typeof grp.lineupStatus === 'string';"],
  ["control: suspension counts may be set", "g.context.suspensionsCount === null && g.context.unavailablePlayers === null", "g.context.unavailablePlayers === null"],
  ["control: a named list may be set", "g.context.suspensionsCount === null && g.context.unavailablePlayers === null", "g.context.suspensionsCount === null"],
  ["control: the injuries group may name BSD's reason", "isObj(ig) && !('bsd' in ig) && ig.source !== 'bsd';", "isObj(ig) && ig.source !== 'bsd';"],
  ["control: the injuries may come from BSD", "isObj(ig) && !('bsd' in ig) && ig.source !== 'bsd';", "isObj(ig) && !('bsd' in ig);"],
  ["control: the injuries group need not be there", "isObj(ig) && !('bsd' in ig)", "!('bsd' in (ig ?? {}))"],
  ["run: named_list_read_exists always true", "named_list_read_exists: out.reads.some((r) => r.listServed && r.ok),", "named_list_read_exists: true,"],
  ["run: a list that failed its checks counts", "named_list_read_exists: out.reads.some((r) => r.listServed && r.ok),", "named_list_read_exists: out.reads.some((r) => r.listServed),"],
  ["run: any read counts as a list read", "named_list_read_exists: out.reads.some((r) => r.listServed && r.ok),", "named_list_read_exists: out.reads.some((r) => r.ok),"],
  ["loop: a list is any object under the key", "const listServed = isObj(r.body?.context?.unavailablePlayers);", "const listServed = r.body?.context?.unavailablePlayers !== undefined;"],
  ["loop: a list is served when the group says BSD", "const listServed = isObj(r.body?.context?.unavailablePlayers);", "const listServed = r.body?.provenance?.groups?.injuries?.source === 'bsd';"],
  ["loop: the list search is not bounded", "if (out.coverage.listSearchReads >= MAX_LIST_SEARCH) break;", ""],
  ["loop: the list search does not stop at a list", "      if (rec.listServed) break;\n", ""],
  ["loop: the list search runs when a list was seen", "if (out.reads.some((r) => r.storedId) && !out.reads.some((r) => r.listServed)) {", "if (out.reads.some((r) => r.storedId)) {"],
  ["loop: the list search runs with no stored read", "if (out.reads.some((r) => r.storedId) && !out.reads.some((r) => r.listServed)) {", "if (!out.reads.some((r) => r.listServed)) {"],
  ["loop: a search read is not kept with its candidate", "      candidates.push(cand);\n      out.coverage.listSearchReads++;", "      out.coverage.listSearchReads++;"],
  ["loop: the search count is not kept", "      out.coverage.listSearchReads++;\n      const rec", "      const rec"],
  ["loop: the spares are the first games, not the others", "for (const g of games.slice(1)) spares.push", "for (const g of games.slice(0)) spares.push"],
  ["loop: a list read counts without a stored id", "if (stored && listServed) out.coverage.listReads++;", "if (listServed) out.coverage.listReads++;"],
  // goals, cards and a shootout from BSD (2026-12-25)
  ['live: goals from BSD need no BSD answer', "if (fromBsd && g.provenance.sources?.bsd !== 'ok') return false;", ''],
  ['live: BSD goals read as a fact of the scoreboard', " && !(k === 'scoring' && fromBsd)", ''],
  ['live: BSD is not a source of goals', "const SCORING_SOURCES = ['espn_scoreboard', 'bsd'];", "const SCORING_SOURCES = ['espn_scoreboard'];"],
  ['live: no list of yellow cards is needed', ' && Array.isArray(sc.yellowCards)', ''],
  ['live: a yellow card is not an entry', ' + sc.yellowCards.length', ''],
  ['live: a shootout total may be a text', 'if (!sides.every((s) => s.shootoutScore === null || Number.isInteger(s.shootoutScore))) return false;', ''],
  ['live: a shootout total beside an unread scoreboard passes', 'if (!fromBsd && sides.some((s) => s.shootoutScore !== null)) return false;', ''],
  ['clause: BSD ok on goals alone is not enough', '|| venueFromBsd || scoringFromBsd))', '|| venueFromBsd))'],
  ['clause: BSD unavailable may serve goals', "inj.source !== 'bsd' && !scoringFromBsd))", "inj.source !== 'bsd'))"],
  ['clause: goals from BSD need no BSD source', "inj.source !== 'bsd' && !scoringFromBsd;", "inj.source !== 'bsd';"],
  ['switch: BSD goals refused with ESPN off', "const byBsd = (k) => k === 'scoring' && scoredByBsd;", 'const byBsd = () => false;'],
  ['switch: any block passes beside BSD goals', "const byBsd = (k) => k === 'scoring' && scoredByBsd;", 'const byBsd = () => scoredByBsd;'],
  ['switch: a shootout total passes with ESPN off', ' && (scoredByBsd || s.shootoutScore === null)', ''],
  ['clause: a shootout total is part of the same game', " && k !== 'shootoutScore'", ''],
];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-gio-soccer-'));
let caught = 0;
const missed = [];
try {
  for (const [name, anchor, replacement] of mutations) {
    const hits = source.split(anchor).length - 1;
    if (hits !== 1) {
      console.error(`ANCHOR NOT UNIQUE (${hits} matches): ${name}`);
      process.exit(2);
    }
    const mutated = source.replace(anchor, () => replacement);
    if (mutated === source) {
      console.error(`MUTATION DID NOT APPLY: ${name}`);
      process.exit(2);
    }
    const file = path.join(dir, 'm.mjs');
    fs.writeFileSync(file, mutated);
    const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 120000 });
    const isCaught = r.status !== 0;
    if (isCaught) caught++;
    else missed.push(name);
    console.log(`${isCaught ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`${caught} of ${mutations.length} mutations caught`);
if (missed.length) {
  console.error(`NOT CAUGHT: ${missed.join('; ')}`);
  process.exit(1);
}
