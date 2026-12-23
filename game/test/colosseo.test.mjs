// [§9.369] Il Colosseo: 5000 di pietra, uno stadio ogni 1000, a 1000 rimasti
// non si zappa piu' (colosseo_rovina) e un militare (o un abitante) lo grida; i posti di
// lavoro lungo l'ellisse; nella scheda Speciali dell'editor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { World } from "../src/world.js";
import { Pathing, GRID } from "../src/pathing.js";
import { COLOSSEO, stageOf, colosseo, colosseoRovina, basePoints } from "../src/colosseo.js";
import { SPECIAL_OBJECTS, catalogObjects } from "../src/editmap.js";
import { mmIcon } from "../src/minimap.js";
import { DIALOGS } from "../src/hints.js";

const OBJECTS = new URL("../assets/objects.json", import.meta.url), MASKS = new URL("../assets/masks.json", import.meta.url);
const ATLAS = new URL("../assets/atlas.json", import.meta.url);
const skip = !existsSync(OBJECTS) || !existsSync(MASKS);
const read = (u) => JSON.parse(readFileSync(u, "utf8"));

function mk() {
  const objects = read(OBJECTS);
  const w = new World({ objects, masks: read(MASKS).sprites, assets: { sprites: {} }, g: { frame: 0 }, roomW: 4000, roomH: 4000 });
  const p = new Pathing(w, 4000, 4000);
  w.path = p;
  w.register("colosseo", colosseo(p, objects.colosseo));
  w.register("colosseo_rovina", colosseoRovina(p, objects.colosseo_rovina));
  return { w, p };
}

test("§9.369 gli stadi: uno ogni 1000 di pietra, l'ultimo al limite", () => {
  assert.deepEqual([5000, 4001, 4000, 3000, 2000, 1001, 1000, 998].map(stageOf), [0, 0, 1, 2, 3, 3, 4, 4]);
});

test("§9.369 gli oggetti: la cava e' pietra, quello che resta no; editor e minimappa", { skip }, () => {
  const o = read(OBJECTS);
  assert.deepEqual(o.colosseo.parents, ["stone_parent", "natural_parent"]);
  assert.deepEqual(o.colosseo_rovina.parents, ["natural_parent"]);
  assert.equal(o.colosseo_rovina.mask, "colosseo");
  assert.deepEqual(o.colosseo.slices.map((s) => s[1]), o.colosseo_rovina.slices.map((s) => s[1]));
  assert.ok(SPECIAL_OBJECTS.includes("colosseo") && !catalogObjects().includes("colosseo_rovina"));
  assert.equal(mmIcon("colosseo"), "mm_ruin");
  assert.deepEqual(["dialogo_colosseo", "dialogo_colosseo_2"].map((n) => [DIALOGS[n].who[0], !!o[n]]), [["ally_militare", true], ["ally_omino", true]]);
  if (existsSync(ATLAS)) {
    const a = read(ATLAS), s = a.sprites;
    for (const n of COLOSSEO.stages) {
      assert.deepEqual([s[n].origin, s[n].width, s[n].height, s[n].group], [s.colosseo.origin, s.colosseo.width, s.colosseo.height, "colosseo"]);
      for (let k = 0; k < o.colosseo.slices.length; k++) assert.ok(s[`${n}#${k}`], `${n}#${k}`);
    }
    assert.equal(a.groups.colosseo.tier, "colosseo"); // non in ogni partita
  }
});

test("§9.369 zappato: gli stadi, poi un ostacolo che non e' piu' pietra", { skip }, () => {
  const { w, p } = mk();
  const seen = [];
  w.hooks.quarry = (i) => seen.push(i.object);
  const i = w.create("colosseo", 2000, 2000);
  p.initCost();
  const cell = () => p.costAt(Math.floor(2000 / GRID), Math.floor(2000 / GRID));
  assert.equal(cell(), 1000);
  assert.equal(i.stone, 5000);
  const box = w.bbox(i);
  assert.ok(box);
  const look = (q) => new Set(q.fette.map((f) => f.sprite_index.split("#")[0]));
  for (const [stone, spr] of [[4000, "colosseo_2"], [3000, "colosseo_3"], [2000, "colosseo_4"]]) {
    i.stone = stone + 1; w.fire(i, "step");
    assert.ok(!look(i).has(spr));
    i.stone = stone; w.fire(i, "step");
    assert.deepEqual([...look(i)], [spr]);
    assert.ok(i.fette.every((f) => f.fadeT > 0));
    assert.deepEqual(w.bbox(i), box); // la maschera non segue lo sprite
  }
  const old = i.fette;
  i.stone = 999; w.fire(i, "step"); // (due civili nello stesso passo)
  assert.ok(!i.alive && old.every((f) => !f.alive));
  assert.equal(w.number("stone_parent"), 0);
  const [r] = [...w.all("colosseo_rovina")];
  assert.deepEqual([r.x, r.y, [...look(r)][0]], [2000, 2000, "colosseo_5"]);
  assert.deepEqual(w.bbox(r), [2000 - 635 + 197, 2000 - 525 + 220, 2000 - 635 + 1086, 2000 - 525 + 824]);
  assert.equal(cell(), 1000); // ancora un ostacolo, anche per le frecce
  assert.equal(w.blocksShots(r), true);
  assert.deepEqual(seen, ["colosseo", "colosseo", "colosseo", "colosseo_rovina"]);
  const P = basePoints(w, r), b = w.bbox(r);
  assert.ok(P.length > 20 && P.every(([x, y]) => x > b[0] && x < b[2] && y > b[1] && y < b[3]));
});
