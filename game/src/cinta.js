// [STUDIO.md §9.337, richiesta dell'autore] Le mura nuove (inclinate):
// pezzi di muro (cinta_muro), torrette (cinta_torre, presidiabili da un
// arciere) e porte (cinta_porta, la saracinesca animata), i loro cantieri
// (*_fond) e quelli nemici (enemy_cinta_*). Il disegno e la geometria in
// cintadraw.js; la costruzione (la linea tirata, la porta e la torretta che
// scorrono sul tratto) in cintaplace.js.
//
// Ogni istanza tiene la sua forma: la torretta il nodo (x, y), il pezzo e
// la porta gli estremi dell'asse (ax, ay in basso sullo schermo, bx, by in
// alto) e il disegno (mname: "p8_est", ...). Chi si tocca lo dice la
// posizione (gli estremi coincidono coi nodi): niente riferimenti fra
// istanze, cosi' un cantiere che diventa muro, un pezzo distrutto o un
// caricamento non lasciano legami da rifare. Le maschere sono poligoni fatti
// al volo dalla forma (polymask.js), scritti nel nome della maschera.
//
// Le mura vecchie (mura_ori, mura_vert, porte: walls.js) restano com'erano
// nelle mappe: l'autore le sostituisce con l'editor.
import { tr } from "./i18n.js";
import { panel, lifeBar, repairEnd, sendRepair, armBuilders, fondMouse, fondLifeBar } from "./buildings.js";
import { revealBuilding, enemyBarAndPanel } from "./enemybuild.js";
import { audio } from "./audio.js";
import { garrisonCreate, garrisonShoot, garrisonAI, ENEMY_GARRISON } from "./enemygarrison.js";
import { dhypot } from "./dmath.js";
import { polyMaskName } from "./polymask.js";
import { CINTA_GEO as G } from "./cintageo.js";
import { SQ3, K, T, HALF, gdir, gnorm, footprint, turretFoot, overExtruded, asRecord, buildNet, drawItems, shadowItems,
         drawClipped, turretOffset, wallName as wallNameOf, nodeKey, turretLook, pieceLook, isPaliz, PALIZ_THICK } from "./cintadraw.js";
import { fireLineStep, fireStop, burnTick } from "./effects.js"; // §9.356: la palizzata brucia
import { packColor } from "./gl.js";
import { lostBuilding } from "./economy.js"; // §9.355: le mura nemiche perse, da rifare
import { PALIZ_GEO as PG } from "./palizgeo.js"; // §9.360: la porta di legno

const WHITE = 0xffffff, BLACK = 0, GREEN = 0x008000;
export const SEG_MAX = 640;     // il tratto piu' lungo, da nodo a nodo (px a terra; il disegno e' lungo ~700)
export const SEG_MIN = 110;     // il piu' corto
export const PIECE_MIN = 40;    // il pezzo piu' corto accanto a una porta (piu' corto: la porta va alla torretta)
export const COST_PER_PX = 0.1; // pietra per px a terra
export const TURRET_COST = 20;  // pietra per torretta
export const GATE_COST = 100;   // oro per porta
const PILLAR = 0.27;            // ogni pilastro della porta: questa parte della lunghezza
// [STUDIO.md §9.356, decisioni dell'autore] la palizzata di legno: meno cara
// e piu' veloce da costruire della pietra, ma piu' debole; brucia, ogni pezzo
// per conto suo (il fuoco non passa al pezzo accanto); niente torrette
export const PAL_COST_PER_PX = 0.05; // legno per px a terra
const PAL_LIFE = (len) => Math.round(200 + len * 0.4);     // (pietra: 500 + len)
const PAL_SLIFE = (len) => Math.round(60 + len * 0.35);    // il cantiere (pietra: 150 + 0,9 len)
const PAL_BURN = 10;            // un punto di vita ogni 10 passi, finche' brucia (la casa: 70)
export const palizCost = (len) => Math.ceil(len * PAL_COST_PER_PX);
export const PAL_MIN = 60; // il tratto di palizzata piu' corto (px a terra; ~5 pali)
// [STUDIO.md §9.360] la porta di legno (cinta_paliz_porta) nella
// palizzata: come quella di pietra (il pannello sale per chi passa), di
// legno: si paga e si ripara col legno, brucia, piu' debole e piu' veloce da
// fare. Lunga PG.GATE_LEN fra i centri dei pilastri.
export const PAL_GATE_COST = 60;   // legno (la porta di pietra: 100 d'oro)
const PAL_GATE_LIFE = 400;         // (pietra: 900)
const PAL_GATE_SLIFE = 150;        // il cantiere (pietra: 350)
const PAL_PIECE_MIN = 45;          // il pezzo di palizzata piu' corto accanto alla porta (~2 pali fuori dal pilastro)
export const isWoodGate = (o) => !!o && o.includes("cinta_paliz_porta");
// il nome del disegno di un pezzo di palizzata: solo la direzione (p8, m30...)
export const palizName = (ax, ay, bx, by) => wallNameOf(ax, ay, bx, by, "est").split("_")[0];

// i nomi degli oggetti per tipo (k: t torretta, m pezzo, g porta)
export const KIND_OF = {
  cinta_torre: "t", cinta_torre_fond: "t", enemy_cinta_torre: "t", enemy_cinta_torre_fond: "t",
  cinta_muro: "m", cinta_muro_fond: "m", enemy_cinta_muro: "m", enemy_cinta_muro_fond: "m",
  cinta_porta: "g", cinta_porta_fond: "g", enemy_cinta_porta: "g", enemy_cinta_porta_fond: "g",
  cinta_paliz: "m", cinta_paliz_fond: "m", enemy_cinta_paliz: "m", enemy_cinta_paliz_fond: "m", // §9.356
  cinta_paliz_porta: "g", cinta_paliz_porta_fond: "g", enemy_cinta_paliz_porta: "g", enemy_cinta_paliz_porta_fond: "g", // §9.360
};
const kindOf = (i) => KIND_OF[i.object] || KIND_OF[i.object.replace(/^p2_/, "")];
export const pieceCost = (len) => Math.ceil(len * COST_PER_PX);

// ------------------------------------------------------------ la forma

export const pieceLen = (i) => gdir(i.ax, i.ay, i.bx, i.by)[2];
// i pezzi e le porte (anche in costruzione) con un estremo nel nodo (x, y)
export function piecesAt(w, x, y) {
  const k = nodeKey(x, y), out = [];
  for (const i of w.all("cinta")) if (i.ck && i.ck !== "t" && i.alive && (nodeKey(i.ax, i.ay) === k || nodeKey(i.bx, i.by) === k)) out.push(i);
  return out;
}

// la maschera di un'istanza (poligoni in px dall'origine), dalla sua forma
function maskOfShape(i, k, part = "all") {
  let polys;
  if (k === "t") polys = [turretFoot(0, 0)];
  else {
    const wg = isWoodGate(i.object); // (§9.360: la porta di legno, spessa quanto i pilastri)
    const th = wg ? 2 * PG.GATE_RP : isPaliz(i.object) ? PALIZ_THICK : T; // (§9.356: la palizzata e' sottile)
    const P = (a, b) => footprint(i.ax - i.x, i.ay - i.y, i.bx - i.x, i.by - i.y, a, b, th);
    const pil = wg ? Math.min(0.3, (PG.GATE_RP + 4) / (pieceLen(i) || 1)) : PILLAR;
    polys = k === "m" || part === "all" ? [P(0, 1)] : [P(0, pil), P(1 - pil, 1)];
  }
  return polyMaskName(polys);
}

// prima del Create (init): il tipo, l'origine nel mezzo dell'asse, la maschera
export function shapeInit(i) {
  const k = kindOf(i);
  i.ck = k;
  if (k !== "t") { i.x = (i.ax + i.bx) / 2; i.y = (i.ay + i.by) / 2; }
  i.mask_index = maskOfShape(i, k, "pillars");
  i.sprite_index = null;
  i.depth = -i.y;
}

const bump = (w) => { w.cintaVer = (w.cintaVer | 0) + 1; };

// la rete (cintadraw.js buildNet) di tutte le mura nuove, rifatta quando
// cambiano (istanze, costruzione per gradi, fotogrammi delle porte)
const NETS = new WeakMap();
function cintaList(w) {
  return [...w.all("cinta")].filter((i) => i.ck);
}
export function worldNet(w) {
  const list = cintaList(w);
  let sig = (w.cintaVer | 0) + ":" + list.length;
  for (const i of list) sig += ":" + i.id + (i.fondazione === 1 ? "/" + Math.round(i.life * 50 / i.slife) : "") + (i.ck === "g" ? "/" + Math.round(i.frame || 0) : "");
  const c = NETS.get(w);
  if (c && c.sig === sig) return c.net;
  const net = buildNet(list.map(asRecord));
  NETS.set(w, { sig, net });
  return net;
}

// ------------------------------------------------- disegno nel mondo

// (per le prove, §9.353) gli sprite con cui si disegna un'istanza
export function instLook(w, i) {
  const net = worldNet(w);
  for (const t of net.turrets.values()) if (t.inst === i) return turretLook(t, w.assets);
  const r = net.recs.find((q) => q.inst === i);
  return r && r.geo ? pieceLook(r, w.assets) : null;
}

// world.drawExtras: le strisce delle mura fra le istanze
export function cintaDrawExtras(w) {
  return (cam) => {
    if (!w.number("cinta")) return extraPreview(w, cam, []);
    const view = [cam.x - 50, cam.y - 50, cam.x + cam.w + 50, cam.y + cam.h + 50];
    let items = drawItems(worldNet(w), w.assets, view);
    const hide = w.cintaHide; // il pezzo che la porta o la torretta che scorre sta dividendo (cintaplace.js)
    if (hide && hide.size) items = items.filter((it) => !(it.inst && hide.has(it.inst.id)));
    return extraPreview(w, cam, items);
  };
}
// l'anteprima della costruzione (cintaplace.js) mette qui i suoi pezzi
function extraPreview(w, cam, out) {
  if (w.cintaPreview) for (const it of w.cintaPreview(cam)) out.push(it);
  return out;
}

// Lo strato delle ombre (app.js, fra il suolo e gli oggetti): ogni ombra
// col massimo (le sovrapposte non si sommano), poi tutto lo strato a meta'
// opacita' (alpha 127 dei render dell'autore)
let shadowTarget = null;
// more(view, out): [§9.363] altre ombre nello stesso strato (crumble.js)
export function drawCintaShadows(r, w, cam, more = null) {
  if (!w.number("cinta") && !more) return;
  drawShadowsOf(r, worldNet(w), w.assets, cam, (i) => w.shown(i), more);
}
// (anche l'editor, editcinta.js: la rete delle mura della mappa)
export function drawShadowsOf(r, net, assets, cam, shown = null, more = null) {
  const view = [cam.x - 300, cam.y - 300, cam.x + cam.w + 300, cam.y + cam.h + 300];
  const items = shadowItems(net, assets, view);
  if (more) more(view, items);
  if (!items.length) return;
  const ps = r.pixelScale() / 2;
  const W = Math.max(1, Math.round(cam.w * ps)), H = Math.max(1, Math.round(cam.h * ps));
  if (!shadowTarget || shadowTarget.gen !== r.generation || shadowTarget.t.width !== W || shadowTarget.t.height !== H) {
    if (shadowTarget && shadowTarget.gen === r.generation) r.deleteTarget(shadowTarget.t);
    shadowTarget = { gen: r.generation, t: r.createTarget(W, H) };
  }
  const t = shadowTarget.t;
  r.beginTarget(t, cam.x, cam.y, cam.w, cam.h, [0, 0, 0], 0);
  r.setBlend("max");
  for (const it of items) if (!it.inst || !shown || shown(it.inst)) it.fn(r);
  r.endTarget();
  r.setBlend("normal");
  r.quad(t, cam.x, cam.y, cam.x + cam.w, cam.y, cam.x + cam.w, cam.y + cam.h, cam.x, cam.y + cam.h,
         0, t.height, t.width, 0, packColor(WHITE, 127 / 255));
}

// [§9.363] un pezzo, una torretta o una porta che crolla (crumble.js): una rete
// col solo suo record (la geometria di adesso, coi vicini), la pianta e
// l'altezza del disegno
export function crumbleShape(w, i) {
  const net = worldNet(w), wood = isPaliz(i.object), gate = i.ck === "g";
  if (i.ck === "t") {
    const t = [...net.turrets.values()].find((q) => q.inst === i);
    return t && { net: { turrets: new Map([[0, t]]), recs: [] }, foot: turretFoot(t.cx, t.cy), H: 165 };
  }
  const rec = net.recs.find((q) => q.inst === i);
  if (!rec || !rec.geo) return null;
  const th = isWoodGate(i.object) ? 2 * PG.GATE_RP : wood ? PALIZ_THICK : T;
  return { net: { turrets: new Map(), recs: [rec] }, foot: footprint(i.ax, i.ay, i.bx, i.by, 0, 1, th), H: gate ? (wood ? 150 : 190) : wood ? 90 : 120 };
}

// il puntatore sul disegno (non solo sulla pianta): la pianta alzata
function pointOver(i, w, mx, my) {
  if (i.ck === "t") return overExtruded(turretFoot(i.x, i.y), mx, my, 165);
  if (isWoodGate(i.object)) return overExtruded(footprint(i.ax, i.ay, i.bx, i.by, 0, 1, 2 * PG.GATE_RP), mx, my, 130); // §9.360
  if (isPaliz(i.object)) return overExtruded(footprint(i.ax, i.ay, i.bx, i.by, 0, 1, PALIZ_THICK), mx, my, 90);
  return overExtruded(footprint(i.ax, i.ay, i.bx, i.by), mx, my, i.ck === "g" ? 130 : 100);
}

// la barra della vita sopra il disegno
const barY = (i) => (i.ck === "t" ? i.y - 197 : Math.min(i.ay, i.by) - (isWoodGate(i.object) ? 140 : isPaliz(i.object) ? 105 : 115));
// (§9.364: verde come gli altri edifici del giocatore; senza colore era nera)
function bar(dr, i, col = GREEN) { dr.lifeBar(i.x - 25, barY(i), i.life / i.slife, col); }

// ------------------------------------------------------------ pulsanti

// con un pezzo di muro selezionato: la porta (Q) e la torretta (W) sul
// tratto, ai posti dei primi due pulsanti di produzione (Q, W)
const BTN = [{ key: "porta", x: 450, y: 50, ico: "ico_gate", k: 81 }, { key: "torretta", x: 520, y: 50, ico: "ico_torre", k: 87 }];
function btnHover(i, w, list = BTN) {
  const inp = w.input;
  if (i.selected !== 1 || !inp || !inp.inside) return null;
  for (const b of list) if (dhypot(inp.x - b.x, inp.y - b.y) < 30) return b;
  return null;
}
function startSlide(w, i, kind) {
  for (const c of w.all("cinta_slider")) w.destroy(c);
  w.create("cinta_slider", i.x, i.y, { init: (s) => { s.mode = kind; s.only = i.id; } });
}

// ------------------------------------------------------ pezzi e torri

// I pezzi passano sotto le torrette e toccano le porte: liberando le celle
// di un'istanza (markInstance 1) si liberavano anche quelle dei vicini che
// ci stanno sopra. Dopo, le celle dei vicini si rimettono.
export function remarkNeighbours(i, w, p) {
  const bb = w.bbox(i);
  if (!bb) return;
  for (const o of cintaList(w)) {
    if (o === i || !o.alive) continue;
    const ob = w.bbox(o);
    if (!ob || ob[2] < bb[0] || ob[0] > bb[2] || ob[3] < bb[1] || ob[1] > bb[3]) continue;
    if (o.ck !== "g") { p.markInstance(o, 1000); continue; }
    const pre = o.mask_index;
    // (chiusa: la porta nemica o del blu, e il cantiere della porta, §9.353)
    const closed = o.object.startsWith("enemy_") || o.object.startsWith("p2_") || o.fondazione === 1;
    if (closed) { o.mask_index = maskOfShape(o, "g", "all"); w.moved(o); }
    p.markInstance(o, 1000);
    if (closed) { o.mask_index = pre; w.moved(o); }
  }
}
export function unmark(i, w, p) {
  p.markInstance(i, 1);
  remarkNeighbours(i, w, p);
}

function common(p, ico) {
  return {
    destroy(i, w) {
      unmark(i, w, p);
      bump(w);
      if (i.btnSele) { w.g.sele = 0; i.btnSele = false; }
    },
    draw() { /* le strisce: cintaDrawExtras */ },
    pointOver,
    drawEnd(i, w, dr) { if (i.selected === 1 || i.hover === 1 || i.hit === 1) bar(dr, i); },
    drawGUI(i, w, dr) { if (i.selected === 1) panel(dr, i, ico); },
    globalLeftPressed(i) { i.selected = 0; },
    leftReleased(i, w) { if (w.number("clicchero") === 0 && w.g.sel === 0) i.selected = 1; },
    rightReleased(i, w) { if (i.life < i.slife) sendRepair(i, w); },
    keyPress46(i) { if (i.selected === 1) i.life = 0; },
  };
}

// il pezzo finito (cinta_muro): vita secondo la lunghezza
export function cintaMuro(p) {
  const base = common(p, "ico_mura");
  return {
    ...base,
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      i.mask_index = maskOfShape(i, "m");
      w.moved(i);
      p.markInstance(i, 1000);
      const life = Math.round(500 + pieceLen(i));
      // (un pezzo nato dividendone un altro: la stessa parte di vita, lifeFrac)
      const now = i.lifeFrac !== undefined ? Math.max(1, Math.round(i.lifeFrac * life)) : i.life || life;
      delete i.lifeFrac;
      Object.assign(i, { life: now, slife: life, selected: 0, hover: 0, arm: 1, fondazione: 0, legno: 0, pietra: 1, hit: 0 });
      bump(w);
    },
    alarm0(i) { i.arm = 1; },
    step(i, w) {
      if (i.life <= 0) { w.destroy(i); return; }
      repairEnd(i, w);
      const h = btnHover(i, w);
      if (h) { w.g.sele = 1; i.btnSele = true; } else if (i.btnSele) { w.g.sele = 0; i.btnSele = false; }
      if (h && w.input.mouseReleased[0]) { startSlide(w, i, h.key); w.mouseClear(0); }
    },
    keyPress81(i, w) { if (i.selected === 1) startSlide(w, i, "porta"); },
    keyPress87(i, w) { if (i.selected === 1) startSlide(w, i, "torretta"); },
    globalLeftPressed(i, w) { if (!btnHover(i, w)) i.selected = 0; },
    drawGUI(i, w, dr) {
      if (i.selected !== 1) return;
      panel(dr, i, "ico_mura");
      pieceButtons(i, w, dr, BTN, false);
    },
  };
}

// i pulsanti di un pezzo selezionato (Q la porta, W la torretta) e il
// riquadro di quello sotto il puntatore; wood: la porta di legno (§9.360)
function pieceButtons(i, w, dr, list, wood) {
  const h = btnHover(i, w, list);
  for (const b of list) {
    dr.setAlpha(b === h ? 0.99 : 0.69);
    dr.circleColour(b.x, b.y, 30, WHITE, WHITE, false);
    dr.setAlpha(1);
    dr.spriteExt(b.ico, 0, b.x, b.y, 0.5, 0.5, 0, WHITE, 1);
  }
  if (!h) return;
  const H = w.cam.cssH;
  const title = tr(h.key === "porta" ? (wood ? "Wooden gate" : "Gate") : "Turret");
  const desc = tr(h.key === "porta" ? "Slide the gate along the wall and click to place it." : "Slide the turret along the wall and click to place it.");
  const sc = tr("Shortcut: {key}", { key: h.key === "porta" ? "Q" : "W" });
  const ex = dr.panelExtra(430, title, desc, sc);
  dr.tooltipBegin(w);
  dr.setAlpha(0.69);
  dr.roundrectColourExt(20, H - 150, 430 + ex, H - 20, 60, 60, WHITE, WHITE, false);
  dr.setAlpha(0.7);
  dr.setColour(BLACK);
  dr.setHalign("left");
  dr.text(40, H - 120, title);
  dr.setFont("overdue");
  dr.text(40, H - 90, desc);
  dr.setFont("GUI_1");
  dr.text(40, H - 50, String(h.key === "porta" ? (wood ? PAL_GATE_COST : GATE_COST) : TURRET_COST));
  dr.setHalign("right");
  dr.text(410 + ex, H - 120, sc);
  dr.setAlpha(1);
  dr.sprite(h.key === "porta" ? (wood ? "ico_wood" : "ico_gold") : "ico_stone", 0, 95, H - 50);
  dr.tooltipEnd(w);
}

// [STUDIO.md §9.356] il pezzo di palizzata finito (cinta_paliz): di legno
// (si ripara col legno, che spegne anche il fuoco), brucia per conto suo:
// la freccia incendiaria (siege.js) lo accende, poi perde un punto ogni
// PAL_BURN passi; niente torrette ([§9.360] la porta si': il pulsante Q,
// come sul muro di pietra, ma la porta di legno costa legno)
export function cintaPaliz(p) {
  const base = common(p, "ico_palizzata");
  const B = [BTN[0]];
  return {
    ...base,
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      i.mask_index = maskOfShape(i, "m");
      w.moved(i);
      p.markInstance(i, 1000);
      const life = PAL_LIFE(pieceLen(i));
      const now = i.lifeFrac !== undefined ? Math.max(1, Math.round(i.lifeFrac * life)) : i.life || life;
      delete i.lifeFrac;
      Object.assign(i, { life: now, slife: life, selected: 0, hover: 0, arm: 1, fondazione: 0, legno: 1, pietra: 0, hit: 0,
                         onfire: i.onfire || 0, firestarted: 0 });
      i.alarm.set(3, PAL_BURN);
      bump(w);
    },
    destroy(i, w) { base.destroy(i, w); fireStop(i, w); },
    alarm0(i) { i.arm = 1; },
    alarm3(i, w) { i.alarm.set(3, PAL_BURN); burnTick(i, w); },
    step(i, w) {
      if (i.life <= 0) { w.destroy(i); return; }
      repairEnd(i, w);
      fireLineStep(i, w);
      const h = btnHover(i, w, B);
      if (h) { w.g.sele = 1; i.btnSele = true; } else if (i.btnSele) { w.g.sele = 0; i.btnSele = false; }
      if (h && w.input.mouseReleased[0]) { startSlide(w, i, h.key); w.mouseClear(0); }
    },
    keyPress81(i, w) { if (i.selected === 1) startSlide(w, i, "porta"); }, // Q (§9.360)
    globalLeftPressed(i, w) { if (!btnHover(i, w, B)) i.selected = 0; },
    rightReleased(i, w) { if (i.life < i.slife || i.onfire === 1) sendRepair(i, w); },
    drawEnd(i, w, dr) { if (i.selected === 1 || i.hover === 1 || i.hit === 1 || i.onfire === 1) bar(dr, i); },
    drawGUI(i, w, dr) {
      if (i.selected !== 1) return;
      panel(dr, i, "ico_palizzata");
      pieceButtons(i, w, dr, B, true);
    },
  };
}

// la torretta finita (cinta_torre): il presidio di un arciere lo aggiunge
// ranged.js (garrisoned) come per la torre
export function cintaTorre(p) {
  return {
    ...common(p, "ico_torre"),
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      p.markInstance(i, 1000);
      Object.assign(i, { life: i.life || 1500, slife: 1500, selected: 0, hover: 0, arm: 1, fondazione: 0, legno: 0, pietra: 1, hit: 0 });
      bump(w);
    },
    step(i, w) {
      if (i.life <= 0) { w.destroy(i); return; }
      repairEnd(i, w);
    },
  };
}

// i cantieri (cinta_muro_fond, cinta_torre_fond, cinta_porta_fond): crescono
// coi costruttori (+5 a scatto, rate), finiti diventano l'oggetto vero con
// la stessa forma.
// [STUDIO.md §9.353, richiesta dell'autore] anche la porta: messa sul
// tratto diventa un cantiere che i civili costruiscono, e finche' non e'
// finita il varco resta chiuso come un muro (la maschera tutta, ostacolo
// per tutti); finita, la porta vera (gatePathing).
export const GATE_SLIFE = 350;
const fondSlife = (i) => (i.ck === "t" ? 400 : i.ck === "g" ? (isPaliz(i.object) ? PAL_GATE_SLIFE : GATE_SLIFE) : isPaliz(i.object) ? PAL_SLIFE(pieceLen(i)) : Math.round(150 + pieceLen(i) * 0.9));
export function cintaFond(p, done) {
  const ico = done === "cinta_torre" ? "ico_torre" : done === "cinta_porta" || done === "cinta_paliz_porta" ? "ico_gate" : done === "cinta_paliz" ? "ico_palizzata" : "ico_mura";
  return {
    ...common(p, ico),
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      if (i.ck !== "t") { i.mask_index = maskOfShape(i, i.ck, "all"); w.moved(i); }
      p.markInstance(i, 1000);
      i.alarm.set(0, 1);
      const slife = fondSlife(i);
      Object.assign(i, { life: 1, slife, rate: 5, selected: 0, hover: 0, fase: 0, fondazione: 1, pietra: 0, legno: 0 });
      if (i.paid === undefined) i.paid = 0;
      bump(w);
    },
    alarm0(i, w) { if (i.builders && i.builders.length) armBuilders(i, w, p, "buildwork", ...fondMouse(i, w)); else i.builders = null; },
    step(i, w) {
      if (i.life <= 0) { w.destroy(i); return; }
      if (i.life >= i.slife) {
        const shape = i.ck === "t" ? { x: i.x, y: i.y } : { ax: i.ax, ay: i.ay, bx: i.bx, by: i.by, mname: i.mname };
        w.destroy(i);
        const b = w.create(done, shape.x ?? (shape.ax + shape.bx) / 2, shape.y ?? (shape.ay + shape.by) / 2, { init: (b) => { Object.assign(b, shape); shapeInit(b); } });
        if (i.merge && b) mergeAt(w, b); // (§9.354: il prolungamento del fillet si fonde col pezzo)
        audio.notice("edificio_finito", w, i);
      }
    },
    rightReleased(i, w) {
      for (const o of w.all("ally_omino")) if (o.selected === 1) o.buildwork = 1;
      i.buildwork = 1;
    },
    // Canc: annulla e rimborsa quanto pagato (la porta: l'oro, e il tratto
    // torna intero)
    keyPress46(i, w) {
      if (i.selected !== 1) return;
      if (i.ck === "g") { w.g.gold += i.paidGold || 0; w.g.wood += i.paidWood || 0; w.destroy(i); refill(w, i); return; } // (§9.360: la porta di legno, il legno)
      if (isPaliz(i.object)) w.g.wood += i.paid || 0; else w.g.stone += i.paid || 0;
      w.destroy(i);
    },
    drawEnd: (i, w, dr) => { if (i.selected === 1 || i.hover === 1 || i.hit === 1) bar(dr, i); },
  };
}

// [§9.354] il prolungamento finito (il fillet): ai suoi estremi senza
// torretta ne' porta il pezzo finito della stessa direzione e faccia si
// fonde con lui in uno solo (la vita in proporzione alle lunghezze), se il
// pezzo che ne viene sta nel disegno
function mergeAt(w, b) {
  const net = worldNet(w);
  for (const [x, y] of [[b.ax, b.ay], [b.bx, b.by]]) {
    const k = nodeKey(x, y);
    if (net.turrets.has(k) || net.gateEnds.has(k)) continue;
    const o = piecesAt(w, x, y).find((q) => q !== b && q.object === b.object && q.mname === b.mname);
    if (!o) continue;
    const ends = [[o.ax, o.ay], [o.bx, o.by], [b.ax, b.ay], [b.bx, b.by]].filter((e) => nodeKey(e[0], e[1]) !== k);
    if (ends.length !== 2) continue;
    const lb = pieceLen(b), lo = pieceLen(o);
    if (gdir(ends[0][0], ends[0][1], ends[1][0], ends[1][1])[2] > SEG_MAX + 2) continue;
    const frac = (Math.min(1, b.life / b.slife) * lb + Math.min(1, o.life / o.slife) * lo) / (lb + lo);
    o.selected = 0; b.selected = 0;
    w.destroy(o); w.destroy(b);
    mkPiece(w, b.object, ends[0], ends[1], b.mname, { lifeFrac: frac });
    return;
  }
}

// il cantiere della porta annullato: il varco torna muro, un pezzo solo coi
// pezzi accanto sullo stesso tratto (se ci sono; se no da solo)
function refill(w, g) {
  const obj = isPaliz(g.object) ? g.object.replace(/_porta_fond$/, "") : g.object.replace(/porta_fond$/, "muro"); // (§9.360: cinta_paliz)
  const net = worldNet(w);
  let A = [g.ax, g.ay], B = [g.bx, g.by], frac = 1;
  for (const o of [...w.all(obj)]) {
    if (!o.alive || o.mname !== g.mname) continue;
    const ka = nodeKey(o.ax, o.ay), kb = nodeKey(o.bx, o.by);
    if (kb === nodeKey(A[0], A[1]) && !net.turrets.has(kb) && piecesAt(w, A[0], A[1]).length <= 2) { A = [o.ax, o.ay]; }
    else if (ka === nodeKey(B[0], B[1]) && !net.turrets.has(ka) && piecesAt(w, B[0], B[1]).length <= 2) { B = [o.bx, o.by]; }
    else continue;
    frac = Math.min(frac, o.life / o.slife);
    o.selected = 0;
    w.destroy(o);
  }
  mkPiece(w, obj, A, B, g.mname, { lifeFrac: frac });
}

// ------------------------------------------------------------- porte

function gatePathing(i, w, p, enemy) {
  // celle: la porta chiusa (tutta) e i pilastri
  i.mask_index = maskOfShape(i, "g", "all"); w.moved(i);
  const all = p.cellsOf(i);
  i.mask_index = maskOfShape(i, "g", "pillars"); w.moved(i);
  const pillars = new Set(p.cellsOf(i));
  if (enemy || i.object.startsWith("p2_")) {
    // chiusa per il giocatore, il varco percorribile per i nemici (come
    // walls.js enemyGate, e la porta del blu nella partita a due)
    i.mask_index = maskOfShape(i, "g", "all"); w.moved(i);
    p.markInstance(i, 1000);
    i.passCells = p.passEnemy(all.filter((c) => !pillars.has(c)));
    i.mask_index = maskOfShape(i, "g", "pillars"); w.moved(i);
  } else {
    // libera per il giocatore, ostacolo per i nemici; i pilastri ostacolo
    i.mask_index = maskOfShape(i, "g", "all"); w.moved(i);
    p.markInstance(i, 1);
    i.enemyCells = p.blockEnemy(i);
    i.mask_index = maskOfShape(i, "g", "pillars"); w.moved(i);
    p.markInstance(i, 1000);
  }
}
function gateUnpath(i, w, p) {
  if (i.enemyCells) { p.unblockEnemy(i.enemyCells); i.enemyCells = null; }
  if (i.passCells) { p.unpassEnemy(i.passCells); i.passCells = null; }
  i.mask_index = maskOfShape(i, "g", "all"); w.moved(i);
  unmark(i, w, p);
}
// la saracinesca: sale fino al fotogramma 9 se c'e' qualcuno della parte
// vicino, se no scende; un passo ogni 3
// ([STUDIO.md §9.345, segnalazione dell'autore e mia prova] in anticipo
// per chi le viene incontro: a 40 px il cavaliere passava sotto la
// saracinesca ancora a due terzi. Ogni GATE_LOOK passi la porta guarda le
// unita' della parte entro GATE_FAR px: vicine (40 px) la aprono; le altre
// la aprono se, col moto degli ultimi GATE_LOOK passi (i.seen: dove
// erano), arrivano a GATE_CLEAR px dalla linea della porta, dentro la sua
// luce, entro GATE_RISE passi: il tempo che la saracinesca ci mette a
// salire (27), piu' l'attesa dello sguardo (6) e del passo del fotogramma
// (3). Cosi' e' tutta su quando l'unita' ci arriva sotto. Ferme o lungo il
// muro non contano.)
const GATE_LOOK = 6, GATE_RISE = 36, GATE_CLEAR = 45, GATE_FAR = 300;
function comingThrough(i, u, p) {
  const vx = (u.x - p[0]) / GATE_LOOK, vy = (u.y - p[1]) / GATE_LOOK;
  const dx = i.bx - i.ax, dy = i.by - i.ay, L = dhypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const off = (u.x - i.ax) * nx + (u.y - i.ay) * ny, vn = vx * nx + vy * ny;
  if (off * vn >= 0 || Math.abs(vn) < 0.2) return false; // (non le va incontro)
  const t = -off / vn, tc = Math.max(0, (Math.abs(off) - GATE_CLEAR) / Math.abs(vn));
  if (tc > GATE_RISE) return false;
  const along = ((u.x + vx * t - i.ax) * dx + (u.y + vy * t - i.ay) * dy) / L; // (dove passa la linea)
  return along > -30 && along < L + 30;
}
function gateWatch(i, w, fam) {
  const u0 = w.nearest(i.x, i.y, fam);
  if (!u0 || w.distanceToInstance(i, u0) >= GATE_FAR) { i.seen = null; return false; }
  let near = false;
  const seen = {};
  for (const u of w.all(fam)) {
    if (Math.abs(u.x - i.x) > GATE_FAR + 200 || Math.abs(u.y - i.y) > GATE_FAR + 200) continue;
    const d = w.distanceToInstance(i, u);
    if (d >= GATE_FAR) continue;
    if (d < 40) near = true;
    else if (!near && i.seen && i.seen[u.id] && comingThrough(i, u, i.seen[u.id])) near = true;
    seen[u.id] = [u.x, u.y];
  }
  i.seen = seen;
  return near;
}
function gateStep(i, w, fam) {
  if ((i.lookAt || 0) <= w._stepNo) {
    i.lookAt = w._stepNo + GATE_LOOK;
    const near = gateWatch(i, w, fam);
    if ((near ? 1 : 0) !== (i.open | 0)) {
      i.open = near ? 1 : 0;
      if (w.shown(i)) audio.play("cancello", i.x, i.y);
    }
  }
  if (w._stepNo % 3 === 0) {
    const want = i.open === 1 ? 9 : 0;
    if (i.frame < want) i.frame++; else if (i.frame > want) i.frame--;
  }
}

// (anche la porta di legno, cinta_paliz_porta, §9.360: di legno, brucia)
export function cintaPorta(p) {
  const base = common(p, "ico_gate");
  return {
    ...base,
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      gatePathing(i, w, p, false);
      const wood = isPaliz(i.object), life = wood ? PAL_GATE_LIFE : 900;
      Object.assign(i, { life: i.life || life, slife: life, selected: 0, hover: 0, open: 0, frame: i.frame || 0, arm: 1,
                         fondazione: 0, legno: wood ? 1 : 0, pietra: wood ? 0 : 1, hit: 0, onfire: i.onfire || 0, firestarted: 0 });
      if (wood) i.alarm.set(3, PAL_BURN);
      bump(w);
    },
    destroy(i, w) {
      gateUnpath(i, w, p);
      if (i.legno === 1) fireStop(i, w);
      bump(w);
    },
    alarm3(i, w) { if (i.legno === 1) { i.alarm.set(3, PAL_BURN); burnTick(i, w); } },
    step(i, w) {
      if (i.life <= 0) { w.destroy(i); return; }
      repairEnd(i, w);
      if (i.legno === 1) fireLineStep(i, w);
      gateStep(i, w, i.object.startsWith("p2_") ? "p2_unit" : "ally_unit");
    },
    rightReleased(i, w) { if (i.life < i.slife || i.onfire === 1) sendRepair(i, w); },
    drawEnd(i, w, dr) { if (i.selected === 1 || i.hover === 1 || i.hit === 1 || i.onfire === 1) bar(dr, i); },
  };
}

// ------------------------------------------------------------- nemiche

function enemyCommon(p) {
  return {
    ...enemyBarAndPanel("ico_mura", false),
    pointOver,
    draw() { /* cintaDrawExtras */ },
    alarm2(i) { i.hit = 0; },
    destroy(i, w) { unmark(i, w, p); bump(w); },
    drawEnd(i, w, dr) {
      if (i.selected === 1 || i.hover === 1 || (i.hit === 1 && w.room === "match")) bar(dr, i, 0xff8000);
      // [§9.348] gli arcieri nella torretta, come in quella del giocatore
      const Gp = ENEMY_GARRISON[i.object];
      if (Gp && i.selected === 1) { dr.setHalign("center"); dr.text(i.x, i.y - 175, (i.npresidio || 0) + "/" + Gp.max); dr.setHalign("left"); }
    },
  };
}

// [§9.348, richiesta dell'autore] la bandiera della torretta presidiata
// (quella del giocatore la mette ranged.js, garrisoned, a 140 px sopra il
// nodo): azzurra per il nemico, solo con l'arciere dentro e la torretta gia'
// vista (prima no: una bandiera nella nebbia direbbe dov'e')
const FLAG_DY = -140;
function enemyTurretFlag(i, w) {
  const want = i.npresidio > 0 && i.visible === true;
  if (want && i.flagged !== 1) { w.create("flag_b", i.x, i.y + FLAG_DY); i.flagged = 1; }
  else if (!want && i.flagged === 1) dropFlag(i, w);
}
function dropFlag(i, w) {
  const f = w.nearest(i.x, i.y + FLAG_DY, "flag_b");
  if (f && Math.abs(f.x - i.x) < 1 && Math.abs(f.y - i.y - FLAG_DY) < 1) w.destroy(f);
  i.flagged = 0;
}

export function enemyCinta(p) {
  return {
    ...enemyCommon(p),
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      if (i.ck === "g") gatePathing(i, w, p, true);
      else {
        if (i.ck === "m") { i.mask_index = maskOfShape(i, "m"); w.moved(i); }
        p.markInstance(i, 1000);
      }
      const wood = isPaliz(i.object); // (§9.356: la palizzata nemica)
      const life = i.ck === "t" ? 1500 : i.ck === "g" ? (wood ? PAL_GATE_LIFE : 900) : wood ? PAL_LIFE(pieceLen(i)) : Math.round(500 + pieceLen(i));
      Object.assign(i, { life: i.life || life, slife: life, selected: 0, hover: 0, hit: 0, onfire: 0, firestarted: 0, open: 0, frame: 0,
                         legno: wood ? 1 : 0, pietra: wood ? 0 : 1 });
      if (wood) i.alarm.set(3, PAL_BURN);
      i.visible = false;
      if (i.ck === "t") { i.arm = 1; i.flagged = 0; garrisonCreate(i, w); } // §9.348: il presidio
      bump(w);
    },
    alarm0(i) { i.arm = 1; },
    alarm3(i, w) { if (i.legno === 1) { i.alarm.set(3, PAL_BURN); burnTick(i, w); } },
    destroy(i, w) {
      if (i.ck === "g") gateUnpath(i, w, p); else unmark(i, w, p);
      if (i.flagged === 1) dropFlag(i, w);
      if (i.legno === 1) fireStop(i, w);
      bump(w);
    },
    step(i, w) {
      revealBuilding(i, w);
      if (i.life <= 0) { lostBuilding(w, shapeOf(i)); w.destroy(i); return; } // (§9.355: la CPU lo rifa')
      if (i.ck === "g") gateStep(i, w, "enemy_unit");
      if (i.legno === 1) fireLineStep(i, w);
      if (i.ck === "t") { // [§9.348] una freccia ogni 50 passi con l'arciere dentro, l'AI del presidio, la bandiera
        garrisonShoot(i, w, 50, 0);
        garrisonAI(i, w);
        enemyTurretFlag(i, w);
      }
    },
  };
}

// [STUDIO.md §9.355, richiesta dell'autore: la CPU che ripara, rifa' e (nella
// schermaglia) tira le mura nuove] la forma di un'istanza, da rifare uguale:
// { object, k, x, y | ax, ay, bx, by, mname, pietra }
export function shapeOf(i) {
  const k = kindOf(i);
  return k === "t" ? { object: i.object, k, x: i.x, y: i.y, pietra: 1 }
    : { object: i.object, k, x: (i.ax + i.bx) / 2, y: (i.ay + i.by) / 2, ax: i.ax, ay: i.ay, bx: i.bx, by: i.by, mname: i.mname,
        ...(isPaliz(i.object) ? { legno: 1 } : { pietra: 1 }) };
}
// un'istanza finta con la maschera di una forma (tutta: anche la porta), per
// le prove di collisione
export function shapeProbe(s) {
  const f = { object: "cinta_slider", parents: [], alive: true, ui: false, fx: false, solid: false, x: s.x, y: s.y,
              sprite_index: null, image_xscale: 1, image_yscale: 1, image_angle: 0, image_index: 0, ...s };
  f.mask_index = maskOfShape(f, s.k, "all");
  return f;
}
// il cantiere nemico di una forma (economy.js: la ricostruzione e la cinta
// della schermaglia); finito diventa l'oggetto della forma
export function enemyCintaSite(w, s) {
  const obj = s.object.replace(/_fond$/, "") + "_fond";
  if (s.k === "t") return w.create(obj, s.x, s.y, { init: (f) => shapeInit(f) });
  return w.create(obj, s.x, s.y, { init: (f) => { Object.assign(f, { ax: s.ax, ay: s.ay, bx: s.bx, by: s.by, mname: s.mname }); shapeInit(f); } });
}
// il costo di una forma per la CPU (le scorte del nemico, global.en)
export function shapeCost(s) {
  if (s.k === "t") return { stone: TURRET_COST };
  if (s.k === "g") return isPaliz(s.object) ? { wood: PAL_GATE_COST } : { gold: GATE_COST }; // (§9.360)
  if (isPaliz(s.object)) return { wood: palizCost(gdir(s.ax, s.ay, s.bx, s.by)[2]) };
  return { stone: pieceCost(gdir(s.ax, s.ay, s.bx, s.by)[2]) };
}

// i cantieri nemici (enemy_cinta_muro_fond, enemy_cinta_torre_fond,
// enemy_cinta_porta_fond): come quelli del giocatore (cintaFond), ma li
// costruiscono i lavoratori nemici (enemy_fondamenta, civilians.js) e si
// vedono come gli edifici nemici; distrutti, la CPU li rifara'
export function enemyCintaFond(p, done) {
  return {
    ...enemyCommon(p),
    create(i, w) {
      if (!i.ck) shapeInit(i), w.moved(i);
      if (i.ck !== "t") { i.mask_index = maskOfShape(i, i.ck, "all"); w.moved(i); }
      p.markInstance(i, 1000);
      const slife = fondSlife(i);
      Object.assign(i, { life: 1, slife, rate: 5, selected: 0, hover: 0, hit: 0, fase: 0, fondazione: 1, pietra: 0, legno: 0, onfire: 0 });
      i.visible = false;
      bump(w);
    },
    step(i, w) {
      const seen = i.visible;
      revealBuilding(i, w);
      if (seen) i.visible = true;
      const shape = { ...shapeOf(i), object: done };
      if (i.life <= 0) { lostBuilding(w, shape); w.destroy(i); return; }
      if (i.life >= i.slife) {
        const visible = i.visible;
        w.destroy(i);
        const b = i.ck === "t" ? w.create(done, shape.x, shape.y, { init: (n) => shapeInit(n) })
          : w.create(done, shape.x, shape.y, { init: (n) => { Object.assign(n, { ax: shape.ax, ay: shape.ay, bx: shape.bx, by: shape.by, mname: shape.mname }); shapeInit(n); } });
        if (b && visible) b.visible = true;
      }
    },
  };
}

// ------------------------------------------------ la costruzione (azioni)

// [§9.154] l'azione "cinta" ({ chain: [[x, y], ...], faces: [...], snap:
// [primo, ultimo], ids, mx, my }): una fila di tratti fra nodi consecutivi;
// una torretta nuova a ogni nodo senza torretta (anche alle estremita'
// agganciate a una torretta che c'e' gia' non se ne fa un'altra); paga
// pietra secondo la lunghezza e le torrette
export function chainCost(w, chain, wood = false) {
  if (wood) { // (§9.356: la palizzata, legno e niente torrette)
    let c = 0;
    for (let k = 0; k + 1 < chain.length; k++) c += palizCost(gdir(chain[k][0], chain[k][1], chain[k + 1][0], chain[k + 1][1])[2]);
    return c;
  }
  let stone = 0;
  for (let k = 0; k + 1 < chain.length; k++) stone += pieceCost(gdir(chain[k][0], chain[k][1], chain[k + 1][0], chain[k + 1][1])[2]);
  const net = worldNet(w);
  for (const [x, y] of chain) if (!net.turrets.has(nodeKeyOf(x, y))) stone += TURRET_COST;
  return stone;
}
const nodeKeyOf = nodeKey;

export function cintaAction(w, c) {
  const chain = c.chain;
  if (!chain || chain.length < 2) return;
  if (c.wood) { palizAction(w, c); return; } // §9.356
  // [§9.354] il fillet: la torretta in fondo al muro aperto si toglie e il
  // pezzo si prolunga fino all'ultimo nodo della catena (un cantiere che
  // finito si fonde con lui)
  let fil = null;
  if (c.fillet) {
    const T = w.byIds([c.fillet.t], "cinta_torre")[0], P = w.byIds([c.fillet.p], "cinta_muro")[0];
    const X = chain[chain.length - 1];
    if (!T || !P || T.npresidio > 0 || nodeKey(X[0], X[1]) !== nodeKey(c.fillet.x, c.fillet.y)) return;
    if (piecesAt(w, T.x, T.y).length !== 1 || piecesAt(w, T.x, T.y)[0] !== P) return;
    fil = { T, P, X, len: gdir(T.x, T.y, X[0], X[1])[2] };
  }
  const cost = chainCost(w, chain) + (fil ? pieceCost(fil.len) : 0);
  if (w.g.stone < cost) return;
  w.g.stone -= cost;
  if (fil) {
    const { T, P, X, len } = fil;
    let [ax, ay] = [T.x, T.y], [bx, by] = X;
    if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay];
    T.selected = 0;
    w.destroy(T);
    w.create("cinta_muro_fond", (ax + bx) / 2, (ay + by) / 2, { init: (f) => {
      Object.assign(f, { ax, ay, bx, by, mname: P.mname, paid: pieceCost(len), merge: 1 });
      shapeInit(f);
    } });
  }
  const net = worldNet(w);
  let first = true;
  const ids = c.ids || [];
  for (const [x, y] of chain) {
    if (net.turrets.has(nodeKeyOf(x, y))) continue;
    w.create("cinta_torre_fond", x, y, { init: (f) => { shapeInit(f); f.paid = TURRET_COST; if (first) { f.builders = ids; f.mx = c.mx; f.my = c.my; first = false; } } });
  }
  for (let k = 0; k + 1 < chain.length; k++) {
    let [ax, ay] = chain[k], [bx, by] = chain[k + 1];
    if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay]; // A in basso
    const len = gdir(ax, ay, bx, by)[2];
    w.create("cinta_muro_fond", (ax + bx) / 2, (ay + by) / 2, { init: (f) => {
      Object.assign(f, { ax, ay, bx, by, mname: wallNameOf(ax, ay, bx, by, c.faces[k] || "est"), paid: pieceCost(len) });
      shapeInit(f);
    } });
  }
}

// [STUDIO.md §9.356] la palizzata ({ chain, wood: 1, ids, mx, my, fillet: {
// p, x, y} }): un cantiere per tratto, niente torrette; paga legno. Il
// fillet: il pezzo aperto si prolunga fino all'angolo (un cantiere che finito
// si fonde con lui, come per la pietra; qui non c'e' torretta da togliere)
function palizAction(w, c) {
  const chain = c.chain;
  let fil = null;
  if (c.fillet) {
    const P = w.byIds([c.fillet.p], "cinta_paliz")[0];
    const X = chain[chain.length - 1];
    if (!P || nodeKey(X[0], X[1]) !== nodeKey(c.fillet.x, c.fillet.y)) return;
    // il capo aperto piu' vicino all'angolo (anche l'altro capo puo' essere aperto)
    const end = [[P.ax, P.ay], [P.bx, P.by]].filter((e) => piecesAt(w, e[0], e[1]).length === 1 && gdir(e[0], e[1], X[0], X[1])[2] > 1)
      .sort((a, b) => gdir(a[0], a[1], X[0], X[1])[2] - gdir(b[0], b[1], X[0], X[1])[2])[0];
    if (!end) return;
    fil = { P, E: end, X, len: gdir(end[0], end[1], X[0], X[1])[2] };
  }
  const cost = chainCost(w, chain, true) + (fil ? palizCost(fil.len) : 0);
  if (w.g.wood < cost) return;
  w.g.wood -= cost;
  if (fil) mkPiece(w, "cinta_paliz_fond", fil.E, fil.X, fil.P.mname, { paid: palizCost(fil.len), merge: 1 });
  const ids = c.ids || [];
  for (let k = 0; k + 1 < chain.length; k++) {
    const A = chain[k], B = chain[k + 1], len = gdir(A[0], A[1], B[0], B[1])[2];
    mkPiece(w, "cinta_paliz_fond", A, B, palizName(A[0], A[1], B[0], B[1]), { paid: palizCost(len),
      ...(k === 0 && ids.length ? { builders: ids, mx: c.mx, my: c.my } : {}) });
  }
}

// La porta (lunga glen a terra) col centro a t (0-1 da A) su un tratto da A
// a B: dove va. Ai giunti con una torretta la porta puo' arrivare fino alla
// faccia della torretta (e allora il suo estremo e' il nodo); un pezzo che
// resterebbe piu' corto di PIECE_MIN non si fa: la porta va al giunto.
// { a, b: gli estremi della porta, left, right: se restano i pezzi A-a, b-B }
export function gatePlan(ax, ay, bx, by, mname, t, ta, tb) {
  const [dx, dy, len] = gdir(ax, ay, bx, by), n = gnorm([dx, dy]);
  const glen = G.porte[mname] ? G.porte[mname].len : 245;
  const lo = ta ? turretOffset([dx, dy], n) : 0, hi = len - (tb ? turretOffset([-dx, -dy], n) : 0);
  if (hi - lo < glen) return null;
  let s0 = Math.max(lo, Math.min(hi - glen, t * len - glen / 2));
  if (s0 - lo < PIECE_MIN) s0 = lo;
  else if (hi - glen - s0 < PIECE_MIN) s0 = hi - glen;
  const at = (s) => [ax + dx * s, ay + dy * s * K];
  const left = s0 - lo >= 1, right = hi - glen - s0 >= 1;
  return { a: !left && ta ? [ax, ay] : at(s0), b: !right && tb ? [bx, by] : at(s0 + glen), left, right, s0, glen, len };
}

// [§9.360] la porta di legno su un pezzo di palizzata: lunga PG.GATE_LEN;
// a una torretta di pietra il pilastro resta fuori dalla sua faccia; un
// pezzo che resterebbe piu' corto di PAL_PIECE_MIN non si fa (la porta va al
// capo). Lo stesso { a, b, left, right } di gatePlan.
export function palizGatePlan(ax, ay, bx, by, t, ta, tb) {
  const [dx, dy, len] = gdir(ax, ay, bx, by), n = gnorm([dx, dy]), glen = PG.GATE_LEN, RP = PG.GATE_RP;
  const lo = ta ? turretOffset([dx, dy], n, 2 * RP) + RP : 0, hi = len - (tb ? turretOffset([-dx, -dy], n, 2 * RP) + RP : 0);
  if (hi - lo < glen - 0.5) return null;
  let s0 = Math.max(lo, Math.min(hi - glen, t * len - glen / 2));
  if (s0 - lo < PAL_PIECE_MIN) s0 = lo;
  else if (hi - glen - s0 < PAL_PIECE_MIN) s0 = hi - glen;
  const at = (s) => [ax + dx * s, ay + dy * s * K];
  const left = s0 - lo >= 1 || !!ta, right = hi - glen - s0 >= 1 || !!tb;
  return { a: left ? at(s0) : [ax, ay], b: right ? at(s0 + glen) : [bx, by], left, right, s0, glen, len };
}

export function splitPlan(i, kind, t, net) {
  const [dx, dy, len] = gdir(i.ax, i.ay, i.bx, i.by);
  if (kind === "torretta") {
    if (len < SEG_MIN) return null;
    const s = Math.max(SEG_MIN / 2, Math.min(len - SEG_MIN / 2, t * len));
    return { node: [i.ax + dx * s, i.ay + dy * s * K], s, len };
  }
  const n = net || null;
  const ta = n ? n.turrets.has(nodeKey(i.ax, i.ay)) : true, tb = n ? n.turrets.has(nodeKey(i.bx, i.by)) : true;
  if (isPaliz(i.object)) return palizGatePlan(i.ax, i.ay, i.bx, i.by, t, ta, tb); // §9.360
  return gatePlan(i.ax, i.ay, i.bx, i.by, i.mname, t, ta, tb);
}

// l'azione "cinta_porta" ({ id, t, ids, mx, my }): il pezzo si divide, la
// porta in mezzo (§9.353: un cantiere, coi civili selezionati costruttori)
export function cintaGateAction(w, c) {
  // ([§9.360] anche nella palizzata: la porta di legno, pagata col legno)
  const i = w.byIds([c.id], "cinta_muro")[0] || w.byIds([c.id], "cinta_paliz")[0];
  if (!i) return;
  const wood = isPaliz(i.object);
  if (wood ? w.g.wood < PAL_GATE_COST : w.g.gold < GATE_COST) return;
  const plan = splitPlan(i, "porta", c.t, worldNet(w));
  if (!plan) return;
  if (wood) w.g.wood -= PAL_GATE_COST; else w.g.gold -= GATE_COST;
  const { ax, ay, bx, by, mname } = i, lifeFrac = Math.min(1, i.life / i.slife), obj = i.object;
  i.selected = 0;
  w.destroy(i);
  const name = (A, B) => (wood ? palizName(A[0], A[1], B[0], B[1]) : mname);
  if (plan.left) mkPiece(w, obj, [ax, ay], plan.a, name([ax, ay], plan.a), { lifeFrac });
  mkPiece(w, obj.replace(/^(p2_)?cinta_(muro|paliz)$/, (m0, p2, k) => (p2 || "") + (k === "paliz" ? "cinta_paliz_porta" : "cinta_porta")) + "_fond",
          plan.a, plan.b, name(plan.a, plan.b), { ...(wood ? { paidWood: PAL_GATE_COST } : { paidGold: GATE_COST }),
    ...(c.ids && c.ids.length ? { builders: c.ids, mx: c.mx, my: c.my } : {}) });
  if (plan.right) mkPiece(w, obj, plan.b, [bx, by], name(plan.b, [bx, by]), { lifeFrac });
}

// l'azione "cinta_torretta" ({ id, t }): una torretta nuova a meta' tratto
export function cintaTurretAction(w, c) {
  const i = w.byIds([c.id], "cinta_muro")[0];
  if (!i || w.g.stone < TURRET_COST) return;
  const plan = splitPlan(i, "torretta", c.t);
  if (!plan) return;
  w.g.stone -= TURRET_COST;
  const { ax, ay, bx, by, mname } = i, lifeFrac = Math.min(1, i.life / i.slife);
  i.selected = 0;
  w.destroy(i);
  const N = plan.node;
  for (const [A, B] of [[[ax, ay], N], [N, [bx, by]]]) mkPiece(w, "cinta_muro", A, B, mname, { lifeFrac });
  w.create("cinta_torre_fond", N[0], N[1], { init: (f) => { shapeInit(f); f.paid = TURRET_COST; } });
}

// Le mura nuove di una mappa (mapfile.js, la voce "cinte": catene di nodi,
// con la parte, la faccia di ogni tratto e le porte): le forme, { k (t
// torretta, m pezzo, g porta), side, x, y o ax, ay, bx, by (A in basso),
// mname }. Una torretta a ogni nodo (una sola dove due catene si toccano o
// una catena si chiude); una porta per tratto: [tratto, centro 0-1 da A].
// Le usano il gioco (spawnCintaFeature) e l'editor (editcinta.js).
export function featureShapes(feat, have = null) {
  const out = [], seen = new Set();
  // [§9.365] le torrette con un arciere in presidio (anche se il nodo e' di piu' catene)
  const manned = new Set((feat || []).flatMap((ch) => (ch.mat === "legno" ? [] : (ch.archers || []).map((k) => nodeKey(ch.nodes[k][0], ch.nodes[k][1])))));
  for (const ch of feat || []) {
    const side = ch.side === "blue" ? "blue" : "red", nodes = ch.nodes || [];
    if (ch.mat === "legno") { // [§9.356] la palizzata: pezzi e ([§9.360] porte di legno), niente torrette
      const wp = (k2, A, B) => { if (B[1] > A[1]) [A, B] = [B, A]; out.push({ k: k2, side, ax: A[0], ay: A[1], bx: B[0], by: B[1], mname: palizName(A[0], A[1], B[0], B[1]), wood: true }); };
      for (let k = 0; k + 1 < nodes.length; k++) {
        let [ax, ay] = nodes[k], [bx, by] = nodes[k + 1];
        if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay];
        if (ax === bx && ay === by) continue;
        const g = (ch.gates || []).find((q) => q[0] === k);
        const plan = g && palizGatePlan(ax, ay, bx, by, g[1], have && have.has(nodeKey(ax, ay)), have && have.has(nodeKey(bx, by)));
        if (!plan) { wp("m", [ax, ay], [bx, by]); continue; }
        if (plan.left) wp("m", [ax, ay], plan.a);
        wp("g", plan.a, plan.b);
        if (plan.right) wp("m", plan.b, [bx, by]);
      }
      continue;
    }
    for (const [x, y] of nodes) {
      const key = nodeKey(x, y);
      if (seen.has(key) || (have && have.has(key))) continue;
      seen.add(key);
      out.push({ k: "t", side, x, y, ...(manned.has(key) ? { garrison: 1 } : {}) });
    }
    for (let k = 0; k + 1 < nodes.length; k++) {
      let [ax, ay] = nodes[k], [bx, by] = nodes[k + 1];
      if (by > ay) [ax, ay, bx, by] = [bx, by, ax, ay];
      if (ax === bx && ay === by) continue;
      const mname = wallNameOf(ax, ay, bx, by, (ch.faces && ch.faces[k]) || "est");
      const g = (ch.gates || []).find((q) => q[0] === k);
      const plan = g && gatePlan(ax, ay, bx, by, mname, g[1], true, true);
      const piece = (k2, A, B) => { if (B[1] > A[1]) [A, B] = [B, A]; out.push({ k: k2, side, ax: A[0], ay: A[1], bx: B[0], by: B[1], mname }); };
      if (!plan) { piece("m", [ax, ay], [bx, by]); continue; }
      if (plan.left) piece("m", [ax, ay], plan.a);
      piece("g", plan.a, plan.b);
      if (plan.right) piece("m", plan.b, [bx, by]);
    }
  }
  return out;
}
const SHAPE_OBJ = { t: "cinta_torre", m: "cinta_muro", g: "cinta_porta" };
// [§9.375] le mura della mappa quando il giocatore parte dal posto del blu
// (la schermaglia, skirmish.js skirmishPrepare: partenza B): il rosso e il
// blu si scambiano, come i due centri
export const swapCinte = (feat) => (feat || []).map((e) => ({ ...e, side: e.side === "blue" ? "red" : "blue" }));
export function spawnCintaFeature(w, feat) {
  if (!feat || !feat.length) return;
  for (const f of featureShapes(feat, worldNet(w).turrets)) {
    let obj = (f.side === "blue" ? "enemy_" : "") + (f.wood ? (f.k === "g" ? "cinta_paliz_porta" : "cinta_paliz") : SHAPE_OBJ[f.k]);
    if (w.mp && w.mp.m1 && w.mp.m1[obj] && w.objects[w.mp.m1[obj]]) obj = w.mp.m1[obj]; // (la partita a due: le mura blu sono del secondo giocatore, come app.js per le mappe dell'editor)
    if (f.k === "t") { w.create(obj, f.x, f.y, { init: (i) => { shapeInit(i); i.given = 1; if (f.garrison) i.settings = { garrison: f.garrison }; } }); continue; } // (§9.365: come le torri, ranged.js e enemygarrison.js)
    mkPiece(w, obj, [f.ax, f.ay], [f.bx, f.by], f.mname, { given: 1 }); // (§9.375 given: della mappa, non costruite: trophies.js)
  }
}
function mkPiece(w, obj, A, B, mname, extra = {}) {
  if (B[1] > A[1]) [A, B] = [B, A]; // A in basso
  w.create(obj, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, { init: (f) => {
    Object.assign(f, { ax: A[0], ay: A[1], bx: B[0], by: B[1], mname, ...extra });
    shapeInit(f);
  } });
}

export { drawItems, shadowItems, drawClipped, SQ3 };
