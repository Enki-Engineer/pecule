// Ce que porte un paquet de Debian (« .deb »), lu dans ses octets : une archive « ar » de trois membres — la version
// du format, les renseignements du paquet, et l'archive de ses fichiers. La fabrication de l'appli de bureau pour
// Linux y prend les deux bibliothèques que MySQL attend du système (bureau/fabriquer.mjs), sans outil de Debian : elle
// tourne sur n'importe quel Linux. Syntaxe effaçable : Node lit ce fichier tel quel.

/** Un membre d'une archive « ar » : son nom, et ses octets. */
export type ArMember = { name: string; data: Uint8Array };

/** Les membres d'une archive « ar », dans l'ordre du fichier. `null` si ces octets n'en sont pas une, ou si elle est coupée. */
export function arMembers(file: Uint8Array): ArMember[] | null {
  const text = (start: number, size: number): string => String.fromCharCode(...file.subarray(start, start + size)).trimEnd();
  if (file.byteLength < 8 || text(0, 8) !== "!<arch>") return null;
  const members: ArMember[] = [];
  for (let at = 8; at < file.byteLength; ) {
    // Un en-tête de soixante octets : le nom (seize), des dates et des droits, la taille (dix, en chiffres), deux signes de fin.
    if (at + 60 > file.byteLength || text(at + 58, 2) !== "`") return null;
    const size = Number(text(at + 48, 10));
    if (!Number.isSafeInteger(size) || size < 0 || at + 60 + size > file.byteLength) return null;
    members.push({ name: text(at, 16).replace(/\/$/, ""), data: file.subarray(at + 60, at + 60 + size) });
    // Un membre de taille impaire est suivi d'un octet de remplissage.
    at += 60 + size + (size % 2);
  }
  return members;
}

/**
 * L'archive des fichiers d'un paquet de Debian (« data.tar.xz », ou sous une autre compression), telle qu'il la
 * porte : à déplier par « tar ». `null` si ces octets ne sont pas un paquet de Debian.
 */
export function debData(file: Uint8Array): ArMember | null {
  const members = arMembers(file);
  // Le premier membre dit le format ; « 2.0 » est le seul qui existe.
  if (!members || members[0]?.name !== "debian-binary" || !String.fromCharCode(...members[0].data).startsWith("2.")) return null;
  return members.find((member) => /^data\.tar(\.\w+)?$/.test(member.name)) ?? null;
}
