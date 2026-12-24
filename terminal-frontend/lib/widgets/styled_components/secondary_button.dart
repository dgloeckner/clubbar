import 'package:flutter/material.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';

/// The app's established secondary-action style — surface fill, a findable
/// edge, ink label — extracted from [cart_summary_bar]'s
/// `_ViewCartButton` for its second use on the checkout receipt (#295).
class SecondaryButton extends StatelessWidget {
  const SecondaryButton({
    required this.label,
    required this.onPressed,
    this.icon,
    this.count,
    this.height = 56.0,
    super.key,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;

  /// Shown in a badge after the label.
  final int? count;
  final double height;

  /// Wide enough for two digits, so the button keeps its width until a cart
  /// holds a hundred items.
  static const double _badgeSize = 38;

  @override
  Widget build(BuildContext context) {
    final borderRadius = BorderRadius.circular(AppBorderRadius.lg);

    return Material(
      color: Colors.transparent,
      borderRadius: borderRadius,
      child: InkWell(
        onTap: onPressed,
        borderRadius: borderRadius,
        child: Opacity(
          opacity: onPressed == null ? 0.4 : 1.0,
          child: Container(
            height: height,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            decoration: BoxDecoration(
              color: AppColors.surface,
              border: Border.all(
                color: AppColors.borderStrong,
                width: 1,
              ),
              borderRadius: borderRadius,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[
                  Icon(icon, color: AppColors.ink, size: 24),
                  const SizedBox(width: 8),
                ],
                Text(
                  label,
                  style: TextStyle(
                    color: AppColors.ink,
                    fontSize: AppFontSizes.lg,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                if (count != null) ...[
                  const SizedBox(width: AppSpacing.md),
                  Container(
                    height: _badgeSize,
                    constraints: const BoxConstraints(minWidth: _badgeSize),
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppColors.activeChip,
                      borderRadius: BorderRadius.circular(_badgeSize / 2),
                    ),
                    child: Text(
                      '$count',
                      style: TextStyle(
                        color: AppColors.onActiveChip,
                        fontFamily: AppFonts.condensed,
                        fontFeatures: AppFonts.tabularFigures,
                        fontSize: AppFontSizes.lg,
                        fontWeight: FontWeight.w700,
                        height: 1.0,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
