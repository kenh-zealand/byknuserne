// server.js – Byknuserne-server uden afhængigheder (Node 18+).
//
//   node server.js            (port 8000, eller PORT=... node server.js)
//
// 1) Serverer spillets statiske filer.
// 2) WebSocket-endpoint ".../ws" (egen RFC 6455-implementering) til online-spil:
//    rum med 4-bogstavs kode, én vært + op til 2 gæster. Serveren kører IKKE spillet –
//    den videresender blot beskeder mellem vært og gæster og melder join/leave.
// 3) ".../net-info" svarer med JSON, så klienten kan se, at online-spil er muligt.

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '8000', 10) || 8000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_GUESTS = 2;
const MAX_MESSAGE = 8 * 1024 * 1024;        // største samlede besked fra en klient
const DROP_BINARY_ABOVE = 512 * 1024;       // gæst med så meget i kø: spring tegne-frames over
const PING_EVERY = 15000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // ingen I/O (forveksles med 1/0)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};

// ---------------------------------------------------------------------------
// Statiske filer

function sendPlain(res, status, msg) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(msg);
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch (_) {
    return sendPlain(res, 400, 'Ugyldig adresse');
  }
  if (rel.includes('\0')) return sendPlain(res, 400, 'Ugyldig adresse');
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  // ingen "..", ingen skjulte filer/mapper (.git, .env ...)
  if (parts.some((p) => p === '..' || p.startsWith('.'))) return sendPlain(res, 404, 'Ikke fundet');
  let file = path.resolve(ROOT, ...parts);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return sendPlain(res, 404, 'Ikke fundet');

  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { Location: pathname + '/', 'Cache-Control': 'no-cache' });
        return res.end();
      }
      file = path.join(file, 'index.html');
      return fs.stat(file, (err2, st2) => send(err2, st2));
    }
    send(err, st);
  });

  function send(err, st) {
    if (err || !st.isFile()) return sendPlain(res, 404, 'Ikke fundet');
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }
}

// ---------------------------------------------------------------------------
// Highscore-liste (samme regler som Cloudflare-udgaven, se js/hsrules.js), gemt i highscores.json

const HS_FILE = path.join(ROOT, 'highscores.json');
let hsRules = null;
function hsLoad() {
  try { const l = JSON.parse(fs.readFileSync(HS_FILE, 'utf8')); return Array.isArray(l) ? l : []; } catch (_) { return []; }
}
async function handleHighscores(req, res) {
  hsRules = hsRules || await import('./js/hsrules.js');
  const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  if (req.method === 'GET') return json(200, { list: hsLoad() });
  if (req.method !== 'POST') return sendPlain(res, 405, 'Metode ikke tilladt');
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (c) => { body += c; if (body.length > 1000) req.destroy(); });
  req.on('end', () => {
    let entry = null;
    try { entry = hsRules.cleanEntry(JSON.parse(body)); } catch (_) { /* ugyldig JSON */ }
    if (!entry) return sendPlain(res, 400, 'Ugyldig score');
    const out = hsRules.insertScore(hsLoad(), entry);
    if (out.rank >= 0) fs.writeFileSync(HS_FILE, JSON.stringify(out.list));
    json(200, out);
  });
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://x');
  } catch (_) {
    return sendPlain(res, 400, 'Ugyldig adresse');
  }
  if (url.pathname.endsWith('/highscores')) return handleHighscores(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendPlain(res, 405, 'Metode ikke tilladt');
  if (url.pathname.endsWith('/net-info')) {
    const body = JSON.stringify({ server: 'byknuserne', version: 1, rooms: rooms.size });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  serveStatic(req, res, url.pathname);
});

// ---------------------------------------------------------------------------
// WebSocket (RFC 6455)

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
let nextConnId = 1;

class WsConn {
  constructor(socket) {
    this.id = nextConnId++;
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.fragments = null;   // [Buffer] under en fragmenteret besked
    this.fragOpcode = 0;
    this.fragSize = 0;
    this.closed = false;
    this.alive = true;
    this.onmessage = null;   // (data: string|Buffer, isBinary) => void
    this.onclose = null;
    socket.setNoDelay(true);
    socket.on('data', (d) => this._data(d));
    socket.on('close', () => this._closed());
    socket.on('error', () => this._closed());
    socket.on('end', () => this._closed());
  }

  _data(chunk) {
    if (this.closed) return;
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const rsv = b[0] & 0x70;
      const opcode = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f;
      let off = 2;
      if (rsv) return this.fail(1002, 'RSV-bits ikke understøttet');
      if (!masked) return this.fail(1002, 'Klient-frames skal være maskerede');
      if (len === 126) {
        if (b.length < 4) return;
        len = b.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (b.length < 10) return;
        const hi = b.readUInt32BE(2);
        const lo = b.readUInt32BE(6);
        if (hi !== 0 || lo > MAX_MESSAGE) return this.fail(1009, 'For stor besked');
        len = lo;
        off = 10;
      }
      if (len > MAX_MESSAGE) return this.fail(1009, 'For stor besked');
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4);
      off += 4;
      const payload = Buffer.from(b.subarray(off, off + len)); // kopi
      for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
      this.buf = b.subarray(off + len);
      this._frame(fin, opcode, payload);
      if (this.closed) return;
    }
  }

  _frame(fin, opcode, payload) {
    if (opcode >= 0x8) {
      // kontrol-frames: må ikke fragmenteres, max 125 bytes
      if (!fin || payload.length > 125) return this.fail(1002, 'Ugyldig kontrol-frame');
      if (opcode === 0x8) {
        let code = 1000;
        if (payload.length >= 2) code = payload.readUInt16BE(0);
        if (code === 1005 || code === 1006 || code < 1000) code = 1000;
        this.close(code);
        return;
      }
      if (opcode === 0x9) { this._send(0xA, payload); return; }  // ping -> pong
      if (opcode === 0xA) { this.alive = true; return; }          // pong
      return this.fail(1002, 'Ukendt kontrol-opcode');
    }
    if (opcode === 0x0) {
      if (!this.fragments) return this.fail(1002, 'Uventet fortsættelses-frame');
      this.fragments.push(payload);
      this.fragSize += payload.length;
      if (this.fragSize > MAX_MESSAGE) return this.fail(1009, 'For stor besked');
      if (fin) {
        const data = Buffer.concat(this.fragments);
        const op = this.fragOpcode;
        this.fragments = null;
        this._deliver(op, data);
      }
      return;
    }
    if (opcode !== 0x1 && opcode !== 0x2) return this.fail(1003, 'Ukendt opcode');
    if (this.fragments) return this.fail(1002, 'Ny besked midt i en fragmenteret besked');
    if (!fin) {
      this.fragments = [payload];
      this.fragOpcode = opcode;
      this.fragSize = payload.length;
      return;
    }
    this._deliver(opcode, payload);
  }

  _deliver(opcode, data) {
    this.alive = true;
    if (!this.onmessage) return;
    if (opcode === 0x1) {
      const text = data.toString('utf8');
      this.onmessage(text, false);
    } else {
      this.onmessage(data, true);
    }
  }

  _send(opcode, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let head;
    if (len < 126) {
      head = Buffer.alloc(2);
      head[1] = len;
    } else if (len < 65536) {
      head = Buffer.alloc(4);
      head[1] = 126;
      head.writeUInt16BE(len, 2);
    } else {
      head = Buffer.alloc(10);
      head[1] = 127;
      head.writeUInt32BE(0, 2);
      head.writeUInt32BE(len, 6);
    }
    head[0] = 0x80 | opcode;
    this.socket.write(head);
    if (len) this.socket.write(payload);
  }

  sendText(str) { this._send(0x1, Buffer.from(str, 'utf8')); }
  sendBinary(buf) { this._send(0x2, buf); }
  sendJSON(obj) { this.sendText(JSON.stringify(obj)); }
  get backlog() { return this.socket.writableLength || 0; }

  ping() {
    if (this.closed) return;
    if (!this.alive) { this.terminate(); return; }
    this.alive = false;
    this._send(0x9, Buffer.alloc(0));
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const r = Buffer.from(String(reason).slice(0, 100), 'utf8');
    const p = Buffer.alloc(2 + r.length);
    p.writeUInt16BE(code, 0);
    r.copy(p, 2);
    this._send(0x8, p);
    this.socket.end();
    this._closed();
    setTimeout(() => this.socket.destroy(), 2000).unref();
  }

  fail(code, reason) { this.close(code, reason); }

  terminate() {
    this.socket.destroy();
    this._closed();
  }

  _closed() {
    if (this.closed) return;
    this.closed = true;
    if (this.onclose) this.onclose();
  }
}

server.on('upgrade', (req, socket) => {
  socket.on('error', () => socket.destroy());
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (_) { url = null; }
  const key = req.headers['sec-websocket-key'];
  const upgrade = String(req.headers.upgrade || '').toLowerCase();
  if (!url || !url.pathname.endsWith('/ws') || upgrade !== 'websocket' || !key ||
      req.headers['sec-websocket-version'] !== '13') {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return;
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n',
  );
  const ws = new WsConn(socket);
  conns.add(ws);
  ws.onclose = () => { conns.delete(ws); leave(ws); };
  ws.onmessage = (data, isBinary) => onMessage(ws, data, isBinary);
});

const conns = new Set();
setInterval(() => { for (const c of conns) c.ping(); }, PING_EVERY).unref();

// ---------------------------------------------------------------------------
// Rum: vært + gæster. Protokol (tekst = JSON):
//   klient -> server (første besked): {t:'host'} | {t:'join', code}
//   server -> vært : {t:'room', code} | {t:'guest-join', id} | {t:'guest-leave', id} | {t:'msg', from, data}
//   server -> gæst : {t:'joined', code, id} | {t:'error', code:'unknown'|'full'|'kicked', msg} | {t:'host-left'}
//   vært -> server : JSON med evt. "to": <gæst-id> (ellers til alle gæster) | {t:'kick', id, msg}
//                    binære beskeder sendes til alle gæster (tegne-frames)
//   gæst -> server : vilkårlig JSON, videresendes til værten som {t:'msg', from, data}

const rooms = new Map(); // code -> { code, host: WsConn, guests: Map<id, WsConn> }

function newCode() {
  for (let n = 0; n < 1000; n++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
}

function onMessage(ws, data, isBinary) {
  const room = ws.room;
  if (!room) {
    // første besked bestemmer rollen
    if (isBinary) return ws.close(1003, 'Forventede JSON');
    let m;
    try { m = JSON.parse(data); } catch (_) { return ws.close(1007, 'Ugyldig JSON'); }
    if (m && m.t === 'host') {
      const code = newCode();
      if (!code) return ws.sendJSON({ t: 'error', code: 'busy', msg: 'SERVEREN ER FULD' });
      const r = { code, host: ws, guests: new Map() };
      rooms.set(code, r);
      ws.room = r;
      ws.role = 'host';
      ws.sendJSON({ t: 'room', code });
      log(`rum ${code} oprettet (forbindelse ${ws.id})`);
      return;
    }
    if (m && m.t === 'join') {
      const code = String(m.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) {
        ws.sendJSON({ t: 'error', code: 'unknown', msg: 'UKENDT RUMKODE' });
        return ws.close(1000);
      }
      if (r.guests.size >= MAX_GUESTS) {
        ws.sendJSON({ t: 'error', code: 'full', msg: 'RUMMET ER FULDT' });
        return ws.close(1000);
      }
      r.guests.set(ws.id, ws);
      ws.room = r;
      ws.role = 'guest';
      ws.sendJSON({ t: 'joined', code, id: ws.id });
      r.host.sendJSON({ t: 'guest-join', id: ws.id });
      log(`gæst ${ws.id} tilsluttet rum ${code}`);
      return;
    }
    return ws.close(1008, 'Ukendt rolle');
  }

  if (ws.role === 'host') {
    if (isBinary) {
      for (const g of room.guests.values()) {
        if (g.backlog > DROP_BINARY_ABOVE) continue; // langsom gæst: spring frame over
        g.sendBinary(data);
      }
      return;
    }
    let m;
    try { m = JSON.parse(data); } catch (_) { return; }
    if (m && m.t === 'kick') {
      const g = room.guests.get(m.id);
      if (g) {
        g.sendJSON({ t: 'error', code: 'kicked', msg: String(m.msg || 'AFVIST AF VÆRTEN').slice(0, 60) });
        g.close(1000);
      }
      return;
    }
    if (m && m.to != null) {
      const g = room.guests.get(m.to);
      if (g) g.sendText(data);
      return;
    }
    for (const g of room.guests.values()) g.sendText(data);
    return;
  }

  // gæst -> vært
  if (isBinary) return;
  let m;
  try { m = JSON.parse(data); } catch (_) { return; }
  room.host.sendText(JSON.stringify({ t: 'msg', from: ws.id, data: m }));
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  ws.room = null;
  if (ws.role === 'host') {
    rooms.delete(room.code);
    for (const g of room.guests.values()) {
      g.room = null;
      g.sendJSON({ t: 'host-left' });
      g.close(1000);
    }
    log(`rum ${room.code} lukket`);
  } else if (room.guests.delete(ws.id)) {
    if (!room.host.closed) room.host.sendJSON({ t: 'guest-leave', id: ws.id });
    log(`gæst ${ws.id} forlod rum ${room.code}`);
  }
}

function log(msg) {
  console.log(new Date().toISOString().slice(11, 19) + ' ' + msg);
}

// ---------------------------------------------------------------------------

server.listen(PORT, HOST, () => {
  console.log(`Byknuserne kører på http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  på netværket: http://${a.address}:${PORT}`);
    }
  }
});
