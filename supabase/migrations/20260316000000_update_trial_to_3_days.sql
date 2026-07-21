-- Migration: Update free trial length from 4 days to 3 days
-- Single source of truth: user_has_leads_access() is used by:
-- - VIEW active_scraping_tasks (worker gate)
-- - RLS policies on alerts/project_settings (frontend write gate)
-- - Server code (optional usage)

CREATE OR REPLACE FUNCTION public.user_has_leads_access(check_user_id uuid)
RETURNS boolean AS $$
DECLARE
  billing_row RECORD;
BEGIN
  -- Fetch user_billing row
  SELECT * INTO billing_row
  FROM public.user_billing
  WHERE user_id = check_user_id;

  -- No billing row = no access (ghost users)
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Active subscription (any tier)
  IF billing_row.status = 'active' THEN
    RETURN true;
  END IF;

  -- Canceled at period end: check grace period
  -- User keeps access until subscription_period_ends_at
  IF billing_row.status = 'canceled_at_period_end'
     AND billing_row.subscription_period_ends_at IS NOT NULL
     AND now() < billing_row.subscription_period_ends_at THEN
    RETURN true;
  END IF;

  -- Past due / canceled / expired: no access
  IF billing_row.status IN ('past_due', 'canceled') THEN
    RETURN false;
  END IF;

  -- Free trial: check if within 3 days
  -- Only applies to users who never started a paid subscription
  IF billing_row.trial_started_at IS NOT NULL
     AND billing_row.subscription_started_at IS NULL THEN
    IF now() < (billing_row.trial_started_at + interval '3 days') THEN
      RETURN true;
    ELSE
      RETURN false;
    END IF;
  END IF;

  -- Default: no access
  RETURN false;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

COMMENT ON FUNCTION public.user_has_leads_access(uuid) IS 'Returns true if user has active subscription OR is within 3-day trial. Used by VIEW and RLS policies to gate access.';
