import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, KeyRound } from "lucide-react";
import { api } from "../api.ts";
import { useDesktop } from "../desktop.ts";
import { Card } from "./ui.tsx";
import { reconnectScreen, reconnectSignature, type ReconnectItem } from "../../lib/reconnect.ts";
import { t } from "../../lib/i18n.ts";

/** Sur cet appareil : la liste que le membre a déjà vue et remise à plus tard (sa signature). */
const SEEN_KEY = "pecule-reconnecter-vu";

/** Ce qu'il y a à redonner pour un service, en mots. */
export function reconnectLabel(item: ReconnectItem, desktop: boolean): { name: string; what: string } {
  switch (item.kind) {
    case "banque":
      return { name: "Enable Banking", what: t("la clé de l'application du foyer") };
    case "banque-perso":
      return { name: "Enable Banking", what: t("la clé de ton application") };
    case "ia":
      return { name: t("Intelligence artificielle"), what: t("la clé du fournisseur") };
    case "voix":
      return { name: t("Mode vocal"), what: t("la clé du service de voix") };
    case "coinstats":
      return { name: "CoinStats", what: t("la clé du service") };
    case "coingecko":
      return { name: "CoinGecko", what: t("la clé du service") };
    case "stockage":
      return { name: desktop ? t("Copie des sauvegardes hors de cet ordinateur") : t("Copie des sauvegardes hors du serveur"), what: t("le secret du stockage") };
    case "crypto":
      return { name: item.name ?? t("Compte crypto"), what: t("à retirer, puis à ajouter de nouveau") };
  }
}

/**
 * « À reconnecter » : les services dont la clé ne s'ouvre pas sur cette installation — ce qui arrive après une
 * sauvegarde restaurée ailleurs. Rien tant qu'il n'y a rien à redonner. `dismissible` : sur l'accueil, le rappel se
 * remet à plus tard, appareil par appareil ; il revient si la liste change, et reste dans les réglages.
 */
export function ReconnectCard({ dismissible = false }: { dismissible?: boolean }) {
  const desktop = useDesktop();
  const list = useQuery({ queryKey: ["reconnect"], queryFn: () => api<{ items: ReconnectItem[] }>("/reconnect"), staleTime: 60_000 });
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY));
  const items = list.data?.items ?? [];
  if (!items.length) return null;
  const signature = reconnectSignature(items);
  if (dismissible && seen === signature) return null;
  const later = () => {
    localStorage.setItem(SEEN_KEY, signature);
    setSeen(signature);
  };
  return (
    <section data-reconnect>
      <Card className="p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bg text-ink">
            <KeyRound size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">{t("À reconnecter")}</h2>
            <p className="mt-0.5 text-sm text-muted">
              {desktop
                ? t("Ces clés viennent d'une sauvegarde faite sur une autre installation : elles y sont restées fermées, et rien ne les ouvre ici. Redonne-les pour que ces services reprennent — tes comptes, ton historique et tes accords, eux, sont bien là.")
                : t("Ces clés ne s'ouvrent pas sur cette installation — c'est ce qui arrive après une sauvegarde restaurée ailleurs, ou quand le secret du serveur a changé. Redonne-les pour que ces services reprennent — tes comptes, ton historique et tes accords, eux, sont bien là.")}
            </p>
          </div>
        </div>
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {items.map((item) => {
            const label = reconnectLabel(item, desktop);
            return (
              <li key={`${item.kind}:${item.name ?? ""}`}>
                <Link to={reconnectScreen(item.kind)} className="press flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{label.name}</span>
                    <span className="text-muted"> — {label.what}</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
        {dismissible && (
          <button type="button" onClick={later} className="press mt-2 text-sm font-medium text-muted underline underline-offset-2">
            {t("Plus tard")}
          </button>
        )}
      </Card>
    </section>
  );
}
