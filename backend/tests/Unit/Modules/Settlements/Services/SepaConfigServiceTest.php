<?php

declare(strict_types=1);

namespace Tests\Unit\Modules\Settlements\Services;

use App\Modules\Registrations\Services\SelfRegistrationAdminService;
use App\Modules\Settlements\Repositories\SepaConfigRepository;
use App\Modules\Settlements\Services\SepaConfigService;
use App\Shared\Exceptions\BusinessRuleException;
use App\Shared\Exceptions\BusinessRuleReason;
use App\Shared\Services\AuditService;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

class SepaConfigServiceTest extends TestCase
{
    private SepaConfigRepository&MockObject $sepaConfigRepository;
    private AuditService&MockObject $auditService;
    private SelfRegistrationAdminService&MockObject $clubDocument;
    private SepaConfigService $service;

    protected function setUp(): void
    {
        parent::setUp();

        $this->sepaConfigRepository = $this->createMock(SepaConfigRepository::class);
        $this->auditService = $this->createMock(AuditService::class);
        $this->clubDocument = $this->createMock(SelfRegistrationAdminService::class);

        $this->service = new SepaConfigService(
            $this->sepaConfigRepository,
            $this->auditService,
            $this->clubDocument,
        );
    }

    private function configRow(array $overrides = []): array
    {
        return array_merge([
            'creditor_id' => 'DE98ZZZ09999999999',
            'creditor_name' => 'Musterverein e.V.',
            'creditor_iban' => 'DE89370400440532013000',
            'creditor_address_street' => 'Vereinsweg 1',
            'creditor_address_city' => '12345 Musterstadt',
            'creditor_address_country' => 'DE',
            'payment_reference_prefix' => 'BAR',
            'mandate_template_url' => 'https://club.example/anmeldung',
        ], $overrides);
    }

    // ── getConfig ────────────────────────────────────

    public function test_getConfig_returns_null_when_not_configured_yet(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn(null);

        $this->assertNull($this->service->getConfig());
    }

    public function test_getConfig_returns_unmasked_dto_by_default(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());

        $result = $this->service->getConfig();

        $this->assertSame('DE98ZZZ09999999999', $result->creditorId);
        $this->assertSame('DE89370400440532013000', $result->creditorIban);
        $this->assertSame('https://club.example/anmeldung', $result->mandateTemplateUrl);
        $this->assertTrue($result->isConfigured);
    }

    /**
     * #360/#456: the mandate template URL joined creditor_id/name/iban as a
     * requirement for `isConfigured` — SepaExportService refuses to export
     * without it, same as it always refused without a creditor IBAN.
     */
    public function test_getConfig_isConfigured_is_false_when_the_mandate_template_url_is_missing(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn(
            $this->configRow(['mandate_template_url' => null])
        );

        $result = $this->service->getConfig();

        $this->assertFalse($result->isConfigured);
    }

    public function test_getConfig_masks_creditor_id_and_iban_when_requested(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());

        $result = $this->service->getConfig(masked: true);

        $this->assertSame('DE98****9999', $result->creditorId);
        $this->assertSame('DE89****3000', $result->creditorIban);
        // Non-sensitive fields are unaffected by masking
        $this->assertSame('Musterverein e.V.', $result->creditorName);
    }

    // ── updateConfig ────────────────────────────────────

    public function test_updateConfig_returns_null_when_repository_reports_no_row(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn(null);
        $this->sepaConfigRepository->method('updateConfig')->willReturn(null);

        $this->auditService->expects($this->never())->method('log');

        $result = $this->service->updateConfig(['creditor_name' => 'New Name'], 'admin-1');

        $this->assertNull($result);
    }

    public function test_updateConfig_persists_and_returns_the_updated_dto(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow(['creditor_name' => 'Old Name']));
        $this->sepaConfigRepository->method('updateConfig')
            ->with(['creditor_name' => 'New Name'])
            ->willReturn($this->configRow(['creditor_name' => 'New Name']));

        $result = $this->service->updateConfig(['creditor_name' => 'New Name'], 'admin-1');

        $this->assertSame('New Name', $result->creditorName);
    }

    public function test_updateConfig_writes_audit_entry_with_only_creditor_name_before_and_after(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow(['creditor_name' => 'Old Name']));
        $this->sepaConfigRepository->method('updateConfig')->willReturn($this->configRow(['creditor_name' => 'New Name']));

        $this->auditService->expects($this->once())
            ->method('log')
            ->with(
                $this->anything(),
                $this->anything(),
                '1',
                ['creditor_name' => 'Old Name'],
                ['creditor_name' => 'New Name'],
                'admin-1',
            );

        $this->service->updateConfig(['creditor_name' => 'New Name'], 'admin-1');
    }

    public function test_updateConfig_writes_audit_entry_with_null_old_values_on_first_configuration(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn(null);
        $this->sepaConfigRepository->method('updateConfig')->willReturn($this->configRow());

        $this->auditService->expects($this->once())
            ->method('log')
            ->with(
                $this->anything(),
                $this->anything(),
                '1',
                null,
                ['creditor_name' => 'Musterverein e.V.'],
                'admin-1',
            );

        $this->service->updateConfig($this->configRow(), 'admin-1');
    }

    // ── isConfigured ────────────────────────────────────

    public function test_isConfigured_delegates_to_repository(): void
    {
        $this->sepaConfigRepository->method('isConfigured')->willReturn(true);

        $this->assertTrue($this->service->isConfigured());
    }

    // ── updateConfig: the club document URL ─────────────

    /**
     * `mandate_template_url` is the club's registration document, and there is
     * one way to change it: {@see SelfRegistrationAdminService::setDocumentUrl()},
     * which fetches and checks the template first. This form used to write the
     * column directly, so the same setting had a checked door and an unchecked
     * one — and the unchecked one also skipped the pre-filled-template refusal
     * (#812), the audit row, and switching self-registration off on a clear.
     */
    public function test_a_changed_document_url_goes_through_the_checked_path_and_not_the_repository(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());

        $this->clubDocument->expects($this->once())
            ->method('setDocumentUrl')
            ->with('https://club.example/neu.pdf', 'admin-1');

        $this->sepaConfigRepository->expects($this->once())
            ->method('updateConfig')
            ->with(['creditor_name' => 'New Name'])
            ->willReturn($this->configRow(['creditor_name' => 'New Name']));

        $this->service->updateConfig(
            ['creditor_name' => 'New Name', 'mandate_template_url' => 'https://club.example/neu.pdf'],
            'admin-1',
        );
    }

    /**
     * The form sends every field on every save. A club whose webhost is down
     * must still be able to correct its creditor name, so an unchanged URL is
     * neither re-fetched nor re-written.
     */
    public function test_an_unchanged_document_url_is_not_fetched_again(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());

        $this->clubDocument->expects($this->never())->method('setDocumentUrl');

        $this->sepaConfigRepository->expects($this->once())
            ->method('updateConfig')
            ->with(['creditor_name' => 'New Name'])
            ->willReturn($this->configRow(['creditor_name' => 'New Name']));

        $this->service->updateConfig(
            // Surrounding whitespace is not a change either.
            ['creditor_name' => 'New Name', 'mandate_template_url' => ' https://club.example/anmeldung '],
            'admin-1',
        );
    }

    public function test_an_empty_url_on_a_config_that_has_none_is_not_a_change(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow(['mandate_template_url' => null]));
        $this->sepaConfigRepository->method('updateConfig')->willReturn($this->configRow(['mandate_template_url' => null]));

        $this->clubDocument->expects($this->never())->method('setDocumentUrl');

        $this->service->updateConfig(['creditor_name' => 'New Name', 'mandate_template_url' => ''], 'admin-1');
    }

    /** Clearing is a change like any other: it is what switches self-registration off. */
    public function test_clearing_the_document_url_goes_through_the_checked_path(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());
        $this->sepaConfigRepository->method('updateConfig')->willReturn($this->configRow(['mandate_template_url' => null]));

        $this->clubDocument->expects($this->once())->method('setDocumentUrl')->with('', 'admin-1');

        $this->service->updateConfig(['creditor_name' => 'New Name', 'mandate_template_url' => null], 'admin-1');
    }

    /**
     * One save, one outcome. A refused document must not leave the creditor
     * half of the same form written: the admin is told the save failed, and a
     * save that failed has changed nothing.
     */
    public function test_a_refused_document_url_writes_nothing_else(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());

        $this->clubDocument->method('setDocumentUrl')->willThrowException(new BusinessRuleException(
            BusinessRuleReason::DOCUMENT_TEMPLATE_UNREACHABLE,
            'The club document could not be fetched from that address.',
        ));

        $this->sepaConfigRepository->expects($this->never())->method('updateConfig');
        $this->auditService->expects($this->never())->method('log');

        $this->expectException(BusinessRuleException::class);

        $this->service->updateConfig(
            ['creditor_name' => 'New Name', 'mandate_template_url' => 'https://club.example/gone.pdf'],
            'admin-1',
        );
    }

    /** A request that does not mention the URL does not touch it. */
    public function test_a_save_without_the_document_url_leaves_it_alone(): void
    {
        $this->sepaConfigRepository->method('getConfig')->willReturn($this->configRow());
        $this->sepaConfigRepository->method('updateConfig')->willReturn($this->configRow());

        $this->clubDocument->expects($this->never())->method('setDocumentUrl');

        $this->service->updateConfig(['creditor_name' => 'New Name'], 'admin-1');
    }
}
