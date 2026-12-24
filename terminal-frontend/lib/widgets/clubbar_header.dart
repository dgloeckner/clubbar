import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:flutter/material.dart';
import 'dart:async';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/rfid_reader_health_service.dart';

/// Minimum edge of a header pill's touch target.
///
/// The connection pill is the app's only persistent health indicator *and* the
/// sole way into the diagnostics modal, so it obeys the same 44 px rule as the
/// rest of the app instead of being the smallest thing on screen (issue #40).
const double kHeaderPillTouchTarget = 44;

class ClubBarHeader extends StatefulWidget implements PreferredSizeWidget {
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

  /// The deploying club's name shown in the header.
  ///
  /// Sourced by the caller via `ConfigService.displayName` (ADR-0034), whose
  /// precedence is: a per-terminal `config.json` `displayName` override
  /// (#297) first, then the org-wide `instance_name` reported by the
  /// backend, then the stock "Club Bar" fallback used here by default so
  /// existing deployments without either source configured are unaffected.
  final String displayName;

  const ClubBarHeader({
    required this.connectionStatus,
    this.readerStatus = RfidReaderStatus.unknown,
    this.isSyncing = false,
    this.onStatusTap,
    this.displayName = ConfigService.defaultDisplayName,
    this.now,
    super.key,
  });

  @override
  State<ClubBarHeader> createState() => _ClubBarHeaderState();

  @override
  Size get preferredSize => const Size.fromHeight(56);
}

class _ClubBarHeaderState extends State<ClubBarHeader> {
  late DateTime _currentTime;
  Timer? _timer;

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
        return AppColors.success;
      case ConnectionStatus.offline:
        return AppColors.danger;
      case ConnectionStatus.error:
        return AppColors.warning;
    }
  }

  /// Fill of a pill whose label is [color] (#41).
  ///
  /// A token of its own rather than a wash of the label's colour: a red label
  /// on 25 % of itself was 3.5:1, and the heavier the tint, the redder and the
  /// worse. `contrast_test.dart` holds each of these pairs in both palettes.
  /// A quiet pill has no fill — it is not asking for anything.
  Color _pillFill(Color color, {required bool alert}) {
    if (!alert) return AppColors.bar;
    return color == AppColors.danger
        ? AppColors.dangerTint
        : AppColors.warningTint;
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
        // Opaque: the whole 44 px box takes the tap, not just the glyphs.
        behavior: HitTestBehavior.opaque,
        child: Container(
          constraints: const BoxConstraints(
            minHeight: kHeaderPillTouchTarget,
            minWidth: kHeaderPillTouchTarget,
          ),
          padding: const EdgeInsets.symmetric(horizontal: 14),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: _pillFill(color, alert: alert),
            border: Border.all(
              color: alert ? color : AppColors.border,
              width: alert ? 1.5 : 1,
            ),
            borderRadius: BorderRadius.circular(kHeaderPillTouchTarget / 2),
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
          color: AppColors.success,
          icon: Icons.nfc,
          alert: false,
        );
      case RfidReaderStatus.disconnected:
        return _pill(
          text: l10n.statusReaderMissing,
          color: AppColors.danger,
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

    return Container(
      height: 56,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: AppColors.bar,
        border: Border(
          bottom: BorderSide(
            color: AppColors.border,
            width: 1,
          ),
        ),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // Left: deploying club's name (#297).
          //
          // Secondary and a step down from where it was — `xxl`, semi-bold,
          // primary white — because that made it the largest bold text on the
          // screen, directly above a member name set smaller (member
          // feedback: "hard to spot the user name who is logged in"). A
          // member at the bar knows which club they are in; what they need
          // confirmed is whose tab this is. The member bar's name is the
          // loudest text now, and `MemberBar.nameFontSize` is what this must
          // stay below.
          Flexible(
            child: Text(
              widget.displayName,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: AppColors.inkSecondary,
                fontSize: AppFontSizes.lg,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          // Right: Reader pill, status badge and clock
          Row(
            children: [
              if (readerPill != null) ...[
                readerPill,
                const SizedBox(width: 8),
              ],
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
              const SizedBox(width: 12),
              Text(
                _formatTime(_currentTime),
                style: TextStyle(
                  // Was a hardcoded #64748b (3.5:1 here) — the clock is text
                  // a member reads, so it gets the secondary token (#41).
                  color: AppColors.inkSecondary,
                  fontSize: AppFontSizes.lg,
                  fontFamily: AppFonts.condensed,
                  fontFeatures: AppFonts.tabularFigures,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
