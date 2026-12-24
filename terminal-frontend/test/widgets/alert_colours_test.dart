import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/models/credit_limit.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/credit_limit_banner.dart';
import 'package:clubbar_terminal/widgets/error_banner.dart';

import '../test_helpers.dart';
import '../utils/wcag.dart';

/// The two alarms that carry their meaning in a colour, in both palettes, read
/// off the widget that is on screen rather than off the token table (#1130).
void main() {
  tearDown(() => AppColors.inForce.value = AppPalette.dark);

  void expectLoud(
    WidgetTester tester,
    Finder banner, {
    required Color meaning,
    required Color tint,
  }) {
    final box = tester
        .widgetList<Container>(
            find.descendant(of: banner, matching: find.byType(Container)))
        .map((c) => c.decoration)
        .whereType<BoxDecoration>()
        .first;
    expect(box.color, tint);
    expect((box.border! as Border).top.color, meaning);
    final icon = tester.widget<Icon>(
        find.descendant(of: banner, matching: find.byType(Icon)).first);
    expect(icon.color, meaning);
    expect(contrastRatio(meaning, tint), greaterThanOrEqualTo(3.0));
    for (final text in tester.widgetList<Text>(
        find.descendant(of: banner, matching: find.byType(Text)))) {
      expect(contrastRatio(text.style!.color!, tint),
          greaterThanOrEqualTo(kTextContrastFloor),
          reason: text.data);
    }
  }

  for (final (name, palette) in [
    ('dark', AppPalette.dark),
    ('light', AppPalette.light),
  ]) {
    for (final cart in [2500, 90000]) {
      testWidgets('$name: a tab near or over its limit is amber (cart $cart)',
          (tester) async {
        AppColors.inForce.value = palette;
        await tester.pumpWidget(createTestApp(
          child: Scaffold(
            body: CreditLimitBanner(
              check: CreditLimitPolicy.shipped.evaluate(
                memberLimitCents: null,
                currentBalanceCents: 6000,
                cartTotalCents: cart,
              ),
              locale: 'de',
            ),
          ),
        ));
        expectLoud(tester, find.byType(CreditLimitBanner),
            meaning: palette.warning, tint: palette.warningTint);
      });
    }

    testWidgets('$name: an error is in the danger colour', (tester) async {
      AppColors.inForce.value = palette;
      await tester.pumpWidget(createTestApp(
        child: const Scaffold(body: ErrorBanner(message: 'Keine Verbindung')),
      ));
      expectLoud(tester, find.byType(ErrorBanner),
          meaning: palette.danger, tint: palette.dangerTint);
    });
  }
}
