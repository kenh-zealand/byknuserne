// main.js – motor: skalering, fast tidsskridt, tilstande, HUD, lyd.
//
// Debug-URL-parametre (beholdes til integration/test):
//   ?state=title|select|city|game|pause|gameover   spring direkte til en tilstand
//   &level=N          start på by/dag N (standard 1)
//   &p=grus,slimo     monstre for slot 0,1,2 (tom plads = ingen spiller, fx p=,volt)
//   &mute=1           start lydløst
//   &debug=1          vis tilstand/FPS i hjørnet
//   &ff=N             spol N tidsskridt frem ved start (til screenshots i headless browser)
// Konsollen: window.byknuserne giver adgang til motorens tilstand.

import { loadSprites, drawText, textWidth } from './sprites.js';
import { createWorld } from './world.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { VERSION } from './version.js';
import { statsFor } from './monsters.js';
import { createHighscores } from './highscores.js';
import { qualifies, NAME_MAX } from './hsrules.js';
import { GUIDE_PAGES } from './guide.js';
import {
  checkServer, openConnection, createRecorder, packFrame, createPlayer,
  encodeInput, decodeInput, mergeInputs, HELD_MASK,
} from './net.js';

const W = 384;
const H = 216;
const STEP = 1 / 60;
const START_LIVES = 3;
const MONSTERS = ['grus', 'slimo', 'volt'];
const MONSTER_INFO = {
  grus: { name: 'GRUS', desc: ['STENGOLEM MED', 'GLØDENDE REVNER'], color: '#ff9a3c' },
  slimo: { name: 'SLIMO', desc: ['SLIM-BLÆKSPRUTTE', 'MED TRE ØJNE'], color: '#6ee05a' },
  volt: { name: 'VOLT', desc: ['ROBOT-KRABBE', 'MED LYNANTENNE'], color: '#c48cff' },
};
const SLOT_COLORS = ['#ff5a5a', '#5aa8ff', '#ffd84a'];
const SLOT_KEYS = ['F', 'O', 'NUM1 / .'];
const MUSIC_STATES = new Set(['title', 'select', 'game', 'lobby', 'join']);
const MENU = ['SPIL PÅ SAMME PC', 'OPRET ONLINE SPIL', 'DELTAG I ONLINE SPIL', 'FJENDER OG BONUSSER', 'HIGHSCORES'];
const NAME_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ0123456789 ';   // arkade-indtastning (op/ned)
const SEND_INTERVAL = 1000 / 30; // tegne-frames til gæster pr. sekund

// ---------------------------------------------------------------------------
// Canvas og skalering
const canvas = document.getElementById('game');
const realCtx = canvas.getContext('2d');
realCtx.imageSmoothingEnabled = false;
// ctx peger på den rigtige kontekst – eller på net-optagerens "tee", når værten sender en frame
let ctx = realCtx;

function fit() {
  const r = Math.min(window.innerWidth / W, window.innerHeight / H);
  // Største heltalsfaktor, så pixels er skarpe. Under 2x (fx indlejret på keha.dk)
  // fylder vi i stedet rammen ud, så spillet ikke drukner i sorte kanter.
  const s = r >= 2 ? Math.floor(r) : r;
  canvas.style.width = Math.round(W * s) + 'px';
  canvas.style.height = Math.round(H * s) + 'px';
}
window.addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------------------
// Moduler
const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';

const sprites = loadSprites();
const input = createInput();
const audio = createAudio();

function store(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, val);
  } catch (_) { /* privat vindue o.l. */ }
  return null;
}

let muted = params.get('mute') === '1' || store('byknuserne_muted') === '1';
let musicEnabled = store('byknuserne_music') !== '0';
audio.setMuted(muted);

function sfx(name) {
  audio.sfx(name);
  if (net.mode === 'host') net.pendingSfx.push(name);
}

function unlockAudio() {
  audio.unlock();
  updateMusic();
}
window.addEventListener('keydown', unlockAudio);
window.addEventListener('pointerdown', unlockAudio);

// ---------------------------------------------------------------------------
// Spiltilstand
const g = {
  state: 'title',
  t: 0,              // frames i nuværende tilstand
  frame: 0,          // frames i alt
  level: 1,
  roster: [null, null, null], // pr. slot: { monster, name, score, lives } – føres videre mellem byer
  everPlayed: [false, false, false],
  world: null,
  sel: null,
  cleared: false,
  overT: 0,
  error: null,
  fps: 60,
  menu: 0,           // valgt punkt på titelskærmen
  netErr: '',        // fejltekst til 'neterror'
};
window.byknuserne = g;
g.__setState = (st) => setState(st);   // bruges af automatiske tests

// Online-tilstand
const net = {
  available: null,   // kører vi fra server.js? (null = ved ikke endnu)
  mode: null,        // null | 'host' | 'guest'
  conn: null,
  status: '',
  // vært
  code: '',
  guests: new Map(), // id -> { id, slot, held, pressed }
  pendingSfx: [],
  recorder: null,
  sending: false,
  lastSend: 0,
  toasts: [],        // { text, t }
  // gæst
  player: null,
  slot: -1,
  hostMusic: false,
  lastHeld: -1,
  joinCode: '',
  joinErr: '',
  // statistik
  rate: { inPerSec: 0, outPerSec: 0, lastIn: 0, lastOut: 0, t: 0 },
};
g.net = net;
checkServer().then((ok) => { net.available = ok; });
const hs = createHighscores();
hs.load();

function setState(s) {
  g.state = s;
  g.t = 0;
  updateMusic();
}

function updateMusic() {
  const on = g.state === 'guest' ? net.hostMusic : MUSIC_STATES.has(g.state);
  audio.music(musicEnabled && on);
}

function monsterName(id) {
  return (MONSTER_INFO[id] && MONSTER_INFO[id].name) || String(id).toUpperCase();
}

function rosterSlots() {
  const out = [];
  g.roster.forEach((r, slot) => {
    if (r && r.lives > 0) out.push({ slot, monster: r.monster, score: r.score, lives: r.lives });
  });
  return out;
}

function newSelect(preJoin = []) {
  g.sel = [0, 1, 2].map((s) => ({ joined: preJoin.includes(s), idx: s % MONSTERS.length, ready: false }));
  g.sel.goT = 0;
}

function startRun(monstersBySlot, level = 1) {
  g.roster = [null, null, null];
  g.everPlayed = [false, false, false];
  monstersBySlot.forEach((m, s) => {
    if (m) {
      g.roster[s] = { monster: m, name: monsterName(m), score: 0, lives: START_LIVES };
      g.everPlayed[s] = true;
    }
  });
  g.level = level;
  beginCity(false);
}

function beginCity(cleared) {
  g.world = createWorld({ level: g.level, sprites, players: rosterSlots() });
  g.cleared = cleared;
  g.overT = 0;
  setState('city');
  sfx('levelup');
}

function syncRoster() {
  const ps = (g.world && g.world.players) || [];
  for (let s = 0; s < 3; s++) {
    const p = ps[s];
    if (!p) continue;
    g.roster[s] = { monster: p.monster, name: p.name || monsterName(p.monster), score: p.score | 0, lives: p.lives | 0 };
    g.everPlayed[s] = true;
  }
}

function nextFreeMonster(slot) {
  const used = new Set();
  const ps = (g.world && g.world.players) || [];
  ps.forEach((p, s) => { if (p && p.active && s !== slot) used.add(p.monster); });
  const prev = g.roster[slot] && g.roster[slot].monster;
  if (prev && !used.has(prev)) return prev;
  return MONSTERS.find((m) => !used.has(m)) || MONSTERS[slot % MONSTERS.length];
}

// ---------------------------------------------------------------------------
// Opdatering pr. tilstand (kaldes 60 gange/sek.)

function update() {
  const inp = input.poll();
  g.t++;
  g.frame++;
  if (net.mode === 'host') applyGuestInputs(inp);

  const i0 = inp[0];
  const typing = g.state === 'hsname' || g.state === 'join';   // M/N er bogstaver, mens man skriver
  if (i0.mutePressed && !typing) {
    muted = !muted;
    audio.setMuted(muted);
    store('byknuserne_muted', muted ? '1' : '0');
  }
  if (i0.musicPressed && !typing) {
    musicEnabled = !musicEnabled;
    store('byknuserne_music', musicEnabled ? '1' : '0');
    updateMusic();
  }
  // Gamepad-tryk tæller også som "første tast" til lyd
  if (inp.some((s) => s.punchPressed || s.jumpPressed || s.startPressed)) unlockAudio();

  for (const t of net.toasts) t.t++;
  net.toasts = net.toasts.filter((t) => t.t < 240);

  switch (g.state) {
    case 'lobby': updateLobby(inp); break;
    case 'join': updateJoin(inp); break;
    case 'guest': updateGuest(inp); break;
    case 'neterror': updateNetError(inp); break;
    case 'title': updateTitle(inp); break;
    case 'select': updateSelect(inp); break;
    case 'city': updateCity(inp); break;
    case 'game': updateGame(inp); break;
    case 'pause': updatePause(inp); break;
    case 'gameover': updateGameOver(inp); break;
    case 'hsname': updateNameEntry(inp); break;
    case 'hslist': updateHighscores(inp); break;
    case 'guide': updateGuide(inp); break;
  }
}

function updateTitle(inp) {
  if (g.t < 15) return;
  if (inp.some((k) => k.upPressed)) { g.menu = (g.menu + MENU.length - 1) % MENU.length; sfx('select'); }
  if (inp.some((k) => k.downPressed)) { g.menu = (g.menu + 1) % MENU.length; sfx('select'); }
  const punchers = [0, 1, 2].filter((s) => inp[s].punchPressed);
  if (!(inp[0].startPressed || punchers.length)) return;
  if (g.menu === 0) {
    newSelect(punchers.length ? punchers : [0]);
    sfx('join');
    setState('select');
    return;
  }
  if (g.menu === 3) { sfx('select'); g.guidePage = 0; setState('guide'); return; }
  if (g.menu === 4) { sfx('select'); openHighscores('title', []); return; }
  if (net.available !== true) { sfx('yuck'); return; }
  sfx('join');
  if (g.menu === 1) startHost();
  else {
    net.joinCode = (params.get('join') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    net.joinErr = '';
    net.status = '';
    input.takeTyped();
    setState('join');
  }
}

// ---------------------------------------------------------------------------
// Online: vært

function guestSlots() {
  return [...net.guests.values()].map((gu) => gu.slot);
}

function slotTakenLocally(s) {
  if (g.state === 'select' && g.sel && g.sel[s].joined) return true;
  const p = g.world && g.world.players && g.world.players[s];
  return !!(p && p.active && ['city', 'game', 'pause'].includes(g.state));
}

function startHost() {
  closeNet();
  net.mode = 'host';
  net.code = '';
  net.status = 'FORBINDER TIL SERVEREN...';
  net.guests = new Map();
  net.pendingSfx = [];
  net.toasts = [];
  net.recorder = createRecorder(realCtx, sprites);
  net.conn = openConnection({ t: 'host' }, {
    onJSON: onHostMessage,
    onClose: (why) => netError(why),
  });
  setState('lobby');
}

function onHostMessage(m) {
  switch (m.t) {
    case 'room':
      net.code = m.code;
      net.status = '';
      break;
    case 'guest-join': {
      const used = new Set(guestSlots());
      const slot = [1, 2].find((s) => !used.has(s) && !slotTakenLocally(s));
      if (slot === undefined) {
        net.conn.sendJSON({ t: 'kick', id: m.id, msg: 'SPILLET ER FULDT' });
        return;
      }
      net.guests.set(m.id, { id: m.id, slot, held: 0, pressed: 0 });
      // alle hidtidige tegne-definitioner, så gæsten kan afspille frames
      net.conn.sendJSON({ t: 'defs', to: m.id, list: net.recorder.allDefs() });
      net.conn.sendJSON({ t: 'welcome', to: m.id, slot });
      if (g.state === 'select' && g.sel) {
        const c = g.sel[slot];
        c.joined = true; c.ready = false;
      }
      toast('SPILLER ' + (slot + 1) + ' ER TILSLUTTET (ONLINE)');
      sfx('join');
      break;
    }
    case 'guest-leave':
      guestLeft(m.id);
      break;
    case 'msg': {
      const gu = net.guests.get(m.from);
      const d = m.data || {};
      if (gu && d.t === 'i') {
        const b = d.b | 0;
        gu.held = b & HELD_MASK;
        gu.pressed |= b & ~HELD_MASK; // tryk huskes, til værten har brugt dem
      }
      break;
    }
  }
}

function guestLeft(id) {
  const gu = net.guests.get(id);
  if (!gu) return;
  net.guests.delete(id);
  const s = gu.slot;
  if (g.sel && g.state === 'select') {
    g.sel[s].joined = false;
    g.sel[s].ready = false;
  }
  const p = g.world && g.world.players && g.world.players[s];
  if (p && p.active) {
    // monsteret skrumper og forsvinder (sidste liv)
    p.lives = 0;
    p.health = 0;
  }
  if (g.roster[s]) g.roster[s].lives = 0;
  toast('SPILLER ' + (s + 1) + ' HAR FORLADT SPILLET');
  sfx('shrink');
}

function toast(text) {
  net.toasts.push({ text, t: 0 });
  if (net.toasts.length > 3) net.toasts.shift();
}

/** Erstat input for de slots, som online-gæster styrer. */
function applyGuestInputs(inp) {
  // menu-taster er fælles for alle slots (kontrakten); gæster må kun pause/fortsætte selve spillet
  let start = inp[0].startPressed;
  let pause = inp[0].pausePressed;
  const { mutePressed, musicPressed } = inp[0];
  const guestMenu = ['game', 'pause'].includes(g.state);
  for (const gu of net.guests.values()) {
    const st = decodeInput(gu.held | gu.pressed);
    gu.pressed = 0;
    if (guestMenu) {
      start = start || st.startPressed;
      pause = pause || st.pausePressed;
    }
    inp[gu.slot] = st;
  }
  for (const k of inp) {
    k.startPressed = start;
    k.pausePressed = pause;
    k.mutePressed = mutePressed;
    k.musicPressed = musicPressed;
  }
}

function updateLobby(inp) {
  if (inp[0].pausePressed) {
    sfx('select');
    closeNet();
    setState('title');
    return;
  }
  if (g.t > 10 && net.code && (inp[0].startPressed || inp[0].punchPressed)) {
    const gs = guestSlots();
    newSelect([0, ...gs]);
    sfx('join');
    setState('select');
  }
}

/** Send den netop optagne frame til gæsterne. */
function sendFrame(fr) {
  const conn = net.conn;
  if (!conn || !conn.open) return;
  if (fr.defs.length) conn.sendJSON({ t: 'defs', list: fr.defs });
  net.sending = true;
  packFrame(fr.bytes).then((buf) => {
    net.sending = false;
    if (net.conn === conn && conn.open) conn.sendBinary(buf);
  }, () => { net.sending = false; });
}

// ---------------------------------------------------------------------------
// Online: gæst

function updateJoin(inp) {
  if (inp[0].pausePressed) {
    sfx('select');
    closeNet();
    setState('title');
    return;
  }
  if (net.mode === 'guest') return; // forbinder ...
  for (const ch of input.takeTyped()) {
    if (ch === '\b') net.joinCode = net.joinCode.slice(0, -1);
    else if (/^[A-Z]$/.test(ch) && net.joinCode.length < 4) net.joinCode += ch;
    net.joinErr = '';
  }
  if (inp[0].startPressed) {
    if (net.joinCode.length === 4) startGuest(net.joinCode);
    else { net.joinErr = 'KODEN SKAL HAVE 4 BOGSTAVER'; sfx('yuck'); }
  }
}

function startGuest(code) {
  closeNet();
  net.mode = 'guest';
  net.status = 'FORBINDER...';
  net.slot = -1;
  net.hostMusic = false;
  net.lastHeld = -1;
  net.player = createPlayer(sprites);
  const conn = openConnection({ t: 'join', code }, {
    onJSON: (m) => {
      if (m.t === 'joined') {
        net.status = '';
        setState('guest');
      } else if (m.t === 'welcome') {
        net.slot = m.slot;
      } else if (m.t === 'defs') {
        net.player.define(m.list || []);
      } else if (m.t === 'error' && m.code === 'kicked' && m.msg === 'DU HAR FORLADT SPILLET') {
        // gæsten valgte selv "afslut til menuen" i pausen
        closeNet();
        setState('title');
      } else if (m.t === 'error') {
        if (g.state === 'join') {
          // fx forkert kode: bliv på indtastningsskærmen
          closeNet();
          net.joinErr = m.msg || 'KUNNE IKKE DELTAGE';
          net.joinCode = '';
          sfx('yuck');
        } else netError(m.msg || 'AFBRUDT');
      } else if (m.t === 'host-left') {
        netError('VÆRTEN HAR FORLADT SPILLET');
      }
    },
    onBinary: (buf) => {
      net.player.receive(buf, (meta) => {
        if (net.mode !== 'guest') return;
        for (const s of meta.sfx) audio.sfx(s);
        if (meta.music !== net.hostMusic) {
          net.hostMusic = meta.music;
          updateMusic();
        }
      });
    },
    onClose: (why) => {
      if (g.state === 'join') {
        closeNet();
        net.joinErr = why;
      } else netError(why);
    },
  });
  net.conn = conn;
}

function updateGuest(inp) {
  const st = mergeInputs(inp);
  // forlad spillet med ESC, mens værten står i lobbyen
  if (st.pausePressed && net.player && (net.player.state === 'lobby' || !net.player.hasFrame)) {
    sfx('select');
    closeNet();
    setState('title');
    return;
  }
  const bits = encodeInput(st);
  const held = bits & HELD_MASK;
  if (bits !== held || held !== net.lastHeld) {
    net.conn.sendJSON({ t: 'i', b: bits });
    net.lastHeld = held;
  }
}

// ---------------------------------------------------------------------------
// Fælles net-hjælpere

function closeNet() {
  if (net.conn) net.conn.close();
  net.conn = null;
  net.mode = null;
  net.guests = new Map();
  net.player = null;
  net.code = '';
  net.sending = false;
  net.status = '';
}

function netError(msg) {
  const wasHost = net.mode === 'host';
  closeNet();
  g.netErr = msg || 'FORBINDELSEN BLEV AFBRUDT';
  if (wasHost) g.world = null;
  sfx('gameover');
  setState('neterror');
}

// Forlader man siden (eller lægges den i back/forward-cachen), lukkes forbindelsen pænt,
// så de andre spillere får besked med det samme.
window.addEventListener('pagehide', () => {
  if (net.mode) netError('DU FORLOD SIDEN');
});

function updateNetError(inp) {
  if (g.t > 360 || (g.t > 30 && (inp[0].startPressed || inp.some((k) => k.punchPressed)))) {
    setState('title');
  }
}

function updateSelect(inp) {
  const sel = g.sel;
  if (inp[0].pausePressed) {
    sfx('select');
    setState(net.mode === 'host' ? 'lobby' : 'title');
    return;
  }
  if (sel.goT > 0) {
    if (++sel.goT > 45) {
      startRun(sel.map((c) => (c.joined ? MONSTERS[c.idx] : null)), Math.max(1, parseInt(params.get('level') || '1', 10) || 1));
    }
    return;
  }
  for (let s = 0; s < 3; s++) {
    const c = sel[s];
    const k = inp[s];
    if (!c.joined) {
      if (k.punchPressed) { c.joined = true; sfx('join'); }
      continue;
    }
    if (c.ready) {
      if (k.downPressed || k.jumpPressed) { c.ready = false; sfx('select'); }
      continue;
    }
    if (k.leftPressed) { c.idx = (c.idx + MONSTERS.length - 1) % MONSTERS.length; sfx('select'); }
    if (k.rightPressed) { c.idx = (c.idx + 1) % MONSTERS.length; sfx('select'); }
    if (k.punchPressed) { c.ready = true; sfx('star'); }
    else if (k.downPressed || k.jumpPressed) { c.joined = false; sfx('select'); }
  }
  if (inp[0].startPressed) {
    if (!sel.some((c) => c.joined)) { sel[0].joined = true; sfx('join'); }
    else sel.forEach((c) => { if (c.joined) c.ready = true; });
  }
  const joined = sel.filter((c) => c.joined);
  if (joined.length && joined.every((c) => c.ready)) {
    sel.goT = 1;
    sfx('levelup');
  }
}

function updateCity(inp) {
  const skip = g.t > 40 && inp.some((k) => k.startPressed || k.punchPressed);
  if (g.t > 200 || skip) setState('game');
}

function updateGame(inp) {
  const w = g.world;
  if (inp[0].pausePressed || inp[0].startPressed) {
    sfx('select');
    g.pauseSel = 0;
    setState('pause');
    return;
  }

  // Drop-in: ledig eller "død" slot + Slå → ny spiller
  let joinedNow = false;
  const ps = w.players || [];
  const worldInp = inp.map((k) => k);
  for (let s = 0; s < 3; s++) {
    const p = ps[s];
    if (inp[s].punchPressed && (!p || !p.active)) {
      const m = nextFreeMonster(s);
      w.addPlayer(s, m);
      g.roster[s] = { monster: m, name: monsterName(m), score: 0, lives: START_LIVES };
      g.everPlayed[s] = true;
      joinedNow = true;
      worldInp[s] = Object.assign({}, inp[s], { punchPressed: false }); // første slag bruges på at tilslutte
    }
  }

  w.update(worldInp);

  const events = w.events || [];
  if (joinedNow && !events.includes('join')) sfx('join');
  for (const e of events) sfx(e);
  events.length = 0;

  syncRoster();

  if (w.isComplete()) {
    g.level++;
    beginCity(true);
    return;
  }
  if (w.isGameOver()) {
    // kort frist (og chance for at nogen hopper ind) før GAME OVER
    if (++g.overT > 120) {
      setState('gameover');
      sfx('gameover');
    }
  } else {
    g.overT = 0;
  }
}

const PAUSE_MENU = ['FORTSÆT', 'AFSLUT TIL MENUEN'];

function updatePause(inp) {
  if (g.t <= 5) return;
  if (inp[0].pausePressed) { sfx('select'); setState('game'); return; }
  // Alle spillere (også online-gæster) kan styre menuen
  for (let s = 0; s < 3; s++) {
    const k = inp[s];
    if (k.upPressed || k.downPressed) { g.pauseSel = 1 - (g.pauseSel || 0); sfx('select'); return; }
  }
  let chooser = [0, 1, 2].find((s) => inp[s].punchPressed);
  if (chooser === undefined) {
    if (!inp[0].startPressed) return;
    // Enter er fælles for alle (også gæster), så online kræver "afslut" et tryk på Slå
    if ((g.pauseSel || 0) === 1 && net.mode === 'host') return;
    chooser = 0;
  }
  sfx('select');
  if ((g.pauseSel || 0) === 0) { setState('game'); return; }
  quitToMenu(chooser === undefined ? 0 : chooser);
}

/** "Afslut til menuen" fra pausen. En online-gæst forlader kun selv spillet. */
function quitToMenu(slot) {
  g.pauseSel = 0;
  if (net.mode === 'host') {
    const gu = [...net.guests.values()].find((x) => x.slot === slot);
    if (gu) {
      net.conn.sendJSON({ t: 'kick', id: gu.id, msg: 'DU HAR FORLADT SPILLET' });
      guestLeft(gu.id);
      setState('game');
      return;
    }
    closeNet(); // gæsterne får besked om, at værten er gået
  }
  g.world = null;
  setState('title');
}

function updateGameOver(inp) {
  if (g.t > 60 && inp.some((k) => k.startPressed || k.punchPressed)) {
    sfx('select');
    g.world = null;
    // spillere, der kommer på highscore-listen, skriver deres navn – højeste score først
    g.hsQueue = g.roster.map((r, s) => ({ r, s }))
      .filter((o) => o.r && g.everPlayed[o.s] && qualifies(hs.list, o.r.score))
      .sort((a, b) => b.r.score - a.r.score).map((o) => o.s);
    g.hsBack = net.mode === 'host' ? 'lobby' : 'title';
    g.hsMarks = [];
    nextNameEntry();
  }
}

// ---------------------------------------------------------------------------
// Highscores

function openHighscores(back, marks) {
  g.hsBack = back;
  g.hsMarks = marks || [];
  if (back === 'title') hs.load();
  setState('hslist');
}

function nextNameEntry() {
  if (!g.hsQueue || !g.hsQueue.length) { openHighscores(g.hsBack, g.hsMarks); return; }
  g.hsSlot = g.hsQueue.shift();
  g.hsName = '';
  g.hsBusy = false;
  input.takeTyped();
  setState('hsname');
}

function updateNameEntry(inp) {
  if (g.hsBusy || g.t < 20) return;
  const slot = g.hsSlot, k = inp[slot];
  const typed = input.takeTyped();
  if (typed.length) {
    // tastatur: skriv bogstaver direkte (Backspace sletter)
    for (const ch of typed) {
      if (ch === '\b') g.hsName = g.hsName.slice(0, -1);
      else if (g.hsName.length < NAME_MAX) g.hsName += ch;
    }
  } else {
    // arkade (gamepad / online-gæst / piletaster): op/ned skifter bogstav, højre = nyt bogstav, venstre = slet
    const last = g.hsName.slice(-1);
    const step = k.upPressed ? 1 : k.downPressed ? -1 : 0;
    if (step) {
      if (!g.hsName) g.hsName = 'A';
      else {
        const i = Math.max(0, NAME_CHARS.indexOf(last));
        g.hsName = g.hsName.slice(0, -1) + NAME_CHARS[(i + step + NAME_CHARS.length) % NAME_CHARS.length];
      }
      sfx('select');
    } else if (k.rightPressed && g.hsName.length < NAME_MAX) { g.hsName += 'A'; sfx('select'); }
    else if (k.leftPressed && g.hsName) { g.hsName = g.hsName.slice(0, -1); sfx('select'); }
  }
  const done = inp[0].startPressed || (!typed.length && k.punchPressed);
  if (!done) return;
  const r = g.roster[slot];
  const name = g.hsName.trim() || monsterName(r.monster);
  g.hsBusy = true;
  sfx('star');
  hs.submit({ name, score: r.score, monster: r.monster, level: g.level }).then(() => {
    g.hsMarks.push({ name: name.toUpperCase().slice(0, NAME_MAX), score: r.score });
    nextNameEntry();
  });
}

function updateHighscores(inp) {
  if (g.t < 30) return;
  if (inp.some((k) => k.startPressed || k.punchPressed || k.pausePressed)) {
    sfx('select');
    setState(g.hsBack || 'title');
  }
}

// ---------------------------------------------------------------------------
// Fjender og bonusser (oversigt med flere sider)

function updateGuide(inp) {
  if (g.t < 10) return;
  const n = GUIDE_PAGES.length;
  if (inp.some((k) => k.rightPressed || k.downPressed)) { g.guidePage = (g.guidePage + 1) % n; sfx('select'); }
  else if (inp.some((k) => k.leftPressed || k.upPressed)) { g.guidePage = (g.guidePage + n - 1) % n; sfx('select'); }
  else if (inp.some((k) => k.startPressed || k.punchPressed || k.pausePressed)) { sfx('select'); setState('title'); }
}

function drawGuide() {
  drawBackdrop('#10183a');
  dim(0.55);
  const page = GUIDE_PAGES[g.guidePage] || GUIDE_PAGES[0];
  text(page.title, W / 2, 6, { color: '#ffd84a', scale: 2, align: 'center' });
  page.rows.forEach((row, i) => {
    const y = 26 + i * 41;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(8, y, W - 16, 38);
    // billede: små figurer forstørres 2x, så de kan ses
    const sz = sprites.size(row.sprite);
    const sc = sz.w <= 16 && sz.h <= 16 ? 2 : 1;
    drawScaled(row.sprite, g.frame >> 4, 34, y + 19 + Math.round(sz.h * sc / 2), sc);
    text(row.name, 62, y + 4, { color: row.color });
    if (row.pts) text(row.pts, W - 14, y + 4, { color: row.pts[0] === '-' ? '#ff6b6b' : '#ffe066', align: 'right' });
    row.lines.forEach((l, j) => text(l, 62, y + 15 + j * 10, { color: '#ccd' }));
  });
  // sidetal og pile
  const label = 'SIDE ' + (g.guidePage + 1) + '/' + GUIDE_PAGES.length;
  text(label, W / 2, 193, { color: '#fff', align: 'center' });
  const hw = textWidth(label) / 2;
  const bob = blink(20) ? 0 : 1;
  arrow(W / 2 - hw - 12 + bob, 196, -1, '#fff');
  arrow(W / 2 + hw + 11 - bob, 196, 1, '#fff');
  text('VENSTRE/HØJRE: BLA   ENTER: TILBAGE', W / 2, 205, { color: '#99a', align: 'center' });
}

function drawNameEntry() {
  drawBackdrop('#10183a');
  dim(0.3);
  const slot = g.hsSlot, r = g.roster[slot], col = SLOT_COLORS[slot];
  text('NY HIGHSCORE!', W / 2, 14, { color: '#ffd84a', scale: 3, align: 'center' });
  panel(72, 46, 240, 128, col);
  drawScaled('portrait_' + r.monster, 0, 110, 104, 2);
  text('SPILLER ' + (slot + 1) + (isGuestSlot(slot) ? ' (ONLINE)' : ''), 140, 56, { color: col });
  text(pad6(r.score), 140, 70, { color: '#fff', scale: 2 });
  text('SKRIV DIT NAVN:', W / 2, 114, { color: '#aab', align: 'center' });
  // navnefelt med blinkende markør
  const shown = g.hsName + (g.hsName.length < NAME_MAX && blink(15) ? '_' : ' ');
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(W / 2 - 66, 126, 132, 20);
  text(shown, W / 2, 129, { color: '#fff', scale: 2, align: 'center' });
  text(g.hsBusy ? 'GEMMER...' : 'TASTATUR: SKRIV  -  ENTER: GEM', W / 2, 152, { color: '#99a', align: 'center' });
  text('PAD: OP/NED BOGSTAV, HØJRE NYT, SLÅ GEM', W / 2, 162, { color: '#778', align: 'center' });
}

function drawHighscores() {
  drawBackdrop('#10183a');
  dim(0.45);
  text('HIGHSCORES', W / 2, 6, { color: '#ffd84a', scale: 3, align: 'center' });
  const list = hs.list || [];
  if (!list.length) {
    text(hs.loading ? 'HENTER...' : 'INGEN ENDNU - BLIV DEN FØRSTE!', W / 2, 96, { color: '#ccd', align: 'center' });
  }
  let marked = (g.hsMarks || []).slice();
  list.slice(0, 10).forEach((e, i) => {
    const y = 34 + i * 15;
    const mi = marked.findIndex((m) => m.name === e.name && m.score === e.score);
    const isNew = mi >= 0;
    if (isNew) marked.splice(mi, 1);
    const col = isNew ? (blink(10) ? '#ffd84a' : '#fff') : i === 0 ? '#ffd84a' : i < 3 ? '#fff' : '#ccd';
    if (isNew) { ctx.fillStyle = 'rgba(255,216,74,0.12)'; ctx.fillRect(60, y - 3, 264, 14); }
    text((i + 1 + '.').padStart(3, ' '), 84, y, { color: col, align: 'right' });
    sprites.draw(ctx, 'mon_' + e.monster + '_mini', g.frame >> 4, 98, y + 10);
    text(e.name, 110, y, { color: col });
    text('DAG ' + (e.level || 1), 236, y, { color: '#889', align: 'right' });
    text(pad6(e.score), 316, y, { color: col, align: 'right' });
  });
  text(hs.online ? 'FÆLLES LISTE FOR ALLE SPILLERE' : 'GEMT I DENNE BROWSER', W / 2, 188, { color: '#778', align: 'center' });
  if (g.t > 30 && blink(30)) text('TRYK ENTER', W / 2, 200, { color: '#fff', align: 'center' });
}

// ---------------------------------------------------------------------------
// Tegnehjælpere

function text(t, x, y, opts) {
  drawText(ctx, t, x, y, opts);
}

function drawScaled(key, frame, x, y, scale, opts) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  sprites.draw(ctx, key, frame, 0, 0, opts);
  ctx.restore();
}

function blink(period = 30) {
  return Math.floor(g.frame / period) % 2 === 0;
}

function pad6(n) {
  return String(Math.max(0, n | 0)).padStart(6, '0');
}

function drawBackdrop(sky = '#141a3a') {
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // stjerner
  ctx.fillStyle = '#c8d0ff';
  for (let i = 0; i < 40; i++) {
    const x = (i * 97 + 13) % W;
    const y = (i * 53 + 7) % 120;
    if ((i + Math.floor(g.frame / 20)) % 7 !== 0) ctx.fillRect(x, y, 1, 1);
  }
  sprites.draw(ctx, 'bg_skyline', 0, W / 2, 196);
  for (let x = 0; x < W; x += 16) sprites.draw(ctx, 'ground', 0, x + 8, H);
}

function drawWorld() {
  if (!g.world) return;
  const sh = g.world.shake || 0;
  ctx.save();
  if (sh > 0) {
    ctx.translate(Math.round((Math.random() * 2 - 1) * sh), Math.round((Math.random() * 2 - 1) * sh));
  }
  g.world.draw(ctx);
  ctx.restore();
}

function dim(a = 0.6) {
  ctx.fillStyle = `rgba(0,0,0,${a})`;
  ctx.fillRect(0, 0, W, H);
}

// lille trekant-pil (dir 1 = peger mod højre)
function arrow(x, y, dir, color = '#ffd84a') {
  ctx.fillStyle = color;
  for (let i = 0; i < 6; i++) {
    const h = 6 - i;
    ctx.fillRect(Math.round(x + (dir > 0 ? i : -i - 1)), y - h, 1, h * 2);
  }
}

function heart(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 2, 1);
  ctx.fillRect(x + 3, y, 2, 1);
  ctx.fillRect(x, y + 1, 5, 2);
  ctx.fillRect(x + 1, y + 3, 3, 1);
  ctx.fillRect(x + 2, y + 4, 1, 1);
}

function isGuestSlot(s) {
  return net.mode === 'host' && guestSlots().includes(s);
}

function slotKeyLabel(s) {
  if (isGuestSlot(s)) return 'ONLINE';
  return SLOT_KEYS[s];
}

// ---------------------------------------------------------------------------
// HUD

function drawHUD() {
  const ps = (g.world && g.world.players) || [];
  for (let s = 0; s < 3; s++) {
    const x0 = s * 128;
    const p = ps[s];
    const col = SLOT_COLORS[s];
    // når spilleren håner, vokser feltet nedad, så hånen kan stå under navn og point
    const taunt = p && p.active && p.taunt ? p.taunt.lines.slice(0, 2) : null;
    const h = taunt ? 27 + taunt.length * 9 : 25;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x0 + 1, 1, 126, h);
    ctx.fillStyle = col;
    ctx.fillRect(x0 + 1, 1, 126, 1);
    ctx.fillRect(x0 + 1, h, 126, 1);
    if (taunt) {
      ctx.save();
      ctx.globalAlpha = p.taunt.t < 30 ? 0.3 + 0.7 * p.taunt.t / 30 : 1;
      taunt.forEach((l, i) => text(l, x0 + 64, 27 + i * 9, { color: '#fffbe8', align: 'center' }));
      ctx.restore();
    }

    if (!p || !p.active) {
      if (blink(30)) text('TRYK SLÅ', x0 + 64, 6, { color: col, align: 'center' });
      text('(' + slotKeyLabel(s) + ')', x0 + 64, 15, { color: '#aaa', align: 'center' });
      continue;
    }

    sprites.draw(ctx, 'portrait_' + p.monster, 0, x0 + 15, 25, { alpha: p.alive ? 1 : 0.4 });
    text(p.name || monsterName(p.monster), x0 + 29, 3, { color: col });
    // liv som små hjerter
    const lives = Math.max(0, p.lives | 0);
    for (let i = 0; i < Math.min(lives, 5); i++) heart(x0 + 120 - i * 7, 4, '#ff4060');

    // energibjælke
    const hp = Math.max(0, Math.min(100, p.health || 0));
    const bw = 94;
    ctx.fillStyle = '#222';
    ctx.fillRect(x0 + 29, 12, bw, 4);
    let bc = hp > 50 ? '#4ce04c' : hp > 25 ? '#ffd23c' : '#ff3c3c';
    if (hp <= 25 && !blink(8)) bc = '#802020';
    ctx.fillStyle = bc;
    ctx.fillRect(x0 + 29, 12, Math.round(bw * hp / 100), 4);

    text(pad6(p.score), x0 + 29, 18, { color: '#fff' });
  }
}

// ---------------------------------------------------------------------------
// Tegning pr. tilstand

function drawTitle() {
  drawBackdrop();
  text('V' + VERSION, W - 3, 3, { color: '#778', align: 'right' });
  // logo: bogstaver falder ned ét ad gangen og bølger derefter
  const word = 'BYKNUSERNE';
  const sc = 4;
  const total = textWidth(word, sc);
  const x0 = Math.round(W / 2 - total / 2);
  const colors = [MONSTER_INFO.grus.color, MONSTER_INFO.slimo.color, MONSTER_INFO.volt.color];
  for (let i = 0; i < word.length; i++) {
    const local = g.t - i * 5;
    if (local < 0) continue;
    const drop = Math.max(0, 70 - local * 6);
    const wave = drop > 0 ? 0 : Math.round(Math.sin(g.frame * 0.08 + i * 0.7) * 3);
    const x = x0 + textWidth(word.slice(0, i), sc);
    const y = 34 - drop + wave;
    text(word[i], x + 2, y + 3, { color: '#000', scale: sc, shadow: false });
    text(word[i], x, y, { color: colors[i % 3], scale: sc, shadow: true });
  }
  if (g.t > 70) {
    text('ET SMADRE-SPIL FOR 1-3 MONSTRE', W / 2, 72, { color: '#d0d8ff', align: 'center' });
  }

  // monstre der traver hen over skærmen
  MONSTERS.forEach((m, i) => {
    const span = W + 80;
    const x = ((g.frame * 0.6 + i * 60) % span) - 40;
    sprites.draw(ctx, 'mon_' + m + '_walk', Math.floor(g.frame / 8) + i, Math.round(x), 196);
  });

  if (g.t > 50) {
    MENU.forEach((label, i) => {
      const y = 84 + i * 15;
      const on = i === g.menu;
      const needsServer = (i === 1 || i === 2) && net.available !== true;
      let col = on ? '#ffd84a' : '#8890b0';
      if (needsServer) col = on ? '#c08080' : '#605870';
      text(label, W / 2, y, { color: col, scale: 2, align: 'center' });
      if (on && blink(20)) {
        const hw = textWidth(label, 2) / 2;
        arrow(W / 2 - hw - 12, y + 7, 1);
        arrow(W / 2 + hw + 11, y + 7, -1);
      }
    });
    if ((g.menu === 1 || g.menu === 2) && net.available !== true) {
      text(net.available === null ? 'TJEKKER SERVER...' : 'KRÆVER SERVER.JS', W / 2, 162, { color: '#ff7070', align: 'center' });
    } else {
      text('OP/NED VÆLG    SLÅ/ENTER OK', W / 2, 162, { color: '#99a', align: 'center' });
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 197, W, 19);
  text('P1: WASD F G    P2: IJKL O P    P3: PILE 1 2', W / 2, 199, { color: '#ffe', align: 'center' });
  text('SLÅ F/O/1  HÅN G/P/2  HOP OP+OP  ESC PAUSE  M LYD', W / 2, 208, { color: '#99a', align: 'center' });
}

function drawSelect() {
  drawBackdrop('#1a1030');
  dim(0.35);
  text('VÆLG DIT MONSTER', W / 2, 6, { color: '#fff', scale: 2, align: 'center' });
  const sel = g.sel;
  for (let s = 0; s < 3; s++) {
    const c = sel[s];
    const cx = 64 + s * 128;
    const col = SLOT_COLORS[s];
    const x = cx - 60;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x, 26, 120, 172);
    ctx.fillStyle = c.ready ? '#4ce04c' : col;
    ctx.fillRect(x, 26, 120, 2);
    ctx.fillRect(x, 196, 120, 2);
    ctx.fillRect(x, 26, 2, 172);
    ctx.fillRect(x + 118, 26, 2, 172);

    text('SPILLER ' + (s + 1) + (isGuestSlot(s) ? ' (ONLINE)' : ''), cx, 32, { color: col, align: 'center' });

    if (!c.joined) {
      if (blink(30)) text('TRYK SLÅ', cx, 100, { color: col, scale: 2, align: 'center' });
      text('(' + slotKeyLabel(s) + ')', cx, 120, { color: '#aaa', align: 'center' });
      continue;
    }
    const m = MONSTERS[c.idx];
    const info = MONSTER_INFO[m];
    drawScaled('portrait_' + m, 0, cx, 92, 2);
    if (!c.ready) {
      const bob = blink(20) ? 0 : 1;
      arrow(cx - 46 + bob, 71, -1, '#fff');
      arrow(cx + 46 - bob, 71, 1, '#fff');
    }
    text(info.name, cx, 98, { color: info.color, scale: 2, align: 'center' });
    const anim = c.ready ? 'punch' : 'idle';
    sprites.draw(ctx, 'mon_' + m + '_' + anim, Math.floor(g.frame / (c.ready ? 10 : 20)), cx, 146, { flip: s === 2 });
    // styrker (+) og svaghed (-)
    statsFor(m).traits.forEach((t, i) =>
      text(t, x + 7, 149 + i * 9, { color: t[0] === '+' ? '#8dff8d' : '#ff8d8d' }));
    if (c.ready) {
      ctx.fillStyle = '#1e6e1e';
      ctx.fillRect(cx - 30, 176, 60, 16);
      text('KLAR!', cx, 178, { color: '#b8ffb8', scale: 2, align: 'center' });
    } else {
      text('SLÅ: KLAR', cx, 178, { color: blink(15) ? '#fff' : '#888', align: 'center' });
      text('NED: TILBAGE', cx, 187, { color: '#777', align: 'center' });
    }
  }
  if (sel.goT > 0) {
    dim(Math.min(0.6, sel.goT / 45));
    text('SMADR LØS!', W / 2, 96, { color: '#ffd84a', scale: 3, align: 'center' });
  } else {
    text('ENTER: START    ESC: TILBAGE', W / 2, 205, { color: '#99a', align: 'center' });
  }
}

function cityName() {
  return (g.world && g.world.cityName) || 'BYEN';
}

function drawCity() {
  drawBackdrop('#0c1430');
  dim(0.3);
  let y = 30;
  if (g.cleared) {
    text('BY KLARET!', W / 2, y, { color: '#ffd84a', scale: 2, align: 'center' });
    y += 26;
  } else {
    y += 14;
  }
  text('DAG ' + g.level, W / 2, y, { color: '#fff', scale: 3, align: 'center' });
  text(cityName(), W / 2, y + 30, { color: '#ff9a3c', scale: 3, align: 'center' });

  // spillere med point og liv
  const rs = g.roster.map((r, s) => ({ r, s })).filter((o) => o.r && o.r.lives > 0);
  const startX = W / 2 - (rs.length - 1) * 60;
  rs.forEach(({ r, s }, i) => {
    const cx = startX + i * 120;
    sprites.draw(ctx, 'portrait_' + r.monster, 0, cx, 150);
    text(pad6(r.score), cx, 153, { color: SLOT_COLORS[s], align: 'center' });
    for (let k = 0; k < Math.min(r.lives, 5); k++) heart(cx - 17 + k * 7 + (5 - Math.min(r.lives, 5)) * 3.5, 163, '#ff4060');
  });
  if (blink(20)) text('SMADR ALT!', W / 2, 178, { color: '#fff', scale: 2, align: 'center' });
}

function drawGame() {
  drawWorld();
  drawHUD();
  if (g.overT > 0) {
    dim(Math.min(0.5, g.overT / 120));
    if (blink(20)) text('TRYK SLÅ FOR AT FORTSÆTTE', W / 2, 100, { color: '#fff', align: 'center' });
  }
}

function drawPause() {
  drawWorld();
  drawHUD();
  dim(0.6);
  text('PAUSE', W / 2, 60, { color: '#fff', scale: 4, align: 'center' });
  PAUSE_MENU.forEach((label, i) => {
    const on = i === (g.pauseSel || 0);
    text((on ? '> ' : '  ') + label + (on ? ' <' : '  '), W / 2, 104 + i * 18, { color: on ? '#ffd84a' : '#aab', scale: 2, align: 'center' });
  });
  text('OP/NED: VÆLG   SLÅ: OK   ESC: FORTSÆT', W / 2, 150, { color: '#99a', align: 'center' });
  text('M: LYD ' + (muted ? 'FRA' : 'TIL') + '    N: MUSIK ' + (musicEnabled ? 'TIL' : 'FRA'), W / 2, 162, { color: '#aab', align: 'center' });
}

function drawRoomCode() {
  if (!net.code) return;
  const label = 'RUM: ' + net.code;
  const w = textWidth(label) + 8;
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(W - w - 2, H - 12, w, 11);
  text(label, W - w + 2, H - 10, { color: '#ffd84a' });
}

function drawGameOver() {
  if (g.world) drawWorld(); else drawBackdrop('#200a10');
  dim(0.72);
  const drop = Math.max(0, 40 - g.t * 2);
  text('GAME OVER', W / 2, 22 - drop, { color: '#ff4040', scale: 4, align: 'center' });
  text('I NÅEDE TIL DAG ' + g.level, W / 2, 60, { color: '#ccd', align: 'center' });

  const rows = g.roster.map((r, s) => ({ r, s })).filter((o) => o.r && g.everPlayed[o.s]);
  const best = Math.max(0, ...rows.map((o) => o.r.score));
  rows.forEach(({ r, s }, i) => {
    const y = 76 + i * 34;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(84, y, 216, 30);
    sprites.draw(ctx, 'portrait_' + r.monster, 0, 102, y + 27);
    text('SPILLER ' + (s + 1), 122, y + 4, { color: SLOT_COLORS[s] });
    text(r.name || monsterName(r.monster), 122, y + 16, { color: '#aaa' });
    text(pad6(r.score), 292, y + 8, { color: '#fff', scale: 2, align: 'right' });
    if (rows.length > 1 && r.score === best && best > 0 && blink(15)) {
      text('VINDER!', 292, y + 22, { color: '#ffd84a', align: 'right' });
    }
  });
  if (g.t > 60 && blink(30)) text('TRYK ENTER', W / 2, 190, { color: '#fff', scale: 2, align: 'center' });
}

// ---------------------------------------------------------------------------
// Online-skærme

function panel(x, y, w, h, col) {
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w, 1);
  ctx.fillRect(x, y + h - 1, w, 1);
}

function drawLobby() {
  drawBackdrop('#10183a');
  dim(0.3);
  text('ONLINE SPIL', W / 2, 6, { color: '#fff', scale: 2, align: 'center' });
  panel(92, 24, 200, 62, '#ffd84a');
  text('RUMKODE', W / 2, 29, { color: '#aab', align: 'center' });
  if (net.code) {
    text(net.code, W / 2, 41, { color: '#ffd84a', scale: 5, align: 'center' });
  } else {
    text(net.status || 'VENTER...', W / 2, 52, { color: '#fff', align: 'center' });
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  // På Cloudflare (også indlejret på keha.dk) er den offentlige adresse keha.dk/byknuserne
  const shown = location.hostname.endsWith('workers.dev') ? 'KEHA.DK/BYKNUSERNE' : location.host.toUpperCase();
  text('ADRESSE: ' + shown, W / 2, 92, { color: '#ccd', align: 'center' });
  if (local) text('(VENNER SKAL BRUGE PC\'ENS IP-ADRESSE ELLER EN TUNNEL)', W / 2, 101, { color: '#889', align: 'center' });

  const gs = new Map([...net.guests.values()].map((gu) => [gu.slot, gu]));
  for (let s = 0; s < 3; s++) {
    const y = 116 + s * 16;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(70, y - 3, 244, 13);
    text('SPILLER ' + (s + 1), 76, y, { color: SLOT_COLORS[s] });
    let what;
    let col = '#fff';
    if (s === 0) what = 'VÆRTEN';
    else if (gs.has(s)) { what = 'ONLINE - TILSLUTTET!'; col = '#8f8'; }
    else { what = blink(30) ? 'VENTER PÅ GÆST...' : 'LEDIG (ELLER LOKAL)'; col = '#889'; }
    text(what, 150, y, { color: col });
  }
  text('ENTER/SLÅ: START    ESC: AFSLUT', W / 2, 172, { color: '#ffe', align: 'center' });
  text('GÆSTER: VÆLG "DELTAG I ONLINE SPIL" OG SKRIV KODEN', W / 2, 184, { color: '#99a', align: 'center' });
}

function drawJoin() {
  drawBackdrop('#10183a');
  dim(0.3);
  text('DELTAG I ONLINE SPIL', W / 2, 12, { color: '#fff', scale: 2, align: 'center' });
  text('SKRIV RUMKODEN (4 BOGSTAVER):', W / 2, 44, { color: '#ccd', align: 'center' });
  for (let i = 0; i < 4; i++) {
    const x = W / 2 - 74 + i * 38;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x, 58, 32, 40);
    const cur = i === net.joinCode.length && net.mode !== 'guest';
    ctx.fillStyle = cur && blink(15) ? '#ffd84a' : '#556';
    ctx.fillRect(x, 96, 32, 2);
    const ch = net.joinCode[i];
    if (ch) text(ch, x + 16, 64, { color: '#ffd84a', scale: 4, align: 'center' });
  }
  if (net.mode === 'guest') {
    text(net.status || 'FORBINDER...', W / 2, 114, { color: '#fff', align: 'center' });
  } else if (net.joinErr) {
    text(net.joinErr, W / 2, 114, { color: '#ff6060', scale: 1, align: 'center' });
  }
  text('ENTER: FORBIND    ESC: TILBAGE', W / 2, 136, { color: '#ffe', align: 'center' });
  text('WASD/PILE + F: SLÅ, G: HÅN. HOP: OP TO GANGE', W / 2, 150, { color: '#99a', align: 'center' });
  text('ELLER EN GAMEPAD', W / 2, 160, { color: '#99a', align: 'center' });
}

function drawGuest() {
  const p = net.player;
  if (!p || !p.draw(ctx)) {
    drawBackdrop('#10183a');
    dim(0.4);
    text('TILSLUTTET!', W / 2, 70, { color: '#8f8', scale: 2, align: 'center' });
    if (blink(30)) text('VENTER PÅ VÆRTEN...', W / 2, 100, { color: '#fff', align: 'center' });
    return;
  }
  const st = p.state;
  const me = net.slot >= 0 ? 'DU ER SPILLER ' + (net.slot + 1) : 'DU ER GÆST';
  const col = net.slot >= 0 ? SLOT_COLORS[net.slot] : '#fff';
  if (st === 'lobby') {
    ctx.fillStyle = '#0a0e22';
    ctx.fillRect(0, 168, W, 26);
    text(me + ' - VENTER PÅ AT VÆRTEN STARTER', W / 2, 171, { color: col, align: 'center' });
    text('ESC: FORLAD SPILLET', W / 2, 183, { color: '#99a', align: 'center' });
  } else if (st === 'select') {
    ctx.fillStyle = '#0a0e22';
    ctx.fillRect(0, 200, W, 16);
    text(me + ' - VENSTRE/HØJRE, SLÅ: KLAR', W / 2, 204, { color: col, align: 'center' });
  }
}

function drawNetError() {
  drawBackdrop('#200a10');
  dim(0.5);
  text('FORBINDELSEN RØG', W / 2, 60, { color: '#ff4040', scale: 3, align: 'center' });
  text(g.netErr, W / 2, 100, { color: '#fff', align: 'center' });
  if (blink(30)) text('TRYK ENTER', W / 2, 140, { color: '#ffd84a', scale: 2, align: 'center' });
}

function drawToasts() {
  net.toasts.forEach((tt, i) => {
    const a = tt.t > 200 ? (240 - tt.t) / 40 : 1;
    ctx.globalAlpha = Math.max(0, a);
    const y = 30 + i * 12;
    const w = textWidth(tt.text) + 8;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(Math.round(W / 2 - w / 2), y - 2, w, 11);
    text(tt.text, W / 2, y, { color: '#ffd84a', align: 'center' });
    ctx.globalAlpha = 1;
  });
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  switch (g.state) {
    case 'title': drawTitle(); break;
    case 'select': drawSelect(); break;
    case 'city': drawCity(); break;
    case 'game': drawGame(); break;
    case 'pause': drawPause(); break;
    case 'gameover': drawGameOver(); break;
    case 'hsname': drawNameEntry(); break;
    case 'hslist': drawHighscores(); break;
    case 'guide': drawGuide(); break;
    case 'lobby': drawLobby(); break;
    case 'join': drawJoin(); break;
    case 'guest': drawGuest(); break;
    case 'neterror': drawNetError(); break;
  }
  if (net.mode === 'host' && ['city', 'game', 'pause', 'gameover', 'hsname', 'hslist'].includes(g.state)) { drawRoomCode(); drawToasts(); }
  if (DEBUG) {
    text(g.state.toUpperCase() + ' ' + g.fps + ' FPS', W - 2, H - 9, { color: '#0f0', align: 'right' });
  }
}

function drawError() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(80,0,0,0.85)';
  ctx.fillRect(0, H - 40, W, 40);
  ctx.fillStyle = '#fff';
  ctx.font = '8px monospace';
  ctx.textBaseline = 'top';
  const msg = String(g.error && (g.error.stack || g.error.message || g.error)).split('\n').slice(0, 4);
  msg.forEach((l, i) => ctx.fillText(l.slice(0, 90), 3, H - 38 + i * 9));
}

// ---------------------------------------------------------------------------
// Debug-start via URL

function applyDebugParams() {
  const st = params.get('state');
  if (!st) return;
  const level = Math.max(1, parseInt(params.get('level') || '1', 10) || 1);
  const pList = (params.get('p') ?? 'grus').split(',').map((m) => (MONSTERS.includes(m.trim()) ? m.trim() : null));
  while (pList.length < 3) pList.push(null);
  pList.length = 3;
  if (!pList.some(Boolean)) pList[0] = 'grus';

  switch (st) {
    case 'select':
      newSelect(pList.map((m, s) => (m ? s : -1)).filter((s) => s >= 0));
      g.sel.forEach((c, s) => { if (pList[s]) c.idx = MONSTERS.indexOf(pList[s]); });
      setState('select');
      break;
    case 'city':
      startRun(pList, level);
      break;
    case 'game':
      startRun(pList, level);
      setState('game');
      break;
    case 'pause':
      startRun(pList, level);
      setState('pause');
      break;
    case 'gameover':
      startRun(pList, level);
      g.roster.forEach((r, s) => { if (r) { r.score = 12350 - s * 4150; r.lives = 0; } });
      setState('gameover');
      break;
    default:
      setState('title');
  }
}

// ---------------------------------------------------------------------------
// Vært: optag og send frames til gæsterne (~30/s)

function renderAndSend(now) {
  const conn = net.conn;
  const want = net.mode === 'host' && conn && conn.open && net.guests.size > 0 &&
    now - net.lastSend >= SEND_INTERVAL - 4 && !net.sending && conn.bufferedAmount < 256 * 1024;
  if (!want) {
    if (net.mode === 'host' && net.guests.size === 0) net.pendingSfx.length = 0;
    render();
    drawMuteBadge();
    return;
  }
  net.lastSend = now;
  const rec = net.recorder;
  rec.begin(g.state, MUSIC_STATES.has(g.state), net.pendingSfx);
  net.pendingSfx = [];
  ctx = rec.ctx;
  try {
    render();
  } finally {
    ctx = realCtx;
  }
  sendFrame(rec.end());
  drawMuteBadge();
}

/** Viser tydeligt, at lyden er slået fra (valget huskes i browseren). Tegnes kun lokalt – ikke til online-gæster. */
function drawMuteBadge() {
  // kun på titelskærmen (øverst) og under spillet (nederst) – menuskærmene har hjælpetekst forneden
  if (!muted || !['title', 'city', 'game', 'gameover', 'guest'].includes(g.state)) return;
  const label = 'LYD FRA - TRYK M';
  const w = textWidth(label) + 8;
  const y = g.state === 'title' ? 2 : H - 12;   // titelskærmen har hjælpetekst forneden
  ctx.fillStyle = 'rgba(120,20,20,0.85)';
  ctx.fillRect(2, y, w, 11);
  text(label, 6, y + 2, { color: '#fff' });
}

function netStats(now) {
  const r = net.rate;
  if (now - r.t < 1000) return;
  const c = net.conn;
  const bin = c ? c.bytesIn : 0;
  const bout = c ? c.bytesOut : 0;
  const dt = r.t ? (now - r.t) / 1000 : 1;
  r.inPerSec = Math.max(0, Math.round((bin - r.lastIn) / dt));
  r.outPerSec = Math.max(0, Math.round((bout - r.lastOut) / dt));
  r.lastIn = bin;
  r.lastOut = bout;
  r.t = now;
}

// ---------------------------------------------------------------------------
// Fast tidsskridt med akkumulator

let last = performance.now();
let acc = 0;
let fpsCount = 0;
let fpsT = last;

function frame(now) {
  acc += Math.min(0.25, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    let steps = 0;
    while (acc >= STEP && steps < 15) {
      update();
      acc -= STEP;
      steps++;
    }
    if (steps >= 15) acc = 0;
    renderAndSend(now);
    g.error = null;
  } catch (err) {
    ctx = realCtx;
    if (!g.error) console.error(err);
    g.error = err;
    drawError();
  }
  netStats(now);
  fpsCount++;
  if (now - fpsT >= 1000) {
    g.fps = fpsCount;
    fpsCount = 0;
    fpsT = now;
  }
  requestAnimationFrame(frame);
}

try {
  applyDebugParams();
  const ff = Math.min(36000, parseInt(params.get('ff') || '0', 10) || 0);
  for (let i = 0; i < ff; i++) update();
} catch (err) {
  console.error(err);
  g.error = err;
}
updateMusic();
requestAnimationFrame(frame);
