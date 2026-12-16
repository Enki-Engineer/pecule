import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../cn.ts";
import { t } from "../../lib/i18n.ts";
import { splitQuestion } from "../../lib/question.ts";

/*
 * La question qu'un écran pose avant un geste qui coupe, retire ou efface : une feuille de Pécule, dans ses mots et
 * son allure, à la place de la fenêtre du navigateur (`confirm`). `ask(texte)` rend une promesse : vrai si la
 * personne confirme. Le texte est celui de la question ; sa première phrase (jusqu'au « ? ») en fait le titre, la
 * suite dit ce que le geste change. `action` nomme le bouton qui confirme ; `danger` : un geste qui ne se défait pas ;
 * `cancel` nomme le bouton qui renonce, quand « Annuler » se confondrait avec le geste lui-même (annuler un import).
 */

type Options = { action?: string; cancel?: string; danger?: boolean };
type Question = Options & { text: string; resolve: (ok: boolean) => void };

let post: ((q: Question) => void) | null = null;

export function ask(text: string, options: Options = {}): Promise<boolean> {
  return new Promise((resolve) => {
    // Hors de la coquille (aucun hôte monté), la question du navigateur reste le filet.
    if (!post) return resolve(window.confirm(text));
    post({ text, ...options, resolve });
  });
}

/** À monter une fois, à la racine de l'appli : c'est lui qui affiche les questions de `ask`. */
export function AskHost() {
  const [queue, setQueue] = useState<Question[]>([]);
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const back = useRef<Element | null>(null);
  const q = queue[0];

  useEffect(() => {
    post = (question) => setQueue((list) => [...list, question]);
    return () => {
      post = null;
    };
  }, []);

  useEffect(() => {
    if (!q) return;
    back.current = document.activeElement;
    // Un geste qui ne se défait pas : le clavier tombe d'abord sur « Annuler ».
    (q.danger ? cancel.current : confirm.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        answer(false);
      }
      // Le clavier reste dans la feuille tant qu'elle est ouverte.
      if (e.key === "Tab") {
        e.preventDefault();
        (document.activeElement === cancel.current ? confirm.current : cancel.current)?.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [q]);

  function answer(ok: boolean) {
    if (!q) return;
    q.resolve(ok);
    setQueue((list) => list.slice(1));
    if (back.current instanceof HTMLElement) back.current.focus();
  }

  if (!q) return null;
  const { title, body } = splitQuestion(q.text);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/35 md:items-center" data-ask onClick={() => answer(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-titre`}
        aria-describedby={body ? `${id}-suite` : undefined}
        // Une question longue, dans une petite fenêtre : son texte défile dans la feuille, ses boutons restent en vue,
        // et son titre ne sort jamais par le haut de l'écran.
        className="safe-bottom flex max-h-full w-full flex-col rounded-t-[20px] bg-bg p-5 shadow-[0_-8px_30px_rgb(0_0_0/0.16)] md:max-w-[460px] md:rounded-2xl md:shadow-[0_24px_60px_-20px_rgb(0_0_0/0.4)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          <h2 id={`${id}-titre`} className="text-[17px] font-semibold leading-snug">
            {title}
          </h2>
          {body && (
            <p id={`${id}-suite`} className="mt-2 whitespace-pre-line text-[14px] leading-relaxed text-muted">
              {body}
            </p>
          )}
        </div>
        <div className="mt-5 flex shrink-0 flex-col-reverse gap-2 md:flex-row md:justify-end">
          <button ref={cancel} type="button" onClick={() => answer(false)} className={BUTTON.second}>
            {q.cancel ?? t("Annuler")}
          </button>
          <button ref={confirm} type="button" data-ask-confirm onClick={() => answer(true)} className={q.danger ? BUTTON.danger : BUTTON.main}>
            {q.action ?? t("Confirmer")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Les trois boutons des réglages : le geste principal, le second, et ce qui coupe ou supprime. */
export const BUTTON = {
  main: "press inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50",
  second: "press inline-flex items-center justify-center gap-2 rounded-xl bg-card px-4 py-2.5 text-sm font-semibold text-ink ring-1 ring-line disabled:opacity-50",
  danger: "press inline-flex items-center justify-center gap-2 rounded-xl bg-card px-4 py-2.5 text-sm font-semibold text-neg ring-1 ring-line disabled:opacity-50",
};

/** Bouton d'une ligne (corbeille, crayon) : une cible de 36 points au moins, quelle que soit la taille du pictogramme. */
export const ICON_BUTTON = cn("press grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-bg hover:text-ink");
