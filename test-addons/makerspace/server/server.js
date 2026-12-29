// A tiny booking server to try the addon with: node server/server.js [port]. Not packed into the addon's file? See FRICTION.
'use strict';
const http = require('http');
const THINGS = [['laser', 'Laser cutter', 'Workshop'], ['print1', '3D printer 1', 'Print room'], ['print2', '3D printer 2', 'Print room'], ['solder', 'Soldering bench', 'Workshop'], ['sew', 'Sewing machine', 'Studio'], ['vinyl', 'Vinyl cutter', 'Studio']].map(([id, name, room]) => ({ id, name, room }));
const MEMBERS = { 1001: { pin: '2468', name: 'Sam' }, 1002: { pin: '1357', name: 'Noor' } };
function start(port = 0) {
  const tokens = new Map(); let next = 1; const bookings = []; const listeners = new Set();
  const tell = () => { for (const r of listeners) r.write(`data: ${Date.now()}\n\n`); };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    if (url.pathname === '/login') { const m = MEMBERS[body.card]; if (!m || m.pin !== body.pin) return send(401, { message: 'That card number and PIN do not go together.' }); const t = `t${Math.random().toString(36).slice(2)}`; tokens.set(t, body.card); return send(200, { token: t, name: m.name }); }
    const who = tokens.get((req.headers.authorization || '').replace('Bearer ', ''));
    if (!who) return send(401, { message: 'Sign in again.' });
    if (url.pathname === '/live') { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(':ok\n\n'); listeners.add(res); res.on('close', () => listeners.delete(res)); return undefined; }
    if (url.pathname === '/things') return send(200, THINGS);
    if (url.pathname === '/bookings' && req.method === 'GET') return send(200, bookings.filter((b) => b.start < url.searchParams.get('to') && b.end > url.searchParams.get('from')).map((b) => ({ ...b, who: undefined, mine: b.who === who, name: MEMBERS[b.who].name })));
    if (url.pathname === '/bookings' && req.method === 'POST') { if (bookings.some((b) => b.thing === body.thing && b.start < body.end && b.end > body.start)) return send(409, { message: 'Somebody was faster: that time is taken.' }); const b = { id: next++, thing: body.thing, start: body.start, end: body.end, who }; bookings.push(b); send(200, b); return tell(); }
    if (req.method === 'DELETE') { const i = bookings.findIndex((b) => b.id === Number(url.pathname.split('/')[2]) && b.who === who); if (i < 0) return send(404, { message: 'That booking is gone.' }); bookings.splice(i, 1); send(200, {}); return tell(); }
    return send(404, { message: 'Nothing here.' });
  });
  return new Promise((r) => { server.listen(port, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}`, close: () => { listeners.forEach((l) => l.end()); server.close(); } })); });
}
module.exports = { start };
if (require.main === module) start(Number(process.argv[2]) || 4310).then((s) => console.log(`Bookings at ${s.url}`));
