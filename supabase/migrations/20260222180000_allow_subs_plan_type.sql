-- Allow plan_type 'subs' in user_billing (constraint previously only allowed 'ltd').
-- Also allow 'free' for existing trial rows. plan_type is NOT NULL on this table.

ALTER TABLE user_billing
  DROP CONSTRAINT IF EXISTS user_billing_plan_type_check;

ALTER TABLE user_billing
  ADD CONSTRAINT user_billing_plan_type_check
  CHECK (plan_type IN ('ltd', 'subs', 'free'));
