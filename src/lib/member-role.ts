import { t, tn } from "./i18n.ts";

/*
 * Passer le rôle d'administrateur à un autre membre. Règles pures ; l'écriture est dans src/server/member-role.ts.
 *
 * Le foyer garde un administrateur : celui qui porte le rôle le remet à un autre membre et redevient un membre
 * comme les autres. C'est ce qui lui permet de quitter le foyer — un administrateur ne se retire pas — ou de
 * confier l'installation à quelqu'un d'autre. Rien d'autre ne change de main : ni ses données, ni ses accès.
 */

/**
 * Pourquoi le rôle ne se passe pas à ce membre : c'est soi-même, il le porte déjà, ou il n'a aucun moyen d'entrer —
 * le foyer se retrouverait avec un administrateur que personne ne pourrait plus inviter. `null` : il se passe.
 */
export type HandOverRefusal = "soi" | "deja" | "sans-acces";

export function handOverRefusal(actor: { id: number }, target: { id: number; role: string; enrolled: boolean }): HandOverRefusal | null {
  if (target.id === actor.id) return "soi";
  if (target.role === "admin") return "deja";
  if (!target.enrolled) return "sans-acces";
  return null;
}

/**
 * La question posée avant de passer le rôle (`ask`) : sa première phrase en fait le titre, la suite dit ce qui
 * change pour l'un et pour l'autre. `tokens` : les jetons d'administration que celui qui passe le rôle a créés —
 * ils cessent de fonctionner. Écrite sans « il » ni « elle » : un prénom ne dit pas lequel.
 */
export function handOverQuestion(nom: string, tokens = 0): string {
  return [
    t("Passer ton rôle d'administrateur à {nom} ?", { nom }),
    t("{nom} réglera ce qui est réservé à l'administrateur : les membres et leurs accès, les banques et les services reliés, l'IA, les sauvegardes, les mises à jour.", { nom }),
    t("Toi, tu restes membre du foyer, avec tes données et tes accès, mais tu ne verras plus ces réglages."),
    ...(tokens > 0 ? [tn("Le jeton d'administration que tu as créé cesse de fonctionner.", "Les {n} jetons d'administration que tu as créés cessent de fonctionner.", tokens)] : []),
    t("Pour revenir en arrière, il faudra que {nom} te rende le rôle.", { nom }),
  ].join(" ");
}
