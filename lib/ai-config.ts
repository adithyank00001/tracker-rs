/**
 * Centralized AI Model Configuration
 *
 * Single source of truth for all AI models used in the app.
 * We use OpenRouter (https://openrouter.ai) to call Gemini and other models.
 * Set OPENROUTER_API_KEY in your environment (and in Google Apps Script
 * Project Properties for Gas workers).
 *
 * Env variable: OPENROUTER_API_KEY — your API key from https://openrouter.ai/keys
 */

/** OpenRouter model ID used everywhere (Next.js app and Gas workers). */
export const AI_DEFAULT_MODEL = "deepseek/deepseek-v4-flash";

export const AI_USE_CASES = {
  // Used in app/actions/analyze-url.ts (product description, keywords, subreddits)
  WEBSITE_CONTENT_ANALYZER: {
    model: "google/gemini-3-flash-preview",
    temperature: 0.5,
    maxTokens: 3000,
  },
  // Used in app/actions/voice-training.ts — generates realistic Reddit posts for voice training
  SIMULATED_REDDIT_POST_GENERATOR: {
    model: AI_DEFAULT_MODEL,
    temperature: 0.8,
    maxTokens: 1000,
  },
  // Used in app/api/generate-reply/route.ts — Reddit reply drafts (4-step formula, voice cloning)
  REPLY_GENERATOR: {
    model: AI_DEFAULT_MODEL,
    temperature: 0.7,
    maxTokens: 300,
    /** Max characters per voice sample in the system prompt */
    maxVoiceSampleChars: 400,
    /** Max number of voice samples stored / included in the prompt */
    maxVoiceSamples: 5,
    /** Min characters required for each voice training reply */
    minVoiceSampleChars: 10,
    /** Max characters for custom instructions in the prompt */
    maxCustomInstructionsChars: 1000,
  },
} as const;
