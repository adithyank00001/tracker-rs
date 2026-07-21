import { createClient } from "@/utils/supabase/server";
import { supabase as supabaseServiceRole } from "@/lib/supabase";
import { ensureTrialStarted } from "@/lib/billing";
import { isSubscriptionMode } from "@/lib/billing-mode";
import { NextResponse } from "next/server";
import { type NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext = searchParams.get("next");
  const mode = searchParams.get("mode");

  if (code) {
    const supabase = await createClient();
    const { error, data } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const forwardedHost = request.headers.get("x-forwarded-host"); // original origin before load balancer
      const isLocalEnv = process.env.NODE_ENV === "development";

      const buildRedirectUrl = (path: string) => {
        if (isLocalEnv) {
          return `${origin}${path}`;
        }
        if (forwardedHost) {
          return `https://${forwardedHost}${path}`;
        }
        return `${origin}${path}`;
      };

      // If this auth callback is part of the checkout flow,
      // skip onboarding logic entirely and just send the user back.
      if (mode === "checkout") {
        const next = requestedNext || "/pricing";
        return NextResponse.redirect(buildRedirectUrl(next));
      }

      // In subscription mode, set trial_started_at and email when user starts trial (e.g. OAuth login).
      if (isSubscriptionMode()) {
        await ensureTrialStarted(data.user.id, data.user.email);
      }

      // Check if user has completed onboarding steps
      const { data: settings, error: settingsError } = await supabaseServiceRole
        .from("project_settings")
        .select("website_url, keywords")
        .eq("user_id", data.user.id)
        .maybeSingle();

      // Determine redirect destination
      // Always check onboarding status first - only use requestedNext if onboarding is complete
      let next: string;
      if (!settings?.website_url) {
        // No website_url - redirect to step 1
        next = "/onboarding/step-1";
      } else if (!settings.keywords || settings.keywords.length === 0) {
        // Has website_url but no keywords - redirect to step 2
        next = "/onboarding/step-2";
      } else {
        // Check if user has subreddits in alerts table (step 3)
        const { data: alerts } = await supabaseServiceRole
          .from("alerts")
          .select("id")
          .eq("user_id", data.user.id)
          .limit(1);

        const hasSubreddits = alerts && alerts.length > 0;

        if (!hasSubreddits) {
          // Has website_url and keywords but no subreddits - redirect to step 3
          next = "/onboarding/step-3";
        } else {
          // User has completed onboarding - use requested redirect or default to dashboard
          next = requestedNext || "/dashboard";
        }
      }

      return NextResponse.redirect(buildRedirectUrl(next));
    }
  }

  // Return the user to an error page with instructions
  return NextResponse.redirect(`${origin}/login?error=auth_callback_error`);
}
