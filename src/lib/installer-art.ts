// L'image que l'installateur de Windows montre sur ses pages d'accueil et de fin : le logo de Pécule sur la couleur
// de l'appli, à la place de l'image que NSIS pose d'office. Règles pures : la fabrication (`bureau/fabriquer.mjs`)
// leur donne le logo rendu par l'outil d'icônes de Tauri et écrit le fichier.

export type Picture = { width: number; height: number; rgba: Uint8Array };
export type Rgb = readonly [number, number, number];

/**
 * Le panneau, en pixels : le double de ce que NSIS attend (164 × 314). Il étire l'image à la taille de sa page, qui
 * suit l'échelle de l'écran, sans la lisser : au double, elle est juste à 200 %, et reste nette entre 100 et 300 %.
 */
export const SIDE_ART = { width: 328, height: 628, logo: 208, top: 104 } as const;

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/**
 * Lit un PNG tel que l'outil d'icônes de Tauri l'écrit : huit bits par couche, rouge, vert, bleu et opacité, sans
 * entrelacement. Tout autre PNG est refusé — on ne devine pas une image. `inflate` défait la compression (zlib).
 */
export function readPng(bytes: Uint8Array, inflate: (data: Uint8Array) => Uint8Array): Picture {
  if (bytes.length < 8 || SIGNATURE.some((value, i) => bytes[i] !== value)) throw new Error("Ce n'est pas un PNG.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  const data: Uint8Array[] = [];
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const kind = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (kind === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      // Profondeur, genre de couleur, compression, filtre, entrelacement.
      if (body[8] !== 8 || body[9] !== 6 || body[10] !== 0 || body[11] !== 0 || body[12] !== 0) throw new Error("PNG d'un genre que la fabrication ne lit pas (attendu : 8 bits, RVB et opacité, sans entrelacement).");
    } else if (kind === "IDAT") data.push(body);
    else if (kind === "IEND") break;
    at += 12 + length;
  }
  if (!width || !height || !data.length) throw new Error("PNG sans image.");
  const packed = new Uint8Array(data.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of data) {
    packed.set(part, offset);
    offset += part.length;
  }
  const raw = inflate(packed);
  const row = width * 4;
  if (raw.length !== (row + 1) * height) throw new Error("PNG tronqué.");
  const rgba = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]!;
    const from = y * (row + 1) + 1;
    const to = y * row;
    for (let x = 0; x < row; x++) {
      const left = x >= 4 ? rgba[to + x - 4]! : 0;
      const up = y > 0 ? rgba[to + x - row]! : 0;
      const corner = x >= 4 && y > 0 ? rgba[to + x - row - 4]! : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        // Paeth : celui des trois voisins le plus proche de « gauche + haut − coin ».
        const p = left + up - corner;
        const a = Math.abs(p - left);
        const b = Math.abs(p - up);
        const c = Math.abs(p - corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (filter !== 0) throw new Error("PNG au filtre inconnu.");
      rgba[to + x] = (raw[from + x]! + guess) & 255;
    }
  }
  return { width, height, rgba };
}

/** Une couleur écrite « #rrggbb ». */
export function rgbOf(hex: string): Rgb {
  const found = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!found) throw new Error(`Couleur illisible : ${hex}`);
  return [parseInt(found[1]!, 16), parseInt(found[2]!, 16), parseInt(found[3]!, 16)];
}

/**
 * Le panneau : la couleur de l'appli, un peu plus sombre vers le bas, et le logo posé dessus, centré, dans son tiers
 * haut. Les coins ronds du logo laissent voir le fond : son opacité est respectée.
 */
export function sidePanel(logo: Picture, accent: Rgb, size: { width: number; height: number; top: number } = SIDE_ART): Picture {
  const { width, height, top } = size;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    // De la couleur telle quelle, en haut, à ses trois quarts, en bas.
    const shade = 1 - 0.25 * (y / Math.max(1, height - 1));
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      rgba[at] = Math.round(accent[0] * shade);
      rgba[at + 1] = Math.round(accent[1] * shade);
      rgba[at + 2] = Math.round(accent[2] * shade);
      rgba[at + 3] = 255;
    }
  }
  const left = Math.round((width - logo.width) / 2);
  for (let y = 0; y < logo.height; y++) {
    for (let x = 0; x < logo.width; x++) {
      const px = left + x;
      const py = top + y;
      if (px < 0 || px >= width || py < 0 || py >= height) continue;
      const from = (y * logo.width + x) * 4;
      const to = (py * width + px) * 4;
      const alpha = logo.rgba[from + 3]! / 255;
      for (let c = 0; c < 3; c++) rgba[to + c] = Math.round(logo.rgba[from + c]! * alpha + rgba[to + c]! * (1 - alpha));
    }
  }
  return { width, height, rgba };
}

/** L'image au format que lit NSIS : un BMP de 24 bits, sans opacité, lignes de bas en haut. */
export function bmp(picture: Picture): Uint8Array {
  const { width, height, rgba } = picture;
  const row = Math.ceil((width * 3) / 4) * 4;
  const out = new Uint8Array(54 + row * height);
  const view = new DataView(out.buffer);
  out[0] = 0x42;
  out[1] = 0x4d;
  view.setUint32(2, out.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, row * height, true);
  // 96 points par pouce, en points par mètre.
  view.setInt32(38, 3780, true);
  view.setInt32(42, 3780, true);
  for (let y = 0; y < height; y++) {
    const to = 54 + (height - 1 - y) * row;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      out[to + x * 3] = rgba[from + 2]!;
      out[to + x * 3 + 1] = rgba[from + 1]!;
      out[to + x * 3 + 2] = rgba[from]!;
    }
  }
  return out;
}
