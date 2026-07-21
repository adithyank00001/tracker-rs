-- Migration: Power Search — trigger to call process-power-search Edge Function on INSERT
--
-- ADDITIVE ONLY: This migration does not modify or drop any existing triggers.
-- Existing triggers ("gas 5  ai processor ", "gas-worker-2", "gas-worker-3(Notifications)")
-- are unchanged. Normal leads (is_power_search = false) are unaffected.
--
-- This trigger fires ONLY when is_power_search = true AND processing_status = 'new'.
-- Until app.settings.supabase_url is set, the trigger no-ops (logs a warning, returns NEW),
-- so current GAS-based Power Search workflow continues unchanged.
--
-- When a lead is inserted with is_power_search = true and processing_status = 'new',
-- this trigger sends the row to the Edge Function (fan-out: one HTTP call per row).
--
-- REQUIREMENTS:
-- 1. pg_net extension (enabled below).
-- 2. Set your project base URL and service role key so the trigger can call the Edge Function:
--    Option A — Application settings (run in SQL Editor or migration):
--      ALTER DATABASE postgres SET app.settings.supabase_url = 'https://YOUR_PROJECT_REF.supabase.co';
--      ALTER DATABASE postgres SET app.settings.service_role_key = 'YOUR_SERVICE_ROLE_JWT';
--    Option B — Use Supabase Dashboard → Database → Webhooks: create a webhook on table "leads",
--      event Insert, filter is_power_search = true, and set the destination to your Edge Function
--      "process-power-search". Then you can DROP this trigger to avoid duplicate calls.
--
-- Edge Function URL used: {supabase_url}/functions/v1/process-power-search

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.notify_process_power_search()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_url text;
  service_role_key text;
  edge_function_url text;
  payload jsonb;
  req_headers jsonb;
BEGIN
  IF NEW.is_power_search IS NOT TRUE OR COALESCE(NEW.processing_status, '') <> 'new' THEN
    RETURN NEW;
  END IF;

  payload := jsonb_build_object(
    'type', 'INSERT',
    'table', 'leads',
    'record', to_jsonb(NEW),
    'old_record', NULL
  );

  base_url := current_setting('app.settings.supabase_url', true);
  IF base_url IS NULL OR trim(base_url) = '' THEN
    RAISE WARNING 'process-power-search: app.settings.supabase_url not set; skipping HTTP call. Set it with: ALTER DATABASE postgres SET app.settings.supabase_url = ''https://YOUR_REF.supabase.co'';';
    RETURN NEW;
  END IF;

  edge_function_url := rtrim(trim(base_url), '/') || '/functions/v1/process-power-search';

  service_role_key := current_setting('app.settings.service_role_key', true);
  IF service_role_key IS NULL OR trim(service_role_key) = '' THEN
    req_headers := jsonb_build_object('Content-Type', 'application/json');
  ELSE
    req_headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || trim(service_role_key)
    );
  END IF;

  PERFORM net.http_post(
    url := edge_function_url,
    body := payload,
    headers := req_headers
  );

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.notify_process_power_search() IS
  'Calls process-power-search Edge Function on Power Search lead insert. Requires app.settings.supabase_url (and optionally app.settings.service_role_key).';

DROP TRIGGER IF EXISTS trigger_notify_process_power_search ON public.leads;
CREATE TRIGGER trigger_notify_process_power_search
  AFTER INSERT ON public.leads
  FOR EACH ROW
  WHEN (
    NEW.is_power_search = true
    AND COALESCE(NEW.processing_status, '') = 'new'
  )
  EXECUTE FUNCTION public.notify_process_power_search();
