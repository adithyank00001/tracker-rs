-- Migration: Add matched_keywords to leads for notification display (Worker 1 saves, Worker 3 shows)
-- Stores which user keywords matched the post when the lead was created

ALTER TABLE leads ADD COLUMN IF NOT EXISTS matched_keywords text[];

COMMENT ON COLUMN leads.matched_keywords IS 'Keywords from project_settings that matched this post (title/body). Shown in Slack/Discord/Email notifications.';
