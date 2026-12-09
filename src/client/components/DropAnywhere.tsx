import { useEffect, useRef } from "react";
import { FolderUp } from "lucide-react";
import { droppedFiles, type Picked } from "../importer.ts";
import { claimDrop, setDropHover, shellHoldsFiles, useDropHover, useDropLastResort, useHasDropZone } from "../deposit.ts";
import { DROP_HOVER_MS, dropGoesTo } from "../../lib/deposit.ts";
import { t } from "../../lib/i18n.ts";

/**
 * Un fichier glissé sur la fenêtre, où que l'on soit, va au Coffre (`onFiles`). Ce qu'une zone de l'écran prend
 * elle-même — une pièce jointe pour l'assistant, une clé pour le guide de la banque — lui reste : elle a retenu
 * l'évènement avant qu'il arrive à la fenêtre. Sans cela, le navigateur ouvrirait le fichier à la place de Pécule.
 * Tant que le fichier est au-dessus de la fenêtre, l'écran dit où il ira — sauf le Coffre, dont la zone s'allume.
 * Dans l'appli pour Linux, où la page ne voit pas les fichiers d'un glisser, c'est la fenêtre qui les tient
 * (`shellHoldsFiles`) : l'écran dit de même où ils iront, et réclame ceux qu'elle rendra (`claimDrop`).
 */
export function DropAnywhere({ onFiles }: { onFiles: (picked: Picked[]) => void }) {
  const over = useDropHover();
  const zone = useHasDropZone();
  const run = useRef(onFiles);
  run.current = onFiles;
  // Des fichiers que la fenêtre tient, lâchés sans que personne les ait réclamés : au Coffre aussi.
  useDropLastResort(onFiles);
  useEffect(() => {
    let left: ReturnType<typeof setTimeout> | undefined;
    const hover = (e: DragEvent) => {
      const held = shellHoldsFiles();
      const to = dropGoesTo(e.dataTransfer?.types, e.defaultPrevented, held);
      if (!to) return;
      if (to === "coffre") {
        // Sans cela, le navigateur refuse le dépôt.
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        if (held) claimDrop((picked) => run.current(picked));
      }
      setDropHover(to === "coffre");
      // Le survol est redit sans cesse tant que le fichier est là : son silence dit qu'il est sorti de la fenêtre.
      // Quand la fenêtre tient les fichiers, c'est elle qui dit la fin du glisser : là, le survol ne se redit
      // que si la souris bouge.
      clearTimeout(left);
      if (!held) left = setTimeout(() => setDropHover(false), DROP_HOVER_MS);
    };
    const drop = (e: DragEvent) => {
      const held = shellHoldsFiles();
      const to = dropGoesTo(e.dataTransfer?.types, e.defaultPrevented, held);
      clearTimeout(left);
      setDropHover(false);
      if (to !== "coffre" || !e.dataTransfer) return;
      e.preventDefault();
      // Ceux que la fenêtre tient, c'est elle qui les rend : ils ne se lisent pas ici.
      if (held) return;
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
