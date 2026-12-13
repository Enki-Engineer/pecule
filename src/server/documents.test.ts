import { beforeAll, describe, expect, it } from "vitest";

/*
 * Schémas de sortie envoyés au fournisseur d'IA (reconnaissance d'un document, extracteurs de l'import) : leur forme.
 * Le fournisseur refuse toute la demande pour un schéma mal écrit — plus aucun document n'est alors lu. Les modules du
 * serveur lisent leur configuration au chargement : on leur en donne une factice (aucune connexion n'est ouverte).
 */
type Node = { type?: unknown; enum?: unknown[]; properties?: Record<string, Node>; required?: string[]; items?: Node; anyOf?: Node[]; additionalProperties?: unknown };
let schemas: [name: string, schema: Node][];

beforeAll(async () => {
  Object.assign(process.env, { DATABASE_URL: "mysql://essai:essai@127.0.0.1:1/essai", APP_URL: "http://localhost:3000", API_TOKEN: "x".repeat(40), SYNC_TOKEN: "y".repeat(40) });
  const { CLASSIFY_SCHEMA } = await import("./documents.ts");
  const { EXTRACTORS } = await import("./imports/extractors/index.ts");
  const { CLASSIFY_OPS_SCHEMA } = await import("./classify-ai.ts");
  schemas = [["reconnaissance", CLASSIFY_SCHEMA as Node], ["classement des opérations", CLASSIFY_OPS_SCHEMA as Node], ...EXTRACTORS.map((x): [string, Node] => [x.id, x.schema as Node])];
});

/** Tous les nœuds d'un schéma, avec leur chemin. */
function nodes(n: Node, path: string, out: [string, Node][] = []): [string, Node][] {
  out.push([path, n]);
  for (const [k, v] of Object.entries(n.properties ?? {})) nodes(v, `${path}.${k}`, out);
  if (n.items) nodes(n.items, `${path}[]`, out);
  (n.anyOf ?? []).forEach((v, i) => nodes(v, `${path}|${i}`, out));
  return out;
}

describe("schémas envoyés à l'IA", () => {
  it("une liste de valeurs ne porte pas sur un type double (« chaîne ou rien » s'écrit en deux branches)", () => {
    for (const [name, schema] of schemas)
      for (const [path, n] of nodes(schema, name)) {
        if (!n.enum) continue;
        expect(Array.isArray(n.type), path).toBe(false);
        expect(n.enum.every((v) => typeof v === "string"), path).toBe(true);
      }
  });

  it("un objet est fermé et exige tous ses champs", () => {
    for (const [name, schema] of schemas)
      for (const [path, n] of nodes(schema, name)) {
        if (n.type !== "object") continue;
        expect(n.additionalProperties, path).toBe(false);
        expect([...(n.required ?? [])].sort(), path).toEqual(Object.keys(n.properties ?? {}).sort());
      }
  });

  it("la nature d'un contrat est l'une de celles du coffre, ou rien", async () => {
    const { TOPICS } = await import("../lib/contracts.ts");
    const topic = schemas[0][1].properties!.topic;
    expect(topic.anyOf).toEqual([{ type: "string", enum: [...TOPICS] }, { type: "null" }]);
  });
});

describe("ordre de la liste du coffre", () => {
  const all = async () => {
    const { orderSql } = await import("./documents.ts");
    const { VAULT_SORTS } = await import("../lib/vault.ts");
    return VAULT_SORTS.flatMap((key) => (["asc", "desc"] as const).map((dir) => ({ key, dir, ...orderSql({ key, dir }, null) })));
  };

  it("tout tri finit par l'identifiant : deux pages qui se suivent ne rendent pas deux fois la même ligne", async () => {
    const { orderSql } = await import("./documents.ts");
    for (const o of await all()) expect(o.sql, `${o.key} ${o.dir}`).toMatch(/d\.id DESC$/);
    for (const mode of ["texte", "titres", "courts", null] as const) expect(orderSql(null, mode).sql, String(mode)).toMatch(/d\.id DESC$/);
  });

  it("ce qui n'a ni date, ni échéance, ni rattachement vient à la fin, dans un sens comme dans l'autre", async () => {
    for (const o of await all()) {
      if (o.key === "date") expect(o.sql).toMatch(/^d\.doc_date IS NULL, d\.doc_date (ASC|DESC),/);
      if (o.key === "expires") expect(o.sql).toMatch(/^d\.expires_at IS NULL, d\.expires_at (ASC|DESC),/);
      if (o.key === "entity") expect(o.sql).toMatch(/^d\.entity_id IS NULL,/);
    }
  });

  it("le sens demandé est celui de la requête, et chaque « ? » a sa valeur", async () => {
    for (const o of await all()) {
      expect(o.sql, `${o.key} ${o.dir}`).toContain(o.dir === "asc" ? " ASC" : " DESC");
      expect(o.sql.split("?").length - 1, `${o.key} ${o.dir}`).toBe(o.params.length);
    }
  });

  it("un type et un domaine se rangent par leur libellé, pas par leur code", async () => {
    const { orderSql } = await import("./documents.ts");
    const { KIND_LABELS, DOMAIN_LABELS } = await import("../lib/documents.ts");
    const kinds = orderSql({ key: "kind", dir: "asc" }, null).params[0] as string[];
    expect([...kinds].sort()).toEqual(Object.keys(KIND_LABELS).sort());
    expect(kinds.map((k) => KIND_LABELS[k])).toEqual([...kinds.map((k) => KIND_LABELS[k])].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" })));
    const domains = orderSql({ key: "domain", dir: "desc" }, null).params[0] as string[];
    expect([...domains].sort()).toEqual(Object.keys(DOMAIN_LABELS).sort());
  });

  it("sans tri choisi : une recherche range d'abord par les mots que le titre porte, puis par le score ou la date", async () => {
    const { orderSql } = await import("./documents.ts");
    // Dans le texte : le titre, puis le score de l'index — qui, seul, faisait passer un long acte devant le document cherché.
    expect(orderSql(null, "texte").sql).toMatch(/^in_title DESC, score DESC,/);
    // Dans les titres et les résumés, l'index n'a pas de score : le titre, puis le plus récent.
    expect(orderSql(null, "titres").sql).toMatch(/^in_title DESC, d\.doc_date IS NULL, d\.doc_date DESC/);
    // Des mots de moins de trois lettres ne se cherchent que dans les titres : rien à ranger de plus.
    expect(orderSql(null, "courts").sql).toMatch(/^d\.doc_date IS NULL, d\.doc_date DESC/);
    expect(orderSql(null, null).sql).toMatch(/^d\.doc_date IS NULL, d\.doc_date DESC/);
    // Un tri choisi pendant une recherche l'emporte sur la pertinence.
    expect(orderSql({ key: "title", dir: "asc" }, "texte").sql).toMatch(/^d\.title ASC/);
  });
});
