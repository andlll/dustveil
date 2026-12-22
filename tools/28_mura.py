"""[STUDIO.md §9.337] Le mura nuove (inclinate): dai disegni dell'autore
(nuovi/mura/) gli sprite del gioco (nuovi/sprites/cinta_*.png), le loro voci
in nuovi/nuovi.json e la geometria misurata (game/src/cintageo.js).

Sorgenti (tutti alla scala di gioco, camera isometrica vera: y a terra x
1/sqrt(3) sullo schermo):
  nuovi/mura/fogli/muri_{1,2,3}.png   i tre fogli dei 12 tratti (6 direzioni
                                       x 2 facce), 1492x865
  nuovi/mura/porte/<nome>_NN.png       le 12 porte, 10 fotogrammi ciascuna
                                       (la saracinesca che sale), gia' divise
                                       dai fogli dell'autore e coi pezzi che
                                       lui aveva spostato rimessi al loro posto
  nuovi/mura/torretta.png              la torretta (un disegno per tutte le
                                       direzioni)

I nomi: p = in salita verso destra, m = in discesa; 8, 30, 65 i gradi sullo
schermo (15, 45, 75 a terra); est la faccia esterna (feritoie e zoccolo),
int quella interna (arcate cieche).

Uscite, per ogni tratto <n> (sprite "cinta_<n>", origine nell'angolo in alto
a sinistra della tela):
  cinta_<n>         il tratto senza ombra; nei tratti obliqui (8 e 65 gradi)
                    senza la parte che cade dentro la torretta quando la
                    testata vera del disegno sta sopra una torretta
                    (l'incastro voluto dall'autore: lo spigolo davanti
                    tocca la faccia della torretta)
  cinta_<n>_testa   quella parte (si disegna quando la testata si appoggia
                    a una porta invece che a una torretta)
  cinta_<n>_ombra   l'ombra a terra, staccata (si disegna nello strato delle
                    ombre: le sovrapposte non si sommano)
Per ogni porta: "cinta_porta_<n>" a 11 fotogrammi, il primo le parti ferme in
tutti i 10 passi, gli altri (1-10) solo cio' che cambia in quel passo (la
saracinesca); lo stesso per l'ombra (cinta_porta_<n>_ombra). La torretta:
cinta_torre (origine al centro della sua base) e cinta_torre_ombra.

Le ombre: nei render l'ombra e' uniforme, colore (69, 73, 55) con alpha
fino a ~127 (200 al massimo sui bordi): quei pixel vanno nell'ombra (alpha
raddoppiato), il resto nel pezzo.

    python3 tools/28_mura.py

Richiede numpy e scipy (si usa a mano: i suoi risultati sono in nuovi/ e
game/src/cintageo.js, la CI non lo esegue).
"""
import json
import math
import os
from collections import OrderedDict

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "nuovi", "mura")
DST = os.path.join(ROOT, "nuovi", "sprites")
NUOVI = os.path.join(ROOT, "nuovi", "nuovi.json")
GEO = os.path.join(ROOT, "game", "src", "cintageo.js")

K = 1 / math.sqrt(3)          # y sullo schermo = y a terra x K
SHADOW_RGB = np.array([69, 73, 55])
T_WALL = 53.0                 # spessore del muro a terra (misurato, uguale nei 12 tratti)
HALF = 78.5 / 2               # meta' lato della base della torretta, a terra
H_WALL = 82                   # altezza del muro sullo schermo fin sotto i merli (per l'incastro)
TC = (60.4, 164.5)            # centro della base della torretta nel suo disegno (misurato)

# foglio -> {indice del pezzo (etichette di scipy sui pixel pieni): nome}
SHEETS = {
    1: {1: "p30_est", 2: "p8_est", 3: "m8_est", 4: "m30_est"},
    2: {2: "m65_int", 3: "p65_est", 4: "m30_int", 5: "m8_int"},   # il pezzo 1 e' d'un altro oggetto: scartato
    3: {1: "p8_int", 4: "p65_int", 5: "p30_int", 6: "m65_est"},
}
ANGLES = {"8": 8.8, "30": 30.0, "65": 65.0}


def load(p):
    return np.asarray(Image.open(p).convert("RGBA")).astype(float)


def shadow_mask(a):
    rgb, al = a[..., :3], a[..., 3]
    return (al > 0) & (al <= 200) & (np.linalg.norm(rgb - SHADOW_RGB, axis=2) < 45)


def split_shadow(a):
    """(il pezzo senza ombra, l'ombra: colore uniforme, alpha raddoppiato)"""
    sh = shadow_mask(a)
    obj = a.copy()
    obj[sh] = 0
    shadow = np.zeros_like(a)
    shadow[..., :3] = SHADOW_RGB
    shadow[..., 3] = np.where(sh, np.clip(a[..., 3] * 2, 0, 255), 0)
    return obj, shadow


def body(a):
    return (a[..., 3] > 200) & ~shadow_mask(a)


def extract_walls():
    out = {}
    for k, names in SHEETS.items():
        a = load(os.path.join(SRC, "fogli", "muri_%d.png" % k))
        b = body(a)
        lab, _ = ndimage.label(b, structure=np.ones((3, 3)))
        labA, _ = ndimage.label(a[..., 3] > 0, structure=np.ones((3, 3)))
        cores = {j: lab == j for j in names}
        for j, name in names.items():
            near = ndimage.binary_dilation(cores[j], iterations=40)
            comps = set(np.unique(labA[near & (labA > 0)]))
            # niente pezzi che toccano un altro tratto
            for j2, c2 in cores.items():
                if j2 != j:
                    comps -= set(np.unique(labA[c2]))
            sel = np.isin(labA, list(comps))
            img = a.copy()
            img[~sel] = 0
            ys, xs = np.nonzero(sel)
            out[name] = img[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    return out


def bottom(a):
    b = body(a)
    return np.array([np.nonzero(b[:, x])[0].max() if b[:, x].any() else -1 for x in range(b.shape[1])], float)


def linefit(yb, x0, x1, tol=2.5):
    xs = np.arange(len(yb))
    s = (xs >= x0) & (xs < x1) & (yb >= 0)
    p = np.polyfit(xs[s], yb[s], 1)
    for _ in range(4):
        s2 = s & (np.abs(yb - np.polyval(p, xs)) < tol)
        p = np.polyfit(xs[s2], yb[s2], 1)
    return p


def front(a, slope=None, pct=92, tol=3):
    """La linea del piede davanti (y = p0 x + p1 nel disegno) e i suoi due
    estremi: la pendenza dal centro del tratto, l'altezza dai piedi piu'
    avanti (i pilastri, non il fondo delle nicchie)."""
    yb = bottom(a)
    w = len(yb)
    xs = np.arange(w)
    if slope is None:
        slope = linefit(yb, w * 0.3, w * 0.7)[0]
        mid = (xs > w * 0.2) & (xs < w * 0.8) & (yb >= 0)
    else:
        mid = yb >= 0
    p = np.array([slope, np.percentile((yb - slope * xs)[mid], pct)])
    # gli estremi: i pixel pieni nella fascia del piede (fino a 4 px sopra
    # la linea) piu' lontani lungo il tratto, riportati sulla linea (la
    # colonna estrema dove il profilo tocca la linea sbagliava nei tratti
    # ripidi, dove il fondo delle colonne alla testata e' la faccia di testa)
    ys, xs2 = np.nonzero(body(a))
    band = (ys <= np.polyval(p, xs2) + 1.5) & (ys >= np.polyval(p, xs2) - 4)
    u = np.array([1.0, p[0]]) / math.hypot(1.0, p[0])
    s = xs2[band] * u[0] + ys[band] * u[1]
    def on_line(k):
        x = xs2[band][k]
        return np.array([x, np.polyval(p, x)])
    return p, on_line(np.argmin(s)), on_line(np.argmax(s))


def gnd(P):
    return np.array([P[0], P[1] / K])


def scr(G):
    return np.array([G[0], G[1] * K])


def frame(slope):
    """direzione d del tratto a terra (da sinistra a destra) e normale n
    verso chi guarda (y a terra positiva)"""
    th = math.atan(math.tan(math.atan(-slope)) / K)
    d = np.array([math.cos(th), -math.sin(th)])
    n = np.array([math.sin(th), math.cos(th)])
    if n[1] < 0:
        n = -n
    return d, n, th


def clip_poly(P, N, c):
    out = []
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        fa, fb = a @ N - c, b @ N - c
        if fa >= 0:
            out.append(a)
        if fa * fb < 0:
            out.append(a + (b - a) * (fa / (fa - fb)))
    return out


def turret_face(D):
    """la normale (a terra) della faccia della torretta da cui esce l'asse D"""
    Ns = [np.array(v) / math.sqrt(2) for v in [(1, 1), (1, -1), (-1, 1), (-1, -1)]]
    return max(Ns, key=lambda N: D @ N)


def end_offset(D, n):
    """distanza (a terra, lungo l'asse) dal centro della torretta al punto
    dell'asse sulla testata del tratto: lo spigolo davanti del tratto tocca
    la faccia della torretta (§9.337, correzione dell'autore sul "gap")"""
    N = turret_face(D)
    return (HALF + 1 - (T_WALL / 2) * (n @ N)) / (D @ N)


def turret_clip(img, rising, d, n, ref, tur_body):
    """(pixel tolti, pixel che restano) della parte del tratto dentro la
    torretta, con la testata vera sopra la torretta: la sagoma della
    torretta meno la proiezione della parte di muro fuori dalla sua base
    (pianta x altezza)"""
    h, w = img.shape[:2]
    D = -d if rising else d               # dal nodo verso il corpo del tratto
    se = end_offset(D, n)
    node = ref - D * se                   # centro della torretta, a terra
    N = turret_face(D)
    m = T_WALL / 2 + 3
    E = node + D * (se - 8)
    R = [E - n * m, E + n * m, E + D * 170 + n * m, E + D * 170 - n * m]
    P = clip_poly(R, N, node @ N + HALF + 1)
    keep = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(keep)
    for hh in range(0, H_WALL + 1, 2):
        dr.polygon([tuple(scr(p) - np.array([0, hh])) for p in P], fill=255)
    keep = np.asarray(keep) > 0
    tb = np.zeros((h, w), bool)
    tx, ty = np.round(scr(node) - np.array(TC)).astype(int)
    th_, tw_ = tur_body.shape
    x0, y0, x1, y1 = max(0, tx), max(0, ty), min(w, tx + tw_), min(h, ty + th_)
    if x0 < x1 and y0 < y1:
        tb[y0:y1, x0:x1] = tur_body[y0 - ty:y1 - ty, x0 - tx:x1 - tx]
    removed = tb & ~keep & (img[..., 3] > 0)
    return removed, scr(node)


def save(a, name):
    Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8), "RGBA").save(os.path.join(DST, name + ".png"))


def r1(v):
    return [round(float(x), 1) for x in v]


def ser(o, ind=0):
    """JSON come lo scrive l'autore: liste di valori semplici su una riga"""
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
    """Le voci cinta_* in fondo agli sprite di nuovi/nuovi.json, scritte a
    testo: il resto del file (scritto a mano) resta com'e'."""
    t = open(NUOVI, encoding="utf-8").read()
    end = t.index('\n  },\n  "objects": {')
    head = t[:end]
    k = head.find('\n    "cinta_')
    if k >= 0:
        head = head[:head.rindex(",", 0, k)]
    body = "".join(",\n    " + json.dumps(n, ensure_ascii=False) + ": " + ser(v, 2) for n, v in sprites.items())
    t = head + body + t[end:]
    json.loads(t)
    open(NUOVI, "w", encoding="utf-8").write(t)


def main():
    walls = extract_walls()
    tur = load(os.path.join(SRC, "torretta.png"))
    tur_obj, tur_sh = split_shadow(tur)
    tur_body = tur_obj[..., 3] > 0
    save(tur_obj, "cinta_torre")
    save(tur_sh, "cinta_torre_ombra")
    geo = OrderedDict(K=K, T=T_WALL, HALF=HALF, H_WALL=H_WALL)
    geo["torre"] = {"sprite": "cinta_torre", "size": list(tur.shape[1::-1]), "tc": list(TC)}
    sprites = OrderedDict()
    sprites["cinta_torre"] = {"origin": [round(TC[0]), round(TC[1])], "gruppo": "edifici"}
    sprites["cinta_torre_ombra"] = {"origin": [round(TC[0]), round(TC[1])], "gruppo": "ombre"}
    gw = OrderedDict()
    for name in sorted(walls):
        a = walls[name]
        rising = name[0] == "p"
        ang = ANGLES[name[1:].split("_")[0]]
        p, cl, cr = front(a)
        meas = -math.degrees(math.atan(p[0]))
        assert abs(abs(meas) - ang) < 1.5 and (meas > 0) == rising, (name, meas)
        d, n, th = frame(p[0])
        corner = cr if rising else cl
        ref = gnd(corner) - n * T_WALL / 2   # l'asse sulla testata vera, a terra
        obj, sh = split_shadow(a)
        removed, node_s = turret_clip(obj, rising, d, n, ref, tur_body)
        main_img, testa = obj.copy(), np.zeros_like(obj)
        if ang != 30 and removed.sum():
            testa[removed] = obj[removed]
            main_img[removed] = 0
        save(main_img, "cinta_" + name)
        save(sh, "cinta_%s_ombra" % name)
        has_testa = bool((testa[..., 3] > 0).any())
        if has_testa:
            save(testa, "cinta_%s_testa" % name)
        elif os.path.exists(os.path.join(DST, "cinta_%s_testa.png" % name)):
            os.remove(os.path.join(DST, "cinta_%s_testa.png" % name))
        for s in ["cinta_" + name, "cinta_%s_ombra" % name] + (["cinta_%s_testa" % name] if has_testa else []):
            sprites[s] = {"origin": [0, 0], "gruppo": "ombre" if s.endswith("_ombra") else "edifici"}  # (§9.353)
        gw[name] = {"size": [a.shape[1], a.shape[0]], "cl": r1(cl), "cr": r1(cr), "theta": round(math.degrees(th), 2),
                    "ref": r1(scr(ref)), "testa": has_testa, "removed": int(removed.sum()) if has_testa else 0}
        print(name, a.shape[1::-1], "angolo a terra %.2f" % math.degrees(th), "fronte %.0f px a terra" %
              np.linalg.norm(gnd(cr) - gnd(cl)), "testa %d px" % gw[name]["removed"])
    geo["muri"] = gw
    gg = OrderedDict()
    for name in sorted(walls):
        fr = [load(os.path.join(SRC, "porte", "%s_%02d.png" % (name, k))) for k in range(1, 11)]
        objs, shs = zip(*[split_shadow(f) for f in fr])
        def layers(seq):
            same = np.all([np.abs(s - seq[0]).sum(axis=2) <= 6 for s in seq[1:]], axis=0)
            base = seq[0].copy()
            base[~same] = 0
            over = []
            for s in seq:
                o = s.copy()
                o[same] = 0
                over.append(o)
            return [base] + over
        Lo, Ls = layers(objs), layers(shs)
        for k in range(11):
            save(Lo[k], "cinta_porta_%s_%02d" % (name, k))
            save(Ls[k], "cinta_porta_%s_ombra_%02d" % (name, k))
        sprites["cinta_porta_" + name] = {"origin": [0, 0], "gruppo": "edifici",
                                          "fotogrammi": ["cinta_porta_%s_%02d" % (name, k) for k in range(11)]}
        sprites["cinta_porta_%s_ombra" % name] = {"origin": [0, 0], "gruppo": "ombre",
                                                  "fotogrammi": ["cinta_porta_%s_ombra_%02d" % (name, k) for k in range(11)]}
        slope = front(walls[name])[0][0]
        p, cl, cr = front(fr[0], slope=slope, pct=85, tol=4)
        d, n, th = frame(slope)
        refl, refr = gnd(cl) - n * T_WALL / 2, gnd(cr) - n * T_WALL / 2
        gg[name] = {"size": [fr[0].shape[1], fr[0].shape[0]], "cl": r1(cl), "cr": r1(cr),
                    "refl": r1(scr(refl)), "refr": r1(scr(refr)), "len": round(float(np.linalg.norm(refr - refl)), 1)}
        print("porta", name, fr[0].shape[1::-1], "lunga %.0f px a terra" % gg[name]["len"])
    geo["porte"] = gg
    write_nuovi(sprites)
    with open(GEO, "w", encoding="utf-8") as f:
        f.write("// [STUDIO.md §9.337] Geometria delle mura nuove, misurata sui disegni\n"
                "// dell'autore da tools/28_mura.py (non modificare a mano: si rifa' col\n"
                "// tool). Coordinate in px della tela di ogni sprite (origine in alto a\n"
                "// sinistra): cl, cr gli estremi del piede davanti; ref il punto dell'asse\n"
                "// sulla testata vera (in salita la destra, in discesa la sinistra), refl e\n"
                "// refr quelli delle due testate della porta; theta l'angolo a terra.\n"
                "// T, HALF in px a terra; K il rapporto y schermo / y terra.\n")
        f.write("export const CINTA_GEO = {\n")
        for k, v in geo.items():
            if isinstance(v, dict) and k in ("muri", "porte"):
                f.write("  %s: {\n" % k)
                f.write("".join("    %s: %s,\n" % (n, json.dumps(e, separators=(", ", ": "))) for n, e in v.items()))
                f.write("  },\n")
            else:
                f.write("  %s: %s,\n" % (k, json.dumps(v, separators=(", ", ": "))))
        f.write("};\n")


if __name__ == "__main__":
    main()
