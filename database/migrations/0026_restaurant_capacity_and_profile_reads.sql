-- Every physical restaurant table participates in the same range exclusion as manual blocks.
INSERT INTO bookkaro.capacity_units (id, provider_id, branch_id, kind, label, status)
SELECT id, provider_id, branch_id, 'TABLE', label, status FROM bookkaro.restaurant_tables
ON CONFLICT (id) DO NOTHING;

CREATE FUNCTION bookkaro.sync_restaurant_capacity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO bookkaro.capacity_units (id, provider_id, branch_id, kind, label, status)
  VALUES (NEW.id, NEW.provider_id, NEW.branch_id, 'TABLE', NEW.label, NEW.status)
  ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, status = EXCLUDED.status;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_restaurant_capacity
AFTER INSERT OR UPDATE OF label, status ON bookkaro.restaurant_tables
FOR EACH ROW EXECUTE FUNCTION bookkaro.sync_restaurant_capacity();

-- The existing own-profile SELECT policy also needs a table privilege.
GRANT SELECT ON bookkaro.profiles TO authenticated;

-- Server-side projection shared by public review and transactional request validation.
CREATE VIEW bookkaro.booking_offers AS
WITH offerings AS (
  SELECT t.id, t.branch_id, t.provider_id, 'HOTEL_STAY' AS category, t.name AS label,
         t.policy_version_id, r.id AS rate_id, r.nightly_rate_minor AS amount_minor,
         jsonb_build_object('dateOverrides',r.date_overrides,'minNights',r.stay_restrictions->'minNights',
           'maxNights',r.stay_restrictions->'maxNights','checkIn',r.check_in_time,'checkOut',r.check_out_time,
           'maxAdults',t.max_adults,'maxChildren',t.max_children,'tax',r.tax_disclosure_json->>'rateDisclosure') AS details
  FROM bookkaro.hotel_room_types t
  JOIN LATERAL (SELECT * FROM bookkaro.hotel_rate_plan_versions WHERE room_type_id=t.id
    AND status='PUBLISHED' ORDER BY version DESC LIMIT 1) r ON true WHERE t.status='ACTIVE'
  UNION ALL
  SELECT id, branch_id, provider_id, 'RESTAURANT_TABLE', label, policy_version_id, NULL, reservation_charge_minor,
         jsonb_build_object('start',window_start,'end',window_end,'duration',duration_minutes,'turnover',turnover_minutes,
           'minParty',min_party_size,'maxParty',max_party_size,'minSpend',min_spend_minor::text,'exceptions',date_exceptions)
  FROM bookkaro.restaurant_session_rules WHERE status='ACTIVE'
  UNION ALL
  SELECT id, branch_id, provider_id, category_code, name, policy_version_id, NULL, price_minor,
         jsonb_build_object('duration',duration_minutes,'before',buffer_before_minutes,'after',buffer_after_minutes,'priceKind',price_kind)
  FROM bookkaro.services WHERE status='ACTIVE' AND category_code='SALON_APPOINTMENT'
)
SELECT o.*, f.version AS form_version, p.terms_json AS terms
FROM offerings o
JOIN bookkaro_public.published_branches b ON b.branch_id=o.branch_id AND b.primary_category=o.category
JOIN bookkaro.policy_versions p ON p.id=o.policy_version_id AND p.provider_id=o.provider_id
  AND (p.branch_id IS NULL OR p.branch_id=o.branch_id) AND p.category_code=o.category AND p.status='PUBLISHED'
  AND (p.effective_range IS NULL OR p.effective_range @> now())
JOIN LATERAL (SELECT version FROM bookkaro.category_form_versions WHERE category_code=o.category
  AND status='PUBLISHED' ORDER BY version DESC LIMIT 1) f ON true;
