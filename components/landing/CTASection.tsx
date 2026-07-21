"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { usePublicAuth } from "@/components/PublicAuthProvider";

function CheckoutButton({
  searchParams,
}: {
  searchParams: ReturnType<typeof useSearchParams>;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoStarted, setAutoStarted] = useState(false);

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
          const parsed = JSON.parse(rawText) as { error?: string; details?: string };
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
        setError("No checkout URL returned. Please try again or contact support.");
        setIsLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      console.error("Unexpected error during checkout:", err);
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setIsLoading(false);
    }
  };

  // Optional: if user was sent to login and returned with startCheckout=1, resume checkout.
  useEffect(() => {
    if (searchParams.get("startCheckout") !== "1" || autoStarted || isLoading) return;
    setAutoStarted(true);
    void handleCheckout();
  }, [searchParams, autoStarted, isLoading]);

  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-white text-black font-medium px-6 py-3.5 text-sm sm:text-base hover:bg-gray-100 active:scale-[0.98] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
        size="lg"
        variant="default"
        onClick={handleCheckout}
        disabled={isLoading}
      >
        {isLoading ? "Loading..." : "Find customers now"}
        {!isLoading && <ArrowRight className="h-4 w-4" />}
      </Button>
      {error && (
        <p className="text-sm text-destructive text-center max-w-md" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function CTASectionContent({
  useOlderCta = false,
  freeMode = false,
}: {
  useOlderCta?: boolean;
  freeMode?: boolean;
}) {
  const searchParams = useSearchParams();
  const { isLoggedIn } = usePublicAuth();

  return (
    <section className="container mx-auto px-4 py-16 md:py-24 mt-12 md:mt-16">
      <div className="mx-auto max-w-4xl">
        <RevealOnScroll once delay={80} disableAnimation>
          <div className="relative group h-full">
            {/* Outer glow behind the card (on hover) */}
            <div
              className="absolute -inset-0.5 bg-gradient-to-br from-white/5 to-orange-500/20 rounded-3xl opacity-0 group-hover:opacity-100 transition duration-700 blur-md pointer-events-none"
              aria-hidden
            />
            <div className="relative h-full bg-[#111111] border border-white/10 rounded-3xl p-8 md:p-10 overflow-hidden shadow-2xl text-center">
              {/* 1. Deep ambient wash */}
              <div
                className="absolute -bottom-10 -left-10 w-[140%] h-[140%] bg-gradient-to-tr from-orange-950/50 via-orange-950/20 to-transparent opacity-80 pointer-events-none"
                aria-hidden
              />
              {/* 2. Hot core (bright orange corner) */}
              <div
                className="absolute -bottom-[60px] -left-[60px] w-[300px] h-[300px] bg-orange-600/40 blur-[100px] rounded-full pointer-events-none mix-blend-screen"
                aria-hidden
              />
              {/* 3. The spread */}
              <div
                className="absolute bottom-0 left-0 w-[400px] h-[400px] bg-orange-500/10 blur-[80px] rounded-full pointer-events-none"
                aria-hidden
              />
              {/* 4. Top highlight */}
              <div
                className="absolute -top-20 -right-20 w-64 h-64 bg-white/5 blur-[80px] rounded-full pointer-events-none"
                aria-hidden
              />
              <div className="relative z-10 space-y-6">
                <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
                  Your Next Customer Is On Reddit Right Now
                </h2>
                <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
                  While you&apos;re reading this, someone is asking for exactly
                  what you offer. Don&apos;t let your competitors get there first.
                  Win that customer now.
                </p>
                <div className="flex flex-col items-center gap-4 pt-2">
                  {useOlderCta ? (
                    <>
                      <Link
                        href={freeMode && isLoggedIn ? "/dashboard" : "/login?redirectTo=/onboarding/step-1"}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-white text-black font-medium px-6 py-3.5 text-sm sm:text-base hover:bg-gray-100 active:scale-[0.98] transition-all"
                      >
                        {freeMode ? "Get leads for free" : "Find customers now"}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </>
                  ) : (
                    <>
                      <CheckoutButton searchParams={searchParams} />
                      <p className="text-base sm:text-lg text-white font-semibold tracking-tight">
                        ⚡ Only 10 spots left
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}

export function CTASection({
  useOlderCta = false,
  freeMode = false,
}: {
  useOlderCta?: boolean;
  freeMode?: boolean;
}) {
  return (
    <Suspense
      fallback={
        <section className="container mx-auto px-4 py-16 md:py-24 mt-12 md:mt-16">
          <div className="mx-auto max-w-4xl">
            <div className="flex justify-center pt-2">
              <Button
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-white text-black font-medium px-6 py-3.5 text-sm sm:text-base hover:bg-gray-100 active:scale-[0.98] transition-all"
                size="lg"
                disabled
              >
                Find customers now
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>
      }
    >
      <CTASectionContent useOlderCta={useOlderCta} freeMode={freeMode} />
    </Suspense>
  );
}
