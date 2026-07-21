"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Globe, MessageCircle, BellRing } from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { saveOnboardingData } from "@/lib/onboarding-storage";
import { usePublicAuth } from "@/components/PublicAuthProvider";

const steps = [
  {
    step: "1",
    icon: Globe,
    title: "Enter Your Website",
    description:
      "Our AI analyzes your product, identifies your ideal customers, and automatically generates the perfect keyword strategy.",
  },
  {
    step: "2",
    icon: BellRing,
    title: "Get qualified leads delivered",
    description:
      "Get automatically notified when highly-targeted leads appear. No digging, no filtering, no wasted time. Just qualified opportunities ready for you to engage with.",
  },
  {
    step: "3",
    icon: MessageCircle,
    title: "Start getting customers in days, not weeks",
    description:
      "Click, generate an AI reply that matches your writing style, and post. Be the helpful expert, build genuine relationships, and turn Reddit conversations into paying customers.",
  },
];

export function HowItWorksSection({ freeMode = false }: { freeMode?: boolean }) {
  const router = useRouter();
  const { isLoggedIn } = usePublicAuth();
  // 0 → line empty, 1 → line fully filled
  const [progress, setProgress] = useState(0);
  const [urlInput, setUrlInput] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleScroll = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight;

      const viewportMiddle = viewportHeight / 2;

      // If the middle of the screen is above the section, progress = 0
      if (viewportMiddle <= rect.top) {
        setProgress(0);
        return;
      }

      // If the middle of the screen is below the section, progress = 1
      if (viewportMiddle >= rect.bottom) {
        setProgress(1);
        return;
      }

      // Otherwise, map the middle-of-screen position along the section height
      // so the color-change "front" is always aligned with the viewport middle.
      const totalDistance = rect.height || 1;
      const raw = (viewportMiddle - rect.top) / totalDistance;
      const clamped = Math.min(Math.max(raw, 0), 1);
      setProgress(clamped);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, []);

  return (
    <section
      id="how-it-works"
      className="container mx-auto px-4 py-12 md:py-16 mt-0 md:mt-0"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <RevealOnScroll once delay={80} disableAnimation>
          <div className="text-center space-y-4">
            <div className="inline-flex items-center justify-center rounded-xl border border-[#E85D04] bg-[#E85D04]/10 px-6 py-1.5 text-sm font-medium tracking-wide text-[#F48C06]">
              How it works
            </div>
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
              Get <span className="text-orange-500">more customers</span>{" "}
              <br className="hidden sm:block" />
              in 3 simple steps
            </h2>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              No technical skills required. No complex setup. Just results.
            </p>
          </div>
        </RevealOnScroll>
        <div ref={containerRef} className="relative max-w-2xl mx-auto">
          {/* Base grey line connecting all steps */}
          <div
            className="pointer-events-none absolute left-6 top-0 bottom-0 w-px bg-gradient-to-b from-zinc-700 via-zinc-800 to-zinc-900"
            aria-hidden="true"
          />
          {/* Single colored progress line that grows downwards */}
          <div
            className="pointer-events-none absolute left-6 top-0 w-px rounded-full bg-gradient-to-b from-orange-500 via-orange-400 to-orange-300 transition-all duration-300 ease-linear"
            style={{ height: `${progress * 100}%` }}
            aria-hidden="true"
          />

          <div className="flex flex-col gap-8 md:gap-10">
            {steps.map((step, index) => {
              const Icon = step.icon;
              // Each step turns orange when the progress line passes roughly its middle
              const stepThreshold = (index + 0.5) / steps.length;
              const isActive = progress >= stepThreshold;

              return (
                <RevealOnScroll
                  key={step.step}
                  delay={120 + index * 100}
                  className="relative pl-16"
                  disableAnimation
                >
                  {/* Step dot on the line with number */}
                  <div className="absolute left-6 top-8 -translate-x-1/2 flex items-center justify-center">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold shadow-[0_0_0_4px_rgba(0,0,0,0.35)] transition-colors duration-500 ${
                        isActive
                          ? "bg-orange-500 text-white shadow-[0_0_0_4px_rgba(232,93,4,0.35)]"
                          : "bg-zinc-700 text-zinc-200 shadow-[0_0_0_4px_rgba(24,24,27,0.6)]"
                      }`}
                    >
                      {step.step}
                    </div>
                  </div>

                  <Card className="border-2 h-full hover:shadow-lg transition-all duration-300 bg-card">
                    <CardHeader className="space-y-3">
                      <div className="flex items-center gap-4">
                        <Icon
                          className={`h-6 w-6 transition-colors duration-500 ${
                            isActive ? "text-orange-400" : "text-zinc-500"
                          }`}
                        />
                      </div>
                      <CardTitle className="text-xl text-foreground">
                        {step.title}
                      </CardTitle>
                      <CardDescription className="text-base leading-relaxed mt-1.5 text-muted-foreground">
                        {step.description}
                      </CardDescription>

                      {/* Step 3: reply visual (customer win) */}
                      {step.step === "3" && (
                        <>
                          {/* Mobile view: image (6) */}
                          <div className="-mt-3 -mx-6 -mb-6 overflow-hidden rounded-b-lg h-32 md:h-40 block md:hidden">
                            <Image
                              src="/Hot%20leads%20found%20!%20(6).png"
                              alt="Example reply turning into a new customer"
                              width={1024}
                              height={258}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          {/* Desktop view: image (5) */}
                          <div className="-mt-3 -mx-6 -mb-6 overflow-hidden rounded-b-lg h-32 md:h-40 hidden md:block">
                            <Image
                              src="/Hot%20leads%20found%20!%20(5).png"
                              alt="Example reply turning into a new customer"
                              width={1024}
                              height={258}
                              className="w-full h-full object-contain"
                            />
                          </div>
                        </>
                      )}

                      {/* Step 2: notification visual */}
                      {step.step === "2" && (
                        <div className="mt-4 -mx-6 -mb-6 overflow-hidden rounded-b-lg h-32 md:h-30">
                          <Image
                            src="/Hot%20leads%20foun33d%20!.png"
                            alt="Hot leads found notification"
                            width={1024}
                            height={488}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}

                      {/* Special: first step shows the URL + Find leads form from the hero, in a compact version */}
                      {index === 0 && (
                        <form
                          className="mt-4 flex w-full max-w-md mx-auto items-center gap-2 rounded-full border border-border/60 bg-white/10 dark:bg-white/5 backdrop-blur-md px-2 py-1.5 focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary/50 transition-shadow"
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
                          <span className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center text-muted-foreground">
                            <Globe className="h-5 w-5" />
                          </span>
                          <input
                            type="text"
                            inputMode="url"
                            autoComplete="url"
                            placeholder="yourwebsite.com"
                            value={urlInput}
                            onChange={(e) => setUrlInput(e.target.value)}
                            className="flex-1 min-w-0 pl-0 pr-2 py-2 bg-transparent border-0 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0 rounded-full text-sm sm:text-base"
                            aria-label="Enter your website (domain or full URL)"
                            suppressHydrationWarning
                          />
                          <button
                            type="submit"
                            suppressHydrationWarning
                            className="shrink-0 inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white font-medium px-4 py-2 text-xs sm:text-sm hover:opacity-90 active:scale-[0.98] transition-all shadow-[0px_2px_10.1px_0px_#E85D0433]"
                          >
                            {freeMode ? "Get leads for free" : "Find leads"}
                          </button>
                        </form>
                      )}
                    </CardHeader>
                  </Card>
                </RevealOnScroll>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
