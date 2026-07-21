-- Allow plan_type to store specific subscription tier: subs_1 (starter), subs_2 (growth), subs_3 (pro).
-- Keeps 'subs' for backward compatibility when tier cannot be resolved.

ALTER TABLE user_billing
  DROP CONSTRAINT IF EXISTS user_billing_plan_type_check;

ALTER TABLE user_billing
  ADD CONSTRAINT user_billing_plan_type_check
  CHECK (plan_type IN ('ltd', 'subs', 'free', 'subs_1', 'subs_2', 'subs_3'));

COMMENT ON COLUMN user_billing.plan_type IS 'ltd | free | subs (generic) | subs_1 (starter) | subs_2 (growth) | subs_3 (pro). Use subs_1/subs_2/subs_3 when known.';
