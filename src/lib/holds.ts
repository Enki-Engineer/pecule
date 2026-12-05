/*
 * Autorisations en cours : les paiements que la banque a autorisés sans les avoir encore écrits — d'ordinaire un achat
 * par carte du jour ou de la veille. Ce ne sont pas des opérations : ni date d'écriture, ni référence définitive, un
 * montant qui peut encore changer. Elles vivent à part (table `bank_holds`), ne sont ni classées ni comptées dans les
 * dépenses, et s'effacent quand la banque écrit l'achat, qui arrive alors comme une opération. Règles pures ; le
 * serveur lit et écrit (src/server/holds.ts).
 */

/**
 * Une autorisation que la banque n'annonce plus depuis ce nombre de jours n'est plus montrée : la lecture de la banque
 * est en panne (accord expiré), et l'achat a sans doute été écrit entre-temps.
 */
export const HOLD_FRESH_DAYS = 7;

/** Ce qu'une lecture de la banque annonce pour un compte ; `card` : c'est le compte d'une carte. */
export type HeldAccount<T> = { accountId: string; card: boolean; holds: T[] };

/**
 * Les autorisations à garder pour chaque compte lu. La banque recopie sur le compte courant l'annonce d'un achat fait
 * avec une carte dont elle montre aussi le compte (une carte à débit différé) : la même référence, deux fois. La
 * copie n'est pas gardée — l'achat partira avec le relevé de la carte, pas du compte ce jour-là. `onCards` : les
 * références que portent les cartes restées hors de cette lecture.
 */
export function ownHolds<A extends HeldAccount<{ key: string }>>(accounts: A[], onCards: Iterable<string> = []): A[] {
  const cards = new Set(onCards);
  for (const a of accounts) if (a.card) for (const h of a.holds) cards.add(h.key);
  return accounts.map((a) => (a.card ? a : { ...a, holds: a.holds.filter((h) => !cards.has(h.key)) }));
}

/**
 * Identifiant de chaque autorisation d'un compte : le préfixe du compte et sa référence. Deux paiements que rien ne
 * distingue (même jour, même montant, même enseigne, sans référence de la banque) restent deux lignes : le second
 * porte son rang.
 */
export function holdIds(prefix: string, keys: string[]): string[] {
  const seen = new Map<string, number>();
  return keys.map((key) => {
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return `${prefix}${key}`.slice(0, n > 1 ? 150 : 160) + (n > 1 ? `#${n}` : "");
  });
}

/** Somme et nombre d'une liste d'autorisations (la somme est négative : ce sont des paiements). */
export function heldTotal(holds: { amount: number }[]): { amount: number; count: number } {
  return { amount: Math.round(holds.reduce((s, h) => s + h.amount, 0) * 100) / 100, count: holds.length };
}

/** Le lieu d'un paiement, que la banque écrit en capitales : « SAINT-NAZAIRE » → « Saint-Nazaire ». */
export const placeName = (raw: string): string =>
  raw
    .trim()
    .toLowerCase()
    .replace(/(^|[\s\-'’])\p{L}/gu, (c) => c.toUpperCase());
