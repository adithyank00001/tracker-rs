# Security Audit Report — Reddit Lead Gen
**Date:** February 16, 2026  
**Scope:** Complete project security review  
**Method:** Code review, environment variable analysis, Supabase security advisors

---

## Executive Summary

**Security Score: 7.5 / 10** (Improved from 6.5/10)

**Status:** Most critical issues from previous audit have been **FIXED**. However, **2 new critical issues** were discovered that require immediate attention.

---

## 🚨 CRITICAL ISSUES (Must Fix Immediately)

### C1. ⚠️ **EXPOSED SECRETS IN .env.local FILE**

**Severity:** CRITICAL  
**Risk Level:** Very High

**Issue:**
The `.env.local` file contains **ALL production secrets** including:
- Supabase Service Role Key (full database access)
- OpenAI API Key
- QStash Token
- Discord Bot Token
- Slack Client Secret
- Dodo Payments API Key
- Dodo Webhook Secret
- Upstash Redis Token
- CRON Secret

**Location:** `.env.local` (lines 1-34)

**Impact:**
- If this file is accidentally committed to git, all secrets would be exposed
- Anyone with access to your local machine can see all credentials
- If deployed to a public repository, attackers could gain full access to:
  - Your database (service role key bypasses all security)
  - Your payment system
  - Your AI services
  - All user data

**Fix Required:**
1. ✅ **GOOD:** File is already in `.gitignore` (line 34: `.env*`)
2. ⚠️ **ACTION NEEDED:** Verify the file has NEVER been committed:
   ```bash
   git log --all --full-history -- .env.local
   ```
3. ⚠️ **ACTION NEEDED:** Rotate ALL secrets immediately:
   - Generate new Supabase Service Role Key
   - Generate new OpenAI API Key
   - Generate new QStash Token
   - Generate new Discord Bot Token
   - Generate new Slack Client Secret
   - Generate new Dodo Payments API Key
   - Generate new Dodo Webhook Secret
   - Generate new Upstash Redis Token
   - Generate new CRON Secret
4. ⚠️ **ACTION NEEDED:** Use environment variables in production (Vercel, etc.) - never commit `.env.local`
5. ⚠️ **ACTION NEEDED:** Add `.env.local` to `.git/info/exclude` as extra protection

**Why This Matters:**
The Supabase Service Role Key can bypass ALL security rules (RLS - Row Level Security). An attacker with this key can:
- Read all user data
- Modify any database record
- Delete any data
- Access all tables without restrictions

---

### C2. **Unvalidated URL in LeadDetail Component**

**Severity:** CRITICAL  
**Risk Level:** High

**Issue:**
In `components/dashboard/LeadDetail.tsx` (line 174), the `lead.url` is used directly in an `<a href>` tag without validation. This could allow XSS (Cross-Site Scripting) attacks via `javascript:` or `data:` URLs.

**Location:** `components/dashboard/LeadDetail.tsx:174`

**Current Code:**
```tsx
<a
  href={lead.url}  // ⚠️ NOT VALIDATED
  target="_blank"
  rel="noopener noreferrer"
  className="flex items-center gap-2"
>
```

**Attack Scenario:**
If an attacker can inject a malicious URL like:
- `javascript:alert(document.cookie)`
- `data:text/html,<script>alert('XSS')</script>`

When a user clicks "View on Reddit", malicious code could execute in their browser session.

**Fix Required:**
Apply the same `safeHref` function that's already used in `RedditPostContent.tsx`:

```tsx
// Add this function or import from utils
function safeHref(url: string | null | undefined): string {
  const u = (url || "").trim();
  if (/^https?:\/\//i.test(u)) return u;
  return "#"; // or return "" to disable link
}

// Then use it:
<a
  href={safeHref(lead.url)}  // ✅ VALIDATED
  target="_blank"
  rel="noopener noreferrer"
  className="flex items-center gap-2"
>
```

**Note:** The `RedditPostContent.tsx` component already has this protection (line 186-190), but `LeadDetail.tsx` does not.

---

## ✅ FIXED ISSUES (From Previous Audit)

### ✅ F1. Server Action Authentication
**Status:** FIXED  
**Location:** `app/actions/globalSettings.ts` and `app/actions/productContext.ts`

Both functions now properly check authentication:
- ✅ `getUser()` is called before any database operations
- ✅ User ownership is verified before updates
- ✅ Unauthorized requests are rejected

### ✅ F2. Link href Validation in Reddit Content
**Status:** FIXED  
**Location:** `components/dashboard/RedditPostContent.tsx`

The `safeHref()` function (lines 186-190) now validates all URLs:
- ✅ Only allows `http://` and `https://` URLs
- ✅ Blocks `javascript:` and `data:` URLs
- ✅ Returns `#` for invalid URLs

### ✅ F3. GAS Webhook URL Fallback
**Status:** FIXED  
**Location:** `app/actions/settings.ts:564-570`

The hardcoded fallback URL has been removed:
- ✅ Now requires `GAS_WEBHOOK_URL` environment variable
- ✅ Returns clear error if not configured
- ✅ No fallback to hardcoded URL

---

## ⚠️ MEDIUM RISKS (Best Practice Improvements)

### M1. Debug Code Sending Data to Localhost

**Severity:** Medium  
**Risk Level:** Low-Medium

**Issue:**
Multiple files send debug data to `http://127.0.0.1:7244/ingest/...`:
- `lib/utils.ts` (multiple locations)
- `components/dashboard/RedditPostContent.tsx` (3 locations)
- `app/actions/settings.ts` (3 locations)
- `app/actions/validate-subreddit.ts` (1 location)

**Impact:**
- In production, these requests fail silently
- In development, sensitive data (user content, session info) is sent to localhost
- Could expose user data if debug server is misconfigured

**Recommendation:**
Wrap all debug fetches with environment check:

```ts
if (process.env.NODE_ENV === "development" && process.env.ENABLE_AGENT_LOG === "true") {
  fetch("http://127.0.0.1:7244/ingest/...", ...).catch(() => {});
}
```

Or remove them entirely for production builds.

**Files Affected:**
- `lib/utils.ts` (lines 59, 162, 218, 241, 265)
- `components/dashboard/RedditPostContent.tsx` (lines 29, 39, 54)
- `app/actions/settings.ts` (lines 546, 597, 629)
- `app/actions/validate-subreddit.ts` (line 55)

---

### M2. GAS Webhook URLs in Documentation

**Severity:** Low  
**Risk Level:** Low

**Issue:**
`WEBHOOK_SETUP.md` contains actual Google Apps Script webhook URLs (lines 8, 52).

**Impact:**
- URLs are publicly visible in documentation
- Could allow unauthorized access if URLs are not properly secured

**Recommendation:**
- Replace with placeholder URLs: `https://script.google.com/macros/s/YOUR_SCRIPT_ID/exec`
- Add note: "Replace YOUR_SCRIPT_ID with your actual script deployment ID"

---

### M3. Supabase Security Advisors Warnings

**Severity:** Low  
**Risk Level:** Low

**Issues Found by Supabase:**
1. **Function Search Path Mutable** (WARN)
   - Function `public.update_updated_at_column` has mutable search_path
   - **Remediation:** Set `search_path` parameter in function definition

2. **Leaked Password Protection Disabled** (WARN)
   - Supabase Auth leaked password protection is disabled
   - **Remediation:** Enable in Supabase Dashboard → Authentication → Password Security

**Recommendation:**
- Fix function search_path for better security
- Enable leaked password protection to prevent use of compromised passwords

---

## ✅ WHAT YOU DID RIGHT

1. **✅ Environment Variables:** `.env.local` is properly excluded from git (`.gitignore` line 34)
2. **✅ Authentication:** All protected routes check authentication properly
3. **✅ RLS Policies:** Database uses Row Level Security (RLS) for multi-tenant isolation
4. **✅ Input Validation:** Most user inputs are validated before database operations
5. **✅ Service Role Key:** Service role key is only used server-side, never exposed to client
6. **✅ Webhook Verification:** Dodo webhook properly verifies signatures before processing
7. **✅ SQL Injection Protection:** Using Supabase client API (parameterized queries) prevents SQL injection
8. **✅ XSS Protection:** Most user content is sanitized before rendering
9. **✅ Link Security:** Most links use `rel="noopener noreferrer"` to prevent tabnabbing

---

## 📋 ACTION CHECKLIST

### Immediate Actions (Do Today)

| Priority | Action | Status |
|----------|--------|--------|
| **P0** | **Rotate ALL secrets in .env.local** (Supabase, OpenAI, QStash, Discord, Slack, Dodo, Upstash, CRON) | ⚠️ TODO |
| **P0** | **Fix LeadDetail.tsx URL validation** - Add `safeHref()` function | ⚠️ TODO |
| **P0** | **Verify .env.local was never committed** - Run `git log --all --full-history -- .env.local` | ⚠️ TODO |

### High Priority (This Week)

| Priority | Action | Status |
|----------|--------|--------|
| **P1** | **Remove or gate debug fetches** - Add environment checks for `127.0.0.1:7244` calls | ⚠️ TODO |
| **P1** | **Update WEBHOOK_SETUP.md** - Replace real URLs with placeholders | ⚠️ TODO |
| **P1** | **Enable Supabase leaked password protection** - Dashboard → Auth → Password Security | ⚠️ TODO |

### Medium Priority (This Month)

| Priority | Action | Status |
|----------|--------|--------|
| **P2** | **Fix Supabase function search_path** - Update `update_updated_at_column` function | ⚠️ TODO |
| **P2** | **Add .env.local to .git/info/exclude** - Extra protection against accidental commits | ⚠️ TODO |

---

## 🔒 SECURITY BEST PRACTICES RECOMMENDATIONS

1. **Secret Management:**
   - ✅ Use environment variables (already doing)
   - ✅ Never commit secrets (already doing)
   - ⚠️ Consider using a secret management service (AWS Secrets Manager, Vercel Environment Variables, etc.)

2. **Code Review:**
   - ✅ Most security issues from previous audit are fixed
   - ⚠️ Add security checklist to PR template
   - ⚠️ Consider automated security scanning (Snyk, Dependabot)

3. **Monitoring:**
   - ⚠️ Set up alerts for failed authentication attempts
   - ⚠️ Monitor for unusual database access patterns
   - ⚠️ Log all webhook events for audit trail

4. **Dependencies:**
   - ✅ Dependencies appear up-to-date
   - ⚠️ Regularly run `npm audit` to check for vulnerabilities
   - ⚠️ Consider automated dependency updates (Dependabot)

---

## 📊 SECURITY METRICS

- **Critical Issues:** 2 (down from 4 in previous audit)
- **Medium Issues:** 3 (same as previous audit)
- **Fixed Issues:** 3 (from previous audit)
- **Overall Score:** 7.5/10 (improved from 6.5/10)

---

## 🎯 SUMMARY

**Good News:**
- Most critical issues from the previous audit have been fixed
- Authentication and authorization are properly implemented
- Most XSS vulnerabilities have been addressed

**Critical Actions Needed:**
1. **Rotate all secrets immediately** - The `.env.local` file contains production credentials
2. **Fix LeadDetail.tsx URL validation** - Add `safeHref()` function to prevent XSS

**Next Steps:**
1. Address the 2 critical issues today
2. Fix medium-priority issues this week
3. Implement security best practices for ongoing protection

---

*End of Security Audit Report - February 16, 2026*
