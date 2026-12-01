import { useEffect, useState } from "react";
import { api } from "./api.ts";
import { useShell, useShellNotifications } from "./desktop.ts";
import { desktopEndpoint } from "../lib/desktop-push.ts";

/** Ce navigateur sait-il recevoir des notifications web ? */
export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/**
 * Cet appareil reçoit-il les notifications de Pécule ? Vrai, faux, ou `null` tant qu'on ne le sait pas — et pour de
 * bon quand on ne peut pas le savoir (un navigateur sans notifications web, une fenêtre de l'appli de bureau qui n'a
 * pas dit son nom) : l'écran qui s'en sert n'affirme alors rien. L'abonnement se lit sur l'appareil — celui du
 * navigateur, ou l'adresse de l'appli de bureau —, et ne compte que si le serveur le connaît encore.
 */
export function useDevicePush(enabled: boolean): boolean | null {
  const shell = useShell();
  const { device } = useShellNotifications();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const known = (endpoint: string) => api<{ subscription: unknown }>("/push/status", { method: "POST", json: { endpoint } }).then((r) => r.subscription != null);
    const read: Promise<boolean | null> = shell
      ? device
        ? known(desktopEndpoint(device))
        : Promise.resolve(null)
      : pushSupported()
        ? navigator.serviceWorker.ready.then((reg) => reg.pushManager.getSubscription()).then((sub) => (sub ? known(sub.endpoint) : false))
        : Promise.resolve(null);
    read
      .then((value) => {
        if (live) setOn(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled, shell, device]);
  return on;
}
