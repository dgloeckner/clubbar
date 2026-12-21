<?php

declare(strict_types=1);

namespace App\Modules\Settlements\Services;

use App\Modules\Registrations\Services\SelfRegistrationAdminService;
use App\Modules\Settlements\DTOs\SepaConfigDto;
use App\Shared\Enums\AuditAction;
use App\Shared\Enums\EntityType;
use App\Modules\Settlements\Repositories\SepaConfigRepository;
use App\Shared\Services\AuditService;

class SepaConfigService
{
    public function __construct(
        private SepaConfigRepository $sepaConfigRepository,
        private AuditService $auditService,
        private SelfRegistrationAdminService $clubDocument,
    ) {}

    public function getConfig(bool $masked = false): ?SepaConfigDto
    {
        $config = $this->sepaConfigRepository->getConfig();
        if (!$config) return null;
        return SepaConfigDto::fromRow($config, $masked);
    }

    /**
     * Save the creditor block — and hand the club document URL to its owner.
     *
     * `mandate_template_url` is on this form because it is a precondition of
     * exporting, but it is not this service's to write: it is the club's
     * registration document, and {@see SelfRegistrationAdminService::setDocumentUrl()}
     * is the one place that fetches it, refuses an unusable or pre-filled
     * template (#812), audits the change and switches self-registration off
     * when it is cleared. Writing the column from here as well made all of that
     * optional for anyone using this form instead of the other one.
     *
     * **Only when it changed.** The form sends every field on every save, and
     * a club whose webhost is down must still be able to correct its creditor
     * name — so an unchanged URL is neither fetched nor written.
     *
     * **The URL first.** A refused document throws before anything is written,
     * so one save has one outcome.
     *
     * @throws \App\Shared\Exceptions\BusinessRuleException the document URL was refused
     */
    public function updateConfig(array $attributes, string $adminUserId): ?SepaConfigDto
    {
        $old = $this->sepaConfigRepository->getConfig();

        if (array_key_exists('mandate_template_url', $attributes)) {
            $url = trim((string) ($attributes['mandate_template_url'] ?? ''));
            unset($attributes['mandate_template_url']);

            if ($url !== trim((string) ($old['mandate_template_url'] ?? ''))) {
                $this->clubDocument->setDocumentUrl($url, $adminUserId);
            }
        }

        // Nothing but the URL was sent: it is already written, and an UPDATE
        // with no columns is not a statement.
        if ($attributes === []) {
            $config = $this->sepaConfigRepository->getConfig();

            return $config ? SepaConfigDto::fromRow($config, masked: true) : null;
        }

        $config = $this->sepaConfigRepository->updateConfig($attributes);

        if (!$config) {
            return null;
        }

        $this->auditService->log(
            action: AuditAction::UPDATE,
            entityType: EntityType::SEPA_CONFIG,
            entityId: '1',
            oldValues: $old ? ['creditor_name' => $old['creditor_name']] : null,
            newValues: ['creditor_name' => $config['creditor_name'] ?? null],
            adminUserId: $adminUserId,
        );

        // Masked like the GET it mirrors — a save is not a reason to hand the
        // full creditor IBAN back to the browser (#392).
        return SepaConfigDto::fromRow($config, masked: true);
    }

    public function isConfigured(): bool
    {
        return $this->sepaConfigRepository->isConfigured();
    }
}
