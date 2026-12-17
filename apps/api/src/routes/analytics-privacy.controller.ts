import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type {
  CreateExportJobDto,
  CreatePrivacyRequestDto,
} from '@bookkaro/contracts';
import { SupabaseAuthGuard, type RequestWithPrincipal } from '../auth/auth.guard.js';
import { AnalyticsExportService } from '../ops/analytics-export.service.js';
import { OffboardingPrivacyService } from '../ops/offboarding-privacy.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class AnalyticsPrivacyController {
  constructor(
    private readonly analytics: AnalyticsExportService,
    private readonly privacy: OffboardingPrivacyService,
  ) {}

  @Get('ops/analytics/metrics')
  getOperationalMetrics(
    @Req() req: RequestWithPrincipal,
    @Query('providerId') providerId?: string,
    @Query('branchId') branchId?: string,
    @Query('categoryCode') categoryCode?: string,
  ) {
    return this.analytics.getOperationalMetrics(req.principal!, {
      providerId,
      branchId,
      categoryCode,
    });
  }

  @Post('ops/exports')
  createExportJob(
    @Req() req: RequestWithPrincipal,
    @Body() dto: CreateExportJobDto,
  ) {
    return this.analytics.createExportJob(req.principal!, dto);
  }

  @Get('ops/exports/:exportId/download')
  downloadExport(
    @Req() req: RequestWithPrincipal,
    @Param('exportId', ParseUUIDPipe) exportId: string,
  ) {
    return this.analytics.downloadExport(req.principal!, exportId);
  }

  @Post('me/privacy-requests')
  submitPrivacyRequest(
    @Req() req: RequestWithPrincipal,
    @Body() dto: CreatePrivacyRequestDto,
  ) {
    return this.privacy.submitPrivacyRequest(req.principal!, dto);
  }

  @Get('me/saved-providers')
  listSavedProviders(@Req() req: RequestWithPrincipal) {
    return this.privacy.listSavedProviders(req.principal!);
  }

  @Put('me/saved-providers/:providerId')
  toggleSavedProvider(
    @Req() req: RequestWithPrincipal,
    @Param('providerId', ParseUUIDPipe) providerId: string,
    @Body() body: { saved: boolean },
  ) {
    return this.privacy.toggleSavedProvider(req.principal!, providerId, Boolean(body.saved));
  }
}
