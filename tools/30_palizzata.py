"""[STUDIO.md §9.356] La palizzata di legno: dai disegni dell'autore
(nuovi/mura/palizzata/) gli sprite del gioco (nuovi/sprites/paliz_*.png), le
loro voci in nuovi/nuovi.json e la geometria misurata (game/src/palizgeo.js).

Sorgenti: otto fogli 1492x865 con la stessa camera di quelli delle mura di
pietra (tools/28_mura.py), coi pezzi tutti nello stesso posto:
  rossa.png, blu.png             la palizzata finita (le legature rosse o blu)
  rossa_c1..3.png, blu_c1..3.png  i tre stadi del cantiere
Ogni foglio ha 6 pezzi, uno per direzione (8, 30, 65 gradi sullo schermo,
in salita "p" e in discesa "m"): la palizzata e' uguale girata di 180
gradi, quindi niente facce; niente torrette e niente danni (come gli altri
edifici di legno).

Un pezzo e' un MODULO: N pali (16) a passo costante lungo l'asse (S px a
terra), lo stesso in tutte le direzioni. Il motore (cintadraw.js) lo ripete
lungo il tratto e lo taglia fra due pali; per farlo gli servono, per ogni
direzione, nella tela dello sprite:
  p0     il centro a terra del palo 0 (quello piu' in basso sullo schermo,
         l'estremo A del tratto), sullo schermo
  step   lo spostamento sullo schermo da un palo al successivo (verso B)
  r      il mezzo spessore della colonna di un palo sullo schermo (col bordo)
  apex   per ogni palo l'altezza della punta sopra il centro del piede (px
         sullo schermo): il taglio in B toglie le punte dei pali dietro
Le ombre come per le mura: i pixel del colore dell'ombra (69, 73, 55, alpha
fino a ~127) vanno nello sprite d'ombra (alpha raddoppiato), che sta nel
gruppo "ombre" dell'atlas.

Uscite (origine in alto a sinistra della tela, la stessa per tutte le
varianti di una direzione):
  paliz_<d>_rosso, paliz_<d>_blu               finita
  paliz_<d>_rosso_c1..3, paliz_<d>_blu_c1..3   i cantieri
  paliz_<d>_ombra, paliz_<d>_c1..3_ombra       le ombre (dal foglio rosso:
                                               le legature non fanno ombra)

    python3 tools/30_palizzata.py

Richiede numpy e scipy (si usa a mano, come 28_mura.py: la CI non lo esegue).
"""
import json
import math
import os
from collections import OrderedDict

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "nuovi", "mura", "palizzata")
DST = os.path.join(ROOT, "nuovi", "sprites")
NUOVI = os.path.join(ROOT, "nuovi", "nuovi.json")
GEO = os.path.join(ROOT, "game", "src", "palizgeo.js")

K = 1 / math.sqrt(3)
SHADOW_RGB = np.array([69, 73, 55])
N = 16                 # pali per modulo (contati sui pezzi a 8 gradi)
MARGIN = 4             # px di tela attorno a tutte le varianti
STAGES = ["", "_c1", "_c2", "_c3"]
SIDES = {"rosso": "rossa", "blu": "blu"}


def load(p):
    return np.asarray(Image.open(p).convert("RGBA")).astype(float)


def shadow_mask(a):
    rgb, al = a[..., :3], a[..., 3]
    return (al > 0) & (al <= 200) & (np.linalg.norm(rgb - SHADOW_RGB, axis=2) < 45)


def body(a):
    return (a[..., 3] > 200) & ~shadow_mask(a)


def split_shadow(a):
    sh = shadow_mask(a)
    obj = a.copy()
    obj[sh] = 0
    shadow = np.zeros_like(a)
    shadow[..., :3] = SHADOW_RGB
    shadow[..., 3] = np.where(sh, np.clip(a[..., 3] * 2, 0, 255), 0)
    return obj, shadow


def save(a, name):
    Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8), "RGBA").save(os.path.join(DST, name + ".png"))


def sheet(side, stage):
    return load(os.path.join(SRC, "%s%s.png" % (SIDES[side], stage)))


def regions(a):
    """le zone dei 6 pezzi nel foglio della palizzata finita (corpo e ombra,
    allargate perche' prendano anche i cantieri, che stanno nello stesso
    posto): {etichetta: maschera}"""
    full = a[..., 3] > 30
    lab, n = ndimage.label(ndimage.binary_dilation(full, iterations=8))
    out = {}
    for j in range(1, n + 1):
        m = lab == j
        if (m & body(a)).sum() > 1000:
            out[j] = ndimage.binary_dilation(m, iterations=10)
    assert len(out) == 6, len(out)
    return out


def foot_line(b):
    """la retta del piede (y = p0 x + p1) dal profilo dei pixel piu' in basso"""
    xs = np.nonzero(b.any(axis=0))[0]
    yb = np.array([np.nonzero(b[:, x])[0].max() for x in xs], float)
    w = len(xs)
    s = slice(int(w * 0.25), int(w * 0.75)) if w > 40 else slice(0, w)
    p = np.polyfit(xs[s], yb[s], 1)
    for _ in range(3):
        keep = np.abs(yb - np.polyval(p, xs)) < 2.5
        p = np.polyfit(xs[keep], yb[keep], 1)
    return p


def name_of(slope):
    ang = -math.degrees(math.atan(slope))  # positivo: sale verso destra
    a = abs(ang)
    return ("p" if ang > 0 else "m") + ("8" if a < 20 else "30" if a < 50 else "65"), ang


def ground_theta(slope):
    """l'angolo a terra (gradi, positivo in salita) di una retta di pendenza
    `slope` sullo schermo"""
    return math.degrees(math.atan(math.tan(math.atan(-slope)) / K))


def tip_score(top, cxs):
    """quanto le colonne cxs cadono sulle punte (il profilo in alto e' piu'
    alto li' che a 2 px di lato)"""
    s = 0.0
    for cx in cxs:
        x = int(round(cx))
        if x - 2 < 0 or x + 2 >= len(top):
            return -1e9
        s += top[x - 2] + top[x + 2] - 2 * top[x]
    return s


def measure(b, name, S):
    """i pali di un pezzo finito (b: i pixel pieni nella tela): p0, step,
    apex. Il palo 0 e' quello piu' in basso (a sinistra in salita, a destra
    in discesa). Il passo S (a terra) e' lo stesso per tutti; le colonne dei
    pali sono quelle che cadono meglio sulle punte (il profilo dei pixel piu'
    in alto), cercando il palo 0 vicino al bordo del disegno."""
    rising = name[0] == "p"
    xs = np.nonzero(b.any(axis=0))[0]
    p = foot_line(b)
    th = math.radians(ground_theta(p[0]))
    d = np.array([math.cos(th), -math.sin(th)])        # a terra, verso destra (in salita: verso B)
    if not rising:
        d = -d                                          # in discesa B sta a sinistra
    step = np.array([d[0], d[1] * K]) * S
    top = np.array([np.nonzero(b[:, x])[0].min() if b[:, x].any() else 10 ** 4 for x in range(b.shape[1])], float)
    # il palo 0 sta tutto davanti: la sua colonna e' il bordo del disegno.
    # Dal bordo al centro del palo: COL_L px a sinistra, COL_R a destra
    # (misurati sulle punte dei pezzi a 8 gradi, dove i pali sono staccati;
    # a destra di piu': il bordo nero dal lato in ombra)
    cx0 = xs.min() + COL_L if rising else xs.max() - COL_R
    score = tip_score(top, [cx0 + step[0] * j for j in range(N)])
    col = b[:, int(round(cx0))]
    foot0 = np.nonzero(col)[0].max()
    p0 = np.array([cx0, foot0 - R_GROUND * K])          # il centro della base, non il bordo davanti
    apex = []
    for j in range(N):
        cx = int(round(p0[0] + step[0] * j))
        apex.append(round(float(p0[1] + step[1] * j - top[cx]), 1))
    return {"p0": [round(float(v), 2) for v in p0], "step": [round(float(v), 3) for v in step],
            "theta": round(math.degrees(th), 2), "apex": apex, "score": round(float(score), 1)}


COL_L, COL_R = 6.75, 8.25
S_GROUND = 12.1  # il passo dei pali a terra: dalle punte dei pezzi a 8 e 30 gradi (11,67 e 8,53 px sullo schermo)
R_SCREEN = 5.5   # mezzo spessore della colonna di un palo col bordo nero (misurato sui pezzi a 8 gradi)
R_GROUND = 5.0   # il raggio del palo a terra


def ser(o, ind=0):
    sp = "  " * ind
    if isinstance(o, dict):
        return "{\n" + ",\n".join(sp + "  " + json.dumps(k, ensure_ascii=False) + ": " + ser(v, ind + 1)
                                   for k, v in o.items()) + "\n" + sp + "}"
    if isinstance(o, list) and all(not isinstance(x, (dict, list)) for x in o) and len(o) <= 4:
        return "[" + ", ".join(json.dumps(x, ensure_ascii=False) for x in o) + "]"
    if isinstance(o, list):
        return "[\n" + ",\n".join(sp + "  " + ser(v, ind + 1) for v in o) + "\n" + sp + "]"
    return json.dumps(o, ensure_ascii=False)


def write_nuovi(sprites):
    """le voci paliz_* degli sprite di nuovi/nuovi.json, prima delle cinta_*
    (che 28_mura.py riscrive dalla prima fino in fondo agli sprite)"""
    t = open(NUOVI, encoding="utf-8").read()
    d = json.loads(t)
    # via le paliz_ di prima (righe intere: ogni voce e' un blocco "    "nome": {...},")
    lines = t.split("\n")
    out, skip = [], False
    for ln in lines:
        if ln.startswith('    "paliz_'):
            skip = True
            continue
        if skip:
            if ln.startswith("    }"):
                skip = False
            continue
        out.append(ln)
    t = "\n".join(out)
    k = t.index('\n    "cinta_')
    body_ = "".join("\n    " + json.dumps(n, ensure_ascii=False) + ": " + ser(v, 2) + "," for n, v in sprites.items())
    t = t[:k] + body_ + t[k:]
    d2 = json.loads(t)
    assert len(d2["sprites"]) == len([s for s in d["sprites"] if not s.startswith("paliz_")]) + len(sprites)
    open(NUOVI, "w", encoding="utf-8").write(t)


def main():
    base = sheet("rosso", "")
    regs = regions(base)
    names = {}
    for j, m in regs.items():
        b = body(base) & m
        names[j] = name_of(foot_line(b)[0])[0]
    assert sorted(names.values()) == sorted(["p8", "m8", "p30", "m30", "p65", "m65"]), names
    sheets = {(s, st): sheet(s, st) for s in SIDES for st in STAGES}
    geo = OrderedDict()
    sprites = OrderedDict()
    for j, name in sorted(names.items(), key=lambda kv: kv[1]):
        m = regs[j]
        # la tela comune: tutto cio' che c'e' nella zona in tutti i fogli
        any_ = np.zeros(m.shape, bool)
        for a in sheets.values():
            any_ |= m & (a[..., 3] > 30)
        ys, xs = np.nonzero(any_)
        y0, y1, x0, x1 = ys.min() - MARGIN, ys.max() + MARGIN + 1, xs.min() - MARGIN, xs.max() + MARGIN + 1
        for (side, st), a in sheets.items():
            c = a[y0:y1, x0:x1].copy()
            c[~m[y0:y1, x0:x1]] = 0
            c[c[..., 3] <= 30] = 0                     # (i puntini quasi trasparenti dei fogli dei cantieri)
            obj, sh = split_shadow(c)
            save(obj, "paliz_%s_%s%s" % (name, side, st))
            sprites["paliz_%s_%s%s" % (name, side, st)] = {"origin": [0, 0], "gruppo": "edifici"}
            if side == "rosso":
                save(sh, "paliz_%s%s_ombra" % (name, st))
                sprites["paliz_%s%s_ombra" % (name, st)] = {"origin": [0, 0], "gruppo": "ombre"}
        b = body(base[y0:y1, x0:x1]) & m[y0:y1, x0:x1]
        g = measure(b, name, S_GROUND)
        g["size"] = [int(x1 - x0), int(y1 - y0)]
        geo[name] = g
        print(name, g["size"], "a terra %.1f gradi" % g["theta"], "punte prese %.0f" % g.pop("score"), "punte", min(g["apex"]), max(g["apex"]))
    S = S_GROUND
    write_nuovi(sprites)
    with open(GEO, "w", encoding="utf-8") as f:
        f.write("// [STUDIO.md §9.356] Geometria della palizzata, misurata sui disegni\n"
                "// dell'autore da tools/30_palizzata.py (non modificare a mano: si rifa'\n"
                "// col tool). Un modulo di N pali a passo S (px a terra); per ogni\n"
                "// direzione, nella tela dello sprite: p0 il centro della base del palo 0\n"
                "// (il piu' in basso, l'estremo A), step lo spostamento sullo schermo da un\n"
                "// palo al successivo, apex l'altezza di ogni punta sopra il centro della\n"
                "// base, R il mezzo spessore della colonna di un palo sullo schermo.\n")
        f.write("export const PALIZ_GEO = {\n")
        f.write("  N: %d, S: %s, R: %s, RG: %s,\n" % (N, round(S, 3), R_SCREEN, R_GROUND))
        f.write("  dirs: {\n")
        for n, e in geo.items():
            f.write("    %s: %s,\n" % (n, json.dumps(e, separators=(", ", ": "))))
        f.write("  },\n};\n")


if __name__ == "__main__":
    main()
