import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/screens/product_selection_screen.dart';
import 'package:clubbar_terminal/screens/shopping_cart_screen.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';

import '../support/real_app.dart';

/// Swapping the palette while a screen is up (#1125).
///
/// The app reads its colours from getters, so nothing about the type system
/// says that a widget already on screen asks again. This walks what is
/// actually painted after a swap and looks for a colour that exists only in
/// the palette that was left.
void main() {
  tearDown(() => AppColors.inForce.value = AppPalette.dark);

  List<Color> tokens(AppPalette p) => [
        p.ground, p.surface, p.well, p.bar, p.border, p.borderStrong, //
        p.ink, p.inkSecondary, p.inkVolume, p.accent, p.onAccent,
        p.accentTint, p.activeChip, p.onActiveChip, p.disabledFill,
        p.success, p.warning, p.warningTint, p.danger, p.dangerTint,
        p.dangerFill, p.onDangerFill, p.scrim,
      ];

  /// Colours of [p] that the other palette does not share.
  Set<int> onlyIn(AppPalette p, AppPalette other) => tokens(p)
      .map((c) => c.toARGB32())
      .toSet()
      .difference(tokens(other).map((c) => c.toARGB32()).toSet());

  /// Every opaque-enough colour painted on screen, with who painted it.
  Map<int, String> painted(WidgetTester tester) {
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

  void expectOnly(WidgetTester tester, AppPalette p, AppPalette other,
      {required String on}) {
    final here = painted(tester);
    final left = onlyIn(other, p);
    expect(
      {for (final e in here.entries) if (left.contains(e.key)) e.key: e.value},
      isEmpty,
      reason: '$on still paints colours of the other palette',
    );
    // The walk saw the screen at all, in the colours it should be in.
    expect(here.keys.toSet().intersection(onlyIn(p, other)).length,
        greaterThanOrEqualTo(4),
        reason: '$on: too few tokens seen for the check above to mean much');
  }

  testWidgets('a swap repaints the product screen and the cart whole, and back',
      (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    final cart = app.read<CartProvider>();
    await tester.runAsync(() async =>
        cart.addItem('int-prod-1', 'Pils 0,5l', 350, 2, 'de'));
    await app.frames(10);

    void swapTo(AppPalette p) => AppColors.inForce.value = p;

    expect(find.byType(ProductSelectionScreen), findsOneWidget);
    expectOnly(tester, AppPalette.dark, AppPalette.light, on: 'products');
    final screen = tester.state(find.byType(ProductSelectionScreen));

    swapTo(AppPalette.light);
    await app.frames(5);
    expectOnly(tester, AppPalette.light, AppPalette.dark, on: 'products');
    expect(tester.state(find.byType(ProductSelectionScreen)), same(screen),
        reason: 'repainted, not rebuilt from scratch');
    expect(cart.items, hasLength(1));

    await tester.tap(find.byKey(const Key('view-cart-button')));
    await app.frames(10);
    expect(find.byType(ShoppingCartScreen), findsOneWidget);
    expectOnly(tester, AppPalette.light, AppPalette.dark, on: 'cart');

    swapTo(AppPalette.dark);
    await app.frames(5);
    expectOnly(tester, AppPalette.dark, AppPalette.light, on: 'cart');

    await app.stop();
  });
}
