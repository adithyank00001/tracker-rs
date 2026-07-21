import { GradientCard } from "@/components/GradientCard";
import type { CardData } from "@/types";
import {
  Zap,
  Target,
  MessageSquare,
  Brain,
  Clock,
  Bookmark,
} from "lucide-react";
import { RevealOnScroll } from "@/components/RevealOnScroll";

const featureRows: CardData[] = [
  {
    icon: Zap,
    title: "Fast Alerts",
    features: [
      {
        text: "Get notified fast when a relevant post goes live. Be the first to reply, every single time. Speed wins deals.",
      },
    ],
    blobColor: "#f97316",
    blobPositionClass: "-bottom-16 -left-16",
  },
  {
    icon: Target,
    title: "100% Lead Coverage",
    features: [
      {
        text: 'Unlike competitors who only show "high-intent" leads, we deliver ALL relevant opportunities. Catch early-stage buyers before they become urgent prospects.',
      },
    ],
    blobColor: "#f97316",
    blobPositionClass: "-bottom-16 right-0",
  },
  {
    icon: MessageSquare,
    title: "AI That Writes Like YOU",
    features: [
      {
        text: "Generate high-converting replies that match your unique voice and style. No robotic responses. Just authentic, helpful comments that drive conversions.",
      },
    ],
    blobColor: "#f97316",
    blobPositionClass: "bottom-0 -left-12",
  },
  {
    icon: Brain,
    title: "AI-Powered Scoring",
    features: [
      {
        text: "Every post is automatically scored 0-100 based on how well it matches your product. Instantly see which opportunities are worth your time.",
      },
    ],
    blobColor: "#f97316",
    blobPositionClass: "-bottom-16 left-1/4",
  },
  {
    icon: Clock,
    title: "24/7 Active Monitoring",
    features: [
      {
        text: "Catch new Reddit posts within minutes of being published. Never miss a fresh opportunity while it's still hot.",
      },
    ],
    blobColor: "#f97316",
    blobPositionClass: "bottom-0 right-0",
  },
  {
    icon: Bookmark,
    title: "Save & Organize",
    features: [
      {
        text: "Bookmark posts and keep track of your best opportunities. Build your lead pipeline and follow up when the timing is right.",
      },
    ],
    blobColor: "#f97316",
    blobPositionClass: "-bottom-12 -right-12",
  },
];

export function FeaturesSection() {
  return (
    <section
      id="features"
      className="container mx-auto px-5 sm:px-6 md:px-8 py-16 md:py-24 bg-muted/60 dark:bg-muted/30 mt-12 md:mt-16 rounded-2xl border border-orange-500/50"
    >
      <div className="mx-auto max-w-6xl space-y-12">
        <RevealOnScroll once delay={80} disableAnimation>
          <div className="text-center space-y-4">
            <div className="inline-flex items-center justify-center rounded-xl border border-[#E85D04] bg-[#E85D04]/10 px-6 py-1.5 text-sm font-medium tracking-wide text-[#F48C06]">
              Features
            </div>
            <h2 className="text-3xl font-medium tracking-tight sm:text-4xl md:text-5xl text-foreground">
              All You Need to Get{" "}
              <span className="text-orange-500">Customers</span> from Reddit
            </h2>
            <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
              Everything you need to dominate Reddit lead generation. Nothing
              you don&apos;t.
            </p>
          </div>
        </RevealOnScroll>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 place-items-stretch">
          {featureRows.map((data, index) => (
            <RevealOnScroll
              key={data.title}
              delay={140 + index * 80}
              disableAnimation
            >
              <GradientCard data={data} />
            </RevealOnScroll>
          ))}
        </div>
      </div>
    </section>
  );
}
