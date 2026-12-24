import 'package:flutter/material.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/formatters.dart';
import 'package:clubbar_terminal/widgets/cart_flight.dart';
import 'package:clubbar_terminal/widgets/checkout_button.dart';
import 'package:clubbar_terminal/widgets/counting_amount.dart';
import 'package:clubbar_terminal/widgets/styled_components/secondary_button.dart';

/// Sticky bottom bar on the product grid: what the cart costs so far, and the
/// way to pay for it (issue #34).
///
/// The grid used to show an item *count* and nothing else, so the amount a
/// member was about to spend — the one number that matters on a tab — lived
/// one screen away, behind a mandatory interstitial that offered no editing
/// the tiles do not already have. The bar puts the running total where the
/// tapping happens and takes a 2-beer purchase from 4 taps to 3.
///
/// [onViewCart] keeps the cart screen one tap away for what the grid genuinely
/// cannot do: removing a line outright, and seeing the whole order at once.
class CartSummaryBar extends StatelessWidget {
  const CartSummaryBar({
    required this.totalCents,
    required this.locale,
    required this.itemCount,
    required this.isCheckoutInFlight,
    required this.isBlockedByLimit,
    required this.onCheckout,
    this.isBlockedByCredential = false,
    required this.onViewCart,
    this.totalKey,
    this.landingSignal,
    super.key = const Key('cart-summary-bar'),
  });

  /// What the cart costs right now.
  final int totalCents;

  final String locale;

  /// How many items are in it, counted on the cart button.
  final int itemCount;

  /// The bar is shown on an empty cart too, so the grid's height never depends
  /// on the cart. With nothing in it there is nothing to review or pay for, so
  /// both buttons are inert.
  bool get isCartEmpty => itemCount == 0;

  /// While true the cart must not be edited or re-submitted; both buttons are
  /// inert and the checkout button says why.
  final bool isCheckoutInFlight;

  final bool isBlockedByLimit;

  /// The terminal's own credential has expired, so nothing rung up here can be
  /// banked (#395). Stops checkout outright, ahead of the credit-limit block.
  final bool isBlockedByCredential;

  final Future<void> Function() onCheckout;

  final VoidCallback onViewCart;

  /// Key on the total, so the screen can read *where* it is and fly a
  /// product's icon into it (#921). Resolved at tap time rather than cached:
  /// the bar moves down the screen whenever a banner appears above it.
  final GlobalKey? totalKey;

  /// Fires when a fly-to-cart sprite arrives; the total pops. Null — which is
  /// every caller that has not wired a flight — means no ticker at all.
  final Listenable? landingSignal;

  static const double _buttonHeight = kBottomBarButtonHeight;

  /// The bar's height, pinned: it is a fixed band under the product grid, and
  /// whatever it takes the grid does not have.
  static const double height = 96;

  static const double _totalFontSize = 52;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Container(
      height: height,
      decoration: BoxDecoration(
        color: AppColors.bar,
        border: Border(top: BorderSide(color: AppColors.border)),
      ),
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screenMargin),
      child: Row(
        children: [
          // Running total: label and amount, nothing else. The projected tab
          // used to sit under the label, and on a kiosk it was ellipsised to
          // "Neuer offener Betrag: …" — a line nobody could read. A member who
          // wants it can add the Deckel in the member bar to this total, and
          // the cart screen still shows it in full.
          Expanded(
            flex: 5,
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.cartTotal,
                    style: TextStyle(
                      color: AppColors.inkSecondary,
                      fontSize: AppFontSizes.xxl,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.md),
                // The total counts to its new value rather than jumping
                // (#921), and pops when an icon lands in it. It is the one
                // number a member watches while they tap, so it is worth the
                // 250 ms; the cart screen's own total still jumps, because
                // that screen is one tap from checkout and a moving number
                // there is noise.
                KeyedSubtree(
                  key: totalKey,
                  child: PopOnSignal(
                    signal: landingSignal,
                    child: CountingAmount(
                      cents: totalCents,
                      format: (cents) => formatPrice(cents, locale),
                      textKey: const Key('cart-summary-total'),
                      style: TextStyle(
                        color: AppColors.ink,
                        fontSize: _totalFontSize,
                        // The bar pins its height; the figure does not need
                        // the leading a line of running text does.
                        height: 1.0,
                        fontFamily: AppFonts.condensed,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.lg),

          // Secondary: review and edit. Deliberately quieter than checkout —
          // most purchases never need it.
          _ViewCartButton(
            itemCount: itemCount,
            onPressed: isCheckoutInFlight || isCartEmpty ? null : onViewCart,
          ),
          const SizedBox(width: AppSpacing.md),

          // Primary. Same control as on the cart screen, same three states.
          // Flexed rather than pinned to a width: the label is translated and
          // the terminal's font sizes are configurable, so a fixed box would
          // clip "Wird verarbeitet…" on someone's kiosk.
          Expanded(
            flex: 4,
            child: CheckoutButton(
              isLoading: isCheckoutInFlight,
              isEmpty: isCartEmpty,
              isBlockedByLimit: isBlockedByLimit,
              isBlockedByCredential: isBlockedByCredential,
              onPressed: onCheckout,
            ),
          ),
        ],
      ),
    );
  }
}

/// Outlined counterpart to [CheckoutButton] — same height, no fill, so the
/// green button keeps the eye.
class _ViewCartButton extends StatelessWidget {
  const _ViewCartButton({required this.itemCount, required this.onPressed});

  final int itemCount;

  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return SecondaryButton(
      key: const Key('view-cart-button'),
      // Not the cart glyph: a list is what this button actually opens — the
      // order, itemised — so the icon says that instead.
      icon: Icons.list_alt,
      label: l10n.viewCart,
      // Zero included: a badge that appeared with the first item would push
      // the pay button aside at exactly that tap.
      count: itemCount,
      height: CartSummaryBar._buttonHeight,
      onPressed: onPressed,
    );
  }
}
