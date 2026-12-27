// [§9.297] Gli effetti della sconfitta a tempo col suono (endfx.js): la
// lettura dell'inviluppo (tools/18_audio.py), il momento in cui compare il
// glifo, il glifo che si raffredda, il fuoco che resta acceso a suono finito.
import { c } from "../src/colours.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { envAt, appearAt, EndFx, DEFEAT_FX, VICTORY_FX } from "../src/endfx.js";
import { audio } from "../src/audio.js";

const env = {
  fps: 10,
  tutto: [0, 50, 100, 80, 40, 20],
  basso: [0, 0, 100, 0, 0, 0],
  medio: [0, 0, 0, 0, 0, 0],
  alto: [0, 0, 0, 0, 0, 0],
  colpi: { basso: [0.13], medio: [], alto: [0.17, 0.33, 0.77, 0.97, 1.5] },
};

test("§9.297 l'inviluppo: lineare fra due valori, 0 fuori", () => {
  assert.equal(envAt(env, "tutto", 0.1), 0.5);
  assert.equal(envAt(env, "tutto", 0.15), 0.75);
  assert.equal(envAt(env, "tutto", 0.5), 0.2); // l'ultimo valore
  assert.equal(envAt(env, "tutto", 0.7), 0);   // a suono finito
  assert.equal(envAt(env, "tutto", -1), 0);
  assert.equal(envAt(null, "tutto", 0.2), 0);
  assert.equal(envAt(env, "nessuna", 0.2), 0);
});

test("§9.297 il glifo compare sul primo colpo dopo appearFrom", () => {
  assert.equal(appearAt(env, 0.6), 0.77);
  assert.equal(appearAt(env, 2), 2);     // nessun colpo entro un secondo
  assert.equal(appearAt(null, 0.6), 0.6);
});

test("§9.297 il glifo: rovente quando compare, scuro a coolUntil", () => {
  const saved = audio.envelope;
  audio.envelope = () => env;
  try {
    const fx = new EndFx("sconfitta");
    assert.equal(fx.appear, 0.77);
    assert.equal(fx.glyphAt(0.5).k, 0);
    assert.equal(fx.glyphAt(fx.appear).colour, DEFEAT_FX.hot);
    assert.equal(fx.glyphAt(fx.appear + DEFEAT_FX.appearIn).k, 1);
    assert.equal(fx.glyphAt(DEFEAT_FX.coolUntil).colour, DEFEAT_FX.cold);
    assert.equal(fx.glyphAt(10).colour, DEFEAT_FX.cold);
    // [§9.316] il glifo bianco come la scritta "SCONFITTA", sempre
    for (const t of [fx.appear, 1.5, DEFEAT_FX.coolUntil, 10]) assert.equal(fx.glyphAt(t).colour, c.white);
    // il fuoco: il volume finche' c'e' il suono, poi resta a rest
    assert.equal(fx.level(0.2), 1);
    assert.equal(fx.level(10), DEFEAT_FX.rest);
  } finally {
    audio.envelope = saved;
  }
});

test("§9.297 senza inviluppo (audio spento) l'effetto va lo stesso", () => {
  const saved = audio.envelope;
  audio.envelope = () => null;
  try {
    const fx = new EndFx("sconfitta");
    assert.equal(fx.appear, DEFEAT_FX.appearFrom);
    const L = EndFx.layout(1280, 720, 20);
    for (let t = 0; t <= 4; t += 1 / 60) fx.update(t, L);
    assert.ok(fx.parts.length > 0);
    assert.equal(fx.level(10), DEFEAT_FX.rest);
  } finally {
    audio.envelope = saved;
  }
});

test("§9.297 il glifo non e' piu' alto di un terzo dello schermo", () => {
  assert.ok(EndFx.layout(1280, 720, 0).size <= 720 * 0.34 + 1e-9);
  assert.equal(EndFx.layout(1920, 1600, 0).size, DEFEAT_FX.size);
});

test("§9.297 audio.json chiede l'inviluppo dei suoni della fine, nuovi.json i disegni", () => {
  const a = readFileSync(new URL("../../nuovi/audio/audio.json", import.meta.url), "utf8");
  for (const n of ["vittoria", "sconfitta"]) assert.match(a, new RegExp(`"${n}": \\{[^}]*"inviluppo": true`));
  const nj = JSON.parse(readFileSync(new URL("../../nuovi/nuovi.json", import.meta.url), "utf8"));
  const sp = nj.sprites || nj;
  assert.equal(sp.glifo_sconfitta.fotogrammi.length, 32);
  for (const n of ["glifo_sconfitta_alone", "fx_morbida", "fx_lingua"]) assert.ok(sp[n], n);
  assert.equal(sp.glifo_vittoria.fotogrammi.length, 36); // §9.298
  for (const n of ["glifo_vittoria_alone", "fx_raggio", "fx_anello"]) assert.ok(sp[n], n);
});

// [§9.298] La vittoria: tre bagliori sui tre squilli (colpi dei medi) prima
// del glifo, il glifo sull'accordo (0,77 s) con l'onda di luce e le
// scintille, un'onda piu' piccola su ogni colpo dei bassi; dal bianco all'oro
test("§9.298 la vittoria a tempo col suono", () => {
  const venv = {
    fps: 10, tutto: new Array(60).fill(80), basso: new Array(60).fill(50), medio: new Array(60).fill(50), alto: new Array(60).fill(50),
    colpi: { basso: [1.2, 1.467, 1.833], medio: [0.2, 0.4, 0.567], alto: [0.2, 0.4, 0.567, 0.767] },
  };
  const saved = audio.envelope;
  audio.envelope = () => venv;
  try {
    const fx = new EndFx("vittoria");
    assert.equal(fx.fx, VICTORY_FX);
    assert.equal(fx.appear, 0.767);
    assert.equal(fx.glyphAt(fx.appear).colour, VICTORY_FX.hot);
    assert.equal(fx.glyphAt(VICTORY_FX.coolUntil).colour, VICTORY_FX.cold);
    for (const t of [fx.appear, 1.5, VICTORY_FX.coolUntil, 10]) assert.equal(fx.glyphAt(t).colour, c.black); // §9.316: nero come "VITTORIA"
    const L = EndFx.layout(1280, 720, 20, "vittoria");
    const count = (kind) => fx.parts.filter((p) => p.kind === kind).length;
    const glints = [], rings = [], seen = new Set();
    for (let s = 1; s <= 120; s++) { // due secondi, a 60 passi
      fx.update(s / 60, L);
      glints.push(count("glint"));
      for (const p of fx.parts) if (p.kind === "ring" && !seen.has(p)) { seen.add(p); rings.push(Math.round(s / 60 * 100) / 100); }
    }
    assert.equal(fx.glints, 3); // i tre squilli
    assert.ok(glints[Math.round(0.21 * 60)] >= 1);
    // l'onda col glifo e sui bassi, nel fotogramma del colpo (o in quello dopo)
    assert.equal(rings.length, 4);
    [0.767, 1.2, 1.467, 1.833].forEach((h, k) => assert.ok(rings[k] >= h - 0.01 && rings[k] <= h + 1 / 60 + 0.01, `${rings[k]} ~ ${h}`));
    assert.ok(count("mote") > 0);
    // la disposizione per nome
    assert.equal(EndFx.layout(1280, 720, 0, "vittoria").size, EndFx.layout(1280, 720, 0, VICTORY_FX).size);
  } finally {
    audio.envelope = saved;
  }
});

// [§9.299] I pulsanti della vittoria: nella campagna "Livello successivo"
// (non dopo l'ultimo) e "Torna al menu", che sbloccano il livello
// successivo; nelle schermaglie solo il menu; nel tutorial si continua
test("§9.299 i pulsanti della vittoria", async () => {
  const { victoryButtons } = await import("../src/endgame.js");
  const fake = (room, hooks = {}) => {
    const w = { room, g: { unlock: 1, campagna: 0 }, hooks, went: null, destroyed: null };
    w.gotoRoom = (r) => { w.went = r; };
    w.destroy = (i) => { w.destroyed = i; };
    return w;
  };
  let w = fake("lvl01");
  let B = victoryButtons(w);
  assert.deepEqual(B.map((b) => b[0]), ["Next level", "Back to menu"]);
  B[0][1]();
  assert.equal(w.went, "lvl02");
  assert.equal(w.g.unlock, 2);
  assert.equal(w.g.campagna, 1);
  w = fake("lvl05");
  victoryButtons(w)[1][1]();
  assert.equal(w.went, "menu");
  assert.equal(w.g.unlock, 6);
  w = fake("lvl09"); // l'ultimo: solo il menu, e sblocca la fine
  B = victoryButtons(w);
  assert.deepEqual(B.map((b) => b[0]), ["Back to menu"]);
  B[0][1]();
  assert.equal(w.g.unlock, 10);
  assert.deepEqual(victoryButtons(fake("custom")).map((b) => b[0]), ["Back to menu"]);
  assert.deepEqual(victoryButtons(fake("custom", { editorTest: true })).map((b) => b[0]), ["Back to the editor"]);
  w = fake("match");
  B = victoryButtons(w);
  assert.deepEqual(B.map((b) => b[0]), ["Continue playing", "Back to menu"]);
  const inst = {};
  B[0][1](inst);
  assert.equal(w.destroyed, inst);
  assert.equal(w.went, null);
});

test("§9.372 vinta una schermaglia il menu e' quello principale; campagna e tutorial come prima", async () => {
  const { victoryManager } = await import("../src/endgame.js");
  const after = (room, campagna = 0) => { const w = { room, g: { campagna } }; victoryManager().create({}, w); return w.g.campagna; };
  for (const r of ["sk_padus", "sk_urbs", "custom"]) { assert.equal(after(r), 0, r); assert.equal(after(r, 1), 0, r); }
  for (const r of ["match", "lvl01", "lvl09"]) assert.equal(after(r), 1, r);
});
