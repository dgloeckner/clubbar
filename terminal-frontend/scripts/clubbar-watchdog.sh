#!/usr/bin/env bash
#
# clubbar-watchdog.sh — restart a terminal app that is alive but no longer
# running, and leave evidence first (ADR-0057, UC-T16).
#
# systemd's Restart=always recovers an app that *exits*. On 2026-11-30 two
# releases did not exit: the process stayed at ~55 % CPU, logged nothing and
# never synced (flutter/flutter#196529), and systemd called it "active". This
# script is run every minute by clubbar-watchdog.timer and fills that gap.
#
# The signal is the app's liveness beat, alive.json in $XDG_RUNTIME_DIR, which
# a Dart timer rewrites every 30 s — *not* status.json, which an offline
# terminal never writes. Time is /proc/uptime (monotonic), never the wall
# clock: a Pi has no RTC, and an NTP jump must not read as hours of silence.
#
# Most runs decide not to act, and say nothing:
#   - the app is not active               → systemd's Restart= owns it
#   - the updater is running, or swapped   → the updater owns it (ADR-0054)
#     `current` less than 300 s ago
#   - the app beat within the threshold    → healthy (offline included)
#   - 3 watchdog restarts in the last 24 h → GAVE UP, logged once
# Otherwise: write an evidence file, log one HANG line, restart the unit and
# confirm a new MainPID.
#
# A healthy run writes nothing to disk; the SD card / SSD is only touched when
# there is a hang to record.
#
# Usage:
#   clubbar-watchdog.sh            # one check (what the timer calls)
#   clubbar-watchdog.sh --status   # what it sees and would decide; changes nothing
#   clubbar-watchdog.sh --reset    # forget the restart history and a GAVE UP
#
# Environment (all optional, for testing and odd installs):
#   CLUBBAR_ROOT                    install root           (default /opt/clubbar-terminal)
#   CLUBBAR_DATA_DIR                app data directory     (default the Linux app-support path)
#   CLUBBAR_RUNTIME_DIR             where the beat lives   (default $XDG_RUNTIME_DIR)
#   CLUBBAR_UNIT                    app unit               (default clubbar-terminal.service)
#   CLUBBAR_UPDATE_UNIT             updater unit           (default clubbar-update.service)
#   CLUBBAR_WATCHDOG_SILENCE        seconds without a beat (default 300, never lower)
#   CLUBBAR_HEARTBEAT_TIMEOUT       the updater's window after a swap (default 300)
#   CLUBBAR_WATCHDOG_MAX_RESTARTS   restarts per 24 h      (default 3)
#   CLUBBAR_WATCHDOG_SAMPLE_SECONDS CPU sample for evidence (default 3)
#   CLUBBAR_PROC                    procfs                 (default /proc)
#   CLUBBAR_CLK_TCK                 clock ticks per second (default getconf CLK_TCK)
#
# Journal lines (identifier clubbar-watchdog), one per event:
#   HANG …  RESTARTED …  GAVE UP …  ERROR …
# Find them with:  journalctl --user -t clubbar-watchdog
#
# Exit codes:
#   0  nothing to do, a stand-down, a gave-up, or a restart that produced a new process
#   1  a restart was attempted and did not produce a new process
#   2  bad arguments

set -uo pipefail

ROOT="${CLUBBAR_ROOT:-/opt/clubbar-terminal}"
DATA_DIR="${CLUBBAR_DATA_DIR:-$HOME/.local/share/de.clubbar.clubbar_terminal}"
RUNTIME_DIR="${CLUBBAR_RUNTIME_DIR:-${XDG_RUNTIME_DIR:-/run/user/$(id -u)}}"
UNIT="${CLUBBAR_UNIT:-clubbar-terminal.service}"
UPDATE_UNIT="${CLUBBAR_UPDATE_UNIT:-clubbar-update.service}"
PROC="${CLUBBAR_PROC:-/proc}"
SWAP_WINDOW="${CLUBBAR_HEARTBEAT_TIMEOUT:-300}"
MAX_RESTARTS="${CLUBBAR_WATCHDOG_MAX_RESTARTS:-3}"
SAMPLE_SECONDS="${CLUBBAR_WATCHDOG_SAMPLE_SECONDS:-3}"
CLK_TCK="${CLUBBAR_CLK_TCK:-$(getconf CLK_TCK 2>/dev/null || echo 100)}"

# The floor is the updater's window (ADR-0054): the two watchers must never
# disagree about how long an app may be quiet. A lower setting is raised, not
# refused, so a typo cannot switch the watchdog off.
FLOOR=300
SILENCE_LIMIT="${CLUBBAR_WATCHDOG_SILENCE:-$FLOOR}"
[[ "$SILENCE_LIMIT" =~ ^[0-9]+$ ]] || SILENCE_LIMIT=$FLOOR
[ "$SILENCE_LIMIT" -lt "$FLOOR" ] && SILENCE_LIMIT=$FLOOR

WINDOW=86400
CURRENT="$ROOT/current"
BEAT_FILE="$RUNTIME_DIR/clubbar-terminal/alive.json"
STATUS_FILE="$DATA_DIR/status.json"
ERROR_LOG="$DATA_DIR/logs/error.log"
STATE_DIR="$DATA_DIR/watchdog"
RESTARTS="$STATE_DIR/restarts"
GAVE_UP="$STATE_DIR/gave-up"
EVIDENCE_MAX_BYTES=65536
EVIDENCE_KEEP=10

MODE=run
for arg in "$@"; do
  case "$arg" in
    --status) MODE=status ;;
    --reset) MODE=reset ;;
    -h|--help) sed -n '2,52p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done

# Under systemd, stdout is the journal ($JOURNAL_STREAM is set) and a <N>
# prefix sets the priority. The event lines must be above `info`, because the
# unit's LogLevelMax=notice drops info — that is what keeps systemd's own
# "Starting…/Finished…" lines out of the persistent journal every minute.
emit() {
  local priority="$1" line="$2"
  if [ -n "${JOURNAL_STREAM:-}" ]; then
    printf '<%s>clubbar-watchdog: %s\n' "$priority" "$line"
  else
    printf 'clubbar-watchdog: %s\n' "$line"
  fi
}

# ---------------------------------------------------------------------------
# Reading things
# ---------------------------------------------------------------------------

# The same per-key sed clubbar-update.sh uses; jq is not on a stock Pi image.
json_number() {
  local file="$1" key="$2"
  [ -f "$file" ] || return 0
  sed -n "s/.*\"$key\"[[:space:]]*:[[:space:]]*\(-\{0,1\}[0-9][0-9]*\).*/\1/p" "$file" | head -1
}

# Whole seconds since boot.
uptime_now() {
  local up
  up="$(cut -d' ' -f1 "$PROC/uptime" 2>/dev/null)"
  echo "${up%%.*}"
}

# Fields of /proc/<pid>/stat after the comm, which may itself hold spaces and
# parentheses: everything after the *last* ") ". Index 0 is field 3 (state).
stat_fields() {
  local line
  line="$(cat "$1" 2>/dev/null)" || return 1
  echo "${line##*) }"
}

stat_comm() {
  local line
  line="$(cat "$1" 2>/dev/null)" || return 1
  line="${line#*(}"
  echo "${line%)*}"
}

# Seconds since boot at which the process started (field 22, in clock ticks).
process_start() {
  local -a f
  read -r -a f <<< "$(stat_fields "$PROC/$1/stat")" || return 1
  [[ "${f[19]:-}" =~ ^[0-9]+$ ]] || return 1
  echo $(( f[19] / CLK_TCK ))
}

# utime + stime, in clock ticks (fields 14 and 15).
cpu_ticks() {
  local -a f
  read -r -a f <<< "$(stat_fields "$1")" || return 1
  echo $(( ${f[11]:-0} + ${f[12]:-0} ))
}

installed_version() {
  [ -L "$CURRENT" ] && basename "$(readlink -f "$CURRENT")" || echo unknown
}

unit_state() { systemctl --user is-active "$1" 2>/dev/null | head -1; }

main_pid() {
  local pid
  pid="$(systemctl --user show -p MainPID --value "$UNIT" 2>/dev/null | head -1)"
  [[ "$pid" =~ ^[0-9]+$ ]] && echo "$pid" || echo 0
}

# Restarts recorded inside the window, one epoch per line.
restarts_in_window() {
  local now cutoff
  now="$(date +%s)"; cutoff=$((now - WINDOW))
  [ -f "$RESTARTS" ] || return 0
  awk -v c="$cutoff" '$1 ~ /^[0-9]+$/ && $1 > c' "$RESTARTS"
}

# ---------------------------------------------------------------------------
# --reset
# ---------------------------------------------------------------------------

if [ "$MODE" = reset ]; then
  rm -f "$RESTARTS" "$GAVE_UP"
  emit 5 "reset: restart history and GAVE UP marker cleared"
  exit 0
fi

# ---------------------------------------------------------------------------
# What is there to judge?
# ---------------------------------------------------------------------------

APP_STATE="$(unit_state "$UNIT")"
PID="$(main_pid)"
UPDATE_STATE="$(unit_state "$UPDATE_UNIT")"
NOW_UP="$(uptime_now)"
NOW_WALL="$(date +%s)"

VERDICT=""
REASON=""
SILENCE=""
BEAT_DESC="none"
SWAP_AGE=""

if [ "$APP_STATE" != active ] || [ "$PID" = 0 ] || [ ! -d "$PROC/$PID" ]; then
  VERDICT="not running"
  REASON="$UNIT is ${APP_STATE:-unknown} (MainPID=$PID); systemd's Restart= owns an app that exited"
fi

# The updater owns the app while it runs and during its heartbeat window
# after a swap. The window is measured from the `current` symlink's own mtime
# (stat without -L), which covers a clubbar-update.sh run by hand as well.
if [ -z "$VERDICT" ]; then
  case "$UPDATE_STATE" in
    activating|active|reloading|deactivating)
      VERDICT="standing down"
      REASON="$UPDATE_UNIT is $UPDATE_STATE" ;;
  esac
fi
if [ -L "$CURRENT" ]; then
  swapped_at="$(stat -c %Y "$CURRENT" 2>/dev/null || echo 0)"
  SWAP_AGE=$((NOW_WALL - swapped_at))
  if [ -z "$VERDICT" ] && [ "$SWAP_AGE" -ge 0 ] && [ "$SWAP_AGE" -lt "$SWAP_WINDOW" ]; then
    VERDICT="standing down"
    REASON="current was swapped ${SWAP_AGE}s ago, inside the updater's ${SWAP_WINDOW}s window"
  fi
fi

if [ -z "$VERDICT" ]; then
  if ! [[ "$NOW_UP" =~ ^[0-9]+$ ]] || ! START_UP="$(process_start "$PID")"; then
    # Without a clock there is no silence to measure, and guessing is how a
    # watchdog kills a healthy till.
    VERDICT="not running"
    REASON="cannot read $PROC/uptime or $PROC/$PID/stat"
  else
    # A beat counts only for this process and only if it is not from the
    # future (a previous, longer boot). Otherwise silence runs from the start
    # of the process — which is both the start-up grace and the way a hang
    # before the first beat is caught.
    REFERENCE="$START_UP"
    beat_pid="$(json_number "$BEAT_FILE" pid)"
    beat_up="$(json_number "$BEAT_FILE" uptime_s)"
    if [ -n "$beat_pid" ] && [ -n "$beat_up" ]; then
      if [ "$beat_pid" = "$PID" ] && [ "$beat_up" -le "$NOW_UP" ] && [ "$beat_up" -ge "$START_UP" ]; then
        REFERENCE="$beat_up"
        BEAT_DESC="pid $beat_pid, $((NOW_UP - beat_up))s ago"
      else
        BEAT_DESC="ignored (pid $beat_pid, uptime $beat_up — not this process)"
      fi
    fi
    SILENCE=$((NOW_UP - REFERENCE))

    if [ "$SILENCE" -le "$SILENCE_LIMIT" ]; then
      VERDICT="healthy"
    else
      COUNT="$(restarts_in_window | wc -l | tr -d ' ')"
      if [ "$COUNT" -ge "$MAX_RESTARTS" ]; then
        VERDICT="gave up"
        REASON="$COUNT watchdog restarts in the last 24h"
      else
        VERDICT="hung"
      fi
    fi
  fi
fi

# ---------------------------------------------------------------------------
# --status
# ---------------------------------------------------------------------------

if [ "$MODE" = status ]; then
  # One "key: value" per line, so kiosk-doctor.sh and a person can grep it.
  echo "app: $UNIT ${APP_STATE:-unknown}, MainPID=$PID"
  echo "installed: $(installed_version)"
  echo "updater: $UPDATE_UNIT ${UPDATE_STATE:-unknown}"
  if [ -n "$SWAP_AGE" ]; then echo "swapped: ${SWAP_AGE}s ago (window ${SWAP_WINDOW}s)"; else echo "swapped: n/a"; fi
  echo "beat: $BEAT_DESC ($BEAT_FILE)"
  if [ -n "$SILENCE" ]; then echo "silence: ${SILENCE}s"; else echo "silence: n/a"; fi
  echo "threshold: ${SILENCE_LIMIT}s"
  echo "restarts (24h): $(restarts_in_window | wc -l | tr -d ' ')/$MAX_RESTARTS"
  echo "gave up: $([ -e "$GAVE_UP" ] && echo yes || echo no)"
  echo "evidence: $(ls -1 "$STATE_DIR"/evidence-*.txt 2>/dev/null | wc -l | tr -d ' ') file(s) in $STATE_DIR"
  echo "verdict: $VERDICT${REASON:+ — $REASON}"
  exit 0
fi

# ---------------------------------------------------------------------------
# The quiet outcomes
# ---------------------------------------------------------------------------

case "$VERDICT" in
  "not running"|"standing down")
    exit 0 ;;
  healthy)
    # The app beats again — by itself or because somebody restarted it — so a
    # later hang deserves its own GAVE UP line. The only write on a healthy
    # run, and only when that marker exists.
    [ -e "$GAVE_UP" ] && rm -f "$GAVE_UP"
    exit 0 ;;
  "gave up")
    if [ ! -e "$GAVE_UP" ]; then
      mkdir -p "$STATE_DIR" && date -u +%Y-%m-%dT%H:%M:%SZ > "$GAVE_UP"
      emit 3 "GAVE UP $UNIT pid=$PID silent=${SILENCE}s version=$(installed_version) — $REASON; not restarting again until the oldest is 24h old or 'clubbar-watchdog.sh --reset'"
    fi
    exit 0 ;;
esac

# ---------------------------------------------------------------------------
# Evidence, before the kill
# ---------------------------------------------------------------------------
# Everything here comes from /proc and journalctl: nothing is installed on a
# Pi. What it is for is telling the next hang apart from the last one — which
# thread is spinning (CPU per thread over a short sample), which are asleep
# and where (state and wait channel), and what the app said last.

mkdir -p "$STATE_DIR"
EVIDENCE="$STATE_DIR/evidence-$(date -u +%Y%m%dT%H%M%SZ)-pid$PID.txt"

thread_table() {
  local before="$1" t tid comm state ticks delta wchan pct
  # One thread per line, space-separated: grep-able, and awk-able by a person.
  echo "tid comm state cpu_ticks cpu% wchan"
  for t in "$PROC/$PID"/task/*; do
    [ -d "$t" ] || continue
    tid="${t##*/}"
    comm="$(stat_comm "$t/stat")" || continue
    state="$(stat_fields "$t/stat" | cut -d' ' -f1)"
    ticks="$(cpu_ticks "$t/stat")" || ticks=0
    pct="n/a"
    if [ "$SAMPLE_SECONDS" -gt 0 ]; then
      delta=$(( ticks - $(awk -v t="$tid" '$1 == t { print $2; found=1 } END { if (!found) print 0 }' "$before") ))
      pct=$(( delta * 100 / (CLK_TCK * SAMPLE_SECONDS) ))
    fi
    wchan="$(tr -d '\0' < "$t/wchan" 2>/dev/null)"
    echo "$tid $comm $state $ticks $pct ${wchan:--}"
  done
}

collect_evidence() {
  local age total before t
  age=$((NOW_UP - START_UP))
  total="$(cpu_ticks "$PROC/$PID/stat" 2>/dev/null || echo 0)"

  echo "Club Bar terminal watchdog evidence (ADR-0057)"
  echo "time: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "host: $(hostname 2>/dev/null || echo unknown)"
  echo "unit: $UNIT"
  echo "pid: $PID"
  echo "version: $(installed_version)"
  echo "silence: ${SILENCE}s (threshold ${SILENCE_LIMIT}s)"
  echo "beat: $BEAT_DESC"
  echo "process age: ${age}s"
  [ "$age" -gt 0 ] && echo "cpu lifetime: $(( total * 100 / (CLK_TCK * age) ))% of one core ($total ticks)"
  echo "loadavg: $(cat "$PROC/loadavg" 2>/dev/null)"
  grep -E '^(MemTotal|MemAvailable):' "$PROC/meminfo" 2>/dev/null

  echo; echo "== threads (cpu% over ${SAMPLE_SECONDS}s) =="
  before="$(mktemp "${TMPDIR:-/tmp}/clubbar-watchdog.XXXXXX")"
  for t in "$PROC/$PID"/task/*; do
    [ -d "$t" ] && echo "${t##*/} $(cpu_ticks "$t/stat" 2>/dev/null || echo 0)"
  done > "$before"
  [ "$SAMPLE_SECONDS" -gt 0 ] && sleep "$SAMPLE_SECONDS"
  thread_table "$before"
  rm -f "$before"

  echo; echo "== $PROC/$PID/status =="
  cat "$PROC/$PID/status" 2>/dev/null
  echo; echo "== cmdline =="
  tr '\0' ' ' < "$PROC/$PID/cmdline" 2>/dev/null; echo

  echo; echo "== beat ($BEAT_FILE) =="
  cat "$BEAT_FILE" 2>/dev/null || echo "(none)"
  echo; echo "== status.json =="
  cat "$STATUS_FILE" 2>/dev/null || echo "(none)"

  echo; echo "== error.log (last 30 lines) =="
  tail -n 30 "$ERROR_LOG" 2>/dev/null || echo "(none)"

  echo; echo "== journal: $UNIT (last 80 lines) =="
  journalctl --user -u "$UNIT" -n 80 --no-pager -o short-iso 2>&1
}

# Truncated, not refused: the header comes first, so a flooded journal costs
# the tail of the file and never the part that names the process.
collect_evidence 2>&1 | head -c "$EVIDENCE_MAX_BYTES" > "$EVIDENCE"

ls -1t "$STATE_DIR"/evidence-*.txt 2>/dev/null | tail -n +$((EVIDENCE_KEEP + 1)) | while read -r old; do
  rm -f "$old"
done

# Record the restart before attempting it: a restart that hangs this script
# still counts against the bound.
{ restarts_in_window; echo "$NOW_WALL"; } > "$RESTARTS.new" && mv -f "$RESTARTS.new" "$RESTARTS"
N="$(wc -l < "$RESTARTS" | tr -d ' ')"

emit 4 "HANG $UNIT pid=$PID silent=${SILENCE}s version=$(installed_version) restart=$N/$MAX_RESTARTS evidence=$EVIDENCE"

# ---------------------------------------------------------------------------
# Recovery
# ---------------------------------------------------------------------------
# systemd stops the unit with SIGTERM followed by SIGCONT — so a process frozen
# with SIGSTOP receives the SIGTERM — and SIGKILL after TimeoutStopSec. Neither
# the Flutter runner nor the app handles SIGTERM, so its default action ends a
# deadlocked process at once. `restart` returns when the new process has been
# started.

systemctl --user restart "$UNIT"
RC=$?
NEW_PID="$(main_pid)"

if [ "$RC" = 0 ] && [ "$NEW_PID" != 0 ] && [ "$NEW_PID" != "$PID" ]; then
  emit 5 "RESTARTED $UNIT old_pid=$PID new_pid=$NEW_PID"
  exit 0
fi

emit 3 "ERROR $UNIT restart did not produce a new process (systemctl exit $RC, old_pid=$PID, MainPID now $NEW_PID)"
exit 1
