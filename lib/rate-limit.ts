import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Rate limiters for sensitive routes.
 * Uses Upstash Redis when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set.
 * If not set (e.g. dev without Redis), all requests are allowed.
 */

const env =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = env
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  : null;

/** 20 requests per 60 seconds for /api/generate-reply (expensive OpenAI calls) */
export const generateReplyLimiter =
  redis &&
  new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(20, "60 s"),
    prefix: "rl:generate-reply",
  });

/** 30 requests per 60 seconds for /auth/callback (OAuth token exchange) */
export const authCallbackLimiter =
  redis &&
  new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(30, "60 s"),
    prefix: "rl:auth-callback",
  });

export type RateLimitResult =
  | { success: true }
  | { success: false; remaining: number; reset: number };

/**
 * Check rate limit for /api/generate-reply. Returns { success } or { success, remaining, reset }.
 * If Redis is not configured, always returns { success: true }.
 */
export async function checkGenerateReplyLimit(
  identifier: string
): Promise<RateLimitResult> {
  if (!generateReplyLimiter) return { success: true };
  const res = await generateReplyLimiter.limit(identifier);
  if (res.success) return { success: true };
  return { success: false, remaining: res.remaining, reset: res.reset };
}

/**
 * Check rate limit for /auth/callback. Returns { success } or { success, remaining, reset }.
 * If Redis is not configured, always returns { success: true }.
 */
export async function checkAuthCallbackLimit(
  identifier: string
): Promise<RateLimitResult> {
  if (!authCallbackLimiter) return { success: true };
  const res = await authCallbackLimiter.limit(identifier);
  if (res.success) return { success: true };
  return { success: false, remaining: res.remaining, reset: res.reset };
}
