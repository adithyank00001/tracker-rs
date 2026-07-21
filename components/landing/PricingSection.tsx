"use client";

import Link from "next/link";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { usePublicAuth } from "@/components/PublicAuthProvider";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ArrowRight, Check } from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { cn } from "@/lib/utils";
import { getPlanFeatureStrings, PLAN_LIMITS_CONFIG } from "@/lib/plan-limits";

const SHOW_LTD_SOCIAL_PROOF_BADGE = true;

// Build feature strings from central config
const starterFeatures = getPlanFeatureStrings("starter");
const growthFeatures = getPlanFeatureStrings("growth");
const proFeatures = getPlanFeatureStrings("pro");

const plans = [
  {
    planId: "starter" as const,
    name: "Starter",
    price: "$15",
    priceYearly: "$12",
    period: "/ month",
    periodYearly: "/ month",
    description: "Perfect for solopreneurs testing Reddit lead gen",
    features: [
      "Unlimited leads",
      starterFeatures.keywords,
      starterFeatures.subreddits,
      "24/7 live monitoring",
      "Daily new leads opportunities",
      "Competitor mentions",
      "AI intent scoring",
      "Daily SEO opportunities",
      starterFeatures.aiReplies,
    ],
    popular: false,
  },
  {
    planId: "growth" as const,
    name: "Growth",
    price: "$20",
    priceYearly: "$16",
    period: "/ month",
    periodYearly: "/ month",
    description: "For founders serious about Reddit growth",
    features: [
      "Unlimited leads",
      growthFeatures.keywords,
      growthFeatures.subreddits,
      "24/7 live monitoring",
      "Daily new leads opportunities",
      "Competitor mentions",
      "AI intent scoring",
      "Daily SEO opportunities",
      growthFeatures.aiReplies,
    ],
    popular: true,
  },
  {
    planId: "pro" as const,
    name: "Pro",
    price: "$30",
    priceYearly: "$24",
    period: "/ month",
    periodYearly: "/ month",
    description: "For agencies & teams managing multiple brands",
    features: [
      "Unlimited leads",
      proFeatures.keywords,
      proFeatures.subreddits,
      "24/7 live monitoring",
      "Daily new leads opportunities",
      "Competitor mentions",
      "AI intent scoring",
      "Daily SEO opportunities",
      proFeatures.aiReplies,
    ],
    popular: false,
  },
];

type PricingMode = "ltd" | "subs";

function PricingSectionContent({ mode }: { mode: PricingMode }) {
  const searchParams = useSearchParams();
  const { isLoggedIn } = usePublicAuth();
  const isSubs = mode === "subs";
  const [billingInterval, setBillingInterval] = useState<"monthly" | "yearly">(
    "monthly",
  );
  const showPopularBadge = false;
  const useOldGrowthStyling = false;

  return (
    <section
      id="pricing"
      className="mx-auto max-w-6xl space-y-12 mt-24 md:mt-32 px-5 sm:px-6 md:px-8"
    >
      <RevealOnScroll once delay={80} disableAnimation>
        <div className="text-center space-y-4">
          {isSubs ? (
            <>
              <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
                Pick the <span className="text-orange-500">plan</span> that
                matches your <span className="text-orange-500">MRR</span> goals
              </h2>
              <div className="mx-auto max-w-2xl text-lg text-muted-foreground mb-12 space-y-1">
                <p className="font-semibold text-orange-300 underline decoration-orange-400/80 decoration-2 underline-offset-2">
                  No credit card. Cancel anytime. Just results.
                </p>
              </div>
            </>
          ) : (
            <>
              <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
                Pay Once, Generate{" "}
                <span className="text-orange-500">Leads Forever</span>
              </h2>
              <div className="mx-auto max-w-2xl text-lg text-muted-foreground mb-12 space-y-1">
                <p>Secure full access for a one-time payment.</p>
                <p className="font-semibold text-orange-300 underline decoration-orange-400/80 decoration-2 underline-offset-2">
                  No monthly subscriptions, ever.
                </p>
              </div>
            </>
          )}
        </div>
      </RevealOnScroll>

      {/* Subscription 3-card grid (shown when mode=subs) */}
      {isSubs && (
        <>
          {/* Monthly / Yearly toggle - pill style, extra margin so "Most Popular" badge does not overlap */}
          <div className="flex flex-wrap items-center justify-center gap-3 mb-14">
            <div
              className="inline-flex rounded-lg border border-input bg-muted/50 p-1"
              role="group"
              aria-label="Billing interval"
            >
              <button
                type="button"
                onClick={() => setBillingInterval("monthly")}
                className={cn(
                  "px-5 py-2 text-sm font-medium rounded-md transition-all",
                  billingInterval === "monthly"
                    ? "bg-orange-500/20 text-orange-500 shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/80",
                )}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingInterval("yearly")}
                className={cn(
                  "px-5 py-2 text-sm font-medium rounded-md transition-all",
                  billingInterval === "yearly"
                    ? "bg-orange-500/20 text-orange-500 shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/80",
                )}
              >
                Yearly · Save 2 months
              </button>
            </div>
          </div>

          <div className="grid gap-8 md:grid-cols-3 place-items-stretch">
            {plans.map((plan, index) => {
              const isPopularStyled = plan.popular && useOldGrowthStyling;
              const mobileOrderClass =
                plan.planId === "growth"
                  ? "order-2 md:order-none"
                  : plan.planId === "starter"
                  ? "order-3 md:order-none"
                  : "";

              return (
                <RevealOnScroll
                  key={plan.name}
                  delay={140 + index * 100}
                  className={cn(
                    isPopularStyled ? "group relative w-full h-full" : "",
                    mobileOrderClass,
                  )}
                  disableAnimation
                >
                  <Card
                    className={`flex flex-col h-full border-2 w-full relative transition-all duration-300 ${
                      isPopularStyled
                        ? "border-orange-500 shadow-lg scale-105 md:scale-110 bg-[#0f0f10] overflow-visible hover:shadow-xl"
                        : "bg-card border-border hover:border-border/80 hover:shadow-lg"
                    }`}
                  >
                    {plan.popular && showPopularBadge && (
                      <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9999] pointer-events-none">
                        <span className="bg-orange-500 text-white px-4 py-1.5 rounded-full text-sm font-semibold shadow-lg whitespace-nowrap inline-block">
                          Most Popular
                        </span>
                      </div>
                    )}
                    {plan.popular && showPopularBadge && (
                      <>
                        <div className="absolute inset-0 overflow-hidden rounded-lg pointer-events-none">
                          <div
                            className="absolute w-64 h-64 rounded-full opacity-30 blur-[80px] pointer-events-none transition-all duration-500 group-hover:opacity-50 -bottom-16 -left-16"
                            style={{ backgroundColor: "#f97316" }}
                          />
                          <div
                            className="absolute w-40 h-40 rounded-full opacity-10 blur-[60px] pointer-events-none mix-blend-screen transition-opacity duration-500 top-0 right-0"
                            style={{ backgroundColor: "#f97316" }}
                          />
                        </div>
                      </>
                    )}
                    <CardHeader
                      className={`text-center pb-4 ${isPopularStyled ? "relative z-10" : ""}`}
                    >
                      <CardTitle
                        className={`text-2xl mb-2 ${isPopularStyled ? "text-white" : "text-foreground"}`}
                      >
                        {plan.name}
                      </CardTitle>
                      <div className="flex items-baseline justify-center gap-1 mt-4">
                        <span
                          className={`text-5xl font-bold ${isPopularStyled ? "text-white" : "text-foreground"}`}
                        >
                          {billingInterval === "yearly"
                            ? plan.priceYearly
                            : plan.price}
                        </span>
                        <span
                          className={`text-lg ${isPopularStyled ? "text-gray-300" : "text-muted-foreground"}`}
                        >
                          {billingInterval === "yearly"
                            ? plan.periodYearly
                            : plan.period}
                        </span>
                      </div>
                      {billingInterval === "yearly" && (
                        <p
                          className={`mt-1 text-xs italic text-center ${isPopularStyled ? "text-gray-400" : "text-muted-foreground"}`}
                        >
                          Billed annually
                        </p>
                      )}
                      <CardDescription
                        className={`mt-3 text-base ${isPopularStyled ? "text-gray-300" : "text-muted-foreground"}`}
                      >
                        {plan.description}
                      </CardDescription>
                    </CardHeader>
                    <CardContent
                      className={`flex-1 space-y-4 ${isPopularStyled ? "relative z-10" : ""}`}
                    >
                      <div className="space-y-3">
                        {plan.features.map((feature) => (
                          <div key={feature} className="flex items-start gap-3">
                            <Check
                              className={`h-5 w-5 shrink-0 mt-0.5 ${isPopularStyled ? "text-orange-500" : "text-primary"}`}
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm leading-relaxed ${isPopularStyled ? "text-gray-300" : "text-foreground"}`}
                              >
                                {feature}
                              </span>
                              {feature === "Daily SEO opportunities" && (
                                <span className="inline-block bg-orange-500 text-white px-2.5 py-0.5 rounded-full text-[0.7rem] font-semibold shadow-lg whitespace-nowrap uppercase tracking-wide">
                                  New
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                    <CardFooter
                      className={`pt-6 ${isPopularStyled ? "relative z-10" : ""}`}
                    >
                      {isLoggedIn ? (
                        <StartSubscriptionButton
                          planId={plan.planId}
                          yearly={billingInterval === "yearly"}
                          variant={isPopularStyled ? "default" : "outline"}
                          className={`w-full ${isPopularStyled ? "" : "variant-outline"}`}
                        >
                          Keep finding leads
                        </StartSubscriptionButton>
                      ) : (
                        <Link
                          href="/login?redirectTo=/onboarding/step-1"
                          className="w-full"
                        >
                          <Button
                            className={`w-full ${isPopularStyled ? "" : "variant-outline"}`}
                            size="lg"
                            variant={isPopularStyled ? "default" : "outline"}
                          >
                            Start Free Trial
                          </Button>
                        </Link>
                      )}
                    </CardFooter>
                  </Card>
                </RevealOnScroll>
              );
            })}
          </div>
          <RevealOnScroll once delay={460} disableAnimation>
            <p className="text-center text-sm text-muted-foreground">
              All subscription plans include a 3-day free trial. No credit card
              required.
            </p>
          </RevealOnScroll>
        </>
      )}

      {/* LTD single card — hidden (keep markup for easy restore) */}
      {false && !isSubs && (
        <RevealOnScroll
          once
          delay={140}
          className="flex justify-center"
          disableAnimation
        >
          <div className="group relative w-full max-w-md mx-auto">
            <LtdPricingCard
              searchParams={searchParams}
              standalone
              badgeLabel="Lifetime License"
            />
          </div>
        </RevealOnScroll>
      )}

      {/* Lifetime pricing roadmap / milestones — hidden (keep markup for easy restore) */}
      <RevealOnScroll once delay={220} disableAnimation className="hidden">
        <div className="mt-20 max-w-3xl mx-auto rounded-3xl border border-orange-500/40 bg-[#070708] px-6 py-8 md:px-10 md:py-10 shadow-[0_0_40px_rgba(248,113,22,0.18)]">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
            <div className="text-xs font-semibold tracking-[0.22em] uppercase text-orange-300/90">
              Lifetime plan roadmap
            </div>
            {SHOW_LTD_SOCIAL_PROOF_BADGE && (
              <div className="inline-flex items-center justify-center rounded-full border border-orange-500/50 bg-white/5 px-4 py-1.5 text-xs sm:text-sm font-semibold tracking-wide text-white/90">
                {/* TODO: wire this to real count if needed */}
                <span className="text-orange-300 mr-1">10+</span>
                <span className="opacity-80">founders bought this plan</span>
              </div>
            )}
          </div>

          {/* Progress bar with milestones */}
          <div className="relative mt-4 h-28 sm:h-24">
            {/* Track + filled progress (like a slider) */}
            <div className="absolute inset-x-4 top-1/3 h-3 rounded-full bg-zinc-700/70 overflow-hidden">
              {/* Filled portion up to first tier ($29) */}
              <div className="absolute inset-y-0 left-0 w-[40%] bg-gradient-to-r from-orange-500 via-orange-400 to-orange-300" />
            </div>

            {/* Vertical markers + price labels overlaid on the bar */}
            <div className="absolute inset-x-4 top-6 grid grid-cols-4 text-sm sm:text-xs font-semibold text-white/80">
              {/* $19 first tier (dim) */}
              <div className="flex flex-col items-center">
                <div className="flex flex-col items-center">
                  <span className="h-8 w-px bg-zinc-600/80" />
                  <span className="mt-1 text-zinc-500/80 text-base">$19</span>
                </div>
                <span className="mt-1 uppercase tracking-[0.18em] text-zinc-500/70 text-center text-xs sm:text-[0.7rem]">
                  10 buyers
                </span>
              </div>

              {/* $29 current */}
              <div className="flex flex-col items-center">
                <div className="flex flex-col items-center">
                  <span className="h-8 w-px bg-green-400" />
                  <span className="mt-1 text-green-300 text-base">$29</span>
                </div>
                <span className="mt-1 uppercase tracking-[0.18em] text-zinc-300 text-center text-xs sm:text-[0.7rem]">
                  20 buyers
                </span>
              </div>

              {/* $49 next tier */}
              <div className="flex flex-col items-center">
                <div className="flex flex-col items-center">
                  <span className="h-8 w-px bg-red-700" />
                  <span className="mt-1 text-red-500 text-base">$49</span>
                </div>
                <span className="mt-1 uppercase tracking-[0.18em] text-zinc-300 text-center text-xs sm:text-[0.7rem]">
                  30 buyers
                </span>
              </div>

              {/* $69 next tier */}
              <div className="flex flex-col items-center">
                <div className="flex flex-col items-center">
                  <span className="h-8 w-px bg-red-700" />
                  <span className="mt-1 text-red-500 text-base">$69</span>
                </div>
                <span className="mt-1 uppercase tracking-[0.18em] text-zinc-300 text-center text-xs sm:text-[0.7rem]">
                  40 buyers
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8 text-center space-y-2">
            <h3 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
              Secure the Lowest Price - Before It&apos;s Gone
            </h3>
            <p className="text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto">
              The lifetime price increases as more people buy the lifetime deal.
              Early users lock in the lowest price forever. Join now before the
              next price tier unlocks.
            </p>
            <p className="text-xs sm:text-sm font-semibold text-orange-300 mt-1">
              Once it&apos;s gone, it never comes back.
            </p>
          </div>
        </div>
      </RevealOnScroll>

      {/* One-customer payback math (under LTD roadmap) — hidden (keep markup for easy restore) */}
      <RevealOnScroll once delay={260} disableAnimation className="hidden">
        <div className="mt-24 md:mt-32 w-full max-w-6xl mx-auto rounded-3xl border border-white/10 bg-zinc-900/60 px-6 py-8 md:px-10 md:py-10">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
            <div className="space-y-2">
              <h3 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-white mb-8 md:mb-10">
                Wondering if it&apos;s{" "}
                <span className="text-orange-500">worth</span> the $29?
                Let&apos;s just look at the math.
              </h3>
              <div className="inline-flex items-center rounded-full border border-green-400/30 bg-green-500/10 px-5 py-2 text-sm sm:text-base font-semibold text-green-200 mb-6">
                Even the worst case is profitable
              </div>
              <div className="flex items-center gap-2 text-sm sm:text-base text-zinc-300">
                <ArrowRight className="h-4 w-4 text-white shrink-0" />
                <p>
                  Your investment:{" "}
                  <span className="font-semibold text-white">$29 one-time</span>
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-green-400/30 bg-green-500/10 px-6 py-4 flex flex-col items-center justify-center text-center">
              <div className="text-base sm:text-lg font-extrabold uppercase tracking-[0.22em] text-green-200">
                ROI
              </div>
              <div className="mt-2 text-4xl sm:text-5xl font-extrabold text-green-200">
                245%
              </div>
            </div>
          </div>

          <div className="mt-8 grid gap-4 md:gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <div className="rounded-2xl border border-white/10 bg-black/30 p-5">
              <div className="text-xs font-semibold uppercase tracking-[0.22em] text-orange-300/90">
                Assume
              </div>
              <div className="mt-2 text-sm text-zinc-200 leading-relaxed">
                <div>
                  Your SaaS has an average{" "}
                  <span className="font-semibold text-white">Customer LTV</span>{" "}
                  of <span className="font-semibold text-white">$100</span>.
                </div>
                <div className="mt-2 text-xs text-zinc-400 leading-relaxed">
                  (the total revenue one user pays you before they eventually
                  cancel)
                </div>
              </div>
            </div>

            <div className="hidden md:flex items-center justify-center">
              <ArrowRight className="h-6 w-6 text-white/25" />
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-5">
              <div className="text-xs font-semibold uppercase tracking-[0.22em] text-orange-300/90">
                First customer
              </div>
              <div className="mt-3 grid gap-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">LTV</span>
                  <span className="font-semibold text-white">$100</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">Cost</span>
                  <span className="font-semibold text-white">$29</span>
                </div>
                <div className="h-px bg-white/10 my-1" />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">Profit</span>
                  <span className="font-semibold text-green-300">$71</span>
                </div>
              </div>
              <div className="mt-4 inline-flex items-center rounded-full border border-green-400/30 bg-green-500/10 px-3 py-1 text-[0.7rem] font-semibold text-green-200">
                Even the worst case is profitable
              </div>
            </div>

            <div className="hidden md:flex items-center justify-center">
              <ArrowRight className="h-6 w-6 text-white/25" />
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-5">
              <div className="text-xs font-semibold uppercase tracking-[0.22em] text-orange-300/90">
                From next customers
              </div>
              <div className="mt-3 grid gap-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">LTV</span>
                  <span className="font-semibold text-white">$100</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">One-time cost covered</span>
                  <span className="font-semibold text-white">$0</span>
                </div>
                <div className="h-px bg-white/10 my-1" />
                <div className="flex items-center justify-between text-sm">
                  <span className="text-zinc-300">Profit</span>
                  <span className="font-semibold text-green-300">$100</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <div className="text-sm sm:text-base text-zinc-200 leading-relaxed">
              One customer covers the cost. After that,{" "}
              <span className="font-semibold text-orange-500">
                every customer is 100% profit
              </span>{" "}
              while LeadRabbit hunts 24/7.
            </div>
          </div>
        </div>
      </RevealOnScroll>
    </section>
  );
}

export function PricingSection({ mode }: { mode: PricingMode }) {
  return (
    <Suspense
      fallback={
        <section
          id="pricing"
          className="mx-auto max-w-6xl space-y-12 mt-24 md:mt-32 px-5 sm:px-6 md:px-8"
        >
          <div className="text-center space-y-4">
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
              Pay Once, Generate{" "}
              <span className="text-orange-500">Leads Forever</span>
            </h2>
          </div>
        </section>
      }
    >
      <PricingSectionContent mode={mode} />
    </Suspense>
  );
}

function LtdPricingCard({
  searchParams,
  standalone = false,
  badgeLabel = "Fast selling",
}: {
  searchParams: ReturnType<typeof useSearchParams>;
  standalone?: boolean;
  badgeLabel?: string;
}) {
  return (
    <Card
      className={cn(
        "group flex flex-col h-full border-2 w-full relative transition-all duration-300 border-orange-500 shadow-lg bg-[#0f0f10] overflow-visible hover:shadow-xl",
        standalone && "scale-105 md:scale-110",
      )}
    >
      <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9999] pointer-events-none">
        <span className="bg-orange-500 text-white px-4 py-1.5 rounded-full text-sm font-semibold shadow-lg whitespace-nowrap inline-block">
          {badgeLabel}
        </span>
      </div>
      <div className="absolute inset-0 overflow-hidden rounded-lg pointer-events-none">
        <div
          className="absolute w-64 h-64 rounded-full opacity-30 blur-[80px] pointer-events-none transition-all duration-500 group-hover:opacity-50 -top-16 -left-16"
          style={{ backgroundColor: "#f97316" }}
        />
        <div
          className="absolute w-40 h-40 rounded-full opacity-10 blur-[60px] pointer-events-none mix-blend-screen transition-opacity duration-500 top-0 right-0"
          style={{ backgroundColor: "#f97316" }}
        />
      </div>
      <CardHeader className="text-center pb-4 relative z-10">
        <CardTitle className="text-2xl mb-2 text-white">
          LIFETIME DEAL
        </CardTitle>
        <div className="flex items-baseline justify-center gap-1 mt-4">
          <span className="text-5xl font-bold text-white">$199</span>
          <span className="text-lg text-gray-300">/ One-time</span>
        </div>
        <CardDescription className="mt-3 text-base text-gray-300">
          {plans[1].description}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 space-y-4 relative z-10">
        {/* Custom LTD feature layout */}
        <div className="space-y-5">
          {/* Everything in Growth */}
          <div className="rounded-lg border border-orange-500/60 bg-orange-500/10 px-4 py-3 flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-500/20 border border-orange-500/70">
              <Check className="h-4 w-4 text-orange-300" />
            </div>
            <span className="text-sm font-semibold tracking-wide text-orange-100 uppercase">
              Same features as Growth
            </span>
          </div>

          {/* Plus section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.22em] uppercase text-gray-300/80">
              <span className="inline-flex h-[1px] w-6 bg-gray-500/70" />
              Plus
            </div>

            <div className="space-y-3">
              {[
                `${PLAN_LIMITS_CONFIG.ltd.keywords} tracked keywords & ${PLAN_LIMITS_CONFIG.ltd.subreddits} tracked subreddits`,
                "All future features included",
                "24/7 personal support",
              ].map((item) => (
                <div key={item} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-md border border-gray-600/70 bg-black/40">
                    <span className="text-[0.65rem] text-gray-200">★</span>
                  </div>
                  <span className="text-sm leading-relaxed text-gray-200">
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
      <CardFooter className="pt-6 relative z-10 flex flex-col gap-2">
        <GetLifetimeAccessButton searchParams={searchParams} />
      </CardFooter>
    </Card>
  );
}

function StartSubscriptionButton({
  planId,
  yearly = false,
  variant,
  className,
  children,
}: {
  planId: "starter" | "growth" | "pro";
  yearly?: boolean;
  variant?: "default" | "outline";
  className?: string;
  children: React.ReactNode;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ensure loading state is reset when user comes back from checkout
  useEffect(() => {
    const handlePageShow = () => {
      setIsLoading(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setIsLoading(false);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", handlePageShow);
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pageshow", handlePageShow);
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );
      }
    };
  }, []);

  const handleCheckout = async () => {
    try {
      setError(null);
      setIsLoading(true);
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planId, yearly }),
      });
      const rawText = await response.text();
      if (!response.ok) {
        let message = "Failed to create checkout session.";
        try {
          const parsed = JSON.parse(rawText) as {
            error?: string;
            details?: string;
          };
          message = parsed.error ?? message;
          if (parsed.details) message += ` ${parsed.details}`;
        } catch {
          if (rawText) message += ` ${rawText}`;
        }
        setError(message);
        setIsLoading(false);
        return;
      }
      let data: { url?: string };
      try {
        data = JSON.parse(rawText) as { url?: string };
      } catch {
        setError("Invalid response from server.");
        setIsLoading(false);
        return;
      }
      if (!data.url) {
        setError(
          "No checkout URL returned. Please try again or contact support.",
        );
        setIsLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      console.error("Unexpected error during checkout:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full space-y-2">
      <Button
        className={`w-full disabled:opacity-60 disabled:cursor-not-allowed ${className ?? ""}`}
        size="lg"
        variant={variant}
        onClick={handleCheckout}
        disabled={isLoading}
      >
        {isLoading ? "Loading..." : children}
      </Button>
      {error && (
        <p className="text-sm text-destructive text-center" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function GetLifetimeAccessButton({
  searchParams,
}: {
  searchParams: ReturnType<typeof useSearchParams>;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoStarted, setAutoStarted] = useState(false);

  // Ensure loading state is reset when user comes back from checkout
  useEffect(() => {
    const handlePageShow = () => {
      setIsLoading(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setIsLoading(false);
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", handlePageShow);
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pageshow", handlePageShow);
        document.removeEventListener(
          "visibilitychange",
          handleVisibilityChange,
        );
      }
    };
  }, []);

  const handleCheckout = async () => {
    try {
      setError(null);
      setIsLoading(true);
      // Pay first (guest checkout): no login required. Dodo collects email; we create account after payment.
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const rawText = await response.text();
      if (!response.ok) {
        let message = "Failed to create checkout session.";
        try {
          const parsed = JSON.parse(rawText) as {
            error?: string;
            details?: string;
            dodoStatus?: number;
          };
          message = parsed.error ?? message;
          if (parsed.details && parsed.details !== message)
            message += ` ${parsed.details}`;
        } catch {
          if (rawText) message += ` ${rawText}`;
        }
        setError(message);
        setIsLoading(false);
        return;
      }
      let data: { url?: string };
      try {
        data = JSON.parse(rawText) as { url?: string };
      } catch {
        setError("Invalid response from server.");
        setIsLoading(false);
        return;
      }
      if (!data.url) {
        setError(
          "No checkout URL returned. Please try again or contact support.",
        );
        setIsLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      console.error("Unexpected error during checkout:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (searchParams.get("startCheckout") !== "1" || autoStarted || isLoading)
      return;
    setAutoStarted(true);
    void handleCheckout();
  }, [searchParams, autoStarted, isLoading]);

  return (
    <div className="w-full space-y-2">
      <Button
        className="w-full disabled:opacity-60 disabled:cursor-not-allowed"
        size="lg"
        variant="default"
        onClick={handleCheckout}
        disabled={isLoading}
      >
        {isLoading ? "Loading..." : "Get Lifetime Access"}
      </Button>
      {error && (
        <p className="text-sm text-destructive text-center" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
