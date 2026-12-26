// Assedio e fuoco: ariete e catapulta alleati e nemici, i proiettili della
// catapulta (catapulta_bullet, b_catapulta_bullet), gli effetti dei colpi
// (sfx_mattone, sfx_erba, sfx_sangue), le frecce incendiarie (fire_bullet)
// e il fumo degli edifici in fiamme (nubeqq). Trascrizione di
// src/objects/<oggetto>/; nomi originali.
//
// Le macchine d'assedio non hanno flow field: si muovono solo con
// mp_potential_step (azione drag & drop action_potential_step) verso
// dirox/diroy, e non hanno `ordo` [C].
// [§8.14] Ora hanno un flow field loro, "largo" (non passano
// dai varchi stretti): siegeMove in pathing.js. Restano senza `ordo`.

import { fireFlare } from "./effects.js";
import { ANIM } from "./animTables.js";
import { pointDirection, pointDistance, lengthdirX, lengthdirY, degtorad, irandomRange } from "./gm.js";
import { siegeMove, walkLine, arriveIfBlocked, GRID, onFormationSlot, destinationBack } from "./pathing.js";
import { ramSpot } from "./melee.js";
import { fogSight } from "./enemies.js";
import { fogView } from "./stealth.js"; // §9.375
import { sightK, seenNear } from "./fog.js";
import { phaseOf, walkCycle, boxSelect, escapeDeselect, unitDrawEnd, unitPanel, controlGroups, dcOn, dcArm } from "./units.js";
import { dcos, dhypot, dsin } from "./dmath.js"; // §9.152
import { simRandom } from "./rng.js"; // §9.152
import { audio } from "./audio.js"; // §9.168

const iso = (dir) => 1 - 0.36 * Math.abs(dsin(degtorad(dir)));
const WHITE = 0xffffff;

// distance_to_point [I]: dal bbox al punto (con l'istanza in x, y)
function distanceToPoint(w, i, px, py, x = i.x, y = i.y) {
  const b = w.bbox(i, x, y);
  if (!b) return pointDistance(x, y, px, py);
  return dhypot(Math.max(0, b[0] - px, px - b[2]), Math.max(0, b[1] - py, py - b[3]));
}

// distance_to_object con l'istanza in x, y
function distanceAt(w, i, x, y, o) {
  const a = w.bbox(i, x, y), b = o && w.bbox(o);
  if (!a || !b) return Infinity;
  return dhypot(Math.max(0, b[0] - a[2], a[0] - b[2]), Math.max(0, b[1] - a[3], a[1] - b[3]));
}

// --------------------------------------------- parti comuni agli alleati

function siegeCommon(name, corpseName, icon) {
  return {
    ...controlGroups(false),
    alarm0: walkCycle,
    alarm1(i) { i.dc = 0; },
    // Alarm_3 [C]: nata in un posto occupato, ne nasce un'altra 50 px piu' in
    // la' con la stessa destinazione e questa sparisce
    alarm3(i, w) {
      const dix = i.dirox, diy = i.diroy;
      if (!w.placeFree(i, i.x, i.y)) {
        const n = w.create(name, i.x + 50, i.y - 20);
        n.action = 1; n.alarm.set(0, 13); n.dirox = dix; n.diroy = diy;
        w.g.pop -= 3;
        w.destroy(i);
      }
    },
    alarm5(i) { i.hit = 0; },
    // Destroy [C]: il "clic fuori" dei soldati (senza scr_free)
    destroy(i, w) {
      const g = w.g;
      const hov = (n) => { let h = 0; for (const c of w.all(n)) h = c.hover === 1 ? 1 : 0; return h; };
      if (hov("attacco_clicker") !== 1 && hov("difesa_clicker") !== 1 && i.selected === 1 && g.sele === 0) {
        // [Correzione §3.9 n.30] anche siegsel
        g.sel -= 1; g.milsel -= 1; g.siegsel--; i.selected = 0;
        for (const n of ["attacco_clicker", "difesa_clicker"]) for (const c of w.all(n)) w.destroy(c);
      }
    },
    mouseEnter(i) { i.hover = 1; },
    mouseLeave(i) { i.hover = 0; },
    keyboard27: escapeDeselect,
    drawEnd: unitDrawEnd,
    drawGUI(i, w, d) { unitPanel(i, w, d, icon); },
    // Step, azioni comuni: clic sinistro e morte; restituisce false se e' morta
    leftClickAndDeath(i, w) {
      const g = w.g;
      if (i.hover === 1 && w.input.mouseReleased[0]) {
        if (dcOn(i, w)) {
          const c = w.cam;
          for (const o of w.all(name)) {
            if (o.x > c.x && o.x < c.x + c.w && o.y > c.y && o.y < c.y + c.h) { o.selected = 1; g.sel += 1; g.siegsel++; g.milsel += 1; }
          }
        }
        if (g.sele > -1 && i.selected === 0) {
          i.selected = 1; g.milsel += 1; g.siegsel++;
          if (!dcOn(i, w)) g.sel += 1;
          if (!dcOn(i, w)) dcArm(i, w);
        }
        if (g.sele === -1) {
          if (i.selected === 1) { g.sel -= 1; g.siegsel--; g.milsel -= 1; }
          i.selected = 0;
        }
      }
      const diro = i.direction;
      if (i.life <= 0) {
        w.destroy(i);
        g.pop -= 3;
        const corpse = w.create(corpseName, i.x, i.y);
        corpse.direction = diro;
        if (i.selected === 1) { g.sel -= 1; g.siegsel--; g.milsel -= 1; }
        return false;
      }
      return true;
    },
    // movimento e direzione, arrivo esatto
    moveCommon(i, w, onArrive) {
      i.autospeed = 2 * iso(i.direction);
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      if (i.action === 1 && i.x === i.dirox && i.y === i.diroy) onArrive(i);
      if (i.action === 1) siegeMove(w, w.path, i);
      // [§8.11] sulla casella della formazione: se resta occupata, arriva
      // dov'e' (come fanteria e civili, pathing.js)
      // [§8.14] e cosi' per ogni semplice spostamento (non
      // all'attacco di un edificio, warwork 1; il punto di tiro della
      // catapulta ha retreatStuck)
      if (i.action === 1 && (onFormationSlot(i) || ((i.warwork === 0 || i.warwork === 4) && i.retreat !== 1))) arriveIfBlocked(i);
    },
    // "se posto in cui fermarsi e' occupato": 50 px verso di se'
    destinationBack50(i, w) {
      if (i.action === 1 && i.firework !== 1 && !onFormationSlot(i) && !w.placeFree(i, i.dirox, i.diroy)) { // e §8.11
        destinationBack(i, 50); // §9.20
      }
    },
    buttons(i, w) {
      if (i.selected === 1 && w.number("attacco_clicker") === 0) {
        w.create("attacco_clicker", 0, 0);
        w.create("difesa_clicker", 0, 0);
      }
    },
  };
}

// ----------------------------------------------------------- ariete alleato

// ally_ariete [C]: vita 125, popolazione 3, 2 px per passo. Attacca
// l'edificio nemico piu' vicino entro `comp` (700); a contatto colpisce ogni
// 69 passi (30 + 13 + 13 + 13) col versore a 50 px: -50, -5 se l'edificio ha
// vita massima 100.
export function allyRam() {
  const C = siegeCommon("ally_ariete", "ariete_corpse", "ico_ariete");
  return {
    ...C,
    create(i, w) {
      Object.assign(i, { action: 0, idling: 1, step: 0, phase: 1, hit: 0, hov: 0, hover: 0, dc: 0, autospeed: 0,
                         warwork: 0, comp: 700, assi: 0, targetid: null, target_eu: null, selected: 0, firework: 0,
                         life: 125, slife: 125, xprev: i.x, yprev: i.y, dirox: 0, diroy: 0, foodx: 0, foody: 0,
                         targetx: 0, targety: 0 });
      w.g.pop += 3;
      i.alarm.set(3, 1);
    },
    alarm2(i, w) {
      if (i.action !== 2) return;
      if (i.step === 0) { i.step = 1; i.alarm.set(2, 30); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(2, 13); return; }
      if (i.step === 2) { i.step = 3; i.alarm.set(2, 13); return; }
      if (i.step !== 3) return;
      i.step = 0;
      i.alarm.set(2, 13);
      const b = w.nearest(i.x + 50 * dcos(degtorad(i.direction)), i.y - 50 * dsin(degtorad(i.direction)), "enemy_build");
      if (b) { b.hit = 1; b.alarm.set(2, 50); b.life -= b.slife === 100 ? 5 : 50; ramSound(i, b); }
    },
    step(i, w) {
      if (!C.leftClickAndDeath(i, w)) return;
      C.moveCommon(i, w, (u) => { u.action = 0; u.warwork = 0; u.speed = 0; });
      ANIM.ally_ariete(i, w);
      boxSelect(i, w, "siegsel");
      C.destinationBack50(i, w);
      // attacco
      if (i.target_eu && !i.target_eu.alive) i.target_eu = null;
      const k = iso(i.direction);
      if (!i.target_eu) {
        const b = w.nearest(i.x, i.y, "enemy_build");
        const dist = b ? w.distanceToInstance(i, b) : Infinity;
        if (dist < 10 * k && (i.warwork === 2 || !ramOverlap(w, i))) { // §9.32
          if (i.warwork === 2) { i.targetx = b.x; i.targety = b.y; i.direction = pointDirection(i.x, i.y, i.targetx, i.targety); }
          if (i.warwork !== 2 && i.warwork !== 4) { i.action = 2; i.warwork = 2; i.alarm.set(2, 13); }
          return;
        }
        if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.speed = 0; }
        const reach = i.comp * k * fogView(w, i); // (§9.375)
        if (i.warwork === 1 && dist >= reach) { i.action = 0; i.warwork = 0; i.speed = 0; }
        if (b && dist < reach && (i.warwork === 0 || i.warwork === 1)) {
          if (i.action !== 1) i.alarm.set(0, 15);
          i.action = 1; i.warwork = 1;
          [i.dirox, i.diroy] = ramSpot(w, i, b); // §9.32 (era il centro dell'edificio)
        }
      } else {
        const t = i.target_eu;
        if (w.distanceToInstance(i, t) < 10 * k && (i.warwork === 2 || !ramOverlap(w, i))) { // §9.32
          if (i.warwork === 2) { i.targetx = t.x; i.targety = t.y; i.target_eu = null; i.direction = pointDirection(i.x, i.y, i.targetx, i.targety); }
          if (i.warwork !== 2 && i.warwork !== 4) { i.action = 2; i.warwork = 2; i.alarm.set(2, 13); }
          return;
        }
        if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.speed = 0; i.target_eu = null; }
        if (i.target_eu && (i.warwork === 0 || i.warwork === 1)) {
          if (i.action !== 1) i.alarm.set(0, 15);
          i.action = 1; i.warwork = 1;
          [i.dirox, i.diroy] = w.is(i.target_eu, "enemy_build") ? ramSpot(w, i, i.target_eu) : [i.target_eu.x, i.target_eu.y]; // §9.32
        }
      }
      C.buttons(i, w);
    },
    globalRightReleased(i, w) {
      if (i.selected !== 1) return;
      i.dirox = w.mouse.x; i.diroy = w.mouse.y;
      if (i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
      i.action = 1;
      i.warwork = 4;
      if (w.positionMeeting(w.mouse.x, w.mouse.y, "enemy_build")) i.warwork = 1;
    },
  };
}

// --------------------------------------------------------- catapulta

// Lancio [C, Alarm_2 delle catapulte]: il sasso parte da un punto diverso
// per ciascuna delle 8 direzioni, va a 5 px per passo e "vola" con una
// parabola che torna a terra sul bersaglio (catapulta_bullet Step).
const LAUNCH = { 1: [-44, -62], 2: [-38, -50], 3: [0, -44], 4: [39, -59], 5: [45, -72], 6: [35, -89], 7: [0, -85], 8: [-35, -89] };

// [§9.9, richiesta dell'autore] Tempi del tiro, alleate e nemiche.
// Nell'originale [C]: 50 passi fermi prima di caricare il lancio (alarm[2]
// =50), poi 10 + 10 + 45 di lancio, poi la ricarica in cinque fasi da 13
// (65): un tiro ogni 180 passi, ma il sasso vola 1-3 s e il successivo
// partiva quasi appena atterrato il primo, dopo un secondo di attesa
// immobile all'ordine. Ora 15 passi di mira e cinque fasi di ricarica da
// 32: dall'ordine al lancio 25 passi invece di 60, un tiro ogni 240 passi
// (4 s) invece di 180.
const AIM = 15, RELOAD_STEP = 32;
const ARC_RISE = 5; // = speed del sasso: 45 gradi

// [§9.168] il colpo dell'ariete sull'edificio (audio.js "crollo"), davanti
// all'ariete; se si vede l'uno o l'altro (non nella nebbia)
function ramSound(i, b) {
  if (i.visible !== false || b.visible !== false) {
    audio.play("crollo", i.x + 50 * dcos(degtorad(i.direction)), i.y - 50 * dsin(degtorad(i.direction)));
  }
}

function catapultAlarm2(i, w, bulletName) {
  if (i.action !== 2) return;
  if (i.step === 0) { i.step = 1; i.alarm.set(2, 10); return; }
  if (i.step === 1) {
    const [dx, dy] = LAUNCH[i.phase] || [0, 0];
    const b = w.create(bulletName, i.x + dx, i.y + dy);
    if (i.visible !== false) audio.play("catapulta", i.x, i.y); // §9.168: il lancio
    b.direction = pointDirection(b.x, b.y, i.targx, i.targy);
    b.objectivex = i.targx; b.objectivey = i.targy;
    // alarm[0] = distance_to_point / speed (speed 5 dal Create del sasso)
    const t = Math.trunc(distanceToPoint(w, b, b.objectivex, b.objectivey) / b.speed);
    b.alarm.set(0, t);
    // [Richiesta dell'autore, §9.79] la parabola a 45 gradi: sale a
    // ARC_RISE px per passo come avanza, e la caduta (fall) la riporta a
    // terra in t passi; vertice a un quarto della distanza. Nell'originale
    // [C] startspeed = t * 0.1 con caduta 0.1: vertice a 0.025 t^2, a 850 px
    // ~720 px d'altezza, quasi quanto la gittata.
    b.startspeed = ARC_RISE;
    b.fall = ARC_RISE / Math.max(1, t);
    b.speed = 5;
    i.step = 2; i.alarm.set(2, 10); i.loaded = 0;
    return;
  }
  if (i.step === 2) { i.step = 3; i.alarm.set(2, 45); return; }
  // [§6.7, decisione dell'autore] finito il lancio si torna al tiro
  // automatico: nell'originale, dopo un tiro mirato col clic destro
  // (automatic 0), la catapulta restava ferma fino all'ordine successivo
  // [§9.9] con un ordine di attacco ancora valido resta su quel bersaglio
  if (i.step === 3) { i.step = 0; i.action = 0; i.automatic = i.order ? 0 : 1; }
}

// Alarm_4 [C]: ricarica, cinque fasi da 13 passi
function catapultReload(i) {
  if (i.action !== 3) return;
  if (i.step < 4) { i.step += 1; i.alarm.set(4, RELOAD_STEP); return; }
  i.step = 0; i.loaded = 1; i.action = 0;
}

// [§6.7, richiesta dell'autore] Dove mettersi per tirare: su anelli da 120
// a 520 px attorno alla catapulta (24 direzioni), un punto libero,
// raggiungibile a piedi in linea retta e per cui `score(x, y)` non e' null
// (da li' si puo' tirare); il piu' vicino, a pari anello quello con lo
// score piu' basso. null se non c'e'.
// [§9.79] prima fra i punti senza un'altra macchina d'assedio addosso
// (siegeNear), poi, se non ce ne sono, fra tutti.
const MIN_SHOT = 300, SHOT_MARGIN = 30;
const SPOT_RINGS = [120, 200, 280, 360, 440, 520];
function catapultSpot(w, i, score, rings = SPOT_RINGS) {
  return spotSearch(w, i, score, rings, true) || spotSearch(w, i, score, rings, false);
}

function spotSearch(w, i, score, rings, apart) {
  const p = w.path;
  for (const r of rings) {
    let best = null, bs = Infinity;
    for (let a = 0; a < 24; a++) {
      const x = Math.round(i.x + dcos((a * Math.PI) / 12) * r), y = Math.round(i.y + dsin((a * Math.PI) / 12) * r);
      const gx = Math.floor(x / GRID), gy = Math.floor(y / GRID);
      if (!p.inside(gx, gy) || p.cost[gy * p.gw + gx] >= 1000) continue;
      const sc = score(x, y);
      if (sc === null || sc >= bs) continue;
      if (!w.placeFree(i, x, y) || !walkLine(p, i.x, i.y, x, y)) continue;
      if (apart && siegeNear(w, i, x, y, true)) continue;
      best = [x, y]; bs = sc;
    }
    if (best) return best;
  }
  return null;
}

// [§9.79, segnalazione dell'autore] Macchine d'assedio una sopra l'altra
// (soprattutto le catapulte). La maschera (cati11, 111 x 96) e' molto piu'
// piccola del disegno (~205 x 170): due catapulte con le maschere quasi a
// contatto si coprono per meta'. E le catapulte si fermano a tirare dove
// sono appena un edificio e' a tiro, anche sopra un'altra (sul flow field si
// passa una sull'altra), e due che arretrano dallo stesso edificio
// sceglievano lo stesso punto di tiro. SIEGE_FOOT e' l'ingombro "a vista":
// due macchine della stessa parte piu' vicine di cosi' (in x e in y) sono
// addosso. Lo usano anche le caselle della formazione (units.js).
export const SIEGE_FOOT = [170, 120];
const SIEGE_OF = { ally: ["ally_ariete", "ally_catapulta"], enemy: ["enemy_ariete", "enemy_catapulta"] };

// Un'altra macchina della stessa parte addosso al punto (x, y): ferma li',
// o (con `dest`) in cammino verso li'. Chi e' in cammino altrove non conta:
// sta passando. null se non c'e'.
function siegeNear(w, i, x, y, dest) {
  const near = (ox, oy) => Math.abs(ox - x) < SIEGE_FOOT[0] && Math.abs(oy - y) < SIEGE_FOOT[1];
  for (const n of SIEGE_OF[i.object.startsWith("enemy") ? "enemy" : "ally"]) {
    for (const o of w.all(n)) {
      if (o === i || !o.alive) continue;
      if (o.action !== 1 ? near(o.x, o.y) : dest && near(o.dirox, o.diroy)) return o;
    }
  }
  return null;
}

// In cammino verso il posto scelto da unstack (un ordine nuovo, o una meta
// spostata, lo annullano da se').
const unstacking = (i) => i.action === 1 && i.unstackX === i.dirox && i.unstackY === i.diroy;

// Addosso a un'altra macchina ferma: a un posto libero li' vicino (anelli
// da 60 a 240 px, il piu' lontano dall'altra a pari anello) per cui `ok(x,
// y)`; al piu' una volta ogni UNSTACK_WAIT passi (se non c'e' un posto, o
// arrivati si e' ancora addosso, si resta). true se si parte.
const UNSTACK_WAIT = 120, UNSTACK_RINGS = [60, 120, 180, 240];
function unstack(w, i, ok) {
  if ((i.unstackAt ?? -1e9) + UNSTACK_WAIT > w._stepNo) return false;
  const o = siegeNear(w, i, i.x, i.y, false);
  if (!o) return false;
  i.unstackAt = w._stepNo;
  const spot = spotSearch(w, i, (x, y) => (ok(x, y) ? -pointDistance(x, y, o.x, o.y) : null), UNSTACK_RINGS, true);
  if (!spot) return false;
  if (i.action !== 1) { i.alarm.set(0, irandomRange(5, 13)); i.step = 0; }
  i.dirox = i.unstackX = spot[0]; i.diroy = i.unstackY = spot[1];
  i.action = 1; i.speed = 0;
  if (i.object.endsWith("catapulta")) i.retreat = 1; // retreatStuck; followOrder aspetta
  return true;
}

// [§9.79] Ogni 10 passi (app.js, dopo il mondo): le macchine d'assedio
// ferme e libere (azione 0, l'ariete senza bersaglio) addosso a un'altra
// macchina ferma della stessa parte; si sposta quella creata dopo, o
// quella libera se l'altra sta tirando, colpendo o ricaricando.
export function settleSiege(w) {
  if (w._stepNo % 10 !== 0) return;
  // [§9.155] nella partita a due gira per ognuna delle due parti col suo
  // specchio (app.js): solo le proprie ("ally_*" e' la parte dello specchio)
  for (const n of w.mp ? SIEGE_OF.ally : [...SIEGE_OF.ally, ...SIEGE_OF.enemy]) {
    for (const i of w.all(n)) {
      if (!i.alive || i.action !== 0 || (i.warwork && i.warwork !== 4) || i.order) continue;
      const o = siegeNear(w, i, i.x, i.y, false);
      if (!o || (o.action === 0 && o.id > i.id)) continue;
      unstack(w, i, () => true);
    }
  }
}

// Arretrare per tirare agli edifici `target`: da li' l'edificio piu' vicino
// (quello a cui tirera' catapultAuto) dev'essere oltre la distanza minima
// (piu' un margine) e dentro la gittata; a parita', il piu' vicino.
// (`target`: gli edifici con quel nome, il piu' vicino; o [§9.376] il
// bersaglio scelto dalla regia della CPU)
const aim = (w, x, y, target) => (typeof target === "string" ? w.nearest(x, y, target) : target);
function retreatSpot(w, i, target, range) {
  return catapultSpot(w, i, (x, y) => {
    const b = aim(w, x, y, target);
    if (!b) return null;
    const d = distanceAt(w, i, x, y, b);
    return d > MIN_SHOT + SHOT_MARGIN && d < range - SHOT_MARGIN ? d : null;
  });
}

// Tiro automatico [C]: ferma o in cammino, carica e in automatico, tira
// all'edificio nemico piu' vicino fra 300 e 850 px. Sotto i 300 px si mette
// in cammino. [Correzione decisa dall'autore, §3.12 n.47] l'originale non
// cambiava la destinazione: dirox, se mai assegnata, valeva 0 e la
// catapulta andava verso l'angolo (0, 0) della mappa. Qui arretra di 350
// px lungo la linea dall'edificio, oltre la distanza minima di tiro.
function catapultAuto(i, w, target, range) {
  if (!((i.action === 0 || i.action === 1) && i.automatic === 1 && i.loaded === 1)) return null;
  if (unstacking(i)) return null; // §9.79
  const b = aim(w, i.x, i.y, target);
  if (!b) return null;
  const dist = w.distanceToInstance(i, b);
  if (!(dist < range)) return null;
  if (dist > 300) {
    // [§9.79] addosso a un'altra macchina ferma: prima un posto suo, da cui
    // l'edificio resti a tiro
    if (unstack(w, i, (x, y) => { const d = distanceAt(w, i, x, y, b); return d > MIN_SHOT && d < range; })) return null;
    if (i.action !== 2) {
      i.action = 2; i.step = 0;
      i.direction = pointDirection(i.x, i.y, b.x, b.y);
      i.targx = b.x; i.targy = b.y;
      i.alarm.set(2, AIM);
      return "exit";
    }
  } else if (i.action === 0) {
    // [§6.7] un punto da cui tirare, cercato (libero, raggiungibile, con
    // l'edificio piu' vicino a tiro); se non c'e', come prima: 350 px dritti
    // all'indietro
    const spot = retreatSpot(w, i, target, range);
    if (spot) { i.dirox = spot[0]; i.diroy = spot[1]; }
    else {
      const away = pointDirection(b.x, b.y, i.x, i.y);
      i.dirox = i.x + lengthdirX(350, away);
      i.diroy = i.y + lengthdirY(350, away);
    }
    i.direction = pointDirection(i.x, i.y, b.x, b.y); // (-360: stesso angolo)
    i.action = 1; i.automatic = 1; i.step = 0; i.retreat = 1;
    if (i.speed === 0) i.alarm.set(0, 13);
  }
  return null;
}

// [§6.7] In cammino verso il punto di tiro: se si blocca (altre unita',
// un ostacolo) si ferma dov'e' e al passo dopo rivaluta (arriveIfBlocked).
function retreatStuck(i) {
  if (i.retreat === 1 && i.action === 1) arriveIfBlocked(i);
}

// [§9.9, richiesta dell'autore] Ordine di attacco (clic destro su un
// nemico, unita' o edificio). Nell'originale [C] valeva solo con la
// catapulta carica e non gia' in mira, e solo a 300-850 px: vicino a un
// edificio nemico la catapulta e' quasi sempre in mira (tiro automatico) o
// in ricarica, e l'ordine si perdeva; piu' lontano di 850 px non succedeva
// niente. Ora l'ordine resta (i.order, col punto cliccato rispetto al
// bersaglio) finche' il bersaglio c'e': se la mira non e' ancora partita la
// si sposta sul bersaglio nuovo, se sta tirando o ricaricando aspetta, se
// e' lontana si avvicina, se e' troppo vicina arretra; poi tira a quel
// bersaglio un colpo dopo l'altro. Un ordine di spostamento lo cancella;
// distrutto il bersaglio torna il tiro automatico.
const RANGE = 850;
function aimAt(i, tx, ty) {
  i.action = 2; i.automatic = 0; i.step = 0;
  i.direction = pointDirection(i.x, i.y, tx, ty);
  i.targx = tx; i.targy = ty;
  i.alarm.set(2, AIM);
}

function followOrder(i, w) {
  const t = i.order;
  if (!t) return;
  if (!t.alive) {
    i.order = null; i.automatic = 1;
    if (i.action === 1 && i.orderGoal) { i.action = 0; i.speed = 0; }
    i.orderGoal = null;
    return;
  }
  i.automatic = 0;
  const tx = t.x + i.orderDx, ty = t.y + i.orderDy;
  const d = distanceToPoint(w, i, tx, ty);
  const inRange = d < RANGE && d > MIN_SHOT;
  // in mira, sasso non ancora partito: segue il bersaglio (o lascia perdere
  // il tiro se il bersaglio e' uscito dalla gittata)
  if (i.action === 2 && i.step <= 1) {
    if (inRange) { i.targx = tx; i.targy = ty; i.direction = pointDirection(i.x, i.y, tx, ty); }
    else i.action = 0;
    if (i.action === 2) return;
  }
  if (i.action !== 0 && i.action !== 1) return; // tira o ricarica: aspetta
  if (i.retreat === 1 && i.action === 1) return; // arretra verso il punto di tiro
  if (i.loaded !== 1) return;                    // la ricarica parte dallo Step
  if (inRange) {
    // [§9.79] addosso a un'altra macchina ferma: prima un posto suo
    if (unstack(w, i, (x, y) => { const dd = distanceToPoint(w, i, tx, ty, x, y); return dd > MIN_SHOT && dd < RANGE; })) return;
    i.speed = 0; i.orderGoal = null; aimAt(i, tx, ty); return;
  }
  if (d >= RANGE) {
    // lontano: verso il bersaglio (la meta si aggiorna se si sposta di 100 px)
    const g = i.orderGoal;
    if (i.action !== 1 || !g || dhypot(t.x - g[0], t.y - g[1]) > 100) {
      if (i.action !== 1) { i.alarm.set(0, irandomRange(5, 13)); i.step = 0; }
      i.action = 1; i.dirox = Math.round(t.x); i.diroy = Math.round(t.y);
      i.orderGoal = [t.x, t.y];
    }
    return;
  }
  // troppo vicino: fermo, poi un punto da cui tirare (al piu' una ricerca al
  // secondo, se resta bloccata); se non c'e' l'ordine si lascia
  if (i.action === 1) { i.action = 0; i.speed = 0; i.orderGoal = null; return; }
  if (w._stepNo - (i.orderSpotAt ?? -1e9) < 60) return;
  i.orderSpotAt = w._stepNo;
  const spot = catapultSpot(w, i, (x, y) => {
    const dd = distanceToPoint(w, i, tx, ty, x, y);
    return dd > MIN_SHOT + SHOT_MARGIN && dd < RANGE - SHOT_MARGIN ? dd : null;
  });
  if (spot) {
    i.alarm.set(0, irandomRange(5, 13));
    i.dirox = spot[0]; i.diroy = spot[1];
    i.action = 1; i.step = 0; i.retreat = 1;
  } else { i.order = null; i.automatic = 1; }
}

// ally_catapulta [C]: vita 100, popolazione 3; tiro fra 300 e 850 px, una
// volta ogni 240 passi (§9.9: 15 + 10 + 10 + 45 + ricarica 160). Click
// destro su un nemico (unita' o edificio): ordine di attacco (sopra).
export function allyCatapult() {
  const C = siegeCommon("ally_catapulta", "catapulta_corpse", "ico_catapulta");
  return {
    ...C,
    create(i, w) {
      Object.assign(i, { action: 0, idling: 1, step: 0, loaded: 1, phase: 1, hit: 0, hov: 0, automatic: 1, hover: 0,
                         dc: 0, autospeed: 0, warwork: 0, comp: 500, assi: 0, firework: 0, targetid: null,
                         target_eu: null, selected: 0, life: 100, slife: 100, xprev: i.x, yprev: i.y,
                         dirox: 0, diroy: 0, foodx: 0, foody: 0, targx: 0, targy: 0 });
      w.g.pop += 3;
      i.alarm.set(3, 1);
    },
    alarm2(i, w) { catapultAlarm2(i, w, "catapulta_bullet"); },
    alarm4: catapultReload,
    step(i, w) {
      if (!C.leftClickAndDeath(i, w)) return;
      C.moveCommon(i, w, (u) => {
        u.action = 0; u.automatic = u.order ? 0 : 1; u.warwork = 0; u.speed = 0; u.retreat = 0; u.orderGoal = null;
      });
      retreatStuck(i);
      ANIM.ally_catapulta(i, w);
      boxSelect(i, w, "siegsel");
      C.destinationBack50(i, w);
      C.buttons(i, w);
      if (i.action === 0 && i.loaded === 0) { i.action = 3; i.alarm.set(4, RELOAD_STEP); i.step = 0; }
      followOrder(i, w);
      catapultAuto(i, w, "enemy_build", RANGE * fogView(w, i)); // (§9.375)
    },
    globalRightReleased(i, w) {
      if (i.selected !== 1) return;
      const mx = w.mouse.x, my = w.mouse.y;
      const e = w.instancePosition(mx, my, "enemy");
      if (e) {
        // [§9.9] ordine di attacco: vale in ogni stato (followOrder)
        i.order = e; i.orderDx = mx - e.x; i.orderDy = my - e.y;
        i.orderGoal = null; i.orderSpotAt = null;
        if (i.action === 1) { i.action = 0; i.speed = 0; } // quello che stava facendo si ferma
        i.retreat = 0;
        followOrder(i, w);
        return;
      }
      i.order = null; i.orderGoal = null; i.retreat = 0;
      if (i.action !== 2 && i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
      i.automatic = 0;
      i.dirox = mx; i.diroy = my;
      i.action = 1; i.step = 0;
    },
  };
}

// --------------------------------------------------------- proiettili

// catapulta_bullet / b_catapulta_bullet [C]: all'arrivo (Destroy) colpisce
// l'edificio o l'unita' sotto di se' (-40) e lascia mattoni, sangue o zolle
// d'erba. Il sasso nemico non segna il colpo sugli edifici (hit) ne' sulle
// unita'.
export function catapultBullet(enemySide) {
  const build = enemySide ? "ally_build" : "enemy_build", unit = enemySide ? "ally_unit" : "enemy_unit";
  const scatter = (w, i, obj) => {
    for (let k = 0; k < 3; k++) {
      const s = w.create(obj, i.x, i.y);
      s.speed = 2;
      s.direction = irandomRange(0, 300);
    }
  };
  return {
    create(i) { Object.assign(i, { active: 0, time: 0, deviance: 0, godown: 0, rota: 0, startspeed: 0 }); i.speed = 5; },
    step(i) {
      i.time += 1;
      i.deviance = i.time * i.startspeed - (i.fall ?? 0.1) * i.time * i.time; // §9.79 (0.1: sasso di un salvataggio di prima)
      i.depth = -i.y;
      i.rota += 15;
    },
    alarm0(i, w) { w.destroy(i); },
    alarm1(i) { i.godown = 1; },
    destroy(i, w) {
      const onBuild = w.positionMeeting(i.x, i.y, build), onUnit = w.positionMeeting(i.x, i.y, unit);
      if (onBuild) {
        scatter(w, i, "sfx_mattone");
        const b = w.nearest(i.x, i.y, build);
        if (!enemySide) { b.hit = 1; b.alarm.set(2, 50); }
        b.life -= 40;
        if (!enemySide && b.life <= 0 && b.life > -40 && w.hooks.stoneKill) w.hooks.stoneKill(b, i); // §9.371: i trofei
        if (b.visible !== false) audio.play("crollo", i.x, i.y, 1, false, true); // §9.168: il sasso sull'edificio (§9.175: anche lontano)
      }
      if (onUnit) {
        if (!enemySide) w.create("sfx_sangue", i.x, i.y);
        const u = w.nearest(i.x, i.y, unit);
        u.life -= 40;
        if (!enemySide) u.hit = 1;
      }
      if (!onBuild && !onUnit) scatter(w, i, "sfx_erba");
      // [§9.168, §9.169, richiesta dell'autore] il sasso sul terreno o su
      // un'unita': il colpo della zappa (nella terra); su un edificio il
      // crollo (sopra). Su un'unita' se si vede
      if (!onBuild && (!onUnit || w.nearest(i.x, i.y, unit).visible !== false)) audio.play("zappa", i.x, i.y, 1, false, true); // §9.175: anche lontano
    },
    draw(i, w, d) {
      d.spriteExt("sasso", 0, i.x, i.y - i.deviance, 1, 1, i.rota, WHITE, 1);
      d.sprite("sasso_ombra", 0, i.x, i.y);
    },
  };
}

// sfx_mattone, sfx_erba [C]: frammenti che girano e spariscono in 30 passi
export function debris() {
  return {
    create(i) { i.alarm.set(0, 30); i.depth = -i.y - 100; },
    alarm0(i, w) { w.destroy(i); },
    step(i) { i.image_angle += 20; },
  };
}

// sfx_sangue [C]: macchia che sbiadisce in 30 passi
export function bloodSplat() {
  return {
    create(i) { i.alarm.set(0, 30); i.depth = -i.y - 100; i.alpha = 1; },
    alarm0(i, w) { w.destroy(i); },
    step(i) { i.alpha -= 1 / 30; },
    draw(i, w, d) { d.spriteExt("sfxsangue", 0, i.x, i.y, 1, 1, 0, WHITE, i.alpha); },
  };
}

// --------------------------------------------------------------- fuoco

// fire_bullet [C]: la freccia incendiaria (gira su se stessa, 50 passi di
// vita). Toccando un edificio di legno lo incendia (onfire=1) e lo
// danneggia: -5, il centro -3, il campo -20, con una fiammata di 300
// particelle (effects.js). Le casse del livello 1 prendono fuoco solo sopra
// meta' vita.
const FIRE_HIT = { casa: 5, barn: 5, caserma: 5, magazzino: 5, stalla: 5, centro: 3, campo: 20,
                   enemy_house: 5, enemy_caserma: 5, enemy_stalla: 5,
                   enemy_centro: 3, enemy_magazzino: 5, enemy_mulino: 5, enemy_campo: 20,
                   enemy_cantiere: 10, enemy_campo_fond: 20, // §9.43, §9.44, §9.45, §9.237
                   cinta_paliz: 8, enemy_cinta_paliz: 8, // §9.356: la palizzata (ogni pezzo per conto suo)
                   cinta_paliz_porta: 8, enemy_cinta_paliz_porta: 8 }; // §9.360: la porta di legno
export function fireBullet() {
  const collisions = {};
  for (const [name, dmg] of Object.entries(FIRE_HIT)) {
    collisions[name] = (i, w, other) => { if (w.hooks.ignited) w.hooks.ignited(other); other.onfire = 1; other.life -= dmg; fireFlare(w, i.x, i.y); w.destroy(i); };
  }
  // [§9.11] il monastero del livello 3: brucia, col suo danno (fireHit)
  collisions.monastero = (i, w, other) => { other.onfire = 1; other.life -= other.fireHit; fireFlare(w, i.x, i.y); w.destroy(i); };
  // [§9.29] il muro del cortile e la casetta sono pezzi del monastero
  // (complex.js): una freccia che li colpisce colpisce lui
  for (const name of ["monastero_muro", "monastero_casetta"]) {
    collisions[name] = (i, w, other) => { if (other.complex && other.complex.alive) collisions.monastero(i, w, other.complex); };
  }
  for (const name of ["o_box1", "o_box2"]) {
    collisions[name] = (i, w, other) => {
      if (other.life > other.slife / 2) other.onfire = 1;
      other.life -= 5;
      fireFlare(w, i.x, i.y);
      w.destroy(i);
    };
  }
  return {
    create(i) { i.alarm.set(0, 50); },
    alarm0(i, w) { w.destroy(i); },
    step(i) { i.image_angle += 7; },
    collisions,
  };
}

// Alarm_4 di guerriero e picchiere alleati, "dare fuoco alle case" [C]:
// tre fasi da 13 passi, poi una freccia incendiaria ogni 38 verso il
// bersaglio (5 px per passo; i nemici la tirano a 8).
export function infantryFire(i, w) {
  if (i.action !== 6) return;
  if (i.step === 0) { i.step = 1; i.alarm.set(4, 13); return; }
  if (i.step === 1) { i.step = 2; i.alarm.set(4, 13); return; }
  if (i.step !== 2) return;
  if (i.targetid && i.targetid.alive) {
    i.step = 0;
    i.alarm.set(4, 38);
    const b = w.create("fire_bullet", i.x, i.y - 67);
    b.direction = pointDirection(b.x, b.y, i.targetid.x, i.targetid.y);
    b.speed = 5;
  } else {
    // [§9.71] edificio crollato: fermo e libero. warwork restava 4 (l'ordine
    // di movimento del clic destro): la separazione dei soldati fermi
    // (settleOverlaps) lo saltava, e a contatto con un nemico non reagiva
    i.action = 0; i.warwork = 0;
  }
}

// Click destro su un edificio nemico di legno con fanti selezionati [C,
// enemy_house / enemy_stalla / enemy_caserma Mouse_RightReleased]: vanno a
// dargli fuoco.
// [§9.31, richiesta dell'autore] Gli altri militari selezionati che non
// danno fuoco (cavalieri, arcieri) restano fermi: il loro GlobalRightReleased
// (che viene dopo) li mandava al punto cliccato, dentro l'edificio, dove si
// ammassavano contro di lui e davanti ai fanti (holdOrder: units.js,
// ranged.js). Le macchine d'assedio lo attaccano, come prima.
export function fireOrder(i, w) {
  for (const u of w.all("ally_infantry")) {
    if (u.selected !== 1 || u.warwork === 2) continue;
    u.firework = 1; u.warwork = 0; u.action = 1; u.alarm.set(0, 15);
    u.targetid = i; u.dirox = i.x; u.diroy = i.y;
  }
  for (const n of ["ally_cavaliere", "ally_arciere"]) for (const u of w.all(n)) if (u.selected === 1) u.holdOrder = w._stepNo;
}

// [§9.31] L'ordine e' un clic su un edificio da incendiare (fireOrder):
// chi non da' fuoco si ferma dov'e' (chi sta combattendo continua).
export function holdStill(i, w) {
  if (i.holdOrder !== w._stepNo) return false;
  if (i.warwork !== 2) { i.action = 0; i.warwork = 0; i.speed = 0; i.dirox = i.x; i.diroy = i.y; w.path.occupy(i); }
  return true;
}

// nubeqq [C]: una nuvoletta di fumo che sale (3 px per passo) e sbiadisce.
// bbb (specchiata o no) vale 1 solo se random(2) da' esattamente 1: in
// pratica mai, la nuvola e' sempre specchiata.
export function smoke() {
  return {
    create(i) {
      i.aaa = 1;
      i.bbb = simRandom() * 2 === 1 ? 1 : -1;
      i.alarm.set(0, 50);
      i.direction = 90;
      i.speed = 3;
    },
    alarm0(i, w) { w.destroy(i); },
    step(i) { i.aaa -= 0.02; },
    draw(i, w, d) { d.spriteExt("nubespr", 0, i.x, i.y, i.bbb, 1, 0, WHITE, i.aaa); },
  };
}

// ------------------------------------------------------- assedio nemico

// Draw_GUI dei nemici [C]: scheda con la vita se selezionato da solo
function enemyPanel(icon) {
  return (i, w, d) => {
    if (i.selected !== 1 || w.g.sel >= 2) return;
    d.setAlpha(0.69);
    d.roundrectColourExt(260, 20, 390, 150, 60, 60, WHITE, WHITE, false);
    d.setFont("GUI_1");
    d.setColour(0);
    d.setAlpha(0.75);
    d.setValign("middle");
    d.setHalign("center");
    d.text(325, 120, i.life + " / " + i.slife);
    d.setAlpha(1);
    d.sprite(icon, 0, 325, 70);
  };
}

// [§9.17] Il bersaglio imposto dalla regia (ramTarget; livello 3: il
// monastero, sfondata la porta): l'ariete va solo li' e colpisce solo quello,
// invece dell'edificio alleato piu' vicino (le altre mura, le torri).
const forcedTarget = (i) => (i.ramTarget && i.ramTarget.alive ? i.ramTarget : null);

// [§9.32] Un ariete non comincia a colpire finche' e' sovrapposto a un altro
// ariete (col flow field, senza collisioni, arrivavano insieme e al primo
// contatto con l'edificio colpivano li', uno sopra l'altro): prosegue verso
// il suo posto (ramSpot). Chi sta gia' colpendo continua.
const ramOverlap = (w, i) => !!w.instancePlace(i, i.x, i.y, i.object);

// enemy_ariete [C]: va verso l'edificio alleato piu' vicino entro 700 px
// (dimezzati di notte) e lo colpisce come l'ariete alleato. Arma l'alarm 9
// dell'edificio (che non rimette hit a 0): la barra della vita di un
// edificio colpito resta visibile (§3.12 n.48).
export function enemyRam(base) {
  return {
    ...base,
    create(i, w) {
      Object.assign(i, { action: 0, idling: 1, step: 0, phase: 1, hov: 0, hover: 0, warwork: 0, dc: 0, comp: 700,
                         autospeed: 0, hit: 0, selected: 0, role: 0, targetx: 0, targety: 0, dirox: 0, diroy: 0,
                         foodx: 0, foody: 0, life: 125, slife: 125 });
      void w;
    },
    alarm2(i, w) {
      if (i.action !== 2) return;
      if (i.step === 0) { i.step = 1; i.alarm.set(2, 30); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(2, 13); return; }
      if (i.step === 2) { i.step = 3; i.alarm.set(2, 13); return; }
      if (i.step !== 3) return;
      i.step = 0;
      i.alarm.set(2, 13);
      const b = forcedTarget(i) || w.nearest(i.x + 50 * dcos(degtorad(i.direction)), i.y - 50 * dsin(degtorad(i.direction)), "ally_build");
      // [§9.11] il monastero del livello 3 ha un danno suo (ramHit)
      if (b) { b.hit = 1; b.alarm.set(9, 50); b.life -= b.ramHit ?? (b.slife === 100 ? 5 : 50); ramSound(i, b); }
    },
    alarm3(i, w) {
      const dix = i.dirox, diy = i.diroy;
      if (!w.placeFree(i, i.x, i.y)) {
        const n = w.create("enemy_ariete", i.x + 50, i.y - 20);
        n.action = 1; n.alarm.set(0, 13); n.dirox = dix; n.diroy = diy;
        if (i.eco) { n.eco = i.eco; n.siegeGo = i.siegeGo || 0; if (i.ramTarget) n.ramTarget = i.ramTarget; } // §9.376
        w.destroy(i);
      }
    },
    alarm4: undefined,
    step(i, w) {
      const g = w.g, n = sightK(w); // §9.88: 1 - night, anche nel crepuscolo
      const near = (obj, r) => seenNear(w, i, obj, r + r * n, 2.01 * r); // §6.3 N3: stesso risultato di distance_to_object(instance_nearest) < r + r*n
      i.visible = near("ally_unit", 150) || near("ally_build", 200) || i.hit === 1 || near("castello", 500)
        || near("torre", 500) || g.fogville === 0;
      const diro = i.direction;
      if (i.life <= 0) {
        const corpse = w.create("enemy_ariete_corpse", i.x, i.y);
        if (i.hover === 1) { i.hover = 0; g.enemyhover = 0; }
        w.destroy(i);
        corpse.direction = diro;
        return;
      }
      i.autospeed = 2 * iso(i.direction);
      i.depth = -i.y;
      if (i.action === 1 && i.x === i.dirox && i.y === i.diroy) { i.action = 0; i.speed = 0; }
      if (i.action === 1) siegeMove(w, w.path, i);
      if (i.action === 1 && !w.placeEmpty(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-20, 20); i.diroy += irandomRange(-20, 20); }
      if (i.action === 1 && !w.placeFree(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-30, 30); i.diroy += irandomRange(-30, 30); }
      if (w.number("torre_placer") > 0) g.sele = 1;
      i.phase = phaseOf(i.direction);
      ANIM.enemy_ariete(i, w);
      // attacco
      if (!w.exists("ally_build")) return;
      const k = iso(i.direction);
      const tgt = forcedTarget(i);
      const b = tgt || w.nearest(i.x, i.y, "ally_build");
      // [§9.11] o fermo, bloccato a meno di 48 px: col flow field "largo"
      // (§8.14) a una porta chiusa per i nemici non arriva a 10 px
      const d = w.distanceToInstance(i, b);
      const stuck = d < 48 && ((i.action === 1 && i.x === i.xprevious && i.y === i.yprevious) || i.warwork === 2);
      if ((d < 10 * k || stuck) && (i.warwork === 2 || !ramOverlap(w, i))) { // §9.32
        if (stuck) i.direction = pointDirection(i.x, i.y, b.x, b.y);
        if (i.warwork === 2) { i.targetx = b.x; i.targety = b.y; i.direction = pointDirection(i.x, i.y, i.targetx, i.targety); }
        if (i.warwork !== 2) { i.action = 2; i.warwork = 2; i.alarm.set(2, 13); }
        return;
      } else if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.speed = 0; }
      // [§9.17] col bersaglio imposto ci va da qualunque distanza
      if (tgt) {
        if (i.warwork === 0 || i.warwork === 1) {
          if (i.action !== 1) i.alarm.set(0, 15);
          i.action = 1; i.warwork = 1;
          [i.dirox, i.diroy] = ramSpot(w, i, tgt); // §9.32
        }
        return;
      }
      const chase = () => {
        const t = w.nearest(i.x, i.y, "ally_build");
        if (w.distanceToInstance(i, t) < i.comp * (1 - 0.5 * g.night) * k * fogSight(w, i) && (i.warwork === 0 || i.warwork === 1)) { // §9.80
          if (i.action !== 1) i.alarm.set(0, 15);
          i.action = 1; i.warwork = 1;
          [i.dirox, i.diroy] = ramSpot(w, i, t); // §9.32
        }
      };
      chase(); // §9.80: nella nebbia vede meno (era: fermo)
    },
    collisions: {}, // nessuna reazione alle frecce
    drawGUI: enemyPanel("ico_ariete"),
  };
}

// enemy_catapulta [C]: tira all'edificio alleato piu' vicino fra 300 e 850
// px (meno di notte). Colpita da una freccia, va verso l'arciere alleato
// piu' vicino.
export function enemyCatapult(base) {
  return {
    ...base,
    create(i, w) {
      Object.assign(i, { action: 0, idling: 1, step: 0, phase: 1, hov: 0, hover: 0, loaded: 1, warwork: 0, automatic: 1,
                         dc: 0, autospeed: 0, assi: 0, firework: 0, targetid: null, target_eu: null, comp: 500,
                         hit: 0, selected: 0, role: 0, dirox: 0, diroy: 0, foodx: 0, foody: 0, targx: 0, targy: 0,
                         life: 100, slife: 100, xprev: i.x, yprev: i.y });
      i.alarm.set(3, 1);
      void w;
    },
    alarm2(i, w) { catapultAlarm2(i, w, "b_catapulta_bullet"); },
    alarm3(i, w) {
      const dix = i.dirox, diy = i.diroy;
      if (!w.placeFree(i, i.x, i.y)) {
        const n = w.create("enemy_catapulta", i.x + 50, i.y - 20);
        n.action = 1; n.alarm.set(0, 13); n.dirox = dix; n.diroy = diy;
        if (i.eco) { n.eco = i.eco; n.siegeGo = i.siegeGo || 0; if (i.ramTarget) n.ramTarget = i.ramTarget; } // §9.376
        w.destroy(i);
      }
    },
    alarm4: catapultReload,
    step(i, w) {
      const g = w.g, n = sightK(w); // §9.88: 1 - night, anche nel crepuscolo
      const near = (obj, r) => seenNear(w, i, obj, r + r * n, 2.01 * r); // §6.3 N3: stesso risultato di distance_to_object(instance_nearest) < r + r*n
      i.visible = near("ally_unit", 150) || near("ally_build", 200) || i.hit === 1 || near("castello", 500)
        || near("torre", 500) || w.room === "menu" || g.fogville === 0;
      const diro = i.direction;
      if (i.life <= 0) {
        const corpse = w.create("enemy_catapulta_corpse", i.x, i.y);
        if (i.hover === 1) { i.hover = 0; g.enemyhover = 0; }
        w.destroy(i);
        corpse.direction = diro;
        return;
      }
      i.autospeed = 2 * iso(i.direction);
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      if (i.action === 1 && i.x === i.dirox && i.y === i.diroy) { i.action = 0; i.speed = 0; i.retreat = 0; }
      if (i.action === 1) siegeMove(w, w.path, i);
      retreatStuck(i); // §6.7
      if (i.action === 1 && !w.placeEmpty(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-20, 20); i.diroy += irandomRange(-20, 20); }
      if (i.action === 1 && !w.placeFree(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-30, 30); i.diroy += irandomRange(-30, 30); }
      if (w.number("torre_placer") > 0) g.sele = 1;
      if (i.action === 0 && i.loaded === 0) { i.action = 3; i.alarm.set(4, RELOAD_STEP); i.step = 0; }
      // §9.80: nella nebbia vede meno (era: fermo)
      const range = (1 - 0.5 * g.night) * 850 * fogSight(w, i);
      if (catapultAuto(i, w, forcedTarget(i) || "ally_build", range) === "exit") return;
      ANIM.enemy_catapulta(i, w);
    },
    collisions: {
      arciere_bullet(i, w) {
        if (i.action !== 0 && i.action !== 1) return;
        const a = w.nearest(i.x, i.y, "ally_arciere");
        i.action = 1;
        if (a) { i.dirox = a.x; i.diroy = a.y; }
        // alarm[0]=0 non e' mai vero (un alarm scattato vale -1): niente passo
        if (i.alarm.get(0) === 0) i.alarm.set(0, 13);
        i.warwork = 1;
      },
    },
    drawGUI: enemyPanel("ico_catapulta"),
  };
}
