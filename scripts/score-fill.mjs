// One-shot score-fill for field-relay-nba.
// Fetches null-score past games (date < today) from /archive/score-missing,
// matches each against /v2/games (by the row's stored ESPN id when it has one, by
// team names only when it has none), writes real home_score/away_score and
// espn_event_id (where newly acquired) via /archive/score-by-id.
// The job fails when a scoreboard cannot be read, when a row's ESPN id is not on
// that day's board, or when a write fails. DRY_RUN=1 prints and writes nothing.
//
// Sport coverage via v2/games: MLB, WNBA, FIFA World Cup 2026 (wc26).
// CFL: not in v2/games — those rows remain genuinely unresolvable.

import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const RELAY    = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const DELAY_MS = 150;

// D1 sport string → v2/games sport param
const SPORT_MAP = {
    'MLB':                  'mlb',
    'WNBA':                 'wnba',
    'FIFA World Cup 2026':  'wc26',
};

function norm(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// What to do with one archive row, given every game on that sport's board for that day.
// Returns { write: {...} } or { reason, fails }.
export function resolveRow(row, board) {
    let match;
    if (row.espn_event_id) {
        // The id decides. Names are not tried after it: the same two teams can play twice in a day.
        match = board.find(g => g.espnEventId != null && String(g.espnEventId) === String(row.espn_event_id));
        if (!match) return { reason: 'espn id not on the board', fails: true };
    } else {
        const named = board.filter(g => norm(g.home?.name) === norm(row.home) && norm(g.away?.name) === norm(row.away));
        if (named.length === 0) return { reason: 'no espn id and no name match', fails: false };
        if (named.length > 1) return { reason: 'no espn id and two games with these teams that day', fails: false };
        match = named[0];
    }
    if (match.state !== 'final') return { reason: `on the board, not final (${match.state})`, fails: false };
    const homeScore = match.home?.score ?? null;
    const awayScore = match.away?.score ?? null;
    if (homeScore === null || awayScore === null) return { reason: 'matched but score null', fails: false };
    // Only pass espn_event_id if the row doesn't already have one
    const newEspnId = (!row.espn_event_id && match.espnEventId) ? match.espnEventId : null;
    return { write: { id: row.id, home_score: homeScore, away_score: awayScore, espn_event_id: newEspnId } };
}

// Why the run is a failure, one line each; empty means it is not.
export function failures(unresolved, unreadBoards) {
    const out = unreadBoards.map(b => `scoreboard not read: ${b}`);
    for (const u of unresolved) {
        if (u.reason.startsWith('write-error') || u.fails) out.push(`${u.id}: ${u.reason}`);
    }
    return out;
}

export async function main({ dryRun = process.env.DRY_RUN === '1' } = {}) {
    console.log('=== Score Fill ===');
    console.log(`Relay: ${RELAY}\n`);

    // 1. Fetch all null-score past games
    const listRes = await fetch(`${RELAY}/archive/score-missing`);
    if (!listRes.ok) throw new Error(`score-missing HTTP ${listRes.status}`);
    const { games, count } = await listRes.json();
    console.log(`Found ${count ?? games.length} null-score past games\n`);

    if (!games || games.length === 0) {
        console.log('Nothing to fill.');
        return;
    }

    // 2. Split into supported (can try v2/games) vs unsupported (no v2 coverage)
    const supported = [];
    const unsupported = [];
    for (const g of games) {
        if (SPORT_MAP[g.sport]) supported.push(g);
        else unsupported.push(g);
    }
    if (unsupported.length) {
        console.log(`No v2/games coverage for ${unsupported.length} rows (sports: ${[...new Set(unsupported.map(u => u.sport))].join(', ')})\n`);
    }

    // 3. Group supported rows by v2sport + date
    const groups = new Map();
    for (const g of supported) {
        const key = `${SPORT_MAP[g.sport]}|${g.date}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(g);
    }

    let scoresFilled = 0, idsFilled = 0;
    const unresolved = [...unsupported.map(u => ({ ...u, reason: 'sport not in v2/games' }))];

    // 4. For each sport+date group, fetch v2/games and match
    const unreadBoards = [];
    for (const [key, groupGames] of groups) {
        const [v2sport, date] = key.split('|');
        let board = null;
        try {
            const v2res = await fetch(`${RELAY}/v2/games?date=${date}&sport=${v2sport}`);
            if (v2res.ok) {
                const data = await v2res.json();
                if (Array.isArray(data.games)) board = data.games;
                else console.error(`  v2/games has no games list for ${v2sport} ${date}`);
            } else {
                console.error(`  v2/games ${v2res.status} for ${v2sport} ${date}`);
            }
        } catch (e) {
            console.error(`  v2/games fetch failed ${v2sport} ${date}: ${e.message}`);
        }
        await sleep(DELAY_MS);
        if (!board) {
            unreadBoards.push(`${v2sport} ${date}`);
            for (const game of groupGames) unresolved.push({ ...game, reason: 'scoreboard not read' });
            continue;
        }

        for (const game of groupGames) {
            const { write, reason, fails } = resolveRow(game, board);
            if (!write) {
                unresolved.push({ ...game, reason, fails });
                continue;
            }
            const { home_score: homeScore, away_score: awayScore, espn_event_id: newEspnId } = write;

            if (dryRun) {
                scoresFilled++;
                if (newEspnId) idsFilled++;
                console.log(`  [would] ${game.sport} | ${game.home} vs ${game.away} (${game.date}) → ${homeScore}-${awayScore}${newEspnId ? ` espnId=${newEspnId}` : ''}`);
                continue;
            }

            try {
                const writeRes = await fetch(`${RELAY}/archive/score-by-id`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET },
                    body: JSON.stringify({ id: game.id, home_score: homeScore, away_score: awayScore, espn_event_id: newEspnId }),
                });
                if (!writeRes.ok) {
                    const txt = await writeRes.text();
                    throw new Error(`score-by-id ${writeRes.status}: ${txt.slice(0, 120)}`);
                }
                const result = await writeRes.json();
                if (!result.ok) throw new Error(`score-by-id error: ${result.error}`);

                scoresFilled++;
                if (newEspnId) idsFilled++;
                console.log(`  [ok] ${game.sport} | ${game.home} vs ${game.away} (${game.date}) → ${homeScore}-${awayScore}${newEspnId ? ` espnId=${newEspnId}` : ''}`);
            } catch (e) {
                unresolved.push({ ...game, reason: `write-error: ${e.message}` });
                console.error(`  [error] ${game.id}: ${e.message}`);
            }

            await sleep(DELAY_MS);
        }
    }

    // 5. Report
    console.log('\n=== Score Fill Results ===');
    console.log(`${dryRun ? 'Would fill:       ' : 'Scores filled:    '} ${scoresFilled}`);
    console.log(`ESPN IDs gained:   ${idsFilled}`);
    console.log(`Unresolved total:  ${unresolved.length}`);

    if (unresolved.length > 0) {
        const byReason = {};
        for (const u of unresolved) {
            byReason[u.reason] = byReason[u.reason] || [];
            byReason[u.reason].push(`${u.sport} | ${u.home} vs ${u.away} (${u.date})`);
        }
        console.log('\nUnresolved breakdown:');
        for (const [reason, items] of Object.entries(byReason)) {
            console.log(`  [${reason}] (${items.length}):`);
            for (const item of items.slice(0, 10)) console.log(`    ${item}`);
            if (items.length > 10) console.log(`    ... and ${items.length - 10} more`);
        }
    }

    // Fail on what should have worked; a row with no board coverage, no id and no
    // name match, or a game that has not finished, is printed above and passes.
    const failed = failures(unresolved, unreadBoards);
    if (failed.length > 0) {
        console.error(`\n${failed.length} failure(s) — exiting 1`);
        for (const line of failed) console.error(`  ${line}`);
        process.exitCode = 1;
    }
    return { scoresFilled, idsFilled, unresolved, unreadBoards, failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(err => { console.error(err); process.exit(1); });
}
