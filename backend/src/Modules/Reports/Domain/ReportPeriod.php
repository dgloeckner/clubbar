<?php

declare(strict_types=1);

namespace App\Modules\Reports\Domain;

use App\Shared\Exceptions\InvalidQueryParameterException;
use DateTimeImmutable;
use DateTimeZone;

/**
 * The stretch of club calendar days a report covers (UC-A50).
 *
 * A report used to be handed a date range *and* a `group_by`, and the reader
 * was left to work out that ninety daily bars are unreadable and that two
 * monthly ones say nothing. The period decides that itself: it knows how long
 * it is, what it is compared against, and how finely its timeline is drawn.
 *
 * Both ends are calendar days in the club's zone and both are inclusive — the
 * shape a person means by "from the 22nd to the 22nd". Turning them into UTC
 * instants is the repository's business (Pattern 020).
 */
final readonly class ReportPeriod
{
    /** Day by day up to the longest month. */
    private const MAX_DAYS_BY_DAY = 31;

    /**
     * Week by week up to the longest quarter; beyond it, months. The periods
     * the page offers start at six months, so all of them read in months —
     * the unit a club with a handful of bookings each can compare.
     */
    private const MAX_DAYS_BY_WEEK = 92;

    /**
     * The longest period a report answers. It bounds the zero-filled timeline
     * and the daylight-saving arms the grouping expression has to carry, and
     * ten years is the retention horizon of the records themselves.
     */
    private const MAX_DAYS = 3660;

    private const DATE_ONLY = '/^\d{4}-\d{2}-\d{2}$/';

    private function __construct(
        public string $dateFrom,
        public string $dateTo,
    ) {}

    /**
     * @throws InvalidQueryParameterException naming `date_from` or `date_to`
     */
    public static function fromRequest(?string $dateFrom, ?string $dateTo): self
    {
        $from = self::day('date_from', $dateFrom);
        $to = self::day('date_to', $dateTo);

        if ($to < $from) {
            throw self::reject('date_to', 'date_to must not be before date_from.');
        }

        $period = new self($from->format('Y-m-d'), $to->format('Y-m-d'));
        if ($period->days() > self::MAX_DAYS) {
            throw self::reject('date_from', sprintf('A report covers at most %d days.', self::MAX_DAYS));
        }

        return $period;
    }

    /** How many calendar days the period spans, both ends counted. */
    public function days(): int
    {
        return (int) self::parse($this->dateFrom)->diff(self::parse($this->dateTo))->days + 1;
    }

    /**
     * The period of equal length that ends the day before this one starts —
     * what every delta on the report is measured against.
     */
    public function previous(): self
    {
        $from = self::parse($this->dateFrom);

        return new self(
            $from->modify(sprintf('-%d days', $this->days()))->format('Y-m-d'),
            $from->modify('-1 day')->format('Y-m-d'),
        );
    }

    /**
     * How finely the timeline is drawn: `day`, `week` or `month`.
     *
     * @return 'day'|'week'|'month'
     */
    public function bucket(): string
    {
        $days = $this->days();

        return match (true) {
            $days <= self::MAX_DAYS_BY_DAY => 'day',
            $days <= self::MAX_DAYS_BY_WEEK => 'week',
            default => 'month',
        };
    }

    /**
     * The first day of every timeline bucket the period touches, oldest first.
     *
     * This is what lets the timeline show an empty week as an empty week: the
     * query answers only the buckets that saw a sale, and a chart built from
     * those alone closes the gaps and reads as a busier bar than it was.
     *
     * A week is named by its Monday and a month by its first, so the first
     * bucket may start before the period does.
     *
     * `$bucket` defaults to the period's own; the period before is cut the way
     * the one it is compared with is, whatever its own length would choose.
     *
     * @param 'day'|'week'|'month'|null $bucket
     * @return list<string>
     */
    public function bucketStarts(?string $bucket = null): array
    {
        $bucket ??= $this->bucket();
        $cursor = self::parse($this->dateFrom);
        $end = self::parse($this->dateTo);

        [$cursor, $step] = match ($bucket) {
            'week' => [$cursor->modify(sprintf('-%d days', (int) $cursor->format('N') - 1)), '+7 days'],
            'month' => [$cursor->modify('first day of this month'), '+1 month'],
            default => [$cursor, '+1 day'],
        };

        $starts = [];
        while ($cursor <= $end) {
            $starts[] = $cursor->format('Y-m-d');
            $cursor = $cursor->modify($step);
        }

        return $starts;
    }

    /** The period as the filter set the report queries narrow by. */
    public function filters(): ReportFilters
    {
        return new ReportFilters(dateFrom: $this->dateFrom, dateTo: $this->dateTo);
    }

    /**
     * @return array{date_from: string, date_to: string, days: int}
     */
    public function toArray(): array
    {
        return ['date_from' => $this->dateFrom, 'date_to' => $this->dateTo, 'days' => $this->days()];
    }

    private static function day(string $parameter, ?string $value): DateTimeImmutable
    {
        $value = trim((string) $value);
        if ($value === '') {
            throw self::reject($parameter, sprintf('%s is required.', $parameter));
        }
        if (preg_match(self::DATE_ONLY, $value) !== 1) {
            throw self::reject($parameter, sprintf('%s must be a date (YYYY-MM-DD).', $parameter));
        }

        $day = self::parse($value);
        // PHP rolls 2026-02-30 forward to March: a typo, not a date.
        if ($day->format('Y-m-d') !== $value) {
            throw self::reject($parameter, sprintf('%s is not a calendar day.', $parameter));
        }

        return $day;
    }

    /**
     * Calendar arithmetic only — which day follows which — so the zone is
     * fixed to UTC, where no day is 23 or 25 hours long.
     */
    private static function parse(string $day): DateTimeImmutable
    {
        return new DateTimeImmutable($day . ' 00:00:00', new DateTimeZone('UTC'));
    }

    private static function reject(string $parameter, string $message): InvalidQueryParameterException
    {
        return new InvalidQueryParameterException($message, [$parameter => [$message]]);
    }
}
