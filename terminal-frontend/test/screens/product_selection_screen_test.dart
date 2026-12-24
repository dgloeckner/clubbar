import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'dart:convert';
import 'package:clubbar_terminal/app/kiosk_scroll_behavior.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/models/cart_item.dart';
import 'package:clubbar_terminal/models/terminal_error.dart';
import 'package:clubbar_terminal/providers/products_provider.dart';
import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/screens/product_selection_screen.dart';
import 'package:clubbar_terminal/services/cart_service.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/sound_service.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/formatters.dart';
import 'package:clubbar_terminal/widgets/cart_summary_bar.dart';
import 'package:clubbar_terminal/widgets/error_banner.dart';
import 'package:clubbar_terminal/widgets/loading_overlay.dart';
import 'package:clubbar_terminal/widgets/staggered_entry.dart';
import 'package:clubbar_terminal/widgets/styled_components/category_chip.dart';
import 'package:clubbar_terminal/widgets/styled_components/product_card.dart';
import '../test_helpers.dart';

class MockProductsProvider extends Mock implements ProductsProvider {}
class MockCartProvider extends Mock implements CartProvider {}
class MockSyncProvider extends Mock implements SyncProvider {}
class MockMembersProvider extends Mock implements MembersProvider {}
class MockSessionController extends Mock implements SessionController {}
class MockSoundService extends Mock implements SoundService {}

class MockCartService extends Mock implements CartService {}

class FakeBuildContext extends Fake implements BuildContext {}

class FakeMembersCacheData extends Fake implements MembersCacheData {}

void main() {
  // The grid sizing groups below are about fit, so they must measure with
  // the font the panel draws — see loadRealFonts.
  setUpAll(loadRealFonts);

  setUpAll(() {
    registerFallbackValue(FakeBuildContext());
    registerFallbackValue(FakeMembersCacheData());
    registerFallbackValue(ProductsCacheData(
      id: 'test',
      categoryId: 'test',
      names: '{}',
      descriptions: null,
      priceCents: 0,
      isActive: 1,
      requiresDispenser: 0,
      iconName: null,
      updatedAt: '2025-02-01T10:00:00Z',
    ));
    registerFallbackValue(SoundEvent.categorySwitch);
  });

  group('ProductSelectionScreen', () {
    late MockProductsProvider mockProductsProvider;
    late MockCartProvider mockCartProvider;
    late MockSyncProvider mockSyncProvider;
    late MockMembersProvider mockMembersProvider;
    late MockSessionController mockSessionController;
    late MockSoundService mockSoundService;

    setUp(() {
      mockProductsProvider = MockProductsProvider();
      mockCartProvider = MockCartProvider();
      mockSyncProvider = MockSyncProvider();
      mockMembersProvider = MockMembersProvider();
      mockSessionController = MockSessionController();
      when(() => mockSessionController.isCriticalOperationInFlight).thenReturn(false);
      when(() => mockSessionController.addListener(any())).thenReturn(null);
      when(() => mockSessionController.removeListener(any())).thenReturn(null);
      mockSoundService = MockSoundService();

      // Setup sync provider mocks
      when(() => mockSyncProvider.isSyncing).thenReturn(false);
      when(() => mockSyncProvider.addListener(any())).thenReturn(null);
      when(() => mockSyncProvider.removeListener(any())).thenReturn(null);
      when(() => mockSyncProvider.pairingMismatch).thenReturn(false);
      // #395: MainLayout renders CredentialExpiredBanner above every
      // screen, and an unstubbed non-nullable getter throws rather than
      // reading as false.
      when(() => mockSyncProvider.credentialExpired).thenReturn(false);
      // Setup members provider mocks
      when(() => mockMembersProvider.selectedMember).thenReturn(null);
      when(() => mockMembersProvider.memberDeckel).thenReturn(0);
      when(() => mockMembersProvider.addListener(any())).thenReturn(null);
      when(() => mockMembersProvider.removeListener(any())).thenReturn(null);

      // Setup cart provider mocks — an empty cart, no checkout in flight.
      // The summary bar (#34) reads all of these on every build.
      when(() => mockCartProvider.total).thenReturn(0);
      when(() => mockCartProvider.itemCount).thenReturn(0);
      when(() => mockCartProvider.items).thenReturn([]);
      when(() => mockCartProvider.isLoading).thenReturn(false);
      when(() => mockCartProvider.lastError).thenReturn(null);
      when(() => mockCartProvider.addListener(any())).thenReturn(null);
      when(() => mockCartProvider.removeListener(any())).thenReturn(null);
    });

    testWidgets('displays choice chips for categories', (WidgetTester tester) async {
      final categories = [
        CategoriesCacheData(
          id: 'cat-1',
          names: jsonEncode({'de': 'Bier'}),
          isActive: 1,
          updatedAt: '2025-02-01T10:00:00Z',
        ),
      ];

      when(() => mockProductsProvider.categories).thenReturn(categories);
      when(() => mockProductsProvider.products).thenReturn([]);
      when(() => mockProductsProvider.getVisibleProducts(any()))
          .thenReturn([]);
      when(() => mockProductsProvider.isProductAvailable(any()))
          .thenReturn(true);
      when(() => mockProductsProvider.addListener(any())).thenReturn(null);
      when(() => mockProductsProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.addListener(any())).thenReturn(null);
      when(() => mockCartProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.itemCount).thenReturn(0);
      when(() => mockCartProvider.items).thenReturn([]);

      await tester.pumpWidget(
        createTestApp(
          child: MultiProvider(
            providers: [
              ChangeNotifierProvider<ProductsProvider>.value(value: mockProductsProvider),
              ChangeNotifierProvider<CartProvider>.value(value: mockCartProvider),
              ChangeNotifierProvider<SyncProvider>.value(value: mockSyncProvider),
              ChangeNotifierProvider<MembersProvider>.value(value: mockMembersProvider),
              ChangeNotifierProvider<SessionController>.value(value: mockSessionController),
            ],
            child: const Scaffold(body: ProductSelectionScreen()),
          ),
        ),
      );

      expect(find.byType(CategoryChip), findsWidgets);
    });

    testWidgets('displays grid view when categories exist', (WidgetTester tester) async {
      final categories = [
        CategoriesCacheData(
          id: 'cat-1',
          names: jsonEncode({'de': 'Bier'}),
          isActive: 1,
          updatedAt: '2025-02-01T10:00:00Z',
        ),
      ];

      when(() => mockProductsProvider.categories).thenReturn(categories);
      when(() => mockProductsProvider.products).thenReturn([]);
      when(() => mockProductsProvider.getVisibleProducts(any()))
          .thenReturn([]);
      when(() => mockProductsProvider.isProductAvailable(any()))
          .thenReturn(true);
      when(() => mockProductsProvider.addListener(any())).thenReturn(null);
      when(() => mockProductsProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.addListener(any())).thenReturn(null);
      when(() => mockCartProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.itemCount).thenReturn(0);
      when(() => mockCartProvider.items).thenReturn([]);

      await tester.pumpWidget(
        createTestApp(
          child: MultiProvider(
            providers: [
              ChangeNotifierProvider<ProductsProvider>.value(value: mockProductsProvider),
              ChangeNotifierProvider<CartProvider>.value(value: mockCartProvider),
              ChangeNotifierProvider<SyncProvider>.value(value: mockSyncProvider),
              ChangeNotifierProvider<MembersProvider>.value(value: mockMembersProvider),
              ChangeNotifierProvider<SessionController>.value(value: mockSessionController),
            ],
            child: const Scaffold(body: ProductSelectionScreen()),
          ),
        ),
      );

      // When no products in category, shows empty message instead of grid
      expect(find.text('Keine Produkte in dieser Kategorie'), findsOneWidget);
    });

    testWidgets('renders successfully when empty', (WidgetTester tester) async {
      when(() => mockProductsProvider.categories).thenReturn([]);
      when(() => mockProductsProvider.products).thenReturn([]);
      when(() => mockProductsProvider.getVisibleProducts(any()))
          .thenReturn([]);
      when(() => mockProductsProvider.isProductAvailable(any()))
          .thenReturn(true);
      when(() => mockProductsProvider.addListener(any())).thenReturn(null);
      when(() => mockProductsProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.itemCount).thenReturn(0);
      when(() => mockCartProvider.addListener(any())).thenReturn(null);
      when(() => mockCartProvider.removeListener(any())).thenReturn(null);

      await tester.pumpWidget(
        createTestApp(
          child: MultiProvider(
            providers: [
              ChangeNotifierProvider<ProductsProvider>.value(value: mockProductsProvider),
              ChangeNotifierProvider<CartProvider>.value(value: mockCartProvider),
              ChangeNotifierProvider<SyncProvider>.value(value: mockSyncProvider),
              ChangeNotifierProvider<MembersProvider>.value(value: mockMembersProvider),
              ChangeNotifierProvider<SessionController>.value(value: mockSessionController),
            ],
            child: const Scaffold(body: ProductSelectionScreen()),
          ),
        ),
      );

      expect(find.byType(ProductSelectionScreen), findsOneWidget);
    });

    testWidgets('plays categorySwitch sound when category chip is tapped', (WidgetTester tester) async {
      final categories = [
        CategoriesCacheData(
          id: 'cat-1',
          names: jsonEncode({'de': 'Bier'}),
          isActive: 1,
          updatedAt: '2025-02-01T10:00:00Z',
        ),
        CategoriesCacheData(
          id: 'cat-2',
          names: jsonEncode({'de': 'Snacks'}),
          isActive: 1,
          updatedAt: '2025-02-01T10:00:00Z',
        ),
      ];

      when(() => mockProductsProvider.categories).thenReturn(categories);
      when(() => mockProductsProvider.products).thenReturn([]);
      when(() => mockProductsProvider.getVisibleProducts(any()))
          .thenReturn([]);
      when(() => mockProductsProvider.isProductAvailable(any()))
          .thenReturn(true);
      when(() => mockProductsProvider.addListener(any())).thenReturn(null);
      when(() => mockProductsProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.addListener(any())).thenReturn(null);
      when(() => mockCartProvider.removeListener(any())).thenReturn(null);
      when(() => mockCartProvider.itemCount).thenReturn(0);
      when(() => mockCartProvider.items).thenReturn([]);
      when(() => mockSoundService.play(any())).thenAnswer((_) async {});

      await tester.pumpWidget(
        createTestApp(
          child: MultiProvider(
            providers: [
              ChangeNotifierProvider<ProductsProvider>.value(value: mockProductsProvider),
              ChangeNotifierProvider<CartProvider>.value(value: mockCartProvider),
              ChangeNotifierProvider<SyncProvider>.value(value: mockSyncProvider),
              ChangeNotifierProvider<MembersProvider>.value(value: mockMembersProvider),
              ChangeNotifierProvider<SessionController>.value(value: mockSessionController),
              Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: const Scaffold(body: ProductSelectionScreen()),
          ),
        ),
      );

      // Tap the second category chip to trigger categorySwitch sound
      final chips = find.byType(CategoryChip);
      expect(chips, findsNWidgets(2));
      await tester.tap(chips.at(1));
      await tester.pump();

      verify(() => mockSoundService.play(SoundEvent.categorySwitch)).called(1);
    });

    // Issue #27: a stale product list is worth saying out loud, but the
    // member can still buy everything already cached — so it is an inline
    // banner, not a blocking modal.
    group('refresh failure banner (#27)', () {
      Future<void> pumpScreen(WidgetTester tester) async {
        final categories = [
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Bier'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ];
        when(() => mockProductsProvider.categories).thenReturn(categories);
        when(() => mockProductsProvider.products).thenReturn([]);
        when(() => mockProductsProvider.getVisibleProducts(any()))
            .thenReturn([]);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(true);
        when(() => mockCartProvider.itemCount).thenReturn(0);
        when(() => mockCartProvider.items).thenReturn([]);

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: const Scaffold(body: ProductSelectionScreen()),
            ),
          ),
        );
      }

      testWidgets('shows localized copy when the refresh failed',
          (WidgetTester tester) async {
        when(() => mockProductsProvider.lastError).thenReturn(
          const TerminalError(
            key: TerminalErrorKey.productsRefreshFailed,
            sequence: 1,
          ),
        );

        await pumpScreen(tester);

        expect(find.byType(ErrorBanner), findsOneWidget);
        expect(
          find.text(await errorCopy(TerminalErrorKey.productsRefreshFailed)),
          findsOneWidget,
        );
      });

      testWidgets('dismissing it clears the provider error',
          (WidgetTester tester) async {
        when(() => mockProductsProvider.lastError).thenReturn(
          const TerminalError(
            key: TerminalErrorKey.productsRefreshFailed,
            sequence: 1,
          ),
        );
        when(() => mockProductsProvider.clearError()).thenReturn(null);

        await pumpScreen(tester);
        await tester.tap(find.byIcon(Icons.close));
        await tester.pump();

        verify(() => mockProductsProvider.clearError()).called(1);
      });

      testWidgets('absent when nothing failed', (WidgetTester tester) async {
        when(() => mockProductsProvider.lastError).thenReturn(null);

        await pumpScreen(tester);

        expect(find.byType(ErrorBanner), findsNothing);
      });

      // UC-T12: "Add to cart | Preview balance vs max | Warning shown, item
      // still added". The member should meet the ceiling while choosing, not
      // only once they open the cart.
      testWidgets('warns about the credit limit while choosing products',
          (WidgetTester tester) async {
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockMembersProvider.memberDeckel).thenReturn(9000);
        when(() => mockCartProvider.total).thenReturn(2000);

        await pumpScreen(tester);

        expect(find.byKey(const Key('credit-limit-banner')), findsOneWidget);
      });

      testWidgets('stays quiet while the tab is well inside the limit',
          (WidgetTester tester) async {
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockMembersProvider.memberDeckel).thenReturn(1000);

        await pumpScreen(tester);

        expect(find.byKey(const Key('credit-limit-banner')), findsNothing);
      });
    });

    // Issue #29: the grid used to derive its aspect ratio from the number of
    // products, so tiles shrank without bound as the catalog grew (and could
    // even be computed negative), ballooned when a category held three items,
    // and never scrolled. The type now has a floor (the configured `xxxl`)
    // and a ceiling, the tile a width cap, and the catalog scrolls; within
    // those bounds the grid is solved per category from measured names
    // (`ProductGridLayout`, plans/2026-09-10-terminal-product-card-layout.md).
    //
    // Widths in these tests are in the test font, where every glyph is a
    // 1 em square — "Alkoholfreies" is 13 em here against ~7.3 in Roboto —
    // so the assertions are about relationships, never about a column count.
    group('product grid sizing (#29)', () {
      /// A kiosk-sized surface, so the numbers below mean what they say.
      Future<void> setSurface(WidgetTester tester, Size size) async {
        tester.view.physicalSize = size;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);
      }

      /// Every line break in every rendered product name falls on a space,
      /// and no name is ellipsised — the paragraph is re-laid out with the
      /// span, alignment and width the card rendered it with, and each
      /// line's first character is looked up.
      void expectNoWordSplit(WidgetTester tester) {
        for (final card in tester.widgetList<ProductCard>(find.byType(ProductCard))) {
          final name = card.productName;
          final paragraph = tester.renderObject<RenderParagraph>(find.descendant(
            of: find.byWidget(card),
            matching: find.text(name),
          ));
          final painter = TextPainter(
            text: paragraph.text,
            textDirection: TextDirection.ltr,
            textAlign: paragraph.textAlign,
            maxLines: paragraph.maxLines,
            textScaler: paragraph.textScaler,
          )..layout(maxWidth: paragraph.constraints.maxWidth);
          expect(painter.didExceedMaxLines, isFalse,
              reason: '"$name" is ellipsised at ${card.nameFontSize}');
          final lines = painter.computeLineMetrics();
          for (var i = 1; i < lines.length; i++) {
            final start = painter
                .getPositionForOffset(Offset(lines[i].left, lines[i].baseline))
                .offset;
            expect(name[start - 1].trim(), isEmpty,
                reason: '"$name" breaks inside a word before "${name.substring(start)}"');
          }
          painter.dispose();
        }
      }

      Future<void> pumpCatalog(
        WidgetTester tester,
        int productCount, {
        Size surface = const Size(1280, 800),
        String Function(int index)? name,
        bool withItemInCart = false,
      }) async {
        await setSurface(tester, surface);

        final categories = [
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Getränke'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ];
        final products = List.generate(
          productCount,
          (i) => ProductsCacheData(
            id: 'prod-$i',
            categoryId: 'cat-1',
            names: jsonEncode({'de': 'Produkt $i'}),
            descriptions: null,
            priceCents: 250 + i,
            isActive: 1,
            requiresDispenser: 0,
            iconName: null,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        );

        when(() => mockProductsProvider.categories).thenReturn(categories);
        when(() => mockProductsProvider.products).thenReturn(products);
        when(() => mockProductsProvider.getVisibleProducts(any()))
            .thenReturn(products);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(true);
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockProductsProvider.getTranslatedName(any(), any()))
            .thenAnswer((invocation) {
          final product = invocation.positionalArguments[0] as ProductsCacheData;
          final index = int.parse(product.id.substring('prod-'.length));
          if (name != null) return name(index);
          // Two-line names are the worst case for vertical fit.
          return 'Ein ziemlich langer Produktname ${product.id}';
        });
        if (withItemInCart) {
          // One item is what brings the summary bar up under the grid.
          when(() => mockCartProvider.items).thenReturn([
            CartItem(
              productId: 'prod-0',
              productName: 'Produkt 0',
              quantity: 1,
              priceCents: 250,
              language: 'de',
            ),
          ]);
          when(() => mockCartProvider.itemCount).thenReturn(1);
          when(() => mockCartProvider.total).thenReturn(250);
        } else {
          when(() => mockCartProvider.itemCount).thenReturn(0);
          when(() => mockCartProvider.items).thenReturn([]);
        }

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: const Scaffold(body: ProductSelectionScreen()),
            ),
          ),
        );
      }

      for (final count in [1, 9, 40]) {
        testWidgets('lays out $count products without overflowing',
            (WidgetTester tester) async {
          await pumpCatalog(tester, count);

          expect(tester.takeException(), isNull);
          expect(find.byType(ProductCard), findsWidgets);
        });
      }

      /// The first tap used to re-flow the grid. The summary bar appears with
      /// the first item in the cart, and a grid solved against the taller
      /// empty-cart viewport picked a different layout than the one it had
      /// once the bar took its height — the tiles moved under the finger that
      /// had just touched one. The grid is solved as if the bar were always
      /// there, so the cart's state never changes the layout.
      for (final surface in const [
        Size(1280, 800),
        Size(975, 650),
        Size(1024, 600),
        Size(1920, 1080),
      ]) {
      testWidgets(
          'the first item in the cart does not re-flow the grid at '
          '${surface.width.toInt()}x${surface.height.toInt()}',
          (WidgetTester tester) async {
        String name(int i) =>
            ['Apfelschorle', 'Bier 0%', 'Wasser', 'Wasser'][i];

        await pumpCatalog(tester, 4, name: name, surface: surface);
        final empty = tester.widget<ProductCard>(find.byType(ProductCard).first);
        final emptyTile = tester.getSize(find.byType(ProductCard).first);
        // The bar is there on an empty cart too — which is the whole fix.
        expect(find.byType(CartSummaryBar), findsOneWidget);

        // A fresh tree: the mocks never notify, so re-pumping the same tree
        // would not rebuild the screen against the cart stubbed below.
        await tester.pumpWidget(const SizedBox());
        await pumpCatalog(tester, 4,
            name: name, surface: surface, withItemInCart: true);
        final filled =
            tester.widget<ProductCard>(find.byType(ProductCard).first);
        final filledTile = tester.getSize(find.byType(ProductCard).first);
        expect(find.byType(CartSummaryBar), findsOneWidget);

        expect(tester.takeException(), isNull);
        expect(filledTile.width, emptyTile.width,
            reason: 'the same number of columns');
        expect(filledTile.height, emptyTile.height);
        expect(filled.nameFontSize, empty.nameFontSize);
      });
      }

      testWidgets('survives a screen too narrow for four columns',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 12, surface: const Size(640, 480));

        expect(tester.takeException(), isNull);
        expect(find.byType(ProductCard), findsWidgets);
      });

      testWidgets('a full category keeps the configured size and scrolls',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 40, name: (i) => 'Bier $i');

        final card = tester.widget<ProductCard>(find.byType(ProductCard).first);
        expect(card.nameFontSize, AppFontSizes.productNameFloor,
            reason: 'the floor is the size a club asked for at minimum');
        final tile = tester.getSize(find.byType(ProductCard).first);
        expect(tile.height, greaterThan(160));
      });

      testWidgets('a sparse category grows its type, within the ceiling',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 3, name: (i) => ['Cola', 'Bier', 'Wein'][i]);
        final sparse = tester.widget<ProductCard>(find.byType(ProductCard).first);
        final sparseTile = tester.getSize(find.byType(ProductCard).first);

        await tester.pumpWidget(const SizedBox.shrink());
        await pumpCatalog(tester, 40, name: (i) => 'Bier $i');
        final full = tester.widget<ProductCard>(find.byType(ProductCard).first);

        expect(sparse.nameFontSize, greaterThan(full.nameFontSize));
        expect(sparse.nameFontSize, AppFontSizes.productNameCeiling);
        expect(sparse.discSize, greaterThan(full.discSize),
            reason: 'the tile scales as one thing, not as a caption');
        // Readable, not screen-tall: three snacks must not become giant cards.
        expect(sparseTile.height, lessThan(320));
        expect(sparseTile.width, lessThanOrEqualTo(420));
        expect(tester.takeException(), isNull);
      });

      testWidgets('a configured productNameMin is the floor, not the default',
          (WidgetTester tester) async {
        addTearDown(() {
          AppFontSizes.productNameMin = null;
          AppFontSizes.productNameMax = null;
        });
        AppFontSizes.applyConfig(
            const {'productNameMin': 30, 'productNameMax': 34});
        await pumpCatalog(tester, 40, name: (i) => 'Bier $i');
        final full = tester.widget<ProductCard>(find.byType(ProductCard).first);
        expect(full.nameFontSize, 30);

        await tester.pumpWidget(const SizedBox.shrink());
        await pumpCatalog(tester, 3, name: (i) => ['Cola', 'Bier', 'Wein'][i]);
        final sparse =
            tester.widget<ProductCard>(find.byType(ProductCard).first);
        expect(sparse.nameFontSize, 34);
        expect(tester.takeException(), isNull);
      });

      testWidgets('every tile of a category shares one size',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 6,
            name: (i) => ['Cola', 'Alkoholfreies Bier (0,5l)', 'Wein',
                'Weizenbier (0,5l)', 'Apfelschorle', 'Tee'][i]);

        final sizes = tester
            .widgetList<ProductCard>(find.byType(ProductCard))
            .map((card) => card.nameFontSize)
            .toSet();
        expect(sizes, hasLength(1));
      });

      testWidgets('a catalog taller than the screen scrolls',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 40);

        final grid = tester.widget<GridView>(find.byType(GridView));
        expect(grid.physics, isNot(isA<NeverScrollableScrollPhysics>()));

        final firstTileBefore =
            tester.getTopLeft(find.byType(ProductCard).first).dy;
        await tester.drag(find.byType(GridView), const Offset(0, -300));
        await tester.pumpAndSettle();

        expect(
          tester.getTopLeft(find.byType(ProductCard).first).dy,
          lessThan(firstTileBefore),
        );
        expect(tester.takeException(), isNull);
      });

      // Member feedback: product names were too small. The name went up to
      // `xxxl`, where "Alkoholfreies" — the longest single word on a German
      // drinks list — needs ~190 px, and the tile was capped at 240 so a
      // sixth kiosk column could not split it. That held for one word at one
      // scale: at the 31 a production terminal runs the word is ~226 px in
      // a 208 px line, and Flutter splits it mid-word with no hyphen. The
      // grid now measures the names and chooses a column count and size at
      // which every word stays whole — and this is asserted on the rendered
      // paragraph, not on a width.
      group('a word is never split', () {
        String drinks(int i) => const [
              'Alkoholfreies Bier (0,5l)',
              'Weizenbier (0,5l)',
              'Apfelschorle',
              'Radler (0,5l)',
            ][i % 4];

        testWidgets('on the kiosk at the shipped scale',
            (WidgetTester tester) async {
          await pumpCatalog(tester, 12, name: drinks);

          expectNoWordSplit(tester);
          expect(tester.takeException(), isNull);
        });

        testWidgets('on the kiosk at the scale a production terminal runs',
            (WidgetTester tester) async {
          final shipped = {
            'xs': AppFontSizes.xs, 'sm': AppFontSizes.sm,
            'base': AppFontSizes.base, 'lg': AppFontSizes.lg,
            'xl': AppFontSizes.xl, 'xxl': AppFontSizes.xxl,
            'xxxl': AppFontSizes.xxxl,
          };
          addTearDown(() => AppFontSizes.applyConfig(shipped));
          AppFontSizes.applyConfig({
            'xs': 20.0, 'sm': 23.0, 'base': 21.0,
            'lg': 23.0, 'xl': 25.0, 'xxl': 27.0, 'xxxl': 31.0,
          });
          await pumpCatalog(tester, 40, name: drinks);

          expectNoWordSplit(tester);
          expect(tester.takeException(), isNull);
        });

        testWidgets('on a narrow screen, where the type gives way instead',
            (WidgetTester tester) async {
          await pumpCatalog(tester, 12,
              surface: const Size(640, 480), name: drinks);

          expectNoWordSplit(tester);
          final card =
              tester.widget<ProductCard>(find.byType(ProductCard).first);
          // Never below the price size, whatever the word.
          expect(card.nameFontSize, greaterThanOrEqualTo(AppFontSizes.xxl));
          expect(tester.takeException(), isNull);
        });
      });

      int columnsOf(WidgetTester tester) {
        final cards = find.byType(ProductCard);
        final firstTop = tester.getTopLeft(cards.first).dy;
        return Iterable<int>.generate(tester.widgetList(cards).length)
            .where((i) => tester.getTopLeft(cards.at(i)).dy == firstTop)
            .length;
      }

      // Was "column count follows the screen width": wider screens bought more
      // columns without end. #1127 reverses that on purpose — past three, the
      // width goes to the type.
      testWidgets('a narrow screen has fewer columns, a wide one never more '
          'than three', (WidgetTester tester) async {
        String short(int i) => 'Weizen';
        await pumpCatalog(tester, 12,
            surface: const Size(640, 480), name: (i) => 'Alkoholfreies Weizen');
        expect(columnsOf(tester), lessThan(3));

        for (final surface in const [Size(1280, 800), Size(1920, 1080)]) {
          await tester.pumpWidget(const SizedBox.shrink());
          await pumpCatalog(tester, 12, surface: surface, name: short);
          expect(columnsOf(tester), 3, reason: '$surface');
          expect(tester.getSize(find.byType(ProductCard).first).width,
              lessThanOrEqualTo(420));
          // Centred where the tile cap leaves room over.
          final cards = find.byType(ProductCard);
          expect(tester.getTopLeft(cards.first).dx,
              closeTo(surface.width - tester.getTopRight(cards.at(2)).dx, 0.5));
        }
      });

      // #1127, from render boxes: the kiosk is 1280x800 and the bar above this
      // screen takes 80 of it (#1126).
      testWidgets('three rows are whole on the kiosk and a fourth begins',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 12,
            surface: const Size(1280, 720), name: (i) => 'Tee');

        final cards = find.byType(ProductCard);
        final viewport = tester.getRect(find.byType(GridView));
        expect(columnsOf(tester), 3);
        for (var i = 0; i < 9; i++) {
          final tile = tester.getRect(cards.at(i));
          expect(tile.top, greaterThanOrEqualTo(viewport.top));
          expect(tile.bottom, lessThanOrEqualTo(viewport.bottom),
              reason: 'tile $i');
        }
        final fourth = tester.getRect(cards.at(9));
        expect(fourth.top, lessThan(viewport.bottom - 20),
            reason: 'enough of it to say there is one');
        expect(fourth.bottom, greaterThan(viewport.bottom));
        expect(viewport.bottom,
            lessThanOrEqualTo(tester.getRect(find.byType(CartSummaryBar)).top),
            reason: 'cut by the fade, never hidden behind the bar');
      });

      testWidgets('the scrollbar runs in the margin, not over the last tile',
          (WidgetTester tester) async {
        await pumpCatalog(tester, 40, name: (i) => 'Tee');

        final tile = tester.getRect(find.byType(ProductCard).at(2));
        expect(tester.getRect(find.byType(GridView)).right - tile.right,
            greaterThanOrEqualTo(KioskScrollBehavior.thumbGutter));
      });

      // The tile height used to be pinned at 218, measured when `xl` was 18.
      // Raising the kiosk default to 20 made the card 225 px and every tile
      // overflowed by 7 (#41). The height is derived from the type scale now,
      // and the scale is a deployment setting — so the fit has to hold at more
      // than the one scale that happens to ship.
      group('the tile tracks the type scale (#41)', () {
        /// Swap in a scale for one test and put the shipped one back after.
        void useScale(
          WidgetTester tester, {
          required double xs,
          required double sm,
          required double base,
          required double lg,
          required double xl,
          required double xxl,
          required double xxxl,
        }) {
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
          AppFontSizes.applyConfig({
            'xs': xs, 'sm': sm, 'base': base, 'lg': lg,
            'xl': xl, 'xxl': xxl, 'xxxl': xxxl,
          });
        }

        testWidgets('fits at the smaller scale the app used to ship',
            (WidgetTester tester) async {
          useScale(tester,
              xs: 12, sm: 13, base: 14, lg: 16, xl: 18, xxl: 20, xxxl: 24);
          await pumpCatalog(tester, 9);

          expect(tester.takeException(), isNull);
        });

        testWidgets('fits at a scale a large-print deployment might set',
            (WidgetTester tester) async {
          useScale(tester,
              xs: 16, sm: 17, base: 20, lg: 22, xl: 24, xxl: 26, xxxl: 30);
          await pumpCatalog(tester, 9);

          expect(tester.takeException(), isNull);
        });

        testWidgets('a bigger scale buys a taller tile, not a clipped one',
            (WidgetTester tester) async {
          // The second scale is past the name's own default of 40, below which
          // the scale leaves the tile alone (#1127).
          //
          // Short names, so the scale is what sizes the tile — a name too
          // wide for the test font would be width-bound at either scale.
          String short(int i) => 'Bier $i';

          useScale(tester,
              xs: 12, sm: 13, base: 14, lg: 16, xl: 18, xxl: 20, xxxl: 24);
          await pumpCatalog(tester, 40, name: short);
          final small = tester.getSize(find.byType(ProductCard).first).height;

          // The screen is pumped as a const widget, so an identical second
          // pumpWidget reuses the element tree and never re-reads the scale.
          // Drop the tree first to make the rebuild real.
          await tester.pumpWidget(const SizedBox.shrink());

          useScale(tester,
              xs: 24, sm: 26, base: 30, lg: 33, xl: 36, xxl: 40, xxxl: 48);
          await pumpCatalog(tester, 40, name: short);
          final large = tester.getSize(find.byType(ProductCard).first).height;

          expect(large, greaterThan(small),
              reason: 'a pinned height is what caused #41');
          expect(tester.takeException(), isNull);
        });
      });
    });

    // Issue #293: the grid used `padding: EdgeInsets.zero`, so the last row sat
    // flush against the bottom of the viewport with nothing between it and the
    // summary bar below (#34).
    //
    // #369 corrected the size of the fix, not the fix. #293 reserved a whole
    // CartSummaryBar.height on the premise that the bar was "sticky below the
    // grid, not part of its scroll extent" — but the bar is a plain Column
    // sibling *after* the Expanded, so the grid's viewport already ends where
    // the bar begins and the two can never overlap. That reservation was 93 px
    // of dead scroll at the end of the list, on a screen that could not spare
    // 19. What is left is a flat `md` gap, applied in both cart states.
    group('grid bottom padding clears the summary bar (#293)', () {
      Future<void> pumpCatalog(
        WidgetTester tester, {
        required int productCount,
        required bool cartHasItems,
        Size surface = const Size(1280, 800),
      }) async {
        tester.view.physicalSize = surface;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final categories = [
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Getränke'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ];
        final products = List.generate(
          productCount,
          (i) => ProductsCacheData(
            id: 'prod-$i',
            categoryId: 'cat-1',
            names: jsonEncode({'de': 'Produkt $i'}),
            descriptions: null,
            priceCents: 250 + i,
            isActive: 1,
            requiresDispenser: 0,
            iconName: null,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        );

        when(() => mockProductsProvider.categories).thenReturn(categories);
        when(() => mockProductsProvider.products).thenReturn(products);
        when(() => mockProductsProvider.getVisibleProducts(any()))
            .thenReturn(products);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(true);
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockProductsProvider.getTranslatedName(any(), any()))
            .thenAnswer((invocation) {
          final product =
              invocation.positionalArguments[0] as ProductsCacheData;
          return 'Produkt ${product.id}';
        });

        if (cartHasItems) {
          when(() => mockCartProvider.items).thenReturn([
            CartItem(
              productId: 'prod-0',
              productName: 'Produkt prod-0',
              quantity: 1,
              priceCents: 250,
              language: 'de',
            ),
          ]);
          when(() => mockCartProvider.itemCount).thenReturn(1);
          when(() => mockCartProvider.total).thenReturn(250);
        } else {
          when(() => mockCartProvider.items).thenReturn([]);
          when(() => mockCartProvider.itemCount).thenReturn(0);
          when(() => mockCartProvider.total).thenReturn(0);
        }

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: const Scaffold(body: ProductSelectionScreen()),
            ),
          ),
        );
      }

      testWidgets('no dead space at the bottom while the cart is empty',
          (WidgetTester tester) async {
        await pumpCatalog(tester, productCount: 40, cartHasItems: false);

        // The bar stays up on an empty cart, so the grid's height never
        // depends on the cart; the padding under the grid is still only `md`.
        expect(find.byType(CartSummaryBar), findsOneWidget);
        final grid = tester.widget<GridView>(find.byType(GridView));
        expect((grid.padding as EdgeInsets).bottom, AppSpacing.md);
      });

      testWidgets(
          'the gap stays a gap once the cart is not empty, not a whole bar',
          (WidgetTester tester) async {
        await pumpCatalog(tester, productCount: 40, cartHasItems: true);

        expect(find.byType(CartSummaryBar), findsOneWidget);
        final grid = tester.widget<GridView>(find.byType(GridView));
        expect((grid.padding as EdgeInsets).bottom, AppSpacing.md);
        // The regression this guards: reserving the bar's height here does not
        // move the last row anywhere the viewport can see, it just adds that
        // much emptiness to the scroll.
        expect(
          (grid.padding as EdgeInsets).bottom,
          lessThan(CartSummaryBar.height),
        );
      });

      // Same three type scales as #41 — the reserved space is a fixed
      // constant, not derived from the tile's own font-driven height, so it
      // must not fight the tile sizing at any of them.
      for (final scale in [
        {
          'xs': 12.0, 'sm': 13.0, 'base': 14.0,
          'lg': 16.0, 'xl': 18.0, 'xxl': 20.0, 'xxxl': 24.0,
        },
        {
          'xs': 14.0, 'sm': 15.0, 'base': 16.0,
          'lg': 18.0, 'xl': 20.0, 'xxl': 24.0, 'xxxl': 28.0,
        },
        {
          'xs': 16.0, 'sm': 17.0, 'base': 20.0,
          'lg': 22.0, 'xl': 24.0, 'xxl': 26.0, 'xxxl': 30.0,
        },
      ]) {
        testWidgets(
            'the last tile scrolls fully above the bar at xl ${scale['xl']}',
            (WidgetTester tester) async {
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
          AppFontSizes.applyConfig(scale);

          await pumpCatalog(tester, productCount: 40, cartHasItems: true);
          expect(tester.takeException(), isNull);

          // Drag to the grid's true max scroll extent, not merely until the
          // last tile first becomes hit-testable (dragUntilVisible stops as
          // soon as any sliver of it is on screen, which is exactly the
          // half-covered state #293 is about).
          final gridScrollable = find.descendant(
            of: find.byType(GridView),
            matching: find.byType(Scrollable),
          );
          double previousOffset;
          double offset = -1;
          do {
            previousOffset = offset;
            await tester.drag(find.byType(GridView), const Offset(0, -600));
            await tester.pump();
            offset = tester
                .state<ScrollableState>(gridScrollable)
                .position
                .pixels;
          } while (offset != previousOffset);
          await tester.pumpAndSettle();

          final tileBottom =
              tester.getBottomLeft(find.byType(ProductCard).last).dy;
          final barTop = tester.getTopLeft(find.byType(CartSummaryBar)).dy;

          expect(tileBottom, lessThanOrEqualTo(barTop));
          // `lessThanOrEqualTo` alone passes for free (#369): at max scroll
          // extent the last tile's bottom *is* the viewport bottom less the
          // grid's own bottom padding, and the viewport bottom is barTop
          // whatever that padding happens to be — so the assertion above held
          // at 93 px, at 12 px and at 0. Pin the gap itself, which does not.
          expect(barTop - tileBottom, closeTo(AppSpacing.md, 1));
          expect(tester.takeException(), isNull);
        });
      }
    });

    // Issue #369: the screen is a non-scrolling Column whose only flexible
    // child is the grid, so every fixed band above it — member bar, banners,
    // category bar — is height the grid does not get, and nothing was checking
    // what was left. On a 1280x800 kiosk the grid ended up 19 px short of two
    // whole tile rows with no warning showing, and 111 px short with the
    // credit-limit banner up: the member saw one row of products and the top
    // half of another, prices sliced off.
    //
    // The surface is 720, not 800, and the screen is pumped bare: MainLayout
    // owns the top bar (kTopBarHeight, 80 px) and hands its child exactly what
    // is left, so 800 - 80 is the body this screen actually gets. Modelling it as the surface keeps the test off
    // MainLayout's provider surface without understating the chrome.
    //
    // Measured with Roboto (loadRealFonts above), not the test font: the
    // placeholder font draws every glyph one em wide, which wraps the
    // credit-limit banner onto three lines and fails a layout the panel
    // shows whole. With the real font these numbers are the panel's.
    group('two full product rows fit on the kiosk (#369)', () {
      const kioskBody = Size(1280, 720);

      /// Lays out the screen the way the issue's screenshots did: a member with
      /// a tab, one item already in the cart, a full catalogue.
      ///
      /// [deckelCents] drives the banner — 0 keeps it away, 8000 puts the
      /// member in the warning band (80% of AppConfig.balanceLimitCents).
      Future<void> pumpKiosk(
        WidgetTester tester, {
        required int deckelCents,
      }) async {
        tester.view.physicalSize = kioskBody;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final categories = [
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Getränke'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ];
        final products = List.generate(
          40,
          (i) => ProductsCacheData(
            id: 'prod-$i',
            categoryId: 'cat-1',
            names: jsonEncode({'de': 'Alkoholfreies Bier $i'}),
            descriptions: null,
            priceCents: 250 + i,
            isActive: 1,
            requiresDispenser: 0,
            iconName: null,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        );

        when(() => mockProductsProvider.categories).thenReturn(categories);
        when(() => mockProductsProvider.products).thenReturn(products);
        when(() => mockProductsProvider.getVisibleProducts(any()))
            .thenReturn(products);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(true);
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockProductsProvider.getTranslatedName(any(), any()))
            .thenAnswer((invocation) {
          final product =
              invocation.positionalArguments[0] as ProductsCacheData;
          return 'Alkoholfreies Bier ${product.id}';
        });

        when(() => mockMembersProvider.selectedMember).thenReturn(
          MembersCacheData(
            id: 'member-1',
            cardUid: 'card-123',
            firstName: 'Daniel',
            lastName: 'Glöckner',
            preferredLanguage: 'de',
            isActive: 1,
            isSepaValid: 1,
            balanceCents: deckelCents,
            updatedAt: '2024-01-01T00:00:00Z',
          ),
        );
        when(() => mockMembersProvider.memberDeckel).thenReturn(deckelCents);

        when(() => mockCartProvider.items).thenReturn([
          CartItem(
            productId: 'prod-0',
            productName: 'Alkoholfreies Bier 0',
            quantity: 1,
            priceCents: 350,
            language: 'de',
          ),
        ]);
        when(() => mockCartProvider.itemCount).thenReturn(1);
        when(() => mockCartProvider.total).thenReturn(350);

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: const Scaffold(body: ProductSelectionScreen()),
            ),
          ),
        );
      }

      /// Bottom edge of the last tile in the second row, unscrolled.
      ///
      /// The column count follows the screen width, so it is counted rather
      /// than assumed: every card sharing the first card's top edge is row one.
      /// `getBottomLeft` reports geometry even for a tile the viewport is
      /// clipping, which is the whole point — a clipped row still has a bottom,
      /// it is just below the fold.
      double secondRowBottom(WidgetTester tester) {
        final cards = find.byType(ProductCard);
        final firstTop = tester.getTopLeft(cards.first).dy;
        var columns = 0;
        while (columns < tester.widgetList(cards).length &&
            tester.getTopLeft(cards.at(columns)).dy == firstTop) {
          columns++;
        }
        return tester.getBottomLeft(cards.at(2 * columns - 1)).dy;
      }

      testWidgets('both rows are whole while the credit-limit banner is up',
          (WidgetTester tester) async {
        await pumpKiosk(tester, deckelCents: 8200);

        expect(find.byKey(const Key('credit-limit-banner')), findsOneWidget);
        expect(find.byType(CartSummaryBar), findsOneWidget);

        final gridBottom =
            tester.getBottomLeft(find.byType(GridView)).dy;
        expect(secondRowBottom(tester), lessThanOrEqualTo(gridBottom));
        expect(tester.takeException(), isNull);
      });

      testWidgets('both rows are whole with no banner at all',
          (WidgetTester tester) async {
        await pumpKiosk(tester, deckelCents: 0);

        expect(find.byKey(const Key('credit-limit-banner')), findsNothing);
        expect(find.byType(CartSummaryBar), findsOneWidget);

        final gridBottom =
            tester.getBottomLeft(find.byType(GridView)).dy;
        expect(secondRowBottom(tester), lessThanOrEqualTo(gridBottom));
        expect(tester.takeException(), isNull);
      });

      // The scale a production terminal actually runs — every step larger
      // than the shipped default, `xxxl` at 31. Two rows never fit here with
      // the banner up, before or after the name went to `xxxl`: the tile's
      // text block was sized at the font's own ~1.34 line height, and at 31
      // px that is 27 px per tile the row could not spare. The card now pins
      // its line height, and this holds the floor at the scale that matters.
      testWidgets('and at the scale a production terminal runs',
          (WidgetTester tester) async {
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
        AppFontSizes.applyConfig({
          'xs': 20.0, 'sm': 23.0, 'base': 21.0,
          'lg': 23.0, 'xl': 25.0, 'xxl': 27.0, 'xxxl': 31.0,
        });

        await pumpKiosk(tester, deckelCents: 8200);

        expect(find.byKey(const Key('credit-limit-banner')), findsOneWidget);
        final gridBottom =
            tester.getBottomLeft(find.byType(GridView)).dy;
        expect(secondRowBottom(tester), lessThanOrEqualTo(gridBottom));
        expect(tester.takeException(), isNull);
      });

      testWidgets('and at the legacy small type scale',
          (WidgetTester tester) async {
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
        AppFontSizes.applyConfig({
          'xs': 12.0, 'sm': 13.0, 'base': 14.0,
          'lg': 16.0, 'xl': 18.0, 'xxl': 20.0, 'xxxl': 24.0,
        });

        await pumpKiosk(tester, deckelCents: 8200);

        final gridBottom =
            tester.getBottomLeft(find.byType(GridView)).dy;
        expect(secondRowBottom(tester), lessThanOrEqualTo(gridBottom));
        expect(tester.takeException(), isNull);
      });
    });

    // Issue #30: the bar was a plain Row of Expanded chips sized for two tabs.
    // A club with six categories — or one long German name like "Alkoholfreie
    // Getränke" — blew the row out with a RenderFlex overflow. The bar now
    // stretches to fill while the chips fit and scrolls horizontally once they
    // do not.
    group('category bar overflow (#30)', () {
      Future<void> pumpCategories(
        WidgetTester tester,
        List<String> names, {
        Size surface = const Size(1280, 800),
      }) async {
        tester.view.physicalSize = surface;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        final categories = List.generate(
          names.length,
          (i) => CategoriesCacheData(
            id: 'cat-$i',
            names: jsonEncode({'de': names[i]}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        );

        when(() => mockProductsProvider.categories).thenReturn(categories);
        when(() => mockProductsProvider.products).thenReturn([]);
        when(() => mockProductsProvider.getVisibleProducts(any()))
            .thenReturn([]);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(true);
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockCartProvider.itemCount).thenReturn(0);
        when(() => mockCartProvider.items).thenReturn([]);

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: const Scaffold(body: ProductSelectionScreen()),
            ),
          ),
        );
      }

      /// Long, real-world German category names — the worst case the issue
      /// reports.
      const longGermanNames = [
        'Alkoholfreie Getränke',
        'Alkoholische Getränke',
        'Heißgetränke',
        'Snacks und Süßigkeiten',
        'Frühstück und Kuchen',
        'Sonderveranstaltungen',
      ];

      for (final count in [2, 3, 6]) {
        testWidgets('lays out $count categories without overflowing',
            (WidgetTester tester) async {
          await pumpCategories(tester, longGermanNames.take(count).toList());

          expect(tester.takeException(), isNull);
          expect(find.byType(CategoryChip), findsNWidgets(count));
        });
      }

      testWidgets('six long names still fit on a narrow kiosk',
          (WidgetTester tester) async {
        await pumpCategories(
          tester,
          longGermanNames,
          surface: const Size(1024, 768),
        );

        expect(tester.takeException(), isNull);
        expect(find.byType(CategoryChip), findsNWidgets(6));
      });

      testWidgets('the bar scrolls horizontally when the chips do not fit',
          (WidgetTester tester) async {
        await pumpCategories(
          tester,
          longGermanNames,
          surface: const Size(1024, 768),
        );

        final bar = find.byKey(const Key('category-bar'));
        expect(bar, findsOneWidget);

        final firstChipBefore =
            tester.getTopLeft(find.byType(CategoryChip).first).dx;
        await tester.drag(bar, const Offset(-300, 0));
        await tester.pumpAndSettle();

        expect(
          tester.getTopLeft(find.byType(CategoryChip).first).dx,
          lessThan(firstChipBefore),
        );
        expect(tester.takeException(), isNull);
      });

      testWidgets('a short bar still stretches across the full width',
          (WidgetTester tester) async {
        await pumpCategories(tester, ['Bier', 'Wein', 'Snacks']);

        final chips = find.byType(CategoryChip);
        final left = tester.getTopLeft(chips.first).dx;
        final right = tester.getTopRight(chips.at(2)).dx;
        final barWidth = tester.getSize(find.byKey(const Key('category-bar'))).width;

        // Chips plus their gaps span the bar: no dead space on the right.
        expect(right - left, closeTo(barWidth, 1));
      });

      testWidgets('a short bar does not scroll', (WidgetTester tester) async {
        await pumpCategories(tester, ['Bier', 'Wein', 'Snacks']);

        final bar = find.byKey(const Key('category-bar'));
        final firstChipBefore =
            tester.getTopLeft(find.byType(CategoryChip).first).dx;
        await tester.drag(bar, const Offset(-300, 0));
        await tester.pumpAndSettle();

        expect(
          tester.getTopLeft(find.byType(CategoryChip).first).dx,
          firstChipBefore,
        );
      });
    });

    // Issue #31: the grid used to filter products itself, which meant a
    // terminal with no dispenser still sold sauna tokens and a jammed one
    // only said so at checkout.
    group('dispenser-gated products', () {
      final beer = ProductsCacheData(
        id: 'prod-beer',
        categoryId: 'cat-1',
        names: jsonEncode({'de': 'Bier'}),
        descriptions: null,
        priceCents: 350,
        isActive: 1,
        requiresDispenser: 0,
        iconName: null,
        updatedAt: '2025-02-01T10:00:00Z',
      );

      final token = ProductsCacheData(
        id: 'prod-token',
        categoryId: 'cat-1',
        names: jsonEncode({'de': 'Sauna-Token'}),
        descriptions: null,
        priceCents: 200,
        isActive: 1,
        requiresDispenser: 1,
        iconName: null,
        updatedAt: '2025-02-01T10:00:00Z',
      );

      Future<void> pumpGrid(
        WidgetTester tester, {
        required List<ProductsCacheData> visible,
        required Set<String> unavailableIds,
      }) async {
        final categories = [
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Getränke'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ];

        when(() => mockProductsProvider.categories).thenReturn(categories);
        when(() => mockProductsProvider.products)
            .thenReturn([beer, token]);
        when(() => mockProductsProvider.getVisibleProducts('cat-1'))
            .thenReturn(visible);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenAnswer((invocation) {
          final product =
              invocation.positionalArguments[0] as ProductsCacheData;
          return !unavailableIds.contains(product.id);
        });
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockProductsProvider.getTranslatedName(any(), any()))
            .thenAnswer((invocation) {
          final product =
              invocation.positionalArguments[0] as ProductsCacheData;
          return product.id == 'prod-token' ? 'Sauna-Token' : 'Bier';
        });
        when(() => mockCartProvider.itemCount).thenReturn(0);
        when(() => mockCartProvider.items).thenReturn([]);
        when(() => mockCartProvider.addItem(
              any(),
              any(),
              any(),
              any(),
              any(),
              iconName: any(named: 'iconName'),
              requiresDispenser: any(named: 'requiresDispenser'),
            )).thenReturn(null);

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: const Scaffold(body: ProductSelectionScreen()),
            ),
          ),
        );
      }

      testWidgets('shows only the products the provider deems visible',
          (WidgetTester tester) async {
        // A terminal without a dispenser: getVisibleProducts drops the token.
        await pumpGrid(tester, visible: [beer], unavailableIds: {});

        expect(find.byType(ProductCard), findsOneWidget);
        expect(find.text('Bier'), findsOneWidget);
        expect(find.text('Sauna-Token'), findsNothing);
      });

      testWidgets(
          'shows the empty-category message when everything is filtered out',
          (WidgetTester tester) async {
        await pumpGrid(tester, visible: [], unavailableIds: {});

        expect(find.byType(ProductCard), findsNothing);
        expect(find.text('Keine Produkte in dieser Kategorie'), findsOneWidget);
      });

      testWidgets('keeps an unavailable token on the grid, with a reason',
          (WidgetTester tester) async {
        await pumpGrid(
          tester,
          visible: [beer, token],
          unavailableIds: {'prod-token'},
        );

        final l10n = await AppLocalizations.delegate.load(const Locale('de'));

        expect(find.byType(ProductCard), findsNWidgets(2));
        expect(find.text('Sauna-Token'), findsOneWidget);
        expect(
          find.text(l10n.productUnavailableDispenserOffline),
          findsOneWidget,
        );
      });

      testWidgets('an unavailable token cannot be added to the cart',
          (WidgetTester tester) async {
        await pumpGrid(
          tester,
          visible: [beer, token],
          unavailableIds: {'prod-token'},
        );

        await tester.tap(find.text('Sauna-Token'));
        await tester.pumpAndSettle();

        verifyNever(() => mockCartProvider.addItem(
              'prod-token',
              any(),
              any(),
              any(),
              any(),
              iconName: any(named: 'iconName'),
              requiresDispenser: any(named: 'requiresDispenser'),
            ));
      });

      testWidgets('an available product is still addable',
          (WidgetTester tester) async {
        await pumpGrid(
          tester,
          visible: [beer, token],
          unavailableIds: {'prod-token'},
        );

        await tester.tap(find.text('Bier'));
        await tester.pumpAndSettle();

        verify(() => mockCartProvider.addItem(
              'prod-beer',
              'Bier',
              350,
              1,
              'de',
              iconName: any(named: 'iconName'),
              requiresDispenser: any(named: 'requiresDispenser'),
            )).called(1);
      });
    });

    // Issue #34: the grid used to show an item *count* and nothing else, so
    // the running total — the number a tab-based system is about — lived one
    // screen away behind a mandatory interstitial. The summary bar puts the
    // total and checkout where the tapping happens.
    group('cart summary bar (#34)', () {
      final beer = ProductsCacheData(
        id: 'prod-beer',
        categoryId: 'cat-1',
        names: jsonEncode({'de': 'Bier'}),
        descriptions: null,
        priceCents: 350,
        isActive: 1,
        requiresDispenser: 0,
        iconName: null,
        updatedAt: '2025-02-01T10:00:00Z',
      );

      final testMember = MembersCacheData(
        id: 'member-1',
        cardUid: 'card-123',
        firstName: 'John',
        lastName: 'Doe',
        preferredLanguage: 'de',
        isActive: 1,
        isSepaValid: 1,
        balanceCents: 0,
        updatedAt: '2025-02-01T10:00:00Z',
      );

      /// A cart holding [quantity] beers at €3.50.
      void withCart(int quantity) {
        when(() => mockCartProvider.items).thenReturn([
          CartItem(
            productId: 'prod-beer',
            productName: 'Bier',
            quantity: quantity,
            priceCents: 350,
            language: 'de',
          ),
        ]);
        when(() => mockCartProvider.itemCount).thenReturn(quantity);
        when(() => mockCartProvider.total).thenReturn(quantity * 350);
      }

      /// The screen behind a real router, so `/cart` and the confirmation hop
      /// are exercised rather than stubbed.
      ///
      /// [cart] swaps in a real [CartProvider] for the tests that need the
      /// grid to actually change the cart rather than assert against a stub.
      Future<void> pumpScreen(
        WidgetTester tester, {
        CartProvider? cart,
        Size surface = const Size(1600, 900),
      }) async {
        tester.view.physicalSize = surface;
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        when(() => mockProductsProvider.categories).thenReturn([
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Getränke'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ]);
        when(() => mockProductsProvider.products).thenReturn([beer]);
        when(() => mockProductsProvider.getVisibleProducts(any()))
            .thenReturn([beer]);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(true);
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockProductsProvider.getTranslatedName(any(), any()))
            .thenReturn('Bier');
        when(() => mockMembersProvider.selectedMember).thenReturn(testMember);
        when(() => mockMembersProvider.sessionId).thenReturn('session-1');
        when(() => mockMembersProvider.refreshDeckel()).thenAnswer((_) async {});
        when(() => mockSoundService.play(any())).thenAnswer((_) async {});

        final router = GoRouter(
          initialLocation: '/products',
          routes: [
            GoRoute(
              path: '/products',
              builder: (context, state) =>
                  const Scaffold(body: ProductSelectionScreen()),
            ),
            GoRoute(
              path: '/cart',
              builder: (context, state) =>
                  const Scaffold(body: Center(child: Text('CART SCREEN'))),
            ),
            GoRoute(
              path: '/confirmation/:sessionId',
              builder: (context, state) =>
                  const Scaffold(body: Center(child: Text('CONFIRMATION'))),
            ),
          ],
        );

        await tester.pumpWidget(
          MultiProvider(
            providers: [
              ChangeNotifierProvider<ProductsProvider>.value(
                  value: mockProductsProvider),
              ChangeNotifierProvider<CartProvider>.value(
                  value: cart ?? mockCartProvider),
              ChangeNotifierProvider<SyncProvider>.value(
                  value: mockSyncProvider),
              ChangeNotifierProvider<MembersProvider>.value(
                  value: mockMembersProvider),
              ChangeNotifierProvider<SessionController>.value(
                  value: mockSessionController),
              Provider<SoundService>.value(value: mockSoundService),
            Provider<ConfigService>.value(value: createMockConfigService()),
              // The screens resolve a member's ceiling through the club
              // policy this service holds (ADR-0047).
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: MaterialApp.router(
              routerConfig: router,
              locale: const Locale('de'),
              localizationsDelegates: const [
                AppLocalizations.delegate,
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              supportedLocales: const [Locale('en'), Locale('de')],
            ),
          ),
        );
      }

      InkWell checkoutInkWell(WidgetTester tester) => tester.widget<InkWell>(
            find.descendant(
              of: find.byKey(const Key('checkout-button')),
              matching: find.byType(InkWell),
            ),
          );

      /// The amount on the bar — read off the bar itself, since the same
      /// figure can legitimately appear on a product tile.
      String runningTotal(WidgetTester tester) => tester
          .widget<Text>(find.byKey(const Key('cart-summary-total')))
          .data!;

      // Always there: a bar that appeared with the first item took its height
      // from the grid at that tap, and the tiles re-flowed under the finger.
      testWidgets('is there on an empty cart, at zero, with nothing to press',
          (WidgetTester tester) async {
        await pumpScreen(tester);

        expect(find.byType(CartSummaryBar), findsOneWidget);
        expect(runningTotal(tester), formatPrice(0, 'de'));
        expect(checkoutInkWell(tester).onTap, isNull,
            reason: 'nothing to pay for');
        await tester.tap(find.byKey(const Key('view-cart-button')));
        await tester.pumpAndSettle();
        expect(find.text('CART SCREEN'), findsNothing,
            reason: 'nothing to review');
      });

      testWidgets('shows the running total once the cart is not empty',
          (WidgetTester tester) async {
        withCart(2);

        await pumpScreen(tester);

        expect(find.byType(CartSummaryBar), findsOneWidget);
        expect(runningTotal(tester), formatPrice(700, 'de'));
      });

      // The point of the bar: the member watches the amount climb while they
      // tap, instead of finding it out on another screen. Driven through a
      // real CartProvider, because a stubbed total cannot grow.
      testWidgets('the total grows as products are tapped',
          (WidgetTester tester) async {
        final cart = CartProvider(
          service: MockCartService(),
          config: createMockConfigService(),
          soundService: mockSoundService,
        );

        await pumpScreen(tester, cart: cart);
        expect(runningTotal(tester), formatPrice(0, 'de'));

        // Settled, not on the next frame: since #921 the total *counts* to
        // its new value over 250 ms rather than jumping, so the frame right
        // after the tap still reads the old amount. The cart itself is
        // updated synchronously on the tap either way — that is what the
        // `addItem` verifications elsewhere in this file hold.
        await tester.tap(find.text('Bier'));
        await tester.pumpAndSettle();
        expect(runningTotal(tester), formatPrice(350, 'de'));

        await tester.tap(find.text('Bier'));
        await tester.pumpAndSettle();
        expect(runningTotal(tester), formatPrice(700, 'de'));
      });

      // The bar shares a row with two buttons whose labels are translated and
      // whose font sizes are configurable per kiosk, so it has to survive the
      // narrowest screen the grid itself supports (see #29).
      for (final surface in [const Size(1024, 768), const Size(1920, 1080)]) {
        testWidgets(
            'lays out on a ${surface.width.toInt()}px screen without overflowing',
            (WidgetTester tester) async {
          withCart(2);
          when(() => mockMembersProvider.memberDeckel).thenReturn(9950);

          // The blocked state carries the longest of the three labels.
          await pumpScreen(tester, surface: surface);

          expect(tester.takeException(), isNull);
          expect(find.byType(CartSummaryBar), findsOneWidget);
        });
      }

      // The bar shows the total and nothing else: the projected tab was
      // ellipsised on the kiosk, and since #1128 no screen before the receipt
      // shows it.
      testWidgets('shows the total, not the projected tab',
          (WidgetTester tester) async {
        withCart(2);
        when(() => mockMembersProvider.memberDeckel).thenReturn(1000);

        await pumpScreen(tester);

        final l10n = await AppLocalizations.delegate.load(const Locale('de'));
        final bar = find.byType(CartSummaryBar);
        expect(
          find.descendant(of: bar, matching: find.text(l10n.cartTotal)),
          findsOneWidget,
        );
        expect(
          find.descendant(
              of: bar, matching: find.textContaining(formatPrice(1700, 'de'))),
          findsNothing,
        );
      });

      testWidgets('checkout runs without a detour through the cart screen',
          (WidgetTester tester) async {
        withCart(2);
        when(() => mockCartProvider.checkout(any(), any(), any()))
            .thenAnswer((_) async {});
        when(() => mockCartProvider.lastSessionId).thenReturn('session-1');

        await pumpScreen(tester);
        await tester.tap(find.byKey(const Key('checkout-button')));
        await tester.pumpAndSettle();

        verify(() => mockCartProvider.checkout(any(), testMember, 'session-1'))
            .called(1);
        expect(find.text('CONFIRMATION'), findsOneWidget);
        expect(find.text('CART SCREEN'), findsNothing);
      });

      testWidgets('the inactivity timer is suspended for that checkout',
          (WidgetTester tester) async {
        withCart(2);
        when(() => mockCartProvider.checkout(any(), any(), any()))
            .thenAnswer((_) async {});
        when(() => mockCartProvider.lastSessionId).thenReturn('session-1');

        await pumpScreen(tester);
        await tester.tap(find.byKey(const Key('checkout-button')));
        await tester.pumpAndSettle();

        // ADR-0027 rule 7 — the same guard the cart screen applies.
        verify(() => mockSessionController.beginCriticalOperation()).called(1);
        verify(() => mockSessionController.endCriticalOperation()).called(1);
      });

      testWidgets('the cart is still one tap away for edits',
          (WidgetTester tester) async {
        withCart(2);

        await pumpScreen(tester);
        await tester.tap(find.byKey(const Key('view-cart-button')));
        await tester.pumpAndSettle();

        expect(find.text('CART SCREEN'), findsOneWidget);
      });

      testWidgets('the credit limit blocks checkout here too (UC-T12)',
          (WidgetTester tester) async {
        withCart(2);
        when(() => mockMembersProvider.memberDeckel).thenReturn(9950);

        await pumpScreen(tester);

        expect(checkoutInkWell(tester).onTap, isNull);
        expect(find.text('Limit erreicht'), findsOneWidget);
      });

      group('while a checkout is in flight', () {
        Future<void> pumpInFlight(WidgetTester tester) async {
          withCart(2);
          when(() => mockCartProvider.isLoading).thenReturn(true);
          when(() => mockSessionController.isCriticalOperationInFlight)
              .thenReturn(true);
          await pumpScreen(tester);
        }

        testWidgets('the checkout button is disabled and says so',
            (WidgetTester tester) async {
          await pumpInFlight(tester);

          expect(checkoutInkWell(tester).onTap, isNull);
          expect(find.text('Wird verarbeitet…'), findsOneWidget);
        });

        testWidgets('the grid is frozen so no tile can join the paid cart',
            (WidgetTester tester) async {
          await pumpInFlight(tester);

          final overlay = tester.widget<LoadingOverlay>(
            find.ancestor(
              of: find.byType(GridView),
              matching: find.byType(LoadingOverlay),
            ),
          );
          expect(overlay.isLoading, isTrue);

          await tester.tap(find.text('Bier'), warnIfMissed: false);
          await tester.pump();

          verifyNever(() => mockCartProvider.addItem(
                any(),
                any(),
                any(),
                any(),
                any(),
                iconName: any(named: 'iconName'),
                requiresDispenser: any(named: 'requiresDispenser'),
              ));
        });

        testWidgets('the cart screen cannot be opened mid-checkout',
            (WidgetTester tester) async {
          await pumpInFlight(tester);

          await tester.tap(
            find.byKey(const Key('view-cart-button')),
            warnIfMissed: false,
          );
          // Not pumpAndSettle: the freeze overlay's spinner never settles.
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 400));

          expect(find.text('CART SCREEN'), findsNothing);
          expect(find.byType(CartSummaryBar), findsOneWidget);
        });
      });

      // runCheckout deliberately leaves a cancellation in lastError for the
      // calling screen to render. Without this banner the grid would swallow
      // it and the member would be left wondering what happened.
      testWidgets('a cancelled checkout is acknowledged inline',
          (WidgetTester tester) async {
        withCart(2);
        when(() => mockCartProvider.lastError).thenReturn(
          const TerminalError(
            key: TerminalErrorKey.checkoutCancelled,
            sequence: 1,
          ),
        );

        await pumpScreen(tester);

        expect(find.byType(ErrorBanner), findsOneWidget);
        expect(
          find.text(await errorCopy(TerminalErrorKey.checkoutCancelled)),
          findsOneWidget,
        );
      });

      testWidgets('dismissing that acknowledgement clears the cart error',
          (WidgetTester tester) async {
        withCart(2);
        when(() => mockCartProvider.lastError).thenReturn(
          const TerminalError(
            key: TerminalErrorKey.checkoutCancelled,
            sequence: 1,
          ),
        );
        when(() => mockCartProvider.clearError()).thenReturn(null);

        await pumpScreen(tester);
        await tester.tap(find.byIcon(Icons.close));
        await tester.pump();

        verify(() => mockCartProvider.clearError()).called(1);
      });
    });

    // Issue #921: the buying loop's motion — a tapped tile's icon flies into
    // the running total, and a new category's tiles arrive staggered.
    group('buying loop animations (#921)', () {
      ProductsCacheData drink(String id, String name) => ProductsCacheData(
            id: id,
            categoryId: 'cat-1',
            names: jsonEncode({'de': name}),
            descriptions: null,
            priceCents: 350,
            isActive: 1,
            requiresDispenser: 0,
            iconName: 'PilsIcon',
            updatedAt: '2025-02-01T10:00:00Z',
          );

      ProductsCacheData snack(String id, String name) => ProductsCacheData(
            id: id,
            categoryId: 'cat-2',
            names: jsonEncode({'de': name}),
            descriptions: null,
            priceCents: 150,
            isActive: 1,
            requiresDispenser: 0,
            iconName: null,
            updatedAt: '2025-02-01T10:00:00Z',
          );

      final drinks = [drink('prod-beer', 'Bier')];
      final snacks = [
        for (var i = 0; i < 8; i++) snack('prod-snack-$i', 'Snack $i'),
      ];

      final member = MembersCacheData(
        id: 'member-1',
        cardUid: 'card-1',
        firstName: 'Anna',
        lastName: 'Member',
        preferredLanguage: 'de',
        isActive: 1,
        isSepaValid: 1,
        balanceCents: 0,
        updatedAt: '2025-02-01T10:00:00Z',
      );

      Future<void> pumpGridScreen(
        WidgetTester tester, {
        bool disableAnimations = false,
        bool available = true,
      }) async {
        tester.view.physicalSize = const Size(1280, 800);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);

        when(() => mockProductsProvider.categories).thenReturn([
          CategoriesCacheData(
            id: 'cat-1',
            names: jsonEncode({'de': 'Getränke'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
          CategoriesCacheData(
            id: 'cat-2',
            names: jsonEncode({'de': 'Snacks'}),
            isActive: 1,
            updatedAt: '2025-02-01T10:00:00Z',
          ),
        ]);
        when(() => mockProductsProvider.products).thenReturn(drinks + snacks);
        when(() => mockProductsProvider.getVisibleProducts('cat-1'))
            .thenReturn(drinks);
        when(() => mockProductsProvider.getVisibleProducts('cat-2'))
            .thenReturn(snacks);
        when(() => mockProductsProvider.isProductAvailable(any()))
            .thenReturn(available);
        when(() => mockProductsProvider.lastError).thenReturn(null);
        when(() => mockProductsProvider.getTranslatedName(any(), any()))
            .thenAnswer((invocation) {
          final product =
              invocation.positionalArguments[0] as ProductsCacheData;
          return (jsonDecode(product.names) as Map<String, dynamic>)['de']
              as String;
        });
        when(() => mockMembersProvider.selectedMember).thenReturn(member);
        when(() => mockMembersProvider.sessionId).thenReturn('session-1');
        when(() => mockSoundService.play(any())).thenAnswer((_) async {});
        when(() => mockCartProvider.addItem(
              any(),
              any(),
              any(),
              any(),
              any(),
              iconName: any(named: 'iconName'),
              requiresDispenser: any(named: 'requiresDispenser'),
              minAge: any(named: 'minAge'),
              volumeMl: any(named: 'volumeMl'),
            )).thenReturn(null);

        await tester.pumpWidget(
          createTestApp(
            child: MultiProvider(
              providers: [
                ChangeNotifierProvider<ProductsProvider>.value(
                    value: mockProductsProvider),
                ChangeNotifierProvider<CartProvider>.value(
                    value: mockCartProvider),
                ChangeNotifierProvider<SyncProvider>.value(
                    value: mockSyncProvider),
                ChangeNotifierProvider<MembersProvider>.value(
                    value: mockMembersProvider),
                ChangeNotifierProvider<SessionController>.value(
                    value: mockSessionController),
                Provider<SoundService>.value(value: mockSoundService),
                Provider<ConfigService>.value(value: createMockConfigService()),
              ],
              child: MediaQuery(
                data: MediaQueryData(disableAnimations: disableAnimations),
                child: const Scaffold(body: ProductSelectionScreen()),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      /// Each tile's entrance opacity, in grid order.
      ///
      /// The *outermost* [Opacity] of each entry: the card inside carries one
      /// of its own, which is what dims an unavailable product.
      List<double> tileOpacities(WidgetTester tester) => [
            for (final entry in find.byType(StaggeredEntry).evaluate())
              tester
                  .widget<Opacity>(find
                      .descendant(
                        of: find.byWidget(entry.widget),
                        matching: find.byType(Opacity),
                      )
                      .first)
                  .opacity,
          ];

      testWidgets('a tap adds the product and flies its icon to the total',
          (WidgetTester tester) async {
        await pumpGridScreen(tester);

        await tester.tap(find.text('Bier'));
        await tester.pump();

        // State first: the cart heard about the tap on the tap.
        verify(() => mockCartProvider.addItem(
              'prod-beer',
              'Bier',
              350,
              1,
              'de',
              iconName: any(named: 'iconName'),
              requiresDispenser: any(named: 'requiresDispenser'),
              minAge: any(named: 'minAge'),
              volumeMl: any(named: 'volumeMl'),
            )).called(1);

        // Motion second: exactly one sprite, in the root overlay.
        expect(find.byKey(const Key('cart-flight')), findsOneWidget);

        await tester.pumpAndSettle();
        expect(find.byKey(const Key('cart-flight')), findsNothing);
        expect(tester.hasRunningAnimations, isFalse);
      });

      testWidgets('a disabled tile flies nothing', (WidgetTester tester) async {
        // A dispenser that is offline: the tile stays on the grid, greyed
        // out, and adds nothing — so there is nothing to fly either (#31).
        await pumpGridScreen(tester, available: false);

        await tester.tap(find.text('Bier'));
        await tester.pump();

        expect(find.byKey(const Key('cart-flight')), findsNothing);
      });

      testWidgets('a new category enters staggered, and settles at rest',
          (WidgetTester tester) async {
        await pumpGridScreen(tester);

        await tester.tap(find.text('Snacks'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 10));

        final early = tileOpacities(tester);
        expect(early.length, greaterThanOrEqualTo(6));
        // The first tile is already on its way in…
        expect(early.first, greaterThan(0.0));
        // …while a later one has not started.
        expect(early[5], equals(0.0));

        // Two pumps: the tiles whose delay expires during the first one
        // only *start* their controller there — a ticker's first tick is
        // always zero elapsed — so the frame that shows them in place is the
        // second. Either way the whole stagger is over well inside 400 ms.
        await tester.pump(const Duration(milliseconds: 250));
        await tester.pump(const Duration(milliseconds: 150));
        expect(tileOpacities(tester), everyElement(closeTo(1.0, 0.001)));
        expect(tester.hasRunningAnimations, isFalse);
      });

      testWidgets('re-tapping the category already shown starts nothing',
          (WidgetTester tester) async {
        await pumpGridScreen(tester);

        await tester.tap(find.text('Getränke'));
        await tester.pump();

        expect(tileOpacities(tester), everyElement(closeTo(1.0, 0.001)));
        expect(tester.hasRunningAnimations, isFalse);
        // The sound is the chip's own business and still plays.
        verify(() => mockSoundService.play(SoundEvent.categorySwitch))
            .called(1);
      });

      testWidgets('a cart change does not restage the entrance',
          (WidgetTester tester) async {
        await pumpGridScreen(tester);

        await tester.tap(find.text('Snacks'));
        await tester.pumpAndSettle();
        expect(tileOpacities(tester), everyElement(closeTo(1.0, 0.001)));

        // The grid rebuilds for a reason that is not a category switch.
        when(() => mockCartProvider.total).thenReturn(350);
        mockCartProvider.notifyListeners();
        await tester.pump();

        expect(tileOpacities(tester), everyElement(closeTo(1.0, 0.001)));
      });

      testWidgets('reduced motion: no stagger, no sprite',
          (WidgetTester tester) async {
        await pumpGridScreen(tester, disableAnimations: true);

        await tester.tap(find.text('Bier'));
        await tester.pump();
        expect(find.byKey(const Key('cart-flight')), findsNothing);

        await tester.tap(find.text('Snacks'));
        await tester.pump();
        expect(tileOpacities(tester), everyElement(closeTo(1.0, 0.001)));

        await tester.pumpAndSettle();
        expect(tester.hasRunningAnimations, isFalse);
      });
    });
  });
}

