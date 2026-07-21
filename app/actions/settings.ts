"use server";

import { logger } from "@/lib/logger";
import { createClient } from "@/utils/supabase/server";
import { supabase as supabaseServiceRole } from "@/lib/supabase";
import { revalidatePath } from "next/cache";
import { createErrorResponse, getUserMessage } from "@/lib/error-codes";
import { getTrialStatus } from "@/lib/billing";

/**
 * Settings update action
 * Updates project_settings, alerts, and client_profiles (first available row)
 */
export async function updateSettings(formData: FormData) {
  // Direct console.log to ensure we see this even if logger fails
  console.log(
    "[DEBUG] updateSettings FUNCTION CALLED - NEW CODE VERSION",
    new Date().toISOString(),
  );

  try {
    logger.info(
      "AI_DEBUG",
      "updateSettings FUNCTION CALLED - NEW CODE VERSION",
      {
        timestamp: new Date().toISOString(),
      },
    );
  } catch (loggerError) {
    console.error("[DEBUG] Logger error:", loggerError);
  }

  // Use service role client to bypass RLS for server-side operations
  const supabase = supabaseServiceRole;

  console.log("[DEBUG] Supabase client initialized");

  // Get real user from Supabase auth
  const authClient = await createClient();
  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser();

  if (authError || !user) {
    logger.error("AUTH_ERROR", "Unauthorized access to updateSettings", {
      error: authError?.message,
    });
    return createErrorResponse("AUTH_REQUIRED", {
      authError: authError?.message,
    });
  }

  const userId = user.id;

  logger.info("AI_DEBUG", "updateSettings USER ID CHECK", {
    hasUserId: !!userId,
    userId: userId || "none",
  });

  // Extract form data (check if keys exist to determine which sections to update)
  const hasProductDescription = formData.has("productDescription");
  const hasKeywords = formData.has("keywords");
  const hasSubreddits = formData.has("subreddits");
  const hasRemovedSubreddits = formData.has("removedSubreddits");
  const hasSlackWebhook = formData.has("slackWebhookUrl");
  const hasDiscordWebhook = formData.has("discordWebhookUrl");
  const hasNotificationEmail = formData.has("notificationEmail");
  const hasEmailNotifications = formData.has("emailNotificationsEnabled");
  const hasSlackNotifications = formData.has("slackNotificationsEnabled");
  const hasDiscordNotifications = formData.has("discordNotificationsEnabled");
  const hasWebsiteUrl = formData.has("websiteUrl");

  const rawDescription = hasProductDescription
    ? String(formData.get("productDescription") || "")
    : "";
  const keywordsJson = hasKeywords
    ? String(formData.get("keywords") || "[]")
    : "[]";
  const subredditsJson = hasSubreddits
    ? String(formData.get("subreddits") || "[]")
    : "[]";
  const removedSubredditsJson = hasRemovedSubreddits
    ? String(formData.get("removedSubreddits") || "[]")
    : "[]";
  const slackWebhookUrl = hasSlackWebhook
    ? String(formData.get("slackWebhookUrl") || "")
    : "";
  const discordWebhookUrl = hasDiscordWebhook
    ? String(formData.get("discordWebhookUrl") || "")
    : "";
  const notificationEmail = hasNotificationEmail
    ? String(formData.get("notificationEmail") || "").trim()
    : "";
  const emailNotificationsEnabled = hasEmailNotifications
    ? formData.get("emailNotificationsEnabled") === "true"
    : undefined;
  const slackNotificationsEnabled = hasSlackNotifications
    ? formData.get("slackNotificationsEnabled") === "true"
    : undefined;
  const discordNotificationsEnabled = hasDiscordNotifications
    ? formData.get("discordNotificationsEnabled") === "true"
    : undefined;
  const websiteUrl = hasWebsiteUrl
    ? String(formData.get("websiteUrl") || "").trim()
    : "";

  console.log("[DEBUG] Form data extracted:", {
    rawDescriptionLength: rawDescription.length,
    rawDescriptionPreview: rawDescription.substring(0, 50),
    hasDescription: !!rawDescription,
  });

  logger.info("AI_DEBUG", "updateSettings FORM DATA EXTRACTED", {
    rawDescriptionLength: rawDescription.length,
    rawDescriptionPreview: rawDescription.substring(0, 50),
    hasDescription: !!rawDescription,
    trimmedLength: rawDescription.trim().length,
  });

  // Parse keywords array (now sent as JSON like subreddits)
  let keywords: string[] = [];
  try {
    keywords = JSON.parse(keywordsJson);
    if (!Array.isArray(keywords)) keywords = [];
  } catch (error) {
    // Fallback: try parsing as comma-separated string for backward compatibility
    const keywordsString = keywordsJson;
    if (keywordsString && !keywordsString.startsWith("[")) {
      keywords = keywordsString
        .split(",")
        .map((k) => k.trim())
        .filter((k) => k.length >= 2);
    }
  }

  // Parse subreddits array
  let subreddits: string[] = [];
  try {
    subreddits = JSON.parse(subredditsJson);
    if (!Array.isArray(subreddits)) subreddits = [];
  } catch (error) {
    logger.error("PARSE_SUBREDDITS_ERROR", "Failed to parse subreddits JSON", {
      error: error instanceof Error ? error.message : String(error),
      subredditsJson,
    });
    subreddits = [];
  }

  // Parse removedSubreddits array (subreddits the user permanently removed via X)
  let removedSubreddits: string[] = [];
  if (hasRemovedSubreddits) {
    try {
      removedSubreddits = JSON.parse(removedSubredditsJson);
      if (!Array.isArray(removedSubreddits)) removedSubreddits = [];
    } catch (error) {
      logger.error(
        "PARSE_REMOVED_SUBREDDITS_ERROR",
        "Failed to parse removedSubreddits JSON",
        {
          error: error instanceof Error ? error.message : String(error),
          removedSubredditsJson,
        },
      );
      removedSubreddits = [];
    }
  }

  // Log parsed subreddits for debugging
  logger.info("PARSED_SUBREDDITS", "Parsed subreddits from form", {
    userId,
    subredditsCount: subreddits.length,
    subreddits,
    subredditsJson,
    hasSubreddits,
  });

  logger.info("SETTINGS_UPDATE_START", "Settings form received", {
    userId,
    descriptionLength: rawDescription.length,
    keywordsCount: keywords.length,
    subredditsCount: subreddits.length,
    hasWebhook: !!slackWebhookUrl,
  });

  // Resolve limits: 5 keywords + 5 subreddits during free trial, higher for paid
  const trialStatus = await getTrialStatus(userId);
  const maxKeywords = trialStatus.keywordsLimit;
  const maxSubreddits = trialStatus.subredditsLimit;

  // Helper to normalize subreddit names consistently
  const normalizeSubredditName = (subreddit: string): string => {
    let clean = String(subreddit || "")
      .trim()
      .toLowerCase();
    if (clean.startsWith("r/")) {
      clean = clean.slice(2);
    }
    return clean;
  };

  // Clean and validate keywords
  const cleanedKeywords = keywords
    .map((k) => String(k).trim())
    .filter((k) => k.length >= 2);

  const limitedKeywords =
    cleanedKeywords.length > maxKeywords
      ? cleanedKeywords.slice(0, maxKeywords)
      : cleanedKeywords;

  try {
    // Update project_settings if any project settings fields are provided
    if (
      hasKeywords ||
      hasProductDescription ||
      hasWebsiteUrl ||
      hasSlackWebhook ||
      hasDiscordWebhook ||
      hasNotificationEmail ||
      hasEmailNotifications ||
      hasSlackNotifications ||
      hasDiscordNotifications
    ) {
      const settingsPayload: {
        user_id: string;
        product_description_raw?: string;
        keywords?: string[];
        website_url?: string;
        slack_webhook_url?: string | null;
        discord_webhook_url?: string | null;
        notification_email?: string | null;
        email_notifications_enabled?: boolean;
        slack_notifications_enabled?: boolean;
        discord_notifications_enabled?: boolean;
      } = {
        user_id: userId,
      };

      if (hasProductDescription) {
        settingsPayload.product_description_raw = rawDescription;
      }

      if (hasKeywords) {
        // Store full cleaned keyword list in the database.
        // Plan-based limits are enforced in the worker and UI.
        settingsPayload.keywords = cleanedKeywords;
      }

      if (hasWebsiteUrl) {
        settingsPayload.website_url = websiteUrl || undefined;
      }

      // Notification settings
      if (hasSlackWebhook) {
        settingsPayload.slack_webhook_url = slackWebhookUrl.trim() || null;
      }

      if (hasDiscordWebhook) {
        settingsPayload.discord_webhook_url = discordWebhookUrl.trim() || null;
      }

      if (hasNotificationEmail) {
        settingsPayload.notification_email = notificationEmail || null;
      }

      if (hasEmailNotifications) {
        settingsPayload.email_notifications_enabled = emailNotificationsEnabled;
      }

      if (hasSlackNotifications) {
        settingsPayload.slack_notifications_enabled = slackNotificationsEnabled;
      }

      if (hasDiscordNotifications) {
        settingsPayload.discord_notifications_enabled =
          discordNotificationsEnabled;
      }

      logger.info("SETTINGS_UPDATE", "Upserting settings to database", {
        userId,
        descriptionLength: rawDescription.length,
        keywordCount: limitedKeywords.length,
        operation: "upsert",
      });

      const { error: settingsError } = await supabase
        .from("project_settings")
        .upsert(settingsPayload, { onConflict: "user_id" });

      logger.info("AI_DEBUG", "updateSettings AFTER DB SAVE", {
        hasError: !!settingsError,
        errorMessage: settingsError?.message || "none",
        errorCode: settingsError?.code || "none",
      });

      if (settingsError) {
        logger.error(
          "SETTINGS_UPDATE_ERROR",
          "Failed to update project_settings",
          {
            message: settingsError.message,
            code: (settingsError as any).code,
          },
        );
        return createErrorResponse("SETTINGS_SAVE_FAILED", {
          dbError: settingsError.message,
          code: (settingsError as any).code,
        });
      }
    }

    // Update alerts for this user if subreddits are provided
    // Sync alerts table with submitted subreddits:
    // - New subreddit in list  -> INSERT
    // - Subreddit removed      -> SET is_active = false (can't delete due to foreign key with leads)
    // - Existing               -> Do nothing
    // Note: Process subreddits if the key exists (even if array is empty, to allow removing all)
    if (hasSubreddits) {
      // Normalize and deduplicate submitted subreddits
      const cleanedSubredditsRaw = Array.from(
        new Set(
          subreddits
            .map((s) => {
              let clean = String(s || "")
                .trim()
                .toLowerCase();
              if (clean.startsWith("r/")) {
                clean = clean.slice(2);
              }
              return clean;
            })
            .filter((s) => s.length > 0),
        ),
      );
      // Enforce trial limit: max subreddits (e.g. 5 during trial)
      const cleanedSubreddits =
        cleanedSubredditsRaw.length > maxSubreddits
          ? cleanedSubredditsRaw.slice(0, maxSubreddits)
          : cleanedSubredditsRaw;

      // Fetch existing alerts for this user (including inactive ones to properly sync)
      const { data: existingAlerts } = await supabase
        .from("alerts")
        .select("id, subreddit, is_active, is_hidden")
        .eq("user_id", userId);

      const alerts = existingAlerts ?? [];

      // Separate active / inactive / hidden alerts (for logging + inserts)
      const activeAlerts = alerts.filter((a) => a.is_active === true);
      const inactiveAlerts = alerts.filter((a) => a.is_active === false);
      const hiddenAlerts = alerts.filter((a) => a.is_hidden === true);

      // Normalize existing alerts for comparison (handle any "r/" prefix or casing differences)
      const activeSet = new Set(
        activeAlerts.map((a) => normalizeSubredditName(a.subreddit)),
      );
      const inactiveSet = new Set(
        inactiveAlerts.map((a) => normalizeSubredditName(a.subreddit)),
      );

      // Build desired set (normalized) for this save
      const desiredSet = new Set(cleanedSubreddits);

      // Find subreddits to add:
      // - If not in active set AND not in inactive set AND not already hidden -> truly new, need to INSERT
      const hiddenSet = new Set(
        hiddenAlerts.map((a) => normalizeSubredditName(a.subreddit)),
      );
      const toInsert = cleanedSubreddits.filter(
        (s) => !activeSet.has(s) && !inactiveSet.has(s) && !hiddenSet.has(s),
      );

      // Debug logging
      logger.info("SUBREDDIT_SYNC_DEBUG", "Subreddit sync analysis", {
        userId,
        cleanedSubreddits,
        existingAlertsCount: alerts.length,
        activeAlertsCount: activeAlerts.length,
        inactiveAlertsCount: inactiveAlerts.length,
        activeAlerts: activeAlerts.map((a) => ({
          id: a.id,
          subreddit: a.subreddit,
          is_active: a.is_active,
        })),
        toInsert,
      });

      let alertsError: any = null;

      // Insert new alerts (only truly new ones that don't exist at all)
      if (!alertsError && toInsert.length > 0) {
        const insertPayload = toInsert.map((subreddit) => ({
          user_id: userId,
          subreddit,
          is_active: true,
          is_hidden: false,
        }));

        const { error } = await supabase.from("alerts").insert(insertPayload);

        if (error) {
          alertsError = error;
        }
      }

      // At this point, all relevant alerts for this user exist (previous + any new inserts).
      // Compute per-row desired state using canonical rows per subreddit to avoid duplicate actives.
      // IMPORTANT: we consider *all* alerts here (including hidden) so re-adding a hidden subreddit
      // can flip is_hidden back to false and reactivate the existing row.
      const relevantAlerts = alerts;

      // Choose one canonical alert row per normalized subreddit (first occurrence in relevantAlerts).
      const canonicalByName = new Map<string, string>();
      for (const a of relevantAlerts) {
        const name = normalizeSubredditName(a.subreddit);
        if (!canonicalByName.has(name)) {
          canonicalByName.set(name, a.id);
        }
      }

      const idsToActivate: string[] = [];
      const idsToDeactivate: string[] = [];
      const idsToHideDuplicates: string[] = [];
      const idsToUnhide: string[] = [];

      for (const a of relevantAlerts) {
        const name = normalizeSubredditName(a.subreddit);
        const canonicalId = canonicalByName.get(name);
        const isCanonical = canonicalId === a.id;
        const shouldBeActive = desiredSet.has(name);
        const isHidden = a.is_hidden === true;

        if (!isCanonical) {
          // Non-canonical duplicates should always be inactive AND hidden
          if (a.is_active) {
            idsToDeactivate.push(a.id);
          }
          idsToHideDuplicates.push(a.id);
          continue;
        }

        if (shouldBeActive) {
          if (!a.is_active) {
            idsToActivate.push(a.id);
          }
          if (isHidden) {
            idsToUnhide.push(a.id);
          }
        } else {
          if (a.is_active) {
            idsToDeactivate.push(a.id);
          }
        }
      }

      if (!alertsError && idsToActivate.length > 0) {
        const { error: activateError } = await supabase
          .from("alerts")
          .update({ is_active: true })
          .in("id", idsToActivate);

        if (activateError) {
          logger.error(
            "ACTIVATE_ALERTS_ERROR",
            "Failed to activate desired alerts by ID",
            {
              userId,
              error: activateError.message,
              code: activateError.code,
              cleanedSubreddits,
              idsToActivate,
            },
          );
          alertsError = activateError;
        }
      }

      if (!alertsError && idsToDeactivate.length > 0) {
        const { error: deactivateError } = await supabase
          .from("alerts")
          .update({ is_active: false })
          .in("id", idsToDeactivate);

        if (deactivateError) {
          logger.error(
            "DEACTIVATE_ALERTS_ERROR",
            "Failed to deactivate alerts by ID",
            {
              userId,
              error: deactivateError.message,
              code: deactivateError.code,
              idsToDeactivate,
            },
          );
          alertsError = deactivateError;
        }
      }

      // Unhide any canonical alerts that should now be visible/active again
      if (!alertsError && idsToUnhide.length > 0) {
        const { error: unhideError } = await supabase
          .from("alerts")
          .update({ is_hidden: false })
          .in("id", idsToUnhide);

        if (unhideError) {
          logger.error(
            "UNHIDE_ALERTS_ERROR",
            "Failed to unhide re-added subreddits",
            {
              userId,
              error: unhideError.message,
              code: unhideError.code,
              idsToUnhide,
            },
          );
          alertsError = unhideError;
        }
      }

      // Hide any duplicate rows so each subreddit appears only once in the UI
      if (!alertsError && idsToHideDuplicates.length > 0) {
        const { error: hideDupError } = await supabase
          .from("alerts")
          .update({ is_hidden: true, is_active: false })
          .in("id", idsToHideDuplicates);

        if (hideDupError) {
          logger.error(
            "HIDE_DUP_ALERTS_ERROR",
            "Failed to hide duplicate subreddit alerts",
            {
              userId,
              error: hideDupError.message,
              code: hideDupError.code,
              idsToHideDuplicates,
            },
          );
          alertsError = hideDupError;
        }
      }

      if (alertsError) {
        logger.error("SETTINGS_UPDATE_ERROR", "Failed to update alerts", {
          message: alertsError.message,
          code: (alertsError as any).code,
        });
        return createErrorResponse("DB_UPDATE_FAILED", {
          dbError: alertsError.message,
          code: (alertsError as any).code,
        });
      }
    }

    // Apply permanent subreddit removals (close X) by hiding alerts for this user
    if (hasRemovedSubreddits && removedSubreddits.length > 0) {
      // Normalize removed subreddits the same way as cleanedSubreddits
      const removedNormalized = Array.from(
        new Set(removedSubreddits.map((s) => normalizeSubredditName(s))),
      ).filter((s) => s.length > 0);

      if (removedNormalized.length > 0) {
        const { data: allAlerts, error: fetchRemovedError } = await supabase
          .from("alerts")
          .select("id, subreddit, is_active, is_hidden")
          .eq("user_id", userId);

        if (fetchRemovedError) {
          logger.error(
            "FETCH_REMOVED_ALERTS_ERROR",
            "Failed to fetch alerts for removedSubreddits",
            {
              message: fetchRemovedError.message,
              code: (fetchRemovedError as any).code,
            },
          );
          return createErrorResponse("DB_UPDATE_FAILED", {
            dbError: fetchRemovedError.message,
            code: (fetchRemovedError as any).code,
          });
        }

        const alertsForUser = allAlerts ?? [];
        const toHideIds = alertsForUser
          .filter((a) =>
            removedNormalized.includes(normalizeSubredditName(a.subreddit)),
          )
          .map((a) => a.id);

        if (toHideIds.length > 0) {
          const { error: hideError } = await supabase
            .from("alerts")
            .update({ is_active: false, is_hidden: true })
            .in("id", toHideIds);

          if (hideError) {
            logger.error(
              "HIDE_ALERTS_ERROR",
              "Failed to hide removed subreddits",
              {
                message: hideError.message,
                code: (hideError as any).code,
              },
            );
            return createErrorResponse("DB_UPDATE_FAILED", {
              dbError: hideError.message,
              code: (hideError as any).code,
            });
          }
        }
      }
    }

    logger.info(
      "SETTINGS_UPDATE_SUCCESS",
      "All settings updated successfully",
      {
        descriptionLength: rawDescription.length,
        keywordCount: cleanedKeywords.length,
        subredditsCount: subreddits.length,
      },
    );

    revalidatePath("/dashboard/settings");
    return { success: true };
  } catch (error) {
    logger.error("SETTINGS_UPDATE_ERROR", "Unexpected error", {
      error: error instanceof Error ? error.message : String(error),
    });
    return createErrorResponse("UNKNOWN_ERROR", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Fetch current settings (first available row)
 */
export async function getSettings() {
  const supabase = await createClient();

  // Get real user from Supabase auth
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    logger.error("AUTH_ERROR", "Unauthorized access to getSettings", {
      error: authError?.message,
    });
    // Keep the original return shape for this function: { error: string }
    return { error: getUserMessage("AUTH_REQUIRED") };
  }

  const userId = user.id;

  try {
    // Fetch project settings and alerts (notification settings now in project_settings)
    const [settingsResult] = await Promise.all([
      supabase
        .from("project_settings")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    // Get all user's active alerts (multiple subreddits)
    // Only return active alerts - deactivated ones are hidden
    const { data: userAlerts } = await supabase
      .from("alerts")
      .select("subreddit")
      .eq("user_id", userId)
      .eq("is_active", true);

    return {
      projectSettings: settingsResult.data || null,
      alerts: userAlerts || [], // Array of { subreddit: string }
    };
  } catch (error) {
    logger.error("SETTINGS_FETCH_ERROR", "Failed to fetch settings", {
      error: error instanceof Error ? error.message : String(error),
    });
    // Keep the original return shape for this function: { error: string }
    return { error: getUserMessage("SETTINGS_LOAD_FAILED") };
  }
}

/**
 * Test webhook by calling Google Apps Script with test payload
 * This uses the same gas-worker-3.js code path as production notifications
 */
export async function testWebhookViaWorker(
  webhookUrl: string,
  type: "slack" | "discord",
): Promise<{ success: boolean; error?: string; debugLogs?: unknown[] }> {
  try {
    const gasWebhookUrl = process.env.GAS_WEBHOOK_URL;
    if (!gasWebhookUrl) {
      return {
        success: false,
        error: "GAS_WEBHOOK_URL is not configured. Set it in your environment.",
      };
    }

    if (!webhookUrl || !type) {
      return createErrorResponse("MISSING_REQUIRED_FIELD");
    }

    // Create test payload that gas-worker-3.js will recognize
    const testPayload = {
      test: true,
      webhookUrl: webhookUrl.trim(),
      type: type,
    };

    logger.info("WEBHOOK_TEST_START", "Testing webhook via gas-worker", {
      type,
      webhookUrlPreview: webhookUrl.substring(0, 50) + "...",
    });

    const response = await fetch(gasWebhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(testPayload),
    });

    if (!response.ok) {
      logger.error("WEBHOOK_TEST_ERROR", "Failed to call gas-worker", {
        status: response.status,
        statusText: response.statusText,
      });
      return createErrorResponse("NOTIFICATION_SERVICE_UNAVAILABLE", {
        status: response.status,
        statusText: response.statusText,
      });
    }

    const result = await response.json();

    if (result.success) {
      logger.info(
        "WEBHOOK_TEST_SUCCESS",
        "Test notification sent successfully",
        {
          type,
        },
      );
      return { success: true };
    } else {
      const debugLogs = Array.isArray(result.debug_logs)
        ? result.debug_logs
        : [];
      logger.error("WEBHOOK_TEST_ERROR", "Test notification failed", {
        error: result.error || result.message,
        debug_logs: debugLogs,
      });
      // Determine which webhook failed based on type
      const errorKey =
        type === "slack" ? "SLACK_WEBHOOK_FAILED" : "DISCORD_WEBHOOK_FAILED";
      return {
        ...createErrorResponse(errorKey, {
          error: result.error || result.message,
        }),
        debugLogs,
      };
    }
  } catch (error) {
    logger.error("WEBHOOK_TEST_ERROR", "Unexpected error testing webhook", {
      error: error instanceof Error ? error.message : String(error),
    });
    return createErrorResponse("WEBHOOK_TEST_FAILED", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
