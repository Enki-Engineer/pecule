#!/bin/sh
# Joue une commande sous Wayland, sans écran : le compositeur de GNOME (mutter) sur une sortie virtuelle, avec un bus
# de session à lui et aucun serveur X11 — ni DISPLAY ni Xwayland : ce que GTK prend alors est Wayland.
#   sh bureau/essais/lib/wayland.sh node bureau/essais/fenetre.mjs --appli … --dialogue-reel --micro
# Sur une machine à l'essai seul. La sortie est plus grande que la fenêtre de Pécule (1 440 points de large) : sur
# une sortie à sa taille, mutter l'agrandit d'office, et ni sa taille ni le plein écran ne s'y mesurent
# (SORTIE=1920x1200, d'origine). Un compositeur en mosaïque (sway) ne convient pas non plus : il impose sa taille à
# la fenêtre. Rien n'y vient d'une main : ce qu'un bureau ne fait que sur le geste d'une personne — honorer un jeton
# d'activation — ne s'y mesure pas.
if [ -z "$XDG_RUNTIME_DIR" ] || [ ! -d "$XDG_RUNTIME_DIR" ]; then
  XDG_RUNTIME_DIR="$(mktemp -d)" && chmod 700 "$XDG_RUNTIME_DIR" || exit 2
  export XDG_RUNTIME_DIR
fi
unset DISPLAY
export XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=GNOME
exec dbus-run-session -- sh -c '
  journal="${TMPDIR:-/tmp}/mutter-essai.log"
  mutter --headless --wayland --no-x11 --wayland-display=wayland-essai --virtual-monitor "${SORTIE:-1920x1200}" >"$journal" 2>&1 &
  compositeur=$!
  n=0; while [ ! -S "$XDG_RUNTIME_DIR/wayland-essai" ] && [ $n -lt 75 ]; do sleep 0.2; n=$((n+1)); done
  [ -S "$XDG_RUNTIME_DIR/wayland-essai" ] || { echo "le compositeur ne démarre pas :" >&2; cat "$journal" >&2; exit 3; }
  export WAYLAND_DISPLAY=wayland-essai
  "$@"
  code=$?
  kill "$compositeur" 2>/dev/null
  exit $code' sh "$@"
