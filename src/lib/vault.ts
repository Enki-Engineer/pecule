/*
 * La liste du Coffre : ses tris, ses filtres, ce que sa recherche cherche et le compte de chaque filtre. Règles pures,
 * partagées par le serveur (src/server/documents.ts), qui trie et filtre tout le coffre, et par l'écran
 * (pages/Documents.tsx), qui n'en montre qu'une page à la fois : un tri fait sur les seules lignes chargées ne
 * rangeait que ces lignes-là.
 */

import { attachOf } from "./documents.ts";

/** Ce par quoi le coffre se trie : les colonnes de sa liste. */
export const VAULT_SORTS = ["date", "title", "kind", "domain", "entity", "expires"] as const;
export type VaultSortKey = (typeof VAULT_SORTS)[number];
export type VaultOrder = { key: VaultSortKey; dir: "asc" | "desc" };

/** Tri lu dans une adresse ou une demande ; nul quand la clé n'est pas un tri du coffre. */
export function vaultOrder(key: string | null | undefined, dir?: string | null): VaultOrder | null {
  if (!key || !(VAULT_SORTS as readonly string[]).includes(key)) return null;
  return { key: key as VaultSortKey, dir: dir === "asc" ? "asc" : "desc" };
}

/**
 * L'ordre de la liste quand le membre n'en a choisi aucun : la pertinence pendant une recherche (nul), l'échéance
 * la plus proche sous « Échéance à venir », sinon le document le plus récent d'abord.
 */
export function defaultOrder(f: { searching: boolean; due: boolean }): VaultOrder | null {
  if (f.searching) return null;
  return f.due ? { key: "expires", dir: "asc" } : { key: "date", dir: "desc" };
}

/** Clés d'une liste de libellés, rangées par leur libellé dans la langue du membre : l'ordre d'un tri par type ou par domaine. */
export function labelOrder(labels: Readonly<Record<string, string>>, locale: string): string[] {
  return Object.keys(labels).sort((a, b) => labels[a].localeCompare(labels[b], locale, { sensitivity: "base" }));
}

/** En dessous, un mot n'est pas dans l'index du texte des documents. */
export const SEARCH_MIN = 3;

/**
 * Les mots d'une recherche, huit au plus. Les longs se cherchent dans le texte des documents ; une recherche qui
 * n'a que des mots courts (« tf », « ir 24 ») se cherche dans les titres, au début de leurs mots (`wordStarts`) —
 * elle rendait tout le coffre, comme si rien n'avait été demandé. Dès qu'un mot long est là, les courts ne comptent pas : « contrat de bail » ne demande
 * pas un « de » dans le titre.
 */
export function searchWords(q: string): { long: string[]; short: string[] } {
  const words = q
    .normalize("NFC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const long = words.filter((w) => w.length >= SEARCH_MIN).slice(0, 8);
  return { long, short: long.length ? [] : words.slice(0, 8) };
}

const plain = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Un mot cherché par « LIKE » : ses signes réservés sont écrits pour ce qu'ils sont. */
export const likeWord = (word: string): string => `%${plain(word)}%`;

/** Ce qui précède un mot dans un titre : une espace, une apostrophe, un trait, une parenthèse, le nom d'un fichier. */
const BEFORE_WORD = [" ", "\u00a0", "\u202f", "'", "’", "-", "(", "/", "_", ".", "«"];

/**
 * Un mot court se cherche au début d'un mot du titre, par ces « LIKE » : « tf » trouve « TF 2026 » et « Avis de
 * TF », pas « plateforme ». Cherché n'importe où, un mot d'une ou deux lettres ramenait la moitié du coffre.
 */
export const wordStarts = (word: string): string[] => [`${plain(word)}%`, ...BEFORE_WORD.map((before) => `%${plain(before)}${plain(word)}%`)];

/** « Sans date » parmi les années. */
export const NO_YEAR = "sans";

/** Année d'un filtre : quatre chiffres, ou « sans ». */
export const isVaultYear = (value: string): boolean => value === NO_YEAR || /^(19|20)\d\d$/.test(value);

export type VaultFilters = {
  domain?: string;
  kind?: string;
  topic?: string;
  /** « 2026 », ou `NO_YEAR` pour les documents sans date. */
  year?: string;
  /** Échéance à venir. */
  due?: boolean;
  /** Visibles par le membre seul. */
  mine?: boolean;
};

/** Les filtres qui filtrent : ce que « Tout effacer » retire. */
export const activeFilters = (f: VaultFilters): (keyof VaultFilters)[] => (["domain", "kind", "topic", "year", "due", "mine"] as const).filter((k) => !!f[k]);

/** Des documents qui ont les mêmes valeurs pour chaque filtre, et leur nombre. */
export type FacetRow = { domain: string; kind: string; topic: string | null; year: string | null; due: boolean; mine: boolean; n: number };

export type Facets = {
  /** Documents que les filtres en cours gardent. */
  total: number;
  domains: Record<string, number>;
  kinds: Record<string, number>;
  topics: Record<string, number>;
  /** Par année ; `NO_YEAR` pour les documents sans date. */
  years: Record<string, number>;
  due: number;
  mine: number;
};

const CHECKS: { [K in keyof VaultFilters]-?: (r: FacetRow, value: NonNullable<VaultFilters[K]>) => boolean } = {
  domain: (r, v) => r.domain === v,
  kind: (r, v) => r.kind === v,
  topic: (r, v) => r.topic === v,
  year: (r, v) => (r.year ?? NO_YEAR) === v,
  due: (r) => r.due,
  mine: (r) => r.mine,
};

/**
 * Le compte de chaque filtre, dans les filtres en cours : ce que la liste montrerait si on le choisissait. Chaque
 * filtre est compté sans lui-même — sous « Immobilier », les autres domaines disent encore ce qu'ils contiennent,
 * et les natures ne comptent que les documents de l'immobilier. Comptés sur tout le coffre, ils annonçaient
 * dix-neuf documents là où la liste n'en montrait aucun.
 */
export function facetCounts(rows: readonly FacetRow[], f: VaultFilters): Facets {
  const out: Facets = { total: 0, domains: {}, kinds: {}, topics: {}, years: {}, due: 0, mine: 0 };
  const keys = activeFilters(f);
  const bump = (into: Record<string, number>, key: string | null, n: number) => {
    if (key != null) into[key] = (into[key] ?? 0) + n;
  };
  for (const r of rows) {
    // Les filtres que cette ligne ne passe pas : aucun, elle est dans la liste ; un seul, elle ne compte que pour lui.
    const failed = keys.filter((k) => !(CHECKS[k] as (r: FacetRow, v: unknown) => boolean)(r, f[k]));
    if (failed.length > 1) continue;
    const only = failed[0];
    if (!only) out.total += r.n;
    if (!only || only === "domain") bump(out.domains, r.domain, r.n);
    if (!only || only === "kind") bump(out.kinds, r.kind, r.n);
    if (!only || only === "topic") bump(out.topics, r.topic, r.n);
    if (!only || only === "year") bump(out.years, r.year ?? NO_YEAR, r.n);
    if ((!only || only === "due") && r.due) out.due += r.n;
    if ((!only || only === "mine") && r.mine) out.mine += r.n;
  }
  return out;
}

/** Années proposées, la plus récente d'abord, « sans date » à la fin ; celle du filtre en fait partie même vide. */
export function yearChoices(years: Readonly<Record<string, number>>, selected?: string): { value: string; count: number }[] {
  const all = new Set(Object.keys(years).filter((y) => years[y] > 0));
  if (selected) all.add(selected);
  return [...all].sort((a, b) => (a === NO_YEAR ? 1 : b === NO_YEAR ? -1 : b.localeCompare(a))).map((value) => ({ value, count: years[value] ?? 0 }));
}

/** Choix d'un filtre dans l'ordre donné : ceux qui ont des documents, et celui du filtre en cours même vide. */
export function facetChoices(order: readonly string[], counts: Readonly<Record<string, number>>, selected?: string): { value: string; count: number }[] {
  return order.filter((value) => (counts[value] ?? 0) > 0 || value === selected).map((value) => ({ value, count: counts[value] ?? 0 }));
}

/** « 412 caractères », « 3 k caractères » : la longueur d'un texte, sans écrire « 0 k » pour un texte court. */
export function textLength(chars: number): { n: number; kilo: boolean } {
  return chars < 1000 ? { n: chars, kilo: false } : { n: Math.round(chars / 1000), kilo: true };
}

/**
 * La place d'un document ouvert dans la liste que l'écran a chargée, et ses voisins : la fiche passe de l'un à
 * l'autre sans se fermer. « suite » : le suivant est sur la page que l'écran n'a pas encore demandée. Nul quand le
 * document n'est pas dans la liste — ouvert par un lien venu d'un autre écran, ou sorti des filtres.
 */
export function neighbours(ids: readonly number[], open: number | null, hasMore: boolean): { at: number; prev: number | null; next: number | "suite" | null } | null {
  const at = open == null ? -1 : ids.indexOf(open);
  if (at < 0) return null;
  return { at, prev: at > 0 ? ids[at - 1] : null, next: at < ids.length - 1 ? ids[at + 1] : hasMore ? "suite" : null };
}

/* ---------- Sélection multiple ---------- */

/** Le plus de documents qu'une demande groupée porte : au-delà, l'écran en envoie plusieurs à la suite. */
export const BULK_MAX = 200;

/**
 * La sélection après un clic sur une ligne. Seul, le clic coche ou décoche sa ligne. Avec « Maj », il étend : tout ce
 * qui sépare la ligne du clic d'avant (`from`) est coché, bornes comprises, dans l'ordre de la liste — et rien n'est
 * décoché. Sans clic d'avant, ou s'il n'est plus dans la liste, « Maj » ne fait que cocher la ligne.
 */
export function pickRow(ids: readonly number[], picked: ReadonlySet<number>, id: number, from: number | null = null, range = false): Set<number> {
  const next = new Set(picked);
  if (!range) {
    if (!next.delete(id)) next.add(id);
    return next;
  }
  const a = from == null ? -1 : ids.indexOf(from);
  const b = ids.indexOf(id);
  if (a < 0 || b < 0) return next.add(id);
  for (const between of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(between);
  return next;
}

/**
 * Ceux de la sélection qui sont dans la liste affichée, dans son ordre : un geste ne touche que ce qu'on a sous les
 * yeux. Un document sorti de la liste — un filtre changé, une suppression faite ailleurs — ne compte plus.
 */
export function pickedIn(ids: readonly number[], picked: ReadonlySet<number>): number[] {
  return ids.filter((id) => picked.has(id));
}

/** « Tout sélectionner » : coche chaque ligne affichée, ou les décoche toutes si elles le sont déjà. */
export function pickAll(ids: readonly number[], picked: ReadonlySet<number>): Set<number> {
  return ids.length > 0 && ids.every((id) => picked.has(id)) ? new Set() : new Set(ids);
}

/** Une liste coupée en demandes de `size` au plus, dans son ordre. */
export function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += Math.max(1, size)) out.push(list.slice(i, i + Math.max(1, size)));
  return out;
}

/** Dans la feuille d'une correction groupée, le choix qui laisse un champ tel qu'il est dans chaque document. */
export const KEEP = "garder";

/** Ce que la feuille tient : pour chaque champ, `KEEP` ou le choix fait — « » : aucune nature, rien de rattaché. */
export type BulkForm = { kind: string; domain: string; topic: string; attach: string; shared: string };
export const BULK_UNTOUCHED: BulkForm = { kind: KEEP, domain: KEEP, topic: KEEP, attach: KEEP, shared: KEEP };

/** Ce qu'une correction groupée écrit dans chaque document choisi. */
export type BulkPatch = { kind?: string; domain?: string; topic?: string | null; entityType?: string | null; entityId?: string | null; private?: boolean };

/**
 * Ce qu'une correction groupée envoie : les seuls champs choisis — un champ laissé sur « Ne pas changer » n'est pas
 * envoyé, et reste ce qu'il est dans chaque document. Nul quand rien n'est choisi : il n'y a rien à enregistrer.
 * `attach` est la valeur d'un choix de rattachement (« property:… », « » pour détacher).
 */
export function bulkPatch(form: BulkForm): BulkPatch | null {
  const out: BulkPatch = {};
  if (form.kind !== KEEP) out.kind = form.kind;
  if (form.domain !== KEEP) out.domain = form.domain;
  if (form.topic !== KEEP) out.topic = form.topic || null;
  const to = attachOf(form.attach);
  // « » détache ; un choix qui n'est ni cela ni un rattachement connu n'est pas envoyé : rien n'est détaché par erreur.
  if (form.attach === "" || to) {
    out.entityType = to?.entityType ?? null;
    out.entityId = to?.entityId ?? null;
  }
  if (form.shared !== KEEP) out.private = form.shared === "prive";
  return Object.keys(out).length ? out : null;
}
