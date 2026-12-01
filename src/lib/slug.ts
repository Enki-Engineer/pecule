/**
 * Identifiant lisible tiré d'un nom (« Studio d'Angers » → « studio-d-angers ») : minuscules sans accents, des tirets
 * à la place de tout le reste, `max` caractères au plus. Sert de clé aux biens et aux crédits ; à l'appelant de
 * vérifier qu'elle n'est pas déjà prise.
 */
export const slug = (text: string, max = 24): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, max);
