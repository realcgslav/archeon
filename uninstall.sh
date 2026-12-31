#!/bin/bash
# Removes Archeon: the extension, the command, his plugin in Pi Roam, his ears and his token. This folder stays.
# What he remembers about you stays too, in ~/.local/share/archeon/memory, unless you say --purge.
#   ./uninstall.sh [--purge] [--dry-run] [--yes]
set -uo pipefail
here=$(dirname "$(realpath "${BASH_SOURCE[0]}")")
uuid=archeon@realcgslav.github.io
purge='' dry='' yes=''
for arg; do
  case $arg in
  --purge) purge=1 ;;
  --dry-run) dry=1 ;;
  --yes | -y) yes=1 ;;
  -h | --help) sed -n '2,4s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"; exit ;;
  *) echo "I don't know $arg. See --help." >&2; exit 1 ;;
  esac
done
[ "$(id -u)" != 0 ] || { echo "Please run this as yourself, not as root." >&2; exit 1; }
config=${XDG_CONFIG_HOME:-$HOME/.config}/archeon
data=${XDG_DATA_HOME:-$HOME/.local/share}
state=${XDG_STATE_HOME:-$HOME/.local/state}/archeon
cache=${XDG_CACHE_HOME:-$HOME/.cache}/archeon
PATH=$PATH:$HOME/.local/bin
run() { if [ -n "$dry" ]; then echo "  would run: $*"; else "$@"; fi; }

if [ -z "$yes$dry" ]; then
  [ -t 0 ] || { echo "Nobody is here to say yes. Run it with --yes." >&2; exit 1; }
  read -rp "Remove Archeon${purge:+ and everything he remembers}? [y/N] " answer
  [[ $answer =~ ^[Yy]([Ee][Ss])?$ ]] || { echo "Nothing was changed."; exit 1; }
fi

if command -v pi-roam > /dev/null && pi-roam status > /dev/null 2>&1; then
  # while the plugin is still there to be asked
  [ ! -s "$config/token" ] || run "$here/bin/archeon" mail remove || true
  # this copy's, or that of a folder that was moved or deleted since
  while IFS= read -r source; do
    at=${source#dir:}
    if [ "$at" = "$here/plugin" ] || { [ "$at" != "$source" ] && [ ! -e "$at" ]; }; then
      run pi-roam plugin remove "$at" < /dev/null || echo "  note: Pi didn't remove the plugin. Try: pi-roam plugin remove $at"
    elif [ -n "$source" ]; then
      echo "  note: Pi has his plugin from $source, so that one stays."
    fi
  done < <("$here/tools/doctor" --sources)
else
  echo "  note: Pi isn't running, so his plugin stays in it. Later: pi-roam start && pi-roam plugin remove $here/plugin"
fi

run gnome-extensions disable "$uuid" 2> /dev/null || true
# GNOME may not know him yet, and then the list still names him
[ -n "$dry" ] || python3 - "$uuid" << 'END' 2> /dev/null || true
import sys
from gi.repository import Gio
shell = Gio.Settings.new("org.gnome.shell")
for key in ("enabled-extensions", "disabled-extensions"):
    if sys.argv[1] in (now := shell.get_strv(key)):
        shell.set_strv(key, [u for u in now if u != sys.argv[1]])
Gio.Settings.sync()
END
# only links that lead here are ours, and those that lead nowhere any more: he was moved
for link in "$data/gnome-shell/extensions/$uuid" "$HOME/.local/bin/archeon"; do
  if [ -L "$link" ]; then
    case $([ -e "$link" ] && realpath "$link") in '' | "$here"/*) run rm -f "$link" ;; *) echo "  note: $link belongs to another copy, so it stays." ;; esac
  fi
done
# the cache holds pictures of windows he looked at, and only he himself cleaned them up
run rm -rf "$data/archeon/voice" "$cache"
run rm -f "$here/gnome/schemas/gschemas.compiled"
if [ -n "$purge" ]; then
  run rm -rf "$config" "$state" "$data/archeon"/{memory,scratch,watchers,connectors}
  run rmdir --ignore-fail-on-non-empty "$data/archeon" 2> /dev/null || true
  run dconf reset -f /org/gnome/shell/extensions/archeon/ 2> /dev/null || true
else
  run rm -f "$config/token" "$config/config.json"
fi
[ -z "$dry" ] || { echo "That was a dry run: nothing was changed."; exit 0; }
echo "Archeon is gone. He pretends not to care."
[ -n "$purge" ] || echo "His memory is still in $data/archeon/memory; ./uninstall.sh --purge deletes it."
echo "The project Archeon with your conversations is still in Pi; you can remove it there."
