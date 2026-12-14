import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:io' as io show pid;

/// The app → watchdog proof that the Dart event loop still runs (ADR-0057).
///
/// On 2026-11-30 two releases hung on the production Pi: the process stayed
/// alive, logged nothing and never synced, and systemd's `Restart=always` —
/// which only acts on a process that *exits* — had nothing to act on.
/// `clubbar-watchdog.sh` restarts such an app, and this file is what it reads.
///
/// **Why not `status.json`.** The updater's heartbeat (ADR-0054) is written at
/// the end of a sync cycle, and `SyncProvider` only reaches one after a
/// *passing* health check. Offline — the commonest abnormal state of a club
/// till, and a working one — it is never written. A watchdog reading it would
/// restart every offline terminal every few minutes. This beat depends on
/// nothing but a timer firing.
///
/// Four facts, one small file:
///
/// - `pid` — the watchdog counts a beat only for the process systemd calls
///   `MainPID`, so a file left by a previous process cannot vouch for a new one.
/// - `uptime_s` — `/proc/uptime` when written: **monotonic** time since boot.
///   A Pi has no RTC, and an NTP jump of hours must not read as hours of
///   silence. The watchdog compares it with its own `/proc/uptime`.
/// - `written_at`, `app_version` — for a human reading the evidence file.
///
/// It lives in `$XDG_RUNTIME_DIR` (`/run/user/<uid>`), a tmpfs in RAM: 2 880
/// writes a day would age the SD card or SSD for nothing. There is
/// deliberately **no disk fallback** — no runtime directory means no beat.
class LivenessBeat {
  /// Name of the file, in [subdirectory] of the runtime directory.
  static const String fileName = 'alive.json';

  /// Shared with `clubbar-watchdog.sh`, which looks for the file here.
  static const String subdirectory = 'clubbar-terminal';

  /// Ten beats inside the watchdog's 300 s threshold: a GC pause or a slow
  /// write costs one beat, never a restart.
  static const Duration interval = Duration(seconds: 30);

  final File file;
  final String appVersion;
  final int pid;
  final String uptimePath;

  /// Test hook: called after every successful write.
  final void Function()? onWrite;

  Timer? _timer;

  LivenessBeat({
    required this.file,
    required this.appVersion,
    int? pid,
    this.uptimePath = '/proc/uptime',
    this.onWrite,
  }) : pid = pid ?? io.pid;

  /// A beat for the running process, or null where there is nowhere in RAM to
  /// put it (a development machine without a runtime directory).
  static LivenessBeat? forThisProcess({required String appVersion}) {
    final directory = resolveDirectory();
    if (directory == null) return null;
    return LivenessBeat(
      file: File('$directory/$fileName'),
      appVersion: appVersion,
    );
  }

  /// `$XDG_RUNTIME_DIR/clubbar-terminal`, else `/run/user/<uid>/clubbar-terminal`
  /// when that runtime directory exists, else null — never a path on disk.
  static String? resolveDirectory({
    Map<String, String>? environment,
    String procStatusPath = '/proc/self/status',
    bool Function(String path)? directoryExists,
  }) {
    final env = environment ?? Platform.environment;
    final exists = directoryExists ?? (String path) => Directory(path).existsSync();

    final runtime = env['XDG_RUNTIME_DIR'];
    if (runtime != null && runtime.isNotEmpty) return '$runtime/$subdirectory';

    final uid = _uidFrom(procStatusPath);
    if (uid == null) return null;
    final derived = '/run/user/$uid';
    return exists(derived) ? '$derived/$subdirectory' : null;
  }

  /// Beat now, then every [interval] until [stop].
  void start() {
    _timer?.cancel();
    writeNow();
    _timer = Timer.periodic(interval, (_) => writeNow());
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
  }

  /// Write one beat. Returns whether it landed; never throws.
  ///
  /// Synchronous on purpose. The beat must prove that the event loop ran this
  /// callback and nothing more — not that the async I/O pool had a free
  /// thread. The file is a few dozen bytes on a tmpfs.
  ///
  /// Written to a temp file and renamed over the target, so the watchdog reads
  /// the old beat or the new one, never half a file.
  bool writeNow() {
    final uptime = _readUptime();
    if (uptime == null) return false;

    final payload = '{\n'
        '  "pid": $pid,\n'
        '  "uptime_s": $uptime,\n'
        '  "written_at": ${jsonEncode(DateTime.now().toUtc().toIso8601String())},\n'
        '  "app_version": ${jsonEncode(appVersion)}\n'
        '}\n';

    final temp = File('${file.path}.tmp');
    try {
      temp.parent.createSync(recursive: true);
      temp.writeAsStringSync(payload, flush: true);
      temp.renameSync(file.path);
    } catch (_) {
      // Deliberately silent: a missing beat is exactly what the watchdog is
      // for, and a till must never stop selling because it could not write
      // a file about itself.
      try {
        if (temp.existsSync()) temp.deleteSync();
      } catch (_) {
        // A stray .tmp in RAM is harmless.
      }
      return false;
    }
    onWrite?.call();
    return true;
  }

  /// The first field of `/proc/uptime`, kept as the kernel wrote it.
  String? _readUptime() {
    try {
      final first = File(uptimePath).readAsStringSync().trim().split(RegExp(r'\s+')).first;
      return RegExp(r'^\d+(\.\d+)?$').hasMatch(first) ? first : null;
    } catch (_) {
      return null;
    }
  }

  static String? _uidFrom(String procStatusPath) {
    try {
      for (final line in File(procStatusPath).readAsLinesSync()) {
        if (line.startsWith('Uid:')) {
          final fields = line.substring(4).trim().split(RegExp(r'\s+'));
          return RegExp(r'^\d+$').hasMatch(fields.first) ? fields.first : null;
        }
      }
    } catch (_) {
      // No /proc (not Linux): no beat.
    }
    return null;
  }

}
