#!/bin/bash
# Builds Archeon's ears (TinyASR) and his sense of rhythm, without root. Needs cargo and g++; about half a minute, plus the fetching.
#   build.sh [--languages en,pl]   the languages he should understand, the main one first (default: those he has, else en)
#   build.sh --rhythm              only the rhythm, for dancing to music (g++ is enough)
#   build.sh --list                the languages there are
#   build.sh --check en,pl         only checks these and gives their codes; builds nothing
# Everything fetched is pinned: the source by its commit, each model by its checksum.
set -euo pipefail
COMMIT=c2e03f26442ab2e4b9e14c3919a85eede2f86d84
REPO=https://github.com/dkaraush/tinyasr
here=$(dirname "$(realpath "${BASH_SOURCE[0]}")")
to=${XDG_DATA_HOME:-$HOME/.local/share}/archeon/voice
work=${XDG_CACHE_HOME:-$HOME/.cache}/archeon/voice-build
fail() { echo "$1" >&2; exit 1; }
need() { command -v "$1" > /dev/null || fail "This needs $1, which isn't installed. archeon doctor names the package."; }

# the line "code file TinyASR's code" of a language, given by its code or, for some, by its English name
pack() {
  local code
  case $1 in
  english) code=en ;; polish) code=pl ;; german) code=de ;; french) code=fr ;; spanish) code=es ;; italian) code=it ;; portuguese) code=pt ;; dutch) code=nl ;;
  ukrainian) code=uk ;; czech) code=cs ;; russian) code=ru ;; turkish) code=tr ;; japanese) code=ja ;; chinese) code=zh ;; korean) code=ko ;; swedish) code=sv ;; *) code=$1 ;;
  esac
  local line
  line=$(awk -F' *\\| *' -v want="$code" '!/^#/ { n = split($3, l, " "); for (i = 1; i <= n; i++) { split(l[i], c, "="); if (c[1] == want) { print want, $1, (c[2] ? c[2] : c[1]); exit } } }' "$here/models.txt")
  [ -n "$line" ] || fail "TinyASR has no language “$1”. Give codes such as en,pl. These there are: $("${BASH_SOURCE[0]}" --list)"
  echo "$line"
}

languages='' rhythm_only=''
while [ $# -gt 0 ]; do
  case $1 in
  --languages) languages=${2:-}; [ -n "$languages" ] || fail "--languages needs a list, such as en,pl"; shift ;;
  --languages=*) languages=${1#*=} ;;
  --rhythm) rhythm_only=1 ;;
  --check)
    codes=''
    for code in $(tr ',A-Z' ' a-z' <<< "${2:-}"); do
      line=$(pack "$code") || exit 1
      codes+=${codes:+,}${line%% *}
    done
    echo "$codes"; exit ;;
  --list) sed -n 's/^[^#|]*| [0-9a-f]* | \(.*\)/\1/p' "$here/models.txt" | tr ' ' '\n' | sed 's/=.*//' | sort | tr '\n' ' '; echo; exit ;;
  -h | --help) sed -n '2,7s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"; exit ;;
  *) fail "I don't know $1. See --help." ;;
  esac
  shift
done

need g++
mkdir -p "$to/models" "$work"
echo "Building the rhythm..."
g++ -O2 -std=c++20 "$here/rhythm.cpp" -o "$to/rhythm.new"
mv "$to/rhythm.new" "$to/rhythm"
[ -z "$rhythm_only" ] || exit 0

# which packs the languages need: lines "code file TinyASR's code"
[ -n "$languages" ] || languages=$(cut -d' ' -f1 "$to/models/languages" 2> /dev/null | paste -sd,) || true
wanted='' packs=()
for code in $(tr ',A-Z' ' a-z' <<< "${languages:-en}"); do
  line=$(pack "$code") || exit 1
  grep -q "^${line%% *} " <<< "$wanted" && continue
  wanted+="$line"$'\n' packs+=("$(cut -d' ' -f2 <<< "$line")")
done

# the program itself, only when something in it changed
stamp=$(cat "$here"/{hear.cpp,tinyasr.patch} <(echo $COMMIT) | sha256sum | cut -d' ' -f1)
if [ ! -x "$to/hear" ] || [ "$(cat "$to/built" 2> /dev/null)" != "$stamp" ]; then
  need git; need cargo
  cargo=$(cargo --version | sed -n 's/^cargo 1\.\([0-9]*\).*/\1/p')
  [ "${cargo:-0}" -ge 89 ] || fail "TinyASR needs Rust 1.89 or newer; this is $(cargo --version). https://rustup.rs has a current one."
  echo "Fetching TinyASR's source..."
  src=$work/tinyasr
  # without the models, which would be 1.3 GB
  if [ "$(git -C "$src" rev-parse HEAD 2> /dev/null)" != $COMMIT ]; then
    rm -rf "$src"
    git init -q "$src"
    git -C "$src" remote add origin $REPO.git
    git -C "$src" sparse-checkout set --no-cone '/*' '!/models/' '!/web/'
    # checking out fetches too, the files themselves
    { git -C "$src" fetch -q --depth 1 --filter=blob:none origin $COMMIT && git -C "$src" -c advice.detachedHead=false checkout -q $COMMIT; } 2> /dev/null ||
      fail "GitHub didn't give me TinyASR's source. Is there no internet? Try again later: the rest of him works."
  fi
  # lets it favour a list of words (their pull request 83, not merged yet), also from C
  git -C "$src" checkout -q -- src
  git -C "$src" apply "$here/tinyasr.patch"
  echo "Building the ears..."
  # it has no dependencies, so there is nothing else to fetch or pin
  (cd "$src" && nice cargo build -q --release --offline --features c-api)
  g++ -O2 -std=c++20 -I"$src/include" "$here/hear.cpp" -o "$to/hear.new" "$src/target/release/libtinyasr.a" -lpthread -ldl -lm
  mv "$to/hear.new" "$to/hear"
  echo "$stamp" > "$to/built"
fi

need curl
for file in silero_vad.onnx tinylid.bin "${packs[@]}"; do
  sum=$(awk -F' *\\| *' -v f="$file" '$1 == f { print $2 }' "$here/models.txt")
  [ -s "$to/models/$file" ] && [ "$(cat "$to/models/$file.from" 2> /dev/null)" = "$sum" ] && continue
  echo "Fetching $file..."
  curl -fsL --retry 3 -o "$work/$file.gz" "${REPO/github.com/raw.githubusercontent.com}/$COMMIT/models/$file.gz" ||
    fail "GitHub didn't give me $file. Is there no internet? Try again later: the rest of him works."
  echo "$sum  $work/$file.gz" | sha256sum -c --quiet || { rm -f "$work/$file.gz"; fail "The checksum of $file is wrong, so I'm not using it."; }
  gzip -dc "$work/$file.gz" > "$to/models/$file.new"
  mv "$to/models/$file.new" "$to/models/$file"
  echo "$sum" > "$to/models/$file.from"
  rm "$work/$file.gz"
done
printf '%s' "$wanted" > "$to/models/languages.new"
mv "$to/models/languages.new" "$to/models/languages"
# packs of languages no longer wanted
for old in "$to"/models/*.tzf; do
  grep -q " $(basename "$old") " "$to/models/languages" || rm -f "$old" "$old.from"
done
[ -e "$to/words.txt" ] || cp "$here/words.txt" "$to/words.txt"
rm -rf "$work"
echo "Archeon can hear: $(cut -d' ' -f1 "$to/models/languages" | paste -sd, | sed 's/,/, /g')."
