// [§9.374] La schermaglia a punteggio finita pari (skirmish.js, endgame.js):
// "PAREGGIO" a chi gioca contro la CPU e a tutti e due nella partita a due;
// un punto di differenza e' ancora vittoria o sconfitta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { skManager } from "../src/skirmish.js";
import { gameoverManager } from "../src/endgame.js";
import { audio } from "../src/audio.js";

// un mondo minimo: un edificio per parte, le risorse fanno il punteggio
const world = (g, extra = {}) => {
  const made = [];
  return Object.assign({
    room: "sk_padus", g, made, hooks: {}, exists: (n) => made.some(([m]) => m === n),
    number: (n) => (["ally_build", "enemy_build", "p2_build", "casa", "enemy_house"].includes(n) ? 1 : 0),
    all: () => [], create: (n, x, y, o) => { made.push([n, o]); return {}; },
  }, extra);
};
const time = { hours: 0, minutes: 20, seconds: 0 };
const run = (w) => skManager().alarm0({ alarm: { set() {} } }, w);

test("contro la CPU: pari e' pareggio, un punto in piu' o in meno no", () => {
  for (const [food, want, lost] of [[100, "gameover_manager", "draw"], [110, "victory_manager", undefined], [90, "gameover_manager", "score"]]) {
    const g = { ...time, food, sk: { victory: "score20", pop: 99 }, en: { food: 100 } }, w = world(g);
    run(w);
    assert.deepEqual([w.made.map(([n]) => n), g.skLost], [[want], lost], "cibo " + food);
    assert.equal(g.skResult, lost ? undefined : "win");
  }
});

test("a due: pari e' pareggio per tutti e due, senza un vincitore", () => {
  for (const [f1, f2, winner] of [[100, 100, 3], [110, 100, 1], [100, 110, 2]]) for (const local of [1, 2]) {
    const g = { ...time, food: f1, sk: { victory: "score20", pop: 99, pvp: true } };
    const w = world(g, { mp: { local, mirror1: world({ food: f1 }), mirror2: world({ food: f2 }) } });
    run(w); run(w); // (la seconda volta non rifa' niente)
    assert.equal(g.skWinner, winner);
    assert.deepEqual(w.made, [[winner === local ? "victory_manager" : "gameover_manager", { fx: true }]]);
    assert.equal(g.skLost, winner === 3 ? "draw" : winner === local ? undefined : "score");
    if (winner === 3) assert.equal(g.skScore[0], g.skScore[1]);
  }
});

test("la schermata: PAREGGIO e il punteggio, senza glifo ne' suono della sconfitta", () => {
  const said = [], spoken = [], old = audio.ending;
  audio.ending = (n) => { spoken.push(n); };
  try {
    const d = new Proxy({}, { get: (_, k) => (...a) => { if (k === "text") said.push(a[2]); else if (/^sprite/.test(k)) said.push("sprite " + a[0]); } });
    const w = { room: "sk_padus", g: { skLost: "draw", skScore: [512, 512] }, cam: { cssW: 1280, cssH: 720 }, hooks: { restart() {}, loadMenu() {} }, input: null };
    const M = gameoverManager(), i = {};
    M.create(i);
    for (let k = 0; k < 120; k++) M.step(i, w);
    M.overlay(i, w, d);
    assert.deepEqual(said, ["DRAW", "Same score: 512 points each", "Restart level", "Load game", "Back to menu"]);
    assert.ok(spoken.length === 120 && spoken.every((n) => n === "pareggio"));
  } finally { audio.ending = old; }
});
