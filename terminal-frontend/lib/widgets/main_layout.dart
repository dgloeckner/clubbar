import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/providers/sync_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/dispenser_health_service.dart';
import 'package:clubbar_terminal/services/dispenser_client.dart';
import 'package:clubbar_terminal/services/rfid_reader_health_service.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/widgets/clubbar_header.dart';
import 'package:clubbar_terminal/widgets/failed_sales_banner.dart';
import 'package:clubbar_terminal/widgets/credential_expired_banner.dart';
import 'package:clubbar_terminal/widgets/member_bar.dart';
import 'package:clubbar_terminal/widgets/pairing_mismatch_banner.dart';
import 'package:clubbar_terminal/widgets/status_info_modal.dart';

/// Main layout with one persistent bar across all screens.
/// Only the body content animates during navigation.
///
/// The bar is the member's while somebody is signed in and the brand bar
/// otherwise (#1126). The receipt counts as "otherwise": the purchase is done,
/// a tap anywhere ends the session, and a bar full of buttons over it would
/// offer things the screen is about to take away.
class MainLayout extends StatelessWidget {
  final Widget child;

  /// Path of the route on screen, which decides the bar: the receipt has the
  /// brand bar, the cart has a way back.
  final String location;

  const MainLayout({
    super.key,
    required this.child,
    this.location = '',
  });

  /// Compute effective connection status considering both backend and dispenser
  ConnectionStatus _computeEffectiveStatus(
    ConnectionStatus backendStatus,
    DispenserHealth? dispenserHealth,
  ) {
    // If backend is offline or error, that takes precedence
    if (backendStatus == ConnectionStatus.offline ||
        backendStatus == ConnectionStatus.error) {
      return backendStatus;
    }

    // Backend is online - check dispenser
    if (dispenserHealth != null) {
      final isDispenserOffline =
          dispenserHealth.dispenser == 'offline' ||
          dispenserHealth.status == 'error';

      if (isDispenserOffline) {
        // Show warning when backend is online but dispenser is offline
        return ConnectionStatus.error;
      }
    }

    // Everything is good
    return backendStatus;
  }

  @override
  Widget build(BuildContext context) {
    final backendStatus = context.select<SyncProvider, ConnectionStatus>(
      (p) => p.connectionStatus,
    );
    final isSyncing = context.select<SyncProvider, bool>((p) => p.isSyncing);

    // Try to get dispenser health (may not be available if dispenser disabled)
    DispenserHealth? dispenserHealth;
    try {
      final healthService = context.watch<DispenserHealthService>();
      dispenserHealth = healthService.currentHealth;
    } catch (_) {
      // Dispenser not configured
    }

    // Reader health is its own pill rather than folded into the connection
    // status: a dead reader and a dead backend need different actions from
    // staff (issue #35). Absent when this terminal does not monitor the reader.
    var readerStatus = RfidReaderStatus.unknown;
    try {
      readerStatus = context.watch<RfidReaderHealthService>().status;
    } catch (_) {
      // Reader monitoring not configured
    }

    final effectiveStatus = _computeEffectiveStatus(backendStatus, dispenserHealth);
    final session = context.watch<SessionController>();

    final members = context.watch<MembersProvider>();
    final member =
        location.startsWith('/confirmation') ? null : members.selectedMember;

    // The start screen is dark whatever the last member chose, down to its bar.
    final palette = location.startsWith('/idle') ? AppPalette.dark : null;

    final status = TerminalStatus(
      palette: palette,
      connectionStatus: effectiveStatus,
      readerStatus: readerStatus,
      isSyncing: isSyncing,
      onStatusTap: () => showStatusInfoModal(context),
    );

    return Scaffold(
      backgroundColor: (palette ?? AppColors.inForce.value).ground,
      // Every pointer-down anywhere in the app counts as member activity and
      // resets the session inactivity timer (ADR-0027 rule 6) — the bar
      // included, since the member's own buttons are in it.
      body: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: (_) => session.recordActivity(),
        child: Column(
          children: [
            if (member == null)
              ClubBarHeader(
                palette: palette,
                displayName: context.read<ConfigService>().displayName,
                status: status,
              )
            else
              MemberBar(
                member: member,
                deckelCents: members.memberDeckel,
                showBackButton: location.startsWith('/cart'),
                onBackPressed: () => context.go('/products'),
                onLogoutPressed: () {
                  // ADR-0027: all session ends go through endSession(), which
                  // refuses to run mid-checkout (rule 7).
                  if (session.endSession()) context.go('/idle');
                },
                status: status,
              ),
            // Above everything else, on every screen: the terminal is now
            // talking to a backend with a different history than before, and
            // sync is hard-blocked until staff confirm it is safe (ADR-0035,
            // #380). Placed above the quarantine warning — a pairing
            // mismatch calls the whole quarantine list into question too.
            const PairingMismatchBanner(),
            // Directly below it, for the same reason and with the same reach:
            // an expired credential means nothing rung up from here reaches
            // the backend either (#395). Below the mismatch because a mismatch
            // calls more into question — but above the quarantine list, which
            // cannot be worked through until the terminal can sync at all.
            const CredentialExpiredBanner(),
            // Above everything else, on every screen: a sale the backend
            // refused is money nobody will ever bill unless staff act (issue
            // #152).
            const FailedSalesBanner(),
            Expanded(
              child: Stack(
                children: [
                  child,
                  if (session.showTimeoutWarning)
                    _TimeoutWarningOverlay(
                      secondsLeft: session.warningSecondsLeft,
                      onContinue: session.recordActivity,
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Full-screen "Still there?" countdown shown before the inactivity timeout
/// ends the session. Any tap dismisses it via the activity Listener above.
class _TimeoutWarningOverlay extends StatelessWidget {
  final int secondsLeft;
  final VoidCallback onContinue;

  const _TimeoutWarningOverlay({
    required this.secondsLeft,
    required this.onContinue,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Positioned.fill(
      child: ColoredBox(
        color: AppColors.scrim,
        child: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                l10n.sessionTimeoutWarningTitle,
                style: TextStyle(
                  color: AppColors.ink,
                  fontSize: AppFontSizes.xxl,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                l10n.sessionTimeoutWarningBody(secondsLeft),
                style: TextStyle(
                  color: AppColors.inkSecondary,
                  fontSize: AppFontSizes.lg,
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              FilledButton(
                key: const Key('session-timeout-continue'),
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.accent,
                  foregroundColor: AppColors.onAccent,
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.xl,
                    vertical: AppSpacing.lg,
                  ),
                ),
                onPressed: onContinue,
                child: Text(
                  l10n.sessionTimeoutContinue,
                  style: TextStyle(fontSize: AppFontSizes.lg),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
