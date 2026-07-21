import type { SupabaseClient } from "@supabase/supabase-js";
import { getBillingMode, isSubscriptionMode } from "@/lib/billing-mode";
import { supabase as supabaseServiceRole } from "@/lib/supabase";
import {
  PLAN_LIMITS_CONFIG,
  TRIAL_KEYWORDS_LIMIT,
  TRIAL_SUBREDDITS_LIMIT,
  LTD_KEYWORDS_LIMIT,
  LTD_SUBREDDITS_LIMIT,
} from "@/lib/plan-limits";

/** Plan IDs for subscription tiers. Use these to gate features: subs_1 = starter, subs_2 = growth, subs_3 = pro (unlock everything). */
export const PLAN_SUBS_1 = "subs_1" as const;
export const PLAN_SUBS_2 = "subs_2" as const;
export const PLAN_SUBS_3 = "subs_3" as const;
export type SubscriptionPlanId =
  | typeof PLAN_SUBS_1
  | typeof PLAN_SUBS_2
  | typeof PLAN_SUBS_3;

/** DB may store subs_1/subs_2/subs_3 or legacy starter/growth/pro. */
const TIER_TO_PLAN_ID: Record<string, SubscriptionPlanId> = {
  subs_1: PLAN_SUBS_1,
  subs_2: PLAN_SUBS_2,
  subs_3: PLAN_SUBS_3,
  starter: PLAN_SUBS_1,
  growth: PLAN_SUBS_2,
  pro: PLAN_SUBS_3,
};

/** Order for "at least" checks: higher index = higher plan. */
const PLAN_ORDER: SubscriptionPlanId[] = [PLAN_SUBS_1, PLAN_SUBS_2, PLAN_SUBS_3];

/** Free trial: 3 days for first-time signups. Limits during trial. */
export const TRIAL_DAYS = 3;

/** Default limits when not in trial (paid or free mode). Can be overridden by plan later.
 * For unrecognized/unpaid users we want hard 0 limits so they can't use the product.
 */
const DEFAULT_KEYWORDS_LIMIT = 0;
const DEFAULT_SUBREDDITS_LIMIT = 0;

// Re-export limit constants for backward compatibility
export { TRIAL_KEYWORDS_LIMIT, TRIAL_SUBREDDITS_LIMIT, LTD_KEYWORDS_LIMIT, LTD_SUBREDDITS_LIMIT };

export type TrialStatus = {
  /** True if user has a trial row (trial_started_at set) and no active paid subscription. */
  isInTrial: boolean;
  /** True if trial period (3 days) has passed. */
  isExpired: boolean;
  /** When the trial ends (trial_started_at + 3 days). Null if not in trial. */
  trialEndsAt: string | null;
  /** Max keywords allowed for this user right now. */
  keywordsLimit: number;
  /** Max subreddits allowed for this user right now. */
  subredditsLimit: number;
  /** Max AI replies allowed for this user right now. Null = unlimited. */
  aiRepliesLimit: number | null;
};

type PlanLimits = {
  keywordsLimit: number;
  subredditsLimit: number;
  aiRepliesLimit: number | null;
};

// Map plan limits from central config to billing structure
const PLAN_LIMITS: Record<SubscriptionPlanId, PlanLimits> = {
  [PLAN_SUBS_1]: {
    keywordsLimit: PLAN_LIMITS_CONFIG.starter.keywords,
    subredditsLimit: PLAN_LIMITS_CONFIG.starter.subreddits,
    aiRepliesLimit: PLAN_LIMITS_CONFIG.starter.aiReplies,
  },
  [PLAN_SUBS_2]: {
    keywordsLimit: PLAN_LIMITS_CONFIG.growth.keywords,
    subredditsLimit: PLAN_LIMITS_CONFIG.growth.subreddits,
    aiRepliesLimit: PLAN_LIMITS_CONFIG.growth.aiReplies,
  },
  [PLAN_SUBS_3]: {
    keywordsLimit: PLAN_LIMITS_CONFIG.pro.keywords,
    subredditsLimit: PLAN_LIMITS_CONFIG.pro.subreddits,
    aiRepliesLimit: PLAN_LIMITS_CONFIG.pro.aiReplies,
  },
};

/**
 * Returns trial status and limits for the user. Use this to enforce 5 keywords / 5 subreddits during trial.
 * Uses service role so it can be called from server actions and webhook.
 */
export async function getTrialStatus(userId: string): Promise<TrialStatus> {
  const { data, error } = await supabaseServiceRole
    .from("user_billing")
    .select("trial_started_at, plan_type, status, subscription_started_at, subscription_period_ends_at")
    .eq("user_id", userId)
    .maybeSingle();

  const notInTrial: TrialStatus = {
    isInTrial: false,
    isExpired: false,
    trialEndsAt: null,
    keywordsLimit: DEFAULT_KEYWORDS_LIMIT,
    subredditsLimit: DEFAULT_SUBREDDITS_LIMIT,
    aiRepliesLimit: null,
  };

  if (error || !data) return notInTrial;

  // Has active paid subscription → not in trial, use default limits
  const planType = (data.plan_type as string) || "";
  const status = (data.status as string) || "";
  const isPaid =
    status === "active" &&
    (planType === "subs" ||
      planType === "subs_1" ||
      planType === "subs_2" ||
      planType === "subs_3" ||
      planType === "ltd");
  
  // Check if canceled at period end but still within paid period
  const isCanceledButStillValid = 
    status === "canceled_at_period_end" && 
    data.subscription_period_ends_at &&
    new Date(data.subscription_period_ends_at).getTime() > Date.now();
  
  if (isPaid || isCanceledButStillValid || data.subscription_started_at) {
    // subs_1/subs_2/subs_3: apply plan-based limits
    if (
      (status === "active" || isCanceledButStillValid) &&
      (planType === PLAN_SUBS_1 ||
        planType === PLAN_SUBS_2 ||
        planType === PLAN_SUBS_3)
    ) {
      const limits = PLAN_LIMITS[planType as SubscriptionPlanId];
      return {
        isInTrial: false,
        isExpired: false,
        trialEndsAt: null,
        keywordsLimit: limits.keywordsLimit,
        subredditsLimit: limits.subredditsLimit,
        aiRepliesLimit: limits.aiRepliesLimit,
      };
    }
    // LTD: 10 keywords, 10 subreddits, unlimited AI replies
    if ((status === "active" || isCanceledButStillValid) && planType === "ltd") {
      return {
        isInTrial: false,
        isExpired: false,
        trialEndsAt: null,
        keywordsLimit: LTD_KEYWORDS_LIMIT,
        subredditsLimit: LTD_SUBREDDITS_LIMIT,
        aiRepliesLimit: null,
      };
    }
    // Generic subs (legacy) or other: keep defaults
    return notInTrial;
  }

  const trialStartedAt = data.trial_started_at as string | null | undefined;
  if (!trialStartedAt) return notInTrial;

  // Trial end = registration (trial_started_at) + 3 days. As real time passes, days left goes down.
  // When testing: set trial_started_at to a PAST date (e.g. 2 days ago) to see "2 days left". Do NOT set it to a future date or "days left" will increase.
  const startMs = new Date(trialStartedAt).getTime();
  const endMs = startMs + TRIAL_DAYS * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const isExpired = nowMs >= endMs;
  const trialEndsAt = new Date(endMs).toISOString();

  return {
    isInTrial: true,
    isExpired,
    trialEndsAt,
    keywordsLimit: TRIAL_KEYWORDS_LIMIT,
    subredditsLimit: TRIAL_SUBREDDITS_LIMIT,
    aiRepliesLimit: null,
  };
}

/**
 * Counts how many leads for this user currently have an AI reply.
 * Each lead with a non-null ai_reply counts once, regardless of how many times it was regenerated.
 */
export async function getAiRepliesCountForUser(userId: string): Promise<number> {
  const { count, error } = await supabaseServiceRole
    .from("leads")
    .select("id, alerts!inner(user_id)", { count: "exact", head: true })
    .eq("alerts.user_id", userId)
    .not("ai_reply", "is", null);

  if (error || count === null) {
    return 0;
  }

  return count;
}

/**
 * Returns the user's subscription plan id (subs_1, subs_2, subs_3) when they have an active paid subscription.
 * Returns null for free trial, LTD, or no billing row. Use this to restrict features by plan.
 */
export async function getSubscriptionPlanId(
  supabase: SupabaseClient,
  userId: string,
): Promise<SubscriptionPlanId | null> {
  const { data, error } = await supabase
    .from("user_billing")
    .select("plan_type, status, subscription_tier, subscription_period_ends_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  // plan_type can be subs_1/subs_2/subs_3 (specific tier) or "subs" (legacy/generic; use subscription_tier).
  const planType = data.plan_type as string | undefined;
  
  // Check if user has active subscription OR canceled at period end but still within paid period
  const isActive = data.status === "active";
  const isCanceledButStillValid = 
    data.status === "canceled_at_period_end" && 
    data.subscription_period_ends_at &&
    new Date(data.subscription_period_ends_at).getTime() > Date.now();
  
  if (!isActive && !isCanceledButStillValid) return null;
  
  if (planType === "subs_1" || planType === "subs_2" || planType === "subs_3") {
    return TIER_TO_PLAN_ID[planType] ?? null;
  }
  if (planType !== "subs") return null;
  const tier = data.subscription_tier as string | null | undefined;
  if (!tier || typeof tier !== "string") return null;
  return TIER_TO_PLAN_ID[tier.toLowerCase()] ?? null;
}

/**
 * Returns true if the user's plan is at least the given plan (e.g. subs_3 = highest, unlock everything).
 * Use for "higher plan gets more features" gating. Pass null planId when user has no paid plan → false.
 */
export function hasPlanAtLeast(
  planId: SubscriptionPlanId | null,
  minimum: SubscriptionPlanId,
): boolean {
  if (!planId) return false;
  const userLevel = PLAN_ORDER.indexOf(planId);
  const minLevel = PLAN_ORDER.indexOf(minimum);
  if (userLevel < 0 || minLevel < 0) return false;
  return userLevel >= minLevel;
}

/**
 * Returns true if the user has active access to the product,
 * based on the current billing mode.
 *
 * Modes:
 * - "free": everyone has access
 * - "ltd": requires an active Lifetime Deal in user_billing
 * - "subs": free trial = any logged-in user has access (no payment required to use app).
 *   Paid subscription is optional; user can subscribe later via "Keep finding leads".
 * Uses the provided Supabase client (RLS applies; user can only read their own row).
 */
export async function hasActiveLtd(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const mode = getBillingMode();

  // In free mode, everyone is treated as having access.
  if (mode === "free") {
    return true;
  }

  // In subscription mode: allow access if user has active paid sub, or is in trial and trial not expired.
  if (mode === "subs") {
    const { data, error } = await supabaseServiceRole
      .from("user_billing")
      .select("trial_started_at, plan_type, status, subscription_started_at, subscription_period_ends_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) return false;

    // No row → no access (shouldn't happen if they logged in and ensureTrialStarted ran)
    if (!data) return false;

    const planType = (data.plan_type as string) || "";
    const status = (data.status as string) || "";
    
    // Active subscription: full access
    const isPaid =
      status === "active" &&
      (planType === "subs" ||
        planType === "subs_1" ||
        planType === "subs_2" ||
        planType === "subs_3" ||
        planType === "ltd");
    if (isPaid || data.subscription_started_at) return true;

    // Canceled at period end: allow access until period ends
    if (status === "canceled_at_period_end" && data.subscription_period_ends_at) {
      const periodEnd = new Date(data.subscription_period_ends_at).getTime();
      if (Date.now() < periodEnd) return true;
    }

    // Past due or canceled: no access
    if (status === "past_due" || status === "canceled") return false;

    // In trial: allow only if trial not expired (3 days)
    const trialStartedAt = data.trial_started_at as string | null | undefined;
    if (!trialStartedAt) return false;
    const end = new Date(trialStartedAt).getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000;
    return Date.now() < end;
  }

  const { data, error } = await supabase
    .from("user_billing")
    .select("plan_type, status")
    .eq("user_id", userId)
    .single();

  if (error || !data) return false;
  return data.plan_type === "ltd" && data.status === "active";
}

/**
 * In subscription mode, ensures the user has a user_billing row with trial_started_at and email set.
 * Call this when a user starts their free trial (signup or first login in subs mode).
 * Idempotent: does not overwrite trial_started_at if already set.
 */
export async function ensureTrialStarted(
  userId: string,
  email?: string | null,
): Promise<void> {
  if (!isSubscriptionMode()) return;

  const { data: existing } = await supabaseServiceRole
    .from("user_billing")
    .select("trial_started_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (existing?.trial_started_at) return;

  const now = new Date().toISOString();
  const payload: {
    user_id: string;
    trial_started_at: string;
    plan_type: "free";
    email?: string;
  } = {
    user_id: userId,
    trial_started_at: now,
    plan_type: "free",
  };
  if (email && typeof email === "string" && email.trim()) {
    payload.email = email.trim();
  }

  if (existing !== undefined && existing !== null) {
    await supabaseServiceRole
      .from("user_billing")
      .update({ ...payload })
      .eq("user_id", userId);
  } else {
    await supabaseServiceRole
      .from("user_billing")
      .upsert(payload, { onConflict: "user_id" });
  }
}
