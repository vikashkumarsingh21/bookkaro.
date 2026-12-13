-- 0020_support_messages_and_trust_rls.sql
-- Milestone 6: Audience-scoped support messages, trust suspension/reinstatement log, and RLS.

CREATE TABLE IF NOT EXISTS bookkaro.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES bookkaro.support_tickets(id) ON DELETE RESTRICT,
  sender_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  sender_role text NOT NULL,
  audience text NOT NULL CHECK (
    audience IN (
      'CUSTOMER_AND_SUPPORT',
      'PROVIDER_AND_SUPPORT',
      'SHARED_ALL_PARTIES',
      'INTERNAL_SUPPORT_ONLY'
    )
  ),
  body text NOT NULL,
  attachment_object_key text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_time
  ON bookkaro.support_ticket_messages (ticket_id, created_at ASC);

CREATE TABLE IF NOT EXISTS bookkaro.provider_trust_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES bookkaro.providers(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('SUSPEND', 'REINSTATE')),
  actor_id uuid NOT NULL REFERENCES bookkaro.profiles(id),
  actor_role text NOT NULL,
  reason text NOT NULL,
  readiness_snapshot jsonb NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bookkaro.in_app_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.notification_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_request_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.review_moderation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookkaro.provider_trust_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY in_app_notif_own ON bookkaro.in_app_notifications
  FOR SELECT TO authenticated
  USING (recipient_id = auth.uid());

CREATE POLICY reviews_select_scoped ON bookkaro.reviews
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR moderation_state = 'PUBLISHED'
    OR bookkaro.is_active_provider_member(provider_id, branch_id)
    OR bookkaro.has_active_platform_role(ARRAY['VERIFICATION_ADMIN', 'SUPER_ADMIN'])
  );

CREATE POLICY ticket_messages_audience_rls ON bookkaro.support_ticket_messages
  FOR SELECT TO authenticated
  USING (
    bookkaro.has_active_platform_role(ARRAY['SUPPORT_AGENT', 'VERIFICATION_ADMIN', 'SUPER_ADMIN'])
    OR (
      audience IN ('CUSTOMER_AND_SUPPORT', 'SHARED_ALL_PARTIES')
      AND EXISTS (
        SELECT 1 FROM bookkaro.support_tickets t
        JOIN bookkaro.bookings b ON b.id = t.booking_id
        WHERE t.id = support_ticket_messages.ticket_id AND b.customer_id = auth.uid()
      )
    )
    OR (
      audience IN ('PROVIDER_AND_SUPPORT', 'SHARED_ALL_PARTIES')
      AND EXISTS (
        SELECT 1 FROM bookkaro.support_tickets t
        WHERE t.id = support_ticket_messages.ticket_id
          AND bookkaro.is_active_provider_member(t.provider_id, t.branch_id)
      )
    )
  );
