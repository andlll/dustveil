// Fine partita e obiettivi: victory_manager, gameover_manager,
// objective_button [C]. Nomi originali.

import { c } from "./colours.js";
import { saveUnlock } from "./progress.js";
import { tr, getLanguage } from "./i18n.js";
import { PRODUCERS } from "./production.js";
import { isSkirmish, SK_OPTIONS, elapsed, skirmishScore } from "./skirmish.js";
import { audio } from "./audio.js"; // §9.172
import { clock } from "./lvl09.js"; // §9.274
import { EndFx } from "./endfx.js"; // §9.297
import { dsin } from "./dmath.js"; // §9.347

// victory_manager [C]: lo schermo sbianca (alpha +0,08 a passo fino a 0,9),
// poi "VICTORY", il punteggio in match o il codice del livello successivo
// nella campagna; dopo 150 passi un clic chiude: in match si continua a
// giocare (la vittoria e' "parziale"), nella campagna si sblocca il livello
// successivo e si torna al menu.
// I codici di sblocco sono quelli del lucchetto del menu
// (enemy_manager_menu/Mouse_56).
// [Correzione decisa dall'autore, §3.19 n.66] l'originale centrava i testi
// su view_wview/2, la misura della view nella room: con lo zoom a 1,5
// finivano fuori centro. Qui il centro dello schermo.
// [§9.56, richiesta dell'autore] Invece dello sbiancamento: la scena si
// sfoca a poco a poco fino alla sfocatura del menu di pausa (app.js,
// victoryBlur, con victoryProgress), sotto un velo bianco leggero come i
// pulsanti; poi i testi compaiono in dissolvenza. Si disegna sopra a tutta
// l'interfaccia (overlay, chiamato da app.js dopo la sfocatura), non nel
// Draw GUI. VICTORY: passi a 60 al secondo; si provano altri valori con
// ?vblur=, ?vwhite=, ?vin=, ?vtext=, ?vtextin= (app.js, e ?victory=1 per
// vincere subito).
export const VICTORY = {
  blur: 1,       // frazione della sfocatura della pausa raggiunta alla fine
  white: 0.45,   // velo bianco finale (i pulsanti di vetro: 0,69 x 0,65)
  blurIn: 60,    // passi per arrivare alla sfocatura e al velo pieni
  textAt: 40,    // (fino a §9.297) passo in cui comparivano i testi: ora col glifo (§9.298)
  textIn: 40,    // passi della dissolvenza dei testi
  glyphGap: 6,   // [§9.298] px fra il glifo e la scritta
};
// [§9.298] gli effetti della vittoria (endfx.js), per chi guarda: fuori
// dall'istanza, che e' della partita
const victoryFx = new WeakMap();
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return 1 - (1 - k) * (1 - k) * (1 - k); };
// 0..1: quanto la scena e' sfocata e velata (app.js)
export function victoryProgress(i) { return ease((i.t || 0) / VICTORY.blurIn); }

// [§9.299, richiesta dell'autore] Pulsanti invece di "clicca ovunque per
// continuare": "se ad esempio siamo nella campagna mettiamo gioca il livello
// successivo o torna al menu, in schermaglie online e non solo torna al
// menu". Nella campagna: "Livello successivo" (se c'e': dopo il livello 9
// no) e "Torna al menu", tutti e due sbloccano il livello successivo come
// faceva il clic; nelle schermaglie (in rete e no) solo "Torna al menu";
// nel tutorial (match), dove la vittoria e' parziale, "Continua a giocare"
// (il clic di prima) e "Torna al menu". Come quelli della sconfitta:
// compaiono coi testi e si usano subito.
const NEXT = { lvl01: 2, lvl02: 3, lvl03: 4, lvl04: 5, lvl05: 6, lvl06: 7, lvl07: 8, lvl08: 9, lvl09: 10 };
const LEVEL_ROOM = { 2: "lvl02", 3: "lvl03", 4: "lvl04", 5: "lvl05", 6: "lvl06", 7: "lvl07", 8: "lvl08", 9: "lvl09" };
export function victoryButtons(w) {
  const g = w.g, next = NEXT[w.room];
  const menu = [tr(w.hooks.editorTest ? "Back to the editor" : "Back to menu"), () => w.gotoRoom("menu")];
  if (isSkirmish(w.room)) return [menu]; // §9.118: la schermaglia finisce
  if (next) {
    const unlock = () => { g.campagna = 1; if (g.unlock < next) { g.unlock = next; saveUnlock(next); } };
    return [
      ...(LEVEL_ROOM[next] ? [[tr("Next level"), () => { unlock(); w.gotoRoom(LEVEL_ROOM[next]); }]] : []),
      [menu[0], () => { unlock(); w.gotoRoom("menu"); }],
    ];
  }
  // §9.294: la partita continua (match), e la musica
  return [[tr("Continue playing"), (i) => { w.destroy(i); audio.musicResume(); }], menu];
}
// i pulsanti disegnati della vittoria (per il clic), per chi guarda
const victoryRects = new WeakMap();

// Un clic su uno dei pulsanti disegnati (rects: { x, y, w, h, fn })
function clickButtons(rects, i, w) {
  if (!rects) return;
  const x = w.input.x, y = w.input.y;
  const hit = rects.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (!hit) return;
  audio.ui("clic");
  w.mouseClear(0);
  hit.fn(i);
}

// I pulsanti di vetro (come quelli della pausa) dall'alto `y`, centrati,
// con trasparenza `a`; restituisce i rettangoli per il clic
function drawButtons(d, w, B, y, a) {
  const vw = w.cam.cssW, input = w.input, bh = DEFEAT.btnH, pitch = bh + DEFEAT.gap;
  d.setFont("GUI_1");
  d.setHalign("center");
  d.setValign("middle");
  const bw = Math.min(DEFEAT.btnW, vw - 40), bx = (vw - bw) / 2, rects = [];
  for (const [label, fn] of B) {
    const hover = input && input.inside && input.x >= bx && input.x <= bx + bw && input.y >= y && input.y <= y + bh;
    d.setAlpha(a * (hover ? 1 : 0.69));
    d.roundrectColourExt(bx, y, bx + bw, y + bh, bh, bh, hover ? 0xf2f2f2 : c.white, hover ? 0xf2f2f2 : c.white, false);
    d.setAlpha(a * 0.85);
    d.setColour(c.black);
    d.text(vw / 2, y + bh / 2, label);
    d.setColour(c.white);
    rects.push({ x: bx, y, w: bw, h: bh, fn });
    y += pitch;
  }
  return rects;
}

export function victoryManager() {
  return {
    create(i, w) {
      i.sprite_index = null;
      i.t = 0;
      // il menu si riapre sulla mappa della campagna; [§9.372, richiesta
      // dell'autore] dopo una schermaglia sul menu principale
      w.g.campagna = isSkirmish(w.room) ? 0 : 1;
    },
    // [§9.294] la musica sfuma mentre la scena si sfoca (VICTORY.blurIn
    // passi, 60 al secondo), poi il suono della vittoria (audio.js victory:
    // una volta sola, anche se lo step la richiede a ogni passo)
    step(i) { i.t += 1; audio.ending("vittoria", VICTORY.blurIn / 60); },
    // §9.299: un clic su un pulsante (prima: un clic ovunque, dopo 150 passi)
    globalLeftReleased(i, w) { clickButtons(victoryRects.get(i), i, w); },
    overlay(i, w, d) {
      const vw = w.cam.cssW, vh = w.cam.cssH;
      d.setColour(c.white);
      d.setAlpha(VICTORY.white * victoryProgress(i));
      d.rectangle(0, 0, vw, vh, false);
      // [§9.298] il glifo e la luce (endfx.js), a tempo col suono della
      // vittoria; i testi compaiono col glifo, sotto di lui
      let fx = victoryFx.get(i);
      if (!fx) victoryFx.set(i, (fx = new EndFx("vittoria")));
      const T = audio.endingTime() ?? (i.t || 0) / 60;
      const a = ease((T - fx.appear) / (VICTORY.textIn / 60));
      let line = null;
      if (w.room === "match") line = tr("You destroyed all the secondary enemy bases"); // §9.35: niente punteggio
      if (w.room === "lvl03") line = tr("The monastery has held out: the invaders' advance is broken");
      if (w.room === "lvl04") line = tr("The bridge is ours and the enemy town has fallen"); // §9.52
      if (w.room === "lvl05") line = tr("The invaders' city has fallen: the land is ours"); // §9.76
      if (w.room === "lvl06") line = tr("The column has been stopped: the city will rise again"); // §9.101
      if (w.room === "lvl07") line = tr("Unseen, the archer has reached the heart of the enemy city"); // §9.178
      if (w.room === "lvl08") line = tr("The invaders' base has fallen: the valley is ours"); // §9.260
      if (w.room === "lvl09") line = tr("Both passes are ours: the roads of the region are in our hands"); // §9.274
      if (isSkirmish(w.room)) { // §9.118
        const g = w.g;
        line = g.skScore ? tr("Score: you {a}, the enemy {b}", { a: g.skScore[0], b: g.skScore[1] }) : tr("The enemy has been defeated");
      }
      const code = { lvl01: "4 9 2 1 7", lvl02: "5 8 4 2 1", lvl03: "9 3 0 7 6", lvl04: "1 2 7 9 4", lvl05: "8 0 6 5 3",
                     lvl06: "0 7 3 6 0", lvl07: "7 6 3 0 8", lvl08: "3 5 1 6 0", lvl09: "2 1 9 4 7" }[w.room];
      // tutto centrato in altezza: glifo, titolo, riga, codice, pulsanti (§9.299)
      // (prima a posti fissi attorno al centro: -200, -100, +100, +200, +300)
      const L0 = EndFx.layout(vw, vh, 0, "vittoria");
      const B = victoryButtons(w), pitch = DEFEAT.btnH + DEFEAT.gap;
      const blockH = L0.size + VICTORY.glyphGap + 90 + (line ? 60 : 0) + (code ? 130 : 0) + 30 + B.length * pitch;
      let y = Math.max(20, (vh - blockH) / 2);
      const L = EndFx.layout(vw, vh, y, "vittoria");
      fx.update(T, L);
      fx.draw(d, T, L);
      d.reset();
      if (a <= 0) { d.setAlpha(1); victoryRects.delete(i); return; }
      y += L.size + VICTORY.glyphGap;
      d.setAlpha(a);
      d.setColour(c.black);
      d.setHalign("center");
      d.setValign("middle");
      d.setFont("gui_sblocco");
      d.text(vw / 2, y + 40, tr("VICTORY"));
      y += 90;
      d.setFont("overdue");
      if (line) { d.text(vw / 2, y + 25, line); y += 60; }
      if (code) {
        d.text(vw / 2, y + 25, tr("Code to unlock the next level:"));
        // [§9.27] poi di nuovo il font dei testi
        d.setFont("gui_sblocco");
        d.text(vw / 2, y + 85, code);
        d.setFont("overdue");
        y += 130;
      }
      y += 30;
      victoryRects.set(i, drawButtons(d, w, B, y, a));
      d.setAlpha(1);
      d.setHalign("left");
      d.setValign("top");
    },
  };
}

// gameover_manager [C]: creato quando il centro e' distrutto (e senza
// mosse, noMovesCheck); lo schermo
// annerisce (+0,02 a passo) con tempo resistito, basi distrutte e
// punteggio, e dopo 760 passi si torna al menu.
// [§9.35, richiesta dell'autore] niente punteggio; il tempo resistito solo
// nel tutorial (match) e nel livello 3 (la difesa a tempo).
// [Correzione decisa dall'autore, §3.19 n.67] l'oggetto era invisibile
// (visible=false nel GMX): GameMaker non eseguiva il suo Draw GUI e la
// schermata non compariva mai. Qui e' visibile.
// [§9.172, richiesta dell'autore] Niente piu' schermo nero ne' ritorno al
// menu dopo 760 passi: come la vittoria (§9.56) la scena si sfoca (app.js
// victoryBlur, victoryProgress: i.t), sotto un velo grigio scuro (DEFEAT)
// invece che bianco; poi "SCONFITTA", il perche' e (nel tutorial e nel
// livello 3) il tempo resistito, in bianco, e tre pulsanti come quelli della
// pausa: ricomincia il livello, carica una partita, torna al menu, subito
// usabili appena compaiono (nessuna attesa). Nella partita in rete solo
// "Lascia la partita" (niente ricominciare ne' salvataggi: app.js
// hooks.restart e hooks.loadMenu mancano).
export const DEFEAT = {
  veil: 0.62,       // velo finale
  colour: 0x262626, // grigio scuro (38, 38, 38)
  btnW: 340, btnH: 46, gap: 12,
  glyphGap: 6,      // [§9.297] px fra il glifo e la scritta
  tieAt: 0.6,       // [§9.374] s: quando compaiono i testi del pareggio (senza glifo)
};
// i pulsanti disegnati (per il clic): per chi guarda, fuori dall'istanza
// (che e' della partita: le sue variabili entrano nell'impronta)
const defeatRects = new WeakMap();
// [§9.297] gli effetti della sconfitta (endfx.js), per chi guarda come i pulsanti
const defeatFx = new WeakMap();

// [§9.374, richiesta dell'autore: "nel pareggio deve comparire una scritta
// dedicata"] Una schermaglia a punteggio finita pari (skLost "draw",
// skirmish.js), contro la CPU o a due: "PAREGGIO" e il punteggio, con gli
// stessi pulsanti, ma senza il glifo, il fuoco e il suono della sconfitta
// (la musica sfuma e basta).
export function gameoverManager() {
  const buttons = (w) => [
    ...(w.hooks.restart ? [[tr("Restart level"), () => w.hooks.restart()]] : []),
    ...(w.hooks.loadMenu ? [[tr("Load game"), () => w.hooks.loadMenu()]] : []),
    [tr(!w.hooks.restart ? "Leave the game" : w.hooks.editorTest ? "Back to the editor" : "Back to menu"), () => w.gotoRoom("menu")], // §9.299: dalla prova dell'editor
  ];
  return {
    create(i) { i.visible = true; i.t = 0; },
    // [§9.295] come la vittoria (§9.294): la musica sfuma mentre la scena si
    // sfoca, poi il suono della sconfitta, una volta
    step(i, w) { i.t = (i.t || 0) + 1; audio.ending(w.g.skLost === "draw" ? "pareggio" : "sconfitta", VICTORY.blurIn / 60); }, // (nessun suono "pareggio": solo la sfumatura)
    // un clic su un pulsante (quelli disegnati per ultimi)
    globalLeftReleased(i, w) { clickButtons(defeatRects.get(i), i, w); },
    overlay(i, w, d) {
      const g = w.g, vw = w.cam.cssW, vh = w.cam.cssH, tie = g.skLost === "draw"; // §9.374
      d.setColour(DEFEAT.colour);
      d.setAlpha(DEFEAT.veil * victoryProgress(i));
      d.rectangle(0, 0, vw, vh, false);
      // [§9.297] il glifo, il fuoco e le faville (endfx.js), a tempo col
      // suono della sconfitta; i testi compaiono col glifo
      let fx = tie ? null : defeatFx.get(i);
      if (!fx && !tie) defeatFx.set(i, (fx = new EndFx("sconfitta")));
      const T = audio.endingTime() ?? (i.t || 0) / 60;
      const a = ease((T - (fx ? fx.appear : DEFEAT.tieAt)) / (VICTORY.textIn / 60));
      const lines = [tie ? tr("Same score: {n} points each", { n: g.skScore[0] })
        : g.skLost === "score" ? tr("Score: you {a}, the enemy {b}", { a: g.skScore[0], b: g.skScore[1] }) // §9.118
        : g.skLost === "buildings" ? tr("All your buildings were destroyed.")
        : g.nomovesLost ? tr("You have no units left and cannot train new ones.")
        : w.room === "lvl03" ? tr("The monastery has fallen.")
        : w.room === "lvl06" && g.l6 && g.l6.lost ? tr("The enemy column broke through the eastern bridge.") // §9.101
        : w.room === "lvl07" && g.l7 && g.l7.lost === "archer" ? tr("The archer has fallen.") // §9.178
        : w.room === "lvl07" && g.l7 && g.l7.lost === "machines" ? tr("The siege engines were destroyed before the gate fell.")
        : w.room === "lvl09" && g.l9 && g.l9.lost ? tr("The invaders held both passes: the region is lost.") // §9.274
        : tr("Your town hall was destroyed.")];
      if (w.room === "match" || w.room === "lvl03") {
        lines.push(tr("You resisted for {h} hours, {m} minutes and {s} seconds.", { h: g.hours, m: g.minutes, s: g.seconds }));
      }
      if (!isSkirmish(w.room) && w.room !== "lvl07") lines.push(tr("{n} enemy bases were successfully destroyed.", { n: g.basidistrutte })); // §9.118, §9.178
      const B = buttons(w), pitch = DEFEAT.btnH + DEFEAT.gap;
      // tutto centrato in altezza: glifo (§9.297), titolo, righe, spazio, pulsanti
      const glyphH = fx ? EndFx.layout(vw, vh, 0).size + DEFEAT.glyphGap : 0;
      const blockH = glyphH + 90 + lines.length * 50 + 40 + B.length * pitch;
      let y = Math.max(20, (vh - blockH) / 2);
      if (fx) {
        const L = EndFx.layout(vw, vh, y);
        fx.update(T, L);
        fx.draw(d, T, L);
        d.reset();
      }
      if (a <= 0) { d.setAlpha(1); defeatRects.delete(i); return; }
      y += glyphH;
      d.setAlpha(a);
      d.setColour(c.white);
      d.setHalign("center");
      d.setValign("middle");
      d.setFont("gui_sblocco");
      d.text(vw / 2, y + 40, tr(tie ? "DRAW" : "DEFEAT"));
      d.setFont("overdue");
      y += 90;
      for (const t of lines) { d.text(vw / 2, y + 20, t); y += 50; }
      y += 40;
      defeatRects.set(i, drawButtons(d, w, B, y, a));
      d.setAlpha(1);
      d.setHalign("left");
    },
  };
}

// [Richiesta dell'autore, §9.39] Sconfitta senza mosse: nessuna unita'
// (soldati o civili), nessuna produzione che possa finire e nessun edificio
// che possa cominciarne una (risorse e popolazione) per NO_MOVES passi di
// fila. Gli arcieri di presidio non contano: dalla torre e dal castello non
// escono. Non nella difesa del livello 3, dove il monastero puo' resistere
// da solo fino alla fine (l'obiettivo e' quello).
const NO_MOVES = 180;
export function noMovesCheck(w) {
  const g = w.g;
  if (w.room === "menu" || g.gameover || g.victory || w.exists("victory_manager") || w.exists("gameover_manager")) return;
  if (w.room === "lvl03" && g.l3 && g.l3.phase === 2) return;
  if (g.sk && g.sk.pvp) return; // §9.155: nella partita a due la fine la decide sk_manager
  if (canAct(w)) { g.nomoves = 0; return; }
  g.nomoves = (g.nomoves || 0) + 1;
  if (g.nomoves < NO_MOVES) return;
  g.gameover = 1;
  g.nomovesLost = 1;
  w.create("gameover_manager", 0, 0);
}

function canAct(w) {
  const g = w.g;
  if (w.exists("ally_unit")) return true;
  const afford = (cost) => Object.entries(cost).every(([r, v]) => g[r] >= v);
  // il centro: civili, 50 cibo l'uno (buildings.js, centro)
  const civRoom = g.pop < g.popcap;
  for (const c of w.all("centro")) if (civRoom && (c.progression > 0 || g.food >= 50)) return true;
  for (const [name, P] of Object.entries(PRODUCERS)) {
    if (g.pop + P.popMargin >= g.popcap) continue;
    for (const b of w.all(name)) {
      if (b.progression > 0) return true;
      if (Object.values(P.units).some((u) => u.clicker && afford(u.cost))) return true;
    }
  }
  return false;
}

// [§9.27] Il bordo destro dei pulsanti in alto a sinistra (colonne da 450 a
// 730, raggio 30) piu' 10 px
const TOP_BUTTONS_RIGHT = 770;

// La cifra piu' larga col font corrente (i font non sono a spaziatura fissa)
function widestDigit(d) {
  let best = "0", bw = -1;
  for (const ch of "0123456789") { const cw = d.stringWidth(ch); if (cw > bw) { bw = cw; best = ch; } }
  return best;
}

// objective_button [C]: il riquadro degli obiettivi in alto a destra (O lo
// nasconde). Creato dal manager in match, da dialogo_1_2 e dialogo_2_5.
// [§9.76] gli obiettivi del livello 5, per fase (levels.js, enemyManagerLv5)
const LV5_GOALS = ["Drive back the enemy attack", "Chase the enemy back to their city", "Fall back and find stone",
                   "Build a fortress", "Destroy the enemy city ({n} buildings left)"];

// [§9.102] la spunta verde degli obiettivi completati: due tratti, larga
// CHECK_W px col margine, centrata in altezza su (x, cy)
const CHECK_W = 32, DONE_ALPHA = 0.4, CHECK_GREEN = 0x3caa32; // BGR di (50, 170, 60)
// [§9.116, domanda dell'autore: "gli obiettivi secondari come li
// indichiamo?"] Un obiettivo facoltativo (4o campo della riga: true) comincia
// con "Facoltativo:", sta dopo quelli obbligatori ed e' scritto piu' tenue
// (OPT_ALPHA, fra il testo normale, 0.75, e quello completato), come il suo
// rombo nella minimappa (minimap.js, piu' tenue se facoltativo)
const OPT_ALPHA = 0.55;
// [§9.286, richiesta dell'autore] il disegno dell'autore (ico_spunta, verde),
// largo CHECK_ICON px al posto dei due tratti; i tratti restano se mancasse
const CHECK_ICON = 22;
function checkMark(d, x, cy) {
  if (d.a && d.a.sprites && d.a.sprites.ico_spunta) {
    const k = CHECK_ICON / 64;
    d.spriteExt("ico_spunta", 0, x + 10, cy, k, k, 0, c.white, 0.9);
    d.setAlpha(1);
    return;
  }
  d.setAlpha(0.9);
  d.lineWidthColour(x, cy, x + 7, cy + 7, 4, CHECK_GREEN, CHECK_GREEN);
  d.lineWidthColour(x + 6, cy + 7, x + 19, cy - 8, 4, CHECK_GREEN, CHECK_GREEN);
}

// [§9.172] Le righe degli obiettivi della room: [y, testo, completato,
// facoltativo], i testi che contano solo per la larghezza (sizing) e quante
// righe (nobs). Le usano il disegno (d: col font per misurare le cifre) e il
// suono degli obiettivi (d null: le cifre come sono)
const digitsOf = (d) => {
  if (!d) return (v) => String(v);
  d.setFont("overdue");
  const wide = widestDigit(d);
  return (v) => wide.repeat(String(v).length);
};
export function objectiveLines(w, d) {
  const g = w.g;
  let nobs = w.room === "match" ? 4 : 3;
  const mmss = (steps) => { const t = Math.ceil(steps / 60); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  // [y, testo, completato (prima: la y della barra), facoltativo (§9.116)]
  const lines = [];
  // [§9.22] testi che contano solo per la larghezza del riquadro (non si
  // disegnano): le righe con i numeri che cambiano, coi numeri piu' larghi
  const sizing = [];
  if (w.room === "match") {
    lines.push([58, tr("Survive for the most time possible")]);
    lines.push([88, tr("Destroy the enemy secondary bases ({n}/3)", { n: g.basidistrutte })]);
    lines.push([118, tr("Survival time: {h} hrs {m} min {s} sec", { h: g.hours, m: g.minutes, s: g.seconds })]);
    lines.push([148, tr("Number of waves: {n}", { n: g.waves })]);
  }
  if (w.room === "lvl01") {
    lines.push([58, tr("Reach the northern gates and escape the city")]);
    if (g.dialogochest === 1) lines.push([88, tr("Destroy the chests to gather resources")]);
    if (g.lvl01_gate === 1) lines.push([118, tr("Use the barracks to train more soldiers")]);
  }
  if (w.room === "lvl02") {
    lines.push([58, tr("Free the villages under attack ({n}/7)", { n: g.liberati }), g.liberati === 7 ? 43 : 0]);
    lines.push([88, tr("Use the freed peasants to build your base")]);
    lines.push([118, tr("Destroy all the enemy buildings"), w.number("enemy_build") === 0 ? 103 : 0]);
  }
  // [§9.11] livello 3: prima il villaggio, poi il conto alla rovescia,
  // la vita del monastero e (saputo da dove vengono) la base nemica
  if (w.room === "lvl03") {
    const L = g.l3 || { phase: 0 };
    if (L.phase !== 2) lines.push([58, tr("Follow the road to reach the village")]);
    else {
      lines.push([58, tr("Defend the monastery: {t}", { t: mmss(L.left) })]);
      lines.push([88, tr("Monastery: {life} / {slife} (lost below half)", { life: L.life, slife: L.slife })]);
      // [§9.22, richiesta dell'autore] la larghezza non segue la vita
      // del monastero (che cala in fretta: il riquadro si allargava e
      // stringeva di continuo) ne' il conto alla rovescia: la si misura
      // con tutte le cifre alla cifra piu' larga del font, la vita con
      // quante ne ha la vita massima
      const digits = digitsOf(d);
      sizing.push(tr("Defend the monastery: {t}", { t: digits(99) + ":" + digits(99) }));
      sizing.push(tr("Monastery: {life} / {slife} (lost below half)", { life: digits(L.slife), slife: digits(L.slife) }));
      if (L.baseKnown) {
        const done = w.number("enemy_caserma") + w.number("enemy_stalla") === 0;
        lines.push([118, tr("Destroy the enemy barracks and stables"), done ? 103 : 0]);
      }
    }
  }
  // [§9.52] livello 4: il ponte (con l'avanzamento), la base nord
  // (facoltativo), e a ponte riparato il centro nemico
  if (w.room === "lvl04") {
    const L = g.l4 || { phase: 0, bridge: 0, north: 0 };
    lines.push([58, tr("Repair the bridge ({p}%)", { p: L.bridge }), L.phase === 1 ? 43 : 0]);
    sizing.push(tr("Repair the bridge ({p}%)", { p: 100 }));
    // [§9.116] il facoltativo dopo gli obbligatori
    if (L.phase === 1) lines.push([88, tr("Destroy the enemy town hall across the river")]);
    lines.push([L.phase === 1 ? 118 : 88, tr("Optional: destroy the enemy camp in the north-east"), L.north ? 73 : 0, true]);
  }
  // [§9.76] livello 5: l'obiettivo di prima (barrato) e quello di ora
  if (w.room === "lvl05") {
    const L = g.l5 || { phase: 0, left: 0 };
    const goal = (k) => k === 4 ? tr("Destroy the enemy city ({n} buildings left)", { n: L.left }) : tr(LV5_GOALS[k]);
    if (L.phase > 0) lines.push([58, goal(L.phase - 1), 43]);
    lines.push([L.phase > 0 ? 88 : 58, goal(L.phase)]);
    if (L.phase === 4) sizing.push(tr("Destroy the enemy city ({n} buildings left)", { n: 88 }));
  }
  // [§9.101] livello 6: le pattuglie; poi il conto alla rovescia e le
  // torri recuperate; poi la colonna e quanti hanno passato il ponte
  if (w.room === "lvl06") {
    const L = g.l6 || { phase: 0, patrols: 3, patrolsLeft: 3, towers: 0, towersOk: 0 };
    // [§9.116, segnalazione dell'autore] le torri non servono per vincere:
    // obiettivo facoltativo (spuntato se le si recuperano tutte)
    const towers = (y) => lines.push([y, tr("Optional: recover the towers, repair them above 60% ({n}/{m})", { n: L.towersOk, m: L.towers }),
                                      L.towers > 0 && L.towersOk >= L.towers ? 1 : 0, true]);
    const digits = digitsOf(d);
    if (L.phase === 0) {
      lines.push([58, tr("Defeat the enemy patrols ({n}/{m})", { n: L.patrols - L.patrolsLeft, m: L.patrols })]);
    } else if (L.phase === 1) {
      lines.push([58, tr("Defeat the enemy patrols ({n}/{m})", { n: L.patrols, m: L.patrols }), 43]);
      lines.push([88, tr("The enemy column arrives in {t}", { t: mmss(L.left) })]);
      sizing.push(tr("The enemy column arrives in {t}", { t: digits(99) + ":" + digits(99) }));
      towers(118);
    } else {
      lines.push([58, tr("Stop the enemy column ({n} soldiers left)", { n: L.colLeft })]);
      sizing.push(tr("Stop the enemy column ({n} soldiers left)", { n: digits(L.colN || 50) }));
      lines.push([88, tr("Soldiers across the bridge: {n} (defeat above {m})", { n: L.passed, m: L.max })]);
      towers(118);
    }
    sizing.push(tr("Optional: recover the towers, repair them above 60% ({n}/{m})", { n: digits(L.towers), m: digits(L.towers) }));
  }
  // [§9.178] livello 7: la citta', le macchine, la porta, la cima
  if (w.room === "lvl07") {
    const L = g.l7 || { phase: 0 };
    if (L.gateDown) {
      lines.push([58, tr("Break down the city gate"), 43]);
      lines.push([88, tr("Reach the highest point of the city")]);
    } else if (L.freed) {
      lines.push([58, tr("Break down the city gate with the siege engines ({n} left)", { n: L.machines })]);
      sizing.push(tr("Break down the city gate with the siege engines ({n} left)", { n: 88 }));
    } else {
      lines.push([58, tr("Slip through the fog and reach the enemy city"), L.gateSeen ? 43 : 0]);
      if (L.gateSeen) lines.push([88, tr("Find siege engines to break down the gate")]);
    }
  }
  // [§9.260] livello 8: le razzie, i due castelli della base, l'oro del
  // castello delle miniere (facoltativo)
  if (w.room === "lvl08" && g.l8) {
    const L = g.l8, digits = digitsOf(d);
    lines.push([58, tr("Raid the enemy: kill workers, destroy houses, granaries, storehouses and fields")]);
    lines.push([88, tr("Destroy the two castles of the enemy base ({n}/{m})", { n: L.goalN - L.goalLeft, m: L.goalN }), L.goalN && !L.goalLeft ? 73 : 0]);
    if (L.goldN) {
      lines.push([118, tr("Optional: plunder the gold of the castle by the mines ({n}/{m})", { n: L.goldN - L.goldLeft, m: L.goldN }), L.goldLeft ? 0 : 1, true]);
      sizing.push(tr("Optional: plunder the gold of the castle by the mines ({n}/{m})", { n: digits(L.goldN), m: digits(L.goldN) }));
    }
  }
  // [§9.274] livello 9: i due valichi, i due conti alla rovescia
  if (w.room === "lvl09" && g.l9) {
    const L = g.l9, held = (L.owners || []).filter((o) => o === "p").length, foe = (L.owners || []).filter((o) => o === "e").length;
    lines.push([58, tr("Destroy the enemy towers on the two passes and build your own ({n}/2 passes held)", { n: held }), held === 2 ? 43 : 0]);
    lines.push([88, L.pRun ? tr("Hold both passes: {t} left", { t: clock(L.pLeft) }) : tr("Hold both passes for 15 minutes")]);
    lines.push([118, L.eRun ? tr("The enemy holds both passes: defeat in {t}", { t: clock(L.eLeft) }) : tr("The enemy holds {n}/2 passes", { n: foe })]);
    sizing.push(tr("Hold both passes: {t} left", { t: "88:88" }), tr("The enemy holds both passes: defeat in {t}", { t: "88:88" }));
  }
  // [§9.118] schermaglia: la condizione di vittoria, la tregua, il tempo
  // e (a punteggio) il punteggio dei due
  if (isSkirmish(w.room) && g.sk) {
    const S = g.sk, t = elapsed(g);
    const goal = { conquest: "Destroy all the enemy buildings", townhall: "Destroy the enemy town hall" }[S.victory]
      || "Have the higher score when time runs out";
    lines.push([58, tr(goal)]);
    let y = 88;
    const hms = (sec) => Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    if (S.truce > 0 && t < S.truce * 60) { lines.push([y, tr("Truce: {t}", { t: hms(S.truce * 60 - t) })]); y += 30; }
    const mins = { score20: 20, score40: 40, score60: 60 }[S.victory];
    if (mins) {
      lines.push([y, tr("Time left: {t}", { t: hms(Math.max(0, mins * 60 - t)) })]); y += 30;
      lines.push([y, tr("Score: you {a}, the enemy {b}", { a: skirmishScore(w, "player"), b: skirmishScore(w, "cpu") })]);
    }
    // [§9.155] nella partita a due l'avversario e' l'altro giocatore
    const foe = S.pvp ? tr(w.mp && w.mp.local === 2 ? "Opponent: the red player" : "Opponent: the blue player")
      : tr("Enemy: {d}, {s}", { d: tr(SK_OPTIONS.difficulty.names[S.difficulty]), s: tr(SK_OPTIONS.style.names[S.style]) });
    lines.push([mins ? y + 30 : y, foe]);
    nobs = lines.length; // §9.122: il riquadro alto quanto le righe
  }
  return { lines, sizing, nobs };
}

// [§9.172, richiesta dell'autore] Il suono degli obiettivi ("obiettivo"):
// quando ne compare uno nuovo o se ne raggiunge uno, anche in parte (gli
// ostaggi del livello 2, 3/7). Dalle righe del riquadro (objectiveLines):
// per ognuna la chiave (il testo con le cifre tolte: i conti alla rovescia,
// le vite, le percentuali cambiano senza che succeda niente), se e'
// spuntata e il conto "(n/m)" se c'e'. Suona se c'e' una chiave nuova, una
// riga appena spuntata o un "(n/m)" salito. La firma sta in g.objSig (si
// salva con la partita: caricarla non suona; fuori dall'impronta, snapshot.js:
// dipende dalla lingua di chi guarda), con la lingua: cambiata la lingua
// cambiano i testi, e si ricomincia senza suonare.
export function objectiveSignature(lines) {
  return lines.map(([, text, done]) => {
    const m = /\((\d+)\/(\d+)\)/.exec(text);
    return [text.replace(/\d+/g, "#"), done ? 1 : 0, m ? Number(m[1]) : -1];
  });
}
export function objectiveNews(before, now) {
  const old = new Map(before.map((r) => [r[0], r]));
  return now.some(([key, done, n]) => {
    const o = old.get(key);
    return !o || (done && !o[1]) || (n > o[2] && o[2] >= 0);
  });
}
// quante volte (passi) si ricalcola: le righe cambiano di rado
const OBJ_EVERY = 10;
// i primi passi della room: gli obiettivi che ci sono gia' non suonano
const OBJ_QUIET = 60;

// [§9.347, richiesta dell'autore: "un riquadro obiettivi collassabile in un
// pulsante, on gli obiettivi si vedono estesi, off si vede solo il pulsante
// che rimane in alto a destra. Quando sono estesi il pulsante e' nascosto
// ed e' cliccabile per collassarla tutta la finestra"] g.obj (O, gia'
// dell'originale) e' acceso o chiuso; chiuso resta il pulsante OBJ_BTN
// (accanto a quello della pausa, alla fine destra del riquadro), che lo
// riapre; aperto un clic in tutto il riquadro lo chiude. objectiveRect: la
// zona cliccabile di adesso (app.js: ci prende il clic e non lo passa al
// mondo), null senza obiettivi. Un obiettivo nuovo col riquadro chiuso fa
// pulsare il pulsante (OBJ_PULSE passi).
export const OBJ_BTN = (W) => [W - 190, 20, W - 120, 80];
const OBJ_PULSE = 300;
export function objectiveRect(w, W) {
  if (w.room === "menu" || !w.number("objective_button")) return null;
  if (w.number("victory_manager") || w.number("gameover_manager")) return null;
  return w.g.obj === 1 ? w._objBox || null : OBJ_BTN(W);
}

// [§9.352, richiesta dell'autore: "se il gioco ha una risoluzione tale per cui
// ci sia un overlap tra obiettivi e pulsanti a sinistra facciamo che di
// default parte gia' collassato"] il riquadro aperto (da W-520) arriverebbe
// sopra i pulsanti in alto a sinistra (fino a TOP_BUTTONS_RIGHT): sotto 1290
// px di larghezza la partita comincia col riquadro chiuso nel suo pulsante
export const objOverlaps = (W) => W - 520 < TOP_BUTTONS_RIGHT;

export function objectiveButton() {
  return {
    create(i, w) {
      i.sprite_index = null;
      // (§9.352; g.obj e' dell'interfaccia, UI_GLOBALS. La vista prende la
      // sua misura dopo la room, app.js resize: intanto quella della finestra)
      const W = (w.cam && w.cam.cssW) || (typeof window !== "undefined" ? window.innerWidth : 0);
      if (W && objOverlaps(W)) w.g.obj = 0;
    },
    step(i, w) {
      if (w._stepNo % OBJ_EVERY !== 0) return;
      const g = w.g;
      if (w.number("victory_manager") || w.number("gameover_manager")) return;
      const lang = getLanguage(), sig = objectiveSignature(objectiveLines(w, null).lines);
      const prev = g.objSig;
      g.objSig = { lang, sig };
      if (!prev) { if (w._stepNo > OBJ_QUIET && sig.length) { audio.play("obiettivo"); w._objNews = w._stepNo; } return; }
      if (prev.lang === lang && objectiveNews(prev.sig, sig)) { audio.play("obiettivo"); w._objNews = w._stepNo; } // (§9.347: e il pulsante pulsa)
    },
    drawGUI(i, w, d) {
      const g = w.g, W = w.cam.cssW;
      // [§9.27] non sopra le schermate di vittoria e di sconfitta
      if (w.number("victory_manager") || w.number("gameover_manager")) return;
      if (g.obj !== 1) { // ([§9.347] chiuso: il pulsante, con la bandiera)
        w._objBox = null;
        const [x1, y1, x2, y2] = OBJ_BTN(W), news = w._objNews !== undefined && w._stepNo - w._objNews < OBJ_PULSE;
        const pulse = news ? 0.5 + 0.5 * dsin((w._stepNo - w._objNews) * 0.15) : 0;
        d.setAlpha(w._objHover ? 0.99 : 0.69 + 0.3 * pulse);
        d.roundrectColourExt(x1, y1, x2, y2, 60, 60, c.white, c.white, false);
        d.setAlpha(1);
        d.spriteExt("ico_bandiera", 0, (x1 + x2) / 2 - 2, (y1 + y2) / 2, 0.75, 0.75, 0, c.white, 0.85);
        return;
      }
      const { lines, sizing, nobs } = objectiveLines(w, d);
      // il riquadro dell'originale (da W-520 a W-120, testo da W-500) si
      // allarga verso sinistra se un testo tradotto non ci sta.
      // [§9.27] ma non sopra i pulsanti in alto a sinistra (costruzione,
      // produzione, comportamento: fino a TOP_BUTTONS_RIGHT): oltre, le righe
      // vanno a capo e il riquadro cresce in altezza (in spagnolo copriva
      // l'ultima colonna dei pulsanti). Sugli schermi stretti, dove gia'
      // l'originale li toccava, resta com'era.
      d.setFont("overdue");
      const maxW = Math.max(0, ...lines.map(([, s, done]) => d.stringWidth(s) + (done ? CHECK_W : 0)), ...sizing.map((s) => d.stringWidth(s)));
      const room = Math.max(0, W - 520 - TOP_BUTTONS_RIGHT);
      const ex = Math.min(Math.max(0, Math.ceil(maxW - 360)), room);
      const x = W - 500 - ex, wrapW = 360 + ex;
      const wrap = (s, done) => (d.stringWidth(s) > wrapW - (done ? CHECK_W : 0) ? d._lines(s, 30, wrapW - (done ? CHECK_W : 0)) : [s]);
      const extra = lines.reduce((n, [, s, done]) => n + wrap(s, done).length - 1, 0);
      d.setAlpha(w._objHover ? 0.8 : 0.69); // (§9.347: col puntatore sopra un po' piu' chiaro: un clic lo chiude)
      d.roundrectColourExt(W - 520 - ex, 20, W - 120, 38 + 30 * nobs + 30 * extra, 60, 60, c.white, c.white, false);
      w._objBox = [W - 520 - ex, 20, W - 120, 38 + 30 * nobs + 30 * extra]; // §9.347: la zona che lo chiude
      w._objLeft = W - 520 - ex; // §9.27: il suggerimento sugli obiettivi gli sta accanto (hints.js)
      w._objBottom = 38 + 30 * nobs + 30 * extra; // §9.81: e quello sugli inattivi sotto
      d.setFont("GUI_1");
      d.setColour(c.black);
      d.setValign("bottom");
      d.setHalign("left");
      d.setAlpha(0.75);
      d.setFont("overdue");
      // [§9.102, richiesta dell'autore] l'obiettivo completato non e' piu'
      // barrato (la barra nera non gli piaceva): il testo in trasparenza e una
      // spunta verde accanto, dopo l'ultima riga
      let down = 0;
      for (const [y, str, done, opt] of lines) {
        const pieces = wrap(str, done);
        pieces.forEach((piece, k) => {
          d.setAlpha(done ? DONE_ALPHA : opt ? OPT_ALPHA : 0.75);
          d.text(x, y + down, piece);
          if (done && k === pieces.length - 1) checkMark(d, x + d.stringWidth(piece) + 10, y + down - 13);
          down += 30;
        });
        down -= 30;
      }
      d.setAlpha(0.75);
      d.setFont("GUI_1");
      d.setValign("middle");
      d.setAlpha(1);
    },
  };
}
