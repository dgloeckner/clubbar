import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:flutter/material.dart';
import 'dart:async';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/rfid_reader_health_service.dart';

/// Height of the bar at the top of every screen (#1126), whichever of the two
/// it is: [ClubBarHeader] while nobody is signed in and on the receipt,
/// `MemberBar` for as long as a member is.
///
/// One figure for both, so that signing in swaps the bar and moves nothing
/// below it.
const double kTopBarHeight = 80;

/// Minimum edge of anything in the top bar that takes a touch.
///
/// The status is the app's only persistent health indicator *and* the sole way
/// into the diagnostics sheet, so it obeys the same rule as the buttons beside
/// it instead of being the smallest thing on screen (issue #40).
const double kTopBarTouchTarget = 56;

/// The brand bar: the club's name, the terminal's status and the clock.
///
/// Shown while nobody is signed in, and on the receipt. Once a member is
/// signed in the bar belongs to them — name, tab, the way out — and the club's
/// name goes: whoever is standing here knows which club they are in.
class ClubBarHeader extends StatelessWidget {
  /// The deploying club's name shown in the header.
  ///
  /// Sourced by the caller via `ConfigService.displayName` (ADR-0034), whose
  /// precedence is: a per-terminal `config.json` `displayName` override
  /// (#297) first, then the org-wide `instance_name` reported by the
  /// backend, then the stock "Club Bar" fallback used here by default so
  /// existing deployments without either source configured are unaffected.
  final String displayName;

  /// The status cluster, at the right-hand edge.
  final TerminalStatus status;

  /// The palette to draw in; the one in force when not given. The start screen
  /// is dark whatever the last member chose, and its bar with it (#1129).
  final AppPalette? palette;

  const ClubBarHeader({
    required this.status,
    this.palette,
    this.displayName = ConfigService.defaultDisplayName,
    super.key,
  });

  @override
  Widget build(BuildContext context) {
    final colours = palette ?? AppColors.inForce.value;
    return Container(
      height: kTopBarHeight,
      color: colours.ground,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.screenMargin),
      child: Row(
        children: [
          // Secondary and no larger than a label: the name of the member the
          // terminal has just recognised is the loudest text a bar ever
          // carries, and `MemberBar.nameFontSize` is what this stays below.
          Expanded(
            child: Text(
              displayName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: colours.inkSecondary,
                fontSize: AppFontSizes.lg,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.lg),
          status,
        ],
      ),
    );
  }
}

/// The terminal's health and the time, at the right-hand edge of either bar.
///
/// One widget for both, so an offline reader is as loud over a member's cart
/// as it is on the start screen (#1126).
class TerminalStatus extends StatefulWidget {
  final ConnectionStatus connectionStatus;

  /// State of the RFID reader, or [RfidReaderStatus.unknown] on a terminal that
  /// does not monitor it — then no reader pill is shown at all (issue #35).
  final RfidReaderStatus readerStatus;

  /// Whether a sync cycle is running right now.
  ///
  /// Rendered as a spinner *inside* the connection pill rather than as a state
  /// of its own: after a failure the pill must keep saying "Error" while still
  /// showing that the terminal is retrying (issue #40).
  final bool isSyncing;

  final VoidCallback? onStatusTap;

  /// Wall clock, injectable so the tick test does not have to wait on the
  /// real one. Null means [DateTime.now].
  final DateTime Function()? now;

  /// See [ClubBarHeader.palette].
  final AppPalette? palette;

  const TerminalStatus({
    required this.connectionStatus,
    this.palette,
    this.readerStatus = RfidReaderStatus.unknown,
    this.isSyncing = false,
    this.onStatusTap,
    this.now,
    super.key,
  });

  /// The clock's own style. Tabular figures hold it at one width as the
  /// minutes change (#298); `bundled_fonts_test.dart` measures this very style.
  static TextStyle get clockStyle => TextStyle(
        color: AppColors.ink,
        fontSize: AppFontSizes.xl,
        fontFamily: AppFonts.condensed,
        fontFeatures: AppFonts.tabularFigures,
        fontWeight: FontWeight.w600,
      );

  @override
  State<TerminalStatus> createState() => _TerminalStatusState();
}

class _TerminalStatusState extends State<TerminalStatus> {
  late DateTime _currentTime;
  Timer? _timer;

  AppPalette get _colours => widget.palette ?? AppColors.inForce.value;

  DateTime _now() => (widget.now ?? DateTime.now)();

  @override
  void initState() {
    super.initState();
    _currentTime = _now();
    _scheduleNextMinute();
  }

  /// Re-render the clock when the minute changes, and not before.
  ///
  /// This used to be a one-second [Timer.periodic] whose callback always
  /// called [setState]. The header renders `HH:mm`, so fifty-nine of every
  /// sixty of those rebuilds painted a frame identical to the last one — on
  /// every screen, forever, including while `scripts/blackscreen.py` had the
  /// display covered. That is the same waste as the idle glow this issue also
  /// removes (#760), just at 1 Hz instead of 60.
  ///
  /// Sleeping to the *boundary* rather than ticking is what makes the wake-up
  /// rate match the render rate: one of each per minute, instead of sixty
  /// wake-ups for one render. It also lands the change on the second the
  /// minute turns, which a periodic timer started at an arbitrary phase misses
  /// by up to a second.
  ///
  /// The delay is recomputed from the wall clock every time, so a clock the
  /// NTP daemon steps mid-shift re-aligns on the next tick instead of staying
  /// permanently offset.
  void _scheduleNextMinute() {
    final now = _now();
    final untilNextMinute = Duration(
      seconds: 60 - now.second,
      milliseconds: -now.millisecond,
      microseconds: -now.microsecond,
    );

    _timer?.cancel();
    _timer = Timer(untilNextMinute, () {
      if (!mounted) return;
      setState(() {
        _currentTime = _now();
      });
      _scheduleNextMinute();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  String _formatTime(DateTime time) {
    final hours = time.hour.toString().padLeft(2, '0');
    final minutes = time.minute.toString().padLeft(2, '0');
    return '$hours:$minutes';
  }

  Color _badgeColor() {
    switch (widget.connectionStatus) {
      case ConnectionStatus.online:
        return _colours.success;
      case ConnectionStatus.offline:
        return _colours.danger;
      case ConnectionStatus.error:
        return _colours.warning;
    }
  }

  /// Fill of a pill whose label is [color] (#41).
  ///
  /// A token of its own rather than a wash of the label's colour: a red label
  /// on 25 % of itself was 3.5:1, and the heavier the tint, the redder and the
  /// worse. `contrast_test.dart` holds each of these pairs in both palettes.
  /// A quiet pill has no fill — it is not asking for anything.
  Color _pillFill(Color color, {required bool alert}) {
    if (!alert) return _colours.ground;
    return color == _colours.danger
        ? _colours.dangerTint
        : _colours.warningTint;
  }

  String _badgeText(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    switch (widget.connectionStatus) {
      case ConnectionStatus.online:
        return l10n.statusOnline;
      case ConnectionStatus.offline:
        return l10n.statusOffline;
      case ConnectionStatus.error:
        return l10n.statusError;
    }
  }

  IconData _badgeIcon() {
    switch (widget.connectionStatus) {
      case ConnectionStatus.online:
        return Icons.cloud_done_outlined;
      case ConnectionStatus.offline:
        return Icons.cloud_off;
      case ConnectionStatus.error:
        return Icons.warning_amber_rounded;
    }
  }

  /// A pill in the same style as the connection badge, so the header reads as
  /// one row of terminal health rather than a badge plus an afterthought.
  ///
  /// [alert] makes the pill shout: full-opacity text, a heavier border and a
  /// stronger tint. A healthy terminal stays quiet, so anything that is *not*
  /// green reads across the room (issue #40).
  Widget _pill({
    required String text,
    required Color color,
    required IconData icon,
    required bool alert,
    bool busy = false,
    String? semanticsLabel,
  }) {
    return Semantics(
      button: true,
      label: semanticsLabel,
      child: GestureDetector(
        onTap: widget.onStatusTap,
        // Opaque: the whole box takes the tap, not just the glyphs.
        behavior: HitTestBehavior.opaque,
        child: Container(
          height: kTopBarTouchTarget,
          constraints: const BoxConstraints(minWidth: kTopBarTouchTarget),
          // An alert is a filled pill and stands off its neighbours; a quiet
          // state is plain text and takes no more room than it needs.
          margin: EdgeInsets.only(right: alert ? AppSpacing.sm : 0),
          padding: EdgeInsets.symmetric(horizontal: alert ? 14 : 8),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: _pillFill(color, alert: alert),
            border: alert ? Border.all(color: color, width: 1.5) : null,
            borderRadius: BorderRadius.circular(kTopBarTouchTarget / 2),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (busy)
                SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    valueColor: AlwaysStoppedAnimation<Color>(color),
                  ),
                )
              else
                Icon(icon, size: 18, color: color),
              const SizedBox(width: 6),
              Text(
                text,
                style: TextStyle(
                  color: color,
                  // A step larger when something is wrong: the pill has to be
                  // read from across the room, not from the stool.
                  fontSize: alert ? AppFontSizes.lg : AppFontSizes.base,
                  fontWeight: alert ? FontWeight.w600 : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// The reader pill, or null on a terminal that cannot tell.
  ///
  /// Deliberately shown in both directions: staff who see "Scanner OK" while a
  /// tap does nothing know to look at the card, not at the hardware.
  Widget? _readerPill(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    switch (widget.readerStatus) {
      case RfidReaderStatus.unknown:
        return null;
      case RfidReaderStatus.connected:
        return _pill(
          text: l10n.statusReaderOk,
          color: _colours.success,
          icon: Icons.nfc,
          alert: false,
        );
      case RfidReaderStatus.disconnected:
        return _pill(
          text: l10n.statusReaderMissing,
          color: _colours.danger,
          icon: Icons.sensors_off,
          alert: true,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final color = _badgeColor();
    final readerPill = _readerPill(context);
    final statusText = _badgeText(context);

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ?readerPill,
        _pill(
          text: statusText,
          color: color,
          icon: _badgeIcon(),
          alert: widget.connectionStatus != ConnectionStatus.online,
          busy: widget.isSyncing,
          semanticsLabel: widget.isSyncing
              ? '$statusText, ${l10n.statusSyncing}'
              : statusText,
        ),
        const SizedBox(width: AppSpacing.sm),
        Text(_formatTime(_currentTime),
            style: TerminalStatus.clockStyle.copyWith(color: _colours.ink)),
      ],
    );
  }
}
