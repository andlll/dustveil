#!/usr/bin/env python3
"""La musica del trailer delle funzioni: il giro del menu del gioco
(nuovi/audio/loop4_*.wav, dell'autore), otto battute da 2,05 s, che si riempie
di uno strumento per volta.   python3 musica.py <cartella audio> <uscita.wav>"""
import subprocess, sys, wave
import numpy as np
SR = 44100; B = 60 / 117 * 4; i = lambda s: int(round(s * SR))
def leggi(n):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{sys.argv[1]}/loop4_{n}.wav", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(r, np.float32).reshape(-1, 2).astype(np.float64)
# i volumi del gioco (audio.js)
GIOCO = dict(organ=.29, string1=.29, evil_bass=.205, sub_bass=.205, string2=.29, drums=.29)
P = {n: leggi(n) * g for n, g in GIOCO.items()}
BATT = 45; FINE = float(sys.argv[3]) if len(sys.argv) > 3 else BATT * B
N = i(FINE); y = np.zeros((N, 2))
def curva(punti):
    """volume in dB a tratti: [(battuta, dB)...]; None = muto"""
    t = np.array([i(b * B) for b, _ in punti]); v = np.array([-90 if d is None else d for _, d in punti], float)
    g = 10 ** (np.interp(np.arange(N), t, v) / 20); g[g < 10 ** (-80 / 20)] = 0
    return g[:, None]
def strato(n, punti):
    x = P[n]; L = i(8 * B) if n != "drums" else len(x)
    # il giro torna ogni otto battute esatte (la batteria ogni battuta): il pezzo riparte sul battere
    passo = 8 * B if n != "drums" else B; s = np.zeros((N, 2)); k = 0
    while i(k * passo) < N:
        a = i(k * passo); q = x[:min(len(x), i((k + 1) * passo) - a, N - a)].copy()
        # dove il giro ricomincia la fine e l'inizio non combaciano (organo e basso profondo): lo scalino, uno schiocco, si scioglie in 15 ms
        if k: m = min(len(q), i(.015)); q[:m] += (s[a - 1] - q[0]) * (.5 + .5 * np.cos(np.linspace(0, np.pi, m)))[:, None]
        s[a:a + len(q)] += q; k += 1
    y[:] += s * curva(punti)
D = 0.02  # quanto prima della battuta sale uno strumento (in battute: 40 ms)
M = 40    # dove comincia il finale; il titolo del gioco sta a M + 2
F = 42.0  # basso e batteria si fermano sul titolo
O = -0.5  # muto da mezza battuta prima
def acceso(*pezzi, vol=0.0, su=0.02):
    """[(da, a)...] in battute: acceso fra da e a, salendo in `su` battute prima di da"""
    q = [(0, None)]
    for da, a in pezzi:
        if da > 0: q += [(da - su, None), (da, vol)]
        else: q[0] = (0, vol)
        q += [(a - D, vol), (a, None)] if a < BATT else [(BATT, vol)]
    return q
# chi suona (il bilanciamento del gioco, coi canti un po' piu' avanti: il basso profondo dai telefoni non si sente)
strato("organ", acceso((0, BATT), vol=5))
strato("string1", acceso((2, BATT), vol=6, su=1))
strato("evil_bass", acceso((8, F), vol=2, su=2))
strato("sub_bass", acceso((12, 24), (25, F), vol=-2))
strato("string2", acceso((16, BATT), vol=5, su=1))
strato("drums", acceso((24, 32), (33, F), vol=3))
# il titolo del gioco: un colpo di batteria e il basso che si spegne
c = P["drums"][:i(0.5)] * 10 ** (4 / 20) * np.linspace(1, 0, i(0.5))[:, None]; c[:i(.002)] *= np.linspace(0, 1, i(.002))[:, None]; y[i(F * B):i(F * B) + len(c)] += c
b = P["evil_bass"][i(2 * B):i(4 * B)] * 10 ** (1 / 20) * (np.linspace(1, 0, i(4 * B) - i(2 * B)) ** 2)[:, None]; b[:i(.008)] *= np.linspace(0, 1, i(.008))[:, None]; e = min(len(b), N - i(F * B)); y[i(F * B):i(F * B) + e] += b[:e]
# il volume generale: ogni tratto alla sua forza (LUFS), sempre un po' di piu'
def forza(a, z):
    x = y[i(a * B):i(z * B)]; X = np.abs(np.fft.rfft(x, axis=0)) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); w = 2j * np.pi * np.maximum(f, 1)
    p, q = 2 * np.pi * 38.1, 2 * np.pi * 1500  # la curva K: taglia sotto i 38 Hz, +4 dB sopra i 1500
    k = np.abs(w ** 2 / (w ** 2 + 2 * p * w + p * p)) ** 2 * np.abs((1.585 * w + q) / (w + q)) ** 2
    return -0.691 + 10 * np.log10((X * k[:, None]).sum() * 2 / len(x) ** 2 + 1e-12)
TRATTI = [(0, 2, -21.5), (2, 8, -19), (8, 12, -17.5), (12, 16, -17), (16, 24, -16.2), (24, 25, -16), (25, 32, -14.5), (32, 33, -16.5), (33, 40, -14.2), (40, F, -13.8), (F, 43.5, -17)]
punti = []
for a, z, l in TRATTI:
    g = l - forza(a, z); punti += [(a + 0.02, g), (z - (0.02 if z in (25, 32, 33, F) else 0.4), g)]; print(f"{a:5} {z:5}  {l:6} LUFS  {g:+.1f} dB")
punti += [(BATT - 1.2, punti[-1][1]), (BATT, -60)]
y *= curva(punti)
y[:i(.02)] *= np.linspace(0, 1, i(.02))[:, None]
print("picco", np.abs(y).max())
y = np.where(np.abs(y) > .6, np.sign(y) * (.6 + .35 * np.tanh((np.abs(y) - .6) / .35)), y)
with wave.open(sys.argv[2], "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
print("durata", N / SR)
