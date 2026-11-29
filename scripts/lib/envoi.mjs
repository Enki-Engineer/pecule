// Ce que `git push` dit à son contrôle d'avant envoi (une ligne par référence : « réf locale, commit local, réf
// distante, commit distant »), et ce qu'il faut en retenir. Sans dépendance : chargé par scripts/avant-envoi.mjs.

/** Branche dont chaque commit part en production et lance les contrôles automatiques. */
export const BRANCHE_PRINCIPALE = "refs/heads/main";

const ABSENT = /^0+$/;

/**
 * Les commits à contrôler avant l'envoi : ceux qui partent sur la branche principale. Une branche d'essai, une
 * étiquette (elle désigne un commit déjà envoyé) ou une suppression ne demandent rien.
 */
export function commitsToCheck(input) {
  const out = [];
  for (const line of String(input).split("\n")) {
    const [, local, remoteRef] = line.trim().split(/\s+/);
    if (!local || remoteRef !== BRANCHE_PRINCIPALE || ABSENT.test(local) || !/^[0-9a-f]{7,64}$/.test(local)) continue;
    if (!out.includes(local)) out.push(local);
  }
  return out;
}

/** La fin de ce qu'a dit une commande en échec : assez pour voir la cause, sans tout recopier. */
export function lastLines(text, count = 40) {
  const lines = String(text).replace(/\u001b\[[0-9;]*m/g, "").split("\n").map((l) => l.trimEnd()).filter(Boolean);
  return lines.slice(-count).join("\n");
}
