# Feature: Global Promo Monitor (Worker 4)

**Status:** Disabled. This document describes the full feature so it can be re-implemented on request (e.g. "implement from docs/FEATURE_GLOBAL_PROMO_MONITOR.md").

---

## 1. What It Is

- **Name:** Global Promo Monitor / Worker 4 (Global Promo Scout).
- **Purpose:** Automatically capture high-value "self promotion" threads from Reddit that are relevant to *all* SaaS founders, independent of user-specific keywords. Save each such post **once** in the database and show it to **every** user.
- **Why:** Threads like "What are you building?" or "Shameless plug" are gold for founders; we don’t want to duplicate the same lead per user, so we use a shared "public" lead model.

---

## 2. High-Level Plan / Architecture

- **Separate worker:** A dedicated Google Apps Script file **Worker 4** (`Gas-worker/gas-worker-4.js`). Worker 1 is **not** modified.
- **Subreddits:** A fixed list of SaaS-related subreddits (see below). Worker 4 iterates over them and fetches each subreddit’s `/new.rss` feed.
- **Keywords:** A fixed list of "Golden" intent phrases (e.g. "what are you building", "share your project", "self promote", "shameless plug"). Posts are filtered locally by title/body containing any of these.
- **Storage:** Use the **existing `leads` table**. Add:
  - `is_public` (boolean, default false) — when true, the lead is visible to all users.
  - `keyword_term` (text, nullable) — e.g. `"🔥 Community Promo"` for display/filtering.
- **One row per post:** We do **not** create one row per user. We create **one** row per Reddit post with `is_public = true` and a single "system" alert (Community Promo alert). Duplicate check: same `reddit_post_id` + public lead already exists → skip.
- **Who sees it:** Every authenticated user can **read** public leads (RLS: SELECT where `is_public = true`). Only the system/Worker 4 (Service Role) inserts these leads; only the owner of the Community Promo alert could update/delete (we keep UPDATE/DELETE restricted to "own" leads).

---

## 3. Database Changes

### 3.1 Migration: Add columns and RLS

Run this SQL (e.g. via Supabase MCP `apply_migration` or Dashboard SQL editor):

```sql
-- Add is_public and keyword_term to leads
ALTER TABLE leads ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS keyword_term text;

COMMENT ON COLUMN leads.is_public IS 'When true, lead is visible to all users (Community Promo from Worker 4)';
COMMENT ON COLUMN leads.keyword_term IS 'Display label for match source e.g. Community Promo';

-- Allow all authenticated users to SELECT public leads (read-only)
DROP POLICY IF EXISTS "Users can view public leads" ON leads;
CREATE POLICY "Users can view public leads"
  ON leads FOR SELECT
  USING (is_public = true);

-- One public lead per reddit post (defense in depth)
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_reddit_post_id_public
  ON leads (reddit_post_id) WHERE (is_public = true);
```

### 3.2 System alert (Community Promo)

Worker 4 needs an `alert_id` for every lead (FK). Create **one** "system" alert that all public leads use:

```sql
INSERT INTO alerts (id, subreddit, is_active, user_id)
SELECT gen_random_uuid(), 'CommunityPromo', true, user_id
FROM project_settings
WHERE NOT EXISTS (SELECT 1 FROM alerts WHERE subreddit = 'CommunityPromo')
LIMIT 1;
```

- If there is at least one user in `project_settings`, this creates one row in `alerts` with `subreddit = 'CommunityPromo'`, `is_active = true`, owned by that user. Worker 4 fetches this alert by `subreddit = 'CommunityPromo'` and uses its `id` for all public lead inserts.
- **Do not delete** this alert in the app if you use the feature; document or guard it in the UI.

---

## 4. Worker 4 (Google Apps Script)

- **File:** `Gas-worker/gas-worker-4.js` (code is already there; when feature is disabled it’s not run).
- **Entry point:** `runGlobalPromoScout()`. Set a time-driven trigger (e.g. every 6 hours).
- **Config (Script Properties):** `SUPABASE_URL`, `SUPABASE_KEY` (Service Role). Optional: Discord webhooks for errors/logs.

### 4.1 Golden Keywords (hardcoded)

```js
const GLOBAL_KEYWORDS = [
  "what are you building",
  "share your project",
  "self promote",
  "shameless plug",
];
```

### 4.2 Subreddit list (hardcoded)

```js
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
```

### 4.3 Logic (summary)

1. Get config; fetch Community Promo alert ID from Supabase (`alerts?subreddit=eq.CommunityPromo&is_active=eq.true&select=id&limit=1`).
2. For each subreddit in `PROMO_SUBREDDITS`:
   - Throttle (e.g. 2s) then fetch `https://www.reddit.com/r/{subreddit}/new.rss?limit=100`.
   - Parse RSS (Atom), map to post objects (title, body, url, author, id, created_utc).
   - Filter posts where title or body (case-insensitive) contains any of `GLOBAL_KEYWORDS`.
   - For each matching post:
     - Extract short Reddit post ID from `post.id`.
     - **Duplicate check:** GET `leads?reddit_post_id=eq.{id}&is_public=eq.true&select=id&limit=1`. If any row exists, skip.
     - If new: POST to `leads` with: `reddit_post_id`, `alert_id` = Community Promo alert ID, `title`, `body`, `url`, `author`, `subreddit`, `created_utc`, `processing_status: 'new'`, `status: 'new'`, **`is_public: true`**, **`keyword_term: "🔥 Community Promo"`**.
3. Politeness: throttle between subreddits; circuit breaker after N consecutive fetch failures (e.g. 3); optional Discord alerts.
4. **No artificial cap:** save all valid matches (no per-run limit).

### 4.4 Helper functions (in the file)

- `getConfig()` — Script Properties.
- `getCommunityPromoAlertId(config)` — fetch Community Promo alert id.
- `matchesKeywords(post, keywords)` — title/body contains any keyword (case-insensitive).
- `fetchRedditPosts(subreddit)` — fetch and parse RSS, return array of post objects.
- `extractRedditPostId(redditId)` — short id from Reddit URL/id.
- `publicLeadExists(config, redditPostId)` — GET check for existing public lead.
- `savePublicLeadIfNew(config, post, alertId, subreddit)` — duplicate check then INSERT.

---

## 5. Dashboard (Next.js) Changes

So that **every user** sees public leads in their feed:

### 5.1 Fetch leads

- **Current (without feature):** Fetch leads where `alert_id` is in the user’s alerts.
- **With feature:** Fetch leads where **(`alert_id` in user’s alert IDs) OR (`is_public` = true)**.
- If the user has **no** alerts, still fetch leads where `is_public = true` only.

Example (Supabase client):

```ts
const alertIds = alertsData ? alertsData.map(alert => alert.id) : [];

let query = supabase
  .from("leads")
  .select("*")
  .eq("status", "new")
  .order("created_utc", { ascending: false })
  .limit(50);

if (alertIds.length > 0) {
  query = query.or(`alert_id.in.(${alertIds.join(",")}),is_public.eq.true`);
} else {
  query = query.eq("is_public", true);
}

const { data, error } = await query;
```

### 5.2 Realtime subscription

- **Current:** Only add new lead to state if `alert_id` is in user’s alerts.
- **With feature:** Add if **(`alert_id` in user’s alerts) OR (`is_public` === true)**.

Example (in the INSERT callback):

```ts
const newLead = payload.new as Post;
const isOwn = alertIds.includes(newLead.alert_id);
const isPublic = newLead.is_public === true;
if (isOwn || isPublic) {
  setLeads((prev) => [newLead, ...prev]);
}
```

Also: when user has no alerts, still set up the subscription and show only public leads (filter `is_public === true` in callback).

### 5.3 File to edit

- `app/dashboard/page.tsx` — the `useEffect` that fetches leads and the `useEffect` that sets up the realtime channel.

---

## 6. Types (TypeScript)

Add to the `Post` interface (e.g. in `types.ts`):

```ts
/** When true, lead is visible to all users (Community Promo from Worker 4) */
is_public?: boolean;
/** Display label for match source e.g. "🔥 Community Promo" */
keyword_term?: string | null;
```

---

## 7. Safety / RLS Summary

- **SELECT:** Existing policy "Users can view own leads" (via alert ownership) **plus** new policy "Users can view public leads" (`is_public = true`). So users see own + public.
- **INSERT:** Only Service Role (Worker 4) inserts with `is_public = true`; normal users only insert into their own alerts (existing policy). So no user can create "fake" public leads.
- **UPDATE/DELETE:** Only "own" leads (via alert ownership). Public leads use the Community Promo alert; only the owner of that alert could delete them. So normal users cannot delete public leads.

---

## 8. Revert (if you need to disable again)

Run in DB:

```sql
DELETE FROM leads WHERE is_public = true;
DELETE FROM alerts WHERE subreddit = 'CommunityPromo';

DROP POLICY IF EXISTS "Users can view public leads" ON leads;
DROP INDEX IF EXISTS idx_leads_reddit_post_id_public;
ALTER TABLE leads DROP COLUMN IF EXISTS is_public;
ALTER TABLE leads DROP COLUMN IF EXISTS keyword_term;
```

Then in app: remove `is_public` / `keyword_term` from fetch and realtime (back to "only my alerts"); remove optional fields from `Post`; add DISABLED note back to Worker 4.

---

## 9. File Checklist (for re-implementation)

| What | Where |
|------|--------|
| Migration SQL | Above (§3.1); also in `supabase/migrations/add_leads_is_public_and_keyword_term.sql` (content may match; apply via MCP or run manually). |
| System alert SQL | Above (§3.2); run once after migration. |
| Worker 4 code | `Gas-worker/gas-worker-4.js` (remove DISABLED banner and ensure it runs when trigger is set). |
| Dashboard fetch + realtime | `app/dashboard/page.tsx`. |
| Post type | `types.ts` — add `is_public`, `keyword_term`. |

---

## 10. How to Re-Enable (short steps)

1. **DB:** Apply migration (§3.1) via Supabase MCP `apply_migration` or SQL editor. Then run system alert insert (§3.2) via `execute_sql` or SQL editor.
2. **App:** In `app/dashboard/page.tsx`, change fetch to use `.or(alert_id.in.(...), is_public.eq.true)` (and when no alerts, `.eq("is_public", true)`). In realtime callback, add `is_public === true` to the condition. In `types.ts`, add `is_public` and `keyword_term` to `Post`.
3. **Worker 4:** In `Gas-worker/gas-worker-4.js`, remove the "FEATURE CURRENTLY DISABLED" banner at the top (optional; code still runs). In Google Apps Script, add a time-driven trigger for `runGlobalPromoScout()`.
4. **Script Properties:** Ensure the same GAS project has `SUPABASE_URL` and `SUPABASE_KEY` (Service Role).

To ask for implementation: *"Implement the Global Promo Monitor feature from docs/FEATURE_GLOBAL_PROMO_MONITOR.md"* or *"Re-enable using FEATURE_GLOBAL_PROMO_MONITOR.md"*.
