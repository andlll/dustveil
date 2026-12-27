// [§9.371] Prova nel browser dei trofei (trophies.js, trophyui.js), nel gioco vero:
//   schermaglia  le dieci mappe partono senza torri ne' mura del giocatore
//                (se no "Citta' aperta" non si potrebbe mai avere); la
//                vittoria da' i suoi trofei e gli avvisi escono in basso a destra
//   cucchiaio    livello 5: il sasso di una catapulta da fuori le mura
//                distrugge un castello nemico; dentro le mura no
//   incendio     una freccia incendiaria su una casa nemica conta una volta
//   nebbia       livello 7: l'arciere davanti a una guardia e' "visto"; prima no
//   salvata      i contatori tornano con la partita
//   trucchi      V + Alt + F e la nebbia (Ctrl + V + Canc): niente piu' trofei
//   menu         la coppa in basso a destra apre la pagina; le due pagine; i
//                testi dentro le schede nelle sei lingue; l'avviso non visto
//                ricompare; il DV d'oro col platino
// SHOTS=cartella: le foto. Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/trophies.mjs [schermaglia livelli trucchi menu]     (senza parti: tutte)
import { join } from "node:path";
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123", SHOTS = process.env.SHOTS;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errs = [];
let ok = true;
const parts = process.argv.slice(2), part = (n) => !parts.length || parts.includes(n);
const check = (name, v, more = "") => { console.log(v ? "ok  " : "NO  ", name, more === "" ? "" : JSON.stringify(more)); if (!v) ok = false; };
// una pagina con la sua memoria del browser
async function open(room, { W = 1280, H = 720, store = {}, dpr = 1, extra = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
  await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, store);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(room + ": " + e.message));
  await page.goto(`${base}/index.html?room=${room}&seed=4&nostart=1${extra}`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  await page.addStyleTag({ content: "#message{display:none !important}" });
  return page;
}
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("535.trophies") || "null"));
const shot = async (page, n) => { if (SHOTS) { await page.evaluate(() => window.__game.loop.render()); await page.waitForTimeout(80); await page.screenshot({ path: join(SHOTS, n + ".png") }); } };
const draw = (page, n) => page.evaluate(async (k) => { for (let j = 0; j < k; j++) { window.__game.loop.render(); await new Promise((r) => setTimeout(r, 30)); } }, n);

// ------------------------------------------------------------ schermaglia
if (part("schermaglia")) for (const room of ["sk_padus", "sk_silva", "sk_rivo", "sk_urbs", "sk_bardonis", "sk_salento", "sk_comacina", "sk_pontine", "sk_susa", "sk_sannio"]) {
  const page = await open(room);
  const r = await page.evaluate(() => { const G = window.__game; G.advance(61); return { fort: G.g.tr.fort, live: G.trophies.live }; });
  check(`${room}: parte senza torri ne' mura del giocatore`, r.live && r.fort === 0, r);
  if (room === "sk_padus") {
    await page.evaluate(() => { const G = window.__game, w = G.world; for (const n of ["enemy_build", "enemy_unit"]) for (const e of [...w.all(n)]) w.destroy(e); G.advance(40); });
    const p = await saved(page);
    check("vittoria: Spaccamacchine, citta' aperta, lampo, nessuna perdita",
      ["sk_win", "sk_open", "sk_fast", "no_losses"].every((id) => p.got[id]) && Object.keys(p.got).length === 4, Object.keys(p.got));
    check("vittoria: la mappa e lo stile", p.stat.maps[0] === "sk_padus" && p.stat.styles.length === 1 && p.stat.kills === 0, p.stat);
    await draw(page, 40);
    const s = await page.evaluate(() => window.__game.popups.shown.length + window.__game.popups.queue.length);
    check("gli avvisi: tre insieme, il quarto aspetta", s === 4, s);
    await shot(page, "avvisi_vittoria");
    // [§9.372] "Torna al menu", col clic: il menu principale, non la campagna
    await page.evaluate(() => window.__game.advance(120));
    await draw(page, 3);
    await page.mouse.move(640, 555); await page.evaluate(() => window.__game.advance(2));
    await page.mouse.down(); await page.evaluate(() => window.__game.advance(1));
    await page.mouse.up(); await page.evaluate(() => { window.__game.advance(2); }).catch(() => {});
    await page.waitForURL(/room=menu/, { timeout: 30000 });
    await page.waitForFunction(() => window.__game && window.__game.ready && window.__game.world.room === "menu", null, { timeout: 60000 });
    const m = await page.evaluate(() => ({ url: location.search, campagna: window.__game.g.campagna }));
    check("dopo la schermaglia: il menu principale", m.campagna === 0 && !m.url.includes("campaign"), m);
  }
  await page.context().close();
}

// -------------------------------------------------- livello 5: il cucchiaio
const UNLOCK = { "535.progress": JSON.stringify({ v: 1, unlock: 9 }) };
if (part("livelli")) {
  const page = await open("lvl05", { store: UNLOCK });
  const r = await page.evaluate(() => {
    const G = window.__game, w = G.world, out = {};
    G.advance(5);
    const castles = [...w.all("enemy_castello")];
    // un sasso da (x, y) sul castello c, come lo lancia la catapulta
    const fire = (c, x, y) => {
      c.life = 40;
      const b = w.create("catapulta_bullet", x, y);
      b.xstart = x; b.ystart = y; b.x = c.x; b.y = c.y - 10;
      w.destroy(b);
      G.advance(2);
      return { dead: !c.alive, got: !!G.trophies.p.got.spoon };
    };
    const inside = castles[0], out1 = castles[1];
    out.near = fire(inside, inside.x - 60, inside.y);
    // da fuori: oltre il muro piu' vicino
    const walls = ["enemy_mura_ori", "enemy_mura_vert", "enemy_porta_ori", "enemy_porta_vert", "cinta"].flatMap((n) => [...w.all(n)]);
    const m = walls.sort((a, b) => Math.hypot(a.x - out1.x, a.y - out1.y) - Math.hypot(b.x - out1.x, b.y - out1.y))[0];
    const d = Math.hypot(m.x - out1.x, m.y - out1.y);
    out.wall = [m.object, Math.round(d)];
    out.far = fire(out1, m.x + ((m.x - out1.x) / d) * 150, m.y + ((m.y - out1.y) / d) * 150);
    // l'incendio
    const h = [...w.all("enemy_house")][0], f0 = G.trophies.p.stat.fires;
    for (let k = 0; k < 2; k++) { w.create("fire_bullet", h.x, h.y); G.advance(3); }
    out.fires = G.trophies.p.stat.fires - f0; out.lit = h.onfire;
    return out;
  });
  check("cucchiaio: da vicino, senza mura in mezzo, no", r.near.dead && !r.near.got, r.near);
  check("cucchiaio: da fuori le mura, si'", r.far.dead && r.far.got, [r.wall, r.far]);
  check("una casa incendiata conta una volta", r.fires === 1 && r.lit === 1, r);
  await draw(page, 40);
  await shot(page, "avviso_cucchiaio");
  await page.context().close();
}

// ----------------------------------------------------- livello 7: la vista
if (part("livelli")) {
  const page = await open("lvl07", { store: UNLOCK });
  const r = await page.evaluate(() => {
    const G = window.__game, w = G.world;
    G.advance(120);
    const before = G.g.tr.seen, a = [...w.all("ally_arciere")][0];
    const e = [...w.all("enemy_picchiere")].concat([...w.all("enemy_warrior")])[0];
    w.setPos(a, e.x + 70, e.y); a.action = 0; a.life = 1e6; e.direction = 0;
    G.advance(60);
    return { before, after: G.g.tr.seen };
  });
  check("livello 7: alla partenza non e' visto, davanti a una guardia si'", r.before === 0 && r.after === 1, r);
  await page.context().close();
}

// ------------------------------------------------ salvataggio e trucchi
if (part("trucchi")) {
  const page = await open("lvl02", { store: UNLOCK });
  const a = await page.evaluate(async () => {
    const G = window.__game, w = G.world;
    G.advance(5);
    const u = [...w.all("ally_warrior")][0], e = [...w.all("enemy_warrior")][0];
    u.life = 0; e.life = 0; G.advance(3);
    const s = await import("/src/save.js");
    await s.saveSlot(G.capture());
    return { soldiers: G.g.tr.soldiers, lost: G.g.tr.lost, kills: G.trophies.p.stat.kills };
  });
  check("una morte per parte", a.soldiers === 1 && a.lost === 1 && a.kills === 1, a);
  await page.goto(`${base}/index.html?room=lvl02&nostart=1&load=slot`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  const b = await page.evaluate(() => ({ soldiers: window.__game.g.tr.soldiers, part: window.__game.g.tr.part, kills: window.__game.trophies.p.stat.kills }));
  check("caricata: i contatori della partita e i totali", b.soldiers === 1 && b.part === 0 && b.kills === 1, b);
  const key = (k, up) => page.keyboard[up ? "up" : "down"](k);
  await page.evaluate(() => { window.__game.input.inside = true; });
  const food = await page.evaluate(() => window.__game.g.food);
  await key("v"); await page.evaluate(() => window.__game.advance(1));
  await key("Alt"); await page.evaluate(() => window.__game.advance(1));
  await key("f"); await page.evaluate(() => window.__game.advance(3));
  await key("f", true); await key("Alt", true); await key("v", true);
  const cr = await page.evaluate((f) => ({ more: window.__game.g.food - f, off: window.__game.g.tr.off, live: window.__game.trophies.live }), food);
  check("V + Alt + F: il cibo, e niente piu' trofei", cr.more >= 1000 && cr.off === 1 && !cr.live, cr);
  await page.context().close();

  const p2 = await open("lvl02", { store: UNLOCK });
  for (const k of ["Control", "v", "Delete"]) { await p2.keyboard.down(k); await p2.evaluate(() => window.__game.advance(1)); }
  await p2.keyboard.up("Delete"); await p2.evaluate(() => window.__game.advance(1));
  const f = await p2.evaluate(() => ({ fog: window.__game.g.fogville, off: window.__game.g.tr.off }));
  check("Ctrl + V + Canc: la nebbia via, e niente piu' trofei", f.fog === 0 && f.off === 1, f);
  await p2.context().close();
}

// ------------------------------------------------------------------ menu
const some = { v: 1, got: { tutorial: 1, lvl01: 1, lvl01_plus: 1, lvl02: 1, sk_win: 1, spoon: 1, kills_100: 1 }, fresh: ["spoon"],
               stat: { kills: 412, fires: 9, maps: ["sk_padus", "sk_urbs"], styles: ["balanced"] } };
if (part("menu")) for (const [W, H] of [[1280, 720], [1920, 1080]]) {
  const page = await open("menu", { W, H, store: { "535.trophies": JSON.stringify(some), "535.settings": JSON.stringify({ v: 1, settings: { language: "it" } }) } });
  await page.evaluate(() => window.__game.advance(240)); // (la dissolvenza)
  await draw(page, 40);
  check(`${W}x${H}: l'avviso non ancora visto ricompare nel menu`, await page.evaluate(() => window.__game.popups.shown.some((p) => p.id === "spoon")));
  await shot(page, `menu_${W}`);
  // il clic vero sulla coppa: a sinistra dello schermo intero
  const click = async (x, y) => { await page.mouse.move(x, y); await page.evaluate(() => window.__game.advance(2)); await page.mouse.down(); await page.evaluate(() => window.__game.advance(1)); await page.mouse.up(); await page.evaluate(() => window.__game.advance(2)); };
  const at = () => page.evaluate(() => { const i = [...window.__game.world.all("enemy_manager_menu")][0]; return [i.page, i.trtab]; });
  const full = await page.evaluate(async () => (await import("/src/fullscreen.js")).fullscreenAvailable());
  await click(W - 50 - (full ? 70 : 0), H - 50);
  check(`${W}x${H}: la coppa apre la pagina`, (await at())[0] === "trophies", await at());
  await page.evaluate(() => { const p = window.__game.popups; p.shown = []; p.queue = []; });
  await shot(page, `pagina1_${W}`);
  // i livelli non sbloccati nascosti (UNLOCK_ALL di progress.js li apre tutti:
  // qui lo sblocco di chi e' al livello 3)
  const names = () => page.evaluate(() => {
    const G = window.__game, out = [], P = Object.getPrototypeOf(G.draw), orig = P.textTransformed;
    P.textTransformed = function (x, y, s, k) { out.push(s); return orig.call(this, x, y, s, k); };
    G.loop.render(); P.textTransformed = orig;
    return out;
  });
  const all = await names();
  await page.evaluate(() => { window.__game.g.unlock = 3; });
  const some3 = await names();
  check(`${W}x${H}: i livelli dal 4 in su nascosti finche' non sono sbloccati`,
    !all.includes("???") && some3.filter((s) => s === "???").length === 12 && some3.includes("Il monastero") && !some3.includes("L'assedio"), some3.length);
  await shot(page, `pagina1_bloccati_${W}`);
  await click(W / 2 + 150, H - 50);
  check(`${W}x${H}: la seconda pagina`, (await at())[1] === 1, await at());
  await shot(page, `pagina2_${W}`);
  // i testi dentro le schede, in tutte le lingue
  const bad = await page.evaluate(async () => {
    // il disegno vero della pagina, con le misure di ogni testo: dentro la
    // sua scheda, e non piu' piccolo di 9 px
    const i18n = await import("/src/i18n.js"), U = await import("/src/trophyui.js");
    const { Draw } = await import("/src/draw.js"), G = window.__game, d = new Draw(G.r, G.assets), out = [];
    const W = G.cam.cssW, H = G.cam.cssH, all = { got: {}, stat: { kills: 999, fires: 24, maps: [], styles: [] } };
    let seen = 0, box = null;
    d.textExt = (x, y, str, sep, width, scale = 1) => {
      const c = box.find((q) => x >= q.x1 && x <= q.x2 && y >= q.y1 && y <= q.y2);
      if (!c) return;
      seen++;
      const f = d._font(), ls = d._lines(str, sep, width > 0 ? width / scale : width);
      const w = Math.max(...ls.map((l) => d._width(l, f))) * scale, h = ls.length * (sep > 0 ? sep : f.height) * scale;
      const right = d.halign === "right" ? x : x + w;
      if (right > c.x2 - 4 || y - h / 2 < c.y1 - 2 || y + h / 2 > c.y2 + 2 || f.height * scale < 9) out.push([i18n.getLanguage ? i18n.getLanguage() : "", str, Math.round(right - c.x2), Math.round(h), +scale.toFixed(2)]);
    };
    const T = await import("/src/trophies.js");
    for (const l of i18n.LANGUAGES) {
      i18n.setLanguage(l);
      for (const got of [false, true]) for (const tab of [0, 1]) {
        all.got = got ? Object.fromEntries(T.TROPHIES.map((t) => [t.id, 1])) : {};
        box = U.trophyLayout(W, H, tab).cards;
        for (const unlock of [1, 9]) U.drawTrophyPage(d, W, H, tab, -1, all, unlock, () => {});
      }
    }
    i18n.setLanguage("it");
    if (seen < 6 * 2 * 2 * 34 * 2) out.push(["pochi testi misurati", seen]);
    return out;
  });
  check(`${W}x${H}: i testi nelle schede, sei lingue`, bad.length === 0, bad);
  await click(W - 50 - (full ? 70 : 0), H - 50);
  check(`${W}x${H}: "Indietro" torna al titolo`, (await at())[0] === "title", await at());
  await page.context().close();
}
if (part("menu")) {
  const page = await open("menu", { store: { "535.settings": JSON.stringify({ v: 1, settings: { language: "de" } }) } });
  const n = await page.evaluate(async () => {
    const T = await import("/src/trophies.js"), G = window.__game;
    for (const t of T.TROPHIES) if (t.id !== "platinum") G.trophies.earn(t.id);
    return !!G.trophies.p.got.platinum;
  });
  check("tutti gli altri: il platino", n);
  await page.evaluate(() => window.__game.advance(240));
  await page.evaluate(() => { const p = window.__game.popups; p.queue = ["platinum"]; p.shown = []; });
  await draw(page, 40);
  await shot(page, "platino");
  await page.evaluate(() => { const i = [...window.__game.world.all("enemy_manager_menu")][0]; i.page = "trophies"; i.trtab = 1; const p = window.__game.popups; p.queue = []; p.shown = []; });
  await shot(page, "pagina2_tutti_de");
  await page.context().close();
}

await browser.close();
if (errs.length) { console.log("errori:", errs); ok = false; }
console.log(ok ? "tutto bene" : "QUALCOSA NON TORNA");
process.exit(ok ? 0 : 1);
