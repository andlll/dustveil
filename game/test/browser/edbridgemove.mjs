// [§9.258] Prova nel browser dei ponti modulari nell'editor (richiesta
// dell'autore: "quando inserisco un ponte l'anteprima della posizione e'
// giusta ma la rappresentazione dei pezzi e' sbagliata [...] quando sposto
// il ponte devo vedere l'anteprima di tutto il ponte che si sposta, non solo
// del railing. Quando sto spostando il ponte e sono sopra un fiume il ponte
// deve prendere l'angolo tangente al fiume come quando lo posiziono per la
// prima volta"). Una mappa nuova, due fiumi (ovest-est e nord-sud):
//   inserisci  il fantasma del ponte di legno sul primo fiume (la foto:
//              rampa, moduli, rampa coi loro sprite e le ringhiere); il clic
//   sposta     trascinando un modulo sul secondo fiume il piano dice il
//              ponte intero, rifatto di traverso (un altro angolo); lasciato:
//              un ponte solo, li', scelto; Ctrl+Z lo rimette
//   asciutto   trascinato sulla terra: gli stessi pezzi, spostati
// Le foto: build/prova_montagne/ponte_sposta_*.png. Esce con 1 se qualcosa non va.
//
//   node game/test/browser/edbridgemove.mjs [cartella delle foto]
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
const toScreen = ([x, y]) => E(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const btn = async (k) => E((k) => window.__editor.layout().buttons.find((b) => b.key === k), k);
const line = async (kind, pts) => {
  await E((kind) => { window.__editor.ed.line.kind = kind; window.__editor.ed.lsel = null; }, kind);
  for (const p of pts) await page.mouse.click(...(await toScreen(p)));
  await key("Enter");
  if (await E(() => !!window.__editor.ed.lsel)) await key("Escape");
};
// i ponti della mappa: [{ style, n, x, y }]
const bridges = () => E(async () => {
  const M = await import("./src/modbridge.js");
  return M.bridgeGroups(window.__editor.scene.map.instances).map((g) => {
    const [x, y] = M.bridgeCenter(g);
    return { style: g.style, n: g.pieces.length, x: Math.round(x), y: Math.round(y) };
  });
});
const lb = await btn("line");
await page.mouse.click(lb.x, lb.y); await settle();
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
// due fiumi: uno da ovest a est, uno da nord a sud
await line("river", [[1300, 2200], [2400, 2250], [3300, 2200]]);
await line("river", [[4300, 1100], [4350, 2300], [4300, 3300]]);
// "Inserisci", la casella del ponte di legno
const ib = await btn("insert");
await page.mouse.click(ib.x, ib.y); await settle();
const found = await E(() => {
  const W = window.__editor, ed = W.ed;
  for (let cat = 0; cat < W.catalogKeys().length; cat++) {
    for (let i = 0; i < 400; i++) {
      let k; try { k = W.itemKey(cat, i); } catch { break; }
      if (k === undefined) break;
      ed.cat = cat; ed.pick = { cat, i };
      if (W.pickedItem() && W.pickedItem().styles.some((s) => s.object === "ponte_m1")) return { cat, i };
    }
  }
  ed.pick = null;
  return null;
});
check("la casella del ponte di legno", !!found, JSON.stringify(found));
// il fantasma sul primo fiume: ogni pezzo col suo sprite (la foto)
await page.mouse.move(...(await toScreen([2000, 2230]))); await settle(400);
await page.screenshot({ path: join(SHOTS, "ponte_sposta_1.png") });
await page.mouse.click(...(await toScreen([2000, 2230]))); await settle(300);
let B = await bridges();
check("il ponte sul primo fiume", B.length === 1 && /^m1/.test(B[0].style), JSON.stringify(B));
const b0 = B[0];
// "Sposta": si trascina un modulo del ponte sul secondo fiume
const sb = await btn("select");
await page.mouse.click(sb.x, sb.y); await settle();
const grab = await E(() => {
  const S = window.__editor.scene, l = S.map.instances.filter((e) => /^ponte_m1.*_c$/.test(e.object)), e = l[Math.floor(l.length / 2)], b = S.boundsOf(e);
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
});
const a = await toScreen(grab), to = [grab[0] + (4330 - b0.x), grab[1] + (1700 - b0.y)], z = await toScreen(to);
await page.mouse.move(...a); await page.mouse.down();
for (let k = 1; k <= 8; k++) await page.mouse.move(a[0] + ((z[0] - a[0]) * k) / 8, a[1] + ((z[1] - a[1]) * k) / 8);
await settle(400);
const plan = await E(async () => {
  const M = window.__editor.ed.move, MB = await import("./src/modbridge.js");
  return M && M.plan ? M.plan.map((P) => ({ fresh: P.fresh, n: P.pieces.length, style: MB.styleOf(P.pieces[0].object), objs: [...new Set(P.pieces.map((e) => e.object))] })) : null;
});
check("trascinando sul secondo fiume: il ponte intero, rifatto di traverso", !!plan && plan.length === 1 && plan[0].fresh && plan[0].style !== b0.style && plan[0].objs.length === 3, JSON.stringify({ plan, from: b0.style }));
await page.screenshot({ path: join(SHOTS, "ponte_sposta_2.png") });
await page.mouse.up(); await settle(400);
B = await bridges();
const sel = await E(async () => { const MB = await import("./src/modbridge.js"); return [...window.__editor.ed.sel].map((e) => MB.styleOf(e.object)); });
check("lasciato: un ponte solo, sul secondo fiume, nell'angolo nuovo, scelto", B.length === 1 && Math.abs(B[0].x - 4330) < 200 && B[0].style !== b0.style && sel.length === B[0].n && sel.every((s) => s === B[0].style), JSON.stringify({ B, sel }));
await page.screenshot({ path: join(SHOTS, "ponte_sposta_3.png") });
await key("KeyZ", true);
B = await bridges();
check("Ctrl+Z: di nuovo sul primo fiume", B.length === 1 && B[0].style === b0.style && Math.abs(B[0].x - b0.x) < 2 && Math.abs(B[0].y - b0.y) < 2, JSON.stringify(B));
// sulla terra asciutta: gli stessi pezzi, spostati
await page.mouse.click(...(await toScreen(grab))); await settle(300);
const g2 = [grab[0], grab[1] - 700], z2 = await toScreen(g2), a2 = await toScreen(grab);
await page.mouse.move(...a2); await page.mouse.down();
for (let k = 1; k <= 6; k++) await page.mouse.move(a2[0] + ((z2[0] - a2[0]) * k) / 6, a2[1] + ((z2[1] - a2[1]) * k) / 6);
await settle(300);
const plan2 = await E(() => { const M = window.__editor.ed.move; return M && M.plan ? M.plan.map((P) => ({ fresh: P.fresh, n: P.pieces.length })) : null; });
check("sull'asciutto: il ponte intero, gli stessi pezzi", !!plan2 && plan2.length === 1 && !plan2[0].fresh && plan2[0].n === b0.n, JSON.stringify(plan2));
await page.screenshot({ path: join(SHOTS, "ponte_sposta_4.png") });
await page.mouse.up(); await settle(300);
B = await bridges();
check("lasciato: stesso ponte, 700 px piu' su", B.length === 1 && B[0].style === b0.style && B[0].n === b0.n && Math.abs(B[0].y - (b0.y - 700)) < 3, JSON.stringify(B));
check("nessun errore nella pagina", !errs.length, errs.join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutto bene");
process.exit(fails ? 1 : 0);
