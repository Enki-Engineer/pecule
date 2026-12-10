#!/usr/bin/env python3
"""Une entrée du bureau, lue comme un bureau de Linux la lit — par GIO —, pour un essai de l'appli.

Ce qu'un dock, une barre des tâches ou un menu des applications montre d'une appli vient de son entrée
(« pecule.desktop ») : sa commande, et ses gestes (« Actions ») — ce qu'un clic droit sur son icône propose. Ce
programme lit une entrée par GIO, dit ce qu'il y trouve, et lance un geste comme le bureau le lancerait.

    python3 -I entree.py <entrée>                  ce que GIO en lit : une ligne de JSON
    python3 -I entree.py <entrée> --lancer <id>    … puis le geste de cet identifiant, lancé par GIO

Ce qu'il écrit : {"lue": true, "commande": "…", "gestes": [{"id": "recherche", "nom": "Rechercher…"}, …]} — le nom
d'un geste est celui de la langue de la session (« LANGUAGE ») ; {"lue": false} si GIO refuse l'entrée ; puis
{"lance": "recherche"} une fois le geste remis au bureau. Un geste lancé l'est pour de bon : dans un compte à l'essai.

Python et GIO seuls (python3-gi), sans rien d'autre.
"""

import json
import os
import sys

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

# Selon la version de GLib, l'entrée du bureau est à Gio ou à GioUnix — où ses méthodes sont parfois des fonctions.
Entree = getattr(Gio, "DesktopAppInfo", None)
if Entree is None:
    gi.require_version("GioUnix", "2.0")
    from gi.repository import GioUnix  # noqa: E402

    Entree = GioUnix.DesktopAppInfo


def appel(objet, nom, *arguments):
    try:
        return getattr(objet, nom)(*arguments)
    except TypeError:
        return getattr(Entree, nom)(objet, *arguments)


# Ce que ce programme dit part par une copie de sa sortie, que rien n'hérite ; la sortie elle-même, et celle des
# erreurs, ne mènent plus nulle part avant qu'un geste soit lancé (`a_l_ecart`) : le programme que GIO lance en hérite,
# et l'essai, qui lit jusqu'au bout ce que celui-ci écrit, attendrait sinon la fin de celui-là.
SORTIE = os.fdopen(os.dup(1), "w", encoding="utf-8")


def dire(fait):
    SORTIE.write(json.dumps(fait, ensure_ascii=False) + "\n")
    SORTIE.flush()


def a_l_ecart():
    rien = os.open(os.devnull, os.O_WRONLY)
    for sortie in (1, 2):
        os.dup2(rien, sortie)
    os.close(rien)


def lire(fichier):
    try:
        return Entree.new_from_filename(fichier)
    except Exception:  # GIO refuse l'entrée : selon sa version, par une erreur ou par rien.
        return None


if __name__ == "__main__":
    if len(sys.argv) not in (2, 4) or (len(sys.argv) == 4 and sys.argv[2] != "--lancer"):
        sys.stderr.write(__doc__)
        sys.exit(2)
    lue = lire(sys.argv[1])
    if lue is None:
        dire({"lue": False})
        sys.exit(1)
    gestes = list(appel(lue, "list_actions"))
    dire({"lue": True, "commande": appel(lue, "get_commandline"), "gestes": [{"id": geste, "nom": appel(lue, "get_action_name", geste)} for geste in gestes]})
    if len(sys.argv) == 4:
        geste = sys.argv[3]
        if geste not in gestes:
            dire({"lance": None})
            sys.exit(1)
        a_l_ecart()
        appel(lue, "launch_action", geste, None)
        # GIO lance hors de ce fil : la boucle lui laisse le temps de remettre le programme au système.
        boucle = GLib.MainLoop()
        GLib.timeout_add(1500, boucle.quit)
        boucle.run()
        dire({"lance": geste})
