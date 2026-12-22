// Prova nel browser delle mura nuove inclinate (§9.337) nel match:
//   costruzione = la linea di due tratti (azione "cinta", come la linea tirata
//                 col tasto S) paga la pietra e lascia 2 cantieri di muro e 3
//                 di torretta; 4 civili li finiscono
//   porta       = la porta sul primo tratto lo divide (due pezzi e la porta),
//                 paga l'oro; [§9.353] e' un cantiere col varco chiuso,
//                 disegnato a tre stadi, che i civili finiscono; si apre (fotogramma 9) con un alleato vicino e
//                 si richiude (0) quando se ne va; [§9.345] un cavaliere
//                 che le arriva incontro la trova tutta su (9) a 50 px
//                 dalla linea della porta (prima ci passava sotto a meta')
//   torretta    = la torretta a meta' del secondo tratto: un cantiere in piu',
//                 il tratto diviso in due
//   presidio    = un arciere col clic destro entra nella torretta (1 posto),
//                 [§9.348] con la bandiera rossa; nella torretta nemica
//                 entra un arciere nemico vicino, la bandiera azzurra solo
//                 a torretta vista, e va giu' quando l'arciere esce
//   terreno     = [§9.338] su montagne e fiumi la linea non si puo' costruire,
//                 sull'erba libera si'
//   annulla     = [§9.353] Canc sul cantiere di una porta: l'oro torna e il
//                 tratto torna un pezzo solo
//   varianti    = [§9.353] gli stendardi rossi e blu sulla faccia esterna,
//                 i danni (sotto il 60 e il 30%), la torretta rovinata sotto
//                 il 50% (sempre la stessa), la faccia interna uguale
//   salvataggio = mura rosse e blu (anche coi cantieri) salvate e ricaricate:
//                 lo stato identico, 500 passi dopo nessun errore e le
//                 maschere tutte risolte
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/cinta.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const ready = () => page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
await page.goto(`${base}/index.html?room=match&nostart=1&seed=1`);
await ready();
const r = await page.evaluate(async () => {
  const G = window.__game, w = G.world, p = w.path, out = {};
  G.advance(2);
  for (const e of [...w.all("enemy_manager")]) w.destroy(e);
  Object.assign(G.g, { bloc1: 1, bloc2: 1, bloc3: 1, hint: 0, stone: 2000, gold: 1000, wood: 1000 });
  // il posto piu' libero
  let best = null;
  for (let gy = 40; gy < p.gh - 40; gy += 6) for (let gx = 40; gx < p.gw - 40; gx += 6) {
    let bad = 0;
    for (let dy = -20; dy <= 20; dy += 2) for (let dx = -30; dx <= 30; dx += 2) if (p.costAt(gx + dx, gy + dy) >= 1000) bad++;
    if (!best || bad < best.bad) best = { gx, gy, bad };
  }
  const CX = best.gx * 32 + 16, CY = best.gy * 32 + 16;
  for (const e of [...w.all("enemy")]) if (Math.abs(e.x - CX) + Math.abs(e.y - CY) < 2000) w.destroy(e);
  const civ = [];
  for (let k = 0; k < 4; k++) civ.push(w.create("ally_omino", CX - 100 + k * 40, CY + 200));
  G.advance(5);
  // due tratti: 15 gradi a terra verso destra in alto, poi 45 verso il basso
  const K = 1 / Math.sqrt(3), c15 = 0.9659258262890683, s15 = 0.25881904510252074, c45 = Math.SQRT1_2;
  const n0 = [CX - 500, CY], n1 = [n0[0] + 560 * c15, n0[1] - 560 * s15 * K], n2 = [n1[0] + 400 * c45, n1[1] + 400 * c45 * K];
  const stone0 = G.g.stone;
  w.act("cinta", { chain: [n0, n1, n2], faces: ["est", "est"], ids: civ.map((c) => c.id), mx: n0[0], my: n0[1] });
  G.advance(2);
  out.paid = stone0 - G.g.stone;
  out.fonds = [w.number("cinta_muro_fond"), w.number("cinta_torre_fond")];
  let steps = 0;
  while ((w.number("cinta_muro_fond") || w.number("cinta_torre_fond")) && steps < 30000) { G.advance(100); steps += 100; }
  out.built = [w.number("cinta_muro"), w.number("cinta_torre"), steps];
  // la porta sul primo tratto
  const m = [...w.all("cinta_muro")].sort((a, b) => a.x - b.x)[0];
  const gold0 = G.g.gold;
  w.act("cinta_porta", { id: m.id, t: 0.5, ids: civ.map((c) => c.id), mx: m.x, my: m.y });
  G.advance(2);
  { // [§9.353] il cantiere della porta: il varco chiuso, tre disegni
    const f = [...w.all("cinta_porta_fond")][0];
    const cell = () => p.costAt(Math.floor(f.x / 32), Math.floor(f.y / 32));
    out.gateFond = [!!f, cell(), [], 0];
    let k = 0, last = null;
    while (f.alive && k < 20000) {
      const l = G.cinta.look(f);
      if (l && l.spr !== last) { out.gateFond[2].push(l.spr.replace(/^cinta_porta_\w+?_(est|int)_/, "")); last = l.spr; }
      G.advance(10); k += 10;
    }
    out.gateFond[3] = k;
    for (const c of civ) if (c.alive) w.setPos(c, c.x, c.y + 1200); // (i costruttori lontani: vicini la terrebbero aperta)
    G.advance(60);
  }
  const gate = [...w.all("cinta_porta")][0];
  out.gate = [!!gate, gold0 - G.g.gold, w.number("cinta_muro"), gate && p.costAt(Math.floor(gate.x / 32), Math.floor(gate.y / 32))];
  const u = w.create("ally_warrior", gate.x, gate.y + 60);
  G.advance(60);
  out.near = gate.frame;
  w.destroy(u);
  G.advance(60);
  out.away = gate.frame;
  { // [§9.345] il cavaliere al galoppo, da 300 px davanti a 300 dietro
    const gc = [(gate.ax + gate.bx) / 2, (gate.ay + gate.by) / 2];
    const c = w.create("ally_cavaliere", gc[0], gc[1] + 300);
    G.advance(1);
    w.act("ordine", { ids: [c.id], x: gc[0], y: gc[1] - 300, over: true });
    let k = 0;
    while (c.y - gc[1] > 50 && k < 400) { G.advance(1); k++; }
    out.gallop = [gate.frame, k];
    w.destroy(c);
    G.advance(120);
  }
  { // [§9.353] Canc sul cantiere di una porta: l'oro torna, il tratto intero
    const m3 = [...w.all("cinta_muro")].sort((a, b) => b.x - a.x)[0], n0 = w.number("cinta_muro"), g0 = G.g.gold;
    w.act("cinta_porta", { id: m3.id, t: 0.5 });
    G.advance(2);
    const f = [...w.all("cinta_porta_fond")][0];
    const mid = [w.number("cinta_muro"), g0 - G.g.gold];
    f.selected = 1;
    w.fire(f, "keyPress46");
    G.advance(2);
    out.cancel = [mid, w.number("cinta_muro") - n0, G.g.gold - g0, w.number("cinta_porta_fond")];
  }
  { // [§9.353] le varianti: stendardi, danni, rovine
    const pc = [...w.all("cinta_muro")][0], tt = [...w.all("cinta_torre")][0], L = (i) => (G.cinta.look(i) || {}).spr;
    const at = (i, f) => { i.life = Math.round(i.slife * f); w.cintaVer = (w.cintaVer | 0) + 1; return L(i); };
    out.looks = { muro: [at(pc, 1), at(pc, 0.5), at(pc, 0.2)], torre: [at(tt, 1), at(tt, 0.4), at(tt, 0.3)] };
    at(pc, 1); at(tt, 1);
  }
  // la torretta a meta' del secondo tratto
  const m2 = [...w.all("cinta_muro")].sort((a, b) => b.x - a.x)[0];
  w.act("cinta_torretta", { id: m2.id, t: 0.5 });
  G.advance(2);
  out.turret = [w.number("cinta_muro"), w.number("cinta_torre_fond")];
  // il presidio
  const t = [...w.all("cinta_torre")][0];
  const a = w.create("ally_arciere", t.x + 30, t.y + 80);
  G.advance(5);
  a.selected = 1; G.g.sel = 1; G.g.milsel = 1; G.g.arcsel = 1;
  w.fire(t, "rightReleased");
  let s2 = 0; while (a.alive && s2 < 3000) { G.advance(20); s2 += 20; }
  const flagAt = (o, x, y) => [...w.all(o)].some((f) => Math.abs(f.x - x) < 1 && Math.abs(f.y - y) < 1);
  out.garrison = [!a.alive, t.npresidio, flagAt("flag_r", t.x, t.y - 140)];
  // [§9.338] il terreno: su montagne e fiumi la linea non si costruisce
  // (prima la prova guardava solo gli oggetti solidi), sull'erba si'
  const seg = (x, y) => [[x - 250 * c15, y + 250 * s15 * K], [x + 250 * c15, y - 250 * s15 * K]];
  let wet = 0, wetFree = 0;
  for (let y = 300; y < w.roomH - 300 && wet < 20; y += 97) for (let x = 300; x < w.roomW - 300 && wet < 20; x += 89) {
    if (!w.inTerrain(x, y, x, y)) continue;
    wet++; if (G.cinta.free(seg(x, y))) wetFree++;
  }
  out.terrain = [wet, wetFree, G.cinta.free(seg(CX, CY + 600))];
  // mura blu (dalla mappa) per il salvataggio
  G.cinta.spawn([{ side: "blue", nodes: [[CX + 700, CY + 400], [CX + 700 + 400 * c45, CY + 400 - 400 * c45 * K]], faces: ["int"], gates: [[0, 0.5]] }]);
  G.advance(50);
  { // [§9.348] il presidio della torretta nemica e la sua bandiera azzurra
    const bts = [...w.all("enemy_cinta_torre")];
    w.create("enemy_arciere", bts[0].x, bts[0].y + 150);
    // (entra nella prima torretta che lo chiama: una qualunque della catena)
    let k = 0; while (!bts.some((o) => o.npresidio === 1) && k < 3000) { G.advance(30); k += 30; }
    const bt = bts.find((o) => o.npresidio === 1) || bts[0];
    const hidden = bt.visible === true ? null : flagAt("flag_b", bt.x, bt.y - 140);
    bt.visible = true;
    G.advance(2);
    const shown = flagAt("flag_b", bt.x, bt.y - 140);
    bt.life = Math.floor(bt.slife * 0.2); // sotto il 25%: l'arciere esce, la bandiera va giu'
    G.advance(60);
    out.enemyGarrison = [k, hidden, shown, bt.npresidio, flagAt("flag_b", bt.x, bt.y - 140)];
    bt.life = bt.slife;
    G.advance(5);
    const bm = [...w.all("enemy_cinta_muro")][0], L = (i) => (G.cinta.look(i) || {}).spr;
    out.looks.blu = [L(bt), L(bm)];
    bm.life = Math.round(bm.slife * 0.5);
    out.looks.blu.push(L(bm));
    bm.life = bm.slife;
  }
  out.json = JSON.stringify(G.capture().state);
  out.n = w.number("cinta");
  await window.__pause.actions.saveGame();
  return out;
});
await page.goto(`${base}/index.html?room=match&load=slot&nostart=1`);
await ready();
const back = await page.evaluate(() => JSON.stringify(window.__game.capture().state));
const after = await page.evaluate(() => {
  const G = window.__game, w = G.world;
  G.advance(500);
  const bad = [...w.all("cinta")].filter((i) => !w.maskOf(i)).map((i) => i.object + ":" + String(i.mask_index).slice(0, 40));
  return { n: w.number("cinta"), masks: bad.length === 0, bad };
});
const checks = {
  costruzione: r.paid > 0 && r.fonds[0] === 2 && r.fonds[1] === 3 && r.built[0] === 2 && r.built[1] === 3,
  porta: r.gate[0] && r.gate[1] === 100 && r.gate[2] === 3 && r.gate[3] < 1000 && r.gateFond[0] && r.gateFond[1] >= 1000
    && r.gateFond[2].join() === "c1,c2,c3" && r.gateFond[3] < 20000 && r.near === 9 && r.away === 0 && r.gallop[0] === 9 && r.gallop[1] < 400,
  annulla: r.cancel[0][0] >= 3 && r.cancel[0][1] === 100 && r.cancel[1] === 0 && r.cancel[2] === 0 && r.cancel[3] === 0,
  varianti: /_est_rosso$/.test(r.looks.muro[0]) && /_est_rosso_d1$/.test(r.looks.muro[1]) && /_est_rosso_d2$/.test(r.looks.muro[2])
    && r.looks.torre[0] === "cinta_torre_rosso" && /^cinta_torre_rosso_r[12]$/.test(r.looks.torre[1]) && r.looks.torre[1] === r.looks.torre[2]
    && r.looks.blu[0] === "cinta_torre_blu" && /_int$/.test(r.looks.blu[1]) && /_int_d1$/.test(r.looks.blu[2]),
  torretta: r.turret[0] === 4 && r.turret[1] === 1,
  presidio: r.garrison[0] && r.garrison[1] === 1 && r.garrison[2],
  presidioNemico: r.enemyGarrison[0] < 3000 && r.enemyGarrison[1] !== true && r.enemyGarrison[2] && r.enemyGarrison[3] === 0 && !r.enemyGarrison[4],
  terreno: r.terrain[0] > 0 && r.terrain[1] === 0 && r.terrain[2],
  salvataggio: (r.json === back || console.log("stato diverso")) && after.n === r.n && after.masks,
  errori: errs.length === 0,
};
console.log(JSON.stringify({ paid: r.paid, fonds: r.fonds, built: r.built, gate: r.gate, gateFond: r.gateFond, cancel: r.cancel, looks: r.looks, near: r.near, away: r.away, gallop: r.gallop, turret: r.turret,
                             garrison: r.garrison, enemyGarrison: r.enemyGarrison, terrain: r.terrain, n: r.n, after, errs: errs.slice(0, 3) }));
console.log(JSON.stringify(checks));
await browser.close();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
