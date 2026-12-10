import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { startRegistration } from "@simplewebauthn/browser";
import { Activity, AppWindowMac, BrainCircuit, ArrowLeftRight, Bell, ChevronRight, CircleArrowUp, Coins, Copy, HardDriveDownload, House, KeyRound, Landmark, Laptop, MonitorSmartphone, Blocks, LogOut, Palette, Power, Presentation, ScanFace, Server, Smartphone, Sparkles, Tags, Trash2, Users as UsersIcon } from "lucide-react";
import { toast } from "sonner";
import clsx from "clsx";
import { api, useAccounts, useCategories, useMe } from "../api.ts";
import { enterDemo, leaveDemo } from "../demo.ts";
import { deviceName, pageBlock, useAccess, withPasskey } from "../access.ts";
import { AccessPolicy, PasswordSettings } from "../components/PasswordSettings.tsx";
import { BackLink, Card, PageHeader, Segmented } from "../components/ui.tsx";
import { AccentChoice, DensityChoice, SeasonChoice, StyleChoice, ThemeChoice } from "../components/LookChoice.tsx";
import { useAppearance, useTheme } from "../theme.ts";
import { shellAction, shellBarInWindow, shellOnLinux, shellOnWindows, useDesktop, useShell, useShellBadgeAble, useShellClosing, useShellLogin, useShellMenuEntry, useZoom } from "../desktop.ts";
import { setBadgeWanted, useBadgeWanted } from "../shellBadge.ts";
import { useDevicePush } from "../push-device.ts";
import { ZOOM_LEVELS } from "../../lib/desktop.ts";
import { SHELL_TEXTS } from "../../lib/desktop-texts.ts";
import { clearOfflineCache, offlineCacheEnabled, setOfflineCache } from "../offline.tsx";
import { NotificationsSettings } from "../components/NotificationsSettings.tsx";
import { AttentionSettings } from "../components/AttentionSettings.tsx";
import { BalanceAlertSettings } from "../components/BalanceAlertSettings.tsx";
import { BankLabelsImport } from "../components/BankLabelsImport.tsx";
import { BrandSettings } from "../components/BrandSettings.tsx";
import { CategorySettings } from "../components/CategorySettings.tsx";
import { RulesSettings } from "../components/RulesSettings.tsx";
import { AddMember } from "../components/AddMember.tsx";
import { LogoSettings } from "../components/LogoSettings.tsx";
import { FunSettings } from "../components/FunSettings.tsx";
import { SharingSettings } from "../components/SharingSettings.tsx";
import { BirthdaySettings } from "../components/BirthdaySettings.tsx";
import { VoiceSettings } from "../components/VoiceSettings.tsx";
import { LanguageSettings } from "../components/LanguageSettings.tsx";
import { AutoBackupSettings, BackupSettings } from "../components/BackupSettings.tsx";
import { OffsiteBackupSettings } from "../components/BackupOffsite.tsx";
import { UpdateSettings } from "../components/UpdateSettings.tsx";
import { ServerCommand } from "../components/ServerCommand.tsx";
import { HouseholdSettings, PeopleSettings, countryName } from "../components/HouseholdSettings.tsx";
import { currencyName } from "../components/CurrencySelect.tsx";
import { appLang } from "../i18n.ts";
import { AI_PROVIDER_INFO, type AiProvider } from "../../lib/ai-providers.ts";
import { CONNECTION_BLOCKS, ConnectionsSettings, type ConnectionPart, type Connections } from "../components/ConnectionsSettings.tsx";
import { AiCostScreen, AiCostSummary } from "../components/AiCost.tsx";
import { Disclosure, Section, SettingRow, Switch } from "../components/SettingsSection.tsx";
import { region } from "../region.ts";
import { ACCENTS, SEASONS, SOUTHERN, seasonAt, upcomingSeasons, type Season } from "../../lib/seasons.ts";
import { dateFr, timeAgo } from "../format.ts";
import { useMedia } from "../useMedia.ts";
import { useCrumb, usePageRoom } from "../shell.ts";
import { sideMenuRoom } from "../../lib/page-room.ts";
import { LANGS, locale, t, tk, tn } from "../../lib/i18n.ts";
import { MCP_CLIENTS } from "../../lib/mcp-clients.ts";
import { ask, ICON_BUTTON } from "../components/Ask.tsx";

type Users = { users: { id: number; name: string; hasPassword?: boolean; passkeys: { id_hash: string; device_name: string | null; created_at: string; last_used_at: string | null }[] }[] };
type Run = { id: number; started_at: string; finished_at: string | null; status: string; source: string; tx_seen: number; tx_new: number; tx_auto: number; error: string | null };

export function Settings() {
  const { groupe } = useParams();
  const desktop = useMedia("(min-width: 768px)");
  // Le menu des réglages ne se pose à côté de ce qu'il règle que si la page a la place des deux. Fenêtre étroite,
  // panneau de l'assistant ouvert : il passe devant, comme sur téléphone — la liste, puis un écran par groupe.
  const side = usePageRoom(sideMenuRoom(MENU_WIDTH), desktop) && desktop;
  const current = GROUPS.find((g) => g.id === (GROUP_ALIASES[groupe ?? ""] ?? groupe)) ?? null;
  useCrumb(current?.label);
  const counts = useQuery({ queryKey: ["nav-counts"], queryFn: () => api<{ alerts: number; update?: boolean }>("/nav-counts"), staleTime: 60_000 });
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<Users>("/auth/users") });
  const access = useAccess();
  const runs = useQuery({ queryKey: ["runs"], queryFn: () => api<{ runs: Run[] }>("/sync/runs") });
  const categories = useCategories();
  // Le menu du téléphone dit l'état de chaque écran plutôt que son inventaire : ce qu'il lui faut n'est demandé que
  // lorsqu'il est à l'écran (les réponses sont celles que les écrans eux-mêmes gardent).
  const listing = !side && !current;
  const manager = me.data?.user?.admin === true && me.data?.user?.demo !== true;
  const [theme] = useTheme();
  const look = useAppearance();
  const accounts = useAccounts();
  const household = useQuery({ queryKey: ["household"], queryFn: () => api<{ country: string; currency: string }>("/household"), enabled: listing, staleTime: 60_000 });
  const connections = useQuery({ queryKey: ["connections"], queryFn: () => api<Connections>("/connections"), enabled: listing });
  const ruleCount = useQuery({ queryKey: ["rules"], queryFn: () => api<{ rules: unknown[] }>("/rules"), enabled: listing });
  const memories = useQuery({ queryKey: ["assistant-memories"], queryFn: () => api<{ memories: unknown[] }>("/assistant/memories"), enabled: listing });
  const release = useQuery({ queryKey: ["updates"], queryFn: () => api<{ version: string; state: { kind: string } }>("/updates"), enabled: listing && manager, staleTime: 60_000 });
  // Cet appareil reçoit-il les notifications ? Lu sur l'appareil ; hors démo, où elles sont coupées.
  const push = useDevicePush(listing && me.data?.user != null && me.data.user.demo !== true);
  const computer = useDesktop();
  const backups = useQuery({ queryKey: ["backup-info"], queryFn: () => api<{ last: { at: number } | null; state: { ok: { at: string } | null } }>("/backup/info"), enabled: listing && manager });
  const [links, setLinks] = useState<Record<number, string>>({});
  // Lien vers une section précise (« /reglages/notifications#solde », depuis le manuel, l'assistant ou une fiche) : on
  // y défile. Ce qui est au-dessus arrive par morceaux, et un défilement en cours s'arrête quand la page bouge : on y
  // revient tant que la section n'est pas à sa place, jusqu'au premier geste de la personne.
  const { hash } = useLocation();
  // Une section passée dans un autre groupe : son ancienne adresse y mène.
  const moved = MOVED_SECTIONS[`${current?.id ?? ""}${hash}`];
  useEffect(() => {
    if (moved) navigate(`/reglages/${moved}${hash}`, { replace: true });
  }, [moved, hash, navigate]);
  // Un bloc de l'ancien écran « Comptes et connexions » (« ?c=ia ») porté par un autre écran : même chose.
  const [params] = useSearchParams();
  const block = params.get("c");
  const blockPart = block ? CONNECTION_BLOCKS[block] : undefined;
  const blockGroup = current && blockPart && PART_GROUP[blockPart] !== current.id && Object.values(PART_GROUP).includes(current.id) ? PART_GROUP[blockPart] : null;
  useEffect(() => {
    if (blockGroup && block) navigate(`/reglages/${blockGroup}?c=${block}`, { replace: true });
  }, [blockGroup, block, navigate]);
  useEffect(() => {
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (!target) return;
    let stopped = false;
    const stop = () => {
      stopped = true;
    };
    const go = () => {
      if (!stopped) target.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const away = () => Math.abs(target.getBoundingClientRect().top - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0)) > 24;
    const frame = requestAnimationFrame(go);
    const timers = [450, 1000, 1700].map((ms) => setTimeout(() => away() && go(), ms));
    const gestures = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const g of gestures) window.addEventListener(g, stop, { once: true, passive: true });
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      for (const g of gestures) window.removeEventListener(g, stop);
    };
  }, [hash, groupe, desktop]);

  const invite = useMutation({
    mutationFn: (id: number) => api<{ link: string }>(`/auth/users/${id}/enrollment`, { method: "POST" }),
    onSuccess: (r, id) => {
      // Dans l'appli de bureau, un lien ne s'ouvre nulle part ailleurs : le membre choisit son mot de passe ici même.
      if (me.data?.desktop) return void window.location.assign(new URL(r.link).pathname + new URL(r.link).search);
      setLinks((l) => ({ ...l, [id]: r.link }));
    },
  });

  async function addDevice() {
    try {
      const { options } = await api<{ options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>("/auth/register/options", { method: "POST", json: {} });
      // Un refus arrive expliqué : annulé, refusé par le navigateur, adresse ou certificat qui ne conviennent pas.
      const response = await withPasskey(() => startRegistration({ optionsJSON: options }), access.data?.address);
      await api("/auth/register/verify", { method: "POST", json: { response, deviceName: deviceName() } });
      toast.success(t("Clé d'accès ajoutée"));
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["access"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Ajout impossible"));
    }
  }

  /** Administrateur : coupe d'un coup tout ce qui laisse entrer un autre membre (appareil perdu, départ du foyer). */
  async function revokeAccess(u: { id: number; name: string }) {
    if (!(await ask(t("Couper tous les accès de {nom} ? Ses clés d'accès, ses sessions, ses liens et ses applications connectées cessent de fonctionner. Tu pourras lui envoyer un nouveau lien d'inscription.", { nom: u.name }), { action: t("Couper ses accès"), danger: true }))) return;
    try {
      await api(`/auth/users/${u.id}/revoke-access`, { method: "POST" });
      setLinks(({ [u.id]: _old, ...rest }) => rest);
      toast.success(t("Accès de {nom} coupés", { nom: u.name }));
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Suppression impossible"));
    }
  }

  async function removeKey(idHash: string) {
    if (!(await ask(t("Supprimer cette clé d'accès ?"), { action: t("Supprimer"), danger: true }))) return;
    try {
      await api(`/auth/passkeys/${idHash}`, { method: "DELETE" });
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["access"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Suppression impossible"));
    }
  }

  async function logout() {
    // Se déconnecter arrête aussi les notifications de cet appareil : elles afficheraient les soldes d'un membre parti.
    try {
      const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
      if (sub) {
        await api("/push/unsubscribe", { method: "POST", json: { endpoint: sub.endpoint } }).catch(() => undefined);
        await sub.unsubscribe().catch(() => undefined);
      }
    } catch {
      // pas de service de notification sur cet appareil
    }
    await api("/auth/logout", { method: "POST" });
    qc.clear();
    clearOfflineCache();
    navigate("/connexion", { replace: true });
  }

  const demo = me.data?.user?.demo === true;
  const admin = me.data?.user?.admin === true;
  // « Mises à jour » et « Sauvegardes » ne sont au menu que de l'administrateur, hors démo.
  const updates = !demo && admin;
  const shown = (g: { id: GroupId }) => (g.id !== "mises-a-jour" && g.id !== "sauvegardes") || updates;
  const mine = users.data?.users.find((u) => u.id === me.data?.user?.id);
  const slots = { apps: <ConnectedAppsSection />, shortcut: <ShortcutSection />, calendar: <CalendarSection /> };
  /** Ce que chaque écran dit de lui dans le menu du téléphone ; sans réponse encore, son inventaire reste. */
  const states: Partial<Record<GroupId, string>> = {};
  if (listing) {
    const c = connections.data;
    const keys = mine?.passkeys.length ?? access.data?.passkeys ?? 0;
    if (access.data) states.acces = keys ? [tn("{n} clé d'accès", "{n} clés d'accès", keys, { n: keys }), access.data.hasPassword ? t("mot de passe") : null].filter(Boolean).join(" · ") : access.data.hasPassword ? t("Mot de passe choisi") : t("Accès non protégé");
    states.apparence = [LANGS.find((l) => l.id === appLang())?.label, { auto: t("Auto"), clair: t("Clair"), sombre: t("Sombre") }[theme], ACCENTS.find((a) => a.id === look.accent)?.label].filter(Boolean).join(" · ");
    if (memories.data) states.assistant = memories.data.memories.length ? tn("{n} fait retenu", "{n} faits retenus", memories.data.memories.length, { n: memories.data.memories.length }) : undefined;
    if (push != null) states.notifications = computer ? (push ? t("Activées sur cet ordinateur") : t("Pas activées sur cet ordinateur")) : push ? t("Activées sur cet appareil") : t("Pas activées sur cet appareil");
    states.appareil = offlineCacheEnabled() ? t("Ouverture instantanée : active") : t("Ouverture instantanée : coupée");
    if (users.data) states.membres = users.data.users.map((u) => u.name).join(", ");
    if (household.data) states.foyer = `${countryName(household.data.country)} · ${currencyName(household.data.currency)}`;
    if (categories.data && ruleCount.data) states.classement = `${tn("{n} catégorie", "{n} catégories", categories.data.categories.length, { n: categories.data.categories.length })} · ${tn("{n} règle", "{n} règles", ruleCount.data.rules.length, { n: ruleCount.data.rules.length })}`;
    if (accounts.data) states.connexions = [accounts.data.accounts.length ? tn("{n} compte", "{n} comptes", accounts.data.accounts.length, { n: accounts.data.accounts.length }) : t("Aucun compte"), c?.banks.lastSync?.status === "error" ? t("dernière lecture en erreur") : null].filter(Boolean).join(" · ");
    if (c) states.ia = c.ai.enabled ? [c.ai.provider ? (AI_PROVIDER_INFO[c.ai.provider as AiProvider]?.label ?? c.ai.provider) : null, c.ai.model].filter(Boolean).join(" · ") : t("Non branché");
    if (c) states["acces-exterieurs"] = [c.apps ? tn("{n} application", "{n} applications", c.apps, { n: c.apps }) : null, c.shortcuts ? tn("{n} jeton", "{n} jetons", c.shortcuts, { n: c.shortcuts }) : null, c.calendar ? t("Calendrier abonné") : null].filter(Boolean).join(" · ") || t("Aucun accès donné");
    if (release.data) states["mises-a-jour"] = release.data.state.kind === "a-jour" ? `Pécule ${release.data.version} · ${t("à jour")}` : `Pécule ${release.data.version}`;
    if (backups.data) {
      const last = Math.max(backups.data.last?.at ?? 0, backups.data.state.ok ? Date.parse(backups.data.state.ok.at) : 0);
      states.sauvegardes = last ? t("Dernière : {quand}", { quand: timeAgo(new Date(last).toISOString()) }) : t("Aucune sauvegarde pour l'instant");
    }
    if (counts.data) states.suivi = counts.data.alerts ? tn("{n} alerte technique", "{n} alertes techniques", counts.data.alerts, { n: counts.data.alerts }) : t("Aucune alerte en cours.");
  }
  /** Une clé d'accès : son appareil, sa date, et le bouton qui la retire pour qui en a le droit. */
  const keyRow = (k: Users["users"][number]["passkeys"][number], removable: boolean) => (
    <div key={k.id_hash} className="mt-1.5 flex items-center justify-between text-sm text-muted">
      <span>
        {k.device_name ?? t("Appareil")} · {t("créée le {date}", { date: dateFr(k.created_at) })}
        {k.last_used_at && ` · ${t("utilisée {quand}", { quand: timeAgo(k.last_used_at) })}`}
      </span>
      {removable && (
        <button type="button" onClick={() => removeKey(k.id_hash)} aria-label={t("Supprimer la clé")} title={t("Supprimer la clé")} className={ICON_BUTTON}>
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );
  const content: Record<GroupId, ReactNode> = {
    demo: <DemoSection />,
    foyer: <HouseholdSettings />,
    connexions: <ConnectionsSettings part="comptes" />,
    // Tout ce qui fait tourner l'IA du foyer : qui répond, qui écoute et qui parle, et ce que cela coûte.
    ia: (
      <>
        <ConnectionsSettings part="ia" />
        <AiCostSummary />
        <p className="px-1 text-xs text-muted">
          {t("La voix qui te répond et ce que l'assistant retient de toi se règlent dans")}{" "}
          <Link to="/reglages/assistant" className="font-medium text-accent">
            {t("Réglages → Assistant")}
          </Link>
          .
        </p>
      </>
    ),
    "acces-exterieurs": demo ? <DemoUnavailable what={t("Accès extérieurs")} /> : <ConnectionsSettings part="acces" slots={slots} />,
    // Ce qui me laisse entrer : mes clés d'accès, mon mot de passe, mes autres appareils.
    acces: (
      <>
        <Section id="cles" title={t("Clés d'accès et mot de passe")} scope="moi">
          <Card className="px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{mine?.name ?? me.data?.user?.name}</span>
              {/* Là où une clé d'accès ne peut pas servir, le bouton laisse la place à l'explication (plus bas). */}
              {demo || pageBlock(access.data) ? null : (
                <button type="button" onClick={addDevice} className="press flex items-center gap-1 text-sm font-medium text-accent">
                  <KeyRound size={15} /> {t("Ajouter cet appareil")}
                </button>
              )}
            </div>
            {mine?.passkeys.map((k) => keyRow(k, !demo))}
            {!demo && mine && <PasswordSettings name={mine.name} />}
          </Card>
        </Section>
        {!demo && (
          <button
            type="button"
            onClick={async () => {
              if (!(await ask(t("Fermer toutes tes autres sessions ? Tes autres appareils devront se reconnecter."), { action: t("Déconnecter mes autres appareils") }))) return;
              api<{ closed: number }>("/auth/logout-others", { method: "POST" })
                .then((r) => toast.success(tn("{n} session fermée", "{n} sessions fermées", r.closed, { n: r.closed })))
                .catch((e) => toast.error(e instanceof Error ? e.message : t("Action impossible")));
            }}
            className="press card flex w-full items-center justify-center gap-2 py-3 text-sm font-medium"
          >
            <Smartphone size={16} /> {t("Déconnecter mes autres appareils")}
          </button>
        )}
      </>
    ),
    // Qui fait partie du foyer : ceux qui se connectent, ceux qui ne se connectent pas, et ce que je leur partage.
    membres: (
      <>
        <Section id="membres" title={t("Membres du foyer")} scope="foyer">
          <Card className="divide-y divide-line">
            {users.data?.users.map((u) => (
              <div key={u.id} className="px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{u.id === me.data?.user?.id ? t("{nom} (toi)", { nom: u.name }) : u.name}</span>
                  {u.id === me.data?.user?.id ? (
                    <Link to="/reglages/acces" className="press flex items-center gap-0.5 text-sm font-medium text-accent">
                      {t("Mon accès")} <ChevronRight size={15} />
                    </Link>
                  ) : !demo && admin ? (
                    <span className="flex items-center gap-4">
                      <button type="button" onClick={() => revokeAccess(u)} className="press text-sm font-medium text-muted">
                        {t("Couper ses accès")}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!me.data?.desktop || (await ask(t("{nom} va choisir son mot de passe sur cet ordinateur : ta session se ferme, la sienne s'ouvre. Continuer ?", { nom: u.name }), { action: t("Continuer") }))) invite.mutate(u.id);
                        }}
                        className="press text-sm font-medium text-accent"
                      >
                        {me.data?.desktop ? t("Choisir son mot de passe") : t("Lien d'inscription")}
                      </button>
                    </span>
                  ) : null}
                </div>
                {/* Un autre membre qui ne peut pas entrer : ni clé d'accès ni mot de passe. */}
                {!demo && u.id !== me.data?.user?.id && u.passkeys.length === 0 && !u.hasPassword && <div className="mt-1 text-sm text-warn">{me.data?.desktop ? t("Pas encore de mot de passe : « {bouton} » lui en fait choisir un, ici même.", { bouton: t("Choisir son mot de passe") }) : t("Aucune clé d'accès : envoie-lui un lien d'inscription.")}</div>}
                {!demo && u.id !== me.data?.user?.id && u.hasPassword && <div className="mt-1 text-sm text-muted">{t("Se connecte avec un mot de passe")}</div>}
                {/* Les clés d'accès d'un autre membre ; les miennes sont dans « Mon accès ». */}
                {u.id !== me.data?.user?.id && u.passkeys.map((k) => keyRow(k, !demo && admin))}
                {links[u.id] && (
                  <div className="mt-2 rounded-xl bg-bg p-3 text-xs">
                    <div className="break-all">{links[u.id]}</div>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(links[u.id]).then(() => toast.success(t("Lien copié")))}
                      className="mt-2 flex items-center gap-1 font-medium text-accent"
                    >
                      <Copy size={13} /> {t("Copier (valable 7 jours, à ouvrir sur son iPhone)")}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </Card>
          {!demo && admin && <AddMember />}
          {!demo && admin && <AccessPolicy />}
        </Section>
        <PeopleSettings />
        {/* Partage de ses revenus avec le foyer : chaque membre règle le sien (absent d'un foyer d'un seul membre). */}
        <SharingSettings />
      </>
    ),
    // Les sauvegardes tiennent à l'installation : c'est l'administrateur qui les prend, et lui seul voit ce groupe
    // dans le menu. Un autre membre n'y arrive que par un lien : l'écran lui dit pourquoi.
    sauvegardes: demo ? (
      <DemoUnavailable what={t("Sauvegardes")} />
    ) : admin ? (
      <>
        <Section id="sauvegarde" title={t("Sauvegarde complète")} scope="admin">
          <BackupSettings />
        </Section>
        <Section id="sauvegardes-automatiques" title={t("Sauvegardes automatiques")} scope="admin">
          <AutoBackupSettings />
        </Section>
        <Section id="sauvegardes-dehors" title={me.data?.desktop ? t("Copie hors de cet ordinateur") : t("Copie hors du serveur")} scope="admin">
          <OffsiteBackupSettings />
        </Section>
      </>
    ) : (
      <Card className="p-4 text-sm text-muted">{t("C'est l'administrateur du foyer qui prend les sauvegardes de Pécule : lui seul les voit, parce qu'elles contiennent les données de tous les membres.")}</Card>
    ),
    classement: (
      <>
        <Section id="categories" title={t("Catégories ({n})", { n: categories.data?.categories.length ?? 0 })} scope="foyer">
          <CategorySettings />
        </Section>
        <RulesSettings />
        <Section id="enseignes" title={t("Mes enseignes")} scope="foyer">
          <BrandSettings />
        </Section>
        {!demo && (
          <Section id="libelles" title={t("Libellés de la banque")} scope="foyer">
            <BankLabelsImport />
          </Section>
        )}
      </>
    ),
    apparence: (
      <>
        <LanguageSettings />
        <LookSettings />
        <LogoSettings />
        <BirthdaySettings />
        <FunSettings />
      </>
    ),
    notifications: demo ? (
      <>
        <Section id="a-traiter" title={t("À traiter")} scope="moi">
          <AttentionSettings />
        </Section>
        <Section id="solde" title={t("Solde bas")} scope="moi">
          <BalanceAlertSettings />
        </Section>
        <DemoUnavailable what={t("Notifications")} />
      </>
    ) : (
      <>
        <Section id="a-traiter" title={t("À traiter")} scope="moi">
          <AttentionSettings />
        </Section>
        <Section id="solde" title={t("Solde bas")} scope="moi">
          <BalanceAlertSettings />
        </Section>
        <Section id="notifications" title={t("Notifications de cet appareil")} scope="appareil">
          <NotificationsSettings />
        </Section>
      </>
    ),
    appareil: (
      <>
        <Section id="hors-ligne" title={t("Ouverture instantanée")} scope="appareil">
          <OfflineSetting />
        </Section>
        <ShellComfortSetting />
        <ShellPlaceSetting />
        {/* Ce qui se règle aussi pour cet appareil seulement, sur d'autres écrans : le chemin pour y aller. */}
        <Section id="aussi" title={t("Aussi réglé sur cet appareil")}>
          <Card className="divide-y divide-line">
            {DEVICE_LINKS.map((x) => (
              <Link key={x.to} to={x.to} className="press flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium">{t(x.label)}</span>
                  <span className="block text-xs text-muted">{t(x.hint)}</span>
                </span>
                <ChevronRight size={17} className="shrink-0 text-muted" />
              </Link>
            ))}
          </Card>
        </Section>
      </>
    ),
    assistant: (
      <>
        <VoiceSettings />
        <MemorySection />
        <p className="px-1 text-xs text-muted">
          {t("Le fournisseur d'IA (adresse, modèle, clé), le service vocal et la dépense se règlent dans")}{" "}
          <Link to="/reglages/ia" className="font-medium text-accent">
            {t("Réglages → Intelligence artificielle")}
          </Link>
          .
        </p>
      </>
    ),
    "cout-ia": <AiCostScreen />,
    // Version en service et version publiée : c'est l'administrateur qui met Pécule à jour, et lui seul voit ce groupe
    // dans le menu. Un autre membre n'y arrive que par un lien (une fiche, l'assistant) : l'écran lui dit pourquoi.
    "mises-a-jour": demo ? (
      <DemoUnavailable what={t("Mises à jour")} />
    ) : updates ? (
      <UpdateSettings />
    ) : (
      <Card className="p-4 text-sm text-muted">{t("C'est l'administrateur du foyer qui met Pécule à jour : lui seul voit la version en service et celle qui est publiée.")}</Card>
    ),
    suivi: <>
        <AlertsSection />
        <Section id="synchro" title={t("Synchronisations bancaires")} scope="foyer">
          <Card className="divide-y divide-line">
            {runs.data?.runs.slice(0, 8).map((r) => (
              <div key={r.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>
                  {dateFr(r.started_at)} {r.started_at.slice(11, 16)} · {r.source}
                </span>
                <span className={clsx("tnum", r.status === "error" ? "text-neg" : "text-muted")} title={r.error ?? undefined}>
                  {r.status === "ok" ? t("{nouv} nouv. · {auto} auto", { nouv: r.tx_new, auto: r.tx_auto }) : r.status === "error" ? t("erreur") : t("en cours")}
                </span>
              </div>
            ))}
            {!runs.data?.runs.length && <div className="px-4 py-3 text-sm text-muted">{t("Aucune synchronisation pour l'instant.")}</div>}
          </Card>
        </Section>
        <AuditSection />
    </>,
  };

  // Téléphone, ou ordinateur dont la page est étroite : liste des groupes, puis un écran par groupe (avec retour).
  // Ordinateur : menu à gauche, groupe à droite.
  if (!side && !current)
    return (
      <>
        <PageHeader title={t("Réglages")} subtitle={me.data?.user ? t("Connecté : {nom}", { nom: me.data.user.name }) : undefined} />
        <div className="space-y-4">
          {demo && <DemoBanner />}
          {GROUP_SECTIONS.map((sec) => (
            <div key={sec.title}>
              <div className="px-3 pb-1.5 text-[13px] font-medium text-muted">{sec.title}</div>
              <Card className="divide-y divide-line overflow-hidden">
              {GROUPS.filter((g) => sec.ids.includes(g.id) && shown(g)).map((g) => (
                <Link key={g.id} to={`/reglages/${g.id}`} className="press flex items-center gap-3 px-4 py-3">
                  <span className={clsx("grid size-8 shrink-0 place-items-center rounded-lg text-white", g.tone)}>
                    <g.icon size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px]">{g.label}</span>
                    <span className="block truncate text-[12px] text-muted">{states[g.id] ?? g.hint}</span>
                  </span>
                  {g.id === "mises-a-jour" && counts.data?.update && <span className="rounded-full bg-accent/10 px-2 text-[12px] font-semibold text-accent">{t("Disponible")}</span>}
                  {g.id === "suivi" && !!counts.data?.alerts && <span className="rounded-full bg-warn/15 px-2 text-[12px] font-semibold text-warn">{counts.data.alerts}</span>}
                  <ChevronRight size={17} className="text-muted" />
                </Link>
              ))}
              </Card>
            </div>
          ))}
          {/* Ce qui n'est pas un réglage : deux gestes, au pied. En démo, le bandeau du haut mène déjà à la sortie. */}
          {!demo && (
            <Link to="/reglages/demo" className="press card flex w-full items-center justify-center gap-2 py-3.5 font-medium">
              <DEMO_GROUP.icon size={18} /> {DEMO_GROUP.label}
            </Link>
          )}
          <button type="button" onClick={logout} className="press card flex w-full items-center justify-center gap-2 py-3.5 font-medium text-neg">
            <LogOut size={18} /> {t("Se déconnecter")}
          </button>
        </div>
      </>
    );
  const g = current ?? GROUPS[0];
  const parent = g.parent ? GROUPS.find((x) => x.id === g.parent) : undefined;
  if (!side)
    return (
      <>
        {/* Sur ordinateur, pas de barre de retour comme sur téléphone : le chemin du retour, au-dessus du titre. */}
        {desktop && <BackLink to={parent ? `/reglages/${parent.id}` : "/reglages"} label={parent ? parent.label : t("Réglages")} />}
        <PageHeader title={g.label} subtitle={g.hint} />
        <div className="space-y-6">{content[g.id]}</div>
      </>
    );
  return (
    <>
      <PageHeader title={t("Réglages")} />
      {/* La largeur du menu est aussi `MENU_WIDTH` : c'est elle qui dit si la page a la place des deux colonnes. */}
      <div className="grid grid-cols-[236px_minmax(0,1fr)] gap-8">
        <nav className="sticky top-[calc(var(--shell-top)+1.75rem)] self-start" aria-label={t("Groupes de réglages")}>
          {GROUP_SECTIONS.map((sec) => (
            <div key={sec.title} className="mb-3">
              <div className="px-3 pb-1 text-[12.5px] font-medium text-muted">{sec.title}</div>
              {GROUPS.filter((x) => sec.ids.includes(x.id) && shown(x)).map((x) => (
                <Link key={x.id} to={`/reglages/${x.id}`} className={clsx(NAV_ITEM, x.id === (g.parent ?? g.id) ? NAV_ON : NAV_OFF)}>
                  <x.icon size={15} className="shrink-0" />
                  <span className="flex-1 truncate">{x.label}</span>
                  {/* Menu étroit : un point suffit, la section dit le reste. */}
                  {x.id === "mises-a-jour" && counts.data?.update && <span title={t("Une version plus récente est publiée.")} aria-label={t("Une version plus récente est publiée.")} className="size-2 shrink-0 rounded-full bg-accent" />}
                  {x.id === "suivi" && !!counts.data?.alerts && <span className="rounded bg-warn/15 px-1.5 text-[11px] font-semibold text-warn">{counts.data.alerts}</span>}
                </Link>
              ))}
            </div>
          ))}
          {/* Ce qui n'est pas un réglage : deux gestes, au pied du menu. */}
          <div className="mt-1 border-t border-line pt-3">
            {me.data?.user && <div className="truncate px-3 pb-1 text-[12.5px] text-muted">{t("Connecté : {nom}", { nom: me.data.user.name })}</div>}
            <Link to="/reglages/demo" className={clsx(NAV_ITEM, g.id === "demo" ? NAV_ON : NAV_OFF)}>
              <DEMO_GROUP.icon size={15} className="shrink-0" />
              <span className="flex-1 truncate">{DEMO_GROUP.label}</span>
            </Link>
            <button type="button" onClick={logout} className={clsx(NAV_ITEM, NAV_OFF, "w-full text-left")}>
              <LogOut size={15} className="shrink-0" />
              <span className="flex-1 truncate">{t("Se déconnecter")}</span>
            </button>
          </div>
        </nav>
        <div className="min-w-0 max-w-[880px] space-y-6">
          <div>
            {/* Un écran ouvert depuis un autre : le chemin du retour, au-dessus de son titre. */}
            {parent && <BackLink to={`/reglages/${parent.id}`} label={parent.label} />}
            <h2 className="text-[17px] font-semibold">{g.label}</h2>
            <p className="text-[13px] text-muted">{g.hint}</p>
          </div>
          {content[g.id]}
        </div>
      </div>
    </>
  );
}

type GroupId = "acces" | "apparence" | "notifications" | "assistant" | "appareil" | "membres" | "foyer" | "classement" | "connexions" | "ia" | "acces-exterieurs" | "mises-a-jour" | "sauvegardes" | "suivi" | "cout-ia" | "demo";
/** Anciennes adresses de groupes, gardées valides (liens déjà enregistrés, notifications, retour de la banque). */
const GROUP_ALIASES: Record<string, GroupId> = { comptes: "connexions", compte: "acces" };
/** Sections passées d'un groupe à un autre : leur ancienne adresse (« groupe#section ») y mène encore. */
const MOVED_SECTIONS: Record<string, GroupId> = {
  "notifications#hors-ligne": "appareil",
  "notifications#lieu": "appareil",
  "suivi#version": "mises-a-jour",
  // « Compte et sécurité » (devenu « Mon accès ») portait aussi les membres, le partage et les sauvegardes.
  "acces#membres": "membres",
  "acces#partage": "membres",
  "acces#sauvegarde": "sauvegardes",
  "acces#sauvegardes-automatiques": "sauvegardes",
  "acces#sauvegardes-dehors": "sauvegardes",
  "foyer#personnes": "membres",
  "assistant#ia": "ia",
};
/** L'écran qui porte chaque partie des connexions (`CONNECTION_BLOCKS` dit quel bloc est dans quelle partie). */
const PART_GROUP: Record<ConnectionPart, GroupId> = { comptes: "connexions", ia: "ia", acces: "acces-exterieurs" };
/** `parent` : un écran qui s'ouvre depuis un autre, et n'a pas sa ligne au menu (le menu montre alors son parent). */
const GROUPS: { id: GroupId; label: string; hint: string; icon: typeof Bell; tone: string; parent?: GroupId }[] = [
  // Moi : ce qui ne change que pour moi, ou pour cet appareil.
  { id: "acces", label: t("Mon accès"), hint: t("Clés d'accès, mot de passe, mes autres appareils"), icon: KeyRound, tone: "bg-[#5e6a7c]" },
  { id: "apparence", label: t("Langue et apparence"), hint: t("Langue, clair ou sombre, couleur, thèmes de l'année"), icon: Palette, tone: "bg-[#b83e33]" },
  { id: "notifications", label: t("Notifications"), hint: t("Ce qui t'est signalé, solde bas, alertes de cet appareil"), icon: Bell, tone: "bg-[#c2410c]" },
  { id: "assistant", label: t("Assistant"), hint: t("La voix qui te répond, ce qu'il retient de toi"), icon: Sparkles, tone: "bg-accent" },
  // Ce qui tient à l'appareil lui-même, pas au membre : ce que Pécule y garde, et — dans l'appli de bureau — où vit le Pécule qu'elle ouvre.
  { id: "appareil", label: t("Cet appareil"), hint: t("Ouverture instantanée, ce que Pécule garde ici"), icon: MonitorSmartphone, tone: "bg-[#0e7490]" },
  // Le foyer : ce qui vaut pour tout le monde ; l'administrateur règle.
  { id: "membres", label: t("Membres"), hint: t("Qui fait partie du foyer, ce que je lui partage"), icon: UsersIcon, tone: "bg-[#0f766e]" },
  { id: "foyer", label: t("Foyer"), hint: t("Pays et devise, écrans affichés, comptes professionnels"), icon: House, tone: "bg-[#7a5c1f]" },
  { id: "classement", label: t("Classement"), hint: t("Catégories, règles de classement, mes enseignes, libellés de la banque"), icon: Tags, tone: "bg-[#1f7a5c]" },
  // Connexions : ce qui relie Pécule au reste.
  { id: "connexions", label: t("Comptes et banques"), hint: t("Tes comptes et ce qui les alimente, crypto"), icon: Landmark, tone: "bg-[#1863c2]" },
  { id: "ia", label: t("Intelligence artificielle"), hint: t("Fournisseur, service vocal, dépense"), icon: BrainCircuit, tone: "bg-[#6b4fa3]" },
  { id: "acces-exterieurs", label: t("Accès extérieurs"), hint: t("Applications reliées, raccourci, calendrier, jetons"), icon: Blocks, tone: "bg-[#2f6f8f]" },
  // Pécule lui-même : la version en service et la suivante, les sauvegardes (administrateur), puis ce qui dit si tout tourne.
  { id: "mises-a-jour", label: t("Mises à jour"), hint: t("Version en service, ce qu'apporte la suivante, comment l'installer"), icon: CircleArrowUp, tone: "bg-[#2f6f8f]" },
  { id: "sauvegardes", label: t("Sauvegardes"), hint: t("Télécharger, automatiques, copie ailleurs"), icon: HardDriveDownload, tone: "bg-[#3d4a5c]" },
  { id: "suivi", label: t("Suivi technique"), hint: t("Alertes, synchronisations, journal des modifications"), icon: Activity, tone: "bg-[#5e6a7c]" },
  // Hors du menu : le détail de la dépense s'ouvre depuis « Intelligence artificielle », la démo depuis le pied du menu.
  { id: "cout-ia", label: t("Coût de l'IA"), hint: t("Dépense du mois, par usage, par membre et par modèle, plafond, tarifs"), icon: Coins, tone: "bg-[#6b4fa3]", parent: "ia" },
  { id: "demo", label: t("Mode démo"), hint: t("Montrer Pécule avec une famille fictive"), icon: Presentation, tone: "bg-[#0f766e]" },
];
/** Les familles du menu, d'après qui le réglage concerne. « Mode démo » et « Se déconnecter » sont au pied : ce ne sont pas des réglages. */
const GROUP_SECTIONS: { title: string; ids: GroupId[] }[] = [
  { title: t("Moi"), ids: ["acces", "apparence", "notifications", "assistant", "appareil"] },
  { title: t("Le foyer"), ids: ["membres", "foyer", "classement"] },
  { title: t("Connexions"), ids: ["connexions", "ia", "acces-exterieurs"] },
  { title: "Pécule", ids: ["mises-a-jour", "sauvegardes", "suivi"] },
];
const DEMO_GROUP = GROUPS.find((g) => g.id === "demo")!;
/** Les réglages gardés par l'appareil qui vivent sur un autre écran : « Cet appareil » y mène. */
const DEVICE_LINKS = [
  { to: "/reglages/apparence#apparence", label: tk("Allure de Pécule"), hint: tk("Style, clair ou sombre, couleur, thèmes de l'année, logo") },
  { to: "/reglages/notifications#notifications", label: tk("Notifications de cet appareil"), hint: tk("Les alertes que cet appareil reçoit") },
  { to: "/reglages/assistant#voix", label: tk("Mode vocal"), hint: tk("La voix qui te répond, les sons de la conversation") },
];
/** Largeur du menu des réglages sur ordinateur (la première colonne de sa grille). */
const MENU_WIDTH = 236;
const NAV_ITEM = "flex h-9 items-center gap-2.5 rounded-xl px-3 text-[14px] font-medium";
const NAV_ON = "bg-card font-semibold text-ink shadow-[0_1px_1px_rgb(20_20_19/0.04),0_6px_16px_-10px_rgb(20_20_19/0.18)]";
const NAV_OFF = "text-muted hover:bg-card/70 hover:text-ink";

type AlertRow = { id: number; at: string; lastAt: string; level: string; source: string; message: string; details?: string | null; occurrences: number; resolvedAt: string | null };
const SOURCES: Record<string, string> = { serveur: t("Serveur"), synchro: t("Synchro"), cours: t("Cours##source d'alerte"), processus: t("Processus"), demarrage: t("Démarrage"), ecran: t("Écran##source d'alerte") };

/** Une alerte : son message, d'où elle vient, et son détail technique à la demande (la pile d'une erreur, l'écran en cause). */
function AlertItem({ alert: a, onResolve }: { alert: AlertRow; onResolve: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="px-4 py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <span className={clsx("min-w-0 break-words font-medium", a.level === "erreur" ? "text-neg" : "text-warn")}>{a.message}</span>
        <button type="button" onClick={onResolve} className="press shrink-0 text-xs font-medium text-accent">
          {t("Marquer comme lue")}
        </button>
      </div>
      <div className="mt-0.5 text-xs text-muted">
        {SOURCES[a.source] ?? a.source} · {timeAgo(a.lastAt)}
        {a.occurrences > 1 && ` · ${t("{n} fois depuis le {date}", { n: a.occurrences, date: dateFr(a.at) })}`}
        {a.details && (
          <>
            {" · "}
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press font-medium text-accent">
              {open ? t("Masquer le détail") : t("Voir le détail")}
            </button>
          </>
        )}
      </div>
      {open && a.details && <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-bg p-2.5 text-[11.5px] leading-snug text-muted">{a.details}</pre>}
    </div>
  );
}

/** Alertes techniques : erreurs serveur, synchro, cours, plantages, écrans tombés (regroupées si elles se répètent). */
function AlertsSection() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["alerts"], queryFn: () => api<{ alerts: AlertRow[] }>("/alerts") });
  const open = list.data?.alerts.filter((a) => !a.resolvedAt) ?? [];
  const resolve = (id: number) => api(`/alerts/${id}/resolve`, { method: "POST" }).then(() => qc.invalidateQueries({ queryKey: ["alerts"] }));
  return (
    <Section id="alertes" title={open.length ? t("Alertes ({n})", { n: open.length }) : t("Alertes")} scope="admin">
      <Card className="divide-y divide-line">
        {open.map((a) => (
          <AlertItem key={a.id} alert={a} onResolve={() => resolve(a.id)} />
        ))}
        {!open.length && <div className="px-4 py-3 text-sm text-muted">{t("Aucune alerte en cours.")}</div>}
      </Card>
    </Section>
  );
}

type AuditRow = { id: number; at: string; via: string; action: string; target: string | null; details: string | null; user: string | null };
type DepotToken = { id: number; name: string; created_at: string; last_used_at: string | null };

/** `local` : un programme de l'ordinateur, dont `client` n'est que le nom qu'il s'est donné (ou rien). */
type Grant = { id: number; client: string | null; local?: boolean; actions: boolean; createdAt: string; lastUsedAt: string | null };
/** Nom d'un accès : celui d'un assistant reconnu tel quel, celui d'un programme de l'ordinateur entre guillemets, comme une citation. */
const grantName = (g: Grant) => (!g.local && g.client ? g.client : g.client ? t("« {nom} », programme de cet ordinateur", { nom: g.client }) : t("Programme de cet ordinateur"));
/** Les assistants reconnus autres que Claude, dont la marche à suivre est donnée à part. */
const OTHER_ASSISTANTS = MCP_CLIENTS.filter((c) => c.name !== "Claude")
  .map((c) => c.name)
  .join(", ");

/** Applications connectées : accès accordés à un assistant (serveur MCP), à retirer ici. */
function ConnectedAppsSection() {
  const qc = useQueryClient();
  const grants = useQuery({ queryKey: ["oauth-grants"], queryFn: () => api<{ grants: Grant[] }>("/oauth/grants") });
  // L'appli de bureau ne sort pas de l'ordinateur : seul un assistant installé dessus peut la joindre.
  const desktop = useDesktop();
  const url = `${window.location.origin}/api/mcp`;
  async function revoke(g: Grant) {
    if (!(await ask(t("Retirer l'accès de « {nom} » ? Il faudra refaire la connexion depuis cette application.", { nom: g.client ?? t("Programme de cet ordinateur") }), { action: t("Retirer"), danger: true }))) return;
    try {
      await api(`/oauth/grants/${g.id}`, { method: "DELETE" });
      await qc.invalidateQueries({ queryKey: ["oauth-grants"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Retrait impossible"));
    }
  }
  return (
    <Section id="applications" title={t("Applications connectées")}>
      <Card className="divide-y divide-line">
        <div className="px-4 py-3 text-sm text-muted">
          {desktop
            ? t("Un assistant installé sur cet ordinateur (Claude Code, Codex, un éditeur de code) peut interroger Pécule à cette adresse, tant que l'appli est ouverte. L'accord se donne dans ton navigateur, où tu te connectes par ton mot de passe — il t'en faut donc un — et où tu choisis entre lecture seule et lecture et actions.")
            : t("Pour interroger Pécule depuis l'appli Claude (web, ordinateur, iPhone) : dans Claude, Personnaliser → Connecteurs → Ajouter un connecteur personnalisé, avec cette adresse. Pécule te demande alors de te connecter et de choisir entre lecture seule et lecture et actions.")}
          <button type="button" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success(t("Adresse copiée")))} className="press card mt-2 flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-xs text-ink">
            <span className="truncate">{url}</span>
            <Copy size={14} className="shrink-0 text-accent" />
          </button>
          <p className="mt-3">{t("Depuis Claude Code, lance cette commande, puis « /mcp » dans une session pour te connecter :")}</p>
          <ServerCommand text={`claude mcp add --transport http pecule ${url}`} className="card" />
          <p className="mt-3">
            {desktop
              ? t("Un assistant en ligne — l'appli Claude sur le web ou sur iPhone, par exemple — ne peut pas joindre un Pécule qui ne sort pas de cet ordinateur : pour cela, il faut un Pécule installé sur un serveur.")
              : t("Un autre assistant se branche sur la même adresse et ouvre le même écran d'accord, pour ta vue seulement : {assistants}, ou un assistant installé sur ton ordinateur (Codex, un éditeur de code, un terminal).", { assistants: OTHER_ASSISTANTS })}
          </p>
          <p className="mt-3">{t("Un outil qui ne sait pas faire cette connexion envoie l'en-tête « Authorization: Bearer » suivi d'un jeton d'administration : il agit alors avec tous les droits de l'administrateur, qui crée ce jeton dans le bloc « Jetons d'administration ».")}</p>
        </div>
        {grants.data?.grants.map((g) => (
          <div key={g.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span>
              {grantName(g)} · {g.actions ? t("lecture et actions") : t("lecture seule")}
              <span className="block text-xs text-muted">
                {t("connecté le {date}", { date: dateFr(g.createdAt) })} · {g.lastUsedAt ? t("utilisé {quand}", { quand: timeAgo(g.lastUsedAt) }) : t("jamais utilisé")}
              </span>
            </span>
            <button type="button" onClick={() => revoke(g)} className={ICON_BUTTON} aria-label={t("Retirer l'accès de {nom}", { nom: grantName(g) })} title={t("Retirer l'accès de {nom}", { nom: grantName(g) })}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {grants.data && !grants.data.grants.length && <div className="px-4 py-3 text-sm text-muted">{t("Aucune application connectée.")}</div>}
      </Card>
    </Section>
  );
}

/** Raccourci iPhone « Envoyer à Pécule » : jetons personnels limités au dépôt de fichiers. */
function ShortcutSection() {
  const qc = useQueryClient();
  const tokens = useQuery({ queryKey: ["tokens"], queryFn: () => api<{ tokens: DepotToken[] }>("/tokens") });
  const [fresh, setFresh] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const url = `${window.location.origin}/api/inbox`;
  async function create() {
    try {
      const r = await api<{ token: string }>("/tokens", { method: "POST", json: { name: t("Raccourci iPhone") } });
      setFresh(r.token);
      setHelp(true);
      await qc.invalidateQueries({ queryKey: ["tokens"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Création impossible"));
    }
  }
  async function revoke(tok: DepotToken) {
    if (!(await ask(t("Révoquer « {nom} » ? Le raccourci qui l'utilise ne fonctionnera plus.", { nom: tok.name }), { action: t("Révoquer"), danger: true }))) return;
    await api(`/tokens/${tok.id}`, { method: "DELETE" });
    await qc.invalidateQueries({ queryKey: ["tokens"] });
  }
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success(t("Copié")));
  return (
    <Section id="raccourci" title={t("Raccourci iPhone « Envoyer à Pécule »")}>
      <Card className="divide-y divide-line">
        <div className="px-4 py-3 text-sm text-muted">
          {t("Depuis la feuille de partage (Mail, Fichiers, Photos…), envoie un PDF ou une photo : l'IA le reconnaît et le range dans Factures ou dans le coffre de documents.")}
        </div>
        {tokens.data?.tokens.map((tok) => (
          <div key={tok.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span>
              {tok.name}
              <span className="block text-xs text-muted">
                {t("créé le {date}", { date: dateFr(tok.created_at) })} · {tok.last_used_at ? t("utilisé {quand}", { quand: timeAgo(tok.last_used_at) }) : t("jamais utilisé")}
              </span>
            </span>
            <button type="button" onClick={() => revoke(tok)} className={ICON_BUTTON} aria-label={t("Révoquer")} title={t("Révoquer")}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {fresh && (
          <div className="space-y-2 px-4 py-3 text-sm">
            <div className="font-medium text-warn">{t("Copie ce jeton maintenant : il ne sera plus affiché.")}</div>
            <button type="button" onClick={() => copy(`Bearer ${fresh}`)} className="press card flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-xs">
              <span className="truncate">Bearer {fresh}</span>
              <Copy size={14} className="shrink-0 text-accent" />
            </button>
          </div>
        )}
        <div className="flex gap-2 px-4 py-3">
          <button type="button" onClick={create} className="press flex-1 rounded-xl bg-accent py-2.5 text-sm font-semibold text-white">
            {t("Créer un jeton")}
          </button>
          <button type="button" onClick={() => setHelp((h) => !h)} className="press flex-1 rounded-xl bg-bg py-2.5 text-sm font-semibold text-accent">
            {help ? t("Masquer le mode d'emploi") : t("Mode d'emploi")}
          </button>
        </div>
        {help && (
          <ol className="list-decimal space-y-1.5 py-3 pl-9 pr-4 text-sm">
            <li>{t("App Raccourcis → « + » → nommez le raccourci « Envoyer à Pécule ».")}</li>
            <li>{t("Réglages du raccourci (ⓘ) : activez « Afficher dans la feuille de partage », types acceptés : Fichiers, PDF, Images.")}</li>
            <li>
              {t("Ajoute l'action « Obtenir le contenu de l'URL » :")}
              <button type="button" onClick={() => copy(`${url}?name=document`)} className="ml-1 font-mono text-xs text-accent underline">
                {url}?name=…
              </button>{" "}
              {t("(après « name= », insérez la variable « Entrée du raccourci → Nom »).")}
            </li>
            <li>{t("Méthode POST ; en-tête « Authorization » = le jeton copié (« Bearer pec_… ») ; corps de la requête : Fichier → « Entrée du raccourci ».")}</li>
            <li>{t("Ajoute « Afficher la notification » avec le résultat (titre du document rangé).")}</li>
          </ol>
        )}
      </Card>
    </Section>
  );
}

const VIA: Record<string, string> = { ecran: t("écran"), api: t("jeton admin"), assistant: t("assistant"), mcp: "Claude (MCP)", raccourci: t("Raccourci iPhone"), systeme: t("système") };

/** Journal des modifications : qui a changé quoi, depuis l'écran, l'assistant ou le jeton d'administration. */
function AuditSection() {
  const [show, setShow] = useState(false);
  const list = useQuery({ queryKey: ["audit"], queryFn: () => api<{ entries: AuditRow[] }>("/audit?limit=40"), enabled: show });
  return (
    <Section id="journal" title={t("Journal des modifications")}>
      {!show ? (
        <button type="button" onClick={() => setShow(true)} className="press card w-full py-3 text-sm font-medium text-accent">
          {t("Afficher les 40 dernières modifications")}
        </button>
      ) : (
        <Card className="max-h-[28rem] divide-y divide-line overflow-y-auto">
          {list.data?.entries.map((e) => (
            <div key={e.id} className="px-4 py-2.5 text-sm" title={e.details ?? undefined}>
              <div className="truncate font-medium">{e.action}</div>
              <div className="truncate text-xs text-muted">
                {e.user ?? t("Système")} · {VIA[e.via] ?? e.via} · {dateFr(e.at)} {e.at.slice(11, 16)}
                {e.target && ` · ${e.target}`}
              </div>
            </div>
          ))}
          {list.data && !list.data.entries.length && <div className="px-4 py-3 text-sm text-muted">{t("Aucune modification enregistrée pour l'instant.")}</div>}
        </Card>
      )}
    </Section>
  );
}

/** Ce que l'assistant a retenu des conversations (par membre) : consultable et effaçable. */
function MemorySection() {
  const qc = useQueryClient();
  const mem = useQuery({ queryKey: ["assistant-memories"], queryFn: () => api<{ memories: { id: number; content: string; created_at: string }[] }>("/assistant/memories") });
  const list = mem.data?.memories ?? [];
  const remove = (id: number) =>
    api(`/assistant/memories/${id}`, { method: "DELETE" })
      .then(() => qc.invalidateQueries({ queryKey: ["assistant-memories"] }))
      .then(() => toast.success(t("Fait oublié")))
      .catch((e) => toast.error(e instanceof Error ? e.message : t("Suppression impossible")));
  return (
    <Section id="memoire" title={t("Mémoire de l'assistant ({n})", { n: list.length })} scope="moi">
      <Card className="divide-y divide-line">
        {list.map((m) => (
          <div key={m.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
            <span>
              {m.content}
              <span className="ml-2 text-xs text-muted">{dateFr(m.created_at.slice(0, 10))}</span>
            </span>
            <button type="button" aria-label={t("Oublier ce fait")} title={t("Oublier ce fait")} onClick={() => remove(m.id)} className={ICON_BUTTON}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {!list.length && <div className="px-4 py-3 text-sm text-muted">{t("Rien pour l'instant. Dis par exemple à l'assistant « souviens-toi que… » ; il retient aussi de lui-même ce que tu lui expliques (contexte, prélèvements, préférences).")}</div>}
      </Card>
      <p className="mt-2 px-1 text-xs text-muted">{t("Ces faits sont propres à chaque membre et joints aux consignes de l'assistant à chaque conversation.")}</p>
    </Section>
  );
}

/**
 * Ce que l'appli de bureau fait sur cet ordinateur hors de sa fenêtre : la pastille de son icône, son ouverture avec
 * la session. Une ligne ne se montre que si la fenêtre dit savoir le faire (`data-pecule-pastille`,
 * `data-pecule-ouverture`), quel que soit le système — sous Linux, la pastille ne se propose que là où le bureau a
 * un lanceur pour la porter, et à l'appli inscrite au menu des applications. L'ouverture avec la session est tenue par le système :
 * l'interrupteur montre ce qu'il en dit — que la fenêtre récrit après chaque geste et à chaque retour devant elle —,
 * jamais ce qu'on vient de demander. Sous Windows et sous Linux, fermer la fenêtre quitte Pécule — rien n'y ramènerait
 * une fenêtre cachée, là où le Mac a son Dock — : une ligne le garde ouvert, fenêtre fermée, son icône dans la zone
 * de notification de Windows ou parmi celles que montre un bureau de Linux (`useShellClosing` : elle ne se montre que
 * là où la fenêtre sait le faire — sous Linux, tant que le bureau a de quoi montrer cette icône, ce que la fenêtre
 * redit chaque minute).
 */
function ShellComfortSetting() {
  const shell = useShell();
  const badgeAble = useShellBadgeAble();
  const badge = useBadgeWanted();
  const login = useShellLogin();
  const closing = useShellClosing();
  const menuEntry = useShellMenuEntry();
  if (!shell || (!badgeAble && !login && !closing && !menuEntry)) return null;
  // Sous Linux, c'est le lanceur du bureau qui la porte — un dock, une barre des tâches : l'écran ne sait pas lequel.
  const badgeLabel = shellOnWindows() ? t("Pastille sur l'icône de la barre des tâches") : shellOnLinux() ? t("Pastille sur l'icône de Pécule") : t("Pastille sur l'icône du Dock");
  const loginLabel = t("Ouvrir Pécule à l'ouverture de session");
  const closingLabel = t("Garder Pécule ouvert, fenêtre fermée");
  const menuEntryLabel = t("Pécule dans le menu des applications");
  return (
    <Section id="ordinateur" title={t("L'appli sur cet ordinateur")} scope="appareil">
      <Card className="divide-y divide-line">
        {badgeAble && (
          <SettingRow toggle id="pastille" label={badgeLabel} hint={t("L'icône de Pécule porte le nombre de lignes de « À traiter » : tu vois s'il y a quelque chose à faire sans ouvrir l'appli.")}>
            <Switch checked={badge} label={badgeLabel} onChange={setBadgeWanted} />
          </SettingRow>
        )}
        {login && (
          <SettingRow toggle id="ouverture-session" label={loginLabel} hint={t("Pécule se lance de lui-même quand tu ouvres ta session sur cet ordinateur.")}>
            <Switch checked={login !== "non"} label={loginLabel} onChange={(on) => shellAction("ouverture", { geste: on ? "oui" : "non" })} />
          </SettingRow>
        )}
        {login === "a-approuver" && (
          <div className="space-y-3 px-4 py-3" data-ouverture="a-approuver">
            <p className="text-sm text-muted">{t("L'ouverture de Pécule avec ta session est coupée dans les réglages de cet ordinateur. Rétablis-la là-bas, parmi les applis qui s'ouvrent avec la session, puis reviens ici.")}</p>
            <button type="button" onClick={() => shellAction("ouverture", { geste: "reglages" })} className="press flex items-center gap-2 rounded-lg bg-card px-4 py-2.5 text-[14px] font-semibold ring-1 ring-line">
              <Power size={16} /> {t("Ouvrir les réglages de l'ordinateur")}
            </button>
          </div>
        )}
        {closing && (
          <SettingRow
            toggle
            id="fenetre-fermee"
            label={closingLabel}
            hint={
              shellOnLinux()
                ? t("Fermer la fenêtre ne quitte plus Pécule : il reste ouvert, son icône parmi celles que ton bureau montre pour les applis qui tournent. Ses notifications continuent d'arriver ; un clic sur cette icône, ou « Ouvrir Pécule » dans son menu, le rouvre. Pour l'arrêter : « Quitter Pécule », dans le menu de cette icône ou dans le menu Fichier. Si ton bureau cesse de montrer ces icônes, fermer la fenêtre quitte de nouveau Pécule.")
                : t("Fermer la fenêtre ne quitte plus Pécule : il reste ouvert près de l'horloge, dans la zone de notification de Windows — sous sa flèche, si son icône n'y est pas en vue. Ses notifications continuent d'arriver, et un clic sur son icône le rouvre aussitôt. Pour l'arrêter : « Quitter Pécule », dans le menu de cette icône ou dans le menu Fichier.")
            }
          >
            <Switch checked={closing === "garder"} label={closingLabel} onChange={(on) => shellAction("fermeture", { geste: on ? "garder" : "quitter" })} />
          </SettingRow>
        )}
        {menuEntry && (
          <SettingRow
            toggle
            id="menu-des-applications"
            label={menuEntryLabel}
            hint={t("Pécule se lance depuis son fichier, sans rien installer : il s'ajoute de lui-même au menu des applications de ta session, avec son icône, et ton navigateur sait lui rendre la main quand tu te connectes à un Pécule en ligne. Si tu déplaces ce fichier, l'entrée suit au lancement suivant. Coupé, Pécule se retire du menu ; tes données ne bougent pas.")}
          >
            <Switch checked={menuEntry === "oui"} label={menuEntryLabel} onChange={(on) => shellAction("inscription", { geste: on ? "oui" : "non" })} />
          </SettingRow>
        )}
      </Card>
    </Section>
  );
}

/**
 * Où vivent les données, dans la fenêtre de l'appli de bureau : sur cet ordinateur, ou sur un serveur dont elle n'est
 * que la fenêtre. « Changer de Pécule… » (aussi dans le menu de l'appli) ouvre l'écran de la fenêtre qui montre, par
 * un schéma, où l'appli est reliée et où elle le serait ; rien ne s'arrête tant qu'un autre Pécule n'y est pas choisi.
 */
function ShellPlaceSetting() {
  const shell = useShell();
  const desktop = useDesktop();
  if (!shell) return null;
  const server = window.location.host;
  const Place = desktop ? Laptop : Server;
  return (
    <Section id="lieu" title={t("Où sont tes données")} scope="appareil">
      <Card className="space-y-3 p-4">
        {/* L'appli, et là où vit le Pécule qu'elle ouvre. */}
        <div className="flex items-center gap-3" data-lieu={desktop ? "ici" : "en-ligne"}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent" aria-hidden>
            <AppWindowMac size={20} />
          </span>
          <span className="w-8 shrink-0 border-t-2 border-dotted border-muted/60" aria-hidden />
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent" aria-hidden>
            <Place size={20} />
          </span>
          <span className="min-w-0 truncate text-[15px] font-medium">{desktop ? t(SHELL_TEXTS.schemaHere) : server}</span>
        </div>
        <p className="text-sm">
          {desktop
            ? t("Ce Pécule et sa base vivent sur cet ordinateur. Rien n'en sort.")
            : t("Ce Pécule vit sur {serveur} : l'appli n'en est que la fenêtre, rien n'est copié ni gardé sur cet ordinateur.", { serveur: server })}
        </p>
        <p className="text-sm text-muted">{t("Tu peux ouvrir l'appli sur un autre Pécule. Elle te montre d'abord ce que cela change, et rien ne bouge tant que tu n'as pas choisi.")}</p>
        <button type="button" onClick={() => shellAction("changer")} className="press flex items-center gap-2 rounded-lg bg-card px-4 py-2.5 text-[14px] font-semibold ring-1 ring-line">
          <ArrowLeftRight size={16} /> {t("Changer de Pécule…")}
        </button>
      </Card>
    </Section>
  );
}

/**
 * L'allure de Pécule sur cet appareil, une ligne par réglage : le style, clair ou sombre, la couleur, la densité
 * (ordinateur), la taille (appli de bureau : c'est sa fenêtre qui agrandit ou réduit tout Pécule, et qui le retient)
 * et les thèmes de l'année. Les commandes sont celles de la présentation de bienvenue (components/LookChoice.tsx).
 */
function LookSettings() {
  const { seasons } = useAppearance();
  const desktop = useMedia("(min-width: 768px)");
  const shell = useShell();
  const zoom = useZoom();
  const current = seasonAt(new Date(), seasons, [], region().country);
  // Une taille prise par le menu de l'appli, hors de celles proposées ici, se montre à sa place.
  const levels = [...new Set<number>([...ZOOM_LEVELS, zoom])].sort((a, b) => a - b);
  return (
    <Section id="apparence" title={t("Apparence")} scope="appareil">
      <Card className="divide-y divide-line">
        <SettingRow stacked label={t("Style")} hint={t("L'allure d'ensemble de l'appli, et la place de son menu sur ordinateur.")}>
          <StyleChoice />
        </SettingRow>
        <SettingRow wide label={t("Clair ou sombre")} hint={t("« Auto » suit le réglage de l'appareil.")}>
          <ThemeChoice />
        </SettingRow>
        <SettingRow stacked label={t("Couleur")} hint={current ? t("En ce moment, le thème {nom} remplace ta couleur.", { nom: SEASONS[current].label }) : t("Les boutons, les liens, ce qui est choisi.")}>
          <AccentChoice />
        </SettingRow>
        {desktop && (
          <SettingRow wide label={t("Densité")} hint={t("« Compacte » resserre les marges et les lignes pour montrer plus d'opérations par écran, sans réduire le texte.")}>
            <DensityChoice />
          </SettingRow>
        )}
        {shell && (
          <SettingRow
            wide
            label={t("Taille de l'affichage")}
            hint={
              // Le menu de l'appli et ses touches ne portent pas le même nom sur un Mac et dans une fenêtre qui
              // porte sa barre de menus (Windows, Linux).
              shellBarInWindow()
                ? t("Tout Pécule en plus petit ou en plus grand, sur cet ordinateur. Aussi par le menu Affichage de l'appli (Ctrl + et Ctrl −), ou par Ctrl et la molette de la souris.")
                : t("Tout Pécule en plus petit ou en plus grand, sur cet ordinateur. Aussi par le menu Présentation de l'appli (⌘+ et ⌘−).")
            }
          >
            <Segmented<string> value={String(zoom)} onChange={(v) => shellAction("zoom", { niveau: v })} options={levels.map((level) => ({ value: String(level), label: `${level} %` }))} />
          </SettingRow>
        )}
        <SettingRow
          id="themes"
          wide
          label={t("Thèmes de l'année")}
          hint={t("Aucun au départ. Activés, ils changent l'allure de l'appli au fil de l'année : les fêtes sont plus marquées, les saisons habillent le reste. Les couleurs des graphiques ne changent jamais.")}
        >
          <SeasonChoice />
        </SettingRow>
        <div className="px-4 py-3">
          <Disclosure show={t("Voir les thèmes de l'année")} hide={t("Masquer les thèmes de l'année")}>
            <ThemesList />
          </Disclosure>
        </div>
      </Card>
    </Section>
  );
}

/** Les thèmes de l'année, un à un, avec leur aperçu : les fêtes à venir, puis les saisons. */
function ThemesList() {
  const { seasons, previewing, setPreview } = useAppearance();
  const now = new Date();
  const current = seasonAt(now, seasons, [], region().country);
  const next = upcomingSeasons(now, 11, region().country); // toutes les fêtes de l'année, pour pouvoir les voir en aperçu
  const fmt = (d: Date) => d.toLocaleDateString(locale(), { day: "numeric", month: "long" });
  const preview = (x: Season) => {
    if (previewing === x) return setPreview(null);
    sessionStorage.setItem("pecule.decor.preview", x);
    setPreview(x);
  };
  const row = (x: Season, when: string) => (
    <div key={`${x}-${when}`} className="flex items-center justify-between gap-3 py-2 text-sm">
      <span>
        {SEASONS[x].emoji} {SEASONS[x].label}
        <span className="ml-2 text-xs text-muted">
          {current === x ? `${t("en ce moment")} · ` : ""}
          {when}
        </span>
      </span>
      <button type="button" onClick={() => preview(x)} className={clsx("press shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ring-1", previewing === x ? "bg-accent text-white ring-accent" : "text-accent ring-line")}>
        {previewing === x ? t("Arrêter l'aperçu") : t("Aperçu")}
      </button>
    </div>
  );
  return (
    <div className="space-y-3">
      <div id="fetes" className="scroll-mt-20">
        <h3 className="text-[13px] font-semibold text-muted">{t("Prochaines fêtes")}</h3>
        <div className="divide-y divide-line">{next.map((x) => row(x.season, t("du {debut} au {fin}", { debut: fmt(x.start), fin: fmt(x.end) })))}</div>
      </div>
      {/* Hémisphère sud : les saisons y sont inversées, aucun thème de saison ne s'y applique. */}
      {!SOUTHERN.has(region().country) && (
        <div id="saisons" className="scroll-mt-20">
          <h3 className="text-[13px] font-semibold text-muted">{t("Saisons")}</h3>
          <div className="divide-y divide-line">{(["hiver", "printemps", "ete", "automne"] as const).map((x) => row(x, SEASONS[x].dates))}</div>
        </div>
      )}
      {previewing && <p className="text-xs text-muted">{t("Aperçu de {nom} jusqu'à la fermeture de l'appli ; le décor s'affiche sur le tableau de bord.", { nom: SEASONS[previewing].label })}</p>}
    </div>
  );
}

/** Données gardées sur l'appareil pour une ouverture instantanée, même sans réseau. */
function OfflineSetting() {
  const [on, setOn] = useState(offlineCacheEnabled);
  return (
    <Card>
      <SettingRow
        toggle
        label={t("Garder les dernières données sur cet appareil")}
        hint={t("Les données de synthèse (soldes, mois, patrimoine, budget, opérations récentes), 7 jours au plus : l'appli s'ouvre tout de suite, même sans réseau. Effacées à la déconnexion ; jamais les factures, documents ni conversations.")}
      >
        <Switch
          checked={on}
          label={t("Ouverture instantanée")}
          onChange={(next) => {
            setOfflineCache(next);
            setOn(next);
            if (!next) toast.success(t("Données effacées de cet appareil"));
            else toast.success(t("Actif au prochain lancement de l'appli"));
          }}
        />
      </SettingRow>
    </Card>
  );
}

/** Abonnement iCal : l'échéancier dans Calendrier Apple (lien privé, montré une seule fois). */
function CalendarSection() {
  const qc = useQueryClient();
  const link = useQuery({ queryKey: ["calendar-link"], queryFn: () => api<{ link: { created_at: string; last_used_at: string | null } | null }>("/calendar-link") });
  const [url, setUrl] = useState<string | null>(null);
  async function create() {
    if (link.data?.link && !(await ask(t("Un nouveau lien remplace l'ancien : les agendas abonnés à l'ancien ne se mettront plus à jour. Continuer ?"), { action: t("Nouveau lien") }))) return;
    try {
      const r = await api<{ url: string }>("/calendar-link", { method: "POST" });
      setUrl(r.url);
      await qc.invalidateQueries({ queryKey: ["calendar-link"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Création impossible"));
    }
  }
  async function revoke() {
    if (!(await ask(t("Couper l'abonnement ? Les agendas abonnés ne recevront plus l'échéancier."), { action: t("Couper##abonnement"), danger: true }))) return;
    await api("/calendar-link", { method: "DELETE" });
    setUrl(null);
    await qc.invalidateQueries({ queryKey: ["calendar-link"] });
  }
  const webcal = url?.replace(/^https?:/, "webcal:");
  return (
    <Section id="calendrier" title={t("Échéancier dans Calendrier")}>
      <Card className="divide-y divide-line">
        <div className="px-4 py-3 text-sm text-muted">
          {t("Abonne Calendrier (iPhone, Mac) à ton échéancier : tâches, mensualités, fins de crédit, garanties, documents qui expirent, calendrier fiscal, avec un rappel la veille. Mis à jour toutes les 6 heures ; le lien est privé, garde-le pour toi.")}
        </div>
        {url ? (
          <div className="space-y-2 px-4 py-3 text-sm">
            <div className="font-medium text-warn">{t("Copie ce lien maintenant : il ne sera plus affiché.")}</div>
            <div className="break-all rounded-lg bg-bg p-2 font-mono text-[12px]">{url}</div>
            <div className="flex flex-wrap gap-2">
              <a href={webcal} className="press rounded-lg bg-accent px-3 py-2 text-[13px] font-semibold text-white">
                {t("S'abonner sur cet appareil")}
              </a>
              <button type="button" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success(t("Lien copié")))} className="press rounded-lg bg-card px-3 py-2 text-[13px] font-semibold ring-1 ring-line">
                {t("Copier le lien")}
              </button>
            </div>
          </div>
        ) : link.data?.link ? (
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span>
              {t("Abonnement actif depuis le {date}", { date: dateFr(link.data.link.created_at.slice(0, 10)) })}
              {link.data.link.last_used_at && <span className="text-muted"> · {t("lu {quand}", { quand: timeAgo(link.data.link.last_used_at) })}</span>}
            </span>
            <span className="flex shrink-0 gap-3">
              <button type="button" onClick={create} className="text-[13px] font-medium text-accent">
                {t("Nouveau lien")}
              </button>
              <button type="button" onClick={revoke} className="text-[13px] font-medium text-neg">
                {t("Couper##abonnement")}
              </button>
            </span>
          </div>
        ) : (
          <button type="button" onClick={create} className="press w-full px-4 py-3 text-left text-[15px] font-medium text-accent">
            {t("Créer le lien d'abonnement")}
          </button>
        )}
      </Card>
    </Section>
  );
}

/* ---------- Mode démo ---------- */

function DemoUnavailable({ what }: { what: string }) {
  // Une seule phrase à traduire ; « {quoi} » y marque la place du nom, rendu en gras.
  const [before, after = ""] = t("{quoi} : indisponible en mode démo (rien ne doit toucher à tes vrais appareils ni à tes vrais accès).").split("{quoi}");
  return (
    <Card className="flex items-start gap-3 p-4 text-sm">
      <Presentation size={18} className="mt-0.5 shrink-0 text-muted" />
      <span>
        {before}
        <b>{what}</b>
        {after}
      </span>
    </Card>
  );
}

/** Bandeau en tête des Réglages pendant une démo (iPhone). */
function DemoBanner() {
  return (
    <Link to="/reglages/demo" className="press card flex items-center gap-3 p-4">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#0f766e] text-white">
        <Presentation size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t("Mode démo actif")}</span>
        <span className="block text-[12px] text-muted">{t("Données fictives. Touche pour en sortir.")}</span>
      </span>
      <ChevronRight size={17} className="text-muted" />
    </Link>
  );
}

function DemoSection() {
  const me = useMe();
  const qc = useQueryClient();
  const access = useAccess();
  const [busy, setBusy] = useState(false);
  const demo = me.data?.user?.demo === true;
  const available = me.data?.demoAvailable !== false;
  async function run(fn: () => Promise<void>, fail: string) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setBusy(false);
      toast.error(e instanceof Error && e.name === "NotAllowedError" ? t("Opération annulée.") : e instanceof Error ? e.message : fail);
    }
  }
  return (
    <Section id="demo" title={t("Mode démo")}>
      <Card className="space-y-3 p-4 text-sm leading-relaxed">
        {demo ? (
          <>
            <p>
              <b>{t("Le mode démo est actif.")}</b> {t("Tout ce que tu vois est fictif : la famille, les comptes, les opérations, les factures, le patrimoine. Tes vraies données restent cachées.")}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => leaveDemo(qc, access.data), t("Sortie impossible"))}
              className="press flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 font-semibold text-white disabled:opacity-60"
            >
              <ScanFace size={19} /> {busy ? t("Vérification…") : t("Quitter le mode démo")}
            </button>
            <p className="text-[12px] text-muted">{access.data && !access.data.passkeys ? t("Ton mot de passe est demandé : personne ne peut sortir de la démo à ta place.") : t("Face ID, Touch ID ou le code de l'appareil est demandé : personne ne peut sortir de la démo à ta place.")}</p>
          </>
        ) : (
          <>
            <p>{t("Montre Pécule sans rien dévoiler : l'appli passe sur une famille imaginaire, avec ses comptes, ses opérations, ses factures, son patrimoine et son échéancier. Tout fonctionne, l'assistant compris, mais sur ces données fictives.")}</p>
            <ul className="list-disc space-y-1 pl-5 text-muted">
              <li>{t("Sur cet appareil seulement : les autres membres et tes autres appareils restent sur les vraies données.")}</li>
              <li>{t("Pour revenir à tes données : Face ID ou Touch ID.")}</li>
              <li>{t("Synchronisation, notifications et clés d'accès sont coupées pendant la démo ; les données fictives sont remises à neuf chaque jour.")}</li>
            </ul>
            <button
              type="button"
              disabled={busy || !available}
              onClick={() => run(() => enterDemo(qc), t("Mode démo indisponible"))}
              className="press flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 font-semibold text-white disabled:opacity-60"
            >
              <Presentation size={18} /> {busy ? t("Préparation de la démo…") : available ? t("Passer en mode démo") : t("Mode démo non configuré")}
            </button>
          </>
        )}
      </Card>
    </Section>
  );
}
