// player-measures.mjs: THE ONE DEFINITION OF EACH PLAYER MEASURE.
//
// Player plan step 2 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "One definition for each player measure, built in the laboratory, used by the
// relay." The laboratory owns this file (LAB-FIRST-A). field-relay-nba carries a byte-identical copy at the same path, with its test
// (scripts/check-player-measures.mjs); `sha256sum scripts/player-measures.mjs` is how a copy is shown to be the same file.
//
// PURE. No import, no network, no clock, no file. It is handed one finished match as the provider (BSD) sends it, and gives back one line for each
// player row that carries a player id.
//
// THE THIRTEEN MEASURES, EACH WITH ITS ONE SOURCE
//   minutes       the player's row (player-stats/): minutes_played
//   start         the team sheet (lineups/), by player id: on `players` is true, on `substitutes` is false
//   position      the match's position list (stats/ average_positions), by player id: G, D, M or F
//   shot          the match's shot list (stats/ shotmap), by player id, counted by the relay's shot module
//   on target     the same shots, judged by the relay's shot module
//   xG            the sum of `xg` over the same shots
//   goal          the match events (incidents/), by player id; an own goal is not counted for the player named on it
//   assist        the row: goal_assist
//   pass          the row: total_pass
//   tackle        the row: total_tackle
//   interception  the row: interception
//   duel          the row: duel_won and duel_lost
//   card          the match events, by player id: yellow cards, and red (a second yellow is a red); a card shown to a manager is nobody's
//
// THE RULES
//   1. Unrecorded is unknown, never 0. A value is a number the provider sent (a whole number for a count). A missing key, null, text or a negative is
//      unknown, with the reason beside it.
//   2. A player with no id is never matched by name. This file reads no name at all: a row with no id gets no line, and a sheet or position entry with
//      no id belongs to nobody.
//   3. Shot reading is not here. What counts as a shot and what is on target are the relay's src/shot-figures.js, handed in by the caller
//      (`countsAsShot`, `isOnTarget`); this file only finds a player's shots by his id and adds them up.
//   4. What cannot be known is not said. A goal, a card or a counted shot that does not say whose it is makes that measure unknown for every player of
//      the side it is on (both sides when it names no side). The team sheet counts only when it is confirmed, and only the player's own side of it.
//   5. The safeguard. A measure that is 0 for every player in one match is unknown for that match: the provider also sends 0 when it did not record a
//      thing (2026-12-31: offsides were 0 for every player in ten of eleven matches of last season while the team totals were not). Goals and cards
//      are excepted, because the match events are their source. Duels won and lost are judged together.
//   6. Owner, 2026-12-31: "store last season's start as unknown". The caller passes `startUnknownByRuling: true` for a match of last season, and start is
//      then unknown whatever the sheet carries.
//
// WHAT IT IS GIVEN: measuresOfMatch(match, shotRules)
//   match.final                 true when the caller has found the match finished (which statuses count is the caller's rule, not this file's)
//   match.homeTeamId, .awayTeamId, .hasXg     the event's home_team_id, away_team_id and has_xg
//   match.startUnknownByRuling  rule 6
//   match.playerStats           the body of /api/v2/events/<id>/player-stats/   { player_stats: [...] }
//   match.stats                 the body of /api/v2/events/<id>/stats/          { average_positions: { home, away }, shotmap: [...] }
//   match.lineups               the body of /api/v2/events/<id>/lineups/, or null when it was not read
//   match.incidents             the body of /api/v2/events/<id>/incidents/      { incidents: [...] }
//   shotRules                   { countsAsShot, isOnTarget } of the relay's src/shot-figures.js
//
// WHAT IT GIVES BACK: { ok: false, reason } for a match it will not read, or { ok: true, players, notes }. Each player is
// { playerId, teamId, side, <fifteen values> }, and each value is { value, unknown }: a value with `unknown: null`, or `value: null` with the reason.

export const MEASURES = Object.freeze([
  ['minutes', ['minutes']], ['start', ['start']], ['position', ['position']], ['shot', ['shot']], ['on target', ['onTarget']], ['xG', ['xg']],
  ['goal', ['goal']], ['assist', ['assist']], ['pass', ['pass']], ['tackle', ['tackle']], ['interception', ['interception']],
  ['duel', ['duelWon', 'duelLost']], ['card', ['yellow', 'red']],
])
export const VALUE_NAMES = Object.freeze(MEASURES.flatMap(m => m[1]))
export const POSITIONS = Object.freeze(['G', 'D', 'M', 'F'])
/** Rule 5: the groups judged for "0 for every player". Goals and cards are not among them. */
export const SAFEGUARDED = Object.freeze([['minutes'], ['shot'], ['onTarget'], ['xg'], ['assist'], ['pass'], ['tackle'], ['interception'], ['duelWon', 'duelLost']])

export const WHY = Object.freeze({
  notRecorded: 'their row does not record it',
  twoRows: 'two rows carry their id',
  allZero: 'it is 0 for every player in this match',
  noEvents: 'the match events did not decode',
  blindGoal: 'a goal on their side does not say who scored',
  blindCard: 'a card on their side does not say who was shown it',
  oddCard: 'a card of theirs is of a kind this file does not know',
  noShotList: 'the match has no shot list',
  blindShot: 'a shot on their side does not say who took it',
  noXg: 'the provider says the match has no expected goals',
  shotWithoutXg: 'a shot of theirs carries no expected-goals value',
  noPositionList: 'the match has no position list',
  notOnPositionList: 'the position list does not carry their id',
  twoPositions: 'the position list gives them two positions',
  oddPosition: 'their position is not one of G, D, M, F',
  startRuling: "last season's start is stored as unknown (owner, 2026-12-31)",
  noSheet: 'the team sheet was not read',
  sheetNotConfirmed: 'the team sheet is not confirmed',
  notOnSheet: 'the team sheet does not carry their id',
  onSheetTwice: 'the team sheet lists them as a starter and as a substitute',
})

const known = value => ({ value, unknown: null })
const unknown = why => ({ value: null, unknown: why })
const norm = s => String(s ?? '').trim().toLowerCase()
/** An id: a number, or the same number as text. Anything else is no id. */
const idOf = v => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null }
/** A count the provider sent: a whole number, 0 or more. */
const wholeNumber = v => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)
/** An amount the provider sent: any number, 0 or more. */
const amount = v => (typeof v === 'number' && Number.isFinite(v) && !(v < 0) ? v : null)
const sideOfFlag = flag => (flag === true ? 'home' : flag === false ? 'away' : null)
/** Rule 4: does a list of unclaimed things (each the side it is on, or null) reach a player of this side? */
const reaches = (unclaimed, side) => unclaimed.length > 0 && (side === null || unclaimed.includes(null) || unclaimed.includes(side))
const KNOWN_CARDS = ['yellow', 'red', 'yellowred']

export function measuresOfMatch(match, shotRules) {
  const { countsAsShot, isOnTarget } = shotRules ?? {}
  if (typeof countsAsShot !== 'function' || typeof isOnTarget !== 'function') {
    throw new TypeError("measuresOfMatch needs the relay's shot rules: { countsAsShot, isOnTarget } of src/shot-figures.js")
  }
  const m = match ?? {}
  if (m.final !== true) return { ok: false, reason: 'the match is not finished' }
  const home = idOf(m.homeTeamId)
  const away = idOf(m.awayTeamId)
  if (home === null || away === null || home === away) return { ok: false, reason: 'the event does not name two teams' }
  const rows = m.playerStats?.player_stats
  if (!Array.isArray(rows)) return { ok: false, reason: 'its player rows did not decode' }

  // The rows, by player id. A row with no id is counted and left out (rule 2).
  const byId = new Map()
  let rowsWithoutId = 0
  for (const row of rows) {
    const id = idOf(row?.player_id)
    if (id === null) { rowsWithoutId++; continue }
    byId.set(id, [...(byId.get(id) ?? []), row])
  }

  // The match events: goals that count for a player, and cards shown to players.
  const events = Array.isArray(m.incidents?.incidents) ? m.incidents.incidents : null
  const goals = (events ?? []).filter(e => norm(e?.type) === 'goal' && norm(e?.goal_type) !== 'owngoal')
  const cards = (events ?? []).filter(e => norm(e?.type) === 'card' && e?.is_manager !== true)
  const unclaimedGoals = goals.filter(e => idOf(e?.player_id) === null).map(e => sideOfFlag(e?.is_home))
  const unclaimedCards = cards.filter(e => idOf(e?.player_id) === null).map(e => sideOfFlag(e?.is_home))

  // The shot list, cut to the shots the relay's shot module counts (rule 3).
  const shots = Array.isArray(m.stats?.shotmap) ? m.stats.shotmap.filter(s => countsAsShot(s)) : null
  const unclaimedShots = (shots ?? []).filter(s => idOf(s?.player_id) === null).map(s => sideOfFlag(s?.home))

  // The position list, both sides together: an id is one player whichever side lists it.
  const listed = m.stats?.average_positions
  const positions = Array.isArray(listed?.home) || Array.isArray(listed?.away)
    ? [...(Array.isArray(listed.home) ? listed.home : []), ...(Array.isArray(listed.away) ? listed.away : [])]
    : null

  // The team sheet. The provider sends { lineup_status, lineups: { home, away } }; the relay's stored copy can be the inner object.
  const sheet = m.lineups && typeof m.lineups === 'object' ? m.lineups : null
  const sheetConfirmed = sheet !== null && (norm(sheet.lineup_status ?? sheet.status) === 'confirmed' || sheet.confirmed === true)
  const sheetSide = k => {
    const s = sheet?.lineups?.[k] ?? sheet?.[k]
    return { starters: Array.isArray(s?.players) ? s.players : [], substitutes: Array.isArray(s?.substitutes) ? s.substitutes : [] }
  }

  const players = []
  for (const [id, mine] of byId) {
    const row = mine.length === 1 ? mine[0] : null
    const teamId = idOf(mine[0]?.team_id)
    const oneTeam = mine.every(r => idOf(r?.team_id) === teamId)
    const side = !oneTeam ? null : teamId === home ? 'home' : teamId === away ? 'away' : null
    const fromRow = (key, read) => {
      if (row === null) return unknown(WHY.twoRows)
      const v = read(row[key])
      return v === null ? unknown(WHY.notRecorded) : known(v)
    }

    const start = (() => {
      if (m.startUnknownByRuling === true) return unknown(WHY.startRuling)
      if (sheet === null) return unknown(WHY.noSheet)
      if (!sheetConfirmed) return unknown(WHY.sheetNotConfirmed)
      const sides = side ? [side] : ['home', 'away']
      const isMine = p => idOf(p?.id) === id
      const started = sides.some(k => sheetSide(k).starters.some(isMine))
      const onBench = sides.some(k => sheetSide(k).substitutes.some(isMine))
      if (started && onBench) return unknown(WHY.onSheetTwice)
      return started ? known(true) : onBench ? known(false) : unknown(WHY.notOnSheet)
    })()

    const position = (() => {
      if (positions === null) return unknown(WHY.noPositionList)
      const said = positions.filter(p => idOf(p?.player_id) === id).map(p => String(p?.pos ?? '').trim().toUpperCase())
      if (said.length === 0) return unknown(WHY.notOnPositionList)
      if (new Set(said).size > 1) return unknown(WHY.twoPositions)
      return POSITIONS.includes(said[0]) ? known(said[0]) : unknown(WHY.oddPosition)
    })()

    const myShots = (shots ?? []).filter(s => idOf(s?.player_id) === id)
    const noShots = shots === null ? WHY.noShotList : reaches(unclaimedShots, side) ? WHY.blindShot : null
    const shot = noShots ? unknown(noShots) : known(myShots.length)
    const onTarget = noShots ? unknown(noShots) : known(myShots.filter(s => isOnTarget(s)).length)
    const xg = noShots ? unknown(noShots)
      : m.hasXg === false ? unknown(WHY.noXg)
      : myShots.some(s => amount(s?.xg) === null) ? unknown(WHY.shotWithoutXg)
      : known(Math.round(myShots.reduce((sum, s) => sum + s.xg, 0) * 1000) / 1000)

    const goal = events === null ? unknown(WHY.noEvents)
      : reaches(unclaimedGoals, side) ? unknown(WHY.blindGoal)
      : known(goals.filter(e => idOf(e?.player_id) === id).length)

    const myCards = cards.filter(e => idOf(e?.player_id) === id)
    const noCards = events === null ? WHY.noEvents
      : reaches(unclaimedCards, side) ? WHY.blindCard
      : myCards.some(e => !KNOWN_CARDS.includes(norm(e?.card_type))) ? WHY.oddCard
      : null
    const yellow = noCards ? unknown(noCards) : known(myCards.filter(e => norm(e?.card_type) === 'yellow').length)
    const red = noCards ? unknown(noCards) : known(myCards.some(e => ['red', 'yellowred'].includes(norm(e?.card_type))) ? 1 : 0)

    players.push({
      playerId: id, teamId, side,
      minutes: fromRow('minutes_played', wholeNumber), start, position, shot, onTarget, xg, goal,
      assist: fromRow('goal_assist', wholeNumber), pass: fromRow('total_pass', wholeNumber), tackle: fromRow('total_tackle', wholeNumber),
      interception: fromRow('interception', wholeNumber), duelWon: fromRow('duel_won', wholeNumber), duelLost: fromRow('duel_lost', wholeNumber),
      yellow, red,
    })
  }

  // Rule 5, over every player of the match at once.
  const safeguarded = []
  for (const group of SAFEGUARDED) {
    const told = players.flatMap(p => group.map(k => p[k])).filter(c => c.unknown === null)
    if (told.length === 0 || told.some(c => c.value !== 0)) continue
    for (const p of players) for (const k of group) if (p[k].unknown === null) p[k] = unknown(WHY.allZero)
    safeguarded.push(group.join('+'))
  }

  return {
    ok: true,
    players,
    notes: {
      rows: rows.length, rowsWithoutId, idsWithTwoRows: [...byId.values()].filter(v => v.length > 1).length, safeguarded,
      unclaimed: { goals: unclaimedGoals.length, cards: unclaimedCards.length, shots: unclaimedShots.length },
    },
  }
}
