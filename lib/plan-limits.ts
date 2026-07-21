/**
 * CENTRAL PLAN LIMITS CONFIGURATION
 *
 * Edit the numbers here to change limits across the entire application.
 * After changing these values:
 * 1. Next.js app will automatically use new limits (UI + enforcement)
 * 2. Manually update Gas-worker/gas-worker-1.js PLAN_KEYWORD_LIMITS at the top of that file
 */

export type PlanId = "trial" | "starter" | "growth" | "pro" | "ltd";

export interface PlanLimits {
  keywords: number;
  subreddits: number;
  aiReplies: number | null; // null = unlimited
}

/**
 * Plan limits configuration
 * These values control both UI display and technical enforcement
 */
export const PLAN_LIMITS_CONFIG: Record<PlanId, PlanLimits> = {
  trial: {
    keywords: 5,
    subreddits: 5,
    aiReplies: 30, // unlimited during trial
  },
  starter: {
    keywords: 5,
    subreddits: 5,
    aiReplies: 50,
  },
  growth: {
    keywords: 10,
    subreddits: 8,
    aiReplies: 100, // unlimited
  },
  pro: {
    keywords: 15,
    subreddits: 10,
    aiReplies: null, // unlimited
  },
  ltd: {
    keywords: 5,
    subreddits: 5,
    aiReplies: 50, // unlimited
  },
};

/**
 * Map subscription plan types (subs_1, subs_2, subs_3) to plan IDs
 */
export const PLAN_TYPE_TO_ID: Record<string, PlanId> = {
  free: "trial",
  subs_1: "starter",
  subs_2: "growth",
  subs_3: "pro",
  starter: "starter",
  growth: "growth",
  pro: "pro",
  ltd: "ltd",
  subs: "starter", // legacy fallback
};

/**
 * Get limits for a given plan type
 */
export function getPlanLimits(planType: string): PlanLimits {
  const planId = PLAN_TYPE_TO_ID[planType] || "trial";
  return PLAN_LIMITS_CONFIG[planId];
}

/**
 * Generate feature strings for pricing display
 */
export function getPlanFeatureStrings(planId: PlanId): {
  keywords: string;
  subreddits: string;
  aiReplies: string;
} {
  const limits = PLAN_LIMITS_CONFIG[planId];
  return {
    keywords: `${limits.keywords} tracked keywords`,
    subreddits: `${limits.subreddits} tracked subreddits`,
    aiReplies:
      limits.aiReplies === null
        ? "Unlimited AI replies (custom)"
        : `${limits.aiReplies} AI replies (custom)`,
  };
}

// Export individual limits for backward compatibility
export const TRIAL_KEYWORDS_LIMIT = PLAN_LIMITS_CONFIG.trial.keywords;
export const TRIAL_SUBREDDITS_LIMIT = PLAN_LIMITS_CONFIG.trial.subreddits;
export const LTD_KEYWORDS_LIMIT = PLAN_LIMITS_CONFIG.ltd.keywords;
export const LTD_SUBREDDITS_LIMIT = PLAN_LIMITS_CONFIG.ltd.subreddits;
