import 'package:flutter/material.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';

/// Height of the controls in the bar at the bottom of the screen, here and on
/// the button beside this one.
const double kBottomBarButtonHeight = 72;

/// Checkout button with press feedback, an in-flight state and two blocked
/// states.
///
/// While [isLoading] is true the button is non-interactive (no [onPressed] on
/// the [InkWell]) and shows a spinner plus a "processing" label, so a member
/// cannot tap it a second time during the async checkout.
///
/// While [isBlockedByLimit] is true it is greyed out and says so (UC-T12). A
/// tooltip would be the desktop answer; on a touch terminal nobody hovers, so
/// the reason goes in the label — and in the banner above the cart.
///
/// While [isBlockedByCredential] is true the terminal's token has expired and
/// nothing it records can reach the backend, so selling is stopped outright
/// (#395). It outranks the credit-limit block: a member being over their limit
/// is a decision about one sale, while an expired credential means no sale can
/// be banked at all, and that is the reason worth showing.
///
/// Shared by the cart screen and the product grid's [CartSummaryBar] (issue
/// #34): the same control must state the same conditions wherever checkout is
/// offered.
class CheckoutButton extends StatelessWidget {
  const CheckoutButton({
    required this.isLoading,
    required this.isBlockedByLimit,
    required this.onPressed,
    this.isBlockedByCredential = false,
    this.isEmpty = false,
    super.key = const Key('checkout-button'),
  });

  /// Nothing to pay for: the summary bar is shown on an empty cart too, and
  /// its checkout is inert until the first item. Same label, greyed — the
  /// member is not being refused anything, so no reason is stated.
  final bool isEmpty;

  final bool isLoading;
  final bool isBlockedByLimit;
  final bool isBlockedByCredential;
  final Future<void> Function() onPressed;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final borderRadius = BorderRadius.circular(AppBorderRadius.lg);
    // Resolved once: background, foreground and label always describe the
    // same state, so they cannot drift apart as states are added.
    final (background, foreground, label) = switch (this) {
      _ when isBlockedByCredential => (
          AppColors.disabledFill,
          AppColors.inkSecondary,
          l10n.credentialExpiredCheckoutBlocked,
        ),
      _ when isBlockedByLimit => (
          AppColors.disabledFill,
          AppColors.inkSecondary,
          l10n.checkoutBlockedByLimit,
        ),
      _ when isLoading => (
          AppColors.accent,
          AppColors.onAccent,
          l10n.checkoutProcessing,
        ),
      _ when isEmpty => (
          AppColors.disabledFill,
          AppColors.inkSecondary,
          l10n.checkout,
        ),
      _ => (AppColors.accent, AppColors.onAccent, l10n.checkout),
    };

    return Material(
      color: background,
      borderRadius: borderRadius,
      child: InkWell(
        onTap: isLoading || isEmpty || isBlockedByLimit || isBlockedByCredential
            ? null
            : onPressed,
        borderRadius: borderRadius,
        child: SizedBox(
          height: kBottomBarButtonHeight,
          child: Center(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (isLoading)
                  SizedBox(
                    width: 24,
                    height: 24,
                    child: CircularProgressIndicator(
                      strokeWidth: 3,
                      valueColor: AlwaysStoppedAnimation<Color>(AppColors.onAccent),
                    ),
                  )
                else
                  Icon(
                    isBlockedByCredential
                        ? Icons.lock_clock
                        : isBlockedByLimit
                            ? Icons.block
                            : Icons.check,
                    color: foreground,
                    size: 24,
                  ),
                const SizedBox(width: 8),
                // Flexible, because this button is no longer always the full
                // width of the screen: on the product grid's summary bar it
                // shares a row. A clipped label would hide the very state the
                // button exists to state, so it ellipsises instead.
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: foreground,
                      fontSize: AppFontSizes.xl,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
