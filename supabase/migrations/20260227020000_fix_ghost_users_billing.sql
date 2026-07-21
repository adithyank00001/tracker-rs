-- Migration: Fix ghost users (users with alerts but no user_billing row)
-- Discovered: All ghost users have no auth.users entries (orphaned data from deleted users)
-- Solution: Clean up orphaned alerts instead of creating billing rows for non-existent users

-- First, delete leads associated with orphaned alerts
DELETE FROM leads
WHERE alert_id IN (
  SELECT a.id
  FROM alerts a
  LEFT JOIN auth.users au ON au.id = a.user_id
  WHERE au.id IS NULL
);

-- Then delete orphaned alerts where the auth user no longer exists
DELETE FROM alerts
WHERE user_id IN (
  SELECT DISTINCT a.user_id
  FROM alerts a
  LEFT JOIN auth.users au ON au.id = a.user_id
  WHERE au.id IS NULL
);

-- For any remaining users with alerts but no billing row (should be none after cleanup)
-- Create billing rows only if the auth user exists
INSERT INTO user_billing (user_id, plan_type, status, trial_started_at, email)
SELECT DISTINCT
  a.user_id,
  'free' as plan_type,
  'unpaid' as status,
  now() as trial_started_at,  -- Give them 3 days starting now
  au.email
FROM alerts a
INNER JOIN auth.users au ON au.id = a.user_id
LEFT JOIN user_billing ub ON ub.user_id = a.user_id
WHERE ub.user_id IS NULL  -- No billing row exists
ON CONFLICT (user_id) DO NOTHING;

COMMENT ON TABLE user_billing IS 'Tracks billing state, trial dates, and subscription status for all users. Required for VIEW and RLS access checks.';
