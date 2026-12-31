#!/usr/bin/env bash
# Makes the page's small pictures from docs/media. Run it when those change, and commit the result; needs ffmpeg.
# The background and the film's poster come from outside the repository: NIGHT=wallpaper.png FILM=poster.png site/pictures.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$here/src/media docs=$here/../docs/media
mkdir -p "$out"
make() { nice ffmpeg -v error -y -i "$1" -vf "$2" -c:v libwebp -quality "$3" -compression_level 6 "$out/$4.webp" < /dev/null; }
for i in layout-wide layout dropped apps voice climb mail permission; do
    make "$docs/$i.webp" scale=1100:-2:flags=lanczos 82 "$i"
done
if [[ -n ${NIGHT:-} ]]; then
    make "$NIGHT" scale=1920:-2:flags=lanczos 86 night
    # phones see a narrow slice of it: the moon, the house and the hill
    make "$NIGHT" crop=1130:1800:2070:0,scale=900:-2:flags=lanczos 82 night-tall
fi
if [[ -n ${FILM:-} ]]; then
    make "$FILM" scale=1280:-2:flags=lanczos 80 film
fi
ls -l "$out"
