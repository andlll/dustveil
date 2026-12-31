// [§9.379] Le scene del trailer e il montaggio (tools/32_trailer.mjs).
//
// Una scena: la room, i secondi da girare, le opzioni della schermaglia (sk),
// e `setup`, che gira nella pagina con gli aiuti H (pagina.js) e S:
//   S.camera(t)  l'inquadratura, t da 0 a 1 (obbligatoria)
//   S.tick(k)    prima del passo del fotogramma k;  S.after(k)  dopo
//   S.stretta    il passo non si fa con la vista allargata (pioggia)
//   S.acqua      niente riscaldamento delle particelle (gocce sull'acqua)
// `par`: valori che `setup` trova in S (le varianti, in fondo al file).
// `suoni` (suoni.mjs): volume, ritardo { nome: fotogrammi }, piu' [colpi aggiunti], spegni [da, a] (fotogrammi in cui il resto tace a poco a poco),
// da { nome: s } (da che punto del suo giro parte un suono continuo, al fotogramma 0: l'onda che si rompe quando serve)
// Regole dell'autore: niente compare dal nulla, gli omini vanno in ordine
// (niente mischie ne' ingorghi), il tramonto va col passo del gioco. Dopo
// una modifica: `node tools/32_trailer.mjs controlla <scena>`.

// [§9.380, §9.382, §9.384] I montaggi, uno per brano, a tempo con la musica
// (musica.py ne stampa gli istanti): la scena, il secondo del trailer in cui
// comincia e, se serve, da che secondo della ripresa e quanto alzarne i suoni
// (1: come sono). `suoni`: dB in piu' ai suoni di tutto il montaggio (un brano
// pieno di piatti e chitarre li copre di piu'). La raccolta delle
// risorse (legna, miniera, campi, pietra) sta sparsa. `fine`: la durata;
// `velo` e `titolo`: secondi dall'inizio del castello che crolla (il velo di
// polvere, poi il titolo su una nota).
export const MONTAGGI = {
  // un accordo dura circa 3,4 s: le scene lunghe tengono un accordo, quelle corte mezzo
  1: { fine: 62.23, velo: 2.1, titolo: 3.35, scene: [
    // il piano da solo
    ["fuji", 0], ["faro", 3.834], ["villaggio", 7.307], ["legna", 10.809], ["lago", 14.245], ["cantiere", 17.683],
    ["miniera", 21.15], ["ponte", 22.85, 0.8],
    // il crescendo
    ["campi", 24.55, 0.5], ["foresta", 26.24], ["monastero", 27.95],
    ["palude", 31.337], // il buio comincia con l'esplosione, a 34,7
    // la parte forte
    ["nebbia", 38.04, 0.4], ["pietra", 39.71], ["citta", 41.39], ["frecce", 44.74, 0.8], ["battaglia", 46.41, 0.6], ["roma", 48.09, 0.5],
    ["assedio", 49.75], // le mura cadono sul battere, a 51,4
    ["finale", 53.09], // il castello crolla a 54,77, quando la musica si ferma
  ] },
  // una battuta dura 3 s: scene da una battuta o da mezza
  2: { fine: 64.99, velo: 2.8, titolo: 4.65, suoni: 3, scene: [
    // il giro da solo
    ["fuji", 0], ["faro", 3.85], ["villaggio", 6.86], ["legna", 9.86], ["lago", 12.86], ["cantiere_l", 15.86, 0.075],
    // la batteria leggera
    ["miniera", 18.86, 0, 1.6], ["ponte", 20.36, 0.8], ["monastero", 21.86], ["campi", 24.86, 0.5], ["foresta", 26.36],
    ["palude", 27.85, 0.35], // il buio comincia con l'esplosione, a 30,85
    // il ritornello
    ["nebbia", 33.85, 0.4], ["pietra", 35.35, 0, 1.4], ["citta", 36.86], ["frecce", 39.84, 0.783], ["battaglia", 41.34, 0.8],
    ["pioggia", 42.85], ["urbe", 45.85], ["roma", 48.85, 0.5],
    ["assedio_2", 50.36, 0.167, 1.3], // le mura a 51,86 e a 52,6
    ["finale_l", 53.177], // il castello a 54,86: la batteria si ferma; il titolo a 57,86
  ] },
  // a tempo libero: gli stacchi stanno sui cambi d'accordo
  3: { fine: 62.02, velo: 2.7, titolo: 4.46, suoni: 2, scene: [
    // il piano
    ["fuji", 0], ["faro_l", 3.85], ["villaggio", 8.08], ["legna", 10.9, 0, 1.5], ["lago", 13.68],
    // i colpi bassi: il castello finisce sul secondo accordo, a 19,18
    ["cantiere_l", 16.484], ["miniera", 20.53], ["foresta_l", 21.95], ["urbe", 24.76], ["ponte", 27.475, 0.8], ["campi", 28.91, 0.5], ["monastero", 30.3],
    ["palude_l", 32.99], // la quiete: scende la notte
    // l'esplosione
    ["citta_n", 40.368], ["frecce", 42.41, 0.562], ["assedio_l", 44.24, 0.537], ["roma_l", 47.245], ["battaglia", 50.243, 1.0],
    ["finale_l", 51.566], // il castello a 53,25, sull'accordo finale; il titolo a 56,05, dove rientra il piano
  ] },
  // un brano che cresce piano (una battuta 3,42 s): giorno, tramonto, notte, alba, una volta sola
  4: { fine: 76.36, velo: 4.92, titolo: 6.52, suoni: -8, scene: [
    // la nota bassa da sola
    ["fuji", 0], ["faro_l", 3.85], ["villaggio_p", 7.409, 0.5], ["legna_p", 10.333, 0.47],
    // le voci: una scena per battuta
    ["lago_p", 13.765, 0.45], ["cantiere_p", 17.247, 0.55], ["campi_p", 20.549, 0.4], ["foresta_p", 24.051, 0.4],
    // il secondo strato: due terzi di battuta
    ["urbe_p", 27.539, 0.35], ["miniera_p", 30.267, 0.4], ["monastero", 32.268, 0.6],
    ["palude_p", 34.448, 0.617], // il buio comincia sulla battuta, a 37,65
    // il terzo: la notte
    ["nebbia_p", 41.232, 0.35], ["ponte4", 44.615, 0.3, 0.5], // la campata in piu' a 45,37 (§9.388: non si finisce)
    ["incendio", 47.942, 0.3], ["citta_p", 51.479, 0.3], // una casa crolla a 49,70
    // l'ultimo giro: l'alba. Mai vicine due scene che si somigliano: l'assedio alle mura sta fra gli
    // arcieri e la carica, le catapulte sul ponte fra la carica e il castello
    ["frecce_p", 54.961, 0.05], ["assedio_p", 57.281, 0.483], // le mura a 58,46 e a 59,22
    ["battaglia_p", 60.37, 0.333], ["ponte_p", 62.335, 0.3],
    ["finale_p", 64.849, 0.283, 1.1], // il castello a 68,41, quando la musica si spegne; il titolo a 71,37
  ] },
};

export const SCENE = {
  // ------------------------------------------------ il paese e la raccolta
  // [§9.388] sulla sabbia: zoccoli, suole e solchi restano dietro alla colonna; le onde arrivano a riva
  faro: { room: "sk_salento", sec: 3.5, suoni: { da: { onde: 6.9 } }, setup(H, S) {
    H.kill("enemy_eco");
    const L = H.col("ally_cavaliere", 3818, 3720, 10, 2, 112, 72, 0, 1), C = [H.unit("ally_catapulta", 4000, 3190)];
    H.G.advance(5); H.each(L, 0, 1300); H.go(C, 3818, 4300); H.G.advance(62);
    S.tick = (k) => { if (!k) H.G.beach.surfClock(H.G.world).t = 6.9; }; // l'onda grossa si rompe a 1,4 s, a tempo col suo suono
    S.camera = H.cam2([3600, 3940, 0.92], [3700, 3760, 0.84]);
  } },
  villaggio: { room: "match", sec: 3.55, setup(H, S) {
    H.night(0); H.kill("fog01", "fog_controller"); H.G.g.fogville = 0;
    const om = [[1760, 760], [1800, 800], [1700, 820], [1900, 700], [2350, 1080], [2420, 1150], [2000, 760], [1720, 1190]]
      .map(([x, y]) => H.unit("ally_omino", x, y));
    // [§9.389] nessuno fermo: anche i due della mappa (e chi cammina) vanno a un lavoro, da lontano
    const [m1, m2] = H.all("ally_omino").filter((o) => !om.includes(o)), mine = H.near("miniera_oro", 1847, 614), campo = H.near("campo_fond", 2034, 1320);
    const cav = H.near("ally_cavaliere", 3090, 854), legna = (o, x, y) => { const t = H.near("albero", x, y); H.hit([o], t.x, t.y - 10); };
    H.G.advance(3);
    [[1400, 640], [1350, 900], [1500, 760]].forEach(([x, y], k) => legna(om[k], x, y));
    H.hit([om[6], om[3]], mine.x, mine.y);
    H.G.advance(110);
    H.hit([om[4]], mine.x, mine.y); H.hit([om[7]], campo.x, campo.y); legna(om[5], 2110, 1540);
    legna(m1, 1300, 1420); legna(m2, 1330, 700);
    H.G.advance(40);
    S.tick = (k) => { if (k === 150) H.go([cav], 2560, 1040); };
    S.camera = H.cam2([1800, 860, 1.02], [2230, 1050, 1.02]);
  } },
  legna: { room: "sk_silva", sec: 3.5, setup(H, S) {
    H.kill("enemy_eco"); H.unit("magazzino", 1840, 1600);
    // otto alberi del bordo, lontani fra loro: uno per lavoratore
    const far = (t) => t.x + Math.abs(t.y - 1600) * 0.3, P = [];
    for (const t of H.all("albero").filter((t) => Math.abs(t.y - 1620) < 330 && t.x > 1900).sort((a, b) => far(a) - far(b)))
      if (P.length < 8 && P.every((q) => Math.hypot(q.x - t.x, q.y - t.y) > 90)) P.push(t);
    const om = P.map((t) => H.unit("ally_omino", t.x - 90, t.y + 20));
    H.G.advance(3); om.forEach((o, k) => H.hit([o], P[k].x, P[k].y - 10)); H.G.advance(640);
    S.camera = H.cam2([1930, 1590, 0.72], [2060, 1600, 0.64]);
  } },
  miniera: { room: "sk_rivo", sec: 2.5, setup(H, S) {
    H.kill("enemy_eco");
    const m = H.near("miniera_oro", 1750, 580), om = [];
    H.unit("magazzino", m.x - 330, m.y + 190);
    for (let k = 0; k < 5; k++) om.push(H.unit("ally_omino", m.x - 60 - k * 60, m.y + 100 + (k % 2) * 40));
    H.G.advance(3); for (const o of om) H.hit([o], m.x, m.y); H.G.advance(940); // tutti al piccone: 14 colpi in 1,7 s
    S.camera = H.cam2([m.x - 190, m.y + 100, 0.68], [m.x - 120, m.y + 70, 0.58]);
  } },
  campi: { room: "lvl05", sec: 3, setup(H, S) {
    H.clearUnits(); H.night(0); H.kill("campo_fond");
    const F = [[404, 2072], [416, 1864], [588, 1767], [888, 1789], [908, 2118]].map(([x, y]) => H.unit("campo", x, y)); // [§9.389] tutti dove il gioco li lascia mettere
    H.unit("barn", 700, 2210); H.G.advance(5);
    const om = F.map((f) => H.unit("ally_omino", f.x + 60, f.y + 60));
    H.G.advance(3); om.forEach((o, k) => H.hit([o], F[k].x, F[k].y)); H.G.advance(420);
    S.after = () => H.night(0);
    S.camera = H.cam2([690, 1950, 0.7], [800, 1985, 0.68]);
  } },
  pietra: { room: "lvl09", sec: 2.5, suoni: { volume: 0.5 }, setup(H, S) {
    H.night(0);
    const m = H.near("pietra_grande", 7392, 4305), om = [];
    H.unit("magazzino", m.x - 420, m.y + 40);
    for (let k = 0; k < 6; k++) om.push(H.unit("ally_omino", m.x - 120 - k * 40, m.y + 130 + (k % 2) * 40));
    H.G.advance(3); for (const o of om) H.hit([o], m.x, m.y + 20); H.G.advance(980); // tutti al piccone: 16 colpi in 1,7 s
    S.after = () => H.night(0);
    S.camera = H.cam2([m.x - 60, m.y - 10, 0.75], [m.x - 150, m.y + 10, 0.85]);
  } },
  cantiere: { room: "sk_sannio", sec: 3.5, setup(H, S) {
    H.kill("enemy_eco");
    const c = H.all("centro")[0], x = c.x + 760, y = c.y - 40, f = H.unit("castello_fond", x, y);
    const om = [[-230, 90], [-160, 150], [-60, 190], [60, 200], [170, 160], [240, 90], [-260, 10]].map(([a, b]) => H.unit("ally_omino", x + a, y + b));
    const altri = H.all("ally_omino").filter((o) => !om.includes(o)); // [§9.389] i tre della mappa: a far legna, non fermi
    f.life = f.slife * 0.52; H.G.advance(5); H.hit(om, x, y + 20);
    altri.forEach((o, k) => { const t = H.near("albero", x + 330 + k * 60, y + 330 + k * 40); H.hit([o], t.x, t.y - 10); }); H.G.advance(200);
    S.tick = H.tappa(f, 0.666, 162); // le mura salgono di un piano, su una nota
    S.camera = H.cam2([x - 120, y - 30, 0.92], [x + 20, y - 60, 0.78]);
  } },

  // ------------------------------------------------ in marcia
  lago: { room: "sk_comacina", sec: 3.5, setup(H, S) {
    S.stretta = S.acqua = true; H.kill("enemy_eco");
    S.camera = H.cam2([2380, 3960, 0.9], [2760, 4010, 0.68]);
    H.rain(300);
    const L = H.col("ally_cavaliere", 2230, 3830, 9, 1, 118, 80, 1, -0.12);
    // gli anelli delle gocce nascono solo nella vista: gli ultimi passi gia' sul ponte
    H.G.advance(5); H.go(L, 4300, 4150); S.camera(0); H.G.advance(80); S.camera(0); H.G.advance(20);
  } },
  foresta: { room: "sk_silva", sec: 2, setup(H, S) {
    H.kill("enemy_eco");
    const L = [...H.col("ally_picchiere", 4232, 1930, 12, 2, 76, 66, 0, 1), ...H.col("ally_arciere", 4232, 1430, 8, 2, 76, 66, 0, 1)];
    H.G.advance(5); H.each(L, 0, 620); H.G.advance(12);
    S.camera = H.cam2([4150, 1720, 0.95], [4140, 1880, 0.86]);
  } },
  urbe: { room: "sk_urbs", sec: 3.1, setup(H, S) {
    H.kill("enemy_eco");
    const L = H.col("ally_warrior", 4090, 3370, 10, 2, 62, 76, 0, 1);
    H.G.advance(5); H.march(L, 0, 3830); H.G.advance(12);
    S.tick = (k) => { if (k % 20 === 0) H.march(L, 0, 3830); };
    S.camera = H.cam2([4150, 3000, 1.15], [4080, 3230, 1.0]);
  } },
  ponte: { room: "sk_padus", sec: 3, setup(H, S) {
    H.kill("enemy_eco");
    const A = [H.unit("ally_ariete", 3090, 3330)], C = [H.unit("ally_catapulta", 2780, 3110)];
    const L = H.col("ally_warrior", 2330, 2790, 8, 2, 72, 62, 1, 0.72);
    H.G.advance(5); H.go(A, 4000, 3900); H.G.advance(60); H.go(C, 3900, 3830); H.each(L, 400, 288); H.G.advance(125);
    if (S.alba) H.alba(...S.alba);
    S.camera = H.cam2([3180, 3400, 1.0], [3380, 3500, 0.86]);
  } },
  // il giorno e la notte dall'orologio del gioco, senza toccarlo: il tramonto
  // (900 passi) gia' avviato, il buio comincia a 3,35 s e la scena stacca a meta'
  palude: { room: "sk_pontine", sec: 6.75, sk: { daynight: "cycle" }, setup(H, S) {
    H.kill("enemy_eco");
    const L = [...H.col("ally_cavaliere", 2360, 2340, 6, 2, 100, 80, 1, 1), ...H.col("ally_warrior", 2110, 2090, 12, 3, 84, 70, 1, 1),
      ...H.col("ally_picchiere", 1810, 1790, 12, 3, 84, 70, 1, 1)];
    H.G.advance(5); H.each(L, 1400, 1400); H.G.advance(38);
    H.G.manager.al.set(0, S.buio || 202); H.G.advance(2);
    S.camera = H.cam2([2200, 2180, 1.1], [2700, 2680, 0.96]);
  } },
  nebbia: { room: "lvl07", sec: 2.5, setup(H, S) {
    H.G.advance(30); H.night(0.8);
    const a = H.all("ally_arciere")[0], L = [a];
    for (const [x, y] of [[-60, 40], [10, 70], [70, 30]]) L.push(H.unit("ally_arciere", a.x + x, a.y + y));
    H.G.advance(5); H.each(L, -120, 900); H.G.advance(60);
    S.after = () => H.night(0.8);
    S.camera = H.cam2([5050, 620, 1.05], [5080, 900, 0.95]);
  } },
  // la pioggia di notte
  pioggia: { room: "lvl04", sec: 3.1, setup(H, S) {
    S.stretta = true; H.night(0.7); H.rain(400); H.night(0.7); H.clearUnits(800, 1700, 1000);
    const L = H.col("ally_warrior", 830, 1774, 8, 1, 88, 76, 1, 0); H.G.advance(5); H.march(L, 1660, 0); H.G.advance(12);
    S.tick = (k) => { if (k % 20 === 0) H.march(L, 1660, 0); };
    S.after = () => H.night(0.7);
    S.camera = H.cam2([740, 1720, 0.84], [1090, 1750, 0.72]);
  } },

  // il ponte del livello 4, gia' a buon punto, di notte sotto la pioggia: gli archi si chiudono
  // al fotogramma 61 e finisce al 143, su due note; appena e' aperto i civili di qua passano
  ponte4: { room: "lvl04", sec: 3.9, setup(H, S) {
    S.stretta = true; H.night(0.6); H.rain(200); H.night(0.6); H.clearUnits(1650, 1950, 1100);
    const b = H.all("ponte")[0], om = [[1450, 1800], [1500, 1760], [1420, 1880], [1540, 1730], [1930, 2120], [1980, 2080], [1900, 2180], [2000, 2150]].map(([x, y]) => H.unit("ally_omino", x, y));
    H.unit("palo_1", 2010, 2090); H.G.g.wood = 5000; b.life = b.slife * 0.6; H.G.advance(5);
    for (const o of om) H.hit([o], b.x + 270, b.y + 170); H.G.advance(260);
    const T = H.tappa(b, 0.75, 61); // una campata in piu', su una nota; il ponte resta da finire
    S.tick = (k) => { H.G.g.wood = 5000; T(k); };
    S.after = () => H.night(0.6);
    S.camera = H.cam2([1650, 1930, 0.78], [1720, 1955, 0.68]);
  } },

  // ------------------------------------------------ la guerra
  // la fanteria da' fuoco alle case: frecce incendiarie, e le case che bruciano rischiarano la notte
  // [§9.395] la stessa piazza, ma ognuno fa la sua cosa: a gruppetti danno fuoco alle casse (quelle del
  // livello 1), una squadra attraversa di corsa, la gente scappa e i nemici arrivano dalla citta' in fiamme
  urbe_p: { room: "sk_urbs", sec: 3.2, setup(H, S) {
    H.kill("enemy_eco");
    const C = [["o_box1", 3925, 3285], ["o_box2", 4012, 3335], ["o_box2", 4400, 3262], ["o_box1", 4478, 3318], ["o_box2", 3985, 3640], ["o_box1", 4058, 3692]].map(([o, x, y]) => H.unit(o, x, y));
    H.G.g.dialogochest = 1; // (niente dialogo del livello 1)
    C.forEach((c, n) => c.alarm.set(0, 4 + n * 7)); // gli sbuffi di fumo non tutti insieme
    // ognuno nasce al suo primo ordine, prima della ripresa: [fotogramma, cosa fa, dove]
    const V = [];
    const uno = (o, x, y, ...q) => { let u; q.forEach(([k, f, ...r], n) => V.push([k, () => { if (!n) u = H.unit(o, x, y); if (u.alive) f(u, ...r); }])); };
    const fuoco = (u, n) => H.hit([u], C[n].x, C[n].y - 10), va = (u, x, y) => H.go([u], x, y), carica = (u, x, y) => H.charge([u], x, y);
    // chi brucia le casse, e poi via
    uno("ally_warrior", 3890, 3440, [-150, fuoco, 0]); uno("ally_warrior", 4010, 3470, [-137, fuoco, 1]); uno("ally_warrior", 4170, 3370, [-150, fuoco, 1], [34, va, 4200, 3080]);
    uno("ally_warrior", 4240, 3180, [-88, fuoco, 2]); uno("ally_warrior", 4400, 3420, [-129, fuoco, 2], [64, va, 4465, 3435]); uno("ally_warrior", 4490, 3450, [-118, fuoco, 3], [30, va, 4540, 3440]);
    uno("ally_warrior", 3880, 3720, [-120, fuoco, 4]); uno("ally_warrior", 3860, 3590, [-101, fuoco, 4]); uno("ally_warrior", 4180, 3780, [-142, fuoco, 5], [52, va, 4210, 3440]);
    // due coppie vanno incontro ai nemici, una a sinistra e una a destra: tre scontri piccoli e lontani, non una mischia
    for (const [x, y, k, X, Y] of [[4110, 3700, -150, 3900, 3120], [4215, 3740, -146, 4330, 3130], [4130, 3810, -140, 3960, 3170], [4240, 3840, -132, 4400, 3110]]) uno("ally_warrior", x, y, [k, va, X, Y]);
    // i nemici: fra la chiesa in rovina e il tempio, fra il tempio e le case, e dalla strada a destra
    for (const [x, y, k, X, Y] of [[3780, 2900, -60, 3880, 3200], [3700, 2840, -52, 3800, 3180], [3770, 2760, -20, 3900, 3200], [4420, 2985, -40, 4330, 3200], [4480, 2920, -30, 4400, 3180], [4440, 2830, -4, 4330, 3180]]) uno("enemy_warrior", x, y, [k, carica, X, Y]);
    for (const [x, y, k] of [[4660, 3500, -40], [4740, 3560, -30], [4690, 3620, -14]]) uno("enemy_picchiere", x, y, [k, carica, 4470, 3390]);
    // la gente scappa
    for (const [x, y, k, X, Y] of [[4200, 3150, -58, 3400, 3040], [4150, 3080, -40, 3460, 2980], [4330, 3140, -84, 3440, 3010]]) uno("enemy_omino", x, y, [k, H.fuga, X, Y]);
    const ora = (k) => {
      for (const v of V) if (v[0] === k) v[1]();
      for (const c of C) if (c.alive) c.life = Math.max(c.life, 20);
    };
    for (let k = -160; k < 0; k++) { ora(k); H.G.advance(1); }
    S.tick = ora;
    S.camera = H.cam2([4060, 3190, 0.98], [4120, 3215, 0.88]);
  } },
  incendio: { room: "lvl05", sec: 3.9, setup(H, S) {
    H.clearUnits(8500, 2750, 1600); H.night(0.74);
    const C = [[8240, 2680], [8488, 2538], [8550, 2758], [8328, 2914], [8666, 2938], [8774, 2662]].map(([x, y]) => H.near("enemy_house", x, y));
    // [§9.389] ognuno col suo tempo: [fotogramma dell'ordine, chi, dove]. I primi tirano gia', altri
    // arrivano durante la ripresa; la gente scappa a nord e verso il castello, tre cavalieri passano
    const V = [], ordini = (o, x, y, L, f) => { const u = H.unit(o, x, y); for (const [k, X, Y] of L) V.push([k, () => f(u, X, Y)]); return u; };
    const fuoco = (x, y, k, c, ...poi) => ordini("ally_warrior", x, y, [[k, c], ...poi], (u, n) => H.hit([u], C[n].x, C[n].y));
    const M = [fuoco(7960, 2690, -150, 0), fuoco(7900, 2990, -150, 0), fuoco(8210, 2440, -130, 1), fuoco(8330, 2790, -115, 2), fuoco(8080, 3010, -140, 3, [132, 2]),
      fuoco(8000, 3180, -150, 3, [141, 4]), fuoco(8400, 3400, -150, 4), fuoco(8300, 3540, -150, 4), fuoco(8960, 2980, -150, 5), fuoco(8960, 3330, -150, 5)];
    for (const [x, y, ...L] of [[8420, 2650, [-10, 8440, 2150]], [8330, 2800, [-20, 7560, 2860]], [8440, 2640, [-34, 7700, 2800]], [8690, 2790, [-12, 8640, 2150]],
      [8620, 2650, [-40, 8660, 2150]], [8760, 2790, [-30, 8600, 2850], [24, 8700, 2150]], [8900, 2590, [0, 8850, 2150]], [8980, 3180, [-6, 8940, 2150]],
      [8200, 3050, [-15, 7500, 3000]]]) ordini("enemy_omino", x, y, L, H.fuga);
    for (const [x, y, k] of [[7460, 3620, -70], [7600, 3690, -62], [7420, 3780, -52]]) M.push(ordini("ally_cavaliere", x, y, [[k, x + 520, 2280]], (u, X, Y) => H.go([u], X, Y)));
    const ora = (k) => {
      for (const v of V) if (v[0] === k) v[1]();
      for (const i of [...C, ...M]) if (i.alive) i.life = Math.max(i.life, 60);
      if (k === 120) C[3].life = 0; // una casa crolla, su una nota: i suoi due vanno ad altre case
    };
    for (let k = -160; k < 0; k++) { ora(k); H.G.advance(1); }
    S.tick = ora;
    S.after = () => H.night(0.74);
    S.camera = H.cam2([8440, 2760, 0.84], [8500, 2770, 0.75]);
  } },
  monastero: { room: "lvl03", sec: 3.45, setup(H, S) {
    H.G.advance(60); H.night(0); H.kill("enemy_manager_lv3");
    H.block("ally_arciere", 5250, 1160, 12, 6, 62, 58);
    const E = [...H.block("enemy_warrior", 5230, 2160, 18, 6, 74, 66), ...H.block("enemy_picchiere", 5230, 2400, 12, 6, 74, 66)];
    H.G.advance(5); for (const e of E) H.charge([e], e.x, e.y - 560); H.G.advance(20);
    S.after = () => H.night(0);
    S.camera = H.cam2([5240, 960, 1.05], [5240, 1720, 1.1]);
  } },
  citta: { room: "lvl06", sec: 3.4, setup(H, S) {
    H.night(S.notte || 0); H.G.advance(30); H.clearUnits(3900, 1900, 1200);
    const A = H.block("ally_cavaliere", 4050, 1650, 10, 2, 84, 100);
    H.G.advance(5); H.go(A, 3700, 2650); H.G.advance(110);
    S.after = () => H.night(S.notte || 0);
    S.camera = H.cam2(...(S.cam || [[3150, 2900, 1.55], [3720, 2330, 1.1]]));
  } },
  frecce: { room: "lvl02", sec: 2.5, suoni: { volume: 0.7 }, setup(H, S) {
    const X = 2050, Y = 4770;
    H.G.advance(20); H.night(0); H.clearUnits(2000, 4700, 1300);
    H.block("ally_arciere", X - 430, Y, 12, 2, 74, 74);
    const E = H.block("enemy_picchiere", X + 560, Y, 12, 2, 84, 74);
    H.G.advance(5); for (const e of E) H.charge([e], e.x - 900, e.y); H.G.advance(30);
    // `compatti`: colpiti dalle frecce non si sparpagliano, vengono avanti in fila; qualcuno cade
    if (S.compatti) {
      E.forEach((e, k) => { e.riga = e.y; if (k % 5 === 0) e.life = 6; });
      S.tick = (k) => { for (const e of E) if (e.alive && (e.action !== 1 || k % 6 === 0)) { const s = e.step, a = e.alarm.get(0); H.charge([e], X - 700, e.riga); e.warwork = 0; e.step = s; if (a > 0) e.alarm.set(0, a); } }; // (il passo continua da dov'era)
    }
    if (S.alba) H.alba(...S.alba); else S.after = () => H.night(0);
    S.camera = H.cam2([X - 90, Y, 0.9], [X - 60, Y, 0.78]);
  } },
  // stacca appena le due file si toccano: dopo diventa una mischia
  // (le spade: il primo colpo, e altri due sullo scontro, che risuonano oltre lo stacco)
  battaglia: { room: "lvl09", sec: 2.5, suoni: { piu: [[131, "spada", 0.8, -0.3, 1], [135, "spada", 0.9, 0.25, 1]] }, setup(H, S) {
    const X = 6900, Y = S.y || 4000;
    H.night(0); H.clearUnits(X, Y, 1500);
    const A = H.block("ally_cavaliere", X - 770, Y - 110, 10, 2, 130, 118), B = H.block("enemy_warrior", X + 500 + (S.lontano || 0), Y - 110, 10, 2, 100, 118);
    H.G.advance(5); H.each(A, 1000, 0); for (const b of B) H.charge([b], b.x - 800, b.y); H.G.advance(5);
    if (S.alba) H.alba(...S.alba); else S.after = () => H.night(0);
    S.camera = H.cam2([X - 260, Y - 60, 1.05], [X - 40, Y - 60, 0.82]);
  } },
  roma: { room: "lvl01", sec: 2.5, setup(H, S) {
    H.G.advance(200); H.night(0.9); H.clearUnits(1700, 2200, 1500);
    H.block("ally_warrior", 1540, 2140, 10, 5, 68, 62); H.G.advance(30);
    S.after = () => H.night(0.9);
    S.camera = H.cam2(...(S.cam || [[1500, 2130, 0.9], [2050, 2300, 1.45]]));
  } },
  // il crollo delle mura si vede una decina di fotogrammi dopo il suo suono: il suono si ritarda
  assedio: { room: "sk_susa", sec: 3.4, suoni: { volume: 0.8, ritardo: { rovina: 10 } }, setup(H, S) {
    H.kill("enemy_eco");
    for (const o of ["albero", "torreruin", "chiesaruin", "castelloruin"]) for (const i of H.all(o)) if (Math.hypot(i.x - 5750, i.y - 2500) < 700) H.rm(i);
    const C = [[5960, 1960], [5900, 2230], [5900, 2560], [5960, 2830]].map(([x, y]) => H.unit("ally_catapulta", x, y));
    const L = [...H.block("ally_warrior", 5560, 2395, 18, 6, 68, 62), ...H.block("ally_picchiere", 5560, 2095, 12, 6, 68, 62),
      ...H.block("ally_picchiere", 5560, 2695, 12, 6, 68, 62)];
    H.G.advance(5);
    // ogni catapulta il suo pezzo di mura: una torre e un muro sul battere (fotogramma 100), gli
    // altri due battiti dopo; il crollo si vede una decina di fotogrammi piu' tardi, percio' 90 e 140
    const giu = () => { for (const e of H.all("enemy_arciere")) if (!D.includes(e)) H.w.destroy(e); }; // gli arcieri che saltano giu' dalle torri
    // il paese dietro le mura: municipio, case, torri, e gli arcieri che le difendono
    const D = [];
    if (S.paese) {
      for (const [o, x, y] of [["enemy_centro", 7060, 2330], ["enemy_house", 6830, 2110], ["enemy_house", 7000, 2040], ["enemy_house", 7190, 2110], ["enemy_house", 6900, 2520],
        ["enemy_house", 7090, 2570], ["enemy_house", 7020, 2740], ["enemy_house", 7220, 2700], ["enemy_torre", 6760, 2330], ["enemy_torre", 6960, 2880]]) H.unit(o, x, y);
    }
    const at = (o, y) => H.all(o).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    const T = [at("enemy_cinta_torre", 2206), at("enemy_cinta_muro", 2030), at("enemy_cinta_torre", 2563), at("enemy_cinta_muro", 2740)];
    T.forEach((t, k) => H.hit([C[k]], t.x, t.y)); H.G.advance(330);
    giu(); for (const t of T) t.life = t.slife * 0.3;
    // gli arcieri dietro le mura, a mano: al loro posto con l'arco teso, e al primo crollo tirano
    // alle catapulte (da soli andrebbero loro incontro: il loro tiro e' corto)
    if (S.paese) D.push(...[[6612, 2030], [6690, 2050], [6622, 2112], [6700, 2134], [6632, 2196], [6705, 2222], [6752, 2600], [6838, 2622], [6790, 2690], [6876, 2712], [6920, 2636]].map(([x, y], j) =>
      Object.assign(H.unit("enemy_arciere", x, y), { posto: [x, y], bers: C[j < 6 ? j % 2 : 2 + j % 2], giro: (j * 23) % 56 })));
    const tira = (k) => { if (!S.paese) return; for (const e of D) {
      const q = (k + e.giro) % 56; [e.x, e.y] = e.posto; e.alarm.set(2, -1);
      Object.assign(e, { action: 2, warwork: 4, speed: 0, direction: 180, step: q < 13 ? 0 : q < 26 ? 1 : 2 });
      if (k >= S.breccia && q === 55) { const b = H.w.create("b_arciere_bullet", e.x - 20, e.y - 40); b.direction = Math.atan2(b.y - e.bers.y + 30, e.bers.x - b.x) * 180 / Math.PI; }
    } for (const c of C) c.life = Math.max(c.life, 60); };
    tira(0);
    if (S.alba) H.alba(...S.alba);
    S.after = giu;
    S.tick = (k) => { tira(k); T.forEach((t, j) => { if (t.alive) t.life = k < (j < 2 ? 90 : S.due || 140) ? Math.max(t.life, 200) : 0; }); if (k === (S.via || 165)) H.each(L, 700, 0); };
    S.camera = H.cam2(...(S.cam || [[6100, 2360, 1.08], [6250, 2390, 0.95]]));
  } },
  // il castello crolla al fotogramma 101 (o `crollo`); il velo di polvere e il titolo li
  // mette il montaggio. Il centro nemico resta vivo: senza, compare "Vittoria"
  // il crollo cade nel vuoto della musica: al suo suono se ne aggiungono altri,
  // piu' bassi e uno dopo l'altro (fotogramma, nome, volume, lato, altezza)
  finale: { room: "sk_bardonis", sec: 9.2, suoni: { volume: 1.2, piu: [[101, "rovina", 1, 0, 0.62], [104, "rovina_piccola", 0.6, -0.4, 0.8],
    [113, "crollo", 0.5, 0.4, 0.7], [122, "rovina_piccola", 0.5, 0.35, 0.66], [138, "rovina", 0.3, -0.15, 0.55]] }, setup(H, S) {
    H.kill("enemy_eco");
    const X = 5000, Y = 5000, b = H.unit("enemy_castello", X, Y);
    if (!S.scontro) H.block("ally_warrior", X - 590, Y + 350, 24, 8, 66, 62);
    for (const i of H.all("albero")) if (Math.hypot(i.x - 4850, i.y - 5400) < 450) H.rm(i);
    const C = [[-640, -190], [-700, 0], [-640, 160]].map(([x, y]) => H.unit("ally_catapulta", X + x, Y + y));
    H.G.advance(5); for (const c of C) H.hit([c], b.x, b.y);
    b.life = b.slife;
    const via = () => { for (const n of ["enemy", "enemy_build"]) for (const e of H.all(n)) if (e !== b && e.alive && !/castello|centro/.test(e.object) && !E.includes(e)) H.w.destroy(e); };
    let E = []; // i nemici dello scontro
    const K = S.crollo || 101;
    via(); H.G.advance(361 - K - (S.scontro ? 10 : 0));
    if (S.scontro) {
      // sotto le catapulte: fanteria contro fanteria, gli arcieri dietro, e la cavalleria che
      // passa sotto il fronte e prende di lato i picchieri. Forze diverse: cadono uno alla volta
      const A = H.block("ally_warrior", X - 500, Y + 300, 15, 3, 68, 60), R = H.block("ally_arciere", X - 670, Y + 350, 5, 1, 60, 46);
      const C = H.col("ally_cavaliere", X - 420, Y + 525, 6, 1, 105, 80, 1, 0);
      const W = H.block("enemy_warrior", X - 70, Y + 300, 10, 2, 68, 60), P = H.block("enemy_picchiere", X + 190, Y + 310, 10, 2, 68, 60);
      E = [...W, ...P]; [...A, ...E].forEach((u, k) => { u.life *= (k < 15 ? 0.5 : 0.2) + 0.5 * ((k * 7) % 11) / 10; });
      H.G.advance(5); H.each(A, 420, 0); H.each(C, 720, 0); for (const e of W) H.charge([e], e.x - 400, e.y); for (const e of P) H.charge([e], e.x - 420, e.y); H.G.advance(5);
    }
    via(); b.life = Math.min(b.life, b.slife * 0.3);
    if (S.alba) H.alba(...S.alba);
    S.tick = (k) => { if (k < K) b.life = Math.max(b.life, 200); if (k === K) b.life = 0; };
    S.after = via;
    const c = H.cam2(...(S.cam || [[X - 240, Y + 60, 1.05], [X - 60, Y + 10, 0.8]]), 0);
    S.camera = (t) => c(1 - Math.pow(1 - t, 1.7));
  } },
};

// Le varianti: la stessa scena con un'altra durata (la telecamera va piu' piano) o altri `par`
for (const [nome, da, o] of [
  ["faro_l", "faro", { sec: 4.3 }], ["cantiere_l", "cantiere", { sec: 4.1 }], ["foresta_l", "foresta", { sec: 2.9 }], ["palude_l", "palude", { sec: 7.45 }],
  ["roma_l", "roma", { sec: 3.05 }], ["finale_l", "finale", { sec: 11.9, suoni: { ...SCENE.finale.suoni, volume: 1.7 } }], ["assedio_l", "assedio", { sec: 3.6, par: { via: 195 } }],
  ["assedio_2", "assedio", { sec: 3.1, par: { due: 135 } }], ["citta_n", "citta", { par: { notte: 0.6 } }],
  // [§9.383] quelle del montaggio 4: piu' lunghe, le citta' in fiamme con la
  // telecamera quasi ferma; il castello cade sopra uno scontro; l'alba e' una sola, con l'orologio del gioco, dagli arcieri al castello
  // (ogni scena la prende da dove l'ha lasciata quella prima: i passi dalla fine della notte)
  ["villaggio_p", "villaggio", { sec: 4.4 }], ["legna_p", "legna", { sec: 4.3 }], ["lago_p", "lago", { sec: 4.4 }], ["cantiere_p", "cantiere", { sec: 4.4 }],
  ["campi_p", "campi", { sec: 4.4 }], ["foresta_p", "foresta", { sec: 4.4 }], ["miniera_p", "miniera", { sec: 3.2 }],
  ["palude_p", "palude", { sec: 7.7, par: { buio: 229 } }], ["nebbia_p", "nebbia", { sec: 4.3 }],
  ["citta_p", "citta", { sec: 4.3, par: { notte: 0.6, cam: [[3390, 2660, 1.36], [3580, 2470, 1.22]] } }],
  ["ponte_p", "ponte", { sec: 2.9, par: { alba: [0, 324] } }], ["frecce_p", "frecce", { sec: 2.9, par: { alba: [0.6], compatti: true } }],
  ["battaglia_p", "battaglia", { sec: 2.9, par: { y: 3860, lontano: 60, alba: [0, 204] }, suoni: { piu: SCENE.battaglia.suoni.piu.map(([k, ...r]) => [k + 1, ...r]) } }],
  ["assedio_p", "assedio", { sec: 4, par: { via: 215, due: 136, alba: [0, 9], paese: true, breccia: 104, cam: [[6290, 2370, 1.1], [6340, 2390, 1.0]] } }],
  ["finale_p", "finale", { sec: 11.9, par: { crollo: 230, alba: [0, 475], scontro: true, cam: [[4760, 5100, 1.0], [4850, 5110, 0.82]] }, suoni: { ...SCENE.finale.suoni, spegni: [300, 400], piu: SCENE.finale.suoni.piu.map(([k, n, v, ...r]) => [k + 129, n, v * 1.36, ...r]) } }],
]) SCENE[nome] = { ...SCENE[da], ...o };
