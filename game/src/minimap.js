// [§9.109, richieste dell'autore] La minimappa ridisegnata (manager.js
// drawMinimap la usa). Il fondo resta quello dell'originale, trasparente
// (decisione dell'autore: piu' coprente prenderebbe troppo spazio); sopra:
// - l'acqua dei fiumi in azzurro, larga quanto il fiume (dalla mappa
//   dell'acqua della room, effects.js waterMap: fiumi dipinti e a linee,
//   senza le parti coperte dai ponti), a corse orizzontali di pixel della
//   minimappa, rifatte solo se cambia la scala;
// - le montagne col simbolo dell'autore (§9.115), nocciola, grande quanto il
//   disegno della montagna e dentro la minimappa; [§9.237] quelle del
//   generatore con la loro cresta;
// - gli alberi come prima (triangoli), di un verde piu' tenue e meno saturo;
// - gli edifici con le loro icone (le icone dell'interfaccia, bianche: mm_*
//   da tools/05_atlas.py), del colore della parte: marroni i tuoi, blu i
//   nemici, larghi quanto la loro impronta (la maschera) in scala, fra
//   MM.build px; i cantieri piu' trasparenti, le torri chiuse del livello 6
//   grigie; mura e porte linee. Le unita' puntini (§9.110: le icone in
//   gruppo facevano una macchia);
// - [§9.349] le mura nuove (cinta.js, drawCinta): la pietra un'onda quadra,
//   la palizzata una linea dritta, le torrette rombi, le porte la saracinesca;
// - [§9.110] acqua e parte scoperta coi bordi sfumati; col puntatore sopra
//   piu' opaca solo la parte scoperta (la nebbia di guerra).

import { waterMap } from "./effects.js";
import { triangulate } from "./mountains.js"; // §9.237
import { makeColourRgb } from "./colours.js";
import { packColor } from "./gl.js"; // §9.241
import { dhypot, dsin } from "./dmath.js"; // §9.152
import { CINTA_GEO } from "./cintageo.js"; // §9.349: la base delle torrette

export const MM = {
  // [§9.110, richiesta dell'autore] i tuoi marroni (in §9.109 rosso caldo
  // 226, 74, 46; nell'originale c_red): gli allarmi sono arancioni
  ally: makeColourRgb(124, 72, 36),
  enemy: makeColourRgb(46, 112, 232),
  grey: makeColourRgb(130, 130, 130),
  selected: 0xffffff,                   // [§9.114] i tuoi selezionati, bianchi
  water: makeColourRgb(120, 182, 226), waterAlpha: 0.8,
  tree: makeColourRgb(112, 146, 104), treeAlpha: 0.6,
  unit: 1.7,                            // [§9.110] raggio minimo dei puntini delle unita' (px; 50/sz come l'originale)
  build: [7, 22],                       // px, le icone degli edifici (min, max)
  // [§9.351, richiesta dell'autore: "le torri (non quelle delle mura) sarebbero
  // da disegnare piu' grandi"] per icona, quanto piu' grande della sua misura
  // (l'impronta in scala fra MM.build): la torre ha un'impronta piccola e
  // un'icona alta e stretta, e veniva meno della meta' di una casa
  buildK: { mm_torre: 1.6 },
  site: 0.45,                           // alpha dei cantieri
  // [§9.109] le montagne: spente in attesa dello sprite dell'autore (la
  // catena di cime provata non lo convinceva); [§9.115] ora col suo simbolo
  mountains: true,
  mountain: makeColourRgb(166, 123, 91), // nocciola
  mountainAlpha: 0.9,
  mountainFill: 0.9,                     // il simbolo occupa al piu' il 90% del disegno della montagna
  // [§9.237] le montagne del generatore: la loro cresta (px della minimappa,
  // al piu'), la base appena accennata; colline e dune coi loro colori
  crest: 2.2, baseAlpha: 0.28,
  // [§9.239, richiesta dell'autore: "aggiungerei proprio il profilo,
  // facciamo prove"] come si disegnano: "crest" la cresta sulla base velata
  // (§9.237), "profile" la sagoma del disegno piena e la cresta scura,
  // "shaded" la sagoma con la luce delle facce, "ink" e in piu' l'inchiostro
  // degli speroni, sottile
  mtnStyle: "pen", profileAlpha: 0.85,
  // [§9.240, proposta dell'autore: "teniamo solo l'inchiostro, tipo mappa
  // medievale, senza le campiture colorate"] "pen": tutte le linee del
  // disegno (contorno, speroni, linee delle facce, cresta) e nient'altro, a
  // inchiostro seppia; lo spessore di ogni tratto quello del gioco per
  // penK (fra penMin e penMax px); colline e dune piu' leggere (come nel gioco)
  // ([§9.241, richiesta dell'autore: "E1 direi perfetta, anche di un colore
  // piu' chiaro magari e se si riesce anche un po' di antialiasing"] lo
  // spessore sottile, E1, e una seppia piu' chiara (era 58, 42, 28 a 0,9);
  // i tratti cotti una volta (penMark) con un canvas 2D, che li smussa)
  pen: makeColourRgb(104, 82, 60), penAlpha: 0.85, penK: 0.25, penMin: 0.4, penMax: 2.2,
  penSkin: { rock: 1, grass: 0.72, sand: 0.68 }, // (§9.241: con la seppia chiara un po' di piu' di 0,6 e 0,55)
  skin: { rock: makeColourRgb(166, 123, 91), grass: makeColourRgb(104, 150, 74), sand: makeColourRgb(200, 164, 96) },
  // [§9.110] col puntatore sopra il fondo piu' opaco (0,69 invece di 0,19)
  // solo sulla parte scoperta dal giocatore: il bianco che manca, sopra il
  // fondo di sempre
  explored: (0.69 - 0.19) / (1 - 0.19),
  // [§9.111] lo stesso col vetro: sopra il fondo gia' tutto sfocato (con
  // meno brina) il bianco che porta la parte scoperta alla chiarezza del
  // vetro a 0,69 (brina 0,3, bianco 0,69 x 0,65: 61% verso il bianco)
  exploredGlass: 0.52,
  hoverTime: 0.3, // s: il passaggio col puntatore (sfocatura e parte scoperta)
  // [§9.113, richiesta dell'autore] la scala (global.sz: px di room per px
  // della minimappa) fra questi limiti (l'originale non ne aveva: col "+"
  // arrivava a 0 e sotto), e lo zoom morbido come quello del mondo (§9.83):
  // la scala disegnata insegue quella scelta di szEase della distanza a passo
  szRange: [12, 60],
  szEase: 0.25,
  // [§9.349] le mura nuove: lo spessore della linea, il dente dell'onda
  // (alto e, [§9.350], lungo lungo il muro, px della minimappa) e la mezza
  // larghezza minima del rombo delle torrette
  wallW: 1, wallTooth: 3, wallStep: 6, turretMin: 2,
};
// [§9.156, richiesta dell'autore] i colori delle due parti dalla parte di
// chi guarda: i tuoi marroni e gli altri blu; nella partita a due, per chi
// gioca il blu, i suoi blu e quelli del rosso marroni ([mine, theirs])
export const sideColours = (world) => (world && world.mp && world.mp.local === 2 ? [MM.enemy, MM.ally] : [MM.ally, MM.enemy]);
export const clampSz = (s) => Math.max(MM.szRange[0], Math.min(MM.szRange[1], s));

// nome dell'oggetto -> icona (mm_<nome>)
const ICONS = [
  // [§9.110] le risorse (prima delle famiglie: castelloruin non e' un castello)
  [/miniera/, "miniera"], [/pietr/, "stone"], [/ruin|colosseo/, "ruin"],
  [/omino/, "omino"], [/warrior/, "guerriero"], [/picchiere/, "picchiere"], [/arciere/, "arciere"],
  [/cavaliere/, "cavaliere"], [/catapulta/, "catapulta"], [/ariete/, "ariete"],
  [/casa|house/, "casa"], [/caserma/, "caserma"], [/stalla/, "stalla"], [/castello/, "castello"],
  [/chiesa|monastero/, "chiesa"], [/magazzino/, "magazzino"], [/barn|mulino/, "barn"], [/torre/, "torre"],
  [/centro/, "centro"], [/campo/, "corn"],
  [/cinta_porta|paliz_porta/, "gate"], // [§9.349] le porte delle mura nuove (le vecchie sono linee: isWall); §9.360: anche quella di legno
];
const iconCache = new Map();
export function mmIcon(obj) {
  let v = iconCache.get(obj);
  if (v === undefined) {
    const m = ICONS.find(([re]) => re.test(obj));
    v = m ? "mm_" + m[1] : null;
    iconCache.set(obj, v);
  }
  return v;
}
export const isWall = (obj) => /^(enemy_)?(mura|porta)_/.test(obj);
const isSite = (obj) => /_fond$|cantiere/.test(obj);

// [§9.110] La copertura di ogni pixel della minimappa (0-1) diventa corse
// orizzontali di pixel con la stessa alpha (a sedicesimi): l'interno pieno
// in poche corse lunghe, i bordi pixel per pixel, sfumati (antialiasing;
// prima l'acqua era piena o vuota, a scalini). La copertura si moltiplica per
// quella degli angoli arrotondati della minimappa (raggio R), cosi' niente
// esce dalla sua forma.
export function runsOf(cov, mw, mh, R) {
  const runs = [];
  const corner = (x, y) => {
    const cx = x + 0.5, cy = y + 0.5;
    const qx = cx < R ? R - cx : cx > mw - R ? cx - (mw - R) : 0;
    const qy = cy < R ? R - cy : cy > mh - R ? cy - (mh - R) : 0;
    if (!qx || !qy) return 1;
    return Math.max(0, Math.min(1, R + 0.5 - dhypot(qx, qy)));
  };
  for (let y = 0; y < mh; y++) {
    let x0 = 0, a0 = 0;
    const edge = y + 0.5 < R || y + 0.5 > mh - R; // (gli angoli solo nelle righe di sopra e di sotto)
    for (let x = 0; x <= mw; x++) {
      const a = x < mw ? Math.round((edge ? cov[y * mw + x] * corner(x, y) : cov[y * mw + x]) * 16) / 16 : 0;
      if (a !== a0) {
        if (a0 > 0) runs.push([x0, y, x - x0, a0]);
        x0 = x; a0 = a;
      }
    }
  }
  return runs;
}

// k: [§9.113] le corse calcolate alla scala scelta, disegnate durante lo
// zoom morbido ingrandite di k (niente ricalcolo a ogni fotogramma)
function drawRuns(d, runs, ox, oy, col, alpha, k = 1) {
  d.setColour(col);
  for (const [x, y, n, a] of runs) {
    d.setAlpha(alpha * a);
    d.rectangle(ox + x * k, oy + y * k, ox + (x + n) * k - 1, oy + (y + 1) * k - 1, false); // (rectangle comprende l'ultimo pixel [I])
  }
  d.setAlpha(1);
}

// la copertura per pixel della minimappa di una griglia di room (celle da
// C px; T: il valore 0-1 di ogni byte della griglia): la media delle celle
// col centro nel pixel. [§9.373] In quale pixel cade ogni cella dipende solo
// dalle misure: si tiene in `m` (pixelsOf), e a ogni giro restano le somme
export function pixelsOf(gw, gh, C, sz, mw, mh) {
  const X = new Int32Array(gw), Y = new Int32Array(gh), n = new Uint16Array(mw * mh);
  for (let cx = 0; cx < gw; cx++) X[cx] = Math.min(mw - 1, Math.floor((cx + 0.5) * C / sz));
  for (let cy = 0; cy < gh; cy++) {
    Y[cy] = Math.min(mh - 1, Math.floor((cy + 0.5) * C / sz)) * mw;
    for (let cx = 0; cx < gw; cx++) n[Y[cy] + X[cx]]++;
  }
  return { X, Y, n, gw, gh, size: mw * mh };
}
export function coverage({ X, Y, n, gw, gh, size }, grid, T) {
  const sum = new Float32Array(size);
  for (let cy = 0, k = 0; cy < gh; cy++) {
    const y = Y[cy];
    for (let cx = 0; cx < gw; cx++, k++) { const v = grid[k]; if (v) sum[y + X[cx]] += T[v]; }
  }
  for (let p = 0; p < size; p++) sum[p] = n[p] ? sum[p] / n[p] : 0;
  return sum;
}
const BYTE = Float64Array.from({ length: 256 }, (_, k) => k / 255), FLAG = Float64Array.from({ length: 256 }, (_, k) => k);
const sameCov = (a, b) => { for (let p = 0; p < a.length; p++) if (a[p] !== b[p]) return false; return a.length === b.length; };

const dims = (w, sz) => [Math.ceil(w.roomW / sz), Math.ceil(w.roomH / sz)];

// il raggio degli angoli della minimappa alla scala sz (come drawMinimap)
const radiusAt = (w, sz) => Math.min(40, w.roomW / sz / 2, w.roomH / sz / 2);

// [§9.110] la copertura della parte scoperta (fog.explored) per pixel della
// minimappa alla scala szT, rifatta ogni EXPLORED_EVERY passi; null senza
// nebbia (fogOn falso: menu, trucco), cioe' tutto scoperto
const EXPLORED = new WeakMap(), EXPLORED_EVERY = 30;
function exploredCov(w, szT, fogOn) {
  const F = w.fog;
  if (!F || !fogOn) return null;
  let c = EXPLORED.get(w);
  if (!c || c.sz !== szT || w._stepNo - c.at >= EXPLORED_EVERY || w._stepNo < c.at) {
    const [mw, mh] = dims(w, szT);
    const m = c && c.sz === szT ? c.m : pixelsOf(F.gw, F.gh, F.cell, szT, mw, mh);
    const cov = coverage(m, F.explored, BYTE);
    // (§9.373: niente di nuovo scoperto, valgono le corse di prima)
    if (c && c.m === m && sameCov(cov, c.cov)) c.at = w._stepNo;
    else EXPLORED.set(w, (c = { sz: szT, at: w._stepNo, m, cov, runs: runsOf(cov, mw, mh, radiusAt(w, szT)) }));
  }
  return c;
}

// l'acqua: dalla mappa dell'acqua (fiumi dipinti e a linee), la copertura
// rifatta solo se cambia la scala. [§9.115, richiesta dell'autore] e solo
// dove la mappa e' scoperta: la copertura dell'acqua per quella della parte
// scoperta, pixel per pixel (il fiume si rivela a pezzi, man mano, coi bordi
// sfumati come la nebbia); le corse si rifanno quando cambia la parte
// scoperta. sz: la scala disegnata; szT: quella scelta, a cui si calcolano
const WATER = new WeakMap();
export function drawWater(d, w, ox, oy, sz, szT = sz, fogOn = false) {
  let c = WATER.get(w);
  if (!c || c.sz !== szT) {
    const wm = waterMap(w), [mw, mh] = dims(w, szT);
    WATER.set(w, (c = { sz: szT, cov: wm ? coverage(pixelsOf(wm.gw, wm.gh, wm.C, szT, mw, mh), wm.grid, FLAG) : null, runs: null, ex: undefined }));
  }
  if (!c.cov) return;
  const ex = exploredCov(w, szT, fogOn);
  if (!c.runs || c.ex !== ex) {
    const [mw, mh] = dims(w, szT);
    const cov = ex ? c.cov.map((v, p) => v * ex.cov[p]) : c.cov;
    c.runs = runsOf(cov, mw, mh, radiusAt(w, szT));
    c.ex = ex;
  }
  if (c.runs.length) drawRuns(d, c.runs, ox, oy, MM.water, MM.waterAlpha, szT / sz);
}

// [§9.110, proposta dell'autore] la nebbia di guerra sulla minimappa: senza
// puntatore niente cambia; col puntatore sopra diventa piu' opaca solo la
// parte scoperta
export function drawExplored(d, w, ox, oy, sz, alpha = MM.explored, szT = sz) {
  const c = exploredCov(w, szT, true);
  if (!c) return false;
  drawRuns(d, c.runs, ox, oy, 0xffffff, alpha, szT / sz);
  return true;
}

// [§9.115, richiesta dell'autore] il simbolo delle montagne: il disegno
// dell'autore (mm_montagna, linee bianche 93 x 75 colorate nocciola), grande
// quanto il disegno della montagna in scala (il trim dello sprite: le tele
// delle montagne, fino a 2342 x 1461, sono in gran parte vuote), al centro
// della sua parte dentro la minimappa (gli sprite delle montagne sporgono
// spesso oltre i bordi della mappa). Prima (§9.109) una catena di cime
// disegnata a triangoli: non convinceva.
const MTN_W = 93, MTN_H = 75; // il disegno, ritagliato (nuovi.json derivati)
// [§9.115, richiesta dell'autore] solo se scoperte: l'alpha cresce con la
// parte scoperta del disegno (piena da MTN_SEEN in su), cosi' una montagna
// compare sfumando man mano che la si scopre
const MTN_SEEN = 0.35;
export function drawMountains(d, w, ox, oy, sz, szT = sz, fogOn = false) {
  if (!MM.mountains) return;
  const mw = w.roomW / sz, mh = w.roomH / sz;
  const ex = exploredCov(w, szT, fogOn), [ew] = dims(w, szT), kT = sz / szT;
  // ([§9.241] i pixel veri per pixel CSS: i tratti cotti a quella misura)
  const px = d.r && d.r.canvas && w.cam && w.cam.cssW ? Math.max(1, Math.min(3, d.r.canvas.width / w.cam.cssW)) : 1;
  // i riquadri dei disegni: le montagne dipinte (il trim dello sprite) e
  // ([§9.214] quelle del generatore (la loro bbox)
  const boxes = [];
  for (const i of w.instances) {
    if (!i.alive || !i.object.startsWith("montagna") || !i.sprite_index) continue;
    const fr = w.assets.frame(i.sprite_index, 0);
    if (!fr) continue;
    const [tx, ty, tw, th] = fr.f.trim, [sx, sy] = [i.image_xscale || 1, i.image_yscale || 1];
    const bx0 = i.x + (tx - fr.s.origin[0]) * sx, by0 = i.y + (ty - fr.s.origin[1]) * sy;
    boxes.push([Math.min(bx0, bx0 + tw * sx), Math.min(by0, by0 + th * sy), Math.max(bx0, bx0 + tw * sx), Math.max(by0, by0 + th * sy)]);
  }
  // ([§9.214] quelle del generatore (la loro bbox); [§9.237] col disegno
  // della loro cresta, non col simbolo)
  for (const g of w.mountains || []) boxes.push([...g.bbox, g]);
  for (const b of boxes) {
    // il disegno in px della minimappa, ristretto alla minimappa
    const x0 = Math.max(0, b[0] / sz), x1 = Math.min(mw, b[2] / sz);
    const y0 = Math.max(0, b[1] / sz), y1 = Math.min(mh, b[3] / sz);
    if (x1 - x0 < 6 || y1 - y0 < 5) continue;
    let seen = 1;
    if (ex) { // la parte scoperta del riquadro (in px della scala szT)
      let sum = 0, n = 0;
      const X0 = Math.floor(x0 * kT), X1 = Math.ceil(x1 * kT), Y0 = Math.floor(y0 * kT), Y1 = Math.ceil(y1 * kT);
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const v = ex.cov[y * ew + x]; if (v !== undefined) { sum += v; n++; } }
      seen = n ? Math.min(1, sum / n / MTN_SEEN) : 0;
      if (seen <= 0.01) continue;
    }
    if (b[4]) { crestMark(d, b[4], ox, oy, sz, seen, px, mw, mh); continue; }
    const k = Math.min((x1 - x0) / MTN_W, (y1 - y0) / MTN_H) * MM.mountainFill;
    d.setAlpha(1);
    d.spriteExt("mm_montagna", 0, ox + (x0 + x1) / 2, oy + (y0 + y1) / 2, k, k, 0, MM.mountain, MM.mountainAlpha * seen);
  }
  d.setAlpha(1);
}

// [§9.237, richiesta dell'autore: "visto che la cresta e' procedurale
// potrebbe essere un tocco di classe usare la stessa cresta sulla
// minimappa"] una montagna del generatore nella minimappa: la base (il
// contorno sul terreno, l'ostacolo) appena velata e sopra la cresta come la
// si vede (mountainGeometry crest: la linea del cielo), spessa MM.crest px,
// piu' sottile per le montagne piccole; del colore della pelle (roccia,
// colline, dune); sfuma come il simbolo, con la parte scoperta
function crestMark(d, g, ox, oy, sz, seen, k = 1, mw = Infinity, mh = Infinity) {
  const col = MM.skin[g.skin] || MM.mountain, style = MM.mtnStyle;
  const P = (q) => [ox + q[0] / sz, oy + q[1] / sz];
  const tri = (T, c, a) => {
    d.setAlpha(a);
    for (let i = 0; i < T.length; i += 6) {
      const [ax, ay] = P([T[i], T[i + 1]]), [bx, by] = P([T[i + 2], T[i + 3]]), [cx, cy] = P([T[i + 4], T[i + 5]]);
      d.triangleColour(ax, ay, bx, by, cx, cy, c, c, c, false);
    }
  };
  const span = (g.bbox[2] - g.bbox[0]) / sz, wid = Math.max(1, Math.min(MM.crest, span / 8));
  let line = col;
  if (style === "pen") { penMark(d, g, ox, oy, sz, k, seen, mw, mh); return; }
  if (style === "crest") tri(g.mmTris || (g.mmTris = triangulate(g.base)), col, MM.baseAlpha * seen);
  else {
    // il profilo: le facce del disegno (la montagna come si vede), piene;
    // con la luce: ogni faccia del colore della pelle per la sua luce (piu'
    // contrasto che nel gioco, a questa misura le facce sono pochi px)
    for (const L of g.layers) {
      if (!L.face) continue;
      const k = style === "profile" ? 1 : 0.62 + 0.5 * Math.max(0, (L.shade - 0.84) / 0.16);
      tri(L.tris, shadeCol(col, k), MM.profileAlpha * seen);
    }
    line = shadeCol(col, 0.45);
    if (style === "ink") {
      d.setAlpha(0.6 * seen);
      for (const L of g.layers) {
        if (L.face || L.ink.length < 2) continue;
        for (let k = 1; k < L.ink.length; k++) {
          const [ax, ay] = P([L.ink[k - 1].x, L.ink[k - 1].y]), [bx, by] = P([L.ink[k].x, L.ink[k].y]);
          d.lineWidthColour(ax, ay, bx, by, 0.6, line, line);
        }
      }
    }
  }
  d.setAlpha(MM.mountainAlpha * seen);
  const C = g.crest.map(P), w = style === "crest" ? wid : Math.max(1, wid * 0.7);
  for (let k = 1; k < C.length; k++) d.lineWidthColour(C[k - 1][0], C[k - 1][1], C[k][0], C[k][1], w, line, line);
  if (C.length === 1) d.circleColour(C[0][0], C[0][1], w, line, line, false);
  for (let k = 1; k < C.length - 1; k++) d.circleColour(C[k][0], C[k][1], w / 2, line, line, false); // (i giunti tondi)
  d.setAlpha(1);
}
// [§9.240] la montagna a inchiostro, come in una mappa disegnata a mano: le
// sue linee (mountainGeometry layers: ink), ogni tratto spesso quanto nel
// gioco per MM.penK; niente facce.
// [§9.241] I tratti non si disegnano a ogni fotogramma: cotti una volta in
// una texture per montagna (un canvas 2D, coi bordi smussati: l'antialiasing,
// e i giunti tondi), alla scala della minimappa e coi pixel veri dello
// schermo; rifatti solo se cambia la scala (i tasti della minimappa), lo
// schermo, l'inchiostro o il contesto grafico. A ogni fotogramma un quad per
// montagna, con l'alpha della parte scoperta.
const PEN = new WeakMap(); // forma (mountainGeometry) -> { key, tex, x0, y0, w, h }
// [§9.265] il raggio degli angoli della minimappa (il suo rettangolo
// arrotondato e' grande quanto la mappa: manager.js drawMinimap)
export const mmRadius = (mw, mh) => Math.min(40, mw / 2, mh / 2);
// [§9.265, richiesta dell'autore: "riesci a tagliare le montagne in modo da
// seguire proprio il roundrect?"] il rettangolo arrotondato della minimappa
// come tracciato di un canvas 2D, spostato di (-dx, -dy): le linee della
// montagna si cuociono gia' tagliate lungo il bordo, angoli compresi
// [§9.266, richiesta dell'autore: "taglia allo stesso modo anche la linea
// delle mura"] un segmento orizzontale o verticale (le mura e le porte nella
// minimappa) ritagliato al rettangolo arrotondato [L, T, R, B] (raggi come
// roundRectPath): a una x l'angolo toglie in alto e in basso quanto dice la
// sua ellisse, a una y a sinistra e a destra. [x0, y0, x1, y1] o null
export function clipWallRR(x0, y0, x1, y1, L, T, R, B) {
  const rx = Math.min(40, (R - L) / 2), ry = Math.min(40, (B - T) / 2);
  const inset = (d, r, rr) => { if (d >= r) return 0; const t = (r - d) / r; return rr * (1 - Math.sqrt(Math.max(0, 1 - t * t))); }; // d: distanza dal lato
  if (x0 === x1) { // verticale
    if (x0 < L || x0 > R) return null;
    const k = inset(Math.min(x0 - L, R - x0), rx, ry), lo = T + k, hi = B - k;
    const a = Math.max(Math.min(y0, y1), lo), b = Math.min(Math.max(y0, y1), hi);
    return a < b ? [x0, a, x0, b] : null;
  }
  if (y0 < T || y0 > B) return null; // orizzontale
  const k = inset(Math.min(y0 - T, B - y0), ry, rx), lo = L + k, hi = R - k;
  const a = Math.max(Math.min(x0, x1), lo), b = Math.min(Math.max(x0, x1), hi);
  return a < b ? [a, y0, b, y0] : null;
}
// [§9.349] Le mura nuove (cinta.js) vanno in ogni direzione: il punto e'
// dentro il rettangolo arrotondato [L, T, R, B] (raggi come clipWallRR)?
export function insideRR(x, y, L, T, R, B) {
  if (x < L || x > R || y < T || y > B) return false;
  const rx = Math.min(40, (R - L) / 2), ry = Math.min(40, (B - T) / 2);
  const cx = x < L + rx ? L + rx : x > R - rx ? R - rx : x, cy = y < T + ry ? T + ry : y > B - ry ? B - ry : y;
  const dx = (x - cx) / rx, dy = (y - cy) / ry;
  return dx * dx + dy * dy <= 1 + 1e-9;
}
// un segmento qualsiasi ritagliato al rettangolo arrotondato: la figura e'
// convessa, quindi la parte dentro e' un tratto solo (cercato a campioni, poi
// i due estremi per bisezione). [x0, y0, x1, y1] o null
export function clipSegRR(x0, y0, x1, y1, L, T, R, B) {
  const inA = insideRR(x0, y0, L, T, R, B), inB = insideRR(x1, y1, L, T, R, B);
  if (inA && inB) return [x0, y0, x1, y1];
  const at = (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  const ins = (t) => insideRR(...at(t), L, T, R, B);
  let mid = inA ? 0 : inB ? 1 : -1;
  for (let k = 1; mid < 0 && k < 32; k++) if (ins(k / 32)) mid = k / 32;
  if (mid < 0) return null;
  const edge = (out, inn) => { for (let k = 0; k < 20; k++) { const m = (out + inn) / 2; if (ins(m)) inn = m; else out = m; } return inn; };
  const t0 = inA ? 0 : edge(0, mid), t1 = inB ? 1 : edge(1, mid);
  return [...at(t0), ...at(t1)];
}
// [§9.349, richiesta dell'autore: "una linea tipo grecata per le mura in
// pietra e dritta per quelle in legno ... l'onda simmetrica con i denti
// uguali da entrambe le parti come il passo dei merli"] la linea di un tratto
// di muro da (ax, ay) a (bx, by), px della minimappa: dritta (la palizzata) o
// un'onda quadra centrata sull'asse, denti larghi quanto i vuoti, alti
// MM.wallTooth e lunghi lungo il muro MM.wallStep ([§9.350] prima quanto
// alti, 3 px: l'autore "il passo della greca in direzione parallela al muro
// e' molto fitto e il disegno si intuisce poco"), il loro numero arrotondato
// perche' il tratto cominci e finisca sull'asse. Una lista di segmenti
// [x0, y0, x1, y1].
export function wallWave(ax, ay, bx, by, wavy, tooth = MM.wallTooth, step = MM.wallStep) {
  const len = dhypot(bx - ax, by - ay);
  if (!wavy || len < step) return [[ax, ay, bx, by]];
  const n = Math.max(1, Math.round(len / step)), t = len / n, ux = (bx - ax) / len, uy = (by - ay) / len;
  const h = tooth / 2, nx = -uy * h, ny = ux * h;
  const P = [[ax, ay]];
  for (let k = 0, s = 1; k < n; k++, s = -s) {
    P.push([ax + ux * k * t + nx * s, ay + uy * k * t + ny * s], [ax + ux * (k + 1) * t + nx * s, ay + uy * (k + 1) * t + ny * s]);
  }
  P.push([bx, by]);
  const out = [];
  for (let k = 1; k < P.length; k++) out.push([P[k - 1][0], P[k - 1][1], P[k][0], P[k][1]]);
  return out;
}
// [§9.349] la palizzata di legno: una linea dritta (§9.356: i pezzi in
// partita, cinta_paliz e il suo cantiere, e le catene "legno" dell'editor)
export const isWoodWall = (i) => i.mat === "legno" || /paliz/.test(i.object || "");
// [§9.349] Le mura nuove nella minimappa (prima non c'erano: i pezzi non
// hanno sprite e la minimappa li saltava): i tratti con wallWave, le torrette
// col rombo della loro base (turretFoot, almeno MM.turretMin px di mezza
// larghezza), le porte con la loro icona (mm_gate) come gli altri edifici.
// Prima i tratti, poi torrette e porte sopra. Colori come gli altri edifici:
// la parte, bianchi i tuoi selezionati, piu' trasparenti i cantieri, i
// nemici solo se visti (world.shown). clip: [L, T, R, B] della minimappa.
export function drawCinta(d, w, ox, oy, sz, clip, mine, theirs) {
  const late = [];
  const seg = (s, col) => {
    const q = clipSegRR(s[0], s[1], s[2], s[3], ...clip);
    if (!q) return;
    const dx = q[2] - q[0], dy = q[3] - q[1], l = dhypot(dx, dy) || 1, e = MM.wallW / 2; // i capi quadri: niente buchi agli angoli
    d.lineWidthColour(q[0] - (dx / l) * e, q[1] - (dy / l) * e, q[2] + (dx / l) * e, q[3] + (dy / l) * e, MM.wallW, col, col);
  };
  for (const [who, col, needVisible] of [["ally_build", mine, false], ["enemy_build", theirs, true]]) {
    for (const i of w.all(who)) {
      if (!i.ck || (needVisible && !w.shown(i))) continue;
      const tint = who === "ally_build" && i.selected === 1 ? MM.selected : col, alpha = isSite(i.object) ? MM.site : 1;
      if (i.ck !== "m") { late.push([i, tint, alpha]); continue; }
      d.setAlpha(alpha);
      for (const s of wallWave(ox + i.ax / sz, oy + i.ay / sz, ox + i.bx / sz, oy + i.by / sz, !isWoodWall(i))) seg(s, tint);
    }
  }
  for (const [i, tint, alpha] of late) {
    const x = ox + i.x / sz, y = oy + i.y / sz;
    if (!insideRR(x, y, ...clip)) continue;
    if (i.ck === "g") { drawIcon(d, w, i, x, y, sz, tint); continue; }
    const a = Math.max(MM.turretMin, (CINTA_GEO.HALF * Math.SQRT2) / sz), b = a / Math.sqrt(3);
    d.setAlpha(alpha);
    d.triangleColour(x - a, y, x, y - b, x + a, y, tint, tint, tint, false);
    d.triangleColour(x - a, y, x + a, y, x, y + b, tint, tint, tint, false);
  }
  d.setAlpha(1);
}

// (i raggi come draw.js roundrectColourExt con 80: 40, al piu' meta' lato,
// in orizzontale e in verticale ciascuno)
function roundRectPath(cx, dx, dy, w, h) {
  const x0 = -dx, y0 = -dy, x1 = x0 + w, y1 = y0 + h, rx = Math.min(40, w / 2), ry = Math.min(40, h / 2);
  cx.beginPath();
  cx.moveTo(x0 + rx, y0);
  cx.lineTo(x1 - rx, y0); cx.ellipse(x1 - rx, y0 + ry, rx, ry, 0, -Math.PI / 2, 0);
  cx.lineTo(x1, y1 - ry); cx.ellipse(x1 - rx, y1 - ry, rx, ry, 0, 0, Math.PI / 2);
  cx.lineTo(x0 + rx, y1); cx.ellipse(x0 + rx, y1 - ry, rx, ry, 0, Math.PI / 2, Math.PI);
  cx.lineTo(x0, y0 + ry); cx.ellipse(x0 + rx, y0 + ry, rx, ry, 0, Math.PI, Math.PI * 1.5);
  cx.closePath();
}
const cssRgb = (c) => `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`;
function penTexture(r, g, sz, k, mw = 0, mh = 0) {
  const key = [sz, k, r.generation || 0, MM.pen, MM.penK, MM.penMin, MM.penMax, mw, mh].join(":");
  const old = PEN.get(g);
  if (old && old.key === key && r.textures.has(old.tex)) return old;
  if (old && r.textures.has(old.tex)) r.deleteTexture(old.tex);
  const pad = MM.penMax + 2, x0 = g.bbox[0] / sz - pad, y0 = g.bbox[1] / sz - pad;
  const w = (g.bbox[2] - g.bbox[0]) / sz + 2 * pad, h = (g.bbox[3] - g.bbox[1]) / sz + 2 * pad;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.ceil(w * k)); cv.height = Math.max(1, Math.ceil(h * k));
  const cx = cv.getContext("2d");
  cx.scale(k, k);
  if (mw > 0 && mh > 0) { roundRectPath(cx, x0, y0, mw, mh); cx.clip(); } // §9.265
  cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = cssRgb(MM.pen);
  for (const L of g.layers) {
    if (L.face) continue;
    const E = L.ink;
    for (let q = 1; q < E.length; q++) {
      cx.lineWidth = Math.max(MM.penMin, Math.min(MM.penMax, ((E[q - 1].ink + E[q].ink) / 2) * MM.penK));
      cx.beginPath();
      cx.moveTo(E[q - 1].x / sz - x0, E[q - 1].y / sz - y0);
      cx.lineTo(E[q].x / sz - x0, E[q].y / sz - y0);
      cx.stroke();
    }
  }
  const c = { key, tex: r.createTexture(cv, false, true), x0, y0, w, h };
  PEN.set(g, c);
  return c;
}
// [§9.264, richiesta dell'autore: "tagliamo la posizione delle montagne
// quando sbordano, cioe' facciamo vedere solo le linee fisicamente dentro la
// mappa"] il quad della montagna ritagliato al rettangolo della mappa (mw x mh
// px della minimappa da ox, oy), coi suoi uv: le montagne del generatore
// possono uscire dai bordi (la cresta fino a VIEW_MARGIN fuori) e le loro
// linee finivano sul vetro attorno alla minimappa
export function clipQuad(x0, y0, x1, y1, tw, th, cx0, cy0, cx1, cy1) {
  const X0 = Math.max(x0, cx0), Y0 = Math.max(y0, cy0), X1 = Math.min(x1, cx1), Y1 = Math.min(y1, cy1);
  if (X1 <= X0 || Y1 <= Y0) return null;
  const u = (x) => ((x - x0) / (x1 - x0)) * tw, v = (y) => ((y - y0) / (y1 - y0)) * th;
  return [X0, Y0, X1, Y1, u(X0), v(Y0), u(X1), v(Y1)];
}
function penMark(d, g, ox, oy, sz, k, seen, mw = Infinity, mh = Infinity) {
  const r = d.r, c = penTexture(r, g, sz, k, Number.isFinite(mw) ? mw : 0, Number.isFinite(mh) ? mh : 0), a = MM.penAlpha * (MM.penSkin[g.skin] ?? 1) * seen;
  const x0 = ox + c.x0, y0 = oy + c.y0;
  const q = clipQuad(x0, y0, x0 + c.w, y0 + c.h, c.tex.width, c.tex.height, ox, oy, ox + mw, oy + mh);
  if (!q) return;
  const [X0, Y0, X1, Y1, u0, v0, u1, v1] = q;
  r.quad(c.tex, X0, Y0, X1, Y0, X1, Y1, X0, Y1, u0, v0, u1, v1, packColor(0xffffff, a));
}
// un colore (0xBBGGRR) per k, canale per canale
const shadeCol = (c, k) => {
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return ch(c & 255) | (ch((c >> 8) & 255) << 8) | (ch((c >> 16) & 255) << 16);
};

// l'icona di un edificio o di un'unita' (false se l'oggetto non ne ha una)
// (gli edifici: le unita' sono puntini, §9.110)
export function drawIcon(d, w, i, x, y, sz, colour) {
  const spr = mmIcon(i.object);
  if (!spr) return false;
  const b = w.bbox(i);
  const px = (MM.buildK[spr] ?? 1) * Math.max(MM.build[0], Math.min(MM.build[1], b ? (b[2] - b[0]) / sz : MM.build[0]));
  const s = px / 32; // MM_SIDE in tools/05_atlas.py
  d.setAlpha(1);
  d.spriteExt(spr, 0, x, y, s, s, 0, colour, isSite(i.object) ? MM.site : 1);
  return px; // [§9.114] la larghezza: l'anello della selezione
}

// [§9.110, richiesta dell'autore] Il riquadro della view: angoli poco
// arrotondati (raggio VIEW_R), ma in un angolo della minimappa quello del
// riquadro segue la curva della minimappa (raggio R, lo stesso centro se
// tocca i due lati), cosi' non ne esce.
const VIEW_R = 5;
export function viewRadii(l, t, r, b, PL, PT, PR, PB, R) {
  const one = (dx, dy) => Math.max(VIEW_R, R - Math.max(dx, dy));
  return [one(l - PL, t - PT), one(PR - r, t - PT), one(PR - r, PB - b), one(l - PL, PB - b)];
}

// [§9.114] Il punto di raccolta dell'edificio selezionato (la bandierina del
// mondo, §8.x): una linea sottile dall'edificio e un piccolo stendardo
export function drawRally(d, x0, y0, x1, y1) {
  d.setAlpha(0.75);
  d.lineColour(x0, y0, x1, y1, 0xffffff, 0xffffff);
  d.setAlpha(1);
  d.lineColour(x1, y1, x1, y1 - 7, 0xffffff, 0xffffff);
  d.triangleColour(x1, y1 - 7, x1 + 5, y1 - 5.5, x1, y1 - 4, 0xffffff, 0xffffff, 0xffffff, false);
}

// [§9.114] I segnalini degli obiettivi (levels.js objectiveMarks): un rombo
// bianco che pulsa piano, con un bordino scuro (si stacca anche sul fondo
// chiaro) e un rombo pieno in mezzo; piu' tenue se facoltativo. Diverso
// dagli allarmi (icone arancioni) e dalla selezione (un anello fermo).
export function drawObjectives(d, marks, ox, oy, sz, t) {
  const W = 0xffffff, K = 0x000000;
  const diamond = (x, y, r, col, a) => {
    d.setAlpha(a);
    d.triangleColour(x - r, y, x, y - r, x + r, y, col, col, col, false);
    d.triangleColour(x - r, y, x, y + r, x + r, y, col, col, col, false);
  };
  for (const m of marks) {
    const x = ox + m.x / sz, y = oy + m.y / sz, a = m.optional ? 0.55 : 1;
    const r = 7 + 1.5 * (0.5 + 0.5 * dsin(t * 0.08));
    diamond(x, y, r + 1.2, K, 0.45 * a);
    diamond(x, y, r, W, 0.95 * a);
    diamond(x, y, r - 1.6, K, 0.55 * a);
    diamond(x, y, r - 2.4, W, 0.25 * a);
    diamond(x, y, 2.6, W, a);
  }
  d.setAlpha(1);
}
