-- Migration: Create slack_bot_installations table (bot-only Slack OAuth)
-- Stores one Slack workspace installation per LeadRabbit user.
-- Bot token is encrypted app-side (AES-256-GCM) before storage.

CREATE TABLE IF NOT EXISTS public.slack_bot_installations (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id text NOT NULL,
  team_name text NOT NULL,
  bot_user_id text NOT NULL,
  bot_token_encrypted text NOT NULL,
  scope text NOT NULL,
  installed_at timestamptz NOT NULL DEFAULT now()
);

-- Helpful index for admin / debugging queries
CREATE INDEX IF NOT EXISTS idx_slack_bot_installations_team_id
  ON public.slack_bot_installations(team_id);

ALTER TABLE public.slack_bot_installations ENABLE ROW LEVEL SECURITY;

-- RLS: user can only access their own installation row
DROP POLICY IF EXISTS "Users can view own slack_bot_installations" ON public.slack_bot_installations;
CREATE POLICY "Users can view own slack_bot_installations"
  ON public.slack_bot_installations FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own slack_bot_installations" ON public.slack_bot_installations;
CREATE POLICY "Users can insert own slack_bot_installations"
  ON public.slack_bot_installations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own slack_bot_installations" ON public.slack_bot_installations;
CREATE POLICY "Users can update own slack_bot_installations"
  ON public.slack_bot_installations FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own slack_bot_installations" ON public.slack_bot_installations;
CREATE POLICY "Users can delete own slack_bot_installations"
  ON public.slack_bot_installations FOR DELETE
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.slack_bot_installations IS 'Slack bot OAuth installations per LeadRabbit user. bot_token_encrypted is AES-256-GCM encrypted by app before insert.';
COMMENT ON COLUMN public.slack_bot_installations.user_id IS 'LeadRabbit user id (auth.users.id). One installation per user.';
COMMENT ON COLUMN public.slack_bot_installations.bot_token_encrypted IS 'Encrypted bot token (xoxb-...) stored as base64 JSON payload.';

