import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { currentScopeKey } from "./shell.ts";
import { t } from "../lib/i18n.ts";
import { COMMITMENT_TYPE_IDS, COMMITMENT_TYPE_LABELS } from "../lib/commitments.ts";
import type { PayslipYear } from "../lib/payslips.ts";
import { PROPERTY_KIND_IDS, PROPERTY_KIND_INFO, type MemberPart } from "../lib/properties.ts";
import type { RightValue } from "../lib/property-rights.ts";
import type { NamedShare } from "../lib/member-shares.ts";
import type { TaxCharge } from "../lib/property-tax.ts";
import type { RentalUnit } from "../lib/rental-units.ts";
import type { Comparisons, MonthFlow, RemainderChoice } from "../lib/real-remainder.ts";

/* Situation du foyer : types et requêtes des écrans. */

/** `share` : la part que ce crédit porte pour le membre ; absente d'une réponse gardée par l'appareil avant que le serveur ne la rende. */
export type LoanLine = { id: string; name: string; rate: number | null; endDate: string; remaining: number; monthly: number | null; progress: number; share?: number };
/** Le droit détenu sur un bien, tel que le serveur le rend : sa valeur du jour, et les termes saisis. */
export type HeldRight = RightValue & { manual: number | null; birth: string | null; end: string | null };
export type PropertyFigures = {
  value: number | null;
  valueDate: string | null;
  share: number;
  /**
   * La part de chaque membre, pour un bien commun que le foyer a réparti membre par membre — `share` est alors celle
   * du membre qui lit, 0 s'il n'en détient rien ; null quand la même part vaut pour tous, et absent d'une réponse
   * gardée par l'appareil avant que le serveur ne le rende.
   */
  memberShares?: NamedShare[] | null;
  /** Ce qui revient au membre ; absent d'une réponse gardée par l'appareil avant que le serveur ne le rende (`partOf` le recalcule). */
  mine?: MemberPart;
  /**
   * Le droit détenu — pleine propriété, nue-propriété, usufruit —, ce qu'il vaut en part de la pleine propriété
   * (`rate`), d'où vient ce chiffre (`basis`) et ce que le membre en a dit ; absent d'une réponse gardée par
   * l'appareil avant que le serveur ne le rende : c'est alors la pleine propriété.
   */
  right?: HeldRight;
  /**
   * La part de la taxe foncière qui est à la charge du membre, et d'où elle vient — la règle, ou le choix de la
   * fiche ; absente d'une réponse gardée par l'appareil avant que le serveur ne la rende (`chargeOf` la recalcule).
   */
  tax?: TaxCharge;
  debt: number;
  equity: number | null;
  monthlyLoans: number;
  acquisitionTotal: number | null;
  grossYield: number | null;
  monthlyCashflow: number | null;
  loans: LoanLine[];
};
export type Property = {
  id: string;
  owner_user_id: number | null;
  name: string;
  kind: string;
  city: string | null;
  surface: number | null;
  rooms: number | null;
  acquisition_date: string | null;
  acquisition_price: number | null;
  acquisition_costs: number | null;
  rent_monthly: number | null;
  charges_monthly: number | null;
  deposit: number | null;
  lease_kind: string | null;
  lease_start: string | null;
  next_rent_revision: string | null;
  tax_regime: string | null;
  /** Qui paie la taxe foncière, quand ce n'est pas la règle (« tout », « part », « rien ») ; null, ou absent d'une réponse gardée par l'appareil : la règle. */
  tax_payer?: string | null;
  asset_id: number | null;
  figures: PropertyFigures;
  /** Les logements ou les chambres loués à part sous ce bien ; absent d'une réponse gardée par l'appareil avant que le serveur ne les rende. */
  rentals?: RentalUnit[];
};
export type Fact = { fact_key: string; label: string; value: string; unit: string | null; as_of: string | null };
export type DocLine = { id: number; title: string; kind: string; doc_date: string | null; expires_at?: string | null; file_mime?: string | null };
export type PropertyDetail = {
  property: Omit<Property, "figures" | "rentals">;
  figures: PropertyFigures;
  /** Les logements ou les chambres loués à part sous ce bien — son loyer est alors la somme de ceux qui sont loués ; absent d'une réponse gardée par l'appareil avant que le serveur ne les rende. */
  rentals?: RentalUnit[];
  facts: Fact[];
  documents: DocLine[];
  /** `mine` : ce qui en est à la charge du membre ; absent d'une réponse gardée par l'appareil avant que le serveur ne le rende. */
  taxes: { year: number; total: number | null; teom: number | null; notes: string | null; mine?: number | null }[];
  commitments: { id: number; label: string; type: string; status: string; monthly: number | null; annual: number | null }[];
  tasks: { id: number; kind: string; title: string; due_date: string | null; status: string }[];
};

export type Commitment = {
  id: number;
  owner_user_id: number | null;
  label: string;
  group_name: string | null;
  type: string;
  status: string;
  monthly: number | null;
  annual: number | null;
  monthly_equiv: number;
  category_id: string | null;
  match_pattern: string | null;
  label_regex: string | null;
  property_id: string | null;
  provider: string | null;
  start_date: string | null;
  end_date: string | null;
  renewal_date: string | null;
  notice_days: number | null;
  notes: string | null;
  /** Dernier paiement retrouvé ; `total` et `count` : ce que son mois a porté en tout (absents d'une réponse gardée par l'appareil avant que le serveur ne les rende). */
  last_seen: { date: string; amount: number; total?: number; count?: number } | null;
};
export type Budget = {
  commitments: Commitment[];
  income: { id: number; person: string; label: string; kind: string; monthly: number | null; annual_gross: number | null; notes: string | null }[];
  actualByPoste: { poste: string; monthly: number }[];
  /** Charges fixes par type d'engagement, lues par l'assistant ; absentes d'une réponse gardée par l'appareil avant que le serveur ne les rende (l'écran calcule ses sections lui-même, par la même règle). */
  fixedByType?: { type: string; count: number; monthly: number; annual: number }[];
  totals: { fixedMonthly: number; incomeMonthly: number; remainingAfterFixed: number; actualMonthly: number; remainingAfterActual: number };
  /**
   * Avec quoi le membre compare son reste réel (`choice`), ce qu'il vaut sous chaque comparaison, les douze derniers
   * mois un à un et le tableau par poste de chaque période (src/lib/real-remainder.ts). Absent d'une réponse gardée
   * par l'appareil avant que le serveur ne le rende : l'écran montre alors les totaux d'avant, sans le choix.
   */
  remainder?: BudgetRemainder;
};
export type BudgetRemainder = { choice: RemainderChoice; first: string | null; bars: MonthFlow[]; figures: Comparisons; byPoste: Record<"3m" | "12m" | "annee", { poste: string; monthly: number }[]> };

export type TaxReturn = {
  income_year: number;
  /** Déclarant : 0 pour la déclaration commune du foyer, sinon le membre. */
  owner_user_id: number;
  /** Membre déclarant (null : déclaration commune). */
  owner: { id: number; name: string } | null;
  /** Le membre peut dire si c'est la déclaration du foyer ou la sienne. */
  editable: boolean;
  notice_year: number | null;
  parts: number | null;
  situation: string | null;
  /** Salaires déclarés par chaque membre, dans l'ordre des membres. */
  salaries: { user_id: number; name: string; amount: number }[];
  other_income: number | null;
  taxable_income: number | null;
  rfr: number | null;
  net_tax: number | null;
  social_levies: number | null;
  total: number | null;
  decote: number | null;
  credits: number | null;
  balance: number | null;
  tmi: number | null;
  avg_rate: number | null;
  credits_detail: string | null;
  notes: string | null;
  document_id: number | null;
};
export type Taxes = {
  scope: "foyer" | "moi";
  /** Le foyer compte plusieurs membres : une déclaration peut être commune ou personnelle. */
  several: boolean;
  /** Le membre partage-t-il ses revenus avec le foyer ? */
  sharing: boolean;
  /** Vue du foyer : membres dont les déclarations personnelles ne sont pas comptées, faute de partage. */
  withheld: string[];
  returns: TaxReturn[];
  /** `mine`, `charge` : ce qui en est à la charge du membre, et pourquoi ; absents d'une réponse gardée par l'appareil avant que le serveur ne les rende — la taxe y vaut alors pour son montant entier. */
  propertyTaxes: { year: number; property_id: string; property_name: string | null; base: number | null; contributions: number | null; teom: number | null; fees: number | null; total: number | null; notes: string | null; document_id: number | null; mine?: number | null; charge?: TaxCharge }[];
  documents: DocLine[];
};

export type Retirement = {
  simulations: { id: number; simulated_on: string; label: string; age: number | null; quarters: number | null; base_pension: number | null; complementary: number | null; gross_monthly: number | null; net_monthly: number | null; adjustment: string | null; source: string; /** Nom du scénario de la ligne ; null pour une estimation officielle. */ scenario?: string | null; notes: string | null; /** Les hypothèses d'une ligne que Pécule a estimée (JSON, `Estimate`) ; absent d'une réponse gardée par l'appareil avant que le serveur ne le rende. */ estimate?: string | null }[];
  career: { id: number; period: string; start_year: number | null; end_year: number | null; employer: string | null; income: number | null; quarters: number | null; points: number | null; notes: string | null }[];
  facts: Fact[];
  documents: DocLine[];
};

export type Projections = {
  /** `shared` : poche commune au foyer ; absent d'une réponse gardée par l'appareil avant que le serveur ne le rende. */
  rows: { scenario: string; horizon_year: number; poche: string; value: number | null; hypothesis: string | null; as_of: string | null; shared?: number | boolean }[];
  totals: Record<string, number>;
  documents: { id: number; title: string }[];
};

/** Un mouvement du journal crypto ; `type` : un genre de `EVENT_KINDS`, ou le texte gardé d'une reprise. */
export type CryptoEvent = {
  id: number;
  date: string;
  /** Dernier jour, quand le mouvement résume une période. */
  end_date?: string | null;
  title: string;
  asset: string | null;
  type: string | null;
  platform: string | null;
  quantity: number | null;
  value: number | null;
  /** Cours unitaire noté et frais, dans la devise du foyer. */
  price?: number | null;
  fee?: number | null;
  /** fait | attente */
  status?: string;
  note: string | null;
  /** Opération bancaire que le mouvement raconte, s'il a été noté depuis elle. */
  transaction_id?: string | null;
};

/** Mouvement que Pécule propose de noter : une opération bancaire vers une plateforme, ou un solde qui a bougé à une synchronisation. */
export type CryptoProposal = {
  ref: string;
  /** fichier : une ligne de l'export d'une appli, que le membre choisit de noter. */
  origin: "banque" | "synchro" | "fichier";
  date: string;
  /** Synchronisation : jour de la lecture d'avant. */
  since: string | null;
  type: string;
  asset: string | null;
  quantity: number | null;
  value: number | null;
  /** Cours d'exécution et frais retrouvés dans le registre de l'exchange, quand la clé permet de le lire. */
  price?: number | null;
  fee?: number | null;
  platform: string | null;
  fromPlatform: string | null;
  direction: "in" | "out" | null;
  /** Banque : libellé de l'opération et compte. */
  label: string | null;
  account: string | null;
};
/** Sommes d'une période du journal : dépôts, retraits, frais notés, et le nombre de mouvements faits. */
export type CryptoFigures = { deposited: number; withdrawn: number; fees: number; count: number };
export type CryptoJournal = { events: CryptoEvent[]; proposals?: CryptoProposal[]; totals?: { total: CryptoFigures; years: (CryptoFigures & { year: string })[] } };

/** `looseAssets` : placements « immobilier » qui ne sont la valeur d'aucun bien (un bien saisi peut en reprendre un) ; absents d'une réponse gardée par l'appareil avant que le serveur ne les rende. */
export type LooseAsset = { id: number; name: string; value: number | null; share: number };
export const useProperties = () => useQuery({ queryKey: ["properties"], queryFn: () => api<{ properties: Property[]; looseAssets?: LooseAsset[] }>("/properties") });
export const useProperty = (id: string) => useQuery({ queryKey: ["property", id], queryFn: () => api<PropertyDetail>(`/properties/${encodeURIComponent(id)}`) });
export const useBudget = () => useQuery({ queryKey: ["budget"], queryFn: () => api<Budget>("/budget") });

const REMAINDER_KEY = ["budget", "remainder"];

/**
 * Change avec quoi le reste réel se compare. L'écran suit aussitôt — toutes les comparaisons sont déjà dans la
 * réponse —, et le serveur garde le choix pour le membre : son autre appareil et l'assistant lisent le même chiffre.
 * Un choix que le serveur n'a pas pu garder est repris.
 */
export function useRemainderChoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: REMAINDER_KEY,
    mutationFn: (patch: Partial<RemainderChoice>) => api<Budget>("/budget/remainder", { method: "PUT", json: patch }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ["budget"], exact: true });
      const before = qc.getQueryData<Budget>(["budget"]);
      qc.setQueryData<Budget>(["budget"], (b) => (b?.remainder ? { ...b, remainder: { ...b.remainder, choice: { ...b.remainder.choice, ...patch } } } : b));
      return { before };
    },
    onError: (_error, _patch, context) => {
      if (context?.before) qc.setQueryData(["budget"], context.before);
    },
    // Deux choix faits coup sur coup : seule la réponse du dernier fait foi, sans quoi l'écran reviendrait un instant au premier.
    onSuccess: (data) => {
      if (qc.isMutating({ mutationKey: REMAINDER_KEY }) === 1) qc.setQueryData(["budget"], data);
    },
  });
}
// Revenus et impôts dépendent du périmètre Foyer / Moi : la clé le porte, et l'écran garde ses chiffres pendant la bascule.
export const useTaxes = () => useQuery({ placeholderData: keepPreviousData, queryKey: ["taxes", currentScopeKey()], queryFn: () => api<Taxes>("/taxes") });
export const useRetirement = () => useQuery({ queryKey: ["retirement"], queryFn: () => api<Retirement>("/retirement") });
export const useProjections = () => useQuery({ queryKey: ["projections"], queryFn: () => api<Projections>("/projections") });
/** Mouvement lu dans l'export d'une appli, tel qu'elle l'écrit ; `type` : le genre du journal qui lui ressemble. */
export type CryptoSourceMove = { ref: string; at: string; kind: string; type: string | null; symbol: string; amount: number; noted: boolean };
export const useCryptoSourceMoves = (portfolioId: string, limit: number) =>
  useQuery({
    placeholderData: keepPreviousData,
    queryKey: ["crypto-source-moves", portfolioId, limit],
    queryFn: () => api<{ name: string; total: number; moves: CryptoSourceMove[] }>(`/crypto/sources/${encodeURIComponent(portfolioId)}/moves?limit=${limit}`),
  });
export const useCryptoEvents = () => useQuery({ queryKey: ["crypto-events"], queryFn: () => api<CryptoJournal>("/crypto/events") });

/** Le nom de chaque nature d'engagement (`src/lib/commitments.ts`), dans la langue du membre. */
export const COMMITMENT_TYPES: Record<string, string> = Object.fromEntries(COMMITMENT_TYPE_IDS.map((k) => [k, t(COMMITMENT_TYPE_LABELS[k])]));
export const COMMITMENT_STATUS: Record<string, string> = { actif: t("Actif##engagement"), a_verifier: t("À vérifier"), a_completer: t("À compléter"), resilie: t("Résilié"), non_compte: t("Non compté") };
/** Le nom de chaque genre de bien (`src/lib/properties.ts`), dans la langue du membre. */
export const PROPERTY_KINDS: Record<string, string> = Object.fromEntries(PROPERTY_KIND_IDS.map((k) => [k, t(PROPERTY_KIND_INFO[k].label)]));

export type Payslip = { user_id: number; period: string; employer: string; gross: number | null; net_taxable: number | null; income_tax: number | null; net_paid: number | null; bonus: number | null; tax_rate: number | null; document_id: number | null; notes: string | null };
export type Payslips = {
  scope: "foyer" | "moi";
  /** Membres comptés qui ont au moins un bulletin, dans l'ordre des membres. */
  members: { id: number; name: string; me: boolean }[];
  /** Vue du foyer : membres dont les revenus ne sont pas comptés, faute de partage. */
  withheld: string[];
  several: boolean;
  sharing: boolean;
  payslips: Payslip[];
  years: PayslipYear[];
};
export const usePayslips = () => useQuery({ placeholderData: keepPreviousData, queryKey: ["payslips", currentScopeKey()], queryFn: () => api<Payslips>("/payslips") });

/** Partage de ses revenus avec le foyer (Réglages → Membres). */
export const useSharing = () => useQuery({ queryKey: ["sharing"], queryFn: () => api<{ income: boolean; several: boolean }>("/sharing") });

/* ---------- Enveloppes et objectifs d'épargne ---------- */

export type Envelope = {
  id: number;
  private: boolean;
  scope: "poste" | "categorie";
  ref: string;
  label: string;
  poste: string | null;
  monthly: number;
  alertPct: number;
  spent: number;
  left: number;
  pct: number;
  projected: number | null;
  average: number;
  state: "ok" | "alerte" | "depasse";
};
export type EnvelopeCandidates = { postes: { ref: string; label: string; average: number }[]; categories: { ref: string; label: string; poste: string | null; average: number }[] };
export const useEnvelopes = () => useQuery({ placeholderData: keepPreviousData, queryKey: ["envelopes", currentScopeKey()], queryFn: () => api<{ envelopes: Envelope[]; candidates: EnvelopeCandidates }>("/envelopes") });

export type Goal = {
  id: number;
  private: boolean;
  name: string;
  emoji: string | null;
  target: number;
  targetDate: string | null;
  assetId: number | null;
  assetName: string | null;
  current: number;
  currentManual: number | null;
  pct: number;
  remaining: number;
  monthsLeft: number | null;
  monthlyNeeded: number | null;
  notes: string | null;
  status: string;
};
export const useGoals = () => useQuery({ queryKey: ["goals"], queryFn: () => api<{ goals: Goal[] }>("/goals") });
