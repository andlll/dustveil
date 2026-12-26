// [§9.148, richiesta dell'autore] Livello 7, "Lost in the Fog": le
// meccaniche dello stealth e la prova (?room=match&prova=nebbia).
//
// - Banchi di nebbia (nebbia_banco): gruppi di nuvole che vanno avanti e
//   indietro in orizzontale (solo in orizzontale, decisione dell'autore: il
//   disegno regge), fra due x, a velocita' fissa: sempre uguali, si possono
//   imparare e sincronizzare con le pattuglie (che nel livello andranno in
//   verticale, incrociandoli). Dentro un banco i nemici vedono a meta'
//   distanza (come vicino a fog01, §9.80), sia chi guarda sia chi e' guardato.
// - La vista dei nemici: davanti (FRONT gradi per parte dalla direzione in cui
//   guardano) fino alla distanza di sempre; ai lati e dietro solo chi e' a
//   meno di HEAR px (lo sentono). Niente coni disegnati (decisione
//   dell'autore): da dove guardano si capisce dallo sprite. Chi e' in allarme
//   guarda tutto attorno.
// - Allarme: chi vede l'arciere, chi e' colpito senza morire e chi sente un
//   tiro rapido (a meno di NOISE_R px dal colpito) e' in allarme per ALERT
//   passi; chi non stava gia' combattendo va a guardare da dove e' partita
//   la freccia. Sopra chi non e' ignaro c'e' un "!" (il tiro furtivo non va).
// - L'arciere della nebbia (un ally_arciere con `hunter`, lo sprite di
//   sempre): vede SIGHT volte piu' lontano; due pulsanti per il modo di tiro
//   (ranged.js). Furtivo: tira solo al bersaglio scelto col clic destro, da
//   fermo, subito (§9.257; prima caricando a lungo), piu' lontano; un nemico ignaro muore senza che
//   nessuno se ne accorga, uno in allarme prende STEALTH_AWARE volte il danno.
//   Rapido: come l'arciere di sempre, piu' svelto, ma ogni colpo fa rumore.
// - Il messaggero (decisione dell'autore): un nemico che si accorge
//   dell'arciere ed e' solo (nessun compagno entro ALONE_R px) non insegue:
//   corre alla torre nemica piu' vicina (entro TOWER_R px). Se ci arriva
//   suona l'allarme e dalla torre parte una pattuglia di rinforzo (REINF)
//   verso il punto in cui l'arciere e' stato visto; finita la ricerca torna
//   alla torre. Una torre manda rinforzi al piu' ogni REINF_EVERY passi. Sul
//   messaggero il "!" e' arancione: va fermato prima che arrivi.
// - Le torri nemiche nella nebbia: tirano a meta' distanza (enemygarrison.js).
// - Di giorno, con tanta nebbia (decisione dell'autore).
import { pointDirection, pointDistance } from "./gm.js";
import { tr } from "./i18n.js";
import { dcos, dsin, dhypot } from "./dmath.js"; // §9.152
import { mountainCells, mountainAt } from "./mountains.js"; // §9.310

export const ST = {
  fogK: 0.5,             // dentro un banco la vista dei nemici si dimezza
  cloudGap: 260,         // px fra le nuvole di un banco
  bankRy: 150,           // mezza altezza della zona coperta da un banco
  front: 60,             // gradi per parte, davanti
  hear: 90,              // px: chi e' piu' vicino si sente anche alle spalle
  alert: 600,            // passi d'allarme (10 s)
  noiseR: 300,           // px attorno al colpito: chi sente il tiro rapido
  sight: 1.5,            // la vista dell'arciere della nebbia
  stealthRange: 700,     // gittata del tiro furtivo (quella di sempre: 600)
  stealthReload: 70,          // [§9.267, richiesta dell'autore: "deve tirare subito ma poi deve avere un timeout di ricarica di un secondo - un secondo e mezzo"] dopo una freccia furtiva la ricarica: tanti passi (con il caricamento, una freccia ogni ~1,35 s)
  stealthPhases: [1, 10, 13],  // tiro furtivo: [§9.257, richiesta dell'autore: "il tiro preciso deve partire subito senza pause"] la freccia parte dopo 11 passi (prima 107: ~2 s di caricamento)
  rapidPhases: [6, 16, 6],     // tiro rapido: ~0,5 s (sempre: 13, 30, 13)
  stealthAware: 3,       // danno del furtivo su chi e' in allarme, in volte quello di sempre
  aloneR: 350,           // px: nessun compagno piu' vicino, il nemico e' solo (messaggero)
  towerR: 2500,          // px: la torre a cui corre il messaggero, al piu' cosi' lontana
  towerReach: 80,        // px dal bordo della torre: arrivato, suona l'allarme (dal centro, 150, si fermava a 167 e restava li')
  reinf: ["enemy_warrior", "enemy_picchiere", "enemy_warrior"], // la pattuglia di rinforzo
  reinfEvery: 1800,      // passi fra due rinforzi della stessa torre (30 s)
};

export const stealthOn = (w) => !!(w.g && w.g.stealth);
const angDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

// ---------------------------------------------------------- banchi di nebbia
// quanto e' fitta la nebbia in (x, y): la densita' del banco piu' fitto che
// lo copre (0: nessuno; [§9.206] i banchi dell'editor possono essere meno
// fitti, quelli del livello 7 sono a 1)
export function fogDensity(w, x, y) {
  let dn = 0;
  for (const b of w.all("nebbia_banco")) {
    const rx = b.rx || 400, dx = (x - b.x) / rx, dy = (y - b.y) / ST.bankRy;
    if (dx * dx + dy * dy < 1) dn = Math.max(dn, b.density ?? 1);
  }
  return dn;
}
// (x, y) e' dentro un banco?
export const inFog = (w, x, y) => fogDensity(w, x, y) > 0;

// [§9.375, decisione dell'autore: "nebbia uguale per tutti"] Nelle
// schermaglie (anche le mappe dell'editor) chi sta in un banco vede a meta',
// di qualunque parte sia. I nemici lo facevano gia' (enemies.js fogSight);
// fogView e' lo stesso conto per le unita' e gli edifici del giocatore: il
// raggio che scopre la mappa e i nemici (fog.js) e la distanza a cui le
// unita' attaccano da sole (units.js, ranged.js, siege.js). Un ordine dato a
// mano resta un ordine. Nella campagna non cambia niente (1).
export const FOG_SIGHT = 0.5; // §9.80
export const fogBoth = (w) => !!w.g.sk && !stealthOn(w) && w.exists("nebbia_banco");
export const fogView = (w, i) => (fogBoth(w) ? 1 - (1 - FOG_SIGHT) * fogDensity(w, i.x, i.y) : 1);
// c'e' un `obj` che da dove sta vede `i` a meno di r px? (World.nearWithin,
// con la vista di chi guarda; rmax come li')
export function nearView(w, i, obj, r, rmax) {
  if (!w.nearWithin(i, obj, r, rmax)) return false;
  if (!fogBoth(w)) return true;
  for (const o of w.all(obj)) {
    if (!o.alive) continue;
    const d = w.distanceToInstance(i, o);
    if (d < r && (d < r * FOG_SIGHT || d < r * fogView(w, o))) return true;
  }
  return false;
}

// nebbia_banco: x0, x1 (dove torna indietro), speed (px a passo, col segno),
// clouds (quante nuvole); di partenza BANK.range px a destra e a sinistra,
// BANK.clouds nuvole ([§9.205] cosi' quelli messi nell'editor)
export const BANK = { range: 600, clouds: 3 };
// le nuvole di un banco al passo t (anche l'editor, fermo: t 0; s: la scala,
// per la casella della tavolozza)
export function bankClouds(d, x, y, n, t, a = 1, s = 1) { // (a: [§9.206] anche la densita')
  // un po' sfalsate e mosse; il centro piu' denso
  for (let k = 0; k < n; k++) {
    const ox = (k - (n - 1) / 2) * ST.cloudGap, oy = dsin(k * 2.1 + t / 400) * 18 + ((k % 2) ? -25 : 15);
    d.spriteExt("fog1", 0, x + ox * s, y + oy * s, s, s, 0, 0xffffff, 0.55 * a);
  }
  d.spriteExt("fog1", 0, x, y, s, s, 0, 0xffffff, 0.35 * a);
  d.setAlpha(1);
}
export function fogBank() {
  return {
    create(i) {
      i.sprite_index = null;
      // ([§9.206] le impostazioni dell'editor: ampiezza, velocita', densita')
      const f = i.settings || {};
      i.x0 = i.x0 ?? i.x - (f.range ?? BANK.range); i.x1 = i.x1 ?? i.x + (f.range ?? BANK.range);
      i.speed0 = i.speed0 ?? f.speed ?? 1; i.clouds = i.clouds ?? BANK.clouds; i.density = i.density ?? f.density ?? 1;
      i.rx = ((i.clouds - 1) * ST.cloudGap) / 2 + 260;
      i.depth = -i.y - 150;
    },
    step(i, w) {
      let x = i.x + i.speed0;
      if (x > i.x1) { x = i.x1; i.speed0 = -Math.abs(i.speed0); }
      if (x < i.x0) { x = i.x0; i.speed0 = Math.abs(i.speed0); }
      w.setPos(i, x, i.y);
    },
    draw(i, w, d) { bankClouds(d, i.x, i.y, i.clouds, w._stepNo, i.density ?? 1); },
  };
}

// ---------------------------------------------------------- vista e allarme
export const alerted = (w, e) => (e.alertUntil || 0) > w._stepNo;
// ignaro: non in allarme e non sta combattendo o inseguendo
export const unaware = (w, e) => !alerted(w, e) && e.warwork !== 1 && e.warwork !== 2 && e.action !== 2;

// `e` vede `a`? `lim`: la distanza a cui si accorge di solito (con notte,
// prospettiva, fog01: la calcola chi chiama)
export function sees(w, e, a, lim) {
  let r = lim;
  // ([§9.206] in proporzione alla densita': a 1, come sempre, a fogK)
  r *= 1 - (1 - ST.fogK) * fogDensity(w, a.x, a.y);
  r *= 1 - (1 - ST.fogK) * fogDensity(w, e.x, e.y);
  const d = w.distanceToInstance(e, a);
  if (!(d < r)) return false;
  if (d < ST.hear || alerted(w, e)) return true;
  return angDiff(e.direction, pointDirection(e.x, e.y, a.x, a.y)) <= ST.front;
}

// [§9.371] un nemico ha visto l'arciere (i trofei: il livello 7 senza farsi
// mai vedere); non il rumore di un colpo, che lo fa solo cercare
export const spotted = (w, a) => { if (a.hunter && w.hooks.spotted) w.hooks.spotted(); };

// `e` in allarme verso (x, y): se non sta gia' combattendo ci va a guardare
export function alert(w, e, x, y) {
  e.alertUntil = w._stepNo + ST.alert;
  e.alertX = x; e.alertY = y;
  if (e.warwork === 1 || e.warwork === 2 || e.action === 2 || e.retreat) return;
  const p = w.path;
  if (e.action !== 1) e.alarm.set(0, 12);
  Object.assign(e, { action: 1, warwork: 0, role: 32, dirox: x, diroy: y, searching: 1,
                     flow_field: p.flowField(p.goalField(x, y, true, false, true)) });
}
// il rumore di un colpo in (x, y): chi e' entro NOISE_R px, verso (fx, fy)
export function noise(w, x, y, fx, fy) {
  for (const e of w.all("enemy_unit")) if (e.alive && pointDistance(e.x, e.y, x, y) < ST.noiseR) alert(w, e, fx, fy);
}

// ---------------------------------------------------------- il messaggero
// `e` si e' appena accorto dell'arciere: se e' solo e c'e' una torre, corre
// li' (true: non insegue). Chi e' gia' messaggero continua a correre.
export function messengerFor(w, e) {
  if (e.messenger) return true;
  for (const o of w.all("enemy_unit")) if (o !== e && o.alive && pointDistance(o.x, o.y, e.x, e.y) < ST.aloneR) return false;
  const t = w.nearest(e.x, e.y, "enemy_torre");
  if (!t || pointDistance(e.x, e.y, t.x, t.y) > ST.towerR) return false;
  const p = w.path, [x, y] = towerSpot(w, e, t);
  if (e.action !== 1) e.alarm.set(0, 12);
  Object.assign(e, { messenger: t.id, action: 1, warwork: 0, role: 32, dirox: x, diroy: y, searching: 0,
                     alertUntil: w._stepNo + 1e7, flow_field: p.flowField(p.goalField(x, y, true, false, true)) });
  return true;
}
// un posto libero a 40 px dal bordo della torre, il piu' vicino al
// messaggero (16 direzioni; se non ce n'e', sotto la torre). Il punto fisso
// sotto la torre poteva essere occupato: la regola di sempre dei nemici (meta
// occupata, spostata a caso) lo portava lontano e il messaggero si fermava li'
function towerSpot(w, e, t) {
  const bb = w.bbox(t);
  if (!bb) return [t.x, t.y + 130];
  const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, rx = (bb[2] - bb[0]) / 2 + 40, ry = (bb[3] - bb[1]) / 2 + 40;
  let best = null, bd = Infinity;
  for (let a = 0; a < 16; a++) {
    const x = Math.round(cx + dcos((a * Math.PI) / 8) * rx), y = Math.round(cy + dsin((a * Math.PI) / 8) * ry);
    const d = pointDistance(e.x, e.y, x, y);
    if (d < bd && w.placeEmpty(e, x, y)) { bd = d; best = [x, y]; }
  }
  return best || [t.x, t.y + 130];
}

// la torre `t` suona l'allarme: il rinforzo verso (x, y)
export function soundAlarm(w, t, x, y) {
  const now = w._stepNo;
  t.alarmAt = now;
  if ((t.reinfAt ?? -1e9) + ST.reinfEvery > now) return;
  t.reinfAt = now;
  ST.reinf.forEach((obj, k) => {
    const r = w.create(obj, t.x + (k - 1) * 60, t.y + 170);
    Object.assign(r, { defender: 0, role: 32, home: [r.x, r.y] });
    alert(w, r, x, y);
  });
}
// a ogni passo (la regia del livello, la prova): i messaggeri arrivati
// suonano l'allarme; i rinforzi senza piu' allarme tornano alla torre
export function stealthStep(w) {
  const p = w.path, now = w._stepNo;
  for (const e of w.all("enemy_unit")) {
    if (e.messenger) {
      let t = null;
      for (const o of w.all("enemy_torre")) if (o.id === e.messenger) t = o;
      if (!t) { e.messenger = 0; e.alertUntil = now + ST.alert; continue; }
      if (w.distanceToInstance(e, t) < ST.towerReach) {
        soundAlarm(w, t, e.alertX ?? e.x, e.alertY ?? e.y);
        Object.assign(e, { messenger: 0, alertUntil: now + ST.alert, action: 0, warwork: 0, dirox: e.x, diroy: e.y });
      }
      continue;
    }
    if (e.home && !alerted(w, e) && e.action === 0 && !e.warwork && pointDistance(e.x, e.y, e.home[0], e.home[1]) > 60) {
      const [x, y] = e.home;
      e.alarm.set(0, 12);
      Object.assign(e, { action: 1, warwork: 0, role: 32, searching: 0, dirox: x, diroy: y,
                         flow_field: p.flowField(p.goalField(x, y, true, false, true)) });
    }
  }
}

// La freccia dell'arciere della nebbia colpisce `o` (danno di sempre `dmg`):
// furtivo su un ignaro, morto senza rumore; se no il danno (piu' alto col
// furtivo), il colpito in allarme e, col rapido o col furtivo andato a vuoto,
// il rumore attorno.
export function huntHit(w, b, o, dmg) {
  const h = b.hunt, fx = h.x, fy = h.y;
  if (h.mode === "furtivo" && unaware(w, o)) { o.life = 0; o.hit = 1; return; }
  o.life -= h.mode === "furtivo" ? dmg * ST.stealthAware : dmg;
  o.hit = 1;
  o.alarm.set(5, 47);
  alert(w, o, fx, fy);
  noise(w, o.x, o.y, fx, fy);
}

// ---------------------------------------------------------- il "!"
// stealth_segni: un "!" rosso sopra i nemici visibili che non sono ignari
export function stealthMarks() {
  return {
    create(i) { i.sprite_index = null; i.depth = -1e9; },
    draw(i, w, d) {
      if (!stealthOn(w)) return;
      d.setFont("GUI_1");
      d.setHalign("center");
      const mark = (x, y, col, sc) => {
        d.setColour(0x000000);
        d.textTransformed(x + 2, y + 2, "!", sc);
        d.setColour(col);
        d.textTransformed(x, y, "!", sc);
      };
      for (const e of w.all("enemy_unit")) {
        if (!e.alive || !e.visible || unaware(w, e)) continue;
        mark(e.x, e.y - 115, e.messenger ? 0x0090ff : 0x2020e0, 2.6); // arancione il messaggero
      }
      // la torre che ha suonato l'allarme, per 5 s
      for (const t of w.all("enemy_torre")) if (t.visible && (t.alarmAt ?? -1e9) > w._stepNo - 300) mark(t.x, t.y - 330, 0x0090ff, 4);
      d.setColour(0xffffff);
      d.setHalign("left");
    },
  };
}

// ---------------------------------------------------------- i due pulsanti
// tiro_furtivo_clicker / tiro_rapido_clicker: accanto ad attacco e difesa
// (x 520), per gli arcieri della nebbia selezionati. Il modo scelto e' pieno.
// [§9.154] l'azione "tiro" ({ ids, modo }): gli arcieri della nebbia `ids`
export function shotAction(w, c) {
  for (const u of w.byIds(c.ids, "ally_arciere")) if (u.hunter) u.shotMode = c.modo;
}
const ICON_SIDE = 36; // §9.210: il lato piu' lungo dell'icona nel cerchio (raggio 30)
const SHOT_ON = 0x327d2e; // §9.210: rgb(46,125,50), verde scuro (BGR); la lingua scelta e' rgb(76,175,80)
export function shotClicker(mode) {
  const furtivo = mode === "furtivo", Y = furtivo ? 50 : 120;
  const apply = (w) => w.act("tiro", { ids: w.selectedIds(), modo: mode }); // §9.154: shotAction
  const anySel = (w) => { for (const u of w.all("ally_arciere")) if (u.selected === 1 && u.hunter) return u; return null; };
  return {
    create(i) { i.hover = 0; },
    step(i, w) {
      const g = w.g, c = w.cam;
      if (!anySel(w)) { if (i.hover) g.sele = 0; w.destroy(i); return; }
      w.setPos(i, c.x + 520 * g.scaleview, c.y + Y * g.scaleview);
      i.depth = -i.y - 999;
      i.image_xscale = g.scaleview; i.image_yscale = g.scaleview;
    },
    leftReleased(i, w) { apply(w); },
    [furtivo ? "keyPress70" : "keyPress82"](i, w) { apply(w); }, // F, R
    mouseEnter(i, w) { i.hover = 1; w.g.sele = 2; },
    mouseLeave(i, w) { i.hover = 0; w.g.sele = 0; },
    drawGUITop(i, w, d) {
      const u = anySel(w), on = u && u.shotMode === mode, white = 0xffffff;
      if (i.hover === 1) {
        const H = w.cam.cssH;
        const title = tr(furtivo ? "Stealth shot" : "Rapid shot"), sc = tr("Shortcut: {key}", { key: furtivo ? "F" : "R" });
        const desc = tr(furtivo ? "Only at the target you choose, standing still: an unaware enemy dies in silence."
                                : "Fast and weak: every hit alerts the enemies nearby.");
        d.setFont("overdue");
        const up = Math.max(0, d.stringHeightExt(desc, 30, 280) - 60);
        d.setFont("GUI_1");
        d.tooltipBegin(w);
        d.setAlpha(0.69);
        d.roundrectColourExt(20, H - 150 - up, 340, H - 20, 60, 60, white, white, false);
        d.setAlpha(0.7);
        d.setHalign("left");
        d.text(40, H - 120 - up, title);
        d.setFont("overdue");
        d.setValign("top");
        d.textExt(40, H - 90 - up, desc, 30, 280);
        d.setValign("middle");
        d.setFont("GUI_1");
        d.setHalign("right");
        d.text(320, H - 120 - up, sc);
        d.tooltipEnd(w);
      }
      // [§9.210, richiesta dell'autore] come attacco e difesa (units.js
      // unitPanel): il cerchio bianco pieno (0,69; 0,99 sotto il mouse) con
      // l'icona nera al 70%, come le icone dell'originale; il modo scelto col
      // cerchio verde scuro pieno e l'icona bianca. Prima: il modo scelto
      // bianco pieno con la lettera nera, l'altro un cerchio vuoto
      if (on) {
        d.setAlpha(1);
        d.circleColour(520, Y, 30, SHOT_ON, SHOT_ON, false);
      } else {
        d.setAlpha(i.hover === 1 ? 0.99 : 0.69);
        d.circleColour(520, Y, 30, white, white, false);
      }
      d.setAlpha(1);
      // le icone dell'autore (nuovi.json, bianche, tinte qui): il mirino per
      // il tiro furtivo (preciso), le frecce incrociate per il rapido
      // (multiplo). Se mancassero, la lettera della scorciatoia
      const name = furtivo ? "ico_tiro_furtivo" : "ico_tiro_rapido";
      const spr = d.a && d.a.sprites && d.a.sprites[name];
      if (spr) {
        const k = ICON_SIDE / Math.max(spr.width, spr.height);
        d.spriteExt(name, 0, 520, Y, k, k, 0, on ? white : 0x000000, on ? 1 : 0.7);
        d.setAlpha(1);
        return;
      }
      d.setFont("GUI_1");
      d.setHalign("center");
      d.setColour(on ? white : 0x000000);
      d.text(520, Y, furtivo ? "F" : "R");
      d.setColour(white);
      d.setHalign("left");
    },
  };
}

// ---------------------------------------------------------- la prova
// prova_nebbia (?room=match&prova=nebbia): nella zona piu' aperta del match,
// tolti tutti, l'arciere della nebbia a ovest; due pattuglie su percorsi
// verticali, una sentinella girata verso ovest, due banchi di nebbia che
// incrociano i percorsi.
export const PROVA = {
  patrols: [
    { units: ["enemy_warrior", "enemy_warrior"], x: -150, y0: -380, y1: 380 },
    { units: ["enemy_picchiere", "enemy_arciere"], x: 300, y0: 380, y1: -380 },
  ],
  sentry: { unit: "enemy_warrior", x: 650, y: 0, dir: 180 },
  // di giorno, tanta nebbia (decisione dell'autore)
  banks: [{ y: -430, x0: -800, x1: 800, speed: 0.7, clouds: 3 }, { y: -170, x0: -700, x1: 700, speed: 1.3, clouds: 3 },
          { y: 210, x0: -700, x1: 700, speed: -0.9, clouds: 3 }, { y: 470, x0: -800, x1: 800, speed: -1.1, clouds: 2 }],
  tower: [1000, -350],   // la torre nemica a cui corre il messaggero
  hunter: [-750, 0],
};
export function provaNebbia() {
  return {
    create(i, w) {
      i.sprite_index = null;
      const p = w.path, g = w.g;
      for (const e of [...w.all("enemy")]) w.destroy(e);
      for (const n of ["enemy_manager", "objective_button"]) for (const e of [...w.all(n)]) w.destroy(e);
      for (const u of [...w.all("ally_unit")]) { p.free(u); w.destroy(u); }
      for (const dl of [...w.all("dialogo")]) w.destroy(dl);
      Object.assign(g, { stealth: 1, hint: 0, bloc1: 1, bloc2: 1, bloc3: 1, night: 0 });
      // la zona piu' aperta (come crowd.mjs)
      let best = null;
      for (let gy = 30; gy < p.gh - 30; gy += 6) for (let gx = 30; gx < p.gw - 30; gx += 6) {
        let bad = 0;
        for (let dy = -28; dy <= 28; dy += 2) for (let dx = -28; dx <= 28; dx += 2) if (p.costAt(gx + dx, gy + dy) >= 1000) bad++;
        if (!best || bad < best.bad) best = { gx, gy, bad };
      }
      const CX = best.gx * 32 + 16, CY = best.gy * 32 + 16;
      i.cx = CX; i.cy = CY;
      for (const b of PROVA.banks) {
        w.create("nebbia_banco", CX + (b.x0 + b.x1) / 2, CY + b.y,
                 { init: (o) => Object.assign(o, { x0: CX + b.x0, x1: CX + b.x1, speed0: b.speed, clouds: b.clouds }) });
      }
      PROVA.patrols.forEach((pt, k) => pt.units.forEach((obj, j) => {
        const e = w.create(obj, CX + pt.x + j * 40, CY + pt.y0 + j * 30);
        Object.assign(e, { prova: { route: [[CX + pt.x, CY + pt.y0], [CX + pt.x, CY + pt.y1]], k: 1, off: j * 40 }, defender: 0, role: 32 });
      }));
      // la torre: nel primo posto libero vicino al punto dato ([§9.310] fuori
      // dalle montagne del generatore e con la zona in vista: nel match ora
      // ce n'e' una a ridosso)
      const mc = w.mountains && w.mountains.length ? mountainCells(w) : null;
      for (let r = 0, t = null; r < 600 && !t; r += 40) for (let a = 0; a < 360 && !t; a += 45) {
        const x = CX + PROVA.tower[0] + Math.round(dcos(a * Math.PI / 180) * r), y = CY + PROVA.tower[1] + Math.round(dsin(a * Math.PI / 180) * r);
        if ((mc && mountainAt(mc, x, y)) || !w.shotClear(x, y, CX, CY)) continue;
        const o = w.create("enemy_torre", x, y);
        if (w.placeFree(o, x, y)) { t = o; p.markInstance(o, 1000); o.visible = true; } else w.destroy(o);
      }
      const s = PROVA.sentry, se = w.create(s.unit, CX + s.x, CY + s.y);
      Object.assign(se, { direction: s.dir, defender: 1, role: 32 });
      const h = w.create("ally_arciere", CX + PROVA.hunter[0], CY + PROVA.hunter[1]);
      Object.assign(h, { hunter: 1, shotMode: "furtivo", comp: 200 });
      w.create("stealth_segni", 0, 0);
      w.cam.x = h.x - w.cam.w / 2; w.cam.y = h.y - w.cam.h / 2;
    },
    step(i, w) {
      const p = w.path;
      stealthStep(w);
      // le pattuglie: avanti e indietro fra i due capi (non chi e' in
      // allarme o combatte: finito, riprende dal capo verso cui andava)
      for (const e of w.all("enemy_unit")) {
        const r = e.prova;
        if (!r || alerted(w, e) || e.warwork || e.action === 2) continue;
        e.searching = 0;
        const [tx, ty] = r.route[r.k];
        if (pointDistance(e.x, e.y, tx + r.off, ty) < 24) r.k = 1 - r.k; // arrivato: l'altro capo
        else if (e.action === 1 && e.dirox === tx + r.off && e.diroy === ty) continue; // in cammino verso il capo
        const [nx, ny] = r.route[r.k];
        if (e.action !== 1) e.alarm.set(0, 12);
        Object.assign(e, { action: 1, warwork: 0, role: 32, dirox: nx + r.off, diroy: ny,
                           flow_field: p.flowField(p.goalField(nx + r.off, ny, true, false, true)) });
      }
    },
  };
}

// ------------------------------------------------- la scheda della nebbia
// [§9.257, richiesta dell'autore: "deve esserci una scheda informativa che
// spiega con esempi come funziona il livello stealth (cosa significano i
// punti esclamativi, i due tipi di tiro eccetera)"] scheda_nebbia: una
// scheda al centro dello schermo, una riga per regola, ognuna col suo
// esempio disegnato con gli sprite del gioco (le nuvole dei banchi, il
// nemico col "!" rosso e quello arancione, i pulsanti dei due tiri, la
// barra della vita). Si apre dopo i due dialoghi d'inizio del livello 7 e
// col pulsante "?" (scheda_nebbia_button, sotto il riquadro degli
// inattivi); si chiude col clic. Come i dialoghi, la partita non si ferma.
export const CARD_TITLE = "How to move in the fog";
export const CARD_ROWS = [
  ["bank", "Fog banks drift slowly back and forth. Inside a bank enemies see only half as far: use them to get close unseen."],
  ["sight", "Enemies see far only in front of them. From the sides and from behind they notice you only up close. Their pose tells you where they are looking."],
  ["red", "Red !: the enemy is alert (it saw you, it was hit, or it heard a rapid shot). For 10 seconds it looks all around and comes to check: the stealth shot no longer kills it in one hit."],
  ["orange", "Orange !: a messenger. Alone, it runs to the nearest tower to sound the alarm, and reinforcements set out from there. Stop it before it gets there."],
  ["stealth", "Stealth shot (F): only at the enemy you right-click, at once, then about a second to reload. An unaware enemy dies in silence; an alert one takes triple damage."],
  ["rapid", "Rapid shot (R): fast and weak, at whoever is in range. Every hit makes noise and alerts the enemies nearby."],
  ["worker", "Enemy workers who spot you up close run to warn the nearest guards."],
  ["life", "You recover 1 health point per second: if you are hurt, hide and wait."],
];
export const CARD_FOOT = "Click to close. The ? button opens this card again.";
const CARD_ICON = 96, CARD_SEP = 26, CARD_PAD = 30;

// la disposizione della scheda nello schermo W x H: il riquadro e, per ogni
// riga, [x dell'esempio, y, altezza, x del testo, larghezza del testo]. Una
// colonna; se non ci sta in altezza, due (le prime meta' righe a sinistra)
export function cardLayout(d, W, H) {
  d.setFont("overdue");
  const build = (cols) => {
    // (fra 20 px da sinistra e la colonna dei pulsanti a destra: pausa, inattivi, "?")
    const w = Math.min(cols === 1 ? 900 : 1300, W - 120), x1 = 20 + (W - 120 - w) / 2;
    const colW = (w - CARD_PAD * (cols + 1)) / cols, per = Math.ceil(CARD_ROWS.length / cols);
    const rows = [], tall = [];
    CARD_ROWS.forEach(([, t], k) => {
      const c = Math.floor(k / per), x = x1 + CARD_PAD + c * (colW + CARD_PAD), tx = x + CARD_ICON + 20, tw = x + colW - tx;
      const h = Math.max(CARD_ICON * 0.8, d.stringHeightExt(tr(t), CARD_SEP, tw));
      tall[c] = (tall[c] || 0) + h + 14;
      rows.push([x, 0, h, tx, tw, c]);
    });
    const h = 70 + Math.max(...tall) + 40, y1 = Math.max(10, (H - h) / 2), ys = [];
    for (const r of rows) { const c = r[5]; ys[c] = ys[c] ?? y1 + 70; r[1] = ys[c]; ys[c] += r[2] + 14; }
    return { box: [x1, y1, x1 + w, y1 + h], rows, foot: y1 + h - 30 };
  };
  const one = build(1);
  return one.box[3] - one.box[1] <= H - 20 ? one : build(2);
}

// l'esempio di una riga, nel quadrato di lato CARD_ICON al centro (cx, cy)
function cardIcon(d, w, kind, cx, cy) {
  const fit = (spr, side) => { const s = d.a && d.a.sprites && d.a.sprites[spr]; return s ? side / Math.max(s.width, s.height) : 0; };
  const unit = (spr, x, y) => { const k = fit(spr, CARD_ICON * 0.8); if (k) d.spriteExt(spr, 0, x, y, k, k, 0, 0xffffff, 1); };
  const mark = (x, y, col) => { d.setFont("GUI_1"); d.setHalign("center"); d.setColour(0x000000); d.textTransformed(x + 2, y + 2, "!", 1.4); d.setColour(col); d.textTransformed(x, y, "!", 1.4); };
  // (un po' di prato sotto gli esempi col terreno: le nuvole bianche sulla scheda bianca non si vedevano)
  if (["bank", "sight", "red", "orange", "worker"].includes(kind)) {
    d.setAlpha(0.85);
    d.roundrectColourExt(cx - CARD_ICON / 2, cy - CARD_ICON * 0.42, cx + CARD_ICON / 2, cy + CARD_ICON * 0.42, 24, 24, 0x5a8c6a, 0x5a8c6a, false);
  }
  d.setAlpha(1);
  if (kind === "bank") { const k = fit("fog1", CARD_ICON * 0.42); if (k) bankClouds(d, cx, cy, 3, w._stepNo || 0, 1.6, k); return; }
  if (kind === "sight") {
    // il nemico che guarda a destra, e le due linee della vista davanti
    unit("bww11", cx - 18, cy + 30);
    for (const s of [-1, 1]) d.lineWidthColour(cx - 10, cy, cx + 44, cy + s * 32, 3, 0x202020, 0x202020);
    return;
  }
  if (kind === "red" || kind === "orange") { unit(kind === "red" ? "bww11" : "bpw11", cx, cy + 36); mark(cx, cy - 34, kind === "red" ? 0x2020e0 : 0x0090ff); return; }
  if (kind === "stealth" || kind === "rapid") {
    const on = kind === "stealth", spr = on ? "ico_tiro_furtivo" : "ico_tiro_rapido";
    d.setAlpha(on ? 1 : 0.85);
    d.circleColour(cx, cy, 30, on ? SHOT_ON : 0xffffff, on ? SHOT_ON : 0xffffff, false);
    d.setAlpha(1);
    const k = fit(spr, ICON_SIDE);
    if (k) d.spriteExt(spr, 0, cx, cy, k, k, 0, on ? 0xffffff : 0x000000, on ? 1 : 0.7);
    return;
  }
  if (kind === "worker") { unit("ow11", cx, cy + 34); mark(cx + 4, cy - 30, 0x2020e0); return; }
  if (kind === "life") { d.lifeBar(cx - 30, cy - 4, 0.6, 0x00b000); d.setFont("GUI_1"); d.setHalign("center"); d.setColour(0x000000); d.text(cx, cy + 26, "+1/s"); }
}

export function fogCard() {
  const inBox = (w, b) => { const p = w.input; return !!p && p.inside && p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3]; };
  return {
    create(i, w) {
      i.sprite_index = null; i.hover = 0; i.arm = 0; i.depth = -1e9;
      for (const o of w.all("scheda_nebbia")) if (o !== i) w.destroy(o); // una sola
      i.alarm.set(0, 20); // (contro il clic che l'ha aperta)
    },
    alarm0(i) { i.arm = 1; },
    step(i, w) {
      const b = i.box;
      const h = b ? inBox(w, b) : false;
      if (h && !i.hover) w.g.sele = 2;
      if (!h && i.hover) w.g.sele = 0;
      i.hover = h ? 1 : 0;
      if (i.arm && h && w.input && w.input.mousePressed && w.input.mousePressed[0]) w.destroy(i);
    },
    destroy(i, w) { if (i.hover) w.g.sele = 0; },
    // (dopo tutta l'interfaccia, Draw GUI End: risorse, obiettivi, minimappa
    // e pulsanti, disegnati dopo il Draw GUI delle istanze, la coprivano)
    drawGUIEnd(i, w, d) {
      const W = w.cam.cssW, H = w.cam.cssH, L = cardLayout(d, W, H), [x1, y1, x2, y2] = L.box;
      i.box = L.box;
      // [§9.267, richiesta dell'autore: "la schermata con le istruzioni deve
      // avere fondo frosted glass in accordo al resto dell'interfaccia"] il
      // vetro dei dialoghi (0,69: il mondo sfocato sotto, pieno, poi la
      // brina: gli obiettivi sotto non traspaiono); senza il vetro (le
      // opzioni grafiche) bianca piena come prima
      d.setAlpha(d.glass ? 0.69 : 1);
      d.roundrectColourExt(x1, y1, x2, y2, 50, 50, 0xffffff, 0xffffff, false);
      d.setAlpha(0.85);
      d.setColour(0x000000);
      d.setFont("GUI_1");
      d.setHalign("center");
      d.setValign("middle");
      d.text((x1 + x2) / 2, y1 + 38, tr(CARD_TITLE));
      CARD_ROWS.forEach(([kind, text], k) => {
        const [rx, ry, rh, tx, tw] = L.rows[k];
        cardIcon(d, w, kind, rx + CARD_ICON / 2, ry + rh / 2);
        d.setAlpha(0.8);
        d.setColour(0x000000);
        d.setFont("overdue");
        d.setHalign("left");
        d.setValign("middle");
        d.textExt(tx, ry + rh / 2, tr(text), CARD_SEP, tw);
      });
      d.setAlpha(0.6);
      d.setFont("overdue");
      d.setHalign("center");
      d.text((x1 + x2) / 2, L.foot, tr(CARD_FOOT));
      d.setAlpha(1);
      d.setColour(0xffffff);
      d.setHalign("left");
    },
  };
}

// il pulsante "?" che riapre la scheda: sotto il riquadro degli inattivi
// (manager.js: W-90..W-20, 100..200), un tondo come gli altri pulsanti
export const CARD_BUTTON = { dx: 55, y: 245, r: 28 };
export function fogCardButton() {
  const at = (w) => [w.cam.cssW - CARD_BUTTON.dx, CARD_BUTTON.y];
  return {
    create(i) { i.sprite_index = null; i.hover = 0; },
    step(i, w) {
      const p = w.input, [x, y] = at(w);
      const h = !!p && p.inside && dhypot(p.x - x, p.y - y) <= CARD_BUTTON.r;
      if (h && !i.hover) w.g.sele = 2;
      if (!h && i.hover) w.g.sele = 0;
      i.hover = h ? 1 : 0;
      if (h && p.mouseReleased && p.mouseReleased[0]) {
        if (w.exists("scheda_nebbia")) for (const o of w.all("scheda_nebbia")) w.destroy(o);
        else w.create("scheda_nebbia", 0, 0);
      }
    },
    drawGUI(i, w, d) {
      if (w.g.victory === 1 || w.g.gameover === 1) return;
      const [x, y] = at(w);
      d.setAlpha(i.hover ? 0.99 : 0.69);
      d.circleColour(x, y, CARD_BUTTON.r, 0xffffff, 0xffffff, false);
      d.setAlpha(0.75);
      d.setColour(0x000000);
      d.setFont("GUI_1");
      d.setHalign("center");
      d.setValign("middle");
      d.text(x, y + 1, "?");
      d.setAlpha(1);
      d.setColour(0xffffff);
      d.setHalign("left");
    },
  };
}
