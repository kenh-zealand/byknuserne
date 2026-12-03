# BYKNUSERNE – fælles kontrakt

Originalt 3-spiller monster-smadre-spil i pixelart (inspireret af genren, IKKE en kopi af Rampage:
egne monstre, egne navne, egen grafik). Ren HTML5 Canvas + ES-moduler, ingen build, ingen eksterne libs.
Kører ved at åbne via en simpel webserver (`python3 -m http.server` i projektmappen).

## Overordnet
- Logisk opløsning: **384 x 216** px. Lærredet skaleres med heltal og `imageSmoothingEnabled = false`.
- Gaden (jorden) øverst ved **y = 196**. Alt under er fortov/gade.
- Fast skærm pr. by (ingen scrolling). Byen er klaret, når alle bygninger er væltet.
- Fast tidsskridt: `update()` kaldes 60 gange pr. sekund (dt = 1/60). Brug ikke rigtig tid i gameplay.
- Tegnankre: figurer tegnes med **bund-midte** i (x, y).
- Sprog i spillet: dansk.

## Monstre (originale)
| id      | navn  | beskrivelse                                         | hovedfarve |
|---------|-------|-----------------------------------------------------|------------|
| `grus`  | GRUS  | Kantet stengolem med glødende orange revner         | grå/orange |
| `slimo` | SLIMO | Grøn slim-blæksprutte med tre øjne og tentakelarme | grøn       |
| `volt`  | VOLT  | Lilla mekanisk krabbe-robot med lynantenne          | lilla/gul  |

Når et monsters energi rammer 0, **skrumper det** til en lille, sur "mini"-udgave, der tumler ud af skærmen.
Derefter genopstår det efter 3 sekunder, hvis spilleren har liv tilbage (3 liv pr. spiller).

## Styring (event.code)
| Spiller | Bevægelse        | Slå      | Hån (taunt) |
|---------|------------------|----------|-----------|
| 1       | KeyW/A/S/D       | KeyF     | KeyG      |
| 2       | KeyI/J/K/L       | KeyO     | KeyP      |
| 3       | Piletaster       | Numpad1 eller Period | Numpad2 eller Slash |
Hop: dobbelttryk op (inden for 20 frames) eller op + væk fra bygningen; tastaturet har ingen hop-tast.
På en mur: væk fra muren = kig bagud (man slipper ikke); væk + Slå = slag bagud; op + væk eller dobbelttryk op = hop af. Går man ud over en tagkant, griber man muren (attachClimb).
Hån: `tauntPressed` → world sætter `player.taunt = { lines, t }` (tekst fra js/taunts.js, højst 2 linjer á 20 tegn); main.js viser den i spillerens HUD-felt, som vokser nedad imens.
Monsterstyrker: `js/monsters.js` (`statsFor(id)` → walk/climb/jump/armor/fall/punchReady/drain + `traits` til monstervalget). world.js gemmer dem i `player.st`.
Byen: bygninger har `layer` (0 = forreste, 1 = bageste/højere række, delvist dækket – dækkede kanter kan ikke klatres, slag rammer forreste først) og evt. `special` (hospital/townhall/bakery/hotel/police, se `SPECIALS` i world.js) med `bonus` ved væltning.
Faldskade: fald over 64 px giver (fald − 64) × 0,3 skade (højst 35) × `st.fall`.
Gamepads: gamepad 0/1/2 → spiller 1/2/3 (d-pad/venstre stick, A = hop, Y = hån, X/B = slå).
Spiller tilslutter sig (også midt i spillet) ved at trykke **Slå**. Enter = start, Escape = pause.

---

## Modul: `js/sprites.js` (ansvar: GRAFIK-agenten)
All grafik er pixelart defineret i kode (strenge-arrays + palet) og renderes til offscreen canvases ved opstart.
```js
export function loadSprites(): Sprites   // synkron
// Sprites:
sprites.get(key: string): HTMLCanvasElement[]  // frames; ukendt key => [magenta 16x16 fallback], aldrig throw
sprites.draw(ctx, key, frameIndex, x, y, {flip=false, alpha=1}={})  // bund-midte anker, frameIndex wrapper (modulo)
sprites.size(key): {w, h}
export function drawText(ctx, text, x, y, {color='#fff', scale=1, align='left', shadow=true}={})  // 5x7 bitmapfont, A-Z, ÆØÅ, 0-9, .,:!?-+/%()' og mellemrum
export function textWidth(text, scale=1): number
```
### Sprite-keys (mindste sæt)
Monstre (ca. 32x32, kigger mod HØJRE; spejling via `flip`), for `id` i grus/slimo/volt:
- `mon_<id>_idle` (2), `mon_<id>_walk` (4), `mon_<id>_climb` (2), `mon_<id>_punch` (2),
  `mon_<id>_jump` (1), `mon_<id>_hurt` (1), `mon_<id>_eat` (2), `mon_<id>_mini` (2, ca. 12x12)
- Slag op/ned (`m.punchDir`), 2 frames hver (0 = optræk, 1 = slag), **32x40**:
  `mon_<id>_punch_up`, `mon_<id>_punch_down`, og under klatring `mon_<id>_punch_climb_up`, `mon_<id>_punch_climb_down`
  (armen slår langs muren foran monsteret). `*_up`: de ekstra 8 px er over hovedet, tegnes normalt (bund-midte = fødder).
  `*_down`: de ekstra 8 px er UNDER fødderne (næven) – world.js tegner dem ved `y + 8`.
- `portrait_<id>` (1, 24x24 til HUD/valgskærm)

Fjender og byfolk:
- `soldier_walk` (2), `soldier_shoot` (1) (~8x12)
- `tank` (2) (~28x14), `heli` (2, rotor) (~32x16)
- `bullet` (1, 2x2), `shell` (1, 4x4), `rocket` (1)
- `civ_window` (2, lille person der vinker i et vindue, ~8x10), `civ_walk` (2) (~6x10)

Ting:
- `item_food` (1) (frugtkurv/kage), `item_bomb` (1) (giver skade hvis spist), `item_star` (1) (bonus point), `item_battery` (1) (fuld energi)

Bygninger, tiles på 16x16, tre stilarter `a`, `b`, `c` (forskellige farver/vinduer):
- `bld_<s>_wall`, `bld_<s>_window`, `bld_<s>_window_lit`, `bld_<s>_window_broken`, `bld_<s>_hole` (smadret felt)
- `bld_<s>_roof_l`, `bld_<s>_roof_m`, `bld_<s>_roof_r`
- `bld_<s>_crack` (overlay med revner, tegnes oven på en tile)
- `rubble` (1, 48x12)

Effekter/baggrund:
- `fx_explosion` (5, 24x24), `fx_dust` (4, 16x16), `fx_hit` (2, 12x12), `fx_text_pow` (1)
- `bg_skyline` (1, 384x80 silhuet af fjerne bygninger), `ground` (1, 16x20 tile: fortov+asfalt)

## Modul: `js/world.js` (ansvar: GAMEPLAY-agenten)
```js
export function createWorld({ level: number, sprites, players: PlayerSlot[] }): World
// PlayerSlot: { slot: 0|1|2, monster: 'grus'|'slimo'|'volt', score: number, lives: number }

world.update(inputs: InputState[3])     // et fast trin på 1/60 s
world.draw(ctx)                         // tegner baggrund-skyline, bygninger, alt i verden (IKKE HUD)
world.addPlayer(slot, monster)          // spiller tilslutter sig midt i spillet
world.players: Array<null | {           // index = slot
  slot, monster, name, health /*0..100*/, score, lives, alive /*bool*/, active /*har stadig liv*/
}>
world.events: string[]                  // engine tømmer hver frame -> lydeffekter (se lydnavne)
world.isComplete(): boolean             // alle bygninger væltet (og evt. kort pause bagefter)
world.isGameOver(): boolean             // ingen aktive spillere med liv tilbage
world.cityName: string                  // fx "AARHUS", vælg ud fra level (danske byer)
```
Gameplay-krav: gå, hoppe, klatre op/ned langs bygningssider (hold op/ned ved en kant), slå vinduer/vægge
(sætter huller, fliser får skade), spise byfolk/mad i vinduer (+energi, +point), bomber (-energi),
bygning vælter med støv/rystelse når nok skade er gjort, soldater på gaden + i vinduer skyder,
kampvogne på gaden, helikoptere i luften (sværhedsgrad stiger med level), monstre kan slå hinanden (lille skade, sjov knockback),
energi tikker langsomt ned over tid (presser spillerne fremad). Point: vindue 50, bygning 500, fjende 100, menneske 200.

## Modul: `js/input.js`, `js/audio.js`, `js/main.js`, `index.html` (ansvar: MOTOR-agenten)
```js
// input.js
export function createInput(): { poll(): InputState[3] }
// InputState: { left, right, up, down, punch, jump,   // holdes nede
//               punchPressed, jumpPressed,             // kun true i den frame tasten blev trykket
//               startPressed, pausePressed }           // kun relevant for menuer (alle slots får samme værdi)

// audio.js – WebAudio-syntetiseret chiptune, ingen lydfiler
export function createAudio(): { unlock(), sfx(name), music(on: boolean), setMuted(b) }
// Lydnavne (world.events bruger præcis disse): punch, smash, crumble, collapse, eat, yuck, hurt,
//   shoot, explode, jump, land, join, shrink, levelup, gameover, select, star, splat, siren, scream, whistle, cannon, pistol, crunch, zap
```
main.js: skalering af canvas, fast-tidsskridts-løkke, tilstande: TITEL → MONSTERVALG (spillere trykker Slå for at
tilslutte og vælger monster med venstre/højre) → SPIL → BY KLARET (mellemskærm "DAG n – <BY>") → SPIL ... → GAME OVER (point).
HUD (øverst): op til 3 paneler med portræt, navn, energibjælke, point, liv. Inaktive slots viser "TRYK SLÅ".
Pause-overlay. Skærmrystelse: hvis `world.shake` (tal, pixels) > 0, forskyd tegningen tilfældigt.
Lyd låses op ved første tast.

## Regler for alle agenter
- Rør KUN dine egne filer. Hvis du har brug for noget fra et andet modul, så brug kontrakten og lav midlertidige stubs i din egen kode / testfil – ikke i deres filer.
- Ingen eksterne afhængigheder eller assets. Alt i ren JS.
- Kode skal kunne `node --check` (ES-moduler).
