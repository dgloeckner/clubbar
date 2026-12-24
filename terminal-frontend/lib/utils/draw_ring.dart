import 'dart:math' as math;

import 'package:flutter/painting.dart';

/// Strokes a full circle as two half arcs.
///
/// **Use this for any ring whose radius can pass 181 px, instead of
/// [Canvas.drawCircle] or a circular [Border].** The engine draws a whole
/// circle as a square in which every pixel measures its distance to the
/// centre, in 16-bit floats on a GPU. 256² no longer fits one, so in a real
/// window every pixel further out than 256 px came out covered: four solid
/// corners around the ring. An arc takes another path and is clean.
///
/// `flutter test` renders in software and never shows this;
/// `test/widgets/large_circles_test.dart` therefore holds the drawing calls.
/// The distance counts in the canvas's own units, which is why the
/// Bierdeckel, drawn at radius 118 and scaled up, needs none of it.
void drawRing(Canvas canvas, Offset center, double radius, Paint paint) {
  assert(paint.style == PaintingStyle.stroke);
  final rect = Rect.fromCircle(center: center, radius: radius);
  canvas
    ..drawArc(rect, 0, math.pi, false, paint)
    ..drawArc(rect, math.pi, math.pi, false, paint);
}
