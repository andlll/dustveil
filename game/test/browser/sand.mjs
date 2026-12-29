// Prova nel browser della sabbia (§9.388): il mare e la battigia si
// riconoscono solo in sk_salento (in lvl08 e lvl09 la sabbia e' lungo un
// fiume); cavalieri, fanti e un ariete che attraversano la spiaggia lasciano
// zoccoli, suole e solchi solo sulla sabbia, che si vedono sullo schermo e
// dopo HOLD + FADE passi non ci sono piu'; vicino alla riva si chiede il
// suono "onde" e non "fiume", e le onde si vedono: salgono sulla sabbia,
// diverse da un momento all'altro; con la qualita' bassa niente orme ne' onde.
// Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/sand.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let ok = true;
const check = (name, good, note = "") => { ok = ok && good; console.log((good ? "ok   " : "NON VA ") + name, note); };
async function open(room) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.errs = []; page.on("pageerror", (e) => page.errs.push(e.message));
  await page.goto(`${base}/index.html?room=${room}&nostart=1&seed=1`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  return page;
}
for (const room of ["lvl08", "lvl09"]) {
  const page = await open(room);
  const r = await page.evaluate(() => { const G = window.__game; G.advance(2); return { sabbia: G.beach.sandMap(G.world).grid.reduce((a, b) => a + b, 0), mare: G.beach.seaMap(G.world), onde: G.beach.shoreLines(G.world).length }; });
  check(`${room}: sabbia si', mare no`, r.sabbia > 1000 && r.mare === null && r.onde === 0 && !page.errs.length, JSON.stringify({ ...r, errs: page.errs }));
  await page.close();
}
const page = await open("sk_salento");
const r = await page.evaluate(async () => {
  const G = window.__game, w = G.world, cam = G.cam, B = G.beach, out = {};
  for (const e of [...w.all("enemy_eco")]) w.destroy(e);
  const heard = {}, amb = G.audio.ambient; G.audio.ambient = (n, l, p) => { heard[n] = [l, p]; };
  const view = (x, y) => { cam.follow = null; cam.x = x - cam.w / 2; cam.y = y - cam.h / 2; };
  G.settings.quality = "high"; G.settings.grass = true;
  view(3560, 4760); G.advance(20);
  out.battigia = B.seaMap(w).shore.length / 2;
  out.onde = heard.onde; out.fiume = heard.fiume;
  // tre file che vanno dal prato alla sabbia, verso il mare
  const U = [];
  for (let k = 0; k < 4; k++) U.push(w.create("ally_cavaliere", 3000 + k * 70, 4700), w.create("ally_warrior", 3230 + k * 50, 4600));
  const A = w.create("ally_ariete", 3330, 4830);
  G.advance(3);
  const go = (u, x, y) => G.commands.issue("ordine", { ids: [u.id], x, y, over: false }, w._stepNo + 1, 0);
  for (const u of U) go(u, u.x + 480, u.y); go(A, 3700, 4830);
  G.advance(230);
  const s = B.prints(w), sm = B.sandMap(w);
  const sand = (x, y) => sm.grid[Math.floor(y / 8) * sm.gw + Math.floor(x / 8)] === 1;
  out.segni = [0, 0, 0]; out.fuori = 0;
  for (let k = 0; k < s.n; k++) { out.segni[s.kind[k]]++; if (![[0, 0], [0, -6], [0, 6], [-6, 0], [6, 0]].some(([a, b]) => sand(s.x[k] + a, s.y[k] + b))) out.fuori++; } // (un'orma sta fino a 6 px dal punto in cui si guarda la sabbia)
  const shot = () => { G.loop.render(); const c = document.createElement("canvas"), src = document.querySelector("canvas"); c.width = src.width; c.height = src.height; const x = c.getContext("2d"); x.drawImage(src, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const diff = (a, b) => { let n = 0; for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 24) n++; return n; };
  // sullo schermo: la stessa vista con e senza i segni
  shot(); await new Promise((q) => setTimeout(q, 500));
  const a = shot(), n = s.n; s.n = 0; const b = shot(); s.n = n;
  out.diversi = diff(a, b);
  // le onde: la stessa vista senza (l'opzione dell'erba spenta) e in due momenti
  const ck = B.surfClock(w), t0 = ck.t, wave = (t) => { ck.t = t; return shot(); };
  const up = wave(9.5), away = wave(6.5);
  G.settings.grass = false; const none = wave(9.5); G.settings.grass = true;
  ck.t = t0;
  out.linee = B.shoreLines(w).length; out.ondeViste = [diff(up, none), diff(up, away)];
  for (const u of [...U, A]) if (u.alive) w.destroy(u);
  G.advance(B.PRINTS.HOLD + B.PRINTS.FADE + 1);
  out.restano = 0; for (let k = 0; k < s.n; k++) if (B.printLeft(s, k, w._stepNo) > 0) out.restano++;
  G.settings.quality = "low"; const m = s.n; const q = w.create("ally_cavaliere", 3500, 4700); G.advance(3); go(q, 3700, 4900); G.advance(60);
  out.bassa = s.n - m;
  G.audio.ambient = amb;
  return out;
});
check("sk_salento: la battigia", r.battigia > 1000, r.battigia);
check("le onde e non il fiume", r.onde[0] > 0.4 && r.onde[1] > 0 && r.fiume[0] === 0, JSON.stringify([r.onde, r.fiume]));
check("le onde salgono sulla riva", r.linee === 2 && r.ondeViste.every((n) => n > 3000), JSON.stringify([r.linee, r.ondeViste]));
check("suole, zoccoli e solchi", r.segni.every((n) => n > 10), JSON.stringify(r.segni));
check("solo sulla sabbia", r.fuori === 0, r.fuori);
check("si vedono", r.diversi > 300, r.diversi);
check("dopo un po' non ci sono piu'", r.restano === 0, r.restano);
check("con la qualita' bassa niente", r.bassa === 0, r.bassa);
check("nessun errore nella pagina", page.errs.length === 0, page.errs.slice(0, 2).join(" | "));
await browser.close();
process.exit(ok ? 0 : 1);
