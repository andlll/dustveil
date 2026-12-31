# 535 — porting HTML5

Porting nel browser di **535**, RTS isometrico dell'autore fatto con
GameMaker: Studio 1.x. Prima uscita prevista: **"Dust Veil: Collapse"** (§9.72), solo
desktop, orizzontale, per itch.io, Newgrounds, Game Jolt e poi CrazyGames.

Metodo e convenzioni da [andlll/n_redux](https://github.com/andlll/n_redux)
(porting di NIMBUS). Il diario delle decisioni e delle verifiche è
[STUDIO.md](STUDIO.md).

## Struttura

| Percorso | Versionato | Contenuto |
|---|---|---|
| `*.zip`, `AOE_TYPE(1).project.gmx` | sì | il progetto GameMaker originale, come caricato dall'autore: **la fonte immutabile** |
| `gmx/` | no | il progetto ricomposto nella struttura standard GMS 1.x (`tools/01_unpack.py`) |
| `data/` | sì | metadati estratti in JSON: progetto, sprite, oggetti, sfondi, font, path, `rooms/<room>.json`, `functions.json` |
| `src/objects/<oggetto>/<Evento>.gml` | sì | il codice di ogni evento, leggibile, con le azioni drag & drop rese come GML |
| `src/scripts/` | sì | gli script GML |
| `tools/` | sì | la pipeline (Python 3 + Pillow) |
| `game/` | sì | il motore: `index.html`, `src/` (moduli JS), `package.json` (esbuild), PWA (`manifest.webmanifest`, `sw.js`, `icons/` da `tools/09_icons.py`, dal logo DV `nuovi/logo/dv.png`) |
| `game/assets/`, `game/dist/` | no | atlas, maschere, scene (tools 05–07) e bundle JS: si rigenerano |
| `mappe/` | sì | le mappe del gioco, tutte fatte o aperte con l'editor del gioco (file `.dvmap`, §9.259, §9.271-§9.272): il tutorial (`match`), i livelli 1-8 e le dieci schermaglie (`sk_*`, §9.375) |
| `scenari/` | sì | le stesse mappe convertite per il gioco (tools 24); la CI controlla che corrispondano |
| `nuovi/` | sì | sprite e oggetti nuovi dell'autore (il monastero, il faro, il Colosseo): `nuovi.json`, `sprites/` |

## Rigenerare

```bash
python3 -m pip install pillow   # unica dipendenza della pipeline
python3 tools/01_unpack.py      # zip -> gmx/
python3 tools/02_extract.py     # gmx/ -> data/ e src/
python3 tools/03_survey.py      # censimento + controllo di coerenza (--png: misura anche la memoria texture)
```

`data/` e `src/` sono generati: non si modificano a mano, si rigenerano.

## Far girare il gioco

```bash
python3 tools/05_atlas.py       # atlas WebP per gruppo -> game/assets/ (~2 minuti)
python3 tools/06_masks.py       # maschere di collisione -> game/assets/masks.json
python3 tools/07_scene.py       # room -> game/assets/rooms/
python3 tools/18_audio.py       # effetti sonori -> game/assets/audio/ (serve ffmpeg)
python3 tools/25_glifo.py <gif> <nome>   # un glifo animato (GIF) -> nuovi/sprites/<nome>/ (§9.297)
python3 tools/28_mura.py                 # mura nuove: disegni nuovi/mura/ -> nuovi/sprites/cinta_*, game/src/cintageo.js (§9.337; solo se cambiano i disegni)
python3 tools/29_varianti.py             # mura nuove: stendardi, danni, cantieri (nuovi/mura/varianti/) -> nuovi/sprites/cinta_*_<variante> (§9.353; dopo ogni 28_mura.py, che le toglie)
python3 tools/30_palizzata.py            # palizzata: disegni nuovi/mura/palizzata/ -> nuovi/sprites/paliz_*, game/src/palizgeo.js (§9.356; [§9.360] anche la porta di legno, nuovi/mura/palizzata/porta/ -> paliz_porta_*; solo se cambiano i disegni)
python3 tools/31_trofei.py               # trofei: la coppa e il DV d'oro -> nuovi/sprites/ico_trofeo, logo_dv_oro, nuovi/nitide/ico_trofeo (§9.371; provvisori: solo per rifarli)
cd game && npm install && npm run build   # bundle -> game/dist/
python3 -m http.server 8000 --directory game
```

I font dell'interfaccia sono Cinzel e Cinzel Decorative (OFL, `nuovi/font/`,
§9.47), rasterizzati da `05_atlas.py` alla misura del gioco e a 1,5x e 2x
per gli schermi ad alta densita' (§9.304: `draw.js` `fontSheet`). Il logo del menu "Dust Veil: Collapse"
(`nuovi/sprites/logo_dustveil.png`, §9.72) si rifa' con `python3 tools/13_logo.py`
solo se cambiano testo, font o misura. Il logo di Mount Fuji Software della schermata di
caricamento (§9.305: `nuovi/logo/mtfuji.png`, un tracciato per faccia e per lettera in
`game/src/logodata.js`, animato da `game/src/loadlogo.js`, un punto d'ingresso a parte del
bundle) e gli sprite del logo di vetro del menu principale (§9.306:
`nuovi/sprites/logo_mtfuji_sdf.png`, la distanza dal bordo, e `logo_mtfuji.png`) si rifanno
con `python3 tools/26_logo.py` (richiede numpy, scipy e potracer) solo se cambia l'immagine. Le origini degli sprite del
lavoratore nemico (`nuovi/sprites/omino_blu/`, §9.49) e scala e posizione
degli sprite danneggiati dell'autore (§9.85) si ricalcolano con
`python3 tools/14_allinea.py` (richiede numpy) se cambiano le immagini. Le texture dei
fiumi, delle strade e dei ponti disegnati come linee (`nuovi/fiumi/`, §9.97:
acqua, sassolini, grana di carta) si rifanno con `python3 tools/15_fiumi.py` (dopo
`tools/01`) solo se cambiano i dipinti da cui vengono. La texture delle montagne del generatore
(`nuovi/montagne/roccia.png`, §9.213, dalla pietra di montagna9) si rifa' con `python3 tools/20_montagne.py`
(dopo `tools/01`); la sabbia del pennello (`nuovi/sfondi/sabbia.png`, §9.219: il prato ricolorato) con `python3 tools/22_sabbia.py` (dopo `tools/01`); la prova di stile delle montagne (fogli PNG accanto ai disegni dell'autore) con
`node tools/21_prova_montagne.mjs`; la prova nel browser dello strumento montagna dell'editor con `node game/test/browser/mountains.mjs` (senza server: i file li serve Playwright). Le mappe del gioco (§9.271: niente piu' Tiled) sono in `mappe/` come file `.dvmap`, quelli che l'editor salva su file: si aprono nell'editor ("Apri", "Apri un file"), si modificano e si risalvano sopra; `node tools/24_dvmap.mjs --all` le fa diventare `scenari/<room>.json` (il nome del file e' la room: `match`, `lvl01`..`lvl08`, `sk_padus`...; [§9.272] per il tutorial e il livello 1 lo scenario prende il posto della room di GameMaker, come per il livello 2) con le regole di "Prova mappa" (il blu diventa il nemico, le bandierine solo la vista iniziale; nelle schermaglie la bandierina e' anche il centro della sua parte, nei livelli i municipi sono centri), poi `tools/07`. Gli oggetti dei livelli (monastero, il fiume grande col ponte da riparare, rovine, casse, il faro delle campagne §9.293...) sono nella scheda "Speciali" dell'editor; i gruppi della regia (`group`) e i percorsi (`paths`) restano nella mappa. I ponti dei livelli sono quelli modulari (rampe e moduli, §9.253). [§9.337] Le mura nuove inclinate si disegnano con la scheda "Mura" di Inserisci nell'editor (§9.358; tasto 7; voce `cinte` della mappa, catene di nodi con facce e porte, o la palizzata `mat: "legno"`, §9.356, con le porte di legno §9.360): in partita diventano torrette, tratti e porte; le mura vecchie (`mura_ori`, `mura_vert`, `porte`) non si inseriscono piu' (§9.358) e restano nelle mappe che le hanno finche' l'autore non le toglie. [§9.310] Le montagne e i fiumi dipinti dell'originale (`montagna_*`, `fiume_1`-`fiume_23`) non ci sono piu': nelle mappe sono diventati montagne e fiumi del generatore con `python3 tools/27_legacy.py` (le maschere a celle degli sprite, `build/legacy_masks.json`) e `node tools/27_legacy.mjs [room...] [--write]` (senza `--write` solo il rapporto: ostacolo prima e dopo, oggetti finiti sull'ostacolo nuovo); gli sprite sono fuori dall'atlas e il gioco toglie quegli oggetti dalle mappe e dai salvataggi di prima. La foto di ogni mappa nella schermata della
schermaglia (`nuovi/sprites/sk_*_cartolina.png`, §9.121) la fa `node tools/17_cartoline.mjs` col gioco
in esecuzione (e poi `tools/05`). [§9.319] Le icone dell'interfaccia ad alta risoluzione (`nuovi/nitide/<sprite>.png`, 256 px, e i disegni gia' grandi di `nuovi/sprites/`, elencati in `nuovi.json` "nitide" con la scala massima a cui il gioco le disegna) le mette `tools/05` nel gruppo di atlas `nitide`, caricato con le mipmap: stessa misura logica di prima, 2,2 pixel per unita' per ogni unita' di scala (nitide anche sugli schermi al 200%). Per un'icona nuova: il file in `nuovi/nitide/` e una riga in "nitide". Le foto delle macchie a particelle nella scheda "Natura" dell'editor
(`nuovi/sprites/ed_natura_*.png`, §9.203) le fa `node tools/19_natura.mjs` allo stesso modo (poi `tools/05`). Gli effetti sonori (`nuovi/audio/`: i file d'origine, i tagli
delle varianti in `audio.json`, fonti e licenze in `CREDITI.md`, §9.137) li fa
`python3 tools/18_audio.py` (serve ffmpeg) -> `game/assets/audio/` (con dei nomi in coda rifa' solo quelli: `18_audio.py onde`). Le onde del mare le sintetizza `python3 tools/33_onde.py` (numpy): gli istanti in cui si rompono sono gli stessi di `game/src/surf.js`, che le disegna a tempo (§9.388). Alla vittoria (e alla sconfitta) la musica sfuma nel secondo della sfocatura e poi suona `vittoria` (o `sconfitta`) una volta, col volume della musica (§9.294, §9.295). Per la vittoria e la sconfitta `tools/18` scrive anche
l'inviluppo del suono (`"inviluppo": true`: il volume per banda e i colpi);
`game/src/endfx.js` lo usa per mettere a tempo gli effetti della fine (il
glifo, il fuoco, l'alone, le faville; §9.297; per la vittoria la luce, §9.298).

Poi `http://127.0.0.1:8000/` (menu) o `?room=match`, `?room=lvl01`,
`?room=lvl02`, `?room=lvl03`, `?room=lvl04` (il fiume e il ponte, §9.40), `?room=lvl06` (la mappa del livello 6, §9.100), `?room=lvl07` (l'arciere nella nebbia, §9.178), `?room=lvl08` (le razzie nella tempesta, §9.259-§9.262), `?room=lvl09` (i due valichi, §9.274), `?room=sk_padus` (la schermaglia su Padus, coi parametri scelti nel menu, §9.118) per entrare direttamente in una room; `?room=editor` apre l'editor di mappe (§9.180-§9.184: mappe da schermaglia; modelli, "Inserisci", "Sposta", annulla e ripeti, salva e apri nel browser o su file `.dvmap`, impostazioni con la copertina, simmetria degli strumenti, pennello ovale per boschi e texture, polilinea per fiumi e strade, montagne del generatore in due passi, cresta e base (§9.213-§9.214), file collegati, "Prova mappa" nella room `custom`). Sono giocabili il menu
principale con la campagna (mappa, livelli 1 e 2, lucchetto a cinque
cifre), economia, costruzione e combattimento, con nebbia di guerra,
notte, pioggia e fuoco, suggerimenti del tutorial, dialoghi, obiettivi,
vittoria e sconfitta (la lista aggiornata è in cima a `STUDIO.md`). Puntatore ai bordi o frecce per muoversi (anche
col puntatore uscito dalla finestra; nelle opzioni grafiche si può
bloccare il mouse nella finestra), X/Z o la rotella per lo zoom (morbido, §9.83), J per
andare all'ultimo allarme d'attacco della minimappa (§9.108),
**F3** per il pannello di diagnostica (anche `?diag=1`: tempo CPU e, se
il browser lo espone, tempo GPU per frame); `?musica=loop3` (o `loop1`, `loop2`, `loop4`, `loop5`) per ascoltare un brano solo in qualunque room (§9.277; il brano 4 e' quello del menu principale, §9.287, che parte con una dissolvenza di 3 s e tutte le parti tranne le percussioni, che entrano due giri dopo, §9.292; ogni room scarica e decodifica solo i brani della sua scaletta, nella barra di caricamento, §9.290; il brano 5 nelle schermaglie, coi brani 1, 2 e 3 in un ordine a caso a ogni partita, e in fondo alle scalette dei livelli dal 6 al 9, §9.328); `?fps=30` per il
tetto a 30 fps. Nelle opzioni grafiche "Quality" (Alta, Media, Bassa)
disegna il mondo a risoluzione ridotta sugli schermi ad alta densita',
lasciando nitida l'interfaccia (e, in Media e Bassa, l'erba piu' rada);
"Glass interface" rende i pannelli di vetro sfocato. Esc (o il pulsante in alto a destra) apre il menu di
pausa: opzioni grafiche, schermo intero, lingua (EN, IT, ES, PT, DE, FR),
salvataggi (uno slot per room nel browser, in IndexedDB, salvataggio automatico ogni 5
minuti, file `.dvgame` da scaricare e riaprire, compresso, §9.134; "Load game" anche nel menu
principale). Il gioco si può installare come app (PWA) e, dopo una prima
partita online, aprire senza rete.

Il menu principale (§9.157, §9.208): "Giocatore singolo" (il tutorial, la
campagna, la schermaglia), "Multigiocatore", "Carica partita", "Editor di mappe" (§9.180).

**Multigiocatore online** (§9.152-§9.158): "Multigiocatore", "Crea partita":
mappa e opzioni come nella schermaglia (difficolta' e stile della CPU in
grigio), poi "Crea partita" in basso a destra. Chi crea la partita (il
rosso) manda all'altro il codice che compare (~130-250 caratteri, §9.202); l'altro va in
"Multigiocatore", "Partecipa", lo incolla ("Entra", il blu) e rimanda il suo
codice di risposta, che il primo incolla ("Collega"). Se il collegamento
non riesce la sala d'attesa dice la causa che si legge nei codici (rete che
blocca UDP, NAT simmetrico, IPv4/IPv6, stessa rete, codici scambiati troppo
tardi) e apre la guida "Problemi di connessione" (§9.158). La connessione è diretta fra i
due browser (WebRTC, con un server STUN pubblico per attraversare i router;
senza un server TURN alcune reti non si collegano); i due giochi si
scambiano solo i comandi (lockstep) e confrontano ogni 5 secondi
un'impronta della partita. In partita Invio apre la chat con l'altro
giocatore.

## Il trailer

```bash
export PLAYWRIGHT_MODULE=...                 # come le prove nel browser, se Playwright non e' nel progetto
node tools/32_trailer.mjs prova lago,palude     # un foglio di fotogrammi per scena
node tools/32_trailer.mjs controlla lago        # chi compare dal nulla, chi si accavalla
node tools/32_trailer.mjs gira tutte            # le riprese (~10 minuti)
python3 tools/trailer/musica.py 1 <brano> build/trailer/musica.wav   # il brano (non versionato) tagliato per il montaggio 1, 2, 3 o 4
node tools/32_trailer.mjs monta build/trailer/musica.wav   # trailer.mp4: un minuto, 1920x1080, 60 fps fissi (senza musica se non c'e')
node tools/32_trailer.mjs monta build/trailer/musica2.wav 2  # il montaggio 2 (o 3, o 4), per un altro brano: trailer_2.mp4
node tools/32_trailer.mjs mixa build/trailer/musica.wav    # rifa' solo l'audio: musica e suoni del gioco (pochi secondi)
python3 tools/32_ritmo.py <brano>               # di un brano nuovo: tempo, battiti e colpi forti (numpy)
```

Il gioco vero, ripreso un passo per fotogramma (§9.379), con gli stacchi a tempo di musica (§9.380) e i
suoni del gioco al loro fotogramma (§9.381, volumi in `tools/trailer/suoni.mjs`): serve il gioco
costruito e ffmpeg, il server lo apre da solo. I montaggi sono quattro, uno per brano (§9.382, §9.384). Scene, ordine e tempi in `tools/trailer/scene.mjs`; i video vanno in `build/trailer/`, non versionata.

### Il trailer delle funzioni

```bash
node tools/32_trailer.mjs gira fuji,ponte4,incendio,battaglia_p,finale_p   # l'apertura e il finale, dal primo trailer
node tools/33_trailer_funzioni.mjs prova editor,duo   # un foglio di fotogrammi per scena
node tools/33_trailer_funzioni.mjs gira tutte         # le riprese (~12 minuti)
node tools/33_trailer_funzioni.mjs monta              # build/trailer_funzioni/funzioni_it.mp4: un minuto e mezzo
```

Campagna, schermaglia, multiplayer ed editor come li vede chi gioca (§9.391): nebbia di guerra, interfaccia e un
mouse vero che clicca, un cartello prima di ogni modalità, la musica del menu. `LINGUA=en` rifà tutto in inglese.
Scene in `tools/trailer_funzioni/scene.mjs`, il mouse in `vivo.js`, la musica in `musica.py`.

## Provare

```bash
cd game && npm test                                  # test unitari (node --test)
python3 -m http.server 8123 --directory game         # in un altro terminale
node game/test/browser/soak.mjs http://localhost:8123 3000   # Chromium: 3000 passi per room
node game/test/browser/saves.mjs http://localhost:8123 4000  # salva, ricarica, stato identico
node game/test/browser/plants.mjs                       # erba, grano, fiori e schiuma non si salvano filo per filo: ricaricati, sono gli stessi (§9.399)
node game/test/browser/melee.mjs match                  # mischia: il colpo cominciato arriva fino in fondo
node game/test/browser/monastery.mjs                    # livello 3: riparare e incendiare il monastero, arieti e mura
node game/test/browser/rally.mjs                        # unita' appena prodotte verso la bandiera di raccolta
node game/test/browser/fireorder.mjs                    # gruppo misto che incendia un edificio (alleati e nemici)
node game/test/browser/rams.mjs                         # piu' arieti contro lo stesso edificio, senza sovrapporsi
node game/test/browser/catapults.mjs                    # catapulte che tirano o si fermano senza stare una sopra l'altra
node game/test/browser/enemygarrison.mjs                # presidio nemico in torri e fortezze; nemici nella nebbia
node game/test/browser/cinta.mjs                        # mura nuove inclinate (§9.337): linea, cantieri, porta che si apre (§9.345: in anticipo per il cavaliere), torretta a meta' tratto, presidio (§9.348: con la bandiera, anche nella torretta nemica), salvataggio
node game/test/browser/fillet.mjs                       # mura nuove (§9.354): il fillet che chiude il giro (fuso o tratto in piu'), i tratti da una torretta in tutte le direzioni
node game/test/browser/enemycinta.mjs                   # la CPU con le mura nuove (§9.355): cinta della schermaglia, ricostruzione, riparazione, vittoria senza contare le mura
node game/test/browser/cpusiege.mjs                     # le macchine d'assedio della CPU nella schermaglia (§9.376): giocatore chiuso, breccia, centro; il ricambio (§9.378); i ponti di Padus (§9.377); l'ondata con le mura gia' sulla mappa; statue solo estetiche
node game/test/browser/palizzata.mjs                    # la palizzata di legno (§9.356): pali a moduli e giunti, linea tirata, capo, fillet, fuoco, nemica, tasti H e P (§9.357), la porta di legno (§9.360), editor
node game/test/browser/hintgap.mjs                      # suggerimenti del tutorial a 20 px dalle finestre dell'interfaccia
node game/test/browser/hover.mjs                        # pulsanti col puntatore evidenziati anche sotto i pannelli di vetro
node game/test/browser/editor.mjs                       # editor di mappe: vista, modelli, Inserisci, Sposta, stili, simmetria, salva e apri (file collegati), pennello, copertina, polilinea, Prova mappa, schieramenti, mura, gomma
node game/test/browser/skcustom.mjs                     # le mappe dell'editor nella schermaglia: elenco, copertina o disegno, CPU fissata, partita, salvataggio, Ricomincia, file
node game/test/browser/edwater.mjs                      # l'acqua dell'editor (§9.375): pennello, gomma, lago ad anello, ponte della strada, annulla, simmetria, salva e rileggi
node game/test/browser/edstyles.mjs                     # le mappe dell'editor nella partita: stili di case e alberi, municipi in piu', la sconfitta con l'ultimo, la nebbia
node game/test/browser/nocentro.mjs                     # una mappa dell'editor senza centri citta' (le bandierine solo per la vista) e di misure qualsiasi
node game/test/browser/pausevol.mjs                     # il menu di pausa: i cursori del volume di musica ed effetti, il contatore FPS fra le opzioni grafiche
node game/test/browser/startgate.mjs                    # a fine caricamento il livello (e il menu, §9.292) aspetta un clic o un tasto, che non arriva al gioco; le prove no (§9.291); la musica del menu parte senza percussioni
node game/test/browser/fullscreen.mjs                   # lo schermo intero chiesto dal menu resta passando a un livello e tornando: le room cambiano nell'iframe della cornice (§9.307)
node game/test/browser/phone.mjs                        # sui telefoni (iPhone, Android "Mobile") l'avviso al posto del gioco, nella lingua giusta, col logo animato e il font Cinzel, con "Prova comunque" (ricordato); tablet e computer come sempre; ?phone=1 / ?phone=0 (§9.320)
node game/test/browser/netmap.mjs                       # la partita online su una mappa dell'editor (WebRTC vero): chi entra la riceve, la tiene, la seconda volta no
node game/test/browser/alarms.mjs                       # allarmi d'attacco sulla minimappa: per zona, anelli, J, suggerimento
node game/test/browser/minimap.mjs                      # clic sulla minimappa: sposta la view, ordini col destro, riquadro della view
node game/test/browser/zoom.mjs                         # zoom morbido con rotella, touchpad e X/Z, punto sotto il puntatore fermo
node game/test/browser/ambience.mjs                     # nuvole, alba e tramonto rosa, pioggia, camini, crolli, polvere
node game/test/browser/sand.mjs                         # la spiaggia: orme, zoccoli e solchi sulla sabbia, le onde a riva e il loro suono (§9.388)
node game/test/browser/rivers.mjs                       # fiumi, strade e ponti a linee: acqua, ostacolo, pioggia, ponte
node game/test/browser/damage.mjs                       # stadi di danno di edifici nemici di pietra, mura e porte
node game/test/browser/crumble.mjs                      # crollo di edifici e mura distrutti: discesa, rovina che compare
node game/test/browser/colosseo.mjs                    # Colosseo: posti attorno all'ellisse, stadi, limite e grido, salvataggio (§9.369)
node game/test/browser/trophies.mjs                    # trofei: vittoria, cucchiaio, incendi, trucchi, salvataggio, avvisi, pagina del menu (§9.371; a parti: schermaglia livelli trucchi menu)
node game/test/browser/pareggio.mjs                    # schermaglia a punteggio finita pari: "PAREGGIO" contro la CPU e a due (§9.374)
node game/test/browser/attackorder.mjs                  # gruppo misto mandato ad attaccare: tutti arrivano a colpire
node game/test/browser/spin.mjs                         # nessuno gira su se stesso: nemici lontani, ondate, bosco, oltre il fiume
node game/test/browser/burn.mjs                         # edifici di legno: fiamme visibili e frecce incendiarie
node game/test/browser/bridge.mjs                       # livello 4: i civili riparano il ponte, i soldati lo attraversano
node game/test/browser/enemybuildings.mjs               # edifici nemici nuovi: frecce, cura, fuoco, rovine
node game/test/browser/economy.mjs                     # economia nemica: raccolta, depositi, lavoratori, fuga
node game/test/browser/enemyarmy.mjs                   # economia nemica: soldati pagati, attacco, riparazioni, ricostruzione
node game/test/browser/enemydepots.mjs                 # economia nemica: magazzini e mulini nuovi dove mancano
node game/test/browser/enemydefense.mjs                # economia nemica: difesa della base e ondate d'attacco
node game/test/browser/modbridge.mjs                   # ponte modulare (tre stili, sei angoli): rampe e moduli quanti ne servono, si passa sopra (§9.245, §9.250, §9.252, §9.253)
node game/test/browser/editorbridge.mjs                # editor: il ponte dove una strada passa un fiume (sentiero: legno, strada: pietra); lo stile del ponte scelto (§9.255)
node game/test/browser/edbridgemove.mjs               # editor: l'anteprima del ponte inserito (ogni pezzo col suo sprite) e trascinato (intero; sul fiume rifatto di traverso) (§9.258)
node game/test/browser/edgarrison.mjs                  # editor: arcieri di partenza in torri e fortezze (Inserisci, Sposta, partita) (§9.243)
node game/test/browser/edfillet.mjs                    # editor: il fillet di mura e palizzate (angolo, doppio clic, annulla, simmetria, giro) (§9.366)
node game/test/browser/enemyfields.mjs                 # CPU: niente edifici sui fiumi, campi seminati da un lavoratore, campi bruciati senza crollo (§9.237)
node game/test/browser/lvl04.mjs                       # livello 4: ponte, ondate dalla base nord, base sud, vittoria
node game/test/browser/lvl07.mjs                       # livello 7: nebbia, pattuglie, lavoratori, macchine, notte, porta, cavalieri, vittoria e sconfitte (§9.178)
node game/test/browser/lvl08.mjs                       # livello 8: la mappa dell'autore fatta con l'editor (§9.259) e le razzie: bottino, guardie, rinforzi, fuga dei lavoratori, base, oro, vittoria e sconfitta (§9.260)
node game/test/browser/hunter.mjs                      # livello 7: i nemici visti con la vista allargata dell'arciere, l'arciere che insegue e tira al bersaglio scelto (§9.209)
node game/test/browser/pvp.mjs sk_padus 5 1500         # partita a due in una pagina: le due parti, stesse impronte
node game/test/browser/netfake.mjs sk_padus 7 2400     # partita a due in rete, canale finto con ritardo e disordine (§9.156)
node game/test/browser/rtc.mjs sk_padus 950            # partita a due con WebRTC vero fra due pagine, dal menu (§9.156)
node game/test/browser/rtcfail.mjs                      # collegamento che non riesce: la causa, la guida "Problemi di connessione" (§9.158)
node game/test/browser/truce.mjs sk_padus 5            # la tregua nella partita a due: nessuno attacca, poi si combatte (§9.156)
python3 tools/10_zip.py                              # zip per i portali -> build/
node game/test/browser/portal.mjs build/535-collapse-web.zip   # lo zip in un iframe, in una sottocartella
```

La CI (`.github/workflows/build.yml`) fa tutto questo a ogni push, dagli
zip del progetto: pipeline, test, bundle, zip e le tre prove nel browser.
Lo zip resta come artefatto della run; da `main` il gioco si pubblica su
GitHub Pages: https://andlll.github.io/535collapse/ (serve una volta
Settings → Pages → Source: "GitHub Actions").

`soak.mjs` usa Playwright; se il modulo non è nel progetto, la variabile
`PLAYWRIGHT_MODULE` dice dove trovarlo. Nella pagina, `window.__game`
espone mondo, griglia, globali e `advance(n)` per far avanzare la
simulazione senza disegnare; con `?nostart=1` il mondo resta fermo finché
non lo si avanza.
