import { useQuery } from "@tanstack/react-query";
import { api } from "../api.ts";

/**
 * `debitAccountId` : le compte qui sera prélevé, quand un relevé passé de la carte le désigne (`debitAccountName` : son
 * nom). `held` : la part de l'encours que la banque a autorisée sans l'avoir encore écrite — déjà comprise dans
 * `amount` et dans `count`.
 */
export type CardRow = {
  accountId: string;
  name: string;
  tail: string | null;
  debitAccountId?: string | null;
  debitAccountName?: string | null;
  outstanding: { amount: number; debitDate: string | null; count: number; held?: { amount: number; count: number } };
};

/**
 * Encours des cartes à débit différé : ce qui sera prélevé à la prochaine échéance, autorisations en cours comprises.
 * Lu à la banque quand une connexion le donne, sinon fait des achats en attente de la carte — la démo en a une.
 */
export const useCardOutstanding = () => useQuery({ queryKey: ["bank", "cards"], queryFn: () => api<{ cards: CardRow[] }>("/cards"), staleTime: 10 * 60_000 });

/** Total de l'encours, toutes cartes confondues : ce qui sortira des comptes à la prochaine échéance (négatif), et quand. */
export function useOutstandingTotal(): { total: number; debitDate: string | null; count: number } | null {
  const cards = useCardOutstanding().data?.cards ?? [];
  if (!cards.length) return null;
  const dates = cards.map((c) => c.outstanding.debitDate).filter((d): d is string => !!d).sort();
  return { total: Math.round(cards.reduce((s, c) => s + c.outstanding.amount, 0) * 100) / 100, debitDate: dates[0] ?? null, count: cards.reduce((s, c) => s + c.outstanding.count, 0) };
}
