// §9.399: i gruppi di piante che ricrescono dal loro seme (plants.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { Particles } from "../src/particles.js";
import { vrand, withVrand } from "../src/rng.js";
import { grow, thin, groupEntry, regrow } from "../src/plants.js";
import { campoCreate, campoStep, decorCreate, clipDecor, plantsState, plantsRestore } from "../src/effects.js";
import { encodeGraph, decodeGraph } from "../src/save.js";

const world = (instances = []) => ({ particles: new Particles(), instances, inTerrain: () => false, g: {}, roomW: 2000, roomH: 2000 });
const looks = (w) => w.particles.systems.filter((s) => s.parts.length)
  .map((s) => [s.id, s.depth, s.cat, s.autoDraw, s.parts.map((q) => [q.x, q.y, q.size, q.ang, q.ph, q.per, q.col, q.age, q.life, q.t.sprite])]);
// salva w e lo rimette in un mondo nuovo (come snapshot.js)
function reload(w) {
  const P = w.particles;
  P.syncAll();
  const { list, own } = plantsState(w);
  const s = decodeGraph(JSON.parse(JSON.stringify(encodeGraph({ list, systems: P.systems.filter((q) => !own.has(q)), seq: P.seq }, { isInstance: () => false }))));
  const w2 = world(w.instances.map(({ grass_rows, crop_rows, ...i }) => ({ ...i })));
  const saved = s.systems.length; // (plantsRestore ci aggiunge le piante)
  w2.particles.systems = s.systems; w2.particles.seq = s.seq;
  plantsRestore(w2, s.list);
  return { w2, list, saved };
}

test("withVrand: sempre la stessa sequenza, e gli effetti riprendono dalla loro", () => {
  const three = () => [vrand(), vrand(), vrand()];
  assert.deepEqual(withVrand(7, three), withVrand(7, three));
  assert.notDeepEqual(withVrand(7, three), withVrand(8, three));
  assert.notDeepEqual(three(), three());
  assert.throws(() => withVrand(7, () => { throw new Error("x"); }), /x/);
  assert.notDeepEqual(three(), withVrand(7, three));
});

test("macchie e campi: la voce e' piccola e il gruppo ricresce uguale, coi buchi", () => {
  const a = { id: 1, object: "burst_erba1", x: 600, y: 600, alive: true }, b = { id: 2, object: "campo", x: 1200, y: 900, alive: true };
  const w = world([a, b]);
  decorCreate(a, w); campoCreate(b, w);
  w.particles.systemCreate(-5, "fire"); // un sistema d'altro in mezzo
  for (const s of b.crop_rows) s.autoDraw = false; // un campo nemico non visto
  for (let k = 0; k < 50; k++) w.particles.step();
  clipDecor(w, a, (x, y) => Math.hypot(x - 620, y - 600) < 60);
  clipDecor(w, a, (x, y) => Math.hypot(x - 500, y - 640) < 40); // un secondo edificio
  const n = a.grass_rows.reduce((s, r) => s + r.parts.length, 0);
  assert.ok(n < 2600 && n > 1500);
  const { w2, list, saved } = reload(w);
  assert.equal(saved, 1, "fra i sistemi salvati nessuna pianta");
  assert.ok(JSON.stringify(encodeGraph(list, { isInstance: () => false })).length < 4000);
  assert.deepEqual(looks(w2), looks(w));
  assert.equal(w2.particles.seq, w.particles.seq);
  // e salvato di nuovo
  assert.deepEqual(plantsState(w2).list, list);
  assert.deepEqual(looks(reload(w2).w2), looks(w));
});

test("un campo in fiamme si salva com'e'; bruciato del tutto, niente", () => {
  const i = { id: 3, object: "campo", x: 800, y: 800, alive: true, visible: true, onfire: 1, firestarted: 0, life: 100, slife: 100 };
  const w = world([i]);
  campoCreate(i, w);
  campoStep(i, w);
  for (let k = 0; k < 740; k++) w.particles.step();
  const { w2, list } = reload(w), crops = (x) => looks(x).filter((s) => s[2] === "grass");
  assert.ok(list[0].rows && list[0].seed === undefined);
  assert.deepEqual(crops(w2), crops(w));
  for (let k = 0; k < 100; k++) w.particles.step();
  assert.equal(plantsState(w).list.length, 0);
});

test("se il gruppo non e' piu' quello di allora: niente buchi a caso, si ripulisce col terreno di adesso", () => {
  const a = { id: 1, object: "burst_grano1", x: 600, y: 600, alive: true }, w = world([a]);
  decorCreate(a, w);
  clipDecor(w, a, (x) => x < 500);
  const { list } = plantsState(w), w2 = world([{ id: 1, object: "burst_grano1", x: 600, y: 600, alive: true }]);
  list[0].sum ^= 1;
  w2.inTerrain = (x) => x > 700;
  plantsRestore(w2, list);
  const xs = w2.particles.systems.flatMap((s) => s.parts.map((q) => q.x));
  assert.ok(xs.some((x) => x < 500) && xs.every((x) => x <= 700));
  // un'istanza che non c'e' piu': la voce si salta
  assert.doesNotThrow(() => plantsRestore(world(), list));
});

test("thin conta le particelle e tiene i numeri di nascita", () => {
  const P = new Particles(), type = { life: [9, 9], size: [1, 1, 0, 0], speed: [0, 0, 0, 0], direction: [0, 0, 0, 0], orientation: [0, 0, 0, 0], gravity: [0, 0] };
  const make = () => { const s = P.systemCreate(0, "grass"); for (let k = 0; k < 10; k++) P.create(s, k, 0, type, 1); return [s]; };
  const rows = grow(P, make);
  thin(P, rows[0], (q) => q.x % 2 === 0);
  thin(P, rows[0], (q) => q.x === 5);
  assert.equal(P.count, 4);
  const e = groupEntry(rows), again = regrow(P, make, e);
  assert.equal(again.same, true);
  assert.deepEqual(again.rows[0].parts.map((q) => q.x), [1, 3, 7, 9]);
  assert.equal(again.rows[0].id, rows[0].id);
});
