-- Add trial and subscription started dates to user_billing for deadline logic.
-- trial_started_at: when the user started their free trial (e.g. first signup/login in subs mode).
-- subscription_started_at: when the user's paid subscription started (set by Dodo webhook on payment).

ALTER TABLE user_billing
  ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_started_at TIMESTAMPTZ;

COMMENT ON COLUMN user_billing.trial_started_at IS 'When the user started their free trial (subs mode). Used for trial deadline.';
COMMENT ON COLUMN user_billing.subscription_started_at IS 'When the user started a paid subscription (set on payment.succeeded). Used for billing deadline.';
