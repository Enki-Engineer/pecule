// Fabrique `bureau/src-tauri/textes.json` : les mots de la coque de l'appli de bureau, dans chaque langue de Pécule,
// tirés des dictionnaires de l'appli (`src/lib/desktop-texts.ts`) — et `bureau/src-tauri/ecrans.json`, les écrans de
// son menu « Aller ». À relancer quand un de ces textes ou le menu de l'appli change :
//
//   pnpm exec tsx scripts/bureau-textes.ts
import { writeFileSync } from "node:fs";
import { registerDict } from "../src/lib/i18n.ts";
import { shellScreensFile, shellTextsFile } from "../src/lib/desktop-texts.ts";
import { de } from "../src/i18n/de.ts";
import { en } from "../src/i18n/en.ts";
import { es } from "../src/i18n/es.ts";
import { it } from "../src/i18n/it.ts";

registerDict("en", en);
registerDict("de", de);
registerDict("it", it);
registerDict("es", es);
for (const [name, content] of [
  ["textes.json", shellTextsFile()],
  ["ecrans.json", shellScreensFile()],
] as const) {
  const file = new URL(`../bureau/src-tauri/${name}`, import.meta.url);
  writeFileSync(file, content);
  console.log(`✓ ${file.pathname}`);
}
