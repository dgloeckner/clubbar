import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/providers/rfid_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/draw_ring.dart';

/// The scan target on the start screen: a disc in the accent colour with the
/// chip on it, inside two still rings (#1129).
///
/// **This widget runs no animation while idle, and that is the point**
/// (issue #760). It used to breathe: an [AnimationController] on `repeat`,
/// driving a shadow's spread and opacity, created in `initState` and never
/// stopped. The idle screen is the state a bar terminal is in almost all of
/// the time, so "while idle" meant "always" — the Pi rasterized ~27 frames a
/// second for a screen nobody was looking at, and did it *through* the
/// blanking overlay `scripts/blackscreen.py` puts over the display after five
/// idle minutes. Measured on a Pi 4B: 27.7 % of a core on the platform thread,
/// 6 % on the raster thread, and about 7 °C — enough to cross the 80 °C soft
/// limit and record a throttling event (`vcgencmd get_throttled` = 0x80000).
///
/// The rings are drawn once and hold still, and nothing here is blurred: the
/// glow they replace cost a mask on every repaint.
///
/// While scanning the chip gives way to a spinner; that animation is bounded by
/// the scan.
class RfidDetectorButton extends StatelessWidget {
  final bool hasError;
  final double errorOpacity;

  /// The reader is known to be gone (issue #35): the button stops inviting a
  /// scan that cannot be read, and says so rather than glowing forever.
  final bool isOffline;

  const RfidDetectorButton({
    super.key,
    this.hasError = false,
    this.errorOpacity = 1.0,
    this.isOffline = false,
  });

  /// Diameters of the disc and of the two rings around it.
  static const double discSize = 260;
  static const double innerRingSize = 348;
  static const double size = 440;

  static const _colours = AppPalette.dark;

  /// The disc's fill and what is drawn on it.
  ({Color disc, Color glyph}) get _look {
    if (isOffline) return (disc: _colours.dangerTint, glyph: _colours.danger);
    if (!hasError) return (disc: _colours.accent, glyph: _colours.onAccent);
    return (
      disc: Color.lerp(_colours.accent, _colours.dangerFill, errorOpacity)!,
      glyph:
          Color.lerp(_colours.onAccent, _colours.onDangerFill, errorOpacity)!,
    );
  }

  Widget _ring(double diameter, Color color, double opacity) => CustomPaint(
        size: Size.square(diameter),
        painter: _RingPainter(color.withValues(alpha: opacity)),
      );

  @override
  Widget build(BuildContext context) {
    return Consumer<RfidProvider>(
      builder: (context, rfidProvider, child) {
        final (:disc, :glyph) = _look;
        // Nothing to aim at while the reader is gone, so no rings either.
        final rings = !isOffline;

        final demoMode = context.read<ConfigService>().demoMode;
        return GestureDetector(
          onTap: demoMode && !rfidProvider.isScanning
              ? () => rfidProvider.simulateCardDetection(context)
              : null,
          // Keeps the scanning spinner's repaints off the rest of the screen.
          // Idle, there is nothing here to repaint at all.
          child: RepaintBoundary(
            child: SizedBox.square(
              dimension: size,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  if (rings) _ring(size, disc, 0.2),
                  if (rings) _ring(innerRingSize, disc, 0.4),
                  Container(
                    width: discSize,
                    height: discSize,
                    alignment: Alignment.center,
                    decoration:
                        BoxDecoration(shape: BoxShape.circle, color: disc),
                    child: isOffline
                        ? Icon(Icons.sensors_off, size: 140, color: glyph)
                        : rfidProvider.isScanning
                            ? SizedBox(
                                width: 110,
                                height: 110,
                                child: CircularProgressIndicator(
                                  valueColor: AlwaysStoppedAnimation(glyph),
                                  strokeWidth: 6,
                                ),
                              )
                            : SvgPicture.asset(
                                'assets/icons/ui/rfid_icon.svg',
                                width: 135,
                                height: 135,
                                colorFilter:
                                    ColorFilter.mode(glyph, BlendMode.srcIn),
                              ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// One still ring; see [drawRing] for why it is not a circular [Border].
class _RingPainter extends CustomPainter {
  static const double _width = 2;

  final Color color;

  const _RingPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    drawRing(
      canvas,
      size.center(Offset.zero),
      (size.shortestSide - _width) / 2,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = _width,
    );
  }

  @override
  bool shouldRepaint(_RingPainter oldDelegate) => oldDelegate.color != color;
}
