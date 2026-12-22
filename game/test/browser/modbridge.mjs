// [§9.245, §9.249, §9.250, §9.252] Prova nel browser del ponte modulare:
// nell'editor le caselle dei ponti modulari (Ponti: lo stile 1, di legno, lo
// stile 2, di pietra, lo stile 3, di legno a croci), uno stile per volta (una
// mappa nuova per ognuno: diciassette fiumi non ci stanno in una); per ognuno
// degli angoli un fiume dritto di traverso al suo ponte (largo 300, 420 o
// 650): un clic in mezzo, con la casella del suo stile, mette rampa, moduli e
// rampa di quell'angolo; nella partita di prova quattro
// soldati da una riva all'altra di ogni fiume ci passano sopra (dentro la
// parte percorribile dei moduli) e arrivano; le ringhiere davanti sono a fette.
// I file del gioco li serve Playwright dal disco (niente server).
//
//   node game/test/browser/modbridge.mjs [cartella delle foto]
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
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errs = [];
// una pagina in un contesto nuovo (niente localStorage della prova prima)
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.route("http://prova.local/**", (route) => {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    try { route.fulfill({ body: readFileSync(join(GAME, p === "/" ? "index.html" : p)), contentType: TYPES[p.slice(p.lastIndexOf("."))] || "application/octet-stream" }); }
    catch { route.fulfill({ status: 404, body: "" }); }
  });
  const page = await ctx.newPage();
  syncInput(page);
  page.on("pageerror", (e) => errs.push(e.message));
  return page;
}
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!ok) fails++; };
const E = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 150) => page.waitForTimeout(ms);
const ISO = 0.62;
let page = null;
// uno stile: la sua casella, un fiume per angolo, la partita; le foto da shot0 + 1
async function round(item, ANGLES, shot0) {
  page = await newPage();
  await page.goto("http://prova.local/index.html?room=editor");
  await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
  await E(() => { const v = window.__editor.view; v.zoomAt(1, 0, 0); v.centre(1500, 1200); });
  const toScreen = ([x, y]) => E(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
  const btn = await E(() => window.__editor.layout().buttons.find((b) => b.key === "insert"));
  await page.mouse.click(btn.x, btn.y); await settle();
  await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
  // il ponte modulare nella scheda Ponti
  const b = await E(() => window.__editor.catalogKeys().indexOf("bridges"));
  let P = await E(() => window.__editor.palette());
  await page.mouse.click((P.tabs[b].x1 + P.tabs[b].x2) / 2, (P.tabs[b].y1 + P.tabs[b].y2) / 2); await settle();
  const cell = await E((item) => { const P = window.__editor.palette(), ed = window.__editor.ed; return P.cells.find((q) => window.__editor.itemKey(ed.cat, q.i) === item) || null; }, item);
  check("la casella " + item, !!cell);
  if (cell) { await page.mouse.click((cell.x1 + cell.x2) / 2, (cell.y1 + cell.y2) / 2); await settle(); }
  // [§9.249] per ognuno dei sei angoli un fiume dritto di traverso al suo ponte
  // (l'angolo del ponte sul terreno, in gradi: dal suo modulo), largo 300, 420
  // o 650: il clic in mezzo deve scegliere quell'angolo
  const STYLES = Object.keys(ANGLES);
  const spots = [[1000, 1100], [3000, 1100], [5000, 1100], [1000, 3800], [3000, 3800], [5000, 3800]];
  const plan = Object.entries(ANGLES).map(([st, a], k) => {
    const r = ((a + 90) * Math.PI) / 180, [cx, cy] = spots[k], h = 650;
    const dx = Math.cos(r) * h, dy = Math.sin(r) * h * ISO;
    return { st, cx, cy, width: [300, 420, 650][k % 3], pts: [[Math.round(cx - dx), Math.round(cy - dy)], [Math.round(cx + dx), Math.round(cy + dy)]] };
  });
  await E((plan) => {
    window.__editor.scene.addFeatures("rivers", plan.map((q) => ({ pts: q.pts, width: q.width })));
    window.__editor.view.zoomAt(1, 0, 0);
  }, plan);
  const pieces = () => E(() => window.__editor.scene.map.instances.filter((e) => /^ponte_m\d/.test(e.object)).map((e) => [e.object, e.x, e.y]));
  const chosen = [];
  for (const q of plan) {
    const before = (await pieces()).length;
    await E(([x, y]) => window.__editor.view.centre(x, y), [q.cx, q.cy]); await settle(200);
    await page.mouse.click(...(await toScreen([q.cx, q.cy]))); await settle(300);
    const got = (await pieces()).slice(before);
    chosen.push([q.st, [...new Set(got.map((p) => p[0].replace(/_[sce]$/, "")))].join(), got.length]);
  }
  check(`${item}: ${plan.length} fiumi, ${plan.length} angoli: ognuno col suo ponte`, chosen.every(([st, got, n]) => got === st && n >= 3), JSON.stringify(chosen));
  const pcs = await pieces();
  for (const [k, q] of plan.entries()) {
    await E(([x, y]) => { window.__editor.ed.pick = null; window.__editor.view.centre(x, y); }, [q.cx, q.cy]); await page.mouse.move(10, 450); await settle(400);
    await page.screenshot({ path: join(SHOTS, "ponte_editor_" + (shot0 + k + 1) + ".png") });
  }
  // la partita: soldati da una riva all'altra del fiume largo, passando dal ponte
  await E(() => {
    const s = window.__editor.scene;
    s.add([{ object: "centro", x: 600, y: 5200, side: "red", scale_x: 1, scale_y: 1, rotation: 0 },
           { object: "centro", x: 5400, y: 600, side: "blue", scale_x: 1, scale_y: 1, rotation: 0 }]);
    localStorage.setItem("535.skirmish", JSON.stringify({ fog: "none", daynight: "day", rain: "off", start: "A" }));
  });
  await E(() => { window.__editor.testMap(); }).catch(() => {});
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 }).catch(() => {});
  const game = await E(([pcs, STYLES]) => {
    const G = window.__game;
    if (!G) return null;
    const w = G.world;
    for (const m of [...w.all("sk_manager")]) w.destroy(m);
    const inside = (x, y, q) => { let ins = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [xa, ya] = q[i], [xb, yb] = q[j]; if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) ins = !ins; } return ins; };
    // da poco prima del piede della rampa d'ingresso a poco dopo quello d'uscita
    const cross = (st) => {
      const P = pcs.filter((p) => p[0].replace(/_[sce]$/, "") === st), S = P.find((p) => p[0].endsWith("_s")), Ee = P.find((p) => p[0].endsWith("_e"));
      const sp = G.mod.modWalk([...w.all(st + "_s")].pop()), ep = G.mod.modWalk([...w.all(st + "_e")].pop()); // (l'ultimo messo: del primo angolo, il ponte largo)
      const a0 = [(sp[0][0] + sp[3][0]) / 2, (sp[0][1] + sp[3][1]) / 2], z0 = [(ep[1][0] + ep[2][0]) / 2, (ep[1][1] + ep[2][1]) / 2];
      const go = [z0[0] - a0[0], z0[1] - a0[1]], l = Math.hypot(...go), u0 = [go[0] / l, go[1] / l];
      const a = [a0[0] - u0[0] * 90, a0[1] - u0[1] * 90], z = [z0[0] + u0[0] * 90, z0[1] + u0[1] * 90];
      const us = [];
      for (let k = 0; k < 4; k++) us.push(w.create("ally_warrior", Math.round(a[0] - u0[1] * (k - 1.5) * 30), Math.round(a[1] + u0[0] * (k - 1.5) * 30)).id);
      return { st, a, z, us, mods: [...w.all(st + "_c")].map((i) => G.mod.modWalk(i)), onBridge: 0, steps: 0, done: false };
    };
    const runs = STYLES.map(cross);
    G.advance(2);
    for (const R of runs) G.commands.issue("ordine", { ids: R.us, x: Math.round(R.z[0]), y: Math.round(R.z[1]), over: false }, w._stepNo + 1, 0);
    for (let s = 0; s < 1500 && runs.some((R) => !R.done); s++) {
      G.advance(1);
      for (const R of runs) {
        if (R.done) continue;
        const units = w.byIds(R.us);
        if (units.some((u) => R.mods.some((q) => inside(u.x, u.y, q)))) R.onBridge++;
        R.steps = s;
        if (units.every((u) => Math.hypot(u.x - R.z[0], u.y - R.z[1]) < 130)) R.done = true;
      }
    }
    const rails = w.number("__fetta");
    return { runs: runs.map((R) => ({ st: R.st, steps: R.steps, onBridge: R.onBridge, done: R.done })), rails };
  }, [pcs, STYLES]).catch((e) => { errs.push(String(e)); return null; });
  check(`${item}: nel gioco i soldati passano i fiumi su tutti i ponti`, game && game.runs.every((R) => R.done && R.onBridge > 20 && R.steps < 1000), JSON.stringify(game));
  check(`${item}: le ringhiere a fette`, game && game.rails > 30);
  // le foto nel gioco: su ogni ponte tre arcieri fermi sul modulo di mezzo (a
  // un terzo, a meta' e a due terzi della larghezza)
  if (game) {
    for (const [k, st] of STYLES.entries()) {
      await E((st) => {
        const G = window.__game, w = G.world, cs = [...w.all(st + "_c")], C = cs[Math.floor(cs.length / 2)], q = G.mod.modWalk(C);
        for (const a of [...w.all("ally_arciere")]) w.destroy(a);
        const at = (f, g) => { const p = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return p(p(q[0], q[1], g), p(q[3], q[2], g), f); };
        const us = [[0.2, 0.3], [0.5, 0.55], [0.85, 0.7]].map(() => w.create("ally_arciere", 0, 0));
        G.advance(3);
        us.forEach((u, j) => { const [x, y] = at(...[[0.2, 0.3], [0.5, 0.55], [0.85, 0.7]][j]); w.setPos(u, Math.round(x), Math.round(y)); Object.assign(u, { action: 0, speed: 0, dirox: u.x, diroy: u.y }); });
        G.advance(1);
        G.cam.x = C.x - G.cam.w / 2 + 60; G.cam.y = C.y - 90 - G.cam.h / 2;
      }, st);
      await settle(500);
      await page.screenshot({ path: join(SHOTS, "ponte_gioco_" + (shot0 + k + 1) + ".png") });
    }
  }
  await page.context().close();
}
// (gli angoli del ponte sul terreno, in gradi, dal modulo: tools/23_ponti.py joins cc)
await round("ponte_m1", { ponte_m1: 136.7, ponte_m1b: 105.7, ponte_m1c: 75.1, ponte_m1d: 43.3, ponte_m1e: 14.5, ponte_m1f: 166.6 }, 0);
await round("ponte_m2", { ponte_m2: 139.4, ponte_m2b: 107.2, ponte_m2c: 74.3, ponte_m2d: 41.9, ponte_m2e: 13.5, ponte_m2f: 164.6 }, 6); // §9.250, §9.251
await round("ponte_m3", { ponte_m3: 136.1, ponte_m3b: 104.4, ponte_m3c: 76.5, ponte_m3d: 44.1, ponte_m3e: 15.2, ponte_m3f: 167.5 }, 12); // §9.252, §9.253
check("nessun errore nella pagina", !errs.length, errs.join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutto bene");
process.exit(fails ? 1 : 0);
