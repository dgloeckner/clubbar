import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/services/dispenser_client.dart';
import 'package:clubbar_terminal/services/dispenser_health_service.dart';
import 'package:clubbar_terminal/services/rfid_reader_health_service.dart';
import 'package:clubbar_terminal/services/rfid_reader_probe.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/clubbar_header.dart';
import 'package:clubbar_terminal/widgets/main_layout.dart';
import 'package:clubbar_terminal/widgets/member_bar.dart';
import '../support/real_app.dart';
import '../test_helpers.dart';

class MockSyncProvider extends Mock implements SyncProvider {}

class MockMembersProvider extends Mock implements MembersProvider {}

class MockDispenserHealthService extends Mock
    implements DispenserHealthService {}

class MockSessionController extends Mock implements SessionController {}

class StubRfidReaderProbe implements RfidReaderProbe {
  bool? present;

  StubRfidReaderProbe(this.present);

  @override
  Future<bool?> isReaderPresent() async => present;
}

void main() {
  setUp(useKioskPanel);

  setUpAll(loadRealFonts);

  group('MainLayout reader pill', () {
    late MockSyncProvider syncProvider;
    late MockSessionController session;

    setUp(() {
      syncProvider = MockSyncProvider();
      when(() => syncProvider.addListener(any())).thenReturn(null);
      when(() => syncProvider.removeListener(any())).thenReturn(null);
      when(() => syncProvider.connectionStatus)
          .thenReturn(ConnectionStatus.online);
      when(() => syncProvider.isSyncing).thenReturn(false);
      when(() => syncProvider.pairingMismatch).thenReturn(false);
      // #395: MainLayout renders CredentialExpiredBanner above every
      // screen, and an unstubbed non-nullable getter throws rather than
      // reading as false.
      when(() => syncProvider.credentialExpired).thenReturn(false);
      session = MockSessionController();
      when(() => session.addListener(any())).thenReturn(null);
      when(() => session.removeListener(any())).thenReturn(null);
      when(() => session.showTimeoutWarning).thenReturn(false);
      when(() => session.recordActivity()).thenReturn(null);
    });

    Widget buildTestApp({RfidReaderHealthService? readerHealth}) {
      return createTestApp(
        child: MultiProvider(
          providers: [
            ChangeNotifierProvider<SyncProvider>.value(value: syncProvider),
            ChangeNotifierProvider<SessionController>.value(value: session),
            ChangeNotifierProvider<MembersProvider>.value(
                value: membersProviderWith(null)),
            if (readerHealth != null)
              ChangeNotifierProvider<RfidReaderHealthService>.value(
                value: readerHealth,
              ),
          ],
          child: const MainLayout(child: SizedBox()),
        ),
      );
    }

    testWidgets('shows nothing about the reader when it is not monitored',
        (tester) async {
      await tester.pumpWidget(buildTestApp());

      expect(find.text('Scanner OK'), findsNothing);
      expect(find.text('Scanner fehlt'), findsNothing);
      expect(find.text('Online'), findsOneWidget);
    });

    testWidgets('surfaces a missing reader beside the connection status',
        (tester) async {
      final readerHealth =
          RfidReaderHealthService(probe: StubRfidReaderProbe(false));
      await readerHealth.checkNow();

      await tester.pumpWidget(buildTestApp(readerHealth: readerHealth));

      // A dead reader and a dead backend need different actions from staff, so
      // the reader gets its own pill rather than colouring the existing one.
      expect(find.text('Scanner fehlt'), findsOneWidget);
      expect(find.text('Online'), findsOneWidget);
    });

    testWidgets('updates the pill when the reader comes back', (tester) async {
      final probe = StubRfidReaderProbe(false);
      final readerHealth = RfidReaderHealthService(probe: probe);
      await readerHealth.checkNow();

      await tester.pumpWidget(buildTestApp(readerHealth: readerHealth));
      expect(find.text('Scanner fehlt'), findsOneWidget);

      probe.present = true;
      await readerHealth.checkNow();
      await tester.pump();

      expect(find.text('Scanner OK'), findsOneWidget);
      expect(find.text('Scanner fehlt'), findsNothing);
    });
  });

  // #1126: the status sits in whichever bar is up, and an alert has to be as
  // loud over a member's cart as it is on the start screen.
  for (final (bar, signedIn) in [('brand bar', false), ('member bar', true)]) {
    group('status in the $bar', () {
      late MockSyncProvider sync;
      late MockSessionController session;
      late MockMembersProvider members;

      setUp(() {
        sync = MockSyncProvider();
        when(() => sync.addListener(any())).thenReturn(null);
        when(() => sync.removeListener(any())).thenReturn(null);
        when(() => sync.connectionStatus).thenReturn(ConnectionStatus.online);
        when(() => sync.isSyncing).thenReturn(false);
        when(() => sync.pairingMismatch).thenReturn(false);
        when(() => sync.credentialExpired).thenReturn(false);
        session = MockSessionController();
        when(() => session.addListener(any())).thenReturn(null);
        when(() => session.removeListener(any())).thenReturn(null);
        when(() => session.showTimeoutWarning).thenReturn(false);
        when(() => session.isCriticalOperationInFlight).thenReturn(false);
        when(() => session.recordActivity()).thenReturn(null);
        members = membersProviderWith(signedIn ? _member : null);
      });

      Future<void> pump(
        WidgetTester tester, {
        bool? readerPresent,
        DispenserHealth? dispenser,
        String location = '',
      }) async {
        RfidReaderHealthService? reader;
        if (readerPresent != null) {
          reader = RfidReaderHealthService(
              probe: StubRfidReaderProbe(readerPresent));
          await reader.checkNow();
        }
        final dispenserService = MockDispenserHealthService();
        when(() => dispenserService.addListener(any())).thenReturn(null);
        when(() => dispenserService.removeListener(any())).thenReturn(null);
        when(() => dispenserService.currentHealth).thenReturn(dispenser);

        await tester.pumpWidget(createTestApp(
          child: MultiProvider(
            providers: [
              ChangeNotifierProvider<SyncProvider>.value(value: sync),
              ChangeNotifierProvider<SessionController>.value(value: session),
              ChangeNotifierProvider<MembersProvider>.value(value: members),
              if (reader != null)
                ChangeNotifierProvider<RfidReaderHealthService>.value(
                    value: reader),
              if (dispenser != null)
                ChangeNotifierProvider<DispenserHealthService>.value(
                    value: dispenserService),
            ],
            child: MainLayout(location: location, child: const SizedBox()),
          ),
        ));
        expect(find.byType(MemberBar), signedIn ? findsOneWidget : findsNothing);
        expect(find.byType(ClubBarHeader),
            signedIn ? findsNothing : findsOneWidget);
      }

      /// The pill says [label] on [fill], edged in [edge].
      void expectAlert(
          WidgetTester tester, String label, Color edge, Color fill) {
        final pill = tester
            .widget<Container>(find
                .ancestor(of: find.text(label), matching: find.byType(Container))
                .first)
            .decoration! as BoxDecoration;
        expect(pill.color, fill);
        expect((pill.border! as Border).top.color, edge);
        final text = tester.widget<Text>(find.text(label)).style!;
        expect(text.color, edge);
        expect(text.fontSize, AppFontSizes.lg);
        expect(text.fontWeight, FontWeight.w600);
      }

      testWidgets('backend offline', (tester) async {
        when(() => sync.connectionStatus).thenReturn(ConnectionStatus.offline);
        await pump(tester);
        expectAlert(tester, 'Offline', AppColors.danger, AppColors.dangerTint);
      });

      testWidgets('sync error', (tester) async {
        when(() => sync.connectionStatus).thenReturn(ConnectionStatus.error);
        await pump(tester);
        expectAlert(tester, 'Fehler', AppColors.warning, AppColors.warningTint);
      });

      testWidgets('reader offline', (tester) async {
        await pump(tester, readerPresent: false);
        expectAlert(
            tester, 'Scanner fehlt', AppColors.danger, AppColors.dangerTint);
        expect(find.text('Online'), findsOneWidget);
      });

      testWidgets('dispenser offline', (tester) async {
        await pump(tester,
            dispenser: DispenserHealth(
                status: 'ok',
                dispenser: 'offline',
                totalDispenses: 0,
                successful: 0,
                jams: 0,
                successRate: 1));
        expectAlert(tester, 'Fehler', AppColors.warning, AppColors.warningTint);
      });

      if (signedIn) {
        testWidgets('a tap in the bar counts as activity', (tester) async {
          await pump(tester);
          await tester.tapAt(const Offset(4, 4));
          verify(() => session.recordActivity()).called(1);
        });

        testWidgets('a long name yields; every control stays on the panel',
            (tester) async {
          // The widest the bar ever gets: all buttons and two alerts at once.
          RealApp.useProductionType();
          when(() => sync.connectionStatus)
              .thenReturn(ConnectionStatus.offline);
          await pump(tester, readerPresent: false, location: '/cart');
          expect(tester.takeException(), isNull);

          final name =
              tester.renderObject<RenderParagraph>(find.text(_longName));
          expect(name.didExceedMaxLines, isTrue, reason: 'it ellipsises');
          expect(name.size.width, greaterThan(100),
              reason: 'and still says who it is');

          final controls = [
            find.byKey(const Key('member-bar-purchases')),
            find.byKey(const Key('member-bar-back')),
            find.byKey(const Key('member-bar-logout')),
            for (final label in ['Scanner fehlt', 'Offline'])
              find
                  .ancestor(
                      of: find.text(label), matching: find.byType(Container))
                  .first,
          ];
          var right = 0.0;
          for (final control in controls) {
            final rect = tester.getRect(control);
            // Exactly: a pill that takes the height it is offered fills the
            // bar and touches the banner under it.
            expect(rect.height, 56, reason: '$control');
            expect(rect.width, greaterThanOrEqualTo(56), reason: '$control');
            expect(rect.left, greaterThanOrEqualTo(right), reason: '$control');
            right = rect.right;
          }
          expect(right, lessThan(1280 - 20));
          expect(
              tester.getSize(find.byKey(const Key('member-bar-details'))).height,
              greaterThanOrEqualTo(56));
        });

        testWidgets('Buchungen and Abmelden differ by word and by glyph',
            (tester) async {
          await pump(tester);
          String word(String key) => tester
              .widget<Text>(find.descendant(
                  of: find.byKey(Key(key)), matching: find.byType(Text)))
              .data!;
          IconData glyph(String key) => tester
              .widget<Icon>(find.descendant(
                  of: find.byKey(Key(key)), matching: find.byType(Icon)))
              .icon!;
          expect(word('member-bar-purchases'), 'Buchungen');
          expect(word('member-bar-logout'), 'Abmelden');
          expect(glyph('member-bar-purchases'),
              isNot(glyph('member-bar-logout')));
        });
      }
    });
  }

  testWidgets('the receipt has the brand bar although the member is still '
      'selected', (tester) async {
    final sync = MockSyncProvider();
    when(() => sync.connectionStatus).thenReturn(ConnectionStatus.online);
    when(() => sync.isSyncing).thenReturn(false);
    when(() => sync.pairingMismatch).thenReturn(false);
    when(() => sync.credentialExpired).thenReturn(false);
    final session = MockSessionController();
    when(() => session.showTimeoutWarning).thenReturn(false);
    await tester.pumpWidget(createTestApp(
      child: MultiProvider(
        providers: [
          ChangeNotifierProvider<SyncProvider>.value(value: sync),
          ChangeNotifierProvider<SessionController>.value(value: session),
          ChangeNotifierProvider<MembersProvider>.value(
              value: membersProviderWith(_member)),
        ],
        child: const MainLayout(
            location: '/confirmation/abc', child: SizedBox()),
      ),
    ));

    expect(find.byType(ClubBarHeader), findsOneWidget);
    expect(find.byType(MemberBar), findsNothing);
  });
}

const _longName = 'Maximiliane-Charlotte von Hohenberg-Lichtenstein';

const _member = MembersCacheData(
  id: 'member-1',
  cardUid: 'card-1',
  firstName: 'Maximiliane-Charlotte',
  lastName: 'von Hohenberg-Lichtenstein',
  preferredLanguage: 'de',
  isActive: 1,
  isSepaValid: 1,
  balanceCents: 1250,
  updatedAt: '2025-02-01T10:00:00Z',
);

MockMembersProvider membersProviderWith(MembersCacheData? member) {
  final members = MockMembersProvider();
  when(() => members.addListener(any())).thenReturn(null);
  when(() => members.removeListener(any())).thenReturn(null);
  when(() => members.selectedMember).thenReturn(member);
  when(() => members.memberDeckel).thenReturn(member?.balanceCents);
  return members;
}
