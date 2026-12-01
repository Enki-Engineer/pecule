import type { ReactNode } from "react";
import { FileUp, Landmark, PenLine } from "lucide-react";
import { useDemo } from "../api.ts";
import { EmptyAction, EmptyState } from "./EmptyState.tsx";
import { t } from "../../lib/i18n.ts";

/**
 * Le foyer n'a encore aucun compte : l'écran qui en vit (opérations, soldes à venir) ne dit pas « rien », il dit les
 * trois façons d'en avoir un — relier sa banque, importer le fichier qu'elle exporte, tenir le compte à la main.
 * Aucune des trois ne demande une IA.
 */
export function NoAccounts({ title, children }: { title: string; children: ReactNode }) {
  const demo = useDemo();
  return (
    <EmptyState
      icon={Landmark}
      title={title}
      help="sources-de-donnees"
      actions={
        <>
          <EmptyAction icon={Landmark} label={t("Relier une banque")} to="/reglages/connexions?c=banque" />
          <EmptyAction quiet icon={FileUp} label={t("Importer un fichier")} to="/reglages/connexions?c=fichiers" />
          {/* En démo, les comptes sont ceux de la famille fictive : pas de compte à tenir soi-même. */}
          {!demo && <EmptyAction quiet icon={PenLine} label={t("Tenir un compte à la main")} to="/reglages/connexions?c=manuel" />}
        </>
      }
    >
      {children}
    </EmptyState>
  );
}
