import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { ask } from "./Ask.tsx";
import { t } from "../../lib/i18n.ts";
import { handOverQuestion } from "../../lib/member-role.ts";

/**
 * Réglages → Membres : l'administrateur passe son rôle à un autre membre, et redevient un membre comme les autres.
 * C'est ce qui lui permet de quitter le foyer — un administrateur ne se retire pas — ou de confier l'installation à
 * quelqu'un d'autre. Une question dit ce qui change pour l'un et pour l'autre ; elle compte les jetons
 * d'administration qu'il a créés, qui cessent de fonctionner.
 */
export function HandOverAdmin({ member }: { member: { id: number; name: string } }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function handOver() {
    setBusy(true);
    try {
      // Ses jetons, s'il en a : la question n'en parle que là. Une lecture qui échoue ne retient pas le geste.
      const mine = await api<{ tokens: unknown[] }>("/connections/admin-tokens").catch(() => ({ tokens: [] }));
      if (!(await ask(handOverQuestion(member.name, mine.tokens.length), { action: t("Passer le rôle"), danger: true }))) return;
      await api(`/household/members/${member.id}/admin`, { method: "POST" });
      toast.success(t("{nom} est maintenant administrateur", { nom: member.name }));
      // Tout ce que l'écran montre à l'administrateur seul change de main : tout se relit.
      await qc.invalidateQueries();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Action impossible"));
      // Un refus dit souvent que l'écran date : le rôle a déjà été passé depuis un autre appareil.
      await qc.invalidateQueries();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={handOver} disabled={busy} className="press flex items-center gap-1.5 text-sm font-medium text-muted disabled:opacity-50">
      <ShieldCheck size={15} /> {t("Passer mon rôle d'administrateur…")}
    </button>
  );
}
