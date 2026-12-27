#!/usr/bin/env python3
"""[§9.380] La musica del trailer: taglia il brano scelto dall'autore (264 s,
circa 141,5 battiti al minuto; il file non sta nel repository) sui battiti.

  python3 tools/trailer/musica.py <brano> <uscita.wav>

Cinque pezzi, uniti dove l'accordo e' lo stesso (secondi del brano):
    0,30 -  24,39   il piano da solo
  121,00 - 151,68   il crescendo e la parte piu' forte, fino al suo picco
  170,17 - 171,86   il vuoto prima della ripresa: il crollo del castello
  171,86 - 177,47   la ripresa coi bassi: il titolo; sfuma nel
  256,74 - 259,10   finale quieto (stesso accordo)
Gli istanti che contano nel trailer li stampa in fondo: gli stacchi di
MONTAGGIO (scene.mjs) vengono da qui. Serve ffmpeg e numpy.
"""
import subprocess, sys, wave
import numpy as np

SR = 44100
if len(sys.argv) != 3: sys.exit(__doc__)
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], check=True, stdout=subprocess.PIPE).stdout
x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
i = lambda s: int(round(s * SR))
ramp = lambda n: np.sin(np.linspace(0, np.pi / 2, n))[:, None]  # potenza costante

DA, SALTO1, LAG1 = 0.30, 121.00, 96.61      # il crescendo ripete il piano 96,61 s dopo
PICCO, VUOTO, COLPO = 151.68, 170.17, 171.864
SFUMA, QUIETO, FINE = 175.274, 256.74, 259.10
t1 = SALTO1 - LAG1 - DA; t2 = t1 + PICCO - SALTO1; t3 = t2 + COLPO - VUOTO; t4 = t3 + SFUMA - COLPO; tot = t4 + FINE - QUIETO
y = np.zeros((i(tot), 2))

def metti(da, a, t, su=0.0, giu=0.0, vol=1.0):
    """il pezzo da..a del brano all'istante t, con le dissolvenze (s)"""
    p = x[i(da):i(a)] * vol
    if su: p[:i(su)] *= ramp(i(su))
    if giu: p[-i(giu):] *= ramp(i(giu))[::-1]
    k = i(t); p = p[:len(y) - k]; y[k:k + len(p)] += p

X = 0.03
metti(DA, SALTO1 - LAG1 + X / 2, 0, su=0.02, giu=X)
metti(SALTO1 - X / 2, PICCO, t1 - X / 2, su=X, giu=0.012)
metti(VUOTO, SFUMA + 2.2, t2, su=0.03, giu=2.2)
metti(QUIETO, FINE, t4, su=1.0, giu=1.3, vol=1.7)

# l'eco del crollo: il picco si ferma di colpo, resta solo la sua coda (il
# suono dell'ultimo secondo in una stanza grande, che si spegne in 1,5 s)
r = np.random.default_rng(1); n = i(1.7); tt = np.arange(n) / SR
imp = r.standard_normal((n, 2)) * np.exp(-tt * 6.9 / 1.5)[:, None]
s = x[i(PICCO - 1.0):i(PICCO)]; L = 1 << int(np.ceil(np.log2(len(s) + n)))
eco = np.fft.irfft(np.fft.rfft(s, L, axis=0) * np.fft.rfft(imp, L, axis=0), L, axis=0)[len(s):len(s) + n]
rms = lambda a: np.sqrt((a ** 2).mean())
eco *= rms(s) * 10 ** (-7 / 20) / rms(eco[:i(0.1)])
eco[:i(0.012)] *= ramp(i(0.012)); eco[-i(0.1):] *= ramp(i(0.1))[::-1]
y[i(t2):i(t2) + n] += eco[:len(y) - i(t2)]

pk = np.abs(y).max()
y *= 0.89 / pk  # un decibel di margine per la compressione
w = wave.open(sys.argv[2], "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(y, -1, 1) * 32767).round().astype("<i2").tobytes()); w.close()
print(f"{sys.argv[2]}: {tot:.2f} s, picco {pk:.2f}")
print(f"crescendo {t1:.2f}  crollo {t2:.2f}  titolo {t3:.2f}  quiete {t4:.2f}  fine {tot:.2f}")
