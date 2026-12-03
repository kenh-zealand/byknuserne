# Byknuserne

Et monster-smadre-spil i pixelart for 1–3 spillere. Ren HTML5 Canvas og JavaScript. Der er ingen build-trin og ingen eksterne filer.

## Sådan starter du spillet

Spillet bruger ES-moduler og skal derfor hentes via en webserver. Det virker ikke, hvis du bare dobbeltklikker på `index.html`.

```sh
cd rampage
python3 -m http.server 8000
```

Åbn derefter <http://localhost:8000> i en browser.

Vil du også kunne spille over nettet, så start i stedet med `node server.js` (se [Spil over nettet](#spil-over-nettet)).

## Styring

| Spiller | Bevægelse   | Slå              | Hån              |
|---------|-------------|------------------|------------------|
| 1       | W A S D     | F                | G                |
| 2       | I J K L     | O                | P                |
| 3       | Piletaster  | Numpad 1 eller . | Numpad 2 eller / |

- **Hop**: tryk op to gange hurtigt, eller op + til siden for et skråt hop. Op alene ved en bygning klatrer.
- **Slå op/ned**: hold op eller ned, mens du slår.
- **Hån**: monsteret råber en tilfældig hån (50 forskellige), som står kort i spillerens felt i pointtavlen.

### Monstre

| Monster | Fordele | Svaghed |
|---------|---------|---------|
| GRUS    | 30% mindre skade, halv faldskade | langsom |
| SLIMO   | klatrer hurtigt, ingen faldskade | 15% mere skade |
| VOLT    | slår og løber hurtigere | mister energi hurtigere |

Får et monster fat i en person, æder, tramper eller slår det tilfældigt: at æde giver mest energi, at trampe eller slå giver flere point.

Falder man fra mere end ca. 64 px (fx ned fra et tag), giver det faldskade. Værdierne står i `js/monsters.js`.
- **Enter**: start / bekræft
- **Escape**: pause. I pausen kan man vælge **Fortsæt** eller **Afslut til menuen**.
- **M**: slå al lyd til og fra
- **N**: slå musikken til og fra
- **Gamepads**: gamepad 1–3 styrer spiller 1–3. Brug d-pad eller venstre stik til bevægelse, A til hop, Y til hån, X eller B til slå, Start til start og Back/Select til pause.

Klatring: Gå hen til en bygning, og hold op eller ned.
- På muren: **hold væk fra muren** for at kigge bagud, og **slå** for at slå lige bagud – du bliver hængende.
- **Ned fra muren**: hop af (op + væk fra muren, eller tryk op to gange) – eller klatr helt ned.
- **Ned fra et tag**: gå ud over tagkanten (eller tryk ned ved kanten), så griber du muren og kan klatre ned.

## Sådan spiller du

1. På titelskærmen vælger du **SPIL PÅ SAMME PC** med op/ned og trykker **Slå** eller **Enter**.
2. På monstervalget tilslutter hver spiller sig med **Slå**, vælger monster med **venstre/højre** og trykker **Slå** igen for at melde sig KLAR. **Ned** fortryder. To spillere må gerne vælge samme monster.
3. Væl alle bygninger i byen for at komme videre til næste dag og næste by. Point og liv føres med videre.
4. Nye spillere kan hoppe ind midt i spillet ved at trykke **Slå**.

## Spil over nettet

Man kan både spille på samme pc (op til 3 spillere på ét tastatur/gamepads) og over nettet.
Online-spil kræver, at spillet hentes fra den medfølgende server, `server.js` (Node 18 eller nyere, ingen npm-pakker):

```sh
cd rampage
node server.js            # port 8000 – eller fx PORT=9000 node server.js
```

Serveren skriver sine adresser ud, f.eks. `http://192.168.1.20:8000`.

1. **Værten** åbner spillet og vælger **OPRET ONLINE SPIL**. Skærmen viser en rumkode på 4 bogstaver.
2. **Gæsterne** åbner samme adresse i deres egen browser, vælger **DELTAG I ONLINE SPIL** og skriver koden.
   Gæster styrer med **WASD** eller **piletasterne**, **F** slår, **G** håner, og to hurtige tryk op hopper. En gamepad virker også.
3. Værten trykker **Enter**. Nu vælger alle deres monster, og spillet går i gang.

Der kan være op til 2 online-gæster. Værten kan selv have flere lokale spillere på de pladser, der er ledige.
Gæster kan også hoppe ind midt i spillet ved at trykke **Slå**.

**På samme netværk (LAN):** Gæsterne bruger pc'ens IP-adresse, f.eks. `http://192.168.1.20:8000`, ikke `localhost`.
Måske skal porten åbnes i pc'ens firewall.

**Over internettet** er der to muligheder:

- **Port-forwarding:** Videresend TCP-porten (8000) i routeren til pc'en, og giv gæsterne `http://<din-offentlige-ip>:8000`.
- **En tunnel** (nemmest, kræver ingen opsætning i routeren), f.eks. med Cloudflare:

  ```sh
  cloudflared tunnel --url http://localhost:8000
  ```

  Den udskriver en `https://….trycloudflare.com`-adresse, som alle (også værten) kan bruge. WebSocket-forbindelsen
  går automatisk over `wss://`, når siden er åbnet via https.

Sådan virker det: Værtens browser kører hele spillet. Gæsterne sender kun deres tastetryk, og værten sender en
komprimeret tegneliste tilbage ca. 30 gange i sekundet (typisk 25–45 KB/s pr. gæst). Lyd og musik følger med.
Værtens fane skal blive i forgrunden, ellers sætter browseren spillet på pause for alle.
Hvis forbindelsen ryger, vises en fejl, og man kommer tilbage til titelskærmen.

Åbnes spillet uden `server.js` (f.eks. med `python3 -m http.server`), virker spil på samme pc som før. Online-punkterne
viser så bare "KRÆVER SERVER.JS".

## Debug-parametre

Man kan springe direkte til en bestemt tilstand via URL'en, f.eks. `http://localhost:8000/?state=game&p=grus,slimo&level=2`.

| Parameter | Betydning |
|-----------|-----------|
| `state=title\|select\|city\|game\|pause\|gameover` | Start i den valgte tilstand |
| `p=grus,slimo,volt` | Monstre for spiller 1–3. Lad en plads stå tom, hvis den spiller ikke skal være med, f.eks. `p=,volt`. |
| `level=N` | Start på dag N (virker også i online-spil) |
| `mute=1` | Start uden lyd |
| `debug=1` | Vis tilstand og FPS |
| `join=ABCD` | Udfyld rumkoden på skærmen "Deltag i online spil" |

## Lyd og grafik fra ASSETMCP

Lydeffekterne (`assets/sfx/`) og skyerne (`assets/img/clouds.png`) er frie CC0-assets, hentet med ASSETMCP fra
OpenGameArt. Originalerne ligger i det fælles bibliotek `~/game-assets`. Se `CREDITS.md` og `ASSET_MANIFEST.json`.

- Kan en lydfil ikke indlæses, bruger spillet automatisk sine egne syntetiske lyde.
- `?synth=1` i adressen tvinger de syntetiske lyde, så du kan sammenligne.
- Vil du bytte en lyd ud, så læg en ny `.ogg` med samme navn i `assets/sfx/`.

## Fjender og bonusser

Titelmenuen har en oversigt over alle fjender, bonusser og pointregler (*FJENDER OG BONUSSER*), fordelt på flere sider.
Teksten står i `js/guide.js` – ret den, hvis reglerne i `js/world.js` ændres.

## Byen

Hver by har en forreste række huse i forskellige højder og en bageste række med højere huse, der delvist står bag dem.
Slag rammer altid det forreste hus; en fri kant på et bagerste hus kan man klatre op ad. 1-2 huse pr. by er
**specialbygninger** (hospital, rådhus, bager, hotel, politistation) med eget skilt, egne vinduesbeboere og større bonus.
Det hele står i `buildCity`/`SPECIALS` i `js/world.js`.

## Highscores

Kommer man på top 10 efter GAME OVER, skriver man sit navn. Med tastatur skriver man bare og trykker Enter;
med gamepad (og som online-gæst) skifter op/ned bogstav, højre tilføjer et nyt, venstre sletter, og Slå gemmer.
Listen kan også ses fra titelmenuen (*HIGHSCORES*).

- På keha.dk er listen fælles for alle spillere og ligger i Cloudflare-workerens Durable Object (`/highscores`).
- Med `node server.js` gemmes den i `highscores.json` i projektmappen.
- Uden server (fx `python3 -m http.server`) gemmes den kun i browseren.

Reglerne (navnetegn, top 10, gyldige scorer) står ét sted: `js/hsrules.js`.

## Versioner

Spillets versionsnummer står i `js/version.js` og vises øverst til højre på titelskærmen.
Hvad der er ændret i hver version, står i **CHANGELOG.md**. Hver version har et git-tag (`v1.0.0` osv.),
så du altid kan se eller vende tilbage til en bestemt version med `git checkout v1.0.0`.

### Ny version

1. Vælg det nye nummer (`MAJOR.MINOR.PATCH`): nye funktioner hæver MINOR (1.0.0 → 1.1.0), fejlrettelser hæver PATCH (1.1.0 → 1.1.1).
2. Ret `VERSION` i `js/version.js`.
3. Skriv en ny sektion øverst i `CHANGELOG.md` med dato og ændringerne under *Tilføjet*, *Ændret* og *Rettet*.
4. Commit og tag:
   ```
   git add -A && git commit -m "Version 1.1.0"
   git tag -a v1.1.0 -m "Version 1.1.0"
   ```
5. Læg den online: `npx wrangler deploy`. Opdatér gerne versionsloggen på keha.dk/byknuserne.
