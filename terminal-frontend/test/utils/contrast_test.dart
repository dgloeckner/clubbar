import 'package:flutter/material.dart';

import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:flutter_test/flutter_test.dart';

import 'wcag.dart';

/// Contrast floors for the terminal's colour system (#41).
///
/// The terminal is read standing up, at arm's length, on a 10.1″ panel, in
/// bar lighting. Colours that merely look fine on a laptop are not good enough, so
/// the thresholds here are the WCAG 2.1 AA ones and they are checked rather
/// than assumed:
///
///   * **4.5:1** for text — WCAG 1.4.3.
///   * **3:1** for interactive glyphs and other meaningful non-text — 1.4.11.
///
/// The matrix below runs over **both** palettes (#1125) and is the part that
/// keeps this from rotting: a surface or a text role nudged the wrong way fails
/// here before it reaches a member. The named cases after it pin the specific
/// defects #41 reported, so they cannot quietly come back.
void main() {
  group('WCAG contrast math', () {
    // Anchors from the WCAG 2.1 definition — if these drift the rest of the
    // file is measuring nothing.
    test('black on white is 21:1', () {
      expect(contrastRatio(_c('#000000'), _c('#ffffff')), closeTo(21.0, 0.01));
    });

    test('a colour against itself is 1:1', () {
      expect(contrastRatio(_c('#3b82f6'), _c('#3b82f6')), closeTo(1.0, 0.01));
    });

    test('the ratio is symmetric', () {
      expect(
        contrastRatio(_c('#0a1628'), _c('#f1f5f9')),
        closeTo(contrastRatio(_c('#f1f5f9'), _c('#0a1628')), 0.0001),
      );
    });

    // #767676 on white is the canonical "just passes AA" grey.
    test('#767676 on white just clears AA', () {
      final ratio = contrastRatio(_c('#767676'), _c('#ffffff'));
      expect(ratio, greaterThanOrEqualTo(4.5));
      expect(ratio, lessThan(4.6));
    });

    test('alpha compositing matches a hand-computed blend', () {
      // 50% white over black is #808080 (rounding aside).
      final blended = _over(_c('#ffffff').withValues(alpha: 0.5), _c('#000000'));
      expect(blended.r, closeTo(0.5, 0.01));
      expect(blended.g, closeTo(0.5, 0.01));
      expect(blended.b, closeTo(0.5, 0.01));
    });
  });

  for (final MapEntry(key: name, value: p) in _palettes.entries) {
    group('$name palette', () => _paletteFloors(name, p));
  }

  test('AppColors answers for the palette in force', () {
    addTearDown(() => AppColors.inForce.value = AppPalette.dark);

    expect(AppColors.inForce.value, same(AppPalette.dark),
        reason: 'dark is the default');
    expect(AppColors.ink, AppPalette.dark.ink);

    AppColors.inForce.value = AppPalette.light;
    expect(AppColors.ink, AppPalette.light.ink);
    expect(AppColors.accent, AppPalette.light.accent);
  });

  group('the kiosk type scale', () {
    // Reset between tests: AppFontSizes is mutable static state that
    // applyConfig writes to, and a leaked override would make the floors below
    // pass for the wrong reason.
    setUp(_resetFontSizes);
    tearDown(_resetFontSizes);

    test('body text defaults to 16 for the 10.1-inch panel', () {
      expect(AppFontSizes.base, greaterThanOrEqualTo(16.0));
    });

    test('the scale increases monotonically', () {
      final steps = <double>[
        AppFontSizes.xs,
        AppFontSizes.sm,
        AppFontSizes.base,
        AppFontSizes.lg,
        AppFontSizes.xl,
        AppFontSizes.xxl,
        AppFontSizes.xxxl,
      ];
      for (var i = 1; i < steps.length; i++) {
        expect(steps[i], greaterThan(steps[i - 1]),
            reason: 'step $i (${steps[i]}) should exceed ${steps[i - 1]}');
      }
    });

    test('the smallest step stays readable at arm\'s length', () {
      expect(AppFontSizes.xs, greaterThanOrEqualTo(13.0));
    });

    test('a deployment can still override the defaults', () {
      // Raising the shipped default must not cost anyone the escape hatch —
      // a club on a larger panel may well want to go back down.
      AppFontSizes.applyConfig(const {'base': 14, 'xxxl': 30, 'display': 64});
      expect(AppFontSizes.base, 14.0);
      expect(AppFontSizes.xxxl, 30.0);
      expect(AppFontSizes.display, 64.0);
      // Untouched keys keep the shipped default.
      expect(AppFontSizes.lg, 18.0);
    });

    test('the idle headline defaults to 55 and can still be tuned (#303)', () {
      expect(AppFontSizes.display, 55.0);
      AppFontSizes.applyConfig(const {'display': 70});
      expect(AppFontSizes.display, 70.0);
      // Untouched keys keep the shipped default.
      expect(AppFontSizes.xxxl, 26.0);
    });

    // The product name has its own two keys. This group used to pin the floor
    // to `xxxl` when neither was set, so that a terminal kept the size it had.
    // #1127 reverses that on purpose: the larger names arrive with the update,
    // on terminals whose config nobody edits.
    group('the product-name range', () {
      test('starts at 40 and ends at 1.5 x that when not configured', () {
        expect(AppFontSizes.productNameMin, isNull);
        expect(AppFontSizes.productNameMax, isNull);
        expect(AppFontSizes.productNameFloor, 40.0);
        expect(AppFontSizes.productNameCeiling, 60.0);

        AppFontSizes.applyConfig(const {'xxxl': 31});
        expect(AppFontSizes.productNameFloor, 40.0,
            reason: 'the scale the production terminal runs');

        AppFontSizes.applyConfig(const {'xxxl': 44});
        expect(AppFontSizes.productNameFloor, 44.0,
            reason: 'never smaller than a scale a club set larger still');
      });

      test('productNameMin is the floor once set, whatever xxxl is', () {
        AppFontSizes.applyConfig(const {'xxxl': 31, 'productNameMin': 28});
        expect(AppFontSizes.productNameFloor, 28.0);
        expect(AppFontSizes.productNameCeiling, 42.0);
        // Untouched keys keep what they had.
        expect(AppFontSizes.xxxl, 31.0);
      });

      test('productNameMax is the ceiling once set', () {
        AppFontSizes.applyConfig(const {'productNameMin': 28, 'productNameMax': 36});
        expect(AppFontSizes.productNameFloor, 28.0);
        expect(AppFontSizes.productNameCeiling, 36.0);
      });
    });
  });
}

/// Both palettes, by the name a failure should carry.
const _palettes = <String, AppPalette>{
  'dark': AppPalette.dark,
  'light': AppPalette.light,
};

/// The floors one palette has to clear. Written against roles, so that a third
/// palette would be held to the same list.
void _paletteFloors(String name, AppPalette p) {
  // Everything a line of text can be sitting on.
  final surfaces = <String, Color>{
    'ground': p.ground,
    'surface': p.surface,
    'well': p.well,
    'bar': p.bar,
    'accentTint': p.accentTint,
  };

  group('text roles clear AA on every surface', () {
    final text = <String, Color>{
      'ink': p.ink,
      'inkSecondary': p.inkSecondary,
      'inkVolume': p.inkVolume,
      // Roles that carry a meaning and are used as text: a credit balance, a
      // warned tab, an error.
      'success': p.success,
      'warning': p.warning,
      'danger': p.danger,
    };
    for (final t in text.entries) {
      for (final s in surfaces.entries) {
        test('${t.key} on ${s.key}', () {
          _expectText(t.value, s.value, why: '$name ${t.key} on ${s.key}');
        });
      }
    }
  });

  group('text clears AA on the fill it belongs to', () {
    final pairs = <String, (Color, Color)>{
      'onAccent on accent': (p.onAccent, p.accent),
      'onActiveChip on activeChip': (p.onActiveChip, p.activeChip),
      'inkSecondary on disabledFill': (p.inkSecondary, p.disabledFill),
      'ink on warningTint': (p.ink, p.warningTint),
      'inkSecondary on warningTint': (p.inkSecondary, p.warningTint),
      'warning on warningTint': (p.warning, p.warningTint),
      'ink on dangerTint': (p.ink, p.dangerTint),
      'danger on dangerTint': (p.danger, p.dangerTint),
      'onDangerFill on dangerFill': (p.onDangerFill, p.dangerFill),
      // The avatar: initials in the ground colour on an ink disc.
      'ground on ink': (p.ground, p.ink),
    };
    for (final MapEntry(key: what, value: (fg, bg)) in pairs.entries) {
      test(what, () => _expectText(fg, bg, why: '$name $what'));
    }
  });

  group('every edge a member has to find clears 3:1', () {
    for (final s in surfaces.entries) {
      test('borderStrong on ${s.key}', () {
        _expectGlyph(p.borderStrong, s.value,
            why: '$name borderStrong on ${s.key}');
      });
      test('accent on ${s.key}', () {
        // The edge of a tile in the cart, the pay button against its bar.
        _expectGlyph(p.accent, s.value, why: '$name accent on ${s.key}');
      });
    }

    test('the selected category stands off the ground', () {
      _expectGlyph(p.activeChip, p.ground, why: '$name activeChip');
    });
  });

  // The defects #41 reported, each still with a test that would catch it. The
  // colours it named are gone; what went wrong with them can still go wrong.
  group('the failures #41 reported stay fixed', () {
    test('the quietest text is legible, not decorative-only', () {
      // Was a "muted" grey at 3.1:1 on a card. There is no third text step any
      // more: secondary is the quietest one, on the most demanding surface.
      final worst = surfaces.values
          .map((s) => contrastRatio(p.inkSecondary, s))
          .reduce((a, b) => a < b ? a : b);
      expect(worst, greaterThanOrEqualTo(kTextContrastFloor));
    });

    test('secondary text is still visibly quieter than ink', () {
      // Fixing contrast by collapsing the scale would be its own regression:
      // the hierarchy has to survive.
      for (final s in surfaces.entries) {
        expect(
          contrastRatio(p.inkSecondary, s.value),
          lessThan(contrastRatio(p.ink, s.value) * 0.7),
          reason: '$name inkSecondary against ink on ${s.key}',
        );
      }
    });

    test('the volume is quieter than the price beside it', () {
      expect(contrastRatio(p.inkVolume, p.well),
          lessThan(contrastRatio(p.ink, p.well)));
    });

    test('the clock clears AA on the bar', () {
      _expectText(p.inkSecondary, p.bar, why: '$name clock on the top bar');
    });

    test('an alert pill is legible on its own red', () {
      // Red text on a red-tinted surface was 3.9:1: a pill filled with a wash
      // of its own colour and the label drawn over it. The fill is a token of
      // its own now rather than an alpha of the text.
      _expectText(p.danger, p.dangerTint, why: '$name alert pill label');
      _expectGlyph(p.danger, p.bar, why: '$name alert pill edge on the bar');
    });

    test('the cart quantity glyphs read as glyphs, not coloured squares', () {
      // Were 2.7:1 and 3.1:1 — a red minus on red, a green plus on green.
      // Neutral since #1128: ink on the line's own surface, held to the text
      // floor, inside an edge that can be found. The bin is the only control
      // of the line in the danger colour.
      _expectText(p.ink, p.surface, why: '$name − and + on their button');
      _expectGlyph(p.borderStrong, p.surface, why: '$name edge of the button');
      _expectGlyph(p.danger, p.surface, why: '$name bin on its button');
    });

    test('text on the action colour does not borrow a colour that fails', () {
      // Was white on a blue that is an accent and not a fill, 3.7:1. The fill
      // names its own text role, and that role is the one that passes.
      _expectText(p.onAccent, p.accent, why: '$name label on the pay button');
    });

    test('ink on the accent is not a substitute for onAccent everywhere', () {
      // The reason onAccent exists: in at least one palette the ordinary ink
      // fails on the accent, so a call site cannot reach for it.
      expect(
        _palettes.values
            .any((q) => contrastRatio(q.ink, q.accent) < kTextContrastFloor),
        isTrue,
        reason: 'if this ever passes in both palettes, onAccent can go',
      );
    });
  });

  group('what members reported after #41', () {
    test('an ordinary border is why borderStrong exists', () {
      // Members reported not finding the logout control at all: a grey chip
      // whose edge was 1.5:1 on a grey bar. `border` is that kind of edge —
      // right for a tile, wrong for a control that has to be found.
      for (final s in surfaces.entries) {
        expect(contrastRatio(p.border, s.value),
            lessThan(kGlyphContrastFloor),
            reason: 'if this ever clears 3:1 the two borders can be one');
      }
    });

    test('the buttons on the bar have an edge and a legible label', () {
      _expectGlyph(p.borderStrong, p.bar, why: '$name button edge on the bar');
      _expectText(p.ink, p.surface, why: '$name button label');
    });
  });

  group('money keeps its meaning (ADR-0042)', () {
    test('credit, warning and danger are three different colours', () {
      expect({p.success, p.warning, p.danger, p.ink}, hasLength(4));
    });

    test('credit is green, a warned tab amber', () {
      final credit = HSLColor.fromColor(p.success).hue;
      final warned = HSLColor.fromColor(p.warning).hue;
      expect(credit, inInclusiveRange(120, 180));
      expect(warned, inInclusiveRange(20, 50));
    });
  });
}

// --- helpers ---------------------------------------------------------------

void _resetFontSizes() {
  AppFontSizes.xs = 13.0;
  AppFontSizes.sm = 14.0;
  AppFontSizes.base = 16.0;
  AppFontSizes.lg = 18.0;
  AppFontSizes.xl = 20.0;
  AppFontSizes.xxl = 22.0;
  AppFontSizes.xxxl = 26.0;
  AppFontSizes.display = 55.0;
  AppFontSizes.productNameMin = null;
  AppFontSizes.productNameMax = null;
}

Color _c(String hex) => hexToColor(hex);

void _expectText(Color fg, Color bg, {required String why}) =>
    expectTextContrast(fg, bg, why: why);

void _expectGlyph(Color fg, Color bg, {required String why}) =>
    expectGlyphContrast(fg, bg, why: why);

Color _over(Color fg, Color bg) => compositeOver(fg, bg);
