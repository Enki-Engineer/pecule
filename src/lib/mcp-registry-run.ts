/*
 * L'inscription d'une version à la fiche de Pécule au registre des serveurs MCP, pas à pas : ce que
 * `scripts/registre-mcp.mjs` joue, écrit ici pour s'essayer sans réseau — ce qui parle au réseau, attend et écrit sur
 * la sortie lui est donné (`RegistryDeps`). Ce que dit la fiche et les règles : `mcp-registry.ts`.
 *
 * Rien n'est écrit sans `publish`. Avec lui : le registre contrôle la fiche, le site est relu pour comparer la clé
 * qu'il sert à celle qui va signer (`proofCheck`), puis le domaine est prouvé et la version inscrite.
 */
import {
  MCP_REGISTRY,
  MCP_REGISTRY_KEY_ENV,
  MCP_REGISTRY_NAME,
  failureCause,
  proofCheck,
  registryEntry,
  registryLogin,
  registryPlan,
  registryProofUrl,
  registrySeed,
  registrySigner,
  registryVersionUrl,
  type ProofCheck,
  type RegistryPlan,
} from "./mcp-registry.ts";

/** Ce qui arrête l'inscription, dit en une phrase : le script la rend telle quelle, avec le code de sortie 1. */
export class RegistryFailure extends Error {}

export type RegistryDeps = {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Attend ce nombre de millisecondes. */
  wait: (ms: number) => Promise<void>;
  /** Une ligne pour qui lit la sortie. */
  say: (text: string) => void;
  now: () => Date;
};

export type RegistryReport = {
  nom: string;
  version: string;
  registre: { derniere: string | null; presente: boolean };
  plan: RegistryPlan;
  publiee: boolean;
  /** Ce qu'a donné la relecture de la clé que sert le site ; absent tant que rien n'est à publier. */
  cle?: ProofCheck;
};

/** Le délai d'une demande, et ce qu'une lecture attend avant chacune de ses reprises. */
export const REGISTRY_TIMEOUT_MS = 20_000;
export const REGISTRY_RETRY_WAITS = [3000, 8000];

type Answer = { status: number; text: string };

const parse = (text: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
/** Ce qu'une réponse de refus dit, sans la recopier en entier. */
const refusal = (r: Answer) => `${r.status} ${r.text.replace(/\s+/g, " ").slice(0, 400)}`;

export async function registryRun(version: string, o: { publish: boolean; key: string | null | undefined }, deps: RegistryDeps): Promise<RegistryReport> {
  /**
   * Une demande, avec un délai. Une lecture qui ne répond pas, ou qui répond par une panne, est refaite ; une
   * écriture, jamais. Ce qui reste sans réponse dit sa cause (`failureCause`).
   */
  const ask = async (url: string, init: RequestInit = {}): Promise<Answer> => {
    const waits = init.method ? [] : REGISTRY_RETRY_WAITS;
    for (let attempt = 0; ; attempt++) {
      const last = attempt >= waits.length;
      try {
        const response = await deps.fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS) });
        if (response.status < 500 || last) return { status: response.status, text: await response.text() };
      } catch (error) {
        if (last) throw new RegistryFailure(`${new URL(url).host} ne répond pas (${failureCause(error)}).`);
      }
      await deps.wait(waits[attempt]);
    }
  };
  const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
    ask(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body) });

  /** La version de la fiche que rend le registre à cette adresse ; `null` s'il ne l'a pas. */
  const read = async (wanted: string): Promise<string | null> => {
    const r = await ask(registryVersionUrl(wanted));
    if (r.status === 404) return null;
    if (r.status !== 200) throw new RegistryFailure(`Le registre n'a pas rendu la fiche : ${refusal(r)}`);
    const server = parse(r.text)?.server;
    const found = server && typeof server === "object" ? (server as Record<string, unknown>).version : null;
    return typeof found === "string" ? found : null;
  };

  /** Ce que le registre reproche à la fiche, sans rien y écrire ; une liste vide si elle est juste. */
  const issues = async (entry: unknown): Promise<string[]> => {
    const r = await post(`${MCP_REGISTRY}/v0/validate`, entry);
    const body = parse(r.text);
    if (r.status === 200 && body?.valid === true) return [];
    const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((i): i is Record<string, unknown> => !!i && typeof i === "object") : []);
    const found = [...list(body?.issues), ...list(body?.errors)].map((i) => [i.location ?? i.path, i.message].filter(Boolean).join(" : ")).filter(Boolean);
    return found.length ? found : [refusal(r)];
  };

  const entry = registryEntry(version);
  const latest = await read("latest");
  const present = (await read(version)) !== null;
  const plan = registryPlan(version, present);
  const report: RegistryReport = { nom: MCP_REGISTRY_NAME, version, registre: { derniere: latest, presente: present }, plan, publiee: false };
  deps.say(`Fiche ${MCP_REGISTRY_NAME} — au registre : ${latest ?? "aucune version"} ; à inscrire : ${version}.`);

  if (plan === "preversion") deps.say("Préversion : elle ne s'inscrit pas au registre.");
  else if (plan === "deja") deps.say("Le registre porte déjà cette version : rien à faire.");
  if (plan !== "publier") return report;

  const refused = await issues(entry);
  if (refused.length) throw new RegistryFailure(`Le registre refuse la fiche :\n${refused.map((line) => `  - ${line}`).join("\n")}`);
  if (!o.publish) {
    deps.say("La fiche est acceptée par le registre. Rien n'est écrit sans --publier.");
    return report;
  }

  const seed = registrySeed(o.key);
  if (!o.key) throw new RegistryFailure(`La clé privée manque (${MCP_REGISTRY_KEY_ENV}) : la fiche ne peut pas être inscrite.`);
  if (!seed) throw new RegistryFailure(`${MCP_REGISTRY_KEY_ENV} n'est pas une clé du registre (64 caractères hexadécimaux attendus).`);
  const signer = await registrySigner(seed);

  // La clé publique que sert le site est celle que le registre ira lire : une clé qui n'est pas la sienne serait
  // refusée — autant le dire ici, sans rien demander au registre. Mais un site qui ne répond pas à cette machine ne
  // dit rien de ce que le registre lira, de ses propres serveurs : l'inscription continue, et c'est lui qui tranche.
  let proof: Answer | null = null;
  let silence = "";
  try {
    proof = await ask(registryProofUrl());
  } catch (error) {
    if (!(error instanceof RegistryFailure)) throw error;
    silence = error.message.replace(/\.$/, "");
  }
  report.cle = proofCheck(proof, signer.publicKey);
  if (report.cle === "absente") throw new RegistryFailure(`Le site ne sert pas la clé publique du registre (${registryProofUrl()} : ${proof?.status}).`);
  if (report.cle === "autre") throw new RegistryFailure(`${MCP_REGISTRY_KEY_ENV} n'est pas la clé dont le site sert la clé publique (${registryProofUrl()}).`);
  if (report.cle === "muette") {
    silence ||= `${registryProofUrl()} : ${proof?.status}`;
    deps.say(`Le site n'a pas rendu sa clé publique à cette machine (${silence}) : elle n'a pas pu être comparée à ${MCP_REGISTRY_KEY_ENV}. Le registre la lit de ses propres serveurs : l'inscription continue.`);
  }

  const login = await post(`${MCP_REGISTRY}/v0/auth/http`, await registryLogin(signer, deps.now()));
  const token = login.status === 200 ? parse(login.text)?.registry_token : null;
  if (typeof token !== "string" || !token)
    throw new RegistryFailure(`Le registre n'a pas reconnu le domaine : ${refusal(login)}${silence ? ` — le site n'avait pas rendu sa clé à cette machine non plus (${silence}).` : ""}`);

  // Une inscription restée sans réponse peut avoir été faite : le registre le dit.
  let sent: Answer;
  try {
    sent = await post(`${MCP_REGISTRY}/v0/publish`, entry, { Authorization: `Bearer ${token}` });
  } catch (error) {
    if ((await read(version)) === null) throw error;
    sent = { status: 200, text: "" };
  }
  if (sent.status !== 200 && sent.status !== 201 && (await read(version)) === null) throw new RegistryFailure(`Le registre a refusé l'inscription : ${refusal(sent)}`);
  if ((await read(version)) !== version) throw new RegistryFailure("Le registre a répondu, mais ne rend pas la version inscrite.");
  report.publiee = true;
  report.registre = { derniere: await read("latest"), presente: true };
  deps.say(`Version ${version} inscrite. Le registre annonce : ${report.registre.derniere}.`);
  return report;
}
