"use server";

import { createClient } from "@/utils/supabase/server";

type PowerSearchResult = {
  success: boolean;
  message?: string;
  error?: string;
};

/**
 * Trigger a one-time Instant Leads Search run for the current user.
 * - Enforces auth.
 * - Enforces one-time usage only after a run that produced leads (power_search_used_at is set when leads are found, not when the search is started).
 * - Fires a background request to GAS Worker 5 and returns immediately.
 */
export async function powerSearch(
  timeframe: "week" | "month" | "year" = "year",
): Promise<PowerSearchResult> {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      error: "Unauthorized. Please log in to use Instant Leads Search.",
    };
  }

  const userId = user.id;

  const gasUrl = process.env.GAS_SEARCH_WORKER_URL;
  const gasToken = process.env.GAS_SEARCH_WORKER_TOKEN;

  if (!gasUrl || !gasToken) {
    return {
      success: false,
      error:
        "Instant Leads Search is not configured. Please contact support or the project owner.",
    };
  }

  const {
    data: settings,
    error: settingsError,
  } = await supabase
    .from("project_settings")
    .select("id, power_search_used_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (settingsError) {
    return {
      success: false,
      error:
        "We couldn't load your project settings for Instant Leads Search. Please try again.",
    };
  }

  if (!settings) {
    return {
      success: false,
      error:
        "Please finish setting up your Scraper Settings before using Instant Leads Search.",
    };
  }

  if (settings.power_search_used_at) {
    const { data: alertRows } = await supabase
      .from("alerts")
      .select("id")
      .eq("user_id", userId)
      .eq("is_active", true);
    const alertIds = (alertRows ?? []).map((r) => r.id);
    if (alertIds.length > 0) {
      const { count, error: countError } = await supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("is_power_search", true)
        .in("alert_id", alertIds);
      if (!countError && (count ?? 0) > 0) {
        return {
          success: false,
          error: "Instant Leads Search can only be used once.",
        };
      }
    }
  }

  const payload = {
    user_id: userId,
    token: gasToken,
    timeframe,
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(gasUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const text = await response.text();
    let parsed: { success?: boolean; error?: string } = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      // ignore parse errors
    }

    if (!response.ok) {
      return {
        success: false,
        error:
          parsed.error ||
          `Instant Leads Search service returned an error (${response.status}). Please try again later.`,
      };
    }

    if (parsed.success === false && parsed.error) {
      return {
        success: false,
        error: parsed.error,
      };
    }

    return {
      success: true,
      message:
        "Instant Leads Search started. New leads will appear here automatically when ready.",
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes("abort")) {
      return {
        success: true,
        message:
          "Instant Leads Search is running. It may take a few minutes. New leads will appear automatically when ready.",
      };
    }
    return {
      success: false,
      error:
        "Instant Leads Search request could not be started. Please check your connection and try again.",
    };
  }
}

/**
 * Mark Instant Leads Search as used for the current user.
 * Call this only when a run has produced leads (so they cannot run again).
 */
export async function markPowerSearchAsUsed(): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Unauthorized" };

  const { data: settings, error: fetchError } = await supabase
    .from("project_settings")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (fetchError || !settings) return { ok: false, error: "Settings not found" };

  const { error: updateError } = await supabase
    .from("project_settings")
    .update({ power_search_used_at: new Date().toISOString() })
    .eq("id", settings.id);
  if (updateError) return { ok: false, error: updateError.message };
  return { ok: true };
}

