// [STUDIO.md §9.393] Il disegno delle mura nuove (cintadraw.js) dove una porta
// sta vicina alla torretta che ha dietro: chi sta davanti a chi, e la fila
// alla stessa altezza. In tutte le direzioni, con le due facce
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNet, SQ3 } from "../src/cintadraw.js";
import { featureShapes } from "../src/cinta.js";
import { CINTA_GEO as G } from "../src/cintageo.js";

const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const L = 640, DIR = { m65: 75, p65: 105, m30: 45, p30: 135, m8: 15, p8: 165 };
// tre nodi in fila dall'alto in basso; la porta sul tratto `k`, a `d` px a terra dalla torretta di mezzo
function net(a, face, k, d) {
  const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180) / SQ3, at = (q) => [3000 + c * q, 3000 + s * q];
  return buildNet(featureShapes([{ side: "red", nodes: [at(-L), at(0), at(L)], faces: [face, face], gates: [[k, k ? 1 - d / L : d / L]] }]));
}

test("§9.393 porta vicina alla torretta dietro: il pezzo in mezzo davanti alla torretta, dietro la porta", () => {
  let short = 0;
  for (const [n, a] of Object.entries(DIR)) for (const face of ["est", "int"]) for (let d = 160; d <= 500; d += 10) {
    const N = net(a, face, 1, d), gate = N.recs.find((r) => r.k === "g"), T = [...N.turrets.values()].find((t) => t.x === 3000);
    const up = N.recs.find((r) => r.k === "m" && r.bx === 3000 && r.by === 3000), id = `${n}_${face} ${d}`;
    assert.ok(gate && T, id);
    for (const q of gate.geo.strips) if (hit(q.box, T.body || T.box)) assert.ok(q.depth < T.depth, "la porta davanti alla torretta: " + id);
    if (!up) continue; // la porta e' attaccata alla torretta
    short++;
    for (const s of up.geo.strips) {
      if (hit(s.box, T.box)) assert.ok(s.depth < T.depth, "il pezzo davanti alla torretta: " + id);
      for (const q of gate.geo.strips) if (hit(s.box, q.box)) assert.ok(q.depth < s.depth, "la porta davanti al pezzo: " + id);
    }
  }
  assert.ok(short > 100);
});

test("§9.393 la porta e i pezzi della sua fila stanno sulla stessa linea", () => {
  for (const [n, a] of Object.entries(DIR)) for (const face of ["est", "int"]) for (const k of [0, 1]) for (const d of [165, 230, 280, 395]) {
    const N = net(a, face, k, d), gate = N.recs.find((r) => r.k === "g"), id = `${n}_${face} tratto ${k}, ${d}`;
    // il piede davanti (cl) di ogni disegno, in px sulla perpendicolare al tratto
    const ang = a * Math.PI / 180, dx = Math.cos(ang), dy = Math.sin(ang) / SQ3, l = Math.hypot(dx, dy);
    const off = (r, g) => { const [x, y] = n[0] === "p" ? g.cr : g.cl; return ((r.geo.ox + x - 3000) * -dy + (r.geo.oy + y - 3000) * dx) / l; };
    const want = off(gate, G.porte[gate.mname]);
    // (i pezzi attaccati alla porta, non quelli di la' da una torretta)
    for (const r of N.recs) if (r.k === "m" && ((r.ax === gate.bx && r.ay === gate.by && gate.bx !== 3000) || (r.bx === gate.ax && r.by === gate.ay && gate.ax !== 3000)))
      assert.ok(Math.abs(off(r, G.muri[r.mname]) - want) < 2.5, `${id}: ${off(r, G.muri[r.mname]).toFixed(1)} contro ${want.toFixed(1)}`);
  }
});
