import 'package:clubbar_terminal/utils/app_logger.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:logger/logger.dart';

class _CollectingOutput extends LogOutput {
  final levels = <Level>[];

  @override
  void output(OutputEvent event) => levels.add(event.level);
}

void main() {
  late LogFilter Function() savedFilter;
  late Level savedLevel;

  setUp(() {
    savedFilter = Logger.defaultFilter;
    savedLevel = Logger.level;
  });

  tearDown(() {
    Logger.defaultFilter = savedFilter;
    Logger.level = savedLevel;
  });

  // The logger package's default is DevelopmentFilter, which decides inside an
  // `assert` — so in a release build, where asserts are compiled out, it lets
  // nothing through. Every terminal on a Pi ran that way: no info in the
  // journal, and not one line in error.log. A test cannot switch asserts off,
  // so it pins the filter *type* that does not depend on them.
  test('release logging uses a filter that does not depend on asserts', () {
    configureReleaseLogging();

    expect(Logger.defaultFilter(), isA<ProductionFilter>());
  });

  test('every logger created afterwards passes info and above, and drops debug', () {
    configureReleaseLogging();
    final output = _CollectingOutput();
    final logger = Logger(printer: SimplePrinter(), output: output);

    logger.d('debug');
    logger.i('info');
    logger.w('warning');
    logger.e('error');

    expect(output.levels, [Level.info, Level.warning, Level.error]);
  });
}
