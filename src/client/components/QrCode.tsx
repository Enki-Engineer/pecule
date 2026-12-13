import { useMemo } from "react";
import { qrCode, qrPath } from "../../lib/qr.ts";

/** La marge blanche autour d'un QR code, en modules : celle que la norme demande pour qu'un appareil le repère. */
const QUIET = 4;

/**
 * Un QR code dessiné par la page (`src/lib/qr.ts`) : rien n'est demandé à un service, le texte ne quitte pas l'écran.
 * Noir sur blanc sous tous les thèmes, en sombre aussi — ce n'est pas une couleur de l'appli : c'est ce qu'un
 * appareil photo lit, et plus d'un ne lit pas un code clair sur fond foncé. `label` le dit à qui ne le voit pas.
 * Rien si le texte ne tient dans aucun QR code.
 */
export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const drawn = useMemo(() => {
    const qr = qrCode(text);
    return qr ? { side: qr.size + 2 * QUIET, path: qrPath(qr, QUIET) } : null;
  }, [text]);
  if (!drawn) return null;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${drawn.side} ${drawn.side}`} shapeRendering="crispEdges" className={className}>
      <rect width={drawn.side} height={drawn.side} fill="white" />
      <path d={drawn.path} fill="black" />
    </svg>
  );
}
