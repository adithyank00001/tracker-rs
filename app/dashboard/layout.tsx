import { DashboardLayoutClient } from "@/components/dashboard/DashboardLayoutClient";
import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { getOnboardingStep } from "@/lib/onboarding";
import { getSetupIssues } from "@/lib/setup-health";
import { getTrialStatus, hasActiveLtd } from "@/lib/billing";

/**
 * Dashboard Layout
 * Wraps all dashboard pages with the global navigation sidebar (desktop) or mobile drawer (small screens).
 * Server Layout Guard: Protects dashboard routes with authentication, onboarding completion, and active LTD.
 */
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Server-side authentication check
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // If onboarding not done, send to the right step
  const requiredStep = await getOnboardingStep();
  if (requiredStep) {
    redirect(requiredStep);
  }

  // Check for any setup issues to show as reminders in the dashboard
  const setupIssues = await getSetupIssues();

  // Trial banner: only for free (trial) users whose trial has not expired
  const trialStatus = await getTrialStatus(user.id);
  const trialBanner =
    trialStatus.isInTrial && !trialStatus.isExpired && trialStatus.trialEndsAt
      ? { trialEndsAt: trialStatus.trialEndsAt }
      : null;

  // Read billing row once so we can distinguish between
  // a user whose free trial ended vs a user whose paid
  // subscription ended when showing the locked state.
  const { data: billingRow } = await supabase
    .from("user_billing")
    .select("status, subscription_started_at")
    .eq("user_id", user.id)
    .maybeSingle();

  // Leads visibility: allow when user has active access (LTD, paid sub, or valid trial).
  // hasActiveLtd handles: LTD, subs tiers, trial (not expired), canceled-at-period-end.
  let canViewLeads = true;
  let lockedReason: "trial" | "subscription" | null = null;
  canViewLeads = await hasActiveLtd(supabase, user.id);

  if (!canViewLeads) {
    const status = (billingRow?.status as string | undefined) || "";
    const hasEverSubscribed = !!billingRow?.subscription_started_at;
    const hasSubscriptionHistory =
      hasEverSubscribed ||
      status === "past_due" ||
      status === "canceled" ||
      status === "canceled_at_period_end";

    lockedReason = hasSubscriptionHistory ? "subscription" : "trial";
  }

  return (
    <DashboardLayoutClient
      setupIssues={setupIssues}
      trialBanner={trialBanner}
      canViewLeads={canViewLeads}
      lockedReason={lockedReason}
    >
      {children}
    </DashboardLayoutClient>
  );
}
