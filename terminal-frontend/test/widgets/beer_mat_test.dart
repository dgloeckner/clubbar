import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:clubbar_terminal/config/app_config.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/tally.dart';
import 'package:clubbar_terminal/widgets/beer_mat.dart';

import '../test_helpers.dart';

/// Issue #929, move 2. The mat's *geometry* is pinned in
/// `test/utils/tally_test.dart`; what is left to hold here is the widget's
/// behaviour — that it draws itself out once and then stops, that reduced
/// motion skips the pencil entirely, and that a bare mat starts no ticker at
/// all (the discipline #760 holds the idle screen to, applied to a widget the
/// member bar wears for a whole session).
void main() {
  Future<void> pumpMat(
    WidgetTester tester, {
    required double size,
    int strokes = 0,
    String? rimText,
    bool disableAnimations = false,
  }) async {
    await tester.pumpWidget(
      MediaQuery(
        data: MediaQueryData(disableAnimations: disableAnimations),
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Center(
            child: BeerMat(size: size, strokes: strokes, rimText: rimText),
          ),
        ),
      ),
    );
    // The clock of an animation starts with the first frame after it.
    if (strokes > 0 && !disableAnimations) await tester.pump();
  }

  /// What the mat's painter draws, call by call, as it stands on this frame.
  List<Invocation> drawing(WidgetTester tester) {
    final canvas = TestRecordingCanvas();
    final paint = tester.widget<CustomPaint>(find.descendant(
        of: find.byType(BeerMat), matching: find.byType(CustomPaint)));
    paint.painter!.paint(canvas, tester.getSize(find.byType(BeerMat)));
    return [for (final recorded in canvas.invocations) recorded.invocation];
  }

  /// The pencil lines on this frame, in design units.
  List<({double length, double width})> pencilLines(WidgetTester tester) => [
        for (final call in drawing(tester))
          if (call.memberName == #drawLine)
            (
              length: ((call.positionalArguments[1] as Offset) -
                      (call.positionalArguments[0] as Offset))
                  .distance,
              width: (call.positionalArguments[2] as Paint).strokeWidth,
            ),
      ];

  /// How long each pencil stroke is on this frame, in design units.
  List<double> pencil(WidgetTester tester) =>
      [for (final line in pencilLines(tester)) line.length];

  // The receipt draws the mat at one of two sizes (#1129), and everything the
  // pencil does has to hold at both.
  for (final size in const [470.0, 360.0]) {
    group('at $size px', () {
      testWidgets('takes exactly the size it is given', (tester) async {
        await pumpMat(tester, size: size, strokes: 5, rimText: 'FRGS Ruderbar');
        await tester.pumpAndSettle();

        expect(tester.getSize(find.byType(BeerMat)), Size.square(size));
      });

      for (final strokes in const [1, 5, 6, 15]) {
        testWidgets('$strokes: nothing is left running once it is drawn',
            (tester) async {
          await pumpMat(tester, size: size, strokes: strokes);
          await tester.pump(BeerMat.pencilLeadIn);
          expect(tester.binding.transientCallbackCount, greaterThan(0));

          await tester.pump(BeerMat.drawDuration(strokes) - BeerMat.pencilLeadIn);
          // An animation notices that it is over on the frame after its last.
          await tester.pump(const Duration(milliseconds: 16));
          expect(tester.binding.transientCallbackCount, 0);
          expect(tester.binding.hasScheduledFrame, isFalse);
          expect(pencil(tester), hasLength(strokes));
        });
      }

      testWidgets('one pencil: no two strokes ever move in the same instant',
          (tester) async {
        await pumpMat(tester, size: size, strokes: 15);
        const frame = Duration(milliseconds: 20);
        var before = pencil(tester);
        expect(before, isEmpty, reason: 'a beat before the first stroke');

        var moved = 0;
        for (var at = Duration.zero;
            at < BeerMat.drawDuration(15);
            at += frame) {
          await tester.pump(frame);
          final now = pencil(tester);
          final growing = [
            for (var i = 0; i < now.length; i++)
              if (i >= before.length || now[i] != before[i]) i,
          ];
          expect(growing.length, lessThanOrEqualTo(1), reason: 'at $at');
          if (growing.isNotEmpty) {
            moved++;
            expect(growing.single, now.length - 1, reason: 'the newest one');
          }
          before = now;
        }
        expect(before, hasLength(15));
        // 3.5 s of the 5 s is pencil on the mat; the rest is lead-in and lifts.
        expect(moved, greaterThan(160), reason: 'the pencil was watched');
        expect(before[4], greaterThan(before[3]),
            reason: 'the diagonal is the longer line');
      });

      testWidgets('reduced motion: finished on the first frame, no ticker',
          (tester) async {
        await pumpMat(tester, size: size, strokes: 15);
        await tester.pumpAndSettle();
        final finished = pencil(tester);
        await tester.pumpWidget(const SizedBox.shrink());

        await pumpMat(tester,
            size: size, strokes: 15, disableAnimations: true);
        expect(pencil(tester), finished);
        expect(finished, hasLength(15));
        expect(tester.binding.transientCallbackCount, 0);
        expect(tester.binding.hasScheduledFrame, isFalse);
      });

      testWidgets('a changed stroke count redraws from the start',
          (tester) async {
        await pumpMat(tester, size: size, strokes: 5);
        await tester.pumpAndSettle();
        expect(pencil(tester), hasLength(5));

        await pumpMat(tester, size: size, strokes: 6);
        expect(pencil(tester), isEmpty, reason: 'a fresh mat, not a sixth line');
        await tester.pump(BeerMat.drawDuration(6));
        expect(pencil(tester), hasLength(6));
        await tester.pump(const Duration(milliseconds: 16));
        expect(tester.binding.transientCallbackCount, 0);
      });

      testWidgets('strokes and fills only: no blur, no mask, no save layer',
          (tester) async {
        await pumpMat(tester,
            size: size, strokes: 15, rimText: 'FRGS Ruderbar');
        await tester.pump(BeerMat.drawDuration(15) * 0.5);

        final calls = drawing(tester);
        expect(calls, isNotEmpty);
        for (final call in calls) {
          expect(call.memberName, isNot(#saveLayer));
          for (final paint in call.positionalArguments.whereType<Paint>()) {
            expect(paint.maskFilter, isNull);
            expect(paint.imageFilter, isNull);
            expect(paint.shader, isNull);
          }
        }
        await tester.pumpAndSettle();
      });
    });
  }

  group('geometry', () {
    test('every pencil stroke stays inside the inner ring, for every count', () {
      // Its thickness and its wobble included: a pencil line that crosses the
      // printed ring reads as a misprint at 470 px.
      for (var count = 1; count <= kTallyMaxStrokes; count++) {
        final pencil = BeerMatPencil(count);
        expect(pencil.lines, hasLength(count));
        for (final point in pencil.lines.expand((l) => [l.start, l.end])) {
          expect((point - const Offset(120, 120)).distance + pencil.width / 2,
              lessThan(BeerMat.innerRingRadius - 1),
              reason: '$count strokes, $point');
        }
      }
    });

    test('scale and pencil width, for every count', () {
      // From #1135. The pencil follows the scale, so three gates have paper
      // between their uprights; it never gets thinner than 0.8 or thicker
      // than 1.1 of its own width.
      const expected = {
        1: (1.25, 7.15),
        2: (1.25, 7.15),
        3: (1.25, 7.15),
        4: (1.25, 7.15),
        5: (1.25, 7.15),
        6: (1.25, 7.15),
        7: (1.12, 7.15),
        8: (0.98, 6.37),
        9: (0.87, 5.67),
        10: (0.78, 5.2),
        11: (0.69, 5.2),
        12: (0.69, 5.2),
        13: (0.69, 5.2),
        14: (0.69, 5.2),
        15: (0.69, 5.2),
      };
      for (final MapEntry(key: count, value: (scale, width))
          in expected.entries) {
        final pencil = BeerMatPencil(count);
        expect(pencil.scale, closeTo(scale, 0.005), reason: '$count strokes');
        expect(pencil.width, closeTo(width, 0.01), reason: '$count strokes');
      }
    });

    test('there is paper between any two uprights', () {
      // At fifteen strokes the old pencil left none: two dark blocks.
      for (var count = 2; count <= kTallyMaxStrokes; count++) {
        final pencil = BeerMatPencil(count);
        for (var i = 1; i < count; i++) {
          if (i % 5 == 4 || i % 5 == 0) continue;
          final before = pencil.lines[i - 1], line = pencil.lines[i];
          final gap = math.min(line.start.dx - before.start.dx,
              line.end.dx - before.end.dx);
          expect(gap - pencil.width, greaterThan(pencil.width),
              reason: 'strokes $i and ${i + 1} of $count');
        }
      }
    });

    test("the club's name keeps clear of the pencil, however long it is",
        () async {
      await loadRealFonts();
      for (final name in [
        'Club Bar',
        'FRGS Ruderbar',
        'Rudergesellschaft Treviris 1921 Trier e. V. Clubheim an der Mosel',
      ]) {
        final rim = BeerMat.rimTextExtent(name);
        expect(rim.innermost, greaterThan(BeerMat.innerRingRadius + 2),
            reason: name);
        expect(rim.arc, lessThanOrEqualTo(1.5 * math.pi + 0.01),
            reason: '$name must not meet its own beginning');
      }
    });
  });

  testWidgets('a mat with no strokes draws no line at all', (tester) async {
    // Cardboard, rings and the club's name. Its artwork used to be a tally of
    // eight, which at 470 px read as eight strokes already kept (#1135).
    for (final size in [20.0, 360.0, 470.0]) {
      await pumpMat(tester, size: size, rimText: 'FRGS Ruderbar');
      expect(pencilLines(tester), isEmpty, reason: 'at $size px');
    }
  });

  testWidgets('a bare mat produces no frames', (tester) async {
    // What the member bar wears. A ticker here would run for as long as a
    // session lasts, for nothing.
    await pumpMat(tester, size: 20);
    await tester.pump();

    expect(SchedulerBinding.instance.hasScheduledFrame, isFalse);
    expect(tester.binding.transientCallbackCount, 0);
  });

  group('schedule', () {
    test('the pencil waits until the receipt has landed, and a beat more', () {
      expect(BeerMat.pencilLeadIn,
          AppAnimations.receiptScaleIn + BeerMat.pencilPause);
      expect(BeerMat.pencilLeadIn, const Duration(milliseconds: 450));
      for (var count = 1; count <= kTallyMaxStrokes; count++) {
        expect(BeerMatPencil(count).starts.first, BeerMat.pencilLeadIn);
      }
    });

    test('one pencil: a stroke starts once the last is down and lifted', () {
      for (var count = 1; count <= kTallyMaxStrokes; count++) {
        final pencil = BeerMatPencil(count);
        expect(pencil.starts, hasLength(count));
        for (var i = 1; i < count; i++) {
          expect(pencil.starts[i],
              pencil.starts[i - 1] + pencil.durations[i - 1] + pencil.lift,
              reason: 'stroke ${i + 1} of $count');
          expect(pencil.lift, greaterThan(const Duration(milliseconds: 60)));
        }
        expect(pencil.total, pencil.starts.last + pencil.durations.last);
        expect(BeerMat.drawDuration(count), pencil.total);
      }
      expect(BeerMat.drawDuration(0), Duration.zero);
    });

    test('up to eight strokes, the pace of a hand', () {
      for (var count = 1; count <= 8; count++) {
        final pencil = BeerMatPencil(count);
        expect(pencil.lift, const Duration(milliseconds: 90));
        for (var i = 0; i < count; i++) {
          expect(pencil.durations[i],
              Duration(milliseconds: i % 5 == 4 ? 420 : 300),
              reason: 'stroke ${i + 1} of $count');
        }
      }
    });

    test('five seconds at most, lead-in included', () {
      var before = Duration.zero;
      for (var count = 1; count <= kTallyMaxStrokes; count++) {
        final total = BeerMat.drawDuration(count);
        expect(total, lessThanOrEqualTo(const Duration(seconds: 5)),
            reason: '$count strokes');
        expect(total, greaterThanOrEqualTo(before - const Duration(milliseconds: 1)),
            reason: 'more strokes are never quicker');
        before = total;
      }
      expect(before, greaterThan(const Duration(milliseconds: 4999)));
      expect(before, lessThan(AppConfig.receiptAutoReturnDelay));
    });

    test('hurried strokes keep their proportions', () {
      final pencil = BeerMatPencil(15);
      final pace = pencil.durations.first.inMicroseconds /
          BeerMat.strokeDraw.inMicroseconds;
      expect(pace, lessThan(1));
      expect(pencil.durations[4].inMicroseconds,
          closeTo(BeerMat.gateDraw.inMicroseconds * pace, 2));
      expect(pencil.lift.inMicroseconds,
          closeTo(BeerMat.strokeLift.inMicroseconds * pace, 2));
    });
  });

  group('frame by frame at 60 fps', () {
    const frame = Duration(microseconds: 16667);

    for (final strokes in [for (var n = 1; n <= kTallyMaxStrokes; n++) n]) {
      testWidgets('$strokes: no mark is ever a dot, and none comes early',
          (tester) async {
        await pumpMat(tester, size: 470, strokes: strokes);
        final total = BeerMat.drawDuration(strokes);
        var painted = 0;
        for (var at = Duration.zero; at <= total + frame; at += frame) {
          final lines = pencilLines(tester);
          if (at <= BeerMat.pencilLeadIn) {
            expect(lines, isEmpty, reason: 'at $at');
          }
          for (final line in lines) {
            // The line itself, without the round caps that lengthen it: a
            // mark one width long would still be an oval.
            expect(line.length, greaterThan(line.width), reason: 'at $at');
          }
          painted = math.max(painted, lines.length);
          await tester.pump(frame);
        }
        expect(painted, strokes);
      });
    }

    testWidgets('a stroke is a line the instant it appears', (tester) async {
      // Whatever the phase of the frames: a millisecond after its start.
      for (final strokes in const [1, 5, 15]) {
        final pencil = BeerMatPencil(strokes);
        for (var i = 0; i < strokes; i++) {
          await tester.pumpWidget(const SizedBox.shrink());
          await pumpMat(tester, size: 470, strokes: strokes);
          await tester.pump(pencil.starts[i] + const Duration(milliseconds: 1));
          final lines = pencilLines(tester);
          expect(lines, hasLength(i + 1));
          expect(lines.last.length, greaterThan(lines.last.width));
          expect(lines.last.length, lessThan(3 * lines.last.width),
              reason: 'it appears as the start of a stroke, not as half of it');
        }
      }
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('a stroke only ever grows, and sets off and stops gently',
        (tester) async {
      await pumpMat(tester, size: 470, strokes: 1);
      await tester.pump(BeerMat.pencilLeadIn);
      final lengths = <double>[];
      for (var at = Duration.zero; at < BeerMat.strokeDraw; at += frame) {
        await tester.pump(frame);
        lengths.add(pencil(tester).single);
      }
      final steps = [
        for (var i = 1; i < lengths.length; i++) lengths[i] - lengths[i - 1],
      ];
      expect(steps.every((s) => s >= 0), isTrue);
      final fastest = steps.reduce(math.max);
      expect(steps.first, lessThan(fastest / 2));
      expect(steps.last, lessThan(fastest / 2));
    });
  });

  testWidgets('renders at every size without overflowing or throwing',
      (tester) async {
    for (final size in [20.0, 120.0, 360.0, 470.0]) {
      for (final strokes in [0, 1, 5, 15]) {
        await pumpMat(
          tester,
          size: size,
          strokes: strokes,
          rimText: 'FRGS Ruderbar',
          disableAnimations: true,
        );
        await tester.pump();
        expect(tester.takeException(), isNull,
            reason: 'size $size, $strokes strokes');
      }
    }
  });
}
