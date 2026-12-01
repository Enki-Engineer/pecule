/*
 * Ce qu'il faut reconnecter. Les clés enregistrées dans Pécule (banque, IA, voix, cours, stockage des sauvegardes,
 * comptes crypto) sont chiffrées par le secret de l'installation : une sauvegarde les emporte fermées, et une autre
 * installation ne les ouvre pas. Le service reste réglé — son application, son fournisseur, son portefeuille — mais
 * ne répond plus tant que sa clé n'est pas redonnée. Règles pures : ce qui est illisible, et qui doit le savoir.
 */

/** Genres de clés, dans l'ordre où l'écran les montre. */
export const RECONNECT_KINDS = ["banque", "banque-perso", "ia", "voix", "coinstats", "coingecko", "stockage", "crypto"] as const;
export type ReconnectKind = (typeof RECONNECT_KINDS)[number];

/** Une clé à redonner ; `name` : le compte crypto concerné. */
export type ReconnectItem = { kind: ReconnectKind; name?: string };
/** Une clé illisible, avant de savoir qui regarde ; `owner` : le membre à qui elle appartient (`null` : le foyer). */
export type Unreadable = ReconnectItem & { owner: number | null };

/** Ouvre une valeur chiffrée ; `null` si le secret de l'installation n'est pas celui qui l'a fermée. */
export type Open = (sealed: string) => string | null;

/** Forme d'une valeur chiffrée par `createSealer` (`src/server/secret.ts`). */
const SEALED = /^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]*$/;
export const isSealed = (value: unknown): value is string => typeof value === "string" && SEALED.test(value);

/** Vrai si la valeur porte, à quelque profondeur, une clé chiffrée que cette installation n'ouvre pas. */
export function hasUnreadable(value: unknown, open: Open, depth = 0): boolean {
  if (typeof value === "string") return isSealed(value) && open(value) === null;
  if (!value || typeof value !== "object" || depth > 6) return false;
  return Object.values(value as Record<string, unknown>).some((v) => hasUnreadable(v, open, depth + 1));
}

/** Réglages du foyer gardés d'un bloc (`app_kv`) : une clé illisible dedans, et c'est ce genre qui est à reconnecter. */
export const SEALED_SETTINGS: Record<string, ReconnectKind> = { "ai:config": "ia", "voice:config": "voix", "sauvegarde:destination": "stockage" };
/** Réglages où chaque clé a son propre nom. */
export const BANK_SETTING = "bank:enablebanking";
export const SERVICES_SETTING = "services:keys";

/**
 * Ce que les réglages du foyer portent d'illisible. `settings` : chaque réglage, déjà lu comme du JSON. La banque a
 * une clé pour le foyer et, s'il le veut, une par membre ; les services de cours en ont une chacun.
 */
export function unreadableSettings(settings: Record<string, unknown>, open: Open): Unreadable[] {
  const out: Unreadable[] = [];
  const bank = settings[BANK_SETTING] as { key?: unknown; members?: Record<string, { key?: unknown }> } | undefined;
  if (bank && typeof bank === "object") {
    if (hasUnreadable(bank.key, open)) out.push({ kind: "banque", owner: null });
    for (const [id, own] of Object.entries(bank.members ?? {})) {
      if (Number.isInteger(Number(id)) && hasUnreadable(own?.key, open)) out.push({ kind: "banque-perso", owner: Number(id) });
    }
  }
  for (const [key, kind] of Object.entries(SEALED_SETTINGS)) {
    if (hasUnreadable(settings[key], open)) out.push({ kind, owner: null });
  }
  const services = settings[SERVICES_SETTING];
  if (services && typeof services === "object") {
    for (const kind of ["coinstats", "coingecko"] as const) {
      if (hasUnreadable((services as Record<string, unknown>)[kind], open)) out.push({ kind, owner: null });
    }
  }
  return out;
}

/**
 * Ce qu'un membre doit reconnecter : ses clés à lui, et celles du foyer s'il en est l'administrateur — c'est lui qui
 * les règle. Les clés d'un autre membre ne le regardent pas.
 */
export function reconnectFor(found: readonly Unreadable[], member: { id: number; admin: boolean }): ReconnectItem[] {
  return found
    .filter((u) => (u.owner === null ? member.admin : u.owner === member.id))
    .map((u): ReconnectItem => (u.name ? { kind: u.kind, name: u.name } : { kind: u.kind }))
    .sort((a, b) => RECONNECT_KINDS.indexOf(a.kind) - RECONNECT_KINDS.indexOf(b.kind) || (a.name ?? "").localeCompare(b.name ?? ""));
}

/** L'écran où la clé se redonne. */
export function reconnectScreen(kind: ReconnectKind): string {
  switch (kind) {
    case "banque":
    case "banque-perso":
      return "/reglages/connexions?c=banque";
    case "stockage":
      return "/reglages/sauvegardes#sauvegardes-automatiques";
    case "crypto":
      return "/patrimoine/crypto";
    case "ia":
    case "voix":
      return `/reglages/ia?c=${kind}`;
    default:
      return `/reglages/connexions?c=${kind}`;
  }
}

/** Ce qui distingue une liste d'une autre : un rappel écarté sur un appareil revient si la liste change. */
export const reconnectSignature = (items: readonly ReconnectItem[]): string => items.map((i) => `${i.kind}:${i.name ?? ""}`).join("|");
