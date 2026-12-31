// [§9.399] Le piante nei salvataggi: erba, grano, fiori e schiuma non si
// scrivono filo per filo, ricrescono dal loro numero (plants.js). Per ogni
// room si gioca un poco, si costruisce una casa e una torre in mezzo
// all'erba (la torre poi si abbatte: l'erba li' non torna), si da' fuoco a
// un campo (a meta', le spighe nere) e a un altro del tutto; si salva, si
// ricarica e si confronta ogni particella (posto, misura, colore, eta',
// ordine di disegno): devono essere le stesse. Poi:
//   peso      nel file non c'e' nessuna pianta scritta per intero (a parte il
//             campo in fiamme)
//   di nuovo  salvata e ricaricata una seconda volta: ancora uguali
//   cambiata  una voce con un'altra impronta (la mappa o l'erba cambiate da un
//             aggiornamento): si carica lo stesso, senza erba nella casa
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/plants.mjs [room...]
//   (BASE=url se il gioco non e' su http://localhost:8123)
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.BASE || "http://localhost:8123";
const rooms = process.argv.slice(2).length ? process.argv.slice(2) : ["match", "lvl05", "lvl08"];
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let failed = false;

// l'impronta di tutte le piante e quante sono (nella pagina)
const PRINT = `window.__plants = () => {
  const P = window.__game.world.particles, out = {}; let h = 0x811c9dc5, n = 0;
  P.syncAll();
  const mix = (v) => { const s = String(v); for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193); };
  for (const s of P.systems) {
    if (s.cat !== "grass" || !s.parts.length || (s.kind && !s.kind.startsWith("foam")) || s.emitters.length) continue;
    // (le spighe in fiamme sono scritte per intero, al millesimo)
    const r = s.release ? (v) => Math.round(v * 1000) / 1000 : (v) => v;
    mix(s.id); mix(s.depth); mix(s.autoDraw); mix(s.kind || "");
    for (const q of s.parts) { n++; for (const v of [q.x, q.y, q.size, q.ang, q.ph, q.per, q.life, q.age, q.col]) mix(r(v)); mix(q.t.sprite || q.t.shape); mix(q.t.alpha[0]); }
  }
  return { n, h: (h >>> 0).toString(16), count: P.count === P.systems.reduce((a, s) => a + s.parts.length, 0) };
};`;

for (const room of rooms) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(PRINT);
  const ready = () => page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  const load = async () => { await page.goto(`${base}/index.html?room=${room}&load=slot&nostart=1`); await ready(); };
  await page.goto(`${base}/index.html?room=${room}&nostart=1&seed=1`);
  await ready();
  const A = await page.evaluate(async () => {
    const G = window.__game, w = G.world, P = w.particles, out = {};
    G.advance(300);
    const n0 = window.__plants().n;
    // il ciuffo piu' fitto lontano da tutto
    const free = (x, y) => w.nearest(x, y, "ally_build") && Math.hypot(w.nearest(x, y, "ally_build").x - x, w.nearest(x, y, "ally_build").y - y) > 300 && !w.inTerrain(x - 80, y - 80, x + 80, y + 80);
    const spots = [];
    for (const s of P.systems) if (s.cat === "grass" && s.parts.length > 20 && s.parts[0].t.sprite !== "spiga" && !s.kind) { const q = s.parts[s.parts.length >> 1]; if (free(q.x, q.y) && spots.every((o) => Math.hypot(o.x - q.x, o.y - q.y) > 400)) spots.push({ x: q.x, y: q.y }); }
    const [a, b] = spots;
    if (a) w.create("casa", a.x, a.y);
    if (b) { const t = w.create("torre", b.x, b.y); G.advance(5); t.life = 0; }
    G.advance(5);
    out.cut = n0 - window.__plants().n; out.spots = spots.length; out.house = a || null;
    const c = [...w.all("centro")][0] || { x: w.roomW / 2, y: w.roomH / 2 }, field = (k) => { const i = w.create("campo", c.x + 420 * k, c.y + 700); G.advance(2); return i; }, f = [field(-1)];
    f[0].onfire = 1; f[0].life = f[0].slife = 5000; G.advance(900); // bruciato: le spighe non ci sono piu'
    f.push(field(0)); field(1); // (creati adesso: prima, qualcuno poteva dargli fuoco)
    f[1].onfire = 1; f[1].life = f[1].slife = 5000; G.advance(740); // a meta': alcune gia' morte
    out.burnt = [f[0], f[1]].map((i) => i.crop_rows.reduce((s, r) => s + r.parts.length, 0));
    out.print = window.__plants();
    const st = G.capture().state;
    out.kb = Math.round(JSON.stringify(st).length / 1024); out.groups = st.plants.length;
    const src = JSON.stringify(st.particles);
    out.whole = (src.match(/[,[]99999999[,\]]/g) || []).length;
    await window.__pause.actions.saveGame();
    return out;
  });
  await load();
  const B = await page.evaluate(() => ({ print: window.__plants(), house: window.__game.world.number("casa") }));
  await page.evaluate(async () => { window.__game.advance(120); await window.__pause.actions.saveGame(); window.__p2 = window.__plants(); });
  const C1 = await page.evaluate(() => window.__p2);
  await load();
  const C2 = await page.evaluate(() => window.__plants());
  // un'altra impronta in tutte le voci: ripulita con le regole di inizio partita
  const D = await page.evaluate(async () => {
    const G = window.__game, d = G.capture(), s = await import("/src/save.js");
    for (const e of (Array.isArray(d.state.plants) ? d.state.plants : [])) if (e.sum !== undefined) { e.sum ^= 1; if (e.kept) delete e.kept; }
    await s.saveSlot(d);
    return { form: Array.isArray(d.state.plants) };
  });
  await load();
  const E = await page.evaluate(async (at) => {
    const G = window.__game, w = G.world, P = w.particles, { grassStop } = await import("/src/effects.js");
    let inside = 0;
    const house = at && w.nearest(at.x, at.y, "casa"), stop = house && grassStop(w, house);
    if (stop) for (const s of P.systems) if (s.cat === "grass" && !s.kind) for (const q of s.parts) if (q.t.sprite !== "spiga" && stop(q.x, q.y)) inside++;
    G.advance(60);
    return { inside, n: window.__plants().n };
  }, A.house);
  const checks = {
    "tolte dagli edifici": A.spots < 2 || A.cut > 0,
    "campi bruciati": A.burnt[0] === 0 && A.burnt[1] > 0,
    "uguali": A.print.h === B.print.h && A.print.n === B.print.n && B.print.count,
    "peso": A.whole === 0,
    "di nuovo": C1.h === C2.h && C1.n === C2.n,
    "cambiata": D.form && E.inside === 0 && E.n > 0,
    "errori": !errors.length,
  };
  const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  if (bad.length) failed = true;
  console.log(`${room.padEnd(12)} piante ${A.print.n} in ${A.groups} gruppi, tolte ${A.cut}, stato ${A.kb} KB  ${bad.length ? "NON VA: " + bad.join(", ") + " " + JSON.stringify({ A, B, C1, C2, D, E, errors }) : "uguali"}`);
  await page.close();
}
await browser.close();
console.log(failed ? "NON VA" : "ok");
process.exit(failed ? 1 : 0);
