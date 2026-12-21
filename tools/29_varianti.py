"""[STUDIO.md §9.353] Le varianti delle mura nuove dai disegni dell'autore
(nuovi/mura/varianti/, i fogli 1492x865 come quelli di tools/28_mura.py):
torrette rossa e blu (quella blu col "cappello"), le loro rovine, i cantieri;
le facce esterne dei tratti con gli stendardi rossi e blu, i tratti
danneggiati (due passi), i cantieri dei tratti e delle porte.

Ogni pezzo dei fogli si riconosce (direzione dalla pendenza del piede, la
faccia dal foglio) e si mette nella tela dello sprite che c'e' gia'
(nuovi/sprites/cinta_<n>.png, cinta_porta_<n>_00, cinta_torre), cosi' il
motore lo disegna con la stessa geometria (game/src/cintageo.js):
  - i pezzi interi (stendardi, danni, torrette) si allineano sulla sagoma
    dello sprite di prima (la correlazione delle maschere, poi la migliore
    sovrapposizione a +-3 px);
  - i cantieri, piu' bassi, sul piede (il profilo dei pixel piu' in basso
    colonna per colonna, che e' la pianta: la stessa del pezzo finito; nelle
    facce interne i blocchetti davanti al muro basso sono le basi delle
    lesene, cioe' il piede vero). Nei fogli 2a e 3a dei cantieri i tratti a
    65 gradi sono uno esterno e uno interno: la faccia la sceglie il piede
    (scarto netto, 0,5-0,9 contro 3-4).
  - le porte dei cantieri: nei fogli a3 i 12 pezzi si abbinano alle 12 porte
    con la sagoma, uno a uno (il foglio 1 tutte interne tranne la -65, il 2
    tutte esterne tranne la -65, come i tratti); poi tutte sul piede (la
    sagoma senza merli scivolava in alto di ~30 px lungo i pilastri). I fogli
    a1 e a2 hanno la camera dell'a3 spostata in blocco: lo spostamento dal
    piede, mediano sui 6 pezzi (a1 ~74 px in basso, uguale su tutti).
Le parti dentro la torretta dei tratti obliqui vanno nelle loro "_testa"
come il pezzo di prima (la stessa zona). Le ombre: nuove per i cantieri e
le rovine delle torrette (piu' basse); stendardi e danni usano quelle di
prima (la stessa sagoma). Nel gruppo "ombre" dell'atlas (meta' scala).

Uscite in nuovi/sprites (origine come lo sprite di base):
  cinta_<n>_rosso, cinta_<n>_blu           facce esterne con gli stendardi
  cinta_<n>_rosso_d1/_d2, cinta_<n>_blu_d1/_d2   danneggiate (esterne)
  cinta_<n>_d1/_d2                         danneggiate (interne: uguali per i due)
  cinta_<n>_c1/_c2/_c3 (+ _ombra)           i cantieri dei tratti
  (+ _testa per i tratti obliqui dove serve)
  cinta_porta_<n>_c1/_c2/_c3 (+ _ombra)     i cantieri delle porte
  cinta_torre_rosso, cinta_torre_blu        le torrette intere
  cinta_torre_rosso_r1/_r2, cinta_torre_blu_r1/_r2 (+ _ombra)   le rovine
  cinta_torre_c1/_c2/_c3 (+ _ombra)         i cantieri delle torrette
e le loro voci in nuovi/nuovi.json (dopo quelle di 28_mura.py, che le
riscrive: dopo 28_mura.py si rifa' anche questo). Un controllo per occhio:
--prova scrive in /tmp le sovrapposizioni (il pezzo nuovo sopra quello
vecchio in trasparenza).

    python3 tools/29_varianti.py [--prova DIR]

Richiede numpy e scipy (si usa a mano, come 28_mura.py: la CI non lo esegue).
"""
import importlib.util
import json
import math
import os
import sys
from collections import OrderedDict

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "nuovi", "mura", "varianti")
DST = os.path.join(ROOT, "nuovi", "sprites")
NUOVI = os.path.join(ROOT, "nuovi", "nuovi.json")

_spec = importlib.util.spec_from_file_location("mura28", os.path.join(ROOT, "tools", "28_mura.py"))
M = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(M)

ANG = {"8": 8.8, "30": 30.0, "65": 65.0}

# i fogli: nome -> (cosa, quanti pezzi, {direzione: faccia} o la faccia di tutti)
WALL_SHEETS = OrderedDict([
    # le facce esterne con gli stendardi, intere e danneggiate
    ("mura_rosse_1", ("rosso", 4, "est")), ("mura_rosse_1r1", ("rosso_d1", 4, "est")), ("mura_rosse_1r2", ("rosso_d2", 4, "est")),
    ("mura_rosse_2", ("rosso", 2, "est")), ("mura_rosse_2r1", ("rosso_d1", 2, "est")), ("mura_rosse_2r2", ("rosso_d2", 2, "est")),
    ("mura_blu_1", ("blu", 4, "est")), ("mura_blu_1r1", ("blu_d1", 4, "est")), ("mura_blu_1r2", ("blu_d2", 4, "est")),
    ("mura_blu_2", ("blu", 2, "est")), ("mura_blu_2r1", ("blu_d1", 2, "est")), ("mura_blu_2r2", ("blu_d2", 2, "est")),
    # le facce interne danneggiate (da dietro uguali per i due giocatori)
    ("mura_3r1", ("d1", 3, "int")), ("mura_3r2", ("d2", 3, "int")),
    ("mura_4r1", ("d1", 3, "int")), ("mura_4r2", ("d2", 3, "int")),
    # i cantieri: nei fogli 2a e 3a i tratti a 65 gradi sono uno esterno e uno
    # interno: "?" li fa scegliere dal confronto del piede con le due facce
    ("mura_1a1", ("c1", 4, "est")), ("mura_1a2", ("c2", 4, "est")), ("mura_1a3", ("c3", 4, "est")),
    ("mura_2a1", ("c1", 4, {"p8": "int", "p30": "int", "p65": "?", "m65": "?"})),
    ("mura_2a2", ("c2", 4, {"p8": "int", "p30": "int", "p65": "?", "m65": "?"})),
    ("mura_2a3", ("c3", 4, {"p8": "int", "p30": "int", "p65": "?", "m65": "?"})),
    ("mura_3a1", ("c1", 4, {"m8": "int", "m30": "int", "p65": "?", "m65": "?"})),
    ("mura_3a2", ("c2", 4, {"m8": "int", "m30": "int", "p65": "?", "m65": "?"})),
    ("mura_3a3", ("c3", 4, {"m8": "int", "m30": "int", "p65": "?", "m65": "?"})),
])
GATE_SHEETS = OrderedDict((("porte_%d_a%d" % (s, k)), ("c%d" % k, 6)) for s in (1, 2) for k in (1, 2, 3))
MIN_BODY = 20       # px: i pezzetti pieni piu' piccoli sono briciole
FAINT = 12          # alpha sotto cui un pixel non conta
CRUMB = 150         # px: le macchioline staccate piu' piccole si tolgono


def load(name):
    a = np.asarray(Image.open(os.path.join(SRC, name + ".png")).convert("RGBA")).astype(float)
    a[a[..., 3] < FAINT] = 0
    # le briciole (macchioline staccate di pochi pixel, sparse in alcuni fogli)
    lab, n = ndimage.label(a[..., 3] > 0, structure=np.ones((3, 3)))
    sizes = ndimage.sum(np.ones(lab.shape), lab, range(1, n + 1))
    small = np.isin(lab, np.nonzero(sizes < CRUMB)[0] + 1)
    a[small] = 0
    return a


def sprite(name):
    p = os.path.join(DST, name + ".png")
    return np.asarray(Image.open(p).convert("RGBA")).astype(float) if os.path.exists(p) else None


def split(a, expect):
    """I pezzi del foglio: i pezzetti pieni uniti per vicinanza (il legame
    singolo, finche' restano `expect` gruppi), poi ogni pixel (ombre comprese)
    al gruppo piu' vicino. [(maschera del pezzo, bbox)]"""
    b = M.body(a)
    lab, n = ndimage.label(b, structure=np.ones((3, 3)))
    sizes = ndimage.sum(b, lab, range(1, n + 1))
    H, W = b.shape
    objs = ndimage.find_objects(lab)
    # (i pezzetti che toccano il bordo del foglio sono d'altri oggetti tagliati: via)
    # (ma un tratto intero puo' arrivare al bordo: solo i pezzetti piccoli)
    edge = lambda j: sizes[j] < 5000 and (objs[j][0].start <= 1 or objs[j][1].start <= 1 or objs[j][0].stop >= H - 1 or objs[j][1].stop >= W - 1)
    keep = [j + 1 for j in range(n) if sizes[j] >= MIN_BODY and not edge(j)]
    stray = np.isin(lab, [j + 1 for j in range(n) if edge(j)])
    if stray.any():
        drop = ndimage.binary_dilation(stray, iterations=60) & ~np.isin(lab, keep)
        a[drop] = 0
    pts = []
    for j in keep:
        ys, xs = np.nonzero(lab == j)
        step = max(1, len(ys) // 400)
        pts.append(np.c_[ys[::step], xs[::step]])
    trees = [cKDTree(p) for p in pts]
    k = len(keep)
    D = np.full((k, k), np.inf)
    for i in range(k):
        for j in range(i + 1, k):
            D[i, j] = D[j, i] = trees[i].query(pts[j], k=1)[0].min()
    group = list(range(k))
    def find(x):
        while group[x] != x:
            group[x] = group[group[x]]
            x = group[x]
        return x
    edges = sorted((D[i, j], i, j) for i in range(k) for j in range(i + 1, k))
    ng = k
    for d, i, j in edges:
        if ng <= expect:
            break
        ri, rj = find(i), find(j)
        if ri != rj:
            group[ri] = rj
            ng -= 1
    roots = sorted({find(i) for i in range(k)})
    assert len(roots) == expect, (len(roots), expect)
    clus = np.zeros(b.shape, np.int32)
    for i, j in enumerate(keep):
        clus[lab == j] = roots.index(find(i)) + 1
    # ogni pixel al gruppo piu' vicino
    _, (iy, ix) = ndimage.distance_transform_edt(clus == 0, return_indices=True)
    near = clus[iy, ix]
    out = []
    for g in range(1, expect + 1):
        m = (near == g) & (a[..., 3] > 0)
        ys, xs = np.nonzero(m)
        out.append((m, (ys.min(), xs.min(), ys.max() + 1, xs.max() + 1)))
    return out


def crop(a, m, bb):
    y0, x0, y1, x1 = bb
    c = a[y0:y1, x0:x1].copy()
    c[~m[y0:y1, x0:x1]] = 0
    return c


def direction(c):
    """p/m e 8/30/65 dalla pendenza del piede (la retta dei pixel piu' in basso)"""
    yb = M.bottom(c)
    w = len(yb)
    p = M.linefit(yb, w * 0.25, w * 0.75, tol=4)
    ang = -math.degrees(math.atan(p[0]))
    cls = min(ANG, key=lambda k: abs(abs(ang) - ANG[k]))
    return ("p" if ang > 0 else "m") + cls, ang


def bottom_of(mask):
    h, w = mask.shape
    any_ = mask.any(axis=0)
    yb = np.where(any_, h - 1 - np.argmax(mask[::-1], axis=0), -1).astype(float)
    return yb


def place(c, dx, dy, shape):
    """c (tela del pezzo) messa a (dx, dy) in una tela `shape`; i pixel fuori
    si perdono (contati)"""
    H, W = shape[:2]
    out = np.zeros((H, W, 4))
    h, w = c.shape[:2]
    x0, y0, x1, y1 = max(0, dx), max(0, dy), min(W, dx + w), min(H, dy + h)
    lost = int((c[..., 3] > 0).sum())
    if x0 < x1 and y0 < y1:
        out[y0:y1, x0:x1] = c[y0 - dy:y1 - dy, x0 - dx:x1 - dx]
        lost -= int((out[..., 3] > 0).sum())
    return out, lost


def xcorr_shift(N, O):
    """(dx, dy) che porta la maschera N sopra la O con la sovrapposizione
    massima (correlazione con la FFT, poi +-3 px sull'IoU)"""
    H, W = O.shape[0] + N.shape[0], O.shape[1] + N.shape[1]
    A = np.zeros((H, W)); A[:O.shape[0], :O.shape[1]] = O
    B = np.zeros((H, W)); B[:N.shape[0], :N.shape[1]] = N
    c = np.real(np.fft.ifft2(np.fft.fft2(A) * np.conj(np.fft.fft2(B))))
    dy, dx = np.unravel_index(c.argmax(), c.shape)
    if dy > H // 2: dy -= H
    if dx > W // 2: dx -= W
    best = None
    for ddy in range(-3, 4):
        for ddx in range(-3, 4):
            P, _ = place(np.dstack([N] * 4).astype(float), dx + ddx, dy + ddy, O.shape)
            pm = P[..., 3] > 0
            iou = (pm & O).sum() / max(1, (pm | O).sum())
            if best is None or iou > best[0]:
                best = (iou, dx + ddx, dy + ddy)
    return best[1], best[2], best[0]


def major(N, frac=0.2):
    """la maschera senza i pezzetti staccati (le pietre sciolte davanti al
    muro del cantiere): solo le parti grandi almeno frac della piu' grande"""
    lab, k = ndimage.label(N)
    if k <= 1:
        return N
    sz = ndimage.sum(N, lab, range(1, k + 1))
    keep = np.nonzero(sz >= frac * sz.max())[0] + 1
    return np.isin(lab, keep)


def foot_shift(N, O, span=None, near=None):
    """(dx, dy) che mette il piede di N (il profilo in basso) su quello di O:
    per ogni dx il dy mediano, il costo i px di scarto (al piu' 6 per
    colonna) e le colonne di uno solo dei due"""
    yn, yo = bottom_of(N), bottom_of(O)
    wn, wo = len(yn), len(yo)
    best = None
    rng = range(-wn + 20, wo - 20) if near is None else range(near - 12, near + 13)
    for dx in rng:
        xs = np.arange(wo)
        src = xs - dx
        ok = (src >= 0) & (src < wn)
        a = np.where(ok, yn[np.clip(src, 0, wn - 1)], -1)
        both = (a >= 0) & (yo >= 0)
        if both.sum() < 20:
            continue
        dy = np.median(yo[both] - a[both])
        err = np.minimum(np.abs(a[both] + dy - yo[both]), 6).sum()
        only = ((a >= 0) & (yo < 0)).sum() + ((a < 0) & (yo >= 0)).sum() * (0.3 if span == "short" else 1.0)
        cost = (err + 6 * only) / max(1, both.sum())
        if best is None or cost < best[0]:
            best = (cost, dx, int(round(dy)))
    return best[1], best[2], best[0]


def body_mask(a):
    return M.body(a)


def save(a, name):
    Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8), "RGBA").save(os.path.join(DST, name + ".png"))


def old_wall(n):
    """lo sprite di base del tratto n: (corpo intero con la testa, la zona della testa)"""
    main, testa = sprite("cinta_" + n), sprite("cinta_%s_testa" % n)
    full = main.copy()
    tz = np.zeros(main.shape[:2], bool)
    if testa is not None:
        tz = testa[..., 3] > 0
        full[tz] = testa[tz]
    return full, tz


def overlay(old, new, path):
    """il pezzo nuovo sopra il vecchio (rosso, in trasparenza) su grigio"""
    H, W = old.shape[:2]
    bg = np.full((H, W, 3), 200.0)
    o = old[..., 3:4] / 255 * 0.35
    bg = bg * (1 - o) + np.array([230, 40, 40]) * o
    a = new[..., 3:4] / 255
    bg = bg * (1 - a) + new[..., :3] * a
    Image.fromarray(bg.astype(np.uint8)).save(path)


def walls(sprites, report, prova):
    for sheet, (var, count, faces) in WALL_SHEETS.items():
        a = load(sheet)
        for m, bb in split(a, count):
            c = crop(a, m, bb)
            d, ang = direction(c)
            face = faces if isinstance(faces, str) else faces[d]
            obj, sh = M.split_shadow(c)
            N = body_mask(obj)
            best = None
            for f in (("est", "int") if face == "?" else (face,)):
                n = "%s_%s" % (d, f)
                old, tz = old_wall(n)
                O = body_mask(old)
                if var.startswith("c"):
                    dx, dy, q = foot_shift(N, O)
                else:
                    dx, dy, q = xcorr_shift(N, O)
                if face == "?":
                    report.append("  scelta faccia %s %s: %s costo %.3f" % (sheet, d, f, q))
                if best is None or q < best[0]:
                    best = (q, n, old, tz, dx, dy)
            q, n, old, tz, dx, dy = best
            P, lost = place(obj, dx, dy, old.shape)
            name = "cinta_%s_%s" % (n, var)
            main = P.copy()
            testa = np.zeros_like(P)
            if tz.any():
                testa[tz] = P[tz]
                main[tz] = 0
            save(main, name)
            out = [name]
            if (testa[..., 3] > 0).any():
                save(testa, name + "_testa")
                out.append(name + "_testa")
            if var.startswith("c"):
                S, _ = place(sh, dx, dy, old.shape)
                save(S, name + "_ombra")
                out.append(name + "_ombra")
            for s in out:
                sprites[s] = {"origin": [0, 0], "gruppo": "ombre" if s.endswith("_ombra") else "edifici"}
            report.append("%-14s %-10s %-9s angolo %6.1f  %s %d,%d  qualita' %.3f  persi %d  (dal foglio %d,%d)" %
                          (sheet, n, var, ang, "piede" if var.startswith("c") else "sagoma", dx, dy, q, lost, dx - bb[1], dy - bb[0]))
            if prova:
                overlay(old, P, os.path.join(prova, name + ".png"))


def gates(sprites, report, prova):
    """i cantieri delle porte: nei fogli a3 (la porta quasi finita) i 12 pezzi
    si abbinano alle 12 porte vecchie (sagoma, assegnazione uno a uno); i
    fogli a1 e a2 hanno la stessa disposizione spostata in blocco: si
    rimettono sull'a3 e ogni pixel va al pezzo dell'a3 piu' vicino"""
    from scipy.optimize import linear_sum_assignment
    from scipy.signal import fftconvolve
    names = [n for n in sorted(os.listdir(DST)) if n.startswith("cinta_porta_") and n.endswith("_00.png") and "_ombra" not in n]
    cands = [n[len("cinta_porta_"):-len("_00.png")] for n in names if not n[len("cinta_porta_"):-len("_00.png")].count("_") > 1]
    olds = {}
    for n in cands:
        f0, f1 = sprite("cinta_porta_%s_00" % n), sprite("cinta_porta_%s_01" % n)
        full = f0.copy()
        z = f1[..., 3] > 0
        full[z] = f1[z]
        olds[n] = full
    OB = {n: body_mask(o) for n, o in olds.items()}
    pieces = []  # (foglio, maschera nel foglio, bbox, {porta: (dx, dy, iou)})
    for s in (1, 2):
        a = load("porte_%d_a3" % s)
        for m, bb in split(a, 6):
            obj, sh = M.split_shadow(crop(a, m, bb))
            N = body_mask(obj)
            pieces.append((s, m, bb, {n: xcorr_shift(N, OB[n]) for n in cands}))
    cost = np.array([[1 - p[3][n][2] for n in cands] for p in pieces])
    rows, cols = linear_sum_assignment(cost)
    assign = {}
    for r, k in zip(rows, cols):
        s, m, bb, fits = pieces[r]
        n = cands[k]
        dx, dy, iou = fits[n]
        alt = sorted((1 - c, cands[j]) for j, c in enumerate(cost[r]))[::-1][:2]
        report.append("porte_%d_a3   %-8s sagoma iou %.3f  (migliori: %s)" % (s, n, iou, ", ".join("%s %.3f" % (x[1], x[0]) for x in alt)))
        y0, x0 = bb[0], bb[1]
        assign.setdefault(s, []).append((m, n, dx - x0, dy - y0))
    for s in (1, 2):
        a3 = load("porte_%d_a3" % s)
        B3 = body_mask(M.split_shadow(a3)[0]).astype(float)
        lab = np.zeros(a3.shape[:2], int)
        for i, (m, n, ox, oy) in enumerate(assign[s]):
            lab[m] = i + 1
        _, (iy, ix) = ndimage.distance_transform_edt(lab == 0, return_indices=True)
        near = lab[iy, ix] - 1
        fin = {}
        for k in (3, 1, 2):
            a = load("porte_%d_a%d" % (s, k))
            if k == 3:
                gx = gy = 0
            else:
                B = body_mask(M.split_shadow(a)[0]).astype(float)
                c = fftconvolve(B3, B[::-1, ::-1], mode="full")
                yy, xx = np.unravel_index(np.argmax(c), c.shape)
                gy, gx = yy - (B.shape[0] - 1), xx - (B.shape[1] - 1)
            A, lost0 = place(a, gx, gy, a3.shape)
            vis = A[..., 3] > 0
            # il foglio spostato in blocco basta per dividere i pezzi; in
            # verticale i monconi (e la sagoma dell'a3, senza i merli)
            # scivolerebbero lungo i pilastri: si rimettono col piede. L'a3
            # pezzo per pezzo (vicino al dx della sagoma); a1 e a2 hanno la
            # stessa camera per tutto il foglio: lo scarto mediano dall'a3
            parts, feet = [], []
            for i, (m, n, ox, oy) in enumerate(assign[s]):
                part = A.copy()
                part[~(vis & (near == i))] = 0
                obj, sh = M.split_shadow(part)
                ys, xs = np.nonzero(obj[..., 3] > 0)
                y0, x0 = ys.min(), xs.min()
                c = obj[y0:ys.max() + 1, x0:xs.max() + 1]
                fx, fy, q = foot_shift(major(body_mask(c), 0.05), OB[n], span="short", near=ox + x0)
                parts.append((obj, sh))
                feet.append((fx - x0, fy - y0))
            if k == 3:
                for i, f in enumerate(feet):
                    fin[i] = f
                sx = sy = 0
            else:
                sx = int(np.median([f[0] - fin[i][0] for i, f in enumerate(feet)]))
                sy = int(np.median([f[1] - fin[i][1] for i, f in enumerate(feet)]))
                report.append("porte_%d_a%d   scarto dall'a3 col piede %d,%d (pezzo per pezzo: %s)" % (
                    s, k, sx, sy, " ".join("%d,%d" % (f[0] - fin[i][0], f[1] - fin[i][1]) for i, f in enumerate(feet))))
            for i, (m, n, ox, oy) in enumerate(assign[s]):
                obj, sh = parts[i]
                ox2, oy2 = fin[i][0] + sx, fin[i][1] + sy
                P, lost = place(obj, ox2, oy2, olds[n].shape)
                S, _ = place(sh, ox2, oy2, olds[n].shape)
                name = "cinta_porta_%s_c%d" % (n, k)
                save(P, name)
                save(S, name + "_ombra")
                for x in (name, name + "_ombra"):
                    sprites[x] = {"origin": [0, 0], "gruppo": "ombre" if x.endswith("_ombra") else "edifici"}
                report.append("porte_%d_a%d   %-8s c%d  %d,%d  persi %d" % (s, k, n, k, ox2, oy2, lost + (lost0 if i == 0 else 0)))
                if prova:
                    overlay(olds[n], P, os.path.join(prova, name + ".png"))


# la torretta: le nove del foglio, in alto da sinistra rossa rovinata 1 e 2,
# rossa intera, blu intera, blu rovinata 1 e 2; in basso i tre cantieri
TURRETS = ["rosso_r1", "rosso_r2", "rosso", "blu", "blu_r1", "blu_r2", "c1", "c2", "c3"]


def turrets(sprites, report, prova):
    a = load("torrette")
    ps = split(a, 9)
    # le due file: dal piede (il fondo del bbox), divise nel salto piu' grande
    ys = sorted(bb[2] for m, bb in ps)
    cut = max(range(1, len(ys)), key=lambda k: ys[k] - ys[k - 1])
    lim = (ys[cut - 1] + ys[cut]) / 2
    top = sorted([p for p in ps if p[1][2] < lim], key=lambda p: p[1][1])
    low = sorted([p for p in ps if p[1][2] >= lim], key=lambda p: p[1][1])
    assert len(top) == 6 and len(low) == 3, (len(top), len(low))
    old = sprite("cinta_torre")
    O = body_mask(old)
    for var, (m, bb) in zip(TURRETS, top + low):
        c = crop(a, m, bb)
        obj, sh = M.split_shadow(c)
        N = body_mask(obj)
        if var.startswith("c"):
            dx, dy, q = foot_shift(N, O)
        else:
            dx, dy, q = xcorr_shift(N, O)
        P, lost = place(obj, dx, dy, old.shape)
        name = "cinta_torre_" + var
        save(P, name)
        out = [name]
        if var.startswith("c") or "_r" in var:  # (le rovine sono piu' basse: la loro ombra)
            S, _ = place(sh, dx, dy, sprite("cinta_torre_ombra").shape)
            save(S, name + "_ombra")
            out.append(name + "_ombra")
        org = [round(M.TC[0]), round(M.TC[1])]
        for s in out:
            sprites[s] = {"origin": org, "gruppo": "ombre" if s.endswith("_ombra") else "edifici"}
        report.append("%-14s torre      %-9s %s %d,%d  qualita' %.3f  persi %d" %
                      ("torrette", var, "piede" if var.startswith("c") else "sagoma", dx, dy, q, lost))
        if prova:
            overlay(old, P, os.path.join(prova, name + ".png"))


def existing_cinta():
    """le voci cinta_* di nuovi.json scritte da 28_mura.py (senza le nostre)"""
    s = json.load(open(NUOVI, encoding="utf-8"), object_pairs_hook=OrderedDict)["sprites"]
    return OrderedDict((k, v) for k, v in s.items() if k.startswith("cinta_") and not v.get("variante"))


def main():
    prova = None
    if "--prova" in sys.argv:
        prova = sys.argv[sys.argv.index("--prova") + 1]
        os.makedirs(prova, exist_ok=True)
    sprites, report = OrderedDict(), []
    turrets(sprites, report, prova)
    walls(sprites, report, prova)
    gates(sprites, report, prova)
    for v in sprites.values():
        v["variante"] = True  # (§9.353: scritte da 29_varianti.py)
    allv = existing_cinta()
    allv.update(sprites)
    M.write_nuovi(allv)
    print("\n".join(report))
    print("%d sprite" % len(sprites))


if __name__ == "__main__":
    main()
