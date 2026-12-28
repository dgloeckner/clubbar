import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/providers/rfid_provider.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/main_layout.dart';

import '../../integration_test/test_helpers.dart';
import '../test_helpers.dart' show useKioskPanel;

/// The terminal's type scale as the club in production runs it. What fits a
/// bar or a row has to fit at this scale, not at the smaller shipped one.
const Map<String, dynamic> kProductionFontSizes = {
  'xs': 20.0, 'sm': 23.0, 'base': 21.0, 'lg': 23.0, //
  'xl': 25.0, 'xxl': 27.0, 'xxxl': 31.0,
};

/// The whole app — router, providers, database — on a 1280 × 800 panel, for
/// tests about what a screen looks like inside its frame.
class RealApp {
  RealApp._(this.tester, this.db);

  final WidgetTester tester;
  final ClubBarDatabase db;

  /// The backend the app believes it is talking to. Set its `healthy` to
  /// false and run a sync cycle to take the terminal offline.
  late final FakeNetworkService network;

  /// [database] seeds the app; the default is the two-product database most
  /// tests need.
  static Future<RealApp> start(
    WidgetTester tester, {
    Future<ClubBarDatabase> Function() database = createTestDatabase,
  }) async {
    useKioskPanel();

    final ClubBarDatabase db = (await tester.runAsync(database))!;
    addTearDown(db.close);
    final app = RealApp._(tester, db);
    await tester.pumpWidget((await tester.runAsync(() => buildTestApp(
          db,
          onNetworkService: (network) => app.network = network,
        )))!);
    await app.frames(10);
    return app;
  }

  /// Runs the rest of the test at [kProductionFontSizes].
  static void useProductionType() {
    final shipped = {
      'xs': AppFontSizes.xs, 'sm': AppFontSizes.sm, //
      'base': AppFontSizes.base, 'lg': AppFontSizes.lg,
      'xl': AppFontSizes.xl, 'xxl': AppFontSizes.xxl,
      'xxxl': AppFontSizes.xxxl,
    };
    addTearDown(() => AppFontSizes.applyConfig(shipped));
    AppFontSizes.applyConfig(kProductionFontSizes);
  }

  BuildContext get shell => tester.element(find.byType(MainLayout));

  T read<T>() => shell.read<T>();

  /// The clock keeps a timer pending, so `pumpAndSettle` never settles.
  Future<void> frames(int count) async {
    for (var i = 0; i < count; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  /// Taps [cardUid] on the reader and waits out the greeting.
  Future<void> signIn([String cardUid = 'test-card-001']) async {
    final rfid = read<RfidProvider>()..startListening(shell);
    await tester.runAsync(() => rfid.handleCardScan(cardUid));
    await frames(25);
  }

  Future<void> addToCart(String productId, String name, int priceCents,
      [int quantity = 1]) async {
    await tester.runAsync(() async => read<CartProvider>()
        .addItem(productId, name, priceCents, quantity, 'de'));
    await frames(10);
  }

  /// Ends the session and lets the timers it started run out.
  Future<void> stop() async {
    read<RfidProvider>().stopListening();
    read<SessionController>().endSession();
    await frames(10);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 30));
  }
}
