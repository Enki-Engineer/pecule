import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { UserMinus } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { ask } from "./Ask.tsx";
import { t } from "../../lib/i18n.ts";
import { removalQuestion, type RemovalPreview } from "../../lib/member-removal.ts";

/**
 * Réglages → Membres : l'administrateur retire un autre membre du foyer. Un seul geste — la question dit d'abord ce
 * qui est supprimé et ce qui reste, d'après ce que le serveur sait de ce membre ; de ce qu'il garde en privé, elle ne
 * dit qu'une chose : s'il y en a.
 */
export function RemoveMember({ member }: { member: { id: number; name: string } }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      const preview = await api<RemovalPreview>(`/household/members/${member.id}/removal`);
      if (!(await ask(removalQuestion(preview), { action: t("Retirer du foyer"), danger: true }))) return;
      await api(`/household/members/${member.id}`, { method: "DELETE" });
      toast.success(t("{nom} ne fait plus partie du foyer", { nom: preview.member.name }));
      // Un geste rare, qui touche large : la liste des membres, les accords avec les banques, ce qui tenait à ses biens.
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Action impossible"));
      // Un refus dit souvent que la liste date : le membre a déjà été retiré depuis un autre appareil.
      await qc.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={remove} disabled={busy} className="press mt-2 flex items-center gap-1.5 text-sm font-medium text-muted disabled:opacity-50">
      <UserMinus size={15} /> {t("Retirer du foyer…")}
    </button>
  );
}
