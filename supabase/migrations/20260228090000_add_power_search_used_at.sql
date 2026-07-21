-- Migration: Add power_search_used_at flag for one-time Power Search
-- Table: project_settings

ALTER TABLE project_settings
ADD COLUMN IF NOT EXISTS power_search_used_at timestamptz NULL;

