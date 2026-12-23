"""Maschere di collisione degli sprite, dai PNG originali (non dall'atlas).

Per ogni sprite: tipo di maschera (colkind: 0 precisa, 1 rettangolo,
2 ellisse, 3 rombo) e bbox in coordinate dello sprite. Per le maschere
precise anche la bitmap, alla risoluzione ORIGINALE anche se la texture e'
scalata (il terreno e' a 0,5 nell'atlas, la collisione resta esatta).

Regola GMS 1.x [I]: un pixel e' pieno se alpha > coltolerance; con
"maschere separate" (sepmasks) ogni frame ha la sua, altrimenti si usa
l'unione di tutti i frame. bboxmode 0 (automatico) = rettangolo dei pixel
pieni; 1 = immagine intera; 2 = manuale (i valori del GMX).

Controllo: per bboxmode 0 il bbox salvato nel GMX deve coincidere con quello
ricalcolato qui; le differenze vengono stampate.

Formato bitmap: righe del bbox codificate come intervalli pieni
[[inizio, fine), ...] per riga (RLE), in coordinate dello sprite.

[§8.13] Per gli sprite del fiume (fiume*) anche dove c'e' acqua: lo
sprite contiene anche la roccia della montagna, quindi la maschera non
basta. Celle da WATER_CELL px; una cella e' acqua se almeno il 60% dei suoi
pixel opachi e' verde-azzurro ((g+b)/2 - r > 8, la roccia e' grigia).
Bit per cella, riga per riga, in base64 ("water": {cell, w, h, bits}).
Serve agli anelli della pioggia sul fiume (effects.js).

Scrive game/assets/masks.json (non versionato).
Uso:  python3 tools/06_masks.py
"""
import base64
import json
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _paths import DATA_DIR, GMX_DIR, REPO_DIR, need  # noqa: E402
import nuovi  # noqa: E402

OUT = os.path.join(REPO_DIR, "game", "assets", "masks.json")

# [§9.116, decisione dell'autore] sprite con la maschera a ellisse
# dell'originale molto piu' larga del disegno, che diventano precise (dai
# pixel, con la coltolerance del GMX, bbox dei pixel pieni): montagna1 (la
# montagna del livello 2 che chiudeva quasi tutta la miniera a 2166, 449)
PRECISE = {"montagna1"}
# [§9.310] gli sprite tolti dal set (come tools/05_atlas.py): niente maschera
RETIRED_SPRITES = {"montagna%d" % n for n in range(1, 11)} | {"fiume1", "fiume2", "fiume3", "fiume4", "fiume_2_1", "fiume2_2", "fiume2_3"}


def solid(img, tol):
    a = img.convert("RGBA").getchannel("A")
    return a.point(lambda v: 255 if v > tol else 0)


def rle(mask, bbox):
    l, t, r, b = bbox
    w = r - l + 1
    px = mask.crop((l, t, r + 1, b + 1)).tobytes()
    rows = []
    for y in range(b - t + 1):
        row, runs, x = px[y * w:(y + 1) * w], [], 0
        while x < w:
            if row[x]:
                s = x
                while x < w and row[x]:
                    x += 1
                runs += [s + l, x + l]
            else:
                x += 1
        rows.append(runs)
    return rows


WATER_CELL = 8


def water_cells(img):
    im = img.convert("RGBA")
    W, H = im.size
    cw, ch = (W + WATER_CELL - 1) // WATER_CELL, (H + WATER_CELL - 1) // WATER_CELL
    px = im.load()
    bits = bytearray((cw * ch + 7) // 8)
    n = 0
    for cy in range(ch):
        for cx in range(cw):
            wet = tot = 0
            for y in range(cy * WATER_CELL, min(H, (cy + 1) * WATER_CELL)):
                for x in range(cx * WATER_CELL, min(W, (cx + 1) * WATER_CELL)):
                    r, g, b, a = px[x, y]
                    if a > 200:
                        tot += 1
                        if (g + b) / 2 - r > 8:
                            wet += 1
            if tot and wet >= 0.6 * WATER_CELL * WATER_CELL:
                k = cy * cw + cx
                bits[k >> 3] |= 1 << (k & 7)
                n += 1
    return {"cell": WATER_CELL, "w": cw, "h": ch, "bits": base64.b64encode(bytes(bits)).decode()}, n


def main():
    need(os.path.join(DATA_DIR, "sprites.json"), "data/sprites.json (lancia 02_extract.py)")
    sprites = json.load(open(os.path.join(DATA_DIR, "sprites.json"), encoding="utf-8"))
    out, mismatches = {}, []
    for s in sprites:
        if s["name"] in RETIRED_SPRITES:
            continue
        frames = [Image.open(os.path.join(GMX_DIR, "sprites", "images", f)) for f in s["frames"]]
        masks = [solid(f, s["coltolerance"]) for f in frames]
        if not s["sepmasks"] and len(masks) > 1:
            u = masks[0]
            for m in masks[1:]:
                u = Image.composite(m, u, m)
            masks = [u]
        auto = None
        for m in masks:
            bb = m.getbbox()
            if bb:
                auto = bb if auto is None else (min(auto[0], bb[0]), min(auto[1], bb[1]),
                                                max(auto[2], bb[2]), max(auto[3], bb[3]))
        auto = [auto[0], auto[1], auto[2] - 1, auto[3] - 1] if auto else [0, 0, 0, 0]
        colkind = 0 if s["name"] in PRECISE else s["colkind"]
        if s["name"] in PRECISE:
            bbox = auto
        elif s["bboxmode"] == 0:
            if auto != s["bbox"]:
                mismatches.append((s["name"], s["bbox"], auto))
            bbox = s["bbox"]  # quello del GMX fa fede: e' cio' che usava il gioco
        elif s["bboxmode"] == 1:
            bbox = [0, 0, s["width"] - 1, s["height"] - 1]
        else:
            bbox = s["bbox"]
        e = {"kind": colkind, "bbox": bbox, "origin": [s["origin_x"], s["origin_y"]],
             "size": [s["width"], s["height"]]}
        if colkind == 0:
            e["sepmasks"] = s["sepmasks"]
            e["frames"] = [rle(m, bbox) for m in masks]
        if s["name"].startswith("fiume"):
            e["water"], n = water_cells(frames[0])
            print("acqua: %s, %d celle da %d px" % (s["name"], n, WATER_CELL))
        out[s["name"]] = e
    # [§9.10] le maschere degli sprite nuovi (nuovi/sprites/<sprite>_mask.png):
    # precise, bbox dei pixel pieni
    # [§9.40] anche dall'alpha, da un poligono, coi buchi (tools/nuovi.py), e
    # le celle d'acqua del fiume del livello 4
    raw = nuovi.load()["sprites"]
    for name, d in nuovi.sprites().items():
        m = d["mask"]
        if m is None or raw.get(name, {}).get("maschera_di"):  # (§9.369: la maschera di un altro)
            continue
        bb = m.getbbox()
        bbox = [bb[0], bb[1], bb[2] - 1, bb[3] - 1]
        out[name] = {"kind": 0, "bbox": bbox, "origin": d["origin"], "size": list(m.size),
                     "sepmasks": False, "frames": [rle(m, bbox)]}
        if d["acqua"]:
            out[name]["water"], n = water_cells(d["image"])
            print("acqua: %s, %d celle da %d px" % (name, n, WATER_CELL))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"version": 1, "sprites": out}, f, separators=(",", ":"))
    prec = sum(1 for e in out.values() if e["kind"] == 0)
    print("maschere: %d sprite, %d precise; masks.json %.1f MB"
          % (len(out), prec, os.path.getsize(OUT) / 1e6))
    print("bbox automatici diversi dal GMX: %d" % len(mismatches))
    for m in mismatches[:15]:
        print("  %s  gmx=%s  ricalcolato=%s" % m)


if __name__ == "__main__":
    main()
