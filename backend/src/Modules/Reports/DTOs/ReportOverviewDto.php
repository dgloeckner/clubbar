<?php

declare(strict_types=1);

namespace App\Modules\Reports\DTOs;

use App\Modules\Reports\Domain\ReportPeriod;

/**
 * Everything the Reports page shows for one period, in one answer (UC-A50).
 *
 * One response rather than a request per chart, so every figure on the page
 * describes the same instant of the same period: a sale arriving between two
 * requests cannot make the headline disagree with the chart under it.
 *
 * Nothing here names a member or points at one (ADR-0029), and that holds by
 * construction rather than by a check: members appear as counts, and a single
 * booking is a date, a time, a product and an amount.
 */
final readonly class ReportOverviewDto
{
    /**
     * @param array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int} $summary
     * @param array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int} $previousSummary
     * @param 'day'|'week'|'month' $bucket
     * @param list<array{start: string, revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int}> $timeline
     * @param list<array{start: string, revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int}> $previousTimeline
     * @param list<array{product_id: ?string, category_id: ?string, names: ?array<string, string>, volume_ml: ?int, transaction_count: int, revenue_cents: int}> $topProducts
     * @param list<array{category_id: ?string, position: ?int, names: ?array<string, string>, transaction_count: int, revenue_cents: int}> $categories
     * @param list<array{weekday: int, hour: int, transaction_count: int}> $peakHours
     * @param list<array{date: string, transaction_count: int, revenue_cents: int}> $days
     * @param list<array{date: string, time: string, names: ?array<string, string>, volume_ml: ?int, category_id: ?string, amount_cents: int}> $bookings
     *        the newest purchases, capped; `$bookingCount` is how many there were
     * @param array{active: int, total: int, previous_active: int, new: int} $members
     * @param array{available: bool, records_since: ?string} $comparison
     *        whether the records cover the previous period from its first day,
     *        and the club-calendar day they begin on; every figure against the
     *        period before is meaningless where they do not
     */
    public function __construct(
        public ReportPeriod $period,
        public ReportPeriod $previousPeriod,
        public array $summary,
        public array $previousSummary,
        public string $bucket,
        public array $timeline,
        public array $previousTimeline,
        public array $topProducts,
        public int $productCount,
        public array $categories,
        public array $peakHours,
        public array $days,
        public array $bookings,
        public int $bookingCount,
        public array $members,
        public array $comparison,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function toArray(): array
    {
        return [
            'period' => $this->period->toArray(),
            'previous_period' => $this->previousPeriod->toArray(),
            'summary' => $this->summary,
            'previous_summary' => $this->previousSummary,
            'timeline' => [
                'bucket' => $this->bucket,
                'points' => $this->timeline,
            ],
            'previous_timeline' => [
                'bucket' => $this->bucket,
                'points' => $this->previousTimeline,
            ],
            'products' => [
                'total' => $this->productCount,
                'top' => $this->topProducts,
            ],
            'categories' => $this->categories,
            'peak_hours' => $this->peakHours,
            'days' => $this->days,
            'bookings' => [
                'total' => $this->bookingCount,
                'items' => $this->bookings,
            ],
            'members' => $this->members,
            'comparison' => $this->comparison,
        ];
    }
}
