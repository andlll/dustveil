// [§9.397, segnalazione dell'autore] Nessuno gira su se stesso ("un soldato
// che si avvita"). Si contano i passi in cui un'unita', in cammino da 90
// passi, ha girato di oltre 540 gradi in tutto restando in meno di 40 px. I
// casi trovati cercando il difetto in tutte le unita':
//   lontano    un nemico visto a 480-640 px: guerriero, picchiere, cavaliere
//              ci vanno (il guerriero seguiva il campo dell'ultimo ordine)
//   sovrapposti tre soldati uno sull'altro, lo stesso nemico
//   ondata     arcieri nemici arrivati con l'ondata, un soldato a 560 px;
//              un cavaliere in fondo al campo dell'ondata con la meta oltre
//   bosco      dodici lavoratori mandati a dodici alberi, anche in mezzo al
//              bosco: nessuno resta senza portare legna
//   fiume      (livello 4) un edificio da incendiare, un nemico scelto e una
//              torre da presidiare oltre il fiume: si va alla riva e ci si ferma
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/spin.mjs
//   (BASE=url se il gioco non e' su http://localhost:8123)
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let failed = false;

async function open(room) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on("pageerror", (e) => { failed = true; console.log("ERRORE", e.message); });
  await page.goto(`${base}/index.html?room=${room}&nostart=1&seed=1`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  await page.evaluate(() => {
    const G = window.__game, w = G.world, T = window.__t = {};
    T.kill = (i) => { if (i && i.alive) { w.path.free(i); w.destroy(i); } };
    T.order = (us, x, y) => G.commands.issue("ordine", { ids: us.map((u) => u.id), x: Math.round(x), y: Math.round(y), over: true }, w._stepNo + 1, 0);
    // N passi: per ogni unita' i passi in cui gira sul posto
    T.watch = (us, N, each) => {
      const h = us.map(() => []), spin = us.map(() => 0);
      for (let k = 0; k < N; k++) {
        if (each) each(k);
        G.advance(1);
        us.forEach((u, n) => {
          if (!u.alive) return;
          const q = h[n], last = q[q.length - 1];
          q.push([u.x, u.y, u.direction, u.action === 1 ? (last ? Math.abs(((u.direction - last[2] + 540) % 360) - 180) : 0) : -1]);
          if (q.length > 90) q.shift();
          if (q.length === 90 && q.every((e) => e[3] >= 0) && q.reduce((a, e) => a + e[3], 0) > 540 && Math.hypot(u.x - q[0][0], u.y - q[0][1]) < 40) spin[n]++;
        });
      }
      return spin;
    };
    T.hold = (e, x, y) => { e.action = 0; e.warwork = 0; e.life = e.slife; e.comp = 0; w.setPos(e, x, y); };
  });
  return page;
}
const MAX = 60; // passi: un intoppo breve fra due unita' che si urtano ci sta
function report(rows) {
  for (const [name, spin, ok, info] of rows) {
    const bad = Math.max(...spin) > MAX || !ok;
    if (bad) failed = true;
    console.log(`${name.padEnd(34)} giri ${String(Math.max(...spin)).padStart(4)}  ${info}${bad ? "  NON VA" : ""}`);
  }
}

const field = await open("sk_silva");
report(await field.evaluate(() => {
  const G = window.__game, w = G.world, T = window.__t, out = [], X = 3000, Y = 3300;
  for (const i of [...w.all("enemy_eco")]) w.destroy(i);
  for (const i of [...w.all("enemy_unit")]) T.kill(i);
  for (const n of ["albero", "miniera_oro", "stone_parent"]) for (const i of [...w.all(n)]) if (Math.abs(i.x - X) < 1000 && Math.abs(i.y - Y) < 500) T.kill(i);
  G.advance(5);
  const touch = (us, e) => us.filter((u) => u.alive && w.distanceToInstance(u, e) < 40).length;
  for (const type of ["ally_warrior", "ally_picchiere", "ally_cavaliere"]) for (const [d, n] of [[480, 1], [560, 1], [640, 1], [480, 3]]) {
    const us = Array.from({ length: n }, (_, q) => w.create(type, X + 6 * q, Y));
    G.advance(4);
    if (n > 1) us.forEach((u, q) => w.setPos(u, X + 6 * q, Y)); else { T.order(us, X + 80, Y); G.advance(90); }
    // chi lo vede: un ariete accanto al nemico, fermo
    const ex = Math.round(us[0].x + d), e = w.create("enemy_picchiere", ex, Y), v = w.create("ally_ariete", ex, Y - 150);
    const spin = T.watch(us, 300, () => { T.hold(e, ex, Y); T.hold(v, ex, Y - 150); for (const u of us) u.life = u.slife; });
    out.push([`${n > 1 ? "sovrapposti" : "lontano"} ${type} ${d}`, spin, touch(us, e) > 0, `arrivati ${touch(us, e)}/${n}`]);
    for (const i of [...us, e, v]) T.kill(i);
    G.advance(3);
  }
  for (const role of [31, 32]) {
    const us = [0, 1, 2].map((q) => w.create("enemy_arciere", X + 6 * q, Y));
    G.advance(2);
    us.forEach((u, q) => { w.setPos(u, X + 6 * q, Y); u.role = role; u.flow_field = w.path.flowField(w.path.goalField(X, Y, true)); });
    const e = w.create("ally_picchiere", X + 560, Y);
    const spin = T.watch(us, 300, () => { T.hold(e, X + 560, Y); for (const u of us) u.life = u.slife; });
    const near = us.filter((u) => w.distanceToInstance(u, e) < 420).length;
    out.push([`ondata enemy_arciere ruolo ${role}`, spin, near > 0, `a tiro ${near}/3`]);
    for (const i of [...us, e]) T.kill(i);
    G.advance(3);
  }
  const c = w.create("enemy_cavaliere", X, Y);
  G.advance(2);
  Object.assign(c, { role: 31, action: 1, dirox: X + 600, diroy: Y, flow_field: w.path.flowField(w.path.goalField(X + 60, Y, true)) });
  const spin = T.watch([c], 300);
  out.push(["ondata enemy_cavaliere oltre", spin, c.x > X + 400 && c.action === 0, `avanti di ${Math.round(c.x - X)} px, fermo ${c.action === 0}`]);
  T.kill(c);
  return out;
}));
report(await field.evaluate(() => {
  const G = window.__game, w = G.world, T = window.__t, hall = [...w.all("centro")][0];
  for (const i of [...w.all("ally_omino")]) T.kill(i);
  const trees = [...w.all("albero")].sort((a, b) => Math.hypot(a.x - hall.x, a.y - hall.y) - Math.hypot(b.x - hall.x, b.y - hall.y)).slice(0, 60);
  const us = Array.from({ length: 12 }, (_, q) => w.create("ally_omino", hall.x + 150 + 40 * (q % 6), hall.y + 200 + 40 * Math.floor(q / 6)));
  G.advance(20);
  us.forEach((u, q) => T.order([u], trees[q * 5].x, trees[q * 5].y));
  const cut = us.map(() => 0);
  const spin = T.watch(us, 1800, () => us.forEach((u, q) => { if (u.wood > 0) cut[q] = 1; }));
  return [["bosco ally_omino", spin, cut.every(Boolean), `con la legna ${cut.filter(Boolean).length}/12`]];
}));
await field.close();

const river = await open("lvl04");
report(await river.evaluate(() => {
  const G = window.__game, w = G.world, T = window.__t, out = [], hall = [...w.all("centro")][0] || [...w.all("ally_build")][0];
  G.advance(5);
  const x0 = hall.x + 300, y0 = hall.y + 300, dist = (a) => Math.hypot(a.x - hall.x, a.y - hall.y);
  const far = [...w.all("enemy_build")].filter((e) => !w.path.reachable(x0, y0, e.x, e.y + 130)).sort((a, b) => dist(a) - dist(b))[0];
  const tower = w.create("torre", far.x - 260, far.y), foe = w.create("enemy_picchiere", far.x, far.y + 260);
  G.advance(2);
  const fx = foe.x, fy = foe.y;
  for (const [type, t, what] of [["ally_warrior", far, "fuoco"], ["ally_picchiere", far, "fuoco"], ["ally_arciere", foe, "attacco"], ["ally_warrior", foe, "attacco"], ["ally_arciere", tower, "presidio"]]) {
    const us = [0, 1, 2, 3].map((q) => w.create(type, x0 + 50 * q, y0));
    G.advance(20);
    const from = Math.min(...us.map((u) => Math.hypot(u.x - t.x, u.y - t.y)));
    T.order(us, t.x, t.y);
    const spin = T.watch(us, 900, () => { T.hold(foe, fx, fy); for (const u of us) u.life = u.slife; });
    const to = Math.max(...us.map((u) => Math.hypot(u.x - t.x, u.y - t.y))), still = us.filter((u) => u.action === 0).length;
    out.push([`fiume ${type} ${what}`, spin, to < from && still === 4, `da ${Math.round(from)} a ${Math.round(to)} px, fermi ${still}/4`]);
    for (const u of us) T.kill(u);
    G.advance(3);
  }
  return out;
}));
await browser.close();
console.log(failed ? "NON VA" : "ok");
process.exit(failed ? 1 : 0);
