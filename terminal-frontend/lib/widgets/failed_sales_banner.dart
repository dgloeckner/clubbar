import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/app/kiosk_scroll_behavior.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/models/failed_sale.dart';
import 'package:clubbar_terminal/providers/quarantine_provider.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/formatters.dart';

/// Persistent warning shown while any sale sits in quarantine.
///
/// It cannot be dismissed: a quarantined sale is money the club will never
/// collect unless a human acts, and it stays that way until an admin clears it
/// from the backend (issue #152). Tapping it opens the list staff report from.
class FailedSalesBanner extends StatelessWidget {
  const FailedSalesBanner({super.key});

  @override
  Widget build(BuildContext context) {
    // Nullable lookup: screens and tests that never wire a quarantine simply
    // have nothing to warn about.
    final quarantine = context.watch<QuarantineProvider?>();
    if (quarantine == null || !quarantine.hasFailedSales) {
      return const SizedBox.shrink();
    }

    final l10n = AppLocalizations.of(context)!;
    final count = quarantine.failedSales.length;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        key: const Key('failed-sales-banner'),
        onTap: () => showFailedSalesModal(context, quarantine.failedSales),
        child: Container(
          width: double.infinity,
          constraints: const BoxConstraints(minHeight: 56),
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.lg,
            vertical: AppSpacing.md,
          ),
          color: AppColors.dangerFill,
          child: Row(
            children: [
              Icon(
                Icons.warning_amber_rounded,
                color: AppColors.onDangerFill,
                size: 28,
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Text(
                  l10n.failedSalesWarning(count),
                  style: TextStyle(
                    color: AppColors.onDangerFill,
                    fontSize: AppFontSizes.lg,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The failed-sales screen: every quarantined sale with who bought, how much
/// and when — the three things an admin needs to book it by hand.
void showFailedSalesModal(BuildContext context, List<FailedSale> sales) {
  showDialog(
    context: context,
    builder: (context) => _FailedSalesDialog(sales: sales),
  );
}

class _FailedSalesDialog extends StatelessWidget {
  final List<FailedSale> sales;

  const _FailedSalesDialog({required this.sales});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).languageCode;

    return AlertDialog(
      key: const Key('failed-sales-dialog'),
      title: Text(l10n.failedSalesTitle),
      content: SizedBox(
        width: 760,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.failedSalesInstruction,
            ),
            const SizedBox(height: AppSpacing.lg),
            Flexible(
              child: ListView.separated(
                shrinkWrap: true,
                // The rows have no padding of their own, and the kiosk's
                // always-visible thumb is painted over the list's end edge:
                // without this it sat on top of the amounts.
                padding: const EdgeInsetsDirectional.only(
                  end: KioskScrollBehavior.thumbGutter,
                ),
                itemCount: sales.length,
                separatorBuilder: (_, _) =>
                    Divider(color: AppColors.border),
                itemBuilder: (context, index) {
                  final sale = sales[index];
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      sale.memberName ?? l10n.failedSalesUnknownMember,
                      style: TextStyle(
                        color: AppColors.ink,
                        fontSize: AppFontSizes.xl,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    subtitle: Text(
                      formatDateTime(sale.occurredAt, locale),
                      style: TextStyle(
                        color: AppColors.inkSecondary,
                        fontSize: AppFontSizes.base,
                      ),
                    ),
                    trailing: Text(
                      formatPrice(sale.amountCents, locale),
                      style: TextStyle(
                        color: AppColors.ink,
                        fontFamily: AppFonts.condensed,
                        fontFeatures: AppFonts.tabularFigures,
                        fontSize: AppFontSizes.xxl,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.dismiss),
        ),
      ],
    );
  }
}
