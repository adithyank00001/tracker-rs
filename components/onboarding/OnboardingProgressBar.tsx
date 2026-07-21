"use client";

import { usePathname } from "next/navigation";
import { Progress } from "@/components/ui/progress";

const TOTAL_STEPS = 5;

/**
 * Shows onboarding progress as a single bar.
 * Uses pathname to detect current step (e.g. /onboarding/step-3 → 3).
 * Theme (primary) comes from parent .dashboard-theme.
 */
export function OnboardingProgressBar() {
  const pathname = usePathname();
  const match = pathname?.match(/\/onboarding\/step-(\d+)/);
  const currentStep = match ? Math.min(parseInt(match[1], 10), TOTAL_STEPS) : 1;
  const progressPercent = (currentStep / TOTAL_STEPS) * 100;

  return (
    <div className="w-full">
      <Progress value={progressPercent} className="h-2.5" />
    </div>
  );
}
