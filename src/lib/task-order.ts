/*
 * Tâches sans date de l'échéancier : l'ordre choisi à la main, et le rangement par domaine. Règles pures.
 *
 * L'ordre est celui du foyer — une liste d'identifiants gardée d'une pièce —, mais chaque membre n'y range que ce
 * qu'il voit : la tâche privée d'un autre garde sa place sans qu'il en sache rien.
 */

/** Ce qu'on garde au plus : au-delà, ce n'est plus une liste que l'on range à la main. */
export const ORDER_MAX = 2000;

/** Une liste d'identifiants telle qu'elle peut être gardée : des entiers positifs, chacun une fois. */
export function cleanOrder(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<number>();
  for (const v of value) if (Number.isInteger(v) && v > 0) out.add(v as number);
  return [...out].slice(0, ORDER_MAX);
}

/**
 * L'ordre du foyer après qu'un membre a rangé des tâches. `order` : l'ordre gardé ; `moved` : les tâches que le
 * membre vient de ranger, dans l'ordre qu'il leur donne. Elles reprennent, dans ce nouvel ordre, les places
 * qu'elles occupaient déjà : ce qui est entre elles et que le membre ne voit pas ne bouge pas. Une tâche rangée
 * pour la première fois va à la suite — l'écran envoie tout un groupe, dans l'ordre où il le montre.
 */
export function mergeOrder(order: readonly number[], moved: readonly number[]): number[] {
  const ids = cleanOrder(moved);
  const set = new Set(ids);
  const out = cleanOrder(order);
  let next = 0;
  for (let i = 0; i < out.length; i++) if (set.has(out[i])) out[i] = ids[next++];
  return [...out, ...ids.slice(next)].slice(0, ORDER_MAX);
}

/** L'ordre gardé, sans ce qui n'est plus une tâche sans date à faire (cochée, datée, supprimée). */
export function pruneOrder(order: readonly number[], alive: ReadonlySet<number>): number[] {
  return cleanOrder(order).filter((id) => alive.has(id));
}

/**
 * Les tâches comme l'écran les montre : celles qui n'ont pas encore été rangées d'abord, la plus récente en tête —
 * une tâche qu'on vient d'ajouter se voit sous le champ où on l'a écrite —, puis les autres dans l'ordre gardé.
 */
export function inOrder<T extends { id: number }>(tasks: readonly T[], order: readonly number[]): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...tasks].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra != null && rb != null) return ra - rb;
    if (ra != null) return 1;
    if (rb != null) return -1;
    return b.id - a.id;
  });
}

/**
 * Les tâches rangées par domaine, dans l'ordre des domaines (`domains`) ; un domaine inconnu vient à la fin. Dans un
 * groupe, l'ordre reçu est gardé.
 */
export function byDomain<T extends { domain: string }>(tasks: readonly T[], domains: readonly string[]): { domain: string; tasks: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const t of tasks) groups.set(t.domain, [...(groups.get(t.domain) ?? []), t]);
  const place = (d: string) => {
    const i = domains.indexOf(d);
    return i < 0 ? domains.length : i;
  };
  return [...groups.entries()].sort((a, b) => place(a[0]) - place(b[0]) || a[0].localeCompare(b[0])).map(([domain, tasks]) => ({ domain, tasks }));
}

/** Les identifiants d'un groupe après le déplacement d'une tâche d'un rang (clavier) ; `null` si elle est au bout. */
export function stepOrder(ids: readonly number[], id: number, by: -1 | 1): number[] | null {
  const at = ids.indexOf(id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= ids.length) return null;
  const out = [...ids];
  [out[at], out[to]] = [out[to], out[at]];
  return out;
}
