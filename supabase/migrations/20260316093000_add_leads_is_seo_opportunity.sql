-- Migration: Add is_seo_opportunity flag to leads
-- This is additive and defaults to false for all existing rows.

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS is_seo_opportunity boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_leads_is_seo_opportunity
  ON public.leads (is_seo_opportunity);

COMMENT ON COLUMN public.leads.is_seo_opportunity IS 'True when the lead title looks like a Google-style query (SEO opportunity). Set by Worker 2.';
