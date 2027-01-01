import 'package:flutter/material.dart';
import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/formatters.dart';
import 'package:clubbar_terminal/utils/product_grid_layout.dart';
import 'package:clubbar_terminal/widgets/cart_flight.dart';
import 'package:clubbar_terminal/widgets/coaster_disc.dart';

class ProductCard extends StatefulWidget {
  final ProductsCacheData product;
  final String productName;
  final String locale;
  final VoidCallback onTap;

  /// Where the tile's icon is, in global coordinates, at the moment a tap
  /// added the product (#921) — the launch point of the fly-to-cart sprite.
  ///
  /// Fired *after* [onTap], so the cart has already been told about the tap
  /// before anything moves: state first, motion second. A disabled tile and
  /// the minus button never fire it; neither adds anything to fly.
  final void Function(Rect iconRect)? onAdded;

  final int quantity;
  final VoidCallback? onDecrement;

  /// Whether the product can be bought right now.
  ///
  /// Issue #31: a token whose dispenser is offline stays on the grid — hiding
  /// it reads as "discontinued" — but it must not reach the cart.
  final bool enabled;

  /// Short line telling the member why a disabled card cannot be bought.
  final String? unavailableNote;

  /// Size of the product name — the tile's headline.
  ///
  /// A member picks by name and reads the price second, so the name is the
  /// larger of the two (#369).
  ///
  /// Chosen by `ProductSelectionScreen` for the whole category, not by the
  /// card: one size for every tile the member is looking at, the largest at
  /// which every name of the category fits its tile with every word whole,
  /// between [AppFontSizes.productNameFloor] and
  /// [AppFontSizes.productNameCeiling] (`fontSizes.productNameMin` / `Max` in
  /// config.json). See `ProductGridLayout`. Defaults to the floor so a card
  /// on its own still looks like a card.
  final double nameFontSize;

  /// Size of the price, derived from [nameFontSize] by
  /// [ProductTileMetrics.priceFontSize]. Passed in rather than recomputed, so
  /// the card draws at the number the grid solved the tile's height from.
  final double priceFontSize;

  /// Size of the volume's text in the price pill, likewise derived from
  /// [nameFontSize].
  final double volumeFontSize;

  /// Diameter of the coaster disc behind the product icon — 46 at the floor,
  /// growing with whatever room the category's name size has over it, so the
  /// tile scales as one thing.
  final double discSize;

  /// The geometry the card draws with and the grid sizes with, shared so the
  /// two cannot drift apart.
  static const ProductTileMetrics metrics = ProductTileMetrics();

  /// Line height of the name and the price, as a multiple of the font size.
  ///
  /// Pinned rather than left to the font, so the tile's text block is
  /// *exactly* `textLineHeight * (name + price)`, which is what the grid sizes
  /// the tile from — not a measured figure that has to be re-measured when a
  /// font changes.
  static double get textLineHeight => metrics.lineHeight;

  /// Family and weight of everything the tile says: the name, its price and
  /// its size. The grid solver measures in this same style, so the two cannot
  /// drift into measuring one font and drawing another.
  static const TextStyle textStyle = TextStyle(
    fontFamily: AppFonts.condensed,
    fontWeight: FontWeight.w700,
    // The theme tracks body text by 0.25 px, which would not scale with the
    // size the way the solver's em widths do.
    letterSpacing: 0,
  );


  /// Number of lines the name may take before it is ellipsised.
  static int get nameLines => metrics.nameLines;

  ProductCard({
    super.key,
    required this.product,
    required this.productName,
    required this.locale,
    required this.onTap,
    this.onAdded,
    this.quantity = 0,
    this.onDecrement,
    this.enabled = true,
    this.unavailableNote,
    double? nameFontSize,
    double? priceFontSize,
    double? volumeFontSize,
    double? discSize,
  })  : nameFontSize = nameFontSize ?? AppFontSizes.productNameFloor,
        priceFontSize = priceFontSize ??
            metrics.priceFontSize(
                nameFontSize ?? AppFontSizes.productNameFloor,
                AppFontSizes.xxl),
        volumeFontSize = volumeFontSize ??
            metrics.volumeFontSize(
                nameFontSize ?? AppFontSizes.productNameFloor),
        discSize = discSize ??
            metrics.discSize(nameFontSize ?? AppFontSizes.productNameFloor,
                AppFontSizes.productNameFloor);

  @override
  State<ProductCard> createState() => _ProductCardState();
}

class _ProductCardState extends State<ProductCard>
    with SingleTickerProviderStateMixin {
  late AnimationController _animationController;
  late Animation<double> _scaleAnimation;

  /// The icon's own box, so its position can be read without measuring the
  /// whole tile: the sprite has to leave the picture the member touched, not
  /// the card's centre.
  final GlobalKey _iconKey = GlobalKey();


  @override
  void initState() {
    super.initState();
    _animationController = AnimationController(
      duration: AppAnimations.normal,
      vsync: this,
    );
    _scaleAnimation = Tween<double>(begin: 1.0, end: 1.05).animate(
      CurvedAnimation(parent: _animationController, curve: Curves.easeOut),
    );
  }

  @override
  void dispose() {
    _animationController.dispose();
    super.dispose();
  }

  void _handleTapDown(TapDownDetails details) {
    if (!widget.enabled) return;
    _animationController.forward();
  }

  void _handleTapUp(TapUpDetails details) {
    if (!widget.enabled) return;
    _animationController.reverse();
    widget.onTap();
    _reportAdded();
  }

  /// Hands the caller the icon's global rect, if there is a caller and the
  /// icon is laid out. The tile is at 1.05 of its `ScaleTransition` at this
  /// moment; `localToGlobal` already accounts for that, so the sprite leaves
  /// exactly where the member is looking.
  void _reportAdded() {
    final onAdded = widget.onAdded;
    if (onAdded == null) return;
    final box = _iconKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.hasSize) return;
    onAdded(box.localToGlobal(Offset.zero) & box.size);
  }

  void _handleTapCancel() {
    _animationController.reverse();
  }

  /// The pill: an optional volume segment, a hairline, and the price, all in
  /// the tile's well. Its widths are [ProductTileMetrics.pillWidth],
  /// which is what the grid sized the tile against.
  Widget _pricePill() {
    const metrics = ProductCard.metrics;
    final volumeMl = widget.product.volumeMl;

    return Container(
      key: const ValueKey('product-card-price-pill'),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppBorderRadius.full),
        border: Border.all(
          color: AppColors.border,
          width: metrics.pricePillBorder,
        ),
      ),
      child: IntrinsicHeight(
        child: Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (volumeMl != null) ...[
              Container(
                color: AppColors.well,
                alignment: Alignment.center,
                padding: EdgeInsets.only(
                  left: metrics.pillOuterPadding,
                  right: metrics.pillInnerPadding,
                ),
                child: Text(
                  formatVolume(volumeMl, widget.locale),
                  maxLines: 1,
                  style: ProductCard.textStyle.copyWith(
                    color: AppColors.inkVolume,
                    fontSize: widget.volumeFontSize,
                    height: 1.0,
                  ),
                ),
              ),
              Container(
                width: metrics.pillDivider,
                color: AppColors.border,
              ),
            ],
            Container(
              color: AppColors.well,
              padding: EdgeInsets.only(
                left: volumeMl != null
                    ? metrics.pillInnerPadding
                    : metrics.pillOuterPadding,
                right: metrics.pillOuterPadding,
                top: metrics.pricePillPadding,
                bottom: metrics.pricePillPadding,
              ),
              child: Text(
                formatPrice(widget.product.priceCents, widget.locale),
                textAlign: TextAlign.center,
                maxLines: 1,
                style: ProductCard.textStyle.copyWith(
                  color: AppColors.ink,
                  fontSize: widget.priceFontSize,
                  height: ProductCard.textLineHeight,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Why a disabled tile cannot be bought, in the price pill's place.
  ///
  /// It was a banner across the foot of the card. The tile's height is solved
  /// from exactly disc + name + pill, so there is no foot: the banner lay over
  /// the lower half of the pill, with the volume and the price cut off behind
  /// it. The price of a thing that cannot be bought is the one line the tile
  /// can spare, so the reason takes that slot — the same height as the pill,
  /// to the pixel, which keeps the name level with its neighbours' and costs
  /// the tile no layout room.
  Widget _unavailablePill(String note) {
    const metrics = ProductCard.metrics;

    return Container(
      key: const ValueKey('product-card-unavailable-note'),
      padding: EdgeInsets.symmetric(
        horizontal: metrics.pillOuterPadding,
        vertical: metrics.pricePillPadding,
      ),
      decoration: BoxDecoration(
        color: AppColors.warningTint,
        borderRadius: BorderRadius.circular(AppBorderRadius.full),
        border: Border.all(
          color: AppColors.warning,
          width: metrics.pricePillBorder,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          // A strut: nothing to see, the price's own line box. It is what
          // makes this pill as tall as the one it stands in for. A real
          // paragraph in the price's style rather than a height computed
          // here, because the engine rounds a line's height from the font's
          // metrics, and an empty string is not rounded the way a glyph is —
          // either was a pixel out at one size or another.
          SizedBox(
            width: 0,
            child: Text(
              ' ',
              maxLines: 1,
              softWrap: false,
              style: ProductCard.textStyle.copyWith(
                fontSize: widget.priceFontSize,
                height: ProductCard.textLineHeight,
              ),
            ),
          ),
          // The volume's size: the second voice of the pill it stands in
          // for, and under the name like everything else on the tile.
          //
          // A note too long for the tile at that size shrinks here, inside
          // the pill, and not with it. The pill keeps its height whatever it
          // says: a shorter one would let the centred column drop this
          // tile's name below its neighbours'.
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                note,
                maxLines: 1,
                style: ProductCard.textStyle.copyWith(
                  color: AppColors.warning,
                  fontSize: widget.volumeFontSize,
                  height: 1.0,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isInCart = widget.quantity > 0;
    final enabled = widget.enabled;
    final note = enabled ? null : widget.unavailableNote;

    // Dimmed rather than removed: the member should still see what the club
    // sells, just not be able to order it (issue #31). Applied to the frame,
    // the disc and the name, and not to the whole card: the note in the
    // pill's slot is the one thing a disabled tile says at full strength.
    final dim = enabled ? 1.0 : 0.45;
    Color dimmed(Color color) => color.withValues(alpha: color.a * dim);

    return GestureDetector(
      onTapDown: _handleTapDown,
      onTapUp: _handleTapUp,
      onTapCancel: _handleTapCancel,
      child: ScaleTransition(
        scale: _scaleAnimation,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Card(
                margin: EdgeInsets.zero,
                color:
                    dimmed(isInCart ? AppColors.accentTint : AppColors.surface),
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(AppBorderRadius.lg),
                  side: BorderSide(
                    color:
                        dimmed(isInCart ? AppColors.accent : AppColors.border),
                    width: isInCart ? 3 : 1,
                  ),
                ),
                child: Container(
                  padding: EdgeInsets.symmetric(
                    horizontal: ProductCard.metrics.padding,
                    vertical: ProductCard.metrics.verticalPadding,
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      // The product on its coaster, whose colour says which
                      // kind of thing it is.
                      Opacity(
                        opacity: dim,
                        child: CoasterDisc(
                          iconName: widget.product.iconName,
                          size: widget.discSize,
                          iconSize:
                              ProductCard.metrics.iconShare * widget.discSize,
                          iconKey: _iconKey,
                        ),
                      ),
                      SizedBox(height: ProductCard.metrics.gap),

                      // Product name — the headline; see [nameFontSize].
                      //
                      // One line since #878, and the box is still fixed and
                      // bottom-aligned. Both matter for the same reason they
                      // did when it held two: the name box is what anchors
                      // everything below it to the same height across a row.
                      // The ellipsis is now only the fallback for a name still
                      // wider than the tile at the solver's minimum.
                      SizedBox(
                        height: ProductCard.textLineHeight *
                            ProductCard.nameLines *
                            widget.nameFontSize,
                        child: Align(
                          alignment: Alignment.bottomCenter,
                          child: Opacity(
                            opacity: dim,
                            child: Text(
                              widget.productName,
                              textAlign: TextAlign.center,
                              maxLines: ProductCard.nameLines,
                              overflow: TextOverflow.ellipsis,
                              style: ProductCard.textStyle.copyWith(
                                color: AppColors.ink,
                                fontSize: widget.nameFontSize,
                                height: ProductCard.textLineHeight,
                              ),
                            ),
                          ),
                        ),
                      ),

                      SizedBox(height: ProductCard.metrics.gap),

                      // Size and price — one pill, `0,5 l │ 2,00 €`.
                      //
                      // The member picks by name and then checks the price;
                      // the size (ADR-0056) is read with it, as "this much,
                      // for this price". The pill is one line tall with or
                      // without a volume, so a Sauna-Token's price sits level
                      // with its neighbours' — the invariant commit 2b4d50b5
                      // pinned the name box for. The contrast of its text on
                      // the well is asserted in `contrast_test.dart`.
                      //
                      // The grid sizes the type so the pill fits the tile;
                      // `scaleDown` is only the fallback for a price floor too
                      // large for the tile (`pillsOverflow`), which would
                      // otherwise clip the amount.
                      //
                      // On a tile that cannot be bought, the reason stands
                      // here instead; see [_unavailablePill]. A disabled tile
                      // with no reason to give keeps its price, dimmed.
                      if (note != null)
                        _unavailablePill(note)
                      else
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Opacity(opacity: dim, child: _pricePill()),
                        ),
                    ],
                  ),
                ),
            ),
            // Minus button — top left, beside the disc and clear of the name
            // below it.
            if (isInCart && widget.onDecrement != null)
              Positioned(
                top: 6,
                left: 6,
                child: GestureDetector(
                  onTap: widget.onDecrement,
                  child: Container(
                    key: const ValueKey('product-card-minus'),
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(AppBorderRadius.full),
                      border: Border.all(
                        color: AppColors.ink,
                        width: 2,
                      ),
                    ),
                    child: Icon(
                      Icons.remove,
                      color: AppColors.ink,
                      size: 28,
                    ),
                  ),
                ),
              ),
            // Count badge — top-right
            if (isInCart)
              Positioned(
                top: 7,
                right: 7,
                child: Container(
                  key: const ValueKey('product-card-count'),
                  height: 46,
                  constraints: const BoxConstraints(minWidth: 56),
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: AppColors.accent,
                    borderRadius: BorderRadius.circular(AppBorderRadius.md),
                  ),
                  // The badge bumps when its number changes (#921), the same
                  // pop the running total plays when a sprite lands there —
                  // the two ends of one flight, reacting alike.
                  child: PopOnChange(
                    value: widget.quantity,
                    child: Text(
                      '${widget.quantity}×',
                      style: ProductCard.textStyle.copyWith(
                        color: AppColors.onAccent,
                        fontSize: 28,
                        height: 1.0,
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
