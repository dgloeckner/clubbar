import 'package:logger/logger.dart';

/// Makes every [Logger] in the app log in a release build.
///
/// The logger package's default filter is `DevelopmentFilter`, which decides
/// inside an `assert`. A release build compiles asserts out, so that filter
/// lets **nothing** through — and every terminal on a Pi is a release build.
/// No info line reached the journal and not one error reached `error.log`,
/// the file INSTALL.md calls the durable record (lost card taps, for one).
///
/// `ProductionFilter` applies the level without asserts. Info, not debug: the
/// journal is size-capped (INSTALL.md §7) and debug lines are for a developer
/// with a debugger attached. `error.log` still takes errors only
/// ([ErrorFileOutput]).
///
/// Call it first in `main()`, before any [Logger] is constructed: a logger
/// reads the default filter when it is created, not when it logs.
void configureReleaseLogging() {
  Logger.level = Level.info;
  Logger.defaultFilter = () => ProductionFilter();
}

/// Process-wide logger for code that has no constructor-injected one.
///
/// [ErrorSignal] uses it to record the raw exception behind a
/// [TerminalErrorKey], which is the only place that text may go. `main()` swaps
/// in the configured logger (console + error file) during startup; until then a
/// plain console logger applies, which is also what tests get.
class AppLog {
  static Logger _logger =
      Logger(printer: SimplePrinter(printTime: true, colors: false));

  static Logger get instance => _logger;

  static void configure(Logger logger) => _logger = logger;
}
