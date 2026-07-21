-- Migration: Add is_active, last_error, last_error_at to slack_bot_installations
-- Used for token invalidation when Slack returns invalid_auth, account_inactive, or token_revoked.
-- sendSlackDMForUser skips sending when is_active = false.

ALTER TABLE public.slack_bot_installations
ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE public.slack_bot_installations
ADD COLUMN IF NOT EXISTS last_error text;

ALTER TABLE public.slack_bot_installations
ADD COLUMN IF NOT EXISTS last_error_at timestamptz;

COMMENT ON COLUMN public.slack_bot_installations.is_active IS 'When false, Slack returned invalid_auth/account_inactive/token_revoked; stop using this token until user reinstalls.';
COMMENT ON COLUMN public.slack_bot_installations.last_error IS 'Last Slack API error string when installation was marked inactive.';
COMMENT ON COLUMN public.slack_bot_installations.last_error_at IS 'When the installation was marked inactive.';
