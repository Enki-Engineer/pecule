/**
 * La question qu'un écran pose avant un geste (`ask`, src/client/components/Ask.tsx), découpée pour sa feuille : un
 * titre, et ce que le geste change.
 *  - « Couper l'abonnement ? Les agendas abonnés ne recevront plus l'échéancier. » : la question est le titre, la
 *    suite dit ce qui change ;
 *  - « Un nouveau lien remplace l'ancien : les agendas… Continuer ? » : la question finale ne dit rien (les boutons la
 *    portent déjà) ; ce qui précède est coupé à ses deux-points ;
 *  - sans question, tout est le titre.
 */
export function splitQuestion(text: string): { title: string; body: string } {
  const all = text.trim();
  const sentences = all.split(/(?<=[.!?…])\s+/);
  const last = sentences.at(-1) ?? "";
  // Une question en bout de texte, après une affirmation : « … Continuer ? ».
  if (sentences.length > 1 && last.endsWith("?") && !sentences.slice(0, -1).some((s) => s.endsWith("?"))) {
    const head = all.slice(0, all.length - last.length).trim();
    const colon = head.search(/\s?:\s/);
    if (colon < 0) return { title: head, body: "" };
    const rest = head.slice(colon).replace(/^\s?:\s/, "");
    return { title: head.slice(0, colon).trim(), body: rest.charAt(0).toLocaleUpperCase() + rest.slice(1) };
  }
  const at = all.search(/\?(\s|$)/);
  if (at < 0) return { title: all, body: "" };
  return { title: all.slice(0, at + 1).trim(), body: all.slice(at + 1).trim() };
}
