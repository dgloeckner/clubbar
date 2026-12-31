// The terminal's README clips (plans/2026-12-28-readme-walkthroughs.md).
//
// Each test is one clip: it drives the real app — router, providers, database
// — through one short story, asserts what each caption claims, and captures a
// still under that caption. A still is never captured before its assertion:
// a clip must not be able to record a screen that shows something else.
//
// It runs in the ordinary suite, where it only asserts, so a change that
// breaks a clip fails a pull request instead of the next recording. The stills
// are written when scripts/build-terminal-walkthrough.sh runs it with
// WALKTHROUGH_SCREENSHOTS set; no window, display or device is involved.
//
// The interface is German, as a member sees it; the captions are English, as
// the README is.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/screens/checkout_confirmation_screen.dart';
import 'package:clubbar_terminal/screens/idle_waiting_screen.dart';
import 'package:clubbar_terminal/screens/product_selection_screen.dart';
import 'package:clubbar_terminal/screens/shopping_cart_screen.dart';
import 'package:clubbar_terminal/widgets/member_details_modal.dart';

import '../support/real_app.dart';
import '../test_helpers.dart' show loadRealFonts;
import 'clip_recorder.dart';
import 'walkthrough_data.dart';

void main() {
  // Real fonts whether or not this run records: a still is only worth
  // asserting on if its text takes the room it takes on the terminal.
  setUpAll(loadRealFonts);

  /// A tap, and the real I/O behind it (a cart write, a database read), which
  /// a widget test's fake clock never completes on its own.
  Future<void> tapOn(RealApp app, Finder target, {int frames = 8}) async {
    await app.tester.tap(target);
    await app.tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await app.frames(frames);
  }

  /// Amounts are set with a no-break space before the currency sign, so that
  /// a figure never wraps away from its €. An assertion written with an
  /// ordinary space would compare unequal to a string that looks identical.
  String plain(String text) => text.replaceAll(RegExp('[\u00A0\u202F]'), ' ');

  /// The text a keyed [Text] shows — the cart and receipt totals count up to
  /// their figure, so this is read after the frames that let them arrive.
  String textOf(WidgetTester tester, String key) =>
      plain(tester.widget<Text>(find.byKey(Key(key))).data!);

  /// A [Text] showing exactly [text], spaces compared as [plain] leaves them.
  Finder shows(String text) => find.byWidgetPredicate(
    (widget) => widget is Text && plain(widget.data ?? '') == text,
    description: 'text "$text"',
  );

  Future<void> signOut(RealApp app) async {
    app.read<SessionController>().endSession();
    await app.frames(10);
    expect(find.byType(IdleWaitingScreen), findsOneWidget);
  }

  testWidgets('t1 — tap, pick, pay', (tester) async {
    final clip = ClipRecorder('t1');
    final app = await RealApp.start(
      tester,
      database: createWalkthroughDatabase,
    );

    expect(find.byType(IdleWaitingScreen), findsOneWidget);
    await clip.capture(tester, 'The terminal waits for a member card');

    await app.signIn(kJanaCard);
    expect(find.byType(ProductSelectionScreen), findsOneWidget);
    expect(find.text('Jana Schmidt'), findsOneWidget);
    await clip.capture(tester, 'A tap of the card signs the member in');

    await tapOn(app, find.text('Pils'));
    await tapOn(app, find.text('Pils'));
    await tapOn(app, find.text('Weizen'));
    expect(textOf(tester, 'cart-summary-total'), '10,80 €');
    await clip.capture(tester, 'Tap a product to add it');

    await tapOn(app, find.text('Snacks'));
    await tapOn(app, find.text('Brezel'));
    expect(textOf(tester, 'cart-summary-total'), '13,30 €');
    await clip.capture(tester, 'Snacks and the sauna are one tab away');

    await tapOn(app, find.byKey(const Key('view-cart-button')), frames: 20);
    expect(find.byType(ShoppingCartScreen), findsOneWidget);
    expect(textOf(tester, 'cart-total'), '13,30 €');
    await clip.capture(
      tester,
      'A last look at the cart, for those who want one',
    );

    await tapOn(app, find.byKey(const Key('checkout-button')), frames: 40);
    expect(find.byType(CheckoutConfirmationScreen), findsOneWidget);
    expect(find.text('Prost, Jana!'), findsOneWidget);
    expect(textOf(tester, 'receipt-total'), '13,30 €');
    // 18,50 € before this round, 13,30 € in it.
    expect(textOf(tester, 'receipt-balance'), contains('31,80 €'));
    await clip.capture(
      tester,
      'Booked: four items, four strokes on the Deckel',
    );

    await app.stop();
  });

  testWidgets('t2 — my Deckel', (tester) async {
    final clip = ClipRecorder('t2');
    final app = await RealApp.start(
      tester,
      database: createWalkthroughDatabase,
    );
    app.network.history[kJanaId] = janaHistory();

    await app.signIn(kJanaCard);
    expect(shows('Offener Betrag: 18,50 €'), findsOneWidget);
    await clip.capture(tester, 'The open tab is always in view');

    await tapOn(app, find.byKey(const Key('member-bar-purchases')), frames: 30);
    expect(find.byType(MemberDetailsModal), findsOneWidget);
    expect(find.text('Meine Buchungen'), findsOneWidget);
    expect(find.text('Sauna-Session'), findsOneWidget);
    expect(find.textContaining('Pils'), findsWidgets);
    await clip.capture(tester, 'Every booking on it, day by day');

    await tapOn(app, find.byKey(const Key('palette-light')), frames: 20);
    expect(app.read<SessionController>().lightPalette, isTrue);
    expect(find.byType(MemberDetailsModal), findsOneWidget);
    await clip.capture(tester, 'Dark or light, as the member prefers');

    // The sheet closes itself once the language has changed (#294).
    await tapOn(app, find.text('English'), frames: 30);
    expect(find.byType(MemberDetailsModal), findsNothing);
    expect(find.text('Wheat beer'), findsOneWidget);
    expect(shows('Open tab: €18.50'), findsOneWidget);
    await clip.capture(tester, '…and in the member\'s own language');

    await app.stop();
  });

  testWidgets('t3 — when the bar says no', (tester) async {
    final clip = ClipRecorder('t3');
    final app = await RealApp.start(
      tester,
      database: createWalkthroughDatabase,
    );

    // -- Jugendschutz (ADR-0045): Tim is fifteen, the beers need sixteen --
    await app.signIn(kTimCard);
    expect(find.text('Erst ab 16 Jahren'), findsNWidgets(3));
    await tapOn(app, find.text('Pils'));
    expect(
      textOf(tester, 'cart-summary-total'),
      '0,00 €',
      reason: 'a tile he is too young for must not reach the cart',
    );
    await clip.capture(
      tester,
      'Under 16: beer stays on show and cannot be bought',
    );
    await signOut(app);

    // -- Credit limit (ADR-0047): Max is at 82 € of 100 € --
    await app.signIn(kMaxCard);
    expect(find.textContaining('Du näherst dich deinem Limit'), findsOneWidget);
    await clip.capture(
      tester,
      'Close to the credit limit: a warning, still served',
    );

    for (var i = 0; i < 6; i++) {
      await tapOn(app, find.text('Pils'), frames: 3);
    }
    await app.frames(10);
    expect(
      find.textContaining('Limit erreicht – bitte Artikel entfernen'),
      findsOneWidget,
    );
    await tapOn(app, find.byKey(const Key('checkout-button')), frames: 20);
    expect(
      find.byType(CheckoutConfirmationScreen),
      findsNothing,
      reason: 'a cart over the limit must not check out',
    );
    await clip.capture(
      tester,
      'Over it: checkout waits until something comes out',
    );
    await signOut(app);

    // -- Offline-first: the network goes, the bar stays open --
    app.network.healthy = false;
    await tester.runAsync(() => app.read<SyncProvider>().startSync());
    await app.frames(10);
    expect(app.read<SyncProvider>().connectionStatus, ConnectionStatus.offline);
    expect(find.text('Offline'), findsOneWidget);
    await clip.capture(tester, 'No network: the terminal says so');

    await app.signIn(kJanaCard);
    expect(find.byType(ProductSelectionScreen), findsOneWidget);
    await tapOn(app, find.text('Pils'));
    await tapOn(app, find.byKey(const Key('checkout-button')), frames: 40);
    expect(find.byType(CheckoutConfirmationScreen), findsOneWidget);
    final booked = (await tester.runAsync(
      () => app.db.select(app.db.transactionsLocal).get(),
    ))!;
    final waiting = booked.where((t) => t.memberId == kJanaId && t.synced == 0);
    expect(
      waiting,
      hasLength(1),
      reason: 'the sale is held locally until the backend is back',
    );
    await clip.capture(
      tester,
      '…and still books: the sale syncs when it is back',
    );

    await app.stop();
  });
}
