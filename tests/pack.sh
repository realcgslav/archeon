#!/bin/bash
# The extension as a zip for extensions.gnome.org: pack.sh [FOLDER] (default: the working folder). Only what he runs with goes in:
# no loader for development, no script that made the sounds, no compiled settings.
set -euo pipefail
here=$(dirname "$(dirname "$(realpath "${BASH_SOURCE[0]}")")") to=$(realpath "${1:-.}")
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp -r "$here/gnome" "$work/gnome"
rm -rf "$work"/gnome/{dev.js,sounds/make.py,schemas/gschemas.compiled}
find "$work/gnome" -name __pycache__ -prune -exec rm -rf {} +
(cd "$work/gnome" && python3 - "$to/archeon@realcgslav.github.io.shell-extension.zip" << 'END'
import sys, zipfile
from pathlib import Path
files = sorted(p for p in Path(".").rglob("*") if p.is_file())
known = {".js", ".css", ".svg", ".ogg", ".xml", ".json"}
if odd := [str(p) for p in files if p.suffix not in known or p.name.startswith(".")]:
    sys.exit("These don't belong in there: " + ", ".join(odd))
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as out:
    for p in files:
        out.write(p)
print(sys.argv[1], len(files), "files,", Path(sys.argv[1]).stat().st_size // 1024, "KB")
END
)
