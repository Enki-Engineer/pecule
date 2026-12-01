/*
 * Mesures d'une couleur : de quoi contrôler une palette par le calcul plutôt qu'à l'œil. Deux questions —
 * « ce texte se lit-il sur ce fond ? » (contraste, WCAG 2) et « ces deux couleurs se distinguent-elles encore pour un
 * daltonien ? » (écart perçu, simulation de Machado, Oliveira et Fernandes, 2009, à la sévérité maximale).
 * Pur : aucune couleur n'est écrite ici, elles sont lues dans la feuille de style par les essais.
 */

type Rgb = [number, number, number];

/** Composantes d'une couleur « #rrggbb », en lumière linéaire (0 à 1). */
function linear(hex: string): Rgb {
  const h = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`couleur illisible : ${hex}`);
  return [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
}

const luminance = (hex: string) => {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Contraste entre deux couleurs (WCAG 2) : 4,5 pour un texte, 3 pour un aplat ou un pictogramme. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Ce que voit un daltonien, en lumière linéaire : protanopie (rouge) ou deutéranopie (vert), sévérité 1. */
const SEEN: Record<"protan" | "deutan", [Rgb, Rgb, Rgb]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

const clamp = (c: number) => Math.max(0, Math.min(1, c));
const seenBy = ([r, g, b]: Rgb, kind: "protan" | "deutan"): Rgb => SEEN[kind].map((row) => clamp(row[0] * r + row[1] * g + row[2] * b)) as Rgb;

/** Une couleur dans l'espace OKLab, où une distance vaut à peu près un écart perçu. */
function oklab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

const distance = (a: Rgb, b: Rgb) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Écart perçu entre deux couleurs (distance OKLab × 100), par une vue ordinaire. */
export const colorGap = (a: string, b: string): number => distance(oklab(linear(a)), oklab(linear(b)));

/**
 * Écart qui reste entre deux couleurs pour un daltonien : le plus petit des deux, protanopie et deutéranopie.
 * Au-dessus de 8, deux aplats voisins se distinguent ; en dessous de 6, ils se confondent.
 */
export function colorBlindGap(a: string, b: string): number {
  return Math.min(...(["protan", "deutan"] as const).map((kind) => distance(oklab(seenBy(linear(a), kind)), oklab(seenBy(linear(b), kind)))));
}
