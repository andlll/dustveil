// [§9.381, richiesta dell'autore] I suoni del gioco sotto la musica del
// trailer. Le riprese annotano, fotogramma per fotogramma, i suoni che il
// gioco chiede (clip/<scena>.json, pagina.js); qui si mettono al loro posto
// nel montaggio, coi file, i volumi e le variazioni del gioco
// (game/assets/audio, audio.js), e si mescolano con la musica.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SR = 44100;
const FPS = 60, VOCI = 4, ATTESA = 0.045; // audio.js VOICES, MIN_GAP
// I volumi: con la musica a RIF dB (il piano) i colpi vanno al volume del
// gioco per COLPI, i continui a tanti dB (CONTINUI). Dove la musica e' piu'
// forte salgono con lei, di SEGUE dB ogni dB
const RIF = -23, SEGUE = 0.9, COLPI = 0.8, CONTINUI = { pioggia: -31, zoccoli: -27, fuoco: -28, fiume: -36 };
const EFFETTI = -4; // dB, tutti i suoni insieme (l'autore: "un po' piu' bassi")
const MUSICA = 0.84, POSTO = 0.3; // la musica nel mix (-1,5 dB), e quanto si abbassa ancora sotto un suono forte (al piu' -3 dB)
const CODA = 0.35, TETTO = 0.86; // s che un suono dura oltre lo stacco; picco finale (-1,3 dB)

const db = (x) => 10 ** (x / 20), LOG = (x) => 20 * Math.log10(Math.max(x, 1e-9));
export function leggi(file, ch = 2) {
  const b = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", String(ch), "-ar", String(SR), "-"], { maxBuffer: 1 << 30 });
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = Math.floor(x.length / ch);
  return Array.from({ length: ch }, (_, c) => { const y = new Float32Array(n); for (let k = 0; k < n; k++) y[k] = x[k * ch + c]; return y; });
}
export function scrivi(file, [l, r]) {
  const n = l.length, b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 4, 40);
  const q = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  for (let k = 0; k < n; k++) { b.writeInt16LE(q(l[k]), 44 + k * 4); b.writeInt16LE(q(r[k]), 46 + k * 4); }
  writeFileSync(file, b);
}
// il livello come lo sente l'orecchio (la curva K degli LUFS, a 44,1 kHz circa), in dB, fra due campioni
export function livello(chs, a = 0, z = chs[0].length) {
  let s = 0;
  for (const x of chs) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0;
    for (let k = Math.max(0, a); k < z; k++) {
      const v = x[k], y = 1.5308412 * v - 2.6509800 * x1 + 1.1690790 * x2 + 1.6636551 * y1 - 0.7125954 * y2;
      const u = y - 2 * y1 + y2 + 1.9891697 * u1 - 0.9891990 * u2;
      x2 = x1; x1 = v; y2 = y1; y1 = y; u2 = u1; u1 = u; s += u * u;
    }
  }
  return -0.691 + 10 * Math.log10(Math.max(s / Math.max(1, z - a), 1e-12));
}

// Le scene del montaggio: [{ name, t0 (s nel trailer), a, z (fotogrammi
// della ripresa), vol, su, giu (s: le dissolvenze, se ci sono) }]; clip: la cartella; tot: s; piu: dB in piu' a tutti. Ritorna le due piste
export function effetti(scene, SCENE, clip, assets, tot, musica, piu = 0) {
  const man = JSON.parse(readFileSync(join(assets, "audio.json"), "utf8")).sounds, N = Math.round(tot * SR), out = [new Float32Array(N), new Float32Array(N)];
  let seme = 7; const caso = () => ((seme = (seme * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const mem = new Map(), file = (f, ch) => { const k = f + ch; if (!mem.has(k)) mem.set(k, leggi(join(assets, f), ch)); return mem.get(k); };
  const nota = [];
  // un suono continuo coi picchi arrotondati (gli zoccoli: 26 dB sopra la media, la musica forte non ha quello spazio)
  const lisci = new Map(), piano = (x) => {
    if (!lisci.has(x)) { let q = 0; for (const c of x) for (const v of c) q += v * v; const T = 3.5 * Math.sqrt(q / 2 / x[0].length); lisci.set(x, x.map((c) => c.map((v) => T * Math.tanh(v / T)))); }
    return lisci.get(x);
  };
  // un campione (mono) dall'istante t, a velocita' v, volume g, lato pan; `fine`: lo stacco dopo cui si spegne
  const suona = (x, t, v, g, pan, fine) => {
    const k0 = Math.round(t * SR), n = Math.floor(x.length / v) - 1, a = (pan + 1) * Math.PI / 4, gl = g * Math.cos(a) * Math.SQRT2, gr = g * Math.sin(a) * Math.SQRT2, kf = Math.round(fine * SR), c = CODA * SR;
    for (let k = 0; k < n; k++) {
      const i = k0 + k; if (i < 0) continue; if (i >= N || i > kf + c) break;
      const p = k * v, j = Math.floor(p), s = (x[j] + (x[j + 1] - x[j]) * (p - j)) * (i > kf ? 1 - (i - kf) / c : 1);
      out[0][i] += s * gl; out[1][i] += s * gr;
    }
  };
  for (const { name, t0, a, z, vol = 1, su: entra = 0, giu: esce = 0 } of scene) {
    const f = join(clip, `${name}.json`); if (!existsSync(f)) continue;
    const r = JSON.parse(readFileSync(f, "utf8")), sc = SCENE[name] || {}, S = sc.suoni || {}, fine = t0 + (z - a) / FPS;
    const Lm = musica ? livello(musica, Math.round(t0 * SR), Math.round(fine * SR)) : RIF, su = db(SEGUE * (Lm - RIF) + EFFETTI + piu) * (S.volume || 1) * vol, ultimo = {}, voci = {};
    // i colpi (piu' quelli aggiunti a mano nella scena: [fotogramma, nome, volume, lato, altezza])
    const L = [...r.colpi.map(([k, n, g, pan]) => [k + ((S.ritardo || {})[n] || 0), n, g, pan, 1]), ...(S.piu || [])].filter(([k]) => k >= a && k < z).sort((p, q) => p[0] - q[0]);
    // [§9.383] nelle dissolvenze i suoni entrano ed escono con l'immagine
    const sfuma = (t) => (entra || esce ? Math.sin(Math.PI / 2 * Math.min(1, entra ? (t - t0) / entra : 1, esce ? (fine - t) / esce : 1)) : 1);
    let q = 0;
    for (const [k, n, g, pan, alt] of L) {
      const m = man[n], t = t0 + (k - a) / FPS;
      if (t - (ultimo[n] ?? -9) < ATTESA && alt === 1) continue;
      const v = voci[n] = (voci[n] || []).filter((e) => e > t); if (v.length >= VOCI) continue;
      const x = file(m.files[Math.floor(caso() * m.files.length) % m.files.length], 1)[0], vel = alt * (1 + (caso() * 2 - 1) * (m.pitch ?? 0.07));
      ultimo[n] = t; v.push(t + x.length / SR / vel); q++;
      suona(x, t, vel, g * m.gain * COLPI * su * (1 + (caso() * 2 - 1) * 0.15) * sfuma(t), pan, fine);
    }
    // i continui: dallo stacco, col livello di ogni fotogramma
    for (const [n, lv] of Object.entries(r.continui)) {
      const x = piano(file(man[n].files[0], 2)), len = x[0].length, off = Math.floor(caso() * len), k0 = Math.round(t0 * SR), kf = Math.round(fine * SR), g0 = db(CONTINUI[n] - livello(x)) * su;
      let g = -1, p = 0; const su_ = 0.05 * SR, giu = 0.2 * SR, passo = 1 / (0.25 * SR);
      for (let i = k0; i < Math.min(N, kf + giu); i++) {
        const e = lv[Math.min(z - 1, a + Math.floor((i - k0) / SR * FPS))] || [0, 0];
        if (g < 0) { g = e[0]; p = e[1]; } g += (e[0] - g) * passo; p += (e[1] - p) * passo;
        const h = g * g0 * sfuma(Math.min(i / SR, fine)) * Math.min(1, (i - k0) / su_) * (i > kf ? 1 - (i - kf) / giu : 1), j = (off + i - k0) % len;
        out[0][i] += x[0][j] * h * Math.min(1, 1 - p); out[1][i] += x[1][j] * h * Math.min(1, 1 + p);
      }
    }
    nota.push({ name, t0, fine, musica: Lm, colpi: q, continui: Object.keys(r.continui) });
  }
  return { out, nota };
}

// musica + effetti: la musica fa un po' di posto ai suoni; poi il limitatore (guarda 5 ms avanti, si riapre in 120 ms)
export function mescola(musica, fx) {
  const N = fx[0].length, m = [new Float32Array(N), new Float32Array(N)], su = 1 - Math.exp(-1 / (0.008 * SR)), via = 1 - Math.exp(-1 / (0.18 * SR));
  for (let k = 0, e = 0; k < N; k++) {
    const p = Math.max(Math.abs(fx[0][k]), Math.abs(fx[1][k])); e += (p - e) * (p > e ? su : via);
    const q = MUSICA * (1 - POSTO * Math.min(1, e / 0.2));
    for (const c of [0, 1]) m[c][k] = (musica ? (musica[c][k] || 0) * q : 0) + fx[c][k];
  }
  // il guadagno che serve a ogni campione, tenuto da 5 ms prima, riaperto piano e smussato (media su 5 ms)
  const W = Math.round(0.005 * SR), rel = Math.exp(-1 / (0.12 * SR)), g = new Float32Array(N + W).fill(1);
  for (let k = 0; k < N; k++) { const p = Math.max(Math.abs(m[0][k]), Math.abs(m[1][k])); if (p > TETTO) { const q = TETTO / p; for (let j = Math.max(0, k - W); j <= k + 1 && j < N; j++) if (q < g[j]) g[j] = q; } }
  let e = 1, giu = 1, somma = W; const h = new Float32Array(N + W).fill(1);
  for (let k = 0; k < N; k++) { e = Math.min(g[k], 1 - (1 - e) * rel); h[k] = e; }
  for (let k = 0; k < N; k++) { somma += h[k] - (k >= W ? h[k - W] : 1); g[k] = Math.min(1, somma / W); if (g[k] < giu) giu = g[k]; m[0][k] *= g[k]; m[1][k] *= g[k]; }
  return { mix: m, riduzione: -LOG(giu), g };
}
