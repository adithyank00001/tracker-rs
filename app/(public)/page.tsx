import type { Metadata } from "next";
import Script from "next/script";
import { HeroSection } from "@/components/landing/HeroSection";
import { ProblemsSection } from "@/components/landing/ProblemsSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { BeforeAfterSection } from "@/components/landing/BeforeAfterSection";
import { FromFounderSection } from "@/components/landing/FromFounderSection";
import { ComparisonSection } from "@/components/landing/ComparisonSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { FAQSection } from "@/components/landing/FAQSection";
import { CTASection } from "@/components/landing/CTASection";
import { useOlderCta, isFreeMode } from "@/lib/billing-mode";

export const metadata: Metadata = {
  title: "get customers from reddit in days not weeks",
  description:
    "Monitor specific keywords across millions of Reddit discussions. Get fast alerts when people are looking for your solution. Start your 3-day free trial today.",
  alternates: {
    canonical: "/",
  },
};

export default function LandingPage() {
  const useOlderCtaMode = useOlderCta();
  const freeMode = isFreeMode();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "LeadRabbit",
    url: "https://tryleadrabbit.com",
    description:
      "Monitor specific keywords across millions of Reddit discussions. Get fast alerts when people are looking for your solution. Start your 3-day free trial today.",
  };

  return (
    <>
      <Script
        id="landing-schema"
        type="application/ld+json"
        strategy="afterInteractive"
      >
        {JSON.stringify(jsonLd)}
      </Script>
      <HeroSection useOlderCta={useOlderCtaMode} freeMode={freeMode} />
      <ProblemsSection useOlderCta={useOlderCtaMode} freeMode={freeMode} />
      <HowItWorksSection freeMode={freeMode} />
      <FeaturesSection />
      <BeforeAfterSection />
      <ComparisonSection />
      {!freeMode && <PricingSection mode="subs" />}
      <FAQSection />
      <FromFounderSection />
      <CTASection useOlderCta={useOlderCtaMode} freeMode={freeMode} />
    </>
  );
}
