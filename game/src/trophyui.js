// [§9.371] Il disegno dei trofei (trophies.js): la pagina del menu principale
// (menu.js: il cerchio con la coppa in basso a destra) e gli avvisi che escono
// dal bordo basso, a destra, quando se ne ottiene uno ("Le farei uscire fuori
// dal basso a destra", l'autore). In partita quell'angolo e' libero: la
// minimappa e le schede sono a sinistra.

import { c, makeColourRgb } from "./colours.js";
import { tr } from "./i18n.js";
import { audio } from "./audio.js";
import { TROPHIES, GRADES, byId, earnedCount, isHidden } from "./trophies.js";

const METAL = {
  bronze: [makeColourRgb(150, 88, 42), makeColourRgb(214, 154, 102)],
  silver: [makeColourRgb(126, 134, 146), makeColourRgb(214, 220, 228)],
  gold: [makeColourRgb(178, 126, 24), makeColourRgb(248, 212, 104)],
  platinum: [makeColourRgb(70, 132, 158), makeColourRgb(198, 234, 246)],
  locked: [makeColourRgb(150, 150, 150), makeColourRgb(206, 206, 206)],
};
export const GRADE_LABEL = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };
export const TABS = ["Campaign", "Skirmish and career"];
const LOCKED_TEXT = "Revealed when you unlock level {n}";
// tutti i testi dei trofei (per la prova delle traduzioni)
export const TROPHY_LABELS = [...TABS, ...Object.values(GRADE_LABEL), "Trophies", "Secret trophy", LOCKED_TEXT, "Trophy earned",
  "Cheats used: no more trophies in this game",
  ...TROPHIES.flatMap((t) => [...(t.own ? [] : [t.name]), t.desc])];

export const trophyName = (t) => (t.own ? t.name : tr(t.name, t.nameVars));
export const trophyDesc = (t) => tr(t.desc, t.vars);

// La medaglia: il cerchio del metallo e l'icona del gioco, nera
export function drawMedal(d, x, y, r, grade, icon, a = 1) {
  const [rim, face] = METAL[grade];
  d.setAlpha(a);
  d.circleColour(x, y, r, rim, rim, false);
  d.circleColour(x, y, r * 0.86, face, face, false);
  const s = d.a.sprites && d.a.sprites[icon];
  if (s) {
    const k = (r * 1.15) / Math.max(s.width, s.height);
    d.spriteExt(icon, 0, x, y, k, k, 0, c.white, 0.85 * a);
  } else {
    d.setFont("GUI_1"); d.setHalign("center"); d.setValign("middle"); d.setColour(c.black);
    d.text(x, y, "?");
  }
  d.setAlpha(1);
}

// un testo su al piu' `max` righe larghe `width`: la scala piu' grande fra
// `k` e la meta' che ci sta
function fitScale(d, str, width, k, max) {
  let s = k;
  while (s > k * 0.5 && d._lines(str, -1, width / s).length > max) s -= k * 0.04;
  return s;
}

// ------------------------------------------------------------ gli avvisi
export const POPUP = { w: 380, h: 84, gap: 12, margin: 20, menuUp: 100, slide: 0.45, stay: 5, max: 3 };
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return 1 - (1 - k) * (1 - k) * (1 - k); };
export class TrophyPopups {
  constructor({ onSeen = () => {} } = {}) {
    this.onSeen = onSeen;
    this.queue = [];
    this.shown = []; // { id, t (s), slot, ok }
    this.last = 0;
  }

  push(id) { if (!this.queue.includes(id) && !this.shown.some((p) => p.id === id)) this.queue.push(id); }

  // il tempo passa solo coi fotogrammi disegnati (in pausa un avviso aspetta)
  advance(dt) {
    for (const p of this.shown) {
      p.t += dt;
      if (!p.ok && p.t > POPUP.slide + 1) { p.ok = true; this.onSeen(p.id); }
    }
    this.shown = this.shown.filter((p) => p.t < POPUP.stay + 2 * POPUP.slide);
    while (this.queue.length && this.shown.length < POPUP.max) {
      let slot = 0;
      while (this.shown.some((p) => p.slot === slot)) slot++;
      this.shown.push({ id: this.queue.shift(), t: 0, slot, ok: false });
      audio.ui("obiettivo");
    }
  }

  // menu: piu' su, sopra i cerchi in basso a destra
  draw(d, W, H, menu = false) {
    const now = performance.now(), dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    if (!this.queue.length && !this.shown.length) return;
    this.advance(dt);
    const { w, h, gap, margin, slide, stay } = POPUP, base = H - (menu ? POPUP.menuUp : margin);
    d.reset();
    for (const p of this.shown) {
      const t = byId.get(p.id), y1 = base - h - p.slot * (h + gap);
      const k = p.t < slide ? ease(p.t / slide) : 1 - ease((p.t - slide - stay) / slide);
      this.card(d, t, W - margin - w, H + (y1 - H) * k, w, h);
    }
    d.reset();
  }

  card(d, t, x, y, w, h) {
    d.setAlpha(0.94);
    d.roundrectColourExt(x, y, x + w, y + h, 50, 50, c.white, c.white, false);
    drawMedal(d, x + 46, y + h / 2, 30, t.grade, t.icon);
    const tx = x + 90, tw = w - 108;
    d.setHalign("left");
    d.setValign("middle");
    d.setColour(c.black);
    d.setAlpha(0.6);
    d.setFont("overdue");
    d.textTransformed(tx, y + 25, tr("Trophy earned") + " \u2013 " + tr(GRADE_LABEL[t.grade]), 0.72);
    d.setAlpha(0.9);
    d.setFont("GUI_1");
    const name = trophyName(t);
    d.textTransformed(tx, y + 52, name, fitScale(d, name, tw, 1, 1));
    d.setAlpha(1);
  }
}

// --------------------------------------------------- la pagina del menu
// Tre colonne di schede, due pagine (TABS) coi pulsanti in basso; niente
// scorrimento: a 1280 x 720 ci stanno 7 righe (21 trofei)
export function trophyLayout(W, H, tab) {
  const list = TROPHIES.filter((t) => t.tab === tab), cols = 3, rows = Math.max(7, Math.ceil(list.length / cols));
  const k = Math.max(0.7, Math.min(1.4, Math.min(W / 1280, H / 720)));
  const top = 100 * k, bottom = H - 95, gap = 10 * k, gw = Math.min(W - 60, 1200 * k);
  const cw = (gw - (cols - 1) * gap) / cols, ch = Math.min(84 * k, (bottom - top - (rows - 1) * gap) / rows);
  const x0 = (W - gw) / 2;
  const cards = list.map((t, n) => {
    const x = x0 + (n % cols) * (cw + gap), y = top + Math.floor(n / cols) * (ch + gap);
    return { t, x1: x, y1: y, x2: x + cw, y2: y + ch };
  });
  const tw = 300, tabs = TABS.map((label, n) => ({ label, x1: W / 2 - tw - 10 + n * (tw + 20), y1: H - 75, x2: W / 2 - 10 + n * (tw + 20), y2: H - 25 }));
  return { k, cards, tabs, top, bar: [x0, 74 * k, x0 + gw, 82 * k] };
}
export function trophyHit(W, H, tab, x, y) {
  return trophyLayout(W, H, tab).tabs.findIndex((b) => x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2);
}

// p: i trofei; unlock: i livelli sbloccati
export function drawTrophyPage(d, W, H, tab, hover, p, unlock, glowText) {
  const L = trophyLayout(W, H, tab), k = L.k, got = earnedCount(p), n = TROPHIES.length;
  d.setHalign("center");
  d.setValign("middle");
  d.setFont("gui_sblocco");
  glowText(d, W / 2, 38 * k, tr("Trophies"));
  // quanti: in tutto a sinistra, per metallo a destra
  const [bx1, by1, bx2, by2] = L.bar;
  d.setFont("GUI_1");
  d.setHalign("left");
  glowText(d, bx1, 50 * k, got + "/" + n + "  (" + Math.floor((100 * got) / n) + "%)");
  let x = bx2 - 8 * k;
  for (const gr of [...GRADES].reverse()) {
    const all = TROPHIES.filter((t) => t.grade === gr), s = all.filter((t) => p.got[t.id]).length + "/" + all.length;
    d.setHalign("right");
    d.setFont("overdue");
    glowText(d, x, 50 * k, s);
    x -= d.stringWidth(s) + 16 * k;
    d.setAlpha(1);
    d.circleColour(x, 50 * k, 9 * k, METAL[gr][0], METAL[gr][0], false);
    d.circleColour(x, 50 * k, 7 * k, METAL[gr][1], METAL[gr][1], false);
    x -= 24 * k;
  }
  drawBar(d, bx1, by1, bx2, by2, got / n, METAL.gold[0]);
  for (const cd of L.cards) drawCard(d, cd, p, k, unlock);
  L.tabs.forEach((b, i) => {
    d.setAlpha(i === tab ? 0.95 : hover === i ? 0.85 : 0.5);
    d.roundrectColourExt(b.x1, b.y1, b.x2, b.y2, 50, 50, c.white, c.white, false);
    d.setColour(c.black);
    d.setAlpha(i === tab ? 0.85 : 0.6);
    d.setHalign("center");
    d.setFont("GUI_1");
    const s = tr(b.label);
    d.textTransformed((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2, s, fitScale(d, s, b.x2 - b.x1 - 30, 0.9, 1));
  });
  d.setAlpha(1);
  d.setColour(c.white);
}

function drawBar(d, x1, y1, x2, y2, f, col) {
  d.setAlpha(0.25);
  d.rectangleColour(x1, y1, x2, y2, c.black, c.black, c.black, c.black, false);
  d.setAlpha(1);
  if (f > 0) d.rectangleColour(x1, y1, x1 + (x2 - x1) * Math.min(1, f), y2, col, col, col, col, false);
}

function drawCard(d, { t, x1, y1, x2, y2 }, p, k, unlock) {
  const got = !!p.got[t.id], hidden = isHidden(t, p, unlock), h = y2 - y1, r = Math.min(26 * k, h * 0.38);
  d.setAlpha(got ? 0.92 : 0.55);
  d.roundrectColourExt(x1, y1, x2, y2, 36, 36, c.white, c.white, false);
  // da prendere: la medaglia grigia con l'orlo del suo metallo
  if (got) drawMedal(d, x1 + 12 * k + r, y1 + h / 2, r, t.grade, t.icon);
  else {
    d.setAlpha(0.9);
    d.circleColour(x1 + 12 * k + r, y1 + h / 2, r, METAL[t.grade][0], METAL[t.grade][0], false);
    drawMedal(d, x1 + 12 * k + r, y1 + h / 2, r * 0.9, "locked", hidden ? null : t.icon, 0.8);
  }
  const tx = x1 + 24 * k + 2 * r, tw = x2 - tx - 14 * k;
  const bar = t.need && !got, name = hidden ? "???" : trophyName(t), desc = !hidden ? trophyDesc(t) : t.level ? tr(LOCKED_TEXT, { n: t.level }) : tr("Secret trophy");
  d.setHalign("left");
  d.setValign("middle");
  d.setColour(c.black);
  d.setAlpha(got ? 0.95 : 0.7);
  d.setFont("GUI_1");
  d.textTransformed(tx, y1 + h * 0.24, name, fitScale(d, name, tw, 0.84 * k, 1));
  d.setAlpha(got ? 0.8 : 0.65);
  d.setFont("overdue");
  const s = fitScale(d, desc, tw, 0.72 * k, bar ? 1 : 2);
  d.textExt(tx, y1 + h * (bar ? 0.52 : 0.64), desc, 20, tw, s); // (la larghezza vera: textExt la divide per la scala)
  if (bar) {
    const v = Math.min(t.need, t.count(p.stat)), lab = v + "/" + t.need, lw = d.stringWidth(lab) * 0.66 * k + 10 * k, by = y1 + h * 0.79;
    drawBar(d, tx, by - 3 * k, tx + tw - lw, by + 3 * k, v / t.need, METAL[t.grade][0]);
    d.setHalign("right");
    d.setAlpha(0.7);
    d.setColour(c.black);
    d.textTransformed(tx + tw, by, lab, 0.66 * k);
  }
  d.setAlpha(1);
}
