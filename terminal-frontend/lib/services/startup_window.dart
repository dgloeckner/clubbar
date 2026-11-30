import 'dart:async';
import 'dart:ui' show Size;

import 'package:logger/logger.dart';
import 'package:window_manager/window_manager.dart';

/// The 1280x800 kiosk panel (INSTALL.md, docs/font-sizes.md).
///
/// A windowed run is a development run, and what it is developing for is this
/// panel. Opening at the deployment resolution means a layout checked on a
/// laptop is the layout the bar sees — the desktop default is 800x600, which is
/// both too small and the wrong aspect ratio, so the grid and the idle screen
/// overflow in ways the kiosk never does.
///
/// A default, not a constraint: no minimum or maximum size, so the window stays
/// freely resizable. The fixed 1280x720 clamp this replaces was removed on
/// purpose (docs/plans/2026-02-22-fullscreen-kiosk-mode.md).
const kioskPanelSize = Size(1280, 800);

/// When, after a fullscreen request, the window is checked — and asked again
/// if the compositor has not granted it.
///
/// A request is not a state. On 2026-11-30 the production Pi took v1.3.0 over
/// the air, the app logged that it had asked for fullscreen, and the till came
/// up as an ordinary window: a title bar, a close button and a minimize button
/// on a kiosk session that has no panel to bring a minimized window back from.
/// A restart seven minutes later, same build and same display state, was
/// granted at once — so the first request was lost to startup timing, and one
/// request is all the app ever made.
///
/// Five checks over 15.5 seconds, each failed one but the last followed by a
/// new request. The intervals double because the two ways this can go need
/// opposite things: a request lost before the window was mapped is put right
/// by the first retry, half a second in, while a compositor that is still
/// bringing an output up needs to be left alone for longer than that.
const fullScreenCheckDelays = <Duration>[
  Duration(milliseconds: 500),
  Duration(seconds: 1),
  Duration(seconds: 2),
  Duration(seconds: 4),
  Duration(seconds: 8),
];

/// What startup asks of the app's window.
///
/// An interface of its own so the startup policy can be tested without the
/// native library, which a test's Dart VM does not load.
abstract class StartupWindow {
  void enterFullScreen();

  /// Whether the window *is* fullscreen now — the compositor's answer, not an
  /// echo of what was last asked for.
  bool get isFullScreen;
  void resize(Size size);
  void center();
  void show();
}

/// Puts the window into the state the configuration asks for and shows it.
///
/// Returns whether that worked. It never throws: a terminal without its window
/// setup still sells, so a failure here must not stop startup. It is logged
/// instead, with its cause — window_manager 0.5's setup sat in a `catch` that
/// discarded every error, so a kiosk that came up without fullscreen left no
/// trace of why.
///
/// [StartupWindow.show] is attempted even after a failed fullscreen request:
/// a window that is not fullscreen is a visible defect, a window that never
/// appears is a black till.
///
/// A fullscreen request is then checked on [fullScreenCheckDelays] and repeated
/// until the compositor has granted it. That runs on timers and is not awaited:
/// startup must not wait up to fifteen seconds on a window state before the
/// terminal opens its database and starts selling.
bool configureStartupWindow({
  required StartupWindow? window,
  required bool fullscreen,
  required Logger logger,
}) {
  if (window == null) {
    logger.w(
      'Window setup skipped: window_manager found no native window. The '
      'window keeps the runner\'s defaults${fullscreen ? ' and is NOT fullscreen' : ''}.',
    );
    return false;
  }

  var ok = true;
  try {
    if (fullscreen) {
      window.enterFullScreen();
    } else {
      window.resize(kioskPanelSize);
      window.center();
    }
  } catch (e, st) {
    ok = false;
    logger.e(
      'Window setup failed (fullscreen: $fullscreen)',
      error: e,
      stackTrace: st,
    );
  }

  try {
    window.show();
  } catch (e, st) {
    ok = false;
    logger.e('Showing the window failed', error: e, stackTrace: st);
  }

  if (ok) {
    logger.i(fullscreen
        ? 'Window: fullscreen requested and shown'
        : 'Window: ${kioskPanelSize.width.toInt()}x${kioskPanelSize.height.toInt()}, centred and shown');
  }

  // Also after a request that threw: a failed first request is the clearest
  // case there is for making a second one.
  if (fullscreen) _confirmFullScreen(window, logger, check: 0, requests: 1);

  return ok;
}

/// Checks the window after `fullScreenCheckDelays[check]` and asks again if it
/// is not fullscreen; [requests] counts those made so far.
///
/// Bounded by the schedule. A window that is still not fullscreen at the last
/// check is reported as an error — the level that reaches error.log — with
/// what to do about it, because from then on nothing on the till will say so.
void _confirmFullScreen(
  StartupWindow window,
  Logger logger, {
  required int check,
  required int requests,
}) {
  Timer(fullScreenCheckDelays[check], () {
    var granted = false;
    try {
      granted = window.isFullScreen;
    } catch (e, st) {
      logger.e('Window: could not read the fullscreen state',
          error: e, stackTrace: st);
    }

    if (granted) {
      if (requests > 1) logger.i('Window: fullscreen after $requests requests');
      return;
    }

    if (check == fullScreenCheckDelays.length - 1) {
      logger.e(
        'Window: still NOT fullscreen after $requests requests. The till is '
        'showing a title bar with a close and a minimize button. Restart it: '
        'systemctl --user restart clubbar-terminal.service',
      );
      return;
    }

    logger.w(
      'Window: not fullscreen ${_elapsedBefore(check)} after the request; '
      'asking again (request ${requests + 1} of ${fullScreenCheckDelays.length})',
    );
    try {
      window.enterFullScreen();
    } catch (e, st) {
      logger.e('Window: repeating the fullscreen request failed',
          error: e, stackTrace: st);
    }
    _confirmFullScreen(window, logger, check: check + 1, requests: requests + 1);
  });
}

/// How long the check at index [check] comes after the *previous* request,
/// for the log line.
String _elapsedBefore(int check) {
  final ms = fullScreenCheckDelays[check].inMilliseconds;
  return ms < 1000 ? '${ms}ms' : '${ms ~/ 1000}s';
}

/// [StartupWindow] over window_manager's native API (0.6+).
class NativeStartupWindow implements StartupWindow {
  /// Registers the fullscreen listener once, here and not per request: a
  /// repeated request must not add a second copy of every log line.
  NativeStartupWindow(this._window, this._logger) {
    // The request is asynchronous on Linux — the compositor decides. The
    // confirmation is what the hardware check looks for in the log.
    _window.addListener((event) {
      if (event is WindowEnteredFullScreenEvent) {
        _logger.i('Window: compositor confirmed fullscreen');
      } else if (event is WindowExitedFullScreenEvent) {
        _logger.w('Window: left fullscreen');
      }
    });
  }

  final Window _window;
  final Logger _logger;

  /// The app's own window, or null where there is none to address.
  ///
  /// On Linux and macOS nativeapi falls back to the app's hidden window, so
  /// this answers before the runner shows it on the first frame. A Dart VM
  /// without the native library throws an [ArgumentError]; that is reported as
  /// "no window" rather than crashing startup.
  static NativeStartupWindow? current(Logger logger) {
    try {
      final window = WindowManager.instance.getCurrent();
      return window == null ? null : NativeStartupWindow(window, logger);
    } catch (e, st) {
      logger.e('window_manager could not look up the window',
          error: e, stackTrace: st);
      return null;
    }
  }

  @override
  void enterFullScreen() => _window.isFullScreen = true;

  /// Read from the window system (on Linux, GDK's window state), so it is
  /// false for a request that was made and not granted.
  @override
  bool get isFullScreen => _window.isFullScreen;

  @override
  void resize(Size size) => _window.setSize(size.toNative(), false);

  @override
  void center() => _window.center();

  @override
  void show() => _window.show();
}
