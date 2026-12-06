import { pinEntity, type AssistantEntity } from "./assistantContext.ts";
import { t } from "../lib/i18n.ts";

/*
 * Ouvrir l'assistant depuis n'importe quel écran, sans charger son code : de simples événements,
 * écoutés par la coquille (Layout) et par la conversation (AssistantChat).
 */

/**
 * Largeur à partir de laquelle l'assistant s'ouvre en panneau, à côté de l'écran ; en dessous, il prend tout l'écran.
 * Une fenêtre de 1280 points — celle de l'appli pour Mac à son ouverture sur un écran étroit — doit l'avoir ; or Safari et l'appli pour
 * Mac (WebKit) retirent de la largeur d'une requête média la barre de défilement de la page, dix points, que Chrome
 * et Firefox y laissent : le seuil est donc 1270 points, soit 79,375 rem. La coquille écrit le même dans ses classes
 * (`min-[79.375rem]:`, components/Layout.tsx).
 */
export const PANEL_MEDIA = "(min-width: 79.375rem)";

/**
 * Ouvre l'assistant avec une question pré-remplie (palette ⌘K, boutons « Demander à l'assistant »). `about` joint
 * l'élément dont on parle (une opération…) : la conversation l'affiche en pastille et l'envoie avec le message, pour que
 * « cette opération » désigne la bonne, même une fois sa fiche fermée. Sans question, le champ reste libre.
 */
export const askAssistant = (question: string, about?: AssistantEntity) => {
  if (about) pinEntity(about);
  window.dispatchEvent(new CustomEvent("pecule-ask", { detail: question }));
};

/** Ouvre l'assistant sur une conversation existante (ex. résumé de la semaine). */
export const openThread = (id: string) => {
  localStorage.setItem("pecule.assistant.thread", id);
  window.dispatchEvent(new CustomEvent("pecule-thread", { detail: id }));
};

/** L'évènement d'une conversation neuve demandée hors de l'assistant (`newThread`) : la conversation ouverte l'écoute. */
export const NEW_THREAD_EVENT = "pecule-thread-new";

/**
 * Ouvre l'assistant sur une conversation neuve, d'où qu'on soit (« Nouvelle conversation » du menu de l'appli de
 * bureau). Ouvert, c'est lui qui retient la demande : il repart de son accueil — sauf pendant qu'une réponse
 * s'écrit, comme par son propre bouton. Fermé, personne ne la retient : il s'ouvrira sans conversation à reprendre.
 */
export const newThread = () => {
  if (window.dispatchEvent(new Event(NEW_THREAD_EVENT, { cancelable: true }))) localStorage.removeItem("pecule.assistant.thread");
  askAssistant("");
};

/**
 * La demande du premier bilan, telle que la préparent la carte « Faire le point avec l'assistant », la fin de la
 * présentation de bienvenue et l'accueil de l'assistant : une seule phrase, que le membre voit avant de l'envoyer.
 */
export const reviewQuestion = () => t("Fais le point sur mes comptes pour bien démarrer : ce que tu vois, ce qui revient chaque mois, et ce que tu me proposes de régler en premier.");
