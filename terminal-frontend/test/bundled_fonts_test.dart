import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/app/terminal_theme.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/clubbar_header.dart';
import 'package:clubbar_terminal/widgets/styled_components/product_card.dart';

import 'test_helpers.dart';

/// The two families the terminal is set in (#1125), bundled with it.
///
/// Issue #298 is why this file exists: the header clock requested a family
/// while `pubspec.yaml` declared no fonts at all, so it silently fell back to
/// the platform default — a fallback nobody decided on.
void main() {
  const files = {
    AppFonts.label: {
      'assets/fonts/Barlow-Medium.ttf': 500,
      'assets/fonts/Barlow-SemiBold.ttf': 600,
    },
    AppFonts.condensed: {
      'assets/fonts/BarlowSemiCondensed-SemiBold.ttf': 600,
      'assets/fonts/BarlowSemiCondensed-Bold.ttf': 700,
    },
  };

  setUpAll(loadRealFonts);

  group('the bundle', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();

    for (final MapEntry(key: family, value: faces) in files.entries) {
      test('declares $family and ships every face of it', () {
        // Up to the next family, so a face filed under the wrong one fails.
        final block =
            pubspec.split('- family: $family\n').last.split('- family:').first;
        for (final MapEntry(key: path, value: weight) in faces.entries) {
          expect(File(path).existsSync(), isTrue, reason: '$path is missing');
          expect(block,
              matches(RegExp('asset: ${RegExp.escape(path)}\\s+weight: $weight')));
        }
      });
    }

    test('carries the licence the fonts are under', () {
      final licence = File('assets/fonts/OFL-Barlow.txt').readAsStringSync();
      expect(licence, contains('The Barlow Project Authors'));
      expect(licence, contains('SIL OPEN FONT LICENSE Version 1.1'));
    });
  });

  test('no interface string uses a character the fonts do not have', () {
    // A missing glyph is a box, or whatever face the platform falls back to.
    // Barlow covers German and English; the arrow is the one that got away.
    const covered = 'äöüÄÖÜß€−–—×…„“”‘’›»«‹·•°é\u00a0';
    for (final name in ['app_de', 'app_en']) {
      final arb = File('lib/l10n/$name.arb').readAsStringSync();
      final foreign = {
        for (final rune in arb.runes)
          if (rune > 126 && !covered.runes.contains(rune))
            String.fromCharCode(rune),
      };
      expect(foreign, isEmpty, reason: '$name.arb');
    }
  });

  testWidgets('a product name is drawn in Barlow Semi Condensed, not a fallback',
      (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: buildTerminalTheme(),
      home: Scaffold(
        body: Center(
          child: SizedBox(
            width: 390,
            height: 260,
            child: ProductCard(
              product: const ProductsCacheData(
                id: 'p',
                categoryId: 'c',
                names: '{}',
                priceCents: 350,
                isActive: 1,
                requiresDispenser: 0,
                updatedAt: '2025-02-01T10:00:00Z',
              ),
              productName: 'Weizen',
              locale: 'de',
              onTap: () {},
              nameFontSize: 40,
            ),
          ),
        ),
      ),
    ));

    final paragraph = tester.renderObject<RenderParagraph>(find.descendant(
        of: find.text('Weizen'), matching: find.byType(RichText)));
    final style = paragraph.text.style!;
    expect(style.fontFamily, AppFonts.condensed);
    expect(style.fontFamilyFallback, anyOf(isNull, isEmpty));

    // The request alone proves nothing — #298 was a request. What was drawn is
    // told apart by its width: the test renderer's own font sets every glyph
    // one em wide, and Barlow's normal cut is wider than its condensed one.
    double width(String? family) => (TextPainter(
          text: TextSpan(
              text: 'Weizen',
              style: TextStyle(
                  fontFamily: family,
                  fontSize: 40,
                  fontWeight: FontWeight.w700)),
          textDirection: TextDirection.ltr,
        )..layout())
        .width;
    final drawn = paragraph.getMaxIntrinsicWidth(double.infinity);
    expect(drawn, closeTo(width(AppFonts.condensed), 0.5));
    expect(drawn, lessThan(width(AppFonts.label) - 4));
    expect(drawn, lessThan(width('no such family') - 40));
  });

  test('tabular figures hold the width of the clock through the day (#298)', () {
    // What JetBrains Mono was bundled for: a clock whose neighbours do not
    // shift as its digits tick. Barlow's tabular figures do it too, which is
    // why the third family could go.
    double width(String time, {required bool tabular}) => (TextPainter(
          text: TextSpan(
            text: time,
            // The clock's own style, so this cannot pass on a copy of it.
            style: TerminalStatus.clockStyle.copyWith(
              fontFeatures: tabular ? null : const [],
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout())
        .width;

    final widths = {
      for (var minute = 0; minute < 24 * 60; minute++)
        width(
          '${'${minute ~/ 60}'.padLeft(2, '0')}:'
          '${'${minute % 60}'.padLeft(2, '0')}',
          tabular: true,
        ).toStringAsFixed(2),
    };
    expect(widths, hasLength(1), reason: 'the clock changed width: $widths');

    // And it is the feature doing it, not a face whose figures are all alike.
    expect(width('11:11', tabular: false),
        lessThan(width('00:00', tabular: false) - 1));
  });
}
