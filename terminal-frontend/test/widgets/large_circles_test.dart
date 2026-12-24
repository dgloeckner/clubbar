import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/providers/rfid_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/widgets/login_success_overlay.dart';
import 'package:clubbar_terminal/widgets/rfid_detector_button.dart';

import '../test_helpers.dart';

class _MockRfidProvider extends Mock implements RfidProvider {}

/// The GPU measures the distance to a circle's centre in 16-bit floats, and
/// 256² no longer fits one: from there on it fills the corners of the circle's
/// square. The headless renderer behind `flutter test` computes in 32 bits and
/// never shows it, so what can be held here is the drawing call, not the
/// pixels.
void expectNoOverflowingCircle(WidgetTester tester, Finder within) {
  final tooLarge = <String>[];
  final paints = find.descendant(
      of: within, matching: find.byType(CustomPaint), matchRoot: true);
  expect(paints, findsWidgets);
  for (final element in paints.evaluate()) {
    final painter = (element.widget as CustomPaint).painter;
    if (painter == null) continue;
    final canvas = TestRecordingCanvas();
    painter.paint(canvas, element.size!);
    for (final call in canvas.invocations) {
      final args = call.invocation.positionalArguments;
      final radius = switch (call.invocation.memberName) {
        #drawCircle => args[1] as double,
        #drawDRRect => (args[0] as RRect).tlRadiusX,
        #drawOval => (args[0] as Rect).longestSide / 2,
        _ => 0.0,
      };
      if (radius * math.sqrt2 >= 256) {
        tooLarge.add('${call.invocation.memberName} of radius $radius');
      }
    }
  }
  expect(tooLarge, isEmpty);
}

void main() {
  testWidgets('the rings on the start screen leave the corners alone',
      (tester) async {
    final rfid = _MockRfidProvider();
    when(() => rfid.isScanning).thenReturn(false);
    await tester.pumpWidget(MaterialApp(
      home: MultiProvider(
        providers: [
          ChangeNotifierProvider<RfidProvider>.value(value: rfid),
          Provider<ConfigService>.value(value: createMockConfigService()),
        ],
        child: const Center(child: RfidDetectorButton()),
      ),
    ));

    expectNoOverflowingCircle(tester, find.byType(RfidDetectorButton));
    for (final box in tester.widgetList<DecoratedBox>(find.descendant(
        of: find.byType(RfidDetectorButton),
        matching: find.byType(DecoratedBox)))) {
      final size = tester.getSize(find.byWidget(box));
      expect(size.longestSide / 2 * math.sqrt2, lessThan(256));
    }
  });

  testWidgets('the ripple of the login greeting leaves the corners alone',
      (tester) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Stack(children: [
        LoginBurst(firstName: 'Jana', onCompleted: () {}),
      ]),
    ));
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 80));
      expectNoOverflowingCircle(tester, find.byType(LoginBurst));
    }
  });
}
