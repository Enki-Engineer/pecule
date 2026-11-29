import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { closeReview, useAccounts, useAiReady, useMe } from "../api.ts";
import { askAssistant, reviewQuestion } from "../assistantBus.ts";
import { Card } from "./ui.tsx";
import { mainButton } from "./Connector.tsx";
import { firstReviewDue } from "../../lib/onboarding.ts";
import { t } from "../../lib/i18n.ts";

/**
 * « Faire le point avec l'assistant » : le premier bilan d'un nouveau membre, proposé sur l'accueil et le tableau de
 * bord dès que ses comptes sont arrivés et que le foyer a une IA (`firstReviewDue`). La carte prépare la demande dans
 * le champ de l'assistant — c'est le membre qui l'envoie —, puis ne revient plus, sur aucun de ses appareils ; la
 * fermer vaut de même. La demande reste dans les actions de l'assistant, pour qui veut refaire le point.
 * Un foyer installé avant cette carte ne la voit pas : le serveur ne l'annonce qu'à une première connexion.
 */
export function FirstReview() {
  const qc = useQueryClient();
  const user = useMe().data?.user;
  const accounts = useAccounts();
  const expected = user?.review === true && user.demo !== true;
  // L'état de l'IA ne se demande que pour un membre que le bilan attend.
  const ai = useAiReady(expected);
  if (!user || !firstReviewDue(user, ai === true, accounts.data?.accounts.length ?? 0)) return null;
  const start = () => {
    closeReview(qc, user.id);
    askAssistant(reviewQuestion());
  };
  const close = () => {
    closeReview(qc, user.id);
    toast.message(t("Tu retrouves « Faire le point sur mes comptes » dans les actions de l'assistant."));
  };
  return (
    <section data-premier-bilan>
      <Card className="relative p-4">
        <button type="button" onClick={close} aria-label={t("Fermer")} className="press absolute right-2 top-2 grid size-9 place-items-center rounded-full text-muted">
          <X size={17} />
        </button>
        <div className="flex items-start gap-3 pr-8">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
            <Sparkles size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">{t("Faire le point avec l'assistant")}</h2>
            <p className="mt-0.5 text-sm text-muted">{t("Tes comptes sont là. L'assistant regarde tes revenus, ce qui revient chaque mois et ce qui reste à classer, puis te propose par où commencer. Rien n'est écrit sans ta confirmation.")}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={start} className={mainButton}>
            {t("Faire le point")}
          </button>
          <span className="text-xs text-muted">{t("La demande s'écrit dans le champ de l'assistant : tu l'envoies quand tu veux.")}</span>
        </div>
      </Card>
    </section>
  );
}
