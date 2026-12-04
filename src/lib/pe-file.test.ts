import { describe, expect, it } from "vitest";
import { isApiSet, isVcRuntime, looseImports, peImports } from "./pe-file.ts";

/**
 * Un programme de Windows réduit à ce que `peImports` lit : ses en-têtes, une section, et dans celle-ci la table des
 * bibliothèques chargées au lancement (`imports`) puis celle des bibliothèques chargées au premier appel (`delayed`).
 */
function program({ imports = [] as string[], delayed = [] as string[], wide = true } = {}): Uint8Array {
  const file = new Uint8Array(0x800);
  const view = new DataView(file.buffer);
  const pe = 0x80;
  const optional = pe + 24;
  const optionalSize = wide ? 240 : 224;
  const directories = optional + (wide ? 112 : 96);
  const table = optional + optionalSize;
  // La section : en mémoire à 0x1000, dans le fichier à 0x400.
  const [memory, raw] = [0x1000, 0x400];
  view.setUint16(0, 0x5a4d, true);
  view.setUint32(0x3c, pe, true);
  view.setUint32(pe, 0x4550, true);
  view.setUint16(pe + 6, 1, true);
  view.setUint16(pe + 20, optionalSize, true);
  view.setUint16(optional, wide ? 0x20b : 0x10b, true);
  view.setUint32(directories - 4, 16, true);
  view.setUint32(table + 8, 0x400, true);
  view.setUint32(table + 12, memory, true);
  view.setUint32(table + 16, 0x400, true);
  view.setUint32(table + 20, raw, true);
  let names = 0x200;
  const name = (dll: string): number => {
    const place = names;
    for (let i = 0; i < dll.length; i++) file[raw + names++] = dll.charCodeAt(i);
    names++;
    return memory + place;
  };
  if (imports.length) view.setUint32(directories + 1 * 8, memory, true);
  imports.forEach((dll, i) => view.setUint32(raw + i * 20 + 12, name(dll), true));
  if (delayed.length) view.setUint32(directories + 13 * 8, memory + 0x100, true);
  delayed.forEach((dll, i) => view.setUint32(raw + 0x100 + i * 32 + 4, name(dll), true));
  return file;
}

describe("ce qu'un programme de Windows charge", () => {
  it("lit les bibliothèques du lancement, dans l'ordre du fichier", () => {
    expect(peImports(program({ imports: ["KERNEL32.dll", "libssl-3-x64.dll", "VCRUNTIME140.dll"] }))).toEqual(["KERNEL32.dll", "libssl-3-x64.dll", "VCRUNTIME140.dll"]);
  });

  it("lit aussi celles qui ne sont chargées qu'au premier appel, sans répéter un nom", () => {
    expect(peImports(program({ imports: ["KERNEL32.dll"], delayed: ["dbghelp.dll", "KERNEL32.dll"] }))).toEqual(["KERNEL32.dll", "dbghelp.dll"]);
  });

  it("lit un programme de 32 bits comme un programme de 64 bits", () => {
    expect(peImports(program({ imports: ["USER32.dll"], wide: false }))).toEqual(["USER32.dll"]);
  });

  it("rend une liste vide pour un programme qui ne charge rien", () => {
    expect(peImports(program())).toEqual([]);
  });

  it("ne prend pas pour un programme ce qui n'en est pas un, et ne lit jamais hors du fichier", () => {
    expect(peImports(new Uint8Array(0))).toBeNull();
    expect(peImports(new TextEncoder().encode("#!/bin/sh\necho bonjour\n".padEnd(200, " ")))).toBeNull();
    const cut = program({ imports: ["KERNEL32.dll"] });
    expect(peImports(cut.subarray(0, 0x90))).toBeNull();
    // La table annoncée plus loin que la fin du fichier : rien n'est lu, rien n'est inventé.
    expect(peImports(cut.subarray(0, 0x400))).toEqual([]);
    const lost = program({ imports: ["KERNEL32.dll"] });
    new DataView(lost.buffer).setUint32(0x3c, 0x7ffffff0, true);
    expect(peImports(lost)).toBeNull();
  });
});

describe("ce qui manque à un dossier de programmes", () => {
  const system = (dll: string): boolean => ["kernel32.dll", "advapi32.dll", "ws2_32.dll"].includes(dll);

  it("reconnaît les bibliothèques de l'outillage C++ de Microsoft et les ensembles d'API de Windows", () => {
    for (const dll of ["VCRUNTIME140.dll", "vcruntime140_1.dll", "MSVCP140.dll", "msvcp140_atomic_wait.dll", "concrt140.dll"]) expect(isVcRuntime(dll), dll).toBe(true);
    for (const dll of ["KERNEL32.dll", "libssl-3-x64.dll", "ucrtbase.dll", "msvcrt.dll"]) expect(isVcRuntime(dll), dll).toBe(false);
    expect(isApiSet("api-ms-win-crt-heap-l1-1-0.dll")).toBe(true);
    expect(isApiSet("ext-ms-win-ntuser-uicontext-ext-l1-1-0.dll")).toBe(true);
    expect(isApiSet("abseil_dll.dll")).toBe(false);
  });

  it("ne réclame ni ce qui est posé à côté, ni ce que Windows fournit, quelle que soit la casse", () => {
    const programs = { "serveur.exe": ["KERNEL32.dll", "Outil.DLL", "api-ms-win-crt-heap-l1-1-0.dll"], "outil.dll": ["ADVAPI32.dll", "WS2_32.dll"] };
    expect(looseImports(programs, system)).toEqual({ missing: [], runtime: [] });
  });

  it("dit ce que ni le dossier ni Windows ne fournissent", () => {
    expect(looseImports({ "serveur.exe": ["KERNEL32.dll", "outil.dll", "autre.dll"], "autre.dll": ["perdue.dll"] }, system)).toEqual({ missing: ["outil.dll", "perdue.dll"], runtime: [] });
  });

  it("range à part l'outillage C++ de Microsoft, attendu de Windows et jamais porté par l'appli", () => {
    const programs = { "serveur.exe": ["KERNEL32.dll", "MSVCP140.dll", "VCRUNTIME140.dll"], "outil.dll": ["VCRUNTIME140.dll", "VCRUNTIME140_1.dll"] };
    expect(looseImports(programs, system)).toEqual({ missing: [], runtime: ["msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"] });
    // Même présent dans Windows le jour de la fabrication, il reste dit : un autre Windows peut ne pas l'avoir.
    expect(looseImports(programs, () => true).runtime).toHaveLength(3);
  });
});
