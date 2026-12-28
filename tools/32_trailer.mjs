// [§9.379, §9.380, richiesta dell'autore] Il trailer: un minuto di scene del
// gioco a tempo con la musica, 1920x1080 a 60 fps fissi. Il gioco vero in un Chromium senza finestra,
// un passo per fotogramma: la velocita' e' giusta anche se disegnare e' lento.
//
//   node tools/32_trailer.mjs prova <scene|tutte> [istanti]   un foglio per scena: prova/<scena>.jpg (istanti da 0 a 1: 0,0.35,0.7,1)
//   node tools/32_trailer.mjs controlla <scene|tutte>         chi compare o sparisce nell'inquadratura, chi si accavalla
//   node tools/32_trailer.mjs gira <scene|tutte>              le riprese: clip/<scena>.mp4 (~10 minuti in tutto)
//   node tools/32_trailer.mjs suoni <scene|tutte>             i suoni del gioco, scena per scena: clip/<scena>.json (li annota anche `gira`)
//   node tools/32_trailer.mjs mixa <musica> [1|2|3|4]          rifa' solo l'audio del trailer gia' montato (musica e suoni del gioco)
//   node tools/32_trailer.mjs monta [musica] [1|2|3|4]         trailer.mp4 dalle riprese (~3 minuti), con la musica se c'e'
//                                                             (il montaggio: uno per brano, §9.382; quelli dopo il primo in trailer_<n>.mp4)
//                                                             (il brano tagliato da tools/trailer/musica.py)
//
// Le scene sono nomi separati da virgole, o il numero di un montaggio (le sue scene); scene, ordine e tempi in
// tools/trailer/scene.mjs, gli aiuti nella pagina in tools/trailer/pagina.js.
// `fuji` e' l'apertura col logo di Mount Fuji Software. Scrive in
// build/trailer/ (non versionata; OUT=<cartella> per un'altra). Servono il
// gioco costruito (game/dist, game/assets), ffmpeg e Playwright come le
// prove nel browser (PLAYWRIGHT_MODULE se non e' nel progetto). IN_PARI: le
// scene girate insieme (3; ognuna tiene occupato piu' di un processore).
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { leggi, scrivi, effetti, mescola } from "./trailer/suoni.mjs";
import { SCENE, MONTAGGI, FPS, fr, scalette } from "./trailer/scene.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), GAME = join(ROOT, "game");
const OUT = process.env.OUT || join(ROOT, "build", "trailer"), CLIP = join(OUT, "clip"), PROVA = join(OUT, "prova");
const W = 1920, HH = 1080, FUJI = 3.85;
const [cmd, what = "", extra = ""] = process.argv.slice(2);
if (!["prova", "controlla", "gira", "suoni", "mixa", "monta"].includes(cmd)) { console.error("uso: node tools/32_trailer.mjs prova|controlla|gira|suoni|mixa|monta (vedi in testa al file)"); process.exit(1); }
// il montaggio: uno per brano (monta e mixa: il numero dopo la musica; se manca, il primo)
const QUALE = ["monta", "mixa"].includes(cmd) ? extra || "1" : "1";
if (!MONTAGGI[QUALE]) throw new Error(`montaggio sconosciuto: ${QUALE}`);
const { scene: MONTAGGIO, fine: FINE, velo: VELO, titolo: TITOLO, sfuma: SFUMA } = MONTAGGI[QUALE], NOME = (n) => join(OUT, n.replace(".", QUALE === "1" ? "." : `_${QUALE}.`));
for (const d of [CLIP, PROVA]) mkdirSync(d, { recursive: true });
const ffmpeg = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a.map(String)], { stdio: "inherit" });
const X264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", FPS, "-fps_mode", "cfr"];

if (cmd === "monta") monta(what); else if (cmd === "mixa") mixa(what); else await riprese();

// ------------------------------------------------------------- riprese
async function riprese() {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
  const di = (q) => q.flatMap((m) => m.scene.map((e) => e[0]));
  const names = [...new Set(!what || what === "tutte" ? di(Object.values(MONTAGGI)) : MONTAGGI[what] ? di([MONTAGGI[what]]) : what.split(","))];
  for (const n of names) if (n !== "fuji" && !SCENE[n]) throw new Error(`scena sconosciuta: ${n}`);
  if (!existsSync(join(GAME, "dist", "app.js"))) throw new Error("manca game/dist: cd game && npm install && npm run build");
  const srv = await serve(), base = `http://127.0.0.1:${srv.address().port}`;
  const todo = names.filter((n) => !["controlla", "suoni"].includes(cmd) || n !== "fuji");
  // le piu' lunghe per prime; un browser per fila (dividono il disegno in software)
  todo.sort((a, b) => (b === "fuji" ? FUJI : SCENE[b].sec) - (a === "fuji" ? FUJI : SCENE[a].sec));
  let bad = 0;
  const lane = async () => {
    const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    for (let n; (n = todo.shift());) {
      const t0 = Date.now();
      try {
        const r = n === "fuji" ? await fuji(b, base) : await scena(b, base, n);
        console.log(`${n}: ${r} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      } catch (e) { bad++; console.error(`${n}: ERRORE ${e.message}`); }
    }
    await b.close();
  };
  await Promise.all(Array.from({ length: Math.min(Number(process.env.IN_PARI) || 3, todo.length) }, lane));
  srv.close();
  if (bad) process.exitCode = 1;
}

function serve() {
  const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png",
    ".ttf": "font/ttf", ".webmanifest": "application/json", ".wasm": "application/wasm" };
  const s = createServer((q, r) => {
    const f = join(GAME, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)));
    try { const d = readFileSync(f); r.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" }); r.end(d); }
    catch { r.writeHead(404); r.end(); }
  });
  return new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(s)));
}

// i fotogrammi in fila a ffmpeg
function encoder(file, codec, crf) {
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", codec, "-i", "-",
    ...X264.map(String), "-preset", "veryfast", "-crf", String(crf), "-threads", "2", file], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((ok, no) => ff.on("close", (c) => (c ? no(new Error("ffmpeg " + c)) : ok())));
  return { add: async (b) => { if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once("drain", r)); }, end: () => { ff.stdin.end(); return done; } };
}

async function scena(b, base, name) {
  const sc = SCENE[name], N = Math.round(sc.sec * FPS);
  const c = await b.newContext({ viewport: { width: W, height: HH }, deviceScaleFactor: 1 }), p = await c.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((o) => localStorage.setItem("535.skirmish", JSON.stringify(o)),
    { fog: "none", daynight: "day", rain: "off", difficulty: "normal", style: "balanced", start: "A", ...sc.sk });
  await p.goto(`${base}/index.html?room=${sc.room}&nostart=1&seed=1`);
  await p.waitForFunction(() => window.__game && window.__game.ready, null, { timeout: 120000 });
  await p.addScriptTag({ content: readFileSync(join(ROOT, "tools", "trailer", "pagina.js"), "utf8") });
  await p.evaluate(`window.S = ${JSON.stringify(sc.par || {})}; ({ ${sc.setup.toString()} }).setup(H, S); H.warm();`);
  let out;
  if (cmd === "controlla") out = await p.evaluate((n) => H.check(n), N);
  else if (cmd === "suoni") {
    const r = await p.evaluate((n) => H.suoni(n), N), q = {};
    for (const e of r.colpi) q[e[1]] = (q[e[1]] || 0) + 1;
    nastro(name, r); out = [...Object.entries(q).map(([a, b]) => `${a} ${b}`), ...Object.keys(r.continui).map((a) => `${a} (continuo)`)].join(", ") || "nessun suono";
  } else if (cmd === "prova") {
    const marks = (extra || "0,0.35,0.7,1").split(",").map((f) => Math.min(N - 1, Math.round(Number(f) * (N - 1))));
    let k = 0;
    for (const [q, m] of marks.entries()) {
      await p.evaluate(([a, z, n]) => { for (let j = a; j < z; j++) H.step(j, n); }, [k, m, N]); k = Math.max(k, m);
      writeFileSync(join(PROVA, `${name}_${q}.jpg`), await shot(p, m, N, false));
    }
    ffmpeg("-i", join(PROVA, `${name}_%d.jpg`), "-frames:v", 1, "-vf", `trim=end_frame=${marks.length},scale=960:-1,tile=2x${Math.ceil(marks.length / 2)}`, join(PROVA, `${name}.jpg`));
    out = join(PROVA, `${name}.jpg`);
  } else {
    const ff = encoder(join(CLIP, `${name}.mp4`), "mjpeg", 10);
    await p.evaluate((n) => H.nastro(n), N);
    for (let k = 0; k < N; k++) await ff.add(await shot(p, k, N, true));
    nastro(name, await p.evaluate(() => H.nastroFine()));
    await ff.end(); out = `${N} fotogrammi`;
  }
  await c.close();
  if (errs.length) throw new Error(errs[0]);
  return out;
}
// [§9.381] i suoni della scena, accanto alla ripresa
function nastro(name, r) { writeFileSync(join(CLIP, `${name}.json`), JSON.stringify(r)); }
// il fotogramma k di n (con `step` prima il passo di gioco), JPEG. Disegno e
// lettura nello stesso turno: il canvas WebGL non conserva l'immagine
function shot(p, k, n, step) {
  return p.evaluate(async ([k, n, step]) => {
    if (step) H.step(k, n);
    H.draw(k, n);
    const bl = await new Promise((r) => document.querySelector("canvas").toBlob(r, "image/jpeg", 0.96)), u = new Uint8Array(await bl.arrayBuffer());
    let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  }, [k, n, step]).then((s) => Buffer.from(s, "base64"));
}

// L'apertura: il logo della schermata di caricamento (game/src/loadlogo.js)
// con l'effetto "polvere", alla velocita' del gioco, poi sfuma nel fondo.
async function fuji(b, base) {
  const p = await b.newPage({ viewport: { width: W, height: HH } }), N = Math.round(FUJI * FPS), FADE = 18;
  await p.route("**/fuji.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><style>
    html,body{margin:0;height:100%;overflow:hidden;background:#1b1d17}
    #loading{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);color:#e8e2d0}
    #logo{position:relative;height:620px;aspect-ratio:841/1109} #logo svg{position:absolute;overflow:visible}
    #logo .shine,#bar{display:none}</style>
    <div id="loading"><div id="logo"></div><div id="bar"></div></div><script type="module" src="./src/loadlogo.js"></script>` }));
  await p.goto(`${base}/fuji.html`); await p.waitForFunction(() => window.dvLoad);
  await p.evaluate(() => {
    for (let k = 0; k < 500 && dvLoad.effect !== "polvere"; k++) dvLoad.show();
    window.A = document.getAnimations(); for (const a of A) a.pause();
  });
  const at = (k) => p.evaluate(([ms, f]) => {
    for (const a of A) a.currentTime = ms;
    document.getElementById("loading").style.opacity = 1 - f * f * (3 - 2 * f);
  }, [k * 1000 / FPS, Math.max(0, (k - (N - FADE)) / (FADE - 1))]);
  if (cmd === "prova") {
    await at(120); await p.screenshot({ path: join(PROVA, "fuji.jpg"), type: "jpeg", quality: 92 }); await p.close();
    return join(PROVA, "fuji.jpg");
  }
  const ff = encoder(join(CLIP, "fuji.mp4"), "png", 8);
  for (let k = 0; k < N; k++) { await at(k); await ff.add(await p.screenshot({ type: "png" })); }
  await ff.end(); await p.close();
  return `${N} fotogrammi`;
}

// ------------------------------------------------------------- montaggio
// [§9.381] la colonna sonora: la musica e i suoni del gioco (suoni.mjs) in mix.wav, i soli suoni in suoni.wav
function colonna(musica) {
  const m = musica ? leggi(musica) : null, scene = scalette(MONTAGGI[QUALE]).map((s) => ({ ...s, t0: s.t0 / FPS, su: s.su / FPS, giu: s.giu / FPS }));
  const { out, nota } = effetti(scene, SCENE, CLIP, join(GAME, "assets", "audio"), fr(FINE) / FPS, m, MONTAGGI[QUALE].suoni), { mix, riduzione } = mescola(m, out);
  scrivi(NOME("suoni.wav"), out); scrivi(NOME("mix.wav"), mix);
  for (const s of nota) console.log(`${s.t0.toFixed(2).padStart(6)}  ${s.name.padEnd(10)} colpi ${String(s.colpi).padStart(2)}  ${s.continui.join(" ")}`);
  console.log(`limitatore: al piu' ${riduzione.toFixed(1)} dB`);
  return NOME("mix.wav");
}
function mixa(musica) {
  const v = NOME("trailer.mp4"), t = NOME("nuovo.mp4");
  ffmpeg("-i", v, "-i", colonna(musica), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-movflags", "+faststart", t);
  renameSync(t, v); console.log(v);
}
function monta(musica) {
  const brano = musica && colonna(musica);
  // lo stacco sta sul fotogramma dell'attacco della nota, o su quello prima
  const L = scalette(MONTAGGI[QUALE]), n = L.length, tot = fr(FINE), dur = SFUMA ? (tot - L[n - 1].t0) / FPS : FINE - MONTAGGIO[n - 1][1];
  const args = [], f = [];
  L.forEach(({ name, a: A, z: Z }, k) => {
    const file = join(CLIP, `${name}.mp4`);
    if (!existsSync(file)) throw new Error(`manca ${file}: node tools/32_trailer.mjs gira ${name}`);
    const has = Number(execFileSync("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", file]).toString());
    if (has < Z) throw new Error(`${name}: ${has} fotogrammi girati, ne servono ${Z}`);
    args.push("-i", file);
    const cut = `[${k}]trim=start_frame=${A}:end_frame=${Z},setpts=PTS-STARTPTS`;
    if (k === n - 1) {
      // la polvere: il campo si sfoca e si vela di chiaro, poi il titolo scuro
      f.push(`${cut},split[fa][fb]`,
        `[fb]trim=start=${VELO},setpts=PTS-STARTPTS,gblur=sigma=16,drawbox=c=0xDCD3C2@0.62:t=fill,format=yuva420p,fade=t=in:st=0:d=1.2:alpha=1,setpts=PTS+${VELO}/TB[fv]`,
        "[fa][fv]overlay=eof_action=pass[fc]",
        `[${n}]format=rgba,fade=t=in:st=${TITOLO}:d=0.25:alpha=1[fl]`,
        `[fc][fl]overlay=x=(W-w)/2:y=(H-h)/2-10:shortest=1,fade=t=out:st=${dur - 0.8}:d=0.8,format=yuv420p[v${k}]`);
    } else f.push(`${cut}${k > 0 && MONTAGGIO[k - 1][0] === "fuji" ? ",fade=t=in:st=0:d=0.4:color=0x1b1d17" : ""},format=yuv420p[v${k}]`);
  });
  args.push("-framerate", FPS, "-loop", 1, "-t", Math.ceil(dur) + 1, "-i", join(ROOT, "nuovi", "sprites", "logo_dustveil.png"));
  if (SFUMA) {
    // il logo e la prima scena in fila, poi ognuna si scioglie nella seguente (i tempi contati in
    // fotogrammi: con fps= l'arrotondamento mangiava l'ultimo)
    const B = `settb=1/${FPS},setpts=N`; f.push(`[v0][v1]concat=n=2:v=1,${B}[x1]`);
    for (let k = 2; k < n; k++) f.push(`[v${k}]${B}[w${k}]`, `[x${k - 1}][w${k}]xfade=transition=fade:duration=${L[k].su / FPS}:offset=${L[k].t0 / FPS}[x${k}]`);
  }
  f.push(`${SFUMA ? `[x${n - 1}]` : `${L.map((_, k) => `[v${k}]`).join("")}concat=n=${n}:v=1,`}scale=in_color_matrix=bt601:out_color_matrix=bt709:out_range=tv[v]`);
  const out = NOME("trailer.mp4");
  if (brano) args.push("-i", brano);
  ffmpeg(...args, "-filter_complex", f.join(";"), "-map", "[v]", ...(brano ? ["-map", `${n + 1}:a`, "-c:a", "aac", "-b:a", "320k", "-t", tot / FPS] : ["-an"]),
    "-frames:v", tot, ...X264, "-preset", "medium", "-crf", 17, "-profile:v", "high",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", out);
  for (const [name, t] of MONTAGGIO) console.log(`${t.toFixed(2).padStart(6)}  ${name}`);
  console.log(`${out}: ${tot} fotogrammi, ${tot / FPS} s`);
}
