import 'dart:convert';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:clubbar_terminal/services/liveness_beat.dart';

/// The liveness beat ADR-0057's watchdog reads.
///
/// Every property asserted here is one `clubbar-watchdog.sh` acts on: it
/// restarts the app when the beat of *this* pid stops moving on the monotonic
/// clock. A beat that lies costs either a hung till nobody restarts, or a
/// healthy till restarted under a member's order.
void main() {
  late Directory dir;
  late File uptime;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('clubbar-beat-');
    uptime = File('${dir.path}/uptime')..writeAsStringSync('86213.41 342001.07\n');
  });

  tearDown(() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  LivenessBeat beatIn(String path, {int pid = 4242}) => LivenessBeat(
        file: File('$path/${LivenessBeat.fileName}'),
        appVersion: 'v1.3.2',
        pid: pid,
        uptimePath: uptime.path,
      );

  Map<String, dynamic> read(LivenessBeat beat) =>
      jsonDecode(beat.file.readAsStringSync()) as Map<String, dynamic>;

  group('writeNow', () {
    test('writes pid, monotonic uptime, wall time and version', () {
      final beat = beatIn(dir.path);

      expect(beat.writeNow(), isTrue);

      final decoded = read(beat);
      expect(decoded['pid'], 4242);
      expect(decoded['uptime_s'], 86213.41);
      expect(decoded['app_version'], 'v1.3.2');
      expect(DateTime.parse(decoded['written_at'] as String).isUtc, isTrue);
    });

    test('puts each key on its own line, which is what the watchdog reads', () {
      // The script reads this with sed, one key per line, like clubbar-update.sh
      // reads status.json — jq is not on a stock Pi image.
      final beat = beatIn(dir.path)..writeNow();
      final lines = beat.file.readAsLinesSync();

      expect(lines.where((l) => l.contains('"pid": 4242')), hasLength(1));
      expect(lines.where((l) => l.contains('"uptime_s": 86213.41')), hasLength(1));
    });

    test('a second write replaces the first and leaves no temp file behind', () {
      final beat = beatIn(dir.path)..writeNow();
      uptime.writeAsStringSync('86243.97 342100.00\n');

      beat.writeNow();

      expect(read(beat)['uptime_s'], 86243.97);
      expect(File('${beat.file.path}.tmp').existsSync(), isFalse);
    });

    test('creates its directory', () {
      final beat = beatIn('${dir.path}/clubbar-terminal');

      expect(beat.writeNow(), isTrue);
      expect(beat.file.existsSync(), isTrue);
    });

    test('an unreadable uptime writes nothing — a beat without it means nothing', () {
      uptime.deleteSync();
      final beat = beatIn(dir.path);

      expect(beat.writeNow(), isFalse);
      expect(beat.file.existsSync(), isFalse);
    });

    test('a failed write returns false and never throws', () {
      // A regular file where the directory should be: create() fails.
      final blocker = File('${dir.path}/blocked')..writeAsStringSync('x');
      final beat = beatIn('${blocker.path}/clubbar-terminal');

      expect(() => beat.writeNow(), returnsNormally);
      expect(beat.writeNow(), isFalse);
    });
  });

  group('start', () {
    test('beats at once, then every 30 seconds, until stopped', () {
      fakeAsync((async) {
        final beat = beatIn(dir.path);
        var writes = 0;
        final counting = LivenessBeat(
          file: beat.file,
          appVersion: 'v1.3.2',
          pid: 4242,
          uptimePath: uptime.path,
          onWrite: () => writes++,
        );

        counting.start();
        expect(writes, 1, reason: 'the first beat must not wait 30 s');

        async.elapse(const Duration(seconds: 29));
        expect(writes, 1);
        async.elapse(const Duration(seconds: 1));
        expect(writes, 2);
        async.elapse(const Duration(seconds: 60));
        expect(writes, 4);

        counting.stop();
        async.elapse(const Duration(minutes: 5));
        expect(writes, 4);
      });
    });
  });

  group('resolveDirectory', () {
    test('prefers XDG_RUNTIME_DIR', () {
      expect(
        LivenessBeat.resolveDirectory(
          environment: {'XDG_RUNTIME_DIR': '/run/user/1000'},
          procStatusPath: '${dir.path}/none',
          directoryExists: (_) => true,
        ),
        '/run/user/1000/clubbar-terminal',
      );
    });

    test('derives /run/user/<uid> from /proc/self/status when it is unset', () {
      final status = File('${dir.path}/status')
        ..writeAsStringSync('Name:\tclubbar_terminal\nUid:\t1000\t1000\t1000\t1000\n');

      expect(
        LivenessBeat.resolveDirectory(
          environment: const {},
          procStatusPath: status.path,
          directoryExists: (path) => path == '/run/user/1000',
        ),
        '/run/user/1000/clubbar-terminal',
      );
    });

    test('is null rather than a disk path when there is no runtime directory', () {
      // ADR-0057: 2 880 writes a day go to RAM or nowhere, never to flash.
      final status = File('${dir.path}/status')..writeAsStringSync('Uid:\t1000\t1000\t1000\t1000\n');

      expect(
        LivenessBeat.resolveDirectory(
          environment: const {},
          procStatusPath: status.path,
          directoryExists: (_) => false,
        ),
        isNull,
      );
    });

    test('an empty XDG_RUNTIME_DIR counts as unset', () {
      expect(
        LivenessBeat.resolveDirectory(
          environment: const {'XDG_RUNTIME_DIR': ''},
          procStatusPath: '${dir.path}/none',
          directoryExists: (_) => true,
        ),
        isNull,
      );
    });
  });
}
