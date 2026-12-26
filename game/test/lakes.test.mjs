// [§9.375] I laghi: una linea chiusa (l'ultimo punto uguale al primo) e' un
// anello d'acqua con l'isola dentro; con `fill` (il pennello "Acqua"
// dell'editor) e' tutta acqua. La nebbia della schermaglia, uguale per tutti.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { riverGeometry, riverCells, isLake } from "../src/rivers.js";
import { validateMap, newMap } from "../src/mapfile.js";
import { allowedObjects } from "../src/editmap.js";
import { waterCrossings } from "../src/modbridge.js";
import { fogView, fogBoth, nearView, FOG_SIGHT } from "../src/stealth.js";

const room = { width: 4000, height: 4000 };
const ring = [[1000, 1000], [2000, 700], [3000, 1000], [3200, 2000], [2400, 2900], [1200, 2600], [1000, 1000]];
const wet = (rv) => {
  const w = { roomW: 4000, roomH: 4000, rivers: [riverGeometry({ ...rv, room })], instances: [], all: () => [], bridges: [] };
  const rc = riverCells(w);
  return (x, y) => rc.grid[Math.floor(y / rc.C) * rc.gw + Math.floor(x / rc.C)] === 1;
};

test("§9.375 una linea chiusa: un lago, con o senza isola", () => {
  assert.ok(isLake(ring));
  assert.ok(!isLake(ring.slice(0, -1)));
  assert.ok(!isLake([[0, 0], [10, 0], [0, 0]])); // (avanti e indietro: una linea)
  const a = wet({ pts: ring, width: 200 }), b = wet({ pts: ring, width: 120, fill: true });
  for (const at of [a, b]) {
    // (l'acqua lungo la linea, anche sulla giunta: la linea lisciata e
    // schiacciata dalla prospettiva passa a qualche decina di px dai punti)
    for (const [x, y] of ring) assert.ok([-60, -30, 0, 30, 60].some((d) => at(x + d, y) || at(x, y + d)), `${x}, ${y}`);
    assert.ok(!at(300, 300) && !at(3800, 3800), "fuori asciutto");
  }
  assert.ok(!a(2100, 1800), "l'isola");
  assert.ok(b(2100, 1800), "tutto acqua");
});

test("§9.375 `fill` nella mappa: solo true, e solo sulle linee chiuse", () => {
  const objects = JSON.parse(readFileSync(new URL("../assets/objects.json", import.meta.url), "utf8")), allowed = allowedObjects();
  const v = (rv) => validateMap({ ...newMap(), instances: [], rivers: [rv] }, allowed, objects);
  assert.deepEqual(v({ pts: ring, width: 120, fill: true }).map.rivers[0].fill, true);
  assert.equal(v({ pts: ring, width: 120 }).map.rivers[0].fill, undefined);
  assert.ok(v({ pts: ring, width: 120, fill: 1 }).errors);
  assert.ok(v({ pts: ring.slice(0, -1), width: 120, fill: true }).errors);
});

test("§9.375 una strada che attraversa un lago pieno: un ponte solo, in mezzo", () => {
  const road = [[2000, 100], [2000, 3900]];
  const lake = waterCrossings(road, { pts: ring, width: 120, fill: true });
  assert.equal(lake.length, 1);
  assert.equal(waterCrossings(road, { pts: ring, width: 120 }).length, 2, "l'anello con l'isola: due, uno per riva");
});

test("§9.375 nebbia uguale per tutti: la vista del giocatore nella schermaglia", () => {
  const bank = { object: "nebbia_banco", alive: true, x: 1000, y: 1000, rx: 520 };
  const unit = { alive: true, x: 1100, y: 1050 };
  const w = (g, d) => ({ g, exists: (n) => n === "nebbia_banco", all: (n) => (n === "nebbia_banco" ? [bank] : n === "ally_unit" ? [unit] : []),
                         nearWithin: (i, o, r) => d < r, distanceToInstance: () => d });
  assert.equal(fogView(w({ sk: {} }, 0), unit), FOG_SIGHT);
  assert.equal(fogView(w({ sk: {} }, 0), { x: 1000, y: 1300 }), 1, "fuori dal banco");
  assert.equal(fogView(w({}, 0), unit), 1, "nella campagna no");
  assert.ok(!fogBoth(w({ sk: {}, stealth: 1 }, 0)));
  // un nemico a 200 px da un alleato nel banco, con 300 px di vista: non si vede; a 100 si'
  assert.equal(nearView(w({ sk: {} }, 200), {}, "ally_unit", 300, 600), false);
  assert.equal(nearView(w({ sk: {} }, 100), {}, "ally_unit", 300, 600), true);
  assert.equal(nearView(w({}, 200), {}, "ally_unit", 300, 600), true);
});
