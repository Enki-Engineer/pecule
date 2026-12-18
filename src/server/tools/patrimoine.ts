import { z } from "zod";
import { exec, one, q } from "../db.ts";
import { updateAsset, updateCryptoPosition } from "../actions.ts";
import { computeWealth, refreshWealth, snapshotWealth } from "../wealth.ts";
import { LOAN_LIMITS, formatDuration, monthlyPayment, summarizeLoan, type ScheduleRow } from "../../lib/loans.ts";
import { PROPERTY_KIND_IDS, PROPERTY_KIND_LABELS, isShares, sharePercent } from "../../lib/properties.ts";
import { ASSET_KIND_IDS, ASSET_KIND_INFO } from "../../lib/assets.ts";
import { saveLoan } from "../loans.ts";
import { loanShareSql, splitOf } from "../member-shares.ts";
import { saveProperty } from "../properties.ts";
import { rightDetails, rightFields, rightInputs } from "./droits.ts";
import { memberSharesInput, mineIn, splitAsked, splitDetails } from "./parts.ts";
import { ToolError, change, day, longDate, money, field, r2, readTool, today, writeTool } from "./registry.ts";
import { locale, t as tr, tk } from "../../lib/i18n.ts";

/** Nature d'un placement dans un texte de confirmation : l'identifiant reste la valeur, on ne traduit qu'à l'affichage. */
const ASSET_CATEGORIES: Record<string, string> = { epargne: tk("Épargne"), placement: tk("Placement"), immobilier: tk("immobilier"), autre: tk("autre") };

/* Patrimoine : comptes, placements, crypto, crédits. */

const getWealth = readTool({
  name: "get_wealth",
  progress: tk("Calcul du patrimoine…"),
  description:
    "Patrimoine de l'utilisateur : net, brut, dettes, répartition, comptes, placements (avec leur asset_id), crypto regroupée par jeton, positions crypto saisies à la main (position_id), crédits. Un placement peut porter payout_match : le texte du libellé des versements qu'il rapporte (coupons, intérêts, ce qu'une plateforme reverse) — search_transactions avec ce texte en donne la liste ; valuation « versements » : sa valeur est le dernier versement reçu, mise à jour seule. Un bien détenu en nue-propriété ou en usufruit porte right, right_rate (ce que vaut ce droit, en part de la pleine propriété) et counted, ce que le patrimoine en compte (value × share × right_rate) — pas value × share.",
  input: z.object({}),
  async run({ userId }) {
    const w = await computeWealth(userId);
    return {
      date: w.date,
      net: w.net,
      gross: w.gross,
      debts: w.debts,
      by_category: w.byCategory,
      accounts: w.accounts.map((a) => ({ name: a.display_name ?? a.name, balance: a.balance, share: a.share })),
      assets: w.assets.map((a) => ({
        asset_id: a.id,
        name: a.name,
        category: a.category,
        valuation: a.valuation,
        value: a.value,
        share: a.share,
        value_date: a.valueDate,
        quantity: a.quantity,
        cash: a.cash,
        price: a.price,
        invested: a.invested,
        // Ce que c'est (livret_a, assurance_vie, pea… ; null : non précisé).
        kind: a.kind ?? null,
        // Texte des versements reçus (coupons, intérêts…) ; valuation « versements » : la valeur est le dernier versement.
        payout_match: a.payoutMatch,
        // Un droit démembré : le patrimoine compte ce que vaut le droit, pas la part du bien.
        ...(a.right.kind !== "pleine" && { right: a.right.kind, right_rate: a.right.rate, counted: a.shareValue }),
      })),
      crypto: {
        total: w.crypto.total,
        change_24h_pct: w.crypto.change24h,
        // Regroupé par crypto (la synchro CoinStats donne une ligne par portefeuille, longue traîne comprise).
        by_coin: Object.values(
          w.crypto.positions.reduce<Record<string, { symbol: string; quantity: number; value: number; portfolios: string[] }>>((acc, p) => {
            const k = p.symbol.toUpperCase();
            acc[k] ??= { symbol: p.symbol, quantity: 0, value: 0, portfolios: [] };
            acc[k].quantity += p.manual_value != null ? 0 : p.quantity;
            acc[k].value += p.value ?? 0;
            if (p.location) acc[k].portfolios.push(p.location);
            return acc;
          }, {}),
        )
          .sort((a, b) => b.value - a.value)
          .slice(0, 25)
          .map((c) => ({ ...c, value: r2(c.value) })),
        // Seules les lignes saisies à la main sont modifiables (update_crypto_position) ; les autres viennent de CoinStats ou de la blockchain.
        manual_positions: w.crypto.positions
          .filter((p) => p.source === "manuel")
          .map((p) => ({ position_id: p.id, symbol: p.symbol, quantity: p.quantity, price: p.price, value: p.value, manual_value: p.manual_value })),
      },
      loans: w.loans.map((l) => ({ loan_id: l.id, name: l.name, remaining: l.summary.remaining, share: l.share, progress: l.summary.progress, end_date: l.end_date })),
    };
  },
});

const getLoan = readTool({
  name: "get_loan",
  progress: tk("Lecture du crédit…"),
  description: "Détail d'un crédit immobilier : capital restant dû, prochaine échéance, échéances à venir, coût total. loan.share est la part que le crédit porte pour le membre ; loan.member_shares, la part de chaque membre quand un crédit commun n'est pas dû pour la même part par chacun (null sinon).",
  input: z.object({ loan_id: z.string().max(32) }),
  async run({ userId }, { loan_id }) {
    const row = await one<Record<string, unknown> & { principal: number; disbursed: number | null; member_share: number }>(
      `SELECT l.*, ${loanShareSql("l")} AS member_share FROM loans l WHERE l.id = ? AND (l.owner_user_id IS NULL OR l.owner_user_id = ?)`,
      [userId, loan_id, userId],
    );
    if (!row) throw new ToolError("Crédit introuvable");
    // `share` : la part que le crédit porte pour le membre ; `member_shares` : la répartition, s'il y en a une.
    const { member_share, ...kept } = row;
    const loan = { ...kept, share: Number(member_share), member_shares: await splitOf("loan", loan_id) };
    const schedule = await q<ScheduleRow>(
      "SELECT rang, date, payment, principal, interest, insurance, deferred_interest, remaining FROM loan_schedule WHERE loan_id = ? ORDER BY rang",
      [loan_id],
    );
    const d = today();
    return { loan, summary: summarizeLoan(schedule, Number(loan.disbursed ?? loan.principal), d), next_12_payments: schedule.filter((s) => s.date > d).slice(0, 12) };
  },
});

const updateAssetTool = writeTool({
  name: "update_asset",
  description:
    "Met à jour un placement : value pour une valeur saisie à la main (livret, assurance vie…), quantity/cash pour un placement coté (PEA : nombre de parts et espèces). payout_match : texte du libellé des versements qu'il rapporte (coupons d'une obligation, intérêts, ce qu'une plateforme reverse) — sa fiche en montre alors l'historique, le total par année et le rendement ; chaîne vide pour ne plus les suivre. value_follows_payouts : true pour un portefeuille vidé à chaque versement (sa valeur devient le dernier versement reçu et se met à jour seule), false pour revenir à une valeur saisie.",
  input: z.object({
    asset_id: z.number().int(),
    value: z.number().optional(),
    quantity: z.number().optional(),
    cash: z.number().optional(),
    payout_match: z.string().max(120).optional().describe("Texte présent dans le libellé des versements reçus ; \"\" pour arrêter le suivi"),
    value_follows_payouts: z.boolean().optional().describe("La valeur du placement est le dernier versement reçu"),
  }),
  async describe({ userId }, i) {
    const a = await one<{ name: string; value: number | null; quantity: number | null; cash: number | null; payout_match: string | null; valuation: string }>(
      "SELECT name, value, quantity, cash, payout_match, valuation FROM assets WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)",
      [i.asset_id, userId],
    );
    if (!a) throw new ToolError("Placement introuvable");
    const details: string[] = [];
    if (i.value !== undefined) details.push(change(tr("Valeur"), money(Number(a.value ?? 0)), money(i.value)));
    if (i.quantity !== undefined) details.push(change(tr("Parts##titres"), a.quantity ?? 0, i.quantity));
    if (i.cash !== undefined) details.push(change(tr("Espèces"), money(Number(a.cash ?? 0)), money(i.cash)));
    if (i.payout_match !== undefined) details.push(change(tr("Versements reçus"), a.payout_match ?? "—", i.payout_match.trim() || "—"));
    if (i.value_follows_payouts !== undefined)
      details.push(change(tr("Valeur"), a.valuation === "versements" ? tr("le dernier versement reçu") : tr("saisie à la main"), i.value_follows_payouts ? tr("le dernier versement reçu") : tr("saisie à la main")));
    return { label: tr("Mettre à jour « {nom} »", { nom: a.name }), details };
  },
  async run({ userId }, i) {
    await updateAsset(userId, i.asset_id, { value: i.value, quantity: i.quantity, cash: i.cash, payoutMatch: i.payout_match, followPayouts: i.value_follows_payouts });
    return "Fait : placement mis à jour.";
  },
});

const updateCrypto = writeTool({
  name: "update_crypto_position",
  description:
    "Met à jour une position crypto SAISIE À LA MAIN : quantity, ou manual_value pour une ligne valorisée à la main. Les positions synchronisées (CoinStats, blockchain) ne se modifient pas ici.",
  input: z.object({ position_id: z.number().int(), quantity: z.number().min(0).optional(), manual_value: z.number().optional() }),
  async describe({ userId }, i) {
    const p = await one<{ name: string; symbol: string; quantity: number; manual_value: number | null }>(
      "SELECT name, symbol, quantity, manual_value FROM crypto_positions WHERE id = ? AND owner_user_id = ?",
      [i.position_id, userId],
    );
    if (!p) throw new ToolError("Position introuvable");
    const details: string[] = [];
    if (i.quantity !== undefined) details.push(change(tr("Quantité"), `${Number(p.quantity)} ${p.symbol}`, `${i.quantity} ${p.symbol}`));
    if (i.manual_value !== undefined) details.push(change(tr("Valeur"), money(Number(p.manual_value ?? 0)), money(i.manual_value)));
    return { label: tr("Mettre à jour la position « {nom} »", { nom: p.name }), details };
  },
  async run({ userId }, i) {
    await updateCryptoPosition(userId, i.position_id, { quantity: i.quantity, manualValue: i.manual_value });
    return "Fait : position mise à jour.";
  },
});

const addAsset = writeTool({
  name: "add_asset",
  description:
    "Ajoute un placement ou un compte d'épargne au patrimoine de l'utilisateur (livret, PEA, assurance vie, épargne salariale…), valorisé à la main. Pour changer ensuite sa valeur : update_asset.",
  input: z.object({
    name: z.string().min(2).max(160).describe("Nom affiché (ex. « Livret A de Camille »)"),
    category: z.enum(["epargne", "placement", "immobilier", "autre"]).describe("epargne = livrets ; placement = PEA, assurance vie, titres"),
    kind: z.enum(ASSET_KIND_IDS).optional().describe("Ce que c'est, quand l'utilisateur le dit : livret_a, ldds, lep, pel, assurance_vie, pea, compte_titres, epargne_retraite, epargne_salariale, or… (la poche en découle)"),
    value: z.number().min(0),
    institution: z.string().max(255).nullable().optional().describe("Banque ou établissement"),
    invested: z.number().min(0).nullable().optional().describe("Montant versé, pour un placement"),
    notes: z.string().max(2000).nullable().optional(),
  }),
  async describe({ userId }, i) {
    const same = await one("SELECT id FROM assets WHERE owner_user_id = ? AND name = ?", [userId, i.name]);
    if (same) throw new ToolError(`Un placement « ${i.name} » existe déjà : utilise update_asset pour changer sa valeur`);
    return { label: tr("Ajouter « {nom} » à ton patrimoine", { nom: i.name }), details: [field(tr("Valeur"), money(i.value)), i.kind ? tr(ASSET_KIND_INFO[i.kind].label) : tr(ASSET_CATEGORIES[i.category] ?? i.category), i.institution ?? null].filter((x): x is string => !!x) };
  },
  async run({ userId }, i) {
    // Le type, quand il est dit, donne la poche.
    const category = i.kind ? ASSET_KIND_INFO[i.kind].category : i.category;
    const max = await one<{ m: number | null }>("SELECT MAX(sort_order) AS m FROM assets WHERE owner_user_id = ? AND category = ?", [userId, category]);
    await exec("INSERT INTO assets (owner_user_id, name, category, kind, value, value_date, institution, invested, notes, liquidity, sort_order) VALUES (?, ?, ?, ?, ?, CURDATE(), ?, ?, ?, ?, ?)", [
      userId,
      i.name,
      category,
      i.kind ?? null,
      i.value,
      i.institution ?? null,
      i.invested ?? null,
      i.notes ?? null,
      category === "epargne" ? "Liquide" : null,
      (max?.m ?? 0) + 1,
    ]);
    await snapshotWealth(userId);
    return "Fait : placement ajouté.";
  },
});

const addCrypto = writeTool({
  name: "add_crypto_position",
  description:
    "Ajoute (ou remplace) une position crypto saisie à la main dans le patrimoine de l'utilisateur, pour une plateforme sans synchronisation (ex. SwissBorg). " +
    "coingecko_id (ex. « bitcoin », « ethereum ») donne le cours ; sans lui, fournir manual_value. Une seule ligne à la main par symbole : la redonner remplace sa quantité." +
    " Un portefeuille dont le membre connaît l'adresse publique (Bitcoin, Ethereum, Solana, clé xpub d'un Ledger) ou un compte chez un exchange que Pécule sait lire (Kraken, Binance, Coinbase, Bitpanda, Bitvavo, OKX, Bybit, KuCoin, Bitget, Bitfinex, Crypto.com Exchange) ne se saisit pas à la main : il l'ajoute lui-même à l'écran Crypto (par l'adresse, par une clé d'API en lecture seule, ou par l'export CSV de l'appli Crypto.com), où il est relu chaque jour (manuel : article « crypto »). Ne demande jamais une clé d'API dans la conversation.",
  input: z.object({
    symbol: z.string().min(1).max(24),
    name: z.string().min(1).max(80),
    quantity: z.number().min(0),
    coingecko_id: z.string().max(80).nullable().optional(),
    manual_value: z.number().min(0).nullable().optional().describe("Valeur saisie à la main, dans la devise du foyer, quand il n'y a pas de cours"),
    location: z.string().max(255).nullable().optional().describe("Plateforme ou portefeuille (ex. « SwissBorg »)"),
  }),
  async describe({ userId }, i) {
    if (!i.coingecko_id && i.manual_value == null) throw new ToolError("Sans coingecko_id, la position n'a pas de cours : fournis manual_value");
    const before = await one<{ quantity: number }>("SELECT quantity FROM crypto_positions WHERE owner_user_id = ? AND source = 'manuel' AND line_key = ?", [userId, i.symbol.toUpperCase()]);
    return {
      label: before ? tr("Remplacer la position {symbole} saisie à la main", { symbole: i.symbol.toUpperCase() }) : tr("Ajouter la position {symbole} saisie à la main", { symbole: i.symbol.toUpperCase() }),
      details: [
        before ? change(tr("Quantité"), Number(before.quantity), `${i.quantity} ${i.symbol.toUpperCase()}`) : field(tr("Quantité"), `${i.quantity} ${i.symbol.toUpperCase()}`),
        i.location ?? null,
        i.manual_value != null ? field(tr("Valeur"), money(i.manual_value)) : null,
      ].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    const symbol = i.symbol.toUpperCase();
    const max = await one<{ m: number | null }>("SELECT MAX(sort_order) AS m FROM crypto_positions WHERE owner_user_id = ?", [userId]);
    await exec(
      `INSERT INTO crypto_positions (owner_user_id, symbol, line_key, name, coingecko_id, quantity, manual_value, location, updated_at, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURDATE(), ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), coingecko_id = VALUES(coingecko_id), quantity = VALUES(quantity), manual_value = VALUES(manual_value),
         location = VALUES(location), updated_at = VALUES(updated_at), archived_at = NULL, archived_reason = NULL`,
      [userId, symbol, symbol, i.name, i.coingecko_id ?? null, i.quantity, i.manual_value ?? null, i.location ?? null, (max?.m ?? 0) + 1],
    );
    // Cours de la nouvelle crypto, puis instantané du patrimoine.
    await refreshWealth().catch(() => undefined);
    await snapshotWealth(userId);
    return `Fait : position ${symbol} enregistrée.`;
  },
});

/** Part d'un bien ou d'un crédit, telle que l'assistant la donne. */
const shareInput = z.number().gt(0).max(1).optional().describe("Part comptée pour le membre, entre 0 et 1 (0.5 pour un bien ou un crédit pris à deux ; 0.3333 pour un tiers en indivision ; défaut : 1)");
const sharedInput = z.boolean().optional().describe("true : commun au foyer, chaque membre le voit et le compte pour la part donnée ; défaut : propre au membre");
const pct = sharePercent;

const addProperty = writeTool({
  name: "add_property",
  description:
    "Ajoute un bien immobilier SAISI À LA MAIN (résidence, bien loué) : sa fiche dans Immobilier et sa valeur dans le patrimoine, comptée pour la part donnée. Un bien en indivision avec des personnes qui ne sont pas du foyer : share = la quote-part du membre (0.3333 pour un tiers), sans shared ; value et rent_monthly restent ceux du bien entier, la fiche en tire sa part. Un bien dont le membre n'a que la nue-propriété ou l'usufruit (donation avec réserve d'usufruit, succession) : right, avec usufruct_birth, usufruct_end ou right_share — le patrimoine compte alors ce que vaut ce droit, pas le bien entier ; cela se combine avec share (un tiers en nue-propriété). Un bien commun au foyer que les membres ne détiennent pas pour la même part (un achat à 60 et 40, ou un bien qui n'est qu'à l'un d'eux mais que tous voient) : shared true et member_shares, la part de chacun par son prénom, à la place de share. loan_ids rattache des crédits déjà enregistrés (loan_id de get_wealth). À utiliser quand l'utilisateur décrit son bien de vive voix ; s'il a son acte ou son bail, il peut aussi le déposer au coffre. Pour le corriger ensuite : update_property.",
  input: z.object({
    name: z.string().trim().min(2).max(160).describe("Nom affiché (ex. « Appartement de Nantes »)"),
    kind: z.enum(PROPERTY_KIND_IDS).describe("locatif pour un bien loué : il ouvre le loyer, le rendement et ce qu'il laisse chaque mois ; sci pour un bien détenu par une SCI (value = valeur du bien entier, share = la part des parts de l'utilisateur) ; scpi, opci, crowdfunding, groupement (groupement foncier, forestier ou viticole) pour des parts d'un fonds (value = ce que valent les parts de l'utilisateur, rent_monthly = les revenus distribués, ramenés au mois) ; local, parking, terrain pour un autre bien détenu en direct"),
    value: z.number().min(0).describe("Valeur estimée du bien entier (pas la part)"),
    city: z.string().trim().max(120).nullable().optional(),
    share: shareInput,
    shared: sharedInput,
    member_shares: memberSharesInput,
    ...rightInputs,
    rent_monthly: z.number().min(0).nullable().optional().describe("Loyer mensuel hors charges, pour un bien loué ; revenus distribués par mois, pour des parts"),
    manager: z.string().trim().max(160).nullable().optional().describe("Société de gestion, pour des parts de SCPI ou d'OPCI"),
    units: z.number().min(0).nullable().optional().describe("Nombre de parts détenues"),
    charges_monthly: z.number().min(0).nullable().optional(),
    acquisition_date: day.nullable().optional(),
    acquisition_price: z.number().min(0).nullable().optional(),
    acquisition_costs: z.number().min(0).nullable().optional().describe("Frais d'acquisition (notaire, agence)"),
    surface: z.number().min(0).nullable().optional(),
    rooms: z.number().int().min(0).nullable().optional(),
    loan_ids: z.array(z.string().max(32)).max(7).optional(),
  }),
  async describe({ userId }, i) {
    if (await one("SELECT id FROM properties WHERE name = ? AND (owner_user_id IS NULL OR owner_user_id = ?)", [i.name, userId])) throw new ToolError(`Un bien « ${i.name} » existe déjà : utilise update_property pour le corriger`);
    const loans: string[] = [];
    for (const id of i.loan_ids ?? []) {
      const l = await one<{ name: string }>("SELECT name FROM loans WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)", [id, userId]);
      if (!l) throw new ToolError(`Crédit introuvable : ${id} (les crédits et leur loan_id sont dans get_wealth)`);
      loans.push(l.name);
    }
    // Une part par membre (refusée ici si elle ne tient pas) : celle du membre est alors la sienne dans la répartition.
    const split = await splitAsked(i, i.shared ? null : userId);
    const share = split ? mineIn(split, userId) : (i.share ?? 1);
    return {
      label: tr("Ajouter le bien « {nom} »", { nom: i.name }),
      details: [
        tr(PROPERTY_KIND_LABELS[i.kind]),
        i.city ? field(tr("Commune"), i.city) : null,
        field(tr("Valeur estimée"), money(i.value)),
        !split && share < 1 ? tr("Votre part ({pct} %) : {montant}", { pct: pct(share), montant: money(i.value * share) }) : null,
        i.shared ? tr("Commun au foyer") : null,
        ...(split ? await splitDetails(split, i.value) : []),
        ...rightDetails(i, { value: i.value, share }),
        i.manager ? field(tr("Société de gestion"), i.manager) : null,
        i.units != null ? field(tr("Nombre de parts"), i.units) : null,
        i.rent_monthly != null ? field(isShares(i.kind) ? tr("Revenus par mois") : tr("Loyer mensuel"), money(i.rent_monthly)) : null,
        i.charges_monthly != null ? field(tr("Charges mensuelles"), money(i.charges_monthly)) : null,
        i.acquisition_price != null ? field(tr("Prix d'acquisition"), money(i.acquisition_price)) : null,
        loans.length ? field(tr("Crédits"), loans.join(", ")) : null,
      ].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    const split = await splitAsked(i, i.shared ? null : userId);
    const id = await saveProperty(userId, null, {
      name: i.name,
      kind: i.kind,
      value: i.value,
      city: i.city ?? null,
      ...(split ? { memberShares: split } : { share: i.share ?? 1 }),
      shared: i.shared ?? false,
      ...rightFields(i),
      rentMonthly: i.rent_monthly ?? undefined,
      chargesMonthly: i.charges_monthly ?? undefined,
      acquisitionDate: i.acquisition_date ?? undefined,
      acquisitionPrice: i.acquisition_price ?? undefined,
      acquisitionCosts: i.acquisition_costs ?? undefined,
      surface: i.surface ?? undefined,
      rooms: i.rooms ?? undefined,
      loanIds: i.loan_ids,
      manager: i.manager ?? undefined,
      units: i.units ?? undefined,
    });
    return `Fait : bien ajouté (property_id ${id}), sa valeur compte dans le patrimoine.`;
  },
});

const addLoan = writeTool({
  name: "add_loan",
  description:
    "Ajoute un crédit SAISI À LA MAIN, quand l'utilisateur n'a pas son tableau d'amortissement sous la main : capital emprunté, taux nominal annuel, durée en mois et jour de la première échéance. Pécule calcule l'échéancier (prêt amortissable à mensualités constantes) et le capital restant dû ; la mensualité calculée figure dans la confirmation, à comparer à ce que la banque prélève. Pour un prêt en cours dont on ne connaît que la suite : le capital restant dû, la prochaine échéance et le nombre de mois restants. Un crédit commun au foyer que les membres ne doivent pas pour la même part : shared true et member_shares, la part de chacun par son prénom, à la place de share. Le tableau de la banque, déposé au coffre, fait foi et remplace ce calcul.",
  input: z.object({
    name: z.string().trim().min(2).max(120).describe("Nom affiché (ex. « Prêt immobilier »)"),
    bank: z.string().trim().max(120).nullable().optional(),
    principal: z.number().positive().describe("Capital emprunté"),
    rate: z.number().min(0).max(LOAN_LIMITS.rate).describe("Taux nominal annuel en % (1.5 pour 1,5 %)"),
    duration_months: z.number().int().min(1).max(LOAN_LIMITS.months),
    start_date: day.describe("Jour de la première échéance"),
    insurance: z.number().min(0).nullable().optional().describe("Assurance emprunteur par mois, comprise dans l'échéance"),
    property_id: z.string().max(32).nullable().optional().describe("Bien financé (id donné par get_property ou add_property)"),
    share: shareInput,
    shared: sharedInput,
    member_shares: memberSharesInput,
  }),
  async describe({ userId }, i) {
    const property = i.property_id ? await one<{ name: string }>("SELECT name FROM properties WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)", [i.property_id, userId]) : null;
    if (i.property_id && !property) throw new ToolError("Bien introuvable");
    const split = await splitAsked(i, i.shared ? null : userId);
    const share = split ? 1 : (i.share ?? 1);
    return {
      label: tr("Ajouter le crédit « {nom} »", { nom: i.name }),
      details: [
        i.bank ? field(tr("Banque"), i.bank) : null,
        field(tr("Capital emprunté"), money(i.principal)),
        field(tr("Taux"), `${i.rate.toLocaleString(locale(), { maximumFractionDigits: 4 })} %`),
        field(tr("Durée"), formatDuration(i.duration_months)),
        field(tr("Première échéance"), longDate(i.start_date)),
        field(tr("Mensualité calculée, hors assurance"), money(monthlyPayment(i.principal, i.rate, i.duration_months))),
        i.insurance ? field(tr("Assurance par mois"), money(i.insurance)) : null,
        property ? field(tr("Bien financé"), property.name) : null,
        share < 1 ? field(tr("Votre part"), `${pct(share)} %`) : null,
        i.shared ? tr("Commun au foyer") : null,
        ...(split ? await splitDetails(split) : []),
      ].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    const split = await splitAsked(i, i.shared ? null : userId);
    const id = await saveLoan(userId, null, {
      name: i.name,
      bank: i.bank ?? "",
      principal: i.principal,
      rate: i.rate,
      durationMonths: i.duration_months,
      startDate: i.start_date,
      insurance: i.insurance ?? 0,
      propertyId: i.property_id ?? null,
      ...(split ? { memberShares: split } : { share: i.share ?? 1 }),
      shared: i.shared ?? false,
    });
    return `Fait : crédit ajouté (loan_id ${id}), échéancier calculé sur ${i.duration_months} échéances.`;
  },
});

export const patrimoineTools = [getWealth, getLoan, updateAssetTool, updateCrypto, addAsset, addCrypto, addProperty, addLoan];
