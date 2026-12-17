import { Module } from '@nestjs/common';
import { AuditService } from './audit/audit.service.js';
import { SupabaseAuthGuard } from './auth/auth.guard.js';
import { RateLimitGuard } from './auth/rate-limit.guard.js';
import { AvailabilityService } from './booking/availability.service.js';
import { BookingEngineService } from './booking/booking-engine.service.js';
import { LifecycleService } from './booking/lifecycle.service.js';
import { TicketsService } from './booking/tickets.service.js';
import { AgreementsService } from './commercial/agreements.service.js';
import { BillingService } from './commercial/billing.service.js';
import { DatabaseService } from './db/database.service.js';
import { HealthController } from './health.controller.js';
import { AnalyticsExportService } from './ops/analytics-export.service.js';
import { ContentConfigService } from './ops/content-config.service.js';
import { CrmOnboardingService } from './ops/crm-onboarding.service.js';
import { OffboardingPrivacyService } from './ops/offboarding-privacy.service.js';
import { AnalyticsPrivacyController } from './routes/analytics-privacy.controller.js';
import { AdminReadController } from './routes/admin-read.controller.js';
import { BookingController } from './routes/booking.controller.js';
import { CatalogueController } from './routes/catalogue.controller.js';
import { CommercialController } from './routes/commercial.controller.js';
import { DocumentsController } from './routes/documents.controller.js';
import { FinanceController } from './routes/finance.controller.js';
import { LifecycleController } from './routes/lifecycle.controller.js';
import { NotificationsController } from './routes/notifications.controller.js';
import { OpsCrmController } from './routes/ops-crm.controller.js';
import { PortalOnboardingController } from './routes/portal-onboarding.controller.js';
import { ProfileController } from './routes/profile.controller.js';
import { ProviderController } from './routes/provider.controller.js';
import { ProviderReadController } from './routes/provider-read.controller.js';
import { PublicDiscoveryController } from './routes/public-discovery.controller.js';
import { ReviewsController } from './routes/reviews.controller.js';
import { TrustController } from './routes/trust.controller.js';
import { VerificationController } from './routes/verification.controller.js';

@Module({
  controllers: [
    HealthController,
    ProfileController,
    ProviderController,
    ProviderReadController,
    DocumentsController,
    CatalogueController,
    VerificationController,
    PublicDiscoveryController,
    BookingController,
    LifecycleController,
    NotificationsController,
    ReviewsController,
    TrustController,
    CommercialController,
    FinanceController,
    OpsCrmController,
    PortalOnboardingController,
    AnalyticsPrivacyController,
    AdminReadController,
  ],
  providers: [
    DatabaseService,
    AuditService,
    SupabaseAuthGuard,
    RateLimitGuard,
    AvailabilityService,
    BookingEngineService,
    LifecycleService,
    TicketsService,
    AgreementsService,
    BillingService,
    CrmOnboardingService,
    ContentConfigService,
    OffboardingPrivacyService,
    AnalyticsExportService,
  ],
})
export class AppModule {}
