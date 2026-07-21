# Slack notifications (webhook-only)

LeadRabbit sends lead notifications to Slack using an **Incoming Webhook**. No OAuth, no "Connect Slack Workspace", and no bot install are require

## 1) Create a Slack Incoming Webhook

1. In Slack, open your workspace and go to **Apps** (or **Manage Apps**).
2. Search for **Incoming Webhooks** and add it (or use **Build** → **Create an App** → **From scratch** and add the Incoming Webhooks feature).
3. Click **Add to Slack** and choose the **channel** where you want lead alerts (e.g. `#leads`).
4. After authorizing, Slack shows a **Webhook URL** like:
   - `https://hooks.slack.com/services/YOUR_TEAM_ID/YOUR_CHANNEL_ID/your-webhook-token`
5. Copy this URL. You will paste it into LeadRabbit in the next step.

## 2) Configure LeadRabbit

1. In LeadRabbit, go to **Dashboard → Settings → Notifications**.
2. Turn **Slack Notifications** on.
3. Paste your **Slack Webhook URL** into the **Slack Webhook URL** field.
4. Click **Test** to send a test message to that channel.
5. Save your notification settings.

## 3) How it works

- When a lead is ready, the **Gas Worker 3** script (Google Apps Script) is called by a Supabase Database Webhook (UPDATE on `leads`).
- Worker 3 reads your notification settings (including `slack_webhook_url`) from `project_settings` and, if Slack is enabled and a webhook URL is set, sends the alert by POSTing to that URL.
- The Supabase Database Webhook must point to your **Gas Worker 3** web app URL (not the Next.js app). See [WEBHOOK_SETUP.md](../WEBHOOK_SETUP.md) or your deployment docs for how to set that up.

## Summary

| What you need              | Details                                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Slack Incoming Webhook URL | Create in Slack (Apps → Incoming Webhooks), paste in LeadRabbit Notification Settings.                                                       |
| No OAuth / no bot          | Everything is webhook-only; no channel ID, no Slack user ID, no bot token.                                                                   |
| Supabase → Gas Worker 3    | Database webhook (UPDATE on `leads`) should call your Gas Worker 3 web app URL so Worker 3 can send Slack (and Discord/email) notifications. |
