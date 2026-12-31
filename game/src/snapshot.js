// Lo stato di una partita, da salvare e da rimettere al suo posto
// (save.js scrive e legge il formato). Cosa c'e':
// - le istanze del mondo, nell'ordine di creazione (conta: ordine degli
//   eventi e delle ricerche), con l'id successivo;
// - global.* (g), gli allarmi del manager (notte, pioggia, orologio...),
//   la sua dissolvenza della nebbia e il sistema della pioggia;
// - la griglia dei costi, quella delle porte e quella degli ostacoli fissi
//   (pathing.js), la griglia
//   della scoperta della nebbia (fog.js; vista e ombra si ricalcolano a
//   ogni disegno), i sistemi di particelle con le particelle vive e i semi
//   della semina; [§9.399] erba, grano, fiori e schiuma no: di ogni gruppo
//   il numero da cui ricresce uguale (plants.js);
// - posizione e zoom della view.
// Non ci sono: comportamenti, asset, indici (byName, griglia delle celle:
// si ricostruiscono), lo stato del puntatore e della tastiera.

import { Alarms } from "./alarms.js";
import { encodeGraph, decodeGraph, SAVE_VERSION } from "./save.js";
import { simRngState, simRngRestore } from "./rng.js"; // §9.152
import { isUiObject, indexNames } from "./world.js"; // §9.152
import { plantsState, plantsRestore } from "./effects.js"; // §9.399

const isInstance = (o) => typeof o.object === "string" && typeof o.id === "number" && o.alarm instanceof Alarms;
const OPTS = { isInstance, skipInstanceKeys: ["parents", "cells", "_qs", "steerField", "chaseFf", "lmc", "_far", "_bb", "_tStep", "_tSum", "_trk", "_slot", "edgeT",
                                         "grass_rows", "crop_rows"], classes: { Alarms }, roundKeys: ["parts"] };

export function captureGame({ world, g, manager, path, fog, cam, room }) {
  const P = world.particles;
  P.syncAll(); // §9.373: le eta' dei sistemi fermi
  const plants = plantsState(world); // §9.399
  const state = encodeGraph({
    instances: world.instances.filter((i) => i.alive && !i.fx), // §9.152: non le cosmetiche
    nextId: world.nextId,
    fxNextId: world.fxNextId, // §9.152
    // [§7.10] il contatore dei passi: le attese scritte come "fino al passo
    // N" (reposAt, rallyTry, meleeRoute) dopo un caricamento ripartivano da 0
    stepNo: world._stepNo,
    seeds: world.seeds || null,
    seedEmitter: world.seedEmitter || null,
    g,
    manager: { al: manager.al, fogalpha: manager.fogalpha, rain: manager.rain, overcast: world.overcast, // §9.92: overcast
               dayLen: manager.dayLen }, // §9.143 (la musica: quanto e' avanzato il giorno)
    path: { cost: path.cost, enemyBlock: path.enemyBlock, enemyPass: path.enemyPass, solid: path.solid },
    fog: { explored: fog.explored },
    particles: { systems: P.systems.filter((s) => !plants.own.has(s)), seq: P.seq },
    plants: plants.list,
    cam: { x: cam.x, y: cam.y, scaleview: cam.scaleview },
    rng: simRngState(), // §9.152: la sequenza della partita riprende uguale
  }, OPTS);
  return { game: "535", v: SAVE_VERSION, room, date: Date.now(), state };
}

// [§9.152, multiplayer, fase 1] L'impronta della partita: un hash (FNV-1a a
// 32 bit, due volte con semi diversi) dello stato che due browser della
// stessa partita in rete devono avere uguale. Fuori: quello di chi guarda
// (particelle, nebbia di guerra, telecamera e zoom, il puntatore), le
// istanze cosmetiche (fx) e quelle dell'interfaccia che seguono la vista
// (pulsanti, dialoghi, suggerimenti).
// le chiavi di global che sono dell'interfaccia di chi guarda
export const UI_GLOBALS = ["scaleview", "sz", "sele", "multi", "startx", "starty", "enemyhover", "hover", "mouse_x", "mouse_y",
                           "alarms", "alarmhint", // gli allarmi d'attacco della minimappa (attackalarm.js)
                           // [§9.154, fase 2, passo 2] la selezione e' di chi guarda: in rete ognuno ha
                           // la sua; i contatori dei selezionati
                           "sel", "milsel", "firesel", "arcsel", "siegsel", "selected",
                           // il puntatore sopra una risorsa, un cantiere, un campo, una torre (il cerchio)
                           "alberhover", "minierahover", "stonehover", "farmhover", "buildhover", "preshover",
                           // V tenuto, minimappa, obiettivi, suggerimenti accesi (tasti di chi guarda)
                           "visia", "minim", "obj", "hint",
                           // [§9.165] le volte dei suggerimenti: nascono per chi guarda (con H acceso,
                           // nessun altro aperto), non sono della partita
                           "multihint", "woodhint", "goldhint", "stonehint", "foodhint", "casahint", "firehint",
                           "attackhint", "presidiohint", "nighthint", "resourcehint", "hintata",
                           "tr", // §9.371: i contatori dei trofei (trophies.js)
                           "objSig"]; // §9.172: le righe degli obiettivi viste da chi guarda (endgame.js)
// [§9.154] i campi delle istanze che sono della selezione di chi guarda (il
// selezionato, il doppio clic in corso, il gruppo di controllo)
export const SELECTION_KEYS = ["selected", "dcAt", "assi", "_mouseOver", // (e il puntatore sopra l'istanza)
                               "alLife", "_fogStamp"]; // §9.155: gli allarmi della minimappa e la nebbia di chi guarda
// i campi delle istanze che tengono stato grafico (particelle di fuoco,
// germogli; erba e righe del grano sono gia' in OPTS): diversi con le opzioni grafiche di chi guarda
const VISUAL_KEYS = ["fire_ps", "fire_emitter", "fire_part", "grass_system",
                     "grass_emitter", "skRain", "skRainPs",
                     "leafHit"]; // §9.155: le foglie del colpo, solo sugli alberi sullo schermo di chi guarda
const HASH_OPTS = { ...OPTS, skipInstanceKeys: [...OPTS.skipInstanceKeys, "hover", "hov", ...VISUAL_KEYS, ...SELECTION_KEYS] };
export function stateParts({ world, g, manager, path }) {
  const gg = {};
  for (const k of Object.keys(g)) if (!UI_GLOBALS.includes(k)) gg[k] = g[k];
  return {
    instances: world.instances.filter((i) => i.alive && !i.fx && !i.ui),
    nextId: world.nextId, stepNo: world._stepNo, g: gg,
    manager: { al: manager.al, overcast: world.overcast, rain: manager.rain ? manager.rain.level ?? 1 : 0 },
    path: { cost: path.cost, enemyBlock: path.enemyBlock, enemyPass: path.enemyPass, solid: path.solid },
    rng: simRngState(),
  };
}
export function stateHash(refs) {
  const s = JSON.stringify(encodeGraph(stateParts(refs), HASH_OPTS));
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}
// lo stato in chiaro per trovare dove due partite divergono (le prove)
export const stateDump = (refs) => encodeGraph(stateParts(refs), HASH_OPTS);

// Rimette lo stato in un mondo appena creato (prima dei Create della room,
// che non girano: le istanze arrivano gia' fatte).
export function restoreGame(data, { world, g, manager, path, fog, cam }) {
  const objects = world.objects;
  const s = decodeGraph(data.state, {
    ...OPTS,
    instance: (o) => {
      const def = objects[o.object];
      if (!def) throw new Error("oggetto sconosciuto nel salvataggio: " + o.object);
      o.parents = def.parents;
      o.cells = null;
      o.ui = isUiObject(o.object, def.parents); // §9.152
    },
  });
  for (const k of Object.keys(g)) delete g[k];
  Object.assign(g, s.g);
  world.instances = s.instances;
  world.nextId = s.nextId;
  world.fxNextId = s.fxNextId; // §9.152
  world._stepNo = s.stepNo;
  simRngRestore(s.rng); // §9.152
  world.byName = new Map();
  world.grid = new Map();
  for (const i of world.instances) {
    for (const n of indexNames(i)) { // §9.154
      let l = world.byName.get(n);
      if (!l) world.byName.set(n, (l = []));
      l.push(i);
    }
    world.moved(i);
  }
  world.invalidateQueries(); // §6.3: nessuna risposta ricordata di prima
  if (s.seeds) world.seeds = s.seeds;
  if (s.seedEmitter) world.seedEmitter = s.seedEmitter;
  manager.al = s.manager.al;
  manager.fogalpha = s.manager.fogalpha;
  manager.rain = s.manager.rain;
  manager.dayLen = s.manager.dayLen; // §9.143
  world.overcast = s.manager.overcast; // §9.92
  world.twilight = manager.twilight(); // §9.88: la visuale del crepuscolo gia' al primo disegno
  path.cost.set(s.path.cost);
  path.enemyBlock.set(s.path.enemyBlock);
  path.enemyPass.set(s.path.enemyPass); // §9.75
  path.restoreSolid(s.path.solid);
  fog.explored.set(s.fog.explored);
  const P = world.particles;
  P.systems = s.particles.systems;
  P.seq = s.particles.seq;
  plantsRestore(world, s.plants || []); // §9.399 (la 0.2631 le aveva fra i sistemi)
  P.count = P.systems.reduce((n, ps) => n + ps.parts.length, 0);
  cam.scaleview = s.cam.scaleview;
  cam.centerFirst = false; // §9.107: la view salvata, cosi' com'era
  cam.zoomTarget = null; // §9.83: uno zoom in corso al caricamento si ferma
  cam.x = s.cam.x;
  cam.y = s.cam.y;
}
