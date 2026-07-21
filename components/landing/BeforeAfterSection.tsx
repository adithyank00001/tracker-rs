import Image from "next/image";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { CircleCheck, CircleX } from "lucide-react";

export function BeforeAfterSection() {
  return (
    <section
      id="before-after"
      className="container mx-auto px-4 py-16 md:py-24 bg-background mt-20 md:mt-28"
    >
      <div className="mx-auto max-w-5xl">
        <RevealOnScroll once delay={80} disableAnimation>
          <div className="flex flex-col md:flex-row items-start gap-10 md:gap-12">
            <div className="md:w-1/2 space-y-4">
              <h2 className="text-2xl sm:text-3xl font-medium tracking-tight text-foreground text-center">
                <span className="mr-2" aria-hidden="true">
                  😔
                </span>
                Without <span className="text-orange-500">LeadRabbit</span>
              </h2>
              <div className="flex items-center justify-center gap-2 text-base sm:text-lg font-semibold text-red-500">
                <CircleX className="h-6 w-6" aria-hidden="true" />
                <span>3-4 hrs / day + expensive tool</span>
              </div>
              <Image
                src="/Copy of 20.svg"
                alt="Without LeadRabbit"
                width={640}
                height={360}
                className="w-full h-auto rounded-xl shadow-md"
              />
            </div>

            {/* Separator */}
            <div className="flex flex-col items-center self-stretch">
              {/* Mobile: horizontal separator */}
              <div
                className="md:hidden w-24 h-px my-2"
                aria-hidden
                style={{
                  backgroundImage:
                    "linear-gradient(90deg, transparent, rgba(249,115,22,0.7), transparent)",
                }}
              />
              {/* Desktop: vertical separator */}
              <div
                className="hidden md:block w-px h-full"
                aria-hidden
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, transparent, rgba(249,115,22,0.7), transparent)",
                }}
              />
            </div>

            <div className="md:w-1/2 space-y-4">
              <h2 className="text-2xl sm:text-3xl font-medium tracking-tight text-foreground text-center">
                <span className="mr-2" aria-hidden="true">
                  😍
                </span>
                With <span className="text-orange-500">LeadRabbit</span>
              </h2>
              <div className="flex items-center justify-center gap-2 text-base sm:text-lg font-semibold text-green-500">
                <CircleCheck className="h-6 w-6" aria-hidden="true" />
                <span className="text-left leading-snug">
                  <span className="block sm:inline">
                    20 minutes / day<span className="sm:hidden"> +</span>
                    <span className="hidden sm:inline"> + </span>
                  </span>
                  <span className="block sm:inline">
                    leads delivered to your inbox
                  </span>
                </span>
              </div>
              <Image
                src="/Copy of Copy of 20.svg"
                alt="With LeadRabbit"
                width={640}
                height={360}
                className="w-full h-auto rounded-xl shadow-md"
              />
            </div>
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}
