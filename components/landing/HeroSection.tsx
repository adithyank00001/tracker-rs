"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Check, Globe } from "lucide-react";
import { Playfair_Display } from "next/font/google";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { saveOnboardingData } from "@/lib/onboarding-storage";
import { usePublicAuth } from "@/components/PublicAuthProvider";

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["400"],
  style: ["italic"],
});

// Approximate header height (for manual scroll offset)
const HEADER_OFFSET = 100;

function getDomainFromInput(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const withProtocol =
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`;
    const url = new URL(withProtocol);
    return url.hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

export function HeroSection({
  useOlderCta = false,
  freeMode = false,
}: {
  useOlderCta?: boolean;
  freeMode?: boolean;
}) {
  const [urlInput, setUrlInput] = useState("");
  const domain = useMemo(() => getDomainFromInput(urlInput), [urlInput]);
  const faviconUrl =
    urlInput.includes(".") && domain
      ? `https://www.google.com/s2/favicons?domain=${domain}&sz=32`
      : null;
  const pathname = usePathname();
  const router = useRouter();
  const { isLoggedIn } = usePublicAuth();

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
      id="hero"
      className="relative min-h-screen flex flex-col items-center justify-start overflow-hidden bg-background px-4 py-20 md:py-24"
    >
      <style>{`
        @keyframes heroFadeIn {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes glowFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes livePulse {
          0%, 100% { opacity: 1; box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.5); }
          50% { opacity: 0.9; box-shadow: 0 0 0 6px rgba(34, 197, 94, 0); }
        }
        .hero-live-dot {
          animation: livePulse 2s ease-in-out infinite;
        }
      `}</style>
      <div className="container mx-auto flex flex-col items-center text-center">
        {/* Hero badge: always show active monitoring status */}
        <aside className="mb-8 w-full max-w-full px-4 sm:px-0 flex items-center justify-center">
          <span className="w-fit inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-2 rounded-full border border-border/60 bg-card/80 px-4 py-2 text-xs sm:text-sm text-muted-foreground shadow-sm backdrop-blur-sm">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="hero-live-dot relative flex h-2 w-2 rounded-full bg-green-500"
                aria-hidden
              />
              <span className="font-medium text-foreground">Live</span>
            </span>
            <span className="text-muted-foreground/80">
              24/7 active Reddit monitoring
            </span>
          </span>
        </aside>

        {/* Headline */}
        <h1 className="text-4xl font-medium tracking-tight sm:text-5xl md:text-6xl lg:text-7xl max-w-5xl leading-tight mb-6 text-foreground text-center">
          <span className="sm:hidden block">
            <span className="inline-flex flex-wrap items-center justify-center gap-x-2">
              <span>Get customers from</span>
              <span className="inline-flex items-center">
                <Image
                  src="/Reddit_Logo.png"
                  alt="Reddit"
                  width={48}
                  height={48}
                  className="h-[0.6em] w-auto min-h-[20px] sm:min-h-[24px] md:min-h-[28px] lg:min-h-[32px]"
                />
                Reddit
              </span>
              <span>
                in{" "}
                <span className={`${playfair.className} italic text-[1.1em]`}>
                  days
                </span>{" "}
                not{" "}
                <span className={`${playfair.className} italic text-[1.1em]`}>
                  weeks
                </span>
              </span>
            </span>
          </span>
          <span className="hidden sm:block">
            <span className="inline-flex flex-wrap items-center justify-center gap-x-2">
              <span>Get customers from</span>
              <span className="inline-flex items-center">
                <Image
                  src="/Reddit_Logo.png"
                  alt="Reddit"
                  width={48}
                  height={48}
                  className="h-[0.6em] w-auto min-h-[20px] sm:min-h-[24px] md:min-h-[28px] lg:min-h-[32px]"
                />
                Reddit
              </span>
              <span>
                in{" "}
                <span className={`${playfair.className} italic text-[1.1em]`}>
                  days
                </span>{" "}
                not{" "}
                <span className={`${playfair.className} italic text-[1.1em]`}>
                  weeks
                </span>
              </span>
            </span>
          </span>
        </h1>

        <p className="mx-auto max-w-4xl text-base text-muted-foreground sm:text-lg md:text-xl leading-relaxed mb-10">
          Grow your MRR without hunting. LeadRabbit finds high-intent buyers
          24/7 and alerts you instantly—so you can focus on building products,
          not chasing customers.
        </p>

        {/* Pill: URL input + Find leads button (free + subs) */}
        {useOlderCta && (
          <>
            {/* Social proof: profile stack + "Trusted by 50+ founders" (above input); smaller on mobile, one line */}
            <div
              className="relative z-10 flex w-full max-w-xl items-center justify-center gap-2 sm:gap-4 mb-3"
              aria-label="Trusted by 50+ founders"
            >
              <div className="flex shrink-0">
                <Image
                  src="/founders-stack.png"
                  alt=""
                  width={220}
                  height={66}
                  className="h-[44px] w-[140px] sm:h-[66px] sm:w-[220px] object-contain object-left"
                  aria-hidden
                />
              </div>
              <p className="text-xs sm:text-sm md:text-base font-bold uppercase tracking-tight whitespace-nowrap">
                <span className="text-white">
                  Trusted by{" "}
                  <span className="text-[#F48C06]">50+ founders</span>
                </span>
              </p>
            </div>
            <form
              className="relative z-10 flex w-full max-w-xl items-center gap-2 rounded-full border border-border/60 bg-white/10 dark:bg-white/5 backdrop-blur-md px-2 py-1.5 mb-4 focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary/50 transition-shadow"
              onSubmit={(e) => {
                e.preventDefault();
                if (freeMode && isLoggedIn) {
                  router.push("/dashboard");
                  return;
                }
                const website = urlInput.trim();
                if (website) {
                  saveOnboardingData({ websiteUrl: website });
                }
                router.push("/login?redirectTo=/onboarding/step-1");
              }}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center text-muted-foreground">
                {faviconUrl ? (
                  <img
                    src={faviconUrl}
                    alt=""
                    className="h-5 w-5 rounded-sm object-contain"
                  />
                ) : (
                  <Globe className="h-5 w-5" />
                )}
              </span>
              <input
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="yourwebsite.com"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                className="flex-1 min-w-0 pl-0 pr-2 py-3 bg-transparent border-0 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0 rounded-full text-sm sm:text-base"
                aria-label="Enter your website (domain or full URL)"
                suppressHydrationWarning
              />
              <button
                type="submit"
                className="shrink-0 inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white font-medium px-5 py-3 text-sm sm:text-base hover:opacity-90 active:scale-[0.98] transition-all shadow-[0px_2px_10.1px_0px_#E85D0433]"
                suppressHydrationWarning
              >
                {freeMode ? "Get leads for free" : "Find customers"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
            {/* Single-line trust points just under input — hidden (remove wrapper to show again) */}
            <div className="hidden" aria-hidden>
              <div className="relative z-10 flex w-full max-w-5xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 mb-16 md:flex-nowrap md:gap-x-10 md:px-0">
                {[
                  "NO CARD REQUIRED",
                  "3-DAY FULL ACCESS TRIAL",
                  "FOR INDIE HACKERS & SOLO FOUNDERS",
                ].map((label) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-2 text-muted-foreground"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-muted-foreground/50 bg-muted-foreground/10">
                      <Check className="h-3 w-3 text-muted-foreground" />
                    </span>
                    <span className="whitespace-nowrap text-xs font-medium uppercase tracking-wide sm:text-sm">
                      {label}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </>
        )}

        {/* New Hero CTA (ltd only) */}
        {!useOlderCta && (
          <div className="flex flex-col items-center gap-4 mb-20">
            <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
              <Link
                href="/#pricing"
                onClick={(e) => handleNavClick(e, "#pricing")}
                className="group inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white font-medium px-6 py-3.5 text-sm sm:text-base hover:opacity-90 active:scale-[0.98] transition-all shadow-[0px_2px_10.1px_0px_#E85D0433] hover:shadow-[0px_4px_15px_0px_#E85D0444]"
              >
                Find customers
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/#demo-video"
                onClick={(e) => handleNavClick(e, "#demo-video")}
                className="group inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/5 backdrop-blur-sm text-foreground font-medium px-6 py-3.5 text-sm sm:text-base hover:bg-white/10 hover:border-white/30 active:scale-[0.98] transition-all"
              >
                Watch Demo
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
            <p className="text-base sm:text-lg text-white font-semibold tracking-tight">
              ⚡ Limited launch spots
            </p>
          </div>
        )}

        {/* Glow + dashboard preview (template-style hero image block) */}
        <div
          id="demo-video"
          className="w-full max-w-5xl relative pb-8 scroll-mt-24"
        >
          {/* Glow image: on mobile sits lower behind screenshot; on desktop unchanged. Fades in after hero. */}
          <div
            className="absolute left-1/2 w-[120%] pointer-events-none z-0 top-[-70%] md:top-[-82%] opacity-0 animate-[glowFadeIn_1s_ease-out_0.4s_forwards]"
            style={{ transform: "translateX(-50%)" }}
            aria-hidden
          >
            <Image
              src="https://i.postimg.cc/Ss6yShGy/glows.png"
              alt=""
              width={1200}
              height={400}
              className="w-full h-auto rotate-180"
              priority
              unoptimized
            />
          </div>
          <div
            className="relative z-10 w-full aspect-video max-w-5xl mx-auto rounded-lg shadow-2xl overflow-hidden bg-black"
            role="img"
            aria-label="Demo video temporarily unavailable"
          >
            {/* YouTube-style unavailable player */}
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center select-none">
              <p className="text-white text-lg sm:text-xl md:text-2xl font-medium tracking-tight">
                Video unavailable
              </p>
              <p className="mt-2 text-sm sm:text-base text-white/70">
                This video is temporarily not available.
              </p>
            </div>
            {/* Subtle bottom bar like a muted player chrome */}
            <div
              className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent pointer-events-none"
              aria-hidden
            />
          </div>
        </div>
      </div>
    </section>
  );
}
