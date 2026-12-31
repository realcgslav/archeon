#!/bin/bash
# Installs Archeon for this user: the creature on the desktop, the archeon command, his plugin in Pi Roam, his ears.
# Run it as often as you like; it needs no root and never asks for a password.
#   ./install.sh [--languages en,pl] [--no-voice] [--mail] [--dry-run] [--yes]
#     --languages en,pl   what he should understand, the main language first (default: en; the list: voice/build.sh --list)
#     --no-voice          no ears: you only type (he still dances, if g++ is there)
#     --mail              also connects the mail of GNOME's Online Accounts
#     --dry-run           shows what it would do and changes nothing
#     --yes               doesn't ask before it starts
set -euo pipefail
here=$(dirname "$(realpath "${BASH_SOURCE[0]}")")
uuid=archeon@realcgslav.github.io
languages='' voice=1 mail='' dry='' yes=''
stop() { printf '%s\n' "$@" >&2; exit 1; }
while [ $# -gt 0 ]; do
  case $1 in
  --languages) languages=${2:-}; [ -n "$languages" ] || stop "--languages needs a list, such as en,pl"; shift ;;
  --languages=*) languages=${1#*=} ;;
  --no-voice) voice='' ;;
  --mail) mail=1 ;;
  --dry-run) dry=1 ;;
  --yes | -y) yes=1 ;;
  -h | --help) sed -n '2,10s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"; exit ;;
  *) stop "I don't know $1. See --help." ;;
  esac
  shift
done
config=${XDG_CONFIG_HOME:-$HOME/.config}/archeon
extensions=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions
bin=$HOME/.local/bin
PATH=$PATH:$bin
say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
run() { if [ -n "$dry" ]; then echo "  would run: $*"; else "$@"; fi; }

# ---- may it be installed at all
[ "$(id -u)" != 0 ] || stop "Please run this as yourself, not as root: Archeon lives in your own session."
[ -f "$here/gnome/metadata.json" ] && [ -f "$here/plugin/plugin.json" ] || stop "This doesn't look like a whole copy of Archeon. Clone the repository and run install.sh in it."
command -v python3 > /dev/null || stop "Archeon's tools need Python 3. Please install python3 first."
command -v gsettings > /dev/null || stop "gsettings isn't here, so this doesn't look like GNOME, and Archeon lives in GNOME."
other=$({ gsettings get org.gnome.shell enabled-extensions 2> /dev/null; gnome-extensions list --enabled 2> /dev/null | sed "s/.*/'&'/"; } | grep -o "'archeon@[^']*'" | tr -d "'" | grep -vxF "$uuid" | sort -u || true)
if [ -n "$other" ]; then
  stop "Another Archeon already lives on this desktop: $(paste -sd' ' <<< "$other")" \
    "Two of them would fight over the same corner, so I'm not installing anything." \
    "To move to this one, switch the other off first, then run install.sh again:" \
    "    gnome-extensions disable ${other//$'\n'/$'\n'    gnome-extensions disable }"
fi
for link in "$extensions/$uuid:$here/gnome" "$bin/archeon:$here/bin/archeon"; do
  at=${link%:"$here"*}
  if [ -e "$at" ] && [ ! -L "$at" ]; then stop "$at is already there, and it isn't mine. Please move it away, then run install.sh again."; fi
done

say "What he needs"
shell=$(gnome-shell --version 2> /dev/null | sed -n 's/^GNOME Shell \([0-9]*\).*/\1/p')
if [ -z "$shell" ] || ! grep -q "shell-version.*\"$shell\"" "$here/gnome/metadata.json"; then
  stop "Archeon is made for GNOME $(sed -n 's/.*"shell-version": \[\(.*\)\].*/\1/p' "$here/gnome/metadata.json" | tr -d '"'); this is $([ -n "$shell" ] && echo "GNOME $shell" || echo "not GNOME")."
fi
echo "  ok    GNOME $shell"
[ "${XDG_SESSION_TYPE:-wayland}" != x11 ] || stop "This is an X11 session. Please log in to GNOME on Wayland."
missing=''
if command -v pi-roam > /dev/null; then echo "  ok    Pi Roam"; else
  missing=1
  echo "  FIX   Pi Roam, his brain, isn't installed. It is free; get it from https://pi.dev and sign in to a model provider."
fi
python3 "$here/tools/doctor" --needs ${voice:+--voice} || missing=1
if [ -n "$missing" ]; then
  [ -n "$dry" ] || stop "" "Please install what says FIX, then run this again. Nothing was changed.${voice:+ Without his ears he needs less: --no-voice.}"
fi

# ---- the plan
say "What I'll do"
echo "  - link the extension into $extensions"
echo "  - link the command to $bin/archeon"
echo "  - write $config/config.json"
echo "  - add his plugin to Pi Roam and make the project Archeon there"
if [ -n "$voice" ]; then echo "  - build his ears for: ${languages:-en, or the languages he already has} (about 30 MB to fetch per language, under a minute to build)"; fi
if [ -n "$mail" ]; then echo "  - connect the mail of your Online Accounts"; fi
echo "  - switch him on"
echo "This folder stays his home: $here. Don't move or delete it afterwards."
if [ -z "$yes$dry" ]; then
  [ -t 0 ] || stop "Nobody is here to say yes. Run it with --yes."
  read -rp $'\nGo on? [Y/n] ' answer
  [[ $answer =~ ^([Yy]([Ee][Ss])?)?$ ]] || stop "Nothing was changed."
fi

say "The body"
run glib-compile-schemas "$here/gnome/schemas"
run mkdir -p "$extensions" "$bin" "$config"
run ln -sfn "$here/gnome" "$extensions/$uuid"
run ln -sfn "$here/bin/archeon" "$bin/archeon"

say "The brain"
if [ -n "$dry" ]; then
  echo "  would write $config/config.json, install $here/plugin into Pi and make the project"
else
  pi-roam start > /dev/null || stop "Pi Roam doesn't start. See: pi-roam status"
  port=$(pi-roam status | sed -n 's/^ *port  *\([0-9]*\).*/\1/p')
  # only url and home are ours; whatever else is in there stays
  python3 - "$config/config.json" "http://127.0.0.1:${port:-8799}" "$here" << 'END'
import json, sys
path, url, home = sys.argv[1:]
try:
    with open(path) as file:
        config = json.load(file)
    assert isinstance(config, dict)
except (OSError, ValueError, AssertionError):
    config = {}
config.update(url=url, home=home)
with open(path, "w") as file:
    json.dump(config, file, indent=2, ensure_ascii=False)
END
  chmod 700 "$config"
  if grep -qF "\"dir:$here/plugin\"" <<< "$(pi-roam plugin sources --json 2> /dev/null)"; then
    pi-roam apply
  else
    pi-roam plugin install "$here/plugin" --yes || stop "Pi didn't take the plugin. If it was installed from GitHub before, remove that one first:" "    pi-roam plugin remove git:github.com/realcgslav/archeon"
  fi
  for _ in {1..40}; do [ -s "$config/token" ] && break; sleep .5; done
  [ -s "$config/token" ] || stop "The plugin is in Pi, but it didn't start. See: pi-roam plugin list"
  (cd "$here/tools" && python3 -c 'from bridge import ask; print("  the project is", "made" if ask("setup", {}).get("made") else "there")') || stop "The plugin didn't make its project. See: pi-roam plugin list"
fi

# the rest is a bonus: a failure here is told, and doesn't undo what works
later=()
if [ -n "$voice" ]; then
  say "The ears"
  run "$here/voice/build.sh" ${languages:+--languages "$languages"} || later+=("His ears weren't built, so you can only type. Try again: archeon voice --languages ${languages:-en}")
elif command -v g++ > /dev/null; then
  run "$here/voice/build.sh" --rhythm || later+=("He can't dance: archeon voice --rhythm says why.")
fi
if [ -n "$mail" ]; then
  say "The mail"
  run "$here/bin/archeon" mail setup || later+=("Mail isn't connected. Try again: archeon mail setup")
fi

say "Switching him on"
if [ -n "$dry" ]; then
  echo "  would run: gnome-extensions enable $uuid"
elif ! gnome-extensions enable "$uuid" 2> /dev/null; then
  # GNOME on Wayland meets a new extension only at the next login, so it is put on the list it reads then
  python3 - "$uuid" << 'END' || later+=("GNOME didn't let me switch him on: gnome-extensions enable $uuid after the next login.")
import sys
from gi.repository import Gio
shell = Gio.Settings.new("org.gnome.shell")
on, off = shell.get_strv("enabled-extensions"), shell.get_strv("disabled-extensions")
if sys.argv[1] not in on:
    shell.set_strv("enabled-extensions", [*on, sys.argv[1]])
if sys.argv[1] in off:
    shell.set_strv("disabled-extensions", [u for u in off if u != sys.argv[1]])
Gio.Settings.sync()
END
fi

for line in ${later[@]+"${later[@]}"}; do echo "  note: $line"; done
[ -z "$dry" ] || { say "That was a dry run: nothing was changed."; exit 0; }
say "Done."
if grep -qE 'State: (ACTIVE|ENABLED)' <<< "$(gnome-extensions info "$uuid" 2> /dev/null)"; then
  echo "He should be on your desktop. After an update of Archeon, log out and in to see it."
else
  echo "Log out and in again: GNOME on Wayland only meets new extensions at login. Then he walks in."
fi
echo "Super+W talks to him. If something is wrong: archeon doctor"
[ -n "$mail" ] || echo "To let him read your mail: archeon mail setup"
