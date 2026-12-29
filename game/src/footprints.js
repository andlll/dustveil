// [STUDIO.md §9.388, richiesta dell'autore: "orme dei cavalli sulla sabbia
// (e della fanteria se ci passa) che si dissolvono dopo un po'", e poi
// "anche i solchi delle ruote delle macchine d'assedio"] Le orme sulla
// sabbia (beach.js sandMap): chi ci cammina lascia un segno ogni tanti px di
// strada, a sinistra e a destra a turno, girato nel verso in cui va: il
// ferro di cavallo della cavalleria, la suola di chi e' a piedi (fanteria,
// arcieri, civili). Arieti e catapulte lasciano due solchi continui, uno per
// lato: tratti di `step` px che si toccano (ognuno comincia dove finisce
// quello prima, con lo stesso taglio), anche in curva.
//
// Ogni segno resta intera HOLD passi, poi sbiadisce in FADE: il vento la
// ricopre. Sono solo disegno: la partita non le legge, non si salvano e non
// toccano la sequenza casuale (vrand). Al piu' CAP insieme; quando sono di
// piu' (un esercito intero sulla spiaggia) le piu' vecchie sbiadiscono
// prima, senza sparire di colpo. Le unita' che chi guarda non vede (nella
// nebbia) non ne lasciano: tradirebbero dove passano.
//
// Vicino al mare le porta via prima l'onda che ci arriva sopra (surf.js washIn).
//
// Si disegnano sul suolo, sotto le ombre e sotto tutte le istanze (app.js
// drawWorld). Spente con la qualita' bassa, come le ombre delle nuvole.

import { sandMap, onSand } from "./beach.js";
import { washIn } from "./surf.js";
import { ISO } from "./rivers.js";
import { packColor } from "./gl.js";
import { dhypot } from "./dmath.js"; // §9.152
import { vrand } from "./rng.js";

export const PRINTS = {
  HOLD: 420, FADE: 480,         // passi: 7 s intere, poi 8 s per svanire
  WASH: 20,                     // passi: sotto l'onda che le cancella
  CAP: 6000, TAIL: 0.2,         // al piu' quante; l'ultima parte della fila gia' sbiadisce
  JUMP: 90,                     // px in un passo: e' nata o tornata altrove, si ricomincia da li'
  // ogni quanti px un'orma, quanto di lato (px), lunga e larga (px sul suolo), dy: i piedi sotto l'origine
  // (misurati sugli sprite: §9.388)
  horse: { step: 13, side: 4.6, len: 10, wid: 8.6, dy: 8 },
  foot: { step: 10.5, side: 3, len: 9.6, wid: 5, dy: 3 },
  wheel: { step: 10, side: 34, wid: 11, dy: 22, alpha: 0.72, turn: 0.35 }, // alpha: quanto delle orme; turn: quanto gira a ogni tratto
  dark: 0x24405c, alpha: 0.58,  // BGR: la sabbia smossa, in ombra
  light: 0xc8ecfa, rim: 0.5,    // il bordo dalla parte opposta al sole, che sta a sinistra
};

const FAMILIES = ["ally_unit", "enemy_unit", "p2_unit"];
const KINDS = new Map(); // nome dell'oggetto -> che orma lascia
function kindOf(name) {
  let k = KINDS.get(name);
  if (k === undefined) KINDS.set(name, (k = /cavaliere$/.test(name) ? "horse" : /(ariete|catapulta)$/.test(name) ? "wheel" : "foot"));
  return k;
}

// mondo -> { n (quanti segni fatti in tutto), x, y, fx, fy (il punto e il
// verso, sul suolo), kind, t (il passo), last (unita' -> dov'era) }; per i
// solchi x, y, fx, fy sono la fine del tratto e x0, y0, fx0, fy0 l'inizio
const STATE = new WeakMap();
export function prints(w) {
  let s = STATE.get(w);
  if (!s) {
    const N = PRINTS.CAP;
    s = { n: 0, step: -1, last: new WeakMap(), kind: new Uint8Array(N), t: new Int32Array(N), sea: new Int32Array(N) };
    for (const k of ["x", "y", "fx", "fy", "x0", "y0", "fx0", "fy0"]) s[k] = new Float32Array(N);
    STATE.set(w, s);
  }
  return s;
}

// Un passo della partita: chi si e' mosso sulla sabbia lascia i suoi segni
export function printsStep(w) {
  if (!sandMap(w)) return;
  const s = prints(w), now = w._stepNo;
  if (now < s.step || now > s.step + 600) { s.n = 0; s.last = new WeakMap(); } // un salvataggio caricato
  s.step = now;
  for (const fam of FAMILIES) {
    for (const u of w.all(fam)) {
      const kind = kindOf(u.object);
      if (!u.alive) continue;
      let l = s.last.get(u);
      if (!l) { s.last.set(u, { x: u.x, y: u.y, side: vrand() < 0.5 ? 1 : -1 }); continue; }
      const K = PRINTS[kind], dx = u.x - l.x, dy = u.y - l.y, d = dhypot(dx, dy);
      if (d < K.step * (l.next || 1)) continue;
      l.next = kind === "wheel" ? 1 : 0.8 + vrand() * 0.45; // il passo non e' mai uguale
      l.x = u.x; l.y = u.y;
      // il verso sul suolo (la verticale e' schiacciata)
      const gy = dy / ISO, g = dhypot(dx, gy), fx = dx / g, fy = gy / g;
      if (kind === "wheel") { ruts(w, s, u, l, d > PRINTS.JUMP || !w.shown(u), fx, fy, now); continue; }
      if (d > PRINTS.JUMP || !w.shown(u) || !onSand(w, u.x, u.y + K.dy)) continue;
      const r = l.side * K.side * (0.85 + vrand() * 0.3), q = (vrand() - 0.5) * 2; // il lato, appena irregolare
      l.side = -l.side;
      const k = s.n++ % PRINTS.CAP;
      s.x[k] = u.x - fy * r + fx * q; s.y[k] = u.y + K.dy + (fx * r + fy * q) * ISO;
      s.fx[k] = fx; s.fy[k] = fy; s.kind[k] = kind === "horse" ? 1 : 0; s.t[k] = now;
      s.sea[k] = washed(w, s.x[k], s.y[k], now);
    }
  }
}

// il passo in cui un'onda copre il segno (0: mai, prima che svanisca)
function washed(w, x, y, now) {
  const n = washIn(w, x, y);
  return n < PRINTS.HOLD + PRINTS.FADE ? now + Math.ceil(n) : 0;
}

// I solchi: un tratto per ruota, dalla fine di quello prima (l.R: il punto e
// il verso) a dove la ruota e' adesso; se la macchina si e' girata di piu'
// di un angolo retto, o torna da fuori, si ricomincia. Le unita' cambiano
// verso di colpo: il carro gira piano (turn), e i solchi fanno la curva.
// Solo le ruote che sono sulla sabbia
function ruts(w, s, u, l, gone, fx, fy, now) {
  const K = PRINTS.wheel, R = gone ? null : l.R;
  const go = R && R[2] * fx + R[3] * fy > 0;
  if (go) {
    fx = R[2] + (fx - R[2]) * K.turn; fy = R[3] + (fy - R[3]) * K.turn;
    const g = dhypot(fx, fy); fx /= g; fy /= g;
  }
  l.R = [u.x, u.y + K.dy, fx, fy];
  if (!go) return;
  for (const side of [-K.side, K.side]) {
    const x = u.x - fy * side, y = u.y + K.dy + fx * side * ISO;
    if (!onSand(w, x, y)) continue;
    const k = s.n++ % PRINTS.CAP;
    s.x[k] = x; s.y[k] = y; s.fx[k] = fx; s.fy[k] = fy;
    s.x0[k] = R[0] - R[3] * side; s.y0[k] = R[1] + R[2] * side * ISO; s.fx0[k] = R[2]; s.fy0[k] = R[3];
    s.kind[k] = 2; s.t[k] = now; s.sea[k] = washed(w, x, y, now);
  }
}

// Quanto resta di un segno (0-1): l'eta', e il posto nella fila se e' piena
export function printLeft(s, i, now) {
  const age = now - s.t[i % PRINTS.CAP], T = PRINTS.TAIL * PRINTS.CAP;
  if (age < 0 || age >= PRINTS.HOLD + PRINTS.FADE) return 0;
  const sea = s.sea[i % PRINTS.CAP], left = sea ? 1 - (now - sea) / PRINTS.WASH : 1; // sotto l'onda
  if (left <= 0) return 0;
  const a = age <= PRINTS.HOLD ? 1 : 1 - (age - PRINTS.HOLD) / PRINTS.FADE;
  return Math.min(a, left, Math.max(0, Math.min(1, (PRINTS.CAP - (s.n - 1 - i)) / T)));
}

// Le forme, bianche (le colora il disegno), con la punta in alto: la suola,
// lo zoccolo col ferro aperto dietro, il solco (sfumato ai lati, uguale per
// tutta la sua lunghezza: i tratti si attaccano)
const CELL = 32, TW = 3 * CELL, TH = CELL;
let TEX = null;
function texture(r) {
  if (TEX && TEX.gen === r.generation && TEX.r === r && r.textures.has(TEX.t)) return TEX.t;
  const cv = document.createElement("canvas");
  cv.width = TW; cv.height = TH;
  const c = cv.getContext("2d");
  c.fillStyle = c.strokeStyle = "#fff";
  const oval = (x, y, rx, ry) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); };
  oval(16, 11.5, 8.5, 9); oval(16, 24, 6.5, 6);
  c.fillRect(12, 14, 8, 8);
  c.globalAlpha = 0.45; oval(48, 16, 11, 12);
  c.globalAlpha = 1; c.lineWidth = 6; c.lineCap = "round";
  c.beginPath(); c.ellipse(48, 16, 10, 11, 0, Math.PI * 0.72, Math.PI * 2.28); c.stroke();
  const gr = c.createLinearGradient(68, 0, 92, 0);
  gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.3, "#fff"); gr.addColorStop(0.7, "#fff"); gr.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = gr; c.fillRect(68, 0, 24, TH);
  TEX = { gen: r.generation, r, t: r.createTexture(cv, false, true, true) };
  return TEX.t;
}

// (prima il bordo chiaro di tutti, poi lo scuro: fra un tratto e l'altro
// dei solchi non si vede l'attacco)
export function drawPrints(r, w, cam) {
  const s = STATE.get(w);
  if (!s || !s.n) return;
  const now = w._stepNo, P = PRINTS, M = 12, S = [];
  for (let i = Math.max(0, s.n - P.CAP); i < s.n; i++) {
    const k = i % P.CAP, x = s.x[k], y = s.y[k];
    if (x < cam.x - M || x > cam.x + cam.w + M || y < cam.y - M || y > cam.y + cam.h + M) continue;
    const a = printLeft(s, i, now) * (s.kind[k] === 2 ? P.wheel.alpha : 1);
    if (a > 0.01) S.push(k, a);
  }
  if (!S.length) return;
  const t = texture(r);
  r.setBlend("normal");
  for (const [ox, oy, colour, alpha] of [[0.9, 0.7, P.light, P.rim], [0, 0, P.dark, P.alpha]]) {
    for (let j = 0; j < S.length; j += 2) {
      // i quattro angoli dal punto davanti (ax, ay) e da quello dietro (bx,
      // by), ognuno col suo mezzo asse verso destra: (-fy, fx) sul suolo, a
      // schermo la y e' schiacciata
      const k = S[j], kind = s.kind[k], K = kind === 2 ? P.wheel : kind === 1 ? P.horse : P.foot;
      const h = K.wid / 2, rx = -s.fy[k] * h, ry = s.fx[k] * h * ISO;
      let ax = s.x[k] + ox, ay = s.y[k] + oy, bx = ax, by = ay, qx = rx, qy = ry, v0 = 0, v1 = TH;
      if (kind === 2) {
        bx = s.x0[k] + ox; by = s.y0[k] + oy; qx = -s.fy0[k] * h; qy = s.fx0[k] * h * ISO; v0 = 10; v1 = 22;
      } else {
        const fx = s.fx[k] * K.len / 2, fy = s.fy[k] * K.len / 2 * ISO;
        ax += fx; ay += fy; bx -= fx; by -= fy;
      }
      r.quad(t, ax - rx, ay - ry, ax + rx, ay + ry, bx + qx, by + qy, bx - qx, by - qy, kind * CELL, v0, (kind + 1) * CELL, v1, packColor(colour, alpha * S[j + 1]));
    }
  }
}
