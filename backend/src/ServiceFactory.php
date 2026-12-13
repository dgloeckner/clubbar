<?php

declare(strict_types=1);

namespace App;

use App\Shared\Config\DataDirectory;
use App\Shared\Config\AppConfig;
use App\Shared\Config\Env;
use App\Shared\Security\SymmetricSecretBox;
use App\Shared\Logging\Logger;
use App\Shared\Validation\Validator;

// Repositories
use App\Modules\AdminUsers\Repositories\AdminUserRolesRepository;
use App\Modules\AdminUsers\Repositories\AdminUsersRepository;
use App\Modules\AuditLog\Repositories\AuditLogRepository;
use App\Modules\Dashboard\Repositories\DashboardRepository;
use App\Modules\Reports\Repositories\ReportsRepository;
use App\Modules\Products\Repositories\CategoriesRepository;
use App\Modules\Members\Repositories\MembersRepository;
use App\Modules\Registrations\Controllers\AdminController as RegistrationsAdminController;
use App\Modules\Registrations\Controllers\SelfRegistrationConfigController;
use App\Modules\Registrations\Controllers\PublicController as RegistrationsPublicController;
use App\Modules\Registrations\Repositories\RegistrationAttemptsRepository;
use App\Modules\Registrations\Repositories\RegistrationsRepository;
use App\Modules\Registrations\Repositories\SelfRegistrationConfigRepository;
use App\Modules\Registrations\Documents\CurlTemplateFetcher;
use App\Modules\Registrations\Documents\MandateDocumentFiller;
use App\Modules\Registrations\Documents\MandateDocumentService;
use App\Modules\Registrations\Documents\QrPosterService;
use App\Modules\Registrations\Services\RegistrationLinkService;
use App\Modules\Registrations\Services\SelfRegistrationAdminService;
use App\Modules\Registrations\Services\RegistrationReviewService;
use App\Modules\Registrations\Services\RegistrationsService;
use App\Modules\Products\Repositories\ProductsRepository;
use App\Modules\Settlements\Repositories\SepaConfigRepository;
use App\Shared\Sepa\MandateReferenceCounterRepository;
use App\Shared\Sepa\MandateReferenceMinter;
use App\Modules\Security\Repositories\EncryptionKeysRepository;
use App\Modules\Security\Repositories\SealedIbanRepository;
use App\Modules\Security\Services\EncryptionKeyService;
use App\Modules\Security\Services\KeyRotationService;
use App\Modules\Security\Controllers\EncryptionKeysController;
use App\Shared\Branding\PublicBrandingProvider;
use App\Shared\Security\IbanSealedBox;
use App\Modules\Instance\Repositories\InstanceConfigRepository;
use App\Modules\CreditLimits\Repositories\CreditLimitConfigRepository;
use App\Modules\Notifications\Repositories\CronHeartbeatRepository;
use App\Modules\Notifications\Repositories\MailConfigRepository;
use App\Modules\Notifications\Repositories\MailOutboxRepository;
use App\Modules\Notifications\Repositories\DeckelStatementRepository;
use App\Modules\Notifications\Repositories\StatementRecipientsRepository;
use App\Modules\Auth\Repositories\LoginAttemptsRepository;
use App\Modules\Settlements\Repositories\SettlementReversalsRepository;
use App\Modules\Settlements\Repositories\CollectionHoldRepository;
use App\Modules\Settlements\Repositories\SettlementAnnouncementsRepository;
use App\Modules\Settlements\Repositories\SettlementsRepository;
use App\Modules\Terminals\Repositories\TerminalAnomaliesRepository;
use App\Modules\Terminals\Repositories\TerminalIpSightingsRepository;
use App\Modules\Terminals\Repositories\TerminalsRepository;
use App\Modules\Terminals\Repositories\TerminalSyncCursorsRepository;
use App\Modules\Transactions\Repositories\JugendschutzViolationsRepository;
use App\Modules\Transactions\Services\JugendschutzViolationService;
use App\Modules\Transactions\Repositories\TransactionsRepository;

// BankCodes
use App\Modules\BankCodes\Repositories\BankCodesRepository;
use App\Modules\BankCodes\Services\BankCodeService;
use App\Modules\BankCodes\Controllers\AdminController as BankCodesAdminController;

// Services
use App\Modules\AdminUsers\Services\AdminInvitationService;
use App\Modules\AdminUsers\Services\AdminUsersService;
use App\Modules\AdminUsers\Services\InvitationTokenCipher;
use App\Modules\AdminUsers\Repositories\AdminInvitationsRepository;
use App\Modules\AuditLog\Services\AuditLogService;
use App\Modules\Dashboard\Services\DashboardService;
use App\Shared\Services\AuditService;
use App\Modules\Auth\Services\AuthService;
use App\Modules\Auth\Services\StepUpAuthService;
use App\Modules\Auth\Services\TokenService;
use App\Modules\Auth\Services\TotpService;
use App\Modules\Products\Services\CategoriesService;
use App\Shared\Services\HealthCheckService;
use App\Modules\Backups\Transport\BackupTransportFactory;
use App\Shared\Http\CurlHttpClient;
use App\Shared\Services\SecurityCheckService;
use App\Modules\Members\Services\MembersService;
use App\Modules\Products\Services\ProductsService;
use App\Modules\Settlements\Services\SepaConfigService;
use App\Modules\Instance\Services\InstanceConfigService;
use App\Modules\CreditLimits\Repositories\NearLimitRepository;
use App\Modules\CreditLimits\Services\CreditLimitConfigService;
use App\Modules\Notifications\Services\CredentialExpiryMailBuilder;
use App\Modules\Notifications\Services\EncryptionKeyEventMailBuilder;
use App\Modules\Notifications\Services\CredentialExpiryNotifier;
use App\Modules\Notifications\Services\DeckelStatementMailBuilder;
use App\Modules\Notifications\Services\DeckelStatementService;
use App\Modules\Notifications\Services\AdminNotifier;
use App\Modules\Notifications\Services\DrainService;
use App\Shared\Monitoring\HeartbeatPinger;
use App\Modules\Notifications\Services\MailDeliveryCheck;
use App\Modules\Notifications\Services\MailConfigService;
use App\Modules\Notifications\Services\CreditLimitDigestMailBuilder;
use App\Modules\Notifications\Services\CreditLimitDigestNotifier;
use App\Modules\Notifications\Services\CreditLimitDigestService;
use App\Modules\Notifications\Services\BackupHealthMailBuilder;
use App\Modules\Notifications\Services\BackupHealthNotifier;
use App\Modules\Notifications\Services\DispenserAttentionMailBuilder;
use App\Modules\Notifications\Services\DispenserAttentionNotifier;
use App\Modules\Notifications\Services\MailContentRegistry;
use App\Modules\Notifications\Services\MemberLifecycleMailBuilder;
use App\Modules\Notifications\Services\NotificationsService;
use App\Modules\Notifications\Services\PeriodicEnqueueService;
use App\Modules\Notifications\Services\PreDrainTasks;
use App\Modules\Notifications\Services\TestMailService;
use App\Modules\Notifications\Services\SchedulerStatusService;
use App\Modules\Notifications\Services\SettlementMailBuilder;
use App\Modules\Notifications\Services\JugendschutzViolationMailBuilder;
use App\Modules\Notifications\Services\TerminalAnomalyMailBuilder;
use App\Modules\Notifications\Services\TerminalTokenIssuedMailBuilder;
use App\Modules\Notifications\Services\AdminSecurityMailBuilder;
use App\Modules\Notifications\Services\RegistrationLinkMailBuilder;
use App\Shared\Mail\MailTransportFactory;
use App\Modules\Settlements\Services\SepaExportService;
use App\Modules\Settlements\Services\SettlementReversalService;
use App\Modules\Settlements\Services\CollectionHoldService;
use App\Modules\Settlements\Services\SettlementsService;
use App\Modules\Terminals\Services\TerminalAnomalyDetector;
use App\Modules\Terminals\Services\TerminalsService;
use App\Modules\Terminals\Services\TerminalSyncCursorService;
use App\Modules\Terminals\Services\TerminalTokenAuthenticator;
use App\Modules\Transactions\Services\TransactionsService;

// Controllers
use App\Modules\AdminUsers\Controllers\AdminController as AdminUsersAdminController;
use App\Modules\AdminUsers\Controllers\InvitationController;
use App\Modules\AuditLog\Controllers\AdminController as AuditLogAdminController;
use App\Modules\Auth\Controllers\AuthController;
use App\Modules\Dashboard\Controllers\AdminController as DashboardAdminController;
use App\Shared\Controllers\HealthController;
use App\Shared\Controllers\SecurityCheckController;
use App\Modules\Members\Controllers\AdminController as MembersAdminController;
use App\Modules\Members\Controllers\MandateDocumentsController;
use App\Modules\Members\Services\OpenMandatePrintService;
use App\Modules\Members\Controllers\SyncController as MembersSyncController;
use App\Modules\Products\Controllers\AdminController as ProductsAdminController;
use App\Modules\Products\Controllers\SyncController as ProductsSyncController;
use App\Modules\Settlements\Controllers\AdminController as SettlementsAdminController;
use App\Modules\Settlements\Controllers\SepaConfigController;
use App\Modules\Instance\Controllers\InstanceConfigController;
use App\Modules\CreditLimits\Controllers\CreditLimitConfigController;
use App\Modules\CreditLimits\Controllers\SyncController as CreditLimitSyncController;
use App\Modules\Backups\Controllers\BackupCronController;
use App\Modules\Backups\Domain\BackupRetention;
use App\Modules\Backups\Services\BackupKeyring;
use App\Modules\Backups\Controllers\BackupsController;
use App\Modules\Backups\Services\BackupSchedule;
use App\Modules\Backups\Services\BackupsInventory;
use App\Modules\Backups\Services\RemoteInventory;
use App\Modules\Backups\Services\RemoteLookup;
use App\Modules\Backups\Services\BackupStatusCheck;
use App\Modules\Backups\Services\BackupService;
use App\Modules\Backups\Services\ConfigSnapshot;
use App\Modules\Backups\Services\DatabaseDump;
use App\Modules\Notifications\Controllers\CronController;
use App\Modules\Notifications\Controllers\MailConfigController;
use App\Modules\Notifications\Controllers\NotificationsController;
use App\Modules\Notifications\Controllers\SchedulerController;
use App\Modules\Terminals\Controllers\AdminController as TerminalsAdminController;
use App\Modules\Terminals\Controllers\DispenserStatusController;
use App\Modules\Terminals\Controllers\PairingController;
use App\Modules\Terminals\Services\DispenserStatusService;
use App\Modules\Terminals\Services\DispenserFillService;
use App\Modules\Terminals\Services\PairingService;
use App\Modules\Transactions\Controllers\AdminController as TransactionsAdminController;
use App\Modules\Transactions\Controllers\SyncController as TransactionsSyncController;

// Reports
use App\Modules\Reports\Controllers\AdminController as ReportsAdminController;
use App\Modules\Reports\Services\ReportsService;

// Middleware
use App\Modules\Auth\Middleware\AdminSessionAuth;
use App\Modules\Auth\Middleware\TerminalTokenAuth;
use App\Shared\Middleware\CorsMiddleware;
use App\Shared\Middleware\CsrfMiddleware;
use App\Shared\Middleware\ErrorHandler;
use App\Shared\Middleware\JsonBodyParser;
use App\Shared\Middleware\RateLimitMiddleware;
use App\Shared\Middleware\SecurityHeaders;
use App\Shared\Middleware\TerminalOasValidator;
use League\OpenAPIValidation\PSR15\ValidationMiddlewareBuilder;

use PDO;
use Psr\Container\ContainerInterface;

class ServiceFactory implements ContainerInterface
{
    private array $instances = [];

    /**
     * Maps FQCN to getter method names, since multiple modules have identically-named
     * classes (e.g. AdminController). Slim resolves controllers via ContainerInterface::get($fqcn).
     */
    private const FQCN_MAP = [
        // Shared
        HealthController::class => 'getHealthController',
        SecurityCheckController::class => 'getSecurityCheckController',
        BackupsController::class => 'getBackupsController',
        EncryptionKeysController::class => 'getEncryptionKeysController',

        // Members
        MembersAdminController::class => 'getMembersAdminController',
        MandateDocumentsController::class => 'getMandateDocumentsController',
        MembersSyncController::class => 'getMembersSyncController',

        // Products
        ProductsAdminController::class => 'getProductsAdminController',
        ProductsSyncController::class => 'getProductsSyncController',

        // Transactions
        TransactionsAdminController::class => 'getTransactionsAdminController',
        TransactionsSyncController::class => 'getTransactionsSyncController',

        // Settlements
        SettlementsAdminController::class => 'getSettlementsAdminController',
        SepaConfigController::class => 'getSepaConfigController',
        InstanceConfigController::class => 'getInstanceConfigController',
        CreditLimitConfigController::class => 'getCreditLimitConfigController',
        CreditLimitSyncController::class => 'getCreditLimitSyncController',

        // Notifications
        MailConfigController::class => 'getMailConfigController',
        NotificationsController::class => 'getNotificationsController',
        SchedulerController::class => 'getSchedulerController',
        BackupCronController::class => 'getBackupCronController',
        CronController::class => 'getCronController',

        // AdminUsers
        AdminUsersAdminController::class => 'getAdminUsersAdminController',
        InvitationController::class => 'getInvitationController',

        // Registrations (ADR-0052) — the public onboarding surface, and the
        // review inbox an admin empties it through
        RegistrationsPublicController::class => 'getRegistrationsPublicController',
        RegistrationsAdminController::class => 'getRegistrationsAdminController',
        SelfRegistrationConfigController::class => 'getSelfRegistrationConfigController',

        // AuditLog
        AuditLogAdminController::class => 'getAuditLogAdminController',
        AuditLogService::class => 'getAuditLogService',

        // Terminals
        TerminalsAdminController::class => 'getTerminalsAdminController',
        PairingController::class => 'getPairingController',
        DispenserStatusController::class => 'getDispenserStatusController',

        // Dashboard
        DashboardAdminController::class => 'getDashboardAdminController',
        DashboardService::class => 'getDashboardService',
        JugendschutzViolationsRepository::class => 'getJugendschutzViolationsRepository',
        JugendschutzViolationService::class => 'getJugendschutzViolationService',

        // Reports
        ReportsAdminController::class => 'getReportsAdminController',
        ReportsService::class => 'getReportsService',
        ReportsRepository::class => 'getReportsRepository',

        // BankCodes
        BankCodesAdminController::class => 'getBankCodesAdminController',

        // Auth
        AuthController::class => 'getAuthController',

        // Middleware
        AdminSessionAuth::class => 'getAdminSessionAuth',
        TerminalTokenAuth::class => 'getTerminalTokenAuth',
        CorsMiddleware::class => 'getCorsMiddleware',
        CsrfMiddleware::class => 'getCsrfMiddleware',
        JsonBodyParser::class => 'getJsonBodyParser',
        ErrorHandler::class => 'getErrorHandler',
        RateLimitMiddleware::class => 'getRateLimitMiddleware',
        SecurityHeaders::class => 'getSecurityHeaders',
    ];

    public function __construct(
        private PDO $pdo,
        private AppConfig $config,
        private Logger $logger,
    ) {}

    public function getPdo(): PDO
    {
        return $this->pdo;
    }

    public function getConfig(): AppConfig
    {
        return $this->config;
    }

    public function getLogger(): Logger
    {
        return $this->logger;
    }

    public function getValidator(): Validator
    {
        return $this->resolve(Validator::class, fn() => new Validator($this->pdo));
    }

    // --- Repositories ---

    public function getAdminUsersRepository(): AdminUsersRepository
    {
        return $this->resolve(AdminUsersRepository::class, fn() => new AdminUsersRepository($this->pdo, $this->logger));
    }

    public function getAdminUserRolesRepository(): AdminUserRolesRepository
    {
        return $this->resolve(
            AdminUserRolesRepository::class,
            fn() => new AdminUserRolesRepository($this->pdo, $this->logger)
        );
    }

    public function getAuditLogRepository(): AuditLogRepository
    {
        return $this->resolve(AuditLogRepository::class, fn() => new AuditLogRepository($this->pdo, $this->logger));
    }

    public function getCategoriesRepository(): CategoriesRepository
    {
        return $this->resolve(CategoriesRepository::class, fn() => new CategoriesRepository($this->pdo, $this->logger));
    }

    public function getMembersRepository(): MembersRepository
    {
        return $this->resolve(MembersRepository::class, fn() => new MembersRepository($this->pdo, $this->logger, $this->getIbanSealedBox(), $this->getEncryptionKeysRepository(), $this->getMandateReferenceMinter()));
    }

    public function getProductsRepository(): ProductsRepository
    {
        return $this->resolve(ProductsRepository::class, fn() => new ProductsRepository($this->pdo, $this->logger));
    }

    /**
     * The one place a mandate reference is minted (#936). Shared by the admin
     * panel and self-registration on purpose: both draw from the same counter
     * row, which is what makes an admin creating a member while a registration
     * lands safe to interleave.
     */
    public function getMandateReferenceMinter(): MandateReferenceMinter
    {
        return $this->resolve(MandateReferenceMinter::class, fn() => new MandateReferenceMinter(
            new MandateReferenceCounterRepository($this->pdo),
            $this->getSepaConfigRepository(),
        ));
    }

    public function getSepaConfigRepository(): SepaConfigRepository
    {
        return $this->resolve(SepaConfigRepository::class, fn() => new SepaConfigRepository($this->pdo, $this->logger));
    }

    public function getInstanceConfigRepository(): InstanceConfigRepository
    {
        return $this->resolve(InstanceConfigRepository::class, fn() => new InstanceConfigRepository($this->pdo, $this->logger));
    }

    public function getCreditLimitConfigRepository(): CreditLimitConfigRepository
    {
        return $this->resolve(CreditLimitConfigRepository::class, fn() => new CreditLimitConfigRepository($this->pdo, $this->logger));
    }

    public function getMailConfigRepository(): MailConfigRepository
    {
        return $this->resolve(MailConfigRepository::class, fn() => new MailConfigRepository($this->pdo, $this->logger));
    }

    // --- Registrations (ADR-0052) ---

    public function getRegistrationsRepository(): RegistrationsRepository
    {
        return $this->resolve(RegistrationsRepository::class, fn() => new RegistrationsRepository($this->pdo));
    }

    public function getSelfRegistrationConfigRepository(): SelfRegistrationConfigRepository
    {
        return $this->resolve(
            SelfRegistrationConfigRepository::class,
            fn() => new SelfRegistrationConfigRepository($this->pdo),
        );
    }

    public function getRegistrationAttemptsRepository(): RegistrationAttemptsRepository
    {
        return $this->resolve(
            RegistrationAttemptsRepository::class,
            fn() => new RegistrationAttemptsRepository($this->pdo),
        );
    }

    public function getRegistrationsService(): RegistrationsService
    {
        return $this->resolve(RegistrationsService::class, fn() => new RegistrationsService(
            $this->getRegistrationsRepository(),
            $this->getSelfRegistrationConfigRepository(),
            $this->getRegistrationAttemptsRepository(),
            $this->getEncryptionKeysRepository(),
            $this->getBankCodeService(),
            $this->getSepaConfigRepository(),
            $this->getIbanSealedBox(),
            $this->getMandateReferenceMinter(),
            $this->logger,
            $this->getMandateDocumentService(),
            $this->getPublicBrandingProvider(),
        ));
    }

    /**
     * The club's name and mark, for the surfaces nobody has logged into.
     *
     * Reads the same two singleton rows the mail branding does, so a club that
     * branded its mail has branded its onboarding page (#781).
     */
    public function getPublicBrandingProvider(): PublicBrandingProvider
    {
        return $this->resolve(PublicBrandingProvider::class, fn() => new PublicBrandingProvider(
            $this->getInstanceConfigService(),
            $this->getMailConfigRepository(),
        ));
    }

    /**
     * The club's Anmeldung, fetched and filled per request (#780, ADR-0052).
     *
     * Nothing about it is cached — not the template and not the filled result.
     * A pinned copy would survive an upgrade (`package/upgrade.php` preserves
     * `backend/storage/`) and vanish on restore (the backup dumper walks
     * `information_schema.TABLES` only, ADR-0049), leaving the row that claimed
     * it was pinned pointing at nothing.
     */
    public function getMandateDocumentService(): MandateDocumentService
    {
        return $this->resolve(MandateDocumentService::class, fn() => new MandateDocumentService(
            new CurlTemplateFetcher($this->logger),
            new MandateDocumentFiller(),
            $this->getSepaConfigRepository(),
            $this->logger,
        ));
    }

    public function getRegistrationsPublicController(): RegistrationsPublicController
    {
        return $this->resolve(RegistrationsPublicController::class, fn() => new RegistrationsPublicController(
            $this->getRegistrationsService(),
            $this->getValidator(),
            $this->config->trustedProxies,
        ));
    }

    public function getRegistrationReviewService(): RegistrationReviewService
    {
        return $this->resolve(RegistrationReviewService::class, fn() => new RegistrationReviewService(
            $this->getRegistrationsRepository(),
            $this->getMembersRepository(),
            $this->getAuditService(),
            $this->getEncryptionKeysRepository(),
            $this->getBankCodeService(),
            $this->getIbanSealedBox(),
            // The handle itself, not a repository: approval spans two tables in
            // two modules and the audit log, and one transaction has to cover
            // all three.
            $this->pdo,
            $this->logger,
            $this->getMandateDocumentService(),
        ));
    }

    public function getSelfRegistrationAdminService(): SelfRegistrationAdminService
    {
        return $this->resolve(SelfRegistrationAdminService::class, fn() => new SelfRegistrationAdminService(
            $this->getSelfRegistrationConfigRepository(),
            $this->getSepaConfigRepository(),
            new CurlTemplateFetcher($this->logger),
            new MandateDocumentFiller(),
            // The same box and the same key an admin's TOTP secret uses: the
            // poster secret is likewise something the server must be able to
            // read back, to reprint a poster without rotating it.
            new SymmetricSecretBox(Env::get('TOTP_ENCRYPTION_KEY'), 'TOTP_ENCRYPTION_KEY'),
            $this->getAuditService(),
            $this->logger,
        ));
    }

    public function getSelfRegistrationConfigController(): SelfRegistrationConfigController
    {
        return $this->resolve(SelfRegistrationConfigController::class, fn() => new SelfRegistrationConfigController(
            $this->getSelfRegistrationAdminService(),
            new QrPosterService(),
            $this->getInstanceConfigRepository(),
            $this->config,
            $this->getValidator(),
        ));
    }

    /**
     * The Anmeldelink's send half (#821). Deliberately small: the gate reads
     * the same settings the availability switch does, and the enqueue is one
     * row — everything about *what* is sent lives in the builder, at send time.
     */
    public function getRegistrationLinkService(): RegistrationLinkService
    {
        return $this->resolve(RegistrationLinkService::class, fn() => new RegistrationLinkService(
            $this->getSelfRegistrationAdminService(),
            $this->getMailOutboxRepository(),
            $this->getAuditService(),
            $this->logger,
        ));
    }

    public function getRegistrationsAdminController(): RegistrationsAdminController
    {
        return $this->resolve(RegistrationsAdminController::class, fn() => new RegistrationsAdminController(
            $this->getRegistrationReviewService(),
            $this->getRegistrationLinkService(),
            $this->getValidator(),
        ));
    }

    public function getMailOutboxRepository(): MailOutboxRepository
    {
        return $this->resolve(MailOutboxRepository::class, fn() => new MailOutboxRepository($this->pdo, $this->logger));
    }

    public function getCronHeartbeatRepository(): CronHeartbeatRepository
    {
        return $this->resolve(CronHeartbeatRepository::class, fn() => new CronHeartbeatRepository($this->pdo));
    }

    public function getLoginAttemptsRepository(): LoginAttemptsRepository
    {
        return $this->resolve(LoginAttemptsRepository::class, fn() => new LoginAttemptsRepository($this->pdo));
    }

    /**
     * The same repository pointed at `terminal_auth_attempts`, which has no
     * `email` column: terminal auth presents a token, not an account.
     */
    public function getTerminalAuthAttemptsRepository(): LoginAttemptsRepository
    {
        return $this->resolve(
            LoginAttemptsRepository::class . ':terminal',
            fn() => new LoginAttemptsRepository($this->pdo, 'terminal_auth_attempts'),
        );
    }

    public function getSettlementsRepository(): SettlementsRepository
    {
        return $this->resolve(SettlementsRepository::class, fn() => new SettlementsRepository($this->pdo, $this->logger));
    }

    public function getSettlementAnnouncementsRepository(): SettlementAnnouncementsRepository
    {
        return $this->resolve(SettlementAnnouncementsRepository::class, fn() => new SettlementAnnouncementsRepository($this->pdo, $this->logger));
    }

    public function getSettlementReversalsRepository(): SettlementReversalsRepository
    {
        return $this->resolve(SettlementReversalsRepository::class, fn() => new SettlementReversalsRepository($this->pdo, $this->logger));
    }

    public function getCollectionHoldRepository(): CollectionHoldRepository
    {
        return $this->resolve(CollectionHoldRepository::class, fn() => new CollectionHoldRepository($this->pdo, $this->logger));
    }

    public function getTerminalsRepository(): TerminalsRepository
    {
        return $this->resolve(TerminalsRepository::class, fn() => new TerminalsRepository($this->pdo, $this->logger));
    }

    public function getTerminalIpSightingsRepository(): TerminalIpSightingsRepository
    {
        return $this->resolve(TerminalIpSightingsRepository::class, fn() => new TerminalIpSightingsRepository($this->pdo));
    }

    public function getTerminalSyncCursorsRepository(): TerminalSyncCursorsRepository
    {
        return $this->resolve(TerminalSyncCursorsRepository::class, fn() => new TerminalSyncCursorsRepository($this->pdo));
    }

    public function getTerminalAnomaliesRepository(): TerminalAnomaliesRepository
    {
        return $this->resolve(TerminalAnomaliesRepository::class, fn() => new TerminalAnomaliesRepository($this->pdo));
    }

    public function getTransactionsRepository(): TransactionsRepository
    {
        return $this->resolve(TransactionsRepository::class, fn() => new TransactionsRepository($this->pdo, $this->logger));
    }

    public function getBankCodesRepository(): BankCodesRepository
    {
        return $this->resolve(BankCodesRepository::class, fn() => new BankCodesRepository($this->pdo, $this->logger));
    }

    // --- Services ---

    public function getAuditService(): AuditService
    {
        return $this->resolve(
            AuditService::class,
            fn() => new AuditService($this->getAuditLogRepository(), $this->config->trustedProxies),
        );
    }

    public function getAuthService(): AuthService
    {
        return $this->resolve(AuthService::class, fn() => new AuthService($this->getAdminUsersRepository(), $this->logger));
    }

    public function getTotpService(): TotpService
    {
        return $this->resolve(TotpService::class, fn() => new TotpService($this->getInstanceConfigService()));
    }

    /**
     * Takes the notifications service so an email change can tell the address
     * it moved from. Not a cycle: `NotificationsService` reaches for the admin
     * *repository*, never this service.
     */
    public function getAdminUsersService(): AdminUsersService
    {
        return $this->resolve(AdminUsersService::class, fn() => new AdminUsersService(
            $this->getAdminUsersRepository(),
            $this->getAuditService(),
            $this->getNotificationsService(),
            $this->getAdminUserRolesRepository(),
            $this->getAdminNotifier(),
            $this->getAdminInvitationService(),
        ));
    }

    /**
     * Admin onboarding by invitation link (migration 058).
     *
     * Reaches for `AdminNotifier` rather than `NotificationsService`, and that
     * is the point of the split: the latter needs `MembersRepository`, which
     * reaches `IbanSealedBox`, which refuses to construct without
     * `IBAN_FINGERPRINT_KEY`. Inviting a colleague must not require the club's
     * bank-detail key to be configured.
     */
    public function getAdminInvitationService(): AdminInvitationService
    {
        return $this->resolve(AdminInvitationService::class, fn() => new AdminInvitationService(
            $this->getAdminInvitationsRepository(),
            $this->getAdminUsersRepository(),
            $this->getAdminUserRolesRepository(),
            $this->getInvitationTokenCipher(),
            $this->getAdminNotifier(),
            $this->getAuditService(),
            $this->config,
            $this->logger,
        ));
    }

    public function getAdminInvitationsRepository(): AdminInvitationsRepository
    {
        return $this->resolve(AdminInvitationsRepository::class, fn() => new AdminInvitationsRepository(
            $this->pdo,
            $this->logger,
        ));
    }

    public function getInvitationTokenCipher(): InvitationTokenCipher
    {
        return $this->resolve(InvitationTokenCipher::class, fn() => new InvitationTokenCipher());
    }

    public function getStepUpAuthService(): StepUpAuthService
    {
        return $this->resolve(StepUpAuthService::class, fn() => new StepUpAuthService(
            $this->getAdminUsersService(),
            $this->getTotpService(),
            $this->getAuditService(),
            $this->getLoginAttemptsRepository(),
            $this->getAdminUsersRepository(),
            $this->config->trustedProxies,
            $this->totpReplayProtectionDisabled(),
        ));
    }

    /**
     * Disabled via DISABLE_TOTP_REPLAY_PROTECTION=true (test environments
     * only, same pattern as loginRateLimitDisabled() below). The E2E suite
     * shares one seeded admin's TOTP secret across nearly every step-up-gated
     * spec — the persistent single-use guard added for #882 would otherwise
     * reject one spec's step-up because another spec, or another parallel
     * worker, consumed the same real-time code moments earlier.
     */
    private function totpReplayProtectionDisabled(): bool
    {
        return Env::get('DISABLE_TOTP_REPLAY_PROTECTION', 'false') === 'true';
    }

    public function getIbanSealedBox(): IbanSealedBox
    {
        return $this->resolve(IbanSealedBox::class, fn() => new IbanSealedBox(
            Env::get('IBAN_FINGERPRINT_KEY', ''),
            Env::get('APP_ENV', 'production'),
        ));
    }

    public function getEncryptionKeysRepository(): EncryptionKeysRepository
    {
        return $this->resolve(EncryptionKeysRepository::class, fn() => new EncryptionKeysRepository($this->pdo, $this->logger));
    }

    public function getSealedIbanRepository(): SealedIbanRepository
    {
        return $this->resolve(SealedIbanRepository::class, fn() => new SealedIbanRepository($this->pdo));
    }

    public function getEncryptionKeyService(): EncryptionKeyService
    {
        return $this->resolve(EncryptionKeyService::class, fn() => new EncryptionKeyService(
            $this->getEncryptionKeysRepository(),
            $this->getSealedIbanRepository(),
            $this->getIbanSealedBox(),
            $this->getAuditService(),
            // AdminNotifier rather than the whole NotificationsService: that one
            // reaches MembersRepository -> IbanSealedBox for the money mail, and
            // a key service made to satisfy IBAN_FINGERPRINT_KEY before it can
            // announce anything is the coupling ADR-0043 split this out to break.
            $this->getAdminNotifier(),
            $this->getLogger(),
        ));
    }

    public function getKeyRotationService(): KeyRotationService
    {
        return $this->resolve(KeyRotationService::class, fn() => new KeyRotationService(
            $this->getEncryptionKeysRepository(),
            $this->getSealedIbanRepository(),
            $this->getEncryptionKeyService(),
            $this->getIbanSealedBox(),
            $this->getAuditService(),
        ));
    }

    public function getEncryptionKeysController(): EncryptionKeysController
    {
        return $this->resolve(EncryptionKeysController::class, fn() => new EncryptionKeysController(
            $this->getEncryptionKeyService(),
            $this->getKeyRotationService(),
            $this->getStepUpAuthService(),
            $this->getValidator(),
        ));
    }

    public function getCategoriesService(): CategoriesService
    {
        return $this->resolve(CategoriesService::class, fn() => new CategoriesService($this->getCategoriesRepository(), $this->getAuditService()));
    }

    public function getMembersService(): MembersService
    {
        return $this->resolve(MembersService::class, fn() => new MembersService($this->getMembersRepository(), $this->getTransactionsRepository(), $this->getAuditService(), $this->getAuditLogRepository(), $this->getNotificationsService(), $this->pdo, $this->getCreditLimitConfigService(), $this->getBankCodeService(), $this->getLogger()));
    }

    public function getProductsService(): ProductsService
    {
        return $this->resolve(ProductsService::class, fn() => new ProductsService($this->getProductsRepository(), $this->getCategoriesRepository(), $this->getAuditService()));
    }

    public function getSepaConfigService(): SepaConfigService
    {
        return $this->resolve(SepaConfigService::class, fn() => new SepaConfigService($this->getSepaConfigRepository(), $this->getAuditService()));
    }

    public function getInstanceConfigService(): InstanceConfigService
    {
        return $this->resolve(InstanceConfigService::class, fn() => new InstanceConfigService($this->getInstanceConfigRepository(), $this->getAuditService()));
    }

    /**
     * The club's credit ceiling and warning band (ADR-0047). Reading it never
     * throws — see the service for why that matters to the dashboard and the
     * nightly statement run.
     */
    public function getCreditLimitConfigService(): CreditLimitConfigService
    {
        return $this->resolve(CreditLimitConfigService::class, fn() => new CreditLimitConfigService(
            $this->getCreditLimitConfigRepository(),
            $this->getAuditService(),
        ));
    }

    public function getMailTransportFactory(): MailTransportFactory
    {
        return $this->resolve(MailTransportFactory::class, fn() => new MailTransportFactory($this->config, $this->logger));
    }

    public function getMailConfigService(): MailConfigService
    {
        return $this->resolve(MailConfigService::class, fn() => new MailConfigService(
            $this->getMailConfigRepository(),
            $this->getInstanceConfigService(),
            $this->getMailTransportFactory(),
            $this->getAuditService(),
            $this->config,
        ));
    }

    /**
     * The admin fan-out on its own (ADR-0043).
     *
     * Deliberately narrow: the queue, the admin list and the audit log. A
     * caller that only wants to tell the admins something resolves this instead
     * of the whole notifications service, which drags `MembersRepository` and
     * with it the IBAN sealed box's required key.
     */
    public function getAdminNotifier(): AdminNotifier
    {
        return $this->resolve(AdminNotifier::class, fn() => new AdminNotifier(
            $this->getMailOutboxRepository(),
            $this->getAdminUsersRepository(),
            $this->getAuditService(),
            $this->getMailConfigRepository(),
            $this->logger,
        ));
    }

    public function getNotificationsService(): NotificationsService
    {
        return $this->resolve(NotificationsService::class, fn() => new NotificationsService(
            $this->getMailOutboxRepository(),
            $this->getMembersRepository(),
            $this->getAuditService(),
            $this->getAdminUsersRepository(),
            $this->getSettlementAnnouncementsRepository(),
            $this->getAdminInvitationsRepository(),
            $this->logger,
        ));
    }

    public function getSchedulerStatusService(): SchedulerStatusService
    {
        return $this->resolve(SchedulerStatusService::class, fn() => new SchedulerStatusService(
            $this->getCronHeartbeatRepository(),
            $this->config,
            $this->getMailConfigService(),
            $this->getBackupSchedule(),
        ));
    }

    public function getSettlementMailBuilder(): SettlementMailBuilder
    {
        return $this->resolve(SettlementMailBuilder::class, fn() => new SettlementMailBuilder(
            $this->getSettlementsRepository(),
            $this->getMembersRepository(),
            $this->getSepaConfigRepository(),
        ));
    }

    public function getAdminSecurityMailBuilder(): AdminSecurityMailBuilder
    {
        return $this->resolve(AdminSecurityMailBuilder::class, fn() => new AdminSecurityMailBuilder(
            $this->getAdminUsersRepository(),
            $this->getMailConfigService(),
            $this->getAdminUserRolesRepository(),
            $this->getAdminInvitationsRepository(),
            $this->getInvitationTokenCipher(),
            $this->config->appUrl,
        ));
    }

    /**
     * What the drain (#403) asks to turn a claimed row into a message. One
     * builder per subject; #410 and #438 add theirs here and the drain does not
     * change.
     */
    /**
     * ADR-0053. Claims its one kind by name rather than by subject: a
     * subject-wide claim on `SELF_REGISTRATION` would be a standing offer to
     * render the next kind filed under it, which the registry accepts silently.
     */
    public function getRegistrationLinkMailBuilder(): RegistrationLinkMailBuilder
    {
        return $this->resolve(RegistrationLinkMailBuilder::class, fn() => new RegistrationLinkMailBuilder(
            $this->getSelfRegistrationAdminService(),
            $this->config->appUrl,
        ));
    }

    public function getMailContentRegistry(): MailContentRegistry
    {
        return $this->resolve(MailContentRegistry::class, fn() => new MailContentRegistry(
            $this->getSettlementMailBuilder(),
            $this->getTerminalAnomalyMailBuilder(),
            $this->getJugendschutzViolationMailBuilder(),
            $this->getAdminSecurityMailBuilder(),
            $this->getDeckelStatementMailBuilder(),
            $this->getCredentialExpiryMailBuilder(),
            $this->getTerminalTokenIssuedMailBuilder(),
            $this->getEncryptionKeyEventMailBuilder(),
            $this->getCreditLimitDigestMailBuilder(),
            $this->getBackupHealthMailBuilder(),
            $this->getDispenserAttentionMailBuilder(),
            $this->getMemberLifecycleMailBuilder(),
            $this->getRegistrationLinkMailBuilder(),
        ));
    }

    /**
     * ADR-0051. Claims its four kinds by name rather than by subject, because
     * `MailSubject::MEMBER` is shared with the Deckelauszug and this registry
     * resolves to whichever builder claims a kind *first* — see
     * {@see MemberLifecycleMailBuilder} for what a subject-wide claim would
     * silently break.
     */
    public function getMemberLifecycleMailBuilder(): MemberLifecycleMailBuilder
    {
        return $this->resolve(MemberLifecycleMailBuilder::class, fn() => new MemberLifecycleMailBuilder(
            $this->getMembersRepository(),
            $this->getMailConfigService(),
        ));
    }

    /**
     * #693. Like the digest builder above, the queue row carries no content:
     * `subject_id` is the installation and the message is a live reading of the
     * backup directory. See {@see BackupHealthMailBuilder} for why a problem
     * that cleared between the scan and the drain renders as good news rather
     * than as a failed build.
     */
    public function getBackupHealthMailBuilder(): BackupHealthMailBuilder
    {
        return $this->resolve(BackupHealthMailBuilder::class, fn() => new BackupHealthMailBuilder(
            $this->getBackupStatusCheck(),
            $this->getAdminUsersRepository(),
        ));
    }

    /**
     * The scan that queues it, riding the mail tick (#693).
     *
     * Not the backup cron — a notice sent by the backup job cannot report a
     * backup job that was never added, which is the failure the epic's own risk
     * table calls most likely. See {@see BackupHealthNotifier}.
     */
    public function getBackupHealthNotifier(): BackupHealthNotifier
    {
        return $this->resolve(BackupHealthNotifier::class, fn() => new BackupHealthNotifier(
            $this->getBackupStatusCheck(),
            $this->getBackupSchedule(),
            $this->getAdminNotifier(),
            $this->getMailConfigService(),
            $this->logger,
        ));
    }

    /**
     * #956. Like the two builders above, the queue row carries no content: the
     * terminal is in `subject_id`, the occasion in `dedup_key`, and everything
     * the reader sees is read from the terminal row at send time — so a jam
     * cleared between the scan and the drain renders as good news rather than
     * as a claim that is no longer true.
     */
    public function getDispenserAttentionMailBuilder(): DispenserAttentionMailBuilder
    {
        return $this->resolve(DispenserAttentionMailBuilder::class, fn() => new DispenserAttentionMailBuilder(
            $this->getTerminalsRepository(),
            $this->getDispenserFillService(),
            $this->getAdminUsersRepository(),
            $this->config->appUrl,
        ));
    }

    /**
     * The scan that queues it, riding the mail tick (#956).
     *
     * Not the request that received the report: a status report must never cost
     * a sale (ADR-0057), and the condition worth mailing about is one that has
     * *held* — which only a later pass can know. See
     * {@see DispenserAttentionNotifier}.
     */
    public function getDispenserAttentionNotifier(): DispenserAttentionNotifier
    {
        return $this->resolve(DispenserAttentionNotifier::class, fn() => new DispenserAttentionNotifier(
            $this->getTerminalsRepository(),
            $this->getDispenserFillService(),
            $this->getAdminNotifier(),
            $this->getMailConfigService(),
            $this->logger,
        ));
    }

    /**
     * ADR-0043. The counterpart to the expiry warning: that one is sent because
     * a secret is running out, this one because a secret was created.
     */
    public function getTerminalTokenIssuedMailBuilder(): TerminalTokenIssuedMailBuilder
    {
        return $this->resolve(TerminalTokenIssuedMailBuilder::class, fn() => new TerminalTokenIssuedMailBuilder(
            $this->getTerminalsRepository(),
            $this->getAdminUsersRepository(),
        ));
    }

    /**
     * ADR-0036. Key lifecycle notices share `MailSubject::ENCRYPTION_KEY` with
     * the expiry warning, but that builder claims work by naming its two kinds,
     * so these need a builder of their own.
     */
    public function getEncryptionKeyEventMailBuilder(): EncryptionKeyEventMailBuilder
    {
        return $this->resolve(EncryptionKeyEventMailBuilder::class, fn() => new EncryptionKeyEventMailBuilder(
            $this->getEncryptionKeysRepository(),
            $this->getAdminUsersRepository(),
        ));
    }

    /**
     * #438. Claims both expiry kinds — they are one message about two subjects.
     */
    public function getCredentialExpiryMailBuilder(): CredentialExpiryMailBuilder
    {
        return $this->resolve(CredentialExpiryMailBuilder::class, fn() => new CredentialExpiryMailBuilder(
            $this->getEncryptionKeysRepository(),
            $this->getTerminalsRepository(),
            $this->getAdminUsersRepository(),
            $this->config->backupDsn,
            $this->config->backupClientSecretExpiresAt,
        ));
    }

    /**
     * The near-limit query, shared by the dashboard panel and the digest
     * (ADR-0047 rule 1). One instance, one spelling of the boundary cent — the
     * two surfaces must never name different members.
     */
    public function getNearLimitRepository(): NearLimitRepository
    {
        return $this->resolve(NearLimitRepository::class, fn() => new NearLimitRepository($this->pdo));
    }

    /** Who is near their ceiling, as the digest reports it (ADR-0047). */
    public function getCreditLimitDigestService(): CreditLimitDigestService
    {
        return $this->resolve(CreditLimitDigestService::class, fn() => new CreditLimitDigestService(
            $this->getNearLimitRepository(),
            $this->getCreditLimitConfigService(),
        ));
    }

    /**
     * The near-limit digest's content, rendered at send time.
     *
     * The first builder that reads *no* subject at all: `subject_id` names the
     * club's credit-limit configuration, and everything the message says is a
     * live query. See {@see CreditLimitDigestMailBuilder}.
     */
    public function getCreditLimitDigestMailBuilder(): CreditLimitDigestMailBuilder
    {
        return $this->resolve(CreditLimitDigestMailBuilder::class, fn() => new CreditLimitDigestMailBuilder(
            $this->getCreditLimitDigestService(),
            $this->getMailConfigService(),
            $this->getAdminUsersRepository(),
        ));
    }

    /**
     * The near-limit digest scan (ADR-0047, migration 054).
     *
     * Called by `bin/cron.php` before the drain, for the same reason the
     * anomaly scan, the statement enqueue and the expiry scan are: a message
     * queued by a tick should leave on that tick rather than waiting for the
     * next one.
     */
    public function getCreditLimitDigestNotifier(): CreditLimitDigestNotifier
    {
        return $this->resolve(CreditLimitDigestNotifier::class, fn() => new CreditLimitDigestNotifier(
            $this->getCreditLimitDigestService(),
            $this->getAdminNotifier(),
            $this->getMailConfigService(),
            $this->getLogger(),
            $this->config->backupDsn,
            $this->config->backupClientSecretExpiresAt,
        ));
    }

    /**
     * The credential expiry scan (#438, ADR-0036).
     *
     * Called by `bin/cron.php` before the drain, for the same reason the anomaly
     * scan and the statement enqueue are: a warning raised by a tick should leave
     * on that tick rather than waiting for the next one.
     */
    public function getCredentialExpiryNotifier(): CredentialExpiryNotifier
    {
        return $this->resolve(CredentialExpiryNotifier::class, fn() => new CredentialExpiryNotifier(
            $this->getEncryptionKeysRepository(),
            $this->getTerminalsRepository(),
            $this->getAdminNotifier(),
            $this->getMailConfigService(),
            $this->getLogger(),
            $this->config->backupDsn,
            $this->config->backupClientSecretExpiresAt,
        ));
    }

    /**
     * ADR-0039. The first builder whose subject is the *member* rather than
     * something that happened to them — and the reason the registry is a list
     * of builders rather than a `match` in the drain.
     */
    public function getDeckelStatementMailBuilder(): DeckelStatementMailBuilder
    {
        return $this->resolve(DeckelStatementMailBuilder::class, fn() => new DeckelStatementMailBuilder(
            $this->getDeckelStatementService(),
        ));
    }

    public function getDeckelStatementService(): DeckelStatementService
    {
        return $this->resolve(DeckelStatementService::class, fn() => new DeckelStatementService(
            $this->getDeckelStatementRepository(),
            $this->getMembersRepository(),
            $this->getMailConfigService(),
            $this->getCreditLimitConfigService(),
        ));
    }

    public function getDeckelStatementRepository(): DeckelStatementRepository
    {
        return $this->resolve(
            DeckelStatementRepository::class,
            fn() => new DeckelStatementRepository($this->pdo),
        );
    }

    /**
     * ADR-0041. The first admin-addressed builder — `warnAdmins()` has been able
     * to queue since #438, and until this was registered nothing could render
     * what it queued.
     */
    public function getJugendschutzViolationMailBuilder(): JugendschutzViolationMailBuilder
    {
        return $this->resolve(JugendschutzViolationMailBuilder::class, fn() => new JugendschutzViolationMailBuilder(
            $this->getTransactionsRepository(),
            $this->getProductsRepository(),
            $this->getAdminUsersRepository(),
        ));
    }

    public function getTerminalAnomalyMailBuilder(): TerminalAnomalyMailBuilder
    {
        return $this->resolve(TerminalAnomalyMailBuilder::class, fn() => new TerminalAnomalyMailBuilder(
            $this->getTerminalsRepository(),
            $this->getTerminalAnomaliesRepository(),
            $this->getAdminUsersRepository(),
        ));
    }

    public function getStatementRecipientsRepository(): StatementRecipientsRepository
    {
        return $this->resolve(
            StatementRecipientsRepository::class,
            fn() => new StatementRecipientsRepository($this->pdo),
        );
    }

    /**
     * The Deckelauszug's scheduled enqueue (ADR-0039 decision 1).
     *
     * Called by `bin/cron.php` *before* the drain, so a statement queued by a
     * tick leaves on that same tick rather than waiting for the next one — the
     * same ordering, and the same reason, as the terminal anomaly scan.
     */
    public function getPeriodicEnqueueService(): PeriodicEnqueueService
    {
        return $this->resolve(PeriodicEnqueueService::class, fn() => new PeriodicEnqueueService(
            $this->getMailConfigService(),
            $this->getStatementRecipientsRepository(),
            $this->getMailOutboxRepository(),
            $this->getLogger(),
        ));
    }

    /**
     * Everything a scheduler tick does before the drain (#975). Shared by
     * `bin/cron.php` and the URL route for the same reason the drain is: two
     * triggers holding two lists is how the URL trigger came to skip every
     * statement, digest and warning without anybody noticing.
     */
    public function getPreDrainTasks(): PreDrainTasks
    {
        return $this->resolve(PreDrainTasks::class, fn() => new PreDrainTasks(
            $this->getLoginAttemptsRepository(),
            $this->getTerminalAuthAttemptsRepository(),
            $this->getRegistrationAttemptsRepository(),
            $this->getTerminalAnomalyDetector(),
            $this->getPeriodicEnqueueService(),
            $this->getCreditLimitDigestNotifier(),
            $this->getCredentialExpiryNotifier(),
            $this->getBackupHealthNotifier(),
            $this->getLogger(),
        ));
    }

    /**
     * The only sender (ADR-0038 rule 3). Reached by `bin/cron.php` and by the
     * URL fallback route, which is why it is wired here rather than assembled
     * in the CLI entrypoint — the two triggers cannot drift apart.
     *
     * It takes the registry rather than a builder: the sending loop is the
     * piece that has to stay boring, and #410 and #438 add a notification type
     * by registering a builder above rather than by editing it.
     *
     * Both dials are passed as `null` unless the environment pins them, because
     * their normal home is `mail_config` — operational dials with no secret in
     * either, which a treasurer on a stricter relay or a host whose scheduler
     * times out sooner should be able to turn without editing a file (ADR-0039
     * decision 5, extended to the run budget by #473). `config.php` still
     * overrides both, for a host that has to pin them outside the database.
     */
    public function getDrainService(): DrainService
    {
        return $this->resolve(DrainService::class, fn() => new DrainService(
            $this->getNotificationsService(),
            $this->getMailContentRegistry(),
            $this->getMailTransportFactory(),
            $this->getMailConfigService(),
            $this->getCronHeartbeatRepository(),
            $this->getHeartbeatPinger(),
            $this->getLogger(),
            self::positiveEnvOrNull('MAIL_DRAIN_BATCH_SIZE'),
            self::positiveEnvOrNull('MAIL_DRAIN_BUDGET_SECONDS'),
        ));
    }

    /**
     * The external alarm (#406).
     *
     * Configured or not, the object exists: a null check URL makes every ping a
     * no-op, which keeps the drain free of `if (monitoring enabled)` branches —
     * and a branch that only runs on installations nobody develops against is
     * the branch that rots.
     */
    public function getHeartbeatPinger(): HeartbeatPinger
    {
        return $this->resolve(HeartbeatPinger::class, fn() => new HeartbeatPinger(
            new CurlHttpClient(),
            $this->getLogger(),
            $this->config->cronHeartbeatUrl,
        ));
    }

    /** The delivery rows of the security self-check (#406). */
    public function getMailDeliveryCheck(): MailDeliveryCheck
    {
        return $this->resolve(MailDeliveryCheck::class, fn() => new MailDeliveryCheck(
            $this->getMailConfigService(),
            $this->getSchedulerStatusService(),
            $this->getNotificationsService(),
        ));
    }

    /** An unset, unparseable or non-positive value falls back to the default. */
    private static function positiveEnv(string $key, int $default): int
    {
        $value = (int) Env::get($key, '');

        return $value > 0 ? $value : $default;
    }

    /**
     * Like {@see positiveEnv()} but with no default to fall back to: `null`
     * means "nothing was pinned here", which lets a caller go on to ask the
     * database rather than being handed a compiled-in number.
     */
    private static function positiveEnvOrNull(string $key): ?int
    {
        $value = (int) Env::get($key, '');

        return $value > 0 ? $value : null;
    }

    public function getSepaExportService(): SepaExportService
    {
        return $this->resolve(SepaExportService::class, fn() => new SepaExportService(
            $this->getSepaConfigRepository(),
            $this->getMembersRepository(),
            $this->getSettlementsRepository(),
            $this->getSettlementReversalsRepository(),
            $this->getLogger(),
        ));
    }

    public function getSettlementsService(): SettlementsService
    {
        return $this->resolve(SettlementsService::class, fn() => new SettlementsService(
            $this->getSettlementsRepository(),
            $this->getMembersRepository(),
            $this->getTransactionsRepository(),
            $this->getAuditService(),
            $this->pdo,
            $this->getSettlementReversalsRepository(),
            $this->getNotificationsService(),
            $this->getSchedulerStatusService(),
            $this->getSettlementAnnouncementsRepository(),
        ));
    }

    public function getSettlementReversalService(): SettlementReversalService
    {
        return $this->resolve(SettlementReversalService::class, fn() => new SettlementReversalService(
            $this->getSettlementsRepository(),
            $this->getSettlementReversalsRepository(),
            $this->getCollectionHoldRepository(),
            $this->getAuditService(),
            $this->pdo,
        ));
    }

    public function getCollectionHoldService(): CollectionHoldService
    {
        return $this->resolve(CollectionHoldService::class, fn() => new CollectionHoldService(
            $this->getCollectionHoldRepository(),
            $this->getMembersRepository(),
            $this->getAuditService(),
        ));
    }

    public function getTerminalsService(): TerminalsService
    {
        return $this->resolve(TerminalsService::class, fn() => new TerminalsService(
            $this->getTerminalsRepository(),
            $this->getAuditService(),
            $this->config,
            $this->getTerminalAnomaliesRepository(),
            // ADR-0043: minting a credential announces itself to every active
            // admin. The narrow collaborator rather than the whole notifications
            // service, so enrolling a terminal does not require the IBAN
            // configuration the money mail needs. The dependency points this way
            // — terminals ask the queue to carry something — and never back, so
            // nothing in notifications knows what a terminal is.
            $this->getAdminNotifier(),
            $this->logger,
        ));
    }

    /**
     * Owns what happens to a token while it authenticates (#395): promoting a
     * pending one on first use, and recording an expiry once. Shared by the
     * middleware so every terminal request goes through the same rules.
     */
    public function getTerminalTokenAuthenticator(): TerminalTokenAuthenticator
    {
        return $this->resolve(TerminalTokenAuthenticator::class, fn() => new TerminalTokenAuthenticator(
            $this->getTerminalsRepository(),
            $this->getAuditService(),
        ));
    }

    /**
     * ADR-0041. Called from the three delta endpoints on every pull, so it is
     * memoised like any other service and holds no per-request state.
     */
    public function getTerminalSyncCursorService(): TerminalSyncCursorService
    {
        return $this->resolve(TerminalSyncCursorService::class, fn() => new TerminalSyncCursorService(
            $this->getTerminalSyncCursorsRepository(),
            $this->getLogger(),
        ));
    }

    /**
     * ADR-0041. Runs on the cron tick, not on a request — the sustained-overlap
     * rule is a question about a window, and asking it per request would repeat
     * the same aggregate scan hundreds of times an hour.
     */
    public function getTerminalAnomalyDetector(): TerminalAnomalyDetector
    {
        return $this->resolve(TerminalAnomalyDetector::class, fn() => new TerminalAnomalyDetector(
            $this->getTerminalIpSightingsRepository(),
            $this->getTerminalSyncCursorsRepository(),
            $this->getTerminalAnomaliesRepository(),
            $this->getAdminNotifier(),
            $this->getAuditService(),
            $this->getLogger(),
            self::positiveEnv('TERMINAL_ANOMALY_LOOKBACK_MINUTES', TerminalAnomalyDetector::DEFAULT_LOOKBACK_MINUTES),
            self::positiveEnv('TERMINAL_ANOMALY_MIN_OVERLAP_MINUTES', TerminalAnomalyDetector::DEFAULT_MIN_OVERLAP_MINUTES),
            self::positiveEnv('TERMINAL_IP_RETENTION_DAYS', TerminalAnomalyDetector::DEFAULT_RETENTION_DAYS),
            self::positiveEnv(
                'TERMINAL_ANOMALY_DUAL_STACK_MAX_REQUESTS_PER_HOUR',
                TerminalAnomalyDetector::DEFAULT_DUAL_STACK_MAX_REQUESTS_PER_HOUR,
            ),
        ));
    }

    public function getPairingService(): PairingService
    {
        return $this->resolve(PairingService::class, fn() => new PairingService(
            $this->getInstanceConfigService(),
            $this->getAuditService(),
        ));
    }

    public function getTransactionsService(): TransactionsService
    {
        return $this->resolve(TransactionsService::class, fn() => new TransactionsService(
            $this->getTransactionsRepository(),
            $this->getMembersRepository(),
            $this->getProductsRepository(),
            $this->getAuditService(),
            $this->logger,
            // AdminNotifier rather than NotificationsService: that one drags in
            // MembersRepository -> IbanSealedBox and a required
            // IBAN_FINGERPRINT_KEY, which syncing a transaction has no business
            // needing (the same coupling ADR-0043 split this class out over).
            $this->getAdminNotifier(),
        ));
    }

    public function getBankCodeService(): BankCodeService
    {
        return $this->resolve(BankCodeService::class, fn() => new BankCodeService($this->getBankCodesRepository(), $this->logger));
    }

    // --- Middleware ---

    public function getAdminSessionAuth(): AdminSessionAuth
    {
        return $this->resolve(AdminSessionAuth::class, fn() => new AdminSessionAuth(
            $this->getAdminUsersRepository(),
            $this->config,
            $this->getAdminUserRolesRepository(),
            $this->getLogger(),
        ));
    }

    public function getTerminalTokenAuth(): TerminalTokenAuth
    {
        return $this->resolve(TerminalTokenAuth::class, fn() => new TerminalTokenAuth(
            $this->getTerminalsRepository(),
            $this->getTerminalAuthAttemptsRepository(),
            $this->getTerminalTokenAuthenticator(),
            $this->getTerminalIpSightingsRepository(),
            $this->getLogger(),
            $this->config->trustedProxies,
        ));
    }

    public function getCsrfMiddleware(): CsrfMiddleware
    {
        return $this->resolve(CsrfMiddleware::class, fn() => new CsrfMiddleware());
    }

    public function getCorsMiddleware(): CorsMiddleware
    {
        // Resolved by AppConfig, which defaults to this installation's own
        // origin rather than to `*` (#875). Read from there rather than from
        // the environment here, so a package install — whose whole environment
        // is config.php — gets the same answer as a container that sets
        // CORS_ORIGINS directly.
        return $this->resolve(
            CorsMiddleware::class,
            fn() => new CorsMiddleware($this->config->corsAllowedOrigins),
        );
    }

    public function getJsonBodyParser(): JsonBodyParser
    {
        return $this->resolve(JsonBodyParser::class, fn() => new JsonBodyParser());
    }

    public function getErrorHandler(): ErrorHandler
    {
        return $this->resolve(ErrorHandler::class, fn() => new ErrorHandler($this->logger, $this->config->debug));
    }

    public function getSecurityHeaders(): SecurityHeaders
    {
        return $this->resolve(SecurityHeaders::class, fn() => new SecurityHeaders());
    }

    /**
     * Password step: the account under attack is named in the request body.
     */
    public function getRateLimitMiddleware(): RateLimitMiddleware
    {
        return $this->resolve(RateLimitMiddleware::class, fn() => new RateLimitMiddleware(
            $this->getLoginAttemptsRepository(),
            5,
            15,
            $this->isLoginRateLimitingDisabled(),
            static function (\Psr\Http\Message\ServerRequestInterface $request): ?string {
                $body = $request->getParsedBody();
                $email = is_array($body) ? ($body['email'] ?? null) : null;
                return is_string($email) ? $email : null;
            },
            $this->config->trustedProxies,
        ));
    }

    /**
     * MFA step: the request body carries only a code, so the account comes from
     * the MFA-pending session written by the password step (#78).
     */
    public function getMfaRateLimitMiddleware(): RateLimitMiddleware
    {
        return new RateLimitMiddleware(
            $this->getLoginAttemptsRepository(),
            5,
            15,
            $this->isLoginRateLimitingDisabled(),
            function (): ?string {
                if (session_status() === PHP_SESSION_NONE) {
                    session_name($this->config->sessionCookieName);
                    session_start();
                }
                $email = $_SESSION['mfa_pending_email'] ?? null;
                return is_string($email) ? $email : null;
            },
            $this->config->trustedProxies,
        );
    }

    /**
     * Disabled via DISABLE_LOGIN_RATE_LIMITING=true (e.g. in test environments,
     * where the suite deliberately fails logins). The dedicated rate-limit specs
     * are excluded from the default E2E run and require it switched back on.
     *
     * Public so {@see SecurityCheckService} can report the resolved value
     * (#894) instead of re-reading the environment variable itself, which
     * would drift from this resolution if it ever grew a second condition.
     */
    public function isLoginRateLimitingDisabled(): bool
    {
        return Env::get('DISABLE_LOGIN_RATE_LIMITING', 'false') === 'true';
    }

    /**
     * Step-up re-authentication (2FA reset, cross-account password reset,
     * #337): the account under attack is the caller re-entering their own
     * password, not a target named in the body — so, like the MFA step, the
     * account dimension resolves from the session admin rather than the
     * request body.
     */
    public function getStepUpRateLimitMiddleware(): RateLimitMiddleware
    {
        return new RateLimitMiddleware(
            $this->getLoginAttemptsRepository(),
            5,
            15,
            $this->isLoginRateLimitingDisabled(),
            static function (\Psr\Http\Message\ServerRequestInterface $request): ?string {
                $admin = $request->getAttribute('admin_user');
                $email = is_array($admin) ? ($admin['email'] ?? null) : null;
                return is_string($email) ? $email : null;
            },
            $this->config->trustedProxies,
        );
    }

    public function getTerminalRateLimitMiddleware(): RateLimitMiddleware
    {
        // Not cached via resolve() — returns a fresh instance with terminal-specific config.
        // Uses a different table and higher threshold than the login rate limiter, and no
        // account dimension: terminal auth presents a token, not an account.
        return new RateLimitMiddleware(
            $this->getTerminalAuthAttemptsRepository(),
            10,
            15,
            $this->isTerminalRateLimitingDisabled(),
            trustedProxies: $this->config->trustedProxies,
        );
    }

    /**
     * Disabled via DISABLE_TERMINAL_RATE_LIMITING=true (e.g. in test
     * environments). Public for the same reason as
     * {@see isLoginRateLimitingDisabled()} — {@see SecurityCheckService}
     * reports this resolved value rather than re-reading the environment.
     */
    public function isTerminalRateLimitingDisabled(): bool
    {
        return Env::get('DISABLE_TERMINAL_RATE_LIMITING', 'false') === 'true';
    }

    public function getTerminalOasValidator(): \Psr\Http\Server\MiddlewareInterface
    {
        $specPath = realpath(__DIR__ . '/../../api/terminal.yaml');
        if ($specPath === false) {
            throw new \RuntimeException('OAS spec not found: api/terminal.yaml');
        }
        $validator = (new ValidationMiddlewareBuilder())
            ->fromYamlFile($specPath)
            ->getValidationMiddleware();

        return new TerminalOasValidator($validator);
    }

    // --- Controllers ---

    public function getHealthController(): HealthController
    {
        return $this->resolve(HealthController::class, fn() => new HealthController(
            new \App\Shared\Services\HealthCheckService($this->getInstanceConfigService()),
        ));
    }

    public function getSecurityCheckController(): SecurityCheckController
    {
        return $this->resolve(SecurityCheckController::class, fn() => new SecurityCheckController(
            new SecurityCheckService(
                $this->config,
                $this->getMailDeliveryCheck(),
                $this->getBackupStatusCheck(),
                $this->isLoginRateLimitingDisabled(),
                $this->isTerminalRateLimitingDisabled(),
            ),
        ));
    }

    public function getAuthController(): AuthController
    {
        return $this->resolve(AuthController::class, fn() => new AuthController(
            $this->getAuthService(),
            $this->getAdminUsersService(),
            $this->getAdminUsersRepository(),
            $this->getTotpService(),
            $this->getAuditService(),
            $this->getValidator(),
            $this->getLoginAttemptsRepository(),
            $this->config,
            $this->getStepUpAuthService(),
        ));
    }

    public function getMembersSyncController(): MembersSyncController
    {
        return $this->resolve(MembersSyncController::class, fn() => new MembersSyncController(
            $this->getMembersService(),
            $this->getValidator(),
            $this->getTerminalSyncCursorService(),
        ));
    }

    public function getMembersAdminController(): MembersAdminController
    {
        return $this->resolve(MembersAdminController::class, fn() => new MembersAdminController(
            $this->getMembersService(),
            $this->getValidator(),
            $this->getSettlementsService(),
            $this->getCollectionHoldService(),
        ));
    }

    public function getOpenMandatePrintService(): OpenMandatePrintService
    {
        return $this->resolve(OpenMandatePrintService::class, fn() => new OpenMandatePrintService(
            $this->getMembersRepository(),
            $this->getMandateDocumentService(),
            $this->getEncryptionKeysRepository(),
            $this->getAuditService(),
            // The handle itself: the per-member audit entries of one print are
            // written as a unit.
            $this->pdo,
            $this->logger,
        ));
    }

    public function getMandateDocumentsController(): MandateDocumentsController
    {
        return $this->resolve(MandateDocumentsController::class, fn() => new MandateDocumentsController(
            $this->getOpenMandatePrintService(),
            $this->getEncryptionKeyService(),
            $this->getStepUpAuthService(),
        ));
    }

    public function getProductsAdminController(): ProductsAdminController
    {
        return $this->resolve(ProductsAdminController::class, fn() => new ProductsAdminController($this->getCategoriesService(), $this->getProductsService(), $this->getValidator()));
    }

    public function getProductsSyncController(): ProductsSyncController
    {
        return $this->resolve(ProductsSyncController::class, fn() => new ProductsSyncController(
            $this->getCategoriesService(),
            $this->getProductsService(),
            $this->getTerminalSyncCursorService(),
        ));
    }

    public function getTransactionsAdminController(): TransactionsAdminController
    {
        return $this->resolve(TransactionsAdminController::class, fn() => new TransactionsAdminController(
            $this->getTransactionsService(),
            $this->getValidator(),
            $this->getJugendschutzViolationService(),
        ));
    }

    public function getTransactionsSyncController(): TransactionsSyncController
    {
        return $this->resolve(TransactionsSyncController::class, fn() => new TransactionsSyncController($this->getTransactionsService()));
    }

    public function getAdminUsersAdminController(): AdminUsersAdminController
    {
        return $this->resolve(AdminUsersAdminController::class, fn() => new AdminUsersAdminController(
            $this->getAdminUsersService(),
            $this->getValidator(),
            $this->getStepUpAuthService(),
            $this->getAdminInvitationService(),
        ));
    }

    public function getInvitationController(): InvitationController
    {
        return $this->resolve(InvitationController::class, fn() => new InvitationController(
            $this->getAdminInvitationService(),
            $this->getValidator(),
            $this->getLoginAttemptsRepository(),
            $this->config,
        ));
    }

    public function getAuditLogService(): AuditLogService
    {
        return $this->resolve(AuditLogService::class, fn() => new AuditLogService($this->getAuditLogRepository()));
    }

    public function getAuditLogAdminController(): AuditLogAdminController
    {
        return $this->resolve(AuditLogAdminController::class, fn() => new AuditLogAdminController($this->getAuditLogService()));
    }

    public function getSettlementsAdminController(): SettlementsAdminController
    {
        return $this->resolve(SettlementsAdminController::class, fn() => new SettlementsAdminController($this->getSettlementsService(), $this->getSepaExportService(), $this->getValidator(), $this->getSettlementReversalService(), $this->getEncryptionKeyService(), $this->getStepUpAuthService(), $this->getAuditService()));
    }

    public function getSepaConfigController(): SepaConfigController
    {
        return $this->resolve(SepaConfigController::class, fn() => new SepaConfigController($this->getSepaConfigService(), $this->getValidator()));
    }

    public function getMailConfigController(): MailConfigController
    {
        return $this->resolve(MailConfigController::class, fn() => new MailConfigController(
            $this->getMailConfigService(),
            $this->getValidator(),
            $this->getTestMailService(),
        ));
    }

    /**
     * The mail queue's read/retry surface (#407).
     */
    public function getNotificationsController(): NotificationsController
    {
        return $this->resolve(NotificationsController::class, fn() => new NotificationsController(
            $this->getNotificationsService(),
        ));
    }

    /**
     * The test-mail diagnostic. Separate from the drain on purpose: it is not a
     * queue sender, and keeping it out of DrainService is what keeps that
     * class's "exactly two callers" check meaningful.
     */
    public function getTestMailService(): TestMailService
    {
        return $this->resolve(TestMailService::class, fn() => new TestMailService(
            $this->getMailConfigService(),
            $this->getMailTransportFactory(),
            $this->getAdminUsersRepository(),
            $this->getAuditService(),
        ));
    }

    public function getSchedulerController(): SchedulerController
    {
        return $this->resolve(SchedulerController::class, fn() => new SchedulerController($this->getSchedulerStatusService()));
    }

    public function getBackupKeyring(): BackupKeyring
    {
        return $this->resolve(BackupKeyring::class, fn() => new BackupKeyring());
    }

    /**
     * The backup, wired from `config.php` and nothing else.
     *
     * No repositories: the run writes nothing into the database it dumps
     * (ADR-0049 decision 8). Its record is the archive header and the journal
     * beside the archives; its configuration is the four values below, of which
     * only the recipient keys are ever set on an ordinary installation.
     */
    /**
     * The backup job as a scheduled job — configuration and the filesystem, and
     * nothing else (#693).
     *
     * Deliberately not {@see getBackupService()}, which carries the storage
     * transport and the database. This one is constructed to answer a banner
     * that renders on every page of the panel, so it must not be able to reach
     * a storage provider: a tenant outage would otherwise sit between an admin
     * and every screen they own.
     */
    /**
     * The measured backup rows, built once (#693).
     *
     * Three readers want the same answer — the security self-check page, the
     * scan that queues the health warning, and the builder that renders it —
     * and each assembling these four arguments from configuration would be
     * three places for the retention overrides to drift apart. It reads the
     * backup directory and the journal and nothing else; the class docblock
     * says why no storage provider may appear here.
     */
    public function getBackupStatusCheck(): BackupStatusCheck
    {
        return $this->resolve(BackupStatusCheck::class, fn() => new BackupStatusCheck(
            $this->config->dataDir . '/' . BackupService::DIRECTORY,
            $this->config->backupRecipientPublicKeys,
            BackupRetention::fromOverrides(
                $this->config->backupLocalRetentionDays,
                $this->config->backupLocalMaxBytes,
                $this->config->backupRemoteRetentionDays,
            ),
        ));
    }

    /**
     * The backups page's local half (#693): the directory and each archive's
     * header, and nothing that can block.
     */
    public function getBackupsInventory(): BackupsInventory
    {
        return $this->resolve(BackupsInventory::class, fn() => new BackupsInventory(
            $this->config->dataDir . '/' . BackupService::DIRECTORY,
        ));
    }

    /**
     * The enrichment half, on its own route (#693).
     *
     * Built with {@see BackupTransportFactory::forBrowsing()} rather than the
     * nightly transport: eight seconds and no retries, because somebody is
     * waiting. A call that does not answer inside that falls back to the
     * snapshot the nightly run left, and the response says which it is showing.
     */
    public function getRemoteLookup(): RemoteLookup
    {
        return $this->resolve(RemoteLookup::class, fn() => new RemoteLookup(
            new RemoteInventory($this->config->dataDir . '/' . BackupService::DIRECTORY),
            $this->logger,
            BackupTransportFactory::forBrowsing(
                $this->config->backupDsn,
                $this->config->backupRemoteSecret,
                new CurlHttpClient(),
                $this->logger,
            ),
        ));
    }

    public function getBackupsController(): BackupsController
    {
        return $this->resolve(BackupsController::class, fn() => new BackupsController(
            $this->getBackupsInventory(),
            $this->getRemoteLookup(),
            $this->config->dataDir . '/' . BackupService::DIRECTORY,
        ));
    }

    public function getBackupSchedule(): BackupSchedule
    {
        return $this->resolve(BackupSchedule::class, fn() => new BackupSchedule(
            $this->config->documentRoot,
            $this->config->appUrl,
            $this->config->dataDir . '/' . BackupService::DIRECTORY,
            $this->config->backupRecipientPublicKeys,
        ));
    }

    public function getBackupService(): BackupService
    {
        return $this->resolve(BackupService::class, fn() => new BackupService(
            new DatabaseDump($this->pdo),
            $this->getBackupKeyring(),
            $this->getLogger(),
            $this->config->dataDir . '/' . BackupService::DIRECTORY,
            $this->config->backupRecipientPublicKeys,
            BackupRetention::fromOverrides(
                $this->config->backupLocalRetentionDays,
                $this->config->backupLocalMaxBytes,
                $this->config->backupRemoteRetentionDays,
            ),
            $this->config->env,
            BackupTransportFactory::fromConfig(
                $this->config->backupDsn,
                $this->config->backupRemoteSecret,
                new CurlHttpClient(),
                $this->getLogger(),
            ),
            // The installation's own `config.php`, carried inside the archive.
            // Restoring the rows without it produces a database every admin is
            // locked out of: `security.totp_encryption_key` decrypts their TOTP
            // secrets and is not itself in the database (#692).
            new ConfigSnapshot(DataDirectory::configPathIn(
                $this->config->documentRoot,
                $this->config->dataDir
            )),
            // Its own monitor, deliberately not the mail one (ADR-0049): a
            // check that guards a legal announcement deadline must not go red
            // because a storage upload failed, or the operator learns to
            // ignore it. A separate HeartbeatPinger instance rather than the
            // shared one for the same reason — different URL, different job.
            new HeartbeatPinger(
                new CurlHttpClient(),
                $this->getLogger(),
                $this->config->backupHeartbeatUrl,
            ),
        ));
    }

    public function getBackupCronController(): BackupCronController
    {
        return $this->resolve(BackupCronController::class, fn() => new BackupCronController(
            $this->getBackupService(),
            $this->config,
            $this->getLogger(),
            $this->getMailConfigService(),
        ));
    }

    public function getCronController(): CronController
    {
        return $this->resolve(CronController::class, fn() => new CronController(
            $this->getDrainService(),
            $this->config,
            $this->getLogger(),
            $this->getPreDrainTasks(),
            $this->getMailConfigService(),
        ));
    }

    public function getInstanceConfigController(): InstanceConfigController
    {
        return $this->resolve(InstanceConfigController::class, fn() => new InstanceConfigController($this->getInstanceConfigService(), $this->getValidator()));
    }

    public function getCreditLimitConfigController(): CreditLimitConfigController
    {
        return $this->resolve(CreditLimitConfigController::class, fn() => new CreditLimitConfigController(
            $this->getCreditLimitConfigService(),
            $this->getValidator(),
        ));
    }

    /** The club policy a terminal caches, on GET /api/sync/config (ADR-0047). */
    public function getCreditLimitSyncController(): CreditLimitSyncController
    {
        return $this->resolve(CreditLimitSyncController::class, fn() => new CreditLimitSyncController(
            $this->getCreditLimitConfigService(),
        ));
    }

    public function getTerminalsAdminController(): TerminalsAdminController
    {
        return $this->resolve(TerminalsAdminController::class, fn() => new TerminalsAdminController(
            $this->getTerminalsService(),
            $this->getValidator(),
            $this->getStepUpAuthService(),
            $this->getDispenserFillService(),
        ));
    }

    public function getDispenserStatusController(): DispenserStatusController
    {
        return $this->resolve(
            DispenserStatusController::class,
            fn() => new DispenserStatusController($this->getDispenserStatusService()),
        );
    }

    /**
     * ADR-0057. The repository and a logger and nothing else: recording
     * telemetry must not be able to fail for a reason the caller would have to
     * handle, so it has no collaborator that can refuse.
     */
    public function getDispenserStatusService(): DispenserStatusService
    {
        return $this->resolve(
            DispenserStatusService::class,
            fn() => new DispenserStatusService($this->getTerminalsRepository(), $this->logger),
        );
    }

    /**
     * The hopper's fill estimate and the refill that resets it (#955,
     * ADR-0058). The repository and the audit service: the estimate is computed
     * from rows this backend already has, and the one write it makes is worth
     * an entry because it is the only record of the drift between the
     * arithmetic and a counted hopper.
     */
    public function getDispenserFillService(): DispenserFillService
    {
        return $this->resolve(
            DispenserFillService::class,
            fn() => new DispenserFillService($this->getTerminalsRepository(), $this->getAuditService()),
        );
    }

    public function getPairingController(): PairingController
    {
        return $this->resolve(PairingController::class, fn() => new PairingController($this->getPairingService()));
    }

    public function getReportsRepository(): ReportsRepository
    {
        return $this->resolve(ReportsRepository::class, fn() => new ReportsRepository($this->pdo));
    }

    public function getReportsService(): ReportsService
    {
        return $this->resolve(ReportsService::class, fn() => new ReportsService($this->getReportsRepository()));
    }

    public function getReportsAdminController(): ReportsAdminController
    {
        return $this->resolve(ReportsAdminController::class, fn() => new ReportsAdminController(
            $this->getReportsService(),
        ));
    }

    public function getBankCodesAdminController(): BankCodesAdminController
    {
        return $this->resolve(BankCodesAdminController::class, fn() => new BankCodesAdminController($this->getBankCodeService()));
    }

    public function getDashboardRepository(): DashboardRepository
    {
        return $this->resolve(DashboardRepository::class, fn() => new DashboardRepository($this->pdo));
    }

    public function getDashboardService(): DashboardService
    {
        return $this->resolve(DashboardService::class, fn() => new DashboardService(
            $this->getDashboardRepository(),
            $this->getMembersRepository(),
            $this->getTransactionsRepository(),
            $this->getSettlementsRepository(),
            $this->getTerminalsRepository(),
            $this->getEncryptionKeysRepository(),
            $this->getSepaConfigRepository(),
            $this->getTerminalAnomaliesRepository(),
            $this->getJugendschutzViolationsRepository(),
            $this->getCreditLimitConfigService(),
            $this->getNearLimitRepository(),
        ));
    }

    public function getJugendschutzViolationsRepository(): JugendschutzViolationsRepository
    {
        return $this->resolve(JugendschutzViolationsRepository::class, fn() => new JugendschutzViolationsRepository($this->pdo));
    }

    public function getJugendschutzViolationService(): JugendschutzViolationService
    {
        return $this->resolve(JugendschutzViolationService::class, fn() => new JugendschutzViolationService(
            $this->getJugendschutzViolationsRepository(),
            $this->getAuditService(),
        ));
    }

    public function getDashboardAdminController(): DashboardAdminController
    {
        return $this->resolve(DashboardAdminController::class, fn() => new DashboardAdminController(
            $this->getDashboardService(),
        ));
    }

    // --- Container interface for Slim ---

    public function has(string $id): bool
    {
        return isset(self::FQCN_MAP[$id]);
    }

    public function get(string $id): mixed
    {
        if (isset(self::FQCN_MAP[$id])) {
            $method = self::FQCN_MAP[$id];
            return $this->$method();
        }
        throw new \RuntimeException("Service not found: {$id}");
    }

    // --- Internal ---

    private function resolve(string $key, callable $factory): mixed
    {
        return $this->instances[$key] ??= $factory();
    }
}
