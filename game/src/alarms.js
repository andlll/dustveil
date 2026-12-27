// Alarm di GameMaker (STUDIO.md §1.3) [I, runner GMS 1.x]:
// ogni passo un alarm > 0 scende di 1; quando arriva a 0 diventa -1 e il
// suo evento parte (l'evento puo' riarmarlo). alarm=1 scatta quindi al
// passo successivo; 0 o un valore negativo non scattano mai. Gli alarm si
// controllano dopo Begin Step e prima di Step.

import { simRandom } from "./rng.js"; // §9.152

// [§9.373] false: nessun alarm armato (quasi tutte le istanze, sempre): tick
// non ha niente da fare. Symbol: i salvataggi non lo vedono (dopo un
// caricamento manca, e il primo tick lo rimette).
const ARMED = Symbol("armed");

export class Alarms {
  constructor(n = 12) {
    this.a = new Array(n).fill(-1);
    this[ARMED] = false;
  }

  set(i, steps) { this.a[i] = steps; this[ARMED] = true; }
  get(i) { return this.a[i]; }
  get idle() { return this[ARMED] === false; }

  // handler(i) per ogni alarm che scatta in questo passo, in ordine di indice.
  tick(handler) {
    if (this[ARMED] === false) return;
    const a = this.a;
    this[ARMED] = false; // (handler puo' riarmare: set)
    let armed = false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] > 0) {
        a[i] -= 1;
        if (a[i] <= 0) {
          a[i] = -1;
          handler(i);
        } else armed = true;
      }
    }
    if (armed) this[ARMED] = true;
  }
}

export function irandomRange(a, b) {
  return a + Math.floor(simRandom() * (b - a + 1));
}
