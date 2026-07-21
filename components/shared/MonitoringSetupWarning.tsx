import { AlertTriangle } from "lucide-react";

/**
 * Visible warning that keywords/subreddits drive lead quality.
 * Used in onboarding and scraper settings.
 */
export function MonitoringSetupWarning() {
  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-500/60 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-50"
    >
      <div className="flex gap-3">
        <AlertTriangle
          className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
          aria-hidden
        />
        <div className="space-y-1">
          <p className="text-sm font-semibold leading-none">Important</p>
          <p className="text-sm leading-snug">
            AI suggestions are a starting point — they may not fit your product.
            Review and edit these carefully. Your keywords and subreddits decide
            which leads you get.
          </p>
        </div>
      </div>
    </div>
  );
}
