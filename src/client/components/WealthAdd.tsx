import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, Coins, FolderUp, Landmark, PenLine, PiggyBank, Plus, Trash2, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api, useAiReady, useDemo, useLoans, useMe, type Asset, type Loan, type Wealth } from "../api.ts";
import { PROPERTY_KINDS, useProperties, type PropertyDetail } from "../api-situation.ts";
import { ask } from "./Ask.tsx";
import { EmptyAction, EmptyState } from "./EmptyState.tsx";
import { Field, Segmented, Sheet } from "./ui.tsx";
import { dateFr, money, moneySymbol } from "../format.ts";
import { useModulesOff } from "../modules.ts";
import { CATEGORY } from "../wealth.ts";
import { pathEnabled } from "../../lib/modules.ts";
import { LOAN_LIMITS, addMonths, formatDuration, monthlyPayment } from "../../lib/loans.ts";
import { PROPERTY_KIND_IDS, defaultShare, percentOfShare, shareFromPercent } from "../../lib/properties.ts";
import { t } from "../../lib/i18n.ts";

/*
 * Ajouter au patrimoine, à la main : un livret ou un placement, un bien immobilier, un crédit. « Ajouter » demande
 * d'abord quoi, puis ouvre la feuille qui convient ; les mêmes feuilles servent à corriger et à retirer, depuis la
 * fiche d'un bien ou d'un crédit. Rien ici ne dépend d'une IA : déposer un document est une autre voie, proposée
 * à côté.
 */

export type AddKind = "choix" | "placement" | "bien" | "credit";

/** Un montant saisi (« 1 234,50 ») : null s'il est vide, NaN s'il n'en est pas un. */
export const amount = (text: string): number | null => (text.trim() === "" ? null : Number(text.replace(/\s/g, "").replace(",", ".")));
export const filled = (v: number | null): v is number => v != null && !Number.isNaN(v);
export const str = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));

/** Ce que ces feuilles changent se lit sur plusieurs écrans : patrimoine, biens, crédits, impôts (taxes foncières). */
export function refreshWealth(qc: QueryClient) {
  return Promise.all(["wealth", "properties", "property", "loans", "loan", "taxes", "goals"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export const submit = "press mt-4 w-full rounded-xl bg-accent py-3.5 font-semibold text-white disabled:opacity-40";
export const remove = "mt-1 flex w-full items-center justify-center gap-1.5 py-2.5 text-sm text-neg";

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="card block px-4 py-3">
      <span className="block text-xs text-muted">{label}</span>
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className="tnum w-full bg-transparent text-[16px] font-medium outline-none" />
    </label>
  );
}

export function Pills<T extends string>({ value, options, onChange, label }: { value: T | ""; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={clsx("press rounded-full px-3 py-2 text-sm font-medium", value === o.value ? "bg-accent text-white" : "bg-card ring-1 ring-line")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Hint = ({ children }: { children: ReactNode }) => <p className="px-1 text-xs leading-relaxed text-muted">{children}</p>;

/** À qui est le bien ou le crédit, et pour quelle part il compte : un foyer de plusieurs membres choisit ; seul, on ne donne que sa part. */
function OwnerFields({ shared, share, onChange }: { shared: boolean; share: string; onChange: (shared: boolean, share: string) => void }) {
  const several = useMe().data?.user?.several === true;
  // Changer de propriétaire propose la part qui va avec, tant que la part n'a pas été saisie.
  const pick = (next: boolean) => onChange(next, share === percentOfShare(defaultShare(shared)) ? percentOfShare(defaultShare(next)) : share);
  return (
    <>
      {several && (
        <Segmented
          value={shared ? "commun" : "moi"}
          onChange={(v) => pick(v === "commun")}
          options={[
            { value: "commun", label: t("Commun au foyer") },
            { value: "moi", label: t("À moi seul") },
          ]}
        />
      )}
      <Field label={shared ? t("Part comptée pour chacun (%)") : t("Ta part (%)")} value={share} onChange={(v) => onChange(shared, v)} />
      <Hint>{shared ? t("50 pour un couple qui possède à parts égales : chacun voit sa moitié dans son patrimoine.") : t("100 s'il est à toi en entier ; moins si tu le partages avec quelqu'un qui n'est pas dans ce Pécule.")}</Hint>
    </>
  );
}

/** Ni placement, ni bien, ni crédit, ni crypto : il n'y a encore que les comptes de la banque, s'il y en a. */
export const nothingYet = (w: Wealth) => !w.assets.length && !w.loans.length && !w.crypto.positions.length;

/** Le patrimoine qui commence : ce qui s'y ajoute, à la main ou par un document. */
export function WealthEmpty({ onAdd }: { onAdd: () => void }) {
  return (
    <EmptyState
      icon={Landmark}
      title={t("Ajoute ce que tu possèdes, et ce que tu dois")}
      actions={<EmptyAction icon={Plus} label={t("Ajouter")} onClick={onAdd} />}
      docs={t("Un acte, un tableau d'amortissement, le relevé d'un placement : Pécule le lit et te propose ce qu'il y trouve.")}
      help="placements"
    >
      {t("Livrets et placements, biens immobiliers, crédits : chacun se saisit en quelques champs et entre dans ton patrimoine net. Les comptes reliés à ta banque y sont d'eux-mêmes.")}
    </EmptyState>
  );
}

/* ---------- Le choix ---------- */

export function Choice({ icon: Icon, title, hint, onClick, id }: { icon: LucideIcon; title: string; hint: string; onClick: () => void; id: string }) {
  return (
    <button type="button" onClick={onClick} data-add={id} className="press card flex w-full items-center gap-3 p-3.5 text-left">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
        <Icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{title}</span>
        <span className="block text-[13px] leading-snug text-muted">{hint}</span>
      </span>
      <ChevronRight size={17} className="shrink-0 text-muted" />
    </button>
  );
}

function AddChoice({ onPick, onClose }: { onPick: (k: AddKind) => void; onClose: () => void }) {
  const navigate = useNavigate();
  const off = useModulesOff();
  const demo = useDemo();
  const admin = useMe().data?.user?.admin === true;
  const ai = useAiReady();
  const go = (to: string) => {
    onClose();
    navigate(to, { viewTransition: true });
  };
  return (
    <Sheet open onClose={onClose} title={t("Ajouter à ton patrimoine")}>
      <div className="space-y-2">
        <Choice id="placement" icon={PiggyBank} title={t("Un livret ou un placement")} hint={t("Livret, assurance vie, PEA, épargne salariale, avec une valeur que tu tiens à jour.")} onClick={() => onPick("placement")} />
        {pathEnabled("/immobilier", off) && <Choice id="bien" icon={Building2} title={t("Un bien immobilier")} hint={t("Résidence ou location : sa valeur, ta part, ses crédits.")} onClick={() => onPick("bien")} />}
        <Choice id="credit" icon={Landmark} title={t("Un crédit")} hint={t("Capital, taux, durée : Pécule calcule l'échéancier et ce qu'il te reste à rembourser.")} onClick={() => onPick("credit")} />
        {pathEnabled("/patrimoine/crypto", off) && <Choice id="crypto" icon={Coins} title={t("De la crypto")} hint={t("Un portefeuille par son adresse, un exchange, ou l'export d'une appli.")} onClick={() => go("/patrimoine/crypto")} />}
        {!demo && <Choice id="compte" icon={PenLine} title={t("Un compte tenu à la main")} hint={t("Espèces, ou le compte d'une banque que tu ne relies pas.")} onClick={() => go("/reglages/connexions?c=manuel")} />}
        {ai === true && <Choice id="document" icon={FolderUp} title={t("Déposer un document")} hint={t("Acte, tableau d'amortissement, relevé d'un placement : Pécule le lit et te propose ce qu'il y trouve.")} onClick={() => go("/documents")} />}
      </div>
      {ai === false && (
        <p className="mt-4 px-1 text-[13px] leading-relaxed text-muted">
          {t("Pécule sait aussi lire un acte, un tableau d'amortissement ou un relevé, avec une IA : ton foyer n'en a pas encore branché.")}{" "}
          <button type="button" onClick={() => go(admin && !demo ? "/reglages/ia?c=ia" : "/manuel/brancher-ia")} className="font-medium text-accent">
            {admin && !demo ? t("Brancher une IA") : t("En savoir plus")}
          </button>
        </p>
      )}
    </Sheet>
  );
}

/* ---------- Un livret ou un placement ---------- */

type AssetCategory = "epargne" | "placement" | "immobilier" | "autre";

function AssetAddSheet({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const off = useModulesOff();
  // Un bien immobilier a sa fiche : il ne se saisit ici que si le foyer a retiré l'écran Immobilier.
  const categories: AssetCategory[] = pathEnabled("/immobilier", off) ? ["epargne", "placement", "autre"] : ["epargne", "placement", "immobilier", "autre"];
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AssetCategory>("epargne");
  const [value, setValue] = useState("");
  const [institution, setInstitution] = useState("");
  const v = amount(value);
  const valid = !!name.trim() && filled(v);

  async function add() {
    try {
      await api("/assets", { method: "POST", json: { name: name.trim(), category, value: v, institution: institution.trim() || null } });
      await refreshWealth(qc);
      toast.success(t("Placement ajouté"));
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Ajout impossible"));
    }
  }

  return (
    <Sheet open onClose={onClose} title={t("Ajouter un placement")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void add();
        }}
      >
        <Field label={t("Nom")} value={name} onChange={setName} text placeholder={t("Livret A, PEL, assurance vie…")} />
        <Pills label={t("Poche")} value={category} onChange={setCategory} options={categories.map((c) => ({ value: c, label: CATEGORY[c].label }))} />
        <Field label={t("Valeur actuelle ({devise})", { devise: moneySymbol() })} value={value} onChange={setValue} />
        <Field label={t("Établissement (facultatif)")} value={institution} onChange={setInstitution} text />
        <button type="submit" disabled={!valid} className={submit}>
          {t("Ajouter")}
        </button>
      </form>
    </Sheet>
  );
}

/** Retirer un placement saisi à la main, après une question : ce qui a déjà été relevé reste dans la courbe. */
export function RemoveAsset({ asset, onDone }: { asset: Asset; onDone: () => void }) {
  const qc = useQueryClient();
  async function run() {
    if (!(await ask(t("Retirer « {nom} » ? Il ne compte plus dans ton patrimoine. Les valeurs déjà relevées restent dans la courbe.", { nom: asset.name }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    try {
      await api(`/assets/${asset.id}`, { method: "DELETE" });
      await refreshWealth(qc);
      toast.success(t("Placement retiré"));
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Retrait impossible##patrimoine"));
    }
  }
  return (
    <button type="button" onClick={run} className={remove}>
      <Trash2 size={15} /> {t("Retirer ce placement")}
    </button>
  );
}

/* ---------- Un bien immobilier ---------- */

/** Ajouter un bien, ou corriger sa fiche (`detail`). */
export function PropertySheet({ detail, onClose, onRemoved }: { detail?: PropertyDetail | null; onClose: () => void; onRemoved?: () => void }) {
  const qc = useQueryClient();
  const several = useMe().data?.user?.several === true;
  const p = detail?.property;
  const f = detail?.figures;
  const list = useProperties().data;
  const loans = useLoans().data?.loans ?? [];
  // Un placement « immobilier » déjà saisi : le bien peut le reprendre au lieu de compter deux fois.
  const loose = p ? [] : (list?.looseAssets ?? []);

  const [name, setName] = useState(p?.name ?? "");
  const [kind, setKind] = useState<(typeof PROPERTY_KIND_IDS)[number] | "">(p ? ((PROPERTY_KIND_IDS as readonly string[]).includes(p.kind) ? (p.kind as (typeof PROPERTY_KIND_IDS)[number]) : "") : "residence_principale");
  const [city, setCity] = useState(p?.city ?? "");
  const [value, setValue] = useState(str(f?.value));
  const [shared, setShared] = useState(p ? p.owner_user_id == null : several);
  const [share, setShare] = useState(percentOfShare(f?.share ?? defaultShare(several)));
  const [assetId, setAssetId] = useState<number | null>(null);
  const [linked, setLinked] = useState<string[]>(f?.loans.map((l) => l.id) ?? []);
  const [rent, setRent] = useState(str(p?.rent_monthly));
  const [charges, setCharges] = useState(str(p?.charges_monthly));
  const [bought, setBought] = useState(p?.acquisition_date?.slice(0, 10) ?? "");
  const [price, setPrice] = useState(str(p?.acquisition_price));
  const [costs, setCosts] = useState(str(p?.acquisition_costs));
  const [surface, setSurface] = useState(str(p?.surface));
  const [rooms, setRooms] = useState(str(p?.rooms));
  const [busy, setBusy] = useState(false);

  const v = amount(value);
  const part = shareFromPercent(share);
  const numbers = { rentMonthly: amount(rent), chargesMonthly: amount(charges), acquisitionPrice: amount(price), acquisitionCosts: amount(costs), surface: amount(surface), rooms: amount(rooms) };
  const valid = !!name.trim() && filled(v) && v >= 0 && part != null && Object.values(numbers).every((n) => n == null || (!Number.isNaN(n) && n >= 0));

  function adopt(id: number | null) {
    setAssetId(id);
    const a = loose.find((x) => x.id === id);
    if (!a) return;
    if (!name.trim()) setName(a.name);
    if (a.value != null) setValue(str(Number(a.value)));
    setShare(percentOfShare(Number(a.share)));
  }

  async function save() {
    if (!valid || busy) return;
    const body: Record<string, unknown> = {
      name: name.trim(),
      city: city.trim() || null,
      ...numbers,
      rooms: numbers.rooms == null ? null : Math.round(numbers.rooms),
      acquisitionDate: bought || null,
      loanIds: linked,
    };
    if (kind) body.kind = kind;
    // La valeur porte sa date : elle n'est renvoyée que si elle change, pour ne pas la dater d'aujourd'hui à tort.
    if (!p || v !== f?.value) body.value = v;
    if (!p || part !== f?.share) body.share = part;
    if (!p || (several && shared !== (p.owner_user_id == null))) body.shared = shared;
    if (!p && assetId != null) body.assetId = assetId;
    setBusy(true);
    try {
      await api(p ? `/properties/${encodeURIComponent(p.id)}` : "/properties", { method: p ? "PATCH" : "POST", json: body });
      await refreshWealth(qc);
      toast.success(p ? t("Enregistré") : t("Bien ajouté"));
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function drop() {
    if (!p) return;
    if (!(await ask(t("Retirer « {nom} » ? Sa fiche, sa valeur dans ton patrimoine et ses taxes foncières sont retirées. Ses crédits et ses documents restent.", { nom: p.name }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    try {
      await api(`/properties/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      // La fiche n'existe plus : on la quitte avant de relire, pour ne pas la redemander au serveur.
      onClose();
      onRemoved?.();
      await refreshWealth(qc);
      toast.success(t("Bien retiré"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Retrait impossible##patrimoine"));
    }
  }

  return (
    <Sheet open onClose={onClose} title={p ? t("Modifier le bien") : t("Ajouter un bien")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {loose.length > 0 && (
          <label className="card block px-4 py-3">
            <span className="block text-xs text-muted">{t("Déjà dans ton patrimoine ?")}</span>
            <select value={assetId ?? ""} onChange={(e) => adopt(e.target.value ? Number(e.target.value) : null)} className="w-full bg-transparent text-[16px] font-medium outline-none">
              <option value="">{t("Non, c'est un nouveau bien")}</option>
              {loose.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.value != null ? `${a.name} · ${money(Number(a.value), true)}` : a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Field label={t("Nom du bien")} value={name} onChange={setName} text placeholder={t("Appartement de Nantes, maison…")} />
        <Pills label={t("Type de bien")} value={kind} onChange={setKind} options={PROPERTY_KIND_IDS.map((k) => ({ value: k, label: PROPERTY_KINDS[k] }))} />
        <Field label={t("Commune (facultatif)")} value={city} onChange={setCity} text />
        <Field label={t("Valeur estimée du bien entier ({devise})", { devise: moneySymbol() })} value={value} onChange={setValue} />
        <OwnerFields
          shared={shared}
          share={share}
          onChange={(s, pct) => {
            setShared(s);
            setShare(pct);
          }}
        />
        {kind === "locatif" && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("Loyer par mois, hors charges")} value={rent} onChange={setRent} />
            <Field label={t("Charges par mois")} value={charges} onChange={setCharges} />
          </div>
        )}
        {loans.length > 0 && (
          <div className="card px-4 py-3" role="group" aria-label={t("Crédits qui le financent")}>
            <div className="mb-1 text-xs text-muted">{t("Crédits qui le financent")}</div>
            {loans.map((l) => (
              <label key={l.id} className="flex items-center gap-3 py-1.5 text-[15px]">
                <input type="checkbox" checked={linked.includes(l.id)} onChange={(e) => setLinked((cur) => (e.target.checked ? [...cur, l.id] : cur.filter((x) => x !== l.id)))} className="size-4 accent-[var(--color-accent)]" />
                <span className="min-w-0 flex-1 truncate">
                  {l.name}
                  {l.bank && <span className="text-muted"> · {l.bank}</span>}
                </span>
              </label>
            ))}
          </div>
        )}
        <details className="card px-4 py-3" open={!!(p && (bought || price || surface))}>
          <summary className="cursor-pointer text-sm font-medium text-accent">{t("L'achat et la surface (facultatif)")}</summary>
          <div className="mt-3 space-y-2">
            <DateField label={t("Date d'acquisition")} value={bought} onChange={setBought} />
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Prix d'acquisition")} value={price} onChange={setPrice} />
              <Field label={t("Frais d'acquisition")} value={costs} onChange={setCosts} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Surface (m²)")} value={surface} onChange={setSurface} />
              <Field label={t("Pièces")} value={rooms} onChange={setRooms} />
            </div>
          </div>
        </details>
        <button type="submit" disabled={!valid || busy} className={submit}>
          {p ? t("Enregistrer") : t("Ajouter")}
        </button>
        {p && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer ce bien")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/* ---------- Un crédit ---------- */

/** Ajouter un crédit, ou corriger celui de la fiche (`loan`, avec son échéancier). */
export function LoanSheet({ loan, onClose, onRemoved }: { loan?: Loan | null; onClose: () => void; onRemoved?: () => void }) {
  const qc = useQueryClient();
  const several = useMe().data?.user?.several === true;
  const properties = useProperties().data?.properties ?? [];
  // L'échéancier lu dans le tableau de la banque fait foi : ses montants ne se corrigent pas à la main.
  const computed = !loan || loan.source === "calcul";
  const current = loan ? (properties.find((x) => x.figures.loans.some((l) => l.id === loan.id))?.id ?? "") : "";

  const [name, setName] = useState(loan?.name ?? "");
  const [bank, setBank] = useState(loan?.bank ?? "");
  const [principal, setPrincipal] = useState(str(loan ? Number(loan.principal) : null));
  const [rate, setRate] = useState(str(loan ? Number(loan.rate) : null));
  const [months, setMonths] = useState(loan ? String(loan.duration_months) : "");
  const [start, setStart] = useState(loan?.start_date?.slice(0, 10) ?? "");
  const [insurance, setInsurance] = useState(str(loan?.schedule?.[0] ? Number(loan.schedule[0].insurance) || null : null));
  const [property, setProperty] = useState<string | null>(null);
  const [shared, setShared] = useState(loan ? loan.owner_user_id == null : several);
  const [share, setShare] = useState(percentOfShare(Number(loan?.share ?? defaultShare(several))));
  const [busy, setBusy] = useState(false);
  // Le bien se lit dès que la liste des biens est là ; un choix fait entre-temps l'emporte.
  const chosen = property ?? current;

  const terms = { principal: amount(principal), rate: amount(rate), months: amount(months), insurance: amount(insurance) };
  const part = shareFromPercent(share);
  const termsOk = filled(terms.principal) && terms.principal > 0 && filled(terms.rate) && terms.rate >= 0 && terms.rate <= LOAN_LIMITS.rate && filled(terms.months) && Number.isInteger(terms.months) && terms.months >= 1 && terms.months <= LOAN_LIMITS.months && !!start && (terms.insurance == null || (!Number.isNaN(terms.insurance) && terms.insurance >= 0));
  const valid = !!name.trim() && part != null && (!computed || termsOk);
  const preview = useMemo(() => (computed && termsOk ? { payment: monthlyPayment(terms.principal!, terms.rate!, terms.months!), end: addMonths(start, terms.months! - 1) } : null), [computed, termsOk, terms.principal, terms.rate, terms.months, start]);

  async function save() {
    if (!valid || busy) return;
    const body: Record<string, unknown> = { name: name.trim(), bank: bank.trim() };
    if (computed) {
      const before = loan ? { principal: Number(loan.principal), rate: Number(loan.rate), months: loan.duration_months, start: loan.start_date.slice(0, 10), insurance: Number(loan.schedule?.[0]?.insurance ?? 0) } : null;
      const now = { principal: terms.principal!, rate: terms.rate!, months: terms.months!, start, insurance: terms.insurance ?? 0 };
      // Un échéancier n'est recalculé que si ce qui le fait a changé.
      if (!before || (Object.keys(now) as (keyof typeof now)[]).some((k) => now[k] !== before[k])) Object.assign(body, { principal: now.principal, rate: now.rate, durationMonths: now.months, startDate: now.start, insurance: now.insurance });
    }
    if (!loan || chosen !== current) body.propertyId = chosen || null;
    if (!loan || part !== Number(loan.share ?? 1)) body.share = part;
    if (!loan || (several && shared !== (loan.owner_user_id == null))) body.shared = shared;
    setBusy(true);
    try {
      await api(loan ? `/loans/${encodeURIComponent(loan.id)}` : "/loans", { method: loan ? "PATCH" : "POST", json: body });
      await refreshWealth(qc);
      toast.success(loan ? t("Enregistré") : t("Crédit ajouté"));
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  }

  async function drop() {
    if (!loan) return;
    if (!(await ask(t("Retirer « {nom} » ? Le crédit et son échéancier sont retirés : ton patrimoine ne compte plus ce qu'il reste à rembourser.", { nom: loan.name }), { action: t("Retirer##patrimoine"), danger: true }))) return;
    try {
      await api(`/loans/${encodeURIComponent(loan.id)}`, { method: "DELETE" });
      onClose();
      onRemoved?.();
      await refreshWealth(qc);
      toast.success(t("Crédit retiré"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Retrait impossible##patrimoine"));
    }
  }

  return (
    <Sheet open onClose={onClose} title={loan ? t("Modifier le crédit") : t("Ajouter un crédit")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={t("Nom du crédit")} value={name} onChange={setName} text placeholder={t("Prêt immobilier, prêt auto…")} />
        <Field label={t("Banque (facultatif)")} value={bank} onChange={setBank} text />
        {computed ? (
          <>
            <Field label={t("Capital emprunté ({devise})", { devise: moneySymbol() })} value={principal} onChange={setPrincipal} />
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Taux (% par an)")} value={rate} onChange={setRate} />
              <Field label={t("Durée (en mois)")} value={months} onChange={setMonths} />
            </div>
            <DateField label={t("Première échéance")} value={start} onChange={setStart} />
            <Field label={t("Assurance par mois (facultatif)")} value={insurance} onChange={setInsurance} />
            {preview ? (
              <div className="card px-4 py-3 text-sm" data-loan-preview>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-muted">{t("Mensualité calculée, hors assurance")}</span>
                  <span className="tnum text-[17px] font-semibold">{money(preview.payment)}</span>
                </div>
                <div className="mt-0.5 text-xs text-muted">{t("{duree} · dernière échéance le {date}", { duree: formatDuration(terms.months!), date: dateFr(preview.end) })}</div>
              </div>
            ) : (
              <Hint>{t("Tu n'as pas le prêt d'origine sous la main ? Saisis ce qu'il en reste : le capital restant dû, la prochaine échéance et le nombre de mois restants.")}</Hint>
            )}
            {preview && <Hint>{t("Compare-la à ce que ta banque prélève : un écart vient du taux ou de la durée. Pécule calcule l'échéancier d'après ces chiffres.")}</Hint>}
          </>
        ) : (
          <Hint>{t("L'échéancier de ce crédit vient du tableau de ta banque : il fait foi. Pour le changer, dépose le nouveau tableau d'amortissement dans le coffre.")}</Hint>
        )}
        {properties.length > 0 && (
          <label className="card block px-4 py-3">
            <span className="block text-xs text-muted">{t("Bien financé")}</span>
            <select value={chosen} onChange={(e) => setProperty(e.target.value)} className="w-full bg-transparent text-[16px] font-medium outline-none">
              <option value="">{t("Aucun##bien")}</option>
              {properties.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <OwnerFields
          shared={shared}
          share={share}
          onChange={(s, pct) => {
            setShared(s);
            setShare(pct);
          }}
        />
        <button type="submit" disabled={!valid || busy} className={submit}>
          {loan ? t("Enregistrer") : t("Ajouter")}
        </button>
        {loan && (
          <button type="button" onClick={drop} className={remove}>
            <Trash2 size={15} /> {t("Retirer ce crédit")}
          </button>
        )}
      </form>
    </Sheet>
  );
}

/* ---------- L'ensemble ---------- */

/**
 * Ce qu'ouvre « Ajouter » : le choix, puis la feuille de ce qu'on ajoute. `kind` null : rien d'ouvert. Un écran qui
 * sait déjà quoi ajouter (Immobilier : un bien) ouvre sa feuille directement.
 */
export function WealthAdd({ kind, onPick, onClose }: { kind: AddKind | null; onPick: (k: AddKind) => void; onClose: () => void }) {
  if (kind === "choix") return <AddChoice onPick={onPick} onClose={onClose} />;
  if (kind === "placement") return <AssetAddSheet onClose={onClose} />;
  if (kind === "bien") return <PropertySheet onClose={onClose} />;
  if (kind === "credit") return <LoanSheet onClose={onClose} />;
  return null;
}
