# Terminal Hang Watchdog

**Status**: M0–M4 done and verified locally; **M5 (hardware test on the Pi) pending** — nothing is released before it passes.
**Design**: ADR-0057 (new, Accepted), builds on ADR-0054
**Use cases**: UC-T16 (new), UC-T15 (unchanged — the watchdog stands down for it)
**Branch**: `claude/quirky-franklin-h9wszc`

---

## What this buys

On 2026-11-30 two releases (v1.2.0, v1.3.1) hung on the production Pi: the app
process stayed alive at ~55 % CPU, logged nothing and never synced
(flutter/flutter#196529). Both were caught only because they hung inside the
updater's 300 s heartbeat window and were rolled back. **Outside that window
nothing watches the app**: `Restart=always` only fires when the process exits,
and a hung process has not exited, so the till stays dead until a person
restarts it.

**After this plan** a terminal whose Dart event loop has stopped is noticed
within about six minutes, the evidence a person would have wanted is written
to disk, and the app is restarted — at most three times a day, each restart one
greppable journal line.

**Not contained here**:

- surfacing a watchdog restart on the admin panel's Terminals page. That is an
  owner decision (raised in the PR), not built;
- a hang in which the Dart event loop keeps running and only the renderer is
  stuck (frozen pixels, live timers). The incident was not that shape; see
  ADR-0057 *What this does not catch*;
- any change to `FLUTTER_VERSION`, `window_manager`, or the app's window code.

---

## Finding: `status.json` is not a liveness signal

The brief proposed a stale `written_at` in `status.json` as the hang signal, on
the premise that it is rewritten after every sync cycle, failed ones included.
Read against the code, it is not:

| Situation | Is `status.json` written? | Why (code) |
|---|---|---|
| Online, healthy | every **~120 s**, not 60 s | `SyncProvider` ticks every 60 s, but `isSyncNeeded()` requires *strictly more* than 60 s since the last success, and the last success is stamped at the *end* of the previous cycle — so every other tick is skipped |
| Health check passes, sync fails | every 60 s | `setLastSyncTime` only runs on success, so every tick is "needed" |
| **Backend unreachable (offline)** | **never** | `_runSyncCycle()` returns after the failed `checkHealth()`; `syncAll()` — whose `finally` writes the heartbeat — is never called |
| Pairing mismatch (ADR-0035) | never | returns before `syncAll()` |
| Before the idle screen's first frame | never | `startBackgroundSync()` is a post-frame callback of `IdleWaitingScreen` |
| Screen blanked | as above | Dart timers do not depend on vsync, so blanking changes nothing |

A watchdog reading it would restart every **offline** terminal every few
minutes — the commonest state of a club till, and precisely the one the brief
says must not be mistaken for a hang. It would also miss a hang before the
first frame. So the plan adds a **dedicated liveness beat** (M1), and
`status.json` keeps its one job: telling the updater whether a sync round-trip
succeeded and whether sales are waiting.

---

## Decisions taken (pending approval in ADR-0057)

| # | Decision | Consequence |
|---|---|---|
| 1 | **Timer + script, not `WatchdogSec=` + `sd_notify`** | Reuses the ADR-0054 file handshake, testable in shell like the updater, no native code in the startup path, and room for evidence and a restart bound that systemd's watchdog does not offer |
| 2 | **A dedicated beat**: `alive.json`, written every 30 s by a Dart `Timer.periodic` started in `main()` before anything else, synchronously, to `$XDG_RUNTIME_DIR/clubbar-terminal/` (tmpfs in RAM; **never** a disk fallback) | Independent of network, sync, screens and blanking. No flash wear; cleared at boot |
| 3 | **Monotonic time**: the beat carries `uptime_s` from `/proc/uptime` and the app's `pid`; the watchdog compares against its own `/proc/uptime` and the process's start time | Immune to NTP jumps on a Pi without RTC. A beat from a previous process or boot is ignored, and a fresh process gets the full threshold as start-up grace |
| 4 | **Threshold 300 s, and never below it** (clamped). Timer every 60 s | Detection ≈ 5–6 min. Never undercuts the updater's 300 s |
| 5 | **Stand down** while `clubbar-update.service` is activating/active, and for 300 s after the `current` symlink changed | The updater owns the app during an update, including a hand-run `clubbar-update.sh` |
| 6 | **Restart bound: 3 per rolling 24 h**, kept on disk; on reaching it, one `GAVE UP` line and silence until the window frees a slot or `--reset` | A deterministic hang cannot become a restart loop; a sporadic one is still recovered |
| 7 | **Evidence before the kill**, from `/proc` and `journalctl` only, into `<data dir>/watchdog/evidence-*.txt`, ≤ 64 KiB each, newest 10 kept | Bounded and durable, nothing installed |
| 7a | **No flash writes on a healthy run** (owner, 2026-12-01: "writing to SSD regularly makes it age"): the beat lives in tmpfs, a healthy watchdog run writes no file, and `LogLevelMax=notice` keeps systemd's per-minute Starting/Finished lines out of the persistent journal | Disk is written only on an actual hang |
| 8 | **Recovery is `systemctl --user restart`**; the result is verified by a new `MainPID` | systemd sends SIGTERM + SIGCONT, then SIGKILL after `TimeoutStopSec` — a stopped or deadlocked process dies either way |

---

## Milestones

### M0 — Design approved

- [x] Plan written, `status.json` cadence analysed (above)
- [x] ADR-0057 drafted (*Proposed*)
- [x] UC-T16 drafted
- [x] Owner approved ADR-0057 and UC-T16 (2026-12-01), after adding decision 7a (no flash writes on a healthy run)

### M1 — The app writes a liveness beat

- [x] `test/services/liveness_beat_test.dart` first: writes `pid`, `uptime_s`,
      `written_at`, `app_version`; atomic (tmp + rename); a repeated tick
      rewrites; a write failure never throws; the directory is
      `XDG_RUNTIME_DIR`, else `/run/user/<uid>`, else no beat — never a disk
- [x] `lib/services/liveness_beat.dart`, started in `main()` right after
      `WidgetsFlutterBinding.ensureInitialized()`
- **Verify**: `flutter test test/services/liveness_beat_test.dart`, `flutter analyze`

### M2 — The watchdog script, test-first

- [x] `scripts/test/watchdog-flow.sh`: a table of cases against a fake `/proc`,
      a stub `systemctl` and a stub `journalctl` (see UC-T16 acceptance
      criteria for the list)
- [x] `scripts/clubbar-watchdog.sh` (`set -uo pipefail`, no `jq`), modes:
      run, `--status`, `--reset`
- **Verify**: `bash scripts/test/watchdog-flow.sh` — all cases `[ OK ]`

### M3 — Units, shipping, CI

- [x] `scripts/systemd/clubbar-watchdog.{service,timer}` (user units,
      `ConditionPathExists` on the script so an older slot skips cleanly)
- [x] `test-updater` job runs `watchdog-flow.sh`
- [x] Bundle step already copies `scripts/*.sh` and `scripts/systemd/` — confirm
- **Verify**: `systemd-analyze verify` on the unit files (where available), CI green

### M4 — Docs and the doctor

- [x] `INSTALL.md` §4: install the timer; the one-off step for existing terminals
- [x] `docs/runbook-terminal-pi.md`: reading a watchdog restart and its evidence;
      `--reset`
- [x] `kiosk-doctor.sh`: timer enabled/active, beat fresh, recent restarts, gave-up
- [x] `scripts/README.md`
- **Verify**: `bash -n` on every changed script; the doctor's new section run
      against the sandbox in `watchdog-flow.sh` (its `kiosk-doctor.sh` cases)

### M5 — Hardware test on the Pi (owner, through Raspberry Pi Connect)

- [ ] Beat present and moving; a healthy watchdog run logs nothing
- [ ] Freeze with `kill -STOP` → `HANG` line, evidence file, `RESTARTED` with a new pid
- [ ] Stands down while `clubbar-update.service` runs (a `sleep` drop-in)
- [ ] Stands down inside the window after a swap (`touch -h current`)
- [ ] Fourth hang in 24 h → one `GAVE UP` line, no restart; `--reset` clears it
- [ ] Back on v1.3.2, the service is skipped by its condition
- **Nothing is released from this branch until M5 has passed on the Pi.**

All commands run as `dg`, without sudo, in a Raspberry Pi Connect shell. Do it
with the bar **closed**. About 45 minutes, most of it waiting. Paste the output
of every block marked **(paste)**.

**0. Preconditions (paste).** Nothing waiting to sync, and the terminal on v1.3.2:

```bash
cat ~/.local/share/de.clubbar.clubbar_terminal/status.json
/opt/clubbar-terminal/current/scripts/clubbar-update.sh --status
```

**1. Install this branch's build in a slot of its own.** The PR's *Build* run
uploads `clubbar-terminal-linux-arm64-dev-<sha>.tar.gz` (a zip holding the
tarball and its `.sha256`). The repository is public, so nightly.link serves the
artifact without a GitHub login; `RUN` and `SHA` are in the PR description.
v1.3.2 and this build share the database schema (no change under
`lib/database/` since v1.3.0), so no migration runs; the copy is a precaution.

```bash
RUN=<run id>; SHA=<commit sha>
T=clubbar-terminal-linux-arm64-dev-$SHA.tar.gz
mkdir -p ~/wd && cd ~/wd
curl -fL -o wd.zip "https://nightly.link/dgloeckner/clubbar/actions/runs/$RUN/$T.zip"
python3 -m zipfile -e wd.zip . && sha256sum -c "$T.sha256"
mkdir -p /opt/clubbar-terminal/releases/dev-$SHA
tar -xzf "$T" -C /opt/clubbar-terminal/releases/dev-$SHA
cp -a ~/.local/share/de.clubbar.clubbar_terminal/clubbar_terminal.db ~/wd/pre-test.db
systemctl --user stop clubbar-terminal.service
cd /opt/clubbar-terminal && ln -sfn "$PWD/releases/dev-$SHA" .current.new && mv -Tf .current.new current
systemctl --user start clubbar-terminal.service
```

While a `dev-…` slot is current, tonight's updater refuses with "not a release
tag" and changes nothing — intended.

**2. Install the timer.** The one-off step every terminal will need:

```bash
mkdir -p ~/.config/systemd/user
cp /opt/clubbar-terminal/current/scripts/systemd/clubbar-watchdog.* ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now clubbar-watchdog.timer
```

**3. The beat moves, and a healthy run is silent (paste).** Run this six minutes
after step 1 — the watchdog stands down for 300 s after any swap:

```bash
W=/opt/clubbar-terminal/current/scripts/clubbar-watchdog.sh
systemctl --user list-timers clubbar-watchdog.timer --no-pager
systemctl --user show -p MainPID --value clubbar-terminal.service
cat /run/user/$(id -u)/clubbar-terminal/alive.json; sleep 35
cat /run/user/$(id -u)/clubbar-terminal/alive.json     # same pid, uptime_s ~30 higher
$W --status                                            # verdict: healthy
journalctl --user -u clubbar-watchdog.service --since -5min --no-pager   # expect: -- No entries --
```

The last line is the flash check: if it shows "Starting…/Finished…" lines every
minute, `LogLevelMax=notice` does not filter the manager's messages on this
systemd version, and that needs fixing before release.

**4. A hang is restarted (paste).**

```bash
PID=$(systemctl --user show -p MainPID --value clubbar-terminal.service); echo "frozen $PID at $(date)"
kill -STOP "$PID"
# the screen freezes. Wait; the restart comes 5–6 minutes after the freeze.
journalctl --user -t clubbar-watchdog -f      # Ctrl+C after the RESTARTED line
```

Then:

```bash
systemctl --user show -p MainPID --value clubbar-terminal.service   # a new pid
ls -l ~/.local/share/de.clubbar.clubbar_terminal/watchdog/
head -40 "$(ls -1t ~/.local/share/de.clubbar.clubbar_terminal/watchdog/evidence-*.txt | head -1)"
journalctl --user -u clubbar-terminal.service --since -10min --no-pager | grep -iE 'stopp|kill|sigterm|start'
```

Expected: `HANG … pid=<PID> silent=3xxs version=dev-<sha> restart=1/3 evidence=…`,
then `RESTARTED … old_pid=<PID> new_pid=…`; the evidence lists the threads in
state `T`; the screen comes back; the stop did not wait 90 s for a SIGKILL.

**5. It stands down while the updater runs (paste).** A drop-in makes the update
unit a ten-minute `sleep`:

```bash
D=~/.config/systemd/user/clubbar-update.service.d
mkdir -p $D && printf '[Service]\nExecStart=\nExecStart=/bin/sleep 600\n' > $D/zz-watchdog-test.conf
systemctl --user daemon-reload
systemctl --user start --no-block clubbar-update.service
systemctl --user is-active clubbar-update.service          # activating
PID=$(systemctl --user show -p MainPID --value clubbar-terminal.service); kill -STOP "$PID"
sleep 420
$W --status                                                # verdict: standing down — clubbar-update.service is activating
journalctl --user -t clubbar-watchdog --since -8min --no-pager   # no HANG
systemctl --user stop clubbar-update.service
rm $D/zz-watchdog-test.conf && rmdir $D && systemctl --user daemon-reload
journalctl --user -t clubbar-watchdog -f                   # HANG + RESTARTED within ~1 min (restart=2/3)
```

**6. It stands down after a swap (paste).** Freeze, re-open the window halfway,
and see the restart postponed until the window closes:

```bash
PID=$(systemctl --user show -p MainPID --value clubbar-terminal.service); kill -STOP "$PID"; date
sleep 200; touch -h /opt/clubbar-terminal/current; date
sleep 220; $W --status                                     # verdict: standing down — current was swapped ~220s ago
journalctl --user -t clubbar-watchdog -f                   # HANG (silent ≈ 500s) + RESTARTED, restart=3/3
```

**7. The bound (paste).** That was the third restart today. A fourth hang is
left alone, and said so once:

```bash
PID=$(systemctl --user show -p MainPID --value clubbar-terminal.service); kill -STOP "$PID"
sleep 480
journalctl --user -t clubbar-watchdog --since -9min --no-pager   # one GAVE UP line, no HANG
sleep 180
journalctl --user -t clubbar-watchdog --since -3min --no-pager   # nothing: GAVE UP is not repeated
$W --status                                                # verdict: gave up — 3 watchdog restarts in the last 24h
/opt/clubbar-terminal/current/scripts/kiosk-doctor.sh | sed -n '/Hang watchdog/,/config.json/p'
kill -CONT "$PID"; sleep 90
$W --status                                                # healthy again; gave up: no
$W --reset
```

**8. Back to v1.3.2 (paste).** The timer stays installed; on a slot without the
script its service is skipped, not failed:

```bash
systemctl --user stop clubbar-terminal.service
cd /opt/clubbar-terminal && ln -sfn "$PWD/releases/v1.3.2" .current.new && mv -Tf .current.new current
systemctl --user start clubbar-terminal.service
rm -rf /opt/clubbar-terminal/releases/dev-*
sleep 90; systemctl --user status clubbar-watchdog.service --no-pager | head -8   # "skipped … ConditionPathExists"
/opt/clubbar-terminal/current/scripts/clubbar-update.sh --status
```

---

## Verification

Local, 2026-12-01, on the branch (Linux x64 container, Flutter 3.47.9 — the pinned SDK):

| Command | Result |
|---|---|
| `bash scripts/test/watchdog-flow.sh` | 98/98 `[ OK ]` — incl. one real `SIGSTOP`ped process and `systemd-analyze verify` (systemd 255) on both units |
| `bash scripts/test/updater-flow.sh` | 76/76 (unchanged script) |
| `bash scripts/test/updater-version.sh` | 41/41 |
| `bash scripts/test/audio-ensure.sh` | 13/13 |
| `flutter test test/services/liveness_beat_test.dart` | 11/11 |
| `flutter test` | 1409/1409 |
| `flutter analyze` | No issues found |

**Not verified locally**: the integration tests under `integration_test/`
(xvfb, CI runs them); anything on a real Pi — that the app's beat lands in
`/run/user/1000`, that `LogLevelMax=notice` drops the manager's per-minute lines
on the Pi's systemd, how long a real stop of a hung Flutter process takes. M5
answers those.
