// Nebbia di guerra e luci della notte: la parte di logica (nessuna chiamata
// WebGL: si prova con node --test). Il disegno e' in fogdraw.js.
//
// L'originale [C, manager Draw_End azione 5] usa tre superfici grandi come
// la room, ridisegnate a ogni fotogramma e applicate con bm_subtract
// (destinazione x (1 - colore della superficie), STUDIO.md §3.1):
// - `fog`: la view riempita di grigio (110,110,110) con ellissi nere attorno
//   a unita' ed edifici alleati: fuori dalla vista attuale il mondo resta al
//   57% (145/255);
// - `blackfog`: bianca all'inizio, mai cancellata, con le stesse ellissi
//   nere (piu' le statue attive di lvl01): cio' che non e' mai stato visto
//   e' nero;
// - `nite`: riempita di merge_colour(c_black, c_orange, global.night), con
//   lo sprite `arealight` (una macchia nera sfumata) sopra ogni fuoco.
// Tutto solo fuori dal menu e con global.fogville=1 (il trucco Ctrl+V+Canc
// spegne nebbia E notte). In match sono ~590 MB di superfici (§0.7).
//
// [Deviazione voluta, §0.7/§0.11] Qui la scoperta e la vista sono due
// griglie di byte a celle da 16 px (in match 438x438 = 190 KB), la vista
// calcolata solo sulle celle della view; il disegno le compone in una
// texture a un canale filtrata linearmente. Ogni cella tiene quanto e'
// coperta (0-255), stimato dalla distanza del suo centro dal bordo
// dell'ellisse: con valori solo 0/1 il filtro lineare lascerebbe una
// scaletta sui bordi lunghi. I bordi sfumano quindi su circa 16 px invece
// di essere netti. La notte usa una superficie piccola grande come la view
// (fogdraw.js).
//
// La scoperta si aggiorna nel passo, non nel disegno come nell'originale
// (che ridisegna blackfog a ogni fotogramma, cioe' a ogni passo a 60 fps):
// e' stato di gioco, servira' ai salvataggi e non deve dipendere dal tetto
// di fps.

import { ST, fogView, fogBoth, nearView } from "./stealth.js"; // §9.148, §9.375
import { c, mergeColour } from "./colours.js";
import { dsin, sq } from "./dmath.js"; // §9.152
import { spriteBounds } from "./sprites.js"; // §9.257
import { twinName } from "./multiplayer.js"; // §9.333

export const FOG_CELL = 16;
// valore da sottrarre (0-255) per cella: vista, gia' vista, mai vista
export const SHADE_VISIBLE = 0;
export const SHADE_FOG = 110;   // make_colour_rgb(110,110,110) [C]
export const SHADE_BLACK = 255; // blackfog bianca: sottrae tutto

// Valore da sottrarre da scoperta e vista (0-255): e' il prodotto delle
// due sottrazioni dell'originale, (1 - fog) x (1 - blackfog).
export function shadeOf(explored, visible) {
  const m = (explored / 255) * (1 - (SHADE_FOG / 255) * (1 - visible / 255));
  return Math.round(255 * (1 - m));
}

// [§9.373] di che tipo e' un'istanza lo dicono il suo oggetto e i genitori,
// sempre gli stessi: si cerca una volta per oggetto (l'elenco dei genitori e'
// uno per oggetto), non dieci ricerche per unita' a ogni passo
const KINDS = new WeakMap();
function kindOf(w, i) {
  const m = i.parents && KINDS.get(i.parents);
  if (m && m.object === i.object) return m.kind;
  const is = (...names) => names.some((n) => w.is(i, n));
  const kind = is("castello", "torre") ? 1 : is("centro") ? 2 : i.object === "monastero" ? 3
    : is("mura_ori", "mura_ori_fond", "porta_ori") ? 4 : is("mura_vert", "mura_vert_fond", "porta_vert") ? 5 : 0;
  if (i.parents) KINDS.set(i.parents, { object: i.object, kind });
  return kind;
}

// Ellisse di visuale di un'istanza [C, manager Draw_End]: k = 1 - night (qui
// sightK, §9.88), di
// giorno la visuale raddoppia. Ogni oggetto e' anche un ally_build (o un
// ally_unit), che ha l'ellisse base; quella specifica la contiene sempre,
// quindi basta la piu' grande. Restituisce [cx, cy, rx, ry].
function shapeOf(w, i, k) {
  const { x, y } = i, kind = kindOf(w, i);
  if (kind === 1) return [x, y, 500 + 500 * k, 300 + 300 * k];
  if (kind === 2) return [x, y, 300 + 300 * k, 180 + 180 * k];
  // [§9.11] il monastero del livello 3: alla rivelazione toglie la nebbia
  // su tutto il complesso
  if (kind === 3) return [x, y + 200, 1100 + 300 * k, 750 + 200 * k];
  if (kind === 4) {
    return [x, y, 300 + 200 * k, 120 + 120 * k];
  }
  // mura_vert*, porta_vert: da y-370-120k a y+120+120k
  if (kind === 5) {
    return [x, y - 125, 200 + 200 * k, 245 + 120 * k];
  }
  // [§9.148] l'arciere della nebbia (livello 7) vede piu' lontano
  const h = i.hunter ? ST.sight : 1;
  return [x, y, (200 + 200 * k) * h, (120 + 120 * k) * h];
}

// [§9.88, richiesta dell'autore] Quanto si vede (k: 1 di giorno, 0 di
// notte). Nell'originale e' 1 - global.night, che passa da 1 a 0 nei 200
// passi (3 s) del passaggio: troppo brusco. Qui il buio della visuale
// arriva gia' a DUSK_SIGHT nel crepuscolo (manager.twilight: gli ultimi
// 900 passi del giorno, con la stessa curva del rosa), poi il passaggio
// lo porta da li' a 1; all'alba lo stesso al contrario. Vale per la nebbia
// e per quando le unita' e gli edifici nemici si vedono (stesse ellissi);
// la vista dei nemici (1 - 0,5 x night) resta quella dell'originale.
// w.twilight si ricava dagli allarmi salvati (manager.step, prima delle
// istanze; snapshot.js al caricamento): niente da salvare.
export const DUSK_SIGHT = 0.5;
export function sightK(w) {
  const n = Math.max(0, Math.min(1, w.g.night));
  const t = Math.max(0, Math.min(1, w.twilight || 0)), s = t * t * (3 - 2 * t);
  return 1 - (n + DUSK_SIGHT * s * (1 - n));
}

// [§9.209, richiesta dell'autore] Livello 7: i nemici si mostrano quando
// entrano nella vista allargata dell'arciere della nebbia (la sua ellisse,
// shapeOf, quella della nebbia di guerra), non solo alla distanza di
// sempre (150 px, 300 di giorno, dal bordo): la nebbia si apriva fino a 600
// px e la' dentro i nemici comparivano dal nulla. Basta che una parte del
// nemico (il riquadro) ci entri. Le altre unita' come nell'originale.
export function inHunterSight(w, i, box = null) {
  if (!w.g.stealth) return false;
  let k = null;
  for (const h of w.all("ally_arciere")) {
    if (!h.alive || !h.hunter) continue;
    if (k === null) k = sightK(w);
    if (touches(w, i, shapeOf(w, h, k), box)) return true;
  }
  return false;
}
// [§9.257, segnalazione dell'autore: "gli edifici si renderizzano ancora
// troppo tardi, cioe' quando gia' la nebbia di guerra dell'arciere li ha
// scoperti, per cui fanno pop dal nulla"] per gli edifici il riquadro del
// disegno, non della maschera: la maschera e' la pianta a terra, il disegno
// sale di centinaia di px (tetti, torri) e la nebbia sopra si apriva prima
// che la vista toccasse la pianta
export function inHunterSightDrawn(w, i) {
  if (!w.g.stealth) return false;
  const sb = w.assets && i.sprite_index ? spriteBounds(w.assets, i.sprite_index, i.x, i.y, i.image_xscale, i.image_yscale) : null;
  return inHunterSight(w, i, sb);
}
// l'ellisse [cx, cy, rx, ry] tocca il riquadro di i (o `box`)
function touches(w, i, [cx, cy, rx, ry], box = null) {
  const bb = box || w.bbox(i) || [i.x, i.y, i.x, i.y];
  const dx = (Math.max(bb[0], Math.min(cx, bb[2])) - cx) / rx, dy = (Math.max(bb[1], Math.min(cy, bb[3])) - cy) / ry;
  return dx * dx + dy * dy < 1;
}
// [§9.211, richiesta dell'autore] I pali con la fiamma del livello 7
// partono velati (props.js veilPalo): niente palo ne' torcia, nessuna
// scoperta ne' vista attorno (fogSources), nessuna luce di notte; si
// svelano quando entrano nella vista di un'unita' o di un edificio
// alleato (o di una statua attiva): le stesse ellissi della nebbia, non
// quelle degli altri pali (si sarebbero svelati a catena).
export function seenByAllies(w, i) {
  const k = sightK(w);
  for (const fam of ["ally_unit", "ally_build"]) {
    for (const s of w.all(fam)) if (s.alive && !PREVIEWS.has(s.object) && !s.locked && touches(w, i, shapeOf(w, s, k))) return true;
  }
  for (const n of ["o_statua1", "o_statua2", "o_statua3", "o_statua4"]) {
    for (const s of w.all(n)) if (s.alive && s.attiva === 1 && touches(w, i, shapeOf(w, s, k))) return true;
  }
  return false;
}

// [§9.101, regia del livello 6] Le torri della citta' in rovina non sono
// del giocatore finche' non le ripara oltre il 60% (levels.js, LV6): con
// `locked` non vedono (fogSources) e i nemici vicini non si scoprono. Le
// visibilita' dei nemici (enemies.js, economy.js, ...) passano da qui:
// con torri chiuse (global.towersLocked) si scartano, se no nearWithin.
export function seenNear(w, i, obj, r, rmax) {
  if (obj === "ally_unit" && inHunterSight(w, i)) return true; // §9.209
  // [§9.211] i pali velati del livello 7 non fanno vedere i picchieri
  if (obj === "palo_1" && w.g.paliVeiled > 0) {
    for (const o of w.all(obj)) if (o.alive && !o.veiled && w.distanceToInstance(i, o) < r) return true;
    return false;
  }
  if (!w.g.towersLocked || (obj !== "torre" && obj !== "ally_build")) return nearView(w, i, obj, r, rmax); // (§9.375: chi guarda dalla nebbia vede meno)
  for (const o of w.all(obj)) if (o.alive && !o.locked && w.distanceToInstance(i, o) < r) return true;
  return false;
}

// Le istanze che vedono, nell'ordine dei with(...) dell'originale (l'ordine
// non conta: le ellissi si sommano).
// [Correzioni decise dall'autore, §3.17] n.54: le anteprime dei
// prolungamenti di muro (figlie di ally_build) non vedono; n.55: le statue
// attive danno anche la vista, non solo la scoperta (`explore` resta per
// chiarezza: le fonti sono ora le stesse).
const PREVIEWS = new Set(["oodl", "oosl", "ovbl", "oval"]);
export function fogSources(w, explore, cb) {
  const k = sightK(w), fog = fogBoth(w); // §9.88, §9.375
  const see = (i) => { const s = shapeOf(w, i, k), f = fog ? fogView(w, i) : 1; if (f < 1) { s[2] *= f; s[3] *= f; } return s; };
  for (const fam of ["ally_unit", "ally_build", "palo_1"]) {
    for (const i of w.all(fam)) if (i.alive && !PREVIEWS.has(i.object) && !i.locked && !i.veiled) cb(i, see(i)); // §9.101: locked; §9.211: veiled
  }
  for (const n of ["o_statua1", "o_statua2", "o_statua3", "o_statua4"]) {
    for (const i of w.all(n)) if (i.alive && i.attiva === 1) cb(i, shapeOf(w, i, k));
  }
}

// La nebbia e' attiva? [C: if room!=menu && global.fogville=1]
export function fogActive(w) {
  return w.room !== "menu" && w.g.fogville === 1;
}

export class FogMap {
  constructor(roomW, roomH, cell = FOG_CELL) {
    this.cell = cell;
    this.gw = Math.ceil(roomW / cell);
    this.gh = Math.ceil(roomH / cell);
    this.explored = new Uint8Array(this.gw * this.gh); // copertura 0-255 della scoperta
    this.visible = new Uint8Array(this.gw * this.gh);  // copertura della vista attuale (solo nella regione)
    this.shade = new Uint8Array(this.gw * this.gh);    // valore da sottrarre (regione)
  }

  // Copre con l'ellisse le celle del rettangolo [x0,x1) x [y0,y1): ogni
  // cella prende il massimo fra il suo valore e la sua copertura. La
  // copertura e' 0,5 + d/16 limitata a 0..1, con d la distanza (con segno,
  // positiva dentro) del centro della cella dal bordo, stimata al primo
  // ordine: d = (1 - q)·q / |grad q|, q = raggio normalizzato. Le celle
  // dentro l'ellisse ridotta di una cella sono piene senza calcoli.
  stamp(arr, cx, cy, rx, ry, x0 = 0, y0 = 0, x1 = this.gw, y1 = this.gh) {
    if (rx <= 0 || ry <= 0) return;
    const C = this.cell, gw = this.gw;
    const orx = rx + C, ory = ry + C, irx = rx - C, iry = ry - C;
    const rx2 = rx * rx, ry2 = ry * ry;
    const ya = Math.max(y0, Math.floor((cy - ory) / C)), yb = Math.min(y1 - 1, Math.floor((cy + ory) / C));
    for (let gy = ya; gy <= yb; gy++) {
      const py = (gy + 0.5) * C - cy;
      const dyo = py / ory;
      if (dyo * dyo >= 1) continue;
      const hwo = orx * Math.sqrt(1 - dyo * dyo);
      const xa = Math.max(x0, Math.ceil((cx - hwo) / C - 0.5));
      const xb = Math.min(x1 - 1, Math.floor((cx + hwo) / C - 0.5));
      // parte piena
      let ia = xb + 1, ib = xb;
      if (irx > 0 && iry > 0) {
        const dyi = py / iry;
        if (dyi * dyi < 1) {
          const hwi = irx * Math.sqrt(1 - dyi * dyi);
          ia = Math.max(xa, Math.ceil((cx - hwi) / C - 0.5));
          ib = Math.min(xb, Math.floor((cx + hwi) / C - 0.5));
          if (ia <= ib) arr.fill(255, gy * gw + ia, gy * gw + ib + 1);
          else { ia = xb + 1; ib = xb; }
        }
      }
      // bordo
      for (let gx = xa; gx <= xb; gx++) {
        if (gx === ia) { gx = ib; continue; }
        if (arr[gy * gw + gx] === 255) continue; // §9.373: gia' piena, il massimo non cambia
        const px = (gx + 0.5) * C - cx;
        const q = Math.sqrt(px * px / rx2 + py * py / ry2);
        let v;
        if (q === 0) v = 255;
        else {
          const gq = Math.sqrt(sq(px / rx2) + sq(py / ry2)) / q;
          const cov = 0.5 + ((1 - q) / gq) / C;
          v = cov >= 1 ? 255 : cov <= 0 ? 0 : Math.round(cov * 255);
        }
        const k = gy * gw + gx;
        if (v > arr[k]) arr[k] = v;
      }
    }
  }

  // Scoperta (blackfog), a ogni passo. Un'istanza ferma la cui ellisse non
  // e' cresciuta non ha niente di nuovo da scoprire: si salta.
  update(w) {
    if (!fogActive(w)) return;
    fogSources(w, true, (i, [cx, cy, rx, ry]) => {
      const s = i._fogStamp;
      if (s && s[0] === cx && s[1] === cy && rx <= s[2] && ry <= s[3]) return;
      i._fogStamp = [cx, cy, rx, ry];
      this.stamp(this.explored, cx, cy, rx, ry);
    });
  }

  // Celle che coprono il rettangolo di room, con una cella di margine (il
  // filtro lineare legge le vicine). [x0, y0, x1, y1) in celle.
  region(x, y, wd, ht, margin = 1) {
    const C = this.cell;
    return [Math.max(0, Math.floor(x / C) - margin), Math.max(0, Math.floor(y / C) - margin),
            Math.min(this.gw, Math.ceil((x + wd) / C) + margin), Math.min(this.gh, Math.ceil((y + ht) / C) + margin)];
  }

  // fog + blackfog per la regione: vista attuale ricalcolata (solo le
  // ellissi che toccano la regione), poi il valore da sottrarre per cella.
  compose(w, [x0, y0, x1, y1]) {
    const { gw, visible, explored, shade } = this, C = this.cell;
    for (let gy = y0; gy < y1; gy++) visible.fill(0, gy * gw + x0, gy * gw + x1);
    const bx0 = x0 * C, by0 = y0 * C, bx1 = x1 * C, by1 = y1 * C;
    fogSources(w, false, (i, [cx, cy, rx, ry]) => {
      if (cx + rx < bx0 || cx - rx > bx1 || cy + ry < by0 || cy - ry > by1) return;
      this.stamp(visible, cx, cy, rx, ry, x0, y0, x1, y1);
    });
    for (let gy = y0; gy < y1; gy++) {
      for (let k = gy * gw + x0, e = gy * gw + x1; k < e; k++) {
        const ex = explored[k], vi = visible[k];
        shade[k] = ex === 255 ? (vi === 255 ? SHADE_VISIBLE : vi === 0 ? SHADE_FOG : shadeOf(255, vi))
          : ex === 0 ? SHADE_BLACK : shadeOf(ex, vi);
      }
    }
  }

  isExplored(x, y) {
    const gx = Math.floor(x / this.cell), gy = Math.floor(y / this.cell);
    return gx >= 0 && gy >= 0 && gx < this.gw && gy < this.gh && this.explored[gy * this.gw + gx] >= 128;
  }
}

// ---------------------------------------------------------------- notte

// Colore della superficie `nite` [C]: merge_colour(c_black, c_orange,
// global.night). Di notte piena sottrae tutto il rosso, il 63% del verde e
// il 25% del blu: il mondo diventa blu scuro. global.night scende fino a
// -0,005 (manager Alarm_1): sotto 0 vale 0 [I].
export function nightColour(night) {
  return mergeColour(c.black, c.orange, Math.max(0, Math.min(1, night)));
}

// [§9.84, richiesta dell'autore, come NIMBUS] Alba e tramonto con uno
// stadio rosa, solo estetico: `tw` (0-1, manager.twilight) sale negli ultimi
// 15 s del giorno, resta 1 durante il passaggio e scende nei primi 15 s
// dopo l'alba. Il colore da sottrarre (RGB 0-1) va dal rosa (poco verde e
// un po' di blu in meno: resta il rosso) alla notte di sempre man mano che
// global.night sale. Il gioco legge solo global.night, non questo.
const PINK = [0.0, 0.2, 0.11];
// cielo coperto dalla pioggia (ambience.js, overcast): un grigio freddo
// uniforme, un po' meno blu tolto
const OVERCAST = [0.17, 0.15, 0.1];
export function skyColour(night, tw, overcast = 0) {
  const n = Math.max(0, Math.min(1, night));
  const t = Math.max(0, Math.min(1, tw)), p = t * t * (3 - 2 * t) * (1 - n);
  const o = nightColour(n), full = [(o & 255) / 255, ((o >> 8) & 255) / 255, ((o >> 16) & 255) / 255];
  const ov = Math.max(0, Math.min(1, overcast));
  // le sottrazioni si compongono come (1 - a)(1 - b)
  return [0, 1, 2].map((k) => 1 - (1 - Math.min(1, PINK[k] * p + full[k])) * (1 - OVERCAST[k] * ov));
}

// [§9.103, segnalazione dell'autore] La parte del colore sottratto che non e'
// notte: il rosa di alba e tramonto e il grigio del cielo coperto. Le luci
// tolgono solo la notte e lasciano questa: prima toglievano tutto, e nel
// tramonto (rosso, cioe' verde e blu sottratti) la macchia di luce tornava
// ai colori del giorno e in mezzo al rosso sembrava verde.
export function skyTint(night, tw, overcast = 0) {
  const n = Math.max(0, Math.min(1, night));
  const t = Math.max(0, Math.min(1, tw)), p = t * t * (3 - 2 * t) * (1 - n);
  const ov = Math.max(0, Math.min(1, overcast));
  return [0, 1, 2].map((k) => 1 - (1 - PINK[k] * p) * (1 - OVERCAST[k] * ov));
}

// Fuochi che illuminano la notte [C, manager Draw_End, superficie `nite`]:
// [x, y, scala] dello sprite arealight, nell'ordine dei with(...).
// [§9.333, segnalazione dell'autore: "gli incendi nel campo coltivato e nel
// centro alleato non rischiarano il filtro notte"] la lista dell'originale
// non aveva il centro e il campo, ne' gli edifici che bruciano aggiunti dopo
// (il monastero §9.11, gli edifici nemici nuovi §9.43, il cantiere §9.45, il
// campo da seminare §9.237): ora c'e' ogni edificio che puo' prendere fuoco
// (siege.js FIRE_HIT), e anche i gemelli del blu nella partita a due
// (p2_casa, p2_centro: twinName, §9.155). La scala va con la misura delle
// fiamme (effects.js FIRE): il centro come la caserma, il campo come la
// casa, il monastero il doppio.
const BUILDING_LIGHTS = [
  ["casa", 3], ["barn", 3], ["magazzino", 3], ["caserma", 4], ["stalla", 4],
  ["enemy_house", 3], ["enemy_stalla", 4], ["enemy_caserma", 4], ["o_box1", 2], ["o_box2", 2],
  ["centro", 4], ["campo", 3], ["enemy_centro", 4], ["enemy_campo", 3], ["enemy_campo_fond", 3],
  ["enemy_magazzino", 3], ["enemy_mulino", 3], ["enemy_cantiere", 3], ["monastero", 8],
];

export const FARO_LIGHT = 9; // §9.293
export function nightLights(w) {
  const out = [], f = w.g.frame;
  const flicker = (i) => 0.15 * dsin(i.x + f * 0.17);
  for (const n of ["flameqq", "firestarter", "firestarter_small"]) {
    for (const i of w.all(n)) if (i.alive && !i.veiled) out.push([i.x, i.y, 3 + flicker(i)]); // §9.211: la torcia del palo velato no
  }
  const twins = w.mp && w.mp.twins; // §9.333: gli edifici del blu
  for (const [n, base] of BUILDING_LIGHTS) {
    for (const name of twins && twins.has(n) ? [n, twinName(n)] : [n]) {
      for (const i of w.all(name)) {
        // il danno fa crescere la luce fino a +1; fra 0 e 1 perche' il
        // cantiere nemico (§9.45) puo' avere la vita sopra o sotto quella piena
        if (i.alive && i.onfire === 1) out.push([i.x, i.y, base + Math.max(0, Math.min(1, 1 - i.life / i.slife)) + flicker(i)]);
      }
    }
  }
  // [§9.104, richiesta dell'autore] le fiaccole sulle case (props.js), al
  // posto delle finestre accese (§9.84: una luce sul tetto di due case su
  // tre, sembravano tende con la luce dentro); si accendono nella notte che
  // scende, non con la casa in fiamme (la luce e' gia' quella del fuoco)
  const lit = Math.max(0, Math.min(1, (w.g.night - 0.3) / 0.5));
  if (lit > 0) {
    for (const i of w.all("fiaccola_casa")) {
      if (!i.alive || i.visible === false || !i.casa || i.casa.onfire === 1) continue;
      out.push([i.x, i.y, (0.7 + 0.04 * dsin(f * 0.17 + i.id)) * lit]);
    }
  }
  // [§9.293] la lanterna del faro: come le fiaccole, si accende con la notte
  // che scende (lit); [richiesta dell'autore: "dovrebbe fare una luce bella
  // ampia"] FARO_LIGHT volte lo sprite della luce (191 px): arriva fino alla
  // base del faro, 603 px sotto la lanterna
  if (lit > 0) for (const i of w.all("faro")) if (i.alive && i.lantern) out.push([i.lantern[0], i.lantern[1], (FARO_LIGHT + 0.3 * dsin(f * 0.17 + i.id)) * lit]);
  for (const i of w.all("flameqq_small")) if (i.alive) out.push([i.x, i.y, 2]);
  for (const i of w.all("flameqq_nosmoke")) if (i.alive) out.push([i.x, i.y, 3]);
  for (const i of w.all("fire_bullet")) if (i.alive) out.push([i.x, i.y, 1]);
  // il fante che accende la freccia incendiaria
  for (const i of w.all("ally_infantry")) if (i.alive && i.action === 6 && i.step !== 2) out.push([i.x, i.y - 67, 1]);
  return out;
}
