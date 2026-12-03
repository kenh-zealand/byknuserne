// guide.js – indholdet af "FJENDER OG BONUSSER" (titelmenuen). Én side = højst 4 rækker.
// Tallene svarer til world.js (point, energi, skade); ret begge steder, hvis reglerne ændres.
// Hver række: sprite-nøgle, navn, farve, point-tekst (højre side) og 2 linjer forklaring (højst 42 tegn).

export const GUIDE_PAGES = [
  {
    title: 'FJENDER',
    rows: [
      { sprite: 'soldier_walk', name: 'SOLDAT', color: '#9fd36b', pts: '+100',
        lines: ['GÅR PÅ GADEN OG SKYDER PÅ DIG.', 'ÉT SLAG, SÅ ER HAN VÆK (+3 ENERGI).'] },
      { sprite: 'soldier_shoot', name: 'SOLDAT I VINDUE', color: '#9fd36b', pts: '+100',
        lines: ['FRA DAG 2. SKYDER FRA VINDUERNE.', 'SMADR RUDEN OG SPIS HAM (+8 ENERGI).'] },
      { sprite: 'tank', name: 'KAMPVOGN', color: '#c8b46a', pts: '+100',
        lines: ['FRA DAG 2. SKYDER GRANATER, DER', 'EKSPLODERER. TÅLER 3 SLAG.'] },
      { sprite: 'heli', name: 'HELIKOPTER', color: '#8fb8ff', pts: '+100',
        lines: ['FRA DAG 3. SKYDER RAKETTER FRA LUFTEN.', 'TÅLER 2 SLAG - HOP ELLER KLATR OP.'] },
    ],
  },
  {
    title: 'BONUSSER I VINDUERNE',
    rows: [
      { sprite: 'item_food', name: 'MAD', color: '#ffb36b', pts: '+100',
        lines: ['SMADR RUDEN OG SPIS DEN.', '+20 ENERGI.'] },
      { sprite: 'item_battery', name: 'BATTERI', color: '#7dff7d', pts: '+100',
        lines: ['GIVER FULD ENERGI MED DET SAMME.', 'SJÆLDENT - SKYND DIG!'] },
      { sprite: 'item_star', name: 'STJERNE', color: '#ffd84a', pts: '+1000',
        lines: ['MASSER AF POINT.', 'MEGET SJÆLDEN.'] },
      { sprite: 'item_bomb', name: 'BOMBE', color: '#ff6b6b', pts: '-20 ENERGI',
        lines: ['SPRINGER I LUFTEN, HVIS DU SPISER DEN.', 'FLERE BOMBER JO LÆNGERE DU KOMMER.'] },
    ],
  },
  {
    title: 'BYFOLK',
    rows: [
      { sprite: 'civ_window', name: 'FOLK I VINDUER', color: '#ffd0a0', pts: '+200-300',
        lines: ['SMADR RUDEN OG TAG FAT. MONSTERET ÆDER,', 'TRAMPER ELLER SLÅR - DET ER TILFÆLDIGT.'] },
      { sprite: 'civ_walk', name: 'FOLK PÅ GADEN', color: '#ffd0a0', pts: '+200-300',
        lines: ['LØBER VÆK FRA MONSTRENE.', 'SLÅ DEM, NÅR DU NÅR DEM.'] },
      { sprite: 'fx_text_pow', name: 'ÆD / TRAMP / SLÅ', color: '#ff6bd6', pts: '',
        lines: ['ÆD: +12 ENERGI, 200 P.  TRAMP: +6, 250 P.', 'SLÅ: +3 ENERGI, 300 P. (KUN TRAMP PÅ JORD)'] },
    ],
  },
  {
    title: 'POINT OG FARER',
    rows: [
      { sprite: 'bld_a_window_broken', name: 'RUDE', color: '#bfe3ff', pts: '+50',
        lines: ['HVER RUDE, DU SMADRER.'] },
      { sprite: 'rubble', name: 'BYGNING VÆLTER', color: '#d9c7a0', pts: '+500',
        lines: ['GÅR TIL DEN, DER SLOG SIDST.', 'VÆLT ALLE BYGNINGER FOR AT KLARE BYEN.'] },
      { sprite: 'fx_dust', name: 'FALDSKADE', color: '#ff9b6b', pts: '',
        lines: ['FALD FRA HØJT (FX ET TAG) KOSTER ENERGI.', 'SLIMO TAGER INGEN, GRUS KUN HALV.'] },
      { sprite: 'fx_hit', name: 'ENERGI', color: '#4ce04c', pts: '',
        lines: ['TIKKER LANGSOMT NED. ER DEN TOM, SKRUMPER', 'DU OG MISTER ET LIV (3 LIV I ALT).'] },
    ],
  },
];
