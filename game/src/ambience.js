// [§9.84, richiesta dell'autore] Effetti d'ambiente, solo estetici (il gioco
// non li legge mai, non si salvano):
// - ombre delle nuvole: sagome disegnate dall'autore (§9.86, nn1-nn6: nere,
//   a bordi netti, gia' schiacciate come il suolo; la pipeline le sfuma e le
//   dimezza), grandi come nel disegno (§9.89), che il vento porta
//   attraverso la mappa. Sul suolo si disegnano subito dopo di lui; edifici, alberi e
//   unita' si scuriscono tutti interi (Renderer.shade) di quanto e' in
//   ombra il punto in cui toccano terra: una torre non si "dipinge per
//   terra", entra nell'ombra quando ci entra la sua base (la mappa
//   dell'alpha di ogni sagoma e' nel manifest dell'atlas). Spariscono di
//   notte. Con la pioggia (segnalazione dell'autore: non una nuvoletta che
//   passa mentre piove) il cielo e' coperto: le ombre si dissolvono e tutta
//   la scena si scurisce di un grigio freddo uniforme (overcast, fog.js
//   skyColour), in qualche secondo, e tornano quando smette;
// - fumo dai camini degli edifici che ne hanno uno: case del giocatore
//   (stili 1, 2, 4 e 6), case nemiche blu (stili 2 e 6), centro citta' del
//   giocatore e nemico (§9.93): uno sbuffo ogni tanto;
// - polvere e detriti quando un edificio crolla in rovina;
// - polvere sotto cavalieri e macchine d'assedio in movimento;
// - [§9.94] scintille d'oro sulle venature delle miniere, solo quelle del
//   tutto scoperte (prima il luccichio era lo sprite miniera_blink).
// Fumo e polvere sono particelle della categoria "fire" (opzione "Fiamme e
// scintille"); tutto solo sullo schermo e nella parte vista della nebbia.

import { partType } from "./particles.js";
import { fogActive } from "./fog.js";
import { dcos, dhypot, dsin } from "./dmath.js"; // §9.152
import { vrand } from "./rng.js"; // §9.152

const BLACK = 0, DUST = 0x6e8ca8; // sabbia (BGR di 168, 140, 110)

// ------------------------------------------------------------- nuvole

// [§9.86] Le sagome e quanto si ingrandiscono: a meta' risoluzione sono
// larghe ~200-280 px (sfumatura compresa). [§9.89, segnalazione
// dell'autore] ingrandite 5,5-8,5 volte (1400-2700 px di room, piu' dello
// schermo) erano macchie scure senza forma: ora circa come nel disegno
// (scala 2 della meta' risoluzione: il disegno e' largo 370-550 px), piu'
// fitte, un po' piu' scure.
// [§9.102, richiesta dell'autore] il 60% piu' grandi (erano 1,7-2,3) e piu'
// trasparenti (il 60% dell'opacita' di prima: 0,4 -> 0,24)
const CLOUD_SPRITES = ["nn1", "nn2", "nn3", "nn4", "nn5", "nn6"];
const CLOUD_SCALE = [2.72, 3.68]; // scala (uguale in x e y), poi:
const CLOUD_STRETCH = 0.2;       // x allungata o accorciata fino al 20%
const CLOUD_TILT = 8;            // ruotata fino a 8 gradi; specchiata a caso
const CLOUD_CELL = [1100, 800];  // una nuvola ogni tanti px di room
const ALPHA = 0.24;             // il nero pieno della sagoma
// [§9.90, richiesta dell'autore] Il vento della partita, g.wind (0-1, a
// caso, state.js; si salva con le globali; i salvataggi di prima: 0,5).
// Le nuvole vanno da 0,8 a 1,5 px a passo (erano 0,32: troppo lente),
// verso ovest e un po' a sud, come cade la pioggia (effects.js rainStart,
// piu' inclinata col vento); erba, fiori e spighe ondeggiano di piu', piu'
// in fretta e un po' piegati (particles.js, Particles.wind).
export const WIND_SPEED = [0.8, 1.5];
const WIND_DIR = [-0.977, 0.215];
export const windLevel = (g) => Math.max(0, Math.min(1, g.wind ?? 0.5));
export const windSpeed = (g) => WIND_SPEED[0] + (WIND_SPEED[1] - WIND_SPEED[0]) * windLevel(g);
// [§9.95, richiesta dell'autore] Le pale dei mulini (alleato: barn, mul1;
// nemico: enemy_mulino, mub; 0,3 fotogrammi a passo [C]) girano piu' in
// fretta col vento: da MILL_SPEED[0] col vento minimo a MILL_SPEED[1] col
// massimo (vento medio, e salvataggi di prima: 0,32). Solo estetico.
export const MILL_SPEED = [0.3, 0.34];
export const millSpeed = (g) => MILL_SPEED[0] + (MILL_SPEED[1] - MILL_SPEED[0]) * windLevel(g);

// [§9.105, richiesta dell'autore] Gli alberi ondeggiano col vento (solo
// estetico: niente da salvare oltre a hitAt). Lo spostamento in px a
// TREE_SWAY.h px sopra la base del tronco (sprites.js drawSway: cresce col
// quadrato dell'altezza, la base e l'ombra restano ferme):
// - un'oscillazione lenta (periodo da period[0] passi col vento minimo a
//   period[1] col massimo), ampia da amp[0] ad amp[1] px, con una seconda
//   piu' veloce e piccola perche' non sia un pendolo; con la pioggia (cielo
//   coperto) rain volte piu' ampia;
// - la fase dipende dal punto della mappa: un'onda che passa verso ovest,
//   come il vento (WIND_DIR), cosi' gli alberi vicini si piegano quasi
//   insieme e le raffiche attraversano il bosco; piu' un po' di caso
//   dall'id, perche' due vicini non siano identici;
// - una piccola inclinazione costante verso ovest, da lean[0] a lean[1] px;
// - lo scossone sotto l'ascia: a ogni colpo del taglialegna (civilians.js
//   workTick, albero.hitAt) hit px che si smorzano in hitSteps passi.
// Sottile apposta: in un gioco di strategia il movimento chiama l'occhio.
export const TREE_SWAY = { h: 150, amp: [1.8, 4.5], period: [330, 200], rain: 1.4, lean: [0.3, 1.4], wave: [0.004, 0.0018],
                           hit: 5, hitSteps: 26 };
export const SWAY_OBJECTS = new Set(["albero", "albero_fake"]);
// [§9.107] ondeggia anche l'albero finito che sbiadisce (ma non perde foglie)
export const SWAY_DRAW = new Set([...SWAY_OBJECTS, "albero_morente"]);
const swayPeriod = (v) => TREE_SWAY.period[0] + (TREE_SWAY.period[1] - TREE_SWAY.period[0]) * v;
const swayPhase = (i, t, per) => 2 * Math.PI * t / per + i.x * TREE_SWAY.wave[0] + i.y * TREE_SWAY.wave[1] + (((i.swayId ?? i.id) * 0.618034) % 1) * 1.3;
export function treeSway(w, i) {
  const T = TREE_SWAY, v = windLevel(w.g), t = w._stepNo;
  const amp = (T.amp[0] + (T.amp[1] - T.amp[0]) * v) * (1 + (T.rain - 1) * (w.overcast || 0));
  const a = swayPhase(i, t, swayPeriod(v));
  let off = amp * (0.78 * dsin(a) + 0.22 * dsin(2.37 * a + (i.swayId ?? i.id)));
  off += (T.lean[0] + (T.lean[1] - T.lean[0]) * v) * Math.sign(WIND_DIR[0]);
  const dt = t - (i.hitAt ?? -1e9);
  if (dt >= 0 && dt < T.hitSteps) off += T.hit * (1 - dt / T.hitSteps) * dsin(dt * 0.95);
  return off;
}

// [§9.106, richiesta dell'autore] Foglie che cadono dagli alberi sullo
// schermo: ognuna del colore della chioma da cui cade (LEAF_RGB, misurato
// sugli sprite), portata dal vento (piu' vento: piu' foglie e piu' di
// traverso, verso ovest), che volteggia (direzione e orientamento che
// oscillano) e sparisce arrivata a terra. Nasce a meta' della chioma
// (LEAF.from: px sopra la base del tronco), non dalla cima. Di piu' quando la raffica piega
// l'albero (la stessa fase di treeSway), con la pioggia e a ogni colpo
// d'ascia (2-4 foglie). Categoria "grass" (opzione "Erba e fiori"), niente
// con la qualita' bassa (come l'ondeggiamento). Poche: ~0,5 foglie al
// secondo per 60 alberi in vista col vento minimo, ~4 col massimo.
export const LEAF = { rate: [0.00025, 0.0017], rain: 1.6, hit: [2, 4], life: [130, 190], size: [0.17, 0.25], from: [60, 105],
                      speed: [0.55, 0.8], windSpeed: 0.5, fall: 262, windTurn: 45 };
const LEAF_RGB = {
  alb1: [53, 93, 93, 151, 39, 70], alb2: [188, 221, 168, 203, 76, 110], alb3: [118, 179, 96, 162, 55, 98],
  alb4: [181, 213, 117, 175, 55, 96], alb5: [177, 208, 112, 153, 52, 85], alb6: [166, 193, 151, 180, 89, 118],
  alb7: [157, 194, 131, 182, 33, 74], alb8: [116, 158, 95, 135, 55, 81],
};
LEAF_RGB.alb1_F = LEAF_RGB.alb1;
const LEAF_TYPES = new Map();
export function leafType(spr, v) {
  const k = Math.round(v * 4), key = spr + k; // il vento a 5 gradini
  let t = LEAF_TYPES.get(key);
  if (!t) {
    const wv = k / 4, dir = LEAF.fall - LEAF.windTurn * wv;
    t = partType({
      shape: "leaf", size: [LEAF.size[0], LEAF.size[1], 0, 0], colour: { rgb: LEAF_RGB[spr] || LEAF_RGB.alb3 },
      alpha: [1, 1, 0], speed: [LEAF.speed[0] + LEAF.windSpeed * wv, LEAF.speed[1] + LEAF.windSpeed * wv, 0, 0.25],
      direction: [dir - 10, dir + 10, 0, 32], orientation: [0, 360, 2.4, 40, false], life: LEAF.life, wigglePeriod: [70, 110],
    });
    LEAF_TYPES.set(key, t);
  }
  return t;
}
const LEAVES = new WeakMap();
function leafSystem(w) {
  const P = w.particles;
  let s = LEAVES.get(w);
  if (!s || !P.exists(s.ps) || !P.systems.includes(s.ps)) { // dopo un caricamento: un altro
    s = { ps: P.systemCreate(-2e7, "grass") };
    s.em = P.emitterCreate(s.ps);
    LEAVES.set(w, s);
  }
  return s;
}
function leavesStep(w, cam) {
  const P = w.particles;
  if (!P || P.hidden.has("grass") || !w.sway || !cam) return;
  const v = windLevel(w.g), t = w._stepNo, per = swayPeriod(v);
  const rate = (LEAF.rate[0] + (LEAF.rate[1] - LEAF.rate[0]) * v) * (1 + (LEAF.rain - 1) * (w.overcast || 0));
  let S = null;
  for (const n of SWAY_OBJECTS) {
    // [§9.373] solo gli alberi nella vista (gli stessi, nello stesso ordine:
    // vrand); w.all per i mondi finti dei test
    const near = w.inRect ? w.inRect(n, cam.x - 60, cam.y + 40, cam.x + cam.w + 60, cam.y + cam.h + 160) : w.all(n);
    for (const tr of near) {
      if (!tr.alive || tr.visible === false || !onScreen(cam, tr.x, tr.y - 100, 60)) continue;
      let k = 0;
      if (tr.hitAt === t - 1 || tr.hitAt === t) { if (tr.leafHit !== tr.hitAt) { tr.leafHit = tr.hitAt; k = LEAF.hit[0] + Math.floor(vrand() * (LEAF.hit[1] - LEAF.hit[0] + 1)); } }
      const s = dsin(swayPhase(tr, t, per)), gust = 0.3 + 1.7 * (s > 0 ? s * s : 0);
      if (vrand() < rate * gust) k++;
      if (!k) continue;
      S = S || leafSystem(w);
      const top = treeSway(w, tr) * 0.35, type = leafType(tr.sprite_index, v);
      // [richiesta dell'autore] dalla meta' della chioma, non dalla cima
      P.region(S.em, tr.x - 40 + top, tr.x + 40 + top, tr.y - LEAF.from[1], tr.y - LEAF.from[0], "ellipse", "gaussian");
      P.burst(S.ps, S.em, type, k);
    }
  }
}

// [§9.84] Il cielo coperto (0-1, w.overcast): segue la pioggia, ogni passo
// di OVERCAST_EASE della distanza (il 99% in ~5 s). [§9.92] Si salva
// (snapshot.js): decide quando le gocce cominciano, e le gocce quando la
// pioggia spegne i fuochi; i salvataggi di prima ripartono dal valore giusto.
// [§9.91] Resta coperto finche' nascono gocce (`rain`, il sistema della
// pioggia: rain.level, effects.js rainStep): smesso di piovere, si
// rasserena solo quando le gocce sono calate fino a 0. Lo chiama
// manager.step, prima di rainStep.
const OVERCAST_EASE = 0.016;
export function overcastStep(w, rain = null) {
  const target = w.g.raining === 1 || (rain && rain.level > 0) ? 1 : 0;
  if (w.overcast === undefined) { w.overcast = target; return; }
  w.overcast += (target - w.overcast) * OVERCAST_EASE;
  if (Math.abs(target - w.overcast) < 0.002) w.overcast = target;
}

// numeri pseudo-casuali fissi per (stanza, indice): le nuvole sono sempre
// le stesse e dipendono solo dal tempo, niente da salvare
function hash(n) {
  n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
}
const roomSeed = (room) => { let h = 7; for (const ch of String(room)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

// Le nuvole della stanza: una sagoma per cella di una griglia larga (con un
// margine oltre la stanza, da cui rientrano col vento)
const CLOUDS = new Map();
function cloudsOf(w) {
  let c = CLOUDS.get(w);
  if (c && c.room === w.room) return c;
  const seed = roomSeed(w.room), list = [];
  const M = 1500, W = w.roomW + 2 * M, H = w.roomH + 2 * M;
  const nx = Math.max(1, Math.round(W / CLOUD_CELL[0])), ny = Math.max(1, Math.round(H / CLOUD_CELL[1]));
  let k = 0;
  for (let gy = 0; gy < ny; gy++) {
    for (let gx = 0; gx < nx; gx++) {
      const r = (j) => hash(seed + 7919 * (k * 16 + j));
      const s = CLOUD_SCALE[0] + r(3) * (CLOUD_SCALE[1] - CLOUD_SCALE[0]);
      const st = 1 + (r(4) * 2 - 1) * CLOUD_STRETCH;
      list.push({
        cx: (gx + r(0)) * (W / nx), cy: (gy + r(1)) * (H / ny),
        spr: CLOUD_SPRITES[Math.floor(r(2) * CLOUD_SPRITES.length)],
        sx: s * st * (r(5) < 0.5 ? -1 : 1), sy: s, rot: (r(6) * 2 - 1) * CLOUD_TILT,
      });
      k++;
    }
  }
  c = { room: w.room, list, W, H, M };
  CLOUDS.set(w, c);
  return c;
}

// La mappa dell'alpha di una sagoma (manifest dell'atlas, tools/05_atlas.py)
const GRIDS = new Map();
function gridOf(assets, spr) {
  let g = GRIDS.get(spr);
  if (g === undefined) {
    const s = assets && assets.sprites[spr];
    g = null;
    if (s && s.alpha) {
      const bin = atob(s.alpha.data), data = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
      g = { w: s.alpha.w, h: s.alpha.h, data, W: s.width, H: s.height, ox: s.origin[0], oy: s.origin[1] };
    }
    GRIDS.set(spr, g);
  }
  return g;
}

// Le nuvole vicine alla view, in coordinate di room:
// {spr, x, y, sx, sy, rot, a, c, s (coseno e seno della rotazione), g (mappa)}
export function cloudBlobs(w, cam) {
  const g = w.g;
  if (w.room === "menu") return [];
  const day = Math.max(0, 1 - 2 * Math.max(0, g.night || 0)); // a meta' tramonto sono gia' sparite
  const a = ALPHA * day * (1 - (w.overcast || 0)); // con la pioggia il cielo e' coperto: niente ombre nette
  if (a <= 0.003) return [];
  const C = cloudsOf(w), t = w._stepNo, v = windSpeed(g);
  const out = [];
  for (const cl of C.list) {
    const G = gridOf(w.assets, cl.spr);
    if (!G) continue;
    const x = ((cl.cx + WIND_DIR[0] * v * t) % C.W + C.W) % C.W - C.M;
    const y = ((cl.cy + WIND_DIR[1] * v * t) % C.H + C.H) % C.H - C.M;
    const rad = dhypot(G.W, G.H) / 2 * Math.max(Math.abs(cl.sx), cl.sy);
    if (x + rad < cam.x || x - rad > cam.x + cam.w || y + rad < cam.y || y - rad > cam.y + cam.h + 300) continue;
    const ang = -cl.rot * Math.PI / 180; // come drawSprite
    out.push({ spr: cl.spr, x, y, sx: cl.sx, sy: cl.sy, rot: cl.rot, a, c: dcos(ang), s: dsin(ang), g: G });
  }
  return out;
}

// Sul suolo: subito dopo di lui, prima di tutte le istanze
export function drawCloudShadows(d, blobs) {
  for (const b of blobs) d.spriteExt(b.spr, 0, b.x, b.y, b.sx, b.sy, b.rot, BLACK, b.a);
}

// Quanto resta di luce nel punto (x, y) (1 = niente ombra): lo stesso conto
// della miscela delle sagome nere sul suolo, (1 - a alpha) per ognuna, con
// l'alpha letta (bilineare) nella mappa della sagoma
export function shadeAt(blobs, x, y) {
  let k = 1;
  for (const b of blobs) {
    const dx = x - b.x, dy = y - b.y, G = b.g;
    // dal punto della room al pixel della sagoma (drawSprite al contrario)
    const px = (dx * b.c + dy * b.s) / b.sx + G.ox, py = (-dx * b.s + dy * b.c) / b.sy + G.oy;
    const gx = px / G.W * G.w - 0.5, gy = py / G.H * G.h - 0.5;
    if (gx <= -1 || gy <= -1 || gx >= G.w || gy >= G.h) continue;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const at = (i, j) => (i < 0 || j < 0 || i >= G.w || j >= G.h ? 0 : G.data[j * G.w + i]);
    const v = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
    if (v > 0) k *= 1 - b.a * v / 255;
  }
  return k;
}

// --------------------------------------------------- fumo e polvere

const PUFF = partType({
  sprite: "nubespr", size: [0.18, 0.26, 0.003, 0], colour: { rgb: [195, 215, 195, 215, 195, 215] },
  alpha: [0.55, 0.35, 0], speed: [0.45, 0.65, 0, 0], direction: [80, 100, 0, 6], life: [130, 180],
});
const COLLAPSE = partType({
  sprite: "nubespr", size: [0.35, 0.65, 0.004, 0], colour: { rgb: [150, 175, 125, 145, 95, 115] },
  alpha: [0.75, 0.45, 0], speed: [0.4, 1.6, -0.008, 0], direction: [0, 360, 0, 0], life: [100, 170],
});
const TRAIL = partType({
  sprite: "nubespr", size: [0.14, 0.22, 0.003, 0], colour: { rgb: [175, 195, 150, 170, 115, 135] },
  alpha: [0.5, 0], speed: [0.15, 0.45, 0, 0], direction: [0, 360, 0, 0], life: [40, 60],
});

// Cima del camino rispetto all'origine dell'edificio, per sprite: case del
// giocatore c1s, c2s, c4s, c6s (3 e 5 non hanno camino); [§9.93] case
// nemiche c2b, c6b (le altre hanno il tetto piatto senza camino), il centro
// citta' (cc_spr) e quello nemico (cc_b), che hanno il camino nello stesso
// punto. Gli altri edifici non hanno camini.
export const CHIMNEY = {
  c1s: [-2, -113], c2s: [21, -106], c4s: [-27, -120], c6s: [42, -128],
  c2b: [-6, -126], c6b: [58, -92], cc_spr: [-138, -141], cc_b: [-138, -141],
};
const CHIMNEY_OBJECTS = ["casa", "enemy_house", "centro", "enemy_centro"];

const onScreen = (cam, x, y, m = 200) => x > cam.x - m && x < cam.x + cam.w + m && y > cam.y - m && y < cam.y + cam.h + m;

// un sistema per i fumi (sopra tutto: escono dai tetti) e uno per la polvere
// in corsa (sotto tutte le istanze, a terra), creati alla prima occorrenza
const SYS = new WeakMap();
function systems(w) {
  let s = SYS.get(w);
  const P = w.particles;
  // (dopo un caricamento i sistemi sono altri: si ricreano)
  if (!s || !P.exists(s.smoke) || !P.systems.includes(s.smoke) || !P.systems.includes(s.trail)) {
    s = { smoke: P.systemCreate(-1e7, "fire"), trail: P.systemCreate(1e9, "fire") };
    s.em = P.emitterCreate(s.smoke); s.emT = P.emitterCreate(s.trail);
    SYS.set(w, s);
  }
  return s;
}

function puffAt(w, ps, em, type, x, y, n, rx = 2, ry = 2) {
  const P = w.particles;
  P.region(em, x - rx, x + rx, y - ry, y + ry, "ellipse", "gaussian");
  P.burst(ps, em, type, n);
}

// polvere e detriti di un crollo (grande: castello, monastero, centro, ...)
function collapseDust(w, i) {
  const P = w.particles, bb = w.bbox(i);
  const wdt = bb ? bb[2] - bb[0] : 200, big = wdt > 260;
  const ps = P.systemCreate(-i.y - 60, "fire");
  P.releaseWhenEmpty(ps);
  const em = P.emitterCreate(ps);
  const rx = Math.max(60, wdt * 0.45), ry = rx * 0.45;
  puffAt(w, ps, em, COLLAPSE, i.x, i.y - 30, big ? 26 : 12, rx, ry);
  for (let k = 0; k < (big ? 8 : 4); k++) {
    const m = w.create("sfx_mattone", i.x + (vrand() - 0.5) * rx * 1.4, i.y - 20 + (vrand() - 0.5) * ry * 1.4, { fx: true }); // §9.152
    m.speed = 1.5 + vrand() * 2; m.direction = vrand() * 360;
  }
}

// [§9.362] uno sbuffo alla base di un edificio che sta crollando (crumble.js),
// davanti allo sprite: un sistema per depth finche' ha particelle
const BASE_DUST = partType({
  sprite: "nubespr", size: [0.3, 0.55, 0.006, 0], colour: { rgb: [170, 195, 145, 165, 115, 135] },
  alpha: [0.95, 0.7, 0], speed: [0.2, 0.8, -0.008, 0], direction: [0, 180, 0, 0], life: [55, 95],
});
const CRUMBLES = new WeakMap(); // mondo -> Map depth -> { ps, em }
export function crumbleDust(w, cam, x, y, depth) {
  const P = w.particles;
  if (!P || P.hidden.has("fire") || !onScreen(cam, x, y)) return;
  let M = CRUMBLES.get(w);
  if (!M) CRUMBLES.set(w, (M = new Map()));
  for (const [k, s] of M) if (!s.ps.alive || !P.systems.includes(s.ps)) M.delete(k);
  let s = M.get(depth);
  if (!s) {
    s = { ps: P.systemCreate(depth, "fire") };
    P.releaseWhenEmpty(s.ps);
    s.em = P.emitterCreate(s.ps);
    M.set(depth, s);
  }
  puffAt(w, s.ps, s.em, BASE_DUST, x, y, 1, 10, 5);
}

// I crolli si riconoscono dalle rovine nuove (quelle della stanza al primo
// passo, o dopo un caricamento, no)
const RUINS = new WeakMap();
const RUIN_NAMES = new WeakMap(); // §9.373: una volta per mondo (i comportamenti si registrano all'avvio)
function ruinNames(w) {
  let l = RUIN_NAMES.get(w);
  if (!l) RUIN_NAMES.set(w, (l = Object.keys(w.behaviours).filter((n) => /ruin\d?$/.test(n))));
  return l;
}

// ------------------------------------------------ scintille delle miniere

// [§9.94, richiesta dell'autore] Al posto del luccichio dell'originale
// (miniera_blink: una stella bianca grande che compariva in un punto a caso
// attorno alla miniera e sfumava, disegnata nel Draw End, cioe' sopra la
// nebbia: si vedeva anche su una miniera ancora nel nero) scintille d'oro
// che nascono sulle venature gialle dello sprite (punti misurati
// sull'immagine, dall'origine; le miniere hanno tutte scala 1): stelle a
// quattro punte con un alone, che si accendono e si spengono girando un
// poco, piu' qualche granello dorato che sale.
// Additive, nella categoria "fire" ("Fiamme e scintille"). Un sistema per
// miniera alla sua depth (le unita' davanti la coprono; la nebbia sta
// sopra a tutte le particelle). Solo se la miniera e' stata vista e la
// scoperta copre tutto il suo riquadro: niente scintille dal bordo del nero.
export const VEINS = [[-26, -60], [-27, -47], [-26, -39], [-19, -38], [-7, -38], [43, -35], [44, -31],
  [-58, -18], [-41, -17], [-47, -15], [37, 1], [42, 3], [50, 3], [41, 9]];
// [§9.270] le venature degli altri stili della miniera (sprite dell'autore):
// 14 punti sul giallo di ognuno, sparsi (il piu' lontano dai gia' presi)
const VEINS_OF = {
  miniera: VEINS,
  miniera_b1: [[-32, -28], [-6, 5], [-61, -41], [-5, -33], [-33, 0], [-43, -42], [-17, -22], [-20, 6], [-21, -34], [-46, -30], [-52, -46], [-35, -37], [-53, -36], [-8, -24]],
  miniera_b2: [[-19, -36], [56, 4], [-66, -21], [46, -35], [-27, -62], [-44, -13], [40, 12], [-30, -47], [-57, -10], [41, -1], [-30, -36], [47, 6], [-25, -42], [-61, -16]],
  miniera_b3: [[-26, -15], [60, -21], [18, -40], [-63, -37], [-31, 26], [8, -7], [-30, -48], [-54, -10], [-37, 4], [-42, -30], [-10, -4], [19, -22], [-48, -45], [-62, -22]],
  miniera_b4: [[26, -15], [-37, 14], [-26, -55], [36, -62], [62, -32], [11, 20], [-2, -9], [25, -40], [47, -17], [24, 5], [45, -34], [3, -24], [37, -4], [12, -12]],
};
const GLINT = partType({ // la stella (forma "star", tools/05_atlas.py)
  shape: "star", size: [0.38, 0.52, -0.004, 0], orientation: [-12, 12, 0.6, 0],
  colour: { list: [0xe6fcff, 0x60d8ff] }, alpha: [0, 1, 0], life: [34, 54], additive: true,
});
const HALO = partType({ // e il suo alone, nello stesso punto
  shape: "flare", size: [0.14, 0.2, 0, 0], colour: { list: [0x80e0ff, 0x30a0ff] }, alpha: [0, 0.55, 0],
  life: [34, 54], additive: true,
});
const MOTE = partType({
  shape: "flare", size: [0.06, 0.09, 0, 0], colour: { rgb: [230, 255, 190, 225, 70, 120] },
  alpha: [0, 0.75, 0], speed: [0.12, 0.28, 0, 0.05], direction: [80, 100, 0, 8], life: [60, 100], additive: true,
});
const GLINT_EVERY = 18, MOTE_EVERY = 30; // in media, passi fra una nascita e l'altra per miniera

// La miniera e' del tutto scoperta? (sempre, senza nebbia)
export function mineSeen(w, i) {
  if (i.visible === false) return false;
  if (!w.fog || !fogActive(w)) return true;
  const F = w.fog, C = F.cell, bb = [i.x - 92, i.y - 82, i.x + 80, i.y + 35]; // lo sprite (172 x 117, origine 92, 82)
  const x0 = Math.max(0, Math.floor(bb[0] / C)), x1 = Math.min(F.gw - 1, Math.floor(bb[2] / C));
  const y0 = Math.max(0, Math.floor(bb[1] / C)), y1 = Math.min(F.gh - 1, Math.floor(bb[3] / C));
  for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) if (F.explored[gy * F.gw + gx] < 255) return false;
  return true;
}

const MINES = new WeakMap(); // miniera -> { ps, em }
function mineSparkles(w, cam) {
  const P = w.particles;
  for (const i of w.all("miniera_oro")) {
    if (!onScreen(cam, i.x, i.y)) continue;
    const g = vrand() * GLINT_EVERY < 1, m = vrand() * MOTE_EVERY < 1;
    if ((!g && !m) || !mineSeen(w, i)) continue;
    let s = MINES.get(i);
    if (!s || !s.ps.alive || !P.systems.includes(s.ps)) { // (dopo un caricamento i sistemi sono altri)
      s = { ps: P.systemCreate(i.depth - 1, "fire") };
      P.releaseWhenEmpty(s.ps);
      s.em = P.emitterCreate(s.ps);
      MINES.set(i, s);
    }
    const V = VEINS_OF[i.sprite_index] || VEINS, v = V[Math.floor(vrand() * V.length)];
    if (g) { P.create(s.ps, i.x + v[0], i.y + v[1], HALO, 1); P.create(s.ps, i.x + v[0], i.y + v[1], GLINT, 1); }
    if (m) puffAt(w, s.ps, s.em, MOTE, i.x + v[0], i.y + v[1] - 2, 1, 3, 2);
  }
}

// [§9.107, richiesta dell'autore] Come le foglie sotto l'ascia (§9.106), le
// altre risorse: a ogni colpo di piccone (civilians.js workTick: workHit,
// workKind, il punto colpito workX/workY, 30 px davanti al civile) saltano
// schegge di roccia (la forma "chip", tools/05_atlas.py) che ricadono a
// terra, con un filo di polvere; dalla miniera d'oro schegge piu' scure e,
// una volta su due, un luccichio dorato. Nei campi, a ogni colpo di falce
// (otherWorkTick), qualche pagliuzza che vola via portata dal vento. Numeri
// in WORK: n schegge (min, max), h px sopra il punto colpito. Solo i civili
// sullo schermo e visibili (quelli nemici nella nebbia no); pietra e oro
// nella categoria "fire" (fumo e polvere), la paglia in "grass" (le foglie).
export const WORK = { stone: { n: [4, 6], h: 18, dust: 1 }, gold: { n: [3, 4], h: 16, dust: 1, glint: 0.5 }, food: { n: [3, 4], h: 12 } };
const CHIP = (rgb) => partType({
  shape: "chip", size: [0.1, 0.17, 0, 0], colour: { rgb }, alpha: [1, 1, 0], speed: [1.4, 2.5, 0, 0],
  direction: [35, 145, 0, 0], gravity: [0.15, 270], orientation: [0, 360, 11, 0, false], life: [24, 34],
});
const CHIP_TYPES = {
  stone: CHIP([150, 190, 145, 182, 132, 168]), // il grigio caldo delle pietre
  gold: CHIP([112, 150, 98, 132, 78, 104]),    // la roccia scura della miniera
};
const CHIP_DUST = partType({
  sprite: "nubespr", size: [0.07, 0.11, 0.0025, 0], colour: { rgb: [170, 195, 160, 182, 135, 155] },
  alpha: [0.4, 0.22, 0], speed: [0.15, 0.4, 0, 0], direction: [60, 120, 0, 10], life: [40, 60],
});
const CHIP_GLINT = partType({
  shape: "star", size: [0.16, 0.24, -0.006, 0], orientation: [-15, 15, 0, 0], colour: { rgb: [250, 255, 205, 225, 90, 130] },
  alpha: [1, 0.8, 0], speed: [0.3, 0.8, 0, 0], direction: [40, 140, 0, 0], life: [12, 18], additive: true,
});
const CHAFF = partType({
  shape: "line", size: [0.15, 0.22, 0, 0], colour: { rgb: [238, 252, 226, 242, 168, 196] }, alpha: [1, 1, 0], // piu' chiara del grano
  speed: [0.6, 1.2, -0.006, 0.1], direction: [55, 125, 0, 14], gravity: [0.03, 270], orientation: [0, 360, 7, 0, false], life: [40, 60],
});
const WORKERS = ["ally_omino", "enemy_omino"];
const CHIPS = new WeakMap(); // civile -> { ps, em, cat }
function workChips(w, cam) {
  const P = w.particles, t = w._stepNo;
  for (const n of WORKERS) {
    for (const u of w.all(n)) {
      if (!(u.workHit === t || u.workHit === t - 1) || u.chipHit === u.workHit) continue;
      u.chipHit = u.workHit;
      const W = WORK[u.workKind], cat = u.workKind === "food" ? "grass" : "fire";
      if (!W || u.visible === false || P.hidden.has(cat) || !onScreen(cam, u.workX, u.workY, 60)) continue;
      let s = CHIPS.get(u);
      if (!s || s.cat !== cat || !P.exists(s.ps) || !P.systems.includes(s.ps)) { // (dopo un caricamento: un altro)
        s = { ps: P.systemCreate(0, cat), cat };
        P.releaseWhenEmpty(s.ps);
        s.em = P.emitterCreate(s.ps);
        CHIPS.set(u, s);
      }
      // sopra il civile e la risorsa colpita (le schegge le saltano davanti)
      s.ps.depth = Math.min(u.depth, -u.workY) - 2;
      const x = u.workX, y = u.workY - W.h, k = W.n[0] + Math.floor(vrand() * (W.n[1] - W.n[0] + 1));
      if (u.workKind === "food") { puffAt(w, s.ps, s.em, CHAFF, x, y, k, 12, 5); continue; }
      puffAt(w, s.ps, s.em, CHIP_TYPES[u.workKind], x, y, k, 5, 4);
      if (W.dust) puffAt(w, s.ps, s.em, CHIP_DUST, x, y + 6, W.dust, 4, 2);
      if (W.glint && vrand() < W.glint) puffAt(w, s.ps, s.em, CHIP_GLINT, x, y, 1, 4, 4);
    }
  }
}

const LAST = new WeakMap(); // posizione dell'ultimo sbuffo di polvere per unita'
const TRAILERS = ["ally_cavaliere", "enemy_cavaliere", "ally_ariete", "ally_catapulta", "enemy_ariete", "enemy_catapulta"];

// Un passo (app.js, dopo il mondo)
export function ambienceStep(w, cam) {
  if (w.particles) w.particles.wind = windLevel(w.g); // §9.90: erba e fiori
  const ms = millSpeed(w.g); // §9.95: le pale dei mulini
  for (const n of ["barn", "enemy_mulino"]) for (const m of w.all(n)) if (m.sprite_index === "mul1" || m.sprite_index === "mub") m.image_speed = ms;
  if (w.particles && !w.particles.hidden.has("fire")) mineSparkles(w, cam); // §9.94 (anche nel menu)
  leavesStep(w, cam); // §9.106 (anche nel menu)
  if (w.particles) workChips(w, cam); // §9.107 (anche nel menu)
  if (w.room === "menu" || !w.particles) return;
  const P = w.particles, t = w._stepNo;
  // crolli
  let seen = RUINS.get(w);
  const fresh = !seen;
  if (fresh) { seen = new Set(); RUINS.set(w, seen); }
  for (const n of ruinNames(w)) {
    for (const r of w.all(n)) {
      if (seen.has(r)) continue;
      seen.add(r);
      if (!fresh && onScreen(cam, r.x, r.y, 400)) collapseDust(w, r);
    }
  }
  if (P.hidden.has("fire")) return;
  const S = systems(w);
  // camini: uno sbuffo ogni ~50-70 passi per edificio (fase diversa per
  // edificio); il camino dallo sprite (le case della mappa non hanno tipo).
  // Quelli nemici solo una volta visti (visible, enemybuild.js)
  for (const n of CHIMNEY_OBJECTS) {
    for (const h of w.all(n)) {
      const c = CHIMNEY[h.sprite_index];
      if (!c || h.onfire === 1 || h.visible === false) continue;
      if ((t + h.id * 37) % (50 + (h.id % 21)) !== 0) continue;
      const x = h.x + c[0], y = h.y + c[1];
      if (onScreen(cam, x, y)) puffAt(w, S.smoke, S.em, PUFF, x, y - 4, 1);
    }
  }
  // polvere in corsa: uno sbuffo ogni 18 px percorsi
  for (const n of TRAILERS) {
    for (const u of w.all(n)) {
      if (!u.alive || u.visible === false) continue;
      const l = LAST.get(u);
      if (!l) { LAST.set(u, [u.x, u.y]); continue; }
      const d = dhypot(u.x - l[0], u.y - l[1]);
      if (d < 18) continue;
      l[0] = u.x; l[1] = u.y;
      if (d > 120 || !onScreen(cam, u.x, u.y)) continue; // un salto (nata altrove, caricamento)
      const big = !n.endsWith("cavaliere");
      puffAt(w, S.trail, S.emT, TRAIL, u.x, u.y + (big ? 20 : 8), big ? 2 : 1, big ? 30 : 10, big ? 10 : 4);
    }
  }
}
