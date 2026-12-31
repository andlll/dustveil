// Unita': comportamenti portati a mano dal GML, evento per evento.
// Ogni blocco cita il file d'origine (src/objects/<oggetto>/<Evento>.gml) e
// l'azione. Le variabili mantengono i nomi originali (action, warwork,
// dirox/diroy, ...) per poter confrontare riga per riga.
//
// action:  0 fermo, 1 in movimento, 2 attacco, 6 dare fuoco
// warwork: 0 fermo, 1 va verso il nemico, 2 attacca, 4 si muove senza
//          attaccare (commento dell'autore in ally_warrior Step azione 10)
//
// [I, STUDIO.md §3.3] Le variabili mai assegnate valgono 0 come con
// l'opzione "variabili non inizializzate = 0" di GMS (option_variableerrors
// False nel config): qui sono inizializzate esplicitamente a 0.

import { audio } from "./audio.js"; // §9.139
import { tr } from "./i18n.js";
import { hintOnce } from "./hints.js";
import { ANIM } from "./animTables.js";
import { pointDirection, pointDistance, lengthdirX, lengthdirY, degtorad, irandomRange } from "./gm.js";
import { GRID, generateFields, scrMove, moveFlowField, leadsTo, roadEnded, mpPotentialStep, arriveIfBlocked, seesGoal, armStopTimer, stopTimer, rallyRetry, onFormationSlot, destinationBack, rallyGo, snapToSlot, makeWay, waiting, waitHere, canReach, nearestReachable, moveStalled, goNear, WAIT_RETRY } from "./pathing.js";
import { meleeSpot, FIRE, MELEE_UNSTACK } from "./melee.js";
import { lmStep, lmReady } from "./lastmile.js";
import { bloodHit } from "./blood.js";
import { counterArcher } from "./ranged.js";
import { infantryFire, holdStill, SIEGE_FOOT } from "./siege.js";
import { dcos, dhypot, dsin } from "./dmath.js"; // §9.152
import { baseOf } from "./multiplayer.js"; // §9.155
import { fogView } from "./stealth.js"; // §9.375

// "direzione" [C, Step azione 4 di ogni unita']: 8 settori da 45 gradi
export function phaseOf(direction) {
  if (direction < 22.5 || direction >= 337.5) return 1;
  return Math.floor((direction - 22.5) / 45) + 2;
}

// 1 - 0,36 |sin(direzione)|: le unita' vanno piu' piano in verticale
// (prospettiva isometrica) [C, autospeed di ogni unita']
const iso = (dir) => 1 - 0.36 * Math.abs(dsin(degtorad(dir)));

function inView(w, i) {
  const c = w.cam;
  return i.x > c.x && i.x < c.x + c.w && i.y > c.y && i.y < c.y + c.h;
}

// --------------------------------------------------------------- comandi

// scr_movement_general [C, manager Mouse_GlobalRightReleased]: il
// selezionato con `ordo` piu' alto (scr_get_highest_rank) calcola il campo
// verso il punto cliccato (scr_move_master) e lo passa agli altri
// selezionati. Gira prima degli eventi delle unita' (manager e' creato
// prima di tutte le unita' in ogni room [C, ordine delle istanze]).
// [§7.3, segnalazione dell'autore] Solo le unita' col flow field (quelle con
// `ordo`): le macchine d'assedio non hanno ne' ordo ne' goal_field e vanno
// con mp_potential_step verso dirox. Prima un ariete o una catapulta
// selezionati potevano diventare il capo: il goal field mancante faceva
// fallire l'ordine con un'eccezione, prima dei GlobalRightReleased delle
// unita', e le macchine non accettavano piu' nessun ordine.
const flowUnit = (u) => u.ordo !== undefined && !!u.goal_field;

export function movementGeneral(w, p, mx, my) {
  let leader = null;
  for (const u of w.all("ally_unit")) if (u.selected === 1 && flowUnit(u) && (!leader || u.ordo > leader.ordo)) leader = u;
  if (!leader) return;
  // scr_move_master
  p.free(leader);
  const [cx, cy] = p.findValidCellBackwards(leader.goal_field, Math.trunc(mx / GRID), Math.trunc(my / GRID),
                                            Math.trunc(leader.x / GRID), Math.trunc(leader.y / GRID));
  const found = p.fieldAt(leader.goal_field, cx, cy) !== -1;
  leader.goal_x = found ? cx * GRID : leader.x;
  leader.goal_y = found ? cy * GRID : leader.y;
  generateFields(p, leader, leader.goal_x, leader.goal_y);
  leader.dirox = leader.goal_x;
  leader.diroy = leader.goal_y;
  const ff = leader.flow_field;
  for (const u of w.all("ally_unit")) {
    if (u.selected !== 1 || !flowUnit(u)) continue;
    u.flow_field = ff; // ds_grid_copy(flow_field, ff_general)
    p.free(u);
    if (p.flowAt(u.flow_field, Math.floor(u.x / GRID), Math.floor(u.y / GRID)) === -1) scrMove(p, u, mx, my);
  }
  for (const u of w.all("ally_unit")) if (u !== leader && u.selected === 1) p.free(u);
}

// [Correzione decisa dall'autore, §6.1 n.89] Formazione. Dopo l'ordine
// (scr_movement_general e il GlobalRightReleased di ogni unita') tutti i
// selezionati avevano lo stesso punto d'arrivo, il punto cliccato: il primo
// ci arrivava, gli altri vi si ammassavano spingendosi con
// mp_potential_step e ricalcolando il campo verso la cella ormai occupata.
// Qui il flow field resta uno solo, quello del capo verso il punto
// cliccato (leggero, come nell'originale), ma ogni unita' riceve una
// casella sua attorno a quel punto: righe perpendicolari alla direzione di
// marcia e, in ogni riga, nello stesso ordine da sinistra a destra in cui
// stanno ora (cosi' i percorsi non si incrociano). [Richiesta dell'autore,
// §8.11] le righe vanno per ruolo (ROLE): davanti i cavalieri, poi
// guerrieri e picchieri, arcieri, macchine d'assedio e in fondo i civili;
// ogni ruolo comincia una riga nuova e, dentro un ruolo, le prime righe
// vanno a chi arriva prima (prima era cosi' per tutte le righe). Ogni casella e' una cella libera e raggiungibile nel
// campo del capo, diversa dalle altre. Lontano si segue il flow field
// comune, da vicino (400 px) "step towards" verso la propria casella, come
// gia' faceva l'originale verso il punto cliccato.
// Solo per un ordine di semplice spostamento: unita' che dopo il proprio
// GlobalRightReleased vanno esattamente al punto cliccato (nessun nemico,
// risorsa, cantiere o torre sotto il puntatore).
// [§8.11] ordine delle righe della formazione, dalla testa
const ROLE = { ally_cavaliere: 0, ally_warrior: 1, ally_picchiere: 1, ally_arciere: 2,
               ally_ariete: 3, ally_catapulta: 3, ally_omino: 4 };

export function formation(w, p, mx, my) {
  const units = [];
  for (const u of w.all("ally_unit")) {
    if (u.selected === 1 && u.action === 1 && u.dirox === mx && u.diroy === my) units.push(u);
  }
  if (units.length < 2) return;
  if (w.positionMeeting(mx, my, "enemy") || w.positionMeeting(mx, my, "ally_build")
      || w.positionMeeting(mx, my, "natural_parent") || w.positionMeeting(mx, my, "ally_fondamenta")) return;
  // il capo fra le unita' col flow field; con sole macchine d'assedio il
  // campo serve solo a scegliere le caselle (celle raggiungibili)
  let leader = null;
  for (const u of units) if (flowUnit(u) && (!leader || u.ordo > leader.ordo)) leader = u;
  const goal = leader ? leader.goal_field : p.goalField(mx, my);
  if (!goal) return;
  // direzione di marcia: dal baricentro al punto cliccato
  let cx = 0, cy = 0;
  for (const u of units) { cx += u.x; cy += u.y; }
  cx /= units.length; cy /= units.length;
  let fx = mx - cx, fy = my - cy;
  const fl = dhypot(fx, fy);
  if (fl < 1) { fx = 0; fy = -1; } else { fx /= fl; fy /= fl; }
  const lx = -fy, ly = fx; // laterale
  // ingombro di ogni unita' (maschere: fanteria ~48x46, cavalieri ~91x41,
  // assedio ~111x96; le unita' sono solide e si bloccano a vicenda). Le
  // maschere non ruotano con la formazione: due scatole a distanza s lungo
  // la direzione (dx, dy) non si toccano se s*|dx| >= (larghezze)/2 oppure
  // s*|dy| >= (altezze)/2.
  const MARGIN = 10;
  // [§9.79] le macchine d'assedio col loro ingombro a vista (SIEGE_FOOT):
  // con la maschera, a 10 px l'una dall'altra, si coprivano per meta'
  const size = new Map();
  for (const u of units) {
    const bb = w.bbox(u);
    const sz = bb ? [bb[2] - bb[0], bb[3] - bb[1]] : [48, 46];
    size.set(u, SIEGE_UNITS.has(baseOf(u)) ? [Math.max(sz[0], SIEGE_FOOT[0] - MARGIN), Math.max(sz[1], SIEGE_FOOT[1] - MARGIN)] : sz);
  }
  const apart = (dx, dy, wsum, hsum) => {
    const a = Math.abs(dx) > 1e-3 ? wsum / 2 / Math.abs(dx) : Infinity;
    const b = Math.abs(dy) > 1e-3 ? hsum / 2 / Math.abs(dy) : Infinity;
    return Math.min(a, b);
  };
  const n = units.length;
  const cols = Math.min(n, Math.ceil(Math.sqrt(n * 2)));
  // unita': per ruolo e, nel ruolo, prima chi arriva prima (distanza /
  // velocita': i cavalieri vanno a 5, fanteria e arcieri a 4, civili 3,
  // assedio 2), a blocchi di una riga per posizione laterale
  const lat = (u) => (u.x - cx) * lx + (u.y - cy) * ly;
  const speed = (u) => (baseOf(u) === "ally_cavaliere" ? 5 : baseOf(u) === "ally_omino" ? 3
    : baseOf(u) === "ally_ariete" || baseOf(u) === "ally_catapulta" ? 2 : 4);
  const eta = new Map(units.map((u) => [u, pointDistance(u.x, u.y, mx, my) / speed(u)]));
  const role = new Map(units.map((u) => [u, ROLE[baseOf(u)] ?? 1]));
  units.sort((a, b) => role.get(a) - role.get(b) || eta.get(a) - eta.get(b));
  const rowUnits = [];
  for (let k = 0; k < n;) {
    const r = role.get(units[k]);
    let e = k;
    while (e < n && e - k < cols && role.get(units[e]) === r) e++;
    rowUnits.push(units.slice(k, e).sort((a, b) => lat(a) - lat(b)));
    k = e;
  }
  // posizioni laterali (centrate) e distanza fra le righe
  const slots = [];
  let along = 0;
  const rowMax = rowUnits.map((row) => row.reduce((m, u) => [Math.max(m[0], size.get(u)[0]), Math.max(m[1], size.get(u)[1])], [0, 0]));
  rowUnits.forEach((row, r) => {
    if (r > 0) {
      const [w0, h0] = rowMax[r - 1], [w1, h1] = rowMax[r];
      along -= apart(fx, fy, w0 + w1 + 2 * MARGIN, h0 + h1 + 2 * MARGIN);
    }
    const pos = [0];
    for (let c = 1; c < row.length; c++) {
      const [wa, ha] = size.get(row[c - 1]), [wb, hb] = size.get(row[c]);
      pos.push(pos[c - 1] + apart(lx, ly, wa + wb + 2 * MARGIN, ha + hb + 2 * MARGIN));
    }
    const mid = pos[pos.length - 1] / 2;
    row.forEach((u, c) => slots.push([u, along, pos[c] - mid]));
  });
  // il blocco centrato sul punto cliccato
  const shift = -along / 2;
  const used = new Set();
  for (const [u, a, side] of slots) {
    const sx = mx + fx * (a + shift) + lx * side, sy = my + fy * (a + shift) + ly * side;
    const [gx, gy, ok] = p.nearestFreeCell(goal, Math.trunc(sx / GRID), Math.trunc(sy / GRID),
                                           Math.trunc(u.x / GRID), Math.trunc(u.y / GRID), used);
    if (!ok || goal[gy * p.gw + gx] === -1) continue;
    used.add(gy * p.gw + gx);
    // il punto esatto se la sua cella e' libera, se no il centro della cella
    const exact = Math.trunc(sx / GRID) === gx && Math.trunc(sy / GRID) === gy;
    u.dirox = exact ? Math.round(sx) : gx * GRID + GRID / 2;
    u.diroy = exact ? Math.round(sy) : gy * GRID + GRID / 2;
    u.formX = u.dirox; u.formY = u.diroy; // §8.11, onFormationSlot
    // il campo comune (in sola lettura) e la propria cella d'arrivo (non
    // per l'assedio)
    if (!flowUnit(u) || !leader) continue;
    u.goal_field = goal;
    u.flow_field = leader.flow_field;
    u.goal_x = gx * GRID;
    u.goal_y = gy * GRID;
  }
}

export function escapeDeselect(i, w) {
  if (w.g.sele === 0 && i.selected === 1) {
    w.g.sel -= 1;
    if (!w.is(i, "ally_omino")) w.g.milsel -= 1;
    // [Correzione decisa dall'autore, §3.9 n.30] anche il contatore del tipo
    const extra = selCounter(w, i);
    if (extra) w.g[extra] -= 1;
    i.selected = 0;
  }
}

// Contatore di selezione per tipo [C]: firesel per guerrieri e picchieri
// (possono dare fuoco), arcsel per gli arcieri, siegsel per l'assedio.
export function selCounter(w, i) {
  if (w.is(i, "ally_infantry")) return "firesel";
  if (baseOf(i) === "ally_arciere") return "arcsel";
  if (baseOf(i) === "ally_ariete" || baseOf(i) === "ally_catapulta") return "siegsel";
  return null;
}

// --------------------------------------------------------------- cavaliere

const CAV = "ally_cavaliere";

export function cavaliere(p) {
  return {
    // src/objects/ally_cavaliere/Create.gml
    create(i, w) {
      const g = w.g;
      Object.assign(i, {
        selected: 0, creation: 0, foodx: 0, foody: 0, goal_x: 0, goal_y: 0, targetx: 0, targety: 0,
        flaggox: null, flaggoy: null,
        action: 0, idling: 1, step: 0, phase: 1, hov: 0, hover: 0, dc: 0, hit: 0, assi: 0,
        autospeed: 0, chargespeed: 0, warwork: 0, comp: 700,
        target_eu: null, life: 90, slife: 90, firework: 0, targetid: null, typem: 0,
      });
      g.pop += 3;
      g.order++;
      i.ordo = g.order * 1; // var rank=1
      i.dirox = i.x;
      i.diroy = i.y;
      i.alarm.set(3, 1);
      // azione 2: flow field iniziale sul posto
      p.findFreeSpawn(i);
      generateFields(p, i, i.x, i.y);
      i.dirox = i.x;
      i.diroy = i.y;
      p.occupy(i);
    },

    roomStart(i) { p.occupy(i); },               // Other_RoomStart
    alarm0: walkCycle,                           // Alarm_0: fotogrammi del passo
    alarm1(i) { i.dc = 0; },                     // Alarm_1: finestra del doppio clic
    alarm2(i, w) { meleeStrike(i, w, CAV_DAMAGE, false); },
    alarm3(i) { p.occupy(i); },                  // Alarm_3: "occupa tentativo"
    alarm5(i) { i.hit = 0; },
    alarm8: stopTimer, // Alarm_8: "timer fermati" (§9.69: se avanza, continua)
    alarm10(i, w) { rallyMove(i, w, p, false); },

    // Step_Begin: con un piazzamento di torre in corso si somma alla selezione
    stepBegin(i, w) { if (w.number("torre_placer") > 0) w.g.sele = 1; },

    step(i, w) {
      const g = w.g, input = w.input;
      // azione 1: tasto sinistro sull'unita'
      if (i.hover === 1 && input.mouseReleased[0]) {
        if (dcOn(i, w)) {
          for (const o of w.all(CAV)) if (inView(w, o)) { o.selected = 1; g.sel += 1; g.milsel += 1; }
        }
        if (g.sele > -1 && i.selected === 0) {
          i.selected = 1;
          g.milsel += 1;
          if (!dcOn(i, w)) g.sel += 1;
          hintOnce(w, "hint_multi", "multihint", i.x, i.y);
          if (!dcOn(i, w)) dcArm(i, w);
        }
        if (g.sele === -1) {
          if (i.selected === 1) { g.sel -= 1; g.milsel -= 1; }
          i.selected = 0;
        }
      }
      // azione 2: morte
      const diro = i.direction;
      if (i.life <= 0) {
        p.free(i);
        w.destroy(i);
        g.pop -= 3;
        const corpse = w.create("cavaliere_corpse", i.x, i.y);
        corpse.direction = diro;
        if (i.selected === 1) { g.sel -= 1; g.milsel -= 1; }
        return; // [I] l'istanza distrutta smette di contare: il resto dello Step non cambia nulla di visibile
      }
      // azione 3: velocita'
      i.autospeed = (5 + i.chargespeed) * iso(i.direction);
      // azione 4: direzione e arrivo
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      snapToSlot(w, i); // §9.30
      if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) < 10 * iso(i.direction)) {
        i.action = 0; p.occupy(i); i.warwork = 0; i.speed = 0;
      }
      // azione 6: arrivo (soglia fissa 10)
      if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) < 10) {
        i.action = 0; i.warwork = 0; i.creation = 0; p.occupy(i); i.speed = 0;
      }
      // azione 7: sprite
      ANIM[CAV](i, w);
      // azione 8: rettangolo di selezione
      boxSelect(i, w, false);
      // azione 9: se il punto d'arrivo e' occupato, arretra di 50 verso di se'
      // (non sulla casella della formazione: §8.11)
      if (i.action === 1 && !onFormationSlot(i) && !w.placeFree(i, i.dirox, i.diroy)) {
        if (i.creation !== 1) {
          destinationBack(i, 50); // §9.20
        } else if (!rallyRetry(w, p, i, (x, y) => scrMove(p, i, x, y))) {
          // [§7.10] un altro posto libero vicino alla bandiera; se non c'e',
          // come l'originale
          i.dirox += irandomRange(-50, 50);
          i.diroy += irandomRange(-50, 50);
        }
      }
      // azione 10
      if (w.number("torre_placer") > 0) g.sele = 1;
      // azione 11: movimento
      flowMovement(i, w, p);
      // azione 12: attacco
      if (autoAttack(i, w, p) === "exit") return;
      // azione 13: pulsanti attacco/difesa
      behaviourButtons(i, w);
    },

    // Mouse_GlobalLeftPressed: clic altrove senza Ctrl/Alt deseleziona
    globalLeftPressed(i, w) {
      if (w.g.sele === 0 && i.selected === 1) { w.g.sel -= 1; w.g.milsel -= 1; i.selected = 0; }
    },
    mouseEnter(i) { i.hover = 1; },
    mouseLeave(i) { i.hover = 0; },
    // Mouse_GlobalRightReleased: ordine di movimento
    globalRightReleased(i, w) {
      if (i.selected !== 1) return;
      if (holdStill(i, w)) return; // §9.31
      for (const u of w.all("ally_unit")) if (u.selected === 1) p.free(u);
      i.dirox = w.mouse.x;
      i.diroy = w.mouse.y;
      i.creation = 0;
      armStopTimer(i, 1200); // §9.69
      if (i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
      i.action = 1;
      i.warwork = 4;
      if (w.positionMeeting(w.mouse.x, w.mouse.y, "enemy_unit")) i.warwork = 1;
    },
    // ally_unit Keyboard_Escape (ereditato, gira a ogni passo col tasto
    // tenuto) [C]: deseleziona.
    keyboard27: escapeDeselect,
    drawEnd: unitDrawEnd,
    drawGUI(i, w, d) { unitPanel(i, w, d, "ico_cavaliere"); },
    collisions: { b_arciere_bullet: counterArcher },
  };
}

// [§9.154] La finestra del doppio clic (30 passi dopo il clic che seleziona)
// e' dell'interfaccia di chi clicca: prima era l'Alarm_1 dell'unita' (dc = 1,
// poi 0), uno stato della partita; ora il passo fino a cui vale (dcAt, fuori
// dall'impronta)
export const dcOn = (i, w) => (i.dcAt ?? -1) > w._stepNo;
export function dcArm(i, w) { i.dcAt = w._stepNo + 30; }

// "creazione pulsanti di comportamento" [C, Step di ogni unita' militare]
function behaviourButtons(i, w) {
  if (i.selected === 1 && w.number("attacco_clicker") === 0) {
    w.create("attacco_clicker", 0, 0);
    w.create("difesa_clicker", 0, 0);
  }
}

// ------------------------------------------------------------- fanteria

// ally_warrior e ally_picchiere [C]: stesso codice, il picchiere e' una
// versione precedente (come il cavaliere). Differenze nella tabella.
// Danni di Alarm_2 per vita massima del bersaglio (STUDIO.md §1.4).
const INFANTRY = {
  ally_warrior: { rank: 3, life: 75, corpse: "warrior_corpse", icon: "ico_guerriero", alarm8: 3000,
                  damage: { 75: 7, 60: 7, 125: 7, 100: 7, 55: 15, 90: 4, 50: 5 }, // §9.44: 50, il lavoratore nemico
                  // il guerriero e' la versione piu' recente
                  clickFirst: false, exactStop: false, nearRank: true,
                  faceTarget: true, rally100: true, occupyAtCreate: false, globalLeft: false },
  ally_picchiere: { rank: 2, life: 60, corpse: "picchiere_corpse", icon: "ico_picchiere", alarm8: 1200,
                    damage: { 75: 3, 60: 3, 125: 3, 100: 3, 55: 5, 90: 8, 50: 5 },
                    clickFirst: true, exactStop: true, nearRank: false,
                    faceTarget: false, rally100: false, occupyAtCreate: true, globalLeft: true },
};

const FIRE_CHECK = 120; // §9.31: 2 s

export function infantry(name, p) {
  const T = INFANTRY[name];
  // Step, "tasto sinistro del mouse" [C]: selezione, doppio clic (tutti
  // quelli dello stesso tipo nella view), Alt deseleziona
  const leftClick = (i, w) => {
    const g = w.g;
    if (!(i.hover === 1 && w.input.mouseReleased[0])) return;
    if (dcOn(i, w)) {
      for (const o of w.all(name)) if (inView(w, o)) { o.selected = 1; g.sel += 1; g.milsel += 1; g.firesel++; }
    }
    if (g.sele > -1 && i.selected === 0) {
      i.selected = 1;
      g.milsel += 1;
      g.firesel++;
      hintOnce(w, "hint_multi", "multihint", i.x, i.y);
      if (!dcOn(i, w)) g.sel += 1;
      if (!dcOn(i, w)) dcArm(i, w);
    }
    if (g.sele === -1) {
      if (i.selected === 1) { g.sel -= 1; g.firesel--; g.milsel -= 1; }
      i.selected = 0;
    }
  };
  const b = {
    create(i, w) {
      const g = w.g;
      Object.assign(i, {
        selected: 0, creation: 0, foodx: 0, foody: 0, goal_x: 0, goal_y: 0, targetx: 0, targety: 0,
        flaggox: null, flaggoy: null, action: 0, idling: 1, step: 0, phase: 1, hit: 0, hov: 0, hover: 0, dc: 0,
        autospeed: 0, warwork: 0, visib: 0, comp: 700, assi: 0, firework: 0, targetid: null, target_eu: null,
        pass: 1, direction: 0, life: T.life, slife: T.life, xprev: i.x, yprev: i.y,
      });
      g.pop += 2;
      g.order++;
      i.ordo = g.order * T.rank;
      i.dirox = i.x;
      i.diroy = i.y;
      // (alarm[3]=1 nel guerriero: nessun evento Alarm_3, non fa nulla)
      // azione 2: flow field iniziale sul posto
      p.findFreeSpawn(i);
      generateFields(p, i, i.x, i.y);
      i.dirox = i.x;
      i.diroy = i.y;
      if (T.occupyAtCreate) p.occupy(i);
    },
    roomStart(i) { p.occupy(i); },
    alarm0: walkCycle,
    alarm1(i) { i.dc = 0; },
    alarm2(i, w) { meleeStrike(i, w, T.damage, false, T.faceTarget); },
    alarm4: infantryFire,
    alarm5(i) { i.hit = 0; },
    alarm8: stopTimer, // §9.69
    alarm10(i, w) { rallyMove(i, w, p, T.rally100); },

    step(i, w) {
      const g = w.g;
      if (T.clickFirst) leftClick(i, w);
      // morte: instance_destroy prima di tutto (il Destroy gira subito)
      const diro = i.direction;
      if (i.life <= 0) {
        p.free(i);
        w.destroy(i);
        g.pop -= 2;
        const corpse = w.create(T.corpse, i.x, i.y);
        corpse.direction = diro;
        if (i.selected === 1) { g.sel -= 1; g.firesel--; g.milsel -= 1; }
        return;
      }
      // movimento e direzione
      i.autospeed = 4 * iso(i.direction);
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      snapToSlot(w, i); // §9.30
      // [§9.31] non chi va a dare fuoco: la sua meta e' un posto attorno
      // all'edificio o una tappa del percorso locale verso di lui (melee.js,
      // route); arrivato a una tappa si fermava li', col fuoco ancora da
      // appiccare, e non ripartiva piu'. Si ferma quando comincia a tirare.
      if (i.action === 1 && i.firework !== 1 && (T.exactStop ? i.x === i.dirox && i.y === i.diroy
                                         : pointDistance(i.x, i.y, i.dirox, i.diroy) < 10 * iso(i.direction))) {
        i.action = 0; p.occupy(i); i.creation = 0; i.warwork = 0; i.speed = 0;
      }
      ANIM[name](i, w);
      boxSelect(i, w, true);
      // destinazione occupata: 32 px verso di se' (a caso se appena creato).
      // [Richiesta dell'autore] non per chi va a dare fuoco: la sua meta e'
      // un posto libero attorno all'edificio (flowMovement); spostata cosi'
      // arrivava all'unita' stessa, che si fermava senza dare fuoco
      if (i.action === 1 && i.firework !== 1 && !onFormationSlot(i) && !w.placeFree(i, i.dirox, i.diroy)) { // e §8.11
        if (i.creation !== 1) {
          destinationBack(i, 32); // §9.20
        } else if (!rallyRetry(w, p, i, (x, y) => scrMove(p, i, x, y))) { // §7.10
          i.dirox += irandomRange(-32, 32);
          i.diroy += irandomRange(-32, 32);
        }
      }
      behaviourButtons(i, w);
      // dare fuoco alle case (firework, action 6)
      if (i.targetid && !i.targetid.alive) { i.targetid = null; i.firework = 0; }
      // [§9.31] chi va a dare fuoco e resta sul posto senza avvicinarsi
      // all'edificio (meno di 24 px di spostamento netto e nessun progresso
      // in FIRE_CHECK passi, due volte di fila: nessun posto raggiungibile
      // attorno, gli altri lati chiusi da altri edifici e i posti liberi presi
      // da chi gia' tira) si ferma dov'e', invece di andare avanti e indietro
      // per sempre. Chi sta facendo il giro dell'edificio si sposta: no.
      if (i.firework === 1 && i.action === 1 && i.targetid) {
        const d = w.distanceToInstance(i, i.targetid);
        if (!i.fireChk) i.fireChk = { at: w._stepNo, x: i.x, y: i.y, d, n: 0 };
        const c = i.fireChk;
        if (w._stepNo - c.at >= FIRE_CHECK) {
          const stuck = pointDistance(i.x, i.y, c.x, c.y) < 24 && d > c.d - 4;
          Object.assign(c, { at: w._stepNo, x: i.x, y: i.y, d, n: stuck ? c.n + 1 : 0 });
          if (c.n >= 2) { i.firework = 0; i.targetid = null; i.action = 0; i.warwork = 0; i.speed = 0; i.dirox = i.x; i.diroy = i.y; p.occupy(i); } // §9.71: warwork
        }
      } else i.fireChk = null;
      // [Richiesta dell'autore] non addosso a un alleato, se puo' ancora
      // spostarsi (flowMovement); bloccato cosi' per 60 passi, comunque
      const fireNear = i.firework === 1 && i.warwork !== 2 && i.targetid && w.distanceToInstance(i, i.targetid) < 70;
      // [§9.31] ne' dentro l'edificio da incendiare (col flow field si passa
      // senza collisioni): prima ne esce (flowMovement)
      if (fireNear && w.overlap(i, i.x, i.y, i.targetid)) { flowMovement(i, w, p, { nearRank: T.nearRank }); return; }
      const fireOver = fireNear && i.action === 1 && !!w.instancePlace(i, i.x, i.y, "ally_unit");
      i.fireWait = fireOver ? (i.fireWait || 0) + 1 : 0;
      if (fireNear && (!fireOver || i.fireWait > 60)) {
        i.fireWait = 0;
        i.firework = 0;
        i.direction = pointDirection(i.x, i.y, i.targetid.x, i.targetid.y);
        i.step = 0;
        i.alarm.set(4, 13);
        i.action = 6;
      }
      flowMovement(i, w, p, { nearRank: T.nearRank });
      if (autoAttack(i, w, p, { faceTarget: T.faceTarget }) === "exit") return;
      if (!T.clickFirst) leftClick(i, w);
    },

    // Destroy [C]: il codice di "clic fuori" sta nel Destroy: deseleziona
    // e toglie i pulsanti di comportamento se Ctrl/Alt non sono premuti e
    // non si sta sopra quei pulsanti. [Correzione §3.9 n.30] l'originale
    // non scalava firesel.
    destroy(i, w) {
      const g = w.g;
      const hov = (n) => { let h = 0; for (const c of w.all(n)) h = c.hover === 1 ? 1 : 0; return h; };
      if (hov("attacco_clicker") !== 1 && hov("difesa_clicker") !== 1 && i.selected === 1 && g.sele === 0) {
        g.sel -= 1; g.milsel -= 1; g.firesel--; i.selected = 0;
        for (const n of ["attacco_clicker", "difesa_clicker"]) for (const c of w.all(n)) w.destroy(c);
      }
      p.free(i);
    },
    mouseEnter(i) { i.hover = 1; },
    mouseLeave(i) { i.hover = 0; },
    globalRightReleased(i, w) {
      if (i.selected !== 1) return;
      for (const u of w.all("ally_unit")) if (u.selected === 1) p.free(u);
      i.dirox = w.mouse.x;
      i.diroy = w.mouse.y;
      i.creation = 0;
      armStopTimer(i, T.alarm8); // §9.69
      if (i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
      i.action = 1;
      i.warwork = 4;
      if (w.positionMeeting(w.mouse.x, w.mouse.y, "enemy_unit")) i.warwork = 1;
    },
    keyboard27: escapeDeselect,
    drawEnd: unitDrawEnd,
    drawGUI(i, w, d) { unitPanel(i, w, d, T.icon); },
    collisions: { b_arciere_bullet: counterArcher },
  };
  if (T.globalLeft) {
    // ally_picchiere Mouse_GlobalLeftPressed [C]
    b.globalLeftPressed = (i, w) => {
      if (w.g.sele === 0 && i.selected === 1) { w.g.sel -= 1; w.g.milsel -= 1; w.g.firesel--; i.selected = 0; }
    };
    b.stepBegin = (i, w) => { if (w.number("torre_placer") > 0) w.g.sele = 1; };
  }
  return b;
}

// ------------------------------------------------- gruppi di controllo

// ally_militare KeyPress_0..9 e ally_omino KeyPress_0..9 [C]: con Ctrl
// (sele=1) i selezionati entrano nel gruppo N (0 vale 10); senza, il numero
// seleziona il gruppo e deseleziona gli altri. I civili non contano in milsel.
// [Richiesta dell'autore] Ctrl + 1-9 e' la scorciatoia del cambio di scheda
// in Chrome, Edge e Firefox, e la pagina non puo' bloccarla: il gruppo si
// assegna con Shift + numero, solo cosi' (Shift non aveva altri usi). Shift
// si legge al keydown della cifra (input.js), non al passo.
export function controlGroups(civilian) {
  const b = {};
  for (let k = 0; k <= 9; k++) {
    const n = k === 0 ? 10 : k;
    b["keyPress" + (48 + k)] = (i, w) => {
      const g = w.g;
      const assign = !!(w.input && w.input.pressedShift && w.input.pressedShift.has(48 + k));
      if (g.sele === 0 && !assign) {
        if (i.assi === n && i.selected === 0) { g.sel += 1; if (!civilian) g.milsel += 1; i.selected = 1; }
        if (i.assi !== n && i.selected === 1) { g.sel -= 1; if (!civilian) g.milsel -= 1; i.selected = 0; }
      }
      if (assign && i.selected === 1) i.assi = n;
    };
  }
  return b;
}

// ------------------------------------------- pulsanti attacco e difesa

// attacco_clicker / difesa_clicker [C]: comp 700 (insegue entro 700 px) o
// 200.
// [§9.154] l'azione "comportamento" ({ ids, attacco }): le unita' `ids`
// (prima: le selezionate)
export function behaviourAction(w, c) {
  for (const u of w.byIds(c.ids, "ally_militare")) u.comp = c.attacco ? 700 : 200;
  if (!c.attacco) for (const u of w.byIds(c.ids, "ally_arciere")) u.comp = 200;
}
export function behaviourClicker(kind) {
  const attack = kind === "attacco";
  const apply = (w) => w.act("comportamento", { ids: w.selectedIds(), attacco: attack });
  return {
    create(i) { i.active = 0; i.hover = 0; },
    step(i, w) {
      const g = w.g, c = w.cam;
      w.setPos(i, c.x + 450 * g.scaleview, c.y + (attack ? 50 : 120) * g.scaleview);
      i.depth = -i.y - 999;
      if (g.milsel === 0) { w.destroy(i); return; }
      i.image_xscale = g.scaleview;
      i.image_yscale = g.scaleview;
    },
    leftReleased(i, w) { apply(w); },
    [attack ? "keyPress81" : "keyPress65"](i, w) { apply(w); },
    mouseEnter(i, w) { i.hover = 1; w.g.sele = 2; },
    mouseLeave(i, w) { i.hover = 0; w.g.sele = 0; },
    // [§9.335] distrutto sotto il puntatore (l'ultimo soldato selezionato
    // muore) non riceve MouseLeave: sele restava 2 e il clic sul terreno non
    // deselezionava piu', ne' partiva il rettangolo (come §6.1 n.81)
    destroy(i, w) { if (i.hover === 1) w.g.sele = 0; },
    drawGUITop(i, w, d) {
      if (i.hover !== 1) return;
      const H = w.cam.cssH, white = 0xffffff, y = attack ? 50 : 120;
      d.setAlpha(0.69);
      const title = tr(attack ? "Aggressive" : "Defensive"), sc = tr("Shortcut: {key}", { key: attack ? "Q" : "A" });
      const ex = d.panelExtra(340, title, null, sc);
      const desc = tr(attack ? "Military units engage enemy units in a fight at a greater distance."
                             : "Military units engage enemy units in a fight only if they are nearby.");
      // [§9.27] la scheda cresce verso l'alto quanto serve alla descrizione:
      // su tre righe (gia' in inglese) l'ultima usciva sotto il riquadro
      d.setFont("overdue");
      const up = Math.max(0, d.stringHeightExt(desc, 30, 280 + ex) - 60);
      d.setFont("GUI_1");
      d.tooltipBegin(w); // §6.1 n.85
      d.roundrectColourExt(20, H - 150 - up, 340 + ex, H - 20, 60, 60, white, white, false);
      d.setAlpha(0.7);
      d.setHalign("left");
      d.text(40, H - 120 - up, title);
      d.setFont("overdue");
      d.setValign("top");
      d.textExt(40, H - 90 - up, desc, 30, 280 + ex);
      d.setValign("middle"); // fa_center: lo stesso valore di fa_middle [I]
      d.setFont("GUI_1");
      d.setHalign("right");
      d.text(320 + ex, H - 120 - up, sc);
      d.tooltipEnd(w);
      d.setAlpha(0.99);
      d.circleColour(450, y, 30, white, white, false);
      d.setAlpha(1);
      d.spriteExt(attack ? "ico_attacco" : "ico_difesa", 0, 450, y, 0.5, 0.5, 0, white, 1);
    },
  };
}

// Danno in mischia del cavaliere [C, ally_cavaliere Alarm_2]: per vita
// massima del bersaglio (STUDIO.md §1.4).
const CAV_DAMAGE = { 75: 5, 90: 5, 125: 5, 100: 5, 55: 22, 60: 3, 50: 8 }; // §9.44: 50, il lavoratore nemico

// ------------------------------------------------------- pezzi in comune

// Alarm_0 [C, identico in guerriero e cavaliere]: 4 fotogrammi del passo,
// 10 passi l'uno; il ciclo si ferma quando l'unita' si ferma a step 0.
export function walkCycle(i) {
  if (i.step === 0 && i.action === 1) { i.step = 1; i.alarm.set(0, 10); return; }
  if (i.step === 1) { i.step = 2; i.alarm.set(0, 10); return; }
  if (i.step === 2 && i.action === 1) { i.step = 3; i.alarm.set(0, 10); return; }
  if (i.step === 3) { i.step = 0; i.alarm.set(0, 10); }
}

// Rettangolo di selezione [C, Step "selezione multipla"]: mentre il tasto
// sinistro e' tenuto e nessun modificatore, dentro = selezionato.
// counter: true o "firesel" per i guerrieri, "arcsel" per gli arcieri.
export function boxSelect(i, w, counter) {
  const extra = counter === true ? "firesel" : counter || null;
  const g = w.g, mx = w.mouse.x, my = w.mouse.y;
  if (g.multi !== 1 || g.sele !== 0 || !w.mine(i)) return; // §9.163: non le unita' dell'altra parte
  const inside = (i.x > g.startx && i.x < mx && i.y > g.starty && i.y < my)
    || (i.x < g.startx && i.x > mx && i.y > g.starty && i.y < my)
    || (i.x > g.startx && i.x < mx && i.y < g.starty && i.y > my)
    || (i.x < g.startx && i.x > mx && i.y < g.starty && i.y > my);
  if (inside) {
    if (i.selected === 0) { g.sel += 1; g.milsel += 1; if (extra) g[extra]++; }
    i.selected = 1;
  } else {
    if (i.selected === 1) { g.sel -= 1; g.milsel -= 1; if (extra) g[extra]--; }
    i.selected = 0;
  }
}

// Step "Movimento con flow field" [C, guerriero azione 9 / cavaliere
// azione 11]: lontano (>400) o sovrapposto si segue il flow field, dando
// la precedenza all'alleato con `ordo` piu' alto; vicino si usa
// mp_potential_step.
// [Richiesta dell'autore] l'originale poi, se la cella d'arrivo era
// diventata un ostacolo (il primo arrivato ci si era fermato), ricalcolava
// il campo verso la cella libera piu' vicina. Con le caselle della
// formazione (formation) ogni unita' ha gia' una destinazione sua: il
// ricalcolo e' tolto (anche negli arcieri e negli spostamenti dei civili).
// Varianti [C]: il guerriero, quando e' vicino, rallenta a 0 se tocca un
// alleato di rango piu' alto in movimento (nearRank) e insegue il nemico
// piu' vicino fino a 400 px compresi.
// [§8.11] Le macchine d'assedio non hanno `ordo`: chi le toccava mentre
// si muovevano aspettava (confronto con undefined sempre falso), e loro,
// solide, erano ferme contro di lui: stallo. Ora sulle macchine si passa
// (il flow field non ha collisioni) e non si rallenta per loro.
function flowMovement(i, w, p, { nearRank = false, speed = 4 } = {}) {
  if (i.target_eu && !i.target_eu.alive) i.target_eu = null;
  // [Richiesta dell'autore, come §7.7] chi va a dare fuoco punta a un posto
  // libero attorno all'edificio (che diventa la meta), non tutti al suo
  // centro. Vicino e sovrapposto a un alleato (col flow field si passa uno
  // sull'altro) va dritto verso il proprio posto, passando sopra gli
  // alleati ma non attraverso edifici e alberi, finche' non si separa:
  // prima si fermava a dare fuoco addosso a chi era arrivato per primo.
  if (i.action === 1 && i.firework === 1 && i.targetid) {
    [i.dirox, i.diroy] = meleeSpot(w, i, i.targetid, null, FIRE);
    makeWay(w, p, i, "ally_unit"); // §9.31
    // [§9.397] all'edificio non ci si arriva: il piu' vicino possibile
    if (pointDistance(i.x, i.y, i.dirox, i.diroy) > 400 && roadEnded(w, p, i, i.targetid)) { i.firework = 0; i.targetid = null; return; }
    // [§9.31] sovrapposto all'edificio: dritto verso il proprio posto, fuori
    if (w.overlap(i, i.x, i.y, i.targetid)) {
      const dir = pointDirection(i.x, i.y, i.dirox, i.diroy);
      i.direction = dir;
      w.setPos(i, i.x + lengthdirX(i.autospeed, dir), i.y + lengthdirY(i.autospeed, dir));
      return;
    }
    if (pointDistance(i.x, i.y, i.dirox, i.diroy) <= 400 && w.instancePlace(i, i.x, i.y, "ally_unit")) {
      const dir = pointDirection(i.x, i.y, i.dirox, i.diroy);
      const d = Math.min(i.autospeed, pointDistance(i.x, i.y, i.dirox, i.diroy));
      const nx = i.x + lengthdirX(d, dir), ny = i.y + lengthdirY(d, dir);
      const o = w.instancePlace(i, nx, ny, null, true);
      if (!o || w.is(o, "ally_unit")) {
        i.direction = dir;
        w.setPos(i, nx, ny);
        return;
      }
    }
  }
  if (i.action === 1) {
    const moveOrder = i.firework === 0 && (i.warwork === 0 || i.warwork === 4);
    if (moveOrder && moveStalled(w, p, i)) return; // §9.71
    // [§9.71] in mischia vicino al bersaglio, sovrapposto solo ad alleati:
    // non col flow field (senza collisioni i due restavano uno sull'altro
    // fino al bersaglio e combattevano sovrapposti) ma dritto verso un posto
    // suo attorno al bersaglio, sopra gli alleati (stepOver)
    const over = i.warwork === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) <= 400 && !w.placeFreeForSlot(i, i.x, i.y)
      && w.placeFreeExcept(i, i.x, i.y, "ally_unit");
    // [§9.147] vicino alla meta l'ultimo tratto (lastmile.js), anche
    // sovrapposti e senza vista sulla meta: il campo fine ci gira attorno.
    // Non in mischia: li' i posti attorno al bersaglio (melee.js) e il passo
    // sopra i compagni restano come prima (con l'ultimo tratto, che non
    // spinge contro i nemici, gli alleati arrivavano a colpire piu' tardi)
    const lm = (moveOrder || i.firework === 1) && lmReady(w, i, i.dirox, i.diroy);
    if (!over && !lm && (pointDistance(i.x, i.y, i.dirox, i.diroy) > 400 || !w.placeFreeForSlot(i, i.x, i.y) || (moveOrder && !seesGoal(p, i)))) {
      const otro = w.instancePlace(i, i.x, i.y, "ally_unit");
      if (otro) {
        if (otro.ordo === undefined || otro.ordo > i.ordo || otro.action !== 1 || noYield(w, i, otro)) moveFlowField(w, p, i); // §8.11: assedio
        else { i.step = 0; i.alarm.set(0, i.alarm.get(0) + 1); yieldTo(w, i, otro); }
      } else {
        moveFlowField(w, p, i);
      }
    } else {
      if (nearRank) {
        // §8.11: verso la casella della formazione si passa sopra gli alleati
        const otro = !onFormationSlot(i) && w.instancePlace(i, i.x, i.y, "ally_unit");
        if (otro && otro.ordo !== undefined && !(otro.ordo < i.ordo || otro.action !== 1) && !noYield(w, i, otro)) {
          i.step = 0; i.autospeed = 0; i.alarm.set(0, i.alarm.get(0) + 1); yieldTo(w, i, otro);
        } else i.autospeed = speed * iso(i.direction);
      }
      if (i.firework === 0 && (i.warwork === 0 || i.warwork === 4)) {
        if (!lmStep(w, p, i, i.dirox, i.diroy)) mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed); // §9.147
        arriveIfBlocked(i); // §6.1 n.89
      }
      // a dare fuoco: verso il proprio posto (qui sopra)
      if (i.firework === 1 && i.targetid && !lmStep(w, p, i, i.dirox, i.diroy)) mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed);
      // [§7.7] in mischia verso un posto libero attorno al bersaglio, non
      // verso il suo centro (melee.js)
      const ring = over ? MELEE_UNSTACK : null;
      if (i.warwork === 1 && i.target_eu) {
        let [sx, sy] = meleeSpot(w, i, i.target_eu, null, ring);
        // [Segnalazione dell'autore, §9.38] nessun posto libero attorno al
        // bersaglio scelto col clic destro (circondato da alleati e nemici):
        // si spingeva verso il suo centro, fermi dietro chi combatteva gia'.
        // Ora un posto attorno a un nemico vicino a lui, e quel nemico
        // diventa il bersaglio (anche in difesa, dove senza bersaglio chi e'
        // oltre i 200 px si sarebbe fermato)
        if (!i.meleeSpot) {
          [sx, sy] = meleeSpot(w, i, i.target_eu, "enemy_unit", ring);
          if (i.meleeSpot && i.meleeT !== i.target_eu.id) {
            for (const o of w.all("enemy_unit")) if (o.id === i.meleeT) { i.target_eu = o; break; }
          }
        }
        meleeStep(w, p, i, sx, sy, over, i.target_eu);
      }
      if (i.warwork === 1 && !i.target_eu) {
        const n = w.nearest(i.x, i.y, "enemy_unit");
        if (n && (nearRank ? w.distanceToInstance(i, n) <= 400 : w.distanceToInstance(i, n) < 400)) {
          const [sx, sy] = meleeSpot(w, i, n, "enemy_unit", ring);
          meleeStep(w, p, i, sx, sy, over, n);
        } else if (over) moveFlowField(w, p, i);
      }
    }
  }
}

// [§9.71] Un passo in mischia verso (sx, sy), il posto attorno al bersaglio
// (meleeSpot) o una tappa per arrivarci. Sovrapposto a un alleato (over):
// sopra gli alleati ma non attraverso edifici, alberi o nemici (stepOver).
// Nessun posto libero attorno al bersaglio `t` (meleeSpot restituisce il
// suo centro): da lontano ci si avvicina come prima (un posto si puo'
// liberare); entro NO_SLOT_NEAR px, invece di spingere contro chi combatte
// gia', e tremare, fermo; dopo NO_SLOT passi cosi' si smette e si riprova
// ogni WAIT_RETRY passi (autoAttack).
const NO_SLOT = 30, NO_SLOT_NEAR = 150;
function meleeStep(w, p, i, sx, sy, over, t) {
  if (!i.meleeSpot && w.distanceToInstance(i, t) > NO_SLOT_NEAR) {
    i.noSlotN = 0;
    if (over) moveFlowField(w, p, i);
    else mpPotentialStep(w, i, sx, sy, i.autospeed);
    return;
  }
  if (!i.meleeSpot) {
    i.noSlotN = (i.noSlotN || 0) + 1;
    i.step = 0; i.alarm.set(0, i.alarm.get(0) + 1); // fermo, senza il passo
    if (i.noSlotN >= NO_SLOT) { i.noSlotN = 0; waitHere(w, p, i); }
    return;
  }
  i.noSlotN = 0;
  if (over) { stepOver(w, i, sx, sy); return; }
  mpPotentialStep(w, i, sx, sy, i.autospeed);
}
// Come mp_potential_step, ma passando sopra gli alleati: dritto o, se
// c'e' un ostacolo (un nemico, un edificio), girando di 30 gradi alla volta
// fino a 90, prima dalla parte scelta l'ultima volta (overSide): girando a
// caso andava avanti e indietro. Fermo se non si puo'.
// [§9.116] anche per i nemici (fam "enemy_unit": sopra i compagni), e mai
// dentro un fiume a linee (terrainBlocks)
export function stepOver(w, i, tx, ty, fam = "ally_unit") {
  const dir = pointDirection(i.x, i.y, tx, ty), d = Math.min(i.autospeed, pointDistance(i.x, i.y, tx, ty));
  if (d < 0.5) return false;
  const side = i.overSide || 1;
  for (const a of [0, 30 * side, -30 * side, 60 * side, -60 * side, 90 * side, -90 * side]) {
    const nx = i.x + lengthdirX(d, dir + a), ny = i.y + lengthdirY(d, dir + a);
    if (!w.placeFreeExcept(i, nx, ny, fam) || (w.terrainBlocks && w.terrainBlocks(i, nx, ny))) continue;
    if (a) i.overSide = Math.sign(a);
    i.direction = ((dir + a) % 360 + 360) % 360;
    w.setPos(i, nx, ny);
    return true;
  }
  return false;
}

// [Segnalazione dell'autore, §9.38] La precedenza fra alleati sovrapposti.
// Lontano (flow field) aspetta chi ha l'ordo piu' alto, vicino (nearRank, il
// guerriero) chi lo ha piu' basso [C]: due guerrieri sovrapposti, uno
// lontano e uno vicino alla meta, si aspettavano a vicenda, fermi anche per
// secondi, mentre gli arcieri (che non aspettano) partivano. Ora non si
// aspetta chi sta aspettando noi (yieldTo, del passo prima o di questo); e
// con un ordine di attacco (warwork 1) non si aspetta nessuno: il flow
// field e' senza collisioni, e vicino al nemico i posti attorno a lui li
// assegna meleeSpot.
function yieldTo(w, i, o) { i.yieldId = o.id; i.yieldAt = w._stepNo; }
function noYield(w, i, o) {
  return i.warwork === 1 || (o.yieldId === i.id && o.yieldAt >= w._stepNo - 1);
}

// [§9.28, richiesta dell'autore] Colpo portato a termine: nell'originale
// chi stava colpendo (warwork 2) e vedeva il nemico allontanarsi oltre i
// 10 px si fermava a meta' colpo ("se stavi attaccando fermati e basta"),
// senza danno, e ripartiva a inseguirlo: contro chi si muove le unita'
// iniziavano un colpo dopo l'altro senza finirne nessuno, a scatti. Ora un
// colpo cominciato a contatto (swing, contro swingT) arriva fino in fondo,
// animazione e danno, anche se il bersaglio intanto si e' allontanato;
// dopo il colpo, se e' ancora lontano, si riparte a inseguirlo come prima.
// Un ordine del giocatore (action 1) o la morte del bersaglio lo
// interrompono. Lo stesso per i nemici (enemies.js).
export function swingOn(i) {
  const t = i.swingT;
  if (i.swing !== 1 || i.action !== 2 || i.warwork !== 2 || !t || !t.alive) return false;
  i.direction = pointDirection(i.x, i.y, t.x, t.y);
  return true;
}

// Alla fine del colpo: chi lo prende. `v` e' la scelta dell'originale (il
// piu' vicino al punto 30 px davanti); se non e' a contatto e il colpo era
// impegnato, il bersaglio del colpo.
export function swingVictim(w, i, v) {
  const st = i.swing === 1 && i.swingT && i.swingT.alive ? i.swingT : null;
  i.swing = 0;
  return st && (!v || w.distanceToInstance(i, v) >= 10) ? st : v;
}

// La strada verso il bersaglio (dirox, diroy): partendo e, [§9.397] ogni
// CHASE_EVERY passi, se quella che si ha non ci porta (il bersaglio si e'
// spostato, o l'unita' era gia' in cammino per altro, come chi si separa da
// un compagno). Da vicino e liberi il campo non serve (flowMovement).
const CHASE_EVERY = 15;
function chasePath(i, w, p) {
  if (i.action !== 1) {
    i.alarm.set(0, 15);
    scrMove(p, i, i.dirox, i.diroy);
    p.free(i);
  } else if ((w._stepNo + i.id) % CHASE_EVERY === 0 && !leadsTo(p, i.flow_field, i.dirox, i.diroy)
      && (pointDistance(i.x, i.y, i.dirox, i.diroy) > 400 || !w.placeFreeForSlot(i, i.x, i.y))) {
    scrMove(p, i, i.dirox, i.diroy);
  }
}

// Step "Attacco" [C, guerriero azione 10 / cavaliere azione 12]: senza un
// bersaglio scelto col clic destro, l'unita' attacca il nemico piu' vicino
// se e' a meno di 10 px, ci va incontro se e' entro `comp` (700 in attacco,
// 50 in difesa) e visibile. Restituisce "exit" dove il GML fa exit.
// Variante [C]: il guerriero, colpendo il bersaglio scelto, si gira verso di
// lui (faceTarget).
// [§9.397, segnalazione dell'autore] L'originale calcolava la strada del
// guerriero solo per un nemico entro 100 px: da oltre 400 seguiva il campo
// dell'ultimo ordine, che finiva dov'era gia', e girava su se stesso. Ora
// come cavaliere e picchiere, sempre (chasePath).
function autoAttack(i, w, p, { faceTarget = false } = {}) {
  if (!w.exists("enemy_unit")) {
    if (i.warwork === 1 || i.warwork === 2 || i.action === 2) {
      i.action = 0; i.warwork = 0; i.speed = 0; p.occupy(i); i.target_eu = null;
    }
    return null;
  }
  if (i.target_eu && !i.target_eu.alive) i.target_eu = null;
  const k = iso(i.direction);
  if (!i.target_eu) {
    const ta = w.nearest(i.x, i.y, "enemy_unit");
    const valid = ta.visible === true;
    const dist = w.distanceToInstance(i, ta);
    // [§9.154] fermo ad aspettare (waitHere: non si avvicina di piu') a meno
    // di 10 px: colpisce anche in verticale, dove la portata e' 10 * k (6,4
    // px) e da sopra o da sotto ci si ferma prima (attackorder.mjs, "vert":
    // il picchiere aspettava a 9 px per sempre)
    const close = dist < 10 * k || (dist < 10 && waiting(w, i));
    if (close && unstack(w, i, ta)) return null; // §9.71
    if (close) {
      if (i.warwork === 2 && i.alarm.get(2) < 1) { i.targetx = ta.x; i.targety = ta.y; p.occupy(i); }
      if (i.warwork !== 2 && i.warwork !== 4 && i.alarm.get(2) < 1) {
        i.action = 2; i.warwork = 2; p.occupy(i); i.alarm.set(2, 13);
      }
      if (i.action === 2 && i.warwork === 2) { i.swing = 1; i.swingT = ta; } // §9.28
      return "exit";
    }
    if (swingOn(i)) return "exit"; // §9.28
    if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.step = 0; p.occupy(i); i.speed = 0; return "exit"; }
    const reach = i.comp * k * fogView(w, i); // (§9.375: nella nebbia a meta')
    if (i.warwork === 1 && dist >= reach) { i.action = 0; i.warwork = 0; i.step = 0; p.occupy(i); i.speed = 0; return "exit"; }
    if (dist < reach && valid && (i.warwork === 0 || i.warwork === 1)) {
      // [§9.71] il piu' vicino non si raggiunge (chiuso da edifici, alberi,
      // acqua): un altro che si raggiunge diventa il bersaglio; se non ce
      // n'e', fermo dov'e', e si riprova ogni WAIT_RETRY passi
      if (waiting(w, i) && (i.action === 0 || i.warwork !== 1)) return null;
      if (!canReach(w, i, ta)) {
        const alt = nearestReachable(w, i, "enemy_unit", reach, (o) => o.visible === true);
        if (alt) i.target_eu = alt;
        else if (i.warwork === 1) waitHere(w, p, i);
        else i.waitUntil = w._stepNo + WAIT_RETRY;
        return null;
      }
      const n = w.nearest(i.x, i.y, "enemy_unit");
      i.dirox = n.x;
      i.diroy = n.y;
      chasePath(i, w, p);
      i.action = 1;
      i.warwork = 1;
    }
  } else {
    let te = i.target_eu;
    // [§9.154] inseguendo il bersaglio, un altro nemico a portata di colpo
    // (che sbarra la strada): diventa lui il bersaglio (attackorder.mjs,
    // "far": il guerriero restava a 3 px da uno, verso l'altro, per sempre)
    if (i.warwork === 1 && w.distanceToInstance(i, te) >= 10) {
      const n = w.nearest(i.x, i.y, "enemy_unit");
      if (n && n !== te && w.distanceToInstance(i, n) < 10 * k) { i.target_eu = n; te = n; }
    }
    if (w.distanceToInstance(i, te) < 10 && unstack(w, i, te)) return null; // §9.71
    if (w.distanceToInstance(i, te) < 10) {
      if (i.warwork === 2 && i.alarm.get(2) < 1) {
        i.targetx = te.x; i.targety = te.y;
        if (faceTarget) i.direction = pointDirection(i.x, i.y, i.targetx, i.targety);
        i.target_eu = null;
      }
      if (i.warwork !== 2 && i.warwork !== 4 && i.alarm.get(2) < 1) {
        i.action = 2; i.warwork = 2; i.alarm.set(2, 13); p.occupy(i);
      }
      if (i.action === 2 && i.warwork === 2) { i.swing = 1; i.swingT = te; } // §9.28
      return "exit";
    }
    if (swingOn(i)) return "exit"; // §9.28
    if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.speed = 0; p.occupy(i); i.target_eu = null; }
    if (i.target_eu && i.action === 1 && i.warwork === 1 && targetStuck(i, w, te)) i.target_eu = null; // §9.38
    // [§9.71] bersaglio che non si raggiunge: ci si rinuncia (come
    // targetStuck) e si va il piu' vicino possibile a lui (goNear); fermo ad aspettare
    // un posto libero attorno a lui (flowMovement): non riparte prima
    if (i.target_eu && (i.warwork === 0 || i.warwork === 1)) {
      if (!canReach(w, i, i.target_eu)) {
        const t = i.target_eu;
        i.target_eu = null;
        if (i.warwork === 1 && !goNear(w, p, i, t)) waitHere(w, p, i);
        return null;
      }
      if (i.action === 0 && waiting(w, i)) return null;
    }
    if (i.target_eu && (i.warwork === 0 || i.warwork === 1)) {
      i.dirox = i.target_eu.x;
      i.diroy = i.target_eu.y;
      chasePath(i, w, p);
      i.action = 1;
      i.warwork = 1;
    }
  }
  if (i.action === 2 && w.exists("enemy_unit")) i.direction = pointDirection(i.x, i.y, i.targetx, i.targety);
  return null;
}

// [§9.71, segnalazione dell'autore] A contatto col nemico ma sovrapposto a
// un alleato che sta gia' combattendo li': non si comincia a colpire (ne'
// si continua, fra un colpo e l'altro, se dei due si ha l'ordo piu'
// basso), si va a un posto libero attorno al nemico (flowMovement, over).
// Prima i due combattevano uno sopra l'altro. Dopo UNSTACK_MAX passi
// cosi' (nessun posto da raggiungere) si colpisce comunque.
const UNSTACK_MAX = 30;
const SIEGE_UNITS = new Set(["ally_ariete", "ally_catapulta"]);
function unstack(w, i, t) {
  if (i.warwork === 4) return false; // un ordine di movimento: non colpisce comunque
  if (i.action === 2 && i.step !== 0) return false; // colpo in corso: lo finisce
  const o = w.instancePlace(i, i.x, i.y, "ally_militare");
  const give = o && !SIEGE_UNITS.has(baseOf(o)) && o.action === 2
    && (i.action !== 2 || (i.ordo ?? 0) < (o.ordo ?? 0) || ((i.ordo ?? 0) === (o.ordo ?? 0) && i.id < o.id));
  if (!give) { i.unstackN = 0; return false; }
  i.unstackN = (i.unstackN || 0) + 1;
  if (i.unstackN > UNSTACK_MAX) return false; // fino a quando non si separano
  i.action = 1; i.warwork = 1; i.target_eu = t; i.swing = 0; i.speed = 0;
  i.dirox = t.x; i.diroy = t.y;
  w.path.free(i);
  return true;
}

// [Segnalazione dell'autore, §9.38] Il bersaglio scelto col clic destro
// che non si riesce a raggiungere: chi lo inseguiva e per TARGET_STUCK passi
// non gli si avvicina (bloccato da altri nemici o da alleati fra lui e il
// bersaglio) ci rinuncia e attacca come senza ordine, il nemico piu'
// vicino: prima restava fermo, magari a pochi passi da un nemico.
const TARGET_STUCK = 90;
function targetStuck(i, w, te) {
  const d = w.distanceToInstance(i, te);
  if (i.teId !== te.id || i.teBest === undefined || d < i.teBest - 2) { i.teId = te.id; i.teBest = d; i.teN = 0; return false; }
  if (++i.teN < TARGET_STUCK) return false;
  i.teBest = undefined;
  return true;
}

// Alarm_2: colpo in mischia col "versore" [C, STUDIO.md §1.6]: tre fasi da
// 13 passi, al terzo il nemico piu' vicino al punto 30 px davanti perde
// vita secondo la sua vita massima; catapulte e arieti (100/125) colpiti
// mentre sono fermi scappano di 200 px nella direzione del colpo.
// [Difetto corretto §1.5 n.4] io_x/io_y sono la posizione dell'attaccante
// (nel GML alleato non erano dichiarate).
// Il guerriero controlla che esista un bersaglio e si gira verso di lui
// prima di colpire (face) [C, ally_warrior Alarm_2].
// [§9.28] Un colpo portato a termine contro un bersaglio che si e'
// allontanato (swing, autoAttack) colpisce lui, se nessun nemico e' a
// contatto davanti all'unita'.
export function meleeStrike(i, w, table, enemySide, face = false) {
  if (i.action !== 2) { i.swing = 0; return; }
  if (i.step === 0) { i.step = 1; i.alarm.set(2, 13); return; }
  if (i.step === 1) { i.step = 2; i.alarm.set(2, 13); return; }
  if (i.step !== 2) return;
  i.step = 0;
  i.alarm.set(2, 13);
  const target = enemySide ? "ally_unit" : "enemy_unit";
  const v = swingVictim(w, i, w.nearest(i.x + 30 * dcos(degtorad(i.direction)), i.y - 30 * dsin(degtorad(i.direction)), target));
  if (!v) return;
  if (face) i.direction = pointDirection(i.x, i.y, v.x, v.y);
  const io_x = i.x, io_y = i.y;
  v.hit = 1;
  if (v.slife !== 125 && v.slife !== 100) v.alarm.set(5, 47);
  const dmg = table[v.slife];
  if (dmg !== undefined) v.life -= dmg;
  bloodHit(w, v, pointDirection(io_x, io_y, v.x, v.y)); // §9.117
  if (w.shown ? w.shown(i) !== false || w.shown(v) !== false : i.visible !== false || v.visible !== false) audio.play("spada", v.x, v.y); // §9.139: il colpo (§9.254: visto da chi guarda)
  if ((v.slife === 125 || v.slife === 100) && v.action === 0) {
    const dirscampa = pointDirection(io_x, io_y, v.x, v.y);
    v.action = 1; v.warwork = 4; v.step = 0;
    if (v.alarm.get(0) < 0) v.alarm.set(0, 12);
    v.dirox = v.x + lengthdirX(200, dirscampa);
    v.diroy = v.y + lengthdirY(200, dirscampa);
  }
}

// Alarm_10: verso la bandiera di raccolta dell'edificio che l'ha creata
// [C]; flaggox = nada (noone) se non c'e' bandiera.
function rallyMove(i, w, p, offset100) {
  if (i.flaggox === null || i.flaggox === undefined) return;
  i.dirox = i.flaggox;
  i.diroy = i.flaggoy;
  armStopTimer(i, 3000); // §9.69
  if (i.action !== 1) i.alarm.set(0, irandomRange(5, 13));
  i.action = 1;
  i.warwork = 4;
  if (w.positionMeeting(i.flaggox + (offset100 ? 100 : 0), i.flaggoy, "enemy_unit")) i.warwork = 1;
  rallyGo(p, i); // §9.30 (era scrMove)
}

// Draw_End [C, identico in guerriero, picchiere e cavaliere]: barra della
// vita, cerchio di selezione, segnaposto della destinazione, numero del
// gruppo di controllo (non nell'arciere: unitDrawEnd(..., false)).
// L'anello sotto l'unita' selezionata (circ_1, un'ellisse di 67 x 33 px).
// [Richiesta dell'autore, §9.79] sotto le macchine d'assedio, alleate e
// nemiche, 2,2 volte piu' largo: quello dei soldati spariva sotto il disegno.
const SIEGE_RING = 2.2;
const RING_WIDE = new Set(["ally_ariete", "ally_catapulta", "enemy_ariete", "enemy_catapulta"]);
export function unitRing(d, i) {
  if (!RING_WIDE.has(baseOf(i))) { d.sprite("circ_1", 0, i.x, i.y); return; }
  d.spriteExt("circ_1", 0, i.x, i.y, SIEGE_RING, SIEGE_RING, 0, 0xffffff, 1);
}

export function unitDrawEnd(i, w, d, showGroup = true) {
  const C = { black: 0, green: 0x008000 };
  if (i.selected === 1 || i.hover === 1) {
    d.lifeBar(i.x - 25, i.y - 82, i.life / i.slife, C.green);
    unitRing(d, i);
    if (i.action === 1) d.sprite("director_blue", 0, i.dirox, i.diroy);
    d.sprite("director_blue", 0, i.foodx, i.foody);
  }
  if (i.hit === 1 && w.room !== "menu") {
    d.lifeBar(i.x - 25, i.y - 82, i.life / i.slife, C.green);
  }
  if (showGroup && i.assi && i.assi !== 0) {
    d.setAlpha(0.3);
    d.setFont("GUI_1");
    d.setHalign("center");
    d.text(i.x, i.y - 100, i.assi !== 10 ? i.assi : "0");
    d.setFont("GUI_1");
    d.setAlpha(1);
  }
}

// Draw_GUI [C]: scheda dell'unita' quando e' l'unica selezionata.
// [§7.2, richiesta dell'autore] Con piu' unita' selezionate l'originale
// non disegnava nessuna scheda: i pulsanti (istanze invisibili) c'erano ma
// non si vedevano. Ora, se la selezione e' tutta di un tipo (solo militari o
// solo civili), la prima unita' selezionata disegna i pulsanti senza la
// scheda della vita (che diventa il contatore " x N" del manager).
export function firstSelected(w, civilian) {
  for (const u of w.all("ally_unit")) {
    if (u.selected === 1 && (baseOf(u) === "ally_omino") === civilian) return u;
  }
  return null;
}

export function unitPanel(i, w, d, icon) {
  if (i.selected !== 1) return;
  const g = w.g, multi = g.sel >= 2;
  if (multi && (g.milsel !== g.sel || firstSelected(w, false) !== i)) return;
  const white = 0xffffff;
  d.setAlpha(0.69);
  if (!multi) d.roundrectColourExt(260, 20, 390, 150, 60, 60, white, white, false);
  d.circleColour(450, 50, 30, white, white, false);
  d.circleColour(450, 120, 30, white, white, false);
  d.setFont("GUI_1");
  d.setColour(0);
  d.setAlpha(0.75);
  d.setValign("middle");
  d.setHalign("center");
  if (!multi) d.text(325, 120, i.life + " / " + i.slife);
  d.setAlpha(1);
  if (!multi) d.sprite(icon, 0, 325, 70);
  d.spriteExt("ico_attacco", 0, 450, 50, 0.5, 0.5, 0, white, 1);
  d.spriteExt("ico_difesa", 0, 450, 120, 0.5, 0.5, 0, white, 1);
  // con piu' unita' si evidenzia il comportamento solo se e' di tutte
  let agg = i.comp >= 300, def = i.comp < 300;
  if (multi) {
    agg = def = true;
    for (const u of w.all("ally_unit")) {
      if (u.selected !== 1) continue;
      if (u.comp >= 300) def = false; else agg = false;
    }
  }
  // make_colour_rgb(183,48,48) e (68,95,198), in BGR
  if (agg) {
    d.circleColour(450, 50, 30, 0x3030b7, 0x3030b7, false);
    d.spriteExt("ico_attacco_bianco", 0, 450, 50, 0.5, 0.5, 0, white, 1);
  }
  // [Correzione decisa dall'autore, §3.9 n.31] l'originale evidenziava la
  // difesa solo con comp=50, ma il pulsante Difesa mette 200
  if (def) {
    d.circleColour(450, 120, 30, 0xc65f44, 0xc65f44, false);
    d.spriteExt("ico_difesa_bianco", 0, 450, 120, 0.5, 0.5, 0, white, 1);
  }
}

// ------------------------------------------------------------- cadaveri

// *_corpse [C, Create/Step/Alarm_0]: tre fotogrammi di morte (13, 13, 40
// passi) nella direzione in cui l'unita' guardava, l'ultimo sbiadendo, poi
// l'istanza sparisce.
export function corpse(name) {
  return {
    create(i) { i.depth = -i.y; i.alarm.set(0, 20); i.step = 0; i.phase = 0; },
    step(i, w) {
      ANIM[name](i, w);          // azione 1: sprite (alla prima passata phase=0: nessuno)
      // §9.70: il lavoratore nemico (skin "b_") ha i suoi fotogrammi di morte
      if (i.skin && i.sprite_index && w.assets.sprites[i.skin + i.sprite_index]) i.sprite_index = i.skin + i.sprite_index;
      i.depth = -i.y;            // azione 2: direzione
      i.phase = phaseOf(i.direction);
      // azione 3 [C, "///alpha"]: nell'ultima fase (40 passi) sbiadisce.
      // [§7.8] mancava nel porting: il cadavere spariva di colpo
      if (i.step === 3) i.image_alpha -= 0.025;
    },
    alarm0(i, w) {
      if (i.step === 0) { i.step = 1; i.alarm.set(0, 13); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(0, 13); return; }
      if (i.step === 2) { i.step = 3; i.alarm.set(0, 40); return; }
      if (i.step === 3) w.destroy(i);
    },
  };
}

// ------------------------------------------------- nemici (provvisorio)

// [Provvisorio fino al punto 4] I nemici sono bersagli fermi: hanno la vita
// del loro Create [C] e nient'altro (nessuna IA, nessuna morte).
export const ENEMY_LIFE = { enemy_warrior: 75, enemy_picchiere: 60, enemy_arciere: 55,
                            enemy_cavaliere: 90, enemy_catapulta: 100, enemy_ariete: 125 };
export function enemyDummy(name) {
  return {
    create(i) {
      Object.assign(i, { action: 0, warwork: 0, step: 0, hit: 0, defender: 0,
                         life: ENEMY_LIFE[name], slife: ENEMY_LIFE[name] });
    },
    alarm5(i) { i.hit = 0; },
  };
}

// [Correzione decisa dall'autore, §6.1 n.81] I contatori della selezione
// (global.sel, milsel, firesel, arcsel, siegsel) nell'originale sono tenuti
// a incrementi, e il doppio clic (tutte le unita' dello stesso tipo nella
// view) o lo Spazio sui civili inattivi contano di nuovo anche le unita' gia'
// selezionate: dopo un doppio clic sui soldati milsel restava > 0 per
// sempre e con i soli civili selezionati i pulsanti e i tasti di
// costruzione non comparivano piu'. Qui, dopo ogni passo, si ricontano dalle
// unita' davvero selezionate.
export function recountSelection(w) {
  const g = w.g;
  let sel = 0, mil = 0;
  const extra = { firesel: 0, arcsel: 0, siegsel: 0 };
  for (const u of w.all("ally_unit")) {
    if (u.selected !== 1) continue;
    sel++;
    if (baseOf(u) === "ally_omino") continue;
    mil++;
    const k = selCounter(w, u);
    if (k) extra[k]++;
  }
  g.sel = sel;
  g.milsel = mil;
  Object.assign(g, extra);
}

// [§9.62, richiesta dell'autore] Soldati fermi uno sopra l'altro: a volte
// finivano i movimenti sovrapposti (piu' gruppi o piu' ordini verso punti
// vicini; le caselle della formazione sono diverse solo dentro un gruppo),
// e alla partenza dopo si incastravano. Ogni SETTLE_EVERY passi, fra i
// soldati alleati fermi e liberi (niente combattimento, fuoco, presidio,
// raccolta dopo la produzione; non le macchine d'assedio), di due che si
// toccano si sposta quello col rango (ordo) piu' basso: al posto libero piu'
// vicino (anelli da SETTLE_STEP px fino a SETTLE_MAX, prima dalla parte
// opposta all'altro), raggiungibile dritto senza passare per edifici o
// alberi. Ci va come verso una casella della formazione (sopra gli
// alleati); per SETTLE_WAIT passi non si sposta di nuovo.
const SETTLE_EVERY = 10, SETTLE_STEP = 16, SETTLE_MAX = 160, SETTLE_WAIT = 120;
const SIEGE = new Set(["ally_ariete", "ally_catapulta"]);
const atRest = (u) => u.alive && u.visible !== false && !SIEGE.has(baseOf(u)) && u.action === 0 && !u.warwork
  && !u.firework && !u.presidiowork && !u.creation;

function settleSpot(w, u, o) {
  const p = w.path;
  const away = pointDirection(o.x, o.y, u.x, u.y);
  for (let r = SETTLE_STEP; r <= SETTLE_MAX; r += SETTLE_STEP) {
    for (let k = 0; k < 16; k++) {
      // dalla direzione opposta all'altro, alternando a destra e a sinistra
      const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 22.5;
      const x = Math.round(u.x + lengthdirX(r, a)), y = Math.round(u.y + lengthdirY(r, a));
      if (!p.inside(Math.floor(x / GRID), Math.floor(y / GRID)) || p.costAt(Math.floor(x / GRID), Math.floor(y / GRID)) >= 1000) continue;
      if (!w.placeFree(u, x, y)) continue;
      let clear = true;
      for (let s = 8; s < r && clear; s += 8) {
        if (!w.placeFreeExcept(u, u.x + lengthdirX(s, a), u.y + lengthdirY(s, a), "ally_unit")) clear = false;
      }
      if (clear) return [x, y];
    }
  }
  return null;
}

export function settleOverlaps(w, p) {
  if (w._stepNo % SETTLE_EVERY !== 0) return;
  const rest = [...w.all("ally_militare")].filter(atRest);
  const box = new Map(rest.map((u) => [u, w.bbox(u)]));
  const moved = new Set();
  for (const u of rest) {
    if (moved.has(u) || (u.settleUntil || 0) > w._stepNo) continue;
    const bu = box.get(u);
    if (!bu) continue;
    for (const o of rest) {
      if (o === u) continue;
      const bo = box.get(o); // §9.373: le scatole prima delle maschere (qui nessuno si muove)
      if (!bo || bo[0] >= bu[2] || bu[0] >= bo[2] || bo[1] >= bu[3] || bu[1] >= bo[3]) continue;
      if (moved.has(o) || !w.overlap(u, u.x, u.y, o)) continue;
      const lower = (o.ordo ?? 0) < (u.ordo ?? 0) || ((o.ordo ?? 0) === (u.ordo ?? 0) && o.id < u.id) ? o : u;
      const other = lower === u ? o : u;
      if ((lower.settleUntil || 0) > w._stepNo) continue;
      const s = settleSpot(w, lower, other);
      lower.settleUntil = w._stepNo + SETTLE_WAIT;
      if (!s) continue;
      p.free(lower);
      lower.dirox = s[0]; lower.diroy = s[1];
      lower.formX = s[0]; lower.formY = s[1]; // onFormationSlot: sopra gli alleati
      lower.goal_x = Math.floor(s[0] / GRID) * GRID; lower.goal_y = Math.floor(s[1] / GRID) * GRID;
      generateFields(p, lower, s[0], s[1]);
      lower.action = 1; lower.warwork = 0;
      lower.alarm.set(0, 5);
      moved.add(lower);
      break;
    }
  }
}
