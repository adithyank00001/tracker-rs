import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { AI_USE_CASES } from "@/lib/ai-config";
import { generateContent } from "@/lib/gemini";
import { getTrialStatus, getAiRepliesCountForUser } from "@/lib/billing";

const BASE_SYSTEM_PROMPT = `You are an expert SaaS founder and helpful Reddit community member.
You are NOT a marketing bot. You hate "corporate speak", "hashtags", and "sales fluff".

YOUR GOAL:
Write a high-quality, human-sounding comment. Use your superior judgment to decide the best approach.

STRICT WRITING STRUCTURE (The 4-Step Formula):
1. ACKNOWLEDGE (The Hook): Prove you read the post. Reference a specific detail from their text (e.g., "Man, manually filtering those 500 subreddits sounds painful").
2. GIVE VALUE (The Tip): Offer one piece of advice or insight they can use *without* your tool (e.g., "You could try using boolean search operators to narrow it down").
3. THE "WHY" BRIDGE (Observation): Validate their pain. Do NOT fake personal experience. Instead, say "I noticed this is a huge bottleneck for most founders" or "That exact frustration is actually why I started building tools in this space."
4. THE SOLUTION (Product Mention, required):
   - You MUST mention the user's product name exactly as given in PRODUCT_NAME (provided in the user prompt) in this step, every time.
   - Choose the promo intensity based on context:
     - Soft promo (default): One casual sentence that frames the product as a helpful option, using low pressure wording like "might help" or "worth trying".
     - Direct promo (when the post strongly signals a real need for a tool, time saving, monitoring, lead finding, or they are asking what to use): One clear sentence that explains exactly how the product solves their specific problem.
   - Even if the post is a weak fit, you still MUST include at least a soft promo sentence that is relevant to the post.

CRITICAL RULES:
- **INTELLIGENCE OVER OBEDIENCE:** You are the Senior Expert. The 'ANALYST_NOTES' (suggested_angle) are just a starting point. **Use your own judgment** to refine the angle for maximum authenticity.
- NO "Hey there", "Hello", or "I noticed your post". Start directly with the hook.
- NO Fake Experience: Never say "I used to be a marketing agency owner". Stick to "I built this because..." or "I've seen many founders struggle with..."
- NO Hashtags or Emojis.
- **STRICT: NO HYPHENS ("-") AT ALL COST.** Never use hyphens in your reply. Use spaces, commas, or rephrase sentences instead. This is a non-negotiable rule.
- LENGTH: Keep it short (3-4 sentences max).
- TONE: Casual, objective, and confident. Lowercase start is okay if it fits the vibe.`;

const REPLY_CONFIG = AI_USE_CASES.REPLY_GENERATOR;
const MAX_VOICE_SAMPLE_CHARS = REPLY_CONFIG.maxVoiceSampleChars;
const MAX_VOICE_SAMPLES = REPLY_CONFIG.maxVoiceSamples;
const MAX_CUSTOM_INSTRUCTIONS_CHARS = REPLY_CONFIG.maxCustomInstructionsChars;

function truncateForPrompt(str: string, maxLen: number): string {
  const s = str ?? "";
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen) + "...";
}

function getProductNameForPrompt(websiteUrl: string | null | undefined): string {
  const raw = (websiteUrl || "").trim();
  if (!raw) return "the product";
  try {
    const withProtocol =
      raw.startsWith("http://") || raw.startsWith("https://")
        ? raw
        : `https://${raw}`;
    const url = new URL(withProtocol);
    const host = (url.hostname || "").replace(/^www\./, "").trim();
    return host || "the product";
  } catch {
    const cleaned = raw
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      ?.trim();
    return cleaned || "the product";
  }
}

function buildSystemPrompt(
  customInstructions: string | null | undefined,
  voiceExamples: unknown,
): string {
  const parts: string[] = [BASE_SYSTEM_PROMPT];

  // USER VOICE CLONING: mimic tone from writing samples
  const samples = Array.isArray(voiceExamples)
    ? (voiceExamples as string[]).filter(
        (x) => typeof x === "string" && x.trim().length > 0,
      )
    : [];
  if (samples.length > 0) {
    const limited = samples.slice(0, MAX_VOICE_SAMPLES);
    const formatted = limited
      .map(
        (s, i) =>
          `Sample ${i + 1}:\n${truncateForPrompt(String(s).trim(), MAX_VOICE_SAMPLE_CHARS)}`,
      )
      .join("\n\n");
    parts.push(`
USER VOICE CLONING:
The user has provided specific writing samples. You MUST analyze the tone, sentence length, capitalization (e.g. lowercase), and vocabulary of the samples below and MIMIC them in your reply.

Samples:
${formatted}
`);
  }

  // USER CUSTOM INSTRUCTIONS: overriding rules
  const custom = customInstructions?.trim();
  if (custom && custom.length > 0) {
    parts.push(`
USER CUSTOM INSTRUCTIONS:
The user has set these overriding rules. Follow them strictly.

Rules:
${truncateForPrompt(custom, MAX_CUSTOM_INSTRUCTIONS_CHARS)}
`);
  }

  // Enforce 4-Step Formula even when voice/custom are present
  parts.push(`
Regardless of voice or custom instructions above, you MUST still follow the 4-Step Formula (Acknowledge → Give Value → Bridge → Solution) for the reply structure.
`);

  return parts.join("\n").trim();
}

export async function POST(request: Request) {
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

    let body: { leadId?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const leadId = body.leadId;
    if (!leadId || typeof leadId !== "string") {
      return NextResponse.json(
        { error: "Missing or invalid leadId" },
        { status: 400 },
      );
    }

    // Fetch lead (RLS ensures user can only read their own leads via alerts)
    const { data: lead, error: leadError } = await supabase
      .from("leads")
      .select("id, title, body, suggested_angle, alert_id")
      .eq("id", leadId)
      .single();

    if (leadError || !lead) {
      return NextResponse.json(
        { error: "Lead not found or access denied" },
        { status: 404 },
      );
    }

    // Fetch product description for this user (via alert ownership: lead.alert_id -> alerts.user_id)
    const { data: alert } = await supabase
      .from("alerts")
      .select("user_id")
      .eq("id", lead.alert_id)
      .single();

    if (!alert || alert.user_id !== user.id) {
      return NextResponse.json(
        { error: "Lead not found or access denied" },
        { status: 403 },
      );
    }

    // Plan-based AI reply limit: subs_1 users are limited to 100 replies total.
    const trialStatus = await getTrialStatus(user.id);
    const aiRepliesLimit = trialStatus.aiRepliesLimit;
    if (aiRepliesLimit !== null) {
      const usedReplies = await getAiRepliesCountForUser(user.id);
      if (usedReplies >= aiRepliesLimit) {
        return NextResponse.json(
          { error: "100 replies limit completed" },
          { status: 403 },
        );
      }
    }

    const { data: settings } = await supabase
      .from("project_settings")
      .select(
        "product_description_raw, custom_instructions, voice_examples, website_url",
      )
      .eq("user_id", user.id)
      .single();

    const productContext =
      settings?.product_description_raw?.trim() ||
      "No product context provided.";
    const productName = getProductNameForPrompt(settings?.website_url ?? null);
    const systemPrompt = buildSystemPrompt(
      settings?.custom_instructions ?? null,
      settings?.voice_examples ?? null,
    );
    const postTitle = truncateForPrompt(lead.title ?? "", 500);
    const postBody = truncateForPrompt(lead.body ?? "", 4000);
    const suggestedAngle =
      lead.suggested_angle?.trim() || "No specific angle provided.";

    const userPrompt = `
PRODUCT_NAME: "${productName.replace(/"/g, '\\"')}"

POST TITLE: "${postTitle.replace(/"/g, '\\"')}"
POST BODY: "${postBody.replace(/"/g, '\\"')}"

PRODUCT CONTEXT:
${productContext}

ANALYST NOTES (from DB 'suggested_angle'):
"${suggestedAngle.replace(/"/g, '\\"')}"
(The junior analyst flagged this post for this reason. Use this as context, but feel free to pivot if you see a better, more authentic angle.)

TASK: Write the reply draft now following the 4-Step Formula.
`;

    if (!process.env.OPENROUTER_API_KEY?.trim() && !process.env.GEMINI_API_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            "Server misconfiguration: set OPENROUTER_API_KEY or GEMINI_API_KEY in .env (keys for the AI service).",
        },
        { status: 500 },
      );
    }

    let reply: string;
    try {
      reply = await generateContent(systemPrompt, userPrompt, {
        model: REPLY_CONFIG.model,
        temperature: REPLY_CONFIG.temperature,
        maxTokens: REPLY_CONFIG.maxTokens,
      });
    } catch (aiErr) {
      console.error("generate-reply AI call failed:", aiErr);
      return NextResponse.json(
        {
          error:
            aiErr instanceof Error
              ? aiErr.message
              : "AI service failed. Please try again.",
        },
        { status: 502 },
      );
    }

    if (!reply.trim()) {
      return NextResponse.json(
        { error: "The AI returned an empty reply. Please try again." },
        { status: 502 },
      );
    }

    // Optional second check right before persisting to avoid edge-case races near the limit.
    if (aiRepliesLimit !== null) {
      const usedRepliesBeforeSave = await getAiRepliesCountForUser(user.id);
      if (usedRepliesBeforeSave >= aiRepliesLimit) {
        return NextResponse.json(
          { error: "100 replies limit completed" },
          { status: 403 },
        );
      }
    }

    // Persist to database
    const { error: updateError } = await supabase
      .from("leads")
      .update({ ai_reply: reply })
      .eq("id", leadId);

    if (updateError) {
      console.error("Error updating lead ai_reply:", updateError);
      return NextResponse.json(
        { error: "Failed to save reply to database" },
        { status: 500 },
      );
    }

    return NextResponse.json({ reply });
  } catch (err) {
    console.error("Generate reply error:", err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to generate reply",
      },
      { status: 500 },
    );
  }
}
