// Il menu principale [C, enemy_manager_menu: Create, Alarm_0, Step_End,
// Draw_GUI, Mouse_GlobalLeftReleased, KeyPress_Escape] e le nuvole di
// nebbia che lo attraversano (fog_controller, fog01). Nomi originali.
//
// - Schermata iniziale: logo, "Play the tutorial" (match) e "Campaign -
//   Collapse", firma e versione in basso.
// - Campagna (global.campagna=1): la mappa `mappa_camp`, l'elenco dei 10
//   livelli a sinistra, la storia del livello sotto il puntatore in basso,
//   il pulsante indietro e il lucchetto. Si gioca cliccando il livello.
// - Lucchetto (sblocco=1): cinque rotelle 0-9 (meta' alta +1, meta' bassa
//   -1) e "Unlock level": un codice giusto (quelli che la vittoria di ogni
//   livello mostra) sblocca il livello, uno sbagliato fa lampeggiare le
//   cifre di rosso.
// - Dietro, la battaglia: le unita' della room si attaccano a ondate (ogni
//   9000 passi, la prima dopo 120) e la nebbia passa.
//
// - [Fase 4] "Load game": le partite salvate di ogni room (save.js, una per
//   room, con la data) e "Load from file"; "Full screen" (dove il browser
//   lo permette).
//
// [Decisioni dell'autore, §0.14/§0.15] lo sblocco e' persistente e parte da
// 1 (l'originale lo rimetteva a 2 a ogni apertura del menu); i livelli 3-10
// erano nell'elenco "in arrivo" (non giocabili): [richiesta dell'autore]
// ora l'elenco mostra solo i livelli sbloccati e giocabili. [§3.20, testi]
// i testi passano da tr().
//
// [Richiesta dell'autore] i quattro pulsanti della schermata iniziale in
// colonna, alti uguali (titleButtons).
//
// [§9.157, richiesta dell'autore] la schermata iniziale: "Play the
// tutorial", "Single player" (dentro: la campagna, la schermaglia e, dal
// §9.180, l'editor di mappe),
// "Multiplayer" (dentro: "Create game", la schermaglia per la partita
// online, e "Join game", il pannello per il codice ricevuto), "Load game".
// [§9.208, richiesta dell'autore] ora: "Single player" (dentro: il tutorial,
// la campagna, la schermaglia), "Multiplayer", "Load game", "Map editor".

import { c, makeColourRgb, mergeColour } from "./colours.js";
import { tr, getLanguage } from "./i18n.js";
import { slotInfo, SAVE_ROOMS } from "./save.js";
import { fullscreenAvailable } from "./fullscreen.js";
import { saveUnlock } from "./progress.js";
import { audio } from "./audio.js"; // §9.168
import { irandomRange } from "./gm.js";
import { SK_MAPS, SK_OPTIONS, loadSkirmish, saveSkirmish, optionLabel } from "./skirmish.js";
import { userMapList, loadUserMap, openUserFile, playUserMap, registerImage, coverImage, skForMap, fixedBy, isFixed, lastUserMap,
         rememberUserMap } from "./skuser.js"; // §9.190
import { Particles, partType } from "./particles.js";
import { datan2, dcos, dhypot, dsin } from "./dmath.js"; // §9.152
import { vrand } from "./rng.js"; // §9.152
import { drawTrophyPage, trophyHit } from "./trophyui.js"; // §9.371
import { loadTrophies } from "./trophies.js";

export const LEVELS = ["Shove the sun aside", "A long walk", "The monastery", "Crossing a bridge", "The siege",
  "One hundred towers", "Fog", "Raiders on the Storm", "King of Two Hills", "The last day"]; // §9.262: l'8; §9.274: il 9
const ROOMS = { 1: "lvl01", 2: "lvl02", 3: "lvl03", 4: "lvl04", 5: "lvl05", 6: "lvl06", 7: "lvl07", 8: "lvl08", 9: "lvl09" }; // lvl06: §9.101; lvl07: §9.178; lvl08: §9.259; lvl09: §9.274
export const STORY = {
  1: "It's over. Someone betrayed our city and guided the enemy to a secret entrance. They claimed to come here to bring back the glory of the old empire, but they brought back only death and destruction. We must find our way out to survive and start a resistance.",
  2: "An army of survivors makes its way out of the city into the hills. Their priority is to free the citizens imprisoned by the invaders.",
  // [§9.24] scritto per il porting: il livello 3 e' nuovo (§9.11)
  3: "The soldiers are alone, far from home. The invaders are seeking one last stronghold to conquer: if that falls too, there will be no one left to stop them.",
  // [§9.52] scritto per il porting, da rivedere con l'autore
  4: "The road to the invaders' town is cut by a river, and its only bridge lies in ruins. It must be rebuilt under the raids of an enemy camp: beyond the river, the enemy is waiting.",
  // [§9.76] scritto per il porting dalla regia dell'autore, da rivedere con lui
  5: "The invaders struck right outside our town, but the attack broke against our soldiers. Chasing the survivors we reached their city: mighty walls, watchtowers, and no way in without siege engines. The only stone nearby lies in the ruins of an ancient acropolis.",
  // [§9.101] scritto per il porting dalla regia dell'autore, su sua richiesta
  6: "The invaders' city has fallen, and the road home crosses the City of a Hundred Towers. We find it in ruins: its garrison is dead, its armory looted, its towers crumbling. Enemy patrols still roam the streets, and a great column is marching to cross the eastern bridge. The citizens have only their bows left: with them, and with their towers, they must hold.",
  // [§9.178] scritto per il porting dalla regia dell'autore, da rivedere con lui
  7: "The column has been stopped, but the road home is lost in a fog that should not be there in this season. Alone and cut off from the others, an archer must slip past the enemy patrols, find the siege engines the invaders have seized and open the gates of their city.",
  // [§9.260] scritto per il porting dalla regia dell'autore, da rivedere con
  // lui ([§9.262] la nebbia e la tempesta)
  8: "The fog has not lifted, and now a storm rages over the valley. Blinded by the mist, our soldiers can no longer farm, cut wood or find the mines, and the last stores are running out. All around lie the invaders' fields, storehouses and mines: the only way not to starve is to raid them, all the way to their base in the south.",
  // [§9.274] scritto per il porting dalla trama dell'autore, da rivedere con lui
  9: "Two mountain passes command every road through these lands: whoever holds them controls the whole region, and now the invaders hold both. Their towers have stood on the passes for some time already. With the siege engines we brought, our army must tear them down, raise towers of its own and keep both passes long enough to win the region back.",
};
// i codici del lucchetto [C, Mouse_GlobalLeftReleased]: livello -> cifre
export const CODES = { 2: [4, 9, 2, 1, 7], 3: [5, 8, 4, 2, 1], 4: [9, 3, 0, 7, 6], 5: [1, 2, 7, 9, 4], 6: [8, 0, 6, 5, 3],
                7: [0, 7, 3, 6, 0], 8: [7, 6, 3, 0, 8], 9: [3, 5, 1, 6, 0], 10: [2, 1, 9, 4, 7] };
const DARKRED = makeColourRgb(139, 0, 0);
// [Richiesta dell'autore] nell'elenco solo i livelli sbloccati e giocabili:
// niente piu' livelli bloccati ne' "in arrivo"
const shownLevel = (g, n) => !!ROOMS[n] && (n === 1 || g.unlock > n - 1);
const shownCount = (g) => LEVELS.reduce((m, _, k) => (shownLevel(g, k + 1) ? k + 1 : m), 0);
const WHEEL_X = [-240, -120, 0, 120, 240];

const inRect = (x, y, x1, y1, x2, y2) => x > x1 && y > y1 && x < x2 && y < y2;

// [Richiesta dell'autore] i pulsanti della schermata iniziale in una
// colonna, tutti alti BTN_H: "Play the tutorial", "Campaign - Collapse",
// "Load game" (prima in alto a destra) e "Full screen" (prima in alto a
// sinistra, solo dove il browser lo permette). L'ultimo finisce a 100 px
// dal fondo, dove finiva "Campaign - Collapse". [x1, y1, x2, y2] per chiave.
// [§9.119, richiesta dell'autore] "Full screen" non piu' nella colonna (con
// la schermaglia c'era "traffico"): un pulsante tondo in alto a destra col
// simbolo, come quelli della campagna (indietro, lucchetto). full: [x, y, r].
// [§9.157, richiesta dell'autore] la colonna ha tre pagine (i.page): il
// titolo ("Play the tutorial", "Single player", "Multiplayer", "Load
// game"), "Single player" (la campagna e la schermaglia) e "Multiplayer"
// ("Create game": la schermaglia per la partita online; "Join game": il
// pannello per il codice ricevuto). [§9.158, decisione dell'autore] Nelle
// due pagine interne "Indietro" e' il cerchio in alto a destra, subito a
// sinistra di quello dello schermo intero (back: [x, y, r]; senza schermo
// intero al suo posto, come nella campagna). [§9.300, richiesta
// dell'autore] "il tasto indietro spostiamolo in basso a destra,
// simmetricamente a quello in alto a destra del fullscreen", poi "anzi fai
// una cosa, metti in basso anche quello del fullscreen, per cui sposta un
// po' a sinistra quello di indietro per fargli posto": tutti e due in basso
// a destra, lo schermo intero nell'angolo (50 px dal bordo destro e dal
// fondo), "Indietro" 70 px a sinistra. Ogni colonna finisce a 100 px
// dal fondo; il logo resta dove sta col titolo (top: l'alto della colonna
// del titolo).
const BTN_W = 400, BTN_H = 70, BTN_GAP = 20;
const FULL_BTN = [50, 50, 30]; // dal bordo destro, dal fondo (§9.300; prima dall'alto), raggio
// [§9.208, richiesta dell'autore] il tutorial e' in "Single player", primo,
// sopra la campagna; l'editor di mappe e' nella colonna del titolo, in fondo
// [§9.284, richiesta dell'autore] "Credits" sotto l'editor: la sua pagina
// non ha pulsanti, solo il testo dei crediti (drawCredits) e "Indietro"
const MENU_PAGES = {
  title: ["single", "multi", "load", "editor", "credits"],
  credits: [],
  trophies: [], // §9.371: la pagina dei trofei (trophyui.js)
  single: ["tutorial", "campaign", "skirmish"],
  multi: ["create", "join"],
};
const BTN_LABEL = { tutorial: "Play the tutorial", single: "Single player", multi: "Multiplayer", load: "Load game",
                    campaign: "Campaign - Collapse", skirmish: "Skirmish", editor: "Map editor", credits: "Credits",
                    create: "Create game", join: "Join game" };
export const MENU_LABELS = Object.values(BTN_LABEL); // (per la prova delle traduzioni)
const colTop = (H, n) => H - 100 - n * BTN_H - (n - 1) * BTN_GAP;
function titleButtons(W, H, page = "title") {
  const keys = MENU_PAGES[page] || MENU_PAGES.title;
  const first = colTop(H, keys.length);
  const out = { top: colTop(H, MENU_PAGES.title.length), keys };
  keys.forEach((k, n) => {
    const y = first + n * (BTN_H + BTN_GAP);
    out[k] = [W / 2 - BTN_W / 2, y, W / 2 + BTN_W / 2, y + BTN_H];
  });
  // [§9.300] in basso a destra tutti e due: lo schermo intero nell'angolo,
  // "Indietro" subito a sinistra (o nell'angolo, senza schermo intero)
  out.full = fullscreenAvailable() ? [W - FULL_BTN[0], H - FULL_BTN[1], FULL_BTN[2]] : null;
  const side = [W - FULL_BTN[0] - (out.full ? 70 : 0), H - FULL_BTN[1], FULL_BTN[2]];
  out.back = page === "title" ? null : side;
  // [§9.371] i trofei: la coppa, nel titolo, al posto che nelle altre pagine
  // e' di "Indietro" (l'angolo da cui escono gli avvisi)
  out.trophies = page === "title" ? side : null;
  return out;
}
// [Fase 4] il pannello delle partite salvate
const ROW_H = 50, ROW_GAP = 12, PANEL_W = 640;
export function roomLabel(room, info = null) {
  if (room === "match") return tr("Tutorial");
  const n = { lvl01: 1, lvl02: 2, lvl03: 3, lvl04: 4, lvl05: 5, lvl06: 6, lvl07: 7, lvl08: 8, lvl09: 9 }[room];
  if (n) return n + ". " + tr(LEVELS[n - 1]);
  // [§9.190] le schermaglie col nome della mappa (prima la room, "sk_padus");
  // la mappa dell'editor col suo
  const sk = SK_MAPS.find((m) => m.room === room);
  if (sk) return tr("Skirmish") + ": " + tr(sk.name);
  if (room === "custom") return tr("Skirmish") + ": " + ((info && info.name) || tr("Untitled map"));
  return room;
}
// L'etichetta dello slot di una room (livello e data), o null se e' vuoto;
// anche nel menu di pausa (pause.js, §9.39)
export function slotLabel(room) {
  const info = slotInfo(room);
  if (!info) return null;
  let date = "";
  try { date = new Date(info.date).toLocaleString(getLanguage(), { dateStyle: "short", timeStyle: "short" }); } catch (e) { /* data non valida */ }
  return roomLabel(room, info) + "  -  " + date;
}
function loadRows(W, H) {
  const rows = [];
  for (const room of SAVE_ROOMS) {
    const label = slotLabel(room);
    if (label) rows.push({ label, action: "slot", room });
  }
  if (!rows.length) rows.push({ label: tr("No saved games"), action: null });
  rows.push({ label: tr("Load from file"), action: "file" });
  rows.push({ label: tr("Back"), action: "back" });
  const total = rows.length * ROW_H + (rows.length - 1) * ROW_GAP;
  let y = Math.max(140, (H - total) / 2);
  const x1 = W / 2 - PANEL_W / 2 + 30, x2 = W / 2 + PANEL_W / 2 - 30;
  for (const r of rows) { Object.assign(r, { x1, y1: y, x2, y2: y + ROW_H }); y += ROW_H + ROW_GAP; }
  return rows;
}

// [§9.118] La schermata della schermaglia. [§9.121, disegno dell'autore]
// A sinistra un riquadro solo: la foto della mappa, sotto il nome con le
// frecce per scorrere le mappe, sotto la descrizione (giustificata, §9.136). A destra i
// parametri in una griglia 3 x 3 di riquadri: in alto il titolo, al centro
// l'icona del valore attuale fra due frecce, in basso il nome del valore.
// La meta' sinistra di un riquadro torna al valore prima, la destra passa a
// quello dopo. "Indietro" e' il cerchio in alto a destra (§9.120), "Inizia"
// in basso a destra. [§9.301, richiesta dell'autore] "Indietro" in basso a
// destra, sulla riga di "Inizia", come nel menu principale (§9.300);
// "Inizia" sotto la colonna centrale dei parametri, largo quanto lei. (Nella
// campagna "Indietro" e il lucchetto restano in alto a destra, §9.302.)
// [§9.131, richiesta dell'autore] Il riquadro della mappa finisce al bordo
// basso della terza fila dei parametri (prima arrivava fino a "Inizia"). La
// descrizione ci deve stare in tutte le lingue: skDescH e' l'altezza della
// piu' lunga nella lingua attuale (misurata in drawSkirmish, righe da 30 px)
// e, se manca posto, la foto si rimpicciolisce (3:2, centrata).
const SK_KEYS = () => Object.keys(SK_OPTIONS);
const skCardW = (W) => Math.min(440, W * 0.33);
let skDescH = 150, skDescKey = "";
export function skLayout(W, H, net = false) { // (export: §9.190, le prove nel browser)
  const top = 110, gap = 18;
  const lx1 = Math.max(30, W * 0.05), LW = skCardW(W);
  const ch = Math.min(200, (H - top - 120 - 2 * gap) / 3);
  // (su uno schermo basso, se la foto piu' piccola, 120 px, e la descrizione
  // non ci stanno, il riquadro scende quanto serve, fino a 40 px dal fondo)
  const bottom = Math.max(top + 3 * ch + 2 * gap, Math.min(H - 40, top + 20 + 120 + 80 + skDescH + 30));
  const rows = [];
  const card = { x1: lx1, y1: top, x2: lx1 + LW, y2: bottom };
  // 20 sopra la foto, 40 + 40 per il nome, la descrizione e 30 sotto
  let photoW = LW - 40, photoH = Math.round(photoW * 2 / 3);
  const room = bottom - top - 20 - 80 - skDescH - 30;
  if (photoH > room) { photoH = Math.max(120, Math.round(room)); photoW = Math.round(photoH * 1.5); }
  const px = lx1 + (LW - photoW) / 2;
  const photo = [px, top + 20, px + photoW, top + 20 + photoH];
  const nameY = photo[3] + 40;
  rows.push({ kind: "map", dir: -1, circle: [lx1 + 45, nameY, 22] });
  rows.push({ kind: "map", dir: 1, circle: [lx1 + LW - 45, nameY, 22] });
  const gx1 = card.x2 + 40, gx2 = W - 40;
  const cw = (gx2 - gx1 - 2 * gap) / 3;
  SK_KEYS().forEach((key, k) => {
    const cx = gx1 + (k % 3) * (cw + gap), cy = top + Math.floor(k / 3) * (ch + gap);
    rows.push({ kind: "opt", key, dir: -1, x1: cx, y1: cy, x2: cx + cw / 2, y2: cy + ch, card: [cx, cy, cx + cw, cy + ch] });
    rows.push({ kind: "opt", key, dir: 1, x1: cx + cw / 2, y1: cy, x2: cx + cw, y2: cy + ch, card: [cx, cy, cx + cw, cy + ch] });
  });
  // [§9.301] "Indietro" in basso a destra (prima in alto a destra), sulla
  // riga di "Inizia", allineato al bordo destro dei parametri; "Inizia"
  // sotto la colonna centrale dei parametri, largo quanto lei
  const back = [gx2 - 30, H - 72.5, 30];
  rows.push({ kind: "back", circle: back });
  // (nella partita online, §9.157: "Create game", che apre la sala d'attesa)
  const sx = gx1 + cw + gap;
  rows.push({ kind: "start", x1: sx, y1: H - 100, x2: sx + cw, y2: H - 45 });
  // [§9.190] sotto il riquadro della mappa "Apri un file": una mappa
  // dell'editor (.dvmap); [§9.192] anche nella partita online
  const fy = Math.min(H - 59, Math.max(H - 100, card.y2 + 14));
  rows.push({ kind: "file", x1: card.x1, y1: fy, x2: card.x2, y2: fy + 55 });
  return { rows, card, photo, nameY, descY: nameY + 40, cw, ch };
}
// il valore dopo (dir 1) o prima (dir -1) di un parametro
function stepValue(key, v, dir) {
  const vs = SK_OPTIONS[key].values, k = vs.indexOf(v);
  return vs[((k < 0 ? 0 : k) + dir + vs.length) % vs.length];
}
// [§9.190] le mappe della schermata: quelle del gioco (anche quelle "in
// arrivo") e, non nella partita online, quelle dell'editor (skuser.js: le
// voci del browser, lette all'apertura, e quelle aperte da file)
// ([§9.192] anche nella partita online: chi entra la riceve)
const skList = (i) => (!i.userMaps ? SK_MAPS : [...SK_MAPS, ...i.userMaps]);
// la mappa mostrata: indice in skList
const shownMap = (i) => Math.min(skList(i).length - 1, i.skMap ?? Math.max(0, SK_MAPS.findIndex((m) => m.room === i.sk.map)));
const mapAt = (i) => skList(i)[shownMap(i)];
const playable = (m) => !!m.room || (!!m.user && m.state === "ok" && m.sides); // §9.191: una partenza rossa e una blu
// [§9.156, decisione dell'autore] i parametri che valgono solo contro la CPU:
// in grigio (e fermi) nella schermaglia della partita online ([§9.157]
// i.skNet: "Multiplayer", "Create game")
const CPU_ONLY = new Set(["difficulty", "style"]);
const offline = (i, r) => !!i.skNet && r.kind === "opt" && CPU_ONLY.has(r.key);
// [§9.190] difficolta' e stile fissati dalla mappa dell'editor mostrata (le
// impostazioni della mappa, §9.184): in grigio col lucchetto, col valore
// della mappa
const userMapOf = (i) => { const m = mapAt(i); return m && m.user && m.state === "ok" ? m.map : null; };
// ([§9.311] e tutte le altre opzioni, se la mappa le fissa)
const locked = (i, r) => r.kind === "opt" && isFixed(userMapOf(i), r.key);
const held = (i, r) => offline(i, r) || locked(i, r);
const optValue = (i, key) => (isFixed(userMapOf(i), key) ? fixedBy(userMapOf(i), key) : i.sk[key]);
// [§9.232, richiesta dell'autore: "i giocatori possano giocare senza centro
// citta' volendo (in quel caso l'obiettivo di distruggere il centro citta'
// per vincere e' grayed out)"] su una mappa dell'editor senza un municipio
// per parte la vittoria Municipio e' in grigio: si vede (scorrendo i valori)
// ma non si gioca ("Inizia" spento, il perche' nella descrizione)
const noTownhall = (i, key, v) => key === "victory" && v === "townhall" && (() => { const m = mapAt(i); return !!m && !!m.user && m.state === "ok" && !m.halls; })();
const canStart = (i) => playable(mapAt(i)) && !noTownhall(i, "victory", optValue(i, "victory"));
// le misure dello sprite di un oggetto (il disegno delle mappe senza copertina)
const sizeOf = (w) => (o) => { const ob = w.objects[o], s = ob && ob.sprite && w.assets.sprites[ob.sprite]; return s ? [s.width, s.height] : [100, 100]; };
// la mappa dell'editor mostrata: letta (una volta) e la sua copertina in una
// texture (una per mappa, "__skcover_N")
let coverSeq = 0;
function showUser(i, w) {
  const m = mapAt(i);
  if (!m || !m.user) return;
  const cover = () => {
    if (m.state !== "ok" || m.cover) return;
    m.cover = "pending";
    coverImage(m.map, sizeOf(w)).then((src) => registerImage(w.assets, "__skcover_" + coverSeq++, src))
      .then((name) => { m.cover = name; }, (e) => { console.error(e); m.cover = "none"; });
  };
  if (m.state === "idle") loadUserMap(m, w.objects).then(cover); else cover();
}
// [§9.190] le mappe dell'editor del browser, all'apertura della schermata;
// se l'ultima scelta e' fra loro (e non si e' gia' scelta un'altra mappa) si
// mostra quella
function loadUserMaps(i, w) {
  i.userMaps = null;
  userMapList().then((list) => {
    if (!i.skmenu) return;
    const shown = mapAt(i), files = (i.userMaps || []).filter((e) => e.file);
    i.userMaps = [...list, ...files];
    if (shown && shown.user) i.skMap = SK_MAPS.length + i.userMaps.indexOf(shown);
    else if (i.skMap === null) {
      const k = list.findIndex((e) => e.id === lastUserMap());
      if (k >= 0) { i.skMap = SK_MAPS.length + k; showUser(i, w); }
    }
  });
}

export function enemyManagerMenu() {
  return {
    create(i, w) {
      const g = w.g;
      i.sprite_index = null;
      i.alarm.set(0, 120);
      // alarm[1]=9000 "arrivo prima wave": l'oggetto non ha un Alarm_1 [C]
      for (const [x, y] of [[3070, 650], [1100, 550], [1600, 1000], [2500, 950], [2080, 1630], [3100, 1500]]) {
        w.create("fog_controller", x, y);
      }
      i.testo = irandomRange(1, 8);
      // [Correzione decisa dall'autore, §3.20 n.73] l'originale partiva da
      // "null", che si leggeva nel riquadro: vuoto finche' non si tocca un
      // livello
      i.testo_c = "";
      i.testo_h = 0;
      if (g.campagna !== 1) g.campagna = 0;
      // [§9.157] page: la pagina della colonna (titleButtons); btnhover: il
      // pulsante sotto il puntatore; skNet: la schermaglia della partita
      // online; joinPanel: il pannello "Join game" (netgame.js joinMenu).
      // (Tornando dalla campagna si torna a "Single player")
      Object.assign(i, { page: g.campagna === 1 ? "single" : "title", btnhover: null,
                         sblocco: 0, c_indhover: 0, c_unlhover: 0, lvlhover: 0, lvlshown: 0,
                         comb: [0, 0, 0, 0, 0], combHover: null, sblocco_hover: 0, redamount: 0,
                         loadmenu: 0, loadrow: -1, fullhover: 0,
                         skmenu: 0, skrow: -1, sk: null, skNet: false, joinPanel: null }); // §9.118, §9.156-§9.157
    },
    // Alarm_0 [C]: le unita' ferme vanno contro il nemico piu' vicino
    alarm0(i, w) {
      const order = (from, to) => {
        if (!w.exists(to)) return;
        for (const u of w.all(from)) {
          if (u.action === 1 || u.action === 2 || u.action === 6) continue;
          const t = w.nearest(u.x, u.y, to);
          u.target_eu = t;
          u.dirox = t.x; u.diroy = t.y;
          if (from === "enemy_unit") { u.targetx = u.dirox; u.targety = u.diroy; }
          u.action = 1;
          u.warwork = 1;
          u.alarm.set(0, 15);
        }
      };
      order("enemy_unit", "ally_unit");
      order("ally_unit", "enemy_unit");
      i.alarm.set(0, 9000);
    },
    // Step_End [C]: le posizioni sotto il puntatore
    stepEnd(i, w) {
      const g = w.g, W = w.cam.cssW, H = w.cam.cssH, mx = w.input.x, my = w.input.y;
      g.sele = -1; // nel menu le unita' non si selezionano
      if (g.campagna === 0 && i.loadmenu === 0 && i.skmenu === 0 && !i.joinPanel) {
        const b = titleButtons(W, H, i.page);
        i.btnhover = b.keys.find((k) => inRect(mx, my, ...b[k])) || null;
        i.fullhover = +(!!b.full && dhypot(mx - b.full[0], my - b.full[1]) < b.full[2]);
        if (b.back && dhypot(mx - b.back[0], my - b.back[1]) < b.back[2]) i.btnhover = "back"; // §9.158
        if (b.trophies && dhypot(mx - b.trophies[0], my - b.trophies[1]) < b.trophies[2]) i.btnhover = "trophies"; // §9.371
        i.trhover = i.page === "trophies" ? trophyHit(W, H, i.trtab || 0, mx, my) : -1;
      } else {
        i.btnhover = null;
        i.fullhover = 0;
      }
      i.skrow = -1;
      if (g.campagna === 0 && i.skmenu === 1) {
        const L = skLayout(W, H, i.skNet);
        L.rows.forEach((r, k) => {
          if (r.kind === "start" && !canStart(i)) return; // una mappa non ancora fatta (§9.190: o non giocabile)
          if (held(i, r)) return; // §9.156, §9.190
          const on = r.circle ? dhypot(mx - r.circle[0], my - r.circle[1]) < r.circle[2] : inRect(mx, my, r.x1, r.y1, r.x2, r.y2);
          if (on) i.skrow = k;
        });
        skRainStep(i, L); // §9.121: la pioggia nel riquadro della pioggia
      }
      i.loadrow = -1;
      if (g.campagna === 0 && i.loadmenu === 1) {
        loadRows(W, H).forEach((r, k) => { if (r.action && inRect(mx, my, r.x1, r.y1, r.x2, r.y2)) i.loadrow = k; });
      }
      if (g.campagna === 1) {
        i.c_indhover = +inRect(mx, my, W - 80, 20, W - 20, 70);
        i.c_unlhover = +inRect(mx, my, W - 150, 20, W - 90, 70);
        // [Correzione decisa dall'autore, §3.20 n.74] l'originale lasciava
        // evidenziata l'ultima riga toccata anche col puntatore fuori
        // dall'elenco: ora l'evidenziazione (e il clic) segue il puntatore;
        // storia e segnaposto sulla mappa restano quelli dell'ultimo livello
        // toccato (lvlshown), cosi' la storia si legge scendendo col puntatore
        i.lvlhover = 0;
        for (let k = 1; k <= 10; k++) {
          if (inRect(mx, my, 30, 35 + 40 * k, i.listR || 290, 85 + 40 * k) && shownLevel(g, k)) i.lvlhover = k;
        }
        if (i.lvlhover > 0) i.lvlshown = i.lvlhover;
        i.combHover = null;
        i.sblocco_hover = 0;
        if (i.sblocco === 1) {
          WHEEL_X.forEach((dx, k) => {
            const x1 = W / 2 + dx - 50, x2 = W / 2 + dx + 50;
            if (inRect(mx, my, x1, H / 2 - 100, x2, H / 2)) i.combHover = [k, +1];
            if (inRect(mx, my, x1, H / 2, x2, H / 2 + 100)) i.combHover = [k, -1];
          });
          i.sblocco_hover = +inRect(mx, my, W / 2 - 170, H / 2 + 120, W / 2 + 170, H / 2 + 170);
        }
      }
      if (i.redamount > 0) i.redamount -= 0.03125;
    },
    keyPress27(i, w) {
      if (i.joinPanel) return; // (Esc lo chiude il pannello, netui.js)
      if (i.loadmenu === 1) { i.loadmenu = 0; return; }
      if (i.skmenu === 1) { i.skmenu = 0; return; } // §9.118
      if (w.g.campagna === 1) { if (i.sblocco === 0) w.g.campagna = 0; else i.sblocco = 0; return; }
      i.page = "title"; // §9.157: dalle pagine "Single player" e "Multiplayer"
    },
    globalLeftReleased(i, w) {
      const g = w.g, mx = w.input.x, my = w.input.y;
      // [§9.168] il clic di un pulsante (audio.js ui), dove il clic fa qualcosa
      const clic = () => audio.ui("clic");
      if (g.campagna === 0 && i.loadmenu === 1) {
        const r = loadRows(w.cam.cssW, w.cam.cssH)[i.loadrow];
        if (!r) return;
        clic();
        if (r.action === "back") i.loadmenu = 0;
        if (r.action === "slot" && w.hooks.loadSlot) w.hooks.loadSlot(r.room);
        if (r.action === "file" && w.hooks.loadFile) w.hooks.loadFile();
        return;
      }
      if (g.campagna === 0 && i.skmenu === 1) { // §9.118
        const L = skLayout(w.cam.cssW, w.cam.cssH, i.skNet), r = L.rows[i.skrow];
        if (!r || held(i, r)) return;
        clic();
        if (r.kind === "back") { i.skmenu = 0; return; }
        if (r.kind === "map") {
          const list = skList(i);
          i.skMap = (shownMap(i) + r.dir + list.length) % list.length;
          const m = list[i.skMap];
          // [§9.190] si ricorda la mappa dell'editor scelta (del browser)
          if (m.room) { i.sk.map = m.room; rememberUserMap(null); }
          else if (m.user) { rememberUserMap(m.id || null); showUser(i, w); }
        }
        if (r.kind === "file") { // §9.190: una mappa dell'editor da file, per questa volta
          openUserFile(w.objects).then((e) => {
            if (!e || !i.skmenu) return;
            if (e.invalid) { if (w.hooks.toast) w.hooks.toast(tr("This map could not be opened"), "warning"); return; }
            i.userMaps = [...(i.userMaps || []), e];
            i.skMap = SK_MAPS.length + i.userMaps.length - 1;
            showUser(i, w);
          }, (e) => console.error(e));
          return;
        }
        if (r.kind === "opt") i.sk[r.key] = stepValue(r.key, i.sk[r.key], r.dir);
        saveSkirmish(i.sk);
        if (r.kind === "start") {
          const m = mapAt(i);
          // [§9.190] una mappa dell'editor: la partita "custom" (skuser.js),
          // con la CPU della mappa se e' fissata
          if (m.user && !i.skNet) {
            playUserMap(m.map, skForMap(i.sk, m.map)).catch((e) => {
              console.error(e);
              if (w.hooks.toast) w.hooks.toast(tr("Saving failed"), "warning");
            });
            return;
          }
          // [§9.192] online con una mappa dell'editor: chi crea la manda
          if (m.user) { if (w.hooks.hostGame) w.hooks.hostGame(skForMap(i.sk, m.map), m.map); return; }
          // [§9.157] nella partita online "Create game": la sala d'attesa coi
          // codici (netgame.js hostGame), nella partita della mappa scelta
          if (i.skNet) { if (w.hooks.hostGame) w.hooks.hostGame({ ...i.sk }); } else w.gotoRoom(i.sk.map);
        }
        return;
      }
      if (g.campagna === 0) {
        if (i.joinPanel) return; // (il pannello copre la finestra: qui per sicurezza)
        if (i.fullhover === 1) { clic(); if (w.hooks.fullscreen) w.hooks.fullscreen(); return; }
        if (i.page === "trophies" && i.trhover >= 0) { clic(); i.trtab = i.trhover; return; } // §9.371
        const k = i.btnhover;
        i.btnhover = null;
        if (k) clic();
        if (k === "tutorial") w.gotoRoom("match");
        else if (k === "editor") w.gotoRoom("editor"); // §9.180 (editor.js)
        else if (k === "single" || k === "multi" || k === "credits") i.page = k; // §9.157, §9.284
        else if (k === "trophies") { i.page = k; i.trtab = 0; } // §9.371
        else if (k === "back") i.page = "title";
        else if (k === "load") i.loadmenu = 1;
        else if (k === "campaign") g.campagna = 1;
        else if (k === "skirmish" || k === "create") {
          // la schermaglia (§9.118) o, da "Multiplayer", la sua versione per la
          // partita online (§9.157): le stesse opzioni salvate
          Object.assign(i, { skmenu: 1, skNet: k === "create", sk: loadSkirmish(), skMap: null, userMaps: null });
          loadUserMaps(i, w); // §9.190, §9.192: anche online
        } else if (k === "join" && w.hooks.joinGame) {
          // [§9.157] il pannello per il codice ricevuto, sopra il menu
          i.joinPanel = w.hooks.joinGame({ onClose: () => { i.joinPanel = null; } });
        }
        return;
      }
      if (i.c_indhover === 1) {
        clic();
        if (i.sblocco === 0) { g.campagna = 0; i.c_indhover = 0; return; }
        i.sblocco = 0;
      }
      const room = ROOMS[i.lvlhover];
      if (room && inRect(mx, my, 30, 35 + 40 * i.lvlhover, i.listR || 290, 85 + 40 * i.lvlhover)) { clic(); w.gotoRoom(room); return; }
      if (i.c_unlhover === 1) { clic(); i.sblocco = 1; i.c_unlhover = 0; return; }
      if (i.sblocco === 1) {
        if (i.combHover) {
          audio.ui("lucchetto"); // §9.171: la rotella
          const [k, d] = i.combHover;
          i.comb[k] = (i.comb[k] + d + 10) % 10;
          return;
        }
        if (i.sblocco_hover === 1) {
          // il primo codice giusto che sblocca piu' di quanto gia' sbloccato
          const lvl = Object.keys(CODES).map(Number)
            .find((l) => CODES[l].every((v, k) => v === i.comb[k]) && g.unlock < l);
          // [§9.171] si apre o no (il suono delle risorse che mancano)
          if (lvl) { g.unlock = lvl; saveUnlock(lvl); audio.ui("lucchetto_aperto"); } else { i.redamount = 1; audio.ui("risorse"); }
        }
      }
    },
    drawGUI(i, w, d) {
      const g = w.g, W = w.cam.cssW, H = w.cam.cssH;
      d.setBlend("normal");
      if (g.campagna === 0 && i.loadmenu === 0 && i.skmenu === 0) drawTitle(i, d, W, H, w.trophies ? w.trophies.p : loadTrophies(), g.unlock);
      if (g.campagna === 0 && i.skmenu === 1) drawSkirmish(i, d, W, H); // §9.118
      if (g.campagna === 0 && i.loadmenu === 1) drawLoad(i, d, W, H);
      if (g.campagna === 1) drawCampaign(i, g, d, W, H);
      d.setAlpha(1);
      d.setColour(c.white);
    },
  };
}

// [Richiesta dell'autore, §9.73] la versione in basso a sinistra: 0.AANN,
// AA l'anno e NN un progressivo, che sale di 1 a ogni nuova PR (CLAUDE.md)
export const VERSION = "0.2629";
const LOGO_MARGIN = 40; // §9.72
// [§9.306, richiesta dell'autore] Il logo di Mount Fuji Software in alto a
// destra, di vetro come i pulsanti e senza sfondo (draw.js glassShape: la
// forma dalla distanza dal bordo di logo_mtfuji_sdf, tools/26_logo.py).
// STUDIO_LOGO: margine dai bordi (px), altezza (frazione dello schermo,
// fra min e max px); la tela dello sprite ha PAD texel di margine attorno
// al logo (la distanza codificata, SPREAD).
export const STUDIO_LOGO = { margin: 30, frac: 0.16, min: 80, max: 140, pad: 21, spread: 20 };
export function studioLogoBox(W, H, sprite) {
  const L = STUDIO_LOGO, h = Math.round(Math.min(L.max, Math.max(L.min, H * L.frac)));
  const sc = h / (sprite.height - 2 * L.pad), ch = sprite.height * sc, cw = sprite.width * sc;
  return { x: W - L.margin - cw + L.pad * sc, y: L.margin - L.pad * sc, h: ch, w: cw };
}
function drawStudioLogo(d, W, H) {
  const s = d.a.sprites && d.a.sprites.logo_mtfuji_sdf;
  if (!s) return;
  const b = studioLogoBox(W, H, s);
  d.glassShape("logo_mtfuji_sdf", "logo_mtfuji", b.x, b.y, b.h, STUDIO_LOGO.spread, 0.69);
}

// [§9.371] il premio del platino: il DV d'oro in alto a sinistra
const GOLD_LOGO = { margin: 30, w: 120 };
function drawTitle(i, d, W, H, trophies, unlock) {
  const b = titleButtons(W, H, i.page); // §9.157: la pagina della colonna
  if (i.page === "trophies") { // §9.371: senza logo, firma e colonna
    drawTrophyPage(d, W, H, i.trtab || 0, i.trhover, trophies, unlock, glowText);
    if (b.full) drawFullButton(d, ...b.full, i.fullhover);
    drawBack(i, d, b);
    d.setHalign("left");
    d.setAlpha(1);
    return;
  }
  d.setHalign("center");
  d.setValign("middle");
  d.setFont("GUI_1");
  for (const k of b.keys) {
    const [x1, y1, x2, y2] = b[k], label = tr(BTN_LABEL[k]);
    d.setAlpha(i.btnhover === k ? 0.99 : 0.69);
    d.roundrectColourExt(x1, y1, x2, y2, 60, 60, c.white, c.white, false);
    d.setColour(c.black);
    d.setAlpha(0.75);
    d.text(W / 2, (y1 + y2) / 2, label);
  }
  drawStudioLogo(d, W, H); // §9.306
  if (i.page === "credits") drawCredits(d, W, H, b.top); // §9.284
  if (b.full) drawFullButton(d, ...b.full, i.fullhover); // §9.119
  if (b.back) drawBack(i, d, b);
  if (b.trophies) { // §9.371: il cerchio dei trofei
    const [x, y, r] = b.trophies;
    d.setAlpha(i.btnhover === "trophies" ? 0.99 : 0.69);
    d.circleColour(x, y, r, c.white, c.white, false);
    d.spriteExt("ico_trofeo", 0, x, y, 0.52, 0.52, 0, c.white, 0.75);
    d.setAlpha(1);
  }
  const dv = trophies.got.platinum && d.a.sprites.logo_dv_oro;
  if (dv) {
    const k = GOLD_LOGO.w / dv.width;
    d.spriteExt("logo_dv_oro", 0, GOLD_LOGO.margin + GOLD_LOGO.w / 2, GOLD_LOGO.margin + (dv.height * k) / 2, k, k, 0, c.white, 1);
  }
  d.setColour(c.black);
  d.setAlpha(1);
  d.setFont("overdue");
  // una volta su otto, la frase dell'autore al posto della firma [C, §3.20 n.75];
  // [richiesta dell'autore] l'anno della firma e' 2026 (l'originale: 2025)
  d.text(W / 2, H - 50, i.testo !== 8 ? "Mount Fuji Software, 2026"
    : "Non mi interessa se sta roba non ingrana quando soffro d'insonnia e non dormo da una settimana");
  d.setHalign("left");
  // [Richiesta dell'autore] la versione del porting (l'originale: 0.250125)
  d.text(20, H - 50, VERSION);
  d.setAlpha(1);
  // [Correzione, §3.20 n.76] il logo a y=350 copriva "Play the tutorial"
  // con finestre basse: sale a meta' dello spazio sopra i pulsanti
  // [§9.47, richiesta dell'autore] il titolo "Dust Veil" al posto del "535"
  // [§9.72] "Dust Veil: Collapse" su due righe, disegnato grande
  // (tools/13_logo.py) e rimpicciolito: al piu' meta' della larghezza dello
  // schermo, e dentro lo spazio sopra i pulsanti con LOGO_MARGIN px sopra e
  // sotto (1920 x 1080: 82%, 1280 x 720: 52%)
  const lg = d.a.sprites.logo_dustveil;
  const s = lg ? Math.min(1, (b.top - 2 * LOGO_MARGIN) / lg.height, W / 2 / lg.width) : 1;
  d.spriteExt("logo_dustveil", 0, W / 2, Math.min(350, b.top / 2), s, s, 0, c.white, 1);
}

// §9.158: il cerchio di "Indietro", come nella campagna
function drawBack(i, d, b) {
  d.setAlpha(i.btnhover === "back" ? 0.99 : 0.69);
  d.circleColour(b.back[0], b.back[1], b.back[2], c.white, c.white, false);
  d.setAlpha(1);
  d.spriteExt("ico_indietro", 0, b.back[0], b.back[1], 0.6, 0.6, 0, c.white, 1);
}

// [§9.284, richiesta dell'autore] I crediti: testo semplice nel menu
// principale, al posto dei pulsanti della colonna (fra il logo e la firma),
// nero con l'alone bianco come la schermaglia (glowText). Le voci: chi e
// che cosa; i nomi e le attribuzioni restano come le chiedono le licenze
// (il corno CC BY 4.0, Icons8 "Icons by Icons8"; nuovi/audio/CREDITI.md).
export const CREDITS = [
  ["Game, art and music", ["Mount Fuji Software"]],
  ["Sound effects", ["Mount Fuji Software",
    ["War horn", ": \u201cBIG-REVERB-WARHORN\u201d \u2013 newagesoup (freesound.org), CC BY 4.0"],
    ["Other sound effects", ": CC0"]]],
  ["Icons", ["Icons by Icons8 \u2013 icons8.com"]],
  ["Fonts", ["Cinzel, Cinzel Decorative \u2013 Natanael Gama (SIL Open Font License)"]],
];
export const CREDITS_LABELS = ["Credits", ...CREDITS.flatMap(([h, rows]) => [h, ...rows.filter(Array.isArray).map((r) => r[0])])];
const CR_TITLE = 64, CR_HEAD = 30, CR_ROW = 26, CR_GAP = 18;
function drawCredits(d, W, H, top) {
  const rows = CREDITS.reduce((n, [, r]) => n + r.length, 0);
  const h = CR_TITLE + CREDITS.length * CR_HEAD + rows * CR_ROW + (CREDITS.length - 1) * CR_GAP;
  let y = Math.max(top, top + (H - 100 - top - h) / 2);
  d.setHalign("center");
  d.setValign("top");
  d.setFont("gui_sblocco");
  glowText(d, W / 2, y, tr("Credits"));
  y += CR_TITLE;
  CREDITS.forEach(([head, list], k) => {
    if (k) y += CR_GAP;
    d.setFont("GUI_1");
    glowText(d, W / 2, y, tr(head));
    y += CR_HEAD;
    d.setFont("overdue");
    for (const r of list) {
      glowText(d, W / 2, y, Array.isArray(r) ? tr(r[0]) + r[1] : r);
      y += CR_ROW;
    }
  });
  d.setValign("middle");
  d.setAlpha(1);
}

// [§9.119] Il pulsante tondo dello schermo intero: il cerchio di vetro dei
// pulsanti della campagna e, [§9.285, richiesta dell'autore] al posto del
// simbolo disegnato a linee, l'icona dell'autore (ico_schermo_intero, nera,
// i quattro angoli), larga 26 px come il simbolo di prima. La stessa dentro
// e fuori dallo schermo intero.
const FULL_ICON = 26;
function drawFullButton(d, x, y, r, hover) {
  d.setAlpha(hover ? 0.99 : 0.69);
  d.circleColour(x, y, r, c.white, c.white, false);
  const s = FULL_ICON / 64;
  d.spriteExt("ico_schermo_intero", 0, x, y, s, s, 0, c.white, 0.75);
  d.setAlpha(1);
}

// [§9.118] la schermata della schermaglia.
// [§9.120, richiesta dell'autore] senza il riquadro bianco di sfondo, come il
// menu di pausa: titolo e descrizione in nero con un alone bianco
// (glowText, come pause.js _glowLabel); "Indietro" e' il cerchio in alto a
// destra della campagna. ([§9.180] anche per il titolo dell'editor)
export function glowText(d, x, y, str, wrapW = 0) {
  d.setColour(c.white);
  for (const [r, a] of [[5, 0.04], [4, 0.06], [3, 0.09], [2, 0.13], [1, 0.2]]) {
    d.setAlpha(a);
    for (let n = 0; n < 16; n++) {
      const t = (n / 16) * Math.PI * 2, gx = x + dcos(t) * r, gy = y + dsin(t) * r;
      if (wrapW) d.textExt(gx, gy, str, 30, wrapW); else d.text(gx, gy, str);
    }
  }
  d.setColour(c.black);
  d.setAlpha(0.85);
  if (wrapW) d.textExt(x, y, str, 30, wrapW); else d.text(x, y, str);
}
function drawSkirmish(i, d, W, H) {
  // §9.131: l'altezza della descrizione piu' lunga, per lingua e larghezza
  const dw = skCardW(W) - 48, dkey = getLanguage() + ":" + dw;
  if (dkey !== skDescKey) {
    d.setFont("overdue");
    const h = Math.max(0, ...SK_MAPS.map((q) => (q.desc ? d.stringHeightExt(tr(q.desc), 30, dw) : 0)));
    if (h > 0) { skDescH = h; skDescKey = dkey; } // (0: il font non c'e' ancora)
  }
  const L = skLayout(W, H, i.skNet), m = mapAt(i);
  d.setHalign("center");
  d.setValign("middle");
  d.setFont("gui_sblocco");
  glowText(d, W / 2, 55, tr(i.skNet ? "Create game" : "Skirmish")); // §9.157
  // la mappa: riquadro, foto, nome con le frecce, descrizione
  drawMapCard(i, d, L, m);
  drawGrid(i, d, W, H, L, m);
}
function drawMapCard(i, d, L, m) {
  const { card, photo } = L;
  d.setAlpha(0.69);
  d.roundrectColourExt(card.x1, card.y1, card.x2, card.y2, 50, 50, c.white, c.white, false);
  const pw = photo[2] - photo[0], ph = photo[3] - photo[1];
  // [§9.190] la mappa dell'editor: la sua copertina, o il suo disegno
  const name = m.room ? m.room + "_cartolina" : m.user && m.cover && m.cover !== "pending" && m.cover !== "none" ? m.cover : null;
  const spr = name && d.a.sprites[name];
  if (spr) {
    const k = Math.min(pw / spr.width, ph / spr.height);
    d.spriteExt(name, 0, (photo[0] + photo[2]) / 2, (photo[1] + photo[3]) / 2, k, k, 0, c.white, 1);
  } else {
    d.setAlpha(0.35);
    d.roundrectColourExt(photo[0], photo[1], photo[2], photo[3], 30, 30, c.gray, c.gray, false);
  }
  const live = !!m.room || !!m.user;
  d.setFont("GUI_1");
  d.setColour(c.black);
  d.setAlpha(live ? 0.85 : 0.45);
  // §9.129: tradotto; [§9.190] le mappe dell'editor col nome dato dall'autore
  d.text((card.x1 + card.x2) / 2, L.nameY, m.user ? fitLine(d, m.name || tr("Untitled map"), card.x2 - card.x1 - 130) : tr(m.name));
  d.setFont("overdue");
  d.setHalign("left");
  d.setValign("top");
  // [§9.136, richiesta dell'autore] giustificata e dritta (il corsivo finto
  // c'era solo qui)
  d.justify = true;
  d.setAlpha(live ? 0.8 : 0.45);
  d.textExt(card.x1 + 24, L.descY, m.user ? userDesc(d, m, card.x2 - card.x1 - 48, i) : tr(m.desc), 30, card.x2 - card.x1 - 48);
  d.justify = false;
  d.setHalign("center");
  d.setValign("middle");
}
// [§9.190] la descrizione di una mappa dell'editor (scritta dall'autore
// della mappa, non tradotta), tagliata all'altezza delle descrizioni delle
// mappe del gioco (skDescH); o perche' non si gioca
function userDesc(d, m, w, i) {
  if (m.state === "bad") return tr("This map could not be opened");
  if (m.state !== "ok") return "";
  if (!m.sides) return tr("A skirmish map needs a red and a blue starting position (Insert, Setup)."); // §9.191
  if (noTownhall(i, "victory", optValue(i, "victory"))) return tr(NO_HALL); // §9.232
  const key = skDescH + ":" + w + ":" + getLanguage();
  if (!m.fit || m.fit.key !== key) m.fit = { key, text: fitText(d, m.desc, w, skDescH) };
  return m.fit.text;
}
const NO_HALL = "The Town hall victory needs a town centre on each side (Insert, Buildings): choose another victory.";
// il testo, tagliato a parole (con i puntini) per stare in `maxH` px
function fitText(d, text, w, maxH) {
  if (!text || d.stringHeightExt(text, 30, w) <= maxH) return text;
  const words = text.split(/\s+/);
  let lo = 0, hi = words.length;
  while (lo < hi) { // il numero di parole piu' alto che ci sta
    const mid = Math.ceil((lo + hi) / 2);
    if (d.stringHeightExt(words.slice(0, mid).join(" ") + "...", 30, w) <= maxH) lo = mid; else hi = mid - 1;
  }
  return words.slice(0, lo).join(" ") + "...";
}
// una riga sola, tagliata (coi puntini) a `w` px
function fitLine(d, text, w) {
  if (d.stringWidth(text) <= w) return text;
  let n = text.length;
  while (n > 1 && d.stringWidth(text.slice(0, n) + "...") > w) n--;
  return text.slice(0, n) + "...";
}
function drawGrid(i, d, W, H, L, m) {
  d.setHalign("center");
  d.setValign("middle");
  // i parametri: un riquadro per due righe (le due meta')
  const seen = new Set();
  const rainOnTop = () => rainCardDraw(i, d, W, H);
  L.rows.forEach((r, k) => {
    if (r.kind === "map") { arrow(d, ...r.circle, r.dir, i.skrow === k); return; }
    if (r.kind === "back") {
      const [cx, cy, rad] = r.circle;
      d.setAlpha(i.skrow === k ? 0.99 : 0.69);
      d.circleColour(cx, cy, rad, c.white, c.white, false);
      d.setAlpha(1);
      d.spriteExt("ico_indietro", 0, cx, cy, 0.6, 0.6, 0, c.white, 1);
      return;
    }
    if (r.kind === "file") { // §9.190
      d.setAlpha(i.skrow === k ? 0.99 : 0.69);
      d.roundrectColourExt(r.x1, r.y1, r.x2, r.y2, 50, 50, c.white, c.white, false);
      d.setFont("GUI_1");
      d.setColour(c.black);
      d.setAlpha(0.8);
      d.text((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, tr("Open a file…"));
      return;
    }
    if (r.kind === "start") {
      const on = canStart(i); // §9.232
      d.setAlpha(!on ? 0.3 : i.skrow === k ? 0.99 : 0.69);
      d.roundrectColourExt(r.x1, r.y1, r.x2, r.y2, 50, 50, c.white, c.white, false);
      d.setFont("GUI_1");
      d.setColour(c.black);
      d.setAlpha(on ? 0.8 : 0.35);
      d.text((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, tr(i.skNet ? "Create game" : "Start")); // §9.157
      return;
    }
    if (seen.has(r.key)) return;
    seen.add(r.key);
    const [x1, y1, x2, y2] = r.card, cx = (x1 + x2) / 2, hov = i.skrow === k || i.skrow === k + 1;
    // [§9.156] nella partita online ([§9.157] "Create game") i parametri della
    // CPU sono in grigio: il riquadro piu' trasparente, niente frecce, l'icona
    // velata, le scritte tenui
    const off = held(i, r), value = optValue(i, r.key); // §9.190: o fissato dalla mappa
    const veto = noTownhall(i, r.key, value); // §9.232: il valore in grigio (le frecce restano)
    d.setAlpha(off ? 0.3 : hov ? 0.9 : 0.69);
    d.roundrectColourExt(x1, y1, x2, y2, 40, 40, c.white, c.white, false);
    if (locked(i, r)) d.spriteExt("ico_lock", 0, x2 - 26, y1 + 26, 0.38, 0.38, 0, c.white, 0.6);
    d.setFont("overdue");
    d.setColour(c.black);
    d.setAlpha(off ? 0.35 : 0.8);
    scaledText(d, cx, y1 + 26, tr(SK_OPTIONS[r.key].label), x2 - x1 - 2 * SK_TEXT_PAD); // §9.303
    const iy = (y1 + y2) / 2 + 2;
    iconFade = off || veto ? 0.3 : 1;
    iconScale = skIconScale(x2 - x1, y2 - y1, r.key, value); // §9.302
    drawOptIcon(d, r.key, value, cx, iy, i);
    iconFade = 1;
    iconScale = 1;
    if (!off) {
      arrow(d, x1 + 24, iy, 14, -1, i.skrow === k);
      arrow(d, x2 - 24, iy, 14, 1, i.skrow === k + 1);
    }
    d.setFont("overdue");
    d.setColour(c.black);
    d.setAlpha(off || veto ? 0.35 : 0.8);
    scaledText(d, cx, y2 - 24, optionLabel(r.key, value), x2 - x1 - 2 * SK_TEXT_PAD); // §9.303
    if (r.key === "rain") rainOnTop();
  });
  d.setAlpha(1);
  d.setHalign("left");
  d.setValign("middle");
}

// [§9.311] Un riquadro di parametro come nella schermaglia, per le
// impostazioni della mappa dell'editor: il titolo in alto, l'icona del
// valore fra le due frecce (hover: -1 / 1 la freccia sotto il puntatore, 0
// il riquadro), il nome del valore in basso. key null: niente icona (il
// riquadro lo riempie chi chiama); value "choice": a scelta del giocatore,
// l'omino (chi lancia la partita). arrows: false per un riquadro senza.
export function drawOptCard(d, card, { title, key = null, value = null, label = "", hover = null, arrows = true, faded = false }) {
  const [x1, y1, x2, y2] = card, cx = (x1 + x2) / 2, iy = (y1 + y2) / 2 + 2;
  d.setHalign("center");
  d.setValign("middle");
  d.setAlpha(hover !== null ? 0.9 : 0.69);
  d.roundrectColourExt(x1, y1, x2, y2, 40, 40, c.white, c.white, false);
  d.setFont("overdue");
  d.setColour(c.black);
  d.setAlpha(0.8);
  scaledText(d, cx, y1 + 26, title, x2 - x1 - 2 * SK_TEXT_PAD);
  if (key) {
    iconFade = faded ? 0.3 : 1;
    if (value === "choice") { // a scelta del giocatore: l'omino con l'ingranaggio dell'autore (bianco, tinto di scuro)
      const k = 0.95 * Math.max(0.4, Math.min(1, (y2 - y1 - 74) / 64));
      d.spriteExt("ico_choice", 0, cx, iy, k, k, 0, DARK, 0.75 * iconFade);
    } else {
      iconScale = skIconScale(x2 - x1, y2 - y1, key, value);
      drawOptIcon(d, key, value, cx, iy, null);
    }
    iconFade = 1;
    iconScale = 1;
  }
  if (arrows) {
    arrow(d, x1 + 24, iy, 14, -1, hover === -1);
    arrow(d, x2 - 24, iy, 14, 1, hover === 1);
  }
  d.setFont("overdue");
  d.setColour(c.black);
  d.setAlpha(faded ? 0.35 : 0.8);
  if (label) scaledText(d, cx, y2 - 24, label, x2 - x1 - 2 * SK_TEXT_PAD);
  d.setAlpha(1);
}

// una freccia a sinistra (dir -1) o a destra (dir 1). [§9.131, richiesta
// dell'autore] il disegno dell'autore (ico_sk_freccia, indietro), specchiato
// per avanti, al posto del triangolo di linee: alta quanto il triangolo
// (2,6 volte 0,45 r)
function arrow(d, x, y, r, dir, hover) {
  const s = (r * 0.45 * 2.6) / 24;
  d.spriteExt("ico_sk_freccia", 0, x, y, -dir * s, s, 0, c.white, hover ? 0.95 : 0.55);
  d.setAlpha(1);
}

// [§9.121] Le icone dei valori (provvisorie, da rifare a mano a mano con
// l'autore): le icone del gioco dove ce n'e' una adatta, se no linee.
// [§9.131] I disegni dell'autore: la mano con la bilancia (Equilibrato), la
// colomba (tregua), la nuvola (visibilita'), la luna; le spade incrociate
// nere della caserma (ico_caserma) al posto di quelle marroni (ico_battle),
// l'unico sprite marrone fra quelli neri ([§9.268] la caserma ora e' l'elmo:
// le stesse spade, tenute come ico_spade). [§9.133] Anche l'occhio
// (visibilita' Totale) e i lingotti (Economico): disegni dell'autore a
// risoluzione maggiore, al posto delle icone piccole del gioco ingrandite.
// Difficolta': spade, una in piu' a ogni livello (decisione dell'autore);
// risorse: i quattro simboli delle risorse, piu' grandi a ogni livello
// (decisione dell'autore); la pioggia la disegnano le particelle
// (skRainStep), qui niente.
const DARK = 0x3c3c3c;
let iconFade = 1; // [§9.156] le icone dei parametri in grigio
// [§9.302, richiesta dell'autore] "le icone delle opzioni schermaglia devono
// potersi scalare sugli schermi piccoli se vanno in overlay con le
// scritte": iconScale rimpicciolisce icone e distanze fra loro quanto basta
// perche' stiano fra il nome in alto e il valore in basso e fra le due
// frecce; 1 dove ci stanno (da 1280 x 720 in su). optIconBox: quanto e'
// grande (px, larghezza e altezza) il disegno di un valore a scala 1 (le
// icone: 64 px, la popolazione e le rovine 68 x 76, le risorse ~34)
let iconScale = 1;
function optIconBox(key, v) {
  switch (key) {
    case "difficulty": { const n = { easy: 1, normal: 2, hard: 3, rigged: 4 }[v] || 1; return [(n - 1) * 26 + 40, 40]; }
    case "style": return [58, 58];
    case "victory": return v === "conquest" ? [51, 57] : [48, 48];
    case "resources": { const k = { low: 0.8, normal: 1, high: 1.2 }[v] || 1; return [133 * k, 34 * k]; } // (centri a +-51, larghe 30 e 32 le due ai lati)
    case "pop": { const k = { 50: 0.55, 75: 0.72, 99: 0.9 }[v] || 0.7; return [68 * k, 76 * k]; }
    case "truce": return [v ? 110 : 51, 51];
    case "fog": return [54, 44];
    case "daynight": return v === "day" || v === "night" ? [44, 44] : [68, 33];
    default: return [0, 0];
  }
}
export function skIconScale(cw, ch, key, v) {
  // il nome finisce a ~38 px dall'alto, il valore comincia a ~36 dal fondo;
  // le frecce (a 24 px dai lati, larghe 16) lasciano cw - 64 px
  const [w, h] = optIconBox(key, v);
  return Math.max(0.3, Math.min(1, h ? (ch - 74) / h : 1, w ? (cw - 64) / w : 1));
}
// [§9.303, richiesta dell'autore] "anche per le scritte della opzioni della
// schermaglia: se non ci stanno si rimpiccioliscono": il nome e il valore di
// un parametro, piu' larghi del riquadro (meno SK_TEXT_PAD per parte), si
// scrivono in scala, quanto basta (fitScale); gli altri come prima
const SK_TEXT_PAD = 12;
export const fitScale = (width, maxW) => (width > maxW && maxW > 0 ? maxW / width : 1);
function scaledText(d, x, y, str, maxW) {
  const k = fitScale(d.stringWidth(str), maxW);
  if (k < 1) d.textTransformed(x, y, str, k);
  else d.text(x, y, str);
}
function icon(d, name, x, y, s = 1, a = 0.85) { const k = s * iconScale; d.spriteExt(name, 0, x, y, k, k, 0, c.white, a * iconFade); }
function drawOptIcon(d, key, v, x, y, i) {
  d.setAlpha(1);
  const u = iconScale; // le distanze fra le icone, in scala con loro
  if (key === "difficulty") {
    const n = { easy: 1, normal: 2, hard: 3, rigged: 4 }[v] || 1;
    for (let k = 0; k < n; k++) icon(d, "ico_attacco", x + (k - (n - 1) / 2) * 26 * u, y, 0.62, v === "rigged" ? 1 : 0.85);
  } else if (key === "style") {
    // [§9.286, richiesta dell'autore] lo stile a caso: il dado dell'editor
    // (ico_ed_dice, bianco: tinto di scuro, al 70% come le altre icone) al
    // posto del "?" scritto
    if (v === "random") d.spriteExt("ico_ed_dice", 0, x, y, 0.66 * u, 0.66 * u, 0, DARK, 0.7 * 0.85 * iconFade);
    else if (v === "static") icon(d, "ico_idle", x, y, 0.95); // §9.190: la CPU statica (dall'editor), il letto
    else icon(d, { balanced: "ico_sk_equilibrio", aggressive: "ico_spade", defensive: "ico_difesa", economic: "ico_sk_oro",
                   raider: "ico_cavaliere" }[v], x, y, { balanced: 0.85, aggressive: 0.8, defensive: 0.75, economic: 0.9, raider: 0.75 }[v]);
  } else if (key === "victory") {
    icon(d, v === "conquest" ? "ico_ruin" : v === "townhall" ? "ico_centro" : "ico_campana", x, y, 0.75);
  } else if (key === "resources") {
    const s = { low: 0.8, normal: 1, high: 1.2 }[v] || 1;
    ["ico_food", "ico_wood", "ico_gold", "ico_stone"].forEach((n, k) => icon(d, n, x + (k - 1.5) * 34 * s * u, y, s));
  } else if (key === "pop") {
    icon(d, "ico_multi", x, y, { 50: 0.55, 75: 0.72, 99: 0.9 }[v] || 0.7);
  } else if (key === "truce") {
    icon(d, v ? "ico_sk_colomba" : "ico_spade", x, y, 0.8); // (§9.268: le spade, non piu' la caserma)
    if (v) { d.setFont("overdue"); d.setColour(DARK); d.setAlpha(0.9); d.text(x + 40 * u, y + 18 * u, String(v)); }
  } else if (key === "fog") {
    if (v === "none") icon(d, "ico_sk_occhio", x, y, 0.8); // §9.133: il disegno dell'autore
    else icon(d, "ico_sk_visibilita", x, y, 0.85, v === "explored" ? 0.4 : 0.85);
  } else if (key === "daynight") {
    if (v === "day") sun(d, x, y, 1);
    else if (v === "night") moon(d, x, y, 1);
    else { sun(d, x - 16 * u, y, 0.75); moon(d, x + 18 * u, y, 0.75); }
  }
}
// [§9.286, richiesta dell'autore] il sole: il disegno dell'autore (ico_sk_sole),
// al posto del cerchio coi raggi a linee; come la luna
function sun(d, x, y, s) { icon(d, "ico_sk_sole", x, y, s); }
function moon(d, x, y, s) { icon(d, "ico_sk_luna", x, y, s); } // §9.131: il disegno dell'autore

// [§9.121, richiesta dell'autore] La pioggia nel riquadro della pioggia,
// col sistema di particelle della partita (le gocce, effects.js GOCCIA, piu'
// lente e scure, tagliate all'altezza del riquadro): niente con "NO", di
// piu' con "Frequente". Le particelle sono del menu (skRain), non del mondo.
// ([§9.311] rainCardStep e rainCardDraw: anche nelle impostazioni della
// mappa dell'editor; `st` tiene le particelle, `card` il riquadro)
let SK_DROP = null;
function skRainStep(i, L) {
  const r = L.rows.find((q) => q.kind === "opt" && q.key === "rain");
  if (r) rainCardStep(i, r.card, optValue(i, "rain")); // (§9.311: o quella della mappa)
}
export function rainCardDraw(st, d, W, H) { if (st.skRainPs) st.skRain.draw(st.skRainPs, d.r, d.a, { x: 0, y: 0, w: W, h: H }); }
export function rainCardStep(st, card, value) {
  const [x1, y1, x2, y2] = card, i = st;
  if (!i.skRain) { i.skRain = new Particles(); i.skRainPs = i.skRain.systemCreate(0, "rain"); }
  const fall = y2 - y1 - 85, speed = 7;
  if (!SK_DROP || SK_DROP.fall !== fall) {
    SK_DROP = partType({ shape: "line", orientation: [160, 170, 0, 0, true], size: [0.18, 0.28, 0, 0], scale: [1, 2.5],
      colour: { rgb: [70, 95, 95, 120, 120, 150] }, alpha: [0.75], speed: [speed, speed + 1.5, 0, 0], direction: [250, 258, 0, 0],
      life: [Math.floor(fall / (speed + 1.5)), Math.floor(fall / speed)] });
    SK_DROP.fall = fall;
  }
  const n = { normal: 1, frequent: 3, off: 0 }[value] || 0; // (a scelta del giocatore: nessuna)
  for (let k = 0; k < n; k++) i.skRain.create(i.skRainPs, x1 + 55 + vrand() * (x2 - x1 - 90), y1 + 44, SK_DROP, 1); // fra le frecce
  i.skRain.step();
}

// [Fase 4] le partite salvate, nello stile dei pulsanti del menu
function drawLoad(i, d, W, H) {
  const rows = loadRows(W, H);
  const top = rows[0].y1 - 90, bottom = rows[rows.length - 1].y2 + 30;
  d.setAlpha(0.69);
  d.roundrectColourExt(W / 2 - PANEL_W / 2, top, W / 2 + PANEL_W / 2, bottom, 60, 60, c.white, c.white, false);
  d.setHalign("center");
  d.setValign("middle");
  d.setColour(c.black);
  d.setFont("gui_sblocco");
  d.setAlpha(0.8);
  d.text(W / 2, top + 45, tr("Load game"));
  d.setFont("GUI_1");
  rows.forEach((r, k) => {
    if (r.action) {
      d.setAlpha(i.loadrow === k ? 0.99 : 0.69);
      d.roundrectColourExt(r.x1, r.y1, r.x2, r.y2, 50, 50, c.white, c.white, false);
    }
    d.setColour(c.black);
    d.setAlpha(r.action ? 0.75 : 0.4);
    d.text(W / 2, (r.y1 + r.y2) / 2, r.label);
  });
  d.setHalign("left");
}

// [§9.13] segnalino del livello 3 [dx, dy dal centro della mappa], numero
// [dx, dy] e freccia [dx, dy, scala x, scala y, angolo]: dove li ha
// disegnati l'autore, subito sopra il livello 2 (463, 28), per lasciare
// libera la mappa ai livelli che verranno; la freccia del collegamento 1-2
// appena allungata, dal lato sinistro dei soldati verso il monastero
const L3_MARK = [403, -81];
const L3_LABEL = [403, -155]; // §9.51: sopra il campanile del segnalino nuovo
const L3_ARROW = [399, 2, 1.2, 1.1, -60];
// [§9.51, indicazione dell'autore] il livello 4: il ponte a ovest del
// monastero, sul fiume piccolo (il fiume grande a nord e' l'Adriatico), con
// la freccia dal 3
const L4_MARK = [186, -108];
const L4_LABEL = [186, -180];
const L4_ARROW = [291, -94, 0.9, 1.0, -10];
// [§9.76, richiesta dell'autore] il livello 5 (cap_l5, il castello blu
// dell'autore): sotto il 4, in fondo alla catena montuosa al centro
const L5_MARK = [95, 60];
const L5_LABEL = [95, -22];
const L5_ARROW = [150, -25, 0.8, 1.0, 58];
// [§9.101, indicazione dell'autore] il livello 6 (cap_l6, la Citta' delle
// Cento Torri): a ovest del ponte del 4, sopra il 5, con la freccia dal 5.
// [§9.102, richiesta dell'autore] un po' piu' piccolo (lato 100, era 120):
// il numero scende con lui
const L6_MARK = [-3, -123];
const L6_LABEL = [-3, -190];
const L6_ARROW = [46, -31, 0.9, 1.0, -62];
// [§9.179, indicazione dell'autore] il livello 7 (cap_l7, l'arciere): sulla
// catena montuosa centrale, a sinistra del 6, con la freccia dal 6
export const L7_MARK = [-145, -45];
const L7_LABEL = [L7_MARK[0], L7_MARK[1] - 85]; // (a -67, come il 6, cadeva sull'arco)
// la freccia: a meta' fra il 6 e il 7, girata dal 6 al 7 (fr_corta punta a
// sinistra: angolo = direzione - 180)
const L7_ARROW = (() => {
  const [x6, y6] = L6_MARK, [x7, y7] = L7_MARK, dir = (datan2(-(y7 - y6), x7 - x6) * 180) / Math.PI; // (datan2: la prova del determinismo, §9.152)
  return [Math.round((x6 + x7) / 2), Math.round((y6 + y7) / 2), 0.75, 1.0, Math.round(dir - 180)];
})();

// [§9.261, indicazione dell'autore] il livello 8 (cap_l8): a sinistra del 7,
// un po' piu' su (dove l'autore ha messo la croce rossa sulla sua foto del
// menu), con la freccia dal 7
export const L8_MARK = [-332, -95];
const L8_LABEL = [L8_MARK[0], L8_MARK[1] - 85];
const L8_ARROW = (() => {
  const [x7, y7] = L7_MARK, [x8, y8] = L8_MARK, dir = (datan2(-(y8 - y7), x8 - x7) * 180) / Math.PI;
  return [Math.round((x7 + x8) / 2), Math.round((y7 + y8) / 2), 0.75, 1.0, Math.round(dir - 180)];
})();

// [§9.275, indicazione dell'autore] il livello 9 (cap_l9, la torre e la
// catapulta): a sinistra dell'8, un po' piu' giu' (la croce rossa della sua
// foto del menu, misurata coi numeri dell'1, del 7 e dell'8 della foto:
// stessa scala e stesso centro del gioco), con la freccia dall'8
export const L9_MARK = [-592, -141];
const L9_LABEL = [L9_MARK[0], L9_MARK[1] - 85];
const L9_ARROW = (() => {
  const [x8, y8] = L8_MARK, [x9, y9] = L9_MARK, dir = (datan2(-(y9 - y8), x9 - x8) * 180) / Math.PI;
  return [Math.round((x8 + x9) / 2), Math.round((y8 + y9) / 2), 0.75, 1.0, Math.round(dir - 180)];
})();

// [§9.261] Dove sta la mappa della campagna (MX: il suo centro) e quanto e'
// grande (k): il segnalino dell'1 (663 px a destra del centro, largo 171)
// dentro lo schermo, come prima (§9.27); con l'8 sbloccato anche il suo
// (332 px a sinistra, largo 120) a destra dell'elenco dei livelli (bordo
// destro listR): se non ci stanno tutti e due, piu' piccola
// ([§9.275] col 9 sbloccato il segnalino piu' a sinistra e' il suo)
const CAMP_RIGHT = 663 + 85, CAMP_LEFT8 = -L8_MARK[0] + 60, CAMP_LEFT9 = -L9_MARK[0] + 60;
export function campaignFit(W, listR, shown) {
  const right = W - 20 - CAMP_RIGHT;
  if (shown < 8) return { MX: W / 2 + Math.min(0, W / 2 - 20 - CAMP_RIGHT), k: 1 };
  const L = shown >= 9 ? CAMP_LEFT9 : CAMP_LEFT8;
  const left = listR + 10 + L;
  if (left <= right) return { MX: Math.min(right, Math.max(left, W / 2)), k: 1 };
  const k = (W - 20 - (listR + 10)) / (CAMP_RIGHT + L);
  return { MX: listR + 10 + L * k, k };
}

function drawCampaign(i, g, d, W, H) {
  d.setAlpha(0.9);
  // [§9.27] la mappa (1597 px, centrata) si sposta a sinistra quanto serve
  // perche' il segnalino del livello 1 (la citta', 663 px a destra del
  // centro, largo 171) resti nello schermo: sotto i 1536 px di larghezza
  // usciva a destra. A sinistra c'e' comunque l'elenco dei livelli.
  // [§9.261] col segnalino dell'8 (a sinistra del 7) la mappa, dall'8 all'1,
  // non sta piu' accanto all'elenco dei livelli sugli schermi stretti (a
  // 1280 px l'8 finiva sotto l'elenco): fra l'elenco e il bordo destro,
  // rimpicciolita (k) solo se non ci sta
  const { MX, k } = campaignFit(W, i.listR || 290, shownCount(g));
  const X = (x) => MX + x * k, Y = (y) => H / 2 + y * k;
  const spr = (name, x, y) => d.spriteExt(name, 0, X(x), Y(y), k, k, 0, c.white, d.alpha);
  const arrow = (A) => d.spriteExt("fr_corta", 0, X(A[0]), Y(A[1]), A[2] * k, A[3] * k, A[4], c.white, 1);
  spr("mappa_camp", 0, 0);
  // [Richiesta dell'autore] i pannelli di vetro sfocano la mappa, non la
  // battaglia sotto
  d.refreshGlass();
  if (i.sblocco === 0 && g.unlock > 0) {
    // segnaposto dei livelli sulla mappa
    d.setColour(DARKRED);
    d.setFont("GUI_1");
    d.setHalign("center");
    if (i.lvlshown > 0) {
      spr("cap1", 663, 78);
      d.text(X(663), Y(128), "1.");
    }
    if (i.lvlshown > 1) {
      spr("cap2", 463, 28);
      spr("fr_corta", 563, 53);
      d.text(X(463), Y(88), "2.");
    }
    // [§9.13, richiesta dell'autore] il livello 3: il monastero e la
    // freccia dal 2 ([§9.51] il segnalino disegnato dall'autore, cap_l3)
    if (i.lvlshown > 2) {
      spr("cap_l3", ...L3_MARK);
      arrow(L3_ARROW);
      d.text(X(L3_LABEL[0]), Y(L3_LABEL[1]), "3.");
    }
    // [§9.51] il livello 4: il ponte (cap_l4) e la freccia dal 3
    if (i.lvlshown > 3) {
      spr("cap_l4", ...L4_MARK);
      arrow(L4_ARROW);
      d.text(X(L4_LABEL[0]), Y(L4_LABEL[1]), "4.");
    }
    if (i.lvlshown > 4) {
      spr("cap_l5", ...L5_MARK);
      arrow(L5_ARROW);
      d.text(X(L5_LABEL[0]), Y(L5_LABEL[1]), "5.");
    }
    if (i.lvlshown > 5) {
      spr("cap_l6", ...L6_MARK);
      arrow(L6_ARROW);
      d.text(X(L6_LABEL[0]), Y(L6_LABEL[1]), "6.");
    }
    if (i.lvlshown > 6) { // §9.179
      spr("cap_l7", ...L7_MARK);
      arrow(L7_ARROW);
      d.text(X(L7_LABEL[0]), Y(L7_LABEL[1]), "7.");
    }
    if (i.lvlshown > 7) { // §9.261
      spr("cap_l8", ...L8_MARK);
      arrow(L8_ARROW);
      d.text(X(L8_LABEL[0]), Y(L8_LABEL[1]), "8.");
    }
    if (i.lvlshown > 8) { // §9.275
      spr("cap_l9", ...L9_MARK);
      arrow(L9_ARROW);
      d.text(X(L9_LABEL[0]), Y(L9_LABEL[1]), "9.");
    }
    d.setColour(c.black);
    d.setFont("overdue");
  }
  // [§9.47] l'elenco si allarga per il nome piu' lungo (con Cinzel il
  // tedesco usciva di 1 px): bordo destro i.listR, prima fisso a 290
  d.setFont("overdue");
  let longest = 0;
  LEVELS.forEach((name, k) => { if (shownLevel(g, k + 1)) longest = Math.max(longest, d.stringWidth(k + 1 + ". " + tr(name))); });
  i.listR = Math.max(290, 40 + longest + 20);
  d.setAlpha(0.69);
  d.roundrectColourExt(20, 20, i.listR + 10, 90 + 40 * shownCount(g), 60, 60, c.white, c.white, false);
  d.setAlpha(i.c_indhover ? 0.99 : 0.69);
  d.circleColour(W - 50, 50, 30, c.white, c.white, false);
  d.setAlpha(i.c_unlhover ? 0.99 : 0.69);
  if (i.sblocco === 0) d.circleColour(W - 120, 50, 30, c.white, c.white, false);
  d.setAlpha(0.99);
  // la storia del livello sotto il puntatore
  d.setFont("overdue");
  if (i.lvlhover > 0) d.roundrectColourExt(30, 35 + 40 * i.lvlhover, i.listR, 85 + 40 * i.lvlhover, 50, 50, c.white, c.white, false);
  if (i.lvlshown > 0) {
    i.testo_c = STORY[i.lvlshown] ? tr(STORY[i.lvlshown]) : tr("Coming soon");
    // [C, §3.20 n.73] l'altezza si misura con righe da 40 px, il testo si
    // scrive con righe da 30
    i.testo_h = d.stringHeightExt(i.testo_c, 40, W - 80);
  }
  d.setAlpha(1);
  d.spriteExt("ico_indietro", 0, W - 50, 50, 0.6, 0.6, 0, c.white, 1);
  if (i.sblocco === 0) d.sprite("ico_lock", 0, W - 120, 50);
  d.setAlpha(0.8);
  d.setHalign("left");
  d.setValign("middle");
  d.setColour(c.black);
  d.setFont("GUI_1");
  d.text(40, 50, "Collapse");
  d.setFont("overdue");
  LEVELS.forEach((name, k) => {
    const n = k + 1;
    if (!shownLevel(g, n)) return;
    d.setAlpha(0.8);
    d.text(40, 60 + 40 * n, n + ". " + tr(name));
  });
  d.setValign("top");
  d.setAlpha(0.69);
  // [§9.302, richiesta dell'autore] dove la storia non ci sta sotto
  // l'elenco dei livelli (schermi bassi: a 1024 x 600 con tutti i livelli)
  // non si mostra
  if (H - 50 - i.testo_h >= 90 + 40 * shownCount(g) + 10) {
    d.roundrectColourExt(30, H - 30, W - 30, H - 50 - i.testo_h, 50, 50, c.white, c.white, false);
    d.setAlpha(0.8);
    d.textExt(40, H - 40 - i.testo_h, i.testo_c, 30, W - 80);
  }
  if (i.sblocco === 1) drawLock(i, d, W, H);
}

function drawLock(i, d, W, H) {
  WHEEL_X.forEach((dx, k) => {
    d.setAlpha(i.combHover && i.combHover[0] === k ? 0.99 : 0.69);
    d.roundrectColourExt(W / 2 + dx - 50, H / 2 - 100, W / 2 + dx + 50, H / 2 + 100, 50, 50, c.white, c.white, false);
  });
  d.setAlpha(i.sblocco_hover ? 0.99 : 0.69);
  d.roundrectColourExt(W / 2 - 170, H / 2 + 120, W / 2 + 170, H / 2 + 170, 50, 50, c.white, c.white, false);
  for (const dx of WHEEL_X) {
    d.spriteExt("ico_back", 0, W / 2 + dx, H / 2 - 70, 0.5, 0.5, 270, c.white, 1);
    d.spriteExt("ico_back", 0, W / 2 + dx, H / 2 + 70, 0.5, 0.5, 90, c.white, 1);
  }
  d.setFont("gui_sblocco");
  d.setValign("middle");
  d.setHalign("center");
  d.setAlpha(0.8);
  d.setColour(mergeColour(c.black, c.red, Math.max(0, Math.min(1, i.redamount))));
  WHEEL_X.forEach((dx, k) => d.text(W / 2 + dx, H / 2, i.comb[k]));
  d.setFont("overdue");
  // [§9.27] icona e scritta centrate insieme, l'icona a sinistra della
  // scritta: in francese, spagnolo, portoghese e tedesco la scritta, piu'
  // lunga, finiva sotto l'icona (che stava ferma a -63)
  const label = tr("Unlock level"), tw = d.stringWidth(label), ICON = 32, GAP = 10;
  const left = W / 2 - (ICON + GAP + tw) / 2;
  d.spriteExt("ico_lock", 0, left + ICON / 2, H / 2 + 144, 0.5, 0.5, 0, c.white, 1);
  d.setColour(c.black);
  d.setHalign("left");
  d.text(left + ICON + GAP, H / 2 + 145, label);
  d.setHalign("center");
}

// fog_controller [C]: 13 nuvole (fog01) attorno a se', di nuovo ogni 2000
// passi
const CLOUDS = [[0, 200], [400, 200], [800, 200], [0, 100], [400, 100], [800, 100], [0, 0], [400, 0], [800, 0],
                [1200, 100], [-400, 100], [400, -100], [400, 300]];
export function fogController() {
  const spawn = (i, w) => {
    for (const [dx, dy] of CLOUDS) w.create("fog01", i.x + dx, i.y + dy);
    i.alarm.set(0, 2000);
  };
  return { create(i, w) { i.sprite_index = null; spawn(i, w); }, alarm0: spawn };
}

// fog01 [C]: compare in 30 passi, va a destra a 1 px per passo, dopo 4970
// passi svanisce e a 5000 sparisce
export function fog01() {
  return {
    create(i) {
      i.depth = -i.y - 100;
      i.alfa = 0;
      i.alarm.set(0, 5000);
      i.alarm.set(1, 1);
      i.alarm.set(2, 4970);
      i.direction = 0; // action_move("000001000", 1): a destra
      i.speed = 1;
    },
    alarm0(i, w) { w.destroy(i); },
    alarm1(i) { if (i.alfa < 1) { i.alfa += 0.034; i.alarm.set(1, 1); } },
    alarm2(i) { if (i.alfa > 0) { i.alfa -= 0.034; i.alarm.set(2, 1); } },
    draw(i, w, d) {
      d.setAlpha(i.alfa);
      d.sprite("fog1", 0, i.x, i.y);
      d.setAlpha(1);
    },
  };
}
