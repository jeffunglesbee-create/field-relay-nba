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

// [name, [[from, to], ...], the rows that must go red (a prefix of each failing row, the row id)]. The red sets are declared here,
// before any run, from the row ids T<n> below (n = 9*sport + 3*date + event + 1, each state 0 absent, 1 empty, 2 present).
// Every anchor must occur exactly once and every mutant must parse, or it is not run and the gate fails (Rule 90's corollary).
const GUARD = 'if (!sportParam || !date || !event) {';
const MUTATIONS = [
  ['M1 the date test is gone from the guard', [[GUARD, 'if (!sportParam || !event) {']], ['T21', 'T24']],
  ['M2 the event test is gone from the guard', [[GUARD, 'if (!sportParam || !date) {']], ['T25', 'T26']],
  ['M3 the sport test is gone from the guard', [[GUARD, 'if (!date || !event) {']], ['T09', 'T18']],
  ['M4 the sport is no longer lower-cased', [['const sport = sportParam.toLowerCase();', 'const sport = sportParam;']], ['T27']],
  ['M5 the date is read from the event param', [["const date = url.searchParams.get('date');", "const date = url.searchParams.get('event');"]], ['T21', 'T24', 'T27', 'R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R9', 'R10']],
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
  ['M13 the summary is asked for only where espnSport is set (the gate as it was)', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague || !cfg.espnSport || cfg.espnSource) return null;']], ['G1', 'G4', 'W2', 'S6b', 'S8', 'S8b', 'X2', 'Y3']],
  ['M14 the soccer default is gone', [["return `${cfg.espnSport || 'soccer'}/${cfg.espnLeague}`;", 'return `${cfg.espnSport}/${cfg.espnLeague}`;']], ['G1', 'G4']],
  ['M15 tennis and golf (espnSource) are no longer left out', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague) return null;']], ['G1']],
  ['M16 the ESPN host is hardcoded again', [['${espnBase}/sports/${summaryPath}/summary', 'https://site.api.espn.com/apis/site/v2/sports/${summaryPath}/summary']], ['G4', 'R1', 'R13a']],
  ['M17 a league with no espnLeague gets a path', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg || cfg.espnSource) return null;']], ['G1', 'G5', 'R1', 'R1b', 'R5', 'R9', 'R10']],
  // The injuries list (2026-12-15). Declared from the G rows below, before any run.
  ['M18 an absent injuries list is counted as 0 and 0 again', [['  if (!Array.isArray(summaryResp?.injuries)) return null;\n  const groups = summaryResp.injuries;', '  const groups = Array.isArray(summaryResp?.injuries) ? summaryResp.injuries : [];']], ['G7', 'G8', 'R4', 'R11', 'R12', 'A4', 'A5', 'S6b']],
  ['M19 an empty injuries list is read as not stated', [['  if (!Array.isArray(summaryResp?.injuries)) return null;', '  if (!summaryResp?.injuries?.length) return null;']], ['G9']],
  // The surface flag (2026-12-15). Declared from the G rows below, before any run.
  ['M20 a venue with no grass key reads outdoor again', [["typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null", 'venueInfo ? venueInfo.grass === false : null']], ['G10']],
  ['M21 the surface flag is read the wrong way round', [["venueInfo.grass === false : null", 'venueInfo.grass === true : null']], ['G11', 'G12', 'R1b', 'Y3']],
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
  ['M44 the NHL identity lookup is removed', [['if (!espnEventId && nhleId && env.ARCHIVE_DB) {', 'if (false) {']], ['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R9', 'R10', 'R11']],
  ['M45 the NHL documents are asked for only when an ESPN id is known (ESPN required again)', [['const nativePromise = nhl?.base && nhleId', 'const nativePromise = nhl?.base && nhleId && espnEventId']], ['R6', 'R7', 'R8', 'R11', 'R12']],
  ['M46 an NHL game\'s briefs are asked under the ESPN id only', [['[...new Set([espnEventId, nhleId].filter(Boolean))]', '[espnEventId].filter(Boolean)']], ['R3', 'R6']],
  ['M47 not_applicable is collapsed into unavailable', [["g.state === 'pre' ? 'not_applicable'", "g.state === 'pre' ? 'unavailable'"]], ['R10', 'R11', 'A4']],
  ['M48 a missing value in the preferred source overwrites a present one in the next', [['for (const [source, value] of candidates) if (present(value)) return { value, source };', 'for (const [source, value] of candidates) return { value, source };']], ['R1b', 'R4', 'R7', 'R11', 'R12', 'A2', 'A4', 'A5', 'A1', 'S6', 'S6b', 'S6c', 'S7', 'S8b', 'S9', 'S10', 'S10b', 'S11', 'S12', 'A6', 'A7']],
  ['M49 the NHL-derived series wording is preferred over ESPN\'s', [["    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],\n    ['nhl_native', nat?.seasonSeriesSummary],", "    ['nhl_native', nat?.seasonSeriesSummary],\n    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],"]], ['R1b', 'A2']],
  ['M50 the bare NHL game id no longer finds the game', [[' || (g.nhleGameId != null && String(g.nhleGameId) === event)', '']], ['R2']],
  ['M51 an identity lookup failure still reads context ok', [["      espnVia = 'lookup_failed';\n      contextOk = false;", "      espnVia = 'lookup_failed';\n      contextOk = true;"]], ['R7']],
  ['M52 ESPN is asked for an NHL game whose ESPN id is not known', [['const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId);', 'const summaryAttempted = Boolean(summaryPath && espnBase && (espnEventId || nhleId));']], ['R6', 'R7', 'R11']],
  ['M53 sources.nhl is served for every game', [["...(nat ? { nhl: nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable' } : {}),", "nhl: nat ? (nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable') : 'not_attempted',"]], ['R9', 'R13a', 'S6', 'S16', 'X1', 'X2']],
  ['M54 a game in play is cached 300 s', [["const ttl = slateGame.state === 'live' ? 30 : 300;", 'const ttl = 300;']], ['R1d']],
  // The red sets of M12, M13, M18, M20, M48 and M53 above were extended on 2026-12-15 with the Phase 3 rows that go red under the same break (each read, not assumed: the soccer rows depend on the summary
  // path (M13), on a failed archive read being seen as failed (M12), on an absent injuries list staying null (M18), on a venue with no grass key staying null (M20), on the venue winner and on
  // sources.nhl staying absent (M48, M53)).
  // Phase 3 (2026-12-15, the source-resilience handoff, workstream C): the BSD venue fallback for a soccer game (src/gio-bsd.js, and its wiring in src/gio-v1.js and src/index.js).
  // The red sets are declared here, from the S, A and W rows above, before any run. M63 is the handoff's own "remove the BSD fallback".
  ['M55 BSD ranks first for the venue name', [["['archive', contextRow?.venue], ['bsd', bsdVenue?.venue?.name]]", "['archive', contextRow?.venue]]"], ["const venueName = firstPresent([['espn_summary', venueInfo?.fullName],", "const venueName = firstPresent([['bsd', bsdVenue?.venue?.name], ['espn_summary', venueInfo?.fullName],"]], ['S6', 'S7', 'S8b', 'A6']],
  ['M56 BSD ranks first for the venue city', [["['nhl_native', nat?.venue?.city], ['bsd', bsdVenue?.venue?.city]]", "['nhl_native', nat?.venue?.city]]"], ["const venueCity = firstPresent([['espn_summary', venueInfo?.address?.city],", "const venueCity = firstPresent([['bsd', bsdVenue?.venue?.city], ['espn_summary', venueInfo?.address?.city],"]], ['A6']],
  ['M57 BSD is asked without a stored id', [["const bsdVenue = bsdVia === 'archive_stored' && bsd?.base", 'const bsdVenue = bsd?.base']], ['S9']],
  ['M58 BSD is asked though the other sources answered (the need test is gone)', [[' && bsdVenueNeeded({ espnVenue: summaryResp?.gameInfo?.venue, slateVenue: slateGame.venue, archiveVenue: contextRow?.venue })', '']], ['S8', 'X2']],
  ['M59 every sport counts as covered by BSD', [['const bsdApplicable = Number.isFinite(v2Leagues?.[sport]?.bsdLeagueId);', 'const bsdApplicable = true;']], ['R1', 'R13a', 'S14']],
  ['M60 an archive read that failed is reported as no stored id', [["if (!contextOk) bsdVia = 'lookup_failed';", "if (!contextOk) bsdVia = 'none';"]], ['S13']],
  ['M61 what BSD said when it differs from the winner is not recorded', [['? { [venueName.source]: venueName.value, bsd: bsdName } : null;', '? null : null;']], ['S7', 'S8b', 'A6']],
  ['M62 sources.bsd is served for every game', [["...(bsdVenue ? { bsd: bsdVenue.venue ? 'ok' : 'unavailable' } : {}),", "bsd: bsdVenue ? (bsdVenue.venue ? 'ok' : 'unavailable') : 'not_attempted',"]], ['R1', 'R4', 'S8', 'S9', 'S12', 'A7', 'X2']],
  ['M63 the BSD fallback is removed (the handoff\'s own mutation)', [["const bsdVenue = bsdVia === 'archive_stored' &&", "const bsdVenue = false && bsdVia === 'archive_stored' &&"]], ['S6', 'S6c', 'S7', 'S8b', 'S10', 'S10b', 'S11', 'S15', 'X1']],
  ['M64 the game\'s start is not given to the kickoff check', [['expectedStart: slateGame.start || contextRow?.start_time || null }', 'expectedStart: null }']], ['S11']],
  ['M65 the archive read does not select bsd_event_id', [['home_team_id, bsd_event_id FROM regular_season_games WHERE espn_event_id = ? LIMIT 1', 'home_team_id FROM regular_season_games WHERE espn_event_id = ? LIMIT 1']], ['S6', 'S6c', 'S7', 'S8', 'S8b', 'S10', 'S10b', 'S11', 'S12', 'S15', 'X1']],
  ['M66 the need test ignores the city', [['const haveCity = present(espnVenue?.address?.city);', 'const haveCity = true;']], ['S4', 'S6', 'S7', 'S8b', 'S10', 'S10b', 'S11', 'S15', 'X1'], 'gio-bsd'],
  ['M67 the archive and the slate no longer supply a name', [['const haveName = present(espnVenue?.fullName) || present(slateVenue) || present(archiveVenue);', 'const haveName = present(espnVenue?.fullName);']], ['S4'], 'gio-bsd'],
  ['M68 the kickoff check is gone', [['if (gap !== null && gap > BSD_KICKOFF_REFUSE_MINUTES) return', 'if (false) return']], ['S3', 'S3b', 'S11'], 'gio-bsd'],
  ['M69 a kickoff exactly on the refuse window is refused', [['gap > BSD_KICKOFF_REFUSE_MINUTES', 'gap >= BSD_KICKOFF_REFUSE_MINUTES']], ['S3b'], 'gio-bsd'],
  ['M70 the id the event answered is not compared with the id asked', [['if (String(detail.id) !== String(bsdEventId)) return', 'if (false) return']], ['S3'], 'gio-bsd'],
  ['M71 the id the venue answered is not compared with the one the event named', [['if (String(venue.id) !== String(venueId)) return', 'if (false) return']], ['S3'], 'gio-bsd'],
  ['M72 the edge cache is not read', [['const hit = cache ? await cache.match(key) : null;', 'const hit = null;']], ['S5', 'S15'], 'gio-bsd'],
  ['M73 the cache entry lives ten times as long as the constant says', [["'Cache-Control': `public, max-age=${BSD_TTL_SECONDS}`", "'Cache-Control': 'public, max-age=3000'"]], ['S5'], 'gio-bsd'],
  ['M74 a failure is thrown, not read as unavailable', [['    return json;\n  } catch {\n    return null;\n  }', '    return json;\n  } catch (e) {\n    throw e;\n  }']], ['S5b', 'S10b'], 'gio-bsd'],
  ['M75 an id that is not a number is asked upstream', [['if (!/^\\d+$/.test(id)) return', 'if (false) return']], ['S5b'], 'gio-bsd'],
  ['M76 the venue is asked though the event did not answer', [['const venue = venueIdOk ? await getJson(', 'const venue = true ? await getJson(']], ['S5b', 'S10'], 'gio-bsd'],
  ['M77 the headers are not sent', [['fetchFn(url, { headers, signal: AbortSignal.timeout(BSD_TIMEOUT_MS) })', 'fetchFn(url, { signal: AbortSignal.timeout(BSD_TIMEOUT_MS) })']], ['S5'], 'gio-bsd'],
  ['M78 no timeout signal is sent', [['fetchFn(url, { headers, signal: AbortSignal.timeout(BSD_TIMEOUT_MS) })', 'fetchFn(url, { headers })']], ['S5'], 'gio-bsd'],
  ['M79 an empty or blank venue field is served as a value', [["const text = v => (typeof v === 'string' && v.trim() ? v.trim() : null);", "const text = v => (typeof v === 'string' ? v : null);"]], ['S3', 'S3c'], 'gio-bsd'],
  ['M80 the reason BSD gave no venue is not recorded in the venue group', [["...(bsdVenue && !bsdVenue.venue ? { bsd: bsdVenue.reason || 'unavailable' } : {})", '']], ['S10', 'S10b', 'S11', 'A7']],
  ['M81 sources.bsd says ok when BSD returned no venue', [["...(bsdVenue ? { bsd: bsdVenue.venue ? 'ok' : 'unavailable' } : {}),", "...(bsdVenue ? { bsd: 'ok' } : {}),"]], ['S10', 'S10b', 'S11', 'A7']],
  ['M82 the route call no longer passes BSD', [["bsd: env.BSD_API_TOKEN ? { base:", "bsd: false ? { base:"]], ['W1'], 'index'],
  ['M83 the route call sends the token under another scheme', [["headers: { 'Authorization': `Token ${env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } } : null, handleV2Games, findBriefs,", "headers: { 'Authorization': `Bearer ${env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } } : null, handleV2Games, findBriefs,"]], ['W1'], 'index'],
  ['M84 the ESPN-off switch is open to every caller (the gate is not asked)', [["if (!espnOffAllowed(request)) return refuse(401, 'espn-off switch not authorized');", "if (false) return refuse(401, 'espn-off switch not authorized');"]], ['X3', 'X4', 'X5']],
  ['M85 a route call that wires no gate opens the switch (the default is open)', [["espnOffAllowed = () => false }) {", "espnOffAllowed = () => true }) {"]], ['X4']],
  ['M86 a switch value other than off is not refused', [["if (espnSwitch !== 'off') return refuse(400, \"_espn must be 'off' or absent\");", "if (false) return refuse(400, \"_espn must be 'off' or absent\");"]], ['X5']],
  ['M87 only the exact value off counts as the switch (any other value is read as no switch, and not even gated)', [["const espnOff = espnSwitch !== null;", "const espnOff = espnSwitch === 'off';"]], ['X5']],
  ['M88 ESPN\'s summary is still asked when the switch is on', [["if (summaryAttempted && !espnOff) {", "if (summaryAttempted) {"]], ['X1']],
  ['M89 a switched read says ESPN was not asked at all (not_attempted) instead of asked and unanswered', [["const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId);", "const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId && !espnOff);"]], ['X1']],
  ['M90 a switched read is cached like an ordinary one', [["'Cache-Control': espnOff ? 'no-store' : `public, max-age=${ttl}`,", "'Cache-Control': `public, max-age=${ttl}`,"]], ['X2']],
  ['M91 a switched read carries no header saying the switch took', [["...(espnOff ? { 'X-FIELD-Espn-Switch': 'off' } : {}),", ""]], ['X2']],
  ['M92 the switch\'s refusals are cacheable', [["'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });", "'Content-Type': 'application/json' } });"]], ['X3', 'X5']],
  ['M93 the refused switch still reads the slate first', [["if (!espnOffAllowed(request)) return refuse(401, 'espn-off switch not authorized');", "if (!espnOffAllowed(request)) { await handleV2Games(new URL(url.toString()), env, ctx, request); return refuse(401, 'espn-off switch not authorized'); }"]], ['X3', 'X4']],
  ['M94 the route call gates the switch with the shared relay secret, which is published', [["espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env)", "espnOffAllowed: (req) => relaySecretMatches(req?.headers.get('X-FIELD-Relay'), env)"]], ['X7'], 'index'],
  ['M95 the route call gates the switch with nothing (always allowed)', [["espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env)", "espnOffAllowed: (req) => true"]], ['X7'], 'index'],
  ['M96 the route call does not wire the gate at all', [[", espnOffAllowed: (req) => mcpBearerMatches(req?.headers.get('Authorization'), env) });", " });"]], ['X7'], 'index'],
  ['M97 the admin bearer check accepts any header', [["typeof header === 'string' && header.replace('Bearer ', '') === s;", "typeof header === 'string' && header.replace('Bearer ', '') !== undefined;"]], ['X8'], 'index'],
  ['M98 the admin bearer check accepts an empty secret (an unset binding then matches an empty header)', [["return typeof s === 'string' && s.length > 0 && typeof header === 'string'", "return typeof s === 'string' && typeof header === 'string'"]], ['X8'], 'index'],
  ['M99 football is in the sports an indoor flag is served for', [["export const INDOOR_SURFACE_FAMILIES = ['basketball', 'hockey'];", "export const INDOOR_SURFACE_FAMILIES = ['basketball', 'hockey', 'football'];"]], ['Y1', 'Y2', 'Y3']],
  ['M100 indoor ignores the sport again (a surface flag is read as a roof everywhere)', [["INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "typeof venueInfo?.grass === 'boolean' ?"]], ['Y2', 'Y3']],
  ['M101 a game with no sport family is served indoor (fail open instead of closed)', [["INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "(sportFamily == null || INDOOR_SURFACE_FAMILIES.includes(sportFamily)) && typeof venueInfo?.grass === 'boolean' ?"]], ['Y2', 'Y3']],
  ['M102 basketball is not in the sports an indoor flag is served for', [["export const INDOOR_SURFACE_FAMILIES = ['basketball', 'hockey'];", "export const INDOOR_SURFACE_FAMILIES = ['hockey'];"]], ['G11', 'G12', 'Y1', 'Y3']],
  ['M103 hockey is not in the sports an indoor flag is served for', [["export const INDOOR_SURFACE_FAMILIES = ['basketball', 'hockey'];", "export const INDOOR_SURFACE_FAMILIES = ['basketball'];"]], ['G11', 'G12', 'Y1', 'R1b']],
  ['M104 an entry with an ESPN sport is no longer classified by it', [["  if (typeof cfg?.espnSport === 'string') return cfg.espnSport;\n", '']], ['Y1', 'Y3']],
  ['M105 the NHL entry is no longer classified as hockey', [["  if (cfg?.nhleSource === true) return 'hockey';\n", '']], ['Y1', 'R1b']],
  ['M106 the NHL entry is classified as basketball', [["  if (cfg?.nhleSource === true) return 'hockey';", "  if (cfg?.nhleSource === true) return 'basketball';"]], ['Y1']],
  ['M107 the route does not pass the sport family to the assembler', [["    sportFamily: sportFamilyOf(v2Leagues?.[sport]),\n", '']], ['Y3', 'R1b']],
  ['M108 the route classifies the sport KEY, not the league entry', [['sportFamily: sportFamilyOf(v2Leagues?.[sport]),', 'sportFamily: sportFamilyOf(sport),']], ['Y3', 'R1b']],
];

// A mutation names the module it breaks (the 4th element: 'gio-v1' by default, or 'gio-identity' / 'gio-nhl'). For another module the harness writes the weakened copy beside
// the source, writes a copy of gio-v1.js whose import of that module points at the weakened copy, and tells this check where both are (GIO_MODULE, GIO_IDENTITY_MODULE,
// GIO_NHL_MODULE), so a break in a module is seen through the route and not only through a direct import.
const INDEX = fileURLToPath(new URL('../src/index.js', import.meta.url));
const TARGETS = { 'gio-v1': GIO, 'gio-identity': IDENT, 'gio-nhl': NHL_NATIVE, 'gio-bsd': BSD_MOD, index: INDEX };
const MODULE_ENV = { 'gio-identity': 'GIO_IDENTITY_MODULE', 'gio-nhl': 'GIO_NHL_MODULE', 'gio-bsd': 'GIO_BSD_MODULE', index: 'GIO_INDEX_SOURCE' };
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

const { assembleGioV1, handleV2GioRoute, espnSummaryPath, sportFamilyOf, INDOOR_SURFACE_FAMILIES } = await import(pathToFileURL(process.env.GIO_MODULE || GIO).href);
const { resolveNhlTwins } = await import(pathToFileURL(process.env.GIO_IDENTITY_MODULE || IDENT).href);
const { extractNhlNative, fetchNhlNative } = await import(pathToFileURL(process.env.GIO_NHL_MODULE || NHL_NATIVE).href);
const { extractBsdVenue, fetchBsdVenue, bsdVenueNeeded, BSD_TTL_SECONDS } = await import(pathToFileURL(process.env.GIO_BSD_MODULE || BSD_MOD).href);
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
// G rows: the summary leg. G1 reads the 31 REAL V2_LEAGUES entries out of src/index.js (the source, not a copy of it) and runs the gate over them.
const INDEX_SRC = readFileSync(process.env.GIO_INDEX_SOURCE || fileURLToPath(new URL('../src/index.js', import.meta.url)), 'utf8');
const V2 = (() => {
  const a = INDEX_SRC.indexOf('const V2_LEAGUES = {');
  const b = INDEX_SRC.indexOf('\n};', a);
  const body = INDEX_SRC.slice(a + 'const V2_LEAGUES = '.length, b + 3).replace(/^\s*\/\/.*$/gm, '').replace(/,\s*\/\/[^\n]*$/gm, ',').replace(/([^:"'])\/\/[^\n]*$/gm, '$1');
  return new Function('return ' + body.trim().replace(/;$/, ''))();
})();
row('G1 the gate over the 31 real V2_LEAGUES entries: 26 have a summary path, nhl, pga, aflw, atp and wta have none, and all 19 soccer-pathed entries read soccer/<espnLeague>', () => {
  assert.equal(Object.keys(V2).length, 31);
  const none = Object.keys(V2).filter(k => espnSummaryPath(V2[k]) === null).sort();
  assert.deepEqual(none, ['aflw', 'atp', 'nhl', 'pga', 'wta']);
  const soccer = Object.keys(V2).filter(k => V2[k].sport === 'soccer' || k === 'wc26');
  assert.equal(soccer.length, 19);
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
row('W2 BSD covers 14 of the 31 real V2_LEAGUES entries (a numeric bsdLeagueId); the five other soccer-pathed ones (eflone, efltwo, efltrophy, facup, wc26) and every non-soccer sport are not_applicable', () => {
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
  row('G4 a soccer game (an entry with espnLeague and no espnSport) asks ESPN for soccer/<league> on the given base, and its venue, market and leaders are served', () => {
    assert.deepEqual(r.urls, [`${BASE_URL}/sports/soccer/eng.1/summary?event=401879205`]);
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
  row('G11 grass false serves indoor true for basketball and for hockey (a court and a rink: the surface flag implies a building)', () => {
    assert.equal(venueOf({ fullName: 'Arena', grass: false }), true);
    assert.equal(venueOf({ fullName: 'Rink', grass: false }, 'hockey'), true);
  });
  row('G12 grass true serves indoor false for basketball and for hockey', () => {
    assert.equal(venueOf({ fullName: 'Ground', grass: true }), false);
    assert.equal(venueOf({ fullName: 'Ground', grass: true }, 'hockey'), false);
  });
  // Y rows: the owner decision of 2026-12-16, "Keep for basketball and hockey": `indoor` is served for those two sports and is null for every other one.
  row('Y1 the real V2_LEAGUES entries (31, read out of src/index.js): exactly nba, wnba, cbb and nhl are in a sport whose surface flag is served as indoor; nfl and cfb are football, mlb baseball, afl australian-football; every soccer entry and every other one has no family', () => {
    assert.deepEqual([...INDOOR_SURFACE_FAMILIES].sort(), ['basketball', 'hockey']);
    assert.equal(Object.keys(V2).length, 31);
    const served = Object.keys(V2).filter(k => INDOOR_SURFACE_FAMILIES.includes(sportFamilyOf(V2[k]))).sort();
    assert.deepEqual(served, ['cbb', 'nba', 'nhl', 'wnba']);
    assert.deepEqual(['nba', 'wnba', 'cbb', 'nhl', 'nfl', 'cfb', 'mlb', 'afl'].map(k => sportFamilyOf(V2[k])), ['basketball', 'basketball', 'basketball', 'hockey', 'football', 'football', 'baseball', 'australian-football']);
    const soccer = Object.keys(V2).filter(k => V2[k].sport === 'soccer' || k === 'wc26');
    assert.equal(soccer.length, 19);
    for (const k of soccer) assert.equal(sportFamilyOf(V2[k]), null, k);
    assert.equal(sportFamilyOf(undefined), null);
    assert.equal(sportFamilyOf({}), null);
  });
  row('Y2 a surface flag is not a roof outside basketball and hockey: grass false (turf) and grass true serve indoor null for football, baseball, australian-football, soccer, a family nobody classified and no family at all', () => {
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
// Every fixture is a REAL capture, named and read here: six NHL games from api-web (five finals, one not started; NO game in play was captured, so no row below claims the live
// shape), three ESPN hockey/nhl summaries, and the archive's NHL rows of two dates exactly as D1 returned them. What a row builds from them (a slate game, a database stand-in,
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
  assert.deepEqual(l[0], { category: 'first star', player: 'R. Dahlin', teamAbbr: 'BUF', displayValue: '1 G, 1 A' });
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
async function askNhl({ nhle = 2026020535, date = '2026-12-14', event = null, db = archiveDb(), withNhl = true, nhlFail = null, espnFail = null, state = null, briefs = null, noDb = false } = {}) {
  const game = slateOf(nhle, state ? { state } : {});
  const urls = [];
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const url = String(u);
    urls.push(url);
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
      url: new URL(`https://relay.example/v2/gio?sport=nhl&date=${date}&event=${event ?? game.id}`), env: noDb ? {} : { ARCHIVE_DB: db }, ctx: {}, request: null,
      v2Leagues: { nhl: { sport: 'nhl', nhleSource: true } }, espnBase: ESPN_BASE_T, nhl: withNhl ? { base: NHL_BASE_T, headers: { 'X-NHL': '1' } } : null, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
      findBriefs: async (env, id) => { asked.push(id); return briefs ? briefs(id) : { gameBriefs: [], slateBrief: null, priorBrief: null }; },
    });
    return { status: res.status, body: JSON.parse(await res.text()), urls, asked, db, cache: res.headers.get('Cache-Control') };
  } finally { globalThis.fetch = realFetch; }
}
const ESPN_URL_535 = `${ESPN_BASE_T}/sports/hockey/nhl/summary?event=401892930`;
{
  const r = await askNhl();
  row('R1 an NHL game asked for with no ESPN id: its ESPN twin is read from the archive ONCE (one date read), the id is 401892930, the summary is asked for under it and served, the NHL is asked for its two documents', () => {
    assert.equal(r.status, 200);
    assert.equal(r.db.calls.length, 1);
    assert.match(r.db.calls[0].sql, /FROM regular_season_games WHERE date = \? AND lower\(sport\) = 'nhl'/);
    assert.deepEqual(r.db.calls[0].a, ['2026-12-14']);
    assert.equal(r.body.id, 'nhl:2026020535');
    assert.equal(r.body.espnEventId, '401892930');
    assert.equal(r.body.archiveId, 'NHL_2026-12-14_e401892930');
    assert.deepEqual(r.body.identity, { espn: 'archive_twin', bsd: 'not_applicable', providerIds: { espn: '401892930', nhle: '2026020535', bsd: null } });
    assert.deepEqual(r.urls.sort(), [ESPN_URL_535, `${NHL_BASE_T}/v1/gamecenter/2026020535/landing`, `${NHL_BASE_T}/v1/gamecenter/2026020535/right-rail`].sort());
    assert.deepEqual(r.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'ok', nhl: 'ok' });
  });
  row('R1b the object holds ESPN\'s market, leaders, injuries, surface and series AND the NHL\'s streams and period scores, each from the source its group names', () => {
    const b = r.body;
    assert.equal(b.market.provider, 'DraftKings');
    assert.equal(b.market.overUnder, 6.5);
    assert.equal(b.market.impliedWinProb.draw, null);
    assert.equal(b.leaders.length, 6);
    assert.deepEqual(b.leaders[0], { category: 'goals', player: 'Will Smith', teamAbbr: 'SJ', displayValue: '2' });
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
  const briefs = await askNhl({ briefs: (id) => ({ gameBriefs: id === '401892930' ? [{ brief_type: 'game_recap', brief_text: 'Recap text (stand-in).', created_at: '2026-12-14 22:00:24' }] : [{ brief_type: 'night_owl', brief_text: 'Night owl text (stand-in).', created_at: '2026-12-15 03:17:48' }], slateBrief: null, priorBrief: null }) });
  row('R3 the briefs of an NHL game are asked under BOTH ids (the ESPN id, then the NHL id) and the newest of all is served with its type (timestamps and types are the real ones from D1 2026-12-15, the texts are stand-ins)', () => {
    assert.deepEqual(briefs.asked, ['401892930', '2026020535']);
    assert.equal(briefs.body.context.briefType, 'night_owl');
    assert.equal(briefs.body.context.brief, 'Night owl text (stand-in).');
    assert.equal(briefs.body.provenance.groups.brief.state, 'ok');
  });
}
{
  const refused = await askNhl({ espnFail: 'refused' });
  row('R4 ESPN refusing the summary (SIMULATED 403) leaves a native-fed object: sources.summary unavailable, market and injuries null with group state unavailable (asked, no answer), leaders and streams from the NHL', () => {
    assert.equal(refused.status, 200);
    assert.deepEqual(refused.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', nhl: 'ok' });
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
  row('R13a the NBA game: one archive read by ESPN id (not a date read), only the NBA summary asked for, identity slate, no nhl key', () => {
    assert.equal(calls.length, 1);
    assert.match(calls[0], /WHERE espn_event_id = \?/);
    assert.deepEqual(urls, [`${ESPN_BASE_T}/sports/basketball/nba/summary?event=401910098`]);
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
    match: async (req) => (store.has(req.url) ? new Response(store.get(req.url).body, { status: 200 }) : undefined),
    put: async (req, res) => { store.set(req.url, { body: await res.text(), cc: res.headers.get('Cache-Control') }); },
  } };
}
// The BSD stand-in server: answers from the real captures by id, and counts what it was asked.
function bsdServer({ fail = null } = {}) {
  const asked = [];
  const answer = async (u, init) => {
    const url = String(u);
    asked.push({ url, headers: init?.headers ?? null, signal: init?.signal ?? null });
    if (fail === 'throw') throw new Error('bsd unreachable');
    if (fail === 'http500') return new Response('boom', { status: 500 });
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

// The route for a soccer game. The archive row is a real one, the BSD answers are the real captures, ESPN's summary is a STAND-IN or a SIMULATED refusal.
async function askSoccer({ rowId = ARS, espn = 'down', slateVenue, archive = {}, bsd = 'on', bsdFail = null, cache = null, dbFail = false, league = { sport: 'soccer', espnLeague: 'eng.1', bsdLeagueId: 1 }, sport = 'epl', espnSwitch = null, gate = 'unset' } = {}) {
  const r = { ...socRow(rowId), ...archive };
  const game = { id: `espn:${r.espn_event_id}`, espnEventId: r.espn_event_id, sport: 'soccer', league: r.league, state: 'final', start: r.start_time,
    home: { name: r.home, abbr: null, score: r.home_score }, away: { name: r.away, abbr: null, score: r.away_score }, ...(slateVenue !== undefined ? { venue: slateVenue } : {}) };
  const db = { calls: [], prepare(sql) { return { bind: (...a) => ({ first: async () => { db.calls.push(sql); if (dbFail) throw new Error('d1 down'); const cols = (sql.match(/^SELECT (.+?) FROM /s)?.[1] || '').split(',').map(c => c.trim()); return Object.fromEntries(Object.entries(r).filter(([k]) => cols.includes(k))); }, all: async () => ({ results: [] }) }) }; } };
  const srv = bsdServer({ fail: bsdFail });
  const espnUrls = [];
  const slateAsked = [];
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.startsWith(BSD_BASE_T)) return srv.answer(u, init);
    espnUrls.push(url);
    if (espn === 'down') return new Response('Access Denied', { status: 403 });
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
  row('S6 ESPN refusing the summary (SIMULATED 403) for a game whose archive row stores a BSD id: BSD is asked (the event, then its venue), the city is BSD\'s, the name stays the archive\'s (BSD ranks last), the sources and groups say so', () => {
    assert.equal(down.status, 200);
    assert.deepEqual(down.bsdAsked, [`${BSD_BASE_T}/api/v2/events/209675/`, `${BSD_BASE_T}/api/v2/venues/18/`]);
    assert.deepEqual(down.body.venue, { name: 'Emirates Stadium', city: 'London', state: null, indoor: null });
    assert.deepEqual(down.body.identity, { espn: 'slate', bsd: 'archive_stored', providerIds: { espn: '401878746', nhle: null, bsd: '209675' } });
    assert.deepEqual(down.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', bsd: 'ok' });
    const v = down.body.provenance.groups.venue;
    assert.deepEqual([v.state, v.source, v.citySource, 'conflict' in v, 'bsd' in v], ['ok', 'archive', 'bsd', false, false]);
  });
  row('S6b the BSD values are exactly the ones BSD sent and nothing else is taken from BSD: market and injuries stay null with group state unavailable (asked ESPN, no answer), leaders empty, no zero anywhere, lineups never asked', () => {
    const b = down.body;
    assert.equal(b.market, null);
    assert.equal(b.context.injuriesCount, null);
    assert.deepEqual(b.leaders, []);
    assert.deepEqual([b.provenance.groups.market.state, b.provenance.groups.injuries.state, b.provenance.groups.leaders.state], ['unavailable', 'unavailable', 'unavailable']);
    assert.ok(down.bsdAsked.every(u => !/lineups|player-stats|stats|odds|h2h|availability/.test(u)));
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
  const ok = await askSoccer({ espn: 'ok' });
  row('S8 ESPN answering with the venue\'s name and city (STAND-IN summary): BSD is not asked at all, the venue is ESPN\'s, sources has no bsd key, the BSD id is still reported', () => {
    assert.deepEqual(ok.bsdAsked, []);
    assert.deepEqual(ok.body.venue, { name: 'Emirates Stadium (ESPN stand-in)', city: 'London (ESPN stand-in)', state: null, indoor: null });
    assert.equal('bsd' in ok.body.provenance.sources, false);
    assert.equal(ok.body.identity.bsd, 'archive_stored');
    assert.equal(ok.body.identity.providerIds.bsd, '209675');
    const v = ok.body.provenance.groups.venue;
    assert.deepEqual([v.source, v.citySource], ['espn_summary', 'espn_summary']);
  });
  const nocity = await askSoccer({ espn: 'nocity' });
  row('S8b ESPN naming the venue but giving no city (STAND-IN): BSD is asked, fills the city only, and ESPN\'s name stays (BSD\'s "Emirates Stadium" differs from the stand-in\'s name and is recorded)', () => {
    assert.equal(nocity.bsdAsked.length, 2);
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
    assert.deepEqual(dead.bsdAsked, [`${BSD_BASE_T}/api/v2/events/209675/`], 'a failed event read makes no venue read');
  });
  const gone = await askSoccer({ bsdFail: 'throw' });
  row('S10b BSD unreachable (SIMULATED: the request throws): 200, sources.bsd unavailable, the venue group names event_unavailable, the archive name is served and the city is null', () => {
    assert.equal(gone.status, 200, String(gone.threw));
    assert.equal(gone.body.provenance.sources.bsd, 'unavailable');
    assert.equal(gone.body.provenance.groups.venue.bsd, 'event_unavailable');
    assert.deepEqual(gone.body.venue, { name: 'Emirates Stadium', city: null, state: null, indoor: null });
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
  const c1 = await askSoccer({ cache: shared });
  const c2 = await askSoccer({ cache: shared });
  row('S15 two renders of the same game with ESPN down cost BSD two upstream requests in all: the second is served from the edge cache (REAL edge cache not exercised: a fake keyed by URL)', () => {
    assert.equal(c1.bsdAsked.length, 2);
    assert.equal(c2.bsdAsked.length, 0);
    assert.deepEqual(c2.body.venue, c1.body.venue);
    assert.equal(c2.body.provenance.sources.bsd, 'ok');
  });
  row('S16 the response is cached 300 s as before (a final), and the NHL-only fields are absent from a soccer object', () => {
    assert.equal('nhl' in down.body.provenance.sources, false);
    assert.equal(down.body.espnEventId, '401878746');
  });

  // X rows: the ESPN-off switch (`?_espn=off`, owner order 2026-12-16). The stand-in ESPN below ANSWERS (espn: 'up'), so a summary that was not sent is the switch, not an outage.
  const strip = (b) => { const c = JSON.parse(JSON.stringify(b)); delete c.provenance.assembledAt; return c; };
  const ctl = await askSoccer({ espn: 'up' });
  const swOff = await askSoccer({ espn: 'up', espnSwitch: 'off', gate: 'allow' });
  row('X1 ?_espn=off from an allowed caller sends no request to ESPN though ESPN would have answered, BSD is asked, and the object is, key for key, the one a real ESPN refusal gives (S6), assembledAt aside', () => {
    assert.equal(swOff.status, 200);
    assert.deepEqual(swOff.espnUrls, []);
    assert.deepEqual(swOff.bsdAsked, [`${BSD_BASE_T}/api/v2/events/209675/`, `${BSD_BASE_T}/api/v2/venues/18/`]);
    assert.deepEqual(swOff.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', bsd: 'ok' });
    assert.deepEqual(strip(swOff.body), strip(down.body));
  });
  row('X2 a switched read says so in a header and is never stored; the same game read without the switch has neither, asks ESPN once, asks BSD nothing, and is cached 300 s', () => {
    assert.equal(swOff.headers.get('X-FIELD-Espn-Switch'), 'off');
    assert.equal(swOff.headers.get('Cache-Control'), 'no-store');
    assert.equal(ctl.headers.get('X-FIELD-Espn-Switch'), null);
    assert.equal(ctl.headers.get('Cache-Control'), 'public, max-age=300');
    assert.equal(ctl.espnUrls.length, 1);
    assert.deepEqual(ctl.bsdAsked, []);
    assert.deepEqual(ctl.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'ok' });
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
console.log(`  Phase 2 fixtures: ${NATIVE_FX.games.length} NHL games (5 final, 1 not started; no game in play), ${ESPN_FX.games.length} ESPN NHL summaries, ${ARCH_FX.rows.length} archive rows of 2 dates; identity rows I1-I11, adapter rows N1-N9, route rows R1-R13, assembler rows A1-A5`);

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
      assert.equal(r.urls.length, 1, `${r.key}: the summary was asked once`);
      assert.equal(r.indoor, r.want, `${r.key} grass ${r.grass}`);
    }
  });
}

console.log(`\nchecked ${n} of 27 request combinations (sport, date and event each absent, empty or present; ${n - 1} must answer 400 and ask the slate for nothing) and, for the one that passes the guard, 3 upstream answers (a game, no game, the slate down): ${rows} rows. Not checked here: the route wiring in src/index.js is read as text (G3, W1) and not run, the handler is called directly, the ESPN summary and ARCHIVE_DB legs (v2Leagues and env are empty in the table; the assembler fixture above carries their shapes), and the live Worker`);
console.log(failed ? `SELF-TEST FAILED: ${failed}` : 'check-gio-v1 PASS');
process.exit(failed ? 1 : 0);
