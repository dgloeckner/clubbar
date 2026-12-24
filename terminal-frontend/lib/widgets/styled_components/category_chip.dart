import 'package:flutter/material.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/icon_registry.dart';

class CategoryChip extends StatelessWidget {
  final CategoriesCacheData category;
  final String categoryName;
  final bool selected;
  final VoidCallback onSelected;

  const CategoryChip({
    super.key,
    required this.category,
    required this.categoryName,
    required this.selected,
    required this.onSelected,
  });

  /// The row's height, pinned: it is a fixed band above the product grid.
  static const double height = 60;

  @override
  Widget build(BuildContext context) {
    final backgroundColor = selected
        ? AppColors.activeChip
        : AppColors.surface;
    final textColor = selected
        ? AppColors.onActiveChip
        : AppColors.inkSecondary;

    return GestureDetector(
      onTap: onSelected,
      child: AnimatedContainer(
        duration: AppAnimations.normal,
        height: height,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        decoration: BoxDecoration(
          color: backgroundColor,
          borderRadius: BorderRadius.circular(AppBorderRadius.lg),
          border: Border.all(
            color: selected ? AppColors.activeChip : AppColors.borderStrong,
            width: 1,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            getCategoryIcon(
              category.iconName,
              size: 34,
            ),
            const SizedBox(width: AppSpacing.sm),
            // Issue #30: a long German category name ("Alkoholfreie Getränke")
            // used to push the row past its chip. The bar scrolls rather than
            // squeezing, so this is only the backstop for the case where the
            // chip is genuinely narrower than its label.
            Flexible(
              child: Text(
                categoryName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: textColor,
                  fontSize: AppFontSizes.xl,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
