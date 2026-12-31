export const B = 60 / 117 * 4; // una battuta della musica (117 al minuto)
// i pulsanti del titolo (menu.js): il k-esimo di n
export const SCENE = {
  // ---------------------------------------------------------------- in partita
  raccolta: { room: "sk_rivo", sec: 2 * B, setup(H, S, G) {
    H.kill("enemy_eco"); H.ricco(); G.g.popcap = 60;
    H.paese([["casa", 760, 760], ["casa", 940, 640], ["casa", 1180, 620], ["caserma", 1380, 1130], ["magazzino", 1560, 760], ["barn", 700, 1180], ["campo", 560, 1010], ["campo", 640, 1370], ["campo", 900, 1330]]);
    const om = [[1290, 800], [1355, 850], [1240, 868], [1318, 915], [1390, 775]].map(([x, y]) => H.unit("ally_omino", x, y)), altri = H.all("ally_omino").filter((o) => !om.includes(o));
    const L = [H.unit("ally_omino", 1700, 720), H.unit("ally_omino", 1820, 700), H.unit("ally_omino", 1660, 660)], m = H.near("miniera_oro", 1750, 580); G.advance(4);
    H.hit(L, m.x, m.y); H.all("campo").forEach((f, k) => { if (altri[k]) H.hit([altri[k]], f.x, f.y); });
    H.esplora([1500, 900, 1100], [2100, 1300, 700]);
    G.advance(420); om.forEach((o, k) => H.go([o], [1290, 1355, 1240, 1318, 1390][k], [800, 850, 868, 915, 775][k])); H.guarda(1330, 860, 1.25);
    S.mouse = [[0, 700, 520], [20, () => H.s(1180, 730), "punto"], [23, "giu"], [58, () => H.s(1450, 960), "punto", 32], [61, "su"], [104, () => H.s(m.x, m.y - 10), "punto"], [108, "destro"], [200, () => H.s(m.x - 140, m.y + 230), "punto"]];
  } },
  costruzione: { room: "sk_bardonis", sec: 2 * B, setup(H, S, G) {
    H.kill("enemy_eco"); H.ricco({ stone: 620, wood: 940 }); G.g.popcap = 60;
    H.paese([["casa", 900, 930], ["casa", 1090, 860], ["casa", 1560, 960], ["stalla", 1640, 1330], ["torre", 1890, 1180], ["barn", 860, 1330], ["campo", 690, 1170], ["campo", 760, 1520]]);
    const om = [[1380, 1480], [1440, 1520], [1500, 1470], [1430, 1430]].map(([x, y]) => H.unit("ally_omino", x, y)), altri = H.all("ally_omino").filter((o) => !om.includes(o));
    G.advance(4); H.all("campo").forEach((f, k) => { if (altri[k]) H.hit([altri[k]], f.x, f.y); }); const t = H.near("albero", 1500, 1700); if (altri[2]) H.hit([altri[2]], t.x, t.y);
    H.esplora([1450, 1350, 1300, 1000]); G.advance(300); H.guarda(1430, 1330, 1.25);
    S.mouse = [[0, 820, 300], [18, () => H.s(1320, 1390), "punto"], [21, "giu"], [48, () => H.s(1560, 1570), "punto", 24], [51, "su"], [86, 450, 121], [92, "clic"], [140, () => H.s(1780, 1540), "punto", 42], [148, "clic"], [205, () => H.s(1700, 1690), "punto"]];
    // i colpi dei costruttori: la torre parte da un po' piu' in su (la sua prima meta' si vede da un'altra scena)
  } },
  scontro: { room: "sk_silva", sec: 2 * B, setup(H, S, G) {
    H.kill("enemy_eco"); H.ricco(); G.g.popcap = 120; const X = 3300, Y = 3300; H.clearUnits(X, Y, 1500);
    const A = [...H.block("ally_cavaliere", X - 330, Y - 210, 6, 2, 96, 92), ...H.block("ally_warrior", X - 420, Y + 60, 14, 4, 66, 60), ...H.block("ally_arciere", X - 620, Y + 60, 8, 2, 62, 60)];
    const E = [...H.block("enemy_warrior", X + 640, Y - 60, 12, 3, 66, 62), ...H.block("enemy_picchiere", X + 830, Y - 60, 8, 2, 66, 62)];
    for (const o of H.all("ally_omino")) { const m = H.near("miniera_oro", o.x, o.y); H.hit([o], m.x, m.y); }
    H.esplora([X - 200, Y, 1000, 760]); G.advance(120); H.guarda(X, Y, 1.35);
    [...A, ...E].forEach((u, k) => { u.life = Math.round(u.life * (0.4 + 0.6 * ((k * 7) % 11) / 10)); });
    S.tick = (k) => { if (k === 46) for (const e of E) H.charge([e], e.x - 700, e.y); };
    S.mouse = [[0, 560, 520], [14, () => H.s(X - 790, Y - 320), "punto"], [17, "giu"], [48, () => H.s(X - 120, Y + 240), "punto", 28], [51, "su"], [84, () => H.s(X + 460, Y - 40), "punto"], [88, "destro"], [170, () => H.s(X + 160, Y + 280), "punto"]];
  } },
  // ---------------------------------------------------------------- la campagna
  // (richiesta dell'autore: solo i primi scenari, gli altri nemmeno in elenco; l'ultimo clic e' sul primo, che e' la scena dopo)
  m_campagna: { room: "menu", pre: 45, sec: 2.5 * B, setup(H, S, G) {
    G.g.unlock = 3;
    const col = (n, k) => [640, 720 - 100 - n * 70 - (n - 1) * 20 + k * 90 + 35], r = (k) => [150, 61 + 40 * k];
    S.mouse = [[0, 860, 500], [34, ...col(5, 0)], [44, "clic"], [80, ...col(3, 1)], [90, "clic"], [126, ...r(1)], [174, ...r(2), 22], [222, ...r(3), 22], [278, ...r(1), 28], [298, "clic"]];
  } },
  l1: { room: "lvl01", sec: 1.25 * B, dettagli: 1, setup(H, S, G) {
    G.advance(200); const L = [...H.all("ally_warrior"), ...H.all("ally_picchiere"), ...H.all("ally_arciere"), ...H.all("ally_cavaliere")]; S.nota = L.map((o) => [o.object, o.x | 0, o.y | 0]);
    H.guarda(1720, 1960, 1.05);
    S.mouse = [[0, 820, 200], [14, () => H.s(1390, 1950), "punto"], [17, "giu"], [44, () => H.s(1760, 2240), "punto", 24], [47, "su"], [84, () => H.s(2020, 1800), "punto"], [90, "destro"], [150, () => H.s(2160, 1900), "punto"]];
  } },
  l5: { room: "lvl05", sec: 1.75 * B, setup(H, S, G) {
    G.g.night = 0; H.guarda(1650, 2080, 1.35); G.advance(150);
    S.mouse = [[0, 420, 330], [16, () => H.s(1010, 1740), "punto"], [19, "giu"], [52, () => H.s(1560, 2320), "punto", 30], [55, "su"], [92, () => H.s(2225, 2120), "punto"], [97, "destro"], [140, () => H.s(2290, 1790), "punto"], [205, () => H.s(2180, 1700), "punto"]];
  } },
  l9: { room: "lvl09", sec: 1.5 * B, setup(H, S, G) {
    G.advance(230); H.guarda(4560, 4200, 1.3);
    S.mouse = [[0, 1010, 420], [16, () => H.s(4060, 3880), "punto"], [19, "giu"], [46, () => H.s(4480, 4660), "punto", 26], [49, "su"], [86, () => H.s(4860, 3860), "punto"], [92, "destro"], [160, () => H.s(5100, 3960), "punto"]];
  } },
  // ---------------------------------------------------------------- la schermaglia
  m_schermaglia: { room: "menu", pre: 45, sec: 2.5 * B, setup(H, S, G) {
    const col = (n, k) => [640, 720 - 100 - n * 70 - (n - 1) * 20 + k * 90 + 35], L = G.skLayout(1280, 720, false).rows, c = (r) => (r.circle ? [r.circle[0], r.circle[1]] : [(r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2]);
    const map = c(L.find((r) => r.kind === "map" && r.dir === 1)), O = L.filter((r) => r.kind === "opt" && r.dir === 1).map(c), st = c(L.find((r) => r.kind === "start"));
    const i = [...G.world.all("enemy_manager_menu")][0]; i.page = "single";
    S.mouse = [[0, 860, 330], [24, ...col(3, 2)], [33, "clic"], [66, ...map], [72, "clic"], [98, "clic"], [124, "clic"], [150, "clic"], [186, ...O[0]], [192, "clic"], [220, ...O[1], 18], [226, "clic"], [254, ...O[4], 18], [260, "clic"], [292, ...st], [300, "clic"]];
  } },
  mura: { room: "sk_sannio", sec: 1.5 * B, setup(H, S, G) {
    H.kill("enemy_eco"); H.ricco({ stone: 900, wood: 720 }); G.g.popcap = 60;
    H.paese([["casa", 520, 1960], ["casa", 700, 1900], ["casa", 890, 1960], ["caserma", 640, 2560], ["torre", 1000, 2330], ["barn", 330, 2300]]);
    const om = [[1010, 2160], [1070, 2200], [1130, 2150], [1060, 2110], [1120, 2230]].map(([x, y]) => H.unit("ally_omino", x, y)), altri = H.all("ally_omino").filter((o) => !om.includes(o));
    G.advance(4); altri.forEach((o) => { const t = H.near("albero", o.x, o.y); H.hit([o], t.x, t.y); });
    H.esplora([1000, 2250, 1300, 1000]); G.advance(200); H.guarda(1100, 2230, 1.25); H.w.act;
    for (const i of H.all("albero")) if (Math.hypot(i.x - 1400, i.y - 2000) < 260) H.rm(i);
    S.mouse = [[0, 700, 560], [14, () => H.s(960, 2050), "punto"], [17, "giu"], [40, () => H.s(1190, 2290), "punto", 20], [43, "su"], [72, 520, 121], [77, "clic"], [104, () => H.s(1370, 1900), "punto", 25], [109, "giu"], [158, () => H.s(1390, 2420), "punto", 46], [162, "su"], [184, () => H.s(1240, 2560), "punto", 20]];
  } },
  caserma: { room: "sk_pontine", sec: 1.25 * B, setup(H, S, G) {
    H.kill("enemy_eco"); H.ricco(); G.g.popcap = 60;
    const [cs] = H.paese([["caserma", 1500, 1300], ["stalla", 1130, 1520], ["casa", 1500, 960], ["casa", 1310, 900], ["casa", 1740, 1120]]);
    H.block("ally_warrior", 1760, 1420, 6, 3, 70, 62); H.block("ally_picchiere", 1760, 1560, 3, 3, 70, 62);
    for (const o of H.all("ally_omino")) { const m = H.near("miniera_oro", o.x, o.y); H.hit([o], m.x, m.y); }
    H.esplora([1500, 1300, 1200, 900]); G.advance(240); H.guarda(1500, 1310, 1.2);
    const cv = H.block("ally_cavaliere", 1300, 1590, 5, 5, 78, 80); cs.flagx = 1660; cs.flagy = 1640; G.advance(40); cv.forEach((c, j) => H.go([c], 2010 - j * 70, 2010 - j * 62));
    S.tick = (k) => { if (k === 70) cs.progression = 97; };
    S.mouse = [[0, 860, 560], [14, () => H.s(cs.x, cs.y - 10), "punto"], [19, "clic"], [44, 450, 52], [49, "clic"], [57, "clic"], [76, 520, 52, 16], [81, "clic"], [98, 590, 52, 14], [102, "clic"], [128, () => H.s(1880, 1330), "punto"], [133, "destro"], [152, () => H.s(1960, 1500), "punto"]];
  } },
  assedio: { room: "sk_susa", sk: { pop: 99 }, sec: 1.75 * B, setup(H, S, G) {
    H.kill("enemy_eco"); H.ricco(); G.g.popcap = 160;
    for (const o of ["albero", "torreruin", "chiesaruin", "castelloruin"]) for (const i of H.all(o)) if (Math.hypot(i.x - 5750, i.y - 2500) < 700) H.rm(i);
    const C = [[5960, 1960], [5900, 2230], [5900, 2560], [5960, 2830]].map(([x, y]) => H.unit("ally_catapulta", x, y));
    const L = [...H.block("ally_warrior", 5560, 2395, 18, 6, 68, 62), ...H.block("ally_picchiere", 5560, 2095, 12, 6, 68, 62)];
    for (const [o, x, y] of [["enemy_centro", 7060, 2330], ["enemy_house", 6830, 2110], ["enemy_house", 7000, 2040], ["enemy_house", 6900, 2520], ["enemy_house", 7090, 2570], ["enemy_torre", 6760, 2330]]) H.unit(o, x, y);
    for (const o of H.all("ally_omino")) { const m = H.near("miniera_oro", o.x, o.y); H.hit([o], m.x, m.y); }
    for (const [y, k] of [[2060, 0], [2330, 1], [2660, 2]]) { const c = H.unit("ally_cavaliere", 6250 + 40 * (k % 2), y); c.life = c.slife = 900; }
    G.advance(5); const at = (o, y) => H.all(o).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    const T = [at("enemy_cinta_torre", 2206), at("enemy_cinta_muro", 2030), at("enemy_cinta_torre", 2563), at("enemy_cinta_muro", 2740)];
    T.forEach((t, k) => H.hit([C[k]], t.x, t.y)); H.esplora([6100, 2400, 1300, 900]); G.advance(330); for (const t of T) t.life = t.slife * 0.3;
    H.guarda(6200, 2400, 1.5);
    S.tick = (k) => { T.forEach((t, j) => { if (t.alive) t.life = k < [92, 100, 150, 158][j] ? Math.max(t.life, 200) : 0; }); };
    S.mouse = [[0, 700, 600], [18, () => H.s(5180, 1980), "punto"], [21, "giu"], [56, () => H.s(5790, 2620), "punto", 32], [59, "su"], [110, () => H.s(6620, 2360), "punto"], [118, "destro"], [200, () => H.s(6500, 2700), "punto"]];
  } },
  // ---------------------------------------------------------------- in due
  m_multi: { room: "menu", pre: 45, sec: 1.5 * B, setup(H, S, G) {
    const col = (n, k) => [640, 720 - 100 - n * 70 - (n - 1) * 20 + k * 90 + 35], L = G.skLayout(1280, 720, true).rows, c = (r) => [(r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2], st = c(L.find((r) => r.kind === "start"));
    S.mouse = [[0, 900, 260], [34, ...col(5, 1)], [43, "clic"], [78, ...col(2, 0)], [87, "clic"], [140, ...st], [160, "clic"]];
  } },
  codice: { room: "sk_salento", q: "&net=host&stun=0", sec: 1.25 * B, riscalda: 60,
    prima_di_girare: (p) => p.waitForFunction(() => (document.querySelector('textarea[data-net="code"]') || {}).value?.length > 100, null, { timeout: 40000, polling: 100 }),
    setup(H, S, G, V) {
      const c = (s) => () => { const e = document.querySelector(s); if (!e) return [640, 400]; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const ans = () => { const a = document.querySelector('textarea[data-net="answer"]'), q = document.querySelector('textarea[data-net="code"]').value; a.value = q.slice(0, 5) + [...q.slice(5)].reverse().join(""); a.dispatchEvent(new Event("input", { bubbles: true })); };
      S.mouse = [[0, 840, 220], [30, c('[data-net="copy"]'), "punto"], [38, "clic"], [84, c('textarea[data-net="answer"]'), "punto"], [90, "clic"], [104, ans], [138, c('[data-net="connect"]'), "punto"]];
    } },
  duo: { duo: 1, room: "sk_silva", sec: 4.25 * B, pre: 40, setup(H, S, G, V) {
    H.kill("enemy_eco"); const X = 3300, Y = 3300; H.clearUnits(X, Y, 1500); for (const g of [G.g, G.g.p2]) Object.assign(g, { food: 640, wood: 815, gold: 470, stone: 390, popcap: 160 });
    H.paese([["castello", X - 720, Y - 270], ["p2_castello", X + 700, Y - 230]]);
    for (const n of ["albero", "miniera_oro"]) for (const i of H.all(n)) if (Math.abs(i.x - X) < 840 && Math.abs(i.y - Y - 160) < 380) H.rm(i);
    const A = [...H.block("ally_warrior", X - 580, Y - 40, 12, 3, 66, 60), ...H.block("ally_arciere", X - 760, Y - 10, 8, 2, 62, 60)], C = H.block("ally_cavaliere", X - 600, Y + 260, 6, 3, 100, 88);
    const E = [...H.block("p2_warrior", X + 460, Y - 40, 12, 3, 66, 60), ...H.block("p2_arciere", X + 660, Y - 10, 8, 2, 62, 60)], D = H.block("p2_picchiere", X + 460, Y + 270, 8, 4, 66, 60);
    for (const u of [A[0], A[1]]) u.comp = 200; // [§9.396] i due che il riquadro non prende restano di guardia, fermi (in difesa)
    [...A, ...E].forEach((u, k) => { u.life = Math.round(u.life * (0.35 + 0.65 * ((k * 7) % 11) / 10)); });
    const uno = S.parte === 1, v = uno ? 1 : -1; H.guarda(X - 500 * v, Y + 90, 1.3); H.esplora([X - 500 * v, Y, 900, 700]);
    S.tick = (k) => H.scorri(k, 224, 364, 300 * v, 0);
    const T = S.lingua === "it" ? ["Arrivo!", "Ti stavo aspettando"] : ["Here I come!", "I was waiting for you"];
    const scrive = (k0, t) => [[k0, "tasto", "Enter", "Enter"], ...[...t].map((_, j) => [k0 + 8 + Math.round(j * 2.6), () => { const e = document.getElementById("chat-input"); if (e) e.value = t.slice(0, j + 1); }]), [k0 + 18 + Math.round(t.length * 2.6), () => V.tastoGiu("Enter", "Enter")]];
    const p = (x, y) => () => H.s(X + x, Y + y);
    S.mouse = uno ? [[0, 560, 640], [16, p(-850, -110), "punto"], [19, "giu"], [44, p(-380, 190), "punto", 25], [47, "su"], [70, p(-20, 40), "punto"], [74, "destro"], ...scrive(82, T[0]), [138, p(-700, 210), "punto"], [141, "giu"], [166, p(-370, 410), "punto", 24], [169, "su"], [200, p(20, 330), "punto"], [204, "destro"], [300, p(-160, 420), "punto"], [400, p(180, 110), "punto"], [404, "destro"], [480, p(60, 400), "punto"]]
      : [[0, 300, 600], [26, p(390, -110), "punto"], [29, "giu"], [56, p(770, 200), "punto", 26], [59, "su"], [86, p(80, 20), "punto"], [90, "destro"], ...scrive(104, T[1]), [186, p(390, 230), "punto"], [189, "giu"], [214, p(720, 460), "punto", 24], [217, "su"], [246, p(60, 300), "punto"], [250, "destro"], [360, p(300, 440), "punto"], [470, p(120, 380), "punto"]];
  } },
  // ---------------------------------------------------------------- l'editor (una ripresa sola)
  editor: { room: "editor", w: 1600, seme: 9, sec: 5.5 * B, dettagli: 1,
    // il catalogo degli oggetti si carica col primo strumento che lo usa
    prima_di_girare: async (p) => {
      await p.evaluate(() => { V.tastoGiu("Digit4", "4"); __editor.advance(2); V.tastoSu("Digit4", "4"); __editor.advance(1); });
      await p.waitForFunction(() => window.__editor.catalog() === "ready", null, { timeout: 40000, polling: 100 });
      await p.evaluate(() => { V.tastoGiu("Digit1", "1"); __editor.advance(2); V.tastoSu("Digit1", "1"); __editor.advance(1); });
    },
    alla_fine: async (p) => { const m = await p.evaluate(() => JSON.stringify(window.__editor.scene.map)); (await import("node:fs")).writeFileSync("mappa.json", m); },
    setup(H, S, E, V) {
      const v = E.view; v.zoomAt(1.5, 0, 0); v.centre(4800, 675); E.scene.add([[1200, 5000], [1500, 4800, true]].map(([x, y, hall]) => ({ object: "centro", side: "blue", x, y, scale_x: 1, scale_y: 1, rotation: 0, ...(hall ? { hall } : {}) })));
      const s = (x, y) => () => [(x - v.x) / v.scale, (y - v.y) / v.scale], b = (k) => () => { const q = E.layout().buttons.find((q) => q.key === k); return [q.x, q.y]; };
      const mid = (q) => [(q.x1 + q.x2) / 2, (q.y1 + q.y2) / 2], tab = (n) => () => mid(E.palette().tabs[n]), cell = (n) => () => mid(E.palette().cells[n]);
      const L = [[0, 900, 420]]; let k = 0; S.nota = [];
      const a = (d, f, g) => { k += d; L.push([k, f, "punto", g || d - 1]); }, c = (what = "clic", d = 2) => { k += d; L.push([k, what]); k += what === "clic" ? 6 : 1; }, t = (code) => { k += 4; L.push([k, "tasto", code, code]); };
      // il fiume
      a(14, b("line")); c(); a(17, s(4860, 12)); c(); for (const q of [[4930, 300], [5090, 520], [5440, 650]]) { a(10, s(...q)); c("clic", 1); } a(11, s(5988, 700)); c(); t("Enter"); S.nota.push(["fiume", k]);
      // la strada: il ponte viene da se'
      a(18, () => mid(E.lineLayout().tabs[1])); c(); a(17, s(4600, 800)); c(); a(14, s(5020, 470)); c("clic", 1); a(14, s(5760, 170)); c(); t("Enter"); k += 6; S.nota.push(["strada", k]);
      // la montagna: la cresta, e la base da sola
      a(20, b("mountain")); c(); for (const q of [[4000, 210], [4210, 95], [4440, 180]]) { a(12, s(...q)); c("clic", 1); } t("Enter"); k += 7; t("Enter"); k += 8; S.nota.push(["monte", k]);
      // il bosco
      a(18, b("brush")); c(); a(17, s(5330, 160)); c("giu"); a(30, s(5800, 430), 30); c("su", 2); k += 8; S.nota.push(["bosco", k]);
      // il paese
      a(20, b("insert")); c(); a(16, cell(0)); c(); a(16, s(4660, 910)); c("clic", 5); a(18, tab(2)); c(); a(12, cell(0)); c(); a(14, s(4430, 820)); c("clic", 2); a(14, cell(1)); c(); for (const q of [[4130, 850], [4830, 860]]) { a(12, s(...q)); c("clic", 2); } S.nota.push(["paese", k]);
      a(24, b("test")); k += 3; L.push([k, "giu"]); S.nota.push(["prova", k]);
      S.mouse = L;
    } },
  // la stessa mappa, in partita ("Prova mappa": la mappa della ripresa di prima, mappa.json)
  ed_gioco: { room: "editor", sec: 1.5 * B, dettagli: 1, arrivo: async (p) => {
      await p.waitForFunction(() => window.__editor && window.__editor.ready, null, { timeout: 60000 });
      const m = JSON.parse((await import("node:fs")).readFileSync("mappa.json", "utf8"));
      await p.evaluate((m) => { Object.assign(__editor.scene.map, m); __editor.testMap(); }, m);
      await p.waitForURL(/room=custom/); await p.goto(p.url() + "&nostart=1&seed=1");
    }, setup(H, S, G) {
      G.advance(5); H.ricco(); G.g.popcap = 60; S.nota = [H.all("centro").map((c) => [c.x, c.y]), H.all("ally_omino").length, H.all("casa").length];
      const A = H.block("ally_cavaliere", 4720, 640, 6, 3, 84, 78), L = H.block("ally_warrior", 4980, 740, 12, 4, 62, 56), O = [[5180, 330], [5230, 380], [5420, 400], [5300, 200]].map(([x, y]) => H.unit("ally_omino", x, y));
      H.esplora([4800, 500, 1300, 900]); H.guarda(4860, 480, 1.35);
      for (const o of H.all("ally_omino")) { const t = H.near("albero", o.x, o.y); H.hit([o], t.x, t.y); }
      G.advance(60);
      S.mouse = [[0, 700, 600], [16, () => H.s(4560, 520), "punto"], [19, "giu"], [46, () => H.s(5330, 950), "punto", 26], [49, "su"], [84, () => H.s(5560, 260), "punto"], [89, "destro"], [160, () => H.s(5400, 420), "punto"]];
    } },
};
