// [§9.388, richiesta dell'autore] La sabbia: dove si lasciano orme e solchi
// (footprints.js), dove c'e' il mare e quanto si sentono le onde (beach.js),
// e le onde che salgono sulla riva (surf.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { patchGeometry } from "../src/rivers.js";
import { sandMap, seaMap, surfNoise, onSand, SURF_FULL } from "../src/beach.js";
import { riverNoise } from "../src/effects.js";
import { PRINTS, prints, printsStep, printLeft } from "../src/footprints.js";
import { SURF, shoreLines, waveAt, washIn, surfClock, surfStep } from "../src/surf.js";

const C = 8, W = 4000, H = 3000, gw = W / C, gh = H / C;
const rect = (x0, y0, x1, y1, bg = "sabbia") => patchGeometry({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], bg, feather: 20 });
// una room di 4000 x 3000: l'acqua dove dice wet(x, y), le macchie date, le unita' per famiglia
function world(wet, patches, units = []) {
  const grid = new Uint8Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) if (wet((cx + 0.5) * C, (cy + 0.5) * C)) grid[cy * gw + cx] = 1;
  return { roomW: W, roomH: H, patches, _water: { C, gw, gh, grid }, _stepNo: 1, all: (n) => (n === "ally_unit" ? units : []), shown: (u) => u.visible !== false };
}
const cam = { x: 1000, y: 1000, w: 1000, h: 600 };
const place = (x, y) => {
  const dx = Math.max(cam.x - x, 0, x - cam.x - cam.w), dy = Math.max(cam.y - y, 0, y - cam.y - cam.h);
  return [Math.max(0, 1 - Math.hypot(dx, dy) / 700), Math.max(-1, Math.min(1, (x - cam.x - cam.w / 2) / (cam.w / 2))) * 0.6];
};

test("§9.388 la sabbia: dentro le macchie, non nell'acqua ne' sotto un'altra macchia", () => {
  assert.equal(sandMap(world(() => false, [rect(0, 0, 500, 500, "city2")])), null);
  const w = world((x) => x < 600, [rect(400, 400, 1400, 1400), rect(1000, 1000, 1400, 1400, "city2")]);
  assert.ok(onSand(w, 800, 800));
  assert.ok(!onSand(w, 500, 800)); // nell'acqua
  assert.ok(!onSand(w, 1200, 1200)); // coperta dalla citta'
  assert.ok(!onSand(w, 800, 300) && !onSand(w, -50, 800));
  w.patches = [rect(2000, 400, 2400, 800)]; // la mappa cambiata (editor)
  assert.ok(!onSand(w, 800, 800) && onSand(w, 2200, 600));
});

test("§9.388 il mare e' l'acqua larga, la battigia dove tocca la sabbia", () => {
  const sand = [rect(1300, 0, 1700, H)];
  const sea = seaMap(world((x) => x < 1400, sand)); // un mare largo 1400 px fino al bordo della mappa
  assert.ok(sea && sea.shore.length / 2 >= gh - 4);
  assert.equal(sea.sea.reduce((a, b) => a + b, 0), (1400 / C) * gh); // tutto, fino alla riva e agli angoli
  assert.equal(seaMap(world((x) => x > 900 && x < 1400, sand)), null); // un fiume di 500 px con la riva di sabbia
  assert.equal(seaMap(world((x) => x < 1000, sand)), null); // un mare senza sabbia sulla riva
  // il mare corto in verticale: sul suolo e' schiacciato (450 px a schermo, 725 sul suolo)
  assert.ok(seaMap(world((x, y) => y > 1000 && y < 1450, [rect(0, 1440, W, 1700)])));
});

test("§9.388 le onde: vicino alla riva, da che parte; il fiume tace sul mare", () => {
  const w = world((x) => x < 1400, [rect(1300, 0, 1700, H)]), at = (x) => ({ ...cam, x });
  assert.deepEqual(surfNoise(world((x) => x < 1400, []), cam, place), { level: 0, pan: 0 });
  const near = surfNoise(w, cam, place);
  assert.ok(near.level > 0.9 && near.pan < 0, JSON.stringify(near)); // la riva a 1400, a sinistra del centro
  assert.ok(SURF_FULL > 0);
  const far = surfNoise(w, at(2500), (x, y) => [Math.max(0, 1 - Math.max(0, 2500 - x) / 700), -0.6]);
  assert.equal(far.level, 0); // la riva a 1100 px dal bordo della vista
  assert.ok(riverNoise(w, cam, place).level > 0.5);
  assert.equal(riverNoise(w, cam, place, seaMap(w).sea).level, 0);
});

const go = (w, u, dx, dy, n) => { for (let k = 0; k < n; k++) { u.x += dx; u.y += dy; w._stepNo++; printsStep(w); } };

test("§9.388 le orme: zoccoli e suole a turno ai due lati, solo sulla sabbia e solo di chi si vede", () => {
  const u = { object: "ally_cavaliere", alive: true, x: 200, y: 500 }, w = world(() => false, [rect(400, 300, 1400, 700)], [u]);
  printsStep(w);
  const s = prints(w);
  go(w, u, 3, 0, 60);
  assert.equal(s.n, 0); // 200-380: erba
  go(w, u, 3, 0, 200); // fino a 980
  const { step, side, dy } = PRINTS.horse, n = s.n;
  assert.ok(Math.abs(n - (980 - 395) / 15) < 4, `${n}`); // ogni 15 px (il primo multiplo di 3 oltre step)
  assert.ok(step > 12 && step < 15);
  for (let k = 1; k < n; k++) {
    assert.equal(s.kind[k], 1);
    assert.ok((s.y[k] - 500 - dy) * (s.y[k - 1] - 500 - dy) < 0, "destra e sinistra a turno");
    assert.ok(Math.abs(s.y[k] - 500 - dy) <= side * 1.2);
  }
  u.visible = false; go(w, u, 3, 0, 40); // nella nebbia
  assert.equal(s.n, n);
  u.visible = true; u.x = 600; go(w, u, 3, 0, 1); // un salto: niente orma a meta' strada
  assert.equal(s.n, n);
  const p = { object: "enemy_warrior", alive: true, x: 700, y: 400 }, w2 = world(() => false, [rect(400, 300, 1400, 700)], [p]);
  printsStep(w2); go(w2, p, 0, 1.5, 60);
  assert.ok(prints(w2).n >= 6 && prints(w2).kind[0] === 0);
  assert.ok(Math.abs(prints(w2).fx[0]) < 1e-6 && prints(w2).fy[0] > 0.999);
});

test("§9.388 i solchi: due, continui anche in curva", () => {
  const u = { object: "ally_catapulta", alive: true, x: 500, y: 500 }, w = world(() => false, [rect(300, 300, 1900, 1900)], [u]);
  printsStep(w);
  go(w, u, 2, 0, 120); go(w, u, 1.4, 1.4, 120);
  const s = prints(w);
  assert.ok(s.n > 60 && s.n % 2 === 0);
  for (let k = 2; k < s.n; k++) {
    assert.equal(s.kind[k], 2);
    assert.ok(Math.hypot(s.x0[k] - s.x[k - 2], s.y0[k] - s.y[k - 2]) < 1e-3, "ogni tratto comincia dove finisce il precedente");
  }
  // i due lati alla distanza delle ruote, sul suolo
  assert.ok(Math.abs(Math.hypot(s.x[0] - s.x[1], (s.y[0] - s.y[1]) / 0.62) - 2 * PRINTS.wheel.side) < 1e-2);
  const n = s.n;
  go(w, u, -2, 0, 6); // dietrofront: si ricomincia, senza un tratto incrociato
  assert.equal(s.n, n);
});

test("§9.388 si dissolvono, e quando sono troppe le piu' vecchie prima", () => {
  const u = { object: "ally_warrior", alive: true, x: 500, y: 500 }, w = world(() => false, [rect(300, 300, 3900, 900)], [u]);
  printsStep(w); go(w, u, 1.5, 0, 20);
  const s = prints(w), t = s.t[0];
  assert.equal(printLeft(s, 0, t), 1);
  assert.equal(printLeft(s, 0, t + PRINTS.HOLD), 1);
  assert.ok(Math.abs(printLeft(s, 0, t + PRINTS.HOLD + PRINTS.FADE / 2) - 0.5) < 0.01);
  assert.equal(printLeft(s, 0, t + PRINTS.HOLD + PRINTS.FADE), 0);
  s.n = PRINTS.CAP; s.t.fill(t); // piena: la piu' vecchia sta per lasciare il posto, la piu' nuova e' intera
  assert.ok(printLeft(s, 0, t) < 0.01 && printLeft(s, PRINTS.CAP - 1, t) === 1);
  // un salvataggio caricato: l'orologio salta, le orme di prima non ci sono piu'
  w._stepNo = 1e6; printsStep(w);
  assert.equal(s.n, 0);
});

test("§9.388 le onde a riva: solo dove il mare tocca la sabbia, col verso della terra", () => {
  const sea = (x) => x < 1400;
  assert.deepEqual(shoreLines(world(sea, [rect(2000, 0, 2400, H)])), []); // la riva e' d'erba
  assert.deepEqual(shoreLines(world((x) => x > 900 && x < 1400, [rect(1300, 0, 1700, H)])), []); // un fiume
  const L = shoreLines(world(sea, [rect(1300, 800, 1700, 2200)])); // la spiaggia: solo un tratto della riva
  assert.equal(L.length, 1);
  const l = L[0], K = SURF.WAVES.length, reach = (k) => Math.max(...l.reach.slice(k * K, k * K + K));
  assert.ok(Math.min(...l.y) > 780 && Math.max(...l.y) < 2220);
  for (let k = 0; k < l.n; k++) assert.ok(Math.abs(l.x[k] - 1400) < 1 && l.nx[k] > 0.99, "la terra a destra");
  assert.ok(reach(0) < 1 && reach(l.n - 1) < SURF.REACH * 0.1, "ai capi della spiaggia si spegne");
  assert.ok(reach(l.n >> 1) > SURF.REACH * 0.3 && Math.max(...l.reach) <= SURF.REACH * 1.05);
  // la riva lontana (la terra sopra l'acqua, con la parete): l'onda arriva ma non sale
  const up = shoreLines(world((x, y) => y > 1000, [rect(0, 800, W, 1100)]))[0], dn = shoreLines(world((x, y) => y < 1000, [rect(0, 900, W, 1200)]))[0];
  assert.ok(up.ny[up.n >> 1] < -0.99 && Math.max(...up.reach) === 0);
  assert.ok(dn.ny[dn.n >> 1] > 0.99 && Math.max(...dn.reach) > SURF.REACH * 0.5);
});

test("§9.388 un'onda: arriva, si rompe a riva, sale, si ritira, senza salti", () => {
  const R = 60, dt = 1 / 60;
  assert.equal(waveAt(-SURF.APPROACH - 0.1, R), null);
  assert.equal(waveAt(SURF.DRY + 0.1, R), null);
  let top = 0, o = null;
  for (let t = -SURF.APPROACH; t <= SURF.DRY; t += dt) {
    const a = waveAt(t, R);
    if (t < -0.05) assert.ok(a.d < 0 && !a.film && !a.wet); // ancora in mare
    if (o && o.foam > 0.01 && a.foam > 0.01) assert.ok(Math.abs(a.d - o.d) < 2.5, `${t}: ${o.d} ${a.d}`);
    if (o) assert.ok(Math.abs(a.foam - o.foam) < 0.12 && a.top >= o.top - 1e-9);
    top = Math.max(top, a.d); o = a;
  }
  assert.ok(Math.abs(top - R) < 0.5 && o.wet < 0.01 && o.foam === 0);
});

test("§9.388 l'onda cancella le orme che raggiunge; le altre svaniscono da sole", () => {
  const u = { object: "ally_warrior", alive: true, x: 1425, y: 1200 }, far = { ...u, x: 1600 }, w = world((x) => x < 1400, [rect(1300, 0, 1900, H)], [u, far]);
  assert.equal(washIn(w, 1600, 1500), Infinity);
  assert.equal(washIn(w, 1300, 1500), Infinity); // in mare, al largo
  surfClock(w).t = 0;
  const n = washIn(w, 1403, 1500) / 60; // sulla riva: la prima onda, col ritardo di quel tratto
  assert.ok(n > SURF.WAVES[0][0] - SURF.LATE && n < SURF.WAVES[0][0] + SURF.LATE + 0.3, `${n}`);
  printsStep(w);
  for (let k = 0; k < 100; k++) { u.y += 1.5; far.y += 1.5; w._stepNo++; surfStep(w); printsStep(w); }
  const s = prints(w), left = (near) => { let c = 0; for (let k = 0; k < s.n; k++) if (s.x[k] < 1500 === near && printLeft(s, k, w._stepNo) > 0) c++; return c; };
  const a = left(true), b = left(false);
  assert.ok(a > 8 && b > 8);
  for (let k = 0; k < 300; k++) { w._stepNo++; surfStep(w); }
  assert.ok(left(true) < a / 2 && left(false) === b, `${left(true)} di ${a}, ${left(false)} di ${b}`);
});

test("§9.388 l'orologio delle onde va dietro al suono senza saltare, e gira con lui", () => {
  const w = {}, c = surfClock(w);
  for (let k = 0; k < 60 * 25; k++) surfStep(w);
  assert.ok(Math.abs(c.t - 1) < 0.01); // un giro e un secondo
  let heard = 23, max = 0; // il suono sta 2 s indietro, dall'altra parte del giro
  for (let k = 0; k < 60 * 12; k++) {
    const t = c.t; heard = (heard + 1 / 60) % SURF.SECONDS; surfStep(w, heard);
    max = Math.max(max, Math.abs((((c.t - t) % 24) + 36) % 24 - 12 - 1 / 60));
  }
  const d = Math.abs((((c.t - heard) % 24) + 36) % 24 - 12);
  assert.ok(d < 0.05, `${d}`);
  assert.ok(max < 0.5 / 60, `${max}`);
});
