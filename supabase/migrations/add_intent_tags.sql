-- Migration: Add intent_tags to leads table for multi-tag classification
-- Run this migration in your Supabase dashboard SQL editor
--
-- This migration adds:
-- 1. intent_tags text[] column for multiple intent labels per lead
-- 2. GIN index for efficient filtering by tag
-- 3. Backfill from existing opportunity_type so existing leads are filterable

-- ============================================================================
-- STEP 1: Add intent_tags column
-- ============================================================================

ALTER TABLE leads
ADD COLUMN IF NOT EXISTS intent_tags text[] DEFAULT '{}';

COMMENT ON COLUMN leads.intent_tags IS 'Multiple intent labels per lead: Sales Potential, Pain Point, Competitor Mention, Marketing Potential, Feedback/Help. Empty for noise/filtered.';

-- ============================================================================
-- STEP 2: Create GIN index for filtering
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_leads_intent_tags ON leads USING GIN (intent_tags);

-- ============================================================================
-- STEP 3: Backfill existing rows from opportunity_type
-- ============================================================================

UPDATE leads
SET intent_tags = CASE
  WHEN opportunity_type = 'direct_buying_intent' THEN ARRAY['Sales Potential']::text[]
  WHEN opportunity_type = 'competitor_complaint' THEN ARRAY['Competitor Mention']::text[]
  WHEN opportunity_type = 'solution_seeking' THEN ARRAY['Pain Point']::text[]
  WHEN opportunity_type = 'feedback_request' THEN ARRAY['Feedback/Help']::text[]
  WHEN opportunity_type = 'educational_opportunity' THEN ARRAY['Marketing Potential']::text[]
  ELSE intent_tags
END
WHERE (intent_tags IS NULL OR intent_tags = '{}')
  AND opportunity_type IS NOT NULL
  AND opportunity_type != 'noise';
