"""[STUDIO.md §9.245] I ponti modulari: dai disegni dell'autore (nuovi/ponti/<stile>/)
gli sprite dei pezzi (nuovi/sprites/ponte_<stile>_{s,c,e}.png: la rampa
d'ingresso, il modulo centrale, la rampa d'uscita) e delle loro ringhiere di
destra, a parte (..._bala.png: si disegnano a fette, davanti a chi passa sul
ponte). La ringhiera della rampa d'ingresso l'autore non l'ha disegnata a
parte: si ritaglia dal pezzo (i pixel marroni e neri nella fascia sopra il
bordo davanti; tolte le macchioline staccate).

Stampa i contorni dei pezzi (l'involucro convesso dei pixel visibili, in px
dall'origine del pezzo, l'angolo davanti a sinistra del piano: game/src/
modbridge.js li ha copiati, insieme agli angoli del piano misurati a mano).

    python3 tools/23_ponti.py
    python3 tools/23_ponti.py --dividi foglio.png cartella/ [distanza]   (§9.246: un foglio di disegni, uno per file)

Richiede numpy (si usa a mano: i suoi risultati sono in nuovi/, la CI non
lo esegue).
"""
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "nuovi", "ponti")
DST = os.path.join(ROOT, "nuovi", "sprites")

# stile -> pezzi: (file del disegno, sprite, angolo B del piano, ringhiera:
# file e scostamento nel disegno del pezzo, o "ritaglia": la fascia sopra il
# bordo davanti, da (x0, y0) a (x1, y1))
STYLES = {
    "m1": {
        "s": ("rampa_ingresso.png", (170, 258), ("ritaglia", (168, 258, 308, 118))),
        "c": ("modulo.png", (175, 222), ("modulo_ringhiera.png", (168, 96))),
        "e": ("rampa_uscita.png", (173, 143), ("rampa_uscita_ringhiera.png", (167, 96))),
    },
    # [§9.247] il secondo angolo (30 gradi piu' ripido), dal foglio diviso
    # (§9.246); le tre ringhiere disegnate a parte
    "m1b": {
        "s": ("rampa_ingresso.png", (233, 222), ("rampa_ingresso_ringhiera.png", (228, 35))),
        "c": ("modulo.png", (238, 195), ("modulo_ringhiera.png", (230, 36))),
        "e": ("rampa_uscita.png", (233, 110), ("rampa_uscita_ringhiera.png", (228, 35))),
    },
    # [§9.249] gli altri quattro angoli (sei in tutto, ogni 30 gradi), dai
    # fogli divisi; la ringhiera a parte sulla ringhiera davanti (la piu' in
    # basso sullo schermo: quella che copre chi e' sul ponte), dove i colori
    # tornano meglio cercando solo da quella parte (scarto medio 10-23 su
    # 255: i disegni a parte combaciano quasi uguale anche con quella dietro)
    "m1c": {
        "s": ("rampa_ingresso.png", (31.5, 53), ("rampa_ingresso_ringhiera.png", (0, 34))),
        "c": ("modulo.png", (22, 62), ("modulo_ringhiera.png", (1, 36))),
        "e": ("rampa_uscita.png", (20, 62), ("rampa_uscita_ringhiera.png", (1, 35))),
    },
    "m1d": {
        "s": ("rampa_ingresso.png", (9.5, 103), ("rampa_ingresso_ringhiera.png", (0, 97))),
        "c": ("modulo.png", (25, 119), ("modulo_ringhiera.png", (0, 97))),
        "e": ("rampa_uscita.png", (8, 119), ("rampa_uscita_ringhiera.png", (0, 96))),
    },
    "m1e": {
        "s": ("rampa_ingresso.png", (16.5, 160.5), ("rampa_ingresso_ringhiera.png", (1, 132))),
        "c": ("modulo.png", (6, 137), ("modulo_ringhiera.png", (1, 132))),
        "e": ("rampa_uscita.png", (12.5, 138), ("rampa_uscita_ringhiera.png", (0, 131))),
    },
    "m1f": {
        "s": ("rampa_ingresso.png", (65, 245.5), ("rampa_ingresso_ringhiera.png", (61, 132))),
        "c": ("modulo.png", (64.5, 180.5), ("modulo_ringhiera.png", (61, 131))),
        "e": ("rampa_uscita.png", (65, 138), ("rampa_uscita_ringhiera.png", (61, 132))),
    },
    # [§9.250] il secondo stile (pietra: muretti al posto delle ringhiere,
    # piano piu' stretto, moduli corti), i sei angoli (§9.251: il quinto
    # arrivato dopo); il muretto davanti a parte. Gli
    # angoli del piano presi al piede del muretto dietro e sulla linea dietro
    # della cima di quello davanti (fin dove il piano si vede)
    "m2": {
        "s": ("rampa_ingresso.png", (127, 165), ("rampa_ingresso_ringhiera.png", (134, 76))),
        "c": ("modulo.png", (122, 117), ("modulo_ringhiera.png", (134, 77))),
        "e": ("rampa_uscita.png", (120, 100), ("rampa_uscita_ringhiera.png", (132, 76))),
    },
    "m2b": {
        "s": ("rampa_ingresso.png", (183, 138), ("rampa_ingresso_ringhiera.png", (181, 28))),
        "c": ("modulo.png", (186, 89), ("modulo_ringhiera.png", (182, 27))),
        "e": ("rampa_uscita.png", (186, 80), ("rampa_uscita_ringhiera.png", (185, 27))),
    },
    "m2c": {
        "s": ("rampa_ingresso.png", (29, 45), ("rampa_ingresso_ringhiera.png", (3, 29))),
        "c": ("modulo.png", (20, 47), ("modulo_ringhiera.png", (4, 29))),
        "e": ("rampa_uscita.png", (22, 44), ("rampa_uscita_ringhiera.png", (8, 28))),
    },
    "m2d": {
        "s": ("rampa_ingresso.png", (32, 82), ("rampa_ingresso_ringhiera.png", (3, 76))),
        "c": ("modulo.png", (26, 86), ("modulo_ringhiera.png", (4, 76))),
        "e": ("rampa_uscita.png", (27, 87), ("rampa_uscita_ringhiera.png", (2, 76))),
    },
    "m2e": {  # [§9.251] il quinto, arrivato dopo
        "s": ("rampa_ingresso.png", (15, 123), ("rampa_ingresso_ringhiera.png", (3, 104))),
        "c": ("modulo.png", (14, 106), ("modulo_ringhiera.png", (2, 105))),
        "e": ("rampa_uscita.png", (15, 108), ("rampa_uscita_ringhiera.png", (1, 104))),
    },
    "m2f": {
        "s": ("rampa_ingresso.png", (48, 157), ("rampa_ingresso_ringhiera.png", (48, 105))),
        "c": ("modulo.png", (47, 119), ("modulo_ringhiera.png", (47, 104))),
        "e": ("rampa_uscita.png", (47, 113), ("rampa_uscita_ringhiera.png", (48, 104))),
    },
    # [§9.252] il terzo stile (legno, ringhiere a croci di Sant'Andrea, sotto
    # il modulo il cavalletto), i sei angoli (§9.253: il quarto, in giu' a destra,
    # arrivato dopo); la ringhiera davanti a parte. Gli angoli del piano al piede
    # delle due ringhiere (quella davanti: la sua cima, giu' di quanto e' alta
    # quella dietro)
    "m3": {
        "s": ("rampa_ingresso.png", (171, 234), ("rampa_ingresso_ringhiera.png", (167, 98))),
        "c": ("modulo.png", (170, 186), ("modulo_ringhiera.png", (165, 95))),
        "e": ("rampa_uscita.png", (178, 138), ("rampa_uscita_ringhiera.png", (166, 95))),
    },
    "m3b": {
        "s": ("rampa_ingresso.png", (228, 191), ("rampa_ingresso_ringhiera.png", (226, 36))),
        "c": ("modulo.png", (224, 147), ("modulo_ringhiera.png", (226, 34))),
        "e": ("rampa_uscita.png", (228, 89), ("rampa_uscita_ringhiera.png", (227, 34))),
    },
    "m3c": {
        "s": ("rampa_ingresso.png", (40, 65), ("rampa_ingresso_ringhiera.png", (0, 35))),
        "c": ("modulo.png", (27, 70), ("modulo_ringhiera.png", (0, 36))),
        "e": ("rampa_uscita.png", (30, 69), ("rampa_uscita_ringhiera.png", (0, 36))),
    },
    "m3d": {  # §9.253: il quarto, arrivato dopo
        "s": ("rampa_ingresso.png", (0, 136), ("rampa_ingresso_ringhiera.png", (0, 97))),
        "c": ("modulo.png", (0, 137), ("modulo_ringhiera.png", (1, 96))),
        "e": ("rampa_uscita.png", (1, 135), ("rampa_uscita_ringhiera.png", (0, 95))),
    },
    "m3e": {
        "s": ("rampa_ingresso.png", (3, 203), ("rampa_ingresso_ringhiera.png", (0, 132))),
        "c": ("modulo.png", (2, 173), ("modulo_ringhiera.png", (1, 130))),
        "e": ("rampa_uscita.png", (2, 168), ("rampa_uscita_ringhiera.png", (0, 131))),
    },
    "m3f": {
        "s": ("rampa_ingresso.png", (64, 238), ("rampa_ingresso_ringhiera.png", (60, 130))),
        "c": ("modulo.png", (63, 186), ("modulo_ringhiera.png", (61, 131))),
        "e": ("rampa_uscita.png", (63, 171), ("rampa_uscita_ringhiera.png", (60, 130))),
    },
}
# la cartella dei disegni di ogni stile (nuovi/ponti/<cartella>)
DIRS = {"m1": "m1", "m1b": "m1_2", "m1c": "m1_3", "m1d": "m1_4", "m1e": "m1_5", "m1f": "m1_6",
        "m2": "m2", "m2b": "m2_2", "m2c": "m2_3", "m2d": "m2_4", "m2e": "m2_5", "m2f": "m2_6",
        "m3": "m3", "m3b": "m3_2", "m3c": "m3_3", "m3d": "m3_4", "m3e": "m3_5", "m3f": "m3_6"}


def cut_rail(im, line, pad=None, below=4):
    """La ringhiera davanti di un pezzo: i pixel marroni o scuri nella fascia
    alta 48 px sopra la retta del bordo davanti (x0, y0)-(x1, y1); solo i
    pezzi attaccati di almeno 40 px. Restituisce (immagine, scostamento)."""
    P = np.asarray(im.convert("RGBA")).astype(int)
    H, W = P.shape[:2]
    x0, y0, x1, y1 = [int(round(v)) for v in line]
    keep = np.zeros((H, W), bool)
    # ([§9.249] pad: solo le colonne fra i due estremi, pad px oltre: la
    # ringhiera sporge un po' dal bordo; senza, come per la prima rampa)
    xa, xb = (max(0, x0 - 3), W) if pad is None else (max(0, min(x0, x1) - pad), min(W, max(x0, x1) + pad))
    for y in range(H):
        for x in range(xa, xb):
            yl = y0 + (y1 - y0) * (x - x0) / (x1 - x0)
            if not (yl - 48 <= y <= yl + below):
                continue
            r, g, b, a = P[y, x]
            if a >= 30 and ((r > g + 18 and r > b + 35) or max(r, g, b) < 95):
                keep[y, x] = True
    # i pezzi attaccati (8 vicini)
    seen = np.zeros_like(keep)
    for y in range(H):
        for x in range(W):
            if not keep[y, x] or seen[y, x]:
                continue
            comp, st = [], [(y, x)]
            seen[y, x] = True
            while st:
                cy, cx = st.pop()
                comp.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < H and 0 <= nx < W and keep[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            st.append((ny, nx))
            if len(comp) < 40:
                for cy, cx in comp:
                    keep[cy, cx] = False
    out = np.zeros_like(P)
    out[keep] = P[keep]
    rail = Image.fromarray(out.astype(np.uint8), "RGBA")
    bb = rail.getbbox()
    return rail.crop(bb), (bb[0], bb[1])


def hull(im, origin):
    """L'involucro convesso dei pixel con alpha > 40, dall'origine."""
    a = np.asarray(im.convert("RGBA"))[:, :, 3] > 40
    ys, xs = np.nonzero(a)
    pts = sorted(set(zip(xs.tolist(), ys.tolist())))
    def cross(o, p, q):
        return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    H = lower[:-1] + upper[:-1]
    # meno punti (Douglas-Peucker sul giro chiuso, entro 2 px)
    def dp(P, tol=2.0):
        if len(P) < 3:
            return P
        a_, b_ = P[0], P[-1]
        L = ((b_[0] - a_[0]) ** 2 + (b_[1] - a_[1]) ** 2) ** 0.5 or 1
        d = [abs(cross(a_, b_, q)) / L for q in P[1:-1]]
        k = max(range(len(d)), key=lambda i: d[i]) + 1
        if d[k - 1] <= tol:
            return [a_, b_]
        return dp(P[:k + 1], tol)[:-1] + dp(P[k:], tol)
    far = max(range(len(H)), key=lambda i: (H[i][0] - H[0][0]) ** 2 + (H[i][1] - H[0][1]) ** 2)
    out = dp(H[:far + 1])[:-1] + dp(H[far:] + [H[0]])[:-1]
    return [[x - origin[0], y - origin[1]] for x, y in out]


CELL = 8


def cells(im, origin):
    """[§9.245] La sagoma del disegno a celle di CELL px (piena se almeno un
    terzo dei pixel e' visibile): per riga, dall'origine, [dy, dx0, dx1, ...]
    (le corse piene: da dx0 a dx1 escluso, in celle). Per l'ostacolo: l'involucro
    convesso sporgeva oltre le estremita' a terra e chiudeva le rampe."""
    a = np.asarray(im.convert("RGBA"))[:, :, 3] > 40
    H, W = a.shape
    ox, oy = origin
    # celle allineate all'origine: la cella k va da ox + k*CELL
    kx0, kx1 = -((ox + CELL - 1) // CELL), (W - ox + CELL - 1) // CELL
    ky0, ky1 = -((oy + CELL - 1) // CELL), (H - oy + CELL - 1) // CELL
    rows = []
    for ky in range(ky0, ky1):
        runs, cur = [], None
        for kx in range(kx0, kx1):
            x0, y0 = ox + kx * CELL, oy + ky * CELL
            sub = a[max(0, y0):max(0, y0 + CELL), max(0, x0):max(0, x0 + CELL)]
            full = sub.size and sub.mean() >= 1 / 3
            if full and cur is None:
                cur = kx
            if not full and cur is not None:
                runs += [cur, kx]
                cur = None
        if cur is not None:
            runs += [cur, kx1]
        if runs:
            rows.append([ky] + runs)
    return rows


def split_sheet(path, out_dir, gap=6, min_px=200):
    """[§9.246, richiesta dell'autore: "se ti giro tutto lo spritesheet [...]
    riesci anche a separare le immagini una dall'altra?"] I disegni di un
    foglio a sfondo trasparente, uno per file: le zone visibili attaccate,
    contando attaccate anche quelle a meno di 2*gap px (l'ombra, un paletto
    staccato restano col loro disegno); ognuna ritagliata col suo
    riquadro, coi soli pixel suoi (un disegno vicino non ci entra). Scarta le
    zone sotto min_px pixel (macchioline). I file: <nome>_<n>.png, in ordine
    di lettura (dall'alto, poi da sinistra); stampa nome, riquadro e misure."""
    from PIL import ImageFilter
    im = Image.open(path).convert("RGBA")
    W, H = im.size
    vis = im.getchannel("A").point(lambda v: 255 if v > 10 else 0)
    grown = np.asarray(vis.filter(ImageFilter.MaxFilter(2 * gap + 1))) > 0
    a = np.asarray(vis) > 0
    label = np.zeros((H, W), np.int32)
    n = 0
    for y0 in range(H):
        for x0 in np.nonzero(grown[y0] & (label[y0] == 0))[0]:
            if label[y0, x0]:
                continue
            n += 1
            st = [(y0, x0)]
            label[y0, x0] = n
            while st:
                y, x = st.pop()
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < H and 0 <= nx < W and grown[ny, nx] and not label[ny, nx]:
                        label[ny, nx] = n
                        st.append((ny, nx))
    src = np.asarray(im)
    parts = []
    for k in range(1, n + 1):
        own = (label == k) & a
        if own.sum() < min_px:
            continue
        ys, xs = np.nonzero(own)
        x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        crop = np.zeros((y1 - y0, x1 - x0, 4), np.uint8)
        m = own[y0:y1, x0:x1]
        crop[m] = src[y0:y1, x0:x1][m]
        parts.append(((y0 + y1) / 2, (x0 + x1) / 2, (int(x0), int(y0), int(x1), int(y1)), crop))
    # in ordine di lettura: righe (centri a meno di 120 px), poi da sinistra
    parts.sort(key=lambda q: (q[0], q[1]))
    rows = []
    for q in parts:
        if rows and abs(rows[-1][0][0] - q[0]) < 120:
            rows[-1].append(q)
        else:
            rows.append([q])
    ordered = [q for r in rows for q in sorted(r, key=lambda q: q[1])]
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.splitext(os.path.basename(path))[0]
    for i, (_, _, box, crop) in enumerate(ordered, 1):
        name = "%s_%d.png" % (base, i)
        Image.fromarray(crop, "RGBA").save(os.path.join(out_dir, name))
        print(name, "riquadro", box, "misure", crop.shape[1], "x", crop.shape[0])


# [§9.248] Gli attacchi fra i pezzi (modbridge.js joins): di quanto si sposta
# l'origine dal pezzo a quello dopo. Due vincoli insieme: il bordo
# d'attacco del piano del pezzo dopo (L-B: la linea nera, ritrovata vicino
# agli angoli presi a mano) sul bordo d'uscita (T-R) di quello prima, e la
# ringhiera di destra (il bordo in alto della trave) sulla stessa retta.
# Coi soli angoli presi a mano le ringhiere facevano uno scalino; coi soli
# estremi delle ringhiere (piu' lunghe del piano) restava una fessura fra i
# piani. CORNERS: gli angoli L, T, R presi a mano (B e' l'origine); TRAVEL: la
# direzione del ponte, all'incirca.
CORNERS = {
    "m1": {"s": ((-163, -96), (-32, -226), (131, -130)), "c": ((-163, -95), (-2, -197), (161, -102)),
           "e": ((-166, -95), (-31, -111), (135, -16))},
    "m1b": {"s": ((-225, -30), (-175, -192), (34, -160)), "c": ((-228, -33), (-173, -168), (44, -135)),
            "e": ((-226, -33), (-173, -80), (24, -48))},
    # §9.249
    "m1c": {"s": ((202.5, -27.5), (252.5, 21), (22.5, 55)), "c": ((215, -31.5), (272.5, 98.5), (45, 133.5)),
            "e": ((210, -31.5), (257.5, 128.5), (40, 161))},
    "m1d": {"s": ((163.3, -75), (297, -61.5), (128.5, 17.5)), "c": ((152.5, -91), (315.8, 8), (152.5, 101.5)),
            "e": ((166, -85.5), (291.5, 45.5), (133.8, 142))},
    "m1e": {"s": ((50, -122.5), (225, -130), (170, -22.5)), "c": ((60, -110), (293.5, -71.5), (233.5, 41)),
            "e": ((52.5, -106), (232.5, -25), (167.5, 107.5))},
    "m1f": {"s": ((-57.5, -130), (120, -215), (172.5, -105)), "c": ((-60, -120), (172.5, -150), (225, -42.5)),
            "e": ((-58.5, -102.5), (119, -80), (166.5, 20))},
    # §9.250
    "m2": {"s": ((-118, -68), (-41, -145), (74, -76)), "c": ((-112, -65), (-59, -97), (55, -31)),
           "e": ((-118, -69), (-29, -79), (85, -11))},
    "m2b": {"s": ((-173, -26), (-145, -120), (24, -93)), "c": ((-173, -27), (-156, -70), (17, -42)),
            "e": ((-174, -28), (-146, -62), (22, -35))},
    "m2c": {"s": ((157, -25), (192, 8), (33, 31)), "c": ((168, -27), (187, 16), (15, 43)),
            "e": ((173, -27), (193, 66), (25, 92))},
    "m2d": {"s": ((109, -62), (190, -50), (82, 14)), "c": ((114, -66), (166, -34), (52, 31)),
            "e": ((116, -69), (193, 10), (76, 77))},
    "m2e": {"s": ((39, -83), (150, -103), (109, -17)), "c": ((40, -86), (114, -73), (73, 12)),
            "e": ((42, -92), (147, -40), (107, 46))},
    "m2f": {"s": ((-41, -89), (65, -136), (103, -49)), "c": ((-39, -85), (36, -94), (72, -13)),
            "e": ((-39, -88), (66, -69), (103, 12))},
    # §9.252
    "m3": {"s": ((-162, -95), (-74, -194), (91, -97)), "c": ((-165, -95), (-71, -148), (95, -53)),
           "e": ((-169, -98), (-79, -96), (82, -2))},
    "m3b": {"s": ((-223, -34), (-191, -154), (32, -118)), "c": ((-213, -37), (-187, -111), (26, -76)),
            "e": ((-213, -32), (-186, -52), (27, -17))},
    "m3c": {"s": ((195, -32), (208, -11), (13, 20)), "c": ((210, -32), (230, 42), (18, 75)),
            "e": ((200, -31), (225, 88), (27, 120))},
    "m3d": {"s": ((161, -91), (248, -92), (81, 4)), "c": ((163, -91), (258, -40), (90, 55)),
            "e": ((164, -93), (248, 9), (88, 99))},
    "m3e": {"s": ((61, -131), (179, -158), (120, -28)), "c": ((61, -130), (184, -110), (126, 19)),
            "e": ((59, -124), (178, -56), (119, 72))},
    "m3f": {"s": ((-60, -128), (59, -199), (118, -66)), "c": ((-60, -128), (70, -144), (129, -13)),
            "e": ((-59, -130), (61, -92), (118, 35))},
}
TRAVEL = {"m1": (161, -102), "m1b": (49, -135), "m1c": (50, 130), "m1d": (163, 99), "m1e": (233, 38), "m1f": (232, -30),
          "m2": (53, -32), "m2b": (17, -43), "m2c": (19, 43), "m2d": (52, 32), "m2e": (74, 13), "m2f": (75, -9),
          "m3": (94, -53), "m3b": (26, -75), "m3c": (20, 74), "m3d": (95, 51), "m3e": (123, 20), "m3f": (130, -16)}


def fit_edge(img, origin, P0, P1, band=6, trim=0.18):
    """la linea nera del bordo da P0 a P1 (locali): punto e direzione (PCA dei pixel scuri vicini)"""
    im=np.asarray(img.convert('RGBA')).astype(int); ox,oy=origin
    ys,xs=np.nonzero((im[:,:,3]>200)&(im[:,:,:3].max(axis=2)<80))
    X=xs-ox; Y=ys-oy
    P0=np.array(P0,float); P1=np.array(P1,float); d=P1-P0; L=np.hypot(*d); d/=L; n=np.array([-d[1],d[0]])
    t=(X-P0[0])*d[0]+(Y-P0[1])*d[1]; s=(X-P0[0])*n[0]+(Y-P0[1])*n[1]
    m=(t>trim*L)&(t<(1-trim)*L)&(np.abs(s)<band)
    pts=np.vstack([X[m],Y[m]]).T.astype(float)
    for _ in range(3):
        c=pts.mean(0); u,sv,vt=np.linalg.svd(pts-c); dd=vt[0]; nn=np.array([-dd[1],dd[0]])
        r=(pts-c)@nn; pts=pts[np.abs(r)<2.0]
    return c, dd, len(pts)
def rail_line(rail, bala_origin, dv):
    """la retta del bordo in alto della trave della ringhiera di destra: punto e direzione"""
    a=np.asarray(rail.convert('RGBA'))[:,:,3]>60
    ys,xs=np.nonzero(a); bx,by=bala_origin; X=xs-bx; Y=ys-by
    d=np.array(dv,float); d/=np.hypot(*d); n=np.array([d[1],-d[0]])
    if n[1]>0: n=-n
    t=X*d[0]+Y*d[1]; s=X*n[0]+Y*n[1]
    bins={}
    for ti,si in zip(np.round(t/2).astype(int), s): bins[ti]=max(bins.get(ti,-1e9),si)
    T=np.array(sorted(bins))*2.0; S=np.array([bins[k] for k in sorted(bins)]); keep=np.ones(len(T),bool)
    for _ in range(4):
        coef=np.polyfit(T[keep],S[keep],1); keep=np.abs(S-np.polyval(coef,T))<2.5
    p=lambda tt: tt*d+np.polyval(coef,tt)*n
    a_,b_=p(T[keep].min()),p(T[keep].max()); dd=(b_-a_)/np.hypot(*(b_-a_))
    return a_, dd
def solve(A_edge, B_edge, A_rail, B_rail):
    """j (origine di B - origine di A): il bordo d'attacco di B sul bordo di uscita di A, la ringhiera di B sulla retta di quella di A"""
    (pa,wa),(pb,wb)=A_edge,B_edge; (ra,da),(rb,db)=A_rail,B_rail
    na=np.array([-wa[1],wa[0]]); nr=np.array([-da[1],da[0]])
    # na.(pb+j-pa)=0 ; nr.(rb+j-ra)=0
    M=np.vstack([na,nr]); rhs=np.array([na@(pa-pb), nr@(ra-rb)])
    return np.linalg.solve(M,rhs)


LAP = 2  # di quanto si coprono le teste delle travi


def rail_ends(rail, bala_origin, dv):
    """[§9.390] le due teste della trave della ringhiera di destra (i punti
    dove comincia e finisce il suo bordo in alto)"""
    a = np.asarray(rail.convert("RGBA"))[:, :, 3] > 60
    ys, xs = np.nonzero(a)
    X, Y = xs - bala_origin[0], ys - bala_origin[1]
    p0, d = rail_line(rail, bala_origin, dv)
    for _ in range(3):  # (la direzione vera della ringhiera, non quella del ponte)
        p0, d = rail_line(rail, bala_origin, d)
    n = np.array([d[1], -d[0]])
    t = (X - p0[0]) * d[0] + (Y - p0[1]) * d[1]
    s = (X - p0[0]) * n[0] + (Y - p0[1]) * n[1]
    m = np.abs(s) < 9
    t0 = int(np.floor(t[m].min())) - 1
    k = np.nonzero(np.bincount(np.round(t[m] - t0).astype(int)) >= 4)[0]
    return p0 + d * (t0 + k[0]), p0 + d * (t0 + k[-1])


def by_ends(A_edge, B_edge, A_ends, B_ends):
    """j con la testa della ringhiera di B su quella di A, e poi il bordo d'attacco di B sul bordo d'uscita di A"""
    (pa, wa), (pb, _) = A_edge, B_edge
    na = np.array([-wa[1], wa[0]])
    j = A_ends[1] - B_ends[0]
    return j - na * (na @ (pb + j - pa))


def joins(style, pieces):
    """pieces: k -> (immagine, origine, ringhiera, origine della ringhiera)"""
    E = {}
    for k, (img, origin, rail, borigin) in pieces.items():
        L, T, R = CORNERS[style][k]
        E[k] = {"LB": fit_edge(img, origin, L, (0, 0))[:2], "TR": fit_edge(img, origin, T, R)[:2],
                "rail": rail_line(rail, borigin, TRAVEL[style])}
    j = {"sc": solve(E["s"]["TR"], E["c"]["LB"], E["s"]["rail"], E["c"]["rail"]),
         "cc": solve(E["c"]["TR"], E["c"]["LB"], E["c"]["rail"], E["c"]["rail"]),
         "ce": solve(E["c"]["TR"], E["e"]["LB"], E["c"]["rail"], E["e"]["rail"])}
    # [§9.390] dove rampa e modulo si piegano l'uno sull'altro la retta della
    # ringhiera non basta (l'inizio della trave del pezzo dopo ci scivola
    # sopra, e il pezzo resta spostato lungo la giuntura): se le teste delle
    # due travi restano lontane, si fanno combaciare quelle
    for q, (a, b) in {"sc": "sc", "ce": "ce"}.items():
        v = by_ends(E[a]["TR"], E[b]["LB"], rail_ends(*pieces[a][2:], TRAVEL[style]), rail_ends(*pieces[b][2:], TRAVEL[style])) - j[q]
        far = np.hypot(*v)
        if far > 5.5:
            j[q] = j[q] + v / far * (far - LAP)
    return {k: [round(float(x), 1) for x in v] for k, v in j.items()}


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "--dividi":
        # python3 tools/23_ponti.py --dividi foglio.png cartella/ [distanza]
        # ([§9.249] la distanza: due disegni a meno di 2*distanza px restano
        # uniti; di norma 6, piu' piccola per quelli vicini)
        split_sheet(sys.argv[2], sys.argv[3], *( [int(sys.argv[4])] if len(sys.argv) > 4 else []))
        return
    data = {}
    for style, pieces in STYLES.items():
        got = {}
        for k, (fn, B, rail) in pieces.items():
            B = (int(round(B[0])), int(round(B[1])))  # (§9.249: presi a mezzi pixel)
            im = Image.open(os.path.join(SRC, DIRS[style], fn)).convert("RGBA")
            name = "ponte_%s_%s" % (style, k)
            im.save(os.path.join(DST, name + ".png"))
            if rail[0] == "ritaglia":
                r, off = cut_rail(im, rail[1])
            elif rail[0] == "ritaglia2":  # §9.249: dal bordo davanti B-R del piano, B e R presi a mano
                r, off = cut_rail(im, rail[1], pad=25, below=8)
            else:
                r, off = Image.open(os.path.join(SRC, DIRS[style], rail[0])).convert("RGBA"), rail[1]
            r.save(os.path.join(DST, name + "_bala.png"))
            got[k] = (im, B, r, (B[0] - off[0], B[1] - off[1]))
            data[name] = {"size": list(im.size), "origin": list(B), "bala_origin": [B[0] - off[0], B[1] - off[1]],
                          "hull": hull(im, B), "cells": cells(im, B)}
        data["joins_" + style] = joins(style, got)
    json.dump(data, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
