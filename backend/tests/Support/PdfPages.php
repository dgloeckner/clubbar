<?php

declare(strict_types=1);

namespace Tests\Support;

use setasign\Fpdi\Fpdi;

/**
 * How many pages a PDF has — for asserting that a fill lost none.
 *
 * This lived on `MandateDocumentFiller` as a public method with no production
 * caller. That made the PDF parser reachable from one more place in `src/` than
 * the product needs it in: the fill itself is the only thing there that reads a
 * PDF, and keeping it that way is easier when nothing else offers to.
 *
 * It counts the way the fill does, with FPDI's own parser rather than a regex
 * over `/Type /Page`, because the question these tests ask is "would this
 * document import with every page it had" — and that is FPDI's answer to give.
 */
final class PdfPages
{
    public static function count(string $pdf): int
    {
        // FPDI reads from a path. One file, created here and removed by name:
        // nothing is globbed and no directory is touched (CLAUDE.md,
        // "Destructive Test Cleanup").
        $path = tempnam(sys_get_temp_dir(), 'clubbar-pdf-pages-');
        if ($path === false) {
            throw new \RuntimeException('Could not create a temporary file to count PDF pages in.');
        }

        try {
            file_put_contents($path, $pdf);

            return (new Fpdi('P', 'pt'))->setSourceFile($path);
        } finally {
            @unlink($path);
        }
    }
}
