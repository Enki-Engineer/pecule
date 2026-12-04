// Ce qu'un programme de Windows (fichier « PE » : .exe, .dll) demande à son chargement, lu dans ses octets. La
// fabrication de l'appli de bureau s'en sert pour vérifier que rien ne manque à côté du MySQL qu'elle embarque
// (bureau/fabriquer.mjs) — ce que « otool -L » dit sur Mac. Syntaxe effaçable : Node lit ce fichier tel quel.

/**
 * Les bibliothèques qu'un programme de Windows charge : celles de son lancement, et celles qu'il ne charge qu'au
 * premier appel. `null` si ces octets ne sont pas un programme de Windows.
 */
export function peImports(file: Uint8Array): string[] | null {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const inside = (offset: number, size: number): boolean => offset >= 0 && offset + size <= file.byteLength;
  // En-tête de DOS (« MZ »), qui dit où commence celui de Windows (« PE »).
  if (!inside(0, 0x40) || view.getUint16(0, true) !== 0x5a4d) return null;
  const pe = view.getUint32(0x3c, true);
  if (!inside(pe, 24) || view.getUint32(pe, true) !== 0x4550) return null;
  const sections = view.getUint16(pe + 6, true);
  const optional = pe + 24;
  const optionalSize = view.getUint16(pe + 20, true);
  if (optionalSize < 2 || !inside(optional, optionalSize)) return null;
  // 32 ou 64 bits : la table des répertoires ne commence pas au même endroit.
  const magic = view.getUint16(optional, true);
  if (magic !== 0x10b && magic !== 0x20b) return null;
  const directories = optional + (magic === 0x20b ? 112 : 96);
  if (directories > optional + optionalSize) return null;
  const count = view.getUint32(directories - 4, true);
  const table = optional + optionalSize;
  /** Une adresse du programme en mémoire → sa place dans le fichier, par la section qui la porte. */
  const at = (address: number): number | null => {
    for (let i = 0; i < sections; i++) {
      const section = table + i * 40;
      if (!inside(section, 40)) return null;
      const start = view.getUint32(section + 12, true);
      const size = Math.max(view.getUint32(section + 8, true), view.getUint32(section + 16, true));
      if (address >= start && address < start + size) return address - start + view.getUint32(section + 20, true);
    }
    return null;
  };
  const text = (address: number): string | null => {
    const start = at(address);
    if (start === null) return null;
    let end = start;
    while (end < file.byteLength && file[end] !== 0 && end - start < 260) end++;
    return String.fromCharCode(...file.subarray(start, end));
  };
  const names: string[] = [];
  /** Une table de descripteurs de `step` octets, le nom de la bibliothèque à `name` ; un descripteur sans nom la termine. */
  const read = (index: number, step: number, name: number): void => {
    if (index >= count || !inside(directories + index * 8, 8)) return;
    const address = view.getUint32(directories + index * 8, true);
    for (let entry = address ? at(address) : null; entry !== null && inside(entry, step); entry += step) {
      const named = view.getUint32(entry + name, true);
      if (!named) break;
      const dll = text(named);
      if (dll) names.push(dll);
    }
  };
  read(1, 20, 12);
  read(13, 32, 4);
  return [...new Set(names)];
}

/**
 * Une bibliothèque de l'outillage C++ de Microsoft (« Visual C++ Redistributable »). L'appli ne la porte pas : la
 * licence de MySQL (GPL) ne permet de s'appuyer sur elle que si elle n'accompagne pas le programme. Elle est donc
 * attendue de Windows, où Microsoft l'installe.
 */
export const isVcRuntime = (dll: string): boolean => /^(msvcp|vcruntime|concrt|vccorlib|vcomp)\d+(_\w+)?\.dll$/i.test(dll);

/** Un « ensemble d'API » de Windows : pas un fichier à trouver, Windows le résout de lui-même. */
export const isApiSet = (dll: string): boolean => /^(api|ext)-ms-/i.test(dll);

/**
 * Ce que des programmes posés dans un même dossier attendent d'ailleurs que de ce dossier. `programs` : ce que
 * chacun charge, par son nom de fichier ; `system` : cette bibliothèque est-elle de Windows ? Rend `missing`, ce que
 * ni le dossier ni Windows ne fournissent — l'appli ne se lancerait pas —, et `runtime`, les bibliothèques de
 * l'outillage C++ de Microsoft dont ils ont besoin.
 */
export function looseImports(programs: Record<string, string[]>, system: (dll: string) => boolean): { missing: string[]; runtime: string[] } {
  const beside = new Set(Object.keys(programs).map((name) => name.toLowerCase()));
  const wanted = [...new Set(Object.values(programs).flat().map((dll) => dll.toLowerCase()))].filter((dll) => !beside.has(dll) && !isApiSet(dll)).sort();
  return { missing: wanted.filter((dll) => !isVcRuntime(dll) && !system(dll)), runtime: wanted.filter(isVcRuntime) };
}
