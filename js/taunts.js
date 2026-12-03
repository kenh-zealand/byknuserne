// taunts.js – 50 hån, som monstrene kan råbe i en taleboble (G / P / Numpad2 / gamepad Y).
// {X} erstattes med navnet på det nærmeste andet monster. Er der ingen andre monstre,
// bruges kun hån uden {X}.
// Kun tegn, som spillets bitmapfont kan: A-Z ÆØÅ 0-9 . , : ! ? - + / % ( ) ' og mellemrum.

export const TAUNTS = [
  'DU SLÅR SOM EN SVAMP!',
  'JEG HAR SET STØRRE DUER!',
  'ER DET ALT, DU KAN?',
  'MIN BEDSTEMOR KNUSER HURTIGERE!',
  'DU ER LANGSOMMERE END MANDAGSTRAFIK!',
  '{X}, DU LUGTER AF GAMMEL OST!',
  'KOM BARE AN, SMÅTING!',
  'JEG SPISER TAGE TIL MORGENMAD!',
  'DU KLATRER SOM EN SÆK KARTOFLER!',
  'HAR DU GLEMT DINE MUSKLER?',
  '{X} ER BANGE FOR DUER!',
  'DET VAR VIST EN FEJL, HVAD?',
  'JEG ER BYENS STØRSTE PROBLEM!',
  'DU SMADRER SOM EN SOMMERFUGL!',
  'SE OG LÆR, BEGYNDER!',
  'HAR DU TABT DIN SUT?',
  '{X} ER EN BRØDRISTER MED BEN!',
  'JEG ER HURTIGERE END DIN SKYGGE!',
  'DU ER IKKE ENGANG EN KAMPVOGN VÆRD!',
  'BRØØØL! (DET BETYDER: DU TABER)',
  'DIN SIDSTE BYGNING GRÆD AF GRIN!',
  'HUSE VÆLTER, NÅR JEG NYSER!',
  'KAN DU OVERHOVEDET STAVE SMADRE?',
  'JEG HAR SET FARLIGERE BUDDINGER!',
  '{X} SLÅR SOM EN VÅD AVIS!',
  'TAG EN LUR, BEDSTEFAR!',
  'DU ER BYENS MINDSTE MONSTER!',
  'HVOR ER DINE POINT HENNE?',
  'JEG KNUSER - DU KILDER!',
  'SELV SOLDATERNE GRINER AF DIG!',
  'PAS PÅ, HER KOMMER MESTEREN!',
  'DU ER LIGE SÅ FARLIG SOM EN KANIN!',
  'HAR DU MISTET DINE KLØER?',
  '{X}, GÅ HJEM OG SOV!',
  'MINE TÆER ER STÆRKERE END DIG!',
  'JEG SPISER DIG TIL DESSERT!',
  'DIT BRØL LYDER SOM EN MUS!',
  'OPS, VAR DET DIN BYGNING?',
  'FØRST I MÅL - IGEN!',
  'DU KAN IKKE ENGANG KNUSE EN KIKS!',
  'HELIKOPTERNE ER BEDRE END DIG!',
  'TRÆNGER DU TIL EN PAUSE?',
  'JEG ER STOR, DU ER STØV!',
  '{X} ER EN SØD LILLE HVALP!',
  'HAHA! FOR LANGSOM!',
  'SMADRER DU MED VILJE SÅ DÅRLIGT?',
  'SKAL JEG HJÆLPE DIG, {X}?',
  'DET HER ER MIN BY!',
  'JEG TAGER DIN STJERNE!',
  'PRØV IGEN NÆSTE ÅR!',
];

/** Del en tekst i linjer på højst maxChars tegn (ord-ombrydning). */
export function wrapTaunt(text, maxChars = 18) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= maxChars) line += ' ' + word;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}
