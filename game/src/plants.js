// [§9.399, richiesta dell'autore: i salvataggi erano quasi tutti erba, grano
// e fiori, scritti filo per filo; "ha molto piu' senso" rifarli al
// caricamento, "parliamo di effetti estetici"] I gruppi di particelle ferme
// (una macchia, una chiazza del pennello, le righe di un campo, la schiuma
// di tutta l'acqua) nascono da un seme loro. Nel salvataggio va una voce per
// gruppo: il seme, l'eta' e quali particelle mancano (tolte da un edificio
// costruito sopra); al caricamento ricresce uguale, filo per filo.
//
// Un gruppo e' l'elenco dei suoi sistemi (le fasce, particles.js bands). Le
// particelle nascono tutte allo stesso passo e non si muovono: hanno la
// stessa eta', e l'ordine di nascita dice quale e' quale.
//
// `sum` e' l'impronta di com'era il gruppo alla nascita: se al caricamento
// non torna (un aggiornamento ha cambiato la mappa o l'erba) quelle che
// mancavano non si sanno piu', e chi carica ripulisce con le regole di
// inizio partita (effects.js plantsRestore).

import { vrand, withVrand } from "./rng.js";

const BORN = new WeakMap(); // gruppo -> { seed, id0, sizes, sum }
const KEPT = new WeakMap(); // sistema -> i numeri di nascita di chi e' rimasto (assente: tutti)

function sumOf(rows) {
  let h = 0x811c9dc5;
  const mix = (v) => { h = Math.imul(h ^ (Math.round(v * 8) | 0), 0x01000193); };
  for (const s of rows) { mix(s.parts.length); for (const q of s.parts) { mix(q.x); mix(q.y); mix(q.size * 100); } }
  return h >>> 0;
}

// make() crea i sistemi del gruppo e li restituisce
export function grow(P, make, seed = Math.floor(vrand() * 4294967296)) {
  const id0 = P.seq, rows = withVrand(seed, make);
  BORN.set(rows, { seed, id0, sizes: rows.map((s) => s.parts.length), sum: sumOf(rows) });
  return rows;
}

// toglie da un sistema le particelle per cui gone(q, k) e' vero, ricordando
// chi resta
export function thin(P, s, gone) {
  const from = KEPT.get(s), kept = [], out = [];
  s.parts.forEach((q, k) => { if (!gone(q, k)) { out.push(q); kept.push(from ? from[k] : k); } });
  if (out.length === s.parts.length) return;
  P.count += out.length - s.parts.length;
  s.parts = out;
  KEPT.set(s, kept);
}

// La voce di un gruppo, o null se non si puo' rifare dal seme: non nato qui
// (un salvataggio che lo aveva per intero) o in fiamme (campoStep: le spighe
// cambiano tipo e muoiono una alla volta); allora si salva com'e'.
export function groupEntry(rows) {
  const b = BORN.get(rows);
  if (!b || rows.some((s) => !s.alive || s.release)) return null;
  const full = rows.find((s) => s.parts.length);
  const e = { seed: b.seed, id0: b.id0, sum: b.sum, age: full ? full.parts[0].age : 0 };
  if (rows.some((s) => s.autoDraw === false)) e.hidden = 1; // il campo nemico non ancora visto
  if (rows.some((s) => KEPT.has(s))) { // un bit per particella, 1: c'e'
    const bits = new Uint8Array(Math.ceil(b.sizes.reduce((a, n) => a + n, 0) / 8));
    let at = 0;
    rows.forEach((s, r) => {
      const put = (k) => { bits[(at + k) >> 3] |= 1 << ((at + k) & 7); }, kept = KEPT.get(s);
      if (kept) kept.forEach(put); else for (let k = 0; k < b.sizes[r]; k++) put(k);
      at += b.sizes[r];
    });
    e.kept = bits;
  }
  return e;
}

// Rifa' un gruppo dalla sua voce. { rows, same }: same falso se non e' piu'
// quello di allora (le particelle tolte non si sono tolte).
export function regrow(P, make, e) {
  const seq = P.seq;
  P.seq = e.id0; // gli stessi numeri di sistema: a pari depth si disegnano nello stesso ordine
  const rows = grow(P, make, e.seed), b = BORN.get(rows), same = b.sum === e.sum;
  P.seq = Math.max(seq, P.seq);
  let at = 0;
  rows.forEach((s, r) => {
    for (const q of s.parts) q.age = e.age;
    if (e.hidden) s.autoDraw = false;
    if (same && e.kept) thin(P, s, (q, k) => !(e.kept[(at + k) >> 3] & (1 << ((at + k) & 7))));
    at += b.sizes[r];
  });
  return { rows, same };
}
