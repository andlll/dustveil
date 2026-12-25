// Disegno "alla GameMaker": stato corrente (alpha, colore, font,
// allineamenti, blend) e le funzioni draw_* usate dal gioco [C, censimento
// in data/functions.json]. Serve a portare il codice di disegno delle
// interfacce (Draw GUI) riga per riga, con gli stessi numeri.
//
// Semantica [I, runner GMS 1.x, da confermare a occhio sugli screenshot]:
// - draw_set_alpha vale per primitive, testo e draw_sprite; draw_sprite_ext
//   usa invece l'alpha che riceve;
// - nei draw_*_colour col1 e' il centro (cerchi, ellissi, rettangoli
//   arrotondati) o il primo estremo (linee), col2 il bordo o l'altro estremo;
// - cerchi a 24 segmenti (draw_set_circle_precision predefinito). [§6.1
//   n.84, decisione dell'autore] qui le curve hanno segmenti di ~6 px (da 16
//   a 96 per giro) e i bordi di cerchi, ellissi e rettangoli arrotondati
//   sono sfumati su 1 px (antialiasing per vertice: il canvas WebGL non ha
//   il multisampling), invece della scalettatura dell'originale;
// - nel testo "#" va a capo; un numero si scrive senza decimali se intero,
//   altrimenti con 2 (string() di GMS);
// - altezza di riga: l'altezza massima dei glifi del font.

import { packColor } from "./gl.js";
import { drawSprite } from "./sprites.js";
import { dcos, dhypot, dsin } from "./dmath.js"; // §9.152

// segmenti per un giro di raggio r (pixel della proiezione corrente)
const segments = (r) => Math.max(16, Math.min(96, Math.ceil((2 * Math.PI * r) / 6)));
const AA = 0.5; // meta' della sfumatura del bordo, in pixel
// [§9.373] gli appoggi di _polyN: punti, normali dei lati, contorno interno
// ed esterno; e gli angoli gia' calcolati di cerchi e angoli arrotondati (per
// numero di lati: [cos, sin, cos, sin, ...])
let PX, PY, EX, EY, IX, IY, OX, OY;
const room = (n) => { if (!PX || PX.length < n) [PX, PY, EX, EY, IX, IY, OX, OY] = Array.from({ length: 8 }, () => new Float64Array(Math.max(256, n))); };
room(256);
const ARCS = new Map(), CORNERS = new Map();
function arc(seg) {
  let t = ARCS.get(seg);
  if (!t) {
    ARCS.set(seg, (t = new Float64Array(seg * 2)));
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; t[2 * i] = dcos(a); t[2 * i + 1] = dsin(a); }
  }
  return t;
}
// i 4 angoli (da in basso a destra, in senso orario), q lati ciascuno
function corners(q) {
  let t = CORNERS.get(q);
  if (!t) {
    CORNERS.set(q, (t = new Float64Array(8 * (q + 1))));
    let k = 0;
    for (const a0 of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      for (let i = 0; i <= q; i++) { const a = a0 + (i / q) * (Math.PI / 2); t[k++] = dcos(a); t[k++] = dsin(a); }
    }
  }
  return t;
}

export function gmString(v) {
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (v === undefined || v === null) return "undefined";
  return String(v);
}

// [§9.47] I font (Cinzel, tools/05_atlas.py FONT_CHARS) hanno l'ASCII, le
// lettere accentate e i segni delle traduzioni; qui restano solo gli spazi
// speciali.
const SUBST = { "\u00a0": " ", "\u202f": " " };
const SUBST_RE = new RegExp("[" + Object.keys(SUBST).join("") + "]", "g");
export const plain = (s) => s.replace(SUBST_RE, (ch) => SUBST[ch]);

// [§7.14] quanto resta del bianco dei pannelli sopra il vetro
const GLASS_TINT = 0.65;

// [§9.304] Il foglio del font per `need` pixel veri per pixel di testo
// (densita' dello schermo x scala del testo): il piu' piccolo dei fogli hi
// (tools/05_atlas.py FONT_HI: 1,5x e 2x) che basta, il piu' grande se non
// ne basta nessuno; a 1 o meno il foglio a 1x. {sprite, k, glyphs (null:
// quelli del foglio a 1x)}.
export function fontSheet(f, need) {
  const base = { sprite: f.sprite, k: 1, glyphs: null };
  if (!f.hi || !f.hi.length || need <= 1.01) return base;
  let best = null;
  for (const h of f.hi) {
    if (h.k >= need - 0.01 && (!best || h.k < best.k)) best = h;
  }
  if (!best) for (const h of f.hi) if (!best || h.k > best.k) best = h;
  return best;
}

export class Draw {
  constructor(r, assets) {
    this.r = r;
    this.a = assets;
    this.alpha = 1;
    this.colour = 0xffffff;
    this.font = null;
    this.halign = "left";
    this.justify = false; // §9.136: testo giustificato (textExt, con larghezza, allineato a sinistra)
    this.valign = "top";
  }

  // Inizio di una fase di disegno. In GMS lo stato (alpha, colore, font,
  // allineamenti) non si azzera mai: resta quello lasciato dall'ultimo
  // evento, anche fra un fotogramma e l'altro [I], e il gioco ci conta (la
  // percentuale nella scheda del centro e' nera perche' il manager e il
  // centro stesso finiscono con draw_set_colour(c_black)). Qui si
  // ripristina solo il blend, che il renderer azzera a ogni fotogramma.
  reset() {
    this.r.setBlend("normal");
  }

  // §7.14: la superficie sfocata per i pannelli di vetro (null: niente vetro)
  setGlass(t) { this.glass = this._glassTex = t || null; }
  // [Richiesta dell'autore] lo sfondo del vetro e' il mondo: un pannello
  // sopra qualcosa disegnato nel Draw GUI (la mappa della campagna) lo
  // "tagliava". refreshGlass() lo ricattura dallo schermo cosi' com'e' ora
  // (glassGrab: app.js), se il vetro e' attivo.
  refreshGlass() { if (this._glassTex && this.glassGrab) this.setGlass(this.glassGrab()); }

  // Schede descrittive di pulsanti e unita' (in basso a sinistra, x=20)
  // [Correzione decisa dall'autore, §6.1 n.85]: con la minimappa aperta
  // nell'originale la coprivano; qui si spostano alla sua destra, oltre i
  // suoi tre pulsanti, traslando la proiezione GUI fra Begin ed End.
  tooltipBegin(w) {
    const g = w.g;
    // [§7.1, segnalazione dell'autore] il testo delle schede (pulsanti di
    // costruzione, produzione, comportamento) prendeva il colore rimasto
    // dal disegno precedente: a volte bianco, su fondo bianco. Sempre nero.
    this.setColour(0);
    this._tipProj = null;
    if (w.room === "menu" || g.minim !== 1) return;
    const ox = w.roomW / g.sz + 60;
    const [x, y, pw, ph] = this.r.proj;
    this._tipProj = [x, y, pw, ph];
    this.r.setProjection(x - ox, y, pw, ph);
  }

  tooltipEnd() {
    if (this._tipProj) this.r.setProjection(...this._tipProj);
    this._tipProj = null;
  }

  setAlpha(a) { this.alpha = a; }
  setColour(col) { this.colour = col; }
  setFont(name) { this.font = name; }
  setHalign(h) { this.halign = h; }
  setValign(v) { this.valign = v; }
  setBlend(mode) { this.r.setBlend(mode); }

  // ------------------------------------------------------------ primitive

  _white() {
    const fr = this.a.frame("__white", 0);
    if (!fr) return null;
    const [u, v] = fr.f.rect;
    return { t: fr.tex, u: u + 4, v: v + 4 };
  }

  _tri(x0, y0, x1, y1, x2, y2, c0, c1, c2) {
    const w = this._white();
    if (!w) return;
    this.r.quad(w.t, x0, y0, x1, y1, x2, y2, x2, y2, w.u, w.v, w.u, w.v, c0, c1, c2, c2);
  }

  _quad(x0, y0, x1, y1, x2, y2, x3, y3, c0, c1, c2, c3) {
    const w = this._white();
    if (!w) return;
    this.r.quad(w.t, x0, y0, x1, y1, x2, y2, x3, y3, w.u, w.v, w.u, w.v, c0, c1, c2, c3);
  }

  _line(x1, y1, x2, y2, width, c1, c2) {
    const dx = x2 - x1, dy = y2 - y1, len = dhypot(dx, dy) || 1;
    const nx = (-dy / len) * width / 2, ny = (dx / len) * width / 2;
    this._quad(x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny, c1, c2, c2, c1);
  }

  // Poligono convesso: ventaglio dal centro (colore cIn) al contorno (cOut),
  // oppure solo il contorno di 1 px se outline. Bordi sfumati (AA): il
  // ventaglio arriva mezzo pixel dentro il contorno, poi una striscia va
  // da cOut a trasparente fino a mezzo pixel fuori (colori premoltiplicati:
  // trasparente = 0, va bene anche col blend additivo).
  _poly(cx, cy, pts, cIn, cOut, outline) {
    room(pts.length);
    for (let k = 0; k < pts.length; k++) { PX[k] = pts[k][0]; PY[k] = pts[k][1]; }
    this._polyN(cx, cy, pts.length, cIn, cOut, outline);
  }

  // [§9.373] gli stessi conti coi punti in PX, PY (i primi m) e gli appoggi
  // riusati, senza un array per punto: barre della vita, cerchi delle unita'
  // e minimappa sono migliaia di punti a fotogramma
  _polyN(cx, cy, m, cIn, cOut, outline) {
    const w = this._white();
    if (!w) return;
    let n = 0;
    for (let k = 0; k < m; k++) {
      const x = PX[k], y = PY[k];
      if (n && !(Math.abs(PX[n - 1] - x) > 1e-6 || Math.abs(PY[n - 1] - y) > 1e-6)) continue;
      PX[n] = x; PY[n++] = y;
    }
    if (n > 2 && Math.abs(PX[0] - PX[n - 1]) < 1e-6 && Math.abs(PY[0] - PY[n - 1]) < 1e-6) n--;
    if (n < 3) return;
    // normali uscenti dei lati, poi dei vertici (con la correzione dello
    // spigolo, limitata)
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, ax = PX[i], ay = PY[i], bx = PX[j], by = PY[j];
      const len = dhypot(bx - ax, by - ay) || 1;
      let nx = (by - ay) / len, ny = -(bx - ax) / len;
      if (nx * ((ax + bx) / 2 - cx) + ny * ((ay + by) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
      EX[i] = nx; EY[i] = ny;
    }
    for (let i = 0; i < n; i++) {
      const h = i ? i - 1 : n - 1, bx = EX[i], by = EY[i];
      let nx = EX[h] + bx, ny = EY[h] + by;
      const len = dhypot(nx, ny) || 1;
      nx /= len; ny /= len;
      const k = Math.min(2, 1 / Math.max(0.5, nx * bx + ny * by)), px = PX[i], py = PY[i];
      if (outline) {
        IX[i] = px - nx * 2 * AA * k; IY[i] = py - ny * 2 * AA * k;
        OX[i] = px + nx * 2 * AA * k; OY[i] = py + ny * 2 * AA * k;
      } else {
        IX[i] = px - nx * AA * k; IY[i] = py - ny * AA * k;
        OX[i] = px + nx * AA * k; OY[i] = py + ny * AA * k;
      }
    }
    const r = this.r, { t, u, v } = w;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const ix = IX[i], iy = IY[i], jx = IX[j], jy = IY[j], ox = OX[i], oy = OY[i], qx = OX[j], qy = OY[j];
      if (outline) {
        // contorno di 1 px: profilo a triangolo, trasparente-pieno-trasparente
        const ax = PX[i], ay = PY[i], bx = PX[j], by = PY[j];
        r.quad(t, ix, iy, jx, jy, bx, by, ax, ay, u, v, u, v, 0, 0, cOut, cOut);
        r.quad(t, ax, ay, bx, by, qx, qy, ox, oy, u, v, u, v, cOut, cOut, 0, 0);
      } else {
        r.quad(t, cx, cy, ix, iy, jx, jy, jx, jy, u, v, u, v, cIn, cOut, cOut, cOut);
        r.quad(t, ix, iy, jx, jy, qx, qy, ox, oy, u, v, u, v, cOut, cOut, 0, 0);
      }
    }
  }

  // [§9.373] tutto fuori da quello che si sta disegnando (la view, o lo
  // schermo per l'interfaccia), coi 2 px dei bordi sfumati: niente da fare
  // (le barre della vita di chi combatte fuori dallo schermo)
  _off(l, t, rgt, btm) {
    const p = this.r.proj;
    return !!p && (rgt + 3 < p[0] || l - 3 > p[0] + p[2] || btm + 3 < p[1] || t - 3 > p[1] + p[3]);
  }

  // [Richiesta dell'autore] Barra della vita a pillola, coerente con i
  // pannelli arrotondati dell'interfaccia: un fondo nero arrotondato che
  // fa da bordo di 1 px e dentro la parte piena (`col`), arrotondata anche
  // lei. Occupa i pixel delle barre rettangolari dell'originale: 50 di vita
  // da `x1`, 7 di altezza da `y1` (draw_rectangle include l'ultimo pixel).
  // Con l'interfaccia di vetro (glassStyle, app.js) niente sfocatura (a 8 px
  // non si vedrebbe e le barre sono nel mondo, prima della copia sfocata),
  // solo l'aspetto: fondo scuro semitrasparente, bordo chiaro e un riflesso
  // nella meta' alta della parte piena.
  lifeBar(x1, y1, frac, col) {
    const f = Math.max(0, Math.min(1, frac)), W = 51, H = 8, a0 = this.alpha;
    const fw = f > 0 ? Math.max(2, W * f) : 0;
    if (!this.glassStyle) {
      this.roundrectColourExt(x1 - 1, y1 - 1, x1 + W + 1, y1 + H + 1, H + 2, H + 2, 0, 0, false);
      if (fw) this.roundrectColourExt(x1, y1, x1 + fw, y1 + H, H, H, col, col, false);
      return;
    }
    this.alpha = a0 * 0.55;
    this.roundrectColourExt(x1 - 1, y1 - 1, x1 + W + 1, y1 + H + 1, H + 2, H + 2, 0, 0, false);
    this.alpha = a0;
    if (fw) this.roundrectColourExt(x1, y1, x1 + fw, y1 + H, H, H, col, col, false);
    if (fw > 5) {
      this.alpha = a0 * 0.22; // [autore] riflesso smorzato (era 0,4)
      this.roundrectColourExt(x1 + 2, y1 + 1, x1 + fw - 2, y1 + H / 2, H / 2, H / 2, 0xffffff, 0xffffff, false);
    }
    this.alpha = a0 * 0.45;
    this.roundrectColourExt(x1 - 1, y1 - 1, x1 + W + 1, y1 + H + 1, H + 2, H + 2, 0xffffff, 0xffffff, true);
    this.alpha = a0;
  }

  rectangle(x1, y1, x2, y2, outline = false) {
    const col = packColor(this.colour, this.alpha);
    this.rectangleColour(x1, y1, x2, y2, col, col, col, col, outline, true);
  }

  rectangleColour(x1, y1, x2, y2, c1, c2, c3, c4, outline = false, packed = false) {
    const p = packed ? (x) => x : (x) => packColor(x, this.alpha);
    const [a, b, cc, d] = [p(c1), p(c2), p(c3), p(c4)];
    const l = Math.min(x1, x2), rgt = Math.max(x1, x2) + 1, t = Math.min(y1, y2), btm = Math.max(y1, y2) + 1;
    if (outline) {
      this._line(l, t + 0.5, rgt, t + 0.5, 1, a, b);
      this._line(rgt - 0.5, t, rgt - 0.5, btm, 1, b, cc);
      this._line(rgt, btm - 0.5, l, btm - 0.5, 1, cc, d);
      this._line(l + 0.5, btm, l + 0.5, t, 1, d, a);
    } else {
      this._quad(l, t, rgt, t, rgt, btm, l, btm, a, b, cc, d);
    }
  }

  // [§7.14, richiesta dell'autore] Vetro: i pannelli bianchi semitrasparenti
  // dell'interfaccia (rettangoli arrotondati e cerchi pieni) mostrano sotto
  // di se' il mondo sfocato, piegato verso l'interno vicino al bordo come da
  // una lente, con un riflesso sul bordo; il bianco sopra e' piu' leggero
  // (GLASS_TINT). `glass` e' la superficie sfocata grande come lo schermo
  // (app.js), null se l'opzione e' spenta.
  _glass(l, t, rgt, btm, rad, c1, c2, outline) {
    const g = this.glass;
    if (!g || outline || c1 !== 0xffffff || c2 !== 0xffffff || this.alpha >= 0.95 || this.alpha <= 0.05) return false;
    // [§9.111] glassBlend e glassFrost (se ci sono) decidono quanto vetro
    // sfocato copre il mondo e quanta brina ha, invece dell'alpha (la
    // minimappa: sfocata come a 0,69 ma chiara come a 0,19)
    const R = this.r, pw = R.proj[2], ph = R.proj[3], a = this.glassBlend ?? Math.min(1, this.alpha / 0.69);
    const frost = this.glassFrost ?? 0.3;
    R.pass("glass", l - 2, t - 2, rgt + 2, btm + 2, (gl, U, tex) => {
      gl.uniform1i(U.uBg, tex(g));
      gl.uniform4f(U.uBox, (l + rgt) / 2, (t + btm) / 2, (rgt - l) / 2, (btm - t) / 2);
      gl.uniform1f(U.uR, Math.min(rad, (rgt - l) / 2, (btm - t) / 2));
      gl.uniform2f(U.uScale, 1 / pw, 1 / ph);
      gl.uniform1f(U.uAlpha, a);
      gl.uniform1f(U.uFrost, frost);
    });
    return true;
  }

  // [§9.306, richiesta dell'autore] Uno sprite di vetro, come i pulsanti:
  // la forma dalla distanza dal bordo nell'alpha di `sdf` (gl.js glassSdf;
  // `spread` texel = 0,5), alta `h` px con l'angolo in alto a sinistra in
  // (x, y). Col vetro spento (o senza lo sfondo sfocato) `plain`, bianco,
  // con l'alpha dei pannelli senza vetro.
  glassShape(sdf, plain, x, y, h, spread, alpha = this.alpha) {
    const fr = this.a.frame(sdf, 0);
    if (!fr) return;
    const sc = h / fr.s.height;
    const [tx, ty, tw, th] = fr.f.trim;
    const q = [x + tx * sc, y + ty * sc, x + (tx + tw) * sc, y + (ty + th) * sc];
    const g = this.glass;
    if (!g) {
      drawSprite(this.r, this.a, plain, 0, x + fr.s.origin[0] * sc, y + fr.s.origin[1] * sc, sc, sc, 0, 0xffffff, alpha * GLASS_TINT);
      return;
    }
    const R = this.r, [u, v, w, hh] = fr.f.rect, T = fr.tex;
    R.pass("glassSdf", q[0], q[1], q[2], q[3], (gl, U, tex) => {
      gl.uniform1i(U.uBg, tex(g));
      gl.uniform1i(U.uSdf, tex(T));
      gl.uniform4f(U.uQuad, ...q);
      gl.uniform4f(U.uUV, u / T.width, v / T.height, (u + w) / T.width, (v + hh) / T.height);
      gl.uniform2f(U.uTexel, 1 / T.width, 1 / T.height);
      gl.uniform1f(U.uSpread, spread * sc);
      gl.uniform1f(U.uEdge, Math.max(2, Math.min(16, h / 28)));
      gl.uniform2f(U.uScale, 1 / R.proj[2], 1 / R.proj[3]);
      gl.uniform1f(U.uAlpha, this.glassBlend ?? Math.min(1, alpha / 0.69));
      gl.uniform1f(U.uFrost, this.glassFrost ?? 0.3);
      gl.uniform1f(U.uTint, alpha * GLASS_TINT);
    });
  }

  roundrectColourExt(x1, y1, x2, y2, xrad, yrad, c1, c2, outline = false) {
    const l = Math.min(x1, x2), rgt = Math.max(x1, x2), t = Math.min(y1, y2), btm = Math.max(y1, y2);
    if (this._off(l, t, rgt, btm)) return; // §9.373
    // raggi limitati a meta' lato (con raggio piu' grande gli angoli si
    // sovrapporrebbero) [I]
    const rx = Math.min(xrad / 2, (rgt - l) / 2), ry = Math.min(yrad / 2, (btm - t) / 2);
    if (this._glass(l, t, rgt, btm, Math.min(rx, ry), c1, c2, outline)) {
      const a0 = this.alpha;
      this.alpha = a0 * GLASS_TINT;
      this.glass = null;
      this.roundrectColourExt(x1, y1, x2, y2, xrad, yrad, c1, c2, outline);
      this.glass = this._glassTex;
      this.alpha = a0;
      return;
    }
    const q = Math.max(4, Math.ceil(segments(Math.max(rx, ry)) / 4)), T = corners(q), m = q + 1;
    for (let k = 0; k < 4 * m; k++) {
      PX[k] = (k < m || k >= 3 * m ? rgt - rx : l + rx) + T[2 * k] * rx;
      PY[k] = (k < 2 * m ? btm - ry : t + ry) + T[2 * k + 1] * ry;
    }
    this._polyN((l + rgt) / 2, (t + btm) / 2, 4 * m, packColor(c1, this.alpha), packColor(c2, this.alpha), outline);
  }

  ellipseColour(x1, y1, x2, y2, c1, c2, outline = false) {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
    if (this._off(cx - rx, cy - ry, cx + rx, cy + ry)) return; // §9.373
    if (Math.abs(rx - ry) < 0.5 && this._glass(cx - rx, cy - ry, cx + rx, cy + ry, rx, c1, c2, outline)) { // §7.14
      const a0 = this.alpha;
      this.alpha = a0 * GLASS_TINT;
      this.glass = null;
      this.ellipseColour(x1, y1, x2, y2, c1, c2, outline);
      this.glass = this._glassTex;
      this.alpha = a0;
      return;
    }
    const seg = segments(Math.max(rx, ry)), T = arc(seg);
    for (let i = 0; i < seg; i++) { PX[i] = cx + T[2 * i] * rx; PY[i] = cy + T[2 * i + 1] * ry; }
    this._polyN(cx, cy, seg, packColor(c1, this.alpha), packColor(c2, this.alpha), outline);
  }

  circleColour(x, y, r, c1, c2, outline = false) {
    this.ellipseColour(x - r, y - r, x + r, y + r, c1, c2, outline);
  }

  circle(x, y, r, outline = false) {
    this.circleColour(x, y, r, this.colour, this.colour, outline);
  }

  lineColour(x1, y1, x2, y2, c1, c2) {
    this._line(x1, y1, x2, y2, 1, packColor(c1, this.alpha), packColor(c2, this.alpha));
  }

  lineWidthColour(x1, y1, x2, y2, w, c1, c2) {
    this._line(x1, y1, x2, y2, w, packColor(c1, this.alpha), packColor(c2, this.alpha));
  }

  // Linea tratteggiata: tratti di `dash` px separati da `gap`, dal primo
  // estremo.
  dashedLine(x1, y1, x2, y2, w, col, dash = 14, gap = 10, aa = false) {
    const len = dhypot(x2 - x1, y2 - y1);
    if (len < 0.5) return;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len, c = packColor(col, this.alpha);
    for (let s = 0; s < len; s += dash + gap) {
      const e = Math.min(len, s + dash);
      if (aa) this._lineAA(x1 + ux * s, y1 + uy * s, x1 + ux * e, y1 + uy * e, w, c);
      else this._line(x1 + ux * s, y1 + uy * s, x1 + ux * e, y1 + uy * e, w, c, c);
    }
  }

  // [§9.110] Un segmento coi bordi sfumati: il pieno largo w - 2*AA, poi ai
  // lati e oltre i due capi una fascia di 2*AA px che va a trasparente
  // (colori premoltiplicati: trasparente = 0). 9 quad invece di 1.
  _lineAA(x1, y1, x2, y2, w, c) {
    const dx = x2 - x1, dy = y2 - y1, len = dhypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const h = Math.max(0, w / 2 - AA), f = h + 2 * AA, e = 2 * AA;
    const P = (x, y, a, t) => [x + nx * a + ux * t, y + ny * a + uy * t];
    const side = (x, y, t) => [P(x, y, f, t), P(x, y, h, t), P(x, y, -h, t), P(x, y, -f, t)];
    const [o1, a1, a4, o4] = side(x1, y1, 0), [o2, a2, a3, o3] = side(x2, y2, 0);
    const [p1, s1, s4, p4] = side(x1, y1, -e), [q2, t2, t3, q3] = side(x2, y2, e);
    this._quad(...a1, ...a2, ...a3, ...a4, c, c, c, c);
    this._quad(...o1, ...o2, ...a2, ...a1, 0, 0, c, c);
    this._quad(...a4, ...a3, ...o3, ...o4, c, c, 0, 0);
    // i capi
    this._quad(...a1, ...a4, ...s4, ...s1, c, c, 0, 0);
    this._quad(...o1, ...a1, ...s1, ...p1, 0, c, 0, 0);
    this._quad(...a4, ...o4, ...p4, ...s4, c, 0, 0, 0);
    this._quad(...a2, ...a3, ...t3, ...t2, c, c, 0, 0);
    this._quad(...o2, ...a2, ...t2, ...q2, 0, c, 0, 0);
    this._quad(...a3, ...o3, ...q3, ...t3, c, 0, 0, 0);
  }

  // [§9.110] Contorno di un rettangolo arrotondato con un raggio per angolo
  // (in alto a sinistra, in alto a destra, in basso a destra, in basso a
  // sinistra): il riquadro della view nella minimappa, che negli angoli
  // della minimappa ne segue la curva
  roundRectRadii(x1, y1, x2, y2, radii, col, outline = true) {
    const l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), b = Math.max(y1, y2);
    const lim = Math.min((r - l) / 2, (b - t) / 2);
    const [ra, rb, rc, rd] = radii.map((v) => Math.max(0, Math.min(lim, v)));
    const pts = [];
    const corner = (cx, cy, rad, a0) => {
      const q = Math.max(2, Math.ceil(segments(Math.max(rad, 1)) / 4));
      for (let i = 0; i <= q; i++) {
        const a = a0 + (i / q) * (Math.PI / 2);
        pts.push([cx + dcos(a) * rad, cy + dsin(a) * rad]);
      }
    };
    corner(r - rc, b - rc, rc, 0);
    corner(l + rd, b - rd, rd, Math.PI / 2);
    corner(l + ra, t + ra, ra, Math.PI);
    corner(r - rb, t + rb, rb, Math.PI * 1.5);
    const p = packColor(col, this.alpha);
    this._poly((l + r) / 2, (t + b) / 2, pts, p, p, outline);
  }

  // [Richiesta dell'autore] Punto di raccolta di un edificio che produce
  // unita', al posto della freccia (director_blue) e della linea piena
  // dell'originale: una linea bianca tratteggiata da (x0, y0) al punto,
  // disegnata a terra sotto edifici e unita' (rallyLine, nel drawBelow:
  // World.draw), e la bandierina arancione animata (rallyFlag: rflag, la
  // stessa del presidio alleato; bflag e' delle torri nemiche; 0,1
  // fotogrammi per passo) in trasparenza, sopra (Draw End). `step`: il
  // passo corrente, per l'animazione.
  // [§9.110, richiesta dell'autore] tratti coi bordi sfumati (antialiasing):
  // prima quad netti, a scalini sulle diagonali
  rallyLine(x0, y0, fx, fy) { this.dashedLine(x0, y0, fx, fy, 2, 0xffffff, 14, 10, true); }

  rallyFlag(fx, fy, step) {
    const n = this.a.sprites.rflag ? this.a.sprites.rflag.frames.length : 1;
    this.spriteExt("rflag", Math.floor(step * 0.1) % n, fx, fy, 1, 1, 0, 0xffffff, 0.6 * this.alpha);
  }

  triangleColour(x1, y1, x2, y2, x3, y3, c1, c2, c3, outline = false) {
    const [a, b, cc] = [c1, c2, c3].map((x) => packColor(x, this.alpha));
    if (outline) {
      this._line(x1, y1, x2, y2, 1, a, b);
      this._line(x2, y2, x3, y3, 1, b, cc);
      this._line(x3, y3, x1, y1, 1, cc, a);
    } else {
      this._tri(x1, y1, x2, y2, x3, y3, a, b, cc);
    }
  }

  // --------------------------------------------------------------- sprite

  sprite(name, sub, x, y) {
    drawSprite(this.r, this.a, name, sub, x, y, 1, 1, 0, 0xffffff, this.alpha);
  }

  spriteExt(name, sub, x, y, xs, ys, rot, col, alpha) {
    drawSprite(this.r, this.a, name, sub, x, y, xs, ys, rot, col, alpha);
  }

  // ---------------------------------------------------------------- testo

  _font() {
    return this.a.atlas.fonts[this.font] || null;
  }

  _lines(str, sep, width) {
    const f = this._font();
    const lines = plain(gmString(str)).split(/#|\n/);
    if (width === undefined || width < 0 || !f) return lines;
    const out = [];
    for (const line of lines) {
      let cur = "";
      for (const word of line.split(" ")) {
        const next = cur ? cur + " " + word : word;
        if (cur && this._width(next, f) > width) {
          out.push(cur);
          cur = word;
        } else {
          cur = next;
        }
      }
      out.push(cur);
    }
    return out;
  }

  _width(line, f) {
    let w = 0;
    for (const ch of line) {
      const g = f.glyphs[ch.charCodeAt(0)];
      if (g) w += g[4];
    }
    return w;
  }

  // Quanto allargare una scheda (pannello in basso a sinistra, testi da
  // x=40, scorciatoia allineata a destra) perche' ci stiano titolo,
  // descrizione su una riga e scorciatoia: 0 se ci stanno gia', come in
  // inglese; serve ai testi tradotti piu' lunghi.
  panelExtra(right, title, desc, shortcut) {
    const font = this.font;
    this.setFont("GUI_1");
    const tw = this.stringWidth(title), sw = shortcut ? this.stringWidth(shortcut) : 0;
    this.setFont("overdue");
    const dw = desc ? this.stringWidth(desc) : 0;
    this.setFont(font);
    return Math.max(0, Math.ceil(Math.max(40 + dw + 20, 40 + tw + 30 + sw + 20) - right));
  }

  stringWidth(str) {
    const f = this._font();
    return f ? Math.max(...this._lines(str).map((l) => this._width(l, f))) : 0;
  }

  stringHeight(str) {
    return this.stringHeightExt(str, -1, -1);
  }

  stringHeightExt(str, sep, width) {
    const f = this._font();
    if (!f) return 0;
    const lh = sep === undefined || sep < 0 ? f.height : sep;
    return this._lines(str, sep, width).length * lh;
  }

  text(x, y, str) {
    this.textExt(x, y, str, -1, -1);
  }

  // draw_text_transformed (solo scala, senza rotazione): il menu di pausa
  // scrive un po' piu' piccolo dei font del gioco (§6.1 n.87)
  textTransformed(x, y, str, scale) {
    this.textExt(x, y, str, -1, -1, scale);
  }

  textExt(x, y, str, sep, width, scale = 1) {
    const f = this._font();
    if (!f) return;
    // [§9.304] il foglio che basta per i pixel veri (fontSheet); posizioni
    // arrotondate ai pixel veri, non a quelli CSS (con 1,25 o 1,5 le lettere
    // cadevano fra due pixel)
    const dens = this.r.pixelScale ? this.r.pixelScale() : 1;
    const sh = fontSheet(f, dens * scale);
    let fr = sh.k !== 1 ? this.a.frame(sh.sprite, 0) : null;
    const hi = fr ? sh : null;
    if (!fr) fr = this.a.frame(f.sprite, 0);
    if (!fr) return;
    const snap = (v) => Math.round(v * dens) / dens;
    const [ou, ov] = fr.f.rect;
    const lh = (sep === undefined || sep < 0 ? f.height : sep) * scale;
    const wrap = width === undefined || width < 0 ? width : width / scale;
    // [§9.136] giustificato: ogni riga andata a capo (non l'ultima di un
    // paragrafo, ne' una parola sola) si allarga fino a `width` distribuendo
    // lo spazio in piu' fra le parole
    const just = this.justify && wrap > 0 && this.halign === "left";
    const lines = [], full = [];
    if (just) {
      for (const para of plain(gmString(str)).split(/#|\n/)) {
        const ls = this._lines(para, sep, wrap);
        ls.forEach((l, k) => { lines.push(l); full.push(k < ls.length - 1 && l.includes(" ")); });
      }
    } else lines.push(...this._lines(str, sep, wrap));
    const total = lines.length * lh;
    let yy = this.valign === "middle" ? y - total / 2 : this.valign === "bottom" ? y - total : y;
    const col = packColor(this.colour, this.alpha);
    lines.forEach((line, n) => {
      const w = this._width(line, f) * scale;
      let xx = this.halign === "center" ? x - w / 2 : this.halign === "right" ? x - w : x;
      xx = snap(xx);
      const gap = full[n] ? (width - w) / (line.split(" ").length - 1) : 0;
      const yr = snap(yy);
      for (const ch of line) {
        const code = ch.charCodeAt(0);
        const g = f.glyphs[code];
        if (!g) continue;
        const shift = g[4];
        // a 1x [x, y, w, h, avanzamento, off, yoff]; nei fogli hi [x, y, w,
        // h, off, yoff] in pixel del foglio, disegnati a 1/k
        const h = hi ? hi.glyphs[code] : null;
        const [gx, gy, gw, gh] = h || g;
        const q = h ? scale / hi.k : scale;
        const off = h ? h[4] : g[5], yoff = (h ? h[5] : g[6]) || 0;
        if (gw > 0 && gh > 0 && (h || !hi)) {
          const x0 = gap ? snap(xx + off * q) : xx + off * q, y0 = yr + yoff * q, x1 = x0 + gw * q, y1 = y0 + gh * q;
          this.r.quad(fr.tex, x0, y0, x1, y0, x1, y1, x0, y1, ou + gx, ov + gy, ou + gx + gw, ov + gy + gh, col);
        }
        xx += shift * scale + (ch === " " ? gap : 0);
      }
      yy += lh;
    });
  }
}
