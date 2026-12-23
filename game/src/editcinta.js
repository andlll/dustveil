// [STUDIO.md §9.337, richiesta dell'autore] Le mura nuove nell'editor: la
// voce "cinte" della mappa (mapfile.js MAP_FEATURES), una lista di catene
// { side: "red" | "blue", nodes: [[x, y], ...], faces: ["est" | "int", ...]
// (una per tratto), gates: [[tratto, centro 0-1 dal basso], ...] }. In
// partita diventano torrette, pezzi e porte (cinta.js spawnCintaFeature);
// qui la geometria dello strumento "Mura" (editor.js): i nodi agganciati
// alle 6 direzioni come nel gioco (cintaplace.js), i tratti lunghi divisi,
// la faccia di partenza dal centro della parte, i tratti sotto il puntatore.
// [STUDIO.md §9.356] La palizzata di legno: { side, mat: "legno", nodes }
// (niente facce ne' porte; ai nodi niente torrette): i tratti lunghi un
// numero intero di pali (PALIZ_GEO.S), dal piu' corto PAL_MIN.
import { dhypot } from "./dmath.js";
import { SQ3, K, gdir, buildNet, nodeKey } from "./cintadraw.js";
import { featureShapes, SEG_MAX, SEG_MIN, gatePlan, palizGatePlan, PAL_MIN } from "./cinta.js";
import { PALIZ_GEO } from "./palizgeo.js";
import { PALIZ_THICK } from "./cintadraw.js";
const PAL_S = PALIZ_GEO.S;
export const isWoodChain = (e) => !!e && e.mat === "legno";
import { wallName } from "./cintadraw.js";
import { isStart } from "./mapfile.js";
import { polyMaskName } from "./polymask.js";
import { NODE_CUT, footprint, turretFoot, overExtruded } from "./cintadraw.js";
import { wallBlocked, chainOnTerrain } from "./cintaterra.js"; // §9.338
import { TREES, mirrorPoint } from "./editmap.js";
export { wallBlocked };

const C15 = 0.9659258262890683, S15 = 0.25881904510252074, C45 = Math.SQRT1_2;
const DIRS = [[C15, -S15], [C45, -C45], [S15, -C15], [S15, C15], [C45, C45], [C15, S15]];
export const CINTA_SIDES = ["red", "blue"];

// la rete da disegnare (cintadraw.js) delle mura di una mappa (e di quelle
// in piu' dell'anteprima)
export function cintaNet(list) {
  return buildNet(featureShapes(list).map((f) => ({ ...f, prog: 1, frame: 0 })));
}

// tutti i nodi delle catene
export const cintaNodes = (list) => (list || []).flatMap((e) => e.nodes);

// il nodo vicino a (x, y) entro tol
export function nodeNear(list, x, y, tol) {
  let best = null, bd = tol;
  for (const n of cintaNodes(list)) { const d = dhypot(n[0] - x, n[1] - y); if (d < bd) { bd = d; best = n; } }
  return best;
}

// Il prossimo pezzo di catena da (sx, sy) verso (mx, my): la piu' vicina
// delle 6 direzioni (in pianta), lungo quanto la proiezione; su un nodo che
// c'e' (entro tol, e allineato) finisce li'; diviso in tratti uguali di al
// massimo SEG_MAX. I nodi nuovi, o null se troppo corto.
export function nextNodes(list, sx, sy, mx, my, tol, wood = false) {
  const MIN = wood ? PAL_MIN : SEG_MIN;
  const vx = mx - sx, vy = (my - sy) * SQ3;
  let best = null, bp = 0;
  for (const d of DIRS) for (const s of [1, -1]) {
    const p = (vx * d[0] + vy * d[1]) * s;
    if (p > bp) { bp = p; best = [d[0] * s, d[1] * s]; }
  }
  if (!best) return null;
  let L = bp;
  const at = alignedNode(list, sx, sy, mx, my, tol, wood), end = at && at.end;
  if (at) { best = at.dir; L = at.L; }
  if (L < MIN) return null;
  return piecesTo(sx, sy, best, L, end, wood);
}
// il nodo che c'e' vicino a (mx, my), se da (sx, sy) sta su una delle 6 direzioni: { dir, L, end }, o null
export function alignedNode(list, sx, sy, mx, my, tol, wood = false) {
  const t = nodeNear(list, mx, my, tol), MIN = wood ? PAL_MIN : SEG_MIN;
  if (t && (t[0] !== sx || t[1] !== sy)) {
    const [ex, ey, el] = gdir(sx, sy, t[0], t[1]);
    for (const d of DIRS) for (const s of [1, -1]) {
      if (Math.abs(ex * d[0] * s + ey * d[1] * s - 1) < 1e-4 && el >= MIN) return { dir: [d[0] * s, d[1] * s], L: el, end: t };
    }
  }
  return null;
}
// i nodi da (sx, sy) lungo `best` per L px a terra (fino a `end`), in tratti uguali di al massimo SEG_MAX
function piecesTo(sx, sy, best, L, end, wood) {
  if (wood) { // (§9.356: un numero intero di pali, divisi fra i tratti; sul nodo la lunghezza vera)
    const m = end ? L / PAL_S : Math.round(L / PAL_S), n = Math.max(1, Math.ceil(m * PAL_S / SEG_MAX - 1e-9));
    const whole = Math.floor(m), base = Math.floor(whole / n), extra = whole - base * n, out = [];
    let s = 0;
    for (let k = 1; k <= n; k++) {
      s += (base + (k <= extra ? 1 : 0)) * PAL_S;
      out.push(k === n && end ? [end[0], end[1]] : [Math.round(sx + best[0] * s), Math.round(sy + best[1] * s * K)]);
    }
    return out;
  }
  const n = Math.max(1, Math.ceil(L / SEG_MAX - 1e-9)), out = [];
  for (let k = 1; k <= n; k++) out.push(k === n && end ? [end[0], end[1]] : [Math.round(sx + best[0] * L * k / n), Math.round(sy + best[1] * L * k / n * K)]);
  // (arrotondati al pixel: le mappe hanno coordinate intere; la direzione
  // resta quella giusta entro un decimo di grado)
  return out;
}

// [STUDIO.md §9.366, richiesta dell'autore] Il fillet anche qui, come nel
// gioco (cintaplace.js filletPlan e palizFilletPlan, §9.354): il puntatore
// vicino al capo di un muro aperto (della stessa parte e dello stesso
// materiale: un solo tratto al nodo) che non sta su una delle 6 direzioni.
// L'angolo X e' dove la direzione migliore da (sx, sy) incontra il
// prolungamento dell'ultimo tratto, al piu' FILLET_MAX oltre il capo; col
// tratto prolungato ancora entro SEG_MAX il capo si sposta in X (merge), se
// no resta e si aggiunge un tratto. Vale anche per il capo della catena che
// si disegna (draft, coi suoi nodi fin qui). { e, first (il capo e' il primo
// nodo), E (il capo), X, merge, add: i nodi nuovi, l'ultimo X }, o null.
const FILLET_SNAP = 80, FILLET_MAX = 420;
export function filletAt(list, draft, mx, my, tol, inside = () => true) {
  const wood = isWoodChain(draft), MIN = wood ? PAL_MIN : SEG_MIN, [sx, sy] = draft.nodes[draft.nodes.length - 1];
  if (alignedNode([...(list || []), { nodes: draft.nodes.slice(0, -1) }], sx, sy, mx, my, tol, wood)) return null;
  const all = [...(list || []), draft], deg = new Map();
  for (const e of all) for (let k = 0; k + 1 < e.nodes.length; k++) for (const q of [e.nodes[k], e.nodes[k + 1]]) { const h = nodeKey(q[0], q[1]); deg.set(h, (deg.get(h) || 0) + 1); }
  let c = null, bd = Math.max(FILLET_SNAP, tol);
  for (const e of all) {
    if (e.nodes.length < 2 || isWoodChain(e) !== wood || e.side !== draft.side) continue;
    for (const first of e === draft ? [true] : [true, false]) {
      const E = e.nodes[first ? 0 : e.nodes.length - 1], d = dhypot(E[0] - mx, E[1] - my), h = nodeKey(E[0], E[1]);
      if (d < bd && deg.get(h) === 1 && h !== nodeKey(sx, sy)) { bd = d; c = { e, first, E }; }
    }
  }
  if (!c) return null;
  const Q = c.e.nodes[c.first ? 1 : c.e.nodes.length - 2], [gx, gy, plen] = gdir(Q[0], Q[1], c.E[0], c.E[1]);
  // (la direzione esatta del tratto: i nodi sono arrotondati al pixel)
  let ex = gx, ey = gy, bp = 0;
  for (const d of DIRS) for (const s of [1, -1]) { const p = (gx * d[0] + gy * d[1]) * s; if (p > bp) { bp = p; ex = d[0] * s; ey = d[1] * s; } }
  const rx = Q[0] - sx, ry = (Q[1] - sy) * SQ3;
  let best = null;
  for (const d of DIRS) for (const s of [1, -1]) {
    const dx = d[0] * s, dy = d[1] * s, det = ex * dy - dx * ey;
    if (Math.abs(det) < 0.2) continue; // (quasi parallele)
    const u = (ex * ry - ey * rx) / det, v = (dx * ry - dy * rx) / det - plen;
    if (u < MIN || v < 1 || v > FILLET_MAX) continue;
    if (!best || v < best.v) best = { u, v, dir: [dx, dy] };
  }
  if (!best) return null;
  const merge = plen + best.v <= SEG_MAX;
  if (!merge && best.v < MIN) return null;
  const X = [Math.round(Q[0] + ex * (plen + best.v)), Math.round(Q[1] + ey * (plen + best.v) * K)];
  if (!inside(X[0], X[1])) return null;
  return { ...c, X, merge, add: piecesTo(sx, sy, best.dir, best.u, X, wood) };
}
// la catena e col suo capo (il primo nodo, o l'ultimo) portato in X: i campi
// che cambiano. merge: il nodo si sposta, le porte restano dove sono (il loro
// t rifatto sul tratto piu' lungo), l'arciere va con la torretta; se no un
// tratto in piu', con la faccia di quello accanto.
export function extendEnd(e, first, X, merge) {
  const nodes = e.nodes.map((q) => q.slice()), last = nodes.length - 1, gates = (e.gates || []).map((g) => g.slice());
  if (merge) {
    nodes[first ? 0 : last] = X.slice();
    const seg = first ? 0 : last - 1, g = gates.find((q) => q[0] === seg);
    if (g) {
      const s = gateSeg(e, seg), p = s && planOf(e, s, g[1]);
      const u = p ? (p.s0 + p.glen / 2) / p.len : g[1], C = [s[0][0] + (s[1][0] - s[0][0]) * u, s[0][1] + (s[1][1] - s[0][1]) * u];
      const [A, B] = lowUp(nodes[seg], nodes[seg + 1]);
      g[1] = Math.min(1, Math.round(dhypot(C[0] - A[0], C[1] - A[1]) / (dhypot(B[0] - A[0], B[1] - A[1]) || 1) * 1000) / 1000);
    }
    return { nodes, ...(e.gates ? { gates } : {}) };
  }
  const out = { nodes: first ? [X.slice(), ...nodes] : [...nodes, X.slice()] }, up = first ? 1 : 0;
  if (e.gates) out.gates = gates.map(([k, t]) => [k + up, t]);
  if (e.faces) out.faces = first ? [e.faces[0], ...e.faces] : [...e.faces, e.faces[last - 1]];
  if (e.archers) out.archers = e.archers.map((k) => k + up);
  return out;
}

// la faccia di ogni tratto: quella esterna guarda dalla parte opposta al
// centro della parte (il municipio o la partenza piu' vicini; senza, il
// centro della mappa), come cintaplace.js faceFor
const CENTRES = { red: new Set(["centro"]), blue: new Set(["enemy_centro"]) };
export function defaultFaces(map, side, nodes) {
  const cs = (map.instances || []).filter((e) => CENTRES[side].has(e.object) || (isStart(e) && e.side === side));
  return nodes.slice(1).map((b, k) => {
    const a = nodes[k], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    let c = null, bd = Infinity;
    for (const e of cs) { const d = dhypot(e.x - mx, e.y - my); if (d < bd) { bd = d; c = [e.x, e.y]; } }
    if (!c) c = [map.width / 2, map.height / 2];
    const [dx, dy] = gdir(a[0], a[1], b[0], b[1]);
    let n = [-dy, dx];
    if (n[1] < 0) n = [-n[0], -n[1]];
    return (c[0] - a[0]) * n[0] + (c[1] - a[1]) * SQ3 * n[1] < 0 ? "est" : "int";
  });
}

// il tratto sotto (x, y) entro tol dall'asse: { e, seg, t (0-1 dal nodo in basso), d }
export function segmentAt(list, x, y, tol) {
  let best = null;
  for (const e of list || []) for (let k = 0; k + 1 < e.nodes.length; k++) {
    let a = e.nodes[k], b = e.nodes[k + 1];
    if (b[1] > a[1]) [a, b] = [b, a]; // a in basso, come featureShapes
    const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l2));
    const d = dhypot(x - (a[0] + vx * t), y - (a[1] + vy * t));
    if (d < tol && (!best || d < best.d)) best = { e, seg: k, t, d };
  }
  return best;
}

// la porta sul tratto `seg` della catena e con il centro a t: le porte
// nuove (una per tratto: quella che c'era si sposta); null se il tratto e'
// troppo corto. ([STUDIO.md §9.343, richiesta dell'autore] non toglie piu'
// la porta: la porta si sceglie e si toglie con Canc, gateAt)
function gateSeg(e, seg) {
  let a = e.nodes[seg], b = e.nodes[seg + 1];
  if (!a || !b) return null;
  if (b[1] > a[1]) [a, b] = [b, a];
  return [a, b, wallName(a[0], a[1], b[0], b[1], (e.faces && e.faces[seg]) || "est")];
}
// ([§9.360] nella palizzata la porta di legno: palizGatePlan, niente torrette)
const planOf = (e, s, t) => (isWoodChain(e) ? palizGatePlan(s[0][0], s[0][1], s[1][0], s[1][1], t, false, false)
  : gatePlan(s[0][0], s[0][1], s[1][0], s[1][1], s[2], t, true, true));
export function placeGate(e, seg, t) {
  const s = gateSeg(e, seg);
  if (!s || !planOf(e, s, t)) return null;
  const gates = (e.gates || []).filter((g) => g[0] !== seg).map((g) => g.slice());
  gates.push([seg, Math.round(t * 1000) / 1000]);
  return gates;
}
// [§9.343] i due estremi della porta col centro a t sul tratto `seg` (dove
// la mette gatePlan: verso la torretta se il pezzo accanto resterebbe
// troppo corto), o null
export function gateEnds(e, seg, t) {
  const s = gateSeg(e, seg), p = s && planOf(e, s, t);
  return p ? [p.a, p.b] : null;
}
// [§9.343] la porta sotto (x, y), entro tol dal suo tratto d'asse: { e, seg }, o null
export function gateAt(list, x, y, tol) {
  let best = null;
  for (const e of list || []) for (const [seg, t] of e.gates || []) {
    const q = gateEnds(e, seg, t);
    if (!q) continue;
    const [a, b] = q, vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1;
    const u = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l2));
    const d = dhypot(x - (a[0] + vx * u), y - (a[1] + vy * u));
    if (d < tol && (!best || d < best.d)) best = { e, seg, d };
  }
  return best;
}

// [§9.338, segnalazione dell'autore] cosa c'e' sotto i pezzi e le torrette
// nuove di una catena `chain` (le torrette che ci sono gia' nella mappa,
// list, non contano): { terrain: acqua, montagne o ponti (cintaterra.js),
// trees: gli alberi (istanze del mondo della scena: la catena finita li
// toglie, come il fiume), others: gli altri oggetti solidi (edifici,
// rocce, miniere, le mura vecchie...) }. Come la prova del gioco
// (cintaplace.js chainFree): le maschere degli oggetti sulla pianta.
function probe(polys, x, y) {
  return { id: -1, object: "cinta_slider", parents: [], alive: true, ui: false, fx: false, solid: false, x, y,
           mask_index: polyMaskName(polys.map((P) => P.map(([px, py]) => [px - x, py - y]))),
           sprite_index: null, image_xscale: 1, image_yscale: 1, image_angle: 0, image_index: 0 };
}
export function underChain(w, list, chain, blocked, wood = false) {
  const have = new Set(cintaNodes(list).map(([x, y]) => nodeKey(x, y)));
  const res = { terrain: wood ? chainOnTerrain(blocked, chain, null, null, true) : chainOnTerrain(blocked, chain, have, nodeKey), trees: new Set(), others: new Set() };
  const look = (pr) => {
    const bb = w.bbox(pr, pr.x, pr.y);
    if (!bb) return;
    w._eachNear(bb, (o) => {
      if (o.alive && o.solid && !o.ui && !o.fx && w.overlap(pr, pr.x, pr.y, o)) (TREES.has(o.object) ? res.trees : res.others).add(o);
      return null;
    });
  };
  for (let k = 0; k + 1 < chain.length; k++) {
    const [ax, ay] = chain[k], [bx, by] = chain[k + 1];
    const len = gdir(ax, ay, bx, by)[2], cut = Math.min(0.45, (wood ? 4 : NODE_CUT) / len);
    look(probe([wood ? footprint(ax, ay, bx, by, cut, 1 - cut, PALIZ_THICK) : footprint(ax, ay, bx, by, cut, 1 - cut)], (ax + bx) / 2, (ay + by) / 2));
  }
  if (wood) return res; // (la palizzata: niente torrette ai nodi)
  for (const [x, y] of chain) if (!have.has(nodeKey(x, y))) look(probe([turretFoot(x, y)], x, y));
  return res;
}

// [STUDIO.md §9.339, richiesta dell'autore: "quando con lo strumento
// polilinea del sentiero o della strada vengono attraversate mura si crea
// una porta in quel punto"] Le strade nuove `roads` (le loro polilinee) e le
// catene `list`: su ogni tratto che una strada attraversa, una porta col
// centro nel punto d'incrocio (placeGate: verso la torretta se il pezzo
// accanto resterebbe troppo corto). Un tratto con gia' una porta, o troppo
// corto per averne una, resta com'e' (una porta per tratto). { gates: Map
// catena -> porte nuove, n: quante porte nuove }
function crossT(a, b, p, q) {
  // il punto in cui il segmento a-b incrocia p-q: t lungo a-b (0-1), o null
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = q[0] - p[0], sy = q[1] - p[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const ux = p[0] - a[0], uy = p[1] - a[1];
  const t = (ux * sy - uy * sx) / den, u = (ux * ry - uy * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
export function roadGates(list, roads) {
  const gates = new Map();
  let n = 0;
  for (const e of list || []) {
    // (§9.356: la palizzata no; [§9.360, richiesta dell'autore] ora si': la porta di legno)
    let cur = (e.gates || []).map((g) => g.slice()), changed = false;
    for (let k = 0; k + 1 < e.nodes.length; k++) {
      if (cur.some((g) => g[0] === k)) continue;
      let a = e.nodes[k], b = e.nodes[k + 1];
      if (b[1] > a[1]) [a, b] = [b, a]; // da quello in basso, come placeGate
      let t = null;
      for (const r of roads) for (let j = 0; t === null && j + 1 < r.pts.length; j++) t = crossT(a, b, r.pts[j], r.pts[j + 1]);
      if (t === null) continue;
      const now = placeGate({ ...e, gates: cur }, k, t);
      if (!now || now.length <= cur.length) continue;
      cur = now; changed = true; n++;
    }
    if (changed) gates.set(e, cur);
  }
  return { gates, n };
}

// [STUDIO.md §9.340, richiesta dell'autore] La simmetria dello strumento
// "Mura": la catena gemella con la simmetria `mode` (editmap.js mirrorPoint:
// orizzontale, verticale, diagonale) in una mappa W x H. Ogni simmetria
// manda le 6 direzioni nelle 6 (la gemella si costruisce sempre). La
// gemella e' dell'altra parte; le facce: con lo specchio verticale e con la
// diagonale chi guarda vede l'altra faccia (est <-> int), con l'orizzontale
// la stessa; le porte allo stesso punto specchiato (t dal nodo in basso,
// che con lo specchio verticale diventa quello in alto). null se la
// simmetria e' spenta o se la catena e' gemella di se stessa.
const otherSide = (s) => (s === "blue" ? "red" : "blue");
function sameNodes(a, b, tol) {
  if (a.length !== b.length) return 0;
  const near = (p, q) => Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol;
  if (a.every((p, k) => near(p, b[k]))) return 1;
  if (a.every((p, k) => near(p, b[b.length - 1 - k]))) return -1;
  return 0;
}
const lowUp = (a, b) => (b[1] > a[1] ? [b, a] : [a, b]);
export function mirrorChain(e, mode, W, H) {
  if (!mode || mode === "none" || !mirrorPoint(mode, W, H, 0, 0)) return null;
  const m = (p) => mirrorPoint(mode, W, H, p[0], p[1]);
  const nodes = e.nodes.map(m);
  if (sameNodes(nodes, e.nodes, 1)) return null;
  const gates = (e.gates || []).map(([k, t]) => {
    const [L, U] = lowUp(e.nodes[k], e.nodes[k + 1]), P = m([L[0] + (U[0] - L[0]) * t, L[1] + (U[1] - L[1]) * t]);
    const [L2, U2] = lowUp(nodes[k], nodes[k + 1]), len = dhypot(U2[0] - L2[0], U2[1] - L2[1]) || 1;
    return [k, Math.round(dhypot(P[0] - L2[0], P[1] - L2[1]) / len * 1000) / 1000];
  });
  if (isWoodChain(e)) return { side: otherSide(e.side), mat: "legno", nodes, ...(gates.length ? { gates } : {}) }; // (§9.356; §9.360 le porte)
  const flip = mode !== "horizontal";
  const faces = e.nodes.slice(1).map((_, k) => { const f = (e.faces && e.faces[k]) || "est"; return flip ? (f === "est" ? "int" : "est") : f; });
  return { side: otherSide(e.side), nodes, faces, gates, ...(e.archers && e.archers.length ? { archers: e.archers.slice() } : {}) }; // (§9.365)
}
// la gemella gia' nella mappa (i nodi specchiati entro 2 px, nello stesso
// ordine o al contrario): { e, seg: k -> il tratto gemello }, o null
export function twinChain(list, e, mode, W, H) {
  const want = mirrorChain(e, mode, W, H);
  if (!want) return null;
  for (const f of list || []) {
    if (f === e) continue;
    const o = sameNodes(f.nodes, want.nodes, 2);
    if (o) return { e: f, want, rev: o < 0, seg: (k) => (o > 0 ? k : f.nodes.length - 2 - k) };
  }
  return null;
}

// [STUDIO.md §9.365, richiesta dell'autore] Il presidio delle torrette
// (`archers`: i nodi con un arciere). La torretta sotto (x, y): sul suo
// disegno (alto 165 px; la piu' davanti) o vicino al suo nodo; [x, y] o null
const stone = (list) => (list || []).filter((e) => !isWoodChain(e));
export function turretAt(list, x, y, tol) {
  const over = cintaNodes(stone(list)).filter((n) => overExtruded(turretFoot(n[0], n[1]), x, y, 165));
  return over.length ? over.reduce((a, b) => (b[1] > a[1] ? b : a)) : nodeNear(stone(list), x, y, tol);
}
const nodeIn = (e, n) => e.nodes.findIndex((q) => nodeKey(q[0], q[1]) === nodeKey(n[0], n[1]));
export const manned = (list, n) => stone(list).some((e) => (e.archers || []).some((k) => nodeKey(e.nodes[k][0], e.nodes[k][1]) === nodeKey(n[0], n[1])));
// le torrette presidiate, una volta ognuna
export function mannedNodes(list) {
  const out = new Map();
  for (const e of stone(list)) for (const k of e.archers || []) out.set(nodeKey(e.nodes[k][0], e.nodes[k][1]), e.nodes[k]);
  return [...out.values()];
}
// un arciere nella torretta n (o via, se c'e'): Map catena -> archers nuovi,
// in tutte le catene che passano di li'; twin(e): la gemella (twinChain) o null
export function toggleArcher(list, n, twin = () => null) {
  const on = !manned(list, n), now = new Map();
  const set = (e, k) => {
    const a = (now.get(e) || e.archers || []).filter((q) => q !== k);
    now.set(e, on ? [...a, k].sort((p, q) => p - q) : a);
  };
  const put = (m) => { for (const e of stone(list)) { const k = nodeIn(e, m); if (k >= 0) set(e, k); } };
  put(n);
  for (const e of [...now.keys()]) {
    const tw = twin(e), k = nodeIn(e, n);
    if (tw) put(tw.e.nodes[tw.rev ? tw.e.nodes.length - 1 - k : k]);
  }
  return now;
}

export { nodeKey };
