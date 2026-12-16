import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTableConfig, MySqlTable } from "drizzle-orm/mysql-core";
import * as schema from "./db/schema/index.ts";
import { MEMBER_COLUMNS, MEMBER_KEYS } from "../lib/member-removal.ts";

/** Fichiers du serveur, hors essais et hors données de démo. */
function sources(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === "demo" ? [] : sources(new URL(`${entry.name}/`, dir));
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [readFileSync(new URL(entry.name, dir), "utf8")] : [];
  });
}

describe("ce qui désigne un membre, et que son retrait du foyer doit traiter", () => {
  const tables = Object.values(schema as Record<string, unknown>).flatMap((value) => (value instanceof MySqlTable ? [getTableConfig(value)] : []));
  /** Clé étrangère vers `users` → ce que la base fait d'elle-même quand le membre disparaît. */
  const toUsers = new Map<string, string | undefined>();
  for (const table of tables)
    for (const fk of table.foreignKeys) {
      const ref = fk.reference();
      if (getTableConfig(ref.foreignTable).name === "users") for (const column of ref.columns) toUsers.set(`${table.name}.${column.name}`, fk.onDelete);
    }

  it("déclare toute colonne du schéma qui désigne un membre", () => {
    const found = new Set(toUsers.keys());
    for (const table of tables) for (const column of table.columns) if (column.name === "user_id" || column.name === "owner_user_id") found.add(`${table.name}.${column.name}`);
    expect([...found].sort(), "colonne absente de MEMBER_COLUMNS (src/lib/member-removal.ts), ou qui n'existe plus").toEqual(Object.keys(MEMBER_COLUMNS).sort());
  });

  it("ne garde en trace que ce que la base délie d'elle-même", () => {
    // Une ligne gardée n'est pas supprimée par le retrait : sans « ON DELETE SET NULL », le membre ne partirait pas, ou elle partirait avec lui.
    const kept = Object.entries(MEMBER_COLUMNS).filter(([, fate]) => fate === "garde");
    expect(kept.length).toBeGreaterThan(0);
    for (const [column] of kept) expect(toUsers.get(column), column).toBe("set null");
  });

  it("supprime lui-même ce que la base rendrait commun", () => {
    const untied = [...toUsers].filter(([column, onDelete]) => onDelete === "set null" && MEMBER_COLUMNS[column as keyof typeof MEMBER_COLUMNS] !== "garde").map(([column]) => column);
    // Ces trois-là portent du privé : laissées à la base, un document, une facture ou une tâche privés deviendraient communs.
    expect(untied.sort()).toEqual(["agenda_items.owner_user_id", "documents.owner_user_id", "invoices.owner_user_id"]);
    for (const column of untied) expect(MEMBER_COLUMNS[column as keyof typeof MEMBER_COLUMNS]).toBe("prive");
  });

  it("connaît chaque réglage gardé sous l'identifiant d'un membre", () => {
    const prefixes = new Set<string>();
    for (const source of sources(new URL("./", import.meta.url))) for (const m of source.matchAll(/`([a-z][a-z:_-]*:)\$\{(?:Number\()?userId\)?\}`/g)) prefixes.add(m[1]);
    expect([...prefixes].sort(), "réglage par membre absent de MEMBER_KEYS (src/lib/member-removal.ts), ou qui n'existe plus").toEqual([...MEMBER_KEYS].sort());
  });
});
