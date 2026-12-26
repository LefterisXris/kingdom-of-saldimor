# Kingdom Of Saldimor

HTML5 έκδοση του 2D platformer «Kingdom Of Saldimor» (αρχικά Java / Slick2D, 2014).
Canvas 2D και σκέτη JavaScript, χωρίς βιβλιοθήκες και χωρίς build.

**▶ Παίξε online: https://lefterisxris.github.io/kingdom-of-saldimor/**

Παίζει σε υπολογιστή, tablet και κινητό, με πληκτρολόγιο, χειριστήριο ή αφή.

| | |
|---|---|
| ![Κύριο μενού με επιλογή ήρωα](docs/screenshots/menu.jpg) | ![Μάχη στο δάσος του Oaktown](docs/screenshots/forest.jpg) |
| ![Το λιμάνι του Waterwick](docs/screenshots/harbour.jpg) | ![Η μονομαχία με τον βασιλιά Valador](docs/screenshots/boss.jpg) |
| ![Ο χάρτης των κεφαλαίων](docs/screenshots/map.jpg) | <img src="docs/screenshots/mobile.jpg" alt="Σε κινητό, με κουμπιά αφής" height="360"> |

## Παίξιμο

Online από το link παραπάνω, ή τοπικά ανοίγοντας το `index.html` σε browser (διπλό κλικ, δεν χρειάζεται server).

| Ενέργεια | Πληκτρολόγιο | Χειριστήριο |
|---|---|---|
| Κίνηση | ← → ή A D | αριστερός μοχλός / D-pad |
| Τρέξιμο | Shift | RB |
| Άλμα | ↑, W ή Space | A |
| Επίθεση | Z ή J | X |
| Σκύψιμο | ↓ ή S | Y |
| Δόρυ (σκυμμένος) | X ή K | B |
| Παύση | Esc | Start |
| Πλήρης οθόνη | F | — |

Τα πλήκτρα αλλάζουν από Options → Controls. Σε οθόνη αφής εμφανίζονται κουμπιά πάνω στο παιχνίδι.

## Κινητό και tablet

Σε οθόνη αφής τα κουμπιά εμφανίζονται στις άκρες της οθόνης: δίπλα στην εικόνα όταν το κινητό είναι
πλαγιαστά, κάτω από την εικόνα όταν είναι όρθιο. Το ⛶ ανοίγει πλήρη οθόνη (όπου υποστηρίζεται).

Για δοκιμή από κινητό στο ίδιο Wi-Fi: `python -m http.server 8000` μέσα στον φάκελο και άνοιγμα του
`http://<IP του υπολογιστή>:8000` στο κινητό.

## Μάχη

- Οι εχθροί περιπολούν και σε βλέπουν μόνο από μπροστά· σκυμμένος δεν φαίνεσαι από πίσω.
- Χτύπημα σε εχθρό που δεν σε έχει δει τον σκοτώνει αμέσως (backstab).
- Το δόρυ σκοτώνει αμέσως, αλλά είναι περιορισμένο (+1 κάθε 5 νίκες).
- Πριν χτυπήσει, ο εχθρός κοκκινίζει και δείχνει «!»: απομακρύνσου ή χτύπα πρώτος.

## Δομή

- `index.html`, `game.js` — το παιχνίδι
- `levels.js` — οι πίστες (παράγονται από τα αρχικά `.tmx` του Tiled)
- `assets/` — εικόνες (WebP) και ήχοι (OGG)
- `tools/make_hero_sheet.py` — φτιάχνει φύλλο sprites ήρωα από εικόνα 6×3 πόζες σε ματζέντα φόντο
  (οι πηγές στο `tools/sources/`). Νέος ήρωας δηλώνεται στο `HEROES` του `game.js`.
- `tools/build_assets.py` — ξαναπαράγει `assets/` και `levels.js` από το αρχικό Java project:
  `python tools/build_assets.py "<φάκελος Java project>" .` (θέλει Pillow και ffmpeg)
