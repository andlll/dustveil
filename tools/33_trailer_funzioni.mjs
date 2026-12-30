#!/usr/bin/env node
// [§9.391, richiesta dell'autore] Il trailer che illustra le funzioni del gioco: campagna, schermaglia,
// multiplayer ed editor, ripresi come li vede chi gioca (nebbia di guerra, interfaccia, il mouse che si
// muove), con un cartello prima di ogni modalita' e la musica del menu del gioco.
//
//   node tools/33_trailer_funzioni.mjs prova <scene|tutte> [istanti 0..1]   un foglio di fotogrammi per scena
//   node tools/33_trailer_funzioni.mjs gira <scene|tutte>                   le riprese (~12 minuti)
//   node tools/33_trailer_funzioni.mjs monta [bozza|audio]                  musica, suoni, cartelli e scene: funzioni_<lingua>.mp4
//                                                                           (audio: rifa' solo la musica e i suoni;
//                                                                           "monta tutto 9,13": solo quei pezzi del montaggio)
//
// LINGUA=it|en|...: la lingua del gioco nelle riprese (i cartelli: it e en). IN_PARI: le scene girate insieme (3).
// Le scene stanno in tools/trailer_funzioni/scene.mjs; `ed_gioco` gioca la mappa che `editor` ha appena
// disegnato (mappa.json): si gira dopo. L'apertura e le tre inquadrature del finale sono riprese del
// primo trailer: node tools/32_trailer.mjs gira fuji,ponte4,incendio,battaglia_p,finale_p. Scrive in
// build/trailer_funzioni/ (OUT=<cartella>); serve quello che serve al primo (gioco costruito, ffmpeg,
// Playwright), e numpy e nuovi/audio per la musica.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { effetti, mescola, leggi, scrivi } from "./trailer/suoni.mjs";
import { SCENE as VECCHIE } from "./trailer/scene.mjs";
import { SCENE, B } from "./trailer_funzioni/scene.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), GAME = join(ROOT, "game"), CASA = join(ROOT, "tools", "trailer_funzioni");
const OUT = process.env.OUT || join(ROOT, "build", "trailer_funzioni"), V8 = process.env.PRIMO || join(ROOT, "build", "trailer", "clip"), LINGUA = process.env.LINGUA || "it";
const [cmd, what = "", extra = ""] = process.argv.slice(2);
if (!["prova", "gira", "monta"].includes(cmd) || (cmd !== "monta" && !what)) { console.error("uso: node tools/33_trailer_funzioni.mjs prova|gira|monta (vedi in testa al file)"); process.exit(1); }
if (cmd !== "monta" && !existsSync(join(GAME, "dist", "app.js"))) throw new Error("manca game/dist: cd game && npm install && npm run build");
for (const d of ["prova", "clip", "carte", "pezzi", "suoni"]) mkdirSync(join(OUT, d), { recursive: true });
process.chdir(OUT); // da qui in poi i nomi dei file sono dentro OUT
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

// ------------------------------------------------------------- riprese
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".css": "text/css" };
const servi = () => new Promise((ok) => {
  const s = createServer((q, r) => {
    const f = join(GAME, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)));
    try { const d = readFileSync(f); r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(d); } catch { r.writeHead(404); r.end(); }
  }).listen(0, "127.0.0.1", () => ok(s));
});
let base = "", todo = [];
const ARR = readFileSync(join(CASA, "freccia.png")).toString("base64");
async function lane() {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (let n; (n = todo.shift());) { const t0 = Date.now(); try { console.log(n, await scena(b, n), ((Date.now() - t0) / 1000).toFixed(0) + " s"); } catch (e) { console.log(n, "ERRORE", e.message.slice(0, 600)); process.exitCode = 1; } }
  await b.close();
}

// un fotogramma: avanti di un passo, e l'immagine (dal canvas; dalla pagina quando c'e' un pannello della pagina)
async function fotoDi(p, k, freccia) {
  const r = await p.evaluate(async ([k, freccia]) => {
    window.__K = k; V.passo(k, S); if (S.tick) S.tick(k); __T.tick(); if (S.dopo) S.dopo(k);
    const g = document.getElementById("game"), f = document.getElementById("__fr"), dom = !!document.querySelector(".net-overlay, .net-panel, #chat-input");
    if (dom) { f.style.left = V.x + "px"; f.style.top = V.y + "px"; f.style.display = freccia || document.elementFromPoint(V.x, V.y) !== g && !document.querySelector("#chat-input") ? "block" : "none"; return null; }
    f.style.display = "none"; let src = g;
    if (freccia) { const q = (window.__cv = window.__cv || Object.assign(document.createElement("canvas"), { width: g.width, height: g.height })), x = q.getContext("2d"), z = g.width / innerWidth; x.drawImage(g, 0, 0); x.drawImage(__FR, (V.x - 2) * z, (V.y - 2) * z, 24 * z, 24 * z); src = q; }
    const bl = await new Promise((r) => src.toBlob(r, "image/jpeg", 0.96)), u = new Uint8Array(await bl.arrayBuffer());
    let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s);
  }, [k, freccia]);
  return r ? Buffer.from(r, "base64") : p.screenshot({ type: "jpeg", quality: 96 });
}
const PASSO = (k) => { const G = window.__game || window.__editor, r = G && G.loop.render; if (G) G.loop.render = () => {}; window.__K = k; V.passo(k, S); if (S.tick) S.tick(k); __T.tick(); if (S.dopo) S.dopo(k); if (G) G.loop.render = r; };
const codifica = (f) => { const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", "60", "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "60", "-fps_mode", "cfr", "-preset", "veryfast", "-crf", "10", "-threads", "2", f], { stdio: ["pipe", "inherit", "inherit"] }); ff.fine = new Promise((r) => ff.on("close", r)); return ff; };
const manda = async (ff, f) => { if (!ff.stdin.write(f)) await new Promise((r) => ff.stdin.once("drain", r)); };
const fogli = (name, n, col = 2, w = 960) => execFileSync("ffmpeg", ["-v", "error", "-y", "-i", `prova/${name}_%d.jpg`, "-frames:v", "1", "-vf", `trim=end_frame=${n},scale=${w}:-1,tile=${col}x${Math.ceil(n / col)}`, `prova/${name}.jpg`]);
const istanti = (N) => (extra || "0,0.2,0.4,0.6,0.8,1").split(",").map((f) => Math.min(N - 1, Math.round(+f * (N - 1))));

// la pagina di una scena, pronta e ferma al primo fotogramma
async function apri(b, sc, W, H, url, par) {
  const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: sc.dpr || 1920 / W, permissions: ["clipboard-read", "clipboard-write"], locale: LINGUA, serviceWorkers: "block" }), p = await c.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  if (sc.seme) await p.addInitScript((n) => { window.__SEME = n; }, sc.seme);
  await p.addInitScript({ path: join(CASA, "orologio.js") });
  await p.addInitScript(([o, l]) => { try { localStorage.setItem("535.skirmish", JSON.stringify(o)); localStorage.setItem("535.settings", JSON.stringify({ v: 1, settings: { language: l, dynamicResolution: false, autosave: false, quality: "high" } })); } catch (e) { /* niente */ } },
    [{ fog: "normal", daynight: "day", rain: "off", difficulty: "normal", style: "balanced", start: "A", map: "sk_padus", ...sc.sk }, LINGUA]);
  if (sc.prima) await sc.prima({ p, c, base });
  await p.goto(base + url); if (sc.arrivo) await sc.arrivo(p);
  await p.waitForFunction(() => (window.__game && window.__game.ready) || (window.__editor && window.__editor.ready), null, { timeout: 120000 });
  await p.addStyleTag({ content: "#message, #toast { display: none !important; } #__fr { position: fixed; z-index: 99; pointer-events: none; width: 24px; margin: -2px 0 0 -2px; } * { caret-color: transparent !important; }" });
  await p.addScriptTag({ content: "window.DAL_VIVO = 1;\n" + readFileSync(join(ROOT, "tools", "trailer", "pagina.js"), "utf8") }).catch(() => {});
  await p.addScriptTag({ path: join(CASA, "vivo.js") });
  await p.evaluate(([arr, dom, editor]) => {
    const im = (window.__FR = new Image()); im.src = "data:image/png;base64," + arr; im.id = "__fr"; document.body.append(im); im.style.display = "none"; return im.decode();
  }, [ARR, !!sc.dom, (sc.room === "editor" && !sc.arrivo)]);
  await p.evaluate(`window.S = { mouse: [], ...${JSON.stringify({ lingua: LINGUA, ...sc.par, ...par })} }; (async () => { const setup = ${sc.setup ? "({ " + sc.setup.toString() + " }).setup" : "() => {}"}; await setup(window.H, S, window.__game || window.__editor, V); })()`);
  // da qui la pagina non se ne va piu': un pulsante che porta altrove si preme e basta
  await p.route((u) => /index\.html|\?room=/.test(u.href), (r) => (r.request().isNavigationRequest() ? r.fulfill({ status: 204 }) : r.continue()));
  await p.evaluate(() => (window.__game ? __game.loop.render() : __editor.render()));
  if (sc.prima_di_girare) await sc.prima_di_girare(p);
  // (la tela prende i clic solo dopo il primo disegno, a schermata di caricamento sparita)
  await p.waitForFunction(() => { const e = document.elementFromPoint(innerWidth / 2, 6); return !!e && (e.id === "game" || !!e.closest(".net-overlay, .net-panel")); }, null, { timeout: 15000, polling: 50 });
  await p.evaluate(() => { __T.via(); const G = window.__game; (G || window.__editor).loop.start(); });
  // qualche fotogramma a vuoto: il suolo e le mura si cuociono poco alla volta, i caratteri, lo sfondo dei pannelli
  await p.evaluate((n) => { if (window.__game) for (let k = 0; k < n; k++) __game.loop.render(); }, sc.riscalda ?? 30);
  return { c, p, errs };
}

async function scena(b, name) {
  const sc = SCENE[name], N = Math.round(sc.sec * 60); if (sc.duo) return duo(b, name, sc, N);
  const W = sc.w || 1280, H = Math.round(W * 9 / 16), { c, p, errs } = await apri(b, sc, W, H, `/index.html?room=${sc.room}&nostart=1&seed=${sc.seed || 1}${sc.q || ""}`, {});
  const foto = (k) => fotoDi(p, k, (sc.room === "editor" && !sc.arrivo));
  if (sc.pre) await p.evaluate((n) => { const G = window.__game, r = G && G.loop.render; if (G) G.loop.render = () => {}; for (let k = -n; k < 0; k++) __T.tick(); if (G) G.loop.render = r; }, sc.pre);
  let out;
  if (cmd === "prova") {
    const marks = istanti(N); let q = 0;
    for (let k = 0; k < N; k++) {
      if (k === marks[q]) while (k === marks[q]) writeFileSync(`prova/${name}_${q++}.jpg`, await foto(k));
      else await p.evaluate(PASSO, k);
      if (q >= marks.length) break;
    }
    fogli(name, marks.length, marks.length > 6 ? 3 : 2, marks.length > 6 ? 640 : 960); out = `prova/${name}.jpg`;
  } else {
    const ff = codifica(`clip/${LINGUA}_${name}.mp4`);
    await p.evaluate((n) => window.H && H.nastro && H.nastro(n), N);
    for (let k = 0; k < N; k++) await manda(ff, await foto(k));
    writeFileSync(`clip/${LINGUA}_${name}.json`, JSON.stringify(await p.evaluate(() => (window.H && H.nastroFine ? H.nastroFine() : { colpi: [], continui: {} }))));
    ff.stdin.end(); await ff.fine; out = `${N} fotogrammi`;
  }
  if (sc.alla_fine) await sc.alla_fine(p);
  if (sc.dettagli) out += " " + JSON.stringify(await p.evaluate(() => S.nota || null));
  await c.close(); if (errs.length) throw new Error(errs.slice(0, 3).join(" | "));
  return out;
}

// due giocatori: due partite vere, collegate dal canale finto (?net=fake), una di fianco all'altra
async function duo(b, name, sc, N) {
  const L = await Promise.all([1, 2].map((parte) => apri(b, { ...sc, dpr: 1.2 }, 800, 900, `/index.html?room=${sc.room}&nostart=1&seed=${sc.seed || 1}&net=fake&delay=6&parte=${parte}`, { parte })));
  const P = L.map((l) => l.p);
  const posta = async () => { const o = await Promise.all(P.map((p) => p.evaluate(() => __game.net.link.drain()))); await Promise.all([P[1].evaluate((l) => __game.net.link.deliver(l), o[0]), P[0].evaluate((l) => __game.net.link.deliver(l), o[1])]); };
  await Promise.all(P.map((p) => p.evaluate(() => __game.net.link.open()))); for (let k = 0; k < 8; k++) await posta();
  for (let k = -(sc.pre || 0); k < 0; k++) { await Promise.all(P.map((p) => p.evaluate((k) => { const r = __game.loop.render; __game.loop.render = () => {}; if (S.tick) S.tick(k); __T.tick(); __game.loop.render = r; }, k))); await posta(); }
  const marks = istanti(N), ff = cmd === "gira" ? ["a", "b"].map((x) => codifica(`clip/${LINGUA}_${name}_${x}.mp4`)) : null; let q = 0;
  if (ff) await P[0].evaluate((n) => H.nastro(n), N);
  for (let k = 0; k < N; k++) {
    if (ff) { const f = await Promise.all(P.map((p) => fotoDi(p, k, false))); await Promise.all(f.map((x, j) => manda(ff[j], x))); }
    else if (k === marks[q]) { const f = await Promise.all(P.map((p) => fotoDi(p, k, false))); writeFileSync(`prova/${name}_${2 * q}.jpg`, f[0]); writeFileSync(`prova/${name}_${2 * q + 1}.jpg`, f[1]); if (++q >= marks.length) break; }
    else await Promise.all(P.map((p) => p.evaluate(PASSO, k)));
    await posta();
  }
  const st = await Promise.all(P.map((p) => p.evaluate(() => [__game.world._stepNo, __game.net.state, !!__game.net.desync, __game.hash ? __game.hash() : ""])));
  if (ff) { writeFileSync(`clip/${LINGUA}_${name}.json`, JSON.stringify(await P[0].evaluate(() => H.nastroFine()))); for (const f of ff) { f.stdin.end(); await f.fine; }
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", `clip/${LINGUA}_${name}_a.mp4`, "-i", `clip/${LINGUA}_${name}_b.mp4`, "-filter_complex", "[0][1]hstack,drawbox=x=957:y=0:w=6:h=1080:color=0xF2EFE6:t=fill", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "10", `clip/${LINGUA}_${name}.mp4`]); }
  else fogli(name, 2 * marks.length, 4, 480);
  for (const l of L) await l.c.close();
  const errs = L.flatMap((l) => l.errs); if (errs.length) throw new Error(errs.slice(0, 3).join(" | "));
  return JSON.stringify(st);
}

// ------------------------------------------------------------- cartelli e montaggio
// I cartelli fra una modalita' e l'altra: il titolo coi caratteri del gioco e la riga del logo,
// su trasparente (carte/<lingua>_<n>_<fotogramma>.png: la riga si apre, il titolo appare)
async function cartelli() {
  const T = { it: ["Campagna", "Schermaglia", "Multiplayer online", "Editor di mappe"], en: ["Campaign", "Skirmish", "Online multiplayer", "Map editor"] }[LINGUA === "it" ? "it" : "en"];
  const f = readFileSync(join(ROOT, "nuovi", "font", "CinzelDecorative-Bold.ttf")).toString("base64");
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.setContent(`<!doctype html><style>@font-face{font-family:CD;src:url(data:font/ttf;base64,${f})}
   body{margin:0;background:transparent;width:1920px;height:1080px;position:relative;overflow:hidden}
   #t{position:absolute;left:0;right:0;top:400px;text-align:center;font:132px/170px CD;letter-spacing:4px;font-feature-settings:"liga" 0,"clig" 0,"calt" 0,"dlig" 0,"rlig" 0,"kern" 0;color:transparent;background:linear-gradient(#2a2a28 35%,#54524d 85%);-webkit-background-clip:text}
   #g{position:absolute;left:0;right:0;top:400px;text-align:center;font:132px/170px CD;letter-spacing:4px;font-feature-settings:"liga" 0,"clig" 0,"calt" 0,"dlig" 0,"rlig" 0,"kern" 0;color:transparent;text-shadow:0 0 26px rgba(255,253,246,.95),0 0 60px rgba(255,253,246,.8)}
   svg{position:absolute;left:0;top:600px}</style><div id=g></div><div id=t></div>
   <svg width=1920 height=40><g fill="#6f6c65"><rect id=r y=18.5 height=3 /><path id=a d="M0 20 L16 12 L32 20 L16 28Z"/><path id=c d="M0 20 L16 12 L32 20 L16 28Z"/></g></svg>`);
  await p.evaluate(() => document.fonts.load("20px CD"));
  for (let n = 0; n < T.length; n++) for (let k = 0; k < 30; k++) {
    await p.evaluate(([s, u]) => {
      const e = 1 - (1 - u) ** 3, h = 330 * e, q = (i) => document.getElementById(i);
      for (const i of ["t", "g"]) { q(i).textContent = s; q(i).style.opacity = Math.min(1, u * 2.2); }
      q("r").setAttribute("x", 960 - h); q("r").setAttribute("width", 2 * h); q("a").setAttribute("transform", `translate(${960 - h - 26} 0)`); q("c").setAttribute("transform", `translate(${960 + h - 6} 0)`);
    }, [T[n], (k + 1) / 30]);
    await p.screenshot({ path: `carte/${LINGUA}_${n}_${String(k).padStart(3, "0")}.png`, omitBackground: true });
  }
  await b.close();
}

async function monta() {
  const BOZZA = what === "bozza", L = (n) => `${LINGUA}_${n}`;
  // [battuta, scena, da (s)]; ["carta", n, scena]: il titolo n sopra quella scena sfocata; ["logo", da, scena]: il titolo del gioco
  const M = [[0, "fuji"], [2, "raccolta"], [4, "costruzione"], [6, "scontro"],
    [8, "carta", 0, "ponte4"], [9, "m_campagna"], [11.5, "l1"], [12.75, "l5"], [14.5, "l9"],
    [16, "carta", 1, "assedio"], [17, "m_schermaglia"], [19.5, "mura"], [21, "caserma"], [22.25, "assedio"],
    [24, "carta", 2, "duo"], [25, "m_multi"], [26.5, "codice"], [27.75, "duo"],
    [32, "carta", 3, "ed_gioco"], [33, "editor"], [38.5, "ed_gioco"],
    [40, "incendio", 1.55], [40.5, "battaglia_p", 1.68], [41, "finale_p", 3.844 - B / 2], [42, "logo", 3.844 + B / 2, "finale_p"]], FINE = 45;
  await cartelli();
  execFileSync("python3", [join(CASA, "musica.py"), join(ROOT, "nuovi", "audio"), "mus.wav"], { stdio: "inherit" });
  const fr = (b) => Math.floor(b * B * 60 + 1e-6), VEC = new Set(["fuji", "ponte4", "incendio", "battaglia_p", "finale_p"]);
  const file = (n) => (VEC.has(n) ? join(V8, `${n}.mp4`) : `clip/${L(n)}.mp4`);
  const ff = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a], { stdio: "inherit" });
  const TOT = fr(FINE), VELO = "drawbox=c=0xDCD3C2@0.62:t=fill", COL = "scale=in_color_matrix=bt601:out_color_matrix=bt709:out_range=tv,format=yuv420p";
  // ogni pezzo per conto suo (piu' d'uno insieme), poi si uniscono
  const pezzi = M.map(([b, n, x = 0, y], k) => {
    const N = (k + 1 < M.length ? fr(M[k + 1][0]) : TOT) - fr(b), out = `pezzi/${L(String(k).padStart(2, "0"))}.mp4`, args = [], sfoca = "gblur=sigma=16";
    let f;
    if (n === "fuji") { args.push("-i", file(n)); f = `[0]tpad=stop=-1:stop_mode=clone,trim=end_frame=${N},${COL}[v]`; }
    else if (n === "carta") {
      args.push("-i", file(y), "-framerate", "60", "-i", `carte/${LINGUA}_${x}_%03d.png`);
      f = `[0]trim=end_frame=${N},setpts=PTS-STARTPTS,${sfoca},${VELO}[a];[1]tpad=stop=-1:stop_mode=clone,trim=end_frame=${N}[c];[a][c]overlay=format=auto,${COL}[v]`;
    } else if (n === "logo") {
      const a = Math.round(x * 60); args.push("-i", file(y), "-framerate", "60", "-loop", "1", "-t", "9", "-i", join(ROOT, "nuovi", "sprites", "logo_dustveil.png"));
      f = `[0]trim=start_frame=${a},setpts=PTS-STARTPTS,tpad=stop=-1:stop_mode=clone,trim=end_frame=${N},${sfoca},${VELO}[a];[1]format=rgba,fade=t=in:st=0:d=0.25:alpha=1[c];[a][c]overlay=x=(W-w)/2:y=(H-h)/2-10:shortest=1,fade=t=out:st=${(N / 60 - 0.8).toFixed(3)}:d=0.8,${COL}[v]`;
    } else { const a = Math.round(x * 60); args.push("-i", file(n)); f = `[0]trim=start_frame=${a}:end_frame=${a + N},setpts=PTS-STARTPTS,${COL}[v]`; }
    return { n, y, out, N, args: [...args, "-filter_complex", f + (BOZZA ? ";[v]scale=960:540[w]" : ""), "-map", BOZZA ? "[w]" : "[v]", "-frames:v", String(N), "-r", "60", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", BOZZA ? "ultrafast" : "medium", "-crf", BOZZA ? "24" : "17", "-profile:v", "high", "-g", "120",
      "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-threads", "2", out] };
  });
  for (const p of pezzi) { const f = file(["carta", "logo"].includes(p.n) ? p.y : p.n); if (!existsSync(f)) throw new Error("manca " + f); }
  const coda = what === "audio" ? [] : pezzi.filter((p, k) => !extra || extra.split(",").includes(String(k)));
  await Promise.all([1, 2].map(async () => { for (let p; (p = coda.shift());) await new Promise((ok, no) => spawn("ffmpeg", ["-v", "error", "-y", ...p.args], { stdio: "inherit" }).on("exit", (c) => (c ? no(new Error(p.n)) : ok()))); }));
  for (const p of pezzi) { const q = +execFileSync("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", p.out]).toString(); if (q !== p.N) throw new Error(`${p.n}: ${q} fotogrammi, ne servono ${p.N}`); }
  // i suoni: quelli annotati nelle riprese, piu' i colpi del montaggio
  const sc = M.map(([b, n, x], k) => ({ name: VEC.has(n) ? n : L(n), t0: fr(b) / 60, a: ["carta", "fuji", "logo"].includes(n) ? 0 : Math.round((x || 0) * 60), N: pezzi[k].N, n })).filter((s) => !["carta", "fuji", "logo"].includes(s.n)).map((s) => ({ ...s, z: s.a + s.N, vol: VEC.has(s.n) ? 0.8 : 1 }));
  for (const s of sc) copyFileSync(VEC.has(s.n) ? join(V8, `${s.n}.json`) : `clip/${s.name}.json`, `suoni/${s.name}.json`);
  const m = leggi("mus.wav").map((c) => c.map((v) => v * 1.35)) /* (il limitatore tiene i picchi) */;
  const { out, nota } = effetti(sc, VECCHIE, "suoni", join(GAME, "assets", "audio"), TOT / 60, m, +(process.env.SUONI || -6)), { mix, riduzione } = mescola(m, out);
  scrivi(`mix_${LINGUA}.wav`, mix); scrivi(`fx_${LINGUA}.wav`, out); console.log("limitatore", riduzione.toFixed(1));
  for (const s of nota) console.log(s.t0.toFixed(2).padStart(6), s.name.padEnd(18), "colpi", s.colpi, s.continui.join(" "));
  writeFileSync("lista.txt", pezzi.map((p) => `file '${p.out}'`).join("\n"));
  const fine = `funzioni_${LINGUA}${BOZZA ? "_bozza" : ""}.mp4`;
  ff("-f", "concat", "-safe", "0", "-i", "lista.txt", "-i", `mix_${LINGUA}.wav`, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-t", String(TOT / 60), "-movflags", "+faststart", fine);
  console.log(fine, TOT, "fotogrammi", (TOT / 60).toFixed(2), "s");
}

// ------------------------------------------------------------- tutto
if (cmd === "monta") await monta();
else {
  const names = what === "tutte" ? Object.keys(SCENE) : what.split(",");
  for (const n of names) if (!SCENE[n]) throw new Error(`scena sconosciuta: ${n}`);
  const s = await servi(); base = `http://127.0.0.1:${s.address().port}`;
  // le lunghe prima; `ed_gioco` vuole la mappa di `editor`, `duo` tiene due partite: dopo le altre
  for (const giro of [names.filter((n) => n !== "ed_gioco" && n !== "duo"), names.filter((n) => n === "ed_gioco"), names.filter((n) => n === "duo")]) {
    todo = giro.sort((a, b) => SCENE[b].sec - SCENE[a].sec);
    await Promise.all(Array.from({ length: Math.min(+process.env.IN_PARI || 3, todo.length) }, lane));
  }
  s.close();
}
