import { saveDataNames } from "./data-i18n.ts";
import { exec, one, q, withLock } from "./db.ts";
import { renamePoste } from "./postes.ts";
import { today } from "./region.ts";
import { nextCategoryCode } from "../lib/category-codes.ts";
import { STARTER_CATEGORIES, STARTER_GROUPS, STARTER_NAMES, STARTER_PRIORITY, STARTER_RULES, STARTER_RULES_BEFORE, starterKind, type StarterCategory } from "../lib/starter.ts";
import { followers, insertRank, offered, ownCode, plannedRules, renames, rulePlan, starterIdsOf, type KeyState, type Received, type Rule, type RulePlan } from "../lib/starter-update.ts";

/** Ce que le foyer a reçu des catégories ajoutées au jeu de départ (app_kv) : code du jeu → code chez lui. */
const RECEIVED_KEY = "depart:categories";

async function received(): Promise<Received> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [RECEIVED_KEY]);
  try {
    const value: unknown = row ? JSON.parse(row.value) : {};
    return value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
  } catch {
    return {};
  }
}

const saveReceived = (r: Received) => exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [RECEIVED_KEY, JSON.stringify(r)]);

/** Les catégories ajoutées au jeu de départ que le foyer a retirées lui-même de son référentiel (app_kv) : leurs codes dans le jeu. */
const REMOVED_KEY = "depart:retirees";

async function removedByHousehold(): Promise<string[]> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [REMOVED_KEY]);
  try {
    const value: unknown = row ? JSON.parse(row.value) : [];
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Les codes des catégories que le foyer a retirées de son référentiel (app_kv) : aucun n'est redonné (`nextCategoryCode`). */
const GONE_KEY = "categories:codes-retires";

export async function goneCodes(): Promise<string[]> {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [GONE_KEY]);
  try {
    const value: unknown = row ? JSON.parse(row.value) : [];
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Le foyer retire une catégorie de son référentiel (`deleteCategory`, `src/server/categories.ts`) : son code est
 * noté, il ne sera plus donné à une autre ; et si elle lui venait d'une mise à jour du jeu de départ, c'est noté
 * aussi, pour que la suivante ne la lui rende pas.
 */
export async function keepRemoved(code: string): Promise<void> {
  const gone = await goneCodes();
  if (!gone.includes(code)) await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [GONE_KEY, JSON.stringify([...gone, code])]);
  const ids = starterIdsOf(await received(), code);
  if (!ids.length) return;
  const removed = [...new Set([...(await removedByHousehold()), ...ids])];
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [REMOVED_KEY, JSON.stringify(removed)]);
}

/**
 * Installation neuve : charge le référentiel de départ (catégories, règles pour les grandes enseignes) quand la base
 * n'a encore aucune catégorie. Une base qui a déjà les siennes garde ce que le foyer en a fait ; elle reçoit ensuite
 * ce que le jeu de départ a gagné depuis son installation (`updateStarter`).
 *
 * Les noms du jeu sont enregistrés dans les cinq langues à chaque démarrage, sans rien remplacer : une catégorie
 * reçue par une mise à jour se lit aussitôt dans la langue de chaque membre.
 */
export async function seedStarter(): Promise<{ categories: number; rules: number } | null> {
  await saveDataNames(
    Object.entries(STARTER_NAMES).flatMap(([source, names]) => [
      { source, lang: "fr" as const, text: source },
      { source, lang: "en" as const, text: names.en },
      { source, lang: "de" as const, text: names.de },
      { source, lang: "it" as const, text: names.it },
      { source, lang: "es" as const, text: names.es },
    ]),
    false,
  );
  const existing = await one<{ n: number }>("SELECT COUNT(*) AS n FROM categories");
  if (existing?.n) return null;
  for (const [i, c] of STARTER_CATEGORIES.entries()) {
    const kind = starterKind(c.id);
    await exec("INSERT IGNORE INTO categories (id, name, group_name, poste, kind, sort_order, description) VALUES (?, ?, ?, ?, ?, ?, ?)", [c.id, c.name, STARTER_GROUPS[kind], c.poste, kind, i, c.description ?? null]);
  }
  await saveReceived(Object.fromEntries(STARTER_CATEGORIES.filter((c) => c.added).map((c) => [c.id, c.id])));
  let rules = 0;
  if (!(await one<{ n: number }>("SELECT COUNT(*) AS n FROM rules"))?.n)
    for (const [pattern, categoryId] of STARTER_RULES) rules += (await exec("INSERT IGNORE INTO rules (pattern, category_id, priority) VALUES (?, ?, ?)", [pattern, categoryId, STARTER_PRIORITY])).affectedRows;
  return { categories: STARTER_CATEGORIES.length, rules };
}

/* ---------- Mise à jour du référentiel d'un foyer déjà installé ---------- */

type Own = { id: string; name: string; poste: string | null; sort_order: number };

const referential = async () => ({
  own: await q<Own>("SELECT id, name, poste, sort_order FROM categories ORDER BY sort_order, id"),
  got: await received(),
  rules: await q<Rule>("SELECT pattern, category_id, priority FROM rules"),
});

/** Sans catégorie et sans ventilation : une opération ventilée par une facture a ses catégories dans ses lignes. */
const UNCLASSIFIED = "t.category_id IS NULL AND NOT EXISTS (SELECT 1 FROM transaction_splits s WHERE s.transaction_id = t.id)";

/**
 * Opérations que les règles d'une catégorie ajoutée peuvent concerner, réunies par libellé et par classement : celles
 * qu'une règle a classées et celles qui n'ont pas de catégorie. Tout le foyer, comme une règle : elle classe les
 * opérations de tous les comptes.
 */
async function ruleStates(patterns: string[]): Promise<KeyState[]> {
  if (!patterns.length) return [];
  const rows = await q<KeyState>(
    `SELECT t.label_key, t.category_id, t.category_source, COUNT(*) AS n FROM transactions t
     WHERE t.label_key <> '' AND (t.category_source = 'regle' OR (${UNCLASSIFIED})) AND (${patterns.map(() => "t.label_key LIKE CONCAT('%', ?, '%')").join(" OR ")})
     GROUP BY t.label_key, t.category_id, t.category_source`,
    patterns,
  );
  return rows.map((r) => ({ ...r, n: Number(r.n) }));
}

/** Code, chez le foyer, d'une catégorie du jeu de départ (null : il ne l'a pas). */
const codeOf = (own: Own[], got: Received) => (starterId: string) => {
  const c = STARTER_CATEGORIES.find((x) => x.id === starterId);
  return c ? ownCode(c, own, got) : null;
};

/** Motifs des règles qu'un plan écrit ou déplace. */
const patternsOf = (plan: RulePlan) => [...plan.add, ...plan.move];

/**
 * Code qu'aura la catégorie chez le foyer : celui du jeu de départ, ou la suite de son poste s'il est déjà pris —
 * ou s'il a été celui d'une catégorie que le foyer a retirée (`gone`).
 */
const codeFor = (id: string, poste: string, own: Own[], gone: string[]) => (own.some((o) => o.id === id) || gone.includes(id) ? nextCategoryCode(own, poste, starterKind(id), gone) : id);

const chunks = <T>(list: T[], size = 500) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** Opérations de même libellé passées d'un classement à la catégorie ajoutée. */
type Move = { key: string; from: string | null; to: string; n: number };

/**
 * Donne au foyer une catégorie du jeu de départ qu'il n'a pas : à son rang, avec ses règles (`rulePlan`), et les
 * opérations que ces règles classent chez elle (`followers`) — jamais un classement fait à la main. Rien si le foyer
 * l'a déjà, reçue ou créée par lui sous ce nom.
 *
 * Se reprend sans dégât après un démarrage coupé : la catégorie d'abord, puis les opérations, puis les règles — les
 * opérations se retrouvent tant que les règles d'avant sont là —, et ce que le foyer a reçu n'est noté qu'à la fin.
 */
async function addCategory(c: StarterCategory): Promise<{ name: string; moves: Move[] } | null> {
  const { own, got, rules } = await referential();
  // Posée par un démarrage coupé avant la fin : même code, même nom, même poste, et rien de noté.
  const started = got[c.id] === undefined ? own.find((o) => o.id === c.id && o.name === c.name && o.poste === c.poste) : undefined;
  const has = ownCode(c, own, got);
  if (has !== null && !started) {
    if (got[c.id] === undefined) await saveReceived({ ...got, [c.id]: has });
    return null;
  }
  const kind = starterKind(c.id);
  const code = started ? started.id : codeFor(c.id, c.poste, own, await goneCodes());
  if (!started) {
    const rank = insertRank(c, own, got);
    await exec("UPDATE categories SET sort_order = sort_order + 1 WHERE sort_order >= ?", [rank]);
    await exec("INSERT INTO categories (id, name, group_name, poste, kind, sort_order, description) VALUES (?, ?, ?, ?, ?, ?, ?)", [code, c.name, STARTER_GROUPS[kind], c.poste, kind, rank, c.description ?? null]);
  }
  const plan = rulePlan(c.id, rules, codeOf(own, got));
  const moves: Move[] = [];
  for (const s of followers(await ruleStates(patternsOf(plan)), rules, plannedRules(rules, plan, code), code)) {
    const rows =
      s.category_id === null
        ? await q<{ id: string }>(`SELECT t.id FROM transactions t WHERE t.label_key = ? AND ${UNCLASSIFIED}`, [s.label_key])
        : await q<{ id: string }>("SELECT id FROM transactions WHERE label_key = ? AND category_source = 'regle' AND category_id = ?", [s.label_key, s.category_id]);
    const ids = rows.map((r) => r.id);
    for (const part of chunks(ids)) await exec("UPDATE transactions SET category_id = ?, category_source = 'regle' WHERE id IN (?)", [code, part]);
    if (ids.length) moves.push({ key: s.label_key, from: s.category_id, to: code, n: ids.length });
  }
  for (const pattern of plan.add) await exec("INSERT IGNORE INTO rules (pattern, category_id, priority) VALUES (?, ?, ?)", [pattern, code, STARTER_PRIORITY]);
  for (const pattern of plan.move) await exec("UPDATE rules SET category_id = ? WHERE pattern = ? AND priority = ? AND category_id = ?", [code, pattern, STARTER_PRIORITY, STARTER_RULES_BEFORE[pattern]]);
  for (const [pattern, target] of plan.guard) await exec("INSERT IGNORE INTO rules (pattern, category_id, priority) VALUES (?, ?, ?)", [pattern, target, STARTER_PRIORITY]);
  await saveReceived({ ...(await received()), [c.id]: code });
  return { name: c.name, moves };
}

/**
 * Ce que la dernière mise à jour du référentiel a changé chez le foyer (app_kv), pour le lui dire : le jour, les
 * catégories ajoutées, les noms revus, le nombre d'opérations qui ont rejoint une catégorie ajoutée.
 */
export type StarterUpdate = { at: string; added: string[]; renamed: { from: string; to: string }[]; moved: number };
const UPDATE_KEY = "depart:maj";
/** Le détail des opérations déplacées, par libellé, gardé à part : de quoi revenir sur une mise à jour à la main. */
const JOURNAL_KEY = "depart:journal";

const readKv = async <T>(key: string): Promise<T | null> => {
  const row = await one<{ value: string }>("SELECT value FROM app_kv WHERE `key` = ?", [key]);
  try {
    return row ? (JSON.parse(row.value) as T) : null;
  } catch {
    return null;
  }
};
const writeKv = (key: string, value: unknown) => exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [key, JSON.stringify(value)]);

export const lastStarterUpdate = () => readKv<StarterUpdate>(UPDATE_KEY);

/**
 * Donne à un foyer déjà installé ce que le jeu de départ a gagné depuis : les noms revus, là où il porte encore le
 * nom d'avant (`renames`), puis les catégories ajoutées, avec leurs règles et les opérations qu'elles classent
 * (`addCategory`). Ce que le foyer a fait de son référentiel reste : un nom qu'il a changé, une règle qu'il a
 * reprise, un classement fait à la main, une catégorie qu'il a retirée. Rend ce qui a changé, null si rien — c'est le cas à chaque démarrage
 * qui ne suit pas une mise à jour.
 */
async function applyStarterUpdates(): Promise<StarterUpdate | null> {
  const renamed: StarterUpdate["renamed"] = [];
  for (const r of renames((await referential()).own)) {
    if (r.kind === "categorie") await exec("UPDATE categories SET name = ? WHERE id = ? AND name = ?", [r.to, r.id, r.from]);
    else await renamePoste(r.from, r.to);
    renamed.push({ from: r.from, to: r.to });
  }
  const added: string[] = [];
  const moves: Move[] = [];
  for (const c of offered(await removedByHousehold())) {
    const done = await addCategory(c);
    if (!done) continue;
    added.push(done.name);
    moves.push(...done.moves);
  }
  if (!renamed.length && !added.length) return null;
  const at = today();
  // Une mise à jour reprise le même jour (démarrage coupé) complète ce qui est déjà dit.
  const before = await readKv<StarterUpdate>(UPDATE_KEY);
  const same = before?.at === at ? before : null;
  const update: StarterUpdate = {
    at,
    added: [...new Set([...(same?.added ?? []), ...added])],
    renamed: [...(same?.renamed ?? []), ...renamed],
    moved: (same?.moved ?? 0) + moves.reduce((sum, m) => sum + m.n, 0),
  };
  await writeKv(UPDATE_KEY, update);
  const journal = same ? ((await readKv<{ at: string; moves: Move[] }>(JOURNAL_KEY))?.moves ?? []) : [];
  await writeKv(JOURNAL_KEY, { at, moves: [...journal, ...moves].slice(0, 300) });
  return update;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Au démarrage, une fois le pays du foyer connu : la mise à jour du référentiel, sous verrou — un hébergeur peut
 * lancer deux serveurs à la fois, et arrêter le premier en route : le second attend son tour et reprend.
 */
export async function updateStarter(): Promise<StarterUpdate | null> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const done = await withLock("pecule:depart", async () => ({ update: await applyStarterUpdates() }));
    if (done) return done.update;
    await pause(500);
  }
  return null;
}
