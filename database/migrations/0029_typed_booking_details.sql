-- 0029_typed_booking_details.sql
-- SRS v1.1 §10.3: Typed detail tables for HOTEL_STAY and RESTAURANT_TABLE bookings.

CREATE TABLE IF NOT EXISTS bookkaro.hotel_stay_details (
  booking_id uuid PRIMARY KEY,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  room_count integer NOT NULL CHECK (room_count >= 1),
  adults integer NOT NULL CHECK (adults >= 1),
  children integer NOT NULL DEFAULT 0 CHECK (children >= 0),
  check_in_date date NOT NULL,
  check_out_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out_date > check_in_date),
  CONSTRAINT fk_hsd_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id) ON DELETE CASCADE,
  CONSTRAINT fk_hsd_room_type_scoped
    FOREIGN KEY (room_type_id, provider_id, branch_id)
    REFERENCES bookkaro.hotel_room_types(id, provider_id, branch_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS bookkaro.restaurant_booking_details (
  booking_id uuid PRIMARY KEY,
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  session_rule_id uuid NOT NULL,
  party_size integer NOT NULL CHECK (party_size >= 1),
  seating_preference text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_rbd_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id) ON DELETE CASCADE,
  CONSTRAINT fk_rbd_session_scoped
    FOREIGN KEY (session_rule_id, provider_id, branch_id)
    REFERENCES bookkaro.restaurant_session_rules(id, provider_id, branch_id) ON DELETE RESTRICT
);

ALTER TABLE bookkaro.hotel_stay_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.restaurant_booking_details ENABLE ROW LEVEL SECURITY;
