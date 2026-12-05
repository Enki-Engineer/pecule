/*
 * Les raccourcis du clavier, tels que l'appli les écrit. Elle les connaît dans les signes du Mac (« ⌘K », « ⌘⇧J »,
 * « ⌥ ← ») ; ailleurs que chez Apple, le clavier ne porte pas ces touches : la même combinaison s'y dit « Ctrl+K »,
 * « Ctrl+Maj+J », « Alt ← » — et c'est bien celle que l'appli écoute (`metaKey` ou `ctrlKey`, `altKey`).
 */

/** Vrai pour un appareil d'Apple, d'après ce que son navigateur annonce : son clavier porte « ⌘ » et « ⌥ ». */
export const appleKeys = (userAgent: string): boolean => /Mac|iPhone|iPad|iPod/.test(userAgent);

/** Les noms des touches hors d'un clavier d'Apple, dans la langue du membre (« Ctrl » ou « Strg », « Maj » ou « Shift »). */
export type KeyNames = { ctrl: string; shift: string; alt: string };

/**
 * Un raccourci écrit dans les signes du Mac, dit pour le clavier de la personne. Sur un appareil d'Apple, tel quel.
 * Ailleurs, chaque signe prend le nom de sa touche, qui ne se colle pas à la suivante : « ⌘K » se dit « Ctrl+K » ;
 * des touches écrites à part (« ⌘ K », pour une liste) le restent (« Ctrl K »).
 */
export function keysFor(mac: string, apple: boolean, names: KeyNames): string {
  if (apple) return mac;
  const named: Record<string, string> = { "⌘": names.ctrl, "⌃": names.ctrl, "⇧": names.shift, "⌥": names.alt };
  return mac.replace(/([⌘⌃⇧⌥])(\s?)/gu, (_, key: string, space: string) => `${named[key]}${space || "+"}`);
}

/**
 * Un texte qui finit par son raccourci entre parenthèses — « Rechercher (⌘K) », « Rechercher (Ctrl+K) », « Fermer
 * (Échap) », « Masquer les montants (M) » — : le texte, et le raccourci, que l'infobulle rend comme une touche. Rien
 * pour une parenthèse qui n'est pas un raccourci (« Cocher l'opération (Maj + clic : une plage) »).
 */
const SHORTCUT = /^(.*\S)\s+\(([^()]*(?:[⌘⌥⇧⌃↑↓←→]|\p{L}\+)[^()]*|Échap|Entrée|[A-Z?/])\)$/u;
export function splitShortcut(text: string): { label: string; keys: string } | null {
  const found = SHORTCUT.exec(text);
  return found ? { label: found[1]!, keys: found[2]! } : null;
}
