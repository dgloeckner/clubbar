import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/models/failed_sale.dart';
import 'package:clubbar_terminal/services/sync_service.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/credential_expired_banner.dart';
import 'package:clubbar_terminal/widgets/dispenser_error_dialog.dart';
import 'package:clubbar_terminal/widgets/error_modal.dart';
import 'package:clubbar_terminal/widgets/failed_sales_banner.dart';
import 'package:clubbar_terminal/widgets/member_details_modal.dart';
import 'package:clubbar_terminal/widgets/status_info_modal.dart';

import '../support/real_app.dart';
import '../test_helpers.dart';

/// What every sheet and dialog owes the finger and the eye (#1130), measured
/// over the real app at the production type scale on the 1280x800 panel.
///
/// Swept rather than listed: a button or a line of text added to one of them
/// later is held to the same two floors without anybody remembering to.
void main() {
  setUpAll(loadRealFonts);
  setUp(RealApp.useProductionType);

  final surfaces = <String, void Function(BuildContext)>{
    'the member sheet': showMemberDetailsModal,
    'the status sheet': showStatusInfoModal,
    'the error dialog': (context) =>
        showErrorModal(context, 'Bitte versuche es noch einmal.', onRetry: () {}),
    'the dispenser dialog': (context) =>
        DispenserErrorDialog.show(context, DispenserErrorType.offline),
    'the credential dialog': (context) =>
        showCredentialExpiredModal(context, CredentialRefusalReason.expired),
    'the failed sales': (context) => showFailedSalesModal(context, [
          FailedSale(
            transactionId: 't',
            memberId: 'm',
            reason: null,
            memberName: 'Jane Smith',
            amountCents: 350,
            occurredAt: DateTime(2026, 8, 28, 19, 12),
          ),
        ]),
  };

  for (final surface in surfaces.entries) {
    testWidgets('${surface.key}: 56 px to touch, and no text below the scale',
        (tester) async {
      final app = await RealApp.start(tester);
      await app.signIn();
      surface.value(app.shell);
      await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 100)));
      await app.frames(5);
      expect(tester.takeException(), isNull);

      final sheet = find.byWidgetPredicate(
          (w) => w is AlertDialog || w is Dialog || w is BottomSheet).last;
      expect(sheet, findsOneWidget);
      final bounds = tester.getRect(sheet);
      expect(bounds.top, greaterThanOrEqualTo(0));
      expect(bounds.bottom, lessThanOrEqualTo(800));

      final touchable = find.descendant(
        of: sheet,
        matching: find.byWidgetPredicate((w) =>
            w is ButtonStyleButton ||
            w is IconButton ||
            w is GestureDetector && w.onTap != null ||
            w is InkWell && w.onTap != null),
      );
      expect(touchable, findsWidgets);
      for (final element in touchable.evaluate()) {
        expect(element.size!.height, greaterThanOrEqualTo(56),
            reason: '${element.widget}');
        expect(element.size!.width, greaterThanOrEqualTo(56),
            reason: '${element.widget}');
      }

      for (final text in tester.widgetList<RichText>(
          find.descendant(of: sheet, matching: find.byType(RichText)))) {
        // An icon is a RichText of its own font.
        if (text.text.style?.fontFamily == 'MaterialIcons') continue;
        expect(text.text.style!.fontSize, greaterThanOrEqualTo(AppFontSizes.xs),
            reason: text.text.toPlainText());
      }

      Navigator.of(tester.element(sheet)).pop();
      await app.frames(5);
      await app.stop();
    });
  }
}
