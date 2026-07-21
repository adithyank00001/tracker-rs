"use client";

import { RevealOnScroll } from "@/components/RevealOnScroll";
import { TestimonialsColumn } from "@/components/testimonials-columns-1";
import user1 from "@/app/user1.png";
import user2 from "@/app/user2.png";
import user3 from "@/app/user3.png";
import user4 from "@/app/user4.png";
import user5 from "@/app/user5.png";
import user6 from "@/app/user6.png";
import user7 from "@/app/user7.png";
import user8 from "@/app/user8.png";
import user9 from "@/app/user9.png";
import user10 from "@/app/user10.png";

type Tone = "success" | "warning" | "danger";

const testimonials = [
  {
    text: "The core of this service is awesome and so useful. It really makes my progress in finding customers faster. I even use it to get ideas from people discussions. Totally worths.I need to work easier with it.",
    image: user1.src,
    name: "Arta",
    role: "Solo founder",
    twitterUrl: "https://x.com/arta_head",
  },
  {
    text: "LeadRabbit makes me feel hopeful finding potential leads from reddit. I can see how it can improve quality traffic into my SaaS from day 1. Try it if you're serious about distribution!",
    image: user2.src,
    name: "Rendy",
    role: "Solo Founder",
    twitterUrl: "https://x.com/rrosanza",
  },
  {
    text: "Really good tool that is actually helpful and provides clarity, good quality leads and the Ux is good . love it man ",
    image: user3.src,
    name: "Nikolas Sapa",
    role: "Solo Founder",
    twitterUrl: "https://x.com/NikolasSapa",
  },
  {
    text: "This is super valuable! Reddit is a goldmine for SaaS leads because people are already actively looking for solutions. Most founders just don't have the time to monitor relevant subreddits consistently. super quality leads ",
    image: user4.src,
    name: "Hamza",
    role: "Solo Founder",
    twitterUrl: "https://x.com/itstoorhamza",
  },
  {
    text: "🔥😭\nWorks like a charm, I get hot lead from subreddit posts that just happened🙌\nOne helpful tool for my SaaS added!💪",
    image: user5.src,
    name: "Revgen",
    role: "Solo Founder",
    twitterUrl: "https://x.com/revgen__",
  },
  {
    text: "Hi Adithyan, really impressed with LeadRabbit—love how it's automating Reddit lead gen.",
    image: user6.src,
    name: "Tech zenith",
    role: "Solo Founder",
    twitterUrl: "https://x.com/The_Nush818",
  },
  {
    text: `LeadRabbit helped me find real Reddit conversations, turn them into genuine connections, and even land customers—all without the manual grind. The AI drafts sound exactly like me, so every reply feels authentic, not robotic.`,
    image: user7.src,
    name: "Eduardo J Aleman",
    role: "Solo Founder",
    twitterUrl: "https://x.com/eduardojaleman",
  },
  {
    text: "Nice. Always interesting to see tools helping founders get early users. ",
    image: user8.src,
    name: "Vipul",
    role: "Solo Founder",
    twitterUrl: "https://x.com/vipul20_",
  },
  {
    text: "Sounds like a cool project. Thanks for the great deal!",
    image: user9.src,
    name: "VipVictor Kildahl",
    role: "Solo Founder",
    twitterUrl: "https://x.com/VictorKildahl",
  },
  {
    text: "Smart idea. This is underrated for finding early users.  ",
    image: user10.src,
    name: "Ram",
    role: "Solo Founder",
    twitterUrl: "https://x.com/Rambuilds",
  },
];

interface BadgeCellData {
  badge: string;
  subtext: string;
  tone: Tone;
}

interface ComparisonRow {
  feature: string;
  leadRabbit: BadgeCellData;
  otherTools: BadgeCellData;
  manualSearch: BadgeCellData;
}

const comparisonRows: ComparisonRow[] = [
  {
    feature: "Alert Speed",
    leadRabbit: {
      badge: "Fast",
      subtext: "",
      tone: "success",
    },
    otherTools: {
      badge: "Periodic",
      subtext: "",
      tone: "warning",
    },
    manualSearch: {
      badge: "Very Slow",
      subtext: "Hours/Days late",
      tone: "danger",
    },
  },
  {
    feature: "Lead Coverage",
    leadRabbit: {
      badge: "100%",
      subtext: "All Opportunities",
      tone: "success",
    },
    otherTools: {
      badge: "Limited",
      subtext: "High Intent Only",
      tone: "warning",
    },
    manualSearch: {
      badge: "Missed",
      subtext: "Hard to find",
      tone: "danger",
    },
  },
  {
    feature: "Reply Quality",
    leadRabbit: {
      badge: "Authentic",
      subtext: "Writes like you",
      tone: "success",
    },
    otherTools: {
      badge: "Robotic",
      subtext: "AI Templates",
      tone: "warning",
    },
    manualSearch: {
      badge: "Manual",
      subtext: "Slow typing",
      tone: "danger",
    },
  },
  {
    feature: "Effort Required",
    leadRabbit: {
      badge: "Minimal",
      subtext: "Auto-Pilot",
      tone: "success",
    },
    otherTools: {
      badge: "High",
      subtext: "Complex Setup",
      tone: "warning",
    },
    manualSearch: {
      badge: "Exhausting",
      subtext: "2hrs/day",
      tone: "danger",
    },
  },
  {
    feature: "Monthly Cost",
    leadRabbit: {
      badge: "$19/mo",
      subtext: "",
      tone: "success",
    },
    otherTools: {
      badge: "$49 - $99/mo",
      subtext: "",
      tone: "warning",
    },
    manualSearch: {
      badge: "Costs your valuable time",
      subtext: "",
      tone: "danger",
    },
  },
];

const columns = [
  { key: "feature", label: "Feature", className: "font-medium" },
  {
    key: "leadRabbit",
    label: "LeadRabbit",
    className: "bg-primary/10 border-primary/30 font-semibold",
  },
  { key: "otherTools", label: "Other Tools", className: "" },
  { key: "manualSearch", label: "Manual Search", className: "" },
];

function getBadgeClasses(tone: Tone) {
  if (tone === "success") {
    return "bg-emerald-500/10 text-emerald-300 border border-emerald-500/40";
  }
  if (tone === "warning") {
    return "bg-amber-500/10 text-amber-300 border border-amber-500/40";
  }
  return "bg-red-500/10 text-red-300 border border-red-500/40";
}

function BadgeCell({ data }: { data: BadgeCellData }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span
        className={`badge-pill inline-flex items-center justify-center px-3 py-1 rounded-full text-[0.75rem] font-semibold ${getBadgeClasses(
          data.tone,
        )}`}
      >
        {data.badge}
      </span>
      {data.subtext && (
        <span className="text-xs text-muted-foreground">{data.subtext}</span>
      )}
    </div>
  );
}

export function ComparisonSection() {
  const col1Testimonials = testimonials;
  const col2Testimonials = [
    ...testimonials.slice(3),
    ...testimonials.slice(0, 3),
  ];
  const col3Testimonials = [
    ...testimonials.slice(6),
    ...testimonials.slice(0, 6),
  ];
  return (
    <section
      id="comparison"
      className="container mx-auto px-4 py-16 md:py-24 bg-background mt-12 md:mt-16"
    >
      <div className="mx-auto max-w-5xl space-y-10">
        <RevealOnScroll once delay={80} disableAnimation>
          <div className="text-center space-y-4">
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
              Why <span className="text-orange-500">LeadRabbit</span>?
            </h2>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              See why LeadRabbit is the perfect choice for smart founders.
            </p>
          </div>
        </RevealOnScroll>
        <RevealOnScroll once delay={140} disableAnimation>
          <div className="overflow-x-auto rounded-xl border-2 border-border">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-4 py-4 text-center ${col.className}`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparisonRows.slice(0, -1).map((row, i) => {
                  const isPriceRow = row.feature === "Monthly Cost";
                  return (
                    <tr
                      key={row.feature}
                      className={`border-b border-border/80 ${
                        i % 2 === 1 ? "bg-muted/20" : ""
                      }`}
                    >
                      <td className="px-4 py-3 font-medium text-foreground">
                        {row.feature}
                      </td>
                      {/* LeadRabbit column */}
                      <td
                        className={`px-4 py-3 text-center ${columns[1].className}`}
                      >
                        {isPriceRow ? (
                          <span className="text-lg font-semibold text-primary">
                            {row.leadRabbit.badge}
                          </span>
                        ) : (
                          <BadgeCell data={row.leadRabbit} />
                        )}
                      </td>
                      {/* Other Tools column */}
                      <td className="px-4 py-3 text-center">
                        {isPriceRow ? (
                          <span className="text-sm text-foreground">
                            {row.otherTools.badge}
                          </span>
                        ) : (
                          <BadgeCell data={row.otherTools} />
                        )}
                      </td>
                      {/* Manual Search column */}
                      <td className="px-4 py-3 text-center">
                        {isPriceRow ? (
                          <span className="text-sm text-muted-foreground">
                            {row.manualSearch.badge}
                          </span>
                        ) : (
                          <BadgeCell data={row.manualSearch} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </RevealOnScroll>

        {/* Testimonials - under comparison table */}
        <RevealOnScroll
          once
          delay={80}
          disableAnimation
          className="mt-44 md:mt-64"
        >
          <div
            id="testimonials"
            className="flex flex-col items-center justify-center max-w-[540px] mx-auto text-center mb-10"
          >
            <div className="mb-3 inline-flex items-center justify-center rounded-xl border border-[#E85D04] bg-[#E85D04]/10 px-6 py-1.5 text-sm font-medium tracking-wide text-[#F48C06]">
              Testimonials
            </div>
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
              What <span className="text-orange-500">People</span> Say
            </h2>
          </div>
          <div
            className="flex justify-center gap-6 [mask-image:linear-gradient(to_bottom,transparent,black_25%,black_75%,transparent)] max-h-[740px] overflow-hidden"
            aria-hidden
          >
            <TestimonialsColumn testimonials={col1Testimonials} duration={30} />
            <TestimonialsColumn
              testimonials={col2Testimonials}
              className="hidden md:block"
              duration={30}
            />
            <TestimonialsColumn
              testimonials={col3Testimonials}
              className="hidden lg:block"
              duration={30}
            />
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}
