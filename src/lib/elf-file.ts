// Ce qu'un programme de Linux (fichier « ELF » : un programme, une bibliothèque « .so ») demande à son chargement, lu
// dans ses octets. La fabrication de l'appli de bureau s'en sert pour ne garder du MySQL qu'elle embarque que les
// bibliothèques qu'il charge, et pour vérifier que rien ne lui manque (bureau/fabriquer.mjs) — ce que « otool -L » dit
// sur Mac, et `pe-file.ts` sous Windows. Syntaxe effaçable : Node lit ce fichier tel quel.

/** Ce qu'un programme de Linux dit de lui-même et de ce qu'il attend. */
export type ElfNeeds = {
  /** Le processeur pour lequel il est fait : « x86_64 », « aarch64 », sinon son numéro. */
  machine: string;
  /** Les bibliothèques qu'il charge, sous le nom qu'il leur donne (« libaio.so.1 »). */
  needed: string[];
  /** Les dossiers où il les fait chercher d'abord (« $ORIGIN/../lib/private »). */
  runpath: string[];
  /** Pour une bibliothèque : le nom sous lequel les autres la demandent. */
  soname: string | null;
  /** Les versions qu'il exige de chacune (« libc.so.6 » → « GLIBC_2.28 », …). */
  versions: Record<string, string[]>;
};

const MACHINES: Record<number, string> = { 62: "x86_64", 183: "aarch64" };

/**
 * Ce qu'un programme de Linux de 64 bits demande à son chargement. `null` si ces octets n'en sont pas un — ou s'il
 * est d'un autre genre (32 bits, octets de poids fort en tête) : l'appli n'en embarque pas.
 */
export function elfNeeds(file: Uint8Array): ElfNeeds | null {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const inside = (offset: number, size: number): boolean => Number.isSafeInteger(offset) && offset >= 0 && offset + size <= file.byteLength;
  const wide = (offset: number): number => Number(view.getBigUint64(offset, true));
  // « \x7fELF », 64 bits, octets de poids faible en tête.
  if (!inside(0, 64) || view.getUint32(0, false) !== 0x7f454c46 || file[4] !== 2 || file[5] !== 1) return null;
  const segments = wide(32);
  const segmentSize = view.getUint16(54, true);
  const count = view.getUint16(56, true);
  if (segmentSize < 56 || !inside(segments, segmentSize * count)) return null;
  const loaded: { address: number; size: number; offset: number }[] = [];
  let dynamic: { offset: number; size: number } | null = null;
  for (let i = 0; i < count; i++) {
    const segment = segments + i * segmentSize;
    const kind = view.getUint32(segment, true);
    // Ce qui est chargé en mémoire (1), et la table de ce que le programme demande (2).
    if (kind === 1) loaded.push({ address: wide(segment + 16), size: wide(segment + 32), offset: wide(segment + 8) });
    if (kind === 2) dynamic = { offset: wide(segment + 8), size: wide(segment + 32) };
  }
  const machine = view.getUint16(18, true);
  const needs: ElfNeeds = { machine: MACHINES[machine] ?? String(machine), needed: [], runpath: [], soname: null, versions: {} };
  // Un programme lié d'un bloc ne demande rien.
  if (!dynamic || !inside(dynamic.offset, dynamic.size)) return needs;
  /** Une adresse du programme en mémoire → sa place dans le fichier, par le segment qui la porte. */
  const at = (address: number): number | null => {
    const segment = loaded.find((s) => address >= s.address && address < s.address + s.size);
    return segment ? address - segment.address + segment.offset : null;
  };
  const entries: [number, number][] = [];
  for (let entry = dynamic.offset; entry + 16 <= dynamic.offset + dynamic.size; entry += 16) {
    const tag = wide(entry);
    if (tag === 0) break;
    entries.push([tag, wide(entry + 8)]);
  }
  const valueOf = (tag: number): number | null => entries.find(([t]) => t === tag)?.[1] ?? null;
  // La table des noms (5), et sa taille (10).
  const names = at(valueOf(5) ?? -1);
  const namesSize = valueOf(10) ?? 0;
  if (names === null || !inside(names, namesSize)) return needs;
  const text = (index: number): string => {
    let end = names + index;
    if (index < 0 || index >= namesSize) return "";
    while (end < names + namesSize && file[end] !== 0) end++;
    return String.fromCharCode(...file.subarray(names + index, end));
  };
  for (const [tag, value] of entries) {
    if (tag === 1) needs.needed.push(text(value));
    if (tag === 14) needs.soname = text(value) || null;
    // Les dossiers de recherche : sous leur nom d'aujourd'hui (29), ou sous l'ancien (15).
    if (tag === 29 || (tag === 15 && !needs.runpath.length)) needs.runpath = text(value).split(":").filter(Boolean);
  }
  // Les versions exigées : une suite de bibliothèques (0x6ffffffe, leur nombre en 0x6fffffff), chacune avec les siennes.
  let library = at(valueOf(0x6ffffffe) ?? -1);
  for (let i = valueOf(0x6fffffff) ?? 0; library !== null && i > 0 && inside(library, 16); i--) {
    const wanted: string[] = [];
    let version = library + view.getUint32(library + 8, true);
    for (let n = view.getUint16(library + 2, true); n > 0 && inside(version, 16); n--) {
      wanted.push(text(view.getUint32(version + 8, true)));
      const next = view.getUint32(version + 12, true);
      if (!next) break;
      version += next;
    }
    const name = text(view.getUint32(library + 4, true));
    if (name) needs.versions[name] = [...(needs.versions[name] ?? []), ...wanted.filter(Boolean)];
    const next = view.getUint32(library + 12, true);
    if (!next) break;
    library += next;
  }
  return needs;
}

/**
 * Ce que tout Linux à glibc fournit de lui-même : la bibliothèque C et ses morceaux, son chargeur, et les
 * bibliothèques de GCC que tout programme en C++ attend. L'appli ne les porte pas — un programme ne tourne qu'avec
 * la bibliothèque C de son système.
 */
export const isLinuxBase = (lib: string): boolean => /^(lib(c|m|dl|pthread|rt|resolv|util)\.so\.\d|libstdc\+\+\.so\.6|libgcc_s\.so\.1|ld-linux-[\w-]+\.so\.\d)$/.test(lib);

const folder = (file: string): string => file.split("/").slice(0, -1).join("/");
/** Un chemin sans « . » ni « .. », comme le chargeur le lit. */
const tidy = (file: string): string => {
  const parts: string[] = [];
  for (const part of file.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
};

/**
 * Où le chargeur de Linux trouve, parmi des fichiers embarqués ensemble, la bibliothèque `lib` que demande le
 * programme `by` : dans un de ses dossiers de recherche, « $ORIGIN » y valant le dossier du programme. `null` si
 * aucun ne la porte — le chargeur la demandera alors au système. `programs` : ce que chacun demande, par son chemin
 * dans l'appli (« bin/mysqld », « lib/private/libssl.so.3 »).
 */
export function elfFound(programs: Record<string, ElfNeeds>, by: string, lib: string): string | null {
  for (const dir of programs[by]?.runpath ?? []) {
    const file = tidy(`${dir.replace(/\$ORIGIN|\$\{ORIGIN\}/g, folder(by) || ".")}/${lib}`);
    if (!dir.startsWith("/") && programs[file]) return file;
  }
  return null;
}

/**
 * Ce qu'un programme charge parmi des fichiers embarqués avec lui, de proche en proche : lui-même, les bibliothèques
 * qu'il demande et que ses dossiers de recherche portent, celles qu'elles demandent à leur tour. La fabrication ne
 * garde que celles-là.
 */
export function elfLoaded(programs: Record<string, ElfNeeds>, entry: string): string[] {
  const seen = new Set<string>();
  const walk = (file: string): void => {
    if (seen.has(file) || !programs[file]) return;
    seen.add(file);
    for (const lib of programs[file]!.needed) {
      const found = elfFound(programs, file, lib);
      if (found) walk(found);
    }
  };
  walk(entry);
  return [...seen];
}

/**
 * Parmi les programmes d'une AppImage, ce qui part avec `roots` quand on les retire : eux, et de proche en proche les
 * bibliothèques qu'eux seuls demandaient. Une bibliothèque qu'un programme qui reste demande aussi reste, et avec
 * elle tout ce qu'elle demande — `roots` compris : nommer une bibliothèque ne suffit pas à la retirer. `dirs` : les
 * dossiers que le lanceur donne au chargeur, comme pour `systemNeeds`. La fabrication s'en sert pour retirer une
 * bibliothèque que l'outil y range et que l'appli ne charge pas, sans garder derrière elle ce qu'elle seule faisait
 * venir. Ne part jamais que ce que les partants demandaient : une bibliothèque qu'un programme charge en cours de
 * route, sans la demander à son chargement, n'est pas touchée.
 */
export function leavesWith(programs: Record<string, ElfNeeds>, roots: readonly string[], dirs: readonly string[]): string[] {
  const where = (by: string, lib: string): string | null => elfFound(programs, by, lib) ?? dirs.map((dir) => tidy(`${dir}/${lib}`)).find((file) => programs[file]) ?? null;
  const reached = (from: readonly string[]): Set<string> => {
    const seen = new Set<string>();
    const walk = (file: string): void => {
      if (seen.has(file) || !programs[file]) return;
      seen.add(file);
      for (const lib of programs[file]!.needed) {
        const found = where(file, lib);
        if (found) walk(found);
      }
    };
    from.forEach(walk);
    return seen;
  };
  const theirs = reached(roots);
  const kept = reached(Object.keys(programs).filter((file) => !theirs.has(file)));
  return [...theirs].filter((file) => !kept.has(file)).sort();
}

const numbers = (version: string): number[] => version.split(".").map(Number);
/** La plus récente de deux versions écrites « 2.28 ». */
const newer = (a: string, b: string): string => {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? a : b;
  return a;
};
/** `version` est-elle plus récente que `floor` ? */
export const glibcAbove = (version: string, floor: string): boolean => version !== floor && newer(version, floor) === version;

/**
 * Ce que des programmes embarqués ensemble attendent d'ailleurs que de l'appli. Rend `missing`, ce qu'un programme
 * demande et que ni ses dossiers de recherche ni le socle de Linux (`isLinuxBase`) ne fournissent — il ne se
 * lancerait pas sur une machine qui n'a pas, par chance, cette bibliothèque — ; `glibc`, la version de la
 * bibliothèque C la plus récente qu'un d'eux exige (« 2.28 » ; `null` si aucun n'en exige) et `by`, celui qui
 * l'exige ; `machines`, les processeurs pour lesquels ils sont faits — un seul, sinon l'un d'eux ne tournera pas.
 */
export function looseNeeds(programs: Record<string, ElfNeeds>): { missing: { by: string; lib: string }[]; glibc: string | null; by: string | null; machines: string[] } {
  const missing: { by: string; lib: string }[] = [];
  let glibc: string | null = null;
  let by: string | null = null;
  for (const [file, needs] of Object.entries(programs).sort(([a], [b]) => a.localeCompare(b))) {
    for (const lib of needs.needed) if (!elfFound(programs, file, lib) && !isLinuxBase(lib)) missing.push({ by: file, lib });
    for (const version of Object.values(needs.versions).flat()) {
      const found = /^GLIBC_(\d+(?:\.\d+)+)$/.exec(version)?.[1];
      if (found && (glibc === null || glibcAbove(found, glibc))) [glibc, by] = [found, file];
    }
  }
  return { missing, glibc, by, machines: [...new Set(Object.values(programs).map((needs) => needs.machine))].sort() };
}

/**
 * Ce que les programmes d'une AppImage attendent du système qui la lance. Son lanceur donne au chargeur les dossiers
 * de l'AppImage (`dirs`, son « LD_LIBRARY_PATH », écrits depuis sa racine : « usr/lib ») : une bibliothèque qu'aucun
 * d'eux ne porte, et que le programme ne trouve pas non plus par ses propres dossiers de recherche, est demandée au
 * système. Rend ces bibliothèques, socle de Linux mis à part (`isLinuxBase`), chacune avec ceux qui la demandent — la
 * fabrication les compare à ce que l'appli dit attendre du système, et le guide les nomme : une bibliothèque de plus
 * qui sortirait de l'AppImage se voit là, pas chez quelqu'un.
 */
export function systemNeeds(programs: Record<string, ElfNeeds>, dirs: string[]): { lib: string; by: string[] }[] {
  const outside = new Map<string, string[]>();
  for (const [file, needs] of Object.entries(programs).sort(([a], [b]) => a.localeCompare(b))) {
    for (const lib of needs.needed) {
      if (isLinuxBase(lib) || elfFound(programs, file, lib) || dirs.some((dir) => programs[tidy(`${dir}/${lib}`)])) continue;
      outside.set(lib, [...(outside.get(lib) ?? []), file]);
    }
  }
  return [...outside].map(([lib, by]) => ({ lib, by })).sort((a, b) => a.lib.localeCompare(b.lib));
}
