// §9.373, le ottimizzazioni: le scorciatoie danno gli stessi risultati dei
// conti fatti per intero (posizioni in fila, scatole tenute, griglia, liste per
// evento, ordine di disegno, particelle addormentate, testo della firma).
import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/world.js";
import { Particles, partType } from "../src/particles.js";
import { Pathing } from "../src/pathing.js";
import { encodeGraph, sign, signedJson } from "../src/save.js";
import { coverage, pixelsOf, runsOf } from "../src/minimap.js";
import { dhypot } from "../src/dmath.js";

const box = (w, h) => ({ kind: 1, bbox: [0, 0, w - 1, h - 1], origin: [w >> 1, h >> 1] });
const objects = {
  ally_warrior: { sprite: "u", mask: "u", parents: ["ally_unit"], depth: 0, solid: true },
  enemy_warrior: { sprite: "u", mask: "u", parents: ["enemy_unit"], depth: 0, solid: true },
  albero: { sprite: "h", mask: "h", parents: ["natural_parent"], depth: 0, solid: true },
  freccia: { sprite: null, mask: null, parents: [], depth: -5, solid: false },
};
const input = { down: new Set(), pressed: new Set(), released: new Set(), mouse: [false, false, false], mousePressed: [false, false, false], mouseReleased: [false, false, false], inside: false, x: 0, y: 0 };
const rng = (s) => () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };

test("mondo: ricerche, scatole, griglia e liste come i conti per intero, fra nascite, mosse e morti", () => {
  const w = new World({ objects, masks: { u: box(32, 32), h: box(220, 130) }, assets: { sprites: {} }, g: {}, roomW: 4000, roomH: 4000 });
  let steps = 0;
  w.register("ally_warrior", { step(i) { steps++; w.setPos(i, i.x + i.vx, i.y + i.vy); }, draw() {}, stepEnd() {} });
  const R = rng(5), names = ["ally_warrior", "enemy_warrior", "albero", "freccia"], all = ["ally_unit", "enemy_unit", "natural_parent", "freccia"];
  const born = (n) => { const i = w.create(n, R() * 4000, R() * 4000); i.vx = R() * 40 - 20; i.vy = R() * 40 - 20; i.depth = Math.floor(R() * 5) - i.y; return i; };
  for (let k = 0; k < 200; k++) born(names[k % 4]);
  for (let s = 0; s < 60; s++) {
    const alive = w.instances.filter((i) => i.alive), before = steps;
    w.step(input, 0, 0);
    assert.equal(steps - before, alive.filter((i) => i.object === "ally_warrior").length, "un passo a testa");
    for (let k = 0; k < 4; k++) born(names[Math.floor(R() * 4)]);
    for (let k = 0; k < 4; k++) { const l = w.instances.filter((i) => i.alive); w.destroy(l[Math.floor(R() * l.length)]); }
    const live = w.instances.filter((i) => i.alive);
    for (const i of live) {
      if (i._slot >= 0) assert.deepEqual([w._xs[i._slot], w._ys[i._slot]], [i.x, i.y]);
      if (i._bb) assert.deepEqual([...i._bb], [...w.bbox(i)]);
    }
    const x = R() * 4000, y = R() * 4000;
    for (const n of all) {
      const l = live.filter((i) => i.object === n || i.parents.includes(n));
      let best = null, bd = Infinity;
      for (const i of l) { const d = (i.x - x) * (i.x - x) + (i.y - y) * (i.y - y); if (d < bd) { bd = d; best = i; } }
      assert.equal(w.nearest(x, y, n), best, n);
      assert.deepEqual(w.inRect(n, x - 500, y - 400, x + 500, y + 400), l.filter((i) => i.x > x - 500 && i.x < x + 500 && i.y > y - 400 && i.y < y + 400));
    }
    const near = new Set(w._nearList([x - 300, y - 300, x + 300, y + 300]));
    for (const i of live) { const b = w.bbox(i); if (b && b[0] < x + 300 && b[2] > x - 300 && b[1] < y + 300 && b[3] > y - 300) assert.ok(near.has(i), "nella griglia"); }
    assert.deepEqual(w.having("draw").filter((i) => i.alive), live.filter((i) => i.object === "ally_warrior"));
    assert.deepEqual(w.sorted().map((i) => i.id), live.slice().sort((a, b) => b.depth - a.depth || a.id - b.id).map((i) => i.id));
  }
});

test("percorsi: la ricerca in ampiezza coi varchi e i blocchi, cella per cella", () => {
  const w = new World({ objects, masks: {}, assets: { sprites: {} }, g: {}, roomW: 1280, roomH: 960 });
  const p = new Pathing(w, 1280, 960), R = rng(9), { gw, gh } = p, N = gw * gh;
  for (let k = 0; k < N; k++) { if (R() < 0.25) p.cost[k] = 1000; if (R() < 0.05) p.enemyBlock[k] = 1; if (R() < 0.1) p.enemyPass[k] = 1; }
  for (const enemy of [false, true]) {
    const g = 11 * gw + 17;
    p.cost[g] = 0; p.enemyBlock[g] = 0;
    const open = (k) => (p.cost[k] < 1000 || (enemy && p.enemyPass[k])) && !(enemy && p.enemyBlock[k]);
    const want = new Array(N).fill(-1), q = [g];
    want[g] = 0;
    for (const k of q) for (const n of [k % gw < gw - 1 ? k + 1 : -1, k % gw ? k - 1 : -1, k - gw, k + gw]) if (n >= 0 && n < N && want[n] === -1 && open(n)) { want[n] = want[k] + 1; q.push(n); }
    assert.deepEqual([...p.goalField(17 * 32 + 5, 11 * 32 + 5, enemy)], want);
  }
});

test("particelle: un sistema fermo dorme, e svegliato ha le eta' giuste", () => {
  const mk = () => { const P = new Particles(), ps = P.systemCreate(0, "grass"), em = P.emitterCreate(ps); P.region(em, 0, 100, 0, 100, "rectangle", "linear");
    P.burst(ps, em, partType({ sprite: "spiga", size: [1, 1, 0, 0], life: [500, 500] }), 40); ps.emitters.length = 0; return [P, ps]; };
  const [P, ps] = mk(), a0 = ps.parts.map((q) => q.age);
  for (let k = 0; k < 300; k++) P.step();
  P.syncAll();
  assert.deepEqual(ps.parts.map((q) => q.age), a0.map((a) => a + 300));
  for (let k = 0; k < 10; k++) P.step();
  P.wake(ps);
  assert.deepEqual(ps.parts.map((q) => q.age), a0.map((a) => a + 310));
  for (let k = 0; k < 250; k++) P.step();
  assert.equal(P.count, 0, "muoiono al loro passo");
});

test("salvataggio: il testo firmato e' quello di prima, e gli errori dicono dove", () => {
  const d = { game: "535", v: 1, room: "x", state: { a: [1, null, "e\"", { $t: 2 }], u: undefined } };
  assert.equal(signedJson(d), JSON.stringify(sign(d)));
  assert.throws(() => encodeGraph({ a: { b: [1, () => 1] } }, { isInstance: () => false }), /funzione in \$\.a\.b\[1\]/);
  assert.throws(() => encodeGraph({ q: new Map([[1, new Date()]]) }, { isInstance: () => false }), /classe Date in \$\.q<v>/);
});

test("minimappa: la copertura e le corse della parte scoperta, come celle e pixel uno per uno", () => {
  const R = rng(3), T = Float64Array.from({ length: 256 }, (_, k) => k / 255);
  for (const [W, H, sz, rad] of [[7000, 5000, 28, 40], [3200, 3200, 60, 26.5], [4100, 2300, 13.7, 40]]) {
    const C = 16, gw = Math.ceil(W / C), gh = Math.ceil(H / C), mw = Math.ceil(W / sz), mh = Math.ceil(H / sz);
    const grid = Uint8Array.from({ length: gw * gh }, () => (R() < 0.4 ? 0 : R() < 0.5 ? 255 : Math.floor(R() * 256)));
    const sum = new Float32Array(mw * mh), n = new Uint16Array(mw * mh);
    for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
      const p = Math.min(mh - 1, Math.floor((cy + 0.5) * C / sz)) * mw + Math.min(mw - 1, Math.floor((cx + 0.5) * C / sz));
      sum[p] += grid[cy * gw + cx] / 255; n[p]++;
    }
    for (let p = 0; p < sum.length; p++) sum[p] = n[p] ? sum[p] / n[p] : 0;
    const cov = coverage(pixelsOf(gw, gh, C, sz, mw, mh), grid, T);
    assert.deepEqual(cov, sum);
    const corner = (x, y) => {
      const qx = x < rad ? rad - x : x > mw - rad ? x - (mw - rad) : 0, qy = y < rad ? rad - y : y > mh - rad ? y - (mh - rad) : 0;
      return !qx || !qy ? 1 : Math.max(0, Math.min(1, rad + 0.5 - dhypot(qx, qy)));
    };
    const drawn = new Float64Array(mw * mh);
    for (const [x, y, l, a] of runsOf(cov, mw, mh, rad)) drawn.fill(a, y * mw + x, y * mw + x + l);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) assert.equal(drawn[y * mw + x], Math.round(sum[y * mw + x] * corner(x + 0.5, y + 0.5) * 16) / 16);
  }
});
