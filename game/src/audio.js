// [§9.137] Gli effetti sonori (il gioco originale non ne ha). Web Audio:
// - i suoni sono in assets/audio/ (tools/18_audio.py): audio.json dice, per
//   ogni nome, i file delle varianti; si scaricano tutti all'avvio, in
//   sottofondo (pochi KB l'uno), e un suono non ancora pronto non si sente;
// - il browser lascia partire l'audio solo dopo un gesto del giocatore:
//   l'AudioContext nasce (o riprende) al primo clic o tasto (unlock); fino
//   ad allora play() non fa niente (anche nelle prove senza gesti);
// - play(nome, x, y) sceglie una variante a caso (non la stessa di prima),
//   con altezza e volume un po' diversi ogni volta; il volume cala con la
//   distanza dalla vista (zero a FAR px fuori dal bordo) e il suono va un po'
//   a destra o a sinistra secondo dove succede (pan);
// - al massimo VOICES suoni uguali insieme, e non due dello stesso nome a
//   meno di MIN_GAP ms: 40 boscaioli non fanno 40 colpi nello stesso istante;
// - [§9.141] i suoni continui (la pioggia, gli incendi §9.167): ambient(nome, livello, pan);
// - [§9.143] la musica, a parti in loop: music({ nome: volume });
// - [§9.168] il clic dei pulsanti dell'interfaccia: ui(nome).
// - [§9.294] la vittoria (e [§9.295] la sconfitta): ending(nome, s), la musica sfuma e poi il suono.
import { dhypot } from "./dmath.js"; // §9.152
import { vrand } from "./rng.js"; // §9.152

const FAR = 700;      // px di mondo oltre il bordo della vista a cui il suono si spegne
const PAN = 0.6;      // pan massimo (ai bordi della vista)
const VOICES = 4;     // voci dello stesso suono insieme
const MIN_GAP = 45;   // ms minimi fra due suoni dello stesso nome
const PITCH = 0.07;   // +- velocita' di riproduzione (altezza)
const GAIN_VAR = 0.15; // +- volume
const FADE_TAU = 1;   // [§9.141] s: costante di tempo con cui un suono continuo segue il suo livello
const MUSIC_WAIT = 20; // [§9.290] s: quanto la barra di caricamento aspetta al piu' la musica
const MUSIC_TAU = 2.5; // [§9.143] s: con cui una parte della musica segue il suo volume
const MUSIC_OUT = 1.5; // [§9.161] s: con cui sfumano le parti del brano che ha finito il turno
export const JINGLE_IN = 0.3; // [§9.296] s: la dissolvenza in entrata dei suoni della fine (vittoria, sconfitta)
// [§9.175, richiesta dell'autore] i suoni "lontani" (play con far: i crolli
// degli edifici, il sasso della catapulta): fuori dalla vista non si
// spengono a FAR px ma si sentono attutiti e riverberati fino a FAR_RANGE px
// dal bordo; verso il fondo piu' piano, piu' cupi e piu' riverbero
export const DISTANT = {
  range: 3500,          // px di mondo oltre il bordo della vista: il piu' lontano
  gain: [0.7, 0.25],    // volume (dry + wet) appena fuori e in fondo
  cutoff: [4500, 600],  // Hz del passa-basso (attutito)
  wet: [0.3, 0.75],     // quanto riverbero
  reverbSec: 2.2,       // la coda del riverbero (risposta all'impulso generata)
};
const lerp = (a, b, t) => a + (b - a) * t;
// [§9.161] senza scaletta (le prove, una room senza musicPlan): un brano solo
// con le parti che arrivano
const DEFAULT_PLAN = { segs: [["loop1", Infinity]], full: false, brani: {}, tau: {} };
// il turno della scaletta al secondo t della musica: brano, inizio (s),
// chiave (cambia a ogni turno), full (il primo turno, se la scaletta lo vuole)
export function planAt(plan, t) {
  const segs = plan.segs;
  // ([§9.278] played: quanto il brano del turno ha gia' suonato nei giri
  // della scaletta prima di questo; con un brano solo, tutto da t0)
  if (segs.length === 1 || !(t >= 0)) return { brano: segs[0][0], start: 0, key: "0", full: !!plan.full, played: 0 };
  const T = segs.reduce((a, [, d]) => a + d, 0), round = Math.floor(t / T);
  let u = t - round * T, k = 0, start = round * T;
  while (k < segs.length - 1 && u >= segs[k][1]) { u -= segs[k][1]; start += segs[k][1]; k++; }
  return { brano: segs[k][0], start, key: round + ":" + k, full: !!plan.full && round === 0 && k === 0,
           played: round * segs.filter(([b]) => b === segs[k][0]).reduce((a, [, d]) => a + d, 0) + segs.slice(0, k).filter(([b]) => b === segs[k][0]).reduce((a, [, d]) => a + d, 0) };
}

// [§9.392] Il giro di una parte della musica dentro il suo file: [da dove, quanto
// dura] in s, in campioni interi. I file hanno un margine prima e dopo il giro
// (tools/18_audio.py _margin), dove resta lo sporco che l'MP3 mette ai bordi:
// si sentiva come un piccolo schiocco a ogni ripartenza. Senza margine (o con
// un file piu' corto del previsto) il giro e' il file intero
export function loopSpan(giro, buffer) {
  const D = buffer.duration, sr = buffer.sampleRate || 48000;
  if (!giro || D < giro[0] + giro[1]) return [0, D];
  return [Math.round(giro[0] * sr) / sr, Math.round(giro[1] * sr) / sr];
}

export class SoundBank {
  constructor(base = "assets/audio/") {
    this.base = base;
    this.ctx = null;
    this.master = null;
    this.enabled = true;   // settings.sfx (menu di pausa)
    this.world = true;     // [§9.139] i suoni del mondo (no nella battaglia di sfondo del menu principale)
    this.volume = 1;
    this.sounds = new Map(); // nome -> { buffers: [], gain, last, playing, at }
    this.ambients = new Map(); // [§9.141] nome -> { src, g, target, zeroAt }: i suoni continui (la pioggia)
    this.layers = new Map();   // [§9.143] nome -> { src, g, target }: le parti della musica che suonano
    this.hits = new Set();     // [§9.325] i colpi della musica che suonano (o stanno per): { src, g }
    this.hitsDone = new Set(); // [§9.325] i colpi del turno gia' programmati (chiave del turno e indice)
    this.musicEnabled = true;  // settings.music (menu di pausa)
    this.musicVolume = 1;      // [§9.207] il volume della musica (musicBus), dal cursore del menu di pausa
    this.musicRoom = true;     // la musica in questa room (app.js; [§9.280] anche nel menu principale)
    this.musicBus = null;
    this.musicT0 = null;       // l'istante (AudioContext) in cui e' partita la musica
    // [§9.161] la scaletta dei brani della room (music.js musicPlan; app.js) e
    // il brano che suona: nome, turno (indice in segs, quante volte), inizio
    this.musicPlan = null;
    this.brano = null;
    this.cam = null;         // la vista: { x, y, w, h }
    this.reverb = null;      // [§9.175] il riverbero dei suoni lontani (ConvolverNode, creato al primo uso)
    this.musicHeld = false;  // [§9.294] la musica ferma per la vittoria o la sconfitta (ending, musicResume)
    this.jingleBus = null;   // [§9.294] il volume dei suoni della fine (quello della musica)
    this.jingleNow = null;   // il suono della fine che suona: { src, g }
    this.endingAt = null;    // [§9.297] l'istante (AudioContext) in cui e' cominciata la fine (ending)
    this._manifest = null;
  }

  // Le varianti di ogni suono (audio.json); si decodificano quando c'e'
  // l'AudioContext (dopo il primo gesto).
  // [§9.290] Solo gli effetti: le parti della musica le carica loadMusic,
  // quelle della room, durante la barra di caricamento
  load() {
    if (!this._loading) this._loading = this._load();
    return this._loading;
  }

  async _load() {
    try {
      const r = await fetch(this.base + "audio.json");
      if (!r.ok) return;
      this._manifest = await r.json();
      this._raw = new Map();
      await Promise.all(Object.entries(this._manifest.sounds || {}).filter(([, s]) => !s.music).map(async ([name, s]) => {
        const files = await Promise.all(s.files.map(async (f) => {
          try { const q = await fetch(this.base + f); return q.ok ? await q.arrayBuffer() : null; } catch (e) { return null; }
        }));
        this._raw.set(name, { files: files.filter(Boolean), gain: s.gain ?? 1, pitch: s.pitch ?? PITCH });
      }));
      if (this.ctx) this._decode();
    } catch (e) { /* niente audio: il gioco va avanti muto */ }
  }

  _decode() {
    if (!this._raw || this._decoding) return;
    this._decoding = true;
    for (const [name, s] of this._raw) {
      const entry = { buffers: [], gain: s.gain, pitch: s.pitch, last: -1, playing: 0, at: -1e9 };
      this.sounds.set(name, entry);
      for (const ab of s.files) {
        // decodeAudioData consuma il buffer: una copia
        this.ctx.decodeAudioData(ab.slice(0)).then((b) => entry.buffers.push(b)).catch(() => {});
      }
    }
  }

  // [§9.290, proposta dell'autore: "includiamo nella barra dei caricamenti
  // dei livelli anche il caricamento della traccia o delle tracce del
  // livello cosi' appena parte il livello in contemporanea parte la musica"]
  // Le parti della musica della room (music.js musicParts): scaricate e
  // decodificate (onProgress(fatte, tutte), una per parte), poi la promessa
  // si risolve; al piu' MUSIC_WAIT s (una rete lenta non ferma il gioco: le
  // parti arrivate dopo entrano quando ci sono). Ogni room e' una pagina:
  // gli altri brani non si scaricano ne' occupano memoria.
  async loadMusic(names, onProgress = () => {}) {
    const want = [...new Set(names)];
    let done = 0;
    onProgress(0, want.length);
    if (!want.length) return;
    const one = async (name) => {
      try {
        await this.load();
        const s = this._manifest && this._manifest.sounds && this._manifest.sounds[name];
        if (!s || this.sounds.has(name) || !this._ensureCtx()) return;
        const bufs = await Promise.all(s.files.map(async (f) => {
          try {
            const q = await fetch(this.base + f);
            return q.ok ? await this.ctx.decodeAudioData(await q.arrayBuffer()) : null;
          } catch (e) { return null; }
        }));
        this.sounds.set(name, { buffers: bufs.filter(Boolean), gain: s.gain ?? 1, pitch: s.pitch ?? PITCH, giro: s.giro, last: -1, playing: 0, at: -1e9 });
      } finally { onProgress(++done, want.length); }
    };
    let timer;
    await Promise.race([Promise.all(want.map(one)), new Promise((r) => { timer = setTimeout(r, MUSIC_WAIT * 1000); })]);
    clearTimeout(timer);
  }

  // L'AudioContext: [§9.290] creato anche prima del primo gesto (per
  // decodificare la musica durante la barra di caricamento): il browser lo
  // tiene sospeso finche' non lo permette, unlock lo riprende. Niente suona
  // finche' non e' "running" (music, play, ambient).
  _ensureCtx() {
    if (this.ctx) return this.ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this._decode();
    } catch (e) { this.ctx = null; }
    return this.ctx;
  }

  // Al primo gesto del giocatore (input.js lo chiama a ogni clic o tasto)
  unlock() {
    try {
      if (!this._ensureCtx()) return;
      if (this.ctx.state === "suspended") this.ctx.resume();
    } catch (e) { /* niente audio */ }
  }

  // (spenti: i suoni continui si spengono subito, anche a gioco in pausa,
  // quando il manager non li aggiorna)
  setEnabled(on) {
    this.enabled = !!on;
    if (!this.enabled) for (const name of [...this.ambients.keys()]) this._stopAmbient(name);
  }

  // [§9.141] Un suono continuo (loop, audio.json "loop") al volume level
  // (0-1) per il suo gain, senza posizione: parte la prima volta che level e'
  // sopra 0 (da un punto a caso del giro), segue level dolcemente (FADE_TAU)
  // e si ferma qualche secondo dopo che level e' tornato a 0. La pioggia lo
  // chiama a ogni passo col livello delle gocce (manager.js), che sale e
  // scende in 5 s: il suono entra ed esce con loro.
  // [§9.167] pan (-1..1, gli incendi: da che parte della vista sono), seguito
  // dolcemente come il volume; la pioggia non lo da' (0)
  // [§9.388] at: da che punto del giro parte (s; se no a caso): le onde del
  // mare, a tempo con quelle disegnate (surf.js)
  ambient(name, level, pan = 0, at = null) {
    const ctx = this.ctx, s = this.sounds.get(name);
    let a = this.ambients.get(name);
    const ok = this.enabled && this.world && ctx && ctx.state === "running" && s && s.buffers.length;
    const target = ok ? Math.max(0, Math.min(1, level || 0)) * s.gain : 0;
    if (!a) {
      if (target <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = s.buffers[0];
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      src.connect(g).connect(p || this.master);
      if (p) p.connect(this.master);
      const from = at === null ? vrand() * src.buffer.duration : at % src.buffer.duration;
      src.start(0, from);
      a = { src, g, p, target: 0, pan: 0, zeroAt: null, t0: ctx.currentTime - from };
      this.ambients.set(name, a);
    }
    if (a.p && Math.abs(pan - a.pan) > 0.01) {
      a.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime, FADE_TAU);
      a.pan = pan;
    }
    if (Math.abs(target - a.target) > 0.0005) {
      a.g.gain.setTargetAtTime(target, ctx.currentTime, FADE_TAU);
      a.target = target;
    }
    if (target > 0) a.zeroAt = null;
    else if (a.zeroAt === null) a.zeroAt = ctx.currentTime;
    else if (ctx.currentTime - a.zeroAt > FADE_TAU * 6) this._stopAmbient(name);
  }

  // [§9.388] a che punto del suo giro e' un suono continuo (s), o null se non suona
  ambientAt(name) {
    const a = this.ambients.get(name);
    return a && this.ctx ? (this.ctx.currentTime - a.t0) % a.src.buffer.duration : null;
  }

  // [§9.143] La musica: le parti in loop (audio.json "music"), ognuna lunga
  // quanto vuole, che partono tutte nello stesso istante e girano ognuna sul
  // suo giro (gli archi 42 s, il field 92: si sfasano come nella traccia
  // unita dell'autore). Una parte decodificata dopo entra al punto giusto del
  // suo giro, come se fosse partita con le altre. Il gioco da' il volume di
  // ciascuna, 0-1 (per il suo gain), con music({ nome: volume }) (music.js,
  // dal manager); il volume lo segue in MUSIC_TAU s (o con i tempi della
  // parte, plan.tau: [salita, discesa]). La musica ha un suo volume generale
  // (musicBus), fuori dagli effetti.
  // [§9.161] I brani: la scaletta della room (musicPlan, music.js) dice quale
  // brano suona e per quanto, a turno; le parti di un brano partono insieme
  // all'inizio del suo turno (branoT0: a tempo fra loro, il brano 2 ha giri
  // di 4, 10 e 40 s), quelle del brano finito sfumano (MUSIC_OUT) e si
  // fermano. levels puo' essere una funzione del brano che suona: info =
  // { brano, elapsed (s dall'inizio del turno), full (il primo turno al
  // pieno) }.
  music(levels) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    if (this.musicHeld) return; // §9.294: dopo la vittoria (o la sconfitta) la musica tace
    if (!this.musicEnabled || !this.musicRoom) { this._stopMusic(); return; }
    if (!this.musicBus) {
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicVolume; // §9.207
      this.musicBus.connect(ctx.destination);
    }
    if (this.musicT0 === null) { this.musicT0 = ctx.currentTime + 0.05; this.brano = null; }
    const plan = this.musicPlan || DEFAULT_PLAN;
    const now = Math.max(ctx.currentTime, this.musicT0);
    const seg = planAt(plan, now - this.musicT0);
    if (!this.brano || this.brano.key !== seg.key) {
      // il turno nuovo: le parti degli altri brani sfumano
      const keep = new Set((plan.brani[seg.brano] || { parts: [] }).parts);
      for (const [name, L] of this.layers) {
        if (keep.has(name) && this.brano && this.brano.name === seg.brano) continue;
        try {
          L.g.gain.cancelScheduledValues(ctx.currentTime);
          L.g.gain.setTargetAtTime(0, ctx.currentTime, MUSIC_OUT);
          L.src.stop(ctx.currentTime + MUSIC_OUT * 6);
        } catch (e) { /* gia' ferma */ }
        this.layers.delete(name);
      }
      this._stopHits(MUSIC_OUT); // §9.325
      this.brano = { key: seg.key, name: seg.brano, t0: this.musicT0 + seg.start, full: seg.full, played: seg.played || 0 };
      // [§9.292] la dissolvenza in entrata del brano (BRANI fadeIn, il brano
      // 4 del menu): il volume della musica da 0 al suo valore in fadeIn s
      // dall'inizio del turno (un brano solo in scaletta: il bus e' di tutti)
      const fi = (plan.brani[seg.brano] || {}).fadeIn;
      if (fi > 0) {
        const g = this.musicBus.gain, t0 = Math.max(ctx.currentTime, this.brano.t0);
        g.cancelScheduledValues(ctx.currentTime);
        g.setValueAtTime(0, ctx.currentTime);
        g.setValueAtTime(0, t0);
        g.linearRampToValueAtTime(this.musicVolume, t0 + fi);
      }
    }
    const B = this.brano, info = { brano: B.name, elapsed: now - B.t0, full: B.full, played: B.played || 0, offset: plan.seqOffset || 0 }; // (§9.282: offset)
    const lv = typeof levels === "function" ? levels(info) : levels;
    const parts = plan.brani[B.name] ? plan.brani[B.name].parts : Object.keys(lv);
    // [§9.325] i colpi (music.js seq5Hits): [nome, fra quanti s, indice],
    // ognuno una volta, intero, dal suo primo campione, al volume della parte
    for (const [name, dt, k] of (lv && lv._hits) || []) {
      const key = B.key + ":" + k, s = this.sounds.get(name);
      if (this.hitsDone.has(key) || !s || !s.buffers.length) continue;
      this.hitsDone.add(key);
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = s.buffers[0];
      g.gain.value = s.gain;
      src.connect(g).connect(this.musicBus);
      src.start(ctx.currentTime + Math.max(0, dt));
      const H = { src, g };
      this.hits.add(H);
      src.onended = () => { this.hits.delete(H); try { g.disconnect(); } catch (e) { /* gia' staccato */ } };
    }
    // [§9.289] i cambi programmati (music.js seq4Next): { nome: [volume, fra
    // quanti s] }, il volume nuovo dal primo campione del giro dopo
    const at = (lv && lv._at) || {};
    for (const name of parts) {
      const level = at[name] ? at[name][0] : lv[name];
      const delay = at[name] ? Math.max(0, at[name][1]) : 0;
      if (level === undefined) continue;
      const s = this.sounds.get(name);
      if (!s || !s.buffers.length) continue; // non ancora decodificata (o non c'e')
      let L = this.layers.get(name);
      if (!L) {
        const src = ctx.createBufferSource();
        src.buffer = s.buffers[0];
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(g).connect(this.musicBus);
        const [from, d] = loopSpan(s.giro, src.buffer), t = Math.max(ctx.currentTime, B.t0);
        src.loopStart = from;
        src.loopEnd = from + d;
        src.start(t, from + (((t - B.t0) % d) + d) % d);
        L = { src, g, target: 0 };
        this.layers.set(name, L);
      }
      const target = Math.max(0, Math.min(1, level || 0)) * s.gain;
      if (Math.abs(target - L.target) > 0.002) {
        const [up, down] = (plan.tau && plan.tau[name]) || [MUSIC_TAU, MUSIC_TAU];
        // (il primo turno al pieno: le parti entrano gia' al loro volume)
        if (B.full && L.target === 0 && now - B.t0 < 1) L.g.gain.setValueAtTime(target, ctx.currentTime);
        else L.g.gain.setTargetAtTime(target, ctx.currentTime + delay, target > L.target ? up : down);
        L.target = target;
      }
    }
  }

  // [§9.207, richiesta dell'autore] I volumi dei cursori del menu di pausa
  // (v 0-1, la posizione): il guadagno e' il quadrato (l'orecchio sente
  // cosi': a meta' cursore un quarto della potenza); a 0 spenti, come gli
  // interruttori di prima (niente suoni continui, la musica si ferma)
  setSfxVolume(v) {
    this.volume = v * v;
    if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    this.setEnabled(v > 0);
  }
  setMusicVolume(v) {
    this.musicVolume = v * v;
    if (this.musicBus) {
      // ([§9.292] il cursore mosso durante la dissolvenza: la si ferma dove e')
      const g = this.musicBus.gain, now = this.ctx.currentTime;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else g.cancelScheduledValues(now);
      g.setTargetAtTime(this.musicVolume, now, 0.05);
    }
    if (this.jingleBus) this.jingleBus.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.05); // §9.294
    this.setMusicEnabled(v > 0);
  }

  // [§9.294, richiesta dell'autore: "quando l'utente vince deve esserci un
  // fade out della soundtrack in corso che deve prendere il tempo che di
  // solito prende il blur dell'interfaccia al momento della vittoria, poi
  // parte questo suono (no loop)"] La musica sfuma in `fade` s (endgame.js:
  // la sfocatura della vittoria, VICTORY.blurIn) e si ferma; parte una volta
  // il suono `name` (stereo), col volume della musica: alla fine della
  // sfumatura e poi ([§9.296]) all'inizio, con una breve dissolvenza. Una volta sola: le chiamate dopo non fanno niente, finche'
  // musicResume (la partita che continua) non ridà la musica.
  // [§9.295] Anche la sconfitta, col suo suono ("sconfitta"): la fine della
  // partita, vinta o persa (endgame.js), una volta sola.
  ending(name, fade) {
    if (this.musicHeld) return false;
    this.musicHeld = true;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return false;
    const t = ctx.currentTime;
    this.endingAt = t; // §9.297: il tempo degli effetti (endingTime)
    if (this.musicBus) {
      // la sfumatura: (1 - x)^2, che all'orecchio scende in modo uniforme
      // (una rampa lineare del guadagno resta forte a lungo e cade in fondo)
      const g = this.musicBus.gain, v = g.value, n = 32, curve = new Float32Array(n);
      for (let k = 0; k < n; k++) { const x = k / (n - 1); curve[k] = v * (1 - x) * (1 - x); }
      g.cancelScheduledValues(t);
      try { g.setValueCurveAtTime(curve, t, fade); } catch (e) { g.setValueAtTime(v, t); g.linearRampToValueAtTime(0, t + fade); }
      for (const L of this.layers.values()) { try { L.src.stop(t + fade + 0.05); } catch (e) { /* gia' ferma */ } }
      this.layers.clear();
      this.musicT0 = null;
      this.brano = null;
    }
    // ([§9.296, richiesta dell'autore: "facciamoli partire con un
    // leggerissimo fade in appena inizia il fade out della soundtrack"] il
    // suono entra subito, mentre la musica sfuma, in JINGLE_IN s; prima
    // partiva a sfumatura finita)
    return this.jingle(name, t, JINGLE_IN);
  }

  // [§9.294] Un suono della musica (la vittoria): una volta, dall'istante
  // `when` (AudioContext), col volume della musica (jingleBus), non con
  // quello degli effetti; senza variazioni d'altezza ne' di volume
  // ([§9.296] fadeIn: s della dissolvenza in entrata, lineare da 0)
  jingle(name, when = 0, fadeIn = 0) {
    const ctx = this.ctx, s = this.sounds.get(name);
    if (!ctx || ctx.state !== "running" || !this.musicEnabled || !s || !s.buffers.length) return false;
    if (!this.jingleBus) {
      this.jingleBus = ctx.createGain();
      this.jingleBus.gain.value = this.musicVolume;
      this.jingleBus.connect(ctx.destination);
    }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = s.buffers[0];
    const t0 = Math.max(when, ctx.currentTime);
    if (fadeIn > 0) { g.gain.value = 0; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(s.gain, t0 + fadeIn); }
    else g.gain.value = s.gain;
    src.connect(g).connect(this.jingleBus);
    src.start(t0);
    const J = { src, g };
    src.onended = () => { if (this.jingleNow === J) this.jingleNow = null; };
    this.jingleNow = J;
    return true;
  }

  // [§9.297] Da quanti secondi e' cominciata la fine (ending), col clock del
  // suono: gli effetti di endfx.js a tempo col suono. null senza audio
  endingTime() {
    const ctx = this.ctx;
    return ctx && ctx.state === "running" && this.endingAt !== null ? ctx.currentTime - this.endingAt : null;
  }

  // [§9.297] L'inviluppo del suono `name` (tools/18_audio.py, audio.json
  // "envelope": il volume per banda nel tempo e i colpi), o null
  envelope(name) {
    const s = this._manifest && this._manifest.sounds && this._manifest.sounds[name];
    return (s && s.envelope) || null;
  }

  // [§9.294] Dopo la vittoria la partita continua (il tutorial, match): il
  // suono della vittoria sfuma in mezzo secondo e la musica riparte dal
  // principio, col suo volume
  musicResume() {
    if (!this.musicHeld) return;
    this.musicHeld = false;
    this.endingAt = null;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (this.jingleNow) {
      try { this.jingleNow.g.gain.setTargetAtTime(0, t, 0.12); this.jingleNow.src.stop(t + 0.8); } catch (e) { /* gia' fermo */ }
      this.jingleNow = null;
    }
    if (this.musicBus) { const g = this.musicBus.gain; g.cancelScheduledValues(t); g.setValueAtTime(this.musicVolume, t); }
  }

  setMusicEnabled(on) {
    this.musicEnabled = !!on;
    if (!this.musicEnabled) this._stopMusic();
  }

  // [§9.325] i colpi che suonano: giu' in tau s, poi fermi
  _stopHits(tau = 0.15) {
    const t = this.ctx.currentTime;
    for (const H of this.hits) {
      try { H.g.gain.cancelScheduledValues(t); H.g.gain.setTargetAtTime(0, t, tau); H.src.stop(t + tau * 6); } catch (e) { /* gia' fermo */ }
    }
    this.hits.clear();
    this.hitsDone.clear();
  }

  _stopMusic() {
    if (this.ctx && this.hits.size) this._stopHits();
    if (!this.layers.size) return;
    const t = this.ctx.currentTime;
    for (const L of this.layers.values()) {
      try {
        L.g.gain.cancelScheduledValues(t);
        L.g.gain.setTargetAtTime(0, t, 0.15);
        L.src.stop(t + 1);
      } catch (e) { /* gia' ferma */ }
    }
    this.layers.clear();
    this.musicT0 = null;
    this.brano = null;
  }

  _stopAmbient(name) {
    const a = this.ambients.get(name);
    if (!a) return;
    try {
      const t = this.ctx.currentTime;
      a.g.gain.cancelScheduledValues(t);
      a.g.gain.setTargetAtTime(0, t, 0.08);
      a.src.stop(t + 0.5);
    } catch (e) { /* gia' fermo */ }
    this.ambients.delete(name);
  }

  // Quanto si sente un punto del mondo: 1 dentro la vista, poi giu' fino a 0
  // a FAR px dal bordo; pan secondo la x nella vista
  placement(x, y) {
    const c = this.cam;
    if (!c || x === undefined) return [1, 0];
    const dx = Math.max(c.x - x, 0, x - (c.x + c.w)), dy = Math.max(c.y - y, 0, y - (c.y + c.h));
    const g = Math.max(0, 1 - dhypot(dx, dy) / FAR);
    const pan = Math.max(-1, Math.min(1, (x - (c.x + c.w / 2)) / (c.w / 2))) * PAN;
    return [g, pan];
  }

  // [§9.168] ui: un suono dell'interfaccia (il clic dei pulsanti): senza
  // posizione e anche dove i suoni del mondo sono spenti (il menu principale)
  ui(name, vol = 1) { return this.play(name, undefined, undefined, vol, true); }
  // [§9.171] un avviso della partita per chi guarda (edificio finito, unita'
  // pronta), senza posizione, solo se l'istanza e' sua (w.mine: nella partita
  // a due la sua parte; da solo il giocatore: i cantieri e i produttori sono
  // solo suoi)
  notice(name, w, i) { return w.mine(i) ? this.play(name) : false; }

  // [§9.175] dove sta un suono lontano: [volume, pan, t] con t 0 dentro la
  // vista e da 0 a 1 fuori, fino a DISTANT.range px dal bordo (oltre: muto)
  distantPlacement(x, y) {
    const c = this.cam;
    if (!c || x === undefined) return [1, 0, 0];
    const dx = Math.max(c.x - x, 0, x - (c.x + c.w)), dy = Math.max(c.y - y, 0, y - (c.y + c.h));
    const d = dhypot(dx, dy), pan = Math.max(-1, Math.min(1, (x - (c.x + c.w / 2)) / (c.w / 2))) * PAN;
    if (d <= 0) return [1, pan, 0];
    if (d > DISTANT.range) return [0, pan, 1];
    const t = d / DISTANT.range;
    return [lerp(DISTANT.gain[0], DISTANT.gain[1], t), pan, t];
  }

  // la risposta all'impulso del riverbero: rumore stereo che si spegne
  // (esponenziale), un po' piu' cupo verso la fine (media mobile che cresce)
  _reverb() {
    if (this.reverb || !this.ctx.createConvolver) return this.reverb;
    const ctx = this.ctx, sr = ctx.sampleRate, n = Math.floor(sr * DISTANT.reverbSec);
    const buf = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let prev = 0;
      for (let k = 0; k < n; k++) {
        const t = k / n, smooth = 0.2 + 0.75 * t;
        prev = prev * smooth + (vrand() * 2 - 1) * (1 - smooth);
        const u = 1 - t;
        d[k] = prev * u * u * u;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    conv.connect(this.master);
    this.reverb = conv;
    return conv;
  }

  // far: [§9.175] un suono che fuori dalla vista si sente lontano (attutito e
  // riverberato) invece di spegnersi a FAR px
  play(name, x, y, vol = 1, ui = false, far = false) {
    const ctx = this.ctx;
    if (!this.enabled || !(this.world || ui) || !ctx || ctx.state !== "running") return false;
    const s = this.sounds.get(name);
    if (!s || !s.buffers.length || s.playing >= VOICES) return false;
    const now = ctx.currentTime * 1000;
    if (now - s.at < MIN_GAP) return false;
    const [g, pan, dist] = far ? this.distantPlacement(x, y) : [...this.placement(x, y), 0];
    if (g <= 0.01) return false;
    let k = Math.floor(vrand() * s.buffers.length);
    if (s.buffers.length > 1 && k === s.last) k = (k + 1) % s.buffers.length;
    s.last = k; s.at = now; s.playing++;
    const src = ctx.createBufferSource();
    src.buffer = s.buffers[k];
    src.playbackRate.value = 1 + (vrand() * 2 - 1) * (s.pitch ?? PITCH); // §9.140: per suono (audio.json "altezza")
    const gain = ctx.createGain();
    gain.gain.value = g * vol * s.gain * (1 + (vrand() * 2 - 1) * GAIN_VAR);
    let node = src.connect(gain);
    // [§9.175] lontano: un passa-basso sempre piu' basso e il riverbero
    let wet = null;
    if (dist > 0 && ctx.createBiquadFilter) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = lerp(DISTANT.cutoff[0], DISTANT.cutoff[1], dist);
      node = node.connect(lp);
      const rv = this._reverb();
      if (rv) {
        const w = lerp(DISTANT.wet[0], DISTANT.wet[1], dist);
        wet = ctx.createGain();
        wet.gain.value = w;
        node.connect(wet).connect(rv);
        const dry = ctx.createGain();
        dry.gain.value = 1 - w * 0.6;
        node = node.connect(dry);
      }
    }
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(this.master);
    src.onended = () => { s.playing--; };
    src.start();
    return true;
  }
}

// l'audio del gioco (uno solo: lo usano il mondo e i comportamenti)
export const audio = new SoundBank();
