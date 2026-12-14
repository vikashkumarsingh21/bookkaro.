import type { PoolClient } from 'pg';
import type { LaunchCategory } from '@bookkaro/contracts';

export async function eligibleUnits(
  client: PoolClient,
  category: LaunchCategory,
  branchId: string,
  selection: Record<string, unknown>,
  from: Date,
  until: Date,
) {
  if (category === 'RESTAURANT_TABLE') {
    return client.query<{ id: string }>(
      `SELECT t.id FROM bookkaro.restaurant_tables t
      JOIN bookkaro.restaurant_session_table_eligibility e ON e.table_id=t.id AND e.enabled
      WHERE e.session_rule_id=$1 AND t.branch_id=$2 AND t.status='ACTIVE' AND t.seating_capacity >= $3
      ORDER BY t.seating_capacity,t.id`,
      [selection.sessionId, branchId, selection.partySize],
    );
  }
  // Resolve rules in the branch's local calendar, including overnight shifts starting the previous day.
  return client.query<{ id: string }>(
    `WITH units AS (
    SELECT u.id,b.timezone FROM bookkaro.capacity_units u JOIN bookkaro.branches b ON b.id=u.branch_id
    JOIN bookkaro.service_unit_eligibility e ON e.capacity_unit_id=u.id AND e.enabled
    WHERE u.branch_id=$2 AND e.service_id=$1 AND u.kind='STAFF' AND u.status='ACTIVE'
  ), windows AS (
    SELECT u.id,r.rule_kind,r.exception_date, d.day::date AS local_day,
      tstzrange((d.day::date+COALESCE(r.local_start,time '00:00')) AT TIME ZONE u.timezone,
        ((d.day::date + CASE WHEN r.local_end IS NULL OR r.local_end<=r.local_start THEN 1 ELSE 0 END)
          + COALESCE(r.local_end,time '00:00')) AT TIME ZONE u.timezone,'[)') AS span,
      r.local_start IS NOT NULL AND r.local_end IS NOT NULL AS timed
    FROM units u JOIN bookkaro.calendar_rules r ON r.branch_id=$2 AND (r.capacity_unit_id=u.id OR r.capacity_unit_id IS NULL)
    CROSS JOIN LATERAL generate_series((($3::timestamptz AT TIME ZONE u.timezone)::date-1)::timestamp,
      (($4::timestamptz AT TIME ZONE u.timezone)::date)::timestamp,interval '1 day') d(day)
    WHERE r.exception_date=d.day::date OR (r.exception_date IS NULL AND
      (r.weekly_local_rule IS NULL OR r.weekly_local_rule->>'weekday'=extract(dow from d.day)::int::text OR
       (r.weekly_local_rule->'weekdays') @> jsonb_build_array(extract(dow from d.day)::int)))
  )
  SELECT u.id FROM units u WHERE EXISTS (
    SELECT 1 FROM windows w WHERE w.id=u.id AND w.timed AND w.span @> tstzrange($3,$4,'[)')
      AND (w.rule_kind='DATE_EXCEPTION' OR (w.rule_kind='WEEKLY_SHIFT' AND NOT EXISTS
        (SELECT 1 FROM windows x WHERE x.id=u.id AND x.rule_kind='DATE_EXCEPTION' AND x.local_day=w.local_day))))
    AND NOT EXISTS (SELECT 1 FROM windows w WHERE w.id=u.id AND w.span && tstzrange($3,$4,'[)')
      AND (w.rule_kind IN ('BREAK','CLOSURE','STAFF_LEAVE') OR (w.rule_kind='DATE_EXCEPTION' AND NOT w.timed)))
  ORDER BY u.id`,
    [selection.serviceId, branchId, from, until],
  );
}
