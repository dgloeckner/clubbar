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

/// The four things startup asks of the app's window.
///
/// An interface of its own so the startup policy can be tested without the
/// native library, which a test's Dart VM does not load.
abstract class StartupWindow {
  void enterFullScreen();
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
/// Fullscreen is asked for once, before [StartupWindow.show], and **never
/// again once the window is on screen**. On the production Pi (Flutter 3.50.1,
/// labwc) a fullscreen change on a window that is already mapped hangs the
/// app: it stops logging and never syncs, at about half a core of CPU, until
/// it is stopped. v1.3.1 repeated a request the compositor had not granted,
/// 500 ms after showing the window, and was rolled back by the updater for
/// exactly that on 2026-11-30; v1.2.0 failed the same way the night before,
/// with window_manager 0.5 requesting fullscreen after the first frame. A
/// request that is lost leaves a title bar, which a restart of the unit
/// clears; a repeated one leaves a till that cannot sell.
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
  return ok;
}

/// [StartupWindow] over window_manager's native API (0.6+).
class NativeStartupWindow implements StartupWindow {
  NativeStartupWindow(this._window, this._logger);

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
  void enterFullScreen() {
    // The request is asynchronous on Linux — the compositor decides. The
    // confirmation is what the hardware check looks for in the log.
    _window.addListener((event) {
      if (event is WindowEnteredFullScreenEvent) {
        _logger.i('Window: compositor confirmed fullscreen');
      } else if (event is WindowExitedFullScreenEvent) {
        _logger.w('Window: left fullscreen');
      }
    });
    _window.isFullScreen = true;
  }

  @override
  void resize(Size size) => _window.setSize(size.toNative(), false);

  @override
  void center() => _window.center();

  @override
  void show() => _window.show();
}
