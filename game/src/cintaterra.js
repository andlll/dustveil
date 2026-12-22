// [STUDIO.md §9.338, segnalazione dell'autore] Dove le mura nuove non vanno:
// l'acqua dei fiumi (anche sotto i ponti: un muro non chiude un ponte), le
// montagne del generatore, i ponti modulari (rampe comprese). La prova e'
// sulla pianta intera dei pezzi e delle torrette, a passi di 8 px (le celle
// dell'acqua e delle montagne), non sul solo centro: nel gioco
// (cintaplace.js chainFree) e nell'editor (editcinta.js).
import { waterOnly, modPieces, modShape, MOD_CELL } from "./modbridge.js";
import { mountainCells, mountainIn } from "./mountains.js";
import { K, HALF, T, gdir, gnorm } from "./cintadraw.js";

const STEP = 8;

// blocked(x, y): il terreno del mondo w com'e' adesso (una volta per
// prova: si rifa' se cambiano fiumi, montagne o ponti)
export function wallBlocked(w) {
  const wet = waterOnly(w), mc = mountainCells(w);
  const C = MOD_CELL, bridges = new Set();
  for (const i of modPieces(w)) modShape(i, (x, y) => bridges.add(Math.floor(y / C) * 100000 + Math.floor(x / C)));
  return (x, y) => wet(x, y) || (!!mc && mountainIn(mc, x, y, x, y))
    || (bridges.size > 0 && bridges.has(Math.floor(y / C) * 100000 + Math.floor(x / C)));
}

// i punti di prova della pianta di un pezzo da A a B (da `from` a `to`
// della lunghezza), spesso T: file lungo l'asse ogni 8 px
export function pieceSamples(ax, ay, bx, by, from = 0, to = 1, f) {
  const [dx, dy, len] = gdir(ax, ay, bx, by), n = gnorm([dx, dy]);
  const rows = Math.max(2, Math.ceil(T / STEP));
  const steps = Math.max(1, Math.ceil(len * (to - from) / STEP));
  for (let s = 0; s <= steps; s++) {
    const t = from + (to - from) * s / steps, px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
    for (let r = 0; r <= rows; r++) {
      const u = (r / rows - 0.5) * T;
      if (f(px + n[0] * u, py + n[1] * u * K)) return true;
    }
  }
  return false;
}

// lo stesso per la base di una torretta (il quadrato a 45 gradi in (x, y))
export function turretSamples(x, y, f) {
  const a = HALF * Math.SQRT2, b = a * K, m = Math.ceil(2 * HALF / STEP);
  for (let p = 0; p <= m; p++) for (let q = 0; q <= m; q++) {
    const u = 2 * p / m - 1, v = 2 * q / m - 1;
    if (f(x + a * (u + v) / 2, y + b * (v - u) / 2)) return true;
  }
  return false;
}

// una catena di nodi tocca il terreno vietato? (le torrette che ci sono
// gia', `have`: Set di nodeKey, non si riprovano)
export function chainOnTerrain(blocked, chain, have = null, keyOf = null, noNodes = false) { // (§9.356 noNodes: la palizzata, senza torrette)
  for (let k = 0; k + 1 < chain.length; k++) {
    const [ax, ay] = chain[k], [bx, by] = chain[k + 1];
    if (pieceSamples(ax, ay, bx, by, 0, 1, blocked)) return true;
  }
  for (const [x, y] of chain) {
    if (noNodes) break;
    if (have && keyOf && have.has(keyOf(x, y))) continue;
    if (turretSamples(x, y, blocked)) return true;
  }
  return false;
}
