/**
 * La place d'un écran n'est pas celle de la fenêtre : le menu de l'appli (228 points, 60 replié) et le panneau de
 * l'assistant (400 points) la réduisent. Une fenêtre de 1280 points dont le panneau est ouvert laisse à la page
 * 578 points, moins qu'une fenêtre de 1024 (722) ; une fenêtre de 800 points en laisse 498. Ce qu'un écran range
 * autrement selon la place se décide donc sur la largeur de la page (`usePageRoom`, src/client/shell.ts : la coquille
 * la mesure), ou sur celle de son conteneur (requête de conteneur) — pas sur la largeur de la fenêtre.
 */

/** Largeur d'un contenu posé à côté d'un menu en dessous de laquelle il se lirait moins bien que sur un téléphone. */
export const CONTENT_MIN = 392;

/** Espace entre le menu d'un écran et son contenu (`gap-8`). */
export const SIDE_GAP = 32;

/**
 * Largeur de page que demande la mise en page large d'un écran (`useRoomy`) : ce que laisse, menu ouvert, une
 * fenêtre de 1024 points — 722 points, moins la marge d'une barre de défilement plus épaisse.
 */
export const WIDE_PAGE = 700;

/**
 * Largeurs de page à partir desquelles un écran passe sur plusieurs colonnes : les variantes `page-lg:`, `page-xl:`
 * et `page-2xl:` de la feuille de style (src/styles/index.css), qui s'écrivent à la place de `lg:`, `xl:` et `2xl:`.
 * Ce que la page garde, menu ouvert, dans une fenêtre de 1024, 1280 et 1536 points (722, 978 et 1234), moins la même
 * marge : là où la fenêtre suffisait, rien ne change. La première est celle de la mise en page large (`WIDE_PAGE`).
 */
export const PAGE_STEPS = { lg: WIDE_PAGE, xl: 960, "2xl": 1200 } as const;

/**
 * Les paliers qu'atteint une page de `width` points, comme la coquille les écrit sur elle (`data-page`) et comme la
 * feuille de style les lit : « lg xl » pour 978 points, rien sous 700. Mesurés, pas demandés au navigateur par une
 * requête de conteneur — Safari déplace les seuils de celle-ci quand la page est zoomée.
 */
export const pageSteps = (width: number): string =>
  (Object.keys(PAGE_STEPS) as (keyof typeof PAGE_STEPS)[]).filter((step) => width >= PAGE_STEPS[step]).join(" ");

/**
 * Là où la barre de défilement de la page est réservée (src/styles/index.css, qui écrit la même requête ; un essai
 * compare) : à partir de 768 points, et sur un ordinateur quelle que soit la largeur de sa fenêtre. WebKit ne compte
 * pas cette barre dans la largeur que voit une requête média : posée d'après la seule largeur, elle ôtait à la
 * fenêtre les dix points qui la faisaient poser — dans une fenêtre de 768 à 777 points, l'écran passait sans fin du
 * téléphone à l'ordinateur, ou se figeait entre les deux. Un ordinateur se reconnaît ici à sa souris et à l'absence
 * d'écran tactile (par prudence : un téléphone dont le stylet se dirait « souris » garde la règle d'avant), qui ne
 * doivent rien à la barre. Rien de ce qui pose ou retire la barre de la page ne dépend donc de la largeur seule —
 * une fiche n'y bloque pas le défilement (`Sheet`).
 */
export const PAGE_BAR_MEDIA = "(min-width: 768px), (hover: hover) and (pointer: fine) and (not (any-pointer: coarse))";

/**
 * Colonnes d'une rangée de chiffres clés (`StatGrid`, components/blocks.tsx) dans `width` points : ses tuiles vont de
 * front — quatre, ou cinq — tant que chacune garde 160 points, de quoi écrire son chiffre et son libellé
 * (4 × 160 + 3 × 16 = 688 ; 5 × 160 + 4 × 12 = 848) ; cinq passent par trois (3 × 160 + 2 × 12 = 504) ; sinon elles
 * vont par deux. La largeur est mesurée (`WidthRule`), pas demandée à une requête de conteneur : le plancher est un
 * texte, qui ne change ni avec le zoom du navigateur ni avec la densité.
 */
export const statCols = (most: 4 | 5, width: number): 2 | 3 | 4 | 5 => (most === 4 ? (width >= 688 ? 4 : 2) : width >= 848 ? 5 : width >= 504 ? 3 : 2);

/**
 * Palier d'une tuile de chiffre (`Stat`, les chiffres clés du tableau de bord), d'après sa largeur utile — celle de
 * son libellé : à 140 points son chiffre prend le corps du milieu (1), à 150 son libellé passe à 15 points (2), à
 * 180 son chiffre prend son grand corps (3). Mesuré (`useFit`), comme la rangée : ces seuils comptent un texte.
 */
export const tileRoom = (width: number): 0 | 1 | 2 | 3 => (width >= 180 ? 3 : width >= 150 ? 2 : width >= 140 ? 1 : 0);

/** Largeur de page à partir de laquelle un écran pose son menu (`menu` points de large) à côté de son contenu. */
export const sideMenuRoom = (menu: number): number => menu + SIDE_GAP + CONTENT_MIN;

/**
 * Corps d'un chiffre pour qu'il tienne dans sa tuile : `size` s'il y tient déjà (`need` ≤ `room`), sinon réduit à
 * proportion, au dixième de point inférieur, jamais sous `min` — en deçà, le chiffre ne se lit plus : mieux vaut
 * qu'il dépasse un peu. Rien à réduire tant que la tuile n'a pas de largeur (écran masqué).
 */
export function fitSize(size: number, need: number, room: number, min = 13): number {
  if (room <= 0 || need <= room) return size;
  return Math.max(min, Math.floor(((size * room) / need) * 10) / 10);
}
