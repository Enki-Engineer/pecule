import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AppWindowMac, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, useMe } from "../api.ts";
import { AppLogo } from "../components/AppLogo.tsx";
import { Spinner } from "../components/ui.tsx";
import { Login } from "./Auth.tsx";
import { shownCodeOf } from "../window-login.ts";
import { isLoginChallenge, isLoginToken, returnLink } from "../../lib/window-login.ts";
import { t } from "../../lib/i18n.ts";

/**
 * L'accord qui fait entrer la fenêtre de l'appli de bureau (`src/lib/window-login.ts`), donné dans le navigateur :
 * l'appli l'a ouvert ici parce que sa fenêtre ne sait pas présenter une clé d'accès. Le membre s'y connecte comme
 * d'habitude, voit qui il est et le code court que son appli affiche aussi, puis choisit « Ouvrir l'appli » : le
 * serveur crée un code à usage unique, et le navigateur le rend à l'appli par son schéma d'adresse. Rien ne part
 * sans ce geste — un lien reçu d'ailleurs mène ici, pas dans l'appli.
 */
export function OpenApp() {
  const me = useMe();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const challenge = params.get("defi") ?? "";
  const state = params.get("etat") ?? "";
  const valid = isLoginChallenge(challenge) && isLoginToken(state);
  const user = me.data?.user;
  const shown = valid ? shownCodeOf(challenge) : "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // L'adresse qui rend le code à l'appli, une fois l'accord donné.
  const [link, setLink] = useState<string | null>(null);

  // Cette page, avec sa demande : c'est là qu'on revient une fois connecté.
  const here = location.pathname + location.search;
  if (me.isPending) return <Spinner />;
  // Pas connecté : l'écran de connexion, à cette adresse même — elle garde la demande. Renvoyée à « /connexion », la
  // demande ne tenait plus qu'à la mémoire de l'onglet : l'adresse que montrait le navigateur, copiée dans un autre
  // pour s'y connecter, n'y menait plus, et l'appli attendait un retour qui ne pouvait pas venir (relevé le 13/12/2026).
  if (!user) return <Login stay={here} />;

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ code: string }>("/auth/window/code", { method: "POST", json: { challenge } });
      const back = returnLink(r.code, state);
      setLink(back);
      // Le navigateur demande s'il peut ouvrir l'appli, puis lui rend le code. S'il ne le fait pas de lui-même — le
      // geste est déjà loin pour lui —, l'écran garde un bouton qui y mène.
      window.location.assign(back);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Erreur inattendue"));
    } finally {
      setBusy(false);
    }
  }

  /** Un autre membre que celui qui est connecté ici : sa session se ferme, et la demande l'attend après sa connexion. */
  async function switchMember() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    qc.clear();
    navigate(here, { replace: true });
  }

  // La fenêtre de l'appli elle-même : c'est le navigateur qui doit ouvrir cette page.
  const problem = me.data?.shell
    ? t("Cette page s'ouvre dans ton navigateur, pas dans l'appli : relance la connexion depuis l'écran de connexion de l'appli.")
    : user.demo
      ? t("Quitte le mode démo pour ouvrir l'appli.")
      : !valid
        ? t("Demande incomplète : relance la connexion depuis l'appli.")
        : null;
  return (
    <div className="safe-top mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-8">
      <div className="mb-6 flex flex-col items-center text-center">
        <AppLogo className="mb-4 size-16 rounded-[18px] shadow-lg" />
        <h1 className="text-2xl font-bold tracking-tight">{t("Ouvrir l'appli Pécule")}</h1>
      </div>
      {problem ? (
        <>
          <p className="card px-4 py-4 text-center text-sm text-neg">{problem}</p>
          {/* En démo, on en sort en se reconnectant : la demande attend après la connexion. */}
          {user.demo && !me.data?.shell && valid && (
            <button type="button" onClick={switchMember} className="press mx-auto mt-4 block text-sm font-medium text-accent underline">
              {t("Se connecter avec ma clé d'accès")}
            </button>
          )}
        </>
      ) : link ? (
        <div className="card space-y-3 px-4 py-4 text-center text-sm">
          <p className="font-semibold">{t("Reviens à l'appli : elle s'ouvre, connectée.")}</p>
          <p className="text-muted">{t("Ton navigateur demande d'abord s'il peut ouvrir Pécule : accepte. Tu peux ensuite fermer cet onglet.")}</p>
          {/* Un lien, pour le navigateur qui n'a rien ouvert de lui-même : le code vaut deux minutes. */}
          <a href={link} className="press mx-auto block w-fit rounded-xl bg-accent px-5 py-3 font-semibold text-white shadow-lg">
            {t("Revenir à l'appli")}
          </a>
          <p className="text-muted">{t("Rien ne se passe ? Vérifie que l'appli est à jour, puis relance la connexion depuis elle.")}</p>
        </div>
      ) : (
        <>
          <div className="card divide-y divide-line">
            <p className="flex items-start gap-3 px-4 py-3.5 text-sm">
              <AppWindowMac size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>{t("L'appli Pécule de cet ordinateur demande à entrer : c'est ici que tu donnes ton accord.")}</span>
            </p>
            <p className="flex items-start gap-3 px-4 py-3.5 text-sm">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>{t("Elle sera connectée à ton compte, {membre}, comme ce navigateur.", { membre: user.name })}</span>
            </p>
            <div className="px-4 py-3.5 text-center">
              <div className="text-sm text-muted">{t("L'appli doit afficher ce code")}</div>
              <div className="figure mt-1 text-3xl tracking-widest" data-code-court>
                {shown}
              </div>
            </div>
            <p className="flex items-start gap-3 px-4 py-3 text-sm text-warn">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              <span>{t("N'accepte que si tu viens de lancer cette connexion toi-même depuis l'appli, et que le code est le même. Sinon, refuse.")}</span>
            </p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => navigate("/", { replace: true })} disabled={busy} className="press card py-3.5 font-medium disabled:opacity-60">
              {t("Refuser")}
            </button>
            <button type="button" onClick={open} disabled={busy} className="press rounded-xl bg-accent py-3.5 font-semibold text-white shadow-lg disabled:opacity-60">
              {busy ? t("Un instant…") : t("Ouvrir l'appli")}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-center text-sm text-neg">
              {error}
            </p>
          )}
          <button type="button" onClick={switchMember} className="press mx-auto mt-4 block text-xs text-muted underline">
            {t("Ce n'est pas toi ? Se connecter comme un autre membre")}
          </button>
        </>
      )}
    </div>
  );
}
