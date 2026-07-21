-- Migration: Add billing-aware RLS policies
-- Prevents unpaid users from writing to alerts or project_settings via the anon key
-- Even if they bypass the UI, RLS will block them at the database level

-- ============================================================================
-- ALERTS TABLE: Add billing check to write policies
-- ============================================================================

-- Drop old policies (we'll recreate them with billing checks)
DROP POLICY IF EXISTS "Users can insert own alerts" ON alerts;
DROP POLICY IF EXISTS "Users can update own alerts" ON alerts;

-- New INSERT policy: user must own the alert AND have active access
CREATE POLICY "Users can insert own alerts" 
  ON alerts FOR INSERT 
  WITH CHECK (
    auth.uid() = user_id 
    AND user_has_leads_access(auth.uid()) = true
  );

-- New UPDATE policy: user must own the alert AND have active access
CREATE POLICY "Users can update own alerts" 
  ON alerts FOR UPDATE 
  USING (auth.uid() = user_id AND user_has_leads_access(auth.uid()) = true)
  WITH CHECK (auth.uid() = user_id AND user_has_leads_access(auth.uid()) = true);

-- Keep DELETE policy unchanged (allow users to delete their own alerts regardless of billing)
-- This is intentional: unpaid users should be able to clean up their data

-- ============================================================================
-- PROJECT_SETTINGS TABLE: Add billing check to write policies
-- ============================================================================

-- Drop old policies (we'll recreate them with billing checks)
DROP POLICY IF EXISTS "Users can insert own project_settings" ON project_settings;
DROP POLICY IF EXISTS "Users can update own project_settings" ON project_settings;

-- New INSERT policy: user must own the settings AND have active access
CREATE POLICY "Users can insert own project_settings" 
  ON project_settings FOR INSERT 
  WITH CHECK (
    auth.uid() = user_id 
    AND user_has_leads_access(auth.uid()) = true
  );

-- New UPDATE policy: user must own the settings AND have active access
CREATE POLICY "Users can update own project_settings" 
  ON project_settings FOR UPDATE 
  USING (auth.uid() = user_id AND user_has_leads_access(auth.uid()) = true)
  WITH CHECK (auth.uid() = user_id AND user_has_leads_access(auth.uid()) = true);

-- Keep DELETE policy unchanged (if it exists)
-- Keep SELECT policies unchanged (users can still read their own data on lock screen)

-- ============================================================================
-- VERIFICATION
-- ============================================================================

-- Verify policies were created
SELECT 
  tablename,
  policyname,
  cmd as operation,
  CASE 
    WHEN qual LIKE '%user_has_leads_access%' OR with_check LIKE '%user_has_leads_access%' 
    THEN 'Has billing check' 
    ELSE 'No billing check' 
  END as billing_check_status
FROM pg_policies 
WHERE schemaname = 'public'
  AND tablename IN ('alerts', 'project_settings')
  AND cmd IN ('INSERT', 'UPDATE')
ORDER BY tablename, cmd;
