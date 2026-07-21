"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import leadRabbitLogo from "@/app/20260207_115822.png";
import {
  CircleDollarSign,
  Search,
  Target,
  MessageSquare,
  Trash2,
} from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { usePublicAuth } from "@/components/PublicAuthProvider";
import valuableCommentQuestions from "@/app/Valuable comment (2).png";
import valuableCommentPipeline from "@/app/Valuable comment (1).png";
import valuableComment from "@/app/Valuable comment.png";

// Approximate header height (for manual scroll offset)
const HEADER_OFFSET = 100;

const painPoints = [
  {
    icon: CircleDollarSign,
    title: "Competitors Get There First",
    description:
      "By the time you find a relevant Reddit post, 5 competitors have already replied. The first helpful comment wins the customer.",
  },
  {
    icon: Search,
    title: "Manual Search Is Exhausting",
    description:
      "Spending 2-3 hours daily searching Reddit manually? That's 15+ hours per week you could spend building your product.",
  },
  {
    icon: Target,
    title: "Missing Perfect Opportunities",
    description:
      "High-intent buyers are asking for exactly what you offer right now. But you'll never see those posts in time.",
  },
  {
    icon: MessageSquare,
    title: "Low-Quality AI Replies",
    description:
      "Redditors can spot marketing from miles away. You need to genuinely help, not just sell.",
  },
  {
    icon: Trash2,
    title: "Drowning in Noise & Spam",
    description:
      "You waste hours reading 100 irrelevant posts just to find 1 good lead. You can't scale a business on manual luck.",
  },
];

export function ProblemsSection({
  useOlderCta = false,
  freeMode = false,
}: {
  useOlderCta?: boolean;
  freeMode?: boolean;
}) {
  const { isLoggedIn } = usePublicAuth();
  const pathname = usePathname();

  // Handle navigation click with proper scrolling (same technique as hamburger nav)
  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    hash: string,
  ) => {
    // If we're already on the home page, handle scroll manually
    if (pathname === "/") {
      e.preventDefault();
      const element = document.querySelector(hash);
      if (element) {
        const rectBefore = element.getBoundingClientRect().top;
        // Compute target position manually instead of relying on scrollIntoView
        const targetTop =
          rectBefore +
          (typeof window !== "undefined" ? window.scrollY : 0) -
          HEADER_OFFSET;

        if (typeof window !== "undefined") {
          window.scrollTo({
            top: Math.max(0, targetTop),
            behavior: "smooth",
          });
        }
        // Update URL without triggering navigation
        window.history.pushState(null, "", hash);
      }
    }
    // If we're on a different page, let Next.js handle navigation
  };

  return (
    <section
      id="problems"
      className="container mx-auto px-4 pt-0 pb-16 md:pb-24 mt-0"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        {/* Big gradient stat: 5 million to 15 million / posts analysed */}
        <RevealOnScroll
          once
          delay={40}
          disableAnimation
          className="w-full mb-20 md:mb-24"
        >
          <div className="w-full flex flex-col items-center justify-center text-center">
            <span className="inline-flex flex-wrap items-baseline justify-center gap-x-2 sm:gap-x-3 gap-y-1">
              <span
                className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight tabular-nums"
                style={{
                  backgroundImage:
                    "linear-gradient(135deg, #fb923c 0%, #f97316 25%, #ea580c 50%, #f59e0b 75%, #d97706 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                }}
              >
                20 million
              </span>
            </span>
            <span className="mt-1 text-xl sm:text-2xl text-muted-foreground font-medium">
              posts analysed
            </span>
          </div>
        </RevealOnScroll>
        <RevealOnScroll once delay={40} disableAnimation>
          <div
            className="w-full"
            style={{
              height: "1px",
              backgroundImage:
                "linear-gradient(90deg, transparent, rgb(156, 163, 175), transparent)",
            }}
            aria-hidden
          />
        </RevealOnScroll>

        <RevealOnScroll once delay={100} disableAnimation>
          <div className="mt-40 md:mt-52 space-y-16">
            {/* Section: Reddit marketing heading */}
            <div className="text-center space-y-4">
              <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
                The easiest way to get customers?
                <br />
                <span className="text-orange-500">Reddit marketing.</span>
              </h2>
            </div>

            {/* Separate section: feature stats strip directly under Reddit marketing */}
            <div className="w-full">
              <div
                className="w-full rounded-2xl border-t-2 border-l-2 border-r border-b border-orange-500/80 bg-background backdrop-blur-sm shadow-sm overflow-hidden"
                style={{
                  backgroundImage:
                    "linear-gradient(105deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 30%, transparent 55%)",
                }}
              >
                <main className="flex flex-col sm:flex-row items-stretch">
                  {/* Column 1: Reddit logo + 2B+ Monthly Visits */}
                  <div className="flex-1 flex items-center justify-center gap-3 py-6 md:py-8 px-6 min-w-0">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-orange-500/15 border border-orange-500/60">
                      <Image
                        src="/Reddit_Logo.png"
                        alt="Reddit"
                        width={32}
                        height={32}
                        className="h-8 w-8 object-contain"
                      />
                    </div>
                    <div className="flex flex-col">
                      <div className="text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight">
                        <span className="text-white">2</span>
                        <span className="text-orange-400">B+</span>
                      </div>
                      <div className="text-[0.7rem] sm:text-xs md:text-sm text-muted-foreground mt-1 font-medium tracking-[0.18em] uppercase">
                        Monthly visits
                      </div>
                    </div>
                  </div>

                  {/* Divider */}
                  <div
                    aria-hidden
                    className="hidden sm:block shrink-0 self-center bg-orange-500/50 w-[2px] h-1/2 sm:min-h-[48px]"
                  />

                  {/* Column 2: 100K+ Active Communities */}
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-6 md:py-8 px-6 min-w-0">
                    <div className="text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight">
                      <span className="text-white">100</span>
                      <span className="text-orange-400">K+</span>
                    </div>
                    <div className="text-[0.7rem] sm:text-xs md:text-sm text-muted-foreground mt-1 font-medium tracking-[0.18em] uppercase">
                      Active communities
                    </div>
                  </div>

                  {/* Divider */}
                  <div
                    aria-hidden
                    className="hidden sm:block shrink-0 self-center bg-orange-500/50 w-[2px] h-1/2 sm:min-h-[48px]"
                  />

                  {/* Column 3: 52M+ Daily Active Users */}
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-6 md:py-8 px-6 min-w-0">
                    <div className="text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight">
                      <span className="text-white">52</span>
                      <span className="text-orange-400">M+</span>
                    </div>
                    <div className="text-[0.7rem] sm:text-xs md:text-sm text-muted-foreground mt-1 font-medium tracking-[0.18em] uppercase">
                      Daily active users
                    </div>
                  </div>
                </main>
              </div>
            </div>

            {/* Cards section under Reddit stats (with image area in each card) */}
            <div className="grid gap-6 grid-cols-1 md:grid-cols-3">
              {[
                {
                  title: "People are already talking about their problems",
                  body: "Reddit has millions of users sharing pain points and asking for help. Your potential customers are already there.",
                  image: valuableCommentQuestions,
                },
                {
                  title: "It’s training the next generation of AI",
                  body: "Reddit content fuels tools like ChatGPT and search. Being present means your brand is part of the conversation.",
                  image: valuableCommentPipeline,
                },
                {
                  title: "Authentic conversations drive conversions",
                  body: "Helpful, honest comments win more trust than ads. The right reply at the right time can close the deal.",
                  image: valuableComment,
                },
              ].map((card, index) => (
                <div
                  key={`${card.title}-${index}`}
                  className="flex flex-col rounded-2xl border border-orange-500/40 bg-[#111111] overflow-hidden shadow-md"
                >
                  {/* Image area placeholder */}
                  <div className="relative w-full aspect-[16/9] bg-zinc-900/80 flex items-center justify-center">
                    {card.image ? (
                      <Image
                        src={card.image}
                        alt={card.title}
                        fill
                        className="object-cover"
                        sizes="(min-width: 1024px) 320px, 100vw"
                        priority={false}
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground uppercase tracking-[0.18em]">
                        Add card image here
                      </span>
                    )}
                  </div>
                  <div className="p-5 md:p-6 flex-1 flex flex-col">
                    <h3 className="text-base md:text-lg font-semibold text-foreground mb-2">
                      {card.title}
                    </h3>
                    <p className="text-sm md:text-[0.95rem] text-muted-foreground leading-relaxed">
                      {card.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Section: competitors heading + copy */}
            <div className="text-center space-y-4 mt-40 md:mt-52">
              <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
                <span className="text-orange-500">But</span> winning{" "}
                <span className="text-orange-500">customers</span> is{" "}
                <span className="text-orange-500">hard</span>
              </h2>
              <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
                <span className="relative inline-block">
                  <span
                    className="absolute inset-x-0 bottom-0 h-2 bg-orange-500 rounded-full"
                    style={{
                      transformOrigin: "left center",
                      animation: "highlightDraw 800ms ease-out forwards",
                    }}
                    aria-hidden
                  />
                  <span className="relative z-10 text-black dark:text-white">
                    Every minute you&apos;re not on Reddit
                  </span>
                </span>
                , someone else is winning deals that should be yours.
              </p>
            </div>
          </div>
        </RevealOnScroll>
        <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-6">
          {painPoints.slice(0, 3).map((point) => {
            const Icon = point.icon;
            return (
              <RevealOnScroll
                key={point.title}
                delay={160}
                className="sm:col-span-1 lg:col-span-2 h-full"
                disableAnimation
              >
                <Card className="h-full border-2 hover:shadow-lg transition-all duration-300 bg-card hover:border-primary/30">
                  <CardContent className="p-6">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-destructive/10">
                      <Icon className="h-5 w-5 text-destructive" />
                    </div>
                    <h3 className="font-medium text-lg mb-2 text-foreground">
                      {point.title}
                    </h3>
                    <p className="text-muted-foreground text-sm leading-relaxed">
                      {point.description}
                    </p>
                  </CardContent>
                </Card>
              </RevealOnScroll>
            );
          })}
          {painPoints.slice(3, 5).map((point, idx) => {
            const Icon = point.icon;
            return (
              <RevealOnScroll
                key={point.title}
                delay={220 + idx * 80}
                className={`sm:col-span-1 lg:col-span-3 h-full ${
                  idx === 1 ? "lg:col-start-4" : ""
                }`}
                disableAnimation
              >
                <Card className="h-full border-2 hover:shadow-lg transition-all duration-300 bg-card hover:border-primary/30">
                  <CardContent className="p-6">
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-destructive/10">
                      <Icon className="h-5 w-5 text-destructive" />
                    </div>
                    <h3 className="font-medium text-lg mb-2 text-foreground">
                      {point.title}
                    </h3>
                    <p className="text-muted-foreground text-sm leading-relaxed">
                      {point.description}
                    </p>
                  </CardContent>
                </Card>
              </RevealOnScroll>
            );
          })}
        </div>
        <RevealOnScroll once delay={320} disableAnimation>
          <div className="relative group h-full">
            {/* Outer glow behind the card (on hover) - diagonal */}
            <div
              className="absolute -inset-0.5 bg-gradient-to-br from-white/5 to-orange-500/20 rounded-3xl opacity-0 group-hover:opacity-100 transition duration-700 blur-md pointer-events-none"
              aria-hidden
            />
            <div className="relative h-full bg-[#111111] border border-white/10 rounded-3xl p-8 md:p-10 overflow-hidden shadow-2xl text-center">
              {/* 1. Deep ambient wash (base warmth) - diagonal bottom-left to top-right */}
              <div
                className="absolute -bottom-10 -left-10 w-[140%] h-[140%] bg-gradient-to-tr from-orange-950/50 via-orange-950/20 to-transparent opacity-80 pointer-events-none"
                aria-hidden
              />
              {/* 2. Hot core (bright orange corner) */}
              <div
                className="absolute -bottom-[60px] -left-[60px] w-[300px] h-[300px] bg-orange-600/40 blur-[100px] rounded-full pointer-events-none mix-blend-screen"
                aria-hidden
              />
              {/* 3. The spread (lighter orange spreading up) */}
              <div
                className="absolute bottom-0 left-0 w-[400px] h-[400px] bg-orange-500/10 blur-[80px] rounded-full pointer-events-none"
                aria-hidden
              />
              {/* 4. Top highlight */}
              <div
                className="absolute -top-20 -right-20 w-64 h-64 bg-white/5 blur-[80px] rounded-full pointer-events-none"
                aria-hidden
              />
              <div className="relative z-10">
                <Image
                  src={leadRabbitLogo}
                  alt="LeadRabbit logo"
                  width={56}
                  height={56}
                  className="mx-auto mb-4 h-14 w-14"
                  priority
                />
                <h3 className="text-2xl font-medium tracking-tight text-foreground mb-3">
                  Don't worry. That's why LeadRabbit is here
                </h3>
                <p className="mx-auto max-w-2xl text-base text-muted-foreground leading-relaxed mb-6">
                  Our 24/7 AI monitoring delivers fresh Reddit leads to your
                  inbox within minutes. While competitors are still searching,
                  you&apos;re already winning customers.
                </p>
                <div className="flex justify-center">
                  {useOlderCta ? (
                    <Link
                      href={
                        freeMode && isLoggedIn
                          ? "/dashboard"
                          : "/login?redirectTo=/onboarding/step-1"
                      }
                    >
                      <Button
                        size="lg"
                        className="bg-white text-black hover:bg-gray-100 dark:bg-white dark:text-black dark:hover:bg-gray-200 transition-all px-8 py-6 text-lg"
                      >
                        {freeMode ? "Get leads for free" : "Get Started"}
                      </Button>
                    </Link>
                  ) : (
                    <Link
                      href="/#pricing"
                      onClick={(e) => handleNavClick(e, "#pricing")}
                    >
                      <Button
                        size="lg"
                        className="bg-white text-black hover:bg-gray-100 dark:bg-white dark:text-black dark:hover:bg-gray-200 transition-all px-8 py-6 text-lg"
                      >
                        Claim Your Spot
                      </Button>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </RevealOnScroll>

      </div>
      <style jsx>{`
        @keyframes highlightDraw {
          from {
            transform: scaleX(0);
            opacity: 0;
          }
          to {
            transform: scaleX(1);
            opacity: 1;
          }
        }
      `}</style>
    </section>
  );
}
