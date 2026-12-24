import 'package:flutter/material.dart';

import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/icon_family.dart';
import 'package:clubbar_terminal/utils/icon_registry.dart';

/// A product's icon on a round coaster, in the colour of its kind: drinks,
/// sauna or snacks (#1125 has the colours, #1127 the disc).
///
/// The disc is light in both palettes. The icons were drawn for a light
/// ground, and a dark glass on a dark tile was a smudge.
class CoasterDisc extends StatelessWidget {
  const CoasterDisc({
    super.key,
    required this.iconName,
    required this.size,
    this.iconSize,
    this.iconKey,
  });

  final String? iconName;

  /// Diameter of the disc.
  final double size;

  /// Edge of the icon; three quarters of the disc when not given.
  final double? iconSize;

  /// Names the icon's own box, for a caller that needs to know where it is.
  final Key? iconKey;

  static Color colorFor(String? iconName) =>
      switch (productIconFamily(iconName)) {
        ProductIconFamily.food => AppColors.coasterSnacks,
        ProductIconFamily.sauna => AppColors.coasterSauna,
        ProductIconFamily.beer ||
        ProductIconFamily.wine ||
        ProductIconFamily.cider ||
        ProductIconFamily.other =>
          AppColors.coasterDrinks,
      };

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: colorFor(iconName),
        ),
        child: KeyedSubtree(
          key: iconKey,
          child: getProductIcon(iconName, size: iconSize ?? size * 0.74),
        ),
      );
}
