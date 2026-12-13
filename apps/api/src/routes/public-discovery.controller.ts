import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import type { LaunchCategory, PublicSearchResultItem } from '@bookkaro/contracts';
import { validateRadiusKm } from '../catalogue/catalogue-validators.js';
import { DatabaseService } from '../db/database.service.js';

@Controller()
export class PublicDiscoveryController {
  constructor(private readonly db: DatabaseService) {}

  @Get('search/providers')
  async searchProviders(
    @Query('category') category?: LaunchCategory,
    @Query('city') city?: string,
    @Query('originLat') rawLat?: string,
    @Query('originLng') rawLng?: string,
    @Query('radiusKm') rawRadiusKm?: string,
    @Query('q') queryText?: string,
    @Query('limit') rawLimit?: string,
  ) {
    let radiusKm: number;
    try {
      radiusKm = validateRadiusKm(rawRadiusKm ? Number(rawRadiusKm) : undefined);
    } catch (err) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: err instanceof Error ? err.message : 'Invalid search radius.',
      });
    }

    const originLat = rawLat ? Number(rawLat) : null;
    const originLng = rawLng ? Number(rawLng) : null;
    const hasOriginCoords =
      originLat !== null &&
      originLng !== null &&
      Number.isFinite(originLat) &&
      Number.isFinite(originLng);

    const limit = Math.min(Math.max(Number(rawLimit ?? '20') || 20, 1), 50);
    const radiusMetres = radiusKm * 1000;

    const res = await this.db.query<{
      provider_id: string;
      branch_id: string;
      provider_ref: string;
      business_name: string;
      branch_name: string;
      primary_category: LaunchCategory;
      city: string;
      locality: string;
      verification_scope: { badgeLabel?: string } | null;
      distance_meters: number | null;
    }>(
      `SELECT
         pb.provider_id,
         pb.branch_id,
         pb.provider_ref,
         pb.business_name,
         pb.branch_name,
         pb.primary_category,
         pb.city,
         pb.locality,
         pb.verification_scope,
         CASE WHEN $1::double precision IS NOT NULL AND $2::double precision IS NOT NULL
           THEN ST_Distance(pb.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography)
           ELSE NULL
         END AS distance_meters
       FROM bookkaro_public.published_branches pb
       WHERE ($3::text IS NULL OR pb.primary_category = $3)
         AND ($4::text IS NULL OR pb.city ILIKE '%' || $4 || '%' OR pb.locality ILIKE '%' || $4 || '%')
         AND ($5::text IS NULL OR pb.business_name ILIKE '%' || $5 || '%' OR pb.locality ILIKE '%' || $5 || '%')
         AND (
           $1::double precision IS NULL OR $2::double precision IS NULL
           OR ST_DWithin(pb.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $6)
         )
       ORDER BY distance_meters ASC NULLS LAST, pb.provider_id ASC, pb.branch_id ASC
       LIMIT $7`,
      [
        hasOriginCoords ? originLat : null,
        hasOriginCoords ? originLng : null,
        category ?? null,
        city?.trim() || null,
        queryText?.trim() || null,
        radiusMetres,
        limit,
      ],
    );

    const items: PublicSearchResultItem[] = res.rows.map((row) => ({
      providerId: row.provider_id,
      branchId: row.branch_id,
      providerRef: row.provider_ref,
      businessName: row.business_name,
      branchName: row.branch_name,
      category: row.primary_category,
      city: row.city,
      locality: row.locality,
      distanceMeters: row.distance_meters !== null ? Math.round(row.distance_meters) : null,
      originLabel: city?.trim() || 'Patna, Bihar',
      verificationScopeLabel: row.verification_scope?.badgeLabel ?? null,
      startingPrice: null,
      priceKind: null,
      priceBasisLabel: 'See branch offerings for configured prices',
      reviewSummary: { count: 0, label: 'No reviews yet' },
      availabilityNote: 'Live slot/inventory availability opens in Milestone 4.',
    }));

    return {
      origin: city?.trim() || 'Patna, Bihar',
      radiusKm,
      items,
      nextCursor: null,
    };
  }

  @Get('providers/:providerId/branches/:branchId')
  async getPublicBranchDetail(
    @Param('providerId') providerId: string,
    @Param('branchId') branchId: string,
  ) {
    const res = await this.db.query(
      `SELECT provider_id, branch_id, provider_ref, business_name, branch_name,
              primary_category, verification_scope, city, locality, address,
              timezone, public_contact_phone
       FROM bookkaro_public.published_branches
       WHERE provider_id = $1 AND branch_id = $2`,
      [providerId, branchId],
    );

    if (res.rows.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Published branch not found.',
      });
    }

    return {
      branch: res.rows[0],
      reviewSummary: { count: 0, label: 'No reviews yet' },
      bookingEngineOperational: false,
    };
  }
}
