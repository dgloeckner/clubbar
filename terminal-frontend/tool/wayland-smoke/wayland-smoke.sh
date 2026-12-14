#!/usr/bin/env bash
# Runs the terminal's release bundle on a real Wayland compositor and checks
# that it keeps answering.
#
#   wayland-smoke.sh <bundle dir> [scenario ...]
#
# See README.md beside this file for what each scenario stands for.
set -u

BUNDLE=${1:?usage: wayland-smoke.sh <bundle dir> [scenario ...]}
shift
SCENARIOS=("$@")
[ ${#SCENARIOS[@]} -eq 0 ] && SCENARIOS=(start mode-change power-cycle output-off-on late-output resize-storm)

HERE=$(cd "$(dirname "$0")" && pwd)
PANEL=${SMOKE_PANEL:-1280x800}        # the kiosk panel (INSTALL.md)
OTHER=${SMOKE_OTHER_MODE:-1024x600}   # a second mode to change to and back from
REPEAT=${SMOKE_REPEAT:-1}
ANSWER_TIMEOUT=${SMOKE_ANSWER_TIMEOUT:-10}
KEEP=${SMOKE_KEEP:-}
CPUS=${SMOKE_CPUS:-}                  # e.g. "0" pins the app to one core

for tool in labwc wlr-randr wlopm wtype grim python3; do
  command -v "$tool" >/dev/null || { echo "wayland-smoke: $tool is not installed" >&2; exit 2; }
done
[ -x "$BUNDLE/clubbar_terminal" ] || { echo "wayland-smoke: no clubbar_terminal in $BUNDLE" >&2; exit 2; }

ROOT=$(mktemp -d "${TMPDIR:-/tmp}/wayland-smoke.XXXXXX")
FAILED=0
DEGRADED=0
LPID=
APID=
KPID=
RUN=

frame() { python3 "$HERE/frame.py" "$@"; }

shot() { grim -t ppm "$RUN/$1.ppm" 2>>"$RUN/grim.log"; }

start_compositor() {
  RUN=$1
  mkdir -p "$RUN/xdg" "$RUN/home"
  chmod 700 "$RUN/xdg"
  export XDG_RUNTIME_DIR=$RUN/xdg HOME=$RUN/home
  unset DISPLAY WAYLAND_DISPLAY
  # A headless output and a software renderer: no GPU and no seat needed.
  WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman \
    labwc >"$RUN/labwc.log" 2>&1 &
  LPID=$!
  for _ in $(seq 1 100); do [ -S "$RUN/xdg/wayland-0" ] && break; sleep 0.1; done
  export WAYLAND_DISPLAY=wayland-0
  # A keyboard that is there before the app starts, as the card reader is on a
  # till. A seat without one gives the window no keyboard focus when it maps,
  # and keys typed later from a keyboard that appears only then go nowhere.
  # wtype holds its virtual keyboard open while it sleeps; it is stopped long
  # before it would type.
  wtype -s 86400000 x >/dev/null 2>&1 &
  KPID=$!
  sleep 0.3
  OUT=$(wlr-randr | awk 'NR==1{print $1}')
  wlr-randr --output "$OUT" --custom-mode "$PANEL" >/dev/null 2>&1
  sleep 0.3
}

start_app() {
  local pin=()
  [ -n "$CPUS" ] && pin=(taskset -c "$CPUS")
  GDK_BACKEND=wayland LIBGL_ALWAYS_SOFTWARE=1 \
    TERMINAL_ID=wayland-smoke TERMINAL_API_URL=http://127.0.0.1:9 TERMINAL_API_TOKEN=smoke \
    TERMINAL_FULLSCREEN=true TERMINAL_SOUNDS_ENABLED=false TERMINAL_SCREEN_BLANKING=false \
    "${pin[@]}" "$BUNDLE/clubbar_terminal" >"$RUN/app.log" 2>&1 &
  APID=$!
}

stop_all() {
  [ -n "$APID" ] && kill "$APID" 2>/dev/null
  sleep 0.5
  [ -n "$APID" ] && kill -9 "$APID" 2>/dev/null
  [ -n "$KPID" ] && kill "$KPID" 2>/dev/null
  [ -n "$LPID" ] && kill "$LPID" 2>/dev/null
  wait 2>/dev/null
  APID=; LPID=; KPID=
}

# Wait until the app has put something on the screen.
first_frame() {
  for _ in $(seq 1 "${1:-150}"); do
    kill -0 "$APID" 2>/dev/null || return 1
    shot first && frame has-content "$RUN/first.ppm" && return 0
    sleep 0.2
  done
  return 1
}

# The question this whole script exists for: is the app still answering?
#
# A card is "tapped" — the reader is a keyboard, so that is a typed UID and
# Enter — and the screen has to change. That one round trip needs the Wayland
# connection, the GTK thread, the Dart isolate, the raster thread and a frame
# reaching the compositor; a deadlock between any two of them fails it. It does
# not depend on where the window is or how large, so it also works on a window
# that has lost fullscreen.
answers() {
  local n=$1
  kill -0 "$APID" 2>/dev/null || return 1
  # A still screen first, or an animation that was running anyway would pass
  # for an answer. A screen that never comes to rest is drawing, which is the
  # thing being asked.
  local still=0
  shot "$n-before"
  for _ in $(seq 1 30); do
    sleep 0.5
    shot "$n-rest"
    if cmp -s "$RUN/$n-before.ppm" "$RUN/$n-rest.ppm"; then still=1; break; fi
    mv "$RUN/$n-rest.ppm" "$RUN/$n-before.ppm"
  done
  [ $still = 1 ] || return 0
  wtype "04A1B2C3D4" -k Return 2>>"$RUN/wtype.log"
  for _ in $(seq 1 $((ANSWER_TIMEOUT * 5))); do
    sleep 0.2
    shot "$n-after"
    cmp -s "$RUN/$n-before.ppm" "$RUN/$n-after.ppm" || return 0
  done
  return 1
}

# What a hang looked like, for whoever reads the log of a failed run.
diagnose() {
  echo "    --- threads (name, state, cpu ticks) ---"
  for t in /proc/"$APID"/task/*; do
    [ -r "$t/stat" ] || continue
    awk -v n="$(cat "$t/comm" 2>/dev/null)" '{print "    " n, $3, $14 + $15}' "$t/stat"
  done 2>/dev/null | sort | uniq -c | head -30
  if command -v gdb >/dev/null; then
    echo "    --- main thread ---"
    gdb -p "$APID" -batch -ex "set pagination off" -ex "thread 1" -ex "bt 14" 2>/dev/null |
      grep '^#' | cut -c1-150 | sed 's/^/    /'
  fi
  echo "    --- last lines of the app's output ---"
  tail -8 "$RUN/app.log" | cut -c1-180 | sed 's/^/    /'
}

verdict() { # name, what
  local name=$1 what=$2 fills
  if ! answers "$what"; then
    echo "  HANG      $name: no answer to a card tap within ${ANSWER_TIMEOUT}s ($what)"
    diagnose
    FAILED=$((FAILED + 1))
    return 1
  fi
  sleep 3   # let the scan overlay go before measuring the window
  shot "$what-settled"
  fills=$(frame fills "$RUN/$what-settled.ppm")
  if [ "$fills" = yes ]; then
    echo "  ok        $name: answers, and fills the output ($what)"
  else
    echo "  DEGRADED  $name: answers, but does not fill the output ($what): $fills"
    DEGRADED=$((DEGRADED + 1))
  fi
  return 0
}

scenario() {
  local name=$1 i=$2
  start_compositor "$ROOT/$name-$i"
  case $name in
  late-output)
    # The display is off when the app starts and comes on later.
    wlr-randr --output "$OUT" --off >/dev/null 2>&1
    start_app
    sleep 6
    wlr-randr --output "$OUT" --on --custom-mode "$PANEL" >/dev/null 2>&1
    sleep 1
    if ! first_frame 100; then
      echo "  HANG      $name: nothing on the screen 20s after the output came on"
      diagnose; FAILED=$((FAILED + 1)); stop_all; return
    fi
    sleep 2
    verdict "$name" after
    ;;
  *)
    start_app
    if ! first_frame; then
      echo "  HANG      $name: no first frame within 30s"
      diagnose; FAILED=$((FAILED + 1)); stop_all; return
    fi
    sleep 2
    verdict "$name" start || { stop_all; return; }
    case $name in
    start) ;;
    mode-change)
      wlr-randr --output "$OUT" --custom-mode "$OTHER" >/dev/null 2>&1; sleep 2
      wlr-randr --output "$OUT" --custom-mode "$PANEL" >/dev/null 2>&1; sleep 2
      verdict "$name" after
      ;;
    power-cycle)
      # What the terminal's own screen blanking does (display_power.dart).
      wlopm --off "$OUT" >/dev/null 2>&1; sleep 3
      wlopm --on "$OUT" >/dev/null 2>&1; sleep 2
      verdict "$name" after
      ;;
    output-off-on)
      wlr-randr --output "$OUT" --off >/dev/null 2>&1; sleep 3
      wlr-randr --output "$OUT" --on --custom-mode "$PANEL" >/dev/null 2>&1; sleep 2
      verdict "$name" after
      ;;
    resize-storm)
      for r in $(seq 1 40); do
        if [ $((r % 2)) = 1 ]; then m=$OTHER; else m=$PANEL; fi
        wlr-randr --output "$OUT" --custom-mode "$m" >/dev/null 2>&1
        sleep 0.$((RANDOM % 3 + 1))
      done
      wlr-randr --output "$OUT" --custom-mode "$PANEL" >/dev/null 2>&1; sleep 2
      verdict "$name" after
      ;;
    *) echo "wayland-smoke: unknown scenario $name" >&2; FAILED=$((FAILED + 1)) ;;
    esac
    ;;
  esac
  stop_all
}

trap 'stop_all; [ -z "$KEEP" ] && rm -rf "$ROOT"' EXIT

LABWC_VERSION=$(labwc --version 2>&1 | awk '{print $2; exit}')
echo "wayland-smoke: labwc $LABWC_VERSION, panel $PANEL${CPUS:+, app pinned to cpu $CPUS}"
for name in "${SCENARIOS[@]}"; do
  for i in $(seq 1 "$REPEAT"); do scenario "$name" "$i"; done
done

[ -n "$KEEP" ] && { mkdir -p "$KEEP" && cp -a "$ROOT"/. "$KEEP"/; }
echo "wayland-smoke: $FAILED hung, $DEGRADED degraded"
# The one DEGRADED that is the compositor's doing, said where the log is read.
if [ "$DEGRADED" -gt 0 ] && [ -n "$LABWC_VERSION" ] && [ "$(printf '%s\n' 0.8.1 "$LABWC_VERSION" | sort -V | head -1)" != 0.8.1 ]; then
  echo "wayland-smoke: labwc $LABWC_VERSION is older than 0.8.1 and can leave a window that was slow to resize at its old size (README.md, \"labwc before 0.8.1\")"
fi
[ "$FAILED" -eq 0 ]
