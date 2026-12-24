import 'package:flutter/material.dart';

import 'package:clubbar_terminal/utils/design_tokens.dart';

/// The least a button may measure in either direction (#1130).
const Size _touchTarget = Size(56, 56);

/// The terminal's [ThemeData] (#301).
///
/// Before this, every visible control was hand-painted except where one
/// wasn't — a bare [ElevatedButton] (the partial-dispense confirm button)
/// rendered in default Material 3 seed colors that matched nothing else in
/// the app. Central component themes make a bare Material widget correct by
/// construction instead of relying on every call site remembering to style
/// itself.
///
/// A function rather than a top-level constant: [AppFontSizes] steps are
/// mutable (a deployment overrides them from `config.json`) and [AppColors]
/// answers for whichever palette is in force, so the theme has to be rebuilt
/// after either changes rather than captured once at import time.
ThemeData buildTerminalTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.accent,
    brightness: AppColors.inForce.value.brightness,
  ).copyWith(
    primary: AppColors.accent,
    onPrimary: AppColors.onAccent,
    surface: AppColors.surface,
    onSurface: AppColors.ink,
    onSurfaceVariant: AppColors.inkSecondary,
    outline: AppColors.borderStrong,
    outlineVariant: AppColors.border,
    error: AppColors.danger,
  );

  return ThemeData(
    useMaterial3: true,
    // Barlow is drawn to sit at its own spacing. Material tracks its default
    // text by a fixed number of pixels, which at the grid's sizes costs a long
    // name its last letter and cannot be scaled with the type.
    typography: Typography.material2021(
      englishLike: Typography.englishLike2021.apply(letterSpacingFactor: 0),
    ),
    fontFamily: AppFonts.label,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.ground,
    dividerTheme: DividerThemeData(color: AppColors.border),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.accent,
        foregroundColor: AppColors.onAccent,
        minimumSize: _touchTarget,
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.xl,
          vertical: AppSpacing.md,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppBorderRadius.md),
        ),
        textStyle: TextStyle(
          fontFamily: AppFonts.label,
          fontSize: AppFontSizes.lg,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.accent,
        foregroundColor: AppColors.onAccent,
        disabledBackgroundColor: AppColors.disabledFill,
        disabledForegroundColor: AppColors.inkSecondary,
        minimumSize: _touchTarget,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppBorderRadius.md),
        ),
        textStyle: TextStyle(
          fontFamily: AppFonts.label,
          fontSize: AppFontSizes.lg,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        foregroundColor: AppColors.ink,
        minimumSize: _touchTarget,
        iconSize: 32,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: AppColors.inkSecondary,
        minimumSize: _touchTarget,
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppBorderRadius.md),
        ),
        // A button's text style replaces the theme's rather than merging with
        // it, so the family has to be named here too.
        textStyle: TextStyle(
          fontFamily: AppFonts.label,
          fontSize: AppFontSizes.lg,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: AppColors.surface,
      modalBackgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.only(
          topLeft: Radius.circular(AppBorderRadius.lg),
          topRight: Radius.circular(AppBorderRadius.lg),
        ),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppBorderRadius.lg),
        side: BorderSide(color: AppColors.border),
      ),
      // Material sets a dialog's text at 14, which on this panel is smaller
      // than anything else the terminal prints.
      titleTextStyle: TextStyle(
        color: AppColors.ink,
        fontFamily: AppFonts.condensed,
        fontSize: AppFontSizes.xxxl,
        fontWeight: FontWeight.w700,
      ),
      contentTextStyle: TextStyle(
        color: AppColors.inkSecondary,
        fontFamily: AppFonts.label,
        fontSize: AppFontSizes.lg,
        fontWeight: FontWeight.w500,
        height: 1.35,
      ),
      actionsPadding: const EdgeInsets.fromLTRB(
        AppSpacing.xl,
        AppSpacing.sm,
        AppSpacing.xl,
        AppSpacing.xl,
      ),
    ),
  );
}
