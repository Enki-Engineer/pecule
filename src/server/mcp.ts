import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { origin } from "./env.ts";
import { listMembers } from "./members.ts";
import { logAudit, runAs } from "./journal.ts";
import { RESOURCE_METADATA_URL } from "./oauth.ts";
import { MCP_TOOLS as TOOLS, executeWrite, inputError, jsonSchema, runReadTool } from "./tools/index.ts";

/*
 * Serveur MCP (Model Context Protocol, transport « Streamable HTTP » sans état, réponses JSON)
 * pour Claude Code et tout client MCP : mêmes outils que l'assistant intégré. Accès par le jeton
 * d'administration (Bearer API_TOKEN, vue du membre administrateur). Les écritures sont exécutées directement :
 * c'est le client qui demande la permission à l'utilisateur. Chaque écriture est tracée (via « mcp »).
 * Vue par membre : chaque outil accepte en plus `membre` (ajouté ici, pas dans le registre) pour lire ou
 * écrire dans la vue d'un autre membre ; ces appels sont tous tracés, lectures comprises.
 * Appli Claude (web, Desktop, iPhone) : jeton d'accès OAuth accordé par un membre (src/server/oauth.ts) —
 * sa vue seulement, sans `membre`, et sans les actions s'il n'a accordé que la lecture.
 */

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_TEXT = 100_000;

type RpcRequest = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };
type RpcResponse = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

/** Consignes données au client : les prénoms viennent de la base, rien n'est écrit pour un foyer précis. */
const INSTRUCTIONS_BASE = `Pécule est l'application de suivi bancaire et patrimonial du foyer : c'est la source de vérité des catégories.
Débits négatifs. Les catégories de type « interne » (C1, C2) sont des mouvements entre comptes du foyer : ils ne comptent pas, sauf le virement qui vient d'un compte hors des statistiques du membre ou qui y part — compté en revenu (« Apports de … ») ou en dépense (« Versements à … ») dans les totaux, comme à l'écran. Référentiel : list_categories.
Factures : search_invoices / get_invoice, find_payment_candidates pour trouver l'opération qui l'a payée, link_invoice pour la relier. Aucune candidate ne veut pas dire « pas payée » : quand le membre désigne lui-même l'opération (facture d'origine d'un achat d'occasion, paiement en plusieurs fois : autre montant, autre date), search_transactions la retrouve et link_invoice la relie, sans que le montant ni la date aient à correspondre. Les catégories des articles ne s'appliquent qu'à une opération non classée ou classée d'office : une catégorie que le membre a choisie reste.
Ce qui revient chaque mois (abonnements, charges fixes, loyer, salaire) : get_recurring, qui dit aussi quelle ligne du budget porte déjà chaque série — par le motif de libellé de la ligne d'abord, quel que soit le montant, au montant sinon — et quelles lignes ont un montant qui s'écarte de leurs séries (budget_gaps : la ligne existe, son montant est à revoir) ; il faut trois mois d'historique.
Un engagement qui ne retrouve plus ses prélèvements (last_seen de get_budget vide ou ancien alors que le prélèvement est passé — la banque ou le créancier l'écrit autrement) : link_debit le relie au plus récent, que search_transactions donne ; tous les prélèvements de même forme prennent son nom. Si un autre engagement de même forme a un montant plus proche, l'outil refuse et le dit : corriger le montant d'abord.
Une opération que rien ne nomme (un achat payé en devise dont la source n'a transmis que la ligne de change, un libellé fait de codes) ou dont le nom est imprécis : set_transaction_name lui donne le nom que le membre dit — jamais un nom deviné —, et name: null reprend son nom d'origine ; named_by_hand, dans search_transactions, dit qu'un nom a été donné ainsi. Ce nom tient, quoi que la banque écrive ensuite. Un prélèvement qui doit porter le nom de son engagement se relie par link_debit, il ne se renomme pas.
Un achat par carte du jour, que la banque a autorisé sans l'avoir encore écrit, n'est pas une opération : get_pending_authorizations le donne, avec l'encours de chaque carte à débit différé.
Contrats : compare_contracts réunit une offre du coffre (devis, proposition), le contrat en cours, son engagement du budget (échéance, préavis, dernier jour pour résilier) et ce qui a été prélevé sur douze mois ; sans contrat indiqué, il liste les candidats.
Ce que Pécule signale au membre (« À traiter » : soldes bas, tâches en retard, opérations à classer, factures sans paiement, valeurs qui datent) : get_attention, la même liste qu'à l'écran ; set_attention règle ce qui y est signalé, remet une ligne à plus tard ou cesse de la signaler.
Aide et réglages : read_manual donne le manuel de l'appli (sans paramètre : son sommaire ; par mots-clés ou par article ensuite), avec les adresses des écrans ; get_settings lit les réglages du membre et du foyer, update_settings, update_account et set_notification_types les changent (langue, écrans affichés, jour retenu pour les achats par carte, nom d'un compte, compte masqué ou hors statistiques, types de notifications reçus, plafond du mois pour le coût de l'IA) ; get_ai_usage donne ce que l'IA de Pécule a coûté (mois en cours, douze mois, par usage, par membre, par modèle).
Les actions (categorize_transactions, link_invoice, update_invoice, update_asset…) modifient les données immédiatement : vérifier avant d'agir. Celles qui suppriment ne se défont pas — delete_commitment (un engagement du budget ; un contrat qui s'arrête se note « resilie » par update_commitment, il ne se retire pas), delete_document (un document du coffre, fichier compris ; ce que Pécule y a lu reste dans ses écrans), delete_invoice : les réserver à un doublon ou à une erreur, avec l'accord du membre.`;
const adminInstructions = (holder: string, others: string[]) =>
  `${INSTRUCTIONS_BASE}\nVue : par défaut celle de ${holder} (titulaire du jeton).` +
  (others.length
    ? ` Chaque outil accepte membre: "<prénom>" (${others.join(", ")}) pour lire ou modifier dans la vue d'un autre membre : ses données privées (retraite, bulletins, documents, projections, patrimoine) et ses réglages de comptes. Ces appels sont tracés dans le journal. Les comptes personnels d'un autre membre peuvent être hors statistiques dans la vue du titulaire : list_accounts donne leurs identifiants, search_transactions avec account_id y cherche.`
    : "");

/** Paramètre ajouté à chaque outil pour le jeton d'administration : la vue d'un autre membre. */
const MEMBER_PARAM = "membre";
const memberSchema = (names: string[], holder: string) => ({
  type: "string",
  enum: names,
  description: `Vue du membre dont on lit ou modifie les données (défaut : ${holder}, titulaire du jeton). Un autre membre : ses données privées et ses réglages de comptes ; l'appel est tracé dans le journal.`,
});

const describeTool = (t: (typeof TOOLS)[number], member?: ReturnType<typeof memberSchema>) => {
  const schema = jsonSchema(t.input);
  return {
    name: t.name,
    description: t.description,
    inputSchema: member ? { ...schema, properties: { ...schema.properties, [MEMBER_PARAM]: member } } : schema,
    annotations: { readOnlyHint: t.kind === "read", destructiveHint: t.kind === "write" && t.name.startsWith("delete_"), openWorldHint: false },
  };
};
/** Jeton d'administration : tous les outils, avec le paramètre `membre` (les prénoms du moment). */
const adminTools = (names: string[], holder: string) => TOOLS.map((t) => describeTool(t, memberSchema(names, holder)));
/** Jeton OAuth d'un membre : sa vue seulement ; les actions seulement s'il les a accordées. */
const memberTools = TOOLS.map((t) => describeTool(t));
const memberReadTools = memberTools.filter((t) => t.annotations.readOnlyHint);


const text = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}… (tronqué)` : s;
};

async function handle(req: Request, m: RpcRequest): Promise<RpcResponse | null> {
  const id = m.id ?? null;
  const ok = (result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });
  const oauth = req.user?.via === "oauth";
  // Notification (pas d'identifiant) : rien à répondre.
  if (m.id === undefined) return null;
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "pecule", title: "Pécule", version: "13.0.0" },
        instructions: !oauth
          ? adminInstructions(req.user!.name, (await listMembers()).map((u) => u.name).filter((n) => n !== req.user!.name))
          : `${INSTRUCTIONS_BASE}\nVue : celle de ${req.user!.name}, qui a accordé cet accès${req.user!.canWrite ? "" : " en lecture seule (aucune action possible)"}.`,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: !oauth ? adminTools((await listMembers()).map((u) => u.name), req.user!.name) : req.user!.canWrite ? memberTools : memberReadTools });
    case "tools/call": {
      const name = String(m.params?.name ?? "");
      const { [MEMBER_PARAM]: member, ...args } = (m.params?.arguments ?? {}) as Record<string, unknown>;
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return fail(-32602, `Outil inconnu : ${name}`);
      const actorUserId = req.user!.id;
      try {
        // Vue d'un autre membre : l'outil s'exécute avec son identifiant, le journal garde l'auteur réel.
        let view: { userId: number; name: string } | null = null;
        if (oauth && member !== undefined) return ok({ content: [{ type: "text", text: "Le paramètre membre est réservé au jeton d'administration : cet accès ne donne que la vue du membre qui l'a accordé." }], isError: true });
        if (oauth && tool.kind === "write" && !req.user!.canWrite) return ok({ content: [{ type: "text", text: "Accès en lecture seule : les actions n'ont pas été autorisées pour cette application (Réglages de Pécule → Accès extérieurs pour reconnecter avec les actions)." }], isError: true });
        if (member !== undefined) {
          const members = await listMembers();
          const u = typeof member === "string" ? members.find((x) => x.name.toLowerCase() === member.trim().toLowerCase()) : undefined;
          if (!u) return ok({ content: [{ type: "text", text: `Membre inconnu : ${String(member)} (attendu : ${members.map((x) => x.name).join(" ou ")})` }], isError: true });
          if (u.id !== actorUserId) view = { userId: u.id, name: u.name };
        }
        const ctx = { userId: view?.userId ?? actorUserId };
        let result: unknown;
        if (tool.kind === "read") {
          result = await runReadTool(ctx, name, args);
          if (view) await runAs({ userId: actorUserId, via: "mcp" }, () => logAudit(`mcp lecture ${name}`, null, { vue: view.name, parametres: args }));
        } else result = await executeWrite(ctx, { name, input: args }, "mcp", view ? { actorUserId, view: view.name } : undefined);
        return ok({ content: [{ type: "text", text: text(result) }] });
      } catch (e) {
        // Erreur métier ou de paramètres : renvoyée au modèle pour qu'il corrige.
        return ok({ content: [{ type: "text", text: inputError(e) }], isError: true });
      }
    }
    default:
      return fail(-32601, `Méthode non prise en charge : ${m.method}`);
  }
}

/** Messages JSON-RPC admis dans une même requête : au-delà, c'est refusé (un client MCP en envoie un, parfois quelques-uns). */
const MAX_BATCH = 20;

/**
 * Débit par accès (le membre et sa voie : jeton d'administration ou application connectée) : un assistant qui
 * s'emballe, ou un jeton volé, ne sature ni la base ni le quota de lectures bancaires. Large pour un usage normal
 * (une séance de classement enchaîne les appels).
 */
const limiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  keyGenerator: (req) => `${req.user?.via}:${req.user?.id ?? 0}`,
  // Sans jeton valide, la requête reçoit son 401 plus bas : elle ne compte pour personne.
  skip: (req) => req.user?.via !== "api" && req.user?.via !== "oauth",
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Trop de demandes : réessayer dans une minute." } },
});

export const mcpRouter = Router();

mcpRouter.post("/", limiter, async (req: Request, res: Response) => {
  // Protection contre le rebinding DNS : un navigateur tiers ne doit pas pouvoir appeler le serveur.
  const o = req.get("origin");
  if (o && o !== origin) return res.status(403).json({ error: "Origine refusée" });
  // Sans jeton valide : 401 avec l'adresse des métadonnées, d'où le client OAuth (appli Claude) déduit comment se connecter.
  if (req.user?.via !== "api" && req.user?.via !== "oauth")
    return res.status(401).set("WWW-Authenticate", `Bearer resource_metadata="${RESOURCE_METADATA_URL}"`).json({ error: "Jeton requis : jeton d'administration, ou accès accordé par un membre (OAuth)" });
  const body = req.body as RpcRequest | RpcRequest[];
  const batch = Array.isArray(body);
  const messages = batch ? body : [body];
  if (!messages.length || messages.some((m) => !m || m.jsonrpc !== "2.0" || typeof m.method !== "string"))
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Requête JSON-RPC invalide" } });
  if (messages.length > MAX_BATCH) return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: `Trop de messages dans une même requête (${MAX_BATCH} au plus)` } });
  // L'un après l'autre : un lot ne lance pas ses appels d'outils tous à la fois contre la base.
  const responses: RpcResponse[] = [];
  for (const m of messages) {
    const r = await handle(req, m);
    if (r) responses.push(r);
  }
  if (!responses.length) return res.status(202).end();
  res.set("Cache-Control", "no-store").json(batch ? responses : responses[0]);
});

// Pas de flux serveur → client ni de session : GET et DELETE ne sont pas pris en charge.
mcpRouter.all("/", (_req, res) => res.status(405).set("Allow", "POST").json({ error: "Méthode non prise en charge" }));
