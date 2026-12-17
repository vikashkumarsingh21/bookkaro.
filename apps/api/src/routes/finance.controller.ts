import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  AllocateReceiptDto,
  IssueInvoiceDto,
  OpenBillingDisputeDto,
  RecordReceiptDto,
  RequestAdjustmentDto,
  ReverseAllocationDto,
  RunSubscriptionBillingDto,
} from '@bookkaro/contracts';
import { SupabaseAuthGuard, type RequestWithPrincipal } from '../auth/auth.guard.js';
import { BillingService } from '../commercial/billing.service.js';

function requireIdempotencyKey(key: string | undefined): string {
  if (!key || key.trim().length < 8) {
    throw new BadRequestException({
      code: 'IDEMPOTENCY_KEY_REQUIRED',
      message: 'Idempotency-Key header (>= 8 chars) is required.',
    });
  }
  return key.trim();
}

@Controller()
@UseGuards(SupabaseAuthGuard)
export class FinanceController {
  constructor(private readonly billing: BillingService) {}

  @Post('finance/billing-runs/subscription')
  runSubscriptionBilling(
    @Req() req: RequestWithPrincipal,
    @Body() dto: RunSubscriptionBillingDto,
  ) {
    return this.billing.runSubscriptionBilling(req.principal!, dto);
  }

  @Post('finance/billing-runs/commission')
  runCommissionBilling(
    @Req() req: RequestWithPrincipal,
    @Body() dto: RunSubscriptionBillingDto,
  ) {
    return this.billing.runCommissionBilling(req.principal!, dto);
  }

  @Post('admin/finance/invoices/:invoiceId/mark-paid')
  markInvoicePaid(
    @Req() req: RequestWithPrincipal,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.billing.markInvoicePaid(req.principal!, invoiceId, req.correlationId ?? 'unknown');
  }

  @Post('finance/invoices/:invoiceId/issue')
  issueInvoice(
    @Req() req: RequestWithPrincipal,
    @Param('invoiceId') invoiceId: string,
    @Body() dto: IssueInvoiceDto,
  ) {
    return this.billing.issueInvoice(req.principal!, invoiceId, dto);
  }

  @Get('finance/invoices/:invoiceId/document')
  renderInvoiceDocument(
    @Req() req: RequestWithPrincipal,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.billing.renderInvoiceDocument(req.principal!, invoiceId);
  }

  @Post('finance/receipts')
  recordReceipt(
    @Req() req: RequestWithPrincipal,
    @Body() dto: RecordReceiptDto,
  ) {
    return this.billing.recordReceipt(req.principal!, dto);
  }

  @Post('finance/receipts/:receiptId/allocate')
  allocateReceipt(
    @Req() req: RequestWithPrincipal,
    @Param('receiptId') receiptId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: AllocateReceiptDto,
  ) {
    return this.billing.allocateReceipt(
      req.principal!,
      receiptId,
      dto,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post('finance/allocations/:allocationId/reverse')
  reverseAllocation(
    @Req() req: RequestWithPrincipal,
    @Param('allocationId') allocationId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: ReverseAllocationDto,
  ) {
    return this.billing.reverseAllocation(
      req.principal!,
      allocationId,
      dto,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post('finance/adjustments/request')
  requestAdjustment(
    @Req() req: RequestWithPrincipal,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: RequestAdjustmentDto,
  ) {
    return this.billing.requestAdjustment(
      req.principal!,
      dto,
      requireIdempotencyKey(idempotencyKey),
    );
  }

  @Post('finance/adjustments/:adjustmentId/approve-post')
  approveAndPostAdjustment(
    @Req() req: RequestWithPrincipal,
    @Param('adjustmentId') adjustmentId: string,
    @Body() body: { expectedVersion: number },
  ) {
    return this.billing.approveAndPostAdjustment(req.principal!, adjustmentId, body.expectedVersion);
  }

  @Post('providers/:providerId/billing-disputes')
  openBillingDispute(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() dto: OpenBillingDisputeDto,
  ) {
    return this.billing.openBillingDispute(req.principal!, providerId, dto);
  }

  @Get('finance/reports/summary')
  getFinanceSummaryReport(
    @Req() req: RequestWithPrincipal,
    @Query('providerId') providerId?: string,
  ) {
    return this.billing.getFinanceSummaryReport(req.principal!, providerId);
  }
}
