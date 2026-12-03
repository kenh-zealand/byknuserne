// worker.js – Byknuserne på Cloudflare Workers.
//
// Spillets filer serveres som Workers static assets (env.ASSETS). Online-rummene
// kører i én Durable Object ("Lobby"), så vært og gæster altid møder hinanden i
// samme instans. Protokollen er den samme som i server.js:
//   klient -> server (første besked): {t:'host'} | {t:'join', code}
//   server -> vært : {t:'room', code} | {t:'guest-join', id} | {t:'guest-leave', id} | {t:'msg', from, data}
//   server -> gæst : {t:'joined', code, id} | {t:'error', code, msg} | {t:'host-left'}
//   vært -> server : JSON med evt. "to": <gæst-id> (ellers til alle gæster) | {t:'kick', id, msg}
//                    binære beskeder sendes til alle gæster (tegne-frames)
//   gæst -> server : vilkårlig JSON, videresendes til værten som {t:'msg', from, data}

import { cleanEntry, insertScore } from '../js/hsrules.js';

const MAX_GUESTS = 2;
const MAX_ROOMS = 500;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // ingen I/O (forveksles med 1/0)

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    if (path.endsWith('/ws')) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Forventede WebSocket', { status: 426 });
      return env.LOBBY.get(env.LOBBY.idFromName('lobby')).fetch(request);
    }
    if (path.endsWith('/highscores')) {
      // Fælles highscore-liste i sin egen Durable Object-instans
      if (request.method !== 'GET' && request.method !== 'POST') return new Response('Metode ikke tilladt', { status: 405 });
      return env.LOBBY.get(env.LOBBY.idFromName('highscores')).fetch(request);
    }
    if (path.endsWith('/net-info')) {
      return Response.json({ server: 'byknuserne', version: 1, host: 'cloudflare' },
        { headers: { 'Cache-Control': 'no-store' } });
    }
    const res = await env.ASSETS.fetch(request);
    // Altid nyeste version af spillet (som server.js)
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', 'no-cache');
    return out;
  },
};

export class Lobby {
  constructor(state, env) {
    this.state = state;
    this.rooms = new Map(); // code -> { code, host, guests: Map<id, ws> }
    this.nextId = 1;
  }

  async fetch(request) {
    if (new URL(request.url).pathname.replace(/\/+$/, '').endsWith('/highscores')) return this.highscores(request);
    const pair = new WebSocketPair();
    const [client, ws] = Object.values(pair);
    ws.accept();
    const conn = { ws, id: this.nextId++, room: null, role: null, closed: false };
    ws.addEventListener('message', (ev) => this.onMessage(conn, ev.data));
    const gone = () => { if (!conn.closed) { conn.closed = true; this.leave(conn); } };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** GET: listen. POST {name, score, monster, level}: indsæt og returnér { list, rank }. */
  async highscores(request) {
    const headers = { 'Cache-Control': 'no-store' };
    let list = (await this.state.storage.get('highscores')) || [];
    if (request.method === 'GET') return Response.json({ list }, { headers });
    const body = await request.text();
    if (body.length > 1000) return new Response('For stor', { status: 413 });
    let entry = null;
    try { entry = cleanEntry(JSON.parse(body)); } catch (_) { /* ugyldig JSON */ }
    if (!entry) return new Response('Ugyldig score', { status: 400 });
    const res = insertScore(list, entry);
    if (res.rank >= 0) await this.state.storage.put('highscores', res.list);
    return Response.json({ list: res.list, rank: res.rank }, { headers });
  }

  send(conn, data) {
    if (conn.closed) return;
    try { conn.ws.send(data); } catch (_) { conn.closed = true; this.leave(conn); }
  }
  sendJSON(conn, obj) { this.send(conn, JSON.stringify(obj)); }
  close(conn) {
    if (conn.closed) return;
    conn.closed = true;
    try { conn.ws.close(1000, ''); } catch (_) { /* allerede lukket */ }
  }

  newCode() {
    if (this.rooms.size >= MAX_ROOMS) return null;
    for (let n = 0; n < 1000; n++) {
      let c = '';
      const r = crypto.getRandomValues(new Uint32Array(4));
      for (let i = 0; i < 4; i++) c += CODE_ALPHABET[r[i] % CODE_ALPHABET.length];
      if (!this.rooms.has(c)) return c;
    }
    return null;
  }

  onMessage(conn, data) {
    const isBinary = typeof data !== 'string';
    const room = conn.room;
    if (!room) {
      if (isBinary) return this.close(conn);
      let m;
      try { m = JSON.parse(data); } catch (_) { return this.close(conn); }
      if (m && m.t === 'host') {
        const code = this.newCode();
        if (!code) return this.sendJSON(conn, { t: 'error', code: 'busy', msg: 'SERVEREN ER FULD' });
        const r = { code, host: conn, guests: new Map() };
        this.rooms.set(code, r);
        conn.room = r; conn.role = 'host';
        return this.sendJSON(conn, { t: 'room', code });
      }
      if (m && m.t === 'join') {
        const code = String(m.code || '').toUpperCase().trim();
        const r = this.rooms.get(code);
        if (!r) { this.sendJSON(conn, { t: 'error', code: 'unknown', msg: 'UKENDT RUMKODE' }); return this.close(conn); }
        if (r.guests.size >= MAX_GUESTS) { this.sendJSON(conn, { t: 'error', code: 'full', msg: 'RUMMET ER FULDT' }); return this.close(conn); }
        r.guests.set(conn.id, conn);
        conn.room = r; conn.role = 'guest';
        this.sendJSON(conn, { t: 'joined', code, id: conn.id });
        return this.sendJSON(r.host, { t: 'guest-join', id: conn.id });
      }
      return this.close(conn);
    }

    if (conn.role === 'host') {
      if (isBinary) { for (const g of room.guests.values()) this.send(g, data); return; }
      let m;
      try { m = JSON.parse(data); } catch (_) { return; }
      if (m && m.t === 'kick') {
        const g = room.guests.get(m.id);
        if (g) { this.sendJSON(g, { t: 'error', code: 'kicked', msg: String(m.msg || 'AFVIST AF VÆRTEN').slice(0, 60) }); this.close(g); this.leave(g); }
        return;
      }
      if (m && m.to != null) { const g = room.guests.get(m.to); if (g) this.send(g, data); return; }
      for (const g of room.guests.values()) this.send(g, data);
      return;
    }

    // gæst -> vært
    if (isBinary) return;
    let m;
    try { m = JSON.parse(data); } catch (_) { return; }
    this.send(room.host, JSON.stringify({ t: 'msg', from: conn.id, data: m }));
  }

  leave(conn) {
    const room = conn.room;
    if (!room) return;
    conn.room = null;
    if (conn.role === 'host') {
      this.rooms.delete(room.code);
      for (const g of room.guests.values()) {
        g.room = null;
        this.sendJSON(g, { t: 'host-left' });
        this.close(g);
      }
    } else if (room.guests.delete(conn.id)) {
      this.sendJSON(room.host, { t: 'guest-leave', id: conn.id });
    }
  }
}
