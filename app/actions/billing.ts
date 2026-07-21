"use server";

import { createClient } from "@/utils/supabase/server";
import { supabase as supabaseServiceRole } from "@/lib/supabase";

type CancelSubscriptionResult =
  | { success: true; message: string; periodEndsAt: string }
  | { success: false; error: string };

/**
 * Cancel a user's subscription at the end of the current billing period.
 * User keeps access until subscription_period_ends_at.
 */
export async function cancelSubscription(): Promise<CancelSubscriptionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  // Get user's subscription details
  const { data: billing, error: fetchError } = await supabaseServiceRole
    .from("user_billing")
    .select("dodo_subscription_id, status, subscription_period_ends_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError || !billing) {
    return { success: false, error: "Could not find billing information" };
  }

  if (!billing.dodo_subscription_id) {
    return { success: false, error: "No active subscription found" };
  }

  if (billing.status !== "active") {
    return {
      success: false,
      error: `Subscription is already ${billing.status}`,
    };
  }

  // Call Dodo API to cancel subscription at next billing date
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) {
    return { success: false, error: "Payment API not configured" };
  }

  const dodoEnv = process.env.DODO_ENV;
  const dodoBaseUrl =
    dodoEnv && dodoEnv.toLowerCase() === "test"
      ? "https://test.dodopayments.com"
      : "https://live.dodopayments.com";

  try {
    const response = await fetch(
      `${dodoBaseUrl}/subscriptions/${billing.dodo_subscription_id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          cancel_at_next_billing_date: true,
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      console.error("Dodo cancel subscription failed:", {
        status: response.status,
        body: errorText,
      });
      return {
        success: false,
        error: "Failed to cancel subscription. Please contact support.",
      };
    }

    const subscription = (await response.json()) as {
      next_billing_date?: string;
      cancel_at_next_billing_date?: boolean;
    };

    // Update user_billing status to canceled_at_period_end
    const periodEndsAt =
      subscription.next_billing_date || billing.subscription_period_ends_at;

    const { error: updateError } = await supabaseServiceRole
      .from("user_billing")
      .update({
        status: "canceled_at_period_end",
        subscription_period_ends_at: periodEndsAt,
      })
      .eq("user_id", user.id);

    if (updateError) {
      console.error("Failed to update billing status:", updateError);
      return {
        success: false,
        error: "Subscription cancelled but status update failed",
      };
    }

    return {
      success: true,
      message: "Your subscription has been cancelled. You'll keep access until the end of your billing period.",
      periodEndsAt: periodEndsAt || "",
    };
  } catch (error) {
    console.error("Error cancelling subscription:", error);
    return {
      success: false,
      error: "An unexpected error occurred. Please try again.",
    };
  }
}

type GetSubscriptionDetailsResult =
  | {
      success: true;
      status: string;
      planType: string;
      periodEndsAt: string | null;
      subscriptionId: string | null;
    }
  | { success: false; error: string };

/**
 * Get current user's subscription details for display in billing settings.
 */
export async function getSubscriptionDetails(): Promise<GetSubscriptionDetailsResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Not authenticated" };
  }

  const { data: billing, error } = await supabaseServiceRole
    .from("user_billing")
    .select(
      "status, plan_type, subscription_period_ends_at, dodo_subscription_id"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !billing) {
    return { success: false, error: "Could not find billing information" };
  }

  return {
    success: true,
    status: billing.status,
    planType: billing.plan_type,
    periodEndsAt: billing.subscription_period_ends_at,
    subscriptionId: billing.dodo_subscription_id,
  };
}
