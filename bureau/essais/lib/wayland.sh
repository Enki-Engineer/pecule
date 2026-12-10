#!/bin/sh
# Joue une commande sous Wayland, sans écran : un compositeur sur une sortie virtuelle, avec un bus de session à lui
# et aucun serveur X11 — ni DISPLAY ni Xwayland : ce que GTK prend alors est Wayland.
#   sh bureau/essais/lib/wayland.sh node bureau/essais/fenetre.mjs --appli … --dialogue-reel --micro
#   COMPOSITEUR=kwin CLAVIER=fr sh bureau/essais/lib/wayland.sh node bureau/essais/fenetre.mjs … --clavier-francais
# Sur une machine à l'essai seul. D'origine, le compositeur de GNOME (mutter). La sortie est plus grande que la
# fenêtre de Pécule (1 440 points de large) : sur une sortie à sa taille, mutter l'agrandit d'office, et ni sa taille
# ni le plein écran ne s'y mesurent (SORTIE=1920x1200, d'origine). Un compositeur en mosaïque (sway) ne convient pas
# non plus : il impose sa taille à la fenêtre. Rien n'y vient d'une main : ce qu'un bureau ne fait que sur le geste
# d'une personne — honorer un jeton d'activation — ne s'y mesure pas.
# COMPOSITEUR=kwin : celui de KDE, sur sa sortie virtuelle. C'est lui qui donne à la fenêtre un autre clavier que
# l'américain (CLAVIER : une disposition de xkb, « fr ») : sous Wayland, c'est le compositeur qui dit son clavier à
# l'appli, et mutter sans écran garde l'américain quoi qu'on lui dise ; weston sans écran n'a pas de clavier du
# tout (relevé le 10/12/2026). La disposition n'est donnée qu'au compositeur, jamais à la commande : GDK, à qui elle
# serait dite aussi, la prendrait sans attendre celle du bureau, et l'essai ne dirait plus rien de ce que le bureau
# annonce.
if [ -z "$XDG_RUNTIME_DIR" ] || [ ! -d "$XDG_RUNTIME_DIR" ]; then
  XDG_RUNTIME_DIR="$(mktemp -d)" && chmod 700 "$XDG_RUNTIME_DIR" || exit 2
  export XDG_RUNTIME_DIR
fi
unset DISPLAY
export XDG_SESSION_TYPE=wayland
case "${COMPOSITEUR:-mutter}" in
  mutter)
    [ -z "$CLAVIER" ] || { echo "mutter sans écran ne prend pas d'autre clavier que l'américain : COMPOSITEUR=kwin" >&2; exit 2; }
    export XDG_CURRENT_DESKTOP=GNOME ;;
  kwin) export XDG_CURRENT_DESKTOP=KDE ;;
  *) echo "compositeur inconnu : $COMPOSITEUR (mutter, kwin)" >&2; exit 2 ;;
esac
exec dbus-run-session -- sh -c '
  journal="${TMPDIR:-/tmp}/compositeur-essai.log"
  sortie="${SORTIE:-1920x1200}"
  if [ "${COMPOSITEUR:-mutter}" = kwin ]; then
    # « Q » : le rendu sans carte graphique. Le clavier : celui que xkb tient d origine, dit par son environnement.
    KWIN_COMPOSE=Q KWIN_XKB_DEFAULT_KEYMAP=1 XKB_DEFAULT_LAYOUT="${CLAVIER:-us}" kwin_wayland --virtual --width "${sortie%x*}" --height "${sortie#*x}" --socket wayland-essai --no-lockscreen >"$journal" 2>&1 &
  else
    mutter --headless --wayland --no-x11 --wayland-display=wayland-essai --virtual-monitor "$sortie" >"$journal" 2>&1 &
  fi
  compositeur=$!
  n=0; while [ ! -S "$XDG_RUNTIME_DIR/wayland-essai" ] && [ $n -lt 75 ]; do sleep 0.2; n=$((n+1)); done
  [ -S "$XDG_RUNTIME_DIR/wayland-essai" ] || { echo "le compositeur ne démarre pas :" >&2; cat "$journal" >&2; exit 3; }
  export WAYLAND_DISPLAY=wayland-essai
  "$@"
  code=$?
  kill "$compositeur" 2>/dev/null
  exit $code' sh "$@"
