"use server";

import { logger } from "@/lib/logger";
import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

/**
 * Updates alert product context.
 * Saves raw text only - AI summarization is handled by Worker 2.
 * Requires auth; only updates alerts owned by the current user.
 */
export async function updateAlertProductContext(formData: FormData) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    logger.error("AUTH_ERROR", "Unauthorized access to updateAlertProductContext", {
      error: authError?.message,
    });
    return;
  }

  const alertId = String(formData.get("alertId") || "").trim();
  const rawDescription = String(formData.get("rawDescription") || "");

  if (!alertId) {
    logger.error(
      "DB_UPDATE_ERROR",
      "Missing alertId in updateAlertProductContext",
      {}
    );
    return;
  }

  // Verify ownership: only allow update if this alert belongs to the current user
  const { data: alert, error: fetchError } = await supabase
    .from("alerts")
    .select("id, user_id")
    .eq("id", alertId)
    .eq("user_id", user.id)
    .single();

  if (fetchError || !alert) {
    logger.error("DB_UPDATE_ERROR", "Alert not found or access denied", {
      alertId,
      error: fetchError?.message,
    });
    return;
  }

  logger.info(
    "DB_UPDATE",
    "Updating alert product context",
    {
      alertId,
      descriptionLength: rawDescription.length,
      columns: ["product_description_raw"],
    }
  );

  const { error } = await supabase
    .from("alerts")
    .update({
      product_description_raw: rawDescription,
    })
    .eq("id", alertId)
    .eq("user_id", user.id);

  if (error) {
    logger.error(
      "DB_UPDATE_ERROR",
      "Failed to update alert product context",
      {
        alertId,
        message: error.message,
        code: (error as any).code,
      }
    );
    return;
  }

  logger.info(
    "DB_UPDATE",
    "Alert product context updated",
    {
      alertId,
      descriptionLength: rawDescription.length,
    }
  );

  revalidatePath("/dashboard");
}
