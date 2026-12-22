// [§9.216] Prova nel browser delle chiazze d'erba del pennello: la scheda
// "Erba", le densita' delle particelle (piu' papaveri), una pennellata: la
// chiazza con le sue particelle; niente erba sull'acqua di un fiume; il
// destro la cancella, Ctrl+Z la rimette; una montagna sopra: l'erba
// rinasce solo fuori; [§9.217] un fiume sopra una macchia di "Natura" la
// taglia; "Prova mappa": l'erba nel gioco, la macchia tagliata.
// I file del gioco li serve Playwright dal disco (niente server).
//
//   node game/test/browser/meadows.mjs [cartella delle foto]
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const GAME = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHOTS = resolve(process.argv[2] || join(GAME, "..", "build", "prova_montagne"));
mkdirSync(SHOTS, { recursive: true });
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".webp": "image/webp",
                ".html": "text/html", ".css": "text/css", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml",
                ".webmanifest": "application/manifest+json", ".map": "application/json" };
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const W = 1600, H = 900;
const ctx = await browser.newContext({ viewport: { width: W, height: H } });
await ctx.route("http://prova.local/**", (route) => {
  const p = decodeURIComponent(new URL(route.request().url()).pathname);
  try {
    route.fulfill({ body: readFileSync(join(GAME, p === "/" ? "index.html" : p)), contentType: TYPES[p.slice(p.lastIndexOf("."))] || "application/octet-stream" });
  } catch { route.fulfill({ status: 404, body: "" }); }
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
const settle = (ms = 120) => page.waitForTimeout(ms);

await page.goto("http://prova.local/index.html?room=editor");
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
// la vista: in alto a sinistra della mappa vuota, zoom 1
await E(() => { const v = window.__editor.view; v.zoomAt(1, 0, 0); v.centre(1200, 700); });
const toScreen = ([x, y]) => E(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const clickAt = async (p, button = "left") => { const [sx, sy] = await toScreen(p); await page.mouse.click(sx, sy, { button }); await settle(); };
// un fiume in mezzo alla zona che si dipinge
await E(() => window.__editor.scene.addFeatures("rivers", [{ pts: [[400, 1100], [2400, 1100]], width: 150 }]));
const B = await E(() => window.__editor.brushLayout());
const brush = await E(() => window.__editor.layout().buttons.find((b) => b.key === "brush"));
await page.mouse.click(brush.x, brush.y); await settle();
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 60000 });
const tab = B.tabs.find((q) => q.kind === "grass");
await page.mouse.click((tab.x1 + tab.x2) / 2, (tab.y1 + tab.y2) / 2); await settle();
check("la scheda Erba", (await E(() => window.__editor.ed.brush.kind)) === "grass");
const ML = await E(() => window.__editor.meadowLayout());
const poppy = ML.groups.find((g) => g.key === "poppy");
// ([§9.276] il mini slider: un clic sulla guida a un terzo, 4 papaveri;
// trascinando, i valori fra un passo e l'altro di prima)
const [px0, px1, pcy] = poppy.track, at = (v) => px0 + ((px1 - px0) * v) / 12;
await page.mouse.move(at(2.7), pcy); await page.mouse.down(); await settle(60);
for (const v of [3.5, 5, 6.2]) { await page.mouse.move(at(v), pcy); await settle(60); }
const dragged = await E(() => window.__editor.ed.brush.mix.poppy);
await page.mouse.up(); await settle();
check("i papaveri trascinando: fluido, al decimo", dragged > 5.5 && dragged < 7 && Math.round(dragged * 10) === dragged * 10 && ![6, 8].includes(dragged), String(dragged));
await page.mouse.click(at(4), pcy); await settle();
const poppyV = await E(() => window.__editor.ed.brush.mix.poppy);
check("piu' papaveri (un clic sulla guida)", Math.abs(poppyV - 4) <= 0.2, String(poppyV));
// [§9.218] le icone: i ciuffi ondeggiano (due foto del riquadro diverse), il nome col puntatore sopra
await page.mouse.move((poppy.tip[0] + poppy.tip[2]) / 2, (poppy.tip[1] + poppy.tip[3]) / 2); await settle(200);
check("il nome della particella col puntatore sopra", (await E(() => window.__editor.ed.mixTip)) === "poppy");
const clip = { x: ML.box[0], y: ML.box[1], width: ML.box[2] - ML.box[0], height: ML.box[3] - ML.box[1] };
const shot1 = await page.screenshot({ clip });
await page.screenshot({ path: join(SHOTS, "erba_icone.png"), clip: { x: clip.x - 10, y: clip.y - 40, width: clip.width + 20, height: clip.height + 50 } });
await settle(500);
const shot2 = await page.screenshot({ clip });
check("i ciuffi ondeggiano", !shot1.equals(shot2));
// una pennellata attraverso il fiume (la vista: la zona in alto, lontana dai riquadri)
await E(() => window.__editor.view.centre(1250, 1350)); await settle(200);
const [ax, ay] = await toScreen([900, 1050]), [bx, by] = await toScreen([1600, 1150]);
await page.mouse.move(ax, ay); await page.mouse.down();
for (let k = 1; k <= 12; k++) { await page.mouse.move(ax + ((bx - ax) * k) / 12, ay + ((by - ay) * k) / 12); await settle(40); }
await page.mouse.up(); await settle(400);
const made = await E(() => {
  const s = window.__editor.scene, m = s.map.meadows, rows = [...(s.meadowRows || new Map()).values()].flatMap((v) => v.rows);
  const parts = rows.flatMap((r) => r.parts);
  const wet = parts.filter((q) => Math.abs(q.y - 1100) < 30 && q.x > 950 && q.x < 1550).length;
  return { n: m.length, mix: m[0] && m[0].mix, parts: parts.length, wet };
});
check("la chiazza con le sue particelle", made.n === 1 && made.mix.poppy === poppyV && made.mix.dark === 2 && made.parts > 200, JSON.stringify(made));
check("niente erba sull'acqua", made.wet === 0, String(made.wet));
await page.screenshot({ path: join(SHOTS, "erba_1.png") });
// il destro cancella, Ctrl+Z la rimette
const [cx, cy] = await toScreen([1250, 1100]);
await page.mouse.move(cx, cy); await page.mouse.down({ button: "right" }); await settle(150); await page.mouse.up({ button: "right" }); await settle(300);
check("il destro la cancella", (await E(() => window.__editor.scene.map.meadows.length)) === 0);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(300);
check("Ctrl+Z la rimette", (await E(() => window.__editor.scene.map.meadows.length)) === 1);
// una montagna sopra: l'erba rinasce solo fuori dalla sagoma
const under = await E(() => {
  const s = window.__editor.scene;
  s.addFeatures("mountains", [{ crest: [[1150, 800], [1350, 780]], height: 200, width: 320, seed: 3 }]);
  const g = s.world.mountains[0], grid = s.mountainGrid([g]), C = grid.C;
  const parts = [...s.meadowRows.values()].flatMap((v) => v.rows).flatMap((r) => r.parts);
  return { parts: parts.length, inside: parts.filter((q) => grid.grid[Math.floor(q.y / C) * grid.gw + Math.floor(q.x / C)]).length };
});
check("sotto la montagna niente erba", under.parts > 0 && under.inside === 0, JSON.stringify(under));
// [§9.217] una macchia di "Natura" e un fiume nuovo che ci passa sopra: il
// fiume la taglia (niente particelle sull'acqua), Ctrl+Z la rimette intera
const cut = await E(() => {
  const s = window.__editor.scene, e = { object: "burst_erba1", x: 3000, y: 3000, scale_x: 1, scale_y: 1, rotation: 0 };
  s.add([e]);
  const i = s.instOf(e), n = () => i.grass_rows.reduce((t, r) => t + r.parts.length, 0);
  const wet = () => i.grass_rows.flatMap((r) => r.parts).filter((q) => Math.abs(q.y - 3000) < 30 && q.x > 2600 && q.x < 3400).length;
  const before = n();
  s.addFeatures("rivers", [{ pts: [[2000, 3000], [4000, 3000]], width: 150 }]);
  const after = n(), wetAfter = wet();
  s.undo();
  return { before, after, wetAfter, back: n() };
});
check("il fiume taglia la macchia di Natura", cut.after < cut.before && cut.after > cut.before * 0.6 && cut.wetAfter === 0, JSON.stringify(cut));
check("Ctrl+Z: la macchia di nuovo intera", cut.back === cut.before, JSON.stringify(cut));
await E(() => { const s = window.__editor.scene; s.addFeatures("rivers", [{ pts: [[2000, 3000], [4000, 3000]], width: 150 }]); });

// [§9.223] le particelle dai disegni di "Natura": foglie, fiori rosa, foglioline
await E(() => { const b = window.__editor.ed.brush; b.kind = "grass"; for (const k of Object.keys(b.mix)) b.mix[k] = 0; b.mix.leaves = 2; b.mix.pink = 2; b.mix.clover = 8; window.__editor.view.centre(1500, 2600); }); // (§9.276: le densita', non i passi)
await settle(200);
const [lx, ly] = await toScreen([1200, 2350]);
await page.mouse.move(lx, ly); await page.mouse.down();
for (let k = 1; k <= 10; k++) { await page.mouse.move(lx + k * 50, ly + k * 6); await settle(40); }
await page.mouse.up(); await settle(400);
const natura = await E(() => {
  const s = window.__editor.scene, m = s.map.meadows[s.map.meadows.length - 1];
  // ([§9.224] cotte nel suolo: sprite a terra, non particelle)
  const v = s.meadowRows.get(m), parts = v.rows.flatMap((r) => r.parts).length, by = {};
  for (const f of v.flat) by[f.name.replace(/[0-9]$/, "")] = (by[f.name.replace(/[0-9]$/, "")] || 0) + 1;
  const inGround = (s.world.meadowFlat || []).length;
  return { mix: m.mix, by, parts, inGround, tex: ["erba1", "fiori1", "fogliolina1", "fogliolina6"].every((n) => !!window.__editor.scene.assets.frame(n, 0)) };
});
check("foglie, fiori rosa, foglioline", natura.mix.leaves === 2 && natura.mix.pink === 2 && natura.mix.clover === 8 && natura.by.erba > 0 && natura.by.fiori > 0 && natura.by.fogliolina > 0 && natura.tex, JSON.stringify(natura));
check("cotte nel suolo, non particelle", natura.parts === 0 && natura.inGround >= natura.by.erba + natura.by.fiori + natura.by.fogliolina, JSON.stringify(natura));
await E(() => { window.__editor.view.zoomAt(1, 800, 450); window.__editor.view.centre(1450, 2400); }); await settle(600);
await page.screenshot({ path: join(SHOTS, "bouquet_natura.png") });

// [§9.219] la scheda Sabbia: una pennellata, una macchia di sabbia (la sua texture caricata)
const sandTab = (await E(() => window.__editor.brushLayout())).tabs.find((q) => q.kind === "sabbia");
await E(() => window.__editor.view.centre(4500, 1500)); await settle(200);
await page.mouse.click((sandTab.x1 + sandTab.x2) / 2, (sandTab.y1 + sandTab.y2) / 2); await settle();
const [sx, sy] = await toScreen([4300, 1250]);
await page.mouse.move(sx, sy); await page.mouse.down();
for (let k = 1; k <= 10; k++) { await page.mouse.move(sx + k * 30, sy + k * 4); await settle(40); }
await page.mouse.up(); await settle(400);
const sand = await E(() => ({ bg: (window.__editor.scene.map.patches || []).map((p) => p.bg), tex: !!window.__editor.scene.assets.bg.get("sabbia") }));
check("una macchia di sabbia", sand.bg.includes("sabbia") && sand.tex, JSON.stringify(sand));
await page.screenshot({ path: join(SHOTS, "sabbia.png") });

// [§9.318] il riquadro delle particelle si chiude e si riapre con un clic
// sulla riga del titolo: chiuso resta solo quella, gli slider spariscono e
// il clic li' non dipinge; riaperto torna com'era
{
  await page.mouse.click((tab.x1 + tab.x2) / 2, (tab.y1 + tab.y2) / 2); await settle();
  const open0 = await E(() => window.__editor.meadowLayout());
  check("[§9.318] aperto di partenza", open0.open && open0.groups.length > 0, JSON.stringify(open0.box));
  await page.screenshot({ path: join(SHOTS, "erba_aperto.png") });
  const n0 = await E(() => (window.__editor.scene.map.meadows || []).length);
  const hx = (open0.head[0] + open0.head[2]) / 2, hy = (open0.head[1] + open0.head[3]) / 2;
  await page.mouse.click(hx, hy); await settle();
  const shut = await E(() => window.__editor.meadowLayout());
  check("[§9.318] chiuso col clic sul titolo", !shut.open && !shut.groups.length && shut.box[3] === open0.box[3] && shut.box[1] > open0.box[1] + 100,
        JSON.stringify(shut.box));
  check("[§9.318] il clic non ha dipinto", (await E(() => (window.__editor.scene.map.meadows || []).length)) === n0);
  await page.screenshot({ path: join(SHOTS, "erba_chiuso.png") });
  // chiuso resta chiuso cambiando scheda e tornando
  const fog = B.tabs.find((q) => q.kind !== "grass");
  await page.mouse.click((fog.x1 + fog.x2) / 2, (fog.y1 + fog.y2) / 2); await settle();
  await page.mouse.click((tab.x1 + tab.x2) / 2, (tab.y1 + tab.y2) / 2); await settle();
  const back = await E(() => window.__editor.meadowLayout());
  check("[§9.318] resta chiuso tornando sulla scheda", !back.open);
  await page.mouse.click((back.head[0] + back.head[2]) / 2, (back.head[1] + back.head[3]) / 2); await settle();
  const again = await E(() => window.__editor.meadowLayout());
  check("[§9.318] riaperto col clic", again.open && JSON.stringify(again.box) === JSON.stringify(open0.box));
}

// "Prova mappa": l'erba nel gioco
await E(() => {
  const s = window.__editor.scene;
  s.add([{ object: "centro", x: 600, y: 3600, side: "red", scale_x: 1, scale_y: 1, rotation: 0 },
         { object: "centro", x: 5400, y: 3600, side: "blue", scale_x: 1, scale_y: 1, rotation: 0 }]);
  localStorage.setItem("535.skirmish", JSON.stringify({ fog: "none", daynight: "day", rain: "off", start: "A" }));
});
await E(() => { window.__editor.testMap(); }).catch(() => {});
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 }).catch(() => {});
const game = await E(() => {
  const G = window.__game;
  if (!G) return null;
  const rows = (G.world.meadowRows || []).flat();
  const burst = G.world.instances.find((i) => i.object === "burst_erba1");
  const wet = burst ? burst.grass_rows.flatMap((r) => r.parts).filter((q) => Math.abs(q.y - 3000) < 30 && q.x > 2600 && q.x < 3400).length : -1;
  return { patches: (G.world.meadowRows || []).length, parts: rows.reduce((n, r) => n + r.parts.length, 0), burstWet: wet, flat: (G.world.meadowFlat || []).length };
});
check("nel gioco: l'erba", game && game.patches === 2 && game.parts > 200, JSON.stringify(game)); // (§9.223: e il bouquet di foglie e fiori)
check("nel gioco: foglie e fiori cotti nel suolo", game && game.flat > 300, JSON.stringify(game)); // §9.224
check("nel gioco: la macchia di Natura tagliata dal fiume", game && game.burstWet === 0, JSON.stringify(game));
if (game) {
  await E(() => { const G = window.__game; G.cam.x = 1250 - G.cam.w / 2; G.cam.y = 1100 - G.cam.h / 2; });
  await settle(1500);
  await page.screenshot({ path: join(SHOTS, "erba_gioco.png") });
}
check("nessun errore nella pagina", !errs.length, errs.join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutto bene");
process.exit(fails ? 1 : 0);
