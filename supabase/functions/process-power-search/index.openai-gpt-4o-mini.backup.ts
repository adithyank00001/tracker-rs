/**
 * Process Power Search (Fan-Out) — Supabase Edge Function
 *
 * Triggered by Database Webhook on leads INSERT when is_power_search = true.
 * Processes a single lead: Stage 1 (Binary Relevance) → Stage 2 (Sales Intelligence + SEO title check) via OpenAI gpt-4o-mini,
 * then updates the lead in Supabase. Designed for sub-30s batch processing with parallel fan-out.
 */
declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

// @ts-ignore - Deno resolves this ESM URL at runtime
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const AI_MODEL = "gpt-4o-mini";
const STAGE1_MAX_BODY_CHARS = 1000;
const STAGE1_MAX_TOKENS = 10;
const STAGE2_MAX_TOKENS = 500;
const TEMPERATURE = 0.7;

const ALLOWED_INTENT_TAGS = [
  "Sales Potential",
  "Pain Point",
  "Competitor Mention",
  "Competitor Switch",
  "Marketing Potential",
  "Educational Marketing",
  "Future Buyer Signal",
  "General Discussion",
  "Off Topic",
];

const VALID_PRIMARY_INTENT = [
  "sales_potential",
  "pain_point",
  "competitor_switch",
  "marketing_potential",
  "educational_marketing",
  "future_buyer",
  "competitor_mention",
  "general_discussion",
  "off_topic",
];

const VALID_POSTER_TYPES = ["seeker", "partner_builder", "competitor"] as const;

const TAG_BASE_SCORES: Record<string, number> = {
  "Sales Potential": 95,
  "Competitor Switch": 85,
  "Pain Point": 75,
  "Marketing Potential": 70,
  "Educational Marketing": 60,
  "Future Buyer Signal": 55,
  "General Discussion": 25,
  "Competitor Mention": 10,
  "Off Topic": 0,
};

interface LeadRecord {
  id: string;
  title?: string | null;
  body?: string | null;
  alert_id?: string | null;
  is_power_search?: boolean;
  processing_status?: string | null;
}

interface WebhookPayload {
  type?: string;
  table?: string;
  record?: LeadRecord;
  old_record?: unknown;
}

interface Stage2Analysis {
  poster_type: string;
  intent_tags: string[];
  primary_intent: string;
  /** True when title looks like a Google-style search query (Worker 2 / Processor 5 parity). */
  is_seo_opportunity: boolean;
  ai_confidence: number;
  ai_analysis: string;
  suggested_angle?: string;
  opportunity_score?: number;
  priority?: string;
  action?: string;
}

function getSupabase(): any {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key);
}

async function fetchProductDescription(
  supabase: any,
  alertId: string
): Promise<string> {
  const { data: alert, error: alertError } = await supabase
    .from("alerts")
    .select("user_id")
    .eq("id", alertId)
    .single();

  if (alertError || !alert?.user_id) {
    throw new Error(alertError?.message ?? "Alert or user_id not found");
  }

  const { data: settings, error: settingsError } = await supabase
    .from("project_settings")
    .select("product_description_raw")
    .eq("user_id", alert.user_id)
    .single();

  if (settingsError || !settings) {
    throw new Error(settingsError?.message ?? "project_settings not found");
  }

  return (settings.product_description_raw as string) ?? "";
}

async function callOpenAI(
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number
): Promise<{ content: string }> {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY");

  const res = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      max_tokens: maxTokens,
      temperature: TEMPERATURE,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenAI API error: ${res.status} - ${text}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  return { content: content.trim() };
}

function stage1BinaryRelevance(
  title: string,
  body: string,
  productDescription: string
): Promise<{ relevant: boolean }> {
  const truncatedBody =
    body.length > STAGE1_MAX_BODY_CHARS ? body.slice(0, STAGE1_MAX_BODY_CHARS) : body;
  const systemPrompt = "Answer ONLY 'Yes' or 'No'.";
  const userPrompt = `Analyze the Reddit post below against the Product Description.

PRODUCT DESCRIPTION:
${productDescription}

REDDIT POST:
Title: ${title}
Body: ${truncatedBody}

DECISION:
Does this post contain ANY potential signal for sales, marketing, competitor activity, user milestones, or pain points relevant to the product?

CRITICAL RULE:
- You are a "Wide Net" filter.
- If the post is vaguely related, educational, a competitor promoting their own tool, or a user sharing a success story in this industry, answer 'Yes'.
- Only answer 'No' if it is completely off-topic (e.g., gaming, politics, unrelated spam).
- **If you are unsure, answer 'Yes'.**

Answer ONLY 'Yes' or 'No'.`;

  return callOpenAI(systemPrompt, userPrompt, STAGE1_MAX_TOKENS).then(({ content }) => {
    const relevant = content.toLowerCase().startsWith("yes");
    return { relevant };
  });
}

const STAGE2_SYSTEM_PROMPT = `You are a JSON-only lead classification API. Analyze Reddit posts against a PRODUCT_CONTEXT to classify sales leads. Output ONLY a valid JSON object — no markdown, no text outside JSON.`;

function buildStage2UserPrompt(
  title: string,
  body: string,
  productDescription: string
): string {
  return `Classify this Reddit post for lead generation.

PRODUCT CONTEXT: ${productDescription}

POST — Title: ${title}
Body: ${body}

CLASSIFICATION LOGIC (Follow Strictly)
STEP 1: WHO IS POSTING?

Scan for self-promotion signals: "I built", "I created", "my tool", "we built", "I launched", "check out", "just released", "our product", etc.

If YES then Compare their tool to the PRODUCT_CONTEXT above:
If promoting their own tool:
- Same core problem as PRODUCT_CONTEXT → poster_type: "competitor" → tag: "Competitor Mention" (LOW VALUE)
- Solving Different problem → poster_type: "partner_builder" → tag: "Marketing Potential" MANDATORY (HIGH VALUE — founder who could be a customer). Soft language like "would love feedback" still counts as self-promotion.

If NOT promoting their own tool:
- poster_type: "seeker" → go to STEP 2

STEP 2: DOMAIN CHECK (do before any tag)

Identify: (1) What subject/problem is the post about? (2) What modality/use-case? Compare both to PRODUCT_CONTEXT. If either doesn't match → "Off Topic". Same keyword ≠ same domain (e.g. "paid ad analytics" ≠ "organic monitoring"; "scheduling" ≠ "lead finding"; "community moderation" ≠ "lead gen"; "server monitoring" ≠ "social monitoring"). Off Topic overrides everything → score 0.

STEP 3: INTENT TAGS (assign ALL that apply)

HIGH INTENT
- "Sales Potential" — Explicitly asking for tool/product recommendations in PRODUCT_CONTEXT's domain.
- "Competitor Switch" — Complaining about a competitor OR asking for alternatives to one. VERY HIGH INTENT. Key signals: mentions a competitor by name, negative sentiment (too expensive, slow, buggy, limited), or explicitly asks "alternatives to X" / "anything better than X". User already understands the category — ready to switch. Can combine with Sales Potential + Pain Point. Do NOT use if they're promoting a competitor tool → that's "Competitor Mention".

MEDIUM-HIGH
- "Pain Point" — Frustrated/struggling with a problem PRODUCT_CONTEXT solves.
( Do NOT use Pain Point when the pain is about a different product/domain: e.g. "my back is killing me" / "need a standing desk" when PRODUCT_CONTEXT is software → Off Topic. "Need a CRM" when PRODUCT_CONTEXT is Reddit monitoring → Off Topic. Pain about a different category (desk, hardware, other tools) → Off Topic)
- "Marketing Potential" — Promoting their own tool which is not competing with PRODUCT_CONTEXT in any ways like solving same problem of PRODUCT_CONTEXT (mandatory for partner_builder)( Do NOT confuse with:
  - Promoting a COMPETING tool → Competitor Mention).

MEDIUM
- "Educational Marketing" — Asking "how to" / best practices in the domain. Not asking for a tool.
- "Future Buyer Signal" — Celebrating a milestone (launch, funding, growth) matching target customer profile.

LOW/NO INTENT
- "General Discussion" — Passive opinion/observation, no intent. ONLY use when nothing else fits.
- "Competitor Mention" — promoting a tool that COMPETES with the product related to PRODUCT_CONTEXT.(self-promo only about solving same problem of PRODUCT_CONTEXT,
  Do NOT confuse with:
  - user starts with pain point then mention their own tool as the solution for their own problem then it is - competitor mention (if it related to Product_CONTEXT)
  - User COMPLAINING about a competitor → use "Competitor Switch" instead
  - User asking about competitors → use "Sales Potential" or "Educational Marketing")
- "Off Topic" — Different category or modality than PRODUCT_CONTEXT.(  Do NOT label as Sales Potential or Pain Point when the post is about a different category or modality than PRODUCT_CONTEXT - label Off Topic.)

Common multi-tag combos: Sales Potential + Pain Point | Competitor Switch + Sales Potential + Pain Point | Marketing Potential + Future Buyer Signal | Educational Marketing + Pain Point

TAG CONSISTENCY RULES (VERY IMPORTANT):

- Map primary_intent to at least one matching intent_tag:
  - If primary_intent = "sales_potential"        → intent_tags MUST include "Sales Potential".
  - If primary_intent = "pain_point"            → intent_tags MUST include "Pain Point".
  - If primary_intent = "competitor_switch"     → intent_tags MUST include "Competitor Switch".
  - If primary_intent = "marketing_potential"   → intent_tags MUST include "Marketing Potential".
  - If primary_intent = "educational_marketing" → intent_tags MUST include "Educational Marketing".
  - If primary_intent = "future_buyer"          → intent_tags MUST include "Future Buyer Signal".
  - If primary_intent = "competitor_mention"    → intent_tags MUST include "Competitor Mention".
  - If primary_intent = "general_discussion"    → intent_tags MUST include "General Discussion".
  - If primary_intent = "off_topic"             → intent_tags MUST include "Off Topic".

- Use "General Discussion" ONLY when no other tag applies.
  - If primary_intent = "general_discussion", intent_tags can be just ["General Discussion"].
  - If primary_intent is NOT "general_discussion", you MUST NOT return only ["General Discussion"].
    In that case you MUST also include the tag that matches primary_intent (from the list above), and can add extra tags if they truly apply.

STEP 4: CONFIDENCE
1.0–0.9: Explicit, no ambiguity | 0.7–0.9: Clear but some interpretation | 0.5–0.7: Unclear | 0.3–0.5: Very vague. Default low when uncertain.

OUTPUT — return ONLY this JSON:

{
  "poster_type": "seeker" | "partner_builder" | "competitor",
  "intent_tags": [array of applicable tags],
  "primary_intent": "sales_potential"|"pain_point"|"competitor_switch"|"marketing_potential"|"educational_marketing"|"future_buyer"|"competitor_mention"|"general_discussion"|"off_topic",
  "is_seo_opportunity": true|false,
  "ai_confidence": 0.0–1.0,
  "ai_analysis": "2-3 plain sentences: what this person is doing, how to engage. Say 'the product' for PRODUCT_CONTEXT. No technical jargon, no internal terms like poster_type/seeker/partner_builder.",
  "suggested_angle": "One sentence: how to approach this lead to convert them."
}

Engagement angle by primary_intent (use in ai_analysis):
- sales_potential: Recommend the product directly, matching their stated need.
- competitor_switch: Acknowledge their pain with current tool, position the product as the fix.
- pain_point: Show empathy, introduce the product as the solution.
- marketing_potential: Compliment their tool, suggest the product helps them find customers.
- educational_marketing: Give helpful advice first, then mention the product as an automation.
- future_buyer: Congratulate milestone, suggest the product helps their next growth phase.
- competitor_mention/general_discussion/off_topic: Low value — no engagement recommended.

SEO_POTENTIAL_CHECK (TITLE ONLY — ignore body)
Title: ${title}

Decide if this Reddit post title looks like something a real person would type into Google.

A title has SEO potential if it:
- Reads like a question someone would Google (clear question or search phrase)
- May contain words like "why", "how", "what", "which", "best", "vs", "alternative", "review", "how to", "worth it", "top", "comparison" (high potential)
- Is about finding, comparing, or evaluating a tool/product/service etc.

A title does NOT have SEO potential if it:
- Is a personal story, rant, or opinion
- Is vague or conversational (e.g. "thoughts?", "anyone else feel this?")
- Is an announcement or self-promotion

Important rule: Use ONLY the title for this SEO decision. If you are unsure, set is_seo_opportunity to false.
`;
}

function computeOpportunityScore(aiResult: Stage2Analysis): {
  opportunity_score: number;
  priority: string;
  action: string;
} {
  const tags = aiResult.intent_tags ?? [];
  if (tags.length === 0 || tags.includes("Off Topic")) {
    return { opportunity_score: 0, priority: "NOISE", action: "ignore" };
  }

  const knownTags = tags.filter(
    (t) => typeof t === "string" && t in TAG_BASE_SCORES && t !== "Off Topic"
  );
  if (knownTags.length === 0) {
    return { opportunity_score: 0, priority: "NOISE", action: "ignore" };
  }

  knownTags.sort((a, b) => (TAG_BASE_SCORES[b] ?? 0) - (TAG_BASE_SCORES[a] ?? 0));
  const s1 = TAG_BASE_SCORES[knownTags[0]];
  const s2 = knownTags.length > 1 ? TAG_BASE_SCORES[knownTags[1]] : 0;
  const s3 = knownTags.length > 2 ? TAG_BASE_SCORES[knownTags[2]] : 0;

  let baseScore: number;
  if (knownTags.length === 1) baseScore = s1;
  else if (knownTags.length === 2) baseScore = s1 * 0.7 + s2 * 0.3;
  else baseScore = s1 * 0.6 + s2 * 0.25 + s3 * 0.15;

  const conf =
    typeof aiResult.ai_confidence === "number" &&
    aiResult.ai_confidence >= 0 &&
    aiResult.ai_confidence <= 1
      ? aiResult.ai_confidence
      : 0.5;
  const multiplier =
    conf >= 0.8 ? 1.0 : conf >= 0.6 ? 0.9 : conf >= 0.4 ? 0.75 : 0.6;
  let finalScore = baseScore * multiplier;

  const posterType = aiResult.poster_type ?? "seeker";
  if (posterType === "competitor") {
    finalScore = Math.min(finalScore, 15);
  } else if (
    posterType === "partner_builder" &&
    knownTags.includes("Marketing Potential")
  ) {
    finalScore += 10;
  }

  const opportunity_score = Math.max(0, Math.min(100, Math.round(finalScore)));
  let priority: string, action: string;
  if (opportunity_score >= 75) {
    priority = "HOT";
    action = "instant_alert";
  } else if (opportunity_score >= 50) {
    priority = "WARM";
    action = "daily_digest";
  } else if (opportunity_score >= 25) {
    priority = "COLD";
    action = "dashboard_only";
  } else {
    priority = "NOISE";
    action = "ignore";
  }

  return { opportunity_score, priority, action };
}

function sanitizeAiAnalysis(text: string): string {
  if (!text || typeof text !== "string") return "";
  const lines = text.trim().split(/\r?\n/);
  const skipLabels = ["Relevance", "Opportunity", "Type"];
  const filtered = lines.filter((line) => {
    const t = line.trim();
    if (!t) return false;
    if (skipLabels.includes(t)) return false;
    if (/^\d+\/100$/.test(t)) return false;
    if (t === "unknown") return false;
    return true;
  });
  return filtered.join("\n").replace(/\n{2,}/g, "\n").trim();
}

async function stage2SalesIntelligence(
  title: string,
  body: string,
  productDescription: string
): Promise<
  | { success: true; data: Stage2Analysis; isNoise: boolean }
  | { success: false; error: string }
> {
  const userPrompt = buildStage2UserPrompt(title, body, productDescription);
  const { content } = await callOpenAI(STAGE2_SYSTEM_PROMPT, userPrompt, STAGE2_MAX_TOKENS);

  let jsonText = content;
  if (content.startsWith("```")) {
    jsonText = content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  }

  let analysisData: Record<string, unknown>;
  try {
    analysisData = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    return { success: false, error: "Failed to parse JSON response" };
  }

  const required = [
    "poster_type",
    "intent_tags",
    "primary_intent",
    "ai_confidence",
    "ai_analysis",
  ];
  const missing = required.filter((f) => !(f in analysisData));
  if (missing.length > 0) {
    return { success: false, error: `Missing required fields: ${missing.join(", ")}` };
  }

  const data = analysisData as unknown as Stage2Analysis;
  data.poster_type = VALID_POSTER_TYPES.includes(
    data.poster_type as (typeof VALID_POSTER_TYPES)[number]
  )
    ? data.poster_type
    : "seeker";

  let tags = Array.isArray(data.intent_tags)
    ? data.intent_tags.filter(
        (t) =>
          typeof t === "string" &&
          ALLOWED_INTENT_TAGS.includes((t as string).trim())
      )
    : [];
  if (tags.length === 0) tags = ["General Discussion"];
  data.intent_tags = tags;

  data.primary_intent = VALID_PRIMARY_INTENT.includes(data.primary_intent)
    ? data.primary_intent
    : "general_discussion";

  data.is_seo_opportunity = analysisData.is_seo_opportunity === true;

  const isNoise =
    data.primary_intent === "off_topic" || data.poster_type === "competitor";
  if (isNoise) {
    return { success: true, data, isNoise: true };
  }

  const scoreResult = computeOpportunityScore(data);
  data.opportunity_score = scoreResult.opportunity_score;
  data.priority = scoreResult.priority;
  data.action = scoreResult.action;
  data.suggested_angle =
    typeof data.suggested_angle === "string" ? data.suggested_angle.trim() : "";

  return { success: true, data, isNoise: false };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  }

  let payload: WebhookPayload;
  try {
    payload = (await req.json()) as WebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const record = payload?.record ?? payload;
  if (!record || typeof record !== "object") {
    return new Response(JSON.stringify({ ok: true, skipped: "no record" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const lead = record as LeadRecord;
  if (lead.is_power_search !== true || lead.processing_status !== "new") {
    return new Response(
      JSON.stringify({ ok: true, skipped: "not power search or not new" }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const leadId = lead.id;
  const title = lead.title ?? "";
  const body = lead.body ?? "";
  const alertId = lead.alert_id;

  if (!title || !alertId) {
    const supabase = getSupabase();
    await supabase
      .from("leads")
      .update({ processing_status: "error", status: "error" })
      .eq("id", leadId);
    return new Response(
      JSON.stringify({ ok: true, error: "missing title or alert_id" }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  try {
    const supabase = getSupabase();
    const productDescription = await fetchProductDescription(supabase, alertId);
    if (!productDescription.trim()) {
      await supabase
        .from("leads")
        .update({ processing_status: "error", status: "error" })
        .eq("id", leadId);
      return new Response(
        JSON.stringify({ ok: true, error: "no product context" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    await supabase
      .from("leads")
      .update({ processing_status: "processing" })
      .eq("id", leadId);

    const stage1 = await stage1BinaryRelevance(title, body, productDescription);
    if (!stage1.relevant) {
      await supabase
        .from("leads")
        .update({ processing_status: "discarded", status: "discarded" })
        .eq("id", leadId);
      return new Response(
        JSON.stringify({ ok: true, leadId, result: "discarded" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const stage2 = await stage2SalesIntelligence(
      title,
      body,
      productDescription
    );
    if (!stage2.success) {
      const stage2ErrorMessage = (stage2 as { success: false; error: string }).error;
      await supabase
        .from("leads")
        .update({ processing_status: "error", status: "error" })
        .eq("id", leadId);
      return new Response(
        JSON.stringify({ ok: true, leadId, error: stage2ErrorMessage }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const d = stage2.data;

    if (stage2.isNoise) {
      await supabase
        .from("leads")
        .update({
          processing_status: "filtered",
          status: "filtered",
          primary_intent: d.primary_intent ?? "off_topic",
          poster_type: d.poster_type ?? null,
          intent_tags: d.intent_tags ?? [],
          is_seo_opportunity: d.is_seo_opportunity === true,
          ai_analysis: d.ai_analysis
            ? sanitizeAiAnalysis(d.ai_analysis)
            : null,
          ai_confidence:
            typeof d.ai_confidence === "number" &&
            d.ai_confidence >= 0 &&
            d.ai_confidence <= 1
              ? d.ai_confidence
              : null,
        })
        .eq("id", leadId);
      return new Response(
        JSON.stringify({ ok: true, leadId, result: "filtered" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    const savedAnalysis = d.ai_analysis
      ? sanitizeAiAnalysis(d.ai_analysis)
      : d.ai_analysis;
    await supabase
      .from("leads")
      .update({
        processing_status: "ready",
        status: "new",
        primary_intent: d.primary_intent,
        poster_type: d.poster_type ?? "seeker",
        ai_analysis: savedAnalysis,
        ai_confidence:
          typeof d.ai_confidence === "number" &&
          d.ai_confidence >= 0 &&
          d.ai_confidence <= 1
            ? d.ai_confidence
            : null,
        opportunity_score: d.opportunity_score ?? null,
        intent_tags: d.intent_tags ?? [],
        is_seo_opportunity: d.is_seo_opportunity === true,
        suggested_angle: d.suggested_angle ?? "",
      })
      .eq("id", leadId);

    return new Response(
      JSON.stringify({ ok: true, leadId, result: "ready" }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    try {
      const supabase = getSupabase();
      await supabase
        .from("leads")
        .update({ processing_status: "error", status: "error" })
        .eq("id", leadId);
    } catch {
      // ignore
    }
    return new Response(
      JSON.stringify({ ok: false, leadId, error: message }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
});
