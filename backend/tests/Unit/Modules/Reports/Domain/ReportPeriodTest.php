<?php

declare(strict_types=1);

namespace Tests\Unit\Modules\Reports\Domain;

use App\Modules\Reports\Domain\ReportPeriod;
use App\Shared\Exceptions\InvalidQueryParameterException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The period a report covers (UC-A50): which days it spans, what it is
 * compared against, and how finely its timeline is drawn.
 *
 * These are the decisions the old page left to the reader as a "group by"
 * dropdown. They are made once here, so no admin has to know that 90 days of
 * daily bars is unreadable before the chart can be read.
 */
class ReportPeriodTest extends TestCase
{
    public function test_a_period_counts_both_of_its_ends(): void
    {
        $period = ReportPeriod::fromRequest('2026-11-22', '2026-12-22');

        $this->assertSame('2026-11-22', $period->dateFrom);
        $this->assertSame('2026-12-22', $period->dateTo);
        $this->assertSame(31, $period->days());
    }

    public function test_a_single_day_is_a_period_of_one_day(): void
    {
        $this->assertSame(1, ReportPeriod::fromRequest('2026-12-22', '2026-12-22')->days());
    }

    /**
     * The comparison is the stretch of equal length that ends the day before
     * this one starts — the only "previous period" that exists for an
     * arbitrary range, and the one a delta can be read against without a
     * footnote.
     */
    public function test_the_previous_period_is_the_same_length_and_ends_the_day_before(): void
    {
        $previous = ReportPeriod::fromRequest('2026-11-22', '2026-12-22')->previous();

        $this->assertSame('2026-10-22', $previous->dateFrom);
        $this->assertSame('2026-11-21', $previous->dateTo);
        $this->assertSame(31, $previous->days());
    }

    /**
     * @return array<string, array{string, string, string}>
     */
    public static function bucketProvider(): array
    {
        return [
            'one day' => ['2026-12-22', '2026-12-22', 'day'],
            'a month of days' => ['2026-11-22', '2026-12-22', 'day'],
            'the longest month still fits daily bars' => ['2026-01-01', '2026-01-31', 'day'],
            'one day more reads by week' => ['2026-01-01', '2026-02-01', 'week'],
            'the longest quarter' => ['2026-10-01', '2026-12-31', 'week'],
            'one day more reads by month' => ['2026-10-01', '2027-01-01', 'month'],
            // The three periods the page offers, on the shortest day each can
            // have: the first of a month, with the short months behind it.
            'six months, at their shortest' => ['2026-02-01', '2026-07-01', 'month'],
            'twelve months, at their shortest' => ['2026-02-01', '2027-01-01', 'month'],
            'twenty-four months' => ['2025-01-01', '2026-12-22', 'month'],
        ];
    }

    #[DataProvider('bucketProvider')]
    public function test_the_timeline_bucket_follows_the_length_of_the_period(string $from, string $to, string $bucket): void
    {
        $this->assertSame($bucket, ReportPeriod::fromRequest($from, $to)->bucket());
    }

    public function test_daily_buckets_are_every_day_of_the_period(): void
    {
        $starts = ReportPeriod::fromRequest('2026-12-20', '2026-12-22')->bucketStarts();

        $this->assertSame(['2026-12-20', '2026-12-21', '2026-12-22'], $starts);
    }

    /**
     * A week is named by its Monday, and the first one starts before the
     * period does when the period opens mid-week: the bucket is the calendar
     * week the sales fell in, not a seven-day slice of the range.
     */
    public function test_weekly_buckets_are_the_mondays_the_period_touches(): void
    {
        // 2026-01-01 is a Thursday; 2026-02-15 a Sunday.
        $starts = ReportPeriod::fromRequest('2026-01-01', '2026-02-15')->bucketStarts();

        $this->assertSame('2025-12-29', $starts[0]);
        $this->assertSame('2026-02-09', $starts[count($starts) - 1]);
        $this->assertCount(7, $starts);
    }

    public function test_monthly_buckets_are_the_first_of_every_month_the_period_touches(): void
    {
        $starts = ReportPeriod::fromRequest('2026-01-15', '2026-12-22')->bucketStarts();

        $this->assertSame('2026-01-01', $starts[0]);
        $this->assertSame('2026-12-01', $starts[11]);
        $this->assertCount(12, $starts);
    }

    /**
     * The period before is drawn against this one, so it is cut the way this
     * one is even where its own calendar would have fallen on the other side
     * of a limit.
     */
    public function test_buckets_can_be_cut_the_way_another_period_is(): void
    {
        $starts = ReportPeriod::fromRequest('2026-12-07', '2026-12-22')->bucketStarts('week');

        $this->assertSame(['2026-12-07', '2026-12-14', '2026-12-21'], $starts);
    }

    public function test_a_period_hands_its_days_to_the_queries_as_filters(): void
    {
        $filters = ReportPeriod::fromRequest('2026-11-22', '2026-12-22')->filters();

        $this->assertSame('2026-11-22', $filters->dateFrom);
        $this->assertSame('2026-12-22', $filters->dateTo);
        $this->assertSame([], $filters->productIds);
    }

    // ── Refusals ────────────────────────────────────────────────────────────

    /**
     * @return array<string, array{?string, ?string, string}>
     */
    public static function refusalProvider(): array
    {
        return [
            'no start' => [null, '2026-12-22', 'date_from'],
            'no end' => ['2026-11-22', null, 'date_to'],
            'an empty start' => ['', '2026-12-22', 'date_from'],
            'a start that is not a date' => ['yesterday', '2026-12-22', 'date_from'],
            'an end that is not a date' => ['2026-11-22', '22.12.2026', 'date_to'],
            'a day the calendar does not have' => ['2026-02-30', '2026-12-22', 'date_from'],
            'an end before the start' => ['2026-12-22', '2026-11-22', 'date_to'],
            'more than ten years' => ['2010-01-01', '2026-12-22', 'date_from'],
        ];
    }

    /**
     * Each refusal names the parameter at fault, so the caller is told which
     * of the two dates to look at.
     */
    #[DataProvider('refusalProvider')]
    public function test_a_malformed_period_is_refused_naming_the_parameter(?string $from, ?string $to, string $parameter): void
    {
        try {
            ReportPeriod::fromRequest($from, $to);
            $this->fail('The period was accepted.');
        } catch (InvalidQueryParameterException $e) {
            $this->assertArrayHasKey($parameter, $e->getMessages());
        }
    }
}
