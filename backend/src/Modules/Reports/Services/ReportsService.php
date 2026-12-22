<?php

declare(strict_types=1);

namespace App\Modules\Reports\Services;

use App\Modules\Members\Repositories\MembersRepository;
use App\Modules\Reports\DTOs\ReportDto;
use App\Modules\Reports\DTOs\ReportOverviewDto;
use App\Modules\Reports\DTOs\ReportRowDto;
use App\Modules\Reports\Domain\ReportFilters;
use App\Modules\Reports\Domain\ReportPeriod;
use App\Modules\Reports\Repositories\ReportsRepository;
use App\Shared\Time\ClubTimeZone;

class ReportsService
{
    private const VALID_REPORT_TYPES = ['revenue', 'consumption', 'transactions'];
    private const VALID_GROUP_BY = ['category', 'product', 'member', 'day', 'week', 'month', 'year'];
    private const DEFAULT_PER_PAGE = 25;
    private const MAX_PER_PAGE = 100;

    /** How many products the overview names; the total beside them says when there are more. */
    private const TOP_PRODUCTS = 20;

    /** How many single bookings the overview carries, newest first. */
    private const MAX_BOOKINGS = 1000;

    /** A gap of this long between transactions starts a new terminal session. */
    private const SESSION_GAP_SECONDS = 30 * 60;

    public function __construct(
        private ReportsRepository $repository,
        private MembersRepository $membersRepository,
    ) {}

    public function getReport(
        string $reportType,
        ?string $dateFrom,
        ?string $dateTo,
        string $groupBy = 'month',
        ?string $categoryIds = null,
        ?string $productIds = null,
        int $page = 1,
        int $perPage = self::DEFAULT_PER_PAGE,
    ): ReportDto {
        if (!in_array($reportType, self::VALID_REPORT_TYPES, true)) {
            throw new \InvalidArgumentException("Invalid report type: {$reportType}");
        }
        if (!in_array($groupBy, self::VALID_GROUP_BY, true)) {
            throw new \InvalidArgumentException("Invalid group_by: {$groupBy}");
        }

        $perPage = min(max($perPage, 1), self::MAX_PER_PAGE);
        $page = max($page, 1);

        $filters = ReportFilters::fromRequest($dateFrom, $dateTo, $categoryIds, $productIds);

        $summary = $this->repository->summary($filters);
        $totalRevenueCents = $summary['total_revenue_cents'];
        $transactionCount = $summary['transaction_count'];
        $avgTransactionCents = $transactionCount > 0 ? (int) round($totalRevenueCents / $transactionCount) : 0;

        $total = $this->repository->countGroups($filters, $groupBy);

        // Consumption report is sorted by count (popularity), others by revenue
        $orderBy = $reportType === 'consumption' ? 'count' : 'revenue';

        $rows = $this->repository->fetchGrouped(
            $filters,
            $groupBy,
            $orderBy,
            $perPage,
            ($page - 1) * $perPage,
        );

        $data = array_map(static fn(array $row): ReportRowDto => new ReportRowDto(
            dimension: $row['dimension'],
            dimensionId: $row['dimension_id'],
            revenueCents: $row['revenue_cents'],
            count: $row['count'],
            percentOfTotal: $totalRevenueCents > 0 ? ($row['revenue_cents'] / $totalRevenueCents) * 100 : 0,
        ), $rows);

        return new ReportDto(
            reportType: $reportType,
            filters: array_filter([
                'date_from' => $dateFrom,
                'date_to' => $dateTo,
                'group_by' => $groupBy,
                'category_ids' => $categoryIds,
                'product_ids' => $productIds,
            ]),
            totalRevenueCents: $totalRevenueCents,
            uniqueMemberCount: $summary['unique_member_count'],
            transactionCount: $transactionCount,
            avgTransactionCents: $avgTransactionCents,
            data: $data,
            page: $page,
            perPage: $perPage,
            total: $total,
        );
    }

    /**
     * The Reports page for one period (UC-A50): headline figures and timeline
     * against the period before, the products and categories sold, the busy
     * hours, every day and every booking, and how many members took part.
     *
     * The caller names a period and nothing else. How the timeline is bucketed
     * and what the figures are compared with follow from the period's length
     * ({@see ReportPeriod}) — they were a dropdown once, and a reader had to
     * pick the grouping that made the chart legible before they could read it.
     *
     * @throws \App\Shared\Exceptions\InvalidQueryParameterException on a malformed period
     */
    public function getOverview(?string $dateFrom, ?string $dateTo): ReportOverviewDto
    {
        $period = ReportPeriod::fromRequest($dateFrom, $dateTo);
        $previous = $period->previous();
        $filters = $period->filters();
        $bucket = $period->bucket();

        $recordsSince = $this->repository->firstRecordDay();

        $summary = $this->repository->periodTotals($filters);
        $previousSummary = $this->repository->periodTotals($previous->filters());
        $buyers = $summary['unique_member_count'];

        return new ReportOverviewDto(
            period: $period,
            previousPeriod: $previous,
            summary: $summary,
            previousSummary: $previousSummary,
            bucket: $bucket,
            timeline: $this->completeTimeline($period, $bucket),
            previousTimeline: $this->completeTimeline($previous, $bucket),
            topProducts: $this->repository->topProducts($filters, self::TOP_PRODUCTS),
            productCount: $this->repository->countProductsSold($filters),
            categories: $this->repository->categoryTotals($filters),
            peakHours: $this->repository->weekdayHourDistribution($filters),
            days: $this->repository->dayTotals($filters),
            bookings: $this->repository->latestBookings($filters, self::MAX_BOOKINGS),
            bookingCount: $summary['transaction_count'],
            members: [
                'active' => $buyers,
                // A member who bought in the period and has left since is one of
                // its buyers and no longer in the count of members.
                'total' => max($buyers, $this->membersRepository->countActive()),
                'previous_active' => $previousSummary['unique_member_count'],
                'new' => $this->repository->countNewBuyers($filters, $previous->filters()),
            ],
            comparison: [
                // Only a period the records cover from its first day can be
                // compared with: before they begin, a zero is not a quiet
                // stretch but one nobody recorded, and every delta against it
                // would be a gain the club never made.
                'available' => $recordsSince !== null && $recordsSince <= $previous->dateFrom,
                'records_since' => $recordsSince,
            ],
        );
    }

    /**
     * A period's timeline with every bucket it touches, sold in or not.
     *
     * @param 'day'|'week'|'month' $bucket
     * @return list<array{start: string, revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int}>
     */
    private function completeTimeline(ReportPeriod $period, string $bucket): array
    {
        $sold = $this->repository->timeline($period->filters(), $bucket);

        return array_map(static fn(string $start): array => [
            'start' => $start,
            'revenue_cents' => $sold[$start]['revenue_cents'] ?? 0,
            'transaction_count' => $sold[$start]['transaction_count'] ?? 0,
            'unique_member_count' => $sold[$start]['unique_member_count'] ?? 0,
            'active_day_count' => $sold[$start]['active_day_count'] ?? 0,
        ], $period->bucketStarts($bucket));
    }

    /**
     * Get terminal activity report (UC-A52).
     *
     * @return array{sessions: list<array<string, mixed>>, hourly_distribution: list<array{hour: int, transaction_count: int}>, terminals: list<array<string, mixed>>}
     */
    public function getTerminalActivity(
        string $dateFrom,
        string $dateTo,
        ?string $terminalId = null,
    ): array {
        $filters = ReportFilters::fromRequest($dateFrom, $dateTo, terminalId: $terminalId);

        $byHour = $this->repository->hourlyDistribution($filters);
        $hourlyDist = [];
        for ($hour = 0; $hour < 24; $hour++) {
            $hourlyDist[] = ['hour' => $hour, 'transaction_count' => $byHour[$hour] ?? 0];
        }

        return [
            'sessions' => self::groupIntoSessions($this->repository->transactionsForActivity($filters)),
            'hourly_distribution' => $hourlyDist,
            'terminals' => $this->repository->terminalSummary($filters),
        ];
    }

    /**
     * Split a time-ordered run of transactions into till sessions: a gap of
     * SESSION_GAP_SECONDS or more between two sales ends one and starts the next.
     *
     * @param list<array{amount_cents: int, occurred_at: string}> $transactions
     * @return list<array{date: string, start_time: string, end_time: string, transaction_count: int, revenue_cents: int}>
     */
    /** A unix instant on the club's clock, for printing a wall-clock time. */
    private static function clubClock(int $timestamp): \DateTimeImmutable
    {
        return (new \DateTimeImmutable('@' . $timestamp))->setTimezone(ClubTimeZone::zone());
    }

    public static function groupIntoSessions(array $transactions): array
    {
        $sessions = [];
        $current = null;
        $lastTime = 0;

        foreach ($transactions as $transaction) {
            $time = strtotime($transaction['occurred_at']);
            // A session is read as "the till was open from 20:00 to 23:30", so
            // these are wall-clock strings and not instants — nothing
            // downstream can convert them, and there is no "Z" to say they
            // would need it. With the runtime pinned to UTC (#365) `date()`
            // printed the UTC clock, so every session on the terminal-activity
            // report opened and closed two hours early in Berlin summer.
            $local = self::clubClock($time);

            if ($current === null || ($time - $lastTime) > self::SESSION_GAP_SECONDS) {
                if ($current !== null) {
                    $sessions[] = $current;
                }
                $current = [
                    'date' => $local->format('Y-m-d'),
                    'start_time' => $local->format('H:i:s'),
                    'end_time' => $local->format('H:i:s'),
                    'transaction_count' => 0,
                    'revenue_cents' => 0,
                ];
            }

            $lastTime = $time;
            $current['end_time'] = $local->format('H:i:s');
            $current['transaction_count']++;
            $current['revenue_cents'] += $transaction['amount_cents'];
        }

        if ($current !== null) {
            $sessions[] = $current;
        }

        return $sessions;
    }
}
