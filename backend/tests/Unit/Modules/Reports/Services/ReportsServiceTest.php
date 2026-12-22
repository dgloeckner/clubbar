<?php

declare(strict_types=1);

namespace Tests\Unit\Modules\Reports\Services;

use App\Modules\Members\Repositories\MembersRepository;
use App\Modules\Reports\Domain\ReportFilters;
use App\Modules\Reports\Repositories\ReportsRepository;
use App\Modules\Reports\Services\ReportsService;
use App\Shared\Exceptions\InvalidQueryParameterException;
use PHPUnit\Framework\TestCase;

/**
 * What the reporting service decides, now that the SQL lives behind a
 * repository (#118): which reports exist, how a page is bounded, what a
 * percentage is, and where one till session ends and the next begins.
 */
class ReportsServiceTest extends TestCase
{
    private ReportsRepository $repository;
    private MembersRepository $membersRepository;
    private ReportsService $service;

    protected function setUp(): void
    {
        $this->repository = $this->createMock(ReportsRepository::class);
        $this->membersRepository = $this->createMock(MembersRepository::class);
        $this->service = new ReportsService($this->repository, $this->membersRepository);
    }

    /**
     * @param array{total_revenue_cents?: int, transaction_count?: int, unique_member_count?: int} $overrides
     */
    private function stubSummary(array $overrides = []): void
    {
        $this->repository->method('summary')->willReturn($overrides + [
            'total_revenue_cents' => 0,
            'transaction_count' => 0,
            'unique_member_count' => 0,
        ]);
    }

    // ── The overview (UC-A50) ───────────────────────────────────────────────

    private const NO_TOTALS = [
        'revenue_cents' => 0,
        'transaction_count' => 0,
        'unique_member_count' => 0,
        'active_day_count' => 0,
    ];

    /**
     * An overview whose queries all answer nothing, so a test can override
     * only the one it is about.
     *
     * @param array<string, mixed> $answers method → return value
     */
    private function stubOverview(array $answers = [], int $memberCount = 0): void
    {
        $answers += [
            'periodTotals' => self::NO_TOTALS,
            'timeline' => [],
            'topProducts' => [],
            'countProductsSold' => 0,
            'categoryTotals' => [],
            'weekdayHourDistribution' => [],
            'dayTotals' => [],
            'latestBookings' => [],
            'countNewBuyers' => 0,
            'firstRecordDay' => '2020-01-01',
        ];
        $this->membersRepository->method('countActive')->willReturn($memberCount);
        foreach ($answers as $method => $answer) {
            $this->repository->method($method)->willReturn($answer);
        }
    }

    public function test_a_malformed_period_is_refused_before_any_query_runs(): void
    {
        $this->repository->expects($this->never())->method('periodTotals');

        $this->expectException(InvalidQueryParameterException::class);
        $this->service->getOverview('2026-12-22', '2026-11-22');
    }

    public function test_the_overview_names_its_period_and_the_one_it_is_compared_against(): void
    {
        $this->stubOverview();

        $overview = $this->service->getOverview('2026-11-22', '2026-12-22')->toArray();

        $this->assertSame(['date_from' => '2026-11-22', 'date_to' => '2026-12-22', 'days' => 31], $overview['period']);
        $this->assertSame(
            ['date_from' => '2026-10-22', 'date_to' => '2026-11-21', 'days' => 31],
            $overview['previous_period'],
        );
    }

    /**
     * The same question asked twice — once of the period, once of the stretch
     * before it — so every delta on the page compares like with like.
     */
    public function test_the_previous_summary_is_the_same_totals_for_the_period_before(): void
    {
        $current = ['revenue_cents' => 4850, 'transaction_count' => 32, 'unique_member_count' => 13, 'active_day_count' => 6];
        $before = ['revenue_cents' => 3000, 'transaction_count' => 20, 'unique_member_count' => 9, 'active_day_count' => 4];

        $this->repository->method('periodTotals')->willReturnCallback(
            static fn(ReportFilters $filters): array => $filters->dateFrom === '2026-11-22' ? $current : $before,
        );
        $this->stubOverview();

        $overview = $this->service->getOverview('2026-11-22', '2026-12-22')->toArray();

        $this->assertSame($current, $overview['summary']);
        $this->assertSame($before, $overview['previous_summary']);
    }

    /**
     * A comparison may only be drawn against a period the records cover from
     * its first day. Before the records begin, a zero is not a quiet stretch
     * but one nobody recorded, and "▲ 335,10 €" against it is a gain the club
     * never made. A stretch covered only in part would understate it the same
     * way, just less visibly.
     *
     * The period 2026-11-22..2026-12-22 is compared with 2026-10-22..2026-11-21.
     *
     * @return array<string, array{?string, bool}>
     */
    public static function recordsBeginnings(): array
    {
        return [
            'records long before the previous period' => ['2024-03-01', true],
            'records from the previous period\'s first day' => ['2026-10-22', true],
            'records from the day after it' => ['2026-10-23', false],
            'records only from within the period itself' => ['2026-12-01', false],
            'no records at all' => [null, false],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('recordsBeginnings')]
    public function test_a_comparison_is_offered_only_when_the_records_cover_the_whole_period_before(
        ?string $recordsSince,
        bool $available,
    ): void {
        $this->stubOverview(['firstRecordDay' => $recordsSince]);

        $overview = $this->service->getOverview('2026-11-22', '2026-12-22')->toArray();

        $this->assertSame(['available' => $available, 'records_since' => $recordsSince], $overview['comparison']);
    }

    /**
     * The chart must show a day nothing was sold on as an empty day. Built
     * from the answered buckets alone it would close the gaps, and a bar that
     * opens twice a week would read as one that never shuts.
     */
    public function test_the_timeline_carries_every_bucket_of_the_period_sold_or_not(): void
    {
        $this->stubOverview([
            'timeline' => ['2026-12-21' => self::point(800, 2, 1, 1)],
        ]);

        $timeline = $this->service->getOverview('2026-12-20', '2026-12-22')->toArray()['timeline'];

        $this->assertSame('day', $timeline['bucket']);
        $this->assertSame([
            ['start' => '2026-12-20', ...self::NO_TOTALS],
            ['start' => '2026-12-21', ...self::point(800, 2, 1, 1)],
            ['start' => '2026-12-22', ...self::NO_TOTALS],
        ], $timeline['points']);
    }

    /** @return array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int} */
    private static function point(int $revenue, int $transactions, int $members, int $days): array
    {
        return [
            'revenue_cents' => $revenue,
            'transaction_count' => $transactions,
            'unique_member_count' => $members,
            'active_day_count' => $days,
        ];
    }

    /**
     * The race is drawn against the stretch before, bucket by bucket, so that
     * stretch arrives cut the same way and just as complete.
     */
    public function test_the_previous_timeline_is_the_period_before_in_the_same_bucket(): void
    {
        $asked = [];
        $this->repository->method('timeline')->willReturnCallback(
            static function (ReportFilters $filters, string $bucket) use (&$asked): array {
                $asked[] = [$filters->dateFrom, $filters->dateTo, $bucket];

                return $filters->dateFrom === '2026-12-17' ? ['2026-12-18' => self::point(300, 1, 1, 1)] : [];
            },
        );
        $this->stubOverview();

        $previous = $this->service->getOverview('2026-12-20', '2026-12-22')->toArray()['previous_timeline'];

        $this->assertSame([
            ['2026-12-20', '2026-12-22', 'day'],
            ['2026-12-17', '2026-12-19', 'day'],
        ], $asked);
        $this->assertSame('day', $previous['bucket']);
        $this->assertSame([
            ['start' => '2026-12-17', ...self::NO_TOTALS],
            ['start' => '2026-12-18', ...self::point(300, 1, 1, 1)],
            ['start' => '2026-12-19', ...self::NO_TOTALS],
        ], $previous['points']);
    }

    /**
     * A year of a large club is a megabyte of rows, so the list is capped at
     * the newest thousand, and the total beside it is what lets the page say
     * that it is showing a part.
     */
    public function test_the_bookings_are_capped_and_carry_the_uncapped_total(): void
    {
        $booking = [
            'date' => '2026-12-21',
            'time' => '20:15',
            'names' => ['de' => 'Helles'],
            'volume_ml' => 500,
            'category_id' => 'c-1',
            'amount_cents' => 180,
        ];
        $this->repository->expects($this->once())
            ->method('latestBookings')
            ->with($this->anything(), 1000)
            ->willReturn([$booking]);
        $this->stubOverview(['periodTotals' => self::point(9000, 1204, 80, 200)], memberCount: 90);

        $bookings = $this->service->getOverview('2026-01-01', '2026-12-22')->toArray()['bookings'];

        $this->assertSame(['total' => 1204, 'items' => [$booking]], $bookings);
    }

    public function test_the_members_block_counts_buyers_before_and_now(): void
    {
        $this->repository->method('periodTotals')->willReturnCallback(
            static fn(ReportFilters $filters): array => $filters->dateFrom === '2026-01-01'
                ? self::point(9000, 60, 21, 30)
                : self::point(8000, 50, 18, 28),
        );
        $this->stubOverview(['countNewBuyers' => 5], memberCount: 30);

        $members = $this->service->getOverview('2026-01-01', '2026-12-22')->toArray()['members'];

        $this->assertSame(['active' => 21, 'total' => 30, 'previous_active' => 18, 'new' => 5], $members);
    }

    /**
     * Somebody who bought in March and left in June is a buyer of the period
     * and not a member any more. A club of leavers must not read "5 of 4".
     */
    public function test_the_member_total_is_never_smaller_than_the_buyers(): void
    {
        $this->stubOverview(['periodTotals' => self::point(900, 6, 5, 3)], memberCount: 4);

        $members = $this->service->getOverview('2026-01-01', '2026-12-22')->toArray()['members'];

        $this->assertSame(5, $members['total']);
    }

    public function test_a_long_period_asks_for_its_timeline_by_month(): void
    {
        $this->repository->expects($this->exactly(2))
            ->method('timeline')
            ->with($this->anything(), 'month')
            ->willReturn([]);
        $this->stubOverview();

        $timeline = $this->service->getOverview('2026-01-01', '2026-12-31')->toArray()['timeline'];

        $this->assertSame('month', $timeline['bucket']);
        $this->assertCount(12, $timeline['points']);
    }

    public function test_the_product_list_is_a_bounded_top_slice_that_says_how_many_there_are(): void
    {
        $beer = [
            'product_id' => 'p-1',
            'category_id' => 'c-1',
            'names' => ['de' => 'Helles'],
            'volume_ml' => 500,
            'transaction_count' => 12,
            'revenue_cents' => 1800,
        ];
        $this->repository->expects($this->once())
            ->method('topProducts')
            ->with($this->anything(), 20)
            ->willReturn([$beer]);
        $this->stubOverview(['countProductsSold' => 24]);

        $products = $this->service->getOverview('2026-11-22', '2026-12-22')->toArray()['products'];

        $this->assertSame(24, $products['total']);
        $this->assertSame([$beer], $products['top']);
    }

    public function test_categories_peak_hours_and_days_are_passed_through_as_answered(): void
    {
        $days = [['date' => '2026-12-21', 'transaction_count' => 2, 'revenue_cents' => 360]];
        $categories = [['category_id' => 'c-1', 'names' => ['de' => 'Bier'], 'transaction_count' => 20, 'revenue_cents' => 3000]];
        $slots = [['weekday' => 3, 'hour' => 21, 'transaction_count' => 9]];
        $this->stubOverview(['categoryTotals' => $categories, 'weekdayHourDistribution' => $slots, 'dayTotals' => $days]);

        $overview = $this->service->getOverview('2026-11-22', '2026-12-22')->toArray();

        $this->assertSame($categories, $overview['categories']);
        $this->assertSame($slots, $overview['peak_hours']);
        $this->assertSame($days, $overview['days']);
    }

    /**
     * Nothing in the overview may name a member or point at one (ADR-0029):
     * counts of how many there were, and no row per person. A single booking
     * is a date, a time, a product and an amount.
     */
    public function test_the_overview_carries_no_per_member_rows(): void
    {
        $this->stubOverview();

        $overview = $this->service->getOverview('2026-11-22', '2026-12-22')->toArray();

        $this->assertSame(
            [
                'period', 'previous_period', 'summary', 'previous_summary', 'timeline', 'previous_timeline',
                'products', 'categories', 'peak_hours', 'days', 'bookings', 'members', 'comparison',
            ],
            array_keys($overview),
        );
    }

    // ── Report validation ───────────────────────────────────────────────────

    public function test_an_unknown_report_type_is_refused_before_any_query_runs(): void
    {
        $this->repository->expects($this->never())->method('summary');

        $this->expectException(\InvalidArgumentException::class);
        $this->service->getReport('everything', null, null);
    }

    public function test_an_unknown_grouping_is_refused_before_any_query_runs(): void
    {
        $this->repository->expects($this->never())->method('summary');

        $this->expectException(\InvalidArgumentException::class);
        $this->service->getReport('revenue', null, null, 'phase-of-the-moon');
    }

    // ── Pagination ──────────────────────────────────────────────────────────

    public function test_a_page_size_over_the_cap_is_clamped_rather_than_honoured(): void
    {
        $this->stubSummary();
        $this->repository->expects($this->once())
            ->method('fetchGrouped')
            ->with($this->anything(), 'month', 'revenue', 100, 0)
            ->willReturn([]);

        $report = $this->service->getReport('revenue', null, null, 'month', null, null, 1, 5000);

        $this->assertSame(100, $report->perPage);
    }

    public function test_a_page_below_one_is_treated_as_the_first_page(): void
    {
        $this->stubSummary();
        $this->repository->expects($this->once())
            ->method('fetchGrouped')
            ->with($this->anything(), 'month', 'revenue', 25, 0)
            ->willReturn([]);

        $this->assertSame(1, $this->service->getReport('revenue', null, null, 'month', null, null, 0)->page);
    }

    public function test_the_offset_follows_the_requested_page(): void
    {
        $this->stubSummary();
        $this->repository->expects($this->once())
            ->method('fetchGrouped')
            ->with($this->anything(), 'day', 'revenue', 10, 20)
            ->willReturn([]);

        $this->service->getReport('revenue', null, null, 'day', null, null, 3, 10);
    }

    public function test_a_consumption_report_ranks_by_popularity_not_by_money(): void
    {
        $this->stubSummary();
        $this->repository->expects($this->once())
            ->method('fetchGrouped')
            ->with($this->anything(), $this->anything(), 'count', $this->anything(), $this->anything())
            ->willReturn([]);

        $this->service->getReport('consumption', null, null);
    }

    // ── Filters ─────────────────────────────────────────────────────────────

    public function test_comma_separated_ids_reach_the_repository_as_a_list(): void
    {
        $this->stubSummary();
        $this->repository->expects($this->once())
            ->method('countGroups')
            ->with($this->callback(function (ReportFilters $filters): bool {
                return $filters->categoryIds === ['c-1', 'c-2']
                    && $filters->productIds === ['p-9']
                    && $filters->dateFrom === '2026-01-01'
                    && $filters->dateTo === '2026-01-31';
            }))
            ->willReturn(0);
        $this->repository->method('fetchGrouped')->willReturn([]);

        $this->service->getReport('revenue', '2026-01-01', '2026-01-31', 'month', 'c-1,c-2', 'p-9');
    }

    public function test_an_empty_id_list_filters_on_nothing_rather_than_on_an_empty_string(): void
    {
        $filters = ReportFilters::fromRequest(null, null, '', ',,');

        $this->assertSame([], $filters->categoryIds);
        $this->assertSame([], $filters->productIds);
    }

    // ── Derived figures ─────────────────────────────────────────────────────

    public function test_each_row_carries_its_share_of_the_total(): void
    {
        $this->stubSummary(['total_revenue_cents' => 1000, 'transaction_count' => 4]);
        $this->repository->method('fetchGrouped')->willReturn([
            ['dimension' => 'Bier', 'dimension_id' => 'p-1', 'revenue_cents' => 750, 'count' => 3],
            ['dimension' => 'Wein', 'dimension_id' => 'p-2', 'revenue_cents' => 250, 'count' => 1],
        ]);

        $report = $this->service->getReport('revenue', null, null);

        $this->assertSame(75.0, $report->data[0]->percentOfTotal);
        $this->assertSame(25.0, $report->data[1]->percentOfTotal);
    }

    public function test_a_report_with_no_revenue_does_not_divide_by_zero(): void
    {
        $this->stubSummary();
        $this->repository->method('fetchGrouped')->willReturn([
            ['dimension' => 'Bier', 'dimension_id' => 'p-1', 'revenue_cents' => 0, 'count' => 0],
        ]);

        $report = $this->service->getReport('revenue', null, null);

        $this->assertSame(0, $report->avgTransactionCents);
        $this->assertEqualsWithDelta(0.0, $report->data[0]->percentOfTotal, 0.0001);
    }

    /**
     * A group the repository could not name reaches the client unnamed, with
     * the id it keys on. The service must not substitute a word of its own:
     * naming the row is the panel's job, in the reader's language.
     */
    public function test_a_nameless_group_keeps_its_id_and_gains_no_label(): void
    {
        $this->stubSummary(['total_revenue_cents' => 500, 'transaction_count' => 1]);
        $this->repository->method('fetchGrouped')->willReturn([
            ['dimension' => null, 'dimension_id' => 'gone-product', 'revenue_cents' => 500, 'count' => 1],
        ]);

        $row = $this->service->getReport('revenue', null, null, 'product')->data[0];

        $this->assertNull($row->dimension);
        $this->assertSame('gone-product', $row->dimensionId);
        $this->assertNull($row->toArray()['dimension']);
        $this->assertSame('gone-product', $row->toArray()['dimension_id']);
    }

    public function test_the_average_transaction_is_the_total_over_the_count(): void
    {
        $this->stubSummary(['total_revenue_cents' => 1000, 'transaction_count' => 3]);
        $this->repository->method('fetchGrouped')->willReturn([]);

        $this->assertSame(333, $this->service->getReport('revenue', null, null)->avgTransactionCents);
    }

    // ── Terminal sessions ───────────────────────────────────────────────────

    public function test_no_transactions_means_no_sessions(): void
    {
        $this->assertSame([], ReportsService::groupIntoSessions([]));
    }

    public function test_back_to_back_sales_are_one_session(): void
    {
        $sessions = ReportsService::groupIntoSessions([
            ['amount_cents' => 250, 'occurred_at' => '2026-02-03 19:00:00'],
            ['amount_cents' => 350, 'occurred_at' => '2026-02-03 19:20:00'],
            ['amount_cents' => 400, 'occurred_at' => '2026-02-03 19:45:00'],
        ]);

        $this->assertCount(1, $sessions);
        $this->assertSame(3, $sessions[0]['transaction_count']);
        $this->assertSame(1000, $sessions[0]['revenue_cents']);
        // Stored UTC, printed on the club's clock: Berlin is +01:00 in
        // February, so a till that opened at 19:00Z was open at 20:00 to
        // everyone who was standing at it (#365).
        $this->assertSame('20:00:00', $sessions[0]['start_time']);
        $this->assertSame('20:45:00', $sessions[0]['end_time']);
        $this->assertSame('2026-02-03', $sessions[0]['date']);
    }

    public function test_a_gap_of_more_than_half_an_hour_starts_a_new_session(): void
    {
        $sessions = ReportsService::groupIntoSessions([
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 19:00:00'],
            ['amount_cents' => 200, 'occurred_at' => '2026-02-03 19:31:00'],
        ]);

        $this->assertCount(2, $sessions);
        $this->assertSame(100, $sessions[0]['revenue_cents']);
        $this->assertSame(200, $sessions[1]['revenue_cents']);
    }

    public function test_a_gap_of_exactly_half_an_hour_keeps_the_session_open(): void
    {
        $sessions = ReportsService::groupIntoSessions([
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 19:00:00'],
            ['amount_cents' => 200, 'occurred_at' => '2026-02-03 19:30:00'],
        ]);

        $this->assertCount(1, $sessions);
    }

    public function test_the_gap_is_measured_from_the_last_sale_not_from_the_session_start(): void
    {
        // Five sales twenty minutes apart span more than half an hour end to end,
        // but never leave the till idle for half an hour.
        $sessions = ReportsService::groupIntoSessions([
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 19:00:00'],
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 19:20:00'],
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 19:40:00'],
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 20:00:00'],
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 20:20:00'],
        ]);

        $this->assertCount(1, $sessions);
        $this->assertSame('21:20:00', $sessions[0]['end_time']);
    }

    public function test_a_session_does_not_leak_its_bookkeeping_into_the_response(): void
    {
        $sessions = ReportsService::groupIntoSessions([
            ['amount_cents' => 100, 'occurred_at' => '2026-02-03 19:00:00'],
        ]);

        $this->assertSame(
            ['date', 'start_time', 'end_time', 'transaction_count', 'revenue_cents'],
            array_keys($sessions[0]),
        );
    }

    // ── Terminal activity assembly ──────────────────────────────────────────

    public function test_the_hourly_distribution_names_every_hour_including_the_quiet_ones(): void
    {
        $this->repository->method('hourlyDistribution')->willReturn([19 => 7]);

        $activity = $this->service->getTerminalActivity('2026-02-01', '2026-02-28');

        $this->assertCount(24, $activity['hourly_distribution']);
        $this->assertSame(['hour' => 0, 'transaction_count' => 0], $activity['hourly_distribution'][0]);
        $this->assertSame(['hour' => 19, 'transaction_count' => 7], $activity['hourly_distribution'][19]);
    }

    public function test_the_terminal_filter_reaches_the_repository(): void
    {
        $this->repository->expects($this->once())
            ->method('transactionsForActivity')
            ->with($this->callback(
                static fn(ReportFilters $filters): bool => $filters->terminalId === 'term-9'
                    && $filters->dateFrom === '2026-02-01'
                    && $filters->dateTo === '2026-02-28'
            ))
            ->willReturn([]);

        $this->service->getTerminalActivity('2026-02-01', '2026-02-28', 'term-9');
    }
}
