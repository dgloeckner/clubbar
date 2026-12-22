<?php

declare(strict_types=1);

namespace Tests\Feature\Modules\Reports;

use App\Modules\AdminUsers\Enums\AdminRole;
use App\Modules\Auth\Domain\SessionTimeout;
use App\Shared\Utils\Uuid;
use Tests\Feature\HttpTestCase;

/**
 * `GET /api/admin/reports/overview` through the real stack (UC-A50).
 *
 * The figures themselves are held by `ReportsRepositoryTest` and
 * `ReportsServiceTest`. What only a request can show is that the route is
 * reached at all — it is registered beside `/reports/{reportType}`, which would
 * swallow it as a report type if the order were wrong — that a malformed period
 * names the parameter to fix, and that the grant is the one the role map states.
 */
class ReportsOverviewHttpTest extends HttpTestCase
{
    private const PASSWORD_HASH = '$2y$12$Pp5DqCBrNhBDThRmWYwPlegkBrYSDKxoGguH1K2XnUlVzQxoUPygG';

    /** @var list<string> */
    private array $createdAdmins = [];

    protected function tearDown(): void
    {
        foreach ($this->createdAdmins as $id) {
            $this->db->prepare('DELETE FROM admin_users WHERE id = ?')->execute([$id]);
        }
        $this->createdAdmins = [];

        parent::tearDown();
    }

    public function test_an_admin_reads_the_whole_overview_in_one_response(): void
    {
        $this->signInHolding(AdminRole::ADMIN);

        $response = $this->overview('date_from=2026-11-01&date_to=2026-11-30');

        $this->assertSame(200, $response->getStatusCode());
        $body = $this->decode($response);
        $this->assertSame(
            [
                'period', 'previous_period', 'summary', 'previous_summary', 'timeline', 'previous_timeline',
                'products', 'categories', 'peak_hours', 'days', 'bookings', 'members', 'comparison',
            ],
            array_keys($body),
        );
        $this->assertSame(['date_from' => '2026-11-01', 'date_to' => '2026-11-30', 'days' => 30], $body['period']);
        $this->assertSame(['date_from' => '2026-10-02', 'date_to' => '2026-10-31', 'days' => 30], $body['previous_period']);
        $this->assertSame('day', $body['timeline']['bucket']);
        $this->assertCount(30, $body['timeline']['points'], 'every day of the period is present, sold on or not');
        $this->assertSame('2026-11-01', $body['timeline']['points'][0]['start']);
    }

    public function test_a_malformed_period_names_the_parameter_to_fix(): void
    {
        $this->signInHolding(AdminRole::ADMIN);

        $cases = [
            'date_to=2026-11-30' => 'date_from',
            'date_from=2026-11-01' => 'date_to',
            'date_from=2026-02-30&date_to=2026-03-01' => 'date_from',
            'date_from=2026-11-30&date_to=2026-11-01' => 'date_to',
        ];

        foreach ($cases as $query => $parameter) {
            $response = $this->overview($query);

            $this->assertSame(400, $response->getStatusCode(), "{$query} must be refused");
            $this->assertArrayHasKey($parameter, $this->decode($response)['messages'] ?? [], $query);
        }
    }

    /** The treasury's page (ADR-0044): the Kassenwart reads what the admin reads. */
    public function test_the_kassenwart_reads_the_overview(): void
    {
        $this->signInHolding(AdminRole::KASSENWART);

        $this->assertSame(200, $this->overview('date_from=2026-11-01&date_to=2026-11-30')->getStatusCode());
    }

    /**
     * The Getränkewart's own statistics are a later decision; until then the
     * office is refused by name rather than answered.
     */
    public function test_the_getraenkewart_is_refused_by_role(): void
    {
        $this->signInHolding(AdminRole::GETRAENKEWART);

        $response = $this->overview('date_from=2026-11-01&date_to=2026-11-30');

        $this->assertSame(403, $response->getStatusCode());
        $this->assertSame('insufficient_role', $this->decode($response)['error']);
    }

    private function overview(string $query): \Psr\Http\Message\ResponseInterface
    {
        return $this->request('GET', "/api/admin/reports/overview?{$query}");
    }

    private function signInHolding(AdminRole ...$roles): void
    {
        $id = Uuid::v4();
        $this->createdAdmins[] = $id;

        $this->db->prepare(
            'INSERT INTO admin_users (id, email, password_hash, display_name, locale, is_active, totp_enabled, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, 0, NOW(), NOW())'
        )->execute([$id, "report-overview-{$id}@example.test", self::PASSWORD_HASH, 'Report Overview', 'de']);

        $grant = $this->db->prepare('INSERT INTO admin_user_roles (admin_user_id, role) VALUES (?, ?)');
        foreach ($roles as $role) {
            $grant->execute([$id, $role->value]);
        }

        if (session_status() !== \PHP_SESSION_ACTIVE) {
            session_start();
        }
        $_SESSION = [];
        $_SESSION['admin_user_id'] = $id;
        SessionTimeout::begin($_SESSION);
        $_SESSION['csrf_token'] = bin2hex(random_bytes(16));
    }
}
