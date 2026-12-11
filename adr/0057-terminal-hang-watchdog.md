# ADR-0057: A Hung Terminal Is Restarted by a Watchdog That Reads a Liveness Beat

**Status**: Accepted (2026-12-01)

**Date**: 2026-12-01

**Deciders**: Architecture Team

---

## Context

The terminal app runs as the systemd *user* unit `clubbar-terminal.service`
with `Restart=always`, `RestartSec=3` and `StartLimitIntervalSec=0`. That
recovers a process that **exits**. It does nothing for a process that is alive
and no longer running.

On 2026-11-30 two releases (v1.2.0 and v1.3.1) did exactly that on the
production Pi: the process stayed at ~55 % CPU, logged nothing more and never
synced — a deadlock in Flutter 3.50's Wayland renderer
(flutter/flutter#196529). Both were caught only because they hung inside the
updater's 300 s heartbeat window ([ADR-0054](./0054-terminal-runs-its-backends-version.md))
and were rolled back. A hang at 20:00 on a Saturday, outside that window, is a
dead till until somebody walks over and restarts it. The Flutter pin is back on
3.47.9, so that particular deadlock is gone for now; the gap is not.

Four facts constrain the design:

1. **"Alive" must mean "the Dart event loop runs", not "the network works".**
   An offline terminal is the commonest abnormal state of a club till and it
   is *working* — it books sales and syncs them later (ADR-0033). Restarting it
   would be an outage the watchdog caused.
2. **`status.json` is not that signal** (analysis in
   `plans/2026-12-01-terminal-hang-watchdog.md`). Its heartbeat is written in
   `SyncService.syncAll()`'s `finally`, but `SyncProvider` only reaches
   `syncAll()` after a *passing* health check, outside a pairing mismatch, and
   once the idle screen has drawn its first frame. Offline, it is never
   written. Online it moves every ~120 s, not 60 s.
3. **The updater owns the app during an update.** It stops it, swaps `current`,
   starts it and waits up to 300 s for a sync round-trip. A second actor
   restarting the app inside that window would corrupt the updater's verdict.
4. **Nothing can be installed on the Pi**, and an OTA update cannot install a
   systemd unit.

## Decision

### A dedicated liveness beat

The app writes `alive.json` every **30 s** from a Dart `Timer.periodic` started
in `main()` before anything else — before the config is read, before the
window, before the first frame:

| Field | Type | Meaning |
|---|---|---|
| `pid` | int | The writing process. A beat counts only for the process systemd calls `MainPID` |
| `uptime_s` | number | `/proc/uptime` at the moment of writing: **monotonic** time since boot |
| `written_at` | ISO-8601 UTC | For humans reading the file |
| `app_version` | string | `APP_VERSION`, for the evidence file |

```json
{"pid": 1234, "uptime_s": 86213.41, "written_at": "2026-12-01T19:04:11.023Z", "app_version": "v1.3.2"}
```

- **Where**: `$XDG_RUNTIME_DIR/clubbar-terminal/alive.json` — `/run/user/<uid>`,
  a tmpfs in RAM, cleared at boot. **Never on the SD card or SSD**: 2 880 writes
  a day to flash would age it for nothing. When `XDG_RUNTIME_DIR` is unset the
  app derives `/run/user/<uid>` from `/proc/self/status`, and when that does not
  exist either (a development machine) it writes no beat at all rather than
  fall back to a disk.
- **How**: synchronously, to a temp file renamed over the target. The beat
  proves that the event loop ran a timer callback, and nothing else: no async
  I/O pool, no network, no rendering is involved. A write failure is
  swallowed.
- **Monotonic, not wall-clock**: a Pi has no RTC, and an NTP jump of hours
  after boot must not read as hours of silence.

`status.json` keeps its job unchanged: telling the updater whether a sync
round-trip succeeded and whether sales are waiting.

### A timer and a script, not systemd's own watchdog

`clubbar-watchdog.timer` runs `clubbar-watchdog.sh` (a oneshot user service)
every 60 s. The script decides with this flow:

```mermaid
flowchart TD
    A[timer fires] --> B{clubbar-terminal.service active<br/>with a MainPID?}
    B -- no --> Z[nothing to do:<br/>systemd's Restart= owns an exited app]
    B -- yes --> C{clubbar-update.service running,<br/>or current swapped < 300 s ago?}
    C -- yes --> Y[stand down: the updater owns the app]
    C -- no --> D["silence = now − max(beat of this pid, process start)<br/>all in /proc/uptime seconds"]
    D --> E{silence > 300 s?}
    E -- no --> X[healthy; clear a GAVE UP marker]
    E -- yes --> F{fewer than 3 watchdog restarts<br/>in the last 24 h?}
    F -- no --> W[GAVE UP — logged once, then silent]
    F -- yes --> G[write evidence file]
    G --> H[one HANG line in the journal]
    H --> I[systemctl --user restart]
    I --> J{new MainPID?}
    J -- yes --> K[RESTARTED line]
    J -- no --> L[ERROR line]
```

- **Threshold: 300 s, clamped so it can never be configured lower.** That is
  ten missed beats, and it never undercuts the updater's 300 s. With the 60 s
  timer a hang is acted on 5–6 minutes after the last beat.
- **Start-up grace comes free**: a fresh process has no beat of its own yet, so
  its silence is measured from its start time. A process that hangs before
  writing its first beat — a start-up deadlock — is caught by the same rule.
- **Stand-down**: while `clubbar-update.service` is `activating` or `active`,
  and for 300 s (`CLUBBAR_HEARTBEAT_TIMEOUT`) after the `current` symlink's own
  mtime, which covers a hand-run `clubbar-update.sh` too.
- **Bound: 3 watchdog restarts per rolling 24 h**, recorded in
  `<data dir>/watchdog/restarts`. A build that hangs deterministically would
  otherwise restart the till every six minutes forever — its own outage, with
  a member's half-entered order lost each time. On reaching the bound the
  script logs one `GAVE UP` line and stays silent until a slot frees or a
  person runs `clubbar-watchdog.sh --reset`.
- **Evidence before the kill**, from `/proc` and `journalctl` only: pid,
  process age, lifetime and sampled CPU, `/proc/<pid>/status`, every thread's
  name, state, CPU ticks and wait channel from `/proc/<pid>/task/*/`, the beat
  and status files, the last journal lines of the app, the tail of `error.log`,
  and the version from the `current` symlink. One file per event under
  `<data dir>/watchdog/`, at most 64 KiB, the newest 10 kept.
- **One greppable line per event**, under the syslog identifier
  `clubbar-watchdog`: `HANG …`, `RESTARTED …`, `GAVE UP …`, `ERROR …`. A
  healthy run logs nothing.
- **A healthy run writes nothing to flash.** It reads `/proc`, the beat in
  tmpfs and the restart history, and exits. The service sets
  `LogLevelMax=notice`, which also drops systemd's own info-level
  "Starting…/Finished…" lines about the unit — otherwise 2 880 a day in a
  persistent journal (INSTALL.md §7). The event lines are logged at
  warning/notice level and pass. The only writes are on an actual hang: one
  evidence file and one line of restart history.
- **Recovery is `systemctl --user restart clubbar-terminal.service`.** systemd
  sends SIGTERM and SIGCONT — so a process frozen with SIGSTOP receives the
  SIGTERM — and SIGKILL after `TimeoutStopSec`. Neither the Flutter runner nor
  the Dart code installs a SIGTERM handler, so the default action kills a
  deadlocked process at once. The script verifies a new `MainPID`.
- **An older slot without the script** skips the service cleanly through
  `ConditionPathExists=`. The beat and the script ship in the same bundle, so
  a slot that has the script has an app that beats.

### What this does not catch

A hang in which the Dart event loop keeps running and only the raster or
platform thread is stuck — frozen pixels, live timers. Frames cannot be the
beat: they legitimately stop while the panel is powered down and whenever
nothing animates. The incident was not this shape (the app logged nothing,
which is Dart dead), and the evidence file's per-thread states are what would
tell the two apart next time.

### Shipping

The script and both units travel in the bundle under `current/scripts/`, like
the updater's. An OTA update replaces the script but cannot install the units,
so every existing terminal needs one manual step, documented in INSTALL.md §4
and the runbook and checked by `kiosk-doctor.sh`:

```bash
cp /opt/clubbar-terminal/current/scripts/systemd/clubbar-watchdog.* ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now clubbar-watchdog.timer
```

## Consequences

### Positive

- A hung till recovers in about six minutes without a person.
- The next hang leaves evidence — thread states and CPU per thread — where the
  last two left only "no log lines".
- An offline terminal is never mistaken for a hung one.
- Testable without a Pi, in the updater's own CI job.

### Negative

- **An app change, not only a Pi change.** The beat ships in a release, so the
  watchdog protects nothing until that release runs. Mitigation: the units
  skip on a slot without the script, and the script and beat arrive together.
- **One more manual step per existing terminal.** Mitigation: `kiosk-doctor.sh`
  reports a missing timer as a FAIL.
- **Up to six minutes of dead till before recovery.** The floor is the
  updater's window; lowering it would mean the two watchers disagree about
  what "unhealthy" means.
- **A restart loses whatever a member had in the cart.** Booked sales are in
  sqlite and survive. The bound limits how often that can happen.
- **After three restarts in a day the till stays dead** until someone looks.
  That is deliberate: a deterministic hang is a bad build, which the updater
  or a person has to fix, and a till that restarts forever hides it.

## Alternatives considered

### `WatchdogSec=` with `sd_notify` from Dart via FFI

The canonical mechanism: the app pings `$NOTIFY_SOCKET`, and systemd kills it
(SIGABRT by default) when the pings stop. It would have bought kernel-exact
timing without a timer, no script to maintain, and a core dump wherever
`systemd-coredump` is installed (it is not on a stock Pi image).

Rejected because it puts native code into the app's start-up and main loop —
and the lesson of 2026-11-30 is to keep the start-up path boring — and because
it offers none of what the club needs around the kill: no stand-down for the
updater (systemd would restart the app inside the updater's window), no bound
on restarts (`StartLimitIntervalSec=0` is set on purpose, ADR-0054), no
evidence beyond a core nobody can read on the Pi. It also needs `NotifyAccess=`
and `WatchdogSec=` in the app unit, which is the same manual step per terminal.

### `status.json`'s `written_at`

Rejected by the analysis above: never written while offline, so every offline
terminal would be restarted every few minutes.

### Restarting on high CPU or on a frozen journal

Both are symptoms of the incident but not of a hang in general: a hang can idle
at 0 % CPU, and a healthy, idle, offline terminal logs little. They are
recorded as evidence, not used as a trigger.

## Related

- [ADR-0054](./0054-terminal-runs-its-backends-version.md) — the updater, its
  heartbeat window and the file handshake this extends
- [ADR-0033](./0033-terminal-sync-contract.md) — offline is a working state
- [UC-T16](../use-cases/terminal/UC-T16-hang-recovery.md) — the requirement and
  acceptance criteria
- flutter/flutter#196529 — the deadlock that motivated this
