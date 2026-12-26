// [§9.371, richiesta dell'autore] I trofei: gli obiettivi per "platinare" il
// gioco. Qui l'elenco, i contatori della partita e quello che resta nel
// browser; il disegno (la pagina del menu e gli avvisi in basso a destra) e'
// in trophyui.js, i testi in texts.js.
//
// Regole (decisioni dell'autore):
// - contano il tutorial, la campagna e le schermaglie contro la CPU; non le
//   mappe dell'editor, la partita a due e la rete (il platino non deve
//   dipendere da un'altra persona);
// - una partita in cui si usa un trucco (V + Alt, la nebbia) non da' piu'
//   trofei, neanche salvata e ricaricata (g.tr.off);
// - i trofei del livello 10 arrivano col livello.
//
// I contatori della partita stanno in g.tr: si salvano con lei, ma sono
// fuori dall'impronta della partita in rete (snapshot.js UI_GLOBALS). Un
// salvataggio di prima dei trofei non li ha: la partita vale per i
// completamenti e per i totali, non per le sfide, di cui non si sa com'e'
// andata finora (g.tr.part).

import { dhypot } from "./dmath.js"; // §9.152
import { isSkirmish, elapsed, SK_ROOMS, SK_OPTIONS } from "./skirmish.js";

const KEY = "535.trophies";
const VERSION = 1;

export const GRADES = ["bronze", "silver", "gold", "platinum"];
const STYLES = SK_OPTIONS.style.values.filter((s) => s !== "random");
export const LEVELS_N = 9; // i livelli della campagna coi trofei (10: col livello)

// Le soglie, da tarare giocando
export const TR = {
  lvl02Lost: 10,        // livello 2: meno di tanti soldati persi
  lvl03Life: 0.75,      // livello 3: il monastero mai sotto questa parte della vita
  kills: [100, 1000],
  fires: 25,
  pop: 99,
  fast: 15 * 60,        // schermaglia lampo: secondi
};

// L'elenco: id (non si cambia: e' la chiave del salvataggio), tab (la pagina),
// grade, icon, name e desc (testi inglesi, chiavi di texts.js; vars i
// segnaposto), own: il nome e' dell'autore e resta uguale in tutte le lingue;
// need e count(stat): l'avanzamento; secret: nascosto finche' non si ottiene;
// level: del livello della campagna, nascosto finche' non e' sbloccato.
// I nomi senza `own` sono provvisori: l'autore ci sta pensando.
const LEVEL_NAMES = ["Shove the sun aside", "A long walk", "The monastery", "Crossing a bridge", "The siege",
  "One hundred towers", "Fog", "Raiders on the Storm", "King of Two Hills"];
const CHALLENGES = [
  ["silver", "ico_box", "Destroy every chest before escaping the city"],
  ["silver", "ico_guerriero", "Free the 7 villages losing fewer than {n} soldiers", { n: TR.lvl02Lost }],
  ["gold", "ico_chiesa", "Never let the monastery fall below {n}% of its life", { n: TR.lvl03Life * 100 }],
  ["silver", "ico_ponte", "Destroy the enemy camp in the north-east too"],
  ["gold", "ico_ariete", "Conquer the city without losing any siege engine"],
  ["silver", "ico_torre", "Win with all the towers recovered"],
  ["gold", "ico_tiro_furtivo", "Reach the top without ever being seen"],
  ["silver", "ico_gold", "Plunder all the gold of the castle by the mines"],
  ["gold", "ico_bandiera", "Hold both passes for 15 minutes at the first attempt"],
];
export const TROPHIES = [
  { id: "tutorial", tab: 0, grade: "bronze", icon: "ico_omino", name: "Tutorial", desc: "Destroy the three enemy bases of the tutorial" },
  ...LEVEL_NAMES.map((name, k) => ({ id: "lvl0" + (k + 1), tab: 0, grade: "bronze", icon: "ico_attacco", name,
                                     desc: "Complete level {n}", vars: { n: k + 1 }, level: k + 1 })),
  ...CHALLENGES.map(([grade, icon, desc, vars], k) => ({ id: "lvl0" + (k + 1) + "_plus", tab: 0, grade, icon,
                                                         name: "Level {n}: challenge", nameVars: { n: k + 1 }, desc, vars, level: k + 1 })),
  { id: "sk_win", tab: 1, grade: "bronze", icon: "ico_catapulta", name: "Spaccamacchine", own: true, desc: "Win a skirmish against the CPU" },
  { id: "sk_maps", tab: 1, grade: "silver", icon: "ico_view_small", name: "Farflung", own: true, desc: "Win a skirmish on each of the {n} maps",
    vars: { n: SK_ROOMS.length }, need: SK_ROOMS.length, count: (s) => s.maps.length },
  { id: "sk_styles", tab: 1, grade: "silver", icon: "ico_sk_equilibrio", name: "Every style", desc: "Defeat each of the {n} CPU styles",
    vars: { n: STYLES.length }, need: STYLES.length, count: (s) => s.styles.length },
  { id: "sk_hard", tab: 1, grade: "silver", icon: "ico_difesa", name: "The hard way", desc: "Win a skirmish on Hard or above" },
  { id: "sk_rigged", tab: 1, grade: "gold", icon: "ico_lock", name: "Against the odds", desc: "Win a skirmish against the Rigged CPU" },
  { id: "sk_spartan", tab: 1, grade: "gold", icon: "ico_picchiere", name: "Spartan",
    desc: "Win a skirmish on Hard or above, with low resources and a population limit of 50" },
  { id: "sk_open", tab: 1, grade: "silver", icon: "ico_casa", name: "Open city", desc: "Win a skirmish without building towers, walls or fortresses" },
  { id: "sk_fast", tab: 1, grade: "silver", icon: "ico_cavaliere", name: "Lightning war", desc: "Win a skirmish in less than {n} minutes", vars: { n: TR.fast / 60 } },
  { id: "kills_100", tab: 1, grade: "bronze", icon: "ico_guerriero", name: "Asasino", own: true, desc: "Kill {n} enemies", vars: { n: TR.kills[0] },
    need: TR.kills[0], count: (s) => s.kills },
  { id: "kills_1000", tab: 1, grade: "silver", icon: "ico_guerriero", name: "A thousand enemies", desc: "Kill {n} enemies", vars: { n: TR.kills[1] },
    need: TR.kills[1], count: (s) => s.kills },
  { id: "fires", tab: 1, grade: "bronze", icon: "ico_wood", name: "Piromane", own: true, desc: "Set {n} enemy buildings on fire", vars: { n: TR.fires },
    need: TR.fires, count: (s) => s.fires },
  { id: "pop", tab: 1, grade: "bronze", icon: "ico_multi", name: "Alla faccia della denatalità", own: true, desc: "Reach a population of {n}", vars: { n: TR.pop } },
  { id: "spoon", tab: 1, grade: "bronze", icon: "ico_catapulta", name: "Mo je faccio er cucchiaio", own: true,
    desc: "Destroy an enemy castle with a catapult, firing over its walls" },
  { id: "no_losses", tab: 1, grade: "silver", icon: "ico_chiesa", name: "Not one less", desc: "Win a game without losing a single unit", secret: true },
  { id: "platinum", tab: 1, grade: "platinum", icon: "ico_trofeo", name: "Platinum", desc: "Earn all the other trophies" },
];
export const byId = new Map(TROPHIES.map((t) => [t.id, t]));

// [Richiesta dell'autore] "???" nella pagina: i segreti, e quelli di un
// livello della campagna non ancora sbloccato (`unlock`, progress.js: vinto
// il precedente o col codice del lucchetto). Quelli ottenuti si vedono sempre
export const isHidden = (t, p, unlock) => !p.got[t.id] && (!!t.secret || (!!t.level && t.level > Math.max(1, unlock || 1)));

// ------------------------------------------------- quello che resta nel browser
// { v, got: { id: data }, fresh: [id non ancora mostrati], stat }
const emptyStat = () => ({ kills: 0, fires: 0, maps: [], styles: [] });
export function loadTrophies() {
  const out = { v: VERSION, got: {}, fresh: [], stat: emptyStat() };
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null");
    if (d && d.v === VERSION) {
      for (const [id, at] of Object.entries(d.got || {})) if (byId.has(id)) out.got[id] = at;
      out.fresh = (d.fresh || []).filter((id) => out.got[id]);
      const s = d.stat || {};
      for (const k of ["kills", "fires"]) if (Number.isFinite(s[k]) && s[k] > 0) out.stat[k] = s[k];
      if (Array.isArray(s.maps)) out.stat.maps = s.maps.filter((m) => SK_ROOMS.includes(m));
      if (Array.isArray(s.styles)) out.stat.styles = s.styles.filter((m) => STYLES.includes(m));
    }
  } catch (e) { /* storage non disponibile o dati rovinati: si riparte da zero */ }
  return out;
}
// (due schede aperte: si unisce con quello che c'e' gia', un trofeo ottenuto
// nell'altra non si perde)
function saveTrophies(p) {
  const old = loadTrophies(), join = (a, b) => [...new Set([...a, ...b])];
  p.got = { ...p.got, ...old.got };
  for (const k of ["kills", "fires"]) p.stat[k] = Math.max(p.stat[k], old.stat[k]);
  for (const k of ["maps", "styles"]) p.stat[k] = join(old.stat[k], p.stat[k]);
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* vale solo per questa sessione */ }
}
export const earnedCount = (p) => TROPHIES.filter((t) => p.got[t.id]).length;

// ------------------------------------------------------------- la partita
export const newTally = () => ({ off: 0, part: 0, won: 0, lost: 0, soldiers: 0, siege: 0, fort: 0, seen: 0, low: 0, broke: 0, pRun: 0 });

// Le mura (di pietra e di legno, vecchie e nuove), torrette e porte comprese
const OLD_WALLS = ["mura_ori", "mura_vert", "porta_ori", "porta_vert"];
const FORTS = ["torre", "torre_fond", "castello", "castello_fond"];
const isWall = (i) => i.parents.includes("cinta") || OLD_WALLS.includes(i.object.replace(/^enemy_/, ""));
const FIELD = /campo/;
// c'e' un muro nemico fra (x1, y1) e (x2, y2)? (la maschera, un punto ogni 8 px)
export function wallBetween(w, x1, y1, x2, y2) {
  const n = Math.max(1, Math.ceil(dhypot(x2 - x1, y2 - y1) / 8));
  const names = ["cinta", ...OLD_WALLS.map((o) => "enemy_" + o)].filter((o) => w.number(o) > 0);
  for (let k = 0; k <= n; k++) {
    const x = x1 + ((x2 - x1) * k) / n, y = y1 + ((y2 - y1) * k) / n;
    for (const o of names) {
      const i = w.instancePosition(x, y, o);
      if (i && i.object.startsWith("enemy_") && !i.object.endsWith("_fond")) return true;
    }
  }
  return false;
}

// I trofei che da' una vittoria: t i contatori della partita, stat i totali
// (gia' aggiornati con questa vittoria)
export function victoryTrophies(w, t) {
  const g = w.g, room = w.room, out = [], full = !t.part;
  if (room === "match") out.push("tutorial");
  const m = /^lvl0(\d)$/.exec(room);
  if (m) {
    out.push(room);
    const plus = {
      lvl01: () => w.number("o_box1") + w.number("o_box2") === 0,
      lvl02: () => full && t.soldiers < TR.lvl02Lost,
      lvl03: () => full && !t.low,
      lvl04: () => !!(g.l4 && g.l4.north),
      lvl05: () => full && t.siege === 0,
      lvl06: () => !!(g.l6 && g.l6.towers > 0 && g.l6.towersOk >= g.l6.towers),
      lvl07: () => full && !t.seen,
      lvl08: () => !!(g.l8 && g.l8.goldN > 0 && g.l8.goldLeft === 0),
      lvl09: () => full && !t.broke,
    }[room];
    if (plus && plus()) out.push(room + "_plus");
  }
  if (isSkirmish(room) && g.sk) {
    const S = g.sk, hard = S.difficulty === "hard" || S.difficulty === "rigged";
    out.push("sk_win");
    if (hard) out.push("sk_hard");
    if (S.difficulty === "rigged") out.push("sk_rigged");
    if (hard && S.resources === "low" && S.pop === 50) out.push("sk_spartan");
    if (full && !t.fort) out.push("sk_open");
    if (elapsed(g) < TR.fast) out.push("sk_fast");
  }
  // (non nel livello 7: l'arciere e' solo, e morto lui si perde)
  if (full && t.lost === 0 && room !== "lvl07") out.push("no_losses");
  return out;
}

// La partita in corso. on: questa partita puo' dare trofei (app.js); show(id):
// l'avviso. I metodi li chiamano app.js e, dai comportamenti, world.hooks.
export class Trophies {
  constructor(w, { on = true, show = () => {} } = {}) {
    this.w = w;
    this.on = on;
    this.show = show;
    this.p = loadTrophies();
    this.dirty = false;
    this.ticks = 0;
  }

  // i contatori della partita (un salvataggio di prima dei trofei: part)
  get t() {
    const g = this.w.g;
    if (!g.tr) g.tr = { ...newTally(), part: 1 };
    return g.tr;
  }

  get live() { return this.on && !this.t.off; }

  // un trucco: questa partita non da' piu' trofei (true: la prima volta)
  cheated() {
    if (!this.live) return false;
    this.t.off = 1;
    return true;
  }

  earn(id) {
    if (this.p.got[id]) return;
    this.p.got[id] = Date.now();
    this.p.fresh.push(id);
    this.save();
    this.show(id);
    if (id !== "platinum" && TROPHIES.every((t) => t.id === "platinum" || this.p.got[t.id])) this.earn("platinum");
  }

  // l'avviso e' stato visto (se no torna alla prossima pagina: chi vince ed
  // esce subito lo ritrova nel menu)
  seen(id) {
    this.p.fresh = this.p.fresh.filter((f) => f !== id);
    this.save();
  }

  save() { saveTrophies(this.p); this.dirty = false; }
  flush() { if (this.dirty) this.save(); }

  // un totale che cresce: i trofei a contatore arrivati alla soglia
  counted() {
    this.dirty = true;
    for (const t of TROPHIES) if (t.need && !this.p.got[t.id] && t.count(this.p.stat) >= t.need) this.earn(t.id);
  }

  // un'istanza distrutta (world.destroy): conta solo chi e' arrivato a vita 0
  destroyed(i) {
    if (!(i.life <= 0) || !this.live) return;
    if (i.parents.includes("enemy_unit")) { this.p.stat.kills++; this.counted(); return; }
    if (!i.parents.includes("ally_unit")) return;
    const t = this.t;
    t.lost++;
    if (i.parents.includes("ally_militare")) t.soldiers++;
    if (i.object === "ally_ariete" || i.object === "ally_catapulta") t.siege++;
  }

  // una freccia incendiaria su un edificio (siege.js fireBullet): ognuno una
  // volta sola, anche se si spegne e riprende; non i campi ne' i pezzi di
  // palizzata (uno steccato varrebbe da solo tutto il trofeo)
  ignited(o) {
    if (o.trBurnt || !this.live || !o.parents.includes("enemy_build") || isWall(o) || FIELD.test(o.object)) return;
    o.trBurnt = 1;
    this.p.stat.fires++;
    this.counted();
  }

  // il sasso `b` di una catapulta del giocatore ha distrutto l'edificio `o`
  stoneKill(o, b) {
    if (o.object === "enemy_castello" && this.live && wallBetween(this.w, b.xstart, b.ystart, b.x, b.y)) this.earn("spoon");
  }

  // un nemico ha visto l'arciere del livello 7 (stealth.js spotted)
  spotted() { if (this.on) this.t.seen = 1; }

  // a ogni passo
  step() {
    if (!this.live) return;
    const w = this.w, g = w.g, t = this.t;
    if (this.dirty && ++this.ticks % 600 === 0) this.save();
    if (g.pop >= TR.pop) this.earn("pop");
    if (w.room === "lvl03" && g.l3 && g.l3.phase === 2 && g.l3.slife > 0 && g.l3.life < g.l3.slife * TR.lvl03Life) t.low = 1;
    if (w.room === "lvl09" && g.l9) {
      if (t.pRun && !g.l9.pRun) t.broke = 1;
      t.pRun = g.l9.pRun ? 1 : 0;
    }
    if (!t.fort && isSkirmish(w.room) && w._stepNo % 30 === 0) {
      // ([§9.375] le mura che da' la mappa non contano: given, cinta.js)
      t.fort = +(FORTS.some((o) => w.number(o) > 0) || [...w.all("cinta")].some((i) => !i.object.startsWith("enemy_") && !i.given)
        || OLD_WALLS.some((o) => w.number(o) > 0));
    }
    if (!t.won && w.number("victory_manager") > 0) {
      t.won = 1;
      if (isSkirmish(w.room) && g.sk) {
        const s = this.p.stat;
        if (!s.maps.includes(w.room)) s.maps.push(w.room);
        if (STYLES.includes(g.sk.style) && !s.styles.includes(g.sk.style)) s.styles.push(g.sk.style);
      }
      for (const id of victoryTrophies(w, t)) this.earn(id);
      this.counted();
      this.flush();
    }
  }
}
