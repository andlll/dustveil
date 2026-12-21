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
        prog: i.fondazione === 1 ? i.life / i.slife : 1 };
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
    for (const { ox, oy } of at.get(nodeKey(t.x, t.y)) || []) {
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
  }
  const net = { turrets, gateEnds, at, recs };
  // prima le porte (le loro depth servono ai pezzi accanto)
  for (const r of recs) if (r.k === "g") gateGeo(r, net);
  for (const r of recs) if (r.k === "m") pieceGeo(r, net);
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
export function turretOffset(D, n) {
  let best = -Infinity, N = null;
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const v = [a * Math.SQRT1_2, b * Math.SQRT1_2], p = D[0] * v[0] + D[1] * v[1];
    if (p > best) { best = p; N = v; }
  }
  return (HALF + 1 - (T / 2) * (n[0] * N[0] + n[1] * N[1])) / best;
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
  } else if (gb) { tx -= D[0] * GATE_LEAN; ty -= D[1] * GATE_LEAN; }
  const ox = tx - g.ref[0], oy = ty * K - g.ref[1];
  // il taglio in A (sotto la torretta, o dentro la porta)
  const ta = turretAt(net, r.ax, r.ay), ga = !ta && gateAt(net, r.ax, r.ay, r);
  let cx = r.ax, cy = r.ay;
  if (ga) { cx -= dx * GATE_INSET; cy -= dy * GATE_INSET * K; }
  const sl = dhypot(r.bx - r.ax, r.by - r.ay) || 1, ds = [(r.bx - r.ax) / sl, (r.by - r.ay) / sl];
  const fy = n[1] * (T / 2) * K;
  const front = (s) => cy + ds[1] * s + fy;
  const planes = [[ds[0], ds[1], cx * ds[0] + cy * ds[1]]];
  const st = strips(ox, oy, g.size[0], g.size[1], cx, cy, ds, front, planes);
  // le depth vicino ai giunti: sopra il giunto B, sotto il giunto A
  for (const s of st) {
    if (tb && boxHit(s.box, tb.box)) s.depth = Math.min(s.depth, tb.depth - 0.5);
    if (gb && gb.geo && boxHit(s.box, gb.geo.box)) s.depth = Math.min(s.depth, gb.geo.dmin - 0.5);
    if (ta && boxHit(s.box, ta.box)) s.depth = Math.max(s.depth, ta.depth + 0.5);
    if (ga && ga.geo && boxHit(s.box, ga.geo.box)) s.depth = Math.max(s.depth, ga.geo.dmax + 0.5);
  }
  r.geo = { spr: "cinta_" + r.mname, testa: gb && g.testa ? "cinta_" + r.mname + "_testa" : null,
            shadow: "cinta_" + r.mname + "_ombra", ox, oy, w: g.size[0], h: g.size[1], planes, strips: st, len };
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
  const ta = turretAt(net, r.ax, r.ay), tb = turretAt(net, r.bx, r.by);
  let ox, oy;
  if (tb) {
    const se = turretOffset([-dx, -dy], n);
    ox = tb.cx - dx * se - lb[0]; oy = (tb.cy * SQ3 - dy * se) * K - lb[1];
  } else if (ta) {
    const se = turretOffset([dx, dy], n);
    ox = ta.cx + dx * se - la[0]; oy = (ta.cy * SQ3 + dy * se) * K - la[1];
  } else {
    ox = (r.ax + r.bx) / 2 - (la[0] + lb[0]) / 2; oy = (r.ay + r.by) / 2 - (la[1] + lb[1]) / 2;
  }
  const sl = dhypot(r.bx - r.ax, r.by - r.ay) || 1, ds = [(r.bx - r.ax) / sl, (r.by - r.ay) / sl];
  const front = (s) => r.ay + ds[1] * s + fy;
  const st = strips(ox, oy, g.size[0], g.size[1], r.ax, r.ay, ds, front, []);
  for (const s of st) {
    if (tb && boxHit(s.box, tb.box)) s.depth = Math.min(s.depth, tb.depth - 0.5);
    if (ta && boxHit(s.box, ta.box)) s.depth = Math.max(s.depth, ta.depth + 0.5);
  }
  let dmin = Infinity, dmax = -Infinity;
  for (const s of st) { if (s.depth < dmin) dmin = s.depth; if (s.depth > dmax) dmax = s.depth; }
  r.geo = { spr: "cinta_porta_" + r.mname, shadow: "cinta_porta_" + r.mname + "_ombra", ox, oy, w: g.size[0], h: g.size[1],
            planes: [], strips: st, box: [ox, oy, ox + g.size[0], oy + g.size[1]], dmin, dmax, len };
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
export function drawItems(net, assets, view, out = [], colour = 0xffffff, alpha = 1) {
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
    const P = rectPoly(ox, oy, ox + sz[0], oy + sz[1]), c = col(t, alpha);
    out.push({ depth: t.depth, inst: t.inst, x: t.cx, y: t.cy, fn: (r) => {
      drawClipped(r, assets, turretLook(t, assets).spr, 0, ox, oy, P, c(r.shade));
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
      const P = s.poly, mid = P[0];
      out.push({ depth: s.depth, inst: rec.inst, x: mid[0], y: mid[1], fn: (r) => {
        const k = c(r.shade);
        drawClipped(r, assets, look.spr, 0, g.ox, g.oy, P, k);
        if (frame) drawClipped(r, assets, look.spr, frame, g.ox, g.oy, P, k);
        if (look.testa) drawClipped(r, assets, look.testa, 0, g.ox, g.oy, P, k);
      } });
    }
  }
  return out;
}

// Le ombre (nello strato delle ombre: lo sprite d'ombra con la stessa
// finestra del pezzo); fn(r) disegna
export function shadowItems(net, assets, view, out = []) {
  const inView = (b) => b[2] > view[0] && b[0] < view[2] && b[3] > view[1] && b[1] < view[3];
  // (§9.353: i cantieri hanno le ombre dei loro stadi)
  const c = packColor(0xffffff, 1);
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
