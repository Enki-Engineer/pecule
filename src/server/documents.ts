import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { exec, one, q } from "./db.ts";
import { householdSummary } from "./household.ts";
import { aiClient, aiEnabled, aiModel, recordUsage } from "./ai.ts";
import { aiPaused } from "./ai-cost.ts";
import { ActionError } from "./actions.ts";
import { indexed, redactOrNull, remasked } from "../lib/redact.ts";
import { TOPICS, guessTopic, isTopic } from "../lib/contracts.ts";
import { locale, t } from "../lib/i18n.ts";
import { DOMAIN_LABELS, ENTITY_LABELS, KIND_LABELS, attachedTo, isAttachType, type AttachType } from "../lib/documents.ts";
import { NO_YEAR, defaultOrder, facetCounts, labelOrder, likeWord, searchWords, wordStarts, type BulkPatch, type Facets, type VaultFilters, type VaultOrder } from "../lib/vault.ts";
import { today } from "./region.ts";
import { MAX_TEXT, PDF_TIMEOUT_MS, pdfTextIsolated, queued } from "./pdf-text.ts";

/*
 * Coffre de documents : enregistrement idempotent (empreinte du fichier ou clé d'import), texte
 * extrait pour la recherche (PDF lus localement, photos et scans lus par Claude), type, domaine,
 * date, échéance et résumé reconnus par Claude. Le texte indexé est masqué (IBAN, n° SS…) ; le
 * fichier d'origine reste intact. Le résumé, les faits et le texte ne s'écrivent que mis en forme par `indexed`
 * (src/lib/redact.ts), ici comme dans l'import massif.
 */

export const MAX_DOC_SIZE = 20 * 1024 * 1024;
export const DOC_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "text/plain",
  "text/markdown",
  "text/csv",
]);
export const KINDS = [
  "avis_impot",
  "taxe_fonciere",
  "contrat",
  "bail",
  "acte",
  "pret",
  "assurance",
  "releve",
  "diagnostic",
  "fiscal",
  "statuts",
  "devis",
  "facture",
  "prospectus",
  "bulletin",
  "export",
  "fiche",
  "note",
  "autre",
] as const;
export const DOMAINS = ["banque", "immobilier", "patrimoine", "crypto", "impots", "retraite", "revenus", "budget", "autre"] as const;
export { TOPICS };
/** Domaines privés par défaut (visibles du seul déposant). */
const PRIVATE_DOMAINS = new Set(["retraite", "revenus"]);

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Documents visibles par un membre : communs ou à lui. */
export const documentVisible = (userId: number, alias = "d") => `(${alias}.owner_user_id IS NULL OR ${alias}.owner_user_id = ${Number(userId)})`;

/* ---------- Texte ---------- */

/*
 * Découpe d'un long PDF en tranches de pages, pour le montrer à l'IA en plusieurs fois (un relevé de plus de 40
 * pages). Même précaution que pour le texte : un fil à part, un délai, une mémoire bornée. Un PDF chiffré ou abîmé
 * ne se découpe pas : l'appelant se rabat sur son texte.
 */
const SPLIT_WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  const { PDFDocument } = await import(workerData.pdflib);
  const source = await PDFDocument.load(new Uint8Array(workerData.content));
  const total = source.getPageCount();
  const parts = [];
  for (let from = 0; from < total; from += workerData.size) {
    const to = Math.min(total, from + workerData.size);
    const out = await PDFDocument.create();
    const pages = await out.copyPages(source, Array.from({ length: to - from }, (_, i) => from + i));
    for (const p of pages) out.addPage(p);
    parts.push({ from: from + 1, to, content: await out.save() });
  }
  parentPort.postMessage({ total, parts });
})().catch((e) => parentPort.postMessage({ error: String(e && e.message || e) }));
`;
const PDFLIB = (() => {
  try {
    return import.meta.resolve("pdf-lib");
  } catch {
    return "pdf-lib";
  }
})();

export type PdfPart = { from: number; to: number; content: Buffer };

/** Tranches de `size` pages d'un PDF (pages comptées à partir de 1). Rejette si le PDF ne peut pas être découpé. */
export function splitPdf(content: Buffer, size: number): Promise<PdfPart[]> {
  const run = () =>
    new Promise<PdfPart[]>((resolve, reject) => {
      const worker = new Worker(SPLIT_WORKER, { eval: true, workerData: { content, pdflib: PDFLIB, size }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
      const timer = setTimeout(() => {
        void worker.terminate();
        reject(new Error("découpe trop longue, abandonnée"));
      }, PDF_TIMEOUT_MS * 2);
      worker.once("message", (m: { parts?: { from: number; to: number; content: Uint8Array }[]; error?: string }) => {
        clearTimeout(timer);
        void worker.terminate();
        if (m.error || !m.parts?.length) reject(new Error(m.error ?? "réponse vide"));
        else resolve(m.parts.map((p) => ({ from: p.from, to: p.to, content: Buffer.from(p.content) })));
      });
      worker.once("error", (e) => {
        clearTimeout(timer);
        reject(e);
      });
      worker.once("exit", (code) => {
        clearTimeout(timer);
        if (code !== 0) reject(new Error("découpe interrompue (mémoire ou erreur)"));
      });
    });
  return queued(run);
}

/** Texte d'un fichier : PDF lu localement (couche texte), fichiers texte tels quels ; rien pour une photo. */
export async function extractText(content: Buffer, mime: string): Promise<{ text: string; pages: number | null }> {
  if (mime.startsWith("text/")) return { text: content.toString("utf8").slice(0, MAX_TEXT), pages: null };
  if (mime !== "application/pdf") return { text: "", pages: null };
  try {
    const { totalPages, text } = await pdfTextIsolated(content);
    return { text: text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").slice(0, MAX_TEXT), pages: totalPages };
  } catch (e) {
    console.error("[documents] lecture du PDF impossible", e instanceof Error ? e.message : e);
    return { text: "", pages: null };
  }
}

/* ---------- Reconnaissance par Claude ---------- */

const classification = z.object({
  is_invoice: z.boolean(),
  kind: z.enum(KINDS),
  domain: z.enum(DOMAINS),
  topic: z.enum(TOPICS).nullable(),
  title: z.string().min(1),
  doc_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  expires_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  summary: z.string(),
  facts: z.array(z.object({ label: z.string(), value: z.string() })),
  transcription: z.string().nullable(),
});
export type Classification = z.infer<typeof classification>;

/** Schéma de la reconnaissance, tel qu'il part au fournisseur d'IA (un test en vérifie la forme). */
export const CLASSIFY_SCHEMA = {
  type: "object",
  properties: {
    is_invoice: { type: "boolean", description: "true pour une facture ou un ticket d'achat d'un bien ou d'un service (à ranger dans les factures) ; false pour un devis, une offre ou une proposition de contrat, qui ne sont pas encore payés" },
    kind: { type: "string", enum: [...KINDS], description: "Type de document (facture = facture de travaux ou de service liée à un bien, conservée au coffre ; devis = devis, offre ou proposition de contrat pas encore acceptés, d'un fournisseur d'énergie, d'un assureur, d'un opérateur, d'un artisan…)" },
    domain: { type: "string", enum: [...DOMAINS], description: "Domaine des finances de la famille concerné" },
    topic: {
      // Une liste de valeurs ou rien : deux branches (le fournisseur refuse « enum » sur un type double).
      anyOf: [{ type: "string", enum: [...TOPICS] }, { type: "null" }],
      description:
        "Nature du contrat, pour un contrat, un avenant, une attestation, un avis d'échéance, un devis ou une offre qui s'y rapporte : assurance_auto (auto, moto), assurance_habitation (habitation, propriétaire non occupant, copropriété, loyers impayés), assurance_emprunteur, assurance_sante (mutuelle, complémentaire santé), assurance_autre (prévoyance, scolaire, animaux, protection juridique…), energie (électricité, gaz), internet (box, fibre), mobile (forfait), vehicule (crédit, location avec option d'achat ou longue durée d'un véhicule). null pour tout le reste (impôts, paie, actes, placements, travaux…).",
    },
    title: { type: "string", description: "Titre court et parlant (« Avis d'impôt 2026 sur les revenus 2025 », « Bail meublé du studio », « DPE de l'appartement 2019 »)" },
    doc_date: { type: ["string", "null"], description: "Date du document AAAA-MM-JJ" },
    expires_at: { type: ["string", "null"], description: "Fin de validité ou échéance AAAA-MM-JJ (fin de bail, DPE + 10 ans, fin de contrat, date limite de paiement), sinon null" },
    summary: { type: "string", description: "2 à 4 phrases : de quoi il s'agit, montants et dates utiles. Jamais de numéro de compte, IBAN, n° de Sécurité sociale ou n° fiscal" },
    facts: {
      type: "array",
      description: "Au plus 12 faits clés (montant, taux, échéance, parties, bien concerné… ; pour un contrat ou un devis : prix par mois et par an, prix unitaires, garanties et franchises, durée d'engagement, préavis), sans identifiant sensible",
      items: { type: "object", properties: { label: { type: "string" }, value: { type: "string" } }, required: ["label", "value"], additionalProperties: false },
    },
    transcription: { type: ["string", "null"], description: "Pour une photo ou un scan sans texte : transcription du texte utile (4 000 caractères au plus) ; sinon null" },
  },
  required: ["is_invoice", "kind", "domain", "topic", "title", "doc_date", "expires_at", "summary", "facts", "transcription"],
  additionalProperties: false,
};

const READABLE_IMAGES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);
const MAX_PDF_PAGES_FOR_CLAUDE = 40;

/**
 * Reconnaît un document. Avec une couche texte, Claude n'en lit que le début (coût maîtrisé) ;
 * sans texte (photo, scan), il lit le fichier lui-même. null si l'IA n'est pas configurée ou si
 * le fichier ne peut pas lui être montré.
 */
export async function classifyDocument(content: Buffer, mime: string, text: string, pages: number | null, hint: string, userId?: number): Promise<Classification | null> {
  // IA en pause (plafond du mois) : le fichier est rangé sans être lu, comme sans IA — privé à celui qui le dépose.
  if (!aiEnabled() || (await aiPaused())) return null;
  let doc: Anthropic.ContentBlockParam;
  if (text.trim().length >= 200) {
    doc = { type: "text", text: `Texte du document${pages ? ` (${pages} pages)` : ""}, début :\n\n${text.slice(0, 15_000)}` };
  } else if (mime === "application/pdf" && (pages ?? 1) <= MAX_PDF_PAGES_FOR_CLAUDE) {
    doc = { type: "document", source: { type: "base64", media_type: "application/pdf", data: content.toString("base64") } };
  } else if (READABLE_IMAGES.has(mime)) {
    doc = { type: "image", source: { type: "base64", media_type: mime as "image/jpeg", data: content.toString("base64") } };
  } else return null;
  const response = await aiClient().messages.create({
    model: aiModel(),
    max_tokens: 6000,
    system:
      `Tu ranges les documents administratifs et financiers d'un foyer : impôts, logement, crédits, placements, crypto, retraite, salaires, contrats. ${await householdSummary(userId).catch(() => "")} Réponds strictement au format demandé, en français. N'invente rien : null si une information est absente. Ne recopie jamais d'IBAN, de numéro de compte, de numéro de Sécurité sociale ni d'identifiant fiscal.`,
    output_config: { effort: "low", format: { type: "json_schema", schema: CLASSIFY_SCHEMA } },
    messages: [{ role: "user", content: [doc, { type: "text", text: `Range ce document. Nom du fichier : ${hint}` }] }],
  });
  await recordUsage("document", aiModel(), response.usage);
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  const out = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
  const parsed = out ? classification.safeParse(JSON.parse(out)) : null;
  return parsed?.success ? parsed.data : null;
}

/* ---------- Enregistrement ---------- */

export type DocumentInput = {
  ownerUserId?: number | null;
  title: string;
  kind?: string;
  domain?: string;
  /** Nature du contrat ; absente : devinée au titre et au résumé (null = aucune, sans deviner). */
  topic?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  docDate?: string | null;
  expiresAt?: string | null;
  summary?: string | null;
  facts?: { label: string; value: string }[] | null;
  contentText?: string | null;
  file?: { name: string; mime: string; content: Buffer } | null;
  source: string;
  sourceRef?: string | null;
};

/**
 * Crée un document, ou complète celui qui existe déjà (même clé d'import ou même fichier) sans
 * écraser ce qui a été corrigé à la main.
 */
export async function saveDocument(input: DocumentInput): Promise<{ id: number; created: boolean }> {
  const hash = input.file ? sha256(input.file.content) : null;
  const existing =
    (input.sourceRef ? await one<{ id: number }>("SELECT id FROM documents WHERE source_ref = ?", [input.sourceRef]) : undefined) ??
    (hash ? await one<{ id: number }>("SELECT id FROM documents WHERE file_sha256 = ?", [hash]) : undefined);
  const { summary, facts, text } = indexed({ summary: input.summary, facts: input.facts, text: input.contentText }, MAX_TEXT);
  const topic = input.topic === undefined ? guessTopic({ title: input.title, summary: input.summary, kind: input.kind }) : isTopic(input.topic) ? input.topic : null;
  if (existing) {
    await exec(
      `UPDATE documents SET summary = COALESCE(summary, ?), facts = COALESCE(facts, ?), content_text = COALESCE(content_text, ?),
         doc_date = COALESCE(doc_date, ?), expires_at = COALESCE(expires_at, ?), entity_type = COALESCE(entity_type, ?), entity_id = COALESCE(entity_id, ?),
         source_ref = COALESCE(source_ref, ?), topic = COALESCE(topic, ?) WHERE id = ?`,
      [summary, facts, text, input.docDate ?? null, input.expiresAt ?? null, input.entityType ?? null, input.entityId ?? null, input.sourceRef ?? null, topic, existing.id],
    );
    if (input.file && hash) {
      const hasFile = await one("SELECT document_id FROM document_files WHERE document_id = ?", [existing.id]);
      if (!hasFile) {
        await exec("UPDATE documents SET file_name = ?, file_mime = ?, file_size = ?, file_sha256 = ? WHERE id = ?", [input.file.name, input.file.mime, input.file.content.length, hash, existing.id]);
        await exec("INSERT INTO document_files (document_id, content) VALUES (?, ?)", [existing.id, input.file.content]);
      }
    }
    return { id: existing.id, created: false };
  }
  const r = await exec(
    `INSERT INTO documents (owner_user_id, title, kind, domain, topic, entity_type, entity_id, doc_date, expires_at, summary, facts, content_text,
       file_name, file_mime, file_size, file_sha256, source, source_ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.ownerUserId ?? null,
      input.title.slice(0, 255),
      (KINDS as readonly string[]).includes(input.kind ?? "") ? input.kind : "autre",
      (DOMAINS as readonly string[]).includes(input.domain ?? "") ? input.domain : "autre",
      topic,
      input.entityType ?? null,
      input.entityId ?? null,
      input.docDate ?? null,
      input.expiresAt ?? null,
      summary,
      facts,
      text,
      input.file?.name.slice(0, 255) ?? null,
      input.file?.mime ?? null,
      input.file?.content.length ?? null,
      hash,
      input.source,
      input.sourceRef ?? null,
    ],
  );
  if (input.file) await exec("INSERT INTO document_files (document_id, content) VALUES (?, ?)", [r.insertId, input.file.content]);
  return { id: r.insertId, created: true };
}

/** Fichier déposé (écran, assistant, Raccourci) : lu, reconnu et rangé comme document. */
export async function createDocumentFromFile(
  userId: number,
  file: { name: string; mime: string; content: Buffer },
  source: string,
  prepared?: { text: string; pages: number | null; classification: Classification | null },
): Promise<{ id: number; created: boolean; title: string }> {
  const known = await one<{ id: number; title: string }>("SELECT id, title FROM documents WHERE file_sha256 = ?", [sha256(file.content)]);
  if (known) return { id: known.id, created: false, title: known.title };
  const { text, pages } = prepared ?? (await extractText(file.content, file.mime));
  const c =
    prepared?.classification ??
    (await classifyDocument(file.content, file.mime, text, pages, file.name, userId).catch((e) => {
      console.error("[documents] reconnaissance impossible", e);
      return null;
    }));
  const title = c?.title ?? file.name.replace(/\.[a-z0-9]+$/i, "");
  const { id, created } = await saveDocument({
    // Privé tant qu'il n'est pas reconnu (IA absente ou en panne) : seul un domaine lu peut dire qu'il est commun au
    // foyer — un bulletin de paie resté sans classement ne doit pas s'ouvrir à tous. Le membre le partage dans sa fiche.
    ownerUserId: !c || PRIVATE_DOMAINS.has(c.domain) ? userId : null,
    title,
    kind: c?.kind,
    domain: c?.domain,
    // La nature lue par l'IA fait foi, « aucune » comprise ; sans IA, celle que disent le titre et le résumé.
    topic: c ? c.topic : undefined,
    docDate: c?.doc_date,
    expiresAt: c?.expires_at,
    summary: c?.summary,
    facts: c?.facts,
    contentText: text.trim() ? text : c?.transcription,
    file,
    source,
  });
  return { id, created, title };
}

/* ---------- Lecture, recherche, mise à jour ---------- */

const LIST_COLS = `d.id, d.owner_user_id, d.title, d.kind, d.domain, d.topic, d.entity_type, d.entity_id, d.doc_date, d.expires_at, d.summary,
  d.file_name, d.file_mime, d.file_size, d.source, d.created_at`;

/** Extrait autour du premier mot cherché trouvé dans le texte. */
export function snippet(text: string | null, q: string, width = 160): string | null {
  if (!text) return null;
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
  const lower = text.toLowerCase();
  const at = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
  if (at === undefined) return null;
  const start = Math.max(0, at - width / 2);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + width).replace(/\s+/g, " ").trim()}…`;
}

export type DocumentFilters = VaultFilters & { q?: string; entityType?: string; entityId?: string };

/** Ce que les filtres de la liste demandent : toujours par ce que le membre voit. */
function filterSql(userId: number, f: DocumentFilters): { where: string[]; params: unknown[] } {
  const where = [documentVisible(userId)];
  const params: unknown[] = [];
  if (f.domain) where.push("d.domain = ?"), params.push(f.domain);
  if (f.kind) where.push("d.kind = ?"), params.push(f.kind);
  if (f.topic) where.push("d.topic = ?"), params.push(f.topic);
  if (f.entityType) where.push("d.entity_type = ?"), params.push(f.entityType);
  if (f.entityId) where.push("d.entity_id = ?"), params.push(f.entityId);
  if (f.year === NO_YEAR) where.push("d.doc_date IS NULL");
  else if (f.year) where.push("d.doc_date BETWEEN ? AND ?"), params.push(`${f.year}-01-01`, `${f.year}-12-31`);
  if (f.due) where.push("d.expires_at >= ?"), params.push(today());
  if (f.mine) where.push("d.owner_user_id = ?"), params.push(userId);
  return { where, params };
}

const MATCH = "MATCH(d.title, d.summary, d.content_text) AGAINST (? IN BOOLEAN MODE)";

/** Où une recherche a cherché : dans le texte des documents, dans les titres et les résumés, ou dans les titres seuls. */
export type SearchMode = "texte" | "titres" | "courts";
/** `rank` : les colonnes de plus par lesquelles la liste se range quand aucun tri n'est choisi, avec leurs valeurs. */
type Search = { mode: SearchMode; sql: string; params: unknown[]; rank?: { cols: string; params: unknown[] } };

/**
 * Combien des mots cherchés le titre porte. Le score de l'index compte les fois où un mot revient : un long acte qui
 * cite deux mots vingt fois passait devant le document qui les a dans son titre (relevé le 13/12/2026 sur un vrai
 * coffre). Le titre range donc d'abord, le score ensuite.
 */
const titleHits = (words: string[]) => ({ cols: `(${words.map(() => "(d.title LIKE ?)").join(" + ")}) AS in_title`, params: words.map(likeWord) });

/**
 * Ce qu'une recherche cherche, et où. Les mots longs, dans le texte des documents ; si l'index n'en connaît aucun —
 * un morceau de mot, un mot qu'il tient pour vide —, dans les titres et les résumés. Une recherche qui n'a que des
 * mots de moins de trois lettres, que l'index ne garde pas, se cherche dans les titres, au début de leurs mots :
 * elle rendait tout le coffre.
 * Le lieu se décide sur tout ce que le membre voit, pas sous ses filtres : il ne change pas quand on en pose un.
 */
async function searchSql(userId: number, text: string | undefined): Promise<Search | null> {
  if (!text?.trim()) return null;
  const { long, short } = searchWords(text);
  if (long.length) {
    const ft = long.map((w) => `+${w}*`).join(" ");
    const hits = titleHits(long);
    if (await one(`SELECT 1 AS x FROM documents d WHERE ${documentVisible(userId)} AND ${MATCH} LIMIT 1`, [ft]))
      return { mode: "texte", sql: MATCH, params: [ft], rank: { cols: `${MATCH} AS score, ${hits.cols}`, params: [ft, ...hits.params] } };
    return { mode: "titres", sql: long.map(() => "(d.title LIKE ? OR d.summary LIKE ?)").join(" AND "), params: long.flatMap((w) => [likeWord(w), likeWord(w)]), rank: hits };
  }
  // Que des signes : tels quels, dans les titres.
  if (!short.length) return { mode: "courts", sql: "d.title LIKE ?", params: [likeWord(text.trim())] };
  return { mode: "courts", sql: short.map((w) => `(${wordStarts(w).map(() => "d.title LIKE ?").join(" OR ")})`).join(" AND "), params: short.flatMap(wordStarts) };
}

/**
 * L'ordre de la liste, écrit par le serveur : il range tout le coffre, pas la page que l'écran a chargée. Un type
 * ou un domaine se range par son libellé dans la langue du membre ; ce qui n'a pas de date, d'échéance ou de
 * rattachement vient à la fin, dans un sens comme dans l'autre. `relevance` : où la recherche a cherché — sans tri
 * choisi, elle range d'abord les documents dont le titre porte les mots, puis par le score de l'index (dans le
 * texte) ou du plus récent au plus ancien (dans les titres et les résumés).
 */
export function orderSql(order: VaultOrder | null, relevance: SearchMode | null): { sql: string; params: unknown[] } {
  const last = "d.id DESC";
  const recent = `d.doc_date IS NULL, d.doc_date DESC, ${last}`;
  if (!order) {
    if (relevance === "texte") return { sql: `in_title DESC, score DESC, ${last}`, params: [] };
    if (relevance === "titres") return { sql: `in_title DESC, ${recent}`, params: [] };
    return { sql: recent, params: [] };
  }
  const dir = order.dir === "asc" ? "ASC" : "DESC";
  switch (order.key) {
    case "date":
      return { sql: `d.doc_date IS NULL, d.doc_date ${dir}, ${last}`, params: [] };
    case "title":
      return { sql: `d.title ${dir}, ${last}`, params: [] };
    case "kind":
      return { sql: `FIELD(d.kind, ?) ${dir}, ${recent}`, params: [labelOrder(KIND_LABELS, locale())] };
    case "domain":
      return { sql: `FIELD(d.domain, ?) ${dir}, ${recent}`, params: [labelOrder(DOMAIN_LABELS, locale())] };
    case "entity":
      return { sql: `d.entity_id IS NULL, d.entity_type ${dir}, d.entity_id ${dir}, ${recent}`, params: [] };
    case "expires":
      return { sql: `d.expires_at IS NULL, d.expires_at ${dir}, ${last}`, params: [] };
  }
}

type Attached = { entity_type: string | null; entity_id: string | null };
const OWN = "(owner_user_id IS NULL OR owner_user_id = ?)";

/**
 * Le nom de ce à quoi des documents sont rattachés — un bien, un crédit, un placement —, pour les seuls objets que
 * le membre voit : un document commun rattaché au placement privé d'un autre membre n'en dit pas le nom.
 */
async function entityNames(userId: number, docs: Attached[]): Promise<(d: Attached) => { entity_name: string | null; entity_place: string | null }> {
  const ids = (type: string) => [...new Set(docs.filter((d) => d.entity_type === type && d.entity_id).map((d) => d.entity_id as string))];
  const [properties, loans, assets] = [ids("property"), ids("loan"), ids("asset").filter((id) => /^\d+$/.test(id))];
  const [p, l, a] = await Promise.all([
    properties.length ? q<{ id: string; name: string; city: string | null }>(`SELECT id, name, city FROM properties WHERE id IN (?) AND ${OWN}`, [properties, userId]) : [],
    loans.length ? q<{ id: string; name: string }>(`SELECT id, name FROM loans WHERE id IN (?) AND ${OWN}`, [loans, userId]) : [],
    assets.length ? q<{ id: number; name: string }>(`SELECT id, name FROM assets WHERE id IN (?) AND ${OWN}`, [assets.map(Number), userId]) : [],
  ]);
  const known = new Map<string, { entity_name: string; entity_place: string | null }>();
  for (const x of p) known.set(`property:${x.id}`, { entity_name: x.name, entity_place: x.city });
  for (const x of l) known.set(`loan:${x.id}`, { entity_name: x.name, entity_place: null });
  for (const x of a) known.set(`asset:${x.id}`, { entity_name: x.name, entity_place: null });
  return (d) => known.get(`${d.entity_type}:${d.entity_id}`) ?? { entity_name: null, entity_place: null };
}

/** Les tables de ce à quoi un document se rattache par un choix (`ATTACH_TYPES`). */
const ATTACH_TABLES: Record<AttachType, string> = { property: "properties", loan: "loans", asset: "assets" };

/** Ce à quoi un membre peut rattacher un document : les biens, les crédits et les placements qu'il voit. */
export async function attachTargets(userId: number) {
  const [properties, loans, assets] = await Promise.all([
    q<{ id: string; name: string; city: string | null }>(`SELECT id, name, city FROM properties WHERE ${OWN} ORDER BY name, id`, [userId]),
    q<{ id: string; name: string }>(`SELECT id, name FROM loans WHERE ${OWN} ORDER BY name, id`, [userId]),
    q<{ id: number; name: string; institution: string | null }>(`SELECT id, name, institution FROM assets WHERE ${OWN} ORDER BY name, id`, [userId]),
  ]);
  return { properties, loans, assets: assets.map((a) => ({ ...a, id: String(a.id) })) };
}

/**
 * Le rattachement qu'une correction demande, contrôlé avant d'être écrit : un bien, un crédit ou un placement que le
 * membre voit — jamais un identifiant pris tel quel, qui rattacherait le document à l'objet privé d'un autre membre,
 * ou à rien. `undefined` : la correction n'y touche pas. Sans genre : le document est détaché. `full` : ce que
 * l'écran et la confirmation de l'assistant en disent (« Bien · Appartement de Nantes »).
 */
export async function attachmentOf(userId: number, type: string | null | undefined, id: string | null | undefined): Promise<(Attached & { full: string | null }) | undefined> {
  if (type === undefined && id === undefined) return undefined;
  if (type == null && id == null) return { entity_type: null, entity_id: null, full: null };
  if (type == null) throw new ActionError(400, t("Dis à quoi rattacher ce document : un bien, un crédit ou un placement."));
  // La retraite et les projections sont celles du membre : d'anciens documents les portent, elles se redisent telles quelles.
  if (type === "retirement" || type === "projections") return { entity_type: type, entity_id: String(userId), full: ENTITY_LABELS[type] };
  if (!isAttachType(type)) throw new ActionError(400, t("Dis à quoi rattacher ce document : un bien, un crédit ou un placement."));
  const key = type === "asset" ? (/^\d{1,9}$/.test(id ?? "") ? Number(id) : null) : id || null;
  const found = key == null ? undefined : await one<{ id: string | number; name: string; city?: string | null }>(`SELECT id, name${type === "property" ? ", city" : ""} FROM ${ATTACH_TABLES[type]} WHERE id = ? AND ${OWN}`, [key, userId]);
  if (!found) throw new ActionError(400, t("Ce bien, ce crédit ou ce placement est introuvable."));
  return { entity_type: type, entity_id: String(found.id), full: attachedTo({ entity_type: type, entity_name: found.name, entity_place: found.city ?? null })?.full ?? found.name };
}

export async function searchDocuments(userId: number, f: DocumentFilters & { sort?: VaultOrder | null; limit?: number; offset?: number }) {
  const { where, params } = filterSql(userId, f);
  const search = await searchSql(userId, f.q);
  const rank = search?.rank;
  const order = orderSql(f.sort ?? defaultOrder({ searching: !!search, due: !!f.due }), search?.mode ?? null);
  const limit = f.limit ?? 50;
  const offset = f.offset ?? 0;
  const rows = await q<Record<string, unknown> & Attached & { content_text?: string | null }>(
    `SELECT ${LIST_COLS}${search ? ", d.content_text" : ""}${rank ? `, ${rank.cols}` : ""}
     FROM documents d WHERE ${[...where, ...(search ? [search.sql] : [])].join(" AND ")}
     ORDER BY ${order.sql} LIMIT ? OFFSET ?`,
    [...(rank?.params ?? []), ...params, ...(search?.params ?? []), ...order.params, limit + 1, offset],
  );
  const page = rows.slice(0, limit);
  const named = await entityNames(userId, page);
  const out = page.map(({ content_text, score: _score, in_title: _hits, ...r }) => ({ ...r, ...named(r), snippet: f.q ? snippet(content_text ?? null, f.q) : null }));
  return { documents: out, hasMore: rows.length > limit, searched: search?.mode ?? null };
}

/**
 * Le compte de chaque filtre de la liste, dans la recherche et les filtres en cours (`facetCounts`,
 * src/lib/vault.ts) : une seule lecture, regroupée par ce que les filtres distinguent.
 */
export async function documentFacets(userId: number, f: VaultFilters & { q?: string }): Promise<Facets & { searched: SearchMode | null }> {
  const search = await searchSql(userId, f.q);
  const rows = await q<{ domain: string; kind: string; topic: string | null; y: number | null; due: number; mine: number; n: number }>(
    `SELECT d.domain, d.kind, d.topic, YEAR(d.doc_date) AS y, (d.expires_at IS NOT NULL AND d.expires_at >= ?) AS due, (d.owner_user_id IS NOT NULL) AS mine, COUNT(*) AS n
     FROM documents d WHERE ${documentVisible(userId)}${search ? ` AND ${search.sql}` : ""} GROUP BY 1, 2, 3, 4, 5, 6`,
    [today(), ...(search?.params ?? [])],
  );
  const counts = facetCounts(
    rows.map((r) => ({ domain: r.domain, kind: r.kind, topic: r.topic, year: r.y == null ? null : String(r.y), due: Number(r.due) === 1, mine: Number(r.mine) === 1, n: Number(r.n) })),
    f,
  );
  return { ...counts, searched: search?.mode ?? null };
}

export type DocumentRow = {
  id: number;
  owner_user_id: number | null;
  title: string;
  kind: string;
  domain: string;
  topic: string | null;
  entity_type: string | null;
  entity_id: string | null;
  doc_date: string | null;
  expires_at: string | null;
  summary: string | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: number | null;
  file_sha256: string | null;
  source: string;
  source_ref: string | null;
  created_at: string;
  updated_at: string;
  has_file: number | null;
};

/**
 * L'import par lequel un document est arrivé — sa clé le dit (« lot:<import>:<ligne> ») —, s'il est celui du membre
 * et qu'il existe encore : sa fiche y mène. Un document relu plus tard par « Extraire les données » n'en change pas.
 */
async function originBatch(userId: number, d: { source: string; source_ref: string | null }): Promise<{ id: number; name: string } | null> {
  const id = d.source === "lot" ? /^lot:(\d{1,9}):/.exec(d.source_ref ?? "")?.[1] : undefined;
  if (!id) return null;
  return (await one<{ id: number; name: string }>("SELECT id, name FROM import_batches WHERE id = ? AND user_id = ?", [Number(id), userId])) ?? null;
}

export async function documentDetail(userId: number, id: number) {
  const d = await one<DocumentRow & { facts: string | null; content_text: string | null }>(
    `SELECT d.*, (SELECT 1 FROM document_files f WHERE f.document_id = d.id) AS has_file FROM documents d WHERE d.id = ? AND ${documentVisible(userId)}`,
    [id],
  );
  if (!d) return null;
  const { content_text, facts, ...rest } = d;
  const [named, batch] = await Promise.all([entityNames(userId, [rest]), originBatch(userId, rest)]);
  return { ...rest, ...named(rest), batch, facts: facts ? (JSON.parse(facts) as { label: string; value: string }[]) : [], text_length: content_text?.length ?? 0, text: content_text };
}

export async function visibleDocument(userId: number, id: number) {
  const d = await one<{ id: number; title: string }>(`SELECT d.id, d.title FROM documents d WHERE d.id = ? AND ${documentVisible(userId)}`, [id]);
  if (!d) throw new ActionError(404, t("Document introuvable"));
  return d;
}

export type DocumentPatch = {
  title?: string;
  kind?: string;
  domain?: string;
  topic?: string | null;
  docDate?: string | null;
  expiresAt?: string | null;
  summary?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  private?: boolean;
};

export async function updateDocument(userId: number, id: number, b: DocumentPatch) {
  await visibleDocument(userId, id);
  const attach = await attachmentOf(userId, b.entityType, b.entityId);
  const cols: Record<string, unknown> = {
    title: b.title,
    kind: b.kind,
    domain: b.domain,
    topic: b.topic === undefined ? undefined : isTopic(b.topic) ? b.topic : null,
    doc_date: b.docDate,
    expires_at: b.expiresAt,
    summary: b.summary === undefined ? undefined : redactOrNull(b.summary),
    entity_type: attach?.entity_type,
    entity_id: attach?.entity_id,
    owner_user_id: b.private === undefined ? undefined : b.private ? userId : null,
  };
  const sets = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (sets.length) await exec(`UPDATE documents SET ${sets.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`, [...sets.map(([, v]) => v), id]);
}

export async function deleteDocument(userId: number, id: number) {
  await visibleDocument(userId, id);
  await exec("DELETE FROM documents WHERE id = ?", [id]);
}

/**
 * Un geste sur plusieurs documents (sélection multiple) : leur donner le même type, le même domaine, la même nature,
 * le même rattachement ou la même visibilité, ou les supprimer. Tout ou rien : refusé si l'un d'eux n'existe pas ou
 * n'est pas visible de ce membre — le même refus pour l'un et pour l'autre —, et un rattachement passe le contrôle
 * d'une correction ordinaire (`attachmentOf`) avant que rien ne soit écrit. Une seule écriture : elle vaut pour tous,
 * ou pour aucun.
 */
export async function bulkDocuments(userId: number, ids: readonly number[], b: { action: "supprimer" } | { action: "modifier"; patch: BulkPatch }): Promise<{ n: number }> {
  const list = [...new Set(ids)];
  const marks = list.map(() => "?").join(", ");
  const seen = list.length ? await q<{ id: number }>(`SELECT d.id FROM documents d WHERE d.id IN (${marks}) AND ${documentVisible(userId)}`, list) : [];
  if (!list.length || seen.length !== list.length) throw new ActionError(404, t("Document introuvable"));
  if (b.action === "supprimer") {
    await exec(`DELETE FROM documents WHERE id IN (${marks})`, list);
    return { n: list.length };
  }
  const attach = await attachmentOf(userId, b.patch.entityType, b.patch.entityId);
  const cols: Record<string, unknown> = {
    kind: b.patch.kind,
    domain: b.patch.domain,
    topic: b.patch.topic === undefined ? undefined : isTopic(b.patch.topic) ? b.patch.topic : null,
    entity_type: attach?.entity_type,
    entity_id: attach?.entity_id,
    owner_user_id: b.patch.private === undefined ? undefined : b.patch.private ? userId : null,
  };
  const sets = Object.entries(cols).filter(([, v]) => v !== undefined);
  // Rien de choisi : rien n'est écrit — la route refuse déjà une correction vide.
  if (!sets.length) return { n: 0 };
  await exec(`UPDATE documents SET ${sets.map(([k]) => `${k} = ?`).join(", ")} WHERE id IN (${marks})`, [...sets.map(([, v]) => v), ...list]);
  return { n: list.length };
}

/* ---------- Nature des contrats (étiquettes du coffre) ---------- */

const TOPICS_DONE = "documents:topics";

/**
 * Donne leur nature aux documents déjà au coffre, d'après leur titre et leur résumé (sans IA) : une fois, à la
 * première ouverture après la migration ; ensuite sans effet, pour ne pas remettre une nature retirée à la main.
 */
export async function fillDocumentTopics(): Promise<number> {
  if (await one("SELECT 1 AS x FROM app_kv WHERE `key` = ?", [TOPICS_DONE])) return 0;
  const rows = await q<{ id: number; title: string; summary: string | null; kind: string }>("SELECT id, title, summary, kind FROM documents WHERE topic IS NULL");
  let n = 0;
  for (const r of rows) {
    const topic = guessTopic(r);
    if (!topic) continue;
    await exec("UPDATE documents SET topic = ?, updated_at = updated_at WHERE id = ? AND topic IS NULL", [topic, r.id]);
    n++;
  }
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [TOPICS_DONE, String(n)]);
  return n;
}

const MASKED_DONE = "documents:masquage";
/** Documents relus par demande : le texte de chacun peut peser un mégaoctet. */
const MASK_PAGE = 20;

/**
 * Masque ce que les documents rangés par un lot de l'import massif gardaient en clair — leur résumé, leurs faits,
 * leur texte : jusqu'à la 1.136.1, un lot les écrivait sans passer par le masquage. Une fois, au premier démarrage
 * de la version qui corrige ; une reprise coupée par l'arrêt du serveur repart du début sans dégât (masquer un texte
 * déjà masqué ne le change pas), et deux serveurs lancés ensemble écrivent la même chose. Le fichier d'origine n'est
 * pas touché, ni la date de dernière modification du document. Rend le nombre de documents récrits.
 */
export async function remaskBatchDocuments(): Promise<number> {
  if (await one("SELECT 1 AS x FROM app_kv WHERE `key` = ?", [MASKED_DONE])) return 0;
  let n = 0;
  for (let after = 0; ; ) {
    const rows = await q<{ id: number; summary: string | null; facts: string | null; content_text: string | null }>(
      "SELECT id, summary, facts, content_text FROM documents WHERE source = 'lot' AND id > ? ORDER BY id LIMIT ?",
      [after, MASK_PAGE],
    );
    if (!rows.length) break;
    for (const r of rows) {
      const next = remasked({ summary: r.summary, facts: r.facts, text: r.content_text });
      if (!next) continue;
      await exec("UPDATE documents SET summary = ?, facts = ?, content_text = ?, updated_at = updated_at WHERE id = ?", [next.summary, next.facts, next.text, r.id]);
      n++;
    }
    after = rows.at(-1)!.id;
  }
  await exec("INSERT INTO app_kv (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [MASKED_DONE, String(n)]);
  return n;
}
