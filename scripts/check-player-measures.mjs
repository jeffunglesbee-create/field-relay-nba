// check-player-measures.mjs: the test of scripts/player-measures.mjs, the one definition of each player measure (player plan step 2,
// docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md). Carried with it, byte-identical, wherever the definition is carried.
//
// Every match below is MADE UP for the test: ids 1 to 6, teams 10 and 20, no real player, club or figure. The shot rules handed in are stand-ins that read
// two made-up marks (`counts`, `on`); they are not a rule about shots. The real rules are the relay's src/shot-figures.js, and the definition under test
// must hold none of its own, which row N2 reads out of its source.
//
// Each rule here has a break in scripts/mutate-player-measures.mjs that must turn this file red (Rule 90).
// Usage: node scripts/check-player-measures.mjs --self-test      (prints `N/N checks passed`; exit 1 and a line on stderr for each failure)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MEASURES, VALUE_NAMES, POSITIONS, SAFEGUARDED, WHY, measuresOfMatch } from './player-measures.mjs'

if (!process.argv.includes('--self-test')) { console.error('usage: node scripts/check-player-measures.mjs --self-test'); process.exit(2) }

const RULES = { countsAsShot: s => s?.counts === true, isOnTarget: s => s?.on === true }
const row = (player_id, team_id, over = {}) => ({ player_id, team_id, minutes_played: 90, goal_assist: 0, total_pass: 30, total_tackle: 2, interception: 1, duel_won: 4, duel_lost: 3, ...over })
const shot = (player_id, home, over = {}) => ({ player_id, home, counts: true, on: false, xg: 0.1, ...over })
/** A finished match of two teams, three players each. Player 3 and player 6 are unused substitutes. */
const match = () => ({
  final: true, homeTeamId: 10, awayTeamId: 20, hasXg: true,
  playerStats: { event_id: 1, count: 6, player_stats: [
    row(1, 10, { goal_assist: 1 }), row(2, 10, { minutes_played: 61 }), row(3, 10, { minutes_played: 0, total_pass: 0, total_tackle: 0, interception: 0, duel_won: 0, duel_lost: 0 }),
    row(4, 20), row(5, 20, { minutes_played: 29 }), row(6, 20, { minutes_played: 0, total_pass: 0, total_tackle: 0, interception: 0, duel_won: 0, duel_lost: 0 }),
  ] },
  stats: {
    average_positions: { home: [{ player_id: 1, name: 'Made Up One', pos: 'F' }, { player_id: 2, name: 'Made Up Two', pos: 'm' }], away: [{ player_id: 4, name: 'Made Up Four', pos: 'G' }, { player_id: 5, name: 'Made Up Five', pos: 'D' }] },
    shotmap: [shot(1, true, { on: true, xg: 0.1 }), shot(1, true, { xg: 0.2 }), shot(1, true, { counts: false, on: true, xg: 0.76 }), shot(4, false, { on: true, xg: 0.345 })],
  },
  lineups: { lineup_status: 'confirmed', lineups: {
    home: { team_id: 10, players: [{ id: 1, name: 'Made Up One' }], substitutes: [{ id: 2, name: 'Made Up Two' }, { id: 3, name: 'Made Up Three' }] },
    away: { team_id: 20, players: [{ id: 4, name: 'Made Up Four' }], substitutes: [{ id: 5, name: 'Made Up Five' }, { id: 6, name: 'Made Up Six' }] },
  } },
  incidents: { event_id: 1, incidents: [
    { type: 'goal', goal_type: 'regular', player_id: 1, is_home: true, minute: 12 },
    { type: 'goal', goal_type: 'penalty', player_id: 1, is_home: true, minute: 40 },
    { type: 'goal', goal_type: 'ownGoal', player_id: 5, is_home: true, minute: 55 },
    { type: 'card', card_type: 'yellow', player_id: 2, is_home: true, minute: 30 },
    { type: 'card', card_type: 'yellowRed', player_id: 2, is_home: true, minute: 61 },
    { type: 'card', card_type: 'red', player_id: 4, is_home: false, minute: 70 },
    { type: 'card', card_type: 'yellow', player_id: null, is_manager: true, is_home: false, minute: 71 },
    { type: 'substitution', player_in_id: 5, player_out_id: 4, is_home: false, minute: 61 },
    { type: 'period', text: 'FT', is_live: false },
  ] },
})
const read = (change = () => {}, rules = RULES) => { const m = match(); change(m); return measuresOfMatch(m, rules) }
const of = (r, id) => { assert.equal(r.ok, true, r.reason); const p = r.players.find(x => x.playerId === id); assert.ok(p, `no line for player ${id}`); return p }
const is = (cell, value) => assert.deepEqual(cell, { value, unknown: null })
const isUnknown = (cell, why) => { assert.ok(typeof why === 'string' && why.length > 0, 'the test names a reason'); assert.deepEqual(cell, { value: null, unknown: why }) }
const rowsOf = m => m.playerStats.player_stats
const events = m => m.incidents.incidents

let passed = 0
const failures = []
const t = (id, claim, fn) => { try { fn(); passed++ } catch (e) { failures.push(`FAIL ${id} ${claim}: ${String(e.message).split('\n')[0]}`) } }

// ── the shape ──
t('D1', 'thirteen measures in the plan\'s order, fifteen values on every line', () => {
  assert.deepEqual(MEASURES.map(m => m[0]), ['minutes', 'start', 'position', 'shot', 'on target', 'xG', 'goal', 'assist', 'pass', 'tackle', 'interception', 'duel', 'card'])
  assert.deepEqual([...VALUE_NAMES], ['minutes', 'start', 'position', 'shot', 'onTarget', 'xg', 'goal', 'assist', 'pass', 'tackle', 'interception', 'duelWon', 'duelLost', 'yellow', 'red'])
  const r = read()
  assert.equal(r.players.length, 6)
  for (const p of r.players) assert.deepEqual(Object.keys(p), ['playerId', 'teamId', 'side', ...VALUE_NAMES])
  for (const p of r.players) for (const k of VALUE_NAMES) assert.ok((p[k].unknown === null) !== (p[k].value === null), `${k} of ${p.playerId} is a value or a reason, never both and never neither`)
})
t('D2', 'a match that is not finished is not read', () => {
  assert.deepEqual(read(m => { m.final = false }), { ok: false, reason: 'the match is not finished' })
  assert.deepEqual(read(m => { delete m.final }), { ok: false, reason: 'the match is not finished' })
  assert.deepEqual(read(m => { m.final = 'true' }), { ok: false, reason: 'the match is not finished' })
})
t('D3', 'a match without two teams, or without rows, is not read', () => {
  assert.equal(read(m => { m.awayTeamId = null }).reason, 'the event does not name two teams')
  assert.equal(read(m => { m.awayTeamId = 10 }).reason, 'the event does not name two teams')
  assert.equal(read(m => { m.playerStats = { count: 0 } }).reason, 'its player rows did not decode')
})
t('D4', 'the shot rules must be handed in', () => {
  assert.throws(() => measuresOfMatch(match()), /needs the relay's shot rules/)
  assert.throws(() => measuresOfMatch(match(), { countsAsShot: RULES.countsAsShot }), /needs the relay's shot rules/)
  assert.throws(() => measuresOfMatch(match(), { isOnTarget: RULES.isOnTarget }), /needs the relay's shot rules/)
})

// ── the row (rule 1) ──
t('R1', 'minutes, assists, passes, tackles, interceptions and duels are the row\'s numbers', () => {
  const r = read(m => Object.assign(rowsOf(m)[0], { minutes_played: 88, goal_assist: 2, total_pass: 41, total_tackle: 5, interception: 3, duel_won: 7, duel_lost: 6 }))
  const p = of(r, 1)
  is(p.minutes, 88); is(p.assist, 2); is(p.pass, 41); is(p.tackle, 5); is(p.interception, 3); is(p.duelWon, 7); is(p.duelLost, 6)
  is(of(r, 2).minutes, 61)
})
t('R2', 'a key the row does not carry is unknown, never 0, and the rest of the row still reads', () => {
  for (const [key, value] of [['minutes_played', 'minutes'], ['goal_assist', 'assist'], ['total_pass', 'pass'], ['total_tackle', 'tackle'], ['interception', 'interception'], ['duel_won', 'duelWon'], ['duel_lost', 'duelLost']]) {
    const p = of(read(m => { delete rowsOf(m)[0][key] }), 1)
    isUnknown(p[value], WHY.notRecorded)
    for (const other of ['minutes', 'assist', 'pass', 'tackle', 'interception', 'duelWon', 'duelLost'].filter(k => k !== value)) assert.equal(p[other].unknown, null, `${other} still reads when ${key} is missing`)
  }
})
t('R3', 'null, text, a negative and a fraction of a count are unknown', () => {
  for (const bad of [null, '12', -1, 2.5, NaN, true]) isUnknown(of(read(m => { rowsOf(m)[0].total_pass = bad }), 1).pass, WHY.notRecorded)
  isUnknown(of(read(m => { rowsOf(m)[0].minutes_played = null }), 1).minutes, WHY.notRecorded)
})
t('R4', 'a recorded 0 stays 0 when another player has more', () => {
  const p = of(read(), 3)
  is(p.minutes, 0); is(p.pass, 0); is(p.tackle, 0); is(p.duelWon, 0); is(p.duelLost, 0)
})
t('R5', 'a row with no player id gets no line and is counted (rule 2)', () => {
  const r = read(m => { rowsOf(m).push(row(null, 10, { name: 'Made Up One' }), { team_id: 20, minutes_played: 90 }, row('', 20)) })
  assert.equal(r.players.length, 6)
  assert.ok(r.players.every(p => typeof p.playerId === 'number'))
  assert.equal(r.notes.rowsWithoutId, 3)
  assert.equal(r.notes.rows, 9)
})
t('R6', 'two rows with one id: the row\'s numbers are unknown, the events still read', () => {
  const r = read(m => { rowsOf(m).push(row(1, 10, { total_pass: 99 })) })
  const p = of(r, 1)
  for (const k of ['minutes', 'assist', 'pass', 'tackle', 'interception', 'duelWon', 'duelLost']) isUnknown(p[k], WHY.twoRows)
  is(p.goal, 2); is(p.shot, 2)
  assert.equal(r.players.filter(x => x.playerId === 1).length, 1)
  assert.equal(r.notes.idsWithTwoRows, 1)
  is(of(r, 2).pass, 30)
})
t('R7', 'the side is the row\'s team; a row of a third team has no side', () => {
  const r = read(m => { rowsOf(m).push(row(7, 30)) })
  assert.equal(of(r, 1).side, 'home'); assert.equal(of(r, 4).side, 'away'); assert.equal(of(r, 7).side, null)
  assert.equal(of(r, 1).teamId, 10); assert.equal(of(r, 4).teamId, 20)
  assert.equal(of(read(m => { rowsOf(m).push(row(1, 20)) }), 1).side, null, 'two rows on two teams give no side')
})

// ── goals (rule 4) ──
t('G1', 'goals are the match events with his id; a penalty counts, an own goal does not', () => {
  const r = read()
  is(of(r, 1).goal, 2); is(of(r, 5).goal, 0); is(of(r, 4).goal, 0)
  is(of(read(m => { rowsOf(m)[0].goals = 9 }), 1).goal, 2)
  is(of(read(m => { events(m).push({ type: 'goal', goal_type: 'regular', player_id: '1', is_home: true }) }), 1).goal, 3, 'an id sent as text is the same id')
})
t('G2', 'a goal that names no scorer makes goals unknown for that side only', () => {
  const r = read(m => { events(m).push({ type: 'goal', goal_type: 'regular', player_id: null, is_home: false, minute: 80 }) })
  isUnknown(of(r, 4).goal, WHY.blindGoal); isUnknown(of(r, 5).goal, WHY.blindGoal); is(of(r, 1).goal, 2)
  assert.equal(r.notes.unclaimed.goals, 1)
  const noSide = read(m => { events(m).push({ type: 'goal', goal_type: 'regular', minute: 80 }) })
  isUnknown(of(noSide, 1).goal, WHY.blindGoal); isUnknown(of(noSide, 4).goal, WHY.blindGoal)
  const own = read(m => { events(m).push({ type: 'goal', goal_type: 'ownGoal', player_id: null, is_home: false, minute: 80 }) })
  is(of(own, 4).goal, 0)
  const third = read(m => { rowsOf(m).push(row(7, 30)); events(m).push({ type: 'goal', goal_type: 'regular', player_id: null, is_home: false, minute: 80 }) })
  isUnknown(of(third, 7).goal, WHY.blindGoal)
})
t('G3', 'match events that did not decode leave goals and cards unknown', () => {
  for (const bad of [null, {}, { incidents: 'none' }]) {
    const p = of(read(m => { m.incidents = bad }), 1)
    isUnknown(p.goal, WHY.noEvents); isUnknown(p.yellow, WHY.noEvents); isUnknown(p.red, WHY.noEvents)
    is(p.pass, 30)
  }
})

// ── cards (rule 4) ──
t('C1', 'yellow cards are counted; a second yellow is a red and not a second yellow; a straight red is a red', () => {
  const r = read()
  is(of(r, 2).yellow, 1); is(of(r, 2).red, 1)
  is(of(r, 4).yellow, 0); is(of(r, 4).red, 1)
  is(of(r, 1).yellow, 0); is(of(r, 1).red, 0)
  const two = read(m => { events(m).push({ type: 'card', card_type: 'yellow', player_id: 1, is_home: true }, { type: 'card', card_type: 'yellow', player_id: 1, is_home: true }) })
  is(of(two, 1).yellow, 2); is(of(two, 1).red, 0)
})
t('C2', 'a manager\'s card is nobody\'s; a player\'s card that names no player makes cards unknown for that side', () => {
  const r = read()
  is(of(r, 5).yellow, 0); is(of(r, 5).red, 0)
  assert.equal(r.notes.unclaimed.cards, 0)
  const mine = read(m => { events(m).push({ type: 'card', card_type: 'yellow', player_id: 5, is_manager: true, is_home: false }) })
  is(of(mine, 5).yellow, 0)
  const blind = read(m => { events(m).push({ type: 'card', card_type: 'yellow', player_id: null, is_home: true }) })
  isUnknown(of(blind, 1).yellow, WHY.blindCard); isUnknown(of(blind, 1).red, WHY.blindCard); is(of(blind, 5).yellow, 0); is(of(blind, 4).red, 1)
})
t('C3', 'a card of a kind this file does not know leaves that player\'s cards unknown', () => {
  const r = read(m => { events(m).push({ type: 'card', card_type: 'blue', player_id: 1, is_home: true }) })
  isUnknown(of(r, 1).yellow, WHY.oddCard); isUnknown(of(r, 1).red, WHY.oddCard); is(of(r, 2).yellow, 1)
})

// ── shots (rule 3) ──
t('S1', 'a player\'s shots are the shots with his id that the handed-in rule counts; on target by the handed-in rule', () => {
  const r = read()
  is(of(r, 1).shot, 2); is(of(r, 1).onTarget, 1); is(of(r, 4).shot, 1); is(of(r, 4).onTarget, 1); is(of(r, 2).shot, 0); is(of(r, 2).onTarget, 0)
  is(of(read(m => { rowsOf(m)[0].total_shots = 9; rowsOf(m)[0].shots_on_target = 9 }), 1).shot, 2)
})
t('S2', 'the numbers follow whatever rules are handed in', () => {
  const all = read(() => {}, { countsAsShot: () => true, isOnTarget: () => true })
  is(of(all, 1).shot, 3); is(of(all, 1).onTarget, 3)
  const other = read(() => {}, { countsAsShot: s => s?.counts === true, isOnTarget: s => s?.player_id === 4 })
  is(of(other, 1).shot, 2); is(of(other, 1).onTarget, 0); is(of(other, 4).onTarget, 1)
})
t('S3', 'xG is the sum over his counted shots, to three places', () => {
  const r = read()
  is(of(r, 1).xg, 0.3); is(of(r, 4).xg, 0.345); is(of(r, 2).xg, 0)
  is(of(read(m => { m.stats.shotmap.push(shot(1, true, { xg: 0.0004 })) }), 1).xg, 0.3)
  is(of(read(m => { rowsOf(m)[0].expected_goals = 9.9 }), 1).xg, 0.3)
})
t('S4', 'a match the provider says has no expected goals: xG unknown, the counts still read', () => {
  const p = of(read(m => { m.hasXg = false }), 1)
  isUnknown(p.xg, WHY.noXg); is(p.shot, 2); is(p.onTarget, 1)
  isUnknown(of(read(m => { m.hasXg = false }), 2).xg, WHY.noXg)
})
t('S5', 'a counted shot of his with no xG value leaves his xG unknown and nobody else\'s', () => {
  for (const bad of [null, undefined, '0.2', -0.1, NaN]) {
    const r = read(m => { m.stats.shotmap[1].xg = bad })
    isUnknown(of(r, 1).xg, WHY.shotWithoutXg); is(of(r, 1).shot, 2); is(of(r, 4).xg, 0.345)
  }
  is(of(read(m => { m.stats.shotmap[2].xg = null }), 1).xg, 0.3)
})
t('S6', 'no shot list: unknown. A counted shot that names no player: unknown for that side', () => {
  for (const bad of [undefined, null, 'none']) {
    const p = of(read(m => { m.stats.shotmap = bad }), 1)
    isUnknown(p.shot, WHY.noShotList); isUnknown(p.onTarget, WHY.noShotList); isUnknown(p.xg, WHY.noShotList)
  }
  const blind = read(m => { m.stats.shotmap.push(shot(null, true)) })
  isUnknown(of(blind, 1).shot, WHY.blindShot); isUnknown(of(blind, 2).onTarget, WHY.blindShot); isUnknown(of(blind, 1).xg, WHY.blindShot); is(of(blind, 4).shot, 1)
  assert.equal(blind.notes.unclaimed.shots, 1)
  const noSide = read(m => { m.stats.shotmap.push({ player_id: null, counts: true, xg: 0.1 }) })
  isUnknown(of(noSide, 1).shot, WHY.blindShot); isUnknown(of(noSide, 4).shot, WHY.blindShot)
  const uncounted = read(m => { m.stats.shotmap.push(shot(null, true, { counts: false })) })
  is(of(uncounted, 1).shot, 2)
})

// ── position ──
t('P1', 'position is the position list\'s, by id, from either side\'s list', () => {
  const r = read()
  is(of(r, 1).position, 'F'); is(of(r, 2).position, 'M'); is(of(r, 4).position, 'G'); is(of(r, 5).position, 'D')
  assert.deepEqual([...POSITIONS], ['G', 'D', 'M', 'F'])
  is(of(read(m => { m.stats.average_positions = { away: [{ player_id: 1, pos: 'D' }] } }), 1).position, 'D')
})
t('P2', 'not on the list, an odd value, two values and no list are unknown', () => {
  isUnknown(of(read(), 3).position, WHY.notOnPositionList)
  isUnknown(of(read(m => { m.stats.average_positions.home[0].pos = 'W' }), 1).position, WHY.oddPosition)
  isUnknown(of(read(m => { m.stats.average_positions.home[0].pos = null }), 1).position, WHY.oddPosition)
  isUnknown(of(read(m => { m.stats.average_positions.away.push({ player_id: 1, pos: 'D' }) }), 1).position, WHY.twoPositions)
  is(of(read(m => { m.stats.average_positions.away.push({ player_id: 1, pos: 'f' }) }), 1).position, 'F')
  for (const bad of [undefined, null, {}, { home: 'x' }]) isUnknown(of(read(m => { m.stats.average_positions = bad }), 1).position, WHY.noPositionList)
  isUnknown(of(read(m => { m.stats.average_positions.home.push({ player_id: null, name: 'Made Up Three', pos: 'D' }) }), 3).position, WHY.notOnPositionList)
})

// ── start ──
t('T1', 'start is the team sheet\'s, by id: a starter is true, a substitute is false', () => {
  const r = read()
  is(of(r, 1).start, true); is(of(r, 2).start, false); is(of(r, 3).start, false); is(of(r, 4).start, true); is(of(r, 5).start, false)
  is(of(read(m => { m.lineups = m.lineups.lineups; m.lineups.lineup_status = 'confirmed' }), 1).start, true)
})
t('T2', 'a sheet that was not read or is not confirmed gives no start', () => {
  isUnknown(of(read(m => { m.lineups = null }), 1).start, WHY.noSheet)
  isUnknown(of(read(m => { delete m.lineups }), 1).start, WHY.noSheet)
  isUnknown(of(read(m => { m.lineups.lineup_status = 'predicted' }), 1).start, WHY.sheetNotConfirmed)
  isUnknown(of(read(m => { delete m.lineups.lineup_status }), 1).start, WHY.sheetNotConfirmed)
  is(of(read(m => { delete m.lineups.lineup_status; m.lineups.confirmed = true }), 1).start, true)
  is(of(read(m => { delete m.lineups.lineup_status; m.lineups.status = 'Confirmed' }), 1).start, true)
})
t('T3', 'a sheet that does not carry his id gives no start, whatever names it carries (rule 2)', () => {
  const noIds = read(m => { for (const k of ['home', 'away']) for (const p of [...m.lineups.lineups[k].players, ...m.lineups.lineups[k].substitutes]) p.id = null })
  for (const id of [1, 2, 3, 4, 5, 6]) isUnknown(of(noIds, id).start, WHY.notOnSheet)
  const gone = read(m => { m.lineups.lineups.home.players = [] })
  isUnknown(of(gone, 1).start, WHY.notOnSheet); is(of(gone, 2).start, false)
  isUnknown(of(read(m => { m.lineups.lineups.home.substitutes.push({ id: 1 }) }), 1).start, WHY.onSheetTwice)
})
t('T4', 'only his own side of the sheet counts', () => {
  const r = read(m => { m.lineups.lineups.home.players = []; m.lineups.lineups.away.players.push({ id: 1 }) })
  isUnknown(of(r, 1).start, WHY.notOnSheet)
  const third = read(m => { rowsOf(m).push(row(7, 30)); m.lineups.lineups.away.substitutes.push({ id: 7 }) })
  is(of(third, 7).start, false)
})
t('T5', 'owner, 2026-12-31: last season\'s start is unknown whatever the sheet carries, and nothing else changes', () => {
  const r = read(m => { m.startUnknownByRuling = true })
  for (const id of [1, 2, 3, 4, 5, 6]) isUnknown(of(r, id).start, WHY.startRuling)
  assert.match(WHY.startRuling, /owner, 2026-12-31/)
  const plain = read()
  for (const id of [1, 4]) for (const k of VALUE_NAMES.filter(k => k !== 'start')) assert.deepEqual(of(r, id)[k], of(plain, id)[k])
  is(of(read(m => { m.startUnknownByRuling = 'yes' }), 1).start, true)
  isUnknown(of(read(m => { m.startUnknownByRuling = true; m.lineups = null }), 1).start, WHY.startRuling)
})

// ── the safeguard (rule 5) ──
t('Z1', 'a measure that is 0 for every player is unknown for the match; goals and cards are not judged', () => {
  const r = read(m => { for (const x of rowsOf(m)) x.goal_assist = 0; m.incidents.incidents = [] })
  for (const id of [1, 2, 3, 4, 5, 6]) isUnknown(of(r, id).assist, WHY.allZero)
  for (const id of [1, 2, 3, 4, 5, 6]) { is(of(r, id).goal, 0); is(of(r, id).yellow, 0); is(of(r, id).red, 0) }
  assert.deepEqual(r.notes.safeguarded, ['assist'])
  assert.deepEqual(read().notes.safeguarded, [])
  assert.ok(!SAFEGUARDED.flat().includes('goal') && !SAFEGUARDED.flat().includes('yellow') && !SAFEGUARDED.flat().includes('red'))
})
t('Z2', 'the safeguard judges each measure on its own', () => {
  for (const [key, value] of [['minutes_played', 'minutes'], ['total_pass', 'pass'], ['total_tackle', 'tackle'], ['interception', 'interception']]) {
    const r = read(m => { for (const x of rowsOf(m)) x[key] = 0 })
    for (const id of [1, 4]) isUnknown(of(r, id)[value], WHY.allZero)
    assert.deepEqual(r.notes.safeguarded, [value])
    is(of(r, 1).assist, 1)
  }
  const empty = read(m => { m.stats.shotmap = [] })
  for (const k of ['shot', 'onTarget', 'xg']) isUnknown(of(empty, 1)[k], WHY.allZero)
  assert.deepEqual(empty.notes.safeguarded, ['shot', 'onTarget', 'xg'])
  const offTarget = read(m => { for (const s of m.stats.shotmap) s.on = false })
  isUnknown(of(offTarget, 1).onTarget, WHY.allZero); is(of(offTarget, 1).shot, 2); is(of(offTarget, 1).xg, 0.3)
  const zeroXg = read(m => { for (const s of m.stats.shotmap) s.xg = 0 })
  isUnknown(of(zeroXg, 1).xg, WHY.allZero); is(of(zeroXg, 1).shot, 2)
})
t('Z3', 'duels won and lost are judged together', () => {
  const lostOnly = read(m => { for (const x of rowsOf(m)) x.duel_won = 0 })
  is(of(lostOnly, 1).duelWon, 0); is(of(lostOnly, 1).duelLost, 3)
  const neither = read(m => { for (const x of rowsOf(m)) { x.duel_won = 0; x.duel_lost = 0 } })
  isUnknown(of(neither, 1).duelWon, WHY.allZero); isUnknown(of(neither, 1).duelLost, WHY.allZero)
  assert.deepEqual(neither.notes.safeguarded, ['duelWon+duelLost'])
})
t('Z4', 'the safeguard keeps a reason that was already there, and one player above 0 keeps every 0', () => {
  const r = read(m => { for (const x of rowsOf(m)) x.goal_assist = 0; delete rowsOf(m)[0].goal_assist })
  isUnknown(of(r, 1).assist, WHY.notRecorded); isUnknown(of(r, 2).assist, WHY.allZero)
  const one = read(m => { for (const x of rowsOf(m)) x.goal_assist = 0; rowsOf(m)[5].goal_assist = 1 })
  is(of(one, 1).assist, 0); is(of(one, 6).assist, 1)
  const allUnknown = read(m => { for (const x of rowsOf(m)) delete x.goal_assist })
  isUnknown(of(allUnknown, 1).assist, WHY.notRecorded)
  assert.deepEqual(allUnknown.notes.safeguarded, [])
})

// ── what the file must not hold ──
const code = readFileSync(new URL('./player-measures.mjs', import.meta.url), 'utf8').split('\n').filter(l => !l.trim().startsWith('//') && !l.trim().startsWith('/**')).join('\n')
t('N1', 'the definition reads no name (rule 2)', () => {
  assert.ok(code.length > 2000, 'the definition\'s code was read')
  assert.equal(/(\.|\[['"])\s*(short_)?name\b/i.test(code), false, 'a name is read somewhere')
  assert.equal(/(\.|\[['"])\s*(short_)?name\b/i.test('p?.name'), true, 'the reading of a name is what this row looks for')
})
t('N2', 'the definition holds no shot rule of its own and imports nothing (rule 3)', () => {
  for (const word of ['gtype', '.sit', 'shootout', "'save'", 'blocked-off-line']) assert.equal(code.includes(word), false, `the definition holds the shot module's word ${word}`)
  assert.equal(/^\s*import\s/m.test(code), false, 'the definition imports something')
  assert.equal(/\b(fetch|process|Date|require)\b/.test(code), false, 'the definition reaches outside itself')
})

for (const f of failures) console.error(f)
if (failures.length > 0) { console.error(`${failures.length} of ${passed + failures.length} checks FAILED`); process.exit(1) }
console.log(`${passed}/${passed} checks passed`)
