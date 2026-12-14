import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { BranchAvailabilityResponse, LaunchCategory } from '@bookkaro/contracts';
import { enumerateStayDates } from '../catalogue/catalogue-validators.js';
import { DatabaseService } from '../db/database.service.js';

@Injectable()
export class AvailabilityService {
  constructor(private readonly db: DatabaseService) {}

  async getBranchAvailability(params: {
    branchId: string;
    checkInDate?: string;
    checkOutDate?: string;
    roomCount?: number;
    date?: string;
    partySize?: number;
    serviceId?: string;
  }): Promise<BranchAvailabilityResponse> {
    const branchRes = await this.db.query<{
      branch_id: string;
      primary_category: LaunchCategory;
      timezone: string;
    }>(
      `SELECT branch_id, primary_category, timezone
       FROM bookkaro_public.published_branches
       WHERE branch_id = $1`,
      [params.branchId],
    );

    if (branchRes.rows.length === 0) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Published branch not found.',
      });
    }

    const branch = branchRes.rows[0]!;
    const nowIso = new Date().toISOString();

    if (branch.primary_category === 'HOTEL_STAY') {
      if (!params.checkInDate || !params.checkOutDate) {
        throw new BadRequestException({
          code: 'VALIDATION_FAILED',
          message: 'checkInDate and checkOutDate are required for hotel availability.',
        });
      }
      let dates: string[];
      try {
        dates = enumerateStayDates(params.checkInDate, params.checkOutDate);
      } catch {
        throw new BadRequestException('Invalid stay dates.');
      }
      const roomCount = params.roomCount ?? 1;

      if (!Number.isSafeInteger(roomCount) || roomCount < 1)
        throw new BadRequestException('Invalid room count.');
      const roomsRes = await this.db.query<{
        id: string;
        name: string;
        min_remaining: number | null;
        configured_nights: string;
      }>(
        `SELECT
           rt.id,
           rt.name,
           MIN(inv.total_units - inv.allocated_units) AS min_remaining,
           COUNT(inv.stay_date)::text AS configured_nights
         FROM bookkaro.hotel_room_types rt
         LEFT JOIN bookkaro.hotel_nightly_inventory inv
           ON inv.room_type_id = rt.id AND inv.stay_date = ANY($2::date[])
         WHERE rt.branch_id = $1 AND rt.status = 'ACTIVE'
         GROUP BY rt.id, rt.name`,
        [params.branchId, dates],
      );

      const options = roomsRes.rows
        .filter(
          (r) =>
            Number(r.configured_nights) === dates.length &&
            r.min_remaining !== null &&
            r.min_remaining >= roomCount,
        )
        .map((r) => ({
          id: r.id,
          label: r.name,
          remainingUnits: r.min_remaining ?? 0,
        }));

      return {
        branchId: branch.branch_id,
        category: 'HOTEL_STAY',
        branchTimezone: branch.timezone,
        availabilityAsOfUtc: nowIso,
        advisoryOnly: true,
        available: options.length > 0,
        options,
      };
    }

    if (branch.primary_category === 'RESTAURANT_TABLE') {
      const partySize = params.partySize ?? 2;
      if (!Number.isSafeInteger(partySize) || partySize < 1)
        throw new BadRequestException('Invalid party size.');
      const sessionsRes = await this.db.query<{
        id: string;
        label: string;
        fitting_tables: string;
      }>(
        `SELECT
           s.id,
           s.label,
           COUNT(t.id)::text AS fitting_tables
         FROM bookkaro.restaurant_session_rules s
         JOIN bookkaro.restaurant_session_table_eligibility e
           ON e.session_rule_id = s.id AND e.enabled = true
         JOIN bookkaro.restaurant_tables t
           ON t.id = e.table_id AND t.status = 'ACTIVE' AND t.seating_capacity >= $2
         WHERE s.branch_id = $1
           AND s.status = 'ACTIVE'
           AND $2 BETWEEN s.min_party_size AND s.max_party_size
         GROUP BY s.id, s.label`,
        [params.branchId, partySize],
      );

      const options = sessionsRes.rows
        .filter((s) => Number(s.fitting_tables) > 0)
        .map((s) => ({
          id: s.id,
          label: s.label,
          remainingUnits: Number(s.fitting_tables),
        }));

      return {
        branchId: branch.branch_id,
        category: 'RESTAURANT_TABLE',
        branchTimezone: branch.timezone,
        availabilityAsOfUtc: nowIso,
        advisoryOnly: true,
        available: options.length > 0,
        options,
      };
    }

    // SALON_APPOINTMENT
    const staffRes = await this.db.query<{ id: string; label: string }>(
      `SELECT cu.id, cu.label
       FROM bookkaro.capacity_units cu
       JOIN bookkaro.service_unit_eligibility e
         ON e.capacity_unit_id = cu.id AND e.enabled = true
       WHERE cu.branch_id = $1
         AND cu.kind = 'STAFF'
         AND cu.status = 'ACTIVE'
         AND ($2::uuid IS NULL OR e.service_id = $2)`,
      [params.branchId, params.serviceId ?? null],
    );

    return {
      branchId: branch.branch_id,
      category: 'SALON_APPOINTMENT',
      branchTimezone: branch.timezone,
      availabilityAsOfUtc: nowIso,
      advisoryOnly: true,
      available: staffRes.rows.length > 0,
      options: staffRes.rows.map((s) => ({ id: s.id, label: s.label })),
    };
  }
}
