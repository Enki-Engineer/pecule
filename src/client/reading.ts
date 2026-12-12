import { useSyncExternalStore } from "react";
import { api } from "./api.ts";
import type { BatchList } from "./importer.ts";
import { FLASH_MS } from "../lib/reading.ts";

/*
 * La lecture d'un document, côté écran : l'éclat du pourtour à l'instant où un dépôt est pris, et les imports dont
 * on suit la lecture d'où qu'on soit — elle se fait sur le serveur, on peut quitter l'écran. Ce qui se voit est dans
 * components/Reading.tsx, les règles pures dans src/lib/reading.ts.
 */

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/* ---------- L'éclat du pourtour ---------- */

/** L'instant du dernier éclat : l'écran le rejoue quand il change. */
let flashedAt = 0;

/**
 * Un dépôt vient d'être pris : le pourtour de l'écran s'éclaire, une fois. Redit pendant que l'éclat dure — un même
 * dépôt passe par plusieurs mains, la fenêtre puis le Coffre —, il ne rejoue rien.
 */
export function flashDrop(): void {
  const now = Date.now();
  if (now - flashedAt < FLASH_MS) return;
  flashedAt = now;
  tell();
}
export const useDropFlash = (): number => useSyncExternalStore(subscribe, () => flashedAt);

/* ---------- Les lectures suivies ---------- */

/** Gardé le temps de l'onglet : une page rechargée pendant une lecture en annonce encore la fin. */
const KEY = "pecule:lectures";
const MAX = 12;

/** Les imports suivis, et l'instant depuis lequel chacun l'est : une réponse plus ancienne ne dit rien de lui. */
type Watched = ReadonlyMap<number, number>;

function kept(): Watched {
  try {
    const ids: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return new Map(Array.isArray(ids) ? ids.filter((id): id is number => Number.isInteger(id) && id > 0).slice(-MAX).map((id) => [id, 0]) : []);
  } catch {
    return new Map();
  }
}
let watched: Watched = kept();

function keep(next: Map<number, number>): void {
  watched = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...next.keys()]));
  } catch {
    /* Sans stockage (navigation privée stricte), le suivi ne tient que jusqu'au rechargement. */
  }
  tell();
}

/** Suit la lecture de cet import : sa fin sera dite, où que l'on soit alors (components/Reading.tsx, `ImportWatch`). */
export function watchBatch(id: number): void {
  if (watched.has(id)) return;
  const next = new Map([...watched].slice(-(MAX - 1)));
  next.set(id, Date.now());
  keep(next);
}
export function unwatchBatch(id: number): void {
  if (!watched.has(id)) return;
  const next = new Map(watched);
  next.delete(id);
  keep(next);
}
export const useWatchedBatches = (): Watched => useSyncExternalStore(subscribe, () => watched);

/** La liste des imports : la même demande pour le Coffre et pour le suivi des lectures, qui partagent sa réponse. */
export const importsQuery = { queryKey: ["imports"], queryFn: () => api<BatchList>("/imports") };
