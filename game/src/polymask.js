// [STUDIO.md §9.337] Maschere fatte al volo da poligoni (le mura nuove,
// cinta.js): il nome della maschera e' la sua forma, "~p:" seguito dai
// poligoni separati da ";", ognuno coi vertici "x,y,x,y,..." in px interi
// dall'origine dell'istanza. Cosi' la maschera di un'istanza si rifa' dal
// solo nome (mask_index), anche dopo un caricamento, e due browser della
// stessa partita la rifanno uguale (solo somme e confronti fra interi e
// frazioni esatte).
//
// La maschera ha la forma di quelle di tools/06_masks.py (kind 0, precisa):
// per ogni riga gli intervalli pieni [x0, x1) in px della maschera; un pixel
// e' pieno se il suo centro sta dentro un poligono.

export const POLY_PREFIX = "~p:";

export function polyMaskName(polys) {
  return POLY_PREFIX + polys.map((p) => p.map(([x, y]) => Math.round(x) + "," + Math.round(y)).join(",")).join(";");
}

export function parsePolyMask(name) {
  return name.slice(POLY_PREFIX.length).split(";").map((s) => {
    const v = s.split(",").map(Number), out = [];
    for (let k = 0; k + 1 < v.length; k += 2) out.push([v[k], v[k + 1]]);
    return out;
  });
}

// le x dove la riga (y del centro dei pixel) taglia il bordo del poligono
function crossings(poly, yc, out) {
  for (let k = 0, n = poly.length; k < n; k++) {
    const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % n];
    if ((y0 <= yc) === (y1 <= yc)) continue;
    out.push(x0 + (yc - y0) * (x1 - x0) / (y1 - y0));
  }
}

export function polyMask(name) {
  const polys = parsePolyMask(name).filter((p) => p.length >= 3);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (!polys.length) return { kind: 0, bbox: [0, 0, 0, 0], origin: [0, 0], frames: [[]], sepmasks: false };
  const W = x1 - x0, H = y1 - y0, rows = [];
  for (let r = 0; r < H; r++) {
    const yc = y0 + r + 0.5, spans = [];
    for (const p of polys) {
      const xs = [];
      crossings(p, yc, xs);
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.ceil(xs[k] - 0.5) - x0, b = Math.floor(xs[k + 1] - 0.5) + 1 - x0;
        if (a < b) spans.push([a, b]);
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    const row = [];
    for (const [a, b] of spans) {
      if (row.length && a <= row[row.length - 1]) row[row.length - 1] = Math.max(row[row.length - 1], b);
      else row.push(a, b);
    }
    rows.push(row);
  }
  return { kind: 0, bbox: [0, 0, Math.max(0, W - 1), Math.max(0, H - 1)], origin: [-x0, -y0], frames: [rows], sepmasks: false,
           size: [W, H] };
}
