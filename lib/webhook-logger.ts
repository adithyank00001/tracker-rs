/**
 * Logs to both console and a file so we can debug webhook/checkout flow.
 * File: logs/dodo-webhook.log (created in project root)
 */
import fs from "fs";
import path from "path";

const LOG_DIR = path.join(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "dodo-webhook.log");

function ensureLogDir() {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

function timestamp() {
  return new Date().toISOString();
}

function formatMsg(prefix: string, message: string, data?: unknown): string {
  const dataStr = data !== undefined ? " " + JSON.stringify(data) : "";
  return `[${timestamp()}] ${prefix} ${message}${dataStr}\n`;
}

export function webhookLog(prefix: string, message: string, data?: unknown): void {
  const line = formatMsg(prefix, message, data);
  console.log(line.trimEnd());
  try {
    ensureLogDir();
    fs.appendFileSync(LOG_FILE, line);
  } catch (e) {
    console.error("[webhook-logger] Failed to write log file", e);
  }
}

/** Use in API routes: webhookLog("[DODO_WEBHOOK]", "message", { key: value }) */
