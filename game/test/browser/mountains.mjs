// [§9.214] Prova nel browser dello strumento montagna dell'editor: la
// cresta in tre clic, Invio, la base automatica (Invio senza punti): la
// montagna c'e', gli oggetti sotto sono tolti (l'albero e la miniera), il
// fiume che ci passava sopra gira attorno, un passo solo da annullare; un
// punto troppo vicino si rifiuta; la base disegnata a mano; con la
// simmetria diagonale la gemella specchiata; "Prova mappa": la montagna
// nel gioco, cotta nel suolo e ostacolo per i percorsi.
// I file del gioco li serve Playwright dal disco (niente server); `game/`
// deve avere assets/ e dist/ (tools 05-07, npm run build).
//
//   node game/test/browser/mountains.mjs [cartella delle foto]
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
// sulla mappa: un albero, una miniera, un fiume che attraversa, e un albero lontano
await E(() => {
  const s = window.__editor.scene;
  s.add([{ object: "albero", x: 1150, y: 760, scale_x: 1, scale_y: 1, rotation: 0, sprite: "alb1" },
         { object: "miniera_oro", x: 1300, y: 700, scale_x: 1, scale_y: 1, rotation: 0 },
         { object: "albero", x: 400, y: 1500, scale_x: 1, scale_y: 1, rotation: 0, sprite: "alb2" }]);
  s.addFeatures("rivers", [{ pts: [[200, 750], [2700, 760]], width: 150 }]);
});
const before = await E(() => ({ n: window.__editor.scene.map.instances.length, river: JSON.stringify(window.__editor.scene.map.rivers[0].pts) }));

// lo strumento: il pulsante sotto la polilinea
const btn = await E(() => window.__editor.layout().buttons.find((b) => b.key === "mountain"));
const lineBtn = await E(() => window.__editor.layout().buttons.find((b) => b.key === "line"));
check("il pulsante della montagna sotto la polilinea", btn && lineBtn && btn.y > lineBtn.y && btn.y - lineBtn.y < 80);
await page.mouse.click(btn.x, btn.y); await settle();
check("strumento montagna", (await E(() => window.__editor.ed.tool)) === "mountain");

// passo 1: la cresta; un punto troppo vicino si rifiuta
await clickAt([950, 520]);
await settle(450); // (non un doppio clic: quello finisce la cresta)
await clickAt([965, 525]);
await settle(450);
check("il punto troppo vicino rifiutato", (await E(() => window.__editor.ed.mdraw.crest.length)) === 1);
await clickAt([1200, 440]);
await clickAt([1450, 500]);
check("tre cime", (await E(() => window.__editor.ed.mdraw.crest.length)) === 3, JSON.stringify(await E(() => [window.__editor.ed.mdraw, window.__editor.view.scale, window.__editor.view.x, window.__editor.view.y])));
await page.screenshot({ path: join(SHOTS, "ed_1_cresta.png") });
await page.keyboard.press("Enter"); await settle();
check("passo 2: la base", (await E(() => window.__editor.ed.mdraw && window.__editor.ed.mdraw.step)) === "base");
await page.screenshot({ path: join(SHOTS, "ed_2_base.png") });
await page.keyboard.press("Enter"); await settle(300);
const made = await E(() => {
  const s = window.__editor.scene, m = s.map;
  return { n: m.mountains.length, inst: m.instances.map((e) => e.object), river: m.rivers[0] ? JSON.stringify(m.rivers[0].pts) : null,
           sel: !!window.__editor.ed.msel, mdraw: window.__editor.ed.mdraw };
});
check("la montagna creata (base automatica)", made.n === 1 && !made.mdraw && made.sel);
check("albero e miniera sotto la montagna tolti", !made.inst.includes("miniera_oro") && made.inst.filter((o) => o === "albero").length === 1, made.inst.join(","));
check("il fiume gira attorno", made.river && made.river !== before.river, made.river);
// il fiume nuovo non tocca la montagna
const clear = await E(() => {
  const s = window.__editor.scene, g = s.world.mountains[0], grid = s.mountainGrid([g], 0, true), C = grid.C; // (§9.237: la base)
  const pts = s.map.rivers[0].pts;
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
    for (let q = 0; q <= n; q++) { const x = a[0] + ((b[0] - a[0]) * q) / n, y = a[1] + ((b[1] - a[1]) * q) / n; if (grid.grid[Math.floor(y / C) * grid.gw + Math.floor(x / C)]) return false; }
  }
  return true;
});
check("la linea del fiume fuori dalla base della montagna", clear);
// [§9.237] conta la base, non il disegno: una linea dietro la montagna, sotto
// il disegno ma lontana dalla base, resta dov'e'
const behind = await E(() => {
  const s = window.__editor.scene, g = s.world.mountains[0], full = s.mountainGrid([g], 60), base = s.mountainGrid([g], 60, true), C = full.C;
  const hits = (G, y) => { for (let x = g.bbox[0]; x <= g.bbox[2]; x += 4) if (G.grid[Math.floor(y / C) * G.gw + Math.floor(x / C)]) return true; return false; };
  let y = null;
  for (let yy = Math.ceil(g.bbox[1]); yy < g.bbox[3] && y === null; yy += 4) if (hits(full, yy) && !hits(base, yy)) y = yy;
  if (y === null) return { y };
  const e = { pts: [[g.bbox[0] - 200, y], [g.bbox[2] + 200, y]], width: 40 };
  s.map.rivers.push(e);
  const moved = s.reroute([g]).filter((q) => q.e === e).length;
  s.map.rivers.pop();
  return { y, moved };
});
check("una linea solo sotto il disegno (dietro la montagna) non si sposta", behind.y !== null && behind.moved === 0, JSON.stringify(behind));
await E(() => window.__editor.view.centre(1250, 800)); await settle(400);
await page.screenshot({ path: join(SHOTS, "ed_3_montagna.png") });
// un passo solo da annullare
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(300);
const undone = await E(() => { const m = window.__editor.scene.map; return { n: m.mountains.length, inst: m.instances.length, river: JSON.stringify(m.rivers[0].pts) }; });
check("Ctrl+Z: via la montagna, tornano oggetti e fiume", undone.n === 0 && undone.inst === before.n && undone.river === before.river);
await page.keyboard.down("Control"); await page.keyboard.press("KeyY"); await page.keyboard.up("Control"); await settle(300);
check("Ctrl+Y: di nuovo", (await E(() => window.__editor.scene.map.mountains.length)) === 1);

// i parametri della montagna scelta: "+" dell'altezza
await E(() => { window.__editor.ed.msel = { e: window.__editor.scene.map.mountains[0] }; });
const h0 = await E(() => window.__editor.scene.map.mountains[0].height);
const ML = await E(() => window.__editor.mountainLayout());
// [§9.237] lo slider: un clic sul passo dopo quello dell'altezza
const HS = [80, 120, 160, 200, 260, 320, 400, 480], slAt = (G, n, i) => [G.track[0] + ((G.track[1] - G.track[0]) * i) / (n - 1), G.track[2]];
const hUp = slAt(ML.height, HS.length, Math.min(HS.length - 1, HS.reduce((b, v, k) => (Math.abs(v - h0) < Math.abs(HS[b] - h0) ? k : b), 0) + 1));
await page.mouse.move(...hUp); await settle();
await page.mouse.click(...hUp); await settle(300);
check("+ dell'altezza sulla montagna scelta", (await E(() => window.__editor.scene.map.mountains[0].height)) > h0);

// [§9.215] una cima sola: clic sulla cima (scelta), + la alza; il piede resta
const pk0 = await E(() => { const s = window.__editor.scene, e = s.map.mountains[0], g = s.world.mountains[0]; return { top: g.tops[1], foot: g.feet.filter((_, i) => true), crest: e.crest[1].slice() }; });
await clickAt([pk0.top.x, pk0.top.y]);
check("clic su una cima: scelta", (await E(() => window.__editor.ed.msel && window.__editor.ed.msel.peak)) === 1);
await page.keyboard.press("Equal"); await settle(300);
const pk1 = await E(() => { const s = window.__editor.scene, e = s.map.mountains[0], g = s.world.mountains[0]; return { peaks: e.peaks, top: g.tops[1], crest: e.crest[1].slice(), feet: g.feet }; });
check("+: la cima piu' alta", pk1.peaks && pk1.peaks[1] > 1 && pk1.peaks[0] === 1 && pk1.top.y < pk0.top.y - 20, JSON.stringify([pk1.peaks, pk0.top.y, pk1.top.y]));
const footOf = (g, top) => g.feet.reduce((b, f) => (Math.abs(f[0] - top.x) < Math.abs(b[0] - top.x) ? f : b));
check("il piede della cima non si muove", Math.abs(footOf(pk1, pk1.top)[1] - (pk0.top.y + pk0.top.h)) < 2, JSON.stringify([footOf(pk1, pk1.top), pk0.top]));
const ML2 = await E(() => window.__editor.mountainLayout());
// ([§9.263] senza passi: il punto del 100% della guida (da 0,3 a 2), dove lo slider si aggancia)
await page.mouse.click(ML2.height.track[0] + ((ML2.height.track[1] - ML2.height.track[0]) * (1 - 0.3)) / 1.7, ML2.height.track[2]); await settle(300);
check("- di \"Altezza cima\": torna com'era", (await E(() => window.__editor.scene.map.mountains[0].peaks)) === undefined);
await page.keyboard.press("Escape"); await settle();
check("Esc: di nuovo tutta la montagna", (await E(() => { const m = window.__editor.ed.msel; return !!m && (m.peak === undefined || m.peak === null); })));

// una seconda montagna che tocca la prima: rifiutata
await E(() => { window.__editor.ed.msel = null; });
await clickAt([1500, 560]);
await clickAt([1700, 520]);
await page.keyboard.press("Enter"); await settle(); await page.keyboard.press("Enter"); await settle(300);
check("una montagna che ne tocca un'altra: rifiutata", (await E(() => window.__editor.scene.map.mountains.length)) === 1);
await page.keyboard.press("Escape"); await settle();

// la base disegnata a mano, con la simmetria diagonale: la gemella
await E(() => { window.__editor.ed.sym.mountain = "diagonal"; window.__editor.ed.msel = null; window.__editor.view.centre(1200, 2200); });
await settle(200);
await clickAt([1000, 1900]);
await clickAt([1300, 1850]);
await page.keyboard.press("Enter"); await settle();
for (const p of [[820, 2050], [1100, 1980], [1450, 2000], [1500, 2250], [1150, 2330], [850, 2260]]) await clickAt(p);
await page.screenshot({ path: join(SHOTS, "ed_4_base_a_mano.png") });
await page.keyboard.press("Enter"); await settle(400);
const sym = await E(() => window.__editor.scene.map.mountains.map((m) => ({ base: !!m.base, sym: m.sym || null, mirrored: !!m.mirrored })));
check("base a mano e gemella diagonale", sym.length === 3 && sym[1].base && sym[1].sym === "diagonal" && sym[2].mirrored, JSON.stringify(sym));
const mir = await E(() => {
  const s = window.__editor.scene, W = s.map.width, H = s.map.height, [a, b] = s.world.mountains.slice(1);
  // la base della gemella e' lo specchio dell'altra (punto per punto, a meno dell'ordine)
  const key = (p) => Math.round(p[0]) + "," + Math.round(p[1]);
  const A = new Set(a.base.map((p) => key([W - p[0], H - p[1]])));
  return b.base.filter((p) => A.has(key(p))).length / b.base.length;
});
check("la base della gemella e' lo specchio", mir > 0.99, String(mir));
await page.screenshot({ path: join(SHOTS, "ed_5_simmetria.png") });
// Canc: via la scelta e la gemella
await E(() => { window.__editor.ed.msel = { e: window.__editor.scene.map.mountains[1] }; });
await page.keyboard.press("Delete"); await settle(200);
check("Canc toglie anche la gemella", (await E(() => window.__editor.scene.map.mountains.length)) === 1);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(300);

// [§9.237] Sposta: la montagna (con la gemella) trascinata in blocco; la
// forma resta la stessa (la base automatica e quella a mano), Ctrl+Z la
// rimette
await E(() => { const E2 = window.__editor; E2.ed.tool = "select"; E2.ed.sym.select = "diagonal"; E2.ed.msel = null; E2.view.centre(1200, 2100); });
await settle(200);
// ([§9.329] dove afferrarla: un punto che mountainAt da' a quella montagna,
// il centro della base o, se no, il primo del riquadro, a passi di 20 px.
// Prima 60 px sotto la prima cima: la forma viene da un seme a caso, e per
// circa un seme su 130 la cima e' il punto della cresta e 60 px sotto si e'
// fuori dalla sagoma e dalla base: il trascinamento diventava un riquadro
// di selezione, niente si spostava; la CI lo ha preso una volta.
// [§9.331] E sullo schermo libero: con una montagna scelta in basso c'e' il
// riquadro (da y 634 a 880, a 1600 x 900), e per alcune forme il centro
// della base ci cade sotto; il clic andava al riquadro, la montagna restava
// ferma. Il punto si cerca solo fuori dai riquadri, dalla colonna e dai
// pulsanti dell'editor)
const grabAt = (k) => E((k) => {
  const E2 = window.__editor, s = E2.scene, v = E2.view, L = E2.layout(), g = s.world.mountains[k], e = s.map.mountains[k];
  const inR = (x, y, R) => !!R && x >= R[0] && x <= R[2] && y >= R[1] && y <= R[3];
  const free = (x, y) => {
    const sx = (x - v.x) / v.scale, sy = (y - v.y) / v.scale;
    return sx > 8 && sy > 8 && sx < v.cssW - 8 && sy < v.cssH - 8 && !inR(sx, sy, L.panel) && !inR(sx, sy, L.col)
      && !(L.extra || []).some((R) => inR(sx, sy, R)) && Math.hypot(sx - L.back[0], sy - L.back[1]) > L.back[2] + 4
      && !L.buttons.some((b) => !b.hidden && Math.hypot(sx - b.x, sy - b.y) <= b.r + 4);
  };
  const ok = (x, y) => s.mountainAt(x, y) === e && free(x, y);
  const c = [g.base.reduce((a, p) => a + p[0], 0) / g.base.length, g.base.reduce((a, p) => a + p[1], 0) / g.base.length];
  if (ok(c[0], c[1])) return c;
  for (let y = g.bbox[1]; y <= g.bbox[3]; y += 20) for (let x = g.bbox[0]; x <= g.bbox[2]; x += 20) if (ok(x, y)) return [x, y];
  return null;
}, k);
const mv0 = await E(() => { const s = window.__editor.scene, m = s.map.mountains; return { crest: m.map((e) => e.crest), base: s.world.mountains.map((g) => g.base) }; });
{
  const [ax, ay] = await toScreen(await grabAt(1)), sc = await E(() => window.__editor.view.scale);
  await page.mouse.move(ax, ay); await settle(); await page.mouse.down(); await settle();
  for (let k = 1; k <= 6; k++) { await page.mouse.move(ax + (300 / sc) * k / 6, ay + (150 / sc) * k / 6); await settle(40); }
  await settle(200);
  await page.mouse.up(); await settle(400);
}
const mv1 = await E(() => { const s = window.__editor.scene, m = s.map.mountains; return { crest: m.map((e) => e.crest), base: s.world.mountains.map((g) => g.base), off: m.map((e) => e.off || null) }; });
const shifted = (A, B, dx, dy) => A.length === B.length && A.every((p, k) => Math.abs(B[k][0] - p[0] - dx) < 1.5 && Math.abs(B[k][1] - p[1] - dy) < 1.5);
const [ddx, ddy] = [mv1.crest[1][0][0] - mv0.crest[1][0][0], mv1.crest[1][0][1] - mv0.crest[1][0][1]];
check("Sposta: la montagna trascinata in blocco", Math.abs(ddx - 300) < 8 && Math.abs(ddy - 150) < 8 && shifted(mv0.crest[1], mv1.crest[1], ddx, ddy), JSON.stringify([ddx, ddy, mv1.off]));
check("la gemella a specchio, la prima montagna ferma", shifted(mv0.base[2], mv1.base[2], -ddx, -ddy) && JSON.stringify(mv0.crest[0]) === JSON.stringify(mv1.crest[0]));
check("la forma resta la stessa (la base sposta e basta)", shifted(mv0.base[1], mv1.base[1], ddx, ddy));
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(300);
check("Ctrl+Z: la montagna torna dov'era", (await E(() => JSON.stringify(window.__editor.scene.map.mountains.map((e) => e.crest)))) === JSON.stringify(mv0.crest));
// e la prima, con la base automatica, spostata senza gemella: la base uguale
await E(() => { const E2 = window.__editor; E2.ed.sym.select = "none"; E2.view.centre(1200, 700); });
await settle(200);
const am0 = await E(() => ({ base: window.__editor.scene.world.mountains[0].base }));
let amDown = null;
{
  const g0 = await grabAt(0), [ax, ay] = await toScreen(g0), sc = await E(() => window.__editor.view.scale);
  await page.mouse.move(ax, ay); await settle(); await page.mouse.down(); await settle();
  // ([§9.331] lo stato dell'editor al clic, nel dettaglio della prova: e'
  // cosi' che si e' visto il clic finito sul riquadro in basso)
  amDown = await E((g0) => { const E2 = window.__editor, ed = E2.ed; return { at: g0.map(Math.round), mmove: !!ed.mmove, move: !!ed.move, box: !!ed.box, tool: ed.tool, reads: E2.reads }; }, g0);
  for (let k = 1; k <= 6; k++) { await page.mouse.move(ax - (240 / sc) * k / 6, ay + (40 / sc) * k / 6); await settle(40); }
  await settle(200);
  await page.mouse.up(); await settle(400);
}
const am1 = await E(() => ({ base: window.__editor.scene.world.mountains[0].base, crest: window.__editor.scene.map.mountains[0].crest, off: window.__editor.scene.map.mountains[0].off }));
check("la base automatica spostata e' la stessa", !!am1.off && shifted(am0.base, am1.base, am1.off[0], am1.off[1]), JSON.stringify([am1.off, amDown]));
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(300);
// [§9.239] Sposta: un clic sceglie la montagna, Canc la toglie (con la gemella se la simmetria e' accesa); Ctrl+Z la rimette
{
  await E(() => { const E2 = window.__editor; E2.ed.sym.select = "diagonal"; E2.view.centre(1200, 2100); });
  await settle(200);
  // ([§9.331] dove cliccare: come per i trascinamenti di §9.329, grabAt.
  // Qui era rimasto "60 px sotto la prima cima", fuori dalla sagoma per
  // circa un seme su 110: il clic non sceglieva niente, Canc non toglieva
  // niente e Ctrl+Z annullava un passo di prima; la CI lo ha preso)
  await page.mouse.click(...(await toScreen(await grabAt(1)))); await settle(200);
  const picked = await E(() => window.__editor.ed.mpick === window.__editor.scene.map.mountains[1]);
  await page.keyboard.press("Delete"); await settle(300);
  const n = await E(() => window.__editor.scene.map.mountains.length);
  check("Sposta: clic sceglie la montagna, Canc la toglie con la gemella", picked && n === 1, JSON.stringify([picked, n]));
  await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await settle(300);
  check("Ctrl+Z: tornano tutte e due", (await E(() => window.__editor.scene.map.mountains.length)) === 3);
  await E(() => { window.__editor.ed.sym.select = "none"; });
}

// [§9.237] la pelle: colline (prato) sulla montagna scelta
await E(() => { const E2 = window.__editor; E2.ed.tool = "mountain"; E2.ed.msel = { e: E2.scene.map.mountains[0] }; });
await settle(200);
const SK = (await E(() => window.__editor.mountainLayout())).skins.find((q) => q.skin === "grass");
await page.mouse.click(SK.x, SK.y); await settle(300);
check("la pelle: colline", (await E(() => [window.__editor.scene.map.mountains[0].skin, window.__editor.scene.world.mountains[0].skin].join())) === "grass,grass");
await E(() => window.__editor.view.centre(1250, 800)); await settle(400);
await page.screenshot({ path: join(SHOTS, "ed_6_colline.png") });

// "Prova mappa": le montagne nel gioco (servono le partenze)
await E(() => {
  const s = window.__editor.scene;
  s.add([{ object: "centro", x: 600, y: 3600, side: "red", scale_x: 1, scale_y: 1, rotation: 0 },
         { object: "centro", x: 5400, y: 3600, side: "blue", scale_x: 1, scale_y: 1, rotation: 0 }]);
});
// (senza nebbia di guerra, di giorno: la foto della montagna nel gioco)
await E(() => localStorage.setItem("535.skirmish", JSON.stringify({ fog: "none", daynight: "day", rain: "off", start: "A" })));
await E(() => { window.__editor.testMap(); }).catch(() => {});
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 }).catch(() => {});
const game = await E(() => {
  const G = window.__game;
  if (!G) return null;
  const w = G.world, g = w.mountains && w.mountains[0];
  if (!g) return { n: 0 };
  // il punto in mezzo alla prima montagna: ostacolo per le unita' e i percorsi
  const t = g.tops[0], x = t.x, y = t.y + 40;
  const cell = G.path.gw ? G.path.solid[Math.floor(y / 32) * G.path.gw + Math.floor(x / 32)] : null;
  return { n: w.mountains.length, terrain: !!w.terrainBlocks, shot: w.shotClear(x - 300, y + 10, x + 300, y + 10), solid: cell };
});
check("nel gioco: le montagne, ostacolo e riparo dalle frecce", game && game.n === 3 && game.terrain && game.shot === false, JSON.stringify(game));
check("nel gioco: le colline col prato", (await E(() => window.__game && window.__game.world.mountains[0].skin)) === "grass");
if (game) {
  await E(() => { const G = window.__game, t = G.world.mountains[0].tops[0]; G.cam.x = t.x - G.cam.w / 2; G.cam.y = t.y - 200; });
  await settle(1500);
  await page.screenshot({ path: join(SHOTS, "gioco_montagna.png") });
  // [§9.237] la minimappa con le creste
  await E(() => { const G = window.__game; G.cam.x = 0; G.cam.y = 0; });
  await settle(500);
  await page.screenshot({ path: join(SHOTS, "gioco_minimappa.png") });
}
check("nessun errore nella pagina", !errs.length, errs.join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutto bene");
process.exit(fails ? 1 : 0);
