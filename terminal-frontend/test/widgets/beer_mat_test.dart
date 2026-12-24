import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:clubbar_terminal/config/app_config.dart';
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

  /// How long each pencil stroke is on this frame, in design units.
  List<double> pencil(WidgetTester tester) => [
        for (final call in drawing(tester))
          if (call.memberName == #drawLine &&
              (call.positionalArguments[2] as Paint).color.toARGB32() ==
                  0xff1e2a44)
            ((call.positionalArguments[1] as Offset) -
                    (call.positionalArguments[0] as Offset))
                .distance,
      ];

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
        expect(moved, greaterThan(200), reason: 'the pencil was watched');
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
      const reach = BeerMat.innerRingRadius -
          BeerMat.pencilWidth / 2 -
          BeerMat.pencilWobble;
      for (var count = 0; count <= kTallyMaxStrokes; count++) {
        final strokes = tallyStrokes(count, into: BeerMat.pencilArea);
        expect(strokes, hasLength(count));
        for (final point in strokes.expand((s) => [s.start, s.end])) {
          expect((point - const Offset(120, 120)).distance,
              lessThanOrEqualTo(reach),
              reason: '$count strokes, $point');
        }
      }
    });

    test('a gate of five is closed before a sixth stroke begins', () {
      for (var count = 0; count <= kTallyMaxStrokes; count++) {
        final strokes = tallyStrokes(count, into: BeerMat.pencilArea);
        for (var i = 0; i < strokes.length; i++) {
          expect(strokes[i].isGate, i % 5 == 4,
              reason: 'stroke ${i + 1} of $count');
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

  testWidgets('a bare mat produces no frames', (tester) async {
    // What the member bar wears: printed motif, no pencil. A ticker here
    // would run for as long as a session lasts, for nothing.
    await pumpMat(tester, size: 20);
    await tester.pump();

    expect(SchedulerBinding.instance.hasScheduledFrame, isFalse);
    expect(tester.binding.transientCallbackCount, 0);
  });

  test('one pencil: strokes are drawn one after another, never two at once',
      () {
    final starts = BeerMat.strokeStarts(5);
    final strokes = tallyStrokes(5, into: const Rect.fromLTWH(0, 0, 100, 100));

    // A beat first, so the eye is on the mat before anything moves.
    expect(starts.first, BeerMat.pencilLeadIn);
    for (var i = 1; i < starts.length; i++) {
      expect(
        starts[i] - starts[i - 1],
        BeerMat.strokeLength(strokes[i - 1]) + BeerMat.strokeLift,
        reason: 'stroke $i starts once stroke ${i - 1} is down '
            'and the hand has lifted',
      );
    }
    expect(
      BeerMat.drawDuration(5),
      starts.last + BeerMat.gateDraw,
      reason: 'the diagonal is drawn last, and the mat is done when it is',
    );
  });

  test('the diagonal is the longer line, and takes longer', () {
    expect(BeerMat.gateDraw, greaterThan(BeerMat.strokeDraw));
    final strokes = tallyStrokes(5, into: const Rect.fromLTWH(0, 0, 100, 100));
    expect(strokes.last.isGate, isTrue);
    expect(BeerMat.strokeLength(strokes.last), BeerMat.gateDraw);
    expect(BeerMat.strokeLength(strokes.first), BeerMat.strokeDraw);
  });

  testWidgets("even fifteen strokes finish inside the receipt's dwell",
      (tester) async {
    // Slower than the buying loop's motion, and allowed to be: nothing waits
    // on the pencil, a tap dismisses the receipt mid-draw, and even the cap
    // lands before the receipt would leave on its own.
    expect(
      BeerMat.drawDuration(15),
      lessThan(AppConfig.receiptAutoReturnDelay),
    );
    expect(BeerMat.drawDuration(0), Duration.zero);

    await pumpMat(tester, size: 470, strokes: 15);
    await tester.pump(BeerMat.drawDuration(15));
    await tester.pumpAndSettle();
    expect(tester.binding.transientCallbackCount, 0);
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
