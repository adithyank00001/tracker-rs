-- Stop sending Power Search inserts to GAS Processor of 5.
-- Edge Function (trigger_notify_process_power_search) handles them.
DROP TRIGGER IF EXISTS "gas 5  ai processor " ON public.leads;
