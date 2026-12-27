// [§9.375] Prova nel browser dell'acqua nell'editor: il pennello "Acqua"
// (una pennellata: un lago tutto acqua, via gli alberi sotto, un ponte dove
// passa una strada; il destro lo toglie col suo ponte, Ctrl+Z lo rimette) e
// la polilinea del fiume chiusa sul primo punto (un lago con l'isola; il
// punto della giunta si trascina); la simmetria (due laghi) e la mappa salvata
// e riletta.
// I file del gioco li serve Playwright dal disco (niente server).
//
//   node game/test/browser/edwater.mjs [cartella delle foto]
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const GAME = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = resolve(process.argv[2] || join(GAME, "..", "build", "prova_acqua"));
mkdirSync(SHOTS, { recursive: true });
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".webp": "image/webp",
                ".html": "text/html", ".css": "text/css", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml",
                ".webmanifest": "application/manifest+json", ".map": "application/json" };
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.route("http://prova.local/**", (route) => {
  const p = decodeURIComponent(new URL(route.request().url()).pathname);
  try {
    route.fulfill({ body: readFileSync(join(GAME, p === "/" ? "index.html" : p)), contentType: TYPES[p.slice(p.lastIndexOf("."))] || "application/octet-stream" });
  } catch { route.fulfill({ status: 404, body: "" }); }
});
const page = await ctx.newPage();
// ogni azione letta dall'editor prima della prossima (come meadows.mjs, §9.199)
const reads = () => page.evaluate(() => { const o = window.__editor; return o && o.ready ? o.reads : null; }).catch(() => null);
const read = async (fn) => {
  await fn();
  const n = await reads();
  if (n !== null) await page.waitForFunction((k) => !window.__editor || window.__editor.reads > k, n, { timeout: 15000, polling: 10 }).catch(() => {});
};
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (extra ? "  " + extra : "")); if (!ok) fails++; };
const E = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 120) => page.waitForTimeout(ms);

await page.goto("http://prova.local/index.html?room=editor");
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
await E(() => { const v = window.__editor.view; v.zoomAt(1.7, 0, 0); v.centre(1500, 1200); });
const toScreen = ([x, y]) => E(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const press = async (p, button = "left") => { const [x, y] = await toScreen(p); await read(() => page.mouse.move(x, y)); await read(() => page.mouse.down({ button })); await read(() => page.mouse.up({ button })); };
const button = async (key) => { const b = await E((k) => window.__editor.layout().buttons.find((q) => q.key === k), key); await read(() => page.mouse.move(b.x, b.y)); await read(() => page.mouse.down()); await read(() => page.mouse.up()); await settle(); };
// alberi dove si dipinge, e una strada che passa di li'
await E(() => {
  const s = window.__editor.scene, t = [];
  for (let x = 1100; x <= 1900; x += 160) for (let y = 900; y <= 1300; y += 120) t.push({ object: "albero", x, y, scale_x: 1, scale_y: 1, rotation: 0 });
  s.add(t);
  s.addFeatures("roads", [{ pts: [[1500, 500], [1500, 1900]], width: 90, kind: 2 }]);
});
const wet = (x, y) => E(([x, y]) => { const s = window.__editor.scene; s.blocks(0, 0); const rc = s.world._riverCells; return !!rc && rc.grid[Math.floor(y / rc.C) * rc.gw + Math.floor(x / rc.C)] === 1; }, [x, y]); // (blocks: rifa' le celle dell'acqua)
const count = () => E(() => { const m = window.__editor.scene.map; return { rivers: m.rivers.length, trees: m.instances.filter((e) => e.object === "albero").length, bridges: m.instances.filter((e) => e.object.startsWith("ponte_m")).length }; });

// ---------------------------------------------------------- il pennello
await button("brush");
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 60000 });
const tab = await E(() => window.__editor.brushLayout().tabs.find((q) => q.kind === "water"));
await read(() => page.mouse.move((tab.x1 + tab.x2) / 2, (tab.y1 + tab.y2) / 2)); await read(() => page.mouse.down()); await read(() => page.mouse.up());
check("la scheda Acqua", (await E(() => window.__editor.ed.brush.kind)) === "water");
await E(() => { window.__editor.ed.brush.w = 420; });
await page.screenshot({ path: join(SHOTS, "scheda.png") });
const before = await count();
const [ax, ay] = await toScreen([1200, 1000]), [bx, by] = await toScreen([1800, 1150]);
await read(() => page.mouse.move(ax, ay)); await read(() => page.mouse.down());
for (let k = 1; k <= 12; k++) await read(() => page.mouse.move(ax + ((bx - ax) * k) / 12, ay + ((by - ay) * k) / 12));
await page.screenshot({ path: join(SHOTS, "pennellata.png") });
await read(() => page.mouse.up()); await settle(300);
const L = await E(() => window.__editor.scene.map.rivers[0]);
if (errs.length) console.log(errs.join(" | "));
check("una pennellata: un lago tutto acqua, chiuso", !!L && L.fill === true && L.pts.length >= 6 && L.pts[0].join() === L.pts[L.pts.length - 1].join(), L ? `${L.pts.length} punti, larga ${L.width}` : "");
check("acqua nel lago, asciutto fuori", (await wet(1250, 1030)) && (await wet(1750, 1130)) && !(await wet(1200, 1350)) && !(await wet(1900, 850)));
const after = await count();
check("via gli alberi sommersi, gli altri restano", after.trees < before.trees && after.trees > 0, `${before.trees} -> ${after.trees}`);
check("un ponte dove passa la strada", after.bridges >= 1, `${after.bridges} pezzi`);
await page.screenshot({ path: join(SHOTS, "lago.png") });
// il destro lo toglie, col suo ponte; Ctrl+Z lo rimette
await press([1300, 1030], "right"); await settle();
const gone = await count();
check("il destro toglie il lago e il ponte", gone.rivers === 0 && gone.bridges === 0, JSON.stringify(gone));
await read(() => page.keyboard.press("Control+z")); await settle();
const back = await count();
check("Ctrl+Z li rimette", back.rivers === 1 && back.bridges === after.bridges, JSON.stringify(back));

// -------------------------------------------------------- la polilinea
await E(() => { const e = window.__editor; e.scene.removeFeatures("roads", e.scene.map.roads.slice()); e.scene.removeFeatures("rivers", e.scene.map.rivers.slice()); e.view.centre(1500, 1200); });
await button("line");
await E(() => { const ed = window.__editor.ed; ed.line.kind = "river"; ed.line.w.river = 200; ed.line.we.river = 200; });
const P = [[1000, 1000], [1450, 720], [1950, 900], [1950, 1300], [1400, 1450]];
for (const p of P) { await press(p); await settle(); }
await press([P[0][0] + 6, P[0][1] - 5]); await settle(300);
const ring = await E(() => ({ e: window.__editor.scene.map.rivers[0], drawing: !!window.__editor.ed.drawing }));
check("l'ultimo clic sul primo punto chiude il lago", !!ring.e && !ring.drawing && !ring.e.fill && ring.e.pts.length === 6 && ring.e.pts[5].join() === ring.e.pts[0].join(), JSON.stringify(ring.e && ring.e.pts));
check("l'acqua attorno, l'isola asciutta", (await wet(1000, 1000)) && (await wet(1950, 1100)) && !(await wet(1500, 1080)));
await page.screenshot({ path: join(SHOTS, "isola.png") });
const [gx, gy] = await toScreen(P[0]), [hx, hy] = await toScreen([900, 1100]);
await read(() => page.mouse.move(gx, gy)); await read(() => page.mouse.down());
for (let k = 1; k <= 4; k++) await read(() => page.mouse.move(gx + ((hx - gx) * k) / 4, gy + ((hy - gy) * k) / 4));
await read(() => page.mouse.up()); await settle(300);
const drag = await E(() => window.__editor.scene.map.rivers[0].pts);
check("la giunta si trascina tutta insieme", drag[0].join() === drag[5].join() && Math.abs(drag[0][0] - 900) < 8 && Math.abs(drag[0][1] - 1100) < 8, JSON.stringify([drag[0], drag[5]]));

// ------------------------------- con la simmetria, e la mappa salvata
await E(() => { const e = window.__editor; e.scene.removeFeatures("rivers", e.scene.map.rivers.slice()); });
await button("brush");
await E(() => { const e = window.__editor; e.ed.brush.kind = "water"; e.ed.brush.w = 300; e.ed.sym.brush = "diagonal"; e.view.centre(1500, 1200); });
await settle(200);
const [sx, sy] = await toScreen([1300, 900]);
await read(() => page.mouse.move(sx, sy)); await read(() => page.mouse.down());
for (let k = 1; k <= 5; k++) await read(() => page.mouse.move(sx + k * 25, sy + k * 8));
await read(() => page.mouse.up()); await settle(300);
const two = await E(() => ({ W: window.__editor.scene.map.width, H: window.__editor.scene.map.height, r: window.__editor.scene.map.rivers }));
const mid = (r) => { const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
check("con la simmetria due laghi, uno di fronte all'altro", two.r.length === 2 && two.r.every((r) => r.fill === true)
  && Math.abs(mid(two.r[0])[0] + mid(two.r[1])[0] - two.W) < 30 && Math.abs(mid(two.r[0])[1] + mid(two.r[1])[1] - two.H) < 30, two.r.map((r) => mid(r).map(Math.round).join()).join(" e "));
const again = await E(async () => {
  const ms = await import("/src/mapstore.js"), e = window.__editor, had = JSON.stringify(e.scene.map.rivers);
  const id = await ms.saveMap(JSON.parse(JSON.stringify({ ...e.scene.map, name: "Laghi" }))), m = await ms.loadMap(id);
  await ms.deleteMap(id);
  return { same: JSON.stringify((m.map || m).rivers) === had, n: (m.map || m).rivers.length };
});
check("salvata e riletta: gli stessi laghi", again.same && again.n === 2, JSON.stringify(again));

check("niente errori", errs.length === 0, errs.slice(0, 3).join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutte le prove superate");
process.exit(fails ? 1 : 0);
