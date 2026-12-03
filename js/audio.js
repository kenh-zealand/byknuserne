// audio.js – WebAudio-syntetiseret chiptune. Ingen lydfiler.
// createAudio(): { unlock(), sfx(name), music(on), setMuted(b), isMuted() }

const NOTE_INDEX = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
function noteFreq(name) {
  const m = /^([A-G]#?)(\d)$/.exec(name);
  if (!m) return 0;
  const midi = NOTE_INDEX[m[1]] + (Number(m[2]) + 1) * 12;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ---------------------------------------------------------------------------
// Baggrundsmusik: original komposition, A-mol, 8 takter à 16 sekstendedele.
// Akkorder: Am F C G | Am F G E.  '-' forlænger forrige tone, '_' er pause.
const TEMPO = 138;
const MELODY = [
  'A4 _ C5 _ E5 _ A5 - - - G5 - E5 _ D5 -',
  'C5 - - _ A4 _ C5 _ F5 - E5 - C5 _ A4 _',
  'G4 _ C5 _ E5 _ G5 - - - E5 - G5 _ C6 -',
  'B5 - - - G5 - D5 - B4 _ D5 _ G5 _ F5 _',
  'E5 - - _ A5 - - _ C6 - B5 - A5 _ E5 _',
  'F5 - - - E5 - D5 - C5 _ D5 _ E5 - - _',
  'D5 _ G5 _ B5 - A5 - G5 - F5 - E5 - D5 -',
  'E5 - - - G#4 _ B4 _ E5 - - - _ _ _ _',
];
const BASS = [
  'A2 _ A2 _ A3 _ A2 _ A2 _ A3 _ E3 _ A3 _',
  'F2 _ F2 _ F3 _ F2 _ F2 _ F3 _ C3 _ F3 _',
  'C3 _ C3 _ C4 _ C3 _ C3 _ C4 _ G3 _ C4 _',
  'G2 _ G2 _ G3 _ G2 _ G2 _ G3 _ D3 _ G3 _',
  'A2 _ A2 _ A3 _ A2 _ A2 _ A3 _ E3 _ A3 _',
  'F2 _ F2 _ F3 _ F2 _ F2 _ F3 _ C3 _ F3 _',
  'G2 _ G2 _ G3 _ G2 _ B2 _ D3 _ G3 _ B2 _',
  'E2 _ E2 _ E3 _ E2 _ G#2 _ B2 _ E3 - D3 -',
];
// Trommer pr. takt: k = stortromme, s = lilletromme, h = hihat
const DRUMS = 'k _ h _ s _ h _ k _ k h s _ h h';

function parseTrack(bars) {
  const tokens = bars.join(' ').trim().split(/\s+/);
  const events = new Array(tokens.length).fill(null);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '-' || t === '_') continue;
    let len = 1;
    while (tokens[i + len] === '-') len++;
    events[i] = { f: noteFreq(t), len };
  }
  return events;
}

const MELODY_EV = parseTrack(MELODY);
const BASS_EV = parseTrack(BASS);
const DRUM_EV = DRUMS.split(/\s+/);
const LOOP_STEPS = MELODY_EV.length;

export function createAudio() {
  let ctx = null;
  let master = null, sfxBus = null, musicBus = null;
  let noiseBuf = null, pulseWave = null;
  let muted = false;
  let musicOn = false;
  let timer = null;
  let nextTime = 0;
  let step = 0;
  const lastPlayed = {};

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (_) { ctx = null; return; }
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.9;
      sfxBus.connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = 0.32;
      musicBus.connect(master);

      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      // 25 %-pulsbølge (klassisk chiptune-klang)
      const N = 32, duty = 0.25;
      const real = new Float32Array(N), imag = new Float32Array(N);
      for (let n = 1; n < N; n++) {
        real[n] = Math.sin(2 * Math.PI * n * duty) / (n * Math.PI);
        imag[n] = (1 - Math.cos(2 * Math.PI * n * duty)) / (n * Math.PI);
      }
      pulseWave = ctx.createPeriodicWave(real, imag);
      loadSamples();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (musicOn) startScheduler();
  }

  // --- byggeklodser --------------------------------------------------------
  function tone({ type = 'square', f0, f1 = null, dur = 0.1, vol = 0.3, at = 0, attack = 0.004, dest = sfxBus, vib = 0, vibRate = 0 }) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    if (type === 'pulse' && pulseWave) osc.setPeriodicWave(pulseWave);
    else osc.type = type === 'pulse' ? 'square' : type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest);
    if (vib > 0) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = vibRate;
      lg.gain.value = vib;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.02);
    }
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise({ dur = 0.2, vol = 0.3, at = 0, filter = 'lowpass', f0 = 2000, f1 = null, q = 1, dest = sfxBus }) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = filter;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t);
    if (f1 != null) flt.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  function arp(notes, { type = 'pulse', step = 0.06, len = 0.08, vol = 0.22, at = 0 } = {}) {
    notes.forEach((n, i) => tone({ type, f0: typeof n === 'number' ? n : noteFreq(n), dur: len, vol, at: at + i * step }));
  }

  // --- lydeffekter ---------------------------------------------------------
  const SFX = {
    punch() {
      tone({ type: 'square', f0: 260, f1: 90, dur: 0.07, vol: 0.25 });
      noise({ dur: 0.05, vol: 0.25, filter: 'lowpass', f0: 1500 });
    },
    smash() { // glas der splintres
      noise({ dur: 0.18, vol: 0.35, filter: 'highpass', f0: 2500, q: 0.7 });
      tone({ type: 'triangle', f0: 2400, f1: 1800, dur: 0.08, vol: 0.12 });
      tone({ type: 'triangle', f0: 3100, f1: 2600, dur: 0.06, vol: 0.10, at: 0.04 });
      tone({ type: 'triangle', f0: 2000, f1: 1500, dur: 0.07, vol: 0.08, at: 0.08 });
    },
    crumble() { // mur der smuldrer
      noise({ dur: 0.35, vol: 0.4, filter: 'lowpass', f0: 900, f1: 150, q: 3 });
      noise({ dur: 0.12, vol: 0.2, filter: 'bandpass', f0: 400, q: 2, at: 0.1 });
    },
    collapse() { // hel bygning vælter
      noise({ dur: 1.5, vol: 0.6, filter: 'lowpass', f0: 1400, f1: 60, q: 1 });
      tone({ type: 'sine', f0: 70, f1: 28, dur: 1.4, vol: 0.5 });
      noise({ dur: 0.5, vol: 0.3, filter: 'bandpass', f0: 600, f1: 200, q: 2, at: 0.3 });
      noise({ dur: 0.4, vol: 0.25, filter: 'bandpass', f0: 500, f1: 150, q: 2, at: 0.7 });
    },
    eat() { // nam-nam
      tone({ type: 'square', f0: 320, f1: 200, dur: 0.06, vol: 0.2 });
      tone({ type: 'square', f0: 360, f1: 220, dur: 0.06, vol: 0.2, at: 0.09 });
      tone({ type: 'pulse', f0: 520, f1: 780, dur: 0.1, vol: 0.18, at: 0.18 });
    },
    yuck() { // spiste en bombe/noget klamt
      tone({ type: 'sawtooth', f0: 420, f1: 110, dur: 0.45, vol: 0.2, vib: 30, vibRate: 18 });
      noise({ dur: 0.15, vol: 0.15, filter: 'lowpass', f0: 600, at: 0.05 });
    },
    hurt() {
      tone({ type: 'square', f0: 700, f1: 180, dur: 0.16, vol: 0.22 });
      noise({ dur: 0.08, vol: 0.2, filter: 'bandpass', f0: 1200, q: 1 });
    },
    shoot() {
      noise({ dur: 0.05, vol: 0.25, filter: 'highpass', f0: 3000 });
      tone({ type: 'square', f0: 1100, f1: 300, dur: 0.05, vol: 0.12 });
    },
    explode() {
      noise({ dur: 0.7, vol: 0.55, filter: 'lowpass', f0: 3000, f1: 90, q: 0.8 });
      tone({ type: 'sine', f0: 140, f1: 35, dur: 0.5, vol: 0.45 });
    },
    jump() {
      tone({ type: 'pulse', f0: 180, f1: 620, dur: 0.13, vol: 0.2 });
    },
    land() {
      tone({ type: 'sine', f0: 130, f1: 45, dur: 0.1, vol: 0.4 });
      noise({ dur: 0.06, vol: 0.18, filter: 'lowpass', f0: 500 });
    },
    join() {
      arp(['C5', 'E5', 'G5', 'C6'], { step: 0.055, len: 0.09, vol: 0.2 });
    },
    shrink() { // monstret skrumper – trappetrinvis faldende piv
      const notes = [880, 830, 740, 660, 587, 523, 440, 392, 330, 262, 196];
      notes.forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.92, dur: 0.07, vol: 0.25, at: i * 0.055 }));
      tone({ type: 'pulse', f0: 150, f1: 70, dur: 0.3, vol: 0.15, at: notes.length * 0.055 });
    },
    levelup() { // fanfare
      arp(['C5', 'E5', 'G5', 'C6'], { step: 0.09, len: 0.1, vol: 0.2 });
      arp(['A#5', 'C6'], { step: 0.12, len: 0.12, vol: 0.2, at: 0.4 });
      tone({ type: 'pulse', f0: noteFreq('E6'), dur: 0.5, vol: 0.2, at: 0.66 });
      tone({ type: 'triangle', f0: noteFreq('C4'), dur: 0.7, vol: 0.3, at: 0.66 });
    },
    gameover() { // langsom, trist nedgang
      const seq = ['G4', 'F#4', 'F4', 'E4'];
      seq.forEach((n, i) => tone({ type: 'pulse', f0: noteFreq(n), dur: 0.32, vol: 0.2, at: i * 0.35 }));
      tone({ type: 'triangle', f0: noteFreq('C3'), f1: noteFreq('C2'), dur: 1.2, vol: 0.35, at: 1.4 });
      tone({ type: 'pulse', f0: noteFreq('C4'), dur: 1.0, vol: 0.15, at: 1.4, vib: 6, vibRate: 5 });
    },
    siren() { // politisirene: to toner skiftevis (dæmpet, så den ikke overdøver alt)
      for (let i = 0; i < 4; i++) {
        tone({ type: 'square', f0: 950, dur: 0.16, vol: 0.07, at: i * 0.34 });
        tone({ type: 'square', f0: 720, dur: 0.16, vol: 0.07, at: i * 0.34 + 0.17 });
      }
    },
    splat() { // vådt klask (reserve, hvis lydfilen mangler)
      noise({ dur: 0.16, vol: 0.5, filter: 'lowpass', f0: 1800, f1: 200, q: 4 });
      tone({ type: 'sine', f0: 160, f1: 50, dur: 0.12, vol: 0.35 });
    },
    select() {
      tone({ type: 'pulse', f0: 660, dur: 0.04, vol: 0.18 });
      tone({ type: 'pulse', f0: 990, dur: 0.06, vol: 0.18, at: 0.045 });
    },
    star() { // glimt
      arp([1319, 1760, 2093, 2637, 3136], { type: 'triangle', step: 0.04, len: 0.12, vol: 0.18 });
    },
  };

  // --- samplede lyde (CC0, se CREDITS.md) ----------------------------------
  // Lydfiler i assets/sfx/<navn>.ogg. Mangler en fil (eller kan den ikke
  // afkodes), bruges den syntetiske lyd ovenfor som reserve.
  const SAMPLE_FILES = {
    punch: ['punch', 'punch2'], smash: ['smash'], crumble: ['crumble'], collapse: ['collapse'],
    eat: ['eat'], yuck: ['yuck'], hurt: ['hurt'], shoot: ['shoot'], explode: ['explode', 'explode2', 'explode3', 'explode4'],
    siren: ['siren'], scream: ['scream', 'scream2', 'scream3', 'scream4'], whistle: ['whistle'], cannon: ['cannon'], pistol: ['pistol'], crunch: ['crunch', 'crunch2', 'crunch3'], zap: ['zap'],
    jump: ['jump'], land: ['land'], join: ['join'], shrink: ['shrink'], levelup: ['levelup'],
    gameover: ['gameover'], select: ['select'], star: ['star'], splat: ['splat', 'splat2', 'splat3'],
  };
  const SAMPLE_VOL = { shoot: 0.45, land: 0.6, crumble: 0.7, punch: 0.8, siren: 0.3, scream: 0.4, whistle: 0.3, cannon: 0.6, pistol: 0.35, crunch: 0.8, zap: 0.45 };
  const samples = {}; // navn -> AudioBuffer[]
  let useSamples = true;
  try { useSamples = new URLSearchParams(location.search).get('synth') !== '1'; } catch (_) {}

  function loadSamples() {
    if (!useSamples) return;
    const base = new URL('../assets/sfx/', import.meta.url);
    for (const [name, files] of Object.entries(SAMPLE_FILES)) {
      for (const f of files) {
        fetch(new URL(f + '.ogg', base))
          .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then(buf => ctx.decodeAudioData(buf))
          .then(ab => { (samples[name] ||= []).push(ab); })
          .catch(() => { /* reserve: syntetisk lyd */ });
      }
    }
  }

  function playSample(name) {
    const list = samples[name];
    if (!list || !list.length) return false;
    const src = ctx.createBufferSource();
    src.buffer = list[(Math.random() * list.length) | 0];
    src.playbackRate.value = 0.94 + Math.random() * 0.12; // lidt variation
    const g = ctx.createGain();
    g.gain.value = SAMPLE_VOL[name] ?? 0.85;
    src.connect(g); g.connect(sfxBus);
    src.start();
    return true;
  }

  function sfx(name) {
    if (!ctx || muted) return;
    const fn = SFX[name];
    if (!fn && !SAMPLE_FILES[name]) return;
    // Begræns spam af samme lyd (fx mange smash i samme frame)
    const now = ctx.currentTime;
    if (lastPlayed[name] != null && now - lastPlayed[name] < 0.045) return;
    lastPlayed[name] = now;
    try { if (!playSample(name) && fn) fn(); } catch (_) { /* lyd må aldrig vælte spillet */ }
  }

  // --- musik-scheduler -----------------------------------------------------
  const stepDur = 60 / TEMPO / 4;

  function scheduleStep(i, t) {
    const at = t - ctx.currentTime;
    const m = MELODY_EV[i];
    if (m) tone({ type: 'pulse', f0: m.f, dur: m.len * stepDur * 0.92, vol: 0.16, at, dest: musicBus, attack: 0.006 });
    const b = BASS_EV[i];
    if (b) tone({ type: 'triangle', f0: b.f, dur: b.len * stepDur * 0.85, vol: 0.42, at, dest: musicBus, attack: 0.004 });
    const d = DRUM_EV[i % 16];
    if (d === 'k') tone({ type: 'sine', f0: 150, f1: 40, dur: 0.12, vol: 0.5, at, dest: musicBus, attack: 0.002 });
    else if (d === 's') noise({ dur: 0.1, vol: 0.18, filter: 'bandpass', f0: 1800, q: 0.8, at, dest: musicBus });
    else if (d === 'h') noise({ dur: 0.03, vol: 0.07, filter: 'highpass', f0: 7000, at, dest: musicBus });
  }

  function tick() {
    if (!ctx || !musicOn) return;
    const now = ctx.currentTime;
    if (nextTime < now - 0.05) nextTime = now + 0.05; // efter fane-pause: hop frem i stedet for at indhente
    while (nextTime < now + 0.12) {
      scheduleStep(step, nextTime);
      step = (step + 1) % LOOP_STEPS;
      nextTime += stepDur;
    }
  }

  function startScheduler() {
    if (!ctx || timer) return;
    step = 0;
    nextTime = ctx.currentTime + 0.08;
    timer = setInterval(tick, 25);
    tick();
  }

  function stopScheduler() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  function music(on) {
    on = !!on;
    if (on === musicOn) return;
    musicOn = on;
    if (on) startScheduler();
    else stopScheduler();
  }

  function setMuted(b) {
    muted = !!b;
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.02);
  }

  return { unlock, sfx, music, setMuted, isMuted: () => muted };
}
