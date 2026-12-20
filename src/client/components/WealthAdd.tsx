import { useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Building2, ChevronRight, Coins, FolderUp, Landmark, PenLine, PiggyBank, Plus, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api, useAiReady, useDemo, useLoans, useMe, type Asset, type Loan, type Wealth } from "../api.ts";
import { PROPERTY_KINDS, useProperties, type PropertyDetail } from "../api-situation.ts";
import { ask } from "./Ask.tsx";
import { EmptyAction, EmptyState } from "./EmptyState.tsx";
import { Field, Segmented, Sheet, SheetActions, sheetSubmit } from "./ui.tsx";
import { dateFr, money, moneySymbol } from "../format.ts";
import { useModulesOff } from "../modules.ts";
import { useMembers, type Member } from "../owners.ts";
import { CATEGORY } from "../wealth.ts";
import { pathEnabled } from "../../lib/modules.ts";
import { LOAN_LIMITS, addMonths, formatDuration, monthlyPayment } from "../../lib/loans.ts";
import { COMMON_SHARES, PROPERTY_KIND_IDS, PROPERTY_KIND_INFO, SHARES_FACTS, canEarn, defaultShare, heldByCompany, isShares, shareField, shareFromPercent, type PropertyKind } from "../../lib/properties.ts";
import { ASSET_KIND_INFO, assetKindGroups, assetKindsFor, isAssetKind, type AssetKind } from "../../lib/assets.ts";
import { isFrance } from "../../lib/countries.ts";
import { householdDay, region } from "../region.ts";
import { t } from "../../lib/i18n.ts";
import { RIGHTS, RIGHT_LABELS, formBody, formChanged, formTerms, rightForm, rightProblem, rightText, rightValue, type RightForm } from "../../lib/property-rights.ts";
import { payerChoices, taxCharge, taxPayerOf, type TaxPayer } from "../../lib/property-tax.ts";
import { chargeWhy } from "../propertyTax.ts";
import { SPLIT_PROBLEMS, memberShareFromText, sameSplit, shareIn, splitForm, splitFromForm, splitProblem, splitText, type MemberShare, type NamedShare, type SplitForm, type SplitProblem } from "../../lib/member-shares.ts";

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

export const remove = "mt-1 flex w-full items-center justify-center gap-1.5 py-2.5 text-sm text-neg";

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="card block px-4 py-3">
      <span className="block text-xs text-muted">{label}</span>
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)} className="tnum w-full bg-transparent text-[16px] font-medium outline-none" />
    </label>
  );
}

export const Hint = ({ children }: { children: ReactNode }) => <p className="px-1 text-xs leading-relaxed text-muted">{children}</p>;

/**
 * Les quotes-parts qu'un acte écrit le plus souvent, d'un geste : un clavier de téléphone n'écrit pas « 1/3 ». Le
 * champ reçoit la part telle qu'il la porte (`shareField`) : « 50 » pour la moitié, « 1/3 » pour un tiers — écrit
 * « 33,33 », il ne dirait plus que c'en est un.
 */
function ShareChips({ share, onPick }: { share: string; onPick: (v: string) => void }) {
  const current = shareFromPercent(share);
  return (
    <div className="flex flex-wrap gap-1.5 px-1" role="group" aria-label={t("Quotes-parts courantes")}>
      {COMMON_SHARES.map((f) => {
        const v = shareFromPercent(f)!;
        return (
          <button
            key={f}
            type="button"
            aria-pressed={current === v}
            onClick={() => onPick(shareField(v))}
            className={clsx("press tnum h-8 rounded-full px-3.5 text-[13px] font-medium", current === v ? "bg-accent text-white" : "bg-card text-muted ring-1 ring-line")}
          >
            {f}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Ce que la feuille tient d'une répartition entre les membres : ses champs (`form` ; null : la même part vaut pour
 * chacun), ce qu'ils disent (`rows` ; null si l'un n'est pas une part), ce qui empêche de l'enregistrer, et la part
 * du membre qui saisit. `on` : elle vaut — l'objet est commun, dans un foyer de plusieurs membres. `own` : ce que le
 * champ de la part porte à l'ouverture d'un objet déjà réparti — la part du membre, qui n'est pas celle de chacun.
 */
type SplitState = { on: boolean; form: SplitForm | null; members: Member[]; rows: MemberShare[] | null; problem: SplitProblem | null; mine: number | null; own: string | null; set: (next: SplitForm | null) => void };

/**
 * La répartition d'un bien ou d'un crédit dans sa feuille. `saved` : celle que le serveur a rendue ; `shared` : la
 * feuille le dit commun. Les champs partent de la répartition enregistrée ; ils ne se remplissent d'une proposition
 * qu'au moment où l'on choisit « Une part par membre ».
 */
function useSplit(saved: NamedShare[] | null | undefined, shared: boolean): SplitState {
  const me = useMe().data?.user;
  const members = useMembers(saved);
  const [form, set] = useState<SplitForm | null>(() => (saved ? splitForm(saved, saved, 0) : null));
  const on = shared && me?.several === true && form != null;
  const rows = form ? splitFromForm(form, members) : null;
  const problem = !on ? null : !rows ? "part" : splitProblem(rows, members.map((m) => m.id));
  const own = saved && me ? shareField(shareIn(saved, me.id) || defaultShare(true)) : null;
  return { on, form, members, rows, problem, mine: on && me ? memberShareFromText(form?.[me.id] ?? "") : null, own, set };
}

/** Une part par membre : un champ chacun, puis ce que la répartition dit — ou ce qui l'empêche de tenir. */
function SplitFields({ split }: { split: SplitState }) {
  const { form, members, rows, problem } = split;
  if (!form) return null;
  const named = rows?.map((r) => ({ id: r.userId, name: members.find((m) => m.id === r.userId)?.name ?? "", share: r.share })) ?? null;
  return (
    <>
      {members.map((m) => (
        <div key={m.id} data-split-member={m.id}>
          {/* Le clavier entier, pas celui des chiffres : il n'a pas la barre d'une fraction. */}
          <Field label={t("Part de {nom} (%)", { nom: m.name })} value={form[m.id] ?? ""} onChange={(v) => split.set({ ...form, [m.id]: v })} text placeholder="0" />
        </div>
      ))}
      {problem ? (
        <p role="status" className="px-1 text-[13px] font-medium text-warn" data-split-problem>
          {t(SPLIT_PROBLEMS[problem])}
        </p>
      ) : (
        named && (
          <p className="px-1 text-[13px] font-medium text-ink" data-split-total>
            {splitText(named)}
          </p>
        )
      )}
      <Hint>{t("La part de chacun, telle que l'acte l'écrit : 60 et 40, ou une fraction (2/3). Un champ laissé vide : ce membre n'en détient rien. Ce qui manque pour faire 100 % est à quelqu'un qui n'est pas du foyer.")}</Hint>
    </>
  );
}

/**
 * À qui est le bien ou le crédit, et pour quelle part il compte : un foyer de plusieurs membres choisit ; seul, on ne
 * donne que sa part. Un bien que l'on désigne (`what` « bien »), à soi ou dans un foyer d'une seule personne, se dit
 * d'abord « en entier » ou « en indivision » — le mot de l'acte —, et sa quote-part ne se demande qu'en indivision.
 * Des parts (SCI, SCPI…) et un crédit gardent le seul champ de la part. Ce qui est commun au foyer compte la même
 * part pour chacun, ou une part par membre (`split`) : 60 et 40, ou rien pour l'un d'eux.
 */
function OwnerFields({ what, shared, share, onChange, split }: { what: "bien" | "parts" | "credit"; shared: boolean; share: string; onChange: (shared: boolean, share: string) => void; split: SplitState }) {
  const several = useMe().data?.user?.several === true;
  // « En indivision » vient d'être choisi : le champ reste, même si l'on y écrit 100 le temps d'une frappe.
  const [asked, setAsked] = useState(false);
  const whole = shareFromPercent(share) === 1;
  const undivided = what === "bien" && (!shared || !several);
  const parted = asked || !whole;
  // La répartition ne se propose qu'une fois les membres connus : c'est un champ par membre.
  const splittable = shared && several && split.members.length > 1;
  // Changer de propriétaire propose la part qui va avec, tant que la part n'a pas été saisie.
  const pick = (next: boolean) => {
    setAsked(false);
    onChange(next, share === shareField(defaultShare(shared)) ? shareField(defaultShare(next)) : share);
  };
  // Une part par membre part de celle qui valait pour chacun ; revenir à « la même pour chacun » demande une part qui
  // en soit une — et pas celle que le membre avait dans la répartition, qui n'était qu'à lui.
  const pickSplit = (each: boolean) => {
    if (!each) return split.set(splitForm(split.members, null, shareFromPercent(share) ?? defaultShare(true)));
    split.set(null);
    if (shareFromPercent(share) == null || share === split.own) onChange(shared, shareField(defaultShare(true)));
  };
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
      {undivided && (
        <div data-holding={parted ? "indivision" : "entier"}>
          <Segmented
            value={parted ? "indivision" : "entier"}
            onChange={(v) => {
              setAsked(v === "indivision");
              onChange(shared, v === "entier" ? "100" : whole ? "50" : share);
            }}
            options={[
              { value: "entier", label: t("En entier") },
              { value: "indivision", label: t("En indivision") },
            ]}
          />
        </div>
      )}
      {splittable && (
        <div data-split={split.form ? "membres" : "chacun"}>
          <Segmented
            value={split.form ? "membres" : "chacun"}
            onChange={(v) => pickSplit(v === "chacun")}
            options={[
              { value: "chacun", label: t("La même part pour chacun") },
              { value: "membres", label: t("Une part par membre") },
            ]}
          />
        </div>
      )}
      {undivided ? (
        parted && (
          <>
            {/* Le clavier entier, pas celui des chiffres : il n'a pas la barre d'une fraction. */}
            <Field label={t("Ta quote-part (%)")} value={share} onChange={(v) => onChange(shared, v)} text />
            <ShareChips share={share} onPick={(v) => onChange(shared, v)} />
            <Hint>{t("Celle de ton acte : la moitié à deux, un tiers à trois. Une fraction s'écrit aussi (1/3). Ton patrimoine compte cette part de la valeur du bien.")}</Hint>
          </>
        )
      ) : splittable && split.form ? (
        <SplitFields split={split} />
      ) : (
        <>
          {/* Le clavier entier ici aussi : une part d'un tiers s'y écrit, et s'y relit, « 1/3 ». */}
          <Field label={shared ? t("Part comptée pour chacun (%)") : t("Ta part (%)")} value={share} onChange={(v) => onChange(shared, v)} text />
          <Hint>
            {!shared
              ? t("100 s'il est à toi en entier ; moins si tu le partages avec quelqu'un qui n'est pas dans ce Pécule.")
              : what === "bien"
                ? t("50 pour un couple qui possède à parts égales : chacun voit sa moitié dans son patrimoine. Moins si le bien est aussi en indivision avec quelqu'un qui n'est pas du foyer : 25 chacun pour la moitié d'un bien.")
                : t("50 pour un couple qui possède à parts égales : chacun voit sa moitié dans son patrimoine.")}
          </Hint>
        </>
      )}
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

/**
 * « Déposer un document », en tête d'un choix : la voie la plus rapide, puisque Pécule lit le document et remplit
 * l'écran — mise en avant par sa carte (`.doc-feature`). Sans IA branchée, la carte reste à sa place et dit ce qu'il
 * faut pour s'en servir : elle mène alors au réglage (l'administrateur) ou à l'article du manuel.
 */
export function DocumentChoice({ hint, onGo }: { /** Quels documents, et ce que Pécule en tire. */ hint: string; onGo: (to: string) => void }) {
  const ai = useAiReady();
  const demo = useDemo();
  const admin = useMe().data?.user?.admin === true;
  // Tant qu'on ne sait pas si une IA est branchée, rien : la carte ne change pas de sens sous les yeux.
  if (ai === undefined) return null;
  const setup = admin && !demo;
  return (
    <button
      type="button"
      onClick={() => onGo(ai ? "/documents" : setup ? "/reglages/ia?c=ia" : "/manuel/brancher-ia")}
      data-add="document"
      data-ai={ai ? "oui" : "non"}
      className={clsx("doc-feature press flex w-full items-center gap-3 rounded-[var(--radius-card)] p-4 text-left", !ai && "doc-feature-off")}
    >
      <span className={clsx("grid size-11 shrink-0 place-items-center rounded-xl", ai ? "bg-accent text-white" : "bg-accent-soft text-accent")}>
        <FolderUp size={21} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[16px] font-semibold">{t("Déposer un document")}</span>
          <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold", ai ? "bg-accent text-white" : "text-accent ring-1 ring-accent/40")}>
            <Sparkles size={12} aria-hidden /> {ai ? t("Le plus rapide") : t("Avec une IA")}
          </span>
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted">{ai ? hint : t("Pécule lit tes documents et remplit tout à ta place, dès qu'une IA est branchée. Ton foyer n'en a pas encore.")}</span>
        {!ai && <span className="mt-1 block text-[13px] font-medium text-accent">{setup ? t("Brancher une IA") : t("En savoir plus")}</span>}
      </span>
      <ChevronRight size={18} className={clsx("shrink-0", ai ? "text-accent" : "text-muted")} />
    </button>
  );
}

function AddChoice({ onPick, onClose }: { onPick: (k: AddKind) => void; onClose: () => void }) {
  const navigate = useNavigate();
  const off = useModulesOff();
  const demo = useDemo();
  const go = (to: string) => {
    onClose();
    navigate(to, { viewTransition: true });
  };
  return (
    <Sheet open onClose={onClose} title={t("Ajouter à ton patrimoine")}>
      <DocumentChoice hint={t("Acte, tableau d'amortissement, relevé d'un placement : Pécule le lit et remplit tout à ta place. Tu n'as plus qu'à relire.")} onGo={go} />
      <div className="mb-2 mt-5 px-1 text-[13px] font-medium text-muted">{t("Ou saisis-le toi-même")}</div>
      <div className="space-y-2">
        <Choice id="placement" icon={PiggyBank} title={t("Un livret ou un placement")} hint={t("Livret, assurance vie, PEA, épargne salariale, or… avec une valeur que tu tiens à jour.")} onClick={() => onPick("placement")} />
        {pathEnabled("/immobilier", off) && <Choice id="bien" icon={Building2} title={t("Un bien immobilier")} hint={t("Résidence, location, bien en indivision ou en SCI, parts de SCPI : sa valeur, ta part, ses crédits.")} onClick={() => onPick("bien")} />}
        <Choice id="credit" icon={Landmark} title={t("Un crédit")} hint={t("Capital, taux, durée : Pécule calcule l'échéancier et ce qu'il te reste à rembourser.")} onClick={() => onPick("credit")} />
        {pathEnabled("/patrimoine/crypto", off) && <Choice id="crypto" icon={Coins} title={t("De la crypto")} hint={t("Un portefeuille par son adresse, un exchange, ou l'export d'une appli.")} onClick={() => go("/patrimoine/crypto")} />}
        {!demo && <Choice id="compte" icon={PenLine} title={t("Un compte tenu à la main")} hint={t("Espèces, ou le compte d'une banque que tu ne relies pas.")} onClick={() => go("/reglages/connexions?c=manuel")} />}
      </div>
    </Sheet>
  );
}

/* ---------- Un livret ou un placement ---------- */

/** Les types proposés à ce foyer : les produits français pour qui vit en France, « Bien immobilier » sans l'écran Immobilier. */
export function useAssetKinds(): AssetKind[] {
  const off = useModulesOff();
  return assetKindsFor({ france: isFrance(region().country), estate: !pathEnabled("/immobilier", off) });
}

/** Le type d'un placement, pour sa ligne : rien s'il n'a pas été dit, ou si son nom le dit déjà (« Livret A »). */
export function assetKindLabel(a: { kind?: string | null; name: string }): string | null {
  if (!isAssetKind(a.kind)) return null;
  const label = t(ASSET_KIND_INFO[a.kind].label);
  return a.name.trim().toLowerCase() === label.toLowerCase() ? null : label;
}

/** Le choix du type d'un placement, rangé par poche. `empty` : la ligne d'un placement dont le type n'a pas été dit. */
export function AssetKindSelect({ value, onChange, kinds, empty }: { value: AssetKind | ""; onChange: (k: AssetKind | "") => void; kinds: AssetKind[]; empty?: string }) {
  return (
    <label className="card block px-4 py-3">
      <span className="block text-xs text-muted">{t("Type de placement")}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as AssetKind | "")} className="w-full bg-transparent text-[16px] font-medium outline-none">
        {empty != null && <option value="">{empty}</option>}
        {assetKindGroups(kinds).map((g) => (
          <optgroup key={g.category} label={CATEGORY[g.category].label}>
            {g.kinds.map((k) => (
              <option key={k} value={k}>
                {t(ASSET_KIND_INFO[k].label)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function AssetAddSheet({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) {
  const qc = useQueryClient();
  const kinds = useAssetKinds();
  const [kind, setKind] = useState<AssetKind>(kinds[0]);
  const info = ASSET_KIND_INFO[kind];
  // Un produit que tout le monde nomme pareil (« Livret A ») propose son nom ; il suit le type tant qu'il n'a pas été retouché.
  const suggested = (k: AssetKind) => (ASSET_KIND_INFO[k].named ? t(ASSET_KIND_INFO[k].label) : "");
  const [name, setName] = useState(suggested(kinds[0]));
  const [value, setValue] = useState("");
  const [invested, setInvested] = useState("");
  const [institution, setInstitution] = useState("");
  const v = amount(value);
  const paid = amount(invested);
  const valid = !!name.trim() && filled(v) && (paid == null || (!Number.isNaN(paid) && paid >= 0));

  const pick = (next: AssetKind | "") => {
    if (!next) return;
    if (name.trim() === suggested(kind)) setName(suggested(next));
    setKind(next);
  };

  async function add() {
    try {
      await api("/assets", { method: "POST", json: { name: name.trim(), kind, value: v, institution: institution.trim() || null, ...(info.invested && paid != null ? { invested: paid } : {}) } });
      await refreshWealth(qc);
      toast.success(t("Placement ajouté"));
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("Ajout impossible"));
    }
  }

  return (
    <Sheet open onClose={onClose} back={onBack} title={t("Ajouter un placement")}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void add();
        }}
      >
        <AssetKindSelect value={kind} onChange={pick} kinds={kinds} />
        <Field label={t("Nom")} value={name} onChange={setName} text placeholder={t("Livret A, PEL, assurance vie…")} />
        <Field label={t("Valeur actuelle ({devise})", { devise: moneySymbol() })} value={value} onChange={setValue} />
        {info.invested && (
          <>
            <Field label={t("Montant versé (facultatif)")} value={invested} onChange={setInvested} />
            <Hint>{t("Ce que tu y as mis en tout : Pécule en tire la plus-value, ce que le placement vaut de plus.")}</Hint>
          </>
        )}
        <Field label={t("Établissement (facultatif)")} value={institution} onChange={setInstitution} text />
        <SheetActions>
          <button type="submit" disabled={!valid} className={sheetSubmit}>
            {t("Ajouter")}
          </button>
        </SheetActions>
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

/**
 * Le droit détenu sur le bien : la pleine propriété — le cas de presque tous, rien de plus à dire —, ou l'un des deux
 * droits d'un bien démembré, avec de quoi le chiffrer. En France, le barème fiscal le fait d'après la naissance de
 * l'usufruitier ou la fin de l'usufruit ; partout, une part écrite à la main. `full` : ce que vaut la part du membre
 * en pleine propriété, pour dire ce que son patrimoine comptera.
 */
function RightFields({ form, onChange, full }: { form: RightForm; onChange: (f: RightForm) => void; full: number | null }) {
  const scale = isFrance(region().country);
  const set = (patch: Partial<RightForm>) => onChange({ ...form, ...patch });
  const split = form.kind !== "pleine";
  const day = householdDay();
  const terms = formTerms(form, scale);
  const counted = split && !rightProblem(terms, { scale, day }) ? rightValue(terms, day) : null;
  const how = !scale || form.by === "main" ? "main" : form.term;
  return (
    <div className="space-y-3" data-right={form.kind}>
      <Segmented value={form.kind} onChange={(kind) => set({ kind })} options={RIGHTS.map((r) => ({ value: r, label: t(RIGHT_LABELS[r]) }))} />
      {split && (
        <>
          {scale && (
            <div data-right-how={how}>
              <div className="mb-1.5 px-1 text-xs text-muted">{t("Comment chiffrer ce droit")}</div>
              <Segmented
                value={how}
                onChange={(v) => set(v === "main" ? { by: "main" } : { by: "bareme", term: v })}
                options={[
                  { value: "vie", label: t("Usufruit à vie") },
                  { value: "date", label: t("Usufruit à durée fixe") },
                  { value: "main", label: t("À la main") },
                ]}
              />
            </div>
          )}
          {how === "vie" && <DateField label={t("Date de naissance de l'usufruitier")} value={form.birth} onChange={(birth) => set({ birth })} />}
          {how === "date" && <DateField label={t("Fin de l'usufruit")} value={form.end} onChange={(end) => set({ end })} />}
          {how === "main" && (
            <Field
              label={form.kind === "nue" ? t("Ce que vaut ta nue-propriété (% de la pleine propriété)") : t("Ce que vaut ton usufruit (% de la pleine propriété)")}
              value={form.manual}
              onChange={(manual) => set({ manual })}
              text
            />
          )}
          {counted && (
            <p className="px-1 text-[13px] font-medium text-ink" data-right-counted>
              {rightText(counted, terms.end)}
              {full != null && ` · ${money(full * counted.rate, true)}`}
            </p>
          )}
          <Hint>
            {how === "vie"
              ? t("Le barème fiscal français donne ce que vaut ton droit d'après l'âge de l'usufruitier : il se recalcule de lui-même à chaque anniversaire qui change de palier. Ton patrimoine compte cette valeur, pas celle du bien entier.")
              : how === "date"
                ? t("Le barème fiscal français compte 23 % de la pleine propriété par période de dix ans qui reste à l'usufruit, la dernière comptée dès qu'elle est entamée. À la fin de l'usufruit, la nue-propriété vaut le bien entier.")
                : form.kind === "nue"
                  ? t("Ce que dit ton acte ou ton notaire, ou ta propre estimation : 60 pour une nue-propriété qui vaut 60 % du bien. Ton patrimoine compte cette valeur, pas celle du bien entier.")
                  : t("Ce que dit ton acte ou ton notaire, ou ta propre estimation : 40 pour un usufruit qui vaut 40 % du bien. Ton patrimoine compte cette valeur, pas celle du bien entier.")}
          </Hint>
        </>
      )}
    </div>
  );
}

/* ---------- Un bien immobilier ---------- */

/** Le nom d'un choix de « Qui paie la taxe foncière ? » ; `ours` : un bien commun à un foyer de plusieurs membres. */
const payerLabel = (x: TaxPayer | null, ours: boolean): string =>
  x == null ? t("Selon la règle habituelle") : x === "tout" ? (ours ? t("Notre foyer, en entier") : t("Moi, en entier")) : x === "part" ? (ours ? t("Chacun de nous, pour sa quote-part") : t("Moi, pour ma quote-part")) : t("Quelqu'un d'autre");

/** Ajouter un bien, ou corriger sa fiche (`detail`). */
export function PropertySheet({ detail, onClose, onBack, onRemoved }: { detail?: PropertyDetail | null; onClose: () => void; /** La feuille vient d'un choix : la flèche de son titre y ramène. */ onBack?: () => void; onRemoved?: () => void }) {
  const qc = useQueryClient();
  const several = useMe().data?.user?.several === true;
  const p = detail?.property;
  const f = detail?.figures;
  const list = useProperties().data;
  const loans = useLoans().data?.loans ?? [];
  // Un placement « immobilier » déjà saisi : le bien peut le reprendre au lieu de compter deux fois.
  const loose = p ? [] : (list?.looseAssets ?? []);

  const fact = (key: string) => detail?.facts.find((x) => x.fact_key === key)?.value ?? "";
  const [name, setName] = useState(p?.name ?? "");
  // Un genre lu dans un acte et inconnu de la liste (« appartement ») reste tel quel tant qu'on n'en choisit pas un autre.
  const [kind, setKind] = useState<PropertyKind | "">(p ? ((PROPERTY_KIND_IDS as readonly string[]).includes(p.kind) ? (p.kind as PropertyKind) : "") : "residence_principale");
  const [city, setCity] = useState(p?.city ?? "");
  const [manager, setManager] = useState(fact(SHARES_FACTS.manager));
  const [units, setUnits] = useState(fact(SHARES_FACTS.units).replace(".", ","));
  const [value, setValue] = useState(str(f?.value));
  const [shared, setShared] = useState(p ? p.owner_user_id == null : several);
  // Un bien réparti dont le membre ne détient rien : le champ de la part de chacun repart de la moitié, pas de zéro.
  const [share, setShare] = useState(shareField(f?.share || defaultShare(several)));
  const split = useSplit(f?.memberShares, shared);
  // Le droit détenu : la pleine propriété, sauf pour un bien démembré.
  const scale = isFrance(region().country);
  const [right, setRight] = useState<RightForm>(() => rightForm(f?.right, scale));
  const [assetId, setAssetId] = useState<number | null>(null);
  const [linked, setLinked] = useState<string[]>(f?.loans.map((l) => l.id) ?? []);
  const [rent, setRent] = useState(str(p?.rent_monthly));
  const [charges, setCharges] = useState(str(p?.charges_monthly));
  // Qui paie la taxe foncière, quand ce n'est pas la règle ; null : la règle.
  const [payer, setPayer] = useState<TaxPayer | null>(taxPayerOf(p?.tax_payer));
  const [bought, setBought] = useState(p?.acquisition_date?.slice(0, 10) ?? "");
  const [price, setPrice] = useState(str(p?.acquisition_price));
  const [costs, setCosts] = useState(str(p?.acquisition_costs));
  const [surface, setSurface] = useState(str(p?.surface));
  const [rooms, setRooms] = useState(str(p?.rooms));
  const [busy, setBusy] = useState(false);

  // Des parts d'un fonds (SCPI, OPCI…) plutôt qu'un bien : ni commune ni surface, mais une société de gestion, un nombre de
  // parts, et des revenus distribués à la place d'un loyer.
  const shares = isShares(kind);
  const income = canEarn(kind);
  // Des logements ou des chambres loués à part : le loyer du bien est leur somme, et ne se saisit plus ici.
  const byUnits = (detail?.rentals?.length ?? 0) > 0;
  const v = amount(value);
  // La part du membre qui saisit : la sienne dans la répartition, ou celle qui vaut pour chacun.
  const part = split.on ? split.mine : shareFromPercent(share);
  const count = amount(units);
  const numbers = { rentMonthly: amount(rent), chargesMonthly: amount(charges), acquisitionPrice: amount(price), acquisitionCosts: amount(costs), surface: amount(surface), rooms: amount(rooms) };
  // Le droit n'est jugé, et renvoyé, que si la saisie l'a changé : une fiche corrigée ailleurs garde le sien tel quel.
  const rightChanged = formChanged(right, f?.right, scale);
  const rightOk = !rightChanged || !rightProblem(formTerms(right, scale), { scale, day: householdDay() });
  const valid = !!name.trim() && filled(v) && v >= 0 && part != null && !split.problem && rightOk && (count == null || (!Number.isNaN(count) && count >= 0)) && Object.values(numbers).every((n) => n == null || (!Number.isNaN(n) && n >= 0));
  // Seul, des parts sont à soi en entier : la part ne se demande que si elle a déjà été dite autrement.
  const askShare = !shares || several || share !== "100";
  // La taxe foncière : ce que la règle compte au membre, d'après sa part et son droit, et ce que chaque choix y change.
  // `held` : ce que les membres du foyer détiennent ensemble — payée « en entier », la taxe se répartit entre eux.
  const ours = shared && several;
  const mine = part ?? 0;
  const held = !ours ? mine : split.on ? (split.rows?.reduce((sum, r) => sum + r.share, 0) ?? 0) : mine * Math.max(1, split.members.length);
  // `company` : une société détient le bien — celui d'une SCI, les parts d'un fonds —, et c'est elle qui paie.
  const company = heldByCompany(kind);
  const taxOf = { share: mine, right: right.kind, held, company };
  // La question ne se pose que là où la taxe ne revient pas d'office au membre en entier, ou si la fiche en dit déjà
  // quelque chose ; pour des parts d'un fonds, seulement si une taxe foncière y a été rangée — sa ligne y renvoie.
  const askPayer = shares ? payer != null || (detail?.taxes.length ?? 0) > 0 : payer != null || mine < 1 || right.kind !== "pleine" || company;

  function adopt(id: number | null) {
    setAssetId(id);
    const a = loose.find((x) => x.id === id);
    if (!a) return;
    if (!name.trim()) setName(a.name);
    if (a.value != null) setValue(str(Number(a.value)));
    setShare(shareField(Number(a.share)));
  }

  async function save() {
    if (!valid || busy) return;
    const { surface: area, rooms: pieces, rentMonthly, ...kept } = numbers;
    // Le loyer d'un bien loué par logements n'est pas renvoyé : ce sont eux qui le portent.
    const amounts = byUnits ? kept : { ...kept, rentMonthly };
    const body: Record<string, unknown> = { name: name.trim(), ...amounts, acquisitionDate: bought || null, loanIds: linked };
    // Ce qui ne se demande pas pour ce genre n'est pas renvoyé : une fiche qui change de genre garde ce qu'elle savait.
    if (shares) {
      if (manager.trim() !== fact(SHARES_FACTS.manager)) body.manager = manager.trim() || null;
      if (units.trim() !== fact(SHARES_FACTS.units).replace(".", ",")) body.units = count;
    } else Object.assign(body, { city: city.trim() || null, surface: area, rooms: pieces == null ? null : Math.round(pieces) });
    if (kind) body.kind = kind;
    // La valeur porte sa date : elle n'est renvoyée que si elle change, pour ne pas la dater d'aujourd'hui à tort.
    if (!p || v !== f?.value) body.value = v;
    // Une part par membre remplace celle de tous : l'une ou l'autre part, jamais les deux.
    if (split.on) {
      if (!p || !sameSplit(split.rows, f?.memberShares)) body.memberShares = split.rows;
    } else if (!p || part !== f?.share || f?.memberShares) body.share = part;
    if (rightChanged) Object.assign(body, formBody(right, scale));
    // Le choix n'est renvoyé que s'il change : une fiche corrigée ailleurs garde le sien.
    if (!shares && (p ? payer !== taxPayerOf(p.tax_payer) : payer != null)) body.taxPayer = payer;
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
    <Sheet open onClose={onClose} back={onBack} title={p ? t("Modifier le bien") : t("Ajouter un bien")}>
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
        <label className="card block px-4 py-3">
          <span className="block text-xs text-muted">{t("Type de bien")}</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as PropertyKind)} className="w-full bg-transparent text-[16px] font-medium outline-none" data-property-kind>
            {!kind && <option value="">{p?.kind}</option>}
            {(["bien", "parts", "autre"] as const).map((group) => (
              <optgroup key={group} label={group === "bien" ? t("Un bien, en direct ou en SCI") : group === "parts" ? t("Des parts : la pierre-papier") : t("Autre##bien")}>
                {PROPERTY_KIND_IDS.filter((k) => PROPERTY_KIND_INFO[k].group === group).map((k) => (
                  <option key={k} value={k}>
                    {PROPERTY_KINDS[k]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <Field label={shares ? t("Nom de tes parts") : t("Nom du bien")} value={name} onChange={setName} text placeholder={shares ? t("Mes parts de SCPI…") : t("Appartement de Nantes, maison…")} />
        {shares ? (
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("Société de gestion (facultatif)")} value={manager} onChange={setManager} text />
            <Field label={t("Nombre de parts (facultatif)")} value={units} onChange={setUnits} />
          </div>
        ) : (
          <Field label={t("Commune (facultatif)")} value={city} onChange={setCity} text />
        )}
        <Field label={shares ? t("Ce que valent tes parts ({devise})", { devise: moneySymbol() }) : t("Valeur estimée du bien entier ({devise})", { devise: moneySymbol() })} value={value} onChange={setValue} />
        {shares && <Hint>{t("Le nombre de parts multiplié par leur valeur de retrait ou de revente, que donne le dernier relevé.")}</Hint>}
        {askShare && (
          <OwnerFields
            what={shares || kind === "sci" ? "parts" : "bien"}
            shared={shared}
            share={share}
            split={split}
            onChange={(s, pct) => {
              setShared(s);
              setShare(pct);
            }}
          />
        )}
        <RightFields form={right} onChange={setRight} full={filled(v) && part != null ? v * part : null} />
        {income &&
          (shares ? (
            <Field label={t("Revenus distribués par mois (facultatif)")} value={rent} onChange={setRent} />
          ) : (
            // Loué par logements, le loyer est leur somme : il se corrige sur chacun, depuis la fiche du bien.
            <>
              {byUnits ? (
                <Field label={t("Charges par mois")} value={charges} onChange={setCharges} />
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={t("Loyer par mois, hors charges")} value={rent} onChange={setRent} />
                  <Field label={t("Charges par mois")} value={charges} onChange={setCharges} />
                </div>
              )}
              {byUnits && <Hint>{t("Ce bien se loue par logements : son loyer ({montant} par mois) est la somme de leurs loyers, et se corrige sur chacun, depuis la fiche du bien.", { montant: money(p?.rent_monthly ?? 0) })}</Hint>}
            </>
          ))}
        {income && shares && <Hint>{t("Ce que les parts te versent, ramené au mois : un trimestre divisé par trois. La fiche en tire le rendement.")}</Hint>}
        {income && !shares && part != null && part < 1 && <Hint>{t("Le loyer et les charges du bien entier : sa fiche en tire ta part.")}</Hint>}
        {income && right.kind === "nue" && <Hint>{shares ? t("En nue-propriété, les revenus reviennent à l'usufruitier : ta fiche ne t'en compte pas.") : t("En nue-propriété, le loyer revient à l'usufruitier : ta fiche ne t'en compte pas.")}</Hint>}
        {askPayer && (
          <>
            <label className="card block px-4 py-3">
              <span className="block text-xs text-muted">{t("Qui paie la taxe foncière ?")}</span>
              <select value={payer ?? ""} onChange={(e) => setPayer(taxPayerOf(e.target.value))} className="w-full bg-transparent text-[16px] font-medium outline-none" data-tax-payer>
                {payerChoices({ ...taxOf, current: payer }).map((x) => (
                  <option key={x ?? "regle"} value={x ?? ""}>
                    {payerLabel(x, ours)}
                  </option>
                ))}
              </select>
            </label>
            <Hint>{chargeWhy(taxCharge({ ...taxOf, payer }))}</Hint>
          </>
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
          <summary className="cursor-pointer text-sm font-medium text-accent">{shares ? t("La souscription (facultatif)") : t("L'achat et la surface (facultatif)")}</summary>
          <div className="mt-3 space-y-2">
            <DateField label={shares ? t("Date de souscription") : t("Date d'acquisition")} value={bought} onChange={setBought} />
            <div className="grid grid-cols-2 gap-2">
              <Field label={shares ? t("Montant investi") : t("Prix d'acquisition")} value={price} onChange={setPrice} />
              <Field label={shares ? t("Frais de souscription") : t("Frais d'acquisition")} value={costs} onChange={setCosts} />
            </div>
            {!shares && (
              <div className="grid grid-cols-2 gap-2">
                <Field label={t("Surface (m²)")} value={surface} onChange={setSurface} />
                <Field label={t("Pièces")} value={rooms} onChange={setRooms} />
              </div>
            )}
          </div>
        </details>
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {p ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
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
export function LoanSheet({ loan, onClose, onBack, onRemoved }: { loan?: Loan | null; onClose: () => void; onBack?: () => void; onRemoved?: () => void }) {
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
  const [share, setShare] = useState(shareField(Number(loan?.share) || defaultShare(several)));
  const split = useSplit(loan?.memberShares, shared);
  const [busy, setBusy] = useState(false);
  // Le bien se lit dès que la liste des biens est là ; un choix fait entre-temps l'emporte.
  const chosen = property ?? current;

  const terms = { principal: amount(principal), rate: amount(rate), months: amount(months), insurance: amount(insurance) };
  const part = split.on ? split.mine : shareFromPercent(share);
  const termsOk = filled(terms.principal) && terms.principal > 0 && filled(terms.rate) && terms.rate >= 0 && terms.rate <= LOAN_LIMITS.rate && filled(terms.months) && Number.isInteger(terms.months) && terms.months >= 1 && terms.months <= LOAN_LIMITS.months && !!start && (terms.insurance == null || (!Number.isNaN(terms.insurance) && terms.insurance >= 0));
  const valid = !!name.trim() && part != null && !split.problem && (!computed || termsOk);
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
    if (split.on) {
      if (!loan || !sameSplit(split.rows, loan.memberShares)) body.memberShares = split.rows;
    } else if (!loan || part !== Number(loan.share ?? 1) || loan.memberShares) body.share = part;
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
    <Sheet open onClose={onClose} back={onBack} title={loan ? t("Modifier le crédit") : t("Ajouter un crédit")}>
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
          what="credit"
          shared={shared}
          share={share}
          split={split}
          onChange={(s, pct) => {
            setShared(s);
            setShare(pct);
          }}
        />
        <SheetActions>
          <button type="submit" disabled={!valid || busy} className={sheetSubmit}>
            {loan ? t("Enregistrer") : t("Ajouter")}
          </button>
        </SheetActions>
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
  // Une feuille atteinte par le choix y ramène par la flèche de son titre ; ouverte seule, elle n'a pas de retour.
  const viaChoice = useRef(false);
  if (kind === "choix") viaChoice.current = true;
  else if (kind == null) viaChoice.current = false;
  const back = viaChoice.current ? () => onPick("choix") : undefined;
  if (kind === "choix") return <AddChoice onPick={onPick} onClose={onClose} />;
  if (kind === "placement") return <AssetAddSheet onClose={onClose} onBack={back} />;
  if (kind === "bien") return <PropertySheet onClose={onClose} onBack={back} />;
  if (kind === "credit") return <LoanSheet onClose={onClose} onBack={back} />;
  return null;
}
