import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, BellOff, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "../api.ts";
import { shellAction, shellOnLinux, shellOnWindows, useDesktop, useShell, useShellClosing, useShellNotifications } from "../desktop.ts";
import { desktopEndpoint } from "../../lib/desktop-push.ts";
import { Card } from "./ui.tsx";
import { dateFr } from "../format.ts";
import { t } from "../../lib/i18n.ts";
import { Switch } from "./SettingsSection.tsx";

/*
 * Notifications de cet appareil : activation (permission + abonnement Web Push), choix des alertes,
 * seuil de solde bas, essai, dernières notifications envoyées. Sur l'iPhone, il faut l'appli
 * installée sur l'écran d'accueil (iOS 16.4 ou plus).
 */

type Prefs = Record<string, boolean | number | undefined> & { lowBalance?: number };
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const b64 = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const deviceName = () => (isIos() ? "iPhone" : /Mac/.test(navigator.userAgent) ? "Mac" : /Android/.test(navigator.userAgent) ? "Android" : t("Ordinateur"));

export function NotificationsSettings() {
  const key = useQuery({ queryKey: ["push-key"], queryFn: () => api<{ publicKey: string; types: Record<string, string> }>("/push/key"), staleTime: Infinity });
  const recent = useQuery({ queryKey: ["push-recent"], queryFn: () => api<{ notifications: { title: string; body: string; sent_at: string }[] }>("/push/recent") });
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const desktop = useDesktop();
  // Dans la fenêtre de l'appli de bureau, pas de notifications web : c'est l'appli qui les affiche, par le centre de
  // notifications de l'ordinateur, et qui s'inscrit comme appareil sous une adresse à elle.
  const shell = useShell();
  const mac = useShellNotifications();
  // Sous Windows, l'appli ne pose pas de question, fermer sa fenêtre la quitte, et un refus se lève dans ses paramètres.
  const windows = shell && shellOnWindows();
  // Sous Linux, c'est le bureau qui affiche les notifications, par un service à lui : il n'en a pas toujours un, il
  // ne pose pas de question, et ne dit pas à l'appli qu'on a coupé les siennes.
  const linux = shell && shellOnLinux();
  // Sous Windows et sous Linux, fermer la fenêtre quitte Pécule, sauf si la personne a choisi de le garder ouvert :
  // les alertes arrivent alors fenêtre fermée, comme sur Mac.
  const closing = useShellClosing();
  const closingQuits = (windows || linux) && closing !== "garder";

  // L'appli de bureau est-elle déjà un appareil du membre ?
  useEffect(() => {
    if (!shell || !mac.device) return;
    const mine = desktopEndpoint(mac.device);
    api<{ subscription: { prefs: Prefs } | null }>("/push/status", { method: "POST", json: { endpoint: mine } })
      .then((r) => {
        setEndpoint(r.subscription ? mine : null);
        setPrefs(r.subscription?.prefs ?? null);
      })
      .catch(() => {});
  }, [shell, mac.device]);

  // « Activer sur cet ordinateur » a été demandé pendant cette visite. La question de l'ordinateur ne reste que
  // quelques secondes à l'écran et vaut alors un refus, mais l'accord peut encore être donné après coup (centre de
  // notifications, réglages de l'ordinateur) : la fenêtre le redit à la page, et l'écran termine l'activation de
  // lui-même, sans qu'il faille le recharger.
  const wanted = useRef(false);
  const [asking, setAsking] = useState(false);

  /** L'ordinateur est d'accord : l'appli devient un appareil du membre. */
  async function subscribeComputer() {
    if (!mac.device) return;
    wanted.current = false;
    setBusy(true);
    try {
      const r = await api<{ subscription: { prefs: Prefs } }>("/push/desktop/subscribe", { method: "POST", json: { appareil: mac.device } });
      setEndpoint(desktopEndpoint(mac.device));
      setPrefs(r.subscription.prefs);
      // L'appli repart du début de sa file, qui est neuve.
      shellAction("notifications", { geste: "inscrit" });
      toast.success(t("Notifications activées sur cet ordinateur"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Activation impossible"));
    } finally {
      setBusy(false);
    }
  }

  function enableOnComputer() {
    if (!mac.device) return;
    if (mac.state === "accordees") return void subscribeComputer();
    wanted.current = true;
    setAsking(true);
    shellAction("notifications", { geste: "demander" });
  }

  // Ce que la fenêtre vient de dire de l'ordinateur : sa réponse à la question, ou un accord donné après coup.
  useEffect(() => {
    if (!shell || mac.state === "a-demander") return;
    setAsking(false);
    if (mac.state === "accordees" && wanted.current && !endpoint) void subscribeComputer();
  }, [mac]);

  // Une question restée sans aucune réponse de l'ordinateur ne laisse pas l'écran en attente.
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 120_000);
    return () => window.clearTimeout(timer);
  }, [asking]);

  async function disableOnComputer() {
    if (!endpoint) return;
    await api("/push/unsubscribe", { method: "POST", json: { endpoint } });
    setEndpoint(null);
    setPrefs(null);
    toast.success(t("Notifications désactivées sur cet ordinateur"));
  }

  // Abonnement déjà présent sur cet appareil ?
  useEffect(() => {
    if (shell || !supported()) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then(async (sub) => {
        if (!sub) return;
        const r = await api<{ subscription: { prefs: Prefs } | null }>("/push/status", { method: "POST", json: { endpoint: sub.endpoint } });
        if (r.subscription) {
          setEndpoint(sub.endpoint);
          setPrefs(r.subscription.prefs);
        }
      })
      .catch(() => {});
  }, []);

  async function enable() {
    if (!key.data) return;
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error(t("Autorisation refusée : active les notifications de Pécule dans les réglages de l'appareil."));
      const reg = await navigator.serviceWorker.ready;
      // Le refus d'un navigateur (son service de notifications injoignable, une fenêtre privée) n'est écrit que dans sa langue à lui.
      const refused = (e: unknown) => {
        throw new Error(t("Le navigateur n'a pas pu activer les notifications : réessaie, ou essaie depuis un autre navigateur."), { cause: e });
      };
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key.data.publicKey) }).catch(refused));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const r = await api<{ subscription: { prefs: Prefs } }>("/push/subscribe", { method: "POST", json: { subscription: json, device: deviceName() } });
      setEndpoint(json.endpoint);
      setPrefs(r.subscription.prefs);
      toast.success(t("Notifications activées sur cet appareil"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Activation impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!endpoint) return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    await api("/push/unsubscribe", { method: "POST", json: { endpoint } });
    await sub?.unsubscribe().catch(() => {});
    setEndpoint(null);
    setPrefs(null);
    toast.success(t("Notifications désactivées sur cet appareil"));
  }

  async function save(next: Prefs) {
    setPrefs(next);
    if (endpoint) await api("/push/prefs", { method: "PATCH", json: { endpoint, prefs: next } }).catch(() => toast.error(t("Réglage non enregistré")));
  }

  // L'appli de bureau ouverte dans un navigateur, hors de sa fenêtre : c'est la fenêtre qui affiche les notifications.
  if (desktop && !shell) return <Card className="p-4 text-sm text-muted">{t("Les notifications de cet ordinateur s'activent dans la fenêtre de l'appli.")}</Card>;
  if (shell && (mac.state === "indisponibles" || !mac.device))
    return (
      <Card className="p-4 text-sm text-muted">
        {linux && mac.device
          ? t("Le bureau de cet ordinateur n'a pas de service de notifications : l'appli n'a rien par quoi en afficher. Installe celui de ton bureau, puis reviens ici.")
          : t("Cet ordinateur ne laisse pas l'appli afficher de notifications.")}
      </Card>
    );
  if (!shell && !supported())
    return (
      <Card className="p-4 text-sm text-muted">
        {isIos() && !standalone()
          ? t("Pour recevoir les notifications sur l'iPhone, installe d'abord Pécule sur l'écran d'accueil (Partager → Sur l'écran d'accueil), puis ouvre l'appli depuis son icône et reviens ici.")
          : t("Ce navigateur ne gère pas les notifications.")}
      </Card>
    );

  return (
    <Card className="divide-y divide-line">
      {shell && mac.state === "refusees" ? (
        <div className="space-y-3 px-4 py-3" data-notifications="refusees">
          <p className="text-sm text-muted">
            {windows
              ? t("Les notifications de Pécule sont coupées dans les paramètres de Windows. Rétablis-les dans Paramètres → Système → Notifications — en haut de la page pour toutes les applis, ou à la ligne « Pécule » —, puis reviens ici.")
              : t("Les notifications de Pécule sont coupées dans les réglages de cet ordinateur — une question du système restée sans réponse y vaut un refus. Rétablis-les dans Réglages Système → Notifications → Pécule, puis reviens ici.")}
          </p>
          <button
            type="button"
            onClick={() => {
              // Rétablies là-bas, elles s'activent ici sans autre geste : c'est ce que la personne est partie faire.
              wanted.current = !endpoint;
              shellAction("notifications", { geste: "reglages" });
            }}
            className="press flex items-center gap-2 rounded-lg bg-card px-4 py-2.5 text-[14px] font-semibold ring-1 ring-line"
          >
            <Bell size={16} /> {t("Ouvrir les réglages de l'ordinateur")}
          </button>
        </div>
      ) : !endpoint ? (
        <div className="space-y-3 px-4 py-3">
          <p className="text-sm text-muted">
            {closingQuits
              ? t("Reçois sur cet ordinateur les alertes utiles : opérations à classer, prélèvement nouveau ou inhabituel, solde bas, loyer non reçu, échéances, garanties, enveloppes, et le résumé de la semaine. Elles arrivent tant que Pécule est ouvert ; une fois sa fenêtre fermée, plus rien n'arrive.")
              : shell
                ? t("Reçois sur cet ordinateur les alertes utiles : opérations à classer, prélèvement nouveau ou inhabituel, solde bas, loyer non reçu, échéances, garanties, enveloppes, et le résumé de la semaine. Elles arrivent tant que Pécule est ouvert, fenêtre fermée comprise ; une fois l'appli quittée, plus rien n'arrive.")
                : t("Reçois sur cet appareil les alertes utiles : opérations à classer, prélèvement nouveau ou inhabituel, solde bas, loyer non reçu, échéances, garanties, enveloppes, et le résumé de la semaine.")}
          </p>
          <button
            type="button"
            disabled={busy || asking || !key.data}
            onClick={shell ? enableOnComputer : enable}
            className="press flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-50"
          >
            <Bell size={16} /> {shell ? t("Activer sur cet ordinateur") : t("Activer sur cet appareil")}
          </button>
          {asking && <p className="text-[13px] text-muted">{t("Ton ordinateur te pose la question en haut à droite de l'écran : choisis « Autoriser ».")}</p>}
        </div>
      ) : (
        <>
          {Object.entries(key.data?.types ?? {}).map(([k, label]) => (
            <label key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[14px]">
              <span>{label}</span>
              <Switch checked={prefs?.[k] !== false} onChange={(on) => save({ ...prefs, [k]: on })} />
            </label>
          ))}
          <div className="flex flex-wrap gap-2 px-4 py-3">
            <button
              type="button"
              onClick={() =>
                api<{ sent: number }>("/push/test", { method: "POST" }).then((r) => {
                  toast.success(r.sent ? t("Notification d'essai envoyée") : t("Aucun appareil n'a reçu l'essai"));
                  // L'appli relève d'elle-même toutes les minutes : pour un essai, elle n'attend pas.
                  if (shell) shellAction("notifications", { geste: "relever" });
                })
              }
              className="press flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-[13px] font-semibold ring-1 ring-line"
            >
              <Send size={14} /> {t("Essai")}
            </button>
            <button type="button" onClick={shell ? disableOnComputer : disable} className="press flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-neg">
              <BellOff size={14} /> {shell ? t("Désactiver sur cet ordinateur") : t("Désactiver sur cet appareil")}
            </button>
          </div>
        </>
      )}
      {(recent.data?.notifications.length ?? 0) > 0 && (
        <div className="px-4 py-3">
          <div className="mb-1 text-[12.5px] font-medium text-muted">{t("Dernières notifications")}</div>
          {recent.data!.notifications.slice(0, 6).map((n, i) => (
            <div key={i} className="flex justify-between gap-3 py-1 text-[13px]">
              <span className="min-w-0 truncate">
                <b>{n.title}</b> · <span className="text-muted">{n.body}</span>
              </span>
              <span className="shrink-0 text-[12px] text-muted">{dateFr(n.sent_at.slice(0, 10))}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
