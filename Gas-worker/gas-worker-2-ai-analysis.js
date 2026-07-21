/**
 * Worker 2: The Brain - Google Apps Script
 *
 * Two-Stage AI Sales Intelligent Filter
 *
 * This script receives webhooks from Supabase when new leads are inserted,
 * then uses OpenRouter (Gemini) to analyze and score leads for sales opportunities.
 *
 * Configuration (set via PropertiesService):
 * - SUPABASE_URL: Your Supabase project URL
 * - SUPABASE_KEY: Supabase Service Role key (required to bypass RLS)
 * - OPENROUTER_API_KEY: Your OpenRouter API key (https://openrouter.ai/keys)
 *
 * Deployment:
 * 1. Deploy as Web App: Publish > Deploy as web app
 * 2. Set "Execute as: Me" and "Who has access: Anyone"
 * 3. Copy the web app URL
 * 4. Use this URL in Supabase Database Webhooks (INSERT trigger on leads table)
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
 *    - Name it something like "Worker 2 Logs" or "Webhook Logs"
 *
 * 2. GET YOUR SHEET ID:
 *    - Open your Google Sheet
 *    - Look at the URL in your browser
 *    - The URL will look like: https://docs.google.com/spreadsheets/d/SHEET_ID_HERE/edit
 *    - Copy the SHEET_ID_HERE part (it's a long string of letters and numbers)
 *    - Example: If URL is https://docs.google.com/spreadsheets/d/1a2b3c4d5e6f7g8h9i0j/edit
 *               Then your Sheet ID is: 1a2b3c4d5e6f7g8h9i0j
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
 * 5. FOR WEB APP (WEBHOOK) LOGGING - Auto-configured when you run from editor:
 *    - When the script runs as a Web App (e.g. doPost from webhooks), there is no "active"
 *      spreadsheet, so we need an explicit Sheet ID.
 *    - GOOD NEWS: The script will AUTO-SAVE the bound spreadsheet ID when you run it from
 *      the editor (e.g. run testSheetLogging() once). No manual setup needed!
 *    - If auto-save doesn't work, manually set: File > Project properties > Script properties
 *      Add property: Name = LOG_SHEET_ID, Value = your Sheet ID (from step 2)
 *    - Example: LOG_SHEET_ID = 1a2b3c4d5e6f7g8h9i0j
 *
 * 6. GRANT PERMISSIONS:
 *    - When you first run the script, Google will ask for permission to access your Sheet
 *    - Click "Review Permissions" and allow access
 *    - This only needs to be done once
 *
 * 7. TEST IT:
 *    - After setup, trigger your webhook and check the "Logs" sheet tab
 *    - You should see new rows appearing with timestamps and log messages
 *
 * TROUBLESHOOTING:
 * - If logs don't appear when webhooks run: Run testSheetLogging() once from the editor to
 *   auto-save the Sheet ID, or manually set LOG_SHEET_ID in Script properties (step 5).
 * - If logs don't appear, check that the Sheet ID is correct
 * - Make sure the sheet tab is named exactly "Logs" (case-sensitive)
 * - Ensure the script has permission to access the sheet
 * - The script will silently fail if it can't write to the sheet (won't break your webhook)
 */

/**
 * ============================================================================
 * AI MODEL CONFIGURATION
 * ============================================================================
 *
 * Centralized configuration for all AI models used in this worker.
 * Gas Worker 2 uses google/gemini-3-flash-preview for Stage 1 + Stage 2 (OpenRouter model IDs).
 */

// Stage 1: Binary Relevance Filter
// Used to quickly determine if a Reddit post has any potential for sales/marketing/feedback
// Low max_tokens (10) for binary Yes/No responses. OpenRouter model ID.
const AI_MODEL_STAGE1_BINARY_RELEVANCE = "google/gemini-3-flash-preview";
const AI_MAX_TOKENS_STAGE1_BINARY_RELEVANCE = 10;
const AI_TEMPERATURE_STAGE1_BINARY_RELEVANCE = 0.7;
/**
 * To control API costs in Stage 1 (the cheap \"wide net\" Yes/No filter),
 * we only send the first N characters of the Reddit body text.
 * Title is always sent in full; Stage 2 still sees the full body.
 */
const AI_MAX_STAGE1_BODY_CHARS = 1000;

// Stage 2: Sales Intelligence Generation
// Used to generate detailed analysis, scoring, and reply drafts for relevant leads
// Higher max_tokens (5000) for structured JSON responses. OpenRouter model ID.
// DeepSeek V4 Flash may use completion budget on hidden reasoning before JSON;
// 500 was truncating mid-JSON (finish_reason length). 5000 gives headroom.
const AI_MODEL_STAGE2_SALES_INTELLIGENCE = "deepseek/deepseek-v4-flash";
const AI_MAX_TOKENS_STAGE2_SALES_INTELLIGENCE = 5000;
const AI_TEMPERATURE_STAGE2_SALES_INTELLIGENCE = 0.7;

/**
 * ============================================================================
 * END AI MODEL CONFIGURATION
 * ============================================================================
 */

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
      // Get stack trace to identify where it's being called from
      const stack = new Error().stack;
      const caller = stack ? stack.split("\n")[2] : "unknown";
      Logger.log("logToSheet: Warning - called with undefined/null message");
      Logger.log("Called from: " + caller);
      message = "[No message provided - check Execution log for caller]";
    }

    // Prefer active spreadsheet (works when run from editor or with sheet open).
    // When triggered by web app (e.g. doPost webhook), getActiveSpreadsheet() is null,
    // so fall back to openById(LOG_SHEET_ID) from Script properties.
    let spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

    if (spreadsheet) {
      // We have an active spreadsheet (running from editor or with sheet open).
      // Auto-save the ID to Script Properties so web app runs can use it.
      const currentSheetId = spreadsheet.getId();
      const savedSheetId =
        PropertiesService.getScriptProperties().getProperty("LOG_SHEET_ID");

      // Only save if not already set (to avoid overwriting user's manual setting)
      if (!savedSheetId || savedSheetId !== currentSheetId) {
        PropertiesService.getScriptProperties().setProperty(
          "LOG_SHEET_ID",
          currentSheetId,
        );
        Logger.log(
          "logToSheet: Auto-saved bound spreadsheet ID to Script Properties for web app logging",
        );
      }
    } else {
      // No active spreadsheet (web app/webhook context) - use saved ID from Script Properties
      const sheetId =
        PropertiesService.getScriptProperties().getProperty("LOG_SHEET_ID");
      if (sheetId && sheetId.trim()) {
        try {
          spreadsheet = SpreadsheetApp.openById(sheetId.trim());
        } catch (openError) {
          Logger.log(
            "logToSheet: openById failed - " +
              openError.message +
              " (check LOG_SHEET_ID in Script properties)",
          );
          return;
        }
      } else {
        Logger.log(
          "logToSheet: No active spreadsheet and no LOG_SHEET_ID in Script properties. " +
            "Run the script once from the editor (e.g. testSheetLogging()) to auto-save the ID, " +
            "or manually set LOG_SHEET_ID in Script Properties (File > Project properties > Script properties)",
        );
        return;
      }
    }

    // Get or create the 'Logs' sheet
    let sheet = spreadsheet.getSheetByName("Logs");
    if (!sheet) {
      try {
        // Create the sheet if it doesn't exist
        sheet = spreadsheet.insertSheet("Logs");
        // Add header row
        sheet.getRange(1, 1, 1, 2).setValues([["Timestamp", "Message"]]);
        // Make header row bold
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

      // Ensure messageText is not empty
      if (!messageText || messageText.trim() === "") {
        messageText = "[Empty message]";
      }
    } catch (formatError) {
      messageText = "[Error formatting message: " + formatError.message + "]";
    }

    // Create timestamp (use inline function to ensure it's available)
    let timestamp;
    try {
      timestamp = formatTimestampForLog(new Date());
    } catch (timeError) {
      timestamp = new Date().toISOString();
    }

    // Append the log entry
    try {
      sheet.appendRow([timestamp, messageText]);
      // Also log to Logger for verification
      Logger.log(
        "logToSheet: Successfully logged - " + messageText.substring(0, 50),
      );
    } catch (appendError) {
      Logger.log("logToSheet: Failed to append row - " + appendError.message);
      Logger.log("Error details: " + appendError.stack);
    }
  } catch (error) {
    // Log error to Logger (visible in Apps Script execution log)
    // But don't break the webhook - logging is optional
    try {
      Logger.log("ERROR in logToSheet: " + error.message);
      Logger.log("Stack: " + error.stack);
      Logger.log("Error type: " + (error.name || "Unknown"));
    } catch (e) {
      // If even Logger fails, we can't do anything
      // This should never happen, but just in case
    }
  }
}

/**
 * Get or create the TokenUsage sheet used for AI (OpenRouter) token logging.
 * Reuses the same spreadsheet resolution logic as logToSheet/logSessionMarker.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet|null}
 */
function getTokenUsageSheet() {
  try {
    // Try active spreadsheet first (editor/manual runs)
    let spreadsheet = null;
    try {
      spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    } catch (e) {
      spreadsheet = null;
    }

    if (!spreadsheet) {
      // Fallback for web app/webhook runs – use LOG_SHEET_ID from Script Properties
      const props = PropertiesService.getScriptProperties();
      const sheetId = (props.getProperty("LOG_SHEET_ID") || "").trim();
      if (!sheetId) {
        // Logging is optional; if we cannot resolve a spreadsheet, just skip.
        return null;
      }
      try {
        spreadsheet = SpreadsheetApp.openById(sheetId);
      } catch (openError) {
        try {
          Logger.log(
            "getTokenUsageSheet: openById failed - " +
              openError.message +
              " (check LOG_SHEET_ID in Script properties)",
          );
        } catch (e) {
          // ignore
        }
        return null;
      }
    }

    // Get or create the 'TokenUsage' sheet
    let sheet = spreadsheet.getSheetByName("TokenUsage");
    if (!sheet) {
      try {
        sheet = spreadsheet.insertSheet("TokenUsage");
        // Header row – must match the plan's column order
        const headers = [
          "Timestamp",
          "Stage",
          "Model",
          "Prompt_Tokens",
          "Completion_Tokens",
          "Total_Tokens",
          "Max_Tokens_Requested",
          "Temperature",
          "Lead_ID",
          "Alert_ID",
          "User_ID",
          "Title_Length",
          "Body_Length",
          "Product_Description_Length",
          "Request_ID",
          "Error",
        ];
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
      } catch (createError) {
        try {
          Logger.log(
            "getTokenUsageSheet: Failed to create TokenUsage sheet - " +
              createError.message,
          );
        } catch (e) {
          // ignore
        }
        return null;
      }
    }

    return sheet;
  } catch (error) {
    try {
      Logger.log("getTokenUsageSheet error: " + error.message);
    } catch (e) {
      // ignore
    }
    return null;
  }
}

/**
 * Log a single AI (OpenRouter) token usage entry to the TokenUsage sheet.
 * This is best-effort only and must never break the webhook flow.
 * @param {Object} entry - Token usage metadata
 * @param {Array|null} debugLogs - Optional debug logs array
 */
function logTokenUsage(entry, debugLogs = null) {
  try {
    const sheet = getTokenUsageSheet();
    if (!sheet) {
      // Nothing we can do if sheet isn't available; logging is optional.
      return;
    }

    // Timestamp for this log entry
    let timestamp;
    try {
      timestamp = formatTimestampForLog(new Date());
    } catch (e) {
      timestamp = new Date().toISOString().replace("T", " ").substring(0, 19);
    }

    const row = [
      timestamp,
      entry && entry.stage ? String(entry.stage) : "",
      entry && entry.model ? String(entry.model) : "",
      entry && typeof entry.promptTokens === "number" ? entry.promptTokens : 0,
      entry && typeof entry.completionTokens === "number"
        ? entry.completionTokens
        : 0,
      entry && typeof entry.totalTokens === "number" ? entry.totalTokens : 0,
      entry && typeof entry.maxTokens === "number" ? entry.maxTokens : 0,
      entry && typeof entry.temperature === "number" ? entry.temperature : "",
      entry && entry.leadId ? String(entry.leadId) : "",
      entry && entry.alertId ? String(entry.alertId) : "",
      entry && entry.userId ? String(entry.userId) : "",
      entry && typeof entry.titleLength === "number" ? entry.titleLength : 0,
      entry && typeof entry.bodyLength === "number" ? entry.bodyLength : 0,
      entry && typeof entry.productDescriptionLength === "number"
        ? entry.productDescriptionLength
        : 0,
      entry && entry.requestId ? String(entry.requestId) : "",
      entry && entry.errorMessage ? String(entry.errorMessage) : "",
    ];

    sheet.appendRow(row);

    // Optional short debug log for quick inspection
    try {
      const msg =
        "TOKEN_USAGE " +
        "stage=" +
        (entry && entry.stage ? entry.stage : "") +
        " model=" +
        (entry && entry.model ? entry.model : "") +
        " prompt=" +
        (entry && typeof entry.promptTokens === "number"
          ? entry.promptTokens
          : 0) +
        " completion=" +
        (entry && typeof entry.completionTokens === "number"
          ? entry.completionTokens
          : 0) +
        " total=" +
        (entry && typeof entry.totalTokens === "number"
          ? entry.totalTokens
          : 0);
      logWithDebug(msg, debugLogs);
    } catch (e) {
      // ignore debug logging failures
    }
  } catch (error) {
    try {
      logWithDebug(
        "ERROR in logTokenUsage: " +
          (error && error.message ? error.message : String(error)),
        debugLogs,
      );
    } catch (e) {
      // ignore
    }
  }
}

/**
 * Log a colored session marker row to the Logs sheet to visually separate
 * each execution run (header/footer).
 *
 * @param {"start"|"end"} type - "start" for header (blue), "end" for footer (red)
 */
function logSessionMarker(type) {
  try {
    // Resolve spreadsheet: prefer active (editor/manual), else LOG_SHEET_ID (webhook).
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
        // Logging is optional – if sheet ID is missing, just skip marker.
        return;
      }
      try {
        spreadsheet = SpreadsheetApp.openById(sheetId);
      } catch (openError) {
        Logger.log(
          "logSessionMarker: openById failed - " +
            openError.message +
            " (check LOG_SHEET_ID in Script properties)",
        );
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
      } catch (createError) {
        Logger.log(
          "logSessionMarker: Failed to create Logs sheet - " +
            createError.message,
        );
        return;
      }
    }

    // Timestamp
    let timestamp;
    try {
      timestamp = formatTimestampForLog(new Date());
    } catch (e) {
      timestamp = new Date().toISOString().replace("T", " ").substring(0, 19);
    }

    // Message + color based on type
    let message;
    let color;
    if (type === "start") {
      message = "--- EXECUTION STARTED ---";
      color = "#cfe2ff"; // pale blue
    } else if (type === "end") {
      message = "--- EXECUTION COMPLETED ---";
      color = "#f8d7da"; // light red
    } else {
      message = "--- EXECUTION ---";
      color = "#e2e3e5"; // neutral gray
    }

    const nextRow = sheet.getLastRow() + 1;
    const range = sheet.getRange(nextRow, 1, 1, 2);
    range.setValues([[timestamp, message]]);
    range.setBackground(color);
  } catch (error) {
    try {
      Logger.log("logSessionMarker error: " + error.message);
    } catch (e) {
      // ignore
    }
  }
}

/**
 * ============================================================================
 * DEBUGGING FEATURES
 * ============================================================================
 *
 * 1. TEST doGet() ENDPOINT:
 *    - Visit your web app URL in a browser (GET request)
 *    - You should see a JSON response confirming the web app is accessible
 *    - This helps verify your web app deployment is working
 *
 * 2. MANUAL TEST FUNCTION:
 *    - In Google Apps Script editor, select "testSheetLogging" from the function dropdown
 *    - Click "Run" to execute it manually
 *    - Check your Google Sheet "Logs" tab to see test messages
 *    - This verifies sheet logging works independently
 *
 * 3. VIEW DEBUG LOGS IN SUPABASE:
 *    - When webhooks are triggered, check Supabase webhook logs
 *    - Each response includes a "debug_logs" array with all log messages
 *    - This lets you see logs even if Google Sheets logging fails
 *    - Go to: Supabase Dashboard > Database > Webhooks > View Logs
 */

/**
 * Dual logging function - logs to both sheet and debug array
 * @param {string|Object} message - The message to log (string or object)
 * @param {Array} debugLogs - Array to store debug logs for response (optional)
 */
function logWithDebug(message, debugLogs = null) {
  // Ensure message is not undefined/null before logging
  if (message === undefined || message === null) {
    message = "[logWithDebug called with undefined/null]";
  }

  // Log to Google Sheet (existing functionality)
  logToSheet(message);

  // Also add to debug array for response if provided
  if (debugLogs && Array.isArray(debugLogs)) {
    // Format message for debug array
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
 * Manual test function for sheet logging
 * Run this manually in the Google Apps Script editor to test logging
 * Select "testSheetLogging" from the function dropdown and click "Run"
 * Check both the "Logs" sheet tab AND the Execution log (View > Execution log)
 */
function testSheetLogging() {
  Logger.log("=== Starting testSheetLogging ===");

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      Logger.log("ERROR: No active spreadsheet!");
      return "ERROR: Script is not bound to a spreadsheet. Create the script from within a Google Sheet.";
    }
    Logger.log("Spreadsheet found: " + ss.getName());

    logToSheet("=== MANUAL TEST ===");
    logToSheet("Test message 1: Sheet logging is working!");
    logToSheet("Test message 2: Timestamp formatting works");
    logToSheet("Test message 3: Object logging test");
    logToSheet({ test: "object", number: 123, boolean: true });
    logToSheet("=== MANUAL TEST COMPLETE ===");
    logToSheet(
      "If you see these messages in your Google Sheet 'Logs' tab, logging is working correctly!",
    );

    Logger.log("=== testSheetLogging completed ===");
    Logger.log(
      "Check the 'Logs' sheet tab in your spreadsheet for the test messages.",
    );
    return "Test completed! Check the 'Logs' sheet tab and Execution log.";
  } catch (e) {
    Logger.log("ERROR in testSheetLogging: " + e.message);
    Logger.log("Stack: " + e.stack);
    return "ERROR: " + e.message;
  }
}

/**
 * Force permission dialog for Google Sheets access
 * Run this manually to trigger the authorization popup
 * Select "forcePermission" from the function dropdown and click "Run"
 * This will prompt you to authorize Google Sheets access if not already granted
 */
function forcePermission() {
  try {
    // Container-bound script: Access the bound spreadsheet
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    Logger.log("✅ Successfully accessed sheet: " + ss.getName());
    Logger.log("✅ Permissions are granted!");

    // Test logging
    logToSheet("=== PERMISSION TEST ===");
    logToSheet("If you see this message, logging is working!");

    return "Success! Check the 'Logs' sheet tab for test messages.";
  } catch (e) {
    Logger.log("❌ Permission error: " + e.message);
    Logger.log("Stack: " + e.stack);
    return "Error: " + e.message;
  }
}

/**
 * Diagnostic function to test logging and identify issues
 * Run this manually to see what's wrong with logging
 */
function diagnoseLogging() {
  const results = [];

  try {
    // Test 1: Check if spreadsheet is accessible
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss) {
      results.push("✅ Spreadsheet accessible: " + ss.getName());
    } else {
      results.push("❌ No active spreadsheet found (script may be standalone)");
      return results.join("\n");
    }

    // Test 2: Check if Logs sheet exists
    let sheet = ss.getSheetByName("Logs");
    if (sheet) {
      results.push("✅ 'Logs' sheet exists");
    } else {
      results.push("⚠️ 'Logs' sheet does not exist - will be created");
    }

    // Test 3: Test formatTimestamp function
    try {
      const testTimestamp = formatTimestamp(new Date());
      results.push("✅ formatTimestamp works: " + testTimestamp);
    } catch (e) {
      results.push("❌ formatTimestamp error: " + e.message);
    }

    // Test 4: Try to write to sheet
    try {
      if (!sheet) {
        sheet = ss.insertSheet("Logs");
        sheet.getRange(1, 1, 1, 2).setValues([["Timestamp", "Message"]]);
        sheet.getRange(1, 1, 1, 2).setFontWeight("bold");
        results.push("✅ Created 'Logs' sheet");
      }

      const testRow = [formatTimestamp(new Date()), "Diagnostic test message"];
      sheet.appendRow(testRow);
      results.push("✅ Successfully wrote test row to sheet");
    } catch (e) {
      results.push("❌ Error writing to sheet: " + e.message);
      results.push("Stack: " + e.stack);
    }

    // Test 5: Test logToSheet function
    try {
      logToSheet("=== DIAGNOSTIC TEST ===");
      logToSheet({ test: "object", timestamp: new Date().toISOString() });
      results.push("✅ logToSheet function executed without errors");
    } catch (e) {
      results.push("❌ logToSheet error: " + e.message);
      results.push("Stack: " + e.stack);
    }
  } catch (e) {
    results.push("❌ Fatal error: " + e.message);
    results.push("Stack: " + e.stack);
  }

  const resultText = results.join("\n");
  Logger.log(resultText);
  return resultText;
}

/**
 * Webhook entry point - called by Supabase when a new lead is inserted
 * @param {Object} e - Event object from Google Apps Script web app
 */
function doPost(e) {
  // Initialize debug logs array for dual logging
  const debugLogs = [];
  const startTime = new Date();

  // Format timestamp safely
  let timestampStr;
  try {
    timestampStr = formatTimestamp(startTime);
  } catch (e) {
    timestampStr = formatTimestampForLog(startTime); // Fallback
  }

  // Visual header row in Logs sheet to mark the start of this execution run
  logSessionMarker("start");

  logWithDebug(
    `[${timestampStr}] Worker 2 (The Brain) - Webhook received`,
    debugLogs,
  );

  try {
    // Parse webhook payload
    let payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (parseError) {
      logWithDebug(
        `ERROR: Failed to parse webhook payload: ${parseError.message}`,
        debugLogs,
      );
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Invalid JSON payload",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Extract lead ID from webhook
    // Supabase webhook format: { type: 'INSERT', table: 'leads', record: {...} }
    const lead = payload.record || payload;
    const leadId = lead.id;

    if (!leadId) {
      logWithDebug(`ERROR: Missing lead ID in webhook payload`, debugLogs);
      logWithDebug(`Payload: ${JSON.stringify(payload)}`, debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing required field (id)",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (lead.is_power_search === true) {
      logWithDebug(`Skipped (Power Search lead): ${leadId}`, debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          message: "Skipped (Power Search lead)",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logWithDebug(`Processing lead: ${leadId}`, debugLogs);

    // Get configuration
    const config = getConfig(debugLogs);
    if (!config) {
      logWithDebug("ERROR: Configuration missing", debugLogs);
      // Cannot call updateLeadStatus without config (no DB connection)
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Configuration missing",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Step 1: Fetch lead details from database (title, body, alert_id)
    logWithDebug("Fetching lead details from database...", debugLogs);
    const leadDetails = fetchLeadDetails(config, leadId, debugLogs);
    if (!leadDetails) {
      logWithDebug("ERROR: Could not fetch lead details", debugLogs);
      updateLeadStatus(config, leadId, "error", "error", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Could not fetch lead details",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const title = leadDetails.title;
    const body = leadDetails.body;
    const alertId = leadDetails.alert_id;

    if (!title || !alertId) {
      logWithDebug(
        `ERROR: Missing required fields in lead (title: ${!!title}, alert_id: ${!!alertId})`,
        debugLogs,
      );
      updateLeadStatus(config, leadId, "error", "error", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Missing required fields in lead (title or alert_id)",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logWithDebug(`Title: ${title.substring(0, 50)}...`, debugLogs);
    logWithDebug(`Alert ID: ${alertId}`, debugLogs);

    // Step 2: Resolve user by fetching alert to get user_id
    logWithDebug("Resolving user from alert...", debugLogs);
    const userId = fetchUserIdFromAlert(config, alertId, debugLogs);
    if (!userId) {
      logWithDebug("ERROR: Could not resolve user from alert", debugLogs);
      updateLeadStatus(config, leadId, "error", "error", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Could not resolve user from alert",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logWithDebug(`User ID: ${userId}`, debugLogs);

    // Step 3: Fetch product description from project_settings using user_id
    logWithDebug(
      "Fetching product description from project_settings...",
      debugLogs,
    );
    const productDescription = fetchProductContext(config, userId, debugLogs);
    if (!productDescription) {
      logWithDebug("ERROR: Could not fetch product description", debugLogs);
      updateLeadStatus(config, leadId, "error", "error", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Could not fetch product description",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logWithDebug(
      `Product description: ${productDescription.substring(0, 100)}...`,
      debugLogs,
    );

    // Step 4: Lock the record by setting processing_status to 'processing'
    logWithDebug("Locking lead record...", debugLogs);
    const lockResult = updateLeadStatus(
      config,
      leadId,
      "processing",
      leadDetails.status || "new",
      debugLogs,
    );
    if (!lockResult) {
      logWithDebug("ERROR: Failed to lock lead record", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: "Failed to lock lead record",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Step 5: Stage 1 - Binary Relevance Filter
    logWithDebug("\n=== Stage 1: Binary Relevance Check ===", debugLogs);
    const stage1Result = stage1BinaryRelevance(
      config,
      title,
      body,
      productDescription,
      debugLogs,
      {
        leadId: leadId,
        alertId: alertId,
        userId: userId,
      },
    );

    if (!stage1Result.success) {
      logWithDebug(`ERROR in Stage 1: ${stage1Result.error}`, debugLogs);
      updateLeadStatus(config, leadId, "error", "error", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: stage1Result.error,
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    if (stage1Result.relevant === false) {
      logWithDebug("Stage 1 Result: NOT RELEVANT - Discarding lead", debugLogs);
      updateLeadStatus(config, leadId, "discarded", "discarded", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: true,
          stage: 1,
          result: "discarded",
          reason: "Not relevant",
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    logWithDebug("Stage 1 Result: RELEVANT - Proceeding to Stage 2", debugLogs);

    // Step 6: Stage 2 - Sales Intelligence Generation
    logWithDebug("\n=== Stage 2: Sales Intelligence Analysis ===", debugLogs);
    const stage2Result = stage2SalesIntelligence(
      config,
      title,
      body,
      productDescription,
      debugLogs,
      {
        leadId: leadId,
        alertId: alertId,
        userId: userId,
      },
    );

    if (!stage2Result.success) {
      logWithDebug(`ERROR in Stage 2: ${stage2Result.error}`, debugLogs);
      updateLeadStatus(config, leadId, "error", "error", debugLogs);
      logSessionMarker("end");
      return ContentService.createTextOutput(
        JSON.stringify({
          success: false,
          error: stage2Result.error,
          debug_logs: debugLogs,
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    }

    // Step 7: Update database with Stage 2 results (early exit vs full)
    const isNoise = stage2Result.isNoise === true;
    if (isNoise) {
      logWithDebug("Updating lead as filtered (noise)...", debugLogs);
      const updateResult = updateLeadAsFiltered(
        config,
        leadId,
        stage2Result.data,
        debugLogs,
      );
      if (!updateResult) {
        logWithDebug("ERROR: Failed to update lead as filtered", debugLogs);
        updateLeadStatus(config, leadId, "error", "error", debugLogs);
        logSessionMarker("end");
        return ContentService.createTextOutput(
          JSON.stringify({
            success: false,
            error: "Failed to update lead as filtered",
            debug_logs: debugLogs,
          }),
        ).setMimeType(ContentService.MimeType.JSON);
      }
    } else {
      logWithDebug("Updating lead with full analysis results...", debugLogs);
      const updateResult = updateLeadWithAnalysis(
        config,
        leadId,
        stage2Result.data,
        debugLogs,
      );
      if (!updateResult) {
        logWithDebug("ERROR: Failed to update lead with analysis", debugLogs);
        updateLeadStatus(config, leadId, "error", "error", debugLogs);
        logSessionMarker("end");
        return ContentService.createTextOutput(
          JSON.stringify({
            success: false,
            error: "Failed to update lead",
            debug_logs: debugLogs,
          }),
        ).setMimeType(ContentService.MimeType.JSON);
      }
    }

    const endTime = new Date();
    const duration = (endTime - startTime) / 1000;

    // Format end timestamp safely
    let endTimestampStr;
    try {
      endTimestampStr = formatTimestamp(endTime);
    } catch (e) {
      endTimestampStr = formatTimestampForLog(endTime);
    }

    logWithDebug(
      `\n[${endTimestampStr}] Worker 2 completed successfully`,
      debugLogs,
    );
    logWithDebug(`Duration: ${duration.toFixed(2)}s`, debugLogs);
    logWithDebug(`Lead ${leadId} is now ready for review`, debugLogs);

    // Footer marker to visually close this execution block in the Logs sheet
    logSessionMarker("end");

    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        stage: 2,
        result: "ready",
        leadId: leadId,
        debug_logs: debugLogs,
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    logWithDebug(`FATAL ERROR: ${error.message}`, debugLogs);
    logWithDebug(error.stack, debugLogs);

    // Try to set error status if we have the lead ID
    try {
      const config = getConfig(debugLogs);
      if (config && e.postData) {
        const payload = JSON.parse(e.postData.contents);
        const lead = payload.record || payload;
        if (lead.id) {
          updateLeadStatus(config, lead.id, "error", "error", debugLogs);
        }
      }
    } catch (e) {
      // Ignore errors in error handling
    }

    // Footer marker even on unhandled fatal errors
    logSessionMarker("end");

    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        error: error.message,
        debug_logs: debugLogs,
      }),
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Get configuration from Script Properties
 *
 * Reads from Google Apps Script Properties (set in File > Project Settings > Script Properties):
 * - SUPABASE_URL: Your Supabase project URL (e.g., https://xxxxx.supabase.co)
 * - SUPABASE_KEY: Your Supabase Service Role key (JWT token)
 * - OPENROUTER_API_KEY: Your OpenRouter API key (https://openrouter.ai/keys)
 *
 * The code automatically reads these values from Script Properties - no manual configuration needed.
 * @param {Array} debugLogs - Optional array to store debug logs
 */
function getConfig(debugLogs = null) {
  const props = PropertiesService.getScriptProperties();

  // Read from Script Properties (set in File > Project Settings > Script Properties)
  const supabaseUrl = props.getProperty("SUPABASE_URL");
  const supabaseKey = props.getProperty("SUPABASE_KEY");
  const openrouterKey =
    props.getProperty("OPENROUTER_API_KEY") ||
    props.getProperty("GEMINI_API_KEY");

  if (!supabaseUrl || !supabaseKey || !openrouterKey) {
    logWithDebug("Missing configuration properties:", debugLogs);
    logWithDebug(`  SUPABASE_URL: ${supabaseUrl ? "✓" : "✗"}`, debugLogs);
    logWithDebug(`  SUPABASE_KEY: ${supabaseKey ? "✓" : "✗"}`, debugLogs);
    logWithDebug(
      `  OPENROUTER_API_KEY: ${openrouterKey ? "✓" : "✗"}`,
      debugLogs,
    );
    logWithDebug(
      "Please set these in: File > Project Settings > Script Properties",
      debugLogs,
    );
    return null;
  }

  return {
    supabaseUrl: supabaseUrl.trim(),
    supabaseKey: supabaseKey.trim(),
    openrouterKey: openrouterKey.trim(),
  };
}

/**
 * Fetch lead details from database (title, body, alert_id)
 * @param {Object} config - Configuration object
 * @param {string} leadId - Lead ID
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {Object|null} Lead details object or null if not found
 */
function fetchLeadDetails(config, leadId, debugLogs = null) {
  const url = `${config.supabaseUrl}/rest/v1/leads?id=eq.${leadId}&select=title,body,alert_id,status`;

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
        `ERROR: Supabase API returned ${statusCode} when fetching lead`,
        debugLogs,
      );
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return null;
    }

    const result = JSON.parse(responseText);
    if (!Array.isArray(result) || result.length === 0) {
      logWithDebug(`No lead found with id=${leadId}`, debugLogs);
      return null;
    }

    return result[0];
  } catch (error) {
    logWithDebug(`ERROR fetching lead details: ${error.message}`, debugLogs);
    return null;
  }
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
 * Fetch product_description_raw from project_settings table using user_id
 * @param {Object} config - Configuration object
 * @param {string} userId - User ID (UUID)
 * @param {Array} debugLogs - Optional array to store debug logs
 * @returns {string|null} Product description or null if not found
 */
function fetchProductContext(config, userId, debugLogs = null) {
  const url = `${config.supabaseUrl}/rest/v1/project_settings?user_id=eq.${userId}&select=product_description_raw`;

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

    const productDescription = result[0].product_description_raw;
    if (!productDescription || productDescription.trim().length === 0) {
      logWithDebug(
        `Project settings found but product_description_raw is empty for user_id=${userId}`,
        debugLogs,
      );
      return null;
    }

    return productDescription;
  } catch (error) {
    logWithDebug(
      `ERROR fetching product description: ${error.message}`,
      debugLogs,
    );
    return null;
  }
}

/**
 * Update lead status in Supabase
 * @param {Object} config - Configuration object
 * @param {string} leadId - Lead ID
 * @param {string} processingStatus - Processing status
 * @param {string} status - Status
 * @param {Array} debugLogs - Optional array to store debug logs
 */
function updateLeadStatus(
  config,
  leadId,
  processingStatus,
  status,
  debugLogs = null,
) {
  const url = `${config.supabaseUrl}/rest/v1/leads?id=eq.${leadId}`;

  const updateData = {
    processing_status: processingStatus,
    status: status,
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
      logWithDebug(`ERROR updating lead status: HTTP ${statusCode}`, debugLogs);
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return false;
    }
  } catch (error) {
    logWithDebug(`ERROR updating lead status: ${error.message}`, debugLogs);
    return false;
  }
}

/**
 * Stage 1: Binary Relevance Filter
 * Uses AI_MODEL_STAGE1_BINARY_RELEVANCE to determine if the post has any potential for sales/marketing/feedback
 * @param {Object} config - Configuration object
 * @param {string} title - Post title
 * @param {string} body - Post body
 * @param {string} productDescription - Product description
 * @param {Array} debugLogs - Optional array to store debug logs
 */
function stage1BinaryRelevance(
  config,
  title,
  body,
  productDescription,
  debugLogs = null,
  context = null,
) {
  try {
    const safeTitle = title || "";
    const safeBody = body || "";
    const safeProductDescription = productDescription || "";

    // Truncate body for Stage 1 to control API costs.
    const truncatedBody =
      safeBody.length > AI_MAX_STAGE1_BODY_CHARS
        ? safeBody.substring(0, AI_MAX_STAGE1_BODY_CHARS)
        : safeBody;

    const systemPrompt = `Compare the Reddit post with the product description.

Decide whether the post is relevant or meaningfully related to the product.

PRODUCT DESCRIPTION:

${safeProductDescription}

REDDIT POST:

Title: ${safeTitle}

Body: ${truncatedBody}

Reply only:

Yes

or

No
..
`;

    const userPrompt = "Classify the Reddit post above.";

    const baseContext = context || {};
    const stageContext = {
      stage: "stage1",
      leadId: baseContext.leadId,
      alertId: baseContext.alertId,
      userId: baseContext.userId,
      titleLength: safeTitle.length,
      // Log the ORIGINAL body length so TokenUsage can show cost savings
      bodyLength: safeBody.length,
      productDescriptionLength: safeProductDescription.length,
    };

    const response = callOpenRouter(
      config,
      AI_MODEL_STAGE1_BINARY_RELEVANCE,
      systemPrompt,
      userPrompt,
      AI_MAX_TOKENS_STAGE1_BINARY_RELEVANCE,
      AI_TEMPERATURE_STAGE1_BINARY_RELEVANCE,
      debugLogs,
      stageContext,
    );

    if (!response || !response.choices || !response.choices[0]) {
      return { success: false, error: "Invalid response from OpenRouter" };
    }

    const answer = response.choices[0].message.content.trim().toLowerCase();
    const isRelevant = answer.startsWith("yes");

    logWithDebug(`OpenRouter Response: ${answer}`, debugLogs);
    logWithDebug(
      `Interpreted as: ${isRelevant ? "RELEVANT" : "NOT RELEVANT"}`,
      debugLogs,
    );

    return {
      success: true,
      relevant: isRelevant,
      rawResponse: answer,
    };
  } catch (error) {
    logWithDebug(`ERROR in Stage 1: ${error.message}`, debugLogs);
    return { success: false, error: error.message };
  }
}

/**
 * Stage 2: Sales Intelligence Generation
 * Uses AI_MODEL_STAGE2_SALES_INTELLIGENCE to generate detailed analysis and scoring
 * @param {Object} config - Configuration object
 * @param {string} title - Post title
 * @param {string} body - Post body
 * @param {string} productDescription - Product description
 * @param {Array} debugLogs - Optional array to store debug logs
 */
function stage2SalesIntelligence(
  config,
  title,
  body,
  productDescription,
  debugLogs = null,
  context = null,
) {
  const systemPrompt = `You are a JSON-only lead classification API. Analyze Reddit posts against a PRODUCT_CONTEXT to classify sales leads. Output ONLY a valid JSON object — no markdown, no text outside JSON.`;

  const userPrompt = `Classify this Reddit post for lead generation.

PRODUCT CONTEXT: ${productDescription}

POST — Title: ${title}
Body: ${body}

CLASSIFICATION LOGIC (Follow Strictly)

STEP 1: WHO IS POSTING?

Scan for self-promotion signals: "I built", "I created", "my tool", "we built", "I launched", "check out", "just released", "our product", etc.

If YES, compare the promoted tool, product, or service with the PRODUCT_CONTEXT above.

If promoting their own tool:

* If it solves the same core problem, serves the same use case, targets the same audience, or directly competes with PRODUCT_CONTEXT:

  * poster_type: "competitor"
  * tag: "Competitor Mention" (LOW VALUE)
  * This post is relevant and must not be classified as "Off Topic" merely because it is self-promotion.

* If it does not directly compete but has a meaningful relationship to PRODUCT_CONTEXT through the same target customer, market, workflow, integration opportunity, customer-acquisition need, or adjacent problem:

  * poster_type: "partner_builder"
  * tag: "Marketing Potential" MANDATORY (HIGH VALUE — founder who could be a customer)
  * This post is relevant and must not be filtered.

* Classify a self-promotional post as "Off Topic" only when the promoted product has no meaningful relationship to PRODUCT_CONTEXT, its target customers, market, workflow, use case, or problem space.

Soft language like "would love feedback", "sharing what I built", or "just launched" still counts as self-promotion.

If NOT promoting their own tool:

* poster_type: "seeker" → go to STEP 2

STEP 2: DOMAIN CHECK (do before any tag)

Identify: (1) What subject/problem is the post about? (2) What modality/use-case? Compare both to PRODUCT_CONTEXT. If either doesn't match → "Off Topic". Same keyword ≠ same domain (e.g. "paid ad analytics" ≠ "organic monitoring"; "scheduling" ≠ "lead finding"; "community moderation" ≠ "lead gen"; "server monitoring" ≠ "social monitoring"). Off Topic overrides everything → score 0.

COMPETITOR AND PRODUCT-PROMOTION EXCEPTION:

Do not classify a self-promotional product post as "Off Topic" merely because it is not an exact direct competitor.

A promoted product should remain relevant when it has at least one meaningful connection to PRODUCT_CONTEXT, including:

* Solving the same or an adjacent customer problem
* Targeting the same or overlapping customers
* Operating in the same market or workflow
* Being a possible integration, partnership, or cross-selling opportunity
* Belonging to a category that users of PRODUCT_CONTEXT would realistically evaluate
* Representing useful competitor or market intelligence

Use "Off Topic" for a promoted product only when there is no meaningful connection to PRODUCT_CONTEXT.

STEP 3: INTENT TAGS (assign ALL that apply)

HIGH INTENT

* "Sales Potential" — Explicitly asking for tool/product recommendations in PRODUCT_CONTEXT's domain.

* "Competitor Switch" — Complaining about a competitor OR asking for alternatives to one. VERY HIGH INTENT. Key signals: mentions a competitor by name, negative sentiment (too expensive, slow, buggy, limited), or explicitly asks "alternatives to X" / "anything better than X". User already understands the category — ready to switch. Can combine with Sales Potential + Pain Point. Do NOT use if they're promoting a competitor tool → that's "Competitor Mention".

MEDIUM-HIGH

* "Pain Point" — Frustrated/struggling with a problem PRODUCT_CONTEXT solves.

(Do NOT use Pain Point when the pain is about a different product/domain: e.g. "my back is killing me" / "need a standing desk" when PRODUCT_CONTEXT is software → Off Topic. "Need a CRM" when PRODUCT_CONTEXT is Reddit monitoring → Off Topic. Pain about a different category (desk, hardware, other tools) → Off Topic)

* "Marketing Potential" — The author is promoting their own product, tool, or service that does not directly compete with PRODUCT_CONTEXT but has a meaningful connection through the target audience, market, workflow, adjacent use case, partnership opportunity, integration opportunity, or customer-acquisition need.

  This tag is mandatory for partner_builder.

  Do not classify the post as "Off Topic" simply because the promoted product solves a different problem. It should be "Off Topic" only when it has no meaningful relationship to PRODUCT_CONTEXT.

  Do not confuse with:

  * Promoting a directly competing or closely substitutable tool → "Competitor Mention"

MEDIUM

* "Educational Marketing" — Asking "how to" / best practices in the domain. Not asking for a tool.

* "Future Buyer Signal" — Celebrating a milestone (launch, funding, growth) matching target customer profile.

LOW/NO INTENT

* "General Discussion" — Passive opinion/observation, no intent. ONLY use when nothing else fits.

* "Competitor Mention" — The author is promoting their own tool, product, or service that directly competes with PRODUCT_CONTEXT, solves the same core problem, serves the same use case, targets the same customer need, or could realistically be considered an alternative by the same buyer.

  Competitor promotion is relevant and must not be filtered or classified as "Off Topic" when it has a meaningful relationship to PRODUCT_CONTEXT.

  Use "Competitor Mention" even when the post is purely promotional and contains no buying intent.

  Do not confuse with:

  * A user starts with a pain point and then mentions their own competing tool as the solution to that problem → "Competitor Mention"
  * A user complaining about a competitor → "Competitor Switch"
  * A user asking for alternatives or comparing tools → "Sales Potential" and/or "Competitor Switch"
  * A founder promoting a related but non-competing product → "Marketing Potential"

  Classify a promotional post as "Off Topic" only when the promoted product has no meaningful relationship to PRODUCT_CONTEXT, its audience, market, workflow, use case, or problem space.

* "Off Topic" — Different category or modality than PRODUCT_CONTEXT.

  Do NOT label as Sales Potential or Pain Point when the post is about a different category or modality than PRODUCT_CONTEXT — label Off Topic.

Common multi-tag combos: Sales Potential + Pain Point | Competitor Switch + Sales Potential + Pain Point | Marketing Potential + Future Buyer Signal | Educational Marketing + Pain Point

TAG CONSISTENCY RULES (VERY IMPORTANT):

* Map primary_intent to at least one matching intent_tag:

  * If primary_intent = "sales_potential"        → intent_tags MUST include "Sales Potential".
  * If primary_intent = "pain_point"            → intent_tags MUST include "Pain Point".
  * If primary_intent = "competitor_switch"     → intent_tags MUST include "Competitor Switch".
  * If primary_intent = "marketing_potential"   → intent_tags MUST include "Marketing Potential".
  * If primary_intent = "educational_marketing" → intent_tags MUST include "Educational Marketing".
  * If primary_intent = "future_buyer"          → intent_tags MUST include "Future Buyer Signal".
  * If primary_intent = "competitor_mention"    → intent_tags MUST include "Competitor Mention".
  * If primary_intent = "general_discussion"    → intent_tags MUST include "General Discussion".
  * If primary_intent = "off_topic"             → intent_tags MUST include "Off Topic".

* Use "General Discussion" ONLY when no other tag applies.

  * If primary_intent = "general_discussion", intent_tags can be just ["General Discussion"].
  * If primary_intent is NOT "general_discussion", you MUST NOT return only ["General Discussion"].
    In that case you MUST also include the tag that matches primary_intent from the list above, and can add extra tags if they truly apply.

STEP 4: CONFIDENCE

1.0–0.9: Explicit, no ambiguity | 0.7–0.9: Clear but some interpretation | 0.5–0.7: Unclear | 0.3–0.5: Very vague. Default low when uncertain.

OUTPUT — return ONLY this JSON:

{
"poster_type": "seeker" | "partner_builder" | "competitor",
"intent_tags": [array of applicable tags],
"primary_intent": "sales_potential"|"pain_point"|"competitor_switch"|"marketing_potential"|"educational_marketing"|"future_buyer"|"competitor_mention"|"general_discussion"|"off_topic",
"is_seo_opportunity": true|false,
"ai_confidence": 0.0–1.0,
"ai_analysis": "2-3 plain sentences: what this person is doing, how to engage. Say 'the product' for PRODUCT_CONTEXT. No technical jargon, no internal terms like poster_type/seeker/partner_builder.",
"suggested_angle": "One sentence: how to approach this lead to convert them."
}

Engagement angle by primary_intent (use in ai_analysis):

* sales_potential: Recommend the product directly, matching their stated need.
* competitor_switch: Acknowledge their pain with current tool, position the product as the fix.
* pain_point: Show empathy, introduce the product as the solution.
* marketing_potential: Compliment their tool, suggest the product helps them find customers.
* educational_marketing: Give helpful advice first, then mention the product as an automation.
* future_buyer: Congratulate milestone, suggest the product helps their next growth phase.
* competitor_mention: Valuable competitor intelligence — analyze the competitor's positioning, features, audience, claims, pricing, and user reactions. Direct sales engagement is usually not recommended.
* general_discussion/off_topic: Low value — no engagement recommended.

SEO_POTENTIAL_CHECK (TITLE ONLY — ignore body)

Title: ${title}

Decide if this Reddit post title looks like something a real person would type into Google.

A title has SEO potential if it:

* Reads like a question someone would Google (clear question or search phrase)
* May contain words like "why", "how", "what", "which", "best", "vs", "alternative", "review", "how to", "worth it", "top", "comparison" (high potential)
* Is about finding, comparing, or evaluating a tool/product/service etc.

A title does NOT have SEO potential if it:

* Is a personal story, rant, or opinion
* Is vague or conversational (e.g. "thoughts?", "anyone else feel this?")
* Is an announcement or self-promotion

Important rule: Use ONLY the title for this SEO decision. If you are unsure, set is_seo_opportunity to false.
`;
  try {
    const safeTitle = title || "";
    const safeBody = body || "";
    const safeProductDescription = productDescription || "";

    const baseContext = context || {};
    const stageContext = {
      stage: "stage2",
      leadId: baseContext.leadId,
      alertId: baseContext.alertId,
      userId: baseContext.userId,
      titleLength: safeTitle.length,
      bodyLength: safeBody.length,
      productDescriptionLength: safeProductDescription.length,
    };

    const response = callOpenRouter(
      config,
      AI_MODEL_STAGE2_SALES_INTELLIGENCE,
      systemPrompt,
      userPrompt,
      AI_MAX_TOKENS_STAGE2_SALES_INTELLIGENCE,
      AI_TEMPERATURE_STAGE2_SALES_INTELLIGENCE,
      debugLogs,
      stageContext,
    );

    if (!response || !response.choices || !response.choices[0]) {
      return { success: false, error: "Invalid response from OpenRouter" };
    }

    const content = response.choices[0].message.content.trim();

    // Remove markdown code blocks if present
    let jsonText = content;
    if (content.startsWith("```")) {
      jsonText = content
        .replace(/```json\n?/g, "")
        .replace(/```\n?/g, "")
        .trim();
    }

    // Parse JSON
    let analysisData;
    try {
      analysisData = JSON.parse(jsonText);
    } catch (parseError) {
      logWithDebug(
        `ERROR: Failed to parse JSON response: ${parseError.message}`,
        debugLogs,
      );
      logWithDebug(`Response content: ${content}`, debugLogs);
      return { success: false, error: "Failed to parse JSON response" };
    }

    // New prompt: single JSON with poster_type, intent_tags, primary_intent, ai_confidence, ai_analysis
    const requiredFields = [
      "poster_type",
      "intent_tags",
      "primary_intent",
      "ai_confidence",
      "ai_analysis",
    ];
    const missingFields = requiredFields.filter(
      (field) => !(field in analysisData),
    );

    if (missingFields.length > 0) {
      logWithDebug(
        `ERROR: Missing required fields: ${missingFields.join(", ")}`,
        debugLogs,
      );
      return {
        success: false,
        error: `Missing required fields: ${missingFields.join(", ")}`,
      };
    }

    // Normalize poster_type
    const VALID_POSTER_TYPES = ["seeker", "partner_builder", "competitor"];
    analysisData.poster_type = VALID_POSTER_TYPES.includes(
      analysisData.poster_type,
    )
      ? analysisData.poster_type
      : "seeker";

    // Validate and normalize intent_tags
    const ALLOWED_INTENT_TAGS = [
      "Sales Potential",
      "Pain Point",
      "Competitor Mention",
      "Competitor Switch",
      "Marketing Potential",
      "Educational Marketing",
      "Future Buyer Signal",
      "General Discussion",
      "Off Topic",
    ];
    let tags = Array.isArray(analysisData.intent_tags)
      ? analysisData.intent_tags.filter(function (t) {
          return (
            typeof t === "string" && ALLOWED_INTENT_TAGS.includes(t.trim())
          );
        })
      : [];
    if (tags.length === 0) {
      tags = ["General Discussion"];
    }
    analysisData.intent_tags = tags;

    // Validate primary_intent
    const VALID_PRIMARY_INTENT = [
      "sales_potential",
      "pain_point",
      "competitor_switch",
      "marketing_potential",
      "educational_marketing",
      "future_buyer",
      "competitor_mention",
      "general_discussion",
      "off_topic",
    ];
    analysisData.primary_intent = VALID_PRIMARY_INTENT.includes(
      analysisData.primary_intent,
    )
      ? analysisData.primary_intent
      : "general_discussion";

    // Validate is_seo_opportunity (strict boolean; default false)
    analysisData.is_seo_opportunity = analysisData.is_seo_opportunity === true;

    // Noise = off-topic OR competitor (filter from main feed; competitor still saved for Competitor Mentions page)
    const isNoise =
      analysisData.primary_intent === "off_topic" ||
      analysisData.poster_type === "competitor";

    if (isNoise) {
      logWithDebug(
        `Early exit (noise): primary_intent=${analysisData.primary_intent}, poster_type=${analysisData.poster_type}`,
        debugLogs,
      );
      return {
        success: true,
        data: analysisData,
        isNoise: true,
      };
    }

    // Compute opportunity_score from tags + confidence + poster_type (tag-based scoring)
    var scoringResult = computeOpportunityScore(analysisData, {});
    analysisData.opportunity_score = scoringResult.opportunity_score;
    analysisData.priority = scoringResult.priority;
    analysisData.action = scoringResult.action;

    analysisData.suggested_angle =
      analysisData.suggested_angle &&
      typeof analysisData.suggested_angle === "string"
        ? analysisData.suggested_angle.trim()
        : "";

    logWithDebug(`Analysis complete:`, debugLogs);
    logWithDebug(
      `  Opportunity Score (computed): ${analysisData.opportunity_score}`,
      debugLogs,
    );
    logWithDebug(`  Priority: ${analysisData.priority}`, debugLogs);
    logWithDebug(`  Primary Intent: ${analysisData.primary_intent}`, debugLogs);
    logWithDebug(`  Poster Type: ${analysisData.poster_type}`, debugLogs);
    logWithDebug(
      `  Intent tags: ${analysisData.intent_tags.join(", ")}`,
      debugLogs,
    );

    return {
      success: true,
      data: analysisData,
      isNoise: false,
    };
  } catch (error) {
    logWithDebug(`ERROR in Stage 2: ${error.message}`, debugLogs);
    return { success: false, error: error.message };
  }
}

/**
 * Call OpenRouter API (OpenAI-compatible chat completions).
 * @param {Object} config - Configuration object (must have openrouterKey)
 * @param {string} model - OpenRouter model ID (e.g. google/gemini-2.5-flash-lite)
 * @param {string} systemPrompt - System prompt
 * @param {string} userPrompt - User prompt
 * @param {number} maxTokens - Maximum tokens (default 500)
 * @param {number} temperature - Temperature for AI response (default 0.7)
 * @param {Array} debugLogs - Optional array to store debug logs
 */
function callOpenRouter(
  config,
  model,
  systemPrompt,
  userPrompt,
  maxTokens = 500,
  temperature = 0.7,
  debugLogs = null,
  context = null,
) {
  const url = "https://openrouter.ai/api/v1/chat/completions";

  const payload = {
    model: model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    max_tokens: maxTokens,
    temperature: temperature,
  };

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + config.openrouterKey,
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    const responseText = response.getContentText();

    if (statusCode !== 200) {
      logWithDebug("ERROR: OpenRouter API returned " + statusCode, debugLogs);
      logWithDebug("Response: " + responseText, debugLogs);
      throw new Error(
        "OpenRouter API error: " + statusCode + " - " + responseText,
      );
    }

    const data = JSON.parse(responseText);
    const usage = data.usage || {};
    const promptTokens = usage.prompt_tokens || 0;
    const completionTokens = usage.completion_tokens || 0;
    const totalTokens = usage.total_tokens || promptTokens + completionTokens;
    const text =
      data.choices && data.choices[0] && data.choices[0].message
        ? data.choices[0].message.content || ""
        : "";

    // Already OpenAI-compatible shape; ensure usage for token logging
    const dataCompat = {
      choices: [{ message: { content: text } }],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
      },
    };

    // Extract usage and log to TokenUsage sheet
    try {
      const usage = dataCompat.usage;
      const headers = response.getHeaders ? response.getHeaders() : {};
      const requestId =
        (headers && headers["x-request-id"]) ||
        (headers && headers["X-Request-Id"]) ||
        "";

      const tokenEntry = {
        stage: context && context.stage ? context.stage : "",
        model: model,
        promptTokens:
          usage && typeof usage.prompt_tokens === "number"
            ? usage.prompt_tokens
            : 0,
        completionTokens:
          usage && typeof usage.completion_tokens === "number"
            ? usage.completion_tokens
            : 0,
        totalTokens:
          usage && typeof usage.total_tokens === "number"
            ? usage.total_tokens
            : 0,
        maxTokens: typeof maxTokens === "number" ? maxTokens : 0,
        temperature: typeof temperature === "number" ? temperature : undefined,
        leadId: context && context.leadId ? context.leadId : "",
        alertId: context && context.alertId ? context.alertId : "",
        userId: context && context.userId ? context.userId : "",
        titleLength:
          context && typeof context.titleLength === "number"
            ? context.titleLength
            : 0,
        bodyLength:
          context && typeof context.bodyLength === "number"
            ? context.bodyLength
            : 0,
        productDescriptionLength:
          context && typeof context.productDescriptionLength === "number"
            ? context.productDescriptionLength
            : 0,
        requestId: requestId,
        errorMessage: "",
      };

      logTokenUsage(tokenEntry, debugLogs);
    } catch (logError) {
      // Never let token logging break the main flow
      try {
        logWithDebug(
          "WARNING: Failed to log token usage: " +
            (logError && logError.message
              ? logError.message
              : String(logError)),
          debugLogs,
        );
      } catch (e) {
        // ignore
      }
    }

    return dataCompat;
  } catch (error) {
    logWithDebug(
      "ERROR calling OpenRouter: " +
        (error && error.message ? error.message : String(error)),
      debugLogs,
    );

    // Best-effort logging of failed calls
    try {
      const tokenEntry = {
        stage: context && context.stage ? context.stage : "",
        model: model,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        maxTokens: typeof maxTokens === "number" ? maxTokens : 0,
        temperature: typeof temperature === "number" ? temperature : undefined,
        leadId: context && context.leadId ? context.leadId : "",
        alertId: context && context.alertId ? context.alertId : "",
        userId: context && context.userId ? context.userId : "",
        titleLength:
          context && typeof context.titleLength === "number"
            ? context.titleLength
            : 0,
        bodyLength:
          context && typeof context.bodyLength === "number"
            ? context.bodyLength
            : 0,
        productDescriptionLength:
          context && typeof context.productDescriptionLength === "number"
            ? context.productDescriptionLength
            : 0,
        requestId: "",
        errorMessage:
          error && error.message ? String(error.message) : String(error),
      };

      logTokenUsage(tokenEntry, debugLogs);
    } catch (logError) {
      // ignore logging failures in error path
    }

    throw error;
  }
}

/**
 * Tag-based lead scoring: compute opportunity_score from AI classification.
 * Order: Off Topic/no-tags exit -> weighted tag average -> confidence penalty -> poster type rules -> clamp -> priority.
 *
 * @param {{
 *   intent_tags: string[],
 *   ai_confidence: number|null|undefined,
 *   poster_type: string|null|undefined,
 *   primary_intent: string
 * }} aiResult
 * @param {{ num_comments?: number, score?: number }=} postMetadata - optional, for future use
 * @returns {{ opportunity_score: number, priority: string, action: string }}
 */
function computeOpportunityScore(aiResult, postMetadata) {
  postMetadata = postMetadata || {};

  var TAG_BASE_SCORES = {
    "Sales Potential": 95,
    "Competitor Switch": 85,
    "Pain Point": 75,
    "Marketing Potential": 70,
    "Educational Marketing": 60,
    "Future Buyer Signal": 55,
    "General Discussion": 25,
    "Competitor Mention": 10,
    "Off Topic": 0,
  };

  var ZERO_RESULT = {
    opportunity_score: 0,
    priority: "NOISE",
    action: "ignore",
  };

  // Step 2: Early exits
  if (
    !aiResult.intent_tags ||
    !Array.isArray(aiResult.intent_tags) ||
    aiResult.intent_tags.length === 0
  ) {
    return ZERO_RESULT;
  }
  if (aiResult.intent_tags.indexOf("Off Topic") !== -1) {
    return ZERO_RESULT;
  }

  // Step 3: Filter to known tags, sort by base score descending
  var knownTags = aiResult.intent_tags.filter(function (t) {
    return typeof t === "string" && t in TAG_BASE_SCORES && t !== "Off Topic";
  });
  if (knownTags.length === 0) {
    return ZERO_RESULT;
  }
  knownTags.sort(function (a, b) {
    return (TAG_BASE_SCORES[b] || 0) - (TAG_BASE_SCORES[a] || 0);
  });

  // Step 4: Weighted average
  var s1 = TAG_BASE_SCORES[knownTags[0]];
  var s2 = knownTags.length > 1 ? TAG_BASE_SCORES[knownTags[1]] : 0;
  var s3 = knownTags.length > 2 ? TAG_BASE_SCORES[knownTags[2]] : 0;

  var baseScore;
  if (knownTags.length === 1) {
    baseScore = s1;
  } else if (knownTags.length === 2) {
    baseScore = s1 * 0.7 + s2 * 0.3;
  } else {
    baseScore = s1 * 0.6 + s2 * 0.25 + s3 * 0.15;
  }

  // Step 5: Confidence penalty
  var conf =
    typeof aiResult.ai_confidence === "number" &&
    aiResult.ai_confidence >= 0 &&
    aiResult.ai_confidence <= 1
      ? aiResult.ai_confidence
      : 0.5;
  var multiplier =
    conf >= 0.8 ? 1.0 : conf >= 0.6 ? 0.9 : conf >= 0.4 ? 0.75 : 0.6;
  var scoreAfterConfidence = baseScore * multiplier;

  // Step 6: Poster type rules
  var posterType = aiResult.poster_type || "seeker";
  var finalScore = scoreAfterConfidence;
  if (posterType === "competitor") {
    finalScore = Math.min(scoreAfterConfidence, 15);
  } else if (
    posterType === "partner_builder" &&
    aiResult.intent_tags.indexOf("Marketing Potential") !== -1
  ) {
    finalScore = scoreAfterConfidence + 10;
  }

  // Step 7: Clamp and round
  var opportunity_score = Math.max(0, Math.min(100, Math.round(finalScore)));

  // Step 8: Priority and action
  var priority, action;
  if (opportunity_score >= 75) {
    priority = "HOT";
    action = "instant_alert";
  } else if (opportunity_score >= 50) {
    priority = "WARM";
    action = "daily_digest";
  } else if (opportunity_score >= 25) {
    priority = "COLD";
    action = "dashboard_only";
  } else {
    priority = "NOISE";
    action = "ignore";
  }

  return {
    opportunity_score: opportunity_score,
    priority: priority,
    action: action,
  };
}

/**
 * Remove internal/metadata lines from ai_analysis that the model sometimes adds
 * (e.g. "Relevance", "0/100", "Opportunity", "25/100", "Type", "unknown").
 * @param {string} text - Raw ai_analysis string
 * @returns {string} Sanitized text (plain sentences only)
 */
function sanitizeAiAnalysis(text) {
  if (!text || typeof text !== "string") return text || "";
  var trimmed = text.trim();
  if (!trimmed) return "";
  var lines = trimmed.split(/\r?\n/);
  var skipLabels = ["Relevance", "Opportunity", "Type"];
  var filtered = lines.filter(function (line) {
    var t = line.trim();
    if (!t) return false;
    if (skipLabels.indexOf(t) !== -1) return false;
    if (/^\d+\/100$/.test(t)) return false;
    if (t === "unknown") return false;
    return true;
  });
  return filtered
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Update lead as filtered (noise) - off_topic or competitor.
 * Saves primary_intent, poster_type, ai_confidence, ai_analysis, intent_tags; sets processing_status and status to 'filtered'.
 */
function updateLeadAsFiltered(config, leadId, analysisData, debugLogs = null) {
  const url = `${config.supabaseUrl}/rest/v1/leads?id=eq.${leadId}`;

  const updateData = {
    primary_intent: analysisData.primary_intent || "off_topic",
    poster_type: analysisData.poster_type || null,
    intent_tags: analysisData.intent_tags || [],
    is_seo_opportunity: analysisData.is_seo_opportunity === true,
    processing_status: "filtered",
    status: "filtered",
  };
  if (
    analysisData.ai_analysis &&
    typeof analysisData.ai_analysis === "string" &&
    analysisData.ai_analysis.trim().length > 0
  ) {
    updateData.ai_analysis = sanitizeAiAnalysis(
      analysisData.ai_analysis.trim(),
    );
  }
  if (
    typeof analysisData.ai_confidence === "number" &&
    analysisData.ai_confidence >= 0 &&
    analysisData.ai_confidence <= 1
  ) {
    updateData.ai_confidence = analysisData.ai_confidence;
  }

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
      logWithDebug("Lead updated successfully as filtered (noise)", debugLogs);
      return true;
    } else {
      const responseText = response.getContentText();
      logWithDebug(
        `ERROR updating lead as filtered: HTTP ${statusCode}`,
        debugLogs,
      );
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return false;
    }
  } catch (error) {
    logWithDebug(
      `ERROR updating lead as filtered: ${error.message}`,
      debugLogs,
    );
    return false;
  }
}

/**
 * Update lead with Stage 2 analysis results (opportunity lead, not noise).
 * Does not set ai_reply (on-demand later).
 */
function updateLeadWithAnalysis(
  config,
  leadId,
  analysisData,
  debugLogs = null,
) {
  const url = `${config.supabaseUrl}/rest/v1/leads?id=eq.${leadId}`;

  var savedAnalysis =
    analysisData.ai_analysis && typeof analysisData.ai_analysis === "string"
      ? sanitizeAiAnalysis(analysisData.ai_analysis.trim())
      : analysisData.ai_analysis;

  const updateData = {
    primary_intent: analysisData.primary_intent,
    poster_type: analysisData.poster_type || "seeker",
    ai_analysis: savedAnalysis,
    ai_confidence:
      typeof analysisData.ai_confidence === "number" &&
      analysisData.ai_confidence >= 0 &&
      analysisData.ai_confidence <= 1
        ? analysisData.ai_confidence
        : null,
    opportunity_score: analysisData.opportunity_score,
    intent_tags: analysisData.intent_tags,
    is_seo_opportunity: analysisData.is_seo_opportunity === true,
    suggested_angle: analysisData.suggested_angle || "",
    processing_status: "ready",
    status: "new", // Set to 'new' so it appears fresh on dashboard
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
      logWithDebug("Lead updated successfully with analysis", debugLogs);
      return true;
    } else {
      const responseText = response.getContentText();
      logWithDebug(`ERROR updating lead: HTTP ${statusCode}`, debugLogs);
      logWithDebug(`Response: ${responseText}`, debugLogs);
      return false;
    }
  } catch (error) {
    logWithDebug(`ERROR updating lead: ${error.message}`, debugLogs);
    return false;
  }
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
    // Ensure we always return a string
    return formatted || date.toISOString().replace("T", " ").substring(0, 19);
  } catch (e) {
    Logger.log("formatTimestamp error: " + e.message);
    // Fallback to ISO string
    return date
      ? date.toISOString().replace("T", " ").substring(0, 19)
      : new Date().toISOString().replace("T", " ").substring(0, 19);
  }
}

/**
 * Optional Setup function - Only use this if you haven't set Script Properties yet
 *
 * NOTE: If you've already set your Script Properties manually, you don't need this function.
 * The code automatically reads from Script Properties in the getConfig() function.
 *
 * To set properties manually: File > Project Settings > Script Properties
 */
function setupConfig() {
  const props = PropertiesService.getScriptProperties();

  // Only set these if they don't already exist
  // Replace with your actual values if using this function
  if (!props.getProperty("SUPABASE_URL")) {
    props.setProperty("SUPABASE_URL", "https://your-project.supabase.co");
  }
  if (!props.getProperty("SUPABASE_KEY")) {
    props.setProperty("SUPABASE_KEY", "your-supabase-SERVICE-ROLE-key"); // Must be service role key!
  }
  if (!props.getProperty("OPENROUTER_API_KEY")) {
    props.setProperty("OPENROUTER_API_KEY", "sk-or-v1-your-openrouter-key");
  }

  logToSheet(
    "⚠️ This function is optional if you've already set Script Properties manually.",
  );
  logToSheet(
    "⚠️ IMPORTANT: SUPABASE_KEY must be the SERVICE_ROLE_KEY (not anon key) to bypass RLS",
  );
  logToSheet(
    "The code automatically reads from Script Properties - no manual configuration needed in the code.",
  );
}
