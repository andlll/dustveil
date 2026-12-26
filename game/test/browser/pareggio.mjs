// [§9.374] Prova nel browser del pareggio (skirmish.js, endgame.js): una
// schermaglia a punteggio che scade coi punteggi uguali, contro la CPU e a
// due (?pvp=1, una pagina per parte). In tutte "PAREGGIO", niente vittoria ne'
// sconfitta, nessun trofeo di vittoria; con le sei lingue il titolo sta nello
// schermo piu' stretto; il clic su "Torna al menu" apre il menu.
// SHOTS=cartella: le foto. Esce con codice 1 se qualcosa non torna.
//
//   python3 -m http.server 8123 --directory game     (in un altro terminale)
//   node game/test/browser/pareggio.mjs [room]
import { join } from "node:path";
const mod = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(mod);
const base = process.env.BASE || "http://localhost:8123", SHOTS = process.env.SHOTS, room = process.argv[2] || "sk_rivo";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const errs = [];
let ok = true;
const check = (name, v, more = "") => { console.log(v ? "ok  " : "NO  ", name, more === "" ? "" : JSON.stringify(more)); if (!v) ok = false; };
async function open(extra, lang, W, H) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await ctx.addInitScript(([r, l]) => { localStorage.setItem("535.settings", JSON.stringify({ v: 1, settings: { language: l } })); if (!localStorage.getItem("535.skirmish")) localStorage.setItem("535.skirmish", JSON.stringify({ map: r, victory: "score20", fog: "none", daynight: "day", rain: "off" })); }, [room, lang]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(extra + ": " + e.message));
  await page.goto(`${base}/index.html?room=${room}&seed=4&nostart=1${extra}`);
  await page.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  await page.addStyleTag({ content: "#message{display:none !important}" });
  return page;
}
// il tempo quasi scaduto e i punteggi pareggiati col cibo (10 = 1 punto),
// appena prima del controllo di sk_manager
const tie = (page) => page.evaluate(async () => {
  const { skirmishScore } = await import(new URL("src/skirmish.js", document.baseURI)); // (non e' nel pacchetto: gli stessi conti)
  const G = window.__game, w = G.world, g = G.g, two = !!(g.sk && g.sk.pvp);
  G.advance(20);
  g.minutes = 20; g.seconds = 0;
  const foe = two ? g.p2 : g.en;
  const pts = () => (two ? [skirmishScore(w.mp.mirror1, "player"), skirmishScore(w.mp.mirror2, "player")] : [skirmishScore(w, "player"), skirmishScore(w, "cpu")]);
  for (let k = 0; k < 40 && !w.exists("gameover_manager") && !w.exists("victory_manager"); k++) {
    const [a, b] = pts();
    if (a < b) g.food += (b - a) * 10; else foe.food += (a - b) * 10;
    G.advance(1);
  }
  return { vittoria: w.exists("victory_manager"), sconfitta: w.exists("gameover_manager"), lost: g.skLost, score: g.skScore, vince: g.skWinner || 0, trofei: JSON.parse(localStorage.getItem("535.trophies") || "null") };
});
// i testi disegnati dalla schermata, con la loro larghezza
// (il tempo della schermata e' quello del suono, se c'e': si aspetta davvero)
const texts = (page) => page.evaluate(async () => {
  const G = window.__game, w = G.world, D = Object.getPrototypeOf(G.draw), old = D.text, out = [];
  G.advance(150);
  await new Promise((r) => setTimeout(r, 2000));
  const v = w.all("gameover_manager").next().value;
  if (!v) return out;
  D.text = function (x, y, s, ...a) { out.push([s, Math.round(this.stringWidth(s)), Math.round(x), Math.round(y)]); return old.call(this, x, y, s, ...a); };
  try { w.fire(v, "overlay", G.draw); } finally { D.text = old; }
  G.loop.render();
  return out;
});
const WORDS = { en: "DRAW", it: "PAREGGIO", es: "EMPATE", pt: "EMPATE", de: "UNENTSCHIEDEN", fr: "ÉGALITÉ" };
for (const [name, extra, lang, W, H] of [["contro la CPU", "", "it", 1280, 720], ["a due, il rosso", "&pvp=1&parte=1", "de", 960, 600], ["a due, il blu", "&pvp=1&parte=2", "fr", 960, 600]]) {
  const page = await open(extra, lang, W, H), r = await tie(page), t = await texts(page);
  check(`${name}: pari, la schermata del pareggio`, r.sconfitta && !r.vittoria && r.lost === "draw" && r.score[0] === r.score[1] && r.vince === (extra ? 3 : 0), r);
  check(`${name}: nessun trofeo di vittoria`, !r.trofei || !Object.keys(r.trofei.got || {}).length);
  check(`${name}: "${WORDS[lang]}" e il punteggio, dentro lo schermo`, t[0] && t[0][0] === WORDS[lang] && t[1][0].includes(String(r.score[0])) && t.every(([, w]) => w < W - 20), t);
  if (SHOTS) { await page.waitForTimeout(200); await page.evaluate(() => window.__game.loop.render()); await page.screenshot({ path: join(SHOTS, "pareggio_" + lang + ".png") }); }
  if (!extra && t.length) {
    const b = t.at(-1);
    await page.mouse.move(b[2], b[3]); await page.evaluate(() => window.__game.advance(2));
    await page.mouse.down(); await page.evaluate(() => window.__game.advance(1)); await page.mouse.up();
    await page.evaluate(() => { try { window.__game.advance(2); } catch (e) { /* si cambia room */ } }).catch(() => {});
    await page.waitForURL(/room=menu/, { timeout: 20000 }).catch(() => {});
    check(`${name}: "${b[0]}" apre il menu`, page.url().includes("room=menu"), page.url().split("?")[1]);
  }
  await page.context().close();
}
if (errs.length) console.log(errs.slice(0, 3));
await browser.close();
console.log(ok && !errs.length ? "ok" : "NON VA");
process.exit(ok && !errs.length ? 0 : 1);
