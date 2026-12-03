// BYKNUSERNE – sprites.js
// Al grafik er pixelart defineret i kode: strenge-arrays, hvor hvert tegn er en palet-nøgle
// ('.' = gennemsigtig). Alt renderes til offscreen canvases ved opstart (loadSprites).
// Figurer tegnes med bund-midte anker. Monstre kigger mod HØJRE (spejl med flip).

// ---------------------------------------------------------------------------
// Fælles palet (30 farver)
// ---------------------------------------------------------------------------
const PAL = {
  k: '#1b1424', // kontur / næsten sort
  K: '#2c2236', // dybe huller / indre mørke
  g: '#3d3a4b', // sten mørk
  h: '#5e5a6e', // sten mellem-mørk
  i: '#8b8798', // sten mellem
  j: '#c4c0cc', // sten lys
  w: '#f6f1e7', // hvid
  Y: '#fff2a6', // lys gul (glød-kerne)
  y: '#ffd23f', // gul
  o: '#f0841f', // orange
  r: '#c8382c', // rød
  d: '#6b2830', // mørk rød/brun
  e: '#9a4733', // mursten
  f: '#c86e45', // lys mursten
  F: '#e8b47c', // sandsten lys
  S: '#b07a52', // sandsten / hud-skygge
  s: '#f7c9a0', // hud
  G: '#1d4a3c', // grøn mørk
  m: '#2e7e4c', // grøn
  n: '#57b85a', // grøn lys
  l: '#a9e27a', // grøn højlys
  P: '#33204f', // lilla mørk
  p: '#5b3a8c', // lilla
  q: '#8b5cc2', // lilla lys
  Q: '#c4a0ea', // lavendel
  b: '#1e2a4c', // natblå
  B: '#33558f', // blå
  c: '#5c9bd8', // himmelblå / glas
  C: '#aedcf3', // lyst glas
  a: '#3d4726', // army mørk
  A: '#66723a', // army
  z: '#9aa458', // army lys
};

// Mørkere udgave af hver farve (bruges til bagerste arme/ben)
const DARK = {
  j: 'i', i: 'h', h: 'g', g: 'K', w: 'j', Y: 'y', y: 'o', o: 'r', r: 'd',
  l: 'n', n: 'm', m: 'G', G: 'K', Q: 'q', q: 'p', p: 'P', P: 'K',
  C: 'c', c: 'B', B: 'b', s: 'S', F: 'S', f: 'e', e: 'd', z: 'A', A: 'a',
};

const RGB = {};
for (const [ch, hex] of Object.entries(PAL)) {
  RGB[ch] = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

// ---------------------------------------------------------------------------
// Grid-hjælpere (sprites bygges som 2D-arrays af palet-tegn)
// ---------------------------------------------------------------------------
function makeCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

function newGrid(w, h, fill = '.') {
  return Array.from({ length: h }, () => Array(w).fill(fill));
}

function parse(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => {
    const a = r.split('');
    while (a.length < w) a.push('.');
    return a;
  });
}

function gw(g) { return g[0] ? g[0].length : 0; }

function setPx(g, x, y, c) {
  if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) g[y][x] = c;
}
function getPx(g, x, y) {
  if (y >= 0 && y < g.length && x >= 0 && x < g[0].length) return g[y][x];
  return '.';
}

function flipH(g) { return g.map((r) => r.slice().reverse()); }
function flipV(g) { return g.slice().reverse().map((r) => r.slice()); }
function rot90(g) { // med uret
  const h = g.length, w = gw(g);
  const out = newGrid(h, w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x][h - 1 - y] = g[y][x];
  return out;
}
// Gentag kolonne x n ekstra gange (forlænger fx en arm)
function stretchX(g, x, n) { return g.map((r) => [...r.slice(0, x), ...Array(n).fill(r[x]), ...r.slice(x)]); }
function stretchY(g, y, n) { return [...g.slice(0, y), ...Array.from({ length: n }, () => g[y].slice()), ...g.slice(y)]; }
function recolor(g, map) { return g.map((r) => r.map((c) => (map[c] || c))); }

// Stempl en del på et grid med automatisk 1px kontur (4-naboer).
function stamp(dst, src, x, y, opt = {}) {
  const { map = null, flip = false, outline = true, oc = 'k' } = opt;
  const h = src.length, w = gw(src);
  const px = (sx, sy) => {
    if (sy < 0 || sy >= h || sx < 0 || sx >= w) return '.';
    let c = src[sy][flip ? w - 1 - sx : sx];
    if (c !== '.' && map && map[c]) c = map[c];
    return c;
  };
  if (outline) {
    for (let sy = -1; sy <= h; sy++) {
      for (let sx = -1; sx <= w; sx++) {
        if (px(sx, sy) !== '.') continue;
        if (px(sx - 1, sy) !== '.' || px(sx + 1, sy) !== '.' || px(sx, sy - 1) !== '.' || px(sx, sy + 1) !== '.') {
          setPx(dst, x + sx, y + sy, oc);
        }
      }
    }
  }
  for (let sy = 0; sy < h; sy++) {
    for (let sx = 0; sx < w; sx++) {
      const c = px(sx, sy);
      if (c !== '.') setPx(dst, x + sx, y + sy, c);
    }
  }
}

// Sprite med automatisk kontur: grid vokser 1px i hver retning.
function outlined(rows) {
  const s = Array.isArray(rows[0]) ? rows : parse(rows);
  const g = newGrid(gw(s) + 2, s.length + 2);
  stamp(g, s, 1, 1);
  return g;
}

function toCanvas(g) {
  const h = g.length, w = gw(g);
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = g[y][x];
      if (ch === '.' || !RGB[ch]) continue;
      const o = (y * w + x) * 4;
      const [r, gg, b] = RGB[ch];
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Deterministisk tilfældighed (samme grafik hver gang)
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return (s % 100000) / 100000;
  };
}

// ---------------------------------------------------------------------------
// Monster-bygger: hver frame er en liste af dele [del, x, y, {dark, flip}]
// tegnet bagfra og frem på et 32x32 grid med kontur om hver del.
// ---------------------------------------------------------------------------
// Slag op/ned har højere lærred (32x40), så armen kan nå ud over kroppen:
//  - *_up:   ekstra 8 px OVER hovedet (lag flyttes 8 ned); tegnes normalt med bund-midte ved fødderne.
//  - *_down: ekstra 8 px UNDER fødderne; world.js tegner dem 8 px lavere (PUNCH_DOWN_DY), så kroppen står stille.
const PUNCH_TALL = 8;
function tallAnim(key) {
  if (/^punch(_climb)?_up$/.test(key)) return { h: 32 + PUNCH_TALL, dy: PUNCH_TALL };
  if (/^punch(_climb)?_down$/.test(key)) return { h: 32 + PUNCH_TALL, dy: 0 };
  return { h: 32, dy: 0 };
}

function composeFrame(parts, layers, w = 32, h = 32, dy = 0) {
  const g = newGrid(w, h);
  for (const [name, x, y, o = {}] of layers) {
    const p = parts[name];
    if (!p) continue;
    stamp(g, p, x, y + dy, { map: o.dark ? DARK : (o.map || null), flip: !!o.flip });
  }
  return g;
}

function prepParts(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = Array.isArray(v[0]) ? v : parse(v);
  return out;
}

// ---------------------------- GRUS (stengolem) -----------------------------
const GRUS_PARTS = prepParts({
  torso: [
    '....jjjjjjjjj.....',
    '..jjiiiiiiiiijj...',
    '.jiiiiiiiiiiiiihh.',
    'jiiiiiiiioiiiiiihh',
    'jiiiiiiiiyoiiiiihh',
    'iiiiiiiiiioiiiihhg',
    'iiiiiiiiiiyoiiihhg',
    'hiiiiiioiiioihhhgg',
    'hhiiiiiyoiiihhhhgg',
    '.hhiiiiiohhhhhhgg.',
    '.hhhhhhhhhhhhhggg.',
    '..ghhhhhhhhhgggg..',
    '....gggggggggg....',
  ],
  head: [
    '..jjjjjjj..',
    '.jiiiiiiijh',
    'jiiiiiiiiih',
    'iiiiiihgggh',
    'iiiiiiikYyh',
    'iiiiiiihhhh',
    'hiiiiioooog',
    'hhiiiihhhhg',
    '.hhhhhhggg.',
  ],
  headEat: [
    '..jjjjjjj..',
    '.jiiiiiiijh',
    'jiiiiiiiiih',
    'iiiiiihgggh',
    'iiiiiiikYyh',
    'iiiiiiKKKKK',
    'hiiiiKooooo',
    'hhiiiKKoooK',
    '.hhhhhhggg.',
  ],
  headHurt: [
    '..jjjjjjj..',
    '.jiiiiiiijh',
    'jiiiiiiiiih',
    'iiiiiihkhkh',
    'iiiiiiikwkh',
    'iiiiiiihkhh',
    'hiiiiiKooKg',
    'hhiiiihhhhg',
    '.hhhhhhggg.',
  ],
  leg: [
    '.iiihh.',
    'iiiihhg',
    'iiiihhg',
    'iiihhhg',
    'jjiihhgg',
    'jiiiihhg',
    'hhhhhggg',
  ],
  armDown: [
    '.jjjj..',
    'jiiiih.',
    'iiiiihg',
    'hiiihhg',
    '.hiihg.',
    '.iiohg.',
    '.iiihg.',
    'jjiiihh',
    'jiiiiihh',
    'iiyiiihg',
    'iiiioihg',
    'hiiiihhg',
    '.hhhggg.',
  ],
  armPunch: [
    '.jjjjj...........',
    'jiiiiih....jjjjj.',
    'jiiiiiijjjjiiiiih',
    'iiiiiiiiioiiiyiih',
    'hiiiiiiiiiiiiiihh',
    'hhiiihhhhhiiiiihg',
    '.hhhhh....hhhhhgg',
    '...........gggg..',
  ],
  armUp: [
    '.jjjjj..',
    'jiiiiih.',
    'jiyiiihh',
    'iiiiiihh',
    'hiiiiihg',
    '.hhhhgg.',
    '..iiih..',
    '..iiohh.',
    '..iiihh.',
    '.jiiihh.',
    'jiiiiihh',
    'iiiiiihg',
    'hiiiihhg',
    '.hhhhgg.',
  ],
  mini: [
    '..jjjjjj..',
    '.jiiiiiijh',
    'jiiiihgggh',
    'iiiiiikYyh',
    'iiiiiiihhh',
    'hiiiikkkkg',
    'hhiiiihhhg',
    '.hhhhhhgg.',
    '.iih..iih.',
    '.hhg..hhg.',
  ],
});

// Slag op/ned: den samme knytnæve-arm som slaget til siden, drejet lodret (lys kant mod venstre)
// (forlænget, så næven når ud over kroppen: se PUNCH_TALL)
// Egen tegnet lodret arm: kraftig underarm og stor stenknytnæve, så den ikke ligner en tynd stang.
{
  const up = parse([
    '.jjjjjj.',
    'jiiiiiih',
    'jiyiiiih',
    'iiiiioih',
    'iiiiiihg',
    'hiiiihhg',
    '.hhhhhg.',
    '.jiiihg.',
    '.iiiohg.',
    '.iiiihg.',
    'jiiiiihh',
    'iiiiiihg',
    'iiyiiihg',
    'hiiiihhg',
    '.hhhggg.',
  ]);
  GRUS_PARTS.armSmashUp = up;
  // nedad: samme arm vendt om (næven nederst), med to ekstra rækker underarm, så næven når ned til fødderne
  GRUS_PARTS.armSmashDown = flipV(stretchY(up, 8, 2));
  // spise: kort, bøjet arm – næven løftet op til munden (uden den lange underarm)
  GRUS_PARTS.armEat = [...GRUS_PARTS.armUp.slice(0, 6), ...GRUS_PARTS.armUp.slice(9)];
}

function grusLayers(o = {}) {
  const {
    bob = 0, lx = 0, ly = 0, rx = 0, ry = 0,
    back = 'armDown', bx = 0, by = 0, front = 'armDown', fx = 0, fy = 0,
    head = 'head', hx = 0, hy = 0, tx = 0,
  } = o;
  const L = [];
  const backPos = { armDown: [20, 13], armUp: [22, 0], armPunch: [14, 12], armSmashDown: [18, 14], armSmashUp: [20, 0], armEat: [20, 8] }[back];
  L.push([back, backPos[0] + bx, backPos[1] + bob + by, { dark: true }]);
  L.push(['leg', 9 + lx, 24 + ly, { dark: true }]);
  L.push(['leg', 15 + rx, 24 + ry]);
  L.push(['torso', 6 + tx, 13 + bob]);
  L.push([head, 15 + tx + hx, 6 + bob + hy]);
  const frontPos = { armDown: [11, 14], armUp: [18, 1], armPunch: [13, 14], armSmashDown: [16, 15], armSmashUp: [19, 0], armEat: [21, 11] }[front];
  L.push([front, frontPos[0] + fx, frontPos[1] + bob + fy]);
  return L;
}

const GRUS_ANIMS = {
  idle: [grusLayers(), grusLayers({ bob: 1, hy: 0 })],
  walk: [
    grusLayers({ lx: -2, rx: 2, fx: 1, bx: -1 }),
    grusLayers({ bob: -1, ry: -1, fx: 0, bx: 0 }),
    grusLayers({ lx: 2, rx: -2, fx: -1, bx: 1 }),
    grusLayers({ bob: -1, ly: -1, fx: 0, bx: 0 }),
  ],
  climb: [
    grusLayers({ back: 'armUp', front: 'armUp', by: 3, fy: -1, ly: -3, lx: 2, rx: 0, hx: -3, hy: 1 }),
    grusLayers({ back: 'armUp', front: 'armUp', by: 0, fy: 2, ry: -3, rx: -1, lx: 1, hx: -3, hy: 1 }),
  ],
  punch: [
    grusLayers({ front: 'armDown', fx: -6, fy: -2, hx: -1, tx: -1, rx: 1 }),
    grusLayers({ front: 'armPunch', hx: 1, lx: -1, rx: 2 }),
  ],
  // slag nedad: armen løftes over hovedet og hamres lodret ned under fødderne
  punch_down: [
    grusLayers({ back: 'armDown', front: 'armUp', bob: -1, fx: -1, hx: -2, by: -1, ly: -1 }),
    grusLayers({ front: 'armSmashDown', bob: 1, fx: 1, hx: -1, bx: -2, by: -1, lx: -1, rx: 1 }),
  ],
  // slag opad: dukker sig, og armen strækkes lodret op over hovedet
  punch_up: [
    grusLayers({ front: 'armDown', bob: 1, fx: -4, fy: 1, hx: -1, hy: 1 }),
    grusLayers({ front: 'armSmashUp', hx: -4, hy: 1, fx: 1, bx: -1, by: 1, bob: -1 }),
  ],
  // under klatring: den ene arm holder fast i muren, den anden slår lodret langs den
  punch_climb_down: [
    grusLayers({ back: 'armUp', front: 'armUp', by: 1, fy: -2, ly: -3, lx: 2, hx: -3, hy: 1 }),
    grusLayers({ back: 'armUp', front: 'armSmashDown', by: 1, fx: 6, ly: -3, lx: 2, rx: -2, hx: -3, hy: 1 }),
  ],
  punch_climb_up: [
    grusLayers({ back: 'armUp', front: 'armDown', by: 1, fx: 3, fy: -1, ly: -2, lx: 2, hx: -3, hy: 1, bob: 1 }),
    grusLayers({ back: 'armUp', front: 'armSmashUp', by: 4, fx: 3, ly: -2, lx: 2, hx: -3, hy: 1 }),
  ],
  jump: [grusLayers({ back: 'armUp', front: 'armUp', bob: -2, ly: -3, ry: -2, lx: 1, rx: -1, by: 2, fy: 1, hx: -3, hy: 1, fx: -4, bx: -6 })],
  hurt: [grusLayers({ head: 'headHurt', back: 'armUp', bx: -9, by: 3, fx: -6, fy: -1, hx: -2, hy: 1, tx: -1, bob: 1 })],
  eat: [
    grusLayers({ head: 'headEat', front: 'armEat', fx: 1, fy: 1 }),
    grusLayers({ head: 'head', front: 'armEat', fx: -1, fy: 0, bob: 1 }),
  ],
};

// SLIMO's krop bygges af en glat kuppel + stemplede ansigtsdele (tre øjne og mund)
const SLIMO_DOME = parse([
  '......llllll......',
  '....llnnnnnnll....',
  '...lnnlnnnnnnnm...',
  '..lnnlnnnnnnnnnm..',
  '.lnnlnnnnnnnnnnnm.',
  '.lnnnnnnnnnnnnnnm.',
  'lnnnnnnnnnnnnnnnnm',
  'lnnnnnnnnnnnnnnnnm',
  'nnnnnnnnnnnnnnnnnm',
  'nnnnnnnnnnnnnnnnnm',
  'nnnnnnnnnnnnnnnnmm',
  'mnnnnnnnnnnnnnnnmm',
  'mmnnnnnnnnnnnnnmmG',
  '.mmnnnnnnnnnnnmmG.',
  '..mmmmmmmmmmmmmG..',
]);
const SLIMO_FACE = {
  eyeS: ['.kk.', 'kwwk', 'kwkk', '.kk.'],
  eyeB: ['.kkk.', 'kwwwk', 'kwwkk', 'kwwkk', '.kkk.'],
  xS: ['k..k', '.kk.', '.kk.', 'k..k'],
  xB: ['.....', 'kk.kk', '..k..', 'kk.kk', '.....'],
  mouth: ['k..k', '.kk.'],
  mouthEat: ['.kkkk', 'kKrrK', '.kkk.'],
  mouthHurt: ['.kkk.', 'kwwwk', '.kkk.'],
};
function slimoBody(kind) {
  const g = SLIMO_DOME.map((r) => r.slice());
  const put = (name, x, y) => stamp(g, parse(SLIMO_FACE[name]), x, y, { outline: false });
  const hurt = kind === 'hurt';
  put(hurt ? 'xS' : 'eyeS', 3, 8);
  put(hurt ? 'xB' : 'eyeB', 7, 5);
  put(hurt ? 'xS' : 'eyeS', 13, 7);
  if (kind === 'eat') put('mouthEat', 10, 11);
  else if (hurt) put('mouthHurt', 9, 11);
  else put('mouth', 10, 11);
  return g;
}
// ---------------------------- SLIMO (slim-blæksprutte) ---------------------
const SLIMO_PARTS = prepParts({
  body: slimoBody('normal'),
  bodyEat: slimoBody('eat'),
  bodyHurt: slimoBody('hurt'),
  t0: [
    'nnm..',
    'nnm..',
    'nnm..',
    'nnnm.',
    '.nnm.',
    '.nnnm',
    '..lnm',
    '...ll',
  ],
  t1: [
    'nnm.',
    'nnm.',
    'nnm.',
    'nnm.',
    'nnm.',
    'nnm.',
    'lnm.',
    'll..',
  ],
  t2: [
    '..nnm',
    '..nnm',
    '..nnm',
    '.nnm.',
    '.nnm.',
    'nnm..',
    'nlm..',
    'll...',
  ],
  armDown: [
    '.nnnm.',
    '.nnnm.',
    '..nnm.',
    '..nnm.',
    '..nnm.',
    '.nnm..',
    '.nnm..',
    'nnm...',
    'nnm...',
    'lnm.lm',
    '.lnnlm',
    '..lll.',
  ],
  armPunch: [
    'nnnm............',
    'nnnnnm......lll.',
    '.mnnnnm....lnnnl',
    '...mnnnnnnnnnnnl',
    '.....mmnnnnnnlm.',
    '..........mmmm..',
  ],
  mini: [
    '...llll...',
    '..lnnnnm..',
    '.lnkknkkm.',
    '.nkwkkwkm.',
    'lnnkknkknm',
    'nnnnkkkknm',
    'mnnnnnnnmm',
    '.mmmmmmmG.',
    'nm.nm.nm..',
    '.l..l..l..',
  ],
});
SLIMO_PARTS.armUp = flipV(SLIMO_PARTS.armDown);
// Slag op/ned: slag-tentaklen forlænget og drejet lodret (se PUNCH_TALL)
{
  const long = stretchY(stretchX(SLIMO_PARTS.armPunch, 9, 8), 3, 1);
  SLIMO_PARTS.armSmashDown = flipH(rot90(long));
  SLIMO_PARTS.armSmashUp = rot90(rot90(rot90(stretchY(stretchX(SLIMO_PARTS.armPunch, 9, 3), 3, 1)))); // 5 px kortere
}

function slimoLayers(o = {}) {
  const {
    bob = 0, legs = ['t1', 't0', 't1', 't0'], ly = [0, 0, 0, 0],
    back = 'armDown', bx = 0, by = 0, front = 'armDown', fx = 0, fy = 0,
    body = 'body', tx = 0, under = false,
  } = o;
  const L = [];
  const backPos = { armDown: [21, 14], armUp: [20, 1], armPunch: [16, 12], armSmashDown: [18, 15], armSmashUp: [20, -3] }[back];
  L.push([back, backPos[0] + bx, backPos[1] + bob + by, { dark: true }]);
  // bagerste tentakler (mørke)
  L.push([legs[1], 11 + tx, 22 + ly[1], { dark: true }]);
  L.push([legs[3], 19 + tx, 22 + ly[3], { dark: true }]);
  const frontPos = { armDown: [6, 15], armUp: [11, 2], armPunch: [14, 14], armSmashDown: [13, 16], armSmashUp: [17, -3] }[front];
  const frontL = [front, frontPos[0] + fx, frontPos[1] + bob + fy];
  // under: tentaklen skyder ud under/over kuplen (bag kroppen), så ansigtet ikke dækkes
  if (under) L.push(frontL);
  L.push([body, 7 + tx, 9 + bob]);
  // forreste tentakler
  L.push([legs[0], 8 + tx, 23 + ly[0]]);
  L.push([legs[2], 15 + tx, 23 + ly[2]]);
  if (!under) L.push(frontL);
  return L;
}

const SLIMO_ANIMS = {
  idle: [slimoLayers(), slimoLayers({ bob: 1, legs: ['t0', 't1', 't0', 't1'] })],
  walk: [
    slimoLayers({ legs: ['t2', 't0', 't0', 't2'], fx: 1, bx: -1 }),
    slimoLayers({ bob: -1, legs: ['t1', 't1', 't0', 't1'], ly: [-1, 0, 0, 0] }),
    slimoLayers({ legs: ['t0', 't2', 't2', 't0'], fx: -1, bx: 1 }),
    slimoLayers({ bob: -1, legs: ['t1', 't0', 't1', 't1'], ly: [0, 0, -1, 0] }),
  ],
  climb: [
    slimoLayers({ back: 'armUp', front: 'armUp', by: 2, fy: -1, legs: ['t2', 't0', 't0', 't2'], ly: [-2, 0, 0, -1] }),
    slimoLayers({ back: 'armUp', front: 'armUp', by: -1, fy: 2, legs: ['t0', 't2', 't2', 't0'], ly: [0, -1, -2, 0] }),
  ],
  punch: [
    slimoLayers({ front: 'armDown', fx: -3, fy: -2, tx: -1 }),
    slimoLayers({ front: 'armPunch', legs: ['t2', 't0', 't0', 't0'] }),
  ],
  punch_down: [
    slimoLayers({ front: 'armUp', fx: 2, fy: -1, bob: -1, legs: ['t2', 't0', 't0', 't2'] }),
    slimoLayers({ front: 'armSmashDown', under: true, fx: 0, bob: 1, legs: ['t0', 't1', 't2', 't1'] }),
  ],
  punch_up: [
    slimoLayers({ front: 'armDown', fx: -2, fy: 1, bob: 1, legs: ['t0', 't1', 't0', 't1'] }),
    slimoLayers({ front: 'armSmashUp', under: true, fx: 0, bob: -1, legs: ['t2', 't1', 't0', 't1'] }),
  ],
  punch_climb_down: [
    slimoLayers({ back: 'armUp', front: 'armUp', by: 1, fy: -2, legs: ['t2', 't0', 't0', 't2'], ly: [-2, 0, 0, -1] }),
    slimoLayers({ back: 'armUp', front: 'armSmashDown', by: 1, fx: 6, legs: ['t2', 't0', 't0', 't2'], ly: [-2, 0, 0, -1] }),
  ],
  punch_climb_up: [
    slimoLayers({ back: 'armUp', front: 'armDown', by: 1, fx: 6, fy: -2, bob: 1, legs: ['t0', 't2', 't2', 't0'], ly: [0, -1, -2, 0] }),
    slimoLayers({ back: 'armUp', front: 'armSmashUp', by: 3, fx: 4, legs: ['t0', 't2', 't2', 't0'], ly: [0, -1, -2, 0] }),
  ],
  jump: [slimoLayers({ back: 'armUp', front: 'armUp', bob: -2, legs: ['t2', 't2', 't0', 't0'], ly: [-2, -2, -2, -2], by: 1, fy: 1 })],
  hurt: [slimoLayers({ body: 'bodyHurt', back: 'armUp', front: 'armUp', fx: -6, fy: 1, bx: -1, by: 2, tx: -1, bob: 1, legs: ['t2', 't2', 't0', 't0'] })],
  eat: [
    slimoLayers({ body: 'bodyEat', front: 'armUp', fx: 6, fy: 3 }),
    slimoLayers({ body: 'body', front: 'armDown', fx: 4, fy: -2, bob: 1 }),
  ],
};

// ---------------------------- VOLT (krabbe-robot) --------------------------
const VOLT_PARTS = prepParts({
  body: [
    '.......QQQQQQQQ.......',
    '....QQQqqqqqqqqQQQ....',
    '..QQqqqqqqqqqqqqqqqp..',
    '.QqqqQQqqqqqqqqqqqqqp.',
    'QqqqQqqqqqqqqqqqqqqqpp',
    'qqqqqqqqqqqqqqqqqqqqpP',
    'PPPPPPPPPPPPPPPPPPPPPP',
    'pyppyppyppyppypkykykpP',
    '.ppppppppppppppkkkkpP.',
    '...PPPPPPPPPPPPPPPP...',
  ],
  eye: [
    '.QQq',
    'QYyp',
    'Qyop',
    '.qp.',
    '..P.',
    '..P.',
    '..P.',
    '..P.',
  ],
  eyeHurt: [
    '.QQq',
    'QkQp',
    'Qqkp',
    '.qp.',
    '..P.',
    '..P.',
    '..P.',
    '..P.',
  ],
  antenna: [
    '...yy',
    '..yY.',
    '.yYyy',
    '..yy.',
    '.yy..',
    '.y...',
    '..j..',
    '..i..',
    '..i..',
    '..h..',
  ],
  // ben der spreder sig udad (spejles for venstre side)
  legA: [
    'qq....',
    'qqqp..',
    '..qqp.',
    '...qp.',
    '...qp.',
    '....qp',
    '....jp',
    '.....j',
  ],
  legB: [
    'qq...',
    'qqqp.',
    '..qp.',
    '..qp.',
    '..qp.',
    '..qp.',
    '..jp.',
    '..j..',
  ],
  arm: [
    '..qp',
    '.qqp',
    'qqp.',
    'qp..',
    'qp..',
  ],
  claw: [
    '....QQQQQ...',
    '..QQqqqqqQ..',
    '.QqQqqqqqqp.',
    'QqQqqqqkkkkk',
    'qqqqqqqqqqp.',
    'qqqqqqqqqp..',
    '.pqqqqqpp...',
    '..ppppp.....',
  ],
  clawOpen: [
    '....QQQQQq..',
    '..QQqqqqqqqp',
    '.QqQqqpp....',
    'Qqqqp.......',
    'qqqqp....qp.',
    'qqqqqqqqqqp.',
    '.pqqqqqqppp.',
    '..ppppp.....',
  ],
  clawPunch: [
    '...........QQQQQ...',
    '.........QQqqqqqQ..',
    '........QqQqqqqqqp.',
    'qqqqqqqqQqQqqqkkkkk',
    'pppppppqqqqqqqqqqp.',
    '.......qqqqqqqqqp..',
    '........pqqqqqpp...',
    '.........ppppp.....',
  ],
  mini: [
    '....y.....',
    '...yy.Q.Q.',
    '..yy..y.y.',
    '..QQQQQQ..',
    '.QqqqqqqpP',
    'qqqqqqkkkP',
    'PPPPPPPPPP',
    'pyqyqkykpP',
    '.ppppppPP.',
    'j.jp..qj.j',
  ],
});
VOLT_PARTS.clawUp = rot90(rot90(rot90(VOLT_PARTS.claw)));
// Slag op/ned: slag-kloen med forlænget arm, drejet lodret (se PUNCH_TALL)
// Egen tegnet lodret robotarm: leddelt stempel med en gul bolt og en åben klo – kortere og kraftigere end
// den drejede sidearm, der lignede en tynd stang med en ske.
{
  const up = parse([
    '.Qq...Qq.',
    'Qqp...Qqp',
    'Qqp...Qqp',
    'Qqqp.Qqqp',
    '.Qqqqqqp.',
    '..Qqqqp..',
    '...ppp...',
    '...Qqp...',
    '...Qqp...',
    '..QqyqP..',
    '...Qqp...',
    '...Qqp...',
    '...Qqp...',
  ]);
  VOLT_PARTS.clawSmashUp = up;
  VOLT_PARTS.clawSmashDown = flipV(stretchY(up, 8, 2)); // nedad: kloen nederst, lidt længere stempel
}

function voltLayers(o = {}) {
  const {
    bob = 0, legs = ['legA', 'legA', 'legA', 'legA'], ly = [0, 0, 0, 0],
    back = 'claw', bx = 0, by = 0, front = 'claw', fx = 0, fy = 0,
    eye = 'eye', tx = 0, ant = 0,
  } = o;
  const L = [];
  const clawPos = { claw: [19, 9], clawOpen: [19, 9], clawUp: [19, 0], clawPunch: [14, 11], clawSmashDown: [17, 17], clawSmashUp: [18, 1] };
  const hasArm = (k) => k !== 'clawPunch' && k !== 'clawSmashDown' && k !== 'clawSmashUp';
  // bageste klo + arm (mørk)
  const bp = clawPos[back];
  L.push(['arm', 19 + tx + Math.round(bx / 2), 10 + bob + by, { dark: true }]);
  L.push([back, bp[0] + 2 + bx + tx, bp[1] - 4 + bob + by, { dark: true }]);
  // bageste ben (mørke)
  L.push([legs[1], 6 + tx, 22 + ly[1], { dark: true, flip: true }]);
  L.push([legs[2], 17 + tx, 22 + ly[2], { dark: true }]);
  // øjenstilke + antenne
  L.push(['antenna', 5 + tx, 5 + bob + ant]);
  L.push([eye, 10 + tx, 7 + bob, { dark: true }]);
  L.push([eye, 14 + tx, 8 + bob]);
  L.push(['body', 4 + tx, 14 + bob]);
  // forreste ben, spredt ud til begge sider
  L.push([legs[0], 2 + tx, 23 + ly[0], { flip: true }]);
  L.push([legs[1], 8 + tx, 23 + ly[1], { flip: true }]);
  L.push([legs[2], 15 + tx, 23 + ly[2]]);
  L.push([legs[3], 21 + tx, 23 + ly[3]]);
  // forreste klo + arm
  const fp = clawPos[front];
  if (hasArm(front)) L.push(['arm', 17 + tx + Math.round(fx / 2), 14 + bob + Math.round(fy / 2)]);
  L.push([front, fp[0] + fx + tx, fp[1] + bob + fy]);
  return L;
}

const VOLT_ANIMS = {
  idle: [voltLayers(), voltLayers({ bob: 1, ant: -1, front: 'clawOpen' })],
  walk: [
    voltLayers({ legs: ['legA', 'legB', 'legA', 'legB'], ly: [0, -1, 0, -1] }),
    voltLayers({ bob: -1, legs: ['legB', 'legB', 'legB', 'legB'] }),
    voltLayers({ legs: ['legB', 'legA', 'legB', 'legA'], ly: [-1, 0, -1, 0] }),
    voltLayers({ bob: -1, legs: ['legA', 'legA', 'legA', 'legA'], fy: -1 }),
  ],
  climb: [
    voltLayers({ back: 'clawUp', front: 'clawUp', by: 3, fy: -1, legs: ['legB', 'legA', 'legB', 'legA'], ly: [-2, 0, -2, 0] }),
    voltLayers({ back: 'clawUp', front: 'clawUp', by: 0, fy: 2, legs: ['legA', 'legB', 'legA', 'legB'], ly: [0, -2, 0, -2] }),
  ],
  punch: [
    voltLayers({ front: 'clawOpen', fx: -3, fy: -1, tx: -1 }),
    voltLayers({ front: 'clawPunch', back: 'clawOpen', legs: ['legA', 'legB', 'legB', 'legA'] }),
  ],
  punch_down: [
    voltLayers({ front: 'clawUp', fx: -1, fy: -1, bob: -1, ant: -1, ly: [1, 1, 1, 1] }),
    voltLayers({ front: 'clawSmashDown', back: 'clawOpen', bob: 1, legs: ['legB', 'legA', 'legA', 'legB'], ant: 1 }),
  ],
  punch_up: [
    voltLayers({ front: 'clawOpen', fx: -3, fy: 2, bob: 1, ant: 1, legs: ['legB', 'legB', 'legB', 'legB'] }),
    voltLayers({ front: 'clawSmashUp', back: 'clawOpen', bob: -1, ant: -1, legs: ['legA', 'legB', 'legB', 'legA'] }),
  ],
  punch_climb_down: [
    voltLayers({ back: 'clawUp', front: 'clawUp', by: 1, fy: -2, legs: ['legB', 'legA', 'legB', 'legA'], ly: [-2, 0, -2, 0] }),
    voltLayers({ back: 'clawUp', front: 'clawSmashDown', by: 1, fx: 5, legs: ['legB', 'legA', 'legB', 'legA'], ly: [-2, 0, -2, 0] }),
  ],
  punch_climb_up: [
    voltLayers({ back: 'clawUp', front: 'clawOpen', by: 1, fx: 2, fy: 2, bob: 1, legs: ['legA', 'legB', 'legA', 'legB'], ly: [0, -2, 0, -2] }),
    voltLayers({ back: 'clawUp', front: 'clawSmashUp', by: 4, fx: 2, legs: ['legA', 'legB', 'legA', 'legB'], ly: [0, -2, 0, -2] }),
  ],
  jump: [voltLayers({ back: 'clawUp', front: 'clawUp', bob: -2, ly: [-3, -3, -3, -3], legs: ['legB', 'legB', 'legB', 'legB'], ant: -1 })],
  hurt: [voltLayers({ eye: 'eyeHurt', front: 'clawOpen', back: 'clawOpen', fx: -4, fy: -3, bx: -3, by: -2, tx: -1, bob: 1, ant: 1 })],
  eat: [
    voltLayers({ front: 'clawOpen', fx: -2, fy: 3 }),
    voltLayers({ front: 'claw', fx: -5, fy: 4, bob: 1 }),
  ],
};
// ---------------------------------------------------------------------------
// Små figurer: fjender, byfolk, ting (tegnes uden kontur; outlined() tilføjer den)
// ---------------------------------------------------------------------------
const SMALL = {
  soldier_walk: [
    [
      '.zAA...',
      'zAAAa..',
      'AAssk..',
      '.Ssss..',
      'AAzggggg',
      'AAAAh...',
      'AAAA....',
      '.aa.....',
      'aa.aa...',
      'kk..kk..',
    ],
    [
      '.zAA...',
      'zAAAa..',
      'AAssk..',
      '.Ssss..',
      'AAzggggg',
      'AAAAh...',
      'AAAA....',
      '.aa.....',
      '.aa.....',
      '.kkk....',
    ],
  ],
  soldier_shoot: [
    [
      '.zAA....',
      'zAAAa...',
      'AAssk...',
      '.Ssss...',
      'AAzzggggh',
      'AAAAs....',
      'AAAA.....',
      '.aa......',
      'aa.aa....',
      'kk..kk...',
    ],
  ],
  // soldat med dynamit (uden gevær): går med en stang dynamit i hånden og kaster den i en bue
  soldier_dyn_walk: [
    [
      '.zAA...',
      'zAAAa..',
      'AAssk..',
      '.Ssss..',
      'AAAAs..',
      'AAAArr.',
      'AAAA...',
      '.aa....',
      'aa.aa..',
      'kk..kk.',
    ],
    [
      '.zAA...',
      'zAAAa..',
      'AAssk..',
      '.Ssss..',
      'AAAAs..',
      'AAAArr.',
      'AAAA...',
      '.aa....',
      '.aa....',
      '.kkk...',
    ],
  ],
  soldier_throw: [
    [
      '.....y.',
      '....rr.',
      '.zAAs..',
      'zAAAA..',
      'AAssk..',
      '.Ssss..',
      'AAAA...',
      'AAAA...',
      'AAAA...',
      '.aa....',
      'aa.aa..',
      'kk..kk.',
    ],
  ],
  dynamite: [
    ['..y.', '.o..', 'rrr.', 'rrr.'],
    ['.y..', 'yo..', 'rrr.', 'rrr.'],
  ],
  civ_window: [
    [
      '..ss....',
      '.yyy....',
      '.ysk....',
      '.ssss...',
      '..ss....',
      'rrrrr...',
      'rrrrrr..',
      'rrrrr...',
    ],
    [
      '..ss.ss.',
      '.yyy.s..',
      '.ysk.s..',
      '.ssss...',
      '..ss.r..',
      'rrrrrr..',
      'rrrrr...',
      'rrrrr...',
    ],
  ],
  // mast person efter et tramp (ligger fladt på fortovet)
  civ_flat: [[
    '..r....r..',
    'oossccccbk',
    '.rcBcccbk.',
  ]],
  soldier_flat: [[
    '..r.....r..',
    'zAAsssAAAak',
    '.rAzAAAaak.',
  ]],
  police_flat: [[
    '..r.....r..',
    'bbbsssBBBbk',
    '.rBbBBBbbk.',
  ]],
  civ_walk: [
    [
      '.oo.',
      'oss.',
      '.ss.',
      'cccc',
      'cccs',
      'cBc.',
      'b.b.',
      'k..k',
    ],
    [
      '.oo.',
      'oss.',
      '.ss.',
      'ccc.',
      'scc.',
      '.Bc.',
      '.bb.',
      '.kk.',
    ],
  ],
  // politibetjent (blå uniform, kasket med gult skilt)
  police_walk: [
    [
      '.bbb....',
      'bbybb...',
      '.ssk....',
      '.ssss...',
      'BBBBgg..',
      'BBBBs...',
      'BBBB....',
      '.bb.....',
      'bb.bb...',
      'kk..kk..',
    ],
    [
      '.bbb....',
      'bbybb...',
      '.ssk....',
      '.ssss...',
      'BBBBgg..',
      'BBBBs...',
      'BBBB....',
      '.bb.....',
      '.bb.....',
      '.kkk....',
    ],
  ],
  police_shoot: [
    [
      '.bbb.....',
      'bbybb....',
      '.ssk.....',
      '.ssss....',
      'BBBBsggg.',
      'BBBB.....',
      'BBBB.....',
      '.bb......',
      'bb.bb....',
      'kk..kk...',
    ],
  ],
  // politibil – sirenen blinker rød/blå
  police_car: [0, 1].map((f) => [
    '.........' + (f ? 'BBrr' : 'rrBB') + '...........',
    '.......wwwwwwwww........',
    '......wcCwwwwcCww.......',
    '.....wwcCwwwwwcCww......',
    '.wwwwwwwwwwwwwwwwwwwwww.',
    'BBBBBBBBBBBBBBBBBBBBBBBB',
    'wwwwwwwwwwwwwwwwwwwwwwwy',
    '.wwgggwwwwwwwwwwwgggwww.',
    '...gjg...........gjg....',
    '...ggg...........ggg....',
  ]),
  // sjove ting i vinduerne
  win_toilet: [
    [
      '...ss.....',
      '..oss.ww..',
      '..ssk.wjw.',
      'jj.cc.www.',
      'jjccccs...',
      'jj.cccc...',
      'jwwwwwbb..',
      '.jwwwj.bb.',
      '..jjj..kk.',
    ],
    [
      '...ss..ww.',
      '..oss.wjw.',
      '..sKs.www.',
      'jj.ccss...',
      'jjcccc....',
      'jj.cccc...',
      'jwwwwwbb..',
      '.jwwwj.bb.',
      '..jjj..kk.',
    ],
  ],
  win_cat: [
    [
      '.o...o...',
      '.oo.oo...',
      '.ooooo...',
      '.oyoyo...',
      '..ooo...o',
      '.ooooo.o.',
      '.oooooo..',
      '.oo.oo...',
    ],
    [
      '.o...o...',
      '.oo.oo...',
      '.ooooo...',
      '.okoko..o',
      '..ooo...o',
      '.ooooo.o.',
      '.oooooo..',
      '.oo.oo...',
    ],
  ],
  win_tv: [0, 1].map((f) => [
    '..h....h..',
    '...h..h...',
    '.ggggggggg',
    '.g' + (f ? 'cCcCcCc' : 'CcCcCcC') + 'g',
    '.g' + (f ? 'CcCcCcC' : 'cCcCcCc') + 'g',
    '.g' + (f ? 'cCcCcCc' : 'CcCcCcC') + 'g',
    '.ggggggggg',
    '..g.....g.',
  ]),
  win_cake: [[
    '..y.y.y...',
    '..r.Q.n...',
    '.wwwwwww..',
    '.wrwrwrw..',
    '.FFFFFFF..',
    '.QQQQQQQ..',
    '.FFFFFFF..',
    'jjjjjjjjj.',
  ]],
  // førstehjælpskasse (hospitalets vinduer)
  item_medic: [[
    '...jjjj...',
    '..j....j..',
    'wwwwwwwwww',
    'wwwwrrwwww',
    'wwwwrrwwww',
    'wwrrrrrrww',
    'wwwwrrwwww',
    'wwwwrrwwww',
    'jjjjjjjjjj',
  ]],
  // ikoner til oversigten over specialbygninger
  icon_hospital: [[
    '.wwwwwwwww.',
    'wwwwrrrwwww',
    'wwwwrrrwwww',
    'wwrrrrrrrww',
    'wwrrrrrrrww',
    'wwrrrrrrrww',
    'wwwwrrrwwww',
    'wwwwrrrwwww',
    '.wwwwwwwww.',
  ]],
  icon_townhall: [[
    '.....r.....',
    '....rrr....',
    '...eeeee...',
    '...ewwwe...',
    '...ewkwe...',
    '...ewwwe...',
    '.eeeeeeeee.',
    '.ecfecfecf.',
    '.eeeeeeeee.',
    '.ecfecfecf.',
    'jjjjjjjjjjj',
  ]],
  icon_bakery: [[
    'rwrwrwrwrwr',
    'rwrwrwrwrwr',
    '.SSSSSSSSS.',
    '..........',
    '..FFF.FFF..',
    '.FSSFFSSF..',
    '.FSSSSSSF..',
    '..FFFFFF...',
  ]],
  icon_hotel: [[
    'yyyyyyyyyyy',
    'yPPPPPPPPPy',
    'yPqPPPPPqPy',
    'yPqPPPPPqPy',
    'yPqqqqqqqPy',
    'yPqPPPPPqPy',
    'yPqPPPPPqPy',
    'yPPPPPPPPPy',
    'yyyyyyyyyyy',
  ]],
  icon_police: [[
    '....rB....',
    '...bbbb...',
    '..bBBBBb..',
    '.bByyyyBb.',
    '.bBy..yBb.',
    '.bByyyyBb.',
    '..bBBBBb..',
    '...bbbb...',
  ]],
  bullet: [['Yy', 'yo']],
  shell: [['.jj.', 'jiih', 'jihg', '.hg.']],
  rocket: [[
    '.......h...',
    'yoojjjjjjrr.',
    'Yyojiiiiirrr',
    'yoohhhhhhrr.',
    '.......h...',
  ]],
  item_food: [[
    '....rr.n..',
    '...rwrrn..',
    '.nnrrryyo.',
    'nlnnryYyo.',
    'nnnmoyyyoo',
    'FFFFFFFFFF',
    'SFSFSFSFSF',
    'FSFSFSFSFS',
    '.SSSSSSSS.',
    '..SSSSSS..',
  ]],
  item_bomb: [[
    '.......Yy.',
    '......yo..',
    '.....jj...',
    '...hhhhh..',
    '..ghhggggg',
    '.gjgggggggK',
    '.gjggggggK',
    '.gggggggKK',
    '..gggggKK.',
    '...KKKKK..',
  ]],
  item_star: [[
    '....Y.....',
    '....YY....',
    '...YYyy...',
    'YYYYYyyyyo',
    '.YYyyyyyo.',
    '..yyyyyo..',
    '..yyoyyo..',
    '.yyo..ooo.',
    '.yo....oo.',
  ]],
  item_battery: [[
    '...jjj....',
    '..hiiih...',
    '.BccccCB..',
    '.BcccyCB..',
    '.BccyycB..',
    '.BcyyycB..',
    '.ByyyycB..',
    '.BcyycbB..',
    '.BcycbbB..',
    '.BbbbbbB..',
    '..BBBBB...',
  ]],
};

// Kampvogn 26x12 fyld -> 28x14
function tankFrames() {
  const base = [
    '..............................',
    '........zzzzzzz...............',
    '......zzAAAAAAAzz.............',
    '......zAAAAAAAAAAahhhhhhhhhhh.',
    '......AAAAAAAAAAAajjjjjjjjjji.',
    '...zzzzzzzzzzzzzzzzzzzza......',
    '..zAAAAAAAAAAAAAAAAAAAAAAa....',
    '.zAAyAAAAAAAAAAAAAAAAAAAAAa...',
    '.aaaaaaaaaaaaaaaaaaaaaaaaaa...',
  ];
  const tread = (ph) => {
    const top = '.' + 'gh'.repeat(13).slice(ph, ph + 26) + '.';
    return [
      top,
      'ghhjhhhjhhhjhhhjhhhjhhhjhh'.replace(/./g, (c, i) => ((i + ph * 2) % 4 === 0 ? 'j' : (i % 4 === 2 ? 'g' : 'h'))),
      '.ghhjhhhjhhhjhhhjhhhjhhhjh.'.slice(0, 26),
      '..gggggggggggggggggggggg..',
    ];
  };
  return [0, 1].map((ph) => {
    const g = newGrid(28, 14);
    const body = parse(base.map((r) => r.slice(0, 28)));
    const tr = parse(tread(ph));
    stamp(g, tr, 1, 9);
    stamp(g, body, 0, 0, { outline: false });
    // kontur omkring karrosseri
    const out = newGrid(28, 14);
    stamp(out, body, 0, 0);
    for (let y = 0; y < 14; y++) for (let x = 0; x < 28; x++) if (out[y][x] === 'k' && g[y][x] === '.') g[y][x] = 'k';
    // hjul
    for (let wx = 3; wx < 25; wx += 4) {
      setPx(g, wx + (ph ? 1 : 0), 11, 'i');
      setPx(g, wx + 1, 11, 'g');
    }
    return g;
  });
}

// Helikopter 30x14 fyld -> 32x16
function heliFrames() {
  const body = parse([
    '..............h...............',
    '..............h...............',
    '...........zzzzzz.............',
    '.........zzAAAAAACCc..........',
    'a......zzAAAAAAAAcCCc.........',
    'Aa...zzAAAAAAAAAAAccBc........',
    'AAAAAAAAAAAAAAAAAAAAAAa.......',
    '.aAAAAyAAAAAAAAAAAAAAAa.......',
    '..aaa..aaaaaaaaaaaaaaa........',
    '.........h......h.............',
    '......jjjjjjjjjjjjjjj.........',
  ]);
  return [0, 1].map((f) => {
    const g = newGrid(32, 16);
    stamp(g, body, 1, 3);
    const rot = f === 0
      ? parse(['jiiiiiiiiiiiiiiiiiiiiiiiiih'])
      : parse(['......hiiiiiiiiiiiij......']);
    stamp(g, rot, f === 0 ? 2 : 3, 1);
    // halerotor
    const tail = f === 0 ? parse(['j', 'i', 'h']) : parse(['jih']);
    stamp(g, tail, f === 0 ? 1 : 0, f === 0 ? 5 : 6);
    return g;
  });
}

// ---------------------------------------------------------------------------
// Bygningstiles (16x16) – procedurelt for tre stilarter
// ---------------------------------------------------------------------------
const STYLES = {
  // a: røde mursten, hvide vinduesrammer
  a: { base: 'e', hi: 'f', lo: 'd', mortar: 'd', frame: 'w', frameLo: 'j', sill: 'j', cap: ['j', 'i', 'h'], kind: 'brick' },
  // b: grå beton, mørke metalrammer
  b: { base: 'i', hi: 'j', lo: 'h', mortar: 'h', frame: 'g', frameLo: 'K', sill: 'h', cap: ['h', 'g', 'K'], kind: 'panel' },
  // c: sandsten/puds, grønne rammer
  c: { base: 'F', hi: 'w', lo: 'S', mortar: 'S', frame: 'm', frameLo: 'G', sill: 'w', cap: ['n', 'm', 'G'], kind: 'stucco' },
  // d: hvid hospitalsfacade, blå rammer
  d: { base: 'w', hi: 'w', lo: 'j', mortar: 'j', frame: 'B', frameLo: 'b', sill: 'j', cap: ['j', 'i', 'h'], kind: 'panel' },
  // e: fint hotel – lilla puds med guldrammer
  e: { base: 'p', hi: 'q', lo: 'P', mortar: 'P', frame: 'y', frameLo: 'o', sill: 'y', cap: ['y', 'o', 'd'], kind: 'stucco' },
};

function wallGrid(s, seed) {
  const R = rng(seed);
  const g = newGrid(16, 16, s.base);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (s.kind === 'brick') {
        const row = Math.floor(y / 4);
        const off = row % 2 ? 4 : 0;
        if (y % 4 === 3) g[y][x] = s.mortar;
        else if ((x + off) % 8 === 7) g[y][x] = s.mortar;
        else if (y % 4 === 0 && (x + off) % 8 < 6) g[y][x] = s.hi;
        else if (R() < 0.06) g[y][x] = s.lo;
      } else if (s.kind === 'panel') {
        if (y === 15 || x === 15) g[y][x] = s.lo;
        else if (y === 0 || x === 0) g[y][x] = s.hi;
        else if (y === 7 && x % 2 === 0) g[y][x] = s.lo;
        else if (R() < 0.05) g[y][x] = 'h';
      } else {
        if (y === 7 || y === 15) g[y][x] = s.lo;
        else if (y === 8 || y === 0) g[y][x] = s.hi;
        else if (R() < 0.08) g[y][x] = s.lo;
      }
    }
  }
  return g;
}

function windowGrid(s, seed, state) {
  const g = wallGrid(s, seed);
  // ramme
  for (let y = 2; y <= 13; y++) for (let x = 3; x <= 12; x++) g[y][x] = s.frame;
  for (let y = 2; y <= 13; y++) g[y][12] = s.frameLo;
  for (let x = 3; x <= 12; x++) g[13][x] = s.frameLo;
  // glas
  const R = rng(seed * 7 + 3);
  for (let y = 3; y <= 12; y++) {
    for (let x = 4; x <= 11; x++) {
      let c;
      if (state === 'lit') {
        c = y < 5 ? 'Y' : (y < 10 ? 'y' : 'o');
        if ((x === 4 || x === 11) && y < 11) c = 'r'; // gardiner
        if (x === 5 && y >= 3 && y < 9) c = 'o';
      } else if (state === 'broken') {
        c = 'K';
        if (y >= 10) c = 'k';
      } else {
        const d = (x - 4) + (y - 3);
        c = y < 6 ? 'c' : (y < 10 ? 'B' : 'b');
        if (d === 3 || d === 4 || d === 7) c = 'C';
      }
      g[y][x] = c;
    }
  }
  // sprosse
  if (state !== 'broken') {
    for (let y = 3; y <= 12; y++) g[y][8] = s.frame;
    for (let x = 4; x <= 11; x++) g[7][x] = s.frame;
  } else {
    // glasskår langs kanten
    const shards = [[4, 3], [5, 3], [6, 3], [4, 4], [4, 5], [11, 3], [11, 4], [10, 3], [11, 12], [10, 12], [4, 12], [11, 8], [8, 3], [4, 9]];
    for (const [x, y] of shards) g[y][x] = 'C';
    g[4][5] = 'c'; g[5][4] = 'c'; g[4][10] = 'c'; g[11][11] = 'c';
    g[8][7] = 'h'; g[9][9] = 'h'; // ting inde i rummet
    if (R() < 2) g[6][8] = 'g';
  }
  // vindueskarm
  for (let x = 2; x <= 13; x++) g[14][x] = s.sill;
  g[14][13] = s.lo;
  for (let x = 3; x <= 13; x++) g[15][x] = s.lo;
  return g;
}

function holeGrid(s, seed) {
  const g = wallGrid(s, seed);
  const R = rng(seed * 13 + 5);
  const cx = 7.5, cy = 7.5;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ang = Math.atan2(y - cy, x - cx);
      const rad = 5.6 + Math.sin(ang * 5 + seed) * 1.1 + Math.cos(ang * 3) * 0.8;
      const d = Math.hypot(x - cx, (y - cy) * 1.05);
      if (d < rad) g[y][x] = y > cy + 2 ? 'k' : 'K';
      else if (d < rad + 1) g[y][x] = 'k';
      else if (d < rad + 2 && R() < 0.6) g[y][x] = s.lo;
    }
  }
  // armeringsjern + løse stykker
  g[5][3] = 'h'; g[5][4] = 'i'; g[6][5] = 'h';
  g[10][12] = 'h'; g[11][11] = 'i';
  g[12][6] = s.base; g[12][7] = s.lo; g[11][8] = s.lo;
  return g;
}

function roofGrid(s, seed, side) {
  const g = wallGrid(s, seed);
  const [c1, c2, c3] = s.cap;
  for (let x = 0; x < 16; x++) {
    g[0][x] = 'k';
    g[1][x] = c1;
    g[2][x] = c1;
    g[3][x] = c2;
    g[4][x] = c3;
    g[5][x] = 'k';
    g[6][x] = s.lo;
    if (x % 4 === 1) { g[3][x] = c1; }
  }
  if (s.kind === 'stucco') for (let x = 0; x < 16; x += 2) { g[1][x] = 'l'; }
  if (s.kind === 'panel') {
    // rækværk-stolper ses som prikker på kanten
    for (let x = 2; x < 16; x += 4) g[1][x] = 'j';
  }
  if (side === 'l') {
    for (let y = 0; y < 16; y++) g[y][0] = 'k';
    g[1][1] = s.cap[0] === 'j' ? 'w' : 'j';
    for (let y = 6; y < 16; y++) g[y][1] = s.hi;
  }
  if (side === 'r') {
    for (let y = 0; y < 16; y++) g[y][15] = 'k';
    for (let y = 1; y < 5; y++) g[y][14] = c3;
    for (let y = 6; y < 16; y++) g[y][14] = s.lo;
  }
  return g;
}

function crackGrid(seed) {
  const g = newGrid(16, 16);
  const R = rng(seed);
  const walk = (x, y, dx, dy, n) => {
    for (let i = 0; i < n; i++) {
      setPx(g, Math.round(x), Math.round(y), 'k');
      if (R() < 0.35) setPx(g, Math.round(x) + 1, Math.round(y), 'K');
      x += dx + (R() - 0.5) * 1.2; y += dy + (R() - 0.5) * 1.2;
      if (R() < 0.12 && n > 3) walk(x, y, -dy, dx, Math.floor(n / 2));
    }
  };
  walk(7, 7, 0.9, -0.7, 8);
  walk(7, 7, -0.8, 0.8, 8);
  walk(8, 8, 0.6, 1, 6);
  walk(7, 7, -1, -0.4, 5);
  return g;
}

// ---------------------------------------------------------------------------
// Effekter
// ---------------------------------------------------------------------------
function explosionFrames() {
  const frames = [];
  const R = rng(99);
  const specs = [
    { r: 4, layers: ['Y', 'y', 'o'] },
    { r: 8, layers: ['Y', 'y', 'o', 'r'] },
    { r: 10.5, layers: ['y', 'o', 'r', 'd'] },
    { r: 11, layers: ['o', 'r', 'h', 'g'], holes: 0.15 },
    { r: 11.5, layers: ['i', 'h', 'g'], holes: 0.45 },
  ];
  specs.forEach((sp, fi) => {
    const g = newGrid(24, 24);
    const blobs = [[12, 12, sp.r]];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + fi;
      blobs.push([12 + Math.cos(a) * sp.r * 0.45, 12 + Math.sin(a) * sp.r * 0.45, sp.r * 0.6]);
    }
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        let best = 99;
        for (const [bx, by, br] of blobs) best = Math.min(best, Math.hypot(x + 0.5 - bx, y + 0.5 - by) / br);
        if (best > 1) continue;
        if (sp.holes && R() < sp.holes * best) continue;
        const L = sp.layers;
        const idx = Math.min(L.length - 1, Math.floor(best * L.length + (R() - 0.5) * 0.6));
        g[y][x] = L[Math.max(0, idx)];
      }
    }
    // gnister
    if (fi >= 1 && fi <= 3) {
      for (let i = 0; i < 6; i++) {
        const a = R() * Math.PI * 2, d = sp.r + 1 + R() * 2;
        setPx(g, Math.round(12 + Math.cos(a) * d), Math.round(12 + Math.sin(a) * d), fi < 3 ? 'y' : 'o');
      }
    }
    frames.push(g);
  });
  return frames;
}

function dustFrames() {
  const R = rng(7);
  return [0, 1, 2, 3].map((f) => {
    const g = newGrid(16, 16);
    const puffs = [[5, 11, 3], [10, 11, 3.2], [8, 8, 3.4], [3, 8, 2], [13, 8, 2]];
    for (const [px, py, pr] of puffs) {
      const r = pr * (0.6 + f * 0.25);
      const cy = py - f * 0.8;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = Math.hypot(x + 0.5 - px - (px - 8) * f * 0.15, y + 0.5 - cy);
          if (d > r) continue;
          if (f >= 2 && R() < (f - 1) * 0.25) continue;
          const t = d / r;
          const c = y < cy - r * 0.3 ? 'j' : (t > 0.75 ? 'h' : 'i');
          if (g[y][x] === '.' || c === 'j') g[y][x] = c;
        }
      }
    }
    return f < 2 ? outlined(g).slice(1, 17).map((r) => r.slice(1, 17)) : g;
  });
}

function hitFrames() {
  const big = [
    '.....Y.....',
    '.y...Y...y.',
    '..y..Y..y..',
    '...yYwYy...',
    '....wwwy...',
    'YYYwwwwwYYY',
    '...ywwwy...',
    '...yYwYy...',
    '..y..Y..y..',
    '.y...Y...y.',
    '.....Y.....',
  ];
  const small = [
    '...........',
    '...........',
    '.....y.....',
    '...y.Y.y...',
    '....YwY....',
    '..yYwwwYy..',
    '....YwY....',
    '...y.Y.y...',
    '.....y.....',
    '...........',
    '...........',
  ];
  return [big, small].map((rows) => {
    const g = newGrid(12, 12);
    stamp(g, parse(rows), 0, 0, { outline: false });
    return g;
  });
}

function powGrid() {
  const w = 56, h = 26;
  const g = newGrid(w, h);
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = Math.atan2((y + 0.5 - cy) * 2, x + 0.5 - cx);
      const spike = (Math.floor(((a + Math.PI) / (Math.PI * 2)) * 14 * 2) % 2) ? 1 : 0.84;
      const d = Math.hypot((x + 0.5 - cx) / (w / 2 - 1), (y + 0.5 - cy) / (h / 2 - 1));
      if (d < 0.72) g[y][x] = 'Y';
      else if (d < spike - 0.1) g[y][x] = 'y';
      else if (d < spike) g[y][x] = 'r';
    }
  }
  const out = newGrid(w, h);
  stamp(out, g, 0, 0);
  // tekst "SMASK!" ind i grid'et med bitmapfonten
  const txt = 'SMASK!';
  const tw = txt.length * 6 - 1;
  let x0 = Math.floor((w - tw) / 2);
  const y0 = Math.floor((h - 7) / 2);
  for (const ch of txt) {
    const gl = FONT[ch];
    for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 5; xx++) {
      if (gl[yy][xx] === '#') {
        setPx(out, x0 + xx + 1, y0 + yy + 1, 'd');
        setPx(out, x0 + xx, y0 + yy, 'k');
      }
    }
    x0 += 6;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Baggrund og jord
// ---------------------------------------------------------------------------
function skylineGrid() {
  const W = 384, H = 80;
  const g = newGrid(W, H);
  const R = rng(2024);
  const layer = (col, winCol, minH, maxH, seedOff, litChance) => {
    let x = -Math.floor(R() * 10);
    while (x < W) {
      const bw = 10 + Math.floor(R() * 26);
      const bh = minH + Math.floor(R() * (maxH - minH));
      const top = H - bh;
      const kind = R();
      for (let yy = top; yy < H; yy++) for (let xx = x; xx < x + bw; xx++) setPx(g, xx, yy, col);
      if (kind < 0.18) { // spir (kirketårn)
        const mid = x + Math.floor(bw / 2);
        for (let i = 0; i < 18; i++) {
          const half = Math.floor(i / 4);
          for (let xx = mid - half; xx <= mid + half; xx++) setPx(g, xx, top - 18 + i, col);
        }
        setPx(g, mid, top - 19, col); setPx(g, mid, top - 20, col);
      } else if (kind < 0.35) { // antenne
        const ax = x + 3 + Math.floor(R() * (bw - 6));
        for (let i = 1; i < 10; i++) setPx(g, ax, top - i, col);
        setPx(g, ax, top - 10, 'r');
      } else if (kind < 0.5) { // vandtank
        const tx = x + 2;
        for (let yy = top - 5; yy < top; yy++) for (let xx = tx; xx < tx + 6; xx++) setPx(g, xx, yy, col);
        setPx(g, tx + 1, top - 6, col); setPx(g, tx + 4, top - 6, col);
        for (let xx = tx + 1; xx < tx + 5; xx++) setPx(g, xx, top - 6, col);
      } else if (kind < 0.6) { // trappegavl
        for (let s = 0; s < 3; s++) for (let yy = top - (s + 1) * 3; yy < top - s * 3; yy++)
          for (let xx = x + 2 + s * 2; xx < x + bw - 2 - s * 2; xx++) setPx(g, xx, yy, col);
      }
      // vinduer
      for (let yy = top + 3; yy < H - 2; yy += 4) {
        for (let xx = x + 2; xx < x + bw - 2; xx += 3) {
          if (R() < litChance) setPx(g, xx, yy, R() < 0.5 ? winCol : 'o');
        }
      }
      x += bw + Math.floor(R() * 4) - 1;
    }
  };
  layer('P', 'p', 30, 70, 1, 0.05);
  // byggekran
  for (let yy = 4; yy < 80; yy++) setPx(g, 300, yy, 'P'), setPx(g, 302, yy, 'P'), (yy % 3 === 0 && setPx(g, 301, yy, 'P'));
  for (let xx = 270; xx < 340; xx++) setPx(g, xx, 6, 'P'), (xx % 3 === 0 && setPx(g, xx, 7, 'P'));
  setPx(g, 301, 2, 'P'); setPx(g, 301, 3, 'P');
  for (let yy = 7; yy < 20; yy++) setPx(g, 330, yy, 'P');
  layer('b', 'B', 12, 46, 2, 0.12);
  return g;
}

function groundGrid() {
  const g = newGrid(16, 20, 'i');
  const R = rng(5);
  for (let x = 0; x < 16; x++) {
    g[0][x] = 'j';
    for (let y = 1; y < 7; y++) {
      g[y][x] = R() < 0.08 ? 'h' : 'i';
      if (x === 0 || y === 6) g[y][x] = 'h';
      if (x === 1 && y < 6) g[y][x] = 'j';
    }
    g[7][x] = 'j';
    g[8][x] = 'i';
    g[9][x] = 'h';
    g[10][x] = 'k';
    for (let y = 11; y < 20; y++) g[y][x] = R() < 0.1 ? 'K' : (R() < 0.06 ? 'h' : 'g');
    if (x >= 3 && x <= 10) { g[15][x] = 'j'; g[16][x] = 'i'; }
  }
  return g;
}

function rubbleGrid() {
  const W = 48, H = 12;
  const g = newGrid(W, H);
  const R = rng(321);
  // grundbunke: blød høj med mørk skygge forneden
  for (let x = 1; x < W - 1; x++) {
    const t = (x - W / 2) / (W / 2 - 1);
    const top = Math.round(H - 1 - (1 - t * t) * 9.5 - R() * 1.5);
    for (let y = Math.max(0, top); y < H; y++) g[y][x] = y > H - 3 ? 'g' : (R() < 0.3 ? 'g' : 'h');
  }
  // løse brokker i bygningsmaterialer
  const mats = [['j', 'i', 'h'], ['f', 'e', 'd'], ['F', 'S', 'e'], ['i', 'h', 'g'], ['C', 'c', 'B']];
  for (let n = 0; n < 34; n++) {
    const x = 3 + Math.floor(R() * (W - 9));
    const t = (x + 2 - W / 2) / (W / 2 - 1);
    const top = Math.round(H - 1 - (1 - t * t) * 9.5 - 1 + R() * 3);
    const cw = 2 + Math.floor(R() * 4), ch = 2 + Math.floor(R() * 2);
    const m = mats[n % 9 === 8 ? 4 : Math.floor(R() * 4)];
    for (let y = top; y < Math.min(H, top + ch); y++) {
      for (let xx = x; xx < x + cw; xx++) {
        setPx(g, xx, y, y === top ? m[0] : (xx === x + cw - 1 ? m[2] : m[1]));
      }
    }
  }
  // armeringsjern der stikker op
  for (let i = 0; i < 4; i++) setPx(g, 19 + i, 3 - i, 'i');
  for (let i = 0; i < 3; i++) setPx(g, 30, 3 - i, 'h');
  const out = newGrid(W, H);
  stamp(out, g, 0, 0);
  return out;
}

// ---------------------------------------------------------------------------
// Portrætter (24x24): buste af idle-frame på en farvet plade
// ---------------------------------------------------------------------------
function portraitGrid(frame, bg, bgHi) {
  const g = newGrid(24, 24);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const edge = x === 0 || y === 0 || x === 23 || y === 23;
    const corner = (x === 0 || x === 23) && (y === 0 || y === 23);
    if (corner) continue;
    g[y][x] = edge ? 'k' : ((x + y) % 2 === 0 && y > 14 ? bgHi : bg);
  }
  for (let x = 1; x < 23; x++) g[1][x] = bgHi;
  // beskær buste
  for (let y = 1; y < 23; y++) for (let x = 1; x < 23; x++) {
    const c = getPx(frame, x + 5, y + 3);
    if (c !== '.') g[y][x] = c;
  }
  return g;
}

// ---------------------------------------------------------------------------
// Bitmapfont 5x7
// ---------------------------------------------------------------------------
const FONT_SRC = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '.###.|..#..|..#..|..#..|..#..|..#..|.###.',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|#.#.#|.#.#.',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  '\u00C6': '.####|#.#..|#.#..|#####|#.#..|#.#..|#.###',
  '\u00D8': '.###.|#..##|#.#.#|#.#.#|#.#.#|##..#|.###.',
  '\u00C5': '..#..|.#.#.|..#..|.###.|#...#|#####|#...#',
  0: '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####',
  3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.',
  7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '.': '.....|.....|.....|.....|.....|.##..|.##..',
  ',': '.....|.....|.....|.....|.##..|..#..|.#...',
  ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
  '!': '..#..|..#..|..#..|..#..|..#..|.....|..#..',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  '-': '.....|.....|.....|.###.|.....|.....|.....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  '%': '##..#|##..#|...#.|..#..|.#...|#..##|#..##',
  '(': '...#.|..#..|.#...|.#...|.#...|..#..|...#.',
  ')': '.#...|..#..|...#.|...#.|...#.|..#..|.#...',
  "'": '..#..|..#..|.#...|.....|.....|.....|.....',
  ' ': '.....|.....|.....|.....|.....|.....|.....',
};
const FONT = {};
for (const [ch, s] of Object.entries(FONT_SRC)) FONT[ch] = s.split('|');

const glyphCache = new Map();
function glyphCanvas(ch, color) {
  const key = ch + '\u0000' + color;
  let c = glyphCache.get(key);
  if (c) return c;
  const gl = FONT[ch];
  c = makeCanvas(5, 7);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (gl[y][x] === '#') ctx.fillRect(x, y, 1, 1);
  glyphCache.set(key, c);
  return c;
}

function normChar(ch) {
  let u = ch.toUpperCase();
  if (FONT[u]) return u;
  const alias = { '\u00C4': '\u00C6', '\u00D6': '\u00D8', '\u00C9': 'E', '\u00C8': 'E', '\u00DC': 'U', '_': '-', '"': "'", '`': "'" };
  if (alias[u]) return alias[u];
  return '?';
}

export function textWidth(text, scale = 1) {
  const n = String(text).length;
  if (n === 0) return 0;
  return (n * 6 - 1) * scale;
}

export function drawText(ctx, text, x, y, { color = '#fff', scale = 1, align = 'left', shadow = true } = {}) {
  const str = String(text);
  const w = textWidth(str, scale);
  let x0 = x;
  if (align === 'center') x0 = x - w / 2;
  else if (align === 'right') x0 = x - w;
  x0 = Math.round(x0);
  const y0 = Math.round(y);
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  const passes = shadow ? [[PAL.k, scale, scale], [color, 0, 0]] : [[color, 0, 0]];
  for (const [col, ox, oy] of passes) {
    let cx = x0;
    for (const raw of str) {
      const ch = normChar(raw);
      if (ch !== ' ') ctx.drawImage(glyphCanvas(ch, col), cx + ox, y0 + oy, 5 * scale, 7 * scale);
      cx += 6 * scale;
    }
  }
  ctx.imageSmoothingEnabled = prev;
}

// ---------------------------------------------------------------------------
// loadSprites
// ---------------------------------------------------------------------------
let FALLBACK = null;
function fallback() {
  if (FALLBACK) return FALLBACK;
  const c = makeCanvas(16, 16);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ff00ff';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(8, 8, 8, 8);
  FALLBACK = [c];
  return FALLBACK;
}

export function loadSprites() {
  const grids = {}; // key -> array of grids

  // Monstre
  const monsters = [
    ['grus', GRUS_PARTS, GRUS_ANIMS, ['h', 'g'], ['o', 'r']],
    ['slimo', SLIMO_PARTS, SLIMO_ANIMS, ['G', 'm'], ['m', 'G']],
    ['volt', VOLT_PARTS, VOLT_ANIMS, ['P', 'p'], ['y', 'o']],
  ];
  for (const [id, parts, anims] of monsters) {
    for (const [anim, frames] of Object.entries(anims)) {
      const { h, dy } = tallAnim(anim);
      grids[`mon_${id}_${anim}`] = frames.map((layers) => composeFrame(parts, layers, 32, h, dy));
    }
    const mini = outlined(parts.mini);
    grids[`mon_${id}_mini`] = [mini, rot90(mini)];
  }
  const portraitBg = { grus: ['d', 'e'], slimo: ['b', 'B'], volt: ['G', 'm'] };
  for (const id of ['grus', 'slimo', 'volt']) {
    const [bg, hi] = portraitBg[id];
    grids[`portrait_${id}`] = [portraitGrid(grids[`mon_${id}_idle`][0], bg, hi)];
  }

  // Små figurer og ting
  for (const [key, frames] of Object.entries(SMALL)) grids[key] = frames.map((f) => outlined(f));
  grids.tank = tankFrames();
  grids.heli = heliFrames();

  // Bygninger
  for (const [s, st] of Object.entries(STYLES)) {
    const seed = s.charCodeAt(0) * 31;
    grids[`bld_${s}_wall`] = [wallGrid(st, seed)];
    grids[`bld_${s}_window`] = [windowGrid(st, seed, 'dark')];
    grids[`bld_${s}_window_lit`] = [windowGrid(st, seed, 'lit')];
    grids[`bld_${s}_window_broken`] = [windowGrid(st, seed, 'broken')];
    grids[`bld_${s}_hole`] = [holeGrid(st, seed)];
    grids[`bld_${s}_roof_l`] = [roofGrid(st, seed, 'l')];
    grids[`bld_${s}_roof_m`] = [roofGrid(st, seed, 'm')];
    grids[`bld_${s}_roof_r`] = [roofGrid(st, seed, 'r')];
    grids[`bld_${s}_crack`] = [crackGrid(seed + 11)];
  }
  grids.rubble = [rubbleGrid()];

  // Effekter og baggrund
  grids.fx_explosion = explosionFrames();
  grids.fx_dust = dustFrames();
  grids.fx_hit = hitFrames();
  grids.fx_text_pow = [powGrid()];
  grids.bg_skyline = [skylineGrid()];
  grids.ground = [groundGrid()];

  const store = new Map();
  for (const [k, frames] of Object.entries(grids)) store.set(k, frames.map(toCanvas));

  const sprites = {
    get(key) {
      return store.get(key) || fallback();
    },
    size(key) {
      const c = sprites.get(key)[0];
      return { w: c.width, h: c.height };
    },
    draw(ctx, key, frameIndex = 0, x = 0, y = 0, { flip = false, alpha = 1 } = {}) {
      const frames = sprites.get(key);
      const n = frames.length;
      let i = Math.floor(Number(frameIndex) || 0) % n;
      if (i < 0) i += n;
      const c = frames[i];
      const dx = Math.round(x - c.width / 2);
      const dy = Math.round(y - c.height);
      const prevA = ctx.globalAlpha;
      if (alpha !== 1) ctx.globalAlpha = prevA * alpha;
      if (flip) {
        ctx.save();
        ctx.translate(dx + c.width, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(c, 0, 0);
        ctx.restore();
      } else {
        ctx.drawImage(c, dx, dy);
      }
      ctx.globalAlpha = prevA;
    },
    keys() { return [...store.keys()]; },
  };
  return sprites;
}
