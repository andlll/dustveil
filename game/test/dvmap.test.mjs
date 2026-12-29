// [§9.271] Le mappe del gioco sono tutte .dvmap (mappe/, l'editor): si
// aprono nell'editor senza perdere niente, riconvalidate restano uguali,
// le schermaglie hanno una partenza per parte col suo centro; la scheda
// "Speciali" ha gli oggetti dei livelli. (Che scenari/ venga da mappe/ lo
// controlla la CI: node tools/24_dvmap.mjs --all --check.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { validateMap, isStart, startsOf, MAP_FEATURES, newMap, cleanCinta } from "../src/mapfile.js";
import { MOD_STYLES, alignRamps, bridgeGroups, modLayout } from "../src/modbridge.js"; // §9.390
import { clearGrass, footprint, grassFree, grassStop } from "../src/effects.js";
import { allowedObjects, CATALOG, SPECIAL_OBJECTS, HIDDEN_OBJECTS, catalogObjects } from "../src/editmap.js";

const objects = JSON.parse(readFileSync(new URL("../assets/objects.json", import.meta.url), "utf8"));
const DIR = new URL("../../mappe/", import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith(".dvmap")).sort();
const load = (f) => JSON.parse(gunzipSync(readFileSync(new URL(f, DIR))).toString("utf8"));

test("§9.271 le mappe del gioco: tutte .dvmap, niente Tiled", () => {
  assert.deepEqual(files.map((f) => f.replace(".dvmap", "")),
                   ["lvl01", "lvl02", "lvl03", "lvl04", "lvl05", "lvl06", "lvl07", "lvl08", "lvl09", "match", "menu", "sk_bardonis", "sk_comacina", "sk_padus", "sk_pontine", "sk_rivo", "sk_salento", "sk_sannio", "sk_silva", "sk_susa", "sk_urbs"]);
  assert.deepEqual(readdirSync(DIR).filter((f) => f.endsWith(".tmx")), []);
});

test("§9.271 ogni mappa si apre nell'editor intera, e risalvata resta uguale", () => {
  const allowed = allowedObjects();
  for (const f of files) {
    const m = load(f), v = validateMap(m, allowed, objects);
    assert.ok(!v.errors, f + ": " + (v.errors || []).join(", "));
    assert.equal(v.map.instances.length, m.instances.length, f);
    for (const k of MAP_FEATURES) assert.equal((v.map[k] || []).length, (m[k] || []).length, f + " " + k);
    assert.deepEqual(validateMap(v.map, allowed, objects).map, v.map, f);
  }
});

// [§9.272] il tutorial e il livello 1 (le room di GameMaker); [§9.273] il
// tutorial scorre ai bordi come gli altri (la vista senza margini suoi),
// gli oggetti della sua regia nascosti agli utenti (si aprono, non si
// inseriscono), niente erba dipinta: le chiazze del pennello
test("§9.272-§9.273 il tutorial e il livello 1", () => {
  const m = load("match.dvmap"), allowed = allowedObjects();
  assert.deepEqual(m.view, { x: 0, y: 0, w: 3000, h: 2000 });
  for (const o of ["hint_iniziale", "fog_controller", "flag_r"]) {
    assert.ok(!catalogObjects().includes(o) && HIDDEN_OBJECTS.includes(o) && allowed.has(o), o);
    assert.ok(m.instances.some((e) => e.object === o), o);
  }
  const LEGACY = ["graa11", "graa12", "graa13", "graa14", "graa15", "erba_1", "chiazza01", "burst_erba1"];
  assert.deepEqual(m.instances.filter((e) => LEGACY.includes(e.object)), []);
  assert.ok(m.meadows.length > 0);
  assert.equal(validateMap(m, allowed, objects).map.meadows.length, m.meadows.length);
});

test("§9.271 le schermaglie: una partenza per parte, col suo centro nello stesso punto", () => {
  for (const f of files.filter((q) => q.startsWith("sk_"))) {
    const m = load(f);
    assert.ok(startsOf(m, "red") === 1 && startsOf(m, "blue") === 1, f);
    for (const s of m.instances.filter(isStart)) {
      assert.ok(m.instances.some((e) => e.hall && e.side === s.side && e.x === s.x && e.y === s.y), f + " " + s.side);
    }
  }
});

test("§9.271 la scheda Speciali, i gruppi e i percorsi della regia", () => {
  const sp = CATALOG.find((k) => k.key === "special");
  assert.deepEqual(sp.objects, SPECIAL_OBJECTS);
  for (const o of SPECIAL_OBJECTS) { assert.ok(objects[o], o); assert.ok(catalogObjects().includes(o), o); }
  // [§9.370] campo a maggese, cartelli dei ruoli, suggerimento e dialogo: solo nelle mappe che li hanno
  for (const o of ["campo_fond", "aggr_assign", "def_assign", "hint_legna", "dialogo_1_0"]) assert.ok(!catalogObjects().includes(o) && allowedObjects().has(o), o);
  assert.ok(SPECIAL_OBJECTS.includes("fiume_grande") && SPECIAL_OBJECTS.includes("monastero_corpo"));
  const lvl03 = load("lvl03.dvmap"), lvl07 = load("lvl07.dvmap");
  assert.ok(lvl03.instances.some((e) => e.group === "monastero") && lvl03.instances.some((e) => e.group === "citta"));
  assert.equal(lvl07.paths.length, 24);
  assert.deepEqual(lvl07.paths.find((p) => p.props).props, { velocita: 0.5, nuvole: 3 });
  // gruppi e percorsi strani: la mappa non si apre
  const base = { ...load("lvl02.dvmap") }, allowed = allowedObjects();
  const bad = (patch) => validateMap({ ...base, ...patch }, allowed, objects).errors;
  assert.ok(bad({ instances: [{ ...base.instances[1], group: "Gruppo con spazi" }] }));
  assert.ok(bad({ paths: [{ name: "pattuglia", pts: [[0, 0], [10, 10]], props: { velocita: "veloce" } }] }));
  assert.ok(bad({ paths: [{ name: "pattuglia", pts: [[0, 0], [10, 10]], loop: 1 }] }));
  assert.ok(!bad({ paths: [{ name: "pattuglia", pts: [[0, 0], [10, 10]], loop: true, props: { velocita: 0.5 } }] }));
});

// [§9.337] le mura nuove nella mappa: le catene dell'editor passano la
// convalida (e tornano uguali), quelle fuori dalle 6 direzioni o dalle
// lunghezze, con le facce sbagliate o due porte su un tratto no
test("§9.337 la convalida delle mura nuove (cinte)", () => {
  const ins = () => true;
  const ok = { side: "red", nodes: [[2400, 2850], [2980, 2760], [3333, 2964], [2754, 3054]], faces: ["int", "est", "est"], gates: [[0, 0.5]] };
  assert.deepEqual(cleanCinta(ok, ins), ok);
  assert.equal(cleanCinta({ ...ok, nodes: [[0, 0], [500, 0]], faces: ["est"] }, ins), null); // orizzontale
  assert.equal(cleanCinta({ ...ok, nodes: [[0, 0], [966, -150]], faces: ["est"] }, ins), null); // oltre SEG_MAX
  assert.equal(cleanCinta({ ...ok, faces: ["int"] }, ins), null);
  assert.equal(cleanCinta({ ...ok, gates: [[0, 0.3], [0, 0.6]] }, ins), null);
  assert.equal(cleanCinta({ ...ok, side: "green" }, ins), null);
  const v = validateMap(JSON.parse(JSON.stringify({ ...newMap(), cinte: [ok] })), allowedObjects(), {});
  assert.ok(!v.errors, String(v.errors));
  assert.deepEqual(v.map.cinte, [ok]);
  assert.ok(validateMap({ ...newMap(), cinte: [{ ...ok, faces: [] }] }, allowedObjects(), {}).errors);
});

// [§9.356] la palizzata di legno nelle mappe: solo i nodi, tratti piu' corti
test("§9.365 la convalida del presidio delle torrette (archers)", () => {
  const L = Math.round(300 / Math.sqrt(3)), ok = { side: "red", nodes: [[500, 500], [800, 500 + L]], faces: ["est"], gates: [], archers: [1] };
  const v = (e) => validateMap(JSON.parse(JSON.stringify({ ...newMap(), cinte: [e] })), allowedObjects(), {});
  assert.deepEqual(v(ok).map.cinte, [ok]);
  for (const archers of [[2], [-1], [0, 0], [0.5], "0"]) assert.ok(v({ ...ok, archers }).errors, JSON.stringify(archers));
});

test("§9.356 la convalida della palizzata (cinte di legno)", () => {
  const ins = () => true;
  const wood = { side: "blue", mat: "legno", nodes: [[1000, 1000], [1042, 976], [1351, 928]] };
  assert.deepEqual(cleanCinta(wood, ins), wood);
  assert.equal(cleanCinta({ ...wood, faces: ["est", "est"] }, ins), null); // niente facce
  // ([§9.360] le porte di legno: come quelle di pietra; senza porte niente voce)
  assert.deepEqual(cleanCinta({ ...wood, gates: [] }, ins), wood);
  assert.deepEqual(cleanCinta({ ...wood, gates: [[1, 0.5]] }, ins).gates, [[1, 0.5]]);
  assert.equal(cleanCinta({ ...wood, gates: [[2, 0.5]] }, ins), null); // (non c'e' il tratto 2)
  assert.equal(cleanCinta({ ...wood, mat: "ferro" }, ins), null);
  assert.equal(cleanCinta({ ...wood, nodes: [[1000, 1000], [1030, 983]] }, ins), null); // sotto il piu' corto
  assert.equal(cleanCinta({ side: "red", nodes: wood.nodes.slice(0, 2), faces: ["est"], gates: [] }, ins), null); // corto per la pietra
  const v = validateMap(JSON.parse(JSON.stringify({ ...newMap(), cinte: [wood] })), allowedObjects(), {});
  assert.ok(!v.errors, String(v.errors));
  assert.deepEqual(v.map.cinte, [wood]);
});

// [§9.339] la strada che attraversa le mura nuove: una porta nel punto
// d'incrocio (t dal nodo in basso), una per tratto; niente dove la porta
// c'e' gia' o dove la strada non tocca
test("§9.339 le porte dove una strada attraversa le mura (roadGates)", async () => {
  const { roadGates } = await import("../src/editcinta.js");
  const e = { side: "red", nodes: [[2400, 2850], [2980, 2760], [3333, 2964]], faces: ["int", "est"], gates: [] };
  const a = roadGates([e], [{ pts: [[2690, 2700], [2690, 3000]] }]);
  assert.equal(a.n, 1);
  assert.deepEqual(a.gates.get(e), [[0, 0.5]]);
  const b = roadGates([e], [{ pts: [[2690, 2700], [2690, 3000]] }, { pts: [[3200, 2700], [3200, 3100]] }]);
  assert.equal(b.n, 2);
  assert.equal(b.gates.get(e).length, 2);
  assert.equal(roadGates([{ ...e, gates: [[0, 0.2]] }], [{ pts: [[2690, 2700], [2690, 3000]] }]).n, 0);
  assert.equal(roadGates([e], [{ pts: [[100, 100], [200, 200]] }]).n, 0);
});

// [§9.360] la porta di legno: nella palizzata le strade fanno porte di legno
// (palizGatePlan: lunga PALIZ_GEO.GATE_LEN), e il gioco le fa dalla mappa
test("§9.360 la porta di legno (strade e forme)", async () => {
  const { roadGates, gateEnds } = await import("../src/editcinta.js");
  const { featureShapes, palizGatePlan } = await import("../src/cinta.js");
  const { PALIZ_GEO } = await import("../src/palizgeo.js");
  const e = { side: "red", mat: "legno", nodes: [[2400, 2850], [2980, 2760]] };
  const a = roadGates([e], [{ pts: [[2690, 2700], [2690, 3000]] }]);
  assert.equal(a.n, 1);
  assert.deepEqual(a.gates.get(e), [[0, 0.5]]);
  const [A, B] = gateEnds({ ...e, gates: a.gates.get(e) }, 0, 0.5);
  assert.ok(Math.abs(Math.hypot(B[0] - A[0], (B[1] - A[1]) * Math.sqrt(3)) - PALIZ_GEO.GATE_LEN) < 0.01);
  const sh = featureShapes([{ ...e, gates: a.gates.get(e) }]);
  assert.deepEqual(sh.map((s) => s.k), ["m", "g", "m"]);
  assert.ok(sh.every((s) => s.wood));
  assert.equal(palizGatePlan(0, 0, 150, 0, 0.5, false, false), null); // troppo corto
  const p = palizGatePlan(0, 0, 280, 0, 0.6, false, false); // un pezzo resterebbe di 31 px: la porta va al capo
  assert.ok(p && !p.right && p.b[0] === 280);
});

// [§9.343] la porta nell'editor: placeGate la mette o la sposta (mai la
// toglie: si sceglie con gateAt e si toglie con Canc); gateEnds i suoi
// estremi sull'asse; un tratto troppo corto non la prende
test("§9.343 la porta dell'editor (placeGate, gateAt, gateEnds)", async () => {
  const { placeGate, gateAt, gateEnds } = await import("../src/editcinta.js");
  const e = { side: "red", nodes: [[2400, 2850], [2980, 2760], [3333, 2964]], faces: ["int", "est"], gates: [] };
  assert.deepEqual(placeGate(e, 0, 0.5), [[0, 0.5]]);
  const f = { ...e, gates: [[0, 0.5]] };
  assert.deepEqual(placeGate(f, 0, 0.52), [[0, 0.52]]); // (vicino alla sua: si sposta, non si toglie)
  assert.deepEqual(placeGate(f, 1, 0.5), [[0, 0.5], [1, 0.5]]);
  const q = gateEnds(f, 0, 0.5);
  assert.ok(q && Math.abs((q[0][0] + q[1][0]) / 2 - 2690) < 2);
  assert.deepEqual(gateAt([f], 2690, 2805, 20) && [gateAt([f], 2690, 2805, 20).e, gateAt([f], 2690, 2805, 20).seg], [f, 0]);
  assert.equal(gateAt([f], 2450, 2842, 20), null); // (sul tratto, lontano dalla porta)
  const short = { side: "red", nodes: [[2400, 2850], [2510, 2833]], faces: ["est"], gates: [] };
  assert.equal(placeGate(short, 0, 0.5), null);
  assert.equal(cleanCinta({ ...f, gates: placeGate(f, 1, 0.5) }, () => true).gates.length, 2);
});

// [§9.340] la simmetria delle mura: la gemella specchiata, dell'altra parte,
// sempre nelle 6 direzioni (passa cleanCinta); le facce uguali con lo
// specchio orizzontale, scambiate col verticale e la diagonale; la porta
// allo stesso punto specchiato; niente gemella di se stessa; twinChain la
// trova anche coi nodi al contrario
test("§9.340 la catena gemella (mirrorChain, twinChain)", async () => {
  const { mirrorChain, twinChain } = await import("../src/editcinta.js");
  const W = 6000, H = 6000, ins = () => true;
  const e = { side: "red", nodes: [[2400, 2850], [2980, 2760], [3333, 2964]], faces: ["int", "est"], gates: [[0, 0.3]] };
  for (const mode of ["horizontal", "vertical", "diagonal"]) {
    const t = mirrorChain(e, mode, W, H);
    assert.equal(t.side, "blue");
    assert.ok(cleanCinta(t, ins), mode);
    assert.deepEqual(t.faces, mode === "horizontal" ? ["int", "est"] : ["est", "int"], mode);
    // il centro della porta specchiato
    const at = (c, [k, u]) => { let a = c.nodes[k], b = c.nodes[k + 1]; if (b[1] > a[1]) [a, b] = [b, a]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
    const p = at(e, e.gates[0]), q = at(t, t.gates[0]);
    const want = mode === "horizontal" ? [W - p[0], p[1]] : mode === "vertical" ? [p[0], H - p[1]] : [W - p[0], H - p[1]];
    assert.ok(Math.abs(q[0] - want[0]) < 1 && Math.abs(q[1] - want[1]) < 1, mode);
    const rev = { ...t, nodes: [...t.nodes].reverse() };
    const tw = twinChain([e, rev], e, mode, W, H);
    assert.equal(tw.e, rev);
    assert.equal(tw.seg(0), 1);
  }
  assert.equal(mirrorChain(e, "none", W, H), null);
  // sull'asse: gemella di se stessa
  const axis = { side: "red", nodes: [[3000 - 290, 3000 + 45], [3000, 3000], [3000 + 290, 3000 + 45]], faces: ["est", "est"], gates: [] };
  assert.equal(mirrorChain(axis, "horizontal", W, H), null);
});

// [§9.366] il fillet dell'editor: per le 6 direzioni, pietra e palizzata, il
// capo si prolunga (o un tratto in piu') e le due catene si toccano all'angolo;
// il risultato passa sempre cleanCinta, porte e arcieri restano al loro posto
test("§9.366 il fillet dell'editor (filletAt, extendEnd)", async () => {
  const { filletAt, extendEnd, nextNodes, gateEnds } = await import("../src/editcinta.js");
  const ins = () => true, SQ3 = Math.sqrt(3), c15 = 0.9659258262890683, s15 = 0.25881904510252074;
  const go = (p, d, L) => [Math.round(p[0] + d[0] * L), Math.round(p[1] + d[1] * L / SQ3)];
  for (const mat of [undefined, "legno"]) for (const [L, merge] of [[420, true], [600, false]]) for (const first of [false, true]) {
    const Q = [2000, 2000], T = go(Q, [c15, -s15], L), X = go(Q, [c15, -s15], L + 160), S = go(X, [-Math.SQRT1_2, Math.SQRT1_2], 400);
    const ord = (a) => (first ? [...a].reverse() : a);
    const e = mat ? { side: "red", mat, nodes: ord([Q, T]), gates: [[0, 0.5]] } : { side: "red", nodes: ord([Q, T]), faces: ["int"], gates: [[0, 0.5]], archers: [first ? 0 : 1] };
    const d = { side: "red", mat, nodes: [S] }, f = filletAt([e], d, T[0] + 8, T[1] - 5, 44);
    const id = [mat, L, first].join();
    assert.ok(f && f.e === e && f.first === first && f.merge === merge, id);
    assert.ok(Math.abs(f.X[0] - X[0]) <= 3 && Math.abs(f.X[1] - X[1]) <= 3, id + " " + f.X);
    assert.deepEqual(f.add[f.add.length - 1], f.X);
    const e2 = { ...e, ...extendEnd(e, first, f.X, f.merge) }, clean = JSON.parse(JSON.stringify(e2));
    assert.deepEqual(cleanCinta(clean, ins), clean, id);
    assert.equal(e2.nodes.length, merge ? 2 : 3);
    assert.deepEqual(e2.nodes[first ? 0 : e2.nodes.length - 1], f.X);
    // la porta non si muove
    const c = (q) => [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], a = c(gateEnds(e, 0, 0.5)), b = c(gateEnds(e2, e2.gates[0][0], e2.gates[0][1]));
    assert.ok(Math.abs(a[0] - b[0]) < 2 && Math.abs(a[1] - b[1]) < 2, id + " " + a + " " + b);
    if (!mat) { // l'arciere: con la torretta che si sposta, o in quella che resta
      assert.deepEqual(e2.nodes[e2.archers[0]], merge ? f.X : T, id);
      assert.ok(e2.faces.every((q) => q === "int"));
    }
    // l'altra parte, l'altro materiale, un capo gia' chiuso, lontano: no
    assert.equal(filletAt([e], { ...d, side: "blue" }, T[0], T[1], 44), null);
    assert.equal(filletAt([e], { ...d, mat: mat ? undefined : "legno" }, T[0], T[1], 44), null);
    assert.equal(filletAt([e, { ...e, nodes: [T, go(T, [c15, s15], 300)] }], d, T[0], T[1], 44), null);
    assert.equal(filletAt([e], d, T[0] + 200, T[1], 44), null);
  }
  // allineata: lo snap diritto di prima
  const T = [2000, 2000], S = go(T, [-Math.SQRT1_2, Math.SQRT1_2], 400), e = { side: "red", nodes: [go(T, [-c15, s15], 300), T], faces: ["est"], gates: [] };
  assert.equal(filletAt([e], { side: "red", nodes: [S] }, T[0] + 5, T[1], 44), null);
  assert.deepEqual(nextNodes([e], S[0], S[1], T[0] + 5, T[1], 44), [T]);
  // il giro che si chiude sul suo primo nodo
  const A = [3000, 3000], B = go(A, [c15, s15], 400), C = go(B, [-s15, c15], 370), D = go(C, [-c15, -s15], 520);
  const own = { side: "red", nodes: [A, B, C, D] }, f = filletAt([], own, A[0] - 10, A[1] + 5, 44);
  assert.ok(f && f.e === own && f.first && f.merge);
  const ring = { side: "red", nodes: [...extendEnd(own, true, f.X, true).nodes, ...f.add], faces: ["est", "est", "est", "est"], gates: [] };
  assert.deepEqual(ring.nodes[0], ring.nodes[4]);
  assert.ok(cleanCinta(ring, ins));
});

// [§9.367] la palizzata che arriva a meta' di un muro di pietra: pali interi
// fino alla faccia (niente dentro il muro), e ogni parte tutta davanti o
// tutta dietro alle strisce del muro che copre (il taglio a zig-zag veniva
// dalle due file di strisce mescolate)
test("§9.367 la palizzata contro un muro: taglio verticale", async () => {
  const { cintaNet } = await import("../src/editcinta.js");
  const go = (p, a, L) => [Math.round(p[0] + Math.cos(a * Math.PI / 180) * L), Math.round(p[1] - Math.sin(a * Math.PI / 180) * L / Math.sqrt(3))];
  const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const C = [2000, 2000], dirs = [15, 45, 75, 105, 135, 165];
  for (const m of dirs) for (const a of dirs) {
    const sin = Math.abs(Math.sin((a - m) * Math.PI / 180));
    if (sin < 0.4) continue;
    const wall = { side: "red", nodes: [go(C, m, -300), go(C, m, 300)], faces: ["est"], gates: [] };
    const wood = (p, q) => cintaNet([wall, { side: "red", mat: "legno", nodes: [p, q] }]);
    const id = m + " " + a, face = 26.5 / sin;
    // finisce sull'asse del muro, da una parte e dall'altra; poi lo passa
    for (const [from, to] of [[-220, 0], [0, 220], [-220, 220]]) {
      const net = wood(go(C, a, from), go(C, a, to)), W = net.recs.find((r) => r.k === "m" && !r.wood).geo, P = net.recs.find((r) => r.wood).geo;
      const free = (220 - face) / 12.1 * (from && to ? 2 : 1);
      assert.ok(Math.abs(P.stakes - free) <= 3, `${id} ${from}: ${P.stakes} pali, ${free.toFixed(1)}`);
      const rel = new Set();
      for (const s of P.strips) for (const q of W.strips) if (hit(s.box, q.box)) rel.add(s.depth < q.depth);
      if (from && to) assert.equal(rel.size, 2, id); else assert.ok(rel.size <= 1, `${id} ${from}: davanti e dietro insieme`);
    }
    // finita poco prima della faccia: ci arriva; oltre di poco: niente moncone
    const n = (f, t) => wood(go(C, a, f), go(C, a, t)).recs.find((r) => r.wood).geo.stakes;
    assert.ok(Math.abs(n(-220, -face - 10) - n(-220, 0)) <= 1, id);
    assert.equal(n(-220, face + 20), n(-220, 0), id);
  }
});

// [§9.390] gli attacchi fra rampa e modulo raddrizzati: una mappa salvata
// prima (le rampe alla distanza vecchia) si aggiusta all'apertura, una volta
// sola; nelle mappe del gioco non ce ne sono piu'
test("§9.390 le rampe dei ponti modulari: le mappe salvate prima si raddrizzano", () => {
  const I = (object, x, y) => ({ object, x, y, scale_x: 1, scale_y: 1, rotation: 0 });
  // (le posizioni di un ponte di Padus com'era, e uno dello stile 3 com'era nel livello 8)
  const old = [I("ponte_m1d_s", 3204, 3412), I("ponte_m1d_c", 3341, 3446), I("ponte_m1d_e", 3493, 3547),
               I("ponte_m3_e", 1957, 7361), I("ponte_m3_c", 1864, 7415), I("ponte_m3_c", 1773, 7469), I("ponte_m3_s", 1686, 7569)];
  const v = validateMap({ ...newMap({ width: 9000, height: 9000 }), instances: old.map((e) => ({ ...e })) }, allowedObjects(), objects);
  assert.ok(!v.errors, String(v.errors));
  const l = v.map.instances, off = (a, b) => [b.x - a.x, b.y - a.y];
  const near = (d, j) => assert.ok(Math.abs(d[0] - j[0]) <= 1 && Math.abs(d[1] - j[1]) <= 1, `${d} invece di ${j}`);
  near(off(l[0], l[1]), MOD_STYLES.m1d.joins.sc);
  near(off(l[4], l[3]), MOD_STYLES.m3.joins.ce);
  assert.deepEqual(l.map((e, k) => (e.x === old[k].x && e.y === old[k].y ? 0 : 1)), [1, 0, 0, 1, 0, 0, 0]); // solo le due rampe storte
  assert.equal(alignRamps(l), 0);
  assert.deepEqual(bridgeGroups(l).map((g) => [g.style, g.pieces.length]), [["m1d", 3], ["m3", 4]]);
  for (const f of files) assert.equal(alignRamps(load(f).instances), 0, f);
  // un ponte nuovo di ogni stile nasce gia' dritto, e i suoi pezzi sono un ponte solo
  for (const st of Object.keys(MOD_STYLES)) {
    const n = modLayout(st, 3000, 3000, () => false);
    assert.equal(alignRamps(n), 0, st);
    assert.equal(bridgeGroups(n).length, 1, st);
  }
});

test("§9.390 l'erba alta non cresce dentro gli edifici", () => {
  assert.ok(["caserma", "enemy_house", "centro", "torre"].every(grassFree) && !["campo", "mura_ori", "caserma_fond", "burst_grano1"].some(grassFree));
  const sys = (cat, ys, sprite = "filo") => ({ cat, depth: -ys[0], parts: ys.map((y) => ({ t: { sprite }, x: 100, y })) });
  const a = sys("grass", [100, 101]), b = sys("grass", [100, 160]), fire = sys("fire", [100]), far = sys("grass", [400]), crop = sys("grass", [100], "spiga");
  const w = { particles: { systems: [a, b, fire, far, crop], count: 7, wake() {} }, bbox: () => [50, 50, 150, 150], pointIn: (i, x, y) => x >= 50 && x < 150 && y >= 50 && y < 150 };
  clearGrass(w, { alive: true, x: 100, y: 100 });
  assert.deepEqual([a, b, fire, far, crop].map((s) => s.parts.length), [0, 1, 1, 1, 1]); // (le spighe di un campo restano)
  assert.equal(w.particles.count, 4);
  // una pianta a rombo: via anche chi e' dietro allo spigolo ma davanti per la depth (y oltre l'origine), non chi e' davanti ai muri o piu' indietro
  const stop = grassStop({ ...w, pointIn: (i, x, y) => Math.abs(x - 100) + Math.abs(y - 100) <= 50 }, { x: 100, y: 70 });
  assert.deepEqual([[100, 100], [60, 78], [60, 125], [60, 55], [100, 160]].map(([x, y]) => stop(x, y)), [true, true, false, false, false]);
  // le case: la pianta del loro stile, non il rettangolo del disegno
  assert.equal(footprint({ masks: { c4m: {} } }, { x: 1, y: 2, sprite_index: "c4b" }).mask_index, "c4m");
  const t = { x: 1, y: 2, sprite_index: "torre_spr" };
  assert.equal(footprint({ masks: { c4m: {} } }, t), t);
});
