import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/widgets/checkout_button.dart';

import '../support/real_app.dart';
import '../test_helpers.dart';

/// The cart's sizes (#1128), measured in the real app at the production type
/// scale on the 1280x800 panel.
void main() {
  setUpAll(loadRealFonts);
  setUp(RealApp.useProductionType);

  Future<void> openCart(WidgetTester tester, RealApp app) async {
    await tester.tap(find.byKey(const Key('view-cart-button')));
    await app.frames(10);
  }

  double sizeOf(WidgetTester tester, Finder text) =>
      tester.widget<Text>(text).style!.fontSize!;

  Finder button(String kind, String productId) =>
      find.byKey(ValueKey('cart-$kind-$productId'));

  testWidgets('a long name, two-digit quantity and three-digit total share '
      'one line', (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    await app.addToCart('int-prod-1', 'Alkoholfreies Weizen', 1250, 12);
    await openCart(tester, app);

    expect(tester.takeException(), isNull);
    final texts = [
      find.text('Alkoholfreies Weizen'),
      find.text('12').hitTestable(),
      // The line's total, then the cart's.
      find.text('150,00\u00a0€').first,
    ];
    for (final text in texts) {
      final paragraph = tester.renderObject<RenderParagraph>(
          find.descendant(of: text, matching: find.byType(RichText)).first);
      expect(paragraph.didExceedMaxLines, isFalse);
      expect(paragraph.size.height, lessThan(34 * 1.5), reason: 'one line');
      expect(sizeOf(tester, text), 34);
    }
    final row = tester.getRect(button('plus', 'int-prod-1')).center.dy;
    for (final text in texts.skip(1)) {
      expect(tester.getCenter(text).dy, closeTo(row, 2));
    }

    expect(sizeOf(tester, find.textContaining('pro Stück')), 24);
    expect(sizeOf(tester, find.byKey(const Key('cart-total'))),
        greaterThanOrEqualTo(56));
    expect(tester.getSize(find.byType(CheckoutButton)).height, 72);
    await app.stop();
  });

  testWidgets('the controls are 64 px and the bin stands apart from minus',
      (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    await app.addToCart('int-prod-1', 'Pils', 350);
    await openCart(tester, app);

    for (final kind in ['minus', 'plus', 'delete']) {
      final size = tester.getSize(button(kind, 'int-prod-1'));
      expect(size.width, greaterThanOrEqualTo(64), reason: kind);
      expect(size.height, greaterThanOrEqualTo(64), reason: kind);
    }
    final bin = tester.getRect(button('delete', 'int-prod-1'));
    final minus = tester.getRect(button('minus', 'int-prod-1'));
    final plus = tester.getRect(button('plus', 'int-prod-1'));
    expect(bin.left - minus.right, greaterThanOrEqualTo(24));
    expect(bin.left - plus.right, greaterThanOrEqualTo(24));
    await app.stop();
  });

  testWidgets('six lines scroll; the total and the pay button stay',
      (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    for (var i = 0; i < 6; i++) {
      await app.addToCart('int-prod-$i', 'Produkt $i', 350);
    }
    await openCart(tester, app);

    Rect total() => tester.getRect(find.byKey(const Key('cart-total')));
    Rect pay() => tester.getRect(find.byType(CheckoutButton));
    final totalBefore = total();
    final payBefore = pay();
    expect(payBefore.bottom, lessThanOrEqualTo(800));

    final list = find.byType(Scrollable).first;
    expect(tester.getRect(list).bottom, lessThanOrEqualTo(totalBefore.top));
    final position = tester.state<ScrollableState>(list).position;
    expect(position.maxScrollExtent, greaterThan(0));

    await tester.drag(list, const Offset(0, -600));
    await app.frames(15);
    expect(position.pixels, greaterThan(0));
    expect(tester.getRect(button('delete', 'int-prod-5')).bottom,
        lessThanOrEqualTo(tester.getRect(list).bottom));
    expect(total(), totalBefore);
    expect(pay(), payBefore);
    await app.stop();
  });
}
