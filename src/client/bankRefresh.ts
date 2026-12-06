import { toast } from "sonner";
import { useSync, useSyncing } from "./api.ts";
import { t, tn } from "../lib/i18n.ts";

/**
 * Synchroniser les banques et dire ce qui est arrivé : le bouton de la barre du haut, et « Synchroniser les banques »
 * du menu de l'appli de bureau — le même geste, la même réponse. `syncing` vaut pour une synchronisation lancée
 * d'où que ce soit : le bouton tourne aussi quand c'est le menu qui l'a demandée, et une seconde n'est pas lancée
 * par-dessus.
 */
export function useBankRefresh(): { refresh: () => Promise<void>; syncing: boolean } {
  const sync = useSync();
  const syncing = useSyncing();
  async function refresh() {
    if (syncing) return;
    try {
      const r = await sync.mutateAsync();
      toast.success(r.inserted ? tn("{n} nouvelle opération", "{n} nouvelles opérations", r.inserted) : t("Tout est à jour"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Synchronisation impossible"));
    }
  }
  return { refresh, syncing };
}
