import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

/// Where the stills go, or null when this run records nothing.
///
/// The walkthrough runs in the ordinary unit suite — that is what keeps a
/// clip from breaking unnoticed — and there it only asserts. It writes PNGs
/// when `scripts/build-terminal-walkthrough.sh` sets this variable.
const String kScreenshotsVariable = 'WALKTHROUGH_SCREENSHOTS';

/// The longest caption `scripts/walkthrough-clip.sh` will draw on one line.
/// Checked here too, so a caption that is too long fails in the unit suite
/// and not at the next recording.
const int kMaxCaptionChars = 64;

/// Records the stills of one README clip.
///
/// One clip is one directory, `<WALKTHROUGH_SCREENSHOTS>/<id>/`, holding
/// `screenshot-NNN.png` files and the `manifest.json` that orders and
/// captions them — the layout `scripts/walkthrough-clip.sh` reads.
class ClipRecorder {
  ClipRecorder(this.clipId, {String? screenshotsRoot})
    : _root = screenshotsRoot ?? Platform.environment[kScreenshotsVariable] {
    // The id becomes a directory that is deleted and rewritten, and a file
    // name under docs/media: a plain name and nothing else.
    if (!RegExp(r'^[a-z][a-z0-9-]*$').hasMatch(clipId)) {
      throw ArgumentError.value(
        clipId,
        'clipId',
        'lower-case letters, digits and hyphens only',
      );
    }
    final dir = _directory;
    if (dir != null && dir.existsSync()) {
      dir.deleteSync(recursive: true);
    }
  }

  final String clipId;
  final String? _root;
  final List<Map<String, Object>> _entries = [];

  bool get isRecording => _root != null && _root.isNotEmpty;

  Directory? get _directory => isRecording ? Directory('$_root/$clipId') : null;

  /// The captions captured so far, in order.
  List<String> get captions => [
    for (final entry in _entries) entry['subtitle']! as String,
  ];

  /// Captures the frame on screen under [caption].
  ///
  /// The caption is validated whether or not this run records, so the unit
  /// suite holds every caption to the builder's rules.
  Future<void> capture(WidgetTester tester, String caption) async {
    if (caption.trim().isEmpty) {
      throw ArgumentError.value(caption, 'caption', 'a still needs a caption');
    }
    if (caption.length > kMaxCaptionChars) {
      throw ArgumentError.value(
        caption,
        'caption',
        '${caption.length} characters; one line holds $kMaxCaptionChars',
      );
    }

    final index = _entries.length + 1;
    final file = 'screenshot-${index.toString().padLeft(3, '0')}.png';
    _entries.add({'index': index, 'file': file, 'subtitle': caption});

    final dir = _directory;
    if (dir == null) return;

    await tester.pump();
    final renderView = tester.binding.renderViews.first;
    final layer = renderView.debugLayer! as OffsetLayer;
    // Encoding is real asynchronous work, which a widget test's fake clock
    // never completes on its own.
    final Uint8List bytes = (await tester.runAsync(() async {
      final image = await layer.toImage(renderView.paintBounds);
      try {
        final data = await image.toByteData(format: ui.ImageByteFormat.png);
        return data!.buffer.asUint8List();
      } finally {
        image.dispose();
      }
    }))!;

    dir.createSync(recursive: true);
    File('${dir.path}/$file').writeAsBytesSync(bytes);
    // Rewritten after every still, so a run that fails half-way leaves a
    // manifest that matches what is on disk.
    File('${dir.path}/manifest.json').writeAsStringSync(
      '${const JsonEncoder.withIndent('  ').convert({'screenshots': _entries})}\n',
    );
  }
}
