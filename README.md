# Byknuserne

Et monster-smadre-spil i pixelart for 1–3 spillere. Ren HTML5 Canvas og JavaScript. Der er ingen build-trin og ingen eksterne filer.

## Sådan starter du spillet

Spillet bruger ES-moduler og skal derfor hentes via en webserver. Det virker ikke, hvis du bare dobbeltklikker på `index.html`.

```sh
cd rampage
python3 -m http.server 8000
```

Åbn derefter <http://localhost:8000> i en browser.

## Styring

| Spiller | Bevægelse   | Slå              | Hop              |
|---------|-------------|------------------|------------------|
| 1       | W A S D     | F                | G                |
| 2       | I J K L     | O                | P                |
| 3       | Piletaster  | Numpad 1 eller . | Numpad 2 eller / |

- **Enter**: start / bekræft
- **Escape**: pause (Enter eller Escape fortsætter)
- **M**: slå al lyd til og fra
- **N**: slå musikken til og fra
- **Gamepads**: gamepad 1–3 styrer spiller 1–3. Brug d-pad eller venstre stik til bevægelse, A til hop, X eller B til slå, Start til start og Back/Select til pause.

Klatring: Gå hen til en bygning, og hold op eller ned.

## Sådan spiller du

1. På titelskærmen trykker du **Slå** eller **Enter**.
2. På monstervalget tilslutter hver spiller sig med **Slå**, vælger monster med **venstre/højre** og trykker **Slå** igen for at melde sig KLAR. **Hop** fortryder. To spillere må gerne vælge samme monster.
3. Væl alle bygninger i byen for at komme videre til næste dag og næste by. Point og liv føres med videre.
4. Nye spillere kan hoppe ind midt i spillet ved at trykke **Slå**.

## Debug-parametre

Man kan springe direkte til en bestemt tilstand via URL'en, f.eks. `http://localhost:8000/?state=game&p=grus,slimo&level=2`.

| Parameter | Betydning |
|-----------|-----------|
| `state=title\|select\|city\|game\|pause\|gameover` | Start i den valgte tilstand |
| `p=grus,slimo,volt` | Monstre for spiller 1–3. Lad en plads stå tom, hvis den spiller ikke skal være med, f.eks. `p=,volt`. |
| `level=N` | Start på dag N |
| `mute=1` | Start uden lyd |
| `debug=1` | Vis tilstand og FPS |

## Lyd og grafik fra ASSETMCP

Lydeffekterne (`assets/sfx/`) og skyerne (`assets/img/clouds.png`) er frie CC0-assets, hentet med ASSETMCP fra
OpenGameArt. Originalerne ligger i det fælles bibliotek `~/game-assets`. Se `CREDITS.md` og `ASSET_MANIFEST.json`.

- Kan en lydfil ikke indlæses, bruger spillet automatisk sine egne syntetiske lyde.
- `?synth=1` i adressen tvinger de syntetiske lyde, så du kan sammenligne.
- Vil du bytte en lyd ud, så læg en ny `.ogg` med samme navn i `assets/sfx/`.
