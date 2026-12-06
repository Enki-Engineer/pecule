import "../styles/index.css";
import "../styles/neon.css";
import "../styles/carnet.css";
import "../styles/impression.css";
import { initLang } from "./i18n.ts";
import { followPrinting } from "./print.ts";
import { watchErrors } from "./report.ts";

// Avant tout le reste : ce que rien n'attrape (erreur de script, promesse sans suite) remonte au serveur du foyer,
// comme un écran tombé — y compris une panne au chargement de l'appli elle-même.
watchErrors();
// L'écran sur papier : l'allure se prend au moment d'imprimer, quel que soit l'écran.
followPrinting();

// La langue et son dictionnaire d'abord, l'appli ensuite : un texte écrit au chargement d'un module
// (menus, libellés d'état, titres d'écran) est ainsi déjà dans la bonne langue. En français, rien à attendre.
void initLang().then(() => import("./app.tsx"));
