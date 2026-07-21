-- Migration: Add slack_user_id to project_settings for DM notifications
-- When set, lead notifications can be sent as DMs to this Slack user (U...) via conversations.open + chat.postMessage.
-- No channel ID required; the bot opens the DM channel by user ID.

ALTER TABLE public.project_settings
ADD COLUMN IF NOT EXISTS slack_user_id text;

COMMENT ON COLUMN public.project_settings.slack_user_id IS 'Slack user ID (e.g. U0J46F228) to receive lead notifications as DMs from the LeadRabbit bot. When set, Next.js notification handler uses conversations.open + chat.postMessage.';
