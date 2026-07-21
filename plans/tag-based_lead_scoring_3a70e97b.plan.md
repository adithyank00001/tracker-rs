# Tag-based lead scoring implementation

## Current state

- **Gas-worker/gas-worker-2.js** (lines ~1688–1706): Score is `baseScore(primary_intent) * confidence`, clamped 40–100. Only **primary_intent** is used; **intent_tags** (multiple) and **poster_type** are not used in the formula.
- **Leads table:** Has `opportunity_score`, `intent_tags`, `ai_confidence`, `poster_type`, `primary_intent`. No `num_comments` or Reddit `score`; no `priority` column.
- **Worker 3:** Reads `opportunity_score` for notifications; no HOT/WARM/COLD routing yet.

## Target behavior

1. **Single scoring function** that takes AI result + optional post metadata and returns `{ opportunity_score, priority, action }`.
2. **Formula order:** Off Topic / no-tags early exit → tag weighted average → confidence penalty → poster type rules → clamp 0–100 → priority.
3. **Priority** used later for routing (instant_alert vs daily_digest); for v1 we can derive it from score in Worker 3 without a DB column.

---

## 1. Add `computeOpportunityScore` in Worker 2

**File:** Gas-worker/gas-worker-2.js

**Location:** Add a new function above `updateLeadAsFiltered` (e.g. around line ~1900), so it can be called from the Stage 2 flow after parsing the AI response.

**Signature (JS):**

```js
/**
 * @param {{
 *   intent_tags: string[],
 *   ai_confidence: number|null|undefined,
 *   poster_type: string|null|undefined,
 *   primary_intent: string
 * }} aiResult
 * @param {{ num_comments?: number, score?: number }=} postMetadata - optional, for future use
 * @returns {{ opportunity_score: number, priority: string, action: string }}
 */
function computeOpportunityScore(aiResult, postMetadata) { ... }
```

**Implementation steps (inside the function):**

- **Step 1 – TAG_BASE_SCORES constant**  
  Use the following mapping (see **UPDATE TO TAG BASE SCORES** below for Sales Potential = 95 rationale):

```js
var TAG_BASE_SCORES = {
  'Sales Potential': 95,          // Can reach 100 in rare cases (unicorn lead)
  'Competitor Switch': 85,
  'Pain Point': 75,
  'Marketing Potential': 70,
  'Educational Marketing': 60,
  'Future Buyer Signal': 55,
  'General Discussion': 25,
  'Competitor Mention': 10,
  'Off Topic': 0
};
```

  Any tag not in this map is ignored (unknown tag).

- **Step 2 – Early exits (before any scoring):**
  - If `intent_tags` is missing or not an array or length 0 → return `{ opportunity_score: 0, priority: 'NOISE', action: 'ignore' }`.
  - If any tag is `"Off Topic"` → return `{ opportunity_score: 0, priority: 'NOISE', action: 'ignore' }`.

- **Step 3 – Filter and sort tags:**  
  Keep only tags that exist in TAG_BASE_SCORES. Sort by base score descending (strongest first).

- **Step 4 – Weighted average:**
  - 1 tag: `baseScore = TAG_BASE_SCORES[tag]`.
  - 2 tags: `baseScore = tag1Score * 0.7 + tag2Score * 0.3`.
  - 3+ tags: `baseScore = tag1*0.6 + tag2*0.25 + tag3*0.15` (ignore 4th and beyond).  
  Round to one decimal or integer for intermediate steps; final score will be rounded at the end.

- **Step 5 – Confidence penalty:**  
  `conf = aiResult.ai_confidence`; if null/undefined, use `0.5`.  
  - `conf >= 0.8` → multiplier 1.0  
  - `conf >= 0.6` → 0.9  
  - `conf >= 0.4` → 0.75  
  - else → 0.6  
  Then: `scoreAfterConfidence = baseScore * multiplier`.

- **Step 6 – Poster type rules:**
  - If `poster_type === 'competitor'` → `finalScore = Math.min(scoreAfterConfidence, 15)` (cap at 15).
  - Else if `poster_type === 'partner_builder'` and `intent_tags` includes `"Marketing Potential"` → add 10 to current score.
  - Else (seeker or null/undefined): treat null as seeker, no change.

- **Step 7 – Clamp and round:**  
  `opportunity_score = Math.max(0, Math.min(100, Math.round(finalScore)))`.

- **Step 8 – Priority and action:**
  - `score >= 75` → `priority: 'HOT'`, `action: 'instant_alert'`
  - `score >= 50` → `priority: 'WARM'`, `action: 'daily_digest'`
  - `score >= 25` → `priority: 'COLD'`, `action: 'dashboard_only'`
  - `score < 25` → `priority: 'NOISE'`, `action: 'ignore'`

Return `{ opportunity_score, priority, action }`.

**Edge cases to handle explicitly:**

- All tags unknown after filter → treat as no tags, return 0.
- `postMetadata` unused in v1; leave parameter for future (e.g. num_comments/score from Reddit).

---

## UPDATE TO TAG BASE SCORES

**Change:** Set **"Sales Potential"** base score from 90 to **95**.

**Reasoning:**

- **User psychology:** Posts that can reach up to 100/100 feel more satisfying than capping at ~90.
- **Marketing:** Enables messaging like "Find 100-score perfect leads" on the landing page.
- **Rarity:** With 95 as the base, only very rare posts (Sales Potential + multiple high tags + high confidence + bonuses) will hit 100.
- **Typical distribution:** Most posts will still score 50–95; 100 becomes a "unicorn lead" tier.

**NEW TAG_BASE_SCORES (final):**

| Tag | Base score | Note |
|-----|------------|------|
| Sales Potential | **95** | Changed from 90 – can reach 100 in rare cases |
| Competitor Switch | 85 | No change |
| Pain Point | 75 | No change |
| Marketing Potential | 70 | No change |
| Educational Marketing | 60 | No change |
| Future Buyer Signal | 55 | No change |
| General Discussion | 25 | No change |
| Competitor Mention | 10 | No change |
| Off Topic | 0 | No change |

**Expected behavior:**

- Single "Sales Potential" post with perfect confidence: ~95.
- Multiple strong tags (Sales + Competitor Switch + Pain): ~90.
- Multiple perfect signals + partner_builder bonus: can reach 100 (extremely rare, &lt;1–2% of leads).
- Typical hot leads: 85–95 range.
- Normal leads: 50–85 range.

This is the **only** change to the tag base scores; weighted average, confidence penalties, poster_type rules, and order of operations remain as designed.

---

## 2. Replace current score calculation in Stage 2

**File:** Gas-worker/gas-worker-2.js

**Current block to replace (lines ~1688–1706):** The existing `BASE_SCORE_BY_INTENT` and `baseScore * confidence` logic.

**New flow:**

- After validation of `analysisData` and **only when `!isNoise`** (in the "opportunity found" branch, after the `isNoise` early return):
  - Call: `var scoringResult = computeOpportunityScore(analysisData, {});`
  - Set: `analysisData.opportunity_score = scoringResult.opportunity_score;`
  - Optionally attach for logging: `analysisData.priority = scoringResult.priority;` and `analysisData.action = scoringResult.action;`
  - Keep existing `suggested_angle` fallback and `logWithDebug` lines; add one log for `priority` (e.g. "Priority: HOT").

- Do **not** call `computeOpportunityScore` for noise leads; they are handled by `updateLeadAsFiltered`.

---

## 3. Database and Worker 3 (optional for v1)

- **Leads table:** No new columns required for v1. Optionally later: add `priority` (TEXT) if you want to persist and query by it.
- **Worker 3:** For v1, derive priority from `opportunity_score` if needed (e.g. score >= 75 → HOT). No change required unless you add routing logic.

---

## 4. TypeScript types (app side)

**File:** types.ts

- Optional: add `priority` and `action` to the lead type if you persist or display them. Omit for v1 if not used.

---

## 5. Testing and validation

- **Manual test in Worker 2:** Call `computeOpportunityScore` with fixed inputs and log the result (e.g. from script editor or a small test helper).

- **Scenarios to verify:**
  - `["Sales Potential"]` with high confidence → ~95 (HOT).
  - `["Sales Potential", "Pain Point"]` → ~85–86 (weighted).
  - `["Sales Potential", "General Discussion"]` → weighted toward 95 (~85).
  - High tags but `ai_confidence: 0.4` → score reduced by 0.75.
  - `poster_type: 'competitor'` → score ≤ 15.
  - `poster_type: 'partner_builder'` + `["Marketing Potential"]` → 70 + 10 = 80.
  - `intent_tags: []` or `["Off Topic"]` → 0, NOISE.
  - `["Off Topic", "Sales Potential"]` → 0 (Off Topic overrides).
  - Sales Potential + strong tags + partner_builder bonus → can reach 100 in rare cases.

---

## 6. Order of operations (summary)

```mermaid
flowchart LR
  A[AI result] --> B{Off Topic or no tags?}
  B -->|Yes| C[Return 0, NOISE]
  B -->|No| D[Weighted tag score]
  D --> E[Confidence penalty]
  E --> F[Poster rules: competitor cap, partner_builder +10]
  F --> G[Clamp 0-100, round]
  G --> H[Assign priority and action]
  H --> I[Set analysisData.opportunity_score]
  I --> J[updateLeadWithAnalysis]
```

---

## 7. Files to touch

| File | Change |
|------|--------|
| Gas-worker/gas-worker-2.js | Add `computeOpportunityScore` with TAG_BASE_SCORES (Sales Potential = 95); replace current score block with call to it and assignment of `analysisData.opportunity_score` (and optional priority/action for logging). |
| types.ts | Optional: add `priority` and `action` to lead type if you persist or use them in the app. |

No migration required for v1.
