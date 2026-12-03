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
const MUSIC_STATES = new Set(['title', 'select', 'game']);

// ---------------------------------------------------------------------------
// Canvas og skalering
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

function fit() {
  const r = Math.min(window.innerWidth / W, window.innerHeight / H);
  const s = r >= 1 ? Math.floor(r) : r; // største heltalsfaktor (under 1: skaler ned)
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
};
window.byknuserne = g;

function setState(s) {
  g.state = s;
  g.t = 0;
  updateMusic();
}

function updateMusic() {
  audio.music(musicEnabled && MUSIC_STATES.has(g.state));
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
  audio.sfx('levelup');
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

  const i0 = inp[0];
  if (i0.mutePressed) {
    muted = !muted;
    audio.setMuted(muted);
    store('byknuserne_muted', muted ? '1' : '0');
  }
  if (i0.musicPressed) {
    musicEnabled = !musicEnabled;
    store('byknuserne_music', musicEnabled ? '1' : '0');
    updateMusic();
  }
  // Gamepad-tryk tæller også som "første tast" til lyd
  if (inp.some((s) => s.punchPressed || s.jumpPressed || s.startPressed)) unlockAudio();

  switch (g.state) {
    case 'title': updateTitle(inp); break;
    case 'select': updateSelect(inp); break;
    case 'city': updateCity(inp); break;
    case 'game': updateGame(inp); break;
    case 'pause': updatePause(inp); break;
    case 'gameover': updateGameOver(inp); break;
  }
}

function updateTitle(inp) {
  if (g.t < 15) return;
  const punchers = [0, 1, 2].filter((s) => inp[s].punchPressed);
  if (inp[0].startPressed || punchers.length) {
    newSelect(punchers.length ? punchers : [0]);
    audio.sfx('join');
    setState('select');
  }
}

function updateSelect(inp) {
  const sel = g.sel;
  if (inp[0].pausePressed) {
    audio.sfx('select');
    setState('title');
    return;
  }
  if (sel.goT > 0) {
    if (++sel.goT > 45) {
      startRun(sel.map((c) => (c.joined ? MONSTERS[c.idx] : null)), 1);
    }
    return;
  }
  for (let s = 0; s < 3; s++) {
    const c = sel[s];
    const k = inp[s];
    if (!c.joined) {
      if (k.punchPressed) { c.joined = true; audio.sfx('join'); }
      continue;
    }
    if (c.ready) {
      if (k.jumpPressed) { c.ready = false; audio.sfx('select'); }
      continue;
    }
    if (k.leftPressed) { c.idx = (c.idx + MONSTERS.length - 1) % MONSTERS.length; audio.sfx('select'); }
    if (k.rightPressed) { c.idx = (c.idx + 1) % MONSTERS.length; audio.sfx('select'); }
    if (k.punchPressed) { c.ready = true; audio.sfx('star'); }
    else if (k.jumpPressed) { c.joined = false; audio.sfx('select'); }
  }
  if (inp[0].startPressed) {
    if (!sel.some((c) => c.joined)) { sel[0].joined = true; audio.sfx('join'); }
    else sel.forEach((c) => { if (c.joined) c.ready = true; });
  }
  const joined = sel.filter((c) => c.joined);
  if (joined.length && joined.every((c) => c.ready)) {
    sel.goT = 1;
    audio.sfx('levelup');
  }
}

function updateCity(inp) {
  const skip = g.t > 40 && inp.some((k) => k.startPressed || k.punchPressed);
  if (g.t > 200 || skip) setState('game');
}

function updateGame(inp) {
  const w = g.world;
  if (inp[0].pausePressed || inp[0].startPressed) {
    audio.sfx('select');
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
  if (joinedNow && !events.includes('join')) audio.sfx('join');
  for (const e of events) audio.sfx(e);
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
      audio.sfx('gameover');
    }
  } else {
    g.overT = 0;
  }
}

function updatePause(inp) {
  if (g.t > 5 && (inp[0].pausePressed || inp[0].startPressed)) {
    audio.sfx('select');
    setState('game');
  }
}

function updateGameOver(inp) {
  if (g.t > 60 && inp.some((k) => k.startPressed || k.punchPressed)) {
    audio.sfx('select');
    g.world = null;
    setState('title');
  }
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

function heart(x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 2, 1);
  ctx.fillRect(x + 3, y, 2, 1);
  ctx.fillRect(x, y + 1, 5, 2);
  ctx.fillRect(x + 1, y + 3, 3, 1);
  ctx.fillRect(x + 2, y + 4, 1, 1);
}

// ---------------------------------------------------------------------------
// HUD

function drawHUD() {
  const ps = (g.world && g.world.players) || [];
  for (let s = 0; s < 3; s++) {
    const x0 = s * 128;
    const p = ps[s];
    const col = SLOT_COLORS[s];
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x0 + 1, 1, 126, 25);
    ctx.fillStyle = col;
    ctx.fillRect(x0 + 1, 1, 126, 1);
    ctx.fillRect(x0 + 1, 25, 126, 1);

    if (!p || !p.active) {
      if (blink(30)) text('TRYK SLÅ', x0 + 64, 6, { color: col, align: 'center' });
      text('(' + SLOT_KEYS[s] + ')', x0 + 64, 15, { color: '#aaa', align: 'center' });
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

  if (blink(30) && g.t > 50) {
    text('TRYK SLÅ / ENTER', W / 2, 112, { color: '#fff', scale: 2, align: 'center' });
  }
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 197, W, 19);
  text('P1: WASD F G    P2: IJKL O P    P3: PILE 1 2', W / 2, 199, { color: '#ffe', align: 'center' });
  text('ESC PAUSE   M LYD   N MUSIK', W / 2, 208, { color: '#99a', align: 'center' });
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

    text('SPILLER ' + (s + 1), cx, 32, { color: col, align: 'center' });

    if (!c.joined) {
      if (blink(30)) text('TRYK SLÅ', cx, 100, { color: col, scale: 2, align: 'center' });
      text('(' + SLOT_KEYS[s] + ')', cx, 120, { color: '#aaa', align: 'center' });
      continue;
    }
    const m = MONSTERS[c.idx];
    const info = MONSTER_INFO[m];
    drawScaled('portrait_' + m, 0, cx, 92, 2);
    if (!c.ready) {
      const bob = blink(20) ? 0 : 1;
      text('<', cx - 52 + bob, 64, { color: '#fff', scale: 2 });
      text('>', cx + 42 - bob, 64, { color: '#fff', scale: 2 });
    }
    text(info.name, cx, 98, { color: info.color, scale: 2, align: 'center' });
    const anim = c.ready ? 'punch' : 'idle';
    sprites.draw(ctx, 'mon_' + m + '_' + anim, Math.floor(g.frame / (c.ready ? 10 : 20)), cx, 150, { flip: s === 2 });
    text(info.desc[0], cx, 156, { color: '#ccc', align: 'center' });
    text(info.desc[1], cx, 165, { color: '#ccc', align: 'center' });
    if (c.ready) {
      ctx.fillStyle = '#1e6e1e';
      ctx.fillRect(cx - 30, 176, 60, 16);
      text('KLAR!', cx, 178, { color: '#b8ffb8', scale: 2, align: 'center' });
    } else {
      text('SLÅ = KLAR', cx, 178, { color: blink(15) ? '#fff' : '#888', align: 'center' });
      text('HOP = TILBAGE', cx, 187, { color: '#777', align: 'center' });
    }
  }
  if (sel.goT > 0) {
    dim(Math.min(0.6, sel.goT / 45));
    text('SMADR LØS!', W / 2, 96, { color: '#ffd84a', scale: 3, align: 'center' });
  } else {
    text('ENTER = START    ESC = TILBAGE', W / 2, 205, { color: '#99a', align: 'center' });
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
  text('PAUSE', W / 2, 76, { color: '#fff', scale: 4, align: 'center' });
  if (blink(30)) text('ESC / ENTER FOR AT FORTSÆTTE', W / 2, 120, { color: '#ffd84a', align: 'center' });
  text('M: LYD ' + (muted ? 'FRA' : 'TIL') + '    N: MUSIK ' + (musicEnabled ? 'TIL' : 'FRA'), W / 2, 136, { color: '#aab', align: 'center' });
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
  }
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
    render();
    g.error = null;
  } catch (err) {
    if (!g.error) console.error(err);
    g.error = err;
    drawError();
  }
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
