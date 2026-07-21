# Security Audit Report — Reddit Lead Gen (Multi-Tenant SaaS)

**Date:** February 1, 2025  
**Scope:** Next.js App Router, Supabase (RLS, Auth), Google Apps Script workers, Global vs Private leads  
**Method:** Code review + migration order check via Supabase MCP

---

## 1. Security Score: **6.5 / 10**

**Summary:** Multi-tenant isolation and RLS are in good shape where enabled. Critical gaps: two Server Actions use the **service role** with **no auth check**, so anyone can overwrite global settings or any user’s alert context. Link rendering can allow `javascript:`/`data:` URLs (XSS). Debug code sends content to localhost. Fix the criticals and link validation first, then clean up debug and tighten RLS where needed.

---

## 2. Critical Vulnerabilities (Must Fix Immediately)

### C1. Server Action `updateGlobalSettings` — No auth, service role

- **Issue:** `app/actions/globalSettings.ts` uses `lib/supabase` (service role), upserts `project_settings` with `id: 1`, and **never calls `getUser()`**. Any client can POST to this Server Action and overwrite global product description and keywords.
- **Location:** `app/actions/globalSettings.ts`
- **Hack:** Attacker calls the action (e.g. via form POST or custom script) with arbitrary `rawDescription` and `keywordsString` and overwrites the single global settings row.
- **Fix:** Require auth and, if this is admin-only, restrict by role or a dedicated secret:

```ts
// app/actions/globalSettings.ts
"use server";

import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

export async function updateGlobalSettings(formData: FormData) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return; // or return { error: "Unauthorized" };
  }
  // Optional: restrict to admin (e.g. by user id or role)
  // if (user.id !== process.env.ADMIN_USER_ID) return;

  const rawDescription = String(formData.get("rawDescription") || "");
  const keywordsString = String(formData.get("keywordsString") || "");
  // ... rest of validation ...

  // Use user-scoped client so RLS applies, OR keep service role but only after auth above
  const { error } = await supabase
    .from("project_settings")
    .upsert({ id: 1, product_description_raw: rawDescription, keywords: limitedKeywords, user_id: user.id }, { onConflict: "id" });
  // ...
}
```

If `project_settings.id = 1` is truly global (one row for all tenants), then keep service role for that upsert but **always** require auth (and optionally admin) before doing it.

---

### C2. Server Action `updateAlertProductContext` — No auth, IDOR via service role

- **Issue:** `app/actions/productContext.ts` uses the service role and updates `alerts` by `alertId` with **no `getUser()` and no ownership check**. RLS is bypassed, so any caller can change any user’s alert `product_description_raw`.
- **Location:** `app/actions/productContext.ts`
- **Hack:** Attacker guesses or enumerates `alertId` and sends a POST with `alertId=<victim_alert_id>` and malicious `rawDescription`, overwriting another user’s product context.
- **Fix:** Use the user-scoped server client and enforce ownership (or use service role only after verifying ownership):

```ts
// app/actions/productContext.ts
"use server";

import { createClient } from "@/utils/supabase/server";
import { revalidatePath } from "next/cache";

export async function updateAlertProductContext(formData: FormData) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return;

  const alertId = String(formData.get("alertId") || "").trim();
  const rawDescription = String(formData.get("rawDescription") || "");
  if (!alertId) return;

  // Use anon client: RLS ensures only own alerts are visible/updatable
  const { data: alert, error: fetchError } = await supabase
    .from("alerts")
    .select("id, user_id")
    .eq("id", alertId)
    .eq("user_id", user.id)
    .single();

  if (fetchError || !alert) return; // not found or not owner

  const { error } = await supabase
    .from("alerts")
    .update({ product_description_raw: rawDescription })
    .eq("id", alertId)
    .eq("user_id", user.id);

  if (!error) revalidatePath("/dashboard");
}
```

---

### C3. Link href in Reddit content — XSS via `javascript:` or `data:` URLs

- **Issue:** In `RedditPostContent.tsx`, markdown links `[text](url)` and plain URLs are rendered as `<a href={url}>`. The `url` is not validated, so `javascript:...` or `data:...` can execute in the user’s browser.
- **Location:** `components/dashboard/RedditPostContent.tsx` (e.g. around line 262: `href={url}`).
- **Hack:** Store or inject a lead body with `[click](javascript:alert(document.cookie))` or `[x](data:text/html,<script>...)`; when rendered, the link can run script in the victim’s session.
- **Fix:** Allow only `http`/`https`:

```ts
function safeHref(url: string): string {
  const u = (url || "").trim();
  if (/^https?:\/\//i.test(u)) return u;
  return "#"; // or return "" and don’t render as link
}
// When building the <a>:
const url = match.url || match.content;
const href = safeHref(url);
parts.push(
  <a key={...} href={href} target="_blank" rel="noopener noreferrer" ...>
    {match.type === 'link' ? match.content : url}
  </a>
);
```

Apply the same rule for “plain URL” matches so every link href is validated.

---

### C4. Hardcoded GAS webhook URL fallback

- **Issue:** In `app/actions/settings.ts`, `testWebhookViaWorker` uses `process.env.GAS_WEBHOOK_URL || "https://script.google.com/macros/s/AKfycby.../exec"`. The fallback is a real deploy URL; if env is unset in production, all tenants may hit the same script and the URL is exposed in code.
- **Location:** `app/actions/settings.ts` (around line 560).
- **Fix:** Do not fallback to a real URL. Use env only and fail clearly if missing:

```ts
const gasWebhookUrl = process.env.GAS_WEBHOOK_URL;
if (!gasWebhookUrl) {
  return { success: false, error: "GAS_WEBHOOK_URL is not configured" };
}
```

---

## 3. Medium Risks (Best Practice Gaps)

### M1. `processed_posts` RLS — All authenticated users see all rows

- **Issue:** Policy “Authenticated users can view processed_posts” allows any logged-in user to SELECT all rows. If this table encodes which posts were processed (e.g. per tenant or per alert), that can leak cross-tenant info.
- **Recommendation:** If `processed_posts` is per-tenant or per-alert, add a column (e.g. `user_id` or `alert_id`) and restrict SELECT with a policy like `auth.uid() = user_id` or via a join to `alerts`. If it is intentionally global, document that and accept the risk.

### M2. Debug / agent log fetches to localhost

- **Issue:** Multiple files send content or session-related data to `http://127.0.0.1:7244/ingest/...` (e.g. `lib/utils.ts`, `RedditPostContent.tsx`, `app/auth/callback/route.ts`, `app/login/actions.ts`). In production this fails, but the code still runs and could log sensitive data in dev.
- **Recommendation:** Remove these calls for production, or guard with `process.env.NODE_ENV === "development"` and a dedicated env flag (e.g. `ENABLE_AGENT_LOG`). Never ship production builds that send user content or session data to an external endpoint without consent and security review.

### M3. Middleware does not enforce auth

- **Issue:** Only session refresh runs in middleware (e.g. `proxy.ts` → `updateSession`). Unauthenticated users are not redirected at the edge; protection is in layout (e.g. dashboard layout).
- **Recommendation:** Acceptable if every protected route is behind a layout that checks auth and redirects. Document that and ensure no protected route is added without a layout guard. Optionally add a central middleware redirect for paths like `/dashboard/*` when there is no valid session to reduce reliance on each layout.

---

## 4. What You Did Right

- **RLS and migration order:** Applied migrations show `enable_rls_and_policies` and `add_leads_is_public_and_keyword_term` are applied after `fix_multi_tenant`, so RLS is enabled and leads policies (own + public) are in place.
- **Leads visibility:** “View own leads” (via `alerts.user_id`) and “View public leads” (`is_public = true`) are correctly combined (OR); private leads stay tenant-scoped.
- **LeadDetail by ID:** Detail view fetches by lead ID with the anon client; RLS ensures only own or public leads are returned — no IDOR.
- **deleteLead:** Server action uses user-scoped client and `getUser()`; RLS restricts deletes to own leads.
- **generate-reply API:** Checks `getUser()`, loads lead with anon client (RLS), then explicitly verifies `alert.user_id === user.id` before using the lead. Good defense in depth.
- **Dashboard layout:** Server-side `getUser()` and redirect to login/onboarding; dashboard routes are protected.
- **updateSettings (settings.ts):** Uses service role only after `getUser()` and uses `userId` for all project_settings and alerts updates; no cross-tenant writes.
- **Auth callback & login:** Service role is used only to read the current user’s `project_settings` and `alerts` for redirect logic; no cross-user access.
- **Gas-workers:** Use Script Properties (`SUPABASE_URL`, `SUPABASE_KEY`, etc.); no hardcoded secrets in repo.
- **Client vs server Supabase:** Browser uses anon key (`utils/supabase/client.ts`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`); service role is only in server-side modules (`lib/supabase.ts`), not in client bundles.
- **No raw HTML from user input:** No `dangerouslySetInnerHTML`; Reddit body is cleaned with `cleanRedditContent` (strip tags, entities, control chars) and rendered as React text/elements.
- **Supabase client usage:** Queries use the Supabase client API (parameterized); no raw SQL in app code, so no classic SQL injection from this layer.

---

## 5. Action Checklist

| Priority | Action |
|----------|--------|
| P0 | Add `getUser()` (and ownership check for alerts) to `updateGlobalSettings` and `updateAlertProductContext`; use user-scoped client for productContext or keep service role only after verifying ownership. |
| P0 | In `RedditPostContent`, validate all link `href` values (allow only `http`/`https`). |
| P0 | Remove hardcoded GAS webhook URL fallback; require `GAS_WEBHOOK_URL` in env. |
| P1 | Restrict or document `processed_posts` RLS; add tenant/alert scoping if needed. |
| P1 | Remove or gate debug fetches to `127.0.0.1:7244` (e.g. dev-only + env flag). |
| P2 | Document that auth is enforced in layout; consider middleware redirect for `/dashboard` when unauthenticated. |

---

*End of report.*
