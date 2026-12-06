import { useEffect, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { SHELL_BADGE_EVENT, shellBadgeAble, shellNote, useShellBadgeAble } from "./desktop.ts";
import { badgeCount, badgeStale } from "../lib/desktop.ts";

/*
 * La pastille de l'icône de l'appli de bureau (celle du Dock, sur Mac) : le nombre de lignes de « À traiter », tel que
 * le tableau de bord les montre — ce que le membre a coupé ou remis à plus tard n'y compte pas. La fenêtre dit qu'elle
 * sait la porter (`useShellBadgeAble`), la page dit le nombre, et rien d'autre : ni montant, ni libellé. Réglage de
 * l'appareil, allumé d'origine (Réglages → Cet appareil).
 */

const KEY = "pecule.pastille";
const listeners = new Set<() => void>();
let wanted = localStorage.getItem(KEY) !== "0";

export const badgeWanted = () => wanted;

export function setBadgeWanted(next: boolean) {
  if (next === wanted) return;
  wanted = next;
  if (next) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, "0");
  for (const l of listeners) l();
}

export const useBadgeWanted = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    badgeWanted,
  );

const KEY_ATTENTION = ["dashboard", "attention"];

/**
 * Dit à la fenêtre de l'appli de bureau combien de lignes « À traiter » porte. Sans geste de la personne : par
 * `shellNote`, jamais par une navigation. La même requête que la carte du tableau de bord (sa clé, son adresse) :
 * classer une opération ou cocher une tâche la rafraîchit, et la pastille suit. Une page qui arrive la relit, même
 * gardée à l'instant sur l'appareil. Entre-temps, c'est la fenêtre qui donne le rythme : elle redit chaque minute
 * qu'elle porte une pastille, et la liste est relue quand elle date (`badgeStale`). Un minuteur de la page n'y suffirait pas — fenêtre fermée, le système les ralentit à sa guise, et
 * c'est justement là que la pastille sert.
 */
export function useShellBadge(): void {
  const able = useShellBadgeAble();
  const on = useBadgeWanted() && able;
  const qc = useQueryClient();
  const attention = useQuery({
    queryKey: KEY_ATTENTION,
    queryFn: () => api<{ items?: unknown[] }>("/attention"),
    staleTime: 60_000,
    enabled: on,
  });
  // Une page qui arrive relit sa liste. Ce que l'appareil garde de la page d'avant (« ouverture instantanée ») dit
  // d'abord son nombre, puis celui du serveur le remplace : sans cela, une liste gardée depuis moins d'une minute
  // passerait pour fraîche, et la fenêtre rechargée redirait le nombre d'avant. (Une lecture déjà partie sert.)
  useEffect(() => {
    if (on) void qc.refetchQueries({ queryKey: KEY_ATTENTION }, { cancelRefetch: false });
  }, [on, qc]);
  useEffect(() => {
    if (!on) return;
    const onTick = () => {
      if (badgeStale(qc.getQueryState(KEY_ATTENTION)?.dataUpdatedAt, Date.now())) void qc.refetchQueries({ queryKey: KEY_ATTENTION });
    };
    window.addEventListener(SHELL_BADGE_EVENT, onTick);
    return () => window.removeEventListener(SHELL_BADGE_EVENT, onTick);
  }, [on, qc]);
  // Une réponse gardée sur l'appareil peut dater d'avant `items` : lue avec un repli, comme la carte.
  const count = badgeCount(able, on, attention.data ? (attention.data.items ?? []) : undefined);
  useEffect(() => {
    if (count != null) shellNote("pastille", { n: count });
  }, [count]);
  // La coquille s'en va (déconnexion) : il n'y a plus rien à signaler de ce membre.
  useEffect(
    () => () => {
      if (shellBadgeAble()) shellNote("pastille", { n: 0 });
    },
    [],
  );
}
