// Minimappa (minimap.js, §9.109-§9.110): icone per oggetto, angoli del
// riquadro della view che negli angoli della minimappa ne seguono la curva.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mmIcon, isWall, viewRadii } from "../src/minimap.js";

test("icone per oggetto, mura e porte linee", () => {
  assert.equal(mmIcon("casa"), "mm_casa");
  assert.equal(mmIcon("enemy_house"), "mm_casa");
  assert.equal(mmIcon("enemy_mulino"), "mm_barn");
  assert.equal(mmIcon("monastero"), "mm_chiesa");
  assert.equal(mmIcon("castello_fond"), "mm_castello");
  assert.equal(mmIcon("oodl"), null);
  // [§9.110] le risorse; le rovine non sono castelli, torri, chiese
  assert.equal(mmIcon("miniera_oro"), "mm_miniera");
  assert.equal(mmIcon("pietr_piccolo"), "mm_stone");
  assert.equal(mmIcon("castelloruin"), "mm_ruin");
  assert.equal(mmIcon("torreruin"), "mm_ruin");
  assert.ok(isWall("mura_ori_fond") && isWall("enemy_porta_vert") && !isWall("casa"));
});

test("riquadro della view: raggio 5, e negli angoli quello della minimappa", () => {
  const P = [20, 500, 253, 700], R = 40;
  // in mezzo: tutti 5
  assert.deepEqual(viewRadii(100, 550, 150, 600, ...P, R), [5, 5, 5, 5]);
  // nell'angolo in alto a sinistra (tocca i due lati): lo stesso raggio
  assert.deepEqual(viewRadii(20, 500, 80, 540, ...P, R), [R, 5, 5, 5]);
  // a 10 px dai due lati: concentrico (raggio 30)
  assert.equal(viewRadii(30, 510, 90, 550, ...P, R)[0], 30);
  // in basso a destra
  assert.deepEqual(viewRadii(200, 660, 253, 700, ...P, R), [5, 5, R, 5]);
});

// [§9.156, richiesta dell'autore] nella partita a due chi gioca il blu vede
// blu i suoi e marroni quelli del rosso; il rosso (e il gioco in singolo)
// come sempre: i suoi marroni, gli altri blu
test("§9.156 minimappa: i colori dalla parte di chi guarda", async () => {
  const { MM, sideColours } = await import("../src/minimap.js");
  assert.deepEqual(sideColours({}), [MM.ally, MM.enemy]);
  assert.deepEqual(sideColours({ mp: { local: 1 } }), [MM.ally, MM.enemy]);
  assert.deepEqual(sideColours({ mp: { local: 2 } }), [MM.enemy, MM.ally]);
});

// [§9.264] la montagna che sborda: il quad ritagliato al rettangolo della
// mappa, con gli uv della parte che resta
test("§9.264 le montagne ritagliate ai bordi della minimappa", async () => {
  const { clipQuad } = await import("../src/minimap.js");
  // dentro: com'e'
  assert.deepEqual(clipQuad(10, 10, 30, 20, 40, 20, 0, 0, 100, 100), [10, 10, 30, 20, 0, 0, 40, 20]);
  // fuori a sinistra e in alto per meta': resta la meta' in basso a destra
  assert.deepEqual(clipQuad(-10, -5, 10, 5, 40, 20, 0, 0, 100, 100), [0, 0, 10, 5, 20, 10, 40, 20]);
  // tutta fuori: niente
  assert.equal(clipQuad(-30, 10, -5, 20, 40, 20, 0, 0, 100, 100), null);
});

// [§9.266] le mura nella minimappa tagliate lungo il bordo arrotondato
test("§9.266 le mura tagliate al rettangolo arrotondato", async () => {
  const { clipWallRR } = await import("../src/minimap.js");
  const R = [0, 0, 200, 400]; // raggi 40
  assert.deepEqual(clipWallRR(100, 50, 100, 150, ...R), [100, 50, 100, 150]); // dentro: com'e'
  assert.deepEqual(clipWallRR(100, -20, 100, 30, ...R), [100, 0, 100, 30]); // sopra il bordo: dal bordo
  const c = clipWallRR(5, -20, 5, 100, ...R); // vicino all'angolo: comincia piu' giu', sulla curva
  const want = 40 * (1 - Math.sqrt(1 - (35 / 40) ** 2));
  assert.ok(Math.abs(c[1] - want) < 1e-9 && c[3] === 100);
  assert.equal(clipWallRR(-5, 10, -5, 100, ...R), null); // fuori a sinistra
  const h = clipWallRR(-30, 2, 60, 2, ...R); // in alto, quasi sul bordo: comincia dentro la curva
  assert.ok(h[0] > 20 && h[2] === 60);
  assert.equal(clipWallRR(-30, 0, 2, 0, ...R), null); // tutto nell'angolo tagliato
});

// [§9.349] le mura nuove nella minimappa: onda quadra simmetrica la pietra,
// dritta la palizzata, il taglio al bordo arrotondato in ogni direzione, le
// torrette rombi e le porte con la saracinesca
test("mura nuove: onda quadra, taglio obliquo, torrette e porte", async () => {
  const { wallWave, clipSegRR, clipWallRR, insideRR, drawCinta, MM, mmIcon } = await import("../src/minimap.js");
  assert.deepEqual(wallWave(0, 0, 30, 0, false), [[0, 0, 30, 0]]); // la palizzata: dritta
  const W = wallWave(0, 0, 30, 0, true, 3, 3); // 10 denti da 3 px, alternati sopra e sotto
  assert.deepEqual(W[0].slice(0, 2), [0, 0]); assert.deepEqual(W.at(-1).slice(2), [30, 0]); // dall'asse all'asse
  const ys = new Set(W.flatMap((s) => [s[1], s[3]]));
  assert.deepEqual([...ys].sort((a, b) => a - b), [-1.5, 0, 1.5]); // simmetrica
  const flat = W.filter((s) => s[1] === s[3] && s[1] !== 0);
  assert.equal(flat.length, 10);
  for (const s of flat) assert.ok(Math.abs(Math.abs(s[2] - s[0]) - 3) < 1e-9); // denti larghi quanto i vuoti
  assert.equal(flat.filter((s) => s[1] > 0).length, 5);
  const D = wallWave(0, 0, 20, 20, true, 3, 3); // in diagonale: tutto a 1,5 px dall'asse al piu'
  for (const s of D) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) assert.ok(Math.abs(x - y) / Math.SQRT2 <= 1.5 + 1e-9);
  assert.deepEqual(wallWave(0, 0, 2, 0, true, 3, 3), [[0, 0, 2, 0]]); // piu' corto di un dente: dritto
  // [§9.350] il passo lungo il muro separato dall'altezza: 5 denti da 6 px, alti 3
  const S = wallWave(0, 0, 30, 0, true, 3, 6).filter((s) => s[1] === s[3] && s[1] !== 0);
  assert.equal(S.length, 5); for (const s of S) assert.ok(Math.abs(Math.abs(s[2] - s[0]) - 6) < 1e-9 && Math.abs(s[1]) === 1.5);
  const R = [0, 0, 200, 400];
  for (const s of [[100, -20, 100, 30], [5, -20, 5, 100], [-30, 2, 60, 2]]) { // come clipWallRR sulle dritte
    const a = clipSegRR(...s, ...R), b = clipWallRR(...s, ...R);
    for (let k = 0; k < 4; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-4);
  }
  const o = clipSegRR(-20, 60, 60, -20, ...R); // obliqua sull'angolo: i due capi sulla curva
  assert.ok(o && insideRR(o[0], o[1], ...R) && insideRR(o[2], o[3], ...R) && !insideRR(o[0] - 0.01, o[1] + 0.01, ...R));
  assert.equal(clipSegRR(-20, 10, 10, -20, ...R), null); // tutta nell'angolo tagliato
  assert.equal(mmIcon("cinta_porta"), "mm_gate"); assert.equal(mmIcon("enemy_cinta_porta"), "mm_gate");
  // il disegno: una draw finta e un mondo con un tratto di pietra, una
  // palizzata, un cantiere, una torretta selezionata, una porta e un tratto
  // nemico non ancora visto
  const ops = [];
  const d = { alpha: 1, setAlpha(a) { this.alpha = a; }, lineWidthColour: (x0, y0, x1, y1, w, c) => ops.push(["l", c, d.alpha, y0, y1]),
    triangleColour: (...a) => ops.push(["t", a[6], d.alpha]), spriteExt: (s, f, x, y, sx, sy, r, c, a) => ops.push(["s", s, c, a]) };
  const wall = (o, y, extra = {}) => ({ object: o, ck: "m", ax: 0, ay: y, bx: 1200, by: y, x: 600, y, ...extra });
  const A = [wall("cinta_muro", 600), wall("cinta_muro", 1200, { mat: "legno" }), wall("cinta_muro_fond", 1800),
             { object: "cinta_torre", ck: "t", x: 600, y: 2400, selected: 1 }, { object: "cinta_porta", ck: "g", ax: 0, ay: 3000, bx: 240, by: 3000, x: 120, y: 3000 }];
  const E = [wall("enemy_cinta_muro", 3600, { visible: false })];
  const w = { all: (n) => (n === "ally_build" ? A : E), shown: (i) => i.visible !== false, bbox: () => [0, 0, 240, 100] };
  drawCinta(d, w, 0, 0, 12, [0, 0, 400, 400], 1, 2);
  const lines = (y) => ops.filter((p) => p[0] === "l" && Math.min(p[3], p[4]) > y / 12 - 3 && Math.max(p[3], p[4]) < y / 12 + 3);
  assert.ok(lines(600).length > 20 && lines(600).every((p) => p[1] === 1 && p[2] === 1)); // pietra: l'onda, del colore tuo
  assert.equal(lines(1200).length, 1); // legno: una linea
  assert.ok(lines(1800).length > 20 && lines(1800).every((p) => p[2] === MM.site)); // il cantiere piu' trasparente
  assert.equal(lines(3600).length, 0); // il nemico non visto no
  const t = ops.filter((p) => p[0] === "t");
  assert.equal(t.length, 2); assert.ok(t.every((p) => p[1] === MM.selected)); // la torretta selezionata, bianca
  assert.deepEqual(ops.filter((p) => p[0] === "s").map((p) => p.slice(1, 3)), [["mm_gate", 1]]);
  const iT = ops.findIndex((p) => p[0] === "t"), lastL = ops.findLastIndex((p) => p[0] === "l");
  assert.ok(iT > lastL); // torrette e porte sopra i tratti
});

// [§9.351] le torri (non quelle delle mura) piu' grandi della loro impronta
test("le torri piu' grandi nella minimappa", async () => {
  const { drawIcon, MM } = await import("../src/minimap.js");
  const d = { setAlpha() {}, spriteExt() {} };
  const w = { bbox: () => [0, 0, 107, 61] }; // l'impronta della torre
  const casa = drawIcon(d, w, { object: "casa" }, 0, 0, 12, 1), torre = drawIcon(d, w, { object: "enemy_torre" }, 0, 0, 12, 1);
  assert.ok(Math.abs(torre / casa - MM.buildK.mm_torre) < 1e-9 && MM.buildK.mm_torre > 1);
  assert.equal(drawIcon(d, w, { object: "torreruin" }, 0, 0, 12, 1), casa); // le rovine no
});
