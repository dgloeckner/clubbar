# Wayland smoke test

Runs the terminal's **release bundle** on labwc — the compositor the terminal Pi
runs — and checks that the app keeps answering.

```bash
tool/wayland-smoke/wayland-smoke.sh build/linux/x64/release/bundle
tool/wayland-smoke/wayland-smoke.sh build/linux/x64/release/bundle late-output   # one scenario
SMOKE_REPEAT=20 SMOKE_CPUS=0 tool/wayland-smoke/wayland-smoke.sh <bundle> start  # hunt a rare one
```

`build-terminal` runs it on every build, on the arm64 bundle it is about to
package. It needs `labwc wlr-randr wlopm wtype grim python3`; `gdb` is
optional and adds the main thread's backtrace to the report of a hang.

## Why it exists

`flutter test` runs without a window and the integration suite runs under
Xvfb, which is X11. Neither ever maps a window on a Wayland compositor, and
that is where Flutter 3.50.0 and 3.50.1 deadlock
([flutter/flutter#196529](https://github.com/flutter/flutter/issues/196529)):
on 2026-11-30 two releases hung on the production Pi and were rolled back by
the updater, the second with 1410 tests green (#1043, #1045).

A headless labwc with a software renderer needs no GPU and no seat, and it
reaches that deadlock. Measured with this script on labwc 0.7.1:

| Scenario | Flutter 3.47.9 | Flutter 3.50.1 | Flutter 3.50.3 |
|---|---|---|---|
| `start` | answers | answers | answers |
| `mode-change` | answers | **hangs** | answers, sometimes at the old size |
| `power-cycle` | answers | answers | answers |
| `output-off-on` | answers, not fullscreen | **hangs** | answers, not fullscreen |
| `late-output` | answers, not fullscreen | **hangs** | answers |
| `resize-storm` | answers | **hangs** | answers, sometimes at the old size |

3.50.3 was run 30 to 40 times in `start`, `mode-change` and `late-output` and
six or seven times in the others, part of them with four instances at once and
part pinned to one core, and never hung. 3.50.1 hung in 5 of 5 `late-output`
runs and 5 of 6 `mode-change` runs.

The `late-output` hang on 3.50.1 is v1.3.1's last journal, line for line:
`asking again`, `compositor confirmed fullscreen`, and then nothing.

On labwc 0.8.3 and 0.9.3 every scenario of 3.50.3 answers and fills the
output, three runs of each pinned to one core, and 3.50.1 still hangs in
`mode-change` and `late-output`, two of two each. The two "not fullscreen" and
the "old size" above are labwc 0.7's, see below. The production terminal runs
labwc 0.9.8.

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

## labwc before 0.8.1

What 3.50.1's deadlock turns into on 3.50.2 and later, on an old labwc. It is
why `mode-change` and `resize-storm` can end `DEGRADED` on the build runner,
which is Ubuntu 24.04 with labwc 0.7.1.

1. The output changes mode and labwc asks the fullscreen window for the new
   size.
2. Flutter draws into a subsurface. The GTK thread waits for a frame of the new
   size, for at most 100 ms (`kRenderTimeoutMicroseconds`). 3.50.1 has the
   same limit and never got to use it: the raster thread held the frame mutex
   while it presented, and the GTK thread blocked on that mutex instead. Since
   3.50.2 the limit is what ends the wait. When the frame takes longer, the
   app logs `Timed out waiting for subsurface frame of size …` and GTK commits
   the window at the new size with the subsurface still at the old one.
3. labwc has its own 100 ms limit for that answer
   (`did not respond to configure request in 100 ms` with `labwc -d`). When the
   late commit arrives, a workaround for Qt measures the window by the extent
   of its surfaces, subsurface included, finds the old size, and concludes that
   the window did not change.
4. The output goes back to its first mode. labwc believes the window already
   has that size and sends nothing. The app stays at the smaller size in a
   corner of the screen, and keeps answering.

labwc 0.8.1 stopped counting subsurfaces there ("Fix de-synced SSD when
shrinking Thunderbird xdg-shell window", the same shape of client). With the
app pinned to one core, where the frame is late about every second time, labwc
0.7.1 ends 10 of 15 `mode-change` runs at the old size, labwc 0.8.3 none of 9
and labwc 0.9.3 none of 3. Flutter 3.47.9 has no subsurface and is not
affected on any of them.

`Timed out waiting for subsurface frame` on its own is not a fault: on 3.50.3
the app logs it three times at every start, before its first frame, and comes
up fullscreen.

A till needs labwc 0.8.1 or newer for Flutter 3.50; `kiosk-doctor.sh` checks
it. To run this script on a newer labwc than the host has, use a container:

```bash
docker run --rm -v "$PWD/build/linux/x64/release/bundle":/bundle:ro \
  -v "$PWD/tool/wayland-smoke":/smoke:ro <image> /smoke/wayland-smoke.sh /bundle
```

The image needs the tools listed at the top and the bundle's libraries
(`libgtk-3-0t64 libegl1 libgles2 libgl1-mesa-dri libgstreamer1.0-0
libgstreamer-plugins-base1.0-0` and a font). Ubuntu 25.10 has labwc 0.8.3 and
Ubuntu 26.04 has 0.9.3.

## Files

| File | |
|---|---|
| `wayland-smoke.sh` | The scenarios |
| `frame.py` | Reads a screenshot: is anything drawn, does it cover the output |
| `frame_test.py` | `python3 -m unittest frame_test.py` |
