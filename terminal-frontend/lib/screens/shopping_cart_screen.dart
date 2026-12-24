import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/controllers/checkout_action.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/l10n/terminal_error_messages.dart';
import 'package:clubbar_terminal/models/cart_item.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/providers/cart_provider.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/formatters.dart';
import 'package:clubbar_terminal/utils/icon_registry.dart';
import 'package:clubbar_terminal/widgets/cart_flight.dart';
import 'package:clubbar_terminal/widgets/checkout_button.dart';
import 'package:clubbar_terminal/widgets/credit_limit_banner.dart';
import 'package:clubbar_terminal/widgets/error_banner.dart';
import 'package:clubbar_terminal/widgets/loading_overlay.dart';
import 'package:clubbar_terminal/widgets/member_bar.dart';
import 'package:clubbar_terminal/widgets/removable_list.dart';
import 'package:clubbar_terminal/widgets/scroll_more_hint.dart';

class ShoppingCartScreen extends StatelessWidget {
  const ShoppingCartScreen({super.key});

  static const double _horizontalPadding = 16.0;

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
              // Member bar with back button
              if (selectedMember != null)
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: _horizontalPadding,
                    vertical: AppSpacing.sm,
                  ),
                  child: MemberBar(
                    member: selectedMember,
                    deckelCents: membersProvider.memberDeckel,
                    showBackButton: true,
                    onBackPressed: () => context.go('/products'),
                    onLogoutPressed: () {
                      // ADR-0027: all session ends go through endSession(),
                      // which refuses to run mid-checkout (rule 7).
                      if (context.read<SessionController>().endSession()) {
                        context.go('/idle');
                      }
                    },
                  ),
                ),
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

        // Balance preview after this cart (Deckel + cart total).
        final newBalanceCents = limitCheck.projectedBalanceCents;

        // While checkout runs the cart must not be edited or re-submitted
        final isCheckoutInFlight = cartProvider.isLoading;

        return Column(
          children: [
            // Member bar with back button
            if (selectedMember != null)
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: _horizontalPadding,
                  vertical: AppSpacing.sm,
                ),
                child: MemberBar(
                  member: selectedMember,
                  deckelCents: membersProvider.memberDeckel,
                  showBackButton: true,
                  onBackPressed: () => context.go('/products'),
                  onLogoutPressed: () {
                    // ADR-0027 rule 8: all session ends go through
                    // endSession() — it also refuses to run mid-checkout.
                    if (context.read<SessionController>().endSession()) {
                      context.go('/idle');
                    }
                  },
                ),
              ),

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
                    padding: const EdgeInsets.all(AppSpacing.lg),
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
                            // Icon
                            getProductIcon(
                              item.iconName,
                              size: 48,
                            ),
                            const SizedBox(width: AppSpacing.md),

                            // Name and price per unit
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  // The line's headline, a step above its
                                  // line total — the same reading order the
                                  // grid tile has since product names went up
                                  // there (member feedback: too small). The
                                  // row is not height-critical the way the
                                  // grid is; this list scrolls.
                                  Text(
                                    // Name, then size — the same string the
                                    // receipt and the statements print
                                    // (ADR-0056).
                                    item.label(item.language),
                                    style: TextStyle(
                                      color: AppColors.ink,
                                      fontSize: AppFontSizes.xxl,
                                      fontFamily: AppFonts.condensed,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    l10n.cartEachPrice(unitPriceFormatted),
                                    style: TextStyle(
                                      color: AppColors.inkSecondary,
                                      fontSize: AppFontSizes.base,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ],
                              ),
                            ),

                            // Quantity controls
                            Row(
                              children: [
                                // Minus button — matches the product tile's '−'
                                // (decreaseItem removes the line at quantity 1
                                // instead of no-op'ing; issue #36). The trash
                                // button remains the explicit remove-all.
                                GestureDetector(
                                  onTap: () =>
                                      cartProvider.decreaseItem(item.productId),
                                  child: Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: AppColors.well,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    // White, not #ef4444: red-on-dark-red was
                                    // 2.7:1 and read as a flat coloured square
                                    // under bar lighting (#41). The fill still
                                    // carries the "remove" meaning.
                                    child: Center(
                                      child: Text(
                                        '−',
                                        style: TextStyle(
                                          color: AppColors.ink,
                                          fontSize: 28,
                                          fontFamily: AppFonts.condensed,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),

                                // Quantity
                                // The digit bounces when it changes (#921).
                                // The line total beside it deliberately does
                                // not: two moving numbers on one row fight,
                                // and the quantity is the one the member just
                                // changed.
                                SizedBox(
                                  width: 48,
                                  child: PopOnChange(
                                    value: item.quantity,
                                    child: Text(
                                      '${item.quantity}',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        color: AppColors.ink,
                                        fontFamily: AppFonts.condensed,
                                        fontFeatures: AppFonts.tabularFigures,
                                        fontSize: AppFontSizes.xl,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ),

                                // Plus button
                                GestureDetector(
                                  onTap: () {
                                    cartProvider.updateQuantity(
                                      item.productId,
                                      item.quantity + 1,
                                    );
                                  },
                                  child: Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: AppColors.well,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    // White for the same reason as '−' (#41):
                                    // #22c55e on #166534 was 3.1:1.
                                    child: Center(
                                      child: Text(
                                        '+',
                                        style: TextStyle(
                                          color: AppColors.ink,
                                          fontSize: 28,
                                          fontFamily: AppFonts.condensed,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),

                            const SizedBox(width: AppSpacing.lg),

                            // Line total
                            SizedBox(
                              width: 90,
                              child: Text(
                                lineTotalFormatted,
                                textAlign: TextAlign.right,
                                style: TextStyle(
                                  color: AppColors.ink,
                                  fontFamily: AppFonts.condensed,
                                  fontFeatures: AppFonts.tabularFigures,
                                  fontSize: AppFontSizes.xl,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ),

                            const SizedBox(width: AppSpacing.md),

                            // Delete button
                            GestureDetector(
                              onTap: () => cartProvider.removeItem(item.productId),
                              child: Container(
                                width: 44,
                                height: 44,
                                decoration: BoxDecoration(
                                  color: AppColors.surface,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: AppColors.danger,
                                    width: 1,
                                  ),
                                ),
                                child: Center(
                                  child: Icon(
                                    Icons.delete_outline,
                                    color: AppColors.danger,
                                    size: 28,
                                  ),
                                ),
                              ),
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
                color: AppColors.surface,
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(AppBorderRadius.lg),
                  topRight: Radius.circular(AppBorderRadius.lg),
                ),
                border: Border.all(
                  color: AppColors.border,
                  width: 1,
                ),
              ),
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                children: [
                  // Summe row
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l10n.cartTotal,
                              style: TextStyle(
                                color: AppColors.inkSecondary,
                                fontSize: AppFontSizes.xxl,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              formatNewBalance(newBalanceCents, l10n, locale),
                              style: TextStyle(
                                color: balanceColor(
                                  newBalanceCents,
                                  // The same verdict the banner and the Buy
                                  // button read, so the number cannot call a
                                  // tab ordinary while they call it close.
                                  warnAtCents: limitCheck.warnAtCentsOrNull,
                                ),
                                fontSize: AppFontSizes.xl,
                                fontWeight: FontWeight.w500,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                      Text(
                        formatPrice(totalCents, locale),
                        style: TextStyle(
                          color: AppColors.ink,
                          fontSize: 48,
                          fontFamily: AppFonts.condensed,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.lg),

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
