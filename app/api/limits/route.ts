import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  getTrialStatus,
  getAiRepliesCountForUser,
  ensureTrialStarted,
} from "@/lib/billing";
import { isSubscriptionMode } from "@/lib/billing-mode";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in." },
        { status: 401 },
      );
    }

    let trialStatus = await getTrialStatus(user.id);
    let aiRepliesUsed: number | null = null;

    // Safety net for new users: if we're in subscription mode and this user
    // somehow doesn't have a billing row yet (0 limits), start their trial now.
    if (
      isSubscriptionMode() &&
      trialStatus.keywordsLimit === 0 &&
      trialStatus.subredditsLimit === 0
    ) {
      await ensureTrialStarted(user.id, user.email);
      trialStatus = await getTrialStatus(user.id);
    }

    if (trialStatus.aiRepliesLimit !== null) {
      aiRepliesUsed = await getAiRepliesCountForUser(user.id);
    }

    return NextResponse.json({
      keywordsLimit: trialStatus.keywordsLimit,
      subredditsLimit: trialStatus.subredditsLimit,
      aiRepliesLimit: trialStatus.aiRepliesLimit,
      aiRepliesUsed,
    });
  } catch (err) {
    console.error("LIMITS_API_ERROR", err);
    return NextResponse.json(
      { error: "Failed to load limits" },
      { status: 500 },
    );
  }
}

