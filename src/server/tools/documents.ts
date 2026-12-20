import { z } from "zod";
import { one, q } from "../db.ts";
import { DOMAINS, KINDS, TOPICS, attachmentOf, deleteDocument, documentDetail, searchDocuments, updateDocument } from "../documents.ts";
import { agenda, bulkTasks, checkTask, createTask, setTaskDone, updateTask } from "../agenda.ts";
import { ToolError, change, day, field, longDate, money, readTool, today, writeTool } from "./registry.ts";
import { t as tr, tk, tn } from "../../lib/i18n.ts";
import { DOMAIN_LABELS, KIND_LABELS, TOPIC_LABELS, attachedTo } from "../../lib/documents.ts";

/* Documents (coffre) et échéancier. */

const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** Date d'un texte de confirmation, dans la langue du membre. */
const frDate = (d: string | null | undefined) => (d ? longDate(d) : tr("sans date"));
/** Récurrence d'une tâche : la valeur enregistrée reste l'identifiant, on ne traduit qu'à l'affichage. */
const RECURRENCES: Record<string, string> = { mensuel: tk("mensuel"), trimestriel: tk("trimestriel"), annuel: tk("annuel") };
const recurrenceLabel = (r: string) => tr(RECURRENCES[r] ?? r);

/** Nature d'un contrat dans un texte de confirmation, dans la langue du membre. */
const topicLabel = (topic: string | null | undefined) => (topic ? (TOPIC_LABELS[topic] ?? topic) : "—");

const searchDocs = readTool({
  name: "search_documents",
  progress: tk("Recherche dans les documents…"),
  description:
    "Recherche plein texte dans le coffre de documents (avis d'impôt, contrats, baux, actes, prêts, diagnostics, relevés, fiches…), avec filtres par domaine et type. Renvoie titre, date, résumé et un extrait autour des mots cherchés. Les identifiants sensibles (IBAN, n° de Sécurité sociale…) sont masqués dans le texte.",
  input: z.object({
    query: z.string().max(100).optional().describe("Mots cherchés (titre, résumé, texte du document)"),
    domain: z.enum(DOMAINS).optional(),
    kind: z.enum(KINDS).optional(),
    topic: z.enum(TOPICS).optional().describe("Nature du contrat (assurance auto, habitation, emprunteur, santé, énergie, box, mobile, véhicule) : tous les papiers d'un même contrat, quel que soit leur type"),
    entity_type: z.string().max(16).optional().describe("property, asset, loan…"),
    entity_id: z.string().max(64).optional(),
    limit: z.number().int().min(1).max(30).optional().describe("Défaut 10"),
  }),
  run: ({ userId }, f) =>
    searchDocuments(userId, { q: f.query, domain: f.domain, kind: f.kind, topic: f.topic, entityType: f.entity_type, entityId: f.entity_id, limit: f.limit ?? 10 }),
});

const getDoc = readTool({
  name: "get_document",
  progress: tk("Lecture du document…"),
  description: "Contenu d'un document du coffre : métadonnées, faits clés, résumé et texte (par morceaux : offset en caractères, 12 000 caractères par appel).",
  input: z.object({ document_id: z.number().int(), offset: z.number().int().min(0).optional() }),
  async run({ userId }, { document_id, offset = 0 }) {
    const d = await documentDetail(userId, document_id);
    if (!d) throw new ToolError(`Document n° ${document_id} introuvable`);
    const { text, ...meta } = d;
    return { ...meta, text: text ? text.slice(offset, offset + 12_000) : null, text_offset: offset, text_total: text?.length ?? 0 };
  },
});

const updateDoc = writeTool({
  name: "update_document",
  description:
    "Corrige le classement d'un document : titre, type, domaine, nature du contrat (topic, null pour l'enlever), date, échéance (expires_at), résumé, private, et rattachement à un bien, un crédit ou un placement du membre (entity_type et entity_id ensemble ; les deux à null pour le détacher).",
  input: z.object({
    document_id: z.number().int(),
    title: z.string().min(1).max(255).optional(),
    kind: z.enum(KINDS).optional(),
    domain: z.enum(DOMAINS).optional(),
    topic: z.enum(TOPICS).nullable().optional(),
    doc_date: day.nullable().optional(),
    expires_at: day.nullable().optional(),
    summary: z.string().max(4000).nullable().optional(),
    entity_type: z.string().max(16).nullable().optional().describe("property (bien), loan (crédit) ou asset (placement) ; null pour détacher"),
    entity_id: z.string().max(64).nullable().optional().describe("Identifiant du bien, du crédit ou du placement, tel que get_wealth, get_property ou get_loan le donnent"),
    private: z.boolean().optional(),
  }),
  async describe({ userId }, i) {
    const d = await documentDetail(userId, i.document_id);
    if (!d) throw new ToolError(`Document n° ${i.document_id} introuvable`);
    const details: string[] = [];
    if (i.title !== undefined) details.push(change(tr("Titre"), d.title, i.title));
    // Type et domaine : identifiants du coffre, montrés tels quels.
    if (i.kind !== undefined) details.push(change(tr("Type"), d.kind, i.kind));
    if (i.domain !== undefined) details.push(change(tr("Domaine"), d.domain, i.domain));
    if (i.topic !== undefined) details.push(change(tr("Nature du contrat"), topicLabel(d.topic), topicLabel(i.topic)));
    if (i.doc_date !== undefined) details.push(change(tr("Date"), frDate(d.doc_date), frDate(i.doc_date)));
    if (i.expires_at !== undefined) details.push(change(tr("Échéance"), frDate(d.expires_at), frDate(i.expires_at)));
    if (i.summary !== undefined) details.push(tr("Résumé réécrit"));
    // Le rattachement se dit par le nom de ce qu'il désigne, contrôlé ici : un identifiant inconnu est refusé avant « Confirmer ».
    const attach = await attachmentOf(userId, i.entity_type, i.entity_id);
    if (attach) details.push(change(tr("Rattaché à"), attachedTo(d)?.full ?? "—", attach.full ?? "—"));
    if (i.private !== undefined) details.push(i.private ? tr("Visible par moi seul") : tr("Commun à la famille"));
    if (!details.length) throw new ToolError("Aucune modification demandée");
    return { label: tr("Modifier le document « {titre} »", { titre: d.title }), details };
  },
  async run({ userId }, i) {
    await updateDocument(userId, i.document_id, {
      title: i.title,
      kind: i.kind,
      domain: i.domain,
      topic: i.topic,
      docDate: i.doc_date,
      expiresAt: i.expires_at,
      summary: i.summary,
      entityType: i.entity_type,
      entityId: i.entity_id,
      private: i.private,
    });
    return "Fait : document mis à jour.";
  },
});

const listAgenda = readTool({
  name: "list_agenda",
  progress: tk("Lecture de l'échéancier…"),
  description:
    "Échéancier : tâches à faire (en retard comprises) et jalons saisis, plus les échéances calculées (mensualités et fins de crédits, fins de garantie, documents qui expirent, renouvellements de contrats, calendrier fiscal indicatif). Par défaut les 90 prochains jours. Les tâches sans date (due_date null) viennent à la fin, quel que soit l'horizon, dans l'ordre que le foyer leur a donné à l'écran.",
  input: z.object({ days: z.number().int().min(1).max(3650).optional().describe("Horizon en jours, défaut 90"), include_done: z.boolean().optional() }),
  async run({ userId }, f) {
    const from = today();
    return { from, to: plusDays(from, f.days ?? 90), entries: await agenda(userId, from, plusDays(from, f.days ?? 90), { includeDone: f.include_done }) };
  },
});

/** Un jalon sans date ne se verrait nulle part : l'outil le dit à l'IA, qui redemande la date. */
function datedMilestone(i: { kind?: "tache" | "jalon"; due_date?: string | null }) {
  if (i.kind === "jalon" && !i.due_date) throw new ToolError("Un jalon a besoin de sa date (due_date).");
}

const addTask = writeTool({
  name: "add_task",
  description: "Ajoute une tâche à faire (à cocher, récurrence possible) ou un jalon (date à retenir) dans l'échéancier.",
  input: z.object({
    kind: z.enum(["tache", "jalon"]).optional(),
    title: z.string().min(1).max(255),
    due_date: day.nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
    domain: z.enum(DOMAINS).optional(),
    entity_type: z.string().max(16).nullable().optional(),
    entity_id: z.string().max(64).nullable().optional(),
    amount: z.number().nullable().optional(),
    recurrence: z.enum(["mensuel", "trimestriel", "annuel"]).nullable().optional(),
    private: z.boolean().optional(),
  }),
  async describe(_ctx, i) {
    // Refusé avant la confirmation : l'assistant ne propose pas une action qui échouerait une fois confirmée.
    datedMilestone(i);
    return {
      label: i.kind === "jalon" ? tr("Ajouter le jalon « {titre} »", { titre: i.title }) : tr("Ajouter la tâche « {titre} »", { titre: i.title }),
      details: [
        field(tr("Date"), frDate(i.due_date)),
        ...(i.recurrence ? [field(tr("Récurrence"), recurrenceLabel(i.recurrence))] : []),
        ...(i.notes ? [i.notes.slice(0, 160)] : []),
        ...(i.private ? [tr("Visible par moi seul")] : []),
      ],
    };
  },
  async run({ userId }, i) {
    datedMilestone(i);
    const id = await createTask(userId, {
      kind: i.kind,
      title: i.title,
      dueDate: i.due_date,
      notes: i.notes,
      domain: i.domain,
      entityType: i.entity_type,
      entityId: i.entity_id,
      amount: i.amount,
      recurrence: i.recurrence,
      private: i.private,
      source: "assistant",
    });
    return `Fait : ajouté à l'échéancier (n° ${id}).`;
  },
});

const completeTask = writeTool({
  name: "complete_task",
  description: "Coche (done=true) ou décoche une tâche de l'échéancier (id = champ id de list_agenda). Une tâche récurrente cochée crée la suivante.",
  input: z.object({ task_id: z.number().int(), done: z.boolean() }),
  async describe({ userId }, i) {
    const t = await one<{ title: string; due_date: string | null; recurrence: string | null }>(
      "SELECT title, due_date, recurrence FROM agenda_items WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)",
      [i.task_id, userId],
    );
    if (!t) throw new ToolError("Tâche introuvable");
    return {
      label: i.done ? tr("Cocher « {titre} »", { titre: t.title }) : tr("Décocher « {titre} »", { titre: t.title }),
      details: [field(tr("Échéance"), frDate(t.due_date)), ...(i.done && t.recurrence ? [tr("Prochaine occurrence créée ({recurrence})", { recurrence: recurrenceLabel(t.recurrence) })] : [])],
    };
  },
  async run({ userId }, i) {
    const r = await setTaskDone(userId, i.task_id, i.done);
    return `Fait${r.next ? ` (occurrence suivante n° ${r.next})` : ""}.`;
  },
});

/** Une ligne saisie de l'échéancier, vue par ce membre. */
type TaskRow = { id: number; kind: string; title: string; notes: string | null; due_date: string | null; domain: string; amount: number | null; recurrence: string | null; owner_user_id: number | null };
const TASK_COLS = "a.id, a.kind, a.title, a.notes, a.due_date, a.domain, a.amount, a.recurrence, a.owner_user_id";
const repeats = (r: string | null | undefined) => (r ? recurrenceLabel(r) : tr("une fois"));
const kindName = (k: string) => (k === "jalon" ? tr("Date à retenir") : tr("Tâche à faire"));

const updateTaskTool = writeTool({
  name: "update_task",
  description:
    "Corrige une ligne saisie de l'échéancier, tâche ou jalon (task_id = champ id de list_agenda) : intitulé, date (due_date null : la tâche passe dans « Sans date »), notes, domaine, récurrence, montant, nature, visibilité. Seuls les champs donnés changent. Une échéance calculée (crédit, garantie, document, contrat, impôts) n'a pas d'id : elle se corrige dans son écran.",
  input: z.object({
    task_id: z.number().int(),
    title: z.string().min(1).max(255).optional(),
    due_date: day.nullable().optional().describe("null retire la date"),
    notes: z.string().max(2000).nullable().optional().describe("null efface les notes"),
    domain: z.enum(DOMAINS).optional(),
    recurrence: z.enum(["mensuel", "trimestriel", "annuel"]).nullable().optional().describe("null : une fois"),
    amount: z.number().nullable().optional(),
    kind: z.enum(["tache", "jalon"]).optional(),
    private: z.boolean().optional().describe("true : visible du seul membre ; false : de tout le foyer"),
  }),
  async describe({ userId }, i) {
    const t = await one<TaskRow>(`SELECT ${TASK_COLS} FROM agenda_items a WHERE a.id = ? AND (a.owner_user_id IS NULL OR a.owner_user_id = ?)`, [i.task_id, userId]);
    if (!t) throw new ToolError("Tâche introuvable");
    checkTask(i.kind ?? t.kind, i.due_date === undefined ? t.due_date : i.due_date);
    const details: string[] = [];
    if (i.title !== undefined && i.title !== t.title) details.push(field(tr("Intitulé"), i.title));
    if (i.kind !== undefined && i.kind !== t.kind) details.push(change(tr("Nature"), kindName(t.kind), kindName(i.kind)));
    if (i.due_date !== undefined && i.due_date !== t.due_date) details.push(change(tr("Date"), frDate(t.due_date), frDate(i.due_date)));
    if (i.recurrence !== undefined && i.recurrence !== t.recurrence) details.push(change(tr("Récurrence"), repeats(t.recurrence), repeats(i.recurrence)));
    if (i.domain !== undefined && i.domain !== t.domain) details.push(change(tr("Domaine"), DOMAIN_LABELS[t.domain] ?? t.domain, DOMAIN_LABELS[i.domain] ?? i.domain));
    if (i.amount !== undefined && i.amount !== (t.amount == null ? null : Number(t.amount))) details.push(change(tr("Montant"), t.amount == null ? "—" : money(Number(t.amount)), i.amount == null ? "—" : money(i.amount)));
    if (i.notes !== undefined && (i.notes || null) !== (t.notes || null)) details.push(i.notes ? field(tr("Notes"), i.notes) : tr("Notes effacées"));
    if (i.private !== undefined && i.private !== (t.owner_user_id != null)) details.push(i.private ? tr("Visible par moi seul") : tr("Visible par tout le foyer"));
    if (!details.length) throw new ToolError("Rien à changer : la ligne est déjà ainsi.");
    return { label: tr("Modifier « {titre} »", { titre: t.title }), details };
  },
  async run({ userId }, i) {
    await updateTask(userId, i.task_id, { title: i.title, dueDate: i.due_date, notes: i.notes === undefined ? undefined : i.notes || null, domain: i.domain, recurrence: i.recurrence, amount: i.amount, kind: i.kind, private: i.private });
    return "Fait : ligne de l'échéancier mise à jour.";
  },
});

const deleteTaskTool = writeTool({
  name: "delete_task",
  description:
    "Supprime une ou plusieurs lignes saisies de l'échéancier, tâches ou jalons (task_ids = champs id de list_agenda). Définitif : pour une tâche qui est faite, préférer complete_task, qui la garde trente jours dans « Fait récemment ». Une échéance calculée n'a pas d'id et ne se supprime pas.",
  input: z.object({ task_ids: z.array(z.number().int().positive()).min(1).max(50) }),
  async describe({ userId }, i) {
    const ids = [...new Set(i.task_ids)];
    const rows = await q<TaskRow>(`SELECT ${TASK_COLS} FROM agenda_items a WHERE a.id IN (${ids.map(() => "?").join(", ")}) AND (a.owner_user_id IS NULL OR a.owner_user_id = ?) ORDER BY a.id`, [...ids, userId]);
    if (rows.length !== ids.length) throw new ToolError("Tâche introuvable");
    return {
      label: rows.length === 1 ? tr("Supprimer « {titre} »", { titre: rows[0].title }) : tn("Supprimer {n} ligne de l'échéancier", "Supprimer {n} lignes de l'échéancier", rows.length),
      details: [...rows.map((r) => (rows.length === 1 ? field(kindName(r.kind), frDate(r.due_date)) : field(r.title, frDate(r.due_date)))), tr("Une suppression ne s'annule pas.")],
    };
  },
  async run({ userId }, i) {
    const { n } = await bulkTasks(userId, i.task_ids, { action: "supprimer" });
    return `Fait : ${n} ligne${n > 1 ? "s" : ""} supprimée${n > 1 ? "s" : ""} de l'échéancier.`;
  },
});

const deleteDoc = writeTool({
  name: "delete_document",
  description:
    "Supprime définitivement un document du coffre, fichier compris : un doublon, un fichier déposé par erreur, un document qui ne concerne pas le foyer. " +
    "Seuls le document et son fichier partent : ce que Pécule y a déjà lu et rangé dans ses écrans (impôts, bulletins, biens, crédits, engagements du budget…) n'est pas retiré. " +
    "Devant deux documents qui se ressemblent, lire les deux (get_document) avant de dire lequel est la copie. Une facture se supprime par delete_invoice.",
  input: z.object({ document_id: z.number().int() }),
  async describe({ userId }, i) {
    const d = await documentDetail(userId, i.document_id);
    if (!d) throw new ToolError(`Document n° ${i.document_id} introuvable`);
    const attached = attachedTo(d)?.full;
    return {
      label: tr("Supprimer le document « {titre} »", { titre: d.title }),
      details: [
        `${KIND_LABELS[d.kind] ?? d.kind} · ${frDate(d.doc_date)}`,
        ...(attached ? [`${tr("Rattaché à")} : ${attached}`] : []),
        tr("Ce que Pécule y a lu reste dans tes écrans"),
        tr("Suppression définitive, fichier compris"),
      ],
    };
  },
  async run({ userId }, i) {
    const d = await documentDetail(userId, i.document_id);
    if (!d) throw new ToolError(`Document n° ${i.document_id} introuvable`);
    await deleteDocument(userId, i.document_id);
    return `Fait : document n° ${i.document_id} (« ${d.title} ») supprimé du coffre, fichier compris.`;
  },
});

export const documentsTools = [searchDocs, getDoc, listAgenda, updateDoc, deleteDoc, addTask, completeTask, updateTaskTool, deleteTaskTool];
