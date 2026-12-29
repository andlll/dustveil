// [STUDIO.md §9.388, richiesta dell'autore: "metterei anche vfx [...] solo su
// specchi d'acqua dove abbia senso"] Le onde che arrivano a riva, dove il
// mare tocca la sabbia (beach.js seaMap): non sui fiumi, neanche con le
// sponde di sabbia, ne' dove la riva e' d'erba.
//
// Un'onda, attorno al momento in cui si rompe (tau = 0): dal largo una
// cresta di schiuma si avvicina alla riva (APPROACH s), si rompe, sale sulla
// sabbia a lingue (UP s), si ritira (BACK s) e lascia la sabbia bagnata, che
// asciuga piano (DRY s). La riva non la riceve tutta insieme: ogni punto ha
// il suo ritardo e la sua forza, che cambiano piano lungo la costa. Sulla
// riva lontana, dove si vede la parete (la terra sta sopra l'acqua), l'onda
// arriva ma non sale.
//
// Le onde sono quelle del suono (tools/33_onde.py: WAVES, SECONDS uguali):
// l'orologio (surfClock) avanza coi passi e, quando il suono gira, gli va
// dietro piano (audio.js ambientAt), senza mai saltare. Sono solo disegno,
// come le orme (footprints.js): la partita non le legge e non si salvano.
// Disegnate sul suolo e sopra le orme, sotto le ombre e le istanze. Spente
// con la qualita' bassa e con l'erba (l'opzione che spegne anche i riflessi
// dell'acqua, effects.js waterLife).

import { seaMap, sandMap } from "./beach.js";
import { ISO } from "./rivers.js";
import { packColor } from "./gl.js";
import { dhypot, dsin } from "./dmath.js"; // §9.152

export const SURF = {
  SECONDS: 24,
  // [s in cui si rompe, forza]
  WAVES: [[3.0, 0.85], [8.3, 1.0], [14.9, 0.72], [20.4, 0.95]],
  APPROACH: 3.6, UP: 1.5, BACK: 3, DRY: 8.5, // s
  FROM: 105, REACH: 64,          // px sul suolo: da dove si vede arrivare, fin dove sale al massimo
  LATE: 0.75,                    // s: quanto puo' tardare o anticipare un tratto di riva
  water: 0xa9bfa6, film: 0.5,    // BGR: il velo d'acqua sulla sabbia
  wet: 0x3f6080, dark: 0.42,     // la sabbia bagnata
};
const STEP = 14, SOFT = 6;       // px fra un punto e l'altro della riva; punti (da 8 px) su cui si ammorbidisce

// rumore liscio lungo la riva, sempre uguale (0-1 circa)
const ripple = (s, seed) => 0.5 + 0.28 * dsin(s + seed) + 0.22 * dsin(s * 2.3 + seed * 1.7);

// ------------------------------------------------------------- la riva

// Le linee della battigia: il bordo fra le celle di mare e la terra, seguito
// cella per cella col mare sempre dallo stesso lato, tenuto dove la terra e'
// sabbia, ammorbidito e ridiviso in punti ogni STEP px. Per ogni punto il
// verso della terra sul suolo (nx, ny), il ritardo e la forza di ogni onda
export function shoreLines(w) {
  const m = seaMap(w);
  if (!m) return [];
  if (m.lines) return m.lines;
  const { C, gw, gh, grid: sand } = sandMap(w), sea = m.sea, V = gw + 1;
  const isSea = (x, y) => (x < 0 || y < 0 || x >= gw || y >= gh ? 2 : sea[y * gw + x]); // fuori: ne' mare ne' terra
  const isSand = (x, y) => { // la sabbia, o la sua cella accanto (l'inchiostro della riva)
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && y + j >= 0 && x + i < gw && y + j < gh && sand[(y + j) * gw + x + i]) return true;
    return false;
  };
  const next = new Map(), into = new Set(); // vertice -> [vertice dopo, sabbia]
  const edge = (x0, y0, x1, y1, lx, ly) => { const a = y0 * V + x0, b = y1 * V + x1; if (!next.has(a)) { next.set(a, [b, isSand(lx, ly)]); into.add(b); } };
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (!sea[y * gw + x]) continue;
      // (la terra sempre alla destra di chi segue il bordo)
      if (isSea(x + 1, y) === 0) edge(x + 1, y + 1, x + 1, y, x + 1, y);
      if (isSea(x, y - 1) === 0) edge(x + 1, y, x, y, x, y - 1);
      if (isSea(x - 1, y) === 0) edge(x, y, x, y + 1, x - 1, y);
      if (isSea(x, y + 1) === 0) edge(x, y + 1, x + 1, y + 1, x, y + 1);
    }
  }
  const lines = [], add = (run, closed) => { if (run.length * C > 160) lines.push(shoreLine(run.map((v) => [(v % V) * C, Math.floor(v / V) * C]), closed, w)); };
  // prima le linee aperte (da un vertice in cui non arriva nessuno), poi i giri
  for (const start of [...[...next.keys()].filter((a) => !into.has(a)), ...next.keys()]) {
    let a = start, run = [];
    const first = next.get(a);
    while (next.has(a)) {
      const [b, s] = next.get(a);
      next.delete(a);
      if (s) { if (!run.length) run.push(a); run.push(b); } else { add(run, false); run = []; }
      a = b;
    }
    if (first) add(run, a === start && run.length > 2 && run[0] === start);
  }
  return (m.lines = lines);
}

function shoreLine(P, closed, w) {
  // due medie mobili: la scaletta delle celle diventa la curva della riva
  const n = P.length, at = (Q, k) => Q[closed ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k))];
  for (let pass = 0; pass < 2; pass++) {
    const Q = P;
    P = Q.map((_, k) => {
      const h = closed ? SOFT : Math.min(SOFT, k, n - 1 - k);
      let x = 0, y = 0;
      for (let j = -h; j <= h; j++) { const q = at(Q, k + j); x += q[0]; y += q[1]; }
      return [x / (2 * h + 1), y / (2 * h + 1)];
    });
  }
  const pts = [];
  let left = 0;
  for (let k = 1; k < n; k++) {
    const [ax, ay] = P[k - 1], [bx, by] = P[k], d = dhypot(bx - ax, by - ay);
    while (left < d) { pts.push([ax + (bx - ax) * (left / d), ay + (by - ay) * (left / d)]); left += STEP; }
    left -= d;
  }
  const N = pts.length, K = SURF.WAVES.length, L = { n: N, x: new Float32Array(N), y: new Float32Array(N), nx: new Float32Array(N), ny: new Float32Array(N),
    late: new Float32Array(N * K), reach: new Float32Array(N * K) };
  const seed = (P[0][0] * 0.013 + P[0][1] * 0.007) % 6.28;
  const edge = (p) => p[0] < 24 || p[1] < 24 || p[0] > w.roomW - 24 || p[1] > w.roomH - 24; // la riva continua fuori dalla mappa
  const open0 = closed || edge(pts[0]), open1 = closed || edge(pts[N - 1]);
  for (let k = 0; k < N; k++) {
    const a = pts[Math.max(0, k - 4)], b = pts[Math.min(N - 1, k + 4)], tx = b[0] - a[0], ty = (b[1] - a[1]) / ISO, g = dhypot(tx, ty) || 1;
    L.x[k] = pts[k][0]; L.y[k] = pts[k][1];
    L.nx[k] = -ty / g; L.ny[k] = tx / g;
    // verso la riva lontana (la terra in alto, con la parete) l'onda non sale; ai capi della spiaggia si spegne
    const s = k * STEP, up = Math.max(0, Math.min(1, (-L.ny[k] - 0.45) / 0.35));
    const end = Math.min(1, open0 ? 1 : s / 170, open1 ? 1 : ((N - 1 - k) * STEP) / 170);
    for (let q = 0; q < K; q++) {
      L.late[k * K + q] = (ripple(s / 260, seed + q * 2.1) - 0.5) * 2 * SURF.LATE;
      L.reach[k * K + q] = SURF.REACH * SURF.WAVES[q][1] * (0.28 + 0.42 * ripple(s / 210, seed + q * 1.3 + 4) + 0.3 * ripple(s / 34, seed + q * 3.7)) * (1 - up) * end;
    }
  }
  return L;
}

// Fra quanti passi un'onda copre il punto (x, y) della sabbia, o Infinity se
// li' non arriva: le orme (footprints.js) le cancella lei. La griglia dice a
// quale punto della riva guardare, una volta per mondo
export function washIn(w, x, y) {
  const lines = shoreLines(w), m = seaMap(w);
  if (!lines.length) return Infinity;
  const { C, gw, gh } = sandMap(w), K = SURF.WAVES.length, T = SURF.SECONDS;
  if (!m.wash) {
    m.wash = new Map();
    for (const L of lines) for (let k = 0; k + 1 < L.n; k++) {
      let far = 0;
      for (let q = 0; q < K; q++) far = Math.max(far, L.reach[k * K + q], L.reach[(k + 1) * K + q]);
      for (let e = 0; e < 1; e += 1 / 3) for (let d = -5; d <= far + 5; d += 5) {
        const px = L.x[k] + (L.x[k + 1] - L.x[k]) * e + L.nx[k] * d, py = L.y[k] + (L.y[k + 1] - L.y[k]) * e + L.ny[k] * d * ISO;
        const c = Math.floor(py / C) * gw + Math.floor(px / C), o = m.wash.get(c);
        if (px >= 0 && px < gw * C && py >= 0 && py < gh * C && (!o || Math.abs(o[2]) > Math.abs(d))) m.wash.set(c, [L, e < 0.5 ? k : k + 1, d]);
      }
    }
  }
  const o = m.wash.get(Math.floor(y / C) * gw + Math.floor(x / C));
  if (!o) return Infinity;
  const [L, k] = o, d = Math.max(0, (x - L.x[k]) * L.nx[k] + ((y - L.y[k]) / ISO) * L.ny[k]), now = surfClock(w).t;
  let best = Infinity;
  for (let q = 0; q < K; q++) {
    const reach = L.reach[k * K + q];
    if (d >= reach) continue;
    const t = SURF.WAVES[q][0] + L.late[k * K + q] + SURF.UP * (1 - Math.sqrt(1 - d / reach)); // (circa: il fronte rallenta salendo)
    best = Math.min(best, (((t - now) % T) + T) % T);
  }
  return best * 60;
}

// ---------------------------------------------------------- l'orologio

const CLOCK = new WeakMap(); // mondo -> { t: s nel giro del suono }
export function surfClock(w) {
  let c = CLOCK.get(w);
  if (!c) CLOCK.set(w, (c = { t: 0 }));
  return c;
}
// un passo; heard: a che punto e' il suono (s nel giro), o null se tace
const CATCH = 0.4; // al piu' quanto piu' svelto (o piu' lento) per raggiungerlo
export function surfStep(w, heard = null) {
  const c = surfClock(w), T = SURF.SECONDS;
  c.t += 1 / 60;
  if (heard !== null) {
    const d = ((((heard - c.t) % T) + 1.5 * T) % T) - T / 2;
    c.t += Math.max(-CATCH / 60, Math.min(CATCH / 60, d * 0.05));
  }
  c.t = ((c.t % T) + T) % T;
}

// ------------------------------------------------------------- il disegno

// La schiuma (256 px lungo la riva, ripetuta; 64 di larghezza, dal fronte
// verso il mare): il bordo pieno, ondulato, e dietro un pizzo di bolle
// sempre piu' rado; sotto, una fascia tutta piena (WHITE) per il velo
// d'acqua e la sabbia bagnata. Fatta una volta, sempre uguale
const FW = 256, FH = 64, WHITE = 104;
let TEX = null;
function foam(r) {
  if (TEX && TEX.gen === r.generation && TEX.r === r && r.textures.has(TEX.t)) return TEX.t;
  const cv = document.createElement("canvas");
  cv.width = FW; cv.height = 2 * FH;
  const c = cv.getContext("2d");
  let q = 535;
  const rnd = () => { q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff; return q / 0x7fffffff; };
  c.fillStyle = c.strokeStyle = "#fff";
  const TAU = Math.PI * 2, wob = (x, a, b, f) => a + b * dsin(TAU * (x / FW) * f) + b * 0.6 * dsin(TAU * (x / FW) * (f * 2 + 1) + 1.3);
  c.fillRect(0, 80, FW, 48);
  c.globalAlpha = 0.96;
  for (let x = 0; x < FW; x++) { const top = wob(x, 3, 1, 5); c.fillRect(x, top, 1, Math.max(2, wob(x + 40, 6.5, 2.2, 3))); }
  for (let k = 0; k < 330; k++) {
    const v = rnd(), y = 8 + 54 * v * Math.sqrt(v), far = (y - 8) / 56, R = 2 + 5 * rnd(), x = rnd() * FW;
    c.globalAlpha = (1 - far) * (0.35 + 0.55 * rnd()); c.lineWidth = 0.9 + 1.7 * rnd() * (1 - far);
    for (const o of [-FW, 0, FW]) { c.beginPath(); c.ellipse(x + o, y, R * 1.5, R * 0.8, 0, 0, TAU); if (k % 3) c.stroke(); else c.fill(); }
  }
  TEX = { gen: r.generation, r, t: r.createTexture(cv, true, true, true) };
  return TEX.t;
}

// Dov'e' un'onda tau s dopo la rottura (o prima) dove sale fino a `reach`:
// { d: il fronte (px sul suolo dalla riva, > 0 sulla sabbia), wide: quanto
// e' larga la schiuma, foam, film, wet: quanto si vedono (0-1), top: fin
// dove e' gia' arrivata }. null se non si vede
const soft = (k) => k * Math.sqrt(k);
export function waveAt(tau, reach) {
  const S = SURF, D = S.UP + S.BACK;
  if (tau < -S.APPROACH || tau > S.DRY) return null;
  if (tau < 0) {
    const k = 1 + tau / S.APPROACH; // 0 al largo, 1 a riva
    return { d: -S.FROM * (1 - k), wide: 9 + 25 * k * k, foam: 0.85 * soft(Math.min(1, k * 1.5)), film: 0, wet: 0, top: 0 };
  }
  const wet = tau < S.UP ? 1 : 1 - (tau - S.UP) / (S.DRY - S.UP);
  if (tau >= D) return { d: 0, wide: 0, foam: 0, film: 0, wet, top: reach };
  const up = tau < S.UP, b = up ? 0 : (tau - S.UP) / S.BACK;
  const d = up ? reach * dsin((Math.PI / 2) * (tau / S.UP)) : reach * (1 - b * b * (3 - 2 * b));
  return { d, wide: 34 + 10 * Math.min(1, tau), foam: up ? 0.95 - 0.1 * (tau / S.UP) : 0.85 * soft(1 - b), film: up ? 1 : 1 - b * b, wet, top: up ? d : reach };
}

export function drawSurf(r, w, cam) {
  const lines = shoreLines(w);
  if (!lines.length) return;
  const S = SURF, K = S.WAVES.length, T = S.SECONDS, now = surfClock(w).t, M = S.FROM + 40;
  let t = null;
  for (const L of lines) {
    for (let k = 0; k + 1 < L.n; k++) {
      if (L.x[k] < cam.x - M || L.x[k] > cam.x + cam.w + M || L.y[k] < cam.y - M || L.y[k] > cam.y + cam.h + M) continue;
      if (!t) { t = foam(r); r.setBlend("normal"); }
      for (let q = 0; q < K; q++) {
        const at = (i) => waveAt(((((now - S.WAVES[q][0] - L.late[i * K + q]) % T) + T + S.APPROACH + S.LATE) % T) - S.APPROACH - S.LATE, L.reach[i * K + q]);
        const a = at(k), b = at(k + 1);
        if (!a || !b) continue;
        // una striscia fra d0 e d1 px dalla riva (sul suolo), i colori ai quattro angoli
        const strip = (a0, a1, b0, b1, ca0, ca1, cb0, cb1, v0 = WHITE, v1 = WHITE) => r.quadUV(t,
          L.x[k] + L.nx[k] * a1, L.y[k] + L.ny[k] * a1 * ISO, u0, v1, L.x[k + 1] + L.nx[k + 1] * b1, L.y[k + 1] + L.ny[k + 1] * b1 * ISO, u1, v1,
          L.x[k + 1] + L.nx[k + 1] * b0, L.y[k + 1] + L.ny[k + 1] * b0 * ISO, u1, v0, L.x[k] + L.nx[k] * a0, L.y[k] + L.ny[k] * a0 * ISO, u0, v0, ca1, cb1, cb0, ca0);
        const u0 = k * STEP + q * 71, u1 = u0 + STEP;
        if (a.wet > 0.01 || b.wet > 0.01) strip(-1, a.top, -1, b.top, packColor(S.wet, S.dark * a.wet), packColor(S.wet, S.dark * a.wet * 0.75), packColor(S.wet, S.dark * b.wet), packColor(S.wet, S.dark * b.wet * 0.75));
        if (a.film > 0.01 || b.film > 0.01) strip(-7, a.d, -7, b.d, packColor(S.water, S.film * a.film * 0.5), packColor(S.water, S.film * a.film), packColor(S.water, S.film * b.film * 0.5), packColor(S.water, S.film * b.film));
        if (a.foam > 0.01 || b.foam > 0.01) {
          const ca = packColor(0xffffff, a.foam), cb = packColor(0xffffff, b.foam);
          strip(a.d - a.wide, a.d + 2, b.d - b.wide, b.d + 2, ca, ca, cb, cb, FH, 0);
        }
      }
    }
  }
}
