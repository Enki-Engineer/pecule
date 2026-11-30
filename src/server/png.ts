import { promisify } from "node:util";
import { crc32, deflate, deflateSync, inflate } from "node:zlib";

/*
 * Une image PNG à fond transparent, aplatie sur du blanc. Sans dépendance : `node:zlib` suffit.
 *
 * Pourquoi : un serveur de modèles (Ollama, llama.cpp) ne garde pas la transparence — il voit le fond noir, et un
 * texte sombre y disparaît. Le modèle ne dit pas qu'il ne voit rien : il invente. Relevé le 30/11/2026 avec Qwen 3.5
 * servi par Ollama, sur une facture rendue en PNG à fond transparent : un marchand, des articles et un total
 * inventés ; la même image aplatie est lue sans une faute.
 *
 * Ce qui est lu : les PNG non entrelacés qui portent de la transparence — couleurs et transparence (type 6) ou gris et
 * transparence (type 4), à 8 ou 16 bits par couche ; palette avec transparence (type 3), à 1, 2, 4 ou 8 bits. Tout
 * le reste est rendu tel quel (`null`) : une image déjà opaque n'a rien à gagner, et un PNG rare (entrelacé, couleur
 * transparente désignée) part comme avant plutôt que d'être mal récrit.
 *
 * Sans figer le serveur : la décompression et la compression tournent hors du fil principal, les deux passes sur
 * les points lui rendent la main tous les quatre mégaoctets (quelques dizaines de millisecondes au plus), et une
 * image trop grande n'est pas récrite — plus de 16 384 points de côté, ou des points décompressés de plus de 80 Mo
 * (au-delà d'une capture d'écran 5K ou d'une page A4 à 300 points par pouce). Une image en couleurs est aplatie sur
 * place : la mémoire prise est celle de ses points, une fois.
 */

const inflateAsync = promisify(inflate);
const deflateAsync = promisify(deflate);

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Poids des points décompressés au-delà duquel l'image n'est pas récrite. */
const MAX_RAW = 80 * 1024 * 1024;
/** Côté le plus long accepté, en points : une ligne reste courte, et le fil principal peut reprendre la main entre deux. */
const MAX_SIDE = 16_384;
/** Le fil principal reprend la main chaque fois que tant d'octets de points ont été traités. */
const TURN_BYTES = 4 * 1024 * 1024;
const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

type Chunk = { type: string; data: Buffer };

/** Les morceaux d'un PNG ; null si le fichier n'en est pas un, ou s'arrête avant sa fin. */
function chunksOf(png: Buffer): Chunk[] | null {
  if (png.length < 8 || !png.subarray(0, 8).equals(SIGNATURE)) return null;
  const chunks: Chunk[] = [];
  let at = 8;
  while (at + 12 <= png.length) {
    const length = png.readUInt32BE(at);
    const end = at + 8 + length;
    if (end + 4 > png.length) return null;
    const type = png.toString("latin1", at + 4, at + 8);
    chunks.push({ type, data: png.subarray(at + 8, end) });
    if (type === "IEND") return chunks;
    at = end + 4;
  }
  return null;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(data, crc32(head.subarray(4))) >>> 0, 0);
  return Buffer.concat([head, data, sum]);
}

/** Le fichier PNG d'une image de 8 bits par couche, à partir de ses lignes déjà compressées. */
function assemble(width: number, height: number, color: 2 | 6, compressed: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = color;
  return Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", compressed), chunk("IEND", Buffer.alloc(0))]);
}

/** Un PNG de 8 bits par couche, à partir de ses points : `channels` couches par point (3 : couleurs ; 4 : avec transparence). */
export function encodePng(width: number, height: number, channels: 3 | 4, pixels: Uint8Array): Buffer {
  const stride = width * channels;
  const raw = Buffer.alloc(height * (stride + 1));
  // Chaque ligne commence par son filtre : 0, les points tels quels.
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return assemble(width, height, channels === 4 ? 6 : 2, deflateSync(raw));
}

/** Défait le filtre de chaque ligne, sur place ; faux si un filtre est inconnu. `bpp` : octets par point, 1 au moins. */
async function unfilter(raw: Buffer, height: number, stride: number, bpp: number, turn: number): Promise<boolean> {
  for (let y = 0; y < height; y++) {
    if (y && y % turn === 0) await breathe();
    const start = y * (stride + 1);
    const filter = raw[start];
    const row = start + 1;
    const up = row - (stride + 1);
    if (filter === 0) continue;
    if (filter > 4) return false;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? raw[row + x - bpp] : 0;
      const b = y > 0 ? raw[up + x] : 0;
      const c = x >= bpp && y > 0 ? raw[up + x - bpp] : 0;
      let predicted: number;
      if (filter === 1) predicted = a;
      else if (filter === 2) predicted = b;
      else if (filter === 3) predicted = (a + b) >> 1;
      else {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      raw[row + x] = (raw[row + x] + predicted) & 0xff;
    }
  }
  return true;
}

/**
 * Le même PNG, aplati sur du blanc ; null s'il n'y a rien à faire (pas un PNG, déjà opaque, forme non lue, image
 * trop grande) : l'appelant garde alors l'image d'origine. `maxRaw` : le poids des points décompressés au-delà
 * duquel l'image n'est pas récrite.
 */
export async function opaquePng(png: Buffer, maxRaw = MAX_RAW): Promise<Buffer | null> {
  const chunks = chunksOf(png);
  const header = chunks?.find((c) => c.type === "IHDR")?.data;
  if (!chunks || !header || header.length < 13) return null;
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const [depth, color, , , interlace] = header.subarray(8, 13);
  if (interlace !== 0 || !width || !height || width > MAX_SIDE || height > MAX_SIDE) return null;
  const palette = chunks.find((c) => c.type === "PLTE")?.data;
  const alphas = chunks.find((c) => c.type === "tRNS")?.data;
  // Seules les formes qui portent de la transparence : une palette sans la sienne est opaque.
  const direct = (color === 6 || color === 4) && (depth === 8 || depth === 16);
  const indexed = color === 3 && (depth === 1 || depth === 2 || depth === 4 || depth === 8) && !!palette && !!alphas;
  if (!direct && !indexed) return null;
  if (indexed && !alphas!.some((a) => a < 255)) return null;

  /** Octets d'une couche (2 à 16 bits : seul le premier, le plus fort, est gardé), et d'un point. */
  const sample = depth === 16 ? 2 : 1;
  const bpp = indexed ? 1 : (color === 6 ? 4 : 2) * sample;
  const stride = indexed ? Math.ceil((width * depth) / 8) : width * bpp;
  const size = height * (stride + 1);
  const outStride = width * 3 + 1;
  if (size > maxRaw || height * outStride > maxRaw) return null;
  /** Lignes traitées avant de rendre la main. */
  const turn = Math.max(1, Math.floor(TURN_BYTES / (stride + 1)));

  let raw: Buffer;
  try {
    raw = await inflateAsync(Buffer.concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data)), { maxOutputLength: size });
  } catch {
    return null;
  }
  if (raw.length !== size || !(await unfilter(raw, height, stride, bpp, turn))) return null;

  // Sur place quand un point aplati (3 octets) ne dépasse pas celui qu'il remplace : l'écriture ne rattrape jamais
  // la lecture. Sinon (gris, palette), dans un tampon à part.
  const out = bpp >= 3 ? raw : Buffer.alloc(height * outStride);
  let transparent = false;
  for (let y = 0; y < height; y++) {
    if (y && y % turn === 0) await breathe();
    const row = y * (stride + 1) + 1;
    let o = y * outStride;
    // Le filtre de la ligne aplatie : 0, les points tels quels. Sur place, cet octet est derrière ce qui reste à lire.
    out[o++] = 0;
    for (let x = 0; x < width; x++, o += 3) {
      let r: number;
      let g: number;
      let b: number;
      let a: number;
      if (indexed) {
        const bit = x * depth;
        const index = (raw[row + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        if (index * 3 + 2 >= palette!.length) return null;
        r = palette![index * 3];
        g = palette![index * 3 + 1];
        b = palette![index * 3 + 2];
        a = index < alphas!.length ? alphas![index] : 255;
      } else if (color === 6) {
        const i = row + x * bpp;
        r = raw[i];
        g = raw[i + sample];
        b = raw[i + 2 * sample];
        a = raw[i + 3 * sample];
      } else {
        const i = row + x * bpp;
        r = g = b = raw[i];
        a = raw[i + sample];
      }
      if (a === 255) {
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        continue;
      }
      transparent = true;
      // Sur du blanc : ce qui est transparent laisse voir le fond.
      out[o] = Math.round((r * a + 255 * (255 - a)) / 255);
      out[o + 1] = Math.round((g * a + 255 * (255 - a)) / 255);
      out[o + 2] = Math.round((b * a + 255 * (255 - a)) / 255);
    }
  }
  if (!transparent) return null;
  return assemble(width, height, 2, await deflateAsync(out.subarray(0, height * outStride)));
}
