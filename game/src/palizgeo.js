// [STUDIO.md §9.356] Geometria della palizzata, misurata sui disegni
// dell'autore da tools/30_palizzata.py (non modificare a mano: si rifa'
// col tool). Un modulo di N pali a passo S (px a terra); per ogni
// direzione, nella tela dello sprite: p0 il centro della base del palo 0
// (il piu' in basso, l'estremo A), step lo spostamento sullo schermo da un
// palo al successivo, apex l'altezza di ogni punta sopra il centro della
// base, R il mezzo spessore della colonna di un palo sullo schermo.
export const PALIZ_GEO = {
  N: 16, S: 12.1, R: 5.5, RG: 5.0,
  dirs: {
    m30: {"p0": [140.75, 172.11], "step": [-8.594, -4.918], "theta": -44.75, "apex": [87.1, 93.2, 87.3, 93.4, 89.4, 90.5, 93.6, 89.7, 88.8, 91.9, 92.9, 91.0, 89.1, 93.2, 89.3, 93.3], "size": [182, 181]},
    m65: {"p0": [59.75, 199.11], "step": [-3.154, -6.744], "theta": -74.89, "apex": [86.1, 86.4, 88.6, 88.9, 86.1, 86.4, 87.6, 86.9, 85.2, 88.4, 86.7, 88.9, 89.2, 87.4, 87.7, 89.9], "size": [101, 208]},
    m8: {"p0": [187.75, 125.11], "step": [-11.676, -1.832], "theta": -15.21, "apex": [89.1, 87.3, 90.4, 91.6, 91.8, 90.0, 89.1, 87.3, 91.5, 88.6, 87.8, 90.0, 91.1, 88.3, 89.5, 87.6], "size": [230, 135]},
    p30: {"p0": [11.75, 172.11], "step": [8.514, -4.964], "theta": 45.28, "apex": [91.1, 92.1, 91.2, 88.2, 91.3, 89.3, 92.3, 78.4, 92.4, 78.4, 90.5, 88.5, 87.5, 76.6, 89.6, 85.7], "size": [183, 181]},
    p65: {"p0": [11.75, 198.11], "step": [3.162, -6.743], "theta": 74.85, "apex": [90.1, 90.4, 82.6, 80.9, 81.1, 85.4, 84.7, 87.9, 83.2, 82.4, 80.7, 85.9, 86.2, 89.5, 88.7, 89.0], "size": [101, 208]},
    p8: {"p0": [11.75, 123.11], "step": [11.697, -1.787], "theta": 14.83, "apex": [86.1, 90.3, 89.5, 86.8, 89.0, 91.2, 86.4, 88.6, 90.8, 91.0, 88.2, 89.5, 87.7, 90.9, 88.1, 87.3], "size": [229, 133]},
  },
};
