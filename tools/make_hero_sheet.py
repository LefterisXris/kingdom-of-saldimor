"""Φτιάχνει φύλλο sprites ήρωα (6x3 κελιά των 96px) από εικόνα 6x3 πόζες σε ματζέντα φόντο.

Χρήση:  python make_hero_sheet.py <εικόνα πηγής> <έξοδος.webp> [ύψος σε px, προεπιλογή 76] [πλέγμα, π.χ. 4x1] [κελί σε px]

Με άλλο πλέγμα (π.χ. 4x1 για τις πόζες BRO: guard, roar, punch, flex) το ύψος αφορά την ψηλότερη πόζα.

Σειρά 1: idle x3, σκύψιμο, άλμα, πτώση
Σειρά 2: περπάτημα x5, επίθεση με σπαθί
Σειρά 3: τρέξιμο x4, δόρυ, ηττημένος
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

COLS, ROWS, CELL = 6, 3, 96


def key_magenta(img):
    """Αφαιρεί το ματζέντα φόντο και το ματζέντα «χρώμα» από τις άκρες."""
    rgb = np.asarray(img.convert("RGB")).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    magenta = np.minimum(r, b) - g
    alpha = np.clip(1 - (magenta - 40) / 80, 0, 1)
    spill = magenta > 10
    b = np.where(spill, np.minimum(b, g + 15), b)
    r = np.where(spill & (alpha < 1), np.minimum(r, g + 60), r)
    out = np.dstack([r, g, b, alpha * 255]).astype(np.uint8)
    rgba = Image.fromarray(out, "RGBA")
    a = rgba.getchannel("A").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    rgba.putalpha(a)
    return rgba


def main():
    src, dst = sys.argv[1], sys.argv[2]
    height = float(sys.argv[3]) if len(sys.argv) > 3 else 76
    COLS, ROWS = (int(v) for v in sys.argv[4].lower().split("x")) if len(sys.argv) > 4 else (6, 3)
    CELL = int(sys.argv[5]) if len(sys.argv) > 5 else 96
    BASELINE = CELL - 5      # y των ποδιών μέσα στο κελί (όπως στον Elmar)
    CENTER_X = CELL // 2     # x του κέντρου βάρους του σώματος
    hero_layout = (COLS, ROWS) == (6, 3)
    keyed = key_magenta(Image.open(src))
    cw, ch = keyed.width / COLS, keyed.height / ROWS
    cells = []
    for row in range(ROWS):
        for col in range(COLS):
            cell = keyed.crop((round(col * cw), round(row * ch), round((col + 1) * cw), round((row + 1) * ch)))
            solid = cell.getchannel("A").point(lambda v: 255 if v > 128 else 0)
            cells.append(cell.crop(solid.getbbox()))
    scale = height / max(c.height for c in (cells[:3] if hero_layout else cells))   # τα idle ορίζουν το ύψος του ήρωα
    sheet = Image.new("RGBA", (COLS * CELL, ROWS * CELL), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        w, h = max(1, round(cell.width * scale)), max(1, round(cell.height * scale))
        small = cell.convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
        alpha = np.asarray(small.getchannel("A")).astype(np.float32)
        centroid = (alpha.sum(axis=0) * np.arange(w)).sum() / max(1, alpha.sum())
        x = min(max(round(CENTER_X - centroid), 0), CELL - w)
        y = BASELINE - h
        sheet.alpha_composite(small, ((i % COLS) * CELL + x, (i // COLS) * CELL + max(0, y)))
    sheet.save(dst, "WEBP", lossless=True, method=6)
    print(f"OK: {dst} (κλίμακα {scale:.3f})")


if __name__ == "__main__":
    main()
