/*
 * Masquage des identifiants sensibles dans le texte indexé (documents, fiches reprises d'un autre outil) :
 * n° de Sécurité sociale, IBAN, numéros longs (comptes, contrats, n° fiscaux, SIRET), adresses
 * de portefeuilles crypto. Le fichier d'origine, lui, reste intact dans le coffre.
 * Tout ce qui écrit le résumé, les faits ou le texte d'un document passe par `indexed` (un test lit les sources).
 */

export const MASK = "[masqué]";

const PATTERNS: RegExp[] = [
  // IBAN (FR76 1234 5678 …), avec ou sans espaces.
  /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g,
  // N° de Sécurité sociale : 1 85 07 75 123 456 (78), espaces ou points facultatifs.
  /\b[12][ .]?\d{2}[ .]?(?:0[1-9]|1[0-2]|[2-9]\d)[ .]?(?:\d{2}|2[AB])[ .]?\d{3}[ .]?\d{3}(?:[ .]?\d{2})?\b/gi,
  // N° fiscal (SPI) écrit par groupes : 12 34 567 890 123.
  /\b\d{2} \d{2} \d{3} \d{3} \d{3}\b/g,
  // Adresses crypto : EVM (0x + 40 hex ou plus), Bitcoin bech32, MultiversX, Cosmos/Cronos.
  /\b0x[a-fA-F0-9]{40,}\b/g,
  /\bbc1[a-z0-9]{25,62}\b/g,
  /\berd1[a-z0-9]{50,}\b/g,
  /\b(?:cro|cosmos)1[a-z0-9]{38,}\b/g,
  // Numéros longs collés (comptes, contrats, SIRET, n° fiscaux) : 11 chiffres ou plus.
  /\b\d{11,}\b/g,
];

export function redact(text: string): string {
  let out = text;
  for (const re of PATTERNS) out = out.replace(re, MASK);
  return out;
}

export const redactOrNull = (text: string | null | undefined) => (text == null ? null : redact(text));

/* ---------- Ce qu'un document garde au coffre ---------- */

/** Un fait clé d'un document : son libellé, sa valeur. */
export type KeyFact = { label: string; value: string };

/** Faits clés gardés au plus par document. */
export const MAX_FACTS = 20;

/** Ce qu'un document garde pour la recherche et pour l'assistant, tel qu'il s'écrit au coffre (`facts` : du JSON). */
export type Indexed = { summary: string | null; facts: string | null; text: string | null };

/**
 * Le résumé, les faits clés et le texte d'un document, masqués, tels qu'ils s'écrivent au coffre : la seule mise en
 * forme, d'où que vienne le fichier — déposé seul, remis par l'assistant, rangé par un lot de l'import massif. Les
 * lots écrivaient ces trois champs sans passer par le masquage : l'IBAN d'un mandat de prélèvement restait lisible
 * dans le texte d'un contrat, pour la recherche comme pour l'assistant (relevé le 20/12/2026). Le texte est masqué
 * avant d'être coupé : coupé d'abord, un identifiant à cheval sur la coupe y resterait à moitié.
 */
export function indexed(doc: { summary?: string | null; facts?: readonly KeyFact[] | null; text?: string | null }, maxText: number): Indexed {
  return {
    summary: redactOrNull(doc.summary),
    facts: doc.facts?.length ? JSON.stringify(doc.facts.slice(0, MAX_FACTS).map((f) => ({ label: f.label, value: redact(f.value) }))) : null,
    text: redactOrNull(doc.text)?.slice(0, maxText) ?? null,
  };
}

/** Les faits gardés (du JSON), leurs valeurs masquées ; rendus tels quels si aucune ne change. */
function remaskedFacts(raw: string | null): string | null {
  if (raw == null) return null;
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    list = null;
  }
  // Ce qui n'est pas une liste de faits est masqué comme un texte : rien n'y reste lisible non plus.
  if (!Array.isArray(list)) return redact(raw);
  let changed = false;
  const next = list.map((fact: unknown) => {
    const value = (fact as KeyFact | null)?.value;
    if (typeof value !== "string") return fact;
    const masked = redact(value);
    if (masked !== value) changed = true;
    return { ...(fact as KeyFact), value: masked };
  });
  return changed ? JSON.stringify(next) : raw;
}

/**
 * Ce qu'un document déjà au coffre doit devenir pour que rien de sensible n'y reste lisible ; null quand il n'y a
 * rien à récrire. Masquer un texte déjà masqué ne le change pas : la reprise se rejoue sans dégât.
 */
export function remasked(stored: Indexed): Indexed | null {
  const next: Indexed = { summary: redactOrNull(stored.summary), facts: remaskedFacts(stored.facts), text: redactOrNull(stored.text) };
  return next.summary === stored.summary && next.facts === stored.facts && next.text === stored.text ? null : next;
}
