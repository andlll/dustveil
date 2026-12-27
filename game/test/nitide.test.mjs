// [§9.319] Le icone nitide: le immagini a 256 px dell'autore (nuovi/nitide,
// e i disegni gia' grandi di nuovi/sprites) nel gruppo di atlas "nitide",
// con le mipmap; ogni sprite resta della stessa misura logica (width,
// height, origin) e il disegno ha lo stesso centro; nell'atlas almeno 2,2 x
// la scala massima a cui il gioco lo disegna (nitido anche a 200%), se
// l'immagine li ha; il renderer le carica con le mipmap e lo shader sceglie
// il livello dalle derivate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const NUOVI = JSON.parse(readFileSync(new URL("../../nuovi/nuovi.json", import.meta.url), "utf8"));
const SPEC = Object.entries(NUOVI.nitide).filter(([k]) => k !== "nota");
const ATLAS = new URL("../assets/atlas.json", import.meta.url);

test("§9.319: l'elenco delle icone nitide e i loro file", () => {
  assert.equal(SPEC.length, 75); // (§9.371: ico_trofeo; §9.344: la porta dello strumento Mura; §9.346: muro e palizzata dell'editor, ico_mura e ico_palizzata; §9.365: ico_ed_arciere)
  for (const [name, d] of SPEC) {
    assert.ok(name.startsWith("ico"), name);
    assert.ok(d.scala > 0.5 && d.scala <= 1.3, name);
    const file = new URL(`../../nuovi/${d.da || "nitide/" + name}.png`, import.meta.url);
    assert.ok(existsSync(file), name);
  }
});

test("§9.319: nell'atlas, stessa misura logica, piu' pixel, con le mipmap", { skip: !existsSync(ATLAS) && "atlas non costruito" }, () => {
  const A = JSON.parse(readFileSync(ATLAS, "utf8"));
  assert.ok(A.groups.nitide && A.groups.nitide.mipmap && A.groups.nitide.tier === "core");
  assert.ok(!A.groups.gui.mipmap);
  for (const [name, d] of SPEC) {
    const s = A.sprites[name];
    assert.equal(s.group, "nitide", name);
    assert.equal(s.frames.length, 1, name);
    const [tx, ty, tw, th] = s.frames[0].trim, [, , rw, rh] = s.frames[0].rect;
    // dentro la tela dello sprite (a meno di un pixel e mezzo)
    assert.ok(tx > -1.5 && ty > -1.5 && tx + tw < s.width + 1.5 && ty + th < s.height + 1.5, name);
    const dens = Math.max(rw / tw, rh / th);
    assert.ok(dens >= 1.15, `${name}: ${dens}`); // mai meno di prima (almeno 1,19 dove l'immagine e' piccola)
    assert.ok(dens >= Math.min(2.2 * d.scala, 1.5) - 0.05, `${name}: ${dens}`); // (dove l'immagine li ha: 1,5 almeno per le grandi)
  }
});

test("§9.319: il renderer: mipmap a richiesta, il livello dalle derivate", () => {
  const gl = readFileSync(new URL("../src/gl.js", import.meta.url), "utf8");
  const assets = readFileSync(new URL("../src/assets.js", import.meta.url), "utf8");
  assert.match(gl, /generateMipmap/);
  assert.match(gl, /LINEAR_MIPMAP_LINEAR/);
  assert.match(gl, /dFdx\(vUv\)/);
  assert.match(assets, /groups\[g\]\.mipmap/);
});
