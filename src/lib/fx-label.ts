/*
 * La ligne de change d'un achat en devise. Sur un compte tenu en euros, la banque écrit à côté du marchand ce que
 * l'achat a coûté dans sa devise et le cours appliqué : « 30,00 USD / 1 euro = 1,100000000 ». Cette ligne ne nomme
 * personne : ce n'est ni un libellé, ni un nom, ni de quoi reconnaître un marchand d'un mois à l'autre.
 *
 * Trois écritures relevées le 21/12/2026 sur de vrais libellés, d'une source à l'autre :
 * - telle que la banque l'écrit, sur la ligne du marchand ou sur la suivante, avant ou après lui
 *   (« CARTE 03/05/26 ATELIER NORD 30,00 USD / 1 euro = 1,100000000 ») ;
 * - telle qu'un libellé de Pécule la garde, ponctuation en espaces (« 30 00 Usd 1 Euro 1 100000000 ») ;
 * - seule : une source qui ne transmet que cette ligne, sans le marchand.
 * Règles pures ; rien ici ne convertit un montant (src/server/fx.ts).
 */

export type FxLine = {
  /** Ce que l'achat a coûté dans sa devise. */
  amount: number;
  /** Code de la devise, en majuscules. */
  currency: string;
  /** Combien de cette devise pour un euro. */
  rate: number;
};

/** Telle que la banque l'écrit : « 30,00 USD / 1 euro = 1,100000000 ». */
const WRITTEN = /(\d+)[.,](\d{2})\s*([A-Za-z]{3})\s*\/\s*1\s*euros?\s*=\s*(\d+)(?:[.,](\d+))?/i;
/** Telle qu'un libellé la garde, ponctuation en espaces : « 30 00 Usd 1 Euro 1 100000000 ». */
const SPACED = /(?<![\p{L}\p{N}])(\d+) (\d{2}) ([A-Za-z]{3}) 1 euros? (\d+) (\d+)(?![\p{L}\p{N}])/iu;

const found = (text: string) => WRITTEN.exec(text) ?? SPACED.exec(text);

/** La ligne de change que porte un texte (la première), ou null. */
export function fxLine(text: string | null | undefined): FxLine | null {
  const m = found((text ?? "").slice(0, 600));
  if (!m) return null;
  const amount = Number(`${m[1]}.${m[2]}`);
  const rate = Number(`${m[4]}.${m[5] ?? "0"}`);
  return Number.isFinite(amount) && Number.isFinite(rate) && rate > 0 ? { amount, currency: m[3].toUpperCase(), rate } : null;
}

/**
 * Le texte sans sa ligne de change : ce qu'il dit d'autre (le marchand, le jour d'achat), ligne par ligne. Une ligne
 * qui n'était que le change disparaît ; vide si le texte n'était que cela.
 */
export function withoutFx(text: string | null | undefined): string {
  return (text ?? "")
    .slice(0, 600)
    .split("\n")
    .map((line) => {
      let rest = line;
      // Une ligne n'en porte qu'une ; deux passes au plus, pour une écriture recopiée deux fois.
      for (let i = 0; i < 2; i++) {
        const m = found(rest);
        if (!m) break;
        rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
      }
      return rest === line ? line.trim() : rest.replace(/[ \t]+/g, " ").trim();
    })
    .filter((line, _i, all) => line || all.length === 1)
    .join("\n")
    .trim();
}

/** Le texte n'est-il qu'une ligne de change — rien qui nomme un marchand ? */
export function fxOnly(text: string | null | undefined): boolean {
  return !!fxLine(text) && !/[\p{L}\p{N}]/u.test(withoutFx(text));
}
