import { t } from "../lib/i18n.ts";
import { appleKeys, keysFor } from "../lib/shortcut.ts";

/**
 * Un raccourci, que l'appli écrit dans les signes du Mac (« ⌘K », « ⌘⇧J »), dit pour le clavier de la personne :
 * tel quel sur un appareil d'Apple, par le nom de ses touches ailleurs — « Ctrl+K », « Ctrl+Maj+J », dans sa langue
 * (`src/lib/shortcut.ts`). Tout raccourci affiché passe par ici ; à appeler pendant l'affichage, pas au chargement
 * d'un module.
 */
export const keys = (mac: string): string => keysFor(mac, appleKeys(navigator.userAgent), { ctrl: t("Ctrl##touche"), shift: t("Maj##touche"), alt: "Alt" });
