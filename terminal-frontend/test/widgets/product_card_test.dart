import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/coaster_disc.dart';
import 'package:clubbar_terminal/widgets/styled_components/product_card.dart';
import '../test_helpers.dart';

void main() {
  ProductsCacheData product({int requiresDispenser = 0, int? volumeMl}) =>
      ProductsCacheData(
        id: 'prod-1',
        categoryId: 'cat-1',
        names: jsonEncode({'de': 'Sauna-Token'}),
        descriptions: null,
        priceCents: 200,
        isActive: 1,
        requiresDispenser: requiresDispenser,
        iconName: 'SaunaTokenIcon',
        volumeMl: volumeMl,
        updatedAt: '2025-02-01T10:00:00Z',
      );

  Future<void> pumpCard(
    WidgetTester tester, {
    required VoidCallback onTap,
    bool enabled = true,
    String? unavailableNote,
  }) {
    return tester.pumpWidget(
      createTestApp(
        child: Scaffold(
          body: SizedBox(
            width: 240,
            height: 240,
            child: ProductCard(
              product: product(requiresDispenser: 1),
              productName: 'Sauna-Token',
              locale: 'de',
              onTap: onTap,
              enabled: enabled,
              unavailableNote: unavailableNote,
            ),
          ),
        ),
      ),
    );
  }

  group('ProductCard', () {
    testWidgets('an enabled card adds the product on tap',
        (WidgetTester tester) async {
      var taps = 0;
      await pumpCard(tester, onTap: () => taps++);

      await tester.tap(find.byType(ProductCard));
      await tester.pumpAndSettle();

      expect(taps, equals(1));
    });

    // Issue #31: a token whose dispenser is offline stays on the grid so the
    // member can see it exists, but it must not reach the cart.
    testWidgets('a disabled card ignores taps', (WidgetTester tester) async {
      var taps = 0;
      await pumpCard(
        tester,
        onTap: () => taps++,
        enabled: false,
        unavailableNote: 'Token-Ausgabe zurzeit nicht verfügbar',
      );

      await tester.tap(find.byType(ProductCard));
      await tester.pumpAndSettle();

      expect(taps, equals(0));
    });

    testWidgets('a disabled card explains why it cannot be bought',
        (WidgetTester tester) async {
      await pumpCard(
        tester,
        onTap: () {},
        enabled: false,
        unavailableNote: 'Token-Ausgabe zurzeit nicht verfügbar',
      );

      expect(find.text('Token-Ausgabe zurzeit nicht verfügbar'), findsOneWidget);
      expect(find.text('Sauna-Token'), findsOneWidget);
    });

    testWidgets('an enabled card shows no unavailability note',
        (WidgetTester tester) async {
      await pumpCard(tester, onTap: () {});

      expect(
        find.text('Token-Ausgabe zurzeit nicht verfügbar'),
        findsNothing,
      );
    });
  });

  // Member feedback: product names were too small. The name was `xl` under a
  // price at `xxl` — the amount louder than the thing it is the amount for —
  // on a 10.1" panel read standing up.
  group('ProductCard name is the tile\'s headline (member feedback)', () {
    testWidgets('the name is set at least as large as the price',
        (WidgetTester tester) async {
      await pumpCard(tester, onTap: () {});

      final name = tester.widget<Text>(find.text('Sauna-Token')).style!;
      final price = tester
          .widget<Text>(find.textContaining('2,00'))
          .style!;

      // On its own the card sets the floor; the grid hands it the size it
      // solved for the category.
      expect(name.fontSize, AppFontSizes.productNameFloor);
      expect(name.fontSize!, greaterThanOrEqualTo(price.fontSize!),
          reason: 'a member picks by name; the price is read second');
      expect(name.fontWeight, FontWeight.w700);
    });
  });

  /// The card as the grid hands it to a tile, in a box of the height the
  /// solver computed for that name size — which is how a real row is laid out.
  ///
  /// 360 wide by default: the test font draws every glyph a full em wide, so
  /// the pill needs more room than it would in Roboto, and the grid only ever
  /// hands a tile a width its pill fits.
  Future<void> pumpTile(
    WidgetTester tester, {
    required String name,
    int? volumeMl,
    double nameFontSize = 26,
    double width = 360,
    bool enabled = true,
    String? unavailableNote,
  }) {
    const metrics = ProductCard.metrics;
    final priceFontSize =
        metrics.priceFontSize(nameFontSize, AppFontSizes.xxl);

    return tester.pumpWidget(
      createTestApp(
        child: Scaffold(
          body: SizedBox(
            width: width,
            height: metrics.tileHeight(
                nameFontSize, AppFontSizes.xxl, nameFontSize),
            child: ProductCard(
              product: product(volumeMl: volumeMl),
              productName: name,
              locale: 'de',
              onTap: () {},
              enabled: enabled,
              unavailableNote: unavailableNote,
              nameFontSize: nameFontSize,
              priceFontSize: priceFontSize,
              volumeFontSize: metrics.volumeFontSize(nameFontSize),
              discSize: metrics.discSize(nameFontSize, nameFontSize),
            ),
          ),
        ),
      ),
    );
  }

  /// Where the price sits in the tile — the number this whole arrangement
  /// exists to hold steady.
  double priceTop(WidgetTester tester) =>
      tester.getTopLeft(find.textContaining('2,00')).dy;

  /// The regression from the branch this work is stacked on. A one-line name
  /// used to render shorter than a two-line one, and with the column centred
  /// that shifted the price below it — prices at different heights across a
  /// row. Commit 2b4d50b5 fixed it by pinning the name box. The volume now
  /// shares the price's pill, which has to hold the same invariant: the pill
  /// is one line tall with or without a volume.
  group('ProductCard keeps every price at the same height', () {
    testWidgets('a product with a volume and one without agree',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Weizenbier', volumeMl: 500);
      final withVolume = priceTop(tester);

      await pumpTile(tester, name: 'Weizenbier', volumeMl: null);
      final withoutVolume = priceTop(tester);

      expect(withoutVolume, closeTo(withVolume, 0.01),
          reason: 'the pill is as tall without a volume as with one');
    });

    testWidgets('a short name and a long one agree',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Cola', volumeMl: 330);
      final short = priceTop(tester);

      await pumpTile(tester, name: 'Apfelschorle', volumeMl: 330);
      final long = priceTop(tester);

      expect(long, closeTo(short, 0.01));
    });

    testWidgets('a volume and a long name together still agree',
        (WidgetTester tester) async {
      // Both variations at once, which is the row a real category produces.
      await pumpTile(tester, name: 'Cola', volumeMl: null);
      final plain = priceTop(tester);

      await pumpTile(tester, name: 'Apfelschorle', volumeMl: 1500);
      final both = priceTop(tester);

      expect(both, closeTo(plain, 0.01));
    });
  });

  Finder pill() => find.byKey(const ValueKey('product-card-price-pill'));

  /// The volume (ADR-0056), read with the price as one fact.
  group('ProductCard volume', () {
    testWidgets('shares the price\'s pill, to the left of the amount',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Weizenbier', volumeMl: 500);

      final volume = find.text('0,5\u00a0l');
      final price = find.textContaining('2,00');
      expect(find.descendant(of: pill(), matching: volume), findsOneWidget);
      expect(find.descendant(of: pill(), matching: price), findsOneWidget);
      expect(tester.getCenter(volume).dx, lessThan(tester.getCenter(price).dx));
      expect(tester.getCenter(volume).dy,
          closeTo(tester.getCenter(price).dy, 1.0),
          reason: 'one line: this much, for this price');
    });

    /// The grid sizes the type so the pill fits; a pill that still does not
    /// (the test font's glyphs are a full em wide) is scaled down, never
    /// clipped and never an overflow.
    testWidgets('never overflows the tile', (WidgetTester tester) async {
      await pumpTile(tester, name: 'Apfelschorle', volumeMl: 1500, width: 240);

      expect(tester.takeException(), isNull);
      final fitted =
          find.ancestor(of: pill(), matching: find.byType(FittedBox));
      expect(tester.getSize(fitted).width, lessThanOrEqualTo(240 - 24));
    });

    testWidgets('draws the size in the member\'s own notation',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Weizenbier', volumeMl: 500);

      // German: a decimal comma, and a no-break space before the unit.
      expect(find.text('0,5\u00a0l'), findsOneWidget);
    });

    testWidgets('draws nothing at all for a product with no size',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Sauna-Token', volumeMl: null);

      // Not a dash, not an empty pill: a Sauna-Token simply has no size.
      expect(find.textContaining(' l'), findsNothing);
      expect(find.textContaining(' ml'), findsNothing);
    });

    testWidgets('is quieter than the name and the price',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Weizenbier', volumeMl: 500);

      final badge = tester.widget<Text>(find.text('0,5\u00a0l')).style!;
      final name = tester.widget<Text>(find.text('Weizenbier')).style!;
      final price = tester.widget<Text>(find.textContaining('2,00')).style!;

      // The member finds the drink by name, checks the price, and confirms the
      // size — so it must not compete with either.
      expect(badge.fontSize!, lessThan(name.fontSize!));
      expect(badge.fontSize!, lessThan(price.fontSize!));
      expect(badge.color, AppColors.inkVolume);
    });
  });

  /// The price is the loudest thing on the tile now (#878), and it is loud
  /// through its pill rather than by outgrowing the name — #369's finding that
  /// a member picks by name still holds.
  group('ProductCard price pill', () {
    testWidgets('sits on its own fill, with a border, in ink',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Weizenbier', volumeMl: 500);

      final price = tester.widget<Text>(find.textContaining('2,00')).style!;
      expect(price.color, AppColors.ink);
      expect(price.fontWeight, FontWeight.w700);
      expect(price.fontFamily, AppFonts.condensed);

      // The amount's own segment carries the tint; the pill carries the
      // border round volume and price together.
      final segment = tester.widget<Container>(
        find
            .ancestor(
              of: find.textContaining('2,00'),
              matching: find.byType(Container),
            )
            .first,
      );
      expect(segment.color, AppColors.well);
      final outline =
          tester.widget<Container>(pill()).decoration as BoxDecoration;
      expect(outline.border, isNotNull);
    });

    testWidgets('without a volume it is just the price',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Sauna-Token', volumeMl: null);

      final texts = tester
          .widgetList<Text>(find.descendant(of: pill(), matching: find.byType(Text)))
          .map((t) => t.data)
          .toList();
      expect(texts, hasLength(1));
      expect(texts.single, contains('2,00'));
    });

    testWidgets('grows with the name once 0.825 x the name clears its floor',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Cola', nameFontSize: 60);
      final atCeiling =
          tester.widget<Text>(find.textContaining('2,00')).style!.fontSize!;

      await pumpTile(tester, name: 'Cola', nameFontSize: 20);
      final atFloor =
          tester.widget<Text>(find.textContaining('2,00')).style!.fontSize!;

      expect(atCeiling, closeTo(49.5, 1e-9));
      expect(atFloor, AppFontSizes.xxl,
          reason: 'never below the price floor');
    });
  });
  Finder note() => find.byKey(const ValueKey('product-card-unavailable-note'));

  /// The note used to be a banner across the foot of the tile. The tile's
  /// height is solved from exactly disc + name + pill, so there was no foot to
  /// put it on: it lay across the lower half of the pill, with the volume and
  /// the price showing through from behind. It takes the pill's place now —
  /// the price of a thing that cannot be bought is the one line the tile can
  /// spare.
  group('ProductCard unavailability note', () {
    const age = 'Erst ab 16 Jahren';

    testWidgets('takes the price pill\'s place, to the pixel',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Pils', volumeMl: 500);
      final pillRect = tester.getRect(pill());

      await pumpTile(tester,
          name: 'Pils', volumeMl: 500, enabled: false, unavailableNote: age);
      final noteRect = tester.getRect(note());

      expect(find.descendant(of: note(), matching: find.text(age)),
          findsOneWidget);
      // Same slot: a disabled tile's name stays level with its neighbours'.
      expect(noteRect.top, closeTo(pillRect.top, 0.01));
      expect(noteRect.height, closeTo(pillRect.height, 0.01));
      expect(tester.takeException(), isNull);
    });

    testWidgets('leaves no volume or price behind it',
        (WidgetTester tester) async {
      await pumpTile(tester,
          name: 'Pils', volumeMl: 500, enabled: false, unavailableNote: age);

      expect(pill(), findsNothing);
      expect(find.textContaining('2,00'), findsNothing);
      expect(find.text('0,5 l'), findsNothing);
    });

    testWidgets('a disabled card without a note keeps its price',
        (WidgetTester tester) async {
      await pumpTile(tester, name: 'Pils', volumeMl: 500, enabled: false);

      expect(note(), findsNothing);
      expect(pill(), findsOneWidget);
    });

    testWidgets('is not dimmed with the rest of the tile',
        (WidgetTester tester) async {
      await pumpTile(tester,
          name: 'Pils', volumeMl: 500, enabled: false, unavailableNote: age);

      Iterable<double> opacitiesOver(Finder of) => tester
          .widgetList<Opacity>(
              find.ancestor(of: of, matching: find.byType(Opacity)))
          .map((o) => o.opacity);

      expect(opacitiesOver(find.text(age)), everyElement(1.0),
          reason: 'the reason is the one thing a disabled tile says aloud');
      expect(opacitiesOver(find.text('Pils')), contains(lessThan(1.0)));
      expect(opacitiesOver(find.byType(CoasterDisc)), contains(lessThan(1.0)));

      final style = tester.widget<Text>(find.text(age)).style!;
      expect(style.color, AppColors.warning);
      final fill = tester.widget<Container>(note()).decoration as BoxDecoration;
      expect(fill.color, AppColors.warningTint);
    });
  });

  // Issue #921: the tile hands the screen the launch point of the fly-to-cart
  // sprite, and only when there is actually something to fly.
  group('fly-to-cart launch point (#921)', () {
    Future<void> pumpTappable(
      WidgetTester tester, {
      required void Function(Rect rect) onAdded,
      required VoidCallback onTap,
      bool enabled = true,
      VoidCallback? onDecrement,
      int quantity = 0,
    }) {
      return tester.pumpWidget(
        createTestApp(
          child: Scaffold(
            body: Center(
              child: SizedBox(
                width: 240,
                height: 240,
                child: ProductCard(
                  product: product(),
                  productName: 'Sauna-Token',
                  locale: 'de',
                  onTap: onTap,
                  onAdded: onAdded,
                  enabled: enabled,
                  quantity: quantity,
                  onDecrement: onDecrement,
                ),
              ),
            ),
          ),
        ),
      );
    }

    testWidgets('an enabled tap reports a rect inside the card',
        (WidgetTester tester) async {
      Rect? reported;
      var taps = 0;
      await pumpTappable(
        tester,
        onTap: () => taps++,
        onAdded: (rect) => reported = rect,
      );

      await tester.tap(find.byType(ProductCard));
      await tester.pumpAndSettle();

      expect(taps, equals(1));
      expect(reported, isNotNull);
      expect(reported!.isEmpty, isFalse);
      // The launch point is the icon the member touched, so it is inside the
      // tile they touched.
      final card = tester.getRect(find.byType(ProductCard));
      expect(card.contains(reported!.center), isTrue);
    });

    testWidgets('a disabled card reports nothing — there is nothing to fly',
        (WidgetTester tester) async {
      Rect? reported;
      await pumpTappable(
        tester,
        enabled: false,
        onTap: () {},
        onAdded: (rect) => reported = rect,
      );

      await tester.tap(find.byType(ProductCard));
      await tester.pumpAndSettle();

      expect(reported, isNull);
    });

    testWidgets('the minus button reports nothing', (WidgetTester tester) async {
      Rect? reported;
      var decrements = 0;
      await pumpTappable(
        tester,
        quantity: 2,
        onDecrement: () => decrements++,
        onTap: () {},
        onAdded: (rect) => reported = rect,
      );

      await tester.tap(find.byIcon(Icons.remove));
      await tester.pumpAndSettle();

      expect(decrements, equals(1));
      expect(reported, isNull);
    });

    testWidgets('the count badge bumps when its number changes',
        (WidgetTester tester) async {
      double badgeScale() => tester
          // Closest first: the badge's own pop, not the whole tile's
          // press-scale further up the tree.
          .widget<ScaleTransition>(find.ancestor(
            of: find.text('2×'),
            matching: find.byType(ScaleTransition),
          ).first)
          .scale
          .value;

      await pumpTappable(
        tester,
        quantity: 1,
        onTap: () {},
        onAdded: (_) {},
      );
      await pumpTappable(
        tester,
        quantity: 2,
        onTap: () {},
        onAdded: (_) {},
      );
      await tester.pump();
      await tester.pump(AppAnimations.amountPop ~/ 2);
      expect(badgeScale(), greaterThan(1.0));

      await tester.pumpAndSettle();
      expect(badgeScale(), closeTo(1.0, 0.001));
      expect(tester.hasRunningAnimations, isFalse);
    });
  });

  /// #1127, in the bundled family and a tile of the kiosk's width.
  group('ProductCard at the kiosk\'s sizes (#1127)', () {
    setUpAll(loadRealFonts);

    const metrics = ProductCard.metrics;
    const floor = AppFontSizes.productNameDefault;
    // (1240 - 2 x 12) / 3.
    const tileWidth = 405.0;
    const longest = 'Alkoholfreies Weizen';

    Future<void> pumpKioskTile(
      WidgetTester tester, {
      required String name,
      double size = floor,
      int? volumeMl,
      int quantity = 0,
      bool enabled = true,
      String? unavailableNote,
    }) =>
        tester.pumpWidget(
          createTestApp(
            child: Scaffold(
              body: Align(
                alignment: Alignment.topLeft,
                child: SizedBox(
                  width: tileWidth,
                  height: metrics.tileHeight(size, AppFontSizes.xxl, floor),
                  child: ProductCard(
                    product: product(volumeMl: volumeMl),
                    productName: name,
                    locale: 'de',
                    onTap: () {},
                    onDecrement: () {},
                    quantity: quantity,
                    enabled: enabled,
                    unavailableNote: unavailableNote,
                    nameFontSize: size,
                    discSize: metrics.discSize(size, floor),
                  ),
                ),
              ),
            ),
          ),
        );

    for (final (label, size) in [('floor', floor), ('ceiling', floor * 1.5)]) {
      for (final volumeMl in [null, 750]) {
        for (final quantity in [0, 12]) {
          testWidgets(
              'nothing overflows at the $label, volume $volumeMl, '
              '$quantity in the cart', (tester) async {
            await pumpKioskTile(tester,
                name: 'Weizen',
                size: size,
                volumeMl: volumeMl,
                quantity: quantity);
            expect(tester.takeException(), isNull);
          });
        }
      }
    }

    // Both notes the screen hands a tile, in both languages, at both ends of
    // the name's range.
    for (final (label, size) in [('floor', floor), ('ceiling', floor * 1.5)]) {
      for (final text in [
        'Erst ab 16 Jahren',
        'From age 16',
        'Token-Ausgabe zurzeit nicht verfügbar',
        'Token dispenser currently unavailable',
      ]) {
        testWidgets('"$text" covers nothing at the $label', (tester) async {
          // The tile's neighbour in the row: same name size, still for sale.
          await pumpKioskTile(tester, name: longest, size: size, volumeMl: 500);
          final nameTop = tester.getRect(find.text(longest)).top;
          final pillRect = tester.getRect(pill());

          await pumpKioskTile(tester,
              name: longest,
              size: size,
              volumeMl: 500,
              enabled: false,
              unavailableNote: text);
          expect(tester.takeException(), isNull);

          final noteRect = tester.getRect(note());
          // A note too long for the tile shrinks its text, never its pill: a
          // shorter pill would let the centred column drop the name below
          // its neighbours'.
          expect(tester.getRect(find.text(longest)).top, closeTo(nameTop, 0.01));
          expect(noteRect.top, closeTo(pillRect.top, 0.01));
          expect(noteRect.height, closeTo(pillRect.height, 0.01));
          final card = tester.getRect(find.byType(ProductCard));
          expect(noteRect.overlaps(tester.getRect(find.text(longest))), isFalse);
          expect(noteRect.overlaps(tester.getRect(find.byType(CoasterDisc))),
              isFalse);
          // Inside the tile's padding; 0.01 for the `FittedBox`'s arithmetic.
          expect(noteRect.left, greaterThanOrEqualTo(card.left + 12 - 0.01));
          expect(noteRect.right, lessThanOrEqualTo(card.right - 12 + 0.01));
          expect(noteRect.bottom, lessThanOrEqualTo(card.bottom));

          // Read standing up, on a 10.1" panel: the banner it replaces was
          // 14 px. The rect, not the size — it is the text as painted, after
          // whatever a long note was scaled by.
          expect(tester.getRect(find.text(text)).height,
              greaterThanOrEqualTo(22));
        });
      }
    }

    testWidgets('price at least 33, volume at least 27, name above both',
        (tester) async {
      await pumpKioskTile(tester, name: longest, volumeMl: 500);

      double sizeOf(Finder text) => tester.widget<Text>(text).style!.fontSize!;
      final name = sizeOf(find.text(longest));
      final price = sizeOf(find.textContaining('2,00'));
      expect(price, greaterThanOrEqualTo(33));
      expect(sizeOf(find.text('0,5\u00a0l')), greaterThanOrEqualTo(27));
      expect(name, greaterThanOrEqualTo(price));
    });

    testWidgets('minus and count leave the longest name alone', (tester) async {
      await pumpKioskTile(tester, name: longest, quantity: 12);

      final name = tester.getRect(find.text(longest));
      final minus =
          tester.getRect(find.byKey(const ValueKey('product-card-minus')));
      final count =
          tester.getRect(find.byKey(const ValueKey('product-card-count')));
      expect(minus.size, const Size(48, 48));
      expect(minus.overlaps(name), isFalse);
      expect(count.overlaps(name), isFalse);
      final disc = tester.getRect(find.byType(CoasterDisc));
      expect(minus.overlaps(disc), isFalse);
      expect(count.overlaps(disc), isFalse);
      expect(tester.getSize(find.text(longest)).width,
          lessThanOrEqualTo(metrics.innerWidth(tileWidth)));
    });

    testWidgets('a tile in the cart is tinted and edged in the accent',
        (tester) async {
      Card card() => tester.widget<Card>(find.byType(Card));
      BorderSide edge() => (card().shape! as RoundedRectangleBorder).side;

      await pumpKioskTile(tester, name: longest);
      expect(card().color, AppColors.surface);
      expect(edge(), BorderSide(color: AppColors.border));

      await pumpKioskTile(tester, name: longest, quantity: 1);
      expect(card().color, AppColors.accentTint);
      expect(edge(), BorderSide(color: AppColors.accent, width: 3));
    });

    test('the disc says which kind of thing it is', () {
      expect(CoasterDisc.colorFor('beer-pils'), AppColors.coasterDrinks);
      expect(CoasterDisc.colorFor('sauna-token'), AppColors.coasterSauna);
      expect(CoasterDisc.colorFor('food-bretzel'), AppColors.coasterSnacks);
      expect(CoasterDisc.colorFor(null), AppColors.coasterDrinks);
    });
  });
}
