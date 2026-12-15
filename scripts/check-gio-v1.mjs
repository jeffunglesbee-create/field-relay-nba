#!/usr/bin/env node
import assert from 'node:assert/strict';
import { assembleGioV1, handleV2GioRoute } from '../src/gio-v1.js';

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
  briefRow: { brief_text: 'Boston pulled away in the third quarter.' },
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

console.log('check-gio-v1 PASS');
