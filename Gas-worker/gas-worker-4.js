/**
 * Worker 4: Global Promo Scout - Google Apps Script
 *
 * *** FEATURE CURRENTLY DISABLED ***
 * This worker and the Global Promo Monitor feature are turned off. The DB
 * columns (is_public, keyword_term) and RLS have been removed; the dashboard
 * no longer fetches or shows public leads.
 *
 * To re-enable: see docs/FEATURE_GLOBAL_PROMO_MONITOR.md for the full plan,
 * migration SQL, dashboard changes, and step-by-step implementation. You can
 * say "implement from FEATURE_GLOBAL_PROMO_MONITOR.md" to have it restored.
 *
 * ---
 * When enabled: Dedicated to "Community Promo" leads: scrapes SaaS-related
 * subreddits for high-value self-promotion threads using Golden Keywords,
 * saves ONE row per post with is_public = true so all users can see them.
 * - Does NOT touch Worker 1.
 * - Uses existing leads table with is_public and keyword_term.
 * - Duplicate check: reddit_post_id + is_public = true (one row per post).
 *
 * Configuration (Script Properties): SUPABASE_URL, SUPABASE_KEY (Service Role)
 */

// ============================================================================
// GOLDEN KEYWORDS (intent: self promote / share your project)
// ============================================================================
const GLOBAL_KEYWORDS = [
  "what are you building",
  "share your project",
  "self promote",
  "shameless plug",
];

// ============================================================================
// SAAS-RELATED SUBREDDITS (broad list)
// ============================================================================
const PROMO_SUBREDDITS = [
  "SaaS",
  "indiehackers",
  "micro_saas",
  "microsaas",
  "buildinpublic",
  "SaaSSolopreneurs",
  "saasbuild",
  "SaaSDevelopers",
  "Startup_Ideas",
  "EntrepreneurRideAlong",
];

// ============================================================================
// POLITE SCRAPER: Throttle and circuit breaker (avoid Reddit rate limits)
// ============================================================================
const REDDIT_USER_AGENT = "Mozilla/5.0 (compatible; RSS Reader/1.0)";
/** Pause (ms) between subreddit fetches */
const THROTTLE_MS = 2000;
/** Pause after a failed fetch before next subreddit */
const SMART_PAUSE_MS = 5000;
/** Abort run after this many consecutive subreddit fetch failures */
const CIRCUIT_BREAKER_THRESHOLD = 3;

/** Community Promo alert subreddit name (must match DB) */
const COMMUNITY_PROMO_SUBREDDIT = "CommunityPromo";

/** Display label for these leads in DB */
const KEYWORD_TERM_PROMO = "🔥 Community Promo";

function safeString(value) {
  try {
    return value === null || value === undefined ? "" : String(value);
  } catch (e) {
    return "";
  }
}

function truncate(str, maxLen) {
  const s = safeString(str);
  if (s.length <= maxLen) return s;
  return s.substring(0, maxLen - 3) + "...";
}

/**
 * Main entry: run the Global Promo Scout.
 * Set up a time-driven trigger in Google Apps Script (e.g. every 6 hours).
 */
function runGlobalPromoScout() {
  const startTime = new Date();
  Logger.log(`[${formatTimestamp(startTime)}] Worker 4 (Global Promo Scout) started`);

  let stats = {
    subredditsProcessed: 0,
    subredditsFailed: 0,
    postsFound: 0,
    postsSaved: 0,
    consecutiveFailures: 0,
    failedList: [],
  };

  try {
    const config = getConfig();
    if (!config) {
      Logger.log("ERROR: SUPABASE_URL and SUPABASE_KEY required in Script Properties.");
      return;
    }

    // Resolve Community Promo alert ID (one row in alerts with subreddit = 'CommunityPromo')
    const communityPromoAlertId = getCommunityPromoAlertId(config);
    if (!communityPromoAlertId) {
      Logger.log("ERROR: No active 'CommunityPromo' alert found. Create one alert with subreddit = 'CommunityPromo' (e.g. via first user's project).");
      return;
    }
    Logger.log(`Using Community Promo alert ID: ${communityPromoAlertId.substring(0, 8)}...`);

    for (const subreddit of PROMO_SUBREDDITS) {
      const normalizedSub = subreddit.replace(/^r\//, "").toLowerCase();

      try {
        Logger.log(`\nProcessing r/${normalizedSub}...`);
        Utilities.sleep(THROTTLE_MS);

        const posts = fetchRedditPosts(normalizedSub);
        stats.consecutiveFailures = 0;

        if (!posts || posts.length === 0) {
          Logger.log(`No posts from r/${normalizedSub}`);
          stats.subredditsProcessed++;
          continue;
        }

        stats.postsFound += posts.length;
        const matching = posts.filter(function (post) {
          return matchesKeywords(post, GLOBAL_KEYWORDS);
        });
        Logger.log(`r/${normalizedSub}: ${posts.length} posts, ${matching.length} match Golden Keywords`);

        let saved = 0;
        for (const post of matching) {
          const result = savePublicLeadIfNew(config, post, communityPromoAlertId, normalizedSub);
          if (result.success) {
            saved++;
            stats.postsSaved++;
            Logger.log(`  ✓ Saved: ${truncate(post.title || "", 50)}`);
          }
        }
        Logger.log(`r/${normalizedSub}: ${saved} new Community Promo lead(s) saved`);
        stats.subredditsProcessed++;
      } catch (error) {
        stats.consecutiveFailures++;
        stats.subredditsFailed++;
        stats.failedList.push({
          name: `r/${normalizedSub}`,
          reason: safeString(error && error.message ? error.message : "Unknown error"),
        });
        Logger.log(`✗ Error r/${normalizedSub}: ${error.message}`);

        if (stats.consecutiveFailures >= CIRCUIT_BREAKER_THRESHOLD) {
          Logger.log(`Circuit breaker: ${stats.consecutiveFailures} consecutive failures. Aborting.`);
          break;
        }
        Utilities.sleep(SMART_PAUSE_MS);
      }
    }

    const endTime = new Date();
    const duration = (endTime - startTime) / 1000;
    Logger.log(`\n[${formatTimestamp(endTime)}] Worker 4 completed in ${duration.toFixed(2)}s`);
    Logger.log(`Subreddits: ${stats.subredditsProcessed} ok, ${stats.subredditsFailed} failed; Posts saved: ${stats.postsSaved}`);
  } catch (error) {
    Logger.log(`FATAL: ${error.message}`);
    Logger.log(error.stack);
  }
}

function getConfig() {
  const props = PropertiesService.getScriptProperties();
  const supabaseUrl = props.getProperty("SUPABASE_URL");
  const supabaseKey = props.getProperty("SUPABASE_KEY");
  if (!supabaseUrl || !supabaseKey) return null;
  return {
    supabaseUrl: supabaseUrl.trim(),
    supabaseKey: supabaseKey.trim(),
  };
}

/**
 * Fetch the Community Promo alert ID from Supabase (subreddit = 'CommunityPromo', is_active = true).
 */
function getCommunityPromoAlertId(config) {
  try {
    const url = `${config.supabaseUrl}/rest/v1/alerts?subreddit=eq.${encodeURIComponent(COMMUNITY_PROMO_SUBREDDIT)}&is_active=eq.true&select=id&limit=1`;
    const response = UrlFetchApp.fetch(url, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      muteHttpExceptions: true,
    });
    if (response.getResponseCode() !== 200) return null;
    const data = JSON.parse(response.getContentText());
    if (!Array.isArray(data) || data.length === 0) return null;
    return data[0].id || null;
  } catch (e) {
    Logger.log(`WARNING: getCommunityPromoAlertId failed: ${e.message}`);
    return null;
  }
}

/**
 * Normalize for space-insensitive matching: lowercase and remove all whitespace.
 */
function normalizeForKeywordMatch(s) {
  return (String(s || "").toLowerCase()).replace(/\s+/g, "");
}

/**
 * Check if a post matches any of the keywords (case-insensitive, space-insensitive, title or body).
 */
function matchesKeywords(post, keywords) {
  if (!keywords || keywords.length === 0) return false;
  const lower = keywords.map(function (k) {
    return k.toLowerCase().trim();
  }).filter(function (k) {
    return k.length > 0;
  });
  if (lower.length === 0) return false;
  const title = (post.title || "").toLowerCase();
  const body = (post.body || "").toLowerCase();
  const titleNorm = normalizeForKeywordMatch(post.title || "");
  const bodyNorm = normalizeForKeywordMatch(post.body || "");
  return lower.some(function (kw) {
    return title.indexOf(kw) >= 0 || body.indexOf(kw) >= 0 ||
      titleNorm.indexOf(normalizeForKeywordMatch(kw)) >= 0 ||
      bodyNorm.indexOf(normalizeForKeywordMatch(kw)) >= 0;
  });
}

/**
 * Fetch Reddit posts from a subreddit via RSS (same pattern as Worker 1).
 */
function fetchRedditPosts(subreddit) {
  const url = "https://www.reddit.com/r/" + subreddit + "/new.rss?limit=100";
  const response = UrlFetchApp.fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": REDDIT_USER_AGENT,
      "Accept": "application/rss+xml,application/xml,text/xml,*/*",
      "Accept-Language": "en-US,en;q=0.9",
    },
    muteHttpExceptions: true,
  });
  const statusCode = response.getResponseCode();
  const responseText = response.getContentText();
  if (statusCode !== 200) {
    const err = new Error("Reddit RSS HTTP " + statusCode);
    err.httpStatus = statusCode;
    err.subreddit = subreddit;
    throw err;
  }
  const document = XmlService.parse(responseText);
  const root = document.getRootElement();
  const atomNamespace = XmlService.getNamespace("http://www.w3.org/2005/Atom");
  const entries = root.getChildren("entry", atomNamespace);
  if (!entries || entries.length === 0) return [];

  const posts = entries.map(function (entry) {
    const titleEl = entry.getChild("title", atomNamespace);
    const title = titleEl ? titleEl.getText() : "";
    const contentEl = entry.getChild("content", atomNamespace);
    let selftext = "";
    if (contentEl) {
      selftext = contentEl.getText().replace(/<[^>]*>/g, "").trim();
    }
    const linkEl = entry.getChild("link", atomNamespace);
    let linkUrl = "";
    if (linkEl && linkEl.getAttribute("href")) {
      linkUrl = linkEl.getAttribute("href").getValue();
    }
    const authorEl = entry.getChild("author", atomNamespace);
    let author = "[deleted]";
    if (authorEl) {
      const nameEl = authorEl.getChild("name", atomNamespace);
      if (nameEl) author = nameEl.getText();
    }
    const idEl = entry.getChild("id", atomNamespace);
    const id = idEl ? idEl.getText() : "";
    const updatedEl = entry.getChild("updated", atomNamespace);
    let created_utc = Math.floor(Date.now() / 1000);
    if (updatedEl) {
      try {
        created_utc = Math.floor(new Date(updatedEl.getText()).getTime() / 1000);
      } catch (e) {}
    }
    return {
      id: id,
      title: title,
      body: selftext,
      url: linkUrl,
      author: author,
      subreddit: subreddit,
      created_utc: created_utc,
    };
  }).filter(function (post) {
    return post.id && post.title && post.author && post.created_utc;
  });
  return posts;
}

function extractRedditPostId(redditId) {
  if (!redditId) return "";
  const match = redditId.match(/\/comments\/([^/]+)\//);
  if (match && match[1]) return match[1];
  if (/^[a-z0-9]+$/i.test(redditId)) return redditId;
  const parts = redditId.split("/");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "comments" && parts[i + 1]) return parts[i + 1];
  }
  return redditId.split("/").pop() || redditId;
}

/**
 * Check if a public lead with this reddit_post_id already exists.
 */
function publicLeadExists(config, redditPostId) {
  try {
    const url = `${config.supabaseUrl}/rest/v1/leads?reddit_post_id=eq.${encodeURIComponent(redditPostId)}&is_public=eq.true&select=id&limit=1`;
    const response = UrlFetchApp.fetch(url, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      muteHttpExceptions: true,
    });
    if (response.getResponseCode() !== 200) return true; // assume exists on error to avoid duplicate inserts
    const data = JSON.parse(response.getContentText());
    return Array.isArray(data) && data.length > 0;
  } catch (e) {
    return true;
  }
}

/**
 * Insert one Community Promo lead if not already present (is_public = true, keyword_term set).
 */
function savePublicLeadIfNew(config, post, alertId, subreddit) {
  const redditPostId = extractRedditPostId(post.id);
  if (!redditPostId) {
    Logger.log(`Warning: Invalid post id: ${post.id}`);
    return { success: false };
  }
  if (publicLeadExists(config, redditPostId)) {
    return { success: false };
  }
  const leadData = {
    reddit_post_id: redditPostId,
    alert_id: alertId,
    title: post.title || "",
    body: post.body || "",
    url: post.url || "",
    author: post.author || "[deleted]",
    subreddit: subreddit,
    created_utc: post.created_utc || Math.floor(Date.now() / 1000),
    processing_status: "new",
    status: "new",
    is_public: true,
    keyword_term: KEYWORD_TERM_PROMO,
  };
  try {
    const insertUrl = config.supabaseUrl + "/rest/v1/leads";
    const response = UrlFetchApp.fetch(insertUrl, {
      method: "POST",
      headers: {
        apikey: config.supabaseKey,
        Authorization: "Bearer " + config.supabaseKey,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
        "User-Agent": REDDIT_USER_AGENT,
      },
      payload: JSON.stringify(leadData),
      muteHttpExceptions: true,
    });
    const code = response.getResponseCode();
    if (code === 201 || code === 200) return { success: true };
    if (code === 409) return { success: false }; // duplicate race
    Logger.log(`✗ Save lead HTTP ${code}: ${response.getContentText().substring(0, 200)}`);
    return { success: false };
  } catch (error) {
    Logger.log(`✗ Save lead error: ${error.message}`);
    return { success: false };
  }
}

function formatTimestamp(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
}
