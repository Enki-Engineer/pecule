import { describe, expect, it } from "vitest";
import { elfFound, elfLoaded, elfNeeds, glibcAbove, isLinuxBase, leavesWith, looseNeeds, systemNeeds } from "./elf-file.ts";
import type { ElfNeeds } from "./elf-file.ts";

/**
 * Un programme de Linux réduit à ce que `elfNeeds` lit : son en-tête, deux segments — ce qui est chargé en mémoire
 * (dans le fichier à 0x200, en mémoire à 0x10200) et la table de ce qu'il demande —, la table des noms (0x600) et
 * celle des versions exigées (0xA00). `old` : les dossiers de recherche sous leur ancien nom (« RPATH »).
 */
function program({ needed = [] as string[], runpath = "", rpath = "", soname = "", versions = {} as Record<string, string[]>, machine = 62, linked = true } = {}): Uint8Array {
  const file = new Uint8Array(0x1000);
  const view = new DataView(file.buffer);
  const wide = (offset: number, value: number): void => view.setBigUint64(offset, BigInt(value), true);
  const memory = 0x10000;
  const [dynamic, names, wanted] = [0x200, 0x600, 0xa00];
  view.setUint32(0, 0x7f454c46, false);
  file[4] = 2;
  file[5] = 1;
  view.setUint16(18, machine, true);
  wide(32, 64);
  view.setUint16(54, 56, true);
  view.setUint16(56, linked ? 2 : 1, true);
  // Le segment chargé, puis celui de la table.
  view.setUint32(64, 1, true);
  wide(64 + 8, 0x200);
  wide(64 + 16, memory + 0x200);
  wide(64 + 32, 0xe00);
  view.setUint32(120, 2, true);
  wide(120 + 8, dynamic);
  wide(120 + 16, memory + dynamic);
  wide(120 + 32, 0x400);
  let size = 1;
  const name = (text: string): number => {
    const place = size;
    for (let i = 0; i < text.length; i++) file[names + size++] = text.charCodeAt(i);
    size++;
    return place;
  };
  const entries: [number, number][] = needed.map((lib) => [1, name(lib)]);
  if (soname) entries.push([14, name(soname)]);
  if (rpath) entries.push([15, name(rpath)]);
  if (runpath) entries.push([29, name(runpath)]);
  const libraries = Object.entries(versions);
  let at = wanted;
  libraries.forEach(([lib, list], i) => {
    view.setUint16(at, 1, true);
    view.setUint16(at + 2, list.length, true);
    view.setUint32(at + 4, name(lib), true);
    view.setUint32(at + 8, 16, true);
    view.setUint32(at + 12, i === libraries.length - 1 ? 0 : 16 + 16 * list.length, true);
    list.forEach((version, j) => {
      view.setUint32(at + 16 + 16 * j + 8, name(version), true);
      view.setUint32(at + 16 + 16 * j + 12, j === list.length - 1 ? 0 : 16, true);
    });
    at += 16 + 16 * list.length;
  });
  if (libraries.length) entries.push([0x6ffffffe, memory + wanted], [0x6fffffff, libraries.length]);
  entries.push([5, memory + names], [10, size]);
  entries.forEach(([tag, value], i) => {
    wide(dynamic + 16 * i, tag);
    wide(dynamic + 16 * i + 8, value);
  });
  return file;
}

const needs = (given: Partial<ElfNeeds>): ElfNeeds => ({ machine: "x86_64", needed: [], runpath: [], soname: null, versions: {}, ...given });

describe("ce qu'un programme de Linux demande", () => {
  it("lit les bibliothèques qu'il charge, dans l'ordre du fichier, et ses dossiers de recherche", () => {
    const read = elfNeeds(program({ needed: ["libaio.so.1", "libssl.so.3", "libc.so.6"], runpath: "$ORIGIN/../lib/private:$ORIGIN" }));
    expect(read).toEqual({ machine: "x86_64", needed: ["libaio.so.1", "libssl.so.3", "libc.so.6"], runpath: ["$ORIGIN/../lib/private", "$ORIGIN"], soname: null, versions: {} });
  });

  it("lit le nom d'une bibliothèque et le processeur pour lequel elle est faite", () => {
    expect(elfNeeds(program({ soname: "libnuma.so.1", needed: ["libc.so.6"], machine: 183 }))).toMatchObject({ machine: "aarch64", soname: "libnuma.so.1", needed: ["libc.so.6"] });
    expect(elfNeeds(program({ machine: 243 }))?.machine).toBe("243");
  });

  it("prend les dossiers de recherche sous leur ancien nom, sauf si le nouveau est là", () => {
    expect(elfNeeds(program({ rpath: "/opt/ancien" }))?.runpath).toEqual(["/opt/ancien"]);
    expect(elfNeeds(program({ rpath: "/opt/ancien", runpath: "$ORIGIN" }))?.runpath).toEqual(["$ORIGIN"]);
  });

  it("lit les versions qu'il exige de chaque bibliothèque", () => {
    const read = elfNeeds(program({ needed: ["libc.so.6", "libaio.so.1"], versions: { "libc.so.6": ["GLIBC_2.28", "GLIBC_2.2.5", "GLIBC_2.17"], "libaio.so.1": ["LIBAIO_0.4"] } }));
    expect(read?.versions).toEqual({ "libc.so.6": ["GLIBC_2.28", "GLIBC_2.2.5", "GLIBC_2.17"], "libaio.so.1": ["LIBAIO_0.4"] });
  });

  it("ne demande rien pour un programme lié d'un bloc", () => {
    expect(elfNeeds(program({ needed: ["libc.so.6"], linked: false }))).toEqual({ machine: "x86_64", needed: [], runpath: [], soname: null, versions: {} });
  });

  it("ne prend pas pour un programme ce qui n'en est pas un, et ne lit jamais hors du fichier", () => {
    expect(elfNeeds(new Uint8Array(0))).toBeNull();
    expect(elfNeeds(new TextEncoder().encode("MySQL Community Server, GPL version 2. ".repeat(4)))).toBeNull();
    const whole = program({ needed: ["libc.so.6", "libm.so.6"], runpath: "$ORIGIN", versions: { "libc.so.6": ["GLIBC_2.28"] } });
    // 32 bits, ou octets de poids fort en tête : l'appli n'en embarque pas.
    for (const [place, value] of [[4, 1], [5, 2]] as const) {
      const other = whole.slice();
      other[place] = value;
      expect(elfNeeds(other)).toBeNull();
    }
    // Coupé n'importe où, il se lit sans erreur — et jamais comme s'il demandait autre chose.
    for (let size = 0; size < whole.byteLength; size += 37) {
      const cut = elfNeeds(whole.subarray(0, size));
      if (cut) for (const lib of cut.needed) expect(["libc.so.6", "libm.so.6", ""]).toContain(lib);
    }
    // Une vue posée au milieu d'un tampon plus grand se lit comme le fichier seul.
    const wider = new Uint8Array(whole.byteLength + 64);
    wider.set(whole, 32);
    expect(elfNeeds(wider.subarray(32, 32 + whole.byteLength))).toEqual(elfNeeds(whole));
  });
});

describe("ce que Linux fournit de lui-même", () => {
  it("reconnaît la bibliothèque C, ses morceaux, son chargeur et les bibliothèques de GCC", () => {
    for (const lib of ["libc.so.6", "libm.so.6", "libdl.so.2", "libpthread.so.0", "librt.so.1", "libresolv.so.2", "libutil.so.1", "libstdc++.so.6", "libgcc_s.so.1", "ld-linux-x86-64.so.2", "ld-linux-aarch64.so.1"]) expect(isLinuxBase(lib), lib).toBe(true);
  });

  it("n'y compte ni ce que MySQL attend en plus, ni ce qu'un bureau a souvent", () => {
    for (const lib of ["libaio.so.1", "libaio.so.1t64", "libnuma.so.1", "libssl.so.3", "libcrypto.so.3", "libz.so.1", "libatomic.so.1", "libstdc++.so.5", "libcurl.so.4", "libc.so.6.bak"]) expect(isLinuxBase(lib), lib).toBe(false);
  });
});

describe("ce que des programmes embarqués ensemble attendent d'ailleurs", () => {
  const mysql = {
    "bin/mysqld": needs({ needed: ["libssl.so.3", "libprotobuf-lite.so.24.4.0", "libaio.so.1", "libnuma.so.1", "libstdc++.so.6", "libc.so.6"], runpath: ["$ORIGIN/../lib/private"], versions: { "libc.so.6": ["GLIBC_2.28", "GLIBC_2.4"] } }),
    "lib/private/libssl.so.3": needs({ soname: "libssl.so.3", needed: ["libcrypto.so.3", "libc.so.6"], runpath: ["$ORIGIN"] }),
    "lib/private/libcrypto.so.3": needs({ soname: "libcrypto.so.3", needed: ["libc.so.6"], runpath: ["$ORIGIN"] }),
    "lib/private/libprotobuf-lite.so.24.4.0": needs({ needed: ["libabsl_base.so", "libc.so.6"], runpath: ["$ORIGIN"] }),
    "lib/private/libabsl_base.so": needs({ needed: ["libc.so.6"], runpath: ["$ORIGIN"] }),
    // Une bibliothèque que le serveur ne charge pas : celle d'un greffon que l'appli ne porte pas.
    "lib/private/libfido2.so.1": needs({ needed: ["libcrypto.so.3", "libudev.so.1"], runpath: ["$ORIGIN"] }),
  };

  it("trouve une bibliothèque dans le dossier de recherche de qui la demande, « $ORIGIN » valant son dossier", () => {
    expect(elfFound(mysql, "bin/mysqld", "libssl.so.3")).toBe("lib/private/libssl.so.3");
    expect(elfFound(mysql, "lib/private/libssl.so.3", "libcrypto.so.3")).toBe("lib/private/libcrypto.so.3");
    expect(elfFound(mysql, "bin/mysqld", "libaio.so.1")).toBeNull();
    expect(elfFound(mysql, "bin/mysqld", "libc.so.6")).toBeNull();
    expect(elfFound({ ...mysql, "bin/outil": needs({ runpath: ["${ORIGIN}/../lib/private/./"] }) }, "bin/outil", "libssl.so.3")).toBe("lib/private/libssl.so.3");
  });

  it("ne trouve rien par un dossier de la machine qui a fabriqué, ni pour qui n'a pas de dossier de recherche", () => {
    const programs = { ...mysql, "bin/a": needs({ runpath: ["/lib/private", "/usr/lib"] }), "bin/b": needs({}), "lib/private/c.so": needs({}) };
    expect(elfFound(programs, "bin/a", "libssl.so.3")).toBeNull();
    expect(elfFound(programs, "bin/b", "libssl.so.3")).toBeNull();
    // Le dossier d'une bibliothèque n'est pas cherché de lui-même : il faut qu'elle le demande.
    expect(elfFound(programs, "lib/private/c.so", "libssl.so.3")).toBeNull();
  });

  it("dit ce que le serveur charge de proche en proche, et rien de plus", () => {
    expect(elfLoaded(mysql, "bin/mysqld").sort()).toEqual(["bin/mysqld", "lib/private/libabsl_base.so", "lib/private/libcrypto.so.3", "lib/private/libprotobuf-lite.so.24.4.0", "lib/private/libssl.so.3"]);
    expect(elfLoaded(mysql, "bin/absent")).toEqual([]);
    // Deux bibliothèques qui se demandent l'une l'autre ne font pas tourner en rond.
    const loop = { "a.so": needs({ needed: ["b.so"], runpath: ["$ORIGIN"] }), "b.so": needs({ needed: ["a.so"], runpath: ["$ORIGIN"] }) };
    expect(elfLoaded(loop, "a.so").sort()).toEqual(["a.so", "b.so"]);
  });

  it("dit ce qui manque : ce que ni l'appli ni le socle de Linux ne fournissent, et qui le demande", () => {
    const loaded = Object.fromEntries(elfLoaded(mysql, "bin/mysqld").map((file) => [file, mysql[file as keyof typeof mysql]]));
    expect(looseNeeds(loaded).missing).toEqual([{ by: "bin/mysqld", lib: "libaio.so.1" }, { by: "bin/mysqld", lib: "libnuma.so.1" }]);
    // Les deux bibliothèques jointes, sous le nom que le serveur leur donne : plus rien ne manque.
    const joined = { ...loaded, "lib/private/libaio.so.1": needs({ soname: "libaio.so.1", needed: ["libc.so.6"], versions: { "libc.so.6": ["GLIBC_2.4"] } }), "lib/private/libnuma.so.1": needs({ soname: "libnuma.so.1", needed: ["libc.so.6", "ld-linux-x86-64.so.2"], versions: { "libc.so.6": ["GLIBC_2.33", "GLIBC_2.2.5"] } }) };
    expect(looseNeeds(joined)).toEqual({ missing: [], glibc: "2.33", by: "lib/private/libnuma.so.1", machines: ["x86_64"] });
    // Posées ailleurs que là où le serveur cherche, elles manquent toujours.
    expect(looseNeeds({ ...loaded, "lib/libaio.so.1": needs({}), "lib/libnuma.so.1": needs({}) }).missing).toHaveLength(2);
  });

  it("dit la version de la bibliothèque C la plus récente exigée, comparée en nombres", () => {
    const programs = { a: needs({ versions: { "libc.so.6": ["GLIBC_2.9", "GLIBC_2.28", "GLIBC_2.2.5"], "libm.so.6": ["GLIBC_2.27"], "libstdc++.so.6": ["GLIBCXX_3.4.30"], "libgcc_s.so.1": ["GCC_4.2.0"] } }), b: needs({ versions: { "libc.so.6": ["GLIBC_2.17"] } }) };
    expect(looseNeeds(programs)).toMatchObject({ glibc: "2.28", by: "a" });
    expect(looseNeeds({ b: needs({}) })).toMatchObject({ glibc: null, by: null });
    expect([glibcAbove("2.36", "2.35"), glibcAbove("2.35", "2.35"), glibcAbove("2.9", "2.28"), glibcAbove("2.28", "2.9"), glibcAbove("2.2.5", "2.2"), glibcAbove("3.0", "2.99")]).toEqual([true, false, false, true, true, true]);
  });

  it("dit les processeurs pour lesquels ils sont faits : un seul, sinon l'un ne tournera pas", () => {
    expect(looseNeeds({ a: needs({}), b: needs({ machine: "aarch64" }) }).machines).toEqual(["aarch64", "x86_64"]);
  });
});

describe("ce que les programmes d'une AppImage attendent du système", () => {
  const dirs = ["usr/lib", "usr/lib/x86_64-linux-gnu"];
  const inside = {
    "usr/bin/pecule": needs({ needed: ["libgtk-3.so.0", "libc.so.6", "libgcc_s.so.1", "libEGL.so.1"], runpath: ["$ORIGIN/../lib"] }),
    "usr/lib/libgtk-3.so.0": needs({ needed: ["libepoxy.so.0", "libX11.so.6", "libm.so.6"], runpath: ["$ORIGIN"] }),
    "usr/lib/libepoxy.so.0": needs({ needed: ["libc.so.6"] }),
    "usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/WebKitWebProcess": needs({ needed: ["libgtk-3.so.0", "libwebkit2gtk-4.1.so.0", "libX11.so.6"] }),
    "usr/lib/libwebkit2gtk-4.1.so.0": needs({ needed: ["libgbm.so.1"] }),
  };

  it("dit ce qu'aucun dossier de l'AppImage ne porte, et qui le demande — le socle de Linux mis à part", () => {
    expect(systemNeeds(inside, dirs)).toEqual([
      { lib: "libEGL.so.1", by: ["usr/bin/pecule"] },
      { lib: "libgbm.so.1", by: ["usr/lib/libwebkit2gtk-4.1.so.0"] },
      { lib: "libX11.so.6", by: ["usr/lib/libgtk-3.so.0", "usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/WebKitWebProcess"] },
    ]);
  });

  it("trouve une bibliothèque par les dossiers que le lanceur donne au chargeur, même pour qui n'a aucun dossier de recherche", () => {
    // Le programme de WebKit n'a pas de dossier de recherche à lui : c'est le lanceur qui lui fait trouver GTK.
    expect(systemNeeds(inside, dirs).some((need) => need.lib === "libgtk-3.so.0")).toBe(false);
    expect(systemNeeds(inside, []).find((need) => need.lib === "libgtk-3.so.0")?.by).toEqual(["usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/WebKitWebProcess"]);
  });

  it("ne tient pas pour portée une bibliothèque rangée hors des dossiers donnés au chargeur", () => {
    const aside = { ...inside, "usr/lib/pecule/mysql/lib/private/libgbm.so.1": needs({}) };
    expect(systemNeeds(aside, dirs).map((need) => need.lib)).toContain("libgbm.so.1");
    expect(systemNeeds({ ...inside, "usr/lib/x86_64-linux-gnu/libgbm.so.1": needs({}) }, dirs).map((need) => need.lib)).not.toContain("libgbm.so.1");
  });
});

describe("ce qui part d'une AppImage avec une bibliothèque qu'on en retire", () => {
  const dirs = ["usr/lib", "usr/lib/x86_64-linux-gnu"];
  // La bibliothèque des indicateurs, telle que l'outil la range : elle demande les siennes, et GTK avec tout le monde.
  const inside = {
    "usr/bin/pecule": needs({ needed: ["libgtk-3.so.0", "libc.so.6"], runpath: ["$ORIGIN/../lib"] }),
    "usr/lib/libgtk-3.so.0": needs({ needed: ["libglib-2.0.so.0", "libm.so.6"] }),
    "usr/lib/libglib-2.0.so.0": needs({ needed: ["libc.so.6"] }),
    "usr/lib/libindicateurs.so.1": needs({ needed: ["libindicateur.so.7", "libmenu-gtk.so.4", "libmenu.so.4", "libgtk-3.so.0", "libc.so.6"] }),
    "usr/lib/libindicateur.so.7": needs({ needed: ["libcommandes.so.0", "libgtk-3.so.0"] }),
    "usr/lib/libcommandes.so.0": needs({ needed: ["libgtk-3.so.0", "libglib-2.0.so.0"] }),
    "usr/lib/libmenu-gtk.so.4": needs({ needed: ["libmenu.so.4", "libgtk-3.so.0"] }),
    "usr/lib/libmenu.so.4": needs({ needed: ["libglib-2.0.so.0"] }),
  };
  const root = ["usr/lib/libindicateurs.so.1"];

  it("retire la bibliothèque et, de proche en proche, ce qu'elle seule demandait", () => {
    expect(leavesWith(inside, root, dirs)).toEqual(["usr/lib/libcommandes.so.0", "usr/lib/libindicateur.so.7", "usr/lib/libindicateurs.so.1", "usr/lib/libmenu-gtk.so.4", "usr/lib/libmenu.so.4"]);
  });

  it("laisse ce qu'un programme qui reste demande aussi, et tout ce que cela demande", () => {
    expect(leavesWith(inside, root, dirs)).not.toContain("usr/lib/libgtk-3.so.0");
    expect(leavesWith(inside, root, dirs)).not.toContain("usr/lib/libglib-2.0.so.0");
    // Un greffon qui reste et demande la bibliothèque des menus : elle reste, celle qui ne servait qu'aux indicateurs part.
    const shared = { ...inside, "usr/lib/gtk-3.0/modules/libgreffon.so": needs({ needed: ["libmenu.so.4"] }) };
    expect(leavesWith(shared, root, dirs)).toEqual(["usr/lib/libcommandes.so.0", "usr/lib/libindicateur.so.7", "usr/lib/libindicateurs.so.1", "usr/lib/libmenu-gtk.so.4"]);
  });

  it("ne retire pas une bibliothèque nommée qu'un programme qui reste demande encore", () => {
    const asked = { ...inside, "usr/bin/pecule": needs({ needed: ["libgtk-3.so.0", "libindicateurs.so.1"], runpath: ["$ORIGIN/../lib"] }) };
    expect(leavesWith(asked, root, dirs)).toEqual([]);
  });

  it("retire d'un bloc deux bibliothèques qui se demandent l'une l'autre", () => {
    const ring = { ...inside, "usr/lib/libmenu.so.4": needs({ needed: ["libmenu-gtk.so.4", "libglib-2.0.so.0"] }) };
    expect(leavesWith(ring, root, dirs)).toContain("usr/lib/libmenu.so.4");
    expect(leavesWith(ring, root, dirs)).toContain("usr/lib/libmenu-gtk.so.4");
  });

  it("trouve ce qui est demandé par le dossier de recherche du programme comme par ceux du lanceur", () => {
    const aside = {
      "usr/bin/pecule": needs({ needed: ["libc.so.6"] }),
      "usr/lib/libindicateurs.so.1": needs({ needed: ["libprive.so.1", "libautre.so.2"], runpath: ["$ORIGIN/prive"] }),
      "usr/lib/prive/libprive.so.1": needs({}),
      "usr/lib/x86_64-linux-gnu/libautre.so.2": needs({}),
      // Rangée hors de tout dossier de recherche : personne ne la trouve là, elle n'est à personne.
      "usr/lib/pecule/libautre.so.2": needs({}),
    };
    expect(leavesWith(aside, root, dirs)).toEqual(["usr/lib/libindicateurs.so.1", "usr/lib/prive/libprive.so.1", "usr/lib/x86_64-linux-gnu/libautre.so.2"]);
  });

  it("ne retire rien quand la bibliothèque nommée n'y est pas", () => {
    expect(leavesWith(inside, ["usr/lib/libabsente.so.1"], dirs)).toEqual([]);
    expect(leavesWith(inside, [], dirs)).toEqual([]);
  });
});
