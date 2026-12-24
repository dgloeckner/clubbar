import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/controllers/checkout_action.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/l10n/terminal_error_messages.dart';
import 'package:clubbar_terminal/models/cart_item.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/formatters.dart';
import 'package:clubbar_terminal/widgets/cart_flight.dart';
import 'package:clubbar_terminal/widgets/checkout_button.dart';
import 'package:clubbar_terminal/widgets/coaster_disc.dart';
import 'package:clubbar_terminal/widgets/credit_limit_banner.dart';
import 'package:clubbar_terminal/widgets/error_banner.dart';
import 'package:clubbar_terminal/widgets/loading_overlay.dart';
import 'package:clubbar_terminal/widgets/removable_list.dart';
import 'package:clubbar_terminal/widgets/scroll_more_hint.dart';

class ShoppingCartScreen extends StatelessWidget {
  const ShoppingCartScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Consumer2<CartProvider, MembersProvider>(
      builder: (context, cartProvider, membersProvider, child) {
        final selectedMember = membersProvider.selectedMember;
        final locale = selectedMember?.preferredLanguage ?? 'de';

        final totalCents = cartProvider.items.fold<int>(
          0,
          (sum, item) => sum + (item.priceCents * item.quantity),
        );
        final currentDeckel = membersProvider.memberDeckel ?? 0;

        // Credit limit (UC-T11 E3, UC-T12). Same verdict the service enforces
        // at checkout, computed here so the member sees the ceiling *before*
        // they tap Buy rather than being refused afterwards. Evaluated above
        // the empty-cart branch too: a member who is already over the limit
        // needs to know that with an empty cart, not after filling one.
        final limitCheck =
            context.read<ConfigService>().creditLimitPolicy.evaluate(
                  // This member's own ceiling where they have one, the club's
                  // where they do not (ADR-0047). Resolved through the policy,
                  // never read raw, so this banner and the service-side
                  // refusal cannot disagree about the line.
                  memberLimitCents: selectedMember?.creditLimitCents,
                  currentBalanceCents: currentDeckel,
                  cartTotalCents: totalCents,
                );

        if (cartProvider.items.isEmpty) {
          return Column(
            children: [
              CreditLimitBanner(check: limitCheck, locale: locale),
              Expanded(
                child: Center(
                  child: Text(
                    l10n.cartEmpty,
                    style: TextStyle(
                      color: AppColors.inkSecondary,
                      fontSize: AppFontSizes.lg,
                    ),
                  ),
                ),
              ),
            ],
          );
        }

        // Name, quantity and line total: one size, one weight.
        final numbers = TextStyle(
          color: AppColors.ink,
          fontSize: AppFontSizes.cartLine,
          fontFamily: AppFonts.condensed,
          fontFeatures: AppFonts.tabularFigures,
          fontWeight: FontWeight.w700,
        );

        // While checkout runs the cart must not be edited or re-submitted
        final isCheckoutInFlight = cartProvider.isLoading;

        return Column(
          children: [
            // Quiet, dismissible acknowledgement of a cancelled checkout.
            // Genuine failures never reach here — they are cleared as soon as
            // their modal is shown.
            if (cartProvider.lastError != null)
              ErrorBanner(
                message: cartProvider.lastError!.message(l10n),
                onDismiss: cartProvider.clearError,
              ),

            // Standing notice while the tab is at or over the limit — renders
            // nothing below the warning band.
            CreditLimitBanner(check: limitCheck, locale: locale),

            // Item list — frozen while a checkout is in flight, otherwise the
            // cart could be mutated after the transactions were computed. The
            // overlay makes that freeze visible, rather than letting the
            // quantity and remove buttons silently swallow taps. It covers
            // only the list because the one control outside it, the checkout
            // button, states its own in-flight condition.
            //
            // [ScrollMoreHint]: a line below the fold read as missing from the
            // cart, with the total still counting it.
            Expanded(
              child: ScrollMoreHint(
                child: LoadingOverlay(
                  isLoading: isCheckoutInFlight,
                  // A removed line leaves rather than blinking out (#921):
                  // it slides out to the left while the rows below close the
                  // gap. `removeItem`/`decreaseItem` are still called
                  // synchronously on the tap; the row plays out from a
                  // snapshot the list took of it.
                  child: RemovableList<CartItem>(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.screenMargin,
                      vertical: AppSpacing.xs,
                    ),
                    items: cartProvider.items,
                    keyOf: (item) => item.productId,
                    itemBuilder: (context, item) {
                      final unitPriceFormatted = formatPrice(item.priceCents, locale);
                      final lineTotalFormatted = formatPrice(item.priceCents * item.quantity, locale);

                      return Container(
                        margin: const EdgeInsets.only(bottom: AppSpacing.md),
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.lg,
                          vertical: AppSpacing.md,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: BorderRadius.circular(AppBorderRadius.lg),
                          border: Border.all(
                            color: AppColors.border,
                            width: 1,
                          ),
                        ),
                        child: Row(
                          children: [
                            CoasterDisc(iconName: item.iconName, size: 64),
                            const SizedBox(width: AppSpacing.lg),

                            // Name and price per unit
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    // Name, then size — the same string the
                                    // receipt and the statements print
                                    // (ADR-0056).
                                    item.label(item.language),
                                    style: numbers.copyWith(height: 1.15),
                                  ),
                                  Text(
                                    l10n.cartEachPrice(unitPriceFormatted),
                                    style: TextStyle(
                                      color: AppColors.inkSecondary,
                                      fontSize: AppFontSizes.cartUnitPrice,
                                      fontWeight: FontWeight.w500,
                                      height: 1.2,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: AppSpacing.md),

                            // Minus — matches the product tile's '−'
                            // (decreaseItem removes the line at quantity 1
                            // instead of no-op'ing; issue #36). The bin
                            // remains the explicit remove-all.
                            _LineButton(
                              key: ValueKey('cart-minus-${item.productId}'),
                              icon: Icons.remove,
                              onTap: () =>
                                  cartProvider.decreaseItem(item.productId),
                            ),

                            // The digit bounces when it changes (#921). The
                            // line total beside it deliberately does not: two
                            // moving numbers on one row fight, and the
                            // quantity is the one the member just changed.
                            SizedBox(
                              width: 68,
                              child: PopOnChange(
                                value: item.quantity,
                                child: Text(
                                  '${item.quantity}',
                                  textAlign: TextAlign.center,
                                  maxLines: 1,
                                  style: numbers,
                                ),
                              ),
                            ),

                            _LineButton(
                              key: ValueKey('cart-plus-${item.productId}'),
                              icon: Icons.add,
                              onTap: () => cartProvider.updateQuantity(
                                item.productId,
                                item.quantity + 1,
                              ),
                            ),

                            // At least this wide, so the totals of a cart line
                            // up; a four-digit one takes the room it needs.
                            ConstrainedBox(
                              constraints: const BoxConstraints(minWidth: 160),
                              child: Text(
                                lineTotalFormatted,
                                textAlign: TextAlign.right,
                                maxLines: 1,
                                style: numbers,
                              ),
                            ),
                            const SizedBox(width: AppSpacing.xl),

                            // The one danger-coloured control of the line, with
                            // the line total between it and the stepper.
                            _LineButton(
                              key: ValueKey('cart-delete-${item.productId}'),
                              icon: Icons.delete_outline,
                              color: AppColors.danger,
                              onTap: () =>
                                  cartProvider.removeItem(item.productId),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),

            // Total section (sticky bottom)
            Container(
              decoration: BoxDecoration(
                color: AppColors.bar,
                border: Border(top: BorderSide(color: AppColors.border)),
              ),
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.screenMargin,
                AppSpacing.md,
                AppSpacing.screenMargin,
                AppSpacing.screenMargin,
              ),
              child: Column(
                children: [
                  // The total and nothing beside it (#1123, decision 3): what
                  // the tab will be stands on the receipt, once it is true.
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          l10n.cartTotal,
                          style: TextStyle(
                            color: AppColors.inkSecondary,
                            fontSize: AppFontSizes.xxxl,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      Text(
                        formatPrice(totalCents, locale),
                        key: const Key('cart-total'),
                        style: TextStyle(
                          color: AppColors.ink,
                          fontSize: AppFontSizes.cartTotal,
                          fontFamily: AppFonts.condensed,
                          fontFeatures: AppFonts.tabularFigures,
                          fontWeight: FontWeight.w700,
                          height: 1.15,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.sm),

                  // Checkout button — disabled while a checkout is in flight so
                  // a double-tap cannot create duplicate transactions.
                  CheckoutButton(
                    isLoading: isCheckoutInFlight,
                    isBlockedByLimit: limitCheck.blocksCheckout,
                    isBlockedByCredential:
                        context.watch<SyncProvider>().credentialExpired,
                    onPressed: () => runCheckout(context),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

/// A 64 px button of a cart line.
///
/// Neutral, on the line's own surface: minus was dark red and plus dark green,
/// which made the row's two ordinary controls its loudest and put a second red
/// beside the bin (#1128).
class _LineButton extends StatelessWidget {
  const _LineButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.color,
  });

  final IconData icon;
  final VoidCallback onTap;

  /// The glyph's colour; ink when not given.
  final Color? color;

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: onTap,
        child: Container(
          width: 64,
          height: 64,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(AppBorderRadius.lg),
            border: Border.all(color: AppColors.borderStrong),
          ),
          child: Icon(icon, color: color ?? AppColors.ink, size: 32),
        ),
      );
}
