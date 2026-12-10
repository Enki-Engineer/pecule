#!/usr/bin/env python3
"""Le service de notifications d'un bureau de Linux, joué pour un essai de l'appli (bureau/essais/fenetre.mjs).

Sous Linux, c'est le bureau qui affiche les notifications d'une appli : un service du bus de session, sous le nom
« org.freedesktop.Notifications » (spécification « Desktop Notifications » de freedesktop.org). Ce programme prend ce
nom, note ce que l'appli lui remet, et joue ce que l'essai lui demande — le clic d'une personne, un service qui sait
ou ne sait pas lire du balisage. Il ne montre rien à l'écran.

Il prend le nom du service sur le bus de la session : sur une machine à l'essai seul. Si un service le tient déjà —
celui du bureau de quelqu'un —, il ne le lui dispute pas et s'arrête (code 3).

    python3 -I notifications.py             le service ; une ligne de JSON par fait sur sa sortie, une par demande
                                            sur son entrée ; il s'arrête quand son entrée se ferme
    python3 -I notifications.py --intrus N  un autre programme de la session, qui n'est pas le service : il émet le
                                            signal du clic de la notification N — à chaque programme du bus, un à
                                            un, puis à tous —, puis un jeton d'activation seul pour ce numéro, que
                                            le clic suivant du vrai service ne doit pas porter, et s'arrête

Ce qu'il écrit : {"pret": true} une fois le nom pris ; {"notification": {…}} pour chaque notification reçue ;
{"fermee": N} quand l'appli en retire une ; {"perdu": true} s'il n'a pas le nom.
Ce qu'il lit : {"touche": N, "geste": "default", "jeton": "…", "a_tous": false} — le clic sur la notification N, dit
à l'appli qui l'a remise (comme KDE et dunst) ou à toute la session (comme GNOME), précédé de son jeton d'activation
s'il y en a un ; {"capacites": ["body", …]} — ce que le service annonce savoir faire, à partir de là.

Python et GIO seuls (python3-gi), sans rien d'autre.
"""

import json
import os
import sys

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

NOM = "org.freedesktop.Notifications"
OBJET = "/org/freedesktop/Notifications"
BUS = "org.freedesktop.DBus"
OBJET_DU_BUS = "/org/freedesktop/DBus"

DESCRIPTION = """
<node>
  <interface name="org.freedesktop.Notifications">
    <method name="GetCapabilities"><arg type="as" direction="out"/></method>
    <method name="GetServerInformation">
      <arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/>
    </method>
    <method name="Notify">
      <arg type="s" direction="in"/><arg type="u" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/>
      <arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="a{sv}" direction="in"/><arg type="i" direction="in"/>
      <arg type="u" direction="out"/>
    </method>
    <method name="CloseNotification"><arg type="u" direction="in"/></method>
    <signal name="NotificationClosed"><arg type="u"/><arg type="u"/></signal>
    <signal name="ActionInvoked"><arg type="u"/><arg type="s"/></signal>
    <signal name="ActivationToken"><arg type="u"/><arg type="s"/></signal>
  </interface>
</node>
"""


def dire(fait):
    """Une ligne de JSON sur la sortie, remise aussitôt : l'essai la lit au fil de l'eau."""
    sys.stdout.write(json.dumps(fait, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def intrus(numero):
    """Un programme de la session qui n'est pas le service, et émet pourtant le signal de son clic."""
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    noms = bus.call_sync(BUS, OBJET_DU_BUS, BUS, "ListNames", None, GLib.VariantType("(as)"), Gio.DBusCallFlags.NONE, 5000, None).unpack()[0]
    vises = [nom for nom in noms if nom.startswith(":") and nom != bus.get_unique_name()]
    for vise in vises + [None]:
        bus.emit_signal(vise, OBJET, NOM, "ActivationToken", GLib.Variant("(us)", (numero, "jeton-d-un-intrus")))
        bus.emit_signal(vise, OBJET, NOM, "ActionInvoked", GLib.Variant("(us)", (numero, "default")))
    # Un jeton laissé seul, pour le clic à venir : qui l'écouterait le donnerait au clic du vrai service.
    for vise in vises + [None]:
        bus.emit_signal(vise, OBJET, NOM, "ActivationToken", GLib.Variant("(us)", (numero, "jeton-d-un-intrus")))
    bus.flush_sync(None)
    dire({"intrus": len(vises)})


class Service:
    def __init__(self):
        self.boucle = GLib.MainLoop()
        self.bus = None
        self.capacites = ["actions", "body", "body-markup"]
        self.dernier = 0
        # Qui a remis chaque notification : c'est à lui que son clic est dit.
        self.de = {}
        self.reste = b""
        self.code = 0

    # ---- Ce que l'appli demande ----

    def appel(self, bus, expediteur, chemin, interface, methode, parametres, reponse):
        if methode == "GetCapabilities":
            reponse.return_value(GLib.Variant("(as)", (self.capacites,)))
        elif methode == "GetServerInformation":
            reponse.return_value(GLib.Variant("(ssss)", ("essai-de-pecule", "Pécule", "1", "1.2")))
        elif methode == "Notify":
            appli, remplace, icone, titre, texte, gestes, indices, duree = parametres.unpack()
            self.dernier += 1
            numero = remplace or self.dernier
            self.de[numero] = expediteur
            dire({"notification": {"numero": numero, "appli": appli, "remplace": remplace, "icone": icone, "titre": titre, "texte": texte, "gestes": gestes, "indices": indices, "duree": duree}})
            reponse.return_value(GLib.Variant("(u)", (numero,)))
        elif methode == "CloseNotification":
            (numero,) = parametres.unpack()
            dire({"fermee": numero})
            reponse.return_value(None)
            # « 3 » : fermée à la demande de l'appli.
            bus.emit_signal(self.de.get(numero), OBJET, NOM, "NotificationClosed", GLib.Variant("(uu)", (numero, 3)))
        else:
            reponse.return_dbus_error("org.freedesktop.DBus.Error.UnknownMethod", methode)

    # ---- Ce que l'essai demande ----

    def demande(self, dite):
        if "capacites" in dite:
            self.capacites = [str(capacite) for capacite in dite["capacites"]]
        if "touche" in dite:
            numero = int(dite["touche"])
            # À toute la session, ou à l'appli qui a remis la notification — à défaut d'en connaître une, à toutes.
            vers = None if dite.get("a_tous") else self.de.get(numero)
            if dite.get("jeton"):
                self.bus.emit_signal(vers, OBJET, NOM, "ActivationToken", GLib.Variant("(us)", (numero, str(dite["jeton"]))))
            self.bus.emit_signal(vers, OBJET, NOM, "ActionInvoked", GLib.Variant("(us)", (numero, str(dite.get("geste", "default")))))

    def entree(self, canal, condition):
        lu = os.read(0, 65536) if condition & GLib.IOCondition.IN else b""
        if not lu:
            # L'essai est parti, ou a fermé l'entrée : le service s'en va avec lui.
            self.boucle.quit()
            return False
        *lignes, self.reste = (self.reste + lu).split(b"\n")
        for ligne in lignes:
            if ligne.strip():
                self.demande(json.loads(ligne.decode("utf-8")))
        return True

    # ---- Le nom du service ----

    def relie(self, bus, nom):
        self.bus = bus
        # La façon d'inscrire un objet a changé de nom avec GLib 2.84, et l'ancienne y est dite périmée.
        inscrire = getattr(bus, "register_object_with_closures2", None) or bus.register_object
        inscrire(OBJET, Gio.DBusNodeInfo.new_for_xml(DESCRIPTION).interfaces[0], self.appel, None, None)

    def pris(self, bus, nom):
        dire({"pret": True})

    def perdu(self, bus, nom):
        # Un autre le tient — le service d'un vrai bureau —, ou la session n'a pas de bus.
        dire({"perdu": True})
        self.code = 3
        self.boucle.quit()

    def servir(self):
        tenu = Gio.bus_own_name(Gio.BusType.SESSION, NOM, Gio.BusNameOwnerFlags.DO_NOT_QUEUE, self.relie, self.pris, self.perdu)
        GLib.io_add_watch(GLib.IOChannel.unix_new(0), GLib.PRIORITY_DEFAULT, GLib.IOCondition.IN | GLib.IOCondition.HUP, self.entree)
        self.boucle.run()
        Gio.bus_unown_name(tenu)
        return self.code


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--intrus":
        intrus(int(sys.argv[2]))
    elif len(sys.argv) == 1:
        sys.exit(Service().servir())
    else:
        sys.stderr.write(__doc__)
        sys.exit(2)
