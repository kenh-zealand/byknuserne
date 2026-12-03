// monsters.js – hvert monsters særlige styrke og svaghed (gangefaktorer i forhold til normalen).
// Balance: hvert monster har to fordele og én tydelig svaghed. `traits` vises på monstervalget
// (højst 19 tegn pr. linje; + er en fordel, - en svaghed).
//   walk/climb/jump: fart og hoppehøjde · armor: skade man tager · fall: faldskade
//   punchReady: slaget kan gentages, når slag-timeren er nede på denne værdi (0 = normalt, 16 frames pr. slag)
//   drain: hvor hurtigt energien tikker ned
export const MONSTER_STATS = {
  grus: {
    walk: 0.87, climb: 0.85, jump: 0.93, armor: 0.7, fall: 0.5, punchReady: 0, drain: 1,
    traits: ['+ 30% MINDRE SKADE', '+ HALV FALDSKADE', '- LANGSOM'],
  },
  slimo: {
    walk: 1, climb: 1.45, jump: 1, armor: 1.15, fall: 0, punchReady: 0, drain: 1,
    traits: ['+ KLATRER HURTIGT', '+ INGEN FALDSKADE', '- 15% MERE SKADE'],
  },
  volt: {
    walk: 1.1, climb: 1, jump: 1, armor: 1, fall: 1, punchReady: 4, drain: 1.25,
    traits: ['+ SLÅR HURTIGERE', '+ LØBER HURTIGERE', '- HURTIGT SULTEN'],
  },
};

export function statsFor(id) {
  return MONSTER_STATS[id] || MONSTER_STATS.grus;
}
