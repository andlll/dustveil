// [§9.369] Il Colosseo del livello 10: una cava di pietra enorme che si
// smonta a vista e che a un certo punto non si puo' piu' toccare.
//
// - `colosseo` (stone_parent): COLOSSEO.amount di pietra; ogni COLOSSEO.step
//   zappati lo sprite passa allo stadio dopo (cinque, disegnati
//   dall'autore), in dissolvenza, con polvere e suono (hooks.quarry).
// - a COLOSSEO.keep di pietra rimasta un militare (o un abitante) grida di smettere e al suo
//   posto nasce `colosseo_rovina`: stesso sprite dell'ultimo stadio e stessa
//   maschera, ma non e' una risorsa (natural_parent, come la basilica). Chi
//   ci lavorava va alla pietra conosciuta piu' vicina o si ferma, come con
//   ogni pietra finita (civilians.js).
//
// Si disegna a fette (scenario.js); e' sempre visibile, come gli edifici della
// citta': `visible` qui dice solo se e' stato scoperto (minimappa, lavoro).

import { resource } from "./civilians.js";
import { vrand } from "./rng.js";
import { spawnSlices, destroySlices } from "./scenario.js";

export const COLOSSEO = { amount: 5000, keep: 1000, stages: ["colosseo", "colosseo_2", "colosseo_3", "colosseo_4", "colosseo_5"] };
COLOSSEO.step = (COLOSSEO.amount - COLOSSEO.keep) / (COLOSSEO.stages.length - 1);

// lo stadio (0 intero .. 4 l'ultimo) con `stone` di pietra rimasta
export const stageOf = (stone) => Math.max(0, Math.min(COLOSSEO.stages.length - 1, Math.floor((COLOSSEO.amount - stone) / COLOSSEO.step)));

// le fette passano allo sprite dello stadio k, in dissolvenza
function dress(i, w, k, from) {
  (i.fette || []).forEach((f, n) => w.swapSprite(f, `${COLOSSEO.stages[k]}#${n}`, `${COLOSSEO.stages[from]}#${n}`));
}

// punti a caso lungo il bordo davanti, per la polvere: [x, y, depth]
const SLICE = 64; // (nuovi.json: fette)
export function basePoints(w, i, each = 3) {
  const b = w.bbox(i), ox = w.maskOf(i).origin[0], out = [];
  (i.fette || []).forEach((f, n) => {
    for (let k = 0; k < each; k++) {
      const x = i.x + ((n + vrand()) * SLICE - ox) * i.image_xscale;
      if (x > b[0] && x < b[2]) out.push([x, -f.depth - 4, f.depth]);
    }
  });
  return out;
}

// chi grida: il militare piu' vicino, se non ce ne sono un abitante
// (richiesta dell'autore); di chi guarda (nella partita a due ognuno il suo:
// e' una finestra, non tocca la partita)
function shout(w, i) {
  const v = w.mp ? w.worldFor(null) : w;
  const name = v.nearest(i.x, i.y, "ally_militare") ? "dialogo_colosseo" : v.nearest(i.x, i.y, "ally_omino") ? "dialogo_colosseo_2" : null;
  if (name) v.create(name, i.x, i.y);
}

export function colosseo(p, o) {
  const R = resource(p, "colosseo");
  return {
    ...R,
    create(i, w) {
      R.create(i, w);
      i.visible = false;
      i.stage = 0;
      spawnSlices(i, w, o.slices);
    },
    step(i, w) {
      R.step(i, w);
      const k = stageOf(i.stone);
      if (k === i.stage) return;
      const from = i.stage;
      i.stage = k;
      if (k === COLOSSEO.stages.length - 1) {
        const at = [i.x, i.y, { sx: i.image_xscale, sy: i.image_yscale, rot: i.image_angle }];
        w.destroy(i);
        const r = w.create("colosseo_rovina", ...at);
        dress(r, w, k, from);
        if (w.hooks && w.hooks.quarry) w.hooks.quarry(r);
        shout(w, r);
        return;
      }
      i.sprite_index = COLOSSEO.stages[k];
      dress(i, w, k, from);
      if (w.hooks && w.hooks.quarry) w.hooks.quarry(i);
    },
    destroy(i, w) { R.destroy(i, w); destroySlices(i, w); },
    draw() { /* lo disegnano le fette */ },
  };
}

// quello che resta: un ostacolo, non una risorsa
export function colosseoRovina(p, o) {
  return {
    create(i, w) { p.markInstance(i, 1000); spawnSlices(i, w, o.slices); },
    destroy(i, w) { p.markInstance(i, 1); destroySlices(i, w); },
    draw() { /* lo disegnano le fette */ },
  };
}
