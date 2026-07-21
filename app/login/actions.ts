"use server";

import { createClient } from "@/utils/supabase/server";
import { supabase as supabaseServiceRole } from "@/lib/supabase";
import { ensureTrialStarted } from "@/lib/billing";
import { isSubscriptionMode } from "@/lib/billing-mode";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/**
 * Sign in with email and password
 */
export async function signInWithPassword(formData: FormData) {
  const supabase = await createClient();

  const redirectTo =
    (formData.get("redirectTo") as string | null) || "/dashboard";
  const mode = (formData.get("mode") as string | null) || null;

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  const { error, data } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: error.message };
  }

  // In subscription mode, set trial_started_at and email when user starts trial (first login/signup).
  if (data.user && isSubscriptionMode()) {
    await ensureTrialStarted(data.user.id, data.user.email);
  }

  // Check if user has completed onboarding steps
  if (data.user) {
    // If this login was initiated specifically for checkout,
    // skip onboarding redirects and just send the user back.
    if (mode === "checkout") {
      revalidatePath("/", "layout");
      redirect(redirectTo);
    }

    const { data: settings, error: settingsError } = await supabaseServiceRole
      .from("project_settings")
      .select("website_url, keywords")
      .eq("user_id", data.user.id)
      .maybeSingle();

    revalidatePath("/", "layout");

    // If no website_url, redirect to step 1
    if (!settings?.website_url) {
      redirect("/onboarding/step-1");
    }
    if (!settings.keywords || settings.keywords.length === 0) {
      redirect("/onboarding/step-2");
    }
    const { data: alerts } = await supabaseServiceRole
      .from("alerts")
      .select("id")
      .eq("user_id", data.user.id)
      .limit(1);
    const hasSubreddits = alerts && alerts.length > 0;
    if (!hasSubreddits) {
      redirect("/onboarding/step-3");
    }
    redirect("/dashboard");
  } else {
    revalidatePath("/", "layout");
    redirect("/dashboard");
  }
}

/**
 * Sign up with email and password
 */
export async function signUpWithPassword(formData: FormData) {
  const supabase = await createClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  if (!email || !password) {
    return { error: "Email and password are required" };
  }

  if (password.length < 6) {
    return { error: "Password must be at least 6 characters" };
  }

  const { error, data } = await supabase.auth.signUp({
    email,
    password,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/", "layout");

  // Send new users straight to onboarding. In subscription mode, also start their free trial.
  if (data.user && isSubscriptionMode()) {
    await ensureTrialStarted(data.user.id, data.user.email);
  }
  redirect("/onboarding/step-1");
}
