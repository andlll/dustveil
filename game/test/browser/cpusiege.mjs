// [§9.375-§9.378] Prova nel browser della CPU nella schermaglia davanti alle
// mura: con un castello fa ariete e catapulta (pagati, al piu' quanti ne vuole
// la difficolta'), li manda prima dei soldati, sfonda l'anello di mura di un
// giocatore chiuso e arriva al centro, anche passando i ponti di Padus, stretti
// (§9.377; e ci passano quelle del giocatore); con un passaggio aperto (Val di Susa) i
// soldati puntano al centro, non alle mura. Una partita salvata a meta'
// assedio riprende uguale; morta la prima macchina ne parte un'altra (§9.378).
// E le statue: solo estetiche.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/cpusiege.mjs [url] [mura|ricambio|ponti|susa|statue]
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const [base = "http://localhost:8123", only = ""] = process.argv.slice(2);
const part = (n) => !only || only === n;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let fails = 0;
const errs = [];
const check = (name, ok, extra = "") => { console.log((ok ? "ok   " : "FAIL ") + name + (extra !== "" ? "  " + (typeof extra === "string" ? extra : JSON.stringify(extra)) : "")); if (!ok) fails++; };
// (il seme fisso: se l'ariete arriva a tiro del centro dipende dalla partita)
async function open(room, seed = 1) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 500 } }), page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(() => localStorage.setItem("535.skirmish", JSON.stringify({ fog: "none", daynight: "day", rain: "off", difficulty: "normal", style: "balanced", start: "A" })));
  await page.goto(`${base}/index.html?room=${room}&nostart=1&seed=${seed}`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  // l'esercito della CPU gia' fatto (10 soldati), l'ora del primo attacco
  // passata, le risorse per due macchine; il castello se richiesto
  await page.evaluate(() => {
    const G = window.__game, w = G.world; G.advance(60);
    window.__army = (castle) => {
      const e = [...w.all("enemy_centro")][0], en = G.g.en;
      en.since = -1e6;
      let spot = null;
      for (let r = 500; r < 1300 && castle && !spot; r += 80) for (let k = 0; k < 16 && !spot; k++) {
        const x = Math.round(e.x + r * Math.cos(k * 0.39)), y = Math.round(e.y + r * 0.7 * Math.sin(k * 0.39)), c = w.create("enemy_castello", x, y);
        if (w.placeFree(c, x, y)) spot = c; else w.destroy(c);
      }
      for (let k = 0; k < 10; k++) {
        const u = w.create("enemy_warrior", e.x - 200 + (k % 5) * 90, e.y + 260 + Math.floor(k / 5) * 80);
        Object.assign(u, { role: 30, eco: 1 });
      }
      // le case, per il tetto di popolazione della CPU (10 l'una)
      for (let r = 450, n = 0; r < 1300 && n < 3; r += 60) for (let k = 0; k < 16 && n < 3; k++) {
        const x = Math.round(e.x + r * Math.cos(k * 0.39 + 0.2)), y = Math.round(e.y + r * 0.7 * Math.sin(k * 0.39 + 0.2)), h = w.create("enemy_house", x, y);
        if (w.placeFree(h, x, y)) n++; else w.destroy(h);
      }
      en.wood += 450; en.gold += 160;
      return !!spot;
    };
  });
  return page;
}

// un anello chiuso di mura rosse, con una porta, attorno al centro; e la CPU
// pronta (__army)
const ring = (page) => page.evaluate(async () => {
  const { spawnCintaFeature } = await import("/src/cinta.js");
  const G = window.__game, w = G.world, c = [...w.all("centro")][0], R = 800, V = [], nodes = [];
  for (let k = 0; k <= 6; k++) { const a = ((15 + 60 * k) * Math.PI) / 180; V.push([c.x + R * Math.cos(a), c.y - (R * Math.sin(a)) / Math.sqrt(3)]); }
  for (let k = 0; k < 6; k++) nodes.push(V[k], [(V[k][0] + V[k + 1][0]) / 2, (V[k][1] + V[k + 1][1]) / 2]);
  nodes.push(V[0]);
  const n0 = w.number("ally_build");
  spawnCintaFeature(w, [{ side: "red", nodes, faces: nodes.slice(1).map(() => "est"), gates: [[0, 0.5]] }]);
  window.__army(true);
  return w.number("ally_build") - n0;
});

if (part("mura")) {
  const page = await open("sk_sannio");
  const n = await ring(page);
  check("il giocatore chiuso in un anello di mura", n === 25, n);
  // fino alla macchina in marcia; poi salva, ricarica e va avanti da li'
  const half = await page.evaluate(async () => {
    const G = window.__game, w = G.world;
    for (let k = 0; k < 60 && ![...w.all("enemy_ariete")].some((m) => m.siegeGo); k++) G.advance(120);
    await window.__pause.actions.saveGame();
    return { n: w.number("enemy_ariete"), shut: G.g.en.shut, json: JSON.stringify(G.capture().state) };
  });
  check("la CPU vede che e' chiuso", half.shut === 1 && half.n === 1);
  await page.goto(`${base}/index.html?room=sk_sannio&load=slot&nostart=1`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  check("salvata a meta' assedio e ripresa: identica", (await page.evaluate(() => JSON.stringify(window.__game.capture().state))) === half.json);
  const seen = await page.evaluate(() => {
    const G = window.__game, w = G.world, en = G.g.en, out = { max: 0, kinds: new Set(), aim: new Set() };
    for (let k = 0; k < 90; k++) { // al piu' 3 minuti
      G.advance(120);
      const M = [...w.all("enemy_ariete"), ...w.all("enemy_catapulta")];
      out.max = Math.max(out.max, M.length);
      for (const m of M) {
        out.kinds.add(m.object);
        if (!m.siegeGo) continue;
        if (!out.first) out.first = { t: w._stepNo, soldiersGone: [...w.all("enemy_warrior")].filter((e) => e.role === 31).length, pop: 0 };
        if (m.ramTarget) out.aim.add(m.ramTarget.object.replace(/_.*/, ""));
      }
      const c = [...w.all("centro")][0], walls = [...w.all("cinta")].filter((x) => x.object.startsWith("cinta_")).length;
      if (walls < 25 && !out.breach) out.breach = w._stepNo;
      if (!c || c.life < c.slife) { out.hit = w._stepNo; break; }
    }
    return { ...out, kinds: [...out.kinds], aim: [...out.aim] };
  });
  check("fa le macchine, al piu' due (Normale)", seen.kinds.length >= 1 && seen.max >= 1 && seen.max <= 2, { fatte: seen.kinds, insieme: seen.max });
  check("partono prima dei soldati", !!seen.first && seen.first.soldiersGone === 0, seen.first);
  check("battono le mura, poi gli edifici", seen.aim.includes("cinta") && seen.aim.includes("centro"), seen.aim);
  check("aprono la breccia", seen.breach > 0, seen.breach);
  check("e il centro e' colpito", seen.hit > seen.breach, seen.hit);
  await page.context().close();
}

if (part("ricambio")) {
  // [§9.378] il primo ariete muore sotto le mura: il legno non va piu' nei
  // cantieri, ne parte un'altra e apre la breccia
  const page = await open("sk_sannio", 2), n = await ring(page);
  const r = await page.evaluate(() => {
    const G = window.__game, w = G.world, out = {};
    const M = () => [...w.all("enemy_ariete"), ...w.all("enemy_catapulta")];
    for (let k = 0; k < 60 && !M().some((m) => m.warwork === 2); k++) G.advance(120);
    for (const m of M()) { out.first = m.id; m.life = 0; }
    G.advance(5);
    out.dead = M().length === 0; out.died = w._stepNo;
    for (let k = 0; k < 160 && !out.breach; k++) {
      G.advance(120);
      const m = M()[0];
      if (m && !out.next) out.next = w._stepNo - out.died;
      if ([...w.all("cinta")].filter((x) => x.object.startsWith("cinta_")).length < 25) out.breach = w._stepNo - out.died;
    }
    return out;
  });
  check("morto l'ariete, un'altra macchina entro 2 minuti e mezzo", n === 25 && r.first > 0 && r.dead && r.next > 0 && r.next < 9000, r);
  check("e la breccia", r.breach > r.next, r);
  await page.context().close();
}

if (part("ponti")) {
  // [§9.377] Padus: i ponti sono larghi quanto una macchina, ma ci passa
  const page = await open("sk_padus"), n = await ring(page);
  const r = await page.evaluate(() => {
    const G = window.__game, w = G.world, P = w.path, out = { on: 0 };
    const deck = (m) => { const k = Math.floor(m.y / 32) * P.gw + Math.floor(m.x / 32); return P.deckArea()[k] === 1 && !P.solid[k]; };
    for (let k = 0; k < 110 && !out.hit; k++) {
      G.advance(120);
      for (const m of [...w.all("enemy_ariete"), ...w.all("enemy_catapulta")]) if (deck(m)) out.on++;
      const c = [...w.all("centro")][0];
      if (!out.breach && [...w.all("cinta")].filter((x) => x.object.startsWith("cinta_")).length < 25) out.breach = w._stepNo;
      if (!c || c.life < c.slife) out.hit = w._stepNo;
    }
    return out;
  });
  check("Padus: la macchina della CPU passa il ponte, breccia e centro colpito", n === 25 && r.on > 0 && r.breach > 0 && r.hit > r.breach, r);
  await page.context().close();
  const page2 = await open("sk_padus");
  const q = await page2.evaluate(() => {
    const G = window.__game, w = G.world, P = w.path;
    for (const e of [...w.all("enemy_eco")]) w.destroy(e);
    const A = [...w.all("centro")][0], B = [...w.all("enemy_centro")][0];
    const mine = ["ally_ariete", "ally_ariete", "ally_catapulta"].map((o, k) => w.create(o, A.x + 700 + k * 150, A.y + 500));
    G.advance(5);
    G.commands.issue("ordine", { ids: mine.map((m) => m.id), x: B.x - 900, y: B.y - 500, over: false }, w._stepNo + 1, 0);
    const on = new Set(); let t = 0;
    for (; t < 90; t++) {
      G.advance(60);
      for (const m of mine) { const k = Math.floor(m.y / 32) * P.gw + Math.floor(m.x / 32); if (P.deckArea()[k] === 1 && !P.solid[k]) on.add(m.id); }
      if (mine.every((m) => Math.hypot(m.x - (B.x - 900), m.y - (B.y - 500)) < 450)) break;
    }
    return { t, on: on.size, far: mine.map((m) => Math.round(Math.hypot(m.x - (B.x - 900), m.y - (B.y - 500)))) };
  });
  check("e quelle del giocatore, tre insieme", q.on === 3 && q.far.every((d) => d < 450), q);
  await page2.context().close();
}

if (part("susa")) {
  const page = await open("sk_susa");
  const r = await page.evaluate(() => {
    const G = window.__game, w = G.world;
    window.__army(false);
    let go = [];
    for (let k = 0; k < 30 && !go.length; k++) { G.advance(60); go = [...w.all("enemy_warrior")].filter((e) => e.role === 31); }
    const c = [...w.all("centro")][0], x0 = go.map((e) => e.x);
    G.advance(600);
    return { n: go.length, near: w.nearest(8000, 2500, "ally_build").object, aim: go.every((e) => Math.hypot(e.dirox - c.x, e.diroy - c.y) < 400), moved: go.filter((e, k) => x0[k] - e.x > 300).length };
  });
  check("Val di Susa: l'edificio piu' vicino e' un pezzo di mura", r.near.startsWith("cinta"), r.near);
  check("ma l'ondata punta al centro (la meta, dentro l'edificio, si sposta un po'), e cammina", r.n >= 7 && r.aim && r.moved === r.n, r);
  await page.context().close();
}

if (part("statue")) {
  // la statua del guerriero (o_statua2): nella campagna cura e si illumina
  // (props.js), nella schermaglia no
  const page = await open("sk_urbs");
  const r = await page.evaluate(() => {
    const G = window.__game, w = G.world, S = [...w.all("o_statua2")];
    const c = [...w.all("centro")][0], s = S[0] || w.create("o_statua2", c.x + 500, c.y + 300);
    const u = w.create("ally_warrior", s.x + 90, s.y + 60); u.life = 20;
    G.advance(900);
    return { n: S.length, attiva: s.attiva, life: u.life };
  });
  check("la statua resta spenta e non cura", r.attiva === 0 && r.life === 20, r);
  await page.context().close();
}

check("niente errori", errs.length === 0, errs.slice(0, 3).join(" | "));
await browser.close();
console.log(fails ? `${fails} prove fallite` : "tutte le prove superate");
process.exit(fails ? 1 : 0);
