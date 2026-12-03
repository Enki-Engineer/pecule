import { WIDE_PAGE } from "../lib/page-room.ts";
import { usePageRoom } from "./shell.ts";
import { useMedia } from "./useMedia.ts";

/**
 * La mise en page large d'un écran — son composant `…Desktop`, à plusieurs colonnes — : une fenêtre d'au moins
 * 1024 points dont la page a gardé sa place. Le panneau de l'assistant ouvert dans une fenêtre de 1280 points ne
 * laisse à la page que 578 points : l'écran reprend alors sa mise en page étroite, faite pour cette largeur, au
 * lieu de serrer ses colonnes jusqu'à ce que les montants sortent de leurs cartes.
 */
export function useRoomy(): boolean {
  const wide = useMedia("(min-width: 1024px)");
  return usePageRoom(WIDE_PAGE, true) && wide;
}
