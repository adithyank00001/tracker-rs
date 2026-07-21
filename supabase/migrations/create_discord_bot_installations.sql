-- Migration: Create discord_bot_installations table
-- Maps one Discord server (guild) installation per LeadRabbit user.
-- Uses a single global DISCORD_BOT_TOKEN; no per-guild tokens are stored.

CREATE TABLE IF NOT EXISTS public.discord_bot_installations (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  guild_name text NOT NULL,
  installed_at timestamptz NOT NULL DEFAULT now()
);

-- Helpful index for admin / debugging queries
CREATE INDEX IF NOT EXISTS idx_discord_bot_installations_guild_id
  ON public.discord_bot_installations(guild_id);

ALTER TABLE public.discord_bot_installations ENABLE ROW LEVEL SECURITY;

-- RLS: user can only access their own installation row
DROP POLICY IF EXISTS "Users can view own discord_bot_installations" ON public.discord_bot_installations;
CREATE POLICY "Users can view own discord_bot_installations"
  ON public.discord_bot_installations FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own discord_bot_installations" ON public.discord_bot_installations;
CREATE POLICY "Users can insert own discord_bot_installations"
  ON public.discord_bot_installations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own discord_bot_installations" ON public.discord_bot_installations;
CREATE POLICY "Users can update own discord_bot_installations"
  ON public.discord_bot_installations FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own discord_bot_installations" ON public.discord_bot_installations;
CREATE POLICY "Users can delete own discord_bot_installations"
  ON public.discord_bot_installations FOR DELETE
  USING (auth.uid() = user_id);

COMMENT ON TABLE public.discord_bot_installations IS 'Discord bot installations per LeadRabbit user. Uses global DISCORD_BOT_TOKEN and per-user guild mapping.';
COMMENT ON COLUMN public.discord_bot_installations.user_id IS 'LeadRabbit user id (auth.users.id). One installation per user.';
COMMENT ON COLUMN public.discord_bot_installations.guild_id IS 'Discord guild (server) id where the bot is installed.';
COMMENT ON COLUMN public.discord_bot_installations.guild_name IS 'Discord guild (server) name at install time.';

