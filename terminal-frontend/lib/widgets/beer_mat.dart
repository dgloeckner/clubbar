import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/tally.dart';

/// The club's Bierdeckel: a cardboard coaster with the club's name around the
/// rim and, when a booking has just landed, tonight's items pencilled onto it
/// (#929, move 2).
///
/// German has the idiom ready — *das kommt auf den Deckel*, *einen Strich
/// machen* — and the app already calls the tab a Deckel, so the receipt draws
/// the object the word names instead of a green tick. The coaster carries no
/// artwork: its motif used to be a printed tally, and a printed stroke beside
/// a pencilled one reads as a stroke somebody already owes (#1135). Every line
/// on the mat is the pencil's, and what it says is one stroke per item on
/// **this** receipt.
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
/// [BeerMatPencil]. That is slower than the buying loop's motion, and allowed
/// to be: nothing waits on it. The pencil is the receipt's content, not a
/// reward gating the next tap, and a tap dismisses the receipt at any point
/// of the draw. A long round is drawn faster, so that the mat is finished
/// after [drawLimit] whatever is on it. Under reduced motion
/// ([MediaQuery.maybeDisableAnimationsOf]) the mat renders finished on its
/// first frame and starts no ticker at all.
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
  /// member bar wears beside the balance.
  ///
  /// Callers pass [tallyStrokeCount], which sums quantities and caps at
  /// [kTallyMaxStrokes]; the layout clamps again rather than trusting it.
  final int strokes;

  /// The club's name, printed around the rim (`instance_name`, ADR-0034).
  ///
  /// Ignored below [_rimTextMinSize] — the small mat on the member bar is a
  /// glyph, and type that cannot be read is just texture.
  final String? rimText;

  /// The beat between the receipt landing and the pencil touching the mat.
  static const Duration pencilPause = Duration(milliseconds: 150);

  /// How long after the mat appears the first stroke starts. The mat appears
  /// with the receipt, which is still scaling and fading in: a stroke drawn
  /// onto that would start on a mat that is grey and not yet its size.
  static final Duration pencilLeadIn =
      AppAnimations.receiptScaleIn + pencilPause;

  /// How long an upright takes to draw…
  static const Duration strokeDraw = Duration(milliseconds: 300);

  /// …the diagonal that closes a gate, a longer line at the same pace…
  static const Duration gateDraw = Duration(milliseconds: 420);

  /// …and the lift of the hand between one stroke and the next.
  static const Duration strokeLift = Duration(milliseconds: 90);

  /// The longest a mat may take to draw itself out, [pencilLeadIn] included.
  /// A round that would take longer at the pace above is drawn faster.
  static const Duration drawLimit = Duration(seconds: 5);

  /// How often any mat has painted, counted in debug builds only.
  ///
  /// The mat is the most expensive thing on the receipt to paint, and what
  /// matters is that nothing *beside* it makes it paint. That is not visible
  /// from outside, so the tests read it here.
  @visibleForTesting
  static int debugPaintCount = 0;

  /// The ring the pencil stays inside, in the 240 design space.
  @visibleForTesting
  static const double innerRingRadius = 84;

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
  static Duration drawDuration(int strokes) => BeerMatPencil(strokes).total;

  @override
  State<BeerMat> createState() => _BeerMatState();
}

// A plain [TickerProviderStateMixin], not the Single variant: a mat whose
// stroke count changes — the same member scanning again on the receipt
// screen — throws the old controller away and builds a new one, which is a
// second ticker from this State's point of view.
class _BeerMatState extends State<BeerMat> with TickerProviderStateMixin {
  AnimationController? _controller;

  /// What the pencil draws and when, worked out once per stroke count rather
  /// than once per frame.
  late BeerMatPencil _pencil = BeerMatPencil(widget.strokes);

  /// The club's name, laid out once per name rather than once per frame: the
  /// pencil repaints the mat for up to five seconds.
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
      _pencil = BeerMatPencil(widget.strokes);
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
      duration: _pencil.total,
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
          pencil: _pencil,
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

/// Cardboard, print and pencil.
///
/// The colours are the mockup's, and they are the one place in the terminal
/// that does not come from [AppColors]: a beer mat is a physical object in
/// its own material, not a surface in the app's dark palette, and tinting it
/// navy would make it read as a card rather than as cardboard.
const Color _matCard = Color(0xffe6d7b0);
const Color _matRim = Color(0xffc7b48a);
const Color _matRimFaint = Color(0xffcdbd96);
const Color _matPencil = Color(0xff1e2a44);
const Color _matRimText = Color(0xff8a7448);

/// Everything below is laid out in the mockup's own 240 × 240 space and
/// scaled to the widget, so the design's proportions survive any size.
const double _designSize = 240;
const Offset _matCentre = Offset(_designSize / 2, _designSize / 2);

/// The middle of the band between the dashed guide and the inner ring, where
/// the club's name runs.
const double _rimRadius = 96;

/// What the pencil draws on a mat of a given number of strokes, and when: the
/// lines, how thick it is, and the schedule. All of it in the 240 design space
/// and none of it dependent on a frame, so it can be pinned without one.
class BeerMatPencil {
  factory BeerMatPencil(int strokes) {
    final layout = tallyLayout(
      strokes,
      centre: _matCentre,
      reach: _reach,
      maxScale: _maxScale,
    );

    // The hand's own pace, and how much of it the limit leaves.
    Duration paceOf(TallyStroke stroke) =>
        stroke.isGate ? BeerMat.gateDraw : BeerMat.strokeDraw;
    final drawn = layout.strokes;
    final unhurried = drawn.map(paceOf).fold(Duration.zero, (a, b) => a + b) +
        BeerMat.strokeLift * math.max(0, drawn.length - 1);
    final available = BeerMat.drawLimit - BeerMat.pencilLeadIn;
    Duration hurry(Duration d) => unhurried <= available
        ? d
        // Rounded down, so the sum cannot come out past the limit.
        : d * available.inMicroseconds ~/ unhurried.inMicroseconds;

    final lift = hurry(BeerMat.strokeLift);
    final starts = <Duration>[];
    final durations = <Duration>[];
    var at = BeerMat.pencilLeadIn;
    for (final stroke in drawn) {
      starts.add(at);
      durations.add(hurry(paceOf(stroke)));
      at += durations.last + lift;
    }

    final wobble = _wobble * math.min(1.0, layout.scale);
    return BeerMatPencil._(
      scale: layout.scale,
      width: _width * layout.scale.clamp(0.8, 1.1),
      lines: [
        for (var i = 0; i < drawn.length; i++) _crooked(drawn[i], i, wobble),
      ],
      starts: starts,
      durations: durations,
      lift: lift,
    );
  }

  const BeerMatPencil._({
    required this.scale,
    required this.width,
    required this.lines,
    required this.starts,
    required this.durations,
    required this.lift,
  });

  /// How far from the centre a stroke may end: the inner ring at 84, less half
  /// the pencil, its wobble and some air.
  static const double _reach = 75;

  /// How far a short round is enlarged.
  static const double _maxScale = 1.25;

  /// The pencil at a scale of one. It follows the scale, within limits: three
  /// gates drawn with the pencil of a single stroke are three dark blocks.
  static const double _width = 6.5;

  /// How far to either side a stroke's ends may stand off the straight.
  static const double _wobble = 1.2;

  /// How long a stroke is, in pencil widths, the moment it appears.
  static const double _headStart = 1.5;

  final double scale;
  final double width;

  /// The strokes as drawn, in drawing order, crookedness included.
  final List<({Offset start, Offset end})> lines;

  /// When each stroke begins, how long it takes, and the hand's lift between
  /// two of them.
  final List<Duration> starts;
  final List<Duration> durations;
  final Duration lift;

  /// How long the whole mat takes, the lead-in included.
  Duration get total =>
      lines.isEmpty ? Duration.zero : starts.last + durations.last;

  /// A fixed wobble derived from the stroke's index, never a random one: a mat
  /// that redrew itself differently every frame would shimmer.
  static ({Offset start, Offset end}) _crooked(
      TallyStroke stroke, int index, double wobble) {
    final off = Offset(((index * 7) % 5 - 2) / 2 * wobble, 0);
    return (start: stroke.start + off, end: stroke.end - off);
  }

  /// How far stroke [i] has got [elapsed] into the drawing: the end of its
  /// line, or null while the pencil has not touched the mat for it.
  ///
  /// It grows at a hand's pace — it sets off, runs, and stops, so the profile
  /// is ease-in-out rather than the flick of an ease-out. But it does not grow
  /// from nothing: with round caps the first frames of a line shorter than the
  /// pencil is wide are a dot, and at 470 px a dot reads as a blot. The stroke
  /// appears [_headStart] widths long and grows from there.
  Offset? tipAt(int i, Duration elapsed) {
    final drawing = elapsed - starts[i];
    if (drawing <= Duration.zero) return null;
    final (:start, :end) = lines[i];
    final t = Curves.easeInOutSine.transform(
        math.min(1, drawing.inMicroseconds / durations[i].inMicroseconds));
    final head = _headStart * width / (end - start).distance;
    return Offset.lerp(start, end, head + (1 - head) * t);
  }
}

class _BeerMatPainter extends CustomPainter {
  _BeerMatPainter({
    required this.pencil,
    required this.progress,
    required this.rim,
  });

  final BeerMatPencil pencil;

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

    _paintCardboard(canvas, _matCentre);
    if (rim != null) _paintRimText(canvas, _matCentre, rim!);
    _paintPencil(canvas);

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

  /// Tonight's items, in pencil, one stroke at a time.
  void _paintPencil(Canvas canvas) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = pencil.width
      ..color = _matPencil;

    final elapsed = pencil.total * progress;
    for (var i = 0; i < pencil.lines.length; i++) {
      final tip = pencil.tipAt(i, elapsed);
      // One pencil: nothing after this one has started either.
      if (tip == null) break;
      canvas.drawLine(pencil.lines[i].start, tip, paint);
    }
  }

  @override
  bool shouldRepaint(_BeerMatPainter old) =>
      old.pencil != pencil ||
      old.progress != progress ||
      old.rim != rim;
}
