// L'orologio della ripresa: da T.via() il tempo della pagina va avanti solo con T.tick(), di un fotogramma
(() => {
  // il caso della pagina (le montagne dell'editor, gli stili): sempre lo stesso, da un seme
  let a = window.__SEME || 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const P = performance, now = P.now.bind(P), dnow = Date.now.bind(Date), raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  const T = (window.__T = { on: false, t: 0, d: 0, q: new Map(), id: 1e6 });
  P.now = () => (T.on ? T.t : now());
  Date.now = () => (T.on ? T.d + T.t : dnow());
  window.requestAnimationFrame = (f) => { if (!T.on) return raf((t) => f(T.on ? T.t : t)); T.q.set(++T.id, f); return T.id; };
  window.cancelAnimationFrame = (id) => { if (!T.q.delete(id)) caf(id); };
  T.via = () => { T.t = now(); T.d = dnow() - T.t; T.on = true; };
  let nt = 0; // (il caso riparte a ogni fotogramma: la prova e la ripresa vengono uguali anche se disegnano un numero diverso di volte)
  T.tick = () => { a = ((window.__SEME || 7) * 7919 + ++nt * 104729) | 0; T.t += 1000 / 60; const q = [...T.q.values()]; T.q.clear(); for (const f of q) f(T.t); };
})();
