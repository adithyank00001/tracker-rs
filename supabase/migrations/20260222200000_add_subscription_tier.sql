-- Add subscription_tier to user_billing so we know which plan they paid for (starter/growth/pro).
-- Used to enforce plan limits: subs_1 = starter, subs_2 = growth, subs_3 = pro.
ALTER TABLE user_billing
  ADD COLUMN IF NOT EXISTS subscription_tier text;

COMMENT ON COLUMN user_billing.subscription_tier IS 'For plan_type=subs: starter, growth, or pro. Maps to subs_1, subs_2, subs_3 in the app for feature gating.';
