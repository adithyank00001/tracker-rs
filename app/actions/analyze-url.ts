"use server";

import * as cheerio from "cheerio";
import { AI_USE_CASES } from "@/lib/ai-config";
import { ensureTrialStarted, getTrialStatus } from "@/lib/billing";
import { isSubscriptionMode } from "@/lib/billing-mode";
import {
  generateContent,
  generateContentWithGemini3FlashPreview,
} from "@/lib/gemini";
import { logger } from "@/lib/logger";
import { createClient } from "@/utils/supabase/server";

/**
 * Validates if a string is a valid URL
 */
function isValidUrl(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Fetches website content with timeout and proper headers
 */
async function fetchWebsite(url: string): Promise<string> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return await response.text();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Request timeout: Website took too long to respond");
    }
    throw error;
  }
}

/**
 * Fetches website content via Jina AI Reader API as plain text.
 * Used as a fallback for sites that are hard to scrape with raw HTML (e.g. SPAs, blocked bots).
 */
async function fetchWebsiteWithJina(url: string): Promise<string> {
  const apiKey = process.env.JINA_API_KEY;

  if (!apiKey || !apiKey.trim()) {
    throw new Error("Jina API key not configured");
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

  try {
    // Jina Reader: prepend r.jina.ai to the full target URL
    const jinaUrl = `https://r.jina.ai/${url}`;

    const response = await fetch(jinaUrl, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        Accept: "text/plain",
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`Jina reader error! status: ${response.status}`);
    }

    const text = (await response.text()).trim();

    if (!text) {
      throw new Error("Jina reader returned empty content");
    }

    return text;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Jina reader timeout: Website took too long to respond");
    }
    throw error;
  }
}

/**
 * Extracts visible text from HTML using cheerio
 * Excludes scripts, styles, and navigation elements
 */
function extractVisibleText(html: string): string {
  const $ = cheerio.load(html);

  // Remove unwanted elements
  $("script, style, nav, header, footer, aside, .navbar, .nav, .menu").remove();

  // Get text from body
  const bodyText = $("body").text();

  // Clean up whitespace
  return bodyText.replace(/\s+/g, " ").replace(/\n+/g, "\n").trim();
}

/** Sanitize keyword: allow only letters, numbers, spaces. */
function sanitizeKeyword(s: string): string {
  return s.replace(/[^a-zA-Z0-9 ]/g, "").trim();
}

/** Sanitize subreddit: strip r/ prefix, allow only letters, numbers, underscore, lowercase. */
function sanitizeSubreddit(s: string): string {
  let t = s.trim().toLowerCase();
  if (t.startsWith("r/")) t = t.slice(2);
  return t.replace(/[^a-zA-Z0-9_]/g, "").trim();
}

/**
 * Legacy parser stub kept only so old unreachable code typechecks.
 * New logic uses two-stage helpers instead.
 */
function parseAnalyzeResponse(_raw: string): {
  description: string;
  keywords: string[];
  subreddits: string[];
} | null {
  return null;
}

type AiCallResult = {
  text: string;
  usedFallback: boolean;
  geminiErrors: string[];
};

/**
 * Low-level helper: call Gemini 3 Flash via Google key(s) with OpenRouter fallback.
 * Keeps existing key priority and logging, returns raw text.
 */
async function callAiWithFallback(
  trimmedUrl: string,
  systemPrompt: string,
  userPrompt: string,
  options: {
    temperature: number;
    maxTokens: number;
    responseMimeType?: "application/json";
  },
): Promise<AiCallResult> {
  const model = AI_USE_CASES.WEBSITE_CONTENT_ANALYZER.model;
  const timer = logger.startTimer("AI_ANALYZE_WEBSITE_OPENROUTER");
  logger.info(
    "AI_ANALYZE_WEBSITE",
    "Calling OpenRouter model for website analysis",
    { url: trimmedUrl, model },
  );

  try {
    const text = await generateContent(systemPrompt, userPrompt, {
      model,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      responseMimeType: options.responseMimeType,
    });
    timer.end();
    logger.info("AI_ANALYZE_WEBSITE", "OpenRouter call completed", {
      model,
      responsePreview: text.substring(0, 120),
    });
    return { text, usedFallback: false, geminiErrors: [] };
  } catch (error) {
    timer.end();
    const message = error instanceof Error ? error.message : String(error);
    logger.error("AI_ANALYZE_WEBSITE", "OpenRouter call failed", {
      url: trimmedUrl,
      model,
      error: message,
    });
    throw error;
  }
}

/** Parse Stage 2 JSON response with only keywords and subreddits; strip markdown code fence if present. */
function parseKeywordsAndSubreddits(
  raw: string,
  keywordCount: number,
  subredditCount: number,
): {
  keywords: string[];
  subreddits: string[];
} {
  const trimmed = raw.trim();
  let jsonStr = trimmed;
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/);
  if (fenceMatch) jsonStr = fenceMatch[1].trim();
  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    const rawKeywords = Array.isArray(parsed.keywords) ? parsed.keywords : [];
    const rawSubreddits = Array.isArray(parsed.subreddits)
      ? parsed.subreddits
      : [];

    const keywords = (rawKeywords as unknown[])
      .map((k) => sanitizeKeyword(String(k)))
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, keywordCount);
    const subreddits = (rawSubreddits as unknown[])
      .map((s) => sanitizeSubreddit(String(s)))
      .filter(Boolean)
      .slice(0, subredditCount);

    return { keywords, subreddits };
  } catch {
    return {
      keywords: [],
      subreddits: [],
    };
  }
}

/**
 * Stage 1: Generate a clean product description (plain text only) from website content.
 */
async function generateDescriptionFromContent(
  trimmedUrl: string,
  truncatedText: string,
): Promise<{
  description: string;
  usedFallback: boolean;
  geminiErrors: string[];
}> {
  const systemPrompt = `You are a copywriter helping a founder describe their product.

INPUT:
- Website URL and cleaned website text.

OUTPUT:
- Write 2-3 short paragraphs (about 200-250 words total) describing what the product is, how it works, who it's for, and the main problems it solves.
- Use only plain text (no lists, no JSON, no code fences).
- When referring to the product, use either the domain from the URL (e.g. "example.com is a tool that...") or say "this tool" / "this product" / "this platform" instead of "this website".
- Do not include keywords or subreddit names.`;

  const userPrompt = `Website URL: ${trimmedUrl}

Website content:

${truncatedText}`;

  const { text, usedFallback, geminiErrors } = await callAiWithFallback(
    trimmedUrl,
    systemPrompt,
    userPrompt,
    {
      temperature: AI_USE_CASES.WEBSITE_CONTENT_ANALYZER.temperature,
      maxTokens: AI_USE_CASES.WEBSITE_CONTENT_ANALYZER.maxTokens,
    },
  );

  const description = text.trim();
  if (!description) {
    throw new Error("AI returned an empty description.");
  }

  return { description, usedFallback, geminiErrors };
}

/**
 * Stage 2: Generate keywords and subreddits from a product description.
 * Counts come from the user's plan limits (getTrialStatus).
 */
async function generateKeywordsAndSubredditsFromDescription(
  trimmedUrl: string,
  description: string,
  keywordCount: number,
  subredditCount: number,
): Promise<{
  keywords: string[];
  subreddits: string[];
  usedFallback: boolean;
  geminiErrors: string[];
}> {
  const systemPrompt = `You generate phrases that real users would type inside Reddit posts, plus subreddit names.

Return ONLY valid JSON with this exact shape (no markdown, no extra fields):
{
  "keywords": ["...${keywordCount} items..."],
  "subreddits": ["...${subredditCount} items..."]
}

STRICT RULES FOR "keywords":
- Return EXACTLY ${keywordCount} keywords.
- Think of each keyword as a short phrase your ideal customers would naturally type in a Reddit post when talking about this product or their problem (not brand slogans).
- Each keyword must be a short, natural phrase (no punctuation, no emojis, no quotes).
- 90% Keywords MUST have EXACTLY 2 words (examples: "project management", "email marketing", "fitness app", "crm software").
- Keyword 10% MUST have EXACTLY 1 word (never be random generic word instead of a highly relevant keyword that someone would type when actively looking for this kind of product)
- Out Of the 90% keywords, make sure that 20-40% of them are also relevent Google search queries that someone would type when actively looking for this kind of product(dont include keyword starting with "best").
- Words are separated by a single space; do not use hyphens, slashes, or commas inside a keyword.
- Do NOT output 4+ word phrases.
- Do NOT repeat keywords.

STRICT RULES FOR "subreddits":
- Return EXACTLY ${subredditCount} subreddit names that are relevant to the product and its ideal customers.
- Each item must be just the lowercase subreddit name WITHOUT the "r/" prefix (for example: "saas", "startups", "marketing", "smallbusiness").
- Only use real, existing subreddits that already have active discussions. Do NOT invent new subreddit names. If you are not confident a subreddit exists, do NOT include it.
- Prefer subreddits where the product's exact target audience is most likely to already spend time, not just loosely related topics.
- When choosing between a very broad subreddit and a more specific one where the target audience is concentrated, choose the more specific one as long as it is active.
- Do NOT include "#" or "/" or spaces in subreddit names.`;

  const userPrompt = `Website URL: ${trimmedUrl}

Product description:

${description}

Task:
1) Imagine what your ideal customers would actually type in Reddit posts when asking for help, describing their situation, or looking for tools like this product.
2) From that perspective, generate EXACTLY ${keywordCount} short phrases that follow the keyword word-count percentage rules above.
3) Also generate EXACTLY ${subredditCount} relevant subreddit names for this product, as plain names without "r/".`;

  const { text, usedFallback, geminiErrors } = await callAiWithFallback(
    trimmedUrl,
    systemPrompt,
    userPrompt,
    {
      temperature: AI_USE_CASES.WEBSITE_CONTENT_ANALYZER.temperature,
      maxTokens: 1024,
      responseMimeType: "application/json",
    },
  );

  const { keywords, subreddits } = parseKeywordsAndSubreddits(
    text,
    keywordCount,
    subredditCount,
  );

  return { keywords, subreddits, usedFallback, geminiErrors };
}

/**
 * Analyzes a website URL and generates a product description using AI.
 * Optionally returns keywords and subreddits for onboarding pre-fill.
 */
export async function analyzeWebsite(url: string): Promise<{
  success: boolean;
  description?: string;
  keywords?: string[];
  subreddits?: string[];
  /** True when we ultimately used OpenRouter (not direct Gemini). */
  usedFallback?: boolean;
  /** Combined error message(s) from Gemini attempts, if any. */
  geminiError?: string;
  error?: string;
}> {
  try {
    // Validate URL format
    if (!url || typeof url !== "string") {
      return {
        success: false,
        error: "Please provide a valid URL",
      };
    }

    let trimmedUrl = url.trim();

    // Automatically add https:// if protocol is missing
    if (!trimmedUrl.match(/^https?:\/\//i)) {
      trimmedUrl = "https://" + trimmedUrl;
    }

    if (!isValidUrl(trimmedUrl)) {
      return {
        success: false,
        error: "Invalid URL format. Please enter a valid website address.",
      };
    }

    // Fetch website content (HTML first, then Jina fallback when needed)
    let contentText: string | null = null;

    // 1) Primary attempt: raw HTML + cheerio
    try {
      const html = await fetchWebsite(trimmedUrl);
      const visibleText = extractVisibleText(html);

      if (visibleText && visibleText.length >= 50) {
        contentText = visibleText;
      } else {
        // Not enough content from static HTML (common with SPAs) → try Jina once
        try {
          const jinaText = await fetchWebsiteWithJina(trimmedUrl);
          if (jinaText && jinaText.length >= 50) {
            contentText = jinaText;
          } else {
            return {
              success: false,
              error:
                "Could not extract enough content from the website. Please try again.",
            };
          }
        } catch {
          return {
            success: false,
            error:
              "Could not extract enough content from the website. Please try again.",
          };
        }
      }
    } catch (error) {
      // HTML fetch failed (timeout/403/etc.) → try Jina as a network-level fallback
      const primaryErrorMessage =
        error instanceof Error ? error.message : "Unknown error";

      try {
        const jinaText = await fetchWebsiteWithJina(trimmedUrl);
        if (jinaText && jinaText.length >= 50) {
          contentText = jinaText;
        } else {
          // Even Jina could not extract useful content
          return {
            success: false,
            error:
              "Could not extract enough content from the website. Please try again.",
          };
        }
      } catch {
        if (primaryErrorMessage.includes("timeout")) {
          return {
            success: false,
            error: "Website took too long to respond. Please try again.",
          };
        }
        if (
          primaryErrorMessage.includes("403") ||
          primaryErrorMessage.includes("Forbidden")
        ) {
          return {
            success: false,
            error: "Could not read website (access denied). Please try again.",
          };
        }
        return {
          success: false,
          error: "Could not read website. Please try again.",
        };
      }
    }

    if (!contentText) {
      return {
        success: false,
        error:
          "Could not extract enough content from the website. Please try again.",
      };
    }

    // Truncate to 2500 characters (middle ground between 2000-3000)
    const truncatedText =
      contentText.length > 2500
        ? contentText.substring(0, 2500) + "..."
        : contentText;

    // Check for at least one AI key for OpenRouter
    if (!process.env.OPENROUTER_API_KEY && !process.env.GEMINI_API_KEY) {
      return {
        success: false,
        error:
          "AI API key not configured. Please add OPENROUTER_API_KEY (or GEMINI_API_KEY used by OpenRouter) to your environment.",
      };
    }

    // Stage 1: generate product description from website content
    let overallUsedFallback = false;
    const allGeminiErrors: string[] = [];

    let description: string;
    try {
      const stage1 = await generateDescriptionFromContent(
        trimmedUrl,
        truncatedText,
      );
      description = stage1.description;
      overallUsedFallback = overallUsedFallback || stage1.usedFallback;
      allGeminiErrors.push(...stage1.geminiErrors);
    } catch (err) {
      logger.error("AI_ANALYZE_WEBSITE", "Failed to generate description", {
        url: trimmedUrl,
        error: err instanceof Error ? err.message : String(err),
      });
      return {
        success: false,
        error: "Failed to generate description. Please try again.",
      };
    }

    // Stage 2: generate keywords and subreddits from description (plan-based counts)
    let keywords: string[] = [];
    let subreddits: string[] = [];

    let keywordCount = 0;
    let subredditCount = 0;

    try {
      const authClient = await createClient();
      const {
        data: { user },
      } = await authClient.auth.getUser();

      if (user) {
        let trialStatus = await getTrialStatus(user.id);

        // Same safety net as /api/limits for new subscription-mode users
        if (
          isSubscriptionMode() &&
          trialStatus.keywordsLimit === 0 &&
          trialStatus.subredditsLimit === 0
        ) {
          await ensureTrialStarted(user.id, user.email);
          trialStatus = await getTrialStatus(user.id);
        }

        keywordCount = trialStatus.keywordsLimit;
        subredditCount = trialStatus.subredditsLimit;
      }
    } catch (err) {
      logger.error(
        "AI_ANALYZE_WEBSITE",
        "Failed to resolve plan limits for keyword/subreddit generation",
        {
          url: trimmedUrl,
          error: err instanceof Error ? err.message : String(err),
        },
      );
    }

    if (keywordCount > 0 && subredditCount > 0) {
      try {
        const stage2 = await generateKeywordsAndSubredditsFromDescription(
          trimmedUrl,
          description,
          keywordCount,
          subredditCount,
        );
        keywords = stage2.keywords;
        subreddits = stage2.subreddits;
        overallUsedFallback = overallUsedFallback || stage2.usedFallback;
        allGeminiErrors.push(...stage2.geminiErrors);
      } catch (err) {
        logger.error(
          "AI_ANALYZE_WEBSITE",
          "Failed to generate keywords/subreddits from description",
          {
            url: trimmedUrl,
            error: err instanceof Error ? err.message : String(err),
          },
        );
        // Continue with description only
      }
    } else {
      logger.info(
        "AI_ANALYZE_WEBSITE",
        "Skipping keyword/subreddit generation (no usable plan limits)",
        {
          url: trimmedUrl,
          keywordCount,
          subredditCount,
        },
      );
    }

    // Log final AI output for onboarding (saved to workflow.log in dev, console in prod)
    logger.info("ONBOARDING_AI_GENERATED", "Website analyzer AI result", {
      url: trimmedUrl,
      descriptionPreview: description.substring(0, 200),
      descriptionLength: description.length,
      keywords,
      subreddits,
    });

    return {
      success: true,
      description,
      keywords,
      subreddits,
      usedFallback: overallUsedFallback || undefined,
      geminiError:
        allGeminiErrors.length > 0 ? allGeminiErrors.join(" | ") : undefined,
    };
  } catch (error) {
    console.error("Error analyzing website:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "An unexpected error occurred. Please try again.",
    };
  }
}
