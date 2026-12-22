// [§9.255] Prova nel browser dei ponti automatici dell'editor (richiesta
// dell'autore: "quando una polilinea del sentiero e della strada attraversa
// un fiume o viceversa deve formarsi un ponte automaticamente. Per il
// sentiero di default metti quello in legno, usa quello in pietra per la
// strada. [...] quando seleziona un ponte nell'editor l'utente deve poterne
// cambiare lo stile"). Una mappa nuova, la polilinea:
//   sentiero   un fiume, poi un sentiero che lo passa: un ponte di legno
//              (ponte_m1...) nella direzione del sentiero, attraverso il fiume
//   strada     una strada che lo passa: uno di pietra (ponte_m2...)
//   gia' c'e'  una seconda strada sullo stesso punto della prima: niente
//              ponte nuovo
//   viceversa  una strada, poi un fiume che la passa: un ponte di pietra;
//              Ctrl+Z toglie insieme fiume e ponte
//   stile      con "Sposta" un clic su un pezzo sceglie tutto il ponte e
//              mostra il riquadro dello stile; un clic sul tondo della
//              pietra: lo stesso ponte di pietra (stesso angolo, stessa
//              lettera), ancora scelto; Ctrl+Z lo rimette di legno
//   [§9.256] seguono: il punto del sentiero trascinato (il ponte va sul nuovo
//              incrocio); il fiume piu' largo e piu' stretto (i ponti piu'
//              lunghi e piu' corti); il sentiero tolto (via il ponte), Ctrl+Z
// Le foto: build/prova_montagne/ponti_auto_*.png. Esce con 1 se qualcosa non va.
//
//   node game/test/browser/editorbridge.mjs [cartella delle foto]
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
const page = await newPage();
const E = (fn, arg) => page.evaluate(fn, arg);
const settle = (ms = 200) => page.waitForTimeout(ms);
const key = async (k, ctrl = false) => { if (ctrl) await page.keyboard.down("Control"); await page.keyboard.press(k); if (ctrl) await page.keyboard.up("Control"); await settle(); };
await page.goto("http://prova.local/index.html?room=editor");
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
await E(() => { const E = window.__editor; for (const k of Object.keys(E.ed.sym)) E.ed.sym[k] = "none"; E.view.zoomAt(3.2, 0, 0); E.view.centre(3000, 2250); });
console.log("vista", JSON.stringify(await E(() => { const v = window.__editor.view; return [v.x, v.y, v.scale]; })));
const toScreen = ([x, y]) => E(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const btn = async (k) => E((k) => window.__editor.layout().buttons.find((b) => b.key === k), k);
const lineCount = () => E(() => { const m = window.__editor.scene.map; return (m.rivers || []).length + (m.roads || []).length; });
const line = async (kind, pts) => {
  const n0 = await lineCount();
  await E((kind) => { window.__editor.ed.line.kind = kind; window.__editor.ed.lsel = null; }, kind);
  // ([§9.332] lo stato dell'editor dopo ogni clic, detto solo se la linea
  // non nasce: in CI e' successo di nuovo, a tutte le linee dopo il primo
  // fiume, senza che si riproducesse in locale)
  const seen = [];
  for (const p of pts) {
    const at = await toScreen(p);
    await page.mouse.click(...at);
    seen.push(await E((at) => { const E2 = window.__editor, ed = E2.ed, I = E2.input, L = E2.layout();
      const inR = (R) => !!R && at[0] >= R[0] && at[0] <= R[2] && at[1] >= R[1] && at[1] <= R[3];
      return { at: at.map(Math.round), xy: [Math.round(I.x), Math.round(I.y)], inside: I.inside, pts: ed.drawing ? ed.drawing.pts.length : null,
               panel: inR(L.panel), col: inR(L.col), extra: (L.extra || []).some(inR), lsel: !!ed.lsel, ldrag: !!ed.ldrag, hover: ed.hover && ed.hover.key,
               busy: [ed.loading && "loading", ed.dom && "dom", ed.settings && "settings", ed.confirm && "confirm", ed.open && "open", ed.stroke && "stroke", ed.erasing && "erasing", ed.pdrag && "pdrag"].filter(Boolean),
               reads: E2.reads }; }, at));
  }
  await key("Enter");
  // (se la linea non c'e' lo si dice qui: i ponti mancanti dopo sarebbero solo la conseguenza)
  if ((await lineCount()) === n0) console.log("     (linea " + kind + " non creata: " + JSON.stringify(await E(() => { const ed = window.__editor.ed; return { tool: ed.tool, drawing: ed.drawing && ed.drawing.pts.length, lsel: !!ed.lsel, catalog: window.__editor.catalog() }; })) + " dopo i clic: " + JSON.stringify(seen) + ")");
  if (await E(() => !!window.__editor.ed.lsel)) await key("Escape"); // (la linea finita resta scelta: Esc la lascia)
  if (process.env.DEBUG) console.log("dopo", kind, JSON.stringify(await E(() => { const m = window.__editor.scene.map, ed = window.__editor.ed; return { rivers: m.rivers.map((r) => r.pts.length), roads: m.roads.map((r) => [r.kind, r.pts.length]), drawing: ed.drawing && ed.drawing.pts.length, lsel: !!ed.lsel, br: m.instances.filter((e) => /^ponte_m/.test(e.object)).length }; })));
};
// i ponti della mappa (i gruppi di pezzi, modbridge.js): [{ style, n, x, y }]
const bridges = () => E(async () => {
  const M = await import("./src/modbridge.js");
  return M.bridgeGroups(window.__editor.scene.map.instances).map((g) => {
    const [x, y] = M.bridgeCenter(g);
    return { style: g.style, n: g.pieces.length, x: Math.round(x), y: Math.round(y) };
  });
});
const b = await btn("line");
await page.mouse.click(b.x, b.y); await settle();
// (la polilinea carica la tavolozza, per gli sprite dei ponti: in CI, con la
// grafica emulata, mentre carica la pagina e' ferma e i clic si perdevano)
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
// il fiume, da ovest a est; il sentiero lo passa da nord a sud
await line("river", [[1300, 2200], [2400, 2250], [3500, 2200]]);
await line("road2", [[2000, 1300], [2060, 2650]]);
let B = await bridges();
check("sentiero sul fiume: un ponte di legno", B.length === 1 && /^m1/.test(B[0].style) && B[0].n >= 3, JSON.stringify(B));
await line("road1", [[2900, 1300], [2850, 2650]]);
B = await bridges();
check("strada sul fiume: un ponte di pietra", B.length === 2 && B.some((q) => /^m2/.test(q.style)), JSON.stringify(B));
await line("road1", [[2700, 1500], [2960, 2550]]); // (lontano dai punti della prima: un clic li' la sceglierebbe)
check("dove c'e' gia' un ponte niente ponte nuovo", (await bridges()).length === 2 && (await E(() => window.__editor.scene.map.roads.length)) === 3);
// viceversa: una strada, poi il fiume che la passa
await line("road1", [[4300, 1150], [4250, 2650]]);
await line("river", [[3800, 1700], [4800, 1750]]);
B = await bridges();
const vice = B.find((q) => /^m2/.test(q.style) && Math.abs(q.x - 4280) < 400);
check("fiume su una strada: un ponte di pietra", B.length === 3 && !!vice, JSON.stringify(B));
await settle(400);
await page.screenshot({ path: join(SHOTS, "ponti_auto_1.png") });
await key("KeyZ", true);
check("Ctrl+Z: via insieme fiume e ponte", (await bridges()).length === 2 && (await E(() => window.__editor.scene.map.rivers.length)) === 1);
// lo stile: con Sposta un clic sul ponte del sentiero
const s0 = await btn("select");
await page.mouse.click(s0.x, s0.y); await settle();
const wood = await E(() => {
  const S = window.__editor.scene, l = S.map.instances.filter((e) => /^ponte_m1.*_c$/.test(e.object));
  const e = l[Math.floor(l.length / 2)];
  return { x: e.x, y: e.y, style: e.object.replace(/^ponte_/, "").replace(/_[sce]$/, ""), n: S.map.instances.filter((q) => q.object.startsWith("ponte_m1")).length };
});
// (il mezzo del piano del modulo: dal suo angolo davanti a sinistra, un po' indietro)
const pick = await E((w) => { const m = window.__editor.scene.map.instances.find((e) => e.x === w.x && e.y === w.y); const b = window.__editor.scene.boundsOf(m); return b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [w.x, w.y - 30]; }, wood);
await page.mouse.click(...(await toScreen(pick))); await settle(300);
const sel = await E(() => window.__editor.ed.sel.size);
const BL = await E(() => window.__editor.bridgeLayout());
check("un clic sceglie tutto il ponte e mostra lo stile", sel === wood.n && !!BL, JSON.stringify({ sel, n: wood.n, box: !!BL }));
await page.screenshot({ path: join(SHOTS, "ponti_auto_2.png") });
if (BL) {
  const stone = BL.opts.find((q) => q.item === "ponte_m2");
  await page.mouse.click(stone.x, stone.y); await settle(300);
  B = await bridges();
  const want = "m2" + wood.style.slice(2);
  const sel2 = await E(() => [...window.__editor.ed.sel].map((e) => e.object.replace(/^ponte_/, "").replace(/_[sce]$/, "")));
  check("pietra: lo stesso ponte allo stesso angolo, ancora scelto", !B.some((q) => q.style === wood.style) && B.some((q) => q.style === want) && sel2.length > 0 && sel2.every((st) => st === want), JSON.stringify({ B, want, sel2 }));
  await page.screenshot({ path: join(SHOTS, "ponti_auto_3.png") });
  await key("KeyZ", true);
  check("Ctrl+Z: di nuovo di legno", (await bridges()).some((q) => q.style === wood.style));
}
// [§9.256] i ponti seguono le linee: con la polilinea il punto in fondo
// del sentiero trascinato di 400 px a est (il ponte di legno va sul nuovo
// incrocio); il fiume largo 600 (§9.263; ponti piu' lunghi) e poi 60 (piu' corti);
// il sentiero tolto con Canc (via il suo ponte), Ctrl+Z (tornano)
const lb = await btn("line");
await page.mouse.click(lb.x, lb.y); await settle();
const woodOf = async () => (await bridges()).find((q) => /^m1/.test(q.style));
const w0 = await woodOf();
const drag = async ([x0, y0], [x1, y1]) => {
  const a = await toScreen([x0, y0]), z = await toScreen([x1, y1]);
  await page.mouse.move(...a); await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(a[0] + ((z[0] - a[0]) * k) / 6, a[1] + ((z[1] - a[1]) * k) / 6);
  await page.mouse.up(); await settle(300);
};
await drag([2060, 2650], [2460, 2650]);
const w1 = await woodOf();
check("il sentiero spostato: il suo ponte lo segue", !!w0 && !!w1 && w1.x - w0.x > 150 && (await bridges()).filter((q) => /^m1/.test(q.style)).length === 1, JSON.stringify({ w0, w1 }));
if (await E(() => !!window.__editor.ed.lsel)) await key("Escape");
await page.mouse.click(...(await toScreen([2400, 2250]))); await settle();
const LL = await E(() => window.__editor.lineLayout());
const slAt = (G, n, i) => [G.track[0] + ((G.track[1] - G.track[0]) * i) / (n - 1), G.track[2]];
const slTo = (G, min, max, v) => [G.track[0] + ((G.track[1] - G.track[0]) * (v - min)) / (max - min), G.track[2]]; // §9.263: senza passi
const sizes = async () => Object.fromEntries((await bridges()).filter((q) => Math.abs(q.y - 2220) < 200 && q.x < 3600).map((q) => [q.style.slice(0, 2), q.n]));
const n0 = await sizes();
await page.mouse.click(...slAt(LL.width, 9, 8)); await settle(300); // ([§9.263] in fondo: 600, il massimo dei fiumi)
const n1 = await sizes();
check("il fiume piu' largo (fino a 600): i ponti piu' lunghi", (await E(() => window.__editor.scene.map.rivers[0].width)) === 600 && n1.m1 > n0.m1 && n1.m2 > n0.m2, JSON.stringify({ n0, n1 }));
await page.screenshot({ path: join(SHOTS, "ponti_auto_4.png") });
await page.mouse.click(...slTo(LL.width, 40, 600, 60)); await settle(300);
const n2 = await sizes();
check("piu' stretto: i ponti piu' corti", Math.abs((await E(() => window.__editor.scene.map.rivers[0].width)) - 60) <= 6 && n2.m1 < n1.m1 && n2.m2 < n1.m2, JSON.stringify({ n1, n2 }));
await key("Escape");
await page.mouse.click(...(await toScreen([2000, 1300]))); await settle();
await key("Delete");
check("il sentiero tolto: via il suo ponte", !(await bridges()).some((q) => /^m1/.test(q.style)) && (await E(() => window.__editor.scene.map.roads.length)) === 3);
await key("KeyZ", true);
check("Ctrl+Z: tornano sentiero e ponte", (await bridges()).some((q) => /^m1/.test(q.style)) && (await E(() => window.__editor.scene.map.roads.length)) === 4);
check("nessun errore nella pagina", !errs.length, errs.join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutto bene");
process.exit(fails ? 1 : 0);
