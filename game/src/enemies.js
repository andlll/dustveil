// Nemici in mischia: enemy_warrior, enemy_picchiere, enemy_cavaliere.
// Trascrizione di src/objects/enemy_*/ e di scr_movimento_nemici_ff,
// scr_atk_signal, scr_find_free_spawn_enemy. Nomi originali.
//
// Lo stesso codice in tre copie che si sono allontanate: le differenze
// sono nella tabella MELEE [C, confronto evento per evento: STUDIO.md
// §3.10]. (Il controllo sulla nebbia, sbagliato nel guerriero, ora e'
// fogSight, uguale per tutti: §9.80.)
//
// I nemici della room hanno role 0 e nessun flow field: si avvicinano
// con mp_potential_step. Gli attaccanti delle ondate (role 30/31/32,
// scr_attacca) arrivano col punto 4e.

import { audio } from "./audio.js"; // §9.139
import { hintOnce, dialogOpen } from "./hints.js";
import { sightK, seenNear } from "./fog.js";
import { ANIM } from "./animTables.js";
import { pointDirection, pointDistance, lengthdirX, lengthdirY, degtorad, irandomRange } from "./gm.js";
import { GRID, mpPotentialStep, moveFlowField, leadsTo, endOfField, destinationBack, makeWay, waiting, waitHere, canReach, nearestReachable, chaseStuck, stuckWait, WAIT_RETRY, onFormationSlot, mayYieldTo, yieldStep, yieldClear } from "./pathing.js";
import { meleeSpot, FIRE, MELEE_UNSTACK } from "./melee.js";
import { bloodHit } from "./blood.js";
import { complexOf, complexPoint, complexNear } from "./complex.js";
import { REPOS_WAIT, shootable, firingSpot, aimArrow } from "./archery.js";
import { garrisonWalk } from "./enemygarrison.js";
import { lmStep } from "./lastmile.js";
import { stealthOn, sees, spotted, ST, messengerFor, fogDensity, FOG_SIGHT } from "./stealth.js"; // §9.148, §9.205
import { nearestFoe, seenFoe } from "./lvl07.js"; // §9.178: di notte le macchine non si vedono
import { phaseOf, swingOn, swingVictim, unitRing, stepOver } from "./units.js";
import { dcos, dhypot, dsin } from "./dmath.js"; // §9.152

const iso = (dir) => 1 - 0.36 * Math.abs(dsin(degtorad(dir)));
const C = { black: 0, blue: 0xff0000, white: 0xffffff };

// Danni di Alarm_2 per vita massima del bersaglio [C, STUDIO.md §1.4];
// 125/100 (catapulta, ariete) scappano se fermi; 50 (civile) scappa verso
// un punto a 200 px (alarm 10 del civile).
const MELEE = {
  enemy_warrior: {
    life: 75, rank: 3, corpse: "enemy_warrior_corpse", icon: "ico_guerriero",
    damage: { 75: 7, 60: 7, 125: 7, 100: 7, 55: 15, 90: 4, 50: 5 }, fleeStep0: true,
    attackIso: false, charge: false, fire: true, place: "random",
    palo: false, chaseAlarm: 15, spawnFree: true, menuMarch: true,
  },
  enemy_picchiere: {
    life: 60, rank: 3, corpse: "enemy_picchiere_corpse", icon: "ico_picchiere",
    damage: { 75: 3, 60: 3, 125: 3, 100: 3, 55: 5, 90: 8, 50: 5 }, fleeStep0: false,
    attackIso: true, charge: false, fire: true, place: "back50",
    palo: true, chaseAlarm: 15, spawnFree: false, menuMarch: false,
  },
  enemy_cavaliere: {
    life: 90, rank: 5, corpse: "enemy_cavaliere_corpse", icon: "ico_cavaliere",
    damage: { 75: 5, 90: 5, 125: 5, 100: 5, 55: 22, 60: 3, 50: 8 }, fleeStep0: false,
    attackIso: true, charge: true, fire: false, place: "random",
    palo: false, chaseAlarm: 10, spawnFree: false, menuMarch: false,
  },
};

// distance_to_object verso un'istanza che potrebbe non esserci (noone):
// lontanissima [I].
function distTo(w, i, o) {
  return o ? w.distanceToInstance(i, o) : Infinity;
}

// [§9.80, richiesta dell'autore] Nella nebbia (le nuvole fog01 del
// tutorial, entro 290 px) i nemici vedono meno: le distanze a cui si
// accorgono del giocatore (inseguire, tirare, attaccare un edificio) si
// moltiplicano per FOG_SIGHT, come di notte. Nell'originale [C] vicino alla
// nebbia il guerriero non inseguiva mai (§3.10 n.39), l'arciere e le
// macchine d'assedio non facevano niente, picchiere e cavaliere inseguivano
// a 200 px invece di 400: quasi immobili.
export { FOG_SIGHT }; // (stealth.js, col conto del giocatore: §9.375 fogView)
export function fogSight(w, i) {
  // [§9.205, richiesta dell'autore] i banchi di nebbia (nebbia_banco) messi
  // nell'editor: dentro un banco il nemico vede a meta', come vicino alle
  // nuvole del tutorial ([§9.206] in proporzione alla densita' del banco: a
  // 0,5 vede a tre quarti). Nel livello 7 no: li' lo stealth li conta gia'
  // (stealth.js sees, chi guarda e chi e' guardato)
  if (!stealthOn(w) && w.exists("nebbia_banco")) {
    const dn = fogDensity(w, i.x, i.y);
    if (dn > 0) return 1 - (1 - FOG_SIGHT) * dn;
  }
  if (!w.exists("fog01")) return 1;
  return distTo(w, i, w.nearest(i.x, i.y, "fog01")) > 290 ? 1 : FOG_SIGHT;
}

// scr_find_free_spawn_enemy [C]: spirale sulle celle da 32 finche'
// place_free nell'angolo della cella.
export function freeSpawnEnemy(i, w) {
  const G = 32, gw = Math.trunc(w.roomW / G), gh = Math.trunc(w.roomH / G);
  let gx = Math.floor(i.x / G), gy = Math.floor(i.y / G);
  const inside = () => gx >= 0 && gx < gw && gy >= 0 && gy < gh;
  if (inside() && w.placeFree(i, gx * G, gy * G)) return;
  let stepLen = 1, dir = 0, done = 0, changes = 0;
  for (let attempts = 0; attempts < 500; attempts++) {
    if (dir === 0) gx++; else if (dir === 1) gy++; else if (dir === 2) gx--; else gy--;
    done++;
    if (inside() && w.placeFree(i, gx * G, gy * G)) { w.setPos(i, gx * G, gy * G); return; }
    if (done >= stepLen) { done = 0; dir = (dir + 1) % 4; changes++; if (changes % 2 === 0) stepLen++; }
  }
}

// scr_atk_signal [C]: un segnale d'attacco se il nemico colpisce fuori
// dalla view (non piu' di uno ogni 500 px), che la minimappa disegnava come
// ico_battle per 1,25 s (manager Draw_GUI). [§9.108] Al suo posto le zone
// d'allarme di attackalarm.js (da qualunque colpo, per zona, finche' dura la
// battaglia). atk_signal resta registrato per i salvataggi di prima.
export function atkSignalObject() {
  return {
    create(i) { i.alarm.set(0, 75); i.alarm.set(1, 15); i.alarm.set(2, 60); i.bounce = 0; i.fade = 0; },
    alarm0(i, w) { w.destroy(i); },
    alarm1(i) { i.bounce = 2; },
    alarm2(i) { i.bounce = 1; },
    step(i) { if (i.bounce === 0) i.fade += 1 / 15; if (i.bounce === 1) i.fade -= 1 / 15; },
  };
}

// [§9.82] Vicino alla meta (o senza un flow field proprio) i nemici vanno
// dritti con mp_potential_step [C]; con un ostacolo fisso in mezzo (un
// edificio, le mura, un bosco) restavano a girare contro l'ostacolo: nel
// livello 5 i soldati delle ondate arrivati (ruolo 32) che inseguivano un
// soldato del giocatore dietro le torri tremavano sul posto, oltre 100
// inversioni di marcia al minuto. Ora, con la linea chiusa, un campo verso
// la meta (dei nemici: passa dalle loro porte), come gli alleati (§6.2 D);
// tenuto finche' la meta non si sposta di 3 celle, al piu' 2 s.
function chaseField(w, p, i, orElse = null) {
  const gx = Math.floor(i.dirox / GRID), gy = Math.floor(i.diroy / GRID);
  let c = i.chaseFf;
  if (!c || Math.max(Math.abs(gx - c.gx), Math.abs(gy - c.gy)) > 3 || w._stepNo - c.at > 120 || c.ver !== p.solidVer) {
    c = i.chaseFf = { f: p.goalField(i.dirox, i.diroy, true, false, true), gx, gy, at: w._stepNo, ver: p.solidVer }; // solo ostacoli fissi
  }
  // dalla sua cella la meta non si raggiunge (chiuso in un anello di
  // alberi, crowd.mjs "circondato"): come prima, dritto
  const ux = Math.floor(i.x / GRID), uy = Math.floor(i.y / GRID);
  if (!p.inside(ux, uy) || c.f[uy * p.gw + ux] === -1) {
    if (orElse) orElse(); else mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed);
    return;
  }
  const own = i.flow_field;
  i.flow_field = c.f;
  moveFlowField(w, p, i);
  i.flow_field = own;
}

// [§9.96] Sul posto in cui si fa da parte (onFormationSlot) la meta non si
// sposta a caso: se a meno di 10 px il posto e' occupato da un compagno,
// arriva dov'e' invece di spingerlo.
function slotBlocked(i, w) {
  if (i.action === 1 && onFormationSlot(i) && pointDistance(i.x, i.y, i.dirox, i.diroy) < 10 && !w.placeEmpty(i, i.dirox, i.diroy)) {
    i.dirox = i.x; i.diroy = i.y;
  }
}

// [§9.101, regia del livello 6] La colonna marcia piu' piano (i.pace,
// levels.js LV6.columnPace): sotto le torri piu' a lungo. Chi insegue un
// alleato o combatte va al passo di sempre.
const marchPace = (i) => (i.pace && !i.warwork ? i.pace : 1);

// scr_movimento_nemici_ff [C]. La precedenza di GML e' (lontano && role 31)
// || sovrapposto.
// [Correzione decisa dall'autore, §3.10 n.37] un nemico senza flow field
// proprio (tutti tranne gli attaccanti delle ondate) leggeva la "griglia
// 0", una griglia dei costi orfana del manager, come se fosse un campo di
// direzioni, e quando si sovrapponeva a qualcosa scivolava a destra o in
// basso. Qui avanza dritto verso la destinazione, come farebbe il flow
// field in campo aperto.
// [§9.397] Chi insegue (warwork 1) col campo dell'ondata, che non porta
// al suo bersaglio: un campo suo (chaseField). L'arciere arrivato con
// l'ondata girava su se stesso alla meta, con un soldato in vista a 500 px.
// Chi marcia ed e' in fondo al campo dell'ondata, ma con la sua meta oltre
// (ruolo 31, piu' di 400 px): arrivato con l'ondata (ruolo 32), da qui va da
// solo. Senza un campo, addosso a un albero o a un edificio: chaseField, che
// e' quello che segue appena se ne stacca; il passo dritto ce lo riportava.
function pushThrough(w, p, i) {
  if (i.flow_field) {
    if (i.warwork === 1 && !i.firework && !i.retreat && !leadsTo(p, i.flow_field, i.dirox, i.diroy)) { chaseField(w, p, i); return; }
    if (i.role === 31 && !i.road && !i.pace && pointDistance(i.x, i.y, i.dirox, i.diroy) > 400 && endOfField(p, i)) i.role = 32;
    moveFlowField(w, p, i);
    return;
  }
  const straight = () => {
    i.direction = pointDirection(i.x, i.y, i.dirox, i.diroy);
    const nx = i.x + lengthdirX(i.autospeed, i.direction), ny = i.y + lengthdirY(i.autospeed, i.direction);
    if (w.terrainBlocks && w.terrainBlocks(i, nx, ny)) return; // [§9.97] non dentro un fiume a linee
    w.setPos(i, nx, ny);
  };
  if (!i.firework && !p.clearSolid(i.x, i.y, i.dirox, i.diroy)) chaseField(w, p, i, straight);
  else straight();
}

// [§9.116, segnalazione dell'autore] "I nemici si accavallano e si
// incasinano". Un'ondata (ruolo 31) o un gruppo mandato a un punto ha per
// meta lo stesso punto per tutti: arrivati, i primi si fermavano li' e gli
// altri, sovrapposti, col campo (senza collisioni) andavano fin sopra di
// loro, o spingevano col passo dritto spostando a caso la meta occupata;
// alla fine decine di coppie una sull'altra e nemici che andavano avanti e
// indietro per sempre (marcia di 18 nemici: 48 coppie sovrapposte, 9 ancora
// in cammino dopo 40 s). Ora, come gli alleati (che pero' hanno ognuno la
// sua casella):
// - arrivo nella calca: chi marcia (non insegue, non va a dare fuoco, non
//   sulla strada o in colonna) a meno di ARRIVE_NEAR px dalla meta e tocca,
//   dov'e' o un passo avanti, un compagno gia' fermo, e' arrivato li';
// - i nemici fermi uno sull'altro si separano (settleEnemies, come
//   settleOverlaps degli alleati): si sposta quello con l'ordo piu' basso, a
//   un posto libero vicino, dritto sopra i compagni (settleMove).
const ARRIVE_NEAR = 250;
const marching = (i) => !i.firework && (i.warwork === 0 || i.warwork === 4) && !i.retreat && !i.road && !i.pace
  && i.presidiowork !== 1 && !onFormationSlot(i) && !i.settleTo;
function touchesResting(w, i, x, y) {
  const bb = w.bbox(i);
  if (!bb) return false;
  const dx = x - i.x, dy = y - i.y, box = [bb[0] + Math.min(0, dx), bb[1] + Math.min(0, dy), bb[2] + Math.max(0, dx), bb[3] + Math.max(0, dy)];
  for (const o of w._nearList(box)) {
    if (o === i || !o.alive || o.action !== 0 || !w.is(o, "enemy_unit") || !w.overlap(i, x, y, o)) continue;
    return true;
  }
  return false;
}
function arriveInCrowd(i, w) {
  if (!marching(i)) return false;
  const d = pointDistance(i.x, i.y, i.dirox, i.diroy);
  if (d > ARRIVE_NEAR) return false;
  const dir = pointDirection(i.x, i.y, i.dirox, i.diroy), a = Math.min(6, d);
  if (!touchesResting(w, i, i.x, i.y) && !touchesResting(w, i, i.x + lengthdirX(a, dir), i.y + lengthdirY(a, dir))) return false;
  i.action = 0; i.speed = 0; i.step = 0;
  if (i.role === 31) i.role = 32;
  if (i.warwork === 4) i.warwork = 0;
  yieldClear(i);
  return true;
}
// verso il posto della separazione: dritto, sopra i compagni (non dentro
// edifici, alberi o alleati); arrivati, o senza strada, fermi
function settleMove(i, w) {
  const t = i.settleTo;
  if (!t) return false;
  if (i.warwork !== 0 || i.firework || i.dirox !== t[0] || i.diroy !== t[1]) { i.settleTo = null; return false; }
  const d = pointDistance(i.x, i.y, t[0], t[1]);
  const dir = pointDirection(i.x, i.y, t[0], t[1]), st = Math.min(i.autospeed || 3, d);
  const nx = i.x + lengthdirX(st, dir), ny = i.y + lengthdirY(st, dir);
  if (d < 1 || !w.placeFreeExcept(i, nx, ny, "enemy_unit")) {
    i.settleTo = null; i.action = 0; i.speed = 0; i.step = 0;
    return true;
  }
  i.direction = dir;
  w.setPos(i, nx, ny);
  return true;
}

// [§9.116] I nemici fermi e liberi (niente combattimento, fuoco, ritirata,
// presidio; non le macchine d'assedio ne' i lavoratori) che si toccano: ogni
// SETTLE_EVERY passi quello con l'ordo piu' basso va al posto libero piu'
// vicino (anelli da SETTLE_STEP px fino a SETTLE_MAX, prima dalla parte
// opposta all'altro); per SETTLE_WAIT passi non si sposta di nuovo.
const SETTLE_EVERY = 10, SETTLE_STEP = 16, SETTLE_MAX = 128, SETTLE_WAIT = 120;
const NOT_SETTLED = new Set(["enemy_ariete", "enemy_catapulta", "enemy_omino"]);
const enemyAtRest = (u) => u.alive && !NOT_SETTLED.has(u.object) && u.action === 0 && !u.warwork && !u.firework
  && !u.retreat && u.presidiowork !== 1;
export function settleEnemies(w, p) {
  if (w._stepNo % SETTLE_EVERY !== 5) return;
  const rest = [...w.all("enemy_unit")].filter(enemyAtRest);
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
      lower.settleUntil = w._stepNo + SETTLE_WAIT;
      const s = enemySettleSpot(w, p, lower, other);
      if (!s) continue;
      lower.settleTo = s;
      lower.dirox = s[0]; lower.diroy = s[1];
      if (lower.alarm.get(0) < 1) lower.alarm.set(0, 5);
      lower.action = 1;
      moved.add(lower);
      break;
    }
  }
}
function enemySettleSpot(w, p, u, o) {
  const away = pointDirection(o.x, o.y, u.x, u.y);
  for (let r = SETTLE_STEP; r <= SETTLE_MAX; r += SETTLE_STEP) {
    for (let k = 0; k < 16; k++) {
      const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 22.5;
      const x = Math.round(u.x + lengthdirX(r, a)), y = Math.round(u.y + lengthdirY(r, a));
      const gx = Math.floor(x / GRID), gy = Math.floor(y / GRID);
      if (!p.inside(gx, gy) || p.solid[gy * p.gw + gx] || !w.placeFree(u, x, y)) continue;
      if (w.terrainBlocks && w.terrainBlocks(u, x, y)) continue; // §9.97
      let clear = true;
      for (let s = 8; s < r && clear; s += 8) {
        if (!w.placeFreeExcept(u, u.x + lengthdirX(s, a), u.y + lengthdirY(s, a), "enemy_unit")) clear = false;
      }
      if (clear) return [x, y];
    }
  }
  return null;
}

function enemyMove(i, w, p) {
  if (i.action !== 1) return;
  if (settleMove(i, w)) return; // §9.116
  if (arriveInCrowd(i, w)) return; // §9.116
  // [§9.116] in mischia (verso il posto attorno all'alleato, meleeSpot),
  // sovrapposto solo a compagni: dritto verso il posto, sopra di loro, come
  // gli alleati (units.js, flowMovement "over"). Prima: col campo dell'ondata
  // (la meta dell'ondata, non il posto) o fermo ad aspettare, e i nemici
  // arrivavano a combattere uno sopra l'altro
  // [§9.147] vicino alla meta l'ultimo tratto (lastmile.js); non le ondate
  // (ruolo 31: a 400 px sono arrivate), ne' sulla strada o in colonna, ne' in
  // mischia (inseguendo un alleato: come per gli alleati, units.js)
  if (i.role !== 31 && !(i.road && !i.warwork) && !i.pace && i.warwork !== 1 && i.warwork !== 2) {
    const r = lmStep(w, p, i, i.dirox, i.diroy);
    if (r) { if (r === "moved") yieldClear(i); return; }
  }
  if (i.warwork === 1 && !i.firework && i.meleeGo && i.dirox === i.meleeGo[0] && i.diroy === i.meleeGo[1]
      && pointDistance(i.x, i.y, i.dirox, i.diroy) <= 400 && !w.placeFree(i, i.x, i.y) && w.placeFreeExcept(i, i.x, i.y, "enemy_unit")) {
    yieldClear(i);
    if (!stepOver(w, i, i.dirox, i.diroy, "enemy_unit")) { i.step = 0; i.alarm.set(0, i.alarm.get(0) + 1); }
    return;
  }
  // [§9.57] sulla strada del livello 4 (i.road, levels.js) sempre col campo,
  // se non insegue un alleato
  if (((pointDistance(i.x, i.y, i.dirox, i.diroy) > 400 || (i.road && !i.warwork)) && i.role === 31) || !w.placeFree(i, i.x, i.y)) {
    const otro = w.instancePlace(i, i.x, i.y, "enemy_unit");
    if (otro) {
      // [§9.116] passa chi ha l'ordo piu' alto, l'altro aspetta fermo
      // (pathing.js mayYieldTo: spareggio, niente attese a vicenda, in
      // marcia al piu' YIELD_MAX passi)
      if (!mayYieldTo(w, i, otro)) pushThrough(w, p, i);
      else yieldStep(w, i, otro);
    } else { yieldClear(i); pushThrough(w, p, i); }
  } else if (i.firework !== 1 && !p.clearSolid(i.x, i.y, i.dirox, i.diroy)) {
    chaseField(w, p, i); // §9.82 (non chi va a dare fuoco: il suo posto e' sull'orbita attorno all'edificio, meleeSpot)
  } else {
    mpPotentialStep(w, i, i.dirox, i.diroy, i.autospeed);
    // [§7.7, segnalazione dell'autore] nell'originale il primo attaccante
    // dell'ondata arrivato a 400 px fermava tutti gli altri (ruolo 32,
    // fermi), anche quelli ancora lontani, che poi ripartivano verso il
    // bersaglio senza flow field (dritti, contro gli ostacoli). Qui ognuno
    // passa al ruolo 32 quando arriva lui.
    if (i.role === 31) { i.role = 32; i.action = 0; }
  }
}

// [§9.76, regia del livello 5] La ritirata: verso un punto (i.retreat), col
// flow field dei nemici (passa dalle loro porte), senza combattere ne'
// inseguire, anche se colpiti; arrivati a RETREAT_ARRIVE px restano li'
// (difendono come gli altri nemici fermi; quelli della regia economica
// tornano in attesa delle ondate). Il campo si passa (ff) per
// calcolarne uno solo per tutto il gruppo.
const RETREAT_ARRIVE = 120;
export function retreatTo(w, p, i, x, y, ff = null) {
  i.retreat = [x, y];
  i.flow_field = ff || p.flowField(p.goalField(x, y, true));
  if (i.action !== 1) i.alarm.set(0, irandomRange(10, 14));
  Object.assign(i, { role: 31, action: 1, warwork: 0, firework: 0, targetid: null, swing: 0, dirox: x, diroy: y,
                     road: null, repos: 0, defending: 0 });
}
function retreatStep(i, w, p) {
  if (!i.retreat) return false;
  const [x, y] = i.retreat;
  if (dhypot(i.x - x, i.y - y) < RETREAT_ARRIVE) {
    // i soldati della regia economica tornano in attesa (ruolo 30)
    Object.assign(i, { retreat: null, action: 0, role: i.eco === 1 ? 30 : 0, speed: 0, defender: 1 });
    return false;
  }
  if (i.action !== 1) i.alarm.set(0, irandomRange(10, 14));
  i.action = 1; i.warwork = 0; i.dirox = x; i.diroy = y;
  moveFlowField(w, p, i);
  return true;
}

// Alarm_2, "botte" [C]
// [§9.28, richiesta dell'autore] Come per gli alleati (units.js, swingOn):
// l'originale, se l'alleato piu' vicino era oltre i 10 px, interrompeva il
// colpo a ogni fase, senza danno; ora un colpo cominciato a contatto arriva
// fino in fondo e colpisce il suo bersaglio anche se si e' allontanato.
function enemyStrike(i, w, T) {
  const io_x = i.x, io_y = i.y;
  const near = nearestFoe(w, i);
  if ((!near || w.distanceToInstance(i, near) > 10) && !swingOn(i)) { i.action = 0; i.warwork = 0; i.speed = 0; }
  if (i.action !== 2) { i.swing = 0; return; }
  if (i.step === 0) { i.step = 1; i.alarm.set(2, 13); return; }
  if (i.step === 1) { i.step = 2; i.alarm.set(2, 13); return; }
  if (i.step !== 2) return;
  i.step = 0;
  i.alarm.set(2, 13);
  const v = swingVictim(w, i, nearestFoe(w, i, i.x + 30 * dcos(degtorad(i.direction)), i.y - 30 * dsin(degtorad(i.direction))));
  if (!v) return;
  v.hit = 1;
  v.alarm.set(5, 47);
  const dmg = T.damage[v.slife];
  if (dmg !== undefined) v.life -= dmg;
  bloodHit(w, v, pointDirection(io_x, io_y, v.x, v.y)); // §9.117
  audio.play("spada", v.x, v.y); // §9.139: il colpo (il bersaglio e' un'unita' del giocatore, visibile)
  const away = () => {
    const d = pointDirection(io_x, io_y, v.x, v.y);
    return [v.x + lengthdirX(200, d), v.y + lengthdirY(200, d)];
  };
  if ((v.slife === 125 || v.slife === 100) && v.action === 0) {
    const [sx, sy] = away();
    v.action = 1; v.warwork = 4;
    if (T.fleeStep0) v.step = 0;
    if (v.alarm.get(0) < 0) v.alarm.set(0, 12);
    v.dirox = sx; v.diroy = sy;
  }
  if (v.slife === 50) {
    const [sx, sy] = away();
    v.alarm.set(10, 10);
    v.flaggox = sx; v.flaggoy = sy;
  }
}

// [§9.116, come gli alleati, units.js unstack (§9.71)] A contatto con
// l'alleato ma sovrapposto a un compagno che sta gia' colpendo li': non si
// comincia a colpire (ne' si continua, fra un colpo e l'altro, se dei due
// si ha l'ordo piu' basso), si va a un posto libero attorno all'alleato
// (enemyMove, sopra i compagni). Dopo UNSTACK_MAX passi cosi' (nessun
// posto) si colpisce comunque. Prima i nemici combattevano uno sopra
// l'altro.
const UNSTACK_MAX = 30;
const SIEGE_E = new Set(["enemy_ariete", "enemy_catapulta"]);
function enemyUnstack(w, i, t) {
  if (i.action === 2 && i.step !== 0) return false; // colpo in corso: lo finisce
  const o = w.instancePlace(i, i.x, i.y, "enemy_unit");
  const give = o && !SIEGE_E.has(o.object) && o.action === 2
    && (i.action !== 2 || (i.ordo ?? 0) < (o.ordo ?? 0) || ((i.ordo ?? 0) === (o.ordo ?? 0) && i.id < o.id));
  if (!give) { i.unstackN = 0; return false; }
  i.unstackN = (i.unstackN || 0) + 1;
  if (i.unstackN > UNSTACK_MAX) return false;
  const s = meleeSpot(w, i, t, "ally_unit", MELEE_UNSTACK);
  if (!s || !i.meleeSpot) return false; // nessun posto libero: colpisce da qui
  if (i.action !== 1) i.alarm.set(0, 12);
  i.action = 1; i.warwork = 1; i.swing = 0; i.speed = 0;
  [i.dirox, i.diroy] = s;
  return true;
}

// [§9.132, richiesta dell'autore] Non resta nessuna unita' del giocatore:
// chi la inseguiva, la colpiva o andava a un posto da cui tirarle si ferma
// dov'e', in attesa di nuovi ordini (la regia, economy.js, o gli edifici da
// incendiare). Prima restava in cammino verso l'ultimo posto dell'inseguito
// e, se li' non si arrivava, scattava avanti e indietro sul posto.
function noTargetLeft(i) {
  if (i.firework || i.action === 6 || i.retreat || i.presidiowork === 1) return;
  if (i.warwork !== 1 && i.warwork !== 2 && i.action !== 2 && i.repos !== 1) return;
  Object.assign(i, { action: 0, warwork: 0, speed: 0, step: 0, swing: 0, repos: 0, meleeGo: null, dirox: i.x, diroy: i.y });
}

// Step, "attacco" [C]
const NO_SLOT = 30; // §9.71: passi senza un posto libero attorno al bersaglio prima di fermarsi
function enemyAttack(i, w, T) {
  if (!w.exists("ally_unit") || !nearestFoe(w, i)) { noTargetLeft(i); return null; } // §9.132, §9.178
  const k = iso(i.direction), night = w.g.night;
  const nearest = () => nearestFoe(w, i);
  const n0 = nearest();
  if (w.distanceToInstance(i, n0) < (T.attackIso ? 10 * k : 10) && enemyUnstack(w, i, n0)) return "exit"; // §9.116
  if (w.distanceToInstance(i, n0) < (T.attackIso ? 10 * k : 10)) {
    if (i.warwork === 2 && i.alarm.get(2) < 1) {
      if (T.charge) i.chargespeed = 0;
      i.targetx = n0.x; i.targety = n0.y;
      i.direction = pointDirection(i.x, i.y, i.targetx, i.targety);
    }
    if (i.warwork !== 2 && i.alarm.get(2) < 1) {
      if (T.charge) i.chargespeed = 0;
      i.action = 2; i.warwork = 2; i.alarm.set(2, 13);
    }
    if (i.action === 2 && i.warwork === 2) { i.swing = 1; i.swingT = n0; } // §9.28
    return "exit";
  }
  if (swingOn(i)) return "exit"; // §9.28: colpo impegnato, girato verso il bersaglio
  // (nessun alleato e warwork 2: non puo' succedere qui, c'e' almeno un ally_unit)
  const chase = (range) => {
    let n = nearest();
    const lim = range * (1 - 0.5 * night) * k;
    if (!(w.distanceToInstance(i, n) < lim)) return false;
    // [§9.148] lo stealth (livello 7): la vista davanti, la nebbia, l'allarme
    if (stealthOn(w)) {
      if (i.messenger) return true; // corre alla torre
      if (!sees(w, i, n, lim)) return false;
      spotted(w, n); // §9.371
      i.alertUntil = w._stepNo + ST.alert; i.alertX = n.x; i.alertY = n.y; i.searching = 0;
      if (messengerFor(w, i)) return true; // solo: corre alla torre, non insegue
    }
    // [§9.71, richiesta dell'autore] fermo ad aspettare: riprova dopo
    // WAIT_RETRY passi. Il piu' vicino non si raggiunge (oltre un fiume,
    // dietro le mura): un altro che si raggiunge, o fermo
    if (waiting(w, i) && (i.action === 0 || i.warwork !== 1)) return true;
    if (!canReach(w, i, n)) {
      n = nearestReachable(w, i, "ally_unit", lim, seenFoe(w, i));
      if (!n) {
        if (i.warwork === 1) waitHere(w, w.path, i);
        else i.waitUntil = w._stepNo + WAIT_RETRY;
        return true;
      }
    }
    // precedenza di GML: warwork=0 || (warwork=1 && alarm[2]<1)
    if (i.warwork === 0 || (i.warwork === 1 && i.alarm.get(2) < 1)) {
      if (i.action !== 1) i.alarm.set(0, T.chaseAlarm);
      i.action = 1; i.warwork = 1;
      // [§7.7] un posto libero attorno al bersaglio (melee.js)
      [i.dirox, i.diroy] = meleeSpot(w, i, n, "ally_unit");
      // [§9.71] nessun posto libero attorno (si spingeva verso il suo
      // centro, contro chi combatte gia') o nessun progresso da un secondo
      // (girava in tondo dietro gli altri): fermo, si riprova
      if (!i.meleeSpot) {
        i.noSlotN = (i.noSlotN || 0) + 1;
        i.dirox = i.x; i.diroy = i.y;
        if (i.noSlotN >= NO_SLOT) { i.noSlotN = 0; waitHere(w, w.path, i); }
      } else {
        i.noSlotN = 0;
        if (chaseStuck(w, i, n)) waitHere(w, w.path, i, stuckWait(i));
      }
    }
    return true;
  };
  chase(400 * fogSight(w, i)); // §9.80
  if (i.action === 0 && i.warwork === 1) i.warwork = 0;
  return null;
}

// Step "voglio dare fuoco alle case" e "mandare a fuoco" [C]: un nemico
// fermo entro 400 px (meno di notte) da un edificio di legno, senza civili
// entro 400 px, ci va e a 200 px gli lancia frecce incendiarie (Alarm_4).
// [§9.29] Il monastero del livello 3 e' un complesso (complex.js): ci si
// avvicina al punto piu' vicino di uno qualunque dei suoi pezzi (prima a un
// posto attorno al corpo, spesso nel cortile chiuso, e ci si fermava
// contro il muro del cortile) e si tira da 70 px da uno qualunque.
function enemyFireHouses(i, w) {
  const cx = complexOf(i.targetid);
  // [Richiesta dell'autore, come §7.7] verso un posto libero attorno
  // all'edificio (melee.js), non tutti verso il suo centro
  if (i.firework === 1 && i.warwork !== 2 && i.targetid && i.targetid.alive && i.action === 1) {
    if (cx) { [i.dirox, i.diroy] = complexPoint(w, i.x, i.y, cx); i.meleeGo = [i.dirox, i.diroy]; }
    else [i.dirox, i.diroy] = meleeSpot(w, i, i.targetid, null, FIRE);
    makeWay(w, w.path, i, "enemy_unit"); // §9.31
  }
  if (i.firework === 1 && i.warwork !== 2 && i.targetid
      && (pointDistance(i.x, i.y, i.targetid.x, i.targetid.y) < 200 || w.distanceToInstance(i, i.targetid) < 70
          || (cx && complexNear(w, i, cx, 70)))) {
    i.firework = 0;
    i.direction = pointDirection(i.x, i.y, i.targetid.x, i.targetid.y);
    i.step = 0;
    i.alarm.set(4, 13);
    i.action = 6;
  }
  if (i.action !== 0 || i.firework !== 0 || !w.exists("ally_wooden")) return;
  const house = w.nearest(i.x, i.y, "ally_wooden");
  const hc = complexOf(house); // §9.29: la distanza dal pezzo piu' vicino
  const hd = hc ? Math.min(w.distanceToInstance(i, house), complexPoint(w, i.x, i.y, hc)[2]) : w.distanceToInstance(i, house);
  if (!(hd < 400 * (1 - 0.5 * w.g.night))) return;
  const start = () => {
    i.firework = 1; i.warwork = 0; i.action = 1; i.alarm.set(0, 15);
    i.targetid = w.nearest(i.x, i.y, "ally_wooden");
    i.dirox = i.targetid.x; i.diroy = i.targetid.y;
  };
  if (w.exists("ally_omino") && w.distanceToObject(i, "ally_omino") > 400 && i.warwork !== 2) start();
  if (!w.exists("ally_omino") && i.warwork !== 2) start();
}

export function enemyMelee(name, p) {
  const T = MELEE[name];
  const visibility = (i, w) => {
    const g = w.g, n = sightK(w); // §9.88: 1 - night, anche nel crepuscolo
    const near = (obj, r) => seenNear(w, i, obj, r + r * n, 2.01 * r); // §6.3 N3: stesso risultato di distance_to_object(instance_nearest) < r + r*n
    i.visible = near("ally_unit", 150) || near("ally_build", 200) || (T.palo && near("palo_1", 200)) || i.hit === 1
      || near("castello", 500) || near("torre", 500) || w.room === "menu" || g.fogville === 0;
  };
  return {
    create(i, w) {
      if (T.spawnFree) freeSpawnEnemy(i, w);
      const g = w.g;
      Object.assign(i, { action: 0, idling: 1, step: 0, phase: 1, hov: 0, hover: 0, warwork: 0, dc: 0, autospeed: 0,
                         firework: 0, defender: 0, targetid: null, chargespeed: 0, hit: 0, selected: 0, role: 0,
                         targetx: 0, targety: 0, foodx: 0, foody: 0, dirox: 0, diroy: 0 });
      // global.dialogoenemy1 [C]: il guerriero lo rimette a 0, il picchiere a
      // 0 nel livello 1 e a 2 altrove (il dialogo e' solo del livello 1)
      if (name === "enemy_warrior") g.dialogoenemy1 = 0;
      if (name === "enemy_picchiere") g.dialogoenemy1 = w.room === "lvl01" ? 0 : 2;
      g.order++;
      i.ordo = g.order * T.rank;
      i.life = T.life;
      i.slife = T.life;
      // nessun flow field proprio (§3.10 n.37)
      i.flow_field = null;
      // enemy_warrior, "azioni iniziali" [C]: nel menu marcia sul centro
      if (T.menuMarch && w.room === "menu") {
        const a = w.nearest(i.x, i.y, "ally");
        const c = w.nearest(i.x, i.y, "centro");
        if (distTo(w, i, a) > 800 && c) { i.action = 1; i.dirox = c.x; i.diroy = c.y; i.alarm.set(0, 15); }
      }
    },
    alarm0(i) {
      if (i.step === 0 && i.action === 1) { i.step = 1; i.alarm.set(0, 10); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(0, 10); return; }
      if (i.step === 2 && i.action === 1) { i.step = 3; i.alarm.set(0, 10); return; }
      if (i.step === 3) { i.step = 0; i.alarm.set(0, 10); }
    },
    alarm1(i) { i.dc = 0; },
    alarm2(i, w) { enemyStrike(i, w, T); },
    // Alarm_3 [C] ("animazione fuoco?"): nessuno lo arma; tre passi e
    // l'istanza sparisce
    alarm3(i, w) {
      if (i.step === 0) { i.step = 1; i.alarm.set(3, 20); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(3, 20); return; }
      if (i.step === 2) { i.step = 0; w.destroy(i); }
    },
    // Alarm_4, frecce incendiarie (action 6): il fire_bullet arriva col
    // fuoco (4d); fino ad allora il nemico ci prova ma non lancia nulla
    alarm4(i, w) {
      if (i.action !== 6) return;
      if (i.step === 0) { i.step = 1; i.alarm.set(4, 13); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(4, 13); return; }
      if (i.step !== 2) return;
      if (i.targetid && i.targetid.alive) {
        i.step = 0;
        i.alarm.set(4, 38);
        if (w.behaviours.fire_bullet) {
          const b = w.create("fire_bullet", i.x, i.y - 67);
          b.direction = pointDirection(b.x, b.y, i.targetid.x, i.targetid.y);
          b.speed = 8;
        }
      } else { i.action = 0; i.targetid = null; i.firework = 0; }
    },
    alarm5(i) { i.hit = 0; },
    stepBegin(i, w) { if (w.number("torre_placer") > 0) w.g.sele = 1; },
    step(i, w) {
      const g = w.g;
      // smetti di dare fuoco a una casa crollata
      if (T.fire && !(i.targetid && i.targetid.alive) && (i.action === 6 || i.firework !== 0)) {
        i.targetid = null; i.step = 0; i.firework = 0; i.action = 0;
      }
      visibility(i, w);
      // morte
      const diro = i.direction;
      if (i.life <= 0) {
        const corpse = w.create(T.corpse, i.x, i.y);
        if (i.hover === 1) { i.hover = 0; g.enemyhover = 0; }
        w.destroy(i);
        corpse.direction = diro;
        return;
      }
      i.autospeed = 4 * iso(i.direction) * marchPace(i); // §9.101
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      if (retreatStep(i, w, p)) { ANIM[name](i, w); return; } // §9.76
      if (i.action === 1 && i.x === i.dirox && i.y === i.diroy) { i.action = 0; i.speed = 0; }
      enemyMove(i, w, p);
      ANIM[name](i, w);
      // destinazione occupata ([§7.7] tranne il posto attorno al bersaglio,
      // gia' scelto libero: spostarlo a caso faceva tremare i nemici).
      // [§9.96] Ne' il posto in cui si sono fatti da parte per chi va a dare
      // fuoco (pathing.js stepAside) o vicino al bersaglio (goNear): scelto
      // libero e raggiunto passando sopra i compagni, come gli alleati
      // (onFormationSlot, ranged.js). Spostato di +-20/30 px a ogni passo in
      // cui un compagno ci passava sopra, faceva una passeggiata a caso: un
      // cavaliere che si scansava di 80 px finiva a 200-360 (fireorder.mjs,
      // un seme su sei)
      const onSpot = ((i.warwork === 1 || i.firework === 1) && i.meleeGo && i.dirox === i.meleeGo[0] && i.diroy === i.meleeGo[1])
        || onFormationSlot(i);
      if (onSpot) slotBlocked(i, w);
      else if (T.place === "back50") {
        if (i.action === 1 && !w.placeEmpty(i, i.dirox, i.diroy)) {
          destinationBack(i, 50); // §9.20
        }
      } else {
        if (i.action === 1 && !w.placeEmpty(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-20, 20); i.diroy += irandomRange(-20, 20); }
        if (i.action === 1 && !w.placeFree(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-30, 30); i.diroy += irandomRange(-30, 30); }
      }
      if (w.number("torre_placer") > 0) g.sele = 1;
      if (T.fire && !i.noFire) enemyFireHouses(i, w); // §9.101: pattuglie e colonna del livello 6 no
      if (name === "enemy_picchiere") {
        // "hint attaccare" [C]: il puntatore entro 60 px, con soldati selezionati
        hintOnce(w, "hint_attack", "attackhint", i.x, i.y,
                 pointDistance(i.x, i.y, w.mouse.x, w.mouse.y) < 60 && g.milsel > 0);
        // "dialogo livello 1" [C]: un guerriero alleato entro 300 px, se non
        // c'e' un altro dialogo aperto (§3.19 n.69)
        if (w.exists("ally_unit") && g.dialogoenemy1 === 0 && w.room === "lvl01" && !dialogOpen(w)) {
          const war = w.nearest(i.x, i.y, "ally_warrior");
          if (war && w.distanceToInstance(i, war) < 300) { w.create("dialogo_1_4", i.x, i.y); g.dialogoenemy1 = 1; }
        }
      }
      enemyAttack(i, w, T);
    },
    // Mouse_LeftReleased [C]: un nemico si puo' selezionare (per vederne la
    // vita). [Correzione decisa dall'autore, §3.10 n.38] nel picchiere, nel
    // cavaliere, nell'arciere e nell'assedio il doppio clic selezionava TUTTI
    // i civili, senza contarli in global.sel: tolto.
    leftReleased(i, w) {
      if (w.g.sele > -1) {
        i.selected = 1;
        if (i.action === 1 && i.dc === 0) { i.dc = 1; i.alarm.set(1, 20); }
      }
      if (w.g.sele === -1 && i.selected === 1) i.selected = 0;
    },
    // Mouse_RightReleased [C]: guerrieri, cavalieri e picchieri selezionati
    // lo prendono come bersaglio (il loro GlobalRightReleased viene dopo)
    // [Segnalazione dell'autore, §9.39] anche chi sta camminando (warwork 4):
    // l'originale lo escludeva, il GlobalRightReleased gli dava comunque
    // warwork 1 e, senza bersaglio, l'attacco cercava il nemico piu' vicino
    // e oltre comp (700 px, meno in verticale) si fermava subito: un gruppo
    // in marcia mandato contro un nemico lontano restava fermo, partivano
    // solo gli arcieri. Chi sta colpendo (warwork 2) continua come prima.
    rightReleased(i, w) {
      for (const n of ["ally_warrior", "ally_cavaliere", "ally_picchiere"]) {
        for (const u of w.all(n)) {
          if (u.selected === 1 && (u.warwork === 0 || u.warwork === 1 || u.warwork === 4)) {
            u.target_eu = i; u.warwork = 1; u.dirox = i.x; u.diroy = i.y;
          }
        }
      }
    },
    mouseEnter(i, w) { i.hover = 1; w.g.enemyhover = 1; },
    mouseLeave(i, w) { i.hover = 0; w.g.enemyhover = 0; },
    // enemy (parent) Mouse_GlobalLeftPressed e KeyPress_Escape [C]
    globalLeftPressed(i, w) { if (w.g.sele === 0 && i.selected === 1) i.selected = 0; },
    keyPress27(i, w) { if (w.g.sele === 0 && i.selected === 1) i.selected = 0; },
    drawEnd(i, w, d) {
      if (i.selected === 1 || i.hover === 1) {
        d.lifeBar(i.x - 25, i.y - 82, i.life / i.slife, C.blue);
        unitRing(d, i); // §9.79
        if (i.action === 1) d.sprite("director_blue", 0, i.dirox, i.diroy);
        d.sprite("director_blue", 0, i.foodx, i.foody);
      }
      if (i.hit === 1 && w.room !== "menu") {
        d.lifeBar(i.x - 25, i.y - 82, i.life / i.slife, C.blue);
      }
    },
    drawGUI(i, w, d) {
      if (i.selected !== 1 || w.g.sel >= 2) return;
      d.setAlpha(0.69);
      d.roundrectColourExt(260, 20, 390, 150, 60, 60, C.white, C.white, false);
      d.setFont("GUI_1");
      d.setColour(C.black);
      d.setAlpha(0.75);
      d.setValign("middle");
      d.setHalign("center");
      d.text(325, 120, i.life + " / " + i.slife);
      d.setAlpha(1);
      d.sprite(T.icon, 0, 325, 70);
    },
    collisions: { arciere_bullet: fleeArrow },
  };
}

// Collision_arciere_bullet [C]: un nemico fermo colpito da una freccia
// (solo quelle degli arcieri, non delle torri) scappa di 200 px.
function fleeArrow(i, w, other) {
  if (i.warwork !== 0) return;
  const d = pointDirection(other.x, other.y, i.x, i.y);
  if (i.action !== 1) i.alarm.set(0, 13);
  i.action = 1;
  i.dirox = i.x + lengthdirX(200, d);
  i.diroy = i.y + lengthdirY(200, d);
}

// ---------------------------------------------------------- arciere nemico

// enemy_arciere [C]: tira entro 400 px (dimezzati di notte), si avvicina
// entro 600 (ferma se gia' in cammino, come nell'originale). Vita 55,
// rango 2. Alt lo deseleziona sempre.
export function enemyArcher(p) {
  const base = enemyMelee("enemy_warrior", p); // visibilita' e disegno in comune
  const name = "enemy_arciere";
  const visibility = (i, w) => {
    const g = w.g, n = sightK(w); // §9.88: 1 - night, anche nel crepuscolo
    const near = (obj, r) => seenNear(w, i, obj, r + r * n, 2.01 * r); // §6.3 N3: stesso risultato di distance_to_object(instance_nearest) < r + r*n
    i.visible = near("ally_unit", 150) || near("ally_build", 200) || i.hit === 1 || near("castello", 500)
      || near("torre", 500) || w.room === "menu" || g.fogville === 0;
  };
  // §6.4: a tiro ma nessuno in linea (ranged.js). In marcia verso un punto
  // di tiro (repos, con warwork 1: con 4 scr_difendi lo riassegnerebbe) si
  // continua; arrivato si aspetta e si riprova; il guinzaglio (anchorX/Y) si
  // scioglie quando nessun alleato e' piu' a portata d'inseguimento.
  const reposition = (i, w, t, range) => {
    if (i.repos === 1) {
      if (i.action === 1 && pointDistance(i.x, i.y, i.dirox, i.diroy) >= 12) return;
      i.repos = 0; i.action = 0; i.warwork = 0; i.speed = 0;
      i.reposAt = w._stepNo + REPOS_WAIT;
      return;
    }
    if ((i.reposAt || 0) > w._stepNo) return;
    const spot = firingSpot(w, p, i, t, range);
    if (!spot) { i.reposAt = w._stepNo + REPOS_WAIT; return; }
    if (i.action !== 1) i.alarm.set(0, 15);
    i.action = 1; i.warwork = 1; i.repos = 1; i.dirox = spot[0]; i.diroy = spot[1];
  };
  const attack = (i, w) => {
    if (!w.exists("ally_unit") || !nearestFoe(w, i)) { noTargetLeft(i); return; } // §9.132, §9.178
    const k = iso(i.direction), night = w.g.night;
    const n0 = nearestFoe(w, i);
    const fs = fogSight(w, i); // §9.80
    const range = 400 * (1 - 0.5 * night) * k * fs;
    if (stealthOn(w) && i.messenger) return; // §9.148: corre alla torre
    const seen = !stealthOn(w) || sees(w, i, n0, range); // §9.148
    if (seen && stealthOn(w)) {
      spotted(w, n0); // §9.371
      i.alertUntil = w._stepNo + ST.alert; i.alertX = n0.x; i.alertY = n0.y;
      if (messengerFor(w, i)) return; // solo: corre alla torre, non tira
    }
    if (w.distanceToInstance(i, n0) < range && seen) {
      // §6.4: l'alleato piu' vicino a tiro con la linea libera
      const s = shootable(w, i, "ally_unit", (o) => w.distanceToInstance(i, o) < range && seenFoe(w, i)(o));
      if (!s) {
        if (i.warwork === 2) { i.action = 0; i.warwork = 0; i.step = 0; i.speed = 0; }
        reposition(i, w, n0, 0.9 * range);
        return;
      }
      i.shot = s;
      if (i.warwork === 2) {
        i.targetx = s.x; i.targety = s.y;
        i.direction = pointDirection(i.x, i.y, i.targetx, i.targety);
      }
      if (i.warwork !== 2 && i.warwork !== 4) { i.action = 2; i.warwork = 2; i.alarm.set(2, 13); i.repos = 0; }
      return;
    }
    if (i.repos === 1) { i.repos = 0; if (i.action === 1) { i.action = 0; i.warwork = 0; i.speed = 0; } }
    if (w.distanceToInstance(i, n0) > 720 * (1 - 0.5 * night)) { i.anchorX = null; i.anchorY = null; }
    const chase = (needStill) => {
      const n = nearestFoe(w, i);
      if (!(w.distanceToInstance(i, n) < 600 * (1 - 0.5 * night) * k * fs && (!needStill || i.action !== 1))) return;
      if (stealthOn(w) && !sees(w, i, n, 600 * (1 - 0.5 * night) * k * fs)) return; // §9.148
      if (stealthOn(w)) spotted(w, n); // §9.371
      if (i.warwork === 0 || i.warwork === 1) {
        if (i.action !== 1) i.alarm.set(0, 15);
        i.action = 1; i.warwork = 1; i.dirox = n.x; i.diroy = n.y;
      }
    };
    // [C] con le nuvole nella room si insegue anche gia' in cammino
    chase(!w.exists("fog01"));
    if (i.action === 0 && i.warwork === 1) i.warwork = 0;
  };
  return {
    ...base,
    create(i, w) {
      const g = w.g;
      Object.assign(i, { action: 0, idling: 1, step: 0, phase: 1, hov: 0, hover: 0, warwork: 0, dc: 0, autospeed: 0,
                         firework: 0, defender: 0, targetid: null, hit: 0, selected: 0, role: 0,
                         targetx: 0, targety: 0, foodx: 0, foody: 0, dirox: 0, diroy: 0 });
      g.order++;
      i.ordo = g.order * 2;
      i.life = 55;
      i.slife = 55;
      i.flow_field = null;
    },
    alarm4: undefined,
    // Alarm_2 [C]: fuori tiro (400 px fissi) smette; tre fasi (13, 30, 13),
    // poi la freccia a 20 px per passo
    alarm2(i, w) {
      const n = nearestFoe(w, i);
      if (!n || w.distanceToInstance(i, n) > 400) { i.action = 0; i.warwork = 0; i.speed = 0; }
      if (i.action !== 2) return;
      if (i.step === 0) { i.step = 1; i.alarm.set(2, 13); return; }
      if (i.step === 1) { i.step = 2; i.alarm.set(2, 30); return; }
      if (i.step !== 2) return;
      i.step = 0;
      i.alarm.set(2, 13);
      // §6.4: al bersaglio scelto se e' ancora in linea, se no niente tiro
      const a = i.shot && i.shot.alive ? i.shot : null;
      if (!a || !w.shotClear(i.x, i.y, a.x, a.y)) { i.action = 0; i.warwork = 0; i.step = 0; return; }
      const b = w.create("b_arciere_bullet", i.x, i.y - 40);
      aimArrow(b, a);
      b.speed = 20;
    },
    step(i, w) {
      const g = w.g;
      visibility(i, w);
      const diro = i.direction;
      if (i.life <= 0) {
        const corpse = w.create("enemy_arciere_corpse", i.x, i.y);
        if (i.hover === 1) { i.hover = 0; g.enemyhover = 0; }
        w.destroy(i);
        corpse.direction = diro;
        return;
      }
      i.autospeed = 4 * iso(i.direction) * marchPace(i); // §9.101
      i.depth = -i.y;
      i.phase = phaseOf(i.direction);
      if (retreatStep(i, w, p)) { ANIM[name](i, w); return; } // §9.76
      // §9.80: verso il presidio di una torre o di una fortezza (enemygarrison.js)
      if (garrisonWalk(i, w, () => enemyMove(i, w, p))) { if (i.alive) ANIM[name](i, w); return; }
      if (i.action === 1 && i.x === i.dirox && i.y === i.diroy) { i.action = 0; i.speed = 0; }
      enemyMove(i, w, p);
      ANIM[name](i, w);
      if (onFormationSlot(i)) slotBlocked(i, w); // §9.96, come gli altri nemici
      else {
        if (i.action === 1 && !w.placeEmpty(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-20, 20); i.diroy += irandomRange(-20, 20); }
        if (i.action === 1 && !w.placeFree(i, i.dirox, i.diroy)) { i.dirox += irandomRange(-30, 30); i.diroy += irandomRange(-30, 30); }
      }
      if (w.number("torre_placer") > 0) g.sele = 1;
      attack(i, w);
    },
    // Draw_End come gli altri, ma alla fine rimette il colore bianco [C]
    drawEnd(i, w, d) { base.drawEnd(i, w, d); d.setColour(C.white); },
    leftReleased(i, w) {
      if (w.g.sele > -1) {
        i.selected = 1;
        if (i.action === 1 && i.dc === 0) { i.dc = 1; i.alarm.set(1, 20); }
      }
      if (w.g.sele === -1) i.selected = 0;
    },
    drawGUI(i, w, d) {
      if (i.selected !== 1 || w.g.sel >= 2) return;
      d.setAlpha(0.69);
      d.roundrectColourExt(260, 20, 390, 150, 60, 60, C.white, C.white, false);
      d.setFont("GUI_1");
      d.setColour(C.black);
      d.setAlpha(0.75);
      d.setValign("middle");
      d.setHalign("center");
      d.text(325, 120, i.life + " / " + i.slife);
      d.setAlpha(1);
      d.sprite("ico_arciere", 0, 325, 70);
    },
  };
}

// [§9.116, segnalazione dell'autore, regola per tutti i livelli] "Attaccavo
// un magazzino nemico e il soldato nemico li' vicino non faceva niente".
// I soldati fermi reagivano solo a un alleato entro 400 px da loro
// (enemyAttack, meno di notte), e la difesa della regia (economy.js, §9.50)
// muove solo i suoi soldati in attesa: un soldato della mappa a 500 px
// guardava bruciare l'edificio. Ora ogni DEFEND_EVERY passi, per ogni
// edificio nemico che ha perso vita dal controllo prima: l'unita' del
// giocatore piu' vicina a lui entro DEFEND_ATT px e' l'attaccante, e i
// soldati nemici fermi e liberi entro DEFEND_R px dall'edificio gli vanno
// contro (poi, vicini, l'inseguimento di sempre). Non i lavoratori, le
// macchine d'assedio, chi si ritira, chi marcia sulla strada o in colonna,
// chi va al presidio.
const DEFEND_EVERY = 10, DEFEND_ATT = 800, DEFEND_R = 900;
const NO_DEFEND = new Set(["enemy_omino", "enemy_ariete", "enemy_catapulta"]);
const canDefend = (e) => e.alive && !NO_DEFEND.has(e.object) && e.action === 0 && !e.warwork && !e.firework
  && !e.retreat && !e.road && !e.pace && e.presidiowork !== 1;
export function defendBuildings(w) {
  if (w.room === "menu" || w._stepNo % DEFEND_EVERY !== 3) return;
  let idle = null;
  for (const b of w.all("enemy_build")) {
    const was = b.defLife;
    b.defLife = b.life;
    if (was === undefined || !(b.life < was)) continue;
    const a = nearestFoe(w, b); // §9.178: non le macchine che di notte non si vedono
    if (!a || w.distanceToInstance(a, b) > DEFEND_ATT) continue;
    idle = idle || [...w.all("enemy_unit")].filter(canDefend);
    for (const e of idle) {
      if (!e.alive || e.action !== 0 || dhypot(e.x - b.x, e.y - b.y) > DEFEND_R) continue;
      e.action = 1; e.warwork = 1; e.dirox = a.x; e.diroy = a.y;
      if (e.alarm.get(0) < 1) e.alarm.set(0, irandomRange(12, 15));
    }
  }
}
