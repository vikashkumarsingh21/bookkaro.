import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import type {
  AcceptAgreementDto,
  CreatePlanDraftDto,
} from '@bookkaro/contracts';
import { SupabaseAuthGuard, type RequestWithPrincipal } from '../auth/auth.guard.js';
import { AgreementsService } from '../commercial/agreements.service.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class CommercialController {
  constructor(private readonly agreements: AgreementsService) {}

  @Post('commercial/plans')
  createPlanDraft(
    @Req() req: RequestWithPrincipal,
    @Body() dto: CreatePlanDraftDto,
  ) {
    return this.agreements.createPlanDraft(req.principal!, dto);
  }

  @Post('commercial/plans/:planVersionId/publish')
  publishPlanVersion(
    @Req() req: RequestWithPrincipal,
    @Param('planVersionId') planVersionId: string,
  ) {
    return this.agreements.publishPlanVersion(req.principal!, planVersionId);
  }

  @Post('providers/:providerId/agreements/accept')
  acceptAgreement(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() dto: AcceptAgreementDto,
  ) {
    return this.agreements.acceptAgreement(req.principal!, providerId, dto);
  }

  @Post('providers/:providerId/agreements/:agreementId/activate')
  activateAgreement(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('agreementId') agreementId: string,
    @Body() body: { expectedVersion: number },
  ) {
    return this.agreements.activateAgreement(
      req.principal!,
      providerId,
      agreementId,
      body.expectedVersion,
    );
  }
}
