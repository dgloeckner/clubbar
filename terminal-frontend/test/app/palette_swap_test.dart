import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/screens/product_selection_screen.dart';
import 'package:clubbar_terminal/screens/shopping_cart_screen.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';

import '../support/painted_colours.dart';
import '../support/real_app.dart';

/// Swapping the palette while a screen is up (#1125).
///
/// The app reads its colours from getters, so nothing about the type system
/// says that a widget already on screen asks again. This walks what is
/// actually painted after a swap and looks for a colour that exists only in
/// the palette that was left.
void main() {
  tearDown(() => AppColors.inForce.value = AppPalette.dark);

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
