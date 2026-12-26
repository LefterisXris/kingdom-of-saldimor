"""Μετατρέπει τα αρχικά resources του Java παιχνιδιού σε ελαφριά web assets.

Χρήση:  python build_assets.py "<φάκελος Java project>" "<φάκελος εξόδου>"

- Εικόνες  -> WebP (lossy για μεγάλες αδιαφανείς, lossless για sprites/tiles)
- Ήχοι     -> OGG Vorbis και MP3 (μέσω ffmpeg)
- Χάρτες   -> levels.js (αποκωδικοποιημένα TMX)
"""
import base64
import gzip
import json
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

SRC = Path(sys.argv[1]) / "resources"
OUT = Path(sys.argv[2])
ASSETS = OUT / "assets"

LOSSY_DIRS = {"backgrounds", "books", "chapters", "levelsbg"}
MUSIC_PREFIXES = ("Level ", "Main_Menu", "creditsMusic", "readingMusic")


def convert_image(src: Path, dst: Path, lossy: bool):
    dst.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(src)
    if lossy:
        img.convert("RGB").save(dst, "WEBP", quality=80, method=6)
    else:
        img.convert("RGBA").save(dst, "WEBP", lossless=True, method=6)


def build_levels():
    levels = {}
    used_tilesets = set()
    for n in range(1, 6):
        root = ET.parse(SRC / "levels" / f"Level {n}.tmx").getroot()
        width, height = int(root.get("width")), int(root.get("height"))
        tilesets = []
        for ts in root.findall("tileset"):
            image = ts.find("image").get("source")
            used_tilesets.add(image)
            types = {}
            for tile in ts.findall("tile"):
                for prop in tile.iter("property"):
                    if prop.get("name") == "tileType":
                        types[tile.get("id")] = prop.get("value")
            tilesets.append({
                "firstgid": int(ts.get("firstgid")),
                "image": Path(image).stem,
                "types": types,
            })
        layers = []
        for layer in root.findall("layer"):
            raw = gzip.decompress(base64.b64decode(layer.find("data").text.strip()))
            gids = struct.unpack(f"<{width * height}I", raw)
            layers.append([g & 0x1FFFFFFF for g in gids])
        objects = []
        group = root.find("objectgroup")
        if group is not None:
            for obj in group.findall("object"):
                objects.append({"name": obj.get("name"),
                                "x": int(obj.get("x")), "y": int(obj.get("y"))})
        levels[n] = {"width": width, "height": height, "tilesets": tilesets,
                     "layers": layers, "objects": objects}
    (OUT / "levels.js").write_text(
        "window.LEVELS = " + json.dumps(levels, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    return used_tilesets


def main():
    used_tilesets = build_levels()
    sizes = {}
    for src in (SRC / "images").rglob("*"):
        if not src.is_file():
            continue
        folder = src.parent.name
        if folder == "tilesets" and src.name not in used_tilesets:
            continue
        dst = ASSETS / "images" / folder / (src.stem + ".webp")
        convert_image(src, dst, folder in LOSSY_DIRS)
        with Image.open(src) as im:
            sizes[f"{folder}/{src.stem}"] = im.size
    for src in (SRC / "sounds").iterdir():
        dst = ASSETS / "sounds" / (src.stem + ".ogg")
        dst.parent.mkdir(parents=True, exist_ok=True)
        quality = "2" if src.name.startswith(MUSIC_PREFIXES) else "4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
                        "-vn", "-c:a", "libvorbis", "-q:a", quality, str(dst)],
                       check=True)
        # MP3 για browsers χωρίς Ogg Vorbis (Safari σε iPhone/iPad).
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src),
                        "-vn", "-c:a", "libmp3lame", "-q:a", "6" if quality == "2" else "4",
                        str(dst.with_suffix(".mp3"))], check=True)
    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"OK: {total / 1e6:.1f} MB σε {OUT}")


if __name__ == "__main__":
    main()
