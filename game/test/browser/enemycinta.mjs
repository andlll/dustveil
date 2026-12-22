// Prova nel browser della CPU con le mura nuove (§9.355, richiesta
// dell'autore: la CPU ripara e rifa' le mura nuove e nella schermaglia ne
// tira una cinta attorno al centro). Una schermaglia (stile difensivo), la
// CPU con le scorte piene e il piano della cinta fatto subito:
//   cinta     = i gruppi si costruiscono tutti (cantieri nemici finiti dai
//               lavoratori), con torrette, pezzi e almeno una porta, e
//               nessun cantiere resta
//   facce     = la faccia esterna di ogni pezzo guarda via dal centro
//   lavori    = finita la cinta i lavoratori lavorano ancora (escono dalle
//               porte o dai varchi)
//   rifatti   = un pezzo, una torretta e una porta distrutti tornano
//               cantieri e poi mura uguali (stessi estremi, stesso disegno)
//   riparato  = un pezzo a meta' vita torna su (riparazione dei lavoratori)
//   vittoria  = le mura non contano fra gli edifici della conquista
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/enemycinta.mjs [room]
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const [room = "sk_padus"] = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript((room) => { localStorage.setItem("535.skirmish", JSON.stringify({ map: room, fog: "none", style: "defensive" })); }, room);
await page.goto(`${base}/index.html?room=${room}&nostart=1&seed=3`);
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 180000 });

const r = await page.evaluate(() => {
  const G = window.__game, w = G.world, g = G.g, SQ3 = Math.sqrt(3);
  G.advance(30);
  const home = w.all("enemy_centro").next().value;
  const fill = () => Object.assign(g.en, { stone: 9000, gold: 9000, wood: 9000, food: 9000 });
  fill();
  const ring = G.cinta.ring(home);
  g.en.ring = ring;
  const out = { groups: ring.groups.length, R: Math.round(ring.R) };
  const sites = () => w.number("enemy_cinta_muro_fond") + w.number("enemy_cinta_torre_fond") + w.number("enemy_cinta_porta_fond");
  let k = 0;
  for (; k < 60000; k += 500) {
    G.advance(500); fill();
    if (g.en.ring.next >= ring.groups.length && !sites()) break;
  }
  out.steps = k;
  out.next = g.en.ring.next;
  out.sites = sites();
  out.n = { t: w.number("enemy_cinta_torre"), m: w.number("enemy_cinta_muro"), g: w.number("enemy_cinta_porta") };
  // le facce: l'esterna via dal centro
  out.badFaces = 0;
  for (const m of w.all("enemy_cinta_muro")) {
    const L = Math.hypot(m.bx - m.ax, (m.by - m.ay) * SQ3), dx = (m.bx - m.ax) / L, dy = (m.by - m.ay) * SQ3 / L;
    let n = [-dy, dx]; if (n[1] < 0) n = [-n[0], -n[1]];
    const face = (home.x - m.ax) * n[0] + (home.y - m.ay) * SQ3 * n[1] < 0 ? "est" : "int";
    if (!m.mname.endsWith("_" + face)) out.badFaces++;
  }
  // i lavoratori lavorano ancora
  G.advance(1500);
  out.working = [...w.all("enemy_omino")].filter((o) => o.woodwork || o.goldwork || o.stonework || o.foodwork || o.fieldwork || o.action === 2 || o.action === 3 || o.action === 4 || o.action === 5 || o.action === 8).length;
  out.workers = w.number("enemy_omino");
  // la vittoria: le mura non contano (gli edifici nemici meno le mura)
  out.walls = [...w.all("cinta")].filter((c) => c.object.startsWith("enemy_")).length;
  // rifatti: un pezzo (non accanto alla porta), una torretta, una porta
  const key = (x, y) => Math.round(x) + "," + Math.round(y);
  const pick = (o) => [...w.all(o)].sort((a, b) => a.id - b.id)[0];
  const victims = [pick("enemy_cinta_muro"), pick("enemy_cinta_torre"), pick("enemy_cinta_porta")].filter(Boolean);
  const want = victims.map((v) => ({ o: v.object, k: v.ck === "t" ? key(v.x, v.y) : key(v.ax, v.ay) + "|" + key(v.bx, v.by), mname: v.mname || null }));
  for (const v of victims) v.life = 0;
  G.advance(30);
  out.lost = (g.en.lost || []).length;
  let sawSites = 0;
  for (k = 0; k < 30000; k += 250) {
    G.advance(250); fill();
    sawSites = Math.max(sawSites, sites());
    if (!(g.en.lost || []).length && !sites()) break;
  }
  out.rebuildSteps = k;
  out.sawSites = sawSites;
  out.rebuilt = want.map((q) => [...w.all(q.o)].some((i) => (i.ck === "t" ? key(i.x, i.y) : key(i.ax, i.ay) + "|" + key(i.bx, i.by)) === q.k && (i.mname || null) === q.mname));
  // riparato: un pezzo a meta' vita
  const m = pick("enemy_cinta_muro");
  m.life = Math.round(m.slife / 2);
  const l0 = m.life;
  for (k = 0; k < 6000 && m.life < m.slife; k += 250) { G.advance(250); fill(); }
  out.repair = [l0, m.life, m.slife];
  // la vittoria: tolti tutti gli edifici nemici tranne le mura, si vince
  // (senza la regia, che rimetterebbe subito un cantiere)
  for (const e of [...w.all("enemy_eco")]) w.destroy(e);
  for (const b of [...w.all("enemy_build")]) if (!b.ck) w.destroy(b);
  G.advance(90);
  out.wallsLeft = [...w.all("cinta")].filter((c) => c.object.startsWith("enemy_")).length;
  out.victory = g.victory === 1;
  return out;
});
const checks = {
  cinta: r.groups >= 6 && r.next === r.groups && r.sites === 0 && r.n.t >= 6 && r.n.m >= 6 && r.n.g >= 1,
  facce: r.badFaces === 0,
  lavori: r.working >= 2,
  rifatti: r.lost === 3 && r.sawSites >= 1 && r.rebuilt.every(Boolean),
  riparato: r.repair[1] > r.repair[0],
  vittoria: r.wallsLeft > 0 && r.victory,
  errori: errs.length === 0,
};
console.log(JSON.stringify({ ...r, errs: errs.slice(0, 3) }));
console.log(JSON.stringify(checks));
await browser.close();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
