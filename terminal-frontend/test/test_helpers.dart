import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/l10n/terminal_error_messages.dart';
import 'package:clubbar_terminal/models/terminal_error.dart';
import 'package:clubbar_terminal/models/credit_limit.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/utils/card_uid.dart';

class MockConfigService extends Mock implements ConfigService {}

/// The copy a member actually sees for [key], in [locale].
///
/// Assert against this rather than a copied-out literal: error wording is
/// expected to keep improving, and a test that hardcodes it turns every
/// rewrite into a false failure.
Future<String> errorCopy(
  TerminalErrorKey key, {
  String locale = 'de',
}) async {
  final l10n = await AppLocalizations.delegate.load(Locale(locale));
  return key.message(l10n);
}

/// Creates a default MockConfigService with safe defaults for tests.
MockConfigService createMockConfigService() {
  final mock = MockConfigService();
  when(() => mock.isConfigured).thenReturn(true);
  when(() => mock.demoMode).thenReturn(true);
  when(() => mock.apiUrl).thenReturn('http://localhost:8080');
  when(() => mock.apiToken).thenReturn('test-token');
  when(() => mock.terminalId).thenReturn('test-terminal');
  when(() => mock.dispenserEnabled).thenReturn(false);
  when(() => mock.dispenserBaseUrl).thenReturn(null);
  when(() => mock.dispenserApiKey).thenReturn(null);
  when(() => mock.soundsEnabled).thenReturn(false);
  when(() => mock.fullscreen).thenReturn(false);
  // Screen blanking off by default (#763): a widget test must not have a
  // timer waiting to paint the whole app black underneath it.
  when(() => mock.screenBlankingEnabled).thenReturn(false);
  when(() => mock.screenBlankingTimeout)
      .thenReturn(const Duration(seconds: 300));
  when(() => mock.screenBlankingPowersOutput).thenReturn(false);
  when(() => mock.screenBlankingOutput).thenReturn(null);
  when(() => mock.seedTestData).thenReturn(false);
  when(() => mock.fontSizes).thenReturn(null);
  when(() => mock.displayName).thenReturn(ConfigService.defaultDisplayName);
  // The club's credit policy (ADR-0047). The shipped seed values, which are
  // what a terminal enforces before its first `/sync/config` poll — and what
  // every screen resolves a member's ceiling against.
  when(() => mock.creditLimitPolicy).thenReturn(CreditLimitPolicy.shipped);
  // How this terminal's reader spells a card UID. Hex is the stock profile and
  // what every reader shipped with a Club Bar terminal so far emits; a test
  // that cares about a decimal or byte-reversed reader overrides it.
  when(() => mock.rfidCardUidFormat).thenReturn(CardUidFormat.hex);
  return mock;
}

/// Creates a MaterialApp with localization support for testing widgets
/// that require AppLocalizations. Automatically provides a ConfigService.
///
/// The provider sits **above** the MaterialApp, where `main.dart` puts it —
/// not on `home:`. Providers are scoped to the subtree they are inserted in,
/// and a route pushed onto the Navigator is a sibling of `home`, not a child:
/// a bottom sheet opened with `showModalBottomSheet` (MemberDetailsModal) can
/// read a provider above the app and cannot read one below it. Keeping the two
/// wirings the same is what stops a widget from passing here and throwing
/// `ProviderNotFoundException` on a real terminal.
///
/// [scrollBehavior] is for a test about what the kiosk's own scroll behaviour
/// paints — `main.dart` installs `KioskScrollBehavior` on the app, and a dialog
/// is a route of the Navigator, so wrapping [child] in a `ScrollConfiguration`
/// would not reach it.
Widget createTestApp({
  required Widget child,
  Locale locale = const Locale('de'),
  ConfigService? configService,
  ScrollBehavior? scrollBehavior,
}) {
  return Provider<ConfigService>.value(
    value: configService ?? createMockConfigService(),
    child: MaterialApp(
      locale: locale,
      scrollBehavior: scrollBehavior,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [
        Locale('de'),
        Locale('en'),
      ],
      home: child,
    ),
  );
}

/// Where the kiosk's always-visible scrollbar thumb is painted inside
/// [within], in screen coordinates.
///
/// Read from the scrollbar's own painter rather than recomputed from its
/// thickness, so a test about content running *underneath* the thumb keeps
/// measuring the real thing if the thumb ever changes. Pump the app with
/// `createTestApp(scrollBehavior: KioskScrollBehavior())` first.
///
/// Fails when no thumb is painted. The thumb only exists while the content is
/// taller than its viewport, and a test that fits is a test of nothing: with
/// no thumb there is nothing for the content to collide with.
Rect paintedScrollbarThumb(WidgetTester tester, {required Finder within}) {
  final paint = find.descendant(
    of: within,
    matching: find.byWidgetPredicate(
      (w) => w is CustomPaint && w.foregroundPainter is ScrollbarPainter,
    ),
  );
  expect(paint, findsOneWidget);

  final box = tester.renderObject<RenderBox>(paint);
  final canvas = TestRecordingCanvas();
  tester.widget<CustomPaint>(paint).foregroundPainter!.paint(canvas, box.size);

  // The track is a plain rect and a line; the rounded rect is the thumb.
  final thumbs = canvas.invocations
      .where((i) => i.invocation.memberName == #drawRRect)
      .map((i) => i.invocation.positionalArguments.first as RRect)
      .toList();
  expect(thumbs, hasLength(1),
      reason: 'the list must be taller than its viewport, or there is no '
          'thumb for the content to run underneath');

  return thumbs.single.outerRect.shift(box.localToGlobal(Offset.zero));
}

/// Lay out on the terminal's 1280 × 800 panel instead of the 800 × 600 window
/// `flutter test` opens, for the rest of the test. Call from `setUp`.
///
/// The bars are drawn for that panel, and the test renderer's placeholder font
/// is about twice as wide as the one they are drawn in — together, a bar that
/// fits the terminal with room to spare overflows a window nobody runs.
void useKioskPanel() {
  final view =
      TestWidgetsFlutterBinding.instance.platformDispatcher.implicitView!;
  view.physicalSize = const Size(1280, 800);
  view.devicePixelRatio = 1.0;
  addTearDown(view.reset);
}

/// Load the bundled Barlow families, plus Roboto and the Material icon font
/// from the Flutter SDK's cache, so a test measures text the way the terminal
/// renders it.
///
/// `flutter test` ships a placeholder font that draws every glyph one em
/// wide and one em tall. That is fine for "is the text there", and wrong for
/// any test about *how much room* text takes: at 21 px the credit-limit
/// banner's amounts line is ~1260 px wide in that font and ~700 in Roboto,
/// so a layout budget measured with it wraps a one-line banner onto three
/// and fails a layout the panel shows whole. Call from `setUpAll` in a file
/// whose assertions are about fit.
///
/// The fonts live under `bin/cache/artifacts/material_fonts`, a universal
/// artifact every `flutter` command fetches; the path is resolved from
/// `FLUTTER_ROOT`, which `flutter test` sets. Missing files fail loudly
/// rather than silently measuring with the wrong font.
Future<void> loadRealFonts() async {
  final root = Platform.environment['FLUTTER_ROOT'];
  if (root == null) {
    throw StateError('FLUTTER_ROOT is unset — run this through `flutter test`.');
  }
  final fonts = '$root/bin/cache/artifacts/material_fonts';

  Future<ByteData> read(String path) async {
    final file = File(path);
    if (!file.existsSync()) {
      throw StateError('$path is missing — the Flutter cache is incomplete.');
    }
    return ByteData.view(Uint8List.fromList(await file.readAsBytes()).buffer);
  }

  final roboto = FontLoader('Roboto')
    ..addFont(read('$fonts/Roboto-Regular.ttf'))
    ..addFont(read('$fonts/Roboto-Medium.ttf'))
    ..addFont(read('$fonts/Roboto-Bold.ttf'));
  await roboto.load();

  // The families pubspec.yaml bundles, by the names it declares them under.
  final label = FontLoader('Barlow')
    ..addFont(read('assets/fonts/Barlow-Medium.ttf'))
    ..addFont(read('assets/fonts/Barlow-SemiBold.ttf'));
  await label.load();
  final condensed = FontLoader('Barlow Semi Condensed')
    ..addFont(read('assets/fonts/BarlowSemiCondensed-SemiBold.ttf'))
    ..addFont(read('assets/fonts/BarlowSemiCondensed-Bold.ttf'));
  await condensed.load();

  final icons = FontLoader('MaterialIcons')
    ..addFont(read('$fonts/MaterialIcons-Regular.otf'));
  await icons.load();
}
