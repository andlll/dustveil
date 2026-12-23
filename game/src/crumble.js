// [§9.362, richiesta dell'autore] Il crollo degli edifici distrutti: lo
// sprite trema, poi scende sempre piu' in fretta, tagliato lungo la linea
// dove tocca terra (il "piede", tools/05_atlas.py), con la polvere alla
// base, e intanto sfuma; sotto compare la rovina. Prima l'edificio spariva di
// colpo. Anche le mura nuove (cinta.js: pezzi, torrette, porte, palizzate),
// tagliate lungo il bordo davanti della loro pianta, con la loro ombra.
//
// E' solo disegno: l'edificio e' gia' distrutto (celle libere, rovina
// creata), qui se ne tiene l'immagine. Niente istanze ne' numeri a caso
// della partita: non tocca salvataggi, registro dei comandi e partita a due.

import { packColor, shadeColor } from "./gl.js";
import { dsin } from "./dmath.js"; // §9.152
import { vrand } from "./rng.js";
import { crumbleShape } from "./cinta.js";
import { drawItems, shadowItems, footFront } from "./cintadraw.js";

export const CRUMBLE = {
  shake: 10,           // passi in cui trema prima di scendere
  small: 55, big: 95,  // passi della discesa (edifici alti fino a hSmall px, da hBig px in su)
  hSmall: 150, hBig: 400,
  slow: 0.25,          // velocita' all'inizio della discesa rispetto alla media, poi accelera
  wiggle: 3.5,         // px di oscillazione in cima (alla base un terzo)
  ruinIn: [0.1, 0.6],  // la rovina compare in questa parte del crollo
  dustEvery: 4,        // passi fra uno sbuffo e l'altro alla base
};

const LIST = new WeakMap(); // mondo -> crolli in corso
export const crumbling = (w) => LIST.get(w) || [];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Un edificio distrutto e visto (app.js, hooks.destroyed)
export function startCrumble(w, i) {
  if (i.ck) { startCinta(w, i); return; }
  if (!i.persistentDraw || !i.sprite_index || i.image_angle || i.image_xscale !== 1 || i.image_yscale !== 1) return;
  // (il blu del giocatore 2: la tabella vale solo mentre lo disegna il mondo)
  const spr = (i.object.startsWith("p2_") && w.p2Sprites && w.p2Sprites[i.sprite_index]) || i.sprite_index;
  const s = w.assets.sprites[spr];
  if (!s || !s.piede || !s.piede.y) return;
  const n = s.frames.length, f = s.frames[((Math.floor(i.image_index) % n) + n) % n];
  if (!f) return;
  const P = s.piede;
  add(w, { inst: i, spr, index: i.image_index, x: i.x, y: i.y, depth: i.depth, colour: i.image_blend, alpha: i.image_alpha,
           H: Math.max(...P.y) - f.trim[1],
           feet: P.y.map((y, j) => [i.x - s.origin[0] + P.x + j * P.step, i.y - s.origin[1] + y]) });
}

function add(w, c) {
  const C = CRUMBLE, k = clamp01((c.H - C.hSmall) / (C.hBig - C.hSmall));
  if (!LIST.has(w)) LIST.set(w, []);
  LIST.get(w).push(Object.assign(c, { t: 0, fall: Math.round(C.small + (C.big - C.small) * k), phase: vrand() * 6.28 }));
}

// Un pezzo delle mura nuove: disegnato da cintadraw.js, senza rovina
function startCinta(w, i) {
  const q = crumbleShape(w, i);
  if (!q) return;
  const { planes, points } = footFront(q.foot);
  add(w, { inst: i, net: q.net, planes, feet: points, H: q.H, x: i.x, y: i.y });
}

// La parte di discesa passata (0..1): e' anche quanto e' sfumato
const progress = (c) => clamp01((c.t - CRUMBLE.shake) / c.fall);
// L'oscillazione in cima, px: cresce nel tremito e resta fino in fondo
const sway = (c) => CRUMBLE.wiggle / 1.5 * Math.min(1, c.t / CRUMBLE.shake) * (dsin(c.t * 0.9 + c.phase) + 0.5 * dsin(c.t * 1.57));

// Un passo (app.js): dust(x, y, depth) uno sbuffo di polvere (ambience.js)
export function crumbleStep(w, dust) {
  const L = LIST.get(w);
  if (!L || !L.length) return;
  for (const c of L) {
    c.t++;
    if (c.t % CRUMBLE.dustEvery === 0 && c.t < CRUMBLE.shake + c.fall * 0.85) {
      // qualche punto a caso del piede, di piu' se l'edificio e' largo
      for (let k = Math.max(3, Math.round(c.feet.length / 8)); k > 0; k--) {
        const [x, y] = c.feet[Math.floor(vrand() * c.feet.length)];
        // (le mura sono lunghe: la depth dal punto, a fasce di 24 px)
        dust(x, y - 2, c.net ? -Math.ceil(y / 24) * 24 - 1 : c.depth - 1);
      }
    }
  }
  LIST.set(w, L.filter((c) => c.t < CRUMBLE.shake + c.fall));
}

// Quanto e' sceso (0..1) un crollo al passo t
export function crumbleFall(c) {
  const t = progress(c), k = CRUMBLE.slow;
  return t * (k + (1 - k) * t);
}

// L'opacita' di una rovina mentre il suo edificio crolla (world.js draw), 1
// se non ce n'e' uno: la rovina e' creata nello stesso punto
export function ruinAlpha(w, i) {
  for (const c of crumbling(w)) {
    if (c.x !== i.x || c.y !== i.y || !/ruin\d?$/.test(i.object)) continue;
    const [a, b] = CRUMBLE.ruinIn, t = progress(c);
    return clamp01((t - a) / (b - a));
  }
  return 1;
}

// world.drawExtras: gli edifici che crollano, fra le istanze
export function crumbleExtras(w, cam, out) {
  for (const c of crumbling(w)) {
    if (c.net) {
      const view = [cam.x - 50, cam.y - 50, cam.x + cam.w + 50, cam.y + cam.h + 50];
      drawItems(c.net, w.assets, view, out, 0xffffff, 1 - progress(c), { dx: sway(c) * 0.6, dy: crumbleFall(c) * c.H, planes: c.planes });
    } else out.push({ depth: c.depth, inst: c.inst, x: c.x, y: c.y, fn: (r) => drawCrumble(r, w.assets, c) });
  }
  return out;
}
// le ombre delle mura che crollano, nello strato delle altre (null: nessuna)
export function crumbleShadows(w) {
  const L = crumbling(w).filter((c) => c.net && w.shown(c.inst));
  return L.length ? (view, out) => { for (const c of L) shadowItems(c.net, w.assets, view, out, 1 - progress(c)); } : null;
}

// Una striscia per tratto del piede: la parte alta scesa di d px e tagliata
// lungo il piede; l'ombra a terra (sotto il piede) ferma, che sfuma.
function drawCrumble(r, assets, c) {
  const fr = assets.frame(c.spr, c.index);
  if (!fr) return;
  const { s, f, tex } = fr, P = s.piede;
  const [tx, ty, tw, th] = f.trim, [u, v, uw, vh] = f.rect;
  const ku = uw / tw, kv = vh / th;
  const X = c.x - s.origin[0], Y = c.y - s.origin[1];
  const p = crumbleFall(c), d = p * (c.H + 2), t = progress(c);
  const lit = (k) => (r.shade !== 1 ? shadeColor(k, r.shade) : k); // quadUV non ombreggia
  const body = lit(packColor(c.colour, c.alpha * (1 - t)));
  // l'oscillazione e' lineare in y (alla base un terzo),
  // cosi' le strisce restano parallelogrammi senza cuciture
  const amp = sway(c);
  const base = ty + c.H;
  const off = (y) => amp * (1 / 3 + 2 / 3 * (base - y) / c.H);
  const last = P.y.length - 1;
  const foot = (x) => { // il piede a x, anche oltre i suoi capi (gli altri fotogrammi del mulino)
    const q = Math.max(0, Math.min(last, (x - P.x) / P.step)), j = Math.min(last - 1, Math.floor(q));
    return j < 0 ? P.y[0] : P.y[j] + (P.y[j + 1] - P.y[j]) * (q - j);
  };
  const U = (x) => u + (x - tx) * ku, V = (y) => v + (y - ty) * kv;
  for (let x0 = tx; x0 < tx + tw; x0 += P.step) {
    const x1 = Math.min(tx + tw, x0 + P.step);
    const g0 = Math.min(ty + th, foot(x0)), g1 = Math.min(ty + th, foot(x1));
    const top = ty + d, a0 = Math.min(top, g0), a1 = Math.min(top, g1);
    if (a0 < g0 || a1 < g1) {
      r.quadUV(tex, X + x0 + off(a0), Y + a0, U(x0), V(a0 - d), X + x1 + off(a1), Y + a1, U(x1), V(a1 - d),
               X + x1 + off(g1), Y + g1, U(x1), V(g1 - d), X + x0 + off(g0), Y + g0, U(x0), V(g0 - d), body);
    }
    if (g0 < ty + th || g1 < ty + th) {
      r.quadUV(tex, X + x0, Y + g0, U(x0), V(g0), X + x1, Y + g1, U(x1), V(g1),
               X + x1, Y + ty + th, U(x1), V(ty + th), X + x0, Y + ty + th, U(x0), V(ty + th), body);
    }
  }
}
