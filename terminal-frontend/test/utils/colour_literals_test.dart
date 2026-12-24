import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// A colour comes from `AppColors`, which answers for the palette in force
/// (#1125). A literal anywhere else is a pixel that stays dark when the member
/// has chosen light, so this scans for them rather than trusting review.
void main() {
  /// Files allowed to name a colour, and why.
  const allowed = {
    'lib/utils/design_tokens.dart': 'where the palettes are',
    'lib/widgets/beer_mat.dart':
        'illustration: a Bierdeckel is cardboard in either palette',
    'lib/widgets/login_success_overlay.dart':
        'illustration: the glass being poured at sign-in',
    'lib/widgets/screen_blanker.dart':
        'black is the absence of a picture, not a colour of the interface',
  };

  // `Colors.transparent` is not a colour either palette could disagree about.
  final literal = RegExp(
    r'\bColor\(\s*0x|\bColor\.from(?:ARGB|RGBO)\(|'
    r'\b(?:Colors|CupertinoColors)\.(?!transparent\b)\w+|\bhexToColor\(',
  );

  Iterable<File> sources() => Directory('lib')
      .listSync(recursive: true)
      .whereType<File>()
      .where((f) => f.path.endsWith('.dart'))
      .where((f) => !f.path.startsWith('lib/generated/'));

  List<String> literalsIn(File file) {
    final found = <String>[];
    final lines = file.readAsLinesSync();
    for (var i = 0; i < lines.length; i++) {
      final code = lines[i].split('//').first;
      if (literal.hasMatch(code)) {
        found.add('${file.path}:${i + 1}: ${lines[i].trim()}');
      }
    }
    return found;
  }

  test('no colour literal outside the tokens and the illustrations', () {
    final offenders = [
      for (final file in sources())
        if (!allowed.containsKey(file.path)) ...literalsIn(file),
    ];
    expect(offenders, isEmpty,
        reason: 'take the colour from AppColors, so that it follows the '
            'palette in force');
  });

  test('the allowlist holds only files that still need it', () {
    for (final path in allowed.keys) {
      expect(File(path).existsSync(), isTrue, reason: '$path is gone');
      expect(literalsIn(File(path)), isNotEmpty,
          reason: '$path names no colour any more; take it off the list');
    }
  });

  test('the scan recognises what it is looking for', () {
    for (final code in [
      'color: const Color(0xff0a1628),',
      'color: Colors.white,',
      'Colors.black.withValues(alpha: 0.3)',
      'Color.fromARGB(255, 1, 2, 3)',
      "hexToColor('#ffffff')",
    ]) {
      expect(literal.hasMatch(code), isTrue, reason: code);
    }
    for (final code in [
      'color: AppColors.ink,',
      'color: Colors.transparent,',
      'valueColor: AlwaysStoppedAnimation<Color>(AppColors.accent)',
    ]) {
      expect(literal.hasMatch(code), isFalse, reason: code);
    }
  });
}
