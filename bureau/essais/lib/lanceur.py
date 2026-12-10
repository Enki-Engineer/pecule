#!/usr/bin/env python3
"""Le lanceur d'un bureau de Linux — un dock, une barre des tâches —, joué pour un essai de l'appli.

Sous Linux, la pastille de l'icône d'une appli est portée par le lanceur du bureau : Dash to Dock (le dock d'Ubuntu)
et la barre des tâches de Plasma prennent sur le bus de session le nom « com.canonical.Unity » et écoutent le signal
« com.canonical.Unity.LauncherEntry.Update » de tout programme. Ce programme fait de même : il prend ce nom, note ce
que l'appli lui dit, et dit quand elle quitte le bus — c'est là qu'un vrai lanceur oublie ce qu'elle a dit. Il ne
montre rien à l'écran.

Il prend un nom sur le bus de la session : sur une machine à l'essai seul. Si un lanceur le tient déjà — celui du
bureau de quelqu'un —, il ne le lui dispute pas et s'arrête (code 3).

    python3 -I lanceur.py     une ligne de JSON par fait sur sa sortie, une par demande sur son entrée ; il s'arrête
                              quand son entrée se ferme

Ce qu'il écrit : {"pret": true} une fois le nom pris ; {"update": {"de": ":1.42", "objet": "/…", "appli":
"application://pecule.desktop", "porte": {"count": 3, "count-visible": true}}} pour chaque signal reçu ;
{"parti": ":1.42"} quand un programme qui lui a parlé quitte le bus ; {"lache": true} et {"pret": true} quand il rend
et reprend le nom ; {"perdu": true} s'il n'a pas le nom.
Ce qu'il lit : {"lacher": true} — le lanceur s'en va : il rend le nom, et n'écoute plus ; {"prendre": true} — il
revient.

Python et GIO seuls (python3-gi), sans rien d'autre.
"""

import json
import os
import sys

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

NOM = "com.canonical.Unity"
INTERFACE = "com.canonical.Unity.LauncherEntry"
SIGNAL = "Update"
BUS = "org.freedesktop.DBus"


def dire(fait):
    """Une ligne de JSON sur la sortie, remise aussitôt : l'essai la lit au fil de l'eau."""
    sys.stdout.write(json.dumps(fait, ensure_ascii=False) + "\n")
    sys.stdout.flush()


class Lanceur:
    def __init__(self):
        self.boucle = GLib.MainLoop()
        self.bus = None
        self.tenu = None
        self.ecoute = None
        # Les programmes qui lui ont parlé : leur départ du bus est dit.
        self.connus = set()
        self.reste = b""
        self.code = 0

    # ---- Ce que l'appli dit ----

    def recu(self, bus, expediteur, objet, interface, signal, parametres):
        appli, porte = parametres.unpack()
        self.connus.add(expediteur)
        dire({"update": {"de": expediteur, "objet": objet, "appli": appli, "porte": porte}})

    def change(self, bus, expediteur, objet, interface, signal, parametres):
        nom, avant, apres = parametres.unpack()
        if nom in self.connus and avant and not apres:
            self.connus.discard(nom)
            dire({"parti": nom})

    # ---- Le nom du lanceur ----

    def relie(self, bus, nom):
        self.bus = bus
        if self.ecoute is None:
            # De tout programme, sous tout objet : comme les vrais lanceurs.
            self.ecoute = bus.signal_subscribe(None, INTERFACE, SIGNAL, None, None, Gio.DBusSignalFlags.NONE, self.recu)
            bus.signal_subscribe(BUS, BUS, "NameOwnerChanged", "/org/freedesktop/DBus", None, Gio.DBusSignalFlags.NONE, self.change)

    def pris(self, bus, nom):
        dire({"pret": True})

    def perdu(self, bus, nom):
        # Un autre le tient — le lanceur d'un vrai bureau —, ou la session n'a pas de bus.
        dire({"perdu": True})
        self.code = 3
        self.boucle.quit()

    def prendre(self):
        if self.tenu is None:
            self.tenu = Gio.bus_own_name(Gio.BusType.SESSION, NOM, Gio.BusNameOwnerFlags.DO_NOT_QUEUE, self.relie, self.pris, self.perdu)

    def lacher(self):
        if self.tenu is not None:
            Gio.bus_unown_name(self.tenu)
            self.tenu = None
            if self.ecoute is not None and self.bus is not None:
                self.bus.signal_unsubscribe(self.ecoute)
                self.ecoute = None
            dire({"lache": True})

    # ---- Ce que l'essai demande ----

    def entree(self, canal, condition):
        lu = os.read(0, 65536) if condition & GLib.IOCondition.IN else b""
        if not lu:
            # L'essai est parti, ou a fermé l'entrée : le lanceur s'en va avec lui.
            self.boucle.quit()
            return False
        *lignes, self.reste = (self.reste + lu).split(b"\n")
        for ligne in lignes:
            if ligne.strip():
                dite = json.loads(ligne.decode("utf-8"))
                if dite.get("lacher"):
                    self.lacher()
                if dite.get("prendre"):
                    self.prendre()
        return True

    def servir(self):
        self.prendre()
        GLib.io_add_watch(GLib.IOChannel.unix_new(0), GLib.PRIORITY_DEFAULT, GLib.IOCondition.IN | GLib.IOCondition.HUP, self.entree)
        self.boucle.run()
        if self.tenu is not None:
            Gio.bus_unown_name(self.tenu)
        return self.code


if __name__ == "__main__":
    if len(sys.argv) == 1:
        sys.exit(Lanceur().servir())
    sys.stderr.write(__doc__)
    sys.exit(2)
