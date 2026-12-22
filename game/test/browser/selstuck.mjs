// [§9.335, segnalazione dell'autore: "oggetti alleati che, se distrutti
// mentre selezionati, non rilasciano il click del mouse rendendo impossibile
// selezionare qualunque altra cosa"] Prova nel browser, coi clic veri:
// 1. caserma selezionata (i suoi pulsanti di produzione), poi distrutta: un
//    clic su una casa la sceglie (prima i pulsanti restavano e nessun
//    edificio si sceglieva piu'). Succede solo se era l'unica caserma: il
//    "clic fuori" di un'altra caserma toglieva i pulsanti; la mappa ne ha
//    gia', e la prova le toglie;
// 2. lo stesso col castello (e senza altri castelli);
// 3. un soldato selezionato, il puntatore sul pulsante "Aggressivo", il
//    soldato muore: global.sele torna 0 e il rettangolo sceglie un civile
//    (prima sele restava 2: niente deselezione ne' rettangolo);
// 4. torre selezionata con un arciere dentro, il puntatore sul pulsante
//    d'uscita, la torre crolla: sele torna 0.
// (Il centro ha la stessa correzione dei pulsanti; senza un altro centro
// pero' la partita finisce, e con un altro centro il suo clic fuori li
// toglieva gia'.)
//
//   python3 -m http.server 8123 --directory game &
//   node game/test/browser/selstuck.mjs
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(`${base}/index.html?room=match&nostart=1&seed=1`);
await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
// con nostart la partita non parte e il canvas resta nascosto (index.html:
// visibility hidden fino alla partenza): i clic veri passerebbero sotto
await page.evaluate(() => { document.getElementById("game").style.visibility = "visible"; });

let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (extra ? "  " + JSON.stringify(extra) : "")); if (!ok) fails++; };
const E = (fn, arg) => page.evaluate(fn, arg);
const adv = (n = 3) => E((n) => window.__game.advance(n), n);
// il mondo e' fermo (nostart): ogni movimento e ogni tasto letto in un passo suo
const move = async (x, y) => { await page.mouse.move(x, y); await adv(2); };
const click = async (x, y) => { await move(x, y); await page.mouse.down(); await adv(2); await page.mouse.up(); await adv(2); };
const drag = async (x0, y0, x1, y1) => {
  await move(x0, y0); await page.mouse.down(); await adv(2);
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2); await adv(2);
  await page.mouse.move(x1, y1); await adv(2); await page.mouse.up(); await adv(2);
};
const screenOf = (id) => E((id) => {
  const G = window.__game, i = G.world.instances.find((o) => o.id === id), c = G.cam, b = G.world.bbox(i);
  return [((b[0] + b[2]) / 2 - c.x) / c.scaleview, ((b[1] + b[3]) / 2 - c.y) / c.scaleview]; // il centro della maschera
}, id);

// la scena: fuori dalla dissolvenza d'inizio, senza suggerimenti, la vista
// ferma su una zona libera; una casa da scegliere dopo
const ids = await E(() => {
  const G = window.__game, w = G.world, g = G.g, cam = G.cam;
  const clear = () => { for (const d of [...w.all("parent_hint")]) w.destroy(d); };
  for (let k = 0; k < 400; k++) { G.advance(1); clear(); }
  cam.setScale(1); cam.x = 1200; cam.y = 1000; cam.clamp();
  for (const a of w.all("ally_unit")) a.selected = 0;
  Object.assign(g, { wood: 5000, food: 5000, gold: 5000, stone: 5000, hint: 0 });
  const casa = w.create("casa", cam.x + 1250, cam.y + 450);
  return { casa: casa.id, cam: [cam.x, cam.y] };
});
const hint = () => E(() => { const w = window.__game.world; for (const d of [...w.all("parent_hint")]) w.destroy(d); });
const state = () => E((casa) => {
  const G = window.__game, w = G.world, g = G.g;
  const c = w.instances.find((o) => o.id === casa);
  return { sele: g.sele, sel: g.sel, clicchero: w.number("clicchero"), casa: c ? c.selected : null };
}, ids.casa);
const deselectAll = async () => {
  await E(() => { const G = window.__game; for (const o of G.world.instances) if (o.selected === 1) o.selected = 0; });
  await adv(3);
};

// 1-2. la caserma e il castello, ognuno l'unico del suo tipo
for (const [obj, btn, dx, e] of [["caserma", "warrior_clicker", 400, "a"], ["castello", "ariete_clicker", 450, "o"]]) {
  const id = await E(([obj, dx]) => {
    const G = window.__game, w = G.world, c = G.cam;
    for (const o of [...w.all(obj)]) w.destroy(o);
    return w.create(obj, c.x + dx, c.y + 500).id;
  }, [obj, dx]);
  await adv(3); await hint();
  await click(...(await screenOf(id)));
  const s1 = await E(([id, btn]) => { const w = window.__game.world; return { sel: w.instances.find((o) => o.id === id).selected, btn: w.number(btn) }; }, [id, btn]);
  check(obj + " scelt" + e + ", coi pulsanti di produzione", s1.sel === 1 && s1.btn === 1, s1);
  await E((id) => { window.__game.world.instances.find((o) => o.id === id).life = 0; }, id);
  await adv(5);
  await click(...(await screenOf(ids.casa)));
  const st = await state();
  check(obj + " distrutt" + e + " da scelt" + e + ": la casa si sceglie", st.casa === 1 && st.clicchero === 0, st);
  await deselectAll();
}

let st;
// 3. il soldato e il pulsante "Aggressivo" (450, 50 sullo schermo)
const sol = await E(() => { const G = window.__game, c = G.cam; return G.world.create("ally_warrior", c.x + 700, c.y + 650).id; });
const civ = await E(() => { const G = window.__game, c = G.cam; return G.world.create("ally_omino", c.x + 900, c.y + 650).id; });
await adv(3); await hint();
await click(...(await screenOf(sol)));
const s3 = await E((id) => { const w = window.__game.world; return { sel: w.instances.find((o) => o.id === id).selected, btn: w.number("attacco_clicker") }; }, sol);
check("soldato scelto, coi pulsanti di comportamento", s3.sel === 1 && s3.btn === 1, s3);
await move(450, 50);
const h3 = await E(() => ({ sele: window.__game.g.sele }));
check("il puntatore sul pulsante: sele 2", h3.sele === 2, h3);
await E((id) => { window.__game.world.instances.find((o) => o.id === id).life = 0; }, sol);
await adv(5);
st = await state();
check("il soldato muore sotto il pulsante: sele torna 0", st.sele === 0, st);
const [cx, cy] = await screenOf(civ);
await drag(cx - 60, cy - 60, cx + 60, cy + 60);
const s3b = await E((id) => window.__game.world.instances.find((o) => o.id === id).selected, civ);
check("il rettangolo sceglie il civile", s3b === 1, { civile: s3b });
await E((id) => { window.__game.world.instances.find((o) => o.id === id).life = 0; }, civ);
await deselectAll();

// 4. la torre con un arciere dentro, il puntatore sul pulsante d'uscita (450, 50)
const tor = await E(() => {
  const G = window.__game, c = G.cam, t = G.world.create("torre", c.x + 1000, c.y + 500);
  t.npresidio = 1; t.garrisonLives = [];
  return t.id;
});
await adv(3); await hint();
await click(...(await screenOf(tor)));
const s4 = await E((id) => window.__game.world.instances.find((o) => o.id === id).selected, tor);
check("torre scelta", s4 === 1, { torre: s4 });
await move(450, 50);
const h4 = await E(() => ({ sele: window.__game.g.sele }));
check("il puntatore sul pulsante d'uscita: sele 1", h4.sele === 1, h4);
await E((id) => { window.__game.world.instances.find((o) => o.id === id).life = 0; }, tor);
await adv(5);
st = await state();
check("la torre crolla sotto il pulsante: sele torna 0", st.sele === 0, st);
await click(...(await screenOf(ids.casa)));
st = await state();
check("poi la casa si sceglie", st.casa === 1, st);

if (errs.length) console.log(errs.slice(0, 5));
check("nessun errore nella pagina", errs.length === 0);
console.log(fails ? `NON VA (${fails})` : "tutto bene");
await browser.close();
process.exit(fails ? 1 : 0);
