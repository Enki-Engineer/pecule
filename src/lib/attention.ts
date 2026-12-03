import { t, tk, tn } from "./i18n.ts";
import { addDays } from "./balance.ts";

/*
 * « À traiter » : ce que Pécule signale à un membre — un solde bas, une tâche en retard, des opérations à classer…
 * Rien n'y est saisi : chaque ligne est calculée à l'affichage, d'après ce que le foyer a dans Pécule. Une seule
 * définition (src/server/attention.ts fournit les faits, ce fichier en fait des lignes) pour la carte du tableau de
 * bord, le bloc de l'accueil du téléphone, les pastilles du menu et l'assistant.
 *
 * Ce que le membre en règle, pour lui seul : un genre de ligne coupé (`off`), une ligne remise à plus tard ou mise
 * de côté pour de bon (`hidden`), et l'âge à partir duquel une valeur saisie à la main est à mettre à jour.
 * Les écrans, eux, ne changent pas : couper « Opérations à classer » ne retire ni l'écran « À classer » ni son bouton.
 */

/** Les genres de ligne, du plus pressant au moins pressant : c'est l'ordre de la liste. */
export const ATTENTION_KINDS = ["solde", "retard", "alertes", "crypto", "classer", "factures", "valeurs"] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

/** Compteurs du menu que portent certains genres (src/client/nav.ts). */
export type SignalCounts = { uncategorized: number; invoicesToMatch: number; tasksOverdue: number; alerts: number; lowBalance: number };

export const ATTENTION_INFO: Record<
  AttentionKind,
  {
    label: string;
    hint: string;
    /** Ce qui presse : en tête, au ton de l'alerte. */
    urgent?: boolean;
    /** Une ligne par objet (un compte, un placement) plutôt qu'un nombre. */
    each?: boolean;
    /** Réservé à l'administrateur : lui seul peut lire ce que la ligne signale. */
    admin?: boolean;
    /** La pastille du menu qui suit ce genre. */
    count?: keyof SignalCounts;
  }
> = {
  solde: { label: tk("Solde bas"), hint: tk("Un compte surveillé est sous son seuil, ou y passerait bientôt."), urgent: true, each: true, count: "lowBalance" },
  retard: { label: tk("Tâches en retard"), hint: tk("Une tâche de l'échéancier dont la date est passée."), urgent: true, count: "tasksOverdue" },
  alertes: { label: tk("Alertes techniques"), hint: tk("Ce que Pécule n'a pas réussi à faire : une synchronisation, une sauvegarde."), admin: true, count: "alerts" },
  crypto: { label: tk("Synchronisation crypto"), hint: tk("Tes portefeuilles n'ont pas été relus depuis deux jours, ou leur dernière lecture a échoué.") },
  classer: { label: tk("Opérations à classer"), hint: tk("Sans catégorie, elles faussent les totaux."), count: "uncategorized" },
  factures: { label: tk("Factures sans paiement"), hint: tk("Une facture dont Pécule n'a pas retrouvé le paiement dans tes opérations."), count: "invoicesToMatch" },
  valeurs: { label: tk("Valeurs à mettre à jour"), hint: tk("Un placement ou un bien dont la valeur, saisie à la main, commence à dater."), each: true },
};

const isKind = (v: unknown): v is AttentionKind => ATTENTION_KINDS.includes(v as AttentionKind);

/* ---------- Ce que le serveur constate ---------- */

export type LowFact = { id: string; name: string; balance: number; threshold: number; low: { date: string; balance: number; cause: string | null } };
export type StaleFact = { id: number; name: string; /** Âge de la valeur, en jours ; `null` : elle n'a pas de date. */ days: number | null };

/** Les faits, genre par genre. Un genre absent n'a pas été cherché (coupé, ou hors du droit du membre). */
export type AttentionFacts = { solde?: LowFact[]; retard?: number; alertes?: number; crypto?: boolean; classer?: number; factures?: number; valeurs?: StaleFact[] };

/* ---------- Les lignes ---------- */

export type AttentionItem = {
  /** Ce qui désigne la ligne dans les réglages du membre : le genre (« classer »), ou le genre et son objet (« valeurs:12 »). */
  key: string;
  kind: AttentionKind;
  /** L'écran qui traite la ligne. */
  to: string;
  n?: number;
  low?: LowFact;
  stale?: StaleFact;
};

const LINKS: Record<Exclude<AttentionKind, "solde" | "valeurs">, string> = {
  retard: "/echeancier?retard=1",
  alertes: "/reglages/suivi",
  crypto: "/patrimoine/crypto",
  classer: "/tri",
  factures: "/factures?filtre=a_rapprocher",
};

/** Toutes les lignes que les faits donnent, dans l'ordre des genres, sans tenir compte des réglages du membre. */
export function factLines(facts: AttentionFacts): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const kind of ATTENTION_KINDS) {
    if (kind === "solde") for (const low of facts.solde ?? []) out.push({ key: `solde:${low.id}`, kind, to: `/soldes?compte=${encodeURIComponent(low.id)}`, low });
    else if (kind === "valeurs") for (const stale of facts.valeurs ?? []) out.push({ key: `valeurs:${stale.id}`, kind, to: `/patrimoine?placement=${stale.id}`, stale });
    else if (kind === "crypto") {
      if (facts.crypto) out.push({ key: kind, kind, to: LINKS.crypto });
    } else {
      const n = facts[kind] ?? 0;
      if (n > 0) out.push({ key: kind, kind, to: LINKS[kind], n });
    }
  }
  return out;
}

/* ---------- Les réglages du membre ---------- */

/** Âges proposés pour « une valeur date » : un mois, trois mois, six mois, un an. */
export const STALE_DAYS = [30, 90, 180, 365] as const;
export type StaleDays = (typeof STALE_DAYS)[number];

export type AttentionPrefs = {
  /** Genres coupés : ni ligne, ni pastille. */
  off: AttentionKind[];
  /** Une valeur saisie à la main est à mettre à jour passé cet âge. */
  staleDays: StaleDays;
  /** Lignes mises de côté, par clé : jusqu'à ce jour (elle revient ce jour-là), ou `null` — pour de bon. */
  hidden: Record<string, string | null>;
};

export const DEFAULT_ATTENTION_PREFS: AttentionPrefs = { off: [], staleDays: 90, hidden: {} };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_HIDDEN = 300;
/** Une ligne ne se remet pas à plus tard au-delà d'un an : passé ce délai, c'est « Ne plus signaler ». */
export const MAX_LATER_DAYS = 366;

/** Le genre que désigne une clé, ou `null` si elle ne désigne rien : « classer », « valeurs:12 » — pas « classer:3 ». */
export function keyKind(key: unknown): AttentionKind | null {
  if (typeof key !== "string" || key.length > 100) return null;
  const at = key.indexOf(":");
  const kind = at < 0 ? key : key.slice(0, at);
  if (!isKind(kind)) return null;
  if (at < 0) return kind;
  return ATTENTION_INFO[kind].each && key.length > at + 1 ? kind : null;
}

/**
 * Réglages lisibles quoi qu'on leur donne. Avec `today`, les lignes remises à plus tard dont le jour est venu sont
 * oubliées : elles sont revenues.
 */
export function cleanAttentionPrefs(input: unknown, today?: string): AttentionPrefs {
  const r = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof AttentionPrefs, unknown>>;
  const off = Array.isArray(r.off) ? ATTENTION_KINDS.filter((k) => (r.off as unknown[]).includes(k)) : [];
  const staleDays = STALE_DAYS.includes(r.staleDays as StaleDays) ? (r.staleDays as StaleDays) : DEFAULT_ATTENTION_PREFS.staleDays;
  const hidden: Record<string, string | null> = {};
  for (const [key, until] of Object.entries(r.hidden && typeof r.hidden === "object" ? (r.hidden as Record<string, unknown>) : {})) {
    if (Object.keys(hidden).length >= MAX_HIDDEN) break;
    if (!keyKind(key)) continue;
    if (until === null) hidden[key] = null;
    else if (typeof until === "string" && DAY.test(until) && !(today && until <= today)) hidden[key] = until;
  }
  return { off, staleDays, hidden };
}

/** Le jour où revient une ligne remise de `days` jours. */
export const laterDay = (today: string, days: number): string => addDays(today, days);

/**
 * Met une ligne de côté — jusqu'à `until`, ou pour de bon (`null`). Un genre entier mis de côté pour de bon est un
 * genre coupé : c'est le même réglage que son interrupteur.
 */
export function hideLine(prefs: AttentionPrefs, key: string, until: string | null): AttentionPrefs {
  const kind = keyKind(key);
  if (!kind) return prefs;
  if (until === null && key === kind) {
    const { [key]: _, ...hidden } = prefs.hidden;
    return { ...prefs, off: ATTENTION_KINDS.filter((k) => k === kind || prefs.off.includes(k)), hidden };
  }
  return { ...prefs, hidden: { ...prefs.hidden, [key]: until } };
}

/** Signale de nouveau une ligne mise de côté ; pour un genre, le rallume aussi. */
export function showLine(prefs: AttentionPrefs, key: string): AttentionPrefs {
  const { [key]: _, ...hidden } = prefs.hidden;
  return { ...prefs, off: prefs.off.filter((k) => k !== key), hidden };
}

const away = (until: string | null | undefined, today: string) => until === null || (typeof until === "string" && today < until);

/**
 * Ce que le membre voit : les lignes des faits, moins les genres qu'il a coupés et les lignes qu'il a mises de côté.
 * `later` : celles qui reviendront d'elles-mêmes (remises à plus tard) — l'écran le dit, pour qu'on sache qu'il en reste.
 */
export function attentionItems(facts: AttentionFacts, prefs: AttentionPrefs, today: string): { items: AttentionItem[]; later: number } {
  const items: AttentionItem[] = [];
  let later = 0;
  for (const line of factLines(facts)) {
    if (prefs.off.includes(line.kind)) continue;
    const own = prefs.hidden[line.key];
    const whole = prefs.hidden[line.kind];
    if (away(own, today) || away(whole, today)) {
      if (own !== null && whole !== null) later++;
      continue;
    }
    items.push(line);
  }
  return { items, later };
}

/** Les pastilles du menu, d'après les lignes que le membre voit. */
export function signalCounts(items: AttentionItem[]): SignalCounts {
  const out: SignalCounts = { uncategorized: 0, invoicesToMatch: 0, tasksOverdue: 0, alerts: 0, lowBalance: 0 };
  for (const it of items) {
    const count = ATTENTION_INFO[it.kind].count;
    if (count) out[count] += it.n ?? 1;
  }
  return out;
}

/* ---------- À l'écran ---------- */

/** À partir de ce nombre de lignes, un genre « une ligne par objet » se range sous un titre qui se déplie. */
export const GROUP_FROM = 3;

export type AttentionRow = { type: "line"; item: AttentionItem } | { type: "group"; kind: AttentionKind; items: AttentionItem[] };

/** Les lignes rangées pour l'écran : un genre qui en a trop tient en une ligne, qui se déplie. */
export function attentionRows(items: AttentionItem[]): AttentionRow[] {
  const out: AttentionRow[] = [];
  for (const kind of ATTENTION_KINDS) {
    const own = items.filter((i) => i.kind === kind);
    if (own.length >= GROUP_FROM) out.push({ type: "group", kind, items: own });
    else out.push(...own.map((item) => ({ type: "line" as const, item })));
  }
  return out;
}

/** L'âge d'une valeur, dit comme on le dirait : des jours, puis des mois, puis des ans. */
export function ageText(days: number): string {
  if (days < 60) return tn("{n} jour", "{n} jours", Math.max(days, 0));
  if (days < 730) return tn("{n} mois##durée", "{n} mois##durée", Math.round(days / 30.44));
  return tn("{n} an", "{n} ans", Math.floor(days / 365.25));
}

/** Comment écrire un montant et un jour : l'écran masque les montants en mode discret, l'assistant les lit en clair. */
export type AttentionFormat = { money(n: number): string; date(d: string): string };

/** « Compte commun passerait à 170 € le 19/11/2026, après Loyer. » — la phrase d'un solde bas, la même partout. */
export function lowText(a: Omit<LowFact, "id">, f: AttentionFormat): string {
  if (a.balance < a.threshold) return t("{compte} est sous son seuil : {montant}.", { compte: a.name, montant: f.money(a.balance) });
  const p = { compte: a.name, montant: f.money(a.low.balance), date: f.date(a.low.date) };
  return a.low.cause ? t("{compte} passerait à {montant} le {date}, après {cause}.", { ...p, cause: a.low.cause }) : t("{compte} passerait à {montant} le {date}.", p);
}

/** Le texte d'une ligne, dans la langue de la requête en cours. */
export function attentionText(it: AttentionItem, f: AttentionFormat): string {
  const n = it.n ?? 0;
  switch (it.kind) {
    case "solde":
      return lowText(it.low!, f);
    case "retard":
      return tn("{n} tâche en retard", "{n} tâches en retard", n);
    case "alertes":
      return tn("{n} alerte technique", "{n} alertes techniques", n);
    case "crypto":
      return t("Crypto : synchronisation en retard ou en échec");
    case "classer":
      return tn("{n} opération à classer", "{n} opérations à classer", n);
    case "factures":
      return tn("{n} facture sans paiement retrouvé", "{n} factures sans paiement retrouvé", n);
    case "valeurs": {
      const s = it.stale!;
      return s.days == null ? t("{nom} : valeur sans date", { nom: s.name }) : t("{nom} : valeur saisie il y a {age}", { nom: s.name, age: ageText(s.days) });
    }
  }
}

/** Le titre d'un genre qui se déplie. */
export const groupText = (kind: AttentionKind, n: number): string =>
  kind === "solde" ? tn("{n} compte au solde bas", "{n} comptes au solde bas", n) : kind === "valeurs" ? tn("{n} valeur à mettre à jour", "{n} valeurs à mettre à jour", n) : `${t(ATTENTION_INFO[kind].label)} (${n})`;
