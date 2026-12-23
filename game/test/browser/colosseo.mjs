// [§9.369] Prova nel browser del Colosseo (colosseo.js), su una mappa
// dell'editor con lui al centro (il suo gruppo d'atlas si carica con la mappa):
//   posti    30 civili mandati col clic destro: tutti al lavoro, sparsi
//            attorno all'ellisse e a contatto con lei (niente zappate a vuoto)
//   pietra   quella tolta al Colosseo e' quella zappata; arriva al magazzino
//   stadi    lo sprite cambia ogni 1000 di pietra
//   limite   a 1000: colosseo_rovina, il grido, nessuno zappa piu'; il clic
//            destro dei civili non li fa lavorare
//   salvata  la partita salvata e ricaricata: resta la rovina, con le fette
// SHOTS=cartella: le foto. Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/colosseo.mjs
import { join } from "node:path";
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123", SHOTS = process.env.SHOTS;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
let ok = true;
const check = (name, v, more = "") => { console.log(v ? "ok  " : "NO  ", name, more === "" ? "" : JSON.stringify(more)); if (!v) ok = false; };
const ready = () => page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
const shot = async (n) => { if (SHOTS) { await page.evaluate(() => window.__game.loop.render()); await page.waitForTimeout(60); await page.screenshot({ path: join(SHOTS, n + ".png") }); } };

await page.goto(`${base}/index.html?room=menu`);
await ready();
await page.evaluate(async () => {
  const ms = await import("/src/mapstore.js"), mf = await import("/src/mapfile.js"), su = await import("/src/skuser.js"), sk = await import("/src/skirmish.js");
  const I = (object, x, y, more = {}) => ({ object, x, y, scale_x: 1, scale_y: 1, rotation: 0, ...more });
  const map = { ...mf.newMap({ name: "Colosseo" }), version: 1,
                instances: [I("centro", 1500, 3000, { side: "red" }), I("centro", 5300, 5300, { side: "blue" }), I("colosseo", 2800, 3000)] };
  const v = mf.validateMap(map, (await import("/src/editmap.js")).allowedObjects(), await (await fetch("assets/objects.json")).json());
  if (v.errors) throw new Error(v.errors.join(", "));
  const opts = { ...sk.loadSkirmish(), fog: "none", truce: 0 };
  await ms.putService(su.PLAY, { room: mf.testRoom(v.map), sk: su.skForMap(opts, v.map), name: v.map.name });
});
await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.evaluate(() => { location.search = "?room=custom&play=1&seed=4&nostart=1"; })]);
await ready();
await page.addStyleTag({ content: "#message{display:none !important}" });

const work = await page.evaluate(() => {
  const G = window.__game, w = G.world, cam = G.cam;
  G.advance(3);
  const input = w.input;
  for (const n of ["sk_manager", "enemy_unit"]) for (const e of [...w.all(n)]) w.destroy(e);
  Object.assign(G.g, { hint: 0, night: 0 });
  const C = [...w.all("colosseo")][0];
  w.create("magazzino", 2300, 3500); // (a sud-ovest)
  const list = [];
  for (let k = 0; k < 30; k++) list.push(w.create("ally_omino", 2000 + (k % 5) * 50, 3000 + Math.floor(k / 5) * 50));
  G.advance(5);
  window.__t = { list, click: (x, y) => {
    for (const u of w.all("ally_unit")) u.selected = 0;
    for (const u of list) u.selected = 1;
    G.g.sel = list.length; G.g.milsel = 0;
    cam.x = x - cam.w / 2; cam.y = y - cam.h / 2; G.advance(1);
    input.x = (x - cam.x) * cam.cssW / cam.w; input.y = (y - cam.y) * cam.cssH / cam.h;
    input.inside = true; input._mr[1] = true; G.advance(1);
    for (const u of list) u.selected = 0;
    G.g.sel = 0;
  } };
  const stone0 = G.g.stone;
  window.__t.click(C.x, C.y);
  const did = new Set(); let gapMax = 0, side = new Set();
  for (let s = 0; s < 3600; s++) {
    G.advance(1);
    for (const u of list) if (u.action === 5 && !did.has(u)) {
      did.add(u);
      // quanto manca alla maschera (non al rettangolo) verso il centro
      const d = Math.hypot(C.x - u.x, C.y - u.y); let g = 0;
      while (g < 200 && !w.overlap(u, u.x + (C.x - u.x) / d * g, u.y + (C.y - u.y) / d * g, C)) g++;
      gapMax = Math.max(gapMax, g);
      side.add((u.x < C.x ? "o" : "e") + (u.y < C.y ? "n" : "s"));
    }
  }
  const S = C.spots;
  let near = Infinity; for (const a of S.work) for (const b of S.work) if (a !== b) near = Math.min(near, Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)));
  return { did: did.size, gapMax, side: [...side], spots: [S.work.length, S.queue.length, near], stone: C.stone, home: G.g.stone - stone0, hands: list.reduce((n, u) => n + u.stone, 0), vis: C.visible };
});
check("tutti al lavoro", work.did === 30, work);
check("a contatto con l'ellisse", work.gapMax <= 14, work.gapMax);
check("tolta = in mano + consegnata", 5000 - work.stone === work.home + work.hands && work.home > 0, [5000 - work.stone, work.home, work.hands]);
await page.evaluate(() => { const G = window.__game, C = [...G.world.all("colosseo")][0]; G.cam.x = C.x - G.cam.w / 2; G.cam.y = C.y - G.cam.h / 2 - 80; });
await shot("stadio1");
for (const [k, stone] of [[2, 4000], [3, 3000], [4, 2000]]) {
  const s = await page.evaluate(([stone]) => {
    const G = window.__game, C = [...G.world.all("colosseo")][0];
    C.stone = stone + 3; let n = 0;
    while (C.stone > stone && n < 2000) { G.advance(1); n++; }
    G.advance(12);
    return C.sprite_index + " " + C.fette[10].sprite_index;
  }, [stone]);
  if (k === 2) await shot("cambio");
  await page.evaluate(() => window.__game.advance(60));
  check("stadio " + k, s === `colosseo_${k} colosseo_${k}#10`, s);
  await shot("stadio" + k);
}
const end = await page.evaluate(() => {
  const G = window.__game, w = G.world, { list } = window.__t, C = [...w.all("colosseo")][0];
  const soldier = w.create("ally_warrior", C.x - 520, C.y + 330); // (piu' lontano dei civili)
  C.stone = 1003; let n = 0;
  while (C.alive && n < 3000) { G.advance(1); n++; }
  G.advance(40);
  const d = [...w.all("dialogo_colosseo")][0], r = [...w.all("colosseo_rovina")][0];
  G.cam.x = r.x - G.cam.w / 2; G.cam.y = r.y - G.cam.h / 2 - 80; G.advance(1);
  return { died: !C.alive, text: d && d.testo, who: d && d.parlante === soldier && d.parlante.object, rovina: !!r && r.fette[10].sprite_index, quarry: w.number("stone_parent") };
});
await shot("limite");
check("al limite: la rovina e il grido", end.died && end.rovina === "colosseo_5#10" && /^Enough/.test(end.text || "") && end.who === "ally_warrior" && end.quarry === 0, end);
const after = await page.evaluate(() => {
  const G = window.__game, w = G.world, { list, click } = window.__t, r = [...w.all("colosseo_rovina")][0];
  G.advance(1500);
  const still = list.filter((u) => u.action === 5 || u.stonework).length, s0 = G.g.stone + list.reduce((n, u) => n + u.stone, 0);
  click(r.x, r.y); G.advance(900);
  return { still, work: list.filter((u) => u.action === 5 || u.stonework).length, more: G.g.stone + list.reduce((n, u) => n + u.stone, 0) - s0, dialog: w.number("dialogo_colosseo") + w.number("dialogo_colosseo_2"),
           inside: list.filter((u) => w.overlap(u, u.x, u.y, r)).length };
});
check("nessuno zappa piu', neanche col clic destro", after.still === 0 && after.work === 0 && after.more === 0 && after.dialog === 0 && after.inside === 0, after);
// senza militari grida un abitante (un altro Colosseo, tolto subito dopo)
const alone = await page.evaluate(() => {
  const G = window.__game, w = G.world;
  for (const u of [...w.all("ally_militare")]) { w.path.free(u); w.destroy(u); }
  const C = w.create("colosseo", 4300, 1500); C.stone = 1000; G.advance(3);
  const d = [...w.all("dialogo_colosseo_2")][0], who = d && d.parlante.object, n = w.number("dialogo_colosseo");
  if (d) w.destroy(d);
  for (const r of [...w.all("colosseo_rovina")]) if (r.x === 4300) w.destroy(r);
  G.advance(3);
  return { who, n };
});
check("senza militari grida un abitante", alone.who === "ally_omino" && alone.n === 0, alone);
const state = await page.evaluate(async () => {
  const s = JSON.stringify(window.__game.capture().state);
  await window.__pause.actions.saveGame();
  return s;
});
await page.goto(`${base}/index.html?room=custom&play=1&seed=4&nostart=1&load=slot`);
await ready();
const back = await page.evaluate(() => {
  const G = window.__game, w = G.world, s = JSON.stringify(G.capture().state), r = [...w.all("colosseo_rovina")];
  G.advance(100);
  return { s, n: r.length, fette: r[0] && r[0].fette.filter((f) => f.alive).length, quarry: w.number("stone_parent"), wall: w.path.costAt(Math.floor(2800 / 32), Math.floor(3000 / 32)) };
});
check("salvata e ricaricata uguale", back.s === state && back.n === 1 && back.fette === 24 && back.quarry === 0 && back.wall >= 1000, { ...back, s: back.s === state });
check("nessun errore nella pagina", errs.length === 0, errs);
await browser.close();
console.log(ok ? "tutto bene" : "QUALCOSA NON TORNA");
process.exit(ok ? 0 : 1);
