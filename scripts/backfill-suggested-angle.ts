/**
 * One-off script: for leads where suggested_angle is a duplicate of ai_analysis,
 * generate a new suggested_angle from the post title and body using Gemini, then update the DB.
 *
 * Run from project root:
 *   npx tsx scripts/backfill-suggested-angle.ts
 *
 * Requires: .env.local with NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENROUTER_API_KEY (or GEMINI_API_KEY)
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { createClient } from "@supabase/supabase-js";
import { AI_DEFAULT_MODEL } from "../lib/ai-config";
import { generateContent } from "../lib/gemini";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const openRouterKey = process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  console.error("Missing Supabase env (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)");
  process.exit(1);
}
if (!openRouterKey) {
  console.error("Missing OPENROUTER_API_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

function normalize(s: string | null | undefined): string {
  if (s == null) return "";
  return String(s).trim();
}

async function generateSuggestedAngle(title: string, body: string): Promise<string> {
  const userContent = `Post title: ${title}\n\nPost body:\n${body.slice(0, 3000)}`;
  const systemPrompt =
    "You are a sales assistant. Given a Reddit post (title and body), reply with exactly one short sentence: how to approach this person when replying to turn them into a customer. Be direct and practical. Do not use bullet points or labels. Output only the single sentence, nothing else.";
  const text = await generateContent(systemPrompt, userContent, {
    model: AI_DEFAULT_MODEL,
    maxTokens: 120,
    temperature: 0.5,
  });
  return text.slice(0, 500);
}

async function main() {
  console.log("Fetching leads that have ai_analysis but no suggested_angle (or duplicate)...\n");

  const { data: allLeads, error: fetchError } = await supabase
    .from("leads")
    .select("id, title, body, ai_analysis, suggested_angle")
    .not("ai_analysis", "is", null)
    .neq("ai_analysis", "");

  if (fetchError) {
    console.error("Fetch error:", fetchError.message);
    process.exit(1);
  }

  // Include leads where suggested_angle is empty/null OR where it duplicates ai_analysis
  const toProcess = (allLeads || []).filter((row) => {
    const angle = normalize(row.suggested_angle);
    const analysis = normalize(row.ai_analysis);
    return angle === "" || angle === analysis;
  });

  console.log(`Total leads with ai_analysis: ${(allLeads || []).length}`);
  console.log(`Leads to generate suggested_angle for: ${toProcess.length}\n`);

  if (toProcess.length === 0) {
    console.log("Nothing to backfill.");
    process.exit(0);
  }

  let updated = 0;
  let failed = 0;

  for (let i = 0; i < toProcess.length; i++) {
    const lead = toProcess[i];
    const title = lead.title || "";
    const body = lead.body || "";
    process.stdout.write(`[${i + 1}/${toProcess.length}] id=${lead.id} ... `);

    try {
      const newAngle = await generateSuggestedAngle(title, body);
      if (!newAngle) {
        console.log("skip (empty)");
        failed++;
        continue;
      }

      const { error: updateError } = await supabase
        .from("leads")
        .update({ suggested_angle: newAngle })
        .eq("id", lead.id);

      if (updateError) {
        console.log("error:", updateError.message);
        failed++;
      } else {
        console.log("ok");
        updated++;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log("error:", msg);
      failed++;
    }

    // Avoid rate limits
    if (i < toProcess.length - 1) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  console.log(`\nDone. Updated: ${updated}, Failed: ${failed}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
