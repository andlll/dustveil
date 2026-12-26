// L'editor di mappe (STUDIO.md §9.180, ?room=editor).
//
// Richiesta dell'autore (22 novembre 2026), dal suo disegno: un editor di
// mappe dentro il gioco, dal menu "Giocatore singolo" -> "Editor di mappe"
// (sotto "Schermaglia"), che faccia piu' o meno quello che oggi si fa con
// Tiled e il kit (§9.1-§9.3, §9.97-§9.101). L'interfaccia del disegno:
// - una colonna a sinistra con gli strumenti: sposta (copia e incolla,
//   specchia, elimina), polilinea (fiumi, strade), pennello d'area (boschi,
//   texture), inserisci (unita', risorse, edifici...); sotto, staccate, le
//   azioni sulla mappa: nuova, apri, salva, prova, impostazioni (CPU,
//   descrizione e informazioni della mappa);
// - in basso un riquadro con lo strumento scelto (le sue opzioni).
//
// La mappa dell'editor e' uno scenario ("535-scenario", §9.3): lo stesso
// formato degli scenari del gioco (scenari/, da tools/24) e che il gioco carica
// (tools/07_scene.py), cosi' una mappa fatta qui e una fatta in Tiled sono
// la stessa cosa.
//
// [§9.180] Primo passo, lo scheletro: la mappa vuota (green1, 6000 x 6000),
// la vista che scorre (frecce, tasto centrale o Spazio + trascina) e lo zoom
// con la rotella attorno al puntatore, la colonna e il riquadro. Gli
// strumenti si scelgono (clic o tasti 1-4) ma non fanno ancora niente. Esc o
// il cerchio in alto a destra tornano al menu.
// [§9.181, decisione dell'autore: "Tiled era un esempio, facciamo la cosa
// piu' comoda per noi"] Secondo passo, la mappa vera: disegnata col motore
// del gioco (un World senza comportamenti, solo per disegnare: sprite in
// ordine di depth, il suolo cotto coi fiumi, le strade, i ponti e le macchie,
// le macchie d'erba e di fiori con le loro particelle), anche da lontano (il
// suolo a risoluzione ridotta, ground.js lodFor). "Apri mappa" apre le mappe
// del gioco come punto di partenza.
// [§9.182, decisioni dell'autore] l'editor e' per i giocatori e fa mappe da
// schermaglia: "Apri mappa" offre solo le cinque schermaglie, come modelli
// per una mappa nuova (i livelli della campagna non si toccano). Terzo
// passo: "Inserisci" (la tavolozza degli oggetti della schermaglia,
// editmap.js CATALOG, col fantasma sotto il puntatore), "Sposta" (scegliere
// con un clic o un riquadro, trascinare, copia e incolla, specchia,
// elimina), annulla e ripeti, "Nuova mappa" (vuota), e la conferma prima di
// perdere le modifiche. La mappa e le modifiche stanno in editmap.js.
// [§9.184] Quarto passo: salva (nel browser, IndexedDB, e su file
// ".dvmap": mapstore.js) e apri (le proprie mappe, i modelli, un file, con
// la convalida di mapfile.js validateMap), le impostazioni (nome,
// descrizione, misure, sfondo, CPU con la "statica", simmetria) in pannelli
// HTML (caselle di testo vere), e la simmetria in tutti i comandi di
// "Inserisci" e "Sposta".
// [§9.185] Quinto passo: il pennello (boschi e texture, editbrush.js) e la
// copertina della mappa nelle impostazioni.
// [§9.186, richieste dell'autore] il pennello e' un ovale assonometrico (ISO,
// come il suolo); la simmetria e' un'impostazione degli strumenti (Sposta,
// Inserisci, Pennello: una riga in fondo al riquadro), non della mappa;
// difficolta' e stile della CPU anche "a scelta del giocatore".
// [§9.187] Sesto passo: la polilinea (fiumi e strade; i ponti no, per ora);
// niente titolo in alto; con la mappa cambiata, prima di uscire (o di
// aprirne un'altra) "Salvare le modifiche?".
// [§9.188] Settimo passo: i file come salvataggio vero (la mappa resta
// collegata al suo file, Ctrl+S lo riscrive oltre al browser; "Salva con
// nome" dove si puo', se no il download) e "Prova mappa" (la mappa giocata
// come schermaglia, "custom" in app.js, poi di nuovo l'editor com'era).
//
// Un ciclo suo, senza partita (app.js passa qui prima di crearla):
// renderer, atlas, input e ciclo sono quelli del gioco.

import { c, mergeColour } from "./colours.js";
import { tr, t } from "./i18n.js";
import { Input } from "./input.js";
import { Loop } from "./loop.js";
import { Draw } from "./draw.js";
import { lodFor } from "./ground.js";
import { drawSprite } from "./sprites.js";
import { SK_MAPS, SK_OPTIONS, loadSkirmish, optionLabel } from "./skirmish.js";
import { skForMap, registerImage } from "./skuser.js";
import { NetPanel } from "./netui.js";
import { setDomText } from "./domtext.js";
import { glowText, drawOptCard, rainCardStep, rainCardDraw } from "./menu.js"; // §9.311: i riquadri dei parametri
import { glassBackdrop } from "./glass.js"; // §9.203
import { dcos, dsin, dhypot } from "./dmath.js";
import { newMap, roomToScenario, validateMap, MAP_SIZE, mapSizeOk, MAP_BACKGROUNDS, MAP_OPTIONS, allChoice, SYMMETRY, NAME_MAX, DESC_MAX,
         testRoom, TEST_ROOM, sidesOk, SIDES, lockOf, lockOpens, isStart, FOG_SETTINGS, FOG_DEFAULTS, fogOf, fogDiff,
         GARRISON_SETTINGS, EDIT_SETTINGS, EDIT_DEFAULTS, settingsOf, settingsPatch } from "./mapfile.js"; // §9.243
import { EditScene, CATALOG, START, STARTS, SYSTEM, groupsFor, tightBounds, paletteItems, stylesOf, catalogObjects, allowedObjects,
         mirrorDelta, mirrorPoint, TREES, paletteCount, sideLook, boxTouches, boxInside, FLAG_SCALE, FAKE, fakeMark,
         FOG_OBJECTS, fogLook, FOG_SPAN } from "./editmap.js";
import { saveMap, listMaps, loadMap, deleteMap, openMapFile, makeCover, saveMapAs, writeMapFile, putService, takeService } from "./mapstore.js";
import { ISO, riverGeometry, riverCells, riverIn, isLake } from "./rivers.js";
import { MOD_ITEMS, MOD_PIECES, MOD_RAILS, modLayoutBest, expandModItems, bridgeGroups, bridgeCenter, restyleBridge, roadBridge, waterCrossings,
         waterOnly, styleOf, itemOfStyle } from "./modbridge.js"; // §9.245, §9.247, §9.253, §9.255 (§9.258: le ringhiere)
import { CINTA_SIDES, cintaNet, nextNodes, nodeNear, segmentAt, defaultFaces, placeGate, gateAt, gateEnds, underChain, wallBlocked, roadGates, mirrorChain, twinChain, isWoodChain, turretAt, mannedNodes, toggleArcher, filletAt, extendEnd } from "./editcinta.js"; // §9.337; §9.356: la palizzata
import { drawShadowsOf } from "./cinta.js"; // §9.337: le ombre delle mura
import { MOUNTAIN_STEPS, MOUNTAIN_LIMITS, MOUNTAIN_SKINS, crestProblem, baseProblem } from "./mountains.js"; // §9.214, §9.215 (§9.237: le pelli; §9.263: i limiti)
import { MEADOW_KEYS, MEADOW_LABEL, MEADOW_MAX, MEADOW_DEFAULT, MEADOW_LIMITS, meadowTotal } from "./meadows.js"; // §9.216
import { strokeOutlines, forestStep, TreeGrid, pointInPoly } from "./editbrush.js";
import { vrand } from "./rng.js";
import { Particles } from "./particles.js"; // §9.218: le icone dell'erba
import { MEADOW_PARTS } from "./effects.js"; // §9.218

// ----------------------------------------------------------------- vista

// La vista dell'editor: come la Camera del gioco (x, y, w, h in pixel di
// mappa, cssW e cssH della finestra), ma con lo zoom fra VIEW_MIN (piu'
// vicino che in partita) e VIEW_MAX (piu' lontano: la mappa intera, o
// quasi), e un margine fuori dalla mappa per arrivare ai bordi da sotto la
// colonna e il riquadro. scale: pixel di mappa per pixel CSS.
export const VIEW_MIN = 0.5, VIEW_MAX = 8, VIEW_MARGIN = 400; // §9.181: VIEW_MAX da 4 a 8 (la mappa intera)
export class EditorView {
  constructor(mapW, mapH) {
    Object.assign(this, { mapW, mapH, x: 0, y: 0, w: 1, h: 1, cssW: 1, cssH: 1, scale: 1.5 });
  }

  // la finestra cambia: il centro della vista resta dov'era
  resize(cssW, cssH) {
    const cx = this.x + this.w / 2, cy = this.y + this.h / 2;
    this.cssW = cssW; this.cssH = cssH;
    this.w = cssW * this.scale; this.h = cssH * this.scale;
    this.x = cx - this.w / 2; this.y = cy - this.h / 2;
    this.clamp();
  }

  centre(x, y) { this.x = x - this.w / 2; this.y = y - this.h / 2; this.clamp(); }

  // [§9.181] un'altra mappa (Apri)
  setMap(mapW, mapH) { this.mapW = mapW; this.mapH = mapH; this.clamp(); }

  toRoom(px, py) { return [this.x + px * this.scale, this.y + py * this.scale]; }

  // zoom attorno a un punto dello schermo: il punto della mappa sotto il
  // puntatore resta sotto il puntatore
  zoomAt(s, px, py) {
    const [rx, ry] = this.toRoom(px, py);
    this.scale = Math.min(VIEW_MAX, Math.max(VIEW_MIN, s));
    this.w = this.cssW * this.scale; this.h = this.cssH * this.scale;
    this.x = rx - px * this.scale; this.y = ry - py * this.scale;
    this.clamp();
  }

  // spostamento in pixel CSS (trascinando: la mappa segue il puntatore)
  pan(dx, dy) { this.x += dx * this.scale; this.y += dy * this.scale; this.clamp(); }

  // dentro la mappa piu' il margine; se la vista e' piu' grande, centrata
  clamp() {
    const M = VIEW_MARGIN;
    const fit = (v, size, room) => (size >= room + 2 * M ? (room - size) / 2 : Math.max(-M, Math.min(v, room + M - size)));
    this.x = fit(this.x, this.w, this.mapW);
    this.y = fit(this.y, this.h, this.mapH);
  }
}

// ------------------------------------------------------------ interfaccia

// Gli strumenti (in alto nella colonna) e le azioni sulla mappa (sotto,
// staccate), nell'ordine del disegno dell'autore. label: il suggerimento a
// destra della colonna e il titolo del riquadro; desc: cosa fara' (nel
// riquadro, finche' lo strumento non c'e').
// [§9.214, richiesta dell'autore] la montagna, "tasto dedicato sotto alla polilinea"
// [§9.337, richiesta dell'autore] le mura nuove (editcinta.js), sotto la montagna
// ([§9.344, richiesta dell'autore] le mura sotto Inserisci; [§9.358,
// richiesta dell'autore: "Il pulsante mura dell'editor lo farei diventare
// un'altra scheda di inserisci oggetto"] ora sono la scheda "Mura" di
// Inserisci: lo strumento "cinta" resta (il tasto 7), ma non e' piu' nella
// colonna, dove si accende il pulsante di Inserisci)
export const TOOLS = ["select", "line", "mountain", "brush", "insert", "erase"];
// i tasti 1-6: quelli di prima restano (la gomma e' ancora il 5), la montagna e' il 6 (§9.337: le mura il 7)
export const TOOL_KEYS = ["select", "line", "brush", "insert", "erase", "mountain", "cinta"];
export const ACTIONS = ["new", "open", "save", "test", "settings"];
// [§9.337] lo strumento "Mura": i comandi ([§9.341] la parte: l'interruttore
// dei pallini, come in Inserisci)
// ([§9.340] due righe: sotto c'e' la riga della simmetria)
export const CINTA_HINTS = "Click: start, then the next turrets; right click or Enter: finish. "
  + "Q: gate. A: garrison. F: face. Click a wall or a gate: select, Del: delete."; // (§9.343: il pulsante della porta)
// [§9.338] perche' un tratto non va (cWhyNot)
const CINTA_NO_TERRAIN = "Walls can't go on rivers, mountains or bridges.";
// [§9.356] la palizzata: le righe d'aiuto dello strumento in modo legno
// ([§9.360] con la porta di legno: Q anche qui)
const CINTA_WOOD_HINTS = { draw: "Click: next corner. Right click or Enter: finish. Esc: cancel.", sel: "Del: delete the palisade. Q: gate.",
                           idle: "Click: new palisade. Q: gate. Click a wall or a gate: select it." };
// [§9.365] il modo presidio (il pulsante con l'arciere, A)
const CINTA_ARCHER_HINT = "Click a turret, tower or castle: one more archer (if full: none). Right click or Esc: done."; // (§9.368: anche torri e castelli)
const CINTA_NO_OBJECT = "Something is in the way of the walls.";
// [§9.195, richiesta dell'autore] il secondo gruppo, fra gli strumenti e le
// azioni: annulla, taglia, copia, incolla (oltre ai tasti)
export const EDITS = ["undo", "redo", "cut", "copy", "paste"]; // §9.199: anche Ripeti
// [§9.235, richiesta dell'autore: "i titoli dei vari tool sono troppo
// lunghi, non serve contengano la descrizione di cosa c'e' dentro, si vede
// gia' dai nomi dei pulsanti"] il titolo del riquadro: il solo nome dello
// strumento (LABEL, piu' lungo, resta il suggerimento sui pulsanti della colonna)
export const TITLE = { select: "Selection", line: "Polyline", mountain: "Mountain", cinta: "Insert object", brush: "Area brush", insert: "Insert object", erase: "Area eraser" }; // (§9.358: cinta, la scheda Mura di Inserisci)
export const LABEL = {
  select: "Move, copy and paste, mirror, delete",
  line: "Polyline: rivers, roads",
  mountain: "Mountain: crest and base", // §9.214
  // (§9.337 "Walls: turrets and gates": tolto col §9.358, le mura non sono piu' nella colonna)
  brush: "Area brush: forests, bouquets, water, textures", // §9.216: anche l'erba (§9.219: il bouquet)
  insert: "Insert: units, resources, buildings…",
  erase: "Area eraser: delete objects",
  undo: "Undo (Ctrl+Z)",
  redo: "Redo (Ctrl+Y)",
  cut: "Cut (Ctrl+X)",
  copy: "Copy (Ctrl+C)",
  paste: "Paste (Ctrl+V)",
  new: "New map",
  open: "Open map",
  save: "Save map",
  test: "Test map",
  settings: "Settings: CPU, description and map info",
};
export const DESC = {
  select: "Select objects with a click or a box and drag them to move them; copy and paste, mirror or delete the selection.",
  line: "Draw rivers and roads point by point, with their width; drag the points to change their course. Bridges go across rivers. A river that ends on its first point becomes a lake around an island.",
  cinta: "Draw stone walls point by point in the six directions, with a turret at every corner; put gates on the stretches and choose the side.", // §9.337
  mountain: "Draw a mountain in two steps: the crest, peak by peak, then its base on the ground (or the automatic one). Objects underneath are removed, rivers and roads go around it.",
  brush: "Paint forests, bouquets of grass and flowers with the particles you choose, water, and ground textures (city paving, stone, meadow, sand) with a round brush; the right button erases them.",
  insert: "Choose an object by category (units, buildings, resources, nature, city…) and place it on the map.",
  erase: "Delete all the objects under the brush, holding the left button down.",
};
export const HELP = "Arrows, middle button or Space + drag: move the view. Wheel: zoom. Esc: back to the menu.";
// [§9.182] i comandi degli strumenti che ci sono
export const SELECT_HINTS = "Click: select (Shift: add). Drag: move, or select with a box (Ctrl: always a box). Del: delete. M: mirror. S: style. "
  + "Ctrl+C, Ctrl+V: copy and paste. Ctrl+Z, Ctrl+Y: undo, redo.";
export const READY = new Set(["select", "insert", "brush", "line", "erase", "mountain", "cinta"]); // gli strumenti che funzionano (§9.185: il pennello, §9.187: la polilinea)
// [§9.184] i nomi degli sfondi e della simmetria nelle impostazioni
export const BG_NAMES = { green1: "Meadow", city2: "Paving", city1: "Stone", sabbia: "Sand" }; // (§9.219: la sabbia, solo pennello)
export const SYM_NAMES = { none: "Off", diagonal: "Diagonal", horizontal: "Horizontal", vertical: "Vertical" };
// [§9.214, richieste dell'autore] La montagna (mountains.js): in due passi,
// la cresta (cima per cima, come si vede) e poi la base sul terreno (o
// quella automatica, larga `width`); i parametri coi "-" e "+" (quelli
// delle montagne nuove, o della montagna scelta), "Nuova variante" (un
// altro seme) e "Base automatica" (via la base disegnata). Il riquadro: tre
// colonne, due righe.
// [§9.231, richiesta dell'autore: "gli spazi dell'interfaccia [...] ora sono
// troppo ampi e spesso non si capisce cosa e' riferito a cosa"] Un valore
// coi suoi "-" e "+", ora che l'etichetta e' un'icona (§9.220-§9.230): tutto
// vicino e uguale in ogni riquadro, l'icona (al piu' 60 px) a sinistra,
// subito dopo "-", il valore, "+"; fra un gruppo e l'altro GROUP_STEP px,
// piu' dello spazio dentro il gruppo
export const GROUP_STEP = 280;
// [§9.237, richiesta dell'autore: "proviamo a sostituire i pulsanti piu' e
// meno delle varie funzioni con degli slider, lascia piu' e meno solo per le
// particelle del pennello bouquet"] Un valore a passi (larghezze, densita',
// altezze, impostazioni della nebbia) e' uno slider: l'icona (o l'etichetta),
// la guida coi passi (track: [x0, x1, cy]; la manopola sul passo scelto) e il
// valore a destra (in `room` px). Si clicca o si trascina sulla guida.
// (il valore ha ~80 px: "600 px", "Uguale" non toccano la guida)
export const slAt = (x, cy) => ({ label: [x, cy], track: [x + 64, x + 172, cy], value: [x + 224, cy], room: 80 });
export const SLIDER_KNOB = 9;
// [§9.263, richiesta dell'autore: "rendere i valori vettoriali (larghezze
// pennelli e strumenti vari, altezze...) a slider regolabile completamente
// fluido invece che a scatto fisso"] Lo slider va da S.min a S.max senza
// passi: il valore sotto il punto mx (arrotondato da S.round: i px interi,
// le percentuali al centesimo), la x della manopola col valore v, il
// puntatore sulla guida (con un margine attorno)
const clamp01 = (t) => Math.max(0, Math.min(1, t));
export const sliderValue = (G, S, mx) => S.round(S.min + clamp01((mx - G.track[0]) / (G.track[1] - G.track[0])) * (S.max - S.min));
export const sliderPos = (G, S, v) => G.track[0] + (S.max > S.min ? clamp01((v - S.min) / (S.max - S.min)) : 0) * (G.track[1] - G.track[0]);
// arrotondare a multipli di q (senza le code dei decimali)
export const roundTo = (q) => (v) => Number((Math.round(v / q) * q).toFixed(4));
export const onSlider = (G, mx, my) => mx >= G.track[0] - 14 && mx <= G.track[1] + 14 && Math.abs(my - G.track[2]) <= 15;
export const MTN_KEYS = ["height", "width", "rough", "detail"];
// [§9.263] l'altezza di una cima sola (moltiplica `height`): da 0,3 a 2 senza
// passi, al centesimo; vicino al 100% (PEAK_SNAP) si aggancia al 100% (com'era)
export const PEAK_RANGE = MOUNTAIN_LIMITS.peak, PEAK_SNAP = 0.03;
export const peakRound = (v) => (Math.abs(v - 1) < PEAK_SNAP ? 1 : roundTo(0.01)(v));
// [§9.263] la larghezza finale vicina alla larghezza (LINE_SNAP px): uguale
export const LINE_SNAP = 8;
export const MTN_LABEL = { height: "Height", width: "Width", rough: "Roughness", detail: "Detail" };
export function mountainLayout(panel) {
  // ([§9.231] due righe: altezza e larghezza, asperita' e dettaglio; i due
  // pulsanti, pillole con l'icona, nella terza colonna)
  const [x1, y1] = panel, cy1 = y1 + 84, cy2 = y1 + 130, x = x1 + 30, bx = x + 2 * GROUP_STEP;
  // ([§9.237] la pelle: roccia, colline, dune; tre tondi accanto ai pulsanti)
  const sy = (cy1 + cy2) / 2, skins = MOUNTAIN_SKINS.map((skin, k) => ({ skin, x: bx + 140 + k * 44, y: sy, r: 16 }));
  return { skins, height: slAt(x, cy1), width: slAt(x + GROUP_STEP, cy1), rough: slAt(x, cy2), detail: slAt(x + GROUP_STEP, cy2),
           seed: [bx, cy1 - 17, bx + 100, cy1 + 17], auto: [bx, cy2 - 17, bx + 100, cy2 + 17] };
}
// [§9.214, richiesta dell'autore: "strumenti di controllo per evitare
// inserimenti di punti assurdi o infattibili"] il perche' di un punto
// rifiutato (mountains.js crestProblem, baseProblem), e quando una
// montagna ne tocca un'altra
export const MTN_PROBLEM = {
  crest: { count: "A crest has at most 12 peaks.", close: "Too close to the previous peak.", far: "Too far from the previous peak.",
           sharp: "The crest turns back too sharply.", cross: "The crest can't cross itself." },
  base: { count: "A base has 3 to 64 points.", close: "Too close to the previous point.", cross: "The base can't cross itself.",
          small: "This base is too small.", crest: "The base must lie under the whole crest." },
};
export const MTN_OVERLAP = "A mountain can't touch another one.", MTN_TWIN = "The mountain touches its mirror twin: move it away from the axis.";
export const MTN_HINTS = {
  idle: "Click: first peak of a new mountain. Click on a mountain: select it.",
  crest: "Step 1, the crest. Click: add a peak. Right click or Enter: done. Backspace: last peak away. Esc: cancel.",
  base: "Step 2, the base. Click: add a point. Right click or Enter: done (no points: automatic base). Esc: cancel.",
  sel: "Drag the points. Click on a peak: its height. Del: delete. B: draw the base again.",
  // [§9.215] una cima scelta: la sua altezza
  peak: "Peak {n}: + and - raise and lower it. Esc: the whole mountain.", // (§9.221: "Altezza" ora e' un'icona)
};
// [§9.239] la montagna scelta con Sposta
export const MTN_PICK_HINT = "Mountain: drag it to move it. Del: delete it (with its twin, with symmetry).";
export const MTN_TEXTS = [MTN_PICK_HINT, ...Object.values(MTN_LABEL), ...Object.values(MTN_PROBLEM.crest), ...Object.values(MTN_PROBLEM.base), MTN_OVERLAP, MTN_TWIN,
  ...Object.values(MTN_HINTS), "Peak height", "New variant", "Automatic base", "Rock", "Hills (meadow)", "Dunes (sand)", // (§9.237) "Trees removed under the mountain: {n}", "Objects removed under the mountain: {n}",
  "Rivers and roads moved around the mountain: {n}", "Rivers and roads removed (under the mountain): {n}", "This peak would go off the map."];
// [§9.237] le pelli della montagna: il nome (nel suggerimento) e il colore del tondo
export const SKIN_LABEL = { rock: "Rock", grass: "Hills (meadow)", sand: "Dunes (sand)" };
const SKIN_TINT = { rock: 0x8e9396, grass: 0x4f8a5e, sand: 0x7ab4d2 }; // (BGR)
export const mtnValue = (k, v) => (k === "rough" || k === "detail" ? Math.round(v * 100) + "%" : v + " px");

// [§9.255] gli stili dei ponti modulari (il riquadro del ponte scelto con "Sposta")
export const BRIDGE_STYLE_LABEL = { ponte_m1: "Wooden bridge", ponte_m2: "Stone bridge", ponte_m3: "Truss bridge" };
export const EDITOR_TEXTS = ["Map editor", "Coming soon", "Open map", "This map could not be opened", HELP, SELECT_HINTS,
                             "Skirmish maps, as templates for a new map", "New map from {map}", "{n} selected",
                             "Click: place. Right click: stop.", "Choose an object", "S: style {i}/{n}", "Each side has one starting position.", "A wall that goes off the map can't become a gate.", "Red side (S: blue)", "Blue side (S: red)", "Units",
                             "Red side (S: horizontal / vertical)", "Blue side (S: horizontal / vertical)", "Left: erase. Shift + wheel: width.",
                             "Red side (S: style {i}/{n})", "Blue side (S: style {i}/{n})", // §9.203: la casa
                             "Trees removed from the river: {n}", // §9.204
                             "Bridges added: {n}", "Gates added: {n}", "Bridge style", ...Object.values(BRIDGE_STYLE_LABEL), // §9.255
                             "Random style: on", "Random style: off", // §9.227
                             "Bouquet", "Water", "Particles every 100 x 100 px", ...Object.values(MEADOW_LABEL), "Choose at least one kind of particle.", // §9.216
                             "Too much grass on this map: erase some first.",
                             ...MTN_TEXTS, // §9.214
                             CINTA_HINTS, "Walls", // §9.337; §9.358: la scheda di Inserisci
                             CINTA_NO_TERRAIN, CINTA_NO_OBJECT, CINTA_ARCHER_HINT, // §9.338, §9.365
                             ...Object.values(CINTA_WOOD_HINTS), "Stone wall", "Palisade", // §9.346, §9.356
                             "Speed", "Range", "Duration", "Clouds", "Every", // §9.206: la nebbia
                             "Move the pointer: straight or around the corner. Click: place. Right click: cancel.", "Wall",
                             "The changes to this map will be lost.", "Continue", "Cancel",
                             // [§9.184] salva, apri, impostazioni, simmetria
                             "Map settings", "Name", "Description", "Width", "Height", "Background", "Difficulty", "CPU style",
                             "Static", "Symmetry", "Apply", "Save in the browser", "Save to file", "Give the map a name.", "Map saved",
                             "Saving failed", "Your maps", "Templates", "Open a file…", "No saved maps yet", "This map will be deleted.",
                             "Delete", "Player's choice", ...Object.values(BG_NAMES), ...Object.values(SYM_NAMES),
                             // [§9.185] il pennello, la copertina
                             "Forest", "Density", "Left: paint. Right: erase.", "Cover", "Load an image…", "Remove",
                             "This image could not be read.",
                             // [§9.187] la polilinea, l'avviso prima di uscire
                             "River", "Road", "Track", "End width", "Same", "Save the changes to this map?", "Save", "Don't save",
                             "Click: new line. Click on a line: select it.", "Click: add a point. Right click or Enter: finish. Esc: cancel.",
                             "Click: add a point; on the first one: a lake. Right click or Enter: finish. Esc: cancel.", // §9.375
                             "Drag the points. Double click: new point. Del: delete the line. Backspace: delete the point.",
                             // [§9.188] i salvataggi su file, "Prova mappa"
                             "A skirmish map needs a red and a blue starting position (Insert, Setup).",
                             "Width and height: whole numbers from {min} to {max}.", // §9.233
                             ...Object.values(TITLE), ...Object.values(LABEL), ...Object.values(DESC), ...CATALOG.map((k) => k.label)];

// [§9.197] la freccina nera col bordo bianco, 24 x 24, punta in (2, 2)
const ARROW_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24">'
  + '<path d="M2.5 2.5 L2.5 18.5 L6.6 14.6 L9.4 21 L12 19.9 L9.3 13.6 L14.8 13.6 Z" fill="#000" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
export const ARROW_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(ARROW_SVG)}") 2 2, default`;

// Misure della colonna (a scala 1) e del riquadro, in pixel CSS
const COL = { left: 20, top: 20, btn: 56, gap: 10, pad: 12, sep: 44 };
// (§9.184: 196, prima 170: i comandi di "Sposta" su tre righe; §9.186: 226, la riga della simmetria;
// §9.188: 246, in "Sposta" la riga della simmetria toccava quella dei comandi della vista)
const PANEL = { h: 246, maxW: 980, margin: 30, bottom: 20 };
export const BACK_BTN = [50, 50, 30]; // dal bordo destro, dall'alto, raggio (come menu.js FULL_BTN)

// Dove sta tutto, per una finestra W x H: la colonna (col: x1, y1, x2, y2),
// i suoi pulsanti tondi ({kind, key, x, y, r}), il riquadro dello strumento
// (panel) e il cerchio "Indietro" (back: x, y, r). Con una finestra bassa
// la colonna si rimpicciolisce tutta (k) per starci.
// [§9.196, richiesta dell'autore] non piu' sotto COL_MIN: oltre, la colonna
// scorre (scroll: px dall'alto, gia' limitato; maxScroll). Le frecce su e
// giu' (up, down: [x, y, r]) in cima e in fondo; i pulsanti fuori dalla
// parte che si vede hanno hidden e non si toccano.
const COL_MIN = 0.7, COL_ARROW = 30; // (§9.199: 0,8 con Ripeti; §9.214: 0,75 con la montagna; §9.337: 0,7 con le mura, a 900 px stanno ancora tutti)
// (§9.203: la freccia della schermaglia, alta come quelle della mappa, menu.js
// arrow con r 22, poi il 40% piu' piccola: richiesta dell'autore)
const COL_ARROW_SCALE = ((22 * 0.45 * 2.6) / 24) * 0.6;
const PANEL_KEY = "535.editor.panel";
function loadPanelOff() {
  try { const v = JSON.parse(localStorage.getItem(PANEL_KEY) || "null"); return v && Number.isFinite(v.dx) && Number.isFinite(v.dy) ? { dx: v.dx, dy: v.dy } : null; } catch (e) { return null; }
}
function savePanelOff(v) { try { localStorage.setItem(PANEL_KEY, JSON.stringify(v)); } catch (e) { /* (senza localStorage resta per la sessione) */ } }
// [§9.314, richiesta dell'autore] il riquadro si sposta trascinandolo: off
// ({dx, dy}, px dal suo posto in basso) e' dove l'ha lasciato l'autore,
// tenuto dentro la finestra, a destra della colonna (off nel risultato: lo
// spostamento dopo il limite)
export const PANEL_EDGE = 10;
// (above: quanto e' alto il riquadro in piu' sopra, la nebbia, l'erba, il
// ponte, che sta anche lui nella finestra; "Indietro" non si copre mai: il
// riquadro gli gira intorno, a sinistra o in giu', dove si sposta meno)
export function editorLayout(W, H, scroll = 0, off = null, above = 0) {
  const n = TOOLS.length + EDITS.length + ACTIONS.length;
  const full = 2 * COL.pad + n * COL.btn + (n - 3) * COL.gap + 2 * COL.sep; // (§9.195: tre gruppi, due lineette)
  const room = H - 2 * COL.top;
  const k = Math.max(COL_MIN, Math.min(1, room / full));
  const b = COL.btn * k, gap = COL.gap * k, pad = COL.pad * k, sep = COL.sep * k;
  const x1 = COL.left, x2 = x1 + b + 2 * pad, y1 = COL.top;
  const tall = full * k > room, arrow = tall ? COL_ARROW : 0;
  // (la parte che si vede: fra le due frecce)
  const vy1 = y1 + arrow, vy2 = tall ? y1 + room - arrow : Infinity;
  const maxScroll = tall ? Math.ceil(full * k - (vy2 - vy1)) : 0;
  scroll = Math.max(0, Math.min(maxScroll, scroll));
  const buttons = [];
  let y = y1 + pad + arrow - scroll;
  for (const key of TOOLS) { buttons.push({ kind: "tool", key, x: (x1 + x2) / 2, y: y + b / 2, r: b / 2 }); y += b + gap; }
  y += sep - gap;
  for (const key of EDITS) { buttons.push({ kind: "edit", key, x: (x1 + x2) / 2, y: y + b / 2, r: b / 2 }); y += b + gap; }
  y += sep - gap;
  for (const key of ACTIONS) { buttons.push({ kind: "action", key, x: (x1 + x2) / 2, y: y + b / 2, r: b / 2 }); y += b + gap; }
  for (const bt of buttons) bt.hidden = bt.y - bt.r < vy1 - 1 || bt.y + bt.r > vy2 + 1;
  const col = tall ? [x1, y1, x2, y1 + room] : [x1, y1, x2, y - gap + pad];
  const cx = (x1 + x2) / 2;
  const up = tall ? [cx, y1 + arrow / 2 + 2, arrow / 2 - 2] : null, down = tall ? [cx, y1 + room - arrow / 2 - 2, arrow / 2 - 2] : null;
  // il riquadro: in basso, centrato nello spazio a destra della colonna
  const left = x2 + PANEL.margin, right = W - PANEL.margin, pw = Math.max(200, Math.min(PANEL.maxW, right - left));
  const px1 = left + Math.max(0, (right - left - pw) / 2);
  const py1 = H - PANEL.bottom - PANEL.h;
  const clamp = (v, lo, hi) => Math.max(Math.min(lo, hi), Math.min(Math.max(lo, hi), v));
  let dx = off ? clamp(off.dx || 0, x2 + PANEL_EDGE - px1, W - PANEL_EDGE - pw - px1) : 0;
  let dy = off ? clamp(off.dy || 0, PANEL_EDGE + above - py1, H - PANEL_EDGE - PANEL.h - py1) : 0;
  const backX = W - BACK_BTN[0] - BACK_BTN[2] - PANEL_EDGE, backY = BACK_BTN[1] + BACK_BTN[2] + PANEL_EDGE;
  if (off && py1 + dy - above < backY && px1 + pw + dx > backX) {
    const toLeft = px1 + pw + dx - backX, down = backY - (py1 + dy - above);
    if (px1 + dx - toLeft >= x2 + PANEL_EDGE && toLeft <= down) dx -= toLeft; else dy += down;
  }
  const panel = [px1 + dx, py1 + dy, px1 + pw + dx, py1 + PANEL.h + dy];
  return { k, col, buttons, panel, off: { dx, dy }, back: [W - BACK_BTN[0], BACK_BTN[1], BACK_BTN[2]], scroll, maxScroll, up, down,
           step: b + gap }; // (step: di quanto scorre uno scatto)
}

const inRect = (x, y, R) => x >= R[0] && y >= R[1] && x <= R[2] && y <= R[3];

// Cosa c'e' sotto il puntatore: un pulsante della colonna, "back", "ui"
// (la colonna o il riquadro, fuori dai pulsanti) o null (la mappa)
export function hitTest(L, mx, my) {
  for (const b of L.buttons) if (!b.hidden && dhypot(mx - b.x, my - b.y) <= b.r) return b;
  // [§9.196] le frecce della colonna che scorre
  if (L.up && L.scroll > 0 && dhypot(mx - L.up[0], my - L.up[1]) <= L.up[2] + 4) return { kind: "colscroll", key: "up", dir: -1 };
  if (L.down && L.scroll < L.maxScroll && dhypot(mx - L.down[0], my - L.down[1]) <= L.down[2] + 4) return { kind: "colscroll", key: "down", dir: 1 };
  // (§9.314: il riquadro spostato sopra "Indietro" vince, e' disegnato sopra)
  if (inRect(mx, my, L.panel)) return { kind: "ui", key: null };
  for (const R of L.extra || []) if (inRect(mx, my, R)) return { kind: "ui", key: null }; // §9.206: il riquadro della nebbia
  if (dhypot(mx - L.back[0], my - L.back[1]) <= L.back[2]) return { kind: "back", key: "back" };
  if (inRect(mx, my, L.col)) return { kind: "ui", key: null };
  return null;
}

// ------------------------------------------------------------------ icone

// Le icone della colonna, disegnate a linee e forme come il simbolo dello
// schermo intero (menu.js drawFullButton), in un riquadro di +-16 px a scala
// 1. ink: il colore del segno.
const DARK = 0x3c3c3c;
const TRASH_RED = 0x2828c8; // (BGR) il cestino col puntatore sopra, §9.311
// [§9.191] i colori dei due schieramenti (BGR, come Draw)
export const SIDE_COLOUR = { red: 0x3830c8, blue: 0xe87030 };
export const SIZE_RANGE = "Width and height: whole numbers from {min} to {max}."; // §9.233
export const NEED_SIDES = "A skirmish map needs a red and a blue starting position (Insert, Setup).";
// [§9.193] lo schieramento della casella scelta (S: l'altro)
export const SIDE_HINT = { red: "Red side (S: blue)", blue: "Blue side (S: red)" };
// [§9.194] le mura: la parte e S che le gira di 90 gradi
export const WALL_HINT = { red: "Red side (S: horizontal / vertical)", blue: "Blue side (S: horizontal / vertical)" };
// [§9.203] la casa: la parte e S che ne cambia lo stile
export const HOME_HINT = { red: "Red side (S: style {i}/{n})", blue: "Blue side (S: style {i}/{n})" };
function drawIcon(d, key, x, y, s, ink) {
  // [§9.198, richiesta dell'autore] le icone disegnate dall'autore (PNG,
  // nuovi.json: ico_ed_*, bianche), tinte col colore del segno; dove non
  // ce n'e' una, il disegno a linee qui sotto
  // ([§9.199] Ripeti: la freccia di Annulla specchiata verso destra;
  // [§9.200] anche la gomma e' dell'autore; [§9.286] e Inserisci: le linee
  // restano solo se un'icona mancasse)
  const mirror = key === "redo", png = "ico_ed_" + (mirror ? "undo" : key);
  if (d.a.sprites[png] && d.a.frame(png, 0)) {
    const k = (32 * s) / 64;
    d.spriteExt(png, 0, x, y, mirror ? -k : k, k, 0, ink, d.alpha);
    return;
  }
  const L = (x1, y1, x2, y2, w = 3) => d.lineWidthColour(x + x1 * s, y + y1 * s, x + x2 * s, y + y2 * s, w * s, ink, ink);
  const T = (x1, y1, x2, y2, x3, y3) => d.triangleColour(x + x1 * s, y + y1 * s, x + x2 * s, y + y2 * s, x + x3 * s, y + y3 * s, ink, ink, ink, false);
  const C = (cx, cy, r, col = ink) => d.circleColour(x + cx * s, y + cy * s, r * s, col, col, false);
  const R = (x1, y1, x2, y2, col = ink) => d.rectangleColour(x + x1 * s, y + y1 * s, x + x2 * s, y + y2 * s, col, col, col, col, false);
  if (key === "select") { // quattro frecce
    L(-11, 0, 11, 0); L(0, -11, 0, 11);
    T(16, 0, 9, -6, 9, 6); T(-16, 0, -9, 6, -9, -6); T(0, -16, 6, -9, -6, -9); T(0, 16, -6, 9, 6, 9);
  } else if (key === "line") { // una polilinea coi suoi punti
    const P = [[-14, 9], [-6, -6], [4, 6], [14, -9]];
    for (let i = 1; i < P.length; i++) L(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]);
    for (const [px, py] of P) C(px, py, 3.6);
  } else if (key === "cinta") { // [§9.337] un tratto di mura fra due torrette, coi merli
    L(-17, 13, -17, -10); L(-9, 13, -9, -10); L(-17, -10, -9, -10); L(-17, 13, 17, 13);
    L(9, 13, 9, -10); L(17, 13, 17, -10); L(9, -10, 17, -10);
    L(-9, -2, 9, -2); for (const x0 of [-6, 0, 6]) L(x0, -2, x0, -6, 2.6);
  } else if (key === "mountain") { // [§9.214] due cime col contorno e una cresta interna
    L(-16, 12, -7, -4); L(-7, -4, -2, 3); L(-2, 3, 5, -13); L(5, -13, 16, 12); L(-17, 12, 17, 12);
    L(5, -13, 2, 6, 2); L(-7, -4, -8, 6, 2);
  } else if (key === "brush") { // pennello: manico, ghiera, setole, una pennellata
    L(15, -15, 4, -4, 4);
    L(4, -4, -1, 1, 7);
    T(-3, -1, 1, 3, -12, 10);
    d.setAlpha(d.alpha * 0.55);
    d.ellipseColour(x - 16 * s, y + 9 * s, x - 2 * s, y + 15 * s, ink, ink, false);
    d.setAlpha(d.alpha / 0.55);
  } else if (key === "insert") { // un omino col "+"
    C(-4, -8, 5.5);
    d.roundrectColourExt(x - 14 * s, y - 1 * s, x + 6 * s, y + 15 * s, 14 * s, 14 * s, ink, ink, false);
    L(6, -9, 16, -9); L(11, -14, 11, -4);
  } else if (key === "erase") { // [§9.194] la gomma (senza l'icona dell'autore, §9.200): un parallelepipedo inclinato con la fascia, e l'ovale
    d.setAlpha(d.alpha * 0.5);
    d.ellipseColour(x - 15 * s, y + 8 * s, x + 9 * s, y + 16 * s, ink, ink, false);
    d.setAlpha(d.alpha / 0.5);
    const Q = (pts) => {
      T(pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
      T(pts[0][0], pts[0][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
    };
    Q([[-12, 4], [4, -12], [15, -1], [-1, 15]]);
    d.setAlpha(d.alpha * 0.45);
    const W = (px1, py1, px2, py2) => d.lineWidthColour(x + px1 * s, y + py1 * s, x + px2 * s, y + py2 * s, 3 * s, c.white, c.white);
    W(-4, -4, 7, 7);
    d.setAlpha(d.alpha / 0.45);
  } else if (key === "undo") { // [§9.195] la freccia che torna indietro: un arco e la punta
    const P = [];
    for (let k = 0; k <= 10; k++) { const t = (k / 10) * Math.PI; P.push([2 + dcos(t) * 10, 2 - dsin(t) * 10]); }
    L(12, 12, 12, 2);
    for (let k = 1; k < P.length; k++) L(P[k - 1][0], P[k - 1][1], P[k][0], P[k][1]);
    T(-14, 0, -2, 0, -8, 9);
  } else if (key === "redo") { // [§9.199] la freccia di Annulla, specchiata
    const P = [];
    for (let k = 0; k <= 10; k++) { const t = (k / 10) * Math.PI; P.push([-2 - dcos(t) * 10, 2 - dsin(t) * 10]); }
    L(-12, 12, -12, 2);
    for (let k = 1; k < P.length; k++) L(P[k - 1][0], P[k - 1][1], P[k][0], P[k][1]);
    T(14, 0, 2, 0, 8, 9);
  } else if (key === "cut") { // le forbici: due anelli e le lame incrociate
    L(-5, 6, 7, -14, 2.5); L(5, 6, -7, -14, 2.5);
    for (const sx of [-6, 6]) { C(sx, 10, 5.5); C(sx, 10, 2.8, c.white); }
  } else if (key === "copy") { // due fogli
    const sheet = (ox, oy, fill) => {
      d.roundrectColourExt(x + (ox - 8) * s, y + (oy - 10) * s, x + (ox + 8) * s, y + (oy + 10) * s, 5 * s, 5 * s, ink, ink, false);
      if (fill) d.roundrectColourExt(x + (ox - 5.5) * s, y + (oy - 7.5) * s, x + (ox + 5.5) * s, y + (oy + 7.5) * s, 3 * s, 3 * s, c.white, c.white, false);
    };
    sheet(-4, -4, true); sheet(4, 4, true);
  } else if (key === "paste") { // la cartellina col fermaglio e il foglio
    d.roundrectColourExt(x - 11 * s, y - 11 * s, x + 11 * s, y + 15 * s, 5 * s, 5 * s, ink, ink, false);
    R(-6, -14, 6, -8);
    d.roundrectColourExt(x - 7 * s, y - 5 * s, x + 7 * s, y + 11 * s, 2 * s, 2 * s, c.white, c.white, false);
  } else if (key === "new") { // un foglio con l'angolo piegato e il "+"
    L(-11, -14, 3, -14, 2.5); L(3, -14, 10, -7, 2.5); L(10, -7, 10, 14, 2.5); L(10, 14, -11, 14, 2.5); L(-11, 14, -11, -14, 2.5);
    L(3, -14, 3, -7, 2); L(3, -7, 10, -7, 2);
    L(-6, 4, 6, 4); L(0, -2, 0, 10);
  } else if (key === "open") { // una cartella
    R(-15, -12, -4, -7);
    R(-15, -8, 15, 12);
    d.setAlpha(d.alpha * 0.45);
    R(-12, -3, 12, -1, c.white);
    d.setAlpha(d.alpha / 0.45);
  } else if (key === "save") { // un dischetto
    d.roundrectColourExt(x - 14 * s, y - 14 * s, x + 14 * s, y + 14 * s, 8 * s, 8 * s, ink, ink, false);
    R(-7, -14, 7, -5, c.white);
    R(2, -12, 5, -7, ink);
    R(-9, 2, 9, 12, c.white);
  } else if (key === "test") { // "prova": il triangolo del play
    T(-9, -14, 14, 0, -9, 14);
  } else if (key === "settings") { // un ingranaggio
    for (let a = 0; a < 8; a++) {
      const t = (a / 8) * Math.PI * 2;
      L(dcos(t) * 8, dsin(t) * 8, dcos(t) * 15, dsin(t) * 15, 6);
    }
    C(0, 0, 11);
    C(0, 0, 4.5, c.white);
  }
}

// ------------------------------------------------------------ Apri mappa

// [§9.181] Le mappe del gioco che si aprono nell'editor, come punto di
// partenza. [§9.182, decisione dell'autore] solo le mappe della schermaglia,
// come modelli per una mappa nuova: i livelli della campagna e il tutorial no
// (l'editor e' per i giocatori, e fa mappe da schermaglia).
export const TEMPLATES = SK_MAPS.filter((m) => m.room).map((m) => m.room);
export function mapLabel(room) {
  const sk = SK_MAPS.find((m) => m.room === room);
  return sk ? tr(sk.name) : room;
}
// [§9.184] Il pannello: a sinistra le mappe salvate nel browser (al piu'
// OPEN.mine righe, la rotella scorre le altre; ognuna col cerchio per
// eliminarla), a destra i modelli, sotto "Apri un file". Le righe: x1 y1 x2
// y2; del: il cerchio [x, y, r]; i titoli delle colonne e del pannello.
const OPEN = { w: 400, h: 46, gap: 10, colGap: 40, mine: 8 };
export function openLayout(W, H, nMine = 0, scroll = 0) {
  const n = OPEN.mine, h = n * OPEN.h + (n - 1) * OPEN.gap;
  const top = Math.max(200, (H - h) / 2 - 10), L = W / 2 - OPEN.w - OPEN.colGap / 2, R = W / 2 + OPEN.colGap / 2;
  const row = (x, k) => ({ x1: x, y1: top + k * (OPEN.h + OPEN.gap), x2: x + OPEN.w, y2: top + k * (OPEN.h + OPEN.gap) + OPEN.h });
  const first = Math.max(0, Math.min(scroll, nMine - OPEN.mine));
  const mine = [];
  for (let k = 0; k < Math.min(OPEN.mine, nMine - first); k++) {
    const q = { ...row(L, k), index: first + k };
    q.del = [q.x2 - OPEN.h / 2, (q.y1 + q.y2) / 2, 14];
    mine.push(q);
  }
  // ([§9.375] i modelli sono dieci: alti quanto basta per stare accanto alle
  // otto righe delle mappe salvate, anche su uno schermo di 720 px)
  const m = TEMPLATES.length, tight = m > n, rh = tight ? (h - (m - 1) * 6) / m : OPEN.h, pitch = rh + (tight ? 6 : OPEN.gap);
  const rows = TEMPLATES.map((room, k) => ({ room, x1: R, y1: top + k * pitch, x2: R + OPEN.w, y2: top + k * pitch + rh }));
  // "Apri un file" sotto le mappe salvate (o sotto "Ancora nessuna mappa")
  const fy = top + Math.max(1, mine.length) * (OPEN.h + OPEN.gap) + 6;
  return { mine, rows, first, file: [L + 40, fy, L + OPEN.w - 40, fy + OPEN.h], title: [W / 2, top - 95],
           heads: [[L + OPEN.w / 2, top - 30], [R + OPEN.w / 2, top - 30]], left: [L, top, L + OPEN.w, top + h] };
}

// [§9.311] Le impostazioni della mappa, come la schermata della schermaglia
// (menu.js skLayout): il riquadro della mappa a sinistra, largo uguale, la
// griglia dei parametri a destra, 3 colonne; le prime tre file nell'ordine
// della schermaglia (SK_OPTIONS), la quarta della mappa (sfondo, misure,
// password). La foto 3:2, rimpicciolita se nome e descrizione non ci stanno.
export const SETTING_CARDS = Object.keys(MAP_OPTIONS);
// ([§9.311, richiesta dell'autore] la griglia e' quella della schermaglia,
// 3 x 3; la mappa tutta a sinistra: la copertina coi suoi pulsanti sopra,
// il nome, la descrizione, le misure e la password in colonna. Lo sfondo
// della mappa e' nel pennello, "Riempi tutta la mappa")
export function settingsLayout(W, H, hasCover = false, hasLock = false) {
  const top = 110, gap = 18;
  const lx1 = Math.max(30, W * 0.05), LW = Math.min(440, W * 0.33);
  const ch = Math.min(200, (H - top - 120 - 2 * gap) / 3);
  const gx1 = lx1 + LW + 40, gx2 = W - 40, cw = (gx2 - gx1 - 2 * gap) / 3;
  const cards = SETTING_CARDS.map((key, k) => {
    const x = gx1 + (k % 3) * (cw + gap), y = top + Math.floor(k / 3) * (ch + gap);
    return { key, card: [x, y, x + cw, y + ch] };
  });
  const card = [lx1, top, lx1 + LW, top + 3 * ch + 2 * gap];
  const ix1 = lx1 + 20, ix2 = card[2] - 20, RH = 36;
  // dal basso: la password e le misure, una riga ciascuna (le caselle
  // larghe quanto il riquadro: senza etichette, si capisce da se')
  const pwRow = [ix1, card[3] - 20 - RH, ix2, card[3] - 20];
  const sizeRow = [ix1, pwRow[1] - 12 - RH, ix2, pwRow[1] - 12];
  let pw = LW - 40, ph = Math.round(pw * 2 / 3);
  const room = sizeRow[1] - 14 - 70 - 12 - 44 - 16 - (top + 20); // (almeno 70 px di descrizione)
  if (ph > room) { ph = Math.max(80, Math.round(room)); pw = Math.round(ph * 1.5); }
  const px = lx1 + (LW - pw) / 2, photo = [px, top + 20, px + pw, top + 20 + ph];
  const name = [ix1, photo[3] + 16, ix2, photo[3] + 60];
  const desc = [ix1, name[3] + 12, ix2, sizeRow[1] - 14];
  // [§9.311, richiesta dell'autore] i pulsanti sulla copertina, tondi con
  // le icone dell'autore ([x, y, r]): senza copertina "carica" in mezzo;
  // con la copertina "carica" e il cestino in basso, al centro
  const br = Math.round(Math.min(30, Math.max(20, ph / 7))), pcx = (photo[0] + photo[2]) / 2, pcy = (photo[1] + photo[3]) / 2;
  const cover = hasCover ? [pcx - br - 6, photo[3] - 12 - br, br] : [pcx, pcy, br];
  const uncover = hasCover ? [pcx + br + 6, photo[3] - 12 - br, br] : null;
  const fx = ix1, zw = (ix2 - fx - 24) / 2; // (le due caselle da un bordo all'altro, la "x" in mezzo)
  const sizeW = [fx, sizeRow[1], fx + zw, sizeRow[3]], sizeH = [fx + zw + 24, sizeRow[1], fx + 2 * zw + 24, sizeRow[3]];
  // (il cestino della password, a destra della casella)
  const ur = RH / 2 + 2, unlock = hasLock ? [ix2 - ur, (pwRow[1] + pwRow[3]) / 2, ur] : null;
  const sx = gx1 + cw + gap;
  return { cards, card, photo, name, desc, cover, uncover, sizeRow, pwRow, sizeW, sizeH, unlock,
           pw: [fx, pwRow[1], hasLock ? ix2 - 2 * ur - 10 : ix2, pwRow[3]],
           apply: [sx, H - 100, sx + cw, H - 45], back: [gx2 - 30, H - 72.5, 30], hasCover, hasLock };
}
// cosa c'e' sotto il puntatore nelle impostazioni: { kind, key?, dir?, card? }
export function settingsHit(SL, mx, my) {
  const inC = (C) => C && dhypot(mx - C[0], my - C[1]) <= C[2];
  if (inC(SL.uncover)) return { kind: "uncover" };
  if (inC(SL.cover)) return { kind: "cover" };
  if (!SL.hasCover && inRect(mx, my, SL.photo)) return { kind: "photo" };
  if (inC(SL.unlock)) return { kind: "unlock" };
  if (inRect(mx, my, SL.apply)) return { kind: "apply" };
  if (dhypot(mx - SL.back[0], my - SL.back[1]) <= SL.back[2]) return { kind: "back" };
  for (const q of SL.cards) {
    const [x1, , x2] = q.card;
    if (inRect(mx, my, q.card)) return { kind: "opt", key: q.key, dir: mx < (x1 + x2) / 2 ? -1 : 1, card: q };
  }
  return null;
}

// [§9.182] La conferma: il testo e i pulsanti in fila, al centro. [§9.187]
// n pulsanti (tre per "Salvare le modifiche?": Salva, Non salvare, Annulla)
export function confirmLayout(W, H, n = 2) {
  const bw = 220, bh = 56, gap = 20, y = H / 2 + 20, x0 = W / 2 - (n * bw + (n - 1) * gap) / 2;
  const buttons = [];
  for (let k = 0; k < n; k++) buttons.push([x0 + k * (bw + gap), y, x0 + k * (bw + gap) + bw, y + bh]);
  return { text: [W / 2, H / 2 - 50], buttons, yes: buttons[0], no: buttons[n - 1] };
}

// ------------------------------------------------------- la tavolozza

// [§9.182] "Inserisci": nel riquadro in basso le schede delle categorie
// (CATALOG) e, sotto, gli oggetti della scheda in una fila di caselle, con
// le frecce se non ci stanno tutti. scroll: il primo oggetto mostrato.
// [§9.183] una casella per voce del catalogo (una famiglia di stili e' una
// casella sola): `i`, il suo posto nella scheda
const CELL = 62, CELL_GAP = 8, ARROW = 30;
// [§9.195, richiesta dell'autore] in Unita' ed Edifici l'interruttore
// rosso / blu a sinistra delle caselle: si vedono solo quelle di una parte
// (idx: gli indici delle caselle che si vedono; side: i due cerchi)
export const SIDE_TABS = new Set(["units", "buildings"]);
const SWITCH_W = 40;
// [§9.358] le schede: quelle del catalogo e in fondo "Mura" (WALLS_TAB: lo
// strumento delle mura, editcinta.js; non e' una scheda di oggetti)
export const WALLS_TAB = CATALOG.length;
export const tabLabel = (k) => (k === WALLS_TAB ? "Walls" : CATALOG[k].label);
export function paletteTabs(panel) {
  const [x1, y1, x2] = panel, n = CATALOG.length + 1, tw = (x2 - x1 - 40) / n;
  return Array.from({ length: n }, (_, k) => ({ k, x1: x1 + 20 + k * tw + 3, y1: y1 + 62, x2: x1 + 20 + (k + 1) * tw - 3, y2: y1 + 90 }));
}
export function paletteLayout(panel, cat, scroll, idx = null) {
  const [x1, y1, x2] = panel;
  const tabs = paletteTabs(panel);
  const sw = SIDE_TABS.has(CATALOG[cat].key) ? SWITCH_W : 0;
  const left = x1 + 20 + sw + ARROW, right = x2 - 20 - ARROW, top = y1 + 98;
  const per = Math.max(1, Math.floor((right - left + CELL_GAP) / (CELL + CELL_GAP)));
  const n2 = idx ? idx.length : paletteCount(CATALOG[cat]), max = Math.max(0, n2 - per), s = Math.max(0, Math.min(scroll, max)); // §9.191, §9.195
  const cells = [];
  for (let k = 0; k < Math.min(per, n2 - s); k++) {
    cells.push({ i: idx ? idx[s + k] : s + k, x1: left + k * (CELL + CELL_GAP), y1: top, x2: left + k * (CELL + CELL_GAP) + CELL, y2: top + CELL });
  }
  return { tabs, cells, per, max, scroll: s, strip: [x1 + 20, top, x2 - 20, top + CELL],
           prev: s > 0 ? [x1 + 20 + sw, top, x1 + 20 + sw + ARROW - 6, top + CELL] : null,
           side: sw ? { red: [x1 + 20 + sw / 2, top + CELL / 2 - 14, 11], blue: [x1 + 20 + sw / 2, top + CELL / 2 + 14, 11],
                        box: [x1 + 20 + 4, top + 2, x1 + 20 + sw - 4, top + CELL - 2] } : null,
           next: s < max ? [x2 - 20 - ARROW + 6, top, x2 - 20, top + CELL] : null };
}

// [§9.185] Il pennello: cosa dipinge (il bosco, o una texture: lo sfondo
// della macchia, rivers.js drawPatch), quanto e' largo (il diametro, px di
// mappa), quanto e' fitto il bosco (la distanza minima fra gli alberi: 90
// px come il pennello bosco di Tiled, tools/12)
// ([§9.216] "grass": le chiazze d'erba, meadows.js)
// ([§9.219] la sabbia dopo il prato; "grass" e' il bouquet)
// ([§9.375, richiesta dell'autore: "per l'acqua potremmo inserirla oltre che
// nella polilinea anche tra i pennelli"] "water": laghi e stagni di
// qualsiasi forma, rivers.js `fill`; il lago con l'isola e' la polilinea)
export const BRUSH_KINDS = ["forest", "city2", "city1", "green1", "sabbia", "grass", "water"]; // (in fondo: le schede di prima restano al loro posto)
const LAKE_EDGE = 60; // px: mezza larghezza della riva dipinta (la linea sta tanto dentro la pennellata: gli angoli si arrotondano)
// ([§9.263] larghezza e densita' senza passi: la larghezza fra BRUSH_W[0] e
// BRUSH_W[1] px, la densita' da 1 a 6 anche coi decimali, la distanza fra
// gli alberi fra quelle di BRUSH_SPACING)
export const BRUSH_W = [200, 1600];
export const BRUSH_SPACING = [180, 140, 110, 90, 75, 60]; // densita' 1..6
export const brushSpacing = (d) => {
  const k = Math.max(0, Math.min(BRUSH_SPACING.length - 1, d)), i = Math.min(BRUSH_SPACING.length - 2, Math.floor(k)), t = k - i;
  return BRUSH_SPACING[i] + (BRUSH_SPACING[i + 1] - BRUSH_SPACING[i]) * t;
};
const BRUSH_TINT = { city2: 0x8a96a2, city1: 0xc2c8cc, green1: 0x4f8a5e, forest: 0x3c7a46, grass: 0x58b070, sabbia: 0x8abace, water: 0x7a8a64 };
// [§9.216] le chiazze d'erba: il riquadro di vetro sopra il pannello (come
// quello della nebbia, §9.206) con le particelle e la densita' di ognuna
export const MEADOW_TITLE = "Particles every 100 x 100 px";
// [§9.218, richiesta dell'autore: "rendere meno testuale l'editor"] al posto
// del nome, la particella: un ciuffo di particelle vere che ondeggiano come
// nel gioco (`icon`: il piede del ciuffo; il nome nel suggerimento, col
// puntatore sopra: `tip`); quattro per riga
// [§9.318, richiesta dell'autore: "sugli schermi piccoli occupa troppo
// spazio"] il riquadro si chiude e si riapre (open; aperto di partenza):
// chiuso resta la riga del titolo, senza particelle. head: la riga del
// titolo, che si clicca; arrow: la freccia a destra (giu' aperto, su chiuso)
export const MEADOW_HEAD = 44;
export function meadowLayout(panel, open = true) {
  const [x1, y1, x2] = panel, per = 4, gw = (x2 - x1 - 40) / per;
  const rows = Math.ceil(MEADOW_KEYS.length / per), h = open ? 50 + rows * 60 : MEADOW_HEAD, box = [x1, y1 - 14 - h, x2, y1 - 14];
  const head = [x1, box[1], x2, box[1] + MEADOW_HEAD], arrow = [x2 - 34, box[1] + MEADOW_HEAD / 2];
  if (!open) return { box, groups: [], title: [x1 + 32, box[1] + 22], head, arrow, open };
  const groups = MEADOW_KEYS.map((key, k) => {
    const x = x1 + 20 + (k % per) * gw, cy = box[1] + 70 + Math.floor(k / per) * 60;
    // ([§9.276] il ciuffo e il suo mini slider, col valore a destra: come
    // slAt ma corto; erano "-" e "+")
    return { key, icon: [x + 40, cy + 16], tip: [x, cy - 22, x + 80, cy + 20], label: [x + 12, cy],
             track: [x + 92, x + 162, cy], value: [x + 190, cy], room: 40 };
  });
  return { box, groups, title: [x1 + 32, box[1] + 22], head, arrow, open };
}
// Il riquadro del pennello: le schede (come la tavolozza) e, sotto, gli
// slider di larghezza e densita' (§9.237: erano "-" e "+") coi loro valori
export function brushLayout(panel) {
  const [x1, y1, x2] = panel, n = BRUSH_KINDS.length, tw = (x2 - x1 - 40) / n;
  const tabs = BRUSH_KINDS.map((kind, k) => ({ kind, x1: x1 + 20 + k * tw + 3, y1: y1 + 62, x2: x1 + 20 + (k + 1) * tw - 3, y2: y1 + 90 }));
  // ([§9.231] i gruppi compatti: l'etichetta e' un'icona)
  const cy = y1 + 128;
  // ([§9.311] sulle texture che possono fare da sfondo: "Riempi tutta la
  // mappa", a destra sulla riga degli slider)
  return { tabs, width: slAt(x1 + 30, cy), density: slAt(x1 + 30 + GROUP_STEP, cy), // (§9.237: slider)
           fill: [Math.max(x1 + 30 + GROUP_STEP, x2 - 20 - 280), cy - 20, x2 - 20, cy + 20] };
}

// [§9.206, richiesta dell'autore] Le impostazioni della nebbia (mapfile.js
// FOG_SETTINGS) in un riquadro di vetro sopra il pannello, quando una nebbia
// e' scelta in "Inserisci" (quelle nuove) o con "Sposta" (quelle scelte):
// per ognuna l'etichetta, lo slider (§9.237: erano "-" e "+") e il valore,
// tre per riga
export const FOG_LABEL = { garrison: "Garrison", density: "Density", speed: "Speed", range: "Range", life: "Duration", count: "Clouds", every: "Every" };
// [§9.255] il riquadro dello stile del ponte scelto (con "Sposta"), sopra il
// riquadro dello strumento: l'etichetta e un tondo per stile, con la
// miniatura del modulo
export function bridgeLayout(panel) {
  const [x1, y1] = panel, h = 70, box = [x1, y1 - 14 - h, x1 + 400, y1 - 14], cy = box[1] + h / 2;
  return { box, label: [x1 + 32, cy], opts: MOD_ITEMS.map((item, k) => ({ item, x: x1 + 230 + k * 58, y: cy, r: 24 })) };
}
export function fogLayout(panel, object) {
  // ([§9.243] anche gli arcieri dentro: una sola, larga quanto due)
  const [x1, y1, x2] = panel, keys = Object.keys(EDIT_SETTINGS[object]), per = keys.length === 1 ? 1.5 : 3, gw = (x2 - x1 - 40) / per;
  const rows = Math.ceil(keys.length / per), h = 24 + rows * 40, box = [x1, y1 - 14 - h, x2, y1 - 14];
  const groups = keys.map((key, k) => {
    const x = x1 + 20 + (k % per) * gw, cy = box[1] + 32 + Math.floor(k / per) * 40;
    // ([§9.243] una sola impostazione: la guida subito dopo l'etichetta, lunga)
    if (keys.length === 1) return { key, label: [x + 12, cy], track: [x + 200, x + 380, cy], value: [x + 432, cy], room: 80 };
    return { key, label: [x + 12, cy], track: [x + gw - 156, x + gw - 82, cy], value: [x + gw - 38, cy], room: 64 };
  });
  return { box, groups };
}
// il valore come si legge: la densita' in %, le velocita' in px al secondo
// (« a sinistra, » a destra: il banco va e viene), l'ampiezza in px, i tempi in s
export function fogValue(object, key, v) {
  if (key === "garrison") return v + " / " + (GARRISON_SETTINGS[object].garrison.length - 1); // §9.243: gli arcieri, sui posti
  if (key === "density") return Math.round(v * 100) + "%";
  if (key === "speed") { const p = Math.round(Math.abs(v) * 60); return object === "nebbia_banco" || !v ? String(p) : v < 0 ? "« " + p : p + " »"; }
  if (key === "range") return v + " px";
  if (key === "life" || key === "every") return v + " s";
  return String(v);
}

// [§9.187] La polilinea: fiumi e strade (le due di §9.97, la marcata e la
// secondaria) disegnati punto per punto, come le polilinee di Tiled; i ponti
// no, per ora (decisione dell'autore). Larghezza e larghezza finale (px,
// quella all'ultimo punto: la linea si allarga o si stringe piano), come le
// proprieta' `larghezza` e `larghezza_fine` di Tiled; di partenza 150 per i
// fiumi e 110 per le strade (tools/tiledkit.py).
export const LINE_KINDS = ["river", "road1", "road2"];
export const LINE_KEY = { river: "rivers", road1: "roads", road2: "roads" };
export const LINE_LABEL = { river: "River", road1: "Road", road2: "Track" };
// ([§9.263] larghezze senza passi, da LINE_MIN al massimo del tipo; i fiumi,
// richiesta dell'autore, fino a 600 px: il 36% piu' di prima, 440)
export const LINE_MIN = 40;
export const LINE_MAX = { river: 600, road1: 440, road2: 440 };
export const LINE_DEFAULT = { river: 150, road1: 110, road2: 110 };
const LINE_TINT = { river: 0xa8783c, road1: 0x88b4c8, road2: 0x8cb0a0 };
export const lineKind = (key, e) => (key === "rivers" ? "river" : e.kind === 2 ? "road2" : "road1");
// il riquadro: le tre schede, larghezza e larghezza finale (slider, §9.237)
export function lineLayout(panel) {
  const B = brushLayout(panel), [x1, y1, x2] = panel, n = LINE_KINDS.length, tw = (x2 - x1 - 40) / n;
  const tabs = LINE_KINDS.map((kind, k) => ({ kind, x1: x1 + 20 + k * tw + 3, y1: y1 + 62, x2: x1 + 20 + (k + 1) * tw - 3, y2: y1 + 90 }));
  return { tabs, width: B.width, end: B.density };
}
// [§9.337] il riquadro delle mura: la parte (rossa, blu) e i comandi.
// [§9.341, richiesta dell'autore: "invece che le scritte Red side e
// l'equivalente blu usa i pallini come facciamo per lo strumento inserisci
// oggetto"] la parte e' l'interruttore dei due pallini di Inserisci
// (paletteLayout side: stesse misure), a sinistra; i comandi accanto
// ([§9.343, richiesta dell'autore] il pulsante della porta, Q; [§9.344,
// richiesta dell'autore: "il tasto porta mettilo a fianco a quelli della
// simmetria cosi' ottimizziamo lo spazio, dagli lo stesso stile grafico
// glass (come fatto ad esempio col dado...)"] al posto del dado di
// Inserisci, in fondo alla riga della simmetria)
// ([§9.346, richiesta dell'autore: "facciamo un secondo switch vicino a
// quello rosso/blu per muro in pietra/palizzata in legno"] accanto alla
// parte, l'interruttore del materiale: il muro sopra, la palizzata sotto)
export const CINTA_MATS = ["pietra", "legno"];
export function cintaLayout(panel) {
  const [x1, y1, x2] = panel, top = y1 + 98, sw = SWITCH_W, mw = 50; // (§9.358: sotto le schede di Inserisci, come le caselle)
  const side = { red: [x1 + 20 + sw / 2, top + CELL / 2 - 14, 11], blue: [x1 + 20 + sw / 2, top + CELL / 2 + 14, 11],
                 box: [x1 + 20 + 4, top + 2, x1 + 20 + sw - 4, top + CELL - 2] };
  const mx = x1 + 20 + sw + 4;
  const mat = { pietra: [mx + mw / 2, top + CELL / 2 - 14, 13], legno: [mx + mw / 2, top + CELL / 2 + 14, 13], box: [mx, top + 2, mx + mw, top + CELL - 2] };
  const tx = mx + mw + 16;
  // ([§9.365] il posto del dado diviso in due: il presidio e la porta)
  const [dx1, dy1, dx2, dy2] = diceLayout(panel), bw = (dx2 - dx1 - 4) / 2;
  return { side, mat, archer: [dx1, dy1, dx1 + bw, dy2], gate: [dx2 - bw, dy1, dx2, dy2], text: [tx, top + 6, x2 - 26 - tx], tabs: paletteTabs(panel) };
}
// il materiale sotto (mx, my), o null
export const cintaMatAt = (B, mx, my) => CINTA_MATS.find((k) => dhypot(mx - B.mat[k][0], my - B.mat[k][1]) <= B.mat[k][2] + 4) || null;
// il pallino della parte sotto (mx, my), o null
export const cintaSideAt = (B, mx, my) => CINTA_SIDES.find((k) => dhypot(mx - B.side[k][0], my - B.side[k][1]) <= B.side[k][2] + 5) || null;
// la distanza di (px, py) dal segmento a-b, e il punto piu' vicino
export function segDist(px, py, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / L2)), qx = a[0] + t * vx, qy = a[1] + t * vy;
  return [dhypot(px - qx, py - qy), qx, qy];
}

// [§9.186, richiesta dell'autore] La simmetria e' un'impostazione degli
// strumenti (Sposta, Inserisci, Pennello), non della mappa: una riga in fondo
// al loro riquadro, "Simmetria" e le quattro modalita'
export const SYM_TOOLS = new Set(["select", "insert", "brush", "line", "erase", "mountain", "cinta"]); // §9.187: anche la polilinea; §9.194: la gomma; §9.214: la montagna; §9.340: le mura
// [§9.227, richiesta dell'autore] "Inserisci": il dado degli stili, in fondo
// alla riga della simmetria: acceso, ogni oggetto con piu' stili si
// inserisce con uno stile a caso
export function diceLayout(panel) {
  const [, y1, x2] = panel, y = y1 + 168;
  return [x2 - 24 - 70, y, x2 - 24, y + 32];
}
export function symLayout(panel) {
  // ([§9.227] piu' strette se a destra non c'e' posto per il dado)
  // ([§9.231] le modalita' subito dopo l'icona della simmetria, pillole da 120)
  const [x1, y1, x2] = panel, y = y1 + 168, gap = 8, left = x1 + 96, w = Math.max(90, Math.min(120, Math.floor((x2 - 24 - 70 - 16 - left - 3 * gap) / 4)));
  return { label: [x1 + 30, y + 16], opts: SYMMETRY.map((mode, k) => ({ mode, x1: left + k * (w + gap), y1: y, x2: left + k * (w + gap) + w, y2: y + 32 })) }; // (§9.222: 32, prima 26: lo schema al posto del nome)
}

// [§9.203] la foto di una macchia a particelle (nuovi.json, tools/19_natura.mjs)
export const naturaSprite = (name) => "ed_natura_" + name;

// Il colore di una macchia senza sprite nella tavolozza e nei segnaposto
// (BGR): erba, grano, fili d'erba, fiori
const DECOR_TINT = { burst_erba1: [0x3c7a46], burst_grano1: [0x4fb0c8], chiazzaparticellare: [0x5a8a6a],
                     fiori_prato: [0x3030d0, 0x30d0e0, 0xe0e0f0], fiori_papaveri: [0x2020c8], fiori_papaveri_erba: [0x2020c8, 0x3c7a46],
                     fiori_gialli_erba: [0x30d0e0, 0x3c7a46],
                     sk_nebbia: [0xe8e8e8], nebbia_banco: [0x909090] }; // §9.205: la nebbia

// ------------------------------------------------------------- l'editor

// Avvio da app.js: r e assets gia' pronti (atlas e font), il canvas, le
// opzioni del giocatore, toast e progress per i messaggi e la barra.
export async function runEditor({ r, assets, canvas, settings, params, toast, progress }) {
  const [objects, masks] = await Promise.all(["objects.json", "masks.json"].map(async (f) => (await fetch("assets/" + f)).json()));
  const ctx = { r, assets, objects, masks: masks.sprites };
  const draw = new Draw(r, assets);
  const input = new Input(canvas);
  let scene = await EditScene.load(ctx, newMap(), progress);
  const view = new EditorView(scene.map.width, scene.map.height);
  // open: il pannello "Apri mappa"; confirm: la conferma prima di perdere le
  // modifiche ({ action }); loading: si carica qualcosa (niente comandi).
  // Sposta: sel (le voci scelte), over (la voce sotto il puntatore), move
  // (trascinando la scelta), box (il riquadro di scelta), clip (le copie da
  // incollare). Inserisci: cat e scroll (la tavolozza), pick (la casella
  // scelta: { cat, i }), style (lo stile scelto di ogni casella, §9.183).
  const ITEMS = CATALOG.map((k) => paletteItems(k, objects));
  // [§9.184] mapId: la mappa nel browser (null: non ancora salvata li');
  // saved: la versione della scena salvata; meta: impostazioni cambiate dopo;
  // dom: un pannello HTML aperto (impostazioni, salva: l'editor aspetta)
  const ed = { tool: "select", hover: null, drag: null, view, label: "", open: null, confirm: null, loading: false,
               mapId: null, file: null, saved: 0, meta: false, dom: null, // §9.188: file, il file collegato
               sel: new Set(), over: null, move: null, box: null, clip: null,
               cat: 0, scroll: CATALOG.map(() => 0), pick: null, style: ITEMS.map((l) => l.map(() => 0)), palHover: null,
               // [§9.185] il pennello: cosa, larghezza (px) e densita' (0..5, §9.263: coi decimali), la pennellata in corso
               brush: { kind: "forest", w: 600, d: 3, mix: { ...MEADOW_DEFAULT } }, stroke: null, // (§9.276: le densita', non i passi)
               mixTip: null, // [§9.218] l'icona sotto il puntatore (il suo nome)
               meadowOpen: true, meadowHover: false, // [§9.318] il riquadro delle particelle aperto; la riga del titolo sotto il puntatore
               // [§9.186] la simmetria di ogni strumento (spenta di partenza)
               sym: { select: "none", insert: "none", brush: "none", line: "none", erase: "none", mountain: "none", cinta: "none" }, symHover: null,
               // [§9.194] la gomma (larghezza in px, §9.263; cancellando); le mura:
               // il "+" da cui si prolunga (wall) e il pulsante sotto il puntatore
               erase: { w: 600 }, erasing: false,
               // [§9.195] la parte che si vede in Unita' ed Edifici
               sideFilter: "red",
               colScroll: 0, // [§9.196] la colonna che scorre (schermi bassi)
               // [§9.314] dove l'autore ha portato il riquadro ({dx, dy}, tenuto nel
               // browser) e il trascinamento in corso
               panelOff: loadPanelOff(), pdrag: null,
               // [§9.206] le impostazioni della nebbia nuova (Inserisci) e il "-" o "+" sotto il puntatore
               fogSet: Object.fromEntries(Object.entries(EDIT_DEFAULTS).map(([k, v]) => [k, { ...v }])), slHover: null, slide: null, // §9.237: lo slider sotto il puntatore, quello trascinato
               // [§9.187] la polilinea: il tipo e le larghezze di partenza (px, per tipo; §9.263),
               // la linea che si disegna (punti), la linea scelta ({ key, e, vi }), il punto trascinato
               line: { kind: "river", w: { ...LINE_DEFAULT }, we: { ...LINE_DEFAULT } },
               drawing: null, lsel: null, ldrag: null,
               // [§9.214] la montagna: i parametri delle nuove (i valori; §9.263), quella
               // che si disegna ({ step: "crest" | "base", crest, base, seed, edit }), la scelta
               // ({ e }), il punto trascinato, le forme gia' fatte (l'anteprima)
               dice: false, // [§9.227] Inserisci: lo stile a caso a ogni inserimento
               mtn: { height: 260, width: 520, rough: 0.5, detail: 0.5, skin: "rock" }, mdraw: null, msel: null, mdrag: null, mcache: new Map(),
               cinta: { side: "red", mat: "pietra" }, cdraw: null, csel: null, cgate: false, carch: false, cgsel: null, // [§9.343] il modo porta, la porta scelta
               // [§9.337] le mura: la parte delle nuove, la catena che si disegna, quella scelta
               mseed: null, mprev: null, // [§9.334] il seme della prossima montagna, l'anteprima prima del primo clic
               mmove: null, mover: null, // [§9.237] la montagna trascinata con Sposta, quella sotto il puntatore
               mpick: null }; // [§9.239] la montagna scelta con Sposta (Canc la toglie)
  const symMode = () => ed.sym[ed.tool] || "none";
  // [§9.183] la casella scelta, il suo stile ({ object, sprite? }) e quanti ne ha
  const pickedItem = () => (ed.pick ? ITEMS[ed.pick.cat][ed.pick.i] : null);
  const styleOfCell = (cat, i) => ITEMS[cat][i].styles[ed.style[cat][i]];
  const pickedStyle = () => (ed.pick ? styleOfCell(ed.pick.cat, ed.pick.i) : null);
  // [§9.195] le caselle che si vedono (in Unita' ed Edifici solo quelle della
  // parte scelta), o null: tutte
  const shownIdx = (cat) => (SIDE_TABS.has(CATALOG[cat].key) ? ITEMS[cat].map((q, i) => (q.side && q.side !== ed.sideFilter ? -1 : i)).filter((i) => i >= 0) : null);
  const paletteNow = (panel) => paletteLayout(panel, ed.cat, ed.scroll[ed.cat], shownIdx(ed.cat));
  // [§9.197, richiesta dell'autore] nell'editor la freccina nera classica
  // (stile Mac, col bordo bianco) al posto della spada del gioco: un cursore
  // CSS (SVG), disegnato dal sistema; la punta e' il punto caldo
  canvas.style.cursor = ARROW_CURSOR;
  let cursorNow = ARROW_CURSOR;
  const setCursor = (v) => { if (v !== cursorNow) { cursorNow = v; canvas.style.cursor = v; } };
  const clear = [0x1b / 255, 0x1d / 255, 0x17 / 255]; // fuori dalla mappa: il colore della pagina (index.html)
  const OUTSIDE = 0x171d1b; // lo stesso, in BGR per Draw

  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
    view.resize(w, h);
  };
  window.addEventListener("resize", resize);
  resize();
  view.centre(scene.map.width / 2, scene.map.height / 2);

  const toMenu = () => { location.search = "?room=menu"; };
  // ([§9.203, richiesta dell'autore] nell'editor niente clic dei pulsanti,
  // §9.168: "diventa fastidioso dopo un po' in un ambiente silenzioso come
  // quello dell'editor")
  const dirty = () => scene.version !== ed.saved || ed.meta;
  const markSaved = () => { ed.saved = scene.version; ed.meta = false; };
  // [§9.182] prima di perdere le modifiche, la conferma
  // [§9.187, richiesta dell'autore] con la mappa cambiata, prima di uscire (o
  // di aprirne un'altra): "Salvare le modifiche?" Salva (poi esce: dal
  // pannello se la mappa non e' ancora nel browser), Non salvare, Annulla
  const guard = (action) => {
    if (!dirty()) { action(); return; }
    ed.confirm = { text: "Save the changes to this map?", esc: null,
                   buttons: [{ label: "Save", action: () => saveThen(action) }, { label: "Don't save", action }, { label: "Cancel", action: null }] };
  };
  const saveThen = async (action) => { if (await quickSave()) action(); else if (ed.dom) ed.afterSave = action; };
  const busy = async (fn) => {
    ed.loading = true;
    try { await fn(); } catch (e) { console.error(e); toast(tr("This map could not be opened"), "warning"); } finally { ed.loading = false; }
  };

  // un'altra mappa: la scena nuova, la vista sulla sua vista iniziale; id:
  // la mappa nel browser, se viene da li'
  // [§9.188] file: il file collegato (FileSystemFileHandle), se viene da li'
  const setScene = (s, label, id = null, file = null) => {
    scene.ground.free();
    scene = s;
    Object.assign(ed, { label, sel: new Set(), over: null, move: null, box: null, mapId: id, file, saved: s.version, meta: false,
                        drawing: null, lsel: null, mdraw: null, msel: null, mdrag: null, mprev: null }); // (§9.334: l'anteprima della montagna, per la mappa nuova)
    view.setMap(s.map.width, s.map.height);
    const v = s.map.view;
    view.centre(v.x + v.w / 2, v.y + v.h / 2);
  };
  // [§9.184] la stessa mappa con misure o sfondo nuovi: la scena rifatta,
  // con la cronologia di annulla e ripeti (le voci sono le stesse)
  const rebuildScene = () => busy(async () => {
    const old = scene, s = await EditScene.load(ctx, old.map, progress);
    Object.assign(s, { undoList: old.undoList, redoList: old.redoList, version: old.version });
    old.ground.free();
    scene = s;
    Object.assign(ed, { sel: new Set(), over: null, move: null, box: null });
    view.setMap(s.map.width, s.map.height);
  });
  // [§9.184] una mappa che arriva da fuori (il browser, un file): convalidata
  const openData = async (data, id, file = null) => {
    const v = validateMap(data, allowedObjects(), objects);
    if (v.errors) { console.warn("[editor] mappa non valida:", v.errors); throw new Error("mappa non valida"); }
    if (v.map.lock && !(await askPassword(v.map))) return; // §9.198
    setScene(await EditScene.load(ctx, v.map, progress), v.map.name, id, file);
  };
  // [§9.198] una mappa con la password: si apre solo con quella giusta
  // (true), se no resta la mappa di prima (false)
  const askPassword = (map) => new Promise((resolve) => {
    const [p, close] = panel(tr("This map is protected by a password"));
    const done = (ok) => { close(); resolve(ok); };
    p.onEscape = () => done(false);
    const t = document.createElement("div");
    setDomText(t, map.name || tr("Untitled map"), { font: "overdue", colour: "#222", width: 600 });
    p._add(t);
    const pw = document.createElement("input");
    pw.type = "password"; pw.maxLength = 64; pw.dataset.net = "password";
    Object.assign(pw.style, INPUT);
    line(p, tr("Password")).append(pw);
    const row = p.row();
    const go = () => { if (lockOpens(map.lock, pw.value)) done(true); else { p.status(tr("Wrong password."), "error"); pw.select(); } };
    p.button(row, tr("Open"), go, { primary: true, name: "unlock" });
    p.button(row, tr("Cancel"), () => done(false), { name: "cancel" });
    pw.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    setTimeout(() => pw.focus(), 0);
  });
  const openSaved = (id) => busy(async () => openData(await loadMap(id), id));
  const openFile = async () => {
    const res = await openMapFile();
    if (!res) return;
    if (res.invalid) { toast(tr("This map could not be opened"), "warning"); return; }
    busy(() => openData(res.data, null, res.handle || null)); // §9.188: collegata al file, dove si puo'
  };
  // [§9.182] un modello: la mappa della schermaglia diventa una mappa nuova
  const openTemplate = (room) => busy(async () => {
    const data = expandModItems(await (await fetch(`assets/rooms/${room}.json`)).json()); // §9.253: i ponti modulari, pezzo per pezzo
    const v = validateMap({ ...roomToScenario(data), name: "" }, allowedObjects(), objects); // (anche i modelli: le informazioni di partenza)
    if (v.errors) throw new Error("modello non valido: " + v.errors.join(", "));
    setScene(await EditScene.load(ctx, v.map, progress), tr("New map from {map}", { map: mapLabel(room) }));
  });
  const newBlank = () => busy(async () => setScene(await EditScene.load(ctx, newMap(), progress), ""));
  // la tavolozza: gli sprite di tutti gli oggetti che si inseriscono (e le
  // particelle delle macchie, nel tier gioco)
  // (in sottofondo: intanto l'editor risponde, la tavolozza scrive
  // "Caricamento"; senza la barra di caricamento, che coprirebbe la mappa)
  let catalog = "no"; // "loading", "ready"
  const ensureCatalog = () => {
    if (catalog !== "no") return;
    catalog = "loading";
    const names = catalogObjects();
    const cinta = assets.sprites.cinta_torre ? [assets.sprites.cinta_torre.group] : []; // §9.337: gli sprite delle mura nuove
    assets.load([...new Set([...assets.groupsOfTier("core", "gioco"), ...groupsFor(assets, objects, names), ...cinta])], BRUSH_KINDS.filter((k) => BG_NAMES[k])) // §9.185: gli sfondi delle texture
      .then(() => { catalog = "ready"; if (scene && scene.ground) scene.ground.reset(); }, (e) => { console.error(e); catalog = "no"; }); // ([§9.255] i ponti gia' messi, cotti senza i loro sprite: da cuocere di nuovo)
  };
  const setTool = (t) => {
    if (ed.stroke || ed.ldrag || ed.erasing || ed.mdrag) return;
    if (t !== ed.tool) Object.assign(ed, { drawing: null, lsel: null, mdraw: null, msel: null, cdraw: null, csel: null, cgate: false, carch: false, cgsel: null }); // (§9.337: le mura; §9.343: la porta) // §9.187; §9.194: il prolungamento delle mura; §9.214
    ed.tool = t;
    if (t === "insert" || t === "brush" || t === "line" || t === "select" || t === "cinta") ensureCatalog(); // (§9.255: i ponti delle strade, e il loro stile)
  };

  // ---------------------------------------------------------- modifiche
  const inMap = (x, y) => x >= 0 && y >= 0 && x <= scene.map.width && y <= scene.map.height;
  // [§9.317] un tratto di mura che tocca la mappa (anche mezzo fuori) e uno
  // tutto dentro (il solo che puo' diventare porta)
  const touchesMap = (e) => boxTouches(scene.maskBox(e), scene.map.width, scene.map.height);
  // [§9.191] una partenza per parte: si possono aggiungere le partenze di
  // `list` (voci), togliendo prima quelle di `minus`?
  const canStart = (list, minus = []) => SIDES.every((side) => {
    const n = (l) => l.filter((e) => isStart(e) && e.side === side).length; // (§9.203: i municipi no)
    return scene.starts(side) - n(minus) + n(list) <= 1;
  });
  const ONE_START = "Each side has one starting position.";
  // la voce che "Inserisci" mette in (x, y) e, con la simmetria, la gemella
  const toPlace = (x, y) => {
    const st = pickedStyle();
    if (!st) return [];
    // [§9.245] un ponte modulare: rampa, moduli e rampa, quanti ne servono
    // per passare il fiume sotto il puntatore (senza simmetria, per ora)
    // ([§9.247] l'angolo piu' di traverso al fiume, fra quelli dello stile)
    if (MOD_ITEMS.includes(st.object)) {
      const rc = riverCells(scene.world);
      return [...modLayoutBest(st.object, x, y, (px, py) => !!rc && riverIn(rc, px - 2, py - 2, px + 2, py + 2))];
    }
    const e = { object: st.object, x: Math.round(x), y: Math.round(y), scale_x: 1, scale_y: 1, rotation: 0 };
    if (st.sprite) e.sprite = st.sprite; // (la variante, come la scrive tools/12)
    if (st.side) e.side = st.side; // §9.191
    if (st.hall) e.hall = true; // §9.203: un municipio, non una partenza
    // ([§9.206] la nebbia; [§9.243] gli arcieri dentro)
    if (EDIT_SETTINGS[st.object]) for (const [k, v] of Object.entries(settingsPatch(st.object, ed.fogSet[st.object]))) if (v !== undefined) e[k] = v;
    const t = scene.twinAt(e, symMode());
    return t ? [e, t] : [e];
  };
  const place = (x, y) => {
    if (!inMap(x, y) || catalog !== "ready") return;
    const list = toPlace(x, y);
    if (!list.length) return;
    if (!canStart(list)) { toast(tr(ONE_START), "warning"); return; }
    scene.add(list);
    // [§9.227] col dado lo stile dopo a caso (uno diverso; non le mura: i
    // loro stili sono i due versi)
    const it = pickedItem();
    if (ed.dice && it && it.styles.length > 1 && !it.key.startsWith("wall")) {
      const { cat, i } = ed.pick, n = it.styles.length;
      ed.style[cat][i] = (ed.style[cat][i] + 1 + Math.floor(vrand() * (n - 1))) % n;
    }
  };
  // [§9.183] S (Maiusc+S all'indietro): lo stile dopo della casella scelta
  // ("Inserisci") o delle voci scelte ("Sposta", con annulla)
  const nextStyle = (dir) => {
    if (ed.tool === "insert" && ed.pick) {
      const { cat, i } = ed.pick, n = ITEMS[cat][i].styles.length, it = ITEMS[cat][i];
      // [§9.193] una casella di uno schieramento: la stessa dell'altro
      // ([§9.194] le mura hanno anche gli stili, i due versi: S li gira)
      if (it.side && n === 1) {
        const j = ITEMS[cat].findIndex((q) => q.side && q.side !== it.side && q.styles[0].object === it.styles[0].object);
        if (j >= 0) { ed.pick = { cat, i: j }; ed.sideFilter = ITEMS[cat][j].side; } // §9.195: e l'interruttore
        return;
      }
      ed.style[cat][i] = (ed.style[cat][i] + dir + n) % n;
    } else if (ed.tool === "select") {
      const list = scene.withTwins(selected(), symMode()).filter((e) => stylesOf(e, objects)); // §9.184: anche le gemelle
      const next = (e) => { const S = stylesOf(e, objects); return S.styles[(S.at + dir + S.styles.length) % S.styles.length]; };
      // [§9.191] lo schieramento di una partenza: sempre una per parte
      if (!canStart(list.map((e) => ({ ...e, ...next(e) })), list)) { toast(tr(ONE_START), "warning"); return; }
      scene.modify(list, (e) => {
        const st = next(e);
        // ([§9.203] la casa: lo stile nel suo schieramento)
        return { object: st.object, ...(st.side ? { side: st.side } : {}), ...(st.sprite ? { sprite: st.sprite } : {}) };
      });
    }
  };
  const selected = () => [...ed.sel].filter((e) => scene.instOf(e));
  // [§9.255] la voce e, o tutto il suo ponte se e' un pezzo di un ponte modulare
  const wholeOf = (e) => {
    if (!e || !MOD_PIECES.has(e.object)) return [e];
    const st = styleOf(e.object), g = bridgeGroups(scene.map.instances.filter((q) => styleOf(q.object) === st)).find((q) => q.pieces.includes(e));
    return g ? g.pieces : [e];
  };
  const tidySel = () => { for (const e of ed.sel) if (!scene.instOf(e)) ed.sel.delete(e); };
  // [§9.206] la nebbia di cui il riquadro mostra le impostazioni: quella
  // scelta in "Inserisci" (le nuove) o le voci di nebbia scelte con "Sposta"
  // (della specie della prima, con le gemelle), o null
  const fogTarget = () => {
    if (ed.tool === "insert" && ed.pick) {
      const o = pickedStyle().object;
      return EDIT_SETTINGS[o] ? { object: o, values: ed.fogSet[o], list: null } : null;
    }
    if (ed.tool === "select" && !ed.move && !ed.box) {
      const first = selected().find((e) => EDIT_SETTINGS[e.object]);
      if (!first) return null;
      return { object: first.object, values: settingsOf(first), list: scene.withTwins(selected().filter((e) => e.object === first.object), symMode()) };
    }
    return null;
  };
  // [§9.255] i ponti modulari scelti con "Sposta" (senza nebbie scelte): i
  // loro gruppi di pezzi e la casella del primo, o null
  const bridgeTarget = () => {
    if (ed.tool !== "select" || ed.move || ed.box || fogTarget()) return null;
    const groups = bridgeGroups(selected());
    return groups.length ? { groups, item: itemOfStyle(groups[0].style) } : null;
  };
  // [§9.258, richiesta dell'autore: "quando sposto il ponte devo vedere
  // l'anteprima di tutto il ponte che si sposta, non solo del railing. Quando
  // sto spostando il ponte e sono sopra un fiume il ponte deve prendere
  // l'angolo tangente al fiume come quando lo posiziono per la prima volta"]
  // Le voci trascinate con "Sposta": quelle che si spostano come sempre
  // (plain) e i ponti modulari (groups). I pezzi dei ponti sono cotti nel
  // suolo: trascinando restano fermi (con le loro ringhiere) e si disegna
  // il ponte intero dove andra' (bridgePlan, drawMap).
  const moveParts = (list, twins) => {
    const plain = (L) => L.filter((e) => !MOD_PIECES.has(e.object));
    return { plain: plain(list), twinPlain: plain(twins), groups: bridgeGroups(list), twinGroups: bridgeGroups(twins), plan: null, wet: null, planKey: null };
  };
  // dove va ogni ponte trascinato di (dx, dy) (le gemelle a specchio): se il
  // suo mezzo spostato (o il puntatore) e' sull'acqua, rifatto li' come con
  // "Inserisci" (l'angolo piu' di traverso al fiume, i moduli che servono,
  // sull'acqua senza ponti); altrimenti gli stessi pezzi, spostati
  const bridgePlan = (M, rx, ry) => {
    if (!M.groups.length && !M.twinGroups.length) return;
    const key = M.dx + "," + M.dy;
    if (M.planKey === key) return;
    M.planKey = key;
    const wet = M.wet || (M.wet = waterOnly(scene.world)), [ux, uy] = mirrorDelta(symMode(), M.dx, M.dy);
    const one = (g, dx, dy, ptr, twin) => {
      const [cx, cy] = bridgeCenter(g), ax = cx + dx, ay = cy + dy;
      const at = wet(ax, ay) ? [ax, ay] : ptr && wet(ptr[0], ptr[1]) ? ptr : null;
      const L = at ? modLayoutBest(itemOfStyle(g.style), at[0], at[1], wet) : [];
      if (L.length) return { g, pieces: [...L], fresh: true, twin, dx, dy };
      return { g, pieces: g.pieces.map((e) => ({ ...e, x: e.x + dx, y: e.y + dy })), fresh: false, twin, dx, dy };
    };
    M.plan = [...M.groups.map((g) => one(g, M.dx, M.dy, [rx, ry], false)), ...M.twinGroups.map((g) => one(g, ux, uy, null, true))];
  };
  // [§9.255, richiesta dell'autore: "quando seleziona un ponte nell'editor
  // l'utente deve poterne cambiare lo stile"] i ponti scelti (con le gemelle,
  // con la simmetria) rifatti nello stile `item`, allo stesso angolo e nello
  // stesso punto (sull'acqua senza ponti): un passo solo da annullare; restano
  // scelti
  const restyle = (T, item) => {
    const pieces = T.groups.flatMap((g) => g.pieces), groups = bridgeGroups(scene.withTwins(pieces, symMode()));
    if (groups.every((g) => itemOfStyle(g.style) === item)) return;
    const wet = waterOnly(scene.world), keep = [], fresh = [];
    scene.begin();
    for (const g of groups) {
      const L = itemOfStyle(g.style) === item ? [] : restyleBridge(g, item, wet);
      if (!L.length) { keep.push(...g.pieces); continue; }
      scene.remove(g.pieces);
      scene.add(L);
      fresh.push(...L);
    }
    scene.end();
    ed.sel = new Set([...keep.filter((e) => pieces.includes(e)), ...fresh]);
  };
  // la disposizione, col riquadro della nebbia se c'e' (il puntatore li' non tocca la mappa)
  // ([§9.255] o con quello dello stile del ponte)
  // ([§9.314] col riquadro dove l'ha portato l'autore; se il riquadro in piu',
  // sopra, uscirebbe dalla finestra, il riquadro scende quanto serve)
  const layoutNow = () => {
    const extras = (L) => {
      const F = fogTarget();
      if (ed.tool === "brush" && ed.brush.kind === "grass") return [meadowLayout(L.panel, ed.meadowOpen).box]; // §9.216
      if (F) return [fogLayout(L.panel, F.object).box];
      if (bridgeTarget()) return [bridgeLayout(L.panel).box];
      return null;
    };
    let L = editorLayout(view.cssW, view.cssH, ed.colScroll, ed.panelOff), X = extras(L);
    if (X && ed.panelOff) { // (lo spazio per quello sopra; al suo posto in basso c'e' sempre)
      L = editorLayout(view.cssW, view.cssH, ed.colScroll, ed.panelOff, L.panel[1] - X[0][1]);
      X = extras(L);
    }
    if (X) L.extra = X;
    return L;
  };
  // un'impostazione al valore v (§9.263: senza passi): per le nebbie nuove, o
  // (con annulla) per quelle scelte
  const fogRange = (object, key) => { const vals = EDIT_SETTINGS[object][key]; return [Math.min(...vals), Math.max(...vals)]; };
  const fogRound = (key) => (key === "density" || key === "speed" ? roundTo(0.01) : roundTo(1));
  const setFog = (F, key, v) => {
    const cur = F.values[key], [lo, hi] = fogRange(F.object, key), nv = fogRound(key)(Math.max(lo, Math.min(hi, v)));
    if (nv === cur) return;
    if (!F.list) { ed.fogSet[F.object][key] = nv; return; }
    scene.modify(F.list, (e) => settingsPatch(e.object, { ...settingsOf(e), [key]: nv }));
  };
  // [§9.314] c'e' un comando del riquadro sotto il puntatore? (li' non si
  // trascina il riquadro: gli slider, la simmetria, le schede, la fila degli
  // oggetti con le frecce, il dado, l'interruttore rosso / blu, i pulsanti
  // della montagna, "Riempi tutta la mappa")
  const panelControl = (L, mx, my) => {
    const P = L.panel, box = (q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2]);
    if (sliders(L).some((o) => onSlider(o.G, mx, my))) return true;
    if (SYM_TOOLS.has(ed.tool) && symLayout(P).opts.some(box)) return true;
    if (ed.tool === "insert") {
      const Q = paletteNow(P);
      if (inRect(mx, my, diceLayout(P)) || inRect(mx, my, Q.strip) || Q.tabs.some(box)) return true;
      if ((Q.prev && inRect(mx, my, Q.prev)) || (Q.next && inRect(mx, my, Q.next))) return true;
      if (Q.side && (inRect(mx, my, Q.side.box) || ["red", "blue"].some((k) => dhypot(mx - Q.side[k][0], my - Q.side[k][1]) <= Q.side[k][2] + 5))) return true;
    }
    if (ed.tool === "line" && lineLayout(P).tabs.some(box)) return true;
    if (ed.tool === "cinta") { const B = cintaLayout(P); if (B.tabs.some(box) || inRect(mx, my, B.side.box) || cintaSideAt(B, mx, my) || inRect(mx, my, B.mat.box) || inRect(mx, my, B.gate) || inRect(mx, my, B.archer)) return true; } // §9.337, §9.341, §9.343, §9.346
    if (ed.tool === "mountain") {
      const B = mountainLayout(P);
      if (inRect(mx, my, B.seed) || inRect(mx, my, B.auto) || B.skins.some((q) => dhypot(mx - q.x, my - q.y) <= q.r + 4)) return true;
    }
    if (ed.tool === "brush") {
      const B = brushLayout(P), k = ed.brush.kind;
      if (B.tabs.some(box) || (MAP_BACKGROUNDS.includes(k) && k !== scene.map.background && inRect(mx, my, B.fill))) return true;
    }
    return false;
  };
  // [§9.237] gli slider dei riquadri di adesso: { id, G (la disposizione),
  // min, max, round, cur() il valore, set(v) lo cambia, group: cambia la
  // mappa (un passo di "annulla" a trascinamento) } ([§9.263] valori senza
  // passi: prima n passi e cur() il passo)
  const sliders = (L) => {
    const out = [], add = (id, G, min, max, round, cur, set, group = false) => out.push({ id, G, min, max, round, cur, set, group });
    const FT = fogTarget();
    if (FT) {
      for (const G of fogLayout(L.panel, FT.object).groups) {
        const [lo, hi] = fogRange(FT.object, G.key);
        add("fog:" + G.key, G, lo, hi, fogRound(G.key), () => { const F = fogTarget(); return F ? F.values[G.key] : lo; }, (v) => { const F = fogTarget(); if (F) setFog(F, G.key, v); }, !!FT.list);
      }
    }
    if (ed.tool === "line") {
      const B = lineLayout(L.panel), kind = ed.lsel ? lineKind(ed.lsel.key, ed.lsel.e) : ed.line.kind;
      const curOf = (q) => {
        if (ed.lsel) { const e = ed.lsel.e; return q === "w" ? e.width : e.widthEnd ?? e.width; }
        return (q === "w" ? ed.line.w : ed.line.we)[ed.line.kind];
      };
      for (const [q, G] of [["w", B.width], ["e", B.end]]) add("line:" + q, G, LINE_MIN, LINE_MAX[kind], roundTo(1), () => curOf(q), (v) => setLine(q, v), !!ed.lsel);
    }
    if (ed.tool === "mountain") {
      const B = mountainLayout(L.panel), e = ed.msel && ed.msel.e, pk = e ? ed.msel.peak : null;
      for (const k of MTN_KEYS) {
        if (pk !== undefined && pk !== null && k === "height") {
          const pCur = () => (ed.msel && ed.msel.e && ed.msel.e.peaks ? ed.msel.e.peaks[pk] : 1);
          add("mtn:peak", B[k], PEAK_RANGE[0], PEAK_RANGE[1], peakRound, pCur, (v) => { if (!ed.mdraw && ed.msel) peakSet(ed.msel.e, pk, v); }, true);
          continue;
        }
        const S = MOUNTAIN_STEPS[k], cur = () => { const m = ed.msel && ed.msel.e; return m ? m[k] ?? ed.mtn[k] : ed.mtn[k]; };
        add("mtn:" + k, B[k], S[0], S[S.length - 1], k === "rough" || k === "detail" ? roundTo(0.01) : roundTo(1), cur, (v) => { if (!ed.mdraw) mSet(k, v); }, !!e);
      }
    }
    if (ed.tool === "erase") add("erase:w", brushLayout(L.panel).width, BRUSH_W[0], BRUSH_W[1], roundTo(1), () => ed.erase.w, (v) => { ed.erase.w = v; });
    if (ed.tool === "brush") {
      const B = brushLayout(L.panel);
      add("brush:w", B.width, BRUSH_W[0], BRUSH_W[1], roundTo(1), () => ed.brush.w, (v) => { ed.brush.w = v; });
      if (ed.brush.kind === "forest") add("brush:d", B.density, 0, BRUSH_SPACING.length - 1, roundTo(0.01), () => ed.brush.d, (v) => { ed.brush.d = v; });
      // ([§9.276] le particelle dell'erba: un mini slider per una, al decimo)
      if (ed.brush.kind === "grass") {
        for (const G of meadowLayout(L.panel, ed.meadowOpen).groups) add("mix:" + G.key, G, 0, MEADOW_MAX, roundTo(0.1), () => ed.brush.mix[G.key], (v) => { ed.brush.mix[G.key] = v; });
      }
    }
    return out;
  };
  // [§9.263] la larghezza (q "w") o la larghezza finale ("e") della linea
  // scelta (con la gemella e i suoi ponti, §9.256) o di quelle nuove: v px
  const setLine = (q, v) => {
    if (ed.lsel) {
      const { key, e } = ed.lsel, max = LINE_MAX[lineKind(key, e)], nv = Math.max(LINE_MIN, Math.min(max, Math.round(v)));
      withBridges(key, lineAndTwin(key, e), () => { // (§9.256: il fiume piu' largo o piu' stretto, i suoi ponti)
        scene.modifyFeatures(key, lineAndTwin(key, e), (f) => {
          const w = f.width, we = f.widthEnd ?? f.width;
          if (q === "w") return we === w ? { width: nv } : { width: nv, widthEnd: we };
          return Math.abs(nv - w) <= LINE_SNAP ? { widthEnd: undefined } : { widthEnd: nv };
        });
        for (const f of lineAndTwin(key, e)) if (f.widthEnd === undefined) delete f.widthEnd;
      });
    } else {
      const k = ed.line.kind, W0 = ed.line.w, E0 = ed.line.we, nv = Math.max(LINE_MIN, Math.min(LINE_MAX[k], Math.round(v)));
      if (q === "w") { const linked = E0[k] === W0[k]; W0[k] = nv; if (linked) E0[k] = nv; } else E0[k] = Math.abs(nv - W0[k]) <= LINE_SNAP ? W0[k] : nv;
    }
  };
  const copy = () => {
    const list = selected();
    if (!list.length) return;
    const cx = list.reduce((a, e) => a + e.x, 0) / list.length, cy = list.reduce((a, e) => a + e.y, 0) / list.length;
    ed.clip = list.map((e) => ({ ...e, x: e.x - cx, y: e.y - cy }));
  };
  // [§9.195] taglia: copia e toglie (come Canc, con le gemelle)
  const cut = () => {
    if (!ed.sel.size) return;
    copy();
    scene.remove(scene.withTwins(selected(), symMode()));
    ed.sel.clear();
  };
  // [§9.195] i pulsanti della colonna: annulla, taglia, copia, incolla (al
  // centro della vista, scelto, con "Sposta": si trascina dove serve)
  const editEnabled = (key) => (key === "undo" ? scene.undoList.length > 0 : key === "redo" ? scene.redoList.length > 0
    : key === "paste" ? !!ed.clip : selected().length > 0);
  const editAction = (key) => {
    if (!editEnabled(key)) return;
    if (key === "undo") { if (scene.undo()) tidySel(); }
    else if (key === "redo") { if (scene.redo()) tidySel(); } // §9.199
    else if (key === "cut") cut();
    else if (key === "copy") copy();
    else if (key === "paste") {
      setTool("select");
      paste(Math.round(view.x + view.w / 2), Math.round(view.y + view.h / 2));
    }
  };
  const paste = (x, y) => {
    if (!ed.clip) return;
    let list = ed.clip.map((e) => ({ ...e, x: Math.round(x + e.x), y: Math.round(y + e.y) }));
    list = list.concat(list.map((e) => scene.twinAt(e, symMode())).filter(Boolean)); // §9.184: con la simmetria, le gemelle
    if (!canStart(list)) { list = list.filter((e) => !isStart(e)); toast(tr(ONE_START), "warning"); } // §9.191
    if (!list.length) return;
    scene.add(list);
    ed.sel = new Set(list);
  };

  // ------------------------------------------------------------- pennello
  // [§9.185] la pennellata: comincia (un gruppo: un passo solo da annullare),
  // va avanti a ogni passo col tasto tenuto, finisce lasciandolo
  // [§9.186] l'area e' un ovale assonometrico: largo brushR, alto brushR x ISO
  const brushR = () => ed.brush.w / 2;
  const brushRY = () => brushR() * ISO;
  const inOval = (x, y, cx, cy, r, ry) => ((x - cx) / r) * ((x - cx) / r) + ((y - cy) / ry) * ((y - cy) / ry) <= 1;
  const symOn = () => symMode() !== "none";
  const twinPoint = (x, y) => mirrorPoint(symMode(), scene.map.width, scene.map.height, x, y);
  const strokeStart = (erase) => {
    scene.begin();
    const st = ed.stroke = { erase, dabs: [], kind: ed.brush.kind };
    if (st.kind === "forest" && !erase) {
      st.spacing = brushSpacing(ed.brush.d);
      st.grid = new TreeGrid(st.spacing);
      for (const e of scene.trees()) st.grid.add(e.x, e.y);
    }
  };
  const treeAt = ([x, y]) => {
    const ch = objects.albero.choices;
    return { object: "albero", x, y, scale_x: 1, scale_y: 1, rotation: 0, sprite: ch[Math.floor(vrand() * ch.length)] };
  };
  const strokeStep = (x, y) => {
    const st = ed.stroke, r = brushR();
    if (st.kind === "forest" && !st.erase) {
      const ok = (px, py) => inMap(px, py) && !scene.blocks(px, py);
      const list = forestStep({ cx: x, cy: y, r, ry: brushRY(), spacing: st.spacing, grid: st.grid, rand: vrand, ok }).map(treeAt);
      // con la simmetria il gemello di ogni albero, se c'e' posto
      for (const e of list.slice()) {
        const t = scene.twinAt(e, symMode());
        if (t && inMap(t.x, t.y) && !st.grid.near(t.x, t.y, st.spacing) && !scene.blocks(t.x, t.y)) { st.grid.add(t.x, t.y); list.push(t); }
      }
      if (list.length) scene.add(list);
      return;
    }
    const spots = [[x, y]];
    if (symOn()) spots.push(twinPoint(x, y));
    const ry = brushRY();
    if (st.kind === "forest") { // gomma: via gli alberi nell'ovale
      const list = scene.trees().filter((e) => spots.some(([sx, sy]) => inOval(e.x, e.y, sx, sy, r, ry)));
      if (list.length) { scene.remove(list); tidySel(); }
      return;
    }
    if (st.kind === "grass" && st.erase) { // [§9.216] gomma: via le chiazze d'erba toccate dall'ovale
      const hit = (p) => spots.some(([sx, sy]) => pointInPoly(sx, sy, p.pts) || p.pts.some(([px, py]) => inOval(px, py, sx, sy, r, ry)));
      const list = (scene.map.meadows || []).filter(hit);
      if (list.length) scene.removeFeatures("meadows", list);
      return;
    }
    if (st.kind === "water" && st.erase) { // [§9.375] gomma: via i laghi dipinti toccati dall'ovale (e i loro ponti)
      const hit = (p) => spots.some(([sx, sy]) => pointInPoly(sx, sy, p.pts) || p.pts.some(([px, py]) => inOval(px, py, sx, sy, r, ry)));
      const list = (scene.map.rivers || []).filter((p) => p.fill && hit(p));
      if (list.length) withBridges("rivers", list, () => scene.removeFeatures("rivers", list));
      return;
    }
    if (st.erase) { // gomma: via le macchie di questa texture toccate dall'ovale
      const hit = (p) => spots.some(([sx, sy]) => pointInPoly(sx, sy, p.pts) || p.pts.some(([px, py]) => inOval(px, py, sx, sy, r, ry)));
      const list = (scene.map.patches || []).filter((p) => (p.bg || "city2") === st.kind && hit(p));
      if (list.length) scene.removeFeatures("patches", list);
      return;
    }
    // texture: un cerchio ogni tanto lungo la pennellata (quando la si lascia, la sagoma)
    const last = st.dabs[st.dabs.length - 1];
    if (!last || dhypot(x - last[0], y - last[1]) >= ry * 0.3) st.dabs.push([Math.round(x), Math.round(y)]);
  };
  const strokeEnd = () => {
    const st = ed.stroke;
    ed.stroke = null;
    if (st.dabs.length) {
      // ([§9.375] l'acqua: la linea del lago sta dentro la pennellata di mezza larghezza)
      const edge = st.kind === "water" ? Math.min(LAKE_EDGE, brushR() * 0.4) : 0;
      const r = brushR() - edge, ry = brushRY() - edge * ISO, polys = strokeOutlines(st.dabs, r, ry);
      if (symOn()) {
        const mirrored = strokeOutlines(st.dabs.map(([x, y]) => twinPoint(x, y)), r, ry);
        polys.push(...mirrored);
      }
      if (st.kind === "grass") { // [§9.216] le chiazze d'erba, con le densita' scelte
        const mix = {};
        for (const k of MEADOW_KEYS) { const v = ed.brush.mix[k]; if (v) mix[k] = v; }
        const list = polys.map((pts) => ({ pts, mix, seed: newSeed() }));
        const now = (scene.map.meadows || []).reduce((n, m) => n + meadowTotal(m), 0), more = list.reduce((n, m) => n + meadowTotal(m), 0);
        if (!Object.keys(mix).length) toast(tr("Choose at least one kind of particle."), "warning");
        else if (now + more > MEADOW_LIMITS.map) toast(tr("Too much grass on this map: erase some first."), "warning");
        else scene.addFeatures("meadows", list);
      } else if (st.kind === "water") waterAdd(polys.map((pts) => ({ pts: [...pts, pts[0].slice()], width: Math.round(2 * edge), fill: true })));
      else scene.addFeatures("patches", polys.map((pts) => ({ pts, bg: st.kind, feather: 40 })));
    }
    scene.end();
  };

  // --------------------------------------------------------------- gomma
  // [§9.194, richiesta dell'autore] la gomma ad area: col sinistro tenuto via
  // tutti gli oggetti (le voci, non fiumi, strade e macchie) con l'origine
  // nell'ovale (assonometrico, largo come il pennello), e con la simmetria
  // anche nell'ovale gemello; una passata e' un passo solo da annullare
  const eraseR = () => ed.erase.w / 2;
  const eraseAt = (x, y) => {
    const r = eraseR(), ry = r * ISO, spots = [[x, y]];
    if (symOn()) spots.push(twinPoint(x, y));
    const list = scene.map.instances.filter((e) => !SYSTEM.has(e.object) && spots.some(([sx, sy]) => inOval(e.x, e.y, sx, sy, r, ry)));
    if (list.length) { scene.remove(list); tidySel(); }
  };

  // ---------------------------------------------------------------- mura
  // ([§9.194] con "Inserisci" i "+" liberi delle mura vecchie e il pulsante
  // muro/porta: tolti col §9.358, le mura vecchie non si inseriscono piu')

  // ---------------------------------------------------------------- mura
  // [§9.337] lo strumento "Mura" (editcinta.js): la catena che si disegna
  // (i nodi), finita una voce di map.cinte con le facce di partenza; le
  // porte e le facce sui tratti; la catena scelta
  const cList = () => scene.map.cinte || [];
  const cTol = () => 14 * view.scale + 30; // (l'aggancio ai nodi: un po' piu' largo da lontano)
  // [§9.338] la catena finita toglie gli alberi sotto i pezzi e le torrette
  // nuove (come il fiume quelli nell'acqua): un passo solo da annullare
  // ([§9.340] con la simmetria anche la gemella, dell'altra parte, con le
  // facce dal centro della sua parte)
  // ([§9.366] J: il piano del fillet, cPlan: anche i muri che si prolungano)
  const cFinish = (J = null) => {
    const d = ed.cdraw;
    if (J) d.nodes = J.nodes;
    ed.cdraw = null;
    if (!d || d.nodes.length < 2) return;
    const e = cEntry(d.side, d.mat, d.nodes);
    const t = cMirror(e), list = t ? [e, t] : [e];
    const under = new Set();
    for (const q of list) for (const i of underChain(scene.world, [...cList(), ...list.filter((o) => o !== q)], q.nodes, cBlocked(d), isWoodChain(q)).trees) under.add(i);
    if (J) for (const q of J.ext) for (const i of underChain(scene.world, [...cList(), ...list], q, cBlocked(d), d.mat === "legno").trees) under.add(i);
    const trees = [...scene.byEntry].filter(([, i]) => under.has(i)).map(([en]) => en);
    scene.begin();
    if (J && J.mods.size) scene.modifyFeatures("cinte", [...J.mods.keys()], (q) => J.mods.get(q));
    scene.addFeatures("cinte", list);
    if (trees.length) scene.remove(trees);
    scene.end();
    if (trees.length) { tidySel(); toast(tr("Trees removed under the walls: {n}", { n: trees.length })); }
    ed.csel = scene.map.cinte[scene.map.cinte.length - list.length];
  };
  // [§9.340] la gemella di una catena nuova (mirrorChain: altra parte, facce
  // dal centro della sua parte), o null; quella gia' nella mappa (twinChain)
  const cMirror = (e) => {
    const t = symOn() ? mirrorChain(e, symMode(), scene.map.width, scene.map.height) : null;
    return t ? (isWoodChain(t) ? t : { ...t, faces: defaultFaces(scene.map, t.side, t.nodes) }) : null;
  };
  // [§9.356] una catena nuova: di pietra (facce dal centro, niente porte) o
  // la palizzata (solo i nodi)
  const cEntry = (side, mat, nodes) => (mat === "legno" ? { side, mat: "legno", nodes }
    : { side, nodes, faces: defaultFaces(scene.map, side, nodes), gates: [] });
  const cTwin = (e) => (symOn() ? twinChain(cList(), e, symMode(), scene.map.width, scene.map.height) : null);
  const cMirrorNodes = (nodes) => (symOn() ? nodes.map(([x, y]) => mirrorPoint(symMode(), scene.map.width, scene.map.height, x, y)) : null);
  // il terreno vietato alle mura (cintaterra.js), una volta per catena
  const cBlocked = (d) => d.blocked || (d.blocked = wallBlocked(scene.world));
  // i nodi che il prossimo clic aggiungerebbe (verso il puntatore)
  const cNext = (rx, ry) => {
    const d = ed.cdraw, last = d && d.nodes[d.nodes.length - 1], J = cPlan(rx, ry);
    return J ? J.add : last ? nextNodes([...cList(), { nodes: d.nodes.slice(0, -1) }], last[0], last[1], rx, ry, cTol(), d.mat === "legno") : null;
  };
  // [§9.366] il fillet verso il puntatore (editcinta.js filletAt), o null: {
  // add, nodes: la catena che si disegna finita, mods: Map catena della mappa
  // -> campi nuovi (e la gemella), ext: i prolungamenti [capo, angolo] }
  const cPlan = (rx, ry) => {
    const d = ed.cdraw;
    if (!d || !d.nodes.length) return null;
    const own = { side: d.side, mat: d.mat, nodes: d.nodes }, W = scene.map.width, H = scene.map.height;
    const f = filletAt(cList(), own, rx, ry, cTol(), (x, y) => x >= 0 && y >= 0 && x <= W && y <= H);
    if (!f) return null;
    const mods = new Map(), mine = f.e === own, tw = mine ? null : cTwin(f.e), m = cMirrorNodes([f.E, f.X]);
    if (!mine) mods.set(f.e, extendEnd(f.e, f.first, f.X, f.merge));
    if (tw) mods.set(tw.e, extendEnd(tw.e, tw.rev ? !f.first : f.first, m[1], f.merge));
    const nodes = [...(mine ? extendEnd(own, true, f.X, f.merge).nodes : d.nodes), ...f.add];
    return { add: f.add, nodes, mods, ext: [[f.E, f.X], ...(m && (mine || tw) ? [m] : [])] };
  };
  // [§9.338] perche' i nodi `add` non vanno (dopo l'ultimo della catena che
  // si disegna): sull'acqua, le montagne o un ponte, o sopra un oggetto
  // solido che non sia un albero; null se vanno
  const cWhyNot = (add, J = null) => {
    const d = ed.cdraw;
    if (!d || !add || !add.length) return null;
    const piece = [d.nodes[d.nodes.length - 1], ...add], tw = cMirrorNodes(d.nodes);
    const have = [...cList(), { nodes: d.nodes }, ...(tw ? [{ nodes: tw }] : [])];
    for (const q of tw ? [piece, cMirrorNodes(piece)] : [piece]) { // ([§9.340] e il pezzo gemello)
      const u = underChain(scene.world, have, q, cBlocked(d), d.mat === "legno");
      if (u.terrain) return CINTA_NO_TERRAIN;
      if (u.others.size) return CINTA_NO_OBJECT;
    }
    for (const q of J ? J.ext : []) { // (§9.366: il muro che si prolunga)
      const u = underChain(scene.world, have, q, cBlocked(d), d.mat === "legno");
      if (u.terrain) return CINTA_NO_TERRAIN;
      if (u.others.size) return CINTA_NO_OBJECT;
    }
    return null;
  };
  // [§9.343, richiesta dell'autore: "mettiamo un pulsante fisico porta
  // nella schermata delle mura richiamabile con q e mettiamo l'anteprima.
  // Per cancellare la porta bisogna selezionarla e premere canc e il tratto
  // diventa un muro come prima"] il modo porta (ed.cgate): la porta col
  // centro sotto il puntatore sul tratto piu' vicino (messa, o spostata se
  // il tratto ne ha gia' una); { h, now: Map catena -> porte nuove } (now
  // null se il tratto e' troppo corto), o null fuori dai tratti
  const cGatePlan = (rx, ry) => {
    const h = segmentAt(cList(), rx, ry, cTol()); // (§9.356: la palizzata no; §9.360: ora anche la palizzata, la porta di legno)
    if (!h) return null;
    const gates = placeGate(h.e, h.seg, h.t);
    if (!gates) return { h, now: null };
    // ([§9.340] la gemella: sul tratto gemello la porta specchiata)
    const tw = cTwin(h.e), now = new Map([[h.e, gates]]);
    if (tw) {
      const k2 = tw.seg(h.seg), mine = gates.find((g) => g[0] === h.seg);
      const m = mine && mirrorChain({ ...h.e, gates: [mine] }, symMode(), scene.map.width, scene.map.height).gates[0];
      now.set(tw.e, [...(tw.e.gates || []).filter((g) => g[0] !== k2), ...(m ? [[k2, m[1]]] : [])]);
    }
    return { h, now };
  };
  const cGate = (rx, ry) => {
    const P = cGatePlan(rx, ry);
    if (!P) return;
    if (!P.now) { toast(tr("This stretch is too short for a gate."), "warning"); return; }
    scene.modifyFeatures("cinte", [...P.now.keys()], (e) => ({ gates: P.now.get(e) }));
  };
  // la porta scelta (ed.cgsel { e, seg }) via: il tratto torna muro ([§9.340] anche la gemella)
  const cGateDel = () => {
    const { e, seg } = ed.cgsel, tw = cTwin(e), now = new Map([[e, (e.gates || []).filter((g) => g[0] !== seg)]]);
    if (tw) { const k2 = tw.seg(seg); now.set(tw.e, (tw.e.gates || []).filter((g) => g[0] !== k2)); }
    scene.modifyFeatures("cinte", [...now.keys()], (q) => ({ gates: now.get(q) }));
    ed.cgsel = null;
  };
  // [§9.343] l'anteprima del modo porta: le mura della mappa con la porta
  // messa sotto il puntatore (scene.cintaSwap, al posto di quelle vere),
  // rifatte solo quando cambia il punto
  let cSwapKey = null, cSwapNet = null;
  const cGatePreview = (P) => {
    if (!P || !P.now) return null;
    const key = [...P.now].map(([e, g]) => cList().indexOf(e) + ":" + JSON.stringify(g)).join("|");
    if (key !== cSwapKey || !cSwapNet || cSwapNet.base !== scene.cintaNet) {
      cSwapKey = key;
      cSwapNet = cintaNet(cList().map((e) => (P.now.has(e) ? { ...e, gates: P.now.get(e) } : e)));
      cSwapNet.base = scene.cintaNet;
    }
    return cSwapNet;
  };
  // [§9.365] il modo presidio (ed.carch): un arciere nella torretta sotto il
  // puntatore, o via se c'e' gia' ([§9.340] anche nella gemella)
  // ([§9.368, richiesta dell'autore] anche torri e castelli: un arciere in
  // piu' a ogni clic, dopo l'ultimo posto nessuno). Cosa c'e' sotto il
  // puntatore: { e } l'edificio, { n } la torretta (davanti all'edificio, o
  // vicina al suo nodo), o {}
  const cManAt = (rx, ry) => {
    const e = scene.pick(rx, ry, 0), t = turretAt(cList(), rx, ry, 0);
    if (e && GARRISON_SETTINGS[e.object] && !(t && t[1] > e.y)) return { e };
    return { n: t || turretAt(cList(), rx, ry, cTol()) };
  };
  const cArcher = (rx, ry) => {
    const { e: b, n } = cManAt(rx, ry);
    if (b) {
      const garrison = ((b.garrison || 0) + 1) % GARRISON_SETTINGS[b.object].garrison.length;
      scene.modify(scene.withTwins([b], symMode()), (e) => settingsPatch(e.object, { garrison }));
      return;
    }
    if (!n) return;
    const now = toggleArcher(cList(), n, cTwin);
    scene.modifyFeatures("cinte", [...now.keys()], (e) => ({ archers: now.get(e).length ? now.get(e) : undefined }));
  };
  const cMode = (k) => { const on = !ed[k]; Object.assign(ed, { cgate: false, carch: false, cgsel: null, [k]: on }); };
  // [§9.366] i muri della mappa coi prolungamenti del fillet, come cGatePreview
  const cJoinPreview = (J) => {
    if (!J || !J.mods.size) return null;
    const key = "J" + [...J.mods].map(([e, m]) => cList().indexOf(e) + ":" + JSON.stringify(m)).join("|");
    if (key !== cSwapKey || !cSwapNet || cSwapNet.base !== scene.cintaNet) {
      cSwapKey = key;
      cSwapNet = cintaNet(cList().map((e) => (J.mods.has(e) ? { ...e, ...J.mods.get(e) } : e)));
      cSwapNet.base = scene.cintaNet;
    }
    return cSwapNet;
  };
  const cFlip = (rx, ry) => {
    const h = segmentAt(cList(), rx, ry, cTol());
    if (!h || isWoodChain(h.e)) return; // (§9.356: la palizzata e' uguale dalle due parti)
    const flip = (e, k) => {
      const faces = e.nodes.slice(1).map((_, j) => (e.faces && e.faces[j]) || "est");
      faces[k] = faces[k] === "est" ? "int" : "est";
      return faces;
    };
    const tw = cTwin(h.e), now = new Map([[h.e, flip(h.e, h.seg)]]); // ([§9.340] e il tratto gemello)
    if (tw) now.set(tw.e, flip(tw.e, tw.seg(h.seg)));
    scene.modifyFeatures("cinte", [...now.keys()], (e) => ({ faces: now.get(e) }));
  };

  // ------------------------------------------------------------ polilinea
  // [§9.187] le larghezze (di partenza, o della linea scelta), la linea nuova
  // finita (con la gemella), la linea e il punto sotto il puntatore
  const lineW = (kind) => ed.line.w[kind], lineWE = (kind) => ed.line.we[kind];
  const lineEntry = (kind, pts) => {
    const w = lineW(kind), we = lineWE(kind), e = { pts, width: w };
    if (we !== w) e.widthEnd = we;
    if (kind !== "river") e.kind = kind === "road2" ? 2 : 1;
    return e;
  };
  const mirrorPts = (pts) => pts.map(([x, y]) => mirrorPoint(symMode(), scene.map.width, scene.map.height, x, y).map(Math.round));
  // [§9.375] i laghi del pennello: come un fiume nuovo (lineFinish), via gli
  // alberi coi piedi nell'acqua e un ponte dove passa una strada
  const waterAdd = (list) => {
    scene.addFeatures("rivers", list);
    const trees = scene.treesInRivers(list);
    if (trees.length) scene.remove(trees);
    const bridges = autoBridges("rivers", list);
    tidySel();
    if (trees.length) toast(tr("Trees removed from the river: {n}", { n: trees.length }));
    if (bridges) toast(tr("Bridges added: {n}", { n: bridges }));
  };
  const lineFinish = () => {
    const d = ed.drawing;
    ed.drawing = null;
    if (!d || d.pts.length < 2) return;
    const key = LINE_KEY[d.kind], e = lineEntry(d.kind, d.pts), list = [e];
    if (symOn()) {
      const t = { ...e, pts: mirrorPts(e.pts) };
      if (!t.pts.every(([x, y], k) => Math.abs(x - e.pts[k][0]) <= 1 && Math.abs(y - e.pts[k][1]) <= 1)) list.push(t);
    }
    // [§9.204, richiesta dell'autore] il fiume finito toglie gli alberi coi
    // piedi nell'acqua (anche quelli della gemella): un passo solo da annullare
    // ([§9.255] e i ponti dove una strada passa il fiume: nello stesso passo)
    scene.begin();
    scene.addFeatures(key, list);
    const trees = key === "rivers" ? scene.treesInRivers(list) : [];
    if (trees.length) scene.remove(trees);
    const bridges = autoBridges(key, list);
    const gates = key === "roads" ? autoGates(list) : 0; // §9.339
    scene.end();
    tidySel();
    if (trees.length) toast(tr("Trees removed from the river: {n}", { n: trees.length }));
    if (bridges) toast(tr("Bridges added: {n}", { n: bridges }));
    if (gates) toast(tr("Gates added: {n}", { n: gates }));
    ed.lsel = { key, e, vi: null };
  };
  // [§9.339, richiesta dell'autore: "quando con lo strumento polilinea del
  // sentiero o della strada vengono attraversate mura si crea una porta in
  // quel punto"] Le strade nuove `list`: una porta su ogni tratto di mura
  // nuove che attraversano (editcinta.js roadGates) (e i pezzi delle mura
  // vecchie che toccavano diventavano porte: non piu' col §9.358, sono solo
  // oggetti di prima). Quante porte nuove.
  const autoGates = (list) => {
    const { gates, n } = roadGates(cList(), list);
    if (gates.size) scene.modifyFeatures("cinte", [...gates.keys()], (e) => ({ gates: gates.get(e) }));
    return n;
  };
  // [§9.255, richiesta dell'autore: "quando una polilinea del sentiero e
  // della strada attraversa un fiume o viceversa deve formarsi un ponte
  // automaticamente. Per il sentiero di default metti quello in legno, usa
  // quello in pietra per la strada"] Le linee nuove `list` (strade o fiumi):
  // in ogni punto in cui una strada passa un fiume, se li' non c'e' gia' un
  // ponte, un ponte modulare nella direzione della strada (dei suoi angoli il
  // piu' vicino): di legno sul sentiero (kind 2), di pietra sulla strada.
  // Quanti ponti nuovi.
  const BRIDGE_NEAR = 180;
  const autoBridges = (key, list) => {
    const pairs = [];
    if (key === "roads") for (const r of list) for (const v of scene.map.rivers || []) pairs.push([r, v]);
    if (key === "rivers") for (const v of list) for (const r of scene.map.roads || []) pairs.push([r, v]);
    if (!pairs.length) return 0;
    const wet = waterOnly(scene.world), made = bridgeGroups(scene.map.instances).map(bridgeCenter);
    let n = 0;
    for (const [r, v] of pairs) {
      for (const c of waterCrossings(r.pts, v)) {
        if (made.some(([x, y]) => dhypot(x - c.x, y - c.y) < BRIDGE_NEAR)) continue;
        const L = roadBridge(r.kind === 2 ? "ponte_m1" : "ponte_m2", c.x, c.y, c.dx, c.dy, wet);
        if (!L.length || !L.every((q) => inMap(q.x, q.y))) continue;
        scene.add(L);
        made.push(bridgeCenter({ pieces: L }));
        n++;
      }
    }
    return n;
  };
  // [§9.256, richieste dell'autore: "spostare il ponte automaticamente
  // quando uno dei due tra sentiero e fiume si sposta"; "modificare il ponte
  // automaticamente se il fiume si allarga o si restringe"] fn() cambia le
  // linee `lines` (strade o fiumi: punti, larghezze, via): i ponti che
  // stavano su un loro incrocio si rifanno sull'incrocio nuovo (lo stesso
  // fiume e la stessa strada: il piu' vicino), nel loro stile, lunghi quanto
  // il fiume adesso; senza piu' incrocio vanno via; gli incroci nuovi hanno
  // il loro ponte (come una linea nuova). Tutto in un passo da annullare.
  const withBridges = (key, lines, fn) => {
    const olds = lines.map((e) => ({ pts: e.pts.map((q) => q.slice()), kind: e.kind, fill: e.fill }));
    scene.begin();
    fn();
    syncBridges(key, lines, olds);
    scene.end();
    tidySel();
  };
  const syncBridges = (key, lines, olds) => {
    const others = scene.map[key === "roads" ? "rivers" : "roads"] || [], live = scene.map[key] || [];
    const cross = (d, i) => others.flatMap((o, j) => {
      const [r, v] = key === "roads" ? [d, o] : [o, d];
      return waterCrossings(r.pts, v).map((c) => ({ ...c, id: i + ":" + j, kind: r.kind }));
    });
    const oldC = olds.flatMap(cross), newC = lines.flatMap((e, i) => (live.includes(e) ? cross(e, i) : []));
    if (!oldC.length && !newC.length) return;
    const wet = waterOnly(scene.world), used = new Set();
    const groups = bridgeGroups(scene.map.instances).map((g) => ({ g, c: bridgeCenter(g), claimed: false }));
    const dist = (a, b) => dhypot(a.x - b.x, a.y - b.y);
    const same = (L, P) => L.length === P.length && L.every((q) => P.some((e) => e.object === q.object && e.x === q.x && e.y === q.y));
    for (const oc of oldC) {
      const G = groups.find((q) => !q.claimed && dhypot(q.c[0] - oc.x, q.c[1] - oc.y) < BRIDGE_NEAR);
      if (!G) continue;
      G.claimed = true;
      let nc = null;
      for (const q of newC) if (q.id === oc.id && !used.has(q) && (!nc || dist(q, oc) < dist(nc, oc))) nc = q;
      if (!nc) { scene.remove(G.g.pieces); G.gone = true; continue; }
      used.add(nc);
      const L = roadBridge(itemOfStyle(G.g.style), nc.x, nc.y, nc.dx, nc.dy, wet);
      if (!L.length || !L.every((q) => inMap(q.x, q.y)) || same(L, G.g.pieces)) continue;
      scene.remove(G.g.pieces);
      scene.add(L);
      G.c = bridgeCenter({ pieces: L });
    }
    const made = groups.filter((q) => !q.gone).map((q) => q.c);
    for (const nc of newC) {
      if (used.has(nc) || made.some(([x, y]) => dhypot(x - nc.x, y - nc.y) < BRIDGE_NEAR)) continue;
      const L = roadBridge(nc.kind === 2 ? "ponte_m1" : "ponte_m2", nc.x, nc.y, nc.dx, nc.dy, wet);
      if (!L.length || !L.every((q) => inMap(q.x, q.y))) continue;
      scene.add(L);
      made.push(bridgeCenter({ pieces: L }));
    }
  };
  const linePick = (x, y) => {
    const tol = 10 * view.scale, lists = ["rivers", "roads"].map((key) => [key, scene.map[key] || []]);
    for (const [key, l] of lists) for (const e of l) for (let k = 0; k < e.pts.length; k++) if (dhypot(x - e.pts[k][0], y - e.pts[k][1]) <= tol) return { key, e, vi: k };
    for (const [key, l] of lists) {
      for (const e of l) {
        for (let k = 1; k < e.pts.length; k++) {
          const [d, qx, qy] = segDist(x, y, e.pts[k - 1], e.pts[k]);
          if (d <= Math.max(tol, (e.width || 100) / 2)) return { key, e, vi: null, seg: k, at: [Math.round(qx), Math.round(qy)] };
        }
      }
    }
    return null;
  };
  // la linea scelta e la gemella (con la simmetria dello strumento)
  const lineAndTwin = (key, e) => { const t = scene.twinLine(key, e, symMode()); return t ? [e, t] : [e]; };
  // [§9.375] un fiume col quarto clic (o dopo) sul suo primo punto si chiude:
  // un lago (rivers.js isLake); e il punto della giunta, che e' due punti
  // (il primo e l'ultimo), si trascina con tutti e due
  const lakeCloses = (x, y) => {
    const d = ed.drawing;
    return !!d && d.kind === "river" && d.pts.length >= 3 && dhypot(x - d.pts[0][0], y - d.pts[0][1]) <= 12 * view.scale;
  };
  const dragPt = (pts, vi, q) => {
    const seam = isLake(pts) && (vi === 0 || vi === pts.length - 1);
    pts[vi] = q;
    if (seam) pts[vi ? 0 : pts.length - 1] = q.slice();
    return pts;
  };
  // un cambio ai punti: alla linea e, a specchio, alla gemella
  // ([§9.256] e i ponti sui suoi incroci la seguono)
  const linePts = (key, e, fn) => {
    const t = scene.twinLine(key, e, symMode());
    withBridges(key, t ? [e, t] : [e], () => scene.modifyFeatures(key, t ? [e, t] : [e], (f) => ({ pts: fn(f.pts.map((q) => q.slice()), f === t) })));
  };

  // ------------------------------------------------------------ montagne
  // [§9.214] i parametri delle montagne nuove, la forma (con una cache: le
  // anteprime la chiedono a ogni fotogramma), la gemella con la simmetria
  const mtnVal = (k) => ed.mtn[k];
  const newSeed = () => Math.floor(vrand() * 0x7fffffff);
  const warn = (text, params) => toast(tr(text, params), "warning");
  const mGeo = (m) => {
    const k = JSON.stringify(m);
    let g = ed.mcache.get(k);
    if (!g) { if (ed.mcache.size > 24) ed.mcache.clear(); g = scene.mountainGeo(m); ed.mcache.set(k, g); }
    return g;
  };
  const geoOf = (e) => (scene.world.mountains || [])[(scene.map.mountains || []).indexOf(e)] || mGeo(e);
  const roundPts = (pts) => pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
  // la montagna nuova e, con la simmetria, la gemella: gli stessi campi,
  // specchiata sul terreno (mountains.js mirrorStructure)
  const mPair = (e) => {
    if (!symOn()) return [e];
    const s = { ...e, sym: symMode() };
    return [s, { ...JSON.parse(JSON.stringify(s)), mirrored: true }];
  };
  const mAndTwin = (e) => { const t = symOn() ? scene.twinMountain(e) : null; return t ? [e, t] : [e]; };
  // le gemelle specchiate: i punti come si vedono e come stanno nella voce
  // (la base sul terreno si specchia e basta; una cima si specchia sul
  // terreno, h px sotto, alla stessa altezza)
  const mm = (e, p) => mirrorPoint(e.sym, scene.map.width, scene.map.height, p[0], p[1]);
  const crestStore = (e, p, h) => { if (!e.mirrored) return p; const q = mm(e, [p[0], p[1] + h]); return [q[0], q[1] - h]; };
  const baseShown = (e) => (e.base ? (e.mirrored ? e.base.map((p) => mm(e, p)) : e.base) : null);
  const topsOf = (e) => geoOf(e).tops.map((t) => [t.x, t.y, t.h]);
  // [§9.214, richieste dell'autore] montagne nuove (adds) o cambiate (mods:
  // [voce, campi]): prima il controllo (non toccano altre montagne, ne' la
  // gemella), poi in un passo solo da annullare le voci, gli oggetti sotto
  // tolti ("elimina tutti gli oggetti in collisione", con l'avviso per tutti
  // quelli che non sono alberi), fiumi e strade che girano attorno ("sposta
  // le polilinee in interferenza")
  const mCommit = (adds, mods = []) => {
    const changed = new Set(mods.map(([e]) => e));
    const after = [...adds, ...mods.map(([e, f]) => JSON.parse(JSON.stringify({ ...e, ...f })))];
    const geos = after.map((m) => scene.mountainGeo(m));
    const others = (scene.map.mountains || []).filter((e) => !changed.has(e));
    const touch = (a, b) => { for (let k = 0; k < a.grid.length; k++) if (a.grid[k] && b.grid[k]) return true; return false; };
    if (others.length && touch(scene.mountainGrid(geos), scene.mountainGrid(others.map(geoOf)))) { warn(MTN_OVERLAP); return false; }
    if (geos.length === 2 && touch(scene.mountainGrid([geos[0]]), scene.mountainGrid([geos[1]]))) { warn(MTN_TWIN); return false; }
    scene.begin();
    if (adds.length) scene.addFeatures("mountains", adds);
    for (const [e, f] of mods) scene.modifyFeatures("mountains", [e], () => f);
    const gone = scene.underMountains(geos), trees = gone.filter((e) => TREES.has(e.object)).length;
    if (gone.length) scene.remove(gone);
    const moved = scene.reroute(geos);
    // ([§9.256] i ponti sugli incroci delle linee spostate le seguono)
    const before = moved.map(({ e }) => ({ pts: e.pts.map((q) => q.slice()), kind: e.kind }));
    for (const { key, e, pts } of moved) {
      if (pts) scene.modifyFeatures(key, [e], () => ({ pts }));
      else scene.removeFeatures(key, [e]);
    }
    for (const k of ["rivers", "roads"]) {
      const idx = moved.map((q, i) => (q.key === k ? i : -1)).filter((i) => i >= 0);
      if (idx.length) syncBridges(k, idx.map((i) => moved[i].e), idx.map((i) => before[i]));
    }
    // (i fiumi spostati, come i fiumi nuovi, tolgono gli alberi nell'acqua)
    const wet = scene.treesInRivers(moved.filter((q) => q.key === "rivers" && q.pts).map((q) => q.e));
    if (wet.length) scene.remove(wet);
    scene.end();
    tidySel();
    if (ed.lsel && !(scene.map[ed.lsel.key] || []).includes(ed.lsel.e)) ed.lsel = null;
    const kept = moved.filter((q) => q.pts).length;
    if (trees + wet.length) toast(tr("Trees removed under the mountain: {n}", { n: trees + wet.length }));
    if (gone.length > trees) warn("Objects removed under the mountain: {n}", { n: gone.length - trees });
    if (kept) toast(tr("Rivers and roads moved around the mountain: {n}", { n: kept }));
    if (moved.length > kept) warn("Rivers and roads removed (under the mountain): {n}", { n: moved.length - kept });
    return true;
  };
  // [§9.334, richiesta dell'autore: "fai uscire l'anteprima gia' prima del
  // primo click, cosi' l'utente si rende conto delle dimensioni di partenza"]
  // Senza una montagna in corso, sotto il puntatore la montagna che
  // nascerebbe col clic (una cima sola, la base automatica: quella che si ha
  // col clic e subito Invio), con la gemella se la simmetria e' accesa. Il
  // seme e' scelto prima (mseed, lo prende il primo clic; "Nuova variante"
  // ne sceglie un altro): l'anteprima e' proprio quella montagna. La forma
  // costa 1-25 ms (dalla piu' piccola alla piu' grande): non a ogni
  // fotogramma. Mentre il puntatore si muove si sposta l'ultima calcolata
  // (stessa misura e stessa forma; cambia solo il contorno della base
  // automatica, il cui rumore e' fisso sul terreno: mountains.js autoBase);
  // fermo da MPREV_REST ms, si ricalcola dov'e'. Le gemelle si spostano a
  // specchio (mirrorDelta). Nascosta sopra i riquadri, sopra una montagna
  // (li' il clic la sceglie) e sui punti della montagna scelta (li' il clic
  // li trascina). [Richiesta dell'autore: "io la mostrerei anche in quel
  // caso"] anche con una montagna scelta: il clic fuori ne comincia una
  // nuova, coi valori delle nuove (non quelli della scelta, nel riquadro).
  const MPREV_REST = 120;
  const pendingSeed = () => (ed.mseed ??= newSeed());
  const mPreview = () => {
    if (ed.mdraw || ed.mdrag || !input.inside || hitTest(layoutNow(), input.x, input.y)) return null;
    const [rx, ry] = view.toRoom(input.x, input.y), M = VIEW_MARGIN, tol = 12 * view.scale; // (tol: come il clic sui punti)
    if (scene.mountainAt(rx, ry)) return null;
    if (ed.msel && mHandles(ed.msel.e).some((q) => dhypot(rx - q.x, ry - q.y) <= tol)) return null;
    const x = Math.round(Math.max(-M, Math.min(scene.map.width + M, rx))), y = Math.round(Math.max(-M, Math.min(scene.map.height + M, ry)));
    const e = { height: mtnVal("height"), width: mtnVal("width"), rough: mtnVal("rough"), detail: mtnVal("detail"), seed: pendingSeed() };
    if (ed.mtn.skin !== "rock") e.skin = ed.mtn.skin;
    const key = JSON.stringify([e, symMode()]), now = performance.now();
    let P = ed.mprev;
    if (P && P.key === key && (P.last[0] !== x || P.last[1] !== y)) { P.last = [x, y]; P.since = now; }
    if (!P || P.key !== key || (now - P.since >= MPREV_REST && (P.at[0] !== x || P.at[1] !== y))) {
      const geos = mPair({ ...e, crest: [[x, y]] }).map((m) => scene.mountainGeo(m));
      P = ed.mprev = { key, at: [x, y], last: [x, y], since: now, geos };
    }
    const dx = x - P.at[0], dy = y - P.at[1], [tx, ty] = symOn() ? mirrorDelta(symMode(), dx, dy) : [dx, dy];
    return { peak: [x, y], list: P.geos.map((g, k) => (k ? [g, tx, ty] : [g, dx, dy])) };
  };
  // Invio, il destro o il doppio clic: la cresta e' fatta (si passa alla
  // base), o la base e' fatta (la montagna si crea, o cambia la sua base)
  const mStep = () => {
    const d = ed.mdraw;
    if (d.step === "crest") {
      if (!d.crest.length) { ed.mdraw = null; return; }
      Object.assign(d, { step: "base", base: [] });
      return;
    }
    const H = d.edit ? d.edit.height ?? mtnVal("height") : mtnVal("height");
    const crest = d.edit ? topsOf(d.edit) : d.crest.map(([x, y]) => [x, y, H * 0.9]);
    let base = null;
    if (d.base.length) {
      const p = baseProblem(d.base, crest, H * 0.9);
      if (p) { warn(MTN_PROBLEM.base[p]); return; }
      base = roundPts(d.base);
    }
    if (d.edit) {
      const e = d.edit, stored = base && e.mirrored ? roundPts(base.map((p) => mm(e, p))) : base;
      if (mCommit([], mAndTwin(e).map((f) => [f, { base: stored || undefined }]))) { ed.mdraw = null; ed.msel = { e }; }
      return;
    }
    const e = { crest: roundPts(d.crest), height: H, width: mtnVal("width"), rough: mtnVal("rough"), detail: mtnVal("detail"), seed: d.seed };
    if (base) e.base = base;
    if (ed.mtn.skin !== "rock") e.skin = ed.mtn.skin; // §9.237
    const list = mPair(e);
    if (mCommit(list)) { ed.mdraw = null; ed.msel = { e: list[0] }; if (d.seed === ed.mseed) ed.mseed = null; } // §9.334: la prossima, un seme nuovo
  };
  // un punto in piu' della cresta o della base, se va (se no l'avviso col perche')
  const mAdd = (p) => {
    const d = ed.mdraw;
    if (d.step === "crest") {
      const next = [...d.crest, p], why = crestProblem(next);
      if (why) { warn(MTN_PROBLEM.crest[why]); return; }
      d.crest = next;
    } else {
      const H = d.edit ? d.edit.height ?? mtnVal("height") : mtnVal("height");
      const crest = d.edit ? topsOf(d.edit) : d.crest.map(([x, y]) => [x, y, H * 0.9]);
      const next = [...d.base, p], why = baseProblem(next, crest, H, true);
      if (why) { warn(MTN_PROBLEM.base[why]); return; }
      d.base = next;
    }
  };
  // i punti della montagna scelta: le cime (come si vedono) e, se l'ha, la base
  const mHandles = (e) => {
    const out = geoOf(e).tops.map((t, k) => ({ kind: "crest", k, x: t.x, y: t.y, h: t.h }));
    const b = baseShown(e);
    if (b) b.forEach((p, k) => out.push({ kind: "base", k, x: p[0], y: p[1] }));
    return out;
  };
  // lasciato un punto trascinato: la cresta o la base nuova, se va
  const mDragEnd = (D) => {
    const e = D.e, tops = topsOf(e), H = e.height ?? mtnVal("height");
    if (D.kind === "crest") {
      const shown = tops.map((t) => t.slice());
      shown[D.k] = [D.cur[0], D.cur[1], D.h];
      const why = crestProblem(shown.map((t) => [t[0], t[1]]));
      if (why) { warn(MTN_PROBLEM.crest[why]); return; }
      if (e.base) { const wb = baseProblem(baseShown(e), shown, H); if (wb) { warn(MTN_PROBLEM.base[wb]); return; } }
      const stored = e.crest.map((q) => q.slice());
      stored[D.k] = crestStore(e, D.cur, D.h).map(Math.round);
      mCommit([], mAndTwin(e).map((f) => [f, { crest: stored }]));
      return;
    }
    const shown = baseShown(e).map((q) => q.slice());
    shown[D.k] = D.cur;
    const why = baseProblem(shown, tops, H);
    if (why) { warn(MTN_PROBLEM.base[why]); return; }
    const stored = roundPts(e.mirrored ? shown.map((q) => mm(e, q)) : shown);
    mCommit([], mAndTwin(e).map((f) => [f, { base: stored }]));
  };
  // i "-" e "+", "Nuova variante", "Base automatica": della montagna scelta
  // (con la gemella), o i parametri delle nuove
  // [§9.215, richiesta dell'autore] alzare o abbassare una cima sola: il suo
  // moltiplicatore (`peaks`, [§9.263] m1 da 0,3 a 2 senza passi) e, perche' la cima salga
  // davvero sullo schermo, il punto della cresta piu' in alto di quanto
  // cresce l'altezza (il piede sul terreno resta dov'e': la base, gli
  // ostacoli sotto, la gemella non cambiano). Coi controlli della cresta.
  const peakSet = (e, k, v) => {
    const peaks = e.peaks ? e.peaks.slice() : e.crest.map(() => 1), m0 = peaks[k];
    const m1 = peakRound(Math.max(PEAK_RANGE[0], Math.min(PEAK_RANGE[1], v)));
    if (m1 === m0) return;
    const top = geoOf(e).tops[k], dh = top.h * (m1 / m0 - 1);
    peaks[k] = m1;
    const crest = e.crest.map((q) => q.slice());
    crest[k][1] = Math.round(crest[k][1] - dh);
    // (i controlli su come si vede: la cima del punto che si alza)
    const shown = geoOf(e).tops.map((t) => [t.x, t.y]);
    shown[k] = [top.x, top.y - dh];
    const why = crestProblem(shown);
    if (why) { warn(MTN_PROBLEM.crest[why]); return; }
    if (top.y - dh < -VIEW_MARGIN) { warn("This peak would go off the map."); return; }
    mCommit([], mAndTwin(e).map((f) => [f, { peaks: peaks.every((v) => v === 1) ? undefined : peaks, crest }]));
  };
  const mPanel = (q) => {
    const e = ed.msel && ed.msel.e;
    if (e && ed.msel.peak !== undefined && ed.msel.peak !== null && (q === "height-" || q === "height+")) { peakNudge(e, ed.msel.peak, q.endsWith("+") ? 1 : -1); return; }
    if (q === "seed") { if (e) mCommit([], mAndTwin(e).map((f) => [f, { seed: newSeed() }])); else ed.mseed = newSeed(); return; } // §9.334: senza scelta, la prossima (l'anteprima)
    if (q === "auto") { if (e && e.base) mCommit([], mAndTwin(e).map((f) => [f, { base: undefined }])); return; }
    // [§9.237] la pelle: delle montagne nuove, o della scelta (e della gemella)
    if (q.startsWith("skin:")) {
      const k = q.slice(5);
      if (!e) ed.mtn.skin = k;
      else if ((e.skin || "rock") !== k) mCommit([], mAndTwin(e).map((f) => [f, { skin: k === "rock" ? undefined : k }]));
      return;
    }
    mNudge(q.slice(0, -1), q.endsWith("+") ? 1 : -1);
  };
  // [§9.237] lo spostamento in blocco (Sposta): cresta e base di (dx, dy)
  // come si vede (la gemella specchiata: nella voce lo spostamento a
  // specchio), e `off`, quanto si e' spostata in tutto (il rumore della base
  // automatica e la pietra la seguono: mountains.js); la gemella con la
  // simmetria dello strumento, come le altre voci. Le montagne, gli oggetti,
  // i fiumi e le strade sotto: come per una montagna nuova (mCommit)
  const mStored = (e, dx, dy) => (e.mirrored ? mirrorDelta(e.sym, dx, dy) : [dx, dy]);
  const mClampMove = (e, dx, dy) => {
    const W = scene.map.width, H = scene.map.height, M = VIEW_MARGIN, P = [...e.crest, ...(e.base || [])];
    let [sx, sy] = mStored(e, dx, dy);
    const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
    sx = Math.max(-M - Math.min(...xs), Math.min(W + M - Math.max(...xs), sx));
    sy = Math.max(-M - Math.min(...ys), Math.min(H + M - Math.max(...ys), sy));
    return mStored(e, sx, sy); // (lo specchio di uno spostamento e' lo spostamento di prima)
  };
  const mMove = (e, dx, dy) => {
    const [sx, sy] = mStored(e, dx, dy), sh = (P) => P.map(([x, y]) => [x + sx, y + sy]);
    return mCommit([], mAndTwin(e).map((f) => [f, { crest: sh(f.crest), base: f.base ? sh(f.base) : undefined,
                                                    off: [((f.off && f.off[0]) || 0) + sx, ((f.off && f.off[1]) || 0) + sy] }]));
  };
  // [§9.263] un parametro della montagna (della scelta con la gemella, o
  // delle nuove) al valore v, dentro i limiti (MOUNTAIN_STEPS: il primo e
  // l'ultimo); con "-" e "+" (mNudge) un decimo della corsa, la cima (peakNudge) 0,1
  const mSet = (k, v) => {
    const S = MOUNTAIN_STEPS[k], e = ed.msel && ed.msel.e;
    const nv = (k === "rough" || k === "detail" ? roundTo(0.01) : roundTo(1))(Math.max(S[0], Math.min(S[S.length - 1], v)));
    if (!e) { ed.mtn[k] = nv; return; }
    if (nv !== (e[k] ?? ed.mtn[k])) mCommit([], mAndTwin(e).map((f) => [f, { [k]: nv }]));
  };
  const mNudge = (k, dir) => {
    const S = MOUNTAIN_STEPS[k], e = ed.msel && ed.msel.e;
    mSet(k, (e ? e[k] ?? ed.mtn[k] : ed.mtn[k]) + dir * (S[S.length - 1] - S[0]) / 10);
  };
  const peakNudge = (e, k, dir) => peakSet(e, k, (e.peaks ? e.peaks[k] : 1) + dir * 0.1);

  // ------------------------------------------- impostazioni e salvataggio
  // [§9.184] pannelli HTML sopra l'editor (netui.js NetPanel, come quelli
  // della partita online: caselle di testo vere), coi pulsanti a pillola;
  // mentre sono aperti l'editor aspetta (ed.dom)
  const INPUT = { display: "block", boxSizing: "border-box", width: "100%", padding: "8px 12px", border: "1px solid rgba(0, 0, 0, .22)",
                  borderRadius: "12px", background: "rgba(255, 255, 255, .95)", font: "15px/1.35 system-ui, sans-serif", color: "#222",
                  webkitUserSelect: "text", userSelect: "text" };
  const panel = (titleText, { center = false } = {}) => {
    const p = new NetPanel({ onEscape: () => close() });
    // ([§9.188] chiudendo, i tasti tenuti si lasciano: il pannello ha fermato
    // il loro rilascio, e il Ctrl+S dopo non scattava piu')
    const close = () => { p.close(); ed.dom = null; input.releaseAll(); };
    ed.dom = p;
    ed.hover = null;
    // opaco (sotto ci sono i testi dell'editor), il titolo nel font dei pulsanti
    Object.assign(p.panel.style, { background: "rgba(255, 255, 255, .97)", width: "min(720px, 94vw)" });
    p.heading(titleText, { center }).style.margin = "2px 0 12px";
    return [p, close];
  };
  // una riga: l'etichetta a sinistra, il resto a destra ([§9.311] left:
  // l'etichetta allineata a sinistra, larga quanto il suo testo)
  const line = (p, label, { left = false } = {}) => {
    const row = p._add(document.createElement("div"));
    Object.assign(row.style, { display: "flex", alignItems: "center", gap: "10px" });
    const l = document.createElement("div");
    Object.assign(l.style, { flex: left ? "0 0 auto" : "0 0 150px" });
    setDomText(l, label, { font: "overdue", colour: "#222", width: 150, ...(left ? { center: false } : {}) });
    const right = document.createElement("div");
    Object.assign(right.style, { flex: "1 1 auto", display: "flex", flexWrap: "wrap", gap: "6px" });
    row.append(l, right);
    return right;
  };
  const textField = (p, label, value, max, area = false, opts = {}) => {
    const t = document.createElement(area ? "textarea" : "input");
    line(p, label, opts).append(t);
    if (!area) t.type = "text";
    t.maxLength = max; t.value = value; t.spellcheck = false;
    Object.assign(t.style, INPUT, area ? { height: "64px", resize: "none" } : {});
    return t;
  };
  // una scelta fra valori: pulsanti piccoli, quello scelto verde
  // (data-net: "<chiave>-<valore>", per le prove nel browser)
  const choice = (p, key, label, values, name, value, onPick) => {
    const row = line(p, label), btns = [];
    const mark = (cur) => { for (const [b, v] of btns) { b.classList.toggle("primary", v === cur); p.relabel(b, name(v), v === cur); } };
    for (const v of values) {
      const b = p.button(row, name(v), () => { onPick(v); mark(v); }, { name: key + "-" + v });
      Object.assign(b.style, { minWidth: "0", height: "32px", padding: "0 12px" });
      btns.push([b, v]);
    }
    mark(value);
  };
  // [§9.311, richiesta dell'autore: "nelle impostazioni della mappa devono
  // esserci anche controlli per giorno notte (anche li lasciando l'opzione
  // per far scegliere al giocatore), per la pioggia e in generale per tutte
  // le opzioni che si trovano nella schermaglia. Forse ha piu' senso
  // ristrutturare la scheda in modo che sia uguale a quella della
  // schermaglia come posizione degli oggetti?"] Le impostazioni della mappa
  // come la schermata della schermaglia (menu.js skLayout, drawOptCard): a
  // sinistra il riquadro della mappa (la copertina, il nome, la
  // descrizione; sotto "Carica un'immagine"), a destra i riquadri dei
  // parametri, nello stesso ordine, ognuno anche "a scelta del giocatore",
  // e una fila in piu' per la mappa (sfondo, misure, password); "Applica"
  // sotto la colonna di mezzo, "Indietro" (annulla) in basso a destra. Il
  // disegno nel canvas; nome, descrizione, misure e password caselle HTML
  // vere sopra il canvas (ed.settings.fields).
  let coverSeq = 0;
  const showCover = (S) => {
    const src = S.v.cover;
    if (S.coverFor === src) return;
    S.coverFor = src;
    S.coverSprite = null;
    if (!src) return;
    fetch(src).then((res) => res.blob()).then((b) => registerImage(assets, "__edcover_" + coverSeq++, b))
      .then((n) => { if (S.coverFor === src) S.coverSprite = n; }, (e) => console.error(e));
  };
  const closeSettings = () => {
    const S = ed.settings;
    if (!S) return;
    S.fields.root.remove();
    ed.settings = null;
    input.releaseAll();
  };
  const openSettings = () => {
    const m = scene.map;
    const v = { width: m.width, height: m.height, background: m.background, ...allChoice(), ...m.cpu, cover: m.cover || null, lock: m.lock || null };
    const root = document.createElement("div");
    Object.assign(root.style, { position: "fixed", left: "0", top: "0", width: "0", height: "0", zIndex: "20" });
    root.className = "ed-settings";
    // i tasti battuti qui non arrivano all'editor (input.js ascolta window);
    // Esc chiude anche da dentro una casella
    for (const ev of ["keydown", "keyup", "keypress"]) {
      root.addEventListener(ev, (e) => {
        e.stopPropagation();
        if (ev === "keydown" && e.key === "Escape") closeSettings();
        if (ev === "keydown" && e.key === "Enter" && e.target.tagName === "INPUT") applySettings();
      });
    }
    const field = (tag, net, props = {}, style = {}) => {
      const t = document.createElement(tag);
      Object.assign(t, props);
      t.dataset.net = net;
      t.spellcheck = false;
      Object.assign(t.style, INPUT, { position: "absolute", margin: "0" }, style);
      root.append(t);
      return t;
    };
    const fields = {
      root,
      name: field("input", "name", { type: "text", maxLength: NAME_MAX, value: m.name || "", placeholder: tr("Name") }, { textAlign: "center", fontSize: "18px" }),
      desc: field("textarea", "description", { maxLength: DESC_MAX, value: m.description || "", placeholder: tr("Description") }, { resize: "none" }),
      width: field("input", "width", { type: "number", min: MAP_SIZE.min, max: MAP_SIZE.max, step: 1, value: String(m.width), inputMode: "numeric" }, { textAlign: "center", padding: "6px 4px" }),
      height: field("input", "height", { type: "number", min: MAP_SIZE.min, max: MAP_SIZE.max, step: 1, value: String(m.height), inputMode: "numeric" }, { textAlign: "center", padding: "6px 4px" }),
      // (la spiegazione, prima sull'etichetta: il suggerimento della casella)
      password: field("input", "password", { type: "password", maxLength: 64, autocomplete: "new-password", title: tr("Only who knows it can edit the map in the editor; anyone can play it.") }, { textAlign: "center", padding: "6px 8px" }),
    };
    document.body.append(root);
    ed.settings = { v, fields, hover: null, status: "", coverFor: undefined, coverSprite: null, at: null, fade: {} };
    ed.hover = null;
    placeSettings();
    showCover(ed.settings);
    fields.name.focus();
  };
  // le caselle HTML sopra i loro riquadri (di nuovo se la finestra cambia)
  const placeSettings = () => {
    const S = ed.settings, W = view.cssW, H = view.cssH, at = W + "x" + H + ":" + !!S.v.lock;
    if (S.at === at) return;
    S.at = at;
    const SL = settingsLayout(W, H, !!S.v.cover, !!S.v.lock), F = S.fields, rc = canvas.getBoundingClientRect();
    const put = (el, R) => Object.assign(el.style, { left: rc.left + R[0] + "px", top: rc.top + R[1] + "px", width: R[2] - R[0] + "px", height: R[3] - R[1] + "px" });
    put(F.name, SL.name);
    put(F.desc, SL.desc);
    put(F.width, SL.sizeW);
    put(F.height, SL.sizeH);
    put(F.password, SL.pw);
    F.password.placeholder = tr(S.v.lock ? "New password" : "No password");
  };
  const applySettings = () => {
    const S = ed.settings;
    if (!S) return;
    const m = scene.map, v = S.v, F = S.fields;
    const num = (t) => (/^\s*\d+\s*$/.test(t.value) ? Number(t.value) : NaN);
    v.width = num(F.width); v.height = num(F.height);
    if (!mapSizeOk(v.width) || !mapSizeOk(v.height)) {
      S.status = tr(SIZE_RANGE, { min: MAP_SIZE.min, max: MAP_SIZE.max });
      (mapSizeOk(v.width) ? F.height : F.width).focus();
      return;
    }
    const resize = v.width !== m.width || v.height !== m.height || v.background !== m.background;
    Object.assign(m, { name: F.name.value.trim().slice(0, NAME_MAX), description: F.desc.value.trim().slice(0, DESC_MAX),
                       width: v.width, height: v.height, background: v.background,
                       cpu: Object.fromEntries(Object.keys(MAP_OPTIONS).map((k) => [k, v[k]])) });
    if (v.cover) m.cover = v.cover; else delete m.cover;
    if (F.password.value) v.lock = lockOf(F.password.value); // §9.198
    if (v.lock) m.lock = v.lock; else delete m.lock;
    ed.meta = true;
    closeSettings();
    if (resize) rebuildScene();
  };
  // la copertina: un'immagine caricata, ritagliata al centro e compressa
  // (§9.185, mapstore.js makeCover)
  const loadCover = () => {
    const S = ed.settings, input2 = document.createElement("input");
    input2.type = "file"; input2.accept = "image/*"; input2.dataset.net = "cover-file";
    input2.style.cssText = "position:fixed;left:-9999px;top:-9999px;";
    document.body.append(input2);
    input2.onchange = async () => {
      const file = input2.files && input2.files[0];
      input2.remove();
      if (!file || ed.settings !== S) return;
      try { S.v.cover = await makeCover(file); S.status = ""; showCover(S); } catch (e) { console.error(e); S.status = tr("This image could not be read."); }
    };
    input2.click();
  };
  // il passo con le impostazioni aperte: il puntatore, i clic
  const settingsStep = (W, H, mx, my, K) => {
    const S = ed.settings, v = S.v, SL = settingsLayout(W, H, !!v.cover, !!v.lock);
    placeSettings();
    showCover(S);
    S.hover = !input.inside ? null : settingsHit(SL, mx, my);
    // ([§9.311] la pioggia nel suo riquadro, come nella schermaglia)
    rainCardStep(S, SL.cards.find((q) => q.key === "rain").card, v.rain);
    // ([§9.311] il cestino diventa rosso col puntatore sopra, in ~150 ms)
    for (const k of ["uncover", "unlock"]) S.fade[k] = Math.max(0, Math.min(1, (S.fade[k] || 0) + (S.hover && S.hover.kind === k ? 1 : -1) / 9));
    if (K(27)) { closeSettings(); return; }
    if (!input.mouseReleased[0] || !S.hover) return;
    const h = S.hover;
    if (h.kind === "opt") {
      const vs = MAP_OPTIONS[h.key], k = vs.indexOf(v[h.key]);
      v[h.key] = vs[((k < 0 ? 0 : k) + h.dir + vs.length) % vs.length];
    } else if (h.kind === "back") closeSettings();
    else if (h.kind === "apply") applySettings();
    else if (h.kind === "cover" || h.kind === "photo") loadCover();
    else if (h.kind === "uncover") { v.cover = null; showCover(S); }
    else if (h.kind === "unlock") { v.lock = null; S.fields.password.value = ""; placeSettings(); }
  };
  // i nomi dei valori (come nella schermaglia; "a scelta del giocatore")
  const optName = (key, val) => (val === "choice" ? tr("Player's choice") : key === "style" && val === "static" ? tr("Static") : optionLabel(key, val));
  const drawSettings = (W, H) => {
    const S = ed.settings, v = S.v, SL = settingsLayout(W, H, !!v.cover, !!v.lock), h = S.hover;
    draw.setColour(c.black); draw.setAlpha(0.5); draw.rectangle(0, 0, W, H);
    draw.setHalign("center"); draw.setValign("middle");
    draw.setFont("gui_sblocco");
    glowText(draw, W / 2, 55, tr("Map settings"));
    // la mappa: il riquadro, la copertina (o il posto vuoto)
    const [cx1, cy1, cx2, cy2] = SL.card, P = SL.photo;
    draw.setAlpha(0.69);
    draw.roundrectColourExt(cx1, cy1, cx2, cy2, 50, 50, c.white, c.white, false);
    const spr = S.coverSprite && assets.sprites[S.coverSprite];
    if (spr) {
      const k = Math.min((P[2] - P[0]) / spr.width, (P[3] - P[1]) / spr.height);
      draw.spriteExt(S.coverSprite, 0, (P[0] + P[2]) / 2, (P[1] + P[3]) / 2, k, k, 0, c.white, 1);
    } else {
      draw.setAlpha(h && (h.kind === "photo" || h.kind === "cover") ? 0.5 : 0.35);
      draw.roundrectColourExt(P[0], P[1], P[2], P[3], 30, 30, c.gray, c.gray, false);
    }
    // i pulsanti sulla copertina (e il cestino della password)
    iconButton(SL.cover, "ico_ed_image_add", DARK, h && (h.kind === "cover" || h.kind === "photo"));
    if (SL.uncover) iconButton(SL.uncover, "ico_ed_trash", mergeColour(DARK, TRASH_RED, S.fade.uncover || 0), h && h.kind === "uncover");
    // le misure: "x" fra le caselle
    draw.setFont("overdue"); draw.setColour(c.black); draw.setAlpha(0.8); draw.setHalign("center");
    draw.text((SL.sizeW[2] + SL.sizeH[0]) / 2, (SL.sizeRow[1] + SL.sizeRow[3]) / 2, "x");
    if (SL.unlock) iconButton(SL.unlock, "ico_ed_trash", mergeColour(DARK, TRASH_RED, S.fade.unlock || 0), h && h.kind === "unlock");
    // i parametri
    for (const q of SL.cards) {
      const hov = h && h.card === q ? h.dir ?? 0 : null;
      drawOptCard(draw, q.card, { title: tr(SK_OPTIONS[q.key].label), key: q.key, value: v[q.key], label: optName(q.key, v[q.key]), hover: hov });
      if (q.key === "rain") rainCardDraw(S, draw, W, H);
    }
    button(SL.apply, tr("Apply"), h && h.kind === "apply");
    const [bx, by, br] = SL.back;
    draw.setAlpha(h && h.kind === "back" ? 0.99 : 0.69);
    draw.circleColour(bx, by, br, c.white, c.white, false);
    draw.setAlpha(1);
    draw.spriteExt("ico_indietro", 0, bx, by, 0.6, 0.6, 0, c.white, 1);
    if (S.status) { draw.setFont("overdue"); glowText(draw, (SL.apply[0] + SL.apply[2]) / 2, SL.apply[1] - 22, S.status); }
    const tip = h && { cover: "Load an image…", photo: "Load an image…", uncover: "Remove", unlock: "Remove" }[h.kind];
    if (tip) tooltip(mx0() + 14, my0(), tr(tip));
    draw.setColour(c.white);
    draw.setAlpha(1);
  };
  const mx0 = () => input.x, my0 = () => input.y;
  // un pulsante tondo ([x, y, r]) con un'icona dell'autore (64 px), tinta
  const iconButton = ([x, y, r], spr, col, hov) => {
    draw.setAlpha(hov ? 0.99 : 0.8);
    draw.circleColour(x, y, r, c.white, c.white, false);
    const k = (r * 1.15) / 64;
    draw.setAlpha(1);
    draw.spriteExt(spr, 0, x, y, k, k, 0, col, 0.9);
  };
  // [§9.188] Salvare: il file (riscritto se e' collegato, se no "Salva con
  // nome", che lo collega, o scaricato dove non si puo'; se lo si annulla non
  // si salva niente: "annullato") e ([§9.311, decisione dell'autore] la
  // mappa e' fatta per girare: si salva su file e basta, senza scegliere)
  // una copia nel browser, da cui le mappe compaiono nella schermaglia e in
  // "Apri mappa"
  const saveTo = async () => {
    const m = scene.map;
    if (ed.file) await writeMapFile(ed.file, m);
    else {
      const h = await saveMapAs(m);
      if (h === null) return "annullato";
      if (h !== "download") ed.file = h;
    }
    ed.mapId = await saveMap(m, ed.mapId);
    markSaved();
    toast(tr("Map saved"));
    return "salvato";
  };
  // il pannello: il titolo al centro, il nome, Salva e Annulla
  const openSave = () => {
    const m = scene.map;
    ed.afterSave = null;
    const [p, close] = panel(tr("Save map"), { center: true });
    // [§9.187] cosa fare dopo aver salvato (uscire, aprire un'altra mappa)
    const after = () => { const a = ed.afterSave; ed.afterSave = null; if (a) a(); };
    const name = textField(p, tr("Name"), m.name, NAME_MAX, false, { left: true });
    const row = p.row();
    p.button(row, tr("Save"), async () => {
      const n = name.value.trim().slice(0, NAME_MAX);
      if (!n) { p.status(tr("Give the map a name."), "error"); name.focus(); return; }
      m.name = n;
      try {
        if ((await saveTo()) === "annullato") return;
        close();
        after();
      } catch (e) { console.error(e); p.status(tr("Saving failed"), "error"); }
    }, { primary: true, name: "save" });
    p.button(row, tr("Cancel"), () => { ed.afterSave = null; close(); });
    name.focus();
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") row.firstChild.click(); });
  };
  // Ctrl+S: di nuovo sul file collegato (e la copia nel browser); se non c'e'
  // un file collegato, il pannello. (true se ha salvato; con il pannello
  // aperto, false: decide il pannello)
  const quickSave = async () => {
    const m = scene.map;
    if (!ed.file || !m.name) { openSave(); return false; }
    try { return (await saveTo()) === "salvato"; } catch (e) { console.error(e); toast(tr("Saving failed"), "warning"); return false; }
  };
  // [§9.188] "Prova mappa": la mappa giocata come schermaglia ("custom", app.js).
  // Prima la sessione dell'editor (la mappa com'e', il suo posto, il file, se
  // era cambiata, la vista) per tornarci, poi la room e le opzioni: quelle
  // della schermaglia del giocatore, con la CPU della mappa se e' fissata
  const testMap = async () => {
    const m = scene.map;
    if (!sidesOk(scene.map)) { toast(tr(NEED_SIDES), "warning"); return; } // §9.191
    const sk = skForMap(loadSkirmish(), m); // (§9.190: come la schermaglia, skuser.js)
    try {
      await putService("__session__", { map: JSON.parse(JSON.stringify(m)), mapId: ed.mapId, label: ed.label, file: ed.file || null,
                                         dirty: dirty(), tool: ed.tool, view: { x: view.x + view.w / 2, y: view.y + view.h / 2, scale: view.scale } });
      await putService("__test__", { room: testRoom(m), sk });
    } catch (e) { console.error(e); toast(tr("Saving failed"), "warning"); return; }
    location.search = "?room=" + TEST_ROOM;
  };
  // [§9.188] tornando dalla prova (?resume=1): la mappa com'era, coi suoi
  // collegamenti, cambiata se lo era; la vista e lo strumento di prima
  const resume = async () => {
    const rec = await takeService("__session__").catch(() => null);
    takeService("__test__").catch(() => null);
    if (!rec) return;
    const v = validateMap(rec.map, allowedObjects(), objects);
    if (v.errors) { console.warn("[editor] sessione non valida:", v.errors); return; }
    setScene(await EditScene.load(ctx, v.map, progress), rec.label || v.map.name, rec.mapId || null, rec.file || null);
    ed.meta = !!rec.dirty;
    if (rec.view) { view.zoomAt(rec.view.scale, view.cssW / 2, view.cssH / 2); view.centre(rec.view.x, rec.view.y); }
    if (rec.tool) setTool(rec.tool);
  };

  // (Ctrl+S nel browser apre "Salva pagina": qui no)
  window.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") e.preventDefault(); }, true);
  // "Apri mappa": il pannello, e le mappe del browser lette in sottofondo
  const openPanel = () => {
    ed.open = { hover: null, mine: null, scroll: 0 };
    listMaps().then((l) => { if (ed.open) ed.open.mine = l; }, () => { if (ed.open) ed.open.mine = []; });
  };

  // [§9.218] le icone delle particelle dell'erba: per ognuna un ciuffo di
  // particelle vere (effects.js MEADOW_PARTS) in un sistema tutto suo, fuori
  // dalla mappa; il passo le fa ondeggiare come nel gioco (il wiggle)
  // (piu' grandi e piu' piene che sulla mappa: l'erba del gioco e' tenue;
  // una copia del tipo di particella con la sua trasparenza, piu' bassa per
  // le particelle a 0)
  // ([§9.237, segnalazione dell'autore: "il wiggle delle particelle del
  // pennello bouquet e' troppo forte"] ingrandite nel riquadro, con
  // l'ampiezza e il ritmo del gioco sembravano agitate: qui meno della meta'
  // dell'ampiezza e piu' lente)
  const uiParts = new Particles(), TUFT = { dark: 6, mid: 6, light: 6, blades: 7, wheat: 5, poppy: 3, yellow: 3, leaves: 2, pink: 2, clover: 3 };
  const TUFT_K = { dark: 1.7, mid: 1.7, light: 1.7, blades: 2.2, wheat: 1.5, poppy: 0.95, yellow: 1.1, leaves: 0.6, pink: 1.05, clover: 0.95 }; // (§9.223: foglie, fiori rosa, foglioline)
  // ([§9.224] foglie, fiori rosa e foglioline non hanno l'origine al piede: il
  // ciuffo spostato perche' stia nel suo posto)
  const TUFT_OFF = { leaves: [0, -12], pink: [-26, -34], clover: [0, -14] };
  uiParts.swayAmp = 0.4; uiParts.swayRate = 0.6;
  let tufts = null;
  const makeTufts = () => {
    tufts = {};
    for (const k of MEADOW_KEYS) {
      const ps = uiParts.systemCreate(0, "ui"), n = TUFT[k], gap = n > 4 ? 7 : 12;
      const L = MEADOW_PARTS[k].map((t) => ({ ...t, alpha: [0.95] }));
      ps.autoDraw = false;
      ps.types = L;
      for (let j = 0; j < n; j++) {
        uiParts.create(ps, 0, 0, L[j % L.length], 1);
        const q = ps.parts[ps.parts.length - 1];
        q.size *= TUFT_K[k];
        const off = TUFT_OFF[k] || [0, 0];
        q.dx = (j - (n - 1) / 2) * gap + (vrand() - 0.5) * 4 + off[0]; q.dy = (j % 2) * 4 + off[1];
      }
      ps.parts.sort((a, b) => a.dy - b.dy); // (quelle piu' in basso davanti)
      tufts[k] = ps;
    }
  };
  const ALL = { x: -1e9, y: -1e9, w: 2e9, h: 2e9 };
  const drawTuft = (key, x, y, dim) => {
    if (!tufts) return;
    const ps = tufts[key];
    uiParts.wake(ps); // §9.373
    for (const q of ps.parts) { q.x = x + q.dx; q.y = y + q.dy; }
    for (const t of ps.types) t.alpha = [dim ? 0.28 : 0.95]; // (a 0: sbiadito)
    uiParts.draw(ps, r, assets, ALL);
  };

  const step = () => {
    input.beginStep();
    if (ed.tool === "brush" && ed.brush.kind === "grass") { if (!tufts) makeTufts(); uiParts.step(); } // §9.218
    setCursor(ed.pdrag && !ed.loading && !ed.dom ? "grabbing" : ARROW_CURSOR); // (§9.314: la mano sul riquadro, piu' sotto)
    if (ed.loading || ed.dom) return;
    const W = view.cssW, H = view.cssH, L = layoutNow(), mx = input.x, my = input.y; // (§9.206: col riquadro della nebbia)
    if (ed.settings) { settingsStep(W, H, mx, my, (k) => input.pressed.has(k)); return; } // §9.311
    const [rx, ry] = view.toRoom(mx, my);
    // ([§9.199] Ctrl anche se gia' lasciato, se il tasto e' stato premuto con
    // Ctrl tenuto: su una macchina lenta Ctrl+S arriva cosi')
    const K = (k) => input.pressed.has(k);
    const ctrl = input.down.has(17) || [...input.pressed].some((k) => input.pressedCtrl.has(k)), shift = input.down.has(16);
    // la conferma, sopra tutto
    if (ed.confirm) {
      const B = ed.confirm.buttons, C = confirmLayout(W, H, B.length), k = C.buttons.findIndex((R) => inRect(mx, my, R));
      ed.confirm.hover = k >= 0 ? k : null;
      if (K(27)) { const esc = ed.confirm.esc; ed.confirm = null; if (esc) esc(); return; }
      if (input.mouseReleased[0] && k >= 0) {
        ed.confirm = null;
        if (B[k].action) B[k].action();
      }
      return;
    }
    // il pannello "Apri mappa": Esc o un clic fuori lo chiudono
    if (ed.open) {
      const mine = ed.open.mine || [], O = openLayout(W, H, mine.length, ed.open.scroll);
      const at = (q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2]);
      const del = O.mine.find((q) => dhypot(mx - q.del[0], my - q.del[1]) <= q.del[2]);
      ed.open.hover = !input.inside ? null : del ? { remove: del.index } : O.mine.find(at) || O.rows.find(at)
        || (inRect(mx, my, O.file) ? "file" : null);
      if (input.wheelStep && inRect(mx, my, O.left)) ed.open.scroll = Math.max(0, O.first + Math.sign(input.wheelStep));
      if (K(27)) { ed.open = null; return; }
      if (input.mouseReleased[0]) {
        const q = ed.open.hover;
        ed.open = null;
        if (q === "file") guard(openFile);
        else if (q && q.remove !== undefined) {
          const rec = mine[q.remove];
          ed.confirm = { text: "This map will be deleted.", esc: openPanel,
                         buttons: [{ label: "Delete", action: () => deleteMap(rec.id).then(openPanel, (e) => { console.error(e); openPanel(); }) },
                                   { label: "Cancel", action: openPanel }] };
        } else if (q && q.index !== undefined) guard(() => openSaved(mine[q.index].id));
        else if (q && q.room) guard(() => openTemplate(q.room));
      }
      return;
    }
    const hit = input.inside ? hitTest(L, mx, my) : null;
    ed.colScroll = L.scroll; // §9.196: (limitato dalla disposizione: la finestra cambia)
    // [§9.220] il nome dell'icona della larghezza col puntatore sopra
    const WG = hit && hit.kind === "ui" ? widthGroups(L.panel).find(([G]) => mx >= G.label[0] - 6 && mx <= G.label[0] + 56 && Math.abs(my - G.label[1]) <= 18) : null;
    ed.iconTip = WG ? { text: WG[1], x: WG[0].label[0], y: WG[0].label[1] } : null;
    ed.hover = hit && (hit.kind === "tool" || hit.kind === "action" || hit.kind === "edit" || hit.kind === "back" || hit.kind === "colscroll") ? hit : null;
    // [§9.185] la pennellata in corso: solo lei (e la vista)
    if (ed.stroke) {
      const st = ed.stroke;
      if (input.inside) strokeStep(rx, ry);
      if (!input.mouseDown[st.erase ? 1 : 0]) strokeEnd();
      return;
    }
    if (ed.erasing) { // §9.194: la passata della gomma
      if (input.inside) eraseAt(rx, ry);
      if (!input.mouseDown[0]) { ed.erasing = false; scene.end(); }
      return;
    }
    // [§9.187] la polilinea: la linea scelta che non c'e' piu' (annullata); i tasti
    if (ed.lsel && !(scene.map[ed.lsel.key] || []).includes(ed.lsel.e)) ed.lsel = null;
    if (ed.tool === "line" && ed.drawing) {
      if (K(27)) { ed.drawing = null; return; } // Esc: via la linea che si disegna
      if (K(13)) { lineFinish(); return; } // Invio: finita
      if (K(8)) { ed.drawing.pts.pop(); if (!ed.drawing.pts.length) ed.drawing = null; return; } // Backspace: via l'ultimo punto
    } else if (ed.tool === "line" && ed.lsel) {
      const { key, e, vi } = ed.lsel;
      if (K(27)) { ed.lsel = null; return; }
      if (K(46)) { const L = lineAndTwin(key, e); withBridges(key, L, () => scene.removeFeatures(key, L)); ed.lsel = null; return; } // Canc: via la linea (§9.256: e i suoi ponti)
      if (K(8) && vi !== null && e.pts.length > 2) { // Backspace: via il punto
        const lake = isLake(e.pts); // [§9.375] in un lago almeno tre punti; via il primo, si chiude sul secondo
        if (lake && e.pts.length <= 4) return;
        linePts(key, e, (pts) => { pts.splice(lake && vi === pts.length - 1 ? 0 : vi, 1); if (lake) pts[pts.length - 1] = pts[0].slice(); return pts; });
        ed.lsel = { key, e, vi: null };
        return;
      }
    }
    // [§9.214] la montagna: i tasti mentre la si disegna o con una scelta
    if (ed.msel && !(scene.map.mountains || []).includes(ed.msel.e)) ed.msel = null; // (annullata)
    if (ed.tool === "mountain" && ed.mdraw) {
      if (K(27)) { ed.mdraw = null; return; } // Esc: via
      if (K(13)) { mStep(); return; } // Invio: il passo e' fatto
      if (K(8)) { const L2 = ed.mdraw.step === "crest" ? ed.mdraw.crest : ed.mdraw.base; L2.pop(); if (ed.mdraw.step === "crest" && !L2.length) ed.mdraw = null; return; }
    } else if (ed.tool === "mountain" && ed.msel) {
      const pk = ed.msel.peak;
      if (K(27)) { if (pk !== undefined && pk !== null) ed.msel = { e: ed.msel.e }; else ed.msel = null; return; } // (§9.215: prima la cima)
      // [§9.215] + e - (anche del tastierino) per la cima scelta
      if (pk !== undefined && pk !== null && (K(187) || K(107) || K(189) || K(109))) { peakNudge(ed.msel.e, pk, K(187) || K(107) ? 1 : -1); return; }
      if (K(46)) { scene.removeFeatures("mountains", mAndTwin(ed.msel.e)); ed.msel = null; return; } // Canc: via la montagna
      if (K(66)) { ed.mdraw = { step: "base", crest: [], base: [], edit: ed.msel.e }; return; } // B: la base di nuovo
    }
    // [§9.337] le mura: i tasti mentre si disegna, con una scelta, sui tratti
    if (ed.csel && !cList().includes(ed.csel)) ed.csel = null; // (annullata)
    if (ed.cgsel && (!cList().includes(ed.cgsel.e) || !(ed.cgsel.e.gates || []).some((g) => g[0] === ed.cgsel.seg))) ed.cgsel = null; // (§9.343)
    if (ed.tool === "cinta" && ed.cdraw) {
      if (K(27)) { ed.cdraw = null; return; } // Esc: via
      if (K(13)) { cFinish(); return; } // Invio: finita
      if (K(8)) { ed.cdraw.nodes.pop(); if (!ed.cdraw.nodes.length) ed.cdraw = null; return; } // Backspace: via l'ultimo nodo
    } else if (ed.tool === "cinta") {
      if (K(27) && (ed.cgate || ed.carch)) { ed.cgate = ed.carch = false; return; } // (§9.343: prima il modo porta, poi la porta scelta)
      if (K(27) && ed.cgsel) { ed.cgsel = null; return; }
      if (K(27) && ed.csel) { ed.csel = null; return; }
      if ((K(46) || K(8)) && ed.cgsel) { cGateDel(); return; } // [§9.343] Canc: via la porta scelta
      if ((K(46) || K(8)) && ed.csel) { // Canc: via la catena ([§9.340] e la gemella)
        const tw = cTwin(ed.csel);
        scene.removeFeatures("cinte", tw ? [ed.csel, tw.e] : [ed.csel]); ed.csel = null; return;
      }
      if (K(65) && !ctrl) { cMode("carch"); return; } // A: il modo presidio (§9.365)
      if (K(81) && !ctrl) { cMode("cgate"); return; } // Q: il modo porta (§9.343: come il pulsante; §9.360: anche per la palizzata)
      if (K(70) && !ctrl) { cFlip(rx, ry); return; } // F: la faccia del tratto
    }
    // Esc: prima si lascia l'oggetto o la scelta, poi si esce
    if (K(27)) {
      if (ed.tool === "insert" && ed.pick) ed.pick = null;
      else if (ed.sel.size) ed.sel.clear();
      else guard(toMenu);
      return;
    }
    // annulla e ripeti (Ctrl+Z, Ctrl+Y o Ctrl+Maiusc+Z), con ogni strumento
    if (ctrl && K(90)) { if (shift ? scene.redo() : scene.undo()) tidySel(); return; }
    if (ctrl && K(89)) { if (scene.redo()) tidySel(); return; }
    // gli strumenti coi tasti 1-4
    if (!ctrl) TOOL_KEYS.forEach((t, k) => { if (K(49 + k) || K(97 + k)) setTool(t); }); // (§9.214: TOOL_KEYS)
    if (!ctrl && K(83)) nextStyle(shift ? -1 : 1); // §9.183
    if (ctrl && K(83)) { quickSave(); return; } // §9.184
    if (ed.tool === "select") {
      // (§9.184: con la simmetria anche le gemelle)
      // ([§9.239, richiesta dell'autore] e la montagna scelta, con la gemella se la simmetria e' accesa)
      if ((K(46) || K(8)) && ed.mpick && (scene.map.mountains || []).includes(ed.mpick)) { scene.removeFeatures("mountains", mAndTwin(ed.mpick)); ed.mpick = null; }
      if (K(46) || K(8)) { scene.remove(scene.withTwins(selected(), symMode())); ed.sel.clear(); }
      if (K(77) && !ctrl && ed.sel.size) scene.modify(scene.withTwins(selected(), symMode()), (e) => ({ scale_x: -(e.scale_x ?? 1) }));
      if (ctrl && K(67)) copy();
      if (ctrl && K(88)) cut(); // §9.195
      if (ctrl && K(86) && !hit) paste(rx, ry);
      if (ctrl && K(65)) ed.sel = new Set(scene.map.instances.filter((e) => !SYSTEM.has(e.object) && scene.instOf(e)));
    }
    // la vista: frecce (Shift: piu' veloce), trascinando col tasto centrale
    // o con Spazio + sinistro, rotella per lo zoom attorno al puntatore (sulla
    // tavolozza scorre gli oggetti)
    const sp = shift ? 36 : 14;
    const dx = (input.down.has(39) ? 1 : 0) - (input.down.has(37) ? 1 : 0), dy = (input.down.has(40) ? 1 : 0) - (input.down.has(38) ? 1 : 0);
    if ((dx || dy) && !ctrl) view.pan(dx * sp, dy * sp);
    const P = ed.tool === "insert" ? paletteNow(L.panel) : null;
    if (input.inside && input.wheelStep && shift && (ed.tool === "brush" || ed.tool === "erase") && !hit) { // §9.185: Maiusc+rotella, la larghezza (§9.194: anche la gomma)
      const B = ed.tool === "brush" ? ed.brush : ed.erase;
      B.w = Math.round(Math.max(BRUSH_W[0], Math.min(BRUSH_W[1], B.w * (input.wheelStep > 0 ? 1 / 1.15 : 1.15)))); // (§9.263: senza passi, un 15% a scatto di rotella)
    } else if (input.inside && input.wheelStep && L.maxScroll > 0 && inRect(mx, my, L.col)) { // §9.196: la colonna scorre
      ed.colScroll = L.scroll + Math.sign(input.wheelStep) * L.step; // (rotella in giu': i pulsanti piu' in basso)
    } else if (input.inside && (input.wheelStep || input.wheelFine)) {
      if (P && inRect(mx, my, P.strip)) {
        if (input.wheelStep) ed.scroll[ed.cat] = Math.max(0, Math.min(P.max, P.scroll + Math.sign(input.wheelStep)));
      } else {
        // uno scatto: x1,15 (o /1,15); il touchpad: in proporzione ai pixel
        const n = input.wheelStep || 0, fine = (input.wheelFine || 0) / 600;
        let f = fine >= 0 ? 1 + fine : 1 / (1 - fine);
        for (let k = 0; k < Math.abs(n); k++) f = n > 0 ? f * 1.15 : f / 1.15;
        view.zoomAt(view.scale * f, mx, my);
      }
    }
    const grab = input.mousePressed[2] || (input.mousePressed[0] && input.down.has(32) && !hit);
    // ([§9.199] dal punto in cui si e' premuto, e fino all'ultima posizione
    // anche se il tasto e' gia' stato lasciato: su una macchina lenta pressione,
    // movimento e rilascio possono stare in un passo solo)
    if (grab) { const b = input.mousePressed[2] ? 2 : 0, [px, py] = input.pressPos[b]; ed.drag = { x: px, y: py, button: b }; }
    if (ed.drag) {
      view.pan(ed.drag.x - mx, ed.drag.y - my); ed.drag.x = mx; ed.drag.y = my;
      if (!input.mouseDown[ed.drag.button]) ed.drag = null;
      return;
    }
    // [§9.314, richiesta dell'autore] il riquadro si trascina dove non ci
    // sono comandi: premuto li', segue il puntatore fino al rilascio (dentro
    // la finestra, editorLayout); il posto resta nel browser
    if (ed.pdrag) {
      const D = ed.pdrag;
      ed.panelOff = editorLayout(W, H, ed.colScroll, { dx: D.dx + mx - D.x, dy: D.dy + my - D.y }).off;
      ed.hover = null; ed.palHover = null; ed.symHover = null; ed.slHover = null; ed.diceHover = false; ed.iconTip = null;
      if (!input.mouseDown[0]) { ed.pdrag = null; savePanelOff(ed.panelOff); } // (il posto scelto: quello sopra lo sposta solo finche' c'e')
      return;
    }
    const grip = hit && hit.kind === "ui" && inRect(mx, my, L.panel) && !ed.open && !ed.confirm && !ed.dom && !panelControl(L, mx, my);
    if (grip) setCursor("grab");
    if (grip && input.mousePressed[0] && !input.down.has(32)) {
      const [px, py] = input.pressPos[0];
      ed.pdrag = { x: px, y: py, dx: L.off.dx, dy: L.off.dy };
      ed.panelOff = editorLayout(W, H, ed.colScroll, { dx: L.off.dx + mx - px, dy: L.off.dy + my - py }).off;
      if (!input.mouseDown[0]) { ed.pdrag = null; savePanelOff(ed.panelOff); } // (premuto e lasciato nello stesso passo)
      return;
    }
    // [§9.237] gli slider dei riquadri: premuto sulla guida si trascina (anche
    // fuori dal riquadro) fino al rilascio; un trascinamento che cambia la
    // mappa e' un passo solo di "annulla". Il passo si prova solo quando
    // cambia (un'altezza rifiutata non riavvisa a ogni passo)
    // ([§9.263] il valore, senza passi)
    if (ed.slide) {
      const S = ed.slide, q = sliders(L).find((o) => o.id === S.id);
      if (q && S.tool === ed.tool) {
        const v = sliderValue(q.G, q, mx);
        if (v !== S.last) { S.last = v; if (v !== q.cur()) q.set(v); }
      }
      if (!q || S.tool !== ed.tool || !input.mouseDown[0]) { if (S.group) scene.end(); ed.slide = null; }
      return;
    }
    ed.slHover = null;
    if (hit && hit.kind === "ui" && !ed.open && !ed.confirm && !ed.dom) {
      const q = sliders(L).find((o) => onSlider(o.G, mx, my));
      if (q) {
        ed.slHover = q.id;
        if (input.mousePressed[0]) {
          ed.slide = { id: q.id, tool: ed.tool, group: q.group, last: null };
          if (q.group) scene.begin();
          const v = sliderValue(q.G, q, input.pressPos[0][0]);
          ed.slide.last = v;
          if (v !== q.cur()) q.set(v);
          // (pressione e rilascio nello stesso passo: un clic)
          if (!input.mouseDown[0]) { if (q.group) scene.end(); ed.slide = null; }
        }
        return;
      }
    }
    // la colonna e il cerchio "Indietro"
    if (input.mouseReleased[0] && ed.hover && !ed.move && !ed.box) {
      const b = ed.hover;
      if (b.kind === "back") { guard(toMenu); return; }
      if (b.kind === "colscroll") { ed.colScroll = L.scroll + b.dir * L.step; return; } // §9.196
      if (b.kind === "edit") { editAction(b.key); return; } // §9.195
      if (b.kind === "tool") setTool(b.key);
      else if (b.key === "open") openPanel(); // §9.181, §9.184
      else if (b.key === "new") guard(newBlank); // §9.182
      else if (b.key === "save") openSave(); // §9.184
      else if (b.key === "settings") openSettings(); // §9.184
      else if (b.key === "test") testMap(); // §9.188
      return;
    }
    // [§9.186] la riga della simmetria (Sposta, Inserisci, Pennello)
    ed.symHover = null;
    // [§9.227] il dado degli stili di "Inserisci"
    ed.diceHover = ed.tool === "insert" && hit && hit.kind === "ui" && inRect(mx, my, diceLayout(L.panel));
    if (ed.diceHover) { if (input.mouseReleased[0]) ed.dice = !ed.dice; return; }
    if (SYM_TOOLS.has(ed.tool) && hit && hit.kind === "ui") {
      const o = symLayout(L.panel).opts.find((q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2]));
      if (o) {
        ed.symHover = o.mode;
        if (input.mouseReleased[0]) ed.sym[ed.tool] = o.mode;
        return;
      }
    }
    // [§9.206] il riquadro della nebbia (§9.237: gli slider, sopra)
    const FT = hit && hit.kind === "ui" ? fogTarget() : null;
    if (FT && inRect(mx, my, fogLayout(L.panel, FT.object).box)) return;
    // [§9.255] il riquadro dello stile del ponte: un tondo lo sceglie
    if (typeof ed.palHover === "string" && ed.palHover.startsWith("bstyle:")) ed.palHover = null;
    const BT = hit && hit.kind === "ui" && !FT ? bridgeTarget() : null;
    if (BT && inRect(mx, my, bridgeLayout(L.panel).box)) {
      const q = bridgeLayout(L.panel).opts.find((o) => dhypot(mx - o.x, my - o.y) <= o.r + 4);
      ed.palHover = q ? "bstyle:" + q.item : null;
      if (input.mouseReleased[0] && q) restyle(BT, q.item);
      return;
    }
    // la tavolozza (Inserisci)
    ed.palHover = null;
    if (P && hit && hit.kind === "ui") {
      // [§9.195] l'interruttore rosso / blu: la casella scelta passa all'altra parte
      const sideHit = P.side && ["red", "blue"].find((k) => dhypot(mx - P.side[k][0], my - P.side[k][1]) <= P.side[k][2] + 5);
      if (sideHit) {
        ed.palHover = "side";
        if (input.mouseReleased[0] && sideHit !== ed.sideFilter) {
          ed.sideFilter = sideHit;
          const it = ed.pick && ed.pick.cat === ed.cat ? ITEMS[ed.cat][ed.pick.i] : null;
          if (it && it.side && it.side !== sideHit) {
            const j = ITEMS[ed.cat].findIndex((q) => q.side === sideHit && q.key.split(":")[0] === it.key.split(":")[0]);
            ed.pick = j >= 0 ? { cat: ed.cat, i: j } : null;
          }
        }
        return;
      }
      ed.palHover = P.cells.find((q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2])) || P.tabs.find((q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2]))
        || (P.prev && inRect(mx, my, P.prev) ? "prev" : P.next && inRect(mx, my, P.next) ? "next" : null);
      if (input.mouseReleased[0] && ed.palHover) {
        const q = ed.palHover;
        if (q === "prev") ed.scroll[ed.cat] = Math.max(0, P.scroll - P.per);
        else if (q === "next") ed.scroll[ed.cat] = Math.min(P.max, P.scroll + P.per);
        else if (q.i !== undefined && catalog === "ready") {
          const same = ed.pick && ed.pick.cat === ed.cat && ed.pick.i === q.i;
          ed.pick = same ? null : { cat: ed.cat, i: q.i };
        }
        else if (q.k === WALLS_TAB) setTool("cinta"); // [§9.358] la scheda Mura
        else ed.cat = q.k;
      }
      return;
    }
    // [§9.187] il riquadro della polilinea: le schede, larghezza e larghezza
    // finale (della linea scelta, o di quelle nuove)
    if (ed.tool === "line" && hit && hit.kind === "ui") {
      const B = lineLayout(L.panel);
      const tab = B.tabs.find((q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2]));
      ed.palHover = tab || null;
      if (input.mouseReleased[0] && ed.palHover && ed.palHover.kind) { ed.line.kind = ed.palHover.kind; ed.lsel = null; ed.drawing = null; }
      return;
    }
    // [§9.337] il riquadro delle mura: la parte (delle nuove, e della scelta)
    if (ed.tool === "cinta" && hit && hit.kind === "ui") {
      const CB = cintaLayout(L.panel), sd = cintaSideAt(CB, mx, my), tab = sd && { side: sd }; // (§9.341: i pallini)
      const mt = cintaMatAt(CB, mx, my); // (§9.346: il materiale)
      const tb = CB.tabs.find((q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2])); // (§9.358: le schede di Inserisci)
      ed.palHover = tb ? "ctab:" + tb.k : sd ? "cside" : mt ? "cmat:" + mt : inRect(mx, my, CB.gate) ? "cgate" : inRect(mx, my, CB.archer) ? "carch" : null;
      if (tb) {
        if (input.mouseReleased[0] && tb.k !== WALLS_TAB) { setTool("insert"); ed.cat = tb.k; ed.palHover = null; }
        return;
      }
      if (input.mouseReleased[0] && mt) { // ([§9.346] il materiale; §9.356: la palizzata si disegna, senza porte)
        ed.cinta.mat = mt;
        if (ed.cdraw && ed.cdraw.mat !== mt) ed.cdraw = null;
        return;
      }
      if (input.mouseReleased[0] && (ed.palHover === "cgate" || ed.palHover === "carch") && !ed.cdraw) { cMode(ed.palHover); return; } // §9.343: il pulsante della porta; §9.365: e del presidio
      if (input.mouseReleased[0] && tab) {
        ed.cinta.side = tab.side;
        if (ed.cdraw) ed.cdraw.side = tab.side;
        if (ed.csel && ed.csel.side !== tab.side) {
          const e = ed.csel, tw = cTwin(e), other = tab.side === "red" ? "blue" : "red"; // ([§9.340] la gemella: l'altra parte)
          const side = new Map([[e, tab.side], ...(tw ? [[tw.e, other]] : [])]);
          scene.modifyFeatures("cinte", [...side.keys()], (q) => (isWoodChain(q) ? { side: side.get(q) } : { side: side.get(q), faces: defaultFaces(scene.map, side.get(q), q.nodes) }));
        }
      }
      return;
    }
    // [§9.214] il riquadro della montagna: i "-" e "+", i due pulsanti
    if (ed.tool === "mountain" && hit && hit.kind === "ui") {
      const B = mountainLayout(L.panel);
      ed.palHover = null;
      if (inRect(mx, my, B.seed)) ed.palHover = "seed";
      if (inRect(mx, my, B.auto)) ed.palHover = "auto";
      for (const q of B.skins) if (dhypot(mx - q.x, my - q.y) <= q.r + 4) ed.palHover = "skin:" + q.skin; // §9.237
      if (input.mouseReleased[0] && ed.palHover && !ed.mdraw) mPanel(ed.palHover);
      return;
    }
    // [§9.194] il riquadro della gomma: la larghezza (§9.237: lo slider, sopra)
    if (ed.tool === "erase" && hit && hit.kind === "ui") return;
    // [§9.216] il riquadro delle particelle dell'erba ([§9.276] gli slider
    // sono sopra, con gli altri): il nome della particella col puntatore sopra
    ed.mixTip = null;
    ed.meadowHover = false;
    if (ed.tool === "brush" && ed.brush.kind === "grass" && hit && hit.kind === "ui") {
      const ML = meadowLayout(L.panel, ed.meadowOpen);
      // [§9.318] la riga del titolo chiude e riapre il riquadro
      if (inRect(mx, my, ML.head)) {
        ed.meadowHover = true;
        if (input.mouseReleased[0]) ed.meadowOpen = !ed.meadowOpen;
        return;
      }
      if (inRect(mx, my, ML.box)) {
        const T = ML.groups.find((G) => inRect(mx, my, G.tip));
        ed.mixTip = T ? T.key : null; // §9.218
        return;
      }
    }
    // [§9.185] il riquadro del pennello: le schede (§9.237: gli slider, sopra)
    if (ed.tool === "brush" && hit && hit.kind === "ui") {
      const B = brushLayout(L.panel);
      ed.palHover = B.tabs.find((q) => inRect(mx, my, [q.x1, q.y1, q.x2, q.y2])) || null;
      // [§9.311] lo sfondo della mappa: la texture scelta, su tutta la mappa
      // (come prima nelle impostazioni: la scena rifatta, fuori da annulla;
      // si torna indietro riempiendo con l'altra)
      const k = ed.brush.kind;
      if (MAP_BACKGROUNDS.includes(k) && k !== scene.map.background && inRect(mx, my, B.fill)) {
        ed.palHover = "fill";
        if (input.mouseReleased[0]) { scene.map.background = k; ed.meta = true; rebuildScene(); }
        return;
      }
      if (input.mouseReleased[0] && ed.palHover) ed.brush.kind = ed.palHover.kind;
      return;
    }
    // sulla mappa
    const onMap = !hit && input.inside;
    if (ed.tool === "line") { // §9.187
      const dbl = !!input.pressDbl[0]; // [§9.201] deciso all'evento (input.js), non al passo
      const M = VIEW_MARGIN, px0 = Math.round(Math.max(-M, Math.min(scene.map.width + M, rx))), py0 = Math.round(Math.max(-M, Math.min(scene.map.height + M, ry)));
      if (ed.drawing) { // un punto a clic; il destro o il doppio clic finiscono
        if (onMap && input.mousePressed[1]) { lineFinish(); return; }
        if (onMap && input.mousePressed[0]) {
          const pts = ed.drawing.pts, last = pts[pts.length - 1];
          if (lakeCloses(rx, ry)) { pts.push(pts[0].slice()); lineFinish(); return; } // §9.375
          if (!last || dhypot(px0 - last[0], py0 - last[1]) > 6 * view.scale) pts.push([px0, py0]);
          // il doppio clic finisce: il punto l'ha gia' messo il primo clic
          // (qui sopra non si ripete), o questo se i due clic sono caduti nello
          // stesso passo (§9.201)
          if (dbl) { lineFinish(); return; }
        }
        return;
      }
      if (ed.ldrag) { // un punto trascinato: la modifica vera lasciando il tasto
        const D = ed.ldrag;
        if (!D.on && dhypot(mx - D.sx, my - D.sy) > 4) D.on = true;
        if (D.on) D.cur = [px0, py0];
        if (!input.mouseDown[0]) {
          ed.ldrag = null;
          if (D.on) linePts(D.key, D.e, (pts, twin) => dragPt(pts, D.vi, twin ? mirrorPts([D.cur])[0] : D.cur));
        }
        return;
      }
      if (onMap && input.mousePressed[1]) { ed.lsel = null; return; }
      if (onMap && input.mousePressed[0]) {
        const h = linePick(rx, ry);
        if (h && h.vi !== null) { ed.lsel = h; ed.ldrag = { ...h, sx: mx, sy: my, on: false, cur: null }; }
        else if (h && dbl && ed.lsel && ed.lsel.e === h.e) { // doppio clic su un tratto della linea scelta: un punto nuovo
          linePts(h.key, h.e, (pts, twin) => { pts.splice(h.seg, 0, twin ? mirrorPts([h.at])[0] : h.at); return pts; });
          ed.lsel = { key: h.key, e: h.e, vi: h.seg };
        } else if (h) ed.lsel = { key: h.key, e: h.e, vi: null };
        else { ed.lsel = null; ed.drawing = { kind: ed.line.kind, pts: [[px0, py0]] }; } // fuori dalle linee: una linea nuova
      }
      return;
    }
    if (ed.tool === "cinta") { // §9.337
      const dbl = !!input.pressDbl[0];
      const px0 = Math.round(Math.max(0, Math.min(scene.map.width, rx))), py0 = Math.round(Math.max(0, Math.min(scene.map.height, ry)));
      if (ed.cdraw) { // un nodo a clic (sulla direzione piu' vicina); il destro o il doppio clic finiscono
        if (onMap && input.mousePressed[1]) { cFinish(); return; }
        if (onMap && input.mousePressed[0]) {
          const add = cNext(px0, py0), J = cPlan(px0, py0), why = cWhyNot(add, J);
          if (why) { toast(tr(why), "warning"); return; } // §9.338
          if (J) { cFinish(J); ed.cjoin = true; return; } // [§9.366] il fillet chiude: la catena e' finita
          if (add) ed.cdraw.nodes.push(...add);
          if (dbl) { cFinish(); return; }
        }
        return;
      }
      if (ed.cgate) { // [§9.343] il modo porta: un clic la mette (o la sposta); il destro esce
        if (onMap && input.mousePressed[1]) { ed.cgate = false; return; }
        if (onMap && input.mousePressed[0]) cGate(rx, ry);
        return;
      }
      if (ed.carch) { // [§9.365] il modo presidio: un clic mette o toglie l'arciere; il destro esce
        if (onMap && input.mousePressed[1]) { ed.carch = false; return; }
        if (onMap && input.mousePressed[0]) cArcher(rx, ry);
        return;
      }
      if (onMap && input.mousePressed[1]) { ed.csel = null; ed.cgsel = null; return; }
      if (onMap && input.mousePressed[0]) {
        const again = ed.cjoin && dbl; // (§9.366: il secondo clic di un doppio clic sul fillet non comincia un muro)
        ed.cjoin = false;
        if (again) return;
        const g = gateAt(cList(), rx, ry, cTol()); // ([§9.343] la porta si sceglie: Canc la toglie)
        if (g) { ed.csel = g.e; ed.cgsel = { e: g.e, seg: g.seg }; return; }
        ed.cgsel = null;
        const n = nodeNear(cList(), rx, ry, cTol()), h = !n && segmentAt(cList(), rx, ry, cTol());
        if (h) { ed.csel = h.e; return; }
        ed.csel = null;
        ed.cdraw = { side: ed.cinta.side, mat: ed.cinta.mat, nodes: [n ? [n[0], n[1]] : [px0, py0]] }; // (§9.356: col materiale)
      }
      return;
    }
    if (ed.tool === "mountain") { // §9.214
      const dbl = !!input.pressDbl[0];
      const M = VIEW_MARGIN, px0 = Math.round(Math.max(-M, Math.min(scene.map.width + M, rx))), py0 = Math.round(Math.max(-M, Math.min(scene.map.height + M, ry)));
      if (ed.mdraw) { // un punto a clic; il destro o il doppio clic finiscono il passo
        if (onMap && input.mousePressed[1]) { mStep(); return; }
        if (onMap && input.mousePressed[0]) {
          const d = ed.mdraw, pts = d.step === "crest" ? d.crest : d.base, last = pts[pts.length - 1];
          if (!last || dhypot(px0 - last[0], py0 - last[1]) > 6 * view.scale) mAdd([px0, py0]);
          if (dbl) mStep();
        }
        return;
      }
      if (ed.mdrag) { // un punto trascinato: la modifica vera lasciando il tasto
        const D = ed.mdrag;
        if (!D.on && dhypot(mx - D.sx, my - D.sy) > 4) D.on = true;
        if (D.on) D.cur = [px0, py0];
        if (!input.mouseDown[0]) {
          ed.mdrag = null;
          if (D.on && D.cur) mDragEnd(D);
          else if (D.kind === "crest" && ed.msel && ed.msel.e === D.e) ed.msel = { e: D.e, peak: D.k }; // §9.215: un clic su una cima la sceglie
        }
        return;
      }
      if (onMap && input.mousePressed[1]) { ed.msel = null; return; }
      if (onMap && input.mousePressed[0]) {
        const tol = 12 * view.scale;
        const hd = ed.msel && mHandles(ed.msel.e).find((q) => dhypot(rx - q.x, ry - q.y) <= tol);
        if (hd) { ed.mdrag = { ...hd, e: ed.msel.e, sx: mx, sy: my, on: false, cur: null }; return; }
        const e = scene.mountainAt(rx, ry);
        if (e) { ed.msel = { e }; return; }
        ed.msel = null;
        ed.mdraw = { step: "crest", crest: [], base: [], seed: pendingSeed(), edit: null }; // §9.334: quello dell'anteprima
        mAdd([px0, py0]);
        if (!ed.mdraw.crest.length) ed.mdraw = null;
      }
      return;
    }
    if (ed.tool === "brush") { // §9.185: il sinistro dipinge, il destro cancella
      if (onMap && catalog === "ready" && (input.mousePressed[0] || input.mousePressed[1])) { strokeStart(!input.mousePressed[0]); strokeStep(rx, ry); }
      return;
    }
    if (ed.tool === "erase") { // §9.194
      if (onMap && input.mousePressed[0]) { scene.begin(); ed.erasing = true; eraseAt(rx, ry); }
      return;
    }
    if (ed.tool === "insert") {
      if (onMap && input.mousePressed[0]) place(rx, ry);
      if (input.mousePressed[1]) ed.pick = null; // il destro lascia l'oggetto
      return;
    }
    if (ed.tool !== "select") return;
    const slack = 14 * view.scale; // il segnaposto delle macchie, 14 px a schermo
    ed.over = onMap && !ed.move && !ed.box ? scene.pick(rx, ry, slack) : null;
    if (onMap && input.mousePressed[1]) { ed.sel.clear(); ed.mpick = null; }
    if (ed.mpick && !(scene.map.mountains || []).includes(ed.mpick)) ed.mpick = null; // (annullata, tolta)
    if (onMap && input.mousePressed[0]) {
      ed.mpick = null; // [§9.239] un clic altrove lascia la montagna
      // (con Ctrl sempre il riquadro: in un bosco ogni clic cade su un albero)
      const e = ctrl ? null : scene.pick(rx, ry, slack);
      // ([§9.255] un pezzo di un ponte modulare: tutto il ponte)
      const whole = wholeOf(e);
      if (e) {
        if (shift) { if (ed.sel.has(e)) for (const q of whole) ed.sel.delete(q); else for (const q of whole) ed.sel.add(q); }
        else if (!ed.sel.has(e)) ed.sel = new Set(whole);
        // ([§9.258] i ponti modulari si spostano interi)
        const list = ed.sel.has(e) ? [...new Set(selected().flatMap(wholeOf))] : [];
        for (const q of list) ed.sel.add(q);
        // [§9.184] con la simmetria le gemelle si spostano a specchio
        const twins = [...new Set(scene.withTwins(list, symMode()).filter((t) => !list.includes(t)).flatMap(wholeOf))].filter((t) => !list.includes(t));
        ed.move = { e, x0: rx, y0: ry, sx: mx, sy: my, dx: 0, dy: 0, on: false, list, twins, ...moveParts(list, twins) };
      } else if (!ctrl && !shift && scene.mountainAt(rx, ry)) {
        // [§9.237, richiesta dell'autore: "montagne dell'editor: rendiamole
        // spostabili in blocco con lo strumento sposta"] una montagna (senza
        // un oggetto sopra): si trascina tutta, cresta e base
        ed.sel.clear();
        ed.mmove = { e: scene.mountainAt(rx, ry), x0: rx, y0: ry, sx: mx, sy: my, dx: 0, dy: 0, on: false };
        ed.mpick = ed.mmove.e; // [§9.239] e la sceglie (Canc la toglie)
      } else {
        if (!shift) ed.sel.clear();
        ed.box = { x0: rx, y0: ry, x1: rx, y1: ry };
      }
    }
    ed.mover = onMap && !ed.over && !ed.move && !ed.box && !ed.mmove ? scene.mountainAt(rx, ry) : null; // §9.237
    if (ed.mmove) {
      const M = ed.mmove;
      if (!M.on && dhypot(mx - M.sx, my - M.sy) > 4) M.on = true; // un clic non sposta
      if (M.on) [M.dx, M.dy] = mClampMove(M.e, Math.round(rx - M.x0), Math.round(ry - M.y0));
      if (!input.mouseDown[0]) {
        if (M.on && (M.dx || M.dy) && (scene.map.mountains || []).includes(M.e)) mMove(M.e, M.dx, M.dy);
        if (!(scene.map.mountains || []).includes(ed.mpick)) ed.mpick = null; // (spostamento rifiutato o no: resta scelta se c'e')
        ed.mmove = null;
      }
    }
    if (ed.move) {
      const M = ed.move;
      if (!M.on && dhypot(mx - M.sx, my - M.sy) > 4) M.on = true; // un clic non sposta
      if (M.on) {
        M.dx = Math.round(rx - M.x0); M.dy = Math.round(ry - M.y0);
        const [ux, uy] = mirrorDelta(symMode(), M.dx, M.dy);
        scene.preview(M.plain, M.dx, M.dy); scene.preview(M.twinPlain, ux, uy);
        bridgePlan(M, rx, ry); // §9.258
      }
      if (!input.mouseDown[0]) {
        const tw = new Set(M.twinPlain), [tdx, tdy] = mirrorDelta(symMode(), M.dx, M.dy);
        if (M.on && (M.dx || M.dy)) {
          // ([§9.258] i ponti: spostati, o rifatti sul fiume; un passo solo)
          scene.begin();
          scene.modify([...M.plain, ...M.twinPlain], (e) => (tw.has(e) ? { x: e.x + tdx, y: e.y + tdy } : { x: e.x + M.dx, y: e.y + M.dy }));
          for (const P of M.plan || []) {
            if (!P.fresh) { scene.modify(P.g.pieces, (e) => ({ x: e.x + P.dx, y: e.y + P.dy })); continue; }
            scene.remove(P.g.pieces);
            scene.add(P.pieces);
            if (!P.twin) { for (const q of P.g.pieces) ed.sel.delete(q); for (const q of P.pieces) ed.sel.add(q); }
          }
          scene.end();
        } else if (M.on) { scene.preview(M.plain, 0, 0); scene.preview(M.twinPlain, 0, 0); }
        else if (!shift && ed.sel.size > 1) ed.sel = new Set(wholeOf(M.e)); // un clic su una scelta di piu' voci: resta quella (§9.255: o il suo ponte)
        ed.move = null;
      }
    }
    if (ed.box) {
      ed.box.x1 = rx; ed.box.y1 = ry;
      if (!input.mouseDown[0]) {
        for (const e of scene.inBox(ed.box.x0, ed.box.y0, rx, ry)) ed.sel.add(e);
        ed.box = null;
      }
    }
  };

  // --------------------------------------------------------------- disegno
  const drawMap = () => {
    const map = scene.map;
    r.setProjection(view.x, view.y, view.w, view.h);
    draw.reset();
    // il suolo cotto (sfondo, macchie, strade, fiumi, ponti), solo dentro la
    // mappa; da lontano a risoluzione ridotta (un texel per pixel dello
    // schermo, circa)
    const x1 = Math.max(0, view.x), y1 = Math.max(0, view.y);
    const x2 = Math.min(map.width, view.x + view.w), y2 = Math.min(map.height, view.y + view.h);
    const dpr = canvas.width / view.cssW;
    if (x2 > x1 && y2 > y1) scene.ground.draw({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, lodFor(view.scale / dpr));
    // fuori dalla mappa il colore della pagina (i blocchi del suolo
    // sbordano), sotto le istanze: montagne e chiazze a cavallo del bordo si
    // vedono intere, come le ha messe l'autore
    draw.reset();
    draw.setColour(OUTSIDE);
    const X0 = view.x - 1, Y0 = view.y - 1, X1 = view.x + view.w + 1, Y1 = view.y + view.h + 1;
    if (X0 < 0) draw.rectangle(X0, Y0, 0, Y1);
    if (X1 > map.width) draw.rectangle(map.width, Y0, X1, Y1);
    if (Y0 < 0) draw.rectangle(X0, Y0, X1, 0);
    if (Y1 > map.height) draw.rectangle(X0, map.height, X1, Y1);
    draw.setColour(c.white);
    scene.world.drawView = view; // §9.203: l'albero finto con la F (editmap.js)
    // [§9.337] le mura: le ombre sotto le istanze, l'anteprima della catena che si disegna
    scene.cintaPreview = null;
    scene.cintaSwap = null;
    if (ed.tool === "cinta" && ed.cgate && !ed.cdraw && input.inside && !hitTest(layoutNow(), input.x, input.y)) { // [§9.343] la porta sotto il puntatore
      const [gx, gy] = view.toRoom(input.x, input.y);
      scene.cintaSwap = cGatePreview(cGatePlan(gx, gy));
    }
    const cJ = ed.tool === "cinta" && ed.cdraw && input.inside ? cPlan(...view.toRoom(input.x, input.y)) : null; // §9.366
    const cNo = cJ && cWhyNot(cJ.add, cJ);
    if (cJ && !cNo) scene.cintaSwap = cJoinPreview(cJ);
    if (scene.cintaSwap || scene.cintaNet) drawShadowsOf(r, scene.cintaSwap || scene.cintaNet, assets, view);
    if (ed.tool === "cinta" && ed.cdraw && input.inside) {
      const [gx, gy] = view.toRoom(input.x, input.y), add = cNext(gx, gy) || [];
      const nodes = cJ ? cJ.nodes : [...ed.cdraw.nodes, ...add];
      if (nodes.length > 1) {
        const e = cEntry(ed.cdraw.side, ed.cdraw.mat, nodes), t = cMirror(e); // (§9.340: e la gemella)
        scene.cintaPreview = cintaNet(t ? [e, t] : [e]);
      }
      scene.cintaPreviewColour = (cJ ? cNo : cWhyNot(add)) ? 0x0000ff : 0xffffff; // §9.338: rossa dove non va
    }
    scene.world.draw(r, draw, view);
    draw.reset();
    const px = view.scale; // un pixel dello schermo, in pixel di mappa
    // il bordo della mappa, 2 px a schermo a ogni zoom
    draw.setAlpha(0.6);
    draw.lineWidthColour(0, 0, map.width, 0, 2 * px, c.black, c.black);
    draw.lineWidthColour(map.width, 0, map.width, map.height, 2 * px, c.black, c.black);
    draw.lineWidthColour(map.width, map.height, 0, map.height, 2 * px, c.black, c.black);
    draw.lineWidthColour(0, map.height, 0, 0, 2 * px, c.black, c.black);
    // [§9.182] gli strumenti: i segnaposto delle macchie (senza sprite), la
    // scelta, la voce sotto il puntatore, il riquadro, il fantasma
    if (ed.tool === "select" || ed.tool === "insert") {
      for (const e of scene.map.instances) {
        const i = scene.instOf(e);
        if (!i || i.sprite_index || SYSTEM.has(e.object)) continue;
        const on = ed.sel.has(e) || ed.over === e;
        draw.setAlpha(on ? 0.95 : 0.55);
        draw.circleColour(i.x, i.y, 10 * px, c.white, c.white, false);
        draw.setAlpha(0.8);
        draw.circleColour(i.x, i.y, 5 * px, (DECOR_TINT[e.object] || [0x3c7a46])[0], (DECOR_TINT[e.object] || [0x3c7a46])[0], false);
        // [§9.205] il banco di nebbia: fin dove va, a destra e a sinistra
        // ([§9.206] la sua ampiezza; fermo, niente); la nebbia estetica: dove
        // scivolano le nuvole prima di svanire (velocita' x durata)
        const f = FOG_SETTINGS[e.object] ? fogOf(e) : null, t = 18 * px;
        draw.setAlpha(on ? 0.8 : 0.45);
        if (e.object === "nebbia_banco" && f.speed) {
          const r = f.range;
          draw.dashedLine(i.x - r, i.y, i.x + r, i.y, 2 * px, c.white, 16 * px, 10 * px);
          for (const x of [i.x - r, i.x + r]) draw.lineWidthColour(x, i.y - t, x, i.y + t, 2 * px, c.white, c.white);
        }
        if (e.object === "sk_nebbia" && f.speed) {
          const x2 = i.x + f.speed * 60 * f.life, sg = Math.sign(f.speed);
          draw.dashedLine(i.x, i.y, x2, i.y, 2 * px, c.white, 16 * px, 10 * px);
          for (const dy of [-1, 1]) draw.lineWidthColour(x2, i.y, x2 - sg * t, i.y + dy * t, 2 * px, c.white, c.white);
        }
      }
    }
    const outline = (b, w, col, a) => {
      draw.setAlpha(a);
      draw.lineWidthColour(b[0], b[1], b[2], b[1], w, col, col);
      draw.lineWidthColour(b[2], b[1], b[2], b[3], w, col, col);
      draw.lineWidthColour(b[2], b[3], b[0], b[3], w, col, col);
      draw.lineWidthColour(b[0], b[3], b[0], b[1], w, col, col);
    };
    const boxOf = (e) => scene.boundsOf(e) || [e.x - 12 * px, e.y - 12 * px, e.x + 12 * px, e.y + 12 * px];
    // [§9.184] la simmetria: l'asse (o il centro, per la diagonale)
    const sym = symMode();
    if (sym !== "none") {
      draw.setAlpha(0.5);
      if (sym === "horizontal") draw.dashedLine(map.width / 2, 0, map.width / 2, map.height, 2 * px, c.white, 24 * px, 16 * px);
      else if (sym === "vertical") draw.dashedLine(0, map.height / 2, map.width, map.height / 2, 2 * px, c.white, 24 * px, 16 * px);
      else {
        const cx = map.width / 2, cy = map.height / 2, a = 30 * px;
        draw.lineWidthColour(cx - a, cy, cx + a, cy, 2 * px, c.white, c.white);
        draw.lineWidthColour(cx, cy - a, cx, cy + a, 2 * px, c.white, c.white);
        draw.circleColour(cx, cy, a * 0.6, c.white, c.white, true);
      }
    }
    // una montagna in anteprima: le facce grigie (la loro luce), l'inchiostro,
    // spostata di (ox, oy) ([§9.237] anche per Sposta)
    const mGhost = (g, a, ox = 0, oy = 0) => {
      for (const Lr of g.layers) {
        if (Lr.face) {
          const v = Math.round(0xc8 * Lr.shade), col = v | (v << 8) | (v << 16), T = Lr.tris;
          draw.setAlpha(a);
          for (let i = 0; i < T.length; i += 6) draw.triangleColour(T[i] + ox, T[i + 1] + oy, T[i + 2] + ox, T[i + 3] + oy, T[i + 4] + ox, T[i + 5] + oy, col, col, col, false);
        } else {
          draw.setAlpha(Math.min(1, a * 1.3));
          const P = Lr.ink;
          for (let k = 1; k < P.length; k++) draw.lineWidthColour(P[k - 1].x + ox, P[k - 1].y + oy, P[k].x + ox, P[k].y + oy, Math.max(1, P[k].ink), 0x1c1c1c, 0x1c1c1c);
        }
      }
    };
    const mOutline = (g, w, a, ox = 0, oy = 0) => {
      draw.setAlpha(a);
      const B = g.base;
      for (let k = 0; k < B.length; k++) { const p = B[k], q = B[(k + 1) % B.length]; draw.lineWidthColour(p[0] + ox, p[1] + oy, q[0] + ox, q[1] + oy, w * px, c.white, c.white); }
    };
    // [§9.258] un ponte modulare in anteprima: ogni pezzo col suo sprite
    // (rampa, moduli, rampa, nell'angolo scelto), poi le ringhiere sopra
    // (come in partita: la ringhiera sopra i pezzi); col riquadro di ogni
    // pezzo se `box`
    const bridgeGhost = (list, col, a, box = false) => {
      for (const e of list) { const o = objects[e.object]; if (o && o.sprite) drawSprite(r, assets, o.sprite, 0, e.x, e.y, 1, 1, 0, col, a); }
      for (const e of list) { const o = objects[MOD_RAILS[e.object]]; if (o && o.sprite) drawSprite(r, assets, o.sprite, 0, e.x, e.y, 1, 1, 0, col, a); }
      if (box) for (const e of list) { const o = objects[e.object], b = o && tightBounds(assets, o.sprite, e.x, e.y); if (b) outline(b, 1.5 * px, c.white, a); }
    };
    if (ed.tool === "select") {
      // [§9.237] la montagna sotto il puntatore (la base) e quella trascinata
      // (con la gemella, a specchio), in anteprima dove andra'
      if (ed.mover && ed.mover !== ed.mpick && (scene.map.mountains || []).includes(ed.mover)) for (const f of mAndTwin(ed.mover)) mOutline(geoOf(f), f === ed.mover ? 2 : 1.5, f === ed.mover ? 0.8 : 0.5);
      // [§9.239] la montagna scelta: la base e la cresta spesse (la gemella sottili)
      if (ed.mpick && !(ed.mmove && ed.mmove.on) && (scene.map.mountains || []).includes(ed.mpick)) {
        for (const f of mAndTwin(ed.mpick)) {
          const g = geoOf(f), main = f === ed.mpick;
          mOutline(g, main ? 3 : 1.5, main ? 0.95 : 0.55);
          draw.setAlpha(main ? 0.95 : 0.55);
          for (let k = 1; k < g.crest.length; k++) draw.lineWidthColour(g.crest[k - 1][0], g.crest[k - 1][1], g.crest[k][0], g.crest[k][1], (main ? 3 : 1.5) * px, c.white, c.white);
        }
      }
      if (ed.mmove && ed.mmove.on && (scene.map.mountains || []).includes(ed.mmove.e)) {
        const M = ed.mmove, [tx, ty] = M.e.sym ? mirrorDelta(M.e.sym, M.dx, M.dy) : [M.dx, M.dy];
        for (const f of mAndTwin(M.e)) {
          const [ox, oy] = f === M.e ? [M.dx, M.dy] : [tx, ty];
          mGhost(geoOf(f), 0.55, ox, oy);
          mOutline(geoOf(f), 2, 0.9, ox, oy);
        }
      }
      // ([§9.258] i ponti trascinati: fermi nel suolo, e interi dove andranno)
      const moving = ed.move && ed.move.on && ed.move.plan;
      if (moving) for (const P of ed.move.plan) bridgeGhost(P.pieces, c.white, P.twin ? 0.45 : 0.7, true);
      for (const e of ed.sel) { if (!scene.instOf(e) || (moving && MOD_PIECES.has(e.object))) continue; const b = boxOf(e); outline(b, 4 * px, c.black, 0.35); outline(b, 2 * px, c.white, 0.95); }
      // le gemelle della scelta, che seguono ogni modifica: un riquadro sottile
      if (sym !== "none" && !ed.move) for (const t of scene.withTwins(selected(), sym)) if (!ed.sel.has(t)) outline(boxOf(t), 1.5 * px, c.white, 0.6);
      if (ed.over && !ed.sel.has(ed.over)) outline(boxOf(ed.over), 1.5 * px, c.white, 0.7);
      if (ed.box) {
        const b = [Math.min(ed.box.x0, ed.box.x1), Math.min(ed.box.y0, ed.box.y1), Math.max(ed.box.x0, ed.box.x1), Math.max(ed.box.y0, ed.box.y1)];
        draw.setColour(c.white); draw.setAlpha(0.15); draw.rectangle(b[0], b[1], b[2], b[3]);
        outline(b, 1.5 * px, c.white, 0.9);
      }
    }
    // [§9.187] la polilinea: i punti delle linee, la linea scelta, quella che
    // si disegna (una fascia larga quanto la linea, col tratto fino al
    // puntatore) e il punto trascinato; con la simmetria anche a specchio
    if (ed.tool === "line") {
      // [§9.204, richiesta dell'autore] la fascia come la disegna il gioco
      // (rivers.js riverGeometry, senza la larghezza che varia): i punti
      // smussati, la larghezza sul terreno steso e poi schiacciata in
      // verticale (ISO: un fiume orizzontale e' alto 0,62 volte la sua
      // larghezza); piena, una tinta uniforme (prima tratti dritti
      // sovrapposti, piu' scuri sui giunti), coi bordi; uguale per fiumi,
      // strade e sentieri, ognuno col suo colore
      const band = (pts, kind, w0, w1, a) => {
        if (pts.length < 2) return;
        const { L, R } = riverGeometry({ pts, width: w0, widthEnd: w1, plain: true }), tint = LINE_TINT[kind];
        draw.setAlpha(a);
        for (let k = 1; k < L.length; k++) {
          const l0 = L[k - 1], l1 = L[k], r0 = R[k - 1], r1 = R[k];
          draw.triangleColour(l0.x, l0.y, l1.x, l1.y, r1.x, r1.y, tint, tint, tint, false);
          draw.triangleColour(l0.x, l0.y, r1.x, r1.y, r0.x, r0.y, tint, tint, tint, false);
        }
        draw.setAlpha(Math.min(1, a * 2.2));
        for (const E of [L, R]) for (let k = 1; k < E.length; k++) draw.lineWidthColour(E[k - 1].x, E[k - 1].y, E[k].x, E[k].y, 2 * px, tint, tint);
        if (!isLake(pts)) for (const k of [0, L.length - 1]) draw.lineWidthColour(L[k].x, L[k].y, R[k].x, R[k].y, 2 * px, tint, tint);
      };
      const dots = (pts, r, col, a) => { draw.setAlpha(a); for (const [x, y] of pts) draw.circleColour(x, y, r * px, col, col, false); };
      for (const key of ["rivers", "roads"]) for (const e of scene.map[key] || []) dots(e.pts, 4, c.white, 0.55);
      if (ed.lsel) {
        const { key, e, vi } = ed.lsel;
        for (const f of lineAndTwin(key, e)) {
          draw.setAlpha(0.9);
          for (let k = 1; k < f.pts.length; k++) draw.lineWidthColour(f.pts[k - 1][0], f.pts[k - 1][1], f.pts[k][0], f.pts[k][1], 2 * px, c.white, c.white);
          dots(f.pts, 6, c.white, 0.95);
          if (vi !== null && f === e) dots([f.pts[vi]], 4, DARK, 1);
        }
      }
      if (ed.ldrag && ed.ldrag.cur) {
        const D = ed.ldrag, pts = D.e.pts.map((q) => q.slice());
        dragPt(pts, D.vi, D.cur);
        band(pts, lineKind(D.key, D.e), D.e.width, D.e.widthEnd ?? D.e.width, 0.4);
        dots([D.cur], 6, c.white, 1);
      }
      if (ed.drawing) {
        const d = ed.drawing, pts = [...d.pts], [gx, gy] = view.toRoom(input.x, input.y);
        if (input.inside) pts.push(lakeCloses(gx, gy) ? pts[0].slice() : [gx, gy]); // (§9.375: sul primo punto, il lago com'e')
        const all = symOn() ? [pts, mirrorPts(pts)] : [pts];
        for (const q of all) { band(q, d.kind, lineW(d.kind), lineWE(d.kind), 0.4); dots(q.slice(0, d.pts.length), 6, c.white, 0.95); }
      }
    }
    // [§9.337] le mura: i nodi di tutte le catene (pallini, del colore della
    // parte), la scelta coi suoi tratti, il tratto sotto il puntatore (dove
    // vanno Q e F), le porte (un segno sull'asse), la catena che si disegna
    if (ed.tool === "cinta") {
      const SIDE_COL = SIDE_COLOUR; // (§9.341: i colori dei pallini)
      const [gx, gy] = view.toRoom(input.x, input.y);
      for (const e of scene.map.cinte || []) {
        const col = SIDE_COL[e.side] || c.white, on = e === ed.csel;
        draw.setAlpha(on ? 0.9 : 0.45);
        for (let k = 1; k < e.nodes.length; k++) draw.lineWidthColour(e.nodes[k - 1][0], e.nodes[k - 1][1], e.nodes[k][0], e.nodes[k][1], (on ? 4 : 2) * px, col, col);
        draw.setAlpha(0.9);
        for (const [x, y] of e.nodes) draw.circleColour(x, y, (on ? 7 : 5) * px, col, col, false);
        for (const [seg, t] of e.gates || []) {
          let a = e.nodes[seg], b = e.nodes[seg + 1];
          if (!a || !b) continue;
          if (b[1] > a[1]) [a, b] = [b, a];
          const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
          const q = ed.cgsel && ed.cgsel.e === e && ed.cgsel.seg === seg && gateEnds(e, seg, t); // ([§9.343] la porta scelta: il suo tratto d'asse)
          if (q) { draw.setAlpha(0.9); draw.lineWidthColour(q[0][0], q[0][1], q[1][0], q[1][1], 14 * px, c.white, c.white); draw.lineWidthColour(q[0][0], q[0][1], q[1][0], q[1][1], 6 * px, col, col); }
          draw.setAlpha(0.95);
          draw.rectangleColour(x - 7 * px, y - 7 * px, x + 7 * px, y + 7 * px, c.white, c.white, c.white, c.white, false);
          draw.rectangleColour(x - 4 * px, y - 4 * px, x + 4 * px, y + 4 * px, col, col, col, col, false);
        }
      }
      if (!ed.cdraw && input.inside && !hitTest(layoutNow(), input.x, input.y)) {
        const M = ed.carch ? cManAt(gx, gy) : {}, T = M.e ? [M.e.x, M.e.y] : M.n; // (§9.365: la torretta sotto il puntatore; §9.368: o l'edificio)
        if (T) { draw.setAlpha(0.9); draw.circleColour(T[0], T[1], 14 * px, c.white, c.white, false); }
        const P = ed.cgate ? cGatePlan(gx, gy) : null, h = ed.carch ? null : P ? P.h : segmentAt(scene.map.cinte || [], gx, gy, cTol());
        const ink = P && !P.now ? 0x4040ff : c.white; // ([§9.343] col modo porta: rosso se il tratto e' troppo corto)
        if (h) {
          const a = h.e.nodes[h.seg], b = h.e.nodes[h.seg + 1];
          draw.setAlpha(0.8);
          draw.lineWidthColour(a[0], a[1], b[0], b[1], 6 * px, ink, ink);
        }
        if (P && P.now) { // ([§9.343] e dove va la porta, e quella gemella)
          const tw = cTwin(P.h.e);
          draw.setAlpha(0.95);
          for (const [e, gates] of P.now) {
            const k = e === P.h.e ? P.h.seg : tw ? tw.seg(P.h.seg) : -1, g = gates.find((q) => q[0] === k), q = g && gateEnds(e, k, g[1]);
            if (q) draw.lineWidthColour(q[0][0], q[0][1], q[1][0], q[1][1], 10 * px, c.white, c.white);
          }
        }
      }
      if (ed.cdraw) {
        draw.setAlpha(0.95);
        for (const [x, y] of ed.cdraw.nodes) draw.circleColour(x, y, 6 * px, c.white, c.white, false);
        const add = input.inside ? cNext(gx, gy) : null;
        if (add) { draw.setAlpha(0.6); for (const [x, y] of add) draw.circleColour(x, y, 6 * px, c.white, c.white, false); }
        const tw = cMirrorNodes([...ed.cdraw.nodes, ...(add || [])]); // (§9.340: i nodi della gemella)
        if (tw) { draw.setAlpha(0.6); for (const [x, y] of tw) draw.circleColour(x, y, 5 * px, c.white, c.white, false); }
      }
      draw.setAlpha(1);
    }
    // [§9.214] la montagna: le cime di tutte (pallini), la scelta coi suoi
    // punti (e la gemella), quella che si disegna (la cresta, la base, e
    // l'anteprima della montagna, a facce grigie, con la gemella), il punto
    // trascinato (l'anteprima della montagna cambiata)
    if (ed.tool === "mountain") {
      const dots = (pts, rad, col, a) => { draw.setAlpha(a); for (const [x, y] of pts) draw.circleColour(x, y, rad * px, col, col, false); };
      const path = (pts, w, col, a, closed = false) => {
        draw.setAlpha(a);
        for (let k = 1; k < pts.length; k++) draw.lineWidthColour(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], w * px, col, col);
        if (closed && pts.length > 2) draw.lineWidthColour(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], w * px, col, col);
      };
      const ghost = (g, a) => mGhost(g, a);
      for (const g of scene.world.mountains || []) dots(g.tops.map((t) => [t.x, t.y]), 4, c.white, 0.55);
      if (ed.msel && !ed.mdraw) {
        for (const f of mAndTwin(ed.msel.e)) {
          const g = geoOf(f), main = f === ed.msel.e;
          path(g.base, main ? 2 : 1.5, c.white, main ? 0.8 : 0.5, true);
          path(g.crest, main ? 2.5 : 1.5, c.white, main ? 0.9 : 0.5);
          if (main) { dots(g.tops.map((t) => [t.x, t.y]), 7, c.white, 0.95); const b = baseShown(f); if (b) dots(b, 5, 0x40b0e8, 0.95); } // (la base: ambra, BGR)
          // [§9.215] la cima scelta: scura col bordo bianco (e la gemella)
          const pk = ed.msel.peak;
          if (pk !== undefined && pk !== null && g.tops[pk]) { dots([[g.tops[pk].x, g.tops[pk].y]], main ? 9 : 6, c.white, 1); dots([[g.tops[pk].x, g.tops[pk].y]], main ? 6 : 4, DARK, 1); }
        }
      }
      if (ed.mdrag && ed.mdrag.cur) {
        const D = ed.mdrag, e = D.e, m = JSON.parse(JSON.stringify(e));
        if (D.kind === "crest") m.crest[D.k] = crestStore(e, D.cur, D.h);
        else { const b = baseShown(e).map((q) => q.slice()); b[D.k] = D.cur; m.base = e.mirrored ? b.map((q) => mm(e, q)) : b; }
        ghost(mGeo(m), 0.55);
        dots([D.cur], 7, c.white, 1);
      }
      // [§9.334] prima del primo clic: la montagna che nascerebbe (col bordo
      // della base, per la misura) e la cima sotto il puntatore
      const pv = mPreview();
      if (pv) {
        for (const [g, ox, oy] of pv.list) { mGhost(g, 0.35, ox, oy); mOutline(g, 1.5, 0.6, ox, oy); }
        dots([pv.peak], 6, c.white, 0.95);
      }
      if (ed.mdraw) {
        const d = ed.mdraw, [gx, gy] = view.toRoom(input.x, input.y);
        if (d.edit) {
          const g = geoOf(d.edit);
          path(g.crest, 2.5, c.white, 0.9);
        } else if (d.crest.length) {
          // l'anteprima: la cresta fatta fin qui, con la base disegnata (da 3
          // punti) o quella automatica; con la simmetria anche la gemella
          const e = { crest: d.crest, height: mtnVal("height"), width: mtnVal("width"), rough: mtnVal("rough"), detail: mtnVal("detail"), seed: d.seed };
          if (ed.mtn.skin !== "rock") e.skin = ed.mtn.skin; // §9.237
          if (d.step === "base" && d.base.length >= 3 && !baseProblem(d.base, d.crest.map(([x, y]) => [x, y, e.height * 0.9]), e.height * 0.9)) e.base = d.base;
          for (const m of mPair(e)) ghost(mGeo(m), d.step === "crest" ? 0.35 : 0.5);
          const cr = d.step === "crest" && input.inside ? [...d.crest, [gx, gy]] : d.crest;
          path(cr, 3, c.white, 0.95);
          dots(d.crest, 6, c.white, 0.95);
          // e la cresta della gemella (le cime specchiate sul terreno)
          if (symOn()) {
            const H = e.height, tw = cr.map(([x, y]) => { const q = mirrorPoint(symMode(), map.width, map.height, x, y + H); return [q[0], q[1] - H]; });
            path(tw, 2, c.white, 0.6);
          }
        }
        if (d.step === "base") {
          const b = input.inside ? [...d.base, [gx, gy]] : d.base;
          path(b, 2.5, 0x40b0e8, 0.95, b.length > 2);
          dots(d.base, 5, 0x40b0e8, 0.95);
          if (symOn()) path(b.map(([x, y]) => mirrorPoint(symMode(), map.width, map.height, x, y)), 1.5, 0x40b0e8, 0.6, b.length > 2);
        }
      }
    }
    // [§9.185] il pennello: la pennellata di texture in corso e il cerchio
    // sotto il puntatore (col gemello, se c'e' la simmetria)
    if (ed.tool === "brush") {
      const r = brushR(), ry = brushRY(), st = ed.stroke, tint = BRUSH_TINT[st ? st.kind : ed.brush.kind];
      if (st && st.dabs.length) {
        const all = symOn() ? [...st.dabs, ...st.dabs.map(([x, y]) => twinPoint(x, y))] : st.dabs;
        draw.setAlpha(0.45);
        for (const [x, y] of all) draw.ellipseColour(x - r, y - ry, x + r, y + ry, tint, tint, false);
      }
      if (input.inside && (st || !hitTest(layoutNow(), input.x, input.y))) {
        const [bx, by] = view.toRoom(input.x, input.y), spots = [[bx, by]];
        if (symOn()) spots.push(twinPoint(bx, by));
        for (const [x, y] of spots) {
          const erase = st ? st.erase : input.mouseDown[1], col = erase ? 0x4040ff : c.white;
          draw.setAlpha(0.8);
          for (let k = 0; k < 48; k++) { // il bordo a tratti, 2 px a schermo (l'ovale, §9.186)
            const a0 = (k / 48) * Math.PI * 2, a1 = ((k + 0.5) / 48) * Math.PI * 2;
            draw.lineWidthColour(x + dcos(a0) * r, y + dsin(a0) * ry, x + dcos(a1) * r, y + dsin(a1) * ry, 2 * px, col, col);
          }
        }
      }
    }
    // [§9.194] la gomma: l'ovale sotto il puntatore (col gemello), rosso
    if (ed.tool === "erase" && input.inside && (ed.erasing || !hitTest(layoutNow(), input.x, input.y))) {
      const r = eraseR(), ry = r * ISO, [bx, by] = view.toRoom(input.x, input.y), spots = [[bx, by]];
      if (symOn()) spots.push(twinPoint(bx, by));
      for (const [x, y] of spots) {
        if (ed.erasing) { draw.setAlpha(0.18); draw.ellipseColour(x - r, y - ry, x + r, y + ry, 0x4040ff, 0x4040ff, false); }
        draw.setAlpha(0.85);
        for (let k = 0; k < 48; k++) {
          const a0 = (k / 48) * Math.PI * 2, a1 = ((k + 0.5) / 48) * Math.PI * 2;
          draw.lineWidthColour(x + dcos(a0) * r, y + dsin(a0) * ry, x + dcos(a1) * r, y + dsin(a1) * ry, 2 * px, 0x4040ff, 0x4040ff);
        }
      }
    }
    if (ed.tool === "insert" && ed.pick && input.inside && !hitTest(layoutNow(), input.x, input.y)) {
      const [gx, gy] = view.toRoom(input.x, input.y), st = pickedStyle(), o = objects[st.object];
      // [§9.184] con la simmetria anche il fantasma della gemella ([§9.191]
      // dell'altro schieramento: col suo sprite)
      const list = toPlace(gx, gy), col = inMap(gx, gy) && canStart(list) ? c.white : 0x4040ff;
      // ([§9.258] un ponte modulare: i suoi pezzi, non la casella)
      if (MOD_ITEMS.includes(st.object)) { bridgeGhost(list, col, 0.6); draw.setAlpha(0.6); draw.circleColour(gx, gy, 10 * px, col, col, false); }
      else for (const e of list) {
        const spr = sideLook(objects, e) || st.sprite || (o && o.sprite), k = isStart(e) ? FLAG_SCALE : 1; // §9.196: la bandierina
        if (spr) drawSprite(r, assets, spr, 0, e.x, e.y, k, k, 0, col, e === list[0] ? 0.6 : 0.4);
        if (spr && e.object === FAKE && spr !== "alb1_F") fakeMark(draw, e.x, e.y, 1, e === list[0] ? 0.6 : 0.4); // §9.203
        if (!spr && FOG_OBJECTS.includes(e.object)) fogLook(draw, e.object, e.x, e.y, e === list[0] ? 0.7 : 0.45, 1, fogOf(e)); // §9.205, §9.206
        if (spr && e.object === "campo") cropThumb(e.x, e.y, 1, e === list[0] ? 0.6 : 0.4); // §9.195
        else { draw.setAlpha(0.6); draw.circleColour(e.x, e.y, 10 * px, col, col, false); }
      }
    }
    draw.setAlpha(1);
    draw.setColour(c.white);
  };

  const drawUI = () => {
    const W = view.cssW, H = view.cssH, L = layoutNow(), map = scene.map;
    r.setProjection(0, 0, W, H);
    draw.reset();
    // [§9.311] le impostazioni come una schermata a se' (la schermaglia):
    // sopra la mappa velata, senza la colonna, il riquadro e le scritte
    if (ed.settings) { drawSettings(W, H); draw.setAlpha(1); return; }
    // il titolo, e la mappa: nome (o "Nuova mappa") e misure
    draw.setHalign("center"); draw.setValign("middle");
    // ([§9.187, richiesta dell'autore] niente titolo "Editor di mappe": grande
    // e ovvio; resta la riga della mappa. Il font non ha "·" ne' "×")
    draw.setFont("overdue");
    glowText(draw, W / 2, 36, (map.name || ed.label || tr("New map")) + (dirty() ? " *" : "") + "  -  " + map.width + " x " + map.height
      + (ed.file && ed.file.name ? "  -  " + ed.file.name : "")); // §9.188: il file collegato
    // [§9.243] gli arcieri dentro torri e fortezze: un tondo per ognuno,
    // sopra l'edificio (in ogni strumento); [§9.244, richiesta dell'autore]
    // come i pulsanti della colonna: bianco a vetro, l'arciere nero piu'
    // piccolo; disegnati con l'interfaccia (a misura fissa sullo schermo),
    // sotto colonna e riquadri
    // ([§9.365] e quello delle torrette delle mura; col modo presidio, chiaro
    // su quella sotto il puntatore)
    const archer = (x, y, a) => {
      draw.setAlpha(0.69 * a);
      draw.circleColour(x, y, 15, c.white, c.white, false);
      draw.spriteExt("ico_arciere", 0, x, y, 0.27, 0.27, 0, c.black, 0.75 * a);
    };
    const overTurret = ([x, y]) => [(x - view.x) / view.scale, (y - 160 - view.y) / view.scale - 23];
    const mannedT = mannedNodes(map.cinte);
    for (const n of mannedT) {
      const [x, y] = overTurret(n);
      if (x > -40 && x < W + 40 && y > -40 && y < H + 40) archer(x, y, 1);
    }
    let ghost = null; // (§9.368: l'edificio sotto il puntatore, col prossimo arciere chiaro)
    if (ed.tool === "cinta" && ed.carch && input.inside && !hitTest(layoutNow(), input.x, input.y)) {
      const { e, n } = cManAt(...view.toRoom(input.x, input.y));
      if (e && (e.garrison || 0) < GARRISON_SETTINGS[e.object].garrison.length - 1) ghost = e;
      if (n && !mannedT.some((q) => q[0] === n[0] && q[1] === n[1])) archer(...overTurret(n), 0.5);
    }
    for (const e of map.instances) {
      if ((!e.garrison && e !== ghost) || !GARRISON_SETTINGS[e.object] || !scene.instOf(e)) continue;
      const b = scene.boundsOf(e);
      if (!b) continue;
      const has = e.garrison || 0, n = has + (e === ghost ? 1 : 0), R = 15, gap = 34, sx = ((b[0] + b[2]) / 2 - view.x) / view.scale, sy = (b[1] - view.y) / view.scale - R - 8;
      if (sx < -80 || sx > W + 80 || sy < -40 || sy > H + 40) continue;
      for (let k = 0; k < n; k++) {
        archer(sx + (k - (n - 1) / 2) * gap, sy, k < has ? 1 : 0.5);
      }
    }
    draw.setAlpha(1);
    // la colonna: un vetro chiaro, i pulsanti tondi; lo strumento scelto scuro
    const [cx1, cy1, cx2, cy2] = L.col;
    draw.setAlpha(0.35);
    draw.roundrectColourExt(cx1, cy1, cx2, cy2, 40 * L.k, 40 * L.k, c.white, c.white, false);
    for (const b of L.buttons) {
      if (b.hidden) continue; // §9.196: fuori dalla parte che si vede
      const on = b.kind === "tool" && (ed.tool === b.key || (b.key === "insert" && ed.tool === "cinta")), hov = ed.hover && ed.hover.key === b.key;
      const off = b.kind === "edit" && !editEnabled(b.key); // §9.195: niente da annullare, copiare, incollare
      draw.setAlpha(on ? 0.85 : off ? 0.4 : hov ? 0.99 : 0.69);
      draw.circleColour(b.x, b.y, b.r, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setAlpha(on ? 1 : off ? 0.3 : 0.75);
      drawIcon(draw, b.key, b.x, b.y, (b.r / 28) * 0.95, on ? c.white : c.black);
    }
    // fra gli strumenti, i comandi (§9.195) e le azioni, una lineetta
    for (const at of [TOOLS.length, TOOLS.length + EDITS.length]) {
      const last = L.buttons[at - 1], next = L.buttons[at], ym = (last.y + last.r + next.y - next.r) / 2;
      if (last.hidden && next.hidden) continue;
      if (L.up && (ym < L.up[1] + L.up[2] + 6 || ym > L.down[1] - L.down[2] - 6)) continue;
      draw.setAlpha(0.35);
      draw.lineWidthColour(cx1 + 16 * L.k, ym, cx2 - 16 * L.k, ym, 2, c.black, c.black);
    }
    // [§9.196] le frecce della colonna che scorre (spente in cima e in fondo)
    // [§9.203, richiesta dell'autore] le stesse della schermata della
    // schermaglia (menu.js arrow: ico_sk_freccia, il disegno dell'autore,
    // della stessa misura e con le stesse trasparenze), girate in su e in
    // giu', senza il cerchio intorno
    for (const [A, dir, can] of [[L.up, -1, L.scroll > 0], [L.down, 1, L.scroll < L.maxScroll]]) {
      if (!A) continue;
      const [ax, ay] = A, hov = ed.hover && ed.hover.kind === "colscroll" && ed.hover.dir === dir;
      draw.spriteExt("ico_sk_freccia", 0, ax, ay, COL_ARROW_SCALE, COL_ARROW_SCALE, dir * 90, c.white, !can ? 0.15 : hov ? 0.95 : 0.55);
    }
    draw.setAlpha(1);
    // il cerchio "Indietro" (come nelle schermate del menu, §9.158)
    const [bx, by, br] = L.back;
    draw.setAlpha(ed.hover && ed.hover.kind === "back" ? 0.99 : 0.69);
    draw.circleColour(bx, by, br, c.white, c.white, false);
    draw.setAlpha(1);
    draw.spriteExt("ico_indietro", 0, bx, by, 0.6, 0.6, 0, c.white, 1);
    // il riquadro dello strumento scelto
    drawPanel(L.panel);
    // [§9.206] sopra, le impostazioni della nebbia
    const FT = fogTarget();
    if (FT) {
      const FL = fogLayout(L.panel, FT.object);
      draw.setAlpha(0.69);
      draw.roundrectColourExt(FL.box[0], FL.box[1], FL.box[2], FL.box[3], 40, 40, c.white, c.white, false);
      draw.setValign("middle");
      for (const G of FL.groups) slGroup(G, tr(FOG_LABEL[G.key]), fogValue(FT.object, G.key, FT.values[G.key]), "fog:" + G.key, L.panel);
      draw.setAlpha(1); draw.setColour(c.white);
    }
    // [§9.255] lo stile del ponte scelto: tre tondi con la miniatura, quello
    // di adesso col bordo scuro
    const BT = !FT && bridgeTarget();
    if (BT) {
      const B = bridgeLayout(L.panel);
      draw.setAlpha(0.69);
      draw.roundrectColourExt(B.box[0], B.box[1], B.box[2], B.box[3], 40, 40, c.white, c.white, false);
      draw.setAlpha(0.75); draw.setColour(c.black); draw.setFont("GUI_1"); draw.setHalign("left"); draw.setValign("middle");
      draw.text(B.label[0], B.label[1], tr("Bridge style"));
      for (const q of B.opts) {
        const on = q.item === BT.item, hov = ed.palHover === "bstyle:" + q.item;
        if (on) { draw.setAlpha(0.9); draw.circleColour(q.x, q.y, q.r + 4, DARK, DARK, false); }
        draw.setAlpha(on || hov ? 0.95 : 0.6);
        draw.circleColour(q.x, q.y, q.r, c.white, c.white, false);
        draw.setAlpha(1);
        thumb({ object: q.item }, q.x, q.y, q.r * 1.7);
      }
      draw.setAlpha(1); draw.setColour(c.white);
      if (typeof ed.palHover === "string" && ed.palHover.startsWith("bstyle:") && !ed.open && !ed.confirm && !ed.dom) {
        const q = B.opts.find((o) => "bstyle:" + o.item === ed.palHover);
        if (q) tooltip(q.x - q.r, q.y - q.r - 30, tr(BRIDGE_STYLE_LABEL[q.item]));
      }
    }
    // [§9.220] il nome dell'icona della larghezza (sopra l'icona)
    if (ed.iconTip && !ed.open && !ed.confirm && !ed.dom) tooltip(ed.iconTip.x - 6, ed.iconTip.y - 40, tr(ed.iconTip.text));
    // [§9.222] e quello delle modalita' della simmetria e dei pulsanti della montagna
    if (!ed.open && !ed.confirm && !ed.dom && SYM_TOOLS.has(ed.tool) && ed.symHover) {
      const q = symLayout(L.panel).opts.find((o) => o.mode === ed.symHover);
      if (q) tooltip(q.x1, q.y1 - 26, tr(SYM_NAMES[q.mode]));
    }
    if (!ed.open && !ed.confirm && !ed.dom && ed.diceHover) { const D = diceLayout(L.panel); tooltip(D[0] - 60, D[1] - 26, tr(ed.dice ? "Random style: on" : "Random style: off")); } // §9.227
    if (!ed.open && !ed.confirm && !ed.dom && ed.tool === "mountain" && (ed.palHover === "seed" || ed.palHover === "auto")) {
      const R = mountainLayout(L.panel)[ed.palHover];
      tooltip(R[0], R[1] - 26, tr(ed.palHover === "seed" ? "New variant" : "Automatic base"));
    }
    if (!ed.open && !ed.confirm && !ed.dom && ed.tool === "cinta" && typeof ed.palHover === "string" && ed.palHover.startsWith("cmat:")) { // §9.346
      const k = ed.palHover.slice(5), q = cintaLayout(L.panel).mat[k];
      tooltip(q[0] - 20, q[1] - q[2] - 30, tr(k === "pietra" ? "Stone wall" : "Palisade"));
    }
    if (!ed.open && !ed.confirm && !ed.dom && ed.tool === "cinta" && ed.palHover === "cgate") { const G = cintaLayout(L.panel).gate; tooltip(G[0], G[1] - 26, tr("Gate") + " (Q)"); } // §9.343
    if (!ed.open && !ed.confirm && !ed.dom && ed.tool === "cinta" && ed.palHover === "carch") { const G = cintaLayout(L.panel).archer; tooltip(G[0] - 30, G[1] - 26, tr("Garrison") + " (A)"); } // §9.365
    if (!ed.open && !ed.confirm && !ed.dom && ed.tool === "mountain" && typeof ed.palHover === "string" && ed.palHover.startsWith("skin:")) { // §9.237
      const q = mountainLayout(L.panel).skins.find((o) => "skin:" + o.skin === ed.palHover);
      if (q) tooltip(q.x - q.r, q.y - q.r - 30, tr(SKIN_LABEL[q.skin]));
    }
    // [§9.216] sopra, le particelle dell'erba e la loro densita'
    if (ed.tool === "brush" && ed.brush.kind === "grass") {
      const ML = meadowLayout(L.panel, ed.meadowOpen);
      draw.setAlpha(0.69);
      draw.roundrectColourExt(ML.box[0], ML.box[1], ML.box[2], ML.box[3], 40, 40, c.white, c.white, false);
      draw.setValign("middle"); draw.setHalign("left"); draw.setFont("overdue");
      draw.setColour(c.black); draw.setAlpha(0.55);
      draw.text(ML.title[0], ML.title[1], tr(MEADOW_TITLE));
      // ([§9.318] la freccia delle schede delle opzioni, ico_sk_freccia come
      // nella tavolozza: giu' per chiudere, su per riaprire)
      { const k = (14 * 0.45 * 2.6) / 24;
        draw.spriteExt("ico_sk_freccia", 0, ML.arrow[0], ML.arrow[1], k, k, ML.open ? 90 : -90, c.white, ed.meadowHover ? 0.95 : 0.55); }
      // ([§9.218] al posto del nome, il ciuffo della particella; il nome col puntatore sopra)
      for (const G of ML.groups) {
        const v = ed.brush.mix[G.key];
        slGroup(G, "", String(v), "mix:" + G.key, L.panel); // §9.276: il mini slider
        drawTuft(G.key, G.icon[0], G.icon[1], !v);
      }
      draw.setAlpha(1); draw.setColour(c.white);
      const TG = ed.mixTip && ML.groups.find((G) => G.key === ed.mixTip);
      if (TG) tooltip(TG.tip[0] - 6, TG.tip[1] - 26, tr(MEADOW_LABEL[TG.key])); // (sopra l'icona)
    }
    // il suggerimento del pulsante sotto il puntatore, a destra della colonna
    if (ed.hover && ed.hover.kind !== "back" && ed.hover.kind !== "colscroll" && !ed.open && !ed.confirm && !ed.dom) tooltip(cx2 + 14, ed.hover.y, tr(LABEL[ed.hover.key]));
    if (ed.open) drawOpen(W, H);
    if (ed.confirm) drawConfirm(W, H);
    draw.setAlpha(1);
  };

  const drawPanel = (panel) => {
    const [x1, y1, x2, y2] = panel, map = scene.map;
    draw.setAlpha(0.69);
    draw.roundrectColourExt(x1, y1, x2, y2, 40, 40, c.white, c.white, false);
    draw.setColour(c.black);
    draw.setValign("middle");
    draw.setHalign("left");
    draw.setFont("GUI_1");
    draw.setAlpha(0.8);
    draw.text(x1 + 26, y1 + 30, tr(TITLE[ed.tool])); // §9.235
    // a destra: col puntatore sulla mappa le sue coordinate, poi lo stato
    // dello strumento ("Prossimamente" se non c'e' ancora)
    draw.setHalign("right");
    draw.setFont("overdue");
    draw.setAlpha(0.55);
    const [mx, my] = view.toRoom(input.x, input.y);
    const onMap = input.inside && !ed.open && !ed.confirm && !hitTest(layoutNow(), input.x, input.y)
      && mx >= 0 && my >= 0 && mx <= map.width && my <= map.height;
    const state = !READY.has(ed.tool) ? tr("Coming soon")
      : ed.tool === "brush" ? tr("Left: paint. Right: erase.")
      : ed.tool === "erase" ? tr("Left: erase. Shift + wheel: width.") // §9.194
      : ed.tool === "line" ? tr(ed.drawing ? (ed.drawing.kind === "river" && ed.drawing.pts.length >= 3 ? "Click: add a point; on the first one: a lake. Right click or Enter: finish. Esc: cancel." : "Click: add a point. Right click or Enter: finish. Esc: cancel.") // (§9.375)
        : ed.lsel ? "Drag the points. Double click: new point. Del: delete the line. Backspace: delete the point."
        : "Click: new line. Click on a line: select it.")
      : ed.tool === "cinta" ? tr(ed.cdraw ? (ed.cdraw.mat === "legno" ? CINTA_WOOD_HINTS.draw : "Click: next turret. Right click or Enter: finish. Esc: cancel.")
        : ed.cgate ? "Click on a stretch: place the gate there (or move it). Right click or Esc: done." // (§9.343)
        : ed.carch ? CINTA_ARCHER_HINT // (§9.365)
        : ed.cgsel ? "Del: delete the gate (the stretch goes back to a wall)."
        : ed.csel ? (isWoodChain(ed.csel) ? CINTA_WOOD_HINTS.sel : "Del: delete the wall. Q: gate. F: flip the face.") : ed.cinta.mat === "legno" ? CINTA_WOOD_HINTS.idle // (§9.346, §9.356)
        : "Click: new wall. Click on a wall: select it.") // §9.337
      : ed.tool === "mountain" ? tr(ed.mdraw ? MTN_HINTS[ed.mdraw.step] : ed.msel && ed.msel.peak != null ? MTN_HINTS.peak : ed.msel ? MTN_HINTS.sel : MTN_HINTS.idle, // §9.214, §9.215
                                   ed.msel && ed.msel.peak != null ? { n: ed.msel.peak + 1 } : undefined)
      : ed.tool === "select" ? (ed.mpick ? tr(MTN_PICK_HINT) : ed.sel.size ? tr("{n} selected", { n: ed.sel.size }) : "") // (§9.239)
      : ed.pick ? (pickedItem().side && pickedItem().styles[0].sprite // §9.203: la casa
        ? tr(HOME_HINT[pickedItem().side], { i: ed.style[ed.pick.cat][ed.pick.i] + 1, n: pickedItem().styles.length }) + "     "
        : pickedItem().side && pickedItem().styles.length > 1 ? tr(WALL_HINT[pickedItem().side]) + "     " // §9.194: le mura
        : pickedItem().side ? tr(SIDE_HINT[pickedItem().side]) + "     " // §9.193
        : pickedItem().styles.length > 1 ? tr("S: style {i}/{n}", { i: ed.style[ed.pick.cat][ed.pick.i] + 1, n: pickedItem().styles.length }) + "     " : "")
        + tr("Click: place. Right click: stop.") : tr("Choose an object");
    // (le coordinate solo se c'e' posto: i comandi della polilinea sono lunghi;
    // [§9.187] se non stanno accanto al titolo, rimpiccioliti)
    const right = (onMap && state.length < 48 ? `x ${Math.round(mx)}   y ${Math.round(my)}     ` : "") + state;
    draw.setFont("GUI_1");
    const room = x2 - x1 - 52 - draw.stringWidth(tr(TITLE[ed.tool])) - 30;
    draw.setFont("overdue");
    const wide = draw.stringWidth(right), k = wide > room ? room / wide : 1;
    if (k >= 0.8) { if (k < 1) draw.textTransformed(x2 - 26, y1 + 30, right, k); else draw.text(x2 - 26, y1 + 30, right); }
    else {
      // [§9.234] troppo lungo (i comandi della polilinea, le lingue lunghe):
      // su due righe, spezzato fra le parole piu' vicino alla meta', invece
      // di rimpicciolirlo fino a non leggersi (e, prima, a toccare il titolo)
      // (con le coordinate: loro sopra, il suggerimento sotto)
      const coords = right === state ? "" : right.slice(0, right.length - state.length).trim();
      const words = right.split(" ");
      let best = coords ? [coords, state, Math.max(draw.stringWidth(coords), draw.stringWidth(state))] : null;
      for (let n = 1; !coords && n < words.length; n++) {
        const a = words.slice(0, n).join(" "), b = words.slice(n).join(" "), m = Math.max(draw.stringWidth(a), draw.stringWidth(b));
        if (!best || m < best[2]) best = [a, b, m];
      }
      const k2 = best ? Math.min(0.8, room / best[2]) : room / wide;
      if (best) { draw.textTransformed(x2 - 26, y1 + 18, best[0], k2); draw.textTransformed(x2 - 26, y1 + 40, best[1], k2); }
      else draw.textTransformed(x2 - 26, y1 + 30, right, k2);
    }
    draw.setAlpha(0.3);
    draw.lineWidthColour(x1 + 20, y1 + 54, x2 - 20, y1 + 54, 2, c.black, c.black);
    if (SYM_TOOLS.has(ed.tool)) drawSymRow(panel); // §9.186
    if (ed.tool === "insert") { // [§9.227] il dado: scuro se acceso
      const D = diceLayout(panel), on = ed.dice;
      draw.setAlpha(on ? 0.85 : ed.diceHover ? 0.9 : 0.45);
      draw.roundrectColourExt(D[0], D[1], D[2], D[3], 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setAlpha(1);
      buttonIcon("seed", (D[0] + D[2]) / 2, (D[1] + D[3]) / 2, on ? c.white : DARK);
    }
    if (ed.tool === "insert") { drawPalette(panel); draw.setColour(c.white); return; }
    if (ed.tool === "brush") { drawBrushPanel(panel); draw.setColour(c.white); return; }
    if (ed.tool === "erase") { slGroup(brushLayout(panel).width, WIDTH_ICON, ed.erase.w + " px", "erase:w", panel); draw.setAlpha(1); draw.setColour(c.white); return; } // §9.194
    if (ed.tool === "line") { drawLinePanel(panel); draw.setColour(c.white); return; }
    if (ed.tool === "mountain") { drawMountainPanel(panel); draw.setColour(c.white); return; } // §9.214
    if (ed.tool === "cinta") { drawCintaPanel(panel); draw.setColour(c.white); return; } // §9.337
    draw.setHalign("left");
    draw.setValign("top");
    draw.setAlpha(0.8);
    draw.textExt(x1 + 26, y1 + 66, tr(ed.tool === "select" ? SELECT_HINTS : DESC[ed.tool]), 28, x2 - x1 - 52);
    draw.setAlpha(0.5);
    draw.setValign("bottom");
    draw.text(x1 + 26, y2 - 14, tr(HELP));
    draw.setColour(c.white);
  };

  // [§9.182] le schede di "Inserisci" (on: quella accesa; [§9.358] anche
  // con la scheda Mura, dal riquadro delle mura)
  const drawTabs = (tabs, on0, hovOf) => {
    draw.setFont("overdue");
    draw.setHalign("center");
    draw.setValign("middle");
    for (const q of tabs) {
      const on = q.k === on0, hov = hovOf(q);
      draw.setAlpha(on ? 0.85 : hov ? 0.9 : 0.45);
      draw.roundrectColourExt(q.x1, q.y1, q.x2, q.y2, 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setColour(on ? c.white : c.black);
      draw.setAlpha(on ? 1 : 0.8);
      // [§9.193] otto schede (§9.358: nove): la scritta rimpicciolita se non ci sta
      const label = tr(tabLabel(q.k)), lw = draw.stringWidth(label), room = q.x2 - q.x1 - 12;
      if (lw > room) draw.textTransformed((q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2 + 1, label, room / lw);
      else draw.text((q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2 + 1, label);
    }
  };
  // [§9.182] la tavolozza di "Inserisci": le schede e le caselle
  const drawPalette = (panel) => {
    const P = paletteNow(panel);
    draw.setFont("overdue");
    draw.setHalign("center");
    draw.setValign("middle");
    drawTabs(P.tabs, ed.cat, (q) => ed.palHover === q || (ed.palHover && ed.palHover.k === q.k && ed.palHover.i === undefined));
    if (catalog !== "ready") { draw.setColour(c.black); draw.setAlpha(0.6); draw.text((P.strip[0] + P.strip[2]) / 2, (P.strip[1] + P.strip[3]) / 2, t("loading")); return; }
    // [§9.195] l'interruttore rosso / blu (Unita', Edifici): la parte scelta piena
    if (P.side) {
      const [bx1, by1, bx2, by2] = P.side.box;
      draw.setAlpha(ed.palHover === "side" ? 0.95 : 0.75);
      draw.roundrectColourExt(bx1, by1, bx2, by2, 16, 16, c.white, c.white, false);
      for (const k of ["red", "blue"]) {
        const [sx, sy, sr] = P.side[k], on = ed.sideFilter === k, col = SIDE_COLOUR[k];
        draw.setAlpha(on ? 1 : 0.3);
        draw.circleColour(sx, sy, on ? sr : sr - 3, col, col, false);
      }
    }
    for (const q of P.cells) {
      const on = !!ed.pick && ed.pick.cat === ed.cat && ed.pick.i === q.i, hov = ed.palHover === q;
      draw.setAlpha(on ? 0.85 : hov ? 0.95 : 0.55);
      draw.roundrectColourExt(q.x1, q.y1, q.x2, q.y2, 18, 18, on ? DARK : c.white, on ? DARK : c.white, false);
      thumb(styleOfCell(ed.cat, q.i), (q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2, CELL - 10);
      // [§9.191] lo schieramento: il pallino del suo colore, in alto a sinistra
      const side = ITEMS[ed.cat][q.i].side;
      if (side) {
        const col = SIDE_COLOUR[side];
        draw.setAlpha(1);
        draw.circleColour(q.x1 + 13, q.y1 + 13, 8, c.white, c.white, false);
        draw.circleColour(q.x1 + 13, q.y1 + 13, 6, col, col, false);
      }
      // [§9.183] piu' stili: quale e quanti, in basso a destra
      const n = ITEMS[ed.cat][q.i].styles.length;
      if (n > 1) {
        draw.setHalign("right"); draw.setValign("bottom");
        draw.setColour(on ? c.white : c.black); draw.setAlpha(0.85);
        draw.textTransformed(q.x2 - 4, q.y2 - 1, (ed.style[ed.cat][q.i] + 1) + "/" + n, 0.55);
        draw.setHalign("center"); draw.setValign("middle");
      }
    }
    for (const [R, dir] of [[P.prev, -1], [P.next, 1]]) {
      if (!R) continue;
      const cx = (R[0] + R[2]) / 2, cy = (R[1] + R[3]) / 2, hov = ed.palHover === (dir < 0 ? "prev" : "next");
      draw.setAlpha(hov ? 0.95 : 0.6);
      // [§9.313, richiesta dell'autore] la freccia delle schede delle opzioni
      // (ico_sk_freccia, menu.js arrow: il disegno dell'autore), grande quanto
      // li', specchiata per quella a destra
      if (draw.a.sprites.ico_sk_freccia && draw.a.frame("ico_sk_freccia", 0)) {
        const k = (14 * 0.45 * 2.6) / 24;
        draw.spriteExt("ico_sk_freccia", 0, cx, cy, -dir * k, k, 0, c.white, hov ? 0.95 : 0.55);
      } else draw.triangleColour(cx - 7 * dir, cy - 12, cx + 7 * dir, cy, cx - 7 * dir, cy + 12, c.black, c.black, c.black, false);
    }
    draw.setAlpha(1);
  };

  // [§9.186] la riga della simmetria dello strumento: l'etichetta e le
  // quattro modalita' (la scelta scura)
  const drawSymRow = (panel) => {
    const S = symLayout(panel), cur = symMode();
    draw.setFont("overdue");
    draw.setValign("middle");
    draw.setHalign("left");
    draw.setColour(c.black); draw.setAlpha(0.8);
    labelIcon("sym", S.label[0], S.label[1]); // (§9.221: al posto della parola)
    draw.setHalign("center");
    for (const q of S.opts) {
      const on = q.mode === cur, hov = ed.symHover === q.mode;
      draw.setAlpha(on ? 0.85 : hov ? 0.9 : 0.45);
      draw.roundrectColourExt(q.x1, q.y1, q.x2, q.y2, 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setAlpha(on ? 1 : 0.8);
      symIcon(q.mode, (q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2, on ? c.white : DARK); // (§9.222: lo schema al posto del nome)
    }
    draw.setColour(c.black);
    draw.setAlpha(1);
  };

  // [§9.220, richiesta dell'autore: "al posto della parola larghezza metti
  // un'icona di due frecce in direzioni opposte"] la riga con le due punte;
  // la larghezza finale della polilinea: la stessa riga che finisce contro
  // una sbarretta (l'estremita' della linea)
  const WIDTH_ICON = { icon: "width" }, END_ICON = { icon: "end" };
  // [§9.221, richiesta dell'autore: "fai lo stesso per simmetria e altezza"]
  // l'altezza: una freccia in verticale con due punte (la cima: col picco
  // accanto); la simmetria: due triangoli specchiati ai lati di un asse
  // tratteggiato
  const HEIGHT_ICON = { icon: "height" }, PEAK_ICON = { icon: "peak" };
  // [§9.221] l'asperita': una linea frastagliata (il contorno strappato)
  const ROUGH_ICON = { icon: "rough" }, DENSITY_ICON = { icon: "density" }, DETAIL_ICON = { icon: "detail" };
  // [§9.222] i pulsanti della montagna: un dado ("Nuova variante") e il
  // contorno a tratti con una scintilla ("Base automatica"); ink: il colore
  const buttonIcon = (q, cx, cy, ink) => {
    if (q === "seed") {
      if (iconSprite("dice", cx, cy, 26, 26, ink)) return; // §9.228: il dado dell'autore
      draw.roundrectColourExt(cx - 11, cy - 11, cx + 11, cy + 11, 8, 8, ink, ink, true);
      for (const [dx, dy] of [[-5, -5], [0, 0], [5, 5]]) draw.circleColour(cx + dx, cy + dy, 2.4, ink, ink, false);
      return;
    }
    if (iconSprite("autobase", cx, cy, 44, 28, ink)) return; // §9.230: l'icona dell'autore
    const R = [[-16, 2], [-12, -7], [-3, -10], [6, -8], [13, -3], [14, 5], [7, 10], [-4, 9], [-12, 8]];
    for (let k = 0; k < R.length; k++) {
      const a = R[k], b = R[(k + 1) % R.length], mx2 = (a[0] + b[0]) / 2, my2 = (a[1] + b[1]) / 2;
      draw.lineWidthColour(cx + a[0] - 4, cy + a[1], cx + (a[0] + mx2) / 2 - 4, cy + (a[1] + my2) / 2, 2.5, ink, ink); // a tratti
    }
    const sx = cx + 15, sy = cy - 10; // la scintilla
    draw.lineWidthColour(sx - 5, sy, sx + 5, sy, 2, ink, ink); draw.lineWidthColour(sx, sy - 5, sx, sy + 5, 2, ink, ink);
  };
  // [§9.222] le modalita' della simmetria: la mappa (un riquadro), un
  // triangolo pieno e, dove va la gemella, il suo specchio vuoto, coll'asse
  const symIcon = (mode, cx, cy, ink) => {
    // ([§9.226] i simboli dell'autore, se ci sono)
    const name = "ico_ed_sym_" + mode, fr = assets.sprites[name] && assets.frame(name, 0);
    if (fr) { const k = 36 / Math.max(fr.s.width || 64, fr.s.height || 64); drawSprite(r, assets, name, 0, cx, cy, k, k, 0, ink, 0.95); return; } // (la tela intera: 36 px)
    draw.rectangleColour(cx - 22, cy - 12, cx + 22, cy + 12, ink, ink, ink, ink, true);
    const tri = (pts, full) => {
      if (full) { draw.triangleColour(cx + pts[0][0], cy + pts[0][1], cx + pts[1][0], cy + pts[1][1], cx + pts[2][0], cy + pts[2][1], ink, ink, ink, false); return; }
      for (let k = 0; k < 3; k++) { const a = pts[k], b = pts[(k + 1) % 3]; draw.lineWidthColour(cx + a[0], cy + a[1], cx + b[0], cy + b[1], 2, ink, ink); }
    };
    const T = [[-18, -4], [-8, -4], [-8, -11]]; // in alto a sinistra (staccato dagli assi)
    tri(T, true);
    const dash = (x1, y1, x2, y2) => { const n = 4; for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 0.5) / n; draw.lineWidthColour(cx + x1 + (x2 - x1) * t0, cy + y1 + (y2 - y1) * t0, cx + x1 + (x2 - x1) * t1, cy + y1 + (y2 - y1) * t1, 1.5, ink, ink); } };
    if (mode === "horizontal") { dash(0, -12, 0, 12); tri(T.map(([x, y]) => [-x, y]), false); }
    if (mode === "vertical") { dash(-22, 0, 22, 0); tri(T.map(([x, y]) => [x, -y]), false); }
    if (mode === "diagonal") { draw.circleColour(cx, cy, 2, ink, ink, false); tri(T.map(([x, y]) => [-x, -y]), false); }
  };
  const ROUGH_PTS = [[0, 4], [6, -5], [11, 3], [16, -8], [22, 2], [27, -3], [32, 7], [38, -6], [44, 3]];
  // [§9.225, richiesta dell'autore: "sostituire le icone che hai fatto tu con
  // icone un po' piu' professional"] le icone dell'autore (nuovi.json:
  // ico_ed_sym, _rough, _detail, _width, _height; bianche, tinte di scuro),
  // in un riquadro di w x h px col centro in (cx, cy); i disegni a linee di
  // prima restano se l'icona manca
  const ICON_SPRITE = { sym: "ico_ed_sym", rough: "ico_ed_rough", detail: "ico_ed_detail", width: "ico_ed_width", height: "ico_ed_height",
                        density: "ico_ed_density", dice: "ico_ed_dice", autobase: "ico_ed_autobase", gate: "ico_ed_gate", archer: "ico_ed_arciere", pietra: "ico_ed_muro", legno: "ico_ed_palizzata" }; // (§9.346: pietra e legno) // (§9.228: la densita' e il dado; §9.230: la base automatica)
  const iconSprite = (key, cx, cy, w, h, ink = DARK, alpha = 0.9) => { // (§9.346: alpha, per l'interruttore del materiale)
    const name = ICON_SPRITE[key], fr = name && assets.sprites[name] && assets.frame(name, 0);
    if (!fr) return false;
    const [, , fw, fh] = fr.f.trim, k = Math.min(w / fw, h / fh);
    drawSprite(r, assets, name, 0, cx, cy, k, k, 0, ink, alpha);
    return true;
  };
  const labelIcon = (icon, x, y) => {
    if (icon === "end") { // la larghezza finale: la freccia contro la sbarretta (l'estremita' della linea)
      if (iconSprite("width", x + 18, y, 36, 22)) { draw.setAlpha(0.85); draw.lineWidthColour(x + 41, y - 11, x + 41, y + 11, 3, DARK, DARK); return; }
    } else if (icon === "peak") { // la cima: la freccia in su e in giu' e il picco
      if (iconSprite("height", x + 9, y, 18, 32) && iconSprite("detail", x + 36, y + 2, 28, 24)) return;
    } else if (icon === "density" ? iconSprite(icon, x + 26, y, 54, 30) : iconSprite(icon, x + 23, y, 46, 30)) return; // (§9.228: la densita' e' larga; §9.231: 54, non tocca il suo "-")
    if (icon === "width" || icon === "end") { widthIcon(x, y, icon === "end"); return; }
    const ink = DARK;
    draw.setAlpha(0.85);
    if (icon === "height" || icon === "peak") {
      const cx = x + 10;
      draw.lineWidthColour(cx, y - 10, cx, y + 10, 3, ink, ink);
      draw.triangleColour(cx, y - 17, cx - 7, y - 7, cx + 7, y - 7, ink, ink, ink, false);
      draw.triangleColour(cx, y + 17, cx - 7, y + 7, cx + 7, y + 7, ink, ink, ink, false);
      if (icon === "peak") { // il picco: due falde e la base
        draw.lineWidthColour(x + 22, y + 15, x + 33, y - 13, 3, ink, ink);
        draw.lineWidthColour(x + 33, y - 13, x + 46, y + 15, 3, ink, ink);
        draw.lineWidthColour(x + 20, y + 15, x + 48, y + 15, 3, ink, ink);
      }
      return;
    }
    // [§9.222] la densita' del bosco: due alberelli con la freccia fra loro
    // (la distanza fra gli alberi); il dettaglio della montagna: un picco
    // con le sue linee dentro
    if (icon === "density") {
      const tree = (tx) => { draw.lineWidthColour(tx, y + 14, tx, y + 4, 3, ink, ink); draw.circleColour(tx, y - 4, 8, ink, ink, false); };
      tree(x + 6); tree(x + 52);
      draw.lineWidthColour(x + 22, y + 9, x + 36, y + 9, 2.5, ink, ink);
      draw.triangleColour(x + 17, y + 9, x + 24, y + 4, x + 24, y + 14, ink, ink, ink, false);
      draw.triangleColour(x + 41, y + 9, x + 34, y + 4, x + 34, y + 14, ink, ink, ink, false);
      return;
    }
    if (icon === "detail") {
      const P = [[x, y + 14], [x + 20, y - 15], [x + 46, y + 14]];
      draw.lineWidthColour(P[0][0], P[0][1], P[1][0], P[1][1], 3, ink, ink);
      draw.lineWidthColour(P[1][0], P[1][1], P[2][0], P[2][1], 3, ink, ink);
      draw.lineWidthColour(x - 2, y + 14, x + 48, y + 14, 3, ink, ink);
      for (const [a, b] of [[[x + 20, y - 15], [x + 14, y + 14]], [[x + 20, y - 15], [x + 27, y + 4]], [[x + 27, y + 4], [x + 36, y + 14]], [[x + 27, y + 4], [x + 25, y + 14]]]) draw.lineWidthColour(a[0], a[1], b[0], b[1], 2, ink, ink);
      return;
    }
    if (icon === "rough") {
      for (let k = 1; k < ROUGH_PTS.length; k++) draw.lineWidthColour(x + ROUGH_PTS[k - 1][0], y + ROUGH_PTS[k - 1][1], x + ROUGH_PTS[k][0], y + ROUGH_PTS[k][1], 3, ink, ink);
      return;
    }
    if (icon === "sym") {
      const ax = x + 23;
      for (let k = 0; k < 4; k++) draw.lineWidthColour(ax, y - 16 + k * 9, ax, y - 11 + k * 9, 2.5, ink, ink); // l'asse a tratti
      draw.triangleColour(x + 2, y + 10, x + 17, y + 10, x + 17, y - 12, ink, ink, ink, false); // pieno a sinistra
      draw.lineWidthColour(x + 44, y + 10, x + 29, y + 10, 2.5, ink, ink); // e il suo specchio, vuoto
      draw.lineWidthColour(x + 29, y + 10, x + 29, y - 12, 2.5, ink, ink);
      draw.lineWidthColour(x + 29, y - 12, x + 44, y + 10, 2.5, ink, ink);
    }
  };
  const widthIcon = (x, y, end = false) => {
    const ink = DARK, w = 44, x2 = x + w;
    draw.setAlpha(0.85);
    draw.lineWidthColour(x + 6, y, x2 - (end ? 12 : 6), y, 3, ink, ink);
    draw.triangleColour(x, y, x + 10, y - 7, x + 10, y + 7, ink, ink, ink, false);
    const tip = end ? x2 - 6 : x2;
    draw.triangleColour(tip, y, tip - 10, y - 7, tip - 10, y + 7, ink, ink, ink, false);
    if (end) draw.lineWidthColour(x2 - 1, y - 11, x2 - 1, y + 11, 3, ink, ink);
  };
  // le icone al posto delle parole nel riquadro dello strumento (il loro
  // nome nel suggerimento): larghezza, altezza, simmetria
  const widthGroups = (panel) => {
    const out = [];
    if (SYM_TOOLS.has(ed.tool)) out.push([{ label: symLayout(panel).label }, "Symmetry"]);
    if (ed.tool === "brush" || ed.tool === "erase") out.push([brushLayout(panel).width, "Width"]);
    if (ed.tool === "brush" && ed.brush.kind === "forest") out.push([brushLayout(panel).density, "Density"]); // §9.222
    if (ed.tool === "line") { const B = lineLayout(panel); out.push([B.width, "Width"], [B.end, "End width"]); }
    if (ed.tool === "mountain") {
      const B = mountainLayout(panel);
      out.push([B.width, "Width"], [B.height, ed.msel && ed.msel.peak != null ? "Peak height" : "Height"], [B.rough, "Roughness"], [B.detail, "Detail"]);
    }
    return out;
  };

  // [§9.234] un testo in `room` px: rimpicciolito se non ci sta
  const fitText = (x, y, text, room) => {
    const w = draw.stringWidth(text);
    if (w > room && room > 0) draw.textTransformed(x, y, text, room / w); else draw.text(x, y, text);
  };
  // un valore coi suoi "-" e "+" (§9.237: solo le particelle del bouquet)
  const pmGroup = (G, label, value, key, hover = ed.palHover) => { // (§9.206: hover, il "-" o "+" sotto il puntatore)
    draw.setFont("overdue");
    draw.setColour(c.black); draw.setAlpha(0.8);
    // ([§9.220] la larghezza: l'icona delle due frecce al posto della parola)
    if (label && label.icon) labelIcon(label.icon, G.label[0], G.label[1]);
    else { draw.setHalign("left"); fitText(G.label[0], G.label[1], label, G.minus[0] - G.minus[2] - 16 - G.label[0]); }
    // ([§9.234] nelle lingue coi valori lunghi, "Identique", rimpicciolito
    // fra il "-" e il "+")
    draw.setHalign("center"); fitText(G.value[0], G.value[1], value, G.plus[0] - G.plus[2] - G.minus[0] - G.minus[2] - 10);
    for (const [C, sign] of [[G.minus, "-"], [G.plus, "+"]]) {
      const hov = hover === key + sign;
      draw.setAlpha(hov ? 0.95 : 0.6);
      draw.circleColour(C[0], C[1], C[2], DARK, DARK, false);
      draw.setAlpha(1);
      draw.lineWidthColour(C[0] - 7, C[1], C[0] + 7, C[1], 3, c.white, c.white);
      if (sign === "+") draw.lineWidthColour(C[0], C[1] - 7, C[0], C[1] + 7, 3, c.white, c.white);
    }
  };

  // [§9.237] uno slider (pennello, gomma, polilinea, montagna, nebbia):
  // l'icona o l'etichetta, la guida coi passi, la parte fino al passo scelto
  // piena, la manopola (piu' grande col puntatore sopra o trascinata), il valore
  const slGroup = (G, label, value, id, panel) => {
    const q = sliders({ panel }).find((o) => o.id === id);
    draw.setFont("overdue");
    draw.setColour(c.black); draw.setAlpha(0.8);
    if (label && label.icon) labelIcon(label.icon, G.label[0], G.label[1]);
    else { draw.setHalign("left"); fitText(G.label[0], G.label[1], label, G.track[0] - 16 - G.label[0]); }
    draw.setHalign("center"); fitText(G.value[0], G.value[1], value, G.room);
    if (!q) return;
    // ([§9.263] senza i pallini dei passi: la guida e' continua)
    const [x0, x1, cy] = G.track, kx = sliderPos(G, q, q.cur());
    const hov = ed.slHover === id || (ed.slide && ed.slide.id === id);
    draw.setAlpha(0.25); draw.lineWidthColour(x0, cy, x1, cy, 6, DARK, DARK);
    draw.setAlpha(0.75); draw.lineWidthColour(x0, cy, kx, cy, 6, DARK, DARK);
    draw.setAlpha(hov ? 1 : 0.85);
    draw.circleColour(kx, cy, SLIDER_KNOB + (hov ? 2 : 0), DARK, DARK, false);
    draw.setAlpha(1);
    draw.circleColour(kx, cy, 3.5, c.white, c.white, false);
  };

  // [§9.187] il riquadro della polilinea: fiume, strada, sentiero; larghezza
  // e larghezza finale della linea scelta (o di quelle nuove)
  const drawLinePanel = (panel) => {
    const B = lineLayout(panel), sel = ed.lsel, kind = sel ? lineKind(sel.key, sel.e) : ed.line.kind;
    draw.setFont("overdue");
    draw.setHalign("center");
    draw.setValign("middle");
    for (const q of B.tabs) {
      const on = q.kind === kind, hov = ed.palHover === q;
      draw.setAlpha(on ? 0.85 : hov ? 0.9 : 0.45);
      draw.roundrectColourExt(q.x1, q.y1, q.x2, q.y2, 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setColour(on ? c.white : c.black);
      draw.setAlpha(on ? 1 : 0.8);
      draw.text((q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2 + 1, tr(LINE_LABEL[q.kind]));
    }
    const w = sel ? sel.e.width : lineW(kind), we = sel ? sel.e.widthEnd ?? sel.e.width : lineWE(kind);
    slGroup(B.width, WIDTH_ICON, w + " px", "line:w", panel);
    slGroup(B.end, END_ICON, we === w ? tr("Same") : we + " px", "line:e", panel);
    draw.setAlpha(1);
  };

  // [§9.337] il riquadro delle mura: le schede della parte e i comandi
  const drawCintaPanel = (panel) => {
    const B = cintaLayout(panel), side = ed.csel ? ed.csel.side : ed.cinta.side;
    drawTabs(B.tabs, WALLS_TAB, (q) => ed.palHover === "ctab:" + q.k); // (§9.358)
    draw.setFont("overdue");
    draw.setHalign("center");
    draw.setValign("middle");
    { // ([§9.341] l'interruttore dei pallini, come Inserisci: la parte scelta piena)
      const [bx1, by1, bx2, by2] = B.side.box;
      draw.setAlpha(ed.palHover === "cside" ? 0.95 : 0.75);
      draw.roundrectColourExt(bx1, by1, bx2, by2, 16, 16, c.white, c.white, false);
      for (const k of CINTA_SIDES) {
        const [sx, sy, sr] = B.side[k], on = side === k, col = SIDE_COLOUR[k];
        draw.setAlpha(on ? 1 : 0.3);
        draw.circleColour(sx, sy, on ? sr : sr - 3, col, col, false);
      }
    }
    { // ([§9.346] l'interruttore del materiale: il muro e la palizzata, come quello della parte)
      const [bx1, by1, bx2, by2] = B.mat.box, hov = typeof ed.palHover === "string" && ed.palHover.startsWith("cmat:");
      draw.setAlpha(hov ? 0.95 : 0.75);
      draw.roundrectColourExt(bx1, by1, bx2, by2, 16, 16, c.white, c.white, false);
      for (const k of CINTA_MATS) {
        const [sx, sy, sr] = B.mat[k], on = ed.cinta.mat === k;
        draw.setAlpha(on ? 1 : 0.3);
        if (!iconSprite(k, sx, sy, on ? 34 : 28, on ? 23 : 19, DARK, on ? 0.95 : 0.3)) draw.circleColour(sx, sy, on ? sr : sr - 3, DARK, DARK, false);
      }
      draw.setAlpha(1);
    }
    { // ([§9.343] il pulsante della porta; [§9.344] come il dado: scuro col modo porta acceso)
      const G = B.gate, on = ed.cgate, hov = ed.palHover === "cgate", ok = !ed.cdraw; // (§9.356: non per la palizzata; §9.360: ora si')
      draw.setAlpha(!ok ? 0.2 : on ? 0.85 : hov ? 0.9 : 0.45);
      draw.roundrectColourExt(G[0], G[1], G[2], G[3], 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setAlpha(ok ? 1 : 0.5);
      if (!iconSprite("gate", (G[0] + G[2]) / 2, (G[1] + G[3]) / 2, 28, 28, on ? c.white : DARK)) drawSprite(r, assets, "ico_gate", 0, (G[0] + G[2]) / 2, (G[1] + G[3]) / 2, 26 / 65, 26 / 65, 0, DARK, 1); // (l'icona bianca, tinta; [§9.344])
      draw.setAlpha(1);
    }
    { // ([§9.365] il pulsante del presidio, come la porta)
      const G = B.archer, on = ed.carch, hov = ed.palHover === "carch", ok = !ed.cdraw;
      draw.setAlpha(!ok ? 0.2 : on ? 0.85 : hov ? 0.9 : 0.45);
      draw.roundrectColourExt(G[0], G[1], G[2], G[3], 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setAlpha(1);
      draw.setAlpha(ok ? 1 : 0.5);
      iconSprite("archer", (G[0] + G[2]) / 2, (G[1] + G[3]) / 2, 24, 24, on ? c.white : DARK); // (bianca nell'atlas: ico_arciere e' nera, non si schiarisce)
      draw.setAlpha(1);
    }
    draw.setColour(c.black);
    draw.setHalign("left");
    draw.setValign("top");
    draw.setAlpha(0.75);
    draw.textExt(B.text[0], B.text[1], tr(CINTA_HINTS), 24, B.text[2]);
    draw.setAlpha(1);
  };

  // [§9.214] il riquadro della montagna: altezza, larghezza, asperita',
  // dettaglio (della montagna scelta, o delle nuove), "Nuova variante" e
  // "Base automatica" (solo con una montagna scelta; la seconda se ha una
  // base disegnata)
  const drawMountainPanel = (panel) => {
    const B = mountainLayout(panel), e = ed.msel && ed.msel.e;
    for (const k of MTN_KEYS) {
      const v = e ? e[k] ?? ed.mtn[k] : mtnVal(k);
      // ([§9.215] con una cima scelta, "Altezza" e' la sua: in % dell'altezza della montagna)
      const pk = e && ed.msel.peak != null && k === "height" ? ed.msel.peak : null;
      if (pk !== null) { slGroup(B[k], PEAK_ICON, Math.round((e.peaks ? e.peaks[pk] : 1) * 100) + "%", "mtn:peak", panel); continue; }
      slGroup(B[k], k === "width" ? WIDTH_ICON : k === "height" ? HEIGHT_ICON : k === "rough" ? ROUGH_ICON : DETAIL_ICON, k === "width" && e && e.base ? "—" : mtnValue(k, v), "mtn:" + k, panel);
    }
    draw.setFont("overdue");
    draw.setHalign("center");
    draw.setValign("middle");
    for (const [q, label, ok] of [["seed", "New variant", !!e || !ed.mdraw], ["auto", "Automatic base", !!(e && e.base)]]) { // (§9.334: "Nuova variante" anche senza scelta: l'anteprima)
      const R = B[q], hov = ed.palHover === q;
      draw.setAlpha(!ok ? 0.2 : hov ? 0.9 : 0.55);
      draw.roundrectColourExt(R[0], R[1], R[2], R[3], 30, 30, DARK, DARK, false);
      draw.setAlpha(ok ? 1 : 0.6);
      buttonIcon(q, (R[0] + R[2]) / 2, (R[1] + R[3]) / 2, c.white); // (§9.222: l'icona al posto del nome)
    }
    // [§9.237] le pelli: un tondo del loro colore, la scelta col bordo scuro
    const cur = e ? e.skin || "rock" : ed.mtn.skin;
    for (const q of B.skins) {
      const on = q.skin === cur, hov = ed.palHover === "skin:" + q.skin, col = SKIN_TINT[q.skin];
      if (on) { draw.setAlpha(0.9); draw.circleColour(q.x, q.y, q.r + 4, DARK, DARK, false); }
      draw.setAlpha(on || hov ? 1 : 0.6);
      draw.circleColour(q.x, q.y, q.r, col, col, false);
      // (un segno della pelle: la cresta, i due dossi, le onde)
      draw.setAlpha(0.85);
      const w0 = 2.5, ink = c.white;
      if (q.skin === "rock") { draw.lineWidthColour(q.x - 9, q.y + 5, q.x - 2, q.y - 6, w0, ink, ink); draw.lineWidthColour(q.x - 2, q.y - 6, q.x + 2, q.y - 1, w0, ink, ink); draw.lineWidthColour(q.x + 2, q.y - 1, q.x + 5, q.y - 4, w0, ink, ink); draw.lineWidthColour(q.x + 5, q.y - 4, q.x + 10, q.y + 5, w0, ink, ink); }
      else for (let k = 0; k < 8; k++) {
        const t0 = k / 8, t1 = (k + 1) / 8, X = (t) => q.x - 10 + 20 * t;
        const Y = (t) => q.y + 3 - (q.skin === "grass" ? 7 * Math.abs(dsin(t * Math.PI * 1.5)) : 4 * dsin(t * Math.PI * 2));
        draw.lineWidthColour(X(t0), Y(t0), X(t1), Y(t1), w0, ink, ink);
      }
    }
    draw.setColour(c.black);
    draw.setAlpha(1);
  };

  // [§9.185] il riquadro del pennello: le schede (bosco e texture), larghezza
  // e densita' (solo per il bosco) coi loro slider (§9.237)
  const drawBrushPanel = (panel) => {
    const B = brushLayout(panel), b = ed.brush;
    draw.setFont("overdue");
    draw.setHalign("center");
    draw.setValign("middle");
    for (const q of B.tabs) {
      const on = q.kind === b.kind, hov = ed.palHover === q;
      draw.setAlpha(on ? 0.85 : hov ? 0.9 : 0.45);
      draw.roundrectColourExt(q.x1, q.y1, q.x2, q.y2, 26, 26, on ? DARK : c.white, on ? DARK : c.white, false);
      draw.setColour(on ? c.white : c.black);
      draw.setAlpha(on ? 1 : 0.8);
      draw.text((q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2 + 1, tr(q.kind === "forest" ? "Forest" : q.kind === "grass" ? "Bouquet" : q.kind === "water" ? "Water" : BG_NAMES[q.kind])); // (§9.219: "Erba" era troppo simile a "Prato")
    }
    slGroup(B.width, WIDTH_ICON, b.w + " px", "brush:w", panel);
    if (b.kind === "forest") slGroup(B.density, DENSITY_ICON, (b.d + 1).toFixed(1) + " / " + BRUSH_SPACING.length, "brush:d", panel);
    if (MAP_BACKGROUNDS.includes(b.kind)) { // §9.311
      draw.setFont("GUI_1"); draw.setHalign("center"); draw.setValign("middle");
      if (b.kind === scene.map.background) {
        draw.setFont("overdue"); draw.setColour(c.black); draw.setAlpha(0.5);
        draw.text((B.fill[0] + B.fill[2]) / 2, (B.fill[1] + B.fill[3]) / 2, tr("It's the map background"));
      } else button(B.fill, tr("Fill the whole map"), ed.palHover === "fill");
    }
    draw.setAlpha(1);
  };

  // la miniatura di uno stile ({ object, sprite? }), dentro un quadrato di
  // lato `size` (centro cx, cy)
  const natura = (name) => (assets.sprites[naturaSprite(name)] ? naturaSprite(name) : null);
  const thumb = (st, cx, cy, size) => {
    const name = st.object, o = objects[name], spr = sideLook(objects, st) || st.sprite || (o && (o.sprite || (o.choices && o.choices[0]))); // §9.191
    const b = spr && tightBounds(assets, spr, 0, 0);
    if (b) {
      const s = Math.min(size / (b[2] - b[0]), size / (b[3] - b[1]), 1);
      const ox = cx - ((b[0] + b[2]) / 2) * s, oy = cy - ((b[1] + b[3]) / 2) * s;
      drawSprite(r, assets, spr, 0, ox, oy, s, s, 0, c.white, 1);
      if (name === "campo") cropThumb(ox, oy, s); // §9.195: le spighe, come nel gioco
      if (name === FAKE && spr !== "alb1_F") fakeMark(draw, ox, oy, s); // §9.203: la F
      return;
    }
    // [§9.203, richiesta dell'autore] le macchie (particelle, senza sprite):
    // la loro foto (tools/19_natura.mjs: la macchia nell'editor, sfumata), al
    // posto del disegno di prima, che resta se la foto mancasse
    // ([§9.205] la nebbia: le sue nuvole, lo sprite senza il prato sotto)
    if (FOG_OBJECTS.includes(name)) { fogLook(draw, name, cx, cy, 1.6, (size * 1.15) / FOG_SPAN[name]); return; }
    const photo = natura(name), pb = photo && tightBounds(assets, photo, 0, 0);
    if (pb) {
      const s = Math.min((size * 1.2) / (pb[2] - pb[0]), (size * 1.2) / (pb[3] - pb[1]));
      drawSprite(r, assets, photo, 0, cx - ((pb[0] + pb[2]) / 2) * s, cy - ((pb[1] + pb[3]) / 2) * s, s, s, 0, c.white, 1);
      return;
    }
    // un prato coi suoi colori
    const tint = DECOR_TINT[name] || [0x3c7a46];
    draw.setAlpha(0.7);
    draw.ellipseColour(cx - size / 2, cy - size / 3, cx + size / 2, cy + size / 3, 0x5f9a72, 0x5f9a72, false);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4, d = (k % 3 + 1) * size / 9, col = tint[k % tint.length];
      draw.setAlpha(0.95);
      draw.circleColour(cx + dcos(a) * d, cy + dsin(a) * d * 0.6, 3, col, col, false);
    }
  };

  // [§9.195] le file di spighe del campo in piccolo (effects.js cropRows: righe
  // ogni CROP px nel rombo largo 145 px, una spiga ogni ~11 px), senza caso
  const cropThumb = (ox, oy, s, alpha = 1) => {
    for (let dy = -84; dy <= 84; dy += 12) {
      const hw = 145 * (1 - Math.abs(dy) / 90) - 8;
      if (hw < 4) continue;
      for (let x = -hw; x < hw; x += 11) drawSprite(r, assets, "spiga", 0, ox + x * s, oy + dy * s, s * 0.85, s * 0.85, 0, 0x96e2ff, alpha); // (il giallo del grano, BGR)
    }
  };
  const tooltip = (x, y, str) => {
    draw.setFont("GUI_1");
    const w = draw.stringWidth(str) + 36;
    draw.setAlpha(0.92);
    draw.roundrectColourExt(x, y - 22, x + w, y + 22, 40, 40, c.white, c.white, false);
    draw.setColour(c.black);
    draw.setAlpha(0.8);
    draw.setHalign("left");
    draw.setValign("middle");
    draw.text(x + 18, y, str);
    draw.setColour(c.white);
  };

  const veil = (W, H) => { draw.setColour(c.black); draw.setAlpha(0.35); draw.rectangle(0, 0, W, H); };
  const button = (R, label, hov) => {
    draw.setAlpha(hov ? 0.99 : 0.69);
    draw.roundrectColourExt(R[0], R[1], R[2], R[3], R[3] - R[1], R[3] - R[1], c.white, c.white, false);
    draw.setColour(c.black);
    draw.setAlpha(0.75);
    draw.text((R[0] + R[2]) / 2, (R[1] + R[3]) / 2, label);
  };
  // "Apri mappa": un velo scuro; a sinistra le mappe salvate nel browser (col
  // cerchio per eliminarle), a destra le schermaglie come modelli, sotto
  // "Apri un file" (§9.184)
  const drawOpen = (W, H) => {
    const mine = ed.open.mine, O = openLayout(W, H, mine ? mine.length : 0, ed.open.scroll), hov = ed.open.hover;
    veil(W, H);
    draw.setHalign("center"); draw.setValign("middle");
    draw.setFont("gui_sblocco");
    glowText(draw, O.title[0], O.title[1], tr("Open map"));
    draw.setFont("GUI_1");
    glowText(draw, O.heads[0][0], O.heads[0][1], tr("Your maps"));
    glowText(draw, O.heads[1][0], O.heads[1][1], tr("Templates"));
    if (!mine || !mine.length) {
      draw.setFont("overdue");
      glowText(draw, O.heads[0][0], O.left[1] + 25, mine ? tr("No saved maps yet") : t("loading"));
      draw.setFont("GUI_1");
    }
    for (const q of O.mine) {
      const rec = mine[q.index], on = hov === q;
      button([q.x1, q.y1, q.x2, q.y2], rec.name || tr("New map"), on);
      const [dx, dy, dr] = q.del, dh = hov && hov.remove === q.index;
      draw.setAlpha(dh ? 0.9 : 0.35);
      draw.circleColour(dx, dy, dr, dh ? 0x3030c0 : DARK, dh ? 0x3030c0 : DARK, false);
      draw.setAlpha(1);
      draw.lineWidthColour(dx - 5, dy - 5, dx + 5, dy + 5, 2, c.white, c.white);
      draw.lineWidthColour(dx + 5, dy - 5, dx - 5, dy + 5, 2, c.white, c.white);
    }
    for (const q of O.rows) button([q.x1, q.y1, q.x2, q.y2], mapLabel(q.room), hov === q);
    button(O.file, tr("Open a file…"), hov === "file");
    draw.setColour(c.white);
  };
  const drawConfirm = (W, H) => {
    const B = ed.confirm.buttons, C = confirmLayout(W, H, B.length);
    veil(W, H);
    draw.setHalign("center"); draw.setValign("middle");
    draw.setFont("GUI_1");
    glowText(draw, C.text[0], C.text[1], tr(ed.confirm.text));
    B.forEach((b, k) => button(C.buttons[k], tr(b.label), ed.confirm.hover === k));
    draw.setColour(c.white);
  };

  let shown = false;
  // [§9.203, richiesta dell'autore] l'interfaccia di vetro, come nel gioco
  // (opzione "Glass interface", §7.14): sotto i pannelli bianchi la mappa
  // appena disegnata, sfocata (glass.js)
  const glassBg = glassBackdrop(r, canvas);
  const render = () => {
    if (!shown) { shown = true; requestAnimationFrame(() => { canvas.style.visibility = "visible"; }); }
    r.beginFrame(view, clear);
    drawMap();
    draw.setGlass(settings.glass ? glassBg() : null);
    drawUI();
    draw.setGlass(null);
    r.flush(); // (§9.197: il cursore e' quello del sistema, la freccina)
  };

  if (params.get("resume")) await busy(resume); // §9.188
  const loop = new Loop({ speed: 60, step, render });
  loop.fpsCap = settings.fpsCap;
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); loop.stop(); });
  canvas.addEventListener("webglcontextrestored", async () => { r.init(); await assets.reload(progress); loop.start(); });
  if (!params.has("nostart")) loop.start();
  // per le prove nel browser (game/test/browser/editor.mjs)
  window.__editor = { ready: true, ed, view, input, loop, get reads() { return input.reads || 0; }, // §9.199
                      layout: () => layoutNow(),
                      openLayout: () => openLayout(view.cssW, view.cssH, ed.open && ed.open.mine ? ed.open.mine.length : 0, ed.open ? ed.open.scroll : 0),
                      confirmLayout: () => confirmLayout(view.cssW, view.cssH, ed.confirm ? ed.confirm.buttons.length : 2),
                      settingsLayout: () => settingsLayout(view.cssW, view.cssH, !!(ed.settings && ed.settings.v.cover), !!(ed.settings && ed.settings.v.lock)), openSettings, // §9.311
                      palette: () => paletteNow(layoutNow().panel), items: (cat) => ITEMS[cat].map((q) => q.key), // (§9.358: le voci di una scheda)
                      cintaLayout: () => cintaLayout(layoutNow().panel),
                      get scene() { return scene; }, openTemplate, catalog: () => catalog, dirty, quickSave, openPanel, testMap, openSaved, // (§9.198: openSaved)
                      brushLayout: () => brushLayout(layoutNow().panel),
                      symLayout: () => symLayout(layoutNow().panel),
                      lineLayout: () => lineLayout(layoutNow().panel), advance(n) { for (let k = 0; k < n; k++) step(); }, render,
                      mountainLayout: () => mountainLayout(layoutNow().panel), // §9.214
                      diceLayout: () => diceLayout(layoutNow().panel), pickedItem, // §9.227
                      catalogKeys: () => CATALOG.map((k) => k.key), itemKey: (cat, i) => ITEMS[cat][i].key,
                      meadowLayout: () => meadowLayout(layoutNow().panel, ed.meadowOpen), // §9.216
                      // [§9.206] il riquadro della nebbia (null se non c'e')
                      fogLayout: () => { const F = fogTarget(); return F ? fogLayout(layoutNow().panel, F.object) : null; },
                      bridgeLayout: () => (bridgeTarget() ? bridgeLayout(layoutNow().panel) : null) }; // §9.255
}
