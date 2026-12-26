// [§9.180] Prova nel browser dell'editor di mappe (lo scheletro): dal menu,
// "Single player" -> "Map editor" apre ?room=editor; la mappa vuota e la
// colonna si disegnano senza errori; un clic su uno strumento lo sceglie, i
// tasti 1-4 anche; la rotella fa lo zoom tenendo fermo il punto sotto il
// puntatore; il tasto centrale trascina la vista; [§9.181] "Apri mappa"
// carica Padania col motore del gioco, e da lontano la si vede tutta;
// [§9.182] solo le schermaglie come modelli; Inserisci mette una miniera,
// annulla e ripeti; [§9.183] gli stili col tasto S; [§9.184] impostazioni,
// simmetria, salva e apri (browser e file), elimina; [§9.185] il pennello
// (bosco, gomma, selciato) e la copertina; [§9.187] la polilinea, "salvare
// le modifiche?"; [§9.188] i file collegati ("Salva con nome" finta), "Prova
// mappa" e ritorno; Sposta la sceglie, la trascina, Canc la toglie; uscendo
// con la mappa cambiata si chiede conferma; Esc torna al menu.
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/editor.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const W = 1600, H = 900;
const page = await browser.newPage({ viewport: { width: W, height: H } });
// [§9.188] le finestre "Salva con nome" e "Apri" di File System Access, finte
// (quelle vere sono del sistema): un file in memoria per nome; mode "ok",
// "deny" (come nell'iframe di un portale: si scarica), "abort" (annullata)
await page.addInitScript(() => {
  window.__fs = { mode: "ok", files: {}, writes: 0, openName: null };
  const handle = (name) => ({
    kind: "file", name, queryPermission: async () => "granted", requestPermission: async () => "granted",
    createWritable: async () => { const parts = []; return { write: async (d) => { parts.push(d); }, close: async () => { window.__fs.files[name] = new Blob(parts); window.__fs.writes++; } }; },
    getFile: async () => new File([window.__fs.files[name] || new Blob([])], name),
  });
  const fail = () => {
    if (window.__fs.mode === "deny") throw new DOMException("Cross origin sub frames aren't allowed to show a file picker.", "SecurityError");
    if (window.__fs.mode === "abort") throw new DOMException("The user aborted a request.", "AbortError");
  };
  window.showSaveFilePicker = async ({ suggestedName }) => { fail(); return handle(suggestedName); };
  window.showOpenFilePicker = async () => { fail(); return [handle(window.__fs.openName)]; };
});
// [§9.199] In CI (grafica emulata, pochi core) un fotogramma puo' durare
// centinaia di ms: due clic o un clic e un tasto potevano finire nello
// stesso passo e contare come uno. Dopo ogni azione del mouse e della
// tastiera si aspetta che la pagina abbia letto l'input (reads) almeno una
// volta in piu' (window.__editor o window.__game; senza, niente attesa).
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
};
syncInput(page);
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const logs = []; page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(m.text()); });
const click = async (x, y, button = "left") => {
  await page.mouse.move(x, y); await page.waitForTimeout(150);
  await page.mouse.down({ button }); await page.waitForTimeout(80); await page.mouse.up({ button }); await page.waitForTimeout(150);
};
const res = {};
// [§9.237] il punto della guida di uno slider al passo i (di n)
const slAt = (G, n, i) => [G.track[0] + ((G.track[1] - G.track[0]) * i) / (n - 1), G.track[2]];
// [§9.263] gli slider senza passi: il punto della guida del valore v (fra min e max)
const slTo = (G, min, max, v) => [G.track[0] + ((G.track[1] - G.track[0]) * (v - min)) / (max - min), G.track[2]];
// [§9.188] il pannello "Salva mappa": Salva ([§9.311] su file, e la copia
// nel browser: niente piu' scelta del posto)
const saveIn = async () => {
  await page.waitForSelector('.net-panel [data-net="save"]');
  await page.locator('.net-panel [data-net="save"]').click();
};
let ok = true;
// le schede di "Inserisci" (editmap.js CATALOG; §9.193: unita' ed edifici dopo le partenze)
const TAB = { start: 0, units: 1, buildings: 2, resources: 3, trees: 4, bridges: 5, city: 6 }; // (§9.198: i ponti; §9.222: senza Natura e Montagne)
const check = (name, v) => { res[name] = v; if (!v) ok = false; };

// il menu: la colonna dei pulsanti (menu.js titleButtons: alti 70, 20 fra
// l'uno e l'altro, l'ultimo a 100 px dal fondo)
await page.goto(`${base}/index.html?room=menu`);
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
const colTop = (n) => H - 100 - n * 70 - (n - 1) * 20;
await click(W / 2, colTop(5) + 270 + 35); // "Map editor" (§9.208: il quarto del titolo)
await page.waitForURL(/room=editor/, { timeout: 20000 });
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
check("aperto dal menu", true);

// uno strumento col clic, uno coi tasti
const L = await page.evaluate(() => window.__editor.layout());
const btn = (key) => L.buttons.find((b) => b.key === key);
await click(btn("brush").x, btn("brush").y);
check("clic sul pennello", (await page.evaluate(() => window.__editor.ed.tool)) === "brush");
await page.mouse.move(800, 400);
await page.keyboard.press("Digit4");
await page.waitForTimeout(150);
check("tasto 4: inserisci", (await page.evaluate(() => window.__editor.ed.tool)) === "insert");

// la rotella: lo zoom cambia, il punto sotto il puntatore resta li'
const before = await page.evaluate(() => ({ s: window.__editor.view.scale, p: window.__editor.view.toRoom(800, 400) }));
for (let k = 0; k < 3; k++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(80); }
await page.waitForTimeout(200);
const after = await page.evaluate(() => ({ s: window.__editor.view.scale, p: window.__editor.view.toRoom(800, 400) }));
check("zoom indietro", after.s > before.s * 1.3);
check("punto fermo", Math.abs(after.p[0] - before.p[0]) < 2 && Math.abs(after.p[1] - before.p[1]) < 2);

// il tasto centrale trascina la vista: la mappa segue il puntatore
const v0 = await page.evaluate(() => [window.__editor.view.x, window.__editor.view.y, window.__editor.view.scale]);
await page.mouse.move(900, 500); await page.waitForTimeout(100);
await page.mouse.down({ button: "middle" });
for (let k = 1; k <= 5; k++) { await page.mouse.move(900 - 40 * k, 500 - 20 * k); await page.waitForTimeout(60); }
await page.waitForTimeout(120); // (l'ultimo spostamento letto da un passo prima di lasciare il tasto)
await page.mouse.up({ button: "middle" });
await page.waitForTimeout(150);
const v1 = await page.evaluate(() => [window.__editor.view.x, window.__editor.view.y]);
check("trascinata col centrale", Math.abs(v1[0] - v0[0] - 200 * v0[2]) < 2 && Math.abs(v1[1] - v0[1] - 100 * v0[2]) < 2);

// [§9.181, §9.182] "Apri mappa": le schermaglie come modelli; Padania dal
// pannello, disegnata col motore; da lontano tutta la mappa col suolo a
// risoluzione ridotta (pochi blocchi)
await click(btn("open").x, btn("open").y);
const O = await page.evaluate(() => window.__editor.openLayout());
check("modelli: le dieci schermaglie (§9.375)", O.rows.length === 10 && O.rows.every((q) => q.room.startsWith("sk_")));
const row = O.rows.find((q) => q.room === "sk_padus");
await click((row.x1 + row.x2) / 2, (row.y1 + row.y2) / 2);
await page.waitForFunction(() => window.__editor.ed.label && !window.__editor.ed.loading, null, { timeout: 120000 });
await page.waitForTimeout(500);
const padus = await page.evaluate(() => {
  const E = window.__editor, w = E.scene.world;
  return { w: E.scene.map.width, n: w.instances.length, alberi: w.instances.filter((i) => i.object === "albero" && i.visible && i.sprite_index).length,
           fiumi: w.rivers.length, strade: w.roads.length, saltati: E.scene.skipped.size, nome: E.scene.map.name };
});
res.padus = padus;
check("Padania caricata come mappa nuova", padus.w === 7000 && padus.n > 700 && padus.alberi > 500 && padus.fiumi === 1
      && padus.strade > 5 && padus.saltati === 0 && padus.nome === "");

const far = await page.evaluate(async () => {
  const E = window.__editor, v = E.view, s0 = v.scale, c0 = [v.x + v.w / 2, v.y + v.h / 2];
  v.zoomAt(8, v.cssW / 2, v.cssH / 2); v.centre(3500, 3500);
  for (let k = 0; k < 3; k++) { E.render(); await new Promise((r) => requestAnimationFrame(r)); }
  const out = { tutta: v.x <= 0 && v.y <= 0 && v.x + v.w >= 7000 && v.y + v.h >= 7000, blocchi: E.scene.ground.chunks.size, disegnati: E.scene.world.drawn };
  v.zoomAt(s0, v.cssW / 2, v.cssH / 2); v.centre(...c0);
  return out;
});
res.lontano = far;
check("da lontano tutta la mappa, pochi blocchi", far.tutta && far.blocchi <= 48 && far.disegnati > 500);

// [§9.182] Inserisci: la scheda delle risorse, la miniera d'oro, un clic sulla
// mappa; annulla e ripeti
const count = () => page.evaluate(() => window.__editor.scene.map.instances.length);
const n0 = await count();
await click(btn("insert").x, btn("insert").y);
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
let P = await page.evaluate(() => window.__editor.palette());
const mid = (q) => [(q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2];
await click(...mid(P.tabs[TAB.resources]));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells[0]));
check("scelta la miniera", await page.evaluate(() => { const E = window.__editor, p = E.ed.pick; return !!p && p.cat === 3 && /* TAB.resources */ p.i === 0; }));
await click(800, 380);
const placed = await page.evaluate(() => { const m = window.__editor.scene.map.instances; return m[m.length - 1]; });
check("miniera messa sotto il puntatore", (await count()) === n0 + 1 && placed.object === "miniera_oro"
      && Math.abs(placed.x - (await page.evaluate(() => window.__editor.view.toRoom(800, 380)[0]))) < 2);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("annulla", (await count()) === n0);
await page.keyboard.down("Control"); await page.keyboard.press("KeyY"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("ripeti", (await count()) === n0 + 1);
// [§9.183] gli stili: l'albero col terzo sprite (S due volte), una casa col
// secondo stile (S, Maiusc+S, S)
const last = () => page.evaluate(() => { const m = window.__editor.scene.map.instances; return { ...m[m.length - 1] }; });
const choices = await page.evaluate(() => window.__editor.scene.objects.albero.choices);
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.trees]));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells[0]));
await page.mouse.move(700, 330);
await page.keyboard.press("KeyS"); await page.keyboard.press("KeyS"); await page.waitForTimeout(150);
await click(700, 330);
const tree = await last();
check("albero col terzo stile", tree.object === "albero" && tree.sprite === choices[2]);
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.city]));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells[0]));
await page.mouse.move(1000, 300);
await page.keyboard.press("KeyS"); await page.keyboard.down("Shift"); await page.keyboard.press("KeyS"); await page.keyboard.up("Shift");
await page.keyboard.press("KeyS"); await page.waitForTimeout(150);
await click(1000, 300);
check("casa col secondo stile", (await last()).object === "ocr_02");
await click(700, 300, "right");
check("il destro lascia l'oggetto", (await page.evaluate(() => window.__editor.ed.pick)) === null);
// con "Sposta", S cambia lo stile della casa scelta (e si annulla)
await click(btn("select").x, btn("select").y);
await click(1000, 290);
await page.keyboard.press("KeyS"); await page.waitForTimeout(150);
check("S su una casa scelta", (await last()).object === "ocr_03");
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("annullato lo stile", (await last()).object === "ocr_02");
// via la casa e l'albero (la miniera resta l'ultima voce, come prima)
await page.keyboard.press("Delete"); await page.waitForTimeout(150);
await click(700, 320);
await page.keyboard.press("Delete"); await page.waitForTimeout(150);
check("tolti casa e albero", (await count()) === n0 + 1 && (await last()).object === "miniera_oro");

// Sposta: un clic sulla miniera la sceglie, trascinarla la sposta, Canc la toglie
await click(800, 380);
check("miniera scelta", await page.evaluate(() => { const E = window.__editor, m = E.scene.map.instances; return E.ed.sel.size === 1 && E.ed.sel.has(m[m.length - 1]); }));
const pos0 = await page.evaluate(() => { const m = window.__editor.scene.map.instances; return [m[m.length - 1].x, m[m.length - 1].y]; });
await page.mouse.move(800, 380); await page.waitForTimeout(100); await page.mouse.down();
for (let k = 1; k <= 5; k++) { await page.mouse.move(800 + 20 * k, 380 + 10 * k); await page.waitForTimeout(50); }
await page.mouse.up(); await page.waitForTimeout(200);
const after2 = await page.evaluate(() => { const m = window.__editor.scene.map.instances; return [m[m.length - 1].x, m[m.length - 1].y, window.__editor.view.scale]; });
check("trascinata", Math.abs(after2[0] - pos0[0] - 100 * after2[2]) < 3 && Math.abs(after2[1] - pos0[1] - 50 * after2[2]) < 3);
await page.keyboard.press("Delete"); await page.waitForTimeout(150);
check("Canc la toglie", (await count()) === n0);

// la mappa e' cambiata: "Indietro" chiede se salvare (§9.187): Salva, Non
// salvare, Annulla. Annulla resta; Salva apre il pannello (la mappa non e'
// ancora nel browser) e, salvata, esce
const L2 = await page.evaluate(() => window.__editor.layout());
await click(L2.back[0], L2.back[1]);
check("salvare le modifiche?", await page.evaluate(() => { const c = window.__editor.ed.confirm; return !!c && c.buttons.map((b) => b.label).join() === "Save,Don't save,Cancel"; }));
const C = await page.evaluate(() => window.__editor.confirmLayout());
const at = (R) => [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2];
await click(...at(C.buttons[2]));
check("Annulla: si resta", await page.evaluate(() => !window.__editor.ed.confirm && window.__editor.ready));
await click(L2.back[0], L2.back[1]);
await click(...at(C.buttons[0]));
await page.waitForSelector('.net-panel [data-net="save"]');
await page.fill(".net-panel input", "Uscita");
await saveIn();
await page.waitForURL(/room=menu/, { timeout: 20000 });
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
check("Salva: salvata, poi il menu", true);

// Esc dall'editor senza modifiche: il menu
await page.goto(`${base}/index.html?room=editor`);
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
await page.mouse.move(800, 400);
// Esc: di nuovo il menu
await page.keyboard.press("Escape");
await page.waitForURL(/room=menu/, { timeout: 20000 });
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
check("Esc torna al menu", true);

// [§9.184] impostazioni (nome, simmetria diagonale), la miniera e la sua
// gemella, spostate e tolte insieme; salva nel browser (Ctrl+S), riapri dopo
// aver ricaricato la pagina; salva su file e riapri il file; elimina dal browser
const ED = () => window.__editor;
await page.goto(`${base}/index.html?room=editor`);
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
const L3 = await page.evaluate(() => window.__editor.layout()), btn3 = (k) => L3.buttons.find((b) => b.key === k);
await click(btn3("settings").x, btn3("settings").y);
await page.waitForSelector('.ed-settings [data-net="name"]');
await page.fill('.ed-settings [data-net="name"]', "Prova editor");
// [§9.186, §9.311] le opzioni come nella schermaglia, tutte "a scelta del
// giocatore" di partenza; qui la CPU statica e la notte (un clic a sinistra
// su stile e giorno e notte: da "a scelta" all'ultimo valore, static e night)
const SL = await page.evaluate(() => window.__editor.settingsLayout());
const half = (key, dir) => { const R = SL.cards.find((q) => q.key === key).card; return [dir < 0 ? R[0] + 20 : R[2] - 20, (R[1] + R[3]) / 2]; };
check("tutte a scelta del giocatore", await page.evaluate(() => Object.values(window.__editor.ed.settings.v).filter((x) => x === "choice").length === 9));
await click(...half("style", -1));
await click(...half("daynight", -1));
await click(...at(SL.apply));
await page.waitForTimeout(300);
check("impostazioni applicate", await page.evaluate(() => { const m = window.__editor.scene.map; return m.name === "Prova editor" && m.cpu.style === "static" && m.cpu.daynight === "night" && m.cpu.difficulty === "choice" && m.cpu.rain === "choice" && !window.__editor.ed.settings && !document.querySelector(".ed-settings"); }));
await click(btn3("insert").x, btn3("insert").y);
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
// [§9.186] la simmetria e' dello strumento: la riga in fondo al riquadro
const SY = await page.evaluate(() => window.__editor.symLayout());
const symClick = (mode) => click(...mid(SY.opts.find((q) => q.mode === mode)));
await symClick("diagonal");
check("simmetria dello strumento, non della mappa", await page.evaluate(() => window.__editor.ed.sym.insert === "diagonal" && window.__editor.ed.sym.select === "none" && window.__editor.scene.map.symmetry === undefined));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.resources]));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells[0]));
await click(800, 380);
const pair = await page.evaluate(() => { const S = window.__editor.scene, m = S.map.instances; return { n: m.length, twin: S.twinOf(m[0], "diagonal") === m[1] }; });
check("con la simmetria la miniera e la gemella", pair.n === 2 && pair.twin);
await click(btn3("select").x, btn3("select").y);
await symClick("diagonal"); // (anche per "Sposta")
const tw0 = await page.evaluate(() => { const m = window.__editor.scene.map.instances; return [m[1].x, m[1].y, window.__editor.view.scale]; });
await page.mouse.move(800, 380); await page.waitForTimeout(100); await page.mouse.down();
for (let k = 1; k <= 5; k++) { await page.mouse.move(800 + 20 * k, 380 + 10 * k); await page.waitForTimeout(50); }
await page.mouse.up(); await page.waitForTimeout(200);
const tw1 = await page.evaluate(() => { const S = window.__editor.scene, m = S.map.instances; return [m[1].x, m[1].y, S.twinOf(m[0], "diagonal") === m[1]]; });
check("la gemella si sposta a specchio", Math.abs(tw1[0] - tw0[0] + 100 * tw0[2]) < 3 && Math.abs(tw1[1] - tw0[1] + 50 * tw0[2]) < 3 && tw1[2]);
await page.keyboard.press("Delete"); await page.waitForTimeout(150);
check("Canc toglie anche la gemella", (await page.evaluate(() => window.__editor.scene.map.instances.length)) === 0);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("annulla le rimette tutte e due", (await page.evaluate(() => window.__editor.scene.map.instances.length)) === 2);
// Ctrl+S: la prima volta il pannello ([§9.311] il nome, Salva e Annulla:
// niente scelta del posto); [§9.188] dove "Salva con nome" e' rifiutata
// (l'iframe di un portale) il file si scarica, e la copia va nel browser
await page.evaluate(() => { window.__fs.mode = "deny"; });
await page.mouse.move(700, 300);
await page.keyboard.down("Control"); await page.keyboard.press("KeyS"); await page.keyboard.up("Control");
check("il pannello: il nome e Salva, senza scegliere dove", await page.waitForSelector('.net-panel [data-net="save"]').then(() => page.evaluate(() =>
  !document.querySelector('.net-panel [data-net^="where-"]') && document.querySelectorAll(".net-panel input").length === 1)));
const [dl] = await Promise.all([page.waitForEvent("download"), saveIn()]);
await page.waitForFunction(() => window.__editor.ed.mapId && !window.__editor.ed.dom && !window.__editor.dirty(), null, { timeout: 10000 });
check("salvata: la copia nel browser", true);
const { tmpdir } = await import("node:os"), { join } = await import("node:path"), fs = await import("node:fs"), zlib = await import("node:zlib");
const file = join(tmpdir(), "editor-prova-" + process.pid + ".dvmap");
await dl.saveAs(file);
const json = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
check("file .dvmap", dl.suggestedFilename() === "dustveil-Prova-editor.dvmap" && json.format === "535-scenario" && json.instances.length === 2 && json.symmetry === undefined && json.cpu.style === "static");
check("scaricato: non collegato", await page.evaluate(() => !window.__editor.ed.file));
// [§9.188] "Salva con nome": il file resta collegato; Ctrl+S lo riscrive (e la
// copia nel browser), senza pannello; il file si riapre collegato. ([§9.311]
// senza un file collegato Ctrl+S apre di nuovo il pannello)
await page.evaluate(() => { window.__fs.mode = "ok"; });
await page.mouse.move(700, 300);
await page.keyboard.down("Control"); await page.keyboard.press("KeyS"); await page.keyboard.up("Control");
await saveIn();
await page.waitForFunction(() => window.__editor.ed.file && !window.__editor.ed.dom && !window.__editor.dirty(), null, { timeout: 20000 });
check("Salva con nome: collegato", await page.evaluate(() => window.__editor.ed.file.name === "dustveil-Prova-editor.dvmap" && window.__fs.writes === 1));
await page.evaluate(() => window.__editor.scene.add([{ object: "miniera_oro", x: 3000, y: 1000, scale_x: 1, scale_y: 1, rotation: 0 }]));
await page.mouse.move(700, 300);
await page.keyboard.down("Control"); await page.keyboard.press("KeyS"); await page.keyboard.up("Control");
await page.waitForFunction(() => window.__fs.writes === 2 && !window.__editor.dirty(), null, { timeout: 20000 })
  .catch((e) => { console.log(logs.filter((l) => !/GL Driver/.test(l)).slice(-5)); throw e; });
const written = await page.evaluate(async () => {
  const blob = window.__fs.files["dustveil-Prova-editor.dvmap"];
  const text = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return { n: JSON.parse(text).instances.length, panel: !!window.__editor.ed.dom };
});
check("Ctrl+S riscrive il file collegato", written.n === 3 && !written.panel);
await page.evaluate(() => { window.__fs.mode = "abort"; window.__editor.ed.file = null; });
await click(btn3("save").x, btn3("save").y);
await saveIn();
await page.waitForTimeout(300);
check("Salva con nome annullata: il pannello resta", await page.evaluate(() => !!window.__editor.ed.dom && window.__fs.writes === 2));
await page.keyboard.press("Escape"); await page.waitForTimeout(150);
await page.evaluate(() => { window.__fs.mode = "ok"; window.__fs.openName = "dustveil-Prova-editor.dvmap"; });
await click(btn3("new").x, btn3("new").y);
await page.waitForFunction(() => !window.__editor.ed.loading && (window.__editor.ed.confirm || window.__editor.scene.map.instances.length === 0), null, { timeout: 60000 });
if (await page.evaluate(() => !!window.__editor.ed.confirm)) { const C6 = await page.evaluate(() => window.__editor.confirmLayout()); await click(...at(C6.buttons[1])); }
await page.waitForFunction(() => window.__editor.scene.map.instances.length === 0 && !window.__editor.ed.loading, null, { timeout: 60000 });
await click(btn3("open").x, btn3("open").y);
await page.waitForFunction(() => window.__editor.ed.open && window.__editor.ed.open.mine, null, { timeout: 10000 });
let O6 = await page.evaluate(() => window.__editor.openLayout());
await click(...mid({ x1: O6.file[0], y1: O6.file[1], x2: O6.file[2], y2: O6.file[3] }));
await page.waitForFunction(() => window.__editor.scene.map.instances.length === 3 && !window.__editor.ed.loading, null, { timeout: 60000 });
check("aperto dal file: collegato", await page.evaluate(() => !!window.__editor.ed.file && window.__editor.ed.file.name === "dustveil-Prova-editor.dvmap"));
// la pagina ricaricata: "Apri mappa", "Le tue mappe"
await page.goto(`${base}/index.html?room=editor`);
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
await click(btn3("open").x, btn3("open").y);
await page.waitForFunction(() => window.__editor.ed.open && window.__editor.ed.open.mine, null, { timeout: 10000 });
let O3 = await page.evaluate(() => window.__editor.openLayout());
check("nell'elenco", O3.mine.length >= 1 && (await page.evaluate(() => window.__editor.ed.open.mine[0].name)) === "Prova editor");
await click(...mid(O3.mine[0]));
await page.waitForFunction(() => window.__editor.scene.map.name === "Prova editor" && !window.__editor.ed.loading, null, { timeout: 60000 });
check("riaperta dal browser", await page.evaluate(() => { const S = window.__editor.scene; return S.map.instances.length === 3 && S.map.cpu.style === "static" && !!window.__editor.ed.mapId; })); // (3: la miniera del Ctrl+S, §9.188)
// il file: "Apri un file…"
await click(btn3("new").x, btn3("new").y);
await page.waitForFunction(() => window.__editor.scene.map.instances.length === 0 && !window.__editor.ed.loading, null, { timeout: 60000 });
await click(btn3("open").x, btn3("open").y);
await page.waitForFunction(() => window.__editor.ed.open && window.__editor.ed.open.mine, null, { timeout: 10000 });
O3 = await page.evaluate(() => window.__editor.openLayout());
await page.evaluate(() => { window.__fs.mode = "deny"; }); // (senza la finestra di File System Access: <input type=file>)
const [chooser] = await Promise.all([page.waitForEvent("filechooser"), click(...mid({ x1: O3.file[0], y1: O3.file[1], x2: O3.file[2], y2: O3.file[3] }))]);
await chooser.setFiles(file);
await page.waitForFunction(() => window.__editor.scene.map.name === "Prova editor" && !window.__editor.ed.loading, null, { timeout: 60000 });
check("riaperta dal file", await page.evaluate(() => window.__editor.scene.map.instances.length === 2 && window.__editor.ed.mapId === null && !window.__editor.ed.file));
fs.unlinkSync(file);
// elimina dal browser: il cerchio della riga, "Elimina"
await click(btn3("open").x, btn3("open").y);
await page.waitForFunction(() => window.__editor.ed.open && window.__editor.ed.open.mine, null, { timeout: 10000 });
const before3 = await page.evaluate(() => window.__editor.ed.open.mine.length);
O3 = await page.evaluate(() => window.__editor.openLayout());
await click(O3.mine[0].del[0], O3.mine[0].del[1]);
check("conferma per eliminare", await page.evaluate(() => window.__editor.ed.confirm && window.__editor.ed.confirm.buttons[0].label === "Delete"));
const C3 = await page.evaluate(() => window.__editor.confirmLayout());
await click((C3.yes[0] + C3.yes[2]) / 2, (C3.yes[1] + C3.yes[3]) / 2);
await page.waitForFunction((n) => window.__editor.ed.open && window.__editor.ed.open.mine && window.__editor.ed.open.mine.length === n - 1, before3, { timeout: 10000 });
check("eliminata", true);

// [§9.185] il pennello: un bosco in una pennellata (un passo solo da
// annullare), la gomma col destro, una pennellata di selciato (una macchia)
await page.keyboard.press("Escape"); // (il pannello "Apri mappa", riaperto dopo l'eliminazione)
await page.waitForTimeout(100);
await click(btn3("new").x, btn3("new").y);
await page.waitForFunction(() => window.__editor.scene.map.instances.length === 0 && !window.__editor.ed.loading, null, { timeout: 60000 });
await click(btn3("brush").x, btn3("brush").y);
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
const undo0 = await page.evaluate(() => window.__editor.scene.undoList.length);
await page.mouse.move(500, 300); await page.mouse.down();
for (let k = 0; k <= 30; k++) { await page.mouse.move(500 + k * 12, 300); await page.waitForTimeout(30); }
await page.mouse.up(); await page.waitForTimeout(200);
const forest = await page.evaluate(() => {
  const S = window.__editor.scene, t = S.trees();
  let min = Infinity;
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) min = Math.min(min, Math.hypot(t[i].x - t[j].x, t[i].y - t[j].y));
  return { n: t.length, min, steps: S.undoList.length, sprites: new Set(t.map((e) => e.sprite)).size };
});
res.bosco = forest;
check("un bosco in una pennellata", forest.n > 15 && forest.min >= 89 && forest.steps === undo0 + 1 && forest.sprites > 1);
await page.mouse.move(650, 300); await page.mouse.down({ button: "right" });
for (let k = 0; k <= 5; k++) { await page.mouse.move(650 + k * 10, 300); await page.waitForTimeout(30); }
await page.mouse.up({ button: "right" }); await page.waitForTimeout(200);
const left = await page.evaluate(() => window.__editor.scene.trees().length);
check("la gomma col destro", left < forest.n && left > 0);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(200);
check("annullate gomma e pennellata", (await page.evaluate(() => window.__editor.scene.trees().length)) === 0);
const BL = await page.evaluate(() => window.__editor.brushLayout());
// [§9.237] lo slider della larghezza trascinato da un capo all'altro, e
// indietro con un clic ([§9.263] senza passi: 200, 1600, poi ~1000)
{
  const [ax, ay] = slAt(BL.width, 7, 0), [bx] = slAt(BL.width, 7, 6);
  await page.mouse.move(ax, ay); await page.waitForTimeout(100); await page.mouse.down(); await page.waitForTimeout(80);
  const mid = await page.evaluate(() => window.__editor.ed.brush.w);
  for (let k = 1; k <= 8; k++) { await page.mouse.move(ax + ((bx + 30 - ax) * k) / 8, ay + (k % 2) * 30); await page.waitForTimeout(40); }
  await page.mouse.up(); await page.waitForTimeout(150);
  const end = await page.evaluate(() => window.__editor.ed.brush.w);
  await click(...slTo(BL.width, 200, 1600, 1000));
  const back = await page.evaluate(() => [window.__editor.ed.brush.w, window.__editor.ed.slide]);
  check("lo slider della larghezza: premuto, trascinato, cliccato (senza passi)", mid === 200 && end === 1600 && Math.abs(back[0] - 1000) <= 15 && back[1] === null, JSON.stringify({ mid, end, back }));
  await page.evaluate(() => { window.__editor.ed.brush.w = 600; });
}
await click((BL.tabs[1].x1 + BL.tabs[1].x2) / 2, (BL.tabs[1].y1 + BL.tabs[1].y2) / 2);
await page.mouse.move(600, 400); await page.mouse.down();
for (let k = 0; k <= 20; k++) { await page.mouse.move(600 + k * 15, 400 - k * 3); await page.waitForTimeout(30); }
await page.mouse.up(); await page.waitForTimeout(300);
const patch = await page.evaluate(() => { const m = window.__editor.scene.map; return { n: m.patches.length, bg: m.patches[0] && m.patches[0].bg, pts: m.patches[0] && m.patches[0].pts.length, geo: window.__editor.scene.world.patches.length }; });
check("una pennellata di selciato: una macchia", patch.n === 1 && patch.bg === "city2" && patch.pts >= 6 && patch.geo === 1);
await page.mouse.move(700, 380); await page.mouse.down({ button: "right" }); await page.waitForTimeout(80); await page.mouse.up({ button: "right" }); await page.waitForTimeout(200);
check("la gomma toglie la macchia", (await page.evaluate(() => window.__editor.scene.map.patches.length)) === 0);
// [§9.311] lo sfondo della mappa dal pennello: "Riempi tutta la mappa" sul
// lastricato (la scheda scelta), poi di nuovo il prato
await click(...at(BL.fill));
await page.waitForFunction(() => window.__editor.scene.map.background === "city2" && window.__editor.scene.world && !window.__editor.ed.loading, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(500);
const bg1 = await page.evaluate(() => ({ bg: window.__editor.scene.map.background, meta: window.__editor.ed.meta }));
await click((BL.tabs[3].x1 + BL.tabs[3].x2) / 2, (BL.tabs[3].y1 + BL.tabs[3].y2) / 2); // il prato
await click(...at(BL.fill));
await page.waitForFunction(() => window.__editor.scene.map.background === "green1" && !window.__editor.ed.loading, null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(500);
check("il pennello: riempi tutta la mappa (lastricato, poi prato)", bg1.bg === "city2" && bg1.meta && (await page.evaluate(() => window.__editor.scene.map.background)) === "green1");

// [§9.185] la copertina: un'immagine 1200 x 600 caricata nelle impostazioni,
// ritagliata a 720 x 480; salvata e riaperta resta
const png = await page.evaluate(() => {
  const c = document.createElement("canvas"); c.width = 1200; c.height = 600;
  const g = c.getContext("2d"); g.fillStyle = "#3a6"; g.fillRect(0, 0, 1200, 600); g.fillStyle = "#c33"; g.fillRect(500, 200, 200, 200);
  return c.toDataURL("image/png").split(",")[1];
});
await click(btn3("settings").x, btn3("settings").y);
await page.waitForSelector('.ed-settings [data-net="name"]');
await page.fill('.ed-settings [data-net="name"]', "Con copertina");
const SL2 = await page.evaluate(() => window.__editor.settingsLayout());
const [chooser2] = await Promise.all([page.waitForEvent("filechooser"), click(SL2.cover[0], SL2.cover[1])]);
await chooser2.setFiles({ name: "prova.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
await page.waitForFunction(() => { const S = window.__editor.ed.settings; return S && S.v.cover && S.coverSprite; }, null, { timeout: 10000 });
const coverDims = await page.evaluate(() => new Promise((ok) => { const i = new Image(); i.onload = () => ok([i.naturalWidth, i.naturalHeight]); i.src = window.__editor.ed.settings.v.cover; }));
await click(...at(SL2.apply));
await page.waitForTimeout(200);
const cover = await page.evaluate(() => (window.__editor.scene.map.cover || "").slice(0, 30));
check("la copertina 720 x 480", coverDims[0] === 720 && coverDims[1] === 480 && /^data:image\/(webp|jpeg);base64,/.test(cover));
await page.mouse.move(700, 300);
await page.keyboard.down("Control"); await page.keyboard.press("KeyS"); await page.keyboard.up("Control");
await saveIn();
await page.waitForFunction(() => window.__editor.ed.mapId && !window.__editor.ed.dom, null, { timeout: 10000 });
const id4 = await page.evaluate(() => window.__editor.ed.mapId);
await page.goto(`${base}/index.html?room=editor`);
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
await click(btn3("open").x, btn3("open").y);
await page.waitForFunction(() => window.__editor.ed.open && window.__editor.ed.open.mine, null, { timeout: 10000 });
const O4 = await page.evaluate(() => window.__editor.openLayout());
const row4 = await page.evaluate((id) => window.__editor.ed.open.mine.findIndex((m) => m.id === id), id4);
await click(...mid(O4.mine[row4]));
await page.waitForFunction(() => window.__editor.scene.map.name === "Con copertina" && !window.__editor.ed.loading, null, { timeout: 60000 });
check("la copertina resta", await page.evaluate((c) => (window.__editor.scene.map.cover || "").startsWith(c), cover));

// [§9.187] la polilinea: un fiume di tre punti (destro: fine), piu' largo,
// un punto trascinato (e annullato), un punto nuovo col doppio clic e tolto
// con Backspace; un sentiero (Invio: fine); con la simmetria diagonale una
// strada e la gemella, tolte insieme con Canc
await click(btn3("new").x, btn3("new").y);
await page.waitForFunction(() => window.__editor.scene.map.instances.length === 0 && !window.__editor.ed.loading && !window.__editor.ed.confirm, null, { timeout: 60000 });
await click(btn3("line").x, btn3("line").y);
const LL = await page.evaluate(() => window.__editor.lineLayout());
for (const [x, y] of [[500, 300], [700, 350], [900, 300]]) await click(x, y);
await click(1000, 300, "right");
const river = await page.evaluate(() => { const m = window.__editor.scene.map; return { n: m.rivers.length, pts: m.rivers[0] && m.rivers[0].pts.length, w: m.rivers[0] && m.rivers[0].width, geo: window.__editor.scene.world.rivers.length }; });
check("un fiume di tre punti", river.n === 1 && river.pts === 3 && river.w === 150 && river.geo === 1);
await click(...slTo(LL.width, 40, 600, 213)); // (§9.237: lo slider; §9.263: senza passi, 150 -> ~213)
const w213 = await page.evaluate(() => window.__editor.scene.map.rivers[0].width);
check("piu' largo (anche fra i passi di prima)", Math.abs(w213 - 213) <= 6, String(w213));
const p1 = await page.evaluate(() => window.__editor.scene.map.rivers[0].pts[1].slice());
await page.mouse.move(700, 350); await page.waitForTimeout(100); await page.mouse.down();
for (let k = 1; k <= 5; k++) { await page.mouse.move(700 + 4 * k, 350 + 14 * k); await page.waitForTimeout(40); }
await page.mouse.up(); await page.waitForTimeout(200);
const p1b = await page.evaluate(() => window.__editor.scene.map.rivers[0].pts[1].slice());
const sc = await page.evaluate(() => window.__editor.view.scale);
check("un punto trascinato", Math.abs(p1b[0] - p1[0] - 20 * sc) < 3 && Math.abs(p1b[1] - p1[1] - 70 * sc) < 3);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("annullato il punto", (await page.evaluate(() => window.__editor.scene.map.rivers[0].pts[1][1])) === p1[1]);
// (§9.201: il clic che sceglie la linea, poi, fuori dal tempo del doppio
// clic, il doppio clic vero: due pressioni di seguito, anche nello stesso passo)
await click(600, 325); await page.waitForTimeout(400);
await page.mouse.dblclick(600, 325); await page.waitForTimeout(200);
check("un punto nuovo col doppio clic", (await page.evaluate(() => window.__editor.scene.map.rivers[0].pts.length)) === 4);
await page.keyboard.press("Backspace"); await page.waitForTimeout(150);
check("Backspace toglie il punto", (await page.evaluate(() => window.__editor.scene.map.rivers[0].pts.length)) === 3);
await page.keyboard.press("Escape"); await page.waitForTimeout(100);
await click(...mid(LL.tabs[2]));
for (const [x, y] of [[500, 500], [800, 520]]) await click(x, y);
await page.keyboard.press("Enter"); await page.waitForTimeout(200);
check("un sentiero", await page.evaluate(() => { const r = window.__editor.scene.map.roads; return r.length === 1 && r[0].kind === 2 && r[0].width === 110; }));
await page.keyboard.press("Escape"); await page.waitForTimeout(100);
const SYL = await page.evaluate(() => window.__editor.symLayout());
await click(...mid(SYL.opts.find((q) => q.mode === "diagonal")));
await click(...mid(LL.tabs[1]));
for (const [x, y] of [[450, 200], [650, 230]]) await click(x, y);
await page.keyboard.press("Enter"); await page.waitForTimeout(200);
check("con la simmetria la strada e la gemella", await page.evaluate(() => { const S = window.__editor.scene, r = S.map.roads; return r.length === 3 && S.twinLine("roads", r[1], "diagonal") === r[2]; }));
await page.keyboard.press("Delete"); await page.waitForTimeout(150);
check("Canc toglie strada e gemella", (await page.evaluate(() => window.__editor.scene.map.roads.length)) === 1);
// [§9.188] "Prova mappa": senza due partenze no; Padania con la CPU statica,
// la partita (la pausa senza salvataggi), "Torna all'editor": la mappa
// com'era, cambiata. [§9.189] La CPU statica: la regia passiva coi suoi 3
// lavoratori, che non lavorano; niente spese, cantieri, produzione; reagisce:
// il centro tira a un guerriero vicino, il lavoratore colpito scappa
await click(btn3("test").x, btn3("test").y);
await page.waitForTimeout(300);
check("Prova mappa: servono due partenze", await page.evaluate(() => location.search.includes("room=editor")));
// [§9.191] gli schieramenti: la partenza rossa con la simmetria e la gemella
// blu (col suo sprite, cc_b); un'altra partenza rossa no
await click(btn3("insert").x, btn3("insert").y);
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
const SY2 = await page.evaluate(() => window.__editor.symLayout());
if ((await page.evaluate(() => window.__editor.ed.sym.insert)) !== "diagonal") await click(...mid(SY2.opts.find((q) => q.mode === "diagonal")));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[0]));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells[0]));
await click(640, 300);
const startsNow = () => page.evaluate(() => { const S = window.__editor.scene; return S.map.instances.filter((e) => e.object === "centro").map((e) => ({ side: e.side, sprite: S.instOf(e).sprite_index })); });
const sides = await startsNow();
res.schieramenti = sides;
// ([§9.196] le partenze come bandierine: rflag, bflag)
check("partenza rossa, gemella blu col suo sprite", sides.length === 2 && sides[0].side === "red" && sides[1].side === "blue" && sides[0].sprite === "rflag" && sides[1].sprite === "bflag");
await click(900, 420);
check("un'altra partenza rossa no", (await startsNow()).length === 2);
// [§9.193] le unita': il guerriero rosso con la gemella blu (bww11); S passa
// alla casella dell'altra parte
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.units]));
P = await page.evaluate(() => window.__editor.palette());
// [§9.195] l'interruttore: solo le caselle blu, poi di nuovo le rosse
check("Unita': solo le caselle rosse", P.side && P.cells.every((q) => q.i % 2 === 0));
await click(P.side.blue[0], P.side.blue[1]);
P = await page.evaluate(() => window.__editor.palette());
check("l'interruttore: le caselle blu", P.cells.every((q) => q.i % 2 === 1) && (await page.evaluate(() => window.__editor.ed.sideFilter)) === "blue");
await click(P.side.red[0], P.side.red[1]);
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells.find((q) => q.i === 2)));
await click(760, 330);
const units = await page.evaluate(() => { const S = window.__editor.scene; return S.map.instances.filter((e) => e.object === "ally_warrior").map((e) => ({ side: e.side, sprite: S.instOf(e).sprite_index })); });
res.unita = units;
check("guerriero rosso, gemella blu col suo sprite", units.length === 2 && units[0].side === "red" && units[1].side === "blue" && units[1].sprite === "bww11");
await page.mouse.move(760, 330); await page.keyboard.press("KeyS"); await page.waitForTimeout(150);
check("S: la casella del guerriero blu", await page.evaluate(() => { const E = window.__editor, p = E.ed.pick; return p.cat === 1 && /* TAB.units */ p.i === 3 && E.ed.sideFilter === "blue"; }));
// [§9.194] le mura vecchie (senza simmetria): ([§9.358] non piu' nella
// tavolozza ne' coi "+": restano come oggetti di prima, messe qui a mano)
// due tratti; la gomma (tasto 5) che li toglie in una passata; annulla li
// rimette insieme
await page.evaluate(() => { const E = window.__editor; E.ed.sym.insert = "none"; E.ed.sideFilter = "red"; E.view.zoomAt(1.6, 800, 400); E.view.centre(3000, 1500); });
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.buildings]));
check("Edifici: niente piu' mura vecchie", await page.evaluate(() => { const E = window.__editor; return E.ed.cat === 2 && E.items(2).length > 10 && !E.items(2).some((k) => k.startsWith("wall")); }));
const toScreen = ([x, y]) => page.evaluate(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const wallsNow = () => page.evaluate(() => window.__editor.scene.map.instances.filter((e) => /^(mura|porta)_/.test(e.object)).map((e) => ({ o: e.object, x: e.x, y: e.y, side: e.side })));
await page.evaluate(() => {
  const I = (object, x) => ({ object, x, y: 1500, scale_x: 1, scale_y: 1, rotation: 0, side: "red" });
  window.__editor.scene.add([I("mura_ori", 2800), I("mura_ori", 3224)]);
});
const w1 = (await wallsNow())[0];
let ws = await wallsNow();
res.mura = ws;
check("due tratti di muro vecchio", ws.length === 2 && w1.o === "mura_ori");
await page.keyboard.press("Digit5"); await page.waitForTimeout(150);
check("tasto 5: la gomma", (await page.evaluate(() => window.__editor.ed.tool)) === "erase");
await page.mouse.move(...(await toScreen([w1.x, w1.y]))); await page.waitForTimeout(100);
await page.mouse.down();
for (let k = 1; k <= 6; k++) { await page.mouse.move(...(await toScreen([w1.x + k * 75, w1.y]))); await page.waitForTimeout(60); }
await page.mouse.up(); await page.waitForTimeout(200);
check("la gomma: via i due tratti", (await wallsNow()).length === 0);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("annulla: tornano tutti e due", (await wallsNow()).length === 2);
// [§9.195] i pulsanti della colonna: copia e incolla (al centro della vista),
// annulla, taglia
const pickWalls = () => page.evaluate(() => { const E = window.__editor; E.ed.sel = new Set(E.scene.map.instances.filter((e) => /^(mura|porta)_/.test(e.object))); });
await page.keyboard.press("Digit1"); await page.waitForTimeout(100);
await pickWalls();
await click(btn3("copy").x, btn3("copy").y);
await click(btn3("paste").x, btn3("paste").y);
check("Copia e Incolla: quattro tratti", (await wallsNow()).length === 4);
await click(btn3("undo").x, btn3("undo").y);
check("Annulla: di nuovo due", (await wallsNow()).length === 2);
await pickWalls();
await click(btn3("cut").x, btn3("cut").y);
check("Taglia: nessuno", (await wallsNow()).length === 0);
await click(btn3("undo").x, btn3("undo").y);
check("Annulla: tornano", (await wallsNow()).length === 2);
// [§9.195] il campo come nel gioco: la terra col grano e le file di spighe
const field = await page.evaluate(() => {
  const E = window.__editor, e = { object: "campo", x: 4000, y: 1200, scale_x: 1, scale_y: 1, rotation: 0, side: "red" };
  E.scene.add([e]);
  const i = E.scene.instOf(e);
  return { sprite: i.sprite_index, rows: (i.crop_rows || []).length, ears: (i.crop_rows || []).reduce((n, ps) => n + ps.parts.length, 0) };
});
res.campo = field;
check("il campo: campo_grano e le spighe", field.sprite === "campo_grano" && field.rows > 5 && field.ears > 100);
await page.evaluate(() => window.__editor.openTemplate("sk_padus"));
await page.waitForFunction(() => window.__editor.ed.label && window.__editor.scene.map.width === 7000 && !window.__editor.ed.loading, null, { timeout: 120000 })
  .catch(async () => { const C7 = await page.evaluate(() => window.__editor.confirmLayout()); await click(...at(C7.buttons[1])); });
await page.waitForFunction(() => window.__editor.scene.map.width === 7000 && !window.__editor.ed.loading, null, { timeout: 120000 });
// ([§9.198] sulle mappe dell'editor nessuno riceve i 3 lavoratori: due lavoratori blu messi a mano)
await page.evaluate(() => {
  const E = window.__editor, b = E.scene.map.instances.find((e) => e.object === "centro" && e.side === "blue");
  E.scene.map.cpu.style = "static";
  const I = (object, x, y, extra = {}) => ({ object, x, y, scale_x: 1, scale_y: 1, rotation: 0, ...extra });
  E.scene.add([I("miniera_oro", 2000, 3000), I("ally_omino", b.x - 60, b.y + 230, { side: "blue" }), I("ally_omino", b.x + 60, b.y + 230, { side: "blue" })]);
});
const nTest = await page.evaluate(() => window.__editor.scene.map.instances.length);
await click(btn3("test").x, btn3("test").y);
await page.waitForURL(/room=custom/, { timeout: 30000 });
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
await page.waitForTimeout(1500);
const game = await page.evaluate(() => { const G = window.__game, w = G.world; return { room: w.room, enemy: w.exists("enemy_centro"), eco: w.exists("enemy_eco"), omini: [...w.all("ally_omino")].length, test: G.pause.testMode, style: G.g.sk && G.g.sk.style }; });
res.prova = game;
check("la partita di prova (§9.198: senza i 3 lavoratori)", game.room === "custom" && game.enemy && game.eco && game.omini === 0 && game.test && game.style === "static");
const still = await page.evaluate(() => {
  const G = window.__game, w = G.world, c = w.all("enemy_centro").next().value, en0 = { ...G.g.en };
  G.advance(1800);
  const workers = [...w.all("enemy_omino")];
  const out = { workers: workers.length, jobs: workers.filter((o) => o.woodwork || o.goldwork || o.stonework || o.foodwork || o.buildwork || o.fieldwork).length,
                spent: ["food", "wood", "gold", "stone"].filter((k) => G.g.en[k] !== en0[k]), sites: w.number("enemy_fondamenta"), prod: !!c.prodUntil,
                soldiers: [...w.all("enemy_unit")].length - workers.length };
  // le reazioni: un guerriero alleato a 300 px dal centro, un lavoratore colpito
  const a = w.create("ally_warrior", c.x + 300, c.y + 60), life0 = a.life, o = workers[0];
  o.hit = 1;
  G.advance(240);
  out.arrows = !a.alive || a.life < life0;
  out.fled = o.fleeUntil > 0;
  return out;
});
res.statica = still;
check("CPU statica: i 2 lavoratori della mappa fermi, niente economia", still.workers === 2 && still.jobs === 0 && !still.spent.length && !still.sites && !still.prod && !still.soldiers);
check("CPU statica: reagisce (frecce del centro, fuga)", still.arrows && still.fled);
await page.evaluate(() => window.__game.pause.actions.menu());
await page.waitForURL(/room=editor/, { timeout: 30000 });
await page.waitForFunction(() => window.__editor && window.__editor.ready && !window.__editor.ed.loading && window.__editor.scene.map.width === 7000, null, { timeout: 120000 });
check("Torna all'editor: la mappa com'era", await page.evaluate((n) => { const E = window.__editor; return E.scene.map.instances.length === n && E.dirty() && E.scene.map.cpu.style === "static"; }, nTest));

// [§9.196] su uno schermo basso la colonna scorre: la rotella sopra la
// colonna, poi la freccia su
await page.setViewportSize({ width: 1024, height: 600 }); await page.waitForTimeout(400);
const LS = await page.evaluate(() => window.__editor.layout());
check("schermo basso: la colonna scorre", LS.maxScroll > 0 && !!LS.down && LS.buttons.some((b) => b.hidden));
await page.mouse.move((LS.col[0] + LS.col[2]) / 2, (LS.col[1] + LS.col[3]) / 2);
await page.mouse.wheel(0, 120); await page.waitForTimeout(200);
const sc1 = await page.evaluate(() => window.__editor.ed.colScroll);
await click(LS.up[0], LS.up[1]);
const sc2 = await page.evaluate(() => window.__editor.ed.colScroll);
check("la rotella e la freccia su", sc1 > 0 && sc2 < sc1);
await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(400);

// Indietro, Non salvare: il menu. [§9.285] In CI (grafica emulata) un clic
// poteva andare perso (la CI su main del 2 dicembre: la pagina restava
// nell'editor): si aspetta la conferma prima di cliccare e, se dopo un po'
// si e' ancora nell'editor, si riprova (al piu' tre volte)
const L5 = await page.evaluate(() => window.__editor.layout());
for (let n = 0; n < 3 && !/room=menu/.test(page.url()); n++) {
  if (!(await page.evaluate(() => !!(window.__editor && window.__editor.ed.confirm)).catch(() => false))) {
    await click(L5.back[0], L5.back[1]);
    await page.waitForFunction(() => window.__editor && !!window.__editor.ed.confirm, null, { timeout: 5000 }).catch(() => {});
  }
  const C5 = await page.evaluate(() => window.__editor && window.__editor.ed.confirm ? window.__editor.confirmLayout() : null).catch(() => null);
  if (C5) await click(...at(C5.buttons[1]));
  await page.waitForURL(/room=menu/, { timeout: 8000 }).catch(() => {});
}
await page.waitForURL(/room=menu/, { timeout: 20000 });
check("Non salvare: il menu", true);

// [§9.198] la password: una mappa protetta nel browser; aprendola nell'editor
// la chiede (sbagliata: resta fuori; giusta: si apre)
await page.goto(`${base}/index.html?room=editor`);
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
const lockedId = await page.evaluate(async () => {
  const ms = await import("/src/mapstore.js"), mf = await import("/src/mapfile.js");
  const I = (side, x, y) => ({ object: "centro", x, y, scale_x: 1, scale_y: 1, rotation: 0, side });
  return ms.saveMap({ ...mf.newMap({ name: "Chiusa" }), instances: [I("red", 1000, 1000), I("blue", 5000, 5000)], lock: mf.lockOf("segreto") });
});
await page.evaluate((id) => { window.__editor.openSaved(id); }, lockedId);
await page.waitForSelector('.net-panel [data-net="unlock"]');
await page.fill('.net-panel [data-net="password"]', "sbagliata");
await page.locator('.net-panel [data-net="unlock"]').click(); await page.waitForTimeout(200);
check("password sbagliata: resta chiusa", await page.evaluate(() => !!document.querySelector('.net-panel [data-net="unlock"]') && window.__editor.scene.map.name !== "Chiusa"));
await page.fill('.net-panel [data-net="password"]', "segreto");
await page.locator('.net-panel [data-net="unlock"]').click();
await page.waitForFunction(() => window.__editor.scene.map.name === "Chiusa" && !window.__editor.ed.loading, null, { timeout: 60000 });
check("password giusta: si apre, col lucchetto", await page.evaluate(() => !!window.__editor.scene.map.lock && !document.querySelector(".net-panel")));
await page.evaluate(async (id) => { await (await import("/src/mapstore.js")).deleteMap(id); }, lockedId);

// [§9.203] in Edifici il municipio (rosso, non una partenza) e la casa coi
// suoi stili: S due volte, il terzo (c3s); con "Sposta" S passa al quarto;
// la tavolozza "Natura" con le foto delle macchie
const L6 = await page.evaluate(() => window.__editor.layout());
const b6 = (key) => L6.buttons.find((q) => q.key === key);
await click(b6("insert").x, b6("insert").y);
await page.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 120000 });
await page.evaluate(() => { const E = window.__editor; E.ed.sym.insert = "none"; E.ed.sideFilter = "red"; E.view.zoomAt(1.6, 640, 360); E.view.centre(3000, 3000); });
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.buildings]));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells.find((q) => q.i === 0)));
await click(640, 300);
await click(...mid(P.cells.find((q) => q.i === 2)));
await page.mouse.move(820, 300); await page.keyboard.press("KeyS"); await page.keyboard.press("KeyS");
await click(820, 300);
const placed6 = () => page.evaluate(() => { const S = window.__editor.scene; return S.map.instances.filter((e) => e.hall || e.object === "casa").map((e) => ({ o: e.object, hall: !!e.hall, side: e.side, sprite: e.sprite || null, look: S.instOf(e).sprite_index })); });
const p6 = await placed6();
res.edifici = p6;
check("il municipio rosso: un centro con hall, non una partenza", p6.some((e) => e.o === "centro" && e.hall && e.side === "red" && e.look === "cc_spr")
  && (await page.evaluate(() => window.__editor.scene.starts())) === 2);
check("la casa: S, S, il terzo stile", p6.some((e) => e.o === "casa" && e.sprite === "c3s" && e.look === "c3s"));
await click(b6("select").x, b6("select").y);
await page.evaluate(() => { const E = window.__editor; E.ed.sel = new Set(E.scene.map.instances.filter((e) => e.object === "casa")); });
await page.mouse.move(640, 600); await page.keyboard.press("KeyS"); await page.waitForTimeout(150);
check("Sposta: S cambia lo stile della casa", (await placed6()).some((e) => e.o === "casa" && e.sprite === "c4s" && e.side === "red"));
await click(b6("insert").x, b6("insert").y);
// (§9.222: la scheda "Natura" non c'e' piu', le foto delle macchie restano nell'atlas)
check("Natura: le foto delle macchie nell'atlas", await page.evaluate(async () => {
  const m = await (await fetch("assets/atlas.json")).json();
  return ["burst_erba1", "burst_grano1", "chiazzaparticellare", "fiori_prato", "fiori_papaveri", "fiori_papaveri_erba", "fiori_gialli_erba"].every((n) => m.sprites["ed_natura_" + n]);
}));
if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/natura.png" });

// [§9.204] il fiume finito (Invio) toglie gli alberi coi piedi nell'acqua:
// un bosco, un fiume di tre punti che lo attraversa; Ctrl+Z rimette fiume e
// alberi insieme
await page.evaluate(() => {
  const E = window.__editor, list = [];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) list.push({ object: "albero", x: 2400 + i * 100, y: 2700 + j * 90, scale_x: 1, scale_y: 1, rotation: 0, sprite: "alb1" });
  E.scene.add(list);
  E.ed.sym.line = "none";
  E.view.zoomAt(3.5, 640, 360); E.view.centre(3000, 2950);
});
await click(b6("line").x, b6("line").y);
await page.evaluate(() => { window.__editor.ed.line.kind = "river"; window.__editor.ed.lsel = null; });
const trees6 = () => page.evaluate(() => window.__editor.scene.map.instances.filter((e) => e.object === "albero" && e.y >= 2700).length);
const rivers6 = () => page.evaluate(() => window.__editor.scene.map.rivers.length);
const t0 = await trees6(), r0 = await rivers6();
for (const [x, y] of [[1900, 2650], [2900, 2650], [2900, 3300]]) await click(...(await toScreen([x, y])));
await page.keyboard.press("Enter"); await page.waitForTimeout(200);
const t1 = await trees6();
check("il fiume toglie gli alberi nell'acqua", (await rivers6()) === r0 + 1 && t1 < t0 && t0 - t1 >= 8);
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(200);
check("Ctrl+Z: fiume e alberi insieme", (await rivers6()) === r0 && (await trees6()) === t0);
res.fiumeAlberi = [t0, t1];

// [§9.205-§9.206] la nebbia in Regia (§9.222; prima in Natura): il banco, in fondo alla scheda; il
// riquadro sopra il pannello: densita' a 50% e ampiezza a 900 per quelli
// nuovi; messo, con "Sposta" la velocita' a 120 px/s (2 px a passo);
// Ctrl+Z la rimette
await page.keyboard.press("Escape"); await page.waitForTimeout(100);
await click(b6("insert").x, b6("insert").y);
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.start]));
for (let k = 0; k < 6; k++) {
  P = await page.evaluate(() => window.__editor.palette());
  if (!P.next) break;
  await click((P.next[0] + P.next[2]) / 2, (P.next[1] + P.next[3]) / 2);
}
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.cells[P.cells.length - 1]));
let FL = await page.evaluate(() => window.__editor.fogLayout());
check("Regia: il banco di nebbia, col riquadro delle impostazioni", !!FL && FL.groups.map((g) => g.key).join() === "density,speed,range");
const fg = (key) => FL.groups.find((q) => q.key === key);
await click(...slAt(fg("density"), 4, 1)); // (§9.237: gli slider; FOG_SETTINGS: 1 -> 0,5)
await click(...slAt(fg("range"), 4, 2)); // (600 -> 900)
await page.evaluate(() => { window.__editor.ed.sym.insert = "none"; });
await click(700, 300);
const banks = () => page.evaluate(() => window.__editor.scene.map.instances.filter((e) => e.object === "nebbia_banco").map((e) => e.fog || null));
check("il banco nuovo con le sue impostazioni", JSON.stringify(await banks()) === JSON.stringify([{ density: 0.5, range: 900 }]));
await click(b6("select").x, b6("select").y);
await page.evaluate(() => { const E = window.__editor; E.ed.sel = new Set(E.scene.map.instances.filter((e) => e.object === "nebbia_banco")); });
FL = await page.evaluate(() => window.__editor.fogLayout());
await click(...slAt(fg("speed"), 4, 3)); // (1 -> 2)
check("Sposta: la velocita' del banco scelto", JSON.stringify(await banks()) === JSON.stringify([{ density: 0.5, speed: 2, range: 900 }]));
await page.keyboard.down("Control"); await page.keyboard.press("KeyZ"); await page.keyboard.up("Control"); await page.waitForTimeout(150);
check("Ctrl+Z: la velocita' di prima", JSON.stringify(await banks()) === JSON.stringify([{ density: 0.5, range: 900 }]));

// [§9.314] il riquadro dello strumento si trascina dove non ci sono comandi:
// la mano sul titolo, la freccia su una scheda; trascinato in alto, le schede
// funzionano li'; il posto resta nel browser; in alto a destra non copre
// "Indietro"; premuto su una scheda non si sposta
await click(b6("insert").x, b6("insert").y);
const lay = () => page.evaluate(() => window.__editor.layout());
const cur = () => page.evaluate(() => document.querySelector("canvas").style.cursor);
let PL = await lay();
const P0 = PL.panel, gx = (P0[0] + P0[2]) / 2, gy = P0[1] + 30;
await page.mouse.move(gx, gy); await page.waitForTimeout(150);
const grabHere = (await cur()) === "grab";
P = await page.evaluate(() => window.__editor.palette());
await page.mouse.move(...mid(P.tabs[1])); await page.waitForTimeout(150);
check("la mano solo dove non ci sono comandi", grabHere && (await cur()) !== "grab");
const dragFrom = async (x, y, ddx, ddy) => {
  await page.mouse.move(x, y); await page.waitForTimeout(100); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(x + (ddx * k) / 8, y + (ddy * k) / 8); await page.waitForTimeout(40); }
  await page.mouse.up(); await page.waitForTimeout(200);
};
await dragFrom(gx, gy, 120, -400);
PL = await lay();
check("trascinato: il riquadro segue", Math.abs(PL.panel[0] - P0[0] - 120) < 2 && Math.abs(PL.panel[1] - P0[1] + 400) < 2);
check("il posto nel browser", await page.evaluate(() => { const v = JSON.parse(localStorage.getItem("535.editor.panel")); return Math.abs(v.dx - 120) < 2 && Math.abs(v.dy + 400) < 2; }));
P = await page.evaluate(() => window.__editor.palette());
await click(...mid(P.tabs[TAB.resources]));
check("le schede nel posto nuovo", (await page.evaluate(() => window.__editor.ed.cat)) === TAB.resources);
const PB = (await lay()).panel;
await dragFrom(...mid(P.tabs[TAB.units]), 200, 200);
check("da una scheda non si trascina", JSON.stringify((await lay()).panel) === JSON.stringify(PB));
await dragFrom((PB[0] + PB[2]) / 2, PB[1] + 30, 3000, -3000);
PL = await lay();
check("in alto a destra: dentro, Indietro scoperto", PL.panel[1] >= 9 && PL.panel[2] <= W - 89);
if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + "/riquadro.png" });

console.log(JSON.stringify(res));
if (errs.length) console.log(errs.slice(0, 5));
ok = ok && errs.length === 0;
console.log(ok ? "ok" : "NON VA");
await browser.close();
process.exit(ok ? 0 : 1);
