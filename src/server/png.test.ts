import { crc32, deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { encodePng, opaquePng } from "./png.ts";

/** Un PNG écrit à la main, pour les formes que `encodePng` ne fabrique pas : type de couleur, profondeur, filtre de chaque ligne, palette. */
function png(o: { width: number; height: number; color: number; depth?: number; interlace?: number; rows: number[][]; filters?: number[]; palette?: number[]; alphas?: number[]; filtered?: boolean }): Buffer {
  const part = (type: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "latin1");
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, sum]);
  };
  const depth = o.depth ?? 8;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(o.width, 0);
  header.writeUInt32BE(o.height, 4);
  header[8] = depth;
  header[9] = o.color;
  header[12] = o.interlace ?? 0;
  const bpp = Math.max(1, ((o.color === 6 ? 4 : o.color === 4 ? 2 : o.color === 2 ? 3 : 1) * depth) >> 3);
  // Chaque ligne est écrite avec le filtre demandé, comme le ferait un logiciel d'image — ou reprise telle quelle,
  // octet de filtre compris, quand l'essai l'a calculée à la main (`filtered`).
  const lines = o.rows.map((row, y) => {
    if (o.filtered) return row;
    const filter = o.filters?.[y] ?? 0;
    const up = y > 0 ? o.rows[y - 1] : row.map(() => 0);
    const out = row.map((v, x) => {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = up[x];
      const c = x >= bpp ? up[x - bpp] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const predicted = [0, a, b, (a + b) >> 1, paeth][filter];
      return (v - predicted) & 0xff;
    });
    return [filter, ...out];
  });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    part("IHDR", header),
    ...(o.palette ? [part("PLTE", Buffer.from(o.palette))] : []),
    ...(o.alphas ? [part("tRNS", Buffer.from(o.alphas))] : []),
    part("IDAT", deflateSync(Buffer.from(lines.flat()))),
    part("IEND", Buffer.alloc(0)),
  ]);
}

/** Les points d'un PNG en couleurs sans transparence, tel que `opaquePng` l'écrit. */
function pixels(file: Buffer | null): { width: number; height: number; depth: number; color: number; rgb: number[] } {
  if (!file) throw new Error("image rendue telle quelle");
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const data: Buffer[] = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString("latin1", at + 4, at + 8) === "IDAT") data.push(file.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const rgb: number[] = [];
  for (let y = 0; y < height; y++) {
    // Chaque ligne écrite porte le filtre 0 : les points tels quels.
    expect(raw[y * (width * 3 + 1)]).toBe(0);
    rgb.push(...raw.subarray(y * (width * 3 + 1) + 1, (y + 1) * (width * 3 + 1)));
  }
  return { width, height, depth: file[24], color: file[25], rgb };
}

/*
 * Image de référence : 24 points sur 16, écrite par l'encodeur d'images de macOS (sips) le 30/11/2026, à partir des
 * points que `reference()` refait ci-dessous. Un autre programme que Pécule a donc choisi ses filtres, ligne à ligne
 * (« 1444444442422444 » : surtout le quatrième, celui de Paeth) et ajouté ses propres morceaux (profil de couleur,
 * note de prise de vue) : si le décodeur se trompe dans un filtre, il ne peut pas se tromper pareil en sens inverse.
 */
const REFERENCE =
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAMJL+VAAAAAXNSR0IArs4c6QAAAERlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6" +
  "ABAAMAAAABAAEAAKACAAQAAAABAAAAGKADAAQAAAABAAAAEAAAAADSRT5sAAADLklEQVQ4EbWQ/2vUdRzHn6/PvT+f+9znc3efz+fuNhu7TAs8" +
  "G/M7Q6601jZIw1UzliisfTH2g1pD1pAKVmgIiU1FcfbNQa6FMPtCJoPVxrXMIFaR4mqbZOSupFUS1Ix59+wuuv9ge8OTF+/XD8/H6/kU5J4Fgz" +
  "nlZ0EyVzsF1yByxv9LcjP/n7NdHpA3n3PjwqEFwJxdXDDOzf9aKQDmLUUeMG/15FPkAfNWTw4ghYrmLYX6Qe/A22qYR40JbPXX4pC1S37lRY6Z" +
  "f/GIM4EjxhBSrJVRcz+b7Y28xAocii3B+GyF7Az2MaEN82WnE+mMjeHAEun13uMIG3nWTGK3sx6arXt41ezEcueEzAT/QIPxHB+wfoLjrEaZdl" +
  "HajSvYVHyTo04S1yLl+MR9RSYND9tLdrAm1I/m2zYjYW6Tkfi9GArFOWT/CYlswZZIg5w0JqGuh3vlYXuaTxjnucwaQw9WoUXvkMWhJv6jX2WP" +
  "Oogmsxo+MyufS4JtRYqn9EG0Zx9Ehzct3VjJDbrN08ER7I0m8bSvVEadFnbaVYRWBu3JSB3b/O+iy383VlorJOw8hvut1dS8w6gOVyLuLZQy04" +
  "YWTfFayXq85utFm3FGlsZK8Wjob9YFatFa1Apd/1Diej3ucztJaxx92e9xVo2LVhJyURN5SWz3KCYjt/Or4BguFyXxvm+RrIo9At2Lc2f0HfjN" +
  "Z3BaDcib1l2od7/lrD+FsLoH5Vaf3LKPo82b5n7nS7wYfhwtwYR87MQQWpChWmQ3YZd1gxOqAd3Gs6g2npcvAvVcoF3ngLyAGWstdmd75OtAOS" +
  "WQ5mZ+ijXW75iRPXI+1swa9RYNcwOWmwuRyAzIDn8/KyMuq7QbmNSvQJVa6/BZaBA/Zj6Sb6LLOKUGuM9swgGtD1X6lKS0m7SjaR4zDuJcdg1c" +
  "KynF3hts1/dwqZ1EhZpCWkuImMc57aR5OfMLngp9gMOBtVKnP0S1OHqHbGMXG02H/b5y7PMUJNMq37nnWHzrEn/2Z7A31IixwEZ53WdxXfYCD3" +
  "grsHW2G3V6l2z3XeCxcDHL1G+oVKdwwkzJnVqQjjbIq7qFfwF4SFrGRuVc/gAAAABJRU5ErkJggg==";

/** Les points de l'image de référence, aplatis sur du blanc : des dégradés puis du bruit, un point sur cinq transparent. */
function reference(): number[] {
  const W = 24;
  const H = 16;
  let seed = 20261130;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) & 0xff;
  const out: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const noisy = y >= 8;
      // Le même ordre de tirage qu'à la fabrication : rouge, vert, bleu.
      const r = noisy ? rnd() : (x * 10) & 0xff;
      const g = noisy ? (x * 7 + y * 13 + (rnd() & 15)) & 0xff : (y * 16) & 0xff;
      const b = noisy ? rnd() : ((x + y) * 6) & 0xff;
      out.push(...((x + 2 * y) % 5 === 0 ? [255, 255, 255] : [r, g, b]));
    }
  }
  return out;
}

describe("image PNG à fond transparent", () => {
  it("est aplatie sur du blanc : un texte noir sur fond transparent reste noir sur blanc", async () => {
    // Deux points : du noir opaque, puis du noir tout à fait transparent (ce qu'un serveur de modèles verrait noir).
    const flat = await opaquePng(encodePng(2, 1, 4, Uint8Array.from([0, 0, 0, 255, 0, 0, 0, 0])));
    expect(pixels(flat)).toEqual({ width: 2, height: 1, depth: 8, color: 2, rgb: [0, 0, 0, 255, 255, 255] });
  });
  it("mêle une couleur à moitié transparente au blanc", async () => {
    const flat = await opaquePng(encodePng(1, 1, 4, Uint8Array.from([200, 0, 100, 128])));
    expect(pixels(flat).rgb).toEqual([227, 127, 177]);
  });
  it("lit une image écrite par un autre encodeur, avec ses filtres et ses morceaux à lui", async () => {
    const file = Buffer.from(REFERENCE, "base64");
    // Couleurs et transparence, 8 bits par couche : la forme la plus courante.
    expect([file[24], file[25]]).toEqual([8, 6]);
    const flat = pixels(await opaquePng(file));
    expect([flat.width, flat.height]).toEqual([24, 16]);
    expect(flat.rgb).toEqual(reference());
  });
  it("défait les cinq filtres de ligne", async () => {
    const rows = [
      [10, 20, 30, 255, 40, 50, 60, 0, 70, 80, 90, 255],
      [11, 21, 31, 255, 41, 51, 61, 255, 71, 81, 91, 255],
      [12, 22, 32, 255, 42, 52, 62, 255, 72, 82, 92, 255],
      [13, 23, 33, 255, 43, 53, 63, 255, 73, 83, 93, 255],
      [14, 24, 34, 255, 44, 54, 64, 255, 74, 84, 94, 255],
    ];
    const flat = await opaquePng(png({ width: 3, height: 5, color: 6, rows, filters: [0, 1, 2, 3, 4] }));
    const want = rows.flatMap((row, y) => [row[0], row[1], row[2], ...(y === 0 ? [255, 255, 255] : [row[4], row[5], row[6]]), row[8], row[9], row[10]]);
    expect(pixels(flat).rgb).toEqual(want);
  });
  it("défait le filtre « moyenne » sur des octets calculés à la main", async () => {
    // Deux lignes de deux points. La seconde est filtrée par la moyenne du voisin de gauche et du voisin du dessus,
    // arrondie par défaut : chaque octet écrit est l'octet voulu moins cette moyenne, modulo 256.
    //   point de gauche (pas de voisin de gauche) : 80 − ⌊100/2⌋ = 30 ; 90 − ⌊110/2⌋ = 35 ; 100 − ⌊120/2⌋ = 40 ; 255 − ⌊255/2⌋ = 128
    //   point de droite : 20 − ⌊(80+50)/2⌋ = −45 → 211 ; 200 − ⌊(90+60)/2⌋ = 125 ; 30 − ⌊(100+70)/2⌋ = −55 → 201 ; 0 − ⌊(255+255)/2⌋ = −255 → 1
    const rows = [
      [0, 100, 110, 120, 255, 50, 60, 70, 255],
      [3, 30, 35, 40, 128, 211, 125, 201, 1],
    ];
    const flat = await opaquePng(png({ width: 2, height: 2, color: 6, rows, filtered: true }));
    // Voulu : (100, 110, 120), (50, 60, 70), puis (80, 90, 100) et un point (20, 200, 30) tout à fait transparent.
    expect(pixels(flat).rgb).toEqual([100, 110, 120, 50, 60, 70, 80, 90, 100, 255, 255, 255]);
  });
  it("lit le gris avec transparence, et les couches de 16 bits par leur octet fort", async () => {
    const gray = await opaquePng(png({ width: 2, height: 1, color: 4, rows: [[30, 255, 30, 0]] }));
    expect(pixels(gray).rgb).toEqual([30, 30, 30, 255, 255, 255]);
    // 16 bits : rouge 0x1234, vert 0x5678, bleu 0x9abc, opaque ; puis un point transparent.
    const deep = await opaquePng(png({ width: 2, height: 1, color: 6, depth: 16, rows: [[0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xff, 0xff, 1, 2, 3, 4, 5, 6, 0, 0]], filters: [1] }));
    expect(pixels(deep)).toMatchObject({ depth: 8, rgb: [0x12, 0x56, 0x9a, 255, 255, 255] });
    const deepGray = await opaquePng(png({ width: 2, height: 1, color: 4, depth: 16, rows: [[0x40, 0x99, 0xff, 0xff, 0x40, 0x99, 0, 0]] }));
    expect(pixels(deepGray).rgb).toEqual([0x40, 0x40, 0x40, 255, 255, 255]);
  });
  it("lit la palette qui porte de la transparence, à 8, 4, 2 et 1 bits par point", async () => {
    // La première couleur est transparente, les autres n'ont pas de transparence déclarée (elles sont opaques).
    const palette = [5, 5, 5, 200, 100, 50, 0, 0, 0, 9, 8, 7];
    const eight = await opaquePng(png({ width: 2, height: 1, color: 3, rows: [[0, 1]], palette, alphas: [0] }));
    expect(pixels(eight).rgb).toEqual([255, 255, 255, 200, 100, 50]);
    // 4 bits : deux points par octet (1 puis 0, 3 puis 0) ; le dernier demi-octet de la ligne est du remplissage.
    const four = await opaquePng(png({ width: 3, height: 1, color: 3, depth: 4, rows: [[0x10, 0x30]], palette, alphas: [0] }));
    expect(pixels(four).rgb).toEqual([200, 100, 50, 255, 255, 255, 9, 8, 7]);
    // 2 bits : quatre points par octet (0, 1, 2, 3), puis un cinquième (1).
    const two = await opaquePng(png({ width: 5, height: 1, color: 3, depth: 2, rows: [[0b00011011, 0b01000000]], palette, alphas: [0] }));
    expect(pixels(two).rgb).toEqual([255, 255, 255, 200, 100, 50, 0, 0, 0, 9, 8, 7, 200, 100, 50]);
    // 1 bit : huit points par octet, sur deux lignes dont la seconde est filtrée d'après la première.
    const one = await opaquePng(png({ width: 3, height: 2, color: 3, depth: 1, rows: [[0b01000000], [0b10100000]], filters: [0, 2], palette, alphas: [0] }));
    expect(pixels(one).rgb).toEqual([255, 255, 255, 200, 100, 50, 255, 255, 255, 200, 100, 50, 255, 255, 255, 200, 100, 50]);
  });
  it("laisse tel quel ce qui n'a rien à y gagner, ou qu'il ne sait pas lire", async () => {
    // Déjà opaque : avec une couche de transparence partout pleine, sans elle, ou une palette sans transparence.
    expect(await opaquePng(encodePng(2, 1, 4, Uint8Array.from([0, 0, 0, 255, 9, 9, 9, 255])))).toBeNull();
    expect(await opaquePng(encodePng(1, 1, 3, Uint8Array.from([1, 2, 3])))).toBeNull();
    expect(await opaquePng(png({ width: 1, height: 1, color: 3, rows: [[0]], palette: [5, 5, 5] }))).toBeNull();
    expect(await opaquePng(png({ width: 1, height: 1, color: 3, rows: [[0]], palette: [5, 5, 5], alphas: [255] }))).toBeNull();
    // Formes rares : image entrelacée, profondeur que le type de couleur n'admet pas.
    expect(await opaquePng(png({ width: 1, height: 1, color: 6, interlace: 1, rows: [[0, 0, 0, 0]] }))).toBeNull();
    expect(await opaquePng(png({ width: 1, height: 1, color: 6, depth: 4, rows: [[0, 0]] }))).toBeNull();
    // Ni un PNG, ni un PNG entier, ni des points qui manquent, ni un filtre ou une couleur de palette qui n'existent pas.
    expect(await opaquePng(Buffer.from("pas une image"))).toBeNull();
    const whole = encodePng(2, 2, 4, new Uint8Array(16));
    expect(await opaquePng(whole.subarray(0, whole.length - 20))).toBeNull();
    expect(await opaquePng(png({ width: 2, height: 2, color: 6, rows: [[0, 0, 0, 0, 0, 0, 0, 0]] }))).toBeNull();
    expect(await opaquePng(png({ width: 1, height: 1, color: 6, rows: [[0, 0, 0, 0]], filters: [7] }))).toBeNull();
    expect(await opaquePng(png({ width: 1, height: 1, color: 3, rows: [[4]], palette: [5, 5, 5], alphas: [0] }))).toBeNull();
  });
  it("ne récrit pas une image trop grande : par ses côtés, ou par le poids de ses points", async () => {
    // Une image entière de 100 points sur 100, tout à fait transparente : 40 100 octets de points, 30 100 une fois aplatie.
    const whole = encodePng(100, 100, 4, new Uint8Array(100 * 100 * 4));
    expect(pixels(await opaquePng(whole)).rgb.every((v) => v === 255)).toBe(true);
    // La même, avec un poids accepté plus petit que le sien : rendue telle quelle, alors qu'elle est lisible.
    expect(await opaquePng(whole, 40_099)).toBeNull();
    expect(await opaquePng(whole, 40_100)).not.toBeNull();
    // Une ligne de 20 000 points : trop longue pour que le serveur reprenne la main en route.
    expect(await opaquePng(encodePng(20_000, 1, 4, new Uint8Array(20_000 * 4)))).toBeNull();
    expect(await opaquePng(encodePng(1, 20_000, 4, new Uint8Array(20_000 * 4)))).toBeNull();
    // Un en-tête qui annonce 16 000 points de côté pour un seul point fourni : rien n'est décompressé.
    const huge = png({ width: 1, height: 1, color: 6, rows: [[0, 0, 0, 0]] });
    huge.writeUInt32BE(16_000, 16);
    huge.writeUInt32BE(16_000, 20);
    expect(await opaquePng(huge)).toBeNull();
    // Une grande image reste lue : 1 200 points sur 900, plus de quatre mégaoctets de points (le fil du serveur
    // reprend la main en route).
    const big = new Uint8Array(1200 * 900 * 4).fill(255);
    big.set([10, 20, 30, 0], (899 * 1200 + 1199) * 4);
    // Des points de couleur opaques, au début, au-delà de la 256e ligne et à la fin : aplatie sur place, l'image
    // garde chacun à sa place, avant comme après la pause.
    const marks: [number, number, number[]][] = [[0, 0, [1, 2, 3]], [7, 600, [40, 50, 60]], [1198, 899, [70, 80, 90]]];
    for (const [x, y, rgb] of marks) big.set([...rgb, 255], (y * 1200 + x) * 4);
    const flat = pixels(await opaquePng(encodePng(1200, 900, 4, big)));
    expect([flat.width, flat.height, flat.rgb.length]).toEqual([1200, 900, 1200 * 900 * 3]);
    for (const [x, y, rgb] of marks) expect(flat.rgb.slice((y * 1200 + x) * 3, (y * 1200 + x) * 3 + 3), `${x},${y}`).toEqual(rgb);
    expect(flat.rgb.slice(-3)).toEqual([255, 255, 255]);
    expect(flat.rgb.filter((v) => v !== 255)).toHaveLength(9);
  });
});
