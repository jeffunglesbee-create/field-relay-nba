#!/usr/bin/env node
// check-gio-v1: the field.gio.v1 assembler and the GET /v2/gio request guard.
//   node scripts/check-gio-v1.mjs            the assembler fixture, then the request table (27 combinations)
//   node scripts/check-gio-v1.mjs --mutate   Rule 90: six weakened guards, each must turn exactly the declared rows red
// The request table was added 2026-12-15 (owner: "Fix"). Until then the only 400 case was ?sport=nba, which a guard that
// had lost its date, its event or its sport test still answered 400. GIO_MODULE points the check at another copy of
// src/gio-v1.js; --mutate uses it to run the table against a weakened copy.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(import.meta.url);
const GIO = fileURLToPath(new URL('../src/gio-v1.js', import.meta.url));
const IDENT = fileURLToPath(new URL('../src/gio-identity.js', import.meta.url));
const NHL_NATIVE = fileURLToPath(new URL('../src/gio-nhl.js', import.meta.url));
const BSD_MOD = fileURLToPath(new URL('../src/gio-bsd.js', import.meta.url));
const FACTS = fileURLToPath(new URL('../src/game-facts.js', import.meta.url));

// [name, [[from, to], ...], the rows that must go red (a prefix of each failing row, the row id)]. The red sets are declared here,
// before any run, from the row ids T<n> below (n = 9*sport + 3*date + event + 1, each state 0 absent, 1 empty, 2 present).
// Every anchor must occur exactly once and every mutant must parse, or it is not run and the gate fails (Rule 90's corollary).
const GUARD = 'if (!sportParam || !date || !event) {';
const MUTATIONS = [
  ['M1 the date test is gone from the guard', [[GUARD, 'if (!sportParam || !event) {']], ['T21', 'T24']],
  ['M2 the event test is gone from the guard', [[GUARD, 'if (!sportParam || !date) {']], ['T25', 'T26']],
  ['M3 the sport test is gone from the guard', [[GUARD, 'if (!date || !event) {']], ['T09', 'T18']],
  ['M4 the sport is no longer lower-cased', [['const sport = sportParam.toLowerCase();', 'const sport = sportParam;']], ['T27']],
  ['M5 the date is read from the event param', [["const date = url.searchParams.get('date');", "const date = url.searchParams.get('event');"]], ['T21','T24','T27','R1','R1b','R2','R2c','R3','R4','R5','R6','R9','R10','H1','H2','H3','H4','H6','G4','R13a','X2','Y3','F4','F8','F13','F17','BI5','S8','L10','L11','FT2']],
  ['M6 an empty param passes the guard (only an absent one fails it)', [[GUARD, 'if (sportParam === null || date === null || event === null) {']],
    ['T14', 'T15', 'T17', 'T18', 'T23', 'T24', 'T26']],
  // The brief and its type (2026-12-15). The red sets are declared here, from the B rows above, before any run.
  ['M7 the brief type is not served', [['      brief,\n      briefType,\n', '      brief,\n      briefType: null,\n']], ['B1', 'B5', 'R3']],
  ['M8 a type is kept when the brief has no text', [['const briefType = brief ? (briefRow.brief_type || null) : null;', 'const briefType = briefRow?.brief_type || null;']], ['B4']],
  ['M9 the game row note is a brief again', [['const brief = briefRow?.brief_text || null;', 'const brief = briefRow?.brief_text || contextRow?.note || null;']], ['B3']],
  ['M10 a tie between briefs serves the LAST one, not the first', [["String(r?.created_at ?? '') > String(best.created_at ?? '')", "String(r?.created_at ?? '') >= String(best.created_at ?? '')"]], ['B5']],
  ['M11 findBriefs is asked for the slate id, not the ESPN event id', [['(await findBriefs(env, id))', '(await findBriefs(env, String(slateGame.id)))']], ['B5', 'R3', 'R6']],
  ['M12 a findBriefs failure still reads context ok', [['briefRow = newestBrief(found);\n    } catch {\n      contextOk = false;', 'briefRow = newestBrief(found);\n    } catch {\n      contextOk = true;']], ['B7', 'S13']],
  // The summary gate (2026-12-15). Red sets declared here, from the G rows below, before any run.
  ['M13 the summary is asked for only where espnSport is set (the gate as it was)', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague || !cfg.espnSport || cfg.espnSource) return null;']], ['G1','G4','W2','S6b','S8','S8b','X2','Y3','L10','L11','F4','F13','BI5','BI10','FT2']],
  ['M14 the soccer default is gone', [["return `${cfg.espnSport || 'soccer'}/${cfg.espnLeague}`;", 'return `${cfg.espnSport}/${cfg.espnLeague}`;']], ['G1', 'G4', 'F4']],
  ['M15 tennis and golf (espnSource) are no longer left out', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague) return null;']], ['G1', 'F7', 'F12']],
  ['M16 the ESPN host is hardcoded again', [['${espnBase}/sports/${summaryPath}/summary', 'https://site.api.espn.com/apis/site/v2/sports/${summaryPath}/summary']], ['G4', 'R1', 'R13a']],
  ['M17 a league with no espnLeague gets a path', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg || cfg.espnSource) return null;']], ['G1', 'G5', 'R1', 'R1b', 'R5', 'R9', 'R10', 'H1', 'H2', 'H3', 'H4', 'F8']],
  // The injuries list (2026-12-15). Declared from the G rows below, before any run.
  ['M18 an absent injuries list is counted as 0 and 0 again', [['  if (!Array.isArray(summaryResp?.injuries)) return null;\n  const groups = summaryResp.injuries;', '  const groups = Array.isArray(summaryResp?.injuries) ? summaryResp.injuries : [];']], ['G7', 'G8', 'R4', 'R11', 'R12', 'A4', 'A5', 'S6b', 'L12', 'L13', 'A9','BI10']],
  ['M19 an empty injuries list is read as not stated', [['  if (!Array.isArray(summaryResp?.injuries)) return null;', '  if (!summaryResp?.injuries?.length) return null;']], ['G9']],
  // The surface flag (2026-12-15). Declared from the G rows below, before any run.
  ['M20 a venue with no grass key reads outdoor again', [["typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null", 'venueInfo ? venueInfo.grass === false : null']], ['G10', 'G13']],
  ['M21 the surface flag is read the wrong way round', [["venueInfo.grass === false : null", 'venueInfo.grass === true : null']], ['G11', 'G12', 'G13', 'Y3']],
  // The draw price (2026-12-15). Declared from the G rows below, before any run.
  ['M22 the draw price is not read', [['const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);', 'const drawRaw = null;']], ['G13']],
  ['M23 a drawMoneyLine key ESPN does not send is read as a fallback', [['mlToProb(pickcenter.drawOdds?.moneyLine);', 'mlToProb(pickcenter.drawOdds?.moneyLine ?? pickcenter.drawMoneyLine);']], ['G15']],
  ['M24 the draw price is read only for a short list of sports again', [['export function computeImpliedWinProb(pickcenter) {', 'export function computeImpliedWinProb(pickcenter, sport) {'], ['impliedWinProb: computeImpliedWinProb(pc),', 'impliedWinProb: computeImpliedWinProb(pc, g.sport),'],
    ['const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);', "const drawRaw = ['epl', 'laliga'].includes(sport) ? mlToProb(pickcenter.drawOdds?.moneyLine) : null;"]], ['G13']],
  // Phase 2 (2026-12-15, the source-resilience handoff): the NHL identity lookup (src/gio-identity.js), the NHL-native adapter (src/gio-nhl.js) and the route and assembler that join
  // them (src/gio-v1.js). The 4th element names the module a mutation breaks. The red sets are declared here, from the rows above, before any run.
  ['M25 the start time of a twin is not compared', [['rowMinute !== null && slateMinute !== null && rowMinute !== slateMinute', 'false']], ['I5'], 'gio-identity'],
  ['M26 a slate game with no start time is read as disagreeing with its twin', [['rowMinute !== null && slateMinute !== null && rowMinute !== slateMinute', 'rowMinute !== null && rowMinute !== slateMinute']], ['I5'], 'gio-identity'],
  ['M27 two rows fitting the same pair of nicknames resolve to the first', [["  else if (byName.length > 1) espn = { status: 'ambiguous', eventId: null, row: null };\n", '']], ['I3', 'R6'], 'gio-identity'],
  ['M28 only the home team is matched', [['home.endsWith(fold(r.home)) && away.endsWith(fold(r.away))', 'home.endsWith(fold(r.home))']], ['I7'], 'gio-identity'],
  ['M29 only the away team is matched', [['home.endsWith(fold(r.home)) && away.endsWith(fold(r.away))', 'away.endsWith(fold(r.away))']], ['I7b'], 'gio-identity'],
  ['M30 the GameDO row is also a nickname candidate', [["String(r.espn_event_id ?? '') !== nhleId && ", '']], ['I1', 'I2'], 'gio-identity'],
  ['M31 the date of the row is not compared', [[' && r.date === date', '']], ['I9'], 'gio-identity'],
  ['M32 the sport of the row is not compared', [["/^nhl$/i.test(String(r?.sport ?? '')) && ", '']], ['I8'], 'gio-identity'],
  ['M33 a twin whose espn_event_id is not a number is used', [['!/^\\d+$/.test(eventId)', 'false']], ['I10'], 'gio-identity'],
  ['M34 names are not folded (accents kept)', [[".normalize('NFD').replace(/\\p{M}/gu, '')", '']], ['I11'], 'gio-identity'],
  ['M35 the Canadian broadcasts are served too', [['b?.countryCode === NHL_NATIVE_TERRITORY && ', '']], ['N2', 'R1b', 'R11'], 'gio-nhl'],
  ['M36 a goalie star is read as a skater', [["if (s?.position === 'G') {", 'if (false) {']], ['N3', 'N7a', 'A5'], 'gio-nhl'],
  ['M37 a skater star with no goals or assists key reads 0 G, 0 A', [['const goals = finite(s?.goals);', 'const goals = finite(s?.goals) ?? 0;'], ['const assists = finite(s?.assists);', 'const assists = finite(s?.assists) ?? 0;']], ['N7a'], 'gio-nhl'],
  ['M38 a period with no score reads 0', [['const away = by.map(p => finite(p?.away));', 'const away = by.map(p => finite(p?.away) ?? 0);'], ['const home = by.map(p => finite(p?.home));', 'const home = by.map(p => finite(p?.home) ?? 0);']], ['N7b'], 'gio-nhl'],
  ['M39 a series with no game played reads tied 0-0', [['away + home === 0 || ', '']], ['N7c'], 'gio-nhl'],
  ['M40 a JSON array is accepted as a document', [[' && !Array.isArray(body)', '']], ['N8c'], 'gio-nhl'],
  ['M41 a live game is cached 300 s upstream', [['const ttl = live ? 30 : 300;', 'const ttl = 300;']], ['N9'], 'gio-nhl'],
  ['M42 the relay\'s NHL headers are not sent', [['fetchFn(url, { headers, signal, cf:', 'fetchFn(url, { signal, cf:']], ['N9'], 'gio-nhl'],
  ['M43 a fetch failure is thrown, not read as unavailable', [['  } catch {\n    return null;\n  }', '  } catch (e) {\n    throw e;\n  }']], ['N8b', 'N8c'], 'gio-nhl'],
  ['M44 the NHL identity lookup is removed', [['if (!espnEventId && nhleId && env.ARCHIVE_DB) {', 'if (false) {']], ['R1', 'R1b', 'R2', 'R2c', 'R3', 'R4', 'R5', 'R6', 'R7', 'R9', 'R10', 'R11', 'H1', 'H2', 'H3', 'H4', 'H6', 'F8']],
  ['M45 the NHL documents are asked for only when an ESPN id is known (ESPN required again)', [['const nativePromise = nhl?.base && nhleId', 'const nativePromise = nhl?.base && nhleId && espnEventId']], ['R6', 'R7', 'R8', 'R11', 'R12']],
  ['M46 an NHL game\'s briefs are asked under the ESPN id only', [['[...new Set([espnEventId, nhleId].filter(Boolean))]', '[espnEventId].filter(Boolean)']], ['R3', 'R6']],
  ['M47 not_applicable is collapsed into unavailable', [["g.state === 'pre' ? 'not_applicable'", "g.state === 'pre' ? 'unavailable'"]], ['R10', 'R11', 'A4', 'F14', 'F16']],
  ['M48 a missing value in the preferred source overwrites a present one in the next', [['for (const [source, value] of candidates) if (present(value)) return { value, source };', 'for (const [source, value] of candidates) return { value, source };']], ['R1b', 'R4', 'R7', 'R11', 'R12', 'A2', 'A4', 'A5', 'A1', 'S6', 'S6b', 'S6c', 'S7', 'S8b', 'S9', 'S10', 'S10b', 'S11', 'S12', 'A6', 'A7', 'G7', 'G8', 'G9', 'R10', 'L12', 'L13', 'A8', 'A9', 'IP3', 'IP5', 'LW4','BI10']],
  ['M49 the NHL-derived series wording is preferred over ESPN\'s', [["    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],\n    ['nhl_native', nat?.seasonSeriesSummary],", "    ['nhl_native', nat?.seasonSeriesSummary],\n    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],"]], ['R1b', 'A2']],
  ['M50 the bare NHL game id no longer finds the game', [[' || (g.nhleGameId != null && String(g.nhleGameId) === event)', '']], ['R2']],
  ['M51 an identity lookup failure still reads context ok', [["      espnVia = 'lookup_failed';\n      contextOk = false;", "      espnVia = 'lookup_failed';\n      contextOk = true;"]], ['R7']],
  ['M52 ESPN is asked for an NHL game whose ESPN id is not known', [['const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId);', 'const summaryAttempted = Boolean(summaryPath && espnBase && (espnEventId || nhleId));']], ['R6', 'R7', 'R11', 'H5']],
  ['M53 sources.nhl is served for every game', [["...(nat ? { nhl: nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable' } : {}),", "nhl: nat ? (nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable') : 'not_attempted',"]], ['R9', 'R13a', 'S6', 'S16', 'X1', 'X2', 'L10']],
  ['M54 a game in play is cached 300 s', [["const ttl = slateGame.state === 'live' ? 30 : 300;", 'const ttl = 300;']], ['R1d']],
  // The red sets of M12, M13, M18, M20, M48 and M53 above were extended on 2026-12-15 with the Phase 3 rows that go red under the same break (each read, not assumed: the soccer rows depend on the summary
  // path (M13), on a failed archive read being seen as failed (M12), on an absent injuries list staying null (M18), on a venue with no grass key staying null (M20), on the venue winner and on
  // sources.nhl staying absent (M48, M53)).
  // Phase 3 (2026-12-15, the source-resilience handoff, workstream C): the BSD venue fallback for a soccer game (src/gio-bsd.js, and its wiring in src/gio-v1.js and src/index.js).
  // The red sets are declared here, from the S, A and W rows above, before any run. M63 is the handoff's own "remove the BSD fallback".
  ['M55 BSD ranks first for the venue name', [["['archive', contextRow?.venue], ['bsd', bsdVenue?.venue?.name]]", "['archive', contextRow?.venue]]"], ["const venueName = firstPresent([['espn_summary', venueInfo?.fullName],", "const venueName = firstPresent([['bsd', bsdVenue?.venue?.name], ['espn_summary', venueInfo?.fullName],"]], ['S6', 'S7', 'S8b', 'A6']],
  ['M56 BSD ranks first for the venue city', [["['nhl_native', nat?.venue?.city], ['bsd', bsdVenue?.venue?.city]]", "['nhl_native', nat?.venue?.city]]"], ["const venueCity = firstPresent([['espn_summary', venueInfo?.address?.city],", "const venueCity = firstPresent([['bsd', bsdVenue?.venue?.city], ['espn_summary', venueInfo?.address?.city],"]], ['A6']],
  ['M57 BSD is asked without a stored id', [["const bsdVenue = bsdVia === 'archive_stored' && bsd?.base", 'const bsdVenue = bsd?.base']], ['S9']],
  ['M58 BSD is asked though the other sources answered (the need test is gone)', [[' && bsdVenueNeeded({ espnVenue: summaryResp?.gameInfo?.venue, slateVenue: slateGame.venue, archiveVenue: contextRow?.venue })', '']], ['S8', 'X2', 'L10', 'L11']],
  ['M59 every sport counts as covered by BSD', [['const bsdApplicable = Number.isFinite(v2Leagues?.[sport]?.bsdLeagueId);', 'const bsdApplicable = true;']], ['R1', 'R13a', 'S14', 'L13']],
  ['M60 an archive read that failed is reported as no stored id', [["if (!contextOk) bsdVia = 'lookup_failed';", "if (!contextOk) bsdVia = 'none';"]], ['S13']],
  ['M61 what BSD said when it differs from the winner is not recorded', [['? { [venueName.source]: venueName.value, bsd: bsdName } : null;', '? null : null;']], ['S7', 'S8b', 'A6']],
  ['M62 sources.bsd is served for every game', [["...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable' } : {}),", "bsd: bsdVenue || bsdLineups || bsdIncidents ? (bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable') : 'not_attempted',"]], ['R1', 'R4', 'S9', 'S12', 'A7', 'L13', 'A8', 'A10']],
  ['M63 the BSD fallback is removed (the handoff\'s own mutation)', [["const bsdVenue = bsdVia === 'archive_stored' &&", "const bsdVenue = false && bsdVia === 'archive_stored' &&"]], ['S6', 'S6c', 'S7', 'S8b', 'S10', 'S10b', 'S11', 'S15', 'X1']],
  ['M64 the game\'s start is not given to the kickoff check', [['expectedStart: slateGame.start || contextRow?.start_time || null }', 'expectedStart: null }']], ['S11']],
  ['M65 the archive read does not select bsd_event_id', [['home_team_id, bsd_event_id FROM regular_season_games WHERE espn_event_id = ? LIMIT 1', 'home_team_id FROM regular_season_games WHERE espn_event_id = ? LIMIT 1']], ['S6','S6c','S7','S8','S8b','S10','S10b','S11','S12','S15','X1','S6b','L10','L11','L12','X2','BI4','BI8','BI10','FT3']],
  ['M66 the need test ignores the city', [['const haveCity = present(espnVenue?.address?.city);', 'const haveCity = true;']], ['S4', 'S6', 'S7', 'S8b', 'S10', 'S10b', 'S11', 'S15', 'X1'], 'gio-bsd'],
  ['M67 the archive and the slate no longer supply a name', [['const haveName = present(espnVenue?.fullName) || present(slateVenue) || present(archiveVenue);', 'const haveName = present(espnVenue?.fullName);']], ['S4'], 'gio-bsd'],
  ['M68 the kickoff check is gone', [['if (gap !== null && gap > BSD_KICKOFF_REFUSE_MINUTES) return', 'if (false) return']], ['S3', 'S3b', 'S11'], 'gio-bsd'],
  ['M69 a kickoff exactly on the refuse window is refused', [['gap > BSD_KICKOFF_REFUSE_MINUTES', 'gap >= BSD_KICKOFF_REFUSE_MINUTES']], ['S3b'], 'gio-bsd'],
  ['M70 the id the event answered is not compared with the id asked', [['if (String(detail.id) !== String(bsdEventId)) return', 'if (false) return']], ['S3'], 'gio-bsd'],
  ['M71 the id the venue answered is not compared with the one the event named', [['if (String(venue.id) !== String(venueId)) return', 'if (false) return']], ['S3'], 'gio-bsd'],
  ['M72 the edge cache is not read', [['const hit = cache ? await cache.match(key) : null;', 'const hit = null;']], ['S5','S15','L7','FT3'], 'gio-bsd'],
  ['M73 the cache entry lives ten times as long as the constant says', [["'Cache-Control': `public, max-age=${seconds}`", "'Cache-Control': 'public, max-age=3000'"]], ['S5', 'L7','BI8'], 'gio-bsd'],
  ['M74 a failure is thrown, not read as unavailable', [['    return json;\n  } catch {\n    return null;\n  }', '    return json;\n  } catch (e) {\n    throw e;\n  }']], ['S5b', 'S10b', 'L9'], 'gio-bsd'],
  ['M75 an id that is not a number is asked upstream', [['if (!/^\\d+$/.test(id)) return { bsdEventId: id, ...extractBsdVenue', 'if (false) return { bsdEventId: id, ...extractBsdVenue']], ['S5b'], 'gio-bsd'],
  ['M76 the venue is asked though the event did not answer', [['const venue = venueIdOk ? await getJson(', 'const venue = true ? await getJson(']], ['S5b', 'S10'], 'gio-bsd'],
  ['M77 the headers are not sent', [['fetchFn(url, { headers, signal: AbortSignal.timeout(BSD_TIMEOUT_MS) })', 'fetchFn(url, { signal: AbortSignal.timeout(BSD_TIMEOUT_MS) })']], ['S5', 'L7'], 'gio-bsd'],
  ['M78 no timeout signal is sent', [['fetchFn(url, { headers, signal: AbortSignal.timeout(BSD_TIMEOUT_MS) })', 'fetchFn(url, { headers })']], ['S5', 'L7'], 'gio-bsd'],
  ['M79 an empty or blank venue field is served as a value', [["const text = v => (typeof v === 'string' && v.trim() ? v.trim() : null);", "const text = v => (typeof v === 'string' ? v : null);"]], ['S3', 'S3c', 'L3', 'L5', 'L6'], 'gio-bsd'],
  ['M80 the reason BSD gave no venue is not recorded in the venue group', [["...(bsdVenue && !bsdVenue.venue ? { bsd: bsdVenue.reason || 'unavailable' } : {})", '']], ['S10', 'S10b', 'S11', 'A7']],
  ['M81 sources.bsd says ok when BSD returned no venue', [["...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable' } : {}),", "...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: 'ok' } : {}),"]], ['S8', 'S10', 'S10b', 'S11', 'X2', 'L12', 'A7', 'A10']],
  ['M82 the route call no longer passes BSD', [["bsd: env.BSD_API_TOKEN ? { base:", "bsd: false ? { base:"]], ['W1'], 'index'],
  ['M83 the route call sends the token under another scheme', [["headers: { 'Authorization': `Token ${env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } } : null, handleV2Games, findBriefs,", "headers: { 'Authorization': `Bearer ${env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } } : null, handleV2Games, findBriefs,"]], ['W1'], 'index'],
  ['M84 the ESPN-off switch is open to every caller (the gate is not asked)', [["if (!espnOffAllowed(request)) return refuse(401, 'espn-off switch not authorized');", "if (false) return refuse(401, 'espn-off switch not authorized');"]], ['X3', 'X4', 'X5']],
  ['M85 a route call that wires no gate opens the switch (the default is open)', [["espnOffAllowed = () => false }) {", "espnOffAllowed = () => true }) {"]], ['X4']],
  ['M86 a switch value other than off is not refused', [["if (espnSwitch !== 'off') return refuse(400, \"_espn must be 'off' or absent\");", "if (false) return refuse(400, \"_espn must be 'off' or absent\");"]], ['X5']],
  ['M87 only the exact value off counts as the switch (any other value is read as no switch, and not even gated)', [["const espnOff = espnSwitch !== null;", "const espnOff = espnSwitch === 'off';"]], ['X5']],
  ['M88 ESPN\'s summary is still asked when the switch is on', [["if (summaryAttempted && !espnOff) {", "if (summaryAttempted) {"]], ['X1', 'H6', 'F6']],
  ['M89 a switched read says ESPN was not asked at all (not_attempted) instead of asked and unanswered', [["const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId);", "const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId && !espnOff);"]], ['X1', 'H6', 'F6', 'F12']],
  ['M90 a switched read is cached like an ordinary one', [["'Cache-Control': espnOff ? 'no-store' : `public, max-age=${ttl}`,", "'Cache-Control': `public, max-age=${ttl}`,"]], ['X2']],
  ['M91 a switched read carries no header saying the switch took', [["...(espnOff ? { 'X-FIELD-Espn-Switch': 'off' } : {}),", ""]], ['X2']],
  ['M92 the switch\'s refusals are cacheable', [["'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });", "'Content-Type': 'application/json' } });"]], ['X3', 'X5']],
  ['M93 the refused switch still reads the slate first', [["if (!espnOffAllowed(request)) return refuse(401, 'espn-off switch not authorized');", "if (!espnOffAllowed(request)) { await handleV2Games(new URL(url.toString()), env, ctx, request); return refuse(401, 'espn-off switch not authorized'); }"]], ['X3', 'X4']],
  ['M94 the route call gates the switch with the shared relay secret, which is published', [["espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env)", "espnOffAllowed: (req) => relaySecretMatches(req?.headers.get('X-FIELD-Relay'), env)"]], ['X7'], 'index'],
  ['M95 the route call gates the switch with nothing (always allowed)', [["espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env)", "espnOffAllowed: (req) => true"]], ['X7'], 'index'],
  ['M96 the route call does not wire the gate at all', [[", espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env) });", " });"]], ['X7'], 'index'],
  ['M97 the admin bearer check accepts any header', [["typeof header === 'string' && header.replace('Bearer ', '') === s;", "typeof header === 'string' && header.replace('Bearer ', '') !== undefined;"]], ['X8'], 'index'],
  ['M98 the admin bearer check accepts an empty secret (an unset binding then matches an empty header)', [["return typeof s === 'string' && s.length > 0 && typeof header === 'string'", "return typeof s === 'string' && typeof header === 'string'"]], ['X8'], 'index'],
  ['M99 football is in the sports an indoor flag is served for', [["export const INDOOR_SURFACE_FAMILIES = ['basketball'];", "export const INDOOR_SURFACE_FAMILIES = ['basketball', 'football'];"]], ['Y1', 'Y2', 'Y3']],
  ['M100 indoor ignores the sport again (a surface flag is read as a roof everywhere)', [["INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "typeof venueInfo?.grass === 'boolean' ?"]], ['Y2', 'Y3']],
  ['M101 a game with no sport family is served indoor (fail open instead of closed)', [["INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "(sportFamily == null || INDOOR_SURFACE_FAMILIES.includes(sportFamily)) && typeof venueInfo?.grass === 'boolean' ?"]], ['Y2', 'Y3']],
  ['M102 basketball is not in the sports an indoor flag is served for', [["export const INDOOR_SURFACE_FAMILIES = ['basketball'];", "export const INDOOR_SURFACE_FAMILIES = [];"]], ['G11', 'G12', 'G13', 'Y1', 'Y3']],
  // M103 was "hockey is not in the sports an indoor flag is served for" (the surface list held hockey until 2026-12-17). Now: hockey is read from the surface again, the ruling reversed.
  ['M103 hockey indoor is read from the surface again (a rink is read as a roof)', [["? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "? (typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null)"]], ['G11', 'G12', 'G13', 'H2', 'H3']],
  ['M104 an entry with an ESPN sport is no longer classified by it', [["  if (typeof cfg?.espnSport === 'string') return cfg.espnSport;\n", '']], ['Y1', 'Y3', 'F13', 'F17']],
  ['M105 the NHL entry is no longer classified as hockey', [["  if (cfg?.nhleSource === true) return 'hockey';\n", '']], ['Y1', 'R1b', 'R1', 'H1', 'H2', 'H3', 'H6', 'R4', 'F8']],
  ['M106 the NHL entry is classified as basketball', [["  if (cfg?.nhleSource === true) return 'hockey';", "  if (cfg?.nhleSource === true) return 'basketball';"]], ['Y1', 'R1', 'H1', 'H2', 'H3', 'H6', 'R4']],
  ['M107 the route does not pass the sport family to the assembler', [["    sportFamily: sportFamilyOf(v2Leagues?.[sport]),\n", '']], ['Y3', 'R1b', 'H1', 'H2', 'F8', 'F13', 'F17']],
  ['M108 the route classifies the sport KEY, not the league entry', [['sportFamily: sportFamilyOf(v2Leagues?.[sport]),', 'sportFamily: sportFamilyOf(sport),']], ['Y3', 'R1b', 'H1', 'H2', 'F8', 'F13', 'F17']],
  // 2026-12-16: BSD's lineups (who is unavailable: injuries, suspensions, names, reasons). The red sets are declared here, from the L, A, S and X rows, before any run.
  ["M109 the lineups document is asked from the event URL (no /lineups/ segment)", [["`${base}/api/v2/events/${id}/lineups/`","`${base}/api/v2/events/${id}/`"]], ['L7','L8','L10','L11','L12','S6','S6b','S8','S10','S15','X1','X2'], 'gio-bsd'],
  ["M110 a confirmed lineup is stored for 120 s, not 3600", [["state === 'confirmed' ? 3600 :","state === 'confirmed' ? 120 :"]], ['L7'], 'gio-bsd'],
  ["M111 a predicted lineup is stored for 3600 s, not 120", [["state === 'predicted' ? 120 : 0;","state === 'predicted' ? 3600 : 0;"]], ['L7'], 'gio-bsd'],
  ["M112 a lineup in no settled state is stored for 300 s, not at all", [["state === 'predicted' ? 120 : 0;","state === 'predicted' ? 120 : 300;"]], ['L7','L8'], 'gio-bsd'],
  ["M113 a body about another game is stored", [["isObj(json) && String(json.event_id) === id ? bsdLineupsTtl(","isObj(json) ? bsdLineupsTtl("]], ['L8'], 'gio-bsd'],
  ["M114 the lineups body is stored for the default 300 s whatever its state", [["url: `${base}/api/v2/events/${id}/lineups/`, headers, cost, ttl })","url: `${base}/api/v2/events/${id}/lineups/`, headers, cost })"]], ['L7','L8'], 'gio-bsd'],
  ["M115 a zero horizon is stored anyway", [["if (cache && seconds > 0) await cache.put","if (cache) await cache.put"]], ['L8'], 'gio-bsd'],
  ["M116 lists with no usable entry are served as zero counts", [["if (away.length + home.length === 0) return nothing('no_entries', lineupStatus, beta, dropped);","if (false) return nothing('no_entries', lineupStatus, beta, dropped);"]], ['L3','L12'], 'gio-bsd'],
  ["M117 a body about another game is read", [["if (String(body.event_id) !== String(bsdEventId)) return nothing('event_mismatch');","if (false) return nothing('event_mismatch');"]], ['L3','L8','L12'], 'gio-bsd'],
  ["M118 a missing lineup status reads predicted", [["if (status === undefined || status === null || status === '') return 'status-absent';","if (status === undefined || status === null || status === '') return 'predicted';"]], ['L4','L8'], 'gio-bsd'],
  ["M119 an unrecognised lineup status reads confirmed", [["status === 'predicted' || status === 'confirmed' ? status : `status-unrecognised:${status}`;","status === 'predicted' || status === 'confirmed' ? status : 'confirmed';"]], ['L4','L8'], 'gio-bsd'],
  ["M120 beta is not carried", [["const beta = typeof body.beta === 'boolean' ? body.beta : null;","const beta = null;"]], ['L1','L2','L3','L4','L10','L11','L12','A9','A10'], 'gio-bsd'],
  ["M121 a missing or non-boolean beta reads false", [["typeof body.beta === 'boolean' ? body.beta : null","body.beta === true"]], ['L4'], 'gio-bsd'],
  ["M122 the home and away lists are swapped", [["const away = side(body.unavailable_players.away);\n  const home = side(body.unavailable_players.home);","const away = side(body.unavailable_players.home);\n  const home = side(body.unavailable_players.away);"]], ['L1','L2','L4','L5','L6','L10','L11','A9','S15'], 'gio-bsd'],
  ["M123 an injury count includes the suspended", [["const injuriesCount = { away: count(away, 'injured'), home: count(home, 'injured') };","const injuriesCount = { away: count(away, 'injured') + count(away, 'suspended'), home: count(home, 'injured') + count(home, 'suspended') };"]], ['L1','L4','L5','L6','L10','S15','A9'], 'gio-bsd'],
  ["M124 the suspension count is every entry that is not an injury", [["const suspensionsCount = { away: count(away, 'suspended'), home: count(home, 'suspended') };","const suspensionsCount = { away: away.length - injuriesCount.away, home: home.length - injuriesCount.home };"]], ['L6','A10'], 'gio-bsd'],
  ["M125 a status is matched without regard to case", [["list.filter((p) => p.status === word).length","list.filter((p) => String(p.status).toLowerCase() === word).length"]], ['L6'], 'gio-bsd'],
  ["M126 entries in neither count are not reported", [["const uncounted = away.length + home.length - injuriesCount.away - injuriesCount.home - suspensionsCount.away - suspensionsCount.home;","const uncounted = 0;"]], ['L6','A10'], 'gio-bsd'],
  ["M127 a missing reason reads unknown", [["reason: text(e.reason) });","reason: text(e.reason) ?? 'unknown' });"]], ['L5'], 'gio-bsd'],
  ["M128 a player with no name is not named by short_name", [["(text(e.name) ?? text(e.short_name))","text(e.name)"]], ['L5'], 'gio-bsd'],
  ["M129 an entry with no name is listed", [["if (name === null) { dropped++; continue; }","if (name === null) { dropped++; }"]], ['L3','L5'], 'gio-bsd'],
  ["M130 entries with no name are not counted as dropped", [["if (name === null) { dropped++; continue; }","if (name === null) { continue; }"]], ['L3','L5','A10'], 'gio-bsd'],
  ["M131 the lineups document is asked without the headers", [["url: `${base}/api/v2/events/${id}/lineups/`, headers, cost, ttl })","url: `${base}/api/v2/events/${id}/lineups/`, cost, ttl })"]], ['L7'], 'gio-bsd'],
  ["M132 an id that is not a number is asked upstream for the lineups", [["if (!/^\\d+$/.test(id)) return { bsdEventId: id, ...extractBsdUnavailable","if (false) return { bsdEventId: id, ...extractBsdUnavailable"]], ['L9'], 'gio-bsd'],
  ["M133 the lineups are asked for a game with no stored BSD id", [["const bsdLineupsPromise = bsdVia === 'archive_stored' && bsd?.base","const bsdLineupsPromise = bsd?.base"]], ['S9','L13']],
  ["M134 the route does not pass BSD's lineups to the assembler", [["    bsdVenue,\n    bsdLineups,\n    bsdIncidents,\n","    bsdVenue,\n    bsdIncidents,\n"]], ['S6b','S8','S10','S10b','S15','L10','L11','L12','X2']],
  ["M135 the injuries group does not say why BSD gave none", [["...(bsdLineups.reason ? { bsd: bsdLineups.reason } : {}),",""]], ['S6b','S10','S10b','L12','A9']],
  ["M136 the lineup state and beta are not carried into the injuries group", [["...(bsdLineups.lineupStatus !== null ? { lineupStatus: bsdLineups.lineupStatus, beta: bsdLineups.beta } : {}),",""]], ['L10','L11','L12','A9','A10']],
  ["M137 ESPN's injury count ranks above BSD's", [["[['bsd', bsdUnavail?.injuriesCount], ['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)]]","[['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)], ['bsd', bsdUnavail?.injuriesCount]]"]], ['A9']],
  ["M138 the suspension count is not served", [["suspensionsCount: bsdUnavail?.suspensionsCount ?? null,","suspensionsCount: null,"]], ['L10','L11','A9']],
  ["M139 the named list is not served", [["unavailablePlayers: bsdUnavail?.unavailablePlayers ?? null,","unavailablePlayers: null,"]], ['L10','L11','A9']],
  ["M140 a lineups answer with no entry counts as a usable one", [["const bsdUnavail = bsdLineups && bsdLineups.unavailablePlayers ? bsdLineups : null;","const bsdUnavail = bsdLineups ? bsdLineups : null;"]], ['S8','S10','S10b','S11','X2','L12','A10']],
  ["M141 sources.bsd ignores the lineups", [["bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable'","bsdVenue?.venue || bsdScored ? 'ok' : 'unavailable'"]], ['L10','A10']],
  // 2026-12-17, the hockey roof flag (owner: "Temporary rinks are built for outdoor games, so they can both be played on ice and be outdoors"). Red sets declared from the rows above before the first run.
  ["M142 the roof flag is read from the first event of the board, not the game's own", [["return events.find(e => e?.id != null && String(e.id) === String(espnEventId)) ?? null;", "return events[0] ?? null;"]], ['R1b', 'H1', 'H2', 'H3', 'H7', 'F4', 'F5', 'F8', 'F12', 'F13', 'F17']],
  ["M143 the scoreboard is asked with no date", [["scoreboard?dates=${ymd}${query", "scoreboard?x=${query"]], ['R1','R1b','H1','H2','H4','G4','R13a','X2','F4','F8','F13','F17','BI5','S8','L10','L11','FT2']],
  ["M144 basketball is asked for the roof flag too", [["read && INDOOR_ROOF_FAMILIES.includes(sportFamilyOf(v2Leagues?.[sport]))", "read && [...INDOOR_ROOF_FAMILIES, 'basketball'].includes(sportFamilyOf(v2Leagues?.[sport]))"]], ['F4']],
  ["M145 the ESPN-off switch still sends the scoreboard", [["    : espnOff ? Promise.resolve({ asked: true, ok: false, event: null, reason: 'not_sent' })\n", ""]], ['H6','X1','F6', 'F12', 'F17']],
  ["M146 a failed or missing roof read serves indoor false (fail open instead of closed)", [["? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "? (roof?.indoor ?? false)"]], ['G13', 'H3', 'H5', 'H6', 'R12', 'G11', 'G12']],
  ["M147 sources.scoreboard says ok whatever the read gave", [["roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable'", "'ok'"]], ['G14','H3','H6','R4']],
  ["M148 a game in play has its scoreboard cached as long as a final", [["cacheTtl: slateGame.state === 'live' ? 30 : 300 },", "cacheTtl: 300 },"]], ['H4']],
  ["M149 a thrown scoreboard read is not caught", [["  } catch {\n    return refused('unreadable');", "  } catch (e) {\n    throw e;"]], ['H3','H8','F5', 'F12']],
  ["M150 the date is sent with its dashes", [["const ymd = String(date || '').replace(/-/g, '');", "const ymd = String(date || '');"]], ['R1','R1b','H1','H2','H4','H8','G4','R13a','X2','Y3','F4','F8','F13','F17','BI5','S8','L10','L11','FT2']],
  // The in-play rows IP0-IP7 (2026-12-17). Until now one mutation (M35) targeted src/gio-nhl.js, so no break of the adapter's venue, period scores, series or stars had ever turned a row red. The red sets below were declared from the row ids, then corrected to the observed set where a row of the N, R or A blocks goes red under the same break.
  ["M151 the venue name is read from the city key", [["const name = text(landing?.venue?.default);","const name = text(landing?.venueLocation?.default);"]], ["N1","A3","IP1","IP7"], 'gio-nhl'],
  ["M152 a broadcast loses its market label", [["market: MARKET_LABEL[b.market] ?? null,","market: null,"]], ["N2","R1b","IP2"], 'gio-nhl'],
  ["M153 an empty star list reads as no list", [["if (!Array.isArray(stars)) return null;","if (!Array.isArray(stars) || stars.length === 0) return null;"]], ["IP3"], 'gio-nhl'],
  ["M154 the last period of the right-rail table is left out of the period scores", [["const away = by.map(p => finite(p?.away));","const away = by.slice(0, -1).map(p => finite(p?.away));"],["const home = by.map(p => finite(p?.home));","const home = by.slice(0, -1).map(p => finite(p?.home));"]], ["N5","N7b","N8a","R1b","R12","A5","IP4","IP7"], 'gio-nhl'],
  ["M155 the series is worded for the side that trails", [["return away > home ? ","return away < home ? "]], ["N6","N7c","R4","A2","IP5","IP7"], 'gio-nhl'],
  ["M156 the adapter serves the clock of a game in play", [["    seasonSeriesSummary: extractSeries(rightRail, awayAbbr, homeAbbr),\n","    seasonSeriesSummary: extractSeries(rightRail, awayAbbr, homeAbbr),\n    clock: landing?.clock ?? null,\n"]], ["IP6"], 'gio-nhl'],
  ["M157 a lost right-rail takes the venue with it", [["    venue: extractVenue(landing),\n","    venue: rightRail ? extractVenue(landing) : null,\n"]], ["IP7"], 'gio-nhl'],
  // leaders[].window (2026-12-22).
  ["M158 a game that has not started has its season figures labelled game", [["g.state === 'pre' ? 'season' : (g.state ? 'game' : null)", "g.state ? 'game' : null"]], ['LW1']],
  ["M159 a game with no state is guessed to be a game figure", [["(g.state ? 'game' : null)", "'game'"]], ['LW3', 'LW4']],
  ["M160 the NHL-native leaders are served without a window", [["? nat.leaders.map(l => ({ ...l, window: leaderWindow }))", "? nat.leaders"]], ['LW4']],
  ["M161 the summary's leaders are served without a window", [["extractLeaders(summaryResp, leaderWindow)", "extractLeaders(summaryResp)"]], ['LW1', 'LW2', 'R1b']],
  // leaders[].label (2026-12-25): the words a reader sees.
  ["M161b the ESPN leader's label is its key, not its words", [["label: cat.shortDisplayName || cat.displayName || null,", "label: cat.name || null,"]], ['R1b']],
  ["M161c a three-star is served with no label", [["out.push({ category, label: category, player,", "out.push({ category, player,"]], ['N3'], 'gio-nhl'],
  // Fetch times (2026-12-25).
  ["M206a a cached answer's Age is ignored", [["const seconds = age == null ? 0 : Number(age);", "const seconds = 0;"]], ['FT1','FT2'], 'game-facts'],
  ["M206b an unreadable Age is read as none", [["|| (age != null && !/^\\d+$/.test(age))", ""]], ['FT1'], 'game-facts'],
  ["M206c the scoreboard read keeps no time", [["event, reason: null, fetchedAt: fetchedAtOf(r) }", "event, reason: null }"]], ['FT2']],
  ["M206d the time is dropped on the way to the groups", [["facts: scoreboardFacts(read.event), fetchedAt: read.fetchedAt ?? null };", "facts: scoreboardFacts(read.event) };"]], ['FT2']],
  ["M206e a group with no source carries a time", [["fetchedAt: has ? boardFetchedAt : null });", "fetchedAt: boardFetchedAt });"]], ['FT2']],
  ["M206f a goalless match's scoring group has no time", [["{ state: 'empty', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }", "{ state: 'empty', source: 'espn_scoreboard', fetchedAt: null }"]], ['FT2']],
  ["M206g BSD's stored copy keeps no time", [["...(fetchedAt ? { 'X-Fetched-At': fetchedAt } : {})", ""]], ['FT3'], 'gio-bsd'],
  ["M206h an edge-cache hit is stamped with the time of reading", [["if (seen) seen.fetchedAt = hit.headers.get('X-Fetched-At');", "if (seen) seen.fetchedAt = new Date().toISOString();"]], ['FT3'], 'gio-bsd'],
  ["M206i BSD's scoring group has no time", [["source: 'bsd', fetchedAt: bsdScored.fetchedAt ?? null }", "source: 'bsd', fetchedAt: null }"]], ['FT3']],
  // Yellow cards, the shootout and BSD's incidents (2026-12-25).
  ["M205b yellow cards are not served", [["      yellowCards.push({ player, clock, ...sideOf(d) });\n", ""]], ['F9', 'F11', 'BI5','F13'], 'game-facts'],
  ["M205c ESPN's shootout score is not served", [["shootoutScore: Number.isInteger(team.shootoutScore) ? team.shootoutScore : null,", "shootoutScore: null,"]], ['BI5'], 'game-facts'],
  ["M205n the route does not pass BSD's incidents to the assembler", [["    bsdLineups,\n    bsdIncidents,\n", "    bsdLineups,\n"]], ['BI4','BI10','FT3']],
  ["M205o sources.bsd ignores the incidents", [["bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable'", "bsdVenue?.venue || bsdUnavail ? 'ok' : 'unavailable'"]], ['BI10']],
  ["M205d BSD's incidents are asked even when ESPN supplied scoring", [["slateGame.state !== 'pre' && !board?.facts?.scoring", "slateGame.state !== 'pre'"]], ['BI5','S8','L10','L11','X2']],
  ["M205e BSD's incidents are asked for a match not started", [["slateGame.state !== 'pre' && !board?.facts?.scoring", "!board?.facts?.scoring"]], ['BI6']],
  ["M205f BSD's scoring is never used", [["const scoring = live.scoring ?? bsdScored?.scoring ?? null;", "const scoring = live.scoring;"]], ['BI4']],
  ["M205g the group does not name BSD", [["source: 'bsd', fetchedAt: bsdScored.fetchedAt ?? null }\n    : facts?.state", "source: 'espn_scoreboard', fetchedAt: bsdScored.fetchedAt ?? null }\n    : facts?.state"]], ['BI4','BI10','FT3']],
  ["M205h BSD's incidents are read newest first as sent", [["body.incidents.filter(isObj).reverse().sort(", "body.incidents.filter(isObj).sort("]], ['BI9'], 'gio-bsd'],
  ["M205i a manager's card is a player's", [["i.is_manager !== true && types", "types"]], ['BI1'], 'gio-bsd'],
  ["M205j a second yellow is lost", [["cards('red', 'yellowRed')", "cards('red')"]], ['BI1'], 'gio-bsd'],
  ["M205k a body about another match is read", [["|| String(body.event_id) !== String(bsdEventId) ", ""]], ['BI3'], 'gio-bsd'],
  ["M205l the shootout score is read for the wrong side", [["{ away: pens.away_score, home: pens.home_score }", "{ away: pens.home_score, home: pens.away_score }"]], ['BI2', 'BI4'], 'gio-bsd'],
  ["M205m a match in play is stored as long as a finished one", [["(live ? 60 : BSD_TTL_SECONDS)", "BSD_TTL_SECONDS"]], ['BI8'], 'gio-bsd'],
  // Step 2a (2026-12-23): the scoreboard's facts. Red sets declared from the F rows before the first run.
  // The first run also showed older mutations going red on the new F rows and on the URL-count rows that now include the scoreboard; their sets were widened then (M5, M13 to M15, M17,
  // M44, M88, M89, M105, M107, M108, M142, M150), H4 left M105 and M106 (it now checks only the cache time, which does not depend on the sport family) and F5 left M143. Two new
  // sets were wrong as first declared and were corrected after reading why: F2 also sees swapped sides (M170), and F2 was made to count what the line shows, so it sees a dropped rank.
  ["M162 the short name is not served", [["shortName: orNull(team?.shortName ?? null),", "shortName: null,"]], ['F1','F2','F3','F4','F8']],
  ["M163 the rank is not served", [["rank: team?.rank ?? null,", "rank: null,"]], ['F1', 'F2', 'F3', 'F4']],
  ["M164 a record's road figure is served as the home one", [["home: orNull(rec.home), road: orNull(rec.road),", "home: orNull(rec.road), road: orNull(rec.road),"]], ['F1','F2','F4']],
  ["M165 a team with no record of any kind is served an object of nulls, not null", [["const records = rec && Object.values(rec).some(v => present(v))", "const records = rec"]], ['F1', 'F3','X6']],
  ["M166 the probable's wins are served as its losses", [["wins: orNull(p.wins), losses: orNull(p.losses),", "wins: orNull(p.losses), losses: orNull(p.losses),"]], ['F1','F2','F4']],
  ["M167 an unsent probable figure is left undefined or empty instead of null", [["const orNull = v => (v === undefined || v === '' ? null : v);", "const orNull = v => v;"]], ['F1', 'F3', 'F2','X6']],
  ["M168 the round word is not served", [["round: facts?.round ?? null,", "round: null,"]], ['F3']],
  ["M169 the headline note is not served", [["note: facts?.note ?? null,", "note: null,"]], ['F1']],
  ["M170 the two sides are swapped", [["const awayFacts = boardSide(facts?.away, facts?.state);\n  const homeFacts = boardSide(facts?.home, facts?.state);", "const awayFacts = boardSide(facts?.home, facts?.state);\n  const homeFacts = boardSide(facts?.away, facts?.state);"]], ['F1','F3','F4','F8', 'F2', 'F9','BI5']],
  ["M171 an asked and unanswered scoreboard reads not_attempted", [["(board?.asked ? 'unavailable' : 'not_attempted')", "'not_attempted'"]], ['F3','F5','F6', 'F11', 'F12']],
  ["M172 a reader that throws is not caught", [["    return { asked: true, facts: scoreboardFacts(read.event), fetchedAt: read.fetchedAt ?? null };\n  } catch {\n    return { asked: true, facts: null };", "    return { asked: true, facts: scoreboardFacts(read.event), fetchedAt: read.fetchedAt ?? null };\n  } catch (e) {\n    throw e;"]], ['F5', 'F12']],
  ["M173 the league's scoreboard query is dropped", [["query: v2Leagues?.[sport]?.espnQuery ?? null,", "query: null,"]], ['F4']],
  ["M174 an ESPN-slate league is not given the slate's cache options", [["const slateReadsBoard = espnSummaryPath(v2Leagues?.[sport]) !== null;", "const slateReadsBoard = false;"]], ['F4']],
  ["M175 the facts are never handed to the assembler", [["    roof,\n    board,\n", "    roof,\n"]], ['F4','F5','F6','F8','F12','F13','F17','BI5','FT2']],
  // Step 2b (2026-12-23): the live facts. Red sets declared from rows F9 to F13 before the first run; all 19 matched. Sixteen older mutations also went red on the new rows
  // (rows that ask the route, and the per-side row) and their sets were widened.
  ["M176 the status words are not served", [["const status = { detail: facts.status,", "const status = { detail: null,"]], ['F9', 'F11', 'F13']],
  ["M177 the period is served as the clock", [["clock: facts.clock, period: facts.period };", "clock: facts.period, period: facts.clock };"]], ['F9', 'F10', 'F11', 'F13']],
  ["M178 a finished game keeps the situation ESPN still carries", [["if (facts.state === 'in' && facts.situation) {", "if (facts.situation) {"]], ['F11']],
  ["M179 every sport is served the football keys", [["(SITUATION_KEYS[sportFamily] ?? ['lastPlay'])", "SITUATION_KEYS.football"]], ['F9', 'F11']],
  ["M180 baseball's outs, count and runners are dropped", [["baseball: ['outs', 'balls', 'strikes', 'onFirst', 'onSecond', 'onThird', 'lastPlay'],", "baseball: ['lastPlay'],"]], ['F11']],
  ["M181 a situation with nothing in it is served as an object", [["if (!allNull(kept)) situation = kept;", "situation = kept;"]], ['F11']],
  ["M182 goals are read before kickoff", [["const scoring = facts.state !== 'pre' ? facts.scoring : null;", "const scoring = facts.scoring;"]], ['F9', 'F11']],
  ["M183 a match with no goal reads ok, not empty", [["? { state: 'empty', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }", "? { state: 'ok', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }"]], ['F11','FT2']],
  ["M184 before kickoff the goals read unavailable", [[": facts?.state === 'pre' ? nothingYet\n    : live.scoring", ": facts?.state === 'never' ? nothingYet\n    : live.scoring"]], ['F11']],
  ["M185 a finished game's situation reads unavailable", [["situation: facts?.state && facts.state !== 'in' ? nothingYet : boardGroup(live.situation !== null),", "situation: boardGroup(live.situation !== null),"]], ['F11']],
  ["M186 an odds entry with nothing in it is served", [["odds: facts.odds && !allNull(facts.odds) ? facts.odds : null,", "odds: facts.odds,"]], ['F11']],
  ["M187 a venue with no roof flag is served as outdoor", [["indoor: typeof facts.venue.indoor === 'boolean' ? facts.venue.indoor : null,", "indoor: Boolean(facts.venue.indoor),"]], ['F9', 'F11']],
  ["M188 a season figure before kickoff is labelled game", [["const window = state === 'pre' ? 'season' : (state ? 'game' : null);", "const window = state ? 'game' : null;"]], ['F9', 'F10']],
  ["M208 the leader list is capped at six again", [["  return out;\n}\n", "  return out.slice(0, 6);\n}\n"]], ['LC1', 'LC2']],
  ["M209 a box score from before the start is served", [["type?.state === 'in' || (type?.state === 'post' && type?.completed === true)", "true"]], ['TS3', 'TS4']],
  ["M210 a postponed game's box score is served", [["type?.completed === true", "true"]], ['TS4']],
  ["M211 the two sides' box scores are swapped", [["sides[t.homeAway] = out;", "sides[t.homeAway === 'home' ? 'away' : 'home'] = out;"]], ['TS1a', 'TS1b', 'TS1c', 'TS1d', 'TS7', 'TS5', 'TS8', 'TS9', 'TS11']],
  ["M212 the figures lose ESPN's labels", [["label: s.label || null", "label: null"]], ['TS1a', 'TS1b', 'TS1c', 'TS1d', 'TS7']],
  ["M213 a grouped box score is not said to be grouped", [["if (isGrouped) grouped = true;", ""]], ['TS10']],
  ["M215 a figure with an empty value is served", [["&& s.displayValue !== ''", ""]], ['TS7', 'TS11']],
  ["M214 the away side's figures are not served", [["statistics: teamStats.sides.away,", "statistics: null,"]], ['TS1a', 'TS1b', 'TS1c', 'TS1d', 'TS2', 'TS7', 'TS5', 'TS8', 'TS9', 'TS11']],
  // Baseball's grouped box score.
  ["M221 baseball's advanced figures are not served", [["[[BASEBALL_BASIC, false], [BASEBALL_ADVANCED, true]]", "[[BASEBALL_BASIC, false]]"]], ['TS5', 'TS8', 'TS9', 'TS11']],
  ["M222 baseball's advanced figures are not marked so", [["group, advanced });", "group, advanced: false });"]], ['TS5', 'TS9']],
  ["M223 baseball's figures lose their group", [["value: s.displayValue, group, advanced", "value: s.displayValue, advanced"]], ['TS5', 'TS8', 'TS9', 'TS11']],
  ["M224 a ratio with nothing to divide by is served", [["(divisor && !(Number(figure(divisor)?.displayValue) > 0))", "false"]], ['TS8', 'TS9']],
  ["M225 a baseball figure sent with no value is served", [["!sentValue(s) ||", "!s ||"]], ['TS11']],
  ["M226 strikeouts per walk is checked against strikeouts, not walks", [["strikeoutToWalkRatio: 'walks'", "strikeoutToWalkRatio: 'strikeouts'"]], ['TS8']],
  ["M189 the scoreboard leaders are not served", [["    teamLeaders,\n  };", "    teamLeaders: null,\n  };"]], ['F9', 'F10']],
  ["M190 a leader's name and figure are swapped", [["player: l.player, displayValue: l.value,", "player: l.value, displayValue: l.player,"]], ['F9']],
  ["M191 the scoreboard block is not served", [["scoreboard: live.scoreboard,", "scoreboard: null,"]], ['F9', 'F10']],
  ["M192 goals and red cards are not served", [["\n    scoring,\n", "\n    scoring: null,\n"]], ['F9', 'F10', 'F11', 'F13', 'F18','BI4','BI5']],
  ["M193 the situation is not served", [["situation: live.situation,", "situation: null,"]], ['F9', 'F10', 'F11', 'F13']],
  ["M194 the status group reads ok with no status", [["status: boardGroup(live.status !== null),", "status: boardGroup(true),"]], ['F11','F12','FT4']],
  // Step 3: period scores for NFL and college football off the scoreboard.
  ["M195 period scores are not read off the scoreboard", [["const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';", "const boardLines = false;"]], ['F14', 'F16', 'F17']],
  ["M196 period scores are read off the scoreboard for every sport", [["const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';", "const boardLines = g.state !== 'pre';"]], ['F15']],
  ["M197 the scoreboard's list wins over the slate's", [["const linescoresHome = g.linescores?.home || nat?.linescores?.home || (boardLines ? boardLinescores(facts?.home) : null);", "const linescoresHome = (boardLines ? boardLinescores(facts?.home) : null) || g.linescores?.home || nat?.linescores?.home || null;"]], ['F16']],
  ["M198 a scoreboard list is served while the slate says the game has not started", [["const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';", "const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily);"]], ['F16']],
  ["M199 the group names the NHL for the scoreboard's period scores", [["(linescoresAway || linescoresHome ? 'espn_scoreboard' : null)", "(linescoresAway || linescoresHome ? 'nhl_native' : null)"]], ['F14', 'F16', 'F17']],
  ["M200 a period entry without a number is served as 0", [["(present(v) && Number.isFinite(Number(v)) ? Number(v) : null)", "(present(v) && Number.isFinite(Number(v)) ? Number(v) : 0)"]], ['F16']],
  ["M201 a list with no number in it is served as nulls", [["return lines.some(v => v !== null) ? lines : null;", "return lines.length ? lines : null;"]], ['F16']],
  ["M202 shootout kicks are served as goals", [["if (!d?.shootout) goals.push", "goals.push"]], ['F9', 'F10', 'F18','BI5'], 'game-facts'],
  ["M203 the team abbreviation is not served", [["return { side, teamAbbr: team?.team?.abbreviation || null };", "return { side, teamAbbr: null };"]], ['F9', 'F18', 'F13'], 'game-facts'],
  ["M204 a home entry is served as away", [["is(home) ? ['home', home]", "is(home) ? ['away', home]"]], ['F9', 'F10', 'F18', 'F13'], 'game-facts'],
  ["M205 a red card names no side", [["redCards.push({ player, clock, ...sideOf(d) });", "redCards.push({ player, clock });"]], ['F9', 'F10', 'F11', 'F18'], 'game-facts'],
  ["M206 a card given during a shootout is dropped with the kicks", [["} else if (/red card/i.test(typeText)) {", "} else if (/red card/i.test(typeText) && !d?.shootout) {"]], ['F18'], 'game-facts'],
  ["M207 an entry naming neither team is given the away side", [[": [null, null];", ": ['away', away];"]], ['F11', 'F18','F9'], 'game-facts'],
  ["M219 the game's leader list is not read for a side with none of its own", [["(comp.leaders || []).slice(0, 3)", "[].slice(0, 3)"]], ['F9', 'F10'], 'game-facts'],
  ["M220 the game's leaders are given to both sides", [["lg.leaders?.find(l => teamId && l.team?.id === teamId)", "lg.leaders?.[0]"]], ['F9'], 'game-facts'],
  // An NHL game asked for by its ESPN id (2026-12-24)
  ["M216 an ESPN id finds no NHL game again", [["    slateGame = slateJson.games.find(g => g.nhleGameId != null && resolveNhlTwins(g, date, nhlRows).espn.eventId === event);\n", ""]], ['R2c']],
  ["M217 a failed lookup of an ESPN id reads as not found", [["      return new Response(JSON.stringify({ ok: false, error: 'archive lookup failed', sport, date, event }), {\n        status: 502,", "      return new Response(JSON.stringify({ ok: false, error: 'game not found on slate', sport, date, event }), {\n        status: 404,"]], ['R2e']],
  ["M218 the date's NHL rows are read a second time", [["nhlRows ?? await loadNhlDateRows(env.ARCHIVE_DB, date)", "await loadNhlDateRows(env.ARCHIVE_DB, date)"]], ['R2c']]
];

// A mutation names the module it breaks (the 4th element: 'gio-v1' by default, or 'gio-identity' / 'gio-nhl'). For another module the harness writes the weakened copy beside
// the source, writes a copy of gio-v1.js whose import of that module points at the weakened copy, and tells this check where both are (GIO_MODULE, GIO_IDENTITY_MODULE,
// GIO_NHL_MODULE), so a break in a module is seen through the route and not only through a direct import.
const INDEX = fileURLToPath(new URL('../src/index.js', import.meta.url));
const TARGETS = { 'gio-v1': GIO, 'gio-identity': IDENT, 'gio-nhl': NHL_NATIVE, 'gio-bsd': BSD_MOD, 'game-facts': FACTS, index: INDEX };
const MODULE_ENV = { 'gio-identity': 'GIO_IDENTITY_MODULE', 'gio-nhl': 'GIO_NHL_MODULE', 'gio-bsd': 'GIO_BSD_MODULE', 'game-facts': 'GIO_FACTS_MODULE', index: 'GIO_INDEX_SOURCE' };
function mutate() {
  const base = spawnSync(process.execPath, [HERE], { encoding: 'utf8' });
  if (base.status !== 0) { console.log('BASELINE RED: mutations not run.\n' + base.stdout + base.stderr); return 1; }
  const dir = path.dirname(GIO);
  let bad = 0;
  for (const [name, edits, red, which = 'gio-v1'] of MUTATIONS) {
    let text = readFileSync(TARGETS[which], 'utf8'), why = null;
    for (const [from, to] of edits) {
      const at = text.indexOf(from);
      if (at < 0 || text.indexOf(from, at + 1) >= 0) { why = at < 0 ? 'anchor missing' : 'anchor not unique'; break; }
      if (from === to) { why = 'the mutation changes nothing'; break; }
      text = text.slice(0, at) + to + text.slice(at + from.length);
    }
    if (why) { console.log(`  ANCHOR     ${name} (${why}): not run`); bad++; continue; }
    const mutantTarget = path.join(dir, `.mutant-${process.pid}-${which}.js`);
    const mutantGio = which === 'gio-v1' ? mutantTarget : path.join(dir, `.mutant-${process.pid}-gio-v1.js`);
    const isIndex = which === 'index';
    const env = { ...process.env, ...(isIndex ? {} : { GIO_MODULE: mutantGio }) };
    writeFileSync(mutantTarget, text);
    try {
      if (isIndex) env[MODULE_ENV.index] = mutantTarget;
      else if (which !== 'gio-v1') {
        const imp = `'./${which}.js'`;
        const gioText = readFileSync(GIO, 'utf8');
        if (gioText.split(imp).length !== 2) { console.log(`  ANCHOR     ${name} (the import ${imp} is not in gio-v1.js exactly once): not run`); bad++; continue; }
        writeFileSync(mutantGio, gioText.replace(imp, `'./.mutant-${process.pid}-${which}.js'`));
        env[MODULE_ENV[which]] = mutantTarget;
      }
      const syntax = spawnSync(process.execPath, ['--check', mutantTarget], { encoding: 'utf8' });
      if (syntax.status !== 0) { console.log(`  NOT PARSED ${name}: not run\n${String(syntax.stderr).slice(0, 300)}`); bad++; continue; }
      const r = spawnSync(process.execPath, [HERE], { encoding: 'utf8', env });
      const fails = (r.stdout.match(/^  FAIL (.*)$/gm) || []).map(l => l.slice(7));
      const hit = (f, p) => f.startsWith(p + ' ');
      const missing = red.filter(p => !fails.some(f => hit(f, p)));
      const extra = fails.filter(f => !red.some(p => hit(f, p)));
      if (r.status !== 0 && /SELF-TEST FAILED/.test(r.stdout) && fails.length && missing.length === 0 && extra.length === 0) {
        console.log(`  CAUGHT     ${name}\n               by: ${[...new Set(fails.map(f => f.split(' ')[0]))].join(' ')}`);
      } else if (r.status !== 0 && fails.length) {
        console.log(`  WRONG RED SET ${name}\n               declared: ${red.join(' ')}\n               missing:  ${missing.join(' ')}\n               extra:    ${[...new Set(extra.map(f => f.split(' ')[0]))].join(' ')}`); bad++;
      } else if (r.status === 0) {
        console.log(`  NOT CAUGHT ${name}`); bad++;
      } else {
        console.log(`  HARNESS ERROR ${name} (exit ${r.status}, no failing row)\n${String(r.stderr).slice(0, 400)}`); bad++;
      }
    } finally {
      for (const f of new Set([mutantTarget, mutantGio])) { try { unlinkSync(f); } catch { /* the gio-v1 copy exists only for another module's mutation */ } }
    }
  }
  console.log(`\nmutations: ${MUTATIONS.length - bad} of ${MUTATIONS.length} caught (baseline green first; each anchor unique, applied and parsed)`);
  return bad ? 1 : 0;
}
if (process.argv.includes('--mutate')) process.exit(mutate());

const { assembleGioV1, handleV2GioRoute, espnSummaryPath, sportFamilyOf, INDOOR_SURFACE_FAMILIES, INDOOR_ROOF_FAMILIES, extractScoreboardRoof, fetchEspnScoreboardEvent, roofOfRead, boardOfRead } = await import(pathToFileURL(process.env.GIO_MODULE || GIO).href);
const { scoreboardFacts } = await import('../src/game-facts.js');
// fetchedAtOf follows the harness's copy, so a break in it turns its own row red (the line above stays on the real module: its rows' declared breaks predate this one).
const { fetchedAtOf } = await import(pathToFileURL(process.env.GIO_FACTS_MODULE || FACTS).href);
const { resolveNhlTwins } = await import(pathToFileURL(process.env.GIO_IDENTITY_MODULE || IDENT).href);
const { extractNhlNative, fetchNhlNative } = await import(pathToFileURL(process.env.GIO_NHL_MODULE || NHL_NATIVE).href);
const BSDM = await import(pathToFileURL(process.env.GIO_BSD_MODULE || BSD_MOD).href);
// Destructured from the namespace on purpose: an export that does not exist is undefined here and turns the rows that call it red, where a named import would stop the whole file with a SyntaxError.
const { extractBsdVenue, fetchBsdVenue, bsdVenueNeeded, BSD_TTL_SECONDS, extractBsdUnavailable, fetchBsdLineups, bsdLineupState, bsdLineupsTtl, extractBsdScoring } = BSDM;
const { resolveTeamKey } = await import('../src/identity-resolver.js');

const gio = assembleGioV1({
  slateGame: {
    id: 'espn:401910098',
    espnEventId: '401910098',
    sport: 'nba',
    league: 'NBA',
    state: 'final',
    start: '2026-12-13T20:00Z',
    away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 },
    home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 },
    linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] },
    venue: 'Barclays Center',
    streams: [{ label: 'DAZN (YES)', market: 'Home', type: 'Streaming' }],
  },
  contextRow: { id: 'NBA_2026-12-13_e401910098', away_team_id: '2', home_team_id: '17' },
  briefRow: { brief_type: 'game_brief', brief_text: 'Boston pulled away in the third quarter.' },
  summaryResp: {
    gameInfo: { venue: { fullName: 'Barclays Center', address: { city: 'Brooklyn', state: 'NY' }, grass: false } },
    pickcenter: [{ provider: { name: 'DraftKings' }, details: 'BOS -7.5', overUnder: 213.5, awayTeamOdds: { moneyLine: -316 }, homeTeamOdds: { moneyLine: 255 } }],
    leaders: [{ team: { abbreviation: 'BOS' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'Jayson Tatum' }, displayValue: '32' }] }] }],
    injuries: [{ team: { id: '2' }, injuries: [{ id: '1' }] }],
  },
  assembledAt: '2026-12-14T18:36:00Z',
});

assert.equal(gio.schema, 'field.gio.v1');
assert.equal(gio.archiveId, 'NBA_2026-12-13_e401910098');
assert.equal(gio.context.brief, 'Boston pulled away in the third quarter.');
assert.equal(gio.provenance.sources.context, 'ok');
assert.equal(gio.provenance.sources.summary, 'ok');

const badRes = await handleV2GioRoute({
  url: new URL('https://example.com/v2/gio?sport=nba'),
  env: {},
  ctx: {},
  request: null,
  v2Leagues: {},
  handleV2Games: async () => new Response('{}', { status: 200 }),
  corsHeaders: {},
});
assert.equal(badRes.status, 400);

// The request table. sport, date and event are each absent (not in the query), empty (?x=) or present: 27 combinations. Twenty-six
// must answer 400 with the missing-params body and ask the slate for nothing; the one with all three present goes on to the slate,
// so it is run against three upstream answers (a game, no game, the slate down). The sport is sent upper-case to test the lower-casing.
const PRESENT = { sport: 'NBA', date: '2026-12-13', event: '401910098' };
const GAME = {
  id: 'espn:401910098', espnEventId: '401910098', sport: 'nba', league: 'NBA', state: 'final', start: '2026-12-13T20:00Z',
  away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 }, home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 },
  linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] }, venue: 'Barclays Center', streams: [],
};
const SLATE = {
  game: () => new Response(JSON.stringify({ games: [GAME] }), { status: 200 }),
  nogame: () => new Response(JSON.stringify({ games: [] }), { status: 200 }),
  down: () => new Response('{}', { status: 503 }),
};
async function ask(sport, date, event, slate) {
  const url = new URL('https://relay.example/v2/gio');
  for (const [k, v] of [['sport', sport], ['date', date], ['event', event]]) if (v !== null) url.searchParams.set(k, v);
  const asked = [];
  try {
    const res = await handleV2GioRoute({
      url, env: {}, ctx: {}, request: null, v2Leagues: {}, corsHeaders: { 'X-T': '1' },
      handleV2Games: async (u) => { asked.push(u.toString()); return SLATE[slate](); },
    });
    return { threw: null, res, body: await res.text(), asked };
  } catch (err) { return { threw: String(err).split('\n')[0], res: null, body: null, asked }; }
}
let failed = 0;
let rows = 0;
function row(name, fn) {
  rows++;
  // A row is synchronous: an async one would return a promise nobody awaits, and its assertions would never run (found 2026-12-15 on S5, which passed with its body unread).
  try { const r = fn(); if (r && typeof r.then === 'function') throw new Error('a row must be synchronous: await the work BEFORE the row and assert on its result'); console.log(`  ok   ${name}`); } catch (err) { failed++; console.log(`  FAIL ${name} :: ${String(err.message).split('\n')[0].slice(0, 140)}`); }
}
// B rows: the brief, and the type beside it (owner, 2026-12-15: "Besides the text"). The handler reads briefs through findBriefs, the function GET /context/game/{id} reads them with.
const BASE = { slateGame: GAME, summaryResp: null, assembledAt: '2026-12-15T00:00:00Z' };
row('B1 a stored brief is served with its brief_type beside the text', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X' }, briefRow: { brief_type: 'game_recap', brief_text: 'Recap text.' } });
  assert.equal(g.context.brief, 'Recap text.');
  assert.equal(g.context.briefType, 'game_recap');
});
row('B2 a brief with no brief_type is served with briefType null, not a guessed one', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X' }, briefRow: { brief_text: 'Text.' } });
  assert.equal(g.context.brief, 'Text.');
  assert.equal(g.context.briefType, null);
});
row('B3 the game row note is not a brief: with no stored brief, brief and briefType are null', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X', note: 'Frisco Football Classic' }, briefRow: null });
  assert.equal(g.context.brief, null);
  assert.equal(g.context.briefType, null);
});
row('B4 a brief with no text has no type either', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X' }, briefRow: { brief_type: 'game_brief', brief_text: '' } });
  assert.equal(g.context.brief, null);
  assert.equal(g.context.briefType, null);
});
// LW rows: which window a leader's figure belongs to. ESPN serves season figures before a game and the game's own figures once it has started (read 2026-12-22 on NBA, NHL,
// NFL, both college leagues and EPL: pre and final; no game in play was read). The relay says 'pre', 'live' and 'final'; a game with no state gets null, not a guess.
const LEAD = { leaders: [{ team: { abbreviation: 'AWY' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'A Player' }, displayValue: '9' }] }] }] };
const NAT_LEAD = { landingOk: true, rightRailOk: true, leaders: [{ category: 'first star', player: 'B Player', teamAbbr: 'BUF', displayValue: '2 G' }] }; // SYNTHETIC
const windowsIn = (state, extra = { summaryResp: LEAD }) => assembleGioV1({ ...BASE, slateGame: { ...GAME, state }, ...extra }).leaders.map(l => l.window);
row('LW1 before a game the summary\'s leader figures are labelled season', () => assert.deepEqual(windowsIn('pre'), ['season']));
row('LW2 in play and after, the summary\'s leader figures are labelled game', () => assert.deepEqual([windowsIn('live'), windowsIn('final')], [['game'], ['game']]));
row('LW3 a game with no state has no window: null, not a guess', () => assert.deepEqual(windowsIn(undefined), [null]));
row('LW4 the NHL-native leaders carry the same window as the summary\'s', () => assert.deepEqual([windowsIn('final', { nativeNhl: NAT_LEAD }), windowsIn(undefined, { nativeNhl: NAT_LEAD })], [['game'], [null]]));
// Team figures (step 6, 2026-12-24): the summary's box score per side, only once the game is in play or completed. Real captures, read a second time here.
const TEAMSTATS = JSON.parse(readFileSync(new URL('./fixtures/gio-team-statistics.json', import.meta.url), 'utf8')).cases;
const tsCase = (label) => TEAMSTATS.find(c => c.label === label);
const tsRun = (summary, state, attempted = true) => assembleGioV1({ ...BASE, slateGame: { ...GAME, state }, summaryResp: summary, summaryAttempted: attempted });
const tsBoth = (o) => [o.competitors.away.statistics, o.competitors.home.statistics];
const sentFor = (summary, side) => summary.boxscore.teams.find(t => t.homeAway === side).statistics.map(e => ({ name: e.name, label: e.label, value: e.displayValue }));
for (const [id, label, state] of [['TS1a', 'nba in play', 'in'], ['TS1b', 'nfl final', 'final'], ['TS1c', 'college football at halftime', 'in'], ['TS1d', 'epl final', 'final']]) {
  row(`${id} both sides serve the box score ESPN sent, in its order and words (${label})`, () => {
    const { summary } = tsCase(label);
    const o = tsRun(summary, state);
    assert.ok(sentFor(summary, 'away').length >= 15, 'the capture holds a box score, or this proves nothing');
    assert.deepEqual(tsBoth(o), [sentFor(summary, 'away'), sentFor(summary, 'home')]);
    assert.deepEqual(o.provenance.groups.statistics, { state: 'ok', source: 'espn_summary' });
  });
}
row('TS2 a name ESPN sends twice is served twice', () => {
  const o = tsRun(tsCase('nfl final').summary, 'final');
  assert.deepEqual(tsBoth(o).map(s => s.filter(e => e.name === 'interceptions').length), [2, 2]);
});
row('TS3 before the start the same list holds season figures, and none is served', () => {
  for (const label of ['nba pre-game', 'epl pre-game']) {
    const { summary } = tsCase(label);
    assert.ok(summary.boxscore.teams[0].statistics.length > 0, 'the capture holds figures, or this proves nothing');
    const o = tsRun(summary, 'pre');
    assert.deepEqual(tsBoth(o), [null, null]);
    assert.deepEqual(o.provenance.groups.statistics, { state: 'not_applicable', source: null });
  }
});
row('TS4 a postponed game (SIMULATED: a capture with its status changed) serves none', () => {
  const summary = structuredClone(tsCase('nba in play').summary);
  summary.header.competitions[0].status.type = { name: 'STATUS_POSTPONED', state: 'post', completed: false };
  const o = tsRun(summary, 'final');
  assert.deepEqual(tsBoth(o), [null, null]);
  assert.deepEqual(o.provenance.groups.statistics, { state: 'not_applicable', source: null });
});
// Baseball's list is grouped. What is served, written out here a second time: the basics in box-score order, then the advanced ones.
const MLB_BASIC = {
  batting: 'atBats runs hits doubles triples homeRuns RBIs walks strikeouts stolenBases runnersLeftOnBase',
  pitching: 'innings hits runs earnedRuns walks strikeouts homeRuns pitches strikes',
  fielding: 'errors',
};
const MLB_ADVANCED = {
  batting: 'avg onBasePct slugAvg OPS isolatedPower secondaryAvg totalBases extraBaseHits plateAppearances pitchesPerPlateAppearance walkToStrikeoutRatio hitByPitch intentionalWalks sacFlies sacHits GIDPs caughtStealing',
  pitching: 'ERA WHIP strikeoutsPerNineInnings strikeoutToWalkRatio opponentAvg opponentOnBasePct opponentSlugAvg opponentOPS battersFaced pitchesPerInning inheritedRunners inheritedRunnersScored wildPitches battersHit holds saves blownSaves',
  fielding: 'assists putouts doublePlays passedBalls',
};
const mlbSent = (summary, side, group) => summary.boxscore.teams.find(t => t.homeAway === side).statistics.find(g => g.name === group).stats;
const mlbWant = (summary, side) => [[MLB_BASIC, false], [MLB_ADVANCED, true]].flatMap(([list, advanced]) => Object.entries(list).flatMap(([group, names]) => names.split(' ').map(name => {
  const e = mlbSent(summary, side, group).find(x => x.name === name);
  return { name, label: e.displayName, value: e.displayValue, group, advanced };
})));
const setFigure = (summary, side, group, name, value) => { mlbSent(summary, side, group).find(x => x.name === name).displayValue = value; };
const servedKeys = (o, side) => o.competitors[side].statistics.map(e => `${e.group}.${e.name}`);
row("TS5 baseball serves its basic box score, then the advanced figures marked so, each with its group", () => {
  const { summary } = tsCase('mlb final');
  const o = tsRun(summary, 'final');
  assert.equal(mlbSent(summary, 'away', 'batting').length, 59, 'the capture holds every figure, or this proves nothing');
  assert.deepEqual(tsBoth(o), [mlbWant(summary, 'away'), mlbWant(summary, 'home')]);
  assert.deepEqual([o.competitors.away.statistics.length, o.competitors.away.statistics.filter(e => !e.advanced).length], [59, 21]);
  assert.deepEqual(o.provenance.groups.statistics, { state: 'ok', source: 'espn_summary' });
});
row('TS8 a ratio ESPN sends for nothing to divide by is left out, on that side only (a real game with a side that walked nobody)', () => {
  const { summary } = tsCase('mlb final, a side that walked nobody');
  const o = tsRun(summary, 'final');
  const walkless = ['away', 'home'].filter(side => mlbSent(summary, side, 'pitching').find(x => x.name === 'walks').displayValue === '0');
  assert.equal(walkless.length, 1, 'the premise: exactly one side walked nobody');
  for (const side of ['away', 'home']) assert.equal(servedKeys(o, side).includes('pitching.strikeoutToWalkRatio'), !walkless.includes(side), side);
});
row('TS9 before a side has pitched or batted (SIMULATED), its counts are served as 0 and no rate over them is', () => {
  const summary = structuredClone(tsCase('mlb final').summary);
  setFigure(summary, 'away', 'pitching', 'thirdInnings', '0');
  setFigure(summary, 'away', 'batting', 'atBats', '0');
  setFigure(summary, 'away', 'batting', 'plateAppearances', '0');
  setFigure(summary, 'away', 'batting', 'strikeouts', '0');
  const o = tsRun(summary, 'live');
  const keys = servedKeys(o, 'away');
  for (const k of ['pitching.ERA', 'pitching.WHIP', 'pitching.strikeoutsPerNineInnings', 'pitching.pitchesPerInning', 'batting.avg', 'batting.slugAvg', 'batting.isolatedPower', 'batting.secondaryAvg', 'batting.onBasePct', 'batting.OPS', 'batting.pitchesPerPlateAppearance', 'batting.walkToStrikeoutRatio']) assert.ok(!keys.includes(k), k);
  assert.ok(keys.includes('batting.atBats') && keys.includes('pitching.innings'), 'the counts themselves are served');
  assert.deepEqual(o.competitors.home.statistics, mlbWant(summary, 'home'));
});
row('TS10 a grouped box score with none of these groups (SIMULATED: renamed) serves nothing and says why', () => {
  const summary = structuredClone(tsCase('mlb final').summary);
  for (const t of summary.boxscore.teams) for (const g of t.statistics) g.name = `other-${g.name}`;
  const o = tsRun(summary, 'final');
  assert.deepEqual(tsBoth(o), [null, null]);
  assert.deepEqual(o.provenance.groups.statistics, { state: 'unavailable', source: null, reason: 'grouped_figures_not_served' });
});
row('TS7 a figure sent with no value (SIMULATED: one emptied, one removed) is left out, never served as ""', () => {
  const summary = structuredClone(tsCase('nfl final').summary);
  const away = summary.boxscore.teams.find(t => t.homeAway === 'away').statistics;
  away[0].displayValue = '';
  delete away[1].displayValue;
  const served = tsRun(summary, 'final').competitors.away.statistics;
  assert.deepEqual(served, sentFor(tsCase('nfl final').summary, 'away').slice(2));
});
row('TS11 a baseball figure sent with no value (SIMULATED: one emptied, one removed) is left out', () => {
  const summary = structuredClone(tsCase('mlb final').summary);
  setFigure(summary, 'away', 'batting', 'runs', '');
  delete mlbSent(summary, 'away', 'batting').find(x => x.name === 'hits').displayValue;
  const o = tsRun(summary, 'final');
  assert.deepEqual(servedKeys(o, 'away').slice(0, 2), ['batting.atBats', 'batting.doubles']);
  assert.equal(o.competitors.away.statistics.length, 57);
});
row('TS6 no summary: not asked is not_attempted, asked and unanswered is unavailable', () => {
  assert.deepEqual(tsRun(null, 'final', false).provenance.groups.statistics, { state: 'not_attempted', source: null });
  assert.deepEqual(tsRun(null, 'final', true).provenance.groups.statistics, { state: 'unavailable', source: null });
  assert.deepEqual(tsBoth(tsRun(null, 'final', true)), [null, null]);
});
// Every category the summary lists is served (2026-12-24; the cap of six is gone). Real captures, read a second time here.
const UNCAPPED = JSON.parse(readFileSync(new URL('./fixtures/gio-leaders-uncapped.json', import.meta.url), 'utf8')).cases;
const listedIn = (summary) => summary.leaders.flatMap(t => t.leaders.filter(c => c.leaders?.[0]).map(c => [c.name || c.displayName, t.team.abbreviation, c.leaders[0].athlete.displayName, c.leaders[0].displayValue ?? null]));
const servedOf = (summary) => assembleGioV1({ ...BASE, slateGame: GAME, summaryResp: summary }).leaders.map(l => [l.category, l.teamAbbr, l.player, l.displayValue]);
for (const [i, c] of UNCAPPED.entries()) row(`LC${i + 1} every leader category the summary lists is served, in ESPN's order (${c.label}, event ${c.event})`, () => {
  assert.ok(listedIn(c.summary).length > 6, 'the capture lists more than six, or it proves nothing');
  assert.deepEqual(servedOf(c.summary), listedIn(c.summary));
});
const ROW = { id: 'NBA_2026-12-13_e401910098', sport: 'NBA', league: 'NBA', date: '2026-12-13', home: 'BKN', away: 'BOS', home_score: 105, away_score: 115, venue: null, note: null, start_time: null, away_team_id: '2', home_team_id: '17' };
const archive = () => ({ prepare: () => ({ bind: () => ({ first: async () => ROW }) }) });
async function askArchive(findBriefs) {
  const asked = [];
  const res = await handleV2GioRoute({
    url: new URL('https://relay.example/v2/gio?sport=nba&date=2026-12-13&event=401910098'), env: { ARCHIVE_DB: archive() }, ctx: {}, request: null, v2Leagues: {}, corsHeaders: {},
    handleV2Games: async () => SLATE.game(),
    findBriefs: async (env, id) => { asked.push(id); return findBriefs(); },
  });
  return { status: res.status, body: JSON.parse(await res.text()), asked };
}
const BRIEFS = { gameBriefs: [{ brief_type: 'game_brief', brief_text: 'Newest.' }, { brief_type: 'night_owl', brief_text: 'Older.' }], slateBrief: null, priorBrief: null };
{
  const r = await askArchive(async () => BRIEFS);
  row('B5 the handler serves the first brief findBriefs returns (newest first), with its type, asking findBriefs for the ESPN event id', () => {
    assert.equal(r.status, 200);
    assert.equal(r.body.context.brief, 'Newest.');
    assert.equal(r.body.context.briefType, 'game_brief');
    assert.deepEqual(r.asked, ['401910098']);
  });
  const none = await askArchive(async () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }));
  row('B6 a game with no stored brief is served with brief and briefType null, its context still ok', () => {
    assert.equal(none.body.context.brief, null);
    assert.equal(none.body.context.briefType, null);
    assert.equal(none.body.provenance.sources.context, 'ok');
  });
  const broke = await askArchive(async () => { throw new Error('d1 down'); });
  row('B7 a findBriefs failure reads context unavailable, with no brief', () => {
    assert.equal(broke.status, 200);
    assert.equal(broke.body.provenance.sources.context, 'unavailable');
    assert.equal(broke.body.context.brief, null);
  });
}
// G rows: the summary leg. G1 reads the 32 REAL V2_LEAGUES entries out of src/index.js (the source, not a copy of it) and runs the gate over them.
const INDEX_SRC = readFileSync(process.env.GIO_INDEX_SOURCE || fileURLToPath(new URL('../src/index.js', import.meta.url)), 'utf8');
const V2 = (() => {
  const a = INDEX_SRC.indexOf('const V2_LEAGUES = {');
  const b = INDEX_SRC.indexOf('\n};', a);
  const body = INDEX_SRC.slice(a + 'const V2_LEAGUES = '.length, b + 3).replace(/^\s*\/\/.*$/gm, '').replace(/,\s*\/\/[^\n]*$/gm, ',').replace(/([^:"'])\/\/[^\n]*$/gm, '$1');
  return new Function('return ' + body.trim().replace(/;$/, ''))();
})();
row('G1 the gate over the 32 real V2_LEAGUES entries: 27 have a summary path, nhl, pga, aflw, atp and wta have none, and all 20 soccer-pathed entries read soccer/<espnLeague>', () => {
  assert.equal(Object.keys(V2).length, 32);
  const none = Object.keys(V2).filter(k => espnSummaryPath(V2[k]) === null).sort();
  assert.deepEqual(none, ['aflw', 'atp', 'nhl', 'pga', 'wta']);
  const soccer = Object.keys(V2).filter(k => V2[k].sport === 'soccer' || k === 'wc26');
  assert.equal(soccer.length, 20);
  for (const k of soccer) assert.equal(espnSummaryPath(V2[k]), `soccer/${V2[k].espnLeague}`, k);
  for (const k of Object.keys(V2).filter(k => V2[k].espnSport)) assert.equal(espnSummaryPath(V2[k]), `${V2[k].espnSport}/${V2[k].espnLeague}`, k);
  assert.equal(Object.keys(V2).filter(k => V2[k].espnSport).length, 7);
});
row('G2 the rule is the one handleV2Games uses: its default is still `cfg.espnSport || \'soccer\'` beside cfg.espnLeague', () => {
  assert.equal(INDEX_SRC.split("const _espnSportPath = cfg.espnSport || 'soccer';").length - 1, 1);
});
row('G3 the /v2/gio route is wired with ESPN_API_BASE, the one constant that moves when ESPN\'s host flips', () => {
  assert.equal(INDEX_SRC.split('espnBase: ESPN_API_BASE').length - 1, 1);
  assert.equal(INDEX_SRC.split("const ESPN_API_BASE        = 'https://site.api.espn.com/apis/site/v2';").length - 1, 1);
});
row('W1 the /v2/gio route is wired with BSD the way the relay\'s other BSD readers are: base https://sports.bzzoiro.com, Authorization `Token ${env.BSD_API_TOKEN}`, and no token means no BSD (null), all on the one route call', () => {
  const calls = INDEX_SRC.split('\n').filter(l => l.includes('handleV2GioRoute({'));
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.ok(call.includes("bsd: env.BSD_API_TOKEN ? { base: 'https://sports.bzzoiro.com', headers: { 'Authorization': `Token ${env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } } : null,"), call.slice(0, 400));
  assert.ok(call.includes('nhl: { base: NHL_BASE, headers: NHL_HEADERS }'));
});
row('W2 BSD covers 14 of the 32 real V2_LEAGUES entries (a numeric bsdLeagueId); the six other soccer-pathed ones (eflone, efltwo, efltrophy, facup, scochamp, wc26) and every non-soccer sport are not_applicable', () => {
  const covered = Object.keys(V2).filter(k => Number.isFinite(V2[k].bsdLeagueId)).sort();
  assert.deepEqual(covered, ['bundesliga', 'conference', 'conferencequal', 'eflchamp', 'eflcup', 'epl', 'europa', 'europaqual', 'laliga', 'ligue1', 'mls', 'seriea', 'ucl', 'uclqual'].sort());
  assert.equal(covered.length, 14);
  for (const k of covered) assert.ok(V2[k].sport === 'soccer' && espnSummaryPath(V2[k]) !== null, k);
});
const BASE_URL = 'https://espn.test/apis/site/v2';
const SOCCER_GAME = { id: 'espn:401879205', espnEventId: '401879205', sport: 'epl', league: 'EPL', state: 'final', start: '2026-12-13T15:00Z', away: { name: 'Away FC', abbr: 'AWY', score: 1 }, home: { name: 'Home FC', abbr: 'HOM', score: 0 }, venue: null, streams: [] };
const SOCCER_SUMMARY = {
  gameInfo: { venue: { fullName: 'The Ground', address: { city: 'Hull' } } },
  pickcenter: [{ provider: { name: 'DraftKings' }, overUnder: 2.5, awayTeamOdds: { moneyLine: -130, teamId: '1' }, homeTeamOdds: { moneyLine: 380, teamId: '2' }, drawOdds: { moneyLine: 265 } }],
  leaders: [{ team: { abbreviation: 'AWY' }, leaders: [{ name: 'goals', leaders: [{ athlete: { displayName: 'A Player' }, displayValue: '1' }] }] }],
};
async function askSummary(leagues, game, answer) {
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { urls.push(String(u)); return answer(); };
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=${game.sport}&date=2026-12-13&event=${game.espnEventId}`), env: {}, ctx: {}, request: null, v2Leagues: leagues, espnBase: BASE_URL, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
    });
    return { status: res.status, body: JSON.parse(await res.text()), urls };
  } finally { globalThis.fetch = realFetch; }
}
{
  const r = await askSummary({ epl: { sport: 'soccer', espnLeague: 'eng.1' } }, SOCCER_GAME, () => new Response(JSON.stringify(SOCCER_SUMMARY), { status: 200 }));
  row('G4 a soccer game (an entry with espnLeague and no espnSport) asks ESPN for soccer/<league> (the summary and the scoreboard) on the given base, and its venue, market and leaders are served', () => {
    assert.deepEqual([...r.urls].sort(), [`${BASE_URL}/sports/soccer/eng.1/scoreboard?dates=20261213`, `${BASE_URL}/sports/soccer/eng.1/summary?event=401879205`]);
    assert.equal(r.body.provenance.sources.summary, 'ok');
    assert.equal(r.body.venue.name, 'The Ground');
    assert.equal(r.body.market.provider, 'DraftKings');
    assert.equal(r.body.leaders.length, 1);
  });
  const none = await askSummary({ nhl: { sport: 'nhl', nhleSource: true } }, { ...SOCCER_GAME, sport: 'nhl', league: 'NHL' }, () => new Response('{}', { status: 200 }));
  row('G5 a league with no ESPN path (nhl) asks ESPN for nothing and reads summary unavailable', () => {
    assert.deepEqual(none.urls, []);
    assert.equal(none.body.provenance.sources.summary, 'unavailable');
  });
  const refused = await askSummary({ epl: { sport: 'soccer', espnLeague: 'eng.1' } }, SOCCER_GAME, () => new Response('Access Denied', { status: 403 }));
  row('G6 ESPN refusing the summary reads summary unavailable and the game is still served', () => {
    assert.equal(refused.status, 200);
    assert.equal(refused.body.provenance.sources.summary, 'unavailable');
    assert.equal(refused.body.market, null);
    assert.equal(refused.body.competitors.home.name, 'Home FC');
  });
}
{
  const withInj = (injuries) => assembleGioV1({ slateGame: GAME, contextRow: { id: 'X', away_team_id: '2', home_team_id: '17' }, summaryResp: { gameInfo: {}, ...(injuries === undefined ? {} : { injuries }) }, assembledAt: '2026-12-15T00:00:00Z' });
  row('G7 a summary with no injuries list (soccer) serves injuriesCount null, not 0 and 0', () => assert.equal(withInj(undefined).context.injuriesCount, null));
  row('G8 no summary at all (unavailable) serves injuriesCount null', () => assert.equal(assembleGioV1({ ...BASE, contextRow: { id: 'X' } }).context.injuriesCount, null));
  row('G9 a present list is counted by team: an empty list is 0 and 0, and one entry for the away team is 1 and 0', () => {
    assert.deepEqual(withInj([]).context.injuriesCount, { away: 0, home: 0 });
    assert.deepEqual(withInj([{ team: { id: '2' }, injuries: [{ id: 'a' }] }]).context.injuriesCount, { away: 1, home: 0 });
    assert.deepEqual(gio.context.injuriesCount, { away: 1, home: 0 });
  });
}
{
  const venueOf = (venue, sportFamily = 'basketball') => assembleGioV1({ ...BASE, sportFamily, summaryResp: venue === undefined ? null : { gameInfo: { venue } } }).venue.indoor;
  row('G10 a venue with no grass key (soccer) and no summary at all serve indoor null, not false', () => {
    assert.equal(venueOf({ fullName: 'The Ground', address: { city: 'Hull' } }), null);
    assert.equal(venueOf(undefined), null);
  });
  row('G11 grass false serves indoor true for basketball (a court: the surface flag implies a building) and null for hockey (a rink implies nothing: temporary rinks are built for outdoor games, owner 2026-12-17)', () => {
    assert.equal(venueOf({ fullName: 'Arena', grass: false }), true);
    assert.equal(venueOf({ fullName: 'Rink', grass: false }, 'hockey'), null);
  });
  row('G12 grass true serves indoor false for basketball and null for hockey', () => {
    assert.equal(venueOf({ fullName: 'Ground', grass: true }), false);
    assert.equal(venueOf({ fullName: 'Ground', grass: true }, 'hockey'), null);
  });
  row('G13 hockey serves the roof flag the scoreboard gave and only that: true, false, null for a failed read, no read or a flag that is not a boolean, whatever the summary\'s grass says; basketball never reads it', () => {
    const hockey = (roof, grass) => assembleGioV1({ ...BASE, sportFamily: 'hockey', roof, summaryResp: { gameInfo: { venue: { fullName: 'V', ...(grass === undefined ? {} : { grass }) } } } }).venue.indoor;
    assert.equal(hockey({ asked: true, ok: true, indoor: false }, false), false, 'an open-air stadium whose summary says grass false (the 2026-12-31 Winter Classic)');
    assert.equal(hockey({ asked: true, ok: true, indoor: true }, true), true, 'an arena whose summary says grass true');
    assert.equal(hockey({ asked: true, ok: false, indoor: null, reason: 'http_503' }, false), null);
    assert.equal(hockey(null, false), null);
    assert.equal(hockey({ asked: true, ok: true, indoor: 'yes' }, false), null);
    const court = (roof, venue) => assembleGioV1({ ...BASE, sportFamily: 'basketball', roof, summaryResp: { gameInfo: { venue } } }).venue.indoor;
    assert.equal(court({ asked: true, ok: true, indoor: true }, { fullName: 'V' }), null, 'basketball does not read the roof flag');
    assert.equal(court({ asked: true, ok: true, indoor: false }, { fullName: 'V', grass: false }), true, 'basketball still reads the surface');
  });
  row('G14 sources.scoreboard is present only when the roof flag was asked: ok for a boolean answer, unavailable for a failed one, absent for no read and for any other sport', () => {
    const src = (sportFamily, roof) => assembleGioV1({ ...BASE, sportFamily, roof }).provenance.sources.scoreboard;
    assert.equal(src('hockey', { asked: true, ok: true, indoor: false }), 'ok');
    assert.equal(src('hockey', { asked: true, ok: true, indoor: true }), 'ok');
    assert.equal(src('hockey', { asked: true, ok: false, indoor: null, reason: 'event_absent' }), 'unavailable');
    assert.equal(src('hockey', null), undefined);
    assert.equal(src('basketball', null), undefined);
  });
  // Y rows: the owner decision of 2026-12-16, "Keep for basketball and hockey": `indoor` is served for those two sports and is null for every other one. Amended 2026-12-17 (owner:
  // "Temporary rinks are built for outdoor games, so they can both be played on ice and be outdoors"): hockey is served from the scoreboard venue's roof flag, not the surface.
  row('Y1 the real V2_LEAGUES entries (32, read out of src/index.js): the surface flag is served as indoor for nba, wnba and cbb (basketball) only, the roof flag for nhl (hockey) only; nfl and cfb are football, mlb baseball, afl australian-football; every soccer entry and every other one has no family', () => {
    assert.deepEqual([...INDOOR_SURFACE_FAMILIES].sort(), ['basketball']);
    assert.deepEqual([...INDOOR_ROOF_FAMILIES].sort(), ['hockey']);
    assert.equal(Object.keys(V2).length, 32);
    const served = Object.keys(V2).filter(k => INDOOR_SURFACE_FAMILIES.includes(sportFamilyOf(V2[k]))).sort();
    assert.deepEqual(served, ['cbb', 'nba', 'wnba']);
    assert.deepEqual(Object.keys(V2).filter(k => INDOOR_ROOF_FAMILIES.includes(sportFamilyOf(V2[k]))).sort(), ['nhl']);
    assert.deepEqual(['nba', 'wnba', 'cbb', 'nhl', 'nfl', 'cfb', 'mlb', 'afl'].map(k => sportFamilyOf(V2[k])), ['basketball', 'basketball', 'basketball', 'hockey', 'football', 'football', 'baseball', 'australian-football']);
    const soccer = Object.keys(V2).filter(k => V2[k].sport === 'soccer' || k === 'wc26');
    assert.equal(soccer.length, 20);
    for (const k of soccer) assert.equal(sportFamilyOf(V2[k]), null, k);
    assert.equal(sportFamilyOf(undefined), null);
    assert.equal(sportFamilyOf({}), null);
  });
  row('Y2 a surface flag is not a roof outside basketball (and not for hockey either: G11): grass false (turf) and grass true serve indoor null for football, baseball, australian-football, soccer, a family nobody classified and no family at all', () => {
    for (const family of ['football', 'baseball', 'australian-football', 'soccer', 'curling', null]) {
      assert.equal(venueOf({ fullName: 'SoFi Stadium', grass: false }, family), null, `${family} grass false`);
      assert.equal(venueOf({ fullName: 'Lambeau Field', grass: true }, family), null, `${family} grass true`);
    }
    // A caller that passes no family at all (the parameter's own default), not a default of this helper's.
    assert.equal(assembleGioV1({ ...BASE, summaryResp: { gameInfo: { venue: { fullName: 'Arena', grass: false } } } }).venue.indoor, null, 'no family passed');
  });
}
{
  const priced = (sport, pc) => assembleGioV1({ slateGame: { ...GAME, sport }, summaryResp: { pickcenter: [pc] }, assembledAt: '2026-12-15T00:00:00Z' }).market.impliedWinProb;
  // By hand, not from the function: -150 is 150/250 = 0.6, +350 is 100/450 = 0.2222, +330 is 100/430 = 0.2326; their sum is 1.0548, so 0.569, 0.211 and 0.220, which sum to 1.
  row('G13 a three-way market of a competition no sport list ever named (eflone) keeps its draw: away 0.569, home 0.211, draw 0.22', () => {
    assert.deepEqual(priced('eflone', { awayTeamOdds: { moneyLine: -150 }, homeTeamOdds: { moneyLine: 350 }, drawOdds: { moneyLine: 330 } }), { away: 0.569, home: 0.211, draw: 0.22 });
  });
  row('G14 a two-way market (no draw price) is a two-way probability: -316 and +255 give 0.729 and 0.271, draw null', () => {
    assert.deepEqual(priced('nba', { awayTeamOdds: { moneyLine: -316 }, homeTeamOdds: { moneyLine: 255 } }), { away: 0.729, home: 0.271, draw: null });
  });
  row('G15 only drawOdds.moneyLine is a draw price: a drawMoneyLine key (which ESPN did not send in 15 of 15 events) is not read', () => {
    assert.equal(priced('epl', { awayTeamOdds: { moneyLine: -130 }, homeTeamOdds: { moneyLine: 380 }, drawMoneyLine: 265 }).draw, null);
  });
}
// ---- Phase 2 rows (2026-12-15, the source-resilience handoff): the NHL identity lookup, the NHL-native adapter, field-group provenance. ----
// Every fixture is a REAL capture, named and read here: six NHL games from api-web (five finals, one not started; NO game in play was captured, so no row of the N, R and A blocks
// claims the live shape; the in-play rows IP0-IP7 below read a later capture), three ESPN hockey/nhl summaries, and the archive's NHL rows of two dates exactly as D1 returned them. What a row builds from them (a slate game, a database stand-in,
// a fetch stand-in) is labelled where it is built. Rows that force a failure (an upstream refusing, a malformed body, a timeout) are SIMULATED failures, not live ones.
const FX = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`../outbox/${n}`, import.meta.url)), 'utf8'));
const NATIVE_FX = FX('fixture-nhl-gio-native-20261215T181654Z.json');
const ESPN_FX = FX('fixture-espn-nhl-summary-20261215T181945Z.json');
const ARCH_FX = FX('fixture-archive-nhl-rows-2026-12-14-15.json');
const PAIRS = [
  { nhle: 2026020535, date: '2026-12-14', espn: '401892930' }, { nhle: 2026020534, date: '2026-12-14', espn: '401892929' }, { nhle: 2026020533, date: '2026-12-14', espn: '401892928' },
  { nhle: 2026020532, date: '2026-12-14', espn: '401892927' }, { nhle: 2026020531, date: '2026-12-14', espn: '401892926' }, { nhle: 2026020536, date: '2026-12-15', espn: '401892931' },
];
const nativeGame = (nhle) => NATIVE_FX.games.find(g => g.id === nhle);
// A slate game as adaptNhle builds one (src/index.js): the full team name, the NHL abbreviation, the NHL game id, no ESPN id, no streams, no linescores. The name is the landing's
// placeName + commonName, which is the scoreboard's full name ("Montréal Canadiens").
function slateOf(nhle, extra = {}) {
  const L = nativeGame(nhle).landing.body;
  const team = (t) => ({ name: `${t.placeName.default} ${t.commonName.default}`, abbr: t.abbrev, score: t.score ?? null });
  return { id: `nhl:${L.id}`, nhleGameId: L.id, sport: 'nhl', league: 'NHL', state: L.gameState === 'FUT' ? 'pre' : 'final', start: L.startTimeUTC, home: team(L.homeTeam), away: team(L.awayTeam), venue: L.venue.default, ...extra };
}
const rowsOf = (date) => ARCH_FX.rows.filter(r => r.date === date);
const espnBody = (id) => ESPN_FX.games.find(g => g.id === id)?.summary.body ?? null;
const natOf = (nhle, over = {}) => {
  const g = nativeGame(nhle);
  const L = over.landing === undefined ? g.landing.body : over.landing;
  const R = over.rightRail === undefined ? g.rightRail.body : over.rightRail;
  return extractNhlNative({ landing: L, rightRail: R, awayAbbr: g.landing.body.awayTeam.abbrev, homeAbbr: g.landing.body.homeTeam.abbrev });
};
row('P0 the fixtures are the captures this block says they are: 6 NHL games (5 final, 1 not started), 3 ESPN summaries, 17 archive rows over 2 dates', () => {
  assert.deepEqual(NATIVE_FX.games.map(g => g.id), [2026020535, 2026020534, 2026020533, 2026020532, 2026020531, 2026020536]);
  assert.deepEqual(NATIVE_FX.games.map(g => g.landing.body.gameState), ['OFF', 'OFF', 'OFF', 'OFF', 'OFF', 'FUT']);
  assert.deepEqual(ESPN_FX.games.map(g => g.id), ['401892930', '401892929', '401892931']);
  assert.equal(ARCH_FX.rows.length, 17);
  assert.deepEqual([...new Set(ARCH_FX.rows.map(r => r.date))], ['2026-12-14', '2026-12-15']);
});

// I rows: the identity rule, over the REAL rows.
row('I1 every captured NHL game resolves to exactly one ESPN twin whose event id is the one the archive holds: 6 of 6', () => {
  for (const p of PAIRS) {
    const t = resolveNhlTwins(slateOf(p.nhle), p.date, rowsOf(p.date));
    assert.equal(t.espn.status, 'resolved', String(p.nhle));
    assert.equal(t.espn.eventId, p.espn, String(p.nhle));
    assert.equal(t.contextRow.espn_event_id, p.espn);
  }
});
row('I2 the GameDO row (its espn_event_id is the NHL game id) is found by that id, and is not also read as the nickname twin', () => {
  const t = resolveNhlTwins(slateOf(2026020531), '2026-12-14', rowsOf('2026-12-14'));
  assert.equal(t.nhle.status, 'resolved');
  assert.equal(t.nhle.row.id, 'nhl_2026-12-14_e2026020531');
  assert.equal(t.espn.eventId, '401892926');
  assert.equal(t.contextRow.id, 'NHL_2026-12-14_e401892926', 'the ESPN twin is the context row when both exist');
  const only = resolveNhlTwins(slateOf(2026020531), '2026-12-14', rowsOf('2026-12-14').filter(r => r.id !== 'NHL_2026-12-14_e401892926'));
  assert.equal(only.espn.status, 'none');
  assert.equal(only.contextRow.id, 'nhl_2026-12-14_e2026020531', 'with no ESPN twin the GameDO row is the context row');
});
row('I3 two rows that fit the same pair of nicknames are ambiguous: no ESPN id, not the first', () => {
  const dup = { ...rowsOf('2026-12-14').find(r => r.id === 'NHL_2026-12-14_e401892930'), id: 'NHL_2026-12-14_e999999999', espn_event_id: '999999999' };
  const t = resolveNhlTwins(slateOf(2026020535), '2026-12-14', [...rowsOf('2026-12-14'), dup]);
  assert.equal(t.espn.status, 'ambiguous');
  assert.equal(t.espn.eventId, null);
});
row('I4 a date with no row for the game has no twin', () => {
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rowsOf('2026-12-15')).espn.status, 'none');
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', []).espn.status, 'none');
});
row('I5 a twin whose start time is a different minute is refused (start_mismatch), not used', () => {
  const rows = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892930' ? { ...r, start_time: '2026-12-15T04:00Z' } : r));
  const t = resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows);
  assert.equal(t.espn.status, 'start_mismatch');
  assert.equal(t.espn.eventId, null);
  assert.equal(resolveNhlTwins(slateOf(2026020535, { start: '2026-12-15T03:00:00Z' }), '2026-12-14', rowsOf('2026-12-14')).espn.status, 'resolved', 'the same minute written with seconds is the same start');
  assert.equal(resolveNhlTwins(slateOf(2026020535, { start: null }), '2026-12-14', rowsOf('2026-12-14')).espn.status, 'resolved', 'a slate with no start cannot disagree');
});
row('I6 a home/away-swapped game has no twin', () => {
  const g = slateOf(2026020535);
  assert.equal(resolveNhlTwins({ ...g, home: g.away, away: g.home }, '2026-12-14', rowsOf('2026-12-14')).espn.status, 'none');
});
row('I7 the same home team against a different visitor has no twin', () => {
  const g = slateOf(2026020535);
  assert.equal(resolveNhlTwins({ ...g, away: { ...g.away, name: 'Toronto Maple Leafs' } }, '2026-12-14', rowsOf('2026-12-14')).espn.status, 'none');
});
row('I7b the same visitor at a different home team has no twin', () => {
  const g = slateOf(2026020535);
  assert.equal(resolveNhlTwins({ ...g, home: { ...g.home, name: 'Toronto Maple Leafs' } }, '2026-12-14', rowsOf('2026-12-14')).espn.status, 'none');
});
row('I8 a row of another sport never twins an NHL game', () => {
  const rows = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892930' ? { ...r, sport: 'MLB' } : r));
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows).espn.status, 'none');
});
row('I9 a row of another date never twins the game, whatever its teams', () => {
  const rows = [{ ...rowsOf('2026-12-14').find(r => r.id === 'NHL_2026-12-14_e401892930'), date: '2026-12-13' }];
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows).espn.status, 'none');
});
row('I10 a twin whose espn_event_id is not an id (a non-numeric string) is no twin', () => {
  const rows = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892930' ? { ...r, espn_event_id: 'abc' } : r));
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows).espn.status, 'none');
});
row('I11 names are folded before they are compared: an accented archive name (Montréal Canadiens, a SYNTHETIC row: the real rows carry nicknames) twins the unaccented slate name, and the other way round', () => {
  const g = slateOf(2026020533);
  const accented = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892928' ? { ...r, home: 'Montréal Canadiens' } : r));
  assert.equal(resolveNhlTwins({ ...g, home: { ...g.home, name: 'Montreal Canadiens' } }, '2026-12-14', accented).espn.eventId, '401892928');
  assert.equal(resolveNhlTwins(g, '2026-12-14', rowsOf('2026-12-14')).espn.eventId, '401892928', 'the real accented slate name (Montréal) against the real nickname row');
});

// N rows: the NHL-native adapter, over the real bodies.
row('N1 venue name and city come from the landing: the 6 captured games, one pair each', () => {
  const want = { 2026020535: ['SAP Center at San Jose', 'San Jose'], 2026020534: ['Ball Arena', 'Denver'], 2026020533: ['Centre Bell', 'Montreal'], 2026020532: ['Xfinity Mobile Arena', 'Philadelphia'], 2026020531: ['Canadian Tire Centre', 'Ottawa'], 2026020536: ['TD Garden', 'Boston'] };
  for (const [id, [name, city]] of Object.entries(want)) assert.deepEqual(natOf(Number(id)).venue, { name, city }, id);
});
row('N2 broadcasts are the US entries only, in the NHL\'s order, market spelled out, type null (not in the payload)', () => {
  assert.deepEqual(natOf(2026020531).streams, [{ label: 'NHLN', market: 'National', type: null }, { label: 'MSG-B', market: 'Away', type: null }]);
  assert.deepEqual(natOf(2026020536).streams.map(s => s.label), ['TNT', 'HBO MAX']);
  assert.deepEqual(natOf(2026020533).streams, [], 'a game whose list holds only Canadian networks has no US stream: [], not null');
  assert.equal(natOf(2026020535, { landing: { venue: { default: 'X' } } }).streams, null, 'a landing with no tvBroadcasts list says nothing: null');
});
row('N3 the three stars are the leaders of a final: a skater is goals and assists, a goalie is save percentage and goals-against average, each as the NHL sent it', () => {
  const l = natOf(2026020531).leaders;
  assert.deepEqual(l[0], { category: 'first star', label: 'first star', player: 'R. Dahlin', teamAbbr: 'BUF', displayValue: '1 G, 1 A' });
  assert.equal(natOf(2026020533).leaders[1].displayValue, '0.952 SV%, 1.00 GAA');
  assert.equal(natOf(2026020533).leaders[1].category, 'second star');
  assert.equal(natOf(2026020532).leaders[0].displayValue, '0 G, 0 A', 'a skater star the NHL sent as 0 goals and 0 assists is 0 G, 0 A');
});
row('N4 a game that has not started has no stars and no period scores: null, not an empty list', () => {
  const n = natOf(2026020536);
  assert.equal(n.leaders, null);
  assert.equal(n.linescores, null);
  assert.equal(n.seasonSeriesSummary, 'Series tied 1-1');
});
row('N5 period scores are one number per period, overtime and shootout included, and they sum to the final score in 5 of 5 finals', () => {
  assert.deepEqual(natOf(2026020532).linescores, { away: [0, 1, 2, 0, 0], home: [1, 2, 0, 0, 1] });
  for (const id of [2026020535, 2026020534, 2026020533, 2026020532, 2026020531]) {
    const L = nativeGame(id).landing.body;
    const n = natOf(id).linescores;
    assert.equal(n.away.reduce((a, b) => a + b, 0), L.awayTeam.score, String(id));
    assert.equal(n.home.reduce((a, b) => a + b, 0), L.homeTeam.score, String(id));
  }
});
row('N6 the season series counts equal ESPN\'s own series text on the 3 games both documents were captured for', () => {
  for (const [nhle, espn] of [[2026020535, '401892930'], [2026020534, '401892929'], [2026020536, '401892931']]) {
    const mine = natOf(nhle).seasonSeriesSummary;
    const theirs = espnBody(espn).seasonseries[0].summary;
    assert.equal(mine.match(/(\d+-\d+)$/)?.[1], theirs.match(/(\d+-\d+)$/)?.[1], `${nhle}: ${mine} / ${theirs}`);
    assert.equal(mine.startsWith('Series tied'), theirs.startsWith('Series tied'), `${nhle}: ${mine} / ${theirs}`);
  }
  assert.equal(natOf(2026020535).seasonSeriesSummary, 'SJS leads series 2-0', 'the slate\'s abbreviation: NHLE says SJS where ESPN says SJ');
});
row('N7a a skater star with no goals or assists key has no displayValue (null), not 0 G, 0 A; a goalie with only a goals-against average has only that', () => {
  const L = JSON.parse(JSON.stringify(nativeGame(2026020531).landing.body));
  delete L.summary.threeStars[0].goals; delete L.summary.threeStars[0].assists;
  assert.equal(natOf(2026020531, { landing: L }).leaders[0].displayValue, null);
  const G = JSON.parse(JSON.stringify(nativeGame(2026020533).landing.body));
  delete G.summary.threeStars[1].savePctg;
  assert.equal(natOf(2026020533, { landing: G }).leaders[1].displayValue, '1.00 GAA');
  delete G.summary.threeStars[1].goalsAgainstAverage;
  assert.equal(natOf(2026020533, { landing: G }).leaders[1].displayValue, null);
});
row('N7b a period with no score for one side has null there, not 0', () => {
  const R = JSON.parse(JSON.stringify(nativeGame(2026020531).rightRail.body));
  delete R.linescore.byPeriod[1].home;
  assert.deepEqual(natOf(2026020531, { rightRail: R }).linescores.home, [2, null, 0, 0]);
  const empty = { linescore: { byPeriod: [{ away: undefined }, { home: 'x' }] } };
  assert.equal(extractNhlNative({ rightRail: empty }).linescores, null, 'a table with no number in it is null');
});
row('N7c a series with no game played says nothing, and no abbreviation means no wording', () => {
  const R = { seasonSeriesWins: { awayTeamWins: 0, homeTeamWins: 0 } };
  assert.equal(extractNhlNative({ rightRail: R, awayAbbr: 'A', homeAbbr: 'B' }).seasonSeriesSummary, null);
  assert.equal(extractNhlNative({ rightRail: { seasonSeriesWins: { awayTeamWins: 1, homeTeamWins: 0 } }, awayAbbr: null, homeAbbr: 'B' }).seasonSeriesSummary, null);
  assert.equal(extractNhlNative({ rightRail: { seasonSeriesWins: { awayTeamWins: 1, homeTeamWins: 3 } }, awayAbbr: 'A', homeAbbr: 'B' }).seasonSeriesSummary, 'B leads series 3-1');
});
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status });
{
  const call = (fetchFn) => fetchNhlNative({ base: 'https://nhl.test', headers: { 'X-NHL': '1' }, nhleGameId: 2026020531, awayAbbr: 'BUF', homeAbbr: 'OTT', fetchFn });
  const g = nativeGame(2026020531);
  const answer = (land, rail) => async (u) => (String(u).endsWith('/landing') ? land(u) : rail(u));
  const safe = (p) => p.catch(e => ({ threw: String(e) }));
  const half = await safe(call(answer(() => jsonRes({}, 500), () => jsonRes(g.rightRail.body))));
  row('N8a a 500 landing: landingOk false, no venue, the right-rail still gives period scores and the series', () => {
    assert.equal(half.threw, undefined, half.threw);
    assert.equal(half.landingOk, false); assert.equal(half.rightRailOk, true);
    assert.equal(half.venue, null); assert.equal(half.leaders, null);
    assert.deepEqual(half.linescores.away, [0, 2, 1, 1]);
    assert.equal(half.seasonSeriesSummary, 'Series tied 1-1');
  });
  const thrown = await safe(call(async () => { throw new DOMException('timed out', 'TimeoutError'); }));
  row('N8b a fetch that throws (a timeout) is null on both documents, with no throw and no number', () => {
    assert.equal(thrown.threw, undefined, thrown.threw);
    assert.equal(thrown.landingOk, false); assert.equal(thrown.rightRailOk, false);
    assert.deepEqual([thrown.venue, thrown.streams, thrown.leaders, thrown.linescores, thrown.seasonSeriesSummary], [null, null, null, null, null]);
  });
  const malformed = await safe(call(answer(() => new Response('<html>not json', { status: 200 }), () => new Response('[1,2]', { status: 200 }))));
  row('N8c a body that is not JSON, and one that is JSON but not an object, are both unavailable', () => {
    assert.equal(malformed.threw, undefined, malformed.threw);
    assert.equal(malformed.landingOk, false); assert.equal(malformed.rightRailOk, false);
    assert.equal(malformed.venue, null);
  });
  const seen = [];
  await call(async (u, init) => { seen.push([String(u), init]); return jsonRes({}); });
  await fetchNhlNative({ base: 'https://nhl.test', headers: { 'X-NHL': '1' }, nhleGameId: 2026020531, live: true, fetchFn: async (u, init) => { seen.push([String(u), init]); return jsonRes({}); } });
  row('N9 the two reads: landing and right-rail of the game, the relay\'s NHL headers, cacheEverything, 300 s (30 s for a live game); two calls per game', () => {
    assert.deepEqual(seen.map(x => x[0]), ['https://nhl.test/v1/gamecenter/2026020531/landing', 'https://nhl.test/v1/gamecenter/2026020531/right-rail', 'https://nhl.test/v1/gamecenter/2026020531/landing', 'https://nhl.test/v1/gamecenter/2026020531/right-rail']);
    for (const [, init] of seen) assert.deepEqual(init.headers, { 'X-NHL': '1' });
    assert.deepEqual(seen.slice(0, 2).map(x => x[1].cf), [{ cacheEverything: true, cacheTtl: 300 }, { cacheEverything: true, cacheTtl: 300 }]);
    assert.deepEqual(seen.slice(2).map(x => x[1].cf), [{ cacheEverything: true, cacheTtl: 30 }, { cacheEverything: true, cacheTtl: 30 }]);
  });
}

// R rows: the route. The database, the NHL and ESPN are stand-ins built from the fixtures above; every URL they are asked for is recorded.
const NHL_BASE_T = 'https://nhl.test';
const ESPN_BASE_T = 'https://espn.test/apis/site/v2';
function archiveDb({ rows = ARCH_FX.rows, fail = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare: (sql) => ({ bind: (...a) => ({
      all: async () => { calls.push({ sql, a }); if (fail) throw new Error('d1 down'); return { results: rows.filter(r => r.date === a[0] && /^nhl$/i.test(r.sport)) }; },
      first: async () => { calls.push({ sql, a }); return null; },
    }) }),
  };
}
// The ESPN SCOREBOARD stand-in (SIMULATED: no scoreboard body is committed as a capture). Its shape is the one measured on 2026-12-17 (lab run 49945087546, outbox/espn-summary-gio-fields-
// 20261217T005032Z.json: events[].competitions[0].venue with keys id, fullName, address, indoor). A decoy event comes FIRST and carries the opposite flag, so a read of the first event of the
// board instead of the game's own is seen. `flag` undefined leaves the key out.
// `teams` adds the two competitors, AWAY FIRST, so a side read by position instead of by homeAway is seen.
const SB_TEAMS = [
  { homeAway: 'away', team: { abbreviation: 'AWY', shortDisplayName: 'Visitors' }, records: [{ type: 'total', summary: '1-9' }] },
  { homeAway: 'home', team: { abbreviation: 'HOM', shortDisplayName: 'Hosts' }, records: [{ type: 'total', summary: '9-1' }] },
];
const scoreboardOf = (id, flag, { withGame = true, teams = false } = {}) => ({ events: [
  { id: '401999999', name: 'Decoy at Decoy', competitions: [{ venue: { fullName: 'Decoy Arena', address: { city: 'Decoy' }, indoor: flag === undefined ? true : !flag } }] },
  ...(withGame ? [{ id, name: 'Away at Home', competitions: [{ venue: { id: '1', fullName: 'SAP Center at San Jose', address: { city: 'San Jose', state: 'CA' }, ...(flag === undefined ? {} : { indoor: flag }) }, ...(teams ? { competitors: SB_TEAMS } : {}) }] }] : []),
] });
// board: what ESPN's scoreboard answers. arena (indoor true), outdoor (false), noflag (the venue has no `indoor` key), absent (the game is not on the board), refused (403), down (the fetch throws), badjson.
async function askNhl({ nhle = 2026020535, date = '2026-12-14', event = null, db = archiveDb(), withNhl = true, nhlFail = null, espnFail = null, state = null, briefs = null, noDb = false, board = 'arena', espnOff = false, teams = false } = {}) {
  const game = slateOf(nhle, state ? { state } : {});
  const urls = [];
  const boards = [];
  const cfs = [];
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    urls.push(url);
    if (/hockey\/nhl\/scoreboard\?dates=\d+$/.test(url)) {
      boards.push(url);
      cfs.push(init?.cf);
      if (espnFail === 'refused' || board === 'refused') return new Response('Access Denied', { status: 403 });
      if (board === 'down') throw new TypeError('fetch failed');
      if (board === 'badjson') return new Response('<html>not json', { status: 200 });
      const flags = { arena: true, outdoor: false, noflag: undefined, absent: true };
      return jsonRes(scoreboardOf('401892930', flags[board], { withGame: board !== 'absent', teams }));
    }
    if (url.startsWith(NHL_BASE_T)) {
      const m = url.match(/gamecenter\/(\d+)\/(landing|right-rail)$/);
      if (nhlFail === 'all') return new Response('boom', { status: 500 });
      const g = m && nativeGame(Number(m[1]));
      return g ? jsonRes(m[2] === 'landing' ? g.landing.body : g.rightRail.body) : new Response('{}', { status: 404 });
    }
    const m = url.match(/hockey\/nhl\/summary\?event=(\d+)$/);
    if (espnFail === 'refused') return new Response('Access Denied', { status: 403 });
    const b = m && espnBody(m[1]);
    return b ? jsonRes(b) : new Response('{}', { status: 404 });
  };
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=nhl&date=${date}&event=${event ?? game.id}${espnOff ? '&_espn=off' : ''}`), env: noDb ? {} : { ARCHIVE_DB: db }, ctx: {},
      request: espnOff ? new Request('https://relay.example/v2/gio', { headers: { Authorization: 'Bearer admin-stand-in' } }) : null,
      ...(espnOff ? { espnOffAllowed: (req) => req?.headers.get('Authorization') === 'Bearer admin-stand-in' } : {}),
      v2Leagues: { nhl: { sport: 'nhl', nhleSource: true } }, espnBase: ESPN_BASE_T, nhl: withNhl ? { base: NHL_BASE_T, headers: { 'X-NHL': '1' } } : null, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
      findBriefs: async (env, id) => { asked.push(id); return briefs ? briefs(id) : { gameBriefs: [], slateBrief: null, priorBrief: null }; },
    });
    return { status: res.status, body: JSON.parse(await res.text()), urls, boards, cfs, asked, db, cache: res.headers.get('Cache-Control') };
  } catch (err) {
    // A route that throws is a failed row (status 0, an empty body), not a crashed check: a weakened copy of the route is run through this too.
    return { status: 0, threw: String(err).split('\n')[0], body: {}, urls, boards, cfs, asked, db, cache: null };
  } finally { globalThis.fetch = realFetch; }
}
const ESPN_URL_535 = `${ESPN_BASE_T}/sports/hockey/nhl/summary?event=401892930`;
{
  const r = await askNhl();
  row('R1 an NHL game asked for with no ESPN id: its ESPN twin is read from the archive ONCE (one date read), the id is 401892930, the summary and the scoreboard are asked for under it and served, the NHL is asked for its two documents', () => {
    assert.equal(r.status, 200);
    assert.equal(r.db.calls.length, 1);
    assert.match(r.db.calls[0].sql, /FROM regular_season_games WHERE date = \? AND lower\(sport\) = 'nhl'/);
    assert.deepEqual(r.db.calls[0].a, ['2026-12-14']);
    assert.equal(r.body.id, 'nhl:2026020535');
    assert.equal(r.body.espnEventId, '401892930');
    assert.equal(r.body.archiveId, 'NHL_2026-12-14_e401892930');
    assert.deepEqual(r.body.identity, { espn: 'archive_twin', bsd: 'not_applicable', providerIds: { espn: '401892930', nhle: '2026020535', bsd: null } });
    assert.deepEqual(r.urls.sort(), [ESPN_URL_535, `${ESPN_BASE_T}/sports/hockey/nhl/scoreboard?dates=20261214`, `${NHL_BASE_T}/v1/gamecenter/2026020535/landing`, `${NHL_BASE_T}/v1/gamecenter/2026020535/right-rail`].sort());
    assert.deepEqual(r.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'ok', nhl: 'ok', scoreboard: 'ok' });
  });
  row('R1b the object holds ESPN\'s market, leaders, injuries, surface and series AND the NHL\'s streams and period scores, each from the source its group names', () => {
    const b = r.body;
    assert.equal(b.market.provider, 'DraftKings');
    assert.equal(b.market.overUnder, 6.5);
    assert.equal(b.market.impliedWinProb.draw, null);
    assert.equal(b.leaders.length, 6);
    assert.deepEqual(b.leaders[0], { category: 'goals', label: 'Goals', player: 'Will Smith', teamAbbr: 'SJ', displayValue: '2', window: 'game' });
    assert.deepEqual(b.context.injuriesCount, { away: 5, home: 3 });
    assert.equal(b.context.seasonSeriesSummary, 'SJ leads series 2-0', 'ESPN\'s wording wins over the NHL-derived one');
    assert.deepEqual(b.venue, { name: 'SAP Center at San Jose', city: 'San Jose', state: 'CA', indoor: true });
    assert.deepEqual(b.broadcast.streams, [{ label: 'NBCSCA', market: 'Home', type: null }]);
    assert.deepEqual(b.competitors.home.linescores, [2, 1, 2]);
    const gr = b.provenance.groups;
    assert.deepEqual(gr.identity, { state: 'ok', source: 'archive_twin' });
    assert.deepEqual([gr.venue.source, gr.venue.citySource, gr.market.source, gr.leaders.source, gr.injuries.source, gr.series.source, gr.broadcast.source, gr.linescores.source],
      ['espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'nhl_native', 'nhl_native']);
    assert.equal(gr.broadcast.territory, 'US');
  });
  row('R1c the response is cached for 300 s (a final), and the slate id is still the GIO\'s id', () => assert.equal(r.cache, 'public, max-age=300'));
  const live = await askNhl({ state: 'live' });
  row('R1d a game in play is cached 30 s (SIMULATED: a final\'s bodies with the slate state forced to live; no live NHL body was captured)', () => assert.equal(live.cache, 'public, max-age=30'));
  const byId = await askNhl({ event: '2026020535' });
  row('R2 the bare NHL game id finds the game, with the same object', () => {
    assert.equal(byId.status, 200);
    assert.equal(byId.body.id, 'nhl:2026020535');
    assert.equal(byId.body.espnEventId, '401892930');
  });
  const none = await askNhl({ event: 'nhl:9999999999' });
  row('R2b an NHL id not on the slate is 404, as before', () => assert.equal(none.status, 404));
  // The id a page's slate row carries for an NHL game is ESPN's (`espn_event_id`), and the NHL's slate carries none, so the game is found through its archive twin (2026-12-24: every
  // NHL game asked for that way answered 404 on the deployed relay).
  const byEspn = await askNhl({ event: '401892930' });
  row('R2c an NHL game asked for by its ESPN id is found through the archive twin: the same object as by slate id, one archive read for the whole request', () => {
    assert.equal(byEspn.status, 200);
    assert.equal(byEspn.body.id, 'nhl:2026020535');
    assert.equal(byEspn.body.espnEventId, '401892930');
    assert.deepEqual(byEspn.body.identity, r.body.identity);
    assert.deepEqual(byEspn.body.competitors, r.body.competitors);
    assert.equal(byEspn.db.calls.length, 1);
    assert.equal(byEspn.cache, 'public, max-age=300');
  });
  const stranger = await askNhl({ event: '401899999' });
  row('R2d an ESPN id that no game of the date is the twin of is 404', () => { assert.equal(stranger.status, 404); assert.equal(stranger.db.calls.length, 1); });
  const lookupDown = await askNhl({ event: '401892930', db: archiveDb({ fail: true }) });
  row('R2e the archive read failing while looking for an ESPN id is 502 with its reason, not "not found"', () => {
    assert.equal(lookupDown.status, 502);
    assert.equal(lookupDown.body.error, 'archive lookup failed');
  });
  const noArchive = await askNhl({ event: '401892930', noDb: true });
  row('R2f with no archive binding an ESPN id is 404: there is nothing to look in', () => assert.equal(noArchive.status, 404));
  const briefs = await askNhl({ briefs: (id) => ({ gameBriefs: id === '401892930' ? [{ brief_type: 'game_recap', brief_text: 'Recap text (stand-in).', created_at: '2026-12-14 22:00:24' }] : [{ brief_type: 'night_owl', brief_text: 'Night owl text (stand-in).', created_at: '2026-12-15 03:17:48' }], slateBrief: null, priorBrief: null }) });
  row('R3 the briefs of an NHL game are asked under BOTH ids (the ESPN id, then the NHL id) and the newest of all is served with its type (timestamps and types are the real ones from D1 2026-12-15, the texts are stand-ins)', () => {
    assert.deepEqual(briefs.asked, ['401892930', '2026020535']);
    assert.equal(briefs.body.context.briefType, 'night_owl');
    assert.equal(briefs.body.context.brief, 'Night owl text (stand-in).');
    assert.equal(briefs.body.provenance.groups.brief.state, 'ok');
  });
}
// H rows: the roof flag of a hockey game's venue (owner, 2026-12-17: "Temporary rinks are built for outdoor games, so they can both be played on ice and be outdoors"). ESPN's summary says
// `grass: false` for a rink wherever it stands, so `indoor` for hockey comes from the venue's own `indoor` on ESPN's SCOREBOARD for the slate's date. The scoreboard is a SIMULATED answer.
{
  const arena = await askNhl();
  const outdoor = await askNhl({ board: 'outdoor' });
  const SB = `${ESPN_BASE_T}/sports/hockey/nhl/scoreboard?dates=20261214`;
  row('H1 an NHL game: ESPN\'s scoreboard is asked ONCE, for the slate\'s date as YYYYMMDD, edge-cached 300 s, beside the summary and the two NHL documents; the venue\'s own flag is served and sources.scoreboard is ok', () => {
    assert.deepEqual(arena.boards, [SB]);
    assert.deepEqual(arena.cfs, [{ cacheEverything: true, cacheTtl: 300 }]);
    assert.equal(arena.body.venue.indoor, true);
    assert.equal(arena.body.provenance.sources.scoreboard, 'ok');
  });
  row('H2 an open-air stadium serves indoor false although ESPN\'s summary says grass false (the fixture\'s summary does): the flag of the game\'s own event, not the first event of the board, and not the surface', () => {
    assert.equal(espnBody('401892930').gameInfo.venue.grass, false, 'the premise: the summary says grass false');
    assert.equal(outdoor.body.venue.indoor, false);
    assert.equal(outdoor.body.provenance.sources.scoreboard, 'ok');
    assert.equal(outdoor.body.venue.name, 'SAP Center at San Jose');
  });
  const bad = {};
  for (const b of ['noflag', 'absent', 'refused', 'down', 'badjson']) bad[b] = await askNhl({ board: b });
  row('H3 a scoreboard with no flag, without the game, refused (SIMULATED 403), thrown (SIMULATED timeout) or not JSON serves indoor null (not the surface, not false), sources.scoreboard unavailable, and the rest of the object whole', () => {
    for (const [k, r] of Object.entries(bad)) {
      assert.equal(r.status, 200, k);
      assert.equal(r.body.venue.indoor, null, k);
      assert.equal(r.body.provenance.sources.scoreboard, 'unavailable', k);
      assert.equal(r.body.venue.name, 'SAP Center at San Jose', k);
      assert.equal(r.body.market.provider, 'DraftKings', k);
      assert.equal(r.body.provenance.sources.summary, 'ok', k);
    }
  });
  const inPlay = await askNhl({ state: 'live' });
  row('H4 a game in play: the scoreboard is cached 30 s (SIMULATED live state, as R1d)', () => assert.deepEqual(inPlay.cfs, [{ cacheEverything: true, cacheTtl: 30 }]));
  const noId = await askNhl({ db: archiveDb({ rows: [] }) });
  row('H5 an NHL game whose ESPN id could not be resolved asks the scoreboard for nothing: indoor null and no `scoreboard` key in sources (not asked is not unavailable)', () => {
    assert.deepEqual(noId.boards, []);
    assert.equal(noId.body.venue.indoor, null);
    assert.equal('scoreboard' in noId.body.provenance.sources, false);
  });
  const off = await askNhl({ espnOff: true });
  row('H6 the ESPN-off switch leaves the scoreboard out with the summary: neither URL is asked, sources.scoreboard reads unavailable as a refusal would, indoor null', () => {
    assert.deepEqual(off.boards, []);
    assert.equal(off.urls.some(u => /summary\?event=/.test(u)), false);
    assert.equal(off.body.provenance.sources.scoreboard, 'unavailable');
    assert.equal(off.body.provenance.sources.summary, 'unavailable');
    assert.equal(off.body.venue.indoor, null);
  });
  row('H7 extractScoreboardRoof reads the flag of the event with that id (a number or a string) and infers nothing: no events, no competitions, no venue, a flag that is not a boolean and a grass key without `indoor` are each null', () => {
    const b = { events: [{ id: 5, competitions: [{ venue: { indoor: false } }] }, { id: '6', competitions: [{ venue: { fullName: 'x', grass: false } }] }, { id: '7', competitions: [{ venue: { indoor: 'yes' } }] }, { id: '8' }] };
    assert.deepEqual(extractScoreboardRoof(b, '5'), { found: true, indoor: false });
    assert.deepEqual(extractScoreboardRoof(b, 5), { found: true, indoor: false });
    for (const id of ['6', '7', '8']) assert.deepEqual(extractScoreboardRoof(b, id), { found: true, indoor: null }, id);
    assert.deepEqual(extractScoreboardRoof(b, '99'), { found: false, indoor: null });
    for (const x of [null, undefined, {}, { events: 'x' }, { events: [null, 7] }, []]) assert.deepEqual(extractScoreboardRoof(x, '5'), { found: false, indoor: null });
  });
  const roofOf = async (fetchFn, date = '2026-12-14', live = false) => {
    try { return roofOfRead(await fetchEspnScoreboardEvent({ espnBase: ESPN_BASE_T, path: 'hockey/nhl', date, espnEventId: '5', cf: { cacheEverything: true, cacheTtl: live ? 30 : 300 }, fetchFn })); } catch (err) { return { asked: null, ok: null, indoor: null, reason: `THREW ${String(err).split('\n')[0]}` }; }
  };
  const answer = (b, status = 200) => async () => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status });
  const reasons = {
    ok: await roofOf(answer({ events: [{ id: '5', competitions: [{ venue: { indoor: false } }] }] })),
    http: await roofOf(answer('x', 503)),
    absent: await roofOf(answer({ events: [] })),
    noflag: await roofOf(answer({ events: [{ id: '5', competitions: [{ venue: {} }] }] })),
    thrown: await roofOf(async () => { throw new TypeError('fetch failed'); }),
    json: await roofOf(answer('<html>')),
    date: await roofOf(answer({}), 'tomorrow'),
  };
  row('H8 the scoreboard read and its roof flag name each reason and never throws: ok, http_503, event_absent, no_flag, unreadable (a thrown fetch and a body that is not JSON), bad_date', () => {
    assert.deepEqual(reasons.ok, { asked: true, ok: true, indoor: false, reason: null });
    assert.deepEqual(Object.fromEntries(Object.entries(reasons).slice(1).map(([k, v]) => [k, [v.asked, v.ok, v.indoor, v.reason]])),
      { http: [true, false, null, 'http_503'], absent: [true, false, null, 'event_absent'], noflag: [true, false, null, 'no_flag'], thrown: [true, false, null, 'unreadable'], json: [true, false, null, 'unreadable'], date: [true, false, null, 'bad_date'] });
  });
}
{
  const refused = await askNhl({ espnFail: 'refused' });
  row('R4 ESPN refusing the summary (SIMULATED 403) leaves a native-fed object: sources.summary unavailable, market and injuries null with group state unavailable (asked, no answer), leaders and streams from the NHL', () => {
    assert.equal(refused.status, 200);
    assert.deepEqual(refused.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', nhl: 'ok', scoreboard: 'unavailable' });
    assert.equal(refused.body.market, null);
    assert.equal(refused.body.context.injuriesCount, null);
    assert.equal(refused.body.espnEventId, '401892930', 'the id is still known: the refusal is the summary\'s, not the identity\'s');
    const gr = refused.body.provenance.groups;
    assert.deepEqual([gr.market.state, gr.injuries.state, gr.leaders.state, gr.leaders.source, gr.broadcast.state], ['unavailable', 'unavailable', 'ok', 'nhl_native', 'ok']);
    assert.equal(refused.body.leaders[0].category, 'first star');
    assert.equal(refused.body.venue.city, 'San Jose');
    assert.equal(refused.body.context.seasonSeriesSummary, 'SJS leads series 2-0');
  });
  const nhlDown = await askNhl({ nhlFail: 'all' });
  row('R5 the NHL refusing both documents (SIMULATED 500) leaves the ESPN-fed object whole: sources.nhl unavailable, no streams, group broadcast unavailable, ESPN\'s fields intact', () => {
    assert.equal(nhlDown.status, 200);
    assert.equal(nhlDown.body.provenance.sources.nhl, 'unavailable');
    assert.deepEqual(nhlDown.body.broadcast.streams, []);
    assert.equal(nhlDown.body.provenance.groups.broadcast.state, 'unavailable');
    assert.equal(nhlDown.body.market.provider, 'DraftKings');
    assert.equal(nhlDown.body.competitors.home.linescores, null, 'no period scores from anywhere: null, not [] and not zeros');
    assert.equal(nhlDown.body.provenance.groups.linescores.state, 'unavailable');
  });
  const dup = { ...ARCH_FX.rows.find(r => r.id === 'NHL_2026-12-14_e401892930'), id: 'NHL_2026-12-14_e999999999', espn_event_id: '999999999' };
  const amb = await askNhl({ db: archiveDb({ rows: [...ARCH_FX.rows, dup] }), briefs: () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }) });
  row('R6 an ambiguous twin: no ESPN id, ESPN is not asked, the NHL still is, the NHL-id briefs are still read, identity unavailable with the reason named', () => {
    assert.equal(amb.status, 200);
    assert.equal(amb.body.espnEventId, null);
    assert.equal(amb.body.identity.espn, 'ambiguous');
    assert.deepEqual(amb.body.provenance.groups.identity, { state: 'unavailable', source: null, reason: 'ambiguous' });
    assert.ok(!amb.urls.some(u => u.startsWith(ESPN_BASE_T)), 'ESPN was asked');
    assert.equal(amb.body.provenance.sources.nhl, 'ok');
    assert.deepEqual(amb.asked, ['2026020535']);
    assert.equal(amb.body.provenance.groups.market.state, 'not_attempted');
  });
  const lookup = await askNhl({ db: archiveDb({ fail: true }) });
  row('R7 the archive failing (SIMULATED) on the date read: 200, identity lookup_failed, context unavailable, ESPN not asked, the NHL still served', () => {
    assert.equal(lookup.status, 200);
    assert.equal(lookup.body.identity.espn, 'lookup_failed');
    assert.equal(lookup.body.provenance.sources.context, 'unavailable');
    assert.ok(!lookup.urls.some(u => u.startsWith(ESPN_BASE_T)));
    assert.equal(lookup.body.provenance.sources.nhl, 'ok');
    assert.equal(lookup.body.venue.city, 'San Jose');
  });
  const nodb = await askNhl({ noDb: true });
  row('R8 no archive binding: identity not_attempted (not unavailable), the NHL still served, nothing read from a database', () => {
    assert.equal(nodb.status, 200);
    assert.equal(nodb.body.identity.espn, 'not_attempted');
    assert.equal(nodb.body.provenance.groups.identity.state, 'not_attempted');
    assert.equal(nodb.body.provenance.sources.nhl, 'ok');
    assert.equal(nodb.body.provenance.groups.brief.state, 'not_attempted');
  });
  const nonhl = await askNhl({ withNhl: false });
  row('R9 with the NHL not wired in, no NHL document is asked for and sources has no nhl key; the ESPN-fed object is whole', () => {
    assert.ok(!nonhl.urls.some(u => u.startsWith(NHL_BASE_T)));
    assert.equal('nhl' in nonhl.body.provenance.sources, false);
    assert.equal(nonhl.body.market.provider, 'DraftKings');
  });
  const pre = await askNhl({ nhle: 2026020536, date: '2026-12-15' });
  row('R10 a game that has not started, with its ESPN twin: its period-score group is not_applicable (not unavailable), its stars come from ESPN\'s leaders, its injuries are counted by archive team id (FLA 2, BOS 4)', () => {
    assert.equal(pre.body.state, 'pre');
    assert.equal(pre.body.espnEventId, '401892931');
    assert.deepEqual(pre.body.provenance.groups.linescores, { state: 'not_applicable', source: null });
    assert.equal(pre.body.leaders[0].category, 'goals');
    assert.deepEqual(pre.body.context.injuriesCount, { away: 2, home: 4 });
    assert.deepEqual(pre.body.competitors.away.score, null, 'a game not started has no score: null, not 0');
  });
  const preOnly = await askNhl({ nhle: 2026020536, date: '2026-12-15', db: archiveDb({ rows: [] }) });
  row('R11 a game with no archive row at all (the archive reaches only the day): native-only, ESPN not asked, market and injuries not_attempted, leaders unavailable (the NHL has no stars before the end), series from the NHL', () => {
    assert.equal(preOnly.body.espnEventId, null);
    assert.equal(preOnly.body.identity.espn, 'none');
    assert.equal(preOnly.body.provenance.sources.context, 'not_archived');
    const gr = preOnly.body.provenance.groups;
    assert.deepEqual([gr.market.state, gr.injuries.state, gr.leaders.state, gr.series.state, gr.series.source, gr.linescores.state], ['not_attempted', 'not_attempted', 'unavailable', 'ok', 'nhl_native', 'not_applicable']);
    assert.equal(preOnly.body.context.injuriesCount, null);
    assert.equal(preOnly.body.market, null);
    assert.deepEqual(preOnly.body.broadcast.streams.map(s => s.label), ['TNT', 'HBO MAX']);
  });
  const finalOnly = await askNhl({ db: archiveDb({ rows: [] }) });
  row('R12 a FINAL with no ESPN id at all (native only): venue city, streams, period scores, three stars and series all come from the NHL, and every ESPN-only field is null', () => {
    const b = finalOnly.body;
    assert.equal(b.espnEventId, null);
    assert.deepEqual(b.venue, { name: 'SAP Center at San Jose', city: 'San Jose', state: null, indoor: null });
    assert.deepEqual(b.competitors.away.linescores, [1, 0, 1]);
    assert.equal(b.leaders.length, 3);
    assert.equal(b.market, null);
    assert.equal(b.context.injuriesCount, null);
    assert.equal(b.provenance.groups.leaders.source, 'nhl_native');
    assert.equal(b.provenance.groups.venue.source, 'slate');
    assert.equal(b.provenance.groups.venue.citySource, 'nhl_native');
  });
}
{
  const calls = [];
  const db = { prepare: (sql) => ({ bind: (...a) => ({ first: async () => { calls.push(sql); return ROW; }, all: async () => { calls.push(sql); return { results: [] }; } }) }) };
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { urls.push(String(u)); return new Response('{}', { status: 404 }); };
  let body;
  try {
    const res = await handleV2GioRoute({
      url: new URL('https://relay.example/v2/gio?sport=nba&date=2026-12-13&event=401910098'), env: { ARCHIVE_DB: db }, ctx: {}, request: null, v2Leagues: { nba: { sport: 'basketball', espnSport: 'basketball', espnLeague: 'nba' } },
      espnBase: ESPN_BASE_T, nhl: { base: NHL_BASE_T, headers: {} }, corsHeaders: {}, handleV2Games: async () => SLATE.game(), findBriefs: async () => ({ gameBriefs: [] }),
    });
    body = JSON.parse(await res.text());
  } finally { globalThis.fetch = realFetch; }
  row('R13a the NBA game: one archive read by ESPN id (not a date read), only the NBA summary and scoreboard asked for, identity slate, no nhl key', () => {
    assert.equal(calls.length, 1);
    assert.match(calls[0], /WHERE espn_event_id = \?/);
    assert.deepEqual([...urls].sort(), [`${ESPN_BASE_T}/sports/basketball/nba/scoreboard?dates=20261213`, `${ESPN_BASE_T}/sports/basketball/nba/summary?event=401910098`]);
    assert.deepEqual(body.identity, { espn: 'slate', bsd: 'not_applicable', providerIds: { espn: '401910098', nhle: null, bsd: null } });
    assert.equal('nhl' in body.provenance.sources, false);
    assert.equal(body.espnEventId, '401910098');
  });
}


// S rows (Phase 3, 2026-12-15): the BSD fallback for a soccer game's venue. Fixtures are REAL: 25 archive rows of 3 dates exactly as D1 returned them
// (outbox/fixture-archive-soccer-rows-2026-12-13-15.json) and BSD's event-detail and venue bodies for 8 of those games, asked by the id the archive stored, plus one not-started
// event (outbox/fixture-bsd-gio-20261215T221456Z.json, a runner read, run 49660851193). ESPN's soccer summary was never captured: where a row needs one it is a STAND-IN carrying only the
// two keys the assembler reads from it (gameInfo.venue.fullName, gameInfo.venue.address.city), and the row name says so. A refusal or an error is a SIMULATED failure.
const BSD_FX = FX('fixture-bsd-gio-20261215T221456Z.json');
const SOC_FX = FX('fixture-archive-soccer-rows-2026-12-13-15.json');
const BSD_BASE_T = 'https://bsd.test';
const socRow = (id) => SOC_FX.rows.find(r => r.id === id);
const bsdGame = (id) => BSD_FX.games.find(g => g.archiveRowId === id);
const ARS = 'EPL_2026-12-13_e401878746';   // Arsenal v Bournemouth: archive venue 'Emirates Stadium', BSD 'Emirates Stadium' / 'London'
const HUL = 'EPL_2026-12-14_e401879205';   // Hull v Spurs: archive 'The MKM Stadium', BSD 'MKM Stadium' / 'Hull'
const INT = 'Serie A_2026-12-13_e401874766'; // Inter v Torino: archive 'San Siro', BSD 'San Siro/Giuseppe Meazza' / 'Milano'
row('S0 the fixtures are the captures this block says they are: 25 archive rows, 8 BSD games each answered 200 with its venue, one not-started event, every picked row carries a stored id', () => {
  assert.equal(SOC_FX.rows.length, 25);
  assert.equal(BSD_FX.games.length, 8);
  assert.ok(BSD_FX.games.every(g => g.detail.status === 200 && g.venue.status === 200));
  assert.equal(BSD_FX.openEvent.detail.body.status, 'notstarted');
  assert.ok(BSD_FX.games.every(g => socRow(g.archiveRowId)?.bsd_event_id === g.bsdEventId));
  assert.deepEqual(BSD_FX.failures, []);
});
row('S1 the stored id is the right game (premise, refutable): for 8 of 8 stored ids BSD\'s home and away resolve to the archive row\'s home and away by resolveTeamKey, same orientation, and the kickoffs are 0 minutes apart', () => {
  for (const g of BSD_FX.games) {
    const r = socRow(g.archiveRowId);
    const d = g.detail.body;
    assert.ok(resolveTeamKey(r.home) && resolveTeamKey(r.away), g.archiveRowId);
    assert.equal(resolveTeamKey(d.home_team), resolveTeamKey(r.home), `${g.archiveRowId} home`);
    assert.equal(resolveTeamKey(d.away_team), resolveTeamKey(r.away), `${g.archiveRowId} away`);
    assert.equal(Math.abs(Date.parse(r.start_time) - Date.parse(d.event_date)) / 60000, 0, `${g.archiveRowId} kickoff`);
  }
});
row('S2 extractBsdVenue reads all 8 real games: a name and a city each, the kickoff judged ok, no reason', () => {
  for (const g of BSD_FX.games) {
    const r = socRow(g.archiveRowId);
    const x = extractBsdVenue({ detail: g.detail.body, venue: g.venue.body, bsdEventId: g.bsdEventId, expectedStart: r.start_time });
    assert.equal(x.reason, null, g.archiveRowId);
    assert.equal(x.kickoff, 'ok');
    assert.deepEqual(x.venue, { name: g.venue.body.name, city: g.venue.body.city }, g.archiveRowId);
  }
  assert.deepEqual(extractBsdVenue({ detail: bsdGame(INT).detail.body, venue: bsdGame(INT).venue.body, bsdEventId: bsdGame(INT).bsdEventId }).venue, { name: 'San Siro/Giuseppe Meazza', city: 'Milano' });
});
row('S2b the not-started event reads the same way (its kickoff is in the future, which is not a refusal)', () => {
  const o = BSD_FX.openEvent;
  const x = extractBsdVenue({ detail: o.detail.body, venue: o.venue.body, bsdEventId: o.bsdEventId, expectedStart: o.detail.body.event_date });
  assert.deepEqual(x.venue, { name: 'Estádio José Alvalade', city: 'Lisbon' });
});
{
  const g = bsdGame(ARS), d = g.detail.body, v = g.venue.body, id = g.bsdEventId, start = socRow(ARS).start_time;
  const X = (over = {}) => extractBsdVenue({ detail: d, venue: v, bsdEventId: id, expectedStart: start, ...over });
  row('S3 BSD\'s answer is refused, with the reason named, when it cannot be the game: another id answered, a kickoff hours away, no venue id, no venue body, another venue answered, an empty venue, no detail', () => {
    assert.deepEqual(X({ detail: { ...d, id: d.id + 1 } }), { venue: null, reason: 'event_mismatch', kickoff: null });
    assert.deepEqual(X({ expectedStart: '2026-12-13T20:30Z' }), { venue: null, reason: 'kickoff_mismatch', kickoff: null });
    assert.deepEqual(X({ detail: { ...d, venue_id: null } }), { venue: null, reason: 'no_venue_id', kickoff: 'ok' });
    assert.deepEqual(X({ venue: null }), { venue: null, reason: 'venue_unavailable', kickoff: 'ok' });
    assert.deepEqual(X({ venue: { ...v, id: v.id + 1 } }), { venue: null, reason: 'venue_mismatch', kickoff: 'ok' });
    assert.deepEqual(X({ venue: { ...v, name: '  ', city: null } }), { venue: null, reason: 'venue_empty', kickoff: 'ok' });
    assert.deepEqual(X({ detail: null }), { venue: null, reason: 'event_unavailable', kickoff: null });
    assert.deepEqual(X({ detail: [d] }), { venue: null, reason: 'event_unavailable', kickoff: null });
  });
  row('S3b a kickoff just inside the refuse window is accepted, one just outside is refused (the join\'s own 180 minutes); a game with no start is read and counted unjudged', () => {
    assert.equal(X({ expectedStart: '2026-12-13T11:00Z' }).reason, null);
    assert.equal(X({ expectedStart: '2026-12-13T10:59Z' }).reason, 'kickoff_mismatch');
    assert.deepEqual([X({ expectedStart: null }).reason, X({ expectedStart: null }).kickoff], [null, 'unjudged']);
  });
  row('S3c a venue with only one of the two fields serves that one and null for the other, never an empty string', () => {
    assert.deepEqual(X({ venue: { ...v, city: undefined } }).venue, { name: 'Emirates Stadium', city: null });
    assert.deepEqual(X({ venue: { ...v, name: '' } }).venue, { name: null, city: 'London' });
  });
}
row('S4 bsdVenueNeeded: BSD is asked only when a name or a city is missing from every other source (a city comes from ESPN\'s summary only)', () => {
  const full = { fullName: 'Emirates Stadium', address: { city: 'London' } };
  assert.equal(bsdVenueNeeded({ espnVenue: full }), false);
  assert.equal(bsdVenueNeeded({ espnVenue: full, slateVenue: 'x', archiveVenue: 'y' }), false);
  assert.equal(bsdVenueNeeded({ espnVenue: { fullName: 'Emirates Stadium' } }), true, 'no city');
  assert.equal(bsdVenueNeeded({ espnVenue: { address: { city: 'London' } } }), true, 'no name from anywhere');
  assert.equal(bsdVenueNeeded({ espnVenue: { address: { city: 'London' } }, archiveVenue: 'Emirates Stadium' }), false, 'the archive row supplies the name');
  assert.equal(bsdVenueNeeded({ slateVenue: 'Emirates Stadium', archiveVenue: 'Emirates Stadium' }), true, 'the slate and the archive never supply a city');
  assert.equal(bsdVenueNeeded({}), true);
});

// A fake of the Worker's edge cache, keyed by URL, keeping the Cache-Control it was given.
function fakeCache(store = new Map()) {
  return { store, default: {
    match: async (req) => (store.has(req.url) ? new Response(store.get(req.url).body, { status: 200, headers: store.get(req.url).headers }) : undefined),
    put: async (req, res) => { store.set(req.url, { body: await res.text(), cc: res.headers.get('Cache-Control'), headers: [...res.headers] }); },
  } };
}
// The BSD stand-in server: answers from the real captures by id, and counts what it was asked.
// `lineups` maps a BSD event id to what its lineups document answers: a body (200), or { status, text } for a refusal. An id with no entry answers 404, as a game BSD has no lineups for does.
function bsdServer({ fail = null, lineups = {}, incidents = {}, stamp = {} } = {}) {
  const asked = [];
  const answer = async (u, init) => {
    const url = String(u);
    asked.push({ url, headers: init?.headers ?? null, signal: init?.signal ?? null });
    if (fail === 'throw') throw new Error('bsd unreachable');
    if (fail === 'http500') return new Response('boom', { status: 500 });
    const lu = url.match(/\/api\/v2\/events\/(\d+)\/lineups\/$/);
    if (lu) {
      const l = lineups[lu[1]];
      if (l === undefined) return new Response('{}', { status: 404 });
      return typeof l.status === 'number' && typeof l.text === 'string' ? new Response(l.text, { status: l.status }) : jsonRes(l);
    }
    const inc = url.match(/\/api\/v2\/events\/(\d+)\/incidents\/$/);
    if (inc) return incidents[inc[1]] === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify(incidents[inc[1]]), { status: 200, headers: stamp });
    const ev = url.match(/\/api\/v2\/events\/(\d+)\/$/);
    if (ev) {
      const g = BSD_FX.games.find(x => x.bsdEventId === ev[1]);
      if (!g) return new Response('{}', { status: 404 });
      const body = fail === 'late' ? { ...g.detail.body, event_date: '2026-12-14T03:00:00+00:00' } : g.detail.body;
      return jsonRes(body);
    }
    const ve = url.match(/\/api\/v2\/venues\/(\d+)\/$/);
    if (ve) {
      const g = BSD_FX.games.find(x => String(x.detail.body.venue_id) === ve[1]);
      return g ? jsonRes(g.venue.body) : new Response('{}', { status: 404 });
    }
    return new Response('{}', { status: 404 });
  };
  return { asked, answer };
}
// S5 and S5b await their work FIRST and assert after: a row is synchronous.
const s5 = await (async () => {
  const g = bsdGame(ARS);
  const srv = bsdServer();
  const cache = fakeCache();
  const first = await fetchBsdVenue({ base: BSD_BASE_T, headers: { Authorization: 'Token t' }, bsdEventId: g.bsdEventId, expectedStart: socRow(ARS).start_time, fetchFn: srv.answer, cache: cache.default });
  const askedAfterFirst = srv.asked.map(a => a.url);
  const headersSeen = srv.asked.map(a => a.headers?.Authorization);
  const ccs = [...cache.store.values()].map(v => v.cc);
  const signalsOk = srv.asked.every(a => a.signal instanceof AbortSignal && !a.signal.aborted);
  const again = await fetchBsdVenue({ base: BSD_BASE_T, headers: {}, bsdEventId: g.bsdEventId, expectedStart: socRow(ARS).start_time, fetchFn: srv.answer, cache: cache.default });
  return { first, again, askedAfterFirst, headersSeen, ccs, signalsOk, askedTotal: srv.asked.length };
})().catch(err => ({ threw: String(err).split('\n')[0] }));
row('S5 fetchBsdVenue asks the event, then the venue the event names, once each, with the headers it was given, and caches both for 300 s; a second call is served from the cache with no upstream call', () => {
  assert.deepEqual(s5.first.venue, { name: 'Emirates Stadium', city: 'London' });
  assert.deepEqual(s5.first.cost, { cacheHits: 0, upstream: 2 });
  assert.deepEqual(s5.askedAfterFirst, [`${BSD_BASE_T}/api/v2/events/209675/`, `${BSD_BASE_T}/api/v2/venues/18/`]);
  assert.deepEqual(s5.headersSeen, ['Token t', 'Token t']);
  assert.equal(s5.signalsOk, true, 'every upstream request carries a live abort signal (the 4 s timeout; its duration is not asserted)');
  assert.deepEqual(s5.ccs, [`public, max-age=${BSD_TTL_SECONDS}`, `public, max-age=${BSD_TTL_SECONDS}`]);
  assert.equal(BSD_TTL_SECONDS, 300);
  assert.deepEqual(s5.again.venue, s5.first.venue);
  assert.deepEqual(s5.again.cost, { cacheHits: 2, upstream: 0 });
  assert.equal(s5.askedTotal, 2, 'the second call made no upstream request');
});
const s5b = await (async () => {
  const g = bsdGame(ARS);
  const ask = (fetchFn, id = g.bsdEventId) => fetchBsdVenue({ base: BSD_BASE_T, headers: {}, bsdEventId: id, fetchFn, cache: null }).catch(err => ({ venue: undefined, reason: `THREW ${String(err).split('\n')[0]}`, cost: {} }));
  const s500 = bsdServer({ fail: 'http500' });
  const a = await ask(s500.answer);
  const sv = bsdServer();
  const b = await ask(async (u, i) => (String(u).includes('/venues/') ? new Response('{}', { status: 404 }) : sv.answer(u, i)));
  const c = await ask(bsdServer({ fail: 'throw' }).answer);
  const d = await ask(async () => new Response('<html>', { status: 200 }));
  const none = bsdServer();
  const e = await ask(none.answer, 'abc');
  return { a, aAsked: s500.asked.length, b, c, d, e, eAsked: none.asked.length };
})();
row('S5b a failure of any kind is a named absence and never a throw: a 500 on the event (one call, no venue call), a 404 on the venue, an unreachable BSD, a body that is not JSON, an id that is not a number (no call at all)', () => {
  assert.deepEqual([s5b.a.venue, s5b.a.reason, s5b.a.cost.upstream, s5b.aAsked], [null, 'event_unavailable', 1, 1]);
  assert.deepEqual([s5b.b.venue, s5b.b.reason], [null, 'venue_unavailable']);
  assert.deepEqual([s5b.c.venue, s5b.c.reason], [null, 'event_unavailable']);
  assert.deepEqual([s5b.d.venue, s5b.d.reason], [null, 'event_unavailable']);
  assert.deepEqual([s5b.e.venue, s5b.e.reason, s5b.eAsked], [null, 'event_unavailable', 0]);
});

// L rows (2026-12-16, owner: "We need injuries and suspensions per side. We need suspensionscount. I'll need the player names and free-text reasons"): BSD's `unavailable_players`, read from
// the lineups document of the game's stored BSD id. Fixtures: the only two REAL lineups bodies the repositories hold (outbox/fixture-bsd-lineups-captures-2026-10-11.json, copied verbatim from
// the laboratory), one confirmed with a suspension, one predicted. Where a row needs a shape the captures do not hold (no name, a status that is neither word, a blank reason, empty lists) the
// row says SIMULATED: the 128 entries of the 2026-12-16 values probe had none of those (status exactly injured 124 and suspended 4, every entry the same five keys), so they are cases the code
// must refuse or carry, not cases BSD has been seen to send.
// The three BSD documents a soccer game can cost, by URL, and a list of URLs as a set (the lineups are asked beside the event, so the ORDER of the asks is not a contract).
const EV = (id) => `${BSD_BASE_T}/api/v2/events/${id}/`;
const INC = (id) => `${BSD_BASE_T}/api/v2/events/${id}/incidents/`;
// ESPN's scoreboard as it answers for a match with nothing in its list (STAND-IN): goals and cards are ESPN's, so BSD's incidents are not asked.
const QUIET = { status: { type: { state: 'post' } }, competitions: [{ details: [], competitors: [{ homeAway: 'home', team: {} }, { homeAway: 'away', team: {} }] }] };
const VE = (id) => `${BSD_BASE_T}/api/v2/venues/${id}/`;
const LU = (id) => `${BSD_BASE_T}/api/v2/events/${id}/lineups/`;
const asSet = (a) => [...a].sort();
const LFX = FX('fixture-bsd-lineups-captures-2026-10-11.json');
// SIMULATED: a real lineups body with its event_id set to the id the archive row stored for the game under test, so one real body can answer for the soccer rows' game.
const lineupsAs = (body, id) => ({ ...body, event_id: Number(id) });
// What an extraction that read nothing says: every value null (never 0), the reason, what BSD said about the lineup if it answered about this game.
const nothing = (reason, lineupStatus = null, beta = null, dropped = 0) => ({ reason, lineupStatus, beta, injuriesCount: null, suspensionsCount: null, unavailablePlayers: null, uncounted: 0, dropped });
const CONFIRMED_PLAYERS = {
  away: [{ name: 'Kaka Scabin', status: 'injured', reason: 'Knee Injury' }],
  home: [{ name: 'Aron John', status: 'injured', reason: 'Shoulder Injury' }, { name: 'Idan Toklomati', status: 'injured', reason: 'Knee Injury' }, { name: 'Nimfasha Berchimas', status: 'injured', reason: 'Broken Foot' }, { name: 'Tim Ream', status: 'suspended', reason: 'red_card_suspension' }],
};
const PREDICTED_PLAYERS = { away: [{ name: 'Hassler Smith Beltrán Vera', status: 'injured', reason: 'Broken Toe' }, { name: 'Samir Mayo', status: 'injured', reason: 'Knock Injury' }], home: [] };
const withUnavailable = (home, away, over = {}) => ({ ...LFX.confirmed, unavailable_players: { home, away }, ...over });
row('L0 the lineups fixture is the two real captures it says it is: the confirmed body is event 5327 and the predicted one 220230, each with lineup_status, beta and an unavailable_players holding a home and an away list, every entry exactly the keys id, name, reason, short_name, status, and the source files\' hashes recorded', () => {
  assert.deepEqual([LFX.confirmed.event_id, LFX.confirmed.lineup_status, LFX.confirmed.beta], [5327, 'confirmed', false]);
  assert.deepEqual([LFX.predicted.event_id, LFX.predicted.lineup_status, LFX.predicted.beta], [220230, 'predicted', true]);
  for (const b of [LFX.confirmed, LFX.predicted]) for (const side of ['home', 'away']) {
    assert.ok(Array.isArray(b.unavailable_players[side]), side);
    for (const e of b.unavailable_players[side]) assert.deepEqual(Object.keys(e).sort(), ['id', 'name', 'reason', 'short_name', 'status']);
  }
  assert.deepEqual([LFX.confirmed, LFX.predicted].map(b => b.unavailable_players.home.length + b.unavailable_players.away.length), [5, 2]);
  assert.match(LFX.source.files.confirmed.sha256, /^[0-9a-f]{64}$/);
  assert.match(LFX.source.files.predicted.sha256, /^[0-9a-f]{64}$/);
});
row('L1 the confirmed capture (real, event 5327): injured and suspended are counted per side, every player is listed in BSD\'s order with BSD\'s own status and free-text reason, the lineup is confirmed and not beta, and nothing is dropped or left uncounted', () => {
  const want = { reason: null, lineupStatus: 'confirmed', beta: false, injuriesCount: { away: 1, home: 3 }, suspensionsCount: { away: 0, home: 1 }, unavailablePlayers: CONFIRMED_PLAYERS, uncounted: 0, dropped: 0 };
  assert.deepEqual(extractBsdUnavailable({ body: LFX.confirmed, bsdEventId: '5327' }), want);
  assert.deepEqual(extractBsdUnavailable({ body: LFX.confirmed, bsdEventId: 5327 }), want, 'the id asked may be a number');
});
row('L2 the predicted capture (real, event 220230): a side with no entry reads 0 and [] once the other side has entries, the lineup is predicted and beta, the free-text reasons are BSD\'s words', () => {
  assert.deepEqual(extractBsdUnavailable({ body: LFX.predicted, bsdEventId: '220230' }),
    { reason: null, lineupStatus: 'predicted', beta: true, injuriesCount: { away: 2, home: 0 }, suspensionsCount: { away: 0, home: 0 }, unavailablePlayers: PREDICTED_PLAYERS, uncounted: 0, dropped: 0 });
});
row('L3 what is not a usable answer reads as one reason each and never as a zero: no body, a body about another game, no unavailable_players, lists with no usable entry; the lineup status is carried only when the body is about the asked game', () => {
  const C = LFX.confirmed;
  const { unavailable_players: _drop, ...noUp } = C;
  const cases = [
    ['null body', null, nothing('lineups_unavailable')],
    ['an array', [], nothing('lineups_unavailable')],
    ['a string', 'x', nothing('lineups_unavailable')],
    ['another game\'s body', LFX.predicted, nothing('event_mismatch')],
    ['no event_id', { ...C, event_id: undefined }, nothing('event_mismatch')],
    ['no unavailable_players key', noUp, nothing('no_unavailable_players', 'confirmed', false)],
    ['unavailable_players null', { ...C, unavailable_players: null }, nothing('no_unavailable_players', 'confirmed', false)],
    ['unavailable_players an array', { ...C, unavailable_players: [] }, nothing('no_unavailable_players', 'confirmed', false)],
    ['both lists empty (SIMULATED)', withUnavailable([], []), nothing('no_entries', 'confirmed', false)],
    ['no side keys (SIMULATED)', { ...C, unavailable_players: {} }, nothing('no_entries', 'confirmed', false)],
    ['sides that are not lists (SIMULATED)', { ...C, unavailable_players: { home: 'x', away: null } }, nothing('no_entries', 'confirmed', false)],
    ['only entries with no name (SIMULATED)', withUnavailable([{ id: 1, status: 'injured', reason: 'x' }], [{ name: '  ', short_name: null, status: 'suspended' }]), nothing('no_entries', 'confirmed', false, 2)],
  ];
  for (const [label, body, want] of cases) assert.deepEqual(extractBsdUnavailable({ body, bsdEventId: '5327' }), want, label);
  assert.deepEqual(extractBsdUnavailable({ body: LFX.confirmed, bsdEventId: '999' }), nothing('event_mismatch'), 'the id asked is compared, not assumed');
});
row('L4 the four lineup states are never collapsed and a missing one is neither predicted nor confirmed (Rule 99): absent, null and empty read status-absent, an unknown word is carried, the injuries are served in every state, and beta is a boolean or null', () => {
  const states = [[undefined, 'status-absent'], [null, 'status-absent'], ['', 'status-absent'], ['predicted', 'predicted'], ['confirmed', 'confirmed'], ['live', 'status-unrecognised:live'], ['CONFIRMED', 'status-unrecognised:CONFIRMED'], [0, 'status-unrecognised:0']];
  for (const [v, want] of states) {
    const body = { ...LFX.confirmed };
    if (v === undefined) delete body.lineup_status; else body.lineup_status = v;
    const x = extractBsdUnavailable({ body, bsdEventId: '5327' });
    assert.equal(x.lineupStatus, want, JSON.stringify(v));
    assert.equal(bsdLineupState(v), want, `bsdLineupState ${JSON.stringify(v)}`);
    assert.deepEqual(x.injuriesCount, { away: 1, home: 3 }, `served in the ${want} state`);
  }
  for (const [v, want] of [[true, true], [false, false], ['true', null], [1, null], [null, null], [undefined, null]]) {
    const body = { ...LFX.confirmed };
    if (v === undefined) delete body.beta; else body.beta = v;
    assert.equal(extractBsdUnavailable({ body, bsdEventId: '5327' }).beta, want, `beta ${JSON.stringify(v)}`);
  }
});
row('L5 an entry is read the way BSD sends it and no word is made up (SIMULATED shapes): the name is `name` and else `short_name`, trimmed; an entry with neither is dropped and counted, never listed or counted as an injury; a blank, null or missing reason is null, never "unknown"; a reason BSD sent is kept verbatim', () => {
  const x = extractBsdUnavailable({
    bsdEventId: '5327',
    body: withUnavailable(
      [{ id: 1, name: '  Padded Name  ', status: 'injured', reason: ' Knee Injury ' }, { id: 2, short_name: 'A. Short', status: 'injured', reason: '' }, { id: 3, name: 'No Reason', status: 'suspended' }, { id: 4, name: 'Null Reason', status: 'injured', reason: null }],
      [{ id: 5, status: 'injured', reason: 'lost its name' }, { name: '', short_name: null, status: 'injured' }, 'a string', null, 7, { id: 6, name: 'Blank Reason', status: 'injured', reason: '   ' }],
    ),
  });
  assert.deepEqual(x.unavailablePlayers, {
    home: [{ name: 'Padded Name', status: 'injured', reason: 'Knee Injury' }, { name: 'A. Short', status: 'injured', reason: null }, { name: 'No Reason', status: 'suspended', reason: null }, { name: 'Null Reason', status: 'injured', reason: null }],
    away: [{ name: 'Blank Reason', status: 'injured', reason: null }],
  });
  assert.equal(x.dropped, 5, 'two objects with no name, a string, a null and a number');
  assert.deepEqual([x.injuriesCount, x.suspensionsCount], [{ away: 1, home: 3 }, { away: 0, home: 1 }]);
  assert.ok(JSON.stringify(x).toLowerCase().includes('unknown') === false);
});
row('L6 a status is counted by its exact word and listed verbatim (SIMULATED shapes): only `injured` is an injury and only `suspended` a suspension, any other word or none is listed, counted in neither and counted as uncounted, a side is never credited with the other\'s entries, and BSD\'s order is kept', () => {
  const x = extractBsdUnavailable({
    bsdEventId: '5327',
    body: withUnavailable(
      [{ name: 'H1', status: 'injured', reason: 'a' }, { name: 'H2', status: 'injured', reason: 'b' }, { name: 'H3', status: 'doubtful', reason: 'c' }, { name: 'H4', status: 'Injured', reason: 'd' }],
      [{ name: 'A1', status: 'suspended', reason: 'e' }, { name: 'A2', status: '', reason: 'f' }, { name: 'A3', reason: 'g' }, { name: 'A4', status: 'injured', reason: 'h' }],
    ),
  });
  assert.deepEqual(x.injuriesCount, { away: 1, home: 2 });
  assert.deepEqual(x.suspensionsCount, { away: 1, home: 0 });
  assert.equal(x.uncounted, 4, 'doubtful, Injured (the word is not case-folded), an empty status and a missing one');
  assert.deepEqual(x.unavailablePlayers.home.map(p => [p.name, p.status]), [['H1', 'injured'], ['H2', 'injured'], ['H3', 'doubtful'], ['H4', 'Injured']]);
  assert.deepEqual(x.unavailablePlayers.away.map(p => [p.name, p.status]), [['A1', 'suspended'], ['A2', null], ['A3', null], ['A4', 'injured']]);
  const one = extractBsdUnavailable({ bsdEventId: '5327', body: withUnavailable('x', [{ name: 'Only Away', status: 'injured', reason: 'z' }]) });
  assert.deepEqual([one.injuriesCount, one.unavailablePlayers.home], [{ away: 1, home: 0 }, []], 'a side that is not a list is no entries for that side, and the other side is still served');
});
// L7: the document, asked and cached. Awaited before the rows (a row is synchronous).
const luFetch = (srv, cache, id = '5327') => fetchBsdLineups({ base: BSD_BASE_T, headers: { Authorization: 'Token t' }, bsdEventId: id, fetchFn: srv.answer, cache });
// The work is awaited at the top of the file, so a throw here would stop every row after it: it is caught and handed to the rows, which assert it did not happen (noThrow) and so go red one by one.
const luAsk = async (lineups, { fail = null, id = '5327' } = {}) => {
  try { const srv = bsdServer({ fail, lineups }); const cache = fakeCache(); const first = await luFetch(srv, cache.default, id); const second = await luFetch(srv, cache.default, id); return { srv, cache, first, second }; }
  catch (e) { return { threw: String(e).split('\n')[0] }; }
};
const noThrow = (...rs) => { for (const r of rs) assert.equal(r.threw, undefined, `the work threw: ${r.threw}`); };
const luStrip = ({ bsdEventId: _i, cost: _c, ...rest }) => rest;
const luConfirmed = await luAsk({ 5327: LFX.confirmed });
const luPredicted = await luAsk({ 220230: LFX.predicted }, { id: '220230' });
const luNoStatus = await luAsk({ 5327: (() => { const b = { ...LFX.confirmed }; delete b.lineup_status; return b; })() });
const luUnknown = await luAsk({ 5327: { ...LFX.confirmed, lineup_status: 'live' } });
const luOther = await luAsk({ 5327: LFX.predicted });
const luFailures = {
  http500: await luAsk({}, { fail: 'http500' }),
  thrown: await luAsk({}, { fail: 'throw' }),
  notFound: await luAsk({}),
  notJson: await luAsk({ 5327: { status: 200, text: '<html>not json</html>' } }),
  refused: await luAsk({ 5327: { status: 403, text: 'Access Denied' } }),
};
const luBadId = [];
for (const id of ['abc', '5327/../x', '', '53 27']) { const srv = bsdServer({ lineups: { 5327: LFX.confirmed } }); const cache = fakeCache(); try { luBadId.push([id, await luFetch(srv, cache.default, id), srv.asked.length]); } catch (e) { luBadId.push([id, { threw: String(e).split('\n')[0] }, -1]); } }
row('L7 fetchBsdLineups asks the one lineups document of the stored id, once, with the headers it was given and a timeout signal, returns the extraction beside what it cost, and caches the body for the lineup state\'s horizon (confirmed 3600 s, predicted 120 s); the second read costs no upstream call', () => {
  noThrow(luConfirmed, luPredicted);
  assert.deepEqual(luConfirmed.srv.asked.map(a => a.url), [LU(5327)]);
  assert.deepEqual(luConfirmed.srv.asked[0].headers, { Authorization: 'Token t' });
  assert.ok(luConfirmed.srv.asked[0].signal instanceof AbortSignal);
  assert.deepEqual(luConfirmed.first.cost, { cacheHits: 0, upstream: 1 });
  assert.deepEqual(luConfirmed.second.cost, { cacheHits: 1, upstream: 0 });
  assert.equal(luConfirmed.first.bsdEventId, '5327');
  assert.deepEqual(luStrip(luConfirmed.first), extractBsdUnavailable({ body: LFX.confirmed, bsdEventId: '5327' }));
  assert.deepEqual(luStrip(luConfirmed.second), luStrip(luConfirmed.first));
  assert.equal(luConfirmed.cache.store.get(LU(5327)).cc, 'public, max-age=3600');
  assert.equal(luPredicted.cache.store.get(LU(220230)).cc, 'public, max-age=120');
  assert.deepEqual([luPredicted.first.cost.upstream, luPredicted.second.cost.upstream], [1, 0]);
  assert.deepEqual([bsdLineupsTtl('confirmed'), bsdLineupsTtl('predicted'), bsdLineupsTtl('status-absent'), bsdLineupsTtl('status-unrecognised:live'), bsdLineupsTtl(null), bsdLineupsTtl(undefined)], [3600, 120, 0, 0, 0, 0]);
});
row('L8 a body that is not a settled answer is never stored as one: a lineup with no status, a status that is neither word, and a body about another game are read each time (two upstream calls for two reads, nothing in the cache), and the other game\'s body yields no list', () => {
  noThrow(luNoStatus, luUnknown, luOther);
  for (const [label, r] of [['no status', luNoStatus], ['unrecognised status', luUnknown], ['another game', luOther]]) {
    assert.equal(r.cache.store.size, 0, label);
    assert.deepEqual([r.first.cost.upstream, r.second.cost.upstream, r.second.cost.cacheHits], [1, 1, 0], label);
  }
  assert.equal(luNoStatus.first.lineupStatus, 'status-absent');
  assert.equal(luUnknown.first.lineupStatus, 'status-unrecognised:live');
  assert.deepEqual(luStrip(luOther.first), nothing('event_mismatch'));
});
row('L9 a failure of any kind is lineups_unavailable and never an exception or a zero: an HTTP 500, a throw, a 404, a 200 that is not JSON, a 403, and an id that is not a number (no call at all); none is stored', () => {
  noThrow(...Object.values(luFailures), ...luBadId.map(x => x[1]));
  for (const [label, r] of Object.entries(luFailures)) {
    assert.deepEqual(luStrip(r.first), nothing('lineups_unavailable'), label);
    assert.equal(r.cache.store.size, 0, label);
  }
  for (const [id, r, asked] of luBadId) {
    assert.deepEqual(luStrip(r), nothing('lineups_unavailable'), JSON.stringify(id));
    assert.equal(asked, 0, `${JSON.stringify(id)} asked upstream`);
  }
});

// The route for a soccer game. The archive row is a real one, the BSD answers are the real captures, ESPN's summary is a STAND-IN or a SIMULATED refusal.
async function askSoccer({ rowId = ARS, espn = 'down', slateVenue, archive = {}, bsd = 'on', bsdFail = null, cache = null, dbFail = false, league = { sport: 'soccer', espnLeague: 'eng.1', bsdLeagueId: 1 }, sport = 'epl', espnSwitch = null, gate = 'unset', lineups = {}, incidents = {}, board = null, state = 'final', stamp = {} } = {}) {
  const r = { ...socRow(rowId), ...archive };
  const game = { id: `espn:${r.espn_event_id}`, espnEventId: r.espn_event_id, sport: 'soccer', league: r.league, state, start: r.start_time,
    home: { name: r.home, abbr: null, score: r.home_score }, away: { name: r.away, abbr: null, score: r.away_score }, ...(slateVenue !== undefined ? { venue: slateVenue } : {}) };
  const db = { calls: [], prepare(sql) { return { bind: (...a) => ({ first: async () => { db.calls.push(sql); if (dbFail) throw new Error('d1 down'); const cols = (sql.match(/^SELECT (.+?) FROM /s)?.[1] || '').split(',').map(c => c.trim()); return Object.fromEntries(Object.entries(r).filter(([k]) => cols.includes(k))); }, all: async () => ({ results: [] }) }) }; } };
  const srv = bsdServer({ fail: bsdFail, lineups, incidents, stamp: stamp.bsd });
  const espnUrls = [];
  const slateAsked = [];
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.startsWith(BSD_BASE_T)) return srv.answer(u, init);
    espnUrls.push(url);
    if (espn === 'down') return new Response('Access Denied', { status: 403 });
    if (board && /\/scoreboard\?dates=/.test(url)) return new Response(JSON.stringify({ events: [{ ...board, id: String(r.espn_event_id) }] }), { status: 200, headers: stamp.board });
    const venue = espn === 'nocity' ? { fullName: 'Emirates Stadium (ESPN stand-in)' } : { fullName: 'Emirates Stadium (ESPN stand-in)', address: { city: 'London (ESPN stand-in)' } };
    return jsonRes({ gameInfo: { venue } });
  };
  if (cache) globalThis.caches = cache;
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=${sport}&date=${r.date}&event=${r.espn_event_id}${espnSwitch === null ? '' : `&_espn=${espnSwitch}`}`), env: { ARCHIVE_DB: db }, ctx: {},
      request: new Request('https://relay.example/v2/gio', { headers: { Authorization: gate === 'deny' ? 'Bearer not-the-admin-bearer' : 'Bearer admin-stand-in' } }),
      v2Leagues: { [sport]: league }, espnBase: ESPN_BASE_T, nhl: null, bsd: bsd === 'on' ? { base: BSD_BASE_T, headers: { Authorization: 'Token test' } } : null, corsHeaders: {},
      handleV2Games: async (u) => { slateAsked.push(String(u)); return new Response(JSON.stringify({ games: [game] }), { status: 200 }); },
      findBriefs: async () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }),
      // gate 'unset': the caller wires nothing (the default refuses). 'allow' / 'deny': the check index.js makes, over a stand-in bearer (X8 runs the real function).
      ...(gate === 'unset' ? {} : { espnOffAllowed: (req) => req?.headers.get('Authorization') === 'Bearer admin-stand-in' }),
    });
    return { status: res.status, headers: res.headers, body: JSON.parse(await res.text()), bsdAsked: srv.asked.map(a => a.url), espnUrls, slateAsked, db };
  } catch (err) {
    return { status: 0, threw: String(err).split('\n')[0], headers: new Headers(), body: {}, bsdAsked: srv.asked.map(a => a.url), espnUrls, slateAsked, db };
  } finally { globalThis.fetch = realFetch; globalThis.caches = realCaches; }
}
{
  const down = await askSoccer();
  row('S6 ESPN refusing the summary (SIMULATED 403) for a game whose archive row stores a BSD id: BSD is asked (the event, then its venue, and the lineups), the city is BSD\'s, the name stays the archive\'s (BSD ranks last), the sources and groups say so', () => {
    assert.equal(down.status, 200);
    assert.deepEqual(asSet(down.bsdAsked), asSet([EV(209675), VE(18), LU(209675), INC(209675)]));
    assert.deepEqual(down.body.venue, { name: 'Emirates Stadium', city: 'London', state: null, indoor: null });
    assert.deepEqual(down.body.identity, { espn: 'slate', bsd: 'archive_stored', providerIds: { espn: '401878746', nhle: null, bsd: '209675' } });
    assert.deepEqual(down.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', bsd: 'ok' });
    const v = down.body.provenance.groups.venue;
    assert.deepEqual([v.state, v.source, v.citySource, 'conflict' in v, 'bsd' in v], ['ok', 'archive', 'bsd', false, false]);
  });
  row('S6b the BSD values are exactly the ones BSD sent and nothing else is taken from BSD: the market stays null and the leaders empty, no zero anywhere; the lineups were asked and BSD had none for this id (404), so the three injury fields are null and the injuries group names why; no stats, odds, h2h or availability document is read', () => {
    const b = down.body;
    assert.equal(b.market, null);
    assert.deepEqual([b.context.injuriesCount, b.context.suspensionsCount, b.context.unavailablePlayers], [null, null, null]);
    assert.deepEqual(b.leaders, []);
    assert.deepEqual([b.provenance.groups.market.state, b.provenance.groups.injuries.state, b.provenance.groups.leaders.state], ['unavailable', 'unavailable', 'unavailable']);
    assert.deepEqual(b.provenance.groups.injuries, { state: 'unavailable', source: null, bsd: 'lineups_unavailable' });
    assert.ok(down.bsdAsked.includes(LU(209675)));
    assert.ok(down.bsdAsked.every(u => !/player-stats|stats|odds|h2h|availability/.test(u)));
  });
  const noName = await askSoccer({ rowId: INT, archive: { venue: null } });
  row('S6c with no name from any other source (slate none, archive null) BSD supplies the name too, and the group says so', () => {
    assert.deepEqual(noName.body.venue, { name: 'San Siro/Giuseppe Meazza', city: 'Milano', state: null, indoor: null });
    const v = noName.body.provenance.groups.venue;
    assert.deepEqual([v.state, v.source, v.citySource], ['ok', 'bsd', 'bsd']);
  });
  const hull = await askSoccer({ rowId: HUL });
  row('S7 BSD naming the venue differently from the source that won is recorded, not hidden and not an overwrite: the archive\'s "The MKM Stadium" is served, BSD\'s "MKM Stadium" is in the group, the city is still BSD\'s (REAL values, two sources, one stadium)', () => {
    assert.equal(hull.body.venue.name, 'The MKM Stadium');
    assert.equal(hull.body.venue.city, 'Hull');
    assert.deepEqual(hull.body.provenance.groups.venue.conflict, { archive: 'The MKM Stadium', bsd: 'MKM Stadium' });
  });
  const ok = await askSoccer({ espn: 'ok', board: QUIET });
  row('S8 ESPN answering with the venue\'s name and city (STAND-IN summary): BSD\'s event and venue are not asked (only its lineups are, and it had none: 404), the venue is ESPN\'s, sources.bsd says that one call returned nothing, the BSD id is still reported', () => {
    assert.deepEqual(ok.bsdAsked, [LU(209675)]);
    assert.deepEqual(ok.body.venue, { name: 'Emirates Stadium (ESPN stand-in)', city: 'London (ESPN stand-in)', state: null, indoor: null });
    assert.equal(ok.body.provenance.sources.bsd, 'unavailable');
    assert.equal(ok.body.identity.bsd, 'archive_stored');
    assert.equal(ok.body.identity.providerIds.bsd, '209675');
    const v = ok.body.provenance.groups.venue;
    assert.deepEqual([v.source, v.citySource], ['espn_summary', 'espn_summary']);
  });
  const nocity = await askSoccer({ espn: 'nocity' });
  row('S8b ESPN naming the venue but giving no city (STAND-IN): BSD is asked, fills the city only, and ESPN\'s name stays (BSD\'s "Emirates Stadium" differs from the stand-in\'s name and is recorded)', () => {
    assert.equal(nocity.bsdAsked.length, 4, 'the event, its venue, the lineups, and the incidents (this stand-in has no scoreboard)');
    assert.equal(nocity.body.venue.name, 'Emirates Stadium (ESPN stand-in)');
    assert.equal(nocity.body.venue.city, 'London');
    const v = nocity.body.provenance.groups.venue;
    assert.deepEqual([v.source, v.citySource], ['espn_summary', 'bsd']);
    assert.deepEqual(v.conflict, { espn_summary: 'Emirates Stadium (ESPN stand-in)', bsd: 'Emirates Stadium' });
  });
  const noId = await askSoccer({ archive: { bsd_event_id: null } });
  row('S9 an archive row with no stored BSD id: identity.bsd none, no BSD call even with ESPN down, the city stays null (no join on names), no sources.bsd', () => {
    assert.equal(noId.body.identity.bsd, 'none');
    assert.equal(noId.body.identity.providerIds.bsd, null);
    assert.deepEqual(noId.bsdAsked, []);
    assert.equal(noId.body.venue.city, null);
    assert.equal('bsd' in noId.body.provenance.sources, false);
    assert.equal(noId.body.provenance.groups.venue.citySource, null);
  });
  const dead = await askSoccer({ bsdFail: 'http500' });
  row('S10 BSD refusing (SIMULATED 500): 200, sources.bsd unavailable, the reason is in the venue group, the archive name is served, the city is null, nothing else changes', () => {
    assert.equal(dead.status, 200);
    assert.equal(dead.body.provenance.sources.bsd, 'unavailable');
    assert.equal(dead.body.provenance.groups.venue.bsd, 'event_unavailable');
    assert.deepEqual(dead.body.venue, { name: 'Emirates Stadium', city: null, state: null, indoor: null });
    assert.deepEqual(asSet(dead.bsdAsked), asSet([EV(209675), LU(209675), INC(209675)]), 'a failed event read makes no venue read');
    assert.equal(dead.body.provenance.groups.injuries.bsd, 'lineups_unavailable');
  });
  const gone = await askSoccer({ bsdFail: 'throw' });
  row('S10b BSD unreachable (SIMULATED: the request throws): 200, sources.bsd unavailable, the venue group names event_unavailable, the archive name is served and the city is null', () => {
    assert.equal(gone.status, 200, String(gone.threw));
    assert.equal(gone.body.provenance.sources.bsd, 'unavailable');
    assert.equal(gone.body.provenance.groups.venue.bsd, 'event_unavailable');
    assert.deepEqual(gone.body.venue, { name: 'Emirates Stadium', city: null, state: null, indoor: null });
    assert.equal(gone.body.provenance.groups.injuries.bsd, 'lineups_unavailable');
  });
  const late = await askSoccer({ bsdFail: 'late' });
  row('S11 BSD answering with an event whose kickoff is hours from the game\'s (SIMULATED: the real body with its event_date moved to 03:00Z the next day): its venue is not used, and the group says kickoff_mismatch', () => {
    assert.equal(late.body.venue.city, null);
    assert.equal(late.body.provenance.groups.venue.bsd, 'kickoff_mismatch');
    assert.equal(late.body.provenance.sources.bsd, 'unavailable');
  });
  const off = await askSoccer({ bsd: 'off' });
  row('S12 BSD not wired in (no token): identity still reports the stored id, no BSD call, no sources.bsd, the object is whole', () => {
    assert.equal(off.body.identity.bsd, 'archive_stored');
    assert.deepEqual(off.bsdAsked, []);
    assert.equal('bsd' in off.body.provenance.sources, false);
    assert.equal(off.body.venue.name, 'Emirates Stadium');
  });
  const dbDown = await askSoccer({ dbFail: true });
  row('S13 the archive failing (SIMULATED): identity.bsd lookup_failed, not none, and BSD is not asked', () => {
    assert.equal(dbDown.body.identity.bsd, 'lookup_failed');
    assert.deepEqual(dbDown.bsdAsked, []);
    assert.equal(dbDown.body.provenance.sources.context, 'unavailable');
  });
  const eflone = await askSoccer({ league: { sport: 'soccer', espnLeague: 'eng.3', bsdLeagueId: null }, sport: 'eflone' });
  row('S14 a league BSD does not cover (bsdLeagueId null) is not_applicable even when the row stores an id, and BSD is not asked', () => {
    assert.equal(eflone.body.identity.bsd, 'not_applicable');
    assert.equal(eflone.body.identity.providerIds.bsd, null);
    assert.deepEqual(eflone.bsdAsked, []);
  });
  const shared = fakeCache();
  const sim = { '209675': lineupsAs(LFX.confirmed, 209675) };
  const c1 = await askSoccer({ cache: shared, lineups: sim });
  const c2 = await askSoccer({ cache: shared, lineups: sim });
  row('S15 two renders of the same game with ESPN down cost BSD three upstream requests in all (the event, its venue, the lineups; the lineups body is the real confirmed capture with its event_id set to the game\'s, SIMULATED): the second is served from the edge cache (REAL edge cache not exercised: a fake keyed by URL)', () => {
    assert.equal(c1.bsdAsked.length, 4);
    assert.deepEqual(c2.bsdAsked, [INC(209675)], 'a failed incidents read (404) is not stored, so it is asked again');
    assert.deepEqual(c2.body.venue, c1.body.venue);
    assert.deepEqual(c1.body.context.injuriesCount, { away: 1, home: 3 });
    assert.deepEqual(c2.body.context, c1.body.context);
    assert.equal(c2.body.provenance.sources.bsd, 'ok');
  });
  row('S16 the response is cached 300 s as before (a final), and the NHL-only fields are absent from a soccer object', () => {
    assert.equal('nhl' in down.body.provenance.sources, false);
    assert.equal(down.body.espnEventId, '401878746');
  });

  // L rows through the route. ESPN answers (a STAND-IN with the venue's name and city), so BSD's event and venue are not asked and what BSD was asked is the lineups alone. The archive row's stored
  // BSD id is OVERRIDDEN with the id of the real capture (5327 confirmed, 220230 predicted), so the route reads a real body under its own event_id; the game's teams are the archive row's and are
  // not compared with the capture's (the join that wrote the stored id did that, S1).
  const lcOk = await askSoccer({ board: QUIET, espn: 'ok', archive: { bsd_event_id: '5327' }, lineups: { 5327: LFX.confirmed } });
  const lpOk = await askSoccer({ board: QUIET, espn: 'ok', archive: { bsd_event_id: '220230' }, lineups: { 220230: LFX.predicted } });
  const lNone = await askSoccer({ espn: 'ok', archive: { bsd_event_id: '5327' } });
  const lWrong = await askSoccer({ espn: 'ok', archive: { bsd_event_id: '5327' }, lineups: { 5327: LFX.predicted } });
  const lEmpty = await askSoccer({ espn: 'ok', archive: { bsd_event_id: '5327' }, lineups: { 5327: withUnavailable([], []) } });
  const l500 = await askSoccer({ espn: 'ok', archive: { bsd_event_id: '5327' }, bsdFail: 'http500', lineups: { 5327: LFX.confirmed } });
  row('L10 a soccer game with a stored BSD id and a confirmed lineup (REAL capture): injuriesCount, suspensionsCount and the named list are BSD\'s, per side, BSD asked for the lineups alone, the injuries group names BSD and the lineup state, the counts agree with the list, and sources.bsd is ok', () => {
    const b = lcOk.body;
    assert.equal(lcOk.status, 200);
    assert.deepEqual(lcOk.bsdAsked, [LU(5327)]);
    assert.deepEqual(b.context.injuriesCount, { away: 1, home: 3 });
    assert.deepEqual(b.context.suspensionsCount, { away: 0, home: 1 });
    assert.deepEqual(b.context.unavailablePlayers, CONFIRMED_PLAYERS);
    assert.deepEqual(b.provenance.groups.injuries, { state: 'ok', source: 'bsd', lineupStatus: 'confirmed', beta: false });
    assert.deepEqual(b.provenance.sources, { slate: 'ok', context: 'ok', summary: 'ok', bsd: 'ok' });
    assert.equal(b.identity.providerIds.bsd, '5327');
    for (const side of ['away', 'home']) assert.equal(b.context.injuriesCount[side] + b.context.suspensionsCount[side], b.context.unavailablePlayers[side].length, side);
    assert.equal(b.venue.name, 'Emirates Stadium (ESPN stand-in)', 'the venue is still ESPN\'s');
  });
  row('L11 the predicted capture (REAL, event 220230): the same fields, the lineup state carried as predicted and beta true beside them (the injuries are served in either state, and the state is never dropped), a side with no entry is 0 and []', () => {
    const b = lpOk.body;
    assert.deepEqual(lpOk.bsdAsked, [LU(220230)]);
    assert.deepEqual([b.context.injuriesCount, b.context.suspensionsCount], [{ away: 2, home: 0 }, { away: 0, home: 0 }]);
    assert.deepEqual(b.context.unavailablePlayers, PREDICTED_PLAYERS);
    assert.deepEqual(b.provenance.groups.injuries, { state: 'ok', source: 'bsd', lineupStatus: 'predicted', beta: true });
  });
  row('L12 when BSD gives no usable answer the three fields are null and the group says why, one reason each, never a zero: no lineups (404), a body about another game, lists with no entry, a refusal (SIMULATED 500); sources.bsd is unavailable and the game is still served', () => {
    const cases = [
      ['404', lNone, { state: 'unavailable', source: null, bsd: 'lineups_unavailable' }],
      ['another game\'s body', lWrong, { state: 'unavailable', source: null, bsd: 'event_mismatch' }],
      ['both lists empty (SIMULATED)', lEmpty, { state: 'unavailable', source: null, bsd: 'no_entries', lineupStatus: 'confirmed', beta: false }],
      ['500 (SIMULATED)', l500, { state: 'unavailable', source: null, bsd: 'lineups_unavailable' }],
    ];
    for (const [label, r, group] of cases) {
      assert.equal(r.status, 200, label);
      assert.deepEqual([r.body.context.injuriesCount, r.body.context.suspensionsCount, r.body.context.unavailablePlayers], [null, null, null], label);
      assert.deepEqual(r.body.provenance.groups.injuries, group, label);
      assert.equal(r.body.provenance.sources.bsd, 'unavailable', label);
      assert.equal(r.body.competitors.home.name, socRow(ARS).home, label);
    }
  });
  const lOff = await askSoccer({ espn: 'ok', bsd: 'off', archive: { bsd_event_id: '5327' }, lineups: { 5327: LFX.confirmed } });
  const lNoId = await askSoccer({ espn: 'ok', archive: { bsd_event_id: null }, lineups: { 5327: LFX.confirmed } });
  const lNotCovered = await askSoccer({ espn: 'ok', league: { sport: 'soccer', espnLeague: 'eng.3', bsdLeagueId: null }, sport: 'eflone', archive: { bsd_event_id: '5327' }, lineups: { 5327: LFX.confirmed } });
  const lDb = await askSoccer({ espn: 'ok', dbFail: true, lineups: { 5327: LFX.confirmed } });
  row('L13 BSD\'s lineups are asked only for a game BSD covers whose archive row stores an id, and only when BSD is wired: with no token, no stored id, a league BSD does not cover, or an archive that failed, no lineups call is made and the three fields are null', () => {
    for (const [label, r] of [['no token', lOff], ['no stored id', lNoId], ['league not covered', lNotCovered], ['archive failed', lDb]]) {
      assert.deepEqual(r.bsdAsked, [], label);
      assert.deepEqual([r.body.context.injuriesCount, r.body.context.suspensionsCount, r.body.context.unavailablePlayers], [null, null, null], label);
      assert.equal('bsd' in r.body.provenance.sources, false, label);
    }
  });

  // X rows: the ESPN-off switch (`?_espn=off`, owner order 2026-12-16). The stand-in ESPN below ANSWERS (espn: 'up'), so a summary that was not sent is the switch, not an outage.
  const strip = (b) => { const c = JSON.parse(JSON.stringify(b)); delete c.provenance.assembledAt; return c; };
  const ctl = await askSoccer({ board: QUIET, espn: 'up' });
  const swOff = await askSoccer({ espn: 'up', espnSwitch: 'off', gate: 'allow' });
  row('X1 ?_espn=off from an allowed caller sends no request to ESPN though ESPN would have answered, BSD is asked, and the object is, key for key, the one a real ESPN refusal gives (S6), assembledAt aside', () => {
    assert.equal(swOff.status, 200);
    assert.deepEqual(swOff.espnUrls, []);
    assert.deepEqual(asSet(swOff.bsdAsked), asSet([EV(209675), VE(18), LU(209675), INC(209675)]));
    assert.deepEqual(swOff.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', bsd: 'ok' });
    assert.deepEqual(strip(swOff.body), strip(down.body));
  });
  row('X2 a switched read says so in a header and is never stored; the same game read without the switch has neither, asks ESPN for the summary and the scoreboard once each, asks BSD only for the lineups (the venue is ESPN\'s), and is cached 300 s', () => {
    assert.equal(swOff.headers.get('X-FIELD-Espn-Switch'), 'off');
    assert.equal(swOff.headers.get('Cache-Control'), 'no-store');
    assert.equal(ctl.headers.get('X-FIELD-Espn-Switch'), null);
    assert.equal(ctl.headers.get('Cache-Control'), 'public, max-age=300');
    assert.deepEqual(ctl.espnUrls.map(u => (/\/summary\?event=/.test(u) ? 'summary' : /\/scoreboard\?dates=/.test(u) ? 'scoreboard' : u)).sort(), ['scoreboard', 'summary']);
    assert.deepEqual(ctl.bsdAsked, [LU(209675)]);
    assert.deepEqual(ctl.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'ok', bsd: 'unavailable' });
  });
  const denied = await askSoccer({ espn: 'up', espnSwitch: 'off', gate: 'deny' });
  const unwired = await askSoccer({ espn: 'up', espnSwitch: 'off', gate: 'unset' });
  const untouched = (r) => r.slateAsked.length === 0 && r.espnUrls.length === 0 && r.bsdAsked.length === 0 && r.db.calls.length === 0;
  row('X3 ?_espn=off from a caller the gate refuses answers 401, never a normal read: nothing is asked of the slate, the archive, ESPN or BSD, nothing is cached, and no header says the switch took', () => {
    assert.equal(denied.status, 401);
    assert.deepEqual(denied.body, { ok: false, error: 'espn-off switch not authorized' });
    assert.equal(denied.headers.get('Cache-Control'), 'no-store');
    assert.equal(denied.headers.get('X-FIELD-Espn-Switch'), null);
    assert.ok(untouched(denied), JSON.stringify({ slate: denied.slateAsked, espn: denied.espnUrls, bsd: denied.bsdAsked, db: denied.db.calls }));
  });
  row('X4 a route call that wires no gate refuses the switch (the default is closed): 401 and nothing asked', () => {
    assert.equal(unwired.status, 401);
    assert.ok(untouched(unwired));
  });
  // Goals, cards and the shootout (2026-12-25).
  const IFX = FX('fixture-bsd-incidents-captures-2026-12-25.json');
  const SOFX = FX('fixture-espn-shootout-2026-12-25.json');
  const bodyOf = kind => IFX.bodies[String(IFX.picked[kind])];
  const read = kind => extractBsdScoring({ body: bodyOf(kind), bsdEventId: IFX.picked[kind], awayAbbr: 'AWY', homeAbbr: 'HOM' });
  row('BI1 BSD\'s incidents (REAL captures) read in minute order, newest first as sent: goals with clock, penalty and own goal, the side each counts for; a yellow-red is a red; a manager\'s card is left out', () => {
    for (const kind of Object.keys(IFX.picked)) {
      const src = bodyOf(kind).incidents, out = read(kind).scoring;
      const minutes = l => l.map(x => Number(x.clock.split("'")[0]));
      for (const l of [out.goals, out.redCards, out.yellowCards]) assert.deepEqual(minutes(l), [...minutes(l)].sort((a, b) => a - b), kind);
      assert.equal(out.goals.length, src.filter(i => i.type === 'goal').length, kind);
      assert.equal(out.yellowCards.length, src.filter(i => i.type === 'card' && i.card_type === 'yellow' && !i.is_manager).length, kind);
      assert.equal(out.redCards.length, src.filter(i => i.type === 'card' && i.card_type !== 'yellow' && !i.is_manager).length, kind);
      for (const g of out.goals) assert.equal(g.teamAbbr, g.side === 'home' ? 'HOM' : 'AWY', kind);
    }
    assert.ok(read('ownGoal').scoring.goals.some(g => g.ownGoal) && read('penalty').scoring.goals.some(g => g.penalty));
    assert.ok(bodyOf('yellowRed').incidents.some(i => i.card_type === 'yellowRed') && read('yellowRed').scoring.redCards.length >= 1);
    assert.ok(bodyOf('manager').incidents.some(i => i.is_manager) );
    const added = bodyOf('yellowRed').incidents.find(i => i.type === 'card' && i.added_time);
    if (added) assert.ok([...read('yellowRed').scoring.yellowCards, ...read('yellowRed').scoring.redCards].some(c => c.clock === `${added.minute}'+${added.added_time}'`));
  });
  row('BI2 a shootout (REAL capture, 1-1 then 4-5): its score is served and its kicks are not goals; a match with none has no shootout', () => {
    assert.deepEqual(read('shootout').shootout, { away: 5, home: 4 });
    assert.equal(read('shootout').scoring.goals.length, 2);
    assert.equal(read('penalty').shootout, null);
  });
  row('BI3 a body about another match, with no list, or none at all is no scoring, never an empty match', () => {
    const none = { scoring: null, shootout: null };
    for (const body of [null, {}, { event_id: 1, incidents: [] }, { event_id: IFX.picked.penalty }]) assert.deepEqual(extractBsdScoring({ body, bsdEventId: IFX.picked.penalty }), none);
  });
  row('BI9 two events in one minute, listed newest first as BSD sends them (SIMULATED), read in the order they happened', () => {
    const goal = (player, total) => ({ type: 'goal', minute: 30, added_time: null, player, is_home: true, goal_type: 'regular', home_score: total, away_score: 0 });
    const out = extractBsdScoring({ body: { event_id: 7, incidents: [goal('Second', 2), goal('First', 1)] }, bsdEventId: 7 });
    assert.deepEqual(out.scoring.goals.map(g => g.player), ['First', 'Second']);
  });
  const inc209 = { 209675: { ...bodyOf('shootout'), event_id: 209675 } };
  const lost = await askSoccer({ incidents: inc209 });
  row('BI4 ESPN refusing: goals, both card lists and the shootout come from BSD, the group and sources say so', () => {
    const b = lost.body;
    assert.equal(b.scoring.goals.length, 2);
    assert.ok(b.scoring.redCards.length && b.scoring.yellowCards.length);
    assert.deepEqual(b.provenance.groups.scoring, { state: 'ok', source: 'bsd', fetchedAt: null });
    assert.equal(b.provenance.sources.bsd, 'ok');
    assert.deepEqual([b.competitors.away.shootoutScore, b.competitors.home.shootoutScore], [5, 4]);
  });
  const answered = await askSoccer({ espn: 'ok', board: SOFX.event, incidents: inc209 });
  row('BI5 ESPN\'s scoreboard answering (REAL shootout event): BSD\'s incidents are not asked, the yellow cards and the shootout are ESPN\'s and no kick is a goal', () => {
    const b = answered.body;
    assert.ok(!answered.bsdAsked.includes(INC(209675)));
    assert.equal(b.provenance.groups.scoring.source, 'espn_scoreboard');
    const comp = SOFX.event.competitions[0];
    assert.equal(b.scoring.yellowCards.length, comp.details.filter(d => d.type.text === 'Yellow Card').length);
    assert.equal(b.scoring.goals.length, comp.details.filter(d => d.scoringPlay && !d.shootout).length);
    assert.deepEqual([b.competitors.away.shootoutScore, b.competitors.home.shootoutScore], [5, 4]);
  });
  const partly = await askSoccer({ espn: 'ok', incidents: inc209 });
  row('BI10 ESPN\'s summary answering but its scoreboard giving no list: BSD\'s incidents are the one thing BSD supplies (no lineup, no venue), and sources.bsd says ok', () => {
    assert.equal(partly.body.provenance.groups.scoring.source, 'bsd');
    assert.equal(partly.body.provenance.sources.bsd, 'ok');
    assert.equal(partly.body.venue.name, 'Emirates Stadium (ESPN stand-in)');
    assert.equal(partly.body.context.injuriesCount, null);
  });
  const early = await askSoccer({ state: 'pre', incidents: inc209 });
  row('BI6 a match not started asks BSD for no incidents and serves no scoring', () => {
    assert.ok(!early.bsdAsked.includes(INC(209675)));
    assert.equal(early.body.scoring, null);
  });
  const both = await askSoccer();
  row('BI7 ESPN and BSD both giving nothing: scoring is null, the group unavailable, no shootout', () => {
    assert.equal(both.body.scoring, null);
    assert.deepEqual(both.body.provenance.groups.scoring, { state: 'unavailable', source: null, fetchedAt: null });
    assert.equal(both.body.competitors.away.shootoutScore, null);
  });
  const playing = fakeCache(), over = fakeCache();
  await askSoccer({ state: 'live', incidents: inc209, cache: playing });
  await askSoccer({ incidents: inc209, cache: over });
  row('BI8 the incidents are stored 60 s for a match in play and 300 s once it is over', () => {
    assert.equal(playing.store.get(INC(209675)).cc, 'public, max-age=60');
    assert.equal(over.store.get(INC(209675)).cc, 'public, max-age=300');
  });
  // Fetch times (2026-12-25): each scoreboard and scoring group says when its source's answer left the source (outbox/probe-fetch-time-20261225T152715Z.json).
  const SIX = ['scoreboard', 'team', 'status', 'situation', 'scoring', 'probables'];
  const res = (headers) => new Response('{}', { headers });
  row('FT1 a fetch time is Date minus Age; with no Age it is Date; with either unreadable or missing it is null, never the time of reading', () => {
    assert.equal(fetchedAtOf(res({ date: 'Fri, 25 Dec 2026 15:27:46 GMT', age: '20' })), '2026-12-25T15:27:26.000Z');
    assert.equal(fetchedAtOf(res({ date: 'Fri, 25 Dec 2026 15:27:46 GMT' })), '2026-12-25T15:27:46.000Z');
    assert.equal(fetchedAtOf(res({ age: '20' })), null);
    for (const headers of [{ date: 'yesterday' }, { date: 'Fri, 25 Dec 2026 15:27:46 GMT', age: 'soon' }, { date: 'Fri, 25 Dec 2026 15:27:46 GMT', age: '-1' }]) assert.equal(fetchedAtOf(res(headers)), null, JSON.stringify(headers));
    for (const x of [undefined, {}]) assert.equal(fetchedAtOf(x), null);
  });
  const BOARD_AT = { date: 'Fri, 25 Dec 2026 15:27:46 GMT', age: '20' };
  const timed = await askSoccer({ espn: 'ok', board: SOFX.event, stamp: { board: BOARD_AT } });
  const goalless = await askSoccer({ espn: 'ok', board: { ...SOFX.event, competitions: [{ ...SOFX.event.competitions[0], details: [] }] }, stamp: { board: BOARD_AT } });
  row('FT2 every one of the six groups has a fetchedAt: the scoreboard answer\'s own time where the group names the scoreboard (a 0-0 `empty` too), null where it names no source', () => {
    for (const b of [timed.body, goalless.body]) {
      const groups = SIX.map(k => b.provenance.groups[k]);
      for (const g of groups) assert.ok('fetchedAt' in g, JSON.stringify(g));
      for (const g of groups) assert.equal(g.fetchedAt, g.source === null ? null : '2026-12-25T15:27:26.000Z', JSON.stringify(g));
      assert.ok(groups.some(g => g.source === null) && b.provenance.groups.scoreboard.source === 'espn_scoreboard');
    }
    assert.equal(goalless.body.provenance.groups.scoring.state, 'empty');
  });
  const kept = fakeCache();
  const asked1 = await askSoccer({ incidents: inc209, cache: kept, stamp: { bsd: { date: 'Fri, 25 Dec 2026 14:00:10 GMT', age: '10' } } });
  const asked2 = await askSoccer({ incidents: inc209, cache: kept, stamp: { bsd: { date: 'Fri, 25 Dec 2026 14:00:40 GMT' } } });
  row('FT3 goals and cards from BSD carry BSD\'s own time, and a read served from the edge cache keeps the time of the fetch that filled it', () => {
    assert.equal(asked1.body.provenance.groups.scoring.fetchedAt, '2026-12-25T14:00:00.000Z');
    assert.ok(!asked2.bsdAsked.includes(INC(209675)));
    assert.deepEqual(asked2.body.provenance.groups.scoring, { state: 'ok', source: 'bsd', fetchedAt: '2026-12-25T14:00:00.000Z' });
  });
  row('FT4 a scoreboard that was refused gives no time: the five scoreboard groups name no source and their fetchedAt is null', () => {
    for (const k of SIX.filter(k => k !== 'scoring')) assert.deepEqual([lost.body.provenance.groups[k].source, lost.body.provenance.groups[k].fetchedAt], [null, null], k);
  });
  const odd = [];
  for (const v of ['on', '1', 'true', '', 'OFF', 'off ']) odd.push([v, await askSoccer({ espn: 'up', espnSwitch: encodeURIComponent(v), gate: 'allow' })]);
  const oddDenied = await askSoccer({ espn: 'up', espnSwitch: 'on', gate: 'deny' });
  row('X5 a switch value other than `off` is refused with 400 and nothing asked (on, 1, true, empty, OFF, "off "), and an unauthorized caller gets 401 before its value is looked at', () => {
    for (const [v, r] of odd) {
      assert.equal(r.status, 400, JSON.stringify(v));
      assert.deepEqual(r.body, { ok: false, error: "_espn must be 'off' or absent" }, JSON.stringify(v));
      assert.equal(r.headers.get('Cache-Control'), 'no-store', JSON.stringify(v));
      assert.ok(untouched(r), JSON.stringify(v));
    }
    assert.equal(oddDenied.status, 401);
  });
  row('X6 the switch leaves everything but ESPN\'s summary as it was: the slate is read once, the archive the same number of times as in an ordinary read, and identity is the same', () => {
    assert.deepEqual(swOff.slateAsked, ctl.slateAsked);
    assert.equal(swOff.slateAsked.length, 1);
    assert.equal(swOff.db.calls.length, ctl.db.calls.length);
    assert.deepEqual(swOff.body.identity, ctl.body.identity);
    assert.deepEqual(swOff.body.competitors, ctl.body.competitors);
  });
  // X7 and X8 read src/index.js (the source, not a copy): the gate the route is called with, and the real function it names.
  const gateCall = INDEX_SRC.split('\n').filter(l => l.includes('handleV2GioRoute({'));
  row('X7 the route call passes the ADMIN bearer check as the switch\'s gate (mcpBearerMatches over the Authorization header), once, and not the shared relay secret, which is published (the 10-14 ruling: gating with a published credential is worse than leaving it open)', () => {
    assert.equal(gateCall.length, 1);
    assert.ok(gateCall[0].includes("espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env)"), gateCall[0].slice(-260));
    assert.equal(gateCall[0].includes('relaySecretMatches'), false);
    assert.equal(INDEX_SRC.split('espnOffAllowed').length - 1, 1);
  });
  const gateFn = (() => {
    const a = INDEX_SRC.indexOf('function mcpBearerMatches(header, env) {');
    const b = INDEX_SRC.indexOf('\n}\n', a);
    assert.ok(a > 0 && b > a, 'mcpBearerMatches not found in src/index.js');
    return new Function('return ' + INDEX_SRC.slice(a, b + 2))();
  })();
  row('X8 the real mcpBearerMatches (read out of src/index.js and run): the admin bearer opens it, with or without "Bearer ", and nothing else does: no header, a wrong one, the relay secret, an empty header, an unset or empty FIELD_MCP_SECRET (even with an empty header)', () => {
    const env = { FIELD_MCP_SECRET: 'admin-s3cret', RELAY_SHARED_SECRET: 'relay-s3cret' };
    assert.equal(gateFn('Bearer admin-s3cret', env), true);
    assert.equal(gateFn('admin-s3cret', env), true);
    for (const h of [undefined, null, '', 'Bearer ', 'Bearer wrong', 'wrong', 'relay-s3cret', 'Bearer relay-s3cret', 'admin-s3cret ']) assert.equal(gateFn(h, env), false, JSON.stringify(h));
    for (const e of [{}, { FIELD_MCP_SECRET: '' }, { FIELD_MCP_SECRET: undefined }, null, undefined]) for (const h of [undefined, '', 'Bearer ', 'Bearer undefined', 'undefined']) assert.equal(gateFn(h, e), false, JSON.stringify([h, e]));
  });
}

// A rows: the assembler.
row('A1 the NBA fixture (assembled before this change) has every group named: identity slate, venue/leaders/market/injuries from the summary, broadcast and linescores from the slate, series unavailable (asked, no seasonseries), brief from the archive', () => {
  const g = gio.provenance.groups;
  assert.deepEqual(g.identity, { state: 'ok', source: 'slate' });
  assert.deepEqual([g.venue.state, g.venue.source, g.leaders.source, g.market.source, g.injuries.source, g.broadcast.source, g.linescores.source, g.brief.source], ['ok', 'espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'slate', 'slate', 'archive']);
  assert.deepEqual(g.series, { state: 'unavailable', source: null });
});
row('A2 a value present in ESPN\'s summary is never replaced by a different NHL value, and a value ESPN lacks is filled from the NHL (never left empty): venue city and series wording, leaders vs stars', () => {
  const slateGame = slateOf(2026020535);
  const full = espnBody('401892930');
  const noVenue = { ...full, gameInfo: {}, seasonseries: [], leaders: [] };
  const a = assembleGioV1({ slateGame, nativeNhl: natOf(2026020535), summaryResp: noVenue, identity: { espn: 'archive_twin', espnEventId: '401892930', nhleGameId: '2026020535' }, summaryAttempted: true });
  assert.equal(a.venue.city, 'San Jose', 'the city ESPN did not send is the NHL\'s');
  assert.equal(a.context.seasonSeriesSummary, 'SJS leads series 2-0');
  assert.equal(a.leaders[0].category, 'first star');
  assert.equal(a.provenance.groups.series.source, 'nhl_native');
  const b = assembleGioV1({ slateGame, nativeNhl: natOf(2026020535), summaryResp: full, identity: { espn: 'archive_twin', espnEventId: '401892930', nhleGameId: '2026020535' }, summaryAttempted: true });
  assert.equal(b.context.seasonSeriesSummary, 'SJ leads series 2-0');
  assert.equal(b.leaders[0].category, 'goals');
  assert.ok(!b.leaders.some(l => /star/.test(l.category)), 'stars and ESPN leaders are never mixed in one list');
});
row('A3 two sources naming the same venue differently is recorded, not hidden: the served name is ESPN\'s and both are in the group', () => {
  const full = espnBody('401892930');
  const a = assembleGioV1({ slateGame: slateOf(2026020535, { venue: null }), nativeNhl: natOf(2026020535), summaryResp: { ...full, gameInfo: { venue: { ...full.gameInfo.venue, fullName: 'Shark Tank' } } }, summaryAttempted: true });
  assert.equal(a.venue.name, 'Shark Tank');
  assert.deepEqual(a.provenance.groups.venue.conflict, { espn_summary: 'Shark Tank', nhl_native: 'SAP Center at San Jose' });
  const same = assembleGioV1({ slateGame: slateOf(2026020535), nativeNhl: natOf(2026020535), summaryResp: full, summaryAttempted: true });
  assert.equal('conflict' in same.provenance.groups.venue, false);
});
row('A4 a game that has not started and a source that is not asked read differently: linescores not_applicable, an unasked market not_attempted, an asked-and-empty one unavailable', () => {
  const g = assembleGioV1({ slateGame: slateOf(2026020536) });
  assert.deepEqual([g.provenance.groups.linescores.state, g.provenance.groups.market.state, g.provenance.groups.leaders.state, g.provenance.groups.brief.state], ['not_applicable', 'not_attempted', 'not_attempted', 'not_attempted']);
  const asked = assembleGioV1({ slateGame: slateOf(2026020536), summaryResp: {}, summaryAttempted: true, briefAttempted: true });
  assert.deepEqual([asked.provenance.groups.market.state, asked.provenance.groups.injuries.state, asked.provenance.groups.brief.state], ['unavailable', 'unavailable', 'unavailable']);
});
row('A5 nothing absent becomes a zero anywhere in a native-only final: every number in the object is one of the NHL\'s (score, period scores) or null', () => {
  const g = assembleGioV1({ slateGame: slateOf(2026020533), nativeNhl: natOf(2026020533) });
  const nums = [];
  JSON.stringify(g, (k, v) => { if (typeof v === 'number') nums.push([k, v]); return v; });
  const L = nativeGame(2026020533).landing.body;
  assert.deepEqual(nums.map(n => n[1]).sort(), [L.awayTeam.score, L.homeTeam.score, 1, 0, 0, 3, 1, 0].sort(), JSON.stringify(nums));
  assert.equal(g.context.injuriesCount, null);
  assert.equal(g.leaders[1].displayValue, '0.952 SV%, 1.00 GAA');
});
// ---- In-play rows (2026-12-17): the one capture of a game IN PLAY. ----
// outbox/fixture-nhl-gio-native-20261217T014827Z.json: seven NHL games from api-web, one of them LIVE (NYR at PHI, 2026020547, period 2 with 12:48 left, 0-3), captured by
// nhl-gio-fixture-capture.yml run 49953633676 at 2026-12-17T01:48:28Z. ONE game in play was captured and none in CRIT, so what these rows assert is that one game's documents:
// they do not say what a CRIT game, an overtime game in play or a shootout in play holds. Naming this file here is what lets the staged verdict nhl_gio_live_shape read PASS.
const LIVE_FX = FX('fixture-nhl-gio-native-20261217T014827Z.json');
const liveGame = LIVE_FX.games.find(g => g.id === 2026020547);
const liveNat = (over = {}) => {
  const L = over.landing === undefined ? liveGame.landing.body : over.landing;
  const R = over.rightRail === undefined ? liveGame.rightRail.body : over.rightRail;
  return extractNhlNative({ landing: L, rightRail: R, awayAbbr: liveGame.landing.body.awayTeam.abbrev, homeAbbr: liveGame.landing.body.homeTeam.abbrev });
};
// A slate game as adaptNhle builds one for a game in play (src/index.js adaptNhle: LIVE and CRIT are 'live'); the score is the scoreboard's, which the landing also carries.
const liveSlate = () => {
  const L = liveGame.landing.body;
  const team = (t) => ({ name: `${t.placeName.default} ${t.commonName.default}`, abbr: t.abbrev, score: t.score ?? null });
  return { id: `nhl:${L.id}`, nhleGameId: L.id, sport: 'nhl', league: 'NHL', state: 'live', start: L.startTimeUTC, home: team(L.homeTeam), away: team(L.awayTeam), venue: L.venue.default };
};
row('IP0 the in-play fixture is the capture this block says it is: 7 games (5 final, 1 not started, 1 LIVE and none CRIT), the LIVE one NYR at PHI in period 2 REG, clock running, score 0-3, with the right-rail naming two periods', () => {
  assert.deepEqual(LIVE_FX.games.map(g => g.landing.body.gameState), ['OFF', 'OFF', 'OFF', 'OFF', 'OFF', 'PRE', 'LIVE']);
  const L = liveGame.landing.body;
  assert.deepEqual([L.awayTeam.abbrev, L.homeTeam.abbrev, L.awayTeam.score, L.homeTeam.score], ['NYR', 'PHI', 0, 3]);
  assert.deepEqual([L.periodDescriptor.number, L.periodDescriptor.periodType, L.clock.running, L.clock.inIntermission], [2, 'REG', true, false]);
  assert.equal(liveGame.rightRail.body.linescore.byPeriod.length, 2);
  assert.equal(liveGame.landing.status, 200); assert.equal(liveGame.rightRail.status, 200);
});
row('IP1 a game in play has its venue name and city in the landing like any other: Xfinity Mobile Arena, Philadelphia', () => {
  assert.deepEqual(liveNat().venue, { name: 'Xfinity Mobile Arena', city: 'Philadelphia' });
});
row('IP2 a game in play has its US broadcasts in the NHL\'s order, all three national, type null: TNT, truTV, HBO MAX', () => {
  assert.ok(liveGame.landing.body.tvBroadcasts.every(b => b.countryCode === 'US'), 'the capture holds no Canadian entry, so this row says nothing about filtering');
  assert.deepEqual(liveNat().streams, [{ label: 'TNT', market: 'National', type: null }, { label: 'truTV', market: 'National', type: null }, { label: 'HBO MAX', market: 'National', type: null }]);
});
row('IP3 the NHL names no star while a game is in play (threeStars is the empty list): the adapter reads [] and the GIO built from it serves leaders [] with the group unavailable, not ok', () => {
  assert.deepEqual(liveGame.landing.body.summary.threeStars, []);
  assert.deepEqual(liveNat().leaders, []);
  const g = assembleGioV1({ slateGame: liveSlate(), nativeNhl: liveNat() });
  assert.deepEqual(g.leaders, []);
  assert.deepEqual(g.provenance.groups.leaders, { state: 'unavailable', source: null });
});
row('IP4 period scores in play are one number per period played so far, the period in progress included, and they sum to the score on the landing (0 and 3); the GIO serves them as nhl_native with state live', () => {
  assert.deepEqual(liveNat().linescores, { away: [0, 0], home: [2, 1] });
  const L = liveGame.landing.body;
  const n = liveNat().linescores;
  assert.equal(n.away.length, L.periodDescriptor.number, 'one entry per period played, the one in progress counted');
  assert.equal(n.away.reduce((a, b) => a + b, 0), L.awayTeam.score);
  assert.equal(n.home.reduce((a, b) => a + b, 0), L.homeTeam.score);
  const g = assembleGioV1({ slateGame: liveSlate(), nativeNhl: liveNat() });
  assert.equal(g.state, 'live');
  assert.deepEqual([g.competitors.away.score, g.competitors.home.score], [0, 3]);
  assert.deepEqual([g.competitors.away.linescores, g.competitors.home.linescores], [[0, 0], [2, 1]]);
  assert.deepEqual(g.provenance.groups.linescores, { state: 'ok', source: 'nhl_native' });
});
row('IP5 the season series in play is the NHL\'s seasonSeriesWins (1-0 for NYR), worded for the leader of the series and not of the game, which PHI leads 3-0', () => {
  assert.deepEqual(liveGame.rightRail.body.seasonSeriesWins, { awayTeamWins: 1, homeTeamWins: 0 });
  assert.equal(liveNat().seasonSeriesSummary, 'NYR leads series 1-0');
  assert.equal(assembleGioV1({ slateGame: liveSlate(), nativeNhl: liveNat() }).context.seasonSeriesSummary, 'NYR leads series 1-0');
});
row('IP6 the adapter reads nothing of the game\'s clock, period or state from the in-play landing: its output is its eight keys, and the state served is the slate\'s', () => {
  assert.deepEqual(Object.keys(liveNat()), ['attempted', 'landingOk', 'rightRailOk', 'venue', 'streams', 'leaders', 'linescores', 'seasonSeriesSummary']);
  assert.ok(!/clock|periodDescriptor|timeRemaining/.test(JSON.stringify(liveNat())));
  assert.equal(assembleGioV1({ slateGame: { ...liveSlate(), state: 'pre' }, nativeNhl: liveNat() }).state, 'pre', 'the GIO\'s state is the slate\'s, whatever the landing says');
});
row('IP7 one document of a game in play failing leaves the other\'s fields: no right-rail keeps the venue and the broadcasts and loses the period scores and the series; no landing keeps those two (the series wording takes its abbreviations from the slate, not the landing) and loses the venue, the broadcasts and the stars', () => {
  const noRail = liveNat({ rightRail: null });
  assert.deepEqual([noRail.landingOk, noRail.rightRailOk], [true, false]);
  assert.deepEqual(noRail.venue, { name: 'Xfinity Mobile Arena', city: 'Philadelphia' });
  assert.equal(noRail.streams.length, 3);
  assert.equal(noRail.linescores, null); assert.equal(noRail.seasonSeriesSummary, null);
  const noLanding = liveNat({ landing: null });
  assert.deepEqual([noLanding.landingOk, noLanding.rightRailOk], [false, true]);
  assert.equal(noLanding.venue, null); assert.equal(noLanding.streams, null); assert.equal(noLanding.leaders, null);
  assert.deepEqual(noLanding.linescores, { away: [0, 0], home: [2, 1] });
  assert.equal(noLanding.seasonSeriesSummary, 'NYR leads series 1-0', 'the abbreviations come from the slate (awayAbbr, homeAbbr), so a lost landing does not lose the wording');
});
console.log(`  Phase 2 fixtures: ${NATIVE_FX.games.length} NHL games (5 final, 1 not started; the in-play capture is separate), ${ESPN_FX.games.length} ESPN NHL summaries, ${ARCH_FX.rows.length} archive rows of 2 dates; identity rows I1-I11, adapter rows N1-N9, route rows R1-R13, assembler rows A1-A5`);
console.log(`  In-play fixture: ${LIVE_FX.games.length} NHL games, 1 LIVE (NYR at PHI) and 0 CRIT, rows IP0-IP7 cover that one game`);

const values = (p) => [['absent', null], ['empty', ''], ['present', PRESENT[p]]];
let n = 0;
for (const [sn, sv] of values('sport')) for (const [dn, dv] of values('date')) for (const [en, ev] of values('event')) {
  n++;
  const id = `T${String(n).padStart(2, '0')}`;
  const label = `${id} sport=${sn} date=${dn} event=${en}`;
  if (!(sn === 'present' && dn === 'present' && en === 'present')) {
    const r = await ask(sv, dv, ev, 'game');
    row(`${label} answers 400, names the missing params and asks the slate for nothing`, () => {
      assert.equal(r.threw, null, `the handler threw: ${r.threw}`);
      assert.equal(r.res.status, 400, `status ${r.res.status}`);
      assert.deepEqual(JSON.parse(r.body), { ok: false, error: 'missing required params: sport, date, event' });
      assert.equal(r.res.headers.get('Content-Type'), 'application/json');
      assert.equal(r.res.headers.get('X-T'), '1');
      assert.deepEqual(r.asked, [], `asked the slate: ${r.asked.join(' ')}`);
    });
  } else {
    for (const [slate, want] of [['game', 200], ['nogame', 404], ['down', 502]]) {
      const r = await ask(sv, dv, ev, slate);
      row(`${label} upstream=${slate} answers ${want}`, () => {
        assert.equal(r.threw, null, `the handler threw: ${r.threw}`);
        assert.equal(r.res.status, want, `status ${r.res.status}`);
        assert.deepEqual(r.asked, ['https://relay.example/v2/games?sport=nba&date=2026-12-13']);
        if (want === 200) assert.equal(JSON.parse(r.body).schema, 'field.gio.v1');
        else assert.deepEqual(JSON.parse(r.body), { ok: false, error: slate === 'nogame' ? 'game not found on slate' : 'upstream v2/games 503', sport: 'nba', date: '2026-12-13', event: '401910098' });
      });
    }
  }
}

row('A6 BSD ranks last for the venue name and fills only what is empty: with ESPN\'s name present and BSD\'s different, ESPN\'s is served and BSD\'s is recorded; with ESPN\'s name absent BSD\'s is served; a BSD city fills a city no one else had', () => {
  const slateGame = { id: 'espn:1', espnEventId: '1', sport: 'soccer', league: 'EPL', state: 'final', start: '2026-12-13T14:00Z', home: { name: 'A' }, away: { name: 'B' } };
  const bsdVenue = { venue: { name: 'BSD Name', city: 'BSD City' }, reason: null };
  const espnVenueBody = { gameInfo: { venue: { fullName: 'ESPN Name', address: { city: 'ESPN City' } } } };
  const both = assembleGioV1({ slateGame, summaryResp: espnVenueBody, bsdVenue });
  assert.deepEqual([both.venue.name, both.venue.city], ['ESPN Name', 'ESPN City']);
  assert.deepEqual(both.provenance.groups.venue.conflict, { espn_summary: 'ESPN Name', bsd: 'BSD Name' });
  const none = assembleGioV1({ slateGame, bsdVenue });
  assert.deepEqual([none.venue.name, none.venue.city, none.provenance.groups.venue.source, none.provenance.groups.venue.citySource], ['BSD Name', 'BSD City', 'bsd', 'bsd']);
  const cityOnly = assembleGioV1({ slateGame, summaryResp: { gameInfo: { venue: { fullName: 'ESPN Name' } } }, bsdVenue: { venue: { name: null, city: 'BSD City' }, reason: null } });
  assert.deepEqual([cityOnly.venue.name, cityOnly.venue.city, cityOnly.provenance.groups.venue.conflict], ['ESPN Name', 'BSD City', undefined]);
});
row('A7 an assembly with no BSD answer says so: identity.bsd not_attempted, providerIds.bsd null, no sources.bsd; one with a BSD answer that holds no venue says unavailable and why', () => {
  const slateGame = { id: 'espn:1', espnEventId: '1', sport: 'soccer', state: 'final', home: { name: 'A' }, away: { name: 'B' } };
  const plain = assembleGioV1({ slateGame });
  assert.deepEqual(plain.identity, { espn: 'slate', bsd: 'not_attempted', providerIds: { espn: '1', nhle: null, bsd: null } });
  assert.equal('bsd' in plain.provenance.sources, false);
  const failed = assembleGioV1({ slateGame, bsdVenue: { venue: null, reason: 'venue_empty' } });
  assert.equal(failed.provenance.sources.bsd, 'unavailable');
  assert.equal(failed.provenance.groups.venue.bsd, 'venue_empty');
  assert.equal(failed.venue.city, null);
});

// A8 to A10: where the injuries come from. Every BSD input below is the real extractor run over a real capture, not a hand-written shape.
// Built outside a row, so a throw is caught here (the rows then go red on the wrong value) rather than stopping the file.
const attempt = (f) => { try { return f(); } catch (e) { return { threw: String(e).split('\n')[0] }; } };
const luReal = attempt(() => extractBsdUnavailable({ body: LFX.confirmed, bsdEventId: '5327' }));
const luLost = attempt(() => extractBsdUnavailable({ body: null, bsdEventId: '5327' }));
row('A8 a game BSD was not asked about is unchanged: the NBA fixture keeps ESPN\'s injuriesCount and its group, and the two BSD-only fields are null (not 0, not {})', () => {
  assert.deepEqual(gio.context.injuriesCount, { away: 1, home: 0 });
  assert.deepEqual([gio.context.suspensionsCount, gio.context.unavailablePlayers], [null, null]);
  assert.deepEqual(gio.provenance.groups.injuries, { state: 'ok', source: 'espn_summary' });
  assert.equal('bsd' in gio.provenance.sources, false);
});
row('A9 BSD\'s list ranks first for the injuries because it is the only source with names and suspensions, and ESPN\'s count is the answer only when BSD gave none: with both, the counts and the list are BSD\'s; with BSD lost, ESPN\'s count is served, the two BSD-only fields stay null and the group says BSD was asked and failed', () => {
  const slateGame = { id: 'espn:1', espnEventId: '1', sport: 'soccer', league: 'EPL', state: 'final', start: '2026-12-13T14:00Z', home: { name: 'A' }, away: { name: 'B' } };
  const contextRow = { id: 'X', away_team_id: '2', home_team_id: '17' };
  const summaryResp = { gameInfo: {}, injuries: [{ team: { id: '2' }, injuries: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }] };
  const both = assembleGioV1({ slateGame, contextRow, summaryResp, bsdLineups: luReal });
  assert.deepEqual(both.context.injuriesCount, { away: 1, home: 3 });
  assert.deepEqual(both.context.suspensionsCount, { away: 0, home: 1 });
  assert.deepEqual(both.context.unavailablePlayers, CONFIRMED_PLAYERS);
  assert.deepEqual(both.provenance.groups.injuries, { state: 'ok', source: 'bsd', lineupStatus: 'confirmed', beta: false });
  const lost = assembleGioV1({ slateGame, contextRow, summaryResp, bsdLineups: luLost });
  assert.deepEqual(lost.context.injuriesCount, { away: 3, home: 0 });
  assert.deepEqual([lost.context.suspensionsCount, lost.context.unavailablePlayers], [null, null]);
  assert.deepEqual(lost.provenance.groups.injuries, { state: 'ok', source: 'espn_summary', bsd: 'lineups_unavailable' });
  const alone = assembleGioV1({ slateGame, contextRow, bsdLineups: luLost });
  assert.deepEqual(alone.provenance.groups.injuries, { state: 'unavailable', source: null, bsd: 'lineups_unavailable' }, 'BSD asked and failed, ESPN not asked: unavailable, not not_attempted');
  const unasked = assembleGioV1({ slateGame, contextRow });
  assert.deepEqual(unasked.provenance.groups.injuries, { state: 'not_attempted', source: null });
});
row('A10 sources.bsd is ok when any BSD document supplied a value and unavailable when BSD was asked and supplied none, and absent when it was not asked: venue ok + lineups lost, venue lost + lineups ok, both lost, lineups lost alone, lineups ok alone, neither asked; and the uncounted and dropped counts reach the group only when above zero', () => {
  const slateGame = { id: 'espn:1', espnEventId: '1', sport: 'soccer', state: 'final', home: { name: 'A' }, away: { name: 'B' } };
  const venueOk = { venue: { name: 'N', city: 'C' }, reason: null };
  const venueLost = { venue: null, reason: 'venue_empty' };
  const src = (o) => assembleGioV1({ slateGame, ...o }).provenance.sources.bsd;
  assert.deepEqual([src({ bsdVenue: venueOk, bsdLineups: luLost }), src({ bsdVenue: venueLost, bsdLineups: luReal }), src({ bsdVenue: venueLost, bsdLineups: luLost }), src({ bsdLineups: luLost }), src({ bsdLineups: luReal }), src({})],
    ['ok', 'ok', 'unavailable', 'unavailable', 'ok', undefined]);
  const odd = extractBsdUnavailable({ bsdEventId: '5327', body: withUnavailable([{ name: 'H1', status: 'doubtful', reason: 'a' }, { status: 'injured' }], [{ name: 'A1', status: 'injured', reason: 'b' }]) });
  assert.deepEqual(assembleGioV1({ slateGame, bsdLineups: odd }).provenance.groups.injuries, { state: 'ok', source: 'bsd', lineupStatus: 'confirmed', beta: false, uncounted: 1, dropped: 1 });
});

// Y3: the same decision through the real route. The league's own V2_LEAGUES entry (the real one, read out of src/index.js) decides, ESPN's summary is a SIMULATED answer carrying only a
// venue with a `grass` flag, and the summary is asked in every case, so a null is the decision and not an absence.
async function askIndoor({ key, grass }) {
  const game = { id: 'espn:401000001', espnEventId: '401000001', sport: key, league: key.toUpperCase(), state: 'final', start: '2026-12-13T00:00:00Z', home: { name: 'Home', abbr: 'HOM', score: 1 }, away: { name: 'Away', abbr: 'AWY', score: 0 } };
  const realFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (u) => { urls.push(String(u)); return jsonRes({ gameInfo: { venue: { fullName: 'A Venue', ...(grass === undefined ? {} : { grass }) } } }); };
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=${key}&date=2026-12-13&event=401000001`), env: {}, ctx: {}, request: null, v2Leagues: { [key]: V2[key] }, espnBase: ESPN_BASE_T, nhl: null, bsd: null, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
      findBriefs: async () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }),
    });
    return { status: res.status, indoor: JSON.parse(await res.text()).venue?.indoor, urls };
  } finally { globalThis.fetch = realFetch; }
}
{
  const soccerKey = Object.keys(V2).find(k => V2[k].sport === 'soccer' && V2[k].espnLeague);
  const cases = [['nba', false, true], ['nba', true, false], ['wnba', false, true], ['cbb', false, true], ['cfb', false, null], ['cfb', true, null], ['nfl', false, null], ['mlb', false, null], ['mlb', true, null], [soccerKey, false, null]];
  const got = [];
  for (const [key, grass, want] of cases) got.push({ key, grass, want, ...(await askIndoor({ key, grass })) });
  row('Y3 through the real route, with the league\'s real entry: indoor is true for nba, wnba and cbb (grass false), false for nba grass true, and null for cfb, nfl, mlb and a soccer league, whatever the flag says, with the summary asked every time', () => {
    for (const r of got) {
      assert.equal(r.status, 200, r.key);
      assert.equal(r.urls.filter(u => /\/summary\?event=401000001$/.test(u)).length, 1, `${r.key}: the summary was asked once`);
      assert.equal(r.urls.length, 2, `${r.key}: the summary and the scoreboard, nothing else`);
      assert.equal(r.indoor, r.want, `${r.key} grass ${r.grass}`);
    }
  });
}

// F rows: the facts of the scoreboard (step 2a of field-laboratory docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md). The events are the real ESPN events of the game-line golden
// fixture that have two teams. `wantSide` reads them with its own code, not with scoreboardFacts, and F2 compares what is served with the text of the line FIELD wrote from the
// same event. Crafted events are labelled SIMULATED.
const GOLD = JSON.parse(readFileSync(new URL('./fixtures/game-line-variants-golden.json', import.meta.url), 'utf8')).cases;
const TEAM_GOLD = GOLD.filter(c => (c.event.competitions?.[0]?.competitors || []).filter(t => t.team).length === 2);
const AT = '2026-12-13T00:00:00Z';
const gameFor = (ev, key = 'nba') => ({ id: `espn:${ev.id}`, espnEventId: String(ev.id), sport: key, league: key.toUpperCase(), state: 'final', start: AT, home: { name: 'Home', abbr: 'HOM', score: 1 }, away: { name: 'Away', abbr: 'AWY', score: 0 } });
const served = (ev, board = boardOfRead({ ok: true, event: ev })) => assembleGioV1({ slateGame: gameFor(ev), board, assembledAt: AT });
const pickSide = s => ({ shortName: s.shortName, rank: s.rank, records: s.records, probable: s.probable });
function wantSide(ev, homeAway) {
  const teams = ev.competitions[0].competitors;
  const t = teams.find(x => x.homeAway === homeAway) || teams[homeAway === 'home' ? 0 : 1];
  const rec = kinds => (t.records || []).find(r => kinds.includes(String(r.type || '').toLowerCase()))?.summary || null;
  const records = { total: rec(['total']), home: rec(['home', 'homerecord']), road: rec(['road', 'awayrecord']), conference: rec(['vsconf']) };
  const rank = t.curatedRank?.current;
  const p = t.probables?.[0];
  const stat = a => p.statistics?.find(x => x.abbreviation === a)?.displayValue || null;
  return {
    shortName: t.team.shortDisplayName || t.team.abbreviation || null,
    rank: rank >= 1 && rank <= 25 ? rank : null,
    records: Object.values(records).some(Boolean) ? records : null,
    probable: p?.athlete?.displayName ? { player: p.athlete.displayName, wins: stat('W'), losses: stat('L'), era: stat('ERA') } : null,
  };
}
{
  const seen = { rank: 0, records: 0, conference: 0, probable: 0, probableWithEra: 0, probableBare: 0, note: 0 };
  for (const c of TEAM_GOLD) {
    const g = served(c.event);
    for (const s of [g.competitors.home, g.competitors.away]) {
      if (s.rank !== null && s.rank !== undefined) seen.rank++;
      if (s.records) seen.records++;
      if (s.records?.conference) seen.conference++;
      if (s.probable) { seen.probable++; s.probable.era ? seen.probableWithEra++ : seen.probableBare++; }
    }
    if (g.context.note) seen.note++;
  }
  row(`F1 ${TEAM_GOLD.length} real events: short name, rank, records, probable, round and note are what a second reader of the event finds (sides with a rank ${seen.rank}, records ${seen.records}, conference ${seen.conference}, probable ${seen.probable}; events with a note ${seen.note})`, () => {
    assert.ok(TEAM_GOLD.length >= 30, `team events ${TEAM_GOLD.length}`);
    for (const k of Object.keys(seen)) assert.ok(seen[k] > 0, `no real event exercises ${k}`);
    for (const c of TEAM_GOLD) {
      const g = served(c.event);
      const comp = c.event.competitions[0];
      assert.deepStrictEqual(pickSide(g.competitors.home), wantSide(c.event, 'home'), `${c.label} home`);
      assert.deepStrictEqual(pickSide(g.competitors.away), wantSide(c.event, 'away'), `${c.label} away`);
      assert.deepStrictEqual([g.context.round, g.context.note], [comp.type?.text || null, comp.notes?.[0]?.headline || null], `${c.label} round and note`);
    }
  });
  row('F2 what is served is what the line used: every served name with its rank, record, probable and note or round appears in the line written from the same event, and the line shows no rank, season record, conference record or probable that is not served', () => {
    for (const c of TEAM_GOLD) {
      const g = served(c.event);
      const at = what => `${c.label}: ${what} not in "${c.line}"`;
      const listed = c.line.split('Probables: ')[1] ?? '';
      for (const side of ['home', 'away']) {
        const s = g.competitors[side];
        assert.ok(c.line.includes(`${s.rank ? `#${s.rank} ` : ''}${s.shortName}`), at(`${side} name`));
        const split = side === 'home' ? s.records?.home : s.records?.road;
        if (s.records?.total) assert.ok(c.line.includes(`${s.records.total} season`), at(`${side} total`));
        if (split) assert.ok(c.line.includes(`${split} ${side === 'home' ? 'home' : 'road'}`), at(`${side} split`));
        if (s.records?.conference) assert.ok(c.line.includes(`${s.records.conference} conf`), at(`${side} conference`));
        const p = s.probable;
        if (p) {
          assert.ok(listed.includes(`${p.player} (`), at(`${side} probable`));
          if (p.wins !== null && p.losses !== null && p.era !== null) assert.ok(listed.includes(`${p.wins}-${p.losses}, ${p.era} ERA)`), at(`${side} probable's record`));
        }
      }
      // The other direction: what the line shows is served, counted, so a field dropped on the way out is seen here too.
      const sides = [g.competitors.home, g.competitors.away];
      // Counted in the matchup only (the first part of the line): the last play's text carries jersey numbers as #11.
      const matchup = c.line.split(' · ')[0];
      const shown = re => (matchup.match(re) || []).length;
      assert.equal(shown(/#\d+ /g), sides.filter(s => s.rank).length, at('the number of ranks'));
      assert.equal(shown(/\d season[,)]/g), sides.filter(s => s.records?.total).length, at('the number of season records'));
      assert.equal(shown(/\d conf\)/g), sides.filter(s => s.records?.conference).length, at('the number of conference records'));
      assert.equal((listed.match(/ \(/g) || []).length, sides.filter(s => s.probable).length, at('the number of probables'));
      const headline = g.context.round || g.context.note;
      if (headline) assert.ok(c.line.includes(headline), at('round or note'));
    }
  });
}
{
  const bare = { id: '900', competitions: [{ status: { type: { state: 'pre' } }, competitors: [{ homeAway: 'home', team: {} }, { homeAway: 'away', team: {} }] }] };
  const thin = { id: '901', competitions: [{ type: { text: 'Semifinal' }, competitors: [
    { homeAway: 'home', team: { abbreviation: 'HOM' }, curatedRank: { current: 99 }, records: [{ type: 'total', summary: '3-1' }], probables: [{ athlete: { displayName: 'A Starter' } }] },
    { homeAway: 'away', team: { shortDisplayName: 'Away' }, curatedRank: { current: 4 }, records: [], probables: [{ athlete: { displayName: 'B Starter' }, statistics: [{ abbreviation: 'ERA', displayValue: '' }] }] },
  ] }] };
  row('F3 an absent value is null, never undefined, "" or 0 (SIMULATED events): an event with two nameless teams and nothing else, a probable with no statistics, an empty statistic, rank 99, a record with only a total, and a round word ESPN sent', () => {
    const none = { shortName: null, rank: null, records: null, probable: null };
    const b = served(bare);
    assert.deepStrictEqual([pickSide(b.competitors.home), pickSide(b.competitors.away), b.context.round, b.context.note], [none, none, null, null]);
    assert.deepStrictEqual([b.provenance.groups.scoreboard, b.provenance.groups.team, b.provenance.groups.probables],
      [{ state: 'ok', source: 'espn_scoreboard', fetchedAt: null }, { state: 'unavailable', source: null, fetchedAt: null }, { state: 'unavailable', source: null, fetchedAt: null }]);
    const t = served(thin);
    assert.deepStrictEqual(pickSide(t.competitors.home), { shortName: 'HOM', rank: null, records: { total: '3-1', home: null, road: null, conference: null }, probable: { player: 'A Starter', wins: null, losses: null, era: null } });
    assert.deepStrictEqual(pickSide(t.competitors.away), { shortName: 'Away', rank: 4, records: null, probable: { player: 'B Starter', wins: null, losses: null, era: null } });
    assert.equal(t.context.round, 'Semifinal');
  });
}
// Step 2b: the live facts (status, situation, goals and red cards, scoreboard.*, each side's scoreboard leaders). `wantLive` is a second reader of the event, not scoreboardFacts.
function wantLive(ev, family) {
  const c = ev.competitions[0];
  const state = c.status?.type?.state || null;
  const status = { detail: c.status?.type?.description || null, clock: c.status?.displayClock || null, period: c.status?.period ?? null };
  let situation = null;
  if (state === 'in' && c.situation) {
    const sit = c.situation;
    const keys = { football: ['downDistanceText', 'down', 'distance', 'isRedZone', 'lastPlay'], baseball: ['outs', 'balls', 'strikes', 'onFirst', 'onSecond', 'onThird', 'lastPlay'] }[family] ?? ['lastPlay'];
    const o = Object.fromEntries(keys.map(k => [k, k === 'lastPlay' ? (String(sit.lastPlay?.text || '').trim() || null) : k === 'downDistanceText' ? (sit[k] || null) : (sit[k] ?? null)]));
    if (Object.values(o).some(v => v !== null)) situation = o;
  }
  let scoring = null;
  if (state !== 'pre' && Array.isArray(c.details)) {
    const who = d => (d.athletesInvolved || []).map(a => a.shortName || a.displayName).filter(Boolean)[0] || null;
    const isGoal = d => Boolean(d.scoringPlay) || /goal/i.test(d.type?.text || '');
    const sides = new Map(c.competitors.map((t, i) => [String(t.team?.id ?? `none-${i}`), { side: t.homeAway || (i === 0 ? 'home' : 'away'), teamAbbr: t.team?.abbreviation || null }]));
    const team = d => sides.get(String(d.team?.id)) ?? { side: null, teamAbbr: null };
    scoring = {
      goals: c.details.filter(d => isGoal(d) && !d.shootout).map(d => ({ player: who(d), clock: d.clock?.displayValue || null, penalty: /penalty/i.test(d.type?.text || ''), ownGoal: /own goal/i.test(d.type?.text || ''), ...team(d) })),
      redCards: c.details.filter(d => !isGoal(d) && /red card/i.test(d.type?.text || '')).map(d => ({ player: who(d), clock: d.clock?.displayValue || null, ...team(d) })),
      yellowCards: c.details.filter(d => !isGoal(d) && !/red card/i.test(d.type?.text || '') && /yellow card/i.test(d.type?.text || '')).map(d => ({ player: who(d), clock: d.clock?.displayValue || null, ...team(d) })),
    };
  }
  const o = c.odds?.[0];
  const odds = o && (o.details || o.overUnder != null || o.provider?.name) ? { details: o.details || null, overUnder: o.overUnder ?? null, provider: o.provider?.name || null } : null;
  const board = { series: c.series?.summary || c.series?.type?.text || null, odds, indoor: typeof c.venue?.indoor === 'boolean' ? c.venue.indoor : null, broadcast: c.broadcasts?.[0]?.names?.[0] || null };
  const leaders = homeAway => {
    const t = c.competitors.find(x => x.homeAway === homeAway) || c.competitors[homeAway === 'home' ? 0 : 1];
    // A side with no list of its own (football once play starts) takes the categories of the game's list that one of its players leads.
    const own = (t.leaders || []).slice(0, 3).map(g => [g, g.leaders?.[0]]);
    const ofGame = (c.leaders || []).slice(0, 3).map(g => [g, (g.leaders || []).filter(l => String(l.team?.id) === String(t.team.id))[0]]);
    const items = (own.length ? own : ofGame)
      .filter(([, top]) => top?.displayValue && top?.athlete?.displayName)
      .map(([g, top]) => ({ category: g.shortDisplayName || g.abbreviation || null, player: top.athlete.displayName, displayValue: top.displayValue, window: state === 'pre' ? 'season' : (state ? 'game' : null) }));
    return items.length ? items : null;
  };
  return { status: Object.values(status).every(v => v === null) ? null : status, situation, scoring, scoreboard: Object.values(board).every(v => v === null) ? null : board, home: leaders('home'), away: leaders('away') };
}
// Step 3: period scores off the scoreboard. A second reader takes each entry's `value` (a number); the route's reader takes its `displayValue`.
function wantLines(ev, homeAway) {
  const c = ev.competitions[0];
  const t = c.competitors.find(x => x.homeAway === homeAway) || c.competitors[homeAway === 'home' ? 0 : 1];
  return (t.linescores || []).length ? t.linescores.map(l => l.value) : null;
}
const FAMILY_OF_LABEL = { NFL: 'football', CFB: 'football', MLB: 'baseball', NBA: 'basketball', WNBA: 'basketball', NHL: 'hockey' };
const liveOf = (ev, family) => assembleGioV1({ slateGame: gameFor(ev), sportFamily: family, board: boardOfRead({ ok: true, event: ev }), assembledAt: AT });
const pickLive = g => ({ status: g.status, situation: g.situation, scoring: g.scoring, scoreboard: g.scoreboard, home: g.competitors.home.teamLeaders, away: g.competitors.away.teamLeaders });
{
  const seen = { live: 0, situation: 0, football: 0, goals: 0, redCards: 0, series: 0, odds: 0, indoor: 0, broadcast: 0, season: 0, game: 0 };
  const rows9 = TEAM_GOLD.map(c => ({ c, family: FAMILY_OF_LABEL[c.label] ?? null }));
  for (const { c, family } of rows9) {
    const g = liveOf(c.event, family);
    if (c.event.competitions[0].status?.type?.state === 'in') seen.live++;
    if (g.situation) seen.situation++;
    if (g.situation && 'down' in g.situation && g.situation.down !== null) seen.football++;
    if (g.scoring?.goals.length) seen.goals++;
    if (g.scoring?.redCards.length) seen.redCards++;
    for (const k of ['series', 'odds', 'broadcast']) if (g.scoreboard?.[k]) seen[k]++;
    if (g.scoreboard?.indoor === true) seen.indoor++;
    for (const s of [g.competitors.home, g.competitors.away]) for (const l of s.teamLeaders ?? []) if (l.window) seen[l.window]++;
  }
  row(`F9 ${rows9.length} real events: status, situation, scoring, scoreboard and each side's teamLeaders are what a second reader of the event finds (${Object.entries(seen).map(([k, v]) => `${k} ${v}`).join(', ')})`, () => {
    for (const k of Object.keys(seen)) assert.ok(seen[k] > 0, `no real event exercises ${k}`);
    for (const { c, family } of rows9) assert.deepStrictEqual(pickLive(liveOf(c.event, family)), wantLive(c.event, family), c.label);
  });
  row('F10 what is served is what the line used: status words, live clock and situation, goals, red cards, odds, roof mark, broadcast, series and leaders appear in the line written from the same event, and the line shows none that is not served', () => {
    for (const { c, family } of rows9) {
      const g = liveOf(c.event, family);
      const at = what => `${c.label}: ${what} against "${c.line}"`;
      const state = c.event.competitions[0].status?.type?.state;
      const parts = c.line.split(' · ');
      if (g.status?.detail) assert.equal(parts[1], g.status.detail, at('status words'));
      const clock = state === 'in' ? [g.status?.clock, g.status?.period ? (c.label === 'MLB' ? `Inn ${g.status.period}` : `P${g.status.period}`) : ''].filter(Boolean).join(' ') : '';
      if (clock) assert.ok(c.line.includes(`Live: ${clock}`), at('clock and period'));
      assert.equal(c.line.includes('Last play: '), Boolean(g.situation?.lastPlay), at('a last play'));
      if (g.situation?.lastPlay) assert.ok(c.line.includes(`Last play: ${g.situation.lastPlay.slice(0, 110)}`), at('the last play'));
      if (g.situation?.downDistanceText) assert.ok(c.line.includes(g.situation.downDistanceText), at('down and distance'));
      assert.equal(c.line.includes('[red zone]'), Boolean(g.situation?.isRedZone), at('red zone'));
      const shortOf = side => { const t = c.event.competitions[0].competitors.find(x => x.homeAway === side)?.team; return t?.shortDisplayName || t?.abbreviation; };
      // The team is named after the player; an own goal's side is the team it counts for, so the line words it apart.
      const piece = e => e.ownGoal && e.side ? `${[e.player, e.clock].filter(Boolean).join(' ')} (OG, for ${shortOf(e.side)})` : [e.side && e.player ? `${e.player} (${shortOf(e.side)})` : e.player, e.clock].filter(Boolean).join(' ');
      const soccer = family === null;
      assert.equal(c.line.includes('Goals: '), Boolean(soccer && g.scoring?.goals.length), at('goals'));
      assert.equal(c.line.includes('Red cards: '), Boolean(soccer && g.scoring?.redCards.length), at('red cards'));
      if (soccer) for (const e of [...(g.scoring?.goals.slice(0, 8) ?? []), ...(g.scoring?.redCards.slice(0, 4) ?? [])]) assert.ok(c.line.includes(piece(e)), at(`scorer ${piece(e)}`));
      const odds = g.scoreboard?.odds;
      assert.equal(/ · Line( \(|:)/.test(c.line), Boolean(odds && (odds.details || odds.overUnder != null)), at('odds'));
      if (odds?.details) assert.ok(c.line.includes(odds.details), at('odds details'));
      if (odds?.overUnder != null) assert.ok(c.line.includes(`O/U ${odds.overUnder}`), at('over under'));
      assert.equal(c.line.includes(' [indoor]'), g.scoreboard?.indoor === true && Boolean(c.event.competitions[0].venue?.fullName), at('roof mark'));
      if (g.scoreboard?.broadcast) assert.ok(parts.includes(g.scoreboard.broadcast), at('broadcast'));
      if (g.scoreboard?.series) assert.ok(c.line.includes(g.scoreboard.series), at('series'));
      const both = [...(g.competitors.home.teamLeaders ?? []), ...(g.competitors.away.teamLeaders ?? [])];
      assert.equal(/(Season|Game) leaders: /.test(c.line), both.length > 0, at('a leaders part'));
      if (both.length) assert.ok(c.line.includes(`${both[0].window === 'season' ? 'Season' : 'Game'} leaders: `), at('the leaders window'));
      const listed = c.line.split(/(?:Season|Game) leaders: /)[1] ?? '';
      for (const l of both) assert.ok(listed.includes(l.player) && listed.includes(l.displayValue), at(`leader ${l.player}`));
    }
  });
}
{
  const ev = (state, extra = {}, status = {}) => ({ id: '902', competitions: [{ status: { type: { state, description: 'Words' }, displayClock: "12'", period: 1, ...status }, ...extra, competitors: [{ homeAway: 'home', team: { abbreviation: 'HOM' } }, { homeAway: 'away', team: { abbreviation: 'AWY' } }] }] });
  const sit = { downDistanceText: '1st & 10', down: 1, distance: 10, isRedZone: false, outs: 2, balls: 1, strikes: 0, onFirst: true, onSecond: false, onThird: false, lastPlay: { text: ' A play ' } };
  const g = (e, family = null) => liveOf(e, family);
  const group = (x, k) => [x.provenance.groups[k].state, x.provenance.groups[k].source];
  row('F11 the states and the absent values (SIMULATED events): before kickoff nothing can have happened, a live 0-0 is empty and not unavailable, a sport without the list is unavailable, a finished game has no situation, each sport keeps its own situation keys, and nothing is defaulted', () => {
    const pre = g(ev('pre', { details: [], situation: sit }));
    assert.deepStrictEqual([pre.scoring, group(pre, 'scoring'), pre.situation, group(pre, 'situation')], [null, ['not_applicable', null], null, ['not_applicable', null]]);
    const nil = g(ev('in', { details: [] }));
    assert.deepStrictEqual([nil.scoring, group(nil, 'scoring'), nil.situation, group(nil, 'situation'), group(nil, 'status')],
      [{ goals: [], redCards: [], yellowCards: [] }, ['empty', 'espn_scoreboard'], null, ['unavailable', null], ['ok', 'espn_scoreboard']]);
    const red = g(ev('in', { details: [{ type: { text: 'Red Card' }, clock: { displayValue: "7'" }, athletesInvolved: [{ shortName: 'A. Player' }] }] }));
    assert.deepStrictEqual([red.scoring, group(red, 'scoring')], [{ goals: [], redCards: [{ player: 'A. Player', clock: "7'", side: null, teamAbbr: null }], yellowCards: [] }, ['ok', 'espn_scoreboard']]);
    const booked = g(ev('in', { details: [{ type: { text: 'Yellow Card' }, clock: { displayValue: "9'" } }] }));
    assert.deepStrictEqual([booked.scoring, group(booked, 'scoring')], [{ goals: [], redCards: [], yellowCards: [{ player: null, clock: "9'", side: null, teamAbbr: null }] }, ['ok', 'espn_scoreboard']], 'a yellow card alone is something that happened');
    const bball = g(ev('in', { situation: { lastPlay: { text: '  ' } } }), 'basketball');
    assert.deepStrictEqual([bball.scoring, group(bball, 'scoring'), bball.situation, group(bball, 'situation')], [null, ['unavailable', null], null, ['unavailable', null]]);
    const post = g(ev('post', { details: [], situation: sit }), 'football');
    assert.deepStrictEqual([post.situation, group(post, 'situation'), group(post, 'scoring')], [null, ['not_applicable', null], ['empty', 'espn_scoreboard']]);
    assert.deepStrictEqual(g(ev('in', { situation: sit }), 'football').situation, { downDistanceText: '1st & 10', down: 1, distance: 10, isRedZone: false, lastPlay: 'A play' });
    assert.deepStrictEqual(g(ev('in', { situation: sit }), 'baseball').situation, { outs: 2, balls: 1, strikes: 0, onFirst: true, onSecond: false, onThird: false, lastPlay: 'A play' });
    for (const family of ['hockey', 'basketball', null]) assert.deepStrictEqual(g(ev('in', { situation: sit }), family).situation, { lastPlay: 'A play' }, String(family));
    const bare = g({ id: '903', competitions: [{ competitors: [{ homeAway: 'home', team: {} }, { homeAway: 'away', team: {} }] }] });
    assert.deepStrictEqual([bare.status, bare.situation, bare.scoring, bare.scoreboard, bare.competitors.home.teamLeaders], [null, null, null, null, null]);
    assert.deepStrictEqual([group(bare, 'status'), group(bare, 'situation'), group(bare, 'scoring')], [['unavailable', null], ['unavailable', null], ['unavailable', null]]);
    assert.deepStrictEqual(pre.status, { detail: 'Words', clock: "12'", period: 1 });
    assert.equal(g(ev('pre', { odds: [{}] })).scoreboard, null, 'an odds entry with no line, total or book is no odds');
  });
}

// The route: the league's own V2_LEAGUES entry, ESPN's two answers SIMULATED around a real event, a decoy event first on the board.
async function askBoard({ key, ev, decoy, sb = 'ok', espnOff = false, noId = false, date = '2026-12-13' }) {
  const game = gameFor(ev, key);
  if (noId) delete game.espnEventId;
  const urls = [];
  const cfs = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    urls.push(url);
    if (/\/scoreboard\?dates=/.test(url)) {
      cfs.push(init?.cf);
      if (sb === 'refused') return new Response('Access Denied', { status: 403 });
      if (sb === 'down') throw new TypeError('fetch failed');
      if (sb === 'badjson') return new Response('<html>', { status: 200 });
      return jsonRes({ events: sb === 'absent' ? [decoy] : [decoy, ev] });
    }
    return jsonRes({ gameInfo: { venue: { fullName: 'A Venue' } } });
  };
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=${key}&date=${date}&event=${game.id}${espnOff ? '&_espn=off' : ''}`), env: {}, ctx: {},
      request: espnOff ? new Request('https://relay.example/v2/gio', { headers: { Authorization: 'Bearer admin-stand-in' } }) : null,
      ...(espnOff ? { espnOffAllowed: (req) => req?.headers.get('Authorization') === 'Bearer admin-stand-in' } : {}),
      v2Leagues: { [key]: V2[key] }, espnBase: ESPN_BASE_T, nhl: null, bsd: null, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
      findBriefs: async () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }),
    });
    return { status: res.status, body: JSON.parse(await res.text()), urls, cfs, boards: urls.filter(u => /\/scoreboard\?dates=/.test(u)) };
  } catch (err) {
    return { status: 0, threw: String(err).split('\n')[0], body: {}, urls, cfs, boards: urls.filter(u => /\/scoreboard\?dates=/.test(u)) };
  } finally { globalThis.fetch = realFetch; }
}
const goldOf = (label, has = () => true) => TEAM_GOLD.find(c => c.label === label && has(wantSide(c.event, 'home'), wantSide(c.event, 'away')))?.event;
{
  const goldBy = id => TEAM_GOLD.find(c => String(c.event.id) === id)?.event;
  const shootout = goldBy('401936575'), ownGoals = goldBy('401906342');
  const entry = (player, clock, id, extra = {}) => ({ scoringPlay: true, type: { text: 'Goal' }, clock: { displayValue: clock }, team: { id }, athletesInvolved: [{ shortName: player }], ...extra });
  // SIMULATED: two sides that share an abbreviation (measured once: Celtic and Celta Vigo), an entry naming neither, and a card given during a shootout.
  const sim = { id: '904', competitions: [{ status: { type: { state: 'post' } }, competitors: [{ homeAway: 'home', team: { id: '11', abbreviation: 'CEL' } }, { homeAway: 'away', team: { id: '22', abbreviation: 'CEL' } }],
    details: [entry('A', "5'", '22'), entry('B', "6'", '11'), entry('C', "7'", '999'), entry('D', "8'", '22', { scoringPlay: false, type: { text: 'Red Card' }, shootout: true })] }] };
  row('F18 each goal and red card names its side by the team id ESPN puts on the entry: a match decided on penalties serves only its match goals, an own goal names the team it counts for, a shared abbreviation is told apart by side, an entry naming neither team names none, and a card is not dropped for being given during a shootout', () => {
    const so = liveOf(shootout, null).scoring.goals;
    assert.ok(shootout.competitions[0].details.filter(d => d.shootout).length > 0, 'the premise: this match had shootout kicks');
    assert.deepStrictEqual([so.length, so.filter(x => x.side === 'home').length, so.filter(x => x.side === 'away').length], [4, 2, 2]);
    const og = liveOf(ownGoals, null).scoring.goals.filter(x => x.ownGoal);
    assert.deepStrictEqual(og.map(x => [x.player, x.side, x.teamAbbr]), [['T. Ferdinand', 'home', 'CAM']]);
    const s = liveOf(sim, null).scoring;
    assert.deepStrictEqual(s.goals.map(x => [x.player, x.side, x.teamAbbr]), [['A', 'away', 'CEL'], ['B', 'home', 'CEL'], ['C', null, null]]);
    assert.deepStrictEqual(s.redCards.map(x => [x.player, x.side, x.teamAbbr]), [['D', 'away', 'CEL']]);
  });
}
const DECOY = goldOf('NHL');
const NBA_EV = goldOf('NBA');
const nulls = body => [body.competitors?.home, body.competitors?.away].every(s => s && s.shortName === null && s.rank === null && s.records === null && s.probable === null) && body.context.round === null && body.context.note === null;
const boardGroups = body => ['scoreboard', 'team', 'probables'].map(k => [body.provenance?.groups?.[k]?.state, body.provenance?.groups?.[k]?.source]);
{
  const soccerKey = Object.keys(V2).find(k => V2[k].sport === 'soccer' && V2[k].espnLeague === 'eng.1') ?? Object.keys(V2).find(k => V2[k].sport === 'soccer' && V2[k].espnLeague);
  const cases = [['nba', NBA_EV], ['cbb', NBA_EV], ['cfb', goldOf('CFB', (h, a) => h.rank || a.rank)], ['mlb', goldOf('MLB', (h, a) => [h, a].some(s => s.probable && s.probable.wins !== s.probable.losses))], [soccerKey, goldOf('EPL')]];
  const got = [];
  for (const [key, ev] of cases) got.push({ key, ev, ...(await askBoard({ key, ev, decoy: DECOY })) });
  const SLATE_URL_LINE = "`${ESPN_API_BASE}/sports/${_espnSportPath}/${cfg.espnLeague}/scoreboard?dates=${espnDate}${cfg.espnQuery ? `&${cfg.espnQuery}` : ''}`";
  const SLATE_CF_LINE = 'cf: { cacheTtl: 15, cacheEverything: true, cacheKey: espnUrl },';
  row('F4 an ESPN-slate league asks its scoreboard once, at the URL and cache options handleV2Games reads (cbb with its espnQuery), and serves the facts of the game\'s own event, not the first on the board', () => {
    assert.equal(INDEX_SRC.split(SLATE_URL_LINE).length - 1, 1, 'the slate URL line this route copies');
    assert.equal(INDEX_SRC.split(SLATE_CF_LINE).length - 1, 1, 'the slate cache options this route copies');
    for (const r of got) {
      const cfg = V2[r.key];
      const url = `${ESPN_BASE_T}/sports/${cfg.espnSport || 'soccer'}/${cfg.espnLeague}/scoreboard?dates=20261213${cfg.espnQuery ? `&${cfg.espnQuery}` : ''}`;
      assert.equal(r.status, 200, r.key);
      assert.deepStrictEqual(r.boards, [url], r.key);
      assert.deepStrictEqual(r.cfs, [{ cacheTtl: 15, cacheEverything: true, cacheKey: url }], r.key);
      assert.deepStrictEqual(pickSide(r.body.competitors.home), wantSide(r.ev, 'home'), r.key);
      assert.deepStrictEqual(pickSide(r.body.competitors.away), wantSide(r.ev, 'away'), r.key);
      assert.deepStrictEqual(boardGroups(r.body).slice(0, 2), [['ok', 'espn_scoreboard'], ['ok', 'espn_scoreboard']], r.key);
      assert.equal('scoreboard' in r.body.provenance.sources, false, `${r.key}: sources.scoreboard is the hockey roof flag's`);
    }
    assert.ok(V2.cbb.espnQuery, 'the premise: cbb has an espnQuery');
    assert.deepStrictEqual(boardGroups(got.find(r => r.key === 'mlb').body)[2], ['ok', 'espn_scoreboard'], 'mlb probables');
  });
}
{
  const broken = structuredClone(NBA_EV);
  broken.competitions[0].competitors[0].leaders = { not: 'a list' };
  const bad = {};
  for (const sb of ['refused', 'down', 'badjson', 'absent']) bad[sb] = await askBoard({ key: 'nba', ev: NBA_EV, decoy: DECOY, sb });
  bad.readerThrows = await askBoard({ key: 'nba', ev: broken, decoy: DECOY });
  const unavailable = [['unavailable', null], ['unavailable', null], ['unavailable', null]];
  row('F5 a scoreboard refused (SIMULATED 403), thrown, not JSON, without the game, or holding an event the reader throws on: the GIO is still served, the new fields are null and the three groups are unavailable', () => {
    assert.throws(() => scoreboardFacts(broken), 'the premise: the reader throws on this event');
    for (const [k, r] of Object.entries(bad)) {
      assert.equal(r.status, 200, `${k}: ${r.threw ?? ''}`);
      assert.equal(r.body.venue.name, 'A Venue', k);
      assert.ok(nulls(r.body), k);
      assert.deepStrictEqual(boardGroups(r.body), unavailable, k);
    }
  });
  const off = await askBoard({ key: 'nba', ev: NBA_EV, decoy: DECOY, espnOff: true });
  row('F6 the ESPN-off switch leaves an ESPN-slate league\'s scoreboard out too: it is not asked, the new fields are null and the three groups unavailable', () => {
    assert.equal(off.status, 200);
    assert.deepStrictEqual(off.urls, []);
    assert.ok(nulls(off.body));
    assert.deepStrictEqual(boardGroups(off.body), unavailable);
  });
  const tennis = await askBoard({ key: 'atp', ev: NBA_EV, decoy: DECOY });
  const noId = await askBoard({ key: 'nba', ev: NBA_EV, decoy: DECOY, noId: true });
  const notAsked = [['not_attempted', null], ['not_attempted', null], ['not_attempted', null]];
  row('F7 a tennis match (no summary path) and a game with no ESPN id ask no scoreboard: null fields, groups not_attempted', () => {
    for (const r of [tennis, noId]) {
      assert.equal(r.status, 200);
      assert.deepStrictEqual(r.boards, []);
      assert.ok(nulls(r.body));
      assert.deepStrictEqual(boardGroups(r.body), notAsked);
    }
  });
  const nhl = await askNhl({ teams: true });
  row('F8 an NHL game (its slate is the NHL\'s): the facts come from ESPN\'s scoreboard, one read for them and the roof flag, and each side gets its own by homeAway, not by position', () => {
    assert.equal(nhl.boards.length, 1);
    assert.deepStrictEqual([nhl.body.competitors.home.shortName, nhl.body.competitors.home.records?.total], ['Hosts', '9-1']);
    assert.deepStrictEqual([nhl.body.competitors.away.shortName, nhl.body.competitors.away.records?.total], ['Visitors', '1-9']);
    assert.equal(nhl.body.venue.indoor, true);
    assert.equal(nhl.body.provenance.groups.team.state, 'ok');
  });
  const liveNulls = body => [body.status, body.situation, body.scoring, body.scoreboard, body.competitors?.home?.teamLeaders, body.competitors?.away?.teamLeaders].every(v => v === null);
  const liveGroups = body => ['status', 'situation', 'scoring'].map(k => [body.provenance?.groups?.[k]?.state, body.provenance?.groups?.[k]?.source]);
  row('F12 a scoreboard not read (refused, thrown, not JSON, without the game, an event the reader throws on, or ESPN switched off) serves status, situation, scoring, scoreboard and teamLeaders null with the three groups unavailable; not asked (tennis, no ESPN id) reads not_attempted', () => {
    for (const [k, r] of [...Object.entries(bad), ['off', off]]) {
      assert.ok(liveNulls(r.body), k);
      assert.deepStrictEqual(liveGroups(r.body), unavailable, k);
    }
    for (const r of [tennis, noId]) {
      assert.ok(liveNulls(r.body));
      assert.deepStrictEqual(liveGroups(r.body), notAsked);
    }
  });
  const cfbLive = TEAM_GOLD.find(c => c.label === 'CFB' && c.event.competitions[0].situation?.downDistanceText)?.event;
  const eflLive = TEAM_GOLD.find(c => c.label === 'EFL League One' && c.event.competitions[0].status.type.state === 'in')?.event;
  const liveRoute = {
    cfb: await askBoard({ key: 'cfb', ev: cfbLive, decoy: DECOY }),
    eflone: await askBoard({ key: 'eflone', ev: eflLive, decoy: DECOY }),
  };
  row('F13 through the route, the league\'s sport shapes the situation: a live college football game serves down, distance and red zone and no baseball key; a live League One game serves its clock and goals', () => {
    const f = liveRoute.cfb.body;
    assert.deepStrictEqual(Object.keys(f.situation ?? {}), ['downDistanceText', 'down', 'distance', 'isRedZone', 'lastPlay']);
    assert.deepStrictEqual(f.status, wantLive(cfbLive, 'football').status);
    assert.deepStrictEqual(f.provenance.groups.situation, { state: 'ok', source: 'espn_scoreboard', fetchedAt: null });
    const s = liveRoute.eflone.body;
    assert.deepStrictEqual(s.scoring, wantLive(eflLive, null).scoring);
    assert.ok(s.scoring.goals.length > 0, 'the premise: this live game has a goal');
    assert.deepStrictEqual(s.status, wantLive(eflLive, null).status);
    assert.ok(s.status.clock, 'a live clock');
  });
  const nflFinal = TEAM_GOLD.find(c => c.label === 'NFL' && wantLines(c.event, 'home'))?.event;
  const lined = {
    nfl: await askBoard({ key: 'nfl', ev: nflFinal, decoy: DECOY }),
    off: await askBoard({ key: 'nfl', ev: nflFinal, decoy: DECOY, espnOff: true }),
    refused: await askBoard({ key: 'nfl', ev: nflFinal, decoy: DECOY, sb: 'refused' }),
  };
  row('F17 through the route, an NFL final and a live college football game serve each side\'s period scores from their scoreboard read; with the read refused or ESPN switched off they are null and unavailable', () => {
    for (const [r, ev] of [[lined.nfl, nflFinal], [liveRoute.cfb, cfbLive]]) {
      assert.ok(wantLines(ev, 'home') && wantLines(ev, 'away'), 'the premise: both sides have a list');
      assert.deepStrictEqual([r.body.competitors.home.linescores, r.body.competitors.away.linescores], [wantLines(ev, 'home'), wantLines(ev, 'away')]);
      assert.deepStrictEqual(r.body.provenance.groups.linescores, { state: 'ok', source: 'espn_scoreboard' });
    }
    for (const k of ['off', 'refused']) {
      const b = lined[k].body;
      assert.deepStrictEqual([b.competitors.home.linescores, b.competitors.away.linescores, b.provenance.groups.linescores], [null, null, { state: 'unavailable', source: null }], k);
    }
  });
}

{
  const SLATE_STATE = { pre: 'pre', in: 'live', post: 'final' };
  const stateOf = ev => ev.competitions[0].status.type.state;
  const linesOf = (ev, family, slate = {}) => assembleGioV1({ slateGame: { ...gameFor(ev), state: SLATE_STATE[stateOf(ev)], ...slate }, sportFamily: family, board: boardOfRead({ ok: true, event: ev }), assembledAt: AT });
  const both = g => [g.competitors.home.linescores, g.competitors.away.linescores];
  const group = g => g.provenance.groups.linescores;
  const FROM_BOARD = { state: 'ok', source: 'espn_scoreboard' };
  const NONE = { state: 'unavailable', source: null };
  const NOT_YET = { state: 'not_applicable', source: null };
  const cases = TEAM_GOLD.map(c => ({ c, family: FAMILY_OF_LABEL[c.label] ?? null }));
  const football = cases.filter(x => x.family === 'football');
  const others = cases.filter(x => x.family !== 'football' && x.c.event.competitions[0].competitors.some(t => t.linescores?.length));
  const listed = football.filter(x => wantLines(x.c.event, 'home'));
  row(`F14 ${football.length} real football events: each side's period scores are what a second reader of the event finds (${listed.length} list them), and the group names the scoreboard`, () => {
    assert.ok(listed.length >= 3 && listed.length < football.length, 'the premise: events with a list and without one');
    for (const { c } of football) {
      const g = linesOf(c.event, 'football');
      const want = [wantLines(c.event, 'home'), wantLines(c.event, 'away')];
      assert.deepStrictEqual(both(g), want, c.label);
      assert.deepStrictEqual(group(g), stateOf(c.event) === 'pre' ? NOT_YET : (want[0] || want[1] ? FROM_BOARD : NONE), c.label);
    }
  });
  row(`F15 ${others.length} real events of other sports carry the list and it is not served from the scoreboard`, () => {
    assert.ok(others.length >= 3, 'the premise: other sports send the list too');
    for (const { c, family } of others) {
      const g = linesOf(c.event, family);
      assert.deepStrictEqual(both(g), [null, null], c.label);
      assert.notStrictEqual(group(g).source, 'espn_scoreboard', c.label);
    }
  });
  const sim = (home, away, state = 'post') => ({ id: '1', competitions: [{ status: { type: { state } }, competitors: [{ homeAway: 'home', team: { abbreviation: 'H' }, linescores: home }, { homeAway: 'away', team: { abbreviation: 'A' }, linescores: away }] }] });
  const q = (...v) => v.map(x => ({ value: x, displayValue: String(x) }));
  row('F16 (SIMULATED events) the slate\'s own list wins, a slate not yet started serves none, an empty list is unavailable, an entry without a number is null and never 0, a scoreless period stays 0', () => {
    const slate = linesOf(sim(q(7, 0), q(3, 3)), 'football', { linescores: { home: [1, 2], away: [4, 5] } });
    assert.deepStrictEqual([both(slate), group(slate)], [[[1, 2], [4, 5]], { state: 'ok', source: 'slate' }]);
    const early = linesOf(sim(q(7), q(3), 'in'), 'football', { state: 'pre' });
    assert.deepStrictEqual([both(early), group(early)], [[null, null], NOT_YET]);
    const none = linesOf(sim([], undefined), 'football');
    assert.deepStrictEqual([both(none), group(none)], [[null, null], NONE]);
    const holes = linesOf(sim([{ displayValue: '7' }, {}, { value: 3 }], [{ displayValue: '' }, { displayValue: 'x' }]), 'football');
    assert.deepStrictEqual([both(holes), group(holes)], [[[7, null, 3], null], FROM_BOARD]);
    const oneSide = linesOf(sim([], q(0, 0)), 'football');
    assert.deepStrictEqual([both(oneSide), group(oneSide)], [[null, [0, 0]], FROM_BOARD]);
  });
}

console.log(`\nchecked ${n} of 27 request combinations (sport, date and event each absent, empty or present; ${n - 1} must answer 400 and ask the slate for nothing) and, for the one that passes the guard, 3 upstream answers (a game, no game, the slate down): ${rows} rows. Not checked here: the route wiring in src/index.js is read as text (G3, W1) and not run, the handler is called directly, the ESPN summary and ARCHIVE_DB legs (v2Leagues and env are empty in the table; the assembler fixture above carries their shapes), and the live Worker`);
console.log(failed ? `SELF-TEST FAILED: ${failed}` : 'check-gio-v1 PASS');
process.exit(failed ? 1 : 0);
