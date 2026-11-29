import 'dart:ui' show Size;

import 'package:clubbar_terminal/services/startup_window.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:logger/logger.dart';

/// Records what startup asked of the window, in order.
class _FakeWindow implements StartupWindow {
  _FakeWindow({this.failOn});

  final String? failOn;
  final calls = <String>[];

  void _record(String call) {
    calls.add(call);
    if (call == failOn) throw StateError('native call failed: $call');
  }

  @override
  void enterFullScreen() => _record('fullscreen');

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

  test('a kiosk run asks for fullscreen before showing the window', () {
    final window = _FakeWindow();

    final ok = configureStartupWindow(window: window, fullscreen: true, logger: logger);

    expect(ok, isTrue);
    expect(window.calls, ['fullscreen', 'show']);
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
    final window = _FakeWindow(failOn: 'fullscreen');

    final ok = configureStartupWindow(window: window, fullscreen: true, logger: logger);

    expect(ok, isFalse);
    final errors = output.events.where((e) => e.level == Level.error).toList();
    expect(errors, hasLength(1));
    expect(errors.single.origin.error, isA<StateError>());
  });

  test('the window is still shown when fullscreen fails, so the terminal is never left invisible', () {
    final window = _FakeWindow(failOn: 'fullscreen');

    configureStartupWindow(window: window, fullscreen: true, logger: logger);

    expect(window.calls, ['fullscreen', 'show']);
  });
}
