import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { alignmentCenters, dataCapacity, penalty, QR_MAX_VERSION, qrCapacity, qrCode, qrPath, qrSize, totalCodewords, versionFor } from "./qr.ts";

/*
 * Les dessins attendus viennent de deux encodeurs indépendants (qrcodegen de Project Nayuki, et qrcode pour Python,
 * accordés entre eux sur les masques imposés), relevés le 13/12/2026 : le dessin de chaque texte, ligne par ligne,
 * est comparé par son empreinte — et en clair pour le plus petit. Les textes sont ceux de la démo.
 */
const DEFI = "A1b2C3d4E5f6G7h8I9j0K".repeat(3).slice(0, 43);
const PHRASE = "Pécule — état : ça marche, à Nantes et à Angers. ";
const TEXTS: Record<string, string> = {
  court: "PECULE",
  quatorze: "x".repeat(14),
  quinze: "x".repeat(15),
  adresse: `https://pecule.example/ouvrir-appli?defi=${DEFI}&ailleurs=1`,
  "adresse-longue": `https://finances.famille-de-la-demo.example:8443/ouvrir-appli?defi=${DEFI}&ailleurs=1`,
  "v6-plein": "y".repeat(106),
  v7: "y".repeat(107),
  "v9-plein": "z".repeat(180),
  v10: "z".repeat(181),
  accents: PHRASE.repeat(5),
  v15: PHRASE.repeat(7),
  v25: "0123456789 Alex, Camille, Léo. ".repeat(40).slice(0, 1000),
  v32: "w".repeat(1500),
  "v40-plein": "k".repeat(2331),
};
/** Le dessin, une ligne de « 0 » et de « 1 » par ligne de modules. */
const rows = (modules: boolean[][]): string[] => modules.map((row) => row.map((m) => (m ? "1" : "0")).join(""));
const print = (modules: boolean[][]): string => createHash("sha256").update(rows(modules).join("\n")).digest("hex");

/** [texte, version, masque, empreinte du dessin] — le masque est celui que la règle de la norme retient. */
const EXPECTED: [string, number, number, string][] = [
  ["court", 1, 0, "41363f279ad8035c5044826b431d41623adb89d57249b2c11e6c49df11205043"],
  ["quatorze", 1, 1, "ce179c5d0e1ce44e11ddff3ba2ea5ced638a4366adb8a7d8818cdbec560758dc"],
  ["quinze", 2, 0, "be1f4b93f39e9f2b2078c3ee1b75b380b920cf717fadc9593dca07aa7f0a32e0"],
  ["adresse", 6, 3, "fb2dfce99b860c82d6c1624e7603be3e49f968a721b387a31248e52354bf8409"],
  ["adresse-longue", 7, 2, "0b689e43f42ceda55ffe9c9ff489cdac162e9958d9335e7496431c4adbbd27b8"],
  ["v6-plein", 6, 2, "de9e189685f3b9d6e48ea181a2700c54bbe443ecdc57fb00ed0a2e982879129c"],
  ["v7", 7, 1, "daba2141536c0813eedf94db35957566bf44b187f7894b4057d1c91bd9c229cd"],
  ["v9-plein", 9, 1, "b5b8a6ef7916e3eda1d778a4a67024612df55b55aed77371c4c66530a8e11e1b"],
  ["v10", 10, 1, "0912446d01325105a1abaaa4b4cab9c21d1f8e8f6112d4f2c3297fda9b249ac2"],
  ["accents", 12, 3, "5ca05a31bf51cdaaec7c4c3afc1700d4fca44efbc3b619d98d517ea6c036be75"],
  ["v15", 15, 6, "c2b8a9840daf42c386000ecabe09240557ceccac1c7fda87dbb91f4ac61e5aba"],
  ["v25", 26, 2, "08cdf6eceebf35b7ab40c7e56227a38295500da41de197a492bbff7cc943cb72"],
  ["v32", 32, 4, "e756c24787d41a46eec0e86d89a75aa4ff76bd869077fc3e532dd85fae6be4eb"],
  ["v40-plein", 40, 1, "73606190ee8b6d828ef053a9910a37d86fb203897350ba5fd7c7927be61f6924"],
];
/** Les huit masques, imposés, pour deux textes : [texte, version, masque, empreinte]. */
const MASKED: [string, number, number, string][] = [
  ["adresse", 6, 0, "f21ea3bfdba7bf524c978bc0974fb57158e6e67443749ac83291c207e7030396"],
  ["adresse", 6, 1, "40483fcb109080ebd6ca0c144679c7ac85fb5c9541120d98b90139f54a59b90f"],
  ["adresse", 6, 2, "208f994a5c0605808484b61e7f752c69bd6b79f4646942d19b9591e9e8d82b4d"],
  ["adresse", 6, 3, "fb2dfce99b860c82d6c1624e7603be3e49f968a721b387a31248e52354bf8409"],
  ["adresse", 6, 4, "cf9f986d9ab8196bc1caa6f25b8fc538620c4092fc24f38a9990228e2221b736"],
  ["adresse", 6, 5, "263da0f290f99817a87f671b536e472b994e3c5a6878b0491e88166875e9842d"],
  ["adresse", 6, 6, "fb4d79b72bfbd13902ad582e6ee703fded43248fe0fe8475f40b5cd57d9e5ab2"],
  ["adresse", 6, 7, "ac49473bbb53436b2bfc172646fdc51cee1a340abb2449b7d831a0baeef1addc"],
  ["accents", 12, 0, "2c3468a1949971f81502169de97edd801ad4ee59cf80433a6f9665764e4efbb9"],
  ["accents", 12, 1, "76039174e11456bcdb6b3be8a45eb905ed8b8f24e978f6befa6745ad251c5cb4"],
  ["accents", 12, 2, "696a54c2f1764a18756cd9478a93c9b8864c1adfc1ee12f52195fe082fbfec30"],
  ["accents", 12, 3, "5ca05a31bf51cdaaec7c4c3afc1700d4fca44efbc3b619d98d517ea6c036be75"],
  ["accents", 12, 4, "ba39facbafb257ced69f29d4ee6ebe3e61566be8075877f8188de43bef24ade8"],
  ["accents", 12, 5, "0f85861cc8b51154bc984b83b7568c4f795a8d7c9ca70b22c35f9b82aedbc77f"],
  ["accents", 12, 6, "71214fc61e0b579fa6accf0d355eba74ae4566abd16307f105203376840f12e9"],
  ["accents", 12, 7, "58b74ea5f23d1e6d984d4d440e78c1588876dfa0c380951ef2e63ee66dcaa056"],
];

describe("qrCode", () => {
  it("dessine le plus petit code comme les encodeurs de référence, module par module", () => {
    const qr = qrCode("PECULE")!;
    expect([qr.version, qr.size, qr.mask]).toEqual([1, 21, 0]);
    expect(rows(qr.modules)).toEqual([
      "111111100110001111111",
      "100000101011101000001",
      "101110100100101011101",
      "101110100110001011101",
      "101110101101101011101",
      "100000100101001000001",
      "111111101010101111111",
      "000000000010000000000",
      "101010100000100010010",
      "101101011101010100010",
      "101100111011011101111",
      "100101010011110110010",
      "111111110101011100101",
      "000000001100001101000",
      "111111100010100011011",
      "100000100010001000011",
      "101110101100101111111",
      "101110100011010100010",
      "101110101001011111101",
      "100000100111110100010",
      "111111101111011100111",
    ]);
  });

  it.each(EXPECTED)("« %s » : la version %i, le masque %i et le dessin de référence", (name, version, mask, expected) => {
    const qr = qrCode(TEXTS[name])!;
    expect([qr.version, qr.mask, qr.size]).toEqual([version, mask, qrSize(version)]);
    expect(print(qr.modules)).toBe(expected);
  });

  it.each(MASKED)("« %s », version %i, masque %i imposé : le dessin de référence", (name, version, mask, expected) => {
    const qr = qrCode(TEXTS[name], { mask })!;
    expect([qr.version, qr.mask]).toEqual([version, mask]);
    expect(print(qr.modules)).toBe(expected);
  });

  it("retient, des huit masques, celui qui coûte le moins à lire", () => {
    const costs = Array.from({ length: 8 }, (_, mask) => penalty(qrCode(TEXTS.adresse, { mask })!.modules));
    expect(costs.indexOf(Math.min(...costs))).toBe(qrCode(TEXTS.adresse)!.mask);
  });

  it("prend la plus petite version qui porte le texte, compté en octets", () => {
    expect([14, 15, 106, 107, 180, 181, 213, 214].map((n) => qrCode("a".repeat(n))!.version)).toEqual([1, 2, 6, 7, 9, 10, 10, 11]);
    // Un « é » pèse deux octets : treize tiennent dans quatorze octets… pas quatorze.
    expect([qrCode("é".repeat(7))!.version, qrCode("é".repeat(8))!.version]).toEqual([1, 2]);
    expect(versionFor(0)).toBe(1);
  });

  it("ne rend rien pour un texte que la plus grande version ne porte pas", () => {
    expect(qrCapacity(QR_MAX_VERSION)).toBe(2331);
    expect(qrCode("k".repeat(2331))!.version).toBe(40);
    expect(qrCode("k".repeat(2332))).toBeNull();
    expect(versionFor(2332)).toBeNull();
  });

  it("sait dessiner plus grand que nécessaire, jamais plus petit", () => {
    expect(qrCode("PECULE", { version: 5 })!.version).toBe(5);
    expect(qrCode("a".repeat(100), { version: 2 })!.version).toBe(6);
  });

  it("porte ses trois repères, ses lignes de synchronisation et son module toujours sombre, à toute version", () => {
    for (const version of [1, 2, 6, 7, 14, 21, 40]) {
      const { modules, size } = qrCode("PECULE", { version })!;
      const finder = (x: number, y: number) => [0, 1, 2, 3, 4, 5, 6].every((d) => modules[y][x + d] && modules[y + 6][x + d] && modules[y + d][x] && modules[y + d][x + 6]) && modules[y + 3][x + 3] && !modules[y + 1][x + 1];
      expect([finder(0, 0), finder(size - 7, 0), finder(0, size - 7)]).toEqual([true, true, true]);
      for (let i = 8; i < size - 8; i++) expect([modules[6][i], modules[i][6]]).toEqual([i % 2 === 0, i % 2 === 0]);
      expect(modules[size - 8][8]).toBe(true);
    }
  });
});

describe("les tables de la norme", () => {
  it("donnent à chaque version son côté, ses octets et la place de ses motifs d'alignement", () => {
    expect([1, 2, 7, 40].map(qrSize)).toEqual([21, 25, 45, 177]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 40].map(totalCodewords)).toEqual([26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 655, 3706]);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 40].map(dataCapacity)).toEqual([16, 28, 44, 64, 86, 108, 124, 154, 182, 216, 415, 2334]);
    expect([1, 2, 7, 14, 15, 32, 40].map(alignmentCenters)).toEqual([[], [6, 18], [6, 22, 38], [6, 26, 46, 66], [6, 26, 48, 70], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142, 170]]);
  });

  it("laissent à chaque version plus de place qu'à la précédente", () => {
    for (let version = 2; version <= QR_MAX_VERSION; version++) expect(qrCapacity(version)).toBeGreaterThan(qrCapacity(version - 1));
  });
});

describe("qrPath", () => {
  it("trace un rectangle par suite de modules sombres, marge comprise", () => {
    const qr = { version: 1, size: 3, mask: 0, modules: [[true, true, false], [false, false, false], [true, false, true]] };
    expect(qrPath(qr, 4)).toBe("M4 4h2v1h-2zM4 6h1v1h-1zM6 6h1v1h-1z");
    expect(qrPath(qr, 0)).toBe("M0 0h2v1h-2zM0 2h1v1h-1zM2 2h1v1h-1z");
  });

  it("couvre autant de modules que le code en a de sombres", () => {
    const qr = qrCode(TEXTS.adresse)!;
    const drawn = [...qrPath(qr).matchAll(/h(\d+)v1/g)].reduce((sum, m) => sum + Number(m[1]), 0);
    expect(drawn).toBe(qr.modules.flat().filter(Boolean).length);
  });
});
