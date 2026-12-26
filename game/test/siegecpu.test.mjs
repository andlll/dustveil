// [§9.376] Le macchine d'assedio della CPU nella schermaglia (siegecpu.js):
// chi e' il bersaglio con le mura aperte e chiuse, da dove esce una macchina,
// quante ne fa il castello e quanto aspettano i soldati.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { World } from "../src/world.js";
import { Pathing } from "../src/pathing.js";
import { siegeTarget, openTarget, nearestWall, siegeExit, siegeProduce, convoy, cpuSiege, siegePop } from "../src/siegecpu.js";
import { skirmishEco } from "../src/skirmish.js";

const OBJECTS = new URL("../assets/objects.json", import.meta.url), MASKS = new URL("../assets/masks.json", import.meta.url);
const skip = !existsSync(OBJECTS) || !existsSync(MASKS);

const remap = (w) => { w.path = new Pathing(w, 4000, 4000); w.path.initCost(); };
// il centro del giocatore a nord, la CPU a sud, in mezzo una fila di mura da
// un bordo all'altro (con `gap` pezzi in meno al centro)
function mk(gap = 0) {
  const objects = JSON.parse(readFileSync(OBJECTS, "utf8")), masks = JSON.parse(readFileSync(MASKS, "utf8"));
  const w = new World({ objects, masks: masks.sprites, assets: { sprites: {} }, g: { frame: 0, sk: {}, en: {} }, roomW: 4000, roomH: 4000 });
  const put = (o, x, y) => { const b = w.create(o, x, y); b.life = b.slife = 500; return b; };
  const hall = put("centro", 2000, 800), first = put("mura_ori", 0, 2000), q = w.bbox(first), step = Math.floor(q[2] - q[0]) - 2, walls = [first];
  for (let x = step; x < 4000 + step; x += step) walls.push(put("mura_ori", x, 2000));
  walls.sort((a, b) => Math.abs(a.x - 2000) - Math.abs(b.x - 2000));
  for (const b of walls.splice(0, gap)) w.destroy(b);
  remap(w);
  return { w, hall, walls, put };
}
const E = { siege: 2 }, canPay = (en, c, keep = {}) => Object.entries(c).every(([k, v]) => en[k] - (keep[k] || 0) >= v);
const pay = (en, c) => { for (const [k, v] of Object.entries(c)) en[k] -= v; };

test("§9.376 il bersaglio: gli edifici se ci si arriva, altrimenti le mura", { skip }, () => {
  const closed = mk(), at = { x: 2000, y: 3300 };
  assert.equal(openTarget(closed.w, at), null, "a piedi non si arriva a niente");
  const t = siegeTarget(closed.w, at);
  assert.equal(t.object, "mura_ori");
  assert.equal(t, nearestWall(closed.w, at));
  const open = mk(3);
  assert.equal(openTarget(open.w, at), open.hall);
  assert.equal(siegeTarget(open.w, at), open.hall, "con un varco, dritto al centro: non le mura, anche se sono piu' vicine");
  assert.notEqual(siegeTarget(closed.w, { ...at, sgSkip: t.id }), t, "un pezzo che non si riesce a battere: un altro");
});

test("§9.376 il castello: una macchina alla volta, pagata, al piu' quante ne vuole la difficolta'", { skip }, () => {
  const { w, put } = mk(3), c = put("enemy_castello", 2000, 3300), en = { wood: 460, gold: 170, stone: 0, food: 0 };
  remap(w);
  const make = (now) => siegeProduce(w, E, en, now, {}, canPay, pay, 30, true);
  make(0);
  assert.deepEqual([en.wood, en.gold, c.prodObj, c.prodUntil], [210, 110, "enemy_ariete", 3000]); // (il costo e il tempo del giocatore)
  make(2990);
  assert.equal(cpuSiege(w).length, 0);
  make(3000);
  assert.equal(cpuSiege(w).length, 1);
  assert.deepEqual([en.wood, en.gold, c.prodObj, siegePop(w)], [10, 10, "enemy_catapulta", 3]);
  make(6000);
  en.wood = en.gold = 1000;
  make(6010);
  assert.deepEqual(cpuSiege(w).map((m) => m.object).sort(), ["enemy_ariete", "enemy_catapulta"]);
  assert.equal(c.prodUntil, 0, "due: basta cosi'");
  // senza posto nella popolazione, niente
  for (const m of cpuSiege(w)) w.destroy(m);
  siegeProduce(w, E, en, 7000, {}, canPay, pay, 2, true);
  assert.equal(c.prodUntil, 0);
});

test("§9.376 l'uscita: un altro lato se a destra del castello e' chiuso", { skip }, () => {
  const { w, put } = mk(3), c = put("enemy_castello", 2000, 3300);
  assert.deepEqual(siegeExit(w, c), { x: 2200, y: 3400 }); // dove escono quelle del giocatore
  // una sacca: a destra tutto pieno di solidi
  for (let x = 2130; x <= 2500; x += 60) for (let y = 3150; y <= 3700; y += 40) put("mura_ori", x, y).slife = undefined;
  remap(w);
  const e = siegeExit(w, c);
  assert.ok(e && e.x <= 2000, JSON.stringify(e));
});

test("§9.376 i soldati aspettano le macchine appena partite; col giocatore chiuso, che ce ne sia una", { skip }, () => {
  const { w, put } = mk(), en = { shut: 1 };
  assert.equal(convoy(w, E, en, 1000), true, "chiuso e senza macchine: si aspetta");
  assert.equal(convoy(w, E, en, 1000 + 5 * 3600), false, "ma non per sempre");
  const m = put("enemy_ariete", 2000, 3300); m.eco = 1; m.siegeGo = 0;
  assert.equal(convoy(w, E, en, 2000), true);
  assert.equal(m.siegeGo, 1);
  assert.equal(m.ramTarget.object, "mura_ori");
  assert.ok(en.convoy > 2000 + 100 && en.convoy <= 2000 + 3600);
  assert.equal(convoy(w, E, en, en.convoy), false, "arrivano insieme");
  assert.equal(convoy(w, { siege: 0 }, { shut: 1 }, 10), false);
});

test("§9.376 quante macchine: la difficolta' e lo stile", () => {
  const n = (difficulty, style = "balanced") => skirmishEco({ difficulty, style }).siege;
  assert.deepEqual(["easy", "normal", "hard", "rigged"].map((d) => n(d)), [1, 2, 3, 4]);
  assert.deepEqual([n("normal", "aggressive"), n("hard", "static")], [3, 0]);
  for (const s of ["balanced", "aggressive", "defensive", "economic"]) assert.ok(skirmishEco({ difficulty: "normal", style: s }).buildOrder.includes("enemy_castello"), s);
  assert.ok(!skirmishEco({ difficulty: "normal", style: "raider" }).buildOrder.includes("enemy_castello")); // (solo contro chi si chiude)
});
