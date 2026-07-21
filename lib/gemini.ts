/**
 * AI client via OpenRouter (https://openrouter.ai).
 * Uses OPENROUTER_API_KEY from env. Models are configured in lib/ai-config.ts.
 * OpenRouter supports Gemini and other models with one API key.
 */

export type GeminiOptions = {
  model: string;
  temperature?: number;
  maxTokens?: number;
  /** Ask for JSON output when true */
  responseMimeType?: "application/json";
};

/**
 * Primary Gemini 3 Flash (direct Google API) caller.
 * Uses a provided Gemini API key (e.g. GEMINI_API_KEY_BACKUP1 / GEMINI_API_KEY_BACKUP2)
 * and gemini-3-flash-preview model.
 * Throws on API error or empty response.
 */
export async function generateContentWithGemini3FlashPreview(
  systemPrompt: string,
  userPrompt: string,
  options: GeminiOptions,
  apiKey: string,
): Promise<string> {
  const trimmedKey = apiKey?.trim();

  if (!trimmedKey) {
    throw new Error(
      "Gemini API key is not set. Provide a valid key for gemini-3-flash-preview.",
    );
  }

  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent";

  const generationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.7,
    maxOutputTokens: options.maxTokens ?? 1024,
  };

  if (options.responseMimeType === "application/json") {
    generationConfig.responseMimeType = "application/json";
  }

  const body = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `${systemPrompt}\n\n${userPrompt}`,
          },
        ],
      },
    ],
    generationConfig,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": trimmedKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini 3 Flash API error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const text =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim() ?? "";

  if (!text) {
    throw new Error("Gemini 3 Flash API returned an empty response.");
  }

  return text;
}

/**
 * Call OpenRouter chat completions (OpenAI-compatible API).
 * Returns the generated text or throws on API error.
 */
export async function generateContent(
  systemPrompt: string,
  userPrompt: string,
  options: GeminiOptions,
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey?.trim()) {
    throw new Error(
      "OPENROUTER_API_KEY is not set. Add it to your .env.local (get key from https://openrouter.ai/keys).",
    );
  }

  const url = "https://openrouter.ai/api/v1/chat/completions";

  const body: Record<string, unknown> = {
    model: options.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_tokens: options.maxTokens ?? 1024,
    temperature: options.temperature ?? 0.7,
  };

  if (options.responseMimeType === "application/json") {
    body.response_format = { type: "json_object" };
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify(body),
  });

  const rawBody = await res.text();

  if (!res.ok) {
    let detail = rawBody.slice(0, 500);
    try {
      const errJson = JSON.parse(rawBody) as {
        error?: { message?: string };
        message?: string;
      };
      if (errJson?.error?.message) detail = errJson.error.message;
      else if (typeof errJson?.message === "string") detail = errJson.message;
    } catch {
      /* keep raw snippet */
    }
    throw new Error(
      `OpenRouter error (${res.status}): ${detail || "No details from server"}`,
    );
  }

  let data: {
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string };
  };
  try {
    data = JSON.parse(rawBody) as typeof data;
  } catch {
    throw new Error(
      "OpenRouter returned invalid JSON. Check your network or try again.",
    );
  }

  if (data.error?.message) {
    throw new Error(data.error.message);
  }

  const text =
    data.choices?.[0]?.message?.content?.trim() ?? "";

  if (!text) {
    throw new Error(
      "The AI returned an empty reply. Try again, or check OpenRouter credits and model access (deepseek/deepseek-v4-flash).",
    );
  }

  return text;
}
