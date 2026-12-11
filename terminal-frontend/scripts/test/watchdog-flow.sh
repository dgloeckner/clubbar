#!/usr/bin/env bash
#
# watchdog-flow.sh — what `clubbar-watchdog.sh` does to a terminal (ADR-0057,
# UC-T16).
#
# The watchdog's claims are mostly about *not* acting: a healthy app, an offline
# app, an app being updated and an app that has been restarted three times
# today must all be left alone, and only an app whose event loop has stopped
# may be killed. The one case that matters most — a real hang — is also the one
# nobody can produce on demand.
#
# So this drives the real script against a sandbox: a fake /proc (uptime, the
# app's stat and threads), a fake runtime directory holding the beat, and a
# `systemctl` and `journalctl` that record what they were asked and pretend.
# Nothing here touches /proc, /opt, or a real systemd.
#
# Time is the monotonic clock of the fake /proc/uptime, so nothing sleeps.
#
# Usage: ./watchdog-flow.sh      (exit 0 = all cases pass)

set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
WATCHDOG="$HERE/../clubbar-watchdog.sh"
SYSTEMD_DIR="$HERE/../systemd"

FAILURES=0
pass() { printf '[ OK ]  %s\n' "$1"; }
fail() { FAILURES=$((FAILURES + 1)); printf '[FAIL]  %s\n' "$1"; }

SANDBOX_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/clubbar-watchdog-test.XXXXXX")"
# TempTree's rule from CLAUDE.md, in shell: delete only the directory this run
# created under the system temp directory. An unset variable would otherwise
# expand to `rm -rf /*`.
cleanup() {
  case "$SANDBOX_ROOT" in
    "${TMPDIR:-/tmp}"/clubbar-watchdog-test.*) rm -rf "$SANDBOX_ROOT" ;;
    *) echo "refusing to clean up '$SANDBOX_ROOT'" >&2 ;;
  esac
}
trap cleanup EXIT

CASE=0
APP_PID=4242
NEW_PID=5151
NOW_UPTIME=10000   # the fake machine has been up this many seconds

# ---------------------------------------------------------------------------
# The sandbox
# ---------------------------------------------------------------------------

setup_case() {
  CASE=$((CASE + 1))
  CASE_DIR="$SANDBOX_ROOT/case-$CASE"
  export CLUBBAR_ROOT="$CASE_DIR/opt"
  export CLUBBAR_DATA_DIR="$CASE_DIR/data"
  export CLUBBAR_PROC="$CASE_DIR/proc"
  export CLUBBAR_RUNTIME_DIR="$CASE_DIR/run"
  export CLUBBAR_UNIT="clubbar-terminal.service"
  export CLUBBAR_UPDATE_UNIT="clubbar-update.service"
  export CLUBBAR_CLK_TCK=100
  export CLUBBAR_WATCHDOG_SAMPLE_SECONDS=0
  unset CLUBBAR_WATCHDOG_SILENCE CLUBBAR_WATCHDOG_MAX_RESTARTS CLUBBAR_HEARTBEAT_TIMEOUT JOURNAL_STREAM
  export FAKE_STATE="$CASE_DIR/systemd-state"
  export SYSTEMCTL_LOG="$CASE_DIR/systemctl.log"

  mkdir -p "$CLUBBAR_ROOT/releases/v1.3.2" "$CLUBBAR_DATA_DIR" "$CLUBBAR_PROC" \
    "$CLUBBAR_RUNTIME_DIR" "$FAKE_STATE"
  : > "$SYSTEMCTL_LOG"
  ln -sfn "$CLUBBAR_ROOT/releases/v1.3.2" "$CLUBBAR_ROOT/current"
  # Swapped long ago: no update window is open.
  touch -h -d '-2 days' "$CLUBBAR_ROOT/current"

  echo active > "$FAKE_STATE/unit"
  echo inactive > "$FAKE_STATE/update"
  echo "$APP_PID" > "$FAKE_STATE/mainpid"
  echo "$NEW_PID" > "$FAKE_STATE/next_pid"

  printf '%s.37 40000.00\n' "$NOW_UPTIME" > "$CLUBBAR_PROC/uptime"
  printf '0.52 0.61 0.58 1/214 %s\n' "$NEW_PID" > "$CLUBBAR_PROC/loadavg"
  printf 'MemTotal:        3884000 kB\nMemAvailable:    2100000 kB\n' > "$CLUBBAR_PROC/meminfo"

  # The app has been running for an hour unless a case says otherwise.
  fake_process "$APP_PID" 3600 S
  printf '{"last_sync_at": null, "unsynced_transactions": 0}\n' > "$CLUBBAR_DATA_DIR/status.json"
}

# fake_process PID AGE_SECONDS STATE — a /proc/<pid> with three threads, the
# shape a Flutter Linux app has (ui, raster, io) in miniature.
fake_process() {
  local pid="$1" age="$2" state="$3"
  local start_ticks=$(( (NOW_UPTIME - age) * CLUBBAR_CLK_TCK ))
  local dir="$CLUBBAR_PROC/$pid"
  rm -rf "$dir"; mkdir -p "$dir/task"
  stat_line() {
    # pid (comm) state ppid … utime(14) stime(15) … starttime(22) …
    printf '%s (%s) %s 1 %s %s 0 -1 4194560 100 0 0 0 %s %s 0 0 20 0 3 0 %s 900000000 50000\n' \
      "$1" "$2" "$3" "$pid" "$pid" "$4" "$5" "$start_ticks"
  }
  stat_line "$pid" "clubbar_termina" "$state" 120000 30000 > "$dir/stat"
  printf 'Name:\tclubbar_termina\nState:\t%s\nThreads:\t3\nVmRSS:\t  412000 kB\n' "$state" > "$dir/status"
  printf '/opt/clubbar-terminal/current/clubbar_terminal\0' > "$dir/cmdline"
  local tid comm
  for tid in "$pid" $((pid + 1)) $((pid + 2)); do
    case "$tid" in
      "$pid") comm="clubbar_termina" ;;
      $((pid + 1))) comm="raster" ;;
      *) comm="io.worker" ;;
    esac
    mkdir -p "$dir/task/$tid"
    stat_line "$tid" "$comm" "$state" 40000 10000 > "$dir/task/$tid/stat"
    printf 'futex_wait_queue' > "$dir/task/$tid/wchan"
  done
}

# write_beat PID UPTIME — what the app's LivenessBeat writes.
write_beat() {
  mkdir -p "$CLUBBAR_RUNTIME_DIR/clubbar-terminal"
  cat > "$CLUBBAR_RUNTIME_DIR/clubbar-terminal/alive.json" <<JSON
{
  "pid": $1,
  "uptime_s": $2,
  "written_at": "2026-12-01T19:04:11.023Z",
  "app_version": "v1.3.2"
}
JSON
}

seed_restarts() {
  mkdir -p "$CLUBBAR_DATA_DIR/watchdog"
  local ago
  for ago in "$@"; do
    echo $(( $(date +%s) - ago )) >> "$CLUBBAR_DATA_DIR/watchdog/restarts"
  done
}

# ---------------------------------------------------------------------------
# The stubs
# ---------------------------------------------------------------------------

STUB_BIN="$SANDBOX_ROOT/bin"
mkdir -p "$STUB_BIN"

cat > "$STUB_BIN/systemctl" <<'STUB'
#!/usr/bin/env bash
# A user manager in miniature. `restart` replaces the app's MainPID with
# $FAKE_STATE/next_pid — set it to the old pid to pretend the restart did not
# produce a fresh process.
echo "$*" >> "$SYSTEMCTL_LOG"
args=" $* "
case "$args" in
  *" is-enabled "*clubbar-watchdog.timer*)
    cat "$FAKE_STATE/timer_enabled" 2>/dev/null || echo enabled; exit 0 ;;
  *" is-active "*clubbar-watchdog.timer*) echo active; exit 0 ;;
  *" show "*MainPID*) cat "$FAKE_STATE/mainpid"; exit 0 ;;
  *" is-active "*"$CLUBBAR_UPDATE_UNIT"*)
    state="$(cat "$FAKE_STATE/update")"; echo "$state"
    [ "$state" = active ] && exit 0 || exit 3 ;;
  *" is-active "*)
    state="$(cat "$FAKE_STATE/unit")"; echo "$state"
    [ "$state" = active ] && exit 0 || exit 3 ;;
  *" restart "*)
    cp "$FAKE_STATE/next_pid" "$FAKE_STATE/mainpid"; exit 0 ;;
esac
exit 0
STUB

cat > "$STUB_BIN/journalctl" <<'STUB'
#!/usr/bin/env bash
# FAKE_JOURNAL_LINES lets a case flood the evidence file.
n="${FAKE_JOURNAL_LINES:-5}"
for ((i = 1; i <= n; i++)); do
  echo "2026-12-01T19:0$((i % 10)):00+0100 ruderbar clubbar_terminal[4242]: line $i of the app's last words"
done
STUB

chmod +x "$STUB_BIN/systemctl" "$STUB_BIN/journalctl"
export PATH="$STUB_BIN:$PATH"

run_watchdog() {
  OUTPUT="$("$WATCHDOG" "$@" 2>&1)"
  STATUS=$?
}

restarted() { grep -q "restart $CLUBBAR_UNIT" "$SYSTEMCTL_LOG"; }

expect_restart() {
  if restarted; then pass "$1"; else fail "$1 (no restart; output: $OUTPUT)"; fi
}

expect_no_restart() {
  if restarted; then fail "$1 (the app was restarted; output: $OUTPUT)"; else pass "$1"; fi
}

expect_status() {
  if [ "$STATUS" = "$1" ]; then pass "$2"; else fail "$2 (exit $STATUS, expected $1)"; fi
}

expect_output() {
  if printf '%s' "$OUTPUT" | grep -qF -- "$1"; then pass "$2"; else fail "$2 — output was: $OUTPUT"; fi
}

expect_silent() {
  if [ -z "$OUTPUT" ]; then pass "$1"; else fail "$1 — output was: $OUTPUT"; fi
}

evidence_files() { ls -1 "$CLUBBAR_DATA_DIR/watchdog"/evidence-*.txt 2>/dev/null; }

# ---------------------------------------------------------------------------
# Leaving a working app alone
# ---------------------------------------------------------------------------

echo "== a working app is left alone =="

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 20))
run_watchdog
expect_status 0 "a fresh beat is not an error"
expect_no_restart "a fresh beat does not restart the app"
expect_silent "a healthy run logs nothing"
if [ -e "$CLUBBAR_DATA_DIR/watchdog" ]; then
  fail "a healthy run wrote to the data directory (flash): $(ls -R "$CLUBBAR_DATA_DIR/watchdog")"
else
  pass "a healthy run writes nothing to the data directory"
fi

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 299))
run_watchdog
expect_no_restart "299 s of silence is still inside the threshold"

setup_case
fake_process "$APP_PID" 120 S           # started two minutes ago, has not beaten yet
run_watchdog
expect_no_restart "a young process with no beat is in its start-up grace"

setup_case
fake_process "$APP_PID" 120 S
write_beat 999 $((NOW_UPTIME - 3000))   # left behind by the previous process
run_watchdog
expect_no_restart "a stale beat of another pid does not condemn a fresh process"

setup_case
echo inactive > "$FAKE_STATE/unit"
run_watchdog
expect_no_restart "an inactive app is systemd's Restart= business, not the watchdog's"
expect_silent "an inactive app is not reported"

setup_case
echo 0 > "$FAKE_STATE/mainpid"
run_watchdog
expect_no_restart "MainPID=0 means no process to judge"

setup_case
rm -rf "${CLUBBAR_PROC:?}/$APP_PID"
run_watchdog
expect_no_restart "a MainPID with no /proc entry (exited between calls) is left alone"

# ---------------------------------------------------------------------------
# A hung app
# ---------------------------------------------------------------------------

echo "== a hung app is restarted, with evidence =="

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_status 0 "a recovered hang exits 0"
expect_restart "400 s of silence restarts the app"
expect_output "clubbar-watchdog: HANG $CLUBBAR_UNIT pid=$APP_PID silent=400s" "the hang is one greppable line"
expect_output "version=v1.3.2" "the HANG line names the installed version"
expect_output "restart=1/3" "the HANG line counts against the bound"
expect_output "clubbar-watchdog: RESTARTED $CLUBBAR_UNIT old_pid=$APP_PID new_pid=$NEW_PID" "the new process is confirmed"
if [ "$(printf '%s\n' "$OUTPUT" | grep -c 'clubbar-watchdog: HANG')" = 1 ]; then
  pass "exactly one HANG line per event"
else
  fail "expected one HANG line — output was: $OUTPUT"
fi
if [ "$(wc -l < "$CLUBBAR_DATA_DIR/watchdog/restarts")" = 1 ]; then
  pass "the restart is recorded for the bound"
else
  fail "restart history: $(cat "$CLUBBAR_DATA_DIR/watchdog/restarts" 2>&1)"
fi
EVIDENCE="$(evidence_files | head -1)"
if [ -n "$EVIDENCE" ]; then pass "an evidence file was written"; else fail "no evidence file"; fi
if grep -n "evidence=$EVIDENCE" <<< "$OUTPUT" >/dev/null; then
  pass "the HANG line names the evidence file"
else
  fail "the HANG line does not name $EVIDENCE — output was: $OUTPUT"
fi
# The evidence must have been written *before* the kill: the restart is the
# last thing the stub log records, and the file names the old process.
for want in "pid: $APP_PID" "version: v1.3.2" "silence: 400s" "VmRSS" \
  "$APP_PID clubbar_termina S" "$((APP_PID + 1)) raster S" "$((APP_PID + 2)) io.worker S" \
  "futex_wait_queue" "line 5 of the app's last words" "\"uptime_s\": $((NOW_UPTIME - 400))" \
  "unsynced_transactions" "MemAvailable" "loadavg"; do
  if grep -qF -- "$want" "$EVIDENCE"; then
    pass "evidence contains '$want'"
  else
    fail "evidence lacks '$want':
$(cat "$EVIDENCE")"
  fi
done

setup_case
fake_process "$APP_PID" 600 S           # hung before it ever wrote a beat
run_watchdog
expect_restart "a process 600 s old that never beat is a start-up hang"
expect_output "silent=600s" "start-up silence is measured from the process start"

setup_case
fake_process "$APP_PID" 3600 T          # the hardware test: kill -STOP
write_beat "$APP_PID" $((NOW_UPTIME - 500))
run_watchdog
expect_restart "a stopped (SIGSTOP) process is restarted"
if grep -qF "$APP_PID clubbar_termina T" "$(evidence_files | head -1)"; then
  pass "the evidence shows the threads stopped (T)"
else
  fail "the evidence does not show state T"
fi

setup_case
write_beat "$APP_PID" $((NOW_UPTIME + 5000))   # uptime from a previous, longer boot
run_watchdog
expect_restart "a beat from the future (previous boot) is ignored"

setup_case
export JOURNAL_STREAM="8:12345"         # systemd sets this when stdout is the journal
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_output "<4>clubbar-watchdog: HANG" "under systemd the HANG line is logged at warning priority"
expect_output "<5>clubbar-watchdog: RESTARTED" "under systemd the RESTARTED line is logged at notice priority"

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 400))
echo "$APP_PID" > "$FAKE_STATE/next_pid"   # the restart did not produce a new process
run_watchdog
expect_status 1 "a restart that leaves the old pid is a failure"
expect_output "clubbar-watchdog: ERROR" "a failed restart is reported"

# A real process, frozen the way the hardware test freezes the app. Only the
# clock is faked — the fake /proc's uptime runs 1000 s ahead of the real one,
# so the process looks 1000 s old — while its stat, threads and wait channels
# are the kernel's own, read through a symlink. This is what catches a parse
# that works on the fixtures above and not on a real /proc/<pid>/stat.
setup_case
# The child must not inherit this suite's EXIT trap — a subshell killed before
# its exec would run it and delete the sandbox — and it is frozen only once it
# *is* `sleep`, so the evidence names a known comm.
( trap - EXIT; exec sleep 600 ) &
REAL_PID=$!
for _ in $(seq 50); do
  [ "$(cat "/proc/$REAL_PID/comm" 2>/dev/null)" = sleep ] && break
  sleep 0.1
done
kill -STOP "$REAL_PID"
rm -rf "${CLUBBAR_PROC:?}/$APP_PID"
ln -s "/proc/$REAL_PID" "$CLUBBAR_PROC/$REAL_PID"
real_up="$(cut -d' ' -f1 /proc/uptime)"
printf '%s 0\n' "$(( ${real_up%%.*} + 1000 ))" > "$CLUBBAR_PROC/uptime"
unset CLUBBAR_CLK_TCK                    # the real one, from getconf
echo "$REAL_PID" > "$FAKE_STATE/mainpid"
run_watchdog
expect_restart "a real SIGSTOPped process with no beat is restarted"
REAL_EVIDENCE="$(evidence_files | head -1)"
if grep -qE "^$REAL_PID sleep T " "$REAL_EVIDENCE"; then
  pass "the evidence reads the real thread as stopped (T)"
else
  fail "real thread state not found:
$(cat "$REAL_EVIDENCE")"
fi
if grep -qE '^process age: (99[0-9]|100[0-9])s$' "$REAL_EVIDENCE"; then
  pass "the real start time is read in the right unit (ticks / CLK_TCK)"
else
  fail "process age is wrong: $(grep 'process age' "$REAL_EVIDENCE")"
fi
kill -CONT "$REAL_PID" 2>/dev/null; kill "$REAL_PID" 2>/dev/null; wait "$REAL_PID" 2>/dev/null

# ---------------------------------------------------------------------------
# The threshold never undercuts the updater's
# ---------------------------------------------------------------------------

echo "== threshold =="

setup_case
export CLUBBAR_WATCHDOG_SILENCE=60
write_beat "$APP_PID" $((NOW_UPTIME - 200))
run_watchdog
expect_no_restart "a threshold configured below 300 s is raised to 300 s"
run_watchdog --status
expect_output "threshold: 300s" "--status reports the clamped threshold"

setup_case
export CLUBBAR_WATCHDOG_SILENCE=900
write_beat "$APP_PID" $((NOW_UPTIME - 600))
run_watchdog
expect_no_restart "a longer threshold is honoured"

# ---------------------------------------------------------------------------
# Standing down for the updater
# ---------------------------------------------------------------------------

echo "== the updater owns the app during an update =="

for state in activating active; do
  setup_case
  echo "$state" > "$FAKE_STATE/update"
  write_beat "$APP_PID" $((NOW_UPTIME - 400))
  run_watchdog
  expect_no_restart "clubbar-update.service $state: stand down"
done

setup_case
touch -h -d '-100 seconds' "$CLUBBAR_ROOT/current"   # swapped 100 s ago
fake_process "$APP_PID" 3600 S
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_no_restart "inside the updater's heartbeat window after a swap: stand down"

setup_case
touch -h -d '-400 seconds' "$CLUBBAR_ROOT/current"
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_restart "after the heartbeat window has closed the watchdog acts again"

# ---------------------------------------------------------------------------
# The restart bound
# ---------------------------------------------------------------------------

echo "== no restart loop =="

setup_case
seed_restarts 3600 7200 10800
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_no_restart "three restarts in 24 h: no fourth"
expect_output "clubbar-watchdog: GAVE UP $CLUBBAR_UNIT pid=$APP_PID" "giving up is one greppable line"
if [ -z "$(evidence_files)" ]; then pass "giving up writes no evidence"; else fail "giving up wrote evidence"; fi
run_watchdog
expect_no_restart "still no restart on the next run"
expect_silent "GAVE UP is logged once, not every minute"

write_beat "$APP_PID" $((NOW_UPTIME - 10))   # somebody fixed it by hand
run_watchdog
if [ -e "$CLUBBAR_DATA_DIR/watchdog/gave-up" ]; then
  fail "a beating app did not clear the GAVE UP marker"
else
  pass "a beating app clears the GAVE UP marker"
fi

setup_case
seed_restarts 90000 100000 200000 3600  # three of them older than 24 h
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_restart "restarts older than 24 h do not count against the bound"
expect_output "restart=2/3" "only restarts inside the window are counted"
if [ "$(wc -l < "$CLUBBAR_DATA_DIR/watchdog/restarts")" = 2 ]; then
  pass "history outside the window is pruned"
else
  fail "history not pruned: $(cat "$CLUBBAR_DATA_DIR/watchdog/restarts")"
fi

setup_case
export CLUBBAR_WATCHDOG_MAX_RESTARTS=1
seed_restarts 60
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
expect_no_restart "the bound is configurable"

setup_case
seed_restarts 60 120 180
touch "$CLUBBAR_DATA_DIR/watchdog/gave-up"
run_watchdog --reset
expect_status 0 "--reset exits 0"
if [ ! -e "$CLUBBAR_DATA_DIR/watchdog/restarts" ] && [ ! -e "$CLUBBAR_DATA_DIR/watchdog/gave-up" ]; then
  pass "--reset clears the history and the marker"
else
  fail "--reset left: $(ls "$CLUBBAR_DATA_DIR/watchdog")"
fi
expect_output "reset" "--reset says what it did"

# ---------------------------------------------------------------------------
# Evidence stays bounded
# ---------------------------------------------------------------------------

echo "== bounded evidence =="

setup_case
mkdir -p "$CLUBBAR_DATA_DIR/watchdog"
for i in $(seq -w 1 12); do
  echo old > "$CLUBBAR_DATA_DIR/watchdog/evidence-20261101T0000${i}Z-pid1.txt"
  touch -d "-$((100 - 10#$i)) minutes" "$CLUBBAR_DATA_DIR/watchdog/evidence-20261101T0000${i}Z-pid1.txt"
done
export FAKE_JOURNAL_LINES=5000
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog
unset FAKE_JOURNAL_LINES
count="$(evidence_files | wc -l)"
if [ "$count" = 10 ]; then pass "no more than ten evidence files are kept"; else fail "$count evidence files kept"; fi
if [ -e "$CLUBBAR_DATA_DIR/watchdog/evidence-20261101T000001Z-pid1.txt" ]; then
  fail "the oldest evidence file survived pruning"
else
  pass "the oldest evidence files are the ones pruned"
fi
newest="$(ls -1t "$CLUBBAR_DATA_DIR/watchdog"/evidence-*.txt | head -1)"
size="$(wc -c < "$newest")"
if [ "$size" -le 65536 ]; then pass "an evidence file is at most 64 KiB ($size bytes)"; else fail "evidence is $size bytes"; fi
if grep -qF "pid: $APP_PID" "$newest"; then
  pass "a truncated evidence file still opens with the header"
else
  fail "the header was lost to truncation"
fi

# ---------------------------------------------------------------------------
# --status, for humans and kiosk-doctor.sh
# ---------------------------------------------------------------------------

echo "== --status =="

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 20))
run_watchdog --status
expect_status 0 "--status exits 0"
expect_output "verdict: healthy" "--status: healthy"
expect_output "silence: 20s" "--status reports the silence"
expect_no_restart "--status never restarts"

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog --status
expect_output "verdict: hung" "--status: hung"
expect_no_restart "--status on a hung app changes nothing"
if [ -e "$CLUBBAR_DATA_DIR/watchdog" ]; then fail "--status wrote to the data directory"; else pass "--status writes nothing"; fi

setup_case
echo activating > "$FAKE_STATE/update"
run_watchdog --status
expect_output "verdict: standing down" "--status: standing down for the updater"

setup_case
seed_restarts 60 120 180
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_watchdog --status
expect_output "verdict: gave up" "--status: gave up"
expect_output "restarts (24h): 3/3" "--status counts the restarts"

setup_case
rm -rf "$CLUBBAR_RUNTIME_DIR/clubbar-terminal"
fake_process "$APP_PID" 30 S
run_watchdog --status
expect_output "beat: none" "--status says when there is no beat"

# ---------------------------------------------------------------------------
# kiosk-doctor.sh reads the same verdict
# ---------------------------------------------------------------------------
# The whole doctor runs here; most of its other probes find nothing in a CI
# container, so only the lines of its "Hang watchdog" section are asserted.

echo "== kiosk-doctor.sh =="

DOCTOR="$HERE/../kiosk-doctor.sh"
run_doctor() { OUTPUT="$(HOME="$CASE_DIR/home" bash "$DOCTOR" 2>&1 | sed -n '/== Hang watchdog ==/,/== config.json ==/p')"; }

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 20))
run_doctor
expect_output "[ OK ]   clubbar-watchdog.timer enabled and active" "doctor: timer installed"
expect_output "[ OK ]   the app is beating (20s since the last beat)" "doctor: a beating app is OK"

setup_case
echo not-found > "$FAKE_STATE/timer_enabled"
write_beat "$APP_PID" $((NOW_UPTIME - 20))
run_doctor
expect_output "[FAIL]   clubbar-watchdog.timer is not installed" "doctor: a terminal without the timer is a FAIL"

setup_case
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_doctor
expect_output "[FAIL]   the app has not beaten for 400s" "doctor: a hung app is a FAIL"
expect_no_restart "doctor never restarts anything"

setup_case
seed_restarts 60 120 180
write_beat "$APP_PID" $((NOW_UPTIME - 400))
run_doctor
expect_output "[FAIL]   the watchdog gave up" "doctor: a watchdog that gave up is a FAIL"
expect_output "restarted the app 3 time(s)" "doctor: recent restarts are reported"

setup_case
fake_process "$APP_PID" 60 S
run_doctor
expect_output "[WARN]   the app writes no liveness beat" "doctor: no beat at all is a warning"

# ---------------------------------------------------------------------------
# The units
# ---------------------------------------------------------------------------

echo "== units =="

SERVICE="$SYSTEMD_DIR/clubbar-watchdog.service"
TIMER="$SYSTEMD_DIR/clubbar-watchdog.timer"

check_unit() {
  if grep -qE "$2" "$1"; then pass "$3"; else fail "$3 ($(basename "$1") lacks /$2/)"; fi
}

check_unit "$SERVICE" '^ExecStart=/opt/clubbar-terminal/current/scripts/clubbar-watchdog\.sh$' "the service runs the script from the current slot"
check_unit "$SERVICE" '^ConditionPathExists=/opt/clubbar-terminal/current/scripts/clubbar-watchdog\.sh$' "an older slot without the script skips the service"
check_unit "$SERVICE" '^Type=oneshot$' "the service is a oneshot"
check_unit "$SERVICE" '^LogLevelMax=notice$' "systemd's per-minute info lines stay out of the persistent journal"
check_unit "$SERVICE" '^SyslogIdentifier=clubbar-watchdog$' "the journal identifier is clubbar-watchdog"
check_unit "$TIMER" '^OnUnitActiveSec=1min$' "the timer fires every minute"
check_unit "$TIMER" '^OnBootSec=' "the timer starts after boot"
check_unit "$TIMER" '^WantedBy=timers\.target$' "the timer is enabled into timers.target"

if command -v systemd-analyze >/dev/null 2>&1; then
  # Verify against a copy whose ExecStart exists, so the only complaints left
  # are about the units themselves.
  UNIT_COPY="$SANDBOX_ROOT/units"
  mkdir -p "$UNIT_COPY"
  sed "s#/opt/clubbar-terminal/current/scripts/clubbar-watchdog.sh#$WATCHDOG#" "$SERVICE" > "$UNIT_COPY/clubbar-watchdog.service"
  cp "$TIMER" "$UNIT_COPY/"
  if verify="$(cd "$UNIT_COPY" && systemd-analyze verify --man=no ./clubbar-watchdog.service ./clubbar-watchdog.timer 2>&1)"; then
    pass "systemd-analyze verify accepts both units"
  else
    fail "systemd-analyze verify: $verify"
  fi
fi

echo
if [ "$FAILURES" -gt 0 ]; then
  echo "$FAILURES case(s) failed"
  exit 1
fi
echo "all cases passed"
