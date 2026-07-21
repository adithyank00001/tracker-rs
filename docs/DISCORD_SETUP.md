# Discord notifications (webhook-only) setup

This guide explains how to send LeadRabbit notifications to Discord using a **Discord webhook URL** (a special URL that Discord gives you for one channel).

There is **no Discord bot** setup, no OAuth (login) flow, and no channel picker. Discord is webhook-only.

## 1) Create a Discord webhook URL

In Discord:

- Open your server
- Choose the channel you want to receive notifications in
- Click **Edit Channel** → **Integrations** → **Webhooks**
- Click **New Webhook**
- Click **Copy Webhook URL**

## 2) Paste the webhook URL into LeadRabbit

- Log into LeadRabbit
- Go to **Dashboard → Settings → Notifications**
- Enable **Discord Notifications**
- Paste the webhook URL into **Discord Webhook URL**
- Click **Save Notification Settings**

## 3) Test it

On the same page:

- Click **Test**

If it works, you will see a message in your Discord channel (it will appear as the webhook name/icon you configured in Discord).

## Security notes

- Treat the webhook URL like a password (it can post messages to that channel).
- Do not paste it into public places or commit it to git.
