"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";

const faqs = [
  {
    question: "What if it doesn't work for my niche?",
    answer:
      "Then I don't want you wasting time or money. That's why we start with a 3-day free trial—if you don't see relevant opportunities during that time, you can simply cancel and not continue with a paid plan.",
  },
  {
    question: "Will this get my Reddit account banned?",
    answer:
      "No. LeadRabbit is not an auto-posting spam bot. We monitor Reddit anonymously on our servers. Our AI writes a complete reply draft for you, but it never posts automatically. You simply review the draft, copy it, and post it yourself. You keep full control, and to Reddit, it looks 100% human—because it is.",
  },
  {
    question: "Why is this a Lifetime Deal? Is there a catch?",
    answer:
      'The only "catch" is that we are in Public Beta. You are getting a massive discount (saving ~$350/year) in exchange for being an early adopter. Once we hit our user cap and roll out v1.0, this lifetime offer will disappear for new customers and we will switch to monthly pricing—but your lifetime deal will stay with you forever.',
  },
  {
    question: "How is LeadRabbit faster than competitors?",
    answer:
      "Most competitors rely on slow, periodic database updates to save on server costs. We prioritize speed. LeadRabbit runs high-frequency scans 24/7, ensuring alerts land in your inbox within minutes of a post going live. This tight window is designed to give you the 'First Mover Advantage' so you can reply before the comment section gets crowded.",
  },
  {
    question: "Won't I get banned for promoting my product on Reddit?",
    answer:
      "Not if you do it right! Our AI reply generator helps you craft authentic, helpful responses that provide genuine value. The key is being helpful FIRST, promotional second. We guide you on best practices to stay in good standing with Reddit communities.",
  },
  {
    question: 'What does "100% lead coverage" mean?',
    answer:
      'Most competitors only show you "high-intent" leads (people ready to buy NOW). But what about people researching solutions? Early-stage buyers? Casual browsers who might buy in 3 months? We capture ALL of these. More leads = more opportunities = more customers.',
  },
  {
    question: "How does the AI style matching work?",
    answer:
      "Feed LeadRabbit examples of your writing (tweets, emails, previous Reddit comments), and our AI learns your unique voice, tone, and style. It then generates replies that sound authentically like YOU, not a generic bot. This dramatically improves engagement and trust.",
  },
  {
    question: "Do I need technical skills to use LeadRabbit?",
    answer:
      "Absolutely not! Just enter your website URL and we handle everything else. No coding, no complex setup, no keyword research. If you can check email, you can use LeadRabbit.",
  },
  {
    question: "What's included in the 3-day free trial?",
    answer:
      "Full access to all features of your chosen plan. No credit card required. Cancel anytime. We're confident you'll see the value immediately when hot leads start hitting your inbox.",
  },
  {
    question: "Can I upgrade or downgrade my plan?",
    answer:
      "Yes! Change plans anytime. Upgrades take effect immediately. Downgrades apply at your next billing cycle. No hassle, no penalties.",
  },
  {
    question: "How many leads will I get?",
    answer:
      "This depends entirely on your niche and Reddit activity. Founders typically see 10-50 opportunities per week, with some active niches generating even more.",
  },
];

export function FAQSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section
      id="faq"
      className="container mx-auto px-4 py-16 md:py-24 bg-background mt-12 md:mt-16"
    >
      <div className="mx-auto max-w-4xl space-y-8">
        <RevealOnScroll once delay={80}>
          <div className="text-center space-y-4">
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
              <span className="text-orange-500">F</span>requently{" "}
              <span className="text-orange-500">A</span>sked{" "}
              <span className="text-orange-500">Q</span>uestions
            </h2>
          </div>
        </RevealOnScroll>
        <div className="space-y-4">
          {faqs
            .filter((faq) =>
              faq.question !== "What if it doesn't work for my niche?" &&
              faq.question !== "Why is this a Lifetime Deal? Is there a catch?" &&
              faq.question !== "What's included in the 3-day free trial?" &&
              faq.question !== "Can I upgrade or downgrade my plan?"
            )
            .map((faq, index) => (
            <RevealOnScroll key={index} delay={120 + index * 60}>
              <div
                className="group relative cursor-pointer transition-all duration-300 hover:-translate-y-0.5"
                onClick={() => setOpenIndex(openIndex === index ? null : index)}
              >
                <div className="relative overflow-hidden rounded-xl bg-[#0f0f10] border border-white/10 p-6 flex flex-col">
                  {/* Gradient blob effects */}
                  <div
                    className="absolute w-64 h-64 rounded-full opacity-30 blur-[80px] pointer-events-none transition-all duration-500 group-hover:opacity-50 -top-16 -right-16"
                    style={{ backgroundColor: "#f97316" }}
                  />
                  <div
                    className="absolute w-40 h-40 rounded-full opacity-10 blur-[60px] pointer-events-none mix-blend-screen bottom-0 left-0"
                    style={{ backgroundColor: "#f97316" }}
                  />
                  <div className="relative z-10">
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="font-medium text-lg text-white pr-2">
                        {faq.question}
                      </h3>
                      <Plus
                        className={`h-5 w-5 shrink-0 text-gray-400 transition-transform duration-300 hover:text-white ${
                          openIndex === index ? "rotate-45" : ""
                        }`}
                      />
                    </div>
                    <div
                      className="grid transition-[grid-template-rows] duration-300 ease-out"
                      style={{
                        gridTemplateRows: openIndex === index ? "1fr" : "0fr",
                      }}
                    >
                      <div className="overflow-hidden min-h-0">
                        <p className="text-gray-300 leading-relaxed pt-3">
                          {faq.answer}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </RevealOnScroll>
          ))}
        </div>
      </div>
    </section>
  );
}
