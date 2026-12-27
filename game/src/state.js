import { ZOOM_DEFAULT } from "./camera.js";
import { simRandom } from "./rng.js"; // §9.152
import { newTally } from "./trophies.js"; // §9.371
// Le variabili global.* dell'originale che servono ai sistemi portati
// finora. I nomi restano quelli di GameMaker per poterli ritrovare in src/.
// Valori iniziali da manager Create [C], salvo dove l'autore ha deciso
// diversamente (STUDIO.md §0.10, §0.15).

export function newGlobals(room) {
  const g = {
    // risorse [Deviazione decisa dall'autore: manager Create aveva valori di
    // test 10000/5000/5000/0 e popcap 990; quelli giusti sono 100/50/50/0 e
    // popcap 0. Nel livello 2 il popcap 30 arriva vinta la battaglia
    // iniziale: levels.js, LV2_FIRST]
    food: 100, wood: 50, gold: 50, stone: 0,
    pop: 0, popcap: 0,
    // [§9.44] le scorte, la popolazione e i contatori del nemico che ha un
    // centro (economy.js); idle si tiene ma non si usa
    en: { food: 0, wood: 0, gold: 0, stone: 0, pop: 0, idle: 0 },
    frame: 0,
    idle: 0,        // civili inattivi
    sele: 0,        // 1 con Ctrl, -1 con Alt (manager KeyPress_Control/Alt)
    sel: 0,         // selezionati
    milsel: 0,      // selezionati non civili
    multi: 0, startx: 0, starty: 0,
    scaleview: ZOOM_DEFAULT, // §9.107
    // [§9.165, richiesta dell'autore] i suggerimenti accesi solo nel
    // tutorial (match); negli altri livelli e nelle schermaglie spenti, si
    // accendono con H o dal menu di pausa
    hint: room === "menu" ? 3 : room === "match" ? 1 : 0,
    obj: 1,
    fogville: 1,    // nebbia attiva (trucco Ctrl+V+Canc la spegne)
    visia: 0,       // V tenuto: abilita i trucchi
    night: 0,
    raining: 0,
    // [§9.90, richiesta dell'autore] il vento della partita (0-1, a caso):
    // nuvole piu' o meno veloci, erba e fiori che ondeggiano di piu',
    // pioggia piu' inclinata (ambience.js windLevel). Solo estetico
    wind: simRandom(),
    sz: 30,         // scala della minimappa: 1 px di minimappa = sz px di room
    minim: 1,       // minimappa visibile
    fps_show: 0,
    victory: 0, gameover: 0,
    seconds: 0, minutes: 0, hours: 0,
    debugging: 0, debug_code: 0,
    order: 1000,    // contatore per "ordo", la precedenza fra unita' (manager Create)
    firesel: 0, arcsel: 0, siegsel: 0,
    multihint: 0, enemyhover: 0,
    // manager Create: un suggerimento per tipo, una volta sola [C]
    woodhint: 0, goldhint: 0, stonehint: 0, foodhint: 0, casahint: 0, firehint: 0, attackhint: 0,
    presidiohint: 0, nighthint: 0, resourcehint: 0, hintata: 0,
    alarmhint: 0, alarms: { zones: [], seq: 0 }, // §9.108 (attackalarm.js)
    dialogoenemy1: 0,
    // campagna: global.unlock persistente (progress.js, caricato da app.js)
    campagna: 0, unlock: 1,
    // manager Create: livelli (tutorial di match, porte del livello 1,
    // liberazioni del livello 2) e casse del livello 1
    waves: 0, bloc1: 0, bloc2: 0, bloc3: 0, base1b: 7, base2b: 4, base3b: 7, base1d: 0, base2d: 0, base3d: 0,
    tr: newTally(), // [§9.371] i contatori dei trofei
    basidistrutte: 0, lvl01_gate: 0, liberati: 0, dialogochest: 0,
    // mouser Create: cosa c'e' sotto il puntatore (colore del cerchio)
    minierahover: 0, alberhover: 0, farmhover: 0, stonehover: 0, buildhover: 0, preshover: 0,
  };
  // [§9.14, richiesta dell'autore] nei livelli 2 e 3 niente suggerimenti
  // sulla notte e sulla selezione multipla: "gia' visti"
  if (room === "lvl02" || room === "lvl03") { g.nighthint = 1; g.multihint = 1; }
  return g;
}
