#!/usr/bin/env python3
"""[§9.379] Il ritmo di un brano, per montarci sopra il trailer.

    python3 tools/32_ritmo.py <brano> [da]

Stampa durata, tempo (BPM), primo battito e i colpi piu' forti, in secondi
dal punto `da` (0). Serve a mettere gli stacchi di tools/trailer/scene.mjs
(MONTAGGIO) sui battiti e i crolli sui colpi. Richiede numpy e ffmpeg.
Il tempo e' una stima: un brano senza batteria o col tempo che cambia va
controllato a orecchio.
"""
import subprocess
import sys

import numpy as np

SR, HOP, N = 22050, 256, 1024


def carica(path, da):
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(da), "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                       stdout=subprocess.PIPE, check=True)
    return np.frombuffer(r.stdout, np.float32)


def attacchi(x):
    """Quanto suono nuovo comincia a ogni passo (flusso spettrale, tolta la media attorno)."""
    win = np.lib.stride_tricks.sliding_window_view(x, N)[::HOP]
    s = np.log1p(50 * np.abs(np.fft.rfft(win * np.hanning(N))))
    f = np.maximum(0, np.diff(s, axis=0)).sum(1)
    return np.maximum(0, f - np.convolve(f, np.ones(43) / 43, "same"))


def battiti(f, rate):
    """La griglia regolare che raccoglie piu' attacchi, con una preferenza attorno ai 110 BPM."""
    picco = np.maximum(np.maximum(f[:-2], f[1:-1]), f[2:])
    best = (0, 0, 0)
    for bpm in np.arange(60, 180, 0.25):
        passo = 60 / bpm
        peso = np.exp(-0.5 * (np.log2(bpm / 110) / 0.9) ** 2)
        for p in np.arange(0, passo, 0.02):
            i = np.round(np.arange(p, len(f) / rate, passo) * rate).astype(int) - 1
            v = picco[i[(i >= 0) & (i < len(picco))]].mean() * peso
            best = max(best, (v, bpm, p))
    return best[1], best[2]


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    x = carica(sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 0)
    if len(x) < 4 * SR:
        sys.exit("brano troppo corto")
    f, rate = attacchi(x), SR / HOP
    quando = lambda i: (i * HOP + HOP + N / 2) / SR  # il centro della finestra
    bpm, p = battiti(f, rate)
    print(f"durata {len(x) / SR:.2f} s, tempo {bpm:.2f} BPM (un battito ogni {60 / bpm:.3f} s), primo battito a {quando(p * rate):.2f} s")
    forti = []
    for i in np.argsort(-f):
        if all(abs(i - j) > 0.4 * rate for j in forti):
            forti.append(i)
        if len(forti) == 16:
            break
    print("colpi piu' forti:", "  ".join(f"{quando(i):.2f}" for i in sorted(forti)))


if __name__ == "__main__":
    main()
