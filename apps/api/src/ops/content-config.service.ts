import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  sanitizeRichTextHtml,
  type AuthenticatedPrincipal,
  type CreateEditorialDto,
} from '@bookkaro/contracts';
import { authorizeOrThrow } from '../auth/auth.guard.js';
import { DatabaseService } from '../db/database.service.js';

const LAUNCH_CATEGORIES = new Set(['HOTEL_STAY', 'RESTAURANT_TABLE', 'SALON_APPOINTMENT']);

@Injectable()
export class ContentConfigService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Prevents enabling an unimplemented 4th booking strategy via toggle or JSON config.
   */
  assertLaunchCategoryOnly(categoryCode: string): void {
    if (!LAUNCH_CATEGORIES.has(categoryCode)) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_CATEGORY',
        message: `Category "${categoryCode}" is deferred and cannot be enabled in this release.`,
      });
    }
  }

  /**
   * Enforces exact-revision verification binding: a stale reviewer cannot approve
   * a newer document revision they did not inspect.
   */
  assertExactVerificationRevision(
    submittedRevision: number,
    reviewedRevision: number,
  ): void {
    if (submittedRevision !== reviewedRevision) {
      throw new ConflictException({
        code: 'VERIFICATION_REVISION_MISMATCH',
        message: `Reviewer inspected revision ${String(reviewedRevision)}, but current submission is revision ${String(submittedRevision)}.`,
      });
    }
  }

  async setLocationActive(
    principal: AuthenticatedPrincipal,
    locationId: string,
    isActive: boolean,
    expectedVersion: number,
  ) {
    authorizeOrThrow(principal, 'CONFIG_MANAGE');

    const res = await this.db.query(
      `UPDATE bookkaro.supported_locations
       SET is_active = $2, version = version + 1
       WHERE id = $1 AND version = $3
       RETURNING id, city_code, locality, is_active, version`,
      [locationId, isActive, expectedVersion],
    );
    if (res.rows.length === 0) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: 'Location not found or version mismatch.',
      });
    }
    return res.rows[0];
  }

  async createEditorialDraft(principal: AuthenticatedPrincipal, dto: CreateEditorialDto) {
    authorizeOrThrow(principal, 'CONTENT_MANAGE');
    if (!dto.slug?.trim() || !dto.title?.trim() || !dto.body?.trim()) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'slug, title, and body are required.',
      });
    }
    if (dto.contentKind === 'PROMOTION' && !dto.conditionsDisclosure?.trim()) {
      throw new BadRequestException({
        code: 'PROMOTION_DISCLOSURE_REQUIRED',
        message: 'Promotional content must disclose conditions and validity.',
      });
    }

    const sanitizedBody = sanitizeRichTextHtml(dto.body);
    const contentRef = `CNT-${randomBytes(4).toString('hex').toUpperCase()}`;

    const res = await this.db.query(
      `WITH next_rev AS (
         SELECT COALESCE(MAX(revision), 0) + 1 AS r
         FROM bookkaro.editorial_content
         WHERE slug = $1 AND locale = $2
       )
       INSERT INTO bookkaro.editorial_content (
         content_ref, slug, content_kind, locale, title, sanitized_body,
         conditions_disclosure, valid_from, valid_until, status, revision, author_id
       )
       SELECT $3, $1, $4, $2, $5, $6, $7, $8::timestamptz, $9::timestamptz, 'DRAFT', next_rev.r, $10
       FROM next_rev
       RETURNING id, content_ref, slug, locale, status, revision`,
      [
        dto.slug.trim(),
        dto.locale,
        contentRef,
        dto.contentKind,
        dto.title.trim(),
        sanitizedBody,
        dto.conditionsDisclosure ?? null,
        dto.validFromIso ?? null,
        dto.validUntilIso ?? null,
        principal.userId,
      ],
    );
    return res.rows[0];
  }

  async publishEditorialContent(principal: AuthenticatedPrincipal, contentId: string) {
    authorizeOrThrow(principal, 'CONTENT_PUBLISH');
    const res = await this.db.query(
      `UPDATE bookkaro.editorial_content
       SET status = 'PUBLISHED', reviewer_id = $2, published_at = now(), updated_at = now()
       WHERE id = $1 AND status IN ('DRAFT', 'REVIEW')
       RETURNING id, content_ref, slug, status, revision, published_at`,
      [contentId, principal.userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Editorial draft not found or already published.',
      });
    }
    return res.rows[0];
  }
}
