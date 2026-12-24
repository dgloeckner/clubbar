import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/utils/design_tokens.dart';

List<Color> _tokens(AppPalette p) => [
      p.ground, p.surface, p.well, p.bar, p.border, p.borderStrong, //
      p.ink, p.inkSecondary, p.inkVolume, p.accent, p.onAccent,
      p.accentTint, p.activeChip, p.onActiveChip, p.disabledFill,
      p.success, p.warning, p.warningTint, p.danger, p.dangerTint,
      p.dangerFill, p.onDangerFill, p.scrim,
    ];

/// Colours of [p] that the other palette does not share.
Set<int> _onlyIn(AppPalette p, AppPalette other) => _tokens(p)
    .map((c) => c.toARGB32())
    .toSet()
    .difference(_tokens(other).map((c) => c.toARGB32()).toSet());

/// Every opaque-enough colour painted on screen, with who painted it.
Map<int, String> _painted(WidgetTester tester) {
  final found = <int, String>{};
  void add(Color? color, Object who) {
    if (color == null || color.a == 0) return;
    found.putIfAbsent(color.withValues(alpha: 1).toARGB32(), () => '$who');
  }

  void addDecoration(Decoration? d, Object who) {
    if (d is BoxDecoration) {
      add(d.color, who);
      d.gradient?.colors.forEach((c) => add(c, who));
      final border = d.border;
      if (border is Border) {
        for (final side in [border.top, border.bottom, border.left, border.right]) {
          if (side.style != BorderStyle.none) add(side.color, who);
        }
      }
    }
  }

  void visit(RenderObject object) {
    if (object is RenderParagraph) {
      object.text.visitChildren((span) {
        final color = span.style?.color ?? object.text.style?.color;
        add(color, 'text "${span.toPlainText()}"');
        return true;
      });
    } else if (object is RenderDecoratedBox) {
      addDecoration(object.decoration, object.debugCreator ?? object);
    } else if (object is RenderPhysicalShape) {
      add(object.color, object.debugCreator ?? object);
    } else if (object is RenderPhysicalModel) {
      add(object.color, object.debugCreator ?? object);
    }
    // Skips what an Offstage or a covered route does not paint.
    object.visitChildrenForSemantics(visit);
  }

  visit(tester.binding.renderViews.single);
  for (final box in tester.widgetList<ColoredBox>(find.byType(ColoredBox))) {
    add(box.color, box);
  }
  return found;
}

/// That the screen is painted in [p] alone, with no colour left that only
/// [other] has.
void expectOnly(WidgetTester tester, AppPalette p, AppPalette other,
    {required String on, int atLeast = 4}) {
  final here = _painted(tester);
  final left = _onlyIn(other, p);
  expect(
    {for (final e in here.entries) if (left.contains(e.key)) e.key: e.value},
    isEmpty,
    reason: '$on still paints colours of the other palette',
  );
  // The walk saw the screen at all, in the colours it should be in.
  expect(here.keys.toSet().intersection(_onlyIn(p, other)).length,
      greaterThanOrEqualTo(atLeast),
      reason: '$on: too few tokens seen for the check above to mean much');
}
