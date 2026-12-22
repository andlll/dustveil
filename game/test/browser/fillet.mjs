// [§9.354] Prova nel browser della chiusura del giro delle mura col
// "fillet" (cintaplace.js filletPlan, cinta.js cintaAction e mergeAt):
//   fuso   = un muro aperto corto e una linea che arriva vicino alla sua
//            torretta in fondo senza stare su una delle 6 direzioni: lo snap
//            trova l'angolo sul prolungamento del muro; la torretta in fondo
//            si toglie, il prolungamento e' un cantiere che i civili
//            finiscono e poi e' un pezzo solo col muro (da Q all'angolo),
//            con la torretta nuova all'angolo (e quella all'inizio della
//            linea); paga anche il prolungamento
//   tratto = col muro lungo (il prolungato non sta nel disegno) il
//            prolungamento e' un tratto suo e la torretta vecchia resta
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/fillet.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(`${base}/index.html?room=match&nostart=1&seed=1`);
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
const r = await page.evaluate(() => {
  const G = window.__game, w = G.world, p = w.path, out = {};
  G.advance(2);
  for (const e of [...w.all("enemy_manager")]) w.destroy(e);
  Object.assign(G.g, { bloc1: 1, bloc2: 1, bloc3: 1, hint: 0, stone: 5000, gold: 1000, wood: 1000 });
  let best = null;
  for (let gy = 40; gy < p.gh - 40; gy += 6) for (let gx = 40; gx < p.gw - 40; gx += 6) {
    let bad = 0;
    for (let dy = -20; dy <= 20; dy += 2) for (let dx = -30; dx <= 30; dx += 2) if (p.costAt(gx + dx, gy + dy) >= 1000) bad++;
    if (!best || bad < best.bad) best = { gx, gy, bad };
  }
  const CX = best.gx * 32 + 16, CY = best.gy * 32 + 16, SQ3 = Math.sqrt(3), K = 1 / SQ3;
  for (const e of [...w.all("enemy")]) if (Math.abs(e.x - CX) + Math.abs(e.y - CY) < 2000) w.destroy(e);
  const civ = [];
  for (let k = 0; k < 4; k++) civ.push(w.create("ally_omino", CX - 100 + k * 40, CY + 250));
  G.advance(5);
  const c15 = 0.9659258262890683, s15 = 0.25881904510252074, c45 = Math.SQRT1_2;
  const key = (x, y) => Math.round(x * 4) + ":" + Math.round(y * 4);
  const turretAt = (x, y) => [...w.all("cinta_torre")].some((t) => key(t.x, t.y) === key(x, y));
  const run = (L, v) => {
    for (const i of [...w.all("cinta")]) w.destroy(i);
    G.advance(2);
    // il muro aperto da Q a T (15 gradi a terra), poi l'angolo X a v px oltre T
    const Q = [CX - 450, CY + 60], T = [Q[0] + L * c15, Q[1] - L * s15 * K];
    G.cinta.spawn([{ side: "red", nodes: [Q, T], faces: ["est"], gates: [] }]);
    G.advance(3);
    const X = [T[0] + v * c15, T[1] - v * s15 * K];
    // la linea arriva all'angolo da 45 gradi a terra (in alto a destra da S)
    const S = [X[0] - 300 * c45, X[1] + 300 * c45 * K];
    const f = G.cinta.fillet(S[0], S[1], T[0] + 6, T[1] - 4);
    const res = { f };
    if (!f) return res;
    const chain = [S, [f.x, f.y]].concat(f.merge ? [] : [T]);
    const faces = f.merge ? ["est"] : ["est", f.face];
    const stone0 = G.g.stone;
    w.act("cinta", { chain, faces, ids: civ.map((c) => c.id), mx: S[0], my: S[1], ...(f.merge ? { fillet: { t: f.t, p: f.p, x: f.x, y: f.y } } : {}) });
    G.advance(2);
    res.paid = stone0 - G.g.stone;
    res.oldTurretGone = !turretAt(T[0], T[1]);
    let k = 0;
    while ((w.number("cinta_muro_fond") || w.number("cinta_torre_fond")) && k < 30000) { G.advance(100); k += 100; }
    res.steps = k;
    res.turretAtX = turretAt(f.x, f.y);
    res.turretAtT = turretAt(T[0], T[1]);
    res.pieces = [...w.all("cinta_muro")].map((m) => [Math.round(m.ax), Math.round(m.ay), Math.round(m.bx), Math.round(m.by), Math.round(100 * m.life / m.slife)]);
    // il pezzo da Q all'angolo (fuso) c'e'?
    res.fused = [...w.all("cinta_muro")].some((m) => (key(m.ax, m.ay) === key(Q[0], Q[1]) && key(m.bx, m.by) === key(f.x, f.y)) || (key(m.bx, m.by) === key(Q[0], Q[1]) && key(m.ax, m.ay) === key(f.x, f.y)));
    res.dx = [Math.round(f.x - X[0]), Math.round(f.y - X[1])];
    res.n = [w.number("cinta_muro"), w.number("cinta_torre")];
    return res;
  };
  out.fuso = run(420, 90);
  out.tratto = run(600, 160);
  // (§9.354) da una torretta che c'e' si parte in tutte le direzioni (con
  // HALF + 12 la prova dei tratti a 15 e 75 gradi urtava la torretta stessa)
  for (const i of [...w.all("cinta"), ...civ]) w.destroy(i);
  G.advance(2);
  const N = [CX, CY];
  G.cinta.spawn([{ side: "red", nodes: [[N[0] - 420 * c15, N[1] + 420 * s15 * K], N], faces: ["est"], gates: [] }]);
  G.advance(2);
  out.nodo = {};
  // (non 195, il pezzo che c'e', ne' 165 e -135: a 30 gradi da lui i due muri si sovrappongono)
  for (const ang of [15, 45, 75, 105, 135, -15, -45, -75, -105]) {
    const a = ang * Math.PI / 180;
    out.nodo[ang] = G.cinta.free([N, [N[0] + Math.cos(a) * 400, N[1] - Math.sin(a) * 400 * K]]);
  }
  return out;
});
const a = r.fuso, b = r.tratto;
const checks = {
  fuso: !!a.f && a.f.merge && a.oldTurretGone && a.turretAtX && !a.turretAtT && a.fused && a.n[0] === 2 && a.n[1] === 3 && a.steps < 30000 && a.paid > 0,
  nodo: Object.values(r.nodo).every(Boolean),
  tratto: !!b.f && !b.f.merge && !b.oldTurretGone && b.turretAtX && b.turretAtT && b.n[0] === 3 && b.n[1] === 4,
  errori: errs.length === 0,
};
console.log(JSON.stringify({ fuso: a, tratto: b, nodo: r.nodo, errs: errs.slice(0, 3) }));
console.log(JSON.stringify(checks));
await browser.close();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
