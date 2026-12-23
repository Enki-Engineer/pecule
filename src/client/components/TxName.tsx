import { useState } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { nameTransaction, type Transaction, type TxNameState } from "../api.ts";
import { undoToast } from "../undo.ts";
import { natureOf } from "../../lib/nature.ts";
import { NAME_MAX, nameProblem, writtenName } from "../../lib/tx-name.ts";
import { t as tr } from "../../lib/i18n.ts";

/*
 * Nommer une opération à la main, depuis sa fiche : le crayon à côté du titre ouvre un champ à sa place. Le nom
 * donné devient le titre de l'opération sur tous les écrans, et aucune lecture de la banque ne le remplace ;
 * « Reprendre le nom d'origine » le défait. C'est le serveur qui écrit (`PUT /transactions/:id/name`, la même
 * écriture que l'assistant : src/server/tx-names.ts) et qui refuse — son message est montré tel quel.
 *
 * Ce n'est pas « Nommer ce prélèvement », plus bas dans la fiche : celui-là relie le prélèvement à un engagement du
 * budget, et nomme tous ceux de même forme. Le formulaire le dit là où les deux se croisent.
 */

/** Le crayon posé à côté du titre d'une opération. */
export function RenameButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={tr("Renommer")} aria-label={tr("Renommer")} className="press -my-0.5 shrink-0 rounded-md p-1 text-muted hover:text-accent focus-visible:text-accent">
      <Pencil size={14} />
    </button>
  );
}

/** `name` : ce que le serveur dit du nom de l'opération (nul tant qu'il n'a pas répondu). `onDone(changed)` : le champ se referme. */
export function TxNameForm({ tx, name, onDone }: { tx: Transaction; name: TxNameState | null; onDone: (changed: boolean) => void }) {
  const current = name?.merchant ?? tx.merchant ?? "";
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const problem = nameProblem(value);
  // Redire le nom qu'une source a donné le marque comme donné à la main ; redire celui qu'on a déjà donné ne change rien.
  const same = !!name?.byHand && writtenName(value) === current;
  const debit = Number(tx.amount) < 0 && natureOf(tx.label, Number(tx.amount)) === "prelevement";

  async function send(next: string | null) {
    setBusy(true);
    try {
      const r = await nameTransaction(tx.id, next);
      const lost = r.leaves?.[0];
      undoToast(
        next === null ? tr("Nom d'origine repris") : tr("Nommée « {nom} »", { nom: r.name?.merchant ?? writtenName(next) }),
        r.undoId,
        lost ? (lost.label ? tr("La ligne « {ligne} » du budget ne la retrouve plus sous ce nom.", { ligne: lost.label }) : tr("Une ligne du budget ne la retrouve plus sous ce nom.")) : undefined,
      );
      onDone(r.written > 0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Enregistrement impossible"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && !same && !busy) void send(value);
      }}
    >
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={NAME_MAX}
        aria-label={tr("Nom de l'opération")}
        placeholder={tr("Nom du marchand")}
        className="w-full rounded-lg bg-bg px-3 py-2.5 text-[16px] outline-none ring-1 ring-line focus:ring-accent md:text-[14px]"
      />
      <p className="mt-2 text-xs text-muted">
        {problem === "faux"
          ? tr("Ce n'est pas un nom : écris celui du marchand.")
          : name?.budget
            ? tr("Ce prélèvement porte le nom de son engagement du budget. Renommé ici, l'engagement ne le retrouvera plus : pour changer ce nom partout, renomme l'engagement dans le budget.")
            : debit && !name?.byHand
              ? tr("Ce nom ne vaut que pour cette opération. Pour un prélèvement qui revient, « {bouton} », plus bas, nomme aussi les suivants.", { bouton: tx.merchant ? tr("Renommer ce prélèvement") : tr("Nommer ce prélèvement") })
              : tr("Ce nom devient le titre de l'opération et reste, quoi que la banque écrive ensuite.")}
      </p>
      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
        <button type="submit" disabled={!!problem || same || busy} className="press rounded-xl bg-accent px-3.5 py-2 text-[13px] font-semibold text-white disabled:opacity-40">
          {busy ? tr("Enregistrement…") : tr("Enregistrer")}
        </button>
        <button type="button" disabled={busy} onClick={() => onDone(false)} className="press rounded-xl px-3 py-2 text-[13px] font-semibold text-muted">
          {tr("Annuler")}
        </button>
        {name?.byHand && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void send(null)}
            title={name.before ? tr("Nom d'origine : {nom}", { nom: name.before }) : undefined}
            className="press ml-auto rounded-xl px-3 py-2 text-[13px] font-semibold text-accent"
          >
            {tr("Reprendre le nom d'origine")}
          </button>
        )}
      </div>
    </form>
  );
}
