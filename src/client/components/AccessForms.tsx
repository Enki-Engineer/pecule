import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { api } from "../api.ts";
import { blockText, keyOnlyText, type Access } from "../access.ts";
import { useDesktop } from "../desktop.ts";
import { linkedSetupCode } from "../setup-code.ts";
import { enterByTypedCode, type WindowLogin } from "../window-login.ts";
import { QrCode } from "./QrCode.tsx";
import { addressGap, sameAt } from "../../lib/address.ts";
import { PASSWORD_MIN, passwordProblem, passwordProblemText } from "../../lib/password-rules.ts";
import { elsewherePath, readTyped, writtenTyped } from "../../lib/window-login.ts";
import { t } from "../../lib/i18n.ts";

/*
 * Les formulaires du mot de passe : en choisir un (inscription, réglages) et se connecter avec. La clé d'accès reste
 * proposée d'abord ; le mot de passe sert là où elle ne peut pas se créer, ou si le membre le préfère.
 */

const field = "card w-full px-4 py-3 text-base";
const errorOf = (e: unknown) => (e instanceof Error ? e.message : t("Erreur inattendue"));

/**
 * La page n'est pas ouverte à l'adresse de l'installation : rien n'y marchera. On dit où aller — la même page, à
 * cette adresse : un lien d'inscription y garde son jeton, le lien du premier démarrage son code. Sauf quand il n'y a
 * nulle part où aller (`addressGap` : « reglage ») : la page est en https, l'installation est restée réglée en http
 * sur le même nom — un proxy la sert en https et la joint en http. Renvoyer à l'adresse en http ramenait ici, sans
 * fin, et faisait perdre le lien : l'écran dit le réglage à corriger, à celui qui a installé.
 */
export function AddressNotice({ access }: { access: Access }) {
  // Le code d'installation reçu avec le lien du premier démarrage suit à la bonne adresse : il n'est gardé que pour celle-ci.
  const code = linkedSetupCode();
  const here = window.location.origin;
  if (addressGap(here, access.address) === "reglage")
    return (
      <div className="card w-full max-w-xs space-y-3 p-4 text-left text-sm [overflow-wrap:anywhere]" data-adresse="reglage">
        <p>{t("Cette page est ouverte à {ici}, mais ce Pécule est réglé sur {adresse} : son adresse est restée en http dans ses réglages. Tant qu'elle n'est pas corrigée, personne ne peut s'y connecter.", { ici: here, adresse: access.address })}</p>
        <p className="text-muted">
          {t("Si c'est toi qui l'as installé : donne-lui l'adresse que tu ouvres dans le navigateur — {reglage} —, redémarre-le, puis recharge cette page. C'est celle-là qu'il lui faut, même si ton proxy le joint en http. Sinon, préviens la personne qui l'a installé.", { reglage: `APP_URL=${here}` })}
        </p>
      </div>
    );
  return (
    <div className="card w-full max-w-xs space-y-3 p-4 text-left text-sm [overflow-wrap:anywhere]" data-adresse="ailleurs">
      <p>{blockText("adresse", access.address)}</p>
      <a href={sameAt(access.address, window.location, code)} className="press block rounded-xl bg-accent py-3 text-center font-semibold text-white">
        {t("Ouvrir {adresse}", { adresse: access.address.replace(/^https?:\/\//, "") })}
      </a>
    </div>
  );
}

/**
 * Dit avant le geste, là où le navigateur ne lit qu'une clé de sécurité (`usePasskeyReach`) : la clé d'accès gardée
 * dans un téléphone ne peut pas servir ici, et ce qui marche à la place. Le bouton de la clé d'accès reste.
 */
export function KeyOnlyNote({ access, creating, request, children }: { access?: Access | null; creating?: boolean; request?: string; /** Ce que Pécule propose lui-même à la place, dit avant le reste : entrer avec son téléphone. */ children?: ReactNode }) {
  const { fact, way } = keyOnlyText(access, creating);
  return (
    <div className="mt-4 max-w-xs space-y-2 text-sm text-muted" data-cle="securite">
      <p>{fact}</p>
      {children}
      <p className="text-ink">{way}</p>
      {/* Venu pour la demande de l'appli de bureau : elle s'ouvre aussi dans un navigateur qui sait lire cette clé. */}
      {request && (
        <p className="flex flex-wrap justify-center gap-x-2 gap-y-1 text-ink">
          <span>{t("Ou ouvre cette demande dans un autre navigateur de cet ordinateur, s'il sait lire la clé d'accès d'un téléphone.")}</span>
          <CopyRequest request={request} className="press font-medium text-accent underline" />
        </p>
      )}
    </div>
  );
}

/**
 * « Copier le lien » d'une demande de l'appli de bureau (`consentPath`, `src/lib/window-login.ts`) : la même demande
 * s'ouvre alors dans un autre navigateur de l'ordinateur — celui qui sait présenter la clé d'accès de la personne —,
 * et c'est encore à l'appli de cet ordinateur que ce navigateur rend la main. Le lien ne porte que le défi et le
 * numéro de la demande : sans la preuve, que la fenêtre garde, il ne fait entrer personne. Si la copie échoue, le
 * lien se montre, à copier à la main : la fenêtre de l'appli n'a pas de barre d'adresse où le lire.
 */
export function CopyRequest({ request, className = "press text-sm text-muted underline" }: { request: string; className?: string }) {
  const link = window.location.origin + request;
  const [shown, setShown] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => toast.success(t("Lien copié : colle-le dans un autre navigateur de cet ordinateur.")),
      () => (setShown(true), toast.error(t("Copie impossible : sélectionne le lien et copie-le à la main."))),
    );
  return (
    <>
      <button type="button" onClick={() => void copy()} className={className} data-copier="demande">
        {t("Copier le lien")}
      </button>
      {shown && <input readOnly value={link} aria-label={t("Copier le lien")} onFocus={(e) => e.currentTarget.select()} className="card order-last w-full basis-full px-3 py-2 text-xs text-ink" />}
    </>
  );
}

/** Bouton œil : montrer ou masquer ce qu'on tape. */
function Reveal({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-label={shown ? t("Masquer le mot de passe") : t("Afficher le mot de passe")} aria-pressed={shown} className="press absolute inset-y-0 right-0 flex items-center px-3 text-muted">
      {shown ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}

/**
 * Choisir un mot de passe (ou le changer). `jeton` : avec un lien d'inscription, sans session ; `current` : le membre
 * en a déjà un, qui lui est redemandé ; `name` : son prénom, pour que le gestionnaire de mots de passe range le tout.
 */
export function NewPassword({ jeton, name, current, onDone, submit }: { jeton?: string; name?: string; current?: boolean; onDone: () => void | Promise<void>; submit?: string }) {
  // Dans l'appli de bureau, rien ne circule sur un réseau : pas de mise en garde sur le http.
  const desktop = useDesktop();
  const [old, setOld] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password, name);
    if (problem) return setError(passwordProblemText(problem));
    if (password !== again) return setError(t("Les deux mots de passe ne sont pas les mêmes."));
    setBusy(true);
    setError(null);
    try {
      await api("/auth/password", { method: "POST", json: { password, ...(jeton ? { jeton } : {}), ...(current ? { currentPassword: old } : {}) } });
      await onDone();
    } catch (e) {
      setError(errorOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="w-full max-w-xs space-y-3 text-left">
      {/* Pour le gestionnaire de mots de passe : il range le mot de passe sous ce prénom. */}
      {name && <input type="text" name="username" autoComplete="username" value={name} readOnly hidden />}
      {current && <input type="password" value={old} onChange={(e) => setOld(e.target.value)} placeholder={t("Mot de passe actuel")} aria-label={t("Mot de passe actuel")} autoComplete="current-password" className={field} />}
      <div className="relative">
        <input type={shown ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("Nouveau mot de passe")} aria-label={t("Nouveau mot de passe")} autoComplete="new-password" className={`${field} pr-11`} />
        <Reveal shown={shown} onToggle={() => setShown((v) => !v)} />
      </div>
      <input type={shown ? "text" : "password"} value={again} onChange={(e) => setAgain(e.target.value)} placeholder={t("Encore une fois")} aria-label={t("Le même mot de passe, encore une fois")} autoComplete="new-password" className={field} />
      <p className="text-xs text-muted">{t("{n} caractères au moins. Une phrase convient très bien.", { n: PASSWORD_MIN })}</p>
      {!window.isSecureContext && !desktop && <p className="text-xs text-warn">{t("Cette adresse est en http : le mot de passe et tes données y circulent en clair sur le réseau de la maison. Pour un usage durable, une adresse en https.")}</p>}
      <button type="submit" disabled={busy || !password || !again || (current && !old)} className="press flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3.5 font-semibold text-white shadow-lg disabled:opacity-60">
        <LockKeyhole size={19} /> {busy ? t("Enregistrement…") : (submit ?? t("Enregistrer mon mot de passe"))}
      </button>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
    </form>
  );
}

/** Se connecter par son prénom et son mot de passe. */
export function PasswordLogin({ onDone }: { onDone: () => void | Promise<void> }) {
  const desktop = useDesktop();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/password/login", { method: "POST", json: { name, password } });
      await onDone();
    } catch (e) {
      setError(errorOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={login} className="w-full max-w-xs space-y-3 text-left">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Ton prénom")} aria-label={t("Ton prénom")} name="username" autoComplete="username" autoCapitalize="words" className={field} />
      <div className="relative">
        <input type={shown ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("Mot de passe")} aria-label={t("Mot de passe")} autoComplete="current-password" className={`${field} pr-11`} />
        <Reveal shown={shown} onToggle={() => setShown((v) => !v)} />
      </div>
      <button type="submit" disabled={busy || !name.trim() || !password} className="press flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3.5 font-semibold text-white shadow-lg disabled:opacity-60">
        <LockKeyhole size={19} /> {busy ? t("Connexion…") : t("Se connecter")}
      </button>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      <p className="text-xs text-muted">
        {desktop
          ? t("Mot de passe oublié ? Ouvre le menu Aide de l'appli, puis « {menu} ».", { menu: t("Mot de passe oublié…") })
          : t("Mot de passe oublié ? L'administrateur du foyer te donne un nouveau lien d'inscription.")}
      </p>
    </form>
  );
}

/**
 * Le code qu'un autre écran a montré, tapé ici (`src/lib/window-login.ts`) : la page d'accord le donne une fois
 * l'accord donné — sur le téléphone qui a lu le QR code, ou dans le navigateur qui n'a pas su rendre la main à
 * l'appli —, et il s'échange avec la preuve que cet écran garde. Il se tape comme il se lit : en deux groupes, sans
 * souci de la casse ni du tiret. Un refus dit ce qu'il en est, et combien d'essais il reste.
 */
export function TypedCodeForm({ pending, label, onDone }: { pending: Pick<WindowLogin, "verifier">; label: string; onDone: () => void | Promise<void> }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const whole = readTyped(typed);

  async function enter(event: FormEvent) {
    event.preventDefault();
    if (!whole) return;
    setBusy(true);
    setError(null);
    try {
      await enterByTypedCode(pending, whole);
      await onDone();
    } catch (e) {
      setTyped("");
      setError(errorOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={enter} className="w-full space-y-2 text-left" data-code-a-taper>
      <label className="block text-sm text-muted">
        {label}
        <span className="mt-1.5 flex gap-2">
          <input
            value={typed}
            onChange={(e) => (setTyped(writtenTyped(e.target.value)), setError(null))}
            placeholder="ABCD-2345"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={12}
            className="card figure min-w-0 flex-1 px-3 py-2.5 text-center text-lg tracking-widest text-ink placeholder:text-muted/50"
          />
          <button type="submit" disabled={busy || !whole} className="press shrink-0 rounded-xl bg-accent px-4 py-2.5 font-semibold text-white shadow-lg disabled:opacity-60">
            {busy ? t("Connexion…") : t("Entrer")}
          </button>
        </span>
      </label>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
    </form>
  );
}

/**
 * Entrer avec son téléphone, là où cet écran ne sait pas présenter la clé d'accès qu'il garde : l'écran montre un QR
 * code — l'adresse de la page d'accord de cette demande, sur ce Pécule (`elsewherePath`) ; le téléphone l'ouvre, s'y
 * connecte avec sa clé d'accès, donne son accord, et montre un code, qu'on tape ici. Rien n'est demandé au serveur
 * tant qu'il n'y a pas de code à échanger : l'écran n'interroge personne en attendant.
 */
export function PhoneLogin({ pending, onDone, onCancel }: { pending: WindowLogin; onDone: () => void | Promise<void>; onCancel: () => void }) {
  return (
    <div className="w-full max-w-xs space-y-4" data-connexion="telephone">
      <QrCode text={window.location.origin + elsewherePath(pending.challenge)} label={t("QR code de ta demande de connexion")} className="mx-auto size-48 rounded-xl shadow-lg" />
      <ol className="list-decimal space-y-2 pl-5 text-left text-sm marker:text-muted">
        <li>{t("Scanne ce QR code avec l'appareil photo de ton téléphone : il ouvre ce Pécule.")}</li>
        <li>
          {t("Connecte-toi sur le téléphone, puis donne ton accord. Il doit afficher ce code :")}{" "}
          <span className="figure whitespace-nowrap tracking-widest" data-code-court>
            {pending.shown}
          </span>
        </li>
        <li>{t("Le téléphone te montre alors un autre code : tape-le ci-dessous.")}</li>
      </ol>
      <TypedCodeForm pending={pending} label={t("Le code que ton téléphone affiche")} onDone={onDone} />
      <button type="button" onClick={onCancel} className="press text-sm text-muted underline">
        {t("Annuler")}
      </button>
    </div>
  );
}
