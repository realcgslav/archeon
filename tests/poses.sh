#!/bin/bash
# A sheet of his poses from a running test GNOME: poses.sh result.png (needs ffmpeg)
H=$(dirname "$(readlink -f "$0")"); D=${XDG_CACHE_HOME:-$HOME/.cache}/archeon/test-${ARCHEON_TEST:-main}/cache; K=$(mktemp -d)
"$H/gnome.sh" run "Main.overview.hide();await sl(900);const m=Main.extensionManager,u='archeon@realcgslav.github.io';m.disableExtension(u);await sl(300);m.enableExtension(u);await sl(1200);return 1" >/dev/null
"$H/gnome.sh" run "$(cat "$H/poses.js")" > "$K/f.json"; cat "$K/f.json"
python3 - "$K" "$D" <<'P'
import json,subprocess,sys
k,d=sys.argv[1:]
for i,(n,x,y,*_) in enumerate(json.load(open(k+'/f.json'))):
    X=max(0,min(980,x-150));Y=max(0,min(530,y-150))
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',f'{d}/{n}.png','-vf',f'crop=300:270:{X}:{Y}',f'{k}/{i:02d}.png'])
P
ffmpeg -loglevel error -y -framerate 1 -i "$K/%02d.png" -vf tile=6x3 -frames:v 1 "$1"; rm -rf "$K"
