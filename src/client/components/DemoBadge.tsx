import { Link } from "react-router";
import { Presentation } from "lucide-react";
import { useDemo } from "../api.ts";
import { cn } from "../cn.ts";
import { t } from "../../lib/i18n.ts";

/** Petit rappel discret « Démo » (barre du haut) ; mène au réglage pour en sortir. `compact` : son pictogramme seul, quand la barre manque de place. */
export function DemoBadge({ className, compact = false }: { className?: string; compact?: boolean }) {
  if (!useDemo()) return null;
  return (
    <Link
      to="/reglages/demo"
      title={t("Mode démo : données fictives")}
      aria-label={compact ? t("Démo") : undefined}
      className={cn("demo-badge flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", className)}
    >
      <Presentation size={12} /> {!compact && t("Démo")}
    </Link>
  );
}
