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
 * Nothing here names a member. The overview is open to every office
 * (ADR-0044), and it stays that way by construction rather than by a check:
 * members appear once, as a count.
 */
final readonly class ReportOverviewDto
{
    /**
     * @param array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int} $summary
     * @param array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int} $previousSummary
     * @param 'day'|'week'|'month' $bucket
     * @param list<array{start: string, revenue_cents: int, transaction_count: int}> $timeline
     * @param list<array{product_id: ?string, names: ?array<string, string>, volume_ml: ?int, transaction_count: int, revenue_cents: int}> $topProducts
     * @param list<array{category_id: ?string, names: ?array<string, string>, transaction_count: int, revenue_cents: int}> $categories
     * @param list<array{weekday: int, hour: int, transaction_count: int}> $peakHours
     */
    public function __construct(
        public ReportPeriod $period,
        public ReportPeriod $previousPeriod,
        public array $summary,
        public array $previousSummary,
        public string $bucket,
        public array $timeline,
        public array $topProducts,
        public int $productCount,
        public array $categories,
        public array $peakHours,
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
            'products' => [
                'total' => $this->productCount,
                'top' => $this->topProducts,
            ],
            'categories' => $this->categories,
            'peak_hours' => $this->peakHours,
        ];
    }
}
