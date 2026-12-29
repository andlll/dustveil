// [STUDIO.md §9.388, richiesta dell'autore: "orme dei cavalli sulla sabbia
// [...] e sfx di onde del mare che arrivano a riva"] Dove c'e' sabbia e dove
// c'e' il mare, dai dati della mappa: niente da disegnare a mano ne' da
// scrivere nelle mappe, vale anche per quelle dell'editor.
//
// - La sabbia (sandMap): le celle da 8 px dentro le macchie "sabbia"
//   (patches, §9.99), fino a meta' della loro sfumatura; una macchia di un
//   altro tipo dipinta sopra la copre. Niente acqua ne' ponti. Le orme
//   (footprints.js) nascono solo qui.
// - Il mare (seaMap): l'acqua larga. Un fiume e' una striscia: in nessun
//   punto la riva e' piu' lontana della meta' della sua larghezza. Il mare
//   e' l'acqua dove la riva dista almeno SEA_R px (misurati sul suolo: la
//   verticale e' schiacciata, ISO), piu' quella attorno, fino alla riva.
//   Fuori dalla mappa l'acqua continua: conta come aperta.
// - La battigia (shore): le celle di mare che toccano la sabbia. Da qui il
//   suono delle onde (surfNoise). Una riva senza sabbia, o la sabbia lungo
//   un fiume (lvl08, lvl09), non ne ha.
//
// Tutto si calcola una volta per mondo (le celle sono ferme) e solo se nella
// mappa c'e' della sabbia.

import { waterMap } from "./effects.js";
import { ISO, clearBridges } from "./rivers.js";
import { dhypot } from "./dmath.js"; // §9.152

const C = 8;                    // come le celle dell'acqua (effects.js waterMap)
const SAND_EDGE = 0.5;          // quanta parte della sfumatura della macchia e' sabbia
export const SEA_R = 320;       // px: oltre 640 di larghezza non e' piu' un fiume (i piu' larghi della campagna: 600)

// le celle il cui centro sta nel poligono P, a v
function fillPoly(grid, gw, gh, P, v) {
  let y0 = Infinity, y1 = -Infinity;
  for (const p of P) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const xs = [];
  for (let cy = Math.max(0, Math.floor(y0 / C)); cy <= Math.min(gh - 1, Math.floor(y1 / C)); cy++) {
    const y = (cy + 0.5) * C;
    xs.length = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      if ((P[i][1] > y) !== (P[j][1] > y)) xs.push(P[i][0] + (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const a = Math.max(0, Math.ceil(xs[q] / C - 0.5)), b = Math.min(gw - 1, Math.floor(xs[q + 1] / C - 0.5));
      if (a <= b) grid.fill(v, cy * gw + a, cy * gw + b + 1);
    }
  }
}

// { C, gw, gh, grid } (1 = sabbia), o null se nella mappa non ce n'e'.
// w.patches si rifa' con la mappa (l'editor): la cache vale per quella lista
export function sandMap(w) {
  const L = w.patches || [];
  if (w._sand !== undefined && w._sandOf === L) return w._sand;
  w._sandOf = L; w._sea = undefined;
  if (!L.some((g) => g.bg === "sabbia")) return (w._sand = null);
  const gw = Math.ceil(w.roomW / C), gh = Math.ceil(w.roomH / C), grid = new Uint8Array(gw * gh);
  for (const g of L) {
    const P = g.P.map((p, k) => [p[0] + (g.out[k][0] - p[0]) * SAND_EDGE, p[1] + (g.out[k][1] - p[1]) * SAND_EDGE]);
    fillPoly(grid, gw, gh, P, g.bg === "sabbia" ? 1 : 0);
  }
  const wm = waterMap(w);
  if (wm) for (let k = 0; k < grid.length; k++) if (wm.grid[k]) grid[k] = 0;
  clearBridges(w, grid, C, gw, gh);
  return (w._sand = { C, gw, gh, grid });
}

export function onSand(w, x, y) {
  const m = sandMap(w);
  if (!m) return false;
  const cx = Math.floor(x / C), cy = Math.floor(y / C);
  return cx >= 0 && cy >= 0 && cx < m.gw && cy < m.gh && m.grid[cy * m.gw + cx] === 1;
}

// La distanza sul suolo (px) di ogni cella dalla piu' vicina con zero(k),
// in due passate (gli otto vicini); fuori dalla mappa non c'e' niente
function distances(gw, gh, zero) {
  const D = new Float32Array(gw * gh), a = C, b = C / ISO, d = dhypot(a, b);
  for (let k = 0; k < D.length; k++) D[k] = zero(k) ? 0 : 1e9;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const k = y * gw + x;
      let v = D[k];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, D[k - 1] + a);
      if (y > 0) {
        v = Math.min(v, D[k - gw] + b);
        if (x > 0) v = Math.min(v, D[k - gw - 1] + d);
        if (x < gw - 1) v = Math.min(v, D[k - gw + 1] + d);
      }
      D[k] = v;
    }
  }
  for (let y = gh - 1; y >= 0; y--) {
    for (let x = gw - 1; x >= 0; x--) {
      const k = y * gw + x;
      let v = D[k];
      if (v === 0) continue;
      if (x < gw - 1) v = Math.min(v, D[k + 1] + a);
      if (y < gh - 1) {
        v = Math.min(v, D[k + gw] + b);
        if (x < gw - 1) v = Math.min(v, D[k + gw + 1] + d);
        if (x > 0) v = Math.min(v, D[k + gw - 1] + d);
      }
      D[k] = v;
    }
  }
  return D;
}

// { sea: Uint8Array (1 = mare), shore: Float32Array [x, y, ...] } della
// battigia, o null se nella mappa non c'e' una spiaggia sul mare
export function seaMap(w) {
  const sm = sandMap(w); // (azzera _sea se le macchie sono cambiate)
  if (w._sea !== undefined) return w._sea;
  const wm = sm && waterMap(w);
  if (!wm) return (w._sea = null);
  const { gw, gh, grid } = wm, far = distances(gw, gh, (k) => !grid[k]);
  let open = false;
  for (let k = 0; k < far.length && !open; k++) open = far[k] >= SEA_R;
  if (!open) return (w._sea = null);
  const near = distances(gw, gh, (k) => far[k] >= SEA_R), sea = new Uint8Array(gw * gh), shore = [];
  for (let k = 0; k < sea.length; k++) if (grid[k] && near[k] <= SEA_R + 2 * C) sea[k] = 1;
  const S = sm.grid;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const k = y * gw + x;
      if (sea[k] && ((x > 0 && S[k - 1]) || (x < gw - 1 && S[k + 1]) || (y > 0 && S[k - gw]) || (y < gh - 1 && S[k + gw]))) shore.push((x + 0.5) * C, (y + 0.5) * C);
    }
  }
  return (w._sea = shore.length ? { sea, shore: Float32Array.from(shore) } : null);
}

// Il suono delle onde (audio.js ambient "onde"): quanta battigia c'e' nella
// vista e attorno, ogni cella pesata da place (audio.js placement: 1 dentro
// la vista, giu' fino a 0 a 700 px dal bordo), come il fiume (effects.js
// riverNoise): pieno livello con SURF_FULL px di riva in vista, meta' con un
// quarto. pan: da che parte sta la riva.
export const SURF_FULL = 700;
export function surfNoise(w, cam, place) {
  const m = cam && seaMap(w);
  if (!m) return { level: 0, pan: 0 };
  let S = 0, P = 0;
  for (let k = 0; k < m.shore.length; k += 2) {
    const [g, pan] = place(m.shore[k], m.shore[k + 1]);
    if (g <= 0) continue;
    S += g; P += g * pan;
  }
  if (S <= 0) return { level: 0, pan: 0 };
  return { level: Math.min(1, Math.sqrt(S * C / SURF_FULL)), pan: P / S };
}
