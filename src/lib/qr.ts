/*
 * Un QR code, calculé ici : de quoi montrer une adresse à l'appareil photo d'un téléphone, sans paquet de plus et
 * sans rien demander à un service — l'adresse ne quitte pas la page qui la montre.
 *
 * Ce qui est fait : le mode « octets » (le texte en UTF-8), le niveau de correction M (un code abîmé à 15 % se lit
 * encore), toutes les versions (1 à 40, la plus petite qui porte le texte), le masque choisi par la règle de la
 * norme. Ce qui ne l'est pas : les modes numérique, alphanumérique et kanji, qui ne feraient que serrer un texte
 * qu'on n'écrit pas ici, et les autres niveaux de correction.
 *
 * La norme (ISO/IEC 18004) se relit dans cet ordre : les octets du message et leur en-tête (`dataCodewords`), leur
 * découpe en blocs et les octets de correction de chacun (Reed-Solomon, `withCorrection`), les motifs fixes du
 * dessin (`drawFixed`), les bits posés en zigzag (`drawData`), le masque (`applyMask`, `penalty`). Les essais
 * comparent le dessin à celui d'un encodeur de référence, module par module.
 */

/** Un QR code : sa version (1 à 40), son côté en modules, le masque retenu, et ses modules — `modules[ligne][colonne]`, vrai pour un module sombre. */
export type Qr = { version: number; size: number; mask: number; modules: boolean[][] };

/** Octets de correction par bloc, au niveau M, pour chaque version (l'indice 0 ne sert pas). */
const CORRECTION_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
/** Nombre de blocs, au niveau M, pour chaque version. */
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

export const QR_MIN_VERSION = 1;
export const QR_MAX_VERSION = 40;

/** Le côté d'un code, en modules. */
export const qrSize = (version: number): number => version * 4 + 17;

/** Où tombent les centres des motifs d'alignement, sur chaque axe. */
export function alignmentCenters(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const centers = [6];
  for (let at = qrSize(version) - 7; centers.length < count; at -= step) centers.splice(1, 0, at);
  return centers;
}

/** Les modules qui restent aux données et à leur correction, une fois les motifs fixes posés. */
function rawModules(version: number): number {
  let count = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    count -= (25 * align - 10) * align - 55;
    if (version >= 7) count -= 36;
  }
  return count;
}

/** Les octets que porte une version, correction comprise. */
export const totalCodewords = (version: number): number => Math.floor(rawModules(version) / 8);
/** Les octets qu'elle laisse au message, en-tête compris. */
export const dataCapacity = (version: number): number => totalCodewords(version) - CORRECTION_PER_BLOCK[version] * BLOCKS[version];
/** La longueur du message s'écrit sur un octet jusqu'à la version 9, sur deux au-delà. */
const lengthBits = (version: number): number => (version <= 9 ? 8 : 16);
/** Le plus long texte, en octets, qu'une version sait porter. */
export const qrCapacity = (version: number): number => Math.floor((dataCapacity(version) * 8 - 4 - lengthBits(version)) / 8);

/** La plus petite version qui porte ce nombre d'octets ; rien au-delà de la plus grande. */
export function versionFor(bytes: number): number | null {
  for (let version = QR_MIN_VERSION; version <= QR_MAX_VERSION; version++) if (bytes <= qrCapacity(version)) return version;
  return null;
}

/** Les octets du message : le mode, la longueur, le texte, la fin, puis le remplissage de la norme. */
function dataCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const capacity = dataCapacity(version) * 8;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, lengthBits(version));
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out = new Uint8Array(bits.length / 8);
  bits.forEach((bit, i) => (out[i >>> 3] |= bit << (7 - (i & 7))));
  return out;
}

/** Le produit de deux éléments du corps à 256 éléments de la norme (polynôme x⁸ + x⁴ + x³ + x² + 1). */
function multiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

/** Le polynôme générateur de Reed-Solomon d'un degré donné, sans son premier coefficient. */
function generator(degree: number): Uint8Array {
  const out = new Uint8Array(degree);
  out[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      out[j] = multiply(out[j], root);
      if (j + 1 < degree) out[j] ^= out[j + 1];
    }
    root = multiply(root, 2);
  }
  return out;
}

/** Les octets de correction d'un bloc : le reste de sa division par le polynôme générateur. */
function remainder(block: Uint8Array, divisor: Uint8Array): Uint8Array {
  const out = new Uint8Array(divisor.length);
  for (const b of block) {
    const factor = b ^ out[0];
    out.copyWithin(0, 1);
    out[out.length - 1] = 0;
    for (let i = 0; i < out.length; i++) out[i] ^= multiply(divisor[i], factor);
  }
  return out;
}

/** Le message découpé en blocs, chacun suivi de sa correction, puis entrelacés comme la norme les pose. */
function withCorrection(data: Uint8Array, version: number): Uint8Array {
  const blocks = BLOCKS[version];
  const correction = CORRECTION_PER_BLOCK[version];
  const total = totalCodewords(version);
  const shortBlocks = blocks - (total % blocks);
  const shortLength = Math.floor(total / blocks);
  const divisor = generator(correction);
  const parts: number[][] = [];
  for (let i = 0, at = 0; i < blocks; i++) {
    const part = data.slice(at, at + shortLength - correction + (i < shortBlocks ? 0 : 1));
    at += part.length;
    const ecc = remainder(part, divisor);
    // Un bloc court reçoit une case vide, sautée à l'entrelacement : tous les blocs ont alors la même longueur.
    parts.push([...part, ...(i < shortBlocks ? [0] : []), ...ecc]);
  }
  const out: number[] = [];
  for (let i = 0; i < parts[0].length; i++) parts.forEach((part, j) => (i !== shortLength - correction || j >= shortBlocks) && out.push(part[i]));
  return Uint8Array.from(out);
}

type Grid = { size: number; modules: boolean[][]; fixed: boolean[][] };

const bit = (value: number, i: number): boolean => ((value >>> i) & 1) !== 0;

/** Pose un module d'un motif fixe (`x` : la colonne, `y` : la ligne). */
function fix(grid: Grid, x: number, y: number, dark: boolean): void {
  grid.modules[y][x] = dark;
  grid.fixed[y][x] = true;
}

/** Les quinze bits de format (le niveau M et le masque, protégés), posés deux fois autour des repères. */
function drawFormat(grid: Grid, mask: number): void {
  const { size } = grid;
  const data = mask; // le niveau M s'écrit « 00 » devant le masque
  let rest = data;
  for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
  const bits = ((data << 10) | rest) ^ 0x5412;
  for (let i = 0; i <= 5; i++) fix(grid, 8, i, bit(bits, i));
  fix(grid, 8, 7, bit(bits, 6));
  fix(grid, 8, 8, bit(bits, 7));
  fix(grid, 7, 8, bit(bits, 8));
  for (let i = 9; i < 15; i++) fix(grid, 14 - i, 8, bit(bits, i));
  for (let i = 0; i < 8; i++) fix(grid, size - 1 - i, 8, bit(bits, i));
  for (let i = 8; i < 15; i++) fix(grid, 8, size - 15 + i, bit(bits, i));
  fix(grid, 8, size - 8, true);
}

/** Les motifs fixes : les lignes de synchronisation, les trois repères, les motifs d'alignement, le format, la version. */
function drawFixed(grid: Grid, version: number): void {
  const { size } = grid;
  for (let i = 0; i < size; i++) {
    fix(grid, 6, i, i % 2 === 0);
    fix(grid, i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        const [x, y] = [cx + dx, cy + dy];
        if (x >= 0 && x < size && y >= 0 && y < size) fix(grid, x, y, ring !== 2 && ring !== 4);
      }
  const centers = alignmentCenters(version);
  const last = centers.length - 1;
  centers.forEach((cx, i) =>
    centers.forEach((cy, j) => {
      // Trois coins portent déjà un repère.
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fix(grid, cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  drawFormat(grid, 0);
  if (version < 7) return;
  let rest = version;
  for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
  const bits = (version << 12) | rest;
  for (let i = 0; i < 18; i++) {
    const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
    fix(grid, a, b, bit(bits, i));
    fix(grid, b, a, bit(bits, i));
  }
}

/** Les bits du message, posés en zigzag depuis le coin bas droit, deux colonnes à la fois, hors des motifs fixes. */
function drawData(grid: Grid, codewords: Uint8Array): void {
  const { size } = grid;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // la colonne de synchronisation ne compte pas
    for (let step = 0; step < size; step++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - step : step;
        if (grid.fixed[y][x] || i >= codewords.length * 8) continue;
        grid.modules[y][x] = bit(codewords[i >>> 3], 7 - (i & 7));
        i++;
      }
  }
}

/** Les huit masques de la norme : les modules qu'ils inversent. */
const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Inverse les modules de données que le masque désigne ; appliqué deux fois, il se défait. */
function applyMask(grid: Grid, mask: number): void {
  for (let y = 0; y < grid.size; y++) for (let x = 0; x < grid.size; x++) if (!grid.fixed[y][x] && MASKS[mask](x, y)) grid.modules[y][x] = !grid.modules[y][x];
}

/**
 * Ce qu'un dessin coûte à lire, d'après les quatre règles de la norme : les longues suites d'une couleur, les pavés
 * unis, ce qui ressemble à un repère, et un dessin trop sombre ou trop clair. Le masque retenu est le moins cher.
 */
export function penalty(modules: boolean[][]): number {
  const size = modules.length;
  let cost = 0;
  // Les suites le long d'une ligne ou d'une colonne, et ce qui y ressemble à un repère (1, 1, 3, 1, 1 entre deux marges claires).
  const along = (at: (line: number, i: number) => boolean) => {
    for (let line = 0; line < size; line++) {
      let color = false;
      let run = 0;
      const history = [0, 0, 0, 0, 0, 0, 0];
      const remember = (length: number) => {
        history.pop();
        history.unshift(history[0] === 0 ? length + size : length); // la marge claire d'avant le dessin compte
      };
      const finders = () => {
        const n = history[1];
        const core = n > 0 && history[2] === n && history[3] === n * 3 && history[4] === n && history[5] === n;
        return (core && history[0] >= n * 4 && history[6] >= n ? 1 : 0) + (core && history[6] >= n * 4 && history[0] >= n ? 1 : 0);
      };
      for (let i = 0; i < size; i++) {
        if (at(line, i) === color) {
          run++;
          if (run === 5) cost += 3;
          else if (run > 5) cost++;
          continue;
        }
        remember(run);
        if (!color) cost += finders() * 40;
        color = at(line, i);
        run = 1;
      }
      if (color) {
        remember(run);
        run = 0;
      }
      remember(run + size); // la marge claire d'après le dessin
      cost += finders() * 40;
    }
  };
  along((y, x) => modules[y][x]);
  along((x, y) => modules[y][x]);
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) {
      const color = modules[y][x];
      if (color === modules[y][x + 1] && color === modules[y + 1][x] && color === modules[y + 1][x + 1]) cost += 3;
    }
  const dark = modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
  const total = size * size;
  return cost + (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
}

/**
 * Le QR code d'un texte ; rien s'il est trop long pour la plus grande version (2 331 octets). `forced` sert aux
 * essais : une version plus grande que nécessaire, un masque imposé.
 */
export function qrCode(text: string, forced: { version?: number; mask?: number } = {}): Qr | null {
  const bytes = new TextEncoder().encode(text);
  const smallest = versionFor(bytes.length);
  if (smallest === null) return null;
  const version = Math.max(smallest, Math.min(forced.version ?? smallest, QR_MAX_VERSION));
  const size = qrSize(version);
  const grid: Grid = { size, modules: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)), fixed: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)) };
  drawFixed(grid, version);
  drawData(grid, withCorrection(dataCodewords(bytes, version), version));
  let mask = forced.mask ?? -1;
  if (mask < 0 || mask > 7) {
    let least = Infinity;
    for (let candidate = 0; candidate < 8; candidate++) {
      applyMask(grid, candidate);
      drawFormat(grid, candidate);
      const cost = penalty(grid.modules);
      if (cost < least) [mask, least] = [candidate, cost];
      applyMask(grid, candidate);
    }
  }
  applyMask(grid, mask);
  drawFormat(grid, mask);
  return { version, size, mask, modules: grid.modules };
}

/**
 * Le tracé du code pour un dessin vectoriel : un rectangle par suite de modules sombres d'une ligne, dans un repère
 * où un module vaut 1 et où la marge claire (`quiet` modules de chaque côté — la norme en veut quatre) est comprise.
 * Le côté du dessin est `qr.size + 2 × quiet`.
 */
export function qrPath(qr: Qr, quiet = 4): string {
  let path = "";
  qr.modules.forEach((row, y) => {
    for (let x = 0; x < qr.size; x++) {
      if (!row[x]) continue;
      let length = 1;
      while (x + length < qr.size && row[x + length]) length++;
      path += `M${x + quiet} ${y + quiet}h${length}v1h-${length}z`;
      x += length;
    }
  });
  return path;
}
