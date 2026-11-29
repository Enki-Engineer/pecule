import { useRef, useState, type ReactNode } from "react";

/*
 * Ligne à gestes (téléphone) : balayer vers la gauche révèle des actions posées à droite, sous la ligne ; un balayage
 * sur plus de la moitié de l'écran lance la première (`onFull`) ; un appui long ouvre le menu de la ligne
 * (`onLongPress`). Toucher une ligne ouverte la referme. Les opérations et l'historique des conversations s'en servent :
 * le geste est le même partout.
 */
export function SwipeReveal({
  width,
  actions,
  onFull,
  onLongPress,
  onOpenChange,
  blocked,
  children,
}: {
  /** Largeur des actions révélées, en points. */
  width: number;
  /** Les actions, posées à droite sous la ligne ; `close` referme la ligne. */
  actions: (close: () => void) => ReactNode;
  /** Balayage complet. Rend `false` s'il n'y a rien à lancer : la ligne reste alors ouverte sur ses actions. */
  onFull?: () => boolean | void;
  onLongPress?: () => void;
  /** La ligne s'ouvre ou se referme (de quoi préparer ce que ses actions vont montrer). */
  onOpenChange?: (open: boolean) => void;
  /** Un menu est ouvert par-dessus : un toucher ne va pas à la ligne. */
  blocked?: boolean;
  children: ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const [open, setOpenState] = useState(false);
  const start = useRef<{ x: number; y: number; base: number; horizontal: boolean | null } | null>(null);
  const press = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const moved = useRef(false);
  // Un appui long vient d'ouvrir le menu : le toucher qui se relève ne doit pas aussi ouvrir la ligne.
  const held = useRef(false);

  const setOpen = (next: boolean) => {
    if (next !== open) onOpenChange?.(next);
    setOpenState(next);
  };
  const close = () => {
    setOpen(false);
    setDx(0);
  };

  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-y-0 right-0 flex" style={{ width: Math.max(width, -dx) }}>
        {actions(close)}
      </div>
      <div
        className="relative bg-card"
        style={{ transform: `translateX(${dx}px)`, transition: start.current ? "none" : "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)" }}
        onTouchStart={(e) => {
          moved.current = false;
          held.current = false;
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, base: open ? -width : 0, horizontal: null };
          clearTimeout(press.current);
          if (onLongPress)
            press.current = setTimeout(() => {
              if (!moved.current) {
                start.current = null;
                held.current = true;
                onLongPress();
              }
            }, 480);
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const x = e.touches[0].clientX - s.x;
          const y = e.touches[0].clientY - s.y;
          if (Math.abs(x) > 6 || Math.abs(y) > 6) {
            moved.current = true;
            clearTimeout(press.current);
          }
          if (s.horizontal === null && (Math.abs(x) > 8 || Math.abs(y) > 8)) s.horizontal = Math.abs(x) > Math.abs(y);
          if (!s.horizontal) return;
          const next = Math.min(0, s.base + x);
          if (next < -40 && !open) setOpen(true);
          setDx(next);
        }}
        onTouchEnd={() => {
          clearTimeout(press.current);
          const s = start.current;
          start.current = null;
          if (!s || !s.horizontal) return setDx(open ? -width : 0);
          if (dx < -window.innerWidth * 0.6 && onFull && onFull() !== false) return close();
          if (dx < -width / 2) {
            setOpen(true);
            setDx(-width);
          } else close();
        }}
        onTouchCancel={() => {
          clearTimeout(press.current);
          start.current = null;
          setDx(open ? -width : 0);
        }}
        onClickCapture={(e) => {
          // Un balayage ou un appui long n'ouvre pas ce que porte la ligne ; une ligne ouverte se referme d'abord.
          if (moved.current || held.current || open || blocked) {
            e.stopPropagation();
            e.preventDefault();
            if (open && !moved.current) close();
          }
        }}
        onContextMenu={(e) => {
          if (onLongPress) e.preventDefault();
        }}
      >
        {children}
      </div>
    </div>
  );
}
