// [§9.371] I trofei (trophies.js): l'elenco, che cosa da' una vittoria, i
// contatori della partita, i trucchi, il salvataggio nel browser, i testi.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { TROPHIES, GRADES, Trophies, victoryTrophies, newTally, loadTrophies, wallBetween, isHidden } from "../src/trophies.js";
import { TROPHY_LABELS, trophyLayout } from "../src/trophyui.js";
import { TEXTS } from "../src/texts.js";
import { newGlobals } from "../src/state.js";
import { UI_GLOBALS } from "../src/snapshot.js";

let store;
beforeEach(() => {
  store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
});

// un mondo finto: le istanze per nome (o genitore)
function fake(room, g = {}, list = []) {
  const w = { room, g: { ...newGlobals(room), ...g }, _stepNo: 0, hooks: {}, list,
              all: (n) => w.list.filter((i) => i.object === n || i.parents.includes(n)),
              number: (n) => w.all(n).length,
              instancePosition: (x, y, n) => w.all(n).find((i) => i.box && x >= i.box[0] && x <= i.box[2] && y >= i.box[1] && y <= i.box[3]) || null };
  return w;
}
const I = (object, parents = [], more = {}) => ({ object, parents, life: 0, ...more });
const win = (w) => { w.list.push(I("victory_manager")); };
const sk = (more = {}) => ({ sk: { difficulty: "normal", style: "balanced", resources: "normal", pop: 75, victory: "conquest", ...more } });

test("elenco: id unici, gradi noti, un platino solo, testi tradotti, due pagine che ci stanno", () => {
  assert.equal(new Set(TROPHIES.map((t) => t.id)).size, TROPHIES.length);
  assert.ok(TROPHIES.every((t) => GRADES.includes(t.grade)));
  assert.equal(TROPHIES.filter((t) => t.grade === "platinum").length, 1);
  for (const s of TROPHY_LABELS) assert.ok(TEXTS[s], s);
  for (const t of TROPHIES) for (const m of t.desc.matchAll(/\{(\w+)\}/g)) assert.ok(t.vars && m[1] in t.vars, t.id);
  for (const [W, H] of [[1280, 720], [1920, 1080], [1366, 768]]) for (const tab of [0, 1]) {
    const L = trophyLayout(W, H, tab);
    assert.ok(L.cards.every((q) => q.x1 >= 0 && q.x2 <= W && q.y2 <= L.tabs[0].y1 && q.y2 - q.y1 >= 60), `${W}x${H} ${tab}`);
  }
});

test("nascosti: i segreti e i livelli non sbloccati, finche' non si ottengono", () => {
  const seen = (unlock, got = {}) => TROPHIES.filter((t) => t.tab === 0 && !isHidden(t, { got }, unlock)).map((t) => t.id);
  assert.deepEqual(seen(1), ["tutorial", "lvl01", "lvl01_plus"]);
  assert.deepEqual(seen(undefined), seen(1));
  assert.deepEqual(seen(3), ["tutorial", "lvl01", "lvl02", "lvl03", "lvl01_plus", "lvl02_plus", "lvl03_plus"]);
  assert.equal(seen(9).length, 19);
  assert.ok(seen(1, { lvl05: 1 }).includes("lvl05"));
  // schermaglia e carriera: solo il segreto, qualunque sia lo sblocco
  assert.deepEqual(TROPHIES.filter((t) => t.tab === 1 && isHidden(t, { got: {} }, 1)).map((t) => t.id), ["no_losses"]);
  assert.ok(!isHidden(TROPHIES.find((t) => t.secret), { got: { no_losses: 1 } }, 1));
});

test("i nomi dell'autore", () => {
  const n = Object.fromEntries(TROPHIES.filter((t) => t.own).map((t) => [t.id, [t.name, t.grade]]));
  assert.deepEqual(n, { sk_win: ["Spaccamacchine", "bronze"], sk_maps: ["Farflung", "silver"], kills_100: ["Asasino", "bronze"],
                        fires: ["Piromane", "bronze"], pop: ["Alla faccia della denatalità", "bronze"], spoon: ["Mo je faccio er cucchiaio", "bronze"] });
});

test("campagna: il livello e la sua sfida", () => {
  const v = (room, g, t = {}, list = []) => victoryTrophies(fake(room, g, list), { ...newTally(), lost: 1, ...t });
  assert.deepEqual(v("match"), ["tutorial"]);
  assert.deepEqual(v("lvl01"), ["lvl01", "lvl01_plus"]);
  assert.deepEqual(v("lvl01", {}, {}, [I("o_box2")]), ["lvl01"]);
  assert.deepEqual(v("lvl02", {}, { soldiers: 9 }), ["lvl02", "lvl02_plus"]);
  assert.deepEqual(v("lvl02", {}, { soldiers: 10 }), ["lvl02"]);
  assert.deepEqual(v("lvl03", {}, { low: 1 }), ["lvl03"]);
  assert.deepEqual(v("lvl04", { l4: { north: 1 } }), ["lvl04", "lvl04_plus"]);
  assert.deepEqual(v("lvl04", { l4: { north: 0 } }), ["lvl04"]);
  assert.deepEqual(v("lvl05", {}, { siege: 1 }), ["lvl05"]);
  assert.deepEqual(v("lvl06", { l6: { towers: 20, towersOk: 20 } }), ["lvl06", "lvl06_plus"]);
  assert.deepEqual(v("lvl06", { l6: { towers: 20, towersOk: 19 } }), ["lvl06"]);
  assert.deepEqual(v("lvl07", {}, { seen: 1 }), ["lvl07"]);
  assert.deepEqual(v("lvl07", {}, { lost: 0 }), ["lvl07", "lvl07_plus"]); // "nessuna perdita" non vale
  assert.deepEqual(v("lvl08", { l8: { goldN: 3, goldLeft: 0 } }), ["lvl08", "lvl08_plus"]);
  assert.deepEqual(v("lvl08", { l8: { goldN: 3, goldLeft: 1 } }), ["lvl08"]);
  assert.deepEqual(v("lvl09", {}, { broke: 1 }), ["lvl09"]);
  assert.ok(v("lvl02", {}, { lost: 0 }).includes("no_losses"));
  // un salvataggio di prima dei trofei: il livello si', le sfide che non si sanno no
  assert.deepEqual(v("lvl05", {}, { part: 1, lost: 0 }), ["lvl05"]);
});

test("schermaglia: difficolta', Spartano, citta' aperta, lampo; mappe e stili", () => {
  const v = (s, g, t) => victoryTrophies(fake("sk_padus", { ...sk(s), minutes: 20, ...g }), { ...newTally(), lost: 1, fort: 1, ...t });
  assert.deepEqual(v(), ["sk_win"]);
  assert.deepEqual(v({ difficulty: "hard" }), ["sk_win", "sk_hard"]);
  assert.deepEqual(v({ difficulty: "rigged", resources: "low", pop: 50 }), ["sk_win", "sk_hard", "sk_rigged", "sk_spartan"]);
  assert.deepEqual(v({ resources: "low", pop: 50 }), ["sk_win"]);
  assert.deepEqual(v({}, { minutes: 14, seconds: 59 }), ["sk_win", "sk_fast"]);
  assert.deepEqual(v({}, { minutes: 15 }), ["sk_win"]);
  assert.deepEqual(v({}, {}, { fort: 0 }), ["sk_win", "sk_open"]);

  // ([§9.375] dieci mappe: Farflung solo con l'ultima)
  for (const [k, room] of ["sk_padus", "sk_silva", "sk_rivo", "sk_urbs", "sk_bardonis", "sk_salento", "sk_comacina", "sk_pontine", "sk_susa", "sk_sannio"].entries()) {
    const w = fake(room, sk({ style: ["balanced", "aggressive", "defensive", "economic", "raider"][k % 5] })), T = new Trophies(w);
    assert.equal(!!T.p.got.sk_maps, false);
    win(w); T.step(); T.step();
    assert.equal(T.p.stat.maps.length, k + 1);
  }
  const p = loadTrophies();
  assert.ok(p.got.sk_maps && p.got.sk_styles && p.got.sk_win);
});

test("contatori: uccisi (a vita 0), perdite, incendi una volta sola", () => {
  const w = fake("lvl02"), shown = [], T = new Trophies(w, { show: (id) => shown.push(id) });
  T.destroyed(I("enemy_warrior", ["enemy_unit"], { life: 5 })); // tolto dalla regia, non ucciso
  assert.equal(T.p.stat.kills, 0);
  for (let k = 0; k < 100; k++) T.destroyed(I("enemy_warrior", ["enemy_unit"]));
  assert.deepEqual(shown, ["kills_100"]);
  T.destroyed(I("ally_omino", ["ally_unit"]));
  T.destroyed(I("ally_ariete", ["ally_militare", "ally_unit"]));
  assert.deepEqual([w.g.tr.lost, w.g.tr.soldiers, w.g.tr.siege], [2, 1, 1]);
  const house = I("enemy_house", ["enemy_build", "enemy"]);
  T.ignited(house); T.ignited(house);
  T.ignited(I("enemy_campo", ["enemy_build"])); T.ignited(I("enemy_cinta_paliz", ["enemy_build", "cinta"])); T.ignited(I("casa", ["ally_build"]));
  assert.equal(T.p.stat.fires, 1);
  for (let k = 0; k < 24; k++) T.ignited(I("enemy_house", ["enemy_build"]));
  assert.deepEqual(shown, ["kills_100", "fires"]);
  w.g.pop = 99; T.step();
  assert.deepEqual(shown, ["kills_100", "fires", "pop"]);
});

test("er cucchiaio: un castello col sasso, le mura nemiche in mezzo", () => {
  const wall = I("enemy_cinta_muro", ["enemy_build", "cinta"], { box: [400, 0, 440, 500] });
  const castle = I("enemy_castello", ["enemy_build"]), stone = { xstart: 100, ystart: 250, x: 800, y: 250 };
  const got = (list, o = castle) => { store.clear(); const T = new Trophies(fake("lvl05", {}, list)); T.stoneKill(o, stone); return !!T.p.got.spoon; };
  assert.ok(got([wall]));
  assert.ok(got([I("enemy_mura_vert", ["enemy_build"], { box: [400, 0, 440, 500] })])); // le mura vecchie
  assert.ok(!got([]));
  assert.ok(!got([wall], I("enemy_torre", ["enemy_build"])));
  assert.ok(!got([{ ...wall, box: [400, 300, 440, 500] }])); // di lato
  assert.ok(!got([{ ...wall, object: "cinta_muro" }]));      // le proprie
  assert.ok(!got([{ ...wall, object: "enemy_cinta_muro_fond" }])); // un cantiere
  assert.equal(wallBetween(fake("lvl05", {}, [wall]), 100, 250, 300, 250), false);
});

test("livello 3 e livello 9: gli errori restano segnati", () => {
  const w3 = fake("lvl03", { l3: { phase: 2, life: 75, slife: 100 } }), T3 = new Trophies(w3);
  T3.step(); assert.equal(w3.g.tr.low, 0);
  w3.g.l3.life = 74; T3.step(); w3.g.l3.life = 100; T3.step();
  assert.equal(w3.g.tr.low, 1);
  const w9 = fake("lvl09", { l9: { pRun: 0 } }), T9 = new Trophies(w9);
  T9.step(); w9.g.l9.pRun = 1; T9.step(); assert.equal(w9.g.tr.broke, 0);
  w9.g.l9.pRun = 0; T9.step(); w9.g.l9.pRun = 1; T9.step();
  assert.equal(w9.g.tr.broke, 1);
});

test("i trucchi, le partite escluse", () => {
  const w = fake("lvl02"), T = new Trophies(w);
  assert.equal(T.cheated(), true);
  assert.equal(T.cheated(), false);
  T.destroyed(I("enemy_warrior", ["enemy_unit"])); win(w); T.step();
  assert.deepEqual([T.p.got, T.p.stat.kills], [{}, 0]);
  // resta coi contatori salvati con la partita
  const T2 = new Trophies(fake("lvl02", { tr: JSON.parse(JSON.stringify(w.g.tr)) }));
  assert.equal(T2.live, false);
  const wo = fake("sk_padus", sk()), To = new Trophies(wo, { on: false });
  win(wo); To.step(); To.destroyed(I("enemy_warrior", ["enemy_unit"]));
  assert.deepEqual(To.p.got, {});
  assert.equal(To.cheated(), false); // (niente avviso dove i trofei non ci sono)
});

test("salvataggio: dati rovinati, avvisi da vedere, due schede, il platino", () => {
  store.set("535.trophies", "{rotto");
  assert.deepEqual(loadTrophies().got, {});
  const a = new Trophies(fake("lvl01")), b = new Trophies(fake("lvl02"));
  a.earn("lvl01"); b.earn("lvl02");
  assert.deepEqual(Object.keys(loadTrophies().got).sort(), ["lvl01", "lvl02"]);
  assert.ok(b.p.fresh.includes("lvl02"));
  b.seen("lvl02");
  assert.ok(!loadTrophies().fresh.includes("lvl02"));
  const shown = [], T = new Trophies(fake("lvl03"), { show: (id) => shown.push(id) });
  for (const t of TROPHIES) if (t.id !== "platinum") T.earn(t.id);
  assert.equal(shown.at(-1), "platinum");
  assert.ok(loadTrophies().got.platinum);
  // senza localStorage si gioca lo stesso
  globalThis.localStorage = { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } };
  new Trophies(fake("lvl01")).earn("lvl01");
});

test("i contatori fuori dall'impronta della partita in rete; un salvataggio di prima vale in parte", () => {
  assert.ok(UI_GLOBALS.includes("tr"));
  assert.equal(newGlobals("lvl01").tr.part, 0);
  const w = fake("lvl01"); delete w.g.tr;
  assert.equal(new Trophies(w).t.part, 1);
});
