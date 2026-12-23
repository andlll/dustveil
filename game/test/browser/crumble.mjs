// Prova nel browser del crollo degli edifici distrutti (§9.362), nel match:
//   crollo   per ogni edificio (del giocatore, nemico, cantiere), con la vita
//            a 0: l'immagine resta (crumbles) e scende fino a sparire, la
//            rovina sale da 0 a 1 di opacita', alla fine non resta niente
//   mura     (nuove) pezzi, torrette e porte di pietra e di legno, uno solo e tutti;
//            la loro barra della vita ha il colore della parte (§9.364)
//   niente   un edificio tolto senza essere distrutto (vita > 0) e un campo
//            bruciato non crollano
// SHOTS=cartella: le foto del crollo a piu' passi.
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/crumble.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(`${base}/index.html?room=match&nostart=1&seed=1`);
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
await page.addStyleTag({ content: "#message{display:none !important}" });
await page.evaluate(() => {
  const G = window.__game, w = G.world, p = w.path, cam = G.cam;
  G.advance(3);
  for (const d of [...w.all("parent_hint")]) w.destroy(d);
  for (const e of [...w.all("enemy")]) w.destroy(e);
  for (const u of [...w.all("ally_unit")]) { p.free(u); w.destroy(u); }
  Object.assign(G.g, { bloc1: 1, bloc2: 1, bloc3: 1, fogville: 0, night: 0 });
  let best = null;
  for (let gy = 30; gy < p.gh - 30; gy += 6) for (let gx = 30; gx < p.gw - 30; gx += 6) {
    let bad = 0;
    for (let dy = -24; dy <= 24; dy += 2) for (let dx = -36; dx <= 36; dx += 2) if (p.costAt(gx + dx, gy + dy) >= 1000) bad++;
    if (!best || bad < best.bad) best = { gx, gy, bad };
  }
  const X = best.gx * 32 + 16, Y = best.gy * 32 + 16;
  window.__at = [X, Y];
  cam.x = X - cam.w / 2; cam.y = Y - cam.h / 2; cam.clamp();
});
const res = {};
const RUIN = { casa: "casaruin", caserma: "casruin", stalla: "stalruin", magazzino: "magruin", barn: "barnruin", castello: "castelloruin",
  torre: "torreruin", chiesa: "chiesaruin", enemy_house: "casaruin", enemy_centro: "ccruin", enemy_castello: "castelloruin",
  enemy_mulino: "barnruin", enemy_torre: "torreruin", caserma_fond: null,
  mura_ori: null, mura_vert: null, porta_ori: null, enemy_mura_vert: null }; // (le mura vecchie)
for (const [obj, ruin] of Object.entries(RUIN)) {
  res[obj] = await page.evaluate(([obj, ruin]) => {
    const G = window.__game, w = G.world, [X, Y] = window.__at;
    const clean = () => { for (const n of ["ally_unit", "enemy_unit", "parent_hint", ruin]) if (n) for (const u of [...w.all(n)]) if (Math.abs(u.x - X) < 600) { if (u.goal_field !== undefined) w.path.free(u); w.destroy(u); } };
    clean();
    const i = w.create(obj, X, Y);
    i.visible = true;
    G.advance(3); i.visible = true;
    const before = G.crumbles().length;
    i.life = 0; G.advance(1);
    const born = G.crumbles().length - before, h = [], a = [];
    let steps = 0;
    const r = ruin && [...w.all(ruin)].find((q) => q.x === X && q.y === Y);
    while (G.crumbles().length && steps < 300) {
      const c = G.crumbles()[0]; h.push(G.crumbleFall(c)); if (r) a.push(w.ruinAlpha(r)); G.advance(1); steps++;
    }
    const up = (v) => v.every((x, k) => k === 0 || x >= v[k - 1]);
    const out = { nato: born, passi: steps, sceso: +h.at(-1).toFixed(2), rovina: ruin ? [a[0], a.at(-1)] : null };
    out.ok = !i.alive && born === 1 && steps > 50 && steps < 120 && up(h) && h[0] === 0 && h.at(-1) > 0.95
      && (ruin ? !!r && up(a) && a[0] === 0 && a.at(-1) === 1 && w.ruinAlpha(r) === 1 : true);
    clean();
    return out;
  }, [obj, ruin]);
}
// le mura nuove: pietra (pezzi, torrette, porta) e palizzata, tutte insieme e
// poi un pezzo da solo accanto a quelli in piedi
const spawn = (mat, side) => page.evaluate(([mat, side]) => {
  const G = window.__game, [X, Y] = window.__at, d = 330, e = d / Math.sqrt(3);
  const N = [[X - d, Y], [X, Y + e], [X + d, Y], [X, Y - e], [X - d, Y]];
  G.cinta.spawn([{ side, nodes: N, faces: ["est", "est", "int", "int"], gates: [[1, 0.5]], ...(mat ? { mat } : {}) }]);
  for (const i of G.world.all("cinta")) i.visible = true;
  G.advance(3);
  for (const i of G.world.all("cinta")) i.visible = true;
}, [mat, side]);
for (const [name, mat, side] of [["pietra", null, "red"], ["pietraBlu", null, "blue"], ["palizzata", "legno", "red"]]) {
  await spawn(mat, side);
  res[name] = await page.evaluate(() => {
    const G = window.__game, w = G.world, L = [...w.all("cinta")], kinds = [...new Set(L.map((i) => i.ck))].sort().join("");
    // [§9.364] la barra della vita: verde le mura del giocatore, azzurra le nemiche (era nera)
    const barre = [...new Set(L.map((i) => { let c = null; i.selected = 1; w.fire(i, "drawEnd", new Proxy({}, { get: (o, k) => (k === "lifeBar" ? (x, y, f, col) => { c = col; } : () => {}) })); i.selected = 0; return c; }))];
    const verde = barre.length === 1 && barre[0] === (L[0].object.startsWith("enemy_") ? 0xff8000 : 0x008000);
    const one = L.find((i) => i.ck === "m");
    one.life = 0; G.advance(1);
    const solo = G.crumbles().length;
    G.loop.render();
    for (const i of L) i.life = 0;
    G.advance(1);
    const tutti = G.crumbles().length;
    for (let k = 0; k < 6; k++) { G.advance(15); G.loop.render(); }
    G.advance(30);
    return { pezzi: L.length, kinds, barre, solo, tutti, restano: G.crumbles().length,
      ok: verde && L.length >= 5 && solo === 1 && tutti === L.length && G.crumbles().length === 0 && L.every((i) => !i.alive) };
  });
}
res.niente = await page.evaluate(() => {
  const G = window.__game, w = G.world, [X, Y] = window.__at;
  const c = w.create("casa", X, Y); G.advance(2); w.destroy(c); G.advance(1);
  const tolto = G.crumbles().length;
  const f = w.create("campo", X, Y); G.advance(2); f.life = 0; G.advance(2);
  return { tolto, campo: G.crumbles().length, ok: tolto === 0 && !f.alive && G.crumbles().length === 0 };
});
if (process.env.SHOTS) {
  for (const obj of (process.env.OBJ || "casa,caserma,castello,barn,torre,enemy_centro").split(",")) {
    await page.evaluate((obj) => {
      const G = window.__game, w = G.world, [X, Y] = window.__at;
      const i = w.create(obj, X, Y); i.visible = true; G.advance(3); i.visible = true; if (obj === "castello") { const u = w.create("ally_warrior", X + 330, Y + 60); window.__u = u; } window.__i = i;
    }, obj);
    for (const [k, n] of [[0, 0], [1, 14], [2, 20], [3, 20], [4, 20], [5, 20], [6, 90]]) {
      await page.evaluate(([k, n]) => { const G = window.__game; if (k === 1) window.__i.life = 0; if (n) G.advance(n); G.loop.render(); }, [k, n]);
      await page.waitForTimeout(60);
      await page.screenshot({ path: `${process.env.SHOTS}/${obj}_${k}.png`, clip: { x: 480, y: 130, width: 640, height: 540 } });
    }
    await page.evaluate(() => { const w = window.__game.world, [X] = window.__at; for (const q of [...w.instances]) if (/ruin/.test(q.object) && q.x === X) w.destroy(q); window.__game.advance(200); });
  }
}
if (process.env.SHOTS) for (const [name, mat, side] of [["mura", null, "red"], ["paliz", "legno", "red"]]) {
  await spawn(mat, side);
  for (const [k, n] of [[0, 0], [1, 14], [2, 14], [3, 14], [4, 14], [5, 60]]) {
    await page.evaluate(([k, n]) => {
      const G = window.__game;
      if (k === 1) for (const i of G.world.all("cinta")) i.life = i.ax !== undefined && i.ay < window.__at[1] - 20 ? i.life : 0;
      if (n) G.advance(n);
      G.loop.render();
    }, [k, n]);
    await page.waitForTimeout(60);
    await page.screenshot({ path: `${process.env.SHOTS}/${name}_${k}.png`, clip: { x: 400, y: 130, width: 800, height: 600 } });
  }
  await page.evaluate(() => { const w = window.__game.world; for (const i of [...w.all("cinta")]) w.destroy(i); window.__game.advance(3); });
}
if (process.env.SHOTS) {
  await spawn(null, "red");
  await page.evaluate(() => { const G = window.__game; for (const i of G.world.all("cinta")) { i.selected = 1; i.life = Math.round(i.slife * 0.7); } G.loop.render(); });
  await page.waitForTimeout(60);
  await page.screenshot({ path: `${process.env.SHOTS}/barre.png`, clip: { x: 400, y: 100, width: 800, height: 600 } });
}
const ok = Object.values(res).every((r) => r.ok) && !errs.length;
console.log(JSON.stringify({ res, errs }, null, 1));
console.log(ok ? "OK" : "FALLITO");
await browser.close();
process.exit(ok ? 0 : 1);
