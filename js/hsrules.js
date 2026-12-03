// hsrules.js – fælles regler for highscore-listen. Bruges af spillet (js/highscores.js),
// Cloudflare-workeren (worker/worker.js) og den lokale server (server.js), så alle tre
// renser og sorterer på præcis samme måde.

export const HS_KEEP = 10;          // så mange pladser har listen
export const NAME_MAX = 10;         // højst 10 tegn i et navn
const MONSTER_IDS = ['grus', 'slimo', 'volt'];

/** Kun tegn, som spillets skrift kan vise: A-Z, ÆØÅ, 0-9 og mellemrum. */
export function cleanName(s) {
  return String(s || '').toUpperCase().replace(/[^A-ZÆØÅ0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

/** Tjek og rens en indsendt score. Returnerer null, hvis den er ugyldig. */
export function cleanEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const score = Math.floor(Number(e.score));
  const level = Math.floor(Number(e.level) || 1);
  if (!Number.isFinite(score) || score < 1 || score > 9999999) return null;
  return {
    name: cleanName(e.name) || 'MONSTER',
    score,
    monster: MONSTER_IDS.includes(e.monster) ? e.monster : 'grus',
    level: Math.min(999, Math.max(1, level)),
  };
}

/** Sæt en score ind i listen. Returnerer { list, rank } – rank er pladsen (0 = nr. 1) eller -1. */
export function insertScore(list, entry, now = Date.now()) {
  const e = { ...entry, t: now };
  const all = [...(Array.isArray(list) ? list : []), e].sort((a, b) => b.score - a.score || a.t - b.t);
  const out = all.slice(0, HS_KEEP);
  return { list: out, rank: out.indexOf(e) };
}

/** Kommer en score på listen? */
export function qualifies(list, score) {
  if (!(score > 0)) return false;
  if (!list || list.length < HS_KEEP) return true;
  return score > list[list.length - 1].score;
}
