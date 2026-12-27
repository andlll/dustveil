// Sistemi di particelle "alla GameMaker" (part_system_*, part_type_*,
// part_emitter_*), per portare riga per riga il codice che li usa: pioggia,
// fuoco degli edifici e delle frecce, bracieri, erba e spighe, semi.
//
// Semantica [I, runner GMS 1.x e export HTML5, da confermare a occhio]:
// - un tipo ha intervalli [min, max] da cui ogni particella pesca alla
//   nascita (vita, dimensione, velocita', direzione, orientamento), piu'
//   incrementi per passo e un "wiggle" (oscillazione attorno al valore);
// - colore e alpha: 1 valore fisso, 2 o 3 valori interpolati sulla vita;
//   colour_mix e colour_rgb pescano un colore fisso alla nascita;
// - gravita': si somma come vettore al moto a ogni passo;
// - il sistema si aggiorna da solo una volta per passo (prima le emissioni
//   continue, poi il moto) e si disegna da solo alla sua depth, dalle
//   particelle piu' vecchie alle piu' nuove; blend additivo per tipo;
// - stream di n per passo: n<0 vuol dire una particella con probabilita'
//   1/|n|; un n frazionario positivo nel runner HTML5 vale ceil(n) (il ciclo
//   e' `for (i=0; i<n; i++)`);
// - regioni dell'emettitore: rettangolo, ellisse, rombo, linea;
//   distribuzione lineare, gaussiana (piu' fitta al centro), gaussiana
//   inversa (piu' fitta ai bordi);
// - le forme interne (pt_shape_flare, line, pixel) sono texture 64x64:
//   dimensione 1 = 64 px. Qui stanno nell'atlas gui (tools/05_atlas.py).
//
// Le particelle sono oggetti riciclati da un'unica riserva comune a tutti i
// sistemi (niente allocazioni durante il gioco); ogni sistema le tiene in
// ordine di nascita.
//
// Opzioni grafiche (menu di pausa): ogni sistema ha una categoria (`cat`:
// "rain", "grass", "fire"); i sistemi di una categoria spenta non si
// aggiornano e non si disegnano (le particelle restano dove sono e
// ricompaiono riaccendendola). Solo estetica: il gioco non legge mai le
// particelle.

import { lengthdirX, lengthdirY, pointDirection } from "./gm.js";
import { mergeColour } from "./colours.js";
import { drawSprite } from "./sprites.js";
import { dcos, dhypot, dsin } from "./dmath.js"; // §9.152
import { vrand } from "./rng.js"; // §9.152

// star: §9.94, le scintille delle miniere (tools/05_atlas.py)
const SHAPES = { flare: "__pt_flare", line: "__pt_line", pixel: "__pt_pixel", ring: "__pt_ring", star: "__pt_star", leaf: "__pt_leaf", // leaf: §9.106
                 chip: "__pt_chip" }; // chip: §9.107, le schegge sotto il piccone
const TAU = Math.PI * 2, DEG = Math.PI / 180;
// [§9.90] Il vento (Particles.wind, 0-1, ambience.js) sulle piante: i tipi
// con l'orientamento che oscilla (wiggle) e non relativo alla direzione, cioe'
// erba, spighe, fiori, germogli (nessun altro tipo oscilla cosi'; anche nei
// salvataggi di prima). Col vento massimo l'oscillazione e' SWAY_AMP volte
// piu' ampia e SWAY_RATE volte piu' rapida, e le piante si piegano verso
// ovest (dove va il vento) di SWAY_LEAN volte l'ampiezza. Con wind 0 come
// prima. [§9.94, richiesta dell'autore] col vento forte era troppo e
// distraeva: erano 1,6, 1,6 e 0,75.
const SWAY_AMP = 1.3, SWAY_RATE = 1.3, SWAY_LEAN = 0.45;

const rand = (a, b) => a + vrand() * (b - a);

// [§9.373, ottimizzazione] I sistemi fermi. Quasi tutte le particelle di una
// partita sono erba, fiori e spighe: nate una volta, non si muovono piu' e
// invecchiano soltanto (l'oscillazione si calcola disegnando, dall'eta'). In
// una schermaglia sono decine di migliaia in ~2000 fasce, e scorrerle tutte a
// ogni passo e a ogni fotogramma era la spesa piu' grande del gioco. Un
// sistema senza emettitori con sole particelle ferme "dorme": un passo gli
// aggiunge solo un'eta' da recuperare (LAG), per i LEFT passi in cui nessuna
// puo' morire, e il riquadro che le contiene tutte (BOX) lo scarta intero se
// e' fuori dalla view. Le eta' si recuperano prima di disegnarlo e di
// salvare (syncAll). Chi tocca le particelle di un sistema da fuori lo
// sveglia prima (wake). Chiavi Symbol: i salvataggi non le vedono.
const LAG = Symbol("lag"), LEFT = Symbol("left"), BOX = Symbol("box");
// un tipo che cambia qualcosa a ogni passo (l'oscillazione della direzione
// conta solo con una velocita')
const moves = (t) => !!(t.size[2] || t.orientation[2] || t.speed[2] || t.speed[3] || t.direction[2] || t.gravity[0]);

// Tipo di particella: le proprieta' hanno i nomi delle funzioni part_type_*.
// size/speed/direction/orientation: [min, max, incr, wiggle(, relativo)].
export function partType(p = {}) {
  return {
    shape: null, sprite: null,
    size: [1, 1, 0, 0], scale: [1, 1],
    orientation: [0, 0, 0, 0, false],
    colour: null, alpha: [1],
    speed: [0, 0, 0, 0], direction: [0, 0, 0, 0], gravity: [0, 270],
    life: [100, 100], additive: false,
    ...p,
  };
}

// Valore in [0,1] con la distribuzione dell'emettitore [I]
function distr(kind) {
  if (kind === "gaussian") return (vrand() + vrand() + vrand()) / 3;
  if (kind === "invgaussian") {
    const v = (vrand() + vrand() + vrand()) / 3;
    return v < 0.5 ? v + 0.5 : v - 0.5;
  }
  return vrand();
}

export class Particles {
  constructor() {
    this.hidden = new Set(); // categorie spente
    this.density = {};       // categoria -> frazione disegnata (§7.15 G5)
    this.systems = [];
    this.pool = [];
    this.seq = 0;
    this.count = 0; // particelle vive, per la diagnostica
    this.wind = 0;  // §9.90
    // [§9.237] l'oscillazione delle piante: ampiezza e rapidita' (1: quella
    // del gioco; l'editor la calma per le icone del bouquet)
    this.swayAmp = 1; this.swayRate = 1;
  }

  // ------------------------------------------------------------ sistemi

  systemCreate(depth = 0, cat = null) {
    // automatic: si aggiorna da solo; autoDraw: si disegna da solo alla sua
    // depth (part_system_automatic_update / _draw)
    const ps = { id: ++this.seq, depth, cat, parts: [], emitters: [], alive: true, automatic: true, autoDraw: true, release: false };
    this.systems.push(ps);
    return ps;
  }

  systemDestroy(ps) {
    if (!ps || !ps.alive) return;
    ps.alive = false;
    for (const q of ps.parts) this.pool.push(q);
    this.count -= ps.parts.length;
    ps.parts.length = 0;
    ps.emitters.length = 0;
    this._rouse(ps);
  }

  systemClear(ps) {
    if (!ps || !ps.alive) return;
    for (const q of ps.parts) this.pool.push(q);
    this.count -= ps.parts.length;
    ps.parts.length = 0;
    this._rouse(ps);
  }

  // [§9.373] le eta' arretrate di un sistema che dorme (continua a dormire)
  _sync(ps) {
    const lag = ps[LAG];
    if (!lag) return;
    ps[LAG] = 0;
    const parts = ps.parts;
    for (let k = 0; k < parts.length; k++) parts[k].age += lag;
  }
  syncAll() { for (const ps of this.systems) this._sync(ps); }
  _rouse(ps) { ps[LAG] = 0; ps[LEFT] = 0; ps[BOX] = null; }
  // da chiamare prima di toccare le particelle di un sistema da fuori
  // (posizioni, vita, tipo, l'elenco)
  wake(ps) {
    if (!ps[LEFT] && !ps[BOX]) return;
    this._sync(ps);
    this._rouse(ps);
  }
  // il sistema si addormenta per `left` passi: il riquadro di quello che
  // puo' disegnare (la posizione piu' il raggio per eccesso di draw, col
  // massimo dell'oscillazione della misura)
  _rest(ps, left) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, rad = 0;
    for (const q of ps.parts) {
      const t = q.t, m = 96 * (Math.abs(q.size) + 1.01 * Math.abs(t.size[3])) * Math.max(Math.abs(t.scale[0]), Math.abs(t.scale[1]));
      if (q.x < x0) x0 = q.x;
      if (q.x > x1) x1 = q.x;
      if (q.y < y0) y0 = q.y;
      if (q.y > y1) y1 = q.y;
      if (m > rad) rad = m;
    }
    rad += 1;
    ps[LAG] = 0;
    ps[LEFT] = left;
    ps[BOX] = [x0 - rad, y0 - rad, x1 + rad, y1 + rad];
  }
  _outside(ps, cam) {
    const b = ps[BOX];
    return !!b && (b[2] < cam.x || b[0] > cam.x + cam.w || b[3] < cam.y || b[1] > cam.y + cam.h);
  }

  exists(ps) { return !!ps && ps.alive; }

  // [Deviazione, solo memoria] un sistema creato per un solo burst e mai
  // distrutto (la fiammata delle frecce incendiarie) sparisce quando non ha
  // piu' particelle, invece di restare vuoto per sempre.
  releaseWhenEmpty(ps) { ps.release = true; }

  // [Richiesta dell'autore, §8.17] Divide le particelle di un sistema in
  // fasce orizzontali alte h px: un sistema per fascia, a depth -y della
  // meta' della fascia (al piu' h/2 px di scarto dalla depth -y di ogni
  // particella). Cosi' le particelle piu' in basso di un'unita' si disegnano
  // dopo di lei e la coprono. Il sistema di partenza si toglie; restituisce
  // i sistemi delle fasce, dall'alto in basso.
  bands(ps, h) {
    this.wake(ps); // §9.373
    const by = new Map();
    for (const q of ps.parts) {
      const k = Math.floor(q.y / h);
      let l = by.get(k);
      if (!l) by.set(k, (l = []));
      l.push(q);
    }
    ps.parts.length = 0;
    this.systemDestroy(ps);
    return [...by.keys()].sort((a, b) => a - b).map((k) => {
      const s = this.systemCreate(-(k * h + h / 2), ps.cat);
      s.parts.push(...by.get(k));
      return s;
    });
  }

  // ----------------------------------------------------------- emettitori

  emitterCreate(ps) {
    const em = { x1: 0, x2: 0, y1: 0, y2: 0, shape: "rectangle", distr: "linear", type: null, n: 0 };
    if (ps && ps.alive) { this.wake(ps); ps.emitters.push(em); }
    return em;
  }

  region(em, x1, x2, y1, y2, shape = "rectangle", dist = "linear") {
    Object.assign(em, { x1, x2, y1, y2, shape, distr: dist });
  }

  stream(em, type, n) { em.type = type; em.n = n; }

  burst(ps, em, type, n) {
    if (!ps || !ps.alive) return;
    for (let k = 0; k < n; k++) {
      const [x, y] = this._point(em);
      this._spawn(ps, type, x, y);
    }
  }

  // part_particles_create
  create(ps, x, y, type, n) {
    if (!ps || !ps.alive) return;
    for (let k = 0; k < n; k++) this._spawn(ps, type, x, y);
  }

  _point(em) {
    const { x1, x2, y1, y2 } = em;
    if (em.shape === "line") {
      const t = distr(em.distr);
      return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
    }
    for (let tries = 0; tries < 20; tries++) {
      const u = distr(em.distr), v = distr(em.distr);
      const dx = u * 2 - 1, dy = v * 2 - 1;
      if (em.shape === "ellipse" && dx * dx + dy * dy > 1) continue;
      if (em.shape === "diamond" && Math.abs(dx) + Math.abs(dy) > 1) continue;
      return [x1 + u * (x2 - x1), y1 + v * (y2 - y1)];
    }
    return [(x1 + x2) / 2, (y1 + y2) / 2];
  }

  _spawn(ps, t, x, y) {
    this.wake(ps); // §9.373
    const q = this.pool.pop() || {};
    q.t = t;
    q.x = x; q.y = y;
    q.age = 0;
    q.life = rand(t.life[0], t.life[1]);
    q.size = rand(t.size[0], t.size[1]);
    q.speed = rand(t.speed[0], t.speed[1]);
    q.dir = rand(t.direction[0], t.direction[1]);
    q.ang = rand(t.orientation[0], t.orientation[1]);
    q.ph = vrand();             // fase del wiggle
    // periodo del wiggle in passi [I]; [§9.61] wigglePeriod: [min, max] del tipo
    q.per = t.wigglePeriod ? rand(t.wigglePeriod[0], t.wigglePeriod[1]) : 16 + 16 * vrand();
    const c = t.colour;
    q.col = c && c.mix ? mergeColour(c.mix[0], c.mix[1], vrand())
      : c && c.rgb ? (Math.round(rand(c.rgb[0], c.rgb[1])) | (Math.round(rand(c.rgb[2], c.rgb[3])) << 8)
                      | (Math.round(rand(c.rgb[4], c.rgb[5])) << 16))
      : 0xffffff;
    ps.parts.push(q);
    this.count++;
  }

  // -------------------------------------------------------------- passo

  _wig(q, amount) {
    return amount ? amount * dsin(TAU * (q.age / q.per + q.ph)) : 0;
  }

  // orientamento disegnato: wiggle, direzione se relativo, vento (§9.90)
  angle(q) {
    const t = q.t, ow = t.orientation[3], plant = !t.orientation[4] && ow, k = plant ? this.wind : 0;
    if (!k && (!plant || (this.swayAmp === 1 && this.swayRate === 1))) return q.ang + this._wig(q, ow) + (t.orientation[4] ? q.dir : 0);
    const amp = (1 + (SWAY_AMP - 1) * k) * this.swayAmp, rate = (1 + (SWAY_RATE - 1) * k) * this.swayRate;
    return q.ang + ow * (SWAY_LEAN * k + amp * dsin(TAU * (q.age * rate / q.per + q.ph)));
  }

  step() {
    let anyDead = false;
    for (const ps of this.systems) {
      if (!ps.alive) { anyDead = true; continue; }
      if (!ps.automatic || this.hidden.has(ps.cat)) continue;
      if (ps[LEFT] > 0) { ps[LEFT]--; ps[LAG]++; continue; } // §9.373: dorme
      if (ps[BOX]) this.wake(ps);
      for (const em of ps.emitters) {
        if (!em.type || !em.n) continue;
        if (em.n < 0) { if (vrand() * -em.n < 1) this.burst(ps, em, em.type, 1); }
        else this.burst(ps, em, em.type, Math.ceil(em.n));
      }
      const parts = ps.parts;
      // §9.373: i passi prima che ne muoia una (0: qualcuna si muove)
      let n = 0, left = ps.emitters.length ? 0 : Infinity;
      for (let k = 0; k < parts.length; k++) {
        const q = parts[k], t = q.t;
        q.age++;
        if (q.age >= q.life) { this.pool.push(q); this.count--; continue; }
        if (t.size[2]) { q.size += t.size[2]; if (q.size < 0) q.size = 0; }
        if (t.orientation[2]) q.ang += t.orientation[2];
        if (t.speed[2]) { q.speed += t.speed[2]; if (q.speed < 0) q.speed = 0; }
        if (t.direction[2]) q.dir += t.direction[2];
        if (t.gravity[0]) {
          const vx = lengthdirX(q.speed, q.dir) + lengthdirX(t.gravity[0], t.gravity[1]);
          const vy = lengthdirY(q.speed, q.dir) + lengthdirY(t.gravity[0], t.gravity[1]);
          q.speed = dhypot(vx, vy);
          q.dir = pointDirection(0, 0, vx, vy);
        }
        if (q.speed || t.speed[3]) {
          const sp = q.speed + this._wig(q, t.speed[3]), dir = q.dir + this._wig(q, t.direction[3]);
          q.x += lengthdirX(sp, dir);
          q.y += lengthdirY(sp, dir);
        }
        if (left > 0) left = q.speed || moves(t) ? 0 : Math.min(left, q.life - q.age);
        parts[n++] = q;
      }
      parts.length = n;
      if (n && left > 1) this._rest(ps, Math.ceil(left) - 1);
      if (ps.release && !n) { ps.alive = false; anyDead = true; }
    }
    if (anyDead) this.systems = this.systems.filter((ps) => ps.alive);
  }

  // ------------------------------------------------------------ disegno

  // Sistemi da disegnare da soli, in ordine di depth (piu' alta prima; a
  // pari depth in ordine di creazione). `cam`: senza quelli che dormono
  // fuori dalla view (§9.373).
  sorted(cam = null) {
    return this.systems.filter((ps) => ps.autoDraw && ps.parts.length && !this.hidden.has(ps.cat) && !(cam && this._outside(ps, cam)))
      .sort((a, b) => b.depth - a.depth || a.id - b.id);
  }

  // part_system_drawit / disegno automatico. `cam` per scartare cio' che e'
  // fuori dalla view.
  draw(ps, r, assets, cam) {
    if (!ps || !ps.alive || !ps.parts.length || this.hidden.has(ps.cat)) return;
    if (this._outside(ps, cam)) return; // §9.373
    this._sync(ps);
    const x0 = cam.x, y0 = cam.y, x1 = cam.x + cam.w, y1 = cam.y + cam.h;
    // [§7.15 G5] densita' della categoria (opzione Qualita'): si disegna
    // sempre lo stesso sottoinsieme, scelto dalla fase del wiggle
    // (uniforme in [0, 1) e fissata alla nascita), quindi niente sfarfallio
    const dens = this.density[ps.cat] ?? 1;
    let blend = null;
    for (const q of ps.parts) {
      if (dens < 1 && q.ph >= dens) continue;
      const t = q.t;
      const size = q.size + this._wig(q, t.size[3]);
      // raggio per eccesso: le forme sono 64x64, gli sprite fino a ~128
      const rad = 96 * size * Math.max(Math.abs(t.scale[0]), Math.abs(t.scale[1]));
      if (q.x + rad < x0 || q.x - rad > x1 || q.y + rad < y0 || q.y - rad > y1) continue;
      const want = t.additive ? "add" : "normal";
      if (want !== blend) { r.setBlend(want); blend = want; }
      const f = q.age / q.life;
      const c = t.colour;
      let col = q.col;
      if (c && c.list) col = lerpList(c.list, f, mergeColour);
      const a = t.alpha.length === 1 ? t.alpha[0] : lerpList(t.alpha, f, (u, v, k) => u + (v - u) * k);
      if (a <= 0) continue;
      const ang = this.angle(q);
      const name = t.sprite ? t.sprite : SHAPES[t.shape];
      let x = q.x, y = q.y;
      // [§9.237, richiesta dell'autore: "sui fili d'erba deve fare perno alla
      // base e non al centro"] pivot "base": la forma (la linea, larga 64 px
      // con l'origine in mezzo) gira attorno alla sua estremita' di sotto
      // com'era alla nascita (q.ang), non attorno al centro; ferma, e' dov'era
      if (t.pivot === "base" && ang !== q.ang) {
        const L = 32 * size * t.scale[0], a0 = q.ang * DEG, a1 = ang * DEG;
        x += L * (dcos(a1) - dcos(a0)); y -= L * (dsin(a1) - dsin(a0));
      }
      drawSprite(r, assets, name, 0, x, y, size * t.scale[0], size * t.scale[1], ang, col, Math.min(1, a));
    }
    if (blend !== "normal") r.setBlend("normal");
  }
}

// 1, 2 o 3 valori lungo la vita (part_type_colour1/2/3, alpha1/2/3)
function lerpList(list, f, lerp) {
  if (list.length === 1) return list[0];
  if (list.length === 2) return lerp(list[0], list[1], f);
  return f < 0.5 ? lerp(list[0], list[1], f * 2) : lerp(list[1], list[2], f * 2 - 1);
}
