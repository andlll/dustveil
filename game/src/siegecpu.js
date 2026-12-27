// [STUDIO.md §9.376, richiesta dell'autore: "facciamo in modo che le usi"]
// Le macchine d'assedio della CPU nella schermaglia. Prima non ne faceva:
// arieti e catapulte blu c'erano solo nella campagna, messi dalle regie dei
// livelli, e contro un giocatore chiuso dentro le mura le ondate restavano
// fuori.
//
// Le regole sono quelle del giocatore: si fanno nel castello, una alla
// volta, con lo stesso costo (legno e oro) e lo stesso tempo, e valgono 3 di
// popolazione. Quante insieme lo dice la difficolta' (skirmish.js, siege).
// Partono con le ondate, prima dei soldati (vanno a meta' della velocita'),
// di quanto serve per arrivare insieme. Il bersaglio lo sceglie la regia
// (ramTarget, siege.js forcedTarget): l'edificio vero piu' vicino a cui una
// macchina arriva; se le mura chiudono ogni passaggio largo, il pezzo di
// mura piu' vicino, e aperta la breccia di nuovo gli edifici.
//
// Dove una macchina non arriva da nessuna parte (una mappa dell'editor con
// l'acqua in mezzo e senza ponti) la CPU non ne fa. Sui ponti ci passano
// (§9.377, pathing.js deckArea).
import { GRID } from "./pathing.js";
import { PRODUCERS } from "./production.js";
import { freeSpawnEnemy } from "./enemies.js";
import { dhypot } from "./dmath.js";

export const SIEGE_CPU = new Set(["enemy_ariete", "enemy_catapulta"]);
const U = PRODUCERS.castello.units;
const COST = { enemy_ariete: U[1].cost, enemy_catapulta: U[2].cost };
const TIME = PRODUCERS.castello.period * 100; // passi, come il castello del giocatore
const POP = 3;
const CHECK = 60;          // ogni quanti passi una macchina riguarda il suo bersaglio
const STILL = 10;          // controlli di fila senza muoversi ne' colpire: un altro bersaglio
const WAIT_SHUT = 5 * 3600; // col giocatore chiuso l'ondata aspetta una macchina, al piu' tanto
const LEAD_MAX = 3600;

// [§9.375] Le mura (nuove e vecchie): non sono un bersaglio per i soldati
const WALLS_OLD = new Set(["mura_ori", "mura_vert", "porta_ori", "porta_vert"]);
export const isWall = (w, b) => w.is(b, "cinta") || WALLS_OLD.has(b.object);
// gli edifici del giocatore che si possono colpire (non cc_barn, il "mulino"
// invisibile del centro, che non ha vita)
const real = (b) => b.alive && b.slife !== undefined;

// le zone (pathing.js regions e wideRegions, per i nemici) delle celle
// dentro e attorno alla scatola della maschera di `i`; larghe: anche la
// cella in piu' che una macchina tiene dagli ostacoli
export function zonesOf(w, p, i, wide = false) {
  const lab = wide ? p.wideRegions(true) : p.regions(true), m = wide ? 2 : 1;
  const q = (i.object && w.bbox(i)) || [i.x, i.y, i.x, i.y], out = new Set();
  for (let gy = Math.floor(q[1] / GRID) - m; gy <= Math.floor(q[3] / GRID) + m; gy++) {
    for (let gx = Math.floor(q[0] / GRID) - m; gx <= Math.floor(q[2] / GRID) + m; gx++) {
      if (p.inside(gx, gy) && lab[gy * p.gw + gx]) out.add(lab[gy * p.gw + gx]);
    }
  }
  return out;
}
const meet = (a, b) => { for (const v of a) if (b.has(v)) return true; return false; };

// L'edificio vero (non le mura) del giocatore piu' vicino a `from` fra
// quelli che `who` raggiunge a piedi, o null
export function openTarget(w, from, who = from) {
  const p = w.path, mine = zonesOf(w, p, who);
  let best = null, bd = Infinity;
  for (const b of w.all("ally_build")) {
    if (!real(b) || isWall(w, b)) continue;
    const d = dhypot(b.x - from.x, b.y - from.y);
    if (d >= bd) continue;
    const z = zonesOf(w, p, b);
    if (mine.size && z.size && !meet(mine, z)) continue;
    bd = d; best = b;
  }
  return best;
}
export function nearestWall(w, from) {
  let best = null, bd = Infinity;
  for (const b of w.all("ally_build")) {
    if (!real(b) || !isWall(w, b)) continue;
    const d = dhypot(b.x - from.x, b.y - from.y);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

// Il bersaglio di una macchina (o di un punto): vedi sopra; null se non ce
// n'e' uno a cui arrivare
export function siegeTarget(w, i) {
  const p = w.path, mine = zonesOf(w, p, i, true);
  let open = null, od = Infinity, wall = null, wd = Infinity;
  for (const b of w.all("ally_build")) {
    if (!real(b) || b.id === i.sgSkip) continue;
    const d = dhypot(b.x - i.x, b.y - i.y), iw = isWall(w, b);
    if (d >= (iw ? wd : od) || !meet(mine, zonesOf(w, p, b, true))) continue;
    if (iw) { wd = d; wall = b; } else { od = d; open = b; }
  }
  return open || wall;
}

export const cpuSiege = (w) => [...SIEGE_CPU].flatMap((n) => [...w.all(n)]).filter((e) => e.alive && e.eco === 1);
export const siegePop = (w) => cpuSiege(w).length * POP;

// Dove esce una macchina: a destra del castello, come quelle del giocatore;
// se li' e' chiuso (fra alberi e mura restano sacche da cui non si passa) il
// primo degli altri lati da cui si arriva a un bersaglio. null: da nessuno
const EXITS = [[200, 100], [-200, 100], [0, 200], [200, -100], [-200, -100], [0, -200], [320, 0], [-320, 0]];
export function siegeExit(w, b) {
  for (const [dx, dy] of EXITS) {
    const at = { x: b.x + dx, y: b.y + dy };
    if (siegeTarget(w, at)) return at;
  }
  return null;
}

// Il castello: una macchina finita esce, un'altra comincia. `room`: la
// popolazione libera; `ready`: ci sono gia' abbastanza soldati per mettere da
// parte le risorse. Restituisce le risorse da tenere (null: nessuna).
export function siegeProduce(w, E, en, now, keep, canPay, pay, room, ready) {
  let n = cpuSiege(w).length, save = null;
  for (const b of w.all("enemy_castello")) {
    if (b.noEco === 1) continue;
    if (b.prodUntil && now >= b.prodUntil) {
      b.prodUntil = 0;
      const at = siegeExit(w, b) || { x: b.x + 200, y: b.y + 100 }, m = w.create(b.prodObj, at.x, at.y);
      Object.assign(m, { eco: 1, siegeGo: 0 });
      freeSpawnEnemy(m, w);
      n++;
    }
    if (b.prodUntil) { n++; room -= POP; continue; }
    if (n >= E.siege || room < POP || !siegeExit(w, b)) continue;
    const obj = (en.siegeN || 0) % 2 ? "enemy_catapulta" : "enemy_ariete", cost = COST[obj];
    if (!canPay(en, cost, keep)) { if (ready && !save) save = cost; continue; }
    pay(en, cost);
    en.siegeN = (en.siegeN || 0) + 1;
    b.prodObj = obj;
    b.prodUntil = now + TIME;
    n++; room -= POP;
  }
  return save;
}

// [§9.378] Col giocatore chiuso dentro le mura, un castello e nessuna macchina:
// i cantieri nuovi aspettano. Venivano prima, e il legno finiva in case e
// torri: morto il primo ariete sotto le mura, i soldati restavano li' fuori
// per minuti senza che ne partisse un altro.
export function siegeFirst(w, E, en) {
  if (!E.siege || en.shut !== 1 || cpuSiege(w).length) return false;
  for (const b of w.all("enemy_castello")) if (b.noEco !== 1 && !b.prodUntil && siegeExit(w, b)) return true;
  return false;
}

// L'ondata e' pronta: vero se i soldati devono ancora aspettare, perche' le
// macchine ferme alla base sono appena partite (o, col giocatore chiuso
// dentro le mura, perche' non ce n'e' ancora una: al piu' WAIT_SHUT passi)
export function convoy(w, E, en, now) {
  if (en.convoy) { if (now < en.convoy) return true; en.convoy = 0; en.shutSince = 0; return false; }
  const all = cpuSiege(w), mine = all.filter((e) => !e.siegeGo);
  if (!all.length) {
    if (!en.shut || !E.siege) return false;
    en.shutSince = en.shutSince || now;
    return now - en.shutSince < WAIT_SHUT;
  }
  let lead = 0;
  for (const m of mine) {
    const b = send(w, m);
    if (!b) continue;
    // la strada in celle della griglia: 2 px a passo la macchina, 4 i soldati
    const p = w.path, f = p.goalField(b.x, b.y, true, true, true), v = p.fieldAt(f, Math.floor(m.x / GRID), Math.floor(m.y / GRID));
    lead = Math.max(lead, (v > 0 ? v * GRID : dhypot(b.x - m.x, b.y - m.y)) / 4);
  }
  if (!lead) { en.shutSince = 0; return false; }
  en.convoy = now + Math.min(LEAD_MAX, Math.round(lead));
  return true;
}

function send(w, m) {
  const b = siegeTarget(w, m);
  if (b) { m.siegeGo = 1; order(w, m, b); }
  return b;
}
// Le macchine appena finite, se i soldati di un'ondata sono gia' fermi
// sotto le mura: li raggiungono, senza aspettare la prossima
export function siegeJoin(w, en, army) {
  if (en.shut !== 1 || army.filter((e) => e.role === 32).length < 3) return;
  for (const m of cpuSiege(w)) if (!m.siegeGo) send(w, m);
}

function order(w, m, b) {
  m.ramTarget = b;
  if (m.object === "enemy_ariete") return; // ci va da se' (enemyRam, forcedTarget)
  if (m.action === 0) m.alarm.set(0, 13);
  m.action = 1; m.warwork = 0; m.dirox = b.x; m.diroy = b.y;
}

// Le macchine partite: il bersaglio (un altro quando cade, o quando ce n'e'
// uno piu' vicino mentre camminano) e la catapulta di nuovo in cammino se e'
// fuori tiro
export function siegeOrders(w, now) {
  for (const m of cpuSiege(w)) {
    if (!m.siegeGo || (m.sgAt || 0) > now) continue;
    m.sgAt = now + CHECK;
    const ram = m.object === "enemy_ariete", t = m.ramTarget && m.ramTarget.alive ? m.ramTarget : null;
    const busy = ram ? m.warwork === 2 : m.action > 1 || m.loaded !== 1;
    const still = !busy && dhypot(m.x - (m.sgX ?? -99), m.y - (m.sgY ?? -99)) < 16;
    m.sgX = m.x; m.sgY = m.y;
    m.sgStill = still ? (m.sgStill || 0) + 1 : 0;
    if (t && m.sgStill >= STILL) { m.sgSkip = t.id; m.sgStill = 0; } // non ci arriva: un altro
    else if (t && busy && !isWall(w, t)) continue;
    const b = siegeTarget(w, m);
    if (!b) { if (m.sgSkip) m.sgSkip = 0; continue; }
    if (b !== t && !(busy && ram && t && isWall(w, b))) m.ramTarget = b; // (l'ariete che sta gia' battendo un pezzo di mura lo finisce)
    if (!ram && !busy && m.action === 0) order(w, m, m.ramTarget);
  }
}
