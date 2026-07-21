/**
 * Worker 3: The Notification Service - Google Apps Script
 *
 * This script receives webhooks from Supabase when leads are UPDATED,
 * then sends notifications (Slack, Discord, Email) only when AI processing is complete.
 *
 * Leads from Power Search (Gas Worker 5) are never notified: if a lead has
 * is_power_search = true, Worker 3 skips all notifications (Slack, Discord, Email).
 *
 * Configuration (set via PropertiesService - File > Project Settings > Script Properties):
 * - SUPABASE_URL: Your Supabase project URL
 * - SUPABASE_KEY: Supabase Service Role key (required to bypass RLS)
 * - RESEND_API_KEY: Your Resend API key (optional, for email notifications)
 * - DISCORD_LOG_URL: Discord webhook URL (optional; run logs with header "Worker 3 — Run Log")
 * - ERROR_DISCORD_URL: Discord webhook URL for errors/tests (optional)
 *
 * Deployment:
 * 1. Deploy as Web App: Publish > Deploy as web app
 * 2. Set "Execute as: Me" and "Who has access: Anyone"
 * 3. Copy the web app URL
 * 4. Use this URL in Supabase Database Webhooks (UPDATE trigger on leads table)
 *
 * Testing Email Notifications:
 * 1. Set RESEND_API_KEY in Script Properties
 * 2. Update TEST_EMAIL in testResendConnection() function
 * 3. Run testResendConnection() from the editor
 * 4. Check your inbox and the execution logs
 *
 * ============================================================================
 * GOOGLE SHEETS LOGGING SETUP INSTRUCTIONS
 * ============================================================================
 *
 * This script logs all activity to a Google Sheet for debugging purposes.
 *
 * SETUP STEPS:
 *
 * 1. CREATE A GOOGLE SHEET:
 *    - Go to Google Drive and create a new Google Sheet
 *    - Name it something like "Worker 3 Logs" or "Notification Logs"
 *
 * 2. GET YOUR SHEET ID:
 *    - Open your Google Sheet
 *    - Look at the URL in your browser
 *    - The URL will look like: https://docs.google.com/spreadsheets/d/SHEET_ID_HERE/edit
 *    - Copy the SHEET_ID_HERE part (it's a long string of letters and numbers)
 *
 * 3. CREATE THE LOGS SHEET TAB:
 *    - In your Google Sheet, create a new sheet tab (click the "+" button at the bottom)
 *    - Name this tab exactly: "Logs" (case-sensitive)
 *    - Add a header row in row 1 with two columns: "Timestamp" and "Message"
 *
 * 4. BIND THE SCRIPT TO YOUR SHEET:
 *    - Make sure the Google Apps Script is attached to your Google Sheet
 *    - If it's a standalone script, you need to either:
 *      a) Create a new script from within the Sheet (Extensions > Apps Script)
 *      b) Or copy this code into a script bound to your Sheet
 *
 * 5. GRANT PERMISSIONS:
 *    - When you first run the script, Google will ask for permission to access your Sheet
 *    - Click "Review Permissions" and allow access
 *    - This only needs to be done once
 *
 * 6. TEST IT:
 *    - After setup, trigger your webhook and check the "Logs" sheet tab
 *    - You should see new rows appearing with timestamps and log messages
 *
 * ============================================================================
 * DISCORD LOGGING (optional)
 * ============================================================================
 * Set Script Property: DISCORD_LOG_URL = your Discord webhook URL
 * Optional full-run logs go there with header "Worker 3 — Run Log".
 *
 * Set Script Property: ERROR_DISCORD_URL = your Discord *error* webhook URL
 * Errors use "Worker 3 — ERROR". Test runs use "Worker 3 — Test".
 *
 * Web app deployment: you cannot see Execution log in GAS UI. So set ERROR_DISCORD_URL
 * and logs will be sent to Discord on every error and on every test request.
 */

/** Script Property key for Discord webhook URL (errors + execution logs) */
const DISCORD_LOG_URL_KEY = "DISCORD_LOG_URL";

/** Script Property key for Discord *error-only* webhook (when something bad happens) */
const ERROR_DISCORD_URL_KEY = "ERROR_DISCORD_URL";

/** Max length per Discord message (Discord limit is 2000) */
const DISCORD_MESSAGE_MAX = 1900;

/**
 * Split long log text into Discord-safe chunks and POST them.
 * @param {string} webhookUrl
 * @param {string} headerLine
 * @param {Array<string>} debugLogs
 */
function sendDiscordLogChunks_(webhookUrl, headerLine, debugLogs) {
  const body = debugLogs.join("\n");
  const chunks = [];
  var remaining = body;
  var isFirst = true;
  while (remaining.length > 0) {
    var prefix = isFirst ? headerLine + "\n\n" : "(continued)\n\n";
    var maxChunk = DISCORD_MESSAGE_MAX - prefix.length;
    if (remaining.length <= maxChunk) {
      chunks.push(prefix + remaining);
      break;
    }
    var chunk = remaining.substring(0, maxChunk);
    var lastNewline = chunk.lastIndexOf("\n");
    if (lastNewline > maxChunk / 2) {
      chunk = chunk.substring(0, lastNewline + 1);
    }
    chunks.push(prefix + chunk);
    remaining = remaining.substring(chunk.length);
    isFirst = false;
  }

  for (var i = 0; i < chunks.length; i++) {
    UrlFetchApp.fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      payload: JSON.stringify({ content: chunks[i] }),
      muteHttpExceptions: true,
    });
    if (chunks.length > 1 && i < chunks.length - 1) {
      Utilities.sleep(300);
    }
  }
}

/**
 * Send all logs from this run to Discord. Uses DISCORD_LOG_URL from Script Properties.
 * @param {Array<string>} debugLogs - Array of log lines from this webhook run
 */
function sendLogsToDiscord(debugLogs) {
  if (!debugLogs || !Array.isArray(debugLogs) || debugLogs.length === 0) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const webhookUrl = (props.getProperty(DISCORD_LOG_URL_KEY) || "").trim();
    if (!webhookUrl) return;
    sendDiscordLogChunks_(webhookUrl, "Worker 3 — Run Log", debugLogs);
  } catch (e) {
    Logger.log("sendLogsToDiscord failed: " + e.message);
  }
}

/**
 * Send logs to the error Discord webhook (errors + test runs).
 * Uses ERROR_DISCORD_URL. Header changes based on whether this was a test.
 * @param {Array<string>} debugLogs - Array of log lines from this webhook run
 * @param {boolean=} wasTestRequest
 */
function sendErrorToDiscord(debugLogs, wasTestRequest) {
  if (!debugLogs || !Array.isArray(debugLogs) || debugLogs.length === 0) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const webhookUrl = (props.getProperty(ERROR_DISCORD_URL_KEY) || "").trim();
    if (!webhookUrl) return;
    const header = wasTestRequest ? "Worker 3 — Test" : "Worker 3 — ERROR";
    sendDiscordLogChunks_(webhookUrl, header, debugLogs);
  } catch (e) {
    Logger.log("sendErrorToDiscord failed: " + e.message);
  }
}

/**
 * Format timestamp for logging (inline version to ensure it's always available)
 * @param {Date} date - Date object to format
 * @returns {string} Formatted timestamp string
 */
function formatTimestampForLog(date) {
  try {
    return Utilities.formatDate(
      date,
      Session.getScriptTimeZone(),
      "yyyy-MM-dd HH:mm:ss",
    );
  } catch (e) {
    // Fallback if timezone fails
    return date.toISOString().replace("T", " ").substring(0, 19);
  }
}

/**
 * Log messages to Google Sheet for debugging
 * @param {string|Object} message - The message to log (string or object)
 */
function logToSheet(message) {
  try {
    // Handle undefined/null messages
    if (message === undefined || message === null) {
      const stack = new Error().stack;
      const caller = stack ? stack.split("\n")[2] : "unknown";
      Logger.log("logToSheet: Warning - called with undefined/null message");
      Logger.log("Called from: " + caller);
      message = "[No message provided - check Execution log for caller]";
    }

    // Prefer active spreadsheet (works when run from editor / with sheet open).
    // When triggered by web app (webhook), getActiveSpreadsheet() is null, so we
    // must fall back to openById(LOG_SHEET_ID) from Script properties.
    let spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (!spreadsheet) {
      const sheetId = (
        PropertiesService.getScriptProperties().getProperty("LOG_SHEET_ID") ||
        ""
      ).trim();
      if (!sheetId) {
        Logger.log(
          "logToSheet: No active spreadsheet and no LOG_SHEET_ID Script Property set",
        );
        return;
      }
      try {
        spreadsheet = SpreadsheetApp.openById(sheetId);
      } catch (openError) {
        Logger.log(
          "logToSheet: openById failed - " +
            openError.message +
            " (check LOG_SHEET_ID in Script properties)",
        );
        return;
      }
    }

    // Get or create the 'Logs' sheet
    let sheet = spreadsheet.getSheetByName("Logs");
    if (!sheet) {
      try {
        sheet = spreadsheet.insertSheet("Logs");
        sheet.getRange(1, 1, 1, 2).setValues([["Timestamp", "Message"]]);
        sheet.getRange(1, 1, 1, 2).setFontWeight("bold");
        Logger.log("logToSheet: Created 'Logs' sheet");
      } catch (createError) {
        Logger.log(
          "logToSheet: Failed to create sheet - " + createError.message,
        );
        return;
      }
    }

    // Format the message
    let messageText;
    try {
      if (message === null || message === undefined) {
        messageText = "[Null/undefined message]";
      } else if (typeof message === "object") {
        messageText = JSON.stringify(message);
      } else if (typeof message === "string") {
        messageText = message;
      } else {
        messageText = String(message);
      }

      if (!messageText || messageText.trim() === "") {
        messageText = "[Empty message]";
      }
    } catch (formatError) {
      messageText = "[Error formatting message: " + formatError.message + "]";
    }

    // Create timestamp
    let timestamp;
    try {
      timestamp = formatTimestampForLog(new Date());
    } catch (timeError) {
      timestamp = new Date().toISOString();
    }

    // Append the log entry
    try {
      sheet.appendRow([timestamp, messageText]);
      Logger.log(
        "logToSheet: Successfully logged - " + messageText.substring(0, 50),
      );
    } catch (appendError) {
      Logger.log("logToSheet: Failed to append row - " + appendError.message);
    }
  } catch (error) {
    try {
      Logger.log("ERROR in logToSheet: " + error.message);
      Logger.log("Stack: " + error.stack);
    } catch (e) {
      // If even Logger fails, we can't do anything
    }
  }
}

/**
 * Write a single summary row for this notification run into the Logs sheet.
 * The row contains a timestamp and a compact summary string. If any
 * notification failures or errors occurred, the row background is light red;
 * otherwise light blue.
 *
 * @param {Object} summary - Summary info for this run
 * @param {string} summary.leadId
 * @param {Date} summary.startTime
 * @param {Date} summary.endTime
 * @param {number} summary.notificationsSent
 * @param {number} summary.notificationsFailed
 * @param {string} summary.slackStatus   - "sent" | "failed" | "disabled"
 * @param {string} summary.discordStatus - "sent" | "failed" | "disabled"
 * @param {string} summary.emailStatus   - "sent" | "failed" | "disabled"
 * @param {string} summary.matchedKeywordsString
 * @param {boolean} summary.errorOccurred
 */
function logNotificationSummaryToSheet(summary) {
  try {
    // Resolve spreadsheet (same logic as logToSheet)
    let spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (!spreadsheet) {
      const sheetId = (
        PropertiesService.getScriptProperties().getProperty("LOG_SHEET_ID") ||
        ""
      ).trim();
      if (!sheetId) {
        return; // Logging is optional; don't break worker if not configured
      }
      try {
        spreadsheet = SpreadsheetApp.openById(sheetId);
      } catch (e) {
        try {
          Logger.log(
            "logNotificationSummaryToSheet: openById failed - " +
              e.message +
              " (check LOG_SHEET_ID Script Property)",
          );
        } catch (e2) {
          // ignore
        }
        return;
      }
    }

    // Get or create Logs sheet
    let sheet = spreadsheet.getSheetByName("Logs");
    if (!sheet) {
      try {
        sheet = spreadsheet.insertSheet("Logs");
        sheet.getRange(1, 1, 1, 2).setValues([["Timestamp", "Message"]]);
        sheet.getRange(1, 1, 1, 2).setFontWeight("bold");
      } catch (e) {
        return;
      }
    }

    // Time strings
    let startStr = "";
    let endStr = "";
    let durationStr = "";
    try {
      if (summary.startTime) {
        startStr = formatTimestamp(summary.startTime);
      }
      if (summary.endTime) {
        endStr = formatTimestamp(summary.endTime);
      }
      if (summary.startTime && summary.endTime) {
        const durationSeconds =
          (summary.endTime.getTime() - summary.startTime.getTime()) / 1000;
        durationStr = durationSeconds.toFixed(2) + "s";
      }
    } catch (e) {
      startStr = summary.startTime ? summary.startTime.toISOString() : "";
      endStr = summary.endTime ? summary.endTime.toISOString() : "";
    }

    const parts = [];
    parts.push(
      `period=${startStr || "?"} → ${endStr || "?"}${
        durationStr ? " (" + durationStr + ")" : ""
      }`,
    );
    if (summary.leadId) {
      parts.push(`leadId=${summary.leadId}`);
    }
    parts.push(`sent=${summary.notificationsSent || 0}`);
    parts.push(`failed=${summary.notificationsFailed || 0}`);
    parts.push(`slack=${summary.slackStatus || "unknown"}`);
    parts.push(`discord=${summary.discordStatus || "unknown"}`);
    parts.push(`email=${summary.emailStatus || "unknown"}`);
    if (summary.matchedKeywordsString) {
      parts.push(
        `matchedKeywords=${summary.matchedKeywordsString.substring(0, 500)}`,
      );
    }

    const summaryText = parts.join(" | ");

    const hasErrors =
      summary.errorOccurred === true || (summary.notificationsFailed || 0) > 0;
    const bgColor = hasErrors ? "#f8d7da" : "#cfe2ff"; // red-ish / blue-ish

    const row = sheet.getLastRow() + 1;
    const range = sheet.getRange(row, 1, 1, 2);
    range.setValues([
      [endStr || startStr || formatTimestampForLog(new Date()), summaryText],
    ]);
    range.setBackground(bgColor);
  } catch (e) {
    try {
      Logger.log(
        "logNotificationSummaryToSheet failed: " +
          (e && e.message ? e.message : e),
      );
    } catch (e2) {
      // ignore
    }
  }
}

/**
 * Dual logging function - writes to debug array only (for Discord/response).
 * Does NOT call logToSheet() to avoid sheet spam; only the summary row is written via logNotificationSummaryToSheet.
 * @param {string|Object} message - The message to log (string or object)
 * @param {Array} debugLogs - Array to store debug logs for response (optional)
 */
function logWithDebug(message, debugLogs = null) {
  if (message === undefined || message === null) {
    message = "[logWithDebug called with undefined/null]";
  }

  // Add to debug array for Discord error reporting and response (do NOT call logToSheet here)
  if (debugLogs && Array.isArray(debugLogs)) {
    let messageText;
    try {
      if (message === null || message === undefined) {
        messageText = "[Null/undefined message]";
      } else if (typeof message === "object") {
        messageText = JSON.stringify(message);
      } else {
        messageText = String(message);
      }
      debugLogs.push(messageText);
    } catch (e) {
      debugLogs.push("[Error formatting debug log: " + e.message + "]");
    }
  }
}

/** Section divider for readable Discord / response logs */
function logSection(title, debugLogs) {
  logWithDebug("", debugLogs);
  logWithDebug("--- " + String(title || "Section") + " ---", debugLogs);
}

function logInfo(message, debugLogs) {
  logWithDebug("[INFO] " + String(message), debugLogs);
}

function logOk(message, debugLogs) {
  logWithDebug("[OK] " + String(message), debugLogs);
}

function logWarn(message, debugLogs) {
  logWithDebug("[WARN] " + String(message), debugLogs);
}

function logError(message, debugLogs) {
  logWithDebug("[ERROR] " + String(message), debugLogs);
}

function logSkip(message, debugLogs) {
  logWithDebug("[SKIP] " + String(message), debugLogs);
}

/**
 * Shared Slack/Discord webhook test logic.
 *
 * Used by:
 * - UI "Test" button (via doPost test payload with webhookUrl)
 * - Manual GAS editor test functions (manualTestSlackWebhook/manualTestDiscordWebhook)
 *
 * @param {"slack"|"discord"} type
 * @param {string} webhookUrl
 * @param {Array<string>} debugLogs
 * @returns {{success: boolean, message?: string, error?: string}}
 */
function runWebhookTestForUrl_(type, webhookUrl, debugLogs) {
  const url = (webhookUrl || "").trim();
  logSection("Webhook test", debugLogs);
  logInfo("Channel: " + type, debugLogs);
  logInfo("Webhook URL length: " + url.length, debugLogs);

  if (!url) {
    logError("Missing webhook URL", debugLogs);
    return { success: false, error: "Missing webhookUrl" };
  }

  if (type === "slack") {
    logInfo("Building Slack test message...", debugLogs);
    const testSlackMessage = {
      text: "Test notification from Reddit Lead Gen",
      blocks: [
        {
          type: "header",
          text: { type: "plain_text", text: "Test notification" },
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "*Slack notifications are working.*\n" +
              "You will receive alerts here when new leads are ready.",
          },
        },
      ],
    };
    logInfo("Sending Slack test...", debugLogs);
    const ok = sendSlackNotification(url, testSlackMessage, debugLogs);
    if (ok) {
      logOk("Slack test sent", debugLogs);
      return { success: true, message: "Test Slack notification sent successfully" };
    }
    logError("Slack test failed", debugLogs);
    return { success: false, error: "Slack webhook returned an error" };
  }

  if (type === "discord") {
    logInfo("Building Discord test message...", debugLogs);
    const testDiscordPayload = {
      content: "Test notification from Reddit Lead Gen",
      embeds: [
        {
          title: "Test notification",
          description:
            "Discord notifications are working. You will receive alerts here when new leads are ready.",
          color: 2490390,
        },
      ],
    };
    logInfo("Sending Discord test...", debugLogs);
    const ok = sendDiscordNotification(url, testDiscordPayload, debugLogs);
    if (ok) {
      logOk("Discord test sent", debugLogs);
      return {
        success: true,
        message: "Test Discord notification sent successfully",
      };
    }
    logError("Discord test failed", debugLogs);
    return { success: false, error: "Discord webhook returned an error" };
  }

  logError("Invalid test type: " + type, debugLogs);
  return { success: false, error: "Invalid type" };
}

/**
 * Test endpoint - GET request to verify web app is accessible
 * Visit your web app URL in a browser to test
 * @param {Object} e - Event object from Google Apps Script web app
 */
function doGet(e) {
  let timestamp;
  try {
    timestamp = formatTimestamp(new Date());
  } catch (e) {
    timestamp = formatTimestampForLog(new Date());
  }
  logToSheet("TEST: doGet() called - web app is accessible!");

  return ContentService.createTextOutput(
    JSON.stringify({
      status: "success",
      timestamp: timestamp,
      message:
        "Web app is accessible! This confirms your deployment is working.",
      test: "doGet() endpoint is functioning correctly",
    }),
  ).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Format timestamp for logging
 * @param {Date} date - Date object to format
 * @returns {string} Formatted timestamp string
 */
function formatTimestamp(date) {
  try {
    if (!date || !(date instanceof Date)) {
      Logger.log("formatTimestamp: Invalid date parameter");
      return new Date().toISOString().replace("T", " ").substring(0, 19);
    }
    const formatted = Utilities.formatDate(
      date,
      Session.getScriptTimeZone(),
      "yyyy-MM-dd HH:mm:ss",
    );
    return formatted || date.toISOString().replace("T", " ").substring(0, 19);
  } catch (e) {
    Logger.log("formatTimestamp error: " + e.message);
    return date
      ? date.toISOString().replace("T", " ").substring(0, 19)
      : new Date().toISOString().replace("T", " ").substring(0, 19);
  }
}

/**
 * Webhook entry point - called by Supabase when a lead is UPDATED
 * @param {Object} e - Event object from Google Apps Script web app
 */
function doPost(e) {
  // Initialize debug logs array for dual logging
  const debugLogs = [];
  var errorOccurred = false; // set true on any error path so we also send to ERROR_DISCORD_URL
  var wasTestRequest = false; // set true when handling test webhook (so we send logs to Discord for every test run)
  const startTime = new Date();

  // Unique marker: if you see this in logs, this file (gas-worker-3) is the one running
  logWithDebug("======== Worker 3 — Notification Run ========", debugLogs);

  // Format timestamp safely
  let timestampStr;
  try {
    timestampStr = formatTimestamp(startTime);
  } catch (e) {
    timestampStr = formatTimestampForLog(startTime);
  }

  logInfo("Started at " + timestampStr, debugLogs);

  try {
    // Parse webhook payload
    let payload;
    try {
      payload = JSON.parse(e.postData.contents);
      logSection("Request", debugLogs);
      logInfo(
        "Payload keys: " + Object.keys(payload).join(", "),
        debugLogs,
      );
    } catch (parseError) {
      logError("Failed to parse webhook payload: " + parseError.message, debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Invalid JSON payload",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // ============================================================================
    // TEST MODE: Handle test webhook requests (bypasses database)
    // ============================================================================
    if (payload.test === true) {
      wasTestRequest = true;
      logSection("Test mode", debugLogs);
      logInfo("Test webhook request received", debugLogs);

      const type = payload.type; // "slack" | "discord" | "email"
      logInfo("Test type: " + type, debugLogs);

      if (!type) {
        logError("Missing type in test payload", debugLogs);
        errorOccurred = true;
        return ContentService.createTextOutput(
          JSON.stringify({
            success: false,
            error: "Missing type in test payload",
            debug_logs: debugLogs,
          }),
        ).setMimeType(ContentService.MimeType.JSON);
      }

      // EMAIL TEST MODE (does not require webhookUrl)
      if (type === "email") {
        const toEmail = payload.notificationEmail || payload.toEmail;
        if (!toEmail) {
          logError("Missing notificationEmail in email test payload", debugLogs);
          errorOccurred = true;
          return ContentService.createTextOutput(
            JSON.stringify({
              success: false,
              error: "Missing notificationEmail in test payload",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }

        const config = getConfig(debugLogs);
        if (!config || !config.resendApiKey) {
          logError("RESEND_API_KEY not configured in Script Properties", debugLogs);
          errorOccurred = true;
          return ContentService.createTextOutput(
            JSON.stringify({
              success: false,
              error: "RESEND_API_KEY not configured",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }

        logInfo("Sending test email to " + toEmail, debugLogs);
        const testSubject = "🧪 Test Email from Reddit Lead Gen";
        const testHtml = buildLeadEmailHtml(
          "Test Lead: Email notifications are working",
          "testsubreddit",
          "https://www.reddit.com",
          80,
          "test_intent",
          "https://www.reddit.com",
          ["test_intent"],
          ["keyword1", "keyword2"],
        );

        const emailResult = sendResendEmail(
          config.resendApiKey,
          toEmail,
          testSubject,
          testHtml,
          debugLogs,
        );

        if (emailResult === true) {
          logOk("Test email sent successfully", debugLogs);
          return ContentService.createTextOutput(
            JSON.stringify({
              success: true,
              message: "Test email sent successfully",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        } else {
          var errMsg =
            emailResult && typeof emailResult === "object" && emailResult.error
              ? emailResult.error
              : "Failed to send test email";
          logError("Test email failed: " + errMsg, debugLogs);
          errorOccurred = true;
          return ContentService.createTextOutput(
            JSON.stringify({
              success: false,
              error: errMsg,
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }
      }

      // SLACK TEST: send test message via GAS worker only (no Next.js sending)
      if (type === "slack") {
        const webhookUrl = (payload.webhookUrl || "").trim();
        if (!webhookUrl) {
          logError("Missing webhookUrl in Slack test payload", debugLogs);
          errorOccurred = true;
          return ContentService.createTextOutput(
            JSON.stringify({
              success: false,
              error: "Missing webhookUrl in test payload",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }
        const result = runWebhookTestForUrl_("slack", webhookUrl, debugLogs);
        if (result && result.success === true) {
          return ContentService.createTextOutput(
            JSON.stringify({
              success: true,
              message:
                result.message || "Test Slack notification sent successfully",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }
        errorOccurred = true;
        return ContentService.createTextOutput(
          JSON.stringify({
            success: false,
            error:
              (result && result.error) ||
              "Slack webhook returned an error. Check URL and channel.",
            debug_logs: debugLogs,
          }),
        ).setMimeType(ContentService.MimeType.JSON);
      }

      // DISCORD TEST: send test message via GAS worker only (no Next.js sending)
      if (type === "discord") {
        const webhookUrl = (payload.webhookUrl || "").trim();
        if (!webhookUrl) {
          logError("Missing webhookUrl in Discord test payload", debugLogs);
          errorOccurred = true;
          return ContentService.createTextOutput(
            JSON.stringify({
              success: false,
              error: "Missing webhookUrl in test payload",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }
        const result = runWebhookTestForUrl_("discord", webhookUrl, debugLogs);
        if (result && result.success === true) {
          return ContentService.createTextOutput(
            JSON.stringify({
              success: true,
              message:
                result.message || "Test Discord notification sent successfully",
              debug_logs: debugLogs,
            }),
          ).setMimeType(ContentService.MimeType.JSON);
        }
        errorOccurred = true;
        return ContentService.createTextOutput(
          JSON.stringify({
            success: false,
            error:
              (result && result.error) ||
              "Discord webhook returned an error. Check URL and channel.",
            debug_logs: debugLogs,
          }),
        ).setMimeType(ContentService.MimeType.JSON);
      }

      logError("Invalid test type: " + type, debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Invalid type. Must be 'email'.",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Extract record from webhook
    // Supabase UPDATE webhook format: { type: 'UPDATE', table: 'leads', record: {...}, old_record: {...} }
    const record = payload.record || payload;

    if (!record) {
      logError("Missing record in webhook payload", debugLogs);
      logInfo("Payload: " + JSON.stringify(payload), debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing record in payload",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const leadId = record.id;
    const processingStatus = record.processing_status;
    const notificationSent = record.notification_sent;

    if (!leadId) {
      logError("Missing lead ID in webhook payload", debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing required field (id)",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logSection("Lead", debugLogs);
    logInfo("Lead ID: " + leadId, debugLogs);
    logInfo("Processing status: " + processingStatus, debugLogs);
    logInfo("Already notified: " + notificationSent, debugLogs);

    // ============================================================================
    // STRICT GATEKEEPING - The "Ready" Check
    // ============================================================================

    // Gatekeeping Check 1: Is processing_status === 'ready'?
    if (processingStatus !== "ready") {
      logSkip(
        "Status is '" + processingStatus + "' (need 'ready'). Exiting.",
        debugLogs,
      );
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: `Processing status is '${processingStatus}', not 'ready'`,
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Gatekeeping Check 2: Is notification_sent === false?
    if (notificationSent === true) {
      logSkip("Notification already sent for this lead. Exiting.", debugLogs);
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: "Notification already sent",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Gatekeeping Check 3: Lead from Power Search (Worker 5) — do not send any notifications
    const isPowerSearch = record.is_power_search === true;
    if (isPowerSearch) {
      logSkip(
        "Power Search lead — notifications are disabled for these leads.",
        debugLogs,
      );
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: "Lead from Power Search (Worker 5) - notifications disabled",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logOk("Gatekeeping passed — lead is ready to notify", debugLogs);

    // Get configuration
    const config = getConfig(debugLogs);
    if (!config) {
      logError("Configuration missing", debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Configuration missing",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Extract alert_id from record
    const alertId = record.alert_id;
    if (!alertId) {
      logError("Missing alert_id in lead record", debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing alert_id in lead record",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Fetch user_id from alert
    logSection("Setup", debugLogs);
    logInfo("Resolving user from alert...", debugLogs);
    const userId = fetchUserIdFromAlert(config, alertId, debugLogs);
    if (!userId) {
      logError("Could not resolve user from alert", debugLogs);
      errorOccurred = true;
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Could not resolve user from alert",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logInfo("User ID: " + userId, debugLogs);

    // Fetch notification settings from project_settings
    logInfo("Loading notification settings...", debugLogs);
    const notificationSettings = fetchNotificationSettings(
      config,
      userId,
      debugLogs,
    );
    if (!notificationSettings) {
      logWarn("No notification settings found for user", debugLogs);
      // Not an error - user might not have configured notifications
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: "No notification settings found",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logInfo(
      "Email: " +
        notificationSettings.email_notifications_enabled +
        " (to: " +
        (notificationSettings.notification_email || "not set") +
        ")",
      debugLogs,
    );
    logInfo(
      "Slack: " + notificationSettings.slack_notifications_enabled,
      debugLogs,
    );
    logInfo(
      "Discord: " + notificationSettings.discord_notifications_enabled,
      debugLogs,
    );

    // Only notify for leads with opportunity score above 40
    const opportunityScore = record.opportunity_score ?? 0;
    if (opportunityScore <= 40) {
      logSkip(
        "Opportunity score " + opportunityScore + " <= 40. Exiting.",
        debugLogs,
      );
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          skipped: true,
          reason: "Opportunity score <= 40",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Build dashboard deep link for teaser + link notifications
    const dashboardLeadUrl = config.appUrl
      ? config.appUrl + "/dashboard/leads/" + leadId
      : "";

    // Prepare notification message (teaser + score + intent tags + links)
    const leadTitle = record.title || "Untitled";
    const leadSubreddit = record.subreddit || "unknown";
    const leadUrl = record.url || "";
    const primaryIntent = record.primary_intent || "unknown";
    const intentTags = Array.isArray(record.intent_tags)
      ? record.intent_tags
      : [];
    const matchedKeywords = Array.isArray(record.matched_keywords)
      ? record.matched_keywords
      : [];

    const teaserText = "New Lead: " + leadTitle;
    const intentTagsText =
      intentTags.length > 0
        ? intentTags
            .map(function (t) {
              return "`" + t + "`";
            })
            .join(" · ")
        : "";
    const intentLine =
      intentTagsText.length > 0
        ? primaryIntent + " • Tags: " + intentTagsText
        : primaryIntent;
    const notificationMessage = {
      text: teaserText,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "New Lead Ready",
          },
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text:
              "*" +
              teaserText +
              "*" +
              (leadSubreddit !== "unknown" ? " (r/" + leadSubreddit + ")" : ""),
          },
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text:
                "*Opportunity score*\n" +
                (typeof opportunityScore === "number"
                  ? opportunityScore + "/100"
                  : String(opportunityScore || "N/A")),
            },
            {
              type: "mrkdwn",
              text:
                "*Primary intent*\n" + (intentLine || primaryIntent || "N/A"),
            },
          ],
        },
      ],
    };

    if (matchedKeywords.length > 0) {
      // Show the first matched keyword in the main meta block
      try {
        if (
          notificationMessage.blocks.length > 2 &&
          notificationMessage.blocks[2] &&
          Array.isArray(notificationMessage.blocks[2].fields)
        ) {
          notificationMessage.blocks[2].fields.push({
            type: "mrkdwn",
            text: "*Matched keyword*\n`" + matchedKeywords[0] + "`",
          });
        }
      } catch (e) {
        // If something goes wrong, just fall back to a simple section
      }

      // Also include the full list of matched keywords in a simple section
      notificationMessage.blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text:
            "*Matched keywords:* " +
            matchedKeywords
              .map(function (k) {
                return "`" + k + "`";
              })
              .join(" · "),
        },
      });
    }

    if (dashboardLeadUrl) {
      notificationMessage.blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: "<" + dashboardLeadUrl + "|View on LeadRabbit>",
        },
      });
    }

    // Discord native embed (no opportunity/intent/relevance row)
    const discordEmbed = {
      title: dashboardLeadUrl ? "View on LeadRabbit" : "New Lead Ready",
      url: dashboardLeadUrl || undefined,
      description:
        "**" +
        teaserText +
        "**" +
        (leadSubreddit !== "unknown" ? " (r/" + leadSubreddit + ")" : ""),
      color: 2490390,
      fields: [],
    };
    // Include score and primary intent so Discord notifications carry full context
    discordEmbed.fields.push({
      name: "Opportunity score",
      value:
        typeof opportunityScore === "number"
          ? opportunityScore + "/100"
          : String(opportunityScore || "N/A"),
      inline: true,
    });
    discordEmbed.fields.push({
      name: "Primary intent",
      value: intentLine || primaryIntent || "N/A",
      inline: true,
    });
    if (matchedKeywords.length > 0) {
      discordEmbed.fields.push({
        name: "Matched keywords",
        value: matchedKeywords.join(", "),
        inline: false,
      });
    }
    const discordPayload = {
      embeds: [discordEmbed],
    };

    let notificationsSent = 0;
    let notificationsFailed = 0;
    let slackStatus = "disabled";
    let discordStatus = "disabled";
    let emailStatus = "disabled";

    // ============================================================================
    // SEND NOTIFICATIONS - Each channel is independent (one failure won't stop others)
    // ============================================================================

    logSection("Notifications", debugLogs);

    // Send Slack notification if enabled
    try {
      if (
        notificationSettings.slack_notifications_enabled === true &&
        notificationSettings.slack_webhook_url
      ) {
        logInfo("Sending Slack...", debugLogs);
        const slackResult = sendSlackNotification(
          notificationSettings.slack_webhook_url,
          notificationMessage,
          debugLogs,
        );
        if (slackResult) {
          notificationsSent++;
          slackStatus = "sent";
          logOk("Slack sent", debugLogs);
        } else {
          notificationsFailed++;
          slackStatus = "failed";
          logError("Slack failed", debugLogs);
        }
      } else {
        slackStatus = "disabled";
        logInfo("Slack skipped (disabled or no webhook URL)", debugLogs);
      }
    } catch (slackError) {
      notificationsFailed++;
      slackStatus = "failed";
      logError("Slack threw error: " + slackError.message, debugLogs);
    }

    // Send Discord notification if enabled (native embed format)
    try {
      if (
        notificationSettings.discord_notifications_enabled === true &&
        notificationSettings.discord_webhook_url
      ) {
        logInfo("Sending Discord...", debugLogs);
        const discordResult = sendDiscordNotification(
          notificationSettings.discord_webhook_url,
          discordPayload,
          debugLogs,
        );
        if (discordResult) {
          notificationsSent++;
          discordStatus = "sent";
          logOk("Discord sent", debugLogs);
        } else {
          notificationsFailed++;
          discordStatus = "failed";
          logError("Discord failed", debugLogs);
        }
      } else {
        discordStatus = "disabled";
        logInfo("Discord skipped (disabled or no webhook URL)", debugLogs);
      }
    } catch (discordError) {
      notificationsFailed++;
      discordStatus = "failed";
      logError("Discord threw error: " + discordError.message, debugLogs);
    }

    // Send Email notification via Resend if enabled
    try {
      if (
        notificationSettings.email_notifications_enabled === true &&
        notificationSettings.notification_email
      ) {
        logInfo("Sending Email...", debugLogs);

        if (!config.resendApiKey) {
          logError("Email skipped: RESEND_API_KEY not configured", debugLogs);
          notificationsFailed++;
          emailStatus = "failed";
        } else {
          // Construct HTML email (teaser + View in Dashboard link)
          const emailHtml = buildLeadEmailHtml(
            leadTitle,
            leadSubreddit,
            leadUrl,
            opportunityScore,
            primaryIntent,
            dashboardLeadUrl,
            intentTags,
            matchedKeywords,
          );

          const emailResult = sendResendEmail(
            config.resendApiKey,
            notificationSettings.notification_email,
            `New Lead: ${leadTitle}`,
            emailHtml,
            debugLogs,
          );

          if (emailResult === true) {
            notificationsSent++;
            emailStatus = "sent";
            logOk("Email sent", debugLogs);
          } else {
            notificationsFailed++;
            emailStatus = "failed";
            var failErr =
              emailResult &&
              typeof emailResult === "object" &&
              emailResult.error
                ? emailResult.error
                : "Unknown error";
            logError("Email failed: " + failErr, debugLogs);
          }
        }
      } else {
        emailStatus = "disabled";
        logInfo("Email skipped (disabled or no notification email)", debugLogs);
      }
    } catch (emailError) {
      notificationsFailed++;
      emailStatus = "failed";
      logError("Email threw error: " + emailError.message, debugLogs);
    }

    // Update lead record: set notification_sent = true
    logSection("Finish", debugLogs);
    logInfo("Marking notification as sent...", debugLogs);
    const updateResult = updateNotificationSent(config, leadId, debugLogs);

    if (!updateResult) {
      logWarn("Failed to mark notification as sent in database", debugLogs);
      // Continue anyway - notification was sent even if we couldn't update the flag
    } else {
      logOk("Notification flag updated", debugLogs);
    }

    const endTime = new Date();
    const duration = (endTime - startTime) / 1000;

    let endTimestampStr;
    try {
      endTimestampStr = formatTimestamp(endTime);
    } catch (e) {
      endTimestampStr = formatTimestampForLog(endTime);
    }

    logSection("Result", debugLogs);
    logInfo("Finished at " + endTimestampStr, debugLogs);
    logInfo("Duration: " + duration.toFixed(2) + "s", debugLogs);
    logInfo("Slack: " + slackStatus, debugLogs);
    logInfo("Discord: " + discordStatus, debugLogs);
    logInfo("Email: " + emailStatus, debugLogs);
    logInfo(
      "Sent: " + notificationsSent + " | Failed: " + notificationsFailed,
      debugLogs,
    );
    logWithDebug("============================================", debugLogs);

    // Treat runs with any failed notifications as "error" for error Discord
    if (notificationsFailed > 0) errorOccurred = true;

    // Compact summary row in Logs sheet (single row per webhook run)
    const matchedKeywordsString =
      matchedKeywords && matchedKeywords.length > 0
        ? matchedKeywords.join(", ")
        : "";
    logNotificationSummaryToSheet({
      leadId: leadId,
      startTime: startTime,
      endTime: endTime,
      notificationsSent: notificationsSent,
      notificationsFailed: notificationsFailed,
      slackStatus: slackStatus,
      discordStatus: discordStatus,
      emailStatus: emailStatus,
      matchedKeywordsString: matchedKeywordsString,
      errorOccurred: errorOccurred,
    });

    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        notificationsSent: notificationsSent,
        notificationsFailed: notificationsFailed,
        debug_logs: debugLogs,
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    logError("FATAL: " + error.message, debugLogs);
    if (error.stack) {
      logInfo(String(error.stack), debugLogs);
    }
    errorOccurred = true;

    // Best-effort summary row even on fatal errors
    try {
      logNotificationSummaryToSheet({
        leadId: null,
        startTime: startTime,
        endTime: new Date(),
        notificationsSent: 0,
        notificationsFailed: 0,
        slackStatus: "unknown",
        discordStatus: "unknown",
        emailStatus: "unknown",
        matchedKeywordsString: "",
        errorOccurred: true,
      });
    } catch (e) {
      // ignore
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: error.message,
        debug_logs: debugLogs,
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    // Send logs to Discord so you can copy-paste them (web app has no execution log in GAS UI).
    // - On any error: send full debugLogs to ERROR_DISCORD_URL.
    // - On test requests: always send so you see step-by-step logs for every test run (success or fail).
    if (errorOccurred || wasTestRequest) {
      sendErrorToDiscord(debugLogs, wasTestRequest);
    }
  }
}

/**
 * Get configuration from Script Properties
 *
 * Reads from Google Apps Script Properties (set in File > Project Settings > Script Properties):
 * - SUPABASE_URL: Your Supabase project URL (e.g., https://xxxxx.supabase.co)
 * - SUPABASE_KEY: Your Supabase Service Role key (JWT token)
 * - RESEND_API_KEY: Your Resend API key (optional, for email notifications)
 * - APP_URL: Your production app URL for "View in Dashboard" links (e.g. https://yourapp.vercel.app). Do not use localhost.
 * - DISCORD_LOG_URL: Discord webhook URL (optional; all execution logs and errors sent to Discord)
 * - ERROR_DISCORD_URL: Discord webhook URL for errors only (optional; when something bad happens)
 *
 * @param {Array} debugLogs - Optional array to store debug logs
 */
function getConfig(debugLogs = null) {
  const props = PropertiesService.getScriptProperties();

  const supabaseUrl = props.getProperty("SUPABASE_URL");
  const supabaseKey = props.getProperty("SUPABASE_KEY");
  const resendApiKey = props.getProperty("RESEND_API_KEY");
  const appUrlRaw = props.getProperty("APP_URL");

  if (!supabaseUrl || !supabaseKey) {
    logWithDebug("Missing required configuration properties:", debugLogs);
    logWithDebug(`  SUPABASE_URL: ${supabaseUrl ? "✓" : "✗"}`, debugLogs);
    logWithDebug(`  SUPABASE_KEY: ${supabaseKey ? "✓" : "✗"}`, debugLogs);
    logWithDebug(
      "Please set these in: File > Project Settings > Script Properties",
      debugLogs,
    );
    return null;
  }

  if (!resendApiKey) {
    logWithDebug(
      "WARNING: RESEND_API_KEY not set - email notifications will be disabled",
      debugLogs,
    );
  }

  var appUrl = (appUrlRaw || "").trim().replace(/\/$/, "");
  if (!appUrl) {
    logWithDebug(
      "WARNING: APP_URL not set - View in Dashboard links will be omitted from notifications",
      debugLogs,
    );
  } else if (/localhost|127\.0\.0\.1/i.test(appUrl)) {
    logWithDebug(
      "WARNING: APP_URL is set to localhost - notification links would not work for users. Set APP_URL to your production URL (e.g. https://yourapp.vercel.app) in File > Project Settings > Script Properties. Omitting dashboard links for this run.",
      debugLogs,
    );
    appUrl = "";
  }

  return {
    supabaseUrl: supabaseUrl.trim(),
    supabaseKey: supabaseKey.trim(),
    resendApiKey: resendApiKey ? resendApiKey.trim() : null,
    appUrl: appUrl && appUrl.length > 0 ? appUrl : null,
  };
}

/**
 * Fetch user_id from alerts table using alert_id
 * @param {Object} config - Configuration object
 * @param {string} alertId - Alert ID
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {string|null} User ID or null if not found
 */
function fetchUserIdFromAlert(config, alertId, debugLogs = null) {
  const url = `${config.supabaseUrl}/rest/v1/alerts?id=eq.${alertId}&select=user_id`;

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
      },
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    const responseText = response.getContentText();

    if (statusCode !== 200) {
      logWithDebug(
        `ERROR: Supabase API returned ${statusCode} when fetching alert`,
        debugLogs,
      );
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return null;
    }

    const result = JSON.parse(responseText);
    if (!Array.isArray(result) || result.length === 0) {
      logWithDebug(`No alert found with id=${alertId}`, debugLogs);
      return null;
    }

    const userId = result[0].user_id;
    if (!userId) {
      logWithDebug(`Alert ${alertId} has no user_id`, debugLogs);
      return null;
    }

    return userId;
  } catch (error) {
    logWithDebug(
      `ERROR fetching user_id from alert: ${error.message}`,
      debugLogs,
    );
    return null;
  }
}

/**
 * Fetch notification settings from project_settings table using user_id
 * @param {Object} config - Configuration object
 * @param {string} userId - User ID
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {Object|null} Notification settings object or null if not found
 */
function fetchNotificationSettings(config, userId, debugLogs = null) {
  const url = `${config.supabaseUrl}/rest/v1/project_settings?user_id=eq.${userId}&select=slack_webhook_url,discord_webhook_url,notification_email,email_notifications_enabled,slack_notifications_enabled,discord_notifications_enabled`;

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "GET",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
      },
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    const responseText = response.getContentText();

    if (statusCode !== 200) {
      logWithDebug(`ERROR: Supabase API returned ${statusCode}`, debugLogs);
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return null;
    }

    const result = JSON.parse(responseText);
    if (!Array.isArray(result) || result.length === 0) {
      logWithDebug(
        `No project_settings found for user_id=${userId}`,
        debugLogs,
      );
      return null;
    }

    return result[0];
  } catch (error) {
    logWithDebug(
      `ERROR fetching notification settings: ${error.message}`,
      debugLogs,
    );
    return null;
  }
}

/**
 * Send Slack notification via webhook
 * @param {string} webhookUrl - Slack webhook URL
 * @param {Object} message - Message object with text and blocks
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {boolean} True if successful, false otherwise
 */
function sendSlackNotification(webhookUrl, message, debugLogs = null) {
  try {
    const response = UrlFetchApp.fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      payload: JSON.stringify(message),
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    if (statusCode === 200) {
      return true;
    } else {
      const responseText = response.getContentText();
      logError("Slack webhook returned " + statusCode, debugLogs);
      logInfo("Response: " + responseText, debugLogs);
      return false;
    }
  } catch (error) {
    logError("Slack send error: " + error.message, debugLogs);
    return false;
  }
}

/**
 * Send Discord notification via webhook (native embed format)
 * @param {string} webhookUrl - Discord webhook URL (do NOT append /slack)
 * @param {Object} payload - Discord payload: { content?: string, embeds: Array }
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {boolean} True if successful, false otherwise
 */
function sendDiscordNotification(webhookUrl, payload, debugLogs = null) {
  try {
    logInfo(
      "Discord payload keys: " + Object.keys(payload || {}).join(", "),
      debugLogs,
    );

    // Discord requires at least one of: content (string) or embeds (array with items).
    // If we got Slack-style payload (text/blocks) by mistake, convert so we never send "empty message".
    var discordPayload = payload;
    var hasContent =
      discordPayload.content &&
      String(discordPayload.content).trim().length > 0;
    var hasEmbeds =
      Array.isArray(discordPayload.embeds) && discordPayload.embeds.length > 0;
    if (!hasContent && !hasEmbeds) {
      var text =
        (discordPayload.text && String(discordPayload.text).trim()) || "";
      discordPayload = {
        content:
          text.length > 0 ? text : "Test notification from Reddit Lead Gen.",
        embeds: discordPayload.embeds || [],
      };
      logInfo("Normalized Discord payload (was missing content/embeds)", debugLogs);
    }

    // Use native Discord webhook URL (no /slack) so embeds render properly
    var url = webhookUrl;
    if (url.endsWith("/slack")) {
      url = url.replace(/\/slack\/?$/, "");
    }

    const response = UrlFetchApp.fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      payload: JSON.stringify(discordPayload),
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    if (statusCode === 200 || statusCode === 204) {
      return true;
    } else {
      const responseText = response.getContentText();
      logError("Discord webhook returned " + statusCode, debugLogs);
      logInfo("Response: " + responseText, debugLogs);
      return false;
    }
  } catch (error) {
    logError("Discord send error: " + error.message, debugLogs);
    return false;
  }
}

/**
 * Update lead record to mark notification as sent
 * @param {Object} config - Configuration object
 * @param {string} leadId - Lead ID
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {boolean} True if successful, false otherwise
 */
function updateNotificationSent(config, leadId, debugLogs = null) {
  const url = `${config.supabaseUrl}/rest/v1/leads?id=eq.${leadId}`;

  const updateData = {
    notification_sent: true,
  };

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "PATCH",
      headers: {
        apikey: config.supabaseKey,
        Authorization: `Bearer ${config.supabaseKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      payload: JSON.stringify(updateData),
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    if (statusCode >= 200 && statusCode < 300) {
      return true;
    } else {
      const responseText = response.getContentText();
      logWithDebug(
        `ERROR updating notification_sent: HTTP ${statusCode}`,
        debugLogs,
      );
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return false;
    }
  } catch (error) {
    logWithDebug(
      `ERROR updating notification_sent: ${error.message}`,
      debugLogs,
    );
    return false;
  }
}

/**
 * Build HTML email content for lead notification (teaser + score + intent tags + links when dashboardUrl is set)
 * @param {string} title - Lead title
 * @param {string} subreddit - Subreddit name
 * @param {string} url - Reddit post URL
 * @param {number} opportunityScore - Opportunity score (0-100)
 * @param {string} primaryIntent - Primary intent slug (e.g. direct_buying_intent)
 * @param {string} [dashboardUrl] - Optional dashboard deep link; when set, email is teaser + View in Dashboard CTA
 * @param {string[]} [intentTags] - Optional array of intent tags
 * @param {string[]} [matchedKeywords] - Optional array of matched keywords (for notifications)
 * @returns {string} HTML email content
 */
function buildLeadEmailHtml(
  title,
  subreddit,
  url,
  opportunityScore,
  primaryIntent,
  dashboardUrl,
  intentTags,
  matchedKeywords,
) {
  var isTeaser = dashboardUrl && dashboardUrl.trim() !== "";
  intentTags = Array.isArray(intentTags) ? intentTags : [];
  matchedKeywords = Array.isArray(matchedKeywords) ? matchedKeywords : [];
  var intentLine =
    intentTags.length > 0
      ? primaryIntent + " • Tags: " + intentTags.join(", ")
      : primaryIntent;

  if (isTeaser) {
    // Shadcn palette (from globals.css): background, foreground, primary, muted, border
    var bg = "#ffffff";
    var fg = "#0a0a0a";
    var primary = "#262626";
    var primaryFg = "#fafafa";
    var muted = "#f5f5f5";
    var mutedFg = "#737373";
    var border = "#e5e5e5";
    var subredditBadge =
      subreddit && subreddit !== "unknown"
        ? '<span style="display: inline-block; padding: 4px 10px; background-color: ' +
          muted +
          "; color: " +
          mutedFg +
          "; font-size: 12px; font-weight: 600; border-radius: 9999px; margin-left: 8px; border: 1px solid " +
          border +
          ';">r/' +
          subreddit +
          "</span>"
        : "";
    var scoreDisplay =
      typeof opportunityScore === "number"
        ? opportunityScore + "/100"
        : String(opportunityScore || "N/A");
    var intentDisplay = intentLine || primaryIntent || "N/A";
    var metaRowsHtml =
      '<tr><td style="padding: 8px 0 4px;"><span style="color: ' +
      mutedFg +
      '; font-size: 11px; font-weight: 600; text-transform: uppercase;">Opportunity score</span><br><span style="color: ' +
      fg +
      '; font-size: 13px;">' +
      scoreDisplay +
      '</span></td></tr><tr><td style="padding: 4px 0 16px;"><span style="color: ' +
      mutedFg +
      '; font-size: 11px; font-weight: 600; text-transform: uppercase;">Primary intent</span><br><span style="color: ' +
      fg +
      '; font-size: 13px;">' +
      intentDisplay +
      "</span></td></tr>";
    var matchedKeywordsHtml =
      matchedKeywords.length > 0
        ? '<tr><td style="padding: 8px 0 16px;"><span style="color: ' +
          mutedFg +
          '; font-size: 11px; font-weight: 600; text-transform: uppercase;">Matched keywords</span><br>' +
          matchedKeywords
            .map(function (k) {
              return (
                '<span style="display: inline-block; padding: 4px 8px; margin: 2px 4px 2px 0; background-color: ' +
                muted +
                "; color: " +
                fg +
                "; font-size: 12px; border-radius: 4px; border: 1px solid " +
                border +
                ';">' +
                k +
                "</span>"
              );
            })
            .join("") +
          "</td></tr>"
        : "";
    return [
      '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>New Lead Ready</title></head><body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, sans-serif; background-color: #fafafa;">',
      '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #fafafa; padding: 32px 16px;"><tr><td align="center">',
      '<table width="560" cellpadding="0" cellspacing="0" border="0" style="background-color: ' +
        bg +
        "; border-radius: 8px; border: 1px solid " +
        border +
        '; overflow: hidden;">',
      '<tr><td style="padding: 24px 32px; background-color: ' +
        primary +
        "; border-bottom: 1px solid " +
        border +
        ';">',
      '<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td><span style="font-size: 24px; line-height: 1;">🎯</span><h1 style="display: inline-block; margin: 0 0 0 10px; color: ' +
        primaryFg +
        '; font-size: 20px; font-weight: 600; vertical-align: middle;">New Lead Ready</h1></td></tr>',
      '<tr><td style="padding-top: 6px;"><p style="margin: 0; color: ' +
        primaryFg +
        '; opacity: 0.9; font-size: 14px;">A new lead is waiting for you</p></td></tr></table></td></tr>',
      '<tr><td style="padding: 28px 32px;">',
      '<div style="margin-bottom: 16px; padding: 16px; background-color: ' +
        muted +
        "; border-radius: 8px; border: 1px solid " +
        border +
        ';">',
      '<p style="margin: 0 0 8px; color: ' +
        mutedFg +
        '; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">💡 Lead</p>',
      '<p style="margin: 0; color: ' +
        fg +
        '; font-size: 17px; font-weight: 600; line-height: 1.4;">' +
        title +
        "</p>",
      subredditBadge
        ? '<p style="margin: 10px 0 0;">' + subredditBadge + "</p>"
        : "",
      "</div>",
      '<table width="100%" cellpadding="0" cellspacing="0" border="0"><tbody>' +
        metaRowsHtml +
        matchedKeywordsHtml +
        "</tbody></table>",
      '<table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding: 20px 0 12px;">',
      '<a href="' +
        dashboardUrl +
        '" style="display: inline-block; padding: 12px 24px; background-color: ' +
        primary +
        "; color: " +
        primaryFg +
        "; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 15px; border: 1px solid " +
        primary +
        ';">📊 View on LeadRabbit</a>',
      "</td></tr></table>",
      "</td></tr>",
      '<tr><td style="padding: 16px 32px; background-color: ' +
        muted +
        "; border-top: 1px solid " +
        border +
        '; text-align: center;">',
      '<p style="margin: 0; color: ' +
        mutedFg +
        "; font-size: 12px;\">You're receiving this because you enabled email notifications in Reddit Lead Gen.</p>",
      "</td></tr></table></td></tr></table></body></html>",
    ].join("");
  }

  // Fallback: full-detail email when dashboardUrl is not set (e.g. test)
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Lead Ready</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f5f5f5;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f5f5f5; padding: 20px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <tr>
            <td style="padding: 30px 30px 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">New Lead Ready</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 30px;">
              <h2 style="margin: 0 0 20px; color: #1a1a1a; font-size: 20px; font-weight: 600;">${title}</h2>
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 20px;">
                <tr>
                  <td style="padding: 12px; background-color: #f8f9fa; border-radius: 4px;">
                    <div style="color: #6c757d; font-size: 12px; font-weight: 600; text-transform: uppercase; margin-bottom: 4px;">Subreddit</div>
                    <div style="color: #1a1a1a; font-size: 16px; font-weight: 500;">r/${subreddit}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 30px; background-color: #f8f9fa; border-radius: 0 0 8px 8px; text-align: center;">
              <p style="margin: 0; color: #6c757d; font-size: 13px;">You're receiving this because you enabled email notifications in Reddit Lead Gen.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

/**
 * Send email via Resend API with retry and exponential backoff for 429/5xx.
 * @param {string} apiKey - Resend API key
 * @param {string} toEmail - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} htmlContent - HTML email content
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {boolean|{success: boolean, error: string}} True if successful; on failure { success: false, error: string } with details
 */
function sendResendEmail(
  apiKey,
  toEmail,
  subject,
  htmlContent,
  debugLogs = null,
) {
  // Fixed delay before each email notification to avoid sending bursts too fast.
  // Does NOT affect Slack/Discord; only runs for Resend email calls.
  try {
    Utilities.sleep(2000); // 2 seconds
  } catch (e) {
    // If sleep fails for any reason, continue without blocking email send.
  }

  var maxAttempts = 4;
  var baseDelayMs = 1000; // minimum 1 second between retry attempts
  var maxDelayMs = 8000;

  function buildResendError(statusCode, responseText) {
    try {
      var parsed = JSON.parse(responseText);
      var msg =
        (parsed && parsed.message) ||
        (parsed && parsed.error && parsed.error.message) ||
        (parsed &&
          parsed.error &&
          typeof parsed.error === "string" &&
          parsed.error) ||
        null;
      if (msg) return "Resend: " + msg;
    } catch (e) {
      // ignore
    }
    return (
      "Resend API error " +
      statusCode +
      (responseText ? ": " + responseText.substring(0, 200) : "")
    );
  }

  var payload = {
    from: "LeadRabbit <notification@tryleadrabbit.com>",
    to: [toEmail],
    subject: subject,
    html: htmlContent,
  };

  for (var attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      var response = UrlFetchApp.fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      });

      var statusCode = response.getResponseCode();
      var responseText = response.getContentText();

      if (statusCode >= 200 && statusCode < 300) {
        try {
          var result = JSON.parse(responseText);
          logWithDebug(
            "Resend API success (attempt " +
              attempt +
              "): " +
              JSON.stringify(result),
            debugLogs,
          );
        } catch (e) {
          logWithDebug(
            "Resend API success (attempt " +
              attempt +
              ") but JSON parse failed: " +
              e.message,
            debugLogs,
          );
        }
        return true;
      }

      var isQuotaError = false;
      try {
        var parsed = JSON.parse(responseText);
        if (
          parsed &&
          parsed.error &&
          (parsed.error.type === "daily_quota_exceeded" ||
            parsed.error.type === "monthly_quota_exceeded")
        ) {
          isQuotaError = true;
        }
      } catch (e2) {
        // ignore
      }

      var isRateOrServerError =
        statusCode === 429 || (statusCode >= 500 && statusCode < 600);

      if (isQuotaError || !isRateOrServerError || attempt === maxAttempts) {
        var errMsg = buildResendError(statusCode, responseText);
        logWithDebug(
          "ERROR: Resend API returned " + statusCode + " on attempt " + attempt,
          debugLogs,
        );
        logWithDebug("Response: " + responseText, debugLogs);
        if (isQuotaError) {
          logWithDebug(
            "Resend quota exceeded (daily/monthly). Not retrying.",
            debugLogs,
          );
        }
        return { success: false, error: errMsg };
      }

      var headers = response.getHeaders ? response.getHeaders() : {};
      var retryAfterHeader =
        headers["retry-after"] || headers["Retry-After"] || null;
      var delayMs;

      if (retryAfterHeader) {
        var retrySeconds = parseFloat(retryAfterHeader);
        if (isNaN(retrySeconds) || retrySeconds < 0) {
          retrySeconds = 1;
        }
        delayMs = retrySeconds * 1000;
      } else {
        delayMs = baseDelayMs * Math.pow(2, attempt - 1);
      }

      var jitterMs = Math.floor(Math.random() * 250);
      delayMs = Math.min(delayMs + jitterMs, maxDelayMs);

      logWithDebug(
        "Resend rate/server error (status " +
          statusCode +
          ") on attempt " +
          attempt +
          ". Waiting " +
          delayMs +
          " ms before retry.",
        debugLogs,
      );

      Utilities.sleep(delayMs);
    } catch (error) {
      logWithDebug(
        "ERROR sending Resend email on attempt " +
          attempt +
          ": " +
          error.message,
        debugLogs,
      );

      if (attempt === maxAttempts) {
        logWithDebug("No more attempts left. Giving up.", debugLogs);
        return { success: false, error: "Resend: " + error.message };
      }

      var retryDelayMs = Math.min(
        baseDelayMs * Math.pow(2, attempt - 1),
        maxDelayMs,
      );
      var jitter = Math.floor(Math.random() * 250);
      retryDelayMs += jitter;

      logWithDebug(
        "Transient error; waiting " +
          retryDelayMs +
          " ms before retry attempt " +
          (attempt + 1),
        debugLogs,
      );
      Utilities.sleep(retryDelayMs);
    }
  }

  return {
    success: false,
    error: "Resend: Failed after " + maxAttempts + " attempts",
  };
}

/**
 * Test function to verify Resend connection
 * Run this manually from the Apps Script editor to test your Resend integration
 *
 * Instructions:
 * 1. Set RESEND_API_KEY in Script Properties (File > Project Settings > Script Properties)
 * 2. Update the TEST_EMAIL below to your email address
 * 3. Click Run > testResendConnection
 * 4. Check the Execution log (View > Logs) for results
 * 5. Check your email inbox
 */
function testResendConnection() {
  const TEST_EMAIL = "your-email@example.com"; // Set to your email when running Run > testResendConnection from editor

  logToSheet("=== RESEND CONNECTION TEST STARTED ===");
  Logger.log("=== RESEND CONNECTION TEST STARTED ===");

  try {
    // Get API key from Script Properties
    const props = PropertiesService.getScriptProperties();
    const resendApiKey = props.getProperty("RESEND_API_KEY");

    if (!resendApiKey) {
      const errorMsg = "ERROR: RESEND_API_KEY not found in Script Properties";
      logToSheet(errorMsg);
      Logger.log(errorMsg);
      Logger.log(
        "Please set RESEND_API_KEY in: File > Project Settings > Script Properties",
      );
      return;
    }

    logToSheet("✓ RESEND_API_KEY found");
    Logger.log("✓ RESEND_API_KEY found");

    // Build test email
    const testSubject = "🧪 Test Email from Reddit Lead Gen";
    const testHtml = buildLeadEmailHtml(
      "Test Lead: How to grow my SaaS business?",
      "Entrepreneur",
      "https://www.reddit.com/r/Entrepreneur/comments/test",
      85,
      "question_intent",
      "https://www.reddit.com/r/Entrepreneur/comments/test",
      ["growth", "saas"],
      ["keyword1", "keyword2"],
    );

    logToSheet(`Sending test email to: ${TEST_EMAIL}`);
    Logger.log(`Sending test email to: ${TEST_EMAIL}`);

    // Send test email
    const result = sendResendEmail(
      resendApiKey,
      TEST_EMAIL,
      testSubject,
      testHtml,
    );

    if (result === true) {
      const successMsg = "✓ TEST EMAIL SENT SUCCESSFULLY! Check your inbox.";
      logToSheet(successMsg);
      Logger.log(successMsg);
    } else {
      const errDetail =
        result && typeof result === "object" && result.error
          ? result.error
          : "Unknown error";
      const failMsg = "✗ TEST EMAIL FAILED. " + errDetail;
      logToSheet(failMsg);
      Logger.log(failMsg);
    }
  } catch (error) {
    const errorMsg = `FATAL ERROR: ${error.message}`;
    logToSheet(errorMsg);
    Logger.log(errorMsg);
    Logger.log(error.stack);
  }

  logToSheet("=== RESEND CONNECTION TEST COMPLETED ===");
  Logger.log("=== RESEND CONNECTION TEST COMPLETED ===");
}

// ============================================================================
// MANUAL WEBHOOK TESTS (run directly from GAS editor)
// ============================================================================
// These functions are meant to be run via the Apps Script editor "Run" button.
// They print detailed logs to the Execution Log (View > Logs / Executions).
//
// Usage (dynamic, multi-tenant - no Script Properties needed):
// - manualTestSlackWebhook("https://hooks.slack.com/services/YOUR/WEBHOOK/URL")
// - manualTestDiscordWebhook("https://discord.com/api/webhooks/YOUR/WEBHOOK/URL")
//
// Example:
//   manualTestSlackWebhook("https://hooks.slack.com/services/YOUR_TEAM_ID/YOUR_CHANNEL_ID/your-webhook-token")
//   manualTestDiscordWebhook("https://discord.com/api/webhooks/YOUR_WEBHOOK_ID/your-webhook-token")

/**
 * Internal helper that runs a manual webhook test and prints detailed logs.
 * NOTE: This does not send logs to Discord and does not write to Sheets.
 * It only prints to the GAS Execution Log for easy debugging.
 * @param {"slack"|"discord"} type
 * @param {string} webhookUrl - The webhook URL to test (dynamic, multi-tenant)
 */
function runManualWebhookTest_(type, webhookUrl) {
  const debugLogs = [];
  const startedAt = new Date();
  let timestampStr;
  try {
    timestampStr = formatTimestamp(startedAt);
  } catch (e) {
    timestampStr = formatTimestampForLog(startedAt);
  }

  // Header
  Logger.log("============================================================");
  Logger.log(`[MANUAL TEST] Worker 3 webhook test started (${timestampStr})`);
  Logger.log(`[MANUAL TEST] type=${type}`);
  Logger.log(
    `[MANUAL TEST] webhookUrl=${(webhookUrl || "").substring(0, 50)}...`,
  );
  Logger.log("============================================================");

  try {
    const url = (webhookUrl || "").trim();
    logInfo("Manual test — webhook URL provided: " + !!url, debugLogs);

    if (!url) {
      Logger.log(`[MANUAL TEST] ERROR: Missing webhookUrl parameter`);
      Logger.log(
        `[MANUAL TEST] Usage: manualTestSlackWebhook("https://hooks.slack.com/...")`,
      );
      Logger.log(
        `[MANUAL TEST] Usage: manualTestDiscordWebhook("https://discord.com/api/webhooks/...")`,
      );
      return;
    }

    if (type === "slack") {
      const result = runWebhookTestForUrl_("slack", url, debugLogs);
      Logger.log(
        `[MANUAL TEST] Slack send result: ${
          result && result.success ? "SUCCESS" : "FAILED"
        }`,
      );
      if (result && result.success !== true) {
        Logger.log(
          `[MANUAL TEST] Slack error: ${(result && result.error) || ""}`,
        );
      }
    } else if (type === "discord") {
      const result = runWebhookTestForUrl_("discord", url, debugLogs);
      Logger.log(
        `[MANUAL TEST] Discord send result: ${
          result && result.success ? "SUCCESS" : "FAILED"
        }`,
      );
      if (result && result.success !== true) {
        Logger.log(
          `[MANUAL TEST] Discord error: ${(result && result.error) || ""}`,
        );
      }
    } else {
      Logger.log(`[MANUAL TEST] ERROR: Unsupported type: ${type}`);
      return;
    }

    // Print detailed debug logs at the end (easy to copy/paste)
    Logger.log("------------------------------------------------------------");
    Logger.log("[MANUAL TEST] Detailed debug logs:");
    if (debugLogs.length === 0) {
      Logger.log("(no debug logs captured)");
    } else {
      for (var i = 0; i < debugLogs.length; i++) {
        Logger.log(" - " + debugLogs[i]);
      }
    }
    Logger.log("------------------------------------------------------------");
    Logger.log("[MANUAL TEST] Completed.");
  } catch (error) {
    Logger.log(`[MANUAL TEST] FATAL ERROR: ${error.message}`);
    if (error && error.stack) Logger.log(error.stack);
  }
}

/**
 * Run > manualTestSlackWebhook("https://hooks.slack.com/services/YOUR/WEBHOOK/URL")
 * Sends a Slack test message to the provided webhook URL (dynamic, multi-tenant).
 *
 * Example:
 *   manualTestSlackWebhook("https://hooks.slack.com/services/YOUR_TEAM_ID/YOUR_CHANNEL_ID/your-webhook-token")
 *
 * @param {string} webhookUrl - Your Slack webhook URL
 */
function manualTestSlackWebhook(webhookUrl) {
  if (!webhookUrl) {
    Logger.log("[MANUAL TEST] ERROR: webhookUrl parameter is required");
    Logger.log(
      '[MANUAL TEST] Usage: manualTestSlackWebhook("https://hooks.slack.com/services/...")',
    );
    return;
  }
  runManualWebhookTest_("slack", webhookUrl);
}

/**
 * Run > manualTestDiscordWebhook("https://discord.com/api/webhooks/YOUR/WEBHOOK/URL")
 * Sends a Discord test message to the provided webhook URL (dynamic, multi-tenant).
 *
 * Example:
 *   manualTestDiscordWebhook("https://discord.com/api/webhooks/YOUR_WEBHOOK_ID/your-webhook-token")
 *
 * @param {string} webhookUrl - Your Discord webhook URL
 */
function manualTestDiscordWebhook(webhookUrl) {
  if (!webhookUrl) {
    Logger.log("[MANUAL TEST] ERROR: webhookUrl parameter is required");
    Logger.log(
      '[MANUAL TEST] Usage: manualTestDiscordWebhook("https://discord.com/api/webhooks/...")',
    );
    return;
  }
  runManualWebhookTest_("discord", webhookUrl);
}
