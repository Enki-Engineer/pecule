import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, useMe } from "./api.ts";
import { NOTICE_LATER_KEY, NOTICE_SAID_KEY, type UpdateNotice } from "../lib/update-notice.ts";

/*
 * L'annonce d'une version plus récente (règles : src/lib/update-notice.ts) : ce que le serveur en dit à ce membre,
 * depuis cette fenêtre, et ce que l'appareil en retient — la version remise à plus tard, celle déjà dite une fois.
 * Jamais demandée en démo : tout ce qui touche aux mises à jour y est fermé.
 */

/** Ce que le serveur annonce ; `null` tant qu'il n'y a rien à dire (ou pas encore de réponse). */
export function useUpdateNotice(): UpdateNotice | null {
  const user = useMe().data?.user;
  const notice = useQuery({
    queryKey: ["update-notice"],
    queryFn: () => api<{ notice: UpdateNotice | null }>("/updates/notice"),
    enabled: !!user && !user.demo,
    // Le serveur ne pose la question qu'une fois par jour : inutile de la lui redemander souvent.
    staleTime: 10 * 60_000,
    refetchInterval: 60 * 60_000,
    // Un serveur d'avant cette annonce, le temps d'une mise en ligne : pas de nouvel essai, pas de bruit.
    retry: false,
  });
  return notice.data?.notice ?? null;
}

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
let later = localStorage.getItem(NOTICE_LATER_KEY);

/** La version remise à plus tard sur cet appareil. */
export const useNoticeLater = (): string | null => useSyncExternalStore(subscribe, () => later);

/** « Plus tard » : cette version ne s'annonce plus sur cet appareil ; la suivante, si. */
export function postponeNotice(version: string) {
  later = version;
  localStorage.setItem(NOTICE_LATER_KEY, version);
  for (const l of listeners) l();
}

/** Cette version a-t-elle déjà été dite une fois sur cet appareil — par sa carte, ou par son message ? */
export const noticeSaid = (version: string): boolean => localStorage.getItem(NOTICE_SAID_KEY) === version;
export const sayNotice = (version: string) => localStorage.setItem(NOTICE_SAID_KEY, version);
