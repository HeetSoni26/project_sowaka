const http = require('http'), fs = require('fs'), crypto = require('crypto');
const { WebSocketServer } = require('ws'), QR = require('qrcode');
const QUESTIONS = `Pineapple belongs on pizza
I reply to messages within five minutes
Meetings before 10am should be illegal
I have more than 20 tabs open right now
Tea beats coffee
I would take a four-day week with longer days
I have pretended my internet was bad to leave a call
Camera-off meetings are better
I read the whole email before replying
I would rather work from the office on Friday than Monday
A hot dog is a sandwich
I have eaten lunch at my desk this week
I set more than one alarm every morning
Music helps me focus
I have sent a message to the wrong chat
I would survive a week without my phone
Deadlines make my work better
I talk to my code, laptop or printer
Mornings are my best hours
I have laughed at a joke I did not hear`.split('\n');
const ROUND_MS = +process.env.ROUND_MS || 20000, TEAM_ROUNDS = 6, FINAL_ROUNDS = 3;
const rooms = new Map();
const page = fs.readFileSync(__dirname + '/index.html');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/qr') {
    const svg = await QR.toString(String(url.searchParams.get('u')).slice(0, 200), { type: 'svg', margin: 1 });
    res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(svg);
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(page);
});

const list = r => [...r.players.values()];
const send = (p, m) => p.ws && p.ws.readyState === 1 && p.ws.send(JSON.stringify(m));

function view(r, p) {
  const board = list(r).filter(x => x.alive).sort((a, b) => b.total - a.total);
  return {
    code: r.code, phase: r.phase, mode: r.mode, round: r.round, final: r.final,
    q: r.q, left: Math.max(0, r.ends - Date.now()), split: r.split,
    count: r.players.size, answered: list(r).filter(x => x.vote !== null).length,
    alive: board.length, names: r.phase === 'lobby' ? list(r).map(x => x.name) : [],
    top: board.slice(0, 8).map(x => ({ name: x.name, total: x.total })),
    me: { name: p.name, host: p.id === r.host, alive: p.alive, vote: p.vote, guess: p.guess,
      points: p.points, others: p.others, total: p.total, rank: board.indexOf(p) + 1 }
  };
}
const broadcast = r => list(r).forEach(p => send(p, view(r, p)));

function ask(r) {
  if (!r.deck.length) r.deck = [...QUESTIONS].sort(() => Math.random() - .5);
  Object.assign(r, { phase: 'ask', q: r.deck.pop(), round: r.round + 1, split: null, ends: Date.now() + ROUND_MS });
  list(r).forEach(p => Object.assign(p, { vote: null, guess: null, points: 0 }));
  clearTimeout(r.timer); r.timer = setTimeout(() => reveal(r), ROUND_MS);
  broadcast(r);
}

function reveal(r) {
  if (r.phase !== 'ask') return;
  clearTimeout(r.timer); r.phase = 'reveal';
  const voters = list(r).filter(p => p.vote !== null);
  const yes = voters.filter(p => p.vote).length;
  r.split = voters.length ? Math.round(100 * yes / voters.length) : 0;
  // You are scored against everyone else, so your own vote can't help your guess.
  for (const p of voters) {
    if (!p.alive || voters.length < 2) continue;
    const others = 100 * (yes - (p.vote ? 1 : 0)) / (voters.length - 1);
    p.others = Math.round(others);
    p.points = Math.round(100 - Math.abs(p.guess - others));
    p.total += p.points;
  }
  broadcast(r);
}

function next(r) {
  const alive = list(r).filter(p => p.alive);
  if (r.mode === 'team' && r.round >= TEAM_ROUNDS) r.phase = 'done';
  else if (r.mode === 'cup' && r.final >= FINAL_ROUNDS) r.phase = 'done';
  else if (r.mode === 'cup') {
    if (r.final) r.final++;
    else {
      alive.sort((a, b) => b.points - a.points || b.total - a.total);
      const keep = alive.length > 4 ? Math.max(4, Math.ceil(alive.length / 2)) : alive.length;
      alive.slice(keep).forEach(p => p.alive = false);
      if (keep <= 4) { r.final = 1; alive.slice(0, keep).forEach(p => p.total = 0); }
    }
    return ask(r);
  } else return ask(r);
  broadcast(r);
}

new WebSocketServer({ server, maxPayload: 1024 }).on('connection', ws => {
  let r, p;
  ws.isAlive = true; ws.on('pong', () => ws.isAlive = true);
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    if (m.type === 'create' || m.type === 'join') {
      if (p) return;
      const name = String(m.name || '').trim().slice(0, 16);
      let room = rooms.get(String(m.code || '').toUpperCase());
      if (m.type === 'create') {
        let code; do code = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[crypto.randomInt(23)]).join(''); while (rooms.has(code));
        room = { code, players: new Map(), phase: 'lobby', round: 0, final: 0, deck: [], ends: 0, mode: 'team' };
      }
      if (!room) return ws.send(JSON.stringify({ error: 'No room with that code. Check the host’s screen.' }));
      let player = room.players.get(m.token);
      if (!player) {
        if (!name) return ws.send(JSON.stringify({ error: 'Enter your name first.' }));
        player = { id: crypto.randomUUID(), name, total: 0, points: 0, vote: null, guess: null,
          alive: !(room.mode === 'cup' && room.phase !== 'lobby') };
        room.players.set(player.id, player);
        if (m.type === 'create') { room.host = player.id; rooms.set(room.code, room); }
      }
      r = room; p = player; p.ws = ws; r.used = Date.now();
      ws.send(JSON.stringify({ token: p.id, code: r.code }));
      return broadcast(r);
    }
    if (!p) return;
    r.used = Date.now();
    if (m.type === 'answer' && r.phase === 'ask' && p.vote === null) {
      const g = Number(m.guess);
      if (typeof m.vote !== 'boolean' || !(g >= 0 && g <= 100)) return;
      p.vote = m.vote; p.guess = g;
      if (list(r).every(x => x.vote !== null || x.ws.readyState !== 1)) return reveal(r);
      return broadcast(r);
    }
    if (p.id !== r.host) return;
    if (m.type === 'start' && r.phase === 'lobby') {
      if (r.players.size < 3) return send(p, { error: 'You need at least 3 players.' });
      r.mode = m.mode === 'cup' ? 'cup' : 'team';
      if (r.mode === 'cup' && r.players.size <= 4) r.final = 1;
      ask(r);
    } else if (m.type === 'skip') reveal(r);
    else if (m.type === 'next' && r.phase === 'reveal') next(r);
    else if (m.type === 'again' && r.phase === 'done') {
      Object.assign(r, { phase: 'lobby', round: 0, final: 0 });
      list(r).forEach(x => Object.assign(x, { total: 0, alive: true, vote: null }));
      broadcast(r);
    }
  });
});
setInterval(() => {
  for (const [code, r] of rooms) if (Date.now() - r.used > 36e5) rooms.delete(code);
}, 6e4);
const wsPing = setInterval(() => rooms.forEach(r => list(r).forEach(p => p.ws.readyState === 1 && p.ws.ping())), 25000);
server.listen(process.env.PORT || 3000, () => console.log('Read the Room on', process.env.PORT || 3000));
