-- Migration: Create active_scraping_tasks VIEW
-- This VIEW is the gatekeeper for GAS Worker 1. It only returns alerts + keywords for users who have access.
-- Unpaid users (expired trial, canceled/past_due subscription) are automatically filtered out.

CREATE OR REPLACE VIEW active_scraping_tasks AS
SELECT 
  a.id as alert_id,
  a.user_id,
  a.subreddit,
  ps.keywords,
  ub.plan_type,
  ub.status
FROM alerts a
INNER JOIN project_settings ps ON ps.user_id = a.user_id
INNER JOIN user_billing ub ON ub.user_id = a.user_id
WHERE 
  a.is_active = true
  AND a.is_hidden = false
  AND ps.keywords IS NOT NULL
  AND array_length(ps.keywords, 1) > 0
  AND user_has_leads_access(a.user_id) = true;

COMMENT ON VIEW active_scraping_tasks IS 'Pre-filtered scraping tasks for GAS Worker 1. Only includes alerts for users with active access (trial or subscription). Automatically excludes unpaid users.';
