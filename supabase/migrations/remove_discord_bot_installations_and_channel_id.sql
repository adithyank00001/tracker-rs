-- Migration: Remove Discord bot installation artifacts
-- We are moving Discord notifications to webhook-only.

-- Drop the user preference column for Discord bot channel (not needed for webhook-only)
ALTER TABLE public.project_settings
DROP COLUMN IF EXISTS discord_channel_id;

-- Drop the Discord bot installation mapping table (no longer used)
DROP TABLE IF EXISTS public.discord_bot_installations;

