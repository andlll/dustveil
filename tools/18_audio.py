#!/usr/bin/env python3
"""[STUDIO.md §9.137] Gli effetti sonori del gioco, dai file d'origine.

Legge nuovi/audio/audio.json: per ogni suono il file d'origine (in
nuovi/audio/) e i tagli delle varianti (inizio e fine in ms; un terzo
elemento, se c'e', e' un altro file d'origine). Per ogni variante: taglio,
mono, il filtro di pulizia (`filtro`, se c'e'), dissolvenza in entrata e in
uscita (per un loop, `loop`: la dissolvenza incrociata della fine
sull'inizio, anche stereo; volume sul livello medio `rms_db` e limitatore a
`limite_db`, §9.141, o `volume_originale`, §9.142; le parti della musica
hanno un margine attorno al giro, `_margin`, §9.392), picco portato a
`picco_db` (le varianti dello stesso suono hanno cosi' lo stesso volume; il
volume nel gioco lo da' `gain`), MP3 mono a 96 kbit/s (lo leggono tutti i
browser). Scrive game/assets/audio/<nome>_<n>.mp3 e game/assets/audio/audio.json
(il manifest che legge game/src/audio.js).

Unica dipendenza: ffmpeg (con libmp3lame).

  python3 tools/18_audio.py            # tutti
  python3 tools/18_audio.py onde       # [§9.388] solo questi: gli altri file restano com'erano
"""
import json
import os
import re
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _paths import REPO_DIR  # noqa: E402

SRC = os.path.join(REPO_DIR, "nuovi", "audio")
OUT = os.path.join(REPO_DIR, "game", "assets", "audio")
# [§9.392] il margine (s) prima e dopo il giro nei file della musica: un quarto
# di secondo e' un numero intero di campioni a 32, 44,1 e 48 kHz
MARGINE = 0.25


def ffmpeg(*args, capture=False):
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", *args]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise SystemExit("ffmpeg non riuscito:\n  %s\n%s" % (" ".join(cmd), r.stderr[-2000:]))
    return r.stderr


def rms_db(path):
    """[§9.141] Il livello medio (RMS) del file in dBFS (volumedetect)."""
    err = ffmpeg("-i", path, "-af", "volumedetect", "-f", "null", "-")
    m = re.search(r"mean_volume:\s*(-?[\d.]+) dB", err)
    return float(m.group(1)) if m else -20.0


def peak_db(path):
    """Il picco del file in dBFS (volumedetect)."""
    err = ffmpeg("-i", path, "-af", "volumedetect", "-f", "null", "-")
    m = re.search(r"max_volume:\s*(-?[\d.]+) dB", err)
    return float(m.group(1)) if m else 0.0


def main():
    if not shutil.which("ffmpeg"):
        raise SystemExit("manca ffmpeg (serve per gli effetti sonori)")
    cfg = json.load(open(os.path.join(SRC, "audio.json"), encoding="utf-8"))
    target = cfg.get("picco_db", -3)
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]
    unknown = [n for n in only if n not in cfg["suoni"]]
    if unknown:
        raise SystemExit("suoni che non ci sono in audio.json: " + ", ".join(unknown))
    old = {}
    if only:
        old = json.load(open(os.path.join(OUT, "audio.json"), encoding="utf-8"))["sounds"]
    for f in os.listdir(OUT):
        if (f.endswith(".mp3") or f.endswith(".wav")) and (not only or re.sub(r"_\d+\.\w+$", "", f) in only):
            os.remove(os.path.join(OUT, f))
    manifest = {"sounds": {}}
    total = 0
    for name, s in cfg["suoni"].items():
        if only and name not in only:
            if name in old:
                manifest["sounds"][name] = old[name]
            continue
        fin, fout = s.get("dissolvenza_ms", [2, 60])
        # [§9.139] il filtro di pulizia (ffmpeg -af, p.es. il passa-alto),
        # prima delle dissolvenze
        filt = (s["filtro"] + ",") if s.get("filtro") else ""
        files = []
        loop, giro = s.get("loop"), None
        for k, cut in enumerate(s.get("strati") or s["tagli"], 1):
            tmp = os.path.join(OUT, "%s_%d.wav" % (name, k))
            if s.get("strati"):
                # [§9.174] una variante fatta di strati sovrapposti (mono)
                a, b, src, stereo = 0, 0, None, False
                dur = _layers(cut, filt, fin, fout, tmp)
                b = round(dur * 1000)
            else:
                # [§9.139] un taglio puo' venire da un altro file: [inizio, fine, "file"]
                a, b = cut[0], cut[1]
                src = os.path.join(SRC, cut[2] if len(cut) > 2 else s["da"])
                dur = (b - a) / 1000
                # ([§9.294] `stereo` anche per un suono che non gira: il suono della vittoria)
                stereo = bool((loop and loop.get("stereo")) or s.get("stereo")) and _channels(src) == 2
                mono = "pan=mono|c0=0.5*c0+0.5*c1," if _channels(src) == 2 and not stereo else ""
            if s.get("strati"):
                pass
            elif loop and not loop.get("incrocio_ms", 1000):
                # [§9.143] un loop gia' pronto (le parti della musica, esportate
                # da Ableton): solo il taglio, al campione (ms con decimali)
                if loop.get("coda_ms"):
                    # [§9.326] la coda dopo la fine del loop (l'esportazione
                    # con battute vuote in fondo, il riverbero delle ultime
                    # note): tagliata a b e sommata all'inizio, come il giro
                    # dopo la sentirebbe (gli ultimi 20 ms della coda sfumati)
                    co = loop["coda_ms"] / 1000
                    ffmpeg("-i", src, "-i", src, "-filter_complex",
                           "[0:a]atrim=start=%.6f:end=%.6f,asetpts=PTS-STARTPTS%s[m];"
                           "[1:a]atrim=start=%.6f:end=%.6f,asetpts=PTS-STARTPTS%s,afade=t=out:st=%.6f:d=0.02,apad[t];"
                           "[m][t]amix=inputs=2:duration=first:normalize=0"
                           % (a / 1000, b / 1000, ("," + mono[:-1]) if mono else "",
                              b / 1000, b / 1000 + co, ("," + mono[:-1]) if mono else "", co - 0.02),
                           "-c:a", "pcm_f32le", tmp)
                else:
                    ffmpeg("-i", src, "-af", "atrim=start=%.6f:end=%.6f,asetpts=PTS-STARTPTS%s"
                           % (a / 1000, b / 1000, ("," + mono[:-1]) if mono else ""), "-c:a", "pcm_f32le", tmp)
                if loop.get("raccordo_ms"):  # [§9.287] il salto al giro, raccordato
                    _seam(tmp, loop["raccordo_ms"])
                if s.get("musica"):  # [§9.392] il margine attorno al giro (giro: da dove, quanto dura)
                    giro = [MARGINE, _margin(tmp)]
            elif loop:
                # [§9.141] un loop (la pioggia): il tratto [a, b] e i `incrocio_ms`
                # dopo b, dissolti (a potenza costante, qsin) sull'inizio: l'ultimo
                # campione del file continua nel primo, senza scatto ne' buco
                xf = loop.get("incrocio_ms", 1000) / 1000
                # (due ingressi dallo stesso file, ognuno dal suo punto: con
                # un ingresso solo diviso in due il mixer si fermava subito)
                ffmpeg("-ss", "%.4f" % (a / 1000), "-t", "%.4f" % dur, "-i", src,
                       "-ss", "%.4f" % (b / 1000), "-t", "%.4f" % xf, "-i", src, "-filter_complex",
                       "[0:a]%s%safade=t=in:st=0:d=%.4f:curve=qsin[m];"
                       "[1:a]%s%safade=t=out:st=0:d=%.4f:curve=qsin,apad[t];"
                       "[m][t]amix=inputs=2:duration=first:normalize=0"
                       % (mono, filt, xf, mono, filt, xf),
                       "-c:a", "pcm_f32le", tmp)
            else:
                # taglio, mono, filtro, dissolvenze
                ffmpeg("-i", src, "-af",
                       "atrim=start=%.4f:end=%.4f,asetpts=PTS-STARTPTS,%s%s"
                       "afade=t=in:st=0:d=%.4f,afade=t=out:st=%.4f:d=%.4f"
                       % (a / 1000, b / 1000, mono, filt, fin / 1000, dur - fout / 1000, fout / 1000),
                       "-c:a", "pcm_f32le", tmp)
            # [§9.141] il volume: di solito il picco a picco_db; per un loop
            # (rumore continuo con gocce sparse) il livello medio a `rms_db`,
            # e i picchi oltre `limite_db` (dBFS) smussati da un limitatore
            if s.get("volume_originale"):  # [§9.142] come e' registrato: niente guadagno
                gain = 0.0
            elif s.get("rms_db") is not None:
                gain = s["rms_db"] - rms_db(tmp)
            else:
                gain = target - peak_db(tmp)
            post = "volume=%.2fdB" % gain if gain else "anull"
            # [§9.170] `tempo`: piu' veloce (o lento) senza cambiare l'altezza
            # (atempo), dopo tagli e dissolvenze: le dissolvenze restano dove
            # sono, accorciate con tutto il resto
            if s.get("tempo"):
                post += ",atempo=%.4f" % s["tempo"]
            if s.get("limite_db") is not None:
                post += ",alimiter=limit=%.4f:attack=2:release=40:level=false" % (10 ** (s["limite_db"] / 20))
            out = "%s_%d.mp3" % (name, k)
            # (MP3 arriva a 48 kHz: le registrazioni a 96 si ricampionano)
            # [§9.142] `kbit` per suono (la pioggia, bassa e frusciante, a 256
            # e senza il taglio degli acuti: a 128 perdeva 8 dB sopra i 16 kHz)
            kb = s.get("kbit", 128 if stereo else 96)
            # [§9.143] la frequenza dell'originale (44,1 o 48 kHz); oltre i 48 (le
            # registrazioni a 96) si ricampiona, l'MP3 non ci arriva
            rate = min(48000, _rate(src)) if src else 44100
            ffmpeg("-i", tmp, "-af", post, "-ac", "2" if stereo else "1", "-ar", str(rate), "-c:a", "libmp3lame",
                   "-b:a", "%dk" % kb, *(["-cutoff", "20000"] if s.get("kbit") else []), os.path.join(OUT, out))
            os.remove(tmp)
            size = os.path.getsize(os.path.join(OUT, out))
            total += size
            print("%-14s %4d-%4d ms  %+5.1f dB  %5d byte" % (out, a, b, gain, size))
            if loop:  # la durata decodificata, che deve essere quella del taglio
                print("   durata %.4f s (taglio %.4f s)" % (_duration(os.path.join(OUT, out)) - (2 * MARGINE if giro else 0), dur))
            files.append(out)
        manifest["sounds"][name] = {"files": files, "gain": s.get("gain", 1)}
        if "altezza" in s:  # [§9.140] +- variazione d'altezza (velocita'); se no quella di audio.js (0,07)
            manifest["sounds"][name]["pitch"] = s["altezza"]
        if loop:  # [§9.141] si ripete senza fine (audio.js ambient)
            manifest["sounds"][name]["loop"] = True
        if s.get("musica"):  # [§9.143] una parte della musica (audio.js music)
            manifest["sounds"][name]["music"] = True
        if giro:  # [§9.392] il giro dentro il file: [inizio, durata] in s (audio.js, loopStart e loopEnd)
            manifest["sounds"][name]["giro"] = giro
        if s.get("inviluppo"):  # [§9.297] il volume nel tempo, per gli effetti a tempo col suono
            manifest["sounds"][name]["envelope"] = envelope(os.path.join(OUT, files[0]))
    with open(os.path.join(OUT, "audio.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    print("game/assets/audio: %d suoni, %d file, %.1f KB" % (len(manifest["sounds"]),
          sum(len(v["files"]) for v in manifest["sounds"].values()), total / 1024))


def _layers(layers, filt, fin, fout, out):
    """[§9.174] Una variante a strati (audio.json "strati": per ogni variante
    una lista di strati): ogni strato e' un pezzo di un file d'origine ("da",
    "da_ms", "a_ms"), mono, col suo filtro ("filtro"), la sua velocita'
    ("velocita": < 1 piu' grave e piu' lungo, come un nastro rallentato), il
    suo volume ("db") e il suo ritardo ("ritardo_ms"); gli strati si sommano,
    poi il filtro del suono e le dissolvenze. Restituisce la durata (s)."""
    args, chains, labels, dur = [], [], [], 0.0
    for n, L in enumerate(layers):
        src = os.path.join(SRC, L["da"])
        rate = _rate(src)
        v = L.get("velocita", 1)
        a, b = L["da_ms"] / 1000, L["a_ms"] / 1000
        delay = L.get("ritardo_ms", 0)
        mono = "pan=mono|c0=0.5*c0+0.5*c1," if _channels(src) == 2 else ""
        lf = (L["filtro"] + ",") if L.get("filtro") else ""
        speed = "asetrate=%d,aresample=44100," % round(rate * v) if v != 1 else "aresample=44100,"
        args += ["-i", src]
        chains.append("[%d:a]atrim=start=%.4f:end=%.4f,asetpts=PTS-STARTPTS,%s%s%svolume=%.2fdB,adelay=%d|%d[l%d]"
                      % (n, a, b, mono, lf, speed, L.get("db", 0), delay, delay, n))
        labels.append("[l%d]" % n)
        dur = max(dur, (b - a) / v + delay / 1000)
    post = "%safade=t=in:st=0:d=%.4f,afade=t=out:st=%.4f:d=%.4f" % (filt, fin / 1000, dur - fout / 1000, fout / 1000)
    ffmpeg(*args, "-filter_complex", ";".join(chains) + ";%samix=inputs=%d:duration=longest:normalize=0,%s"
           % ("".join(labels), len(layers), post), "-ac", "1", "-c:a", "pcm_f32le", out)
    return dur


def _seam(path, ms, guard=1):
    """[§9.287, §9.392] Un loop gia' pronto che al giro salta (la fine non
    continua nell'inizio: un "tic" a ogni giro). La fine continua oltre se
    stessa (il suo riflesso attorno all'ultimo punto buono: stesso valore,
    stessa pendenza) e in `ms` ms lascia il posto all'inizio, con una curva
    coseno. L'ultimo ms e il primo non si usano: l'esportazione a 32 kHz ci
    lascia un'oscillazione di pochi campioni. Durata e tempo restano."""
    import math
    from array import array
    rate, ch = _rate(path), _channels(path)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = array("f")
    x.frombytes(raw)
    frames, m, n = len(x) // ch, round(rate * guard / 1000), max(1, round(rate * ms / 1000))
    p = frames - m  # da qui: la continuazione della fine
    for c in range(ch):
        last = x[(p - 1) * ch + c]
        ext = [2 * last - x[(p - 2 - i) * ch + c] for i in range(2 * m + n)]
        for i, v in enumerate(ext):
            w = 1 if i < 2 * m else 0.5 * (1 + math.cos(math.pi * (i - 2 * m) / n))
            k = ((p + i) % frames) * ch + c
            x[k] = v * w + x[k] * (1 - w)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(ch), "-i", "-",
                    "-c:a", "pcm_f32le", path + ".tmp.wav"], input=x.tobytes(), check=True)
    os.replace(path + ".tmp.wav", path)


def _margin(path):
    """[§9.392] Una parte della musica col margine: MARGINE s della fine del
    giro prima dell'inizio, e altrettanti dell'inizio dopo la fine. L'MP3
    sporca il primo e l'ultimo pezzetto del file (li' il suono comincia e
    finisce di colpo): col margine lo sporco resta fuori dal giro, che il
    gioco suona da MARGINE per la sua durata. Restituisce la durata del giro
    (s), quella vera, in campioni interi."""
    rate, ch = _rate(path), _channels(path)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-"], capture_output=True, check=True).stdout
    m = round(rate * MARGINE) * ch * 4
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(ch), "-i", "-",
                    "-c:a", "pcm_f32le", path + ".tmp.wav"], input=raw[-m:] + raw + raw[:m], check=True)
    os.replace(path + ".tmp.wav", path)
    return round(len(raw) / 4 / ch / rate, 9)


# [§9.297] Le bande dell'inviluppo: tutto il suono, i bassi (cassa, timpani,
# contrabbassi), i medi, gli acuti (piatti, campanelli, archi alti)
ENV_FPS = 30
ENV_BANDS = [("tutto", "anull"), ("basso", "lowpass=f=150,lowpass=f=150"),
             ("medio", "highpass=f=150,lowpass=f=1500"), ("alto", "highpass=f=1500,highpass=f=1500")]
ENV_RANGE = 40   # dB sotto il massimo della banda che valgono 0
HIT_RISE = 6     # dB di salita in 0,1 s per un colpo
HIT_FLOOR = 18   # dB sotto il massimo della banda oltre cui non si cercano colpi
HIT_GAP = 0.15   # s minimi fra due colpi della stessa banda


def envelope(path):
    """[§9.297] Il volume del suono nel tempo, a ENV_FPS valori al secondo,
    per banda: 0-100 (0 = ENV_RANGE dB sotto il massimo della banda, 100 = il
    massimo; RMS su 1/ENV_FPS s, mono), e i colpi di ogni banda (s): dove il
    volume sale di HIT_RISE dB in 0,1 s, non piu' di HIT_FLOOR sotto il
    massimo, a HIT_GAP s l'uno dall'altro. Gli effetti della fine della
    partita (game/src/endfx.js) li seguono."""
    n = 32000 // ENV_FPS
    out = {"fps": ENV_FPS, "colpi": {}}
    for band, af in ENV_BANDS:
        err = ffmpeg("-i", path, "-af", "aresample=32000,aformat=channel_layouts=mono,%s,asetnsamples=n=%d:p=0,"
                     "astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level" % (af, n),
                     "-f", "null", "-")
        db = [float(v) if v not in ("-inf", "inf", "nan") else -120.0
              for v in re.findall(r"lavfi\.astats\.Overall\.RMS_level=(\S+)", err)]
        db = [max(-120.0, d) for d in db]
        top = max(db)
        out[band] = [max(0, min(100, round((d - top + ENV_RANGE) * 100 / ENV_RANGE))) for d in db]
        if band == "tutto":
            continue
        hits, back = [], max(1, round(0.1 * ENV_FPS))
        for k in range(back, len(db)):
            if db[k] >= top - HIT_FLOOR and db[k] - min(db[k - back:k]) >= HIT_RISE \
                    and (k + 1 >= len(db) or db[k] >= db[k + 1]):
                t = round(k / ENV_FPS, 3)
                if not hits or t - hits[-1] >= HIT_GAP:
                    hits.append(t)
        out["colpi"][band] = hits
    return out


def _rate(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate",
                        "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip()
    return int(r or 48000)


def _duration(path):
    """La durata decodificata (i campioni che escono da ffmpeg)."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-"], capture_output=True)
    rate = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate",
                           "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip()
    return len(r.stdout) / 4 / int(rate or 48000)


def _channels(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels",
                        "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        return int(r.stdout.strip())
    except ValueError:
        return 1


if __name__ == "__main__":
    main()
