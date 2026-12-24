import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/screens/idle_waiting_screen.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/clubbar_header.dart';
import 'package:clubbar_terminal/widgets/rfid_detector_button.dart';

import '../support/real_app.dart';
import '../test_helpers.dart';

/// The start screen (#1129), measured in the real app at the production type
/// scale on the 1280x800 panel.
void main() {
  setUpAll(loadRealFonts);
  setUp(RealApp.useProductionType);

  Color fill(WidgetTester tester, Finder within) => tester
      .widget<ColoredBox>(
          find.descendant(of: within, matching: find.byType(ColoredBox)).first)
      .color;

  Color textColor(WidgetTester tester, Finder text) =>
      tester.widget<Text>(text).style!.color!;

  testWidgets('the headline is read across the room, beside the scan target',
      (tester) async {
    final app = await RealApp.start(tester);

    final headline = find.text('Durstig?');
    expect(tester.widget<Text>(headline).style!.fontSize,
        greaterThanOrEqualTo(150));
    final target = tester.getRect(find.byType(RfidDetectorButton));
    expect(tester.getRect(headline).right, lessThan(target.left));
    expect(target.right, lessThanOrEqualTo(1280));
    expect(target.top, greaterThanOrEqualTo(80));
    expect(target.bottom, lessThanOrEqualTo(800));
    await app.stop();
  });

  testWidgets('is dark in a light session too, down to its bar',
      (tester) async {
    addTearDown(() => AppColors.inForce.value = AppPalette.dark);
    final app = await RealApp.start(tester);
    AppColors.inForce.value = AppPalette.light;
    await app.frames(3);

    const night = AppPalette.dark;
    expect(fill(tester, find.byType(IdleWaitingScreen)), night.ground);
    expect(fill(tester, find.byType(ClubBarHeader)), night.ground);
    expect(textColor(tester, find.text('Durstig?')), night.ink);
    expect(textColor(tester, find.text('Club Bar')), night.inkSecondary);
    final clock = find.descendant(
        of: find.byType(TerminalStatus),
        matching: find.textContaining(RegExp(r'^\d\d:\d\d$')));
    expect(textColor(tester, clock), night.ink);
    await app.stop();
  });

  testWidgets('nothing on it is blurred', (tester) async {
    final app = await RealApp.start(tester);
    final boxes = tester.widgetList<Container>(find.descendant(
        of: find.byType(IdleWaitingScreen), matching: find.byType(Container)));
    expect(boxes, isNotEmpty);
    for (final box in boxes) {
      final decoration = box.decoration;
      if (decoration is! BoxDecoration) continue;
      expect(decoration.boxShadow, isNull);
      expect(decoration.gradient, isNull);
    }
    expect(find.byType(BackdropFilter), findsNothing);
    await app.stop();
  });
}
