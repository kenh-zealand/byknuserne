# Versionslog – Byknuserne

Alle væsentlige ændringer i spillet skrives her. Nyeste version øverst.

Versionsnumre følger [semantisk versionering](https://semver.org/lang/da/), `MAJOR.MINOR.PATCH`:
- **MAJOR** – store ændringer, der ændrer spillet grundlæggende, eller som gør gamle og nye versioner ude af stand til at spille online sammen.
- **MINOR** – nye funktioner (nye monstre, baner, taster, skærme).
- **PATCH** – fejlrettelser og små justeringer.

Hver version har et git-tag (`v1.0.0` osv.). Sådan laver du en ny version: se *Ny version* nederst i README.md.

## 1.11.0 – 2026-12-03

### Tilføjet
- **Slag bagud fra muren**: hold væk fra muren og slå – så slår monsteret lige bagud (fx helikoptere, andre monstre eller huset bagved) og bliver hængende på muren.
- **Ned fra et tag**: går man ud over tagkanten, griber man fat i muren og kan klatre ned i stedet for at falde (og tage faldskade). Ned-tasten ved kanten virker også (lidt bredere end før).
- Ny side i *FJENDER OG BONUSSER*: **KLATRING**.

### Ændret
- **Man slipper ikke længere muren** ved at trykke væk fra den. Man kommer ned ved at **hoppe** (op + væk fra muren, dobbelttryk op eller hop-knappen på gamepad) – eller ved at klatre helt ned.

## 1.10.1 – 2026-12-03

### Ændret
- **GRUS** har fået en ny, egen tegnet arm til slag op og ned (også under klatring): kort og kraftig med tyk underarm og stor stenknytnæve – før var det sidearmen drejet lodret og strakt ud, så den lignede en lang, tynd stang. Når GRUS spiser, er armen nu bøjet op til munden i stedet for at række helt ned til jorden.
- **VOLT** har fået en ny lodret robotarm til slag op og ned: kortere, leddelt stempel med gul bolt og åben klo (før en lang, tynd stang med en ske-formet klo).
- SLIMO er tjekket og uændret – tentaklerne er bøjelige og ser naturlige ud.

## 1.10.0 – 2026-12-03

### Tilføjet
- **Gnask!** – mad og lagkager i vinduerne lyder nu som et rigtigt gnask, når man spiser dem (3 varianter, CC0 "7 Eating Crunches" fra OpenGameArt).
- **Stød fra fjernsynet**: monsteret blinker, og lyn knitrer rundt om det; røgen vælter ud af det smadrede fjernsyn, og der lyder en elektrisk brummen. Man er **lammet** et øjeblik (kan hverken gå eller slå), og **klatrer man, slipper man muren og falder ned** (AUV!).

### Rettet
- Klatrer man på et hus, rammer et slag ind mod muren nu altid det hus, man hænger på – før kunne det ramme et hus i den bageste række lige bagved.

## 1.9.1 – 2026-12-03

### Rettet
- **Soldater og betjente på gaden** forsvandt bare, når man slog dem – kun almindelige byfolk blev sparket, ædt eller trampet. Nu får alle på gaden samme behandling: **spark 40%, æd 35%, tramp 25%**. Sparkede soldater og betjente lander og løber væk (uden at skyde), og mast ligger de fladt på fortovet.
- Et slag rammer nu kun én person på gaden ad gangen, så man kan se, hvad der sker.

## 1.9.0 – 2026-12-03

### Tilføjet
- **Ny eksplosion** (CC0 pixel-art fra OpenGameArt): et stort brag med ildkugle og røg, der langsomt driver væk – bruges ved dynamit, kampvognsgranater, raketter, helikoptere og politibiler.
- **Nye lyde** fra retro-lydsamlingen (CC0):
  - **Skrig**, når folk bliver ædt, trampet, sparket eller slået (4 varianter).
  - Rigtig **politisirene**, der hyler op og ned.
  - **Fløjt**, når dynamitten flyver gennem luften.
  - **Kanonbrag**, når kampvognene skyder.
  - **Pistolskud** for betjente (lettere end soldaternes gevær).
  - Fire forskellige **eksplosionslyde**, så det ikke lyder ens hver gang.

## 1.8.1 – 2026-12-03

### Ændret
- Folk på gaden: **spark 40%, æd 35%, tramp 25%** (før: spark 40%, tramp 40%, æd 20%).
- Man kan nu **se**, hvad der sker med personen:
  - **Æd**: personen spræller i monsterets mund, før den forsvinder (GUFF!/NAM!/SLURP!).
  - **Tramp**: personen står og spræller under foden, til den bliver mast – og ligger så fladt på fortovet et stykke tid. Det gælder også, når man hopper ned på folk.
  - **Spark**: personen flyver i en højere og langsommere bue, så den ikke bare forsvinder ud af billedet.
- Point og tekster for folk på gaden vises over monsterets hoved i stedet for oven i personen.

## 1.8.0 – 2026-12-03

### Tilføjet
- **Dynamitsoldater**: ca. hver tredje soldat på gaden har dynamit i stedet for gevær. Dynamitten kastes i en høj bue med gnistrende lunte og springer ved jorden eller ved et monster (BOM!, 7 skade). De kaster sjældnere, end andre soldater skyder.

### Ændret
- **Politiet skyder halvt så tit** – både betjente på gaden og i politistationens vinduer.

## 1.7.0 – 2026-12-03

### Tilføjet
- **Huse i to rækker**: bag de forreste huse står en række **højere huse** (op til 10 etager), der delvist er skjult. Man skal smadre det forreste hus for at komme helt ind til huset bagved – slag rammer altid det forreste hus først, og skjulte soldater i den bageste række skyder ikke. En **fri kant** på et bagerste hus kan man klatre op ad, og man kan hoppe op på taget.
- **Forskellige højder**: de forreste huse er 3-7 etager, de bagerste rager mindst 2 etager op over dem.
- **Specialbygninger** (1-2 pr. by) med skilt på taget og større bonus, når de vælter:
  - **HOSPITAL** – førstehjælpskasser i vinduerne (+30 energi). +750.
  - **RÅDHUS** – klokketårn og stjerner. +1500.
  - **BAGER** – stribet markise, masser af mad og lagkager. +750.
  - **HOTEL** – mange gæster, også på toilettet. +750.
  - **POLITISTATION** – betjente skyder fra vinduerne, og der kommer dobbelt så mange politibiler. +1000.
- To nye sider i *FJENDER OG BONUSSER* om specialbygninger og husrækkerne.

## 1.6.1 – 2026-12-03

### Ændret
- Folk **på gaden** bliver nu oftest **sparket** (SPARK! – de flyver langt hen ad gaden) eller **trampet**: spark 40%, tramp 40%, æd 20%. Folk i vinduerne er uændrede (æd, tramp eller slå lige ofte).

## 1.6.0 – 2026-12-03

### Tilføjet
- **SPLAT!** når man hopper eller falder ned oven på folk, soldater eller betjente på gaden (med splat-lyd). Folk inde i bygningerne rammes ikke, og katte springer væk i sidste øjeblik.

### Ændret
- Armen i **slaget opad** er gjort 4-5 px kortere, så den ikke ser for lang ud over hovedet (rækkevidden er den samme).

## 1.5.0 – 2026-12-03

### Tilføjet
- **Politi** fra dag 1: **politibiler** kører ind med sirene, sætter to **betjente** af og kører igen (tåler 2 slag, +200). Betjente skyder med pistol – sjældnere og svagere end soldater (+100).
- **Sjove ting i vinduerne**:
  - **En på toilettet** (UPS!) – som andre folk, men +200 ekstra point.
  - **Kat** – springer ud af vinduet og stikker af (MIAV!, +150). Kan slås igen på gaden.
  - **Fjernsyn** – +200 point, men giver et lille stød (BZZT!).
  - **Lagkage** – gemt bag ruden, +25 energi (NAM!).
- Siren-lyd og to nye sider i *FJENDER OG BONUSSER* (Politi og Sjove ting i vinduerne).

## 1.4.0 – 2026-12-03

### Tilføjet
- **FJENDER OG BONUSSER** i titelmenuen: en oversigt på fire sider (fjender, bonusser i vinduerne, byfolk, point og farer) med billeder, point og forklaring. Bla med venstre/højre.

### Ændret
- *LYD FRA*-skiltet vises kun på titelskærmen og under spillet, så det ikke dækker menuernes hjælpetekst.

## 1.3.2 – 2026-12-03

### Tilføjet
- **Splat-lyd**, når et monster tramper på en person (tre varianter, CC0 fra OpenGameArt – se CREDITS.md).

## 1.3.1 – 2026-12-03

### Ændret
- Når et monster tramper på en person, står der nu **SPLAT!** (før: TRAMP!).

## 1.3.0 – 2026-12-03

### Tilføjet
- **Highscore-liste med navne** (top 10). Kommer man på listen efter GAME OVER, skriver man sit navn (højst 10 tegn: A-Z, ÆØÅ, 0-9).
  - Tastatur: skriv navnet og tryk Enter.
  - Gamepad og online-gæster: op/ned skifter bogstav, højre tilføjer et bogstav, venstre sletter, Slå gemmer.
- Listen er **fælles for alle**, der spiller på keha.dk (gemt på serveren). Med `node server.js` gemmes den i `highscores.json`; uden server gemmes den i browseren.
- Nyt menupunkt **HIGHSCORES** på titelskærmen.

### Rettet
- M og N slår ikke længere lyd/musik til og fra, mens man skriver et navn eller en rumkode.
- *LYD FRA*-skiltet dækker ikke længere hjælpeteksten på titelskærmen.

## 1.2.0 – 2026-12-03

### Tilføjet
- Når et monster får fat i en person (i et vindue eller på gaden), gør det tilfældigt én af tre ting:
  - **Æder** personen: +12 energi, 200 point (som før).
  - **Tramper**: et lille hop og et brag med støv og rystelse – +6 energi, 250 point. Kun med fast grund under fødderne.
  - **Slår** personen op i luften (POW!): personen snurrer gennem luften, lander og løber væk – +3 energi, 300 point.

## 1.1.1 – 2026-12-03

### Rettet
- Når lyden er slået fra med **M**, står der nu **LYD FRA - TRYK M** nederst til venstre. Valget huskes i browseren, så før kunne lyden virke "forsvundet" uden forklaring.
- Titelskærmen nævner igen M-tasten.

## 1.1.0 – 2026-12-03

### Tilføjet
- **Faldskade**: falder eller hopper man ned fra mere end ca. 64 px (fx et tag), koster det energi – jo højere, jo mere (højst 35).
- **Hvert monster har sine egne styrker og en svaghed**, som står på monstervalget:
  - **GRUS**: tager 30% mindre skade og halv faldskade – men er langsom (går, klatrer og hopper lidt langsommere).
  - **SLIMO**: klatrer 45% hurtigere og tager ingen faldskade – men tager 15% mere skade.
  - **VOLT**: slår ca. 30% hurtigere og løber 10% hurtigere – men mister energi 25% hurtigere.

### Ændret
- Almindelige skud fra soldater og helikoptere giver **25% mere skade**.
- **Hån** vises nu kortvarigt i spillerens eget felt i pointtavlen under navn og point (feltet vokser lidt, mens hånen står der) i stedet for i en separat ramme.

## 1.0.0 – 2026-12-03

Første offentlige version på [keha.dk/byknuserne](https://keha.dk/byknuserne/).

### Tilføjet
- **Hån**: G / P / Numpad 2 (gamepad: Y) får monsteret til at råbe en af 50 tilfældige hån. Hånen vises i en ramme under pointtavlen, delt i tre felter med afsenderens portræt. Nogle hån nævner det nærmeste monster ved navn.
- **Versionsnummer** på titelskærmen og denne versionslog.

## 0.6.0 – 2026-12-03

### Tilføjet
- **Pausemenu** med *Fortsæt* og *Afslut til menuen*. En online-gæst forlader kun selv spillet; værten lukker rummet for alle.
- **Rumkoden** vises nederst til højre under hele online-spillet.

### Ændret
- Tastaturets hop-taster er fjernet: man hopper med **to hurtige tryk op** eller **op + til siden**. To tryk op under klatring hopper væk fra muren.
- Tiden mellem to tryk, der tæller som dobbelttryk, er øget fra ca. 0,23 til 0,33 sekunder.
- På monstervalget fortryder man med **Ned** (før: hop).

## 0.5.0 – 2026-12-03

### Tilføjet
- Spillet ligger online på **keha.dk/byknuserne** (Cloudflare Worker + Durable Object til online-rummene), så man kan spille over internettet uden egen server.

### Ændret
- Spillet fylder rammen ud, når der ikke er plads til 2× skalering (fx indlejret på keha.dk).
- Lobbyen viser *KEHA.DK/BYKNUSERNE* som adressen, venner skal bruge.

## 0.4.0 – 2026-12-03

### Tilføjet
- **Spil over nettet**: *Opret online spil* giver en rumkode på 4 bogstaver, og op til to gæster kan *Deltage* med koden. Værtens browser kører spillet; gæsterne sender deres taster og får billede og lyd tilbage.
- `server.js` – lille Node-server uden afhængigheder til lokalt netværk.

## 0.3.0 – 2026-12-03

### Tilføjet
- Grafik for **slag op og ned** til alle tre monstre, også mens de klatrer.

## 0.2.0 – 2026-12-03

### Ændret
- Højere hop (ca. 57 px i stedet for 40 px).
- Op-tasten hopper, når man ikke står ved en bygning; **op + til siden** giver et skråt hop, og **to hurtige tryk op** hopper altid.

## 0.1.0 – 2026-12-03

Første spilbare version.

### Tilføjet
- Tre originale monstre (GRUS, SLIMO, VOLT) for 1–3 spillere på samme tastatur eller med gamepads.
- Byer med bygninger, der kan smadres og vælte, fjender (soldater, kampvogne, helikoptere), mad, bomber og point.
- Pixelart lavet i kode, chiptune-musik, retro-lydeffekter og pixelskyer (CC0, se CREDITS.md).
