// guide.js – indholdet af "FJENDER OG BONUSSER" (titelmenuen). Én side = højst 4 rækker.
// Tallene svarer til world.js (point, energi, skade); ret begge steder, hvis reglerne ændres.
// Hver række: sprite-nøgle, navn, farve, point-tekst (højre side) og 2 linjer forklaring (højst 42 tegn).

export const GUIDE_PAGES = [
  {
    title: 'FJENDER',
    rows: [
      { sprite: 'soldier_walk', name: 'SOLDAT', color: '#9fd36b', pts: '+100',
        lines: ['GÅR PÅ GADEN OG SKYDER PÅ DIG. SLÅ HAM:', 'SÅ BLIVER HAN SPARKET, ÆDT ELLER TRAMPET.'] },
      { sprite: 'soldier_shoot', name: 'SOLDAT I VINDUE', color: '#9fd36b', pts: '+100',
        lines: ['FRA DAG 2. SKYDER FRA VINDUERNE.', 'SMADR RUDEN OG SPIS HAM (+8 ENERGI).'] },
      { sprite: 'tank', name: 'KAMPVOGN', color: '#c8b46a', pts: '+100',
        lines: ['FRA DAG 2. SKYDER GRANATER, DER', 'EKSPLODERER. TÅLER 3 SLAG.'] },
      { sprite: 'heli', name: 'HELIKOPTER', color: '#8fb8ff', pts: '+100',
        lines: ['FRA DAG 3. SKYDER RAKETTER FRA LUFTEN.', 'TÅLER 2 SLAG - HOP ELLER KLATR OP.'] },
    ],
  },
  {
    title: 'POLITI OG DYNAMIT',
    rows: [
      { sprite: 'police_car', name: 'POLITIBIL', color: '#8fb8ff', pts: '+200',
        lines: ['KOMMER MED SIRENE OG SÆTTER TO BETJENTE', 'AF. TÅLER 2 SLAG.'] },
      { sprite: 'police_shoot', name: 'BETJENT', color: '#8fb8ff', pts: '+100',
        lines: ['SKYDER MED PISTOL - KUN HALVT SÅ TIT SOM', 'SOLDATER. SPARK, ÆD ELLER TRAMP HAM.'] },
      { sprite: 'soldier_throw', name: 'DYNAMITSOLDAT', color: '#ffb36b', pts: '+100',
        lines: ['KASTER DYNAMIT I EN HØJ BUE. DEN SPRINGER', 'VED JORDEN (BOM!) - HOLD AFSTAND!'] },
    ],
  },
  {
    title: 'BONUSSER I VINDUERNE',
    rows: [
      { sprite: 'item_food', name: 'MAD', color: '#ffb36b', pts: '+100',
        lines: ['SMADR RUDEN OG SPIS DEN - GNASK!', '+20 ENERGI.'] },
      { sprite: 'item_battery', name: 'BATTERI', color: '#7dff7d', pts: '+100',
        lines: ['GIVER FULD ENERGI MED DET SAMME.', 'SJÆLDENT - SKYND DIG!'] },
      { sprite: 'item_star', name: 'STJERNE', color: '#ffd84a', pts: '+1000',
        lines: ['MASSER AF POINT.', 'MEGET SJÆLDEN.'] },
      { sprite: 'item_bomb', name: 'BOMBE', color: '#ff6b6b', pts: '-20 ENERGI',
        lines: ['SPRINGER I LUFTEN, HVIS DU SPISER DEN.', 'FLERE BOMBER JO LÆNGERE DU KOMMER.'] },
    ],
  },
  {
    title: 'SJOVE TING I VINDUERNE',
    rows: [
      { sprite: 'win_toilet', name: 'PÅ TOILETTET', color: '#ff9bd6', pts: '+400-500',
        lines: ['UPS! FANGET MED BUKSERNE NEDE.', 'SOM ANDRE FOLK, MEN +200 EKSTRA POINT.'] },
      { sprite: 'win_cat', name: 'KAT', color: '#ffb347', pts: '+150',
        lines: ['SPRINGER UD AF VINDUET OG STIKKER AF.', 'MIAV! SLÅ DEN IGEN PÅ GADEN.'] },
      { sprite: 'win_tv', name: 'FJERNSYN', color: '#aedcf3', pts: '+200',
        lines: ['GIVER POINT, MEN OGSÅ STØD: LYN, RØG OG', 'LAMMET ET ØJEBLIK. KLATRER DU, FALDER DU!'] },
      { sprite: 'win_cake', name: 'LAGKAGE', color: '#ffb36b', pts: '+150',
        lines: ['GEMT BAG RUDEN. NAM!', '+25 ENERGI.'] },
    ],
  },
  {
    title: 'SPECIALBYGNINGER',
    rows: [
      { sprite: 'icon_hospital', name: 'HOSPITAL', color: '#ff8d8d', pts: '+750',
        lines: ['FØRSTEHJÆLPSKASSER I VINDUERNE:', '+30 ENERGI HVER (AHH!).'] },
      { sprite: 'icon_townhall', name: 'RÅDHUS', color: '#f0a070', pts: '+1500',
        lines: ['KLOKKETÅRN OG STJERNER I VINDUERNE.', 'STOR BONUS, NÅR DET VÆLTER.'] },
      { sprite: 'icon_bakery', name: 'BAGER', color: '#ffb36b', pts: '+750',
        lines: ['FYLDT MED MAD OG LAGKAGER.', 'GODT STED AT SPISE SIG STOR.'] },
    ],
  },
  {
    title: 'SPECIALBYGNINGER 2',
    rows: [
      { sprite: 'icon_hotel', name: 'HOTEL', color: '#ffd23f', pts: '+750',
        lines: ['MANGE GÆSTER - OGSÅ PÅ TOILETTET.'] },
      { sprite: 'icon_police', name: 'POLITISTATION', color: '#8fb8ff', pts: '+1000',
        lines: ['BETJENTE SKYDER FRA VINDUERNE, OG DER', 'KOMMER DOBBELT SÅ MANGE POLITIBILER.'] },
      { sprite: 'bld_b_window', name: 'HUSE I TO RÆKKER', color: '#ccd', pts: '',
        lines: ['DE BAGESTE HUSE ER HØJERE. SMADR DET', 'FORRESTE HUS FOR AT NÅ HELT IND BAGVED.'] },
      { sprite: 'bld_a_roof_l', name: 'FRI KANT', color: '#ccd', pts: '',
        lines: ['ER KANTEN PÅ ET BAGESTE HUS FRI, KAN DU', 'KLATRE OP AD DEN - ELLER HOPPE OP PÅ TAG.'] },
    ],
  },
  {
    title: 'BYFOLK',
    rows: [
      { sprite: 'civ_window', name: 'FOLK I VINDUER', color: '#ffd0a0', pts: '+200-300',
        lines: ['SMADR RUDEN OG TAG FAT. MONSTERET ÆDER,', 'TRAMPER ELLER SLÅR - DET ER TILFÆLDIGT.'] },
      { sprite: 'civ_walk', name: 'FOLK PÅ GADEN', color: '#ffd0a0', pts: '+200-300',
        lines: ['LØBER VÆK. SPARK, ÆD ELLER TRAMP.', 'ELLER HOP NED OVEN PÅ DEM: SPLAT!'] },
      { sprite: 'fx_text_pow', name: 'ÆD / TRAMP / SLÅ', color: '#ff6bd6', pts: '',
        lines: ['ÆD: +12 ENERGI, 200 P.  TRAMP: +6, 250 P.', 'SLÅ: +3 ENERGI, 300 P. (KUN TRAMP PÅ JORD)'] },
    ],
  },
  {
    title: 'KLATRING',
    rows: [
      { sprite: 'mon_grus_climb', name: 'KLATRE', color: '#ccd', pts: '',
        lines: ['GÅ HEN TIL ET HUS OG HOLD OP ELLER NED.', 'SLÅ: SLAG IND I MUREN (OP/NED + SLÅ).'] },
      { sprite: 'mon_grus_punch', name: 'SLÅ BAGUD', color: '#ccd', pts: '',
        lines: ['HOLD VÆK FRA MUREN OG SLÅ: SLAG LIGE', 'BAGUD. DU BLIVER HÆNGENDE PÅ MUREN.'] },
      { sprite: 'mon_grus_jump', name: 'HOP AF MUREN', color: '#ccd', pts: '',
        lines: ['OP + VÆK FRA MUREN, ELLER TRYK OP TO', 'GANGE. ELLER KLATR HELT NED.'] },
      { sprite: 'bld_a_roof_l', name: 'NED FRA ET TAG', color: '#ccd', pts: '',
        lines: ['GÅ UD OVER TAGKANTEN (ELLER TRYK NED VED', 'KANTEN): SÅ GRIBER DU MUREN OG KLATRER.'] },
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
