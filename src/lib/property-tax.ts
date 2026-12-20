import { tk } from "./i18n.ts";
import { sharePercent } from "./properties.ts";
import type { Right } from "./property-rights.ts";

/*
 * La taxe foncière d'un bien, et ce qui en est à la charge du membre. L'avis porte le montant du bien entier ; ce que
 * le membre en paie tient à ce qu'il détient. La règle d'origine : rien pour un nu-propriétaire — c'est l'usufruitier
 * qui la doit —, la quote-part sinon. En France, relevé le 20/12/2026 : l'article 1400, II du code général des
 * impôts, tel que le cite le BOFiP (BOI-IF-TFB-10-20-20, § 1 et 10, version du 10/01/2019 : « la taxe foncière est
 * établie au nom de l'usufruitier », et le nom du nu-propriétaire au rôle ne le rend pas solidaire) — Légifrance n'a
 * pas pu être lu ce jour-là — ; et, pour l'indivision, la fiche F263 de service-public.gouv.fr (vérifiée le
 * 02/10/2026 : chaque indivisaire paie sa part « en fonction de sa part dans l'indivision », sans solidarité).
 * Ailleurs, c'est l'usage le plus courant, et l'écran ne le dit pas comme une loi. Le foyer peut dire autrement, sur
 * la fiche du bien (`TAX_PAYERS`) : il la paie en entier, pour sa quote-part même en nue-propriété, ou pas du tout.
 *
 * Un bien qu'une société détient — le bien d'une SCI, les parts d'un fonds (`heldByCompany`) — n'est pas au membre :
 * rien n'est à sa charge, quelle que soit la part qu'il a de la société. La taxe est établie au nom du propriétaire
 * (fiche F59 de service-public.gouv.fr, vérifiée le 25/09/2026, lue le 20/12/2026 : « La taxe foncière est établie
 * au nom de celui qui est propriétaire au 1er janvier ») ; que ce propriétaire soit ici la société est une déduction,
 * pas une citation. La 1.135.0 comptait à l'associé sa quote-part — tout, pour qui tient le bien « en entier » —, et
 * l'assistant lisait « la taxe foncière est à sa charge » d'un bien dont la société paie l'avis (relevé le 20/12/2026
 * sur une vraie installation). Le foyer peut là aussi dire autrement : un associé qui tient à compter sa part.
 *
 * Le choix est celui du bien, pas d'un membre : il dit l'arrangement entre ceux qui le détiennent dans Pécule et les
 * autres propriétaires. Ce qui en revient à chaque membre s'en déduit (`taxCharge`) — un bien commun payé « en
 * entier » se répartit entre les membres d'après leurs parts.
 */

/** Ce que le foyer dit de qui paie, quand ce n'est pas la règle : en entier, pour sa quote-part, pas du tout. */
export const TAX_PAYERS = ["tout", "part", "rien"] as const;
export type TaxPayer = (typeof TAX_PAYERS)[number];

/** Le choix écrit en base, ramené à l'un des trois ; null : la règle. */
export const taxPayerOf = (v: string | null | undefined): TaxPayer | null => ((TAX_PAYERS as readonly string[]).includes(v ?? "") ? (v as TaxPayer) : null);

/** Leur nom, pour une confirmation de l'assistant ; « regle » : le choix retiré. À traduire au moment de l'afficher. */
export const TAX_PAYER_LABELS: Record<TaxPayer | "regle", string> = {
  regle: tk("Selon la règle"),
  tout: tk("En entier"),
  part: tk("Pour sa quote-part"),
  rien: tk("Par quelqu'un d'autre"),
};

/**
 * D'où vient la part comptée : la règle — un bien entier à soi, une quote-part, une nue-propriété, un usufruit, un
 * bien qu'une société détient —, ou le choix du foyer.
 */
export type TaxBasis = "entier" | "part" | "nue" | "usufruit" | "societe" | "choix-tout" | "choix-part" | "choix-rien";

/** Ce qui est à la charge du membre : la part de la taxe (`rate`, de 0 à 1), d'où elle vient, et le choix du foyer. */
export type TaxCharge = { payer: TaxPayer | null; rate: number; basis: TaxBasis };

const clamp = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const cents = (v: number) => Math.round(v * 100) / 100;

/**
 * La part de la taxe foncière d'un bien qui est à la charge du membre. `share` : sa quote-part du bien ; `right` : le
 * droit détenu ; `held` : la somme des quotes-parts des membres du foyer qui le détiennent — la sienne seule pour un
 * bien qui n'est qu'à lui. Payée « en entier », la taxe se répartit entre eux d'après ces parts. `company` : une
 * société détient le bien (`heldByCompany`) — sans choix du foyer, c'est elle qui paie.
 */
export function taxCharge(o: { payer: string | null | undefined; share: number; right: Right; held: number; company?: boolean }): TaxCharge {
  const payer = taxPayerOf(o.payer);
  const share = clamp(o.share);
  if (payer === "rien") return { payer, rate: 0, basis: "choix-rien" };
  if (payer === "part") return { payer, rate: share, basis: "choix-part" };
  if (payer === "tout") return { payer, rate: share > 0 && o.held > 0 ? clamp(share / o.held) : 0, basis: "choix-tout" };
  if (o.company) return { payer, rate: 0, basis: "societe" };
  if (o.right === "nue") return { payer, rate: 0, basis: "nue" };
  if (o.right === "usufruit") return { payer, rate: share, basis: "usufruit" };
  return { payer, rate: share, basis: share >= 1 ? "entier" : "part" };
}

/**
 * Les choix que la feuille d'un bien propose : la règle (null) d'abord, puis ceux qui changent ce qui est compté au
 * membre — proposer « pour ma quote-part » à qui la règle la compte déjà ne ferait que deux lignes pour une même
 * chose —, et celui que la fiche porte déjà, pour qu'il reste choisi.
 */
export function payerChoices(o: { current: string | null | undefined; share: number; right: Right; held: number; company?: boolean }): (TaxPayer | null)[] {
  const current = taxPayerOf(o.current);
  const rule = taxCharge({ ...o, payer: null }).rate;
  return [null, ...TAX_PAYERS.filter((p) => p === current || taxCharge({ ...o, payer: p }).rate !== rule)];
}

/** Y a-t-il quelque chose à dire ? Rien pour un bien entier à soi, payé selon la règle : la taxe est la sienne. */
export const chargeShown = (c: TaxCharge | null | undefined): c is TaxCharge => !!c && (c.payer != null || c.basis !== "entier");

/** Ce qu'une taxe coûte au membre : sa part du montant de l'avis ; null sans montant. */
export const borne = (total: number | string | null | undefined, c: Pick<TaxCharge, "rate">): number | null => (total == null || total === "" || Number.isNaN(Number(total)) ? null : cents(Number(total) * c.rate));

/**
 * La même chose pour l'assistant, en une phrase de français : elle ne s'affiche nulle part — les mots de l'écran sont
 * ceux de `src/client/propertyTax.ts`. `mine`, `total` : la dernière taxe connue, déjà mise en forme.
 */
export function chargeReading(c: TaxCharge, last?: { year: number; total: string; mine: string } | null): string {
  const pct = `${sharePercent(c.rate)} %`;
  const why: Record<TaxBasis, string> = {
    entier: "le bien est à lui en entier : la taxe foncière est à sa charge",
    part: `la taxe foncière est à sa charge pour sa quote-part, ${pct}`,
    nue: "nu-propriétaire, il ne doit pas la taxe foncière : elle est à la charge de l'usufruitier",
    societe: "le bien est détenu par une société (une SCI, un fonds) dont il a des parts : c'est elle, la propriétaire, qui paie la taxe foncière, et rien n'est à sa charge",
    usufruit: c.rate >= 1 ? "usufruitier, il doit la taxe foncière en entier" : `usufruitier, il doit la taxe foncière pour la part dont il a l'usufruit, ${pct}`,
    "choix-tout": c.rate >= 1 ? "la fiche dit qu'il paie la taxe foncière en entier" : `la fiche dit que le foyer paie la taxe foncière en entier : ${pct} lui en reviennent, d'après les parts des membres`,
    "choix-part": `la fiche dit qu'il paie la taxe foncière pour sa quote-part, ${pct}`,
    "choix-rien": "la fiche dit que quelqu'un d'autre paie la taxe foncière : rien n'est à sa charge",
  };
  const head = `Taxe foncière : ${why[c.basis]}.`;
  const amount = last ? ` Celle de ${last.year} est de ${last.total} pour le bien entier, dont ${last.mine} à sa charge (taxes[].mine).` : "";
  const how = c.payer ? " Ce choix se change par update_property (tax_payer)." : c.basis === "entier" ? "" : " Si le foyer fait autrement, update_property (tax_payer) le dit.";
  return `${head}${amount}${how}`;
}
