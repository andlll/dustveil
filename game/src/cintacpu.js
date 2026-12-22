// [STUDIO.md §9.355, richiesta dell'autore: la CPU che ripara e rifa' le
// mura nuove e, nella schermaglia, ne tira una cinta attorno al suo centro]
// Il piano della cinta della CPU (economy.js lo costruisce un gruppo alla
// volta, coi lavoratori nemici).
//
// La cinta e' un esagono a terra attorno al centro nemico, coi lati sulle
// direzioni delle mura (i vertici a 15 + 60k gradi, o a 45 + 60k: i lati
// vengono a 135 + 60k o 165 + 60k, tutte direzioni ammesse). Il raggio:
// quanto si allarga la base (gli edifici nemici, a terra) piu' un margine,
// fra R_MIN e R_MAX; ogni lato diviso in tratti uguali di al piu' SEG_MAX,
// una torretta a ogni nodo. Si provano tre raggi e i due orientamenti e
// vince il piano con piu' tratti liberi (a pari, il raggio piu' piccolo): un
// tratto e' libero se non tocca acqua, montagne e ponti (cintaterra.js) ne'
// solidi (edifici, alberi, miniere; le unita' no, si spostano), dentro la
// mappa. I tratti non liberi restano vuoti (un varco, o un ostacolo che fa
// da muro). Le porte: nel tratto di mezzo del lato verso il giocatore e di
// uno si' e uno no da li' (tre porte), se liberi. La faccia esterna guarda
// via dal centro. I gruppi (un tratto con le sue torrette, o col pezzo
// diviso dalla porta) in ordine dal lato verso il giocatore.
import { SQ3, K, nodeKey, gdir } from "./cintadraw.js";
import { SEG_MAX, featureShapes, shapeProbe, shapeCost } from "./cinta.js";
import { wallBlocked, chainOnTerrain } from "./cintaterra.js";
import { dcos, dsin, dhypot } from "./dmath.js";

export const RING_MARGIN = 260, R_MIN = 650, R_MAX = 1500;
const OBJ = { t: "enemy_cinta_torre", m: "enemy_cinta_muro", g: "enemy_cinta_porta" };

// i solidi (non le unita' ne' le mura nemiche) sotto una forma
function solidUnder(w, s) {
  const f = shapeProbe(s), bb = w.bbox(f);
  if (!bb) return true;
  return !!w._eachNear(bb, (o) => (o.alive && o.solid && !o.ui && !o.fx && !o.object.startsWith("enemy_cinta")
    && !w.is(o, "ally_unit") && !w.is(o, "enemy_unit") && w.overlap(f, f.x, f.y, o) ? o : null));
}

// le forme (oggetti nemici) di un tratto da A a B, con la porta in mezzo se gate
function segShapes(A, B, face, gate) {
  return featureShapes([{ side: "blue", nodes: [A, B], faces: [face], gates: gate ? [[0, 0.5]] : [] }]).map((f) => (f.k === "t"
    ? { object: OBJ.t, k: "t", x: f.x, y: f.y, pietra: 1 }
    : { object: OBJ[f.k], k: f.k, x: (f.ax + f.bx) / 2, y: (f.ay + f.by) / 2, ax: f.ax, ay: f.ay, bx: f.bx, by: f.by, mname: f.mname, pietra: 1 }));
}

// la faccia del tratto da A a B: l'esterna guarda via da (cx, cy) (come
// cintaplace.js faceFor)
function faceAway(A, B, cx, cy) {
  const [dx, dy] = gdir(A[0], A[1], B[0], B[1]);
  let n = [-dy, dx];
  if (n[1] < 0) n = [-n[0], -n[1]];
  return (cx - A[0]) * n[0] + (cy - A[1]) * SQ3 * n[1] < 0 ? "est" : "int";
}

function ringAt(w, cx, cy, R, off, blocked, foe) {
  const V = [];
  for (let k = 0; k < 6; k++) {
    const a = (off + 60 * k) * Math.PI / 180;
    V.push([cx + R * dcos(a), cy - R * dsin(a) * K]);
  }
  const n = Math.max(1, Math.ceil(R / SEG_MAX - 1e-9));
  const lerp = (P, Q, t) => [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t];
  // il lato verso il giocatore: quello col punto di mezzo piu' vicino
  let fs = 0;
  if (foe) {
    let bd = Infinity;
    for (let s = 0; s < 6; s++) {
      const M = lerp(V[s], V[(s + 1) % 6], 0.5), d = dhypot(M[0] - foe.x, (M[1] - foe.y) * SQ3);
      if (d < bd) { bd = d; fs = s; }
    }
  }
  const inRoom = (P) => P[0] > 100 && P[1] > 100 && P[0] < w.roomW - 100 && P[1] < w.roomH - 100;
  const groups = [], seen = new Set();
  let free = 0;
  for (let q = 0; q < 6; q++) {
    const s = (fs + q) % 6, P = V[s], Q = V[(s + 1) % 6];
    for (let j = 0; j < n; j++) {
      const A = lerp(P, Q, j / n), B = lerp(P, Q, (j + 1) / n);
      if (!inRoom(A) || !inRoom(B) || chainOnTerrain(blocked, [A, B])) continue;
      const gate = q % 2 === 0 && j === Math.floor(n / 2);
      const shapes = segShapes(A, B, faceAway(A, B, cx, cy), gate);
      if (shapes.some((sh) => solidUnder(w, sh))) continue;
      free++;
      groups.push(shapes.filter((sh) => sh.k !== "t" || !seen.has(nodeKey(sh.x, sh.y))));
      for (const sh of shapes) if (sh.k === "t") seen.add(nodeKey(sh.x, sh.y));
    }
  }
  return { free, total: 6 * n, ring: { groups, next: 0, R, off } };
}

// il piano della cinta attorno a home (il centro nemico); { groups: [[forma,
// ...], ...], next } (in global.en: si salva con la partita)
export function planRing(w, home) {
  const cx = home.x, cy = home.y;
  let ext = 0;
  for (const b of w.all("enemy_build")) {
    if (b.ck || b.noEco === 1) continue;
    const bb = w.bbox(b);
    if (!bb) continue;
    for (const [x, y] of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[0], bb[3]], [bb[2], bb[3]]]) ext = Math.max(ext, dhypot(x - cx, (y - cy) * SQ3));
  }
  const R0 = Math.max(R_MIN, Math.min(R_MAX, ext + RING_MARGIN));
  const blocked = wallBlocked(w);
  const foe = w.nearest(cx, cy, "ally_build") || w.nearest(cx, cy, "ally_unit");
  let best = null;
  for (const R of [R0, R0 + 150, R0 + 300]) for (const off of [15, 45]) {
    const plan = ringAt(w, cx, cy, R, off, blocked, foe);
    if (!best || plan.free > best.free) best = plan;
  }
  return best && best.free > 0 ? best.ring : { groups: [], next: 0 };
}

// il prossimo gruppo da costruire (e quanto costa), o null: finita
export function ringGroup(ring) {
  if (!ring || ring.next >= ring.groups.length) return null;
  const shapes = ring.groups[ring.next], cost = {};
  for (const s of shapes) for (const [r, v] of Object.entries(shapeCost(s))) cost[r] = (cost[r] || 0) + v;
  return { shapes, cost };
}
