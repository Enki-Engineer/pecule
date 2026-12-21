import { t, tn } from "./i18n.ts";

/*
 * Retirer un membre du foyer : ce que le retrait fait de tout ce qui le désigne. Règles pures ; l'écriture est dans
 * src/server/member-removal.ts.
 *
 * La règle : ce qui n'est qu'au membre part avec lui — ses accès, ses réglages, ses conversations avec l'assistant,
 * ce qu'il garde en privé — ; ce qui est commun au foyer reste, comptes bancaires et opérations compris. Rien de ce
 * qu'il gardait privé ne devient commun, et rien n'en est montré à qui le retire : c'est supprimé.
 */

/**
 * Ce que le retrait fait d'une table qui désigne un membre :
 * - `acces` : ce qui le laisse entrer (clés, mot de passe, sessions, jetons, accords) — retiré ;
 * - `suivi` : ce que Pécule tient à son nom sans qu'il l'ait saisi pour lui seul (ses réglages de comptes, ses
 *   appareils, l'historique de son patrimoine, sa ligne de salaire dans une déclaration commune, sa part d'un bien
 *   ou d'un crédit commun réparti membre par membre) — retiré ;
 * - `assistant` : ses conversations, les actions proposées, ce que l'assistant a retenu — retiré ;
 * - `prive` : ce qu'il garde pour lui (`owner_user_id`) — supprimé, jamais rendu commun ;
 * - `garde` : une trace qui reste, sans son nom (journal, coût de l'IA).
 */
export type Fate = "acces" | "suivi" | "assistant" | "prive" | "garde";

/**
 * Toute colonne du schéma qui désigne un membre, et ce que son retrait en fait. Un test compare cette liste au
 * schéma : une table de plus qui porte `user_id` ou `owner_user_id` s'inscrit ici, et le retrait la traite de
 * lui-même (`removeMember`). Une colonne oubliée laisserait derrière un membre retiré une donnée privée que plus
 * personne ne voit — ou, là où la base délie d'elle-même (`documents`, `invoices`, `agenda_items`), une donnée
 * privée devenue commune.
 */
export const MEMBER_COLUMNS = {
  "account_prefs.user_id": "suivi",
  "agenda_items.owner_user_id": "prive",
  "ai_usage.user_id": "garde",
  "api_tokens.user_id": "acces",
  "asset_shares.user_id": "suivi",
  "assets.owner_user_id": "prive",
  "assistant_actions.user_id": "assistant",
  "assistant_memories.user_id": "assistant",
  "assistant_threads.user_id": "assistant",
  "audit_log.user_id": "garde",
  "auth_challenges.user_id": "acces",
  "career_periods.owner_user_id": "prive",
  "commitments.owner_user_id": "prive",
  "crypto_events.owner_user_id": "prive",
  "crypto_file_moves.owner_user_id": "prive",
  "crypto_positions.owner_user_id": "prive",
  "crypto_proposals.owner_user_id": "suivi",
  "crypto_sources.owner_user_id": "prive",
  "documents.owner_user_id": "prive",
  "enrollment_tokens.user_id": "acces",
  "envelopes.owner_user_id": "prive",
  "facts.owner_user_id": "prive",
  "goals.owner_user_id": "prive",
  "import_batches.user_id": "prive",
  "income_sources.owner_user_id": "prive",
  "invoices.owner_user_id": "prive",
  "loan_shares.user_id": "suivi",
  "loans.owner_user_id": "prive",
  "notifications_sent.user_id": "suivi",
  "oauth_codes.user_id": "acces",
  "oauth_grants.user_id": "acces",
  "passkeys.user_id": "acces",
  "passwords.user_id": "acces",
  "payslips.owner_user_id": "prive",
  "projections.owner_user_id": "prive",
  "properties.owner_user_id": "prive",
  "push_subscriptions.user_id": "suivi",
  "retirement_simulations.owner_user_id": "prive",
  "sessions.user_id": "acces",
  "tax_return_salaries.user_id": "suivi",
  "tax_returns.owner_user_id": "prive",
  "wealth_snapshots.user_id": "suivi",
} as const satisfies Record<string, Fate>;

export type MemberColumn = keyof typeof MEMBER_COLUMNS;

/** Les colonnes d'un sort donné, « table.colonne » découpé, dans l'ordre de la liste. */
export const columnsOf = (...fates: Fate[]): { table: string; column: string }[] =>
  (Object.entries(MEMBER_COLUMNS) as [string, Fate][])
    .filter(([, fate]) => fates.includes(fate))
    .map(([key]) => {
      const [table, column] = key.split(".");
      return { table, column };
    });

/**
 * Réglages gardés par membre dans `app_kv`, par le début de leur clé — la clé entière est ce début suivi de
 * l'identifiant du membre. Un test lit le code du serveur : un réglage de plus gardé sous l'identifiant d'un membre
 * s'inscrit ici.
 */
export const MEMBER_KEYS = ["attention:", "bienvenue:", "bilan:", "dash:", "fun:", "ical:", "partage:revenus:", "reste:", "solde:regle:", "weekly:"] as const;

/** Les clés de `app_kv` d'un membre. */
export const memberKeys = (userId: number): string[] => MEMBER_KEYS.map((prefix) => `${prefix}${Number(userId)}`);

/** Pourquoi un membre ne se retire pas : c'est soi-même, ou c'est l'administrateur. `null` : il se retire. */
export type Refusal = "soi" | "admin";

export function removalRefusal(actor: { id: number }, target: { id: number; role: string }): Refusal | null {
  if (target.id === actor.id) return "soi";
  if (target.role === "admin") return "admin";
  return null;
}

/**
 * Ce que l'administrateur lit avant de retirer un membre. Rien de ce que le membre garde en privé n'y figure, pas
 * même un nombre : seulement s'il y en a (`keepsPrivate`) — c'est dire que cela existe, rien de plus.
 */
export type RemovalPreview = {
  member: { id: number; name: string };
  /** Jamais entré, rien à son nom : un membre ajouté par erreur, ou qui n'a jamais suivi son lien. */
  fresh: boolean;
  keepsPrivate: boolean;
  /** Accords en cours avec une banque, donnés par ce membre : Pécule cesse de lire par eux. */
  consents: number;
  /** Comptes bancaires à son prénom : ils restent, avec leurs opérations. */
  accounts: number;
  /**
   * Les titulaires que ces comptes peuvent recevoir à la place de son prénom : le compte commun, les membres qui
   * restent, les autres personnes du foyer, « professionnel », « autres ».
   */
  holders: Holder[];
};

/**
 * Un titulaire proposé (`owner` : son code, src/lib/labels.ts). `member` : c'est un membre du foyer, qui se
 * connecte — un compte ne pèse dans un patrimoine que chez un membre ; une autre personne du foyer (un enfant) n'en
 * a pas dans Pécule.
 */
export type Holder = { owner: string; member: boolean };

/** Un membre qui n'a rien dans Pécule : ni moyen d'entrer, ni donnée, ni conversation, ni accord avec une banque. */
export const isFresh = (m: { enrolled: boolean; keepsPrivate: boolean; usedAssistant: boolean; consents: number }): boolean =>
  !m.enrolled && !m.keepsPrivate && !m.usedAssistant && m.consents === 0;

/**
 * Un membre qui n'a rien dans Pécule, ni compte à son prénom, se retire d'une seule question (`removalQuestion`).
 * Les autres passent par la fiche : elle dit ce qui part et ce qui reste, fait choisir à qui vont ses comptes
 * bancaires et propose d'écrire une sauvegarde — plus qu'une question n'en porte.
 */
export const removalBySheet = (p: RemovalPreview): boolean => !p.fresh || p.accounts > 0;

/** La question posée avant de retirer un membre qui n'a rien : sa première phrase en fait le titre. */
export function removalQuestion(p: RemovalPreview): string {
  const nom = p.member.name;
  return `${t("Retirer {nom} du foyer ?", { nom })} ${t("{nom} n'a encore rien dans Pécule : ni accès, ni donnée. Son prénom quitte la liste des membres.", { nom })}`;
}

/**
 * Ce que la fiche du retrait dit : ce qui part avec le membre et ce qui reste au foyer, une ligne par chose. Écrit
 * sans « il » ni « elle » : un prénom ne dit pas lequel. Ses comptes bancaires n'y sont pas : la fiche en fait un
 * choix (`accountsNote`).
 */
export type RemovalFacts = { intro: string; gone: string[]; kept: string[] };

export function removalFacts(p: RemovalPreview): RemovalFacts {
  const nom = p.member.name;
  if (p.fresh) return { intro: t("{nom} n'a encore rien dans Pécule : ni accès, ni donnée. Son prénom quitte la liste des membres.", { nom }), gone: [], kept: [] };
  return {
    intro: [t("{nom} ne pourra plus se connecter.", { nom }), ...(p.keepsPrivate ? [] : [t("{nom} ne garde rien en privé.", { nom })])].join(" "),
    gone: [
      t("Ses accès : clés d'accès, mot de passe, appareils, applications connectées, lien de calendrier."),
      t("Ses réglages, ses conversations avec l'assistant et ce que l'assistant a retenu."),
      ...(p.keepsPrivate ? [t("Ce que {nom} garde en privé (documents, factures, bulletins, retraite, patrimoine, budget), sans que rien t'en soit montré.", { nom })] : []),
      ...(p.consents > 0 ? [tn("Son accord avec une banque : Pécule cesse de la lire par cet accord.", "Ses {n} accords avec des banques : Pécule cesse de les lire par ces accords.", p.consents)] : []),
    ],
    kept: [t("Tout ce qui est commun au foyer : comptes, opérations, documents, factures, biens, crédits, budget.")],
  };
}

/**
 * À qui vont les comptes bancaires d'un membre qui part. Ils restent toujours, avec leurs opérations ; ce qui se
 * choisit est leur titulaire : `null` les laisse à son prénom, sinon un code de titulaire (`ownerChoices`,
 * src/lib/labels.ts) — le compte commun, un autre membre, une autre personne du foyer, « autres ».
 */
export type AccountsFate = "prenom" | "commun" | "membre" | "ailleurs";

/** Ce que vaut un titulaire choisi parmi ceux que l'aperçu propose (`holders`). */
export function accountsFate(to: string | null, holders: Holder[]): AccountsFate {
  if (!to) return "prenom";
  if (to === "joint") return "commun";
  return holders.some((h) => h.owner === to && h.member) ? "membre" : "ailleurs";
}

/**
 * Ce que le choix change, dit sous la liste : un compte ne pèse dans le patrimoine d'un membre que s'il en est le
 * titulaire, ou pour moitié s'il est commun (`accountShare`). `holder` : le nom affiché du titulaire choisi.
 */
export function accountsNote(n: number, fate: AccountsFate, names: { member: string; holder?: string }): string {
  const nom = names.member;
  if (fate === "commun") return tn("Il comptera pour moitié dans le patrimoine de chaque membre.", "Ils compteront pour moitié dans le patrimoine de chaque membre.", n);
  if (fate === "membre") return tn("Il comptera dans le patrimoine de {titulaire} et dans sa vue « Moi ».", "Ils compteront dans le patrimoine de {titulaire} et dans sa vue « Moi ».", n, { titulaire: names.holder ?? "" });
  if (fate === "ailleurs") return tn("Il reste compté dans le foyer, et dans le patrimoine d'aucun membre.", "Ils restent comptés dans le foyer, et dans le patrimoine d'aucun membre.", n);
  return tn(
    "Il reste compté dans le foyer, sous le prénom de {nom}, et dans le patrimoine d'aucun membre. Son titulaire se change aussi plus tard, dans Réglages → Comptes et banques.",
    "Ils restent comptés dans le foyer, sous le prénom de {nom}, et dans le patrimoine d'aucun membre. Leur titulaire se change aussi plus tard, dans Réglages → Comptes et banques.",
    n,
    { nom },
  );
}

/** Ce que vaut la dernière sauvegarde devant un geste qui ne se défait pas. */
export type BackupAge = "aucune" | "ancienne" | "recente";

/** Une sauvegarde de moins d'un jour : celle de la nuit, ou celle qu'on vient d'écrire. */
export const BACKUP_FRESH_MS = 24 * 3600_000;

/** `latest` : l'instant de la dernière sauvegarde de toute sorte (millisecondes), nul s'il n'y en a aucune. */
export function backupAge(latest: number | null | undefined, now: number): BackupAge {
  if (!latest) return "aucune";
  return now - latest <= BACKUP_FRESH_MS ? "recente" : "ancienne";
}

/**
 * La question qui confirme, au bas de la fiche : courte, la fiche a tout dit. Elle ne rappelle la sauvegarde que
 * s'il n'y en a pas de récente — `backup` est nul pour un membre dont rien n'est supprimé.
 */
export function removalConfirm(p: RemovalPreview, backup: BackupAge | null): string {
  const nom = p.member.name;
  const says = [t("Retirer {nom} du foyer ?", { nom })];
  if (p.fresh) says.push(t("Son prénom quitte la liste des membres."));
  else says.push(t("Ce geste ne se défait pas."));
  if (backup === "aucune") says.push(t("Pécule n'a encore écrit aucune sauvegarde, et rien ne permettra de revenir en arrière."));
  if (backup === "ancienne") says.push(t("La dernière sauvegarde a plus d'un jour, et ce qui a changé depuis ne se retrouvera pas."));
  return says.join(" ");
}
