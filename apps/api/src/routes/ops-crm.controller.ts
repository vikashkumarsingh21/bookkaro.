import { Body, Controller, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type {
  CreateEditorialDto,
  CreateLeadDto,
  FinalizeOffboardingDto,
  StartOffboardingDto,
  UpdateLeadStageDto,
} from '@bookkaro/contracts';
import { SupabaseAuthGuard, type RequestWithPrincipal } from '../auth/auth.guard.js';
import { ContentConfigService } from '../ops/content-config.service.js';
import { CrmOnboardingService } from '../ops/crm-onboarding.service.js';
import { OffboardingPrivacyService } from '../ops/offboarding-privacy.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class OpsCrmController {
  constructor(
    private readonly crm: CrmOnboardingService,
    private readonly contentConfig: ContentConfigService,
    private readonly offboarding: OffboardingPrivacyService,
  ) {}

  @Post('ops/crm/leads')
  createOrGetLead(
    @Req() req: RequestWithPrincipal,
    @Body() dto: CreateLeadDto,
  ) {
    return this.crm.createOrGetLead(req.principal!, dto);
  }

  @Patch('ops/crm/leads/:leadId/stage')
  updateLeadStage(
    @Req() req: RequestWithPrincipal,
    @Param('leadId') leadId: string,
    @Body() dto: UpdateLeadStageDto,
  ) {
    return this.crm.updateLeadStage(req.principal!, leadId, dto);
  }

  @Post('ops/crm/leads/:leadId/convert')
  convertLeadToProvider(
    @Req() req: RequestWithPrincipal,
    @Param('leadId') leadId: string,
  ) {
    return this.crm.convertLeadToProvider(req.principal!, leadId);
  }

  @Patch('ops/config/locations/:locationId')
  setLocationActive(
    @Req() req: RequestWithPrincipal,
    @Param('locationId') locationId: string,
    @Body() body: { isActive: boolean; expectedVersion: number },
  ) {
    return this.contentConfig.setLocationActive(
      req.principal!,
      locationId,
      body.isActive,
      body.expectedVersion,
    );
  }

  @Post('ops/content')
  createEditorialDraft(
    @Req() req: RequestWithPrincipal,
    @Body() dto: CreateEditorialDto,
  ) {
    return this.contentConfig.createEditorialDraft(req.principal!, dto);
  }

  @Post('ops/content/:contentId/publish')
  publishEditorialContent(
    @Req() req: RequestWithPrincipal,
    @Param('contentId') contentId: string,
  ) {
    return this.contentConfig.publishEditorialContent(req.principal!, contentId);
  }

  @Post('providers/:providerId/offboarding/initiate')
  initiateOffboarding(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() dto: StartOffboardingDto,
  ) {
    return this.offboarding.initiateOffboarding(req.principal!, providerId, dto);
  }

  @Post('ops/offboarding/:offboardingId/finalize')
  finalizeOffboarding(
    @Req() req: RequestWithPrincipal,
    @Param('offboardingId') offboardingId: string,
    @Body() dto: FinalizeOffboardingDto,
  ) {
    return this.offboarding.finalizeOffboarding(req.principal!, offboardingId, dto);
  }
}
