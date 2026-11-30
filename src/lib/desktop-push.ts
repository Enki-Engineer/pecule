/*
 * Notifications de l'appli de bureau. Sa fenêtre ne reçoit pas les notifications web : l'appli s'inscrit comme un
 * appareil du membre, sous une adresse à elle, et le serveur garde pour elle ce qu'il aurait envoyé — une courte
 * file, que l'appli relève tant qu'elle tourne et affiche par le centre de notifications de l'ordinateur
 * (`bureau/src-tauri/src/notifications.rs`). Règles pures : l'adresse d'un tel appareil, et la file.
 */

/** Ce qui précède l'identifiant de l'ordinateur dans l'adresse de son abonnement (`push_subscriptions.endpoint`). */
export const DESKTOP_PUSH_SCHEME = "pecule-bureau://";

/** L'identifiant que l'appli s'est tiré (32 chiffres hexadécimaux), ou rien s'il n'en a pas la forme. */
export const asDesktopDevice = (value: unknown): string | null => (typeof value === "string" && /^[0-9a-f]{32}$/.test(value) ? value : null);

export const desktopEndpoint = (device: string): string => `${DESKTOP_PUSH_SCHEME}${device}`;
export const isDesktopEndpoint = (endpoint: string): boolean => endpoint.startsWith(DESKTOP_PUSH_SCHEME) && asDesktopDevice(endpoint.slice(DESKTOP_PUSH_SCHEME.length)) !== null;

/** Une notification gardée pour l'appli ; `id` croît d'une notification à la suivante. */
export type QueuedNotification = { id: number; title: string; body: string; url: string };
/** La file d'un appareil : `last` est le numéro de la dernière notification qu'elle a reçue, gardée ou non. */
export type DesktopQueue = { last: number; items: QueuedNotification[] };

/** Ce qu'une file garde au plus : une appli restée fermée longtemps ne retrouve que les dernières. */
export const DESKTOP_QUEUE_MAX = 20;

export const emptyQueue = (): DesktopQueue => ({ last: 0, items: [] });

/** Une file relue de la base, ou une file vide si ce qui est gardé n'en a pas la forme. */
export function asQueue(value: unknown): DesktopQueue {
  const v = value as Partial<DesktopQueue> | null;
  if (!v || typeof v !== "object" || !Number.isInteger(v.last) || !Array.isArray(v.items)) return emptyQueue();
  const items = v.items.filter((n): n is QueuedNotification => !!n && Number.isInteger(n.id) && typeof n.title === "string" && typeof n.body === "string" && typeof n.url === "string");
  return { last: Math.max(v.last!, ...items.map((n) => n.id), 0), items: items.slice(-DESKTOP_QUEUE_MAX) };
}

/** La file après une notification de plus. Le lien ne mène que dans Pécule : sinon, à l'accueil. */
export function queued(queue: DesktopQueue, message: { title: string; body: string; url?: string }): DesktopQueue {
  const id = queue.last + 1;
  const url = message.url && /^\/(?!\/)[^\s\\]*$/.test(message.url) && !message.url.includes("..") ? message.url.slice(0, 200) : "/";
  return { last: id, items: [...queue.items, { id, title: message.title.slice(0, 200), body: message.body.slice(0, 400), url }].slice(-DESKTOP_QUEUE_MAX) };
}

/**
 * Ce que l'appli n'a pas encore montré : tout ce qui suit `after`, le numéro de la dernière qu'elle a relevée. Une
 * appli qui relève pour la première fois (`after` absent) ne reçoit rien de ce qui est déjà en file : elle ne
 * rattrape pas ce qui a précédé son inscription.
 */
export function pendingAfter(queue: DesktopQueue, after: number | null): { notifications: QueuedNotification[]; last: number } {
  // Un numéro plus grand que le dernier : la file a été refaite (sauvegarde restaurée) — on repart de son état.
  const from = after === null || after > queue.last ? queue.last : after;
  return { notifications: queue.items.filter((n) => n.id > from), last: queue.last };
}
