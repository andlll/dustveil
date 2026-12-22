// [STUDIO.md §9.337] Geometria delle mura nuove, misurata sui disegni
// dell'autore da tools/28_mura.py (non modificare a mano: si rifa' col
// tool). Coordinate in px della tela di ogni sprite (origine in alto a
// sinistra): cl, cr gli estremi del piede davanti; ref il punto dell'asse
// sulla testata vera (in salita la destra, in discesa la sinistra), refl e
// refr quelli delle due testate della porta; theta l'angolo a terra.
// T, HALF in px a terra; K il rapporto y schermo / y terra.
export const CINTA_GEO = {
  K: 0.5773502691896258,
  T: 53.0,
  HALF: 39.25,
  H_WALL: 82,
  torre: {"sprite": "cinta_torre", "size": [168, 199], "tc": [60.4, 164.5]},
  muri: {
    m30_est: {"size": [562, 404], "cl": [4.0, 118.2], "cr": [495.0, 403.4], "theta": -45.17, "ref": [22.8, 107.4], "testa": false, "removed": 0},
    m30_int: {"size": [566, 399], "cl": [2.0, 112.9], "cr": [495.0, 397.7], "theta": -45.01, "ref": [20.7, 102.1], "testa": false, "removed": 0},
    m65_est: {"size": [264, 484], "cl": [2.0, 94.4], "cr": [176.0, 476.5], "theta": -75.27, "ref": [27.6, 90.5], "testa": true, "removed": 57},
    m65_int: {"size": [269, 486], "cl": [17.0, 128.5], "cr": [180.0, 480.6], "theta": -75.04, "ref": [42.6, 124.6], "testa": true, "removed": 2151},
    m8_est: {"size": [728, 231], "cl": [14.0, 123.6], "cr": [684.0, 228.2], "theta": -15.14, "ref": [20.9, 108.8], "testa": true, "removed": 384},
    m8_int: {"size": [723, 228], "cl": [3.0, 121.8], "cr": [676.0, 225.8], "theta": -14.98, "ref": [9.8, 107.0], "testa": true, "removed": 599},
    p30_est: {"size": [598, 392], "cl": [69.0, 386.2], "cr": [564.0, 100.9], "theta": 44.95, "ref": [545.3, 90.1], "testa": false, "removed": 0},
    p30_int: {"size": [563, 399], "cl": [41.0, 396.5], "cr": [532.0, 114.1], "theta": 44.89, "ref": [513.3, 103.2], "testa": false, "removed": 0},
    p65_est: {"size": [269, 484], "cl": [55.0, 481.2], "cr": [236.0, 93.8], "theta": 74.91, "ref": [210.4, 89.8], "testa": true, "removed": 67},
    p65_int: {"size": [266, 487], "cl": [54.0, 484.6], "cr": [230.0, 106.7], "theta": 74.95, "ref": [204.4, 102.7], "testa": true, "removed": 576},
    p8_est: {"size": [724, 218], "cl": [18.0, 209.1], "cr": [689.0, 106.0], "theta": 14.9, "ref": [682.2, 91.3], "testa": true, "removed": 349},
    p8_int: {"size": [718, 227], "cl": [13.0, 224.6], "cr": [689.0, 120.9], "theta": 14.88, "ref": [682.2, 106.1], "testa": true, "removed": 571},
  },
  porte: {
    m30_est: {"size": [273, 315], "cl": [4.0, 213.8], "cr": [176.0, 313.7], "refl": [22.8, 203.1], "refr": [194.8, 303.0], "len": 244.0},
    m30_int: {"size": [276, 336], "cl": [2.0, 230.6], "cr": [179.0, 332.9], "refl": [20.7, 219.8], "refr": [197.7, 322.1], "len": 250.4},
    m65_est: {"size": [177, 340], "cl": [2.0, 201.3], "cr": [66.0, 341.8], "refl": [27.6, 197.4], "refr": [91.6, 337.9], "len": 251.7},
    m65_int: {"size": [189, 354], "cl": [4.0, 214.3], "cr": [68.0, 352.6], "refl": [29.6, 210.4], "refr": [93.6, 348.6], "len": 247.8},
    m8_est: {"size": [311, 270], "cl": [3.0, 230.6], "cr": [239.0, 267.5], "refl": [9.9, 215.9], "refr": [245.9, 252.7], "len": 244.5},
    m8_int: {"size": [317, 289], "cl": [1.0, 247.4], "cr": [239.0, 284.2], "refl": [7.8, 232.6], "refr": [245.8, 269.4], "len": 246.4},
    p30_est: {"size": [275, 327], "cl": [40.0, 325.2], "cr": [213.0, 225.5], "refl": [21.3, 314.4], "refr": [194.3, 214.7], "len": 244.4},
    p30_int: {"size": [272, 324], "cl": [35.0, 322.0], "cr": [212.0, 220.2], "refl": [16.3, 311.2], "refr": [193.3, 209.4], "len": 249.8},
    p65_est: {"size": [190, 351], "cl": [54.0, 348.6], "cr": [120.0, 207.3], "refl": [28.4, 344.6], "refr": [94.4, 203.3], "len": 253.4},
    p65_int: {"size": [177, 342], "cl": [53.0, 341.9], "cr": [119.0, 200.2], "refl": [27.4, 337.9], "refr": [93.4, 196.2], "len": 254.2},
    p8_est: {"size": [315, 281], "cl": [16.0, 278.7], "cr": [252.0, 242.5], "refl": [9.2, 263.9], "refr": [245.2, 227.7], "len": 244.2},
    p8_int: {"size": [311, 280], "cl": [14.0, 276.1], "cr": [251.0, 239.7], "refl": [7.2, 261.3], "refr": [244.2, 225.0], "len": 245.2},
  },
};
