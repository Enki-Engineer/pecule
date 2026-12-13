import { useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, ExternalLink, Link2, Pencil, Scale, Sparkles, TableProperties, Trash2 } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api, invalidateDocuments, useAttachTargets, useDocument, useMe, type AttachTargets, type DocDetail, type DocSummary } from "../api.ts";
import { Card, ErrorBox, Field, RowChevron, Sheet, SheetActions, Spinner, sheetCancel, sheetSubmit, type SheetSiblings } from "./ui.tsx";
import { dateFr } from "../format.ts";
import { DOMAIN_LABELS, KIND_LABELS, TOPIC_LABELS, attachOf, attachValue, attachedTo, entityPath, fileWeight } from "../../lib/documents.ts";
import { textLength } from "../../lib/vault.ts";
import { CONTRACT_KINDS, OFFER_KINDS } from "../../lib/contracts.ts";
import { flashDrop, watchBatch } from "../reading.ts";
import { ReadRing } from "./Reading.tsx";
import { useAssistantEntity } from "../assistantContext.ts";
import { askAssistant } from "../assistantBus.ts";
import { FilePreview } from "./FilePreview.tsx";
import { DocIcon } from "./DocIcon.tsx";
import { locale, t, tn } from "../../lib/i18n.ts";
import { ask } from "./Ask.tsx";

/*
 * La fiche d'un document du coffre. Son titre est celui du document ; ce qu'on en fait — l'ouvrir, le corriger, le
 * supprimer — est en haut, au-dessus de l'aperçu : sous lui, il fallait défiler, et la molette posée sur l'aperçu
 * fait défiler le fichier, pas la fiche. Elle dit à quoi le document est rattaché et d'où vient son fichier, et mène
 * au document d'avant et à celui d'après dans la liste d'où elle vient, sans se fermer.
 */

const today = () => new Date().toLocaleDateString("sv-SE");
const DOMAINS = Object.entries(DOMAIN_LABELS);

/** Types de documents dont Pécule sait tirer des données (import massif) ; hors démo. */
const EXTRACTABLE = new Set(["bulletin", "avis_impot", "taxe_fonciere", "pret", "acte", "bail", "releve", "assurance", "contrat"]);
/** Une offre se compare au contrat en cours ; un contrat en cours, à l'offre qu'on joint à la demande. */
const OFFERS = new Set<string>(OFFER_KINDS);
const CONTRACTS = new Set<string>(CONTRACT_KINDS);

/** « Texte extrait (412 caractères) », « (3 k caractères) » : jamais « 0 k » pour un texte court. */
function extracted(chars: number): string {
  const { n, kilo } = textLength(chars);
  return kilo ? t("Texte extrait ({n} k caractères)", { n }) : tn("Texte extrait ({n} caractère)", "Texte extrait ({n} caractères)", n, { n });
}

/** « 412 octets », « 87 ko », « 2,4 Mo » : le poids d'un fichier, écrit comme la langue du membre écrit un nombre. */
function weight(bytes: number): string {
  const { n, unit } = fileWeight(bytes);
  const written = n.toLocaleString(locale());
  return unit === "o" ? tn("{n} octet", "{n} octets", n, { n: written }) : unit === "ko" ? t("{n} ko", { n: written }) : t("{n} Mo", { n: written });
}

/** Type, domaine, nature, date, « privé » : la ligne qui situe le document, sous son icône. */
function whereItSits(d: DocSummary): string {
  return [DOMAIN_LABELS[d.domain] ?? d.domain, d.topic ? TOPIC_LABELS[d.topic] : null, d.doc_date ? dateFr(d.doc_date) : null, d.owner_user_id != null ? t("Privé") : null].filter(Boolean).join(" · ");
}

/** Ce qui situe le document : son type et son icône, son échéance, ce à quoi il est rattaché, son résumé. */
function DocumentHead({ d }: { d: DocSummary }) {
  const attached = attachedTo(d);
  const path = attached ? entityPath(d.entity_type, d.entity_id) : null;
  const line = "mt-3 flex items-center gap-2 text-sm";
  return (
    <Card className="mb-3 p-4">
      <div className="flex items-center gap-3">
        <DocIcon kind={d.kind} mime={d.file_mime} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold" data-doc-kind>
            {KIND_LABELS[d.kind] ?? d.kind}
          </div>
          <div className="mt-0.5 text-sm text-muted">{whereItSits(d)}</div>
        </div>
      </div>
      {d.expires_at && (
        <div className={clsx(line, d.expires_at >= today() ? "text-accent" : "text-warn")}>
          <CalendarClock size={15} className="shrink-0" />
          {d.expires_at >= today() ? t("Échéance le {date}", { date: dateFr(d.expires_at) }) : t("Échu depuis le {date}", { date: dateFr(d.expires_at) })}
        </div>
      )}
      {attached &&
        (path ? (
          <Link to={path} data-doc-attached className={clsx(line, "group -mx-2 rounded-lg px-2 py-1.5 hover:bg-bg")}>
            <Link2 size={15} className="shrink-0 text-muted" aria-hidden />
            <span className="shrink-0 text-muted">{t("Rattaché à")}</span>
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{attached.full}</span>
            <RowChevron />
          </Link>
        ) : (
          <div data-doc-attached className={line}>
            <Link2 size={15} className="shrink-0 text-muted" aria-hidden />
            <span className="shrink-0 text-muted">{t("Rattaché à")}</span>
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{attached.full}</span>
          </div>
        ))}
      {d.summary && <p className="mt-3 text-sm leading-relaxed">{d.summary}</p>}
    </Card>
  );
}

/** D'où vient le fichier : son nom, son poids, le jour où il est entré au coffre, l'import qui l'a apporté. */
function FileLine({ d }: { d: DocDetail }) {
  const added = d.created_at ? dateFr(d.created_at.slice(0, 10)) : null;
  const batch = d.batch ?? null;
  return (
    <p className="mb-3 px-1 text-[12.5px] leading-relaxed text-muted [overflow-wrap:anywhere]" data-doc-file>
      {[d.has_file ? d.file_name : null, d.has_file && d.file_size != null ? weight(d.file_size) : null, added ? t("Ajouté le {date}", { date: added }) : null].filter(Boolean).join(" · ")}
      {batch && (
        <>
          {" · "}
          <Link to={`/documents?lot=${batch.id}`} className="font-medium text-accent underline-offset-2 hover:underline">
            {t("Import « {nom} »", { nom: batch.name })}
          </Link>
        </>
      )}
    </p>
  );
}

/**
 * `seed` : ce que la liste sait déjà du document — son titre et ce qui le situe s'affichent sans attendre le détail.
 * `around` : ses voisins dans la liste (`neighbours`) ; nul quand il a été ouvert d'ailleurs.
 */
export function DocumentSheet({ id, onClose, seed, around }: { id: number; onClose: () => void; seed?: DocSummary | null; around?: SheetSiblings | null }) {
  const qc = useQueryClient();
  const detail = useDocument(id);
  const me = useMe();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [showText, setShowText] = useState(false);
  // La fiche reste ouverte d'un document à l'autre : ce qu'on y avait déplié ne suit pas.
  const [shown, setShown] = useState(id);
  if (shown !== id) {
    setShown(id);
    setEditing(false);
    setShowText(false);
  }
  // Et elle se relit depuis le haut : le document suivant ne s'ouvre pas au milieu de son texte.
  const top = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    top.current?.closest(".sheet-body")?.scrollTo({ top: 0 });
  }, [id, editing]);

  const d = detail.data?.id === id ? detail.data : undefined;
  const head = d ?? (seed?.id === id ? seed : undefined);

  // Lecture du document par l'extracteur de son type : la proposition se relit dans le lot ouvert pour lui.
  const [extracting, setExtracting] = useState(false);
  async function extract() {
    if (extracting) return;
    setExtracting(true);
    // Le même signe qu'un dépôt : c'est pris, et la lecture se suit sur l'écran de l'import, puis d'où qu'on soit.
    flashDrop();
    try {
      const r = await api<{ batchId: number }>("/imports/from-document", { method: "POST", json: { documentId: id } });
      watchBatch(r.batchId);
      navigate(`/documents?lot=${r.batchId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Lecture impossible"));
    } finally {
      setExtracting(false);
    }
  }
  useAssistantEntity(d ? { type: "document", id: String(d.id), label: `${t("Document")} · ${d.title}` } : null);

  async function call(path: string, init: Parameters<typeof api>[1], ok?: string) {
    try {
      await api(path, init);
      await invalidateDocuments(qc);
      if (ok) toast.success(ok);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
      return false;
    }
  }

  async function remove() {
    if (!(await ask(t("Supprimer ce document et son fichier ?"), { action: t("Supprimer"), danger: true }))) return;
    if (await call(`/documents/${id}`, { method: "DELETE" }, t("Document supprimé"))) onClose();
  }

  const quiet = "press flex min-w-0 flex-auto items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold disabled:opacity-70";
  return (
    <Sheet
      open
      onClose={onClose}
      back={editing && d ? () => setEditing(false) : undefined}
      title={editing && d ? t("Modifier") : (head?.title ?? t("Document"))}
      wrapTitle={!editing}
      siblings={editing ? null : around}
    >
      <div ref={top} />
      {detail.error && <ErrorBox error={detail.error} />}
      {editing && d ? (
        <EditDocument key={d.id} d={d} isMine={d.owner_user_id === me.data?.user?.id} onDone={() => setEditing(false)} onSave={(body) => call(`/documents/${id}`, { method: "PATCH", json: body }, t("Document mis à jour"))} />
      ) : (
        <>
          {head && <DocumentHead d={head} />}
          {!d ? (
            !detail.error && <Spinner />
          ) : (
            <>
              <div className="mb-2 flex gap-2" data-doc-actions>
                {d.has_file ? (
                  <a href={`/api/documents/${id}/file`} target="_blank" rel="noreferrer" className="press flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-accent py-3 font-semibold text-white">
                    <ExternalLink size={17} className="shrink-0" /> {t("Ouvrir")}
                  </a>
                ) : null}
                <button type="button" onClick={() => setEditing(true)} className="press flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-card py-3 font-semibold ring-1 ring-line">
                  <Pencil size={16} className="shrink-0" /> {t("Modifier")}
                </button>
                <button type="button" onClick={remove} aria-label={t("Supprimer le document")} title={t("Supprimer le document")} className="press grid w-12 shrink-0 place-items-center rounded-xl bg-card text-muted ring-1 ring-line hover:text-neg">
                  <Trash2 size={17} />
                </button>
              </div>
              <div className="mb-3 flex flex-wrap gap-2" data-doc-more>
                {d.has_file && EXTRACTABLE.has(d.kind) && !me.data?.user?.demo && (
                  <button type="button" onClick={extract} disabled={extracting} className={clsx(quiet, "bg-card ring-1 ring-line")}>
                    {extracting ? <ReadRing className="size-4 shrink-0 text-accent" /> : <TableProperties size={16} className="shrink-0" />} {t("Extraire les données vers mes écrans")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => askAssistant(t("Résume le document n° {id} « {titre} » et dis-moi ce que je dois retenir ou faire.", { id: d.id, titre: d.title }))}
                  className={clsx(quiet, "bg-accent-soft text-accent")}
                >
                  <Sparkles size={16} className="shrink-0" /> {t("Demander à l'assistant")}
                </button>
                {(OFFERS.has(d.kind) || CONTRACTS.has(d.kind)) && (
                  <button
                    type="button"
                    onClick={() =>
                      askAssistant(
                        OFFERS.has(d.kind)
                          ? t("Compare l'offre du document n° {id} « {titre} » à mon contrat actuel et dis-moi laquelle est la plus avantageuse.", { id: d.id, titre: d.title })
                          : t("Compare mon contrat du document n° {id} « {titre} » à l'offre que je te joins et dis-moi laquelle est la plus avantageuse.", { id: d.id, titre: d.title }),
                      )
                    }
                    title={OFFERS.has(d.kind) ? undefined : t("Joins le devis à ta demande (trombone) avant de l'envoyer.")}
                    className={clsx(quiet, "bg-card ring-1 ring-line")}
                  >
                    <Scale size={16} className="shrink-0" /> {OFFERS.has(d.kind) ? t("Comparer à mon contrat actuel") : t("Comparer à une offre")}
                  </button>
                )}
              </div>

              {d.facts.length > 0 && (
                <Card className="mb-3 divide-y divide-line">
                  {d.facts.map((f, i) => (
                    <div key={i} className="flex justify-between gap-4 px-4 py-2 text-sm">
                      <span className="text-muted">{f.label}</span>
                      <span className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{f.value}</span>
                    </div>
                  ))}
                </Card>
              )}

              <FileLine d={d} />
              {d.has_file && d.file_mime ? <FilePreview url={`/api/documents/${id}/file`} mime={d.file_mime} /> : null}

              {d.text && (
                <section className="mb-2">
                  <button type="button" onClick={() => setShowText((s) => !s)} className="px-1 text-[12.5px] font-medium text-muted">
                    {showText ? t("Masquer le texte") : extracted(d.text_length)}
                  </button>
                  {showText && <pre className="card mt-1.5 max-h-96 overflow-y-auto whitespace-pre-wrap p-4 font-sans text-xs leading-relaxed">{d.text}</pre>}
                </section>
              )}
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

/**
 * Le choix de ce à quoi le document est rattaché : rien, ou un bien, un crédit, un placement que le membre voit.
 * Un rattachement en place qui n'est pas dans ces listes — la retraite, les projections — reste proposé tel quel.
 */
function AttachSelect({ d, value, onChange, className }: { d: DocDetail; value: string; onChange: (v: string) => void; className: string }) {
  const targets = useAttachTargets();
  const { properties = [], loans = [], assets = [] } = targets.data ?? {};
  const current = attachValue(d.entity_type, d.entity_id);
  const options = [...properties.map((p) => `property:${p.id}`), ...loans.map((l) => `loan:${l.id}`), ...assets.map((a) => `asset:${a.id}`)];
  // Rien à choisir, et rien en place : le foyer n'a ni bien, ni crédit, ni placement.
  if (targets.data && options.length === 0 && !current) return null;
  return (
    <label className="block">
      <span className="px-1 text-xs text-muted">{t("Rattaché à")}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("Rattaché à")} data-doc-attach className={className}>
        <option value="">{t("Rien##rattachement")}</option>
        {current && !options.includes(current) && <option value={current}>{attachedTo(d)?.full ?? t("Rattachement actuel")}</option>}
        <AttachGroups targets={targets.data} />
      </select>
    </label>
  );
}

/**
 * Ce à quoi un document peut être rattaché, en groupes d'une liste de choix : les biens, les crédits et les
 * placements que le membre voit. La fiche d'un document et la correction de plusieurs (`BulkEditSheet`) proposent
 * les mêmes, sous les mêmes valeurs (`property:3`, lues par `attachOf`).
 */
export function AttachGroups({ targets }: { targets: AttachTargets | undefined }) {
  const { properties = [], loans = [], assets = [] } = targets ?? {};
  return (
    <>
      {properties.length > 0 && (
        <optgroup label={t("Immobilier")}>
          {properties.map((p) => (
            <option key={p.id} value={`property:${p.id}`}>
              {p.city ? `${p.name} · ${p.city}` : p.name}
            </option>
          ))}
        </optgroup>
      )}
      {loans.length > 0 && (
        <optgroup label={t("Crédits")}>
          {loans.map((l) => (
            <option key={l.id} value={`loan:${l.id}`}>
              {l.name}
            </option>
          ))}
        </optgroup>
      )}
      {assets.length > 0 && (
        <optgroup label={t("Placements")}>
          {assets.map((a) => (
            <option key={a.id} value={`asset:${a.id}`}>
              {a.institution ? `${a.name} · ${a.institution}` : a.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}

function EditDocument({ d, isMine, onDone, onSave }: { d: DocDetail; isMine: boolean; onDone: () => void; onSave: (body: unknown) => Promise<boolean> }) {
  const [title, setTitle] = useState(d.title);
  const [kind, setKind] = useState(d.kind);
  const [domain, setDomain] = useState(d.domain);
  const [topic, setTopic] = useState(d.topic ?? "");
  const [docDate, setDocDate] = useState(d.doc_date ?? "");
  const [expires, setExpires] = useState(d.expires_at ?? "");
  const [summary, setSummary] = useState(d.summary ?? "");
  const [priv, setPriv] = useState(d.owner_user_id != null);
  const attachedNow = attachValue(d.entity_type, d.entity_id);
  const [attach, setAttach] = useState(attachedNow);
  const select = "card block w-full px-4 py-3 text-[16px] outline-none";
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        // Le rattachement ne part que s'il a changé : celui qu'on ne touche pas — la retraite d'un ancien document — reste.
        const target = attachOf(attach);
        const moved = attach === attachedNow ? {} : { entityType: target?.entityType ?? null, entityId: target?.entityId ?? null };
        const ok = await onSave({ title, kind, domain, topic: topic || null, docDate: docDate || null, expiresAt: expires || null, summary: summary || null, private: priv, ...moved });
        if (ok) onDone();
      }}
    >
      <Field label={t("Titre")} value={title} onChange={setTitle} text />
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Type")}</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t("Type de document")} className={select}>
          {Object.entries(KIND_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Domaine")}</span>
        <select value={domain} onChange={(e) => setDomain(e.target.value)} aria-label={t("Domaine")} className={select}>
          {DOMAINS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="px-1 text-xs text-muted">{t("Nature du contrat")}</span>
        <select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label={t("Nature du contrat")} className={select}>
          <option value="">{t("Aucune##nature du contrat")}</option>
          {Object.entries(TOPIC_LABELS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <AttachSelect d={d} value={attach} onChange={setAttach} className={select} />
      <div className="grid grid-cols-2 gap-2">
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Date")}</span>
          <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="w-full bg-transparent text-[16px] outline-none" />
        </label>
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Échéance")}</span>
          <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="w-full bg-transparent text-[16px] outline-none" />
        </label>
      </div>
      <label className="card block px-4 py-3">
        <span className="block text-xs text-muted">{t("Résumé")}</span>
        <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} className="w-full resize-none bg-transparent text-[15px] outline-none" />
      </label>
      {(isMine || d.owner_user_id == null) && (
        <label className="card flex items-center justify-between px-4 py-3 text-[15px]">
          {t("Visible par moi seul")}
          <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
        </label>
      )}
      <SheetActions>
        <button type="button" onClick={onDone} className={sheetCancel}>
          {t("Annuler")}
        </button>
        <button type="submit" className={sheetSubmit}>
          {t("Enregistrer")}
        </button>
      </SheetActions>
    </form>
  );
}
