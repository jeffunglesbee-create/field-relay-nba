// Preload: replaces https.get so the diagnose script runs offline against canned bodies. Logs every URL.
const https = require('node:https');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');
const MODE = process.env.STUB_MODE || 'ok';
const LOG = process.env.STUB_LOG;
const filler = n => Array.from({ length: n }, (_, i) => ({ id: String(1000 + i), lastName: 'Filler' + i, fullName: 'Player' + i + ' Filler' + i }));
const roster = [{ id: '900', lastName: 'Donnum', fullName: 'Aron Donnum' }, { id: '901', lastName: 'Rowe', fullName: 'Jordan Rowe' },
  { id: '902', lastName: 'Edwards', fullName: 'Ed Edwards' }, { id: '903', lastName: 'Macià', fullName: 'Carlos Macià' },
  { id: '904', lastName: 'Puric', fullName: 'Aleksa Puric' }, ...filler(12)];
function route(url) {
  if (MODE === 'fail503' && url.includes('espn.com')) return { status: 503, body: 'unavailable' };
  if (url.includes('/shotmap')) return { status: 200, body: JSON.stringify({ average_positions: { home: [{ player_id: 5143, name: 'C. Macià' }], away: [{ player_id: 5154, name: 'A. Purić' }] } }) };
  if (url.includes('/teams?limit=100')) return { status: 200, body: JSON.stringify({ sports: [{ leagues: [{ teams: [{ team: { id: '11' } }, { team: { id: '12' } }] }] }] }) };
  // One athlete exists in ONE pool only (esp.1, La Liga), with an empty lastName as ESPN sends for a mononym or a compound: the
  // other-pool search must find 'P. Felipe' (an eflchamp name, eng.2) there, and nowhere else.
  if (url.includes('/esp.1/teams/') && url.includes('/roster')) return { status: 200, body: JSON.stringify({ athletes: [...roster, { id: '950', lastName: '', fullName: 'Pedro Felipe' }] }) };
  if (url.includes('/roster')) return { status: 200, body: JSON.stringify({ athletes: roster }) };
  if (url.includes('/scoreboard?dates=')) {
    const d = url.split('dates=')[1];
    return { status: 200, body: JSON.stringify({ events: [{ id: 'E' + d, status: { type: { completed: true } }, competitions: [{ details: [{ athletesInvolved: [{ displayName: 'A. One' }, { displayName: 'Ł. Two' }] }] }] }] }) };
  }
  if (url.includes('/summary?event=')) return { status: 200, body: JSON.stringify({ keyEvents: [{ type: { type: 'goal' }, text: 'Goal! Plain scores' }, { type: { type: 'yellow-card' }, text: 'Fernández booked' }, { type: { type: 'substitution' }, text: 'Ignored' }] }) };
  return { status: 404, body: 'no route in stub: ' + url };
}
https.get = function (url, opts, cb) {
  const req = new EventEmitter();
  req.setTimeout = () => {}; req.destroy = e => { if (e) req.emit('error', e); };
  setImmediate(() => {
    if (LOG) fs.appendFileSync(LOG, String(url) + '\n');
    const { status, body } = route(String(url));
    const res = new EventEmitter(); res.statusCode = status;
    cb(res); res.emit('data', Buffer.from(body)); res.emit('end');
  });
  return req;
};
