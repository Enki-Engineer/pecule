import { LEAVING_GRACE_MS, anotherVersion, canReload } from "../lib/reload.ts";

/*
 * Morceau de code introuvable (une nouvelle version a été déployée pendant que l'appli était ouverte) :
 * la page est rechargée une fois, elle repart sur la nouvelle version au même endroit. Seulement si le serveur sert
 * bien une autre version : un chargement coupé par la page qui s'en va n'est pas un morceau disparu (src/lib/reload.ts).
 */

const KEY = "pecule.recharge";

/** Recharge la page si c'est utile (en ligne, pas déjà tenté à l'instant). Vrai si le rechargement est lancé. */
export function reloadForNewVersion(): boolean {
  let last: number | null = null;
  try {
    const stored = sessionStorage.getItem(KEY);
    last = stored ? Number(stored) : null;
  } catch {
    // Stockage refusé (navigation privée) : on ne sait pas si on a déjà essayé, donc on n'essaie pas.
    return false;
  }
  if (!canReload(last, Date.now(), navigator.onLine)) return false;
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** Le serveur sert-il une autre version que celle de cette page ? Faux quand on ne peut pas le savoir. */
async function anotherVersionServed(): Promise<boolean> {
  const running = document.querySelector('script[type="module"][src]')?.getAttribute("src") ?? null;
  if (!running) return false;
  const page = await fetch("/", { cache: "no-store", headers: { accept: "text/html" } });
  return page.ok && anotherVersion(await page.text(), running);
}

/**
 * Charge un morceau de code dont l'écran a besoin maintenant. S'il manque parce que le serveur sert une autre
 * version, la page se recharge : la promesse reste alors en attente (l'écran garde son squelette jusqu'au
 * rechargement). Sinon son chargement a été coupé — par la page qui s'en va, par le réseau — : on ne recharge pas, ce
 * qui retiendrait sur place une page en train de partir, et l'erreur remonte au garde-fou de l'écran, après avoir
 * laissé à cette page le temps de partir. Le redemander ne servirait à rien : la fenêtre de l'appli pour Mac
 * (WebKit) retient l'échec d'un morceau de code et le rend sans rien redemander au serveur (relevé le 05/12/2026).
 */
export const loadChunk = <T,>(load: () => Promise<T>): Promise<T> =>
  load().catch(async (e: unknown) => {
    if ((await anotherVersionServed().catch(() => false)) && reloadForNewVersion()) return new Promise<T>(() => {});
    await new Promise((resolve) => setTimeout(resolve, LEAVING_GRACE_MS));
    throw e;
  });
