import { createHash } from 'node:crypto';
import {
  ServiceUnavailableException,
  ConflictException,
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import type { CreateDocumentUploadIntentDto } from '@bookkaro/contracts';
import { AuditService } from '../audit/audit.service.js';
import {
  authorizeOrThrow,
  SupabaseAuthGuard,
  type RequestWithPrincipal,
} from '../auth/auth.guard.js';
import { loadApiConfig } from '../config.js';
import { DatabaseService } from '../db/database.service.js';
import {
  buildOpaquePrivateObjectKey,
  validateDocumentUploadMeta,
  verifyMagicBytes,
  type AllowedDocMime,
} from '../storage/file-validation.js';

@Controller()
@UseGuards(SupabaseAuthGuard)
export class DocumentsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Post('providers/:providerId/documents/upload-intent')
  async createUploadIntent(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Body() body: CreateDocumentUploadIntentDto,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_UPLOAD', {
      providerId,
      branchId: body?.branchId ?? null,
    });

    let validMime: AllowedDocMime;
    try {
      validMime = validateDocumentUploadMeta(body.mimeType, body.byteSize);
    } catch (error) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: error instanceof Error ? error.message : 'Invalid document upload metadata.',
      });
    }

    const objectKey = buildOpaquePrivateObjectKey(providerId, validMime);

    const doc = await this.db.withTransaction(async (client) => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO bookkaro.provider_documents (
           provider_id, branch_id, document_purpose, private_object_key,
           mime_type, byte_size, upload_status, review_status, uploaded_by
         ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING_UPLOAD', 'PENDING_REVIEW', $7)
         RETURNING id`,
        [
          providerId,
          body.branchId ?? null,
          body.documentPurpose,
          objectKey,
          validMime,
          body.byteSize,
          principal.userId,
        ],
      );

      await this.audit.record(
        {
          actorId: principal.userId,
          actorRole: matchedRole,
          providerId,
          action: 'DOCUMENT_UPLOAD_INTENT_CREATED',
          targetType: 'provider_documents',
          targetId: res.rows[0]!.id,
          correlationId: req.correlationId ?? 'unknown',
          redactedAfter: { documentPurpose: body.documentPurpose, uploadStatus: 'PENDING_UPLOAD' },
        },
        client,
      );

      return res.rows[0]!;
    });

    const config = loadApiConfig();
    let signedUploadUrl: string | null = null;
    if (config.supabaseUrl && config.supabaseServiceRoleKey) {
      const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey);
      const signed = await supabase.storage
        .from(config.privateEvidenceBucket)
        .createSignedUploadUrl(objectKey);
      signedUploadUrl = signed.data?.signedUrl ?? null;
    }

    if (!signedUploadUrl) throw new ServiceUnavailableException('Private upload unavailable.');
    return {
      documentId: doc.id,
      objectKey,
      signedUploadUrl,
    };
  }

  @Post('providers/:providerId/documents/:docId/complete')
  async completeUpload(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('docId') docId: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_UPLOAD', { providerId });

    const existing = await this.db.query<{
      id: string;
      mime_type: AllowedDocMime;
      byte_size: string;
      upload_status: string;
      private_object_key: string;
    }>(
      `SELECT id, mime_type, byte_size, upload_status, private_object_key
       FROM bookkaro.provider_documents
       WHERE id = $1 AND provider_id = $2`,
      [docId, providerId],
    );

    if (existing.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
    }

    const doc = existing.rows[0]!;
    if (doc.upload_status !== 'PENDING_UPLOAD')
      throw new ConflictException('Upload has already been processed.');
    const config = loadApiConfig();
    if (!config.supabaseUrl || !config.supabaseServiceRoleKey)
      throw new ServiceUnavailableException('Private storage unavailable.');
    const storage = createClient(config.supabaseUrl, config.supabaseServiceRoleKey).storage;
    const { data, error } = await storage
      .from(config.privateEvidenceBucket)
      .download(doc.private_object_key);
    if (error || !data)
      throw new BadRequestException('Upload could not be verified in private storage.');
    const bytes = Buffer.from(await data.arrayBuffer());
    const signatureValid =
      bytes.length === Number(doc.byte_size) &&
      verifyMagicBytes(doc.mime_type, bytes.subarray(0, 16).toString('base64'));

    if (!signatureValid) {
      await this.db.query(
        `UPDATE bookkaro.provider_documents
         SET upload_status = 'QUARANTINED', updated_at = now()
         WHERE id = $1 AND provider_id = $2`,
        [docId, providerId],
      );
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'File signature does not match declared MIME type; upload quarantined.',
      });
    }

    await this.db.query(
      `UPDATE bookkaro.provider_documents
       SET upload_status = 'UPLOADED_UNVERIFIED', sha256_hex = $3, updated_at = now()
       WHERE id = $1 AND provider_id = $2`,
      [docId, providerId, createHash('sha256').update(bytes).digest('hex')],
    );

    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      providerId,
      action: 'DOCUMENT_UPLOAD_COMPLETED',
      targetType: 'provider_documents',
      targetId: docId,
      correlationId: req.correlationId ?? 'unknown',
    });

    return {
      documentId: docId,
      uploadStatus: 'UPLOADED_UNVERIFIED',
      reviewStatus: 'PENDING_REVIEW',
    };
  }

  @Get('providers/:providerId/documents/:docId/download')
  async getDocumentDownload(
    @Req() req: RequestWithPrincipal,
    @Param('providerId') providerId: string,
    @Param('docId') docId: string,
  ) {
    const principal = req.principal!;
    const matchedRole = authorizeOrThrow(principal, 'DOCUMENT_DOWNLOAD', { providerId });

    const res = await this.db.query<{
      id: string;
      private_object_key: string;
      upload_status: string;
      review_status: string;
    }>(
      `SELECT id, private_object_key, upload_status, review_status
       FROM bookkaro.provider_documents
       WHERE id = $1 AND provider_id = $2`,
      [docId, providerId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
    }

    const doc = res.rows[0]!;
    const config = loadApiConfig();
    if (doc.upload_status !== 'UPLOADED_UNVERIFIED' && doc.upload_status !== 'VALIDATED')
      throw new ConflictException('Document unavailable for download.');
    let signedUrl: string | null = null;
    if (config.supabaseUrl && config.supabaseServiceRoleKey) {
      const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey);
      const signed = await supabase.storage
        .from(config.privateEvidenceBucket)
        .createSignedUrl(doc.private_object_key, 300);
      signedUrl = signed.data?.signedUrl ?? null;
    }

    if (!signedUrl) throw new ServiceUnavailableException('Private download unavailable.');
    await this.audit.record({
      actorId: principal.userId,
      actorRole: matchedRole,
      providerId,
      action: 'PRIVATE_DOCUMENT_ACCESSED',
      targetType: 'provider_documents',
      targetId: docId,
      correlationId: req.correlationId ?? 'unknown',
    });

    return {
      documentId: doc.id,
      signedUrl,
      expiresInSeconds: 300,
    };
  }

  @Get('audit-events')
  async listAuditEvents(
    @Req() req: RequestWithPrincipal,
    @Query('providerId') providerId?: string,
  ) {
    const principal = req.principal!;
    authorizeOrThrow(principal, 'AUDIT_READ', { providerId });

    const res = providerId
      ? await this.db.query(
          `SELECT id, actor_id, actor_role, provider_id, action, target_type, target_id, correlation_id, occurred_at
           FROM bookkaro.audit_events
           WHERE provider_id = $1
           ORDER BY occurred_at DESC
           LIMIT 50`,
          [providerId],
        )
      : await this.db.query(
          `SELECT id, actor_id, actor_role, provider_id, action, target_type, target_id, correlation_id, occurred_at
           FROM bookkaro.audit_events
           ORDER BY occurred_at DESC
           LIMIT 50`,
        );

    return { events: res.rows };
  }
}
