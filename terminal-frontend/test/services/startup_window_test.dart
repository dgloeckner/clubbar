import 'dart:ui' show Size;

import 'package:clubbar_terminal/services/startup_window.dart';
import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:logger/logger.dart';

/// Records what startup asked of the window, in order.
///
/// [grantsOnRequest] is which fullscreen request the compositor honours: 1 is
/// the ordinary start, 2 is the start of 2026-11-30 on the production Pi —
/// the first request vanished and the till came up with a title bar — and
/// null is a compositor that never grants it.
class _FakeWindow implements StartupWindow {
  _FakeWindow({this.failOn, this.grantsOnRequest = 1});

  final String? failOn;
  final int? grantsOnRequest;
  final calls = <String>[];
  var _requests = 0;
  var _fullScreen = false;

  void _record(String call) {
    calls.add(call);
    if (call == failOn) throw StateError('native call failed: $call');
  }

  @override
  void enterFullScreen() {
    _record('fullscreen');
    _requests++;
    if (_requests == grantsOnRequest) _fullScreen = true;
  }

  @override
  bool get isFullScreen => _fullScreen;

  @override
  void resize(Size size) => _record('resize ${size.width}x${size.height}');

  @override
  void center() => _record('center');

  @override
  void show() => _record('show');
}

/// Collects every log event, so a test can see what reached the error log.
class _CollectingOutput extends LogOutput {
  final events = <OutputEvent>[];

  @override
  void output(OutputEvent event) => events.add(event);
}

void main() {
  late _CollectingOutput output;
  late Logger logger;

  setUp(() {
    output = _CollectingOutput();
    logger = Logger(printer: SimplePrinter(), output: output, level: Level.all);
  });

  List<Level> levels() => output.events.map((e) => e.level).toList();

  // The fullscreen tests run under FakeAsync because a fullscreen request
  // schedules its own checks; a plain test would leave those timers running
  // into whichever test came next.
  test('a kiosk run asks for fullscreen before showing the window', () {
    FakeAsync().run((_) {
      final window = _FakeWindow();

      final ok = configureStartupWindow(window: window, fullscreen: true, logger: logger);

      expect(ok, isTrue);
      expect(window.calls, ['fullscreen', 'show']);
    });
  });

  test('a windowed run opens at the 1280x800 kiosk panel size, centred', () {
    final window = _FakeWindow();

    final ok = configureStartupWindow(window: window, fullscreen: false, logger: logger);

    expect(ok, isTrue);
    expect(window.calls, ['resize 1280.0x800.0', 'center', 'show']);
  });

  test('no native window is logged as a warning, never thrown', () {
    final ok = configureStartupWindow(window: null, fullscreen: true, logger: logger);

    expect(ok, isFalse);
    expect(levels(), contains(Level.warning));
  });

  test('a failing native call is logged as an error with its cause, never swallowed silently', () {
    FakeAsync().run((_) {
      final window = _FakeWindow(failOn: 'fullscreen');

      final ok = configureStartupWindow(window: window, fullscreen: true, logger: logger);

      expect(ok, isFalse);
      final errors = output.events.where((e) => e.level == Level.error).toList();
      expect(errors, hasLength(1));
      expect(errors.single.origin.error, isA<StateError>());
    });
  });

  test('the window is still shown when fullscreen fails, so the terminal is never left invisible', () {
    FakeAsync().run((_) {
      final window = _FakeWindow(failOn: 'fullscreen');

      configureStartupWindow(window: window, fullscreen: true, logger: logger);

      expect(window.calls, ['fullscreen', 'show']);
    });
  });

  group('a fullscreen request the compositor did not grant', () {
    // The whole schedule, so a test can run it to its end.
    final schedule = fullScreenCheckDelays.reduce((a, b) => a + b);

    List<String> messages(Level level) => output.events
        .where((e) => e.level == level)
        .map((e) => e.origin.message.toString())
        .toList();

    test('a granted request is left alone', () {
      FakeAsync().run((async) {
        final window = _FakeWindow();

        configureStartupWindow(window: window, fullscreen: true, logger: logger);
        async.elapse(schedule);

        expect(window.calls, ['fullscreen', 'show']);
        expect(levels(), isNot(contains(Level.warning)));
        expect(levels(), isNot(contains(Level.error)));
      });
    });

    test('is asked for again, and the retry is logged as a warning', () {
      FakeAsync().run((async) {
        final window = _FakeWindow(grantsOnRequest: 2);

        configureStartupWindow(window: window, fullscreen: true, logger: logger);
        async.elapse(schedule);

        expect(window.calls, ['fullscreen', 'show', 'fullscreen']);
        expect(window.isFullScreen, isTrue);
        expect(messages(Level.warning), hasLength(1));
        expect(messages(Level.info).last, contains('fullscreen after 2 requests'));
        expect(levels(), isNot(contains(Level.error)));
      });
    });

    test('is not asked for again before the first check is due', () {
      FakeAsync().run((async) {
        final window = _FakeWindow(grantsOnRequest: 2);

        configureStartupWindow(window: window, fullscreen: true, logger: logger);
        async.elapse(fullScreenCheckDelays.first - const Duration(milliseconds: 1));

        expect(window.calls, ['fullscreen', 'show']);
      });
    });

    test('stops asking once it is granted', () {
      FakeAsync().run((async) {
        final window = _FakeWindow(grantsOnRequest: 3);

        configureStartupWindow(window: window, fullscreen: true, logger: logger);
        async.elapse(schedule);

        expect(window.calls.where((c) => c == 'fullscreen'), hasLength(3));
      });
    });

    test('ends in an error naming the remedy when it is never granted', () {
      FakeAsync().run((async) {
        final window = _FakeWindow(grantsOnRequest: null);

        configureStartupWindow(window: window, fullscreen: true, logger: logger);
        async.elapse(schedule);

        // One request per check but the last: the last check has no later
        // check to verify another request, so it reports instead.
        expect(window.calls.where((c) => c == 'fullscreen'),
            hasLength(fullScreenCheckDelays.length));
        expect(messages(Level.error), hasLength(1));
        expect(messages(Level.error).single, contains('NOT fullscreen'));
        expect(messages(Level.error).single, contains('clubbar-terminal.service'));

        // Bounded: nothing is left running after the schedule.
        expect(async.pendingTimers, isEmpty);
      });
    });

    test('a retry that throws is logged and does not end the checks', () {
      FakeAsync().run((async) {
        final window = _ThrowingRetryWindow();

        configureStartupWindow(window: window, fullscreen: true, logger: logger);
        async.elapse(schedule);

        expect(window.requests, fullScreenCheckDelays.length);
        expect(output.events.where((e) => e.origin.error is StateError), isNotEmpty);
      });
    });

    test('a windowed run is never checked', () {
      FakeAsync().run((async) {
        final window = _FakeWindow();

        configureStartupWindow(window: window, fullscreen: false, logger: logger);

        expect(async.pendingTimers, isEmpty);
        async.elapse(schedule);
        expect(window.calls, ['resize 1280.0x800.0', 'center', 'show']);
      });
    });
  });
}

/// Grants nothing, and throws on every request after the first.
class _ThrowingRetryWindow implements StartupWindow {
  var requests = 0;

  @override
  void enterFullScreen() {
    requests++;
    if (requests > 1) throw StateError('native call failed: fullscreen');
  }

  @override
  bool get isFullScreen => false;

  @override
  void resize(Size size) {}

  @override
  void center() {}

  @override
  void show() {}
}
