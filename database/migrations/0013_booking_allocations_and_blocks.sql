-- 0013_booking_allocations_and_blocks.sql
-- Milestone 4: Category-appropriate inventory allocations and manual blocks.

CREATE TABLE IF NOT EXISTS bookkaro.manual_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  block_ref text NOT NULL UNIQUE,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  category_code text NOT NULL REFERENCES bookkaro.categories(code),
  reason text NOT NULL,
  created_by uuid NOT NULL REFERENCES bookkaro.profiles(id),
  released_at timestamptz NULL,
  released_by uuid NULL REFERENCES bookkaro.profiles(id),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_block_branch_provider
    FOREIGN KEY (branch_id, provider_id) REFERENCES bookkaro.branches(id, provider_id),
  UNIQUE (id, provider_id, branch_id)
);

-- Hotel nightly allocations: allows multiple nightly rows per hotel booking.
CREATE TABLE IF NOT EXISTS bookkaro.hotel_nightly_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  room_type_id uuid NOT NULL,
  stay_date date NOT NULL,
  booking_id uuid NULL,
  manual_block_id uuid NULL,
  units integer NOT NULL CHECK (units >= 1),
  released_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_hna_room_scoped
    FOREIGN KEY (room_type_id, provider_id, branch_id)
    REFERENCES bookkaro.hotel_room_types(id, provider_id, branch_id),
  CONSTRAINT fk_hna_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id),
  CONSTRAINT fk_hna_block_scoped
    FOREIGN KEY (manual_block_id, provider_id, branch_id)
    REFERENCES bookkaro.manual_blocks(id, provider_id, branch_id),
  CONSTRAINT chk_hna_owner_xor CHECK (
    (booking_id IS NOT NULL AND manual_block_id IS NULL) OR
    (booking_id IS NULL AND manual_block_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_hna_active_lookup
  ON bookkaro.hotel_nightly_allocations (room_type_id, stay_date)
  WHERE released_at IS NULL;

-- Restaurant & Salon interval allocations: finite half-open [start, end) ranges with btree_gist exclusion.
CREATE TABLE IF NOT EXISTS bookkaro.resource_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  capacity_unit_id uuid NOT NULL,
  booking_id uuid NULL,
  manual_block_id uuid NULL,
  occupied_range tstzrange NOT NULL,
  released_at timestamptz NULL,
  reason text NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_rr_unit_scoped
    FOREIGN KEY (capacity_unit_id, provider_id, branch_id)
    REFERENCES bookkaro.capacity_units(id, provider_id, branch_id),
  CONSTRAINT fk_rr_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id),
  CONSTRAINT fk_rr_block_scoped
    FOREIGN KEY (manual_block_id, provider_id, branch_id)
    REFERENCES bookkaro.manual_blocks(id, provider_id, branch_id),
  CONSTRAINT chk_rr_nonempty_half_open CHECK (
    NOT isempty(occupied_range) AND lower_inc(occupied_range) AND NOT upper_inc(occupied_range)
  ),
  CONSTRAINT chk_rr_owner_xor CHECK (
    (booking_id IS NOT NULL AND manual_block_id IS NULL) OR
    (booking_id IS NULL AND manual_block_id IS NOT NULL)
  ),
  EXCLUDE USING gist (capacity_unit_id WITH =, occupied_range WITH &&) WHERE (released_at IS NULL)
);

-- One active interval reservation per restaurant/salon booking (does NOT apply to hotel_nightly_allocations).
CREATE UNIQUE INDEX IF NOT EXISTS uq_rr_active_booking
  ON bookkaro.resource_reservations (booking_id)
  WHERE booking_id IS NOT NULL AND released_at IS NULL;
