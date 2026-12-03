// world.js – BYKNUSERNE gameplay (GAMEPLAY-agenten)
// Se KONTRAKT.md. Logisk opløsning 384x216, gaden ved y=196, fast tidsskridt 1/60 s.
import { drawText, textWidth } from './sprites.js';
import { TAUNTS, wrapTaunt } from './taunts.js';
import { statsFor } from './monsters.js';

// ---------------------------------------------------------------------------
// Konstanter
// ---------------------------------------------------------------------------
const W = 384, H = 216, GROUND = 196, T = 16;
const GRAV = 0.22, MAX_FALL = 6, JUMP_V = -5.0, WALK = 1.15, CLIMB = 0.85;
const HB_HALF = 7, HB_H = 26;                 // monster-hitbox (bund-midte)
// Faldskade: fald under SAFE_FALL px er gratis; derover koster hver pixel FALL_DMG energi (højst FALL_MAX).
const DYN_CHANCE = 0.3, DYN_FIRE = 1.6, DYN_DMG = 7; // dynamitsoldater: andel, kasteinterval (× soldat), skade
const COP_FIRE = 2.5;     // betjentes skudinterval (× soldat): halvt så tit som før (1,25)
const SHOCK_LEN = 50, SHOCK_STUN = 30; // stød fra fjernsyn: varighed og hvor længe man er lammet (frames)
const SAFE_FALL = 64, FALL_DMG = 0.3, FALL_MAX = 35;
const PUNCH_LEN = 16, PUNCH_HIT_AT = 12;
// sjove ting i vinduerne (sprite pr. indhold)
// sprites for folk på gaden efter type (who): gå/løbe og mast
const WHO_WALK = { civ: 'civ_walk', soldier: 'soldier_walk', police: 'police_walk' };
const WHO_FLAT = { civ: 'civ_flat', soldier: 'soldier_flat', police: 'police_flat' };
const WIN_SPRITE = { toilet: 'win_toilet', cat: 'win_cat', tv: 'win_tv', cake: 'win_cake' };
const STOMP_LEN = 18, STOMP_HIT = 9;           // tramp: løft foden i 9 frames, så BANG      // slaget rammer, når timeren passerer 12
const COLLAPSE_AT = 0.55;                     // andel huller før bygningen vælter
const RESPAWN_FRAMES = 180;                   // 3 s
const SPAWN_INVULN = 150;                     // 2,5 s blink efter genopståen
const MAX_EVENTS = 64;

const NAMES = { grus: 'GRUS', slimo: 'SLIMO', volt: 'VOLT' };
const START_X = [48, 192, 336];
const CITIES = [
  'ODENSE', 'AARHUS', 'AALBORG', 'ESBJERG', 'RANDERS', 'KOLDING', 'HORSENS', 'VEJLE',
  'ROSKILDE', 'HERNING', 'SILKEBORG', 'NÆSTVED', 'FREDERICIA', 'VIBORG', 'KØGE',
  'HOLSTEBRO', 'SLAGELSE', 'HILLERØD', 'SØNDERBORG', 'SVENDBORG', 'HJØRRING', 'HOLBÆK',
  'FREDERIKSHAVN', 'RINGSTED', 'SKIVE', 'THISTED', 'KØBENHAVN',
];
const SKIES = ['#8fd0f0', '#f6b77a', '#9db4f0', '#f19a8e', '#7fd6c2', '#c9a4e8'];
const STYLES = ['a', 'b', 'c'];

// Seedet PRNG (mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- skyer (CC0 "Pixel Art Clouds" af DustDFG, se CREDITS.md) ----------------
// Kosmetisk baggrund: driver langsomt; mangler billedet, tegnes blot ingen skyer.
const CLOUD_IMG = typeof Image !== 'undefined' ? new Image() : null;
if (CLOUD_IMG) CLOUD_IMG.src = new URL('../assets/img/clouds.png', import.meta.url).href;
const CLOUD_RECTS = [[3, 4, 63, 19], [3, 28, 63, 19], [74, 0, 37, 24], [74, 24, 37, 24], [6, 59, 86, 48]];
function drawClouds(ctx, level) {
  if (!CLOUD_IMG || !CLOUD_IMG.complete || !CLOUD_IMG.naturalWidth) return;
  const t = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
  const n = 4 + (level % 3);
  for (let i = 0; i < n; i++) {
    const r = CLOUD_RECTS[(i * 3 + level) % CLOUD_RECTS.length];
    const speed = 2 + ((i * 7 + level) % 5);          // px/s, fjerne skyer langsomt
    const span = W + r[2] + 40;
    const x = Math.floor(((i * 97 + level * 53 + t * speed) % span) - r[2] - 20);
    const y = 34 + ((i * 41 + level * 17) % 70);
    ctx.drawImage(CLOUD_IMG, r[0], r[1], r[2], r[3], x, y, r[2], r[3]);
  }
}

// ---------------- eksplosion (CC0 "Explosion" af Snabisch, se CREDITS.md) ----------------
// 16 billeder á 50x50 i én stribe; mangler billedet, bruges den kodetegnede fx_explosion.
const BOOM_IMG = typeof Image !== 'undefined' ? new Image() : null;
if (BOOM_IMG) BOOM_IMG.src = new URL('../assets/img/boom.png', import.meta.url).href;
const BOOM_FRAMES = 16, BOOM_SIZE = 50;
const boomReady = () => BOOM_IMG && BOOM_IMG.complete && BOOM_IMG.naturalWidth > 0;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const overlap = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const inRect = (x, y, r) => x >= r.l && x <= r.r && y >= r.t && y <= r.b;

// ---------------------------------------------------------------------------
// Sværhedsgrad
// ---------------------------------------------------------------------------
function difficulty(L) {
  return {
    soldierMax: Math.min(1 + Math.ceil(L / 2), 6),          // L1: 2
    soldierEvery: Math.max(150, 420 - L * 30),
    soldierFire: Math.max(70, 170 - L * 10),
    bulletSpeed: Math.min(1.35 + L * 0.08, 2.4),
    bulletDmg: (L < 3 ? 2 : 3) * 1.25,                    // alm. skud giver 25% mere skade
    aimJitter: Math.max(0.05, 0.22 - L * 0.02),
    tankMax: L >= 2 ? Math.min(1 + Math.floor((L - 2) / 3), 3) : 0,
    tankEvery: Math.max(360, 900 - L * 50),
    tankFire: Math.max(110, 240 - L * 12),
    heliMax: L >= 3 ? Math.min(1 + Math.floor((L - 3) / 3), 3) : 0,
    heliEvery: Math.max(420, 1000 - L * 50),
    heliFire: Math.max(90, 200 - L * 10),
    policeMax: L < 3 ? 1 : 2,                              // politibiler ad gangen (fra dag 1)
    policeEvery: Math.max(480, 1100 - L * 50),
    winSoldier: L >= 2 ? Math.min(0.02 + 0.015 * L, 0.12) : 0,
    bomb: Math.min(0.03 + 0.01 * L, 0.1),
    drain: (0.3 + 0.03 * Math.min(L, 10)) / 60,           // energi pr. frame
  };
}

// ---------------------------------------------------------------------------
// Byopbygning
// ---------------------------------------------------------------------------
// Specialbygninger: facade, skilt, ekstra point når de vælter, og hvad der typisk er i vinduerne
const SPECIALS = {
  hospital: { style: 'd', sign: 'HOSPITAL', signBg: '#c8382c', bonus: 750 },
  townhall: { style: 'a', sign: 'RÅDHUS', signBg: '#6b2830', bonus: 1500 },
  bakery:   { style: 'c', sign: 'BAGER', signBg: '#c86e45', bonus: 750 },
  hotel:    { style: 'e', sign: 'HOTEL', signBg: '#33204f', bonus: 750 },
  police:   { style: 'b', sign: 'POLITI', signBg: '#1e2a4c', bonus: 1000 },
};
const SPECIAL_IDS = Object.keys(SPECIALS);
const MAX_ROWS = 10;            // højeste hus (inkl. tag): toppen ved y = 36

// Byen har to rækker huse: en forreste række og en bageste række med højere huse, der står delvist
// skjult bag de forreste. Det forreste hus skal smadres, før man kan komme ind til det bagved,
// men en fri kant på et bagerste hus kan man klatre op ad.
function buildCity(level, rng) {
  // --- forreste række (forskellige højder) ---
  let n = clamp(3 + Math.floor((level - 1) / 2) + (rng() < 0.5 ? 1 : 0), 3, 6);
  if (level === 1) n = 3 + (rng() < 0.5 ? 1 : 0);
  const maxFloors = Math.min(7, 4 + level);
  const widths = [];
  for (let i = 0; i < n; i++) widths.push(3 + Math.floor(rng() * 3));
  const margin = 8;
  const gapFor = (k) => (k >= 6 ? 16 : 20);
  const need = () => widths.reduce((s, w) => s + w * T, 0) + (widths.length - 1) * gapFor(widths.length) + 2 * margin;
  while (need() > W) {
    let wi = -1;
    for (let i = 0; i < widths.length; i++) if (widths[i] > 3 && (wi < 0 || widths[i] > widths[wi])) wi = i;
    if (wi >= 0) widths[wi]--; else widths.pop();
  }
  n = widths.length;
  const gap = gapFor(n);
  const slack = W - need();
  const weights = []; let ws = 0;
  for (let i = 0; i <= n; i++) { const w = 0.3 + rng(); weights.push(w); ws += w; }
  const extra = weights.map((w) => Math.floor((w / ws) * slack));
  const front = [];
  let x = margin + extra[0];
  for (let i = 0; i < n; i++) {
    const cols = widths[i];
    const floors = 3 + Math.floor(rng() * (maxFloors - 2));          // 3..maxFloors etager
    front.push({ x, cols, rows: floors + 1, layer: 0 });
    x += cols * T + gap + extra[i + 1];
  }

  // --- bageste række: højere huse, der står delvist bag de forreste ---
  const nBack = level === 1 ? 1 + (rng() < 0.5 ? 1 : 0) : 2 + (level >= 4 && rng() < 0.6 ? 1 : 0);
  const back = [];
  for (let k = 0; k < nBack; k++) {
    for (let tries = 0; tries < 30; tries++) {
      const cols = 3 + Math.floor(rng() * 3);
      const bx = margin + Math.floor(rng() * (W - 2 * margin - cols * T));
      // ikke oven i et andet bagerste hus
      if (back.some((o) => bx < o.x + o.cols * T + 8 && bx + cols * T + 8 > o.x)) continue;
      // så højt, at det rager mindst 2 etager op over de forreste huse foran det
      const over = front.filter((f) => bx < f.x + f.cols * T && bx + cols * T > f.x);
      const tallest = over.reduce((m, f) => Math.max(m, f.rows), 0);
      if (!over.length && rng() < 0.7) continue;                        // helst delvist bag et forreste hus
      const rows = clamp(Math.max(tallest + 2, 7) + Math.floor(rng() * 2), 7, MAX_ROWS);
      back.push({ x: bx, cols, rows, layer: 1 });
      break;
    }
  }

  // --- specialbygninger ---
  const all = [...back, ...front];
  const nSpecial = level === 1 ? 1 : 1 + (rng() < 0.6 ? 1 : 0);
  const ids = SPECIAL_IDS.slice();
  for (let k = 0; k < nSpecial && ids.length; k++) {
    const id = ids.splice(Math.floor(rng() * ids.length), 1)[0];
    const free = all.filter((b) => !b.special && !(id === 'townhall' && b.rows >= MAX_ROWS)); // tårnet skal kunne ses
    if (free.length) free[Math.floor(rng() * free.length)].special = id;
  }

  // bageste række først (tegnes bagerst)
  return all.map((p) => makeBuilding(p.x, p.cols, p.rows,
    p.special ? SPECIALS[p.special].style : STYLES[Math.floor(rng() * 3)], rng, level, p.special || null, p.layer));
}

function makeBuilding(x, cols, rows, style, rng, level, special = null, layer = 0) {
  const d = difficulty(level);
  const tiles = [];
  const winPattern = rng() < 0.5; // hvert andet felt vindue eller alle
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      let kind;
      if (r === 0) kind = 'roof';
      else if (winPattern) kind = (c + r) % 2 === 0 || rng() < 0.3 ? 'window' : 'wall';
      else kind = rng() < 0.75 ? 'window' : 'wall';
      const t = { kind, hp: 2, maxHp: 2, hole: false, broken: false, lit: rng() < 0.35, content: null, fireT: 0 };
      if (kind === 'window') {
        const p = rng();
        let acc = 0;
        // specialbygninger har deres egne typiske beboere
        const sp = special === 'hospital' ? (p < 0.14 ? 'medic' : p < 0.26 ? 'civ' : null)
          : special === 'bakery' ? (p < 0.16 ? 'food' : p < 0.28 ? 'cake' : null)
          : special === 'hotel' ? (p < 0.2 ? 'civ' : p < 0.3 ? 'toilet' : null)
          : special === 'townhall' ? (p < 0.06 ? 'star' : null)
          : special === 'police' ? (p < 0.12 ? 'cop' : null) : null;
        if (sp) { t.content = sp; if (sp === 'cop') t.fireT = 60 + Math.floor(rng() * 120); row.push(t); continue; }
        if (p < (acc += 0.10)) t.content = 'civ';
        else if (p < (acc += 0.05)) t.content = 'food';
        else if (p < (acc += d.bomb)) t.content = 'bomb';
        else if (p < (acc += 0.02)) t.content = 'star';
        else if (p < (acc += 0.015)) t.content = 'battery';
        else if (p < (acc += d.winSoldier)) t.content = 'soldier';
        else if (p < (acc += 0.025)) t.content = 'toilet';      // én på toilettet
        else if (p < (acc += 0.03)) t.content = 'cat';
        else if (p < (acc += 0.03)) t.content = 'tv';
        else if (p < (acc += 0.02)) t.content = 'cake';
        t.fireT = 60 + Math.floor(rng() * 120);
      }
      row.push(t);
    }
    tiles.push(row);
  }
  return {
    x, cols, rows, w: cols * T, top: GROUND - rows * T, style, tiles,
    holes: 0, total: cols * rows, state: 'standing', sink: 0, lastHitBy: -1,
    layer, special, bonus: special ? SPECIALS[special].bonus : 500,
  };
}

// ---------------------------------------------------------------------------
// createWorld
// ---------------------------------------------------------------------------
export function createWorld({ level = 1, sprites, players = [] } = {}) {
  level = Math.max(1, Math.floor(level) || 1);
  const cityRng = makeRng(level * 9973 + 17);
  const rng = makeRng(level * 7919 + 1234567);
  const diff = difficulty(level);
  const buildings = buildCity(level, cityRng);

  const soldiers = [], tanks = [], helis = [], civs = [], shots = [], parts = [], texts = [];
  const flyers = [];
  const flats = [];
  const smokes = [];
  const puffs = [];   // røgskyer, der stiger op  // røgsøjler (fra fjernsyn)
  const booms = [];   // store eksplosioner (billedstribe)   // masede folk på fortovet (forsvinder efter lidt tid)
  const cars = [];     // politibiler   // byfolk, der er slået op i luften (lander og løber væk)
  const timers = {
    soldier: 240, tank: 600, heli: 900, winSpawn: 200, civ: 360, police: 420,
  };
  let completeT = 0;
  let frame = 0;

  const world = {
    level,
    cityName: CITIES[(level - 1) % CITIES.length],
    players: [null, null, null],
    events: [],
    shake: 0,
    buildings,
    update, draw, addPlayer, isComplete, isGameOver,
  };

  function ev(name) { if (world.events.length < MAX_EVENTS) world.events.push(name); }

  // ---------------- spillere / monstre ----------------
  function makeMonster(slot, monster, score, lives) {
    const id = NAMES[monster] ? monster : 'grus';
    const m = {
      slot, monster: id, name: NAMES[id], health: 100, score: score || 0,
      lives: lives == null ? 3 : lives, active: true,
      x: START_X[slot] ?? 192, y: GROUND, vx: 0, vy: 0, facing: slot === 2 ? -1 : 1,
      state: 'ground', onRoof: null, climbB: null, side: 0, climbMoving: false,
      punchTimer: 0, punchDir: 'side', eatTimer: 0, stompT: 0, hurtTimer: 0, invuln: 0, spawnInvuln: 0,
      knockT: 0, respawnT: 0, animT: 0, fallTop: null,
      st: statsFor(id),                                    // monsterets styrker/svagheder (monsters.js)
      get alive() { return this.state === 'ground' || this.state === 'air' || this.state === 'climb'; },
    };
    if (m.lives <= 0) { m.active = false; m.state = 'gone'; }
    return m;
  }

  for (const ps of players) {
    if (!ps) continue;
    const slot = ps.slot | 0;
    if (slot < 0 || slot > 2) continue;
    world.players[slot] = makeMonster(slot, ps.monster, ps.score, ps.lives);
  }

  function addPlayer(slot, monster) {
    if (slot < 0 || slot > 2) return null;
    const cur = world.players[slot];
    if (cur && cur.active) return cur;
    const m = makeMonster(slot, monster, 0, 3);
    m.state = 'air'; m.y = -10; m.spawnInvuln = SPAWN_INVULN;
    world.players[slot] = m;
    ev('join');
    return m;
  }

  const monsters = () => world.players.filter((p) => p && p.alive);
  const hb = (m) => ({ l: m.x - HB_HALF, r: m.x + HB_HALF, t: m.y - HB_H, b: m.y });

  function nearestMonster(x, y, maxD = Infinity) {
    let best = null, bd = maxD;
    for (const m of monsters()) {
      const d = Math.abs(m.x - x) + Math.abs(m.y - y) * 0.5;
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  function addScore(m, pts, x, y) {
    if (!m) return;
    m.score += pts;
    floatText('+' + pts, x, y, '#ffe066');
  }

  function heal(m, amt) { m.health = clamp(m.health + amt, 0, 100); }

  function hurtMonster(m, dmg, force = false) {
    if (!m.alive) return false;
    if (!force && (m.invuln > 0 || m.spawnInvuln > 0)) return false;
    m.health = Math.max(0, m.health - dmg * m.st.armor);
    m.hurtTimer = 14; m.invuln = 12;
    ev('hurt');
    if (m.health <= 0) shrink(m);
    return true;
  }

  /** Lander monsteret oven på folk på gaden (ikke dem inde i bygningerne), bliver de mast: SPLAT! */
  function landOnPeople(m) {
    const under = (x) => Math.abs(x - m.x) < 11;
    let squashed = 0;
    for (let i = civs.length - 1; i >= 0; i--) {
      const c = civs[i];
      if (!under(c.x)) continue;
      civs.splice(i, 1);
      if (c.cat) { flingCat(m, c.x, c.y - 8); continue; }   // katten springer væk i sidste øjeblik
      heal(m, 6); addScore(m, 250, c.x, c.y - 14); squashed++;
      flats.push({ x: c.x, t: 150, who: c.who || 'civ' });
    }
    for (let i = soldiers.length - 1; i >= 0; i--) {
      const s = soldiers[i];
      if (!under(s.x)) continue;
      soldiers.splice(i, 1);
      heal(m, 3); addScore(m, 100, s.x, s.y - 14); squashed++;
      flats.push({ x: s.x, t: 150, who: s.cop ? 'police' : 'soldier' });
    }
    if (!squashed) return;
    world.shake = Math.max(world.shake, 2.5);
    spawnPart('fx_dust', m.x - 6, m.y, 4, 0.3, -0.4, -0.2);
    spawnPart('fx_dust', m.x + 6, m.y, 4, 0.3, 0.4, -0.2);
    ev('splat');
    floatText('SPLAT!', m.x, m.y - 40, '#ffb347');
  }

  /** Skade efter et fald på `dist` pixels. Ingen skade lige efter genopstart. */
  function fallDamage(m, dist) {
    if (dist <= SAFE_FALL || m.spawnInvuln > 0 || m.st.fall <= 0) return;
    const dmg = Math.min(FALL_MAX, (dist - SAFE_FALL) * FALL_DMG) * m.st.fall;
    if (dmg < 1) return;
    hurtMonster(m, dmg, true);
    world.shake = Math.max(world.shake, 3);
    spawnPart('fx_dust', m.x, m.y, 2, 0.3);
    floatText('AV! -' + Math.round(dmg * m.st.armor), m.x, m.y - 34, '#ff9b6b');
  }

  function fall(m) { m.state = 'air'; m.onRoof = null; m.climbB = null; if (m.vy < 0) m.vy = 0; }

  function shrink(m) {
    m.state = 'mini'; m.onRoof = null; m.climbB = null;
    m.lives = Math.max(0, m.lives - 1);
    m.punchTimer = 0; m.eatTimer = 0; m.stompT = 0; m.hurtTimer = 0; m.knockT = 0; m.eatWho = null; m.stompVictim = null; m.shockT = 0;
    m.vx = m.x < W / 2 ? -1.4 : 1.4; m.vy = -3.5;
    m.respawnT = RESPAWN_FRAMES;
    m.health = 0;
    ev('shrink');
    spawnPart('fx_hit', m.x, m.y - 10, 2, 0.25);
    floatText('AV!', m.x, m.y - 30, '#ff6b6b');
  }

  function respawn(m) {
    m.health = 100; m.state = 'air';
    m.x = 24 + rng() * (W - 48); m.y = -10; m.vx = 0; m.vy = 0;
    m.spawnInvuln = SPAWN_INVULN; m.invuln = 0; m.hurtTimer = 0; m.knockT = 0; m.fallTop = null;
  }

  // ---------------- bygninger ----------------
  const standing = (b) => b && b.state === 'standing';

  // forreste række først: et stående forreste hus dækker for huset bagved
  const frontFirst = [...buildings].sort((a, b) => a.layer - b.layer);
  /** Er punktet (x, y) skjult bag et stående hus i forreste række? */
  function covered(x, y) {
    for (const f of buildings) {
      if (f.layer !== 0 || !standing(f)) continue;
      if (x >= f.x && x < f.x + f.w && y >= f.top && y < GROUND) return true;
    }
    return false;
  }

  function tileAt(x, y) {
    for (const b of frontFirst) {
      if (!standing(b)) continue;
      if (x >= b.x && x < b.x + b.w && y >= b.top && y < GROUND) {
        const c = Math.floor((x - b.x) / T), r = Math.floor((y - b.top) / T);
        return { b, r, c, tile: b.tiles[r][c] };
      }
    }
    return null;
  }

  function makeHole(b, tile) {
    if (tile.hole) return;
    tile.hole = true; tile.content = null; tile.hp = 0;
    b.holes++;
    if (b.holes / b.total >= COLLAPSE_AT) startCollapse(b);
  }

  function startCollapse(b) {
    if (b.state !== 'standing') return;
    b.state = 'collapsing'; b.sink = 0;
    ev('collapse');
    world.shake = Math.max(world.shake, 4);
    const m = world.players[b.lastHitBy];
    if (m) {
      addScore(m, b.bonus, b.x + b.w / 2, b.top - 6);
      if (b.special) floatText(SPECIALS[b.special].sign + ' VÆLTER!', b.x + b.w / 2, b.top - 18, '#ffd84a');
    }
    for (const row of b.tiles) for (const t of row) t.content = null;
    for (const p of world.players) {
      if (!p) continue;
      if (p.onRoof === b || p.climbB === b) fall(p);
    }
    const nCiv = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < nCiv; i++) spawnCiv(b.x + 4 + rng() * (b.w - 8));
  }

  function updateBuildings() {
    let allDown = true;
    for (const b of buildings) {
      if (b.state === 'collapsing') {
        allDown = false;
        b.sink += 0.6;
        world.shake = Math.max(world.shake, 2.5);
        if (frame % 4 === 0) spawnPart('fx_dust', b.x + rng() * b.w, GROUND + 2, 4, 0.18, (rng() - 0.5) * 0.6, -0.3 - rng() * 0.4);
        if (b.sink >= b.rows * T) {
          b.state = 'rubble';
          ev('crumble');
          for (let i = 0; i < 6; i++) spawnPart('fx_dust', b.x + rng() * b.w, GROUND, 4, 0.15, (rng() - 0.5), -0.5 - rng() * 0.5);
        }
      } else if (b.state === 'standing') {
        allDown = false;
        // soldater i vinduer skyder
        for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
          const t = b.tiles[r][c];
          if ((t.content !== 'soldier' && t.content !== 'cop') || t.hole) continue;
          if (--t.fireT > 0) continue;
          t.fireT = Math.floor(diff.soldierFire * 1.4 * (t.content === 'cop' ? 2 : 1) * (0.8 + rng() * 0.4));
          const sx = b.x + c * T + 8, sy = b.top + r * T + 10;
          if (b.layer && covered(sx, sy)) continue;          // skjult bag et forreste hus
          const tg = nearestMonster(sx, sy, 170);
          if (tg) fireAt('bullet', sx, sy, tg.x, tg.y - 14, diff.bulletSpeed, diff.bulletDmg * (t.content === 'cop' ? 0.8 : 1), t.content === 'cop' ? 'pistol' : 'shoot');
        }
      }
    }
    if (allDown) completeT++;
  }

  // dynamiske vinduesbeboere
  function spawnWindowContent() {
    const live = buildings.filter(standing);
    if (!live.length) return;
    const b = live[Math.floor(rng() * live.length)];
    const r = 1 + Math.floor(rng() * (b.rows - 1)), c = Math.floor(rng() * b.cols);
    const t = b.tiles[r][c];
    if (t.kind !== 'window' || t.hole || t.content) return;
    const p = rng();
    if (p < diff.winSoldier * 2) { t.content = 'soldier'; t.fireT = 90; }
    else if (p < 0.6) t.content = 'civ';
    else if (p < 0.67) t.content = 'toilet';
    else if (p < 0.74) t.content = 'cat';
    else if (p < 0.8) t.content = 'tv';
    else if (p < 0.86) t.content = 'cake';
    else if (p < 0.92) t.content = 'food';
    else t.content = 'battery';
  }

  // ---------------- monster-opdatering ----------------
  // away: hvis sat (-1/1), klatres der ikke, når man trykker væk fra bygningssiden (så bliver det et hop)
  function tryClimb(m, away = 0) {
    let best = null, bd = 13;
    for (const b of buildings) {
      if (!standing(b) || m.onRoof === b) continue;
      if (m.y <= b.top + 6 || m.y > GROUND) continue;
      const dl = Math.abs(m.x - b.x), dr = Math.abs(m.x - (b.x + b.w));
      // en kant på et bagerste hus kan kun bruges, hvis den ikke er skjult bag et forreste hus
      const freeL = !b.layer || !covered(b.x + 1, m.y - 4), freeR = !b.layer || !covered(b.x + b.w - 1, m.y - 4);
      if (freeL && dl < bd) { bd = dl; best = { b, side: -1 }; }
      if (freeR && dr < bd) { bd = dr; best = { b, side: 1 }; }
    }
    if (!best) return false;
    if (away && away === best.side) return false;
    attachClimb(m, best.b, best.side, m.y);
    return true;
  }

  function attachClimb(m, b, side, y) {
    m.state = 'climb'; m.climbB = b; m.side = side; m.onRoof = null;
    m.x = (side < 0 ? b.x : b.x + b.w) + side * 5;
    m.y = clamp(y, b.top + 4, GROUND);
    m.facing = -side; m.vx = 0; m.vy = 0; m.knockT = 0;
  }

  function tryClimbDown(m) {
    const b = m.onRoof;
    if (!standing(b)) return false;
    if (Math.abs(m.x - b.x) <= 12 && (!b.layer || !covered(b.x + 1, b.top + 18))) { attachClimb(m, b, -1, b.top + 18); return true; }
    if (Math.abs(m.x - (b.x + b.w)) <= 12 && (!b.layer || !covered(b.x + b.w - 1, b.top + 18))) { attachClimb(m, b, 1, b.top + 18); return true; }
    return false;
  }

  function roofLanding(x, prevY, newY) {
    for (const b of buildings) {
      if (!standing(b)) continue;
      if (x >= b.x && x <= b.x + b.w && prevY <= b.top + 0.01 && newY >= b.top) return b;
    }
    return null;
  }

  const DOUBLE_TAP = 20; // frames (~0,33 s) mellem to op-tryk, der tæller som dobbelttryk

  function doJump(m, mx) {
    m.vy = JUMP_V * m.st.jump; m.state = 'air'; m.onRoof = null; m.climbB = null;
    m.vx = mx * WALK * m.st.walk; if (mx) m.facing = mx; ev('jump');
  }

  // ---------------- hån (vises i en ramme øverst på skærmen, se main.js drawTaunts) ----------------
  const TAUNT_FRAMES = 150;   // 2,5 s
  const TAUNT_COOLDOWN = 45;  // mindst 0,75 s mellem to hån

  function updateTaunt(m, inp) {
    if (m.tauntCd > 0) m.tauntCd--;
    if (m.taunt && --m.taunt.t <= 0) m.taunt = null;
    if (m.state === 'mini' || m.state === 'gone') { m.taunt = null; return; }
    if (!inp.tauntPressed || m.tauntCd > 0) return;
    // nærmeste andet monster (til {X})
    let target = null, bd = Infinity;
    for (const o of world.players) {
      if (!o || o === m || !o.alive) continue;
      const d = Math.abs(o.x - m.x) + Math.abs(o.y - m.y);
      if (d < bd) { bd = d; target = o; }
    }
    const pool = TAUNTS.filter((t) => (target || !t.includes('{X}')) && t !== m.lastTaunt);
    const pick = pool[Math.floor(Math.random() * pool.length)];  // kosmetisk: påvirker ikke spillets tilfældighed
    m.lastTaunt = pick;
    const text = pick.replace(/\{X\}/g, target ? target.name : '');
    m.taunt = { lines: wrapTaunt(text, 20), t: TAUNT_FRAMES }; // vises i spillerens pointtavle (main.js)
    m.tauntCd = TAUNT_COOLDOWN;
    ev('select');
  }

  function updateMonster(m, inp) {
    m.animT++;
    if (m.upTapT > 0) m.upTapT--;
    // Dobbelttryk på op: registreres her, så det også virker lige efter, at første tryk startede en klatring
    let dblUp = false;
    if (inp.upPressed) { dblUp = m.upTapT > 0; m.upTapT = dblUp ? 0 : DOUBLE_TAP; }
    updateTaunt(m, inp);
    if (m.state === 'gone') return;
    if (m.state === 'mini') {
      m.vy = Math.min(m.vy + GRAV, MAX_FALL);
      m.x += m.vx; m.y += m.vy;
      if (m.y >= GROUND) { m.y = GROUND; m.vy = Math.abs(m.vy) > 1 ? -Math.abs(m.vy) * 0.55 : 0; }
      if (--m.respawnT <= 0) {
        if (m.lives > 0) respawn(m);
        else { m.state = 'gone'; m.active = false; }
      }
      return;
    }
    if (m.invuln > 0) m.invuln--;
    if (m.spawnInvuln > 0) m.spawnInvuln--;
    if (m.hurtTimer > 0) m.hurtTimer--;

    // energi tikker ned
    if (completeT === 0) {
      m.health -= diff.drain * m.st.drain;
      if (m.health <= 0) { m.health = 0; shrink(m); return; }
    }

    if (m.eatTimer > 0) m.eatTimer--;
    if (m.eatWho && --m.eatWho.t <= 0) m.eatWho = null;
    if (m.stompT > 0 && --m.stompT === STOMP_HIT) {
      // foden rammer jorden
      world.shake = Math.max(world.shake, 2.5);
      spawnPart('fx_dust', m.x + m.facing * 8, m.y, 4, 0.3);
      ev('land'); ev('splat');
      floatText('SPLAT!', m.x + m.facing * 8, m.y - 48, '#ffb347');
      if (m.stompVictim) { flats.push({ x: m.stompVictim.x, t: 150, who: m.stompVictim.who }); m.stompVictim = null; }
    }
    const punchReady = m.punchTimer <= m.st.punchReady;  // VOLT kan slå igen lidt før slaget er færdigt
    if (m.punchTimer > 0) {
      m.punchTimer--;
      if (m.punchTimer === PUNCH_HIT_AT) doPunchHit(m);
      if (!m.alive) return;
    }
    if (punchReady && inp.punchPressed && m.eatTimer === 0 && m.stompT === 0 && !(m.shockT > SHOCK_LEN - SHOCK_STUN)) {
      m.punchTimer = PUNCH_LEN;
      if (inp.up) m.punchDir = 'up';
      else if (inp.down && (m.state !== 'ground' || m.onRoof)) m.punchDir = 'down';
      else m.punchDir = 'side';
      if (m.state === 'climb') {
        // på muren: hold væk fra muren + slå = slag lige bagud; ellers slår man ind mod muren
        const away = (inp.left && m.side < 0) || (inp.right && m.side > 0);
        m.facing = away && m.punchDir === 'side' ? m.side : -m.side;
      }
      ev('punch');
    }

    if (m.shockT > 0) m.shockT--;
    const stunned = m.shockT > SHOCK_LEN - SHOCK_STUN;
    const busy = stunned || m.eatTimer > 0 || m.stompT > 0 || (m.punchTimer > 0 && m.state !== 'air');
    let mx = 0;
    if (!busy) { if (inp.left) mx -= 1; if (inp.right) mx += 1; }
    if (m.knockT > 0) m.knockT--;

    if (m.state === 'ground') {
      if (m.knockT > 0) { m.x += m.vx; m.vx *= 0.85; }
      else { m.vx = mx * WALK * m.st.walk; if (mx) m.facing = mx; m.x += m.vx; }
      m.x = clamp(m.x, 8, W - 8);
      if (m.onRoof) {
        const b = m.onRoof;
        if (!standing(b)) fall(m);
        else if (m.x < b.x - 1 || m.x > b.x + b.w + 1) {
          // går man ud over tagkanten, griber man fat i muren og kan klatre ned (i stedet for at falde)
          const side = m.x < b.x ? -1 : 1;
          if (m.knockT === 0 && (!b.layer || !covered(side < 0 ? b.x + 1 : b.x + b.w - 1, b.top + 18))) attachClimb(m, b, side, b.top + 18);
          else fall(m);
        }
        else m.y = b.top;
      } else m.y = GROUND;
      if (m.state === 'ground' && !busy) {
        let climbed = false;
        if (inp.up && !dblUp) climbed = tryClimb(m, mx);   // op + væk fra bygningen = hop, ikke klatring
        else if (inp.down && m.onRoof) tryClimbDown(m);
        // Hop: hop-tasten, dobbelttryk op, eller op når man ikke klatrer (fx op + til siden)
        if (m.state === 'ground' && (inp.jumpPressed || dblUp || (inp.upPressed && !climbed))) doJump(m, mx);
      }
    } else if (m.state === 'air') {
      if (m.knockT > 0) m.x += m.vx;
      else { m.vx = mx * WALK * m.st.walk; if (mx) m.facing = mx; m.x += m.vx; }
      m.x = clamp(m.x, 8, W - 8);
      const prevY = m.y;
      m.vy = Math.min(m.vy + GRAV, MAX_FALL);
      m.y += m.vy;
      if (m.fallTop == null || m.y < m.fallTop) m.fallTop = m.y;   // højeste punkt i dette fald
      let landed = false;
      if (m.vy > 0) {
        const b = roofLanding(m.x, prevY, m.y);
        if (b) { m.y = b.top; m.onRoof = b; landed = true; }
      }
      if (!landed && m.y >= GROUND) { m.y = GROUND; m.onRoof = null; landed = true; }
      if (landed) {
        if (m.vy > 3) { ev('land'); world.shake = Math.max(world.shake, 1); }
        const impact = m.vy;
        m.state = 'ground'; m.vy = 0; m.knockT = 0;
        if (impact > 1.5 && !m.onRoof) landOnPeople(m);
        fallDamage(m, m.y - (m.fallTop ?? m.y));
        m.fallTop = null;
        if (!m.alive) return;
      } else if (!busy && inp.up && m.vy > -1.5) tryClimb(m, mx);
    } else if (m.state === 'climb') {
      const b = m.climbB;
      if (!standing(b)) { fall(m); return; }
      m.climbMoving = false;
      if (m.punchTimer === 0 && mx !== m.side) m.facing = -m.side;   // vend tilbage mod muren
      if (!busy) {
        if (dblUp && m.y >= GROUND - 8) {
          // Andet op-tryk lige efter at have grebet fat nede ved jorden: lav det om til et hop
          m.x += m.side * 5; doJump(m, mx);
        } else if (inp.jumpPressed || dblUp || (inp.upPressed && mx === m.side)) {
          // Hop væk fra muren: hop-knap (gamepad), dobbelttryk op eller op + væk fra muren
          m.state = 'air'; m.climbB = null; m.vy = -3.2; m.vx = m.side * WALK * 1.4;
          m.knockT = 14; m.facing = m.side; ev('jump');
        } else if (mx === m.side) {
          // væk fra muren: man bliver hængende og kigger bagud (klar til at slå bagud)
          m.facing = m.side;
        } else if (inp.up) {
          m.y -= CLIMB * m.st.climb; m.climbMoving = true;
          if (m.y <= b.top + 3) {
            m.y = b.top; m.x = m.side < 0 ? b.x + 8 : b.x + b.w - 8;
            m.state = 'ground'; m.onRoof = b; m.climbB = null;
          }
        } else if (inp.down && b.layer && covered(m.side < 0 ? b.x + 1 : b.x + b.w - 1, m.y + 2)) {
          fall(m);
        } else if (inp.down) {
          m.y += CLIMB * m.st.climb; m.climbMoving = true;
          if (m.y >= GROUND) { m.y = GROUND; m.state = 'ground'; m.climbB = null; }
        }
      }
    }
  }

  function doPunchHit(m) {
    const f = m.facing;
    let rect;
    if (m.punchDir === 'up') rect = { l: m.x - 9, r: m.x + 9, t: m.y - 52, b: m.y - 18 };
    else if (m.punchDir === 'down') rect = { l: m.x - 9, r: m.x + 9, t: m.y - 10, b: m.y + 18 };
    else rect = { l: Math.min(m.x, m.x + f * 24), r: Math.max(m.x, m.x + f * 24), t: m.y - 26, b: m.y - 6 };
    let hitSomething = false;

    // andre monstre
    for (const o of world.players) {
      if (!o || o === m || !o.alive || o.spawnInvuln > 0) continue;
      if (!overlap(rect, hb(o))) continue;
      if (hurtMonster(o, 4)) {
        hitSomething = true;
        spawnPart('fx_hit', o.x, o.y - 12, 2, 0.25);
        if (!o.alive) continue; // skrumpede af slaget
        o.state = 'air'; o.onRoof = null; o.climbB = null;
        o.vx = (m.punchDir === 'side' ? f : Math.sign(o.x - m.x) || f) * 2.6;
        o.vy = m.punchDir === 'down' ? 1 : -2.2; o.knockT = 16;
      }
    }
    // soldater
    let grabbed = false;
    for (let i = soldiers.length - 1; i >= 0; i--) {
      const s = soldiers[i];
      if (overlap(rect, { l: s.x - 5, r: s.x + 5, t: s.y - 12, b: s.y })) {
        soldiers.splice(i, 1);
        // soldater og betjente bliver – ligesom byfolk – sparket, ædt eller trampet
        grabPerson(m, s.x, s.y - 10, 0, true, s.cop ? 'police' : 'soldier');
        hitSomething = true; grabbed = true;
        break;   // ét offer pr. slag, så man kan se, hvad der sker
      }
    }
    // kampvogne
    for (let i = tanks.length - 1; i >= 0; i--) {
      const k = tanks[i];
      if (overlap(rect, { l: k.x - 14, r: k.x + 14, t: k.y - 14, b: k.y })) {
        hitSomething = true; k.hp--; k.flash = 6;
        spawnPart('fx_hit', k.x, k.y - 8, 2, 0.25);
        if (k.hp <= 0) { tanks.splice(i, 1); explode(k.x, k.y - 4, false); addScore(m, 100, k.x, k.y - 20); }
      }
    }
    // politibiler
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      if (overlap(rect, { l: c.x - 12, r: c.x + 12, t: c.y - 12, b: c.y })) {
        hitSomething = true; c.hp--; c.flash = 6;
        spawnPart('fx_hit', c.x, c.y - 6, 2, 0.25);
        if (c.hp <= 0) { cars.splice(i, 1); explode(c.x, c.y - 4, false); addScore(m, 200, c.x, c.y - 18); }
      }
    }
    // helikoptere
    for (let i = helis.length - 1; i >= 0; i--) {
      const h = helis[i];
      if (overlap(rect, { l: h.x - 15, r: h.x + 15, t: h.y - 16, b: h.y })) {
        hitSomething = true; h.hp--; h.flash = 6;
        spawnPart('fx_hit', h.x, h.y - 8, 2, 0.25);
        if (h.hp <= 0) { h.dead = true; h.vy = 0; addScore(m, 100, h.x, h.y - 20); explode(h.x, h.y - 8, false); }
      }
    }
    // byfolk på gaden: spis
    for (let i = civs.length - 1; i >= 0 && !grabbed; i--) {
      const c = civs[i];
      if (overlap(rect, { l: c.x - 4, r: c.x + 4, t: c.y - 10, b: c.y })) {
        civs.splice(i, 1);
        if (c.cat) flingCat(m, c.x, c.y - 8);
        else grabPerson(m, c.x, c.y - 10, 0, true, c.who || 'civ');
        hitSomething = true;
        break;
      }
    }
    if (!m.alive) return;

    // bygningsfelter: første ikke-hul i slagets retning
    const pts = [];
    if (m.punchDir === 'side') {
      for (let d = 2; d <= 26; d += 3) pts.push([m.x + f * d, m.y - 16]);
    } else {
      const sx = m.state === 'climb' ? m.x + f * 9 : m.x;
      if (m.punchDir === 'up') for (let d = 22; d <= 50; d += 3) pts.push([sx, m.y - d]);
      else for (let d = (m.state === 'climb' ? -8 : 1); d <= 20; d += 3) pts.push([sx, m.y + d]);
    }
    for (const [px, py] of pts) {
      const hit = tileAt(px, py);
      if (!hit || hit.tile.hole) continue;
      // klatrer man, rammer slaget ind mod muren det hus, man hænger på – ikke et hus bagved
      if (m.state === 'climb' && m.punchDir === 'side' && m.facing === -m.side && hit.b !== m.climbB) continue;
      hitTile(m, hit);
      hitSomething = true;
      break;
    }
    if (hitSomething) world.shake = Math.max(world.shake, 0.8);
  }

  function hitTile(m, hit) {
    const { b, r, c, tile } = hit;
    b.lastHitBy = m.slot;
    const tx = b.x + c * T + 8, ty = b.top + r * T + 8;
    if (tile.kind === 'window' && tile.broken && tile.content) {
      const what = tile.content;
      tile.content = null;
      if (what === 'bomb') {
        eatEffect(m, 'bomb', tx, ty);
        makeHole(b, tile);
      } else if (what === 'civ') grabPerson(m, tx, ty);
      else if (what === 'toilet') {
        // fanget med bukserne nede!
        floatText('UPS!', tx, ty - 22, '#ff9bd6');
        grabPerson(m, tx, ty, 200);
      } else if (what === 'cat') flingCat(m, tx, ty);
      else if (what === 'tv') {
        addScore(m, 200, tx, ty - 6);
        floatText('BZZT!', tx, ty - 16, '#aedcf3');
        spawnPart('fx_hit', tx, ty + 4, 2, 0.25);
        electrocute(m, tx, ty);
      } else eatEffect(m, what, tx, ty);
      return;
    }
    if (tile.kind === 'window' && !tile.broken) {
      tile.broken = true; tile.hp = 1; tile.lit = false;
      ev('smash');
      addScore(m, 50, tx, ty - 6);
      spawnPart('fx_hit', tx, ty + 6, 2, 0.25);
      return;
    }
    tile.hp--;
    spawnPart('fx_hit', tx, ty + 6, 2, 0.25);
    if (tile.hp <= 0) {
      ev('crumble');
      spawnPart('fx_dust', tx, ty + 8, 4, 0.2, 0, 0.3);
      makeHole(b, tile);
    }
  }

  /** Monsteret har fat i en person: æd, tramp eller slå – tilfældigt.
   *  Æde giver mest energi, tramp og slag giver flere point. Tramp kræver fast grund under fødderne. */
  function grabPerson(m, x, y, bonus = 0, street = false, who = 'civ') {
    ev('scream');
    // på gaden står teksterne over monsterets hoved, så man kan se, hvad der sker med personen
    const ty = street ? Math.min(y, m.y - 30) : y;
    if (bonus) addScore(m, bonus, x, ty - 16);
    let act;
    if (street && m.state === 'ground') {
      // folk på gaden: spark 40%, æd 35%, tramp 25%
      const p = rng();
      act = p < 0.4 ? 'kick' : p < 0.75 ? 'eat' : 'stomp';
    } else {
      const acts = m.state === 'ground' ? ['eat', 'stomp', 'fling'] : ['eat', 'fling'];
      act = acts[Math.floor(rng() * acts.length)];
    }
    if (act === 'eat') {
      eatEffect(m, who === 'civ' ? 'civ' : 'soldier', x, ty);
      m.eatWho = { t: 18, who };                       // personen ses i monsterets mund, mens den ædes
      floatText(['GUFF!', 'NAM!', 'SLURP!'][Math.floor(rng() * 3)], x, ty - 18, '#7dff7d');
      return;
    }
    m.punchTimer = 0;
    if (act === 'stomp') {
      m.stompT = STOMP_LEN; m.vx = 0;
      m.stompVictim = { x: m.x + (m.facing || 1) * 9, who };   // personen står under foden, til den bliver mast
      heal(m, 6); addScore(m, 250, x, ty - 6);
      return;
    }
    // slå personen op i luften – eller spark den langt hen ad gaden
    const dir = m.facing || 1;
    const kick = act === 'kick';
    flyers.push(kick
      ? { x, y, vx: dir * (2.3 + rng() * 0.9), vy: -3.4 - rng() * 0.8, t: 0, who }
      : { x, y, vx: dir * (2 + rng() * 1.2), vy: -3.2 - rng() * 1.3, t: 0, who });
    heal(m, 3); addScore(m, 300, x, ty - 6);
    spawnPart('fx_hit', x, y + 4, 2, 0.25);
    floatText(kick ? 'SPARK!' : 'POW!', x, ty - 16, kick ? '#7dd3ff' : '#ff6bd6');
    ev('punch');
  }

  /** Fjernsynet giver stød: lyn om monsteret, røg fra vinduet, kort lammelse – og man falder ned af muren. */
  function electrocute(m, tx, ty) {
    hurtMonster(m, 4, true);
    ev('zap');
    m.shockT = SHOCK_LEN;
    m.punchTimer = 0;
    world.shake = Math.max(world.shake, 1.5);
    smokes.push({ x: tx, y: ty + 2, t: 150 });            // røgen vælter ud af det smadrede fjernsyn
    if (m.state === 'climb') {
      // slipper muren og ryger lidt ud fra den
      const side = m.side || 1;
      fall(m);
      m.vx = side * 1.2; m.knockT = 14; m.vy = -1;
      floatText('AUV!', m.x, m.y - 40, '#ffd84a');
    }
  }

  /** Katten springer ud af vinduet, lander på benene og stikker af. */
  function flingCat(m, x, y) {
    const dir = m.facing || 1;
    flyers.push({ x, y, vx: dir * (1.2 + rng() * 0.8), vy: -2.5 - rng(), t: 0, cat: true });
    addScore(m, 150, x, y - 6);
    floatText('MIAV!', x, y - 16, '#ffb347');
    ev('star');
  }

  function updateFlyers() {
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i];
      f.t++; f.x += f.vx; f.y += f.vy; f.vy = Math.min(f.vy + 0.15, 5);
      if (f.x < -12 || f.x > W + 12) { flyers.splice(i, 1); continue; }
      const roof = f.vy > 0 ? roofLanding(f.x, f.y - f.vy, f.y) : null;
      if (roof || f.y >= GROUND) {
        // lander på numsen og løber væk
        const y = roof ? roof.top : GROUND;
        spawnPart('fx_dust', f.x, y + 2, 4, 0.35);
        if (!roof && civs.length < 8) civs.push({ x: f.x, y: GROUND, vx: Math.sign(f.vx) * (f.cat ? 1.6 : 0.9), animT: 0, cat: !!f.cat, who: f.who });
        flyers.splice(i, 1);
      }
    }
  }

  function eatEffect(m, what, x, y) {
    m.eatTimer = 18; m.punchTimer = 0;
    switch (what) {
      case 'civ': heal(m, 12); addScore(m, 200, x, y - 6); ev('eat'); break;
      case 'soldier': case 'cop': heal(m, 8); addScore(m, 100, x, y - 6); ev('eat'); break;
      case 'medic': heal(m, 30); addScore(m, 100, x, y - 6); floatText('AHH!', x, y - 16, '#7dff7d'); ev('eat'); break;
      case 'food': heal(m, 20); addScore(m, 100, x, y - 6); floatText('GNASK!', x, y - 16, '#ffb36b'); ev('crunch'); break;
      case 'cake': heal(m, 25); addScore(m, 150, x, y - 6); floatText('NAM!', x, y - 16, '#ffb36b'); ev('crunch'); break;
      case 'star': addScore(m, 1000, x, y - 6); ev('star'); break;
      case 'battery': m.health = 100; addScore(m, 100, x, y - 6); floatText('FULD ENERGI!', x, y - 16, '#7dff7d'); ev('eat'); break;
      case 'bomb':
        m.eatTimer = 0;
        ev('yuck');
        explode(x, y + 8, false);
        hurtMonster(m, 20, true);
        floatText('BUH!', x, y - 10, '#ff6b6b');
        break;
    }
  }

  // ---------------- fjender ----------------
  function liveBuildingsLeft() { return buildings.some((b) => b.state === 'standing'); }

  function spawnSoldier() {
    const fromLeft = rng() < 0.5;
    soldiers.push({
      x: fromLeft ? -8 : W + 8, y: GROUND, vx: (fromLeft ? 1 : -1) * (0.35 + rng() * 0.2),
      face: fromLeft ? 1 : -1, keep: 50 + rng() * 70, state: 'walk',
      fireT: Math.floor(diff.soldierFire * (0.6 + rng() * 0.6)), shootAnim: 0, animT: 0, leaving: false,
      dyn: rng() < DYN_CHANCE,   // nogle soldater kaster dynamit i stedet for at skyde
    });
  }
  /** Politibil: kører ind med sirene, sætter to betjente af og kører igen. */
  function spawnPoliceCar() {
    const fromLeft = rng() < 0.5;
    cars.push({
      x: fromLeft ? -20 : W + 20, y: GROUND, face: fromLeft ? 1 : -1, state: 'in',
      stopX: fromLeft ? 30 + rng() * 90 : W - 30 - rng() * 90, t: 0, hp: 2, flash: 0, animT: 0,
    });
    ev('siren');
  }
  function spawnCop(x, face) {
    soldiers.push({
      x, y: GROUND, vx: 0, face, keep: 45 + rng() * 60, state: 'walk', cop: true,
      fireT: 80 + Math.floor(rng() * 120), shootAnim: 0, animT: 0, leaving: false,
    });
  }
  function updateCars(spawning) {
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      c.animT++; if (c.flash > 0) c.flash--;
      if (c.state === 'in') {
        c.x += c.face * 1.6;
        if ((c.face > 0 && c.x >= c.stopX) || (c.face < 0 && c.x <= c.stopX)) {
          c.state = 'park'; c.t = 0;
          if (spawning) { spawnCop(c.x - c.face * 8, c.face); spawnCop(c.x + c.face * 6, c.face); }
          spawnPart('fx_dust', c.x - c.face * 12, c.y, 4, 0.3);
        }
      } else if (c.state === 'park') {
        if (++c.t > 240 || !spawning) { c.state = 'out'; c.face = -c.face; }
      } else {
        c.x += c.face * 1.8;
        if (c.x < -30 || c.x > W + 30) cars.splice(i, 1);
      }
    }
  }

  function spawnTank() {
    const fromLeft = rng() < 0.5;
    tanks.push({
      x: fromLeft ? -16 : W + 16, y: GROUND, vx: (fromLeft ? 1 : -1) * 0.3, face: fromLeft ? 1 : -1,
      keep: 90 + rng() * 60, hp: 3, fireT: Math.floor(diff.tankFire * 0.7), animT: 0, flash: 0,
    });
  }
  function spawnHeli() {
    const fromLeft = rng() < 0.5;
    helis.push({
      x: fromLeft ? -20 : W + 20, y: 50 + rng() * 30, face: fromLeft ? 1 : -1,
      hp: 2, fireT: Math.floor(diff.heliFire * 0.8), animT: 0, flash: 0, dead: false, vy: 0,
      offs: (rng() < 0.5 ? -1 : 1) * (50 + rng() * 30),
    });
  }
  function spawnCiv(x) {
    if (civs.length >= 8) return;
    civs.push({ x, y: GROUND, vx: (rng() < 0.5 ? -1 : 1) * (0.5 + rng() * 0.3), animT: 0 });
  }

  function fireAt(kind, sx, sy, tx, ty, speed, dmg, sound = 'shoot') {
    let dx = tx - sx, dy = ty - sy;
    const d = Math.hypot(dx, dy) || 1;
    let ang = Math.atan2(dy, dx) + (rng() - 0.5) * 2 * diff.aimJitter;
    shots.push({ kind, x: sx, y: sy, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, g: 0, dmg, life: 400 });
    void d;
    ev(sound);
  }

  function fireShell(sx, sy, tx, ty) {
    const g = 0.05;
    const dx = tx - sx, dy = ty - sy;
    const t = clamp(Math.abs(dx) / 1.6, 25, 110);
    const vx = dx / t, vy = (dy - 0.5 * g * t * t) / t;
    shots.push({ kind: 'shell', x: sx, y: sy, vx, vy: Math.max(vy, -5), g, dmg: 6, life: 400 });
    ev('cannon');
  }

  /** Dynamit: kastes i en høj bue, ryger med lunte og springer ved jorden eller ved et monster. */
  function throwDynamite(sx, sy, tx, ty) {
    const g = 0.12;
    const dx = tx - sx;
    const t = clamp(Math.abs(dx) / 1.5, 30, 70);
    const vx = dx / t, vy = (ty - sy - 0.5 * g * t * t) / t;
    shots.push({ kind: 'dynamite', x: sx, y: sy, vx, vy: Math.max(vy, -5.5), g, dmg: DYN_DMG, life: 400 });
    ev('whistle');
  }

  function explode(x, y, hurts = true, dmg = 6, radius = 16) {
    ev('explode');
    world.shake = Math.max(world.shake, 2);
    if (boomReady()) booms.push({ x, y: Math.min(y + 14, GROUND + 4), f: 0 });
    else spawnPart('fx_explosion', x, y + 12, 5, 0.25);
    if (!hurts) return;
    for (const m of monsters()) {
      if (Math.abs(m.x - x) < radius + HB_HALF && y > m.y - HB_H - radius && y < m.y + radius) hurtMonster(m, dmg);
    }
  }

  function updateEnemies() {
    const spawning = liveBuildingsLeft();
    if (spawning) {
      if (--timers.soldier <= 0) {
        timers.soldier = Math.floor(diff.soldierEvery * (0.7 + rng() * 0.6));
        if (soldiers.filter((x) => !x.cop).length < diff.soldierMax) spawnSoldier();
      }
      // en stående politistation sender politibiler dobbelt så tit
      if (buildings.some((b) => b.special === 'police' && standing(b))) timers.police--;
      if (--timers.police <= 0) {
        timers.police = Math.floor(diff.policeEvery * (0.7 + rng() * 0.6));
        if (cars.length < diff.policeMax) spawnPoliceCar();
      }
      if (diff.tankMax > 0 && --timers.tank <= 0) {
        timers.tank = Math.floor(diff.tankEvery * (0.7 + rng() * 0.6));
        if (tanks.length < diff.tankMax) spawnTank();
      }
      if (diff.heliMax > 0 && --timers.heli <= 0) {
        timers.heli = Math.floor(diff.heliEvery * (0.7 + rng() * 0.6));
        if (helis.filter((h) => !h.dead).length < diff.heliMax) spawnHeli();
      }
      if (--timers.winSpawn <= 0) { timers.winSpawn = 150 + Math.floor(rng() * 150); spawnWindowContent(); }
      if (--timers.civ <= 0) {
        timers.civ = 300 + Math.floor(rng() * 300);
        const live = buildings.filter(standing);
        if (live.length) { const b = live[Math.floor(rng() * live.length)]; spawnCiv(b.x + rng() * b.w); }
      }
    }

    updateCars(spawning);

    // soldater og betjente
    for (let i = soldiers.length - 1; i >= 0; i--) {
      const s = soldiers[i];
      s.animT++;
      if (s.shootAnim > 0) s.shootAnim--;
      const tg = spawning ? nearestMonster(s.x, s.y) : null;
      if (!tg) s.leaving = true;
      if (s.leaving) {
        s.state = 'walk'; s.vx = (s.x < W / 2 ? -1 : 1) * 0.6; s.face = Math.sign(s.vx);
        s.x += s.vx;
      } else {
        const dx = tg.x - s.x, adx = Math.abs(dx);
        s.face = Math.sign(dx) || s.face;
        if (adx < 26) { s.state = 'walk'; s.vx = -s.face * 0.6; s.x += s.vx; }
        else if (adx > s.keep + 40) { s.state = 'walk'; s.vx = s.face * 0.45; s.x += s.vx; }
        else if (s.state === 'walk' && adx > s.keep) { s.vx = s.face * 0.45; s.x += s.vx; }
        else {
          s.state = 'aim';
          if (--s.fireT <= 0) {
            // betjente har pistol: skyder halvt så tit og svagere end soldater
            s.fireT = Math.floor(diff.soldierFire * (s.cop ? COP_FIRE : s.dyn ? DYN_FIRE : 1) * (0.8 + rng() * 0.4));
            s.shootAnim = s.dyn ? 16 : 10;
            if (s.dyn) throwDynamite(s.x + s.face * 3, s.y - 14, tg.x, tg.y - 6);
            else {
              // betjente: lettere pistollyd i stedet for gevær
              fireAt('bullet', s.x + s.face * 4, s.y - 8, tg.x, tg.y - 14, diff.bulletSpeed, diff.bulletDmg * (s.cop ? 0.8 : 1), s.cop ? 'pistol' : 'shoot');
            }
          }
        }
      }
      if (s.x < -30 || s.x > W + 30) soldiers.splice(i, 1);
    }

    // kampvogne
    for (let i = tanks.length - 1; i >= 0; i--) {
      const k = tanks[i];
      k.animT++; if (k.flash > 0) k.flash--;
      const tg = spawning ? nearestMonster(k.x, k.y) : null;
      if (!tg) { k.vx = (k.x < W / 2 ? -1 : 1) * 0.5; k.face = Math.sign(k.vx); k.x += k.vx; }
      else {
        const dx = tg.x - k.x, adx = Math.abs(dx);
        k.face = Math.sign(dx) || k.face;
        if (adx > k.keep + 20) { k.x += k.face * 0.3; }
        else if (adx < k.keep - 40) { k.x -= k.face * 0.3; }
        if (k.x > 8 && k.x < W - 8 && --k.fireT <= 0) {
          k.fireT = Math.floor(diff.tankFire * (0.8 + rng() * 0.4));
          fireShell(k.x + k.face * 12, k.y - 10, tg.x, tg.y - 12);
        }
      }
      k.x = clamp(k.x, -40, W + 40);
      if (!tg && (k.x <= -40 || k.x >= W + 40)) tanks.splice(i, 1);
    }

    // helikoptere
    for (let i = helis.length - 1; i >= 0; i--) {
      const h = helis[i];
      h.animT++; if (h.flash > 0) h.flash--;
      if (h.dead) {
        h.vy = Math.min(h.vy + 0.15, 4); h.y += h.vy;
        if (frame % 6 === 0) spawnPart('fx_dust', h.x, h.y, 4, 0.2, 0, -0.2);
        if (h.y >= GROUND) { helis.splice(i, 1); explode(h.x, GROUND - 4, true, 8, 18); }
        continue;
      }
      const tg = spawning ? nearestMonster(h.x, h.y) : null;
      let tx, ty;
      if (tg) { tx = clamp(tg.x + h.offs, 20, W - 20); ty = clamp(tg.y - 70, 46, 120); }
      else { tx = h.x < W / 2 ? -60 : W + 60; ty = h.y; }
      const dx = tx - h.x, dy = ty - h.y;
      h.x += clamp(dx * 0.03, -0.9, 0.9);
      h.y += clamp(dy * 0.03, -0.6, 0.6);
      if (tg) {
        h.face = Math.sign(tg.x - h.x) || h.face;
        if (Math.abs(dx) < 40 && --h.fireT <= 0) {
          h.fireT = Math.floor(diff.heliFire * (0.8 + rng() * 0.4));
          fireAt('rocket', h.x + h.face * 10, h.y - 4, tg.x, tg.y - 14, 1.8, 6);
        }
        if (rng() < 0.003) h.offs = -h.offs;
      } else if (h.x < -50 || h.x > W + 50) helis.splice(i, 1);
    }

    // byfolk
    for (let i = civs.length - 1; i >= 0; i--) {
      const c = civs[i];
      c.animT++;
      const m = nearestMonster(c.x, c.y, 90);
      if (m) c.vx = (c.x < m.x ? -1 : 1) * Math.max(0.6, Math.abs(c.vx));
      c.x += c.vx;
      if (c.x < -12 || c.x > W + 12) civs.splice(i, 1);
    }
    updateFlyers();

    // projektiler
    for (let i = shots.length - 1; i >= 0; i--) {
      const p = shots[i];
      p.x += p.vx; p.y += p.vy; p.vy += p.g;
      if (p.kind === 'dynamite' && frame % 5 === 0) spawnPart('fx_hit', p.x, p.y + 4, 2, 0.4);
      let gone = --p.life <= 0 || p.x < -12 || p.x > W + 12 || p.y < -30 || p.y > H;
      if (!gone && p.y >= GROUND) {
        gone = true;
        if (p.kind === 'dynamite') { explode(p.x, GROUND - 2, true, p.dmg, 18); floatText('BOM!', p.x, GROUND - 24, '#ffb36b'); }
        else if (p.kind === 'shell' || p.kind === 'rocket') explode(p.x, GROUND - 2, true, p.dmg, 14);
        else spawnPart('fx_dust', p.x, GROUND + 2, 4, 0.35);
      }
      if (!gone) {
        for (const m of monsters()) {
          const r = hb(m);
          if (inRect(p.x, p.y, { l: r.l - 1, r: r.r + 1, t: r.t, b: r.b })) {
            gone = true;
            if (p.kind === 'bullet') { hurtMonster(m, p.dmg); spawnPart('fx_hit', p.x, p.y + 6, 2, 0.3); }
            else explode(p.x, p.y, true, p.dmg, p.kind === 'dynamite' ? 16 : 12);
            break;
          }
        }
      }
      if (gone) shots.splice(i, 1);
    }
  }

  // ---------------- effekter ----------------
  function spawnPart(key, x, y, frames, rate, vx = 0, vy = 0) {
    if (parts.length > 200) return;
    parts.push({ key, x, y, vx, vy, f: 0, frames, rate });
  }
  function floatText(text, x, y, color = '#fff') {
    if (texts.length > 40) texts.shift();
    texts.push({ text, x: clamp(x, 20, W - 20), y: clamp(y, 30, H - 10), life: 60, color });
  }
  function updateFx() {
    for (let i = flats.length - 1; i >= 0; i--) if (--flats[i].t <= 0) flats.splice(i, 1);
    for (let i = smokes.length - 1; i >= 0; i--) {
      const sm = smokes[i];
      if (--sm.t <= 0) { smokes.splice(i, 1); continue; }
      if (sm.t % 5 === 0) puffs.push({ x: sm.x + (rng() - 0.5) * 6, y: sm.y, vx: (rng() - 0.3) * 0.25, r: 2, life: 70 });
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const pf = puffs[i];
      pf.x += pf.vx; pf.y -= 0.35; pf.r += 0.06;
      if (--pf.life <= 0) puffs.splice(i, 1);
    }
    for (let i = booms.length - 1; i >= 0; i--) if ((booms[i].f += 0.5) >= BOOM_FRAMES) booms.splice(i, 1);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx; p.y += p.vy; p.f += p.rate;
      if (p.f >= p.frames) parts.splice(i, 1);
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.y -= 0.4;
      if (--t.life <= 0) texts.splice(i, 1);
    }
    world.shake = world.shake > 0.3 ? world.shake * 0.9 : 0;
  }

  // ---------------- API ----------------
  const NO_INPUT = {};
  function update(inputs) {
    frame++;
    for (let s = 0; s < 3; s++) {
      const m = world.players[s];
      if (m) updateMonster(m, (inputs && inputs[s]) || NO_INPUT);
    }
    updateBuildings();
    updateEnemies();
    updateFx();
  }

  function isComplete() { return completeT >= 90; }
  function isGameOver() { return !world.players.some((p) => p && p.active); }

  // ---------------- tegning ----------------
  function draw(ctx) {
    const sp = sprites;
    ctx.fillStyle = SKIES[(level - 1) % SKIES.length];
    ctx.fillRect(0, 0, W, H);
    drawClouds(ctx, level);
    sp.draw(ctx, 'bg_skyline', 0, W / 2, GROUND);

    // bygninger
    for (const b of buildings) {
      if (b.state === 'rubble') continue;
      const jx = b.state === 'collapsing' ? ((frame >> 1) % 2 ? 1 : -1) : 0;
      const s = b.style;
      for (let r = 0; r < b.rows; r++) {
        const y = Math.round(b.top + r * T + b.sink);
        if (y >= GROUND) continue;
        for (let c = 0; c < b.cols; c++) {
          const t = b.tiles[r][c];
          const x = b.x + c * T + 8 + jx;
          let key;
          if (t.hole) key = `bld_${s}_hole`;
          else if (t.kind === 'roof') key = c === 0 ? `bld_${s}_roof_l` : c === b.cols - 1 ? `bld_${s}_roof_r` : `bld_${s}_roof_m`;
          else if (t.kind === 'wall') key = `bld_${s}_wall`;
          else key = t.broken ? `bld_${s}_window_broken` : t.lit ? `bld_${s}_window_lit` : `bld_${s}_window`;
          sp.draw(ctx, key, 0, x, y + T);
          if (!t.hole && t.kind !== 'window' && t.hp < t.maxHp) sp.draw(ctx, `bld_${s}_crack`, 0, x, y + T);
          if (!t.hole && t.content) {
            const vis = t.broken || ['civ', 'soldier', 'cop', 'toilet', 'cat', 'tv'].includes(t.content);
            if (vis) {
              if (t.content === 'civ') sp.draw(ctx, 'civ_window', (frame >> 4) + c, x, y + T - 1);
              else if (WIN_SPRITE[t.content]) sp.draw(ctx, WIN_SPRITE[t.content], (frame >> 5) + c, x, y + T - 1);
              else if (t.content === 'soldier' || t.content === 'cop') sp.draw(ctx, t.content === 'cop' ? 'police_shoot' : 'soldier_shoot', 0, x, y + T - 1, { flip: nearestSide(x) < 0 });
              else sp.draw(ctx, `item_${t.content}`, 0, x, y + T - 2);
            }
          }
        }
      }
      if (b.layer) {
        // bageste række: lidt mørkere, så den ser ud til at stå længere væk (kun selve huset)
        const yTop = Math.round(b.top + b.sink);
        if (yTop < GROUND) {
          ctx.fillStyle = 'rgba(16,12,40,0.28)';
          ctx.fillRect(b.x + jx, yTop, b.w, GROUND - yTop);
        }
      }
      if (b.special) drawSpecial(ctx, b, jx);
    }

    // gade
    for (let gx = 0; gx < W; gx += 16) sp.draw(ctx, 'ground', 0, gx + 8, H);
    for (const b of buildings) {
      if (b.state !== 'rubble') continue;
      const n = Math.max(1, Math.ceil(b.w / 40));
      for (let i = 0; i < n; i++) sp.draw(ctx, 'rubble', 0, Math.round(b.x + (b.w * (i + 0.5)) / n), GROUND + 3);
    }

    for (const f of flats) if (f.t > 30 || (f.t >> 2) % 2) sp.draw(ctx, WHO_FLAT[f.who] || 'civ_flat', 0, Math.round(f.x), GROUND + 1);
    for (const c of civs) sp.draw(ctx, c.cat ? 'win_cat' : WHO_WALK[c.who] || 'civ_walk', c.animT >> 3, Math.round(c.x), c.y, { flip: c.vx < 0 });
    for (const f of flyers) sp.draw(ctx, f.cat ? 'win_cat' : WHO_WALK[f.who] || 'civ_walk', 0, Math.round(f.x), Math.round(f.y) + 5, { flip: ((f.t >> 2) & 1) === 1 }); // snurrer
    for (const c of cars) sp.draw(ctx, 'police_car', c.animT >> 3, Math.round(c.x), c.y, { flip: c.face < 0, alpha: c.flash > 0 && c.flash % 2 ? 0.5 : 1 });
    for (const s of soldiers) {
      const who = s.cop ? 'police' : s.dyn ? 'soldier_dyn' : 'soldier';
      if (s.dyn && s.state === 'aim' && s.shootAnim > 0) sp.draw(ctx, 'soldier_throw', 0, Math.round(s.x), s.y, { flip: s.face < 0 });
      else if (s.state === 'aim' && s.shootAnim > 0) sp.draw(ctx, who + '_shoot', 0, Math.round(s.x), s.y, { flip: s.face < 0 });
      else sp.draw(ctx, who + '_walk', s.state === 'walk' ? s.animT >> 3 : 0, Math.round(s.x), s.y, { flip: s.face < 0 });
    }
    for (const k of tanks) sp.draw(ctx, 'tank', k.animT >> 3, Math.round(k.x), k.y, { flip: k.face < 0, alpha: k.flash > 0 && k.flash % 2 ? 0.5 : 1 });

    // monstre
    for (const m of world.players) {
      if (!m || m.state === 'gone') continue;
      if (m.state === 'mini' && (m.x < -20 || m.x > W + 20)) continue;
      let key, fr = 0, flip = m.facing < 0, dy = 0;
      const id = m.monster;
      if (m.state === 'mini') { key = `mon_${id}_mini`; fr = m.animT >> 3; flip = ((m.animT >> 3) % 2) === 1; }
      else if (m.hurtTimer > 0) key = `mon_${id}_hurt`;
      else if (m.eatTimer > 0) { key = `mon_${id}_eat`; fr = m.animT >> 3; }
      else if (m.stompT > STOMP_HIT) { key = `mon_${id}_jump`; dy = -Math.round((STOMP_LEN - m.stompT) * 0.6); }
      else if (m.stompT > 0) { key = `mon_${id}_idle`; }
      else if (m.punchTimer > 0) {
        // slag op/ned har egne sprites (32x40); *_down-lærredet rækker 8 px under fødderne
        const dir = m.punchDir === 'up' || m.punchDir === 'down' ? m.punchDir : '';
        key = dir ? `mon_${id}_punch_${m.state === 'climb' ? 'climb_' : ''}${dir}` : `mon_${id}_punch`;
        if (dir === 'down') dy = 8;
        fr = m.punchTimer > PUNCH_HIT_AT ? 0 : 1;
      }
      else if (m.state === 'climb') { key = `mon_${id}_climb`; fr = m.climbMoving ? m.animT >> 3 : 0; flip = m.side > 0; }  // klatrebilledet vender altid mod muren
      else if (m.state === 'air') key = `mon_${id}_jump`;
      else if (Math.abs(m.vx) > 0.1) { key = `mon_${id}_walk`; fr = m.animT >> 3; }
      else { key = `mon_${id}_idle`; fr = m.animT >> 5; }
      const alpha = m.spawnInvuln > 0 && ((m.animT >> 2) % 2) ? 0.35 : 1;
      // personen under foden sprætter, til foden rammer
      if (m.stompVictim && m.stompT > STOMP_HIT) sp.draw(ctx, WHO_WALK[m.stompVictim.who] || 'civ_walk', frame >> 2, Math.round(m.stompVictim.x), GROUND, { flip: ((frame >> 3) & 1) === 1 });
      if (m.shockT > 0 && m.state !== 'mini') {
        // stød: monsteret blinker hvidt/blåt, og lyn knitrer rundt om det
        const flash = (frame >> 1) % 2 === 0;
        sp.draw(ctx, flash ? `mon_${id}_hurt` : key, fr, Math.round(m.x) + (flash ? 1 : -1), Math.round(m.y) + dy, { flip, alpha: flash ? 0.55 : alpha });
        drawBolts(ctx, m.x, m.y - 16, m.shockT);
      } else
      sp.draw(ctx, key, fr, Math.round(m.x), Math.round(m.y) + dy, { flip, alpha });
      // personen, der bliver ædt, sprætter i munden og forsvinder ind
      if (m.eatWho && m.state !== 'mini') {
        const k = m.eatWho.t;
        sp.draw(ctx, WHO_WALK[m.eatWho.who] || 'civ_walk', frame >> 2, Math.round(m.x + (m.facing || 1) * (6 + k / 3)), Math.round(m.y - 20 + (18 - k) / 4), { flip: m.facing > 0, alpha: Math.min(1, k / 8) });
      }
    }

    for (const h of helis) sp.draw(ctx, 'heli', h.animT >> 2, Math.round(h.x), Math.round(h.y), { flip: h.face < 0, alpha: h.flash > 0 && h.flash % 2 ? 0.5 : 1 });
    for (const p of shots) {
      if (p.kind === 'dynamite') { sp.draw(ctx, 'dynamite', frame >> 2, Math.round(p.x), Math.round(p.y + 2), { flip: p.vx < 0 }); continue; }
      const key = p.kind === 'shell' ? 'shell' : p.kind === 'rocket' ? 'rocket' : 'bullet';
      sp.draw(ctx, key, 0, Math.round(p.x), Math.round(p.y + (key === 'bullet' ? 1 : 2)), { flip: p.vx < 0 });
    }
    for (const pf of puffs) {
      const a = Math.min(0.6, pf.life / 70);
      const rr = Math.round(pf.r);
      ctx.fillStyle = `rgba(70,66,78,${a.toFixed(2)})`;
      ctx.fillRect(Math.round(pf.x) - rr, Math.round(pf.y) - rr, rr * 2, rr * 2);
      ctx.fillStyle = `rgba(120,116,128,${(a * 0.8).toFixed(2)})`;
      ctx.fillRect(Math.round(pf.x) - rr + 1, Math.round(pf.y) - rr, rr, rr);
    }
    for (const b of booms) {
      const f = Math.floor(b.f);
      ctx.drawImage(BOOM_IMG, f * BOOM_SIZE, 0, BOOM_SIZE, BOOM_SIZE, Math.round(b.x - BOOM_SIZE / 2), Math.round(b.y - BOOM_SIZE), BOOM_SIZE, BOOM_SIZE);
    }
    for (const p of parts) sp.draw(ctx, p.key, Math.min(p.frames - 1, Math.floor(p.f)), Math.round(p.x), Math.round(p.y));
    for (const t of texts) drawText(ctx, t.text, Math.round(t.x), Math.round(t.y), { color: t.color, align: 'center' });
  }

  /** Lyn: takkede gule/hvide streger ud fra midten af monsteret (kosmetisk, bruger Math.random). */
  function drawBolts(ctx, cx, cy, t) {
    const n = t > SHOCK_LEN - SHOCK_STUN ? 4 : 2;
    for (let k = 0; k < n; k++) {
      let x = cx + (Math.random() - 0.5) * 8, y = cy + (Math.random() - 0.5) * 10;
      const ang = Math.random() * Math.PI * 2, len = 10 + Math.random() * 10;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      ctx.fillStyle = k % 2 ? '#fff6a8' : '#8fe3ff';
      for (let i = 0; i < len; i++) {
        x += dx + (Math.random() - 0.5) * 1.6; y += dy + (Math.random() - 0.5) * 1.6;
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
        if (i % 4 === 0) ctx.fillRect(Math.round(x) + 1, Math.round(y), 1, 1);
      }
    }
  }

  /** Skilt, klokketårn og markise på specialbygninger. */
  function drawSpecial(ctx, b, jx) {
    const info = SPECIALS[b.special];
    const yTop = Math.round(b.top + b.sink);
    if (yTop >= GROUND) return;
    const cx = Math.round(b.x + b.w / 2 + jx);
    const k = '#1b1424';
    if (b.special === 'townhall') {
      // klokketårn med ur og spir
      const tx = cx - 8, ty = yTop - 26;
      ctx.fillStyle = k; ctx.fillRect(tx - 1, ty - 1, 18, 19);
      ctx.fillStyle = '#9a4733'; ctx.fillRect(tx, ty, 16, 17);
      ctx.fillStyle = '#c86e45'; ctx.fillRect(tx, ty, 2, 17);
      ctx.fillStyle = k; ctx.fillRect(cx - 5, ty + 3, 10, 10);
      ctx.fillStyle = '#f6f1e7'; ctx.fillRect(cx - 4, ty + 4, 8, 8);
      ctx.fillStyle = k; ctx.fillRect(cx, ty + 5, 1, 4); ctx.fillRect(cx, ty + 8, 3, 1);   // visere
      for (let i = 0; i < 5; i++) { ctx.fillStyle = i ? '#6b2830' : k; ctx.fillRect(cx - 5 + i, ty - 2 - i, 10 - 2 * i, 1); }
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(cx - 1, ty - 9, 2, 3);
    }
    if (b.special === 'bakery') {
      // stribet markise over butikken i stueetagen
      const ay = GROUND - T + Math.round(b.sink) - 4;
      if (ay < GROUND) {
        ctx.fillStyle = k; ctx.fillRect(b.x + jx - 3, ay - 1, b.w + 6, 7);
        for (let x = 0; x < b.w + 4; x += 4) {
          ctx.fillStyle = (x / 4) % 2 ? '#f6f1e7' : '#c8382c';
          ctx.fillRect(b.x + jx - 2 + x, ay, 4, 5);
        }
      }
    }
    // skilt på taget
    const label = info.sign;
    const w = textWidth(label) + 6, sy = yTop - 9;
    ctx.fillStyle = k; ctx.fillRect(cx - (w >> 1) - 1, sy - 1, w + 2, 10);
    ctx.fillStyle = info.signBg; ctx.fillRect(cx - (w >> 1), sy, w, 8);
    if (b.special === 'hospital') { ctx.fillStyle = '#f6f1e7'; ctx.fillRect(cx - (w >> 1), sy, w, 8); }
    drawText(ctx, label, cx, sy + 1, { color: b.special === 'hospital' ? '#c8382c' : b.special === 'hotel' ? '#ffd23f' : '#f6f1e7', align: 'center', shadow: false });
    if (b.special === 'police') {
      // blinkende blå/rødt lys på skiltet
      const on = (frame >> 4) % 2;
      ctx.fillStyle = on ? '#5c9bd8' : '#c8382c'; ctx.fillRect(cx - (w >> 1) - 3, sy + 2, 2, 4);
      ctx.fillStyle = on ? '#c8382c' : '#5c9bd8'; ctx.fillRect(cx + (w >> 1) + 1, sy + 2, 2, 4);
    }
  }

  function nearestSide(x) {
    const m = nearestMonster(x, 100);
    return m ? Math.sign(m.x - x) || 1 : 1;
  }

  // Testkroge (bruges kun af automatiske tests)
  world.__debugCiv = (x) => civs.push({ x, y: GROUND, vx: 0.01, animT: 0 });
  world.__flyers = () => flyers;
  world.__cars = () => cars;
  world.__shots = () => shots;
  world.__tileAt = (x, y) => { const h = tileAt(x, y); return h && { bx: h.b.x, layer: h.b.layer, r: h.r, c: h.c, kind: h.tile.kind, content: h.tile.content, hole: h.tile.hole, broken: h.tile.broken }; };
  world.__covered = (x, y) => covered(x, y);
  world.__tryClimb = (m, away) => tryClimb(m, away);
  world.__soldiers = () => soldiers;
  world.__civs = () => civs;
  return world;
}
