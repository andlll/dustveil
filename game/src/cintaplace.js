// [STUDIO.md §9.337, richiesta dell'autore] La costruzione delle mura
// nuove (cinta.js):
// - la linea tirata (mura_placer, dal pulsante "mura" o S): si preme dove
//   comincia (su una torretta che c'e' gia' ci si aggancia) e si tira; il
//   tratto va nella piu' vicina delle 6 direzioni e si divide in tratti
//   uguali di al massimo SEG_MAX, con una torretta a ogni nodo; il costo
//   (pietra per la lunghezza e le torrette) si vede mentre si tira; si
//   lascia (o si fa un secondo clic) per costruire. Con Maiusc tenuto si
//   continua dall'ultimo nodo. Esc o il tasto destro annullano. (Come in
//   Age of Mythology, il riferimento dell'autore.)
// - la porta e la torretta che scorrono sul tratto (cinta_slider): dal
//   pulsante della porta fra quelli di costruzione (cinta_porta_clicker),
//   o da quelli di un pezzo selezionato (Q, T: solo su quel pezzo). La porta
//   si aggancia al pezzo piu' vicino e scorre lungo di lui; nel punto scelto
//   il pezzo si divide, con la porta in mezzo (attaccata alla torretta se il
//   pezzo che resterebbe e' troppo corto).
// Gli oggetti dell'interfaccia (fantasmi) disegnano l'anteprima con lo
// stesso codice delle mura vere, bianca o rossa e mezza trasparente.
import { tr } from "./i18n.js";
import { audio } from "./audio.js";
import { dhypot } from "./dmath.js";
import { polyMaskName } from "./polymask.js";
import { K, SQ3, NODE_CUT, gdir, footprint, turretFoot, buildNet, asRecord, drawItems, wallName, nodeKey, isPaliz, PALIZ_THICK } from "./cintadraw.js";
import { SEG_MAX, SEG_MIN, TURRET_COST, GATE_COST, PAL_GATE_COST, worldNet, chainCost, splitPlan, KIND_OF, pieceCost, piecesAt, palizCost, palizName, PAL_MIN } from "./cinta.js";
import { PALIZ_GEO } from "./palizgeo.js"; // §9.356: il passo dei pali
import { wallBlocked, chainOnTerrain } from "./cintaterra.js"; // §9.338
import { POOR_ALPHA } from "./buildings.js"; // §9.346: il segnaposto della palizzata, attenuato

const WHITE = 0xffffff, RED = 0x0000ff, BLACK = 0;
const SNAP = 45;   // px dal nodo di una torretta per agganciarsi
const C15 = 0.9659258262890683, S15 = 0.25881904510252074, C45 = Math.SQRT1_2;
// le 6 direzioni a terra (versori, x a destra, y verso chi guarda)
const DIRS = [[C15, -S15], [C45, -C45], [S15, -C15], [S15, C15], [C45, C45], [C15, S15]];

// la faccia di un pezzo da A a B: quella esterna guarda dalla parte
// opposta al centro della citta' (il piu' vicino); col centro dietro il
// muro chi guarda vede la faccia esterna
export function faceFor(w, ax, ay, bx, by, centre = "centro") {
  const c = w.nearest((ax + bx) / 2, (ay + by) / 2, centre);
  if (!c) return "est";
  const [dx, dy] = gdir(ax, ay, bx, by);
  let n = [-dy, dx];
  if (n[1] < 0) n = [-n[0], -n[1]];
  const side = (c.x - ax) * n[0] + (c.y - ay) * SQ3 * n[1];
  return side < 0 ? "est" : "int";
}

// [§9.359, segnalazione dell'autore: "lo snap funziona solo con mura
// alleate vero?"] di chi gioca: senza la parte, lo snap prendeva anche le
// torrette (e i capi di palizzata) nemiche, e il secondo giocatore non
// prendeva le sue (p2_); come il fillet
const mine = (w, o) => (w.mp && w.mp.local === 2 ? o.object.startsWith("p2_") : !o.object.startsWith("p2_") && !o.object.startsWith("enemy_"));
const cintaKind = (o) => KIND_OF[o.object.replace(/^p2_/, "")];

// la torretta (vera o in costruzione) tua vicina a (x, y)
function turretNear(w, x, y) {
  let best = null, bd = SNAP;
  for (const t of w.all("cinta")) {
    if (t.ck !== "t" || !cintaKind(t) || !mine(w, t)) continue;
    const d = dhypot(t.x - x, t.y - y);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

// [§9.356] la palizzata si aggancia ai nodi della palizzata (gli estremi
// dei pezzi, anche in costruzione) e alle torrette di pietra, solo le tue (§9.359): { x, y, id }
const PAL_S = PALIZ_GEO.S;          // il passo dei pali: le lunghezze tirate ne sono multipli
function snapNear(w, x, y, wood) {
  if (!wood) { const t = turretNear(w, x, y); return t && { x: t.x, y: t.y, id: t.id }; }
  let best = null, bd = SNAP;
  for (const i of w.all("cinta")) {
    if (!i.ck || !i.alive || !cintaKind(i) || !mine(w, i)) continue; // (§9.359: solo i tuoi)
    const pts = i.ck === "t" ? [[i.x, i.y]] : isPaliz(i.object) ? [[i.ax, i.ay], [i.bx, i.by]] : [];
    for (const [px, py] of pts) {
      const d = dhypot(px - x, py - y);
      if (d < bd) { bd = d; best = { x: px, y: py, id: i.id }; }
    }
  }
  return best;
}

// un'istanza finta per le prove di collisione di una forma
function probe(polys, x, y) {
  return { id: -1, object: "cinta_slider", parents: [], alive: true, ui: false, fx: false, solid: false, x, y,
           mask_index: polyMaskName(polys.map((P) => P.map(([px, py]) => [px - x, py - y]))),
           sprite_index: null, image_xscale: 1, image_yscale: 1, image_angle: 0, image_index: 0 };
}

// [STUDIO.md §9.354, richiesta dell'autore: "un metodo tipo il fillet di
// AutoCAD: uno snap vicino al punto di arrivo che prolunga anche la parte
// che esiste gia' in modo che si chiuda il circuito"] Arrivando vicino
// (FILLET_SNAP) alla torretta in fondo a un muro aperto (un solo pezzo
// finito attaccato) che non sta su una delle 6 direzioni: fra le 6
// direzioni quella il cui raggio incontra il prolungamento di quel pezzo
// piu' vicino alla torretta (al piu' FILLET_MAX px a terra); li' l'angolo.
// - merge: il pezzo prolungato sta nel disegno (al piu' SEG_MAX): la
//   torretta in fondo si toglie e il prolungamento e' un cantiere che,
//   finito, si fonde col pezzo in uno solo (cinta.js mergeAt);
// - se no il prolungamento e' un tratto suo (almeno SEG_MIN), con la
//   torretta vecchia che resta in mezzo.
const FILLET_SNAP = 80, FILLET_MAX = 420;
// (le mura di chi costruisce: nella partita a due il secondo ha le p2_)
export function filletPlan(w, sx, sy, mx, my, startId) {
  let T = null, bd = FILLET_SNAP;
  for (const t of w.all("cinta")) {
    if (t.ck !== "t" || !cintaKind(t) || !mine(w, t) || t.id === startId || t.fondazione === 1) continue;
    const d = dhypot(t.x - mx, t.y - my);
    if (d < bd) { bd = d; T = t; }
  }
  if (!T) return null;
  const at = piecesAt(w, T.x, T.y);
  if (at.length !== 1 || at[0].ck !== "m" || at[0].fondazione === 1) return null;
  const P = at[0], atA = nodeKey(P.ax, P.ay) === nodeKey(T.x, T.y);
  const Q = atA ? [P.bx, P.by] : [P.ax, P.ay];
  const [ex, ey, plen] = gdir(Q[0], Q[1], T.x, T.y);
  const rx = T.x - sx, ry = (T.y - sy) * SQ3;
  let best = null;
  for (const d of DIRS) for (const s of [1, -1]) {
    const dx = d[0] * s, dy = d[1] * s, det = ex * dy - dx * ey;
    if (Math.abs(det) < 0.2) continue; // (quasi parallele)
    const u = (ex * ry - ey * rx) / det, v = (dx * ry - dy * rx) / det;
    if (u < SEG_MIN || v < 1 || v > FILLET_MAX) continue;
    if (!best || v < best.v) best = { u, v, dir: [dx, dy] };
  }
  if (!best) return null;
  const X = [T.x + ex * best.v, T.y + ey * best.v * K];
  const merge = plen + best.v <= SEG_MAX && !(T.npresidio > 0);
  if (!merge && best.v < SEG_MIN) return null;
  return { T, P, X, v: best.v, dir: best.dir, len: best.u, merge, face: P.mname.endsWith("_int") ? "int" : "est" };
}

// [§9.356] il fillet della palizzata: come quello della pietra (filletPlan),
// ma il capo aperto e' un nodo della palizzata con un solo pezzo (finito)
export function palizFilletPlan(w, sx, sy, mx, my) {
  let E = null, P = null, bd = FILLET_SNAP;
  for (const i of w.all("cinta")) {
    if (!isPaliz(i.object) || !i.alive || !mine(w, i) || i.fondazione === 1) continue;
    for (const e of [[i.ax, i.ay], [i.bx, i.by]]) {
      const d = dhypot(e[0] - mx, e[1] - my);
      if (d < bd && piecesAt(w, e[0], e[1]).length === 1 && !worldNet(w).turrets.has(nodeKey(e[0], e[1]))) { bd = d; E = e; P = i; }
    }
  }
  if (!E || nodeKey(E[0], E[1]) === nodeKey(sx, sy)) return null;
  const Q = nodeKey(P.ax, P.ay) === nodeKey(E[0], E[1]) ? [P.bx, P.by] : [P.ax, P.ay];
  const [ex, ey, plen] = gdir(Q[0], Q[1], E[0], E[1]);
  const rx = E[0] - sx, ry = (E[1] - sy) * SQ3;
  let best = null;
  for (const d of DIRS) for (const s of [1, -1]) {
    const dx = d[0] * s, dy = d[1] * s, det = ex * dy - dx * ey;
    if (Math.abs(det) < 0.2) continue;
    const u = (ex * ry - ey * rx) / det, v = (dx * ry - dy * rx) / det;
    if (u < PAL_MIN || v < 1 || v > FILLET_MAX) continue;
    if (!best || v < best.v) best = { u, v, dir: [dx, dy] };
  }
  if (!best) return null;
  const X = [E[0] + ex * best.v, E[1] + ey * best.v * K];
  const merge = plen + best.v <= SEG_MAX;
  if (!merge && best.v < PAL_MIN) return null;
  return { P, E, X, v: best.v, dir: best.dir, len: best.u, merge, wood: true };
}

// la palizzata: L (a terra) in n tratti lunghi un numero intero di pali
// (l'ultimo prende il resto se la fine e' agganciata)
function palizChain(sx, sy, dir, L, end) {
  const m = end ? L / PAL_S : Math.max(1, Math.round(L / PAL_S));
  const n = Math.max(1, Math.ceil(m * PAL_S / SEG_MAX - 1e-9));
  const chain = [[sx, sy]];
  const whole = Math.floor(m), base = Math.floor(whole / n), extra = whole - base * n;
  let s = 0;
  for (let k = 1; k <= n; k++) {
    s += (base + (k <= extra ? 1 : 0)) * PAL_S;
    if (k === n) s = end ? L : m * PAL_S;
    chain.push(k === n && end ? end : [sx + dir[0] * s, sy + dir[1] * s * K]);
  }
  return { chain, len: end ? L : m * PAL_S };
}

// La catena dal punto (sx, sy) verso il puntatore: [[x, y], ...] (nodi),
// valida o no, e perche'
function chainTo(w, sx, sy, mx, my, snapStartId, wood = false) {
  const vx = mx - sx, vy = (my - sy) * SQ3;
  let best = null, bp = 0;
  for (const d of DIRS) for (const s of [1, -1]) {
    const p = (vx * d[0] + vy * d[1]) * s;
    if (p > bp) { bp = p; best = [d[0] * s, d[1] * s]; }
  }
  if (!best) return null;
  let L = bp, end = null;
  // l'ultimo nodo su una torretta che c'e' (la palizzata: anche su un suo
  // nodo), se sta (quasi) su una delle direzioni
  const t = snapNear(w, mx, my, wood), smin = wood ? PAL_MIN : SEG_MIN;
  if (t && t.id !== snapStartId && nodeKey(t.x, t.y) !== nodeKey(sx, sy)) {
    const [ex, ey, el] = gdir(sx, sy, t.x, t.y);
    for (const d of DIRS) for (const s of [1, -1]) {
      if (Math.abs(ex * d[0] * s + ey * d[1] * s - 1) < 1e-3 && el >= smin) { best = [d[0] * s, d[1] * s]; L = el; end = [t.x, t.y]; }
    }
  }
  // (§9.354) se no, il fillet sul muro aperto vicino
  let fillet = null;
  if (!end) {
    fillet = wood ? palizFilletPlan(w, sx, sy, mx, my) : filletPlan(w, sx, sy, mx, my, snapStartId);
    if (fillet) { best = fillet.dir; L = fillet.len; end = fillet.X; }
  }
  if (wood) {
    const pc = palizChain(sx, sy, best, L, end);
    if (fillet && !fillet.merge) pc.chain.push(fillet.E);
    return { chain: pc.chain, len: pc.len, short: pc.len < PAL_MIN, fillet };
  }
  const n = Math.max(1, Math.ceil(L / SEG_MAX - 1e-9));
  const chain = [[sx, sy]];
  for (let k = 1; k <= n; k++) chain.push(k === n && end ? end : [sx + best[0] * L * k / n, sy + best[1] * L * k / n * K]);
  if (fillet && !fillet.merge) chain.push([fillet.T.x, fillet.T.y]); // (il prolungamento: un tratto in piu' fino alla torretta)
  return { chain, len: L, short: L < SEG_MIN, fillet };
}

// la catena si puo' costruire? i pezzi (senza le punte sotto le torrette) e
// le torrette nuove liberi da ostacoli, dentro la mappa; [§9.338] e fuori
// dall'acqua, dalle montagne e dai ponti su tutta la pianta (la prova degli
// ostacoli, place_free, il terreno lo guarda solo per unita' e fantasmi
// degli edifici: le mura passavano sopra montagne e fiumi). `blocked`: il
// terreno (cintaterra.js wallBlocked), fatto una volta da chi tira la linea;
// `ignore`: gli id che non contano (§9.354: la torretta e il pezzo del fillet)
export function chainFree(w, chain, blocked = null, ignore = null, wood = false) {
  const net = worldNet(w);
  if (wood) { // (§9.356: la palizzata, sottile e senza torrette; non contano i pezzi e le torrette ai suoi nodi)
    const ign = new Set(ignore || []);
    for (const [x, y] of chain) {
      for (const i of piecesAt(w, x, y)) ign.add(i.id);
      const tt = net.turrets.get(nodeKey(x, y));
      if (tt && tt.inst) ign.add(tt.inst.id);
    }
    if (chainOnTerrain(blocked || wallBlocked(w), chain, null, null, true)) return false;
    for (const [x, y] of chain) if (x < 0 || y < 0 || x > w.roomW || y > w.roomH) return false;
    for (let k = 0; k + 1 < chain.length; k++) {
      const [ax, ay] = chain[k], [bx, by] = chain[k + 1];
      const len = gdir(ax, ay, bx, by)[2], cut = Math.min(0.45, 4 / len);
      const pr = probe([footprint(ax, ay, bx, by, cut, 1 - cut, PALIZ_THICK)], (ax + bx) / 2, (ay + by) / 2);
      if (!w.placeFreeIgnoring(pr, pr.x, pr.y, ign)) return false;
    }
    return true;
  }
  const free = (pr, x, y) => (ignore ? w.placeFreeIgnoring(pr, x, y, ignore) : w.placeFree(pr, x, y));
  if (chainOnTerrain(blocked || wallBlocked(w), chain, net.turrets, nodeKey)) return false;
  for (let k = 0; k + 1 < chain.length; k++) {
    const [ax, ay] = chain[k], [bx, by] = chain[k + 1];
    const len = gdir(ax, ay, bx, by)[2], cut = Math.min(0.45, NODE_CUT / len);
    const P = footprint(ax, ay, bx, by, cut, 1 - cut);
    const pr = probe([P], (ax + bx) / 2, (ay + by) / 2);
    if (!free(pr, pr.x, pr.y)) return false;
  }
  for (const [x, y] of chain) {
    if (x < 0 || y < 0 || x > w.roomW || y > w.roomH) return false;
    if (net.turrets.has(nodeKey(x, y))) continue;
    const pr = probe([turretFoot(x, y)], x, y);
    if (!free(pr, x, y)) return false;
  }
  return true;
}

// i record (cintadraw.js) di una catena, per l'anteprima
function chainRecords(w, chain, faces, wood = false) {
  const net = worldNet(w), out = [];
  if (wood) { // (§9.356)
    for (let k = 0; k + 1 < chain.length; k++) {
      let [ax, ay] = chain[k], [bx, by] = chain[k + 1];
      if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay];
      out.push({ k: "m", ax, ay, bx, by, mname: palizName(ax, ay, bx, by), prog: 1, virtual: true, wood: true });
    }
    return out;
  }
  for (const [x, y] of chain) if (!net.turrets.has(nodeKey(x, y))) out.push({ k: "t", x, y, prog: 1, virtual: true });
  for (let k = 0; k + 1 < chain.length; k++) {
    let [ax, ay] = chain[k], [bx, by] = chain[k + 1];
    if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay];
    out.push({ k: "m", ax, ay, bx, by, mname: wallName(ax, ay, bx, by, faces[k]), prog: 1, virtual: true });
  }
  return out;
}

// il prolungamento del fillet (§9.354), dalla torretta tolta all'angolo
function extensionRecord(f) {
  let [ax, ay] = f.wood ? f.E : [f.T.x, f.T.y], [bx, by] = f.X;
  if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay];
  return { k: "m", ax, ay, bx, by, mname: f.P.mname, prog: 1, virtual: true, ...(f.wood ? { wood: true } : {}) };
}

// l'anteprima: la rete vera (senza i nascosti) piu' i record nuovi;
// si disegnano solo i nuovi
function previewItems(w, cam, virt, colour, hide = null) {
  const real = [...w.all("cinta")].filter((i) => i.ck && !(hide && hide.has(i.id))).map(asRecord);
  const side = w.mp && w.mp.local === 2 ? "blu" : "rosso"; // (§9.353: gli stendardi di chi costruisce)
  const net = buildNet([...real, ...virt.map((r) => ({ side, ...r }))]);
  const only = { recs: net.recs.filter((r) => r.virtual), turrets: new Map([...net.turrets].filter(([, t]) => t.virtual)) };
  const view = [cam.x - 50, cam.y - 50, cam.x + cam.w + 50, cam.y + cam.h + 50];
  return drawItems(only, w.assets, view, [], colour, 0.55);
}

// ([§9.346] cost null: senza la riga del costo, per il segnaposto della palizzata)
function costPanel(w, dr, title, desc, cost, ico, sc = "") {
  const H = w.cam.cssH;
  const ex = dr.panelExtra(430, title, desc, sc);
  dr.tooltipBegin(w);
  dr.setAlpha(0.69);
  dr.roundrectColourExt(20, H - 150, 430 + ex, H - 20, 60, 60, WHITE, WHITE, false);
  dr.setAlpha(0.7);
  dr.setColour(BLACK);
  dr.setHalign("left");
  dr.setValign("middle");
  dr.text(40, H - 120, title);
  dr.setFont("overdue");
  dr.text(40, H - 90, desc);
  dr.setFont("GUI_1");
  if (cost !== null) dr.text(40, H - 50, String(cost));
  if (sc) { dr.setHalign("right"); dr.text(410 + ex, H - 120, sc); }
  dr.setAlpha(1);
  if (cost !== null) dr.sprite(ico, 0, 95, H - 50);
  dr.tooltipEnd(w);
}

// ------------------------------------------------------ la linea tirata

export function cintaPlacer() {
  const stop = (i, w) => {
    w.g.sele = 0;
    for (const c of w.all("mura_clicker")) c.active = 0;
    w.destroy(i);
  };
  const confirm = (i, w) => {
    const plan = i.plan;
    if (!plan || plan.short) return false;
    if (!i.free) { audio.ui("errore"); return false; }
    const res = i.wood ? "wood" : "stone"; // (§9.356: la palizzata costa legno)
    if (w.g[res] < i.cost) { w.create(res + "_blink", 0, 0); audio.ui("risorse"); return false; }
    const faces = i.faces, f = plan.fillet;
    if (i.wood) {
      w.act("cinta", { chain: plan.chain, wood: 1, ids: i.armed || [], mx: w.mouse.x, my: w.mouse.y,
                       ...(f && f.merge ? { fillet: { p: f.P.id, x: f.X[0], y: f.X[1] } } : {}) });
    } else
    w.act("cinta", { chain: plan.chain, faces, ids: i.armed || [], mx: w.mouse.x, my: w.mouse.y,
                     ...(f && f.merge ? { fillet: { t: f.T.id, p: f.P.id, x: f.X[0], y: f.X[1] } } : {}) });
    i.armed = [];
    if (w.input && w.input.down.has(16)) { // Maiusc: si continua dall'ultimo nodo
      const e = plan.chain[plan.chain.length - 1];
      i.sx = e[0]; i.sy = e[1]; i.snapId = null; i.dragging = false; i.plan = null;
      return true;
    }
    stop(i, w);
    return true;
  };
  return {
    create(i, w) {
      i.sx = null; i.sy = null; i.dragging = false; i.plan = null; i.cost = 0; i.free = true; i.faces = [];
      w.cintaPreview = (cam) => {
        if (!i.alive) { w.cintaPreview = null; return []; }
        if (!i.plan || i.plan.short) {
          if (i.wood) return []; // (§9.356: la palizzata non ha torrette da mostrare)
          const x = i.sx ?? w.mouse.x, y = i.sy ?? w.mouse.y;
          if (turretNear(w, x, y) && i.sx === null) return [];
          return previewItems(w, cam, [{ k: "t", x, y, prog: 1, virtual: true }], WHITE);
        }
        const f = i.plan.fillet, virt = chainRecords(w, i.plan.chain, i.faces, i.wood);
        if (f && f.merge) virt.push(extensionRecord(f)); // (§9.354: il prolungamento, senza la torretta in fondo)
        const ok = i.free && w.g[i.wood ? "wood" : "stone"] >= i.cost;
        return previewItems(w, cam, virt, ok ? WHITE : RED, f && f.merge && !f.wood ? new Set([f.T.id]) : null);
      };
    },
    destroy(i, w) { if (w.cintaPreview) w.cintaPreview = null; if (i.hid) w.cintaHide = null; },
    step(i, w) {
      w.g.sele = 1;
      if (i.hid) { w.cintaHide = null; i.hid = false; } // (§9.354: la torretta che il fillet toglie, nascosta solo mentre si vede)
      w.g.multi = 0; // (niente rettangolo di selezione mentre si tira il muro)
      const inp = w.input;
      if (inp && inp.mousePressed[1]) { stop(i, w); w.mouseClear && w.mouseClear(1); return; }
      if (i.sx === null) { i.plan = null; return; }
      i.plan = chainTo(w, i.sx, i.sy, w.mouse.x, w.mouse.y, i.snapId, !!i.wood);
      if (!i.plan || i.plan.short) { i.cost = 0; return; }
      const ch = i.plan.chain;
      if (i.wood) { // (§9.356: la palizzata: niente facce, legno, i pezzi e le torrette ai nodi non contano)
        const f = i.plan.fillet;
        i.cost = chainCost(w, ch, true) + (f && f.merge ? palizCost(f.v) : 0);
        if (!i.blocked) i.blocked = wallBlocked(w);
        const ign = f && f.merge ? new Set([f.P.id]) : null;
        i.free = chainFree(w, ch, i.blocked, ign, true) && (!ign || chainFree(w, [f.E, f.X], i.blocked, ign, true));
        return;
      }
      i.faces = ch.slice(1).map((b, k) => faceFor(w, ch[k][0], ch[k][1], b[0], b[1]));
      if (i.flip) i.faces = i.faces.map((f) => (f === "est" ? "int" : "est")); // (§9.342: F, l'altra faccia)
      const f = i.plan.fillet;
      if (f && !f.merge) i.faces[i.faces.length - 1] = f.face; // (§9.354: il prolungamento con la faccia del muro che c'e')
      i.cost = chainCost(w, ch) + (f && f.merge ? pieceCost(f.v) : 0);
      if (!i.blocked) i.blocked = wallBlocked(w); // (§9.338: il terreno, una volta)
      // (§9.354: col prolungamento la torretta in fondo se ne va e il pezzo si allunga: non contano)
      const ign = f && f.merge ? new Set([f.T.id, f.P.id]) : null;
      if (ign) { w.cintaHide = new Set([f.T.id]); i.hid = true; }
      i.free = chainFree(w, ch, i.blocked, ign) && (!ign || chainFree(w, [[f.T.x, f.T.y], f.X], i.blocked, ign));
    },
    globalLeftPressed(i, w) {
      if (i.sx === null) {
        const t = snapNear(w, w.mouse.x, w.mouse.y, !!i.wood);
        i.sx = t ? t.x : w.mouse.x; i.sy = t ? t.y : w.mouse.y; i.snapId = t ? t.id : null;
        i.dragging = true;
        return;
      }
      if (!i.dragging) confirm(i, w);
    },
    globalLeftReleased(i, w) {
      if (!i.dragging) return;
      i.dragging = false;
      if (i.plan && !i.plan.short) confirm(i, w);
    },
    keyboard27(i, w) { stop(i, w); },
    // [§9.342, richiesta dell'autore: "anche li' sarebbe figo mettere un
    // tasto per far vedere la faccia opposta sul muro che si sta piazzando"]
    // F: le facce del muro che si tira passano all'altra (est <-> int); resta
    // cosi' finche' non si ripreme (anche continuando col Maiusc)
    // (solo mentre si tira: prima F e' il tasto della stalla, buildings.js)
    keyPress70(i) { if (i.sx !== null && !i.wood) i.flip = !i.flip; },
    drawGUI(i, w, dr) {
      if (i.wood) { // (§9.356)
        const desc = i.plan && !i.plan.short ? tr("Release to build. Hold Shift to continue from the last corner.")
          : tr("Press where the palisade starts and drag.");
        costPanel(w, dr, tr("Palisade"), desc, i.plan && !i.plan.short ? i.cost : palizCost(PAL_MIN), "ico_wood");
        return;
      }
      const title = tr("Wall");
      const desc = i.plan && !i.plan.short ? tr("Release to build. Hold Shift to continue from the last turret.")
        : tr("Press where the wall starts and drag: a turret at every corner.");
      costPanel(w, dr, title, desc, i.plan && !i.plan.short ? i.cost : TURRET_COST, "ico_stone", i.sx !== null ? tr("F: other face") : ""); // (§9.342)
    },
  };
}

// -------------------------------------------- la porta e la torretta

// il pezzo (finito, del giocatore) col suo asse piu' vicino al puntatore
// ([§9.360] per la porta anche i pezzi di palizzata: la porta di legno)
function pieceNear(w, mx, my, onlyId, wood = true) {
  let best = null, bd = 90, bt = 0;
  for (const i of [...w.all("cinta_muro"), ...(wood ? w.all("cinta_paliz") : [])]) {
    if (onlyId !== null && onlyId !== undefined && i.id !== onlyId) continue;
    const vx = i.bx - i.ax, vy = i.by - i.ay, l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((mx - i.ax) * vx + (my - i.ay) * vy) / l2));
    const d = dhypot(mx - (i.ax + vx * t), my - (i.ay + vy * t));
    if (d < bd || (onlyId !== null && onlyId !== undefined)) { bd = d; best = i; bt = t; }
  }
  return best ? { i: best, t: bt } : null;
}

export function cintaSlider() {
  return {
    create(i, w) {
      w.cintaPreview = (cam) => {
        if (!i.alive) { w.cintaPreview = null; return []; }
        const s = i.sel;
        if (!s || !s.plan) return [];
        const p = s.i, plan = s.plan, virt = [], wood = isPaliz(p.object);
        const nm = (a, b) => (wood ? palizName(a[0], a[1], b[0], b[1]) : p.mname);
        const piece = (A, B) => { const [a, b] = A[1] >= B[1] ? [A, B] : [B, A]; return { k: "m", ax: a[0], ay: a[1], bx: b[0], by: b[1], mname: nm(a, b), prog: 1, virtual: true, ...(wood ? { wood: true } : {}) }; };
        if (i.mode === "torretta") {
          virt.push({ k: "t", x: plan.node[0], y: plan.node[1], prog: 1, virtual: true });
          virt.push(piece([p.ax, p.ay], plan.node), piece(plan.node, [p.bx, p.by]));
        } else {
          if (plan.left) virt.push(piece([p.ax, p.ay], plan.a));
          const [a, b] = plan.a[1] >= plan.b[1] ? [plan.a, plan.b] : [plan.b, plan.a];
          virt.push({ k: "g", ax: a[0], ay: a[1], bx: b[0], by: b[1], mname: nm(a, b), frame: 0, prog: 1, virtual: true, ...(wood ? { wood: true } : {}) });
          if (plan.right) virt.push(piece(plan.b, [p.bx, p.by]));
        }
        const pay = i.mode === "porta" ? (wood ? w.g.wood >= PAL_GATE_COST : w.g.gold >= GATE_COST) : w.g.stone >= TURRET_COST;
        return previewItems(w, cam, virt, pay ? WHITE : RED, new Set([p.id]));
      };
      w.cintaHide = new Set();
    },
    destroy(i, w) { w.cintaPreview = null; w.cintaHide = null; },
    step(i, w) {
      w.g.sele = 1;
      const inp = w.input;
      if (inp && inp.mousePressed[1]) { w.g.sele = 0; w.destroy(i); return; }
      const near = pieceNear(w, w.mouse.x, w.mouse.y, i.only, i.mode === "porta");
      if (!near) { i.sel = null; w.cintaHide = new Set(); return; }
      const plan = splitPlan(near.i, i.mode, near.t, worldNet(w));
      i.sel = { i: near.i, t: near.t, plan };
      w.cintaHide = plan ? new Set([near.i.id]) : new Set();
    },
    globalLeftPressed(i, w) {
      const s = i.sel;
      if (!s || !s.plan) return;
      const wood = isPaliz(s.i.object); // (§9.360: la porta di legno costa legno)
      if (i.mode === "porta" && wood && w.g.wood < PAL_GATE_COST) { w.create("wood_blink", 0, 0); audio.ui("risorse"); return; }
      if (i.mode === "porta" && !wood && w.g.gold < GATE_COST) { w.create("gold_blink", 0, 0); audio.ui("risorse"); return; }
      if (i.mode === "torretta" && w.g.stone < TURRET_COST) { w.create("stone_blink", 0, 0); audio.ui("risorse"); return; }
      w.act(i.mode === "porta" ? "cinta_porta" : "cinta_torretta", { id: s.i.id, t: s.t, ids: i.armed || [], mx: w.mouse.x, my: w.mouse.y });
      w.g.sele = 0;
      w.g.multi = 0;
      w.destroy(i);
    },
    keyboard27(i, w) { w.g.sele = 0; w.destroy(i); },
    drawGUI(i, w, dr) {
      const gate = i.mode === "porta", wood = gate && i.sel && isPaliz(i.sel.i.object); // (§9.360: sulla palizzata, quella di legno)
      costPanel(w, dr, tr(wood ? "Wooden gate" : gate ? "Gate" : "Turret"),
                tr(gate ? "Slide the gate along the wall and click to place it." : "Slide the turret along the wall and click to place it."),
                wood ? PAL_GATE_COST : gate ? GATE_COST : TURRET_COST, wood ? "ico_wood" : gate ? "ico_gold" : "ico_stone");
    },
  };
}

// il pulsante della porta fra quelli di costruzione (con i civili
// selezionati, accanto agli altri): la porta scorre sul pezzo piu' vicino
export const GATE_BX = 800, GATE_BY = 50;
export function cintaGateClicker() {
  const go = (w) => {
    for (const c of w.all("cinta_slider")) w.destroy(c);
    for (const p of w.all("clicker_parent")) w.destroy(p);
    // (§9.353: la porta e' un cantiere: i civili selezionati la costruiscono)
    const ids = [...w.all("ally_omino")].filter((o) => o.selected === 1).map((o) => o.id);
    w.create("cinta_slider", w.mouse.x, w.mouse.y, { init: (s) => { s.mode = "porta"; s.only = null; s.armed = ids; } });
  };
  return {
    create(i) { i.hover = 0; },
    step(i, w) {
      const g = w.g, c = w.cam;
      w.setPos(i, c.x + GATE_BX * g.scaleview, c.y + GATE_BY * g.scaleview);
      i.depth = -i.y - 999;
      if (g.sel === 0 || g.milsel !== 0) { w.destroy(i); return; }
      i.image_xscale = g.scaleview;
      i.image_yscale = g.scaleview;
    },
    mouseEnter(i, w) { i.hover = 1; w.g.sele = 2; },
    mouseLeave(i, w) { i.hover = 0; w.g.sele = 0; },
    destroy(i, w) { if (i.hover === 1) w.g.sele = 0; },
    leftReleased(i, w) { go(w); },
    // Y: dopo Q W E R T della prima fila di pulsanti di costruzione
    keyPress89(i, w) { go(w); },
    drawGUITop(i, w, dr) {
      dr.setAlpha(i.hover === 1 ? 0.99 : 0.69);
      dr.circleColour(GATE_BX, GATE_BY, 30, WHITE, WHITE, false);
      dr.setAlpha(1);
      dr.spriteExt("ico_gate", 0, GATE_BX, GATE_BY, 0.5, 0.5, 0, WHITE, 1);
      if (i.hover === 1) costPanel(w, dr, tr("Gate"), tr("Slide the gate along a wall and click to place it."), GATE_COST, "ico_gold", tr("Shortcut: {key}", { key: "Y" }));
    },
  };
}

// [§9.346, richiesta dell'autore: "inserisci gia' il placeholder del
// pulsante palizzata in partita"] il pulsante della palizzata di legno,
// sotto quello della porta (la seconda fila torna di sei; [§9.357] tasto H:
// i suggerimenti passano a P, manager.js).
// [STUDIO.md §9.356] ora costruisce: la stessa linea tirata delle mura
// (mura_placer, in modo legno), coi civili selezionati costruttori;
// attenuato se manca il legno per il tratto piu' corto
export const PAL_BX = 800, PAL_BY = 120;
export function palizzataClicker() {
  const go = (w) => {
    const cost = palizCost(PAL_MIN);
    if (w.g.wood < cost) { w.create("wood_blink", 0, 0); audio.ui("risorse"); return; }
    for (const c of w.all("cinta_slider")) w.destroy(c);
    for (const p of w.all("clicker_parent")) w.destroy(p);
    for (const p of w.all("mura_placer")) w.destroy(p);
    const ids = [...w.all("ally_omino")].filter((o) => o.selected === 1).map((o) => o.id);
    w.create("mura_placer", w.mouse.x, w.mouse.y, { init: (s) => { s.wood = 1; s.armed = ids; } });
  };
  return {
    create(i) { i.hover = 0; },
    step(i, w) {
      const g = w.g, c = w.cam;
      w.setPos(i, c.x + PAL_BX * g.scaleview, c.y + PAL_BY * g.scaleview);
      i.depth = -i.y - 999;
      if (g.sel === 0 || g.milsel !== 0) { w.destroy(i); return; }
      i.image_xscale = g.scaleview;
      i.image_yscale = g.scaleview;
    },
    mouseEnter(i, w) { i.hover = 1; w.g.sele = 2; },
    mouseLeave(i, w) { i.hover = 0; w.g.sele = 0; },
    destroy(i, w) { if (i.hover === 1) w.g.sele = 0; },
    leftReleased(i, w) { go(w); },
    keyPress72(i, w) { go(w); }, // H (§9.357)
    drawGUITop(i, w, dr) {
      const k = w.g.wood >= palizCost(PAL_MIN) ? 1 : POOR_ALPHA;
      dr.setAlpha((i.hover === 1 ? 0.99 : 0.69) * k);
      dr.circleColour(PAL_BX, PAL_BY, 30, WHITE, WHITE, false);
      dr.setAlpha(1);
      dr.spriteExt("ico_palizzata", 0, PAL_BX, PAL_BY, 0.5, 0.5, 0, WHITE, k);
      const placing = [...w.all("mura_placer")].some((p) => p.wood && p.sx !== null && p.sx !== undefined);
      if (i.hover === 1 && !placing) costPanel(w, dr, tr("Palisade"), tr("Wooden wall: cheaper and quicker to build, but weaker, and it burns."),
                                   palizCost(PAL_MIN) + "+", "ico_wood", tr("Shortcut: {key}", { key: "H" }));
    },
  };
}
