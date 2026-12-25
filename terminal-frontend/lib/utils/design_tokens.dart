import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Design tokens and theme constants.
///
/// The colour roles, their two sets of values and the type families come from
/// the redesign review in `docs/reviews/2026-12-23-terminal-redesign/` (#1123).

/// One set of values for the terminal's colour roles.
///
/// Two exist, [dark] and [light], with the same roles. Neither is a tint of
/// the other: every text and edge pairing in both is held to a contrast floor
/// by `test/utils/contrast_test.dart`.
///
/// Read colours through [AppColors], which answers for the palette in force.
/// Reaching for `AppPalette.dark` directly is for the surfaces that are dark
/// whatever the member chose: the start screen and the login burst.
@immutable
class AppPalette {
  const AppPalette._({
    required this.brightness,
    required this.ground,
    required this.surface,
    required this.well,
    required this.bar,
    required this.border,
    required this.borderStrong,
    required this.ink,
    required this.inkSecondary,
    required this.inkVolume,
    required this.accent,
    required this.onAccent,
    required this.accentTint,
    required this.activeChip,
    required this.onActiveChip,
    required this.disabledFill,
    required this.success,
    required this.warning,
    required this.warningTint,
    required this.danger,
    required this.dangerTint,
    required this.dangerFill,
    required this.onDangerFill,
    required this.coasterDrinks,
    required this.coasterSauna,
    required this.coasterSnacks,
    required this.scrim,
  });

  final Brightness brightness;

  /// Screen background.
  final Color ground;

  /// Tiles, cart lines, secondary buttons, sheets and dialogs.
  final Color surface;

  /// Set into a [surface]: the price pill, a quantity field, a code box.
  final Color well;

  /// The top bar and the bottom bar.
  final Color bar;

  /// The edge of something the eye is already resting on — a tile, a divider.
  final Color border;

  /// The edge of a control that has to be *found* (WCAG 1.4.11, 3:1).
  ///
  /// [border] is 1.4:1 on a surface: right for a tile, which is recognised by
  /// what is on it, and not enough to advertise a button. Members reported not
  /// finding the sign-out control at all when it had such an edge.
  final Color borderStrong;

  /// Names, prices, totals.
  final Color ink;

  /// Labels, unit prices, hints.
  final Color inkSecondary;

  /// The size in the price pill — quieter than the price beside it, still read
  /// at a glance.
  final Color inkVolume;

  /// The colour of actions, and the only accent: the pay button, the edge of a
  /// tile in the cart, the count on it.
  final Color accent;

  /// Text and glyphs on [accent].
  final Color onAccent;

  /// Fill of a tile that is in the cart.
  final Color accentTint;

  /// The selected category, and the text on it.
  final Color activeChip;
  final Color onActiveChip;

  /// Fill of a button that cannot be pressed; its label is [inkSecondary].
  final Color disabledFill;

  /// Credit in the member's favour (ADR-0042), and "this works" in the status
  /// views. Not the same role as [accent], although the values meet.
  final Color success;

  /// A tab inside its warning band (ADR-0042), and "needs attention".
  final Color warning;

  /// Fill of a warning strip; its text is [ink] and its glyph [warning].
  final Color warningTint;

  /// Errors and deletion, as text or a glyph. Never a sign (ADR-0042).
  final Color danger;

  /// Fill of an error strip or an alert pill.
  final Color dangerTint;

  /// Fill of the staff banners, and the text on it.
  final Color dangerFill;
  final Color onDangerFill;

  /// The round disc a product icon sits on.
  final Color coasterDrinks;
  final Color coasterSauna;
  final Color coasterSnacks;

  /// Laid over a screen that is waiting for something in front of it.
  final Color scrim;

  static const AppPalette dark = AppPalette._(
    brightness: Brightness.dark,
    ground: Color(0xff0a101b),
    surface: Color(0xff18233a),
    well: Color(0xff0f1828),
    bar: Color(0xff111a2b),
    border: Color(0xff2b3a55),
    borderStrong: Color(0xff6f7f97),
    ink: Color(0xfff3f5f8),
    inkSecondary: Color(0xffa9b5c6),
    inkVolume: Color(0xffd3dae5),
    accent: Color(0xff34d399),
    onAccent: Color(0xff06281c),
    accentTint: Color(0xff143530),
    activeChip: Color(0xfff3f5f8),
    onActiveChip: Color(0xff0c1425),
    disabledFill: Color(0xff222e45),
    success: Color(0xff34d399),
    warning: Color(0xfffbbf24),
    warningTint: Color(0xff33280f),
    danger: Color(0xfff87171),
    dangerTint: Color(0xff3b1c28),
    dangerFill: Color(0xffb91c1c),
    onDangerFill: Color(0xffffffff),
    coasterDrinks: Color(0xfff3e2b3),
    coasterSauna: Color(0xffbfe5dd),
    coasterSnacks: Color(0xfff0d2bf),
    scrim: Color(0xe00a101b),
  );

  static const AppPalette light = AppPalette._(
    brightness: Brightness.light,
    ground: Color(0xffeef1f4),
    surface: Color(0xffffffff),
    well: Color(0xfff3f5f8),
    bar: Color(0xffffffff),
    border: Color(0xffd3d9e0),
    borderStrong: Color(0xff76849a),
    ink: Color(0xff0c1425),
    inkSecondary: Color(0xff4b586b),
    inkVolume: Color(0xff4b586b),
    accent: Color(0xff0a7d57),
    onAccent: Color(0xffffffff),
    accentTint: Color(0xffe4f4ec),
    activeChip: Color(0xff0c1425),
    onActiveChip: Color(0xffffffff),
    disabledFill: Color(0xffdee3e9),
    success: Color(0xff0a7d57),
    warning: Color(0xff92400e),
    warningTint: Color(0xfffbf0d9),
    danger: Color(0xffb91c1c),
    dangerTint: Color(0xfffbe6e6),
    dangerFill: Color(0xffb91c1c),
    onDangerFill: Color(0xffffffff),
    coasterDrinks: Color(0xfffbebc2),
    coasterSauna: Color(0xffcfede6),
    coasterSnacks: Color(0xfff6dccb),
    scrim: Color(0xe0eef1f4),
  );
}

/// The colours of the palette in force — the one place a colour comes from.
///
/// These are getters rather than constants because the palette can change while
/// the app runs. [inForce] is what the app listens to: `TerminalMaterialApp`
/// repaints the whole tree when it changes, so no screen is ever left holding
/// colours of both. Which is also why a widget must not keep a colour in a
/// field: read it in `build`.
abstract final class AppColors {
  static final ValueNotifier<AppPalette> inForce =
      ValueNotifier<AppPalette>(AppPalette.dark);

  static AppPalette get _p => inForce.value;

  static Color get ground => _p.ground;
  static Color get surface => _p.surface;
  static Color get well => _p.well;
  static Color get bar => _p.bar;
  static Color get border => _p.border;
  static Color get borderStrong => _p.borderStrong;
  static Color get ink => _p.ink;
  static Color get inkSecondary => _p.inkSecondary;
  static Color get inkVolume => _p.inkVolume;
  static Color get accent => _p.accent;
  static Color get onAccent => _p.onAccent;
  static Color get accentTint => _p.accentTint;
  static Color get activeChip => _p.activeChip;
  static Color get onActiveChip => _p.onActiveChip;
  static Color get disabledFill => _p.disabledFill;
  static Color get success => _p.success;
  static Color get warning => _p.warning;
  static Color get warningTint => _p.warningTint;
  static Color get danger => _p.danger;
  static Color get dangerTint => _p.dangerTint;
  static Color get dangerFill => _p.dangerFill;
  static Color get onDangerFill => _p.onDangerFill;
  static Color get coasterDrinks => _p.coasterDrinks;
  static Color get coasterSauna => _p.coasterSauna;
  static Color get coasterSnacks => _p.coasterSnacks;
  static Color get scrim => _p.scrim;
}

/// The two bundled type families (`assets/fonts/`, SIL OFL 1.1).
abstract final class AppFonts {
  /// Labels and running text, 500 and 600. The theme's default family, so a
  /// style that names none is set in it.
  static const String label = 'Barlow';

  /// Names and numbers, 600 and 700. Narrower than [label], which is what lets
  /// a product name be set at 40 px in a third of the panel.
  static const String condensed = 'Barlow Semi Condensed';

  /// Digits of one width, for an amount or a clock that changes in place.
  static const List<FontFeature> tabularFigures = [
    FontFeature.tabularFigures(),
  ];
}

/// Money semantics for the terminal (see issue #28).
///
/// The rule below is binding for the admin frontend too — see ADR-0042
/// (`adr/0042-colour-semantics-for-monetary-values.md`), which records it once
/// for both apps. `admin-frontend/src/utils/transactions.ts` mirrors these two
/// functions, and its unit tests mirror `test/utils/money_semantics_test.dart`
/// case for case; change one side and the other has to follow.
///
/// Sign convention — the same everywhere, for balances and for single
/// transaction amounts:
///   * a **positive** amount means the member *owes* money (open tab / Deckel)
///   * a **negative** amount means *credit* in the member's favour
///
/// Colour rules, encoded once in [balanceColor] / [transactionAmountColor]:
///   * green is reserved for actual credit — it never shows debt
///   * a settled account or an ordinary open tab stays neutral (primary text)
///   * a tab inside the member's own credit-limit warning band turns amber

/// Colour for a *balance* (member bar, details modal, cart, confirmation).
///
/// [warnAtCents] is the tab from which **this member** is warned — their own
/// ceiling's band where they have one, the club's where they do not — and
/// `null` means no ceiling is enforced for them, so no tab of theirs is ever
/// amber. Resolve it through `CreditLimitPolicy.warnAtCentsFor()` (or
/// `CreditLimitCheck.warnAtCentsOrNull` where a cart has already been
/// evaluated); never compute a threshold at a call site.
///
/// The parameter is required though nullable, for the reason
/// `CreditLimitCheck.evaluate` gives: a caller that forgets should fail to
/// compile rather than quietly never warn anybody.
///
/// Amber begins **at** the band (`>=`), the same boundary
/// `CreditLimitCheck.status` and PHP's `CreditLimit::status()` use, so the
/// number and `CreditLimitBanner` flip on the same cent. A member *past* the
/// ceiling stays amber rather than turning red: colour-by-state belongs to the
/// banner and the checkout button, not to the amount (ADR-0042 scope).
///
/// Debt is required for amber, not merely a band: `warn_threshold_percent` may
/// be as low as 1, so a small ceiling yields a band of zero — and a settled
/// account rendered in warning colour is bug #28, which this rule exists to
/// prevent.
Color balanceColor(int balanceCents, {required int? warnAtCents}) {
  if (balanceCents < 0) {
    return AppColors.success; // credit
  }
  if (warnAtCents != null && balanceCents > 0 && balanceCents >= warnAtCents) {
    return AppColors.warning; // inside their own warning band
  }
  return AppColors.ink; // settled, or an ordinary open tab
}

/// Colour for a single *transaction amount* in a booking history.
///
/// Same polarity as [balanceColor]: only money in the member's favour is
/// green. A charge is neutral — it is not an error, so it is not amber.
Color transactionAmountColor(int amountCents) {
  return amountCents < 0 ? AppColors.success : AppColors.ink;
}

class AppSpacing {
  static const double xs = 4.0;
  static const double sm = 8.0;
  static const double md = 12.0;
  static const double lg = 16.0;
  static const double xl = 20.0;
  static const double xxl = 24.0;
  static const double xxxl = 32.0;

  /// Side margin of the bars and of everything lined up under them.
  static const double screenMargin = 20.0;
}

/// Type scale.
///
/// The defaults are sized for the deployment target — a 10.1″ touchscreen of
/// 1280 × 800 (`docs/terminal-hardware.md`), read standing up, at arm's length, in bar lighting — not for a phone held at
/// 30 cm (#41). Every step is ~12% larger than the phone-ish scale the app
/// started with (base was 14). Deployments that need something else override
/// the steps from `config.json` via [applyConfig]; see `INSTALL.md`.
class AppFontSizes {
  static double xs = 13.0;
  static double sm = 14.0;
  static double base = 16.0;
  static double lg = 18.0;
  static double xl = 20.0;
  static double xxl = 22.0;
  static double xxxl = 26.0;

  /// The idle screen headline — the one display-size string in the app, kept
  /// as its own step (rather than derived from [xxxl]) so it tunes the same
  /// way every other step does (#303).
  static double display = 55.0;

  /// The product name on the grid has its own two keys, `productNameMin` and
  /// `productNameMax`, rather than borrowing a step of the scale: the name is
  /// sized per category between them (`ProductGridLayout`), and a step that
  /// also meant "the checkout title" or "the member bar" could not say which
  /// of its readers a club was tuning.
  ///
  /// `null` means "not in config"; [productNameFloor] then supplies
  /// [productNameDefault].
  static double? productNameMin;

  /// Upper bound for a product name on the grid, when set in config.
  /// `null` falls back to 1.5 x [productNameFloor]; see [productNameCeiling].
  static double? productNameMax;

  /// The name size a terminal gets without asking for one: 7 mm of type on
  /// the 10.1" panel, read standing up (#1127).
  static const double productNameDefault = 40.0;

  /// The smallest a product name is set at. A category grows from here when it
  /// has the room.
  ///
  /// A club's own `productNameMin` wins, larger or smaller. Without one it is
  /// [productNameDefault], or [xxxl] where a club has set its whole scale
  /// larger than that — so an installed terminal gets the larger names with
  /// the update, without an edit on the device.
  static double get productNameFloor =>
      productNameMin ?? math.max(productNameDefault, xxxl);

  /// The largest a product name is set at.
  static double get productNameCeiling =>
      productNameMax ?? productNameFloor * 1.5;

  /// The cart line's name, quantity and total (#1128). Larger than any step of
  /// the production scale, so they do not come from one; a club whose scale is
  /// larger still keeps its own.
  static double get cartLine => math.max(34.0, xxxl);

  /// The cart line's price per unit.
  static double get cartUnitPrice => math.max(24.0, base);

  /// The cart's total, the largest figure on its screen.
  static double get cartTotal => math.max(60.0, display);

  /// Apply font size overrides from config (e.g. from config.json `fontSizes` key).
  /// Only non-null values are applied; omitted keys keep their defaults.
  static void applyConfig(Map<String, dynamic>? fontSizes) {
    if (fontSizes == null) return;
    if (fontSizes['xs'] is num) xs = (fontSizes['xs'] as num).toDouble();
    if (fontSizes['sm'] is num) sm = (fontSizes['sm'] as num).toDouble();
    if (fontSizes['base'] is num) base = (fontSizes['base'] as num).toDouble();
    if (fontSizes['lg'] is num) lg = (fontSizes['lg'] as num).toDouble();
    if (fontSizes['xl'] is num) xl = (fontSizes['xl'] as num).toDouble();
    if (fontSizes['xxl'] is num) xxl = (fontSizes['xxl'] as num).toDouble();
    if (fontSizes['xxxl'] is num) xxxl = (fontSizes['xxxl'] as num).toDouble();
    if (fontSizes['display'] is num) {
      display = (fontSizes['display'] as num).toDouble();
    }
    if (fontSizes['productNameMin'] is num) {
      productNameMin = (fontSizes['productNameMin'] as num).toDouble();
    }
    if (fontSizes['productNameMax'] is num) {
      productNameMax = (fontSizes['productNameMax'] as num).toDouble();
    }
  }
}

class AppBorderRadius {
  static const double sm = 8.0;
  static const double md = 12.0;
  static const double lg = 16.0;
  static const double xl = 20.0;
  static const double full = 9999.0;
}

class AppAnimations {
  static const Duration fast = Duration(milliseconds: 100);
  static const Duration normal = Duration(milliseconds: 150);
  static const Duration slow = Duration(milliseconds: 200);

  /// The buying loop's motion (#921). Every one of these is a **one-shot**
  /// reward for a tap, started by a tap or a state change and finished within
  /// its own duration — nothing here repeats, and nothing here outlives its
  /// effect (#760: the idle screen must produce no frames).
  ///
  /// They live here rather than as literals at the call sites so the loop can
  /// be retuned as one thing. The login burst's 1250 ms is the ceiling for
  /// the whole app and none of these comes near it: a member at the panel
  /// taps fast, and an animation they have to wait out is not a reward.

  /// The tapped tile's icon arcing into the running total.
  static const Duration cartFlight = Duration(milliseconds: 350);

  /// The pop the total (and the tile's `Nx` badge) plays on arrival.
  static const Duration amountPop = Duration(milliseconds: 220);

  /// The summary bar's total tweening between two amounts.
  static const Duration countUp = Duration(milliseconds: 250);

  /// The receipt scaling in after a checkout. The balance waits this long
  /// before it counts, and the pencil on the Bierdeckel this long and a beat
  /// more (`BeerMat.pencilLeadIn`): neither moves on a receipt that has not
  /// landed.
  static const Duration receiptScaleIn = Duration(milliseconds: 300);

  /// The receipt's balance counting to its final value — longer, because it
  /// is the number the member walks away with and plays exactly once.
  static const Duration balanceCountUp = Duration(milliseconds: 600);

  /// A removed cart line sliding out while its height collapses.
  static const Duration lineExit = Duration(milliseconds: 250);

  /// The quantity digit bouncing when it changes.
  static const Duration digitBounce = Duration(milliseconds: 180);

  /// One tile's fade-and-rise when a new category is shown.
  static const Duration tileEnter = Duration(milliseconds: 100);

  /// How much later than its predecessor each tile starts…
  static const Duration tileStagger = Duration(milliseconds: 20);

  /// …and the point past which no tile waits any longer, so a 40-product
  /// category does not take a second to appear.
  static const Duration tileStaggerCap = Duration(milliseconds: 120);
}

// Convert hex string to Color. Still used where a hex value has no named
// token — e.g. one-off literals in tests.
Color hexToColor(String hexString) {
  final buffer = StringBuffer();
  if (hexString.length == 7 && hexString.startsWith('#')) {
    buffer.write('ff');
  }
  buffer.write(hexString.replaceFirst('#', ''));
  return Color(int.parse(buffer.toString(), radix: 16));
}
