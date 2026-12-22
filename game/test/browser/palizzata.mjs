// [§9.356] Prova nel browser della palizzata di legno (cinta.js cintaPaliz,
// cintadraw.js palizGeo, cintaplace.js in modo legno):
//   moduli  = una catena della mappa ("mat": "legno"): i pezzi senza
//             torrette, i pali del disegno a moduli (16 per modulo, il palo
//             del nodo una volta sola), un pezzo attaccato a una torretta di
//             pietra comincia fuori dalla sua faccia
//   linea   = la linea tirata (mura_placer col legno): i tratti lunghi un
//             numero intero di pali, il costo in legno, i cantieri; i civili
//             li finiscono e diventano pezzi di legno (legno 1, pietra 0)
//   capo    = la linea che finisce su un capo della palizzata vi si aggancia
//   fillet  = vicino al capo aperto di un pezzo, fuori dalle 6 direzioni: il
//             pezzo si prolunga fino all'angolo e finito si fonde con lui
//   fuoco   = acceso su un pezzo, brucia solo lui e lo consuma; il legno
//             della riparazione lo spegne
//   porta   = (§9.360) la porta di legno: Q sul pezzo, pagata col legno, il
//             cantiere a tre disegni, si apre per chi passa, brucia, Canc
//   snap    = (§9.359) la linea non si aggancia alle mura nemiche
//   nemica  = la palizzata nemica distrutta va fra le perdite da rifare, col
//             costo in legno
//   tasti   = (§9.357) con un civile scelto H apre la palizzata; P (non piu' H)
//             accende e spegne i suggerimenti
//   editor  = (§9.358) la scheda Mura di Inserisci; lo strumento col legno: la catena a clic (un numero
//             intero di pali per tratto), { side, mat: "legno", nodes } senza
//             facce, disegnata coi pezzi di legno; (§9.360) Q e il clic
//             mettono la porta di legno, un sentiero che passa la palizzata
//             ne fa un'altra; scelta e cancellata con Canc
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/palizzata.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(() => { localStorage.setItem("535.skirmish", JSON.stringify({ map: "sk_padus", fog: "none", style: "defensive" })); });
await page.goto(`${base}/index.html?room=sk_padus&nostart=1&seed=3`);
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
const r = await page.evaluate(() => {
  const G = window.__game, w = G.world, p = w.path, out = {};
  G.advance(2);
  Object.assign(G.g, { wood: 5000, stone: 5000, gold: 1000 });
  let best = null;
  for (let gy = 40; gy < p.gh - 40; gy += 6) for (let gx = 40; gx < p.gw - 40; gx += 6) {
    let bad = 0;
    for (let dy = -20; dy <= 20; dy += 2) for (let dx = -30; dx <= 30; dx += 2) if (p.costAt(gx + dx, gy + dy) >= 1000) bad++;
    if (!best || bad < best.bad) best = { gx, gy, bad };
  }
  const CX = best.gx * 32 + 16, CY = best.gy * 32 + 16, K = 1 / Math.sqrt(3), S = 12.1;
  for (const e of [...w.all("enemy_unit"), ...w.all("ally_unit")]) if (Math.abs(e.x - CX) + Math.abs(e.y - CY) < 2500) w.destroy(e);
  const dir = (deg) => [Math.cos(deg * Math.PI / 180), -Math.sin(deg * Math.PI / 180)];
  const walk = (S0, segs) => { const o = [S0]; let c = S0; for (const [deg, L] of segs) { const d = dir(deg); c = [c[0] + d[0] * L, c[1] + d[1] * L * K]; o.push(c); } return o; };
  const key = (x, y) => Math.round(x * 4) + ":" + Math.round(y * 4);
  const wipe = () => { for (const i of [...w.all("cinta")]) w.destroy(i); G.advance(2); };

  // ---- moduli: un "^" (16+ pali per lato), un pezzo da una torretta di pietra
  const hat = walk([CX - 500, CY + 100], [[45, 250], [-45, 250]]);
  G.cinta.spawn([{ side: "red", mat: "legno", nodes: hat }]);
  const st = walk([CX + 100, CY - 200], [[15, 400]]);
  G.cinta.spawn([{ side: "red", nodes: st, faces: ["est"], gates: [] }]);
  G.cinta.spawn([{ side: "red", mat: "legno", nodes: walk(st[1], [[45, 300]]) }]);
  G.advance(3);
  const net = G.cinta.net(), wood = net.recs.filter((q) => q.wood);
  out.moduli = {
    pezzi: w.number("cinta_paliz"), torrette: w.number("cinta_torre"),
    pali: wood.map((q) => q.geo.stakes),
    // all'apice del "^" un palo solo: uno dei due lati ne ha uno in meno
    apice: wood.filter((q) => key(q.bx, q.by) === key(hat[1][0], hat[1][1])).map((q) => q.geo.stakes),
    // dalla torretta: il primo palo fuori dalla faccia (i pali in meno del tratto)
    torre: wood.filter((q) => key(q.ax, q.ay) === key(st[1][0], st[1][1])).map((q) => q.geo.stakes),
  };
  wipe();

  // ---- linea: la linea tirata col legno
  const civ = [];
  for (let k = 0; k < 4; k++) civ.push(w.create("ally_omino", CX - 100 + k * 40, CY + 250));
  G.advance(3);
  // il piazzatore guidato a mano: premere in A, portare il mouse in B, rilasciare
  const drag = (A, B) => {
    const pl = w.create("mura_placer", A[0], A[1], { init: (s) => { s.wood = 1; s.armed = civ.map((c) => c.id); } });
    const beh = w.behaviours.mura_placer;
    w.mouse = { x: A[0], y: A[1] };
    beh.globalLeftPressed(pl, w);
    w.mouse = { x: B[0], y: B[1] };
    beh.step(pl, w);
    const plan = pl.plan && !pl.plan.short ? { chain: pl.plan.chain.map((c) => [c[0], c[1]]), len: pl.plan.len, fillet: !!pl.plan.fillet, cost: pl.cost, free: pl.free } : null;
    const wood0 = G.g.wood;
    beh.globalLeftReleased(pl, w);
    G.advance(2);
    return { plan, paid: wood0 - G.g.wood, placerGone: !pl.alive };
  };
  const A = [CX - 400, CY + 150], d45 = dir(45);
  const L1 = drag(A, [A[0] + d45[0] * 905, A[1] + d45[1] * 905 * K]);
  const lens = L1.plan ? L1.plan.chain.slice(1).map((c, k) => Math.hypot(c[0] - L1.plan.chain[k][0], (c[1] - L1.plan.chain[k][1]) * Math.sqrt(3))) : [];
  const sites = w.number("cinta_paliz_fond");
  let k = 0;
  while (w.number("cinta_paliz_fond") && k < 30000) { G.advance(100); k += 100; }
  const pz = [...w.all("cinta_paliz")];
  out.linea = { pezzi: lens.map((l) => Math.round(l)), pali: lens.map((l) => Math.round(l / S * 100) / 100), costo: L1.plan && L1.plan.cost, pagato: L1.paid,
                cantieri: sites, passi: k, finiti: pz.length, legno: pz.every((q) => q.legno === 1 && q.pietra === 0), libero: L1.plan && L1.plan.free };

  // ---- capo: dall'estremo della linea verso un punto accanto all'altro capo
  const E = L1.plan.chain[L1.plan.chain.length - 1];
  const B2 = [E[0] + 300, E[1] + 160];
  const L2 = drag(B2, [E[0] + 15, E[1] - 10]);
  out.capo = { agganciato: !!L2.plan && key(...L2.plan.chain[L2.plan.chain.length - 1]) === key(E[0], E[1]) };
  while (w.number("cinta_paliz_fond") && k < 60000) { G.advance(100); k += 100; }

  // ---- fillet: un pezzo aperto e una linea che arriva vicino al suo capo
  wipe();
  const Q = [CX - 300, CY + 300], T = walk(Q, [[15, 300]])[1];
  G.cinta.spawn([{ side: "red", mat: "legno", nodes: [Q, T] }]);
  G.advance(3);
  const X = walk(T, [[15, 90]])[1];
  const S0 = [X[0] - 300 * Math.SQRT1_2, X[1] + 300 * Math.SQRT1_2 * K];
  const F = drag(S0, [T[0] + 8, T[1] - 4]);
  while (w.number("cinta_paliz_fond") && k < 90000) { G.advance(100); k += 100; }
  const fused = [...w.all("cinta_paliz")].find((m) => key(m.ax, m.ay) === key(Q[0], Q[1]) || key(m.bx, m.by) === key(Q[0], Q[1]));
  out.fillet = { piano: F.plan && F.plan.fillet, pagato: F.paid, fuso: fused ? Math.round(Math.hypot(fused.bx - fused.ax, (fused.by - fused.ay) * Math.sqrt(3))) : 0,
                 pezzi: w.number("cinta_paliz") };

  // ---- fuoco: un pezzo acceso brucia da solo, gli altri no
  const all = [...w.all("cinta_paliz")];
  const f0 = all[0], life0 = f0.life;
  f0.onfire = 1;
  G.advance(600);
  out.fuoco = { calo: Math.round(life0 - f0.life), altri: all.filter((q) => q !== f0 && q.onfire === 1).length, fiamme: !!f0.fire_ps };
  f0.life = Math.min(f0.life, f0.slife - 50);
  for (const c of civ) if (c.alive) c.selected = 1;
  G.g.wood = 5000;
  // la riparazione col legno (il tasto destro sul pezzo: sendRepair, col mouse sul pezzo)
  w.mouse = { x: f0.x, y: f0.y };
  const beh = w.behaviours[f0.object];
  if (beh.rightReleased) beh.rightReleased(f0, w);
  let kk = 0;
  while (f0.alive && f0.onfire === 1 && kk < 6000) { G.advance(50); kk += 50; }
  out.fuoco.spento = f0.alive && f0.onfire === 0;

  // ---- [§9.360] porta: la porta di legno nel pezzo di palizzata (Q apre la
  // porta che scorre; l'azione "cinta_porta"), pagata col legno, il
  // cantiere (tre disegni), finita si apre per chi passa, brucia; Canc sul
  // cantiere rende il legno e il pezzo torna intero
  wipe();
  for (const c of civ) if (c.alive) w.setPos(c, CX - 100, CY + 250);
  G.cinta.spawn([{ side: "red", mat: "legno", nodes: walk([CX - 300, CY + 100], [[15, 520]]) }]);
  G.advance(3);
  const pz0 = [...w.all("cinta_paliz")][0];
  pz0.selected = 1;
  w.fire(pz0, "keyPress81");
  G.advance(1);
  const sl = [...w.all("cinta_slider")][0];
  out.porta = { slider: !!sl && sl.mode === "porta" && sl.only === pz0.id };
  if (sl) w.destroy(sl);
  pz0.selected = 0;
  const wd0 = G.g.wood;
  w.act("cinta_porta", { id: pz0.id, t: 0.5, ids: civ.map((c) => c.id), mx: pz0.x, my: pz0.y });
  G.advance(2);
  const gf = [...w.all("cinta_paliz_porta_fond")][0];
  out.porta.paid = wd0 - G.g.wood;
  out.porta.pezzi = w.number("cinta_paliz");
  out.porta.len = gf ? Math.round(Math.hypot(gf.bx - gf.ax, (gf.by - gf.ay) * Math.sqrt(3))) : 0;
  out.porta.chiusa = gf ? p.costAt(Math.floor(gf.x / 32), Math.floor(gf.y / 32)) >= 1000 : false;
  const looks = [];
  let kg = 0;
  while (gf && gf.alive && kg < 20000) { const l = G.cinta.look(gf); if (l && looks[looks.length - 1] !== l.spr) looks.push(l.spr); G.advance(10); kg += 10; }
  out.porta.cantieri = looks;
  for (const c of civ) if (c.alive) w.setPos(c, c.x, c.y + 1200);
  G.advance(60);
  const pg = [...w.all("cinta_paliz_porta")][0];
  out.porta.finita = !!pg && pg.legno === 1 && (G.cinta.look(pg) || {}).spr;
  if (pg) {
    out.porta.libera = p.costAt(Math.floor(pg.x / 32), Math.floor(pg.y / 32)) < 1000;
    const u = w.create("ally_warrior", pg.x, pg.y + 60);
    G.advance(60);
    out.porta.vicino = pg.frame;
    w.destroy(u);
    G.advance(60);
    out.porta.lontano = pg.frame;
    pg.onfire = 1; const l0 = pg.life;
    G.advance(100);
    out.porta.brucia = pg.life < l0;
    pg.onfire = 0;
  }
  { // Canc sul cantiere: il legno torna, un pezzo solo
    wipe();
    G.cinta.spawn([{ side: "red", mat: "legno", nodes: walk([CX - 300, CY + 100], [[45, 450]]) }]);
    G.advance(3);
    const q = [...w.all("cinta_paliz")][0], w0 = G.g.wood;
    w.act("cinta_porta", { id: q.id, t: 0.5 });
    G.advance(2);
    const f = [...w.all("cinta_paliz_porta_fond")][0], mid = [w.number("cinta_paliz"), w0 - G.g.wood];
    if (f) { f.selected = 1; w.fire(f, "keyPress46"); }
    G.advance(2);
    const one = [...w.all("cinta_paliz")];
    out.porta.canc = [mid, one.length, G.g.wood - w0, w.number("cinta_paliz_porta_fond"), one[0] && Math.round(Math.hypot(one[0].bx - one[0].ax, (one[0].by - one[0].ay) * Math.sqrt(3)))];
  }

  // ---- nemica: persa, da rifare in legno
  wipe();
  G.cinta.spawn([{ side: "blue", mat: "legno", nodes: walk([CX, CY + 200], [[45, 250]]) }]);
  G.advance(3);
  const en = [...w.all("enemy_cinta_paliz")][0];
  // ([§9.359] lo snap prende solo le tue mura: premendo a 10 px dal capo
  // della palizzata nemica o da una torretta nemica la linea parte dal mouse)
  G.cinta.spawn([{ side: "blue", nodes: walk([CX + 600, CY - 300], [[45, 400]]), faces: ["est"], gates: [] }]);
  G.advance(3);
  const et = [...w.all("enemy_cinta_torre")][0];
  const press0 = (P, wood) => {
    const pl = w.create("mura_placer", P[0], P[1], { init: (s) => { s.wood = wood ? 1 : 0; s.armed = civ.map((c) => c.id); } });
    w.mouse = { x: P[0], y: P[1] };
    w.behaviours.mura_placer.globalLeftPressed(pl, w);
    const got = [pl.sx, pl.sy, pl.snapId];
    w.destroy(pl);
    return got[0] === P[0] && got[1] === P[1] && !got[2];
  };
  out.snap = { paliz: press0([en.ax + 10, en.ay], true), torreLegno: press0([et.x + 10, et.y], true), torrePietra: press0([et.x + 10, et.y], false) };
  for (const o of [...w.all("enemy_cinta_torre"), ...w.all("enemy_cinta_muro")]) w.destroy(o);
  G.advance(2);
  const lost0 = (G.g.en && G.g.en.lost ? G.g.en.lost.length : 0);
  en.life = 0;
  G.advance(3);
  const lost = G.g.en && G.g.en.lost ? G.g.en.lost : [];
  const L = lost[lost.length - 1];
  out.nemica = { legno: en.legno, persa: lost.length === lost0 + 1 && L && L.o === "enemy_cinta_paliz", forma: L && L.shape && L.shape.legno === 1 && !L.shape.pietra };
  return out;
});
// ---- tasti (veri, dalla tastiera): H la palizzata, P i suggerimenti
await page.evaluate(() => {
  const G = window.__game, w = G.world;
  for (const p of [...w.all("mura_placer")]) w.destroy(p);
  const c = [...w.all("ally_omino")][0];
  for (const o of w.all("ally_omino")) o.selected = 0;
  c.selected = 1; w.g.sel = 1; w.g.wood = 5000;
  G.advance(5);
});
const press = async (k) => { await page.keyboard.down(k); await page.evaluate(() => window.__game.advance(1)); await page.keyboard.up(k); await page.evaluate(() => window.__game.advance(2)); };
const k0 = await page.evaluate(() => ({ hint: window.__game.g.hint, clicker: window.__game.world.number("palizzata_clicker") }));
await press("h");
const k1 = await page.evaluate(() => ({ hint: window.__game.g.hint, placer: [...window.__game.world.all("mura_placer")].filter((p) => p.wood === 1).length }));
await press("p");
const k2 = await page.evaluate(() => ({ hint: window.__game.g.hint }));
r.tasti = { clicker: k0.clicker, palizzata: k1.placer, hintH: k1.hint === k0.hint, hintP: k2.hint !== k1.hint };

// ---- editor: lo strumento "Mura" col legno
await page.goto(`${base}/index.html?room=editor`);
await page.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 120000 });
const reads = () => page.evaluate(() => window.__editor.reads);
const settle = async () => { const n = await reads(); await page.waitForFunction((n) => window.__editor.reads > n + 1, n, { timeout: 15000, polling: 10 }); };
const click = async (x, y) => { await page.mouse.move(x, y); await settle(); await page.mouse.down(); await settle(); await page.mouse.up(); await settle(); };
const key = async (k) => { await page.keyboard.press(k); await settle(); };
await page.mouse.move(640, 360); await key("Digit7");
// ([§9.358] le mura sono la scheda Mura di Inserisci: il 7 la apre, una
// scheda di oggetti torna a Inserisci, l'ultima scheda torna alle mura)
const midR = (q) => [(q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2];
const tabs0 = await page.evaluate(() => ({ tool: window.__editor.ed.tool, tabs: window.__editor.cintaLayout().tabs, col: window.__editor.layout().buttons.filter((b) => b.kind === "tool").map((b) => b.key) }));
await click(...midR(tabs0.tabs[2]));
const tabs1 = await page.evaluate(() => ({ tool: window.__editor.ed.tool, cat: window.__editor.ed.cat }));
const P9 = await page.evaluate(() => window.__editor.palette());
await click(...midR(P9.tabs[P9.tabs.length - 1]));
const tabs2 = await page.evaluate(() => window.__editor.ed.tool);
const tabsOk = tabs0.tool === "cinta" && !tabs0.col.includes("cinta") && tabs0.tabs.length === P9.tabs.length && tabs1.tool === "insert" && tabs1.cat === 2 && tabs2 === "cinta";
await page.evaluate(() => { window.__editor.ed.cinta.mat = "legno"; });
const toScreen = ([x, y]) => page.evaluate(([x, y]) => { const v = window.__editor.view; return [(x - v.x) / v.scale, (y - v.y) / v.scale]; }, [x, y]);
const c0 = await page.evaluate(() => window.__editor.view.toRoom(500, 420));
const K3 = 1 / Math.sqrt(3), at = (p, deg, L) => [p[0] + Math.cos(deg * Math.PI / 180) * L, p[1] - Math.sin(deg * Math.PI / 180) * L * K3];
const p1 = at(c0, 45, 250), p2 = at(p1, -15, 300);
await click(...(await toScreen(c0)));
await click(...(await toScreen(p1)));
await click(...(await toScreen(p2)));
await key("Enter");
const ed1 = await page.evaluate(() => {
  const E = window.__editor, l = E.scene.map.cinte || [], e = l[l.length - 1];
  const net = E.scene.cintaNet;
  return { n: l.length, e: e && JSON.parse(JSON.stringify(e)), tool: E.ed.tool, wood: net ? net.recs.filter((q) => q.wood && q.geo).length : -1 };
});
// ([§9.360] la porta di legno: Q apre il modo porta anche qui, il clic la
// mette sul secondo tratto; un sentiero che passa il primo ne fa un'altra)
await key("KeyQ");
const gate = await page.evaluate(() => window.__editor.ed.cgate);
await click(...(await toScreen([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2])));
await key("KeyQ");
const gQ = await page.evaluate(() => { const l = window.__editor.scene.map.cinte || []; return JSON.parse(JSON.stringify(l[l.length - 1].gates || [])); });
const lineBtn = await page.evaluate(() => window.__editor.layout().buttons.find((q) => q.key === "line"));
await click(lineBtn.x, lineBtn.y);
await page.evaluate(() => { window.__editor.ed.line.kind = "road2"; window.__editor.ed.lsel = null; window.__editor.ed.sym.line = "none"; });
const mid = [(c0[0] + p1[0]) / 2, (c0[1] + p1[1]) / 2];
await click(...(await toScreen([mid[0] - 20, mid[1] - 70])));
await click(...(await toScreen([mid[0] + 20, mid[1] + 60])));
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await key("Enter");
const gR = await page.evaluate(() => { const E = window.__editor, l = E.scene.map.cinte || []; return { gates: JSON.parse(JSON.stringify(l[l.length - 1].gates || [])), roads: (E.scene.map.roads || []).length, porte: E.scene.cintaNet ? E.scene.cintaNet.recs.filter((q) => q.wood && q.k === "g" && q.geo).length : -1 }; });
await key("Escape"); await key("Digit7");
await page.waitForFunction(() => window.__editor.ed.tool === "cinta", null, { timeout: 15000 }); // (sulla CI il 7 arriva tardi)
await page.evaluate(() => { const ed = window.__editor.ed; ed.cinta.mat = "legno"; ed.cgate = false; ed.cdraw = null; ed.csel = null; ed.cgsel = null; });
await settle();
// (la porta del sentiero si sceglie e Canc la toglie; poi la palizzata)
const gc = await page.evaluate(() => { const l = window.__editor.scene.map.cinte, e = l[l.length - 1], g = (e.gates || []).find((q) => q[0] === 0), [A, B] = e.nodes; return g ? [A[0] + (B[0] - A[0]) * g[1], A[1] + (B[1] - A[1]) * g[1]] : A; });
await click(...(await toScreen(gc))); // (al centro della porta: il tratto 0 sale, il nodo in basso e' il primo)
const gsel = await page.evaluate(() => !!window.__editor.ed.cgsel && window.__editor.ed.cgsel.seg === 0);
await key("Delete");
const gDel = await page.evaluate(() => { const l = window.__editor.scene.map.cinte || []; return JSON.parse(JSON.stringify(l[l.length - 1].gates || [])); });
await click(...(await toScreen(at(c0, 45, 125)))); // (a meta': vicino al nodo un clic comincia una catena)
const sel = await page.evaluate(() => !!window.__editor.ed.csel && window.__editor.ed.csel.mat === "legno");
await key("Delete");
const left = await page.evaluate(() => (window.__editor.scene.map.cinte || []).length);
r.editor = { ...ed1, gate, gQ, gR, gsel, gDel, sel, left, errs: errs.length, tabs: tabsOk };

const fails = [];
const m = r.moduli;
if (m.pezzi !== 3 || m.torrette !== 2) fails.push(`moduli: ${m.pezzi} pezzi, ${m.torrette} torrette (3, 2)`);
if (!(m.apice.length === 2 && Math.abs(m.apice[0] - m.apice[1]) === 1)) fails.push(`apice: pali ${m.apice} (un lato uno in meno)`);
if (!(m.torre.length === 1 && m.torre[0] < 300 / 12.1)) fails.push(`dalla torretta: ${m.torre} pali (meno di ${Math.round(300 / 12.1)})`);
const l = r.linea;
if (!(l.pezzi.length === 2 && l.pali.every((q) => Math.abs(q - Math.round(q)) < 0.02))) fails.push(`linea: tratti ${l.pezzi} (${l.pali} pali: interi, due tratti)`);
if (!(l.costo > 0 && l.pagato === l.costo)) fails.push(`linea: costo ${l.costo}, pagato ${l.pagato}`);
if (!(l.cantieri === 2 && l.finiti === 2 && l.legno)) fails.push(`linea: ${l.cantieri} cantieri, ${l.finiti} finiti, legno ${l.legno}`);
if (!r.capo.agganciato) fails.push("capo: la linea non si aggancia al capo della palizzata");
const f = r.fillet;
if (!(f.piano && f.pagato > 0 && f.fuso > 300 && f.fuso < 420)) fails.push(`fillet: piano ${f.piano}, pagato ${f.pagato}, pezzo fuso ${f.fuso} (300-420)`);
const fu = r.fuoco;
if (!(fu.calo >= 40 && fu.altri === 0 && fu.fiamme)) fails.push(`fuoco: calo ${fu.calo} (>= 40), altri accesi ${fu.altri}, fiamme ${fu.fiamme}`);
if (!fu.spento) fails.push("fuoco: la riparazione col legno non lo spegne");
const n = r.nemica;
if (!(n.legno === 1 && n.persa && n.forma)) fails.push(`nemica: legno ${n.legno}, persa ${n.persa}, forma ${n.forma}`);
const pt = r.porta;
if (!pt.slider) fails.push("porta: Q sul pezzo di palizzata non apre la porta che scorre");
if (!(pt.paid === 60 && pt.pezzi === 2 && Math.abs(pt.len - 207) <= 1 && pt.chiusa)) fails.push(`porta: pagato ${pt.paid} (60), pezzi ${pt.pezzi} (2), lunga ${pt.len} (207), varco chiuso ${pt.chiusa}`);
if (!(pt.cantieri.length === 3 && pt.cantieri.every((s, k) => s.endsWith("_c" + (k + 1))))) fails.push(`porta: cantieri ${pt.cantieri}`);
if (!(pt.finita && /^paliz_porta_\w+_rosso$/.test(pt.finita) && pt.libera)) fails.push(`porta: finita ${pt.finita}, libera ${pt.libera}`);
if (!(pt.vicino > 0 && pt.lontano === 0)) fails.push(`porta: si apre ${pt.vicino}, si richiude ${pt.lontano}`);
if (!pt.brucia) fails.push("porta: non brucia");
if (!(pt.canc[0][0] === 2 && pt.canc[0][1] === 60 && pt.canc[1] === 1 && pt.canc[2] === 0 && pt.canc[3] === 0 && Math.abs(pt.canc[4] - 450) <= 1)) fails.push(`porta: Canc ${JSON.stringify(pt.canc)}`);
const sn = r.snap;
if (!(sn && sn.paliz && sn.torreLegno && sn.torrePietra)) fails.push(`snap: si aggancia alle mura nemiche ${JSON.stringify(sn)}`);
const ks = r.tasti;
if (!(ks.clicker === 1 && ks.palizzata === 1 && ks.hintH && ks.hintP)) fails.push(`tasti: ${JSON.stringify(ks)} (H: la palizzata, non i suggerimenti; P: i suggerimenti)`);
const ed = r.editor, segs = ed.e ? ed.e.nodes.slice(1).map((b, k) => Math.hypot(b[0] - ed.e.nodes[k][0], (b[1] - ed.e.nodes[k][1]) * Math.sqrt(3)) / 12.1) : [];
if (!(ed.n === 1 && ed.e && ed.e.mat === "legno" && !ed.e.faces && !ed.e.gates && ed.e.nodes.length === 3)) fails.push(`editor: catena ${JSON.stringify(ed.e)}`);
if (!segs.every((q) => Math.abs(q - Math.round(q)) < 0.1)) fails.push(`editor: tratti di ${segs.map((q) => q.toFixed(2))} pali (interi)`);
if (ed.wood !== 2) fails.push(`editor: ${ed.wood} pezzi di legno disegnati (2)`);
if (!ed.gate) fails.push("editor: Q non apre il modo porta sulla palizzata");
if (!(ed.gQ.length === 1 && ed.gQ[0][0] === 1)) fails.push(`editor: la porta col clic ${JSON.stringify(ed.gQ)} (sul tratto 1)`);
if (!(ed.gR.roads === 1 && ed.gR.gates.length === 2 && ed.gR.gates.some((g) => g[0] === 0) && ed.gR.porte === 2)) fails.push(`editor: il sentiero sulla palizzata ${JSON.stringify(ed.gR)} (una porta in piu', sul tratto 0)`);
if (!ed.tabs) fails.push("editor: la scheda Mura di Inserisci (il 7, le schede avanti e indietro, niente pulsante nella colonna)");
if (!(ed.gsel && ed.gDel.length === 1 && ed.gDel[0][0] === 1)) fails.push(`editor: la porta scelta ${ed.gsel}, dopo Canc ${JSON.stringify(ed.gDel)}`);
if (!ed.sel || ed.left !== 0) fails.push(`editor: scelta ${ed.sel}, rimaste ${ed.left} dopo Canc`);
if (errs.length) fails.push("errori: " + errs.slice(0, 3).join(" | "));
console.log(JSON.stringify(r));
await browser.close();
if (fails.length) { console.log("NO\n" + fails.join("\n")); process.exit(1); }
console.log("palizzata: ok");
