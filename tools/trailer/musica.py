#!/usr/bin/env python3
"""[§9.380, §9.382, §9.383] La musica del trailer: taglia sui battiti un brano
scelto dall'autore (i file non stanno nel repository). Un brano, un montaggio:

  python3 tools/trailer/musica.py <1|2|3|4> <brano> <uscita.wav>

I pezzi si uniscono dove l'accordo e' lo stesso (secondi del brano).
1 (264 s, circa 141,5 battiti al minuto):
    0,30 -  24,39   il piano da solo
  121,00 - 151,68   il crescendo e la parte piu' forte, fino al suo picco
  170,17 - 171,86   il vuoto prima della ripresa: il crollo del castello
  171,86 - 177,47   la ripresa coi bassi: il titolo; sfuma nel
  256,74 - 259,10   finale quieto (stesso accordo)
2 (219 s, 160 al minuto, una battuta ogni 3 s esatti):
    5,43 -  33,27   il giro da solo, poi la batteria leggera
   75,27 -  90,27   l'attesa, l'esplosione (78,27) e il ritornello
  192,26 - 214,40   l'ultimo ritornello; a 204,27 la batteria si ferma (il
                    crollo) e il brano finisce da solo, sull'ultimo accordo
3 (272 s, tempo libero: gli stacchi stanno sugli accordi):
    0,30 -   8,37   il piano (la stessa frase torna uguale a 24,95)
   24,95 -  49,85   ancora il piano, poi i colpi bassi
  157,72 - 167,12   la quiete e l'esplosione (165,12)
  258,25 - 271,70   l'ultimo giro, fino all'accordo finale (269,13: il crollo)
  139,38 - 145,40   sotto la sua coda, una frase quieta: il titolo
4 (282 s, un giro di quattro battute da 3,42 s che si riempie a poco a poco):
    5,00 -  14,50   la nota bassa da sola, che sfuma in 4 s dentro la
   62,69 -  84,30   sua ripresa; a 70,94 entrano le voci
   95,41 - 111,80   lo stesso giro: a 98,38 il secondo strato di voci
  150,26 - 166,80   a 153,24 il terzo
  246,19 - 269,70   l'ultimo giro e la fine; a 261,74 si spegne (il crollo)
  Niente tagli: ogni passaggio e' una dissolvenza di 2-4 s, dove il giro
  torna quasi uguale.
Gli istanti che contano nel trailer li stampa in fondo: gli stacchi dei
MONTAGGI (scene.mjs) vengono da qui. Serve ffmpeg e numpy.
"""
import subprocess, sys, wave
import numpy as np

SR = 44100
if len(sys.argv) != 4 or sys.argv[1] not in ("1", "2", "3", "4"): sys.exit(__doc__)
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[2], "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], check=True, stdout=subprocess.PIPE).stdout
x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
i = lambda s: int(round(s * SR))
ramp = lambda n: np.sin(np.linspace(0, np.pi / 2, n))[:, None]  # potenza costante

X = 0.03  # la dissolvenza di una giunta

def metti(da, a, t, su=0.0, giu=0.0, vol=1.0):
    """il pezzo da..a del brano all'istante t, con le dissolvenze (s)"""
    p = x[i(da):i(a)] * vol
    if su: p[:i(su)] *= ramp(i(su))
    if giu: p[-i(giu):] *= ramp(i(giu))[::-1]
    k = i(t); p = p[:len(y) - k]; y[k:k + len(p)] += p

def eco(a, t, vol):
    """la musica si ferma di colpo all'istante a del brano: la sua coda in t (il
    suono dell'ultimo secondo in una stanza grande, che si spegne in 1,5 s)"""
    r = np.random.default_rng(1); n = i(1.7); tt = np.arange(n) / SR
    imp = r.standard_normal((n, 2)) * np.exp(-tt * 6.9 / 1.5)[:, None]
    s = x[i(a - 1.0):i(a)]; L = 1 << int(np.ceil(np.log2(len(s) + n)))
    e = np.fft.irfft(np.fft.rfft(s, L, axis=0) * np.fft.rfft(imp, L, axis=0), L, axis=0)[len(s):len(s) + n]
    rms = lambda q: np.sqrt((q ** 2).mean())
    e *= rms(s) * 10 ** (vol / 20) / rms(e[:i(0.1)])
    e[:i(0.012)] *= ramp(i(0.012)); e[-i(0.1):] *= ramp(i(0.1))[::-1]
    y[i(t):i(t) + n] += e[:len(y) - i(t)]

def giunta(a, b, t):
    """a..b del brano in t, unito a quello prima e a quello dopo (mezza dissolvenza di qua e di la')"""
    metti(a - X / 2, b + X / 2, t - X / 2, su=X, giu=X)

if sys.argv[1] == "1":
    DA, SALTO1, LAG1 = 0.30, 121.00, 96.61      # il crescendo ripete il piano 96,61 s dopo
    PICCO, VUOTO, COLPO = 151.68, 170.17, 171.864
    SFUMA, QUIETO, FINE = 175.274, 256.74, 259.10
    t1 = SALTO1 - LAG1 - DA; t2 = t1 + PICCO - SALTO1; t3 = t2 + COLPO - VUOTO; t4 = t3 + SFUMA - COLPO; tot = t4 + FINE - QUIETO
    y = np.zeros((i(tot), 2))
    metti(DA, SALTO1 - LAG1 + X / 2, 0, su=0.02, giu=X)
    metti(SALTO1 - X / 2, PICCO, t1 - X / 2, su=X, giu=0.012)
    metti(VUOTO, SFUMA + 2.2, t2, su=0.03, giu=2.2)
    metti(QUIETO, FINE, t4, su=1.0, giu=1.3, vol=1.7)
    eco(PICCO, t2, -7)
    nota = f"crescendo {t1:.2f}  crollo {t2:.2f}  titolo {t3:.2f}  quiete {t4:.2f}"
elif sys.argv[1] == "2":
    DA, A1, B1, A2, B2, FINE = 5.425, 33.270, 75.265, 90.265, 192.260, 214.40
    t1 = A1 - DA; t2 = t1 + A2 - B1; tot = t2 + FINE - B2
    y = np.zeros((i(tot), 2))
    metti(DA, A1 + X / 2, 0, su=0.02, giu=X)
    giunta(B1, A2, t1)
    metti(B2 - X / 2, FINE, t2 - X / 2, su=X, giu=0.8)
    nota = f"batteria {24.285 - DA:.2f}  attesa {t1:.2f}  esplosione {t1 + 78.265 - B1:.2f}  ultimo ritornello {t2:.2f}  crollo {t2 + 204.27 - B2:.2f}  titolo {t2 + 207.27 - B2:.2f}"
elif sys.argv[1] == "3":
    DA, A1, B1, A2, B2, A3, B3, FINE = 0.30, 8.372, 24.952, 49.85, 157.72, 167.12, 258.25, 271.70
    CROLLO, QUIETE, Q0, Q1 = 269.127, 2.75, 139.38, 145.40
    t1 = A1 - DA; t2 = t1 + A2 - B1; t3 = t2 + A3 - B2; tc = t3 + CROLLO - B3; tot = tc + QUIETE + Q1 - Q0
    y = np.zeros((i(tot), 2))
    metti(DA, A1 + X / 2, 0, su=0.02, giu=X)
    metti(B1 - X / 2, A2, t1 - X / 2, su=X, giu=0.02)
    eco(A2, t2, -9)
    metti(B2, A3 + X / 2, t2, su=0.01, giu=X)
    metti(B3 - X / 2, FINE, t3 - X / 2, su=X, giu=0.5)
    metti(Q0, Q1, tc + QUIETE, su=0.03, giu=1.6, vol=2.4)
    nota = f"seconda frase {t1:.2f}  colpi {t1 + 33.363 - B1:.2f}  quiete {t2:.2f}  esplosione {t2 + 165.119 - B2:.2f}  ultimo giro {t3:.2f}  crollo {tc:.2f}  titolo {tc + QUIETE + 0.05:.2f}"
else:
    # i pezzi: da, a, quanto sta indietro il trailer sul brano, dissolvenza in entrata e in uscita
    # (i millesimi: li' le note basse dei due passaggi vanno in fase, se no il livello cala di 2 dB)
    PEZZI = [(5.0, 14.5, 5.0, 1.5, 4.0), (62.69, 84.30, 57.19, 4.0, 2.6), (95.41, 111.80, 70.904, 2.6, 2.7),
             (150.26, 166.80, 112.0725, 2.7, 1.9), (246.19, 269.70, 193.34, 1.9, 2.8)]
    tot = PEZZI[-1][1] - PEZZI[-1][2]
    y = np.zeros((i(tot), 2))
    # la coda, molto piu' piano del resto, sale un poco (6 dB in 2 s)
    k = np.arange(len(x)) / SR; x *= (10 ** (6 / 20 * np.clip((k - 263.0) / 2, 0, 1)))[:, None]
    for da, a, meno, su, giu in PEZZI: metti(da, a, da - meno, su=su, giu=giu)
    nota = f"voci {70.94 - 57.19:.2f}  secondo strato {98.38 - 70.904:.2f}  terzo {153.24 - 112.0725:.2f}  ultimo giro {248.28 - 193.34:.2f}  crollo {261.74 - 193.34:.2f}  titolo {264.71 - 193.34:.2f}"

pk = np.abs(y).max()
y *= 0.89 / pk  # un decibel di margine per la compressione
w = wave.open(sys.argv[3], "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((np.clip(y, -1, 1) * 32767).round().astype("<i2").tobytes()); w.close()
print(f"{sys.argv[3]}: {tot:.2f} s, picco {pk:.2f}")
print(f"{nota}  fine {tot:.2f}")
