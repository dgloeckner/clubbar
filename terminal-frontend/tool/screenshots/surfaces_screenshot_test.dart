// Screenshot harness for every surface of the terminal, in both palettes
// (#1123).
//
// Not part of the test suite: it lives outside `test/` so `flutter test` never
// runs it, and it asserts nothing about the pixels. Run it to look at a change
// on all the surfaces it can reach, rather than on the one it was meant for:
//
//   flutter test tool/screenshots/surfaces_screenshot_test.dart \
//     --update-goldens \
//     --dart-define=PALETTE=dark \
//     --dart-define=SHOT_DIR=/tmp/shots
//
// `--plain-name products` renders one scene. The frames are 1280x800 at a
// device pixel ratio of 1 and at the production type scale — what the panel in
// the clubhouse shows — and go through the real app: an in-memory database, a
// card scan, taps on tiles.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

import 'package:clubbar_terminal/config/app_config.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/generated/terminal.swagger.dart';
import 'package:clubbar_terminal/main.dart';
import 'package:clubbar_terminal/models/cart_item.dart';
import 'package:clubbar_terminal/models/terminal_error.dart';
import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/providers/quarantine_provider.dart';
import 'package:clubbar_terminal/providers/rfid_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/repository/members_repository.dart';
import 'package:clubbar_terminal/repository/products_repository.dart';
import 'package:clubbar_terminal/screens/checkout_confirmation_screen.dart';
import 'package:clubbar_terminal/screens/product_selection_screen.dart';
import 'package:clubbar_terminal/screens/shopping_cart_screen.dart';
import 'package:clubbar_terminal/services/cart_service.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/dispenser_client.dart';
import 'package:clubbar_terminal/services/dispenser_health_service.dart';
import 'package:clubbar_terminal/services/rfid_reader_health_service.dart';
import 'package:clubbar_terminal/services/sound_service.dart';
import 'package:clubbar_terminal/services/sync_service.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/beer_mat.dart';
import 'package:clubbar_terminal/widgets/dispenser_error_dialog.dart';
import 'package:clubbar_terminal/widgets/dispensing_progress_dialog.dart';
import 'package:clubbar_terminal/widgets/error_modal.dart';
import 'package:clubbar_terminal/widgets/loading_overlay.dart';
import 'package:clubbar_terminal/widgets/main_layout.dart';
import 'package:clubbar_terminal/widgets/status_info_modal.dart';

import '../../integration_test/test_helpers.dart';

const _paletteName = String.fromEnvironment('PALETTE', defaultValue: 'dark');
const _shotDir = String.fromEnvironment('SHOT_DIR', defaultValue: 'out/surfaces');

/// `fontSizes` as the production terminal's config.json has it.
const _productionScale = {
  'xs': 20.0,
  'sm': 23.0,
  'base': 21.0,
  'lg': 23.0,
  'xl': 25.0,
  'xxl': 27.0,
  'xxxl': 31.0,
};

/// The test renderer draws every glyph as a box unless real fonts are loaded.
Future<void> _loadFonts() async {
  final root = Platform.environment['FLUTTER_ROOT'];
  if (root == null) {
    throw StateError('FLUTTER_ROOT is unset — run this through `flutter test`.');
  }
  final material = '$root/bin/cache/artifacts/material_fonts';

  Future<void> load(String family, List<String> paths) async {
    final loader = FontLoader(family);
    for (final path in paths) {
      final file = File(path);
      if (!file.existsSync()) continue;
      loader.addFont(file
          .readAsBytes()
          .then((b) => ByteData.view(Uint8List.fromList(b).buffer)));
    }
    await loader.load();
  }

  await load('Roboto', [
    '$material/Roboto-Regular.ttf',
    '$material/Roboto-Medium.ttf',
    '$material/Roboto-Bold.ttf',
  ]);
  // A style that names no family falls back to the test renderer's own font of
  // boxes; on the terminal it gets the platform default.
  await load('MaterialIcons', ['$material/MaterialIcons-Regular.otf']);
  await load('Barlow',
      ['assets/fonts/Barlow-Medium.ttf', 'assets/fonts/Barlow-SemiBold.ttf']);
  await load('Barlow Semi Condensed', [
    'assets/fonts/BarlowSemiCondensed-SemiBold.ttf',
    'assets/fonts/BarlowSemiCondensed-Bold.ttf',
  ]);
  // What the status sheet's `monospace` resolves to on the terminal.
  await load('monospace', ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf']);
}

final _t0 = DateTime.parse('2025-02-01T10:00:00Z');

Category _category(String id, String de, String en, String icon) => Category(
      id: id,
      names: {'de': de, 'en': en},
      iconName: icon,
      isActive: true,
      createdAt: _t0,
      updatedAt: _t0,
    );

Product _product(String id, String category, String icon, String de, String en,
        int cents, [int? volumeMl]) =>
    Product(
      id: id,
      iconName: icon,
      categoryId: category,
      names: {'de': de, 'en': en},
      descriptions: null,
      priceCents: cents,
      volumeMl: volumeMl,
      isActive: true,
      createdAt: _t0,
      updatedAt: _t0,
    );

Member _member(String id, String card, String first, String last) => Member(
      id: id,
      cardUid: card,
      firstName: first,
      lastName: last,
      preferredLanguage: 'de',
      isActive: true,
      isSepaValid: true,
      createdAt: _t0,
      updatedAt: _t0,
    );

/// A catalogue the size of a real club's: a drinks category where every
/// product has a size (ADR-0056), one where some do, one with three products.
final _products = [
  _product('p-pils', 'drinks', 'beer-pils', 'Pils', 'Pils', 350, 500),
  _product('p-helles', 'drinks', 'beer-pils', 'Helles', 'Lager', 350, 500),
  _product('p-weizen', 'drinks', 'beer-weizen', 'Weizen', 'Wheat beer', 380, 500),
  _product('p-radler', 'drinks', 'beer-radler', 'Radler', 'Shandy', 300, 500),
  _product('p-alkfrei', 'drinks', 'beer-weizen', 'Alkoholfreies Weizen',
      'Alcohol-free wheat beer', 350, 500),
  _product('p-weinschorle', 'drinks', 'spritzer-apple', 'Weinschorle',
      'Wine spritzer', 300, 250),
  _product('p-aperol', 'drinks', 'spritzer-apple', 'Aperol Spritz',
      'Aperol Spritz', 550, 200),
  _product('p-apfelschorle', 'drinks', 'spritzer-apple', 'Apfelschorle',
      'Apple spritzer', 250, 500),
  _product('p-spezi', 'drinks', 'water-small', 'Cola-Mix', 'Cola mix', 250, 500),
  _product('p-wasser', 'drinks', 'water-small', 'Wasser', 'Water', 200, 750),
  _product('p-johannis', 'drinks', 'spritzer-apple', 'Johannisbeerschorle',
      'Currant spritzer', 250, 500),
  _product('p-kaffee', 'hot', 'coffee', 'Kaffee', 'Coffee', 200),
  _product('p-tee', 'hot', 'coffee', 'Tee', 'Tea', 150),
  _product('p-kakao', 'hot', 'coffee', 'Heiße Schokolade', 'Hot chocolate',
      250, 250),
  _product('p-brezel', 'snacks', 'food-bretzel', 'Brezel', 'Pretzel', 250),
  _product('p-nuesse', 'snacks', 'food-crackers', 'Erdnüsse', 'Peanuts', 150),
  _product('p-chips', 'snacks', 'food-crisps', 'Chips', 'Crisps', 200),
  _product('p-sauna', 'sauna', 'sauna-session', 'Sauna-Session',
      'Sauna session', 500),
  _product('p-token', 'sauna', 'sauna-token', 'Sauna-Token', 'Sauna token', 200),
  _product('p-handtuch', 'sauna', 'sauna-towel', 'Handtuch-Verleih',
      'Towel rental', 200),
];

Product _byId(String id) => _products.firstWhere((p) => p.id == id);

Future<ClubBarDatabase> _database() async {
  final db = ClubBarDatabase.forTesting(NativeDatabase.memory());
  final products = ProductsRepository(db);
  final members = MembersRepository(db);

  await products.upsertCategories([
    _category('drinks', 'Getränke', 'Drinks', 'beer-pils'),
    _category('hot', 'Heißgetränke', 'Hot drinks', 'coffee'),
    _category('sauna', 'Sauna', 'Sauna', 'sauna-token'),
    _category('snacks', 'Snacks', 'Snacks', 'food-bretzel'),
  ]);
  await products.upsertProducts(_products);
  await members.upsertMembers([
    _member('m-jane', 'card-jane', 'Jane', 'Smith'),
    _member('m-max', 'card-max', 'Maximilian', 'Müller-Lüdenscheidt'),
  ]);

  await members.updateMemberBalance('m-jane', 1250);
  // Inside the credit limit's warning band (80 % of the default ceiling).
  await members.updateMemberBalance('m-max', 8200);
  return db;
}

/// Purchases over the last few days, so the member sheet has a list.
Future<void> _addHistory(ClubBarDatabase db) async {
  var n = 0;
  Future<void> buy(String id, int daysAgo, int hour, int times) async {
    final day = DateTime.now().subtract(Duration(days: daysAgo));
    for (var i = 0; i < times; i++) {
      n++;
      await db.into(db.transactionsLocal).insert(
            TransactionsLocalCompanion.insert(
              id: 'tx-$n',
              memberId: 'm-jane',
              productId: Value(id),
              amountCents: _byId(id).priceCents,
              transactionType: 'purchase',
              createdAt: DateTime(day.year, day.month, day.day, hour, i)
                  .toUtc()
                  .toIso8601String(),
            ),
          );
    }
  }

  await buy('p-pils', 1, 21, 4);
  await buy('p-brezel', 1, 20, 1);
  await buy('p-alkfrei', 3, 19, 2);
  await buy('p-sauna', 3, 18, 1);
  await buy('p-wasser', 8, 20, 3);
}

class _MockSync extends Mock implements SyncProvider {}

class _MockReader extends Mock implements RfidReaderHealthService {}

class _MockDispenserHealth extends Mock implements DispenserHealthService {}

class _MockConfig extends Mock implements ConfigService {}

class _MockCartService extends Mock implements CartService {}

SyncProvider _sync({CredentialRefusalReason? refusal, bool mismatch = false}) {
  final sync = _MockSync();
  when(() => sync.addListener(any())).thenReturn(null);
  when(() => sync.removeListener(any())).thenReturn(null);
  when(() => sync.dispose()).thenReturn(null);
  when(() => sync.connectionStatus).thenReturn(
      refusal != null || mismatch
          ? ConnectionStatus.error
          : ConnectionStatus.online);
  when(() => sync.isSyncing).thenReturn(false);
  when(() => sync.lastSyncTime).thenReturn(DateTime(2026, 8, 30, 21, 14, 6));
  when(() => sync.lastSuccessfulTransactionSync)
      .thenReturn(DateTime(2026, 8, 30, 21, 13, 58));
  when(() => sync.retryCount).thenReturn(0);
  when(() => sync.lastError).thenReturn(null);
  when(() => sync.degradedSince).thenReturn(null);
  when(() => sync.credentialExpired).thenReturn(refusal != null);
  when(() => sync.credentialRefusal).thenReturn(refusal);
  when(() => sync.pairingMismatch).thenReturn(mismatch);
  when(() => sync.pairingMismatchTransactionCount).thenReturn(3);
  return sync;
}

RfidReaderHealthService _reader(RfidReaderStatus status) {
  final reader = _MockReader();
  when(() => reader.addListener(any())).thenReturn(null);
  when(() => reader.removeListener(any())).thenReturn(null);
  when(() => reader.status).thenReturn(status);
  when(() => reader.isDisconnected)
      .thenReturn(status == RfidReaderStatus.disconnected);
  when(() => reader.lastSeenAt).thenReturn(DateTime(2026, 8, 30, 20, 14));
  return reader;
}


void main() {
  setUpAll(() async {
    registerFallbackValue(() {});
    await _loadFonts();
    _applyPalette();
  });

  setUp(() {
    final shipped = {
      'xs': AppFontSizes.xs,
      'sm': AppFontSizes.sm,
      'base': AppFontSizes.base,
      'lg': AppFontSizes.lg,
      'xl': AppFontSizes.xl,
      'xxl': AppFontSizes.xxl,
      'xxxl': AppFontSizes.xxxl,
    };
    addTearDown(() => AppFontSizes.applyConfig(shipped));
    AppFontSizes.applyConfig(_productionScale);
  });

  /// The clock's minute timer keeps pumpAndSettle from ever settling.
  Future<void> frames(WidgetTester tester, [int count = 15]) async {
    for (var i = 0; i < count; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> shoot(WidgetTester tester, String name) async {
    await expectLater(
      find.byType(ClubBarTerminalApp),
      matchesGoldenFile('$_shotDir/$name-$_paletteName.png'),
    );
  }

  /// Real I/O (the database, temp files) never completes inside a widget
  /// test's fake-async zone.
  Future<void> io(WidgetTester tester, [int ms = 60]) => tester.runAsync(
      () => Future<void>.delayed(Duration(milliseconds: ms)));

  BuildContext shell(WidgetTester tester) =>
      tester.element(find.byType(MainLayout));

  Future<ClubBarDatabase> boot(
    WidgetTester tester, {
    SyncProvider? sync,
    RfidReaderHealthService? reader,
    Future<void> Function(ClubBarDatabase db)? seed,
  }) async {
    await tester.binding.setSurfaceSize(const Size(1280, 800));
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    final db = (await tester.runAsync(_database))!;
    addTearDown(db.close);
    if (seed != null) await tester.runAsync(() => seed(db));

    final app = (await tester.runAsync(() => buildTestApp(db)))!
        as ClubBarTerminalApp;
    await tester.pumpWidget(ClubBarTerminalApp(
      database: app.database,
      localeProvider: app.localeProvider,
      membersProvider: app.membersProvider,
      productsProvider: app.productsProvider,
      cartProvider: app.cartProvider,
      sessionController: app.sessionController,
      syncProvider: sync ?? app.syncProvider,
      quarantineProvider: app.quarantineProvider,
      membersRepository: app.membersRepository,
      transactionsRepository: app.transactionsRepository,
      configService: app.configService,
      networkService: app.networkService,
      soundService: app.soundService,
      rfidReaderHealthService: reader,
    ));
    await io(tester);
    await frames(tester, 20);
    return db;
  }

  Future<void> scan(WidgetTester tester, String card,
      {bool settle = true}) async {
    final context = shell(tester);
    final rfid = context.read<RfidProvider>();
    rfid.startListening(context);
    addTearDown(rfid.stopListening);
    await tester.runAsync(() => rfid.handleCardScan(card));
    // The switch in the member sheet, without opening it.
    if (context.mounted) {
      context
          .read<SessionController>()
          .setLightPalette(_paletteName == 'light');
    }
    if (settle) {
      await frames(tester, 25);
      expect(find.byType(ProductSelectionScreen), findsOneWidget);
    }
  }

  Future<void> add(WidgetTester tester, Map<String, int> quantities) async {
    final cart = shell(tester).read<CartProvider>();
    for (final MapEntry(key: id, value: quantity) in quantities.entries) {
      final product = _byId(id);
      await tester.runAsync(() async => cart.addItem(
          product.id,
          (product.names as Map)['de'] as String,
          product.priceCents,
          quantity,
          'de',
          iconName: product.iconName));
    }
    await io(tester);
    await frames(tester, 12);
  }

  Future<void> openCart(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('view-cart-button')));
    await frames(tester, 20);
    expect(find.byType(ShoppingCartScreen), findsOneWidget);
  }

  Future<void> checkout(WidgetTester tester) async {
    await tester.tap(find.byKey(const Key('checkout-button')));
    await tester.pump();
    for (var i = 0; i < 10; i++) {
      await io(tester, 30);
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(find.byType(CheckoutConfirmationScreen), findsOneWidget);
    await frames(tester, 20);
  }

  /// Timers (inactivity, auto-return) must be gone before the test ends.
  Future<void> done(WidgetTester tester) async {
    shell(tester).read<SessionController>().endSession();
    await frames(tester);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 30));
  }

  testWidgets('start', (tester) async {
    await boot(tester);
    await shoot(tester, 'start');
    await done(tester);
  });

  testWidgets('start reader offline', (tester) async {
    await boot(tester, reader: _reader(RfidReaderStatus.disconnected));
    await shoot(tester, 'start-reader-offline');
    await done(tester);
  });

  testWidgets('login', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane', settle: false);
    await tester.pump();
    await frames(tester, 6);
    await shoot(tester, 'login');
    await frames(tester, 25);
    await done(tester);
  });

  testWidgets('products', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    await shoot(tester, 'products');
    await add(tester, {'p-pils': 2, 'p-alkfrei': 1});
    await shoot(tester, 'products-cart');
    await tester.tap(find.text('Heißgetränke'));
    await frames(tester);
    await shoot(tester, 'products-some-volumes');
    await tester.tap(find.text('Snacks').first);
    await frames(tester);
    await shoot(tester, 'products-three');
    await done(tester);
  });

  testWidgets('banners', (tester) async {
    await boot(tester);
    await scan(tester, 'card-max');
    await add(tester, {'p-pils': 1});
    await shoot(tester, 'products-limit-near');
    await add(tester, {'p-aperol': 4});
    // ignore: invalid_use_of_protected_member
    final cart = shell(tester).read<CartProvider>();
    // ignore: invalid_use_of_protected_member
    cart.emitError(TerminalErrorKey.checkoutCancelled);
    // ignore: invalid_use_of_protected_member, invalid_use_of_visible_for_testing_member
    cart.notifyListeners();
    await frames(tester);
    await shoot(tester, 'products-limit-reached');
    await openCart(tester);
    await shoot(tester, 'cart-limit-reached');
    await done(tester);
  });

  testWidgets('alerts', (tester) async {
    await boot(
      tester,
      sync: _sync(
          refusal: CredentialRefusalReason.expired, mismatch: true),
      reader: _reader(RfidReaderStatus.disconnected),
      seed: (db) async {
        await db.into(db.transactionsLocal).insert(
              TransactionsLocalCompanion.insert(
                id: 'q-1',
                memberId: 'm-jane',
                productId: const Value('p-pils'),
                amountCents: 350,
                transactionType: 'purchase',
                createdAt: '2026-08-28T19:12:00Z',
                quarantinedAt: const Value('2026-08-28T19:13:00Z'),
                quarantineReason: const Value('member_not_found'),
              ),
            );
      },
    );
    await shoot(tester, 'start-alerts');
    await scan(tester, 'card-jane');
    await shoot(tester, 'products-alerts');
    showFailed(tester);
    await frames(tester);
    await shoot(tester, 'dialog-failed-sales');
    Navigator.of(tester.element(find.byKey(const Key('failed-sales-dialog'))))
        .pop();
    await frames(tester);
    await tester.tap(find.byKey(const Key('pairing-mismatch-banner')));
    await frames(tester);
    await shoot(tester, 'dialog-pairing-mismatch');
    Navigator.of(
            tester.element(find.byKey(const Key('pairing-mismatch-dialog'))))
        .pop();
    await frames(tester);
    await tester.tap(find.byKey(const Key('credential-expired-banner')));
    await frames(tester);
    await shoot(tester, 'dialog-credential');
    Navigator.of(
            tester.element(find.byKey(const Key('credential-expired-dialog'))))
        .pop();
    await frames(tester);
    await done(tester);
  });

  testWidgets('cart', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    await add(tester, {'p-pils': 2, 'p-alkfrei': 1, 'p-brezel': 1});
    await openCart(tester);
    await shoot(tester, 'cart');
    await add(tester, {
      'p-alkfrei': 11,
      'p-wasser': 1,
      'p-chips': 1,
      'p-johannis': 2,
    });
    await shoot(tester, 'cart-six-lines');
    await done(tester);
  });

  testWidgets('receipt', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    await add(tester, {'p-pils': 2, 'p-alkfrei': 1});
    await openCart(tester);
    await checkout(tester);
    await shoot(tester, 'receipt');
    await done(tester);
  });

  // The Bierdeckel at every size its strokes are fitted to (#1135).
  for (final strokes in const [1, 3, 4, 5, 8, 12, 15]) {
    testWidgets('receipt strokes $strokes', (tester) async {
      await boot(tester);
      await scan(tester, 'card-jane');
      await add(tester, {'p-nuesse': strokes});
      await openCart(tester);
      await checkout(tester);
      await frames(tester, 50);
      await shoot(tester, 'receipt-strokes-$strokes');
      await done(tester);
    });
  }

  testWidgets('receipt round', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    await add(tester, {
      'p-pils': 4,
      'p-alkfrei': 2,
      'p-brezel': 2,
      'p-wasser': 1,
      'p-chips': 1,
      'p-johannis': 2,
      'p-sauna': 1,
      'p-handtuch': 2,
    });
    await openCart(tester);
    await checkout(tester);
    await shoot(tester, 'receipt-round');
    await done(tester);
  });

  testWidgets('receipt partial', (tester) async {
    final db = await boot(tester);
    await scan(tester, 'card-jane');
    final session = shell(tester).read<MembersProvider>().sessionId!;
    // Five asked for, three came out of the dispenser.
    await tester.runAsync(() async {
      for (var i = 0; i < 3; i++) {
        await db.into(db.transactionsLocal).insert(
              TransactionsLocalCompanion.insert(
                id: 'tx-partial-$i',
                memberId: 'm-jane',
                sessionId: Value(session),
                productId: const Value('p-sauna'),
                amountCents: _byId('p-sauna').priceCents,
                unitPriceCents: Value(_byId('p-sauna').priceCents),
                dispenserRequested: const Value(5),
                transactionType: 'purchase',
                createdAt: DateTime.now().toUtc().toIso8601String(),
              ),
            );
      }
    });
    GoRouter.of(tester.element(find.byType(ProductSelectionScreen)))
        .go('/confirmation/$session');
    await io(tester);
    await frames(tester, 20);
    await shoot(tester, 'receipt-partial');
    await done(tester);
  });

  // The pencil at 0, 25, 50, 75 and 100 % of its run (#1129).
  for (final strokes in const [3, 15]) {
    testWidgets('deckel strip $strokes', (tester) async {
      const strip = Size(5 * 490 + 20, 510);
      await tester.binding.setSurfaceSize(strip);
      tester.view.physicalSize = strip;
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final mats = [for (var i = 0; i < 5; i++) GlobalKey<_HeldFrameState>()];
      await tester.pumpWidget(ColoredBox(
        color: AppColors.ground,
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              for (final key in mats)
                _HeldFrame(
                  key: key,
                  child: BeerMat(
                      size: 470, strokes: strokes, rimText: 'FRGS Ruderbar'),
                ),
            ],
          ),
        ),
      ));
      await tester.pump();
      mats.first.currentState!.hold();
      await tester.pump();
      for (final mat in mats.skip(1)) {
        await tester.pump(BeerMat.drawDuration(strokes) * 0.25);
        mat.currentState!.hold();
        await tester.pump();
      }
      await expectLater(
        find.byType(Row),
        matchesGoldenFile('$_shotDir/deckel-strip-$strokes-$_paletteName.png'),
      );
    });
  }

  // Finished mats side by side, as in the target picture of #1135.
  testWidgets('deckel counts', (tester) async {
    const strip = Size(7 * 330 + 20, 320);
    await tester.binding.setSurfaceSize(strip);
    tester.view.physicalSize = strip;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MediaQuery(
      data: const MediaQueryData(disableAnimations: true),
      child: ColoredBox(
        color: AppColors.ground,
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              for (final strokes in const [0, 1, 3, 5, 8, 12, 15])
                BeerMat(size: 300, strokes: strokes, rimText: 'Club Bar'),
            ],
          ),
        ),
      ),
    ));
    await expectLater(
      find.byType(Row),
      matchesGoldenFile('$_shotDir/deckel-counts-$_paletteName.png'),
    );
  });

  testWidgets('member sheet', (tester) async {
    final db = await boot(tester);
    await scan(tester, 'card-jane');
    // After the start-up sync, which would have taken them off the terminal.
    await tester.runAsync(() => _addHistory(db));
    await tester.tap(find.byKey(const Key('member-bar-name')));
    await io(tester, 200);
    await frames(tester);
    await shoot(tester, 'member-sheet');
    Navigator.of(tester.element(find.byIcon(Icons.close))).pop();
    await frames(tester);
    await done(tester);
  });

  testWidgets('member sheet long name', (tester) async {
    final db = await boot(tester);
    await tester.runAsync(() async {
      await db.customStatement(
          "UPDATE members_cache SET first_name = 'Maximilian-Alexander', "
          "last_name = 'von Mustermann-Schönfelder'");
      await _addHistory(db);
    });
    await scan(tester, 'card-jane');
    await tester.tap(find.byKey(const Key('member-bar-name')));
    await io(tester, 200);
    await frames(tester);
    await shoot(tester, 'member-sheet-long-name');
    Navigator.of(tester.element(find.byIcon(Icons.close))).pop();
    await frames(tester);
    await done(tester);
  });

  testWidgets('status sheet', (tester) async {
    await boot(tester, reader: _reader(RfidReaderStatus.connected));
    showStatusInfoModal(tester.element(find.byType(Scaffold).first));
    await io(tester, 100);
    await frames(tester);
    await shoot(tester, 'status-sheet');
    Navigator.of(tester.element(find.byIcon(Icons.close))).pop();
    await frames(tester);
    await done(tester);
  });

  testWidgets('status dispenser', (tester) async {
    await boot(tester, reader: _reader(RfidReaderStatus.connected));
    final health = _MockDispenserHealth();
    when(() => health.addListener(any())).thenReturn(null);
    when(() => health.removeListener(any())).thenReturn(null);
    when(() => health.checkNow()).thenAnswer((_) async {});
    when(() => health.currentHealth).thenReturn(DispenserHealth.fromJson({
      'status': 'ok',
      'uptime': 93784,
      'firmware': '1.4.2',
      'dispenser': 'idle',
      'metrics': {
        'total_dispenses': 128,
        'successful': 124,
        'jams': 3,
        'partial': 1,
        'failures': 1,
      },
      'wifi': {'rssi': -61, 'ip': '192.168.1.42', 'ssid': 'Clubhaus'},
      'error_history': [
        {'code': 3, 'type': 'JAM', 'timestamp': 5400000, 'cleared': true},
        {'code': 7, 'type': 'EMPTY', 'timestamp': 91800000, 'cleared': false},
      ],
    }));
    const under = Key('under-the-health-service');
    BuildContext inside() => tester.element(find.byKey(under));
    unawaited(showDialog<void>(
      context: tester.element(find.byType(Scaffold).first),
      barrierColor: Colors.transparent,
      builder: (_) => ChangeNotifierProvider<DispenserHealthService>.value(
        value: health,
        child: const SizedBox.shrink(key: under),
      ),
    ));
    await frames(tester);
    showStatusInfoModal(inside());
    await io(tester, 100);
    await frames(tester);
    await tester.tap(find.text('Ausgabegerät-Status'));
    await frames(tester);
    await shoot(tester, 'status-dispenser');
    Navigator.of(inside()).pop();
    Navigator.of(inside()).pop();
    await frames(tester);
    await done(tester);
  });

  testWidgets('dialogs', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    BuildContext screen() => tester.element(find.byType(ProductSelectionScreen));

    showErrorModal(
        screen(), 'Die Buchung konnte nicht gespeichert werden. Bitte versuche es noch einmal.',
        onRetry: () {});
    await frames(tester);
    await shoot(tester, 'dialog-error');
    Navigator.of(tester.element(find.byType(AlertDialog))).pop();
    await frames(tester);

    DispenserErrorDialog.show(screen(), DispenserErrorType.offline);
    await frames(tester);
    await shoot(tester, 'dialog-dispenser-offline');
    Navigator.of(tester.element(find.byType(AlertDialog))).pop(false);
    await frames(tester);
    await done(tester);
  });

  testWidgets('dispensing', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    final config = _MockConfig();
    when(() => config.dispenserBaseUrl).thenReturn('http://localhost:2');
    when(() => config.dispenserApiKey).thenReturn('k');
    when(() => config.dispenserTimeoutMs).thenReturn(1000);
    when(() => config.dispenserPollIntervalMs).thenReturn(250);
    final service = _MockCartService();
    when(() => service.updateDispenserOperationState(
          dispenserTxId: any(named: 'dispenserTxId'),
          state: any(named: 'state'),
          pollingActive: any(named: 'pollingActive'),
          lastKnownDispensed: any(named: 'lastKnownDispensed'),
          lastPolledAt: any(named: 'lastPolledAt'),
        )).thenAnswer((_) async => (true, null));

    Future<void> open(String state, int dispensed) async {
      _dispenserReply = {
        'tx_id': 't',
        'state': state,
        'quantity': 5,
        'dispensed': dispensed,
      };
      HttpOverrides.global = _DispenserOverrides();
      showDialog<void>(
        context: tester.element(find.byType(ProductSelectionScreen)),
        builder: (_) => MultiProvider(
          providers: [
            Provider<ConfigService>.value(value: config),
            Provider<SoundService>.value(value: SoundService(enabled: false)),
          ],
          child: DispensingProgressDialog(
            dispenserTxId: 't',
            tokenProducts: [
              CartItem(
                productId: 'p-token',
                productName: 'Sauna-Token',
                language: 'de',
                priceCents: 200,
                quantity: 5,
              ),
            ],
            cartService: service,
            onComplete: (_) {},
            onError: (_) {},
          ),
        ),
      );
      for (var i = 0; i < 8; i++) {
        await io(tester, 20);
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await open('dispensing', 3);
    await shoot(tester, 'dialog-dispensing');
    Navigator.of(tester.element(find.byType(DispensingProgressDialog))).pop();
    await frames(tester);
    await open('done', 3);
    await shoot(tester, 'dialog-dispensed-partial');
    Navigator.of(tester.element(find.byType(DispensingProgressDialog))).pop();
    await frames(tester);
    await done(tester);
  });

  testWidgets('overlays', (tester) async {
    await boot(tester);
    await scan(tester, 'card-jane');
    await add(tester, {'p-pils': 2, 'p-alkfrei': 1});

    // Loading, over the real product screen.
    final entry = OverlayEntry(
      builder: (_) => const LoadingOverlay(
        isLoading: true,
        message: 'Kauf wird gebucht …',
        child: SizedBox.expand(),
      ),
    );
    Overlay.of(tester.element(find.byType(ProductSelectionScreen)))
        .insert(entry);
    await frames(tester, 5);
    await shoot(tester, 'overlay-loading');
    entry.remove();
    entry.dispose();

    // The scan ran outside the test's clock and so did the timer it started;
    // a touch starts one that this clock can reach.
    shell(tester).read<SessionController>().recordActivity();
    await tester.pump(AppConfig.inactivityTimeout);
    expect(shell(tester).read<SessionController>().showTimeoutWarning, isTrue);
    await frames(tester, 5);
    await shoot(tester, 'overlay-timeout');
    await done(tester);
  });

  testWidgets('receipt fallback', (tester) async {
    final db = await boot(tester);
    await scan(tester, 'card-jane');
    final session = shell(tester).read<MembersProvider>().sessionId!;
    // Its lines cannot be read back: the #16 fallback.
    await tester.runAsync(() =>
        db.customStatement('ALTER TABLE products_cache RENAME TO gone'));
    GoRouter.of(tester.element(find.byType(ProductSelectionScreen)))
        .go('/confirmation/$session');
    await io(tester);
    await frames(tester, 20);
    await shoot(tester, 'receipt-fallback');
    await done(tester);
  });
}

void showFailed(WidgetTester tester) {
  final context = tester.element(find.byType(ProductSelectionScreen));
  final quarantine = context.read<QuarantineProvider>();
  expect(quarantine.hasFailedSales, isTrue);
  tester.widget<InkWell>(find.byKey(const Key('failed-sales-banner'))).onTap!();
}

/// Stops its child's animation where it is, so five moments of one run can
/// stand side by side.
class _HeldFrame extends StatefulWidget {
  const _HeldFrame({required this.child, super.key});

  final Widget child;

  @override
  State<_HeldFrame> createState() => _HeldFrameState();
}

class _HeldFrameState extends State<_HeldFrame> {
  bool _held = false;

  void hold() => setState(() => _held = true);

  @override
  Widget build(BuildContext context) =>
      TickerMode(enabled: !_held, child: widget.child);
}

/// Puts [_paletteName] in force for the frames below.
void _applyPalette() {
  AppColors.inForce.value = switch (_paletteName) {
    'light' => AppPalette.light,
    'dark' => AppPalette.dark,
    _ => throw ArgumentError.value(_paletteName, 'PALETTE'),
  };
}

Map<String, dynamic> _dispenserReply = const {};

class _DispenserOverrides extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) => _DispenserClient();
}

class _DispenserClient implements HttpClient {
  @override
  Future<HttpClientRequest> openUrl(String method, Uri url) async =>
      _DispenserRequest();

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _DispenserRequest implements HttpClientRequest {
  @override
  HttpHeaders get headers => _NoHeaders();

  @override
  Future<HttpClientResponse> close() async => _DispenserResponse();

  @override
  Future addStream(Stream<List<int>> stream) => stream.drain<void>();

  @override
  Future<HttpClientResponse> get done => close();

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _DispenserResponse extends StreamView<List<int>>
    implements HttpClientResponse {
  _DispenserResponse()
      : super(Stream.value(utf8.encode(jsonEncode(_dispenserReply))));

  @override
  int get statusCode => 200;
  @override
  String get reasonPhrase => 'OK';
  @override
  int get contentLength => -1;
  @override
  HttpHeaders get headers => _NoHeaders();
  @override
  bool get isRedirect => false;
  @override
  bool get persistentConnection => false;
  @override
  List<RedirectInfo> get redirects => const [];

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _NoHeaders implements HttpHeaders {
  @override
  List<String>? operator [](String name) => null;
  @override
  void forEach(void Function(String name, List<String> values) action) {}

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}
