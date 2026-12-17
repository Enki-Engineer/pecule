import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "./api.ts";
import { t } from "../lib/i18n.ts";
import type { BackupSettings as AutoSettings } from "../lib/backup-plan.ts";

/*
 * Ce que l'écran sait des sauvegardes (`GET /api/backup/info`, administrateur seulement), et le geste « Écrire une
 * sauvegarde maintenant » : Réglages → Sauvegardes le porte, et la fiche du retrait d'un membre le propose avant un
 * geste qui ne se défait pas.
 */

export type Archive = { name: string; octets: number; at: number; kind: "auto" | "migration" | "autre" };

export type BackupInfo = {
  tables: number;
  octets: number;
  operations: number;
  factures: number;
  documents: number;
  running: boolean;
  /** `at` : instant de la dernière sauvegarde téléchargée (millisecondes). */
  last: { at: number; by: string | null; octets: number | null } | null;
  /** Sauvegardes automatiques : réglage, dernier résultat, écriture en cours, dossier et archives du serveur. */
  auto: AutoSettings;
  state: { ok: { at: string; name: string; octets: number } | null; echec: { at: string; raison: string } | null };
  /** Clé de chiffrement de l'installation (sa moitié publique), quand elle est créée. */
  key: { recipient: string } | null;
  destination: object | null;
  autoRunning: boolean;
  dir: string;
  archives: Archive[];
  /** Instant de la dernière sauvegarde de toute sorte — téléchargée, automatique, d'avant une mise à jour (millisecondes). */
  latest?: number | null;
};

/**
 * Écrire une sauvegarde sur le serveur à la demande, et en suivre la fin. L'écriture se suit en relisant l'état :
 * elle peut durer plusieurs minutes. `asked` : le dernier résultat connu au moment du clic — tant qu'il n'a pas
 * changé, la sauvegarde demandée n'est pas finie. `ended` : comment a fini celle qu'on a demandée d'ici.
 */
export function useBackupNow(enabled = true) {
  const qc = useQueryClient();
  const [asked, setAsked] = useState<string | null>(null);
  const [ended, setEnded] = useState<"ok" | "echec" | null>(null);
  const info = useQuery({ queryKey: ["backup-info"], queryFn: () => api<BackupInfo>("/backup/info"), enabled, refetchInterval: (q) => (asked !== null || q.state.data?.autoRunning ? 3000 : false) });
  const d = info.data;
  const running = d?.autoRunning === true;
  const outcome = d ? `${d.state.ok?.at ?? ""}|${d.state.echec?.at ?? ""}` : null;

  useEffect(() => {
    if (asked === null || !d || running || outcome === asked) return;
    setAsked(null);
    // Un échec plus récent que la dernière réussite : c'est lui, le résultat de cette sauvegarde.
    if (d.state.echec && d.state.echec.at > (d.state.ok?.at ?? "")) {
      setEnded("echec");
      toast.error(t("La sauvegarde n'a pas abouti : {raison}", { raison: d.state.echec.raison }));
    } else {
      setEnded("ok");
      toast.success(t("Sauvegarde terminée"));
    }
  }, [asked, d, running, outcome]);

  const run = useMutation({
    mutationFn: () => api("/backup/run", { method: "POST" }),
    onMutate: () => {
      setEnded(null);
      setAsked(outcome ?? "");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["backup-info"] }),
    onError: (e) => {
      setAsked(null);
      toast.error(e instanceof Error ? e.message : t("Sauvegarde impossible"));
    },
  });

  return { info: d, busy: running || asked !== null || run.isPending, run: () => run.mutate(), ended };
}
