/**
 * Worker 1: The Multi-Tenant Scout - Google Apps Script
 *
 * Fetches Reddit posts from assigned subreddits via ONE combined RSS request,
 * filters by user-specific keywords, and saves matching posts
 * to Supabase leads table for each matching user.
 *
 * Multi-Tenant Architecture:
 * - Receives up to MAX_SUBREDDITS_PER_WORKER subreddits from Master
 * - Fetches active_scraping_tasks and builds subredditMap
 * - One combined Reddit RSS request: /r/a+b+c/new.rss?limit=N (N from Master rssLimit, default 100)
 * - Extracts actual subreddit per post, then matches keywords per watcher
 * - Inserts leads with the appropriate alert_id for each matching user
 *
 * Configuration (set via PropertiesService):
 * - SUPABASE_URL: Your Supabase project URL
 * - SUPABASE_KEY: Supabase Service Role key (required to bypass RLS)
 */

// ============================================================================
// PLAN KEYWORD LIMITS (Keep in sync with lib/plan-limits.ts — edit manually)
// ============================================================================
/**
 * Per-plan keyword limits for each subscription plan.
 * MANUAL SYNC REQUIRED: When you change lib/plan-limits.ts, update these numbers too.
 * Google Apps Script cannot import Next.js modules, so this must be maintained separately.
 *
 * Current limits (match lib/plan-limits.ts):
 * - Trial (free): 5 keywords
 * - Starter (subs_1): 5 keywords
 * - Growth (subs_2): 10 keywords
 * - Pro (subs_3): 15 keywords
 * - Lifetime Deal (ltd): 5 keywords
 */
var PLAN_KEYWORD_LIMITS = {
  subs_1: 5, // Starter
  subs_2: 10, // Growth
  subs_3: 15, // Pro
  free: 5, // Trial users
  ltd: 5, // Lifetime Deal
  subs: 5, // Legacy generic subscription (fallback to starter)
  default: 0, // Unknown/unrecognized plans
};

// ============================================================================
// POST-SAVING LIMIT (disabled — process all matched posts from the feed)
// ============================================================================
const ENABLE_LIMIT = false;
const MAX_POSTS_PER_RUN = false;

// ============================================================================
// COMBINED RSS CAPACITY
// ============================================================================
/** Max unique subreddits in one Worker 1 combined Reddit request */
const MAX_SUBREDDITS_PER_WORKER = 10;
/** Default total posts requested across the combined feed (not per subreddit).
 *  Master can override this per run via payload.rssLimit. */
const COMBINED_RSS_LIMIT = 100;
/** Hard ceiling for RSS limit (Reddit usually does not return more than this). */
const MAX_RSS_LIMIT = 100;

// ============================================================================
// POLITE SCRAPER: Identity for Reddit RSS
// ============================================================================
/** User-Agent sent to Reddit RSS – generic RSS reader pattern for maximum safety */
const REDDIT_USER_AGENT = "Mozilla/5.0 (compatible; RSS Reader/1.0)";

// ============================================================================
// OWNER MONITORING: Discord alerts for failures / rate limits
// ============================================================================
/**
 * Script Properties key for your ERROR Discord webhook URL.
 * Set this in: File > Project Settings > Script Properties
 */
const ERROR_DISCORD_URL_KEY = "ERROR_DISCORD_URL";
/**
 * Script Properties key for end-of-run execution report (report card).
 * User requested key name: LOG_DISCORD_URL (caps)
 */
const LOG_DISCORD_URL_KEY = "LOG_DISCORD_URL";

/** Severity levels for monitoring */
const SEVERITY = {
  INFO: "INFO",
  WARNING: "WARNING",
  ERROR: "ERROR",
  CRITICAL: "CRITICAL",
};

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

function nowIso() {
  try {
    return new Date().toISOString();
  } catch (e) {
    return safeString(new Date());
  }
}

/** True only when a numeric post-saving cap is explicitly enabled. */
function isPostSavingLimitEnabled() {
  return (
    ENABLE_LIMIT === true &&
    typeof MAX_POSTS_PER_RUN === "number" &&
    MAX_POSTS_PER_RUN > 0
  );
}

/**
 * Normalize an RSS post limit from Master (or fallback).
 * Invalid / missing values fall back to COMBINED_RSS_LIMIT.
 * Values are clamped to 1..MAX_RSS_LIMIT.
 *
 * @param {*} value
 * @returns {number}
 */
function resolveRssLimit(value) {
  var n = typeof value === "number" ? value : parseInt(value, 10);
  if (!isFinite(n) || n <= 0) {
    return COMBINED_RSS_LIMIT;
  }
  n = Math.floor(n);
  if (n > MAX_RSS_LIMIT) {
    return MAX_RSS_LIMIT;
  }
  return n;
}

/**
 * Normalize a single subreddit name: trim, strip r/, lowercase.
 */
function normalizeSubredditName(name) {
  return safeString(name).trim().replace(/^r\//i, "").toLowerCase();
}

/**
 * Reddit subreddit names: letters, numbers, underscore; length 1–50.
 */
function isValidSubredditName(name) {
  return /^[a-z0-9_]{1,50}$/i.test(name || "");
}

/**
 * Normalize, validate, and dedupe a subreddit list.
 * Invalid names are skipped (logged). Does not truncate for capacity.
 */
function normalizeSubredditList(list) {
  const seen = {};
  const out = [];
  if (!Array.isArray(list)) return out;
  for (let i = 0; i < list.length; i++) {
    const sr = normalizeSubredditName(list[i]);
    if (!sr) continue;
    if (!isValidSubredditName(sr)) {
      Logger.log("Skipping invalid subreddit name: " + truncate(list[i], 80));
      continue;
    }
    if (seen[sr]) continue;
    seen[sr] = true;
    out.push(sr);
  }
  return out;
}

/**
 * Build one combined Reddit /new.rss URL for 1–10 subreddits.
 */
function buildCombinedRssUrl(subreddits, limit) {
  const lim =
    typeof limit === "number" && limit > 0 ? limit : COMBINED_RSS_LIMIT;
  const parts = normalizeSubredditList(subreddits);
  if (parts.length === 0) {
    throw new Error("Cannot build combined RSS URL: empty subreddit list");
  }
  if (parts.length > MAX_SUBREDDITS_PER_WORKER) {
    throw new Error(
      "Cannot build combined RSS URL: more than " +
        MAX_SUBREDDITS_PER_WORKER +
        " subreddits",
    );
  }
  return (
    "https://www.reddit.com/r/" + parts.join("+") + "/new.rss?limit=" + lim
  );
}

/**
 * Extract subreddit from an Atom entry: category, then link, then id.
 */
function extractSubredditFromRssEntry(entry, atomNamespace) {
  try {
    const categories = entry.getChildren("category", atomNamespace);
    if (categories && categories.length > 0) {
      for (let i = 0; i < categories.length; i++) {
        const termAttr = categories[i].getAttribute("term");
        if (termAttr) {
          const term = normalizeSubredditName(termAttr.getValue());
          if (term && isValidSubredditName(term)) return term;
        }
        const labelAttr = categories[i].getAttribute("label");
        if (labelAttr) {
          const label = normalizeSubredditName(labelAttr.getValue());
          if (label && isValidSubredditName(label)) return label;
        }
      }
    }
  } catch (e) {
    // ignore
  }

  let linkHref = "";
  try {
    const linkElement = entry.getChild("link", atomNamespace);
    if (linkElement && linkElement.getAttribute("href")) {
      linkHref = linkElement.getAttribute("href").getValue() || "";
    }
  } catch (e) {
    // ignore
  }
  if (linkHref) {
    const m = linkHref.match(/\/r\/([^\/\?#]+)/i);
    if (m && m[1]) {
      const sr = normalizeSubredditName(m[1]);
      if (sr && isValidSubredditName(sr)) return sr;
    }
  }

  try {
    const idElement = entry.getChild("id", atomNamespace);
    const idText = idElement ? idElement.getText() : "";
    if (idText) {
      const m2 = idText.match(/\/r\/([^\/\?#]+)/i);
      if (m2 && m2[1]) {
        const sr2 = normalizeSubredditName(m2[1]);
        if (sr2 && isValidSubredditName(sr2)) return sr2;
      }
    }
  } catch (e) {
    // ignore
  }

  return "";
}

/**
 * Send a Discord webhook alert to the owner channel.
 *
 * Notes:
 * - We only send for ERROR/CRITICAL by default to avoid spam.
 * - We include lots of context (run id, subreddit, HTTP codes, counters, stack).
 */
function notifyOwnerDiscord(config, alert) {
  try {
    const webhookUrl = config && config.errorDiscordUrl;
    if (!webhookUrl) {
      // Monitoring not configured; do nothing.
      return;
    }

    const severity = alert && alert.severity ? alert.severity : SEVERITY.ERROR;
    const shouldSend =
      severity === SEVERITY.ERROR || severity === SEVERITY.CRITICAL;
    if (!shouldSend) return;

    const title = `[${severity}] Worker 1 Monitor Alert`;
    const header = "GAS WORKER 1 Logs🔴‼️‼️‼️\n\n";
    const code = safeString(alert.code || "UNKNOWN");
    const message =
      header + truncate(alert.message || "", 1800 - header.length);

    const fields = [];
    const addField = (name, value) => {
      const v = truncate(value, 1024);
      if (!v) return;
      fields.push({ name: truncate(name, 256), value: v, inline: false });
    };

    addField("code", code);
    addField("time", nowIso());
    addField("run_id", safeString(config.runId || ""));
    addField("subreddit", safeString(alert.subreddit || ""));
    addField("http_status", safeString(alert.httpStatus || ""));
    addField(
      "consecutive_failures",
      safeString(alert.consecutiveFailures || ""),
    );
    addField("total_errors", safeString(alert.totalErrors || ""));
    addField("total_posts_saved", safeString(alert.totalProcessed || ""));
    addField("action_taken", safeString(alert.actionTaken || ""));
    addField("details", safeString(alert.details || ""));

    // Stack traces can be huge; keep it short
    const stack = truncate(alert.stack || "", 900);
    if (stack) {
      addField("stack (truncated)", "```" + stack + "```");
    }

    const payload = {
      username: "Worker 1 Monitor",
      embeds: [
        {
          title: title,
          description: message,
          color:
            severity === SEVERITY.CRITICAL
              ? 16711680
              : severity === SEVERITY.ERROR
                ? 16753920
                : 16776960,
          fields: fields.slice(0, 24),
          timestamp: new Date().toISOString(),
        },
      ],
    };

    UrlFetchApp.fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT, // keep a consistent UA on all outgoing requests
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
  } catch (e) {
    // Never crash the worker because monitoring failed
    Logger.log(`WARNING: Failed to send owner Discord alert: ${e.message}`);
  }
}

/**
 * Send a FINAL EXECUTION REPORT to the log Discord webhook.
 * This is sent at the end of every run (success or partial failure) so you can monitor health.
 *
 * Format requirement: use a code block (```text) to look like terminal output.
 */
function sendExecutionReport(
  config,
  stats,
  startTime,
  endTime,
  durationSeconds,
) {
  try {
    const webhookUrl = config && config.logDiscordUrl;
    if (!webhookUrl) return; // not configured

    const total = stats.totalSubreddits || 0;
    const success = stats.successCount || 0;
    const fail = stats.failCount || 0;
    const successRate =
      total > 0 ? ((success / total) * 100).toFixed(1) : "0.0";

    const postsFound = stats.postsFound || 0;
    const postsSaved = stats.postsSaved || 0;
    const savedRate =
      postsFound > 0 ? ((postsSaved / postsFound) * 100).toFixed(1) : "0.0";

    const startStr = startTime ? formatTimestamp(startTime) : "";
    const endStr = endTime ? formatTimestamp(endTime) : "";
    const durationStr =
      typeof durationSeconds === "number"
        ? durationSeconds.toFixed(2)
        : safeString(durationSeconds);

    let failedBlock = "None";
    if (stats.failedList && stats.failedList.length > 0) {
      const lines = [];
      lines.push("SUBREDDIT                      | REASON");
      lines.push(
        "--------------------------------+----------------------------------------",
      );
      stats.failedList.slice(0, 25).forEach((f) => {
        const name = truncate(f.name || "", 30).padEnd(30, " ");
        const reason = truncate(f.reason || "", 40);
        lines.push(`${name} | ${reason}`);
      });
      if (stats.failedList.length > 25) {
        lines.push(`... and ${stats.failedList.length - 25} more`);
      }
      failedBlock = lines.join("\n");
    }

    const reportLines = [];
    reportLines.push("GAS WORKER 1 Logs🔴‼️‼️‼️");
    reportLines.push("");
    reportLines.push("📊 FINAL EXECUTION REPORT");
    reportLines.push("");
    reportLines.push("⏱️ TIMING");
    reportLines.push(`  Start   : ${startStr}`);
    reportLines.push(`  End     : ${endStr}`);
    reportLines.push(`  Duration: ${durationStr}s`);
    reportLines.push("");
    reportLines.push("📈 STATISTICS");
    reportLines.push(`  Subreddits (total)   : ${total}`);
    reportLines.push(`  Subreddits OK        : ${success}`);
    reportLines.push(`  Subreddits failed    : ${fail}`);
    reportLines.push(`  Success rate         : ${successRate}%`);
    reportLines.push(`  Posts found (RSS)    : ${postsFound}`);
    reportLines.push(`  Posts saved (matches): ${postsSaved}`);
    reportLines.push(`  Save rate            : ${savedRate}%`);
    reportLines.push(`  Keywords (total)     : ${stats.keywordCount || 0}`);
    reportLines.push(
      `  Subreddits (unique)  : ${stats.uniqueSubreddits || total}`,
    );
    if (stats.successSummary) {
      reportLines.push(`  Success summary      : ${stats.successSummary}`);
    }
    if (stats.errorSummary) {
      reportLines.push(`  Error summary        : ${stats.errorSummary}`);
    }
    reportLines.push("");
    reportLines.push("❌ FAILED SUBREDDITS");
    reportLines.push(failedBlock);

    const content = "```text\n" + reportLines.join("\n") + "\n```";

    UrlFetchApp.fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      payload: JSON.stringify({ content: content }),
      muteHttpExceptions: true,
    });
  } catch (e) {
    Logger.log(`WARNING: Failed to send execution report: ${e.message}`);
  }
}

/**
 * Build short success summary: "saas:2, micro_saas:1, marketing:0"
 * Only includes subreddits that had no real errors.
 */
function buildWorker1SuccessSummary(
  savedBySubreddit,
  errorBySubreddit,
  subreddits,
) {
  const parts = [];
  const list = Array.isArray(subreddits) ? subreddits : [];
  for (let i = 0; i < list.length; i++) {
    const sr = list[i];
    if (errorBySubreddit && errorBySubreddit[sr]) continue;
    const n =
      savedBySubreddit && typeof savedBySubreddit[sr] === "number"
        ? savedBySubreddit[sr]
        : 0;
    parts.push(sr + ":" + n);
  }
  return parts.join(", ");
}

/**
 * Build error summary for real failures only: "saas: HTTP 500; marketing: ..."
 * Zero-match subreddits are NOT included.
 */
function buildWorker1ErrorSummary(errorBySubreddit, subreddits) {
  const parts = [];
  const list = Array.isArray(subreddits) ? subreddits : [];
  for (let i = 0; i < list.length; i++) {
    const sr = list[i];
    const reason = errorBySubreddit && errorBySubreddit[sr];
    if (!reason) continue;
    parts.push(sr + ": " + safeString(reason));
  }
  // Also include any unexpected keys not in the ordered list
  if (errorBySubreddit) {
    const listed = {};
    for (let i = 0; i < list.length; i++) listed[list[i]] = true;
    Object.keys(errorBySubreddit).forEach(function (sr) {
      if (listed[sr]) return;
      parts.push(sr + ": " + safeString(errorBySubreddit[sr]));
    });
  }
  return parts.join("; ");
}

/**
 * Minimal, single-row summary log to Google Sheets for Worker 1.
 * Writes ONE row per run with only high-signal metrics.
 *
 * Columns:
 * - Timestamp (end of run)
 * - DurationSeconds
 * - TotalSubreddits
 * - SuccessSubreddits (subreddits with no real error; 0 posts is still success)
 * - FailedSubreddits (subreddits with a real error only)
 * - TotalKeywords (unique keywords across all users after plan limits)
 * - UsedKeywords (sum of per-user keyword slots after plan limits)
 * - MatchedKeywords (unique keywords that matched at least once)
 * - PostsSaved
 * - ErrorsTotal
 * - LimitOrAbort (LIMIT_REACHED / ABORT: reason / empty)
 * - ErrorSummary (failed subreddit + reason only; not zero-match)
 * - SuccessSummary (short "sub:savedCount" for non-failed subreddits)
 */
function logWorker1SummaryToSheet(summary) {
  try {
    // Resolve spreadsheet: prefer active (editor/manual), else LOG_SHEET_ID (web app).
    let spreadsheet = null;
    try {
      spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    } catch (e) {
      spreadsheet = null;
    }

    if (!spreadsheet) {
      const props = PropertiesService.getScriptProperties();
      const sheetId = (props.getProperty("LOG_SHEET_ID") || "").trim();
      if (!sheetId) {
        // Sheet logging is optional – if no ID is configured, silently skip.
        return;
      }
      try {
        spreadsheet = SpreadsheetApp.openById(sheetId);
      } catch (openError) {
        try {
          Logger.log(
            "logWorker1SummaryToSheet: openById failed - " + openError.message,
          );
        } catch (e) {
          // ignore
        }
        return;
      }
    }

    // Get or create the 'Logs' sheet
    let sheet = spreadsheet.getSheetByName("Logs");
    const headers = [
      "Timestamp",
      "DurationSeconds",
      "TotalSubreddits",
      "SuccessSubreddits",
      "FailedSubreddits",
      "TotalKeywords",
      "UsedKeywords",
      "MatchedKeywords",
      "PostsSaved",
      "ErrorsTotal",
      "LimitOrAbort",
      "ErrorSummary",
      "SuccessSummary",
    ];

    if (!sheet) {
      try {
        sheet = spreadsheet.insertSheet("Logs");
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
      } catch (createError) {
        try {
          Logger.log(
            "logWorker1SummaryToSheet: Failed to create Logs sheet - " +
              createError.message,
          );
        } catch (e) {
          // ignore
        }
        return;
      }
    }

    // Ensure header row exists (in case someone deleted it)
    try {
      const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
      const headerMismatch = headers.some((h, idx) => firstRow[idx] !== h);
      if (headerMismatch) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
      }
    } catch (e) {
      // If header check fails, continue anyway – better to log than to crash
    }

    // Timestamp at end of run
    let timestamp;
    try {
      timestamp = formatTimestamp(summary.endTime || new Date());
    } catch (e) {
      timestamp = new Date().toISOString().replace("T", " ").substring(0, 19);
    }

    const limitOrAbort = summary && summary.limitReached ? "LIMIT_REACHED" : "";

    const row = [
      timestamp,
      typeof summary.durationSeconds === "number"
        ? summary.durationSeconds
        : "",
      summary.totalSubreddits || 0,
      summary.successCount || 0,
      summary.failCount || 0,
      summary.keywordCount || 0,
      summary.usedKeywordsCount || 0,
      summary.matchedKeywordsCount || 0,
      summary.postsSaved || 0,
      summary.errors || 0,
      limitOrAbort,
      summary.errorSummary || "",
      summary.successSummary || "",
    ];

    const nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 1, 1, row.length).setValues([row]);
  } catch (error) {
    try {
      Logger.log(
        "logWorker1SummaryToSheet error: " +
          (error && error.message ? error.message : String(error)),
      );
    } catch (e) {
      // ignore
    }
  }
}

/**
 * Shared combined-RSS scout. Returns a structured summary for doPost/doGet.
 * Makes at most ONE Reddit RSS request per run.
 *
 * @param {string[]} allowedSubreddits - Explicit list (required; max 10 after normalize)
 * @param {Object} [options] - Optional { runId, config, rssLimit }
 * @returns {Object} summary with success boolean
 */
function runCombinedSmartScout(allowedSubreddits, options) {
  const startTime = new Date();
  options = options || {};
  const rssLimit = resolveRssLimit(options.rssLimit);

  const emptySummary = function (extra) {
    const base = {
      success: false,
      runId: "",
      assignedSubreddits: 0,
      assignedNames: [],
      maximumSubreddits: MAX_SUBREDDITS_PER_WORKER,
      rssLimit: rssLimit,
      httpStatus: 0,
      postsReturned: 0,
      postsMapped: 0,
      unknownSubredditPosts: 0,
      keywordMatches: 0,
      leadsInserted: 0,
      duplicatesSkipped: 0,
      hitFeedLimit: false,
      postsPerSubreddit: {},
      combinedUrl: "",
      durationSeconds: 0,
      error: "",
    };
    if (extra) {
      for (const k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) base[k] = extra[k];
      }
    }
    return base;
  };

  Logger.log(`[${formatTimestamp(startTime)}] Worker 1 combined scout started`);

  let stats = {
    totalSubreddits: 0,
    successCount: 0,
    failCount: 0,
    postsFound: 0,
    postsSaved: 0,
    failedList: [],
    keywordCount: 0,
    usedKeywordsCount: 0,
    uniqueSubreddits: 0,
    matchedKeywordsSet: new Set(),
    savedBySubreddit: {},
    errorBySubreddit: {},
    successSummary: "",
    errorSummary: "",
  };

  let configForReport = null;
  let reportSent = false;
  let shouldSendDiscordReport = false;

  try {
    const config = options.config || getConfig();
    if (!config) {
      Logger.log("ERROR: Configuration missing. Please set script properties.");
      try {
        const props = PropertiesService.getScriptProperties();
        const errUrl = safeString(
          props.getProperty(ERROR_DISCORD_URL_KEY),
        ).trim();
        if (errUrl) {
          notifyOwnerDiscord(
            {
              errorDiscordUrl: errUrl,
              runId: safeString(new Date().getTime()),
            },
            {
              severity: SEVERITY.CRITICAL,
              code: "CONFIG_MISSING",
              message: "Worker 1 configuration is missing. Run aborted.",
              details:
                "Missing required Script Properties: SUPABASE_URL and/or SUPABASE_KEY",
              actionTaken: "ABORT_RUN",
            },
          );
        }
      } catch (e) {
        // ignore
      }
      return emptySummary({
        error: "Configuration missing for Worker 1.",
      });
    }
    configForReport = config;

    if (options.runId) {
      config.runId = safeString(options.runId);
    } else if (!config.runId) {
      try {
        config.runId = Utilities.getUuid();
      } catch (e) {
        config.runId = `${new Date().getTime()}`;
      }
    }

    const normalized = normalizeSubredditList(allowedSubreddits);
    Logger.log(
      "Run ID: " +
        config.runId +
        " | Assigned (raw→normalized): " +
        (Array.isArray(allowedSubreddits) ? allowedSubreddits.length : 0) +
        "→" +
        normalized.length +
        " | Max: " +
        MAX_SUBREDDITS_PER_WORKER,
    );
    Logger.log("Assigned subreddits: " + normalized.join(", "));

    if (normalized.length === 0) {
      Logger.log("No valid subreddits after normalize. No-op success.");
      const endNoop = new Date();
      return emptySummary({
        success: true,
        runId: config.runId,
        error: "",
        durationSeconds: (endNoop - startTime) / 1000,
      });
    }

    if (normalized.length > MAX_SUBREDDITS_PER_WORKER) {
      Logger.log(
        "ERROR: Worker subreddit capacity exceeded (" +
          normalized.length +
          " > " +
          MAX_SUBREDDITS_PER_WORKER +
          "). Reddit not called.",
      );
      return emptySummary({
        success: false,
        runId: config.runId,
        assignedSubreddits: normalized.length,
        assignedNames: normalized,
        receivedSubreddits: normalized.length,
        maximumSubreddits: MAX_SUBREDDITS_PER_WORKER,
        error: "Worker subreddit capacity exceeded",
      });
    }

    Logger.log("\n=== Step 1: Fetching Multi-Tenant Configuration ===");
    const mapResult = fetchMultiTenantMap(config, normalized);

    if (!mapResult || mapResult.success === false) {
      Logger.log(
        "ERROR: Failed to load active scraping tasks from Supabase: " +
          safeString(mapResult && mapResult.error),
      );
      shouldSendDiscordReport = true;
      const endMapFail = new Date();
      return emptySummary({
        success: false,
        runId: config.runId,
        assignedSubreddits: normalized.length,
        assignedNames: normalized,
        httpStatus: (mapResult && mapResult.httpStatus) || 0,
        error: safeString(
          (mapResult && mapResult.error) || "Supabase VIEW fetch failed",
        ),
        durationSeconds: (endMapFail - startTime) / 1000,
      });
    }

    const subredditMap = mapResult.subredditMap || {};

    if (
      mapResult.noTasks ||
      !subredditMap ||
      Object.keys(subredditMap).length === 0
    ) {
      Logger.log(
        "WARNING: No active scraping tasks for assigned subreddits. Nothing to process.",
      );
      const endEmpty = new Date();
      return emptySummary({
        success: true,
        runId: config.runId,
        assignedSubreddits: normalized.length,
        assignedNames: normalized,
        httpStatus: mapResult.httpStatus || 200,
        error: "",
        durationSeconds: (endEmpty - startTime) / 1000,
      });
    }

    // Only scrape subreddits that have at least one active task in the map,
    // but still request the assigned list so Master distribution stays intact.
    // Use the full assigned normalized list for the RSS URL so we do not
    // silently drop Master-assigned names; posts for subs with no tasks are ignored.
    const uniqueSubreddits = normalized.filter(function (sr) {
      return subredditMap[sr] && subredditMap[sr].length > 0;
    });

    if (uniqueSubreddits.length === 0) {
      Logger.log(
        "Assigned subreddits have no matching active tasks after map filter.",
      );
      const endNoTasks = new Date();
      return emptySummary({
        success: true,
        runId: config.runId,
        assignedSubreddits: normalized.length,
        assignedNames: normalized,
        durationSeconds: (endNoTasks - startTime) / 1000,
      });
    }

    stats.totalSubreddits = normalized.length;
    stats.uniqueSubreddits = uniqueSubreddits.length;
    uniqueSubreddits.forEach(function (sr) {
      stats.savedBySubreddit[sr] = 0;
    });

    try {
      const kwSet = new Set();
      const userKeywordUsage = {};
      uniqueSubreddits.forEach((sr) => {
        const watchers = subredditMap[sr] || [];
        watchers.forEach((u) => {
          const kws = u.keywords || [];
          if (u.userId && !userKeywordUsage[u.userId]) {
            userKeywordUsage[u.userId] = kws;
          }
          kws.forEach((k) => {
            const s = safeString(k).trim().toLowerCase();
            if (s) kwSet.add(s);
          });
        });
      });
      stats.keywordCount = kwSet.size;
      let usedTotal = 0;
      Object.keys(userKeywordUsage).forEach((userId) => {
        usedTotal += (userKeywordUsage[userId] || []).length;
      });
      stats.usedKeywordsCount = usedTotal;
    } catch (e) {
      // ignore
    }

    uniqueSubreddits.forEach((subreddit) => {
      Logger.log(
        `  - r/${subreddit}: ${(subredditMap[subreddit] || []).length} user(s) watching`,
      );
    });

    Logger.log("\n=== Step 2: One combined Reddit RSS request ===");
    Logger.log("RSS post limit for this run: " + rssLimit);
    // Use full normalized assigned list for the URL (Master-assigned set).
    const fetchResult = fetchCombinedRedditPosts(normalized, rssLimit);

    if (!fetchResult.ok) {
      const rssReason = safeString(
        fetchResult.error ||
          "Reddit fetch failed" +
            (fetchResult.httpStatus
              ? " (HTTP " + fetchResult.httpStatus + ")"
              : ""),
      );
      uniqueSubreddits.forEach(function (sr) {
        stats.errorBySubreddit[sr] = "combined RSS failed: " + rssReason;
        stats.failedList.push({
          name: sr,
          reason: "combined RSS failed: " + rssReason,
        });
      });
      stats.failCount = uniqueSubreddits.length;
      stats.successCount = 0;
      stats.successSummary = "";
      stats.errorSummary = buildWorker1ErrorSummary(
        stats.errorBySubreddit,
        uniqueSubreddits,
      );
      shouldSendDiscordReport = true;

      let code = "REDDIT_FETCH_FAILED";
      let severity = SEVERITY.ERROR;
      const status = fetchResult.httpStatus || 0;
      if (status === 429) {
        code = "REDDIT_RATE_LIMIT_429";
      } else if (status === 403) {
        code = "REDDIT_FORBIDDEN_403";
        severity = SEVERITY.CRITICAL;
      } else if (status >= 500) {
        code = "REDDIT_SERVER_5XX";
      } else if (
        safeString(fetchResult.error).toLowerCase().indexOf("parse") >= 0 ||
        safeString(fetchResult.error).toLowerCase().indexOf("xml") >= 0
      ) {
        code = "REDDIT_PARSE_ERROR";
      }

      notifyOwnerDiscord(config, {
        severity: severity,
        code: code,
        message: "Worker 1 combined Reddit RSS failed. No retry in this run.",
        subreddit: normalized.join("+"),
        httpStatus: status,
        totalErrors: 1,
        totalProcessed: 0,
        actionTaken: "NO_RETRY_SINGLE_REQUEST",
        details: safeString(fetchResult.error),
      });

      const endFail = new Date();
      const durationFail = (endFail - startTime) / 1000;
      try {
        logWorker1SummaryToSheet({
          startTime: startTime,
          endTime: endFail,
          durationSeconds: durationFail,
          totalSubreddits: stats.totalSubreddits || 0,
          successCount: 0,
          failCount: stats.failCount || 0,
          keywordCount: stats.keywordCount || 0,
          usedKeywordsCount: stats.usedKeywordsCount || 0,
          matchedKeywordsCount: 0,
          postsSaved: 0,
          errors: stats.failCount || 0,
          limitReached: false,
          errorSummary: stats.errorSummary || "",
          successSummary: "",
        });
      } catch (e) {
        // ignore
      }

      try {
        sendExecutionReport(config, stats, startTime, endFail, durationFail);
        reportSent = true;
      } catch (e) {
        // ignore
      }

      return emptySummary({
        success: false,
        runId: config.runId,
        assignedSubreddits: normalized.length,
        assignedNames: normalized,
        httpStatus: status,
        combinedUrl: fetchResult.combinedUrl || "",
        retryAfter: fetchResult.retryAfter || "",
        error:
          status === 429
            ? "Reddit RSS rate limited"
            : safeString(fetchResult.error || "Reddit RSS request failed"),
        responseSnippet: truncate(fetchResult.responseSnippet || "", 200),
        durationSeconds: durationFail,
      });
    }

    stats.successCount = 0; // recalculated after save loop
    const posts = fetchResult.posts || [];
    stats.postsFound = posts.length;

    Logger.log(
      "Combined RSS OK | postsReturned=" +
        fetchResult.postsReturned +
        " postsMapped=" +
        fetchResult.postsMapped +
        " unknownSkipped=" +
        fetchResult.unknownSubredditPosts +
        " hitFeedLimit=" +
        fetchResult.hitFeedLimit,
    );
    if (fetchResult.hitFeedLimit) {
      Logger.log(
        "WARNING: Combined feed reached result limit; some posts may have been excluded.",
      );
    }
    Logger.log(
      "Posts per subreddit: " +
        JSON.stringify(fetchResult.postsPerSubreddit || {}),
    );

    let totalProcessed = 0;
    let totalErrors = 0;
    let keywordMatches = 0;
    let duplicatesSkipped = 0;

    Logger.log("\n=== Step 3: Keyword match + save leads ===");
    for (let pi = 0; pi < posts.length; pi++) {
      const post = posts[pi];
      const actualSubreddit = normalizeSubredditName(post.subreddit);
      const usersWatching = subredditMap[actualSubreddit];
      if (!usersWatching || usersWatching.length === 0) {
        continue;
      }

      for (let ui = 0; ui < usersWatching.length; ui++) {
        const userConfig = usersWatching[ui];
        const matchedKeywords = getMatchedKeywords(post, userConfig.keywords);
        if (matchedKeywords.length === 0) continue;

        keywordMatches++;

        if (isPostSavingLimitEnabled() && totalProcessed >= MAX_POSTS_PER_RUN) {
          break;
        }

        const remainingLimit = isPostSavingLimitEnabled()
          ? MAX_POSTS_PER_RUN - totalProcessed
          : null;

        const result = savePostToSupabase(
          config,
          post,
          userConfig.alertId,
          actualSubreddit,
          remainingLimit,
          matchedKeywords,
        );

        if (result.success) {
          totalProcessed++;
          stats.postsSaved = totalProcessed;
          if (
            actualSubreddit &&
            typeof stats.savedBySubreddit[actualSubreddit] === "number"
          ) {
            stats.savedBySubreddit[actualSubreddit]++;
          } else if (actualSubreddit) {
            stats.savedBySubreddit[actualSubreddit] =
              (stats.savedBySubreddit[actualSubreddit] || 0) + 1;
          }
          try {
            matchedKeywords.forEach((k) => {
              const v = safeString(k).trim();
              if (v) stats.matchedKeywordsSet.add(v);
            });
          } catch (e) {
            // ignore
          }
          Logger.log(
            `✓ Saved post for user ${userConfig.userId.substring(
              0,
              8,
            )}... (alert: ${userConfig.alertId.substring(0, 8)}...) r/${actualSubreddit}`,
          );
        } else if (result.error) {
          totalErrors++;
          if (actualSubreddit) {
            // Keep first real error reason per subreddit for the sheet summary
            if (!stats.errorBySubreddit[actualSubreddit]) {
              stats.errorBySubreddit[actualSubreddit] = safeString(
                result.error,
              );
            }
          }
        } else {
          // duplicate (409): success false, error null
          duplicatesSkipped++;
        }
      }

      if (isPostSavingLimitEnabled() && totalProcessed >= MAX_POSTS_PER_RUN) {
        break;
      }
    }

    const endTime = new Date();
    const duration = (endTime - startTime) / 1000;
    Logger.log(`\n[${formatTimestamp(endTime)}] Worker 1 completed`);
    Logger.log(`Duration: ${duration.toFixed(2)}s`);
    Logger.log(
      `leadsInserted=${totalProcessed} duplicatesSkipped=${duplicatesSkipped} keywordMatches=${keywordMatches} errors=${totalErrors}`,
    );

    let matchedKeywordsCount = 0;
    try {
      matchedKeywordsCount = stats.matchedKeywordsSet
        ? stats.matchedKeywordsSet.size || 0
        : 0;
    } catch (e) {
      matchedKeywordsCount = 0;
    }

    // Success = subreddit finished with no real error (0 posts saved is still OK).
    // Failed = subreddit had at least one real save/processing error.
    stats.failedList = [];
    let successCount = 0;
    let failCount = 0;
    uniqueSubreddits.forEach(function (sr) {
      if (stats.errorBySubreddit[sr]) {
        failCount++;
        stats.failedList.push({
          name: sr,
          reason: safeString(stats.errorBySubreddit[sr]),
        });
      } else {
        successCount++;
      }
    });
    stats.successCount = successCount;
    stats.failCount = failCount;
    stats.successSummary = buildWorker1SuccessSummary(
      stats.savedBySubreddit,
      stats.errorBySubreddit,
      uniqueSubreddits,
    );
    stats.errorSummary = buildWorker1ErrorSummary(
      stats.errorBySubreddit,
      uniqueSubreddits,
    );

    Logger.log(
      "SuccessSubreddits=" + successCount + " FailedSubreddits=" + failCount,
    );
    Logger.log("SuccessSummary=" + stats.successSummary);
    if (stats.errorSummary) {
      Logger.log("ErrorSummary=" + stats.errorSummary);
    }

    logWorker1SummaryToSheet({
      startTime: startTime,
      endTime: endTime,
      durationSeconds: duration,
      totalSubreddits: stats.totalSubreddits || 0,
      successCount: successCount,
      failCount: failCount,
      keywordCount: stats.keywordCount || 0,
      usedKeywordsCount: stats.usedKeywordsCount || 0,
      matchedKeywordsCount: matchedKeywordsCount,
      postsSaved: totalProcessed,
      errors: totalErrors,
      limitReached: false,
      errorSummary: stats.errorSummary || "",
      successSummary: stats.successSummary || "",
    });

    shouldSendDiscordReport = totalErrors > 0 || failCount > 0;
    if (shouldSendDiscordReport) {
      stats.postsSaved = totalProcessed;
      sendExecutionReport(config, stats, startTime, endTime, duration);
      reportSent = true;
    } else {
      reportSent = true;
    }

    return {
      success: totalErrors === 0,
      partialSuccess: totalErrors > 0 && totalProcessed > 0,
      runId: config.runId,
      assignedSubreddits: normalized.length,
      assignedNames: normalized,
      maximumSubreddits: MAX_SUBREDDITS_PER_WORKER,
      rssLimit: rssLimit,
      httpStatus: fetchResult.httpStatus || 200,
      postsReturned: fetchResult.postsReturned || 0,
      postsMapped: fetchResult.postsMapped || 0,
      unknownSubredditPosts: fetchResult.unknownSubredditPosts || 0,
      keywordMatches: keywordMatches,
      leadsInserted: totalProcessed,
      duplicatesSkipped: duplicatesSkipped,
      leadInsertErrors: totalErrors,
      hitFeedLimit: !!fetchResult.hitFeedLimit,
      postsPerSubreddit: fetchResult.postsPerSubreddit || {},
      combinedUrl: fetchResult.combinedUrl || "",
      durationSeconds: duration,
      error: totalErrors > 0 ? "One or more lead insertions failed" : "",
    };
  } catch (error) {
    Logger.log(`FATAL ERROR: ${error.message}`);
    Logger.log(error.stack);
    shouldSendDiscordReport = true;
    try {
      const config = getConfig();
      if (config) {
        notifyOwnerDiscord(config, {
          severity: SEVERITY.CRITICAL,
          code: "RUN_FATAL_ERROR",
          message: "Worker 1 crashed with an unhandled (fatal) error.",
          details: safeString(error.message),
          stack: error.stack,
          actionTaken: "CRASH",
        });
      }
    } catch (e) {
      // ignore
    }
    return emptySummary({
      error: safeString(error && error.message ? error.message : error),
      durationSeconds: (new Date() - startTime) / 1000,
    });
  } finally {
    try {
      if (configForReport && !reportSent && shouldSendDiscordReport) {
        const endTime = new Date();
        const duration = (endTime - startTime) / 1000;
        if (!stats.postsSaved) stats.postsSaved = 0;
        if (!stats.postsFound) stats.postsFound = 0;
        sendExecutionReport(
          configForReport,
          stats,
          startTime,
          endTime,
          duration,
        );
      }
    } catch (e) {
      // ignore
    }
  }
}

/**
 * Thin wrapper used by Master doPost path. Requires an explicit subreddit list.
 */
function runSmartScoutForSubreddits(allowedSubreddits) {
  return runCombinedSmartScout(allowedSubreddits);
}

/**
 * Manual / editor entry. Requires an explicit subreddit array (max 10).
 * Does NOT scrape all VIEW subreddits.
 */
function runSmartScout(subreddits) {
  if (!Array.isArray(subreddits) || subreddits.length === 0) {
    Logger.log(
      "runSmartScout: explicit subreddits required (e.g. ['saas','startups']). Max " +
        MAX_SUBREDDITS_PER_WORKER +
        ".",
    );
    return {
      success: false,
      maximumSubreddits: MAX_SUBREDDITS_PER_WORKER,
      error:
        "Explicit subreddits required (max " +
        MAX_SUBREDDITS_PER_WORKER +
        "). Pass an array such as ['saas','startups'].",
    };
  }
  return runCombinedSmartScout(subreddits);
}

/**
 * Get configuration from Script Properties
 *
 * Reads from Google Apps Script Properties:
 * - SUPABASE_URL: Your Supabase project URL (e.g., https://xxxxx.supabase.co)
 * - SUPABASE_KEY: Your Supabase Service Role key (JWT token)
 *
 * To set these: File > Project Settings > Script Properties
 */
function getConfig() {
  const props = PropertiesService.getScriptProperties();

  // Read from Script Properties (set in File > Project Settings > Script Properties)
  const supabaseUrl = props.getProperty("SUPABASE_URL");
  const supabaseKey = props.getProperty("SUPABASE_KEY");
  const errorDiscordUrl = props.getProperty(ERROR_DISCORD_URL_KEY);
  const logDiscordUrl = props.getProperty(LOG_DISCORD_URL_KEY);
  const masterWorkerToken = props.getProperty("MASTER_WORKER_TOKEN");

  if (!supabaseUrl || !supabaseKey) {
    Logger.log("Missing configuration properties:");
    Logger.log(`  SUPABASE_URL: ${supabaseUrl ? "✓" : "✗"}`);
    Logger.log(`  SUPABASE_KEY: ${supabaseKey ? "✓" : "✗"}`);
    Logger.log(
      "Please set these in: File > Project Settings > Script Properties",
    );
    return null;
  }

  return {
    supabaseUrl: supabaseUrl.trim(),
    supabaseKey: supabaseKey.trim(),
    errorDiscordUrl: errorDiscordUrl ? errorDiscordUrl.trim() : "",
    logDiscordUrl: logDiscordUrl ? logDiscordUrl.trim() : "",
    masterWorkerToken: masterWorkerToken ? masterWorkerToken.trim() : "",
  };
}

/**
 * Fetch Multi-Tenant Map
 *
 * Returns a structured result:
 * - { success:false, error, httpStatus, subredditMap:{} } on Supabase/request/parse failure
 * - { success:true, noTasks:true, httpStatus:200, subredditMap:{} } when no active tasks
 * - { success:true, httpStatus:200, subredditMap:{...} } when tasks exist
 *
 * Map shape:
 * {
 *   "saas": [
 *     { userId: "uuid-A", alertId: "alert-1", keywords: ["seo", "marketing"] },
 *     { userId: "uuid-B", alertId: "alert-2", keywords: ["saas"] }
 *   ],
 *   "entrepreneur": [
 *     { userId: "uuid-A", alertId: "alert-3", keywords: ["seo", "marketing"] }
 *   ]
 * }
 */
function fetchMultiTenantMap(config, allowedSubreddits) {
  try {
    // Fetch from VIEW instead of raw tables
    // The VIEW automatically filters out unpaid users (expired trial, canceled/past_due subscription)
    Logger.log("Fetching active scraping tasks from VIEW...");
    let viewUrl = `${config.supabaseUrl}/rest/v1/active_scraping_tasks?select=alert_id,user_id,subreddit,keywords,plan_type`;

    // If this worker has a specific list of subreddits, filter at the VIEW level.
    if (
      allowedSubreddits &&
      Array.isArray(allowedSubreddits) &&
      allowedSubreddits.length > 0
    ) {
      const normalized = [];
      for (let i = 0; i < allowedSubreddits.length; i++) {
        const sr = safeString(allowedSubreddits[i])
          .replace(/^r\//, "")
          .toLowerCase();
        if (sr) normalized.push(sr);
      }
      if (normalized.length > 0) {
        const inList = normalized
          .map(function (sr) {
            return encodeURIComponent(sr);
          })
          .join(",");
        viewUrl += `&subreddit=in.(${inList})`;
      }
    }
    const viewResponse = UrlFetchApp.fetch(viewUrl, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      muteHttpExceptions: true,
    });

    const viewStatusCode = viewResponse.getResponseCode();
    const viewResponseText = viewResponse.getContentText();

    if (viewStatusCode !== 200) {
      Logger.log(
        `ERROR: Supabase API returned ${viewStatusCode} when fetching VIEW`,
      );
      Logger.log(`Response: ${viewResponseText}`);
      notifyOwnerDiscord(config, {
        severity: SEVERITY.ERROR,
        code: "SUPABASE_VIEW_FETCH_FAILED",
        message:
          "Worker 1 could not fetch active_scraping_tasks VIEW from Supabase.",
        httpStatus: viewStatusCode,
        details: truncate(viewResponseText, 500),
        actionTaken: "RETURN_STRUCTURED_FAILURE",
      });
      return {
        success: false,
        error: "Supabase VIEW fetch failed",
        httpStatus: viewStatusCode,
        subredditMap: {},
      };
    }

    let tasks;
    try {
      tasks = JSON.parse(viewResponseText);
    } catch (parseError) {
      Logger.log(
        "ERROR parsing active_scraping_tasks JSON: " +
          (parseError && parseError.message
            ? parseError.message
            : String(parseError)),
      );
      return {
        success: false,
        error: "Supabase VIEW returned invalid JSON",
        httpStatus: viewStatusCode,
        subredditMap: {},
      };
    }

    if (!Array.isArray(tasks) || tasks.length === 0) {
      Logger.log(
        "No active scraping tasks found (all users locked or no alerts)",
      );
      return {
        success: true,
        noTasks: true,
        httpStatus: 200,
        subredditMap: {},
      };
    }

    Logger.log(`Found ${tasks.length} active scraping task(s) from VIEW`);

    // Build subredditMap directly from VIEW rows
    const subredditMap = {};

    for (const task of tasks) {
      // VIEW already filtered; just validate required fields
      if (
        !task.alert_id ||
        !task.subreddit ||
        !task.user_id ||
        !task.keywords
      ) {
        continue;
      }

      // Apply per-plan keyword limit (VIEW includes plan_type)
      const planType = task.plan_type || "default";
      const limit =
        PLAN_KEYWORD_LIMITS[planType] || PLAN_KEYWORD_LIMITS.default;
      const keywords = Array.isArray(task.keywords)
        ? task.keywords.slice(0, limit)
        : [];

      // Skip if no keywords after limit
      if (keywords.length === 0) {
        Logger.log(
          `Skipping task ${task.alert_id} - no keywords after plan limit`,
        );
        continue;
      }

      // Normalize subreddit name
      const subreddit = task.subreddit.replace(/^r\//, "").toLowerCase();

      // Initialize subreddit array if needed
      if (!subredditMap[subreddit]) {
        subredditMap[subreddit] = [];
      }

      // Add user configuration to this subreddit
      subredditMap[subreddit].push({
        userId: task.user_id,
        alertId: task.alert_id,
        keywords: keywords,
      });
    }

    if (Object.keys(subredditMap).length === 0) {
      return {
        success: true,
        noTasks: true,
        httpStatus: 200,
        subredditMap: {},
      };
    }

    return {
      success: true,
      httpStatus: 200,
      subredditMap: subredditMap,
    };
  } catch (error) {
    Logger.log(`ERROR fetching multi-tenant map: ${error.message}`);
    Logger.log(error.stack);
    return {
      success: false,
      error: safeString(
        error && error.message ? error.message : "Unknown map fetch error",
      ),
      httpStatus: 0,
      subredditMap: {},
    };
  }
}

/**
 * Web entry point for POST-based invocation from the Master dispatcher.
 * Expects JSON body: { subreddits: string[], rssLimit?: number, token: string, runId?: string }.
 */
function doPost(e) {
  let config = null;
  try {
    config = getConfig();
    if (!config) {
      Logger.log(
        "doPost: Configuration missing for Worker 1. Aborting request.",
      );
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Configuration missing for Worker 1.",
          maximumSubreddits: MAX_SUBREDDITS_PER_WORKER,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (!e || !e.postData || !e.postData.contents) {
      Logger.log("doPost: Missing request body.");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing request body.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    let bodyRaw = e.postData.contents;
    let body;
    try {
      body = JSON.parse(bodyRaw);
    } catch (parseError) {
      Logger.log(
        "doPost: Failed to parse JSON body: " +
          (parseError && parseError.message
            ? parseError.message
            : String(parseError)),
      );
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Invalid JSON body.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const subreddits = body && body.subreddits;
    if (!Array.isArray(subreddits) || subreddits.length === 0) {
      Logger.log("doPost: subreddits array is missing or empty.");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "subreddits array is required and must be non-empty.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const incomingToken =
      (body && body.token) ||
      (e.parameter && e.parameter.token) ||
      (e.headers && e.headers["X-Master-Worker-Token"]) ||
      "";
    const expectedToken = config.masterWorkerToken || "";

    if (!expectedToken || incomingToken !== expectedToken) {
      Logger.log("doPost: Invalid or missing MASTER_WORKER_TOKEN.");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Forbidden: invalid token.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const runId = body && body.runId ? safeString(body.runId) : "";
    if (runId) {
      config.runId = runId;
    }

    const rssLimit = resolveRssLimit(body && body.rssLimit);

    Logger.log(
      "doPost: Received " +
        subreddits.length +
        " subreddit(s) from Master for processing (rssLimit=" +
        rssLimit +
        ").",
    );

    const summary = runCombinedSmartScout(subreddits, {
      config: config,
      runId: runId || config.runId,
      rssLimit: rssLimit,
    });

    return ContentService.createTextOutput(JSON.stringify(summary)).setMimeType(
      ContentService.MimeType.JSON,
    );
  } catch (error) {
    Logger.log(
      "doPost fatal error: " +
        (error && error.message ? error.message : String(error)),
    );
    if (config) {
      try {
        notifyOwnerDiscord(config, {
          severity: SEVERITY.ERROR,
          code: "WORKER_DOPOST_ERROR",
          message:
            "Worker 1 doPost crashed while processing Master dispatcher request.",
          details: safeString(error && error.message),
          stack: error && error.stack ? error.stack : "",
          actionTaken: "RETURN_ERROR_RESPONSE",
        });
      } catch (notifyError) {
        // ignore
      }
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error:
          error && error.message ? error.message : "Unknown error in doPost.",
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * One combined Reddit /new.rss fetch for the assigned subreddit list.
 * At most one UrlFetchApp call to Reddit per invocation.
 *
 * @param {string[]} subreddits
 * @param {number} [rssLimit] - Posts to request (falls back to COMBINED_RSS_LIMIT)
 * @returns {Object} { ok, httpStatus, posts, postsReturned, postsMapped,
 *   unknownSubredditPosts, postsPerSubreddit, hitFeedLimit, combinedUrl,
 *   retryAfter, error, responseSnippet }
 */
function fetchCombinedRedditPosts(subreddits, rssLimit) {
  const normalized = normalizeSubredditList(subreddits);
  const limit = resolveRssLimit(rssLimit);
  const assignedSet = {};
  for (let i = 0; i < normalized.length; i++) {
    assignedSet[normalized[i]] = true;
  }

  let combinedUrl = "";
  try {
    combinedUrl = buildCombinedRssUrl(normalized, limit);
  } catch (buildErr) {
    return {
      ok: false,
      httpStatus: 0,
      posts: [],
      postsReturned: 0,
      postsMapped: 0,
      unknownSubredditPosts: 0,
      postsPerSubreddit: {},
      hitFeedLimit: false,
      combinedUrl: "",
      retryAfter: "",
      error: safeString(
        buildErr && buildErr.message ? buildErr.message : buildErr,
      ),
      responseSnippet: "",
    };
  }

  Logger.log("Combined RSS URL: " + combinedUrl);

  const response = UrlFetchApp.fetch(combinedUrl, {
    method: "GET",
    headers: {
      "User-Agent": REDDIT_USER_AGENT,
      Accept: "application/rss+xml,application/xml,text/xml,*/*",
      "Accept-Language": "en-US,en;q=0.9",
    },
    muteHttpExceptions: true,
  });

  const statusCode = response.getResponseCode();
  const responseText = response.getContentText();
  let retryAfter = "";
  try {
    const headers = response.getAllHeaders();
    if (headers) {
      retryAfter =
        headers["Retry-After"] ||
        headers["retry-after"] ||
        headers["RETRY-AFTER"] ||
        "";
      retryAfter = safeString(retryAfter);
    }
  } catch (e) {
    // ignore
  }

  Logger.log(
    "Reddit RSS HTTP " +
      statusCode +
      (retryAfter ? " Retry-After=" + retryAfter : ""),
  );

  if (statusCode !== 200) {
    Logger.log(
      "ERROR: Reddit combined RSS returned " +
        statusCode +
        " | " +
        truncate(responseText, 200),
    );
    return {
      ok: false,
      httpStatus: statusCode,
      posts: [],
      postsReturned: 0,
      postsMapped: 0,
      unknownSubredditPosts: 0,
      postsPerSubreddit: {},
      hitFeedLimit: false,
      combinedUrl: combinedUrl,
      retryAfter: retryAfter,
      error: "Reddit RSS HTTP " + statusCode,
      responseSnippet: truncate(responseText, 200),
    };
  }

  try {
    if (!responseText || responseText.indexOf("<feed") === -1) {
      return {
        ok: false,
        httpStatus: statusCode,
        posts: [],
        postsReturned: 0,
        postsMapped: 0,
        unknownSubredditPosts: 0,
        postsPerSubreddit: {},
        hitFeedLimit: false,
        combinedUrl: combinedUrl,
        retryAfter: retryAfter,
        error: "Reddit RSS did not return a valid Atom feed.",
        responseSnippet: truncate(responseText, 200),
      };
    }

    const document = XmlService.parse(responseText);
    const root = document.getRootElement();
    const atomNamespace = XmlService.getNamespace(
      "http://www.w3.org/2005/Atom",
    );
    const entries = root.getChildren("entry", atomNamespace);

    if (!entries || entries.length === 0) {
      return {
        ok: true,
        httpStatus: 200,
        posts: [],
        postsReturned: 0,
        postsMapped: 0,
        unknownSubredditPosts: 0,
        postsPerSubreddit: {},
        hitFeedLimit: false,
        combinedUrl: combinedUrl,
        retryAfter: "",
        error: "",
        responseSnippet: "",
      };
    }

    const postsReturned = entries.length;
    const hitFeedLimit = postsReturned >= limit;
    const seenIds = {};
    const posts = [];
    let unknownSubredditPosts = 0;
    const postsPerSubreddit = {};

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];

      const titleElement = entry.getChild("title", atomNamespace);
      const title = titleElement ? titleElement.getText() : "";

      const contentElement = entry.getChild("content", atomNamespace);
      let selftext = "";
      if (contentElement) {
        const contentText = contentElement.getText();
        selftext = contentText.replace(/<[^>]*>/g, "").trim();
      }

      const linkElement = entry.getChild("link", atomNamespace);
      let url = "";
      if (linkElement && linkElement.getAttribute("href")) {
        url = linkElement.getAttribute("href").getValue() || "";
      }

      const authorElement = entry.getChild("author", atomNamespace);
      let author = "[deleted]";
      if (authorElement) {
        const nameElement = authorElement.getChild("name", atomNamespace);
        if (nameElement) {
          author = nameElement.getText();
        }
      }

      const idElement = entry.getChild("id", atomNamespace);
      const id = idElement ? idElement.getText() : "";

      const updatedElement = entry.getChild("updated", atomNamespace);
      let created_utc = Math.floor(Date.now() / 1000);
      if (updatedElement) {
        const updatedText = updatedElement.getText();
        try {
          const date = new Date(updatedText);
          created_utc = Math.floor(date.getTime() / 1000);
        } catch (e) {
          Logger.log("Warning: Could not parse date: " + updatedText);
        }
      }

      if (!id || !title || !author || !created_utc) {
        continue;
      }

      if (seenIds[id]) {
        continue;
      }
      seenIds[id] = true;

      const actualSubreddit = extractSubredditFromRssEntry(
        entry,
        atomNamespace,
      );
      if (!actualSubreddit || !assignedSet[actualSubreddit]) {
        unknownSubredditPosts++;
        Logger.log(
          "Skipping post with unknown/unassigned subreddit: " +
            truncate(actualSubreddit || "(empty)", 40) +
            " | " +
            truncate(title, 60),
        );
        continue;
      }

      postsPerSubreddit[actualSubreddit] =
        (postsPerSubreddit[actualSubreddit] || 0) + 1;

      posts.push({
        id: id,
        title: title,
        body: selftext,
        url: url,
        author: author,
        subreddit: actualSubreddit,
        created_utc: created_utc,
      });
    }

    return {
      ok: true,
      httpStatus: 200,
      posts: posts,
      postsReturned: postsReturned,
      postsMapped: posts.length,
      unknownSubredditPosts: unknownSubredditPosts,
      postsPerSubreddit: postsPerSubreddit,
      hitFeedLimit: hitFeedLimit,
      combinedUrl: combinedUrl,
      retryAfter: "",
      error: "",
      responseSnippet: "",
    };
  } catch (error) {
    Logger.log(
      "ERROR parsing combined Reddit RSS: " +
        (error && error.message ? error.message : String(error)),
    );
    if (error && error.stack) Logger.log(error.stack);
    return {
      ok: false,
      httpStatus: statusCode,
      posts: [],
      postsReturned: 0,
      postsMapped: 0,
      unknownSubredditPosts: 0,
      postsPerSubreddit: {},
      hitFeedLimit: false,
      combinedUrl: combinedUrl,
      retryAfter: retryAfter,
      error:
        "Reddit RSS parse error: " +
        safeString(error && error.message ? error.message : error),
      responseSnippet: truncate(responseText, 200),
    };
  }
}

/**
 * Extract short Reddit post ID from full Reddit URL/ID
 * Reddit RSS provides full URLs like: https://www.reddit.com/r/saas/comments/abc123/title/
 * We need just the short ID: abc123
 */
function extractRedditPostId(redditId) {
  if (!redditId) return "";

  // Reddit ID format in RSS: https://www.reddit.com/r/subreddit/comments/SHORT_ID/title/
  // We need to extract the SHORT_ID part
  const match = redditId.match(/\/comments\/([^\/]+)\//);
  if (match && match[1]) {
    return match[1];
  }

  // If it's already a short ID (just letters/numbers), return as-is
  if (/^[a-z0-9]+$/i.test(redditId)) {
    return redditId;
  }

  // Fallback: try to extract from any URL pattern
  const parts = redditId.split("/");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "comments" && parts[i + 1]) {
      return parts[i + 1];
    }
  }

  // Last resort: return the last meaningful part
  return redditId.split("/").pop() || redditId;
}

/**
 * Normalize string for space-insensitive matching: lowercase and remove all whitespace.
 * So "AI powered" and "AIpowered" both become "aipowered" and match.
 */
function normalizeForKeywordMatch(s) {
  return (s || "").toLowerCase().replace(/\s+/g, "");
}

/**
 * Return which keywords matched the post (case-insensitive, space-insensitive; for saving to leads.matched_keywords).
 * Matching ignores spaces so "AIpowered" matches "AI powered", "real time" matches "realtime".
 * @param {Object} post - Post object with title and body
 * @param {Array} keywords - Array of keyword strings
 * @returns {string[]} Array of original keyword strings that matched (e.g. ["seo", "marketing"])
 */
function getMatchedKeywords(post, keywords) {
  if (!keywords || keywords.length === 0) return [];
  const title = (post.title || "").toLowerCase();
  const body = (post.body || "").toLowerCase();
  const titleNorm = normalizeForKeywordMatch(post.title || "");
  const bodyNorm = normalizeForKeywordMatch(post.body || "");
  const matched = [];
  for (let i = 0; i < keywords.length; i++) {
    const k = keywords[i];
    const lower = (k && String(k).trim()).toLowerCase();
    if (!lower) continue;
    const keywordNorm = normalizeForKeywordMatch(lower);
    // Match with spaces (exact substring) OR without spaces (so "AI powered" matches "AIpowered")
    if (
      title.includes(lower) ||
      body.includes(lower) ||
      titleNorm.includes(keywordNorm) ||
      bodyNorm.includes(keywordNorm)
    ) {
      matched.push(String(k).trim());
    }
  }
  return matched;
}

/**
 * Check if a post matches any of the given keywords (case-insensitive)
 * A post matches if its title OR body contains at least one keyword
 * @param {Object} post - Post object with title and body
 * @param {Array} keywords - Array of keyword strings
 * @returns {boolean} True if post matches any keyword
 */
function matchesKeywords(post, keywords) {
  return getMatchedKeywords(post, keywords).length > 0;
}

/**
 * Save a single post to Supabase leads table
 * Handles duplicates gracefully (logs and continues)
 *
 * @param {Object} config - Configuration object with supabaseUrl and supabaseKey
 * @param {Object} post - Post object to save
 * @param {string} alertId - The alert ID to associate with this post
 * @param {string} subreddit - The subreddit name
 * @param {number|null} remainingLimit - Optional limit check (null = no limit)
 * @param {string[]} [matchedKeywords] - Keywords that matched this post (for notifications)
 * @returns {Object} Object with success boolean and error message (if any)
 */
function savePostToSupabase(
  config,
  post,
  alertId,
  subreddit,
  remainingLimit,
  matchedKeywords,
) {
  // Check limit only when a numeric post-saving cap is enabled
  if (
    remainingLimit !== null &&
    typeof remainingLimit === "number" &&
    remainingLimit <= 0
  ) {
    return { success: false, error: "Limit reached" };
  }

  try {
    // Extract short post ID
    const redditPostId = extractRedditPostId(post.id);

    if (!redditPostId) {
      Logger.log(`Warning: Could not extract post ID from: ${post.id}`);
      return { success: false, error: "Invalid post ID" };
    }

    const matchedList = Array.isArray(matchedKeywords) ? matchedKeywords : [];

    // Prepare data for Supabase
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
    };
    if (matchedList.length > 0) {
      leadData.matched_keywords = matchedList;
    }

    // Insert into Supabase
    const url = `${config.supabaseUrl}/rest/v1/leads`;
    const response = UrlFetchApp.fetch(url, {
      method: "POST",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
        "User-Agent": REDDIT_USER_AGENT,
      },
      payload: JSON.stringify(leadData),
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    const responseText = response.getContentText();

    if (statusCode === 201 || statusCode === 200) {
      return { success: true, error: null };
    } else if (statusCode === 409 || statusCode === 23505) {
      // Duplicate key error (UNIQUE constraint violation)
      // This is expected - post already exists for this or another user
      return { success: false, error: null }; // Not an error, just skip
    } else {
      Logger.log(`✗ Failed to save post ${redditPostId}: HTTP ${statusCode}`);
      Logger.log(`Response: ${responseText.substring(0, 200)}`);
      // Only notify owner for high-signal Supabase issues (avoid spamming per post)
      if (
        (statusCode === 401 || statusCode === 403) &&
        !config._notifiedSupabaseAuthError
      ) {
        config._notifiedSupabaseAuthError = true;
        notifyOwnerDiscord(config, {
          severity: SEVERITY.CRITICAL,
          code: "SUPABASE_AUTH_ERROR",
          message: "Worker 1 cannot write leads to Supabase (auth error).",
          httpStatus: statusCode,
          details: truncate(responseText, 700),
          actionTaken: "CONTINUING_BUT_WRITES_WILL_FAIL",
        });
      }
      return { success: false, error: `HTTP ${statusCode}` };
    }
  } catch (error) {
    Logger.log(`✗ Error saving post: ${error.message}`);
    return { success: false, error: error.message };
  }
}

/**
 * Format timestamp for logging
 */
function formatTimestamp(date) {
  return Utilities.formatDate(
    date,
    Session.getScriptTimeZone(),
    "yyyy-MM-dd HH:mm:ss",
  );
}

/**
 * Setup function - run this once to configure script properties
 * You can also set these manually in the Script Editor:
 * File > Project Settings > Script Properties
 *
 * IMPORTANT: Use SUPABASE_SERVICE_ROLE_KEY (not anon key) to bypass RLS policies
 */
function setupConfig() {
  const props = PropertiesService.getScriptProperties();

  // Set these values (you'll need to replace with your actual values)
  // CRITICAL: Use SERVICE_ROLE_KEY, not anon key, to bypass RLS (Row Level Security)
  props.setProperty("SUPABASE_URL", "https://your-project.supabase.co");
  props.setProperty("SUPABASE_KEY", "your-supabase-SERVICE-ROLE-key"); // Must be service role key!
  props.setProperty(
    ERROR_DISCORD_URL_KEY,
    "https://discord.com/api/webhooks/xxxxx/xxxxx",
  );
  props.setProperty(
    LOG_DISCORD_URL_KEY,
    "https://discord.com/api/webhooks/xxxxx/xxxxx",
  );

  Logger.log(
    "Configuration set. Please update the values with your actual credentials.",
  );
  Logger.log(
    "⚠️ IMPORTANT: SUPABASE_KEY must be the SERVICE_ROLE_KEY (not anon key) to bypass RLS",
  );
  Logger.log(
    "You can also set these manually in File > Project Settings > Script Properties",
  );
}

/**
 * Web entry for manual testing.
 * Requires ?subreddits=saas,startups (max 10). Same combined RSS path as doPost.
 */
function doGet(e) {
  try {
    let list = [];
    if (e && e.parameter && e.parameter.subreddits) {
      list = String(e.parameter.subreddits)
        .split(",")
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean);
    }

    const summary = runSmartScout(list);
    return ContentService.createTextOutput(JSON.stringify(summary)).setMimeType(
      ContentService.MimeType.JSON,
    );
  } catch (error) {
    try {
      Logger.log(
        "doGet error in Worker 1: " +
          (error && error.message ? error.message : String(error)),
      );
    } catch (e) {
      // ignore
    }
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error:
          error && error.message ? error.message : "Unknown error in doGet.",
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
