import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:clubbar_terminal/utils/tally.dart';

/// Issue #929, move 2. The mat's geometry is a pure function, so these are
/// the coaster's goldens: the shape of one stroke, of a closed gate of five
/// and of three full gates, pinned by their coordinates rather than by a
/// screenshot. A pixel golden of a hand-drawn pencil line would fail on a
/// font hint or an anti-aliasing change and say nothing about the layout.
void main() {
  const centre = Offset(120, 120);
  const reach = 75.0;
  TallyLayout layoutOf(int count, {double maxScale = 1}) =>
      tallyLayout(count, centre: centre, reach: reach, maxScale: maxScale);

  group('tallyStrokeCount', () {
    test('sums quantities, it does not count lines', () {
      // "2 × Helles, 2 × Wasser, 1 × Brezel" is five strokes, not three.
      expect(tallyStrokeCount([2, 2, 1]), 5);
      expect(tallyStrokeCount([1]), 1);
    });

    test('sixteen items draw fifteen', () {
      expect(tallyStrokeCount([16]), 15);
      expect(tallyStrokeCount([10, 10, 10]), 15);
      expect(kTallyMaxStrokes, 15);
    });

    test('an empty or nonsensical receipt draws nothing', () {
      expect(tallyStrokeCount(const []), 0);
      expect(tallyStrokeCount([0, -3]), 0);
    });
  });

  group('tallyLayout', () {
    test('nothing to draw is no strokes at all', () {
      expect(layoutOf(0).strokes, isEmpty);
      expect(layoutOf(-1).strokes, isEmpty);
    });

    test('one item is one upright on the centre', () {
      final stroke = layoutOf(1).strokes.single;
      expect(stroke.isGate, isFalse);
      expect(stroke.start.dx, closeTo(centre.dx, 0.01));
      expect(stroke.end.dx, closeTo(centre.dx, 0.01));
      expect(stroke.end.dy - stroke.start.dy, closeTo(52, 0.01));
      expect((stroke.start.dy + stroke.end.dy) / 2, closeTo(centre.dy, 0.01));
    });

    test('a layout with room to spare grows to the cap and no further', () {
      // Two and a half times would fit: a lone stroke stays a stroke rather
      // than becoming a fence post.
      final grown = layoutOf(1, maxScale: 1.25);
      expect(grown.scale, 1.25);
      final stroke = grown.strokes.single;
      expect(stroke.end.dy - stroke.start.dy, closeTo(65, 0.01));
    });

    test('five items are four uprights closed by a diagonal, drawn last', () {
      final strokes = layoutOf(5).strokes;
      expect(strokes, hasLength(5));

      expect(strokes.take(4).every((s) => !s.isGate), isTrue);
      expect(strokes.last.isGate, isTrue);

      // Uprights left to right, evenly spaced.
      final xs = strokes.take(4).map((s) => s.start.dx).toList();
      for (var i = 1; i < xs.length; i++) {
        expect(xs[i] - xs[i - 1], closeTo(20, 0.01));
      }

      // The diagonal runs bottom-left to top-right and overhangs the
      // uprights on both sides — the way a pencil actually crosses a gate.
      final gate = strokes.last;
      expect(gate.start.dx, lessThan(xs.first));
      expect(gate.end.dx, greaterThan(xs.last));
      expect(gate.end.dy, lessThan(gate.start.dy));
    });

    test('a gate of five is closed before a sixth stroke begins', () {
      for (var count = 0; count <= kTallyMaxStrokes; count++) {
        final strokes = layoutOf(count).strokes;
        expect(strokes, hasLength(count));
        for (var i = 0; i < strokes.length; i++) {
          expect(strokes[i].isGate, i % 5 == 4,
              reason: 'stroke ${i + 1} of $count');
        }
      }
    });

    test('fifteen is three gates in two rows, centred on the mat', () {
      final strokes = layoutOf(15).strokes;
      expect(strokes.where((s) => s.isGate), hasLength(3));

      // Two rows: the tops of the uprights take exactly two values.
      final uprights = strokes.where((s) => !s.isGate);
      final tops =
          uprights.map((s) => s.start.dy.toStringAsFixed(2)).toSet();
      expect(tops, hasLength(2));

      expect((uprights.first.start.dy + uprights.last.end.dy) / 2,
          closeTo(centre.dy, 0.01));
    });

    test('it is fitted to a circle: the farthest end lies on the reach', () {
      // From eight strokes on the natural size does not fit; what is scaled
      // down touches the circle, so no room is given away.
      for (var count = 1; count <= kTallyMaxStrokes; count++) {
        final layout = layoutOf(count, maxScale: 1.25);
        final farthest = layout.strokes
            .expand((s) => [s.start, s.end])
            .map((p) => (p - centre).distance)
            .reduce(math.max);
        if (layout.scale < 1.25) {
          expect(farthest, closeTo(reach, 0.01), reason: '$count strokes');
        } else {
          expect(farthest, lessThanOrEqualTo(reach), reason: '$count strokes');
        }
      }
    });

    test('the layout is deterministic — the same mat twice over', () {
      expect(layoutOf(9).strokes.toString(), layoutOf(9).strokes.toString());
    });
  });
}
