// [§9.379] Gli aiuti del trailer, iniettati nella pagina del gioco da
// tools/32_trailer.mjs: window.H. Valgono solo per la ripresa: il gioco in
// game/src non cambia.
(() => {
  const G = window.__game, VIVO = !!window.DAL_VIVO; if (!G) return;
  const w = G.world, p = w.path, cam = G.cam, H = (window.H = { G, w, p, cam });

  // --- niente interfaccia, avvisi, trofei, barre della vita
  if (!VIVO) for (const o of [w, G.manager]) for (const k of ["drawGUI", "drawGUIEnd", "drawMouser"]) if (o[k]) o[k] = () => {};
  if (!VIVO) { G.pause.drawButton = () => {}; G.draw.lifeBar = () => {}; }
  G.popups.draw = () => {}; G.trophies.step = () => {};
  G.r.software = false; G.settings.quality = "high"; G.settings.dynamicResolution = false;
  if (!VIVO) { cam.follow = null; G.input.inside = false; }

  // --- chi c'e', chi nasce, chi si toglie
  const all = H.all = (o) => [...w.all(o)].filter((i) => i.alive);
  H.near = (o, x, y) => w.nearest(x, y, o);
  H.kill = (...n) => { for (const o of n) for (const i of all(o)) w.destroy(i); };
  H.rm = (i) => { try { p.free(i); } catch (e) { /* non occupava celle */ } w.destroy(i); };
  H.clearUnits = (x = 0, y = 0, r = 1e9) => {
    for (const n of ["ally_unit", "enemy"]) for (const i of all(n))
      if (i.solid !== 1 && !w.is(i, "enemy_build") && Math.hypot(i.x - x, i.y - y) < r) H.rm(i);
  };
  H.unit = (o, x, y) => w.create(o, Math.round(x), Math.round(y));
  // schiera di n, a righe di `cols`, passo dx,dy, attorno a (x,y), appena irregolare
  H.block = (o, x, y, n, cols, dx = 52, dy = 46) => {
    const L = [], rows = Math.ceil(n / cols);
    for (let k = 0; k < n; k++) {
      const c = k % cols, r = Math.floor(k / cols);
      L.push(H.unit(o, x + (c - (cols - 1) / 2) * dx + ((r * 17 + c * 7) % 9) - 4, y + (r - (rows - 1) / 2) * dy + ((r * 5 + c * 13) % 9) - 4));
    }
    return L;
  };
  // colonna orientata: `cols` di fianco, passo `al` lungo la marcia e `si` di lato, testa in (x,y), verso (dx,dy)
  H.col = (o, x, y, n, cols, al, si, dx, dy) => {
    const m = Math.hypot(dx, dy), ux = dx / m, uy = dy / m, L = [];
    for (let k = 0; k < n; k++) {
      const r = Math.floor(k / cols), c = k % cols - (cols - 1) / 2;
      L.push(H.unit(o, x - ux * r * al - uy * c * si, y - uy * r * al + ux * c * si));
    }
    return L;
  };

  // --- dal vivo: un paese gia' avviato, da una lista [oggetto, x, y]; dove il posto non c'e' lo dice
  H.paese = (L) => L.map(([o, x, y]) => { const i = w.create(o, x, y); if (!w.placeFree(i, x, y)) (S.occupati = S.occupati || []).push([o, x, y]); return i; });
  // la vista del gioco (zoom del gioco: da 1 a 1.7) centrata su un punto; un punto del mondo sullo schermo
  // terreno gia' esplorato (in penombra dove adesso non guarda nessuno)
  H.esplora = (...Z) => { const f = G.fog; for (const [x, y, r, r2] of Z) f.stamp(f.explored, x, y, r, r2 || r * 0.8); };
  H.guarda = (x, y, s) => { cam.scaleview = s; cam.w = cam.cssW * s; cam.h = cam.cssH * s; cam.x = x - cam.w / 2; cam.y = y - cam.h / 2; cam.clamp(); };
  H.s = (x, y) => [(x - cam.x) / cam.scaleview, (y - cam.y) / cam.scaleview];
  H.ricco = (o = {}) => Object.assign(G.g, { food: 640, wood: 815, gold: 470, stone: 390, ...o });
  // la vista che scorre da sola, dolce, fra due fotogrammi (come coi tasti freccia)
  H.scorri = (k, a, b, dx, dy) => { if (k <= a || k > b) return; const e = (u) => u * u * (3 - 2 * u), q = e((k - a) / (b - a)) - e((k - 1 - a) / (b - a)); cam.x += dx * q; cam.y += dy * q; cam.clamp(); };

  // --- ordini: a un punto, su un bersaglio, ognuno verso il suo posto spostato (la schiera resta schiera)
  const order = (L, x, y, over) => G.commands.issue("ordine",
    { ids: L.filter((u) => u.alive).map((u) => u.id), x: Math.round(x), y: Math.round(y), over }, w._stepNo + 1, 0);
  H.go = (L, x, y) => order(L, x, y, false);
  H.hit = (L, x, y) => order(L, x, y, true);
  H.each = (L, dx, dy) => { for (const u of L) H.go([u], u.x + dx, u.y + dy); };
  // la colonna fino a che la testa e' a X (o a Y), ripetuta ogni tanto: con un ordine solo gli
  // ultimi, che trovano il loro posto occupato da chi ci passa, si fermano subito
  H.march = (L, X, Y) => { const d = X ? X - L[0].x : Y - L[0].y; if (d > 30) H.each(L, X ? d : 0, X ? 0 : d); };
  // [§9.388] un cantiere col suo passo vero, dai colpi di chi ci lavora: solo la soglia (parte della
  // vita piena) che cambia il disegno si passa al fotogramma k0, su una nota
  H.tappa = (f, soglia, k0) => {
    const v = f.slife * soglia;
    f.life = v - 40; // (in un passo i colpi di tutti sommano qualche punto: il tetto sta sotto la soglia)
    return (k) => {
      if (f.alive && k < k0) f.life = Math.min(f.life, v - 20);
      if (f.alive && k === k0) f.life = Math.max(f.life, v + 0.5);
    };
  };
  // i nemici avanzano verso (x,y)
  H.charge = (L, x, y) => {
    const ff = p.flowField(p.goalField(x, y, true, false, true));
    for (const e of L) { e.action = 1; e.flow_field = ff; e.dirox = x; e.diroy = y; e.role = 31; e.alarm.set(0, 12 + (e.id % 5)); }
  };

  // [§9.389] un lavoratore nemico scappa verso (x,y): come orderWork "move" (civilians.js)
  H.fuga = (o, x, y) => {
    if (!o.alive) return;
    p.free(o); o.fleeUntil = w._stepNo + 9999; o.action = 1; o.alarm.set(0, 13); o.dirox = x; o.diroy = y;
    o.goal_field = p.goalField(x, y, true, false, true); o.flow_field = p.flowField(o.goal_field);
    o.goal_x = Math.floor(x / 32) * 32; o.goal_y = Math.floor(y / 32) * 32;
  };

  // --- cielo. Notte ferma a v (0-1); pioggia gia' piena
  H.night = (v) => { G.g.night = v; G.manager.al.set(0, -1); G.manager.al.set(1, -1); };
  // l'alba con l'orologio del gioco (manager.js, allarmi 1 e 0): la notte da v in giu', 200 passi
  // tutta; con v a 0 e' gia' finita da `passi` (il rosa se ne va in 900)
  H.alba = (v, passi = 0) => { G.g.night = v || -0.001; G.manager.al.set(0, v ? -1 : 4000 - passi); G.manager.al.set(1, v ? 1 : -1); };
  H.rain = (n = 400) => {
    G.manager.al.set(4, 1); G.advance(3);
    for (let k = 0; k < 40 && !(G.manager.rain && G.manager.rain.level >= 1); k++) { G.g.raining = 1; w.overcast = 1; G.advance(60); }
    G.advance(n);
  };

  // --- niente che compare dal nulla. Nel gioco risorse, rovine, pali, fuochi
  // delle citta' e nemici si vedono solo con un alleato vicino: qui sempre.
  // La nebbia di guerra non fa ombra (notte, alba e luci restano)
  if (!VIVO) { G.g.fogville = 1; G.fog.explored.fill(255); G.fog.update = () => {}; G.fog.compose = function () { this.shade.fill(0); this.visible.fill(255); }; }
  const own = w.shown.bind(w);
  if (!VIVO) w.shown = (i) => own(i) || (!i.ui && !!i.sprite_index && !/manager|_fond_placer|eco$/.test(i.object) &&
    (w.is(i, "enemy") || w.is(i, "enemy_build") || /^(enemy_|b_)/.test(i.object)));
  if (!VIVO) for (const n of ["firestarter", "firestarter_small"]) {
    const o = w.behaviours[n];
    if (o) w.behaviours[n] = { ...o, step(i) {
      const near = Math.hypot(i.x - cam.x - cam.w / 2, i.y - cam.y - cam.h / 2) < 2600;
      w.particles.stream(i.fire_emitter, i.fire_part, !i.veiled && near ? 3 : 0);
    } };
  }
  w.behavioursChanged();
  const RES = ["albero", "albero_fake", "miniera_oro", "pietra_grande", "pietr_piccolo", "chiesaruin", "torreruin", "castelloruin",
    "albero_morente", "enemy_house", "enemy_campo", "enemy_campo_fond", "enemy_cinta_torre", "enemy_cinta_muro", "enemy_cinta_porta"];
  H.show = () => {
    for (const n of RES) for (const i of w.all(n)) i.visible = true;
    for (const i of w.all("enemy_build")) if (i.alive && !i.ui) i.visible = true;
    for (const i of w.all("palo_1")) if (i.veiled) {
      i.veiled = 0; i.visible = true; G.g.paliVeiled = 0;
      if (i.fuoco) { i.fuoco.veiled = 0; i.fuoco.visible = true; }
    }
  };

  // --- telecamera: da [x,y,scala] a [x,y,scala], quasi lineare con l'attacco morbido
  H.view = (x, y, s) => {
    cam.scaleview = s; cam.w = cam.cssW * s; cam.h = cam.cssH * s;
    cam.x = Math.max(0, Math.min(cam.roomW - cam.w, x - cam.w / 2));
    cam.y = Math.max(0, Math.min(cam.roomH - cam.h, y - cam.h / 2));
  };
  H.cam2 = (a, b, soft = 0.25) => (t) => {
    const u = t * (1 - soft) + t * t * (3 - 2 * t) * soft;
    H.view(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] * Math.pow(b[2] / a[2], u));
  };
  // il passo si fa con la vista piu' larga: fiaccole e fuochi ai bordi sono
  // gia' accesi quando entrano (S.stretta: no, con la pioggia, che riempie la vista)
  H.wide = () => {
    if (S.stretta) return;
    const x = cam.x + cam.w / 2, y = cam.y + cam.h / 2;
    cam.scaleview *= 1.5; cam.w *= 1.5; cam.h *= 1.5; cam.x = x - cam.w / 2; cam.y = y - cam.h / 2;
  };

  // --- riscaldamento: i fuochi prendono a mondo fermo (con S.acqua no: gli
  // anelli delle gocce morirebbero), poi disegni a vuoto lungo la strada
  // della telecamera (mura e suolo si cuociono pochi pezzi a fotogramma)
  H.warm = () => {
    S.camera(0, 0); H.wide();
    for (const n of ["firestarter", "firestarter_small", "fiaccola_casa"])
      for (const i of w.all(n)) { const h = w.handler(i, "step"); if (h) h(i, w); }
    if (!S.acqua) for (let k = 0; k < 90; k++) w.particles.step();
    for (let q = 0; q <= 40; q++) { S.camera(q < 20 ? q / 20 : 0, 0); H.show(); G.loop.render(); }
  };
  // un passo di gioco del fotogramma k di n, e il suo disegno
  H.step = (k, n) => { S.camera(k / (n - 1), k); fot = k; vista = { x: cam.x, y: cam.y, w: cam.w, h: cam.h }; if (S.tick) S.tick(k); H.wide(); G.advance(1); if (nastro) fuochi(); if (S.after) S.after(k); };
  H.draw = (k, n) => { S.camera(k / (n - 1), k); H.show(); G.loop.render(); };

  // --- [§9.381] i suoni della scena: il gioco li chiede tutti a G.audio
  // (audio.js: play i colpi, ambient quelli continui); qui, invece di
  // suonare, si annotano col fotogramma, il volume e il lato secondo la vista
  // vera (non quella allargata del passo). Niente avvisi dell'interfaccia
  const A = G.audio, AVVISI = /^(edificio_finito|unita_pronta|risorse|obiettivo|corno|clic|chat|lucchetto)/, LONTANO = 3500, FUORI = 700;
  let vista = null, nastro = null, fot = 0;
  const posto = (x, y) => {
    if (VIVO) vista = cam;
    if (!vista || x === undefined) return [0, 0];
    const dx = Math.max(vista.x - x, 0, x - vista.x - vista.w), dy = Math.max(vista.y - y, 0, y - vista.y - vista.h);
    return [Math.hypot(dx, dy), Math.max(-1, Math.min(1, (x - vista.x - vista.w / 2) / (vista.w / 2))) * 0.6];
  };
  A.placement = (x, y) => { const [d, pan] = posto(x, y); return [Math.max(0, 1 - d / FUORI), pan]; };
  A.play = (name, x, y, vol = 1, ui = false, far = false) => {
    if (!nastro || (VIVO ? !A.world && !ui : ui || AVVISI.test(name))) return false; // (nel menu principale il mondo e' muto)
    if (VIVO && window.__K !== undefined) fot = window.__K;
    const [d, pan] = posto(x, y), t = far ? d / LONTANO : 0;
    const g = far ? (d <= 0 ? 1 : t > 1 ? 0 : 0.7 - 0.45 * t) : Math.max(0, 1 - d / FUORI);
    if (g > 0.01) nastro.colpi.push([fot, name, +(g * vol).toFixed(3), +pan.toFixed(2), +t.toFixed(2)]);
    return true;
  };
  A.ambient = (name, level, pan = 0) => {
    if (VIVO && window.__K !== undefined) fot = window.__K;
    if (nastro && (!VIVO || A.world)) (nastro.continui[name] = nastro.continui[name] || {})[fot] = [+Math.min(1, level || 0).toFixed(3), +pan.toFixed(2)];
  };
  // gli incendi messi dalla mappa (le citta' in fiamme) e le torce (piccole) nel gioco
  // sono muti: qui crepitano anche loro, come gli edifici accesi (effects.js
  // fireNoise: piu' fuochi vicini, piu' forte)
  const FUOCHI = [["firestarter", 1], ["firestarter_small", 0.12]];
  const fuochi = () => {
    let q = 0, p = 0;
    for (const [n, k] of FUOCHI) for (const i of w.all(n)) if (i.alive) { const [g, pan] = A.placement(i.x, i.y); q += g * k; p += g * k * pan; }
    if (q > 0) A.ambient("fuoco", q / (q + 1), p / q);
  };
  H.nastro = (n) => { nastro = { n, colpi: [], continui: {} }; };
  H.nastroFine = () => { const r = nastro; nastro = null; for (const k of Object.keys(r.continui)) if (Object.values(r.continui[k]).every((v) => !v[0])) delete r.continui[k]; return r; };
  // la scena a vuoto, senza disegnarla: gli stessi passi della ripresa
  H.suoni = (n) => { H.nastro(n); for (let k = 0; k < n; k++) { H.step(k, n); S.camera(k / (n - 1), k); H.show(); } return H.nastroFine(); };

  // --- controllo di una scena: chi compare, sparisce o muore dentro
  // l'inquadratura; quante unita' si sovrappongono; quante tornano indietro
  const SKIP = /freccia|arrow|bullet|sasso|proiett|sangue|blood|corpse|cadaver|dead|dying|morente|polvere|dust|hint|clicker|manager|controller|foglia|alarm|scia|ombra|suono|sfx_/;
  H.check = (N) => {
    const seen = new Map(), head = new Map(), ev = {};
    let over = 0, overK = 0, flips = 0, units = 0;
    const box = (i) => i.x > cam.x - 20 && i.x < cam.x + cam.w + 20 && i.y > cam.y - 20 && i.y < cam.y + cam.h + 60;
    const add = (t, i, k) => { const q = t + " " + i.object; (ev[q] = ev[q] || []).push(`${k}@${Math.round(i.x)},${Math.round(i.y)}`); };
    for (let k = 0; k < N; k++) {
      H.step(k, N); S.camera(k / (N - 1), k); H.show();
      for (const i of w.sorted()) {
        if (!i.alive || !i.sprite_index || SKIP.test(i.object)) continue;
        const v = w.shown(i), b = box(i), o = seen.get(i.id);
        if (b && k > 0) {
          if (!o) { if (v) add("nasce", i, k); }
          else if (o.b && v !== o.v) add(v ? "compare" : "si nasconde", i, k);
        }
        seen.set(i.id, { v, b, i });
      }
      for (const [id, o] of seen) if (o.v && o.b && !o.i.alive) { add("muore", o.i, k); seen.delete(id); }
      if (k % 6) continue;
      const U = [...all("ally_unit"), ...all("enemy")].filter((u) => u.solid !== 1 && !w.is(u, "enemy_build") && box(u));
      let c = 0;
      for (let a = 0; a < U.length; a++) for (let b = a + 1; b < U.length; b++) if (Math.hypot(U[a].x - U[b].x, U[a].y - U[b].y) < 26) c++;
      if (c > over) { over = c; overK = k; }
      for (const u of U) {
        const h = head.get(u.id) || { x: u.x, y: u.y, dx: 0, dy: 0, m: 0 };
        const dx = u.x - h.x, dy = u.y - h.y, m = Math.hypot(dx, dy);
        if (m > 3 && h.m > 3 && dx * h.dx + dy * h.dy < 0) flips++;
        head.set(u.id, { x: u.x, y: u.y, dx, dy, m });
      }
      units = U.length;
    }
    return `unita' ${units}, coppie sovrapposte al piu' ${over} (fotogramma ${overK}), dietrofront ${flips}` +
      Object.entries(ev).map(([q, L]) => `\n   ${q} x${L.length}: ${L.slice(0, 3).join(" ")}`).join("");
  };
})();
