"use server";

import { createClient } from "@/utils/supabase/server";

type ReportBugResult =
  | { success: true }
  | { success: false; error: string };

export async function reportBug(
  reportText: string,
): Promise<ReportBugResult> {
  try {
    if (!reportText || typeof reportText !== "string") {
      return {
        success: false,
        error: "Please describe the bug before submitting.",
      };
    }

    const trimmed = reportText.trim();

    if (!trimmed) {
      return {
        success: false,
        error: "Bug description cannot be empty.",
      };
    }

    if (trimmed.length > 2000) {
      return {
        success: false,
        error:
          "Bug description is too long. Please keep it under 2000 characters.",
      };
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError) {
      console.error("reportBug: failed to fetch user", userError);
      return {
        success: false,
        error:
          "Could not verify your session. Please refresh the page and try again.",
      };
    }

    if (!user) {
      return {
        success: false,
        error: "You must be logged in to report a bug.",
      };
    }

    const email =
      user.email ??
      (user.user_metadata &&
        (user.user_metadata.email as string | undefined)) ??
      null;

    if (!email) {
      return {
        success: false,
        error:
          "We could not find your email address. Please contact support directly.",
      };
    }

    const { error: insertError } = await supabase
      .from("bug_report")
      .insert({
        user_id: user.id,
        user_email: email,
        report: trimmed,
      });

    if (insertError) {
      console.error("reportBug: failed to insert bug_report", insertError);
      return {
        success: false,
        error:
          "Could not save your bug report. Please try again or use WhatsApp instead.",
      };
    }

    return { success: true };
  } catch (error) {
    console.error("reportBug: unexpected error", error);
    return {
      success: false,
      error:
        "Something went wrong while sending your bug report. Please try again.",
    };
  }
}

