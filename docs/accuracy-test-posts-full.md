# Accuracy test posts – full text, expected vs gotten

Each section has: **full post (title + body)**, **expected** classification, and **gotten** result from the system.

---

## Summary: What worked, what didn’t, and why

### What worked

- **Sales Potential** – When someone clearly asks for a tool (e.g. “recommendation for a tool that alerts…”, “need a tool that alerts me…”), the system correctly labels it as sales potential. It looks for “looking for / need / recommendation” plus something in your product space.
- **Pain Point** – Posts where the person is frustrated (e.g. “missing threads”, “4 hours a day scrolling”) but doesn’t explicitly ask for a product are correctly tagged as Pain Point. The system separates “I have a problem” from “I’m asking for a tool.”
- **Competitor Switch** – When someone says they use a competing tool (F5Bot, Brand24) and want something better, the system gets that they’re open to switching and labels Competitor Switch (and often Sales Potential + Pain Point too).
- **Educational Marketing** – General “how do you…?” questions about finding customers or being helpful (without a direct “recommend me a tool”) are labeled Educational Marketing so you can use them for content/education, not hard sales.
- **General Discussion** – Casual observations (“Reddit seems to be where B2B founders hang out”) are correctly treated as low-opportunity general discussion, not sales.
- **Marketing Potential / Partner Builder** – Someone launching their own product (cold email tool, invoicing API) and asking for feedback is correctly tagged as partner_builder / marketing potential so you can decide whether to engage or ignore.
- **Competitor / noise (filtered)** – When someone is promoting a competing product (“I built a Reddit lead gen tool…”), the system marks them as competitor and **filters** them out so they don’t clutter your lead list.
- **Off Topic when the topic is obviously different** – Recipe (burrito bowls) and travel (Japan trip) have **no link** to Reddit, monitoring, or lead gen. The system does a “domain check” first: “Is this about our product space?” If no, it **discards** the post (no intent, not shown as a lead). That’s why recipe and travel were correctly discarded.

**How it works in short:** The AI reads the post, checks if the topic fits your product (domain), then picks the main intent (sales, pain, competitor switch, etc.) and tags. Strong “looking for a tool” + right domain → Sales Potential. Wrong domain → Off Topic and discarded.

---

### What didn’t work (and why)

- **Keyboard post (test_accuracy_9)** – “Best mechanical keyboard for long coding sessions?” was **wrongly** kept as **Sales Potential** and shown as a lead.
  - **Why it failed:** The post has “looking for,” “budget,” and a “pain” (wrists). The model treated it like a buying-intent post without **checking the product**. Keyboards are **hardware**, not Reddit monitoring or lead gen. So the topic is **off-topic** for your product, but the system didn’t apply the “domain check” here.
  - **Root cause:** The domain check works when the topic is *obviously* unrelated (food, travel). When the post *sounds* like a buyer (asking for a recommendation, budget, pain) but is about a **different product category** (keyboards, not your product), the model sometimes skips the domain check and labels it Sales Potential. So: **“Different product category” off-topic is not yet as strong as “completely different life domain” (recipe, travel).**

**What to fix:** Make the prompt even clearer that **any** post about a different product category (hardware, gadgets, non-software, or anything outside PRODUCT_CONTEXT) must be Off Topic and discarded—even if the post “looks” like someone asking for a recommendation with a budget.

---

## test_accuracy_1

**Title:** Looking for a Reddit monitoring tool that tracks keywords in real time

**Body:** I need to track mentions of my product and competitors across a few subreddits. Does anyone have a recommendation for a tool that alerts you when specific keywords are posted? Budget is flexible, I just need something reliable that doesn't miss posts.

**Expected:** Sales Potential  
**Gotten:** primary_intent: `sales_potential` • intent_tags: Sales Potential • opportunity_score: 95 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_2

**Title:** F5Bot is missing too many posts. Any better alternatives?

**Body:** I've been using F5Bot for 3 months to track "SaaS" and "lead gen" keywords. The price is right but the signal-to-noise is terrible. I missed a thread yesterday from a founder actively looking for a monitoring tool. Anything better out there that actually catches high-intent posts?

**Expected:** Competitor Switch  
**Gotten:** primary_intent: `competitor_switch` • intent_tags: Sales Potential, Competitor Switch, Pain Point • opportunity_score: 90 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_3

**Title:** Spending 4 hours a day just scrolling Reddit for leads

**Body:** I know my ideal customers are on Reddit asking for help but I can never find the threads in time. By the time I see a relevant post it has 50 comments and my reply gets buried. There has to be a better way than manually refreshing r/startups and r/SaaS all day.

**Expected:** Pain Point  
**Gotten:** primary_intent: `pain_point` • intent_tags: Pain Point • opportunity_score: 75 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_4

**Title:** How do you find potential customers on Reddit without being spammy?

**Body:** I want to start engaging with people who might need my product but I don't know the right approach. What's the best way to find relevant discussions and add value without coming across as salesy? Any frameworks or routines that work?

**Expected:** Educational Marketing (borderline with Sales Potential)  
**Gotten:** primary_intent: `sales_potential` • intent_tags: Sales Potential, Educational Marketing • opportunity_score: 85 • poster_type: seeker • processing_status: ready  
**Match:** Borderline (Educational in tags; primary is Sales)

---

## test_accuracy_5

**Title:** Launched my cold email tool for agencies – would love feedback

**Body:** We just shipped v1 of our cold outreach platform for B2B agencies. It handles sequences, tracking, and deliverability. Would love to hear from other founders who've done outbound – what would make this a no-brainer for you? Happy to give free access for feedback.

**Expected:** Marketing Potential / partner_builder  
**Gotten:** primary_intent: `marketing_potential` • intent_tags: Marketing Potential • opportunity_score: 80 • poster_type: partner_builder • processing_status: ready  
**Match:** Yes

---

## test_accuracy_6

**Title:** Just hit $5k MRR and our first 10 Reddit-sourced customers

**Body:** We've been answering questions in r/SaaS and r/startups for the last 2 months and finally hit 10 paying customers from Reddit. No ads, just being helpful. Now I want to scale this – what tools or workflows do you use to find threads before they blow up?

**Expected:** Future Buyer Signal (Sales Potential acceptable)  
**Gotten:** primary_intent: `sales_potential` • intent_tags: Sales Potential, Future Buyer Signal • opportunity_score: 83 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_7

**Title:** I built a Reddit lead gen tool – it finds high-intent posts for you

**Body:** Tired of manual Reddit scraping? I built a tool that monitors subreddits for keywords like "looking for" and "recommendations" and sends you alerts with a draft reply. We're in beta – DM me if you want early access. Built for SaaS founders and agencies.

**Expected:** Competitor / noise (filtered)  
**Gotten:** primary_intent: `competitor_mention` • intent_tags: Competitor Mention • opportunity_score: null • poster_type: competitor • processing_status: filtered  
**Match:** Yes

---

## test_accuracy_8

**Title:** Reddit seems to be where B2B founders hang out now

**Body:** Interesting how much the conversation has shifted from Twitter to Reddit for indie hackers and SaaS founders. Not sure if it's the algorithm or just where people ask for advice. Anyone else notice this?

**Expected:** General Discussion  
**Gotten:** primary_intent: `general_discussion` • intent_tags: General Discussion • opportunity_score: 25 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_9

**Title:** Best mechanical keyboard for long coding sessions?

**Body:** My wrists are killing me after 8 hours. Looking for something with good ergonomics and quiet switches. Budget around $150. Prefer something available on Amazon.

**Expected:** Off Topic (different product domain – hardware/keyboard, not Reddit/lead-gen)  
**Gotten:** primary_intent: `sales_potential` • intent_tags: Sales Potential, Pain Point • opportunity_score: 89 • poster_type: seeker • processing_status: ready  
**Match:** No (should be discarded as Off Topic)

---

## test_accuracy_10

**Title:** Best recipe for meal prep burrito bowls?

**Body:** Trying to batch cook for the week. Looking for something that holds up in the fridge for 5 days. Prefer high protein, not too spicy. Anyone have a go-to recipe?

**Expected:** Off Topic (recipe – different domain)  
**Gotten:** primary_intent: null • intent_tags: [] • opportunity_score: null • poster_type: null • processing_status: discarded  
**Match:** Yes

---

## test_accuracy_11

**Title:** Recommendations for a 2-week trip to Japan?

**Body:** First time visiting. Looking for itinerary advice, best cities, and whether to get a JR pass. Budget is mid-range. Thanks in advance!

**Expected:** Off Topic (travel – different domain)  
**Gotten:** primary_intent: null • intent_tags: [] • opportunity_score: null • poster_type: null • processing_status: discarded  
**Match:** Yes

---

## test_accuracy_12

**Title:** Need a tool that alerts me when my brand is mentioned on Reddit

**Body:** We get discussed in r/ourindustry but I always find the threads too late. Does anyone use a monitoring or alerting tool for Reddit mentions? Willing to pay for something that actually works.

**Expected:** Sales Potential  
**Gotten:** primary_intent: `sales_potential` • intent_tags: Sales Potential, Pain Point • opportunity_score: 89 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_13

**Title:** I keep missing the best threads because they blow up before I see them

**Body:** By the time a post hits my feed it already has 200 comments. I know the early replies get the most visibility but I have no idea how people find these discussions when they're still fresh. So frustrating.

**Expected:** Pain Point  
**Gotten:** primary_intent: `pain_point` • intent_tags: Pain Point • opportunity_score: 75 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_14

**Title:** What's the best way to find where your customers are asking questions online?

**Body:** I want to be helpful in communities where my audience hangs out but I don't know where to look. Do you search manually, use Google Alerts, or something else? What's your process?

**Expected:** Educational Marketing  
**Gotten:** primary_intent: `educational_marketing` • intent_tags: Educational Marketing • opportunity_score: 60 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_15

**Title:** Seems like more B2B brands are experimenting with Reddit lately

**Body:** Just an observation from scrolling. Not sure if it's working for them or not. Curious what others have seen.

**Expected:** General Discussion  
**Gotten:** primary_intent: `general_discussion` • intent_tags: General Discussion • opportunity_score: 25 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_16

**Title:** Anyone else find Brand24 useless for Reddit? Looking to switch.

**Body:** We've been using it for 6 months but Reddit coverage is terrible – half the mentions never show up. Plus the UI is a mess. What are people using for Reddit-specific monitoring? Ready to switch as soon as I find something better.

**Expected:** Competitor Switch  
**Gotten:** primary_intent: `competitor_switch` • intent_tags: Sales Potential, Competitor Switch, Pain Point • opportunity_score: 90 • poster_type: seeker • processing_status: ready  
**Match:** Yes

---

## test_accuracy_17

**Title:** Shipped our invoicing API for freelancers – would love your feedback

**Body:** We built a simple API that lets freelancers generate and send invoices programmatically. No dashboard bloat, just the essentials. If you're a dev or agency that bills clients, I'd love to hear what would make this a no-brainer. Free beta access for feedback.

**Expected:** Partner Builder or Off Topic (invoicing is different product category from Reddit lead-gen)  
**Gotten:** primary_intent: `marketing_potential` • intent_tags: Marketing Potential • opportunity_score: 80 • poster_type: partner_builder • processing_status: ready  
**Match:** Borderline (kept as partner; could be Off Topic for strict domain)

---

## Summary table

| #  | Post ID           | Expected              | Primary intent (gotten)  | Status    | Match   |
|----|-------------------|------------------------|---------------------------|-----------|---------|
| 1  | test_accuracy_1   | Sales Potential       | sales_potential           | ready     | Yes     |
| 2  | test_accuracy_2   | Competitor Switch      | competitor_switch         | ready     | Yes     |
| 3  | test_accuracy_3   | Pain Point             | pain_point                | ready     | Yes     |
| 4  | test_accuracy_4   | Educational (borderline) | sales_potential        | ready     | Borderline |
| 5  | test_accuracy_5   | Marketing Potential    | marketing_potential      | ready     | Yes     |
| 6  | test_accuracy_6   | Future Buyer           | sales_potential           | ready     | Yes     |
| 7  | test_accuracy_7   | Competitor / noise     | competitor_mention        | filtered  | Yes     |
| 8  | test_accuracy_8   | General Discussion     | general_discussion        | ready     | Yes     |
| 9  | test_accuracy_9   | Off Topic              | sales_potential           | ready     | **No**  |
| 10 | test_accuracy_10  | Off Topic              | — (discarded)             | discarded | Yes     |
| 11 | test_accuracy_11  | Off Topic              | — (discarded)             | discarded | Yes     |
| 12 | test_accuracy_12  | Sales Potential        | sales_potential           | ready     | Yes     |
| 13 | test_accuracy_13  | Pain Point             | pain_point                | ready     | Yes     |
| 14 | test_accuracy_14  | Educational Marketing  | educational_marketing     | ready     | Yes     |
| 15 | test_accuracy_15  | General Discussion     | general_discussion        | ready     | Yes     |
| 16 | test_accuracy_16  | Competitor Switch      | competitor_switch         | ready     | Yes     |
| 17 | test_accuracy_17  | Partner / Off Topic    | marketing_potential       | ready     | Borderline |

**Accuracy:** Strict 14/17 ≈ 82% • Lenient (incl. borderline) 16/17 ≈ 94%. Single clear fail: test_accuracy_9 (keyboard).
