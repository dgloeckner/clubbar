import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/providers/rfid_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/widgets/rfid_detector_button.dart';
import '../test_helpers.dart';

class MockRfidProvider extends Mock implements RfidProvider {}
class FakeBuildContext extends Fake implements BuildContext {}

void main() {
  group('RfidDetectorButton', () {
    late MockRfidProvider mockRfidProvider;

    setUpAll(() {
      registerFallbackValue(FakeBuildContext());
    });

    setUp(() {
      mockRfidProvider = MockRfidProvider();
      when(() => mockRfidProvider.isScanning).thenReturn(false);
      when(() => mockRfidProvider.addListener(any())).thenReturn(null);
      when(() => mockRfidProvider.removeListener(any())).thenReturn(null);
    });

    testWidgets('button displays icon when not scanning', (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: MultiProvider(
            providers: [
              ChangeNotifierProvider<RfidProvider>.value(value: mockRfidProvider),
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: const Scaffold(
              body: RfidDetectorButton(),
            ),
          ),
        ),
      );

      expect(find.byType(SvgPicture), findsOneWidget);
    });

    // Finding an SvgPicture says a widget was built, not that anything was
    // drawn: flutter_svg decodes off the build path, and an asset it cannot
    // read paints an empty disc on the terminal without failing anything.
    // So the idle icon is pinned to its file, and the file to a decode.
    testWidgets('idle icon is the chip asset, and flutter_svg can decode it',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: MultiProvider(
            providers: [
              ChangeNotifierProvider<RfidProvider>.value(value: mockRfidProvider),
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: const Scaffold(
              body: RfidDetectorButton(),
            ),
          ),
        ),
      );

      final icon = tester.widget<SvgPicture>(find.byType(SvgPicture));
      final assetName = (icon.bytesLoader as SvgAssetLoader).assetName;
      expect(assetName, 'assets/icons/ui/rfid_icon.svg');

      final source = File(assetName).readAsStringSync();
      final decoded = await tester.runAsync(
        () => vg.loadPicture(SvgStringLoader(source), null),
      );
      addTearDown(() => decoded?.picture.dispose());

      // The asset's own 24 grid: the disc scales it to 135 px, so a viewBox
      // that drifted would shrink or crop the glyph rather than fail.
      expect(decoded?.size, const Size(24, 24));
      // The key fob's outline, its ring hole, and the two waves.
      expect(RegExp('<(path|circle) ').allMatches(source), hasLength(4));
    });

    testWidgets('button shows spinner when scanning', (WidgetTester tester) async {
      when(() => mockRfidProvider.isScanning).thenReturn(true);

      await tester.pumpWidget(
        MaterialApp(
          home: MultiProvider(
            providers: [
              ChangeNotifierProvider<RfidProvider>.value(value: mockRfidProvider),
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: const Scaffold(
              body: RfidDetectorButton(),
            ),
          ),
        ),
      );

      expect(find.byType(CircularProgressIndicator), findsOneWidget);
    });

    testWidgets('button is clickable when not scanning', (WidgetTester tester) async {
      when(() => mockRfidProvider.isScanning).thenReturn(false);
      when(() => mockRfidProvider.simulateCardDetection(any())).thenAnswer((_) async {});

      await tester.pumpWidget(
        MaterialApp(
          home: MultiProvider(
            providers: [
              ChangeNotifierProvider<RfidProvider>.value(value: mockRfidProvider),
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: const Scaffold(
              body: RfidDetectorButton(),
            ),
          ),
        ),
      );

      await tester.tap(find.byType(GestureDetector));
      await tester.pump();

      verify(() => mockRfidProvider.simulateCardDetection(any())).called(1);
    });

    testWidgets('button gradient changes when scanning', (WidgetTester tester) async {
      when(() => mockRfidProvider.isScanning).thenReturn(true);

      await tester.pumpWidget(
        MaterialApp(
          home: MultiProvider(
            providers: [
              ChangeNotifierProvider<RfidProvider>.value(value: mockRfidProvider),
              Provider<ConfigService>.value(value: createMockConfigService()),
            ],
            child: const Scaffold(
              body: RfidDetectorButton(),
            ),
          ),
        ),
      );

      // Verify that the widget renders with scanning appearance (contains CircularProgressIndicator)
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.byType(SvgPicture), findsNothing);
    });
  });
}
