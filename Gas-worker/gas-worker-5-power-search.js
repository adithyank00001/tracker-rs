/**
 * Worker 5: Power Search - Google Apps Script
 *
 * One-time, per-user search worker.
 * Triggered by a POST from the Next.js app with:
 *   { user_id: "...", token: "...", timeframe: "week"|"month"|"year" }
 *
 * For a single user:
 * - Reads keywords from project_settings.
 * - Reads alerts for that user where is_active = true and is_hidden = false.
 * - Builds an OR search query over the user's keywords.
 * - Fetches Reddit search RSS for all subreddits in one request (multireddit) with the chosen timeframe (week/month/year).
 * - Filters posts by keywords and inserts matching posts into leads with status = 'new'.
 */

// =============================================================================
// CONFIG AND CONSTANTS
// =============================================================================

var REDDIT_USER_AGENT = "Mozilla/5.0 (compatible; RSS Reader/1.0)";

/** Pause (ms) between subreddit fetches */
var THROTTLE_MS = 2000;

/**
 * Script property key for the shared secret used to validate triggers.
 * Set this in: File > Project Settings > Script Properties
 */
var SEARCH_WORKER_TOKEN_KEY = "SEARCH_WORKER_TOKEN";

/**
 * Read Supabase config and optional monitoring URLs from Script Properties.
 */
function getConfig() {
  var props = PropertiesService.getScriptProperties();

  var supabaseUrl = props.getProperty("SUPABASE_URL");
  var supabaseKey = props.getProperty("SUPABASE_KEY");
  var searchWorkerToken = props.getProperty(SEARCH_WORKER_TOKEN_KEY);

  if (!supabaseUrl || !supabaseKey) {
    Logger.log("Missing configuration properties for Worker 5:");
    Logger.log("  SUPABASE_URL: " + (supabaseUrl ? "✓" : "✗"));
    Logger.log("  SUPABASE_KEY: " + (supabaseKey ? "✓" : "✗"));
    return null;
  }

  return {
    supabaseUrl: supabaseUrl.trim(),
    supabaseKey: supabaseKey.trim(),
    searchWorkerToken: searchWorkerToken ? searchWorkerToken.trim() : "",
  };
}

// =============================================================================
// ENTRY POINT
// =============================================================================

/**
 * Web entry point for Worker 5.
 * Expects JSON body: { "user_id": "<uuid>", "token": "<shared secret>", "timeframe": "week"|"month"|"year" (optional) }.
 */
function doPost(e) {
  try {
    var config = getConfig();
    if (!config) {
      logWorker5ErrorToSheet("Configuration missing for Worker 5.", {});
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Configuration missing for Worker 5.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (!e || !e.postData || !e.postData.contents) {
      logWorker5ErrorToSheet("Missing request body.", {});
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing request body.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var bodyText = e.postData.contents;
    var payload;
    try {
      payload = JSON.parse(bodyText);
    } catch (parseError) {
      logWorker5ErrorToSheet("Invalid JSON payload.", {});
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Invalid JSON payload.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var userId = payload && payload.user_id ? String(payload.user_id) : "";
    var token = payload && payload.token ? String(payload.token) : "";

    if (!userId) {
      logWorker5ErrorToSheet("Missing user_id.", {});
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing user_id.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (!config.searchWorkerToken || token !== config.searchWorkerToken) {
      logWorker5ErrorToSheet("Unauthorized.", { userId: userId });
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Unauthorized.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var timeframeRaw =
      payload && payload.timeframe
        ? String(payload.timeframe).toLowerCase()
        : "month";
    var timeframe =
      timeframeRaw === "week" ||
      timeframeRaw === "month" ||
      timeframeRaw === "year"
        ? timeframeRaw
        : "month";

    runPowerSearchForUser(userId, config, timeframe);

    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        message: "Worker 5 started Power Search for user.",
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    try {
      Logger.log("doPost Worker 5 error: " + error.message);
      Logger.log(error.stack);
      logWorker5ErrorToSheet(
        "Unexpected error in Worker 5: " + error.message,
        {},
      );
    } catch (e2) {
      // ignore
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: "Unexpected error in Worker 5.",
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

// =============================================================================
// CORE POWER SEARCH LOGIC
// =============================================================================

function runPowerSearchForUser(userId, config, timeframe) {
  if (timeframe === undefined || timeframe === null) timeframe = "month";
  var startTime = new Date();
  Logger.log(
    "[Worker 5] Power Search started for user " +
      userId +
      " (timeframe: " +
      timeframe +
      ") at " +
      startTime.toISOString(),
  );

  var stats = {
    userId: userId,
    keywordCount: 0,
    alertCount: 0,
    subredditsProcessed: 0,
    postsSaved: 0,
  };

  try {
    var keywords = fetchUserKeywords(config, userId);
    if (!keywords || keywords.length === 0) {
      Logger.log(
        "[Worker 5] No keywords found for user " +
          userId +
          " – nothing to search.",
      );
      return;
    }
    stats.keywordCount = keywords.length;
    Logger.log(
      "[Worker 5] Keywords: count=" + keywords.length +
        ", sample=" + keywords.slice(0, 3).join(", "),
    );

    var alerts = fetchUserAlerts(config, userId);
    if (!alerts || alerts.length === 0) {
      Logger.log(
        "[Worker 5] No active, visible alerts for user " +
          userId +
          " – nothing to search.",
      );
      return;
    }
    stats.alertCount = alerts.length;
    var subredditList = alerts.map(function (a) { return a.subreddit; }).join(", ");
    Logger.log(
      "[Worker 5] Alerts: count=" + alerts.length +
        ", subreddits=[" + subredditList + "]",
    );

    var orQuery = buildOrQuery(keywords);
    if (!orQuery) {
      Logger.log(
        "[Worker 5] Keywords collapsed to empty OR query for user " +
          userId +
          " – aborting.",
      );
      return;
    }
    Logger.log(
      "[Worker 5] OR query: length=" + orQuery.length +
        ", sample=" + orQuery.substring(0, 80) + (orQuery.length > 80 ? "..." : ""),
    );

    var multireddit = alerts
      .map(function (a) {
        return a.subreddit;
      })
      .join("+");
    Logger.log(
      "[Worker 5] All-in-one fetch: r/" +
        multireddit +
        " (timeframe: " +
        timeframe +
        ")",
    );

    var posts = [];
    try {
      Logger.log("[Worker 5] Fetching Reddit search.rss for r/" + multireddit + "...");
      posts = fetchRedditSearchPostsAllInOne(multireddit, orQuery, timeframe);
      Logger.log("[Worker 5] Reddit returned " + (posts ? posts.length : 0) + " posts");
    } catch (fetchErr) {
      try {
        Logger.log("[Worker 5] All-in-one fetch failed: " + fetchErr.message);
        logWorker5ErrorToSheet("All-in-one fetch failed: " + fetchErr.message, {
          userId: userId,
        });
      } catch (e3) {}
      return;
    }

    if (!posts || posts.length === 0) {
      Logger.log("[Worker 5] No posts returned from Reddit.");
      return;
    }

    var alertBySubreddit = {};
    for (var a = 0; a < alerts.length; a++) {
      var al = alerts[a];
      var subKey = (al.subreddit || "").toLowerCase().replace(/^r\//, "");
      if (subKey)
        alertBySubreddit[subKey] = {
          alertId: al.alertId,
          subreddit: al.subreddit,
        };
    }

    var totalPostsSaved = 0;
    var skippedNoSub = 0;
    var skippedDuplicate = 0;
    for (var j = 0; j < posts.length; j++) {
      var post = posts[j];
      var subKey = (post.subreddit || "").toLowerCase().replace(/^r\//, "");
      var alertInfo = alertBySubreddit[subKey];
      if (!alertInfo) {
        skippedNoSub++;
        continue;
      }

      var matched = getMatchedKeywords(post, keywords);
      if (!matched || matched.length === 0) {
        matched = ["Reddit Search Match"];
      }

      var result = savePostToSupabase(
        config,
        post,
        alertInfo.alertId,
        alertInfo.subreddit,
        null,
        matched,
        true,
        userId,
      );

      if (result && result.success) {
        totalPostsSaved++;
        stats.postsSaved++;
      } else if (result && result.error === null) {
        skippedDuplicate++;
      }
    }
    var postsBySub = {};
    for (var p = 0; p < posts.length; p++) {
      var s = (posts[p].subreddit || "(unknown)").toLowerCase();
      postsBySub[s] = (postsBySub[s] || 0) + 1;
    }
    var subBreakdown = Object.keys(postsBySub).map(function (s) {
      return s + ":" + postsBySub[s];
    }).join(", ");
    Logger.log(
      "[Worker 5] From " + posts.length + " posts: saved=" + totalPostsSaved +
        ", skipped no sub=" + skippedNoSub +
        ", duplicate=" + skippedDuplicate,
    );
    Logger.log("[Worker 5] Posts by subreddit: " + subBreakdown);

    stats.subredditsProcessed = alerts.length;
  } catch (error) {
    try {
      Logger.log(
        "[Worker 5] runPowerSearchForUser error for user " +
          userId +
          ": " +
          error.message,
      );
      Logger.log(error.stack);
      logWorker5ErrorToSheet(error.message, { userId: userId });
    } catch (e5) {
      // ignore
    }
  } finally {
    var endTime = new Date();
    var durationSeconds = (endTime.getTime() - startTime.getTime()) / 1000;
    Logger.log(
      "[Worker 5] Power Search completed for user " +
        userId +
        " in " +
        durationSeconds.toFixed(2) +
        "s.",
    );

    try {
      logWorker5SummaryToSheet(startTime, endTime, stats);
    } catch (e6) {
      try {
        Logger.log("[Worker 5] logWorker5SummaryToSheet error: " + e6.message);
      } catch (e7) {
        // ignore
      }
    }
  }
}

// =============================================================================
// SUPABASE HELPERS
// =============================================================================

function fetchUserKeywords(config, userId) {
  try {
    var url =
      config.supabaseUrl +
      "/rest/v1/project_settings?user_id=eq." +
      encodeURIComponent(userId) +
      "&select=keywords&limit=1";

    var response = UrlFetchApp.fetch(url, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: "Bearer " + config.supabaseKey,
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(
        "[Worker 5] fetchUserKeywords HTTP " +
          response.getResponseCode() +
          " for user " +
          userId,
      );
      return [];
    }

    var data = JSON.parse(response.getContentText());
    if (!Array.isArray(data) || data.length === 0) {
      return [];
    }

    var row = data[0];
    var rawKeywords = row && row.keywords ? row.keywords : [];
    if (!Array.isArray(rawKeywords)) {
      return [];
    }

    var cleaned = [];
    for (var i = 0; i < rawKeywords.length; i++) {
      var k = rawKeywords[i];
      if (k == null) continue;
      var v = String(k).trim();
      if (v.length >= 2) {
        cleaned.push(v);
      }
    }

    return cleaned;
  } catch (error) {
    try {
      Logger.log(
        "[Worker 5] fetchUserKeywords error for user " +
          userId +
          ": " +
          error.message,
      );
      logWorker5ErrorToSheet("fetchUserKeywords: " + error.message, {
        userId: userId,
      });
    } catch (e) {
      // ignore
    }
    return [];
  }
}

function fetchUserAlerts(config, userId) {
  try {
    var baseUrl =
      config.supabaseUrl +
      "/rest/v1/alerts?user_id=eq." +
      encodeURIComponent(userId) +
      "&is_active=eq.true" +
      "&select=id,subreddit";

    var url = baseUrl + "&or=(is_hidden.eq.false,is_hidden.is.null)";

    var response = UrlFetchApp.fetch(url, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: "Bearer " + config.supabaseKey,
        "Content-Type": "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(
        "[Worker 5] fetchUserAlerts HTTP " +
          response.getResponseCode() +
          " for user " +
          userId,
      );
      return [];
    }

    var data = JSON.parse(response.getContentText());
    if (!Array.isArray(data) || data.length === 0) {
      return [];
    }

    var alerts = [];
    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      if (!row || !row.id || !row.subreddit) continue;
      alerts.push({
        alertId: String(row.id),
        subreddit: String(row.subreddit).replace(/^r\//, "").toLowerCase(),
      });
    }

    return alerts;
  } catch (error) {
    try {
      Logger.log(
        "[Worker 5] fetchUserAlerts error for user " +
          userId +
          ": " +
          error.message,
      );
      logWorker5ErrorToSheet("fetchUserAlerts: " + error.message, {
        userId: userId,
      });
    } catch (e) {
      // ignore
    }
    return [];
  }
}

// =============================================================================
// REDDIT FETCH HELPERS
// =============================================================================

/**
 * Build Reddit search query as phrase OR phrase OR ...
 * Reddit treats spaces as AND, so we wrap each keyword in double quotes so it's
 * treated as one phrase (match any phrase = true OR behavior).
 */
function buildOrQuery(keywords) {
  if (!keywords || keywords.length === 0) return "";
  var dedup = {};
  for (var i = 0; i < keywords.length; i++) {
    var k = keywords[i];
    if (k == null) continue;
    var v = String(k).trim().toLowerCase();
    if (!v) continue;
    dedup[v] = true;
  }
  var list = Object.keys(dedup);
  if (list.length === 0) return "";
  var quoted = list.map(function (phrase) {
    var escaped = phrase.replace(/"/g, '\\"');
    return '"' + escaped + '"';
  });
  return quoted.join(" OR ");
}

/**
 * Multireddit search with timeframe (week/month/year).
 * Returns posts with subreddit derived from each entry's link (e.g. /r/saas/comments/... -> saas).
 */
function fetchRedditSearchPostsAllInOne(multireddit, orQuery, timeframe) {
  if (!orQuery || !multireddit) return [];
  if (
    !timeframe ||
    (timeframe !== "week" && timeframe !== "month" && timeframe !== "year")
  ) {
    timeframe = "month";
  }

  var encodedQuery = encodeURIComponent(orQuery);
  var url =
    "https://www.reddit.com/r/" +
    multireddit +
    "/search.rss?q=" +
    encodedQuery +
    "&restrict_sr=1&t=" +
    timeframe +
    "&limit=100";

  var response = UrlFetchApp.fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": REDDIT_USER_AGENT,
      Accept: "application/rss+xml,application/xml,text/xml,*/*",
      "Accept-Language": "en-US,en;q=0.9",
    },
    muteHttpExceptions: true,
  });

  var statusCode = response.getResponseCode();
  var responseText = response.getContentText();

  Logger.log(
    "[Worker 5] Reddit API: HTTP " + statusCode +
      ", response size=" + (responseText ? responseText.length : 0) + " chars",
  );

  if (statusCode !== 200) {
    throw new Error("Search RSS HTTP " + statusCode);
  }

  if (!responseText || responseText.indexOf("<feed") === -1) {
    throw new Error("Search RSS did not return a valid Atom feed.");
  }

  var document = XmlService.parse(responseText);
  var root = document.getRootElement();
  var atomNamespace = XmlService.getNamespace("http://www.w3.org/2005/Atom");
  var entries = root.getChildren("entry", atomNamespace);

  Logger.log("[Worker 5] Reddit feed parsed: " + (entries ? entries.length : 0) + " entries");

  if (!entries || entries.length === 0) {
    return [];
  }

  var seenIds = {};
  var posts = [];

  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];

    var titleElement = entry.getChild("title", atomNamespace);
    var title = titleElement ? titleElement.getText() : "";

    var contentElement = entry.getChild("content", atomNamespace);
    var selftext = "";
    if (contentElement) {
      var contentText = contentElement.getText();
      selftext = contentText.replace(/<[^>]*>/g, "").trim();
    }

    var linkElement = entry.getChild("link", atomNamespace);
    var urlValue = "";
    if (linkElement && linkElement.getAttribute("href")) {
      urlValue = linkElement.getAttribute("href").getValue();
    }

    var authorElement = entry.getChild("author", atomNamespace);
    var author = "[deleted]";
    if (authorElement) {
      var nameElement = authorElement.getChild("name", atomNamespace);
      if (nameElement) {
        author = nameElement.getText();
      }
    }

    var idElement = entry.getChild("id", atomNamespace);
    var id = idElement ? idElement.getText() : "";

    var updatedElement = entry.getChild("updated", atomNamespace);
    var created_utc = Math.floor(new Date().getTime() / 1000);
    if (updatedElement) {
      var updatedText = updatedElement.getText();
      try {
        var date = new Date(updatedText);
        created_utc = Math.floor(date.getTime() / 1000);
      } catch (e) {
        // ignore
      }
    }

    var subreddit = "";
    if (urlValue) {
      var match = urlValue.match(/\/r\/([^\/]+)(?:\/|$)/);
      if (match && match[1]) subreddit = match[1];
    }

    if (!id || !title || !author || !created_utc) {
      continue;
    }

    if (seenIds[id]) {
      continue;
    }
    seenIds[id] = true;

    posts.push({
      id: id,
      title: title,
      body: selftext,
      url: urlValue,
      author: author,
      subreddit: subreddit,
      created_utc: created_utc,
    });
  }

  return posts;
}

// =============================================================================
// MATCHING AND SAVE HELPERS (adapted from Worker 1)
// =============================================================================

function extractRedditPostId(redditId) {
  if (!redditId) return "";

  var match = redditId.match(/\/comments\/([^\/]+)\//);
  if (match && match[1]) {
    return match[1];
  }

  if (/^[a-z0-9]+$/i.test(redditId)) {
    return redditId;
  }

  var parts = redditId.split("/");
  for (var i = 0; i < parts.length; i++) {
    if (parts[i] === "comments" && parts[i + 1]) {
      return parts[i + 1];
    }
  }

  var last = redditId.split("/").pop();
  return last || "";
}

function normalizeForKeywordMatch(s) {
  return (s || "").toLowerCase().replace(/\s+/g, "");
}

function getMatchedKeywords(post, keywords) {
  if (!keywords || keywords.length === 0) return [];

  var title = (post.title || "").toLowerCase();
  var body = (post.body || "").toLowerCase();
  var titleNorm = normalizeForKeywordMatch(post.title || "");
  var bodyNorm = normalizeForKeywordMatch(post.body || "");
  var matched = [];

  for (var i = 0; i < keywords.length; i++) {
    var k = keywords[i];
    if (k == null) continue;
    var lower = String(k).trim().toLowerCase();
    if (!lower) continue;
    var keywordNorm = normalizeForKeywordMatch(lower);

    if (
      title.indexOf(lower) >= 0 ||
      body.indexOf(lower) >= 0 ||
      titleNorm.indexOf(keywordNorm) >= 0 ||
      bodyNorm.indexOf(keywordNorm) >= 0
    ) {
      matched.push(String(k).trim());
    }
  }

  return matched;
}

function savePostToSupabase(
  config,
  post,
  alertId,
  subreddit,
  remainingLimit,
  matchedKeywords,
  isPowerSearch,
  userIdForLog,
) {
  if (remainingLimit !== null && remainingLimit <= 0) {
    return { success: false, error: "Limit reached" };
  }

  if (isPowerSearch === undefined) isPowerSearch = false;

  try {
    var redditPostId = extractRedditPostId(post.id);
    if (!redditPostId) {
      Logger.log(
        "[Worker 5] Warning: Could not extract post ID from: " + post.id,
      );
      return { success: false, error: "Invalid post ID" };
    }

    var matchedList =
      matchedKeywords && matchedKeywords.length ? matchedKeywords : [];

    var leadData = {
      reddit_post_id: redditPostId,
      alert_id: alertId,
      title: post.title || "",
      body: post.body || "",
      url: post.url || "",
      author: post.author || "[deleted]",
      subreddit: subreddit,
      created_utc: post.created_utc || Math.floor(new Date().getTime() / 1000),
      processing_status: "new",
      status: "new",
      is_power_search: !!isPowerSearch,
    };

    if (matchedList.length > 0) {
      leadData.matched_keywords = matchedList;
    }

    var url = config.supabaseUrl + "/rest/v1/leads";

    var response = UrlFetchApp.fetch(url, {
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

    var statusCode = response.getResponseCode();
    var responseText = response.getContentText();

    if (statusCode === 200 || statusCode === 201) {
      return { success: true, error: null };
    }

    if (statusCode === 409 || statusCode === 23505) {
      return { success: false, error: null };
    }

    var errMsg = "Failed to save post " + redditPostId + ": HTTP " + statusCode;
    Logger.log("[Worker 5] " + errMsg);
    Logger.log(responseText.substring(0, 200));
    if (userIdForLog) {
      logWorker5ErrorToSheet(errMsg, { userId: userIdForLog });
    }
    return { success: false, error: "HTTP " + statusCode };
  } catch (error) {
    try {
      Logger.log("[Worker 5] Error saving post: " + error.message);
      if (userIdForLog) {
        logWorker5ErrorToSheet("Error saving post: " + error.message, {
          userId: userIdForLog,
        });
      }
    } catch (e) {
      // ignore
    }
    return { success: false, error: error.message };
  }
}

// =============================================================================
// SHEET LOGGING (CONTAINER-BOUND)
// =============================================================================

var WORKER5_LOG_HEADERS = [
  "Timestamp",
  "UserId",
  "KeywordCount",
  "AlertCount",
  "SubredditsProcessed",
  "PostsSaved",
  "DurationSeconds",
  "Error",
];

/**
 * Get or create the Worker5Logs sheet and ensure it has the Error column.
 * Returns the sheet or null.
 */
function getWorker5LogSheet() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return null;
    var sheetName = "Worker5Logs";
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet
        .getRange(1, 1, 1, WORKER5_LOG_HEADERS.length)
        .setValues([WORKER5_LOG_HEADERS]);
      sheet.getRange(1, 1, 1, WORKER5_LOG_HEADERS.length).setFontWeight("bold");
    } else {
      var lastCol = sheet.getLastColumn();
      if (lastCol < WORKER5_LOG_HEADERS.length) {
        var headerRow = sheet.getRange(1, 1, 1, WORKER5_LOG_HEADERS.length);
        headerRow.setValues([WORKER5_LOG_HEADERS]);
        headerRow.setFontWeight("bold");
      }
    }
    return sheet;
  } catch (e) {
    try {
      Logger.log("[Worker 5] getWorker5LogSheet error: " + e.message);
    } catch (e2) {}
    return null;
  }
}

/**
 * Append an error row to Worker5Logs (Error column = errorMessage).
 * context may have: userId, timestamp. Used when something goes wrong so errors appear in the sheet.
 */
function logWorker5ErrorToSheet(errorMessage, context) {
  if (!errorMessage) return;
  try {
    var sheet = getWorker5LogSheet();
    if (!sheet) return;
    var ctx = context || {};
    var ts = ctx.timestamp || new Date();
    var userId = ctx.userId != null ? String(ctx.userId) : "";
    var msg = String(errorMessage).substring(0, 500);
    sheet.appendRow([
      ts instanceof Date ? ts.toISOString() : String(ts),
      userId,
      "",
      "",
      "",
      "",
      "",
      msg,
    ]);
  } catch (e) {
    try {
      Logger.log("[Worker 5] logWorker5ErrorToSheet error: " + e.message);
    } catch (e2) {}
  }
}

/**
 * Append a summary row to a sheet in the container-bound spreadsheet.
 * Sheet name: "Worker5Logs". Includes empty Error column when no error.
 */
function logWorker5SummaryToSheet(startTime, endTime, stats) {
  try {
    var sheet = getWorker5LogSheet();
    if (!sheet) return;

    var durationSeconds = (endTime.getTime() - startTime.getTime()) / 1000;
    var now = new Date();

    sheet.appendRow([
      now.toISOString(),
      stats && stats.userId ? stats.userId : "",
      stats && stats.keywordCount ? stats.keywordCount : 0,
      stats && stats.alertCount ? stats.alertCount : 0,
      stats && stats.subredditsProcessed ? stats.subredditsProcessed : 0,
      stats && stats.postsSaved ? stats.postsSaved : 0,
      durationSeconds,
      "",
    ]);
  } catch (e) {
    try {
      Logger.log(
        "[Worker 5] logWorker5SummaryToSheet internal error: " + e.message,
      );
    } catch (e2) {
      // ignore
    }
  }
}
