import { deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { bmp, type Picture, readPng, rgbOf, SIDE_ART, sidePanel } from "./installer-art";

/** Un PNG écrit à la main : chaque ligne par le filtre demandé, pour jouer les cinq. */
function png(picture: Picture, filters: number[]): Uint8Array {
  const { width, height, rgba } = picture;
  const row = width * 4;
  const raw = new Uint8Array((row + 1) * height);
  const at = (x: number, y: number) => (x < 0 || y < 0 ? 0 : rgba[y * row + x]!);
  for (let y = 0; y < height; y++) {
    const filter = filters[y % filters.length]!;
    raw[y * (row + 1)] = filter;
    for (let x = 0; x < row; x++) {
      const left = at(x - 4, y);
      const up = at(x, y - 1);
      const corner = at(x - 4, y - 1);
      const p = left + up - corner;
      const paeth = Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - corner) ? left : Math.abs(p - up) <= Math.abs(p - corner) ? up : corner;
      const guess = [0, left, up, (left + up) >> 1, paeth][filter]!;
      raw[y * (row + 1) + 1 + x] = (at(x, y) - guess) & 255;
    }
  }
  const chunk = (kind: string, body: Uint8Array) => {
    const out = new Uint8Array(12 + body.length);
    new DataView(out.buffer).setUint32(0, body.length);
    out.set([...kind].map((letter) => letter.charCodeAt(0)), 4);
    out.set(body, 8);
    return out;
  };
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const packed = deflateSync(raw);
  // L'image en deux morceaux, comme un outil l'écrit parfois.
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", packed.subarray(0, 5)), chunk("IDAT", packed.subarray(5)), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const sample = (width: number, height: number): Picture => ({ width, height, rgba: Uint8Array.from({ length: width * height * 4 }, (_, i) => (i * 37 + (i >> 3) * 11) & 255) });

describe("l'image de l'installateur de Windows", () => {
  it("lit un PNG écrit par chacun des cinq filtres", () => {
    const picture = sample(7, 10);
    const read = readPng(png(picture, [0, 1, 2, 3, 4]), inflateSync);
    expect([read.width, read.height]).toEqual([7, 10]);
    expect([...read.rgba]).toEqual([...picture.rgba]);
  });

  it("refuse ce qu'elle ne sait pas lire, plutôt que de deviner une image", () => {
    expect(() => readPng(Uint8Array.from([1, 2, 3]), inflateSync)).toThrow("PNG");
    const palette = png(sample(2, 2), [0]);
    // Le genre de couleur, dans l'en-tête : une palette au lieu de quatre couches.
    palette[8 + 8 + 9] = 3;
    expect(() => readPng(palette, inflateSync)).toThrow("genre");
    const cut = png(sample(4, 4), [0]);
    expect(() => readPng(cut, (data) => inflateSync(data).subarray(0, 10))).toThrow("tronqué");
  });

  it("pose le logo sur la couleur de l'appli, centré, en respectant ses coins transparents", () => {
    // Un logo de quatre points : opaque et blanc, sauf son premier point, transparent, et son deuxième, à moitié.
    const logo: Picture = { width: 2, height: 2, rgba: Uint8Array.from([255, 255, 255, 0, 255, 255, 255, 128, 255, 255, 255, 255, 255, 255, 255, 255]) };
    const accent = rgbOf("#125680");
    const panel = sidePanel(logo, accent, { width: 6, height: 5, top: 1 });
    const pixel = (x: number, y: number) => [...panel.rgba.subarray((y * 6 + x) * 4, (y * 6 + x) * 4 + 4)];
    // En haut, la couleur telle quelle ; en bas, ses trois quarts.
    expect(pixel(0, 0)).toEqual([0x12, 0x56, 0x80, 255]);
    expect(pixel(5, 4)).toEqual([Math.round(0x12 * 0.75), Math.round(0x56 * 0.75), Math.round(0x80 * 0.75), 255]);
    // Le logo, de la colonne 2 à la colonne 3, à partir de la ligne 1.
    expect(pixel(2, 1)).toEqual(pixel(1, 1));
    expect(pixel(3, 1)[0]).toBeGreaterThan(pixel(1, 1)[0]!);
    expect(pixel(3, 1)[0]).toBeLessThan(255);
    expect(pixel(2, 2)).toEqual([255, 255, 255, 255]);
    expect(pixel(3, 2)).toEqual([255, 255, 255, 255]);
    // Le panneau de la fabrication : le double de ce que NSIS attend, le logo dedans.
    expect([SIDE_ART.width, SIDE_ART.height]).toEqual([164 * 2, 314 * 2]);
    expect(SIDE_ART.logo).toBeLessThan(SIDE_ART.width);
    expect(SIDE_ART.top + SIDE_ART.logo).toBeLessThan(SIDE_ART.height / 2);
  });

  it("écrit un BMP de 24 bits que NSIS sait lire : lignes de bas en haut, complétées à quatre octets", () => {
    const picture: Picture = { width: 3, height: 2, rgba: Uint8Array.from([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255, 13, 14, 15, 255, 16, 17, 18, 255]) };
    const file = bmp(picture);
    const view = new DataView(file.buffer);
    expect(String.fromCharCode(file[0]!, file[1]!)).toBe("BM");
    expect(view.getUint32(2, true)).toBe(file.length);
    expect(file.length).toBe(54 + 12 * 2);
    expect([view.getUint32(10, true), view.getUint32(14, true), view.getInt32(18, true), view.getInt32(22, true), view.getUint16(26, true), view.getUint16(28, true), view.getUint32(30, true)]).toEqual([54, 40, 3, 2, 1, 24, 0]);
    // La première ligne du fichier est la dernière de l'image, en bleu, vert, rouge.
    expect([...file.subarray(54, 54 + 12)]).toEqual([12, 11, 10, 15, 14, 13, 18, 17, 16, 0, 0, 0]);
    expect([...file.subarray(66, 66 + 12)]).toEqual([3, 2, 1, 6, 5, 4, 9, 8, 7, 0, 0, 0]);
  });

  it("lit une couleur écrite en six chiffres, et rien d'autre", () => {
    expect(rgbOf("#125680")).toEqual([18, 86, 128]);
    expect(() => rgbOf("#fff")).toThrow("illisible");
  });
});
