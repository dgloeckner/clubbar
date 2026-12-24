import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/widgets/cart_summary_bar.dart';
import 'package:clubbar_terminal/widgets/checkout_button.dart';
import 'package:clubbar_terminal/widgets/clubbar_header.dart';
import 'package:clubbar_terminal/widgets/member_bar.dart';
import 'package:clubbar_terminal/widgets/styled_components/category_chip.dart';

import '../support/real_app.dart';
import '../test_helpers.dart';

/// The frame every screen sits in (#1126), measured in the real app at the
/// production type scale rather than read off a screenshot.
void main() {
  setUpAll(loadRealFonts);
  setUp(RealApp.useProductionType);

  testWidgets('the product screen gives the grid at least 540 px',
      (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();

    expect(tester.getSize(find.byType(MemberBar)).height, 80);
    expect(tester.getSize(find.byType(CategoryChip).first).height, 60);
    expect(tester.getSize(find.byType(CartSummaryBar)).height, 96);
    expect(tester.getSize(find.byType(CheckoutButton)).height, 72);
    expect(tester.getSize(find.byKey(const Key('view-cart-button'))).height, 72);

    expect(
      tester.getSize(find.byType(GridView)).height,
      greaterThanOrEqualTo(540),
    );
    expect(tester.takeException(), isNull);
    await app.stop();
  });

  testWidgets('the bar is the member\'s while one is signed in, and the '
      'club\'s otherwise', (tester) async {
    final app = await RealApp.start(tester);

    expect(find.byType(ClubBarHeader), findsOneWidget);
    expect(find.text('Club Bar'), findsOneWidget);
    expect(tester.getSize(find.byType(ClubBarHeader)).height, 80,
        reason: 'signing in swaps the bar and moves nothing below it');

    await app.signIn();
    expect(find.byType(ClubBarHeader), findsNothing);
    expect(find.text('Club Bar'), findsNothing);
    expect(find.byType(MemberBar), findsOneWidget);
    expect(find.byType(TerminalStatus), findsOneWidget);
    expect(find.byKey(const Key('member-bar-back')), findsNothing);

    await app.addToCart('int-prod-1', 'Pils', 350);
    await tester.tap(find.byKey(const Key('view-cart-button')));
    await app.frames(10);
    expect(find.byKey(const Key('member-bar-back')), findsOneWidget);

    await tester.tap(find.byKey(const Key('member-bar-back')));
    await app.frames(10);
    expect(find.byKey(const Key('member-bar-back')), findsNothing);
    expect(find.byType(CartSummaryBar), findsOneWidget);

    await tester.tap(find.byKey(const Key('member-bar-logout')));
    await app.frames(10);
    expect(find.byType(MemberBar), findsNothing);
    expect(find.byType(ClubBarHeader), findsOneWidget);
    await app.stop();
  });

  testWidgets('the status opens its sheet from either bar', (tester) async {
    final app = await RealApp.start(tester);

    Future<void> openAndClose() async {
      expect(find.text('Übersicht'), findsNothing);
      await tester.tap(find.byWidgetPredicate((w) =>
          w is Text && const {'Online', 'Offline', 'Fehler'}.contains(w.data)));
      await app.frames(6);
      expect(find.text('Übersicht'), findsOneWidget);
      await tester.tap(find.byIcon(Icons.close));
      await app.frames(6);
    }

    await openAndClose();
    await app.signIn();
    await openAndClose();
    await app.stop();
  });

  testWidgets('the cart button counts items, not lines, and keeps its width',
      (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    final button = find.byKey(const Key('view-cart-button'));
    final empty = tester.getRect(button);

    await app.addToCart('int-prod-1', 'Pils', 350, 2);
    await app.addToCart('int-prod-2', 'Cola', 250, 10);

    expect(find.descendant(of: button, matching: find.text('12')),
        findsOneWidget);
    expect(tester.getRect(button), empty,
        reason: 'the pay button beside it must not move under a finger');
    await app.stop();
  });
}
