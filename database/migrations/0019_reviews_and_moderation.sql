-- 0019_reviews_and_moderation.sql
-- Milestone 6: Verified completed-booking reviews, provider replies, reports, moderation, and public projection.

CREATE TABLE IF NOT EXISTS bookkaro.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  branch_id uuid NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text text NOT NULL,
  author_alias text NOT NULL DEFAULT 'Verified customer',
  moderation_state text NOT NULL DEFAULT 'PUBLISHED' CHECK (
    moderation_state IN ('PUBLISHED', 'HIDDEN', 'APPEALED')
  ),
  provider_reply text NULL,
  provider_reply_at timestamptz NULL,
  provider_reply_version integer NOT NULL DEFAULT 0 CHECK (provider_reply_version >= 0),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_review_booking_scoped
    FOREIGN KEY (booking_id, provider_id, branch_id)
    REFERENCES bookkaro.bookings(id, provider_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_branch_public
  ON bookkaro.reviews (provider_id, branch_id, created_at DESC)
  WHERE moderation_state = 'PUBLISHED';

CREATE TABLE IF NOT EXISTS bookkaro.review_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES bookkaro.reviews(id) ON DELETE RESTRICT,
  reporter_id uuid NOT NULL REFERENCES bookkaro.profiles(id) ON DELETE RESTRICT,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWED', 'DISMISSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (review_id, reporter_id)
);

CREATE TABLE IF NOT EXISTS bookkaro.review_moderation_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES bookkaro.reviews(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  actor_role text NOT NULL,
  action text NOT NULL CHECK (action IN ('HIDE', 'RESTORE', 'APPEAL_SUBMITTED', 'APPEAL_DECIDED')),
  reason text NOT NULL,
  previous_state text NOT NULL,
  new_state text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW bookkaro_public.published_reviews AS
SELECT
  r.id AS review_id,
  r.provider_id,
  r.branch_id,
  r.rating,
  r.review_text,
  r.author_alias,
  r.provider_reply,
  r.provider_reply_at,
  r.created_at
FROM bookkaro.reviews r
JOIN bookkaro.providers p ON p.id = r.provider_id
WHERE r.moderation_state = 'PUBLISHED'
  AND p.status = 'PUBLISHED';

GRANT SELECT ON bookkaro_public.published_reviews TO anon, authenticated;
