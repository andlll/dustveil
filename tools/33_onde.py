#!/usr/bin/env python3
"""[STUDIO.md §9.388] Le onde del mare che arrivano a riva, sintetizzate.

Scrive nuovi/audio/onde.wav (stereo, 44,1 kHz, 16 bit), il file d'origine
del suono "onde" (nuovi/audio/audio.json, poi tools/18_audio.py): un giro di
24 s con quattro onde diverse fra loro, che ricomincia senza attacco (tutto
il rumore e' filtrato in cerchio, con la FFT: la fine continua nell'inizio).
Niente registrazioni di altri: solo numeri a caso con un seme fisso, quindi
lo stesso file a ogni esecuzione.

Ogni onda, attorno al momento in cui si rompe (t = 0):
- il gonfiarsi, un rombo basso che cresce per due secondi;
- la rottura: prima i medi bassi, poi i medi, poi gli acuti (la schiuma);
- la lingua d'acqua che sale sulla sabbia, un fruscio che si allunga;
- la risacca: il fruscio che si ritira, con le bollicine della schiuma.
Sotto, il mare lontano, piano e sempre presente.

Unica dipendenza: numpy.

  python3 tools/33_onde.py
"""
import os
import sys
import wave

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _paths import REPO_DIR  # noqa: E402

SR, SECONDS, SEED = 44100, 24, 388
N = SR * SECONDS
# (s in cui si rompe, forza, da che parte arriva: -1 sinistra, 1 destra)
WAVES = [(3.0, 0.85, -0.5), (8.3, 1.0, 0.35), (14.9, 0.72, -0.2), (20.4, 0.95, 0.6)]
# le bande (Hz) e, per ognuna, la curva di un'onda: quando comincia, quando
# e' al massimo (s da t = 0), in quanti s cala (a 1/e), quanto forte
BANDS = {
    "rombo": ((45, 220), (-2.6, 0.05, 1.00, 0.40)),
    "bassi": ((180, 700), (-1.5, 0.10, 0.95, 0.55)),
    "medi": ((600, 2200), (-0.90, 0.25, 1.10, 0.52)),
    "acuti": ((2000, 7000), (-0.45, 0.55, 1.45, 0.46)),
    "lingua": ((3200, 11000), (0.10, 1.40, 1.90, 0.34)),
    "risacca": ((900, 4200), (1.30, 3.00, 1.40, 0.24)),
}
FAR = ((90, 1400), 0.13)  # il mare lontano: banda e forza

rng = np.random.default_rng(SEED)
F = np.fft.rfftfreq(N, 1 / SR)


def band(lo, hi, tilt=0.5):
    """Rumore in cerchio fra lo e hi Hz (bordi morbidi, un'ottava), che cala
    di `tilt` (0,5: come il rosa), a livello medio 1."""
    w = 1 / (1 + (lo / np.maximum(F, 1)) ** 4) / (1 + (F / hi) ** 4) / np.maximum(F, 20) ** tilt
    x = np.fft.irfft(np.fft.rfft(rng.standard_normal(N)) * w, N)
    return x / np.sqrt(np.mean(x ** 2))


def slow(hz, depth):
    """Una modulazione lenta (fino a hz) attorno a 1, mai sotto 0,15."""
    w = np.where(F < hz, 1.0, 0.0)
    x = np.fft.irfft(np.fft.rfft(rng.standard_normal(N)) * w, N)
    return np.maximum(0.15, 1 + depth * x / np.sqrt(np.mean(x ** 2)))


def curve(t, start, top, fall):
    """La curva di una banda: sale a coseno da start a top, poi cala."""
    up = np.clip((t - start) / (top - start), 0, 1)
    return np.where(t < top, (0.5 - 0.5 * np.cos(np.pi * up)) ** 1.6, np.exp(-np.maximum(0, t - top) / fall))


def around(at):
    """I secondi dal momento `at`, in cerchio (da -8 a 16)."""
    return (np.arange(N) / SR - at + 8) % SECONDS - 8


def fizz():
    """Le bollicine: scoppiettii piccoli e fitti, a caso, fra 2 e 8 kHz."""
    x = np.zeros(N)
    k = rng.integers(0, N, 900 * SECONDS)
    x[k] = rng.standard_normal(len(k)) * rng.random(len(k)) ** 3
    w = 1 / (1 + (2000 / np.maximum(F, 1)) ** 4) / (1 + (F / 8000) ** 4)
    x = np.fft.irfft(np.fft.rfft(x) * w, N)
    return x / np.sqrt(np.mean(x ** 2))


def main():
    out = np.zeros((2, N))
    # il rumore di ogni banda: una parte comune ai due lati e una di ognuno
    for name, ((lo, hi), (start, top, fall, gain)) in BANDS.items():
        common, sides = band(lo, hi), [band(lo, hi), band(lo, hi)]
        grain = slow(9, 0.28)
        for at, force, pan in WAVES:
            for c, s in enumerate((-1, 1)):
                # l'onda arriva prima dal suo lato, e li' e' un po' piu' forte
                t = around(at + 0.16 * pan * -s)
                side = 1 + 0.35 * pan * s
                out[c] += gain * force * side * curve(t, start, top, fall) * grain * (0.62 * common + 0.78 * sides[c])
    for c in (0, 1):
        for at, force, pan in WAVES:
            out[c] += 0.11 * force * curve(around(at), 0.9, 2.4, 1.7) * fizz()
        out[c] += FAR[1] * band(*FAR[0], 0.7) * slow(0.6, 0.3)
    out *= 10 ** (-3 / 20) / np.max(np.abs(out))
    path = os.path.join(REPO_DIR, "nuovi", "audio", "onde.wav")
    with wave.open(path, "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes(np.round(out.T * 32767).astype("<i2").tobytes())
    print("%s: %d s, livello medio %.1f dB" % (os.path.relpath(path, REPO_DIR), SECONDS, 20 * np.log10(np.sqrt(np.mean(out ** 2)))))


if __name__ == "__main__":
    main()
