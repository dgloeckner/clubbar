# Wayland smoke test

Runs the terminal's **release bundle** on labwc — the compositor the terminal Pi
runs — and checks that the app keeps answering.

```bash
tool/wayland-smoke/wayland-smoke.sh build/linux/x64/release/bundle
tool/wayland-smoke/wayland-smoke.sh build/linux/x64/release/bundle late-output   # one scenario
SMOKE_REPEAT=20 SMOKE_CPUS=0 tool/wayland-smoke/wayland-smoke.sh <bundle> start  # hunt a rare one
```

`build-terminal` runs it on every build, on the arm64 bundle it is about to
package. It needs `labwc wlr-randr wlopm wlrctl wtype grim python3`; `gdb` is
optional and adds the main thread's backtrace to the report of a hang.

## Why it exists

`flutter test` runs without a window and the integration suite runs under
Xvfb, which is X11. Neither ever maps a window on a Wayland compositor, and
that is where Flutter 3.50.0 and 3.50.1 deadlock
([flutter/flutter#196529](https://github.com/flutter/flutter/issues/196529)):
on 2026-11-30 two releases hung on the production Pi and were rolled back by
the updater, the second with 1410 tests green (#1043, #1045).

A headless labwc with a software renderer needs no GPU and no seat, and it
reaches that deadlock. Measured with this script, one run of every scenario:

| Scenario | Flutter 3.47.9 | Flutter 3.50.1 | Flutter 3.50.3 |
|---|---|---|---|
| `start` | answers | answers | answers |
| `mode-change` | answers | **hangs** | answers |
| `power-cycle` | answers | answers | answers |
| `output-off-on` | answers, not fullscreen | **hangs** | answers, not fullscreen |
| `late-output` | answers, not fullscreen | **hangs** | answers |
| `resize-storm` | answers | **hangs** | answers |

The `late-output` hang on 3.50.1 is v1.3.1's last journal, line for line:
`asking again`, `compositor confirmed fullscreen`, and then nothing.

## What it asks

One question, after every step: **does a card tap still change the screen?**

The reader is a keyboard, so a tap is a typed UID and Enter. That round trip
needs the Wayland connection, the GTK thread, the Dart isolate, the raster
thread and a frame reaching the compositor, and a deadlock between any two of
them fails it. It does not depend on where the window is or how large it is, so
it still works on a window that has lost fullscreen.

The screen has to be still before the tap, or an animation that was running
anyway would pass for an answer.

| Result | Meaning | Exit code |
|---|---|---|
| `ok` | answers, and the app covers the whole output | 0 |
| `DEGRADED` | answers, but a margin or a window frame is visible | 0 |
| `HANG` | no answer within `SMOKE_ANSWER_TIMEOUT` (10 s) | 1 |

`DEGRADED` does not fail the run on purpose: a till that shows a title bar
still sells, a till that hangs does not, and the first must not hide the
second behind a red build that people learn to re-run.

## The scenarios

| Scenario | What happens | What it stands for on a till |
|---|---|---|
| `start` | App starts on a 1280x800 output | Every boot and every update |
| `mode-change` | The output changes mode and back | A display that returns from standby at another mode (`kiosk-doctor.sh`, the kanshi check) |
| `power-cycle` | `wlopm --off`, `wlopm --on` | The terminal's own screen blanking (`display_power.dart`) |
| `output-off-on` | The output is disabled and enabled | A display unplugged, or switched off at its own button |
| `late-output` | The app starts with no output; one appears 6 s later | A till that boots with the display off — the retry in `startup_window.dart` (#1043) |
| `resize-storm` | 40 mode changes, 0.1–0.3 s apart | Nothing real. It is there because resizing while frames flow is the trigger |

## Settings

| Variable | Default | |
|---|---|---|
| `SMOKE_PANEL` | `1280x800` | The output's mode: the kiosk panel |
| `SMOKE_OTHER_MODE` | `1024x600` | The mode to change to and back from |
| `SMOKE_REPEAT` | `1` | Runs of each scenario |
| `SMOKE_CPUS` | unset | `taskset` list for the app; `0` leaves all its threads one core |
| `SMOKE_ANSWER_TIMEOUT` | `10` | Seconds a tap may go unanswered |
| `SMOKE_KEEP` | unset | A directory to keep screenshots and logs in |

## What it does not cover

**It is not the Pi.** The renderer here is llvmpipe, not the Pi's V3D, and the
upstream report of #196529 shows the raster thread spinning inside the V3D
driver's `eglMakeCurrent`. A build that passes here has cleared the deadlock
this script can reach. A new Flutter pin is still run on a terminal Pi through
several restarts before it is released (the comment beside `FLUTTER_VERSION`
in `.github/workflows/build.yaml`).

Ubuntu 24.04 ships labwc 0.7; Raspberry Pi OS ships a newer one.

## Files

| File | |
|---|---|
| `wayland-smoke.sh` | The scenarios |
| `frame.py` | Reads a screenshot: is anything drawn, does it cover the output |
| `frame_test.py` | `python3 -m unittest frame_test.py` |
