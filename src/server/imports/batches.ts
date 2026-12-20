import { createHash } from "node:crypto";
import { ActionError } from "../actions.ts";
import { aiEnabled, aiUsageModel, meterCost, usageCostUsd, usdToEur } from "../ai.ts";
import { backgroundPaused } from "../ai-cost.ts";
import { parseBankFile, fileAccounts } from "../../lib/bank-files.ts";
import { exec, one, q } from "../db.ts";
import { runReal } from "../demo-context.ts";
import { classifyDocument, documentVisible, extractText, saveDocument } from "../documents.ts";
import { indexed } from "../../lib/redact.ts";
import { MAX_TEXT } from "../pdf-text.ts";
import { createInvoiceFromFile } from "../invoices.ts";
import { logAudit, recordAlert, runAs } from "../journal.ts";
import { memberLang, runInLang } from "../lang.ts";
import { acceptFile, cleanPath, estimateUsd, isBankFile, isSafe, MAX_BATCH_FILES, MAX_FILE_SIZE, refreshOrder, type Check, type ItemStatus } from "../../lib/imports.ts";
import { t } from "../../lib/i18n.ts";
import { EXTRACTORS, extractorById, pickExtractor } from "./extractors/index.ts";
import type { BankFileData } from "./extractors/fichier-banque.ts";
import { readDocument } from "./read.ts";
import type { Ctx, Existing, Extractor, Field, Overview, RowColumn, Table } from "./registry.ts";
import { Tracker, undo, type Written } from "./track.ts";

/*
 * Import massif de documents : lots, lignes, file de lecture, relecture, validation et annulation.
 * Un fichier reçu est tout de suite rangé au coffre ; la file le reconnaît, le lit avec son extracteur et laisse
 * une proposition. Rien n'est écrit dans les écrans avant la validation, et toute validation peut être annulée.
 * Un fichier qui porte plusieurs parties (un relevé de plusieurs comptes) a une ligne par partie (`part`).
 */

const PRIVATE_DOMAINS = new Set(["retraite", "revenus"]);
/** Commun au foyer, ou à ce membre. */
const mine = (row: { owner_user_id: number | null }, userId: number) => row.owner_user_id === null || row.owner_user_id === userId;
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const json = <T>(text: string | null | undefined, fallback: T): T => {
  try {
    return text ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

type BatchRow = { id: number; user_id: number; name: string; status: string; source: string; cost_cap_eur: number; created_at: string };
type ItemRow = {
  id: number;
  batch_id: number;
  rel_path: string;
  /** Partie du fichier lue par cette ligne (un compte d'un relevé qui en porte plusieurs), null pour le fichier entier. */
  part: string | null;
  file_size: number;
  file_mime: string | null;
  file_sha256: string | null;
  status: ItemStatus;
  extractor: string | null;
  document_id: number | null;
  invoice_id: number | null;
  title: string | null;
  proposal: string | null;
  edits: string | null;
  checks: string | null;
  existing: string | null;
  confidence: string | null;
  result: string | null;
  error: string | null;
  cost_eur: number;
  attempts: number;
};
type Proposal = { data: Record<string, unknown>; doubts: string[] };
type Result = { log: Written[]; summary: string };

/* ---------- Lecture d'un lot ---------- */

async function ownBatch(userId: number, batchId: number): Promise<BatchRow> {
  const b = await one<BatchRow>("SELECT id, user_id, name, status, source, cost_cap_eur, created_at FROM import_batches WHERE id = ? AND user_id = ?", [batchId, userId]);
  if (!b) throw new ActionError(404, t("Lot introuvable"));
  return b;
}

async function ownItem(userId: number, itemId: number): Promise<ItemRow> {
  const i = await one<ItemRow>("SELECT i.* FROM import_items i JOIN import_batches b ON b.id = i.batch_id WHERE i.id = ? AND b.user_id = ?", [itemId, userId]);
  if (!i) throw new ActionError(404, t("Fichier introuvable dans ce lot"));
  return i;
}

const changesOf = (existing: string | null) => json<Existing>(existing, null)?.diffs.length ?? 0;

function itemSummary(i: ItemRow) {
  const checks = json<Check[] | null>(i.checks, null);
  const changes = changesOf(i.existing);
  return {
    id: i.id,
    path: i.rel_path,
    part: i.part,
    size: i.file_size,
    status: i.status,
    extractor: i.extractor,
    type: extractorById(i.extractor)?.label ?? null,
    title: i.title,
    documentId: i.document_id,
    invoiceId: i.invoice_id,
    confidence: i.confidence,
    checksOk: checks?.filter((c) => c.ok).length ?? 0,
    checksTotal: checks?.length ?? 0,
    changes,
    known: !!json<Existing>(i.existing, null),
    safe: isSafe({ status: i.status, checks, confidence: i.confidence, changes }),
    error: i.error,
    summary: json<Result | null>(i.result, null)?.summary ?? null,
    costEur: Number(i.cost_eur),
  };
}

export async function batchView(userId: number, batchId: number) {
  const b = await ownBatch(userId, batchId);
  const rows = await q<ItemRow>("SELECT * FROM import_items WHERE batch_id = ? ORDER BY rel_path, id", [batchId]);
  const items = rows.map(itemSummary);
  const counts: Partial<Record<ItemStatus, number>> = {};
  for (const i of items) counts[i.status] = (counts[i.status] ?? 0) + 1;
  const costEur = Math.round(items.reduce((s, i) => s + i.costEur, 0) * 10_000) / 10_000;
  return {
    id: b.id,
    name: b.name,
    status: b.status,
    source: b.source,
    createdAt: b.created_at,
    costCapEur: Number(b.cost_cap_eur),
    costEur,
    /** Plafond atteint : des fichiers attendent, la lecture reprendra quand le plafond sera relevé. */
    capped: costEur >= Number(b.cost_cap_eur) && (counts.attente ?? 0) > 0,
    /** Plafond du mois atteint (Réglages → Coût de l'IA), avec l'arrêt des lectures de fond : les fichiers attendent. */
    budgetPaused: (counts.attente ?? 0) > 0 && aiEnabled() && (await backgroundPaused()),
    ai: aiEnabled(),
    counts,
    safe: items.filter((i) => i.safe).length,
    overview: b.status === "annule" ? [] : overview(rows),
    items,
  };
}

/** Ce que les fichiers d'un même type disent ensemble (les relevés d'un compte : période couverte, relevé manquant). */
function overview(rows: ItemRow[]): Overview[] {
  return EXTRACTORS.flatMap((x) => {
    if (!x.overview) return [];
    const list = rows.flatMap((i) => {
      if (i.extractor !== x.id || !i.proposal || (i.status !== "a_relire" && i.status !== "valide")) return [];
      try {
        return [{ id: i.id, status: i.status, data: merged(i, x).data }];
      } catch {
        return [];
      }
    });
    return list.length ? x.overview(list) : [];
  });
}

/** Une ligne de la liste des imports : ce que le lot porte, et où en est sa lecture (`lineReading`, src/lib/reading.ts). */
export type BatchLine = {
  id: number;
  name: string;
  status: string;
  created_at: string;
  files: number;
  to_review: number;
  done: number;
  /** Fichiers qui ne sont pas arrivés, qui attendent leur tour, que le serveur lit à cet instant. */
  sending: number;
  waiting: number;
  reading: number;
  /** Fichiers que la lecture n'a pas pu lire, et fichiers rangés avec une remarque (non reconnus, données non tirées). */
  failed: number;
  noted: number;
  cost_eur: number;
  cost_cap_eur: number;
};

export async function listBatches(userId: number) {
  return q<BatchLine>(
    `SELECT b.id, b.name, b.status, b.created_at, b.cost_cap_eur, COUNT(i.id) AS files, COALESCE(SUM(i.status = 'a_relire'), 0) AS to_review,
       COALESCE(SUM(i.status IN ('valide', 'range')), 0) AS done, COALESCE(SUM(i.status = 'envoi'), 0) AS sending,
       COALESCE(SUM(i.status = 'attente'), 0) AS waiting, COALESCE(SUM(i.status = 'lecture'), 0) AS reading,
       COALESCE(SUM(i.status = 'erreur'), 0) AS failed, COALESCE(SUM(i.status = 'range' AND i.error IS NOT NULL), 0) AS noted, COALESCE(SUM(i.cost_eur), 0) AS cost_eur
     FROM import_batches b LEFT JOIN import_items i ON i.batch_id = b.id WHERE b.user_id = ? GROUP BY b.id ORDER BY b.id DESC LIMIT 50`,
    [userId],
  );
}

/** Le plafond du mois arrête-t-il les lectures de fond ? Ce qui attend dans un lot ne partira pas tant qu'il tient. */
export const readingPaused = async (): Promise<boolean> => aiEnabled() && (await backgroundPaused());

/* ---------- Création du lot et réception des fichiers ---------- */

export type Declared = { path: string; size: number; sha256?: string | null };

/**
 * Ouvre un lot à partir de la liste des fichiers d'un dossier (chemin, taille, empreinte calculée par l'appareil).
 * Un fichier déjà connu de Pécule n'est pas redemandé ; un fichier non pris en charge est noté pour le rapport.
 */
export async function createBatch(userId: number, input: { name: string; source: "ecran" | "cli" | "mcp"; files: Declared[]; costCapEur?: number }) {
  if (!input.files.length) throw new ActionError(400, t("Aucun fichier dans ce dossier."));
  if (input.files.length > MAX_BATCH_FILES) throw new ActionError(400, t("Un lot contient au plus {n} fichiers : dépose le dossier en plusieurs fois.", { n: MAX_BATCH_FILES }));
  const created = await exec("INSERT INTO import_batches (user_id, name, source, cost_cap_eur) VALUES (?, ?, ?, ?)", [userId, input.name.trim().slice(0, 160) || t("Dossier"), input.source, Math.min(200, Math.max(0, input.costCapEur ?? 5))]);
  const batchId = created.insertId;
  const model = aiUsageModel();
  const price = { input: usageCostUsd(model, { input_tokens: 1_000_000, output_tokens: 0 }), output: usageCostUsd(model, { input_tokens: 0, output_tokens: 1_000_000 }) };
  const seen = new Set<string>();
  let estimateUsdTotal = 0;
  for (const f of input.files) {
    const path = cleanPath(f.path);
    const verdict = acceptFile(path, f.size);
    const hash = f.sha256 && /^[0-9a-f]{64}$/.test(f.sha256) ? f.sha256 : null;
    let status: ItemStatus = "envoi";
    let error: string | null = null;
    let documentId: number | null = null;
    let invoiceId: number | null = null;
    if (!verdict.ok) {
      status = "ignore";
      error = verdict.reason;
    } else if (hash) {
      const doc = await one<{ id: number; owner_user_id: number | null }>("SELECT id, owner_user_id FROM documents WHERE file_sha256 = ?", [hash]);
      const inv = doc ? undefined : await one<{ id: number; owner_user_id: number | null }>("SELECT id, owner_user_id FROM invoices WHERE file_sha256 = ?", [hash]);
      if (doc || inv || seen.has(hash)) {
        status = "doublon";
        // Le fichier d'un autre membre, privé : « déjà connu », sans dire lequel.
        documentId = doc && mine(doc, userId) ? doc.id : null;
        invoiceId = inv && mine(inv, userId) ? inv.id : null;
      }
      seen.add(hash);
    }
    if (status === "envoi" && verdict.ok && aiEnabled()) estimateUsdTotal += estimateUsd(f.size, verdict.mime, price);
    await exec("INSERT INTO import_items (batch_id, rel_path, file_size, file_mime, file_sha256, status, error, document_id, invoice_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", [batchId, path, f.size, verdict.ok ? verdict.mime : null, hash, status, error, documentId, invoiceId]);
  }
  await logAudit("import massif : lot ouvert", batchId, { fichiers: input.files.length });
  return { ...(await batchView(userId, batchId)), estimateEur: Math.round(estimateUsdTotal * (await usdToEur()) * 100) / 100 };
}

/** Reçoit le contenu d'un fichier annoncé : il est rangé au coffre tout de suite, puis attend sa lecture. */
export async function receiveFile(userId: number, itemId: number, content: Buffer) {
  const item = await ownItem(userId, itemId);
  if (item.status !== "envoi") return itemSummary(item);
  if (!content.length || content.length > MAX_FILE_SIZE) throw new ActionError(400, t("Fichier vide ou de plus de 20 Mo"));
  const hash = sha256(content);
  if (item.file_sha256 && item.file_sha256 !== hash) throw new ActionError(400, t("Le fichier reçu n'est pas celui qui était annoncé."));
  const name = item.rel_path.split("/").pop() ?? item.rel_path;
  const known = (await one<{ id: number; owner_user_id: number | null }>("SELECT id, owner_user_id FROM documents WHERE file_sha256 = ?", [hash])) ?? null;
  const invoice = known ? null : ((await one<{ id: number; owner_user_id: number | null }>("SELECT id, owner_user_id FROM invoices WHERE file_sha256 = ?", [hash])) ?? null);
  if (known || invoice) {
    await exec("UPDATE import_items SET status = 'doublon', file_sha256 = ?, document_id = ?, invoice_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [hash, known && mine(known, userId) ? known.id : null, invoice && mine(invoice, userId) ? invoice.id : null, item.id]);
    return itemSummary(await ownItem(userId, itemId));
  }
  // Privé tant qu'il n'est pas reconnu : c'est son domaine qui dira s'il est commun au foyer.
  const doc = await saveDocument({ ownerUserId: userId, title: name.replace(/\.[a-z0-9]+$/i, ""), file: { name, mime: item.file_mime ?? "application/octet-stream", content }, source: "lot", sourceRef: `lot:${item.batch_id}:${item.id}` });
  await exec("UPDATE import_items SET status = 'attente', file_sha256 = ?, file_size = ?, document_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [hash, content.length, doc.id, item.id]);
  kick();
  return itemSummary(await ownItem(userId, itemId));
}

/**
 * Lit un document déjà au coffre avec l'extracteur de son type : une ligne de plus dans le lot « Documents du coffre »
 * du membre. Le document n'est ni reclassé ni déplacé ; annuler le lot ne le retire pas du coffre.
 */
export async function readVaultDocument(userId: number, documentId: number) {
  const doc = await one<{ id: number; title: string; kind: string; domain: string; file_name: string | null; file_mime: string | null; file_size: number | null; file_sha256: string | null }>(
    `SELECT d.id, d.title, d.kind, d.domain, d.file_name, d.file_mime, d.file_size, d.file_sha256 FROM documents d WHERE d.id = ? AND ${documentVisible(userId)}`,
    [documentId],
  );
  if (!doc) throw new ActionError(404, t("Document introuvable"));
  if (!doc.file_mime) throw new ActionError(400, t("Ce document n'a pas de fichier à lire."));
  if (!aiEnabled()) throw new ActionError(400, t("L'IA n'est pas réglée : Réglages → Intelligence artificielle."));
  if (!pickExtractor(doc)) throw new ActionError(400, t("Pécule ne sait pas encore tirer de données de ce type de document."));
  const open = await one<{ id: number }>("SELECT id FROM import_batches WHERE user_id = ? AND source = 'coffre' AND status = 'ouvert' ORDER BY id DESC LIMIT 1", [userId]);
  const batchId = open?.id ?? (await exec("INSERT INTO import_batches (user_id, name, source) VALUES (?, ?, 'coffre')", [userId, t("Documents du coffre")])).insertId;
  const known = await one<{ id: number; status: ItemStatus }>("SELECT id, status FROM import_items WHERE batch_id = ? AND document_id = ? AND part IS NULL ORDER BY id DESC LIMIT 1", [batchId, doc.id]);
  if (known && ["attente", "lecture", "a_relire", "valide"].includes(known.status)) return { batchId, itemId: known.id };
  const item = await exec("INSERT INTO import_items (batch_id, rel_path, file_size, file_mime, file_sha256, status, document_id, title) VALUES (?, ?, ?, ?, ?, 'attente', ?, ?)", [batchId, (doc.file_name ?? doc.title).slice(0, 500), doc.file_size ?? 0, doc.file_mime, doc.file_sha256, doc.id, doc.title]);
  kick();
  return { batchId, itemId: item.insertId };
}

/* ---------- File de lecture ---------- */

const CONCURRENCY = 2;
let running = 0;

/** Réveille la file : au plus deux lectures à la fois, dans l'ordre d'arrivée. */
export function kick() {
  while (running < CONCURRENCY) {
    running++;
    void next()
      .catch((e) => console.error("[import]", e))
      .finally(() => {
        running--;
      });
  }
}

/** Au démarrage : une lecture interrompue par un arrêt du serveur reprend. */
export async function resumeImports() {
  await exec("UPDATE import_items SET status = 'attente' WHERE status = 'lecture'");
  kick();
}

async function next(): Promise<void> {
  for (;;) {
    // Plafond du mois atteint, et le foyer a choisi d'arrêter là les lectures de fond : la file attend
    // (elle repart quand le plafond est relevé, au mois suivant, ou au prochain dépôt).
    if (aiEnabled() && (await backgroundPaused())) return;
    // Un lot qui a atteint son plafond de dépense attend ; les autres avancent.
    const item = await runReal(() =>
      one<ItemRow & { user_id: number }>(
        `SELECT i.*, b.user_id FROM import_items i JOIN import_batches b ON b.id = i.batch_id
         WHERE i.status = 'attente' AND b.status = 'ouvert'
           AND (SELECT COALESCE(SUM(x.cost_eur), 0) FROM import_items x WHERE x.batch_id = b.id) < b.cost_cap_eur
         ORDER BY i.id LIMIT 1`,
      ),
    );
    if (!item) return;
    const taken = await runReal(() => exec("UPDATE import_items SET status = 'lecture', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'attente'", [item.id]));
    if (!taken.affectedRows) continue;
    const lang = await runReal(() => memberLang(item.user_id));
    await runReal(() => runAs({ userId: item.user_id, via: "systeme" }, () => runInLang(lang, () => readItem(item, item.user_id))));
  }
}

/** Fournisseur saturé ou erreur passagère : par son code, ou par son type quand elle arrive au milieu d'une réponse en flux (sans code). */
const transient = (e: unknown) => {
  const err = e as { status?: number; error?: { type?: string; error?: { type?: string } } } | null;
  const type = err?.error?.error?.type ?? err?.error?.type;
  return [429, 500, 503, 529].includes(err?.status ?? 0) || type === "overloaded_error" || type === "rate_limit_error" || type === "api_error";
};

async function readItem(item: ItemRow, userId: number) {
  const { value, error, eur } = await meterCost(() => process(item, userId));
  await exec("UPDATE import_items SET cost_eur = cost_eur + ? WHERE id = ?", [eur, item.id]);
  if (!error) return void value;
  if (transient(error) && item.attempts < 3) {
    // Fournisseur d'IA saturé : le fichier retourne dans la file après une pause.
    await new Promise((r) => setTimeout(r, 4000 * (item.attempts + 1)));
    await exec("UPDATE import_items SET status = 'attente', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'lecture'", [item.id]);
    return;
  }
  console.error("[import] lecture impossible", item.rel_path, error);
  const message = error instanceof ActionError ? error.message : t("Lecture impossible : {raison}", { raison: error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200) });
  await exec("UPDATE import_items SET status = 'erreur', error = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [message, item.id]);
}

const settle = (id: number, status: ItemStatus, cols: Partial<Record<"extractor" | "title" | "proposal" | "edits" | "checks" | "existing" | "confidence" | "error" | "invoice_id" | "document_id", string | number | null>> = {}) => {
  const names = Object.keys(cols);
  return exec(`UPDATE import_items SET status = ?, ${names.map((c) => `${c} = ?, `).join("")}updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, ...Object.values(cols), id]);
};

/** Reconnaît le fichier, le range, et prépare la proposition de son extracteur. */
async function process(item: ItemRow, userId: number) {
  const doc = item.document_id ? await one<{ id: number; title: string; file_mime: string | null; kind: string; domain: string; source_ref: string | null; content_text: string | null }>("SELECT id, title, file_mime, kind, domain, source_ref, content_text FROM documents WHERE id = ?", [item.document_id]) : null;
  const file = doc ? await one<{ content: Buffer }>("SELECT content FROM document_files WHERE document_id = ?", [doc.id]) : null;
  if (!doc || !file) throw new ActionError(404, t("Le fichier n'est plus au coffre."));
  const mime = item.file_mime ?? doc.file_mime ?? "application/octet-stream";
  const name = item.rel_path.split("/").pop() ?? item.rel_path;
  const ctx: Ctx = { userId, documentId: doc.id, relPath: item.rel_path, part: item.part };

  // Document qui était déjà au coffre (lecture demandée depuis sa fiche), ou autre partie d'un fichier du lot déjà
  // rangé (le deuxième compte d'un relevé) : son rangement n'est pas refait, seul son extracteur le lit.
  if (doc.source_ref !== `lot:${item.batch_id}:${item.id}`) {
    const x = pickExtractor(doc);
    if (!x || !aiEnabled()) return settle(item.id, "range", { title: doc.title });
    const { text, pages } = await extractText(file.content, mime);
    const reading = await readDocument(x, { content: file.content, mime, text: text.trim() ? text : (doc.content_text ?? ""), pages, title: doc.title }, ctx);
    if (!reading) return settle(item.id, "range", { title: doc.title, error: t("Les données de ce document n'ont pas pu être lues.") });
    if (x.rejected?.(reading.data)) return settle(item.id, "range", { title: doc.title, error: reading.doubts.join(" ").slice(0, 500) || null });
    await openParts(item, x, reading.data);
    return propose(item, x, { data: reading.data, doubts: reading.doubts }, reading.confidence, ctx);
  }

  // 1. Export de la banque : parseur exact, jamais l'IA.
  if (isBankFile(mime)) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(file.content);
    } catch {
      text = new TextDecoder("windows-1252").decode(file.content);
    }
    const parsed = parseBankFile(text);
    if (parsed.rows.length) {
      const days = parsed.rows.map((r) => r.date).sort();
      const data: BankFileData = { account_id: null, name: name.replace(/\.[a-z0-9]+$/i, ""), kind: "courant", owner: "joint", file_account: null, format: parsed.format, rows: parsed.rows.length, skipped: parsed.skipped, from: days[0] ?? null, to: days.at(-1) ?? null, accounts: fileAccounts(parsed), sample: parsed.rows.slice(0, 8).map((r) => ({ date: r.date, label: r.label, amount: r.amount })) };
      await exec("UPDATE documents SET kind = 'export', domain = 'banque', owner_user_id = NULL WHERE id = ?", [doc.id]);
      return propose(item, extractorById("fichier_banque")!, { data, doubts: [] }, "haute", ctx);
    }
  }

  // 2. Sans IA : le fichier reste rangé au coffre, à classer à la main.
  if (!aiEnabled()) return settle(item.id, "range", { title: doc.title });

  // 3. Reconnaissance : type, domaine, titre, résumé (le chemin dans le dossier sert d'indice).
  const { text, pages } = await extractText(file.content, mime);
  const c = await classifyDocument(file.content, mime, text, pages, item.rel_path, userId);
  if (!c) return settle(item.id, "range", { title: doc.title, error: t("Document non reconnu : rangé au coffre tel quel.") });
  if (c.is_invoice) {
    // Une facture d'achat rejoint les factures (articles, rapprochement) et quitte le coffre.
    const inv = await createInvoiceFromFile({ name, mime, content: file.content }, { accountsSql: "accounts", source: "lot" });
    await exec("DELETE FROM documents WHERE id = ?", [doc.id]);
    const title = (await one<{ title: string }>("SELECT title FROM invoices WHERE id = ?", [inv.id]))?.title ?? c.title;
    return settle(item.id, "range", { title, invoice_id: inv.id, document_id: null, extractor: "facture" });
  }
  const x = pickExtractor(c);
  // Ce que le coffre garde est masqué, comme pour un fichier déposé seul (`indexed`) : la lecture qui suit, elle, se
  // fait sur le fichier et sur son texte tel qu'il vient d'être extrait.
  const kept = indexed({ summary: c.summary, facts: c.facts, text: text.trim() ? text : c.transcription }, MAX_TEXT);
  await exec(
    "UPDATE documents SET title = ?, kind = ?, domain = ?, topic = ?, doc_date = ?, expires_at = ?, summary = ?, facts = ?, content_text = COALESCE(content_text, ?), owner_user_id = ? WHERE id = ?",
    [c.title.slice(0, 255), c.kind, c.domain, c.topic, c.doc_date, c.expires_at, kept.summary, kept.facts, kept.text, PRIVATE_DOMAINS.has(c.domain) || x?.private ? userId : null, doc.id],
  );
  if (!x) return settle(item.id, "range", { title: c.title });

  // 4. Lecture complète par l'extracteur du type reconnu.
  const reading = await readDocument(x, { content: file.content, mime, text, pages, title: c.title }, ctx);
  if (!reading) return settle(item.id, "range", { title: c.title, error: t("Le document a été rangé, mais ses données n'ont pas pu être lues.") });
  // Reconnu d'après son début, mais sa lecture complète dit autre chose : il reste rangé, avec ce qu'en dit la lecture.
  if (x.rejected?.(reading.data)) return settle(item.id, "range", { title: c.title, error: reading.doubts.join(" ").slice(0, 500) || null });
  await openParts(item, x, reading.data);
  return propose(item, x, { data: reading.data, doubts: reading.doubts }, reading.confidence, ctx);
}

/**
 * Le fichier porte d'autres parties que celle qui vient d'être lue (les autres comptes d'un relevé) : une ligne de
 * plus par partie, lue à son tour par le même extracteur. Seule la ligne du fichier entier en ouvre, une fois.
 */
async function openParts(item: ItemRow, x: Extractor, data: Record<string, unknown>) {
  if (item.part || !x.parts || !item.document_id) return;
  const known = new Set((await q<{ part: string }>("SELECT part FROM import_items WHERE batch_id = ? AND document_id = ? AND part IS NOT NULL", [item.batch_id, item.document_id])).map((r) => r.part));
  for (const part of x.parts(data)) {
    if (known.has(part)) continue;
    await exec("INSERT INTO import_items (batch_id, rel_path, part, file_size, file_mime, file_sha256, status, document_id) VALUES (?, ?, ?, ?, ?, ?, 'attente', ?)", [item.batch_id, item.rel_path, part, item.file_size, item.file_mime, item.file_sha256, item.document_id]);
  }
}

async function propose(item: ItemRow, x: Extractor, proposal: Proposal, confidence: string, ctx: Ctx) {
  const existing = await x.existing(proposal.data, ctx);
  return settle(item.id, "a_relire", { extractor: x.id, title: x.title(proposal.data).slice(0, 255), proposal: JSON.stringify(proposal), edits: null, checks: JSON.stringify(x.checks(proposal.data)), existing: existing ? JSON.stringify(existing) : null, confidence, error: null });
}

/* ---------- Relecture ---------- */

function merged(item: ItemRow, x: Extractor): { data: Record<string, unknown>; doubts: string[] } {
  const p = json<Proposal | null>(item.proposal, null);
  if (!p) throw new ActionError(400, t("Ce fichier n'a pas de proposition à relire."));
  const data = x.parse.safeParse({ ...p.data, ...json<Record<string, unknown>>(item.edits, {}) });
  if (!data.success) throw new ActionError(400, t("Une valeur corrigée n'est pas valide."));
  return { data: data.data, doubts: p.doubts };
}

/**
 * Ce que Pécule contient déjà, relu pour un fichier à relire et gardé s'il a changé : un fichier validé depuis sa
 * lecture a pu le changer. Deux estimations de retraite du même jour, lues ensemble : la première validée, la seconde
 * ne montrait aucun écart avec elle et la remplaçait (relevé le 12/12/2026).
 */
async function freshExisting(userId: number, item: ItemRow, x: Extractor): Promise<Existing | null> {
  const existing = await x.existing(merged(item, x).data, ctxOf(userId, item));
  const fresh = existing ? JSON.stringify(existing) : null;
  const kept = json<Existing>(item.existing, null);
  if (fresh !== (kept ? JSON.stringify(kept) : null)) await exec("UPDATE import_items SET existing = ? WHERE id = ? AND status = 'a_relire'", [fresh, item.id]);
  return existing;
}

export async function itemView(userId: number, itemId: number) {
  let item = await ownItem(userId, itemId);
  const x = extractorById(item.extractor);
  // À l'ouverture d'un fichier à relire, l'écran montre ce que Pécule contient à cet instant, pas à celui de la lecture.
  if (x && item.proposal && item.status === "a_relire") {
    await freshExisting(userId, item, x);
    item = await ownItem(userId, itemId);
  }
  const base = { ...itemSummary(item), doubts: [] as string[], fields: [] as Field[], edited: [] as string[], table: null as Table | null, rows: null as RowsView | null, checks: json<Check[]>(item.checks, []), existing: json<Existing>(item.existing, null) };
  if (!x || !item.proposal) return base;
  const { data, doubts } = merged(item, x);
  const ctx = ctxOf(userId, item);
  const rows: RowsView | null = x.rows
    ? { key: x.rows.key, columns: x.rows.columns, lines: rowsOf(data, x.rows.key), currency: x.rows.currency?.(data) ?? null, opening: x.rows.opening?.(data) ?? null, marks: item.status === "a_relire" ? (x.rows.marks?.(data) ?? []) : [] }
    : null;
  return { ...base, doubts, fields: await x.fields(data, ctx), edited: Object.keys(json<Record<string, unknown>>(item.edits, {})), table: x.table?.(data) ?? null, rows };
}

/** Lignes d'un document montrées en entier à la relecture (les opérations d'un relevé), corrigeables une à une. */
export type RowsView = { key: string; columns: RowColumn[]; lines: Record<string, string | number | null>[]; currency: string | null; opening: number | null; marks: { index: number; note: string }[] };
/** Correction d'une ligne : la changer, la retirer, ou en ajouter une (avant la ligne `index`, à la fin sinon). */
export type RowEdit = { op: "set"; index: number; values: Record<string, unknown> } | { op: "remove"; index: number } | { op: "add"; index?: number; values: Record<string, unknown> };

const ctxOf = (userId: number, item: ItemRow): Ctx => ({ userId, documentId: item.document_id, relPath: item.rel_path, part: item.part });
const rowsOf = (data: Record<string, unknown>, key: string) => (Array.isArray(data[key]) ? (data[key] as Record<string, string | number | null>[]) : []);
const MAX_ROWS = 5000;

function rowValue(c: RowColumn, raw: unknown): string | number {
  if (c.type === "montant") {
    const n = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n)) throw new ActionError(400, t("« {champ} » : nombre attendu.", { champ: t(c.label) }));
    return Math.round(n * 100) / 100;
  }
  const text = String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, 500);
  if (c.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new ActionError(400, t("« {champ} » : date attendue.", { champ: t(c.label) }));
  if (!text) throw new ActionError(400, t("« {champ} » : à renseigner.", { champ: t(c.label) }));
  return text;
}

/** La liste après les corrections demandées, appliquées dans l'ordre. */
function editRows(x: Extractor, list: Record<string, string | number | null>[], changes: RowEdit[]) {
  const out = [...list];
  const inside = (i: number) => {
    if (!Number.isInteger(i) || i < 0 || i >= out.length) throw new ActionError(400, t("Cette ligne n'existe plus : rouvre le fichier."));
    return i;
  };
  for (const c of changes) {
    if (c.op === "remove") out.splice(inside(c.index), 1);
    else if (c.op === "set") {
      const i = inside(c.index);
      out[i] = { ...out[i], ...Object.fromEntries(x.rows!.columns.filter((col) => col.key in c.values).map((col) => [col.key, rowValue(col, c.values[col.key])])) };
    } else {
      if (out.length >= MAX_ROWS) throw new ActionError(400, t("Trop de lignes dans ce fichier."));
      const row = Object.fromEntries(x.rows!.columns.map((col) => [col.key, rowValue(col, c.values[col.key])]));
      out.splice(c.index === undefined ? out.length : Math.min(Math.max(0, c.index), out.length), 0, row);
    }
  }
  return out;
}

/**
 * Corrections de relecture : gardées à part de la lecture d'origine, puis contrôles et écarts recalculés. `rows` :
 * corrections des lignes d'une liste (les opérations d'un relevé). Un choix que l'extracteur partage (le compte d'un
 * relevé) est reporté aux autres fichiers du lot qui parlent du même objet.
 */
export async function editItem(userId: number, itemId: number, edits: Record<string, unknown>, rows: RowEdit[] = []) {
  const item = await ownItem(userId, itemId);
  const x = extractorById(item.extractor);
  if (item.status !== "a_relire" || !x) throw new ActionError(400, t("Ce fichier n'est pas en relecture."));
  const ctx = ctxOf(userId, item);
  const before = merged(item, x);
  const fields = await x.fields(before.data, ctx);
  const next = { ...json<Record<string, unknown>>(item.edits, {}) };
  const changes: Changes = {};
  for (const [key, raw] of Object.entries(edits)) {
    const f = fields.find((x) => x.key === key);
    if (!f) continue;
    next[key] = coerce(f, raw);
    changes[key] = { from: (before.data[key] as string | number | null | undefined) ?? null, to: next[key] as string | number | null };
  }
  if (rows.length) {
    if (!x.rows) throw new ActionError(400, t("Ce fichier n'a pas de lignes à corriger."));
    next[x.rows.key] = editRows(x, rowsOf(before.data, x.rows.key), rows);
  }
  const data = x.parse.safeParse({ ...json<Proposal>(item.proposal, { data: {}, doubts: [] }).data, ...next });
  if (!data.success) throw new ActionError(400, t("Une valeur corrigée n'est pas valide."));
  await saveEdits(item, x, next, data.data, ctx);
  await spread(userId, item, x, data.data, changes);
  return itemView(userId, itemId);
}

async function saveEdits(item: ItemRow, x: Extractor, edits: Record<string, unknown>, data: Record<string, unknown>, ctx: Ctx) {
  const existing = await x.existing(data, ctx);
  await exec("UPDATE import_items SET edits = ?, checks = ?, existing = ?, title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [JSON.stringify(edits), JSON.stringify(x.checks(data)), existing ? JSON.stringify(existing) : null, x.title(data).slice(0, 255), item.id]);
}

type Changes = Record<string, { from: string | number | null; to: string | number | null }>;

/**
 * Reporte un choix aux autres fichiers à relire du lot qui parlent du même objet (`shared` : les relevés d'un même
 * compte). Un fichier ne le reçoit que s'il n'avait rien, ou la valeur que ce choix remplace : ce qui a été choisi
 * exprès pour lui reste.
 */
async function spread(userId: number, item: ItemRow, x: Extractor, data: Record<string, unknown>, changes: Changes) {
  const keys = Object.keys(changes).filter((k) => x.shared?.keys.includes(k) && changes[k].from !== changes[k].to);
  if (!x.shared || !keys.length) return;
  const others = await q<ItemRow>("SELECT * FROM import_items WHERE batch_id = ? AND id <> ? AND status = 'a_relire' AND extractor = ?", [item.batch_id, item.id, x.id]);
  for (const other of others) {
    let theirs: Record<string, unknown>;
    try {
      theirs = merged(other, x).data;
    } catch {
      continue;
    }
    if (!x.shared.same(data, theirs)) continue;
    const next = { ...json<Record<string, unknown>>(other.edits, {}) };
    let touched = false;
    for (const k of keys) {
      const current = (theirs[k] as string | number | null | undefined) ?? null;
      if (current === changes[k].to || (current !== null && current !== changes[k].from)) continue;
      next[k] = changes[k].to;
      touched = true;
    }
    if (!touched) continue;
    const parsed = x.parse.safeParse({ ...json<Proposal>(other.proposal, { data: {}, doubts: [] }).data, ...next });
    if (parsed.success) await saveEdits(other, x, next, parsed.data, ctxOf(userId, other));
  }
}

function coerce(f: Field, raw: unknown): string | number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (f.type === "montant" || f.type === "nombre" || f.type === "pourcent" || f.type === "annee") {
    const n = typeof raw === "number" ? raw : Number(String(raw).replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n)) throw new ActionError(400, t("« {champ} » : nombre attendu.", { champ: t(f.label) }));
    return f.type === "annee" ? Math.round(n) : n;
  }
  const text = String(raw).trim().slice(0, 500);
  if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new ActionError(400, t("« {champ} » : date attendue.", { champ: t(f.label) }));
  if (f.type === "mois" && !/^\d{4}-\d{2}$/.test(text)) throw new ActionError(400, t("« {champ} » : mois attendu.", { champ: t(f.label) }));
  if (f.type === "choix" && !f.options?.some((o) => o.value === text)) throw new ActionError(400, t("« {champ} » : choix inconnu.", { champ: t(f.label) }));
  return text;
}

/* ---------- Validation, annulation ---------- */

/** Écrit la proposition (corrections comprises) dans les écrans. En cas d'échec, tout ce qui a été écrit est défait. */
async function writeItem(userId: number, itemId: number): Promise<ItemRow> {
  const item = await ownItem(userId, itemId);
  const x = extractorById(item.extractor);
  if (item.status !== "a_relire" || !x) throw new ActionError(400, t("Ce fichier n'est pas en relecture."));
  const { data } = merged(item, x);
  const taken = await exec("UPDATE import_items SET status = 'lecture' WHERE id = ? AND status = 'a_relire'", [item.id]);
  if (!taken.affectedRows) throw new ActionError(409, t("Ce fichier est déjà en cours de validation."));
  const track = new Tracker();
  try {
    const applied = await x.apply(data, ctxOf(userId, item), track);
    const summary = typeof applied === "string" ? applied : applied.summary;
    await exec("UPDATE import_items SET status = 'valide', result = ?, error = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [JSON.stringify({ log: track.log, summary } satisfies Result), item.id]);
    await logAudit("import massif : fichier validé", item.id, { type: x.id, fichier: item.rel_path, ...(item.part ? { partie: item.part } : {}) });
    // Ce que la validation a fixé (le compte créé pour ce relevé) vaut pour les autres fichiers du même objet.
    if (typeof applied !== "string" && applied.share) await spread(userId, item, x, data, applied.share).catch((e) => console.error("[import] report aux fichiers du même objet", e));
  } catch (e) {
    await undo(track.log).catch((err) => recordAlert("import", `Annulation incomplète après un échec de validation (fichier ${item.id})`, err));
    await exec("UPDATE import_items SET status = 'a_relire' WHERE id = ?", [item.id]);
    throw e;
  }
  return item;
}

/** Le temps laissé à la relecture de l'existant des autres fichiers d'un lot, après une validation ou son annulation. */
const REFRESH_BUDGET_MS = 2000;

/**
 * Une validation — ou son annulation — change ce que Pécule contient : l'existant des autres fichiers à relire du lot
 * est relu aussitôt, pour que la liste dise « sûr » ou « à relire » d'après ce qui est là maintenant, sans attendre
 * qu'on ouvre chaque fichier. Deux estimations de retraite du même jour, lues ensemble : la première validée, la
 * seconde gardait dans la liste sa pastille « sûr » jusqu'à son ouverture (relevé le 12/12/2026). Ceux du même type
 * d'abord (`refreshOrder`), et pas plus de deux secondes : au-delà — un lot de centaines de relevés —, les fichiers
 * restants gardent leur pastille jusqu'à leur ouverture ou « Valider ce qui est sûr », qui relisent toujours. La
 * liste n'est qu'un affichage : rien ne s'écrit sur la foi de cette pastille.
 */
async function refreshOthers(userId: number, batchId: number, from: { id: number | null; extractor: string | null }) {
  const rows = await q<ItemRow>("SELECT * FROM import_items WHERE batch_id = ? AND status = 'a_relire' AND proposal IS NOT NULL ORDER BY rel_path, id", [batchId]);
  const until = Date.now() + REFRESH_BUDGET_MS;
  for (const other of refreshOrder(rows.filter((r) => r.id !== from.id), from.extractor)) {
    if (Date.now() > until) break;
    const x = extractorById(other.extractor);
    // Une proposition qui ne se relit plus n'empêche pas de relire les autres : son ouverture dira ce qui ne va pas.
    if (x) await freshExisting(userId, other, x).catch(() => undefined);
  }
}
const refreshFailed = (e: unknown) => console.error("[import] relecture de l'existant des autres fichiers du lot", e);

/** Valide un fichier relu : sa proposition est écrite, et la liste du lot suit ce que cela change pour les autres. */
export async function validateItem(userId: number, itemId: number) {
  const item = await writeItem(userId, itemId);
  await refreshOthers(userId, item.batch_id, item).catch(refreshFailed);
  return itemSummary(await ownItem(userId, itemId));
}

/** Valide d'un coup tout ce qui est sûr : contrôles passés, lecture sans doute, rien de changé à l'existant. */
export async function validateSafe(userId: number, batchId: number) {
  await ownBatch(userId, batchId);
  const items = await q<ItemRow>("SELECT * FROM import_items WHERE batch_id = ? AND status = 'a_relire' ORDER BY rel_path, id", [batchId]);
  let done = 0;
  const failed: { id: number; error: string }[] = [];
  for (const row of items) {
    // Relu juste avant d'écrire : un fichier validé avant lui a pu changer ce que Pécule contient.
    const item = await ownItem(userId, row.id);
    const x = extractorById(item.extractor);
    if (!x || item.status !== "a_relire") continue;
    const { data } = merged(item, x);
    // Gardé s'il a changé : le fichier qui n'est plus sûr cesse de l'être dans la liste aussi.
    const existing = await freshExisting(userId, item, x);
    if (!isSafe({ status: item.status, checks: x.checks(data), confidence: item.confidence, changes: existing?.diffs.length ?? 0 })) continue;
    try {
      await writeItem(userId, item.id);
      done++;
    } catch (e) {
      failed.push({ id: item.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  // Un fichier regardé tôt dans la boucle l'a été avant les validations qui l'ont suivi : la liste est relue une fois.
  if (done) await refreshOthers(userId, batchId, { id: null, extractor: null }).catch(refreshFailed);
  return { validated: done, failed };
}

/** Défait la validation d'un fichier : ce qu'elle a créé est supprimé, ce qu'elle a modifié retrouve sa valeur. */
export async function revertItem(userId: number, itemId: number) {
  const item = await ownItem(userId, itemId);
  if (item.status !== "valide") throw new ActionError(400, t("Ce fichier n'a pas été validé."));
  await undo(json<Result>(item.result, { log: [], summary: "" }).log);
  await exec("UPDATE import_items SET status = 'a_relire', result = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [item.id]);
  await logAudit("import massif : validation annulée", item.id, { fichier: item.rel_path });
  // Ce qui est défait change l'existant de ce fichier comme celui des autres : tous sont relus.
  await refreshOthers(userId, item.batch_id, { id: null, extractor: item.extractor }).catch(refreshFailed);
  return itemSummary(await ownItem(userId, itemId));
}

export async function discardItem(userId: number, itemId: number) {
  const item = await ownItem(userId, itemId);
  if (!["a_relire", "erreur", "range"].includes(item.status)) throw new ActionError(400, t("Ce fichier ne peut pas être écarté dans son état actuel."));
  await exec("UPDATE import_items SET status = 'ecarte', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [item.id]);
  return itemSummary(await ownItem(userId, itemId));
}

/** Relance la lecture d'un fichier (erreur passagère, document mal reconnu) : la proposition précédente est oubliée. */
export async function retryItem(userId: number, itemId: number) {
  const item = await ownItem(userId, itemId);
  if (!["a_relire", "erreur", "range", "ecarte"].includes(item.status) || !item.document_id) throw new ActionError(400, t("Ce fichier ne peut pas être relu."));
  await exec("UPDATE import_items SET status = 'attente', attempts = 0, proposal = NULL, edits = NULL, checks = NULL, existing = NULL, confidence = NULL, error = NULL, extractor = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [item.id]);
  kick();
  return itemSummary(await ownItem(userId, itemId));
}

export async function setCostCap(userId: number, batchId: number, costCapEur: number) {
  await ownBatch(userId, batchId);
  await exec("UPDATE import_batches SET cost_cap_eur = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [Math.min(200, Math.max(0, costCapEur)), batchId]);
  kick();
  return batchView(userId, batchId);
}

/**
 * Annule un lot en entier : chaque validation est défaite, puis les documents et factures que le lot a apportés
 * sont retirés. Les fichiers que Pécule connaissait avant le lot ne sont pas touchés.
 */
export async function cancelBatch(userId: number, batchId: number) {
  const b = await ownBatch(userId, batchId);
  if (b.status === "annule") return batchView(userId, batchId);
  await exec("UPDATE import_batches SET status = 'annule', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [batchId]);
  const items = await q<ItemRow>("SELECT * FROM import_items WHERE batch_id = ? ORDER BY id DESC", [batchId]);
  for (const item of items) {
    if (item.status === "valide") await undo(json<Result>(item.result, { log: [], summary: "" }).log).catch((e) => recordAlert("import", `Annulation incomplète du fichier ${item.id}`, e));
    if (item.status === "doublon" || item.status === "ignore") continue;
    if (item.document_id) await exec("DELETE FROM documents WHERE id = ? AND source_ref = ?", [item.document_id, `lot:${batchId}:${item.id}`]);
    if (item.invoice_id) await exec("DELETE FROM invoices WHERE id = ? AND source = 'lot'", [item.invoice_id]);
    await exec("UPDATE import_items SET status = 'ecarte', result = NULL, document_id = NULL, invoice_id = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [item.id]);
  }
  await logAudit("import massif : lot annulé", batchId, { fichiers: items.length });
  return batchView(userId, batchId);
}

/** Rapport des fichiers qui n'ont rien apporté : non pris en charge, déjà connus, en erreur, écartés. */
export async function batchReport(userId: number, batchId: number): Promise<string> {
  const b = await ownBatch(userId, batchId);
  const items = await q<ItemRow>("SELECT * FROM import_items WHERE batch_id = ? AND status IN ('ignore', 'doublon', 'erreur', 'ecarte') ORDER BY status, rel_path", [batchId]);
  const reason = (i: ItemRow) => (i.status === "doublon" ? t("déjà dans Pécule") : i.status === "ecarte" ? t("écarté à la relecture") : i.error ? t(i.error) : t("non importé"));
  return [t("Lot « {nom} » — fichiers non importés : {n}", { nom: b.name, n: items.length }), "", ...items.map((i) => `${i.rel_path}\t${reason(i)}`)].join("\n");
}
