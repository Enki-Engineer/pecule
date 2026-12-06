import { useEffect, useRef } from "react";
import { FolderUp } from "lucide-react";
import { droppedFiles, type Picked } from "../importer.ts";
import { setDropHover, useDropHover, useHasDropZone } from "../deposit.ts";
import { DROP_HOVER_MS, dropGoesTo } from "../../lib/deposit.ts";
import { t } from "../../lib/i18n.ts";

/**
 * Un fichier glissé sur la fenêtre, où que l'on soit, va au Coffre (`onFiles`). Ce qu'une zone de l'écran prend
 * elle-même — une pièce jointe pour l'assistant, une clé pour le guide de la banque — lui reste : elle a retenu
 * l'évènement avant qu'il arrive à la fenêtre. Sans cela, le navigateur ouvrirait le fichier à la place de Pécule.
 * Tant que le fichier est au-dessus de la fenêtre, l'écran dit où il ira — sauf le Coffre, dont la zone s'allume.
 */
export function DropAnywhere({ onFiles }: { onFiles: (picked: Picked[]) => void }) {
  const over = useDropHover();
  const zone = useHasDropZone();
  const run = useRef(onFiles);
  run.current = onFiles;
  useEffect(() => {
    let left: ReturnType<typeof setTimeout> | undefined;
    const hover = (e: DragEvent) => {
      const to = dropGoesTo(e.dataTransfer?.types, e.defaultPrevented);
      if (!to) return;
      if (to === "coffre") {
        // Sans cela, le navigateur refuse le dépôt.
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      }
      setDropHover(to === "coffre");
      // Le survol est redit sans cesse tant que le fichier est là : son silence dit qu'il est sorti de la fenêtre.
      clearTimeout(left);
      left = setTimeout(() => setDropHover(false), DROP_HOVER_MS);
    };
    const drop = (e: DragEvent) => {
      const to = dropGoesTo(e.dataTransfer?.types, e.defaultPrevented);
      clearTimeout(left);
      setDropHover(false);
      if (to !== "coffre" || !e.dataTransfer) return;
      e.preventDefault();
      void droppedFiles(e.dataTransfer).then((picked) => run.current(picked));
    };
    window.addEventListener("dragover", hover);
    window.addEventListener("drop", drop);
    return () => {
      clearTimeout(left);
      setDropHover(false);
      window.removeEventListener("dragover", hover);
      window.removeEventListener("drop", drop);
    };
  }, []);
  if (!over || zone) return null;
  return (
    <div className="drop-anywhere pointer-events-none fixed inset-0 z-[70] grid place-items-center bg-bg/75 p-6 backdrop-blur-sm" role="status">
      <div className="flex max-w-md items-center gap-4 rounded-2xl border-2 border-dashed border-accent bg-card px-6 py-5 shadow-lg">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent text-white">
          <FolderUp size={22} />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">{t("Dépose : Pécule s'occupe du reste")}</p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{t("Tes fichiers vont au Coffre. Rien n'est écrit sans ta validation.")}</p>
        </div>
      </div>
    </div>
  );
}
