// GENERATED, DO NOT EDIT. One player's record: the laboratory's analyses (field-laboratory src/PlayerIntel.fs, compiled) and its reading of the relay's
// player tables (field-laboratory scripts/player-intel-input.mjs), in one file. Built by field-laboratory scripts/player-intel-bundle.mjs.
// The same bytes are field-laboratory test/player-intel.bundle.mjs and field-relay-nba src/player-intel.bundle.js; a check in each repository fails
// when its copy is not the pinned one. To change anything here, change the laboratory's source and build again.

// scripts/player-intel-input.mjs
var READS = 1;
var LEAGUES = Object.freeze(["epl", "mls", "eflchamp", "laliga", "seriea", "bundesliga", "ligue1"]);
var CONTEXT = Object.freeze({
  provider: "field_archive",
  from: "D1 field-archive: opponents' points from regular_season_games scores joined to bsd_player_match_status by event id; sendings-off from bsd_player_match red cards by event",
  field: "home_score, away_score, red"
});
var VALUES = ["minutes", "start", "position", "shot", "on_target", "xg", "goal", "assist", "pass", "tackle", "interception", "duel_won", "duel_lost", "yellow", "red"];
var COLUMNS = ["event_id", "player_id", "competition", "season_id", "event_date", "team_id", "side", ...VALUES, "written_at"].join(", ");
var byDay = (a, b) => a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : a.event_id - b.event_id;
var whole = (value2) => Number.isInteger(value2);
var some = (count, one, many) => `${count} ${count === 1 ? one : many}`;
var tableRow = (r) => ({
  event_id: r.event_id,
  event_date: r.event_date,
  competition: r.competition,
  written_at: r.written_at,
  minutes: r.minutes,
  start: r.start,
  position: r.position,
  shot: r.shot,
  on_target: r.on_target,
  xg: r.xg,
  goal: r.goal,
  assist: r.assist,
  pass: r.pass,
  tackle: r.tackle,
  interception: r.interception,
  duel_won: r.duel_won,
  duel_lost: r.duel_lost,
  yellow: r.yellow,
  red: r.red
});
var firstReads = (playerId) => [
  {
    name: "seasons",
    sql: "SELECT competition, season_id, MAX(event_date) AS last_event_date FROM bsd_player_match_status WHERE season_id IS NOT NULL AND event_date IS NOT NULL GROUP BY competition, season_id",
    params: []
  },
  { name: "rows", sql: `SELECT ${COLUMNS} FROM bsd_player_match WHERE player_id = ?`, params: [playerId] },
  {
    name: "cards",
    sql: "SELECT event_id, MAX(red) AS most, SUM(CASE WHEN red IS NULL THEN 1 ELSE 0 END) AS unknown FROM bsd_player_match WHERE event_id IN (SELECT event_id FROM bsd_player_match WHERE player_id = ?) GROUP BY event_id",
    params: [playerId]
  }
];
function choose(first, asked = {}) {
  if (asked.league && !LEAGUES.includes(asked.league)) return { ok: false, why: `not a league: ${asked.league}` };
  const latest2 = /* @__PURE__ */ new Map();
  const tied = /* @__PURE__ */ new Set();
  for (const s of first.seasons) {
    const held = latest2.get(s.competition);
    if (!held || s.last_event_date > held.last_event_date) {
      latest2.set(s.competition, s);
      tied.delete(s.competition);
    } else if (s.last_event_date === held.last_event_date && s.season_id !== held.season_id) tied.add(s.competition);
  }
  const seasonOf = (competition) => tied.has(competition) || !latest2.has(competition) ? null : latest2.get(competition).season_id;
  const all = [...first.rows].sort(byDay);
  const rows = all.filter((r) => seasonOf(r.competition) !== null && r.season_id === seasonOf(r.competition));
  const unsettled = all.filter((r) => seasonOf(r.competition) === null).length;
  const recent = [...rows].reverse();
  const league = asked.league || recent.find((r) => LEAGUES.includes(r.competition))?.competition || "";
  const played = recent.find((r) => typeof r.minutes === "number" && r.minutes > 0);
  const mine = new Set(rows.map((r) => r.event_id));
  return {
    ok: true,
    seasons: Object.fromEntries([...new Set(rows.map((r) => r.competition))].sort().map((c) => [c, seasonOf(c)])),
    rows,
    leftOut: { earlier_seasons: all.length - rows.length - unsettled, season_not_settled: unsettled },
    league,
    leagueSeason: league ? seasonOf(league) : null,
    cards: first.cards.filter((c) => mine.has(c.event_id)),
    last: played ? { event_id: played.event_id, competition: played.competition } : null
  };
}
var secondReads = (choice) => {
  if (!choice.league || choice.leagueSeason === null) return [];
  const params = [choice.league, choice.leagueSeason];
  return [
    { name: "league", sql: `SELECT ${COLUMNS} FROM bsd_player_match WHERE competition = ? AND season_id = ?`, params },
    { name: "matches", sql: "SELECT event_id, home_team_id, away_team_id FROM bsd_player_match_status WHERE competition = ? AND season_id = ?", params },
    {
      name: "games",
      sql: "SELECT CAST(bsd_event_id AS INTEGER) AS event_id, home, away, home_score, away_score FROM regular_season_games WHERE bsd_event_id IS NOT NULL AND CAST(bsd_event_id AS INTEGER) IN (SELECT event_id FROM bsd_player_match_status WHERE competition = ? AND season_id = ?)",
      params
    }
  ];
};
function pointsTable(matches, games) {
  const gamesOf = /* @__PURE__ */ new Map();
  for (const g of games) gamesOf.set(g.event_id, [...gamesOf.get(g.event_id) ?? [], g]);
  const results = [];
  const lacking = [];
  const idsOf2 = /* @__PURE__ */ new Map();
  for (const m of matches) {
    const scored = (gamesOf.get(m.event_id) ?? []).filter((g) => whole(g.home_score) && whole(g.away_score));
    const named = scored.every((g) => typeof g.home === "string" && g.home !== "" && typeof g.away === "string" && g.away !== "");
    const one = scored.every((g) => g.home_score === scored[0].home_score && g.away_score === scored[0].away_score);
    if (!whole(m.home_team_id) || !whole(m.away_team_id) || scored.length === 0 || !named || !one) {
      lacking.push(m.event_id);
      continue;
    }
    results.push({ home: m.home_team_id, away: m.away_team_id, homeScore: scored[0].home_score, awayScore: scored[0].away_score });
    for (const g of scored) for (const [name, id] of [[g.home, m.home_team_id], [g.away, m.away_team_id]]) idsOf2.set(name, (idsOf2.get(name) ?? /* @__PURE__ */ new Set()).add(id));
  }
  if (lacking.length > 0) {
    return { ok: false, why: `${some(lacking.length, "league match", "league matches")} of ${matches.length} without one final score on file`, events: [...lacking].sort((a, b) => a - b).slice(0, 10) };
  }
  const crossed = [...idsOf2.values()].filter((ids) => ids.size > 1).length;
  if (crossed > 0) return { ok: false, why: `${some(crossed, "club name meets", "club names meet")} two provider team ids`, events: [] };
  const table = /* @__PURE__ */ new Map();
  const add = (id, points) => {
    const team = table.get(id) ?? { played: 0, points: 0 };
    team.played += 1;
    team.points += points;
    table.set(id, team);
  };
  for (const r of results) {
    add(r.home, r.homeScore > r.awayScore ? 3 : r.homeScore === r.awayScore ? 1 : 0);
    add(r.away, r.awayScore > r.homeScore ? 3 : r.homeScore === r.awayScore ? 1 : 0);
  }
  return { ok: true, table, matches: results.length };
}
function shotsOf(list3, playerId, eventId, rules) {
  const { countsAsShot, isOnTarget } = rules ?? {};
  if (typeof countsAsShot !== "function" || typeof isOnTarget !== "function") throw new Error("shotsOf needs the relay's shot rules (countsAsShot, isOnTarget)");
  if (!Array.isArray(list3)) return { shots: [], read: { event_id: eventId, listed: null, counted: null, his: null, why: "no full-time shot list on file for this match" } };
  const counted2 = list3.filter((s) => countsAsShot(s));
  const own = counted2.filter((s) => Number(s?.player_id) === playerId);
  const read2 = { event_id: eventId, listed: list3.length, counted: counted2.length, his: own.length, why: null };
  const unplaced = own.filter((s) => !whole(s?.min)).length;
  if (unplaced > 0) return { shots: [], read: { ...read2, why: `${some(unplaced, "shot of his has", "shots of his have")} no whole minute` } };
  const shots = own.map((s) => ({
    event_id: eventId,
    minute: s.min,
    ...whole(s.added) && s.added > 0 ? { added: s.added } : {},
    ...Number.isFinite(s.xg) ? { xg: s.xg } : {},
    on_target: isOnTarget(s),
    goal: String(s?.type ?? "").toLowerCase() === "goal"
  }));
  return { shots, read: read2 };
}
function assemble(choice, second2, given) {
  const { player, shots, fetchedAt } = given;
  const inLeague = choice.league !== "" && choice.leagueSeason !== null;
  const points = inLeague ? pointsTable(second2.matches ?? [], second2.games ?? []) : { ok: false, why: "no league season on file for this player", events: [] };
  const matchOf = new Map((second2.matches ?? []).map((m) => [m.event_id, m]));
  const cardsOf = new Map(choice.cards.map((c) => [c.event_id, c]));
  const rows = choice.rows.map((r) => {
    const out = tableRow(r);
    if (points.ok && r.competition === choice.league) {
      const m = matchOf.get(r.event_id);
      const opponent = !m ? null : r.side === "home" ? m.away_team_id : r.side === "away" ? m.home_team_id : null;
      const team = opponent === null ? void 0 : points.table.get(opponent);
      if (team) out.opponent_points = Math.round(team.points / team.played * 1e3) / 1e3;
    }
    const cards = cardsOf.get(r.event_id);
    if (cards && cards.most > 0) out.sending_off = true;
    else if (cards && cards.unknown === 0) out.sending_off = false;
    return out;
  });
  const theirs = /* @__PURE__ */ new Map();
  for (const r of second2.league ?? []) {
    if (r.player_id === player.id) continue;
    if (!theirs.has(r.player_id)) theirs.set(r.player_id, []);
    theirs.get(r.player_id).push(r);
  }
  const others = [...theirs].sort((a, b) => a[0] - b[0]).map(([player_id, list3]) => ({ player_id, rows: list3.sort(byDay).map(tableRow) }));
  const input = { player: { id: player.id, name: player.name }, league: choice.league, rows, others, shots: shots ? shots.shots : [], context: { ...CONTEXT, fetched_at: fetchedAt } };
  const written = [...choice.rows, ...second2.league ?? []].map((r) => r.written_at).sort();
  const reads = {
    version: READS,
    seasons: choice.seasons,
    league: choice.league || null,
    league_season: choice.leagueSeason,
    rows: rows.length,
    left_out: choice.leftOut,
    others: { players: others.length, rows: others.reduce((sum3, o) => sum3 + o.rows.length, 0) },
    points: points.ok ? { stated: true, matches: points.matches, rows: rows.filter((r) => "opponent_points" in r).length } : { stated: false, why: points.why, events: points.events },
    sendings_off: { known: rows.filter((r) => "sending_off" in r).length, not_known: rows.filter((r) => !("sending_off" in r)).length },
    shots: shots ? shots.read : { event_id: null, listed: null, counted: null, his: null, why: "no match the player came on in" },
    written_to: written.length > 0 ? written[written.length - 1] : null
  };
  return { input, reads };
}
async function answer(ask, bring, analyse) {
  const first = await bring.run(firstReads(ask.playerId));
  if (first.rows.length === 0) return { status: "no_rows" };
  const choice = choose(first, { league: ask.league });
  if (!choice.ok) return { status: "refused", why: choice.why };
  const statements = secondReads(choice);
  const second2 = statements.length > 0 ? await bring.run(statements) : {};
  const shots = choice.last ? shotsOf(await bring.shotList(choice.last.competition, choice.last.event_id), ask.playerId, choice.last.event_id, bring.rules) : null;
  const { input, reads } = assemble(choice, second2, { player: { id: ask.playerId, name: ask.name }, shots, fetchedAt: bring.now });
  const record2 = JSON.parse(analyse(JSON.stringify(input)));
  if (typeof record2?.error === "string") return { status: "refused", why: record2.error };
  return { status: "ok", reads, record: record2 };
}

// build/fable_modules/fable-library-js.5.13.0/Util.js
var DateTimeKind = {
  Unspecified: 0,
  Utc: 1,
  Local: 2
};
var Exception = class {
  constructor(msg, innerException) {
    this.message = msg ?? "";
    this.innerException = innerException;
  }
  toString() {
    return this.message;
  }
};
function isArrayLike(x) {
  return Array.isArray(x) || ArrayBuffer.isView(x);
}
function isEnumerable(x) {
  return x != null && typeof x.GetEnumerator === "function";
}
function isComparable(x) {
  return x != null && typeof x.CompareTo === "function";
}
function isEquatable(x) {
  return x != null && typeof x.Equals === "function";
}
function isHashable(x) {
  return x != null && typeof x.GetHashCode === "function";
}
function isDisposable(x) {
  return x != null && typeof x.Dispose === "function";
}
function disposeSafe(x) {
  if (isDisposable(x)) {
    x.Dispose();
  }
}
function defaultOf() {
  return null;
}
function sameConstructor(x, y) {
  return Object.getPrototypeOf(x)?.constructor === Object.getPrototypeOf(y)?.constructor;
}
var Enumerator = class {
  constructor(iter) {
    this.current = defaultOf();
    this.iter = iter;
  }
  ["System.Collections.Generic.IEnumerator`1.get_Current"]() {
    return this.current;
  }
  ["System.Collections.IEnumerator.get_Current"]() {
    return this.current;
  }
  ["System.Collections.IEnumerator.MoveNext"]() {
    const cur = this.iter.next();
    this.current = cur.value;
    return !cur.done;
  }
  ["System.Collections.IEnumerator.Reset"]() {
    throw new Exception("JS iterators cannot be reset");
  }
  Dispose() {
    return;
  }
};
function getEnumerator(e) {
  if (isEnumerable(e)) {
    return e.GetEnumerator();
  } else {
    return new Enumerator(e[Symbol.iterator]());
  }
}
function toIterator(en) {
  return {
    next() {
      const hasNext = en["System.Collections.IEnumerator.MoveNext"]();
      const current = hasNext ? en["System.Collections.Generic.IEnumerator`1.get_Current"]() : void 0;
      return { done: !hasNext, value: current };
    }
  };
}
function padWithZeros(i, length2) {
  return i.toString(10).padStart(length2, "0");
}
function dateOffset(date) {
  const date1 = date;
  return typeof date1.offset === "number" ? date1.offset : date.kind === DateTimeKind.Utc ? 0 : date.getTimezoneOffset() * -6e4;
}
function int32ToString(i, radix) {
  i = i < 0 && radix != null && radix !== 10 ? 4294967295 + i + 1 : i;
  return i.toString(radix);
}
var ObjectRef = class _ObjectRef {
  static id(o) {
    if (!_ObjectRef.idMap.has(o)) {
      _ObjectRef.idMap.set(o, ++_ObjectRef.count);
    }
    return _ObjectRef.idMap.get(o);
  }
};
ObjectRef.idMap = /* @__PURE__ */ new WeakMap();
ObjectRef.count = 0;
function stringHash(s) {
  let i = 0;
  let h = 5381;
  const len = s.length;
  while (i < len) {
    h = h * 33 ^ s.charCodeAt(i++);
  }
  return h;
}
function numberHash(x) {
  return x * 2654435761 | 0;
}
function bigintHash(x) {
  return stringHash(x.toString(32));
}
function combineHashCodes(hashes) {
  let h1 = 0;
  const len = hashes.length;
  for (let i = 0; i < len; i++) {
    const h2 = hashes[i];
    h1 = (h1 << 5) + h1 ^ h2;
  }
  return h1;
}
function physicalHash(x) {
  if (x == null) {
    return 0;
  }
  switch (typeof x) {
    case "boolean":
      return x ? 1 : 0;
    case "number":
      return numberHash(x);
    case "bigint":
      return bigintHash(x);
    case "string":
      return stringHash(x);
    default:
      return numberHash(ObjectRef.id(x));
  }
}
function identityHash(x) {
  if (isHashable(x)) {
    return x.GetHashCode();
  } else {
    return physicalHash(x);
  }
}
function dateHash(x) {
  return x.getTime();
}
function arrayHash(x) {
  const len = x.length;
  const hashes = new Array(len);
  for (let i = 0; i < len; i++) {
    hashes[i] = structuralHash(x[i]);
  }
  return combineHashCodes(hashes);
}
function structuralHash(x) {
  if (x == null) {
    return 0;
  }
  switch (typeof x) {
    case "boolean":
      return x ? 1 : 0;
    case "number":
      return numberHash(x);
    case "bigint":
      return bigintHash(x);
    case "string":
      return stringHash(x);
    default: {
      if (isHashable(x)) {
        return x.GetHashCode();
      } else if (isArrayLike(x)) {
        return arrayHash(x);
      } else if (x instanceof Date) {
        return dateHash(x);
      } else if (Object.getPrototypeOf(x)?.constructor === Object) {
        const hashes = Object.values(x).map((v) => structuralHash(v));
        return combineHashCodes(hashes);
      } else {
        return numberHash(ObjectRef.id(x));
      }
    }
  }
}
function safeHash(x) {
  return identityHash(x);
}
function equalArraysWith(x, y, eq) {
  if (x == null) {
    return y == null;
  }
  if (y == null) {
    return false;
  }
  if (x.length !== y.length) {
    return false;
  }
  for (let i = 0; i < x.length; i++) {
    if (!eq(x[i], y[i])) {
      return false;
    }
  }
  return true;
}
function equalArrays(x, y) {
  return equalArraysWith(x, y, equals);
}
function equalObjects(x, y) {
  const xKeys = Object.keys(x);
  const yKeys = Object.keys(y);
  if (xKeys.length !== yKeys.length) {
    return false;
  }
  xKeys.sort();
  yKeys.sort();
  for (let i = 0; i < xKeys.length; i++) {
    if (xKeys[i] !== yKeys[i] || !equals(x[xKeys[i]], y[yKeys[i]])) {
      return false;
    }
  }
  return true;
}
function equals(x, y) {
  if (x === y) {
    return true;
  } else if (x == null) {
    return y == null;
  } else if (y == null) {
    return false;
  } else if (isEquatable(x)) {
    return x.Equals(y);
  } else if (isArrayLike(x)) {
    return isArrayLike(y) && equalArrays(x, y);
  } else if (typeof x !== "object") {
    return false;
  } else if (x instanceof Date) {
    return y instanceof Date && compareDates(x, y) === 0;
  } else {
    return Object.getPrototypeOf(x)?.constructor === Object && equalObjects(x, y);
  }
}
function compareDates(x, y) {
  let xtime;
  let ytime;
  if ("offset" in x && "offset" in y) {
    xtime = x.getTime();
    ytime = y.getTime();
  } else {
    xtime = x.getTime() + dateOffset(x);
    ytime = y.getTime() + dateOffset(y);
  }
  return xtime === ytime ? 0 : xtime < ytime ? -1 : 1;
}
function comparePrimitives(x, y) {
  if (x === y) {
    return 0;
  }
  if (x < y) {
    return -1;
  }
  if (x > y) {
    return 1;
  }
  return Number.isNaN(x) ? Number.isNaN(y) ? 0 : -1 : 1;
}
function compareArraysWith(x, y, comp) {
  if (x == null) {
    return y == null ? 0 : 1;
  }
  if (y == null) {
    return -1;
  }
  if (x.length !== y.length) {
    return x.length < y.length ? -1 : 1;
  }
  for (let i = 0, j = 0; i < x.length; i++) {
    j = comp(x[i], y[i]);
    if (j !== 0) {
      return j;
    }
  }
  return 0;
}
function compareArrays(x, y) {
  return compareArraysWith(x, y, compare);
}
function compareObjects(x, y) {
  const xKeys = Object.keys(x);
  const yKeys = Object.keys(y);
  if (xKeys.length !== yKeys.length) {
    return xKeys.length < yKeys.length ? -1 : 1;
  }
  xKeys.sort();
  yKeys.sort();
  for (let i = 0, j = 0; i < xKeys.length; i++) {
    const key = xKeys[i];
    if (key !== yKeys[i]) {
      return key < yKeys[i] ? -1 : 1;
    } else {
      j = compare(x[key], y[key]);
      if (j !== 0) {
        return j;
      }
    }
  }
  return 0;
}
function compare(x, y) {
  if (x === y) {
    return 0;
  } else if (x == null) {
    return y == null ? 0 : -1;
  } else if (y == null) {
    return 1;
  } else if (isComparable(x)) {
    return x.CompareTo(y);
  } else if (isArrayLike(x)) {
    return isArrayLike(y) ? compareArrays(x, y) : -1;
  } else if (typeof x !== "object") {
    return comparePrimitives(x, y);
  } else if (x instanceof Date) {
    return y instanceof Date ? compareDates(x, y) : -1;
  } else {
    return Object.getPrototypeOf(x)?.constructor === Object ? compareObjects(x, y) : -1;
  }
}
function round(value2, digits = 0) {
  const m = Math.pow(10, digits);
  const n = +(digits ? value2 * m : value2).toFixed(8);
  const i = Math.floor(n);
  const f = n - i;
  const e = 1e-8;
  const r = f > 0.5 - e && f < 0.5 + e ? i % 2 === 0 ? i : i + 1 : Math.round(n);
  return digits ? r / m : r;
}
var curried = /* @__PURE__ */ new WeakMap();
function uncurry2(f) {
  if (f == null) {
    return null;
  }
  const f2 = (a1, a2) => f(a1)(a2);
  curried.set(f2, f);
  return f2;
}
function uncurry3(f) {
  if (f == null) {
    return null;
  }
  const f2 = (a1, a2, a3) => f(a1)(a2)(a3);
  curried.set(f2, f);
  return f2;
}

// build/fable_modules/fable-library-js.5.13.0/Types.js
function seqToString(self) {
  let count = 0;
  let str = "[";
  for (const x of self) {
    if (count === 0) {
      str += toStringQuoted(x);
    } else if (count === 100) {
      str += "; ...";
      break;
    } else {
      str += "; " + toStringQuoted(x);
    }
    count++;
  }
  return str + "]";
}
function toStringQuoted(x, callStack = 0) {
  return typeof x === "string" ? '"' + x + '"' : toString(x, callStack);
}
function toString(x, callStack = 0) {
  if (x != null && typeof x === "object") {
    if (typeof x.toString === "function" && x.toString !== Object.prototype.toString) {
      return x.toString();
    } else if (Symbol.iterator in x) {
      return seqToString(x);
    } else {
      const cons2 = Object.getPrototypeOf(x)?.constructor;
      return cons2 === Object && callStack < 10 ? "{ " + Object.entries(x).map(([k, v]) => k + " = " + toStringQuoted(v, callStack + 1)).join("\n  ") + " }" : cons2?.name ?? "";
    }
  }
  return String(x);
}
function unionToString(name, fields) {
  if (fields.length === 0) {
    return name;
  } else {
    let fieldStr;
    let withParens = true;
    if (fields.length === 1) {
      fieldStr = toStringQuoted(fields[0]);
      withParens = fieldStr.indexOf(" ") >= 0;
    } else {
      fieldStr = fields.map((x) => toStringQuoted(x)).join(", ");
    }
    return name + (withParens ? " (" : " ") + fieldStr + (withParens ? ")" : "");
  }
}
var Union = class {
  get name() {
    return this.cases()[this.tag];
  }
  toJSON() {
    return this.fields.length === 0 ? this.name : [this.name].concat(this.fields);
  }
  toString() {
    return unionToString(this.name, this.fields);
  }
  GetHashCode() {
    const hashes = this.fields.map((x) => structuralHash(x));
    hashes.splice(0, 0, numberHash(this.tag));
    return combineHashCodes(hashes);
  }
  Equals(other) {
    if (this === other) {
      return true;
    } else if (!sameConstructor(this, other)) {
      return false;
    } else if (this.tag === other.tag) {
      return equalArrays(this.fields, other.fields);
    } else {
      return false;
    }
  }
  CompareTo(other) {
    if (this === other) {
      return 0;
    } else if (!sameConstructor(this, other)) {
      return -1;
    } else if (this.tag === other.tag) {
      return compareArrays(this.fields, other.fields);
    } else {
      return this.tag < other.tag ? -1 : 1;
    }
  }
};
function recordToJSON(self) {
  const o = {};
  const keys = Object.keys(self);
  for (let i = 0; i < keys.length; i++) {
    o[keys[i]] = self[keys[i]];
  }
  return o;
}
function recordToString(self) {
  return "{ " + Object.entries(self).map(([k, v]) => k + " = " + toStringQuoted(v)).join("\n  ") + " }";
}
function recordGetHashCode(self) {
  const hashes = Object.values(self).map((v) => structuralHash(v));
  return combineHashCodes(hashes);
}
function recordEquals(self, other) {
  if (self === other) {
    return true;
  } else if (!sameConstructor(self, other)) {
    return false;
  } else {
    const thisNames = Object.keys(self);
    for (let i = 0; i < thisNames.length; i++) {
      if (!equals(self[thisNames[i]], other[thisNames[i]])) {
        return false;
      }
    }
    return true;
  }
}
function recordCompareTo(self, other) {
  if (self === other) {
    return 0;
  } else if (!sameConstructor(self, other)) {
    return -1;
  } else {
    const thisNames = Object.keys(self);
    for (let i = 0; i < thisNames.length; i++) {
      const result = compare(self[thisNames[i]], other[thisNames[i]]);
      if (result !== 0) {
        return result;
      }
    }
    return 0;
  }
}
var Record = class {
  toJSON() {
    return recordToJSON(this);
  }
  toString() {
    return recordToString(this);
  }
  GetHashCode() {
    return recordGetHashCode(this);
  }
  Equals(other) {
    return recordEquals(this, other);
  }
  CompareTo(other) {
    return recordCompareTo(this, other);
  }
};
var FSharpRef = class {
  get contents() {
    return this.getter();
  }
  set contents(v) {
    this.setter(v);
  }
  constructor(contentsOrGetter, setter) {
    if (typeof setter === "function") {
      this.getter = contentsOrGetter;
      this.setter = setter;
    } else {
      this.getter = () => contentsOrGetter;
      this.setter = (v) => {
        contentsOrGetter = v;
      };
    }
  }
};

// build/fable_modules/fable-library-js.5.13.0/Numeric.js
var symbol = /* @__PURE__ */ Symbol("numeric");
function isNumeric(x) {
  return typeof x === "number" || typeof x === "bigint" || x?.[symbol];
}
function isIntegral(x) {
  return typeof x === "number" && Number.isInteger(x) || typeof x === "bigint";
}
function compare2(x, y) {
  if (typeof x === "number") {
    return x < y ? -1 : x > y ? 1 : 0;
  } else if (typeof x === "bigint") {
    return x < y ? -1 : x > y ? 1 : 0;
  } else {
    return x.CompareTo(y);
  }
}
function multiply(x, y) {
  if (typeof x === "number") {
    return x * y;
  } else if (typeof x === "bigint") {
    return x * BigInt(y);
  } else {
    return x[symbol]().multiply(y);
  }
}
function toFixed(x, dp) {
  if (typeof x === "number") {
    return x.toFixed(dp);
  } else if (typeof x === "bigint") {
    return x.toString();
  } else {
    return x[symbol]().toFixed(dp);
  }
}
function toPrecision(x, sd) {
  if (typeof x === "number") {
    return x.toPrecision(sd);
  } else if (typeof x === "bigint") {
    return x.toString();
  } else {
    return x[symbol]().toPrecision(sd);
  }
}
function toExponential(x, dp) {
  if (typeof x === "number") {
    return x.toExponential(dp);
  } else if (typeof x === "bigint") {
    return x;
  } else {
    return x[symbol]().toExponential(dp);
  }
}
function toHex(x) {
  if (typeof x === "number") {
    return (Number(x) >>> 0).toString(16);
  } else if (typeof x === "bigint") {
    return BigInt.asUintN(64, x).toString(16);
  } else {
    return x[symbol]().toHex();
  }
}

// build/fable_modules/fable-library-js.5.13.0/Option.js
var Some = class _Some {
  constructor(value2) {
    this.value = value2;
  }
  toJSON() {
    return this.value;
  }
  // Don't add "Some" for consistency with erased options
  toString() {
    return String(this.value);
  }
  GetHashCode() {
    return structuralHash(this.value);
  }
  Equals(other) {
    if (other == null) {
      return false;
    } else {
      return equals(this.value, other instanceof _Some ? other.value : other);
    }
  }
  CompareTo(other) {
    if (other == null) {
      return 1;
    } else {
      return compare(this.value, other instanceof _Some ? other.value : other);
    }
  }
};
function value(x) {
  if (x == null) {
    throw new Exception("Option has no value");
  } else {
    return x instanceof Some ? x.value : x;
  }
}
function some2(x) {
  return x == null || x instanceof Some ? new Some(x) : x;
}
function defaultArg(opt, defaultValue) {
  return opt != null ? value(opt) : defaultValue;
}

// build/fable_modules/fable-library-js.5.13.0/Date.js
var shortDays = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat"
];
var longDays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
var shortMonths = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var longMonths = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
function parseRepeatToken(format2, pos, patternChar) {
  let tokenLength = 0;
  let internalPos = pos;
  while (internalPos < format2.length && format2[internalPos] === patternChar) {
    internalPos++;
    tokenLength++;
  }
  return tokenLength;
}
function parseNextChar(format2, pos) {
  if (pos >= format2.length - 1) {
    return -1;
  }
  return format2.charCodeAt(pos + 1);
}
function parseQuotedString(format2, pos) {
  let beginPos = pos;
  const quoteChar = format2[pos];
  let result = "";
  let foundQuote = false;
  while (pos < format2.length) {
    pos++;
    const currentChar = format2[pos];
    if (currentChar === quoteChar) {
      foundQuote = true;
      break;
    } else if (currentChar === "\\") {
      if (pos < format2.length) {
        pos++;
        result += format2[pos];
      } else {
        throw new Exception("Invalid string format");
      }
    } else {
      result += currentChar;
    }
  }
  if (!foundQuote) {
    throw new Exception(`Invalid string format could not find matching quote for ${quoteChar}`);
  }
  return [result, pos - beginPos + 1];
}
function dateToStringWithCustomFormat(date, format2, utc) {
  let cursorPos = 0;
  let tokenLength = 0;
  let result = "";
  const localizedDate = utc ? DateTime(date.getTime(), DateTimeKind.Utc) : date;
  while (cursorPos < format2.length) {
    const token = format2[cursorPos];
    switch (token) {
      case "d":
        tokenLength = parseRepeatToken(format2, cursorPos, "d");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += day(localizedDate);
            break;
          case 2:
            result += padWithZeros(day(localizedDate), 2);
            break;
          case 3:
            result += shortDays[dayOfWeek(localizedDate)];
            break;
          case 4:
          default:
            result += longDays[dayOfWeek(localizedDate)];
            break;
        }
        break;
      case "f":
        tokenLength = parseRepeatToken(format2, cursorPos, "f");
        cursorPos += tokenLength;
        if (tokenLength <= 3) {
          const precision = 10 ** (3 - tokenLength);
          result += padWithZeros(Math.floor(millisecond(localizedDate) / precision), tokenLength);
        } else if (tokenLength <= 7) {
          result += ("" + millisecond(localizedDate)).padEnd(tokenLength, "0");
        } else {
          throw "Input string was not in a correct format.";
        }
        break;
      case "F":
        tokenLength = parseRepeatToken(format2, cursorPos, "F");
        cursorPos += tokenLength;
        if (tokenLength <= 3) {
          const precision = 10 ** (3 - tokenLength);
          const value2 = Math.floor(millisecond(localizedDate) / precision);
          if (value2 != 0) {
            result += padWithZeros(value2, tokenLength);
          }
        } else if (tokenLength <= 7) {
          const value2 = millisecond(localizedDate);
          if (value2 != 0) {
            result += padWithZeros(value2, 3);
          }
        } else {
          throw "Input string was not in a correct format.";
        }
        break;
      case "g":
        tokenLength = parseRepeatToken(format2, cursorPos, "g");
        cursorPos += tokenLength;
        result += "A.D.";
        break;
      case "h":
        tokenLength = parseRepeatToken(format2, cursorPos, "h");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            const h1Value = hour(localizedDate) % 12;
            result += h1Value ? h1Value : 12;
            break;
          case 2:
          default:
            const h2Value = hour(localizedDate) % 12;
            result += padWithZeros(h2Value ? h2Value : 12, 2);
            break;
        }
        break;
      case "H":
        tokenLength = parseRepeatToken(format2, cursorPos, "H");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += hour(localizedDate);
            break;
          case 2:
          default:
            result += padWithZeros(hour(localizedDate), 2);
            break;
        }
        break;
      case "K":
        tokenLength = parseRepeatToken(format2, cursorPos, "K");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            switch (getKind(localizedDate)) {
              case DateTimeKind.Utc:
                result += "Z";
                break;
              case DateTimeKind.Local:
                result += dateOffsetToString(localizedDate.getTimezoneOffset() * -6e4);
                break;
              case DateTimeKind.Unspecified:
                break;
            }
            break;
          default:
            break;
        }
        break;
      case "m":
        tokenLength = parseRepeatToken(format2, cursorPos, "m");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += minute(localizedDate);
            break;
          case 2:
          default:
            result += padWithZeros(minute(localizedDate), 2);
            break;
        }
        break;
      case "M":
        tokenLength = parseRepeatToken(format2, cursorPos, "M");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += month(localizedDate);
            break;
          case 2:
            result += padWithZeros(month(localizedDate), 2);
            break;
          case 3:
            result += shortMonths[month(localizedDate) - 1];
            break;
          case 4:
          default:
            result += longMonths[month(localizedDate) - 1];
            break;
        }
        break;
      case "s":
        tokenLength = parseRepeatToken(format2, cursorPos, "s");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += second(localizedDate);
            break;
          case 2:
          default:
            result += padWithZeros(second(localizedDate), 2);
            break;
        }
        break;
      case "t":
        tokenLength = parseRepeatToken(format2, cursorPos, "t");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += localizedDate.getHours() < 12 ? "A" : "P";
            break;
          case 2:
          default:
            result += localizedDate.getHours() < 12 ? "AM" : "PM";
            break;
        }
        break;
      case "y":
        tokenLength = parseRepeatToken(format2, cursorPos, "y");
        cursorPos += tokenLength;
        switch (tokenLength) {
          case 1:
            result += year(localizedDate) % 100;
            break;
          case 2:
            result += padWithZeros(year(localizedDate) % 100, 2);
            break;
          default:
            result += padWithZeros(year(localizedDate), tokenLength);
            break;
        }
        break;
      case "z":
        tokenLength = parseRepeatToken(format2, cursorPos, "z");
        cursorPos += tokenLength;
        let utcOffsetText = "";
        switch (getKind(localizedDate)) {
          case DateTimeKind.Utc:
            utcOffsetText = "+00:00";
            break;
          case DateTimeKind.Local:
            utcOffsetText = dateOffsetToString(localizedDate.getTimezoneOffset() * -6e4);
            break;
          case DateTimeKind.Unspecified:
            utcOffsetText = dateOffsetToString(toLocalTime(localizedDate).getTimezoneOffset() * -6e4);
            break;
        }
        const sign = utcOffsetText[0] === "-" ? "-" : "+";
        const hours = parseInt(utcOffsetText.substring(1, 3), 10);
        const minutes = parseInt(utcOffsetText.substring(4, 6), 10);
        switch (tokenLength) {
          case 1:
            result += `${sign}${hours}`;
            break;
          case 2:
            result += `${sign}${padWithZeros(hours, 2)}`;
            break;
          default:
            result += `${sign}${padWithZeros(hours, 2)}:${padWithZeros(minutes, 2)}`;
            break;
        }
        break;
      case ":":
        result += ":";
        cursorPos++;
        break;
      case "/":
        result += "/";
        cursorPos++;
        break;
      case "'":
      case '"':
        const [quotedString, quotedStringLenght] = parseQuotedString(format2, cursorPos);
        result += quotedString;
        cursorPos += quotedStringLenght;
        break;
      case "%":
        const nextChar = parseNextChar(format2, cursorPos);
        if (nextChar >= 0 && nextChar !== "%".charCodeAt(0)) {
          cursorPos += 2;
          result += dateToStringWithCustomFormat(localizedDate, String.fromCharCode(nextChar), utc);
        } else {
          throw new Exception("Invalid format string");
        }
        break;
      case "\\":
        const nextChar2 = parseNextChar(format2, cursorPos);
        if (nextChar2 >= 0) {
          cursorPos += 2;
          result += String.fromCharCode(nextChar2);
        } else {
          throw new Exception("Invalid format string");
        }
        break;
      default:
        cursorPos++;
        result += token;
        break;
    }
  }
  return result;
}
function getKind(value2) {
  return value2.kind ?? DateTimeKind.Unspecified;
}
function dateOffsetToString(offset) {
  const isMinus = offset < 0;
  offset = Math.abs(offset);
  const hours = ~~(offset / 36e5);
  const minutes = offset % 36e5 / 6e4;
  return (isMinus ? "-" : "+") + padWithZeros(hours, 2) + ":" + padWithZeros(minutes, 2);
}
function dateToISOString(d, utc) {
  if (utc) {
    return d.toISOString();
  } else {
    const printOffset = d.kind == null ? true : d.kind === DateTimeKind.Local;
    return padWithZeros(d.getFullYear(), 4) + "-" + padWithZeros(d.getMonth() + 1, 2) + "-" + padWithZeros(d.getDate(), 2) + "T" + padWithZeros(d.getHours(), 2) + ":" + padWithZeros(d.getMinutes(), 2) + ":" + padWithZeros(d.getSeconds(), 2) + "." + padWithZeros(d.getMilliseconds(), 3) + (printOffset ? dateOffsetToString(d.getTimezoneOffset() * -6e4) : "");
  }
}
function dateToISOStringWithOffset(dateWithOffset, offset) {
  const str = dateWithOffset.toISOString();
  return str.substring(0, str.length - 1) + dateOffsetToString(offset);
}
function dateToStringWithOffset(date, format2) {
  const d = new Date(date.getTime() + (date.offset ?? 0));
  if (typeof format2 !== "string") {
    return d.toISOString().replace(/\.\d+/, "").replace(/[A-Z]|\.\d+/g, " ") + dateOffsetToString(date.offset ?? 0);
  } else if (format2.length === 1) {
    switch (format2) {
      case "D":
        return dateToString_D(d);
      case "d":
        return dateToString_d(d);
      case "F":
        return dateToString_D(d) + " " + dateToString_T(d);
      case "f":
        return dateToString_D(d) + " " + dateToString_t(d);
      case "G":
        return dateToString_d(d) + " " + dateToString_T(d);
      case "g":
        return dateToString_d(d) + " " + dateToString_t(d);
      case "M":
      case "m":
        return dateToString_M(d);
      case "O":
      case "o":
        return dateToISOStringWithOffset(d, date.offset ?? 0);
      case "R":
      case "r": {
        const utcDate = DateTime(date.getTime(), DateTimeKind.Utc);
        return dateToString_R(utcDate);
      }
      case "s":
        return dateToString_s(toUniversalTime(d));
      case "T":
        return dateToString_T(toUniversalTime(d));
      case "t":
        return dateToString_t(toUniversalTime(d));
      case "u": {
        const utcDate = DateTime(date.getTime(), DateTimeKind.Utc);
        return dateToString_u(utcDate);
      }
      case "U": {
        const utcDate = DateTime(date.getTime(), DateTimeKind.Utc);
        return dateToString_D(utcDate) + " " + dateToString_T(utcDate);
      }
      case "Y":
      case "y":
        return dateToString_Y(d);
      default:
        throw new Exception("Unrecognized Date print format");
    }
  } else {
    return dateToStringWithCustomFormat(d, format2, true);
  }
}
function dateToString_D(date) {
  return longDays[dayOfWeek(date)] + ", " + padWithZeros(day(date), 2) + " " + longMonths[month(date) - 1] + " " + year(date);
}
function dateToString_d(date) {
  return padWithZeros(month(date), 2) + "/" + padWithZeros(day(date), 2) + "/" + year(date);
}
function dateToString_T(date) {
  return padWithZeros(hour(date), 2) + ":" + padWithZeros(minute(date), 2) + ":" + padWithZeros(second(date), 2);
}
function dateToString_t(date) {
  return padWithZeros(hour(date), 2) + ":" + padWithZeros(minute(date), 2);
}
function dateToString_R(date) {
  const utcDate = toUniversalTime(date);
  return shortDays[dayOfWeek(utcDate)] + ", " + padWithZeros(day(utcDate), 2) + " " + shortMonths[month(utcDate) - 1] + " " + year(utcDate) + " " + padWithZeros(hour(utcDate), 2) + ":" + padWithZeros(minute(utcDate), 2) + ":" + padWithZeros(second(utcDate), 2) + " GMT";
}
function dateToString_s(date) {
  return padWithZeros(year(date), 4) + "-" + padWithZeros(month(date), 2) + "-" + padWithZeros(day(date), 2) + "T" + padWithZeros(hour(date), 2) + ":" + padWithZeros(minute(date), 2) + ":" + padWithZeros(second(date), 2);
}
function dateToString_u(date) {
  const utcDate = toUniversalTime(date);
  return padWithZeros(year(utcDate), 4) + "-" + padWithZeros(month(utcDate), 2) + "-" + padWithZeros(day(utcDate), 2) + " " + padWithZeros(hour(utcDate), 2) + ":" + padWithZeros(minute(utcDate), 2) + ":" + padWithZeros(second(utcDate), 2) + "Z";
}
function dateToString_M(date) {
  return longMonths[month(date) - 1] + " " + padWithZeros(day(date), 2);
}
function dateToString_Y(date) {
  return year(date) + " " + longMonths[month(date) - 1];
}
function dateToStringWithKind(date, format2) {
  const utc = date.kind === DateTimeKind.Utc;
  if (typeof format2 !== "string") {
    return dateToString_d(date) + " " + dateToString_T(date);
  } else if (format2.length === 1) {
    switch (format2) {
      case "D":
        return dateToString_D(date);
      case "d":
        return dateToString_d(date);
      case "F":
        return dateToString_D(date) + " " + dateToString_T(date);
      case "f":
        return dateToString_D(date) + " " + dateToString_t(date);
      case "G":
        return dateToString_d(date) + " " + dateToString_T(date);
      case "g":
        return dateToString_d(date) + " " + dateToString_t(date);
      case "M":
      case "m":
        return dateToString_M(date);
      case "O":
      case "o":
        return dateToISOString(date, utc);
      case "R":
      case "r":
        return dateToString_R(date);
      case "s":
        return dateToString_s(date);
      case "T":
        return dateToString_T(date);
      case "t":
        return dateToString_t(date);
      case "u":
        return dateToString_u(date);
      case "U":
        return dateToString_D(toUniversalTime(date)) + " " + dateToString_T(toUniversalTime(date));
      case "Y":
      case "y":
        return dateToString_Y(date);
      default:
        throw new Exception("Unrecognized Date print format");
    }
  } else {
    return dateToStringWithCustomFormat(date, format2, utc);
  }
}
function toString2(date, format2, _provider) {
  return date.offset != null ? dateToStringWithOffset(date, format2) : dateToStringWithKind(date, format2);
}
function DateTime(value2, kind) {
  const d = new Date(value2);
  d.kind = kind == null ? DateTimeKind.Unspecified : kind;
  return d;
}
function toUniversalTime(date) {
  return date.kind === DateTimeKind.Utc ? date : DateTime(date.getTime(), DateTimeKind.Utc);
}
function toLocalTime(date) {
  return date.kind === DateTimeKind.Local ? date : DateTime(date.getTime(), DateTimeKind.Local);
}
function day(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCDate() : d.getDate();
}
function hour(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCHours() : d.getHours();
}
function millisecond(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCMilliseconds() : d.getMilliseconds();
}
function minute(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCMinutes() : d.getMinutes();
}
function month(d) {
  return (d.kind === DateTimeKind.Utc ? d.getUTCMonth() : d.getMonth()) + 1;
}
function second(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCSeconds() : d.getSeconds();
}
function year(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCFullYear() : d.getFullYear();
}
function dayOfWeek(d) {
  return d.kind === DateTimeKind.Utc ? d.getUTCDay() : d.getDay();
}

// build/fable_modules/fable-library-js.5.13.0/RegExp.js
function escape(str) {
  return str.replace(/[$()*+.?[\\\^{|}\]]/g, "\\$&");
}

// build/fable_modules/fable-library-js.5.13.0/String.js
var fsFormatRegExp = /(^|[^%])%([0+\- ]*)(\*|\d+)?(?:\.(\d+))?(\w)/g;
var formatRegExp = /\{(\d+)(,-?\d+)?(?:\:([a-zA-Z])(\d{0,2})|\:(.+?))?\}/g;
function isLessThan(x, y) {
  return compare2(x, y) < 0;
}
function printf(input) {
  return {
    input,
    cont: fsFormat(input)
  };
}
function continuePrint(cont, arg) {
  return typeof arg === "string" ? cont(arg) : arg.cont(cont);
}
function toText(arg) {
  return continuePrint((x) => x, arg);
}
function formatReplacement(rep, flags, padLength, precision, format2) {
  let sign = "";
  flags = flags || "";
  format2 = format2 || "";
  if (isNumeric(rep)) {
    if (format2.toLowerCase() !== "x") {
      if (isLessThan(rep, 0)) {
        rep = multiply(rep, -1);
        sign = "-";
      } else {
        if (flags.indexOf(" ") >= 0) {
          sign = " ";
        } else if (flags.indexOf("+") >= 0) {
          sign = "+";
        }
      }
    }
    precision = precision == null ? null : parseInt(precision, 10);
    switch (format2) {
      case "f":
      case "F":
        precision = precision != null ? precision : 6;
        rep = toFixed(rep, precision);
        break;
      case "g":
      case "G":
        rep = precision != null ? toPrecision(rep, precision) : toPrecision(rep);
        break;
      case "e":
      case "E":
        rep = precision != null ? toExponential(rep, precision) : toExponential(rep);
        break;
      case "x":
        rep = toHex(rep);
        break;
      case "X":
        rep = toHex(rep).toUpperCase();
        break;
      default:
        rep = String(rep);
        break;
    }
  } else if (rep instanceof Date) {
    rep = toString2(rep);
  } else if (format2 === "A" && typeof rep === "string") {
    rep = '"' + rep + '"';
  } else {
    rep = toString(rep);
  }
  padLength = typeof padLength === "number" ? padLength : parseInt(padLength, 10);
  if (!isNaN(padLength)) {
    const zeroFlag = flags.indexOf("0") >= 0;
    const minusFlag = flags.indexOf("-") >= 0;
    const ch = minusFlag || !zeroFlag ? " " : "0";
    if (ch === "0") {
      rep = pad(rep, padLength - sign.length, ch, minusFlag);
      rep = sign + rep;
    } else {
      rep = pad(sign + rep, padLength, ch, minusFlag);
    }
  } else {
    rep = sign + rep;
  }
  return rep;
}
function createPrinter(cont, _strParts, _matches, _result = "", padArg = -1) {
  return (...args) => {
    let result = _result;
    const strParts = _strParts.slice();
    const matches = _matches.slice();
    for (const arg of args) {
      const [, , flags, _padLength, precision, format2] = matches[0];
      let padLength = _padLength;
      if (padArg >= 0) {
        padLength = padArg;
        padArg = -1;
      } else if (padLength === "*") {
        if (arg < 0) {
          throw new Exception("Non-negative number required");
        }
        padArg = arg;
        continue;
      }
      result += strParts[0];
      result += formatReplacement(arg, flags, padLength, precision, format2);
      strParts.splice(0, 1);
      matches.splice(0, 1);
    }
    if (matches.length === 0) {
      result += strParts[0];
      return cont(result);
    } else {
      return createPrinter(cont, strParts, matches, result, padArg);
    }
  };
}
function fsFormat(str) {
  return (cont) => {
    fsFormatRegExp.lastIndex = 0;
    const strParts = [];
    const matches = [];
    let strIdx = 0;
    let match = fsFormatRegExp.exec(str);
    while (match) {
      const matchIndex = match.index + (match[1] || "").length;
      strParts.push(str.substring(strIdx, matchIndex).replace(/%%/g, "%"));
      matches.push(match);
      strIdx = fsFormatRegExp.lastIndex;
      fsFormatRegExp.lastIndex -= 1;
      match = fsFormatRegExp.exec(str);
    }
    if (strParts.length === 0) {
      return cont(str.replace(/%%/g, "%"));
    } else {
      strParts.push(str.substring(strIdx).replace(/%%/g, "%"));
      return createPrinter(cont, strParts, matches);
    }
  };
}
function splitIntAndDecimalPart(value2) {
  let [repInt, repDecimal] = value2.split(".");
  repDecimal === void 0 && (repDecimal = "");
  return {
    integral: repInt,
    decimal: repDecimal
  };
}
function thousandSeparate(value2) {
  return value2.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
function format(str, ...args) {
  let str2;
  if (typeof str === "object") {
    str2 = String(args[0]);
    args.shift();
  } else {
    str2 = str;
  }
  return str2.replace(formatRegExp, (_, idx, padLength, format2, precision, pattern) => {
    if (idx < 0 || idx >= args.length) {
      throw new Exception("Index must be greater or equal to zero and less than the arguments' length.");
    }
    let rep = args[idx];
    let parts;
    if (isNumeric(rep)) {
      precision = precision == "" ? null : parseInt(precision, 10);
      switch (format2) {
        case "b":
        case "B":
          if (!isIntegral(rep)) {
            throw new Exception("Format specifier was invalid.");
          }
          rep = (rep >>> 0).toString(2).replace(/^0+/, "").padStart(precision || 1, "0");
          break;
        case "c":
        case "C":
          const isNegative = isLessThan(rep, 0);
          if (isLessThan(rep, 0)) {
            rep = multiply(rep, -1);
          }
          precision = precision == null ? 2 : precision;
          rep = toFixed(rep, precision);
          parts = splitIntAndDecimalPart(rep);
          if (precision > 0) {
            rep = "\xA4" + thousandSeparate(parts.integral) + "." + padRight(parts.decimal, precision, "0");
          } else {
            rep = "\xA4" + thousandSeparate(parts.integral);
          }
          if (isNegative) {
            rep = "(" + rep + ")";
          }
          break;
        case "d":
        case "D":
          if (!isIntegral(rep)) {
            throw new Exception("Format specifier was invalid.");
          }
          rep = String(rep);
          if (precision != null) {
            if (rep.startsWith("-")) {
              rep = "-" + padLeft(rep.substring(1), precision, "0");
            } else {
              rep = padLeft(rep, precision, "0");
            }
          }
          break;
        case "e":
        case "E":
          rep = precision != null ? toExponential(rep, precision) : toExponential(rep);
          break;
        case "f":
        case "F":
          precision = precision != null ? precision : 2;
          rep = toFixed(rep, precision);
          if (precision > 0) {
            parts = splitIntAndDecimalPart(rep);
            rep = parts.integral + "." + padRight(parts.decimal, precision, "0");
          }
          break;
        case "g":
        case "G": {
          rep = precision != null ? toPrecision(rep, precision) : toPrecision(rep);
          const eIdx = rep.indexOf("e");
          if (eIdx >= 0) {
            const mantissa = trimEnd(trimEnd(rep.slice(0, eIdx), "0"), ".");
            const expSign = rep[eIdx + 1];
            const expDigits = rep.slice(eIdx + 2);
            const paddedExpDigits = expDigits.length < 2 ? "0" + expDigits : expDigits;
            const eChar = format2 === "G" ? "E" : "e";
            rep = mantissa + eChar + expSign + paddedExpDigits;
          } else {
            rep = trimEnd(trimEnd(rep, "0"), ".");
          }
          break;
        }
        case "n":
        case "N":
          precision = precision != null ? precision : 2;
          rep = toFixed(rep, precision);
          parts = splitIntAndDecimalPart(rep);
          if (precision > 0) {
            rep = thousandSeparate(parts.integral) + "." + padRight(parts.decimal, precision, "0");
          } else {
            rep = thousandSeparate(parts.integral);
          }
          break;
        case "p":
        case "P":
          precision = precision != null ? precision : 2;
          rep = toFixed(multiply(rep, 100), precision);
          parts = splitIntAndDecimalPart(rep);
          if (precision > 0) {
            rep = thousandSeparate(parts.integral) + "." + padRight(parts.decimal, precision, "0") + " %";
          } else {
            rep = thousandSeparate(parts.integral) + " %";
          }
          break;
        case "r":
        case "R":
          throw new Exception("The round-trip format is not supported by Fable");
        case "x":
        case "X":
          if (!isIntegral(rep)) {
            throw new Exception("Format specifier was invalid.");
          }
          precision = precision != null ? precision : 1;
          rep = padLeft(toHex(rep), precision, "0");
          if (format2 === "X") {
            rep = rep.toUpperCase();
          }
          break;
        default:
          if (format2) {
            throw new Exception("Format specifier was invalid.");
          }
          if (pattern) {
            let sign = "";
            rep = pattern.replace(/([0#,]+)(\.[0#]+)?/, (_2, intPart, decimalPart) => {
              if (isLessThan(rep, 0)) {
                rep = multiply(rep, -1);
                sign = "-";
              }
              decimalPart = decimalPart == null ? "" : decimalPart.substring(1);
              rep = toFixed(rep, Math.max(decimalPart.length, 0));
              let [repInt, repDecimal] = rep.split(".");
              repDecimal || (repDecimal = "");
              const leftZeroes = intPart.replace(/,/g, "").replace(/^#+/, "").length;
              repInt = padLeft(repInt, leftZeroes, "0");
              const rightZeros = decimalPart.replace(/#+$/, "").length;
              if (rightZeros > repDecimal.length) {
                repDecimal = padRight(repDecimal, rightZeros, "0");
              } else if (rightZeros < repDecimal.length) {
                repDecimal = repDecimal.substring(0, rightZeros) + repDecimal.substring(rightZeros).replace(/0+$/, "");
              }
              if (intPart.indexOf(",") > 0) {
                const i = repInt.length % 3;
                const thousandGroups = Math.floor(repInt.length / 3);
                let thousands2 = i > 0 ? repInt.substr(0, i) + (thousandGroups > 0 ? "," : "") : "";
                for (let j = 0; j < thousandGroups; j++) {
                  thousands2 += repInt.substr(i + j * 3, 3) + (j < thousandGroups - 1 ? "," : "");
                }
                repInt = thousands2;
              }
              return repDecimal.length > 0 ? repInt + "." + repDecimal : repInt;
            });
            rep = sign + rep;
          }
      }
    } else if (rep instanceof Date) {
      rep = toString2(rep, pattern || format2);
    } else {
      rep = toString(rep);
    }
    padLength = parseInt((padLength || " ").substring(1), 10);
    if (!isNaN(padLength)) {
      rep = pad(String(rep), Math.abs(padLength), " ", padLength < 0);
    }
    return rep;
  });
}
function isNullOrEmpty(str) {
  return typeof str !== "string" || str.length === 0;
}
function isNullOrWhiteSpace(str) {
  return typeof str !== "string" || /^\s*$/.test(str);
}
function join(delimiter, xs) {
  if (Array.isArray(xs)) {
    return xs.join(delimiter);
  } else {
    return Array.from(xs).join(delimiter);
  }
}
function pad(str, len, ch, isRight) {
  ch = ch || " ";
  len = len - str.length;
  for (let i = 0; i < len; i++) {
    str = isRight ? str + ch : ch + str;
  }
  return str;
}
function padLeft(str, len, ch) {
  return pad(str, len, ch);
}
function padRight(str, len, ch) {
  return pad(str, len, ch, true);
}
function trimEnd(str, ...chars) {
  return chars.length === 0 ? str.trimEnd() : str.replace(new RegExp("[" + escape(chars.join("")) + "]+$"), "");
}
function substring(str, startIndex, length2) {
  if (startIndex + (length2 || 0) > str.length) {
    throw new Exception("Invalid startIndex and/or length");
  }
  return length2 != null ? str.substr(startIndex, length2) : str.substr(startIndex);
}

// build/fable_modules/fable-library-js.5.13.0/Global.js
var SR_indexOutOfBounds = "The index was outside the range of elements in the collection.";
var SR_inputWasEmpty = "Collection was empty.";
var SR_inputMustBeNonNegative = "The input must be non-negative.";
var SR_notEnoughElements = "The input sequence has an insufficient number of elements.";
var SR_ArgumentNull_Generic = "Value cannot be null.";
var SR_Arg_ParamName_Name = " (Parameter '";

// build/fable_modules/fable-library-js.5.13.0/System.js
var InvalidOperationException = class extends Exception {
  constructor(message) {
    super(message);
  }
};
function InvalidOperationException_$ctor_Z721C83C5(message) {
  return new InvalidOperationException(message);
}
var NotSupportedException = class extends Exception {
  constructor(message) {
    super(message);
  }
};
function NotSupportedException_$ctor_Z721C83C5(message) {
  return new NotSupportedException(message);
}
var ArgumentException = class extends Exception {
  constructor(message, paramName, innerException) {
    super(isNullOrEmpty(paramName) ? message : message + SR_Arg_ParamName_Name + paramName + "')", innerException);
    this.paramName = paramName;
  }
};
function ArgumentException_$ctor_Z60A2B367(message, paramName, innerException) {
  return new ArgumentException(message, paramName, innerException);
}
function ArgumentException_$ctor_Z721C83C5(message) {
  return ArgumentException_$ctor_Z60A2B367(message, "", defaultOf());
}
var ArgumentNullException = class extends ArgumentException {
  constructor(paramName, message) {
    super(message, paramName, defaultOf());
  }
};
function ArgumentNullException_$ctor_Z384F8060(paramName, message) {
  return new ArgumentNullException(paramName, message);
}
function ArgumentNullException_$ctor_Z721C83C5(paramName) {
  return ArgumentNullException_$ctor_Z384F8060(paramName, SR_ArgumentNull_Generic);
}

// build/fable_modules/fable-library-js.5.13.0/Native.js
function Helpers_allocateArrayFromCons(cons2, len) {
  if (cons2 == null) {
    return new Array(len);
  } else {
    const cons_1 = cons2;
    if (typeof cons_1 === "function") {
      return new cons_1(len);
    } else {
      return new Array(len);
    }
  }
}

// build/fable_modules/fable-library-js.5.13.0/Double.js
function max(x, y) {
  return Math.max(x, y);
}
function min(x, y) {
  return Math.min(x, y);
}

// build/fable_modules/fable-library-js.5.13.0/Array.js
function fill(target, targetIndex, count, value2) {
  const start = targetIndex | 0;
  return target.fill(value2, start, start + count);
}
function mapIndexed(f, source, cons2) {
  const len = source.length | 0;
  const target = Helpers_allocateArrayFromCons(cons2, len);
  for (let i = 0; i <= len - 1; i++) {
    setItem(target, i, f(i, item(i, source)));
  }
  return target;
}
function map(f, source, cons2) {
  const len = source.length | 0;
  const target = Helpers_allocateArrayFromCons(cons2, len);
  for (let i = 0; i <= len - 1; i++) {
    setItem(target, i, f(item(i, source)));
  }
  return target;
}
function map2(f, source1, source2, cons2) {
  if (source1.length !== source2.length) {
    throw new Exception("Arrays had different lengths");
  }
  const result = Helpers_allocateArrayFromCons(cons2, source1.length);
  for (let i = 0; i <= source1.length - 1; i++) {
    setItem(result, i, f(item(i, source1), item(i, source2)));
  }
  return result;
}
function singleton(value2, cons2) {
  const ar = Helpers_allocateArrayFromCons(cons2, 1);
  setItem(ar, 0, value2);
  return ar;
}
function initialize(count, initializer, cons2) {
  if (count < 0) {
    throw new Exception("The input must be non-negative (Parameter 'count')");
  }
  const result = Helpers_allocateArrayFromCons(cons2, count);
  for (let i = 0; i <= count - 1; i++) {
    setItem(result, i, initializer(i));
  }
  return result;
}
function fold(folder, state, array) {
  const folder_1 = folder;
  return array.reduce(folder_1, state);
}
function item(index, array) {
  if (index < 0 ? true : index >= array.length) {
    throw new Exception("Index was outside the bounds of the array. (Parameter 'index')");
  } else {
    return array[index];
  }
}
function setItem(array, index, value2) {
  if (index < 0 ? true : index >= array.length) {
    throw new Exception("Index was outside the bounds of the array. (Parameter 'index')");
  } else {
    array[index] = value2;
  }
}
function sum(array, adder) {
  let acc = adder.GetZero();
  for (let i = 0; i <= array.length - 1; i++) {
    acc = adder.Add(acc, item(i, array));
  }
  return acc;
}
function sumBy(projection, array, adder) {
  let acc = adder.GetZero();
  for (let i = 0; i <= array.length - 1; i++) {
    acc = adder.Add(acc, projection(item(i, array)));
  }
  return acc;
}

// build/fable_modules/fable-library-js.5.13.0/FSharp.Core.js
function Operators_IsNull(value2) {
  if (equals(value2, defaultOf())) {
    return true;
  } else {
    return false;
  }
}
function Operators_NullArgCheck(argumentName, value2) {
  if (equals(value2, defaultOf())) {
    throw ArgumentNullException_$ctor_Z721C83C5(argumentName);
  } else {
    return value2;
  }
}

// build/fable_modules/fable-library-js.5.13.0/Seq.js
var SR_enumerationAlreadyFinished = "Enumeration already finished.";
var SR_enumerationNotStarted = "Enumeration has not started. Call MoveNext.";
var SR_resetNotSupported = "Reset is not supported on this enumerator.";
function Enumerator_noReset() {
  throw NotSupportedException_$ctor_Z721C83C5(SR_resetNotSupported);
}
function Enumerator_notStarted() {
  throw InvalidOperationException_$ctor_Z721C83C5(SR_enumerationNotStarted);
}
function Enumerator_alreadyFinished() {
  throw InvalidOperationException_$ctor_Z721C83C5(SR_enumerationAlreadyFinished);
}
var Enumerator_Seq = class {
  constructor(f) {
    this.f = f;
  }
  toString() {
    const xs = this;
    let i = 0;
    let str = "seq [";
    const e = getEnumerator(xs);
    try {
      while (i < 4 && e["System.Collections.IEnumerator.MoveNext"]()) {
        if (i > 0) {
          str = str + "; ";
        }
        str = str + toString(e["System.Collections.Generic.IEnumerator`1.get_Current"]());
        i = i + 1 | 0;
      }
      if (i === 4) {
        str = str + "; ...";
      }
      return str + "]";
    } finally {
      disposeSafe(e);
    }
  }
  GetEnumerator() {
    const x = this;
    return x.f();
  }
  [Symbol.iterator]() {
    return toIterator(getEnumerator(this));
  }
  "System.Collections.IEnumerable.GetEnumerator"() {
    const x = this;
    return x.f();
  }
};
function Enumerator_Seq_$ctor_673A07F2(f) {
  return new Enumerator_Seq(f);
}
var Enumerator_FromFunctions$1 = class {
  constructor(current, next, dispose) {
    this.current = current;
    this.next = next;
    this.dispose = dispose;
  }
  "System.Collections.Generic.IEnumerator`1.get_Current"() {
    const _ = this;
    return _.current();
  }
  "System.Collections.IEnumerator.get_Current"() {
    const _ = this;
    return _.current();
  }
  "System.Collections.IEnumerator.MoveNext"() {
    const _ = this;
    return _.next();
  }
  "System.Collections.IEnumerator.Reset"() {
    Enumerator_noReset();
  }
  Dispose() {
    const _ = this;
    _.dispose();
  }
};
function Enumerator_FromFunctions$1_$ctor_58C54629(current, next, dispose) {
  return new Enumerator_FromFunctions$1(current, next, dispose);
}
function Enumerator_concat(sources) {
  let outerOpt = void 0;
  let innerOpt = void 0;
  let started = false;
  let finished = false;
  let curr = void 0;
  const finish = () => {
    finished = true;
    if (innerOpt != null) {
      const inner = value(innerOpt);
      try {
        disposeSafe(inner);
      } finally {
        innerOpt = void 0;
      }
    }
    if (outerOpt != null) {
      const outer = value(outerOpt);
      try {
        disposeSafe(outer);
      } finally {
        outerOpt = void 0;
      }
    }
  };
  return Enumerator_FromFunctions$1_$ctor_58C54629(() => {
    if (!started) {
      Enumerator_notStarted();
    } else if (finished) {
      Enumerator_alreadyFinished();
    }
    if (curr != null) {
      return value(curr);
    } else {
      return Enumerator_alreadyFinished();
    }
  }, () => {
    if (!started) {
      started = true;
    }
    if (finished) {
      return false;
    } else {
      let res = void 0;
      while (res == null) {
        let copyOfStruct = void 0;
        const outerOpt_1 = outerOpt;
        const innerOpt_1 = innerOpt;
        if (outerOpt_1 != null) {
          if (innerOpt_1 != null) {
            const inner_1 = value(innerOpt_1);
            if (inner_1["System.Collections.IEnumerator.MoveNext"]()) {
              curr = some2(inner_1["System.Collections.Generic.IEnumerator`1.get_Current"]());
              res = true;
            } else {
              try {
                disposeSafe(inner_1);
              } finally {
                innerOpt = void 0;
              }
            }
          } else {
            const outer_1 = value(outerOpt_1);
            if (outer_1["System.Collections.IEnumerator.MoveNext"]()) {
              const ie = outer_1["System.Collections.Generic.IEnumerator`1.get_Current"]();
              innerOpt = (copyOfStruct = ie, getEnumerator(copyOfStruct));
            } else {
              finish();
              res = false;
            }
          }
        } else {
          outerOpt = getEnumerator(sources);
        }
      }
      return value(res);
    }
  }, () => {
    if (!finished) {
      finish();
    }
  });
}
function Enumerator_generateWhileSome(openf, compute, closef) {
  let started = false;
  let curr = void 0;
  let state = some2(openf());
  const dispose = () => {
    if (state != null) {
      const x_1 = value(state);
      try {
        closef(x_1);
      } finally {
        state = void 0;
      }
    }
  };
  const finish = () => {
    try {
      dispose();
    } finally {
      curr = void 0;
    }
  };
  return Enumerator_FromFunctions$1_$ctor_58C54629(() => {
    if (!started) {
      Enumerator_notStarted();
    }
    if (curr != null) {
      return value(curr);
    } else {
      return Enumerator_alreadyFinished();
    }
  }, () => {
    if (!started) {
      started = true;
    }
    if (state != null) {
      const s = value(state);
      let matchValue_1;
      try {
        matchValue_1 = compute(s);
      } catch (matchValue) {
        finish();
        throw matchValue;
      }
      if (matchValue_1 != null) {
        curr = matchValue_1;
        return true;
      } else {
        finish();
        return false;
      }
    } else {
      return false;
    }
  }, dispose);
}
function mkSeq(f) {
  return Enumerator_Seq_$ctor_673A07F2(f);
}
function ofSeq2(xs) {
  return getEnumerator(Operators_NullArgCheck("source", xs));
}
function delay(generator) {
  return mkSeq(() => getEnumerator(generator()));
}
function concat(sources) {
  return mkSeq(() => Enumerator_concat(sources));
}
function empty() {
  return delay(() => new Array(0));
}
function singleton2(x) {
  return delay(() => singleton(x));
}
function toArray2(xs) {
  if (xs instanceof FSharpList) {
    const a = xs;
    return toArray(a);
  } else {
    return Array.from(xs);
  }
}
function toList(xs) {
  if (isArrayLike(xs)) {
    return ofArray(xs);
  } else if (xs instanceof FSharpList) {
    return xs;
  } else {
    return ofSeq(xs);
  }
}
function generate(create, compute, dispose) {
  return mkSeq(() => Enumerator_generateWhileSome(create, compute, dispose));
}
function append(xs, ys) {
  return concat([xs, ys]);
}
function choose2(chooser, xs) {
  return generate(() => ofSeq2(xs), (e) => {
    let curr = void 0;
    while (curr == null && e["System.Collections.IEnumerator.MoveNext"]()) {
      curr = chooser(e["System.Collections.Generic.IEnumerator`1.get_Current"]());
    }
    return curr;
  }, (e_1) => {
    disposeSafe(e_1);
  });
}
function filter(f, xs) {
  return choose2((x) => {
    if (f(x)) {
      return some2(x);
    } else {
      return void 0;
    }
  }, xs);
}
function fold2(folder, state, xs) {
  const e = ofSeq2(xs);
  try {
    let acc = state;
    while (e["System.Collections.IEnumerator.MoveNext"]()) {
      acc = folder(acc, e["System.Collections.Generic.IEnumerator`1.get_Current"]());
    }
    return acc;
  } finally {
    disposeSafe(e);
  }
}
function iterate(action, xs) {
  fold2((unitVar, x) => {
    action(x);
  }, void 0, xs);
}
function iterateIndexed(action, xs) {
  fold2((i, x) => {
    action(i, x);
    return i + 1 | 0;
  }, 0, xs);
}
function map3(mapping, xs) {
  return generate(() => ofSeq2(xs), (e) => e["System.Collections.IEnumerator.MoveNext"]() ? some2(mapping(e["System.Collections.Generic.IEnumerator`1.get_Current"]())) : void 0, (e_1) => {
    disposeSafe(e_1);
  });
}

// build/fable_modules/fable-library-js.5.13.0/System.Collections.Generic.js
var KeyNotFoundException = class extends Exception {
  constructor(message) {
    super(message);
  }
};
function KeyNotFoundException_$ctor_Z721C83C5(message) {
  return new KeyNotFoundException(message);
}

// build/fable_modules/fable-library-js.5.13.0/List.js
var FSharpList = class _FSharpList extends Record {
  constructor(head2, tail2) {
    super();
    this.head = head2;
    this.tail = tail2;
  }
  toString() {
    const xs = this;
    let result = "[";
    let first = true;
    const enumerator = getEnumerator(xs);
    try {
      while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
        let x = void 0, matchValue = void 0, s = void 0;
        const x_1 = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
        result = (first ? result : result + "; ") + (x = x_1, matchValue = x, typeof matchValue === "string" ? (s = matchValue, '"' + s + '"') : toString(x));
        first = false;
      }
    } finally {
      disposeSafe(enumerator);
    }
    return result + "]";
  }
  Equals(other) {
    const xs = this;
    if (xs === other) {
      return true;
    } else if (other instanceof _FSharpList) {
      const ys = other;
      const loop = (xs_1_mut, ys_1_mut) => {
        loop: while (true) {
          const xs_1 = xs_1_mut, ys_1 = ys_1_mut;
          const matchValue = xs_1.tail;
          const matchValue_1 = ys_1.tail;
          if (matchValue != null) {
            if (matchValue_1 != null) {
              const xt = value(matchValue);
              const yt = value(matchValue_1);
              if (equals(xs_1.head, ys_1.head)) {
                xs_1_mut = xt;
                ys_1_mut = yt;
                continue loop;
              } else {
                return false;
              }
            } else {
              return false;
            }
          } else if (matchValue_1 != null) {
            return false;
          } else {
            return true;
          }
          break;
        }
      };
      return loop(xs, ys);
    } else {
      return false;
    }
  }
  GetHashCode() {
    const xs = this;
    const loop = (i_mut, h_mut, xs_1_mut) => {
      loop: while (true) {
        const i = i_mut, h = h_mut, xs_1 = xs_1_mut;
        const matchValue = xs_1.tail;
        if (matchValue != null) {
          const t = value(matchValue);
          if (i > 18) {
            return h | 0;
          } else {
            i_mut = i + 1;
            h_mut = (h << 1) + structuralHash(xs_1.head) + 631 * i;
            xs_1_mut = t;
            continue loop;
          }
        } else {
          return h | 0;
        }
        break;
      }
    };
    return loop(0, 0, xs) | 0;
  }
  toJSON() {
    const this$ = this;
    return Array.from(this$);
  }
  CompareTo(other) {
    const xs = this;
    if (other instanceof _FSharpList) {
      const ys = other;
      const loop = (xs_1_mut, ys_1_mut) => {
        loop: while (true) {
          const xs_1 = xs_1_mut, ys_1 = ys_1_mut;
          const matchValue = xs_1.tail;
          const matchValue_1 = ys_1.tail;
          if (matchValue != null) {
            if (matchValue_1 != null) {
              const xt = value(matchValue);
              const yt = value(matchValue_1);
              const c = compare(xs_1.head, ys_1.head) | 0;
              if (c === 0) {
                xs_1_mut = xt;
                ys_1_mut = yt;
                continue loop;
              } else {
                return c | 0;
              }
            } else {
              return 1;
            }
          } else if (matchValue_1 != null) {
            return -1;
          } else {
            return 0;
          }
          break;
        }
      };
      return loop(xs, ys) | 0;
    } else {
      return 1;
    }
  }
  GetEnumerator() {
    const xs = this;
    return ListEnumerator$1_$ctor_3002E699(xs);
  }
  [Symbol.iterator]() {
    return toIterator(getEnumerator(this));
  }
  "System.Collections.IEnumerable.GetEnumerator"() {
    const xs = this;
    return getEnumerator(xs);
  }
};
var ListEnumerator$1 = class {
  constructor(xs) {
    this.xs = xs;
    this.it = this.xs;
    this.current = defaultOf();
  }
  "System.Collections.Generic.IEnumerator`1.get_Current"() {
    const _ = this;
    return _.current;
  }
  "System.Collections.IEnumerator.get_Current"() {
    const _ = this;
    return _.current;
  }
  "System.Collections.IEnumerator.MoveNext"() {
    const _ = this;
    const matchValue = _.it.tail;
    if (matchValue != null) {
      const t = value(matchValue);
      _.current = _.it.head;
      _.it = t;
      return true;
    } else {
      return false;
    }
  }
  "System.Collections.IEnumerator.Reset"() {
    const _ = this;
    _.it = _.xs;
    _.current = defaultOf();
  }
  Dispose() {
  }
};
function ListEnumerator$1_$ctor_3002E699(xs) {
  return new ListEnumerator$1(xs);
}
function FSharpList_get_Empty() {
  return new FSharpList(defaultOf(), void 0);
}
function FSharpList_Cons_305B8EAC(x, xs) {
  return new FSharpList(x, xs);
}
function FSharpList__get_IsEmpty(xs) {
  return xs.tail == null;
}
function FSharpList__get_Length(xs) {
  const loop = (i_mut, xs_1_mut) => {
    loop: while (true) {
      const i = i_mut, xs_1 = xs_1_mut;
      const matchValue = xs_1.tail;
      if (matchValue != null) {
        i_mut = i + 1;
        xs_1_mut = value(matchValue);
        continue loop;
      } else {
        return i | 0;
      }
      break;
    }
  };
  return loop(0, xs) | 0;
}
function FSharpList__get_Head(xs) {
  const matchValue = xs.tail;
  if (matchValue != null) {
    return xs.head;
  } else {
    throw new Exception(SR_inputWasEmpty + " (Parameter 'list')");
  }
}
function FSharpList__get_Tail(xs) {
  const matchValue = xs.tail;
  if (matchValue != null) {
    return value(matchValue);
  } else {
    throw new Exception(SR_inputWasEmpty + " (Parameter 'list')");
  }
}
function FSharpList__get_Item_Z524259A4(xs, index) {
  const loop = (i_mut, xs_1_mut) => {
    loop: while (true) {
      const i = i_mut, xs_1 = xs_1_mut;
      const matchValue = xs_1.tail;
      if (matchValue != null) {
        const t = value(matchValue);
        if (i === index) {
          return xs_1.head;
        } else {
          i_mut = i + 1;
          xs_1_mut = t;
          continue loop;
        }
      } else {
        throw new Exception(SR_indexOutOfBounds + " (Parameter 'index')");
      }
      break;
    }
  };
  return loop(0, xs);
}
function empty2() {
  return FSharpList_get_Empty();
}
function cons(x, xs) {
  return FSharpList_Cons_305B8EAC(x, xs);
}
function singleton3(x) {
  return FSharpList_Cons_305B8EAC(x, FSharpList_get_Empty());
}
function isEmpty(xs) {
  return FSharpList__get_IsEmpty(xs);
}
function length(xs) {
  return FSharpList__get_Length(xs) | 0;
}
function head(xs) {
  return FSharpList__get_Head(xs);
}
function tryHead2(xs) {
  if (FSharpList__get_IsEmpty(xs)) {
    return void 0;
  } else {
    return some2(FSharpList__get_Head(xs));
  }
}
function tail(xs) {
  return FSharpList__get_Tail(xs);
}
function tryLast(xs_mut) {
  tryLast: while (true) {
    const xs = xs_mut;
    if (FSharpList__get_IsEmpty(xs)) {
      return void 0;
    } else {
      const t = FSharpList__get_Tail(xs);
      if (FSharpList__get_IsEmpty(t)) {
        return some2(FSharpList__get_Head(xs));
      } else {
        xs_mut = t;
        continue tryLast;
      }
    }
    break;
  }
}
function toArray(xs) {
  const len = FSharpList__get_Length(xs) | 0;
  const res = fill(new Array(len), 0, len, null);
  const loop = (i_mut, xs_1_mut) => {
    loop: while (true) {
      const i = i_mut, xs_1 = xs_1_mut;
      if (!FSharpList__get_IsEmpty(xs_1)) {
        setItem(res, i, FSharpList__get_Head(xs_1));
        i_mut = i + 1;
        xs_1_mut = FSharpList__get_Tail(xs_1);
        continue loop;
      }
      break;
    }
  };
  loop(0, xs);
  return res;
}
function fold3(folder, state, xs) {
  let acc = state;
  let xs_1 = xs;
  while (!FSharpList__get_IsEmpty(xs_1)) {
    acc = folder(acc, head(xs_1));
    xs_1 = FSharpList__get_Tail(xs_1);
  }
  return acc;
}
function reverse2(xs) {
  return fold3((acc, x) => FSharpList_Cons_305B8EAC(x, acc), FSharpList_get_Empty(), xs);
}
function fold22(folder, state, xs, ys) {
  let acc = state;
  let xs_1 = xs;
  let ys_1 = ys;
  while (!FSharpList__get_IsEmpty(xs_1) && !FSharpList__get_IsEmpty(ys_1)) {
    acc = folder(acc, FSharpList__get_Head(xs_1), FSharpList__get_Head(ys_1));
    xs_1 = FSharpList__get_Tail(xs_1);
    ys_1 = FSharpList__get_Tail(ys_1);
  }
  return acc;
}
function iterateIndexed2(action, xs) {
  fold3((i, x) => {
    action(i, x);
    return i + 1 | 0;
  }, 0, xs);
}
function ofArrayWithTail(xs, tail_1) {
  let res = tail_1;
  for (let i = xs.length - 1; i >= 0; i--) {
    res = FSharpList_Cons_305B8EAC(item(i, xs), res);
  }
  return res;
}
function ofArray(xs) {
  return ofArrayWithTail(xs, FSharpList_get_Empty());
}
function ofSeq(xs) {
  if (isArrayLike(xs)) {
    return ofArray(xs);
  } else if (xs instanceof FSharpList) {
    return xs;
  } else {
    const root = FSharpList_get_Empty();
    let node = root;
    const enumerator = getEnumerator(xs);
    try {
      while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
        let xs_3 = void 0, t = void 0;
        const x = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
        node = (xs_3 = node, t = new FSharpList(x, void 0), xs_3.tail = t, t);
      }
    } finally {
      disposeSafe(enumerator);
    }
    const xs_5 = node;
    const t_2 = FSharpList_get_Empty();
    xs_5.tail = t_2;
    return FSharpList__get_Tail(root);
  }
}
function append2(xs, ys) {
  return fold3((acc, x) => FSharpList_Cons_305B8EAC(x, acc), ys, reverse2(xs));
}
function collect(mapping, xs) {
  const root = FSharpList_get_Empty();
  let node = root;
  let ys = xs;
  while (!FSharpList__get_IsEmpty(ys)) {
    let zs = mapping(FSharpList__get_Head(ys));
    while (!FSharpList__get_IsEmpty(zs)) {
      let xs_1 = void 0, t = void 0;
      node = (xs_1 = node, t = new FSharpList(FSharpList__get_Head(zs), void 0), xs_1.tail = t, t);
      zs = FSharpList__get_Tail(zs);
    }
    ys = FSharpList__get_Tail(ys);
  }
  const xs_3 = node;
  const t_2 = FSharpList_get_Empty();
  xs_3.tail = t_2;
  return FSharpList__get_Tail(root);
}
function map4(mapping, xs) {
  const root = FSharpList_get_Empty();
  const node = fold3((acc, x) => {
    const t = new FSharpList(mapping(x), void 0);
    acc.tail = t;
    return t;
  }, root, xs);
  const t_2 = FSharpList_get_Empty();
  node.tail = t_2;
  return FSharpList__get_Tail(root);
}
function map22(mapping, xs, ys) {
  const root = FSharpList_get_Empty();
  const node = fold22((acc, x, y) => {
    const t = new FSharpList(mapping(x, y), void 0);
    acc.tail = t;
    return t;
  }, root, xs, ys);
  const t_2 = FSharpList_get_Empty();
  node.tail = t_2;
  return FSharpList__get_Tail(root);
}
function tryPick(f, xs) {
  const loop = (xs_1_mut) => {
    loop: while (true) {
      const xs_1 = xs_1_mut;
      if (FSharpList__get_IsEmpty(xs_1)) {
        return void 0;
      } else {
        const matchValue = f(FSharpList__get_Head(xs_1));
        if (matchValue == null) {
          xs_1_mut = FSharpList__get_Tail(xs_1);
          continue loop;
        } else {
          return matchValue;
        }
      }
      break;
    }
  };
  return loop(xs);
}
function tryFind(f, xs) {
  return tryPick((x) => f(x) ? some2(x) : void 0, xs);
}
function tryFindIndex(f, xs) {
  const loop = (i_mut, xs_1_mut) => {
    loop: while (true) {
      const i = i_mut, xs_1 = xs_1_mut;
      if (FSharpList__get_IsEmpty(xs_1)) {
        return void 0;
      } else if (f(FSharpList__get_Head(xs_1))) {
        return i;
      } else {
        i_mut = i + 1;
        xs_1_mut = FSharpList__get_Tail(xs_1);
        continue loop;
      }
      break;
    }
  };
  return loop(0, xs);
}
function item2(n, xs) {
  return FSharpList__get_Item_Z524259A4(xs, n);
}
function filter2(f, xs) {
  const root = FSharpList_get_Empty();
  const node = fold3((acc, x) => {
    if (f(x)) {
      const t = new FSharpList(x, void 0);
      acc.tail = t;
      return t;
    } else {
      return acc;
    }
  }, root, xs);
  const t_2 = FSharpList_get_Empty();
  node.tail = t_2;
  return FSharpList__get_Tail(root);
}
function choose3(f, xs) {
  const root = FSharpList_get_Empty();
  const node = fold3((acc, x) => {
    const matchValue = f(x);
    if (matchValue == null) {
      return acc;
    } else {
      const t = new FSharpList(value(matchValue), void 0);
      acc.tail = t;
      return t;
    }
  }, root, xs);
  const t_2 = FSharpList_get_Empty();
  node.tail = t_2;
  return FSharpList__get_Tail(root);
}
function initialize2(n, f) {
  const root = FSharpList_get_Empty();
  let node = root;
  for (let i = 0; i <= n - 1; i++) {
    let xs = void 0, t = void 0;
    node = (xs = node, t = new FSharpList(f(i), void 0), xs.tail = t, t);
  }
  const xs_2 = node;
  const t_2 = FSharpList_get_Empty();
  xs_2.tail = t_2;
  return FSharpList__get_Tail(root);
}
function reduce(f, xs) {
  if (FSharpList__get_IsEmpty(xs)) {
    throw new Exception(SR_inputWasEmpty);
  } else {
    return fold3(f, head(xs), tail(xs));
  }
}
function exists(f, xs) {
  return tryFindIndex(f, xs) != null;
}
function sortWith(comparer, xs) {
  const arr = toArray(xs);
  arr.sort(comparer);
  return ofArray(arr);
}
function sortBy(projection, xs, comparer) {
  return sortWith((x, y) => comparer.Compare(projection(x), projection(y)) | 0, xs);
}
function sortByDescending(projection, xs, comparer) {
  return sortWith((x, y) => comparer.Compare(projection(x), projection(y)) * -1 | 0, xs);
}
function sum2(xs, adder) {
  return fold3((acc, x) => adder.Add(acc, x), adder.GetZero(), xs);
}
function sumBy2(f, xs, adder) {
  return fold3((acc, x) => adder.Add(acc, f(x)), adder.GetZero(), xs);
}
function max2(xs, comparer) {
  return reduce((x, y) => comparer.Compare(y, x) > 0 ? y : x, xs);
}
function min2(xs, comparer) {
  return reduce((x, y) => comparer.Compare(y, x) > 0 ? x : y, xs);
}
function skip(count_mut, xs_mut) {
  skip: while (true) {
    const count = count_mut, xs = xs_mut;
    if (count <= 0) {
      return xs;
    } else if (FSharpList__get_IsEmpty(xs)) {
      throw new Exception(SR_notEnoughElements + " (Parameter 'list')");
    } else {
      count_mut = count - 1;
      xs_mut = FSharpList__get_Tail(xs);
      continue skip;
    }
    break;
  }
}
function take(count, xs) {
  if (count < 0) {
    throw new Exception(SR_inputMustBeNonNegative + " (Parameter 'count')");
  }
  const loop = (i_mut, acc_mut, xs_1_mut) => {
    loop: while (true) {
      const i = i_mut, acc = acc_mut, xs_1 = xs_1_mut;
      let t = void 0;
      if (i <= 0) {
        return acc;
      } else if (FSharpList__get_IsEmpty(xs_1)) {
        throw new Exception(SR_notEnoughElements + " (Parameter 'list')");
      } else {
        i_mut = i - 1;
        acc_mut = (t = new FSharpList(FSharpList__get_Head(xs_1), void 0), acc.tail = t, t);
        xs_1_mut = FSharpList__get_Tail(xs_1);
        continue loop;
      }
      break;
    }
  };
  const root = FSharpList_get_Empty();
  const node = loop(count, root, xs);
  const t_2 = FSharpList_get_Empty();
  node.tail = t_2;
  return FSharpList__get_Tail(root);
}

// build/fable_modules/fable-library-js.5.13.0/Result.js
function FSharpResult$2_Ok(ResultValue) {
  return new FSharpResult$2(0, [ResultValue]);
}
function FSharpResult$2_Error$(ErrorValue) {
  return new FSharpResult$2(1, [ErrorValue]);
}
var FSharpResult$2 = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Ok", "Error"];
  }
};
function Result_Map(mapping, result) {
  if (result.tag === /* Ok */
  0) {
    return FSharpResult$2_Ok(mapping(result.fields[0]));
  } else {
    return FSharpResult$2_Error$(result.fields[0]);
  }
}

// build/Journalism.js
var BriefType = class _BriefType extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["GameRecap", "PreGame", "GameBrief", "Slate", "NightOwl", "MlbGame", "EplMatch", "NarrativeContext", "Compound", "GameLive", "BracketDelta", "PreGameOverwritten", "Unmodelled"];
  }
  static GameRecap = new _BriefType(0, []);
  static PreGame = new _BriefType(1, []);
  static GameBrief = new _BriefType(2, []);
  static Slate = new _BriefType(3, []);
  static NightOwl = new _BriefType(4, []);
  static MlbGame = new _BriefType(5, []);
  static EplMatch = new _BriefType(6, []);
  static NarrativeContext = new _BriefType(7, []);
  static Compound = new _BriefType(8, []);
  static GameLive = new _BriefType(9, []);
  static BracketDelta = new _BriefType(10, []);
  static PreGameOverwritten = new _BriefType(11, []);
};
var BriefPhase = class _BriefPhase extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["DuringPlay", "AfterPlay", "NotPhased"];
  }
  static DuringPlay = new _BriefPhase(0, []);
  static AfterPlay = new _BriefPhase(1, []);
  static NotPhased = new _BriefPhase(2, []);
};
var Answered = class _Answered extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["By", "ProxySilent", "Unexpected", "Unusable"];
  }
  static ProxySilent = new _Answered(1, []);
};
var TimeWindow = class _TimeWindow extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Tonight", "ThisSeason", "ThisSeries", "ThisPostseason", "ThisYear", "OnTheYear", "PerGame", "Career", "InThePlayoffs", "InGame", "InYear", "SinceYear", "LastNGames"];
  }
  static Tonight = new _TimeWindow(0, []);
  static ThisSeason = new _TimeWindow(1, []);
  static ThisSeries = new _TimeWindow(2, []);
  static ThisPostseason = new _TimeWindow(3, []);
  static ThisYear = new _TimeWindow(4, []);
  static OnTheYear = new _TimeWindow(5, []);
  static PerGame = new _TimeWindow(6, []);
  static Career = new _TimeWindow(7, []);
  static InThePlayoffs = new _TimeWindow(8, []);
};
var soccerForeignTokens = ofArray(["NBA", "NHL", "NFL", "MLB", "WNBA", "AFL", "CFL", "DRTG", "ORTG"]);
var GenerationFailure = class _GenerationFailure extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["BothPathsFailed", "NoResponse", "EmptyBody"];
  }
  static EmptyBody = new _GenerationFailure(2, []);
};
var Verdict = class _Verdict extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Held", "Failed", "Unreadable"];
  }
  static Held = new _Verdict(0, []);
  static Unreadable = new _Verdict(2, []);
};

// build/Intelligence.js
var Kind = class _Kind extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Competition", "Season", "Team", "Player", "Match"];
  }
  static Competition = new _Kind(0, []);
  static Season = new _Kind(1, []);
  static Team = new _Kind(2, []);
  static Player = new _Kind(3, []);
  static Match = new _Kind(4, []);
};
var Linked = class _Linked extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["ByProviderId", "ByRule"];
  }
  static ByProviderId = new _Linked(0, []);
};
var ProviderId = class extends Record {
  constructor(Provider, Id) {
    super();
    this.Provider = Provider;
    this.Id = Id;
  }
};
var Subject = class extends Record {
  constructor(Kind2, Name, Ids, Linked2) {
    super();
    this.Kind = Kind2;
    this.Name = Name;
    this.Ids = Ids;
    this.Linked = Linked2;
  }
};
function subject(kind, name, linked, first, rest) {
  const blank = isNullOrWhiteSpace;
  if (blank(name) ? true : exists((p) => {
    if (blank(p.Provider)) {
      return true;
    } else {
      return blank(p.Id);
    }
  }, cons(first, rest))) {
    return void 0;
  } else {
    return new Subject(kind, name, [first, rest], linked);
  }
}
function nameOf(s) {
  return s.Name;
}
function idsOf(s) {
  return cons(s.Ids[0], s.Ids[1]);
}
var SourceRef = class extends Record {
  constructor(Provider, From, Field, FetchedAt) {
    super();
    this.Provider = Provider;
    this.From = From;
    this.Field = Field;
    this.FetchedAt = FetchedAt;
  }
};
var Datum = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Reported", "Computed"];
  }
};
function valueOf(d) {
  if (d.tag === 1) {
    return d.fields[1];
  } else {
    return d.fields[1];
  }
}
function sourcesOf(d) {
  if (d.tag === 1) {
    return collect(sourcesOf, cons(d.fields[3], d.fields[4]));
  } else {
    return singleton3(d.fields[2]);
  }
}
var Test = class _Test extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Untested", "RuledOut", "StillPossible"];
  }
  static Untested = new _Test(0, []);
};
var Alternative = class extends Record {
  constructor(Explanation, Test2) {
    super();
    this.Explanation = Explanation;
    this.Test = Test2;
  }
};
var Claim = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Measured", "Inferred"];
  }
};
var Standing = class _Standing extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Counted", "AlternativesRuledOut", "Open"];
  }
  static Counted = new _Standing(0, []);
  static AlternativesRuledOut = new _Standing(1, []);
};
var Period = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Named", "WithinMatch"];
  }
};
var Method = class extends Record {
  constructor(Name, Version, Needs) {
    super();
    this.Name = Name;
    this.Version = Version | 0;
    this.Needs = Needs | 0;
  }
};
var Evidence = class extends Record {
  constructor(Subjects, Claim2, Facts, Window$, Limits) {
    super();
    this.Subjects = Subjects;
    this.Claim = Claim2;
    this.Facts = Facts;
    this.Window = Window$;
    this.Limits = Limits;
  }
};
var Finding = class extends Record {
  constructor(Evidence2, Method2, Sample) {
    super();
    this.Evidence = Evidence2;
    this.Method = Method2;
    this.Sample = Sample | 0;
  }
};
var Outcome = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Found", "NothingNotable", "Insufficient", "Unavailable", "NotApplicable"];
  }
};
function conclude(method, sample, evidence) {
  const need = max(1, method.Needs) | 0;
  if (sample < need) {
    return new Outcome(
      /* Insufficient */
      2,
      [sample, need]
    );
  } else {
    return new Outcome(
      /* Found */
      0,
      [new Finding(evidence, method, sample)]
    );
  }
}
function evidenceOf(f) {
  return f.Evidence;
}
function methodOf(f) {
  return f.Method;
}
function alternativesOf(claim) {
  if (claim.tag === 1) {
    return cons(claim.fields[2], claim.fields[3]);
  } else {
    return empty2();
  }
}
function standingOf(f) {
  if (f.Evidence.Claim.tag === 1) {
    const unsettled = length(filter2((a) => {
      const matchValue_1 = a.Test;
      switch (matchValue_1.tag) {
        case 0:
        case 2:
          return true;
        default:
          return false;
      }
    }, alternativesOf(f.Evidence.Claim))) | 0;
    if (unsettled === 0) {
      return Standing.AlternativesRuledOut;
    } else {
      return new Standing(
        /* Open */
        2,
        [unsettled]
      );
    }
  } else {
    return Standing.Counted;
  }
}
function asOf(f) {
  return min2(map4((s) => s.FetchedAt, collect(sourcesOf, append2(cons(f.Evidence.Facts[0], f.Evidence.Facts[1]), choose3((a) => {
    const matchValue = a.Test;
    let matchResult, d;
    switch (matchValue.tag) {
      case 2: {
        matchResult = 0;
        d = matchValue.fields[0];
        break;
      }
      case 0: {
        matchResult = 1;
        break;
      }
      default: {
        matchResult = 0;
        d = matchValue.fields[0];
      }
    }
    switch (matchResult) {
      case 0:
        return d;
      default:
        return void 0;
    }
  }, alternativesOf(f.Evidence.Claim))))), {
    Compare: (x, y) => comparePrimitives(x, y) | 0
  });
}
function testAlternative(explanation, test, f) {
  let bind$0040;
  const matchValue = f.Evidence.Claim;
  if (matchValue.tag === 1) {
    const mark = (a) => {
      if (a.Explanation === explanation) {
        return new Alternative(a.Explanation, test);
      } else {
        return a;
      }
    };
    return new Finding((bind$0040 = f.Evidence, new Evidence(bind$0040.Subjects, new Claim(
      /* Inferred */
      1,
      [matchValue.fields[0], matchValue.fields[1], mark(matchValue.fields[2]), map4(mark, matchValue.fields[3])]
    ), bind$0040.Facts, bind$0040.Window, bind$0040.Limits)), f.Method, f.Sample);
  } else {
    return f;
  }
}
function sentence(s) {
  if (s.endsWith(".")) {
    return s;
  } else {
    return s + ".";
  }
}
function statementOf(d) {
  if (d.tag === 1) {
    return d.fields[0];
  } else {
    return d.fields[0];
  }
}
function paragraph(f) {
  let matchValue;
  const facts = map4((arg) => sentence(statementOf(arg)), cons(f.Evidence.Facts[0], f.Evidence.Facts[1]));
  return join(" ", append2((matchValue = f.Evidence.Claim, matchValue.tag === 1 ? singleton3(sentence(matchValue.fields[0])) : singleton3(sentence(matchValue.fields[0]))), append2(facts, map4((a) => {
    const matchValue_1 = a.Test;
    switch (matchValue_1.tag) {
      case 1: {
        const arg_3 = sentence(statementOf(matchValue_1.fields[0]));
        return toText(printf("Ruled out: %s. %s"))(a.Explanation)(arg_3);
      }
      case 2: {
        const arg_5 = sentence(statementOf(matchValue_1.fields[0]));
        return toText(printf("Still possible: %s. %s"))(a.Explanation)(arg_5);
      }
      default:
        return toText(printf("Not tested: %s."))(a.Explanation);
    }
  }, alternativesOf(f.Evidence.Claim)))));
}

// build/fable_modules/fable-library-js.5.13.0/MapUtil.js
function tryGetValue(map6, key, defaultValue) {
  if (map6.has(key)) {
    defaultValue.contents = map6.get(key);
    return true;
  }
  return false;
}
function addToSet(v, set) {
  if (set.has(v)) {
    return false;
  }
  set.add(v);
  return true;
}
function addToDict(dict, k, v) {
  if (dict.has(k)) {
    throw new Exception("An item with the same key has already been added. Key: " + k);
  }
  dict.set(k, v);
}
function getItemFromDict(map6, key) {
  if (map6.has(key)) {
    return map6.get(key);
  } else {
    throw new Exception(`The given key '${key}' was not present in the dictionary.`);
  }
}

// build/fable_modules/fable-library-js.5.13.0/MutableSet.js
var HashSet = class {
  constructor(items, comparer) {
    const this$ = new FSharpRef(defaultOf());
    this.comparer = comparer;
    this$.contents = this;
    this.hashMap = /* @__PURE__ */ new Map([]);
    this["init@9"] = 1;
    const enumerator = getEnumerator(items);
    try {
      while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
        const item3 = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
        HashSet__Add_2B595(this$.contents, item3);
      }
    } finally {
      disposeSafe(enumerator);
    }
  }
  get [Symbol.toStringTag]() {
    return "HashSet";
  }
  toJSON() {
    const this$ = this;
    return Array.from(this$);
  }
  "System.Collections.IEnumerable.GetEnumerator"() {
    const this$ = this;
    return getEnumerator(this$);
  }
  GetEnumerator() {
    const this$ = this;
    return getEnumerator(concat(this$.hashMap.values()));
  }
  [Symbol.iterator]() {
    return toIterator(getEnumerator(this));
  }
  "System.Collections.Generic.ICollection`1.Add2B595"(item3) {
    const this$ = this;
    HashSet__Add_2B595(this$, item3);
  }
  "System.Collections.Generic.ICollection`1.Clear"() {
    const this$ = this;
    HashSet__Clear(this$);
  }
  "System.Collections.Generic.ICollection`1.Contains2B595"(item3) {
    const this$ = this;
    return HashSet__Contains_2B595(this$, item3);
  }
  "System.Collections.Generic.ICollection`1.CopyToZ3B4C077E"(array, arrayIndex) {
    const this$ = this;
    iterateIndexed((i, e) => {
      setItem(array, arrayIndex + i, e);
    }, this$);
  }
  "System.Collections.Generic.ICollection`1.get_Count"() {
    const this$ = this;
    return HashSet__get_Count(this$) | 0;
  }
  "System.Collections.Generic.ICollection`1.get_IsReadOnly"() {
    return false;
  }
  "System.Collections.Generic.ICollection`1.Remove2B595"(item3) {
    const this$ = this;
    return HashSet__Remove_2B595(this$, item3);
  }
  get size() {
    const this$ = this;
    return HashSet__get_Count(this$) | 0;
  }
  add(k) {
    const this$ = this;
    HashSet__Add_2B595(this$, k);
    return this$;
  }
  clear() {
    const this$ = this;
    HashSet__Clear(this$);
  }
  delete(k) {
    const this$ = this;
    return HashSet__Remove_2B595(this$, k);
  }
  has(k) {
    const this$ = this;
    return HashSet__Contains_2B595(this$, k);
  }
  keys() {
    const this$ = this;
    return map3((x) => x, this$);
  }
  values() {
    const this$ = this;
    return map3((x) => x, this$);
  }
  entries() {
    const this$ = this;
    return map3((v) => [v, v], this$);
  }
  forEach(f, thisArg) {
    const this$ = this;
    iterate((x) => {
      f(x, x, this$);
    }, this$);
  }
};
function HashSet__TryFindIndex_2B595(this$, k) {
  const h = this$.comparer.GetHashCode(k) | 0;
  let matchValue;
  let outArg = defaultOf();
  matchValue = [tryGetValue(this$.hashMap, h, new FSharpRef(() => outArg, (v) => {
    outArg = v;
  })), outArg];
  if (matchValue[0]) {
    return [true, h, matchValue[1].findIndex((v_1) => this$.comparer.Equals(k, v_1))];
  } else {
    return [false, h, -1];
  }
}
function HashSet__Clear(this$) {
  this$.hashMap.clear();
}
function HashSet__get_Count(this$) {
  let count = 0;
  let enumerator = getEnumerator(this$.hashMap.values());
  try {
    while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
      const items = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
      count = count + items.length | 0;
    }
  } finally {
    disposeSafe(enumerator);
  }
  return count | 0;
}
function HashSet__Add_2B595(this$, k) {
  const matchValue = HashSet__TryFindIndex_2B595(this$, k);
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      return false;
    } else {
      void getItemFromDict(this$.hashMap, matchValue[1]).push(k);
      return true;
    }
  } else {
    this$.hashMap.set(matchValue[1], [k]);
    return true;
  }
}
function HashSet__Contains_2B595(this$, k) {
  const matchValue = HashSet__TryFindIndex_2B595(this$, k);
  let matchResult = void 0;
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      matchResult = 0;
    } else {
      matchResult = 1;
    }
  } else {
    matchResult = 1;
  }
  switch (matchResult) {
    case 0:
      return true;
    default:
      return false;
  }
}
function HashSet__Remove_2B595(this$, k) {
  const matchValue = HashSet__TryFindIndex_2B595(this$, k);
  let matchResult = void 0;
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      matchResult = 0;
    } else {
      matchResult = 1;
    }
  } else {
    matchResult = 1;
  }
  switch (matchResult) {
    case 0: {
      getItemFromDict(this$.hashMap, matchValue[1]).splice(matchValue[2], 1);
      return true;
    }
    default:
      return false;
  }
}

// build/fable_modules/fable-library-js.5.13.0/MutableMap.js
var Dictionary = class {
  constructor(pairs, comparer) {
    const this$ = new FSharpRef(defaultOf());
    this.comparer = comparer;
    this$.contents = this;
    this.hashMap = /* @__PURE__ */ new Map([]);
    this["init@9"] = 1;
    const enumerator = getEnumerator(pairs);
    try {
      while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
        const pair = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
        Dictionary__Add_5BDDA1(this$.contents, pair[0], pair[1]);
      }
    } finally {
      disposeSafe(enumerator);
    }
  }
  get [Symbol.toStringTag]() {
    return "Dictionary";
  }
  toJSON() {
    const this$ = this;
    return Array.from(this$);
  }
  "System.Collections.IEnumerable.GetEnumerator"() {
    const this$ = this;
    return getEnumerator(this$);
  }
  GetEnumerator() {
    const this$ = this;
    return getEnumerator(concat(this$.hashMap.values()));
  }
  [Symbol.iterator]() {
    return toIterator(getEnumerator(this));
  }
  "System.Collections.Generic.ICollection`1.Add2B595"(item3) {
    const this$ = this;
    Dictionary__Add_5BDDA1(this$, item3[0], item3[1]);
  }
  "System.Collections.Generic.ICollection`1.Clear"() {
    const this$ = this;
    Dictionary__Clear(this$);
  }
  "System.Collections.Generic.ICollection`1.Contains2B595"(item3) {
    const this$ = this;
    const matchValue = Dictionary__TryFind_2B595(this$, item3[0]);
    let matchResult = void 0, pair_1 = void 0;
    if (matchValue != null) {
      if (equals(value(matchValue)[1], item3[1])) {
        matchResult = 0;
        pair_1 = value(matchValue);
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0:
        return true;
      default:
        return false;
    }
  }
  "System.Collections.Generic.ICollection`1.CopyToZ3B4C077E"(array, arrayIndex) {
    const this$ = this;
    iterateIndexed((i, e) => {
      setItem(array, arrayIndex + i, e);
    }, this$);
  }
  "System.Collections.Generic.ICollection`1.get_Count"() {
    const this$ = this;
    return Dictionary__get_Count(this$) | 0;
  }
  "System.Collections.Generic.ICollection`1.get_IsReadOnly"() {
    return false;
  }
  "System.Collections.Generic.ICollection`1.Remove2B595"(item3) {
    const this$ = this;
    const matchValue = Dictionary__TryFind_2B595(this$, item3[0]);
    let matchResult = void 0, pair_1 = void 0;
    if (matchValue != null) {
      if (equals(value(matchValue)[1], item3[1])) {
        matchResult = 0;
        pair_1 = value(matchValue);
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0:
        return Dictionary__Remove_2B595(this$, item3[0]);
      default:
        return false;
    }
  }
  "System.Collections.Generic.IDictionary`2.Add5BDDA1"(key, value2) {
    const this$ = this;
    Dictionary__Add_5BDDA1(this$, key, value2);
  }
  "System.Collections.Generic.IDictionary`2.ContainsKey2B595"(key) {
    const this$ = this;
    return Dictionary__ContainsKey_2B595(this$, key);
  }
  "System.Collections.Generic.IDictionary`2.get_Item2B595"(key) {
    const this$ = this;
    return Dictionary__get_Item_2B595(this$, key);
  }
  "System.Collections.Generic.IDictionary`2.set_Item5BDDA1"(key, v) {
    const this$ = this;
    Dictionary__set_Item_5BDDA1(this$, key, v);
  }
  "System.Collections.Generic.IDictionary`2.get_Keys"() {
    const this$ = this;
    return toArray2(delay(() => map3((pair) => pair[0], this$)));
  }
  "System.Collections.Generic.IDictionary`2.Remove2B595"(key) {
    const this$ = this;
    return Dictionary__Remove_2B595(this$, key);
  }
  "System.Collections.Generic.IDictionary`2.TryGetValue6DC89625"(key, value2) {
    const this$ = this;
    const matchValue = Dictionary__TryFind_2B595(this$, key);
    if (matchValue != null) {
      const pair = value(matchValue);
      value2.contents = pair[1];
      return true;
    } else {
      return false;
    }
  }
  "System.Collections.Generic.IDictionary`2.get_Values"() {
    const this$ = this;
    return toArray2(delay(() => map3((pair) => pair[1], this$)));
  }
  get size() {
    const this$ = this;
    return Dictionary__get_Count(this$) | 0;
  }
  clear() {
    const this$ = this;
    Dictionary__Clear(this$);
  }
  delete(k) {
    const this$ = this;
    return Dictionary__Remove_2B595(this$, k);
  }
  entries() {
    const this$ = this;
    return map3((p) => [p[0], p[1]], this$);
  }
  get(k) {
    const this$ = this;
    return Dictionary__get_Item_2B595(this$, k);
  }
  has(k) {
    const this$ = this;
    return Dictionary__ContainsKey_2B595(this$, k);
  }
  keys() {
    const this$ = this;
    return map3((p) => p[0], this$);
  }
  set(k, v) {
    const this$ = this;
    Dictionary__set_Item_5BDDA1(this$, k, v);
    return this$;
  }
  values() {
    const this$ = this;
    return map3((p) => p[1], this$);
  }
  forEach(f, thisArg) {
    const this$ = this;
    iterate((p) => {
      f(p[1], p[0], this$);
    }, this$);
  }
};
function Dictionary__TryFindIndex_2B595(this$, k) {
  const h = this$.comparer.GetHashCode(k) | 0;
  let matchValue;
  let outArg = defaultOf();
  matchValue = [tryGetValue(this$.hashMap, h, new FSharpRef(() => outArg, (v) => {
    outArg = v;
  })), outArg];
  if (matchValue[0]) {
    return [true, h, matchValue[1].findIndex((pair) => this$.comparer.Equals(k, pair[0]))];
  } else {
    return [false, h, -1];
  }
}
function Dictionary__TryFind_2B595(this$, k) {
  const matchValue = Dictionary__TryFindIndex_2B595(this$, k);
  let matchResult = void 0;
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      matchResult = 0;
    } else {
      matchResult = 1;
    }
  } else {
    matchResult = 1;
  }
  switch (matchResult) {
    case 0:
      return item(matchValue[2], getItemFromDict(this$.hashMap, matchValue[1]));
    default:
      return void 0;
  }
}
function Dictionary__Clear(this$) {
  this$.hashMap.clear();
}
function Dictionary__get_Count(this$) {
  let count = 0;
  let enumerator = getEnumerator(this$.hashMap.values());
  try {
    while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
      const pairs = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
      count = count + pairs.length | 0;
    }
  } finally {
    disposeSafe(enumerator);
  }
  return count | 0;
}
function Dictionary__get_Item_2B595(this$, k) {
  const matchValue = Dictionary__TryFind_2B595(this$, k);
  if (matchValue != null) {
    return value(matchValue)[1];
  } else {
    throw KeyNotFoundException_$ctor_Z721C83C5("The item was not found in collection");
  }
}
function Dictionary__set_Item_5BDDA1(this$, k, v) {
  const matchValue = Dictionary__TryFindIndex_2B595(this$, k);
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      setItem(getItemFromDict(this$.hashMap, matchValue[1]), matchValue[2], [k, v]);
    } else {
      void getItemFromDict(this$.hashMap, matchValue[1]).push([k, v]);
    }
  } else {
    this$.hashMap.set(matchValue[1], [[k, v]]);
  }
}
function Dictionary__Add_5BDDA1(this$, k, v) {
  const matchValue = Dictionary__TryFindIndex_2B595(this$, k);
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      throw ArgumentException_$ctor_Z721C83C5(format("An item with the same key has already been added. Key: {0}", k));
    } else {
      void getItemFromDict(this$.hashMap, matchValue[1]).push([k, v]);
    }
  } else {
    this$.hashMap.set(matchValue[1], [[k, v]]);
  }
}
function Dictionary__ContainsKey_2B595(this$, k) {
  const matchValue = Dictionary__TryFindIndex_2B595(this$, k);
  let matchResult = void 0;
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      matchResult = 0;
    } else {
      matchResult = 1;
    }
  } else {
    matchResult = 1;
  }
  switch (matchResult) {
    case 0:
      return true;
    default:
      return false;
  }
}
function Dictionary__Remove_2B595(this$, k) {
  const matchValue = Dictionary__TryFindIndex_2B595(this$, k);
  let matchResult = void 0;
  if (matchValue[0]) {
    if (matchValue[2] > -1) {
      matchResult = 0;
    } else {
      matchResult = 1;
    }
  } else {
    matchResult = 1;
  }
  switch (matchResult) {
    case 0: {
      getItemFromDict(this$.hashMap, matchValue[1]).splice(matchValue[2], 1);
      return true;
    }
    default:
      return false;
  }
}

// build/fable_modules/fable-library-js.5.13.0/Seq2.js
function distinct(xs, comparer) {
  return delay(() => {
    const hashSet = new HashSet([], comparer);
    return filter((x) => addToSet(x, hashSet), xs);
  });
}
function groupBy(projection, xs, comparer) {
  return delay(() => {
    const dict = new Dictionary([], comparer);
    const keys = [];
    const enumerator = getEnumerator(xs);
    try {
      while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
        const x = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
        const key = projection(x);
        let matchValue;
        let outArg = defaultOf();
        matchValue = [tryGetValue(dict, key, new FSharpRef(() => outArg, (v) => {
          outArg = v;
        })), outArg];
        if (matchValue[0]) {
          void matchValue[1].push(x);
        } else {
          addToDict(dict, key, [x]);
          void keys.push(key);
        }
      }
    } finally {
      disposeSafe(enumerator);
    }
    return map3((key_1) => [key_1, getItemFromDict(dict, key_1)], keys);
  });
}
function List_distinct(xs, comparer) {
  return toList(distinct(xs, comparer));
}
function List_groupBy(projection, xs, comparer) {
  return toList(map3((tupledArg) => [tupledArg[0], toList(tupledArg[1])], groupBy(projection, xs, comparer)));
}

// build/Trend.js
var shuffles = 1e4;
var seed = 20261231;
var everyOrderUpTo = 7;
var Tried = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Every", "Sampled"];
  }
};
function leftToChance(oneIn2, tried, hits) {
  if (tried.tag === 1) {
    return (hits + 1) * oneIn2 > tried.fields[0] + 1;
  } else {
    return hits * oneIn2 > tried.fields[0];
  }
}
function shareAsFar(tried, hits) {
  if (tried.tag === 1) {
    return (hits + 1) / (tried.fields[0] + 1);
  } else {
    return hits / tried.fields[0];
  }
}
function draws() {
  const state = new FSharpRef(seed);
  return (below) => {
    state.contents = state.contents * 16807 % 2147483647;
    return ~~Math.floor(state.contents / 2147483647 * below) | 0;
  };
}
function limits(oneIn2, together) {
  return ofArray(["One straight line through every match; it does not say when the move happened or why", toText(printf("A direction that more than 1 shuffled order in %d would match is not reported"))(oneIn2), "The chance test shuffles the match order, so opponents, venue and who was available are not accounted for", together === 1 ? toText(printf("The bar is for one measure of one subject; put to many, about 1 in %d clears it by chance"))(oneIn2) : toText(printf("%d measures of the same matches were checked together, and the bar is for all of them at once"))(together)]);
}
function lean(values, order) {
  const mid = (values.length - 1) / 2;
  let sum3 = 0;
  for (let i = 0; i <= values.length - 1; i++) {
    sum3 = sum3 + (i - mid) * item(item(i, order), values);
  }
  return sum3;
}
function spreadOf(n) {
  const mid = (n - 1) / 2;
  return sum2(initialize2(n, (i) => (i - mid) * (i - mid)), {
    GetZero: () => 0,
    Add: (x, y) => x + y
  });
}
function scaleOf(values) {
  const mean = sum(values, {
    GetZero: () => 0,
    Add: (x, y) => x + y
  }) / values.length;
  return Math.sqrt(spreadOf(values.length) * sumBy((v) => (v - mean) * (v - mean), values, {
    GetZero: () => 0,
    Add: (x_1, y_1) => x_1 + y_1
  }));
}
function inOwnSpread(scale, leaned) {
  if (scale === 0) {
    return 0;
  } else {
    return Math.abs(leaned) / scale;
  }
}
function asFar(measures) {
  const n = head(measures).length | 0;
  const played = initialize(n, (x) => x | 0, Int32Array);
  const scales = map4(scaleOf, measures);
  const seen = map22((values_1, scale) => inOwnSpread(scale, lean(values_1, played)), measures, scales);
  const order = initialize(n, (x_1) => x_1 | 0, Int32Array);
  const hits = new Int32Array(length(measures));
  const count = () => {
    const farthest = max2(map22((values_2, scale_1) => inOwnSpread(scale_1, lean(values_2, order)), measures, scales), {
      Compare: (x_2, y) => comparePrimitives(x_2, y) | 0
    });
    iterateIndexed2((k, own) => {
      if (farthest >= own - 1e-9) {
        setItem(hits, k, item(k, hits) + 1 | 0);
      }
    }, seen);
  };
  const swap = (a, b) => {
    const held = item(a, order) | 0;
    setItem(order, a, item(b, order) | 0);
    setItem(order, b, held | 0);
  };
  if (n <= everyOrderUpTo) {
    const every = (from) => {
      if (from >= n - 1) {
        count();
        return 1;
      } else {
        let tried = 0;
        for (let i = from; i <= n - 1; i++) {
          swap(from, i);
          tried = tried + every(from + 1) | 0;
          swap(from, i);
        }
        return tried | 0;
      }
    };
    const tried_1 = every(0) | 0;
    return [ofArray(hits), new Tried(
      /* Every */
      0,
      [tried_1]
    )];
  } else {
    const below = draws();
    for (let forLoopVar = 1; forLoopVar <= shuffles; forLoopVar++) {
      for (let i_1 = order.length - 1; i_1 >= 1; i_1--) {
        swap(i_1, below(i_1 + 1));
      }
      count();
    }
    return [ofArray(hits), new Tried(
      /* Sampled */
      1,
      [shuffles]
    )];
  }
}
function orders(measures) {
  return asFar(measures);
}

// build/fable_modules/Thoth.Json.10.5.1/Types.fs.js
var ErrorReason = class extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["BadPrimitive", "BadPrimitiveExtra", "BadType", "BadField", "BadPath", "TooSmallArray", "FailMessage", "BadOneOf"];
  }
};
var CaseStrategy = class _CaseStrategy extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["PascalCase", "CamelCase", "SnakeCase"];
  }
  static PascalCase = new _CaseStrategy(0, []);
  static CamelCase = new _CaseStrategy(1, []);
  static SnakeCase = new _CaseStrategy(2, []);
};
var Util_Cache$1 = class {
  constructor() {
    this.cache = /* @__PURE__ */ new Map([]);
  }
};
function Util_Cache$1_$ctor() {
  return new Util_Cache$1();
}
var Util_CachedEncoders = Util_Cache$1_$ctor();
var Util_CachedDecoders = Util_Cache$1_$ctor();

// build/fable_modules/fable-library-js.5.13.0/Int32.js
var NumberStyles = {
  // None: 0x00000000,
  // AllowLeadingWhite: 0x00000001,
  // AllowTrailingWhite: 0x00000002,
  // AllowLeadingSign: 0x00000004,
  // AllowTrailingSign: 0x00000008,
  // AllowParentheses: 0x00000010,
  // AllowDecimalPoint: 0x00000020,
  // AllowThousands: 0x00000040,
  // AllowExponent: 0x00000080,
  // AllowCurrencySymbol: 0x00000100,
  AllowHexSpecifier: 512
  // Integer = AllowLeadingWhite | AllowTrailingWhite | AllowLeadingSign,
  // HexNumber = AllowLeadingWhite | AllowTrailingWhite | AllowHexSpecifier,
  // Number = AllowLeadingWhite | AllowTrailingWhite | AllowLeadingSign |
  //          AllowTrailingSign | AllowDecimalPoint | AllowThousands,
  // Float = AllowLeadingWhite | AllowTrailingWhite | AllowLeadingSign |
  //         AllowDecimalPoint | AllowExponent,
  // Currency = AllowLeadingWhite | AllowTrailingWhite | AllowLeadingSign | AllowTrailingSign |
  //            AllowParentheses | AllowDecimalPoint | AllowThousands | AllowCurrencySymbol,
  // Any = AllowLeadingWhite | AllowTrailingWhite | AllowLeadingSign | AllowTrailingSign |
  //       AllowParentheses | AllowDecimalPoint | AllowThousands | AllowCurrencySymbol | AllowExponent,
};
function validResponse(regexMatch, radix) {
  const [
    /*all*/
    ,
    sign,
    prefix,
    digits
  ] = regexMatch;
  return {
    sign: sign || "",
    prefix: prefix || "",
    digits,
    radix
  };
}
function getRange(unsigned, bitsize) {
  switch (bitsize) {
    case 8:
      return unsigned ? [0, 255] : [-128, 127];
    case 16:
      return unsigned ? [0, 65535] : [-32768, 32767];
    case 32:
      return unsigned ? [0, 4294967295] : [-2147483648, 2147483647];
    default:
      throw new Exception("Invalid bit size.");
  }
}
function getInvalidDigits(radix) {
  switch (radix) {
    case 2:
      return /[^0-1]/;
    case 8:
      return /[^0-7]/;
    case 10:
      return /[^0-9]/;
    case 16:
      return /[^0-9a-fA-F]/;
    default:
      throw new Exception("Invalid Base.");
  }
}
function getRadix(prefix, style) {
  if (style & NumberStyles.AllowHexSpecifier) {
    return 16;
  } else {
    switch (prefix) {
      case "0b":
      case "0B":
        return 2;
      case "0o":
      case "0O":
        return 8;
      case "0x":
      case "0X":
        return 16;
      default:
        return 10;
    }
  }
}
function isValid(str, style, radix) {
  const integerRegex = /^\s*([\+\-])?(0[xXoObB])?([0-9a-fA-F]+)\s*$/;
  const res = integerRegex.exec(str.replace(/_/g, ""));
  if (res != null) {
    const [
      /*all*/
      ,
      /*sign*/
      ,
      prefix,
      digits
    ] = res;
    radix = radix || getRadix(prefix, style);
    const invalidDigits = getInvalidDigits(radix);
    if (!invalidDigits.test(digits)) {
      return validResponse(res, radix);
    }
  }
  return null;
}
function parse(str, style, unsigned, bitsize, radix) {
  const res = isValid(str, style, radix);
  if (res != null) {
    let v = Number.parseInt(res.sign + res.digits, res.radix);
    if (!Number.isNaN(v)) {
      const [umin, umax] = getRange(true, bitsize);
      if (!unsigned && res.radix !== 10 && v >= umin && v <= umax) {
        v = v << 32 - bitsize >> 32 - bitsize;
      }
      const [min3, max3] = getRange(unsigned, bitsize);
      if (v >= min3 && v <= max3) {
        return v;
      }
    }
  }
  throw new Exception(`The input string ${str} was not in a correct format.`);
}
function tryParse(str, style, unsigned, bitsize, defValue) {
  try {
    defValue.contents = parse(str, style, unsigned, bitsize);
    return true;
  } catch {
    return false;
  }
}

// build/fable_modules/Thoth.Json.10.5.1/Decode.fs.js
function Helpers_isUndefined(o) {
  return typeof o === "undefined";
}
function genericMsg(msg, value_1, newLine) {
  try {
    return "Expecting " + msg + " but instead got:" + (newLine ? "\n" : " ") + (JSON.stringify(value_1, null, 4) + "");
  } catch (matchValue) {
    return "Expecting " + msg + " but decoder failed. Couldn't report given value due to circular structure." + (newLine ? "\n" : " ");
  }
}
function errorToString(path, error) {
  const reason_1 = error.tag === 2 ? genericMsg(error.fields[0], error.fields[1], true) : error.tag === 1 ? genericMsg(error.fields[0], error.fields[1], false) + "\nReason: " + error.fields[2] : error.tag === 3 ? genericMsg(error.fields[0], error.fields[1], true) : error.tag === 4 ? genericMsg(error.fields[0], error.fields[1], true) + ("\nNode `" + error.fields[2] + "` is unknown.") : error.tag === 5 ? "Expecting " + error.fields[0] + ".\n" + (JSON.stringify(error.fields[1], null, 4) + "") : error.tag === 7 ? "The following errors were found:\n\n" + join("\n\n", error.fields[0]) : error.tag === 6 ? "The following `failure` occurred with the decoder: " + error.fields[0] : genericMsg(error.fields[0], error.fields[1], false);
  if (error.tag === 7) {
    return reason_1;
  } else {
    return "Error at: `" + path + "`\n" + reason_1;
  }
}
function fromValue(path, decoder, value_1) {
  const matchValue = decoder(path, value_1);
  if (matchValue.tag === 1) {
    const error = matchValue.fields[0];
    return new FSharpResult$2(
      /* Error */
      1,
      [errorToString(error[0], error[1])]
    );
  } else {
    return new FSharpResult$2(
      /* Ok */
      0,
      [matchValue.fields[0]]
    );
  }
}
function fromString(decoder, value_1) {
  try {
    return fromValue("$", decoder, JSON.parse(value_1));
  } catch (matchValue) {
    if (matchValue instanceof SyntaxError) {
      return new FSharpResult$2(
        /* Error */
        1,
        ["Given an invalid JSON: " + matchValue.message]
      );
    } else {
      throw matchValue;
    }
  }
}
function string(path, value_1) {
  if (typeof value_1 === "string") {
    return new FSharpResult$2(
      /* Ok */
      0,
      [value_1]
    );
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path, new ErrorReason(
        /* BadPrimitive */
        0,
        ["a string", value_1]
      )]]
    );
  }
}
var int = (path) => ((value_2) => {
  const path_1 = path;
  const value_3 = value_2;
  if (typeof value_3 === "number") {
    const value_1_1 = value_3;
    return isFinite(value_1_1) && Math.floor(value_1_1) === value_1_1 ? -2147483648 <= value_1_1 && value_1_1 <= 2147483647 ? new FSharpResult$2(
      /* Ok */
      0,
      [~~value_1_1]
    ) : new FSharpResult$2(
      /* Error */
      1,
      [[path_1, new ErrorReason(
        /* BadPrimitiveExtra */
        1,
        ["an int", value_1_1, "Value was either too large or too small for an int"]
      )]]
    ) : new FSharpResult$2(
      /* Error */
      1,
      [[path_1, new ErrorReason(
        /* BadPrimitiveExtra */
        1,
        ["an int", value_1_1, "Value is not an integral value"]
      )]]
    );
  } else if (typeof value_3 === "string") {
    let matchValue;
    let outArg = 0;
    matchValue = [tryParse(value_3, 511, false, 32, new FSharpRef(() => outArg | 0, (v) => {
      outArg = v | 0;
    })), outArg];
    return matchValue[0] ? new FSharpResult$2(
      /* Ok */
      0,
      [matchValue[1]]
    ) : new FSharpResult$2(
      /* Error */
      1,
      [[path_1, new ErrorReason(
        /* BadPrimitive */
        0,
        ["an int", value_3]
      )]]
    );
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path_1, new ErrorReason(
        /* BadPrimitive */
        0,
        ["an int", value_3]
      )]]
    );
  }
});
function bool(path, value_1) {
  if (typeof value_1 === "boolean") {
    return new FSharpResult$2(
      /* Ok */
      0,
      [value_1]
    );
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path, new ErrorReason(
        /* BadPrimitive */
        0,
        ["a boolean", value_1]
      )]]
    );
  }
}
function float(path, value_1) {
  if (typeof value_1 === "number") {
    return new FSharpResult$2(
      /* Ok */
      0,
      [value_1]
    );
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path, new ErrorReason(
        /* BadPrimitive */
        0,
        ["a float", value_1]
      )]]
    );
  }
}
function decodeMaybeNull(path, decoder, value_1) {
  if (Operators_IsNull(value_1)) {
    return new FSharpResult$2(
      /* Ok */
      0,
      [void 0]
    );
  } else {
    const matchValue = decoder(path, value_1);
    if (matchValue.tag === 1) {
      return new FSharpResult$2(
        /* Error */
        1,
        [matchValue.fields[0]]
      );
    } else {
      return new FSharpResult$2(
        /* Ok */
        0,
        [some2(matchValue.fields[0])]
      );
    }
  }
}
function optional(fieldName, decoder, path, value_1) {
  if (value_1 === null ? false : Object.getPrototypeOf(value_1 || false) === Object.prototype) {
    const fieldValue = value_1[fieldName];
    if (Helpers_isUndefined(fieldValue)) {
      return new FSharpResult$2(
        /* Ok */
        0,
        [void 0]
      );
    } else {
      return decodeMaybeNull(path + "." + fieldName, decoder, fieldValue);
    }
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path, new ErrorReason(
        /* BadType */
        2,
        ["an object", value_1]
      )]]
    );
  }
}
function badPathError(fieldNames, currentPath, value_1) {
  return new FSharpResult$2(
    /* Error */
    1,
    [[defaultArg(currentPath, join(".", cons("$", fieldNames))), new ErrorReason(
      /* BadPath */
      4,
      ["an object with path `" + join(".", fieldNames) + "`", value_1, defaultArg(tryLast(fieldNames), "")]
    )]]
  );
}
function optionalAt(fieldNames, decoder, firstPath, firstValue) {
  const _arg = fold3((tupledArg, field_1) => {
    const curPath = tupledArg[0];
    const curValue = tupledArg[1];
    const res = tupledArg[2];
    if (res == null) {
      if (Operators_IsNull(curValue)) {
        return [curPath, curValue, new FSharpResult$2(
          /* Ok */
          0,
          [void 0]
        )];
      } else if (curValue === null ? false : Object.getPrototypeOf(curValue || false) === Object.prototype) {
        return [curPath + "." + field_1, curValue[field_1], void 0];
      } else {
        return [curPath, curValue, new FSharpResult$2(
          /* Error */
          1,
          [[curPath, new ErrorReason(
            /* BadType */
            2,
            ["an object", curValue]
          )]]
        )];
      }
    } else {
      return [curPath, curValue, res];
    }
  }, [firstPath, firstValue, void 0], fieldNames);
  if (_arg[2] == null) {
    const lastValue = _arg[1];
    if (Helpers_isUndefined(lastValue)) {
      return new FSharpResult$2(
        /* Ok */
        0,
        [void 0]
      );
    } else {
      return decodeMaybeNull(_arg[0], decoder, lastValue);
    }
  } else {
    return _arg[2];
  }
}
function field(fieldName, decoder, path, value_1) {
  if (value_1 === null ? false : Object.getPrototypeOf(value_1 || false) === Object.prototype) {
    const fieldValue = value_1[fieldName];
    if (Helpers_isUndefined(fieldValue)) {
      return new FSharpResult$2(
        /* Error */
        1,
        [[path, new ErrorReason(
          /* BadField */
          3,
          ["an object with a field named `" + fieldName + "`", value_1]
        )]]
      );
    } else {
      return decoder(path + "." + fieldName, fieldValue);
    }
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path, new ErrorReason(
        /* BadType */
        2,
        ["an object", value_1]
      )]]
    );
  }
}
function at(fieldNames, decoder, firstPath, firstValue) {
  const _arg = fold3((tupledArg, field_1) => {
    const curPath = tupledArg[0];
    const curValue = tupledArg[1];
    const res = tupledArg[2];
    if (res == null) {
      if (Operators_IsNull(curValue)) {
        return [curPath, curValue, badPathError(fieldNames, curPath, firstValue)];
      } else if (curValue === null ? false : Object.getPrototypeOf(curValue || false) === Object.prototype) {
        const curValue_1 = curValue[field_1];
        if (Helpers_isUndefined(curValue_1)) {
          return [curPath, curValue_1, badPathError(fieldNames, void 0, firstValue)];
        } else {
          return [curPath + "." + field_1, curValue_1, void 0];
        }
      } else {
        return [curPath, curValue, new FSharpResult$2(
          /* Error */
          1,
          [[curPath, new ErrorReason(
            /* BadType */
            2,
            ["an object", curValue]
          )]]
        )];
      }
    } else {
      return [curPath, curValue, res];
    }
  }, [firstPath, firstValue, void 0], fieldNames);
  if (_arg[2] == null) {
    return decoder(_arg[0], _arg[1]);
  } else {
    return _arg[2];
  }
}
function list(decoder, path, value_1) {
  if (Array.isArray(value_1)) {
    let i = -1;
    return Result_Map(reverse2, fold((acc, value_2) => {
      i = i + 1 | 0;
      if (acc.tag === 0) {
        const matchValue = decoder(path + ".[" + int32ToString(i) + "]", value_2);
        if (matchValue.tag === 0) {
          return new FSharpResult$2(
            /* Ok */
            0,
            [cons(matchValue.fields[0], acc.fields[0])]
          );
        } else {
          return new FSharpResult$2(
            /* Error */
            1,
            [matchValue.fields[0]]
          );
        }
      } else {
        return acc;
      }
    }, new FSharpResult$2(
      /* Ok */
      0,
      [empty2()]
    ), value_1));
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [[path, new ErrorReason(
        /* BadPrimitive */
        0,
        ["a list", value_1]
      )]]
    );
  }
}
function oneOf(decoders, path, value_1) {
  const runner = (decoders_1_mut, errors_mut) => {
    runner:
      while (true) {
        const decoders_1 = decoders_1_mut, errors = errors_mut;
        if (isEmpty(decoders_1)) {
          return new FSharpResult$2(
            /* Error */
            1,
            [[path, new ErrorReason(
              /* BadOneOf */
              7,
              [errors]
            )]]
          );
        } else {
          const matchValue = fromValue(path, uncurry2(head(decoders_1)), value_1);
          if (matchValue.tag === 1) {
            decoders_1_mut = tail(decoders_1);
            errors_mut = append2(errors, singleton3(matchValue.fields[0]));
            continue runner;
          } else {
            return new FSharpResult$2(
              /* Ok */
              0,
              [matchValue.fields[0]]
            );
          }
        }
        break;
      }
  };
  return runner(decoders, empty2());
}
function succeed(output, _arg, _arg_1) {
  return new FSharpResult$2(
    /* Ok */
    0,
    [output]
  );
}
function fail(msg, path, _arg) {
  return new FSharpResult$2(
    /* Error */
    1,
    [[path, new ErrorReason(
      /* FailMessage */
      6,
      [msg]
    )]]
  );
}
function andThen(cb, decoder, path, value_1) {
  const matchValue = decoder(path, value_1);
  if (matchValue.tag === 0) {
    return cb(matchValue.fields[0], path, value_1);
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [matchValue.fields[0]]
    );
  }
}
function map5(ctor, d1, path, value_1) {
  const matchValue = d1(path, value_1);
  if (matchValue.tag === 1) {
    return new FSharpResult$2(
      /* Error */
      1,
      [matchValue.fields[0]]
    );
  } else {
    return new FSharpResult$2(
      /* Ok */
      0,
      [ctor(matchValue.fields[0])]
    );
  }
}
function unwrapWith(errors, path, decoder, value_1) {
  const matchValue = decoder(path, value_1);
  if (matchValue.tag === 1) {
    void errors.push(matchValue.fields[0]);
    return defaultOf();
  } else {
    return matchValue.fields[0];
  }
}
var Getters$1 = class {
  constructor(path, v) {
    let _this, _this_1;
    this.errors = [];
    this.required = (_this = this, {
      Field(fieldName, decoder) {
        return unwrapWith(_this.errors, path, (path_1, value_1) => field(fieldName, decoder, path_1, value_1), v);
      },
      At(fieldNames, decoder_2) {
        return unwrapWith(_this.errors, path, (firstPath, firstValue) => at(fieldNames, decoder_2, firstPath, firstValue), v);
      },
      Raw(decoder_4) {
        return unwrapWith(_this.errors, path, decoder_4, v);
      }
    });
    this.optional = (_this_1 = this, {
      Field(fieldName_1, decoder_5) {
        return unwrapWith(_this_1.errors, path, (path_2, value_2) => optional(fieldName_1, decoder_5, path_2, value_2), v);
      },
      At(fieldNames_1, decoder_7) {
        return unwrapWith(_this_1.errors, path, (firstPath_1, firstValue_1) => optionalAt(fieldNames_1, decoder_7, firstPath_1, firstValue_1), v);
      },
      Raw(decoder_9) {
        const matchValue = decoder_9(path, v);
        if (matchValue.tag === 1) {
          const reason = matchValue.fields[0][1];
          const error = matchValue.fields[0];
          let matchResult, v_2;
          switch (reason.tag) {
            case 3:
            case 4: {
              matchResult = 1;
              break;
            }
            case 5:
            case 6:
            case 7: {
              matchResult = 2;
              break;
            }
            case 1: {
              matchResult = 0;
              v_2 = reason.fields[1];
              break;
            }
            case 2: {
              matchResult = 0;
              v_2 = reason.fields[1];
              break;
            }
            default: {
              matchResult = 0;
              v_2 = reason.fields[1];
            }
          }
          switch (matchResult) {
            case 0:
              if (Operators_IsNull(v_2)) {
                return void 0;
              } else {
                void _this_1.errors.push(error);
                return defaultOf();
              }
            case 1:
              return void 0;
            default: {
              void _this_1.errors.push(error);
              return defaultOf();
            }
          }
        } else {
          return some2(matchValue.fields[0]);
        }
      }
    });
  }
  get Required() {
    const __ = this;
    return __.required;
  }
  get Optional() {
    const __ = this;
    return __.optional;
  }
};
function Getters$1_$ctor_4A51B60E(path, v) {
  return new Getters$1(path, v);
}
function Getters$1__get_Errors(__) {
  return toList(__.errors);
}
function object(builder, path, v) {
  const getters = Getters$1_$ctor_4A51B60E(path, v);
  const result = builder(getters);
  const matchValue = Getters$1__get_Errors(getters);
  if (!isEmpty(matchValue)) {
    const errors = matchValue;
    if (length(errors) > 1) {
      return new FSharpResult$2(
        /* Error */
        1,
        [[path, new ErrorReason(
          /* BadOneOf */
          7,
          [map4((tupledArg) => errorToString(tupledArg[0], tupledArg[1]), errors)]
        )]]
      );
    } else {
      return new FSharpResult$2(
        /* Error */
        1,
        [head(matchValue)]
      );
    }
  } else {
    return new FSharpResult$2(
      /* Ok */
      0,
      [result]
    );
  }
}

// build/fable_modules/Thoth.Json.10.5.1/Encode.fs.js
var nil = defaultOf();
function object2(values) {
  const o = {};
  const enumerator = getEnumerator(values);
  try {
    while (enumerator["System.Collections.IEnumerator.MoveNext"]()) {
      const forLoopVar = enumerator["System.Collections.Generic.IEnumerator`1.get_Current"]();
      o[forLoopVar[0]] = forLoopVar[1];
    }
  } finally {
    disposeSafe(enumerator);
  }
  return o;
}
function list2(values) {
  return Array.from(values);
}
function toString3(space, value2) {
  return JSON.stringify(value2, void 0, space);
}

// build/PlayerIntel.js
var Position = class _Position extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["Goalkeeper", "Defender", "Midfielder", "Forward"];
  }
  static Goalkeeper = new _Position(0, []);
  static Defender = new _Position(1, []);
  static Midfielder = new _Position(2, []);
  static Forward = new _Position(3, []);
};
var MatchKind = class _MatchKind extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["League", "Cup", "Playoff", "Preseason", "Friendly", "Unmarked"];
  }
  static League = new _MatchKind(0, []);
  static Cup = new _MatchKind(1, []);
  static Playoff = new _MatchKind(2, []);
  static Preseason = new _MatchKind(3, []);
  static Friendly = new _MatchKind(4, []);
  static Unmarked = new _MatchKind(5, []);
};
var Row = class extends Record {
  constructor(Event$, Day, Competition, Kind2, ReadAt, Minutes, Started, Position2, Shots, OnTarget, Xg, Goals, Assists, Passes, Tackles, Interceptions, DuelsWon, DuelsLost, Yellow, Red, OpponentPoints, SendingOff) {
    super();
    this.Event = Event$ | 0;
    this.Day = Day;
    this.Competition = Competition;
    this.Kind = Kind2;
    this.ReadAt = ReadAt;
    this.Minutes = Minutes;
    this.Started = Started;
    this.Position = Position2;
    this.Shots = Shots;
    this.OnTarget = OnTarget;
    this.Xg = Xg;
    this.Goals = Goals;
    this.Assists = Assists;
    this.Passes = Passes;
    this.Tackles = Tackles;
    this.Interceptions = Interceptions;
    this.DuelsWon = DuelsWon;
    this.DuelsLost = DuelsLost;
    this.Yellow = Yellow;
    this.Red = Red;
    this.OpponentPoints = OpponentPoints;
    this.SendingOff = SendingOff;
  }
};
var Shot = class extends Record {
  constructor(OfEvent, Minute, Added, Worth, Target, Scored) {
    super();
    this.OfEvent = OfEvent | 0;
    this.Minute = Minute | 0;
    this.Added = Added | 0;
    this.Worth = Worth;
    this.Target = Target;
    this.Scored = Scored;
  }
};
var Input = class extends Record {
  constructor(Player, Rows, League, Others, Shots, Context) {
    super();
    this.Player = Player;
    this.Rows = Rows;
    this.League = League;
    this.Others = Others;
    this.Shots = Shots;
    this.Context = Context;
  }
};
var Analysis = class _Analysis extends Union {
  constructor(tag, fields) {
    super();
    this.tag = tag;
    this.fields = fields;
  }
  cases() {
    return ["LastFive", "Direction", "Against", "InOneMatch"];
  }
  static LastFive = new _Analysis(0, []);
  static Direction = new _Analysis(1, []);
  static Against = new _Analysis(2, []);
  static InOneMatch = new _Analysis(3, []);
};
var Entry = class extends Record {
  constructor(Analysis2, Figure2, Outcome2, Matches, LastMatch, Lacking) {
    super();
    this.Analysis = Analysis2;
    this.Figure = Figure2;
    this.Outcome = Outcome2;
    this.Matches = Matches | 0;
    this.LastMatch = LastMatch;
    this.Lacking = Lacking;
  }
};
var Read = class extends Record {
  constructor(Entries, LeftOut) {
    super();
    this.Entries = Entries;
    this.LeftOut = LeftOut;
  }
};
var latest = 5;
var oneIn = 60;
var arrangements = 2e4;
var enoughToCompare = 450;
var fewestOthers = 10;
var alike = 0.25;
var enoughMinutes = 90;
var changeMethod = new Method("the last five matches against the ones before", 1, 9);
var directionMethod = new Method("the direction across the matches", 1, 5);
var againstMethod = new Method("against the same position in the same league", 1, 5);
var matchMethod = new Method("one match, read off its row", 1, 1);
var kinds = ofArray([["epl", MatchKind.League], ["mls", MatchKind.League], ["eflchamp", MatchKind.League], ["laliga", MatchKind.League], ["seriea", MatchKind.League], ["bundesliga", MatchKind.League], ["ligue1", MatchKind.League], ["eflcup", MatchKind.Cup], ["ucl", MatchKind.Cup], ["europa", MatchKind.Cup], ["conference", MatchKind.Cup]]);
function kindOfCompetition(competition) {
  let option_1;
  return defaultArg((option_1 = tryFind((tupledArg) => tupledArg[0] === competition, kinds), option_1 != null ? option_1[1] : void 0), MatchKind.Unmarked);
}
function thousands(n) {
  if (n < 1e3) {
    return int32ToString(n);
  } else if (n < 1e6) {
    const arg = ~~(n / 1e3) | 0;
    const arg_1 = n % 1e3 | 0;
    return toText(printf("%d,%03d"))(arg)(arg_1);
  } else {
    const arg_2 = ~~(n / 1e6) | 0;
    const arg_3 = ~~(n / 1e3) % 1e3 | 0;
    const arg_4 = n % 1e3 | 0;
    return toText(printf("%d,%03d,%03d"))(arg_2)(arg_3)(arg_4);
  }
}
function whole2(v) {
  return thousands(~~round(v));
}
function some3(n, one, many) {
  const arg = thousands(n);
  const arg_1 = n === 1 ? one : many;
  return toText(printf("%s %s"))(arg)(arg_1);
}
function tenth(v) {
  return toText(printf("%.1f"))(v);
}
function hundredth(v) {
  return toText(printf("%.2f"))(v);
}
function dayOf(r) {
  if (r.Day.length >= 10) {
    return substring(r.Day, 0, 10);
  } else {
    return r.Day;
  }
}
function word(p) {
  switch (p.tag) {
    case 1:
      return "defender";
    case 2:
      return "midfielder";
    case 3:
      return "forward";
    default:
      return "goalkeeper";
  }
}
function words(p) {
  return word(p) + "s";
}
function lineOf(p) {
  switch (p.tag) {
    case 1:
      return 1;
    case 2:
      return 2;
    case 3:
      return 3;
    default:
      return 0;
  }
}
var Figure = class extends Record {
  constructor(Key, Name, Up, Down, Rate, Parts, Value, Tell) {
    super();
    this.Key = Key;
    this.Name = Name;
    this.Up = Up;
    this.Down = Down;
    this.Rate = Rate;
    this.Parts = Parts;
    this.Value = Value;
    this.Tell = Tell;
  }
};
function per90(key, name, rate, tally, count) {
  return new Figure(key, name + " per 90 minutes", "rose", "fell", true, (r) => {
    const matchValue = r.Minutes;
    const matchValue_1 = count(r);
    let matchResult, minutes, value2;
    if (matchValue != null) {
      if (matchValue_1 != null) {
        matchResult = 0;
        minutes = matchValue;
        value2 = matchValue_1;
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0:
        return [value2, minutes];
      default:
        return void 0;
    }
  }, (top, bottom) => 90 * top / bottom, (top_1, bottom_1) => {
    const arg = rate(90 * top_1 / bottom_1);
    const arg_2 = tally(top_1);
    const arg_3 = whole2(bottom_1);
    return toText(printf("%s %s per 90 minutes (%s in %s minutes)"))(arg)(name)(arg_2)(arg_3);
  });
}
var figures = ofArray([new Figure("minutes", "minutes a match", "rose", "fell", false, (r) => {
  const option_1 = r.Minutes;
  return option_1 != null ? [option_1, 1] : void 0;
}, (top, bottom) => top / bottom, (top_1, bottom_1) => {
  const arg = top_1 / bottom_1;
  const arg_1 = whole2(top_1);
  const arg_2 = some3(~~bottom_1, "match", "matches");
  return toText(printf("%.0f minutes a match (%s in %s)"))(arg)(arg_1)(arg_2);
}), new Figure("start", "share of matches started", "rose", "fell", false, (r_1) => {
  const option_3 = r_1.Started;
  return option_3 != null ? [option_3 ? 1 : 0, 1] : void 0;
}, (top_2, bottom_2) => top_2 / bottom_2, (top_3, bottom_3) => {
  const arg_3 = whole2(top_3);
  const arg_4 = some3(~~bottom_3, "match", "matches");
  return toText(printf("%s of %s started"))(arg_3)(arg_4);
}), new Figure("position", "position", "moved forward", "moved back", false, (r_2) => {
  const option_5 = r_2.Position;
  return option_5 != null ? [lineOf(option_5), 1] : void 0;
}, (top_4, bottom_4) => top_4 / bottom_4, (top_5, bottom_5) => {
  const arg_5 = top_5 / bottom_5;
  const arg_6 = some3(~~bottom_5, "match", "matches");
  return toText(printf("an average place of %.1f on a line where defence is 1, midfield 2 and attack 3 (%s)"))(arg_5)(arg_6);
}), per90("shot", "shots", tenth, whole2, (r_3) => r_3.Shots), per90("on_target", "shots on target", tenth, whole2, (r_4) => r_4.OnTarget), per90("xg", "expected goals", hundredth, hundredth, (r_5) => r_5.Xg), per90("goal", "goals", hundredth, whole2, (r_6) => r_6.Goals), per90("assist", "assists", hundredth, whole2, (r_7) => r_7.Assists), per90("pass", "passes", tenth, whole2, (r_8) => r_8.Passes), per90("tackle", "tackles", tenth, whole2, (r_9) => r_9.Tackles), per90("interception", "interceptions", tenth, whole2, (r_10) => r_10.Interceptions), per90("card", "cards", hundredth, whole2, (r_11) => {
  const matchValue = r_11.Yellow;
  const matchValue_1 = r_11.Red;
  let matchResult, red, yellow;
  if (matchValue != null) {
    if (matchValue_1 != null) {
      matchResult = 0;
      red = matchValue_1;
      yellow = matchValue;
    } else {
      matchResult = 1;
    }
  } else {
    matchResult = 1;
  }
  switch (matchResult) {
    case 0:
      return yellow + red;
    default:
      return void 0;
  }
}), new Figure("duel", "share of duels won", "rose", "fell", true, (r_12) => {
  const matchValue_3 = r_12.DuelsWon;
  const matchValue_4 = r_12.DuelsLost;
  let matchResult_1, lost, won;
  if (matchValue_3 != null) {
    if (matchValue_4 != null) {
      matchResult_1 = 0;
      lost = matchValue_4;
      won = matchValue_3;
    } else {
      matchResult_1 = 1;
    }
  } else {
    matchResult_1 = 1;
  }
  switch (matchResult_1) {
    case 0:
      return [won, won + lost];
    default:
      return void 0;
  }
}, (top_6, bottom_6) => top_6 / bottom_6, (top_7, bottom_7) => {
  const arg_7 = 100 * top_7 / bottom_7;
  const arg_8 = whole2(top_7);
  const arg_9 = whole2(bottom_7);
  return toText(printf("%.0f%% of duels won (%s of %s)"))(arg_7)(arg_8)(arg_9);
})]);
var figureKeys = map4((f) => f.Key, figures);
function sumsOf(figure, rows) {
  return fold3((tupledArg, r) => {
    const top = tupledArg[0];
    const bottom = tupledArg[1];
    const recorded = tupledArg[2] | 0;
    const matchValue = figure.Parts(r);
    if (matchValue == null) {
      return [top, bottom, recorded];
    } else {
      return [top + matchValue[0], bottom + matchValue[1], recorded + 1];
    }
  }, [0, 0, 0], rows);
}
function excessOf(figure, rows) {
  const parts = map((r) => defaultArg(figure.Parts(r), [0, 0]), rows);
  const top = sumBy((tuple) => tuple[0], parts, {
    GetZero: () => 0,
    Add: (x, y) => x + y
  });
  const bottom = sumBy((tuple_1) => tuple_1[1], parts, {
    GetZero: () => 0,
    Add: (x_1, y_1) => x_1 + y_1
  });
  const rate = bottom === 0 ? 0 : top / bottom;
  return map((tupledArg) => tupledArg[0] - rate * tupledArg[1], parts, Float64Array);
}
function varies(values) {
  return values.some((v) => Math.abs(v - item(0, values)) > 1e-9);
}
function sourceOf(field2, r) {
  return new SourceRef("bsd", toText(printf("bsd_player_match, event %d"))(r.Event), field2, r.ReadAt);
}
function told(figure, r) {
  let tupledArg, top, arg_1, arg_2, arg_3;
  const option_1 = figure.Parts(r);
  if (option_1 != null) {
    return tupledArg = option_1, top = tupledArg[0], new Datum(
      /* Reported */
      0,
      [(arg_1 = top.toString(), arg_2 = tupledArg[1].toString(), arg_3 = dayOf(r), toText(printf("%s: %s over %s on %s"))(figure.Key)(arg_1)(arg_2)(arg_3)), top, sourceOf(figure.Key, r)]
    );
  } else {
    return void 0;
  }
}
function worked(statement, value2, how, under) {
  if (isEmpty(under)) {
    return void 0;
  } else {
    return new Datum(
      /* Computed */
      1,
      [statement, value2, how, head(under), tail(under)]
    );
  }
}
function countsFor(r) {
  const matchValue = r.Kind;
  switch (matchValue.tag) {
    case 3:
    case 4:
    case 5:
      return false;
    default:
      return true;
  }
}
function lastDay(rows) {
  const option_1 = tryLast(rows);
  if (option_1 != null) {
    return dayOf(option_1);
  } else {
    return void 0;
  }
}
function counted(rows) {
  const friendly = filter2((r) => {
    if (equals(r.Kind, MatchKind.Preseason)) {
      return true;
    } else {
      return equals(r.Kind, MatchKind.Friendly);
    }
  }, rows);
  const unmarked = filter2((r_1) => equals(r_1.Kind, MatchKind.Unmarked), rows);
  return [sortBy((r_3) => [r_3.Day, r_3.Event], filter2(countsFor, rows), {
    Compare: (x, y) => compareArrays(x, y) | 0
  }), toList(delay(() => {
    let arg;
    return append(!isEmpty(friendly) ? singleton2((arg = some3(length(friendly), "preseason or friendly match", "preseason or friendly matches"), toText(printf("%s left out: only league, cup and playoff matches count"))(arg))) : empty(), delay(() => {
      let arg_1, arg_2;
      return !isEmpty(unmarked) ? singleton2((arg_1 = some3(length(unmarked), "match", "matches"), arg_2 = join(", ", map4((r_4) => toText(printf("event %d"))(r_4.Event), unmarked)), toText(printf("%s with no competition marked left out, not guessed: %s"))(arg_1)(arg_2))) : empty();
    }));
  }))];
}
function waysToChoose(from, take2) {
  const fewer = min(take2, from - take2) | 0;
  let ways = 1;
  let within = true;
  for (let i = 1; i <= fewer; i++) {
    if (within) {
      ways = ways * (from - fewer + i) / i;
      if (ways > arrangements) {
        within = false;
      }
    }
  }
  if (within) {
    return ~~round(ways);
  } else {
    return void 0;
  }
}
function chosenAsFar(values, chosen) {
  const total = item(0, values).length | 0;
  const take2 = chosen.length | 0;
  const means = map((figure) => sum(figure, {
    GetZero: () => 0,
    Add: (x, y) => x + y
  }) / total, values, Float64Array);
  const scales = map2((figure_1, mean) => {
    const spread = sumBy((v) => (v - mean) * (v - mean), figure_1, {
      GetZero: () => 0,
      Add: (x_1, y_1) => x_1 + y_1
    });
    return Math.sqrt(take2 * (total - take2) / (total * (total - 1)) * spread);
  }, values, means, Float64Array);
  const far = (k, picked) => {
    if (item(k, scales) === 0) {
      return 0;
    } else {
      let sum3 = 0;
      for (let i = 0; i <= take2 - 1; i++) {
        sum3 = sum3 + item(item(i, picked), item(k, values));
      }
      return Math.abs(sum3 - take2 * item(k, means)) / item(k, scales);
    }
  };
  const seen = initialize(values.length, (k_1) => far(k_1, chosen), Float64Array);
  const hits = new Int32Array(values.length);
  const each = new Float64Array(values.length);
  const count = (picked_1) => {
    let farthest = 0;
    for (let k_2 = 0; k_2 <= values.length - 1; k_2++) {
      setItem(each, k_2, far(k_2, picked_1));
      if (item(k_2, each) > farthest) {
        farthest = item(k_2, each);
      }
    }
    for (let k_3 = 0; k_3 <= values.length - 1; k_3++) {
      if (farthest >= item(k_3, seen) - 1e-9) {
        setItem(hits, k_3, item(k_3, hits) + 1 | 0);
      }
    }
  };
  const matchValue = waysToChoose(total, take2);
  if (matchValue == null) {
    const below = draws();
    const places = initialize(total, (x_3) => x_3 | 0, Int32Array);
    const picked_3 = new Int32Array(take2);
    for (let forLoopVar = 1; forLoopVar <= arrangements; forLoopVar++) {
      for (let t = 0; t <= take2 - 1; t++) {
        const j_1 = t + below(total - t) | 0;
        const held = item(t, places) | 0;
        setItem(places, t, item(j_1, places) | 0);
        setItem(places, j_1, held | 0);
        setItem(picked_3, t, item(t, places) | 0);
      }
      count(picked_3);
    }
    return [hits, new Tried(
      /* Sampled */
      1,
      [arrangements]
    )];
  } else {
    const ways = matchValue | 0;
    const picked_2 = initialize(take2, (x_2) => x_2 | 0, Int32Array);
    let more = true;
    while (more) {
      count(picked_2);
      let i_1 = take2 - 1;
      while (i_1 >= 0 && item(i_1, picked_2) === total - take2 + i_1) {
        i_1 = i_1 - 1 | 0;
      }
      if (i_1 < 0) {
        more = false;
      } else {
        setItem(picked_2, i_1, item(i_1, picked_2) + 1 | 0);
        for (let j = i_1 + 1; j <= take2 - 1; j++) {
          setItem(picked_2, j, item(j - 1, picked_2) + 1 | 0);
        }
      }
    }
    return [hits, new Tried(
      /* Every */
      0,
      [ways]
    )];
  }
}
function anyOf(together) {
  if (together === 1) {
    return "the figure";
  } else {
    return toText(printf("one of the %d figures"))(together);
  }
}
function chanceWords(tried, ways, hits, together) {
  if (tried.tag === 1) {
    const arg_6 = thousands(tried.fields[0]);
    let arg_8;
    switch (hits) {
      case 0: {
        const arg_9 = anyOf(together);
        arg_8 = toText(printf("none moves %s as far"))(arg_9);
        break;
      }
      case 1: {
        const arg_10 = anyOf(together);
        arg_8 = toText(printf("1 moves %s as far"))(arg_10);
        break;
      }
      default: {
        const arg_11 = thousands(hits);
        const arg_12 = anyOf(together);
        arg_8 = toText(printf("%s move %s as far"))(arg_11)(arg_12);
      }
    }
    return toText(printf("Of %s %s, drawn from a fixed start, %s"))(arg_6)(ways)(arg_8);
  } else {
    const arg = thousands(tried.fields[0]);
    let arg_2;
    if (hits <= 1) {
      const arg_3 = anyOf(together);
      arg_2 = toText(printf("only the one that happened moves %s as far"))(arg_3);
    } else {
      const arg_4 = thousands(hits);
      const arg_5 = anyOf(together);
      arg_2 = toText(printf("%s move %s as far, the one that happened among them"))(arg_4)(arg_5);
    }
    return toText(printf("Of all %s %s, %s"))(arg)(ways)(arg_2);
  }
}
function togetherNote(together) {
  if (together === 1) {
    return "1 figure was checked";
  } else {
    return toText(printf("%d figures of the same matches were checked together, and the bar is for all of them at once"))(together);
  }
}
var squadOnly = "A match the player was not in the squad for has no row, so it is not one of the matches counted";
function unrecordedNote(recorded, n) {
  return toList(delay(() => {
    let arg;
    return recorded < n ? singleton2((arg = n - recorded | 0, toText(printf("Not recorded in %d of the %d matches; those are left out of this figure"))(arg)(n))) : empty();
  }));
}
var opponents = "the opponents in those matches were weaker or stronger";
var role = "a different position on the pitch";
var sentOff = "a sending-off changed one of the matches";
var fewMinutes = "too few minutes to go on";
var teamStrength = "the team's strength rather than the player's own play";
function untested(explanation) {
  return new Alternative(explanation, Test.Untested);
}
function othersFor(figure) {
  const all = toList(delay(() => append(singleton2(opponents), delay(() => append(figure.Key !== "position" ? singleton2(role) : empty(), delay(() => append(singleton2(sentOff), delay(() => figure.Rate ? singleton2(fewMinutes) : empty()))))))));
  return [untested(head(all)), map4(untested, tail(all))];
}
var Side = class extends Record {
  constructor(Of, Called) {
    super();
    this.Of = Of;
    this.Called = Called;
  }
};
function mainPosition(rows) {
  const option_1 = tryHead2(sortByDescending((tuple_2) => tuple_2[1], map4((tupledArg) => [tupledArg[0], sumBy2((tuple_1) => tuple_1[1], tupledArg[1], {
    GetZero: () => 0,
    Add: (x_1, y_1) => x_1 + y_1
  })], List_groupBy((tuple) => tuple[0], choose3((r) => {
    const matchValue = r.Position;
    const matchValue_1 = r.Minutes;
    let matchResult, minutes_1, position_1;
    if (matchValue != null) {
      if (matchValue_1 != null) {
        if (matchValue_1 > 0) {
          matchResult = 0;
          minutes_1 = matchValue_1;
          position_1 = matchValue;
        } else {
          matchResult = 1;
        }
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0:
        return [position_1, minutes_1];
      default:
        return void 0;
    }
  }, rows), {
    Equals: equals,
    GetHashCode: (x) => safeHash(x) | 0
  })), {
    Compare: (x_2, y_2) => comparePrimitives(x_2, y_2) | 0
  }));
  if (option_1 != null) {
    return option_1[0];
  } else {
    return void 0;
  }
}
function opponentsTest(context, near, far) {
  let arg_2, arg_4;
  if (context != null) {
    const from = context;
    const pointsOf = (side) => choose3((r) => {
      let points, arg;
      const option_1 = r.OpponentPoints;
      if (option_1 != null) {
        return points = option_1, new Datum(
          /* Reported */
          0,
          [(arg = dayOf(r), toText(printf("The opponent on %s took %.2f points a match"))(arg)(points)), points, new SourceRef(from.Provider, from.From, "points a match", from.FetchedAt)]
        );
      } else {
        return void 0;
      }
    }, side.Of);
    const nearTold = pointsOf(near);
    const farTold = pointsOf(far);
    const matchValue_2 = append2(nearTold, farTold);
    let matchResult, first_1, rest_1;
    if (!isEmpty(matchValue_2)) {
      if (length(nearTold) === length(near.Of) && length(farTold) === length(far.Of) && !isEmpty(nearTold) && !isEmpty(farTold)) {
        matchResult = 0;
        first_1 = head(matchValue_2);
        rest_1 = tail(matchValue_2);
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0: {
        const mean = (under) => sumBy2(valueOf, under, {
          GetZero: () => 0,
          Add: (x, y) => x + y
        }) / length(under);
        const gap = mean(nearTold) - mean(farTold);
        const fact = new Datum(
          /* Computed */
          1,
          [(arg_2 = mean(nearTold), arg_4 = mean(farTold), toText(printf("The opponents took %.2f points a match in %s and %.2f in %s"))(arg_2)(near.Called)(arg_4)(far.Called)), gap, "mean of the opponents' points a match on each side", first_1, rest_1]
        );
        if (Math.abs(gap) < alike) {
          return new Test(
            /* RuledOut */
            1,
            [fact]
          );
        } else {
          return new Test(
            /* StillPossible */
            2,
            [fact]
          );
        }
      }
      default:
        return Test.Untested;
    }
  } else {
    return Test.Untested;
  }
}
function roleTest(near, far) {
  let arg_3, arg_6, arg_8;
  const under = choose3((r) => {
    let arg_1, arg_2;
    const matchValue = r.Position;
    const matchValue_1 = r.Minutes;
    let matchResult, minutes_1, position_1;
    if (matchValue != null) {
      if (matchValue_1 != null) {
        if (matchValue_1 > 0) {
          matchResult = 0;
          minutes_1 = matchValue_1;
          position_1 = matchValue;
        } else {
          matchResult = 1;
        }
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0:
        return new Datum(
          /* Reported */
          0,
          [(arg_1 = word(position_1), arg_2 = dayOf(r), toText(printf("%.0f minutes as a %s on %s"))(minutes_1)(arg_1)(arg_2)), minutes_1, sourceOf("position", r)]
        );
      default:
        return void 0;
    }
  }, append2(near.Of, far.Of));
  const matchValue_3 = mainPosition(near.Of);
  const matchValue_4 = mainPosition(far.Of);
  let matchResult_1, first_1, here_1, rest_1, there_1, first_2, here_2, rest_2, there_2;
  if (matchValue_3 != null) {
    if (matchValue_4 != null) {
      if (!isEmpty(under)) {
        if (equals(matchValue_3, matchValue_4)) {
          matchResult_1 = 0;
          first_1 = head(under);
          here_1 = matchValue_3;
          rest_1 = tail(under);
          there_1 = matchValue_4;
        } else {
          matchResult_1 = 1;
          first_2 = head(under);
          here_2 = matchValue_3;
          rest_2 = tail(under);
          there_2 = matchValue_4;
        }
      } else {
        matchResult_1 = 2;
      }
    } else {
      matchResult_1 = 2;
    }
  } else {
    matchResult_1 = 2;
  }
  switch (matchResult_1) {
    case 0:
      return new Test(
        /* RuledOut */
        1,
        [new Datum(
          /* Computed */
          1,
          [(arg_3 = word(here_1), toText(printf("Most minutes were played as a %s in %s and in %s"))(arg_3)(near.Called)(far.Called)), lineOf(here_1), "the position with the most minutes on each side", first_1, rest_1]
        )]
      );
    case 1:
      return new Test(
        /* StillPossible */
        2,
        [new Datum(
          /* Computed */
          1,
          [(arg_6 = word(here_2), arg_8 = word(there_2), toText(printf("Most minutes were played as a %s in %s and as a %s in %s"))(arg_6)(near.Called)(arg_8)(far.Called)), lineOf(here_2) - lineOf(there_2), "the position with the most minutes on each side", first_2, rest_2]
        )]
      );
    default:
      return Test.Untested;
  }
}
function sentOffTest(context, near, far) {
  let arg_6, arg_2, arg_3, arg_4;
  const rows = append2(near.Of, far.Of);
  const answers = map4((r_1) => {
    let r, matchValue, matchValue_1, red_1, from, sent;
    return [r_1, (r = r_1, matchValue = r.Red, matchValue_1 = r.SendingOff, matchValue != null ? matchValue > 0 ? (red_1 = matchValue, [true, sourceOf("red", r)]) : matchValue_1 != null ? context != null ? (from = context, sent = matchValue_1, [sent, new SourceRef(from.Provider, from.From, "sending-off", from.FetchedAt)]) : void 0 : void 0 : matchValue_1 != null ? context != null ? (from = context, sent = matchValue_1, [sent, new SourceRef(from.Provider, from.From, "sending-off", from.FetchedAt)]) : void 0 : void 0)];
  }, rows);
  const say = (r_2, sent_1, from_1) => {
    let arg, arg_1;
    return new Datum(
      /* Reported */
      0,
      [(arg = sent_1 ? "A player was sent off" : "No player was sent off", arg_1 = dayOf(r_2), toText(printf("%s in the match of %s"))(arg)(arg_1)), sent_1 ? 1 : 0, from_1]
    );
  };
  const sent_2 = choose3((tupledArg) => {
    const r_3 = tupledArg[0];
    const answer2 = tupledArg[1];
    let matchResult, from_2;
    if (answer2 != null) {
      if (answer2[0]) {
        matchResult = 0;
        from_2 = answer2[1];
      } else {
        matchResult = 1;
      }
    } else {
      matchResult = 1;
    }
    switch (matchResult) {
      case 0:
        return [r_3, say(r_3, true, from_2)];
      default:
        return void 0;
    }
  }, answers);
  if (isEmpty(sent_2)) {
    const clear2 = choose3((tupledArg_1) => {
      const answer_1 = tupledArg_1[1];
      let matchResult_1, from_3;
      if (answer_1 != null) {
        if (answer_1[0]) {
          matchResult_1 = 1;
        } else {
          matchResult_1 = 0;
          from_3 = answer_1[1];
        }
      } else {
        matchResult_1 = 1;
      }
      switch (matchResult_1) {
        case 0:
          return say(tupledArg_1[0], false, from_3);
        default:
          return void 0;
      }
    }, answers);
    let matchResult_2, first_2, rest_2;
    if (!isEmpty(clear2)) {
      if (length(clear2) === length(rows)) {
        matchResult_2 = 0;
        first_2 = head(clear2);
        rest_2 = tail(clear2);
      } else {
        matchResult_2 = 1;
      }
    } else {
      matchResult_2 = 1;
    }
    switch (matchResult_2) {
      case 0:
        return new Test(
          /* RuledOut */
          1,
          [new Datum(
            /* Computed */
            1,
            [(arg_6 = length(rows) | 0, toText(printf("No player was sent off in any of the %d matches"))(arg_6)), 0, "the matches with a sending-off, counted", first_2, rest_2]
          )]
        );
      default:
        return Test.Untested;
    }
  } else {
    return new Test(
      /* StillPossible */
      2,
      [new Datum(
        /* Computed */
        1,
        [(arg_2 = length(sent_2) | 0, arg_3 = length(rows) | 0, arg_4 = join(", ", map4((arg_5) => dayOf(arg_5[0]), sent_2)), toText(printf("A player was sent off in %d of the %d matches: %s"))(arg_2)(arg_3)(arg_4)), length(sent_2), "the matches with a sending-off, counted", head(sent_2)[1], map4((tuple_1) => tuple_1[1], tail(sent_2))]
      )]
    );
  }
}
function minutesTest(near, far) {
  let arg_2, arg_4;
  const playedIn = (side) => choose3((r) => {
    let minutes, arg_1;
    const option_1 = r.Minutes;
    if (option_1 != null) {
      return minutes = option_1, new Datum(
        /* Reported */
        0,
        [(arg_1 = dayOf(r), toText(printf("%.0f minutes on %s"))(minutes)(arg_1)), minutes, sourceOf("minutes", r)]
      );
    } else {
      return void 0;
    }
  }, side.Of);
  const nearTold = playedIn(near);
  const farTold = playedIn(far);
  const matchValue_2 = append2(nearTold, farTold);
  if (isEmpty(matchValue_2)) {
    return Test.Untested;
  } else {
    const nearSum = sumBy2(valueOf, nearTold, {
      GetZero: () => 0,
      Add: (x, y) => x + y
    });
    const farSum = sumBy2(valueOf, farTold, {
      GetZero: () => 0,
      Add: (x_1, y_1) => x_1 + y_1
    });
    const fact = new Datum(
      /* Computed */
      1,
      [(arg_2 = whole2(nearSum), arg_4 = whole2(farSum), toText(printf("%s minutes were played in %s and %s in %s"))(arg_2)(near.Called)(arg_4)(far.Called)), min(nearSum, farSum), "minutes summed over the matches on each side", head(matchValue_2), tail(matchValue_2)]
    );
    if (nearSum >= enoughMinutes && farSum >= enoughMinutes) {
      return new Test(
        /* RuledOut */
        1,
        [fact]
      );
    } else {
      return new Test(
        /* StillPossible */
        2,
        [fact]
      );
    }
  }
}
function weighed(context, near, far, outcome) {
  let f_3, f_2, f_1;
  if (outcome.tag === 0) {
    return new Outcome(
      /* Found */
      0,
      [(f_3 = (f_2 = (f_1 = testAlternative(opponents, opponentsTest(context, near, far), outcome.fields[0]), testAlternative(role, roleTest(near, far), f_1)), testAlternative(sentOff, sentOffTest(context, near, far), f_2)), testAlternative(fewMinutes, minutesTest(near, far), f_3))]
    );
  } else {
    return outcome;
  }
}
function entry(analysis, figure, matches, last, lacking, outcome) {
  return new Entry(analysis, figure.Key, outcome, matches, last, lacking);
}
function lastFive(input, rows) {
  let arg_1;
  const n = length(rows) | 0;
  const last = lastDay(rows);
  const need = changeMethod.Needs | 0;
  if (n < need) {
    return map4((f) => entry(Analysis.LastFive, f, n, last, "matches", new Outcome(
      /* Insufficient */
      2,
      [n, need]
    )), figures);
  } else {
    const all = toArray(rows);
    const recent = skip(n - latest, rows);
    const earlier = take(n - latest, rows);
    const chosen = initialize(latest, (i) => n - latest + i | 0, Int32Array);
    const excess = map4((f_1) => [f_1, excessOf(f_1, all)], figures);
    const checkedTogether = filter2((tupledArg) => varies(tupledArg[1]), excess);
    const together = length(checkedTogether) | 0;
    const patternInput = isEmpty(checkedTogether) ? [new Int32Array([]), new Tried(
      /* Every */
      0,
      [1]
    )] : chosenAsFar(toArray(map4((tuple) => tuple[1], checkedTogether)), chosen);
    const tried = patternInput[1];
    const hits = patternInput[0];
    const near = new Side(recent, toText(printf("the last %d matches"))(latest));
    const far = new Side(earlier, (arg_1 = n - latest | 0, toText(printf("the %d matches before"))(arg_1)));
    return map4((tupledArg_1) => {
      let arg_5, matchValue, k, chance, arg_10, arg_12, moved, matchValue_1, arg_16, matchValue_2, arg_18, matchValue_3, chanceFact, farFact, nearFact, patternInput_4, arg_19, arg_21;
      const f_2 = tupledArg_1[0];
      const patternInput_1 = sumsOf(f_2, rows);
      const patternInput_2 = sumsOf(f_2, recent);
      const topNear = patternInput_2[0];
      const bottomNear = patternInput_2[1];
      const patternInput_3 = sumsOf(f_2, earlier);
      const topFar = patternInput_3[0];
      const bottomFar = patternInput_3[1];
      return entry(Analysis.LastFive, f_2, n, last, "matches", patternInput_1[1] === 0 ? new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: not recorded in any of the %d matches"))(f_2.Name)(n)]
      ) : (bottomNear === 0 ? true : bottomFar === 0) ? new Outcome(
        /* NotApplicable */
        4,
        [(arg_5 = bottomNear === 0 ? near.Called : far.Called, toText(printf("%s: nothing to count it from in %s"))(f_2.Name)(arg_5))]
      ) : (matchValue = tryFindIndex((tupledArg_2) => tupledArg_2[0].Key === f_2.Key, checkedTogether), matchValue != null ? (k = matchValue | 0, chance = chanceWords(tried, toText(printf("ways to choose %d of the %d matches"))(latest)(n), item(k, hits), together), leftToChance(oneIn, tried, item(k, hits)) ? new Outcome(
        /* NothingNotable */
        1,
        [(arg_10 = f_2.Tell(topNear, bottomNear), arg_12 = f_2.Tell(topFar, bottomFar), toText(printf("%s: %s in %s and %s in %s. %s"))(f_2.Name)(arg_10)(near.Called)(arg_12)(far.Called)(chance))]
      ) : (moved = sumBy((i_1) => item(i_1, tupledArg_1[1]), chosen, {
        GetZero: () => 0,
        Add: (x, y) => x + y
      }), matchValue_1 = worked((arg_16 = f_2.Tell(topNear, bottomNear), toText(printf("In %s: %s"))(near.Called)(arg_16)), f_2.Value(topNear, bottomNear), "summed over the matches where it is recorded", choose3((r) => told(f_2, r), recent)), matchValue_2 = worked((arg_18 = f_2.Tell(topFar, bottomFar), toText(printf("In %s: %s"))(far.Called)(arg_18)), f_2.Value(topFar, bottomFar), "summed over the matches where it is recorded", choose3((r_1) => told(f_2, r_1), earlier)), matchValue_3 = worked(chance, shareAsFar(tried, item(k, hits)), "whole matches moved together, each figure in units of its own spread", choose3((r_2) => told(f_2, r_2), rows)), matchValue_1 != null ? matchValue_2 != null ? matchValue_3 != null ? (chanceFact = matchValue_3, farFact = matchValue_2, nearFact = matchValue_1, patternInput_4 = othersFor(f_2), weighed(input.Context, near, far, conclude(changeMethod, n, new Evidence([input.Player, empty2()], new Claim(
        /* Inferred */
        1,
        [(arg_19 = nameOf(input.Player), arg_21 = moved > 0 ? f_2.Up : f_2.Down, toText(printf("%s's %s %s over the last %d matches"))(arg_19)(f_2.Name)(arg_21)(latest)), "The last matches differ from the ones before by more than rearranging the same matches explains", patternInput_4[0], patternInput_4[1]]
      ), [nearFact, ofArray([farFact, chanceFact])], new Period(
        /* Named */
        0,
        [TimeWindow.ThisSeason]
      ), append2(ofArray([toText(printf("The last %d matches against the ones before; it does not say when the change came or why"))(latest), toText(printf("A change that more than 1 arrangement of the same matches in %d would match is not reported"))(oneIn), togetherNote(together), "The arrangements treat matches as interchangeable, so a run of weak opponents is not chance; that is for the evidence test", squadOnly]), unrecordedNote(patternInput_1[2], n)))))) : new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: nothing under the figure"))(f_2.Name)]
      ) : new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: nothing under the figure"))(f_2.Name)]
      ) : new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: nothing under the figure"))(f_2.Name)]
      ))) : new Outcome(
        /* NothingNotable */
        1,
        [toText(printf("%s: no match differs from the others"))(f_2.Name)]
      )));
    }, excess);
  }
}
function direction(input, rows) {
  let arg, arg_1;
  const rates = filter2((f) => f.Rate, figures);
  const n = length(rows) | 0;
  const last = lastDay(rows);
  const need = directionMethod.Needs | 0;
  if (n < need) {
    return map4((f_1) => entry(Analysis.Direction, f_1, n, last, "matches", new Outcome(
      /* Insufficient */
      2,
      [n, need]
    )), rates);
  } else {
    const all = toArray(rows);
    const half = ~~(n / 2) | 0;
    const early = take(half, rows);
    const late = skip(half, rows);
    const excess = map4((f_2) => [f_2, excessOf(f_2, all)], rates);
    const checkedTogether = filter2((tupledArg) => varies(tupledArg[1]), excess);
    const together = length(checkedTogether) | 0;
    const patternInput = isEmpty(checkedTogether) ? [empty2(), new Tried(
      /* Every */
      0,
      [1]
    )] : orders(map4((tuple) => tuple[1], checkedTogether));
    const tried = patternInput[1];
    const near = new Side(late, (arg = length(late) | 0, toText(printf("the last %d matches"))(arg)));
    const far = new Side(early, (arg_1 = length(early) | 0, toText(printf("the first %d matches"))(arg_1)));
    return map4((tupledArg_1) => {
      let arg_5, matchValue, own, chance, arg_9, arg_11, mid, leaned, matchValue_1, arg_15, matchValue_2, arg_17, matchValue_3, chanceFact, farFact, nearFact, patternInput_4, arg_18, arg_20;
      const f_3 = tupledArg_1[0];
      const patternInput_1 = sumsOf(f_3, rows);
      const patternInput_2 = sumsOf(f_3, late);
      const topNear = patternInput_2[0];
      const bottomNear = patternInput_2[1];
      const patternInput_3 = sumsOf(f_3, early);
      const topFar = patternInput_3[0];
      const bottomFar = patternInput_3[1];
      return entry(Analysis.Direction, f_3, n, last, "matches", patternInput_1[1] === 0 ? new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: not recorded in any of the %d matches"))(f_3.Name)(n)]
      ) : (bottomNear === 0 ? true : bottomFar === 0) ? new Outcome(
        /* NotApplicable */
        4,
        [(arg_5 = bottomNear === 0 ? near.Called : far.Called, toText(printf("%s: nothing to count it from in %s"))(f_3.Name)(arg_5))]
      ) : (matchValue = tryFindIndex((tupledArg_2) => tupledArg_2[0].Key === f_3.Key, checkedTogether), matchValue != null ? (own = item2(matchValue, patternInput[0]) | 0, chance = chanceWords(tried, toText(printf("orders of the %d matches"))(n), own, together), leftToChance(oneIn, tried, own) ? new Outcome(
        /* NothingNotable */
        1,
        [(arg_9 = f_3.Tell(topFar, bottomFar), arg_11 = f_3.Tell(topNear, bottomNear), toText(printf("%s: %s in %s and %s in %s. %s"))(f_3.Name)(arg_9)(far.Called)(arg_11)(near.Called)(chance))]
      ) : (mid = (n - 1) / 2, leaned = sum(mapIndexed((i, v) => (i - mid) * v, tupledArg_1[1], Float64Array), {
        GetZero: () => 0,
        Add: (x, y) => x + y
      }), matchValue_1 = worked((arg_15 = f_3.Tell(topFar, bottomFar), toText(printf("In %s: %s"))(far.Called)(arg_15)), f_3.Value(topFar, bottomFar), "summed over the matches where it is recorded", choose3((r) => told(f_3, r), early)), matchValue_2 = worked((arg_17 = f_3.Tell(topNear, bottomNear), toText(printf("In %s: %s"))(near.Called)(arg_17)), f_3.Value(topNear, bottomNear), "summed over the matches where it is recorded", choose3((r_1) => told(f_3, r_1), late)), matchValue_3 = worked(chance, shareAsFar(tried, own), "the match order rearranged, whole matches together, each figure in units of its own spread", choose3((r_2) => told(f_3, r_2), rows)), matchValue_1 != null ? matchValue_2 != null ? matchValue_3 != null ? (chanceFact = matchValue_3, farFact = matchValue_1, nearFact = matchValue_2, patternInput_4 = othersFor(f_3), weighed(input.Context, near, far, conclude(directionMethod, n, new Evidence([input.Player, empty2()], new Claim(
        /* Inferred */
        1,
        [(arg_18 = nameOf(input.Player), arg_20 = leaned > 0 ? f_3.Up : f_3.Down, toText(printf("%s's %s %s across the %d matches"))(arg_18)(f_3.Name)(arg_20)(n)), "The matches lean one way in the order they were played by more than rearranging that order explains", patternInput_4[0], patternInput_4[1]]
      ), [farFact, ofArray([nearFact, chanceFact])], new Period(
        /* Named */
        0,
        [TimeWindow.ThisSeason]
      ), append2(limits(oneIn, together), append2(ofArray(["The line is through what each match adds above or below the rate of all the matches for the minutes played", squadOnly]), unrecordedNote(patternInput_1[2], n))))))) : new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: nothing under the figure"))(f_3.Name)]
      ) : new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: nothing under the figure"))(f_3.Name)]
      ) : new Outcome(
        /* Unavailable */
        3,
        [toText(printf("%s: nothing under the figure"))(f_3.Name)]
      ))) : new Outcome(
        /* NothingNotable */
        1,
        [toText(printf("%s: no match differs from the others"))(f_3.Name)]
      )));
    }, excess);
  }
}
function minutesOf(rows) {
  return sumBy2((r) => defaultArg(r.Minutes, 0), rows, {
    GetZero: () => 0,
    Add: (x, y) => x + y
  });
}
function against(input, rows) {
  const rates = filter2((f) => f.Rate, figures);
  const mine = filter2((r) => r.Competition === input.League, rows);
  const m = length(mine) | 0;
  const last = lastDay(mine);
  const answer2 = (lacking, outcome) => map4((f_1) => entry(Analysis.Against, f_1, m, last, lacking, outcome), rates);
  if (m === 0) {
    return answer2("matches", new Outcome(
      /* NotApplicable */
      4,
      ["no league match to compare in"]
    ));
  } else {
    const matchValue = mainPosition(mine);
    if (matchValue != null) {
      const position = matchValue;
      const minutes = minutesOf(mine);
      if (minutes < enoughToCompare) {
        return answer2("minutes", new Outcome(
          /* Insufficient */
          2,
          [~~minutes, ~~enoughToCompare]
        ));
      } else {
        const ownId = head(idsOf(input.Player)).Id;
        const others = filter2((tupledArg_2) => {
          const theirs_1 = tupledArg_2[1];
          if (equals(mainPosition(theirs_1), position)) {
            return minutesOf(theirs_1) >= enoughToCompare;
          } else {
            return false;
          }
        }, map4((tupledArg_1) => [tupledArg_1[0], filter2((r_1) => {
          if (countsFor(r_1)) {
            return r_1.Competition === input.League;
          } else {
            return false;
          }
        }, tupledArg_1[1])], filter2((tupledArg) => tupledArg[0] !== ownId, input.Others)));
        if (length(others) < fewestOthers) {
          return answer2("players", new Outcome(
            /* Insufficient */
            2,
            [length(others), fewestOthers]
          ));
        } else {
          const theirs_2 = collect((tuple) => tuple[1], others);
          const all = toArray(append2(mine, theirs_2));
          const chosen = initialize(m, (x) => x | 0, Int32Array);
          const excess = map4((f_2) => [f_2, excessOf(f_2, all)], rates);
          const checkedTogether = filter2((tupledArg_3) => varies(tupledArg_3[1]), excess);
          const together = length(checkedTogether) | 0;
          const patternInput = isEmpty(checkedTogether) ? [new Int32Array([]), new Tried(
            /* Every */
            0,
            [1]
          )] : chosenAsFar(toArray(map4((tuple_1) => tuple_1[1], checkedTogether)), chosen);
          const tried = patternInput[1];
          const dealt = patternInput[0];
          const group = some3(length(others), "other " + word(position), "other " + words(position));
          const played_1 = choose3((r_2) => {
            let played, arg_1;
            const option_1 = r_2.Minutes;
            if (option_1 != null) {
              return played = option_1, new Datum(
                /* Reported */
                0,
                [(arg_1 = dayOf(r_2), toText(printf("%.0f minutes on %s"))(played)(arg_1)), played, sourceOf("minutes", r_2)]
              );
            } else {
              return void 0;
            }
          }, mine);
          return map4((tupledArg_4) => {
            let matchValue_1, k, chance, arg_5, arg_7, arg_8, moved, own, each, under, over, theirTold, matchValue_2, arg_11, arg_12, matchValue_3, arg_15, matchValue_4, arg_18, matchValue_5, chanceFact, mineFact, rankFact, theirFact, arg_19, arg_20, arg_21, arg_23, arg_24;
            const f_3 = tupledArg_4[0];
            const patternInput_1 = sumsOf(f_3, mine);
            const topMine = patternInput_1[0];
            const bottomMine = patternInput_1[1];
            const patternInput_2 = sumsOf(f_3, theirs_2);
            const topTheirs = patternInput_2[0];
            const bottomTheirs = patternInput_2[1];
            return entry(Analysis.Against, f_3, m, last, "matches", (bottomMine === 0 ? true : bottomTheirs === 0) ? new Outcome(
              /* NotApplicable */
              4,
              [toText(printf("%s: nothing to count it from on one side"))(f_3.Name)]
            ) : (matchValue_1 = tryFindIndex((tupledArg_5) => tupledArg_5[0].Key === f_3.Key, checkedTogether), matchValue_1 != null ? (k = matchValue_1 | 0, chance = chanceWords(tried, (arg_5 = thousands(all.length), toText(printf("ways to deal %d of the %s player-matches to one player"))(m)(arg_5)), item(k, dealt), together), leftToChance(oneIn, tried, item(k, dealt)) ? new Outcome(
              /* NothingNotable */
              1,
              [(arg_7 = f_3.Tell(topMine, bottomMine), arg_8 = f_3.Tell(topTheirs, bottomTheirs), toText(printf("%s: %s against %s for the %s. %s"))(f_3.Name)(arg_7)(arg_8)(group)(chance))]
            ) : (moved = sumBy((i) => item(i, tupledArg_4[1]), chosen, {
              GetZero: () => 0,
              Add: (x_1, y) => x_1 + y
            }), own = f_3.Value(topMine, bottomMine), each = choose3((tupledArg_6) => {
              const patternInput_3 = sumsOf(f_3, tupledArg_6[1]);
              const bottom = patternInput_3[1];
              if (bottom > 0) {
                return f_3.Value(patternInput_3[0], bottom);
              } else {
                return void 0;
              }
            }, others), under = length(filter2((v) => v < own, each)) | 0, over = length(filter2((v_1) => v_1 > own, each)) | 0, theirTold = choose3((r_3) => told(f_3, r_3), theirs_2), matchValue_2 = worked((arg_11 = nameOf(input.Player), arg_12 = f_3.Tell(topMine, bottomMine), toText(printf("%s: %s"))(arg_11)(arg_12)), own, "summed over the league matches where it is recorded", choose3((r_4) => told(f_3, r_4), mine)), matchValue_3 = worked((arg_15 = f_3.Tell(topTheirs, bottomTheirs), toText(printf("The %s with %.0f minutes or more: %s"))(group)(enoughToCompare)(arg_15)), f_3.Value(topTheirs, bottomTheirs), "summed over the league matches where it is recorded", theirTold), matchValue_4 = worked((arg_18 = length(each) | 0, toText(printf("Above %d and below %d of the %d the figure can be counted for"))(under)(over)(arg_18)), under, "each player's own figure, set beside this one", theirTold), matchValue_5 = worked(chance, shareAsFar(tried, item(k, dealt)), "whole matches dealt between players, each figure in units of its own spread", theirTold), matchValue_2 != null ? matchValue_3 != null ? matchValue_4 != null ? matchValue_5 != null ? !isEmpty(played_1) ? (chanceFact = matchValue_5, mineFact = matchValue_2, rankFact = matchValue_4, theirFact = matchValue_3, conclude(againstMethod, m, new Evidence([input.Player, empty2()], new Claim(
              /* Inferred */
              1,
              [(arg_19 = nameOf(input.Player), arg_20 = moved > 0 ? "above" : "below", arg_21 = words(position), toText(printf("%s stands %s the other %s in the league on %s"))(arg_19)(arg_20)(arg_21)(f_3.Name)), "The player's matches differ from the others' by more than dealing the same matches out between players explains", untested(teamStrength), singleton3(new Alternative(fewMinutes, new Test(
                /* RuledOut */
                1,
                [new Datum(
                  /* Computed */
                  1,
                  [(arg_23 = nameOf(input.Player), arg_24 = whole2(minutes), toText(printf("%s played %s minutes in the league, and each of those compared played %.0f or more"))(arg_23)(arg_24)(enoughToCompare)), minutes, "minutes summed over the league matches", head(played_1), tail(played_1)]
                )]
              )))]
            ), [mineFact, ofArray([theirFact, rankFact, chanceFact])], new Period(
              /* Named */
              0,
              [TimeWindow.ThisSeason]
            ), append2(ofArray([toText(printf("Compared with %s in the same league with %.0f minutes or more"))(group)(enoughToCompare), "Positions are the provider's broad ones, so wide and central players are compared together", toText(printf("A gap that more than 1 dealing of the same matches in %d would match is not reported"))(oneIn), togetherNote(together), "The dealings treat every player's matches as interchangeable, so the team around a player is not accounted for"]), unrecordedNote(patternInput_1[2], m))))) : new Outcome(
              /* Unavailable */
              3,
              [toText(printf("%s: nothing under the figure"))(f_3.Name)]
            ) : new Outcome(
              /* Unavailable */
              3,
              [toText(printf("%s: nothing under the figure"))(f_3.Name)]
            ) : new Outcome(
              /* Unavailable */
              3,
              [toText(printf("%s: nothing under the figure"))(f_3.Name)]
            ) : new Outcome(
              /* Unavailable */
              3,
              [toText(printf("%s: nothing under the figure"))(f_3.Name)]
            ) : new Outcome(
              /* Unavailable */
              3,
              [toText(printf("%s: nothing under the figure"))(f_3.Name)]
            ))) : new Outcome(
              /* NothingNotable */
              1,
              [toText(printf("%s: no match differs from the others"))(f_3.Name)]
            )));
          }, excess);
        }
      }
    } else {
      return answer2("matches", new Outcome(
        /* Unavailable */
        3,
        ["no position is recorded for the league matches"]
      ));
    }
  }
}
function oneMatch(player, row, shots) {
  let arg_1, matchValue_1, arg_2, matchValue_2, matchValue_3, matchValue_4, shot_1, onTarget, shot, arg_3, arg_4, option_1, v, option_3, v_1, option_5, v_2, option_7, v_3, option_9, v_4, option_11, v_5, matchValue_6, matchValue_7, lost, won, arg_6, arg_7, option_13, v_6, matchValue_9, red_1, arg_16;
  const matchValue = row.Minutes;
  if (matchValue != null) {
    if (matchValue <= 0) {
      const minutes_1 = matchValue;
      return new Outcome(
        /* NotApplicable */
        4,
        ["the player did not come on in this match"]
      );
    } else {
      const minutes_2 = matchValue;
      const day2 = dayOf(row);
      const fact = (field2, statement, value2) => new Datum(
        /* Reported */
        0,
        [statement, value2, sourceOf(field2, row)]
      );
      const minutesFact = fact("minutes", (arg_1 = (matchValue_1 = row.Started, matchValue_1 == null ? "" : matchValue_1 ? ", from the start" : ", off the bench"), arg_2 = (matchValue_2 = row.Position, matchValue_2 == null ? "" : ", as a " + word(matchValue_2)), toText(printf("%.0f minutes%s%s"))(minutes_2)(arg_1)(arg_2)), minutes_2);
      const counts = choose3((x) => x, ofArray([(matchValue_3 = row.Shots, matchValue_4 = row.OnTarget, matchValue_3 == null ? void 0 : matchValue_4 == null ? (shot_1 = matchValue_3, fact("shot", some3(~~shot_1, "shot", "shots"), shot_1)) : (onTarget = matchValue_4, shot = matchValue_3, fact("shot", (arg_3 = some3(~~shot, "shot", "shots"), arg_4 = whole2(onTarget), toText(printf("%s, %s on target"))(arg_3)(arg_4)), shot))), (option_1 = row.Xg, option_1 != null ? (v = option_1, fact("xg", toText(printf("%.2f expected goals"))(v), v)) : void 0), (option_3 = row.Goals, option_3 != null ? (v_1 = option_3, fact("goal", some3(~~v_1, "goal", "goals"), v_1)) : void 0), (option_5 = row.Assists, option_5 != null ? (v_2 = option_5, fact("assist", some3(~~v_2, "assist", "assists"), v_2)) : void 0), (option_7 = row.Passes, option_7 != null ? (v_3 = option_7, fact("pass", some3(~~v_3, "pass", "passes"), v_3)) : void 0), (option_9 = row.Tackles, option_9 != null ? (v_4 = option_9, fact("tackle", some3(~~v_4, "tackle", "tackles"), v_4)) : void 0), (option_11 = row.Interceptions, option_11 != null ? (v_5 = option_11, fact("interception", some3(~~v_5, "interception", "interceptions"), v_5)) : void 0), (matchValue_6 = row.DuelsWon, matchValue_7 = row.DuelsLost, matchValue_6 != null ? matchValue_7 != null ? (lost = matchValue_7, won = matchValue_6, fact("duel_won", (arg_6 = whole2(won), arg_7 = some3(~~(won + lost), "duel", "duels"), toText(printf("%s of %s won"))(arg_6)(arg_7)), won)) : void 0 : void 0), (option_13 = row.Yellow, option_13 != null ? (v_6 = option_13, fact("yellow", some3(~~v_6, "yellow card", "yellow cards"), v_6)) : void 0), (matchValue_9 = row.Red, matchValue_9 != null ? matchValue_9 > 0 ? (red_1 = matchValue_9, fact("red", "Sent off", red_1)) : void 0 : void 0)]));
      const mapped = map4((s_2) => {
        let arg_8, arg_9, matchValue_10, worth, arg_10;
        return new Datum(
          /* Reported */
          0,
          [(arg_8 = s_2.Added > 0 ? toText(printf("%d+%d'"))(s_2.Minute)(s_2.Added) : toText(printf("%d'"))(s_2.Minute), arg_9 = (matchValue_10 = s_2.Worth, matchValue_10 == null ? "" : (worth = matchValue_10, toText(printf(", worth %.2f expected goals"))(worth))), arg_10 = s_2.Scored ? "a goal" : s_2.Target ? "on target" : "not on target", toText(printf("A shot at %s%s: %s"))(arg_8)(arg_9)(arg_10)), s_2.Minute + s_2.Added / 100, new SourceRef("bsd", toText(printf("bsd shot map, event %d"))(row.Event), "shotmap", row.ReadAt)]
        );
      }, sortBy((s_1) => [s_1.Minute, s_1.Added], filter2((s) => s.OfEvent === row.Event, shots), {
        Compare: (x_1, y) => compareArrays(x_1, y) | 0
      }));
      const unrecorded = toList(delay(() => append(row.Shots == null ? singleton2("shots") : empty(), delay(() => append(row.OnTarget == null ? singleton2("shots on target") : empty(), delay(() => append(row.Xg == null ? singleton2("expected goals") : empty(), delay(() => append(row.Goals == null ? singleton2("goals") : empty(), delay(() => append(row.Assists == null ? singleton2("assists") : empty(), delay(() => append(row.Passes == null ? singleton2("passes") : empty(), delay(() => append(row.Tackles == null ? singleton2("tackles") : empty(), delay(() => append(row.Interceptions == null ? singleton2("interceptions") : empty(), delay(() => append((row.DuelsWon == null ? true : row.DuelsLost == null) ? singleton2("duels") : empty(), delay(() => (row.Yellow == null ? true : row.Red == null) ? singleton2("cards") : empty()))))))))))))))))))));
      let rowCount;
      const matchValue_11 = row.Shots;
      let matchResult, shot_3;
      if (matchValue_11 != null) {
        if (~~matchValue_11 !== length(mapped)) {
          matchResult = 0;
          shot_3 = matchValue_11;
        } else {
          matchResult = 1;
        }
      } else {
        matchResult = 1;
      }
      switch (matchResult) {
        case 0: {
          rowCount = ~~shot_3;
          break;
        }
        default:
          rowCount = void 0;
      }
      return conclude(matchMethod, 1, new Evidence([player, empty2()], new Claim(
        /* Measured */
        0,
        [(arg_16 = nameOf(player), toText(printf("%s played %.0f minutes on %s"))(arg_16)(minutes_2)(day2))]
      ), [minutesFact, append2(counts, mapped)], new Period(
        /* WithinMatch */
        1,
        [day2]
      ), toList(delay(() => append(singleton2("Read off one match's row; it says nothing about any other match"), delay(() => {
        let arg_19;
        return append(!isEmpty(unrecorded) ? singleton2((arg_19 = join(", ", unrecorded), toText(printf("Not recorded for this match, so not stated: %s"))(arg_19))) : empty(), delay(() => {
          let arg_20;
          return append(rowCount != null && isEmpty(mapped) ? singleton2((arg_20 = some3(value(rowCount), "shot", "shots"), toText(printf("The row counts %s and none was supplied from this match's shot map"))(arg_20))) : empty(), delay(() => {
            let arg_21, arg_22;
            return rowCount != null && !isEmpty(mapped) ? singleton2((arg_21 = length(mapped) | 0, arg_22 = value(rowCount) | 0, toText(printf("The shot map lists %d and the row counts %d"))(arg_21)(arg_22))) : empty();
          }));
        }));
      }))))));
    }
  } else {
    return new Outcome(
      /* Unavailable */
      3,
      ["the minutes are not recorded for this match"]
    );
  }
}
function read(input) {
  const patternInput = counted(input.Rows);
  const rows = patternInput[0];
  const leftOut = patternInput[1];
  const events = map4((r) => r.Event | 0, rows);
  const rates = filter2((f) => f.Rate, figures);
  if (length(List_distinct(events, {
    Equals: (x, y) => x === y,
    GetHashCode: (x) => numberHash(x) | 0
  })) !== length(events)) {
    const refuse = (analysis, asked) => map4((f_1) => entry(analysis, f_1, length(rows), void 0, "matches", new Outcome(
      /* Unavailable */
      3,
      ["the same match is in the rows twice"]
    )), asked);
    return new Read(append2(refuse(Analysis.LastFive, figures), append2(refuse(Analysis.Direction, rates), refuse(Analysis.Against, rates))), leftOut);
  } else {
    const played = tryLast(filter2((r_1) => {
      const matchValue = r_1.Minutes;
      if (matchValue == null) {
        return false;
      } else {
        return matchValue > 0;
      }
    }, rows));
    let one;
    if (played == null) {
      one = new Entry(Analysis.InOneMatch, "", new Outcome(
        /* NotApplicable */
        4,
        ["no match the player came on in"]
      ), 0, void 0, "matches");
    } else {
      const r_2 = played;
      one = new Entry(Analysis.InOneMatch, "", oneMatch(input.Player, r_2, input.Shots), 1, dayOf(r_2), "matches");
    }
    return new Read(append2(lastFive(input, rows), append2(direction(input, rows), append2(against(input, rows), singleton3(one)))), leftOut);
  }
}
var positionOf = (path_2) => ((value_1) => andThen(uncurry3((letter) => {
  switch (letter) {
    case "G":
      return (arg10$0040) => ((arg20$0040) => succeed(Position.Goalkeeper, arg10$0040, arg20$0040));
    case "D":
      return (arg10$0040_1) => ((arg20$0040_1) => succeed(Position.Defender, arg10$0040_1, arg20$0040_1));
    case "M":
      return (arg10$0040_2) => ((arg20$0040_2) => succeed(Position.Midfielder, arg10$0040_2, arg20$0040_2));
    case "F":
      return (arg10$0040_3) => ((arg20$0040_3) => succeed(Position.Forward, arg10$0040_3, arg20$0040_3));
    default: {
      const msg = toText(printf("a position that is not G, D, M or F: %s"))(letter);
      return (path_1) => ((arg20$0040_4) => fail(msg, path_1, arg20$0040_4));
    }
  }
}), string, path_2, value_1));
var yesOrNo = (path_3) => ((value_3) => oneOf(ofArray([(path) => ((value2) => bool(path, value2)), (path_2) => ((value_2) => map5((v) => v !== 0, float, path_2, value_2))]), path_3, value_3));
var rowOf = (path_18) => ((v) => object((get$) => {
  let objectArg, objectArg_1, objectArg_2, matchValue, objectArg_3, objectArg_4, objectArg_5, objectArg_6, objectArg_7, objectArg_8, objectArg_9, objectArg_10, objectArg_11, objectArg_12, objectArg_13, objectArg_14, objectArg_15, objectArg_16, objectArg_17, objectArg_18, objectArg_19, objectArg_20, objectArg_21;
  const competition = defaultArg((objectArg = get$.Optional, objectArg.Field("competition", string)), "");
  return new Row((objectArg_1 = get$.Required, objectArg_1.Field("event_id", uncurry2(int))), (objectArg_2 = get$.Required, objectArg_2.Field("event_date", string)), competition, (matchValue = (objectArg_3 = get$.Optional, objectArg_3.Field("kind", string)), matchValue != null ? matchValue === "league" ? MatchKind.League : matchValue === "cup" ? MatchKind.Cup : matchValue === "playoff" ? MatchKind.Playoff : matchValue === "preseason" ? MatchKind.Preseason : matchValue === "friendly" ? MatchKind.Friendly : MatchKind.Unmarked : kindOfCompetition(competition)), (objectArg_4 = get$.Required, objectArg_4.Field("written_at", string)), (objectArg_5 = get$.Optional, objectArg_5.Field("minutes", float)), (objectArg_6 = get$.Optional, objectArg_6.Field("start", uncurry2(yesOrNo))), (objectArg_7 = get$.Optional, objectArg_7.Field("position", uncurry2(positionOf))), (objectArg_8 = get$.Optional, objectArg_8.Field("shot", float)), (objectArg_9 = get$.Optional, objectArg_9.Field("on_target", float)), (objectArg_10 = get$.Optional, objectArg_10.Field("xg", float)), (objectArg_11 = get$.Optional, objectArg_11.Field("goal", float)), (objectArg_12 = get$.Optional, objectArg_12.Field("assist", float)), (objectArg_13 = get$.Optional, objectArg_13.Field("pass", float)), (objectArg_14 = get$.Optional, objectArg_14.Field("tackle", float)), (objectArg_15 = get$.Optional, objectArg_15.Field("interception", float)), (objectArg_16 = get$.Optional, objectArg_16.Field("duel_won", float)), (objectArg_17 = get$.Optional, objectArg_17.Field("duel_lost", float)), (objectArg_18 = get$.Optional, objectArg_18.Field("yellow", float)), (objectArg_19 = get$.Optional, objectArg_19.Field("red", float)), (objectArg_20 = get$.Optional, objectArg_20.Field("opponent_points", float)), (objectArg_21 = get$.Optional, objectArg_21.Field("sending_off", uncurry2(yesOrNo))));
}, path_18, v));
var shotOf = (path_3) => ((v) => object((get$) => {
  let objectArg, objectArg_1, objectArg_2, objectArg_3, objectArg_4, objectArg_5;
  return new Shot((objectArg = get$.Required, objectArg.Field("event_id", uncurry2(int))), (objectArg_1 = get$.Required, objectArg_1.Field("minute", uncurry2(int))), defaultArg((objectArg_2 = get$.Optional, objectArg_2.Field("added", uncurry2(int))), 0), (objectArg_3 = get$.Optional, objectArg_3.Field("xg", float)), (objectArg_4 = get$.Required, objectArg_4.Field("on_target", bool)), (objectArg_5 = get$.Required, objectArg_5.Field("goal", bool)));
}, path_3, v));
var sourceFrom = (path_4) => ((v) => object((get$) => {
  let objectArg, objectArg_1, objectArg_2, objectArg_3;
  return new SourceRef((objectArg = get$.Required, objectArg.Field("provider", string)), (objectArg_1 = get$.Required, objectArg_1.Field("from", string)), defaultArg((objectArg_2 = get$.Optional, objectArg_2.Field("field", string)), ""), (objectArg_3 = get$.Required, objectArg_3.Field("fetched_at", string)));
}, path_4, v));
var othersOf = (path_1) => ((v) => object((get$) => {
  let objectArg, objectArg_1;
  return [int32ToString((objectArg = get$.Required, objectArg.Field("player_id", uncurry2(int)))), (objectArg_1 = get$.Required, objectArg_1.Field("rows", (path, value2) => list(uncurry2(rowOf), path, value2)))];
}, path_1, v));
var whoOf = (path_1) => ((v) => object((get$) => {
  let objectArg, objectArg_1;
  return [(objectArg = get$.Required, objectArg.Field("id", uncurry2(int))), (objectArg_1 = get$.Required, objectArg_1.Field("name", string))];
}, path_1, v));
function playerOf(id, name) {
  return subject(Kind.Player, name, Linked.ByProviderId, new ProviderId("bsd", int32ToString(id)), empty2());
}
function inputOf(json) {
  const matchValue = fromString((path_4, v) => object((get$) => {
    let objectArg, objectArg_1, objectArg_2, objectArg_3, objectArg_4, objectArg_5;
    return [(objectArg = get$.Required, objectArg.Field("player", uncurry2(whoOf))), (objectArg_1 = get$.Required, objectArg_1.Field("rows", (path, value2) => list(uncurry2(rowOf), path, value2))), defaultArg((objectArg_2 = get$.Optional, objectArg_2.Field("league", string)), ""), defaultArg((objectArg_3 = get$.Optional, objectArg_3.Field("others", (path_2, value_3) => list(uncurry2(othersOf), path_2, value_3))), empty2()), defaultArg((objectArg_4 = get$.Optional, objectArg_4.Field("shots", (path_3, value_5) => list(uncurry2(shotOf), path_3, value_5))), empty2()), (objectArg_5 = get$.Optional, objectArg_5.Field("context", uncurry2(sourceFrom)))];
  }, path_4, v), json);
  if (matchValue.tag === 0) {
    const who = matchValue.fields[0][0];
    const rows = matchValue.fields[0][1];
    const context = matchValue.fields[0][5];
    const matchValue_1 = playerOf(who[0], who[1]);
    if (matchValue_1 != null) {
      const player = matchValue_1;
      if (context == null && exists((r) => {
        if (r.OpponentPoints != null) {
          return true;
        } else {
          return r.SendingOff != null;
        }
      }, rows)) {
        return new FSharpResult$2(
          /* Error */
          1,
          ["the rows carry opponents' points or sendings-off, and the input names no source for them"]
        );
      } else {
        return new FSharpResult$2(
          /* Ok */
          0,
          [new Input(player, rows, matchValue.fields[0][2], matchValue.fields[0][3], matchValue.fields[0][4], context)]
        );
      }
    } else {
      return new FSharpResult$2(
        /* Error */
        1,
        ["the player has no name"]
      );
    }
  } else {
    return new FSharpResult$2(
      /* Error */
      1,
      [matchValue.fields[0]]
    );
  }
}
function analysisWord(analysis) {
  switch (analysis.tag) {
    case 1:
      return "trend";
    case 2:
      return "comparison";
    case 3:
      return "match";
    default:
      return "change";
  }
}
function factJson(fact) {
  return object2([["statement", statementOf(fact)], ["value", valueOf(fact)], ["how", fact.tag === 0 ? "reported" : fact.fields[2]], ["rests_on", length(sourcesOf(fact))]]);
}
function alternativeJson(other) {
  let matchValue, matchValue_1;
  return object2([["explanation", other.Explanation], ["test", (matchValue = other.Test, matchValue.tag === 1 ? "ruled out" : matchValue.tag === 2 ? "still possible" : "not tested")], ["by", (matchValue_1 = other.Test, matchValue_1.tag === 1 ? statementOf(matchValue_1.fields[0]) : matchValue_1.tag === 2 ? statementOf(matchValue_1.fields[0]) : nil)]]);
}
function entryJson(e) {
  let matchValue, matchValue_3, matchValue_4, matchValue_5;
  const common = ofArray([["analysis", analysisWord(e.Analysis)], ["figure", e.Figure], ["matches", e.Matches], ["last_match", (matchValue = e.LastMatch, matchValue == null ? nil : matchValue)]]);
  const matchValue_1 = e.Outcome;
  switch (matchValue_1.tag) {
    case 1:
      return object2(append2(common, ofArray([["outcome", "nothing notable"], ["why", matchValue_1.fields[0]]])));
    case 2:
      return object2(append2(common, ofArray([["outcome", "insufficient"], ["have", matchValue_1.fields[0]], ["need", matchValue_1.fields[1]], ["of", e.Lacking]])));
    case 3:
      return object2(append2(common, ofArray([["outcome", "unavailable"], ["why", matchValue_1.fields[0]]])));
    case 4:
      return object2(append2(common, ofArray([["outcome", "not applicable"], ["why", matchValue_1.fields[0]]])));
    default: {
      const finding = matchValue_1.fields[0];
      const evidence = evidenceOf(finding);
      const used = methodOf(finding);
      let patternInput;
      const matchValue_2 = evidence.Claim;
      patternInput = matchValue_2.tag === 1 ? [matchValue_2.fields[0], matchValue_2.fields[1], cons(matchValue_2.fields[2], matchValue_2.fields[3])] : [matchValue_2.fields[0], "", empty2()];
      return object2(append2(common, ofArray([["outcome", "found"], ["claim", patternInput[0]], ["reasoning", patternInput[1]], ["facts", list2(map4(factJson, cons(evidence.Facts[0], evidence.Facts[1])))], ["alternatives", list2(map4(alternativeJson, patternInput[2]))], ["standing", (matchValue_3 = standingOf(finding), matchValue_3.tag === 1 ? "alternatives ruled out" : matchValue_3.tag === 2 ? "open" : "counted")], ["unsettled", (matchValue_4 = standingOf(finding), matchValue_4.tag === 0 ? 0 : matchValue_4.tag === 1 ? 0 : matchValue_4.fields[0])], ["period", (matchValue_5 = evidence.Window, matchValue_5.tag === 1 ? matchValue_5.fields[0] : "this season")], ["method", object2([["name", used.Name], ["version", used.Version], ["needs", used.Needs]])], ["as_of", asOf(finding)], ["limits", list2(map4((value_14) => value_14, evidence.Limits))], ["paragraph", paragraph(finding)]])));
    }
  }
}
function failed(message) {
  return toString3(0, object2([["error", message]]));
}
function recordJson(json) {
  const matchValue = inputOf(json);
  if (matchValue.tag === 0) {
    const input = matchValue.fields[0];
    const result = read(input);
    return toString3(1, object2([["player", object2([["id", head(idsOf(input.Player)).Id], ["name", nameOf(input.Player)]])], ["rules", object2([["latest", latest], ["one_in", oneIn], ["arrangements", arrangements], ["compare_minutes", enoughToCompare], ["fewest_others", fewestOthers], ["figures", list2(map4((value_7) => value_7, figureKeys))]])], ["left_out", list2(map4((value_9) => value_9, result.LeftOut))], ["entries", list2(map4(entryJson, result.Entries))]]));
  } else {
    return failed(matchValue.fields[0]);
  }
}

// scripts/player-intel-entry.mjs
var record = (ask, bring) => answer(ask, bring, recordJson);
export {
  CONTEXT,
  LEAGUES,
  READS,
  answer,
  assemble,
  choose,
  firstReads,
  pointsTable,
  record,
  recordJson,
  secondReads,
  shotsOf
};
