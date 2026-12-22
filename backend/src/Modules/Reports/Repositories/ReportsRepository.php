<?php

declare(strict_types=1);

namespace App\Modules\Reports\Repositories;

use App\Shared\Format\VolumeFormatter;
use App\Modules\Reports\Domain\ReportFilters;
use App\Shared\Time\ClubLocalSql;
use App\Shared\Time\ClubTimeZone;
use App\Shared\Utils\DateFormatter;
use PDO;

/**
 * The SQL behind the reporting endpoints (Pattern 005).
 *
 * ReportsService used to hold a PDO and build these statements inline, which
 * made every report untestable without a database. The grouping dialect —
 * which expression names a "category", how a week is spelled — is SQL, so it
 * lives here; *which* groupings are offered at all is the service's call.
 */
class ReportsRepository
{
    /**
     * group_by value → the SQL that names a group, identifies it, groups on it
     * and reaches the tables it needs.
     *
     * Two rules hold across every entry:
     *
     * - **`group` keys on a column of `transactions` wherever the transaction
     *   carries one**, never on the join's output. ADR-0033 §1 deliberately
     *   accepts a sale whose `product_id` resolves to nothing — the drink was
     *   poured against a cached catalogue, and refusing the row would lose the
     *   record of a sale that happened. Grouping on `p.id` collapsed every such
     *   sale, whatever product it named, into one NULL group: a fabricated row
     *   that summed unrelated products and sorted straight to the top of the
     *   chart. `t.product_id` keeps them apart.
     * - **`dimension` is NULL when no name can be resolved**, rather than a
     *   literal. It used to be the English word 'Unknown', which a German admin
     *   read untranslated between their own product names. Naming the row is
     *   the frontend's business — the API is language-agnostic — so what the
     *   API owes here is the fact that there is no name, plus the `id` that
     *   had none, which is what tells two dead products apart on screen.
     *
     * `volume` is the product's size, selected beside the dimension so the PHP
     * mapper can append it through the one shared formatter (ADR-0056). Every
     * other grouping answers `NULL`: a category, a member and a calendar month
     * have no size, and an exhaustive key is what keeps a grouping added later
     * from silently inheriting `p.volume_ml`.
     *
     * @var array<string, array{dimension: string, id: string, group: string, joins: string, volume: string}>
     */
    private const GROUP_BY_SQL = [
        'category' => [
            'dimension' => "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(c.names, '$.de')), JSON_UNQUOTE(JSON_EXTRACT(c.names, '$.en')))",
            'id' => 'p.category_id',
            'group' => 'p.category_id',
            'joins' => 'LEFT JOIN categories c ON p.category_id = c.id',
            'volume' => 'NULL',
        ],
        'product' => [
            'dimension' => "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p.names, '$.de')), JSON_UNQUOTE(JSON_EXTRACT(p.names, '$.en')))",
            'id' => 't.product_id',
            'group' => 't.product_id',
            'joins' => '',
            'volume' => 'p.volume_ml',
        ],
        'member' => [
            'dimension' => "CONCAT(m.first_name, ' ', m.last_name)",
            'id' => 't.member_id',
            'group' => 't.member_id',
            'joins' => 'LEFT JOIN members m ON t.member_id = m.id',
            'volume' => 'NULL',
        ],
        'day' => ['dimension' => 'DATE({local})', 'id' => 'NULL', 'group' => 'DATE({local})', 'joins' => '', 'volume' => 'NULL'],
        'week' => [
            'dimension' => "CONCAT(YEAR({local}), '-W', LPAD(WEEK({local}, 1), 2, '0'))",
            'id' => 'NULL',
            'group' => 'YEAR({local}), WEEK({local}, 1)',
            'joins' => '',
            'volume' => 'NULL',
        ],
        'month' => [
            'dimension' => "DATE_FORMAT({local}, '%Y-%m')",
            'id' => 'NULL',
            'group' => "DATE_FORMAT({local}, '%Y-%m')",
            'joins' => '',
            'volume' => 'NULL',
        ],
        'year' => ['dimension' => 'YEAR({local})', 'id' => 'NULL', 'group' => 'YEAR({local})', 'joins' => '', 'volume' => 'NULL'],
    ];

    /** Sort keys the grouped query accepts, mapped to their ORDER BY clause. */
    private const ORDER_BY_SQL = [
        'revenue' => 'revenue_cents DESC',
        'count' => 'count DESC',
    ];

    public function __construct(private PDO $db) {}

    /**
     * Totals across the whole filtered set, before grouping.
     *
     * @return array{total_revenue_cents: int, transaction_count: int, unique_member_count: int}
     */
    public function summary(ReportFilters $filters): array
    {
        [$where, $params] = $this->purchaseConditions($filters);

        $stmt = $this->db->prepare(
            "SELECT COALESCE(SUM(t.amount_cents), 0) as total_revenue_cents,
                    COUNT(DISTINCT t.id) as transaction_count,
                    COUNT(DISTINCT t.member_id) as unique_member_count
             FROM transactions t
             LEFT JOIN products p ON t.product_id = p.id
             WHERE {$where}"
        );
        $stmt->execute($params);
        $row = $stmt->fetch() ?: [];

        return [
            'total_revenue_cents' => (int) ($row['total_revenue_cents'] ?? 0),
            'transaction_count' => (int) ($row['transaction_count'] ?? 0),
            'unique_member_count' => (int) ($row['unique_member_count'] ?? 0),
        ];
    }

    /**
     * How many groups the filtered set falls into — the pagination total.
     */
    public function countGroups(ReportFilters $filters, string $groupBy): int
    {
        [$where, $params] = $this->purchaseConditions($filters);
        $grouping = $this->groupBySql($groupBy, $filters);

        $stmt = $this->db->prepare(
            "SELECT COUNT(*) FROM (
                SELECT 1
                FROM transactions t
                LEFT JOIN products p ON t.product_id = p.id
                {$grouping['joins']}
                WHERE {$where}
                GROUP BY {$grouping['group']}
            ) as grouped"
        );
        $stmt->execute($params);

        return (int) $stmt->fetchColumn();
    }

    /**
     * One page of grouped rows.
     *
     * @param 'revenue'|'count' $orderBy
     * @return list<array{dimension: ?string, dimension_id: ?string, revenue_cents: int, count: int}>
     */
    public function fetchGrouped(
        ReportFilters $filters,
        string $groupBy,
        string $orderBy,
        int $limit,
        int $offset,
    ): array {
        [$where, $params] = $this->purchaseConditions($filters);
        $grouping = $this->groupBySql($groupBy, $filters);
        $orderByClause = self::ORDER_BY_SQL[$orderBy] ?? self::ORDER_BY_SQL['revenue'];
        $bounds = $this->limitOffset($limit, $offset);

        $stmt = $this->db->prepare(
            "SELECT {$grouping['dimension']} as dimension,
                    {$grouping['id']} as dimension_id,
                    {$grouping['volume']} as dimension_volume_ml,
                    SUM(t.amount_cents) as revenue_cents,
                    COUNT(DISTINCT t.id) as count
             FROM transactions t
             LEFT JOIN products p ON t.product_id = p.id
             {$grouping['joins']}
             WHERE {$where}
             GROUP BY {$grouping['group']}
             ORDER BY {$orderByClause}
             {$bounds}"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            // Deliberately not cast to string: a null dimension is the report
            // saying "this group has no name", and '' would read as one.
            // Name then size (ADR-0056). Without it a report grouped by product
            // shows `Bier` twice for a club that sells two sizes of it, with
            // nothing on the row to say which line is which.
            'dimension' => $row['dimension'] === null
                ? null
                : VolumeFormatter::withName(
                    (string) $row['dimension'],
                    isset($row['dimension_volume_ml']) ? (int) $row['dimension_volume_ml'] : null,
                    'de',
                ),
            'dimension_id' => $row['dimension_id'] === null ? null : (string) $row['dimension_id'],
            'revenue_cents' => (int) $row['revenue_cents'],
            'count' => (int) $row['count'],
        ], $stmt->fetchAll());
    }

    // ── The overview (UC-A50) ───────────────────────────────────────────────

    /** Timeline bucket → the SQL naming the first day of the bucket a sale fell in. */
    private const BUCKET_START_SQL = [
        'day' => 'DATE({local})',
        // WEEKDAY() is 0 for Monday, so this is the Monday of the sale's week.
        'week' => 'DATE({local} - INTERVAL WEEKDAY({local}) DAY)',
        'month' => "DATE_FORMAT({local}, '%Y-%m-01')",
    ];

    /**
     * The headline figures of a period: what was sold, how often, to how many
     * members, on how many days.
     *
     * `active_day_count` is the days the bar actually sold something, counted
     * on the club's calendar — the denominator that makes "per evening" mean
     * something for a bar that opens twice a week.
     *
     * @return array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int}
     */
    public function periodTotals(ReportFilters $filters): array
    {
        [$where, $params] = $this->purchaseDateConditions($filters);
        $local = $this->localInstant($filters);

        $stmt = $this->db->prepare(
            "SELECT COALESCE(SUM(t.amount_cents), 0) as revenue_cents,
                    COUNT(*) as transaction_count,
                    COUNT(DISTINCT t.member_id) as unique_member_count,
                    COUNT(DISTINCT DATE({$local})) as active_day_count
             FROM transactions t
             WHERE {$where}"
        );
        $stmt->execute($params);
        $row = $stmt->fetch() ?: [];

        return [
            'revenue_cents' => (int) ($row['revenue_cents'] ?? 0),
            'transaction_count' => (int) ($row['transaction_count'] ?? 0),
            'unique_member_count' => (int) ($row['unique_member_count'] ?? 0),
            'active_day_count' => (int) ($row['active_day_count'] ?? 0),
        ];
    }

    /**
     * Sales per timeline bucket, for the buckets that saw any.
     *
     * Keyed by the first day of the bucket — the day itself, the Monday of the
     * week, the first of the month — on the club's calendar. Empty buckets are
     * absent: filling them in is the service's job, which knows the period.
     *
     * @param 'day'|'week'|'month' $bucket
     * @return array<string, array{revenue_cents: int, transaction_count: int, unique_member_count: int, active_day_count: int}>
     */
    public function timeline(ReportFilters $filters, string $bucket): array
    {
        $expression = self::BUCKET_START_SQL[$bucket]
            ?? throw new \InvalidArgumentException("Invalid timeline bucket: {$bucket}");
        $local = $this->localInstant($filters);
        $start = str_replace('{local}', $local, $expression);
        [$where, $params] = $this->purchaseDateConditions($filters);

        $stmt = $this->db->prepare(
            "SELECT {$start} as bucket_start,
                    SUM(t.amount_cents) as revenue_cents,
                    COUNT(*) as transaction_count,
                    COUNT(DISTINCT t.member_id) as unique_member_count,
                    COUNT(DISTINCT DATE({$local})) as active_day_count
             FROM transactions t
             WHERE {$where}
             GROUP BY {$start}
             ORDER BY bucket_start"
        );
        $stmt->execute($params);

        $points = [];
        foreach ($stmt->fetchAll() as $row) {
            $points[(string) $row['bucket_start']] = [
                'revenue_cents' => (int) $row['revenue_cents'],
                'transaction_count' => (int) $row['transaction_count'],
                'unique_member_count' => (int) $row['unique_member_count'],
                'active_day_count' => (int) $row['active_day_count'],
            ];
        }

        return $points;
    }

    /**
     * The best-selling products of a period, most sold first.
     *
     * Ranked by how often a product was sold rather than by what it took in:
     * the list answers "what do we need to reorder", and a crate of water is
     * as heavy as a crate of beer.
     *
     * Grouped on `t.product_id` for the reason {@see GROUP_BY_SQL} gives, so a
     * sale whose product no longer resolves is its own row with `names` null.
     * The names travel as stored — every language — because picking one is the
     * reader's business, not the query's (ADR-0002).
     *
     * @return list<array{product_id: ?string, category_id: ?string, names: ?array<string, string>, volume_ml: ?int, transaction_count: int, revenue_cents: int}>
     */
    public function topProducts(ReportFilters $filters, int $limit): array
    {
        [$where, $params] = $this->purchaseDateConditions($filters);
        $bounds = $this->limitOffset($limit);

        $stmt = $this->db->prepare(
            "SELECT t.product_id,
                    p.category_id,
                    p.names,
                    p.volume_ml,
                    COUNT(*) as transaction_count,
                    SUM(t.amount_cents) as revenue_cents
             FROM transactions t
             LEFT JOIN products p ON t.product_id = p.id
             WHERE {$where}
             GROUP BY t.product_id
             ORDER BY transaction_count DESC, revenue_cents DESC, t.product_id
             {$bounds}"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            'product_id' => $row['product_id'] === null ? null : (string) $row['product_id'],
            'category_id' => $row['category_id'] === null ? null : (string) $row['category_id'],
            'names' => self::decodeNames($row['names']),
            'volume_ml' => $row['volume_ml'] === null ? null : (int) $row['volume_ml'],
            'transaction_count' => (int) $row['transaction_count'],
            'revenue_cents' => (int) $row['revenue_cents'],
        ], $stmt->fetchAll());
    }

    /**
     * How many different products the period sold — the number the top list
     * is a slice of.
     */
    public function countProductsSold(ReportFilters $filters): int
    {
        return $this->countGroups($filters, 'product');
    }

    /**
     * What each category took in over a period, largest first.
     *
     * A category is reached through the product, so every sale whose product
     * does not resolve lands in one row with `category_id` and `names` null.
     *
     * `position` is the category's place in the club's own list — active ones
     * first, oldest first — and says nothing about what it sold. A chart picks
     * the category's colour by it, so the colour stays when the ranking moves.
     *
     * @return list<array{category_id: ?string, position: ?int, names: ?array<string, string>, transaction_count: int, revenue_cents: int}>
     */
    public function categoryTotals(ReportFilters $filters): array
    {
        $positions = array_flip(
            $this->db
                ->query('SELECT id FROM categories ORDER BY is_active DESC, created_at, id')
                ->fetchAll(PDO::FETCH_COLUMN),
        );
        [$where, $params] = $this->purchaseDateConditions($filters);

        $stmt = $this->db->prepare(
            "SELECT p.category_id,
                    c.names,
                    COUNT(*) as transaction_count,
                    SUM(t.amount_cents) as revenue_cents
             FROM transactions t
             LEFT JOIN products p ON t.product_id = p.id
             LEFT JOIN categories c ON p.category_id = c.id
             WHERE {$where}
             GROUP BY p.category_id
             ORDER BY revenue_cents DESC, transaction_count DESC, p.category_id"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            'category_id' => $row['category_id'] === null ? null : (string) $row['category_id'],
            'position' => $positions[$row['category_id'] ?? ''] ?? null,
            'names' => self::decodeNames($row['names']),
            'transaction_count' => (int) $row['transaction_count'],
            'revenue_cents' => (int) $row['revenue_cents'],
        ], $stmt->fetchAll());
    }

    /**
     * Sales per weekday and hour of day, for the slots that saw any.
     *
     * Both read on the club's clock, for the reason {@see hourlyDistribution()}
     * gives: a busy-hours grid is believable whichever way it is shifted.
     * `weekday` is ISO — 1 for Monday through 7 for Sunday.
     *
     * @return list<array{weekday: int, hour: int, transaction_count: int}>
     */
    public function weekdayHourDistribution(ReportFilters $filters): array
    {
        [$where, $params] = $this->purchaseDateConditions($filters);
        $local = $this->localInstant($filters);

        $stmt = $this->db->prepare(
            "SELECT WEEKDAY({$local}) + 1 as weekday,
                    HOUR({$local}) as hour,
                    COUNT(*) as transaction_count
             FROM transactions t
             WHERE {$where}
             GROUP BY WEEKDAY({$local}), HOUR({$local})
             ORDER BY weekday, hour"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            'weekday' => (int) $row['weekday'],
            'hour' => (int) $row['hour'],
            'transaction_count' => (int) $row['transaction_count'],
        ], $stmt->fetchAll());
    }

    /**
     * What each club-calendar day took in, for the days that sold anything.
     *
     * @return list<array{date: string, transaction_count: int, revenue_cents: int}>
     */
    public function dayTotals(ReportFilters $filters): array
    {
        $days = [];
        foreach ($this->timeline($filters, 'day') as $date => $day) {
            $days[] = [
                'date' => (string) $date,
                'transaction_count' => $day['transaction_count'],
                'revenue_cents' => $day['revenue_cents'],
            ];
        }

        return $days;
    }

    /**
     * The period's single purchases, newest first, at most `$limit` of them.
     *
     * What was bought, when and for how much — and deliberately nothing that
     * leads to who bought it. Not the member, and not the transaction's id
     * either: that is the key the journal resolves to a name (ADR-0029).
     *
     * Date and time are the club's wall clock, as two plain strings: there is
     * no instant left for a client to shift into its own zone.
     *
     * @return list<array{date: string, time: string, names: ?array<string, string>, volume_ml: ?int, category_id: ?string, amount_cents: int}>
     */
    public function latestBookings(ReportFilters $filters, int $limit): array
    {
        [$where, $params] = $this->purchaseDateConditions($filters);
        $local = $this->localInstant($filters);
        $bounds = $this->limitOffset($limit);

        $stmt = $this->db->prepare(
            "SELECT DATE_FORMAT({$local}, '%Y-%m-%d') as local_date,
                    DATE_FORMAT({$local}, '%H:%i') as local_time,
                    p.names,
                    p.volume_ml,
                    p.category_id,
                    t.amount_cents
             FROM transactions t
             LEFT JOIN products p ON t.product_id = p.id
             WHERE {$where}
             ORDER BY t.occurred_at DESC, t.id
             {$bounds}"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            'date' => (string) $row['local_date'],
            'time' => (string) $row['local_time'],
            'names' => self::decodeNames($row['names']),
            'volume_ml' => $row['volume_ml'] === null ? null : (int) $row['volume_ml'],
            'category_id' => $row['category_id'] === null ? null : (string) $row['category_id'],
            'amount_cents' => (int) $row['amount_cents'],
        ], $stmt->fetchAll());
    }

    /**
     * How many members bought in one period and had not in the one before.
     */
    public function countNewBuyers(ReportFilters $filters, ReportFilters $before): int
    {
        [$where, $params] = $this->purchaseDateConditions($filters);
        [$whereBefore, $paramsBefore] = $this->purchaseDateConditions($before);

        $stmt = $this->db->prepare(
            "SELECT COUNT(DISTINCT t.member_id)
             FROM transactions t
             WHERE {$where}
               AND t.member_id NOT IN (SELECT t.member_id FROM transactions t WHERE {$whereBefore})"
        );
        $stmt->execute([...$params, ...$paramsBefore]);

        return (int) $stmt->fetchColumn();
    }

    /**
     * The club-calendar day of the earliest transaction of any kind, or null
     * when there is none.
     *
     * It is where the records begin, so it is what a comparison has to ask
     * before it trusts a zero: a period before it was not a quiet one, it is
     * one nobody recorded (UC-A50). Every type counts, because a deposit or a
     * payout shows the till was in use just as well as a sale does.
     */
    public function firstRecordDay(): ?string
    {
        $first = $this->db->query('SELECT MIN(t.occurred_at) FROM transactions t')->fetchColumn();
        $instant = is_string($first) ? ClubTimeZone::moment($first) : null;

        return $instant !== null ? ClubTimeZone::dayOf($instant) : null;
    }

    /**
     * A stored `names` JSON as language → name, or null when there is none.
     *
     * @return ?array<string, string>
     */
    private static function decodeNames(mixed $json): ?array
    {
        if (!is_string($json) || $json === '') {
            return null;
        }

        $names = json_decode($json, true);
        if (!is_array($names)) {
            return null;
        }

        $names = array_filter($names, static fn(mixed $name): bool => is_string($name) && $name !== '');

        return $names === [] ? null : $names;
    }

    /**
     * Every transaction in the window, oldest first, for session grouping.
     *
     * occurred_at (not received_at) drives the ordering: back-to-back sales at
     * the till, not sync arrival order, define a "session".
     *
     * @return list<array{amount_cents: int, occurred_at: string}>
     */
    public function transactionsForActivity(ReportFilters $filters): array
    {
        [$where, $params] = $this->activityConditions($filters);

        $stmt = $this->db->prepare(
            "SELECT t.amount_cents, t.occurred_at
             FROM transactions t
             WHERE {$where}
             ORDER BY t.occurred_at ASC"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            'amount_cents' => (int) $row['amount_cents'],
            // Labelled like every other instant the API emits, so a consumer
            // that parses it cannot read it as its own local time (#365).
            'occurred_at' => DateFormatter::toUtcIso((string) $row['occurred_at']) ?? (string) $row['occurred_at'],
        ], $stmt->fetchAll());
    }

    /**
     * Transactions per hour of day, for the hours that saw any.
     *
     * @return array<int, int> hour (0-23) → transaction count
     */
    public function hourlyDistribution(ReportFilters $filters): array
    {
        [$where, $params] = $this->activityConditions($filters);

        // The hour the club was in, not the hour UTC was in. This is the one
        // figure with no second surface to disagree with it: an hour-of-day
        // histogram is smooth and believable whichever way it is shifted, so a
        // reader has nothing to check it against (#365).
        $local = $this->localInstant($filters);

        $stmt = $this->db->prepare(
            "SELECT HOUR({$local}) as hour, COUNT(*) as transaction_count
             FROM transactions t
             WHERE {$where}
             GROUP BY HOUR({$local})
             ORDER BY hour"
        );
        $stmt->execute($params);

        $byHour = [];
        foreach ($stmt->fetchAll() as $row) {
            $byHour[(int) $row['hour']] = (int) $row['transaction_count'];
        }

        return $byHour;
    }

    /**
     * Per-terminal totals for the window, busiest first.
     *
     * last_sync_at is deliberately not selected here: terminals sync on a fixed
     * background timer regardless of whether anyone is using them, so it
     * reflects heartbeat rather than business activity. It stays available on
     * the terminal settings page instead.
     *
     * @return list<array{id: string, name: string, transaction_count: int}>
     */
    public function terminalSummary(ReportFilters $filters): array
    {
        [$where, $params] = $this->activityConditions($filters);

        $stmt = $this->db->prepare(
            "SELECT te.id, te.name, COUNT(t.id) as transaction_count
             FROM transactions t
             JOIN terminals te ON t.created_by_terminal_id = te.id
             WHERE {$where}
             GROUP BY te.id
             ORDER BY transaction_count DESC"
        );
        $stmt->execute($params);

        return array_map(static fn(array $row): array => [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'transaction_count' => (int) $row['transaction_count'],
        ], $stmt->fetchAll());
    }

    /**
     * The grouping dialect for `$groupBy`, with `{local}` resolved.
     *
     * The calendar dimensions — day, week, month, year — name a period the
     * *club* had, so they group on `occurred_at` read in the club's zone rather
     * than in the UTC it is stored in (#365). Without it a Saturday evening's
     * takings appear partly under Sunday, and the bar is still plausible enough
     * that nobody notices. {@see ClubLocalSql} explains why this is an offset
     * expression and not `CONVERT_TZ`.
     *
     * @return array{dimension: string, id: string, group: string, joins: string, volume: string}
     */
    private function groupBySql(string $groupBy, ReportFilters $filters): array
    {
        $grouping = self::GROUP_BY_SQL[$groupBy]
            ?? throw new \InvalidArgumentException("Invalid group_by: {$groupBy}");

        $local = $this->localInstant($filters);

        return [
            'dimension' => str_replace('{local}', $local, $grouping['dimension']),
            'id' => str_replace('{local}', $local, $grouping['id']),
            'group' => str_replace('{local}', $local, $grouping['group']),
            'joins' => $grouping['joins'],
            'volume' => $grouping['volume'],
        ];
    }

    /**
     * `t.occurred_at` evaluated in the club's zone, across this query's range.
     *
     * The bounds only decide which daylight-saving transitions the expression
     * has to carry, so an unbounded filter widens rather than breaks it.
     */
    private function localInstant(ReportFilters $filters): string
    {
        return ClubLocalSql::localInstant(
            't.occurred_at',
            $filters->dateFrom !== null ? ClubTimeZone::startsAtUtc($filters->dateFrom) : null,
            $filters->dateTo !== null ? ClubTimeZone::endsBeforeUtc($filters->dateTo) : null,
        );
    }

    /**
     * Conditions shared by the revenue/consumption reports: purchases only.
     *
     * @return array{string, list<string>}
     */
    private function purchaseConditions(ReportFilters $filters): array
    {
        [$where, $params] = $this->purchaseDateConditions($filters);
        $conditions = [$where];

        if ($filters->categoryIds !== []) {
            $conditions[] = 'p.category_id IN (' . $this->placeholders($filters->categoryIds) . ')';
            $params = array_merge($params, $filters->categoryIds);
        }
        if ($filters->productIds !== []) {
            $conditions[] = 't.product_id IN (' . $this->placeholders($filters->productIds) . ')';
            $params = array_merge($params, $filters->productIds);
        }

        return [implode(' AND ', $conditions), $params];
    }

    /**
     * Purchases inside the date range — the part every purchase report shares,
     * and all a query that cannot reach the products table can use.
     *
     * @return array{string, list<string>}
     */
    private function purchaseDateConditions(ReportFilters $filters): array
    {
        $conditions = ["t.transaction_type = 'purchase'"];
        $params = [];

        $this->appendDateRange($filters, $conditions, $params);

        return [implode(' AND ', $conditions), $params];
    }

    /**
     * Conditions for the terminal-activity report: every transaction type, one
     * terminal optionally.
     *
     * @return array{string, list<string>}
     */
    private function activityConditions(ReportFilters $filters): array
    {
        $conditions = ['1=1'];
        $params = [];

        $this->appendDateRange($filters, $conditions, $params);

        if ($filters->terminalId !== null) {
            $conditions[] = 't.created_by_terminal_id = ?';
            $params[] = $filters->terminalId;
        }

        return [implode(' AND ', $conditions), $params];
    }

    /**
     * @param list<string> $conditions
     * @param list<string> $params
     */
    private function appendDateRange(ReportFilters $filters, array &$conditions, array &$params): void
    {
        // A filter names club calendar days, and the column holds UTC: the
        // window is the half-open range of UTC instants those days cover.
        // Comparing the raw day against the column instead put both ends of
        // every range two hours late in Berlin summer.
        if ($filters->dateFrom) {
            $conditions[] = 't.occurred_at >= ?';
            $params[] = ClubTimeZone::startsAtUtc($filters->dateFrom) ?? $filters->dateFrom;
        }
        if ($filters->dateTo) {
            $conditions[] = 't.occurred_at < ?';
            $params[] = ClubTimeZone::endsBeforeUtc($filters->dateTo)
                ?? (new \DateTimeImmutable($filters->dateTo . ' +1 day'))->format('Y-m-d H:i:s');
        }
    }

    /**
     * @param list<string> $values
     */
    private function placeholders(array $values): string
    {
        return implode(',', array_fill(0, count($values), '?'));
    }

    /**
     * LIMIT/OFFSET are interpolated rather than bound: the filter values already
     * occupy positional `?` placeholders and PDO refuses to mix those with named
     * ones in a single statement. Casting to int here is what makes that safe —
     * nothing but a number can reach the SQL, whatever the caller passed.
     */
    private function limitOffset(int $limit, ?int $offset = null): string
    {
        $limit = max(0, $limit);
        $clause = "LIMIT {$limit}";

        return $offset === null ? $clause : $clause . ' OFFSET ' . max(0, $offset);
    }
}
