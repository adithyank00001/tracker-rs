-- Migration: Add is_public and keyword_term to leads for Community Promo (Worker 4)
-- FEATURE CURRENTLY DISABLED. DB was reverted. Re-apply this migration when
-- re-enabling the Global Promo Monitor (see docs/FEATURE_GLOBAL_PROMO_MONITOR.md).

-- Add is_public and keyword_term to leads
ALTER TABLE leads ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS keyword_term text;

COMMENT ON COLUMN leads.is_public IS 'When true, lead is visible to all users (Community Promo from Worker 4)';
COMMENT ON COLUMN leads.keyword_term IS 'Display label for match source e.g. Community Promo';

-- Allow all authenticated users to SELECT public leads (read-only)
DROP POLICY IF EXISTS "Users can view public leads" ON leads;
CREATE POLICY "Users can view public leads"
  ON leads FOR SELECT
  USING (is_public = true);

-- One public lead per reddit post (defense in depth)
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_reddit_post_id_public
  ON leads (reddit_post_id) WHERE (is_public = true);
