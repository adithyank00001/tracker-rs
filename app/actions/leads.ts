"use server";

import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

/**
 * Permanently delete a lead from the database
 * RLS policies ensure users can only delete their own leads
 * (via the alerts relationship)
 */
export async function deleteLead(leadId: string) {
  try {
    const supabase = await createClient();

    // Get the authenticated user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, error: "Unauthorized. Please log in." };
    }

    // Delete the lead - RLS will ensure user can only delete their own leads
    const { error } = await supabase.from("leads").delete().eq("id", leadId);

    if (error) {
      console.error("Error deleting lead:", error);
      return { success: false, error: error.message };
    }

    // Revalidate the dashboard to reflect the deletion
    revalidatePath("/dashboard");

    return { success: true };
  } catch (error) {
    console.error("Unexpected error deleting lead:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete lead",
    };
  }
}

/**
 * Toggle the "seen" status for a lead
 * RLS policies ensure users can only update their own interactions
 */
export async function markLeadAsSeen(leadId: string) {
  try {
    const supabase = await createClient();

    // Get the authenticated user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, error: "Unauthorized. Please log in." };
    }

    // First, check if interaction exists
    const { data: existing } = await supabase
      .from("user_lead_interactions")
      .select("is_seen, is_saved")
      .eq("user_id", user.id)
      .eq("lead_id", leadId)
      .maybeSingle();

    const newSeenStatus = existing?.is_seen ? false : true;

    // Upsert the interaction (create or update)
    const { error } = await supabase.from("user_lead_interactions").upsert(
      {
        user_id: user.id,
        lead_id: leadId,
        is_seen: newSeenStatus,
        is_saved: existing?.is_saved ?? false,
      },
      {
        onConflict: "user_id,lead_id",
      },
    );

    if (error) {
      console.error("Error marking lead as seen:", error);
      return { success: false, error: error.message };
    }

    // Revalidate the dashboard to reflect the change
    revalidatePath("/dashboard");

    return { success: true, is_seen: newSeenStatus };
  } catch (error) {
    console.error("Unexpected error marking lead as seen:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to mark lead as seen",
    };
  }
}

/**
 * Toggle the "saved" status for a lead
 * RLS policies ensure users can only update their own interactions
 */
export async function markLeadAsSaved(leadId: string) {
  try {
    const supabase = await createClient();

    // Get the authenticated user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, error: "Unauthorized. Please log in." };
    }

    // First, check if interaction exists
    const { data: existing } = await supabase
      .from("user_lead_interactions")
      .select("is_seen, is_saved")
      .eq("user_id", user.id)
      .eq("lead_id", leadId)
      .maybeSingle();

    const newSavedStatus = existing?.is_saved ? false : true;

    // Upsert the interaction (create or update)
    const { error } = await supabase.from("user_lead_interactions").upsert(
      {
        user_id: user.id,
        lead_id: leadId,
        is_seen: existing?.is_seen ?? false,
        is_saved: newSavedStatus,
      },
      {
        onConflict: "user_id,lead_id",
      },
    );

    if (error) {
      console.error("Error marking lead as saved:", error);
      return { success: false, error: error.message };
    }

    // Revalidate the dashboard to reflect the change
    revalidatePath("/dashboard");

    return { success: true, is_saved: newSavedStatus };
  } catch (error) {
    console.error("Unexpected error marking lead as saved:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to mark lead as saved",
    };
  }
}

/**
 * Batch fetch interactions for multiple leads
 * Returns a map of lead_id -> { is_seen, is_saved }
 */
export async function getLeadInteractions(leadIds: string[]): Promise<{
  success: boolean;
  error?: string;
  interactions: Record<string, { is_seen: boolean; is_saved: boolean }>;
}> {
  try {
    const supabase = await createClient();

    // Get the authenticated user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        error: "Unauthorized. Please log in.",
        interactions: {},
      };
    }

    if (leadIds.length === 0) {
      return { success: true, interactions: {} };
    }

    // Fetch all interactions for the user and the specified leads
    const { data, error } = await supabase
      .from("user_lead_interactions")
      .select("lead_id, is_seen, is_saved")
      .eq("user_id", user.id)
      .in("lead_id", leadIds);

    if (error) {
      console.error("Error fetching lead interactions:", error);
      return { success: false, error: error.message, interactions: {} };
    }

    // Create a map of lead_id -> { is_seen, is_saved }
    const interactions: Record<
      string,
      { is_seen: boolean; is_saved: boolean }
    > = {};
    if (data) {
      for (const interaction of data) {
        interactions[interaction.lead_id] = {
          is_seen: interaction.is_seen ?? false,
          is_saved: interaction.is_saved ?? false,
        };
      }
    }

    return { success: true, interactions };
  } catch (error) {
    console.error("Unexpected error fetching lead interactions:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to fetch lead interactions",
      interactions: {},
    };
  }
}
