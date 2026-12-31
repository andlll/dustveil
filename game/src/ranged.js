// Arcieri e frecce: arciere alleato, le quattro frecce (arciere_bullet e
// arciere_bullet_t alleate, b_arciere_bullet e b_arciere_bullet_t nemiche),
// il presidio di torri e castello, le frecce del centro, la torre nemica e
// le bandiere. Trascrizione di src/objects/<oggetto>/; nomi originali.
// (L'arciere nemico e' in enemies.js con gli altri nemici.)

import { audio } from "./audio.js"; // §9.139
import { hintOnce } from "./hints.js";
import { tr } from "./i18n.js";
import { ANIM } from "./animTables.js";
import { pointDirection, pointDistance, lengthdirX, lengthdirY, degtorad, irandomRange } from "./gm.js";
import { GRID, generateFields, scrMove, moveFlowField, mpPotentialStep, arriveIfBlocked, seesGoal, seesTarget, armStopTimer, stopTimer, rallyRetry, onFormationSlot, destinationBack, rallyGo, snapToSlot, moveStalled, roadEnded } from "./pathing.js";
import { REPOS_WAIT, shootable, firingSpot, aimArrow, arrowStopped, towerTarget, towerArrow } from "./archery.js";
import { phaseOf, walkCycle, boxSelect, escapeDeselect, unitDrawEnd, unitPanel, controlGroups, dcOn, dcArm } from "./units.js";
import { baseCounters, revealBuilding } from "./enemybuild.js";
import { holdStill } from "./siege.js";
import { lmStep, lmReady } from "./lastmile.js";
import { ST, huntHit, fogView } from "./stealth.js"; // §9.148, §9.375
import { lostBuilding } from "./economy.js";
import { garrisonCreate, garrisonShoot, garrisonAI, ENEMY_GARRISON, garrisonStart } from "./enemygarrison.js";
import { showDamage } from "./damage.js";
import { burnTick } from "./effects.js";
import { bloodHit } from "./blood.js";
import { dhypot, dsin } from "./dmath.js"; // §9.152
import { spriteBounds } from "./sprites.js"; // §9.257

const iso = (dir) => 1 - 0.36 * Math.abs(dsin(degtorad(dir)));
// [§9.170, richiesta dell'autore] la freccia che colpisce un'unita': il colpo
// della zappa (§9.168), piu' piano (le raffiche ne fanno tanti: audio.js ne
// lascia al piu' 4 insieme, a 45 ms l'uno dall'altro)
const ARROW_HIT_VOL = 0.7;
const BLACK = 0, GREEN = 0x008000, WHITE = 0xffffff;

// ---------------------------------------------------------------- frecce

// Frecce alleate [C, arciere_bullet / arciere_bullet_t]: 27 px per passo
// (20 quelle degli arcieri, che la riassegnano), 33 passi di vita. Danni
// per tipo di nemico; contro il cavaliere la freccia sparisce al passo dopo
// invece che subito.
const ALLY_HIT = { enemy_warrior: 6, enemy_picchiere: 6, enemy_arciere: 6, enemy_cavaliere: 4,
                   enemy_ariete: 3, enemy_catapulta: 3, enemy_omino: 5 }; // §9.44: come la freccia nemica sul civile

// [§9.257, segnalazione dell'autore: "ci sono alcuni personaggi nemici che
// l'arciere non riesce a colpire (soldati vicini ai campi di grano attorno al
// mulino)"] Il bersaglio del clic destro dell'arciere della nebbia: i soldati
// nemici (fanti, picchieri, arcieri) hanno la maschera ow73, ai piedi: un
// clic sul corpo o sulla testa non trovava nessuno, e col tiro preciso (solo
// al bersaglio scelto) l'arciere andava li' senza tirare. Come prima la
// maschera; se li' non c'e' nessuno, il nemico visibile nel cui disegno cade
// il punto (fra piu' d'uno, quello coi piedi piu' vicini al punto)
export function huntPick(w, x, y) {
  const e = w.instancePosition(x, y, "enemy_unit");
  if (e) return e;
  let best = null, bd = Infinity;
  for (const o of w.all("enemy_unit")) {
    if (!o.alive || o.visible === false || !o.sprite_index || !w.assets) continue;
    const b = spriteBounds(w.assets, o.sprite_index, o.x, o.y, o.image_xscale, o.image_yscale);
    if (!b || x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    const d = dhypot(x - o.x, y - o.y);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

export function allyArrow(tower) {
  const collisions = {};
  for (const [name, dmg] of Object.entries(ALLY_HIT)) {
    collisions[name] = (i, w, other) => {
      if (i.hunt) huntHit(w, i, other, dmg); // §9.148: l'arciere della nebbia
      else other.life -= dmg;
      bloodHit(w, other, i.direction, "arrow"); // §9.117 (non sulle macchine d'assedio: blood.js)
      if (name !== "enemy_ariete" && name !== "enemy_catapulta") other.hit = 1;
      other.alarm.set(5, 47);
      if (other.visible !== false) audio.play("zappa", i.x, i.y, ARROW_HIT_VOL); // §9.170: la freccia che colpisce
      if (name === "enemy_cavaliere") i.alarm.set(0, 1); else w.destroy(i);
    };
  }
  return {
    create(i, w) {
      i.alarm.set(0, 33);
      // arciere_bullet_t: mira al nemico piu' vicino (torri, castello, centro).
      // [§6.5] al bersaglio scelto dall'edificio, con la linea libera
      if (tower) {
        const e = i.towerTarget && i.towerTarget.alive ? i.towerTarget : w.nearest(i.x, i.y, "enemy_unit");
        if (e) i.direction = pointDirection(i.x, i.y, e.x, e.y);
        if (i.towerTarget && i.towerFrom) aimArrow(i, i.towerTarget, i.towerFrom.y - i.y, i.towerFrom);
      }
      i.speed = 27;
      audio.play("arco", i.x, i.y); // §9.139: la freccia scoccata (arcieri, torri, castello, centro)
    },
    alarm0(i, w) { w.destroy(i); },
    step(i, w) {
      i.image_angle = i.direction; i.depth = -i.y - 5;
      if (arrowStopped(i, w)) w.destroy(i); // §6.4
    },
    collisions,
  };
}

// Frecce nemiche [C, b_arciere_bullet / b_arciere_bullet_t]: mirano
// all'alleato piu' vicino. Il colpito scappa di 200 px (il cavaliere di 300
// con b_arciere_bullet) se non sta combattendo; il civile scappa sempre;
// catapulte e arieti fermi scappano (solo b_arciere_bullet mette warwork 4).
const ENEMY_HIT = { ally_warrior: 6, ally_picchiere: 6, ally_arciere: 6, ally_cavaliere: 4, ally_omino: 5,
                    ally_ariete: 3, ally_catapulta: 3 };

export function enemyArrow(tower) {
  const collisions = {};
  for (const [name, dmg] of Object.entries(ENEMY_HIT)) {
    collisions[name] = (i, w, o) => {
      const io_x = i.x, io_y = i.y;
      o.life -= dmg;
      bloodHit(w, o, i.direction, "arrow"); // §9.117
      o.hit = 1;
      o.alarm.set(5, 47);
      const away = (r) => {
        const d = pointDirection(io_x, io_y, o.x, o.y);
        return [o.x + lengthdirX(r, d), o.y + lengthdirY(r, d)];
      };
      if (name === "ally_omino") {
        o.alarm.set(10, 10);
        [o.flaggox, o.flaggoy] = away(200);
      } else if (name === "ally_ariete" || name === "ally_catapulta") {
        if (o.action === 0) {
          if (o.alarm.get(0) < 1) o.alarm.set(0, 10);
          [o.dirox, o.diroy] = away(200);
          o.action = 1; o.step = 0;
          if (!tower) o.warwork = 4;
        }
      } else if (o.warwork === 0) {
        o.alarm.set(10, 10);
        [o.flaggox, o.flaggoy] = away(name === "ally_cavaliere" && !tower ? 300 : 200);
      }
      if (o.visible !== false) audio.play("zappa", io_x, io_y, ARROW_HIT_VOL); // §9.170
      w.destroy(i);
    };
  }
  return {
    create(i, w) {
      i.alarm.set(0, 33);
      // [§6.5] le frecce della torre nemica al bersaglio scelto dalla torre
      const a = i.towerTarget && i.towerTarget.alive ? i.towerTarget : w.nearest(i.x, i.y, "ally_unit");
      if (a) { i.direction = pointDirection(i.x, i.y, a.x, a.y); i.speed = 27; }
      if (a && i.towerTarget && i.towerFrom) aimArrow(i, a, i.towerFrom.y - i.y, i.towerFrom);
      // §9.139: la freccia scoccata. La CPU tira sempre a un'unita' del
      // giocatore a portata: si sente anche se chi tira e' nella nebbia, come
      // si vede la freccia che arriva
      if (a) audio.play("arco", i.x, i.y);
    },
    alarm0(i, w) { w.destroy(i); },
    step(i, w) {
      i.image_angle = i.direction; i.depth = -i.y - 5;
      if (arrowStopped(i, w)) w.destroy(i); // §6.4
    },
    collisions,
  };
}

// Collision_b_arciere_bullet di guerriero, picchiere e cavaliere [C]: chi
// e' colpito va verso l'arciere nemico piu' vicino, se lo vede.
// `warwark` (sic) non e' mai assegnata: vale 0 e la condizione e' sempre
// vera (§3.11).
export function counterArcher(i, w) {
  const a = w.nearest(i.x, i.y, "enemy_arciere");
  const vis = !!a && a.visible === true;
  i.visib = vis ? 1 : 0;
  if ((i.action === 0 || i.action === 1) && vis) {
    i.action = 1;
    i.target_eu = null;
    i.dirox = a.x; i.diroy = a.y;
    i.warwork = 4;
    if (i.speed === 0) i.alarm.set(0, 13);
  }
}

// ------------------------------------------------------- arciere alleato

const ARC = "ally_arciere";
// [§9.148] le fasi del tiro (13, 30, 13 di sempre): quelle dell'arciere della
// nebbia secondo il modo (alarm2 usa la prima e la terza fra un tiro e l'altro)
const PHASES = [13, 30, 13];
const phases = (i) => (!i.hunter ? PHASES : i.shotMode === "furtivo" ? ST.stealthPhases : ST.rapidPhases);

export function allyArcher(p) {
  const stopHere = (i) => {
    i.action = 0; i.dirox = i.x; i.diroy = i.y; i.warwork = 0; i.step = 0; p.occupy(i); i.speed = 0;
    i.anchorX = null; i.anchorY = null; i.repos = 0; // §6.4: fine del combattimento
  };
  // §6.4: nemici a tiro ma nessuno in linea. Se sta gia' andando verso un
  // punto di tiro continua; arrivato (o se inseguiva il nemico) si ferma e
  // cerca un punto vicino col guinzaglio; senza punto resta li' e riprova
  // fra REPOS_WAIT passi.
  const reposition = (i, w, t, range) => {
    if (i.repos === 1) {
      if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) >= 12) return;
      i.repos = 0; i.action = 0; i.warwork = 0; i.step = 0; i.speed = 0; p.occupy(i);
      i.reposAt = w._stepNo + REPOS_WAIT;
      return;
    }
    if (i.action === 1 && i.warwork === 1) { i.action = 0; i.warwork = 0; i.step = 0; i.speed = 0; p.occupy(i); }
    if ((i.reposAt || 0) > w._stepNo) return;
    const spot = firingSpot(w, p, i, t, range);
    if (!spot) { i.reposAt = w._stepNo + REPOS_WAIT; return; }
    scrMove(p, i, spot[0], spot[1]);
    i.dirox = spot[0]; i.diroy = spot[1];
    if (i.action !== 1) { i.alarm.set(0, 15); i.step = 0; }
    i.action = 1; i.warwork = 4; i.repos = 1;
  };
  // [§9.209, segnalazione dell'autore] L'arciere della nebbia (livello 7)
  // col bersaglio scelto dal clic destro. Prima, come gli altri arcieri:
  // uscito il bersaglio dalla gittata (o coperta la linea di tiro, senza un
  // punto di tiro vicino) si fermava e lo dimenticava se era oltre `comp`
  // (200 px); e arrivato al punto cliccato camminava sul posto se nessun
  // nemico era entro 800 px (move: il passo verso il nemico piu' vicino,
  // non verso il bersaglio). Ora lo insegue finche' e' vivo: a tiro e in
  // linea tira; coperto cerca un punto di tiro e, se non c'e', si avvicina;
  // fuori tiro gli va dietro (il percorso si rifa' quando il bersaglio si e'
  // spostato di CHASE_MOVE px). Se non lo vede piu' va dove l'ha visto
  // l'ultima volta (huntX, huntY): arrivato, lo lascia. Se non c'e' strada
  // (bloccato, o il punto non si raggiunge) si ferma e aspetta che il
  // bersaglio si sposti, senza camminare sul posto.
  const CHASE_MOVE = 64;
  const forget = (i) => { stopHere(i); i.atkorder = 0; i.atktarget = null; i.huntX = null; i.huntY = null; i.chaseX = null; i.chaseY = null; };
  const stopShot = (i) => { i.action = 0; i.warwork = 0; i.step = 0; i.speed = 0; p.occupy(i); };
  // Il percorso verso (tx, ty): scrMove cerca la meta fra le celle valide
  // del goal field che l'unita' ha (findValidCellBackwards, entro 9 celle
  // dal punto). Dopo il clic destro e' quello dell'ordine, calcolato dal
  // bersaglio: con il bersaglio dietro le mura la meta restava dentro, la
  // cella dell'arciere non aveva direzione e camminava sul posto. Se dalla
  // meta non si arriva all'arciere, prima il campo calcolato da lui: la meta
  // e' allora la cella raggiungibile accanto al bersaglio (o nessuna: resta).
  const huntPath = (i, tx, ty) => {
    p.free(i);
    const f = i.goal_field;
    if (!(f instanceof Int32Array) || p.fieldAt(f, Math.floor(i.x / GRID), Math.floor(i.y / GRID)) === -1) generateFields(p, i, i.x, i.y);
    scrMove(p, i, tx, ty);
  };
  const huntChase = (i, w, t) => {
    const seen = t.visible === true, tx = i.huntX, ty = i.huntY, now = w._stepNo;
    if (!seen && pointDistance(i.x, i.y, tx, ty) < 48) { forget(i); return "exit"; }
    const moved = i.chaseX === null || i.chaseX === undefined || pointDistance(i.chaseX, i.chaseY, tx, ty) > CHASE_MOVE;
    if (i.warwork !== 1 || moved) {
      i.chaseX = tx; i.chaseY = ty;
      huntPath(i, tx, ty);
      armStopTimer(i, 1200);
      if (i.action !== 1) { i.alarm.set(0, 15); i.step = 0; }
      i.action = 1; i.warwork = 1; i.repos = 0; i.anchorX = null; i.anchorY = null;
      i.huntPX = i.x; i.huntPY = i.y; i.huntPN = now;
      return "exit";
    }
    // in cammino senza avanzare (16 px in 90 passi: altre unita' in mezzo,
    // un passaggio chiuso): come arrivato
    if (i.action === 1) {
      if (pointDistance(i.x, i.y, i.huntPX, i.huntPY) > 16) { i.huntPX = i.x; i.huntPY = i.y; i.huntPN = now; }
      else if (now - i.huntPN > 90) { i.dirox = i.x; i.diroy = i.y; }
    }
    // arrivato dove portava il percorso (o fermato da arriveIfBlocked e dal
    // timer: dirox = x): senza vederlo lo lascia, se no aspetta che si sposti
    if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) < 12) {
      if (!seen) { forget(i); return "exit"; }
      i.action = 0; i.step = 0; i.speed = 0; p.occupy(i);
    }
    return "exit";
  };
  // Il caricamento del tiro (2 s col furtivo) comincia solo se allo scocco
  // il bersaglio sara' ancora a tiro (col passo che ha), e non si annulla
  // finche' resta entro DRAW_KEEP volte la gittata (la freccia vola oltre:
  // 660 px, 900 la furtiva): un nemico che si allontanava usciva di tiro a
  // ogni caricamento e il tiro non partiva mai.
  const DRAW_KEEP = 1.25;
  const huntOrder = (i, w, t, range) => {
    if (t.visible === true || i.huntX === null || i.huntX === undefined) { i.huntX = t.x; i.huntY = t.y; }
    i.targvalid = t.visible === true ? 1 : 0;
    let vx = 0, vy = 0;
    if (i.huntT === t.id) {
      vx = t.x - i.huntLX; vy = t.y - i.huntLY;
      const v = pointDistance(0, 0, vx, vy);
      if (v > 8) { vx = (vx * 8) / v; vy = (vy * 8) / v; }
    }
    i.huntT = t.id; i.huntLX = t.x; i.huntLY = t.y;
    const d = w.distanceToInstance(i, t), drawing = i.warwork === 2;
    let near = d < range * (drawing ? DRAW_KEEP : 1);
    if (near && !drawing) {
      const P = phases(i), T = 2 * P[0] + P[1];
      near = d + pointDistance(i.x, i.y, t.x + vx * T, t.y + vy * T) - pointDistance(i.x, i.y, t.x, t.y) < range;
    }
    if (near) {
      if (w.shotClear(i.x, i.y, t.x, t.y)) {
        i.shot = t; i.repos = 0;
        if (i.warwork === 2) {
          i.targetx = t.x; i.targety = t.y;
          i.direction = pointDirection(i.x, i.y, t.x, t.y);
          p.occupy(i);
        } else {
          i.action = 2; i.warwork = 2; i.step = 0; i.speed = 0; p.occupy(i); i.alarm.set(2, phases(i)[0]);
          i.direction = pointDirection(i.x, i.y, t.x, t.y);
        }
        return "exit";
      }
      if (i.warwork === 2) stopShot(i);
      // coperto: verso un punto di tiro (§6.4), se c'e'
      if (i.repos === 1) {
        if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) >= 12) return "exit";
        i.repos = 0;
      } else if ((i.reposAt || 0) <= w._stepNo) {
        const spot = firingSpot(w, p, i, t, 0.9 * range);
        if (spot) {
          scrMove(p, i, spot[0], spot[1]);
          i.dirox = spot[0]; i.diroy = spot[1];
          if (i.action !== 1) { i.alarm.set(0, 15); i.step = 0; }
          i.action = 1; i.warwork = 4; i.repos = 1; i.chaseX = null;
          return "exit";
        }
        i.reposAt = w._stepNo + REPOS_WAIT;
      }
    } else if (i.warwork === 2) stopShot(i);
    return huntChase(i, w, t);
  };
  // [§9.209] la freccia dell'arciere della nebbia: dove sara' il bersaglio
  // in cammino quando arriva (lo spostamento dell'ultimo passo, al piu' 8
  // px, per i passi di volo a 20 px per passo). Prima mirava dov'era:
  // un nemico che camminava di lato non veniva mai colpito.
  const leadPoint = (b, t) => {
    let vx = t.x - t.xprevious, vy = t.y - t.yprevious;
    const v = pointDistance(0, 0, vx, vy);
    if (v > 8) { vx = (vx * 8) / v; vy = (vy * 8) / v; }
    let n = pointDistance(b.x, b.y, t.x, t.y) / 20;
    n = pointDistance(b.x, b.y, t.x + vx * n, t.y + vy * n) / 20;
    return { x: t.x + vx * n, y: t.y + vy * n };
  };
  const leftClick = (i, w) => {
    const g = w.g;
    if (!(i.hover === 1 && w.input.mouseReleased[0])) return;
    if (dcOn(i, w)) {
      const c = w.cam;
      for (const o of w.all(ARC)) {
        if (o.x > c.x && o.x < c.x + c.w && o.y > c.y && o.y < c.y + c.h) { o.selected = 1; g.sel += 1; g.milsel += 1; g.arcsel += 1; }
      }
    }
    if (g.sele > -1 && i.selected === 0) {
      i.selected = 1;
      g.arcsel++;
      g.milsel += 1;
      if (!dcOn(i, w)) g.sel += 1;
      if (!dcOn(i, w)) dcArm(i, w);
    }
    hintOnce(w, "hint_multi", "multihint", i.x, i.y, w.room === "match");
    if (g.sele === -1) {
      if (i.selected === 1) { g.sel -= 1; g.milsel -= 1; g.arcsel -= 1; }
      i.selected = 0;
    }
  };
  const destination = (i, w) => {
    if (i.action === 1 && !onFormationSlot(i) && !w.placeFree(i, i.dirox, i.diroy)) { // §8.11
      if (i.creation !== 1) {
        destinationBack(i, 32); // §9.20
      } else if (!rallyRetry(w, p, i, (x, y) => scrMove(p, i, x, y))) { i.dirox += irandomRange(-32, 32); i.diroy += irandomRange(-32, 32); } // §7.10
    }
  };
  // azione 13, movimento [C]: flow field oltre 500 px
  const move = (i, w) => {
    if (i.target_eu && !i.target_eu.alive) i.target_eu = null;
    if (i.action === 1) {
      const moveOrder = (i.warwork === 0 || i.warwork === 4) && i.presidiowork === 0; // §6.2 D
      if (moveOrder && moveStalled(w, p, i)) return; // §9.71
      // [§9.397] il nemico scelto col clic destro, o la torre da presidiare,
      // dove non si arriva: il piu' vicino possibile (chi e' a tiro lo si
      // tira anche da li'). L'arciere della nebbia ha gia' il suo (huntChase)
      if (((i.warwork === 1 && i.repos !== 1 && !(i.hunter && i.atkorder === 1)) || i.presidiowork === 1)
          && pointDistance(i.x, i.y, i.dirox, i.diroy) > 500
          && roadEnded(w, p, i, i.atkorder === 1 && i.atktarget ? i.atktarget : { x: i.dirox, y: i.diroy })) {
        i.atkorder = 0; i.atktarget = null; i.presidiowork = 0;
        return;
      }
      // [§9.64] verso la torre o il castello da presidiare: col campo anche
      // da vicino se in linea retta c'e' un ostacolo (prima: dritto, e con
      // un edificio in mezzo camminava sul posto)
      const garr = i.presidiowork === 1 && !seesTarget(w, p, i, w.nearest(i.dirox, i.diroy, "ally_build"));
      // [§9.147] vicino alla meta l'ultimo tratto (gli ordini di movimento:
      // non verso un presidio ne' all'attacco)
      const lm = moveOrder && lmReady(w, i, i.dirox, i.diroy, 500);
      const hunt = i.hunter && i.atkorder === 1 && i.warwork === 1; // §9.209: dietro al bersaglio scelto
      if (!lm && (pointDistance(i.x, i.y, i.dirox, i.diroy) > 500 || !w.placeFreeForSlot(i, i.x, i.y) || ((moveOrder || hunt) && !seesGoal(p, i)) || garr)) {
        const otro = w.instancePlace(i, i.x, i.y, "ally_unit");
        if (otro) {
          // [§9.147] non si aspetta chi sta aspettando noi (come i fanti,
          // units.js noYield): due arcieri sovrapposti si aspettavano a vicenda
          if (otro.ordo === undefined || otro.ordo > i.ordo || otro.action !== 1
              || (otro.yieldId === i.id && otro.yieldAt >= w._stepNo - 1)) moveFlowField(w, p, i); // §8.11: assedio
          else { i.step = 0; i.alarm.set(0, i.alarm.get(0) + 1); i.yieldId = otro.id; i.yieldAt = w._stepNo; } // §9.147: moveStalled
        } else moveFlowField(w, p, i);
      } else {
        if ((i.warwork === 0 || i.warwork === 4) && i.presidiowork === 0) {
          if (!lmStep(w, p, i, i.dirox, i.diroy, 500)) mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed); // §9.147
          arriveIfBlocked(i); // §6.1 n.89
        }
        if (i.presidiowork === 1) mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed);
        if (hunt) { mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed); arriveIfBlocked(i); return; } // §9.209
        const n = w.nearest(i.x, i.y, "enemy_unit");
        if (i.warwork === 1 && n && w.distanceToInstance(i, n) < 800 * iso(i.direction) ) mpPotentialStep(w, i, n.x, n.y, i.autospeed);
      }
    }
    // [Richiesta dell'autore] niente piu' ricalcolo del campo quando la
    // cella d'arrivo diventa un ostacolo: ognuno ha la sua casella
    // (units.js, formation e flowMovement)
  };
  // azione 14, attacco [C]: tira entro 600 px (al bersaglio scelto col
  // click destro, se c'e'), si avvicina entro `comp` a un nemico visibile.
  // [Correzione decisa dall'autore, §3.11 n.44] con un bersaglio scelto
  // l'originale non assegnava target_auto_valid (0): fuori tiro l'arciere
  // lo dimenticava. Qui vale la visibilita' del bersaglio scelto.
  const attack = (i, w) => {
    if (!w.exists("enemy_unit")) {
      if (i.warwork === 1 || i.warwork === 2 || i.action === 2) {
        i.action = 0; i.warwork = 0; i.speed = 0; p.occupy(i); i.target_eu = null;
      }
      i.anchorX = null; i.anchorY = null; // §6.4
      return null;
    }
    if (!(i.atktarget && i.atktarget.alive)) { i.atkorder = 0; i.atktarget = null; }
    // [§9.148] l'arciere della nebbia col tiro furtivo tira solo al bersaglio
    // scelto col clic destro: niente tiri ne' inseguimenti da solo
    const stealthy = i.hunter && i.shotMode === "furtivo";
    if (stealthy && i.atkorder === 0) {
      if (i.warwork === 2 || (i.action === 1 && i.warwork === 1)) { i.action = 0; i.warwork = 0; i.step = 0; i.speed = 0; p.occupy(i); }
      return null;
    }
    const fv = i.atkorder === 0 ? fogView(w, i) : 1; // [§9.375] nella nebbia, da solo, a meta' (come i nemici)
    const R = (stealthy ? ST.stealthRange : 600) * fv;
    const k = iso(i.direction);
    if (i.hunter && i.atkorder === 1) return huntOrder(i, w, i.atktarget, R * k); // §9.209
    let valid = false;
    valid = (i.atkorder === 0 ? w.nearest(i.x, i.y, "enemy_unit") : i.atktarget).visible === true;
    i.targvalid = valid ? 1 : 0;
    const t = i.atkorder === 0 ? w.nearest(i.x, i.y, "enemy_unit") : i.atktarget;
    if (w.distanceToInstance(i, t) < R * k) {
      // §6.4: il piu' vicino a tiro con la linea libera (o quello scelto, se
      // e' in linea); se nessuno, ci si sposta nei paraggi
      const s = i.atkorder === 0 ? shootable(w, i, "enemy_unit", (o) => w.distanceToInstance(i, o) < R * k)
        : (w.shotClear(i.x, i.y, t.x, t.y) ? t : null);
      if (!s) {
        if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.step = 0; i.speed = 0; p.occupy(i); }
        reposition(i, w, t, 0.9 * R * k);
        return "exit";
      }
      i.shot = s;
      if (i.warwork === 2) {
        i.targetx = s.x; i.targety = s.y;
        i.direction = pointDirection(i.x, i.y, i.targetx, i.targety);
        p.occupy(i);
      }
      if (i.warwork === 0 || i.warwork === 1 || (i.warwork === 4 && i.repos === 1)) {
        i.action = 2; p.occupy(i); i.warwork = 2; i.alarm.set(2, phases(i)[0]); i.repos = 0;
      }
      return "exit";
    } else if (i.warwork === 2) {
      i.action = 0; i.warwork = 0; i.step = 0; p.occupy(i); i.speed = 0;
      return "exit";
    }
    if (i.action !== 1 && i.warwork !== 2) {
      if (w.distanceToInstance(i, t) < i.comp * k * fv && valid) {
        if (i.warwork === 0 || i.warwork === 1) {
          i.dirox = t.x; i.diroy = t.y;
          if (i.action !== 1) { i.alarm.set(0, 15); i.step = 0; scrMove(p, i, i.dirox, i.diroy); p.free(i); }
          i.action = 1; i.warwork = 1;
          return "exit";
        }
      } else {
        stopHere(i);
        if (i.atkorder !== 0) { i.atktarget = null; i.atkorder = 0; }
        return "exit";
      }
    }
    if (i.action === 1 && i.warwork === 1 && i.atkorder === 0
        && (w.distanceToInstance(i, w.nearest(i.x, i.y, "enemy_unit")) > 800 * k || !valid)) {
      stopHere(i);
      return "exit";
    }
    return null;
  };
  // azione 15, presidio [C]: arrivato a meno di 10 px dalla torre (2 posti)
  // o dal castello (4), l'arciere entra: sparisce e l'edificio tira una
  // freccia in piu'
  const garrison = (i, w, g) => {
    // fullt e fullc si calcolano prima di entrambi i controlli
    const blds = [["torre", 1], ["castello", 3], ["cinta_torre", 0]].map(([n, max]) => { // §9.337: la torretta, 1 posto
      const b = w.nearest(i.dirox, i.diroy, n);
      return [b, b ? b.npresidio > max : false];
    });
    for (const [b, full] of blds) {
      if (i.presidiowork !== 1 || i.action !== 1 || !(b && w.distanceToInstance(i, b) < 10)) continue;
      if (!full) {
        (b.garrisonLives || (b.garrisonLives = [])).push(i.life); // §9.63: esce con la vita che aveva
        w.destroy(i);
        g.pop -= 2;
        if (i.selected === 1) { g.sel -= 1; g.milsel -= 1; g.arcsel -= 1; }
        b.npresidio += 1;
        return;
      }
      if (pointDistance(i.x, i.y, i.dirox, i.diroy) < 100 && i.action === 1) i.presidiowork = 0;
      i.action = 0;
    }
  };
  return {
    ...controlGroups(false),
    create(i, w) {
      const g = w.g;
      p.findFreeSpawn(i);
      generateFields(p, i, i.x, i.y);
      Object.assign(i, {
        action: 0, idling: 1, step: 0, phase: 1, hov: 0, hover: 0, dc: 0, autospeed: 0, warwork: 0, atkorder: 0,
        atktarget: null, firework: 0, comp: 700, presidiowork: 0, life: 55, slife: 55, hit: 0, targvalid: 0,
        selected: 0, creation: 0, assi: 0, target_eu: null, flaggox: null, flaggoy: null, targetx: 0, targety: 0,
        foodx: 0, foody: 0, xprev: i.x, yprev: i.y,
      });
      g.pop += 2;
      g.order++;
      i.ordo = g.order * 4;
      i.dirox = i.x; i.diroy = i.y;
    },
    roomStart(i) { p.occupy(i); },
    alarm0: walkCycle,
    alarm1(i) { i.dc = 0; },
    // Alarm_2 [C]: tre fasi (13, 30, 13 passi), poi la freccia a 20 px per passo
    alarm2(i, w) {
      if (i.action !== 2) return;
      const P = phases(i); // §9.148
      // [§9.267] il tiro furtivo: subito, ma dopo una freccia la ricarica
      // (reloadUntil); anche fermandosi e ripartendo. Solo il furtivo: col
      // rapido si tira subito
      if (i.step === 0 && i.hunter && i.shotMode === "furtivo" && (i.reloadUntil || 0) > w._stepNo) { i.alarm.set(2, i.reloadUntil - w._stepNo); return; }
      if (i.step === 0) { i.step = 1; i.alarm.set(2, P[0]); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(2, P[1]); return; }
      if (i.step !== 2) return;
      i.step = 0;
      i.alarm.set(2, P[2]);
      // §6.4: la freccia va al bersaglio scelto se e' ancora in linea; se
      // nel frattempo un edificio si e' messo in mezzo, il tiro si annulla
      const t = i.shot && i.shot.alive ? i.shot : null;
      if (!t || !w.shotClear(i.x, i.y, t.x, t.y)) { i.action = 0; i.warwork = 0; i.step = 0; return; }
      const b = w.create("arciere_bullet", i.x, i.y - 40);
      aimArrow(b, i.hunter ? leadPoint(b, t) : t); // §9.209
      b.speed = 20;
      // [§9.148] la freccia dell'arciere della nebbia: il modo e da dove e'
      // partita (il rumore porta li'); la furtiva vola piu' lontano
      if (i.hunter) {
        b.hunt = { mode: i.shotMode, x: i.x, y: i.y };
        if (i.shotMode === "furtivo") { b.alarm.set(0, 45); i.reloadUntil = w._stepNo + ST.stealthReload; } // §9.267
      }
    },
    // Alarm_3 (nato in un posto occupato): nessuno lo arma per l'arciere
    alarm5(i) { i.hit = 0; },
    alarm8: stopTimer, // §9.69
    alarm10(i, w) {
      if (i.flaggox === null || i.flaggox === undefined) return;
      i.dirox = i.flaggox; i.diroy = i.flaggoy;
      i.anchorX = null; i.anchorY = null; i.repos = 0; // §6.4
      armStopTimer(i, 3000); // §9.69
      if (i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
      i.action = 1;
      i.warwork = 4;
      if (w.positionMeeting(i.flaggox, i.flaggoy, "enemy_unit")) i.warwork = 1;
      if (!w.positionMeeting(i.dirox, i.diroy, "torre") && !w.positionMeeting(i.dirox, i.diroy, "castello") && !onTurret(w, i.dirox, i.diroy)) i.presidiowork = 0;
      rallyGo(p, i); // §9.30 (era scrMove)
    },
    stepBegin(i, w) { if (w.number("torre_placer") > 0) w.g.sele = 1; },
    step(i, w) {
      const g = w.g;
      leftClick(i, w);
      const diro = i.direction;
      if (i.life <= 0) {
        p.free(i);
        w.destroy(i);
        g.pop -= 2;
        const corpse = w.create("arciere_corpse", i.x, i.y);
        corpse.direction = diro;
        if (i.selected === 1) { g.sel -= 1; g.arcsel -= 1; g.milsel -= 1; }
        return;
      }
      i.autospeed = 4 * iso(i.direction);
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      snapToSlot(w, i); // §9.30
      if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) < 10 && i.atkorder === 0) {
        i.action = 0; i.warwork = 0; i.creation = 0; i.speed = 0;
      }
      ANIM[ARC](i, w);
      boxSelect(i, w, "arcsel");
      // "se posto in cui fermarsi e' occupato", ripetuto due volte [C].
      // [Correzione decisa dall'autore, §3.11 n.43] non durante un ordine di
      // presidio: la destinazione e' l'edificio, mai libero, e scivolava
      // verso l'arciere fino a fermarlo prima di entrare.
      // [§9.209] non dietro al bersaglio scelto dell'arciere della nebbia: la
      // meta (accanto al bersaglio, che la occupa) tornava indietro di 64 px
      // a passo verso l'arciere finche' non era libera, anche fin quasi a lui
      if (i.presidiowork !== 1 && !(i.hunter && i.atkorder === 1 && i.warwork === 1)) {
        destination(i, w);
        destination(i, w);
      }
      if (w.number("torre_placer") > 0) g.sele = 1;
      if (i.selected === 1 && w.number("attacco_clicker") === 0) {
        w.create("attacco_clicker", 0, 0);
        w.create("difesa_clicker", 0, 0);
      }
      if (i.hunter && i.selected === 1 && w.number("tiro_furtivo_clicker") === 0) { // §9.148
        w.create("tiro_furtivo_clicker", 0, 0);
        w.create("tiro_rapido_clicker", 0, 0);
      }
      move(i, w);
      if (attack(i, w) === "exit") return;
      garrison(i, w, g);
    },
    // Destroy [C]: lo stesso "clic fuori" del guerriero
    destroy(i, w) {
      const g = w.g;
      const hov = (n) => { let h = 0; for (const c of w.all(n)) h = c.hover === 1 ? 1 : 0; return h; };
      if (hov("attacco_clicker") !== 1 && hov("difesa_clicker") !== 1 && i.selected === 1 && g.sele === 0) {
        // [Correzione §3.9 n.30] anche arcsel
        g.sel -= 1; g.milsel -= 1; g.arcsel--; i.selected = 0;
        for (const n of ["attacco_clicker", "difesa_clicker"]) for (const c of w.all(n)) w.destroy(c);
      }
      p.free(i);
    },
    globalLeftPressed(i, w) {
      const g = w.g;
      if (g.sele === 0 && i.selected === 1) { g.sel -= 1; g.milsel -= 1; g.arcsel -= 1; i.selected = 0; }
    },
    globalRightReleased(i, w) {
      if (i.selected !== 1) return;
      if (holdStill(i, w)) return; // §9.31 (siege.js)
      for (const u of w.all("ally_unit")) if (u.selected === 1) p.free(u);
      armStopTimer(i, 1200); // §9.69
      i.dirox = w.mouse.x; i.diroy = w.mouse.y;
      i.anchorX = null; i.anchorY = null; i.repos = 0; // §6.4: nuovo ordine, niente guinzaglio
      i.huntX = null; i.huntY = null; i.chaseX = null; i.chaseY = null; i.huntT = null; // §9.209
      i.creation = 0;
      if (i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
      i.action = 1;
      i.warwork = 4;
      const e = i.hunter ? huntPick(w, w.mouse.x, w.mouse.y) : w.instancePosition(w.mouse.x, w.mouse.y, "enemy_unit"); // §9.257
      if (e) { i.warwork = 1; i.atkorder = 1; i.atktarget = e; }
      else { i.atkorder = 0; i.atktarget = null; }
      if (!w.positionMeeting(i.dirox, i.diroy, "torre") && !w.positionMeeting(i.dirox, i.diroy, "castello") && !onTurret(w, i.dirox, i.diroy)) i.presidiowork = 0;
    },
    mouseEnter(i) { i.hover = 1; },
    mouseLeave(i) { i.hover = 0; },
    keyboard27: escapeDeselect,
    drawEnd(i, w, d) { unitDrawEnd(i, w, d, false); },
    drawGUI(i, w, d) { unitPanel(i, w, d, "ico_arciere"); },
  };
}

// ------------------------------------------------- presidio ed edifici

// torre e castello [C]: tirano frecce (arciere_bullet_t) ogni 50 passi se un
// nemico e' entro 600 px, una per arciere di presidio (posizioni fisse a
// destra o a sinistra secondo il nemico); click destro con arcieri
// selezionati: vanno a presidiarli; bandierine per ogni arciere entrato.
const GARRISON = {
  torre: {
    max: 2,
    right: [[20, -60], [20, -77]], left: [[-20, -60], [-20, -77]],
    flags: [[1, "flag_r", 0, -170]],
    textY: -200, barY: -205,
  },
  // [§9.337] la torretta delle mura nuove: un arciere
  cinta_torre: {
    max: 1,
    right: [[15, -110]], left: [[-15, -110]],
    flags: [[1, "flag_r", 0, -140]],
    textY: -175, barY: null,
  },
  castello: {
    max: 4,
    right: [[80, -170], [80, -180], [30, -30], [30, -40]], left: [[-200, -60], [-200, -77], [-30, -250], [-30, -260]],
    flags: [[1, "flag_r", 0, -110], [2, "flag_r2", 0, -270], [3, "flag_r", -150, -190], [4, "flag_r", 140, -210]],
    textY: -200, barY: null,
  },
};

// [§9.63, richiesta dell'autore] Gli arcieri di presidio escono: con
// l'edificio selezionato, un pulsante per arciere (l'icona nel cerchio
// bianco, come i pulsanti della caserma) nella prima riga, nel castello a
// destra di ariete, catapulta e annulla (§9.79: prima nella seconda riga,
// e barra e coda della produzione finivano in una terza). Il
// clic fa uscire un arciere accanto all'edificio (findFreeSpawn, nel suo
// Create), con la vita che aveva entrando; le frecce e le bandiere seguono
// il numero di arcieri rimasti. Coordinate in pixel CSS, come il Draw GUI.
const EXIT_ROW = 50, EXIT_X = { torre: 450, castello: 660, cinta_torre: 600 }, EXIT_DX = 70, EXIT_R = 30; // (§9.337: la torretta dopo porta e torretta del pezzo)
const EXIT_TIP = { torre: "Click to send this archer out of the tower.", castello: "Click to send this archer out of the fortress.",
                   cinta_torre: "Click to send this archer out of the turret." };
// [§9.337] il punto e' su una torretta delle mura nuove (la maschera e' la pianta)
const onTurret = (w, x, y) => !!w.instancePosition(x, y, "cinta_torre");

// il pulsante (indice) sotto il puntatore, o -1
function exitHover(name, i, w) {
  const inp = w.input;
  if (i.selected !== 1 || !inp || !inp.inside) return -1;
  for (let k = 0; k < i.npresidio; k++) {
    if (dhypot(inp.x - (EXIT_X[name] + EXIT_DX * k), inp.y - EXIT_ROW) < EXIT_R) return k;
  }
  return -1;
}

function sendOut(name, i, w) {
  if (i.npresidio <= 0) return;
  i.npresidio -= 1;
  const a = w.create("ally_arciere", i.x, i.y + (name === "torre" ? 60 : name === "cinta_torre" ? 50 : 140)); // il Create cerca un posto libero
  const life = i.garrisonLives && i.garrisonLives.length ? i.garrisonLives.pop() : null;
  if (life !== null) a.life = Math.min(a.slife, life);
  // le bandiere degli arcieri che non ci sono piu'
  for (const [n, obj, dx, dy] of GARRISON[name].flags) {
    const key = name === "torre" ? "flagged" : "flagged" + n;
    if (i.npresidio < n && i[key] === 1) {
      const f = w.nearest(i.x + dx, i.y + dy, obj);
      if (f) w.destroy(f);
      i[key] = 0;
    }
  }
}

export function garrisoned(name, base) {
  const G = GARRISON[name];
  return {
    ...base,
    // col puntatore su un pulsante d'uscita il clic non deseleziona
    globalLeftPressed(i, w) {
      if (exitHover(name, i, w) >= 0) return;
      if (base.globalLeftPressed) base.globalLeftPressed(i, w);
    },
    drawGUI(i, w, d) {
      if (base.drawGUI) base.drawGUI(i, w, d);
      if (i.selected !== 1 || i.npresidio <= 0) return;
      const h = exitHover(name, i, w), x0 = EXIT_X[name], y = EXIT_ROW;
      for (let k = 0; k < i.npresidio; k++) {
        d.setAlpha(k === h ? 0.99 : 0.69);
        d.circleColour(x0 + EXIT_DX * k, y, EXIT_R, WHITE, WHITE, false);
        d.setAlpha(1);
        d.spriteExt("ico_arciere", 0, x0 + EXIT_DX * k, y, 0.6, 0.6, 0, WHITE, 1);
      }
      if (h < 0) return;
      // la scheda in basso, come quella dei pulsanti di produzione
      const H = w.cam.cssH, title = tr("Archer"), desc = tr(EXIT_TIP[name]);
      d.setFont("GUI_1");
      const ex = d.panelExtra(370, title, desc, "");
      d.tooltipBegin(w);
      d.setAlpha(0.69);
      d.roundrectColourExt(20, H - 120, 370 + ex, H - 20, 60, 60, WHITE, WHITE, false);
      d.setAlpha(0.7);
      d.setColour(BLACK);
      d.setHalign("left");
      d.setValign("middle");
      d.text(40, H - 90, title);
      d.setFont("overdue");
      d.text(40, H - 52, desc);
      d.setFont("GUI_1");
      d.tooltipEnd(w);
      d.setAlpha(1);
    },
    create(i, w) {
      base.create(i, w);
      i.arm = 1;
      i.npresidio = 0;
      i.flagged = 0;
      for (let k = 1; k <= 4; k++) i["flagged" + k] = 0;
      // [§9.243] gli arcieri messi nell'editor (i.settings.garrison), dentro
      // da subito, a vita piena (le bandiere le mette il passo)
      const n = i.settings && i.settings.garrison;
      if (Number.isInteger(n) && n > 0) { i.npresidio = Math.min(G.max, n); i.garrisonLives = []; }
    },
    alarm0(i) { i.arm = 1; },
    // Mouse_LeftReleased [C]: selezione (il castello non nel menu) e, la
    // prima volta, il suggerimento sul presidio
    leftReleased(i, w) {
      if (name === "castello" && w.room === "menu") return;
      base.leftReleased(i, w);
      hintOnce(w, "hint_presidio", "presidiohint", i.x, i.y);
    },
    step(i, w) {
      // §9.63: i pulsanti d'uscita (come buttonSele dei pulsanti di
      // produzione: global.sele=1 col puntatore sopra, 0 solo se l'aveva messo lui)
      const h = exitHover(name, i, w);
      if (h >= 0) { w.g.sele = 1; i.exitSele = true; } else if (i.exitSele) { w.g.sele = 0; i.exitSele = false; }
      if (h >= 0 && w.input.mouseReleased[0]) { sendOut(name, i, w); w.mouseClear(0); }
      // [§6.5] il nemico piu' vicino entro 600 px con la linea libera
      const e = i.arm === 1 && i.npresidio > 0 ? towerTarget(w, i, "enemy_unit", 600) : null;
      if (i.arm === 1 && e) {
        i.arm = 0;
        i.alarm.set(0, 50);
        const pos = e.x > i.x ? G.right : G.left;
        pos.forEach(([dx, dy], k) => { if (i.npresidio > k) towerArrow(w, "arciere_bullet_t", i.x + dx, i.y + dy, i, e); });
      }
      base.step(i, w);
      if (!i.alive) return;
      // bandiere del presidio (la torre ne ha una sola)
      for (const [n, obj, dx, dy] of G.flags) {
        const key = name === "torre" ? "flagged" : "flagged" + n;
        if (i.npresidio >= n && i[key] === 0) { w.create(obj, i.x + dx, i.y + dy); i[key] = 1; } // (§9.243: >=, chi parte pieno)
      }
    },
    // Destroy [C]: le bandiere spariscono. [Correzione decisa dall'autore,
    // §3.11 n.42] nella torre l'if senza graffe reggeva solo `var
    // thisflag=...`: senza bandiera with(thisflag) diventava with(0), il
    // primo oggetto del progetto (hint_legna). Qui senza bandiera non si fa
    // nulla. Nel castello startflagger non e' mai assegnata.
    destroy(i, w) {
      if (base.destroy) base.destroy(i, w);
      // [§9.335] distrutto col puntatore su un pulsante d'uscita: sele restava 1
      if (i.exitSele) { w.g.sele = 0; i.exitSele = false; }
      if (name === "torre") {
        if (i.flagged === 1) { const f = w.nearest(i.x, i.y - 170, "flag_r"); if (f) w.destroy(f); }
        return;
      }
      for (const [n, obj, dx, dy] of G.flags) {
        if (i["flagged" + n] === 1) { const f = w.nearest(i.x + dx, i.y + dy, obj); if (f) w.destroy(f); }
      }
    },
    rightReleased(i, w) {
      base.rightReleased(i, w);
      if (i.npresidio < G.max) {
        for (const a of w.all("ally_arciere")) {
          if (a.selected !== 1) continue;
          a.presidiowork = 1; a.dirox = i.x; a.diroy = i.y; a.action = 1; a.alarm.set(0, 13);
        }
      }
    },
    drawEnd(i, w, d) {
      if (name === "torre") {
        // torre Draw_End [C]: barra in alto (y-205) e "n/2"
        if (i.selected === 1) { d.setHalign("center"); d.text(i.x, i.y + G.textY, i.npresidio + "/" + G.max); d.setHalign("left"); }
        if (i.hover === 1 || i.hit === 1 || i.selected === 1) {
          d.lifeBar(i.x - 25, i.y - 212, i.life / i.slife, GREEN);
        }
        return;
      }
      if (base.drawEnd) base.drawEnd(i, w, d);
      if (i.selected === 1) { d.setHalign("center"); d.text(i.x, i.y + G.textY, i.npresidio + "/" + G.max); d.setHalign("left"); }
    },
  };
}

// centro Step azione 1 e Alarm_1 [C]: una freccia ogni 35 passi su un
// nemico entro 600 px
export function centroArrows(base) {
  return {
    ...base,
    create(i, w) { base.create(i, w); i.arm = 1; },
    alarm1(i) { i.arm = 1; },
    step(i, w) {
      // [§6.5] il nemico piu' vicino entro 600 px con la linea libera
      const e = i.arm === 1 ? towerTarget(w, i, "enemy_unit", 600) : null;
      if (i.arm === 1 && e) {
        i.arm = 0;
        i.alarm.set(1, 35);
        towerArrow(w, "arciere_bullet_t", e.x > i.x ? i.x + 50 : i.x, i.y - 140, i, e);
      }
      base.step(i, w);
    },
  };
}

// enemy_torre [C]: due frecce ogni 50 passi su un alleato entro 600 px;
// visibile come le unita' nemiche ma, una volta vista, resta visibile.
// [§9.80] Una freccia per arciere di presidio (enemygarrison.js).
// Distrutta, scala i contatori delle basi del tutorial di match.
export function enemyTower(p) {
  return {
    create(i, w) {
      Object.assign(i, { life: 330, slife: 330, arm: 0, hit: 0, onfire: 0, selected: 0, hover: 0, legno: 0, pietra: 1 }); // §9.45
      i.depth = -i.y;
      i.alarm.set(0, 30);
      i.alarm.set(1, 70);
      i.visible = false;
      w.create("flag_b", i.x, i.y - 170);
      garrisonCreate(i, w); // §9.80
    },
    alarm0(i) { i.arm = 1; },
    alarm1(i, w) { i.alarm.set(1, 70); burnTick(i, w); },
    alarm2(i) { i.hit = 0; },
    destroy(i, w) {
      p.markInstance(i, 1);
      const f = w.nearest(i.x, i.y - 170, "flag_b");
      if (f) w.destroy(f);
    },
    step(i, w) {
      const g = w.g;
      revealBuilding(i, w); // (§9.257: la stessa regola degli altri edifici nemici, che ora guarda anche il disegno)
      if (i.life <= 0) {
        baseCounters(i, g, ["x650", "y5800", "y1500"]);
        lostBuilding(w, i); // §9.45
        w.create("torreruin", i.x, i.y);
        w.destroy(i);
        return;
      }
      // [§6.5] l'alleato piu' vicino entro 600 px con la linea libera
      // [§9.76] una torre di vedetta (watch, regia del livello 5) non tira
      // [§9.80] una freccia per arciere di presidio, e l'AI del presidio
      garrisonShoot(i, w, 50, 0);
      garrisonAI(i, w);
      showDamage(i, w, "torre_b"); // §9.85
    },
    globalLeftPressed(i) { i.selected = 0; },
    leftReleased(i, w) { if (i.visible === true && w.number("clicchero") === 0 && w.g.sel === 0) i.selected = 1; },
    drawEnd(i, w, d) {
      const blue = 0xff0000;
      if (i.selected === 1 || i.hover === 1 || (i.hit === 1 && w.room === "match")) {
        d.lifeBar(i.x - 25, i.y - 82, i.life / i.slife, blue);
      }
      // §9.80: gli arcieri dentro, come la torre alleata
      if (i.selected === 1) { d.setHalign("center"); d.text(i.x, i.y - 200, (i.npresidio ?? garrisonStart(ENEMY_GARRISON.enemy_torre, w)) + "/" + ENEMY_GARRISON.enemy_torre.max); d.setHalign("left"); }
    },
    drawGUI(i, w, d) {
      if (i.selected !== 1) return;
      const white = 0xffffff;
      d.setAlpha(0.69);
      d.roundrectColourExt(260, 20, 390, 150, 60, 60, white, white, false);
      d.setFont("GUI_1");
      d.setColour(BLACK);
      d.setAlpha(0.75);
      d.setValign("middle");
      d.setHalign("center");
      d.text(325, 120, i.life + " / " + i.slife);
      d.setAlpha(1);
      d.sprite("ico_torre", 0, 325, 70);
    },
  };
}

// flag_r, flag_r2, flag_b [C]: bandierine animate (0,1 fotogrammi per passo)
export function flag(sprite, depthOffset) {
  return {
    create(i) { i.depth = -i.y + depthOffset; i.sprite_index = sprite; i.image_index = 0; i.image_speed = 0.1; },
  };
}

