import { z } from "zod";
import { one } from "../db.ts";
import { userAccountsSql } from "../actions.ts";
import { listEnvelopes, listGoals, saveEnvelope, saveGoal } from "../planning.ts";
import { ToolError, change, day, money, field, longDate, readTool, today, writeTool, type Tool } from "./registry.ts";
import { balanceForecast, cardsWithAccounts, saveBalanceRule } from "../balance.ts";
import { memberHolds } from "../holds.ts";
import { MAX_BALANCE_DAYS } from "../../lib/balance.ts";
import { attention, attentionPrefs, hiddenLines, hideAttention, memberOf, saveAttentionPrefs, showAttention } from "../attention.ts";
import { runInLang } from "../lang.ts";
import { ATTENTION_INFO, ATTENTION_KINDS, MAX_LATER_DAYS, attentionText, keyKind, laterDay, type AttentionItem, type AttentionKind } from "../../lib/attention.ts";
import { t as tr, td, tk, tn } from "../../lib/i18n.ts";

/* Piloter : enveloppes mensuelles par poste, objectifs d'épargne, alerte de solde bas et « À traiter » (lecture, création, modification). */

const getPlans = readTool({
  name: "get_envelopes_and_goals",
  progress: tk("Lecture des enveloppes et objectifs…"),
  description:
    "Enveloppes mensuelles (plafond par poste ou catégorie, dépensé ce mois, reste, projection de fin de mois, moyenne des 3 derniers mois, état ok / alerte / dépassé) et objectifs d'épargne (montant visé, avancement, échéance, versement mensuel conseillé).",
  input: z.object({}),
  async run({ userId }) {
    const [envelopes, goals] = await Promise.all([listEnvelopes(userId, userAccountsSql(userId)), listGoals(userId)]);
    return { envelopes, goals };
  },
});

const setEnvelope = writeTool({
  name: "set_envelope",
  description:
    "Crée ou modifie une enveloppe mensuelle : plafond de dépenses pour un poste (ex. « Alimentation ») ou une catégorie (code), seuil d'alerte en %. Sans envelope_id : création. Proposer un plafond proche de la moyenne des 3 derniers mois si l'utilisateur n'en donne pas.",
  input: z.object({
    envelope_id: z.number().int().optional(),
    scope: z.enum(["poste", "categorie"]).optional(),
    ref: z.string().max(120).optional().describe("Nom du poste, ou code de catégorie si scope = categorie"),
    monthly: z.number().min(0).optional(),
    alert_pct: z.number().int().min(10).max(100).optional(),
  }),
  async describe(_ctx, i) {
    if (!i.envelope_id && (!i.ref || i.monthly == null)) throw new ToolError("Pour créer : ref (poste ou catégorie) et monthly");
    if (!i.envelope_id && i.scope === "categorie" && !(await one("SELECT id FROM categories WHERE id = ?", [i.ref]))) throw new ToolError(`Catégorie inconnue : ${i.ref}`);
    if (!i.envelope_id && (i.scope ?? "poste") === "poste" && !(await one("SELECT id FROM categories WHERE poste = ? LIMIT 1", [i.ref]))) throw new ToolError(`Poste inconnu : ${i.ref}`);
    return {
      // Le nom d'un poste se lit dans la langue du membre (un code de catégorie reste tel quel).
      label: i.envelope_id ? tr("Modifier l'enveloppe n° {id}", { id: i.envelope_id }) : tr("Créer l'enveloppe « {nom} »", { nom: td(i.ref) ?? "" }),
      details: [i.monthly != null ? tr("Plafond : {montant} par mois", { montant: money(i.monthly) }) : null, i.alert_pct ? tr("Alerte à {pct} %", { pct: i.alert_pct }) : null].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    await saveEnvelope(userId, i.envelope_id ?? null, { scope: i.scope, ref: i.ref, monthly: i.monthly, alertPct: i.alert_pct });
    return "Fait : enveloppe enregistrée.";
  },
});

const setGoal = writeTool({
  name: "set_goal",
  description:
    "Crée ou modifie un objectif d'épargne : nom, emoji, montant visé, date visée, placement ou livret lié (asset_id de get_wealth : l'avancement suit sa valeur) ou montant déjà mis de côté. Sans goal_id : création.",
  input: z.object({
    goal_id: z.number().int().optional(),
    name: z.string().max(120).optional(),
    emoji: z.string().max(16).nullable().optional(),
    target: z.number().min(1).optional(),
    target_date: day.nullable().optional(),
    asset_id: z.number().int().nullable().optional(),
    current_manual: z.number().min(0).nullable().optional(),
    status: z.enum(["actif", "atteint", "archive"]).optional(),
  }),
  async describe({ userId }, i) {
    if (!i.goal_id && (!i.name || i.target == null)) throw new ToolError("Pour créer : name et target");
    // Objectif modifié : nommé (pas un simple numéro), et chaque champ fourni est montré — statut et placement lié compris.
    const goal = i.goal_id ? await one<{ name: string }>("SELECT name FROM goals WHERE id = ? AND (owner_user_id IS NULL OR owner_user_id = ?)", [i.goal_id, userId]) : null;
    if (i.goal_id && !goal) throw new ToolError(`Objectif n° ${i.goal_id} introuvable`);
    const status = { actif: tr("En cours##objectif"), atteint: tr("Atteint"), archive: tr("Archivé") };
    return {
      label: goal ? tr("Modifier l'objectif « {nom} »", { nom: goal.name }) : tr("Créer l'objectif « {nom} »", { nom: i.name ?? "" }),
      details: [
        goal && i.name !== undefined ? change(tr("Nom"), goal.name, i.name) : null,
        i.emoji !== undefined ? field(tr("Emoji"), i.emoji ?? "—") : null,
        i.target != null ? field(tr("Montant visé"), money(i.target)) : null,
        i.target_date !== undefined ? (i.target_date ? tr("Pour le {date}", { date: i.target_date }) : field(tr("Date visée"), "—")) : null,
        i.asset_id !== undefined ? field(tr("Placement lié"), i.asset_id == null ? "—" : `n° ${i.asset_id}`) : null,
        i.current_manual !== undefined ? field(tr("Déjà de côté"), i.current_manual == null ? "—" : money(i.current_manual)) : null,
        i.status !== undefined ? field(tr("Statut"), status[i.status]) : null,
      ].filter((x): x is string => !!x),
    };
  },
  async run({ userId }, i) {
    await saveGoal(userId, i.goal_id ?? null, {
      name: i.name,
      emoji: i.emoji,
      target: i.target,
      targetDate: i.target_date,
      assetId: i.asset_id,
      currentManual: i.current_manual,
      status: i.status,
    });
    return "Fait : objectif enregistré.";
  },
});

const getBalanceAlert = readTool({
  name: "get_balance_alert",
  progress: tk("Lecture des soldes prévus…"),
  description:
    "Alerte de solde bas du membre et prévision de ses comptes. Règle : active ou non, seuil (devise du foyer), nombre de jours de prévenance, réglages propres à un compte (non surveillé, seuil à lui). Par compte (hors cartes) : solde du jour, s'il est surveillé et à quel seuil, `low` = premier jour où le solde prévu passerait sous le seuil dans le délai de prévenance (avec le mouvement en cause), `min` = point le plus bas des 31 jours à venir, et `movements` = ce qui est attendu sur ce compte (récurrences reconnues dans ses cinq derniers mois, mouvements entre comptes compris, chacune avec sa catégorie et son moyen de paiement quand ils sont connus ; relevé des cartes à débit différé, avec son nombre d'achats en attente ; « Autorisations en cours » : ce que la banque a déjà autorisé sur le compte sans l'avoir écrit, compté dès aujourd'hui — détail par get_pending_authorizations). Les achats du quotidien ne sont pas devinés : c'est une estimation des engagements connus. Pour répondre à « est-ce que je vais être à découvert ? », « quel compte faut-il alimenter ? ».",
  input: z.object({}),
  async run({ userId }) {
    const f = await balanceForecast(userId);
    // Le jour par jour (`points`) ne sert pas à l'assistant : la règle, les points marquants et les mouvements suffisent.
    return { rule: f.rule, today: f.today, horizon_days: f.horizon, accounts: f.accounts.map(({ points: _points, ...a }) => a) };
  },
});

const getPendingAuthorizations = readTool({
  name: "get_pending_authorizations",
  progress: tk("Lecture des autorisations en cours…"),
  description:
    "Autorisations en cours : les paiements que la banque a autorisés sans les avoir encore écrits — d'ordinaire un achat par carte du jour ou de la veille. " +
    "Par autorisation : le compte ou la carte, le jour du paiement, l'enseigne, le lieu quand la banque le donne, le montant (négatif = paiement ; il peut encore changer). " +
    "Ce ne sont pas des opérations : elles n'ont ni catégorie ni date d'écriture, ne comptent pas dans les dépenses, n'apparaissent pas dans search_transactions, et s'effacent quand la banque écrit l'achat (un à trois jours), qui arrive alors comme une opération. " +
    "`cards` : l'encours de chaque carte à débit différé — ce que prélèvera son prochain relevé (`outstanding`, autorisations comprises), la part déjà écrite (`written`), la part seulement autorisée (`authorized`), le jour du prélèvement et le compte prélevé. " +
    "Pour répondre à « pourquoi je ne vois pas mon achat d'aujourd'hui ? », « combien sera prélevé sur ma carte ? ».",
  input: z.object({}),
  async run({ userId }) {
    const [holds, cards] = await Promise.all([memberHolds(userId), cardsWithAccounts(userId)]);
    return {
      count: holds.length,
      total: Math.round(holds.reduce((sum, h) => sum + h.amount, 0) * 100) / 100,
      authorizations: holds.map((h) => ({ account_id: h.accountId, account: h.account, on_card: h.card, date: h.bought, merchant: h.label, place: h.place, amount: h.amount, ...(h.original ? { original_amount: h.original.amount, original_currency: h.original.currency } : {}) })),
      cards: cards.map((c) => ({
        account_id: c.accountId,
        name: c.name,
        debit_date: c.outstanding.debitDate,
        debit_account: c.debitAccountName,
        outstanding: c.outstanding.amount,
        written: Math.round((c.outstanding.amount - (c.outstanding.held?.amount ?? 0)) * 100) / 100,
        authorized: c.outstanding.held?.amount ?? 0,
        authorizations: c.outstanding.held?.count ?? 0,
      })),
    };
  },
});

const setBalanceAlert = writeTool({
  name: "set_balance_alert",
  description:
    "Règle l'alerte de solde bas du membre : `enabled` (surveiller ou non), `threshold` (seuil en dessous duquel un compte est signalé, devise du foyer ; négatif possible pour prévenir avant la limite d'un découvert autorisé), `days` (prévenir quand le seuil serait franchi dans ce nombre de jours, 1 à 31). Pour un seul compte : `account_id` (de get_balance_alert ou list_accounts) avec `account_watch` (false : ne plus le surveiller) et/ou `account_threshold` (seuil propre ; null : reprendre celui de la règle). Ne donner que ce qui change. L'alerte arrive en notification (type « Solde bas » activé sur l'appareil) et se lit sur le calendrier du mois.",
  input: z.object({
    enabled: z.boolean().optional(),
    threshold: z.number().min(-10_000_000).max(10_000_000).optional(),
    days: z.number().int().min(1).max(MAX_BALANCE_DAYS).optional(),
    account_id: z.string().max(64).optional(),
    account_watch: z.boolean().optional(),
    account_threshold: z.number().min(-10_000_000).max(10_000_000).nullable().optional(),
  }),
  async describe({ userId }, i) {
    const f = await balanceForecast(userId, 0);
    const account = i.account_id ? f.accounts.find((a) => a.id === i.account_id) : null;
    if (i.account_id && !account) throw new ToolError(`Compte inconnu ou non suivi : ${i.account_id}`);
    if (!i.account_id && (i.account_watch !== undefined || i.account_threshold !== undefined)) throw new ToolError("account_watch et account_threshold demandent account_id");
    const details = [
      i.enabled !== undefined ? (i.enabled ? tr("Surveiller mes soldes") : tr("Ne plus surveiller mes soldes")) : null,
      i.threshold !== undefined ? change(tr("Seuil"), money(f.rule.threshold), money(i.threshold)) : null,
      i.days !== undefined ? change(tr("Prévenir"), tr("{n} jours avant", { n: f.rule.days }), tr("{n} jours avant", { n: i.days })) : null,
      account && i.account_watch !== undefined ? field(account.name, i.account_watch ? tr("surveillé") : tr("non surveillé")) : null,
      account && i.account_threshold !== undefined ? field(account.name, i.account_threshold == null ? tr("seuil de la règle") : tr("seuil à {montant}", { montant: money(i.account_threshold) })) : null,
    ].filter((x): x is string => !!x);
    if (!details.length) throw new ToolError("Rien à changer : donner enabled, threshold, days ou un réglage de compte");
    return { label: tr("Régler l'alerte de solde bas"), details };
  },
  async run({ userId }, i) {
    await saveBalanceRule(userId, {
      enabled: i.enabled,
      threshold: i.threshold,
      days: i.days,
      accounts: i.account_id ? { [i.account_id]: { ...(i.account_watch !== undefined ? { watch: i.account_watch } : {}), ...(i.account_threshold !== undefined ? { threshold: i.account_threshold } : {}) } } : undefined,
    });
    return "Fait : alerte de solde bas réglée.";
  },
});

/* « À traiter » : ce que Pécule signale au membre (src/lib/attention.ts), et ce qu'il en règle pour lui seul. */

const KIND_LIST = ATTENTION_KINDS.map((k) => `${k} = ${ATTENTION_INFO[k].label}`).join(" ; ");
const kindSwitches = z.object(Object.fromEntries(ATTENTION_KINDS.map((k) => [k, z.boolean().optional()])) as Record<AttentionKind, z.ZodOptional<z.ZodBoolean>>);
/** Les textes que lit l'assistant restent en français, quelle que soit la langue du membre. */
const lineText = (item: AttentionItem) => runInLang("fr", () => attentionText(item, { money: (n) => money(n), date: longDate }));

const getAttention = readTool({
  name: "get_attention",
  progress: tk("Lecture de ce qui est à traiter…"),
  description:
    "Ce que Pécule signale au membre en ce moment — la liste « À traiter » de son tableau de bord, la même qu'à l'écran : comptes sous leur seuil ou près d'y passer, tâches en retard, opérations à classer, factures sans paiement retrouvé, valeurs saisies à la main qui datent, synchronisation crypto en panne, alertes techniques (administrateur seulement). " +
    "Chaque ligne donne sa clé (`key`), son genre, sa phrase et l'écran qui la traite. `postponed` compte les lignes que le membre a remises à plus tard. `settings` dit ce qu'il a réglé : les genres qu'il a coupés, l'âge (en jours) à partir duquel une valeur date, et les lignes mises de côté (jusqu'à un jour, ou pour de bon). " +
    `Genres : ${KIND_LIST}. Pour régler : set_attention.`,
  input: z.object({}),
  async run({ userId }) {
    const member = await memberOf(userId);
    const A = userAccountsSql(userId);
    const [list, prefs] = await Promise.all([attention(member, A), attentionPrefs(userId)]);
    return {
      items: list.items.map((it) => ({ key: it.key, kind: it.kind, text: lineText(it), screen: it.to })),
      postponed: list.later,
      settings: {
        signals_off: prefs.off,
        stale_value_after_days: prefs.staleDays,
        set_aside: (await hiddenLines(member, A, prefs)).map((h) => ({ key: h.key, kind: h.kind, name: h.name, until: h.until ?? "plus signalée" })),
        where: "/reglages/notifications#a-traiter",
        change_with: "set_attention",
      },
    };
  },
});

const setAttention = writeTool({
  name: "set_attention",
  description:
    "Règle ce que Pécule signale au membre dans « À traiter » (et par les pastilles du menu), pour lui seul : `signals` avec true pour signaler un genre de ligne, false pour ne plus le signaler — " +
    KIND_LIST +
    " ; `stale_value_days` : l'âge à partir duquel une valeur saisie à la main est à mettre à jour (30, 90, 180 ou 365 jours) ; " +
    "`line` (la clé d'une ligne, lue par get_attention) avec `line_action` : « later » la remet à plus tard de `days` jours (1 à 366), « never » ne la signale plus, « restore » la signale de nouveau. Ne donner que ce qui change. Les écrans ne changent pas : couper un genre ne retire que sa ligne et sa pastille.",
  input: z.object({
    signals: kindSwitches.optional(),
    stale_value_days: z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365)]).optional(),
    line: z.string().max(100).optional().describe("Clé d'une ligne (get_attention) : « classer », « valeurs:12 »…"),
    line_action: z.enum(["later", "never", "restore"]).optional(),
    days: z.number().int().min(1).max(MAX_LATER_DAYS).optional().describe("Avec line_action « later » : dans combien de jours la ligne revient"),
  }),
  async describe({ userId }, i) {
    const member = await memberOf(userId);
    const prefs = await attentionPrefs(userId);
    const kindName = (k: AttentionKind) => tr(ATTENTION_INFO[k].label);
    const given = ATTENTION_KINDS.filter((k) => i.signals?.[k] !== undefined);
    const refused = given.find((k) => ATTENTION_INFO[k].admin && !member.admin);
    if (refused) throw new ToolError(`Le genre « ${refused} » est réservé à l'administrateur.`);
    const changing = given.filter((k) => prefs.off.includes(k) === i.signals![k]);
    const details = [
      ...changing.map((k) => (i.signals![k] ? tr("Signaler : {genre}", { genre: kindName(k) }) : tr("Ne plus signaler : {genre}", { genre: kindName(k) }))),
      i.stale_value_days !== undefined && i.stale_value_days !== prefs.staleDays ? change(tr("Une valeur date après"), tn("{n} jour", "{n} jours", prefs.staleDays), tn("{n} jour", "{n} jours", i.stale_value_days)) : null,
    ].filter((x): x is string => !!x);
    if (i.line !== undefined || i.line_action !== undefined) {
      const kind = keyKind(i.line);
      if (!i.line || !kind || (ATTENTION_INFO[kind].admin && !member.admin)) throw new ToolError(`Ligne inconnue : ${i.line ?? "(absente)"}. Les clés se lisent par get_attention.`);
      if (!i.line_action) throw new ToolError("line demande line_action : later, never ou restore");
      if (i.line_action === "later" && !i.days) throw new ToolError("line_action « later » demande days (1 à 366)");
      // Le nom de ce que la ligne désigne : la confirmation dit de quoi il s'agit, pas une clé.
      const A = userAccountsSql(userId);
      const [shown, aside] = await Promise.all([attention(member, A), hiddenLines(member, A, prefs)]);
      const item = shown.items.find((x) => x.key === i.line);
      const name = item ? attentionText(item, { money: (n) => money(n), date: longDate }) : (aside.find((h) => h.key === i.line)?.name ?? kindName(kind));
      if (i.line_action === "restore") {
        if (!aside.some((h) => h.key === i.line) && !prefs.off.includes(i.line as AttentionKind)) throw new ToolError("Cette ligne n'est pas mise de côté : rien à rétablir.");
        details.push(tr("Signaler de nouveau : {ligne}", { ligne: name }));
      } else if (i.line_action === "never") details.push(tr("Ne plus signaler : {genre}", { genre: name }));
      else details.push(tr("Remettre au {date} : {ligne}", { date: longDate(laterDay(today(), i.days!)), ligne: name }));
    }
    if (!details.length) throw new ToolError("Rien à changer : ces réglages sont déjà ceux du membre.");
    return { label: tr("Régler « À traiter »"), details };
  },
  async run({ userId }, i) {
    if (i.signals || i.stale_value_days !== undefined) await saveAttentionPrefs(userId, { kinds: i.signals, staleDays: i.stale_value_days });
    if (i.line && i.line_action === "restore") await showAttention(userId, i.line);
    else if (i.line && i.line_action) await hideAttention(userId, i.line, i.line_action === "never" ? null : laterDay(today(), i.days!));
    return "Fait : « À traiter » réglé.";
  },
});

export const pilotageTools: Tool[] = [getPlans, setEnvelope, setGoal, getBalanceAlert, getPendingAuthorizations, setBalanceAlert, getAttention, setAttention];
