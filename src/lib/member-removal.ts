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
 *   appareils, l'historique de son patrimoine, sa ligne de salaire dans une déclaration commune) — retiré ;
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
export const MEMBER_KEYS = ["attention:", "bienvenue:", "bilan:", "dash:", "fun:", "ical:", "partage:revenus:", "solde:regle:", "weekly:"] as const;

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
};

/** Un membre qui n'a rien dans Pécule : ni moyen d'entrer, ni donnée, ni conversation, ni accord avec une banque. */
export const isFresh = (m: { enrolled: boolean; keepsPrivate: boolean; usedAssistant: boolean; consents: number }): boolean =>
  !m.enrolled && !m.keepsPrivate && !m.usedAssistant && m.consents === 0;

const list = (title: string, lines: string[]) => [title, ...lines.map((line) => `• ${line}`)].join("\n");

/**
 * La question posée avant le retrait (`ask`) : sa première phrase en fait le titre, la suite dit ce qui est supprimé
 * et ce qui reste, une ligne par chose. Écrite sans « il » ni « elle » : un prénom ne dit pas lequel.
 */
export function removalQuestion(p: RemovalPreview): string {
  const nom = p.member.name;
  const title = t("Retirer {nom} du foyer ?", { nom });
  const kept = [
    ...(p.fresh ? [] : [t("Tout ce qui est commun au foyer : comptes, opérations, documents, factures, biens, crédits, budget.")]),
    ...(p.accounts > 0 ? [tn("Son compte bancaire et ses opérations, toujours à son prénom.", "Ses {n} comptes bancaires et leurs opérations, toujours à son prénom.", p.accounts)] : []),
  ];
  const stays = kept.length ? [list(t("Ce qui reste :"), kept)] : [];
  if (p.fresh) return [`${title} ${t("{nom} n'a encore rien dans Pécule : ni accès, ni donnée. Son prénom quitte la liste des membres.", { nom })}`, ...stays].join("\n\n");
  const gone = [
    t("Ses accès : clés d'accès, mot de passe, appareils, applications connectées, lien de calendrier."),
    t("Ses réglages, ses conversations avec l'assistant et ce que l'assistant a retenu."),
    ...(p.keepsPrivate ? [t("Ce que {nom} garde en privé (documents, factures, bulletins, retraite, patrimoine, budget), sans que rien t'en soit montré.", { nom })] : []),
    ...(p.consents > 0 ? [tn("Son accord avec une banque : Pécule cesse de la lire par cet accord.", "Ses {n} accords avec des banques : Pécule cesse de les lire par ces accords.", p.consents)] : []),
  ];
  const intro = [
    t("{nom} ne pourra plus se connecter. Ce geste ne se défait pas : seule une sauvegarde faite avant permet de revenir en arrière.", { nom }),
    ...(p.keepsPrivate ? [] : [t("{nom} ne garde rien en privé.", { nom })]),
  ].join(" ");
  return [`${title} ${intro}`, list(t("Ce qui est supprimé :"), gone), ...stays].join("\n\n");
}
