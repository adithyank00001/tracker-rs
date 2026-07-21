# process-power-search

Supabase Edge Function for Power Search lead AI processing (fan-out: one invocation per inserted lead).

## Trigger

- **Database Webhook** on `leads` INSERT when `is_power_search = true` and `processing_status = 'new'`.
- Either use the trigger from migration `20260301000000_create_power_search_webhook.sql`, or configure **Database → Webhooks** in the Supabase Dashboard to POST to this function.

## Environment / Secrets

Set these in **Supabase Dashboard → Edge Functions → process-power-search → Settings** (or via `supabase secrets set`):

| Variable | Required | Description |
|----------|----------|-------------|
| `SUPABASE_URL` | Yes | Project URL, e.g. `https://YOUR_REF.supabase.co` (usually set by Supabase automatically) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Service role key (bypasses RLS for lead/alert/settings reads and lead updates) |
| `OPENAI_API_KEY` | Yes | OpenAI API key for `gpt-4o-mini` (Stage 1 + Stage 2) |

## Flow

1. Parse webhook body; if `record.is_power_search !== true` or `record.processing_status !== 'new'` → return 200 (skip).
2. Fetch `alerts.user_id` by `record.alert_id`, then `project_settings.product_description_raw` by `user_id`.
3. **Stage 1 (Binary Relevance):** OpenAI gpt-4o-mini; if not relevant → update lead `processing_status = 'discarded'`, return 200.
4. **Stage 2 (Sales Intelligence):** OpenAI gpt-4o-mini JSON; parse, normalize, compute opportunity score. Includes **`is_seo_opportunity`** from the post **title** only (same rules as GAS Worker 2). If noise (off_topic/competitor) → update `processing_status = 'filtered'`; else → update `processing_status = 'ready'` and write AI fields (matches GAS Worker 2 and Next.js frontend).
5. Return 200 in all cases so the webhook does not retry.

## Response

Always returns HTTP 200 with a JSON body, e.g. `{ "ok": true, "leadId": "...", "result": "ready" | "discarded" | "filtered" }` or `{ "ok": true, "skipped": "..." }` or `{ "ok": false, "error": "..." }`.

---

## Post-deploy checklist

After the migration `20260301000000_create_power_search_webhook.sql` is applied and the trigger `trigger_notify_process_power_search` exists:

1. **Deploy this Edge Function**
   - From repo root: `npx supabase functions deploy process-power-search --no-verify-jwt` (requires `supabase login` or `SUPABASE_ACCESS_TOKEN`).
   - Or deploy via Supabase Dashboard → Edge Functions → Deploy.

2. **Configure the database so the trigger can call the function**
   - The trigger uses `pg_net.http_post` and reads `app.settings.supabase_url` (and optionally `app.settings.service_role_key`) from your DB.
   - In SQL Editor (or a small migration), set these so the trigger can reach your project:
     - `supabase_url`: your project URL, e.g. `https://YOUR_REF.supabase.co`
     - `service_role_key`: (optional) if you want the trigger to send `Authorization: Bearer <key>` on the webhook request. If unset, the trigger still fires but without auth; you can rely on Edge Function JWT verification or network restrictions.

3. **Set Edge Function secrets**
   - In **Supabase Dashboard → Edge Functions → process-power-search → Settings**, set:
     - `OPENAI_API_KEY` (required for Stage 1 + Stage 2).
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are often set automatically for Edge Functions; if not, add them.

4. **Optional cleanup**
   - The old GAS trigger `"gas 5  ai processor "` has been dropped by migration `drop_gas_5_processor_trigger`. You can remove `Gas-worker/gas-processor-of-5.js` from the repo if you no longer need it.
