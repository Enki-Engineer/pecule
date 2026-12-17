import { useQuery } from "@tanstack/react-query";
import { api } from "./api.ts";
import { ownerChoices } from "../lib/labels.ts";

/**
 * Les titulaires qu'un compte peut recevoir dans ce foyer, dans l'ordre où on les propose (`ownerChoices`) : le compte
 * commun, chaque membre, chaque autre personne du foyer, « professionnel », « autres ». `null` tant que le foyer n'est
 * pas lu. Tout écran où un titulaire se choisit passe par là — créer un compte, le régler — : pas de liste écrite sur
 * place, qui oublierait une personne du foyer.
 */
export function useOwnerChoices(): string[] | null {
  const household = useQuery({ queryKey: ["household"], queryFn: () => api<{ members: { id: number; name: string }[]; people?: string[] }>("/household"), staleTime: 3600_000 });
  // `people` : absent d'une réponse gardée sur l'appareil par une version d'avant.
  return household.data ? ownerChoices({ members: household.data.members.map((m) => m.name), others: household.data.people ?? [] }) : null;
}

/** Les mêmes pour un formulaire qui crée un compte : avant que le foyer soit lu, ceux que tout foyer a. */
export const useNewAccountOwners = (): string[] => useOwnerChoices() ?? ownerChoices({ members: [] });
