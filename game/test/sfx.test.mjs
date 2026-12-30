// [§9.168] I suoni nuovi: il clic dell'interfaccia (audio.js ui) suona anche
// dove i suoni del mondo sono spenti (il menu principale), senza posizione;
// i suoni del mondo no. E le voci di audio.json (tools/18) ci sono.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SoundBank } from "../src/audio.js";

function bank() {
  const started = [];
  const node = () => ({ connect: (n) => n, gain: { value: 1 }, pan: { value: 0 } });
  const ctx = {
    state: "running", currentTime: 0,
    createBufferSource: () => ({ ...node(), playbackRate: { value: 1 }, start() { started.push(this); }, buffer: null }),
    createGain: node, createStereoPanner: node,
  };
  const b = new SoundBank();
  b.ctx = ctx; b.master = node();
  for (const n of ["clic", "zappa"]) b.sounds.set(n, { buffers: [{ duration: 0.1 }], gain: 0.5, last: -1, playing: 0, at: -1e9 });
  return { b, started, ctx };
}

test("§9.168 il clic dell'interfaccia anche nel menu", () => {
  const { b, started, ctx } = bank();
  b.world = false; // il menu principale
  assert.equal(b.play("zappa", 0, 0), false);
  assert.equal(b.ui("clic"), true);
  assert.equal(started.length, 1);
  ctx.currentTime = 1;
  b.enabled = false; // effetti spenti nel menu di pausa: niente
  assert.equal(b.ui("clic"), false);
});

test("§9.168 le voci dei suoni nuovi", () => {
  const cfg = JSON.parse(readFileSync(new URL("../../nuovi/audio/audio.json", import.meta.url)));
  for (const n of ["zappa", "catapulta", "crollo", "clic"]) {
    const s = cfg.suoni[n];
    assert.ok(s && s.tagli.length && s.gain > 0 && s.gain <= 0.5, n);
    for (const [a, b] of s.tagli) assert.ok(b > a && b - a <= 900, `${n} ${a}-${b}`); // colpi brevi
  }
  const credits = readFileSync(new URL("../../nuovi/audio/CREDITI.md", import.meta.url), "utf8");
  for (const f of ["passi_erba.mp3", "catapulta.mp3", "clic.mp3", "roccia.mp3", "fuoco.mp3"]) assert.ok(credits.includes(f), f);
});

// [§9.171] il messaggio dell'altro giocatore suona; il proprio e i vuoti no
test("§9.171 il suono della chat", async () => {
  globalThis.window ??= { addEventListener() {} };
  const { audio } = await import("../src/audio.js");
  const { Chat } = await import("../src/chat.js");
  const heard = [], ui = audio.ui;
  audio.ui = (n) => heard.push(n);
  try {
    const chat = new Chat({ local: 0, send: () => true, can: () => true });
    chat.receive("ciao rosso");
    chat.receive("   ");
    chat.add(0, "il mio");
    assert.deepEqual(heard, ["chat"]);
    assert.equal(chat.log.length, 2);
  } finally { audio.ui = ui; }
});

// [§9.175] i suoni lontani: fuori dalla vista oltre i 700 px (dove gli altri
// tacciono) si sentono, piu' piano, col passa-basso e il riverbero
test("§9.175 i crolli lontani, attutiti e riverberati", async () => {
  const { SoundBank, DISTANT } = await import("../src/audio.js");
  const made = [];
  const node = (kind) => () => { const n = { kind, connect: (m) => m, gain: { value: 1 }, pan: { value: 0 }, frequency: { value: 0 } }; made.push(n); return n; };
  const ctx = {
    state: "running", currentTime: 0, sampleRate: 8000,
    createBufferSource: () => ({ connect: (m) => m, playbackRate: { value: 1 }, start() {}, buffer: null }),
    createGain: node("gain"), createStereoPanner: node("pan"), createBiquadFilter: node("lp"),
    createConvolver: node("conv"),
    createBuffer: (ch, n) => ({ getChannelData: () => new Float32Array(n) }),
  };
  const b = new SoundBank();
  b.ctx = ctx; b.master = node("master")();
  b.sounds.set("rovina", { buffers: [{ duration: 1 }], gain: 0.3, last: -1, playing: 0, at: -1e9 });
  b.cam = { x: 0, y: 0, w: 1000, h: 600 };
  const at = (x) => { ctx.currentTime += 1; made.length = 0; return b.play("rovina", x, 300, 1, false, true); };
  assert.equal(at(500), true); // nella vista: come sempre, niente filtro
  assert.equal(made.some((n) => n.kind === "lp"), false);
  assert.equal(b.play("rovina", 2500, 300), false); // senza far: muto a 1500 px dal bordo
  assert.equal(at(2500), true); // con far: si sente, attutito e riverberato
  const lp = made.find((n) => n.kind === "lp");
  assert.ok(lp && lp.frequency.value < DISTANT.cutoff[0] && lp.frequency.value > DISTANT.cutoff[1]);
  assert.ok(b.reverb);
  const [gNear] = b.distantPlacement(1100, 300), [gFar] = b.distantPlacement(3500, 300);
  assert.ok(gNear > gFar && gFar > 0);
  assert.equal(at(1000 + DISTANT.range + 100), false); // oltre: muto
});

// [§9.294] La vittoria: la musica sfuma nel tempo della sfocatura (endgame.js
// VICTORY.blurIn) e si ferma, poi il suono della vittoria una volta, col
// volume della musica; una volta sola; la partita che continua (match) ridà
// la musica e spegne il suono
test("§9.294 la vittoria: la musica sfuma, poi il suono", async () => {
  const { SoundBank } = await import("../src/audio.js");
  const { VICTORY } = await import("../src/endgame.js");
  const ev = [], started = [], stopped = [];
  const param = (tag) => ({ value: 1, tag,
    cancelScheduledValues: (t) => ev.push([tag, "cancel", t]),
    setValueCurveAtTime: (c, t, d) => ev.push([tag, "curve", t, d, [...c]]),
    setValueAtTime: (v, t) => ev.push([tag, "set", v, t]),
    setTargetAtTime: (v, t, k) => ev.push([tag, "target", v, t, k]),
    linearRampToValueAtTime: (v, t) => ev.push([tag, "ramp", v, t]) });
  let n = 0;
  const ctx = {
    state: "running", currentTime: 10, destination: {},
    createGain: () => ({ gain: param("g" + n++), connect: (x) => x }),
    createBufferSource: () => ({ connect: (x) => x, loop: false, buffer: null,
      start(t, o) { started.push([this, t, o]); }, stop(t) { stopped.push([this, t]); } }),
  };
  const b = new SoundBank();
  b.ctx = ctx; b.master = ctx.createGain();
  b.musicVolume = 0.64;
  b.sounds.set("vittoria", { buffers: [{ duration: 8 }], gain: 1, last: -1, playing: 0, at: -1e9 });
  b.sounds.set("musica_archi", { buffers: [{ duration: 42 }], gain: 1, last: -1, playing: 0, at: -1e9 });
  b.music({ musica_archi: 1 });
  assert.equal(b.layers.size, 1);
  b.musicBus.gain.value = 0.64;
  const fade = VICTORY.blurIn / 60;
  assert.equal(fade, 1); // la sfocatura: 60 passi, un secondo
  assert.equal(b.ending("vittoria", fade), true);
  const curve = ev.find((e) => e[1] === "curve" && e[0] === b.musicBus.gain.tag);
  assert.ok(curve, "la musica sfuma");
  assert.equal(curve[2], 10); assert.equal(curve[3], 1);
  const c = curve[4];
  assert.ok(Math.abs(c[0] - 0.64) < 1e-6 && c[c.length - 1] === 0, "dal volume della musica a zero");
  for (let k = 1; k < c.length; k++) assert.ok(c[k] <= c[k - 1]);
  assert.ok(c[Math.floor(c.length / 2)] < 0.64 * 0.3, "a meta' gia' sotto un terzo (non lineare)");
  assert.equal(b.layers.size, 0);
  assert.ok(stopped.some(([, t]) => t > 11 && t < 11.2), "le parti si fermano a sfumatura finita");
  const j = started.find(([s]) => s.buffer && s.buffer.duration === 8);
  assert.ok(j, "il suono della vittoria");
  assert.equal(j[1], 10, "§9.296: parte quando comincia la sfumatura");
  const jin = ev.filter((e) => e[1] === "ramp" && e[0] !== b.musicBus.gain.tag);
  assert.deepEqual(jin.map((e) => [e[2], e[3]]), [[1, 10.3]], "§9.296: con una dissolvenza in entrata di 0,3 s");
  assert.ok(ev.some((e) => e[1] === "set" && e[2] === 0 && e[3] === 10 && e[0] !== b.musicBus.gain.tag), "da zero");
  assert.equal(j[0].loop, false);
  assert.equal(b.jingleBus.gain.value, 0.64, "col volume della musica");
  // una volta sola, e la musica non riparte
  const k0 = started.length;
  assert.equal(b.ending("vittoria", fade), false);
  b.music({ musica_archi: 1 });
  assert.equal(started.length, k0);
  // il cursore della musica muove anche il suono della vittoria
  b.setMusicVolume(0.5);
  assert.ok(ev.some((e) => e[0] === b.jingleBus.gain.tag && e[1] === "target" && e[2] === 0.25));
  // la partita continua: il suono sfuma, la musica riparte
  b.musicResume();
  assert.ok(ev.some((e) => e[1] === "target" && e[2] === 0 && e[0] !== b.musicBus.gain.tag), "il suono sfuma");
  b.music({ musica_archi: 1 });
  assert.equal(b.layers.size, 1);
  // la voce di audio.json: stereo, non gira, volume originale
  const cfg = JSON.parse(readFileSync(new URL("../../nuovi/audio/audio.json", import.meta.url)));
  const s = cfg.suoni.vittoria;
  assert.ok(s.stereo && !s.loop && !s.musica && s.volume_originale && s.altezza === 0);
});

// [§9.295] La sconfitta come la vittoria: la musica sfuma nel secondo della
// sfocatura, poi il suono della sconfitta, una volta; i due manager chiedono
// ciascuno il suo
test("§9.295 la sconfitta: la musica sfuma, poi il suono", async () => {
  const { SoundBank, audio } = await import("../src/audio.js");
  const { victoryManager, gameoverManager, VICTORY } = await import("../src/endgame.js");
  const asked = [], ending = audio.ending;
  audio.ending = (n, f) => asked.push([n, f]);
  try {
    const i = { alarm: { set() {} } }, w = { g: {} };
    gameoverManager().step(i, w);
    victoryManager().step({ t: 0 }, w);
  } finally { audio.ending = ending; }
  assert.deepEqual(asked, [["sconfitta", VICTORY.blurIn / 60], ["vittoria", VICTORY.blurIn / 60]]);
  const started = [];
  const param = () => ({ value: 1, cancelScheduledValues() {}, setValueCurveAtTime() {}, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {} });
  const ctx = { state: "running", currentTime: 3, destination: {},
    createGain: () => ({ gain: param(), connect: (x) => x }),
    createBufferSource: () => ({ connect: (x) => x, start(t) { started.push([this, t]); }, stop() {} }) };
  const b = new SoundBank();
  b.ctx = ctx; b.master = ctx.createGain();
  b.sounds.set("sconfitta", { buffers: [{ duration: 7.5 }], gain: 1, last: -1, playing: 0, at: -1e9 });
  assert.equal(b.ending("sconfitta", 1), true);
  assert.equal(started.length, 1);
  assert.equal(started[0][0].buffer.duration, 7.5);
  assert.equal(started[0][1], 3); // §9.296: con l'inizio della sfumatura
  assert.equal(b.ending("sconfitta", 1), false);
  const s = JSON.parse(readFileSync(new URL("../../nuovi/audio/audio.json", import.meta.url))).suoni.sconfitta;
  assert.ok(s.stereo && !s.loop && !s.musica && s.volume_originale && s.altezza === 0 && s.gain === 1);
});

// [§9.392] Il giro di una parte della musica sta dentro il suo file, fra due
// margini: parte e riparte da li', al campione
test("§9.392 la musica gira fra i margini del file", async () => {
  const { SoundBank, loopSpan } = await import("../src/audio.js");
  const buf = { duration: 16.91028125, sampleRate: 48000 }, [from, d] = loopSpan([0.25, 16.41028125], buf);
  assert.equal(from, 0.25);
  assert.ok(Math.abs(d * 48000 - 787694) < 1e-6, "campioni interi");
  assert.deepEqual(loopSpan(undefined, buf), [0, buf.duration], "senza margine: il file intero");
  assert.deepEqual(loopSpan([0.25, 16.41], { duration: 16.41, sampleRate: 48000 }), [0, 16.41], "un file vecchio: intero");
  const started = [], param = () => ({ value: 1, setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} });
  const ctx = { state: "running", currentTime: 10, destination: {}, createGain: () => ({ gain: param(), connect: (x) => x }),
    createBufferSource: () => ({ connect: (x) => x, loop: false, buffer: null, start(t, o) { started.push([this, t, o]); }, stop() {} }) };
  const b = new SoundBank();
  b.ctx = ctx; b.master = ctx.createGain();
  b.sounds.set("musica_archi", { buffers: [{ duration: 42.5, sampleRate: 48000 }], gain: 1, giro: [0.25, 42], last: -1, playing: 0, at: -1e9 });
  b.sounds.set("musica_drone", { buffers: [{ duration: 214.5, sampleRate: 48000 }], gain: 1, giro: [0.25, 214], last: -1, playing: 0, at: -1e9 });
  b.music({ musica_archi: 1 });
  const [s, t, o] = started[0];
  assert.deepEqual([s.loop, s.loopStart, s.loopEnd, t, o], [true, 0.25, 42.25, 10.05, 0.25]); // (il turno comincia 0,05 s dopo)
  ctx.currentTime = 60; // una parte che entra dopo: al punto giusto del suo giro
  b.music({ musica_archi: 1, musica_drone: 1 });
  assert.ok(Math.abs(started[1][2] - (0.25 + 49.95)) < 1e-9);
});
