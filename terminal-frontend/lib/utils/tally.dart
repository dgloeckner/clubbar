import 'dart:math' as math;
import 'dart:ui' show Offset;

/// One pencil stroke on the Bierdeckel: where it starts and where it ends,
/// in whatever coordinate space [tallyLayout] was asked to fit.
class TallyStroke {
  const TallyStroke({
    required this.start,
    required this.end,
    required this.isGate,
  });

  final Offset start;
  final Offset end;

  /// Whether this is the diagonal that closes a gate of five. Drawn last
  /// within its group, the way a Deckel is actually kept.
  final bool isGate;

  @override
  String toString() => 'TallyStroke($start → $end, gate: $isGate)';
}

/// The strokes of one mat and the [scale] they were fitted at, which whoever
/// draws them needs to choose a pencil that suits.
class TallyLayout {
  const TallyLayout({required this.scale, required this.strokes});

  final double scale;
  final List<TallyStroke> strokes;
}

/// The most strokes a mat will ever draw — three closed gates.
///
/// A round a person carries from a bar does not exceed this; a cart of thirty
/// sauna tokens is a dispenser sale, not an evening, and three closed gates
/// say "a lot" well enough. Beyond it the mat stops rather than shrinking to
/// illegibility.
const int kTallyMaxStrokes = 15;

/// How many strokes a receipt's [quantities] come to.
///
/// **Quantities, not lines.** "2 × Helles" is two strokes; the member bought
/// two beers and the mat says two. Negative or nonsensical quantities are
/// floored at zero, and the whole is capped at [kTallyMaxStrokes].
int tallyStrokeCount(Iterable<int> quantities) {
  var total = 0;
  for (final q in quantities) {
    if (q > 0) total += q;
  }
  return math.min(total, kTallyMaxStrokes);
}

/// Natural geometry, before the fit. One gate is four uprights of
/// [_uprightHeight] spaced [_uprightGap] apart, closed by a diagonal that
/// overhangs [_diagonalOverhang] on each side — the proportions of the
/// mockup's mat, so the fitted result matches the design at one gate.
const double _uprightHeight = 52;
const double _uprightGap = 20;
const double _diagonalOverhang = 12;

/// Air between two gates on the same row, and between two rows.
const double _groupGap = 20;
const double _rowGap = 16;

/// Gates per row. Three gates side by side would be wider than the mat's
/// waist; two and then one below reads as a Deckel that has been kept a
/// while, which is exactly what fifteen strokes means.
const int _groupsPerRow = 2;

/// The strokes for [count] items, laid out as gates of five and fitted into
/// the circle of radius [reach] around [centre].
///
/// A circle because a mat is one: the ends of every stroke lie within [reach]
/// of the centre, which gives a short round far more room than any rectangle
/// inside the same ring would. The layout is built at its natural size around
/// the centre and scaled uniformly, up to [maxScale] and no further — a single
/// stroke stays a stroke rather than becoming a fence post. Strokes come back
/// in drawing order: within a group the uprights left to right, then the
/// diagonal.
///
/// Pure geometry with no randomness and no clock, so a test can pin it.
TallyLayout tallyLayout(
  int count, {
  required Offset centre,
  required double reach,
  required double maxScale,
}) {
  final n = count.clamp(0, kTallyMaxStrokes);
  if (n == 0) return TallyLayout(scale: maxScale, strokes: const []);

  final natural = _naturalStrokes(n);
  final farthest = natural
      .expand((stroke) => [stroke.start, stroke.end])
      .map((point) => point.distance)
      .reduce(math.max);
  final scale = math.min(maxScale, reach / farthest);

  return TallyLayout(
    scale: scale,
    strokes: [
      for (final stroke in natural)
        TallyStroke(
          start: centre + stroke.start * scale,
          end: centre + stroke.end * scale,
          isGate: stroke.isGate,
        ),
    ],
  );
}

/// [n] strokes at their natural size, their rows centred on the origin.
List<TallyStroke> _naturalStrokes(int n) {
  // Gates of five, the last one short if the count does not divide.
  final groups = <int>[];
  for (var left = n; left > 0; left -= 5) {
    groups.add(math.min(5, left));
  }

  final rows = <List<int>>[];
  for (var i = 0; i < groups.length; i += _groupsPerRow) {
    rows.add(groups.sublist(i, math.min(i + _groupsPerRow, groups.length)));
  }

  final height = rows.length * _uprightHeight + (rows.length - 1) * _rowGap;
  final strokes = <TallyStroke>[];
  for (var r = 0; r < rows.length; r++) {
    final top = -height / 2 + r * (_uprightHeight + _rowGap);
    var x = -_rowWidth(rows[r]) / 2;
    for (final group in rows[r]) {
      strokes.addAll(_group(group, left: x, top: top));
      x += _groupWidth(group) + _groupGap;
    }
  }
  return strokes;
}

/// Natural width of a group of [k] strokes (1..5).
double _groupWidth(int k) => k >= 5
    // Four uprights plus the diagonal's overhang on both sides.
    ? 3 * _uprightGap + 2 * _diagonalOverhang
    : (k - 1) * _uprightGap;

double _rowWidth(List<int> groups) =>
    groups.map(_groupWidth).reduce((a, b) => a + b) +
    (groups.length - 1) * _groupGap;

/// One group placed at ([left], [top]).
List<TallyStroke> _group(int k, {required double left, required double top}) {
  // A closed gate's uprights start one overhang in, so the diagonal's ends
  // land outside them the way a pencil actually crosses a gate.
  final firstUpright = k >= 5 ? left + _diagonalOverhang : left;

  final uprights = math.min(k, 4);
  return [
    for (var i = 0; i < uprights; i++)
      TallyStroke(
        start: Offset(firstUpright + i * _uprightGap, top),
        end: Offset(firstUpright + i * _uprightGap, top + _uprightHeight),
        isGate: false,
      ),
    if (k >= 5)
      // Bottom-left to top-right, drawn last: the stroke that closes the gate.
      TallyStroke(
        start: Offset(left, top + _uprightHeight * 0.88),
        end: Offset(left + _groupWidth(5), top + _uprightHeight * 0.12),
        isGate: true,
      ),
  ];
}
