/**
 * Master Worker Dispatcher - Google Apps Script
 *
 * Role:
 * - Fetch the full list of active scraping tasks from Supabase (active_scraping_tasks view).
 * - Build the unique subreddit list.
 * - Chunk that list based on the number of configured Worker Web App URLs.
 * - Dispatch chunks concurrently to Workers via UrlFetchApp.fetchAll() as POST JSON payloads.
 *   Payload shape: { subreddits, rssLimit, runId, token }
 *
 * IMPORTANT:
 * - This script does NOT do any scraping itself.
 * - All scraping, keyword matching, and Supabase writes are handled by Worker scripts.
 */

// ============================================================================
// CONFIGURATION
// ============================================================================

/**
 * Script Properties keys:
 * - SUPABASE_URL: Supabase project URL
 * - SUPABASE_KEY: Supabase service role key
 * - MASTER_WORKER_TOKEN: shared secret between Master and Worker web apps
 */
var MASTER_SUPABASE_URL_KEY = "SUPABASE_URL";
var MASTER_SUPABASE_KEY_KEY = "SUPABASE_KEY";
var MASTER_WORKER_TOKEN_KEY = "MASTER_WORKER_TOKEN";

/**
 * Configure Worker Web App URLs here in the *deployed* GAS project only.
 * Keep this empty in the GitHub repository — do not commit production URLs.
 *
 * Example (local/deployed only):
 * var WORKER_URLS = [
 *   "https://script.google.com/macros/s/WORKER_1/exec",
 *   "https://script.google.com/macros/s/WORKER_2/exec",
 * ];
 */
var WORKER_URLS = [];

/**
 * Optional: cap how many workers are used per run.
 * If 0 or falsy, all configured WORKER_URLS are eligible.
 */
var MAX_WORKERS_PER_RUN = 0;

/**
 * Max unique subreddits assigned to one Worker 1 URL (one combined RSS request).
 * This is NOT a post-saving limit.
 */
var MAX_SUBREDDITS_PER_WORKER = 10;

/**
 * How many posts each Worker 1 should request from Reddit RSS
 * (combined feed limit across its assigned subreddits).
 * Change this here — Worker 1 reads it from the Master payload.
 * Reddit RSS usually caps around 100, so values above 100 may not return more.
 */
var DEFAULT_RSS_LIMIT = 100;

/**
 * User-Agent used for outgoing HTTP requests (to Supabase and Workers)
 * to keep things consistent and friendly.
 */
var MASTER_USER_AGENT = "Mozilla/5.0 (compatible; GAS Master Worker/1.0)";

// ============================================================================
// MASTER CONFIG & HELPERS
// ============================================================================

/**
 * Read configuration for the Master dispatcher from Script Properties.
 * Returns null if required properties are missing.
 */
function getMasterConfig() {
  var props = PropertiesService.getScriptProperties();

  var supabaseUrl = props.getProperty(MASTER_SUPABASE_URL_KEY);
  var supabaseKey = props.getProperty(MASTER_SUPABASE_KEY_KEY);
  var masterWorkerToken = props.getProperty(MASTER_WORKER_TOKEN_KEY);

  if (!supabaseUrl || !supabaseKey) {
    Logger.log("[Master] Missing configuration properties:");
    Logger.log(
      "  SUPABASE_URL: " + (supabaseUrl && supabaseUrl.trim() ? "✓" : "✗"),
    );
    Logger.log(
      "  SUPABASE_KEY: " + (supabaseKey && supabaseKey.trim() ? "✓" : "✗"),
    );
    Logger.log(
      "Please set these in: File > Project Settings > Script Properties for the Master script project.",
    );
    return null;
  }

  var config = {
    supabaseUrl: supabaseUrl.trim(),
    supabaseKey: supabaseKey.trim(),
    masterWorkerToken: masterWorkerToken ? masterWorkerToken.trim() : "",
  };

  try {
    config.runId = Utilities.getUuid();
  } catch (e) {
    config.runId = String(new Date().getTime());
  }

  return config;
}

/**
 * Fetch all active scraping tasks from the active_scraping_tasks VIEW.
 *
 * Returns a structured result:
 * - failure: { success:false, error, httpStatus, tasks:[] }
 * - genuine empty: { success:true, noTasks:true, httpStatus:200, tasks:[] }
 * - tasks found: { success:true, httpStatus:200, tasks:[...] }
 */
function fetchActiveScrapingTasks(config) {
  var url =
    config.supabaseUrl +
    "/rest/v1/active_scraping_tasks?select=alert_id,user_id,subreddit,keywords,plan_type";

  var options = {
    method: "get",
    headers: {
      apikey: config.supabaseKey,
      Authorization: "Bearer " + config.supabaseKey,
      "Content-Type": "application/json",
      "User-Agent": MASTER_USER_AGENT,
    },
    muteHttpExceptions: true,
  };

  var response;
  try {
    response = UrlFetchApp.fetch(url, options);
  } catch (error) {
    Logger.log(
      "[Master] ERROR fetching active_scraping_tasks: " +
        (error && error.message ? error.message : String(error)),
    );
    return {
      success: false,
      error:
        "Supabase request failed: " +
        (error && error.message ? error.message : String(error)),
      httpStatus: 0,
      tasks: [],
    };
  }

  var statusCode = response.getResponseCode();
  var bodyText = response.getContentText();

  if (statusCode !== 200) {
    Logger.log(
      "[Master] ERROR: Supabase VIEW returned HTTP " +
        statusCode +
        " when fetching active_scraping_tasks.",
    );
    Logger.log("[Master] Response snippet: " + bodyText.substring(0, 300));
    return {
      success: false,
      error: "Supabase VIEW returned HTTP " + statusCode,
      httpStatus: statusCode,
      tasks: [],
    };
  }

  try {
    var tasks = JSON.parse(bodyText);
    if (!Array.isArray(tasks)) {
      Logger.log(
        "[Master] Unexpected response format for active_scraping_tasks (expected array).",
      );
      return {
        success: false,
        error: "Supabase VIEW returned invalid JSON shape",
        httpStatus: statusCode,
        tasks: [],
      };
    }
    if (tasks.length === 0) {
      return {
        success: true,
        noTasks: true,
        httpStatus: 200,
        tasks: [],
      };
    }
    return {
      success: true,
      httpStatus: 200,
      tasks: tasks,
    };
  } catch (parseError) {
    Logger.log(
      "[Master] ERROR parsing active_scraping_tasks JSON: " +
        (parseError && parseError.message
          ? parseError.message
          : String(parseError)),
    );
    return {
      success: false,
      error: "Supabase VIEW returned invalid JSON",
      httpStatus: statusCode,
      tasks: [],
    };
  }
}

/**
 * Build a sorted list of unique, normalized subreddit names from tasks.
 * Normalization: strip leading 'r/' and lowercase.
 */
function buildUniqueSubredditList(tasks) {
  var seen = {};
  var list = [];

  for (var i = 0; i < tasks.length; i++) {
    var t = tasks[i];
    if (!t || !t.subreddit) continue;
    var sr = String(t.subreddit).replace(/^r\//i, "").toLowerCase().trim();
    if (!sr) continue;
    // Same safe charset as Worker 1
    if (!/^[a-z0-9_]{1,50}$/i.test(sr)) continue;
    if (!seen[sr]) {
      seen[sr] = true;
      list.push(sr);
    }
  }

  list.sort();
  return list;
}

/**
 * Split an array into `chunkCount` chunks that are as balanced as possible.
 * Example: chunkArray([1,2,3,4,5], 2) -> [[1,2,3],[4,5]]
 */
function chunkArray(items, chunkCount) {
  if (!Array.isArray(items) || items.length === 0 || chunkCount <= 0) {
    return [];
  }

  var chunks = [];
  var total = items.length;
  var baseSize = Math.floor(total / chunkCount);
  var remainder = total % chunkCount;
  var index = 0;

  for (var i = 0; i < chunkCount; i++) {
    var size = baseSize + (i < remainder ? 1 : 0);
    if (size <= 0) {
      chunks.push([]);
      continue;
    }
    var slice = items.slice(index, index + size);
    chunks.push(slice);
    index += size;
  }

  return chunks;
}

/**
 * Build request objects for UrlFetchApp.fetchAll from subreddit chunks.
 * Each non-empty chunk is sent to a corresponding Worker URL.
 */
function buildWorkerRequests(config, subredditChunks) {
  var requests = [];

  for (var i = 0; i < subredditChunks.length; i++) {
    var chunk = subredditChunks[i];
    var workerUrl = WORKER_URLS[i];

    if (!workerUrl) {
      continue;
    }
    if (!Array.isArray(chunk) || chunk.length === 0) {
      continue;
    }

    var payload = {
      subreddits: chunk,
      rssLimit: DEFAULT_RSS_LIMIT,
      runId: config.runId,
      token: config.masterWorkerToken || "",
    };

    requests.push({
      url: workerUrl,
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
      headers: {
        "User-Agent": MASTER_USER_AGENT,
        // Optionally also pass token as header for extra safety
        "X-Master-Worker-Token": config.masterWorkerToken || "",
      },
    });
  }

  return requests;
}

/**
 * Dispatch all Worker requests concurrently using UrlFetchApp.fetchAll().
 * Returns the array of responses (one per request).
 */
function dispatchToWorkers(requests) {
  if (!requests || requests.length === 0) {
    Logger.log("[Master] No worker requests to dispatch.");
    return [];
  }

  Logger.log(
    "[Master] Dispatching to " + requests.length + " worker(s) via fetchAll().",
  );
  try {
    var responses = UrlFetchApp.fetchAll(requests);
    return responses;
  } catch (error) {
    Logger.log(
      "[Master] ERROR during UrlFetchApp.fetchAll: " +
        (error && error.message ? error.message : String(error)),
    );
    return [];
  }
}

/**
 * Classify Worker responses for success counting and logging.
 * A worker succeeds only when HTTP 200 and JSON body has success !== false.
 */
function summarizeWorkerResponses(responses, expectedCount) {
  var workersDispatched =
    typeof expectedCount === "number" && expectedCount > 0
      ? expectedCount
      : responses && responses.length
        ? responses.length
        : 0;
  var workersSucceeded = 0;
  var workersFailed = 0;
  var details = [];

  for (var j = 0; j < workersDispatched; j++) {
    var resp = responses && responses[j] ? responses[j] : null;
    var code = 0;
    var snippet = "";
    var parsed = null;
    var ok = false;
    var failReason = "";

    if (!resp) {
      failReason = "missing response";
      workersFailed++;
    } else {
      try {
        code = resp.getResponseCode();
        snippet = resp.getContentText() || "";
        if (code !== 200) {
          failReason = "HTTP " + code;
          workersFailed++;
        } else {
          try {
            parsed = JSON.parse(snippet);
            if (parsed && parsed.success === false) {
              failReason = parsed.error || "worker reported success:false";
              workersFailed++;
            } else if (parsed && parsed.success === true) {
              ok = true;
              workersSucceeded++;
            } else {
              // Missing success field or unexpected shape
              failReason = "invalid worker JSON (missing success:true)";
              workersFailed++;
            }
          } catch (parseErr) {
            failReason = "invalid JSON body";
            workersFailed++;
          }
        }
      } catch (e) {
        failReason = String(e && e.message ? e.message : e);
        workersFailed++;
      }
    }

    var parsedNote = "";
    if (parsed) {
      parsedNote =
        " success=" +
        parsed.success +
        " httpStatus=" +
        (parsed.httpStatus || "") +
        " leadsInserted=" +
        (parsed.leadsInserted != null ? parsed.leadsInserted : "") +
        " leadInsertErrors=" +
        (parsed.leadInsertErrors != null ? parsed.leadInsertErrors : "") +
        " error=" +
        (parsed.error || "");
    }

    Logger.log(
      "  Worker response " +
        (j + 1) +
        ": HTTP " +
        (code || "ERR") +
        (ok ? " OK" : " FAIL") +
        (failReason ? " (" + failReason + ")" : "") +
        parsedNote +
        " | " +
        String(snippet).substring(0, 240),
    );

    details.push({
      index: j + 1,
      ok: ok,
      httpStatus: code,
      reason: failReason,
      workerSuccess: parsed ? parsed.success : null,
    });
  }

  // If fetchAll returned fewer responses than requests, count the gap as failed
  if (responses && responses.length < workersDispatched) {
    // already counted missing slots in the loop above when resp is null
  } else if ((!responses || responses.length === 0) && workersDispatched > 0) {
    // loop already marked all as missing
  }

  return {
    workersDispatched: workersDispatched,
    workersSucceeded: workersSucceeded,
    workersFailed: workersFailed,
    details: details,
  };
}

/**
 * Log a summary of the Master's run, including capacity, overflow, and worker JSON.
 */
function logMasterRunSummary(
  tasks,
  uniqueSubreddits,
  assignedSubreddits,
  unassignedSubreddits,
  subredditChunks,
  responses,
  capacityInfo,
  workerStats,
) {
  var totalTasks = Array.isArray(tasks) ? tasks.length : 0;
  var totalSubs = Array.isArray(uniqueSubreddits) ? uniqueSubreddits.length : 0;
  var assignedCount = Array.isArray(assignedSubreddits)
    ? assignedSubreddits.length
    : 0;
  var unassignedCount = Array.isArray(unassignedSubreddits)
    ? unassignedSubreddits.length
    : 0;
  var workerCount = Array.isArray(subredditChunks) ? subredditChunks.length : 0;

  Logger.log("=== Master Dispatcher Summary ===");
  Logger.log("Total tasks from VIEW      : " + totalTasks);
  Logger.log("Total unique subreddits    : " + totalSubs);
  Logger.log("Max subreddits per worker  : " + MAX_SUBREDDITS_PER_WORKER);
  Logger.log("RSS post limit per worker  : " + DEFAULT_RSS_LIMIT);
  Logger.log(
    "Worker URLs configured     : " +
      (capacityInfo && capacityInfo.workerCount
        ? capacityInfo.workerCount
        : WORKER_URLS.length),
  );
  Logger.log(
    "Total capacity             : " +
      (capacityInfo && capacityInfo.totalCapacity
        ? capacityInfo.totalCapacity
        : 0),
  );
  Logger.log("Assigned subreddits        : " + assignedCount);
  Logger.log("Unassigned (overflow)      : " + unassignedCount);
  if (unassignedCount > 0) {
    Logger.log(
      "Unassigned names           : " + unassignedSubreddits.join(", "),
    );
    Logger.log(
      "WARNING: Subreddit capacity exceeded — overflow was NOT silently dropped; add workers or reduce active subreddits.",
    );
  }
  Logger.log("Workers used this run      : " + workerCount);
  if (workerStats) {
    Logger.log(
      "Workers dispatched/ok/fail : " +
        workerStats.workersDispatched +
        "/" +
        workerStats.workersSucceeded +
        "/" +
        workerStats.workersFailed,
    );
  }

  if (workerCount > 0) {
    for (var i = 0; i < subredditChunks.length; i++) {
      var chunk = subredditChunks[i] || [];
      var workerUrl = WORKER_URLS[i] || "(none)";
      Logger.log(
        "  Worker " +
          (i + 1) +
          " (" +
          workerUrl +
          "): " +
          chunk.length +
          " subreddit(s)" +
          (chunk.length ? " → " + chunk.join(",") : ""),
      );
    }
  }

  // Per-response detail is logged inside summarizeWorkerResponses

  Logger.log("=== End of Master Dispatcher Summary ===");
}

// ============================================================================
// MASTER ENTRYPOINT
// ============================================================================

/**
 * Main dispatcher function to be wired to a time-based trigger.
 * Returns a summary object (useful for logging / doGet).
 */
function runMasterDispatcher() {
  var startTime = new Date();
  Logger.log(
    "[Master] Dispatcher started at " +
      Utilities.formatDate(
        startTime,
        Session.getScriptTimeZone(),
        "yyyy-MM-dd HH:mm:ss",
      ),
  );

  var config = getMasterConfig();
  if (!config) {
    Logger.log("[Master] Aborting run due to missing configuration.");
    return {
      success: false,
      error: "Missing Master configuration",
    };
  }

  if (!Array.isArray(WORKER_URLS) || WORKER_URLS.length === 0) {
    Logger.log(
      "[Master] No WORKER_URLS configured. Please add at least one Worker Web App URL in the deployed GAS project (not in GitHub).",
    );
    return {
      success: false,
      error: "No WORKER_URLS configured",
    };
  }

  var tasksResult = fetchActiveScrapingTasks(config);
  if (!tasksResult || tasksResult.success === false) {
    Logger.log(
      "[Master] Failed to load active scraping tasks: " +
        (tasksResult && tasksResult.error
          ? tasksResult.error
          : "unknown error"),
    );
    return {
      success: false,
      error:
        (tasksResult && tasksResult.error) ||
        "Supabase active_scraping_tasks fetch failed",
      httpStatus: (tasksResult && tasksResult.httpStatus) || 0,
      totalUniqueSubreddits: 0,
      assignedSubreddits: 0,
      unassignedSubreddits: 0,
    };
  }

  var tasks = tasksResult.tasks || [];
  if (tasksResult.noTasks || tasks.length === 0) {
    Logger.log(
      "[Master] No active scraping tasks from VIEW. Nothing to dispatch.",
    );
    return {
      success: true,
      noTasks: true,
      httpStatus: tasksResult.httpStatus || 200,
      totalUniqueSubreddits: 0,
      assignedSubreddits: 0,
      unassignedSubreddits: 0,
      message: "No active scraping tasks",
    };
  }

  var uniqueSubreddits = buildUniqueSubredditList(tasks);
  if (!uniqueSubreddits || uniqueSubreddits.length === 0) {
    Logger.log(
      "[Master] No unique subreddits derived from tasks. Nothing to dispatch.",
    );
    return {
      success: true,
      totalUniqueSubreddits: 0,
      assignedSubreddits: 0,
      unassignedSubreddits: 0,
      message: "No unique subreddits",
    };
  }

  var maxWorkers = WORKER_URLS.length;
  if (MAX_WORKERS_PER_RUN && MAX_WORKERS_PER_RUN > 0) {
    maxWorkers = Math.min(maxWorkers, MAX_WORKERS_PER_RUN);
  }

  var totalCapacity = maxWorkers * MAX_SUBREDDITS_PER_WORKER;
  var assignedSubreddits = uniqueSubreddits.slice(0, totalCapacity);
  var unassignedSubreddits = uniqueSubreddits.slice(totalCapacity);
  var partialDispatch = unassignedSubreddits.length > 0;

  var effectiveWorkerCount = Math.min(maxWorkers, assignedSubreddits.length);
  if (effectiveWorkerCount <= 0) {
    Logger.log(
      "[Master] Effective worker count is zero. Check WORKER_URLS and configuration.",
    );
    return {
      success: false,
      error: "Effective worker count is zero",
    };
  }

  // Balanced chunks; with assigned length <= totalCapacity, each chunk is <= MAX_SUBREDDITS_PER_WORKER
  var subredditChunks = chunkArray(assignedSubreddits, effectiveWorkerCount);

  // Defensive: never send > MAX_SUBREDDITS_PER_WORKER to a worker
  for (var c = 0; c < subredditChunks.length; c++) {
    if (
      subredditChunks[c] &&
      subredditChunks[c].length > MAX_SUBREDDITS_PER_WORKER
    ) {
      Logger.log(
        "[Master] ERROR: chunk " +
          (c + 1) +
          " exceeded max; truncating is not allowed. Aborting dispatch.",
      );
      return {
        success: false,
        error: "Internal chunk exceeded MAX_SUBREDDITS_PER_WORKER",
        chunkIndex: c,
        chunkSize: subredditChunks[c].length,
        maxSubredditsPerWorker: MAX_SUBREDDITS_PER_WORKER,
      };
    }
  }

  var capacityInfo = {
    workerCount: maxWorkers,
    totalCapacity: totalCapacity,
  };

  var requests = buildWorkerRequests(config, subredditChunks);
  var responses = dispatchToWorkers(requests);

  var workerStats = summarizeWorkerResponses(responses, requests.length);

  logMasterRunSummary(
    tasks,
    uniqueSubreddits,
    assignedSubreddits,
    unassignedSubreddits,
    subredditChunks,
    responses,
    capacityInfo,
    workerStats,
  );

  var endTime = new Date();
  var durationSeconds = (endTime - startTime) / 1000;
  Logger.log(
    "[Master] Dispatcher completed in " + durationSeconds.toFixed(2) + "s.",
  );

  var workersFailed = workerStats.workersFailed || 0;
  var summary = {
    success: !partialDispatch && workersFailed === 0,
    partialDispatch: partialDispatch,
    workerCount: maxWorkers,
    maxSubredditsPerWorker: MAX_SUBREDDITS_PER_WORKER,
    totalCapacity: totalCapacity,
    totalUniqueSubreddits: uniqueSubreddits.length,
    assignedSubreddits: assignedSubreddits.length,
    unassignedSubreddits: unassignedSubreddits.length,
    unassignedNames: unassignedSubreddits,
    workersUsed: effectiveWorkerCount,
    workersDispatched: workerStats.workersDispatched,
    workersSucceeded: workerStats.workersSucceeded,
    workersFailed: workersFailed,
    durationSeconds: durationSeconds,
  };

  var errorParts = [];
  if (partialDispatch) {
    errorParts.push("Subreddit capacity exceeded");
  }
  if (workersFailed > 0) {
    errorParts.push(
      workersFailed + " worker(s) failed or returned unsuccessful results",
    );
  }
  if (errorParts.length > 0) {
    summary.error = errorParts.join("; ");
  }

  Logger.log("[Master] Result: " + JSON.stringify(summary));
  return summary;
}

/**
 * Optional manual entrypoint for debugging.
 * Runs the dispatcher and returns the capacity/overflow summary as JSON.
 */
function doGet(e) {
  var summary;
  try {
    summary = runMasterDispatcher();
  } catch (error) {
    Logger.log(
      "[Master] doGet error: " +
        (error && error.message ? error.message : String(error)),
    );
    summary = {
      success: false,
      error: error && error.message ? error.message : String(error),
    };
  }

  return ContentService.createTextOutput(
    JSON.stringify(summary || {}),
  ).setMimeType(ContentService.MimeType.JSON);
}
