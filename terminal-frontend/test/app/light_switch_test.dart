import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

import 'package:clubbar_terminal/config/app_config.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/screens/checkout_confirmation_screen.dart';
import 'package:clubbar_terminal/screens/idle_waiting_screen.dart';
import 'package:clubbar_terminal/screens/product_selection_screen.dart';
import 'package:clubbar_terminal/screens/shopping_cart_screen.dart';
import 'package:clubbar_terminal/utils/card_uid.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/member_details_modal.dart';

import '../support/painted_colours.dart';
import '../support/real_app.dart';
import '../test_helpers.dart';

const _dark = AppPalette.dark;
const _light = AppPalette.light;

final _toLight = find.byKey(const Key('palette-light'));
final _toDark = find.byKey(const Key('palette-dark'));

/// The light palette a member may switch to for the length of their own
/// session (#1131), driven through the whole app.
void main() {
  setUpAll(loadRealFonts);
  setUp(RealApp.useProductionType);
  tearDown(() => AppColors.inForce.value = _dark);

  Future<void> openSheet(RealApp app) async {
    await app.tester.tap(find.byKey(const Key('member-bar-name')));
    await app.tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 100)));
    await app.frames(5);
    expect(find.byType(MemberDetailsModal), findsOneWidget);
  }

  Future<void> closeSheet(RealApp app) async {
    await app.tester.tap(find.byIcon(Icons.close));
    await app.frames(5);
    expect(find.byType(MemberDetailsModal), findsNothing);
  }

  /// A session with two Pils in the cart and the light palette on.
  Future<RealApp> lightSession(WidgetTester tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    await app.addToCart('int-prod-1', 'Pils 0,5l', 350, 2);
    await openSheet(app);
    await tester.tap(_toLight);
    await tester.pump();
    await app.frames(3);
    return app;
  }

  void expectDark() {
    expect(AppColors.inForce.value, same(_dark));
  }

  testWidgets('starts dark; the switch lights the sheet, the products, the '
      'cart and the receipt', (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    await app.addToCart('int-prod-1', 'Pils 0,5l', 350, 2);
    expectOnly(tester, _dark, _light, on: 'products');
    await openSheet(app);
    expectOnly(tester, _dark, _light, on: 'the sheet');
    expect(tester.getSize(_toLight).height, greaterThanOrEqualTo(64));
    expect(tester.getSize(_toDark).height, greaterThanOrEqualTo(64));

    await tester.tap(_toLight);
    // The very next frame, not one some way into a transition.
    await tester.pump();
    expect(AppColors.inForce.value, same(_light));
    expectOnly(tester, _light, _dark, on: 'the sheet, one frame later');
    await app.frames(5);
    expectOnly(tester, _light, _dark, on: 'the sheet');

    await closeSheet(app);
    expect(find.byType(ProductSelectionScreen), findsOneWidget);
    expectOnly(tester, _light, _dark, on: 'products');

    await tester.tap(find.byKey(const Key('view-cart-button')));
    await app.frames(10);
    expect(find.byType(ShoppingCartScreen), findsOneWidget);
    expectOnly(tester, _light, _dark, on: 'cart');

    final session = app.read<MembersProvider>().sessionId!;
    GoRouter.of(tester.element(find.byType(ShoppingCartScreen)))
        .go('/confirmation/$session');
    await app.frames(3);
    expect(find.byType(CheckoutConfirmationScreen), findsOneWidget);
    expect(AppColors.inForce.value, same(_light));
    await app.stop();
  });

  testWidgets('and back to dark from the same sheet', (tester) async {
    final app = await lightSession(tester);
    await tester.tap(_toDark);
    await tester.pump();
    expectOnly(tester, _dark, _light, on: 'the sheet');
    await closeSheet(app);
    await app.stop();
  });

  testWidgets('keeps the cart, the sheet and the session', (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    await app.addToCart('int-prod-1', 'Pils 0,5l', 350, 2);
    final before = app.read<MembersProvider>().sessionId;
    final member = app.read<MembersProvider>().selectedMember!.id;
    await openSheet(app);
    final sheet = tester.state(find.byType(MemberDetailsModal));

    await tester.tap(_toLight);
    await app.frames(5);

    expect(tester.state(find.byType(MemberDetailsModal)), same(sheet));
    expect(app.read<CartProvider>().itemCount, 2);
    expect(app.read<MembersProvider>().sessionId, before);
    expect(app.read<MembersProvider>().selectedMember!.id, member);
    await closeSheet(app);
    await app.stop();
  });

  group('dark again after', () {
    testWidgets('sign-out', (tester) async {
      final app = await lightSession(tester);
      await closeSheet(app);
      await tester.tap(find.byKey(const Key('member-bar-logout')));
      await tester.pump();
      expectDark();
      await app.frames(10);
      expect(find.byType(IdleWaitingScreen), findsOneWidget);
      await app.stop();
    });

    testWidgets('the session timeout', (tester) async {
      final app = await lightSession(tester);
      await closeSheet(app);
      // The scan started its timer outside the test's clock; a touch starts
      // one inside it.
      app.read<SessionController>().recordActivity();
      await tester.pump(AppConfig.inactivityTimeout);
      expect(app.read<SessionController>().showTimeoutWarning, isTrue);
      expect(AppColors.inForce.value, same(_light));

      await app.frames(AppConfig.inactivityWarningDuration.inSeconds * 10 + 1);
      expectDark();
      await app.frames(10);
      expect(find.byType(IdleWaitingScreen), findsOneWidget);
      await app.stop();
    });

    testWidgets('the return from the receipt', (tester) async {
      final app = await lightSession(tester);
      await closeSheet(app);
      final session = app.read<MembersProvider>().sessionId!;
      GoRouter.of(tester.element(find.byType(ProductSelectionScreen)))
          .go('/confirmation/$session');
      await tester.pump();
      await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 200)));
      await app.frames(5);
      expect(find.byType(CheckoutConfirmationScreen), findsOneWidget);
      expect(AppColors.inForce.value, same(_light),
          reason: 'the receipt keeps what the member chose');

      await app.frames(AppConfig.receiptAttentionDwell.inSeconds * 10 + 20);
      expect(find.byType(IdleWaitingScreen), findsOneWidget);
      expectDark();
      await app.stop();
    });
  });

  testWidgets('the next member starts dark', (tester) async {
    final app = await lightSession(tester);
    await tester.runAsync(() => app.db.customStatement(
        "INSERT INTO members_cache (id, card_uid, first_name, last_name, "
        "preferred_language, is_active, is_sepa_valid, balance_cents, "
        "updated_at) SELECT 'int-member-2', ?, 'Next', "
        "last_name, preferred_language, is_active, is_sepa_valid, "
        "balance_cents, updated_at FROM members_cache",
        [normalizeCardUid('test-card-002')]));
    await closeSheet(app);
    await tester.tap(find.byKey(const Key('member-bar-logout')));
    await app.frames(10);

    await app.signIn('test-card-002');
    expect(find.byType(ProductSelectionScreen), findsOneWidget);
    expect(app.read<MembersProvider>().selectedMember!.id, 'int-member-2');
    expectOnly(tester, _dark, _light, on: 'products of the next member');
    await openSheet(app);
    expectOnly(tester, _dark, _light, on: 'the sheet of the next member');
    await closeSheet(app);
    await app.stop();
  });

  testWidgets('nothing is stored, and a restarted app starts dark',
      (tester) async {
    final app = await RealApp.start(tester);
    await app.signIn();
    await openSheet(app);

    // SQLite's own count of every row this connection ever wrote.
    Future<int> writes() async => (await tester.runAsync(() => app.db
            .customSelect('SELECT total_changes() AS n')
            .map((row) => row.read<int>('n'))
            .getSingle()))!;
    final before = await writes();
    await tester.tap(_toLight);
    await app.frames(5);
    await tester.tap(_toDark);
    await app.frames(5);
    await tester.tap(_toLight);
    await app.frames(5);
    expect(await writes(), before);

    // Power cut: the session is not ended, the process is simply gone.
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 90));

    final again = await RealApp.start(tester);
    expectDark();
    await again.signIn();
    expectOnly(tester, _dark, _light, on: 'products after the restart');
    await again.stop();
  });

  testWidgets('the start screen is dark while the light choice still stands',
      (tester) async {
    final app = await RealApp.start(tester);
    // The race at sign-out, held still. The router lets nobody with a member
    // onto this screen, so the light palette is put in force under it.
    AppColors.inForce.value = _light;
    await app.frames(5);
    expect(find.byType(IdleWaitingScreen), findsOneWidget);
    expect(AppColors.inForce.value, same(_light));

    expectOnly(tester, _dark, _light, on: 'the start screen', atLeast: 3);
    await app.stop();
  });
}
