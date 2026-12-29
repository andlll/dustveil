// [§9.245, richiesta dell'autore] I ponti modulari: "i ponti sarebbe bello
// farli modulari in base alla larghezza del fiume [...] in modo che si
// aggiungano piu' moduli centrali (oltre alle due rampe perimetrali
// mandatorie) all'aumentare della larghezza del fiume".
//
// Un ponte e' una fila di pezzi (istanze della mappa): la rampa d'ingresso
// (s, in basso a sinistra: sale), n moduli centrali (c) e la rampa d'uscita
// (e, in alto a destra: scende). Come i ponti dipinti (§9.100) i pezzi sono
// cotti nel suolo sopra i fiumi (ground.js: chi ci passa sopra ci sta sopra)
// e ognuno crea la sua ringhiera di destra (rivers.js BRIDGE_RAILS: <pezzo>_bala,
// a fette, con la depth del suo piede colonna per colonna): ringhiera >
// personaggio > pezzo. La ringhiera di sinistra e' nel pezzo.
//
// Le collisioni: si cammina solo sulla parte centrale del piano (walk: il
// piano senza le fasce delle due ringhiere; li' l'acqua non c'e',
// rivers.js riverCells); il resto del disegno del pezzo (cells: le ringhiere,
// le facce di lato, gli archi) e' ostacolo (modCells, come l'acqua).
//
// I numeri dei pezzi: px dall'origine dello sprite, l'angolo davanti a
// sinistra del piano (B); L, T, R gli altri angoli (L dietro a sinistra, T
// dietro a destra, R davanti a destra: la ringhiera di dietro va da L a T,
// quella davanti da B a R). Gli angoli misurati a mano sui disegni (per la
// parte percorribile; [§9.248] gli attacchi fra i pezzi, joins, dalle linee
// nere e dalle ringhiere: tools/23_ponti.py); cells
// (la sagoma del disegno a celle di 8 px, per riga: [riga, da, a, ...]) da
// tools/23_ponti.py.
import { dhypot, datan2 } from "./dmath.js"; // §9.152
import { PAINTED_BRIDGES, BRIDGE_RAILS, ISO, riverJoin, riverGeometry, bridgeGeometry, riverCells, riverIn } from "./rivers.js";

const P = (L, T, R, cells, ends) => ({ L, T, R, B: [0, 0], cells, ends });
// [§9.250] lo stile 2 (pietra): gli angoli del piano presi al piede del
// muretto dietro e sulla cima di quello davanti, cioe' gia' sul bordo della
// parte percorribile (edge: da dove a dove della larghezza si cammina; per lo
// stile 1 gli angoli sono quelli del piano, ringhiere comprese: BACK, FRONT)
const STONE = [0.05, 0.95];
// [§9.252] lo stile 3 (legno a croci): gli angoli al piede delle due
// ringhiere; davanti ci si ferma un po' prima (la ringhiera e' alta e la
// sua base ha uno spessore)
const TRUSS = [0.06, 0.9];
export const MOD_STYLES = {
  m1: {
    item: "ponte_m1",
    joins: { sc: [136.8, -135.0], cc: [171.2, -100.2], ce: [174.4, -97.0] }, // §9.248
    s: { obj: "ponte_m1_s", ...P([-163, -96], [-32, -226], [131, -130],
      [[-32,-5,-3],[-31,-6,-4],[-30,-7,-3],[-29,-8,-3],[-28,-9,-1],[-27,-10,0],[-26,-11,2],[-25,-12,4],[-24,-13,6],[-23,-14,7],[-22,-15,9],[-21,-16,11],[-20,-17,13,16,18],[-19,-18,14,15,17],[-18,-19,17],[-17,-20,18],[-16,-22,18],[-15,-22,18],[-14,-21,17],[-13,-21,17],[-12,-21,17],[-11,-19,17],[-10,-17,18],[-9,-16,17],[-8,-14,15],[-7,-12,13],[-6,-10,11],[-5,-9,10],[-4,-7,7],[-3,-6,6],[-2,-4,4],[-1,-2,2],[0,-1,1]], "LB") },
    c: { obj: "ponte_m1_c", ...P([-163, -95], [-2, -197], [161, -102],
      [[-28,-1,1],[-27,-2,1],[-26,-4,-1],[-25,-6,-2,-1,1],[-24,-7,3],[-23,-9,-5,-4,4],[-22,-11,-8,-7,6],[-21,-12,-9,-8,8],[-20,-14,9],[-19,-16,-12,-11,11],[-18,-18,13],[-17,-19,-16,-15,14],[-16,-22,16,20,22],[-15,-22,-19,-18,18,19,22],[-14,-22,20],[-13,-22,22],[-12,-22,22],[-11,-22,22],[-10,-22,22],[-9,-22,22],[-8,-22,22],[-7,-22,22],[-6,-22,22],[-5,-21,21],[-4,-20,20],[-3,-18,18],[-2,-16,16],[-1,-15,15],[0,-13,13],[1,-11,11],[2,-9,10],[3,-8,8],[4,-6,6],[5,-4,5],[6,-3,3],[7,-1,1]], null) },
    e: { obj: "ponte_m1_e", ...P([-166, -95], [-31, -111], [135, -16],
      [[-18,-8,-4],[-17,-16,-4],[-16,-22,-7,-6,-3],[-15,-22,-14,-13,-12,-10,-8,-7,-3],[-14,-22,-19,-17,-16,-14,-2],[-13,-22,-1],[-12,-22,1],[-11,-22,3],[-10,-22,5],[-9,-22,7],[-8,-22,8],[-7,-22,10],[-6,-22,12,14,17],[-5,-21,17],[-4,-19,18],[-3,-18,18],[-2,-16,16],[-1,-14,15],[0,-13,13],[1,-11,11],[2,-9,10],[3,-8,8],[4,-6,6],[5,-4,5],[6,-2,3],[7,-1,2]], "TR") },
  },
  // [§9.247] il secondo angolo, 30 gradi piu' ripido (disegni da un foglio
  // diviso, §9.246): stessi pezzi, stesse regole
  m1b: {
    item: "ponte_m1",
    joins: { sc: [51.1, -160.7], cc: [61.6, -136.3], ce: [58.3, -134.3] }, // §9.248
    s: { obj: "ponte_m1b_s", ...P([-225, -30], [-175, -192], [34, -160],
      [[-28,-23,-22],[-27,-23,-22],[-26,-24,-22],[-25,-24,-22],[-24,-24,-16],[-23,-25,-10,5,7],[-22,-25,-3,5,7],[-21,-25,4,5,7],[-20,-25,7],[-19,-26,7],[-18,-26,7],[-17,-26,7],[-16,-27,7],[-15,-27,10],[-14,-27,9],[-13,-27,9],[-12,-28,8],[-11,-28,8],[-10,-28,7],[-9,-29,6],[-8,-29,6],[-7,-30,5],[-6,-29,5],[-5,-29,4],[-4,-28,3],[-3,-22,3],[-2,-16,2],[-1,-10,2],[0,-4,1]], "LB") },
    c: { obj: "ponte_m1b_c", ...P([-228, -33], [-173, -168], [44, -135],
      [[-25,-22,-20],[-24,-22,-20],[-23,-23,-21],[-22,-23,-21],[-21,-23,-15],[-20,-24,-8,7,8],[-19,-24,-2,6,8],[-18,-25,4,6,7],[-17,-25,8],[-16,-26,8],[-15,-26,8],[-14,-27,8],[-13,-27,8],[-12,-27,12],[-11,-28,11],[-10,-28,11],[-9,-29,10],[-8,-29,10],[-7,-30,10],[-6,-30,9],[-5,-30,9],[-4,-30,8],[-3,-30,8],[-2,-30,7],[-1,-30,7],[0,-30,6],[1,-30,6],[2,-30,5],[3,-28,5],[4,-22,4],[5,-16,3],[6,-10,2],[7,-4,0]], null) },
    e: { obj: "ponte_m1b_e", ...P([-226, -33], [-173, -80], [24, -48],
      [[-14,-23,-21],[-13,-24,-21],[-12,-25,-21],[-11,-26,-21],[-10,-27,-16],[-9,-28,-10,5,7],[-8,-30,-2,4,7],[-7,-29,8],[-6,-29,8],[-5,-29,7],[-4,-29,7],[-3,-29,7],[-2,-29,7],[-1,-29,6],[0,-29,6],[1,-29,6],[2,-29,5],[3,-27,5],[4,-20,5],[5,-14,3],[6,-8,2],[7,-2,1]], "TR") },
  },
  m1c: { // §9.249: terzo angolo (da sopra verso chi guarda, ripido)
    item: "ponte_m1",
    joins: { sc: [38.1, 53.8], cc: [57.4, 134.2], ce: [54.8, 135] }, // sc: §9.390
    s: { obj: "ponte_m1c_s", ...P([202, -27.5], [252, 21], [22, 55],
      [[-7,25,26],[-6,25,27],[-5,25,28],[-4,24,29],[-3,16,30],[-2,-4,-2,10,31],[-1,-4,-1,3,32],[0,-4,32],[1,-4,32],[2,-3,33],[3,-3,33],[4,-2,34],[5,-2,35],[6,-2,36],[7,-1,35],[8,0,34],[9,0,32],[10,0,28],[11,1,22],[12,1,16],[13,1,10],[14,2,4]], "LB") },
    c: { obj: "ponte_m1c_c", ...P([215, -31.5], [272.5, 98.5], [45, 133.5],
      [[-8,26,27],[-7,26,28],[-6,26,28],[-5,26,29],[-4,19,29],[-3,-3,-1,13,30],[-2,-3,0,6,30],[-1,-2,0,1,31],[0,-2,31],[1,-3,32],[2,-3,32],[3,-3,33],[4,-3,33],[5,-3,34],[6,-3,34],[7,-3,35],[8,-3,35],[9,-2,36],[10,0,36],[11,1,37],[12,1,37],[13,1,38],[14,2,38],[15,2,38],[16,2,39],[17,2,38],[18,3,37],[19,3,35],[20,3,31],[21,3,25],[22,4,18],[23,5,12],[24,5,7]], null) },
    e: { obj: "ponte_m1c_e", ...P([210, -31.5], [257.5, 128.5], [40, 161],
      [[-8,26,28],[-7,26,28],[-6,26,28],[-5,26,29],[-4,19,29],[-3,-2,0,12,29],[-2,-3,0,6,29],[-1,-3,30],[0,-3,32],[1,-2,32],[2,-2,32],[3,-2,32],[4,-2,33],[5,-2,33],[6,-2,33],[7,-3,33],[8,-2,33],[9,-1,34],[10,-1,34],[11,0,34],[12,0,34],[13,0,35],[14,0,35],[15,1,35],[16,2,32],[17,2,26],[18,3,20],[19,3,14],[20,4,7],[21,4,5]], "TR") },
  },
  m1d: { // §9.249: quarto angolo (in giu' a destra)
    item: "ponte_m1",
    joins: { sc: [146.5, 29.6], cc: [168.4, 98.4], ce: [151.8, 100.4] }, // sc: §9.390
    s: { obj: "ponte_m1d_s", ...P([162.8, -75], [296.5, -61.5], [128, 17.5],
      [[-13,20,23],[-12,20,30],[-11,20,22,24,37],[-10,20,26,27,29,31,38],[-9,18,33,36,38],[-8,16,38],[-7,14,38],[-6,12,38],[-5,11,38],[-4,9,40],[-3,7,41],[-2,5,40],[-1,-1,2,4,38],[0,-1,37],[1,-1,35],[2,-1,33],[3,0,32],[4,2,30],[5,4,28],[6,5,27],[7,6,25],[8,10,23],[9,12,21],[10,13,20],[11,13,18],[12,14,16]], "LB") },
    c: { obj: "ponte_m1d_c", ...P([152.5, -91], [315.8, 8], [152.5, 101.5],
      [[-15,18,20],[-14,18,21],[-13,19,23],[-12,18,19,20,25],[-11,17,26],[-10,15,22,24,28],[-9,13,30],[-8,12,26,27,31],[-7,10,33],[-6,8,30,31,35],[-5,7,36],[-4,5,33,34,38],[-3,-3,-1,3,40],[-2,-3,0,2,37,38,41],[-1,-2,41],[0,-3,41],[1,-3,41],[2,-3,41],[3,-3,41],[4,-3,43],[5,-3,44],[6,-3,43],[7,-3,41],[8,-3,40],[9,-2,38],[10,2,37],[11,5,35],[12,7,33],[13,9,32],[14,11,30],[15,12,28],[16,13,26],[17,14,25],[18,14,23],[19,16,21],[20,18,20]], null) },
    e: { obj: "ponte_m1d_e", ...P([166, -85.5], [291.5, 45.5], [133.8, 142],
      [[-15,20,22],[-14,20,22],[-13,20,23],[-12,20,24],[-11,19,25],[-10,17,26],[-9,15,27],[-8,13,28],[-7,12,29],[-6,10,30],[-5,8,31],[-4,6,32],[-3,-1,0,4,33],[-2,-1,1,3,34],[-1,-1,35],[0,-1,36],[1,-1,37],[2,-1,38],[3,-1,38],[4,-1,39],[5,-1,38],[6,-1,36],[7,-1,34],[8,-1,33],[9,2,31],[10,4,29],[11,6,28],[12,7,26],[13,7,24],[14,10,23],[15,11,21],[16,13,19],[17,14,18],[18,16,17]], "TR") },
  },
  m1e: { // §9.249: quinto angolo (quasi orizzontale, in giu')
    item: "ponte_m1",
    joins: { sc: [168, -20], cc: [230.7, 37.1], ce: [238.4, 39.4] },
    s: { obj: "ponte_m1e_s", ...P([50.5, -122], [225.5, -129.5], [170.5, -22],
      [[-20,27,29],[-19,21,29],[-18,15,26,28,29],[-17,9,20,22,23,26,30],[-16,6,14,16,18,19,30],[-15,6,8,11,30],[-14,6,30],[-13,6,29],[-12,5,29],[-11,5,29],[-10,4,29],[-9,4,29],[-8,3,28],[-7,3,28],[-6,2,27],[-5,2,27],[-4,1,26],[-3,1,26],[-2,0,26],[-1,0,25],[0,-2,25],[1,-2,24],[2,-2,24],[3,-2,23],[4,-1,23],[5,7,22],[6,16,22],[7,19,22],[8,19,20]], "LB") },
    c: { obj: "ponte_m1e_c", ...P([60, -110], [293.5, -71.5], [233.5, 41],
      [[-18,7,8],[-17,7,12],[-16,7,18],[-15,10,24],[-14,7,12,15,31],[-13,7,17,20,22,23,36],[-12,6,24,25,27,30,37],[-11,6,32,35,38],[-10,5,37],[-9,5,37],[-8,4,38],[-7,4,37],[-6,4,37],[-5,3,37],[-4,3,37],[-3,2,37],[-2,2,36],[-1,-1,36],[0,-1,35],[1,0,35],[2,0,34],[3,-1,34],[4,-1,34],[5,-1,33],[6,-1,33],[7,-1,32],[8,-1,32],[9,-1,31],[10,0,31],[11,13,31],[12,19,30],[13,22,30],[14,23,29],[15,28,29]], null) },
    e: { obj: "ponte_m1e_e", ...P([53, -106], [233, -25], [168, 107.5],
      [[-18,6,7],[-17,6,9],[-16,6,11],[-15,6,13],[-14,6,8,10,15],[-13,6,10,12,17],[-12,5,19],[-11,5,14,16,21],[-10,4,23],[-9,4,19,20,25],[-8,3,21,22,27],[-7,3,24,25,29],[-6,2,25,26,30],[-5,2,30],[-4,1,31],[-3,1,30],[-2,0,29],[-1,-2,29],[0,-2,28],[1,-2,28],[2,-2,27],[3,-2,27],[4,-2,26],[5,-2,26],[6,-1,25],[7,-1,25],[8,-1,25],[9,-1,24],[10,-1,24],[11,8,23],[12,10,23],[13,17,23]], "TR") },
  },
  m1f: { // §9.249: sesto angolo (quasi orizzontale, in su)
    item: "ponte_m1",
    joins: { sc: [180.3, -96.5], cc: [231.4, -34.2], ce: [234.3, -42.5] },
    s: { obj: "ponte_m1f_s", ...P([-57.5, -130.5], [120, -215.5], [172.5, -105.5],
      [[-31,14,16],[-30,12,16],[-29,10,16],[-28,8,12,14,16],[-27,6,10,12,16],[-26,4,16],[-25,2,6,8,17],[-24,0,4,6,17],[-23,-2,2,3,17],[-22,-4,0,2,18],[-21,-6,18],[-20,-8,-4,-3,19],[-19,-8,-6,-5,19],[-18,-8,20],[-17,-8,20],[-16,-8,21],[-15,-7,21],[-14,-7,24],[-13,-6,23],[-12,-6,23],[-11,-5,24],[-10,-5,24],[-9,-4,23],[-8,-4,23],[-7,-4,23],[-6,-3,23],[-5,-3,23],[-4,-2,23],[-3,-2,18,21,22],[-2,-1,13],[-1,-1,6],[0,0,1]], "LB") },
    c: { obj: "ponte_m1f_c", ...P([-59.5, -119.5], [173, -149.5], [225.5, -42],
      [[-23,19,22],[-22,13,22],[-21,7,22],[-20,0,14,15,17,20,22],[-19,-7,8,10,12,14,22],[-18,-8,2,5,23],[-17,-7,-2,0,23],[-16,-6,24],[-15,-8,24],[-14,-8,24],[-13,-8,25],[-12,-8,25],[-11,-8,26],[-10,-8,26],[-9,-8,27],[-8,-8,27],[-7,-7,28],[-6,-7,30],[-5,-6,30],[-4,-6,30],[-3,-5,30],[-2,-5,30],[-1,-5,30],[0,-4,30],[1,-4,30],[2,-3,30],[3,-3,30],[4,-2,30],[5,-2,26],[6,-1,15],[7,-1,10],[8,0,6],[9,2,3]], null) },
    e: { obj: "ponte_m1f_e", ...P([-58.5, -102.5], [119, -80], [166.5, 20],
      [[-18,-8,-7],[-17,-8,-3],[-16,-8,2],[-15,-8,-6,-4,9],[-14,-8,-4,-2,-1,2,14],[-13,-8,2,3,5,8,16],[-12,-8,10,14,16],[-11,-8,16],[-10,-8,16],[-9,-8,16],[-8,-8,17],[-7,-8,17],[-6,-8,18],[-5,-7,18],[-4,-7,19],[-3,-6,19],[-2,-6,20],[-1,-5,20],[0,-5,20],[1,-4,21],[2,-4,21],[3,-4,23],[4,-3,24],[5,-3,24],[6,-2,24],[7,-2,22],[8,-1,15],[9,-1,6],[10,1,2]], "TR") },
  },
  m2: { // §9.250: stile 2 (pietra), primo angolo (in su a destra)
    item: "ponte_m2", edge: STONE,
    joins: { sc: [71.6, -79.8], cc: [55.4, -29.4], ce: [55.1, -29.5] },
    s: { obj: "ponte_m2_s", ...P([-118, -68], [-41, -145], [74, -76],
      [[-21,-6,-5],[-20,-8,-4],[-19,-8,-4],[-18,-9,-3],[-17,-10,-2],[-16,-11,0],[-15,-12,2],[-14,-13,3],[-13,-14,5],[-12,-15,7],[-11,-16,8,10,12],[-10,-16,12],[-9,-16,12],[-8,-14,12],[-7,-12,12,13,14],[-6,-10,14],[-5,-9,13],[-4,-7,11],[-3,-5,9],[-2,-3,8],[-1,-1,6],[0,0,4],[1,1,3]], "LB") },
    c: { obj: "ponte_m2_c", ...P([-112, -65], [-59, -97], [55, -31],
      [[-15,-9,-7],[-14,-10,-7],[-13,-12,-7],[-12,-14,-6],[-11,-16,-4],[-10,-15,-2],[-9,-15,-1],[-8,-16,1],[-7,-16,3],[-6,-16,4],[-5,-16,6,8,10],[-4,-16,10],[-3,-14,10],[-2,-12,10],[-1,-10,10],[0,-9,11],[1,-7,10],[2,-5,9],[3,-4,7,8,9],[4,-2,5],[5,0,4],[6,1,3]], null) },
    e: { obj: "ponte_m2_e", ...P([-118, -69], [-29, -79], [85, -11],
      [[-13,-7,-4],[-12,-13,-3],[-11,-15,-3],[-10,-15,-2],[-9,-15,0],[-8,-15,1],[-7,-15,3],[-6,-15,4],[-5,-15,6],[-4,-13,8],[-3,-12,13],[-2,-10,14],[-1,-8,14],[0,-6,13],[1,-5,12],[2,-3,10],[3,-1,8],[4,1,6],[5,2,4]], "TR") },
  },
  m2b: { // §9.250: stile 2 (pietra), secondo angolo (in su, ripido)
    item: "ponte_m2", edge: STONE,
    joins: { sc: [30.3, -92.1], cc: [20.8, -41.7], ce: [18.9, -40.8] },
    s: { obj: "ponte_m2b_s", ...P([-173, -26], [-145, -120], [24, -93],
      [[-17,-19,-18],[-16,-20,-18],[-15,-20,-13],[-14,-21,-7,4,5],[-13,-21,-1,3,5],[-12,-21,5],[-11,-21,5],[-10,-22,5],[-9,-22,7],[-8,-22,6],[-7,-23,6],[-6,-23,5],[-5,-23,5],[-4,-23,4],[-3,-19,3],[-2,-13,3],[-1,-6,2],[0,0,2]], "LB") },
    c: { obj: "ponte_m2b_c", ...P([-173, -27], [-156, -70], [17, -42],
      [[-11,-21,-19],[-10,-21,-19],[-9,-22,-16],[-8,-22,-10],[-7,-23,-4,2,4],[-6,-23,4],[-5,-23,5],[-4,-23,4],[-3,-24,6],[-2,-24,5],[-1,-24,5],[0,-24,4],[1,-24,4],[2,-19,3],[3,-13,3],[4,-7,1],[5,-2,2]], null) },
    e: { obj: "ponte_m2b_e", ...P([-174, -28], [-146, -62], [22, -35],
      [[-10,-20,-18],[-9,-21,-18],[-8,-22,-15],[-7,-23,-9],[-6,-23,-3,2,5],[-5,-23,5],[-4,-23,6],[-3,-23,5],[-2,-24,5],[-1,-24,4],[0,-24,4],[1,-17,4],[2,-10,3],[3,-4,2],[4,1,2]], "TR") },
  },
  m2c: { // §9.250: stile 2 (pietra), terzo angolo (in giu', ripido)
    item: "ponte_m2", edge: STONE,
    joins: { sc: [22.2, 33.9], cc: [19.4, 42.7], ce: [19.3, 42.7] },
    s: { obj: "ponte_m2c_s", ...P([157, -25], [192, 8], [33, 31],
      [[-6,20,21],[-5,20,22],[-4,19,23],[-3,14,24],[-2,-3,-1,8,25],[-1,-3,0,2,25],[0,-4,26],[1,-3,26],[2,-3,27],[3,-2,26],[4,-2,25],[5,-1,22],[6,0,15],[7,0,8],[8,0,2]], "LB") },
    c: { obj: "ponte_m2c_c", ...P([168, -27], [187, 16], [15, 43],
      [[-6,21,22],[-5,21,23],[-4,20,23],[-3,14,24],[-2,-2,0,7,24],[-1,-2,0,2,25],[0,-3,25],[1,-3,26],[2,-3,26],[3,-2,27],[4,-2,26],[5,-2,25],[6,0,25],[7,0,21],[8,0,15],[9,0,9],[10,0,3]], null) },
    e: { obj: "ponte_m2c_e", ...P([173, -27], [193, 66], [25, 92],
      [[-6,21,22],[-5,21,23],[-4,19,23],[-3,13,24],[-2,-2,0,7,24],[-1,-2,1,2,25],[0,-3,25],[1,-3,25],[2,-3,25],[3,-3,26],[4,-2,26],[5,-2,26],[6,-2,26],[7,-1,27],[8,-1,25],[9,0,20],[10,0,13],[11,1,5]], "TR") },
  },
  m2d: { // §9.250: stile 2 (pietra), quarto angolo (in giu' a destra)
    item: "ponte_m2", edge: STONE,
    joins: { sc: [78.0, 17.0], cc: [55.1, 30.7], ce: [51.5, 32.9] },
    s: { obj: "ponte_m2d_s", ...P([109, -62], [190, -50], [82, 14],
      [[-11,13,16],[-10,13,21,22,23],[-9,13,24],[-8,12,24],[-7,11,24],[-6,9,24],[-5,7,24],[-4,5,24],[-3,4,24],[-2,2,23],[-1,-3,22],[0,-3,20],[1,-3,18],[2,-3,16],[3,-2,15],[4,0,13],[5,2,11],[6,4,9],[7,5,7],[8,6,7]], "LB") },
    c: { obj: "ponte_m2d_c", ...P([114, -66], [166, -34], [52, 31],
      [[-11,14,15],[-10,14,17],[-9,14,19],[-8,12,21],[-7,11,22],[-6,9,22],[-5,7,22],[-4,5,22],[-3,4,22],[-2,2,22],[-1,-3,0,1,22],[0,-3,22],[1,-3,20],[2,-3,18],[3,-3,16],[4,-3,15],[5,-3,13],[6,-3,0,1,11],[7,2,9],[8,3,8],[9,3,6],[10,4,5]], null) },
    e: { obj: "ponte_m2d_e", ...P([116, -69], [193, 10], [76, 77],
      [[-11,14,16],[-10,14,17],[-9,14,18],[-8,12,19],[-7,10,20],[-6,9,21],[-5,7,22],[-4,5,23],[-3,4,24],[-2,2,25],[-1,-3,25],[0,-3,26],[1,-4,25],[2,-4,23],[3,-4,21],[4,-4,19],[5,-4,18],[6,-1,16],[7,0,14],[8,2,12],[9,3,10],[10,5,9],[11,7,8]], "TR") },
  },
  m2e: { // §9.250: stile 2 (pietra), quinto angolo (quasi orizzontale, in giu'; §9.251)
    item: "ponte_m2", edge: STONE,
    joins: { sc: [110.2, -18.1], cc: [73.6, 11.0], ce: [72.1, 16.2] },
    s: { obj: "ponte_m2e_s", ...P([39, -83], [150, -103], [109, -17],
      [[-16,16,18],[-15,12,19],[-14,7,19],[-13,4,19],[-12,5,19],[-11,4,19],[-10,4,19],[-9,4,19],[-8,3,18],[-7,3,18],[-6,2,17],[-5,2,17],[-4,1,16],[-3,1,16],[-2,0,15],[-1,0,15],[0,-2,14],[1,-2,14],[2,-2,13],[3,0,13],[4,7,13],[5,11,13]], "LB") },
    c: { obj: "ponte_m2e_c", ...P([40, -86], [114, -73], [73, 12],
      [[-14,5,7],[-13,5,12],[-12,5,15],[-11,4,15],[-10,4,15],[-9,4,15],[-8,3,15],[-7,3,15],[-6,2,15],[-5,2,14],[-4,1,14],[-3,1,13],[-2,0,13],[-1,0,12],[0,-2,12],[1,-2,12],[2,-2,11],[3,-2,11],[4,-2,10],[5,-2,10],[6,-2,1,3,9],[7,-1,0,6,9],[8,6,9]], null) },
    e: { obj: "ponte_m2e_e", ...P([42, -92], [147, -40], [107, 46],
      [[-14,5,8],[-13,4,9],[-12,5,11],[-11,4,13],[-10,4,15],[-9,4,17],[-8,3,19],[-7,3,19],[-6,2,19],[-5,2,19],[-4,1,18],[-3,1,18],[-2,0,17],[-1,0,17],[0,-2,16],[1,-2,16],[2,-2,15],[3,-2,15],[4,-2,14],[5,-2,14],[6,-2,13],[7,4,13],[8,8,13]], "TR") },
  },
  m2f: { // §9.250: stile 2 (pietra), sesto angolo (quasi orizzontale, in su)
    item: "ponte_m2", edge: STONE,
    joins: { sc: [104.2, -52.2], cc: [72.6, -12.3], ce: [74.8, -7.6] },
    s: { obj: "ponte_m2f_s", ...P([-41, -89], [65, -136], [103, -49],
      [[-20,6,9],[-19,4,9],[-18,2,9],[-17,0,9],[-16,-2,9],[-15,-4,10],[-14,-6,10],[-13,-6,11],[-12,-6,11],[-11,-6,12],[-10,-5,12],[-9,-5,12],[-8,-4,13],[-7,-4,14],[-6,-3,15],[-5,-3,15],[-4,-2,15],[-3,-2,14],[-2,-1,14],[-1,-1,15],[0,0,15],[1,0,9],[2,0,4]], "LB") },
    c: { obj: "ponte_m2f_c", ...P([-39, -85], [36, -94], [72, -13],
      [[-15,0,5],[-14,-5,5],[-13,-6,5],[-12,-6,5],[-11,-6,5],[-10,-6,6],[-9,-6,6],[-8,-6,7],[-7,-6,7],[-6,-5,8],[-5,-5,8],[-4,-4,9],[-3,-4,9],[-2,-3,11],[-1,-3,11],[0,-2,11],[1,-2,10],[2,-2,10],[3,-1,10],[4,0,10],[5,0,4,8,11],[6,0,3],[7,1,3]], null) },
    e: { obj: "ponte_m2f_e", ...P([-39, -88], [66, -69], [103, 12],
      [[-15,-4,-3],[-14,-6,0],[-13,-6,5],[-12,-6,9],[-11,-6,9],[-10,-6,9],[-9,-6,9],[-8,-6,10],[-7,-5,10],[-6,-5,11],[-5,-4,11],[-4,-4,11],[-3,-3,12],[-2,-3,12],[-1,-2,13],[0,-2,13],[1,-1,15],[2,-1,15],[3,-1,16],[4,0,15],[5,0,10],[6,0,2]], "TR") },
  },
  m3: { // §9.252: stile 3 (legno a croci), primo angolo (in su a destra)
    item: "ponte_m3", edge: TRUSS,
    joins: { sc: [87.4, -100.1], cc: [91.4, -54.5], ce: [101.2, -48.7] }, // ce: §9.390
    s: { obj: "ponte_m3_s", ...P([-162, -95], [-74, -194], [91, -97],
      [[-30,-10,-9],[-29,-11,-9],[-28,-12,-9],[-27,-12,-9],[-26,-13,-9],[-25,-14,-9],[-24,-15,-7],[-23,-16,-6],[-22,-17,-4],[-21,-18,-2],[-20,-18,0],[-19,-19,1],[-18,-20,3],[-17,-21,5,10,12],[-16,-22,6,9,12],[-15,-22,12],[-14,-22,12],[-13,-22,12],[-12,-22,12],[-11,-19,11],[-10,-17,11],[-9,-15,13,14,15],[-8,-14,14],[-7,-12,12],[-6,-10,11],[-5,-8,9],[-4,-7,8],[-3,-5,5],[-2,-3,4],[-1,-1,2],[0,-1,1]], "LB") },
    c: { obj: "ponte_m3_c", ...P([-165, -95], [-71, -148], [95, -53],
      [[-24,-10,-9],[-23,-11,-8],[-22,-12,-9],[-21,-14,-9],[-20,-16,-9],[-19,-17,-8],[-18,-19,-6],[-17,-21,-4],[-16,-21,-3],[-15,-21,-1],[-14,-21,1],[-13,-21,2],[-12,-21,4],[-11,-21,6,10,13],[-10,-21,7,8,12],[-9,-21,12],[-8,-21,12],[-7,-21,13],[-6,-21,-19,-16,13],[-5,-14,13],[-4,-13,12],[-3,-11,12],[-2,-9,12],[-1,-7,12],[0,-6,11],[1,-4,9],[2,-2,7],[3,-1,6],[4,-1,4],[5,-1,2],[6,0,1]], null) },
    e: { obj: "ponte_m3_e", ...P([-169, -98], [-79, -96], [82, -2],
      [[-18,-22,-14],[-17,-22,-10],[-16,-22,-10],[-15,-22,-10],[-14,-22,-10],[-13,-22,-9],[-12,-23,-8],[-11,-21,-6],[-10,-20,-5],[-9,-21,-3],[-8,-22,-1],[-7,-22,-19,-18,0],[-6,-16,2],[-5,-14,10],[-4,-13,10],[-3,-11,11],[-2,-9,12],[-1,-7,11],[0,-6,10],[1,-4,7],[2,-2,6],[3,-1,4],[4,-1,3],[5,-1,1]], "TR") },
  },
  m3b: { // §9.252: stile 3 (legno a croci), secondo angolo (in su, ripido)
    item: "ponte_m3", edge: TRUSS,
    joins: { sc: [28.5, -116.3], cc: [30.5, -73.7], ce: [34.3, -80.5] }, // ce: §9.390
    s: { obj: "ponte_m3b_s", ...P([-223, -34], [-191, -154], [32, -118],
      [[-24,-24,-23],[-23,-25,-23],[-22,-25,-23],[-21,-25,-23],[-20,-25,-23,4,5],[-19,-26,-17,4,5],[-18,-26,-11,3,5],[-17,-26,-5,3,5],[-16,-26,1,3,5],[-15,-27,5],[-14,-27,5],[-13,-27,5],[-12,-27,5],[-11,-28,5,7,9],[-10,-28,8],[-9,-29,8],[-8,-29,7],[-7,-29,6],[-6,-29,6],[-5,-29,5],[-4,-26,4],[-3,-19,4],[-2,-12,3],[-1,-6,2],[0,0,1]], "LB") },
    c: { obj: "ponte_m3b_c", ...P([-213, -37], [-187, -111], [26, -76],
      [[-19,-24,-22],[-18,-24,-23],[-17,-25,-23],[-16,-25,-23],[-15,-25,-23],[-14,-26,-19,4,6],[-13,-26,-13,4,6],[-12,-27,-6,3,6],[-11,-27,-1,3,6],[-10,-28,6],[-9,-28,6],[-8,-28,6],[-7,-28,6],[-6,-28,6,8,10],[-5,-28,9],[-4,-28,9],[-3,-28,8],[-2,-28,8],[-1,-28,7],[0,-28,7],[1,-28,-26,-19,7],[2,-13,6],[3,-6,5],[4,0,4],[5,0,2],[6,0,1]], null) },
    e: { obj: "ponte_m3b_e", ...P([-213, -32], [-186, -52], [27, -17],
      [[-11,-25,-23],[-10,-27,-23],[-9,-29,-23],[-8,-28,-23],[-7,-28,-21,4,5],[-6,-28,-15,2,5],[-5,-28,-9,0,5],[-4,-28,-3,0,5],[-3,-28,7],[-2,-28,7],[-1,-28,6],[0,-28,6],[1,-28,-26,-22,6],[2,-15,6],[3,-9,6],[4,-2,4],[5,0,2],[6,0,2]], "TR") },
  },
  m3c: { // §9.252: stile 3 (legno a croci), terzo angolo (in giu', ripido)
    item: "ponte_m3", edge: TRUSS,
    joins: { sc: [19.5, 22.9], cc: [28.6, 73.9], ce: [37.8, 72.0] }, // sc, ce: §9.390
    s: { obj: "ponte_m3c_s", ...P([195, -32], [208, -11], [13, 20],
      [[-8,24,26],[-7,23,28],[-6,23,29],[-5,23,29],[-4,-5,-3,21,29],[-3,-5,-1,14,29],[-2,-5,0,7,30],[-1,-5,31],[0,-5,32],[1,-5,33],[2,-4,32],[3,-3,31],[4,-2,25,27,29],[5,-2,18],[6,-2,12],[7,-1,6],[8,-1,1],[9,-1,1]], "LB") },
    c: { obj: "ponte_m3c_c", ...P([210, -32], [230, 42], [18, 75],
      [[-9,25,26],[-8,25,27],[-7,25,27],[-6,25,28],[-5,25,28],[-4,-4,-2,21,29],[-3,-4,-1,14,29],[-2,-4,-1,7,29],[-1,-4,30],[0,-4,31],[1,-3,31],[2,-3,32],[3,-3,32],[4,-3,33],[5,-3,33],[6,-3,34],[7,-3,34],[8,-2,35],[9,-1,33],[10,-1,32],[11,-1,24,29,30],[12,0,18],[13,0,11],[14,0,5],[15,1,3]], null) },
    e: { obj: "ponte_m3c_e", ...P([200, -31], [225, 88], [27, 120],
      [[-9,25,26],[-8,24,26],[-7,24,26],[-6,24,26],[-5,25,27],[-4,-4,-2,21,27],[-3,-4,-2,14,27],[-2,-4,-2,8,27],[-1,-4,-1,1,28],[0,-4,30],[1,-4,30],[2,-4,30],[3,-4,30],[4,-3,31],[5,-3,31],[6,-4,31],[7,-4,31],[8,-3,31],[9,-3,31],[10,-3,30],[11,-1,27,28,29],[12,-1,22],[13,-1,15],[14,0,9],[15,0,4]], "TR") },
  },
  m3d: { // §9.253: stile 3 (legno a croci), quarto angolo (in giu' a destra)
    item: "ponte_m3", edge: TRUSS,
    joins: { sc: [83.2, 2.5], cc: [91.3, 54.8], ce: [93.1, 53.6] }, // sc: §9.390
    s: { obj: "ponte_m3d_s", ...P([161, -91], [248, -92], [81, 4],
      [[-17,21,33],[-16,21,33],[-15,21,33],[-14,21,22,23,33],[-13,21,33],[-12,20,33],[-11,18,32],[-10,16,35],[-9,14,37],[-8,13,35],[-7,11,34],[-6,9,32],[-5,0,30],[-4,0,28],[-3,0,27],[-2,0,25],[-1,0,23],[0,0,21],[1,2,20],[2,6,18],[3,7,16],[4,7,14],[5,10,13],[6,11,12]], "LB") },
    c: { obj: "ponte_m3d_c", ...P([163, -91], [258, -40], [90, 55],
      [[-18,21,22],[-17,21,23],[-16,21,24],[-15,21,26],[-14,21,28],[-13,21,30],[-12,20,31],[-11,18,33],[-10,16,34],[-9,14,34],[-8,13,34],[-7,11,34],[-6,9,34],[-5,0,2,7,34],[-4,0,4,5,36],[-3,0,38],[-2,0,37],[-1,0,35],[0,0,34],[1,0,33],[2,0,30],[3,0,29],[4,0,27],[5,0,25],[6,0,23],[7,2,22],[8,5,20],[9,8,18],[10,9,16],[11,10,15],[12,10,13],[13,12,13]], null) },
    e: { obj: "ponte_m3d_e", ...P([164, -93], [248, 9], [88, 99],
      [[-17,21,22],[-16,21,23],[-15,21,24],[-14,21,24],[-13,21,25],[-12,20,26],[-11,18,27],[-10,16,28],[-9,14,29],[-8,12,29],[-7,11,30],[-6,9,31],[-5,-1,1,7,32],[-4,0,2,5,32],[-3,0,3,4,32],[-2,0,33],[-1,0,34],[0,0,33],[1,0,31],[2,1,29],[3,2,27],[4,2,26],[5,0,24],[6,0,22],[7,3,20],[8,3,5,6,19],[9,7,17],[10,8,16],[11,8,14],[12,10,12]], "TR") },
  },
  m3e: { // §9.252: stile 3 (legno a croci), quinto angolo (quasi orizzontale, in giu')
    item: "ponte_m3", edge: TRUSS,
    joins: { sc: [118.3, -26.7], cc: [126.6, 21.4], ce: [127.3, 15.9] },
    s: { obj: "ponte_m3e_s", ...P([61, -131], [179, -158], [120, -28],
      [[-26,22,23],[-25,20,23],[-24,16,23],[-23,13,23],[-22,10,23],[-21,7,23],[-20,7,23],[-19,7,9,10,23],[-18,7,23],[-17,7,27],[-16,7,25],[-15,7,25],[-14,6,24],[-13,6,24],[-12,5,23],[-11,5,23],[-10,4,22],[-9,4,22],[-8,3,22],[-7,3,21],[-6,2,21],[-5,0,20],[-4,-1,20],[-3,-1,19],[-2,-1,19],[-1,-1,19],[0,-1,0,1,18],[1,9,11,12,16],[2,14,15]], "LB") },
    c: { obj: "ponte_m3e_c", ...P([61, -130], [184, -110], [126, 19],
      [[-22,7,10],[-21,8,15],[-20,7,21],[-19,7,9,10,24],[-18,7,14,15,24],[-17,7,22,23,24],[-16,7,24],[-15,7,24],[-14,6,24],[-13,6,24],[-12,5,26],[-11,5,28],[-10,4,27],[-9,4,26],[-8,3,26],[-7,3,25],[-6,2,25],[-5,0,24],[-4,-1,24],[-3,-1,23],[-2,-1,23],[-1,-1,22],[0,-1,22],[1,0,21],[2,0,21],[3,0,2,3,20],[4,0,20],[5,0,21],[6,0,19],[7,11,18],[8,13,17]], null) },
    e: { obj: "ponte_m3e_e", ...P([59, -124], [178, -56], [119, 72],
      [[-21,7,9],[-20,7,10],[-19,7,12],[-18,7,14],[-17,7,16],[-16,7,17],[-15,7,19],[-14,6,20],[-13,6,22],[-12,5,23],[-11,5,23],[-10,4,23],[-9,4,25],[-8,3,23],[-7,3,22],[-6,2,22],[-5,0,1,2,22],[-4,0,21],[-3,0,21],[-2,0,20],[-1,0,20],[0,0,19],[1,-1,19],[2,1,18],[3,3,18],[4,2,18],[5,0,17],[6,0,17],[7,4,6,8,17],[8,11,16],[9,13,15]], "TR") },
  },
  m3f: { // §9.252: stile 3 (legno a croci), sesto angolo (quasi orizzontale, in su)
    item: "ponte_m3", edge: TRUSS,
    joins: { sc: [118.6, -69.7], cc: [128.6, -17.7], ce: [130.0, -14.0] },
    s: { obj: "ponte_m3f_s", ...P([-60, -128], [59, -199], [118, -66],
      [[-30,6,8],[-29,5,8],[-28,3,8],[-27,2,8],[-26,0,8],[-25,-2,8],[-24,-3,8],[-23,-5,9],[-22,-7,9,10,12],[-21,-8,11],[-20,-8,11],[-19,-8,11],[-18,-8,12],[-17,-8,12],[-16,-8,12],[-15,-7,13],[-14,-7,13],[-13,-6,16],[-12,-6,16],[-11,-5,16],[-10,-5,16],[-9,-4,16],[-8,-4,16],[-7,-3,17],[-6,-3,17],[-5,-3,19],[-4,-2,17],[-3,-2,15],[-2,-1,11],[-1,-1,4],[0,0,1]], "LB") },
    c: { obj: "ponte_m3f_c", ...P([-60, -128], [70, -144], [129, -13],
      [[-24,8,9],[-23,3,9],[-22,-4,9],[-21,-8,9],[-20,-8,1,2,9],[-19,-8,-6,-5,9],[-18,-8,9],[-17,-8,10],[-16,-8,10],[-15,-8,13],[-14,-8,12],[-13,-8,12],[-12,-8,13],[-11,-8,13],[-10,-8,13],[-9,-5,14],[-8,-4,14],[-7,-4,16],[-6,-3,17],[-5,-3,17],[-4,-2,17],[-3,-2,17],[-2,-1,17],[-1,-1,18],[0,0,18],[1,0,21],[2,0,19],[3,0,18],[4,0,16],[5,0,7],[6,0,3],[7,0,1]], null) },
    e: { obj: "ponte_m3f_e", ...P([-59, -130], [61, -92], [118, 35],
      [[-21,-8,-4],[-20,-8,-1],[-19,-8,3],[-18,-8,6],[-17,-8,8],[-16,-8,8],[-15,-7,8],[-14,-7,9],[-13,-6,8],[-12,-7,8],[-11,-8,9],[-10,-5,9],[-9,-5,10],[-8,-4,10],[-7,-4,10],[-6,-3,11],[-5,-3,11],[-4,-2,12],[-3,-2,12],[-2,-1,13],[-1,-1,15],[0,0,15],[1,0,15],[2,1,16],[3,1,16],[4,1,15],[5,0,6],[6,0,2]], "TR") },
  },
};
// i pezzi di tutti gli stili: oggetto -> pezzo
export const MOD_PIECES = new Map();
for (const S of Object.values(MOD_STYLES)) for (const k of ["s", "c", "e"]) { S[k].edge = S.edge || null; MOD_PIECES.set(S[k].obj, S[k]); }
export const MOD_ITEMS = [...new Set(Object.values(MOD_STYLES).map((S) => S.item))]; // (§9.247: piu' angoli per casella)
// la ringhiera di destra di ogni pezzo (rivers.js BRIDGE_RAILS)
export const MOD_RAILS = Object.fromEntries([...MOD_PIECES.keys()].map((o) => [o, o + "_bala"]));
// tutti i ponti con la balaustra a parte, e tutti quelli cotti nel suolo sopra i fiumi
export const ALL_RAILS = { ...BRIDGE_RAILS, ...MOD_RAILS };
export const BAKED_BRIDGES = [...PAINTED_BRIDGES, ...MOD_PIECES.keys()];

// la parte percorribile: il piano fra le due ringhiere (da BACK a FRONT
// della larghezza, dalla ringhiera di dietro a quella davanti); alle due
// estremita' a terra (ends: il lato L-B della rampa d'ingresso, T-R di
// quella d'uscita) un po' oltre, perche' tocchi il terreno
const BACK = 0.12, FRONT = 0.82, REACH = 20, JOIN = 12;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const unit = (v) => { const l = dhypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
function walkLocal(p) {
  const w = sub(p.B, p.L), go = unit(sub(p.T, p.L)), [bk, fr] = p.edge || [BACK, FRONT];
  let a = add(p.L, w, bk), b = add(p.T, w, bk), c = add(p.T, w, fr), d = add(p.L, w, fr);
  // (e alle giunture coi pezzi accanto JOIN px oltre: i disegni a mano non
  // combaciano al pixel, e fra i due piani restava una fessura con un pezzo
  // della parete del pezzo dietro, che chiudeva il passaggio)
  const back = p.ends === "LB" ? REACH : JOIN, front = p.ends === "TR" ? REACH : JOIN;
  a = add(a, go, -back); d = add(d, go, -back);
  b = add(b, go, front); c = add(c, go, front);
  return [a, b, c, d];
}
for (const p of MOD_PIECES.values()) p.walk = walkLocal(p);

const at = (i, q) => q.map(([x, y]) => [i.x + x, i.y + y]);
export const modWalk = (i) => at(i, MOD_PIECES.get(i.object).walk);
// le celle (8 px) della sagoma del pezzo i, nel mondo: f(x, y) col centro di ognuna
export function modShape(i, f) {
  for (const [ky, ...runs] of MOD_PIECES.get(i.object).cells) {
    for (let r = 0; r < runs.length; r += 2) for (let kx = runs[r]; kx < runs[r + 1]; kx++) f(i.x + (kx + 0.5) * 8, i.y + (ky + 0.5) * 8);
  }
}
export function modPieces(w) {
  const out = [];
  for (const o of MOD_PIECES.keys()) for (const i of w.all(o)) out.push(i);
  return out;
}

function inside(px, py, q) {
  let ins = false;
  for (let a = 0, b = q.length - 1; a < q.length; b = a++) {
    const [xa, ya] = q[a], [xb, yb] = q[b];
    if ((ya > py) !== (yb > py) && px < ((xb - xa) * (py - ya)) / (yb - ya) + xa) ins = !ins;
  }
  return ins;
}
// le celle (C px) dentro il poligono q: f(indice)
function cells(q, C, gw, gh, f) {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  for (let cy = Math.max(0, Math.floor(Math.min(...ys) / C)); cy <= Math.min(gh - 1, Math.floor(Math.max(...ys) / C)); cy++) {
    for (let cx = Math.max(0, Math.floor(Math.min(...xs) / C)); cx <= Math.min(gw - 1, Math.floor(Math.max(...xs) / C)); cx++) {
      if (inside((cx + 0.5) * C, (cy + 0.5) * C, q)) f(cy * gw + cx);
    }
  }
}
// rivers.js riverCells (w.clearWalk): niente acqua dove si cammina sui pezzi
export function clearWalk(w, grid, C, gw, gh) {
  for (const i of modPieces(w)) cells(modWalk(i), C, gw, gh, (k) => { grid[k] = 0; });
}
// [§9.377] le celle di lato C dove si cammina sui ponti modulari
export function deckCells(w, C, gw, gh, f) {
  for (const i of modPieces(w)) cells(modWalk(i), C, gw, gh, f);
}
// L'ostacolo dei ponti modulari: le celle (8 px, come l'acqua) del disegno
// dei pezzi (la sagoma, non l'involucro convesso: quello sporgeva oltre le
// estremita' a terra e chiudeva le rampe) fuori dalla parte percorribile (di
// tutti i pezzi: dove un pezzo copre l'altro si cammina). Una volta, poi da
// w._modCells; null senza ponti.
export const MOD_CELL = 8;
export function modCells(w) {
  if (w._modCells !== undefined) return w._modCells;
  const list = modPieces(w);
  if (!list.length) return (w._modCells = null);
  const C = MOD_CELL, gw = Math.ceil(w.roomW / C), gh = Math.ceil(w.roomH / C), grid = new Uint8Array(gw * gh);
  for (const i of list) {
    modShape(i, (x, y) => {
      const cx = Math.floor(x / C), cy = Math.floor(y / C);
      if (cx >= 0 && cy >= 0 && cx < gw && cy < gh) grid[cy * gw + cx] = 1;
    });
  }
  for (const i of list) cells(modWalk(i), C, gw, gh, (k) => { grid[k] = 0; });
  return (w._modCells = { C, gw, gh, grid });
}

// ---------------------------------------------------------- l'editor

// [§9.245] Il ponte sul fiume dove si clicca: lungo la direzione del ponte
// (quella dei moduli), dal punto (x, y) avanti e indietro finche' c'e'
// acqua (wet(x, y), su tre righe parallele lungo la larghezza), poi la
// rampa d'ingresso con il piede a terra MARGIN px prima dell'acqua, quanti
// moduli servono perche' il piede della rampa d'uscita cada MARGIN px dopo,
// il tutto centrato sull'acqua. Senza acqua: un modulo, centrato sul punto.
// Restituisce le voci dei pezzi, da dietro in avanti (l'ordine in cui si
// disegnano nel suolo).
const MARGIN = 30, MAX_MODULES = 30, STEP = 6, SPAN = 2400; // (§9.250: i moduli di pietra sono corti)
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export function modLayout(style, x, y, wet) {
  const S = MOD_STYLES[style], s = S.s, c = S.c, e = S.e;
  // [§9.248, segnalazione dell'autore: "ci sono dei gap tra un modulo e
  // l'altro"] di quanto si sposta l'origine da un pezzo al seguente: non dai
  // punti di mezzo dei bordi del piano (gli angoli presi a mano: le ringhiere
  // facevano uno scalino), ma da tools/23_ponti.py, coi due vincoli insieme:
  // il bordo d'attacco del piano (L-B, la linea nera) sul bordo d'uscita (T-R)
  // del pezzo prima, la ringhiera di destra sulla stessa retta di quella del
  // pezzo prima (le ringhiere sono piu' lunghe del piano: si sovrappongono);
  // [§9.390] dove rampa e modulo si piegano l'uno sull'altro, le teste delle
  // due ringhiere una sull'altra
  const jSC = S.joins.sc, jCC = S.joins.cc, jCE = S.joins.ce;
  const sLow = mid(s.L, s.B), eLow = mid(e.T, e.R);
  const tv = unit(jCC), wv = sub(c.B, c.L);
  // da piede a piede, con n moduli
  const span = (n) => { const v = add(add(add(jSC, jCC, n - 1), jCE), sub(eLow, sLow)); return v[0] * tv[0] + v[1] * tv[1]; };
  const wetAt = (t) => [-0.25, 0, 0.25].some((f) => wet(x + t * tv[0] + f * wv[0], y + t * tv[1] + f * wv[1]));
  // l'acqua piu' vicina al punto, poi fin dove arriva (buchi di un passo si saltano)
  let t0 = null;
  for (let d = 0; d <= SPAN && t0 === null; d += STEP) { if (wetAt(d)) t0 = d; else if (wetAt(-d)) t0 = -d; }
  // i pezzi con n moduli e il piede della rampa d'ingresso a `start`
  const place = (n, start) => {
    const foot = [x + start * tv[0], y + start * tv[1]], os = sub(foot, sLow), cs = [];
    let o = add(os, jSC);
    for (let k = 0; k < n; k++) { cs.push(o); o = add(o, jCC); }
    return { os, cs, oe: add(cs[cs.length - 1], jCE) };
  };
  // i bordi a terra delle due rampe (L-B dell'ingresso, T-R dell'uscita),
  // un po' fuori: asciutti?
  const dry = (L) => {
    const edge = (o, a, b, out) => [0, 0.25, 0.5, 0.75, 1].every((f) => {
      const p = add(add(o, add(a, sub(b, a), f)), tv, out);
      return !wet(p[0], p[1]);
    });
    return edge(L.os, s.L, s.B, -12) && edge(L.oe, e.T, e.R, 12);
  };
  let n = 1, start, cross = Infinity;
  if (t0 === null) start = -span(1) / 2;
  else {
    let ta = t0, tb = t0;
    while (ta - STEP > -SPAN && (wetAt(ta - STEP) || wetAt(ta - 2 * STEP))) ta -= STEP;
    while (tb + STEP < SPAN && (wetAt(tb + STEP) || wetAt(tb + 2 * STEP))) tb += STEP;
    const need = tb - ta + 2 * MARGIN;
    cross = (tb - ta) * dhypot(tv[0], tv[1] / ISO); // (§9.247: sul terreno, per confrontare gli angoli)
    while (n < MAX_MODULES && span(n) < need) n++;
    start = (ta + tb) / 2 - span(n) / 2;
    // (le rampe sono storte rispetto alla riva: finche' un'estremita' e'
    // nell'acqua, un modulo in piu')
    while (n < MAX_MODULES && !dry(place(n, start))) { n++; start = (ta + tb) / 2 - span(n) / 2; }
  }
  const { os, cs, oe } = place(n, start), out = [];
  const entry = (obj, p) => ({ object: obj, x: Math.round(p[0]), y: Math.round(p[1]), scale_x: 1, scale_y: 1, rotation: 0 });
  // ([§9.249] da dietro in avanti: se il ponte sale sullo schermo
  // l'uscita e' dietro, se scende e' davanti; nei disegni la parete di testa
  // che si vede e' quella dalla parte di chi guarda, e il pezzo accanto la copre)
  const seq = [entry(s.obj, os), ...cs.map((p) => entry(c.obj, p)), entry(e.obj, oe)];
  out.push(...(jCC[1] < 0 ? seq.reverse() : seq));
  out.cross = cross; out.n = n;
  return out;
}

// [§9.247] La casella `item` (piu' angoli dello stesso stile): l'angolo che
// passa il fiume nel tratto d'acqua piu' corto (misurato sul terreno),
// cioe' il piu' di traverso alla corrente; a pari tratto, meno moduli
export function modLayoutBest(item, x, y, wet) {
  let best = null;
  for (const [k, S] of Object.entries(MOD_STYLES)) {
    if (S.item !== item) continue;
    const L = modLayout(k, x, y, wet);
    if (!best || L.cross < best.cross - 1 || (Math.abs(L.cross - best.cross) <= 1 && L.n < best.n)) best = L;
  }
  return best || [];
}

// [§9.253, richiesta dell'autore: "sostituire in tutti i livelli [...] coi
// ponti nuovi modulari"] Nei livelli (le mappe di Tiled: un punto pontem1,
// pontem2, pontem3 sul fiume, tools/12) c'e' la casella del ponte
// (ponte_m1...): all'apertura della room diventa rampa, moduli e rampa come
// al clic nell'editor (modLayoutBest, sull'acqua dei fiumi della room senza
// ponti). room: quella del gioco (istanze [oggetto, x, y, ...]); la cambia.
export function expandModItems(room) {
  if (!room.instances.some((e) => MOD_ITEMS.includes(e[0]))) return room;
  const R = [room.width, room.height];
  const w = { roomW: room.width, roomH: room.height, all: () => [], bridges: (room.bridges || []).map(bridgeGeometry),
              rivers: riverJoin(room.rivers || [], (rv) => riverGeometry({ ...rv, room: R })) };
  const rc = riverCells(w);
  const wet = (px, py) => !!rc && riverIn(rc, px - 2, py - 2, px + 2, py + 2);
  room.instances = room.instances.flatMap((e) => !MOD_ITEMS.includes(e[0]) ? [e]
    : modLayoutBest(e[0], e[1], e[2], wet).map((p) => [p.object, p.x, p.y, 1, 1, 0, 4294967295]));
  if (Array.isArray(room.objects)) room.objects = [...new Set(room.instances.map((e) => e[0]))].sort();
  return room;
}


// [§9.390, segnalazione dell'autore: "il ponte stesso ha la salita di
// sinistra disallineata"] Sette attacchi fra rampa e modulo erano spostati di
// 4-12 px lungo la giuntura (la ringhiera di un pezzo sporgeva oltre quella
// dell'altro): corretti nei joins. Le mappe salvate prima hanno le rampe alla
// distanza vecchia: all'apertura (validateMap) una rampa esattamente a quella
// distanza da un modulo va alla distanza giusta; il resto non si tocca.
const OLD_JOINS = {
  m1c: { sc: [34.2, 54.4] }, m1d: { sc: [137.5, 34.1] }, m3: { ce: [92.5, -53.9] }, m3b: { ce: [28.8, -81.4] },
  m3c: { sc: [8.0, 24.3], ce: [33.9, 72.6] }, m3d: { sc: [72.8, 8.5] },
};
export function alignRamps(list) {
  let n = 0;
  for (const [st, old] of Object.entries(OLD_JOINS)) {
    const S = MOD_STYLES[st], cs = list.filter((e) => e.object === S.c.obj);
    if (!cs.length) continue;
    for (const q of Object.keys(old)) {
      const entry = q === "sc", k = entry ? -1 : 1, o = old[q], j = S.joins[q]; // (l'ingresso sta prima del modulo, l'uscita dopo)
      for (const e of list) {
        if (e.object !== (entry ? S.s : S.e).obj) continue;
        const c = cs.find((m) => Math.abs((e.x - m.x) * k - o[0]) <= 1 && Math.abs((e.y - m.y) * k - o[1]) <= 1);
        if (!c) continue;
        e.x = Math.round(c.x + k * j[0]);
        e.y = Math.round(c.y + k * j[1]);
        n++;
      }
    }
  }
  return n;
}

// ------------------------------------------------- l'editor: i ponti interi
// [§9.255, richiesta dell'autore: "quando una polilinea del sentiero e della
// strada attraversa un fiume o viceversa deve formarsi un ponte
// automaticamente [...] quando seleziona un ponte nell'editor l'utente deve
// poterne cambiare lo stile"]

// lo stile (m1, m2b, ...) di un pezzo, o null
export const styleOf = (obj) => { const p = MOD_PIECES.get(obj); return p ? obj.replace(/^ponte_/, "").replace(/_[sce]$/, "") : null; };
// la casella (ponte_m1...) di uno stile, e lo stile di una casella con lo
// stesso angolo di un altro (m1d -> m2d: gli angoli dei tre stili si
// corrispondono, la lettera dice quale)
export const itemOfStyle = (st) => MOD_STYLES[st] && MOD_STYLES[st].item;
export function sameAngle(st, item) {
  const k = "m" + item.replace(/^ponte_m/, "") + st.replace(/^m\d/, "");
  return MOD_STYLES[k] && MOD_STYLES[k].item === item ? k : null;
}

// I ponti fra le voci `list` (istanze dell'editor, { object, x, y }): i pezzi
// dello stesso stile attaccati l'uno all'altro (le distanze delle giunture,
// entro 8 px). [{ style, pieces }]
export function bridgeGroups(list) {
  const pieces = list.filter((e) => MOD_PIECES.has(e.object)), seen = new Set(), out = [];
  const near = (a, b) => {
    const S = MOD_STYLES[styleOf(a.object)], d = [b.x - a.x, b.y - a.y];
    return Object.values(S.joins).some((j) => dhypot(Math.abs(d[0]) - Math.abs(j[0]), Math.abs(d[1]) - Math.abs(j[1])) <= 8);
  };
  for (const e of pieces) {
    if (seen.has(e)) continue;
    const st = styleOf(e.object), g = [e], q = [e];
    seen.add(e);
    while (q.length) {
      const a = q.pop();
      for (const b of pieces) if (!seen.has(b) && styleOf(b.object) === st && near(a, b)) { seen.add(b); g.push(b); q.push(b); }
    }
    out.push({ style: st, pieces: g });
  }
  return out;
}
// il mezzo del piano di un ponte (la media dei mezzi delle parti percorribili)
export function bridgeCenter(g) {
  let x = 0, y = 0;
  for (const e of g.pieces) {
    const q = MOD_PIECES.get(e.object).walk;
    x += e.x + q.reduce((s, p) => s + p[0], 0) / q.length;
    y += e.y + q.reduce((s, p) => s + p[1], 0) / q.length;
  }
  return [x / g.pieces.length, y / g.pieces.length];
}
// lo stesso ponte in un altro stile (la casella `item`), allo stesso angolo
// e nello stesso punto: le voci nuove (vuote se lo stile non ha quell'angolo)
export function restyleBridge(g, item, wet) {
  const st = sameAngle(g.style, item);
  if (!st) return [];
  const [x, y] = bridgeCenter(g);
  return [...modLayout(st, x, y, wet)];
}

// la direzione del ponte di uno stile sul terreno (gradi, 0..180)
const groundAngle = (st) => { const j = MOD_STYLES[st].joins.cc; return ((datan2(j[1] / ISO, j[0]) * 180) / Math.PI + 360) % 180; };
// [§9.255] Il ponte di una strada che passa il fiume nel punto (x, y), con
// la strada nella direzione (dx, dy): l'angolo della casella `item` piu'
// vicino a quello della strada (il ponte porta la strada; sul terreno)
export function roadBridge(item, x, y, dx, dy, wet) {
  const a = ((datan2(dy / ISO, dx) * 180) / Math.PI + 360) % 180;
  const diff = (b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
  let best = null;
  for (const [k, S] of Object.entries(MOD_STYLES)) if (S.item === item && (!best || diff(groundAngle(k)) < diff(groundAngle(best)))) best = k;
  return best ? [...modLayout(best, x, y, wet)] : [];
}
// i punti in cui la polilinea a incrocia la polilinea b: [{ x, y, dx, dy }]
// (dx, dy: la direzione del tratto di a)
export function crossings(a, b) {
  const out = [];
  for (let i = 0; i + 1 < a.length; i++) {
    const [p, q] = [a[i], a[i + 1]], r = [q[0] - p[0], q[1] - p[1]];
    for (let k = 0; k + 1 < b.length; k++) {
      const [u, v] = [b[k], b[k + 1]], s = [v[0] - u[0], v[1] - u[1]];
      const den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-9) continue;
      const w = [u[0] - p[0], u[1] - p[1]], t = (w[0] * s[1] - w[1] * s[0]) / den, h = (w[0] * r[1] - w[1] * r[0]) / den;
      if (t >= 0 && t < 1 && h >= 0 && h < 1) out.push({ x: p[0] + t * r[0], y: p[1] + t * r[1], dx: r[0], dy: r[1] });
    }
  }
  return out;
}
// [§9.375] gli incroci della strada `a` con un'acqua della mappa: un fiume
// (la sua linea) o un lago tutto acqua (`fill`: i punti sono la riva), che
// la strada passa da riva a riva: uno per attraversamento, a meta'
export function waterCrossings(a, river) {
  const all = crossings(a, river.pts);
  if (!river.fill) return all;
  const along = new Map(), out = [];
  let s = 0;
  for (let i = 0; i + 1 < a.length; i++) {
    const l = dhypot(a[i + 1][0] - a[i][0], a[i + 1][1] - a[i][1]);
    for (const c of all) if (c.dx === a[i + 1][0] - a[i][0] && c.dy === a[i + 1][1] - a[i][1] && !along.has(c)) along.set(c, s + dhypot(c.x - a[i][0], c.y - a[i][1]));
    s += l;
  }
  const L = all.slice().sort((p, q) => along.get(p) - along.get(q));
  for (let k = 0; k + 1 < L.length; k += 2) {
    const [p, q] = [L[k], L[k + 1]];
    out.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, dx: q.x - p.x, dy: q.y - p.y });
  }
  return out;
}
// l'acqua dei fiumi del mondo w senza i ponti (sotto un ponte che si rifa'
// l'acqua c'e'): wet(x, y)
export function waterOnly(w) {
  const rc = riverCells({ roomW: w.roomW, roomH: w.roomH, all: () => [], bridges: w.bridges || [], rivers: w.rivers || [] });
  return (px, py) => !!rc && riverIn(rc, px - 2, py - 2, px + 2, py + 2);
}
