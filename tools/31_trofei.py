#!/usr/bin/env python3
"""[STUDIO.md §9.371] I disegni dei trofei che non sono icone del gioco:

  nuovi/sprites/ico_trofeo.png   la coppa del pulsante "Trofei" del menu (64 px)
  nuovi/nitide/ico_trofeo.png    la stessa a 256 px (nuovi.json "nitide")
  nuovi/sprites/logo_dv_oro.png  il logo DV (nuovi/logo/dv.png) d'oro: il
                                 premio del platino, nel menu principale

Provvisori: se l'autore li ridisegna basta sostituire i file (e non rifarli).
Serve solo Pillow. Uso: python3 tools/31_trofei.py
"""
import os
from PIL import Image, ImageDraw, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NUOVI = os.path.join(ROOT, "nuovi")
SPRITES = os.path.join(NUOVI, "sprites")


def coppa(size, ss=8):
    """Una coppa nera su fondo trasparente (unita' 0-64, ss volte piu' fitta)."""
    k = size * ss / 64
    mask = Image.new("L", (size * ss, size * ss), 0)
    d = ImageDraw.Draw(mask)
    r = lambda *v: [x * k for x in v]
    # i manici: due anelli dietro la coppa
    d.ellipse(r(6, 12, 28, 34), outline=255, width=round(4 * k))
    d.ellipse(r(36, 12, 58, 34), outline=255, width=round(4 * k))
    # la coppa: il bordo, il corpo dritto, il fondo tondo
    d.rounded_rectangle(r(14, 7, 50, 13), radius=2 * k, fill=255)
    d.rectangle(r(17, 10, 47, 24), fill=255)
    d.pieslice(r(17, 6, 47, 42), 0, 180, fill=255)
    # lo stelo e la base
    d.polygon([(x * k, y * k) for x, y in ((29, 40), (35, 40), (37, 50), (27, 50))], fill=255)
    d.rounded_rectangle(r(19, 49, 45, 57), radius=2 * k, fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.putalpha(mask)
    return out


def dv_oro(width=240):
    """Il DV ritagliato, con l'oro sfumato dall'alto in basso."""
    src = Image.open(os.path.join(NUOVI, "logo", "dv.png")).convert("RGBA")
    white = Image.new("RGBA", src.size, (255, 255, 255, 255))
    grey = Image.alpha_composite(white, src).convert("RGB").split()[1]  # il verde: 0 nel rosso scuro, 255 nel bianco
    mask = ImageOps.invert(grey).point(lambda v: 0 if v < 24 else v)
    box = mask.getbbox()
    mask = mask.crop(box)
    h = round(width * mask.height / mask.width)
    mask = mask.resize((width, h), Image.LANCZOS)
    stops = [(0, (250, 226, 140)), (0.45, (214, 164, 48)), (0.55, (188, 134, 30)), (1, (236, 196, 92))]
    grad = Image.new("RGB", (1, h))
    for y in range(h):
        t = y / (h - 1)
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                u = (t - a) / (b - a)
                grad.putpixel((0, y), tuple(round(p + (q - p) * u) for p, q in zip(ca, cb)))
                break
    out = grad.resize((width, h)).convert("RGBA")
    out.putalpha(mask)
    return out


if __name__ == "__main__":
    coppa(64).save(os.path.join(SPRITES, "ico_trofeo.png"))
    coppa(256, 4).save(os.path.join(NUOVI, "nitide", "ico_trofeo.png"))
    dv_oro().save(os.path.join(SPRITES, "logo_dv_oro.png"))
    print("ico_trofeo.png (64 e 256), logo_dv_oro.png")
