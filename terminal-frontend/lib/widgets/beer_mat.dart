import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/tally.dart';

/// The club's Bierdeckel: a cardboard coaster with a printed tally motif and,
/// when a booking has just landed, tonight's items pencilled onto it (#929,
/// move 2).
///
/// German has the idiom ready — *das kommt auf den Deckel*, *einen Strich
/// machen* — and the app already calls the tab a Deckel, so the receipt draws
/// the object the word names instead of a green tick. The printed gates above
/// the fold are obviously *print*: part of the coaster's artwork, in the
/// cardboard's own faded ink. Only the pencil below them says anything, and
/// what it says is one stroke per item on **this** receipt.
///
/// It claims nothing about the month. That is deliberate and load-bearing: a
/// stroke count the receipt cannot vouch for would be read as a billing error
/// at a bar, and the euro figure beside the mat remains the only figure for
/// the tab.
///
/// Cheap by construction, the way #921 requires of the buying loop: one
/// [CustomPainter], strokes and fills only, no blur, no mask filter, no save
/// layer. The pencil animates by shortening each line towards its start —
/// the moral equivalent of the mockup's `stroke-dashoffset`.
///
/// It is **one pencil**: the strokes are drawn one after another, never two
/// at once, each taking as long as a hand takes over a line of that length,
/// with a lift between them and a beat before the first — the schedule is
/// [strokeStarts]. That is slower than the buying loop's motion, and allowed
/// to be: nothing waits on it. The pencil is the receipt's content, not a
/// reward gating the next tap, and a tap dismisses the receipt at any point
/// of the draw. Even the fifteen-stroke cap finishes inside the receipt's
/// dwell. Under reduced motion ([MediaQuery.maybeDisableAnimationsOf]) the
/// mat renders finished on its first frame and starts no ticker at all.
class BeerMat extends StatefulWidget {
  const BeerMat({
    required this.size,
    this.strokes = 0,
    this.rimText,
    super.key,
  });

  /// Edge length of the (square) coaster.
  final double size;

  /// How many pencil strokes to draw. Zero is the bare coaster — what the
  /// member bar wears beside the balance, printed motif and nothing else.
  ///
  /// Callers pass [tallyStrokeCount], which sums quantities and caps at
  /// [kTallyMaxStrokes]; the painter clamps again rather than trusting it.
  final int strokes;

  /// The club's name, printed around the rim (`instance_name`, ADR-0034).
  ///
  /// Ignored below [_rimTextMinSize] — the small mat on the member bar is a
  /// glyph, and type that cannot be read is just texture.
  final String? rimText;

  /// The beat between the mat landing and the pencil touching it.
  static const Duration pencilLeadIn = Duration(milliseconds: 250);

  /// How long an upright takes to draw…
  static const Duration strokeDraw = Duration(milliseconds: 300);

  /// …the diagonal that closes a gate, a longer line at the same pace…
  static const Duration gateDraw = Duration(milliseconds: 420);

  /// …and the lift of the hand between one stroke and the next.
  static const Duration strokeLift = Duration(milliseconds: 90);

  /// How long one stroke takes: the diagonal is the longer line.
  static Duration strokeLength(TallyStroke stroke) =>
      stroke.isGate ? gateDraw : strokeDraw;

  /// When each of [strokes] pencil strokes begins, in drawing order.
  ///
  /// One pencil: a stroke starts only once the one before it is down and
  /// the hand has lifted, and the first waits [pencilLeadIn] for the mat to
  /// land. Pure, so the schedule can be pinned without rendering a frame.
  static List<Duration> strokeStarts(int strokes) =>
      _startsFor(tallyStrokes(strokes, into: _pencilArea));

  static List<Duration> _startsFor(List<TallyStroke> strokes) {
    final starts = <Duration>[];
    var at = pencilLeadIn;
    for (final stroke in strokes) {
      starts.add(at);
      at += strokeLength(stroke) + strokeLift;
    }
    return starts;
  }

  /// How often any mat has painted, counted in debug builds only.
  ///
  /// The mat is the most expensive thing on the receipt to paint, and what
  /// matters is that nothing *beside* it makes it paint. That is not visible
  /// from outside, so the tests read it here.
  @visibleForTesting
  static int debugPaintCount = 0;

  /// The ring the pencil stays inside, and where in the mat it draws — in the
  /// 240 design space.
  @visibleForTesting
  static const double innerRingRadius = 84;
  @visibleForTesting
  static const Rect pencilArea = _pencilArea;
  @visibleForTesting
  static const double pencilWidth = 6.5;

  /// How far to either side a stroke's ends may stand off the straight.
  @visibleForTesting
  static const double pencilWobble = 1.2;

  /// The rim text as it is laid out: how far round the mat it runs, in
  /// radians, and how close its glyphs come to the middle.
  @visibleForTesting
  static ({double arc, double innermost}) rimTextExtent(String text) {
    final rim = _RimText(text);
    final extent = (arc: rim.arc, innermost: _rimRadius - rim.height / 2);
    rim.dispose();
    return extent;
  }

  /// Below this edge length the rim text is dropped.
  static const double _rimTextMinSize = 140;

  /// How long a mat of [strokes] takes to draw itself out.
  static Duration drawDuration(int strokes) {
    final drawn = tallyStrokes(strokes, into: _pencilArea);
    if (drawn.isEmpty) return Duration.zero;
    return _startsFor(drawn).last + strokeLength(drawn.last);
  }

  @override
  State<BeerMat> createState() => _BeerMatState();
}

// A plain [TickerProviderStateMixin], not the Single variant: a mat whose
// stroke count changes — the same member scanning again on the receipt
// screen — throws the old controller away and builds a new one, which is a
// second ticker from this State's point of view.
class _BeerMatState extends State<BeerMat> with TickerProviderStateMixin {
  AnimationController? _controller;

  /// The club's name, laid out once per name rather than once per frame: the
  /// pencil repaints the mat for up to six seconds.
  _RimText? _rim;

  void _layOutRim() {
    final text = widget.size >= BeerMat._rimTextMinSize
        ? (widget.rimText?.trim() ?? '')
        : '';
    if (text == (_rim?.text ?? '')) return;
    _rim?.dispose();
    _rim = text.isEmpty ? null : _RimText(text);
  }

  @override
  void initState() {
    super.initState();
    _layOutRim();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _startIfNeeded();
  }

  @override
  void didUpdateWidget(BeerMat oldWidget) {
    super.didUpdateWidget(oldWidget);
    _layOutRim();
    if (oldWidget.strokes != widget.strokes) {
      _controller?.dispose();
      _controller = null;
      _startIfNeeded();
    }
  }

  /// A ticker only where there is something to animate: no strokes, or
  /// reduced motion, means no controller and therefore no frames — the same
  /// discipline #760 holds the idle screen to.
  void _startIfNeeded() {
    if (_controller != null) return;
    if (widget.strokes <= 0) return;
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) return;

    _controller = AnimationController(
      duration: BeerMat.drawDuration(widget.strokes),
      vsync: this,
    )..forward();
  }

  @override
  void dispose() {
    _controller?.dispose();
    _rim?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    _BeerMatPainter painterFor(double t) => _BeerMatPainter(
          strokes: widget.strokes,
          progress: t,
          rim: _rim,
        );

    final mat = SizedBox(
      width: widget.size,
      height: widget.size,
      child: controller == null
          // Finished on the first frame: nothing to draw, or reduced motion.
          ? CustomPaint(painter: painterFor(1))
          : AnimatedBuilder(
              animation: controller,
              builder: (context, _) => CustomPaint(
                painter: painterFor(controller.value),
              ),
            ),
    );

    // A layer of its own for as long as there is a pencil: neither the balance
    // counting up beside the mat nor the dwell bar may repaint it, and its own
    // frames may not repaint them. The bare mat on the member bar never moves
    // and needs none.
    return widget.strokes > 0 ? RepaintBoundary(child: mat) : mat;
  }
}

/// The club's name around the top of the rim, laid out one glyph at a time.
///
/// Curved type has no shortcut in Flutter: each character is its own layout
/// and the canvas is rotated under it. A name too long for the rim is set
/// smaller, so it never meets its own beginning.
class _RimText {
  _RimText(this.text) {
    _layOut(1);
    if (arc > _maxArc) {
      final factor = _maxArc / arc;
      dispose();
      _layOut(factor);
    }
  }

  final String text;
  final List<TextPainter> glyphs = [];
  double arc = 0;

  /// Three quarters of the way round.
  static const double _maxArc = 1.5 * math.pi;

  double get height => glyphs.fold(0, (h, g) => math.max(h, g.height));

  void _layOut(double factor) {
    final style = TextStyle(
      color: _matRimText,
      fontFamily: AppFonts.condensed,
      fontSize: 13 * factor,
      fontWeight: FontWeight.w700,
      letterSpacing: 3.2 * factor,
      height: 1,
    );
    arc = 0;
    for (final char in text.toUpperCase().characters) {
      final glyph = TextPainter(
        text: TextSpan(text: char, style: style),
        textDirection: TextDirection.ltr,
      )..layout();
      glyphs.add(glyph);
      arc += glyph.width / _rimRadius;
    }
  }

  void dispose() {
    for (final glyph in glyphs) {
      glyph.dispose();
    }
    glyphs.clear();
  }
}

/// Cardboard, print ink and pencil.
///
/// The colours are the mockup's, and they are the one place in the terminal
/// that does not come from [AppColors]: a beer mat is a physical object in
/// its own material, not a surface in the app's dark palette, and tinting it
/// navy would make it read as a card rather than as cardboard.
const Color _matCard = Color(0xffe6d7b0);
const Color _matRim = Color(0xffc7b48a);
const Color _matRimFaint = Color(0xffcdbd96);
const Color _matPrintInk = Color(0xffbfae86);
const Color _matPencil = Color(0xff1e2a44);
const Color _matRimText = Color(0xff8a7448);

/// Everything below is laid out in the mockup's own 240 × 240 space and
/// scaled to the widget, so the design's proportions survive any size.
const double _designSize = 240;
const Rect _printArea = Rect.fromLTRB(58, 60, 182, 106);

/// The middle of the band between the dashed guide and the inner ring, where
/// the club's name runs.
const double _rimRadius = 96;

/// Where the pencil draws. As wide as it can be with two groups side by side
/// still inside the inner ring, pencil thickness and wobble included.
const Rect _pencilArea = Rect.fromLTRB(65, 118, 175, 190);

/// The printed motif: a closed gate and three more uprights — a Deckel
/// somebody else has been keeping, which is what a coaster's artwork is.
const int _printStrokes = 8;

class _BeerMatPainter extends CustomPainter {
  _BeerMatPainter({
    required this.strokes,
    required this.progress,
    required this.rim,
  });

  final int strokes;

  /// 0 → 1 across the whole staggered draw.
  final double progress;
  final _RimText? rim;

  @override
  void paint(Canvas canvas, Size size) {
    assert(() {
      BeerMat.debugPaintCount++;
      return true;
    }());
    final scale = size.shortestSide / _designSize;
    canvas.save();
    canvas.scale(scale);

    const centre = Offset(_designSize / 2, _designSize / 2);
    _paintCardboard(canvas, centre);
    if (rim != null) _paintRimText(canvas, centre, rim!);
    _paintTally(
      canvas,
      tallyStrokes(_printStrokes, into: _printArea),
      colour: _matPrintInk,
      width: 5,
      fraction: (_) => 1,
      jitter: false,
    );
    if (strokes > 0) _paintPencil(canvas);

    canvas.restore();
  }

  void _paintCardboard(Canvas canvas, Offset centre) {
    canvas.drawCircle(centre, 118, Paint()..color = _matCard);

    final rim = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = _matRim;
    canvas.drawCircle(centre, 118, rim);

    // The dashed guide ring, drawn as short arcs: a dashed stroke has no
    // primitive in Flutter, and 96 two-degree ticks are cheaper than a
    // path effect would be.
    final dash = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5
      ..color = _matRim;
    const ticks = 96;
    for (var i = 0; i < ticks; i++) {
      final from = i * 2 * math.pi / ticks;
      canvas.drawArc(
        Rect.fromCircle(center: centre, radius: 108),
        from,
        2 * math.pi / ticks * 0.45,
        false,
        dash,
      );
    }

    canvas.drawCircle(
      centre,
      BeerMat.innerRingRadius,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1
        ..color = _matRimFaint,
    );
  }

  void _paintRimText(Canvas canvas, Offset centre, _RimText rim) {
    canvas.save();
    canvas.translate(centre.dx, centre.dy);
    // With the canvas unrotated, `translate(0, -_rimRadius)` is top dead centre
    // and a glyph painted there stands upright, base towards the middle of
    // the mat. Rotating the canvas by a positive angle walks that point
    // clockwise on screen (y grows downwards), so the word is centred on the
    // top and read left to right by starting half its arc anticlockwise.
    canvas.rotate(-rim.arc / 2);
    for (final tp in rim.glyphs) {
      final step = tp.width / _rimRadius;
      canvas.rotate(step / 2);
      canvas.save();
      canvas.translate(0, -_rimRadius);
      tp.paint(canvas, Offset(-tp.width / 2, -tp.height / 2));
      canvas.restore();
      canvas.rotate(step / 2);
    }
    canvas.restore();
  }

  /// Tonight's items, in pencil, one stroke at a time, each growing from
  /// its start point at a hand's pace — it sets off, runs, and stops, so the
  /// profile is ease-in-out rather than the flick of an ease-out.
  void _paintPencil(Canvas canvas) {
    final drawn = tallyStrokes(strokes, into: _pencilArea);
    final starts = BeerMat._startsFor(drawn);
    final total = starts.last + BeerMat.strokeLength(drawn.last);
    final elapsed = total * progress;
    _paintTally(
      canvas,
      drawn,
      colour: _matPencil,
      width: BeerMat.pencilWidth,
      jitter: true,
      fraction: (i) {
        final t = (elapsed - starts[i]).inMicroseconds /
            BeerMat.strokeLength(drawn[i]).inMicroseconds;
        return Curves.easeInOutSine.transform(t.clamp(0.0, 1.0));
      },
    );
  }

  /// Draws [strokes], each shortened to its own [fraction] of the way from
  /// start to end.
  ///
  /// [jitter] gives the pencil its crookedness — a fixed wobble derived from
  /// the stroke's index, never a random one: a mat that redrew itself
  /// differently every frame would shimmer.
  void _paintTally(
    Canvas canvas,
    List<TallyStroke> strokes, {
    required Color colour,
    required double width,
    required double Function(int index) fraction,
    required bool jitter,
  }) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = width
      ..color = colour;

    for (var i = 0; i < strokes.length; i++) {
      final t = fraction(i);
      if (t <= 0) continue;
      final stroke = strokes[i];
      final wobble = jitter ? Offset(((i * 7) % 5 - 2) / 2 * BeerMat.pencilWobble, 0) : Offset.zero;
      final start = stroke.start + wobble;
      final end = stroke.end - wobble;
      canvas.drawLine(start, Offset.lerp(start, end, t)!, paint);
    }
  }

  @override
  bool shouldRepaint(_BeerMatPainter old) =>
      old.strokes != strokes ||
      old.progress != progress ||
      old.rim != rim;
}
