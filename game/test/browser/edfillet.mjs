// [STUDIO.md §9.366] Prova nel browser del fillet dell'editor (scheda Mura):
// un muro nuovo che arriva vicino al capo di un muro aperto, senza stare su
// una delle 6 direzioni, chiude l'angolo con un clic (il muro che c'e' si
// prolunga), di pietra e di palizzata; un Ctrl+Z annulla tutto; il doppio
// clic non comincia un altro muro; con la simmetria anche le gemelle; il
// giro che torna al suo inizio si chiude; nel gioco una torretta all'angolo.
//   node game/test/browser/edfillet.mjs [cartella delle immagini]
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const GAME = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = resolve(process.argv[2] || join(GAME, "..", "build", "prova_montagne"));
mkdirSync(SHOTS, { recursive: true });
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const TYPES = { ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".html": "text/html",
                ".css": "text/css", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".map": "application/json" };
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.route("http://prova.local/**", (route) => {
  const p = decodeURIComponent(new URL(route.request().url()).pathname);
  try { route.fulfill({ body: readFileSync(join(GAME, p === "/" ? "index.html" : p)), contentType: TYPES[p.slice(p.lastIndexOf("."))] || "application/octet-stream" }); }
  catch { route.fulfill({ status: 404, body: "" }); }
});
const page = await ctx.newPage();
// [§9.199] In CI (grafica emulata) un fotogramma puo' durare centinaia di
// ms: due clic, o un clic e un tasto, potevano finire nello stesso passo e
// contare come uno. Dopo ogni azione del mouse e della tastiera si aspetta
// che l'editor abbia letto l'input (window.__editor.reads) almeno una volta
// in piu' (come editor.mjs e skcustom.mjs).
const syncInput = (page) => {
  const reads = () => page.evaluate(() => { const o = window.__editor || window.__game; return o && o.ready && typeof o.reads === "number" ? o.reads : null; }).catch(() => null);
  const after = async (n0) => {
    if (n0 === null) return;
    await page.waitForFunction((n) => { const o = window.__editor || window.__game; return !o || typeof o.reads !== "number" || o.reads > n; }, n0, { timeout: 15000, polling: 10 }).catch(() => {});
  };
  for (const [obj, names] of [[page.mouse, ["move", "down", "up", "wheel", "click", "dblclick"]], [page.keyboard, ["down", "up", "press"]]]) {
    for (const m of names) {
      const orig = obj[m].bind(obj);
      // ([§9.336] il conto riletto anche dopo l'azione: se un passo era
      // cominciato fra la prima lettura e l'evento, `reads` saliva senza
      // che l'evento fosse letto, e la prova andava avanti; un Esc letto
      // cosi' in ritardo, a linea gia' lasciata, apriva "Salvare?")
      obj[m] = async (...a) => { const n0 = await reads(); const r = await orig(...a); const n1 = await reads(); await after(n1 === null ? n0 : n1); return r; };
    }
  }
  // il clic: il puntatore sopra, poi giu' e su, ognuno letto in un passo
  // suo (click di Playwright li manda insieme: un pulsante non vedeva il
  // puntatore arrivare)
  page.mouse.click = async (x, y, { button = "left" } = {}) => { await page.mouse.move(x, y); await page.mouse.down({ button }); await page.mouse.up({ button }); };
};
syncInput(page);
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!ok) fails++; };
const E = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 150) => page.waitForTimeout(ms);
await page.goto("http://prova.local/index.html?room=editor");
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
const toScreen = ([x, y]) => E(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const c15 = 0.9659258262890683, s15 = 0.25881904510252074, c45 = Math.SQRT1_2;
const go = (p, d, L) => [Math.round(p[0] + d[0] * L), Math.round(p[1] + d[1] * L / Math.sqrt(3))];
const near = (a, b, t = 3) => !!a && !!b && Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t;
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const cinte = () => E(() => JSON.parse(JSON.stringify(window.__editor.scene.map.cinte || [])));
const drawing = () => E(() => { const d = window.__editor.ed.cdraw; return d && d.nodes.length; });
const click = async (p, o) => { await page.mouse.click(...(await toScreen(p)), o); await settle(120); };
const undo = async () => { await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(200); };
// la mappa con le sole catene `list`, lo strumento Mura col materiale `mat`
const setup = async (list, mat = "pietra", sym = "none") => {
  await E(([list, mat, sym]) => {
    const E2 = window.__editor, s = E2.scene;
    if ((s.map.cinte || []).length) s.removeFeatures("cinte", s.map.cinte.slice());
    if (list.length) s.addFeatures("cinte", list);
    Object.assign(E2.ed, { cdraw: null, csel: null, cgate: false, carch: false, cgsel: null });
    E2.ed.cinta.mat = mat; E2.ed.cinta.side = "red"; E2.ed.sym.cinta = sym;
  }, [list, mat, sym]);
  await settle(200);
};
await E(() => { const v = window.__editor.view; v.zoomAt(1, 0, 0); v.centre(1400, 1700); });
await page.keyboard.press("Digit7"); await settle(400);

const Q = [1000, 1500], T = go(Q, [c15, -s15], 420), X = go(Q, [c15, -s15], 580), P0 = go(X, [-c45, c45], 400), P1 = [T[0] + 8, T[1] - 5];
for (const mat of ["pietra", "legno"]) {
  const old = mat === "legno" ? { side: "red", mat, nodes: [Q, T] } : { side: "red", nodes: [Q, T], faces: ["est"], gates: [], archers: [1] };
  await setup([old], mat);
  await click(P0);
  await page.mouse.move(...(await toScreen(P1))); await settle(300);
  await page.screenshot({ path: join(SHOTS, `ed_fillet_${mat}_prima.png`) });
  await page.mouse.dblclick(...(await toScreen(P1))); await settle(250);
  const L = await cinte();
  check(`${mat}: due catene che si toccano all'angolo`, L.length === 2 && near(L[0].nodes[1], X) && same(L[0].nodes[1], L[1].nodes[L[1].nodes.length - 1]), JSON.stringify(L));
  check(`${mat}: il disegno e' finito (anche col doppio clic)`, (await drawing()) === null);
  if (mat === "pietra") check("l'arciere segue la torretta all'angolo", JSON.stringify(L[0].archers) === "[1]");
  await page.mouse.move(...(await toScreen([1900, 1350]))); await settle(300);
  await page.screenshot({ path: join(SHOTS, `ed_fillet_${mat}.png`) });
  await undo();
  const U = await cinte();
  check(`${mat}: un Ctrl+Z annulla tutto`, U.length === 1 && same(U[0].nodes[1], T), JSON.stringify(U));
  // il muro lungo: la torretta resta, un tratto in piu'
  const T2 = go(Q, [c15, -s15], 600), X2 = go(Q, [c15, -s15], 760), P2 = go(X2, [-c45, c45], 400);
  await setup([{ ...old, nodes: [Q, T2] }], mat);
  await click(P2); await click([T2[0] + 8, T2[1] - 5]);
  const M = await cinte();
  check(`${mat}: muro lungo, un tratto in piu'`, M.length === 2 && M[0].nodes.length === 3 && same(M[0].nodes[1], T2) && near(M[0].nodes[2], X2), JSON.stringify(M));
  // con la simmetria: anche le gemelle
  const W = await E(() => window.__editor.scene.map.width), mir = ([x, y]) => [W - x, y];
  await setup([old, { ...old, side: "blue", nodes: [mir(Q), mir(T)] }], mat, "horizontal");
  await click(P0); await click(P1);
  const G = await cinte();
  check(`${mat}: con la simmetria anche le gemelle`, G.length === 4 && near(G[0].nodes[1], X) && same(G[1].nodes[1], mir(G[0].nodes[1])) && same(G[3].nodes[G[3].nodes.length - 1], G[1].nodes[1]), JSON.stringify(G));
  await undo();
  check(`${mat}: e un Ctrl+Z le rimette`, (await cinte()).length === 2);
  // il giro che torna al suo inizio
  const A = [1300, 1350], B = go(A, [c15, s15], 400), C = go(B, [-s15, c15], 300), D = go(C, [-c15, -s15], 520);
  await setup([], mat);
  for (const p of [A, B, C, D]) await click(p);
  const n = await drawing();
  await click([A[0] - 10, A[1] + 5]);
  const R = await cinte(), r = R[0] && R[0].nodes;
  check(`${mat}: il giro si chiude sul suo inizio`, n === 4 && R.length === 1 && r.length === 5 && same(r[0], r[4]), JSON.stringify([n, R]));
}
// nel gioco: le due catene fuse, tre torrette (una all'angolo)
await setup([{ side: "red", nodes: [Q, T], faces: ["est"], gates: [] }]);
await click(P0); await click(P1);
await E(() => {
  window.__editor.scene.add([{ object: "centro", x: 600, y: 3600, side: "red", scale_x: 1, scale_y: 1, rotation: 0 },
                             { object: "centro", x: 5400, y: 3600, side: "blue", scale_x: 1, scale_y: 1, rotation: 0 }]);
  localStorage.setItem("535.skirmish", JSON.stringify({ fog: "none", daynight: "day", rain: "off", start: "A" }));
});
await E(() => { window.__editor.testMap(); }).catch(() => {});
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 }).catch(() => {});
const game = await E(() => { const G = window.__game; if (!G) return null; G.advance(3); return { t: G.world.number("cinta_torre"), m: G.world.number("cinta_muro") }; });
check("nel gioco: tre torrette, due pezzi", game && game.t === 3 && game.m === 2, JSON.stringify(game));
check("nessun errore nella pagina", !errs.length, errs.join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutto bene");
process.exit(fails ? 1 : 0);
