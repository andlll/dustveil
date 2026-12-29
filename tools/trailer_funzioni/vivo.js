// Il puntatore e i tasti di chi gioca: window.V. Un copione, S.mouse: una lista di passi
//   [fotogramma, x, y]            il puntatore arriva li' a quel fotogramma (pixel CSS, o una funzione che li da')
//   [fotogramma, "giu"|"su"|"clic"|"destro"]   i pulsanti (clic: giu' e su dopo 5 fotogrammi)
//   [fotogramma, "tasto", codice, lettera, {shiftKey..}]   un tasto battuto
//   [fotogramma, "rotella", scatti]
//   [fotogramma, funzione]        qualunque altra cosa
(() => {
  const V = (window.V = { x: 0, y: 0, freccia: false });
  const canvas = document.getElementById("game");
  canvas.setPointerCapture = () => {};
  const el = (x, y) => document.elementFromPoint(x, y) || canvas;
  let sopra = null, premuto = null;
  const ev = (t, k, x, y, b, bs, extra = {}) => { const e = new PointerEvent(k, { clientX: x, clientY: y, button: b, buttons: bs, bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", isPrimary: true, ...extra });
    Object.defineProperty(e, "timeStamp", { value: performance.now() }); t.dispatchEvent(e); };
  V.muovi = (x, y) => {
    V.x = x; V.y = y; const t = premuto || el(x, y);
    if (t !== sopra) { if (sopra) ev(sopra, "pointerleave", x, y, -1, 0, { bubbles: false }); ev(t, "pointerenter", x, y, -1, 0, { bubbles: false }); sopra = t; }
    ev(t, "pointermove", x, y, -1, premuto ? 1 : 0);
  };
  V.giu = (b = 0) => { premuto = el(V.x, V.y); ev(premuto, "pointerdown", V.x, V.y, b, b === 2 ? 2 : 1); if (premuto.focus) premuto.focus(); };
  V.su = (b = 0) => { const t = premuto || el(V.x, V.y); ev(t, "pointerup", V.x, V.y, b, 0); premuto = null; if (t !== canvas && b === 0 && t.click) t.click(); };
  V.rotella = (n) => canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 * Math.sign(n), clientX: V.x, clientY: V.y, bubbles: true, cancelable: true }));
  const chiave = (k, code, key, o) => { const t = document.activeElement && document.activeElement !== document.body ? document.activeElement : window; t.dispatchEvent(new KeyboardEvent(k, { code, key: key || code, bubbles: true, cancelable: true, ...o })); };
  V.tastoGiu = (code, key, o) => chiave("keydown", code, key, o); V.tastoSu = (code, key, o) => chiave("keyup", code, key, o);
  // il puntatore al fotogramma k: fra due punti accelera e rallenta (il gesto di una mano), su un arco appena curvo
  let P = null, da = null;
  const punto = (p) => { const q = typeof p[1] === "function" ? p[1]() : [p[1], p[2]]; return q; };
  V.passo = (k, S) => {
    const L = S.mouse || [];
    if (!P) { P = L.filter((p) => typeof p[1] === "number" || (typeof p[1] === "function" && p[2] === "punto")); const a = P[0] ? punto(P[0]) : [640, 360]; da = { k: P[0] ? P[0][0] : 0, x: a[0], y: a[1] }; if (P[0]) P.shift(); V.muovi(da.x, da.y); }
    while (P.length && k > P[0][0]) { const a = punto(P[0]); da = { k: P[0][0], x: a[0], y: a[1] }; P.shift(); }
    if (P.length) {
      const p = P[0], n = Math.max(1, p[0] - da.k); let D = p[0] - (p[3] ? Math.min(n, p[3]) : Math.min(n, 34)); // (parte in tempo per arrivare: al piu' 34 fotogrammi di gesto)
      // (la mano sta ferma finche' il pulsante non e' tornato su)
      for (const q of L) if (q[0] >= da.k && q[0] < p[0] && typeof q[1] === "string") D = Math.min(p[0] - 4, Math.max(D, q[0] + (q[1] === "clic" || q[1] === "destro" ? 6 : 1)));
      const u = Math.max(0, Math.min(1, (k - D) / (p[0] - D))), s = u * u * u * (10 - 15 * u + 6 * u * u), [x, y] = punto(p), dx = x - da.x, dy = y - da.y, arco = Math.sin(Math.PI * s) * 0.05;
      if (u > 0) V.muovi(da.x + dx * s - dy * arco, da.y + dy * s + dx * arco); else V.muovi(da.x, da.y);
    } else V.muovi(da.x, da.y);
    for (const p of L) {
      const d = k - p[0], c = p[1];
      if (d === 0) {
        if (c === "giu" || c === "clic") V.giu(0); else if (c === "su") V.su(0); else if (c === "destro") V.giu(2); else if (c === "rotella") V.rotella(p[2]);
        else if (c === "tasto") V.tastoGiu(p[2], p[3], p[4]); else if (typeof c === "function" && p[2] !== "punto") c(k);
      }
      if (d === 5) { if (c === "clic") V.su(0); else if (c === "destro") V.su(2); else if (c === "tasto") V.tastoSu(p[2], p[3], p[4]); }
    }
  };
})();
