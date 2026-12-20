/**
 * Le texte d'une infobulle, tel qu'elle l'affiche. Une bulle est étroite, et une phrase qui explique y passe à la
 * ligne plusieurs fois : un guillemet ouvrant n'y reste pas seul au bout d'une ligne, ni un guillemet fermant, un
 * « ? », un « : » ou un « % » seul au début de la suivante. L'espace qui les tient à leur mot devient insécable — à
 * l'affichage seul : le texte passé à `t()`, lui, s'écrit avec des espaces ordinaires.
 */
export const tiedMarks = (text: string): string => text.replace(/« /g, "«\u00a0").replace(/ ([»?!:;%])/g, "\u00a0$1");
