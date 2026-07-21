-- Add subscription lifecycle tracking fields to user_billing
-- This enables proper handling of subscription renewals, cancellations, and payment failures

ALTER TABLE user_billing
  ADD COLUMN IF NOT EXISTS dodo_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS subscription_period_ends_at TIMESTAMPTZ;

COMMENT ON COLUMN user_billing.dodo_subscription_id IS 'Dodo Payments subscription ID for API calls (cancel, update, etc.)';
COMMENT ON COLUMN user_billing.subscription_period_ends_at IS 'When the current paid subscription period ends. Used for canceled_at_period_end grace period.';

-- Drop existing status constraint if it exists
ALTER TABLE user_billing DROP CONSTRAINT IF EXISTS user_billing_status_check;

-- Add updated status constraint with new values
ALTER TABLE user_billing ADD CONSTRAINT user_billing_status_check 
  CHECK (status = ANY (ARRAY['unpaid'::text, 'active'::text, 'canceled'::text, 'past_due'::text, 'canceled_at_period_end'::text]));

-- Create index on dodo_subscription_id for webhook lookups
CREATE INDEX IF NOT EXISTS idx_user_billing_dodo_subscription_id ON user_billing(dodo_subscription_id) WHERE dodo_subscription_id IS NOT NULL;
