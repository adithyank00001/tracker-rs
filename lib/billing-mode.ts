export type BillingMode = "free" | "ltd" | "subs";

function normalizeMode(raw: string | undefined | null): BillingMode {
  const value = raw?.toLowerCase();
  if (value === "free") return "free";
  if (value === "subs" || value === "subscription") return "subs";
  // Default to lifetime deal if unset or invalid
  return "ltd";
}

/**
 * Returns the current billing mode for the app.
 * Controlled via the BILLING_MODE environment variable:
 *
 * - "free"  -> fully free, no payment checks
 * - "ltd"   -> lifetime deal (one-time payment)
 * - "subs"  -> subscription mode (recurring) – wiring to Dodo can be added later
 *
 * Any other value (or undefined) is treated as "ltd".
 */
export function getBillingMode(): BillingMode {
  return normalizeMode(process.env.BILLING_MODE);
}

export function isFreeMode(): boolean {
  return getBillingMode() === "free";
}

export function isLtdMode(): boolean {
  return getBillingMode() === "ltd";
}

export function isSubscriptionMode(): boolean {
  return getBillingMode() === "subs";
}

/**
 * Returns true when the landing page should use the "older" CTA:
 * URL input + Find leads in hero, Get Started buttons instead of checkout.
 * Used for both "free" and "subs" modes.
 */
export function useOlderCta(): boolean {
  const mode = getBillingMode();
  return mode === "free" || mode === "subs";
}

