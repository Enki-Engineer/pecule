#!/usr/bin/env python3
"""L'hôte d'icônes d'un bureau de Linux — là où un tableau de bord montre les applis restées ouvertes —, joué pour
un essai de l'appli.

Sous Linux, l'icône d'une appli restée ouverte, fenêtre fermée, n'est pas une fenêtre : c'est un objet que l'appli
publie sur le bus de session (« org.kde.StatusNotifierItem »). Elle s'annonce au veilleur du bureau, qui tient sur
le bus le nom « org.kde.StatusNotifierWatcher » et dit si un hôte — le programme qui montre les icônes — s'est
inscrit auprès de lui ; l'hôte lit alors l'icône, son titre, sa bulle et son menu (« com.canonical.dbusmenu »), et
lui dit qu'on a cliqué. Ce programme tient les deux rôles, le veilleur et l'hôte : il prend le nom, note l'icône
qui s'annonce, la lit comme un hôte la lit, et joue le clic et le choix d'un élément du menu. Il ne montre rien à
l'écran.

Il prend un nom sur le bus de la session : sur une machine à l'essai seul. Si un veilleur le tient déjà — celui du
bureau de quelqu'un —, il ne le lui dispute pas et s'arrête (code 3).

    python3 -I hote.py [--sans-hote]    une ligne de JSON par fait sur sa sortie, une par demande sur son entrée ;
                                        il s'arrête quand son entrée se ferme. « --sans-hote » : le veilleur est
                                        là, mais aucun hôte ne s'est inscrit auprès de lui

Ce qu'il écrit : {"pret": true} une fois le nom pris ; {"inscrite": {"de": ":1.42", "service": "…"}} pour chaque
icône qui s'annonce ; {"partie": "…"} quand celle-ci quitte le bus ; {"signal": {"de": ":1.42", "nom": "NewIcon"}}
pour chaque signal d'une icône ou de son menu ; {"lue": {…}} en réponse à « lire » — ce qu'un hôte lit de la
première icône : son identifiant, son titre, son état, sa bulle, son image (côtés, et le point pris là où l'appli
marque ce qui attend), son menu — ou {"lue": null} sans icône ; {"activee": true} et {"choisi": 12} une fois le
clic et le choix remis ; {"hote": false} quand l'hôte s'en va ; {"lache": true} et {"pret": true} quand il rend et
reprend le nom ; {"perdu": true} s'il n'a pas le nom ; {"refus": "…"} pour une demande que l'icône a refusée.
Ce qu'il lit : {"lire": true} ; {"activer": [x, y]} — un clic sur l'icône ; {"choisir": 12} — l'élément de ce
numéro, choisi dans son menu ; {"hote": false}, {"hote": true} — l'hôte s'en va, revient, le veilleur restant là ;
{"lacher": true} — le tableau de bord entier s'en va : il rend le nom ; {"prendre": true} — il revient.

Python et GIO seuls (python3-gi), sans rien d'autre.
"""

import json
import os
import sys

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

VEILLEUR = "org.kde.StatusNotifierWatcher"
OBJET = "/StatusNotifierWatcher"
ICONE = "org.kde.StatusNotifierItem"
OBJET_D_ICONE = "/StatusNotifierItem"
MENU = "com.canonical.dbusmenu"
PROPRIETES = "org.freedesktop.DBus.Properties"
BUS = "org.freedesktop.DBus"
# Ce qu'une icône met à répondre, au plus.
REPONSE = 5000

DESCRIPTION = """
<node>
  <interface name="org.kde.StatusNotifierWatcher">
    <method name="RegisterStatusNotifierItem"><arg name="service" type="s" direction="in"/></method>
    <method name="RegisterStatusNotifierHost"><arg name="service" type="s" direction="in"/></method>
    <property name="RegisteredStatusNotifierItems" type="as" access="read"/>
    <property name="IsStatusNotifierHostRegistered" type="b" access="read"/>
    <property name="ProtocolVersion" type="i" access="read"/>
    <signal name="StatusNotifierItemRegistered"><arg type="s"/></signal>
    <signal name="StatusNotifierItemUnregistered"><arg type="s"/></signal>
    <signal name="StatusNotifierHostRegistered"/>
    <signal name="StatusNotifierHostUnregistered"/>
  </interface>
</node>
"""


def dire(fait):
    """Une ligne de JSON sur la sortie, remise aussitôt : l'essai la lit au fil de l'eau."""
    sys.stdout.write(json.dumps(fait, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def image(pixmaps):
    """Ce qu'un hôte reçoit pour image : pour chacune, ses côtés, et deux de ses points — rouge, vert, bleu, opacité —,
    l'un en haut à gauche, l'autre là où l'appli pose son point quand quelque chose attend (aux sept dixièmes)."""
    lues = []
    for largeur, hauteur, octets in pixmaps:
        entiere = len(octets) == largeur * hauteur * 4

        def point(part):
            # Quatre octets par point, de haut en bas : opacité, rouge, vert, bleu.
            debut = (int(hauteur * part) * largeur + int(largeur * part)) * 4
            opacite, rouge, vert, bleu = octets[debut : debut + 4]
            return [rouge, vert, bleu, opacite]

        lues.append({"cotes": [largeur, hauteur], "entiere": entiere, "haut": point(0.1) if entiere else None, "point": point(0.7) if entiere else None})
    return lues


class Hote:
    def __init__(self, avec_hote):
        self.boucle = GLib.MainLoop()
        self.bus = None
        self.tenu = None
        self.objet = None
        self.ecoutes = []
        self.hote = avec_hote
        # Les icônes annoncées, dans l'ordre : le nom de qui la publie sur le bus, le chemin de son objet.
        self.icones = []
        self.reste = b""
        self.code = 0

    # ---- Le veilleur : ce que l'appli lui demande ----

    def appel(self, bus, expediteur, chemin, interface, methode, parametres, reponse):
        if methode == "RegisterStatusNotifierItem":
            (service,) = parametres.unpack()
            # Un nom du bus, ou le chemin d'un objet de qui appelle : les deux s'écrivent.
            nom, objet = (expediteur, service) if service.startswith("/") else (service, OBJET_D_ICONE)
            self.icones = [icone for icone in self.icones if icone["nom"] != nom] + [{"nom": nom, "objet": objet, "de": expediteur}]
            reponse.return_value(None)
            bus.emit_signal(None, OBJET, VEILLEUR, "StatusNotifierItemRegistered", GLib.Variant("(s)", (nom + objet,)))
            dire({"inscrite": {"de": expediteur, "service": service}})
        elif methode == "RegisterStatusNotifierHost":
            reponse.return_value(None)
        else:
            reponse.return_dbus_error("org.freedesktop.DBus.Error.UnknownMethod", methode)

    def propriete(self, bus, expediteur, chemin, interface, nom):
        if nom == "IsStatusNotifierHostRegistered":
            return GLib.Variant("b", self.hote)
        if nom == "RegisteredStatusNotifierItems":
            return GLib.Variant("as", [icone["nom"] + icone["objet"] for icone in self.icones])
        if nom == "ProtocolVersion":
            return GLib.Variant("i", 0)
        return None

    # ---- Ce que l'icône dit d'elle-même ----

    def signal(self, bus, expediteur, objet, interface, signal, parametres):
        if any(expediteur == icone["de"] for icone in self.icones):
            dire({"signal": {"de": expediteur, "nom": signal}})

    def change(self, bus, expediteur, objet, interface, signal, parametres):
        nom, avant, apres = parametres.unpack()
        parties = [icone for icone in self.icones if avant and not apres and nom in (icone["nom"], icone["de"])]
        for icone in parties:
            self.icones.remove(icone)
            bus.emit_signal(None, OBJET, VEILLEUR, "StatusNotifierItemUnregistered", GLib.Variant("(s)", (icone["nom"] + icone["objet"],)))
            dire({"partie": icone["nom"]})

    def demander(self, icone, objet, interface, methode, parametres, rendu):
        return self.bus.call_sync(icone["nom"], objet, interface, methode, parametres, GLib.VariantType(rendu) if rendu else None, Gio.DBusCallFlags.NONE, REPONSE, None)

    def lire(self):
        """Ce qu'un hôte lit de la première icône annoncée : ses propriétés, puis son menu."""
        if not self.icones:
            return None
        icone = self.icones[0]
        tenu = self.demander(icone, icone["objet"], PROPRIETES, "GetAll", GLib.Variant("(s)", (ICONE,)), "(a{sv})").unpack()[0]
        nom_d_image, images_de_bulle, titre_de_bulle, texte_de_bulle = tenu.get("ToolTip", ("", [], "", ""))
        lue = {
            "service": icone["nom"],
            "id": tenu.get("Id"),
            "titre": tenu.get("Title"),
            "etat": tenu.get("Status"),
            "categorie": tenu.get("Category"),
            "menu_au_clic": tenu.get("ItemIsMenu"),
            "nom_d_image": tenu.get("IconName"),
            "images": image(tenu.get("IconPixmap", [])),
            "bulle": {"titre": titre_de_bulle, "texte": texte_de_bulle},
            "menu": None,
        }
        if tenu.get("Menu"):
            # Tout le menu, d'un coup : sa racine, ses éléments, leurs propriétés.
            _, (_, _, elements) = self.demander(icone, tenu["Menu"], MENU, "GetLayout", GLib.Variant("(iias)", (0, -1, [])), "(u(ia{sv}av))").unpack()
            lue["menu"] = [
                {"numero": numero, "titre": porte.get("label", ""), "actif": porte.get("enabled", True), "filet": porte.get("type") == "separator", "visible": porte.get("visible", True)}
                for numero, porte, _ in elements
            ]
        return lue

    # ---- Le nom du veilleur ----

    def relie(self, bus, nom):
        self.bus = bus
        inscrire = getattr(bus, "register_object_with_closures2", None) or bus.register_object
        self.objet = inscrire(OBJET, Gio.DBusNodeInfo.new_for_xml(DESCRIPTION).interfaces[0], self.appel, self.propriete, None)
        self.ecoutes = [
            bus.signal_subscribe(None, ICONE, None, None, None, Gio.DBusSignalFlags.NONE, self.signal),
            bus.signal_subscribe(None, MENU, None, None, None, Gio.DBusSignalFlags.NONE, self.signal),
            bus.signal_subscribe(BUS, BUS, "NameOwnerChanged", "/org/freedesktop/DBus", None, Gio.DBusSignalFlags.NONE, self.change),
        ]

    def pris(self, bus, nom):
        dire({"pret": True})

    def perdu(self, bus, nom):
        # Un autre le tient — le veilleur d'un vrai bureau —, ou la session n'a pas de bus.
        dire({"perdu": True})
        self.code = 3
        self.boucle.quit()

    def prendre(self):
        if self.tenu is None:
            self.tenu = Gio.bus_own_name(Gio.BusType.SESSION, VEILLEUR, Gio.BusNameOwnerFlags.DO_NOT_QUEUE, self.relie, self.pris, self.perdu)

    def lacher(self):
        if self.tenu is None:
            return
        Gio.bus_unown_name(self.tenu)
        self.tenu = None
        if self.bus is not None:
            for ecoute in self.ecoutes:
                self.bus.signal_unsubscribe(ecoute)
            if self.objet is not None:
                self.bus.unregister_object(self.objet)
        self.ecoutes, self.objet, self.icones = [], None, []
        dire({"lache": True})

    # ---- Ce que l'essai demande ----

    def demande(self, dite):
        if dite.get("lacher"):
            self.lacher()
        if dite.get("prendre"):
            self.prendre()
        if isinstance(dite.get("hote"), bool) and self.bus is not None:
            self.hote = dite["hote"]
            self.bus.emit_signal(None, OBJET, VEILLEUR, "StatusNotifierHostRegistered" if self.hote else "StatusNotifierHostUnregistered", None)
            dire({"hote": self.hote})
        try:
            if dite.get("lire"):
                dire({"lue": self.lire()})
            if "activer" in dite and self.icones:
                x, y = dite["activer"]
                self.demander(self.icones[0], self.icones[0]["objet"], ICONE, "Activate", GLib.Variant("(ii)", (int(x), int(y))), None)
                dire({"activee": True})
            if "choisir" in dite and self.icones:
                icone = self.icones[0]
                menu = self.demander(icone, icone["objet"], PROPRIETES, "Get", GLib.Variant("(ss)", (ICONE, "Menu")), "(v)").unpack()[0]
                self.demander(icone, menu, MENU, "Event", GLib.Variant("(isvu)", (int(dite["choisir"]), "clicked", GLib.Variant("i", 0), 0)), None)
                dire({"choisi": int(dite["choisir"])})
        except GLib.Error as erreur:
            dire({"refus": erreur.message})

    def entree(self, canal, condition):
        lu = os.read(0, 65536) if condition & GLib.IOCondition.IN else b""
        if not lu:
            # L'essai est parti, ou a fermé l'entrée : l'hôte s'en va avec lui.
            self.boucle.quit()
            return False
        *lignes, self.reste = (self.reste + lu).split(b"\n")
        for ligne in lignes:
            if ligne.strip():
                self.demande(json.loads(ligne.decode("utf-8")))
        return True

    def servir(self):
        self.prendre()
        GLib.io_add_watch(GLib.IOChannel.unix_new(0), GLib.PRIORITY_DEFAULT, GLib.IOCondition.IN | GLib.IOCondition.HUP, self.entree)
        self.boucle.run()
        if self.tenu is not None:
            Gio.bus_unown_name(self.tenu)
        return self.code


if __name__ == "__main__":
    if sys.argv[1:] in ([], ["--sans-hote"]):
        sys.exit(Hote(sys.argv[1:] == []).servir())
    sys.stderr.write(__doc__)
    sys.exit(2)
