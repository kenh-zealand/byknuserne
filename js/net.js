// net.js – online-spil: forbindelse til server.js, optagelse/afspilning af tegning og input-kodning.
//
// Model: værten kører hele simuleringen. Gæster sender deres input (bitmaske) til værten.
// Værten optager hver tegnet frame gennem en "tee"-kontekst (tegner på den rigtige canvas OG
// optager kaldene), koder dem binært, komprimerer (deflate) og sender ~30 gange i sekundet.
// Gæsten afspiller tegnelisten på sin egen canvas med sine egne, lokalt genererede sprites.
//
// Billedkilder i drawImage oversættes til id'er, som defineres én gang med en tekstbesked:
//   {i, k, f}      sprite-canvas: sprites.get(k)[f]
//   {i, u}         <img> (fx assets/img/clouds.png) – relativ URL
//   {i, w, h, p}   ukendt lille canvas (fx bogstaver fra drawText): rå RGBA i base64
//   {i, w, h, png} ukendt stor canvas: PNG-dataURL
// Strenge (farver, lydnavne, ...) defineres tilsvarende med {s: id, v: tekst}.

// ---------------------------------------------------------------------------
// Server / forbindelse

function baseDir() {
  return new URL('.', location.href);
}

export function wsUrl() {
  const u = new URL('ws', baseDir());
  u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return u.href;
}

let serverCheck = null;
/** Promise<boolean>: kører siden fra server.js (så online-spil er muligt)? */
export function checkServer() {
  if (!serverCheck) {
    serverCheck = (async () => {
      if (typeof WebSocket === 'undefined' || location.protocol === 'file:') return false;
      try {
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(() => ctl && ctl.abort(), 4000);
        const r = await fetch(new URL('net-info', baseDir()).href, { cache: 'no-store', signal: ctl && ctl.signal });
        clearTimeout(timer);
        if (!r.ok) return false;
        const j = await r.json();
        return !!(j && j.server === 'byknuserne');
      } catch (_) {
        return false;
      }
    })();
  }
  return serverCheck;
}

/**
 * Åbn en WebSocket og send første besked (rollen). Returnerer et lille objekt:
 *   { sendJSON(obj), sendBinary(buf), close(), bufferedAmount, bytesIn, open }
 * handlers: onJSON(msg), onBinary(ArrayBuffer), onClose(reason)
 */
export function openConnection(first, handlers) {
  const conn = {
    ws: null, open: false, closed: false, bytesIn: 0, bytesOut: 0,
    sendJSON(obj) {
      if (!conn.open) return;
      const s = JSON.stringify(obj);
      conn.bytesOut += s.length;
      conn.ws.send(s);
    },
    sendBinary(buf) {
      if (!conn.open) return;
      conn.bytesOut += buf.byteLength;
      conn.ws.send(buf);
    },
    get bufferedAmount() { return conn.ws ? conn.ws.bufferedAmount : 0; },
    close() {
      if (conn.closed) return;
      conn.closed = true;
      try { conn.ws.close(1000); } catch (_) { /* ignorer */ }
    },
  };
  let ws;
  try {
    ws = new WebSocket(wsUrl());
  } catch (e) {
    setTimeout(() => handlers.onClose && handlers.onClose('KAN IKKE FORBINDE TIL SERVEREN'), 0);
    conn.closed = true;
    return conn;
  }
  conn.ws = ws;
  ws.binaryType = 'arraybuffer';
  const timeout = setTimeout(() => {
    if (!conn.open) { try { ws.close(); } catch (_) { /* */ } }
  }, 8000);
  ws.onopen = () => {
    clearTimeout(timeout);
    conn.open = true;
    conn.sendJSON(first);
  };
  ws.onmessage = (ev) => {
    if (typeof ev.data === 'string') {
      conn.bytesIn += ev.data.length;
      let m;
      try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (handlers.onJSON) handlers.onJSON(m);
    } else {
      conn.bytesIn += ev.data.byteLength;
      if (handlers.onBinary) handlers.onBinary(ev.data);
    }
  };
  ws.onclose = () => {
    clearTimeout(timeout);
    const wasOpen = conn.open;
    conn.open = false;
    const self = conn.closed;
    conn.closed = true;
    if (!self && handlers.onClose) {
      handlers.onClose(wasOpen ? 'FORBINDELSEN BLEV AFBRUDT' : 'KAN IKKE FORBINDE TIL SERVEREN');
    }
  };
  ws.onerror = () => { /* onclose følger */ };
  return conn;
}

// ---------------------------------------------------------------------------
// Input som bitmaske

const HELD = ['left', 'right', 'up', 'down', 'punch', 'jump'];
const PRESSED = ['punchPressed', 'jumpPressed', 'leftPressed', 'rightPressed', 'upPressed', 'downPressed',
  'startPressed', 'pausePressed', 'tauntPressed'];
export const HELD_MASK = (1 << HELD.length) - 1;

export function encodeInput(st) {
  let b = 0;
  HELD.forEach((k, i) => { if (st[k]) b |= 1 << i; });
  PRESSED.forEach((k, i) => { if (st[k]) b |= 1 << (i + HELD.length); });
  return b;
}

export function decodeInput(b) {
  const st = {};
  HELD.forEach((k, i) => { st[k] = !!(b & (1 << i)); });
  PRESSED.forEach((k, i) => { st[k] = !!(b & (1 << (i + HELD.length))); });
  st.mutePressed = false;
  st.musicPressed = false;
  return st;
}

/** Slå alle tre tastatur-/gamepad-slots sammen til én spiller (gæstens styring). */
export function mergeInputs(list) {
  const out = {};
  for (const st of list) {
    for (const k of Object.keys(st)) out[k] = out[k] || !!st[k];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Binært tegneformat

const OP = {
  FILLRECT: 1, FILLSTYLE: 2, ALPHA: 3, SAVE: 4, RESTORE: 5, TRANSLATE: 6, SCALE: 7,
  IMG3: 8, IMG5: 9, IMG9: 10, SETTRANSFORM: 11, SMOOTH: 12, PROP: 13, PROPNUM: 14,
  CALL: 15, FILLTEXT: 16,
};
const FIX = 4; // koordinater som int16 med 1/4 px opløsning

// tilstande sendes som et tal i frame-headeren
export const STATE_CODES = ['title', 'select', 'city', 'game', 'pause', 'gameover', 'lobby'];

class ByteWriter {
  constructor(size = 16384) {
    this.buf = new ArrayBuffer(size);
    this.dv = new DataView(this.buf);
    this.n = 0;
  }
  reset() { this.n = 0; }
  need(k) {
    if (this.n + k <= this.buf.byteLength) return;
    let size = this.buf.byteLength * 2;
    while (size < this.n + k) size *= 2;
    const nb = new ArrayBuffer(size);
    new Uint8Array(nb).set(new Uint8Array(this.buf, 0, this.n));
    this.buf = nb;
    this.dv = new DataView(nb);
  }
  u8(v) { this.need(1); this.dv.setUint8(this.n, v); this.n += 1; }
  u16(v) { this.need(2); this.dv.setUint16(this.n, v, true); this.n += 2; }
  f32(v) { this.need(4); this.dv.setFloat32(this.n, v, true); this.n += 4; }
  c(v) { // koordinat
    let x = Math.round((+v || 0) * FIX);
    if (x > 32767) x = 32767; else if (x < -32768) x = -32768;
    this.need(2); this.dv.setInt16(this.n, x, true); this.n += 2;
  }
  bytes() { return new Uint8Array(this.buf, 0, this.n).slice(); }
}

function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

function unb64(str) {
  const s = atob(str);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

async function deflate(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const CAN_COMPRESS = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

// ---------------------------------------------------------------------------
// Værtens optager: en "tee"-kontekst, der tegner på den rigtige kontekst og optager kaldene.

export function createRecorder(real, sprites) {
  const w = new ByteWriter();
  const strIds = new Map();
  const imgIds = new Map();   // kilde -> id
  const spriteRef = new Map(); // sprite-canvas -> {k, f}
  for (const k of sprites.keys()) {
    sprites.get(k).forEach((c, f) => { if (!spriteRef.has(c)) spriteRef.set(c, { k, f }); });
  }
  const defsLog = [];   // alle definitioner (sendes til nye gæster)
  let newDefs = [];     // definitioner siden sidste frame

  function str(s) {
    s = String(s);
    let id = strIds.get(s);
    if (id === undefined) {
      id = strIds.size;
      strIds.set(s, id);
      const d = { s: id, v: s };
      defsLog.push(d);
      newDefs.push(d);
    }
    return id;
  }

  function relUrl(src) {
    const base = baseDir().href;
    return src.startsWith(base) ? src.slice(base.length) : src;
  }

  function imgId(src) {
    let id = imgIds.get(src);
    if (id !== undefined) return id;
    let d = null;
    const ref = spriteRef.get(src);
    if (ref) {
      d = { k: ref.k, f: ref.f };
    } else if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
      d = { u: relUrl(src.currentSrc || src.src) };
    } else {
      const wd = src.width | 0;
      const ht = src.height | 0;
      d = { w: wd, h: ht };
      try {
        let c2 = src;
        if (!src.getContext) {
          c2 = document.createElement('canvas');
          c2.width = wd; c2.height = ht;
          c2.getContext('2d').drawImage(src, 0, 0);
        }
        if (wd * ht <= 128 * 128) {
          const data = c2.getContext('2d').getImageData(0, 0, wd, ht).data;
          d.p = b64(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        } else if (c2.toDataURL) {
          d.png = c2.toDataURL('image/png');
        }
      } catch (_) { /* tom kilde */ }
    }
    id = imgIds.size;
    imgIds.set(src, id);
    d.i = id;
    defsLog.push(d);
    newDefs.push(d);
    return id;
  }

  const tee = {
    canvas: real.canvas,
    get fillStyle() { return real.fillStyle; },
    set fillStyle(v) {
      real.fillStyle = v;
      if (typeof v === 'string') { w.u8(OP.FILLSTYLE); w.u16(str(v)); }
    },
    get globalAlpha() { return real.globalAlpha; },
    set globalAlpha(v) {
      real.globalAlpha = v;
      w.u8(OP.ALPHA); w.u8(Math.max(0, Math.min(255, Math.round(+v * 255) || 0)));
    },
    get imageSmoothingEnabled() { return real.imageSmoothingEnabled; },
    set imageSmoothingEnabled(v) { real.imageSmoothingEnabled = v; w.u8(OP.SMOOTH); w.u8(v ? 1 : 0); },
    fillRect(x, y, wd, ht) {
      real.fillRect(x, y, wd, ht);
      w.u8(OP.FILLRECT); w.c(x); w.c(y); w.c(wd); w.c(ht);
    },
    save() { real.save(); w.u8(OP.SAVE); },
    restore() { real.restore(); w.u8(OP.RESTORE); },
    translate(x, y) { real.translate(x, y); w.u8(OP.TRANSLATE); w.c(x); w.c(y); },
    scale(x, y) { real.scale(x, y); w.u8(OP.SCALE); w.f32(x); w.f32(y); },
    setTransform(a, b, c, d, e, f) {
      if (typeof a === 'object' && a) ({ a, b, c, d, e, f } = a);
      real.setTransform(a, b, c, d, e, f);
      w.u8(OP.SETTRANSFORM);
      for (const v of [a, b, c, d, e, f]) w.f32(+v || 0);
    },
    drawImage(src, ...a) {
      real.drawImage(src, ...a);
      const id = imgId(src);
      if (a.length === 2) { w.u8(OP.IMG3); w.u16(id); w.c(a[0]); w.c(a[1]); }
      else if (a.length === 4) { w.u8(OP.IMG5); w.u16(id); for (const v of a) w.c(v); }
      else if (a.length === 8) { w.u8(OP.IMG9); w.u16(id); for (const v of a) w.c(v); }
    },
    fillText(t, x, y) {
      real.fillText(t, x, y);
      w.u8(OP.FILLTEXT); w.u16(str(t)); w.c(x); w.c(y);
    },
  };
  // øvrige streng-egenskaber
  for (const p of ['font', 'textBaseline', 'textAlign', 'strokeStyle', 'globalCompositeOperation', 'lineCap', 'lineJoin']) {
    Object.defineProperty(tee, p, {
      get() { return real[p]; },
      set(v) { real[p] = v; if (typeof v === 'string') { w.u8(OP.PROP); w.u16(str(p)); w.u16(str(v)); } },
    });
  }
  for (const p of ['lineWidth', 'miterLimit']) {
    Object.defineProperty(tee, p, {
      get() { return real[p]; },
      set(v) { real[p] = v; w.u8(OP.PROPNUM); w.u16(str(p)); w.f32(+v || 0); },
    });
  }
  // øvrige metoder med tal-argumenter
  for (const m of ['clearRect', 'strokeRect', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'rect', 'arc',
    'fill', 'stroke', 'rotate', 'transform', 'resetTransform', 'quadraticCurveTo', 'bezierCurveTo', 'ellipse', 'clip']) {
    tee[m] = (...a) => {
      real[m](...a);
      const nums = a.filter((v) => typeof v === 'number' || typeof v === 'boolean');
      w.u8(OP.CALL); w.u16(str(m)); w.u8(nums.length);
      for (const v of nums) w.f32(+v);
    };
  }
  // read-through for alt andet (fx getImageData, measureText)
  const proxy = new Proxy(tee, {
    get(t, k) {
      if (k in t) return t[k];
      const v = real[k];
      return typeof v === 'function' ? v.bind(real) : v;
    },
    set(t, k, v) {
      if (k in t) t[k] = v; else real[k] = v;
      return true;
    },
  });

  let meta = null;
  return {
    ctx: proxy,
    /** Start optagelse af en frame. */
    begin(state, music, sfx) {
      w.reset();
      meta = { state, music, sfx };
      w.u8(Math.max(0, STATE_CODES.indexOf(state)));
      w.u8(music ? 1 : 0);
      const list = sfx.slice(0, 255);
      w.u8(list.length);
      for (const s of list) w.u16(str(s));
    },
    /** Afslut: returnerer { defs: [...nye definitioner], bytes: Uint8Array } */
    end() {
      const out = { defs: newDefs, bytes: w.bytes(), meta };
      newDefs = [];
      return out;
    },
    allDefs() { return defsLog.slice(); },
  };
}

/** Pak en optaget frame til en binær besked (komprimeret, hvis muligt). */
export async function packFrame(bytes) {
  if (CAN_COMPRESS) {
    try {
      const z = await deflate(bytes);
      const out = new Uint8Array(z.length + 1);
      out[0] = 2;
      out.set(z, 1);
      return out;
    } catch (_) { /* send rå */ }
  }
  const out = new Uint8Array(bytes.length + 1);
  out[0] = 1;
  out.set(bytes, 1);
  return out;
}

// ---------------------------------------------------------------------------
// Gæstens afspiller

export function createPlayer(sprites) {
  const strs = [];
  const imgs = [];
  let chain = Promise.resolve();
  let latest = null; // { bytes, state, music, sfx }

  function define(d) {
    if (d.s !== undefined) { strs[d.s] = d.v; return; }
    if (d.i === undefined) return;
    if (d.k !== undefined) {
      const frames = sprites.get(d.k);
      imgs[d.i] = frames[(d.f | 0) % frames.length];
    } else if (d.u !== undefined) {
      const im = new Image();
      im.src = d.u;
      imgs[d.i] = im;
    } else if (d.p !== undefined && d.w > 0 && d.h > 0) {
      const c = document.createElement('canvas');
      c.width = d.w; c.height = d.h;
      const px = unb64(d.p);
      if (px.length === d.w * d.h * 4) {
        const id = new ImageData(new Uint8ClampedArray(px.buffer), d.w, d.h);
        c.getContext('2d').putImageData(id, 0, 0);
      }
      imgs[d.i] = c;
    } else if (d.png) {
      const im = new Image();
      im.src = d.png;
      imgs[d.i] = im;
    } else {
      const c = document.createElement('canvas');
      c.width = Math.max(1, d.w | 0); c.height = Math.max(1, d.h | 0);
      imgs[d.i] = c;
    }
  }

  function parseHeader(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const state = STATE_CODES[dv.getUint8(0)] || 'game';
    const music = dv.getUint8(1) === 1;
    const n = dv.getUint8(2);
    const sfx = [];
    let o = 3;
    for (let i = 0; i < n; i++) { const s = strs[dv.getUint16(o, true)]; if (s) sfx.push(s); o += 2; }
    return { state, music, sfx, start: o };
  }

  function usable(im) {
    if (!im) return false;
    if (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) return im.complete && im.naturalWidth > 0;
    return true;
  }

  function draw(ctx) {
    if (!latest) return false;
    const bytes = latest.bytes;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let o = latest.start;
    const end = bytes.byteLength;
    const c = () => { const v = dv.getInt16(o, true) / FIX; o += 2; return v; };
    const f = () => { const v = dv.getFloat32(o, true); o += 4; return v; };
    const u16 = () => { const v = dv.getUint16(o, true); o += 2; return v; };
    let depth = 0;
    ctx.save();
    try {
      while (o < end) {
        const op = dv.getUint8(o++);
        switch (op) {
          case OP.FILLRECT: ctx.fillRect(c(), c(), c(), c()); break;
          case OP.FILLSTYLE: { const s = strs[u16()]; if (s !== undefined) ctx.fillStyle = s; break; }
          case OP.ALPHA: ctx.globalAlpha = dv.getUint8(o++) / 255; break;
          case OP.SAVE: ctx.save(); depth++; break;
          case OP.RESTORE: if (depth > 0) { ctx.restore(); depth--; } break;
          case OP.TRANSLATE: ctx.translate(c(), c()); break;
          case OP.SCALE: ctx.scale(f(), f()); break;
          case OP.SETTRANSFORM: ctx.setTransform(f(), f(), f(), f(), f(), f()); break;
          case OP.SMOOTH: ctx.imageSmoothingEnabled = dv.getUint8(o++) === 1; break;
          case OP.IMG3: { const im = imgs[u16()]; const x = c(); const y = c(); if (usable(im)) ctx.drawImage(im, x, y); break; }
          case OP.IMG5: {
            const im = imgs[u16()]; const a = [c(), c(), c(), c()];
            if (usable(im)) ctx.drawImage(im, a[0], a[1], a[2], a[3]);
            break;
          }
          case OP.IMG9: {
            const im = imgs[u16()]; const a = [c(), c(), c(), c(), c(), c(), c(), c()];
            if (usable(im)) ctx.drawImage(im, a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]);
            break;
          }
          case OP.PROP: { const k = strs[u16()]; const v = strs[u16()]; if (k && v !== undefined) ctx[k] = v; break; }
          case OP.PROPNUM: { const k = strs[u16()]; const v = f(); if (k) ctx[k] = v; break; }
          case OP.CALL: {
            const m = strs[u16()]; const n = dv.getUint8(o++); const a = [];
            for (let i = 0; i < n; i++) a.push(f());
            if (m && typeof ctx[m] === 'function') ctx[m](...a);
            break;
          }
          case OP.FILLTEXT: { const t = strs[u16()]; const x = c(); const y = c(); if (t !== undefined) ctx.fillText(t, x, y); break; }
          default: o = end; // ukendt -> stop
        }
      }
    } catch (e) {
      // ødelagt/afkortet frame: tegn hvad vi nåede
    }
    while (depth-- > 0) ctx.restore();
    ctx.restore();
    return true;
  }

  return {
    define(list) { for (const d of list) define(d); },
    /** Modtag en binær frame. onFrame(meta) kaldes, når den er klar (i rækkefølge). */
    receive(buf, onFrame) {
      const u8 = new Uint8Array(buf);
      if (!u8.length) return;
      const kind = u8[0];
      const body = u8.subarray(1);
      chain = chain.then(async () => {
        const bytes = kind === 2 ? await inflate(body) : body;
        const h = parseHeader(bytes);
        latest = { bytes, start: h.start, state: h.state, music: h.music };
        if (onFrame) onFrame(h);
      }).catch(() => { /* spring frame over */ });
    },
    draw,
    get state() { return latest ? latest.state : null; },
    get hasFrame() { return !!latest; },
  };
}
