import type { ReactNode } from "react";
import { Link } from "react-router";
import { FolderUp, Sparkles, type LucideIcon } from "lucide-react";
import { useAiReady, useDemo, useMe } from "../api.ts";
import { t } from "../../lib/i18n.ts";

/*
 * L'écran qui n'a encore rien à montrer : ce qu'il montrera, et les deux façons de le remplir — à la main, ou par un
 * document que Pécule lit. La saisie à la main ne dépend de rien ; la lecture d'un document demande une IA, et
 * l'écran le dit au lieu de la proposer à vide.
 */

const primary = "press inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-[15px] font-semibold text-white md:rounded-md md:py-2 md:text-[13.5px] md:font-medium";
/** « Déposer un document » : la voie la plus rapide, au signe de la carte mise en avant (`.doc-feature`, src/styles/index.css). */
const featured = "doc-feature press inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold text-accent md:rounded-md md:py-2 md:text-[13.5px] md:font-medium";
const secondary = "press inline-flex items-center justify-center gap-2 rounded-xl bg-card px-4 py-3 text-[15px] font-medium text-accent ring-1 ring-line md:rounded-md md:py-2 md:text-[13.5px]";

/** Le geste proposé sur un écran vide : le premier en couleur, les autres (`quiet`) à côté de lui. */
export function EmptyAction({ icon: Icon, label, onClick, to, quiet }: { icon?: LucideIcon; label: string; onClick?: () => void; to?: string; quiet?: boolean }) {
  const body = (
    <>
      {Icon && <Icon size={17} />} {label}
    </>
  );
  return to ? (
    <Link to={to} className={quiet ? secondary : primary}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={quiet ? secondary : primary}>
      {body}
    </button>
  );
}

/**
 * `docs` : la phrase qui dit quel document déposer et ce que Pécule en tire. Elle n'est montrée, avec son bouton,
 * que si le foyer a une IA ; sinon l'écran dit qu'il en faut une, et où la brancher. `here` : l'écran est lui-même
 * l'endroit où l'on dépose (le coffre, les factures) — pas de bouton qui y mènerait.
 */
export function EmptyState({ icon: Icon, title, children, actions, docs, here, help }: { icon: LucideIcon; title: string; children: ReactNode; actions?: ReactNode; docs?: string; here?: boolean; help?: string }) {
  const ai = useAiReady(!!docs);
  const admin = useMe().data?.user?.admin === true;
  const demo = useDemo();
  return (
    <div className="card mx-auto max-w-xl px-5 py-8 text-center md:py-10" data-empty>
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Icon size={22} />
      </span>
      <h2 className="mt-4 text-[17px] font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted">{children}</p>
      {(actions || (docs && ai && !here)) && (
        <div className="mt-5 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {actions}
          {docs && ai && !here && (
            <Link to="/documents" className={featured} data-doc-feature>
              <FolderUp size={17} /> {t("Déposer un document")} <Sparkles size={14} aria-hidden />
            </Link>
          )}
        </div>
      )}
      {docs && ai === true && <p className="mx-auto mt-3 max-w-md text-[13px] leading-relaxed text-muted">{docs}</p>}
      {docs && ai === false && (
        <p className="mx-auto mt-4 max-w-md text-[13px] leading-relaxed text-muted" data-empty-ai>
          {here ? t("Avec une IA, Pécule lit ce que tu déposes ici ; ton foyer n'en a pas encore branché : tes fichiers sont rangés tels quels, et leur fiche se complète à la main.") : t("Pécule sait aussi lire tes documents et remplir cet écran pour toi, avec une IA : ton foyer n'en a pas encore branché.")}{" "}
          {admin && !demo ? (
            <Link to="/reglages/ia?c=ia" className="font-medium text-accent">
              {t("Brancher une IA")}
            </Link>
          ) : (
            <Link to="/manuel/brancher-ia" className="font-medium text-accent">
              {t("En savoir plus")}
            </Link>
          )}
        </p>
      )}
      {help && (
        <Link to={`/manuel/${help}`} className="mt-4 inline-block text-[13px] text-muted underline decoration-line underline-offset-4">
          {t("Comment marche cet écran ?")}
        </Link>
      )}
    </div>
  );
}
