import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AppWindowMac, QrCode as QrIcon, ShieldCheck, TriangleAlert } from "lucide-react";
import { api, useMe } from "../api.ts";
import { useAccess } from "../access.ts";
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
 *
 * L'accord se donne aussi d'un autre appareil (`ailleurs`) : le téléphone qui garde la clé d'accès a lu le QR code
 * de l'écran qui demande à entrer — la fenêtre de l'appli, ou un navigateur qui ne lit qu'une clé de sécurité. Rien
 * ne peut alors revenir à cet écran par une adresse : la page montre le code à taper que le serveur a créé avec
 * l'accord, et dit de ne le donner à personne. Ce même code sert de repli dans le navigateur de l'ordinateur, quand
 * il n'a pas su rendre la main à l'appli.
 */
export function OpenApp() {
  const me = useMe();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const challenge = params.get("defi") ?? "";
  const state = params.get("etat") ?? "";
  // La demande vient d'un autre appareil, par son QR code : elle n'a pas de numéro, rien ne lui reviendra par une adresse.
  const elsewhere = params.get("ailleurs") === "1";
  const valid = isLoginChallenge(challenge) && (elsewhere || isLoginToken(state));
  const user = me.data?.user;
  const access = useAccess().data;
  const shown = valid ? shownCodeOf(challenge) : "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // L'adresse qui rend le code à l'appli, une fois l'accord donné.
  const [link, setLink] = useState<string | null>(null);
  // Le code à taper sur l'écran qui a fait la demande, si ce Pécule l'admet.
  const [typed, setTyped] = useState<string | null>(null);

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
      const r = await api<{ code: string; typed?: string }>("/auth/window/code", { method: "POST", json: { challenge } });
      setTyped(r.typed ?? null);
      // D'un autre appareil, il n'y a pas d'appli à rouvrir ici : le code se tape là-bas.
      if (elsewhere) {
        if (!r.typed) setError(t("Ce Pécule n'admet pas l'entrée par un code à taper : son administrateur l'a coupée."));
        return;
      }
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
        : elsewhere && access && access.codeLogin !== true
          ? t("Ce Pécule n'admet pas l'entrée par un code à taper : son administrateur l'a coupée.")
          : null;
  return (
    <div className="safe-top mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-8">
      <div className="mb-6 flex flex-col items-center text-center">
        <AppLogo className="mb-4 size-16 rounded-[18px] shadow-lg" />
        <h1 className="text-2xl font-bold tracking-tight">{elsewhere ? t("Faire entrer un autre écran") : t("Ouvrir l'appli Pécule")}</h1>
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
      ) : elsewhere && typed ? (
        <div className="card space-y-3 px-4 py-4 text-center text-sm" data-accord="ailleurs">
          <p className="font-semibold">{t("Tape ce code sur l'autre écran")}</p>
          <div className="figure text-3xl tracking-widest" data-code-a-taper>
            {typed}
          </div>
          <p className="text-muted">{t("Il vaut cinq minutes et ne sert qu'une fois. Tu peux ensuite fermer cette page.")}</p>
          <p className="flex items-start gap-3 text-left text-warn">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            <span>{t("Ne le donne à personne : quelqu'un qui te le demande, par message ou au téléphone, veut entrer à ta place.")}</span>
          </p>
        </div>
      ) : link ? (
        <div className="card space-y-3 px-4 py-4 text-center text-sm">
          <p className="font-semibold">{t("Reviens à l'appli : elle s'ouvre, connectée.")}</p>
          <p className="text-muted">{t("Ton navigateur demande d'abord s'il peut ouvrir Pécule : accepte. Tu peux ensuite fermer cet onglet.")}</p>
          {/* Un lien, pour le navigateur qui n'a rien ouvert de lui-même : le code vaut deux minutes. */}
          <a href={link} className="press mx-auto block w-fit rounded-xl bg-accent px-5 py-3 font-semibold text-white shadow-lg">
            {t("Revenir à l'appli")}
          </a>
          {typed ? (
            <>
              {/* Le navigateur n'a pas su rouvrir l'appli : le même accord se porte à la main, par un code. */}
              <p className="text-muted">{t("Rien ne se passe ? Tape ce code dans l'appli, sur l'écran où elle attend ton navigateur :")}</p>
              <div className="figure text-2xl tracking-widest" data-code-a-taper>
                {typed}
              </div>
              <p className="text-muted">{t("Il vaut cinq minutes. Ne le donne à personne.")}</p>
            </>
          ) : (
            <p className="text-muted">{t("Rien ne se passe ? Vérifie que l'appli est à jour, puis relance la connexion depuis elle.")}</p>
          )}
        </div>
      ) : (
        <>
          <div className="card divide-y divide-line">
            <p className="flex items-start gap-3 px-4 py-3.5 text-sm">
              {elsewhere ? <QrIcon size={18} className="mt-0.5 shrink-0 text-accent" /> : <AppWindowMac size={18} className="mt-0.5 shrink-0 text-accent" />}
              <span>
                {elsewhere
                  ? t("L'écran dont tu viens de scanner le QR code demande à entrer dans ce Pécule : c'est ici que tu donnes ton accord.")
                  : t("L'appli Pécule de cet ordinateur demande à entrer : c'est ici que tu donnes ton accord.")}
              </span>
            </p>
            <p className="flex items-start gap-3 px-4 py-3.5 text-sm">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>{elsewhere ? t("Il sera connecté à ton compte, {membre}, comme cet appareil.", { membre: user.name }) : t("Elle sera connectée à ton compte, {membre}, comme ce navigateur.", { membre: user.name })}</span>
            </p>
            <div className="px-4 py-3.5 text-center">
              <div className="text-sm text-muted">{elsewhere ? t("L'autre écran doit afficher ce code") : t("L'appli doit afficher ce code")}</div>
              <div className="figure mt-1 text-3xl tracking-widest" data-code-court>
                {shown}
              </div>
            </div>
            <p className="flex items-start gap-3 px-4 py-3 text-sm text-warn">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              <span>
                {elsewhere
                  ? t("N'accepte que si tu viens de scanner ce QR code toi-même, sur un écran que tu as sous les yeux, et que le code est le même. Sinon, refuse.")
                  : t("N'accepte que si tu viens de lancer cette connexion toi-même depuis l'appli, et que le code est le même. Sinon, refuse.")}
              </span>
            </p>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => navigate("/", { replace: true })} disabled={busy} className="press card py-3.5 font-medium disabled:opacity-60">
              {t("Refuser")}
            </button>
            <button type="button" onClick={open} disabled={busy} className="press rounded-xl bg-accent py-3.5 font-semibold text-white shadow-lg disabled:opacity-60">
              {busy ? t("Un instant…") : elsewhere ? t("Donner mon accord") : t("Ouvrir l'appli")}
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
