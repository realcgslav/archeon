#!/bin/bash
# An isolated, invisible GNOME to try Archeon in: gnome.sh start | run 'js code' | window TITLE | say 'text' | push 'event json' | prefs | log | stop
# ARCHEON_TEST names it, so several can run side by side. It has its own home, session bus and system bus, keeps its
# settings in a file and talks to tests/mock-bridge: the real desktop, the real Pi and its token are out of its reach.
# ARCHEON_MOCK=no: without a bridge, as on a machine without Pi. ARCHEON_SIZE="1280x800 1920x1080": monitors.
# ARCHEON_LOCALE=pl_PL.UTF-8: the language of the session. ARCHEON_AUDIO=yes: a PipeWire of its own with a pretend speaker
# and microphone; no real sound card is touched.
N=${ARCHEON_TEST:-main}; [[ $N =~ ^[A-Za-z0-9_-]+$ ]] || { echo "ARCHEON_TEST: letters, digits, - and _ only"; exit 1; }
HERE=$(dirname "$(readlink -f "$0")"); REPO=$(dirname "$HERE")
T=$(readlink -m "${XDG_CACHE_HOME:-$HOME/.cache}")/archeon/test-$N
U=archeon@realcgslav.github.io
E=(env -i HOME="$T" PATH=/usr/bin LANG="${ARCHEON_LOCALE:-en_US.UTF-8}" GSETTINGS_BACKEND=keyfile XDG_DATA_HOME="$T/data" XDG_CONFIG_HOME="$T/config" XDG_CACHE_HOME="$T/cache" XDG_STATE_HOME="$T/state" XDG_RUNTIME_DIR="$T/run" XDG_CURRENT_DESKTOP=GNOME DBUS_SYSTEM_BUS_ADDRESS="unix:path=$T/run/system" WAYLAND_DISPLAY="archeon-test-$N" ${ARCHEON_DEV:+ARCHEON_DEV=1})
bridge() { curl -s -H "Authorization: Bearer $(cat "$T/config/archeon/token")" --data-binary "$2" "http://127.0.0.1:$(cat "$T/port")/$1"; echo; }
# Everything started here carries this HOME, and nothing else on the machine does: no name patterns, no strangers killed.
# Chromium and Electron overwrite their environment, so children of ours count too.
mine() {
  local own new p s
  own=" $(for p in /proc/[0-9]*; do grep -qzxF "HOME=$T" "$p/environ" 2>/dev/null && echo -n "${p#/proc/} "; done)"
  [ "$own" = " " ] && return
  while :; do
    new=$(ps -eo pid=,ppid= | while read -r p s; do [[ $own == *" $s "* && $own != *" $p "* ]] && echo -n "$p "; done)
    [ -z "$new" ] && break; own+=$new
  done
  echo "$own"
}
case $1 in
start)
  "$0" stop; mkdir -p "$T"/{data/gnome-shell/extensions/tester@test,config/glib-2.0/settings,config/archeon,cache,state,run}; chmod 700 "$T" "$T/run"
  # the files are the checkout's, the compiled settings its own, so that sessions side by side don't take them from each other
  X="$T/data/gnome-shell/extensions/$U"; mkdir -p "$X/schemas"
  for f in "$REPO"/gnome/*; do [ "${f##*/}" = schemas ] || ln -s "$f" "$X/"; done
  glib-compile-schemas --strict --targetdir="$X/schemas" "$REPO/gnome/schemas" || exit 1
  cp "$HERE"/tester/* "$T/data/gnome-shell/extensions/tester@test/"
  # ARCHEON_SETTINGS: lines for his own settings, e.g. "lang='pl'"; ARCHEON_FIRST=yes: he hasn't introduced himself yet
  printf "[org/gnome/shell]\nenabled-extensions=['tester@test', '%s']\nwelcome-dialog-last-shown-version='99'\n\n[org/gnome/desktop/interface]\nenable-hot-corners=false\n\n[org/gnome/shell/extensions/archeon]\nwelcomed=%s\ntried=true\n%s\n" "$U" "$([ "$ARCHEON_FIRST" = yes ] && echo false || echo true)" "$ARCHEON_SETTINGS" > "$T/config/glib-2.0/settings/keyfile"
  if [ "$ARCHEON_MOCK" != no ]; then
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$T/config/archeon/token"; chmod 600 "$T/config/archeon/token"
    (setsid "${E[@]}" python3 "$HERE/mock-bridge" --port "${ARCHEON_PORT:-0}" --token-file "$T/config/archeon/token" --port-file "$T/port" > "$T/mock.log" 2>&1 &)
    for _ in {1..50}; do [ -s "$T/port" ] && break; sleep .1; done
    echo "{\"url\": \"http://127.0.0.1:$(cat "$T/port")\"}" > "$T/config/archeon/config.json"
  else
    echo '{"url": "http://127.0.0.1:9"}' > "$T/config/archeon/config.json"
  fi
  audio=
  if [ "$ARCHEON_AUDIO" = yes ]; then
    mkdir -p "$T/config/wireplumber/wireplumber.conf.d"
    echo 'wireplumber.profiles = { main = { monitor.alsa = disabled, monitor.alsa-midi = disabled, monitor.bluez = disabled, monitor.bluez-midi = disabled, monitor.v4l2 = disabled, monitor.libcamera = disabled } }' > "$T/config/wireplumber/wireplumber.conf.d/none.conf"
    audio='pipewire & sleep .5; wireplumber & pipewire-pulse & sleep 1
pactl load-module module-null-sink sink_name=speaker
pactl load-module module-null-sink media.class=Audio/Source/Virtual sink_name=mic
pactl set-default-sink speaker; pactl set-default-source mic; pactl set-sink-volume speaker 100%'
  fi
  cat > "$T/run.sh" <<R
dbus-daemon --session --nofork --address="unix:path=$T/run/system" &
echo "\$DBUS_SESSION_BUS_ADDRESS" > "$T/bus"
$audio
exec gnome-shell --headless $(printf -- "--virtual-monitor %s " ${ARCHEON_SIZE:-1280x800}) --wayland-display archeon-test-$N
R
  (setsid "${E[@]}" dbus-run-session bash "$T/run.sh" > "$T/log" 2>&1 &)
  for _ in {1..60}; do sleep .5; "$0" run 'return 1' >/dev/null 2>&1 && break; done
  # what programs say about themselves goes through this one; a desktop starts it with systemd, which isn't here
  for f in /usr/lib/at-spi2-registryd /usr/libexec/at-spi2-registryd /usr/lib/at-spi2-core/at-spi2-registryd; do
    [ -x $f ] && (setsid "$0" exec $f > /dev/null 2>&1 &) && break
  done
  # the shell greets with the overview, sometimes twice
  "$0" run "ptr.to(300,200);while(Main.layoutManager._startingUp)await sl(200);await sl(1000);let n=0;while(n<8){if(Main.overview.visible){Main.overview.hide();n=0}else n++;await sl(300)}return 1"
  "$0" run "for(let i=0;!A?._brain?.online&&i<15;i++)await sl(200);return A?._brain?.online" ;;
run) "${E[@]}" DBUS_SESSION_BUS_ADDRESS="$(cat "$T/bus")" gjs -c "const{Gio,GLib}=imports.gi;const r=Gio.DBus.session.call_sync('t.T','/t','t.T','E',new GLib.Variant('(s)',[ARGV[0]]),null,0,90000,null);print(r.deepUnpack()[0])" "$2" ;;
# any program inside: gnome.sh exec PROGRAM ARGUMENTS
exec) shift; "${E[@]}" DBUS_SESSION_BUS_ADDRESS="$(cat "$T/bus")" "$@" ;;
window) (setsid "$0" exec gjs "$HERE/window.js" "$2" > /dev/null 2>&1 &) ;;
prefs) "$0" exec gnome-extensions prefs "$U" ;;
say) bridge say "$(python3 -c 'import json,sys;print(json.dumps({"text":sys.argv[1]}))' "$2")" ;;
push) bridge _push "$2" ;;
log) cat "$T/log" ;;
stop)
  # the list is made once: with its parent gone, a child can't be told for ours any more
  P=$(mine); [ -n "$P" ] && kill $P 2>/dev/null
  for _ in {1..20}; do [ -n "$P" ] && kill -0 $P 2>/dev/null || break; sleep .1; done
  P="$P $(mine)"; [ "$P" != " " ] && kill -9 $P 2>/dev/null
  for m in doc gvfs; do mountpoint -q "$T/run/$m" 2>/dev/null && fusermount3 -uz "$T/run/$m"; done
  rm -rf --one-file-system "$T" ;;
*) sed -n '2,7s/^# //p' "$0" ;;
esac
