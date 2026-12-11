# UC-T16: Recover a Hung Terminal

**Implementation Status**: Implemented — hardware test (plan M5) pending

The design and its rejected alternatives are in
[ADR-0057](../../adr/0057-terminal-hang-watchdog.md); this page is the
requirement and its acceptance criteria.

## Actor

System (the Pi's watchdog timer). No human is involved in the recovery; a human
reads the evidence afterwards.

## Preconditions

- The terminal app runs as `clubbar-terminal.service`, a systemd user unit.
- `clubbar-watchdog.timer` is enabled as a user timer (INSTALL.md §4).
- The installed release writes the liveness beat (`alive.json`).

## Trigger

`clubbar-watchdog.timer` fires — every 60 s, starting two minutes after boot.

## Main Flow

1. The app unit is `active` and has a `MainPID`.
2. The updater is not running, and `current` was not swapped in the last 300 s.
3. The silence — time since this process's last beat, or since its start if
   it has not beaten — is above 300 s, measured on the monotonic clock.
4. Fewer than three watchdog restarts happened in the last 24 hours.
5. The evidence file is written under `<data dir>/watchdog/`.
6. One `HANG` line is logged under `clubbar-watchdog`.
7. The unit is restarted, and a new `MainPID` is confirmed in a `RESTARTED`
   line.

## Alternative Flows

- **A1 — Healthy.** Silence ≤ 300 s: nothing is logged, nothing changes.
- **A2 — Offline.** The backend is unreachable: the beat still moves, so A1.
- **A3 — Not running.** The unit is inactive, failed or restarting: nothing is
  done; `Restart=always` owns a process that exited.
- **A4 — Update in progress.** `clubbar-update.service` is activating or
  active, or `current` changed less than 300 s ago: the watchdog stands down.
- **A5 — Bound reached.** Three restarts in 24 h: no restart, no evidence; one
  `GAVE UP` line on the first such run, then silence until a slot frees, the
  app beats again, or `clubbar-watchdog.sh --reset` is run.
- **A6 — Restart did not produce a new process.** An `ERROR` line names the
  old and new `MainPID`.
- **A7 — Older slot.** `current` holds no `clubbar-watchdog.sh`: the service
  is skipped by its condition and does nothing.

## Postconditions

- A hung app has been replaced by a fresh process, or the reason it was not is
  in the journal in one line.
- Every watchdog restart has an evidence file, and no more than ten exist.

## Acceptance Criteria

Asserted by `terminal-frontend/scripts/test/watchdog-flow.sh` (CI job
`test-updater`) and `test/services/liveness_beat_test.dart`:

1. A beat younger than 300 s → no restart, no output.
2. A beat older than 300 s from the running pid → evidence file, `HANG` line,
   one restart, `RESTARTED` with the new pid.
3. No beat, process younger than 300 s → no restart (start-up grace).
4. No beat, process older than 300 s → restart (start-up hang).
5. A beat from a different pid is ignored; silence is measured from the
   process start.
6. A beat whose `uptime_s` lies in the future (previous boot) is ignored.
7. A configured threshold below 300 s is raised to 300 s.
8. `clubbar-update.service` activating or active → stand down.
9. `current` modified less than 300 s ago → stand down; older → act.
10. The unit inactive, or `MainPID=0` → nothing.
11. Three restarts in the last 24 h → no restart, one `GAVE UP` line; a second
    run is silent; entries older than 24 h do not count.
12. Evidence names pid, version, silence, and every thread's state; it is at
    most 64 KiB; no more than ten files are kept.
13. `--reset` clears the restart history and the marker.
14. The app writes `pid`, `uptime_s`, `written_at`, `app_version` atomically,
    and a failed write never throws.

## Related

- [UC-T15](./UC-T15-unattended-update.md) — the updater this stands down for
- [ADR-0054](../../adr/0054-terminal-runs-its-backends-version.md)
