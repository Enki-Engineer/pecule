import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api, type Category } from "./api.ts";
import { NO_USE, type CategoryKind, type CategoryUse } from "../lib/categories.ts";

/*
 * Le référentiel des catégories, tenu à la main, côté écran : ce qui porte chaque catégorie (vu par le membre), et
 * les quatre écritures — créer, corriger, renommer un poste, retirer. Les mêmes que celles de l'assistant
 * (`src/server/categories.ts`).
 */

const usageQuery = { queryKey: ["category-usage"], queryFn: () => api<{ usage: Record<string, CategoryUse> }>("/categories/usage"), staleTime: 60_000 };

/** Ce qui porte chaque catégorie : seules celles qui portent quelque chose figurent dans la réponse. */
export const useCategoryUsage = (enabled = true) => useQuery({ ...usageQuery, enabled });

/** Ce qui porte une catégorie ; rien pour celle que la réponse ne nomme pas. */
export const usageOf = (usage: Record<string, CategoryUse> | undefined, id: string): CategoryUse => usage?.[id] ?? NO_USE;

export type CategoryInput = { name: string; poste: string; kind: CategoryKind; description: string | null };

export const createCategory = (body: CategoryInput) => api<{ category: Category }>("/categories", { method: "POST", json: body });
export const updateCategory = (id: string, body: Partial<CategoryInput>) => api<{ category: Category }>(`/categories/${encodeURIComponent(id)}`, { method: "PATCH", json: body });
export const removeCategory = (id: string) => api<{ ok: true; id: string; name: string; rules: number }>(`/categories/${encodeURIComponent(id)}`, { method: "DELETE" });
/** `merge` : le poste rejoint un poste que le foyer a déjà — l'écran a posé la question avant. */
export const renamePoste = (from: string, to: string, merge = false) => api<{ from: string; to: string; into: boolean; categories: number }>("/categories/postes/rename", { method: "POST", json: { from, to, merge } });

/** Une catégorie de plus ne change que les listes de choix : le reste de l'écran n'a rien à relire. */
export const refreshCategories = (qc: QueryClient) => Promise.all([qc.invalidateQueries({ queryKey: ["categories"] }), qc.invalidateQueries({ queryKey: ["category-usage"] })]);

/**
 * Une catégorie corrigée, retirée, ou un poste renommé : son nom, son poste et son type se lisent sur presque tous
 * les écrans — les listes de choix d'abord, qu'on attend, puis tout ce qui est affiché, relu sans attendre.
 */
export async function refreshAll(qc: QueryClient): Promise<void> {
  await refreshCategories(qc);
  void qc.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "categories" && query.queryKey[0] !== "category-usage" });
}
