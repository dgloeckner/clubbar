import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/l10n/terminal_error_messages.dart';
import 'package:clubbar_terminal/models/terminal_error.dart';
import 'package:clubbar_terminal/providers/rfid_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/rfid_reader_health_service.dart';
import 'package:clubbar_terminal/config/app_config.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/rfid_detector_button.dart';

class IdleWaitingScreen extends StatefulWidget {
  const IdleWaitingScreen({super.key});

  @override
  State<IdleWaitingScreen> createState() => _IdleWaitingScreenState();
}

class _IdleWaitingScreenState extends State<IdleWaitingScreen> {
  /// Dark whatever the last member chose: this is the terminal's own face, not
  /// theirs, and it is lit all night (#1129).
  static const _colours = AppPalette.dark;

  /// Headline and subtitle as multiples of `fontSizes.display`: 151 and 40 at
  /// the shipped 55, read from the far end of the bar.
  static const _headlineScale = 2.75;
  static const _subtitleScale = 0.73;

  static const _errorDisplayDuration = Duration(seconds: 5);
  static const _errorFadeDuration = Duration(milliseconds: 500);

  Timer? _errorDismissTimer;
  Timer? _errorClearTimer;
  /// The occurrence already shown, so a repeat of the same key still displays.
  TerminalError? _shownError;
  double _errorOpacity = 1.0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      // Scan capture itself belongs to the app shell (see [ScanCapture]) — the
      // reader is a property of the terminal, not of this screen (issue #26).
      context.read<SyncProvider>().startBackgroundSync();
    });
  }

  @override
  void dispose() {
    _errorDismissTimer?.cancel();
    _errorClearTimer?.cancel();
    super.dispose();
  }

  /// Show [error] at full opacity for [_errorDisplayDuration], then fade it out.
  ///
  /// Every failed scan is a distinct occurrence (see [TerminalError.sequence]),
  /// so this restarts from scratch each time — including for a repeat scan of
  /// the same rejected card. Both timers of the previous occurrence are
  /// cancelled first: a stale clear firing mid-display would wipe the new
  /// banner after a few hundred milliseconds.
  void _startErrorDismissTimer(TerminalError error) {
    _errorDismissTimer?.cancel();
    _errorClearTimer?.cancel();

    setState(() {
      _errorOpacity = 1.0;
      _shownError = error;
    });

    _errorDismissTimer = Timer(_errorDisplayDuration, () {
      if (!mounted) return;
      setState(() {
        _errorOpacity = 0.0;
      });

      _errorClearTimer = Timer(_errorFadeDuration, () {
        if (!mounted) return;
        setState(() {
          _shownError = null;
        });
        context.read<RfidProvider>().clearDetection();
      });
    });
  }

  /// Whether the reader is known to be gone.
  ///
  /// Only ever true on a terminal that monitors its reader (issue #35);
  /// everywhere else this is false and the screen invites a scan as before.
  bool _readerOffline(BuildContext context) {
    try {
      return context.watch<RfidReaderHealthService>().isDisconnected;
    } catch (_) {
      return false; // reader monitoring not configured
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    // A dead reader turns the invitation into a lie: taps do nothing, and
    // without this the screen keeps asking for them forever (issue #35).
    final readerOffline = _readerOffline(context);

    final headlineSize =
        AppFontSizes.display * (readerOffline ? 1.75 : _headlineScale);
    final subtitleSize = AppFontSizes.display * _subtitleScale;

    final invitation = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          readerOffline ? l10n.readerDisconnectedTitle : l10n.idleTitle,
          style: TextStyle(
            color: readerOffline ? _colours.danger : _colours.ink,
            fontSize: headlineSize,
            fontFamily: AppFonts.condensed,
            fontWeight: FontWeight.w700,
            height: 1.05,
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        ConstrainedBox(
          // About fifteen characters: two short lines under a short headline,
          // rather than one long one that outruns it.
          constraints: BoxConstraints(maxWidth: subtitleSize * 8.4),
          child: Text(
            readerOffline ? l10n.readerDisconnectedSubtitle : l10n.idleSubtitle,
            style: TextStyle(
              color: _colours.inkSecondary,
              fontSize: subtitleSize,
              fontWeight: FontWeight.w500,
              height: 1.2,
            ),
          ),
        ),
        if (context.read<ConfigService>().demoMode) ...[
          const SizedBox(height: AppSpacing.xl),
          _demoButton(l10n),
        ],
      ],
    );

    return ColoredBox(
      color: _colours.ground,
      child: Stack(
        children: [
          // Laid out once at the panel's size and shrunk as a whole where
          // there is less room — under three alert banners, or on a small
          // development window — so nothing is ever cut off or scrolled.
          Positioned.fill(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.screenMargin,
                AppSpacing.md,
                AppSpacing.screenMargin,
                AppSpacing.xxxl,
              ),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(width: 580, child: invitation),
                    const SizedBox(width: 68),
                    _scanTarget(readerOffline),
                  ],
                ),
              ),
            ),
          ),
          Positioned(
            left: AppSpacing.screenMargin,
            bottom: AppSpacing.md,
            child: Text(
              AppConfig.version,
              style: TextStyle(
                // Tertiary, not invisible (#41).
                color: _colours.inkSecondary,
                fontSize: AppFontSizes.xs,
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// The disc, and over its foot the banner of a failed scan — over, so that
  /// nothing jumps when it comes and goes.
  Widget _scanTarget(bool readerOffline) {
    return Consumer<RfidProvider>(
      builder: (context, rfidProvider, child) {
        final error = rfidProvider.error;
        if (error != null && error != _shownError) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            _startErrorDismissTimer(error);
          });
        }

        return Stack(
          alignment: Alignment.center,
          children: [
            RfidDetectorButton(
              hasError: error != null,
              errorOpacity: _errorOpacity,
              isOffline: readerOffline,
            ),
            if (error != null)
              Positioned(
                bottom: 0,
                left: 0,
                right: 0,
                child: AnimatedOpacity(
                  opacity: _errorOpacity,
                  // Must match the clear timer, or the banner is torn out of
                  // the tree mid-fade.
                  duration: _errorFadeDuration,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.lg,
                      vertical: AppSpacing.md,
                    ),
                    decoration: BoxDecoration(
                      color: _colours.dangerFill,
                      borderRadius: BorderRadius.circular(AppBorderRadius.md),
                      border: Border.all(color: _colours.danger),
                    ),
                    child: Text(
                      error.message(AppLocalizations.of(context)!),
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: _colours.onDangerFill,
                        fontSize: AppFontSizes.lg,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _demoButton(AppLocalizations l10n) {
    return Consumer<RfidProvider>(
      builder: (context, rfidProvider, child) => ElevatedButton(
        onPressed: !rfidProvider.isScanning
            ? () => rfidProvider.simulateCardDetection(context)
            : null,
        style: ElevatedButton.styleFrom(
          backgroundColor: _colours.accent,
          disabledBackgroundColor: _colours.disabledFill,
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.xl,
            vertical: AppSpacing.lg,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppBorderRadius.md),
          ),
        ),
        child: Text(
          l10n.demoScanCard,
          style: TextStyle(
            color: rfidProvider.isScanning
                ? _colours.inkSecondary
                : _colours.onAccent,
            fontSize: AppFontSizes.base,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}
