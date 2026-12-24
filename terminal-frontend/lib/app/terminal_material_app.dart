import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:clubbar_terminal/app/terminal_theme.dart';
import 'package:clubbar_terminal/config/app_config.dart';
import 'package:clubbar_terminal/config/app_router.dart';
import 'package:clubbar_terminal/controllers/session_controller.dart';
import 'package:clubbar_terminal/l10n/app_localizations.dart';
import 'package:clubbar_terminal/providers/locale_provider.dart';
import 'package:clubbar_terminal/providers/members_provider.dart';
import 'package:clubbar_terminal/services/config_service.dart';
import 'package:clubbar_terminal/services/display_power.dart';
import 'package:clubbar_terminal/utils/design_tokens.dart';
import 'package:clubbar_terminal/utils/kiosk_touch.dart';
import 'package:clubbar_terminal/widgets/screen_blanker.dart';

/// The routed [MaterialApp] of the terminal.
///
/// Owns the [GoRouter] for the app's lifetime. It used to be built inside
/// [build], so switching the language mid-session — which notifies
/// [LocaleProvider] — handed [MaterialApp.router] a brand-new router starting
/// at `/idle`, dismounting the navigator and bouncing the member back to
/// `/products` with any open sheet gone (issue #33). Creating it once keeps
/// navigation state across locale changes; the locale itself still rebuilds
/// the widgets below.
class TerminalMaterialApp extends StatefulWidget {
  final ConfigService configService;
  final ScrollBehavior? scrollBehavior;

  const TerminalMaterialApp({
    super.key,
    required this.configService,
    this.scrollBehavior,
  });

  @override
  State<TerminalMaterialApp> createState() => _TerminalMaterialAppState();
}

class _TerminalMaterialAppState extends State<TerminalMaterialApp> {
  late final GoRouter _router;
  late final SessionController _session;

  /// Null when the terminal only paints black rather than powering the panel
  /// down — see [ConfigService.screenBlankingPowersOutput].
  DisplayPower? _displayPower;

  @override
  void initState() {
    super.initState();
    _router = createAppRouter(
      membersProvider: context.read<MembersProvider>(),
      configService: widget.configService,
    );
    _session = context.read<SessionController>();
    _followSession();
    _session.addListener(_followSession);
    AppColors.inForce.addListener(_repaintInNewPalette);
    if (widget.configService.screenBlankingPowersOutput) {
      _displayPower = WlopmDisplayPower(
        output: widget.configService.screenBlankingOutput!,
      );
    }
  }

  @override
  void dispose() {
    _session.removeListener(_followSession);
    AppColors.inForce.removeListener(_repaintInNewPalette);
    _router.dispose();
    super.dispose();
  }

  /// Puts the palette the session asks for in force (#1131). The one place
  /// that writes it: a [ValueNotifier] says nothing when the value is the one
  /// it already has, so an ordinary session event repaints nothing.
  void _followSession() {
    AppColors.inForce.value =
        _session.lightPalette ? AppPalette.light : AppPalette.dark;
  }

  /// Rebuilds everything on screen after [AppColors.inForce] changed.
  ///
  /// `setState` alone would not do: it hands down a new theme, which reaches
  /// only the widgets that depend on it. Most of the terminal reads
  /// [AppColors] directly, and a route, a sheet or an identical child widget
  /// is skipped by an ordinary rebuild — leaving a screen in two palettes at
  /// once. So every element below is marked, the way a hot reload does it.
  /// State, scroll positions and open routes are untouched: elements are
  /// rebuilt, not replaced.
  void _repaintInNewPalette() {
    void mark(Element element) {
      element.markNeedsBuild();
      element.visitChildren(mark);
    }

    mark(context as Element);
  }

  @override
  Widget build(BuildContext context) {
    final localeProvider = context.watch<LocaleProvider>();

    return MaterialApp.router(
      title: AppConfig.appName,
      // A kiosk has no developer looking at it: the ribbon a debug build
      // paints over the header's top-right corner sits exactly where the
      // clock is, and it is not a signal anyone at the bar can act on.
      debugShowCheckedModeBanner: false,
      scrollBehavior: widget.scrollBehavior,
      // Raise the touch slop for every route, dialog and sheet below. The
      // engine reports the platform's own slop through `gestureSettings`
      // (Linux desktop reports none, so recognizers fall back to the 18 px
      // `kTouchSlop`); overriding it here is what the drag recognizers of the
      // product grid and the cart list actually read.
      // ScreenBlanker sits outside the MediaQuery so it covers every route,
      // dialog and sheet the navigator below can put on screen — the blanked
      // terminal must be black whatever it was showing (#763).
      builder: (context, child) => ScreenBlanker(
        enabled: widget.configService.screenBlankingEnabled,
        timeout: widget.configService.screenBlankingTimeout,
        displayPower: _displayPower,
        child: MediaQuery(
          data: MediaQuery.of(context).copyWith(
            gestureSettings: const DeviceGestureSettings(
              touchSlop: kKioskTouchSlop,
            ),
          ),
          child: child ?? const SizedBox.shrink(),
        ),
      ),
      theme: buildTerminalTheme(),
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: LocaleProvider.supportedLocales,
      locale: localeProvider.locale,
      routerConfig: _router,
    );
  }
}
