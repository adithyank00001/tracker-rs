import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";
import { getOnboardingStep } from "@/lib/onboarding";
import { OnboardingProgressBar } from "@/components/onboarding/OnboardingProgressBar";
import { BugReportFab } from "@/components/dashboard/BugReportFab";

/**
 * Onboarding Layout
 * Minimal layout without sidebar/navbar for focused onboarding experience.
 * Any authenticated user can access onboarding; limits are enforced elsewhere.
 */
export default async function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirectTo=/onboarding/step-1");
  }

  // Get the step the user should be on based on their progress
  const requiredStep = await getOnboardingStep();

  // If onboarding is complete, redirect to dashboard
  // This is the only redirect we do - we let users stay on their current step
  // Each step page will handle verifying the user should be on that step
  if (!requiredStep) {
    redirect("/dashboard");
  }

  // Don't redirect here - let the children render
  // Each step page will verify the user should be on that step
  return (
    <div className="dashboard-theme min-h-screen flex flex-col items-center bg-background overflow-y-auto relative">
      {/* Themed background: soft gradient using primary for a cohesive look */}
      <div className="fixed inset-0 -z-10 bg-gradient-to-b from-primary/5 via-background to-background" aria-hidden />
      <div className="w-full max-w-2xl min-w-0 flex flex-col items-center justify-center p-4 min-h-screen">
        {/* Progress bar just above the step card - both centered as one block */}
        <div className="w-full mb-6 md:mb-8">
          <OnboardingProgressBar />
        </div>
        <div className="onboarding-content w-full">
          {children}
        </div>
      </div>
      <BugReportFab />
    </div>
  );
}
