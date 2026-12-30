// [STUDIO.md §9.337, richiesta dell'autore] Le mura nuove (inclinate): la
// geometria del disegno. Il comportamento (vita, cantieri, porte,
// costruzione) e' in cinta.js; i numeri misurati sui disegni in cintageo.js
// (tools/28_mura.py).
//
// Un muro e' fatto di NODI (le torrette, al centro dell'incrocio degli
// assi), PEZZI di muro fra due giunti (una torretta, la testata di una
// porta, o niente) e PORTE (un pezzo lungo quanto il disegno della porta,
// sull'asse del tratto). Ogni pezzo e porta tiene i due estremi dell'asse:
// A in basso sullo schermo, B in alto. Le regole, dell'autore:
// - al nodo il pezzo che dal nodo viene verso chi guarda sta SOPRA, quello
//   che si allontana sta sotto: ogni pezzo sta sopra al giunto B e sotto al
//   giunto A;
// - la testata vera del disegno (in salita la destra, in discesa la
//   sinistra) e' sempre quella in B: un pezzo piu' corto del disegno e' una
//   finestra ancorata a B, tagliata in A sotto la torretta (o sotto la
//   porta);
// - sopra una torretta lo spigolo davanti del pezzo tocca la faccia della
//   torretta da cui esce l'asse; negli incastri obliqui la parte che cadrebbe
//   dentro la torretta non si disegna (gia' tolta dallo sprite, la "testa"
//   a parte); con una porta in B il pezzo si appoggia al suo pilastro (e la
//   testa si disegna);
// - quando un pezzo a 8 gradi parte dalla torretta verso il fondo (le passa
//   sotto) la torretta "scende" in avanti, perche' i suoi spigoli laterali
//   stiano davanti alla faccia del pezzo;
// - le ombre si disegnano a parte, in uno strato fra il suolo e gli oggetti
//   (le sovrapposte non si sommano: il massimo, poi un'opacita' sola).
//
// Coordinate: quelle della room (sullo schermo); "a terra" la y e' per
// sqrt(3) (isometria vera). Il disegno e' a strisce perpendicolari al pezzo
// sullo schermo, ognuna con la depth del piede davanti nella sua striscia:
// chi sta dietro il muro resta dietro, chi sta davanti passa davanti, lungo
// tutto il muro (come le fette del muro del monastero, §9.10).
import { CINTA_GEO as G } from "./cintageo.js";
import { PALIZ_GEO as PG } from "./palizgeo.js"; // §9.356: la palizzata
import { datan2, dhypot } from "./dmath.js";
import { packColor, shadeColor } from "./gl.js";

export const SQ3 = Math.sqrt(3), K = 1 / SQ3, T = G.T, HALF = G.HALF;
// [§9.354] quanto si stacca dal nodo la prova di collisione di un tratto
// (cintaplace.js, editcinta.js chainFree): lo spigolo della torretta piu'
// avanti sul tratto, a 15 gradi dal suo asse per i tratti a 15 e 75 gradi
// (HALF + 12 non bastava: la torretta che c'e' fermava il tratto), piu' un
// margine per i pixel
export const NODE_CUT = HALF * Math.SQRT2 * (Math.sqrt(6) + Math.sqrt(2)) / 4 + 4; // (cos 15 gradi)
const STRIP = 24;             // larghezza delle strisce, px sullo schermo
const TURRET_FRONT = HALF * Math.SQRT2 * K; // dal centro della torretta allo spigolo davanti, sullo schermo
const TURRET_SIDE = HALF * Math.SQRT2;      // e a quelli laterali
const SHIFT_MARGIN = 8;
const GATE_INSET = 20;        // il pezzo sotto una porta finisce 20 px (a terra) dentro di lei
const GATE_LEAN = 3;          // il pezzo sopra una porta entra di 3 px nel suo pilastro

export const nodeKey = (x, y) => Math.round(x * 4) + ":" + Math.round(y * 4);

// direzione a terra (versore) da (ax, ay) a (bx, by), e la lunghezza a terra
export function gdir(ax, ay, bx, by) {
  const dx = bx - ax, dy = (by - ay) * SQ3, l = Math.sqrt(dx * dx + dy * dy) || 1;
  return [dx / l, dy / l, l];
}
// la normale a terra verso chi guarda (y a terra positiva)
const gnorm = (d) => (d[0] >= 0 ? [-d[1], d[0]] : [d[1], -d[0]]);

// Il nome del disegno di un pezzo: p/m (sale o scende verso destra), 8/30/65,
// la faccia (est, int)
export function wallName(ax, ay, bx, by, face) {
  let [dx, dy] = gdir(ax, ay, bx, by);
  if (dx < 0) { dx = -dx; dy = -dy; }
  const ang = datan2(-dy, dx) * 180 / Math.PI, a = Math.abs(ang);
  return (ang > 0 ? "p" : "m") + (a < 30 ? "8" : a < 60 ? "30" : "65") + "_" + face;
}

// ------------------------------------------------------------- la rete

// Le istanze (o i record dell'anteprima) come record: k "t" torretta, "m"
// pezzo, "g" porta; prog la costruzione (0-1).
export function asRecord(i) {
  const side = sideOfObject(i.object);
  return i.ck === "t" ? { k: "t", inst: i, x: i.x, y: i.y, side, prog: i.fondazione === 1 ? i.life / i.slife : 1 }
    : { k: i.ck, inst: i, ax: i.ax, ay: i.ay, bx: i.bx, by: i.by, mname: i.mname, frame: i.frame || 0, side,
        prog: i.fondazione === 1 ? i.life / i.slife : 1, ...(isPaliz(i.object) ? { wood: true } : {}) };
}

// ------------------------------------------------- le varianti del disegno

// [STUDIO.md §9.353, disegni e richieste dell'autore] Le varianti:
// - la parte (gli stendardi): rossa il giocatore, blu il nemico (e il
//   secondo giocatore, p2_); sulla faccia esterna dei pezzi e sulla
//   torretta; la faccia interna e' uguale per tutti;
// - i danni dei pezzi: fra il 30 e il 60% della vita il primo (_d1), sotto
//   il 30% il secondo (_d2); la torretta sotto il 50% e' una rovina, una
//   delle due (_r1, _r2) scelta una volta per torretta dalla sua posizione;
//   le porte niente danni;
// - i cantieri: un disegno per terzo della costruzione (_c1 fino a un
//   terzo, _c2 fino a due terzi, _c3 fino alla fine), uguali per le due
//   parti, ognuno con la sua ombra.
// [§9.356] la palizzata di legno (cinta_paliz, enemy_cinta_paliz, i
// cantieri): pezzi come quelli di pietra, il disegno a moduli (palizGeo)
export const isPaliz = (o) => !!o && o.includes("cinta_paliz");
export const PALIZ_THICK = 24; // lo spessore della pianta (px a terra): i pali (10) piu' il margine per le celle da 32 px
export const sideOfObject = (o) => (o && (o.startsWith("enemy_") || o.startsWith("p2_")) ? "blu" : "rosso");
const sideOf = (r) => (r.side === "blue" || r.side === "blu" ? "blu" : r.side === "red" || r.side === "rosso" ? "rosso"
  : sideOfObject(r.inst && r.inst.object));
export const stageOf = (prog) => (prog < 1 / 3 ? 1 : prog < 2 / 3 ? 2 : 3);
const hpOf = (r) => (r.inst && r.inst.slife ? r.inst.life / r.inst.slife : 1);
export const damageOf = (hp) => (hp < 0.3 ? 2 : hp < 0.6 ? 1 : 0);
export const ruinOf = (x, y) => 1 + ((Math.round(x) * 31 + Math.round(y) * 17) & 1);
// la variante c'e' nell'atlante? (se no il disegno di base)
const has = (assets, name) => !!(assets && assets.frame && assets.frame(name, 0));

// i nomi da disegnare: { spr, shadow } della torretta
export function turretLook(t, assets) {
  if (t.prog < 1) {
    const c = "cinta_torre_c" + stageOf(t.prog);
    if (has(assets, c)) return { spr: c, shadow: c + "_ombra" };
    return { spr: "cinta_torre", shadow: "cinta_torre_ombra" };
  }
  const side = sideOf(t), hp = hpOf(t);
  if (hp < 0.5) {
    const n = "cinta_torre_" + side + "_r" + ruinOf(t.x, t.y);
    if (has(assets, n)) return { spr: n, shadow: n + "_ombra" };
  }
  const n = "cinta_torre_" + side;
  return { spr: has(assets, n) ? n : "cinta_torre", shadow: "cinta_torre_ombra" };
}
// del pezzo o della porta: { spr, testa, shadow, frames } (frames: la
// saracinesca, solo la porta finita)
export function pieceLook(rec, assets) {
  const g = rec.geo;
  if (rec.wood && rec.k === "g") { // [§9.360] la porta di legno: i cantieri, poi la parte e il pannello (i fotogrammi)
    if (rec.prog < 1) { const c = "paliz_porta_" + rec.mname + "_c" + stageOf(rec.prog); return { spr: c, testa: null, shadow: c + "_ombra", frames: false }; }
    return { spr: "paliz_porta_" + rec.mname + "_" + sideOf(rec), testa: null, shadow: "paliz_porta_" + rec.mname + "_ombra", frames: true };
  }
  if (rec.wood) { // (§9.356: la palizzata: la parte e i tre cantieri, niente danni)
    const st = rec.prog < 1 ? "_c" + stageOf(rec.prog) : "";
    return { spr: "paliz_" + rec.mname + "_" + sideOf(rec) + st, testa: null, shadow: "paliz_" + rec.mname + st + "_ombra", frames: false };
  }
  if (rec.prog < 1) {
    const c = g.spr + "_c" + stageOf(rec.prog);
    if (has(assets, c)) return { spr: c, testa: g.testa ? c + "_testa" : null, shadow: c + "_ombra", frames: false };
    return { spr: g.spr, testa: g.testa, shadow: g.shadow, frames: rec.k === "g" };
  }
  if (rec.k === "g") return { spr: g.spr, testa: null, shadow: g.shadow, frames: true };
  const d = damageOf(hpOf(rec)), est = rec.mname.endsWith("_est");
  const suf = (est ? "_" + sideOf(rec) : "") + (d ? "_d" + d : "");
  if (!suf || !has(assets, g.spr + suf)) return { spr: g.spr, testa: g.testa, shadow: g.shadow, frames: false };
  return { spr: g.spr + suf, testa: g.testa ? g.spr + suf + "_testa" : null, shadow: g.shadow, frames: false };
}

// La rete dei giunti: le torrette per nodo, le testate delle porte, chi
// arriva a ogni nodo; il centro della torretta (spostato se scende) e le depth.
export function buildNet(recs) {
  const turrets = new Map(), gateEnds = new Map(), at = new Map();
  const add = (k, v) => { const l = at.get(k); if (l) l.push(v); else at.set(k, [v]); };
  for (const r of recs) {
    if (r.k === "t") { turrets.set(nodeKey(r.x, r.y), r); continue; }
    add(nodeKey(r.ax, r.ay), { r, ox: r.bx, oy: r.by });
    add(nodeKey(r.bx, r.by), { r, ox: r.ax, oy: r.ay });
    if (r.k === "g") { gateEnds.set(nodeKey(r.ax, r.ay), r); gateEnds.set(nodeKey(r.bx, r.by), r); }
  }
  for (const t of turrets.values()) {
    let dy = 0;
    for (const { r, ox, oy } of at.get(nodeKey(t.x, t.y)) || []) {
      if (r.wood) continue; // (la palizzata e' sottile: la torretta non scende per lei)
      const [dx, ddy] = gdir(t.x, t.y, ox, oy);
      if (ddy >= 0) continue;
      let n = [-ddy, dx];
      if (n[1] < 0) n = [-n[0], -n[1]];
      const cx = Math.sign(dx) * HALF * Math.SQRT2;
      dy = Math.max(dy, (T / 2 + SHIFT_MARGIN - cx * n[0]) / n[1]);
    }
    t.cx = t.x;
    t.cy = t.y + dy * K;
    t.depth = -(t.cy + TURRET_FRONT);
    const tc = G.torre.tc, sz = G.torre.size;
    t.box = [t.cx - tc[0], t.cy - tc[1], t.cx - tc[0] + sz[0], t.cy - tc[1] + sz[1]];
    t.body = [t.cx - TURRET_SIDE, t.box[1], t.cx + TURRET_SIDE, t.cy + TURRET_FRONT]; // (senza il posto dell'ombra a destra)
  }
  // (§9.356) la palizzata ai nodi: chi parte da li' (A), il primo che ci
  // arriva (B), tutti i pezzi del nodo, e chi ne disegna il palo (il primo
  // che parte da li', se no il primo che ci arriva)
  const palizA = new Map(), palizB = new Map(), palizAt = new Map();
  for (const r of recs) if (r.wood && r.k === "m") { // (§9.360: non le porte di legno)
    const ka = nodeKey(r.ax, r.ay), kb = nodeKey(r.bx, r.by);
    if (!palizA.has(ka)) palizA.set(ka, r);
    if (!palizB.has(kb)) palizB.set(kb, r);
    for (const k of [ka, kb]) { if (!palizAt.has(k)) palizAt.set(k, []); palizAt.get(k).push(r); }
  }
  const palizOwner = (k) => palizA.get(k) || palizB.get(k);
  const net = { turrets, gateEnds, at, recs, palizA, palizB, palizAt, palizOwner };
  // prima le porte (le loro depth servono ai pezzi accanto)
  for (const r of recs) if (r.k === "g") (r.wood ? palizGateGeo : gateGeo)(r, net);
  for (const r of recs) if (r.k === "m" && !r.wood) pieceGeo(r, net);
  // ([§9.367] la palizzata dopo la pietra: ai muri che tocca servono le loro depth)
  for (const r of recs) if (r.k === "m" && r.wood) palizGeo(r, net);
  return net;
}

const turretAt = (net, x, y) => net.turrets.get(nodeKey(x, y)) || null;
const gateAt = (net, x, y, self) => { const g = net.gateEnds.get(nodeKey(x, y)); return g && g !== self ? g : null; };

// ------------------------------------------------------- la geometria

function clipPoly(P, nx, ny, c) {
  const out = [];
  for (let i = 0, n = P.length; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const fa = nx * a[0] + ny * a[1] - c, fb = nx * b[0] + ny * b[1] - c;
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const rectPoly = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const polyBox = (P) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
};
const boxHit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

// Le strisce di un disegno (tela w x h messa in ox, oy) lungo ds da (sx, sy):
// [{poly, depth}]; front(s) = y del piede davanti alla distanza s; planes:
// altri tagli [nx, ny, c] (tieni nx x + ny y >= c)
function strips(ox, oy, w, h, sx, sy, ds, front, planes) {
  let P = rectPoly(ox, oy, ox + w, oy + h);
  for (const [nx, ny, c] of planes) P = clipPoly(P, nx, ny, c);
  if (P.length < 3) return [];
  let s0 = Infinity, s1 = -Infinity;
  for (const [x, y] of P) { const s = (x - sx) * ds[0] + (y - sy) * ds[1]; if (s < s0) s0 = s; if (s > s1) s1 = s; }
  const out = [], c0 = sx * ds[0] + sy * ds[1];
  for (let s = Math.floor(s0 / STRIP) * STRIP; s < s1; s += STRIP) {
    let Q = clipPoly(P, ds[0], ds[1], c0 + s);
    Q = clipPoly(Q, -ds[0], -ds[1], -(c0 + s + STRIP));
    if (Q.length < 3) continue;
    out.push({ poly: Q, box: polyBox(Q), depth: -Math.max(front(Math.max(s, s0)), front(Math.min(s + STRIP, s1))) });
  }
  return out;
}

// La distanza (a terra, lungo l'asse) dal centro della torretta al punto
// dell'asse sulla testata di un pezzo che esce dalla torretta in direzione D
// (n la normale del pezzo verso chi guarda): lo spigolo davanti del pezzo
// tocca la faccia della torretta da cui esce l'asse
export function turretOffset(D, n, half = T / 2) {
  const [nx, ny, best] = turretFace(D);
  return (HALF + 1 - half * (n[0] * nx + n[1] * ny)) / best;
}
// la faccia della torretta da cui esce la direzione D: la sua normale (a
// terra) e quanto D le va incontro
function turretFace(D) {
  let best = -Infinity, N = null;
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const v = [a * Math.SQRT1_2, b * Math.SQRT1_2], p = D[0] * v[0] + D[1] * v[1];
    if (p > best) { best = p; N = v; }
  }
  return [N[0], N[1], best];
}
export { gnorm };

// sul disegno di un pezzo: dove va la testata B, il taglio in A, le strisce
function pieceGeo(r, net) {
  const g = G.muri[r.mname];
  if (!g) { r.geo = null; return; }
  const [dx, dy, len] = gdir(r.ax, r.ay, r.bx, r.by);
  const d = [dx, dy], n = gnorm(d), D = [-dx, -dy]; // D: da B verso A, dentro il pezzo
  const tb = turretAt(net, r.bx, r.by), gb = !tb && gateAt(net, r.bx, r.by, r);
  // la testata vera, in px a terra
  let tx = r.bx, ty = r.by * SQ3;
  if (tb) {
    const se = turretOffset(D, n);
    tx = tb.cx + D[0] * se; ty = tb.cy * SQ3 + D[1] * se;
  } else if (gb) { tx -= D[0] * GATE_LEAN; ty -= D[1] * GATE_LEAN - ((gb.geo && gb.geo.sink) || 0) * SQ3; } // (§9.393: giu' con la porta)
  const ox = tx - g.ref[0], oy = ty * K - g.ref[1];
  // il taglio in A (sotto la torretta, o dentro la porta)
  const ta = turretAt(net, r.ax, r.ay), ga = !ta && gateAt(net, r.ax, r.ay, r);
  let cx = r.ax, cy = r.ay;
  if (ga) { const e = GATE_INSET - ((ga.geo && ga.geo.slip) || 0); cx -= dx * e; cy -= dy * e * K; }
  const sl = dhypot(r.bx - r.ax, r.by - r.ay) || 1, ds = [(r.bx - r.ax) / sl, (r.by - r.ay) / sl];
  const fy = n[1] * (T / 2) * K;
  const front = (s) => cy + ds[1] * s + fy;
  const planes = [[ds[0], ds[1], cx * ds[0] + cy * ds[1]]];
  // [§9.393] sotto una porta il taglio finisce dove finisce davvero la testata
  // (il suo spigolo dietro): di sbieco, in alto, i merli andavano oltre il
  // pilastro e si vedevano dalla grata
  const head = ga ? [[Math.sign(ds[0]), 0, Math.sign(ds[0]) * cx - Math.abs(n[0]) * T / 2]] : [];
  const st = strips(ox, oy, g.size[0], g.size[1], cx, cy, ds, front, [...planes, ...head]); // (planes: anche per l'ombra)
  // le depth vicino ai giunti: sopra il giunto B, sotto il giunto A
  for (const s of st) {
    const over = tb && boxHit(s.box, tb.box);
    if (over) s.depth = Math.min(s.depth, tb.depth - 0.5);
    if (gb && gb.geo && boxHit(s.box, gb.geo.box)) s.depth = Math.min(s.depth, gb.geo.dmin - 0.5);
    if (ta && boxHit(s.box, ta.box)) s.depth = Math.max(s.depth, ta.depth + 0.5);
    if (ga && ga.geo && boxHit(s.box, ga.geo.box)) {
      // [§9.393] un pezzo corto fra la torretta (dietro) e la porta (davanti):
      // il fondo della porta sta piu' indietro dello spigolo davanti della
      // torretta, e mettendo il pezzo dietro la porta finiva dietro anche
      // alla torretta, tagliato. Li' e' la porta che viene avanti
      if (over) { for (const q of ga.geo.strips) if (boxHit(s.box, q.box)) q.depth = Math.min(q.depth, s.depth - 0.5); }
      else s.depth = Math.max(s.depth, ga.geo.dmax + 0.5);
    }
  }
  r.geo = { spr: "cinta_" + r.mname, testa: gb && g.testa ? "cinta_" + r.mname + "_testa" : null,
            shadow: "cinta_" + r.mname + "_ombra", ox, oy, w: g.size[0], h: g.size[1], planes, strips: st, len };
}

// [§9.393] la torretta dietro una porta, al di la' del pezzo in mezzo (se il
// pezzo e' corto la porta le passa davanti sullo schermo)
const upPiece = (r, net) => (net.at.get(nodeKey(r.bx, r.by)) || []).find(({ r: m, oy }) => m !== r && m.k === "m" && !m.wood && oy < r.by) || null;
function turretBeyond(r, net) {
  const u = upPiece(r, net);
  return u && turretAt(net, u.ox, u.oy);
}

// la porta: attaccata a una torretta (A o B nel nodo) con la testata sulla
// faccia della torretta, come un pezzo; se no il punto medio delle sue
// testate sul punto medio di A e B
function gateGeo(r, net) {
  const g = G.porte[r.mname];
  if (!g) { r.geo = null; return; }
  const rising = r.mname[0] === "p";
  const [la, lb] = rising ? [g.refl, g.refr] : [g.refr, g.refl]; // (A in basso)
  const [dx, dy, len] = gdir(r.ax, r.ay, r.bx, r.by);
  const n = gnorm([dx, dy]), fy = n[1] * (T / 2) * K;
  const ta = turretAt(net, r.ax, r.ay), tb = turretAt(net, r.bx, r.by), tt = tb ? null : turretBeyond(r, net);
  // [§9.393] di quanto scende (px sullo schermo): quanto la torretta in cima
  // alla fila, come il muro che ne esce. Prima la porta restava sull'asse, o
  // scendeva con la torretta in fondo, e fra lei e il muro c'era un gradino
  const top = tb || tt, sink = top ? top.cy - top.y : ta && !upPiece(r, net) ? ta.cy - ta.y : 0;
  let ox, oy, slip = 0; // slip: di quanto si sposta lungo l'asse (a terra, verso B)
  if (tb) {
    const se = turretOffset([-dx, -dy], n);
    ox = tb.cx - dx * se - lb[0]; oy = (tb.cy * SQ3 - dy * se) * K - lb[1];
  } else if (ta) {
    // (la testata sulla faccia della torretta, che puo' essere scesa di piu')
    slip = -(ta.y + sink - ta.cy) * SQ3 * turretFace([dx, dy])[1] / turretFace([dx, dy])[2];
    const se = turretOffset([dx, dy], n) + slip;
    ox = ta.x + dx * se - la[0]; oy = (ta.y * SQ3 + dy * se) * K + sink - la[1];
  } else {
    ox = (r.ax + r.bx) / 2 - (la[0] + lb[0]) / 2; oy = (r.ay + r.by) / 2 - (la[1] + lb[1]) / 2 + sink;
  }
  const sl = dhypot(r.bx - r.ax, r.by - r.ay) || 1, ds = [(r.bx - r.ax) / sl, (r.by - r.ay) / sl];
  const front = (s) => r.ay + ds[1] * s + fy;
  const st = strips(ox, oy, g.size[0], g.size[1], r.ax, r.ay, ds, front, []);
  for (const s of st) {
    if (tb && boxHit(s.box, tb.box)) s.depth = Math.min(s.depth, tb.depth - 0.5);
    if (tt && boxHit(s.box, tt.body)) s.depth = Math.min(s.depth, tt.depth - 1);
    if (ta && boxHit(s.box, ta.box)) s.depth = Math.max(s.depth, ta.depth + 0.5);
  }
  let dmin = Infinity, dmax = -Infinity;
  for (const s of st) { if (s.depth < dmin) dmin = s.depth; if (s.depth > dmax) dmax = s.depth; }
  r.geo = { spr: "cinta_porta_" + r.mname, shadow: "cinta_porta_" + r.mname + "_ombra", ox, oy, w: g.size[0], h: g.size[1],
            planes: [], strips: st, box: [ox, oy, ox + g.size[0], oy + g.size[1]], dmin, dmax, len, sink, slip };
}

// [STUDIO.md §9.356, disegni dell'autore] La palizzata: il disegno e' un
// MODULO di PG.N pali a passo PG.S (a terra), uguale girato di 180 gradi.
// Il pezzo e' una fila di moduli ancorata in A (il palo 0 del primo modulo
// sul nodo A, o fuori dalla faccia di una torretta di pietra), l'uno dopo
// l'altro a PG.N passi; l'ultimo si taglia in B fra due pali. Si taglia
// solo dalla parte di B perche' i pali dietro (verso B) stanno dietro: a
// toglierli non si scopre niente che il disegno non abbia. Il taglio:
// tutto cio' che sta prima della colonna del primo palo tolto, e nella
// striscia dove le colonne si sovrappongono (i pali si toccano; nei tratti
// ripidi molto) solo sotto la punta dell'ultimo palo tenuto. I moduli piu'
// vicini ad A stanno sopra quelli dietro (le strisce un poco piu' avanti).
// Il palo sul nodo B: se c'e' un pezzo di palizzata che parte da li' (il
// suo A) e' suo; se no lo mette uno solo dei pezzi che arrivano li' (cosi'
// all'angolo "^" non manca un palo, e non ce ne sono due: disegnati uguali
// ma da due direzioni, a strisce si vedeva la cucitura). L'ombra: tagliata lungo la direzione delle ombre (la
// luce dei render) fra i due pali.
const COL_L = 6.75, COL_R = 8.25;   // dal centro di un palo ai bordi della sua colonna (tools/30_palizzata.py)
const SHADOW_DIR = [0.75, -0.66];   // le ombre dei pali sullo schermo (in alto a destra, misurate sui fogli)
// [STUDIO.md §9.367, richiesta dell'autore: "palizzata in raccordo sulle
// mura: va tagliata sempre dritta verticale"] Le mura di pietra (pezzi,
// porte, torrette) che il pezzo r passa, o tocca, lontano dai suoi nodi: per
// ognuna { u0, u1: da dove a dove l'asse di r e' dentro la pianta (piu' un
// raggio di palo), px a terra da A; front: la parte verso A sta davanti;
// strips }. Anche a WALL_REACH px dai capi (la palizzata finita poco prima
// della faccia: ci arriva).
const WALL_REACH = 14, STUB = 4;
function wallsOn(r, net, d, len) {
  const out = [], ka = nodeKey(r.ax, r.ay), kb = nodeKey(r.bx, r.by), vx = r.bx - r.ax, vy = r.by - r.ay;
  const e = WALL_REACH / len, bb = [Math.min(r.ax, r.bx) - 80, r.by - 80, Math.max(r.ax, r.bx) + 80, r.ay + 80];
  for (const q of net.recs) {
    if (q.wood) continue;
    let P, front, st;
    if (q.k === "t") {
      if (!q.box || nodeKey(q.x, q.y) === ka || nodeKey(q.x, q.y) === kb) continue;
      P = turretFoot(q.cx, q.cy, HALF + PG.RG); front = true; st = [q];
    } else {
      if (!q.geo || [nodeKey(q.ax, q.ay), nodeKey(q.bx, q.by)].some((k) => k === ka || k === kb)) continue;
      const [wx, wy] = gdir(q.ax, q.ay, q.bx, q.by), n = gnorm([wx, wy]), c = n[0] * d[0] + n[1] * d[1];
      if (Math.abs(c) < 0.2) continue; // (quasi paralleli)
      P = footprint(q.ax, q.ay, q.bx, q.by, 0, 1, T + 2 * PG.RG); front = c < 0; st = q.geo.strips;
    }
    if (!boxHit(polyBox(P), bb)) continue;
    // la retta A-B dentro la pianta (convessa): t da t0 a t1
    let t0 = -e, t1 = 1 + e;
    const mx = (P[0][0] + P[2][0]) / 2, my = (P[0][1] + P[2][1]) / 2;
    for (let k = 0; k < 4 && t0 < t1; k++) {
      const a = P[k], b = P[(k + 1) % 4];
      let nx = a[1] - b[1], ny = b[0] - a[0];
      if (nx * (mx - a[0]) + ny * (my - a[1]) < 0) { nx = -nx; ny = -ny; }
      const f = nx * (r.ax - a[0]) + ny * (r.ay - a[1]), g = nx * vx + ny * vy;
      if (Math.abs(g) < 1e-9) { if (f < 0) t1 = -Infinity; } else if (g > 0) t0 = Math.max(t0, -f / g); else t1 = Math.min(t1, -f / g);
    }
    if (t0 < t1) out.push({ u0: t0 * len, u1: t1 * len, front, strips: st });
  }
  return out.sort((a, b) => a.u0 - b.u0);
}
// i pali che restano, da 0 a kLast, tolti quelli dentro i muri: [{ i0, i1 }]
// (pali interi: il taglio e' sempre verticale). Davanti al muro il palo piu'
// vicino alla faccia; dietro uno in piu', che il muro copre. freeA, freeB:
// capi senza altri pezzi (un moncone di pochi pali, STUB, oltre il muro no; e
// ci si allunga fino alla faccia se e' vicina)
function stakeRuns(walls, s0, S, kLast, freeA, freeB) {
  const out = [];
  let i0 = 0, end = kLast, cut0 = false;
  for (const w of walls) {
    const to = w.front ? Math.round((w.u0 - s0) / S) : Math.ceil((w.u0 - s0) / S);
    const from = w.front ? Math.floor((w.u1 - s0) / S) : Math.round((w.u1 - s0) / S);
    if (to > kLast) { if (freeB) end = Math.max(end, to); continue; }
    if (from < 0) { if (freeA) i0 = Math.min(i0, from); continue; }
    if (to >= i0 && !(freeA && !cut0 && to - i0 < STUB)) out.push({ i0, i1: to });
    i0 = Math.max(i0, from); cut0 = true;
  }
  if (i0 <= end && !(freeB && cut0 && end - i0 < STUB)) out.push({ i0, i1: end });
  return out.length ? out : [{ i0: 0, i1: kLast }];
}
function palizGeo(r, net) {
  const g = PG.dirs[r.mname];
  if (!g) { r.geo = null; return; }
  const [dx, dy, len] = gdir(r.ax, r.ay, r.bx, r.by);
  const d = [dx, dy], n = gnorm(d), S = PG.S, N = PG.N, RG = PG.RG;
  const ta = turretAt(net, r.ax, r.ay), tb = turretAt(net, r.bx, r.by);
  // ([§9.360] a una porta di legno i pali cominciano fuori dal suo pilastro)
  const ga = !ta && woodGateAt(net, r.ax, r.ay, r), gb = !tb && woodGateAt(net, r.bx, r.by, r), PR = PG.GATE_RP + RG;
  const s0 = ta ? turretOffset(d, n, RG) + RG : ga ? PR : 0;
  const s1 = tb ? len - turretOffset([-dx, -dy], n, RG) - RG : gb ? len - PR : len;
  const avail = Math.max(0, s1 - s0) / S;
  const kb = nodeKey(r.bx, r.by), owned = !tb && !gb && net.palizOwner(kb) !== r;
  const kLast = Math.max(0, tb || gb ? Math.floor(avail + 0.05) : owned ? Math.ceil(avail - 0.1) - 1 : Math.round(avail));
  const rising = r.mname[0] === "p";
  const walls = wallsOn(r, net, d, len);
  const alone = (x, y) => net.palizAt.get(nodeKey(x, y)).length < 2;
  const runs = walls.length ? stakeRuns(walls, s0, S, kLast, !ta && !ga && alone(r.ax, r.ay), !tb && !gb && alone(r.bx, r.by)) : [{ i0: 0, i1: kLast }];
  const sl = dhypot(r.bx - r.ax, r.by - r.ay) || 1, ds = [(r.bx - r.ax) / sl, (r.by - r.ay) / sl];
  const fy = n[1] * RG * K;
  const front = (s) => r.ay + ds[1] * s + fy;
  // [richiesta dell'autore: "secondo me possiamo dargliene solo una
  // verticale visto che sono pali dritti"] ai nodi con un altro pezzo di
  // palizzata dall'altra parte (a destra o a sinistra) il giunto e' un
  // taglio verticale, al bordo del palo del nodo: il palo e la sua parte a
  // chi lo disegna, l'altra parte all'altro pezzo (prima i due pezzi si
  // sovrapponevano a strisce e si vedeva una cucitura in diagonale)
  const node = [];
  for (const [x, y, ex] of [[r.ax, r.ay, r.bx], [r.bx, r.by, r.ax]]) {
    const k = nodeKey(x, y), all = net.palizAt.get(k);
    if (!all || all.length < 2 || turretAt(net, x, y) || woodGateAt(net, x, y, r)) continue;
    const own = net.palizOwner(k), far = (q) => Math.sign((nodeKey(q.ax, q.ay) === k ? q.bx : q.ax) - x);
    const so = far(own), me = Math.sign(ex - x);
    if (own === r ? !all.some((q) => q !== r && far(q) === -so) : me === so) continue;
    const b = so > 0 ? x - COL_L : x + COL_R, e = own === r ? 0.5 : 0; // (chi ha il palo, mezzo pixel in piu': niente fessura)
    node.push(me > 0 ? [1, 0, b - e] : [-1, 0, -b - e]);
  }
  const strips_ = [], shadows = [];
  for (const { i0, i1 } of runs) for (let t = 0, nt = Math.floor((i1 - i0) / N) + 1; t < nt; t++) {
    const s = s0 + (i0 + t * N) * S;
    const ox = r.ax + dx * s - g.p0[0], oy = r.ay + dy * s * K - g.p0[1];
    const j = t === nt - 1 ? i1 - i0 - t * N : N - 1;
    let parts = [[]], shadowPlanes = [];
    if (j < N - 1) {
      const cx = (k) => ox + g.p0[0] + g.step[0] * k, cy = (k) => oy + g.p0[1] + g.step[1] * k;
      const cap = cy(j) - g.apex[j] - 1;
      if (rising) {
        const e = cx(j + 1) - COL_L, f = cx(j) + COL_R;
        parts = [[[-1, 0, -e]]];
        if (f > e) parts.push([[1, 0, e], [-1, 0, -f], [0, 1, cap]]);
      } else {
        const e = cx(j + 1) + COL_R, f = cx(j) - COL_L;
        parts = [[[1, 0, e]]];
        if (f < e) parts.push([[-1, 0, -e], [1, 0, f], [0, 1, cap]]);
      }
      // l'ombra: la retta per il punto fra i due pali, lungo le ombre; si
      // tiene la parte del palo 0
      const mx = (cx(j) + cx(j + 1)) / 2, my = (cy(j) + cy(j + 1)) / 2;
      let nx = -SHADOW_DIR[1], ny = SHADOW_DIR[0];
      if (nx * (cx(0) - mx) + ny * (cy(0) - my) < 0) { nx = -nx; ny = -ny; }
      shadowPlanes = [[nx, ny, nx * mx + ny * my]];
    }
    for (const planes of parts) {
      for (const st of strips(ox, oy, g.size[0], g.size[1], r.ax, r.ay, ds, front, [...planes, ...node])) {
        st.depth += t * 0.01; // (i moduli dietro, appena sotto)
        // ([§9.367] tutta davanti o tutta dietro ai muri che passa)
        for (const w of walls) {
          const ahead = (s0 + (i0 + i1) / 2 * S < (w.u0 + w.u1) / 2) === w.front;
          for (const q of w.strips) if (boxHit(st.box, q.box)) st.depth = ahead ? Math.min(st.depth, q.depth - 0.5 + t * 0.01) : Math.max(st.depth, q.depth + 0.5 + t * 0.01);
        }
        st.ox = ox; st.oy = oy;
        strips_.push(st);
      }
    }
    shadows.push({ ox, oy, planes: shadowPlanes });
  }
  // le depth ai giunti con una torretta di pietra: sopra quella in B, sotto
  // quella in A; lo stesso coi pilastri di una porta di legno (§9.360)
  const post = (g, x, y) => g && g.geo && g.geo.posts.find((q) => nodeKey(q.x, q.y) === nodeKey(x, y));
  const pa = post(ga, r.ax, r.ay), pb = post(gb, r.bx, r.by);
  for (const st of strips_) {
    if (tb && boxHit(st.box, tb.box)) st.depth = Math.min(st.depth, tb.depth - 0.5);
    if (ta && boxHit(st.box, ta.box)) st.depth = Math.max(st.depth, ta.depth + 0.5);
    if (pb && boxHit(st.box, pb.box)) st.depth = Math.min(st.depth, pb.depth - 0.5);
    if (pa && boxHit(st.box, pa.box)) st.depth = Math.max(st.depth, pa.depth + 0.5);
  }
  const x0 = Math.min(...shadows.map((q) => q.ox)), y0 = Math.min(...shadows.map((q) => q.oy));
  const x1 = Math.max(...shadows.map((q) => q.ox)) + g.size[0], y1 = Math.max(...shadows.map((q) => q.oy)) + g.size[1];
  r.geo = { spr: "paliz_" + r.mname, testa: null, shadow: "paliz_" + r.mname + "_ombra", ox: x0, oy: y0, w: x1 - x0, h: y1 - y0,
            planes: [], strips: strips_, shadows, len, wood: true, stakes: runs.reduce((a, q) => a + q.i1 - q.i0 + 1, 0) };
}

// [STUDIO.md §9.360, disegni dell'autore] La porta di legno: il disegno fra i
// due pilastri (gruppi di pali) messo coi centri delle loro basi (PG.porte a,
// b) su A e B, che distano PG.GATE_LEN a terra (la porta e' sempre lunga
// cosi'). Le strisce come le altre (il piede davanti a un raggio di pilastro
// dall'asse); i pilastri tengono la loro depth (posts: dove sono, la loro
// scatola sullo schermo e la depth del loro piede davanti), per i pezzi di
// palizzata che ci arrivano.
const woodGateAt = (net, x, y, self) => { const g = gateAt(net, x, y, self); return g && g.wood ? g : null; };
function palizGateGeo(r, net) {
  const g = PG.porte[r.mname];
  if (!g) { r.geo = null; return; }
  const [dx, dy, len] = gdir(r.ax, r.ay, r.bx, r.by);
  const n = gnorm([dx, dy]), RP = PG.GATE_RP, fy = n[1] * RP * K;
  const ox = (r.ax + r.bx) / 2 - (g.a[0] + g.b[0]) / 2, oy = (r.ay + r.by) / 2 - (g.a[1] + g.b[1]) / 2;
  const sl = dhypot(r.bx - r.ax, r.by - r.ay) || 1, ds = [(r.bx - r.ax) / sl, (r.by - r.ay) / sl];
  const front = (s) => r.ay + ds[1] * s + fy;
  const st = strips(ox, oy, g.size[0], g.size[1], r.ax, r.ay, ds, front, []);
  let dmin = Infinity, dmax = -Infinity;
  for (const s of st) { if (s.depth < dmin) dmin = s.depth; if (s.depth > dmax) dmax = s.depth; }
  const posts = [[r.ax, r.ay], [r.bx, r.by]].map(([x, y]) => ({ x, y, depth: -(y + RP * K), box: [x - RP - 10, y - 150, x + RP + 10, y + RP * K + 4] }));
  r.geo = { spr: "paliz_porta_" + r.mname, shadow: "paliz_porta_" + r.mname + "_ombra", ox, oy, w: g.size[0], h: g.size[1],
            planes: [], strips: st, box: [ox, oy, ox + g.size[0], oy + g.size[1]], dmin, dmax, len, posts, wood: true };
}

// -------------------------------------------------------------- disegno

// Il fotogramma `index` dello sprite `name` (tela messa in ox, oy) dentro il
// poligono P (coordinate della room), a triangoli
export function drawClipped(r, assets, name, index, ox, oy, P, rgba) {
  const fr = assets.frame(name, index);
  if (!fr) return;
  const { f, tex } = fr;
  const [tx, ty, tw, th] = f.trim, [u, v, uw, vh] = f.rect;
  const x0 = ox + tx, y0 = oy + ty;
  let Q = clipPoly(P, 1, 0, x0);
  Q = clipPoly(Q, -1, 0, -(x0 + tw));
  Q = clipPoly(Q, 0, 1, y0);
  Q = clipPoly(Q, 0, -1, -(y0 + th));
  if (Q.length < 3) return;
  const ku = uw / tw, kv = vh / th;
  const U = (p) => u + (p[0] - x0) * ku, V = (p) => v + (p[1] - y0) * kv;
  const p0 = Q[0];
  for (let k = 1; k + 1 < Q.length; k += 2) {
    const a = Q[k], b = Q[k + 1], c = Q[Math.min(k + 2, Q.length - 1)];
    r.quadUV(tex, p0[0], p0[1], U(p0), V(p0), a[0], a[1], U(a), V(a), b[0], b[1], U(b), V(b), c[0], c[1], U(c), V(c), rgba);
  }
}

// I pezzi da disegnare fra le istanze (world.drawExtras): { depth, inst, x,
// y, fn }. colour, alpha: dell'anteprima (bianca o rossa, mezza trasparente)
// fall: [§9.363] un pezzo che crolla, { dx, dy, planes }: spostato e tagliato a terra
export function drawItems(net, assets, view, out = [], colour = 0xffffff, alpha = 1, fall = null) {
  const fx = fall ? fall.dx : 0, fy = fall ? fall.dy : 0;
  const cut = (P) => {
    if (!fall) return P;
    let Q = P.map(([x, y]) => [x + fx, y + fy]);
    for (const [nx, ny, c] of fall.planes) if (Q.length >= 3) Q = clipPoly(Q, nx, ny, c);
    return Q;
  };
  const col = (r, a) => (k) => {
    const c = packColor(colour, a);
    return k !== 1 ? shadeColor(c, k) : c;
  };
  const inView = (b) => b[2] > view[0] && b[0] < view[2] && b[3] > view[1] && b[1] < view[3];
  // (§9.353: niente piu' fantasma e crescita dal basso per i cantieri: i
  // disegni dei tre stadi)
  for (const t of net.turrets.values()) {
    if (!inView(t.box)) continue;
    const tc = G.torre.tc, ox = t.cx - tc[0], oy = t.cy - tc[1], sz = G.torre.size;
    const P = cut(rectPoly(ox, oy, ox + sz[0], oy + sz[1])), c = col(t, alpha);
    if (P.length < 3) continue;
    out.push({ depth: t.depth, inst: t.inst, x: t.cx, y: t.cy, fn: (r) => {
      drawClipped(r, assets, turretLook(t, assets).spr, 0, ox + fx, oy + fy, P, c(r.shade));
    } });
  }
  for (const rec of net.recs) {
    const g = rec.geo;
    if (!g || rec.k === "t") continue;
    const box = [g.ox, g.oy, g.ox + g.w, g.oy + g.h];
    if (!inView(box)) continue;
    const c = col(rec, alpha), look = pieceLook(rec, assets);
    const frame = look.frames ? 1 + Math.max(0, Math.min(9, Math.round(rec.frame))) : 0;
    for (const s of g.strips) {
      const P = cut(s.poly), mid = s.poly[0];
      if (P.length < 3) continue;
      out.push({ depth: s.depth, inst: rec.inst, x: mid[0], y: mid[1], fn: (r) => {
        const k = c(r.shade);
        const ox = (s.ox ?? g.ox) + fx, oy = (s.oy ?? g.oy) + fy; // (§9.356: i moduli della palizzata)
        drawClipped(r, assets, look.spr, 0, ox, oy, P, k);
        if (frame) drawClipped(r, assets, look.spr, frame, ox, oy, P, k);
        if (look.testa) drawClipped(r, assets, look.testa, 0, g.ox + fx, g.oy + fy, P, k);
      } });
    }
  }
  return out;
}

const G_PW = (rec) => PG.dirs[rec.mname].size[0], G_PH = (rec) => PG.dirs[rec.mname].size[1];
// Le ombre (nello strato delle ombre: lo sprite d'ombra con la stessa
// finestra del pezzo); fn(r) disegna
export function shadowItems(net, assets, view, out = [], alpha = 1) {
  const inView = (b) => b[2] > view[0] && b[0] < view[2] && b[3] > view[1] && b[1] < view[3];
  // (§9.353: i cantieri hanno le ombre dei loro stadi)
  const c = packColor(0xffffff, alpha); // (alpha: §9.363, i pezzi che crollano)
  for (const t of net.turrets.values()) {
    if (!inView(t.box)) continue;
    const tc = G.torre.tc, ox = t.cx - tc[0], oy = t.cy - tc[1], sz = G.torre.size;
    const sh = turretLook(t, assets).shadow;
    out.push({ inst: t.inst, fn: (r) => drawClipped(r, assets, sh, 0, ox, oy, rectPoly(ox - 400, oy, ox + sz[0] + 400, oy + sz[1] + 400), c) });
  }
  for (const rec of net.recs) {
    const g = rec.geo;
    if (!g || rec.k === "t") continue;
    const box = [g.ox - 200, g.oy, g.ox + g.w + 200, g.oy + g.h + 200];
    if (!inView(box)) continue;
    if (g.shadows) { // (§9.356: la palizzata, modulo per modulo)
      const sh = pieceLook(rec, assets).shadow;
      for (const q of g.shadows) {
        let P = rectPoly(q.ox, q.oy, q.ox + G_PW(rec), q.oy + G_PH(rec));
        for (const [nx, ny, cc] of q.planes) P = clipPoly(P, nx, ny, cc);
        if (P.length >= 3) out.push({ inst: rec.inst, fn: (r) => drawClipped(r, assets, sh, 0, q.ox, q.oy, P, c) });
      }
      continue;
    }
    let P = rectPoly(g.ox, g.oy, g.ox + g.w, g.oy + g.h);
    for (const [nx, ny, c] of g.planes) P = clipPoly(P, nx, ny, c);
    const look = pieceLook(rec, assets);
    const frame = look.frames ? 1 + Math.max(0, Math.min(9, Math.round(rec.frame))) : -1;
    out.push({ inst: rec.inst, fn: (r) => {
      drawClipped(r, assets, look.shadow, 0, g.ox, g.oy, P, c);
      if (frame > 0) drawClipped(r, assets, look.shadow, frame, g.ox, g.oy, P, c);
    } });
  }
  return out;
}

// --------------------------------------------------------- le maschere

// La pianta (a terra, poi sullo schermo) di un pezzo da A a B, spesso T
export function footprint(ax, ay, bx, by, from = 0, to = 1, thick = T) {
  const [dx, dy] = gdir(ax, ay, bx, by), n = gnorm([dx, dy]);
  const h = thick / 2, nx = n[0] * h, ny = n[1] * h * K;
  const px = (t) => ax + (bx - ax) * t, py = (t) => ay + (by - ay) * t;
  return [[px(from) - nx, py(from) - ny], [px(to) - nx, py(to) - ny], [px(to) + nx, py(to) + ny], [px(from) + nx, py(from) + ny]];
}
// la base della torretta: un quadrato con le facce a 45 gradi a terra
export function turretFoot(x, y, half = HALF) {
  const a = half * Math.SQRT2, b = a * K;
  return [[x - a, y], [x, y - b], [x + a, y], [x, y + b]];
}

// [§9.363] il bordo davanti (in basso sullo schermo) di una pianta convessa:
// i semipiani che tengono quello che sta sopra, con un margine per il segno
// nero alla base, e un punto ogni `step` px (la polvere di un crollo)
export function footFront(P, margin = 4, step = 8) {
  const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cy = P.reduce((a, p) => a + p[1], 0) / P.length;
  const planes = [], points = [];
  for (let k = 0; k < P.length; k++) {
    const a = P[k], b = P[(k + 1) % P.length], l = dhypot(b[0] - a[0], b[1] - a[1]);
    if (!l) continue;
    let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if (nx * (a[0] - cx) + ny * (a[1] - cy) < 0) { nx = -nx; ny = -ny; }
    if (ny <= 0.05) continue;
    planes.push([-nx, -ny, -(nx * a[0] + ny * a[1] + margin)]);
    for (let s = 0; s <= l; s += step) points.push([a[0] + (b[0] - a[0]) * s / l, a[1] + (b[1] - a[1]) * s / l]);
  }
  return { planes, points };
}

// il punto (mx, my) e' sul disegno di un pezzo o di una torretta (la pianta
// alzata fino a h px)?
function inPoly(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export function overExtruded(P, x, y, h) {
  for (let k = 0; k <= h; k += 6) if (inPoly(P, x, y + k)) return true;
  return false;
}
