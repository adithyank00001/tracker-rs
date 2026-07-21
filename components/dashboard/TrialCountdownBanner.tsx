"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Timer } from "lucide-react";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;
/** Trial length in days; used to cap the displayed "days left" so we never show more than this. */
const TRIAL_DAYS = 3;


type Props = {
  /** ISO date string when the trial ends. Only show when user is in trial and not expired. */
  trialEndsAt: string;
  /** 'sidebar' = compact layout for sidebar; default = inline banner. */
  variant?: "default" | "sidebar";
};

/**
 * Shows time left in free trial (days or hours) and a CTA to upgrade.
 * Trial = from registration (trial_started_at) for exactly 3 days.
 * "Days left" = rounded so day 1 of trial shows "3 days left"; once under 24h we show hours.
 */
export function TrialCountdownBanner({ trialEndsAt, variant = "default" }: Props) {
  const router = useRouter();

  const { label, isHours } = useMemo(() => {
    const endMs = new Date(trialEndsAt).getTime();
    const nowMs = Date.now();
    const diffMs = Math.max(0, endMs - nowMs);

    // Round up partial days so "just registered" shows the full trial length in days.
    const fullDaysRemaining = Math.min(
      TRIAL_DAYS,
      diffMs < MS_PER_DAY ? 0 : Math.ceil(diffMs / MS_PER_DAY)
    );

    if (fullDaysRemaining === 0) {
      // Less than 24 hours left: show hours
      const hours = Math.max(0, Math.floor(diffMs / MS_PER_HOUR));
      const displayHours = hours < 1 && diffMs > 0 ? 1 : hours;
      return {
        label: `${displayHours} ${displayHours === 1 ? "hour" : "hours"} left`,
        isHours: true,
      };
    }

    return {
      label: `${fullDaysRemaining} ${fullDaysRemaining === 1 ? "day" : "days"} left`,
      isHours: false,
    };
  }, [trialEndsAt]);

  if (variant === "sidebar") {
    return (
      <div className="rounded-lg border border-orange-300 bg-orange-50 dark:bg-orange-950/30 dark:border-orange-800 px-3 py-2.5 text-xs text-orange-900 dark:text-orange-100 shadow-sm flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Timer className="h-3.5 w-3.5 shrink-0 text-orange-600 dark:text-orange-400" aria-hidden />
          <span className="font-medium">
            Free trial: {label}
            {isHours && (
              <span className="text-orange-700/80 dark:text-orange-300/80 font-normal"> — upgrade to continue</span>
            )}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          className="w-full h-8 text-xs bg-orange-600 hover:bg-orange-700 text-white border-0"
          onClick={() => router.push("/dashboard?openPricing=1")}
        >
          Keep finding leads
        </Button>
      </div>
    );
  }

  return (
    <div className="mb-4 rounded-lg border border-orange-300 bg-orange-50 dark:bg-orange-950/30 dark:border-orange-800 px-4 py-3 text-sm text-orange-900 dark:text-orange-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <Timer className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" aria-hidden />
        <span className="font-medium">
          Free trial: {label}
          {isHours && (
            <span className="text-orange-700/80 dark:text-orange-300/80 font-normal ml-1">
              — upgrade to keep finding leads
            </span>
          )}
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        className="shrink-0 bg-orange-600 hover:bg-orange-700 text-white border-0"
        onClick={() => router.push("/dashboard?openPricing=1")}
      >
        Keep finding leads
      </Button>
    </div>
  );
}
