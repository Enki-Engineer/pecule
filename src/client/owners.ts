import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import { ownerChoices } from "../lib/labels.ts";

/**
 * Les titulaires qu'un compte peut recevoir dans ce foyer, dans l'ordre où on les propose (`ownerChoices`) : le compte
 * commun, chaque membre, chaque autre personne du foyer, « professionnel », « autres ». `null` tant que le foyer n'est
 * pas lu. Tout écran où un titulaire se choisit passe par là — créer un compte, le régler — : pas de liste écrite sur
 * place, qui oublierait une personne du foyer.
 */
/** Le foyer tel que ses réglages le décrivent : ses membres, et les autres personnes qu'il déclare. Lu une fois, par tous. */
const useHousehold = () => useQuery({ queryKey: ["household"], queryFn: () => api<{ members: { id: number; name: string }[]; people?: string[] }>("/household"), staleTime: 3600_000 });

export function useOwnerChoices(): string[] | null {
  const household = useHousehold();
  // `people` : absent d'une réponse gardée sur l'appareil par une version d'avant.
  return household.data ? ownerChoices({ members: household.data.members.map((m) => m.name), others: household.data.people ?? [] }) : null;
}

/** Les mêmes pour un formulaire qui crée un compte : avant que le foyer soit lu, ceux que tout foyer a. */
export const useNewAccountOwners = (): string[] => useOwnerChoices() ?? ownerChoices({ members: [] });

/** Un membre du foyer, pour ce qui se répartit entre eux : la part de chacun dans un bien ou un crédit commun. */
export type Member = { id: number; name: string };

/**
 * Les membres du foyer, dans leur ordre. Avant que le foyer soit lu, ceux que l'on connaît déjà (`known` : ceux d'une
 * répartition enregistrée) — une feuille ouverte sur un bien réparti montre ses champs sans attendre.
 */
export function useMembers(known?: Member[] | null): Member[] {
  const household = useHousehold();
  return household.data?.members.map((m) => ({ id: m.id, name: m.name })) ?? known ?? [];
}
