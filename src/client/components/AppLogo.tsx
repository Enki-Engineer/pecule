import { logoSrc, tabIconSrc } from "../../lib/logo.ts";
import { useLogoId } from "../theme.ts";
import { cn } from "../cn.ts";

/**
 * Logo de Pécule : le coffre du moment (thème de l'année, sinon le fond choisi). L'image est carrée : donner
 * l'arrondi par `className`.
 *
 * `small` : la marque de la coquille (menu, barre du haut, maquettes de la présentation). Sous 40 points, le coffre
 * ouvert et son trésor se brouillent : on y montre le coffre fermé de l'onglet du navigateur, dessiné pour être lu
 * en petit, sur le même fond. Il porte son arrondi, son filet et son ombre (`.app-mark`) : ne donner que la taille.
 */
export function AppLogo({ className, small }: { className?: string; small?: boolean }) {
  const id = useLogoId();
  return <img src={small ? tabIconSrc(id) : logoSrc(id)} alt="" className={small ? cn("app-mark", className) : className} />;
}
