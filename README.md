# Kingdom Of Saldimor

HTML5 έκδοση του 2D platformer «Kingdom Of Saldimor» (αρχικά Java / Slick2D, 2014).
Canvas 2D και σκέτη JavaScript, χωρίς βιβλιοθήκες και χωρίς build.

## Παίξιμο

Άνοιξε το `index.html` σε browser (διπλό κλικ, δεν χρειάζεται server).

| Ενέργεια | Πληκτρολόγιο | Χειριστήριο |
|---|---|---|
| Κίνηση | ← → | αριστερός μοχλός / D-pad |
| Τρέξιμο | Shift | RB |
| Άλμα | ↑ | A |
| Επίθεση | Z | X |
| Σκύψιμο | ↓ | Y |
| Stealth kill | ↓ + X | B (σκυμμένος) |
| Πλήρης οθόνη | F | — |
| Μενού | Esc | — |

## Δομή

- `index.html`, `game.js` — το παιχνίδι
- `levels.js` — οι πίστες (παράγονται από τα αρχικά `.tmx` του Tiled)
- `assets/` — εικόνες (WebP) και ήχοι (OGG)
- `tools/build_assets.py` — ξαναπαράγει `assets/` και `levels.js` από το αρχικό Java project:
  `python tools/build_assets.py "<φάκελος Java project>" .` (θέλει Pillow και ffmpeg)
