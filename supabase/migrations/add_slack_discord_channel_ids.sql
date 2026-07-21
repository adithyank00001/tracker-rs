-- Migration: Add slack_channel_id and discord_channel_id to project_settings
-- Used when sending via connected Slack/Discord bot; when set, Worker 3 uses bot API instead of webhook.

ALTER TABLE project_settings
ADD COLUMN IF NOT EXISTS slack_channel_id text;

ALTER TABLE project_settings
ADD COLUMN IF NOT EXISTS discord_channel_id text;

COMMENT ON COLUMN project_settings.slack_channel_id IS 'Slack channel ID (e.g. C01234ABCD) for bot notifications; when set, Worker 3 uses Slack bot API instead of webhook.';
COMMENT ON COLUMN project_settings.discord_channel_id IS 'Discord channel ID for bot notifications; when set, Worker 3 uses Discord bot API instead of webhook.';
