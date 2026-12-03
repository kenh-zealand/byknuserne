// highscores.js – henter og gemmer highscore-listen.
// Kører spillet med en server (keha.dk/Cloudflare eller node server.js), er listen fælles for alle
// spillere og ligger på serveren. Ellers (fx python -m http.server) gemmes den i browseren.

import { cleanEntry, insertScore } from './hsrules.js';

const LS_KEY = 'byknuserne_highscores';

function localList() {
  try { const l = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (_) { return []; }
}
function saveLocal(list) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (_) { /* privat tilstand e.l. */ }
}

export function createHighscores() {
  const url = new URL('highscores', location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')).href;
  const hs = { list: localList(), online: false, loading: false };

  async function call(opts) {
    if (location.protocol === 'file:') throw new Error('ingen server');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(url, { cache: 'no-store', signal: ctl.signal, ...opts });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }

  /** Hent listen (fra serveren, ellers browserens egen). */
  hs.load = async () => {
    hs.loading = true;
    try {
      const d = await call();
      if (!Array.isArray(d.list)) throw new Error('forkert svar');
      hs.list = d.list; hs.online = true;
    } catch (_) {
      hs.online = false; hs.list = localList();
    }
    hs.loading = false;
    return hs.list;
  };

  /** Gem en score. Returnerer pladsen på listen (0 = nr. 1) eller -1. */
  hs.submit = async (entry) => {
    const e = cleanEntry(entry);
    if (!e) return -1;
    if (hs.online) {
      try {
        const d = await call({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) });
        if (Array.isArray(d.list)) { hs.list = d.list; return d.rank; }
      } catch (_) { /* falder tilbage til browserens egen liste */ }
    }
    const res = insertScore(localList(), e);
    saveLocal(res.list);
    hs.list = res.list; hs.online = false;
    return res.rank;
  };

  return hs;
}
