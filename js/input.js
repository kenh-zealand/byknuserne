// input.js – tastatur (tre spillere på ét tastatur) + Gamepad API.
// poll() kaldes én gang pr. fast tidsskridt og returnerer InputState[3].
// *Pressed-felter er kun true i det poll(), hvor tasten blev trykket ned
// (tryk der både trykkes og slippes mellem to polls går ikke tabt).

const KEYMAP = [
  { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], punch: ['KeyF'], jump: [], taunt: ['KeyG'] },
  { left: ['KeyJ'], right: ['KeyL'], up: ['KeyI'], down: ['KeyK'], punch: ['KeyO'], jump: [], taunt: ['KeyP'] },
  {
    left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    punch: ['Numpad1', 'Period'], jump: [], taunt: ['Numpad2', 'Slash'], // hop = op (dobbelttryk op / op + til siden)
  },
];
const START_KEYS = ['Enter', 'NumpadEnter'];
const PAUSE_KEYS = ['Escape'];
const MUTE_KEYS = ['KeyM'];
const MUSIC_KEYS = ['KeyN'];

const DIRS = ['left', 'right', 'up', 'down'];
const ACTIONS = ['left', 'right', 'up', 'down', 'punch', 'jump', 'taunt'];

// Alle taster vi bruger – får preventDefault (så piletaster/punktum/skråstreg ikke scroller/søger).
const GAME_KEYS = new Set([
  ...KEYMAP.flatMap((m) => ACTIONS.flatMap((a) => m[a])),
  ...START_KEYS, ...PAUSE_KEYS, ...MUTE_KEYS, ...MUSIC_KEYS,
]);

// Standard-gamepad-mapping
const PAD = { A: 0, B: 1, X: 2, Y: 3, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const DEADZONE = 0.5;

export function createInput() {
  const held = new Set();          // taster der holdes nede lige nu
  const pressedSince = new Set();  // taster trykket ned siden sidste poll()
  const prevPad = [{}, {}, {}];    // forrige gamepad-tilstand pr. slot (til edge-detektion)
  let typed = [];                  // indtastede tegn (A-Z, ÆØÅ, 0-9, mellemrum) og '\b' for slet – til rumkode og highscore-navn

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // lad browser-genveje være
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat && !held.has(e.code)) pressedSince.add(e.code);
    held.add(e.code);
    if (e.code === 'Backspace') { e.preventDefault(); typed.push('\b'); }
    else if (typeof e.key === 'string' && /^[a-zæøå0-9 ]$/i.test(e.key)) typed.push(e.key.toUpperCase());
    else if (/^Key[A-Z]$/.test(e.code) && !(e.key && e.key.length === 1)) typed.push(e.code.slice(3));
    if (typed.length > 32) typed = typed.slice(-32);
  });
  window.addEventListener('keyup', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    held.delete(e.code);
  });
  window.addEventListener('blur', () => held.clear());

  const anyHeld = (codes) => codes.some((c) => held.has(c));
  const anyPressed = (codes) => codes.some((c) => pressedSince.has(c));

  function readPad(gp) {
    const s = { left: false, right: false, up: false, down: false, punch: false, jump: false, taunt: false, start: false, back: false };
    if (!gp || !gp.connected) return s;
    const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    s.left = b(PAD.LEFT) || ax < -DEADZONE;
    s.right = b(PAD.RIGHT) || ax > DEADZONE;
    s.up = b(PAD.UP) || ay < -DEADZONE;
    s.down = b(PAD.DOWN) || ay > DEADZONE;
    s.jump = b(PAD.A);
    s.taunt = b(PAD.Y);
    s.punch = b(PAD.X) || b(PAD.B);
    s.start = b(PAD.START);
    s.back = b(PAD.BACK);
    return s;
  }

  function poll() {
    let pads = [];
    try {
      pads = (navigator.getGamepads && navigator.getGamepads()) || [];
    } catch (_) { pads = []; }

    const padStates = [0, 1, 2].map((i) => readPad(pads[i]));
    const padEdge = (i, k) => padStates[i][k] && !prevPad[i][k];

    const startPressed = anyPressed(START_KEYS) || [0, 1, 2].some((i) => padEdge(i, 'start'));
    const pausePressed = anyPressed(PAUSE_KEYS) || [0, 1, 2].some((i) => padEdge(i, 'back'));
    const mutePressed = anyPressed(MUTE_KEYS);
    const musicPressed = anyPressed(MUSIC_KEYS);

    const out = KEYMAP.map((map, i) => {
      const pad = padStates[i];
      const st = {};
      for (const a of ACTIONS) st[a] = anyHeld(map[a]) || pad[a];
      st.punchPressed = anyPressed(map.punch) || padEdge(i, 'punch');
      st.jumpPressed = anyPressed(map.jump) || padEdge(i, 'jump');
      st.tauntPressed = anyPressed(map.taunt) || padEdge(i, 'taunt'); // hån i taleboble
      // Ekstra (ud over kontrakten): edge for retninger – praktisk til menuer.
      for (const d of DIRS) st[d + 'Pressed'] = anyPressed(map[d]) || padEdge(i, d);
      st.startPressed = startPressed;
      st.pausePressed = pausePressed;
      st.mutePressed = mutePressed;
      st.musicPressed = musicPressed;
      return st;
    });

    for (let i = 0; i < 3; i++) prevPad[i] = padStates[i];
    pressedSince.clear();
    return out;
  }

  /** Hent og tøm bufferen med indtastede bogstaver (bruges til at skrive en rumkode). */
  function takeTyped() {
    const t = typed;
    typed = [];
    return t;
  }

  return { poll, takeTyped };
}
