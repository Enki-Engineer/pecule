import { DESKTOP_SHELL_FLAG, isShellAgent } from "../lib/desktop.ts";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { householdSettings } from "./household.ts";
import { region } from "./region.ts";
import { DEFAULT_REGION } from "../lib/countries.ts";
import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { ACCESS_PREFIX, verifyAccessToken } from "./oauth.ts";
import { pkceMatches } from "./oauth-rules.ts";
import {
  afterTry,
  isLoginChallenge,
  isLoginToken,
  readTyped,
  readTypedRecord,
  triesLeft,
  TYPED_CODE_SECONDS,
  typedCodeFrom,
  typedCodeInput,
  typedRequestInput,
  WINDOW_CODE_SECONDS,
  writeTypedRecord,
  writtenTyped,
} from "../lib/window-login.ts";
import { z } from "zod";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { env, isProd, origin, rpID, secureOrigin } from "./env.ts";
import { demoEnabled, exec, one, q } from "./db.ts";
import { adminMember, listMembers } from "./members.ts";
import { ensureDemoReady } from "./demo.ts";
import { setMemberLang, storedLang } from "./lang.ts";
import { forgetDevices } from "./notify.ts";
import { awaitsReview, awaitsWelcome, closeReview, closeWelcome, expectWelcome } from "./welcome.ts";
import { runDemo, runReal } from "./demo-context.ts";
import { isRestoring } from "./maintenance.ts";
import { dateBasis } from "./stat-dates.ts";
import { installKind } from "./install.ts";
import { linkCommand } from "../lib/install.ts";
import { addressGap } from "../lib/address.ts";
import { authCounted } from "../lib/auth-limit.ts";
import { responseOrigin } from "../lib/passkey-check.ts";
import { LANG_IDS, t as tr, tn } from "../lib/i18n.ts";
import { passwordProblem, passwordProblemText } from "../lib/password-rules.ts";
import { anyPassword, codeLogin, currentPassword, hasPassword, passkeysOnly, passwordLogin, removePassword, setCodeLogin, setPasskeysOnly, setPassword, TYPED_PURPOSE } from "./passwords.ts";

const SESSION_COOKIE = "pecule_session";
const CHALLENGE_COOKIE = "pecule_challenge";
const SESSION_DAYS = 90;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const token = (bytes = 32) => randomBytes(bytes).toString("base64url");

/** via « oauth » : jeton d'accès accordé à l'appli Claude par un membre (serveur MCP seulement) ; canWrite = actions autorisées. */
/** admin : l'administrateur de Pécule (le titulaire du jeton d'administration, ou sa session hors démo) — sauvegarde complète. */
export type AuthedUser = { id: number; name: string; via: "session" | "api" | "depot" | "oauth"; demo?: boolean; canWrite?: boolean; admin?: boolean };

declare global {
  namespace Express {
    interface Request {
      user?: AuthedUser;
    }
  }
}

/** Comparaison à durée constante (codes et jetons). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function bearer(req: Request): string | null {
  const h = req.get("authorization");
  return h?.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

const cookieOpts = (maxAgeMs: number) => ({
  httpOnly: true,
  // En http (essai sur localhost), un témoin « Secure » serait refusé par certains navigateurs.
  secure: isProd && secureOrigin,
  sameSite: "lax" as const,
  path: "/",
  maxAge: maxAgeMs,
});

async function createSession(res: Response, userId: number, userAgent?: string) {
  const t = token();
  await exec(
    "INSERT INTO sessions (token_hash, user_id, expires_at, user_agent) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY), ?)",
    [sha256(t), userId, SESSION_DAYS, userAgent?.slice(0, 255) ?? null],
  );
  res.cookie(SESSION_COOKIE, t, cookieOpts(SESSION_DAYS * 86400_000));
}

/** Renseigne req.user depuis le cookie de session ou le jeton d'API (Bearer). */
export async function loadUser(req: Request, res: Response, next: NextFunction) {
  try {
    const b = bearer(req);
    if (b && safeEqual(b, env.API_TOKEN)) {
      // Le jeton d'administration agit au nom du membre administrateur.
      const admin = await adminMember();
      if (admin) req.user = { id: admin.id, name: admin.name, via: "api", admin: true };
      // Jeton juste, mais installation neuve : il agira au nom du premier membre, qui n'existe pas encore.
      else res.locals.noMemberYet = true;
      return next();
    }
    // Jeton d'administration créé dans l'appli (Réglages → Accès extérieurs) : mêmes droits que celui de l'hébergement,
    // mais nommé, révocable, et gardé en empreinte seulement.
    if (b && b.startsWith("pecadm_")) {
      const tok = await one<{ id: number; user_id: number; name: string }>(
        "SELECT t.id, t.user_id, u.name FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.scope = 'admin' AND t.revoked_at IS NULL AND u.role = 'admin'",
        [sha256(b)],
      );
      if (tok) {
        req.user = { id: tok.user_id, name: tok.name, via: "api", admin: true };
        await exec("UPDATE api_tokens SET last_used_at = UTC_TIMESTAMP() WHERE id = ?", [tok.id]);
      }
      return next();
    }
    // Jeton personnel limité (Raccourci iPhone) : il ne sert qu'au dépôt de fichiers.
    if (b && b.startsWith("pec_")) {
      if (req.method === "POST" && req.originalUrl.split("?")[0] === "/api/inbox") {
        const tok = await one<{ id: number; user_id: number; name: string }>(
          "SELECT t.id, t.user_id, u.name FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.scope = 'depot' AND t.revoked_at IS NULL",
          [sha256(b)],
        );
        if (tok) {
          req.user = { id: tok.user_id, name: tok.name, via: "depot" };
          await exec("UPDATE api_tokens SET last_used_at = UTC_TIMESTAMP() WHERE id = ?", [tok.id]);
        }
      }
      return next();
    }
    // Jeton d'accès OAuth (appli Claude) : il n'ouvre que le serveur MCP, dans la vue du membre qui l'a accordé.
    if (b && b.startsWith(ACCESS_PREFIX)) {
      if (req.method === "POST" && req.originalUrl.split("?")[0] === "/api/mcp") {
        const who = await verifyAccessToken(b);
        if (who) req.user = { id: who.id, name: who.name, via: "oauth", canWrite: who.canWrite };
      }
      return next();
    }
    const t = req.cookies?.[SESSION_COOKIE];
    if (typeof t === "string" && t.length > 20) {
      const row = await one<{ id: number; name: string; role: string; last_seen_at: string; demo: number }>(
        `SELECT u.id, u.name, u.role, s.last_seen_at, s.demo FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()`,
        [sha256(t)],
      );
      if (row) {
        req.user = { id: row.id, name: row.name, via: "session", demo: row.demo === 1, admin: row.role === "admin" && row.demo !== 1 };
        // Session glissante : prolongée au plus une fois par jour.
        if (Date.parse(row.last_seen_at + "Z") < Date.now() - 86400_000) {
          await exec(
            "UPDATE sessions SET last_seen_at = UTC_TIMESTAMP(), expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY) WHERE token_hash = ?",
            [SESSION_DAYS, sha256(t)],
          );
        }
      }
    }
    next();
  } catch (e) {
    next(e);
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user && res.locals.noMemberYet) return res.status(409).json({ error: tr("Cette installation n'a pas encore de membre : crée d'abord le premier dans l'appli (écran « Bienvenue dans Pécule »).") });
  if (!req.user) return res.status(401).json({ error: tr("Connexion requise") });
  next();
}

/** Administrateur de Pécule : jeton d'administration, ou session du membre administrateur (jamais en démo). */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: tr("Connexion requise") });
  if (!req.user.admin || req.user.demo) return res.status(403).json({ error: tr("Réservé à l'administrateur de Pécule") });
  next();
}

export function requireApiToken(req: Request, res: Response, next: NextFunction) {
  if (req.user?.via !== "api") return res.status(403).json({ error: tr("Jeton d'administration requis") });
  next();
}

/** Jeton de synchro (tâche planifiée) OU utilisateur connecté. */
export function requireSyncAccess(req: Request, res: Response, next: NextFunction) {
  const b = bearer(req);
  if (req.user || (b && safeEqual(b, env.SYNC_TOKEN))) return next();
  res.status(401).json({ error: tr("Connexion requise") });
}

/** Marque d'un lien d'inscription que le membre s'est donné lui-même, depuis sa session. */
const SELF_LINK = "soi.";

/**
 * Crée un lien d'inscription (clé d'accès ou mot de passe) valable 7 jours pour un membre. `self` : le membre se le
 * donne lui-même, depuis sa session — ce lien-là ne remplace pas un mot de passe sans l'actuel : une session laissée
 * ouverte ne doit pas suffire à le changer. La marque fait partie du jeton, dont seule l'empreinte est gardée.
 */
export async function createEnrollmentLink(userId: number, self = false): Promise<string> {
  const t = `${self ? SELF_LINK : ""}${token()}`;
  await exec(
    "INSERT INTO enrollment_tokens (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
    [sha256(t), userId],
  );
  return `${origin}/inscription?jeton=${t}`;
}

async function saveChallenge(res: Response, challenge: string, purpose: string, userId: number | null) {
  const id = token();
  await exec("DELETE FROM auth_challenges WHERE expires_at < UTC_TIMESTAMP()");
  await exec(
    "INSERT INTO auth_challenges (id, challenge, purpose, user_id, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE))",
    [sha256(id), challenge, purpose, userId],
  );
  res.cookie(CHALLENGE_COOKIE, id, cookieOpts(5 * 60_000));
}

async function takeChallenge(req: Request, res: Response, purpose: string) {
  const id = req.cookies?.[CHALLENGE_COOKIE];
  res.clearCookie(CHALLENGE_COOKIE, { path: "/" });
  if (typeof id !== "string") return null;
  const row = await one<{ challenge: string; user_id: number | null }>(
    "SELECT challenge, user_id FROM auth_challenges WHERE id = ? AND purpose = ? AND expires_at > UTC_TIMESTAMP()",
    [sha256(id), purpose],
  );
  await exec("DELETE FROM auth_challenges WHERE id = ?", [sha256(id)]);
  return row ?? null;
}

/**
 * Ce qui règle les écrans d'un membre et dépend de sa base : le jour retenu pour les statistiques, et l'intérêt du
 * choix Foyer / Moi — pour ses comptes (`scopeChoice`) et pour les revenus et les impôts (`several`).
 */
async function memberView(userId: number) {
  const [basis, counts, members] = await Promise.all([
    dateBasis(),
    // « Moi » = les comptes à son nom. Le choix n'a de sens que s'il en a, et s'il n'a pas que ceux-là.
    one<{ total: number; mine: number }>("SELECT COUNT(*) AS total, COALESCE(SUM(a.owner = (SELECT LOWER(u.name) FROM users u WHERE u.id = ?)), 0) AS mine FROM accounts a", [userId]),
    // Revenus et impôts : le choix n'a de sens que dans un foyer de plusieurs membres.
    one<{ n: number }>("SELECT COUNT(*) AS n FROM users"),
  ]);
  const mine = Number(counts?.mine ?? 0);
  return { dateBasis: basis, scopeChoice: mine > 0 && mine < Number(counts?.total ?? 0), several: Number(members?.n ?? 0) > 1 };
}

/** Ce qu'un compteur fermé répond, dans la langue de l'écran qui demande (fonction : elle n'est connue qu'à la requête). */
const tooMany = () => ({ error: tr("Trop d'essais : réessaie dans un quart d'heure.") });

/**
 * Soixante demandes d'identification par quart d'heure et par adresse — tout ce qui écrit ou essaie un secret. Les
 * deux lectures que fait chaque page en s'ouvrant (`/me`, `/access`) n'y comptent pas : elles ne font rien deviner,
 * et un foyer n'a souvent qu'une adresse — comptées, une trentaine d'ouvertures de page fermaient l'identification à
 * tous, membre déjà connecté compris. Dans l'appli de bureau, tout arrive de la machine elle-même : la fenêtre, le
 * superviseur, et n'importe quel autre programme — un seul compteur pour tous ; aucune lecture n'y est comptée, sans
 * quoi quelques dizaines de requêtes venues d'ailleurs fermeraient l'appli à celui qui s'en sert. La règle est pure
 * (`authCounted`, src/lib/auth-limit.ts).
 */
const limiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) => !authCounted(req.method, req.path, installKind() === "bureau"),
  message: tooMany,
});

/** Connexion par mot de passe fermée après trop d'essais : ce qui reste pour entrer dépend de l'installation. */
const lockedText = (vars: { n: number }): string =>
  installKind() === "bureau"
    ? tr("Trop d'essais : la connexion par mot de passe de ce membre est fermée encore {n} min. Le menu Aide de l'appli, « {menu} », lui redonne un accès.", { ...vars, menu: tr("Mot de passe oublié…") })
    : tr("Trop d'essais : la connexion par mot de passe de ce membre est fermée encore {n} min. Sa clé d'accès, s'il en a une, marche toujours.", vars);

export const authRouter = Router();
authRouter.use(limiter);

authRouter.get("/me", async (req, res) => {
  // language : la langue choisie par le membre (null tant qu'il n'a rien choisi : l'appareil garde la sienne).
  const language = req.user ? await storedLang(req.user.id).catch(() => null) : null;
  // setup : installation neuve, aucun membre encore — l'écran propose de créer le premier (l'administrateur), et dit
  // par quelle commande (`setupCommand`, celle de cette installation) le serveur donne le lien qui porte le code.
  const setup = !req.user && !(await one("SELECT id FROM users LIMIT 1"));
  // desktop : l'appli de bureau — pas de commande à montrer (c'est elle qui ouvre le lien), et des mots à elle à l'écran.
  const desktop = installKind() === "bureau";
  // shell : la fenêtre de l'appli est là (pas un navigateur ouvert sur le superviseur) — l'écran peut lui demander ce
  // qu'elle seule sait faire : la taille de l'affichage, l'icône du Dock.
  // Sur un serveur, la fenêtre de l'appli s'annonce elle-même (`isShellAgent`) : il n'a pas d'autre moyen de le savoir.
  const shell = desktop ? process.env[DESKTOP_SHELL_FLAG] === "1" : isShellAgent(req.get("user-agent"));
  const command = linkCommand(installKind());
  // region : pays, devise et fuseau du foyer (l'écran met en forme les montants dans cette devise).
  // modulesOff : écrans facultatifs retirés par le foyer (la démo les montre tous).
  const modulesOff = req.user && !req.user.demo ? (await householdSettings().catch(() => null))?.modulesOff ?? [] : [];
  // dateBasis : jour retenu pour les statistiques (jour d'achat ou d'écriture) ; scopeChoice : « Moi » montre-t-il autre
  // chose que « Foyer » pour ce membre (sinon l'écran ne propose pas le choix) ; several : le foyer compte-t-il plusieurs
  // membres (le choix vaut alors pour les revenus et les impôts). Lus dans la base du membre (démo comprise).
  const view = req.user ? await (req.user.demo ? runDemo : runReal)(() => memberView(req.user!.id)).catch(() => null) : null;
  // welcome : la présentation de bienvenue attend ce membre (première connexion) ; jamais en démo, ni pour un jeton.
  const welcome = req.user?.via === "session" && !req.user.demo ? await awaitsWelcome(req.user.id).catch(() => false) : false;
  // review : le premier bilan avec l'assistant attend ce membre (sa carte se montre dès qu'il a des comptes et une IA).
  const review = req.user?.via === "session" && !req.user.demo ? await awaitsReview(req.user.id).catch(() => false) : false;
  res.json({ user: req.user ? { id: req.user.id, name: req.user.name, demo: req.user.demo === true, admin: req.user.admin === true, welcome, review, language, modulesOff, dateBasis: view?.dateBasis ?? "debit", scopeChoice: view?.scopeChoice ?? true, several: view?.several ?? true, region: req.user.demo ? DEFAULT_REGION : region() } : null, demoAvailable: demoEnabled, ...(desktop ? { desktop: true } : {}), ...(shell ? { shell: true } : {}), ...(setup ? { setup: true, ...(command ? { setupCommand: command } : {}) } : {}) });
});

/** Ce que l'écran doit savoir pour proposer la bonne connexion : l'adresse de l'installation et la place du mot de passe. */
async function accessFacts(req: Request) {
  const only = await passkeysOnly();
  const desktop = installKind() === "bureau";
  // shell : la fenêtre de l'appli de bureau, ouverte sur ce serveur — elle ne sait pas présenter une clé d'accès.
  // codeLogin : un membre connecté ailleurs — son téléphone — peut faire entrer cet écran par un code à taper.
  return { address: origin, password: !only, passwordLogin: !only && (await anyPassword()), codeLogin: await codeLogin(), ...(desktop ? { desktop: true } : {}), ...(!desktop && isShellAgent(req.get("user-agent")) ? { shell: true } : {}) };
}

/**
 * Une demande faite sans session (connexion par mot de passe, premier démarrage) doit venir de l'appli elle-même,
 * ouverte à l'adresse de l'installation : ni d'une page d'un autre site, ni d'une autre adresse de la même machine —
 * le témoin de session ne vaudrait pas là-bas, et l'adresse est ce qui lie une clé d'accès. Un appel sans navigateur
 * (ligne de commande, essais) ne porte aucun de ces en-têtes.
 */
function fromApp(req: Request): boolean {
  const site = req.get("sec-fetch-site");
  const from = req.get("origin");
  return !((site && site !== "same-origin" && site !== "none") || (from && from !== origin));
}

let settingSaid = 0;

/**
 * Le refus d'une demande venue d'une page ouverte en https alors que l'installation est réglée en http sur le même
 * nom (`addressGap` : « reglage ») — un proxy sert Pécule en https et le joint en http, et c'est l'adresse par
 * laquelle il le joint qui a été donnée à `APP_URL`. Renvoyer « à l'adresse de l'installation » n'y mène nulle part :
 * le refus dit le réglage à corriger, à l'écran et — une fois par minute au plus — dans le journal du serveur, que
 * lit celui qui a installé. `null` : l'écart n'est pas celui-là. `from` est l'adresse d'où le navigateur dit venir
 * (l'en-tête `Origin`, ou celle qu'il a écrite dans la réponse d'une clé d'accès) : elle n'est redite que ramenée à
 * son origine, et son nom est alors celui de l'installation.
 */
export function settingRefusal(from: string | null | undefined): string | null {
  if (!from || addressGap(from, origin) !== "reglage") return null;
  const here = new URL(from).origin;
  if (Date.now() - settingSaid > 60_000) {
    settingSaid = Date.now();
    console.warn(`[adresse] demande refusée : la page est ouverte à ${here}, mais APP_URL vaut ${origin}. C'est l'adresse du navigateur qu'il faut à Pécule, même si un proxy le joint en http : APP_URL=${here}, puis un redémarrage.`);
  }
  return tr("Ce Pécule est réglé sur {adresse}, mais tu l'ouvres à {ici} : son adresse est restée en http dans ses réglages. Il faut lui donner APP_URL={ici}, puis le redémarrer.", { adresse: origin, ici: here });
}

/** Le refus d'une demande qui ne vient pas de l'adresse de l'installation : le réglage à corriger, ou l'adresse où aller. */
const wrongAddress = (from: string | null | undefined) => settingRefusal(from) ?? tr("Ouvre Pécule à son adresse : {adresse}", { adresse: origin });

/** Ce qu'une réponse refusée par la bibliothèque des clés d'accès laisse au journal : son message, jamais la réponse. */
const refusedBecause = (error: unknown) => (error instanceof Error ? `${(error as { code?: string }).code ?? error.name} — ${error.message}` : String(error)).slice(0, 400);

/**
 * Premier démarrage : crée le premier membre du foyer, qui en est l'administrateur, et ouvre sa session. Il choisit
 * ensuite comment protéger son accès (clé d'accès, mot de passe) sans que ce choix lui barre l'entrée : le code
 * d'installation a déjà dit qui il est. Possible seulement tant qu'aucun membre n'existe, et avec ce code (SETUP_CODE,
 * à défaut le jeton d'administration) : celui qui installe Pécule le reçoit du serveur (`scripts/lien.mjs` le donne
 * dans un lien), pas un visiteur.
 */
authRouter.post("/setup", async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(80), code: z.string().min(1).max(400) }).parse(req.body);
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  if (!safeEqual(body.code.trim(), env.SETUP_CODE ?? env.API_TOKEN)) return res.status(403).json({ error: tr("Code d'installation incorrect.") });
  // Une sauvegarde est en train d'être rechargée ici : le foyer qu'on créerait serait effacé avec le reste.
  if (isRestoring()) return res.status(409).json({ error: tr("Une restauration est déjà en cours.") });
  // Une seule instruction : deux demandes simultanées ne créent pas deux administrateurs.
  const created = await exec("INSERT INTO users (name, role) SELECT ?, 'admin' FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM users)", [body.name]);
  if (!created.affectedRows) return res.status(409).json({ error: tr("Cette installation a déjà ses membres.") });
  console.log("[installation] premier membre créé (administrateur)");
  // La présentation de bienvenue l'attend dès maintenant, quel que soit le moyen d'entrer qu'il choisira.
  await expectWelcome(created.insertId).catch((e) => console.error("[bienvenue] présentation non annoncée", e));
  await createSession(res, created.insertId, req.get("user-agent"));
  res.json({ ok: true });
});

/** Langue de Pécule pour ce membre, sur tous ses appareils (écrans, assistant, voix). */
authRouter.put("/language", requireAuth, async (req, res) => {
  // onlyIfUnset : l'inscription propose la langue de l'appareil sans jamais remplacer un choix déjà fait.
  const { language, onlyIfUnset } = z.object({ language: z.enum(LANG_IDS), onlyIfUnset: z.boolean().optional() }).parse(req.body);
  const kept = onlyIfUnset ? await storedLang(req.user!.id) : null;
  if (kept) return res.json({ ok: true, language: kept });
  await setMemberLang(req.user!.id, language);
  res.json({ ok: true, language });
});

/** Présentation de bienvenue finie ou passée : elle ne s'ouvrira plus d'elle-même pour ce membre, sur aucun appareil. */
authRouter.put("/welcome", requireAuth, async (req, res) => {
  // La présentation règle de vraies choses (foyer, banque) : une session de démo n'y passe pas.
  if (req.user!.demo) return res.status(403).json({ error: tr("Indisponible en mode démo") });
  z.object({ done: z.literal(true) }).parse(req.body);
  await closeWelcome(req.user!.id);
  res.json({ ok: true });
});

/** Premier bilan ouvert ou écarté : sa carte ne reviendra plus pour ce membre, sur aucun appareil. */
authRouter.put("/review", requireAuth, async (req, res) => {
  if (req.user!.demo) return res.status(403).json({ error: tr("Indisponible en mode démo") });
  z.object({ done: z.literal(true) }).parse(req.body);
  await closeReview(req.user!.id);
  res.json({ ok: true });
});

/**
 * Passer cette session en mode démo (données fictives). Pas de route de sortie : on en sort en se
 * reconnectant avec sa clé d'accès (Face ID / Touch ID), qui ouvre une nouvelle session normale.
 */
authRouter.post("/demo", requireAuth, async (req, res) => {
  const t = req.cookies?.[SESSION_COOKIE];
  if (req.user?.via !== "session" || typeof t !== "string") return res.status(400).json({ error: tr("Réservé à une session ouverte dans le navigateur") });
  if (!demoEnabled) return res.status(503).json({ error: tr("Mode démo non configuré") });
  await ensureDemoReady();
  await exec("UPDATE sessions SET demo = 1 WHERE token_hash = ?", [sha256(t)]);
  res.json({ ok: true });
});

/** Options d'inscription : avec un jeton d'inscription, ou connecté (ajout d'un appareil). */
authRouter.post("/register/options", async (req, res) => {
  const body = z.object({ jeton: z.string().optional() }).parse(req.body ?? {});
  // Avant le geste : une clé d'accès créée depuis une autre adresse que celle de l'installation serait refusée après.
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  let userId = req.user?.id ?? null;
  if (!userId && body.jeton) {
    const row = await one<{ user_id: number }>(
      "SELECT user_id FROM enrollment_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()",
      [sha256(body.jeton)],
    );
    userId = row?.user_id ?? null;
  }
  if (!userId) return res.status(403).json({ error: tr("Lien d'inscription invalide ou expiré") });
  const user = await one<{ id: number; name: string }>("SELECT id, name FROM users WHERE id = ?", [userId]);
  if (!user) return res.status(404).json({ error: tr("Utilisateur introuvable") });
  const existing = await q<{ id: string; transports: string | null }>("SELECT id, transports FROM passkeys WHERE user_id = ?", [userId]);
  const options = await generateRegistrationOptions({
    rpName: "Pécule",
    rpID,
    userName: user.name,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(`pecule-${user.id}`),
    attestationType: "none",
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports?.split(",") })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await saveChallenge(res, options.challenge, "register", userId);
  res.json({ options, userName: user.name });
});

authRouter.post("/register/verify", async (req, res) => {
  const body = z
    .object({ response: z.custom<RegistrationResponseJSON>(), jeton: z.string().optional(), deviceName: z.string().max(120).optional() })
    .parse(req.body);
  const ch = await takeChallenge(req, res, "register");
  if (!ch?.user_id) return res.status(400).json({ error: tr("Défi expiré, recommencez") });
  // L'adresse d'où le navigateur a fait le geste, lue avant toute vérification : un écart se dit dans les mots de
  // l'appli. La bibliothèque, elle, lève une erreur pour toute réponse qu'elle refuse — adresse, défi, signature,
  // format — : c'est un refus, pas une panne, et il ne part plus en « Erreur interne » (relevé le 18/12/2026).
  const from = responseOrigin(body.response?.response?.clientDataJSON);
  if (from && from !== origin) return res.status(400).json({ error: wrongAddress(from) });
  const verification = await verifyRegistrationResponse({
    response: body.response,
    expectedChallenge: ch.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  }).catch((error: unknown) => {
    console.error(`[acces] clé d'accès refusée à sa création : ${refusedBecause(error)}`);
    return null;
  });
  if (!verification?.verified) return res.status(400).json({ error: tr("Clé d'accès refusée") });
  const cred = verification.registrationInfo.credential;
  // Premier moyen d'entrer de ce membre : c'est sa première connexion, la présentation de bienvenue l'attend.
  const first = !(await one("SELECT 1 AS x FROM passkeys WHERE user_id = ? LIMIT 1", [ch.user_id])) && !(await hasPassword(ch.user_id));
  await exec(
    "INSERT INTO passkeys (id, id_hash, user_id, public_key, counter, transports, device_name) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [cred.id, sha256(cred.id), ch.user_id, Buffer.from(cred.publicKey), cred.counter, cred.transports?.join(",") ?? null, body.deviceName ?? null],
  );
  if (first) await expectWelcome(ch.user_id).catch((e) => console.error("[bienvenue] présentation non annoncée", e));
  // Inscription par un lien : tous les liens en cours de ce membre sont consommés (le serveur ne s'en remet pas à l'écran).
  if (body.jeton || !req.user) await exec("UPDATE enrollment_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [ch.user_id]);
  if (!req.user) await createSession(res, ch.user_id, req.get("user-agent"));
  res.json({ ok: true });
});

authRouter.post("/login/options", async (req, res) => {
  // Avant le geste, comme pour l'inscription : la réponse d'une clé d'accès présentée ailleurs serait refusée après.
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  await saveChallenge(res, options.challenge, "login", null);
  res.json({ options });
});

authRouter.post("/login/verify", async (req, res) => {
  const body = z.object({ response: z.custom<AuthenticationResponseJSON>() }).parse(req.body);
  const ch = await takeChallenge(req, res, "login");
  if (!ch) return res.status(400).json({ error: tr("Défi expiré, recommencez") });
  const pk = await one<{ id: string; user_id: number; public_key: Buffer; counter: number; transports: string | null }>(
    "SELECT id, user_id, public_key, counter, transports FROM passkeys WHERE id_hash = ?",
    [sha256(body.response.id)],
  );
  if (!pk) return res.status(400).json({ error: tr("Clé d'accès inconnue") });
  const from = responseOrigin(body.response?.response?.clientDataJSON);
  if (from && from !== origin) return res.status(400).json({ error: wrongAddress(from) });
  const verification = await verifyAuthenticationResponse({
    response: body.response,
    expectedChallenge: ch.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: pk.id,
      publicKey: new Uint8Array(pk.public_key),
      counter: Number(pk.counter),
      transports: pk.transports?.split(",") as never,
    },
  }).catch((error: unknown) => {
    console.error(`[acces] clé d'accès refusée à la connexion : ${refusedBecause(error)}`);
    return null;
  });
  if (!verification?.verified) return res.status(401).json({ error: tr("Connexion refusée") });
  await exec("UPDATE passkeys SET counter = ?, last_used_at = UTC_TIMESTAMP() WHERE id_hash = ?", [
    verification.authenticationInfo.newCounter,
    sha256(pk.id),
  ]);
  // L'ancienne session de cet appareil (ex. une session de démo dont on sort) est fermée.
  const previous = req.cookies?.[SESSION_COOKIE];
  if (typeof previous === "string") await exec("DELETE FROM sessions WHERE token_hash = ?", [sha256(previous)]);
  await createSession(res, pk.user_id, req.get("user-agent"));
  res.json({ ok: true });
});

/** Les essais de mot de passe sont comptés à part, et plus court : vingt par quart d'heure et par adresse. */
const passwordLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false, message: tooMany });

/** Connexion par prénom et mot de passe, pour le membre qui en a choisi un. */
authRouter.post("/password/login", passwordLimiter, async (req, res) => {
  const body = z.object({ name: z.string().trim().min(1).max(80), password: z.string().min(1).max(1000) }).parse(req.body);
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  if (await passkeysOnly()) return res.status(403).json({ error: tr("Cette installation n'accepte que les clés d'accès.") });
  const found = await passwordLogin(body.name, body.password);
  if (found && "wait" in found) {
    const minutes = Math.ceil(found.wait / 60);
    return res.status(429).json({ error: lockedText( { n: minutes }) });
  }
  if (!found) return res.status(401).json({ error: tr("Prénom ou mot de passe incorrect.") });
  // L'ancienne session de cet appareil (ex. une session de démo dont on sort) est fermée.
  const previous = req.cookies?.[SESSION_COOKIE];
  if (typeof previous === "string") await exec("DELETE FROM sessions WHERE token_hash = ?", [sha256(previous)]);
  await createSession(res, found.userId, req.get("user-agent"));
  res.json({ ok: true });
});

/** Les codes rendus à la fenêtre de l'appli de bureau, parmi les défis en cours (`auth_challenges`). */
const WINDOW_PURPOSE = "fenetre";

/**
 * La fenêtre de l'appli de bureau, ouverte sur ce Pécule, entre par le navigateur (`src/lib/window-login.ts`) : elle
 * ne sait pas présenter une clé d'accès, lui si. Ici, l'accord : le membre connecté dans son navigateur — par sa clé
 * d'accès, ou comme ce Pécule le permet — fait créer un code à usage unique, valable deux minutes, lié à lui, au défi
 * de la fenêtre et à la session qui le demande (fermée entre-temps, elle emporte le code). Le code repart vers
 * l'appli par son schéma d'adresse ; seul, il ne vaut rien — l'échange demande la preuve du défi, que seule la
 * fenêtre détient. Jamais depuis une session de démo, ni dans l'appli « sur cet ordinateur », qui n'a pas de clé
 * d'accès à faire valoir.
 *
 * Avec lui, si l'administrateur ne l'a pas coupé, un code à taper (`typed`) : huit signes que la page d'accord
 * montre, pour l'écran d'où la demande est partie quand rien ne lui revient par le schéma de l'appli — le
 * navigateur n'a pas su l'ouvrir, ou l'accord est donné sur un autre appareil. Une demande n'en a qu'un : un nouvel
 * accord remplace le précédent. Le serveur n'en garde que l'empreinte.
 */
authRouter.post("/window/code", requireAuth, async (req, res) => {
  const { challenge } = z.object({ challenge: z.string().max(200) }).parse(req.body);
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  const session = req.cookies?.[SESSION_COOKIE];
  if (installKind() === "bureau" || req.user!.via !== "session" || req.user!.demo || typeof session !== "string") return res.status(403).json({ error: tr("Réservé à une session ouverte dans le navigateur") });
  if (!isLoginChallenge(challenge)) return res.status(400).json({ error: tr("Demande incomplète : relance la connexion depuis l'appli.") });
  const code = token();
  await exec("DELETE FROM auth_challenges WHERE expires_at < UTC_TIMESTAMP()");
  await exec("INSERT INTO auth_challenges (id, challenge, purpose, user_id, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))", [
    sha256(code),
    `${challenge}.${sha256(session)}`,
    WINDOW_PURPOSE,
    req.user!.id,
    WINDOW_CODE_SECONDS,
  ]);
  if (!(await codeLogin())) return res.json({ code });
  const typed = newTypedCode();
  const kept = writeTypedRecord({ challenge, issuer: sha256(session), digest: sha256(typedCodeInput(challenge, typed)), tries: 0 });
  await exec("DELETE FROM auth_challenges WHERE id = ? AND purpose = ?", [sha256(typedRequestInput(challenge)), TYPED_PURPOSE]);
  await exec("INSERT INTO auth_challenges (id, challenge, purpose, user_id, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))", [
    sha256(typedRequestInput(challenge)),
    kept,
    TYPED_PURPOSE,
    req.user!.id,
    TYPED_CODE_SECONDS,
  ]);
  res.json({ code, typed: writtenTyped(typed) });
});

/** Un code à taper, tiré au hasard (`typedCodeFrom` écarte les octets qui feraient pencher le tirage). */
function newTypedCode(): string {
  for (;;) {
    const code = typedCodeFrom(new Uint8Array(randomBytes(32)));
    if (code) return code;
  }
}

/**
 * L'échange, demandé par la page de la fenêtre : le code reçu du navigateur et la preuve du défi, contre une session
 * ordinaire du membre. Le code ne sert qu'une fois — présenté avec une mauvaise preuve, il est perdu quand même —,
 * et les essais sont comptés comme ceux d'un mot de passe. Un refus ne dit pas pourquoi.
 */
authRouter.post("/window/session", passwordLimiter, async (req, res) => {
  const body = z.object({ code: z.string().max(200), verifier: z.string().max(200) }).parse(req.body);
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  const refused = () => res.status(401).json({ error: tr("Cette connexion n'est plus valable : relance-la depuis l'appli.") });
  if (installKind() === "bureau" || !isLoginToken(body.code)) return refused();
  const id = sha256(body.code);
  const row = await one<{ challenge: string; user_id: number | null }>("SELECT challenge, user_id FROM auth_challenges WHERE id = ? AND purpose = ? AND expires_at > UTC_TIMESTAMP()", [id, WINDOW_PURPOSE]);
  // Usage unique : de deux échanges du même code, un seul le retire.
  const taken = await exec("DELETE FROM auth_challenges WHERE id = ? AND purpose = ?", [id, WINDOW_PURPOSE]);
  const [challenge, issuer] = row?.challenge.split(".") ?? [];
  if (!row?.user_id || taken.affectedRows !== 1 || !challenge || !issuer || !pkceMatches(body.verifier, challenge)) return refused();
  // La session du navigateur qui a donné l'accord vit-elle encore, pour ce membre ? Fermée (déconnexion, mot de
  // passe changé, accès coupés), elle ne laisse pas derrière elle un code encore bon.
  if (!(await one("SELECT 1 AS x FROM sessions WHERE token_hash = ? AND user_id = ? AND demo = 0 AND expires_at > UTC_TIMESTAMP()", [issuer, row.user_id]))) return refused();
  // Le code à taper de la même demande ne servira plus.
  await exec("DELETE FROM auth_challenges WHERE id = ? AND purpose = ?", [sha256(typedRequestInput(challenge)), TYPED_PURPOSE]);
  // L'ancienne session de la fenêtre (ex. une session de démo dont on sort) est fermée.
  const previous = req.cookies?.[SESSION_COOKIE];
  if (typeof previous === "string") await exec("DELETE FROM sessions WHERE token_hash = ?", [sha256(previous)]);
  await createSession(res, row.user_id, req.get("user-agent"));
  res.json({ ok: true });
});

/**
 * L'échange par le code à taper, demandé par l'écran d'où la demande est partie : le code que la page d'accord a
 * montré — sur le téléphone du membre, ou dans le navigateur qui n'a pas su rouvrir l'appli — et la preuve du défi,
 * contre une session ordinaire du membre. Le code se retrouve par la preuve : sans elle, on ne peut pas même
 * l'essayer. Chaque essai est compté avant d'être jugé (deux essais arrivés ensemble ne valent pas pour un), cinq au
 * plus ; le bon code ne sert qu'une fois, et emporte le code de retour de la même demande. Les essais sont aussi
 * comptés comme ceux d'un mot de passe.
 */
authRouter.post("/window/typed", passwordLimiter, async (req, res) => {
  const body = z.object({ typed: z.string().max(40), verifier: z.string().max(200) }).parse(req.body);
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  const gone = () => res.status(401).json({ error: tr("Ce code n'est plus valable : redemande l'accord, puis tape le nouveau code.") });
  const typed = readTyped(body.typed);
  if (installKind() === "bureau" || !isLoginToken(body.verifier) || !typed || !(await codeLogin())) return gone();
  const challenge = createHash("sha256").update(body.verifier).digest("base64url");
  const id = sha256(typedRequestInput(challenge));
  const row = await one<{ challenge: string; user_id: number | null }>("SELECT challenge, user_id FROM auth_challenges WHERE id = ? AND purpose = ? AND expires_at > UTC_TIMESTAMP()", [id, TYPED_PURPOSE]);
  const record = readTypedRecord(row?.challenge);
  if (!row?.user_id || !record || record.challenge !== challenge || !pkceMatches(body.verifier, record.challenge)) return gone();
  // L'essai se compte d'abord : celui qui n'a pas pu être compté — un autre est passé entre-temps — n'est pas jugé.
  const counted = afterTry(record);
  const noted = await exec("UPDATE auth_challenges SET challenge = ? WHERE id = ? AND purpose = ? AND challenge = ?", [writeTypedRecord(counted), id, TYPED_PURPOSE, row.challenge]);
  if (noted.affectedRows !== 1) return gone();
  if (!safeEqual(record.digest, sha256(typedCodeInput(challenge, typed)))) {
    const left = triesLeft(counted);
    if (left === 0) await exec("DELETE FROM auth_challenges WHERE id = ? AND purpose = ?", [id, TYPED_PURPOSE]);
    return left === 0 ? gone() : res.status(401).json({ error: tn("Ce n'est pas ce code : relis-le sur l'écran qui te l'a donné. Il te reste {n} essai.", "Ce n'est pas ce code : relis-le sur l'écran qui te l'a donné. Il te reste {n} essais.", left), left });
  }
  // Usage unique : de deux échanges du bon code, un seul le retire.
  const taken = await exec("DELETE FROM auth_challenges WHERE id = ? AND purpose = ? AND challenge = ?", [id, TYPED_PURPOSE, writeTypedRecord(counted)]);
  if (taken.affectedRows !== 1) return gone();
  // La session qui a donné l'accord vit-elle encore, pour ce membre ?
  if (!(await one("SELECT 1 AS x FROM sessions WHERE token_hash = ? AND user_id = ? AND demo = 0 AND expires_at > UTC_TIMESTAMP()", [record.issuer, row.user_id]))) return gone();
  // Le code de retour de la même demande ne servira plus.
  await exec("DELETE FROM auth_challenges WHERE purpose = ? AND user_id = ? AND challenge = ?", [WINDOW_PURPOSE, row.user_id, `${challenge}.${record.issuer}`]);
  const previous = req.cookies?.[SESSION_COOKIE];
  if (typeof previous === "string") await exec("DELETE FROM sessions WHERE token_hash = ?", [sha256(previous)]);
  await createSession(res, row.user_id, req.get("user-agent"));
  res.json({ ok: true });
});

/**
 * Choisir ou changer son mot de passe : connecté (depuis une session de navigateur ; l'actuel est alors redemandé s'il
 * y en a un), ou avec un lien d'inscription — c'est aussi le chemin de celui qui l'a oublié.
 */
authRouter.post("/password", passwordLimiter, async (req, res) => {
  const body = z.object({ password: z.string().max(1000), currentPassword: z.string().max(1000).optional(), jeton: z.string().optional() }).parse(req.body);
  if (!fromApp(req)) return res.status(403).json({ error: wrongAddress(req.get("origin")) });
  if (await passkeysOnly()) return res.status(403).json({ error: tr("Cette installation n'accepte que les clés d'accès.") });
  let userId: number | null = null;
  if (body.jeton) {
    const row = await one<{ user_id: number }>(
      "SELECT user_id FROM enrollment_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()",
      [sha256(body.jeton)],
    );
    if (!row) return res.status(403).json({ error: tr("Lien d'inscription invalide ou expiré") });
    userId = row.user_id;
  } else if (req.user?.via === "session" && !req.user.demo) userId = req.user.id;
  if (!userId) return res.status(403).json({ error: tr("Réservé à une session ouverte dans le navigateur") });
  const user = await one<{ id: number; name: string }>("SELECT id, name FROM users WHERE id = ?", [userId]);
  if (!user) return res.status(404).json({ error: tr("Utilisateur introuvable") });
  const problem = passwordProblem(body.password, user.name);
  if (problem) return res.status(400).json({ error: passwordProblemText(problem) });
  const had = await hasPassword(userId);
  // Changer de mot de passe demande l'actuel : une session laissée ouverte ne suffit pas — ni le lien qu'on se donne
  // depuis elle. Seul un lien donné par l'administrateur, ou par le serveur (`lien`), remplace un mot de passe oublié.
  if (had && (!body.jeton || body.jeton.startsWith(SELF_LINK))) {
    const known = await currentPassword(userId, body.currentPassword ?? "");
    if (known !== "ok")
      return typeof known === "object"
        ? res.status(429).json({ error: lockedText( { n: Math.ceil(known.wait / 60) }) })
        : res.status(403).json({ error: tr("Le mot de passe actuel n'est pas le bon.") });
  }
  // Premier moyen d'entrer de ce membre : c'est sa première connexion, la présentation de bienvenue l'attend.
  const first = !had && !(await one("SELECT 1 AS x FROM passkeys WHERE user_id = ? LIMIT 1", [userId]));
  await setPassword(userId, body.password);
  if (first) await expectWelcome(userId).catch((e) => console.error("[bienvenue] présentation non annoncée", e));
  // Par un lien : tous les liens en cours de ce membre sont consommés, et la session s'ouvre ici.
  if (body.jeton) {
    await exec("UPDATE enrollment_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [userId]);
    // Un défi d'inscription ouvert avec ce lien ne lui survit pas : il créerait encore une clé d'accès sur ce compte.
    await exec("DELETE FROM auth_challenges WHERE user_id = ? AND purpose = 'register'", [userId]);
    const previous = req.cookies?.[SESSION_COOKIE];
    if (typeof previous === "string") await exec("DELETE FROM sessions WHERE token_hash = ?", [sha256(previous)]);
  }
  // Un mot de passe changé ferme les autres sessions de ce membre : celui qui connaissait l'ancien ne reste pas dedans.
  if (had) {
    const current = !body.jeton && typeof req.cookies?.[SESSION_COOKIE] === "string" ? sha256(req.cookies[SESSION_COOKIE]) : "";
    await exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [userId, current]);
  }
  if (body.jeton) await createSession(res, userId, req.get("user-agent"));
  res.json({ ok: true });
});

/** Retirer son mot de passe : possible quand une clé d'accès reste pour entrer. */
authRouter.delete("/password", requireAuth, async (req, res) => {
  if (req.user!.via !== "session" || req.user!.demo) return res.status(403).json({ error: tr("Réservé à une session ouverte dans le navigateur") });
  if (!(await one("SELECT 1 AS x FROM passkeys WHERE user_id = ? LIMIT 1", [req.user!.id])))
    return res.status(400).json({ error: tr("Crée d'abord une clé d'accès : sans elle ni mot de passe, tu ne pourrais plus entrer.") });
  await removePassword(req.user!.id);
  // Un mot de passe retiré ferme les autres sessions de ce membre : celui qui le connaissait ne reste pas dedans.
  const current = typeof req.cookies?.[SESSION_COOKIE] === "string" ? sha256(req.cookies[SESSION_COOKIE]) : "";
  await exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [req.user!.id, current]);
  res.json({ ok: true });
});

/**
 * Comment on entre dans cette installation, et comment ce membre y entre : l'adresse (une clé d'accès ne vaut que là),
 * la place du mot de passe, et pour celui qui est connecté ses clés d'accès et son mot de passe.
 */
authRouter.get("/access", async (req, res) => {
  const facts = await accessFacts(req);
  if (!req.user) return res.json(facts);
  const keys = await runReal(() => one<{ n: number }>("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?", [req.user!.id]));
  res.json({ ...facts, passkeysOnly: !facts.password, passkeys: Number(keys?.n ?? 0), hasPassword: await hasPassword(req.user.id) });
});

/**
 * Exiger la clé d'accès de tous les membres (administrateur) : plus aucun mot de passe n'est accepté, ceux qui étaient
 * gardés sont effacés. Refusé à l'administrateur qui n'a pas lui-même de clé d'accès : il s'enfermerait dehors.
 */
authRouter.put("/policy", requireAdmin, async (req, res) => {
  const { passkeysOnly: only, codeLogin: byCode } = z.object({ passkeysOnly: z.boolean().optional(), codeLogin: z.boolean().optional() }).parse(req.body);
  // L'appli de bureau n'a que le mot de passe : exiger la clé d'accès effacerait le seul moyen d'y entrer, et il n'y
  // a pas d'autre appareil à y faire entrer par un code.
  if ((only || byCode !== undefined) && installKind() === "bureau") return res.status(400).json({ error: tr("Dans l'appli de bureau, ton accès se protège par un mot de passe.") });
  if (only && !(await one("SELECT 1 AS x FROM passkeys WHERE user_id = ? LIMIT 1", [req.user!.id])))
    return res.status(400).json({ error: tr("Crée d'abord ta clé d'accès : sans elle, tu ne pourrais plus entrer.") });
  if (only !== undefined) await setPasskeysOnly(only);
  // Toutes les sessions sont fermées, sauf celle qui fait la demande : aucune de celles qu'un mot de passe avait
  // ouvertes ne reste. Chacun revient par sa clé d'accès ; qui n'en a pas, par un lien d'inscription.
  if (only) {
    const current = typeof req.cookies?.[SESSION_COOKIE] === "string" ? sha256(req.cookies[SESSION_COOKIE]) : "";
    await exec("DELETE FROM sessions WHERE token_hash <> ?", [current]);
  }
  // L'entrée par un code à taper se règle à part, et après : exiger la clé d'accès oublie le choix d'avant, et une
  // demande qui porte les deux dit ce qu'elle veut des deux.
  if (byCode !== undefined) await setCodeLogin(byCode);
  res.json({ ok: true, ...(only !== undefined ? { passkeysOnly: only } : {}), ...(byCode !== undefined ? { codeLogin: byCode } : {}) });
});

/** Ouvre une session navigateur à partir du jeton d'administration (tests, Claude). */
authRouter.post("/token-login", async (req, res) => {
  if (req.user?.via !== "api") return res.status(403).json({ error: tr("Jeton d'administration requis") });
  await createSession(res, req.user.id, req.get("user-agent"));
  res.json({ ok: true });
});

authRouter.post("/logout", async (req, res) => {
  const t = req.cookies?.[SESSION_COOKIE];
  if (typeof t === "string") await exec("DELETE FROM sessions WHERE token_hash = ?", [sha256(t)]);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});

/** Utilisateurs, leurs clés d'accès, et lien d'invitation pour un membre. */
authRouter.get("/users", requireAuth, async (_req, res) => {
  const users = await listMembers();
  const keys = await q<{ user_id: number; device_name: string | null; created_at: string; last_used_at: string | null; id_hash: string }>(
    "SELECT user_id, device_name, created_at, last_used_at, id_hash FROM passkeys ORDER BY created_at",
  );
  // Qui a un mot de passe (jamais le mot de passe ni son empreinte).
  const withPassword = new Set((await q<{ user_id: number }>("SELECT user_id FROM passwords")).map((p) => p.user_id));
  res.json({
    users: users.map((u) => ({
      ...u,
      hasPassword: withPassword.has(u.id),
      passkeys: keys.filter((k) => k.user_id === u.id).map(({ user_id: _u, ...k }) => k),
    })),
  });
});

/** Ajoute un membre au foyer (administrateur) ; il crée ensuite sa clé d'accès avec son lien d'inscription. */
authRouter.post("/users", requireAdmin, async (req, res) => {
  const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
  if (await one("SELECT id FROM users WHERE name = ?", [name])) return res.status(409).json({ error: tr("Ce prénom est déjà pris.") });
  const created = await exec("INSERT INTO users (name, role) VALUES (?, 'membre')", [name]);
  res.json({ id: created.insertId, link: await createEnrollmentLink(created.insertId) });
});

/** Lien d'inscription : pour soi (ajouter un appareil autrement), ou pour un autre membre — par l'administrateur seulement. */
authRouter.post("/users/:id/enrollment", requireAuth, async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  // Un lien d'inscription permet de créer une clé d'accès sur le compte visé : jamais sur celui d'un autre sans être l'administrateur.
  if (id !== req.user!.id && (!req.user!.admin || req.user!.demo)) return res.status(403).json({ error: tr("Réservé à l'administrateur de Pécule") });
  if (!(await one("SELECT id FROM users WHERE id = ?", [id]))) return res.status(404).json({ error: tr("Utilisateur introuvable") });
  res.json({ link: await createEnrollmentLink(id, id === req.user!.id) });
});

/**
 * Tout ce qui laisse entrer un membre, coupé d'un coup : clés d'accès, mot de passe, sessions, liens d'inscription, jetons (dépôt,
 * calendrier, administration), accords donnés à des applications, notifications de ses appareils. Le membre et ses
 * données restent ; il revient par un nouveau lien d'inscription.
 */
export async function revokeMemberAccess(userId: number): Promise<void> {
  await exec("DELETE FROM sessions WHERE user_id = ?", [userId]);
  await exec("DELETE FROM passkeys WHERE user_id = ?", [userId]);
  await exec("DELETE FROM passwords WHERE user_id = ?", [userId]);
  await exec("DELETE FROM auth_challenges WHERE user_id = ?", [userId]);
  await exec("UPDATE enrollment_tokens SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [userId]);
  await exec("UPDATE api_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL", [userId]);
  await exec("UPDATE oauth_grants SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL", [userId]);
  await exec("DELETE FROM oauth_codes WHERE user_id = ?", [userId]);
  await forgetDevices(userId);
}

/**
 * Couper tous les accès d'un autre membre (appareil perdu, membre qui quitte le foyer) : par l'administrateur
 * seulement. Retirer ses clés d'accès une à une fermait ses sessions, mais laissait valides son lien de calendrier,
 * ses jetons de dépôt et les applications qu'il avait connectées.
 */
authRouter.post("/users/:id/revoke-access", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().parse(req.params.id);
  // Ses propres accès : un par un, pour ne pas s'enfermer dehors.
  if (id === req.user!.id) return res.status(400).json({ error: tr("Tes propres accès se retirent un par un, dans cette liste.") });
  if (!(await one("SELECT id FROM users WHERE id = ?", [id]))) return res.status(404).json({ error: tr("Utilisateur introuvable") });
  await revokeMemberAccess(id);
  res.json({ ok: true });
});

authRouter.delete("/passkeys/:idHash", requireAuth, async (req, res) => {
  const key = await one<{ user_id: number }>("SELECT user_id FROM passkeys WHERE id_hash = ?", [req.params.idHash]);
  if (!key) return res.status(404).json({ error: tr("Clé introuvable") });
  // Ses propres clés, ou celles d'un autre membre pour l'administrateur.
  if (key.user_id !== req.user!.id && (!req.user!.admin || req.user!.demo)) return res.status(403).json({ error: tr("Réservé à l'administrateur de Pécule") });
  const count = await one<{ n: number }>("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?", [key.user_id]);
  // On ne peut pas s'enfermer dehors soi-même : la dernière clé reste, sauf si un mot de passe laisse entrer. Le jeton
  // d'administration, lui, le peut (nettoyage).
  if ((count?.n ?? 0) <= 1 && req.user?.via !== "api" && !(await one("SELECT 1 AS x FROM passwords WHERE user_id = ?", [key.user_id])))
    return res.status(400).json({ error: tr("Impossible de supprimer la dernière clé d'accès de cet utilisateur") });
  await exec("DELETE FROM passkeys WHERE id_hash = ?", [req.params.idHash]);
  // Une clé retirée (appareil perdu, accès à couper) ferme les sessions de ce membre, sauf celle qui fait la demande.
  const current = typeof req.cookies?.[SESSION_COOKIE] === "string" ? sha256(req.cookies[SESSION_COOKIE]) : "";
  await exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [key.user_id, current]);
  res.json({ ok: true });
});

/** « Déconnecter mes autres appareils » : ferme toutes les sessions du membre, sauf celle qui fait la demande. */
authRouter.post("/logout-others", requireAuth, async (req, res) => {
  // Depuis une session seulement : par jeton il n'y a pas de session « courante », toutes seraient fermées.
  if (req.user!.via !== "session") return res.status(400).json({ error: tr("Réservé à une session ouverte dans le navigateur") });
  const current = typeof req.cookies?.[SESSION_COOKIE] === "string" ? sha256(req.cookies[SESSION_COOKIE]) : "";
  const done = await exec("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?", [req.user!.id, current]);
  res.json({ closed: done.affectedRows });
});

/** Nouveau jeton d'administration : renvoyé une seule fois, seule son empreinte est gardée. */
export async function createAdminToken(userId: number, name: string): Promise<string> {
  const token = `pecadm_${randomBytes(32).toString("base64url")}`;
  await exec("INSERT INTO api_tokens (user_id, name, token_hash, scope) VALUES (?, ?, ?, 'admin')", [userId, name.slice(0, 80), sha256(token)]);
  return token;
}

/** Nouveau jeton personnel de dépôt : renvoyé une seule fois, seule son empreinte est gardée. */
export async function createDepotToken(userId: number, name: string): Promise<string> {
  const token = `pec_${randomBytes(30).toString("base64url")}`;
  await exec("INSERT INTO api_tokens (user_id, name, token_hash, scope) VALUES (?, ?, ?, 'depot')", [userId, name.slice(0, 80), sha256(token)]);
  return token;
}
