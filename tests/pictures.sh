#!/bin/bash
# Shoots the pictures of the README from the extension as it is now: pictures.sh [-o FOLDER] [NAME...]   (without names: all)
# It needs ffmpeg and GNOME's Console, Calculator and Text Editor. The desktop is a test GNOME of its own (gnome.sh).
set -euo pipefail
HERE=$(dirname "$(readlink -f "$0")"); out=$HERE/../docs/media
[ "${1:-}" = -o ] && { out=$2; shift 2; }
export ARCHEON_TEST=${ARCHEON_TEST:-pictures} ARCHEON_SIZE=4800x2700@60 ARCHEON_SETTINGS=$'activity=0\nproactive=false'
T=${XDG_CACHE_HOME:-$HOME/.cache}/archeon/test-$ARCHEON_TEST
G() { timeout 90 "$HERE/gnome.sh" "$@"; }
[ $# -gt 0 ] || set -- $(sed -n 's/^    async \([a-z]*\)().*/\1/p' "$HERE/pictures.js")
if ! G run 'return 1' > /dev/null 2>&1; then
  G start > /dev/null
  [ -n "${KEEP:-}" ] || trap 'G stop' EXIT
  # a bakery that isn't there, and a prompt without anybody's name
  mkdir -p "$T"/{moonbun,Documents,data/archeon/voice/models}
  cp "$HERE/pictures/oven.py" "$T/moonbun/"; cp "$HERE/pictures/notes.md" "$T/Documents/"; cp "$HERE/pictures/hill.jpg" "$T/"
  cp "$HERE/pictures/hear" "$T/data/archeon/voice/hear"; echo "en en.tzf en" > "$T/data/archeon/voice/models/languages"
  printf '%s\n' "PS1='\\[\\e[1;31m\\]pip\\[\\e[0m\\] \\W \\$ '" "PROMPT_COMMAND='printf \"\\e]0;moonbun\\a\"'" HISTFILE= 'export PYTHON_COLORS=0' > "$T/.bashrc"
  set_() { G exec gsettings set "$@"; }
  set_ org.gnome.desktop.background picture-uri "file://$T/hill.jpg"; set_ org.gnome.desktop.background picture-uri-dark "file://$T/hill.jpg"
  set_ org.gnome.desktop.interface color-scheme prefer-dark; set_ org.gnome.desktop.interface accent-color red; set_ org.gnome.desktop.interface cursor-size 32
  # a little larger letters, so that a phone shows them too
  set_ org.gnome.desktop.interface text-scaling-factor 1.15
  set_ org.gnome.desktop.notifications show-banners false
  set_ org.gnome.TextEditor restore-session false; set_ org.gnome.TextEditor use-system-font false; set_ org.gnome.TextEditor custom-font 'Adwaita Sans 14'
  set_ org.gnome.TextEditor highlight-current-line false; set_ org.gnome.TextEditor show-line-numbers false; set_ org.gnome.TextEditor wrap-text true
  G run "$(cat "$HERE/pictures/scale.js")" > /dev/null; sleep 2
fi
mkdir -p "$out"
for name; do
  crop=$(G run "const NAME='$name',REPO='$(dirname "$HERE")';$(cat "$HERE/pictures.js")")
  [[ $crop =~ ^\[[0-9,]+\]$ ]] || { echo "$name: $crop" >&2; continue; }
  # three pixels of the screen for one of the desktop; 3:2 unless the scene says otherwise
  H= ; IFS=, read -r x y w W H <<< "${crop//[\[\]]/},1200,800"; H=${H%%,*}
  kind=webp; [ "$name" = social ] && kind=png   # what GitHub takes for a preview
  ffmpeg -loglevel error -y -i "$T/cache/$name.png" -vf "crop=$((w * 3)):$((w * 3 * H / W)):$((x * 3)):$((y * 3)),scale=$W:$H:flags=lanczos,format=rgb24" -map_metadata -1 $([ $kind = webp ] && echo "-c:v libwebp -quality 88") "$out/$name.$kind"
  echo "$name.$kind"
done
