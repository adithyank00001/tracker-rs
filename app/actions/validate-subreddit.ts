"use server";

/**
 * Validates that a subreddit exists and is accessible via the same RSS endpoint
 * the scraper uses. Uses GET .../new.rss?limit=1 for minimal payload.
 */

const REDDIT_RSS_BASE = "https://www.reddit.com/r";
// Browser-like User-Agent so Reddit is more likely to return RSS instead of a block/cookie page
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const TIMEOUT_MS = 8000;

function normalizeName(name: string): string {
  let clean = (name ?? "").trim().toLowerCase();
  if (clean.startsWith("r/")) clean = clean.slice(2);
  return clean.replace(/[^a-z0-9_]/g, "");
}

export type ValidateSubredditResult =
  | { valid: true }
  | { valid: false; error: string };

export async function validateSubreddit(
  name: string,
): Promise<ValidateSubredditResult> {
  const normalized = normalizeName(name);
  if (!normalized) {
    return { valid: false, error: "Subreddit name is required." };
  }
  // Reddit subreddit names are max 21 chars
  if (normalized.length > 21) {
    return { valid: false, error: "Subreddit name is too long." };
  }

  const url = `${REDDIT_RSS_BASE}/${encodeURIComponent(normalized)}/new.rss?limit=1`;

  let response: Response;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
    response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/rss+xml,application/xml,text/xml,*/*;q=0.9",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("abort")) {
      return { valid: false, error: "Request timed out. Please try again." };
    }
    return { valid: false, error: "Could not reach Reddit. Please try again." };
  }

  if (!response.ok) {
    if (response.status === 404) {
      return {
        valid: false,
        error: `r/${normalized} couldn't be verified (404). It may not exist or Reddit may be blocking server requests. Try again in a few minutes.`,
      };
    }
    if (response.status === 403) {
      return {
        valid: false,
        error: `r/${normalized} is private, restricted, or Reddit is blocking the request. Try again later.`,
      };
    }
    return {
      valid: false,
      error: `r/${normalized} couldn't be verified (${response.status}). Try again in a few minutes.`,
    };
  }

  const text = await response.text();
  // Valid Atom/RSS feed should contain feed root and atom namespace
  const looksLikeFeed =
    text.includes("<feed") ||
    (text.includes("<?xml") && (text.includes("atom") || text.includes("rss")));
  // Reddit returns 200 with a generic feed for non-existent subreddits. We need the feed to be for our subreddit.
  // Reddit's format can vary (quotes, casing, URL path). Accept multiple patterns.
  const feedIsForSubreddit =
    text.includes(`label="r/${normalized}"`) ||
    text.includes(`term="${normalized}"`) ||
    text.includes(`term='${normalized}'`) ||
    text.includes(`/r/${normalized}"`) ||
    text.includes(`/r/${normalized}/`) ||
    text.includes(`reddit.com/r/${normalized}`);
  // Fallback: 200 + XML-like + body mentions this subreddit (Reddit sometimes changes RSS structure)
  const fallbackSubredditInBody =
    looksLikeFeed &&
    text.length > 200 &&
    (text.includes(`r/${normalized}`) || text.includes(`/${normalized}/`));
  if (!looksLikeFeed) {
    return {
      valid: false,
      error: `r/${normalized} couldn't be verified (Reddit may be blocking server requests). Try again in a few minutes.`,
    };
  }
  if (!feedIsForSubreddit && !fallbackSubredditInBody) {
    return {
      valid: false,
      error: `r/${normalized} couldn't be verified (Reddit may be blocking server requests). Try again in a few minutes.`,
    };
  }
  return { valid: true };
}
