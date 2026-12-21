<?php

declare(strict_types=1);

namespace Tests\Unit\Modules\Registrations\Documents;

use PHPUnit\Framework\TestCase;

/**
 * One place in `src/` reads a PDF, and this keeps it at one.
 *
 * FPDI is two things in one package: a writer mixin and a PDF **parser**. The
 * product needs the parser exactly once — `MandateDocumentFiller` importing
 * the pages of the club's Anmeldung (ADR-0052 decision 5) — and every advisory
 * the library has had is in that parser. So "who can hand it bytes" is worth
 * being able to answer by naming a file.
 *
 * It had drifted to three. `BrandedSheet` extended `Fpdi` to draw a poster it
 * imports nothing into, and the filler carried a public `pageCount()` that only
 * tests called. Neither was a hole; both made the answer longer than it is.
 *
 * A class that only draws extends `FPDF`. A test that needs to count pages
 * uses `Tests\Support\PdfPages`.
 */
final class PdfParserReachTest extends TestCase
{
    private const THE_ONE_READER = 'Modules/Registrations/Documents/MandateDocumentFiller.php';

    public function test_only_the_mandate_filler_touches_the_pdf_parser(): void
    {
        $src = dirname(__DIR__, 5) . '/src';
        self::assertDirectoryExists($src);

        $offenders = [];
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($src, \FilesystemIterator::SKIP_DOTS));

        foreach ($files as $file) {
            if ($file->getExtension() !== 'php') {
                continue;
            }

            $relative = substr($file->getPathname(), strlen($src) + 1);
            if ($relative === self::THE_ONE_READER) {
                continue;
            }

            // Code, not prose: plenty of docblocks explain what FPDI cannot do.
            $code = implode('', array_map(
                static fn (array|string $token): string => is_array($token)
                    && in_array($token[0], [T_COMMENT, T_DOC_COMMENT], true) ? '' : (is_array($token) ? $token[1] : $token),
                token_get_all((string) file_get_contents($file->getPathname())),
            ));

            if (preg_match('~setasign\\\\Fpdi|\bsetSourceFile\s*\(|\bimportPage\s*\(~', $code) === 1) {
                $offenders[] = $relative;
            }
        }

        self::assertSame(
            [],
            $offenders,
            'These files reach the PDF parser. Only ' . self::THE_ONE_READER . ' may: extend FPDF to draw, '
            . 'and use Tests\Support\PdfPages to count pages in a test.',
        );
    }

    /** The guard above is only worth something if it can see the one real use. */
    public function test_the_filler_is_where_the_parser_is_used(): void
    {
        $filler = (string) file_get_contents(dirname(__DIR__, 5) . '/src/' . self::THE_ONE_READER);

        self::assertStringContainsString('use setasign\Fpdi\Fpdi;', $filler);
        self::assertMatchesRegularExpression('~->setSourceFile\(~', $filler);
    }
}
