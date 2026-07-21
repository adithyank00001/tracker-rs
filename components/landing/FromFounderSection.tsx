"use client";

import { useState } from "react";
import Image from "next/image";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { User } from "lucide-react";

// Founder photo in public folder (spaces encoded so the image loads)
const FOUNDER_IMAGE = encodeURI("/WhatsApp Image 2026-02-14 at 11.24.19 AM.jpeg");

// Replace with your profile URLs (or use # until you add them)
const FOUNDER_SOCIAL = {
  x: "https://x.com/Adithyank_nair",
  linkedin: "https://www.linkedin.com/in/adithyan-k/",
  whatsapp: "https://wa.me/918891993882?text=hey",
};

export function FromFounderSection() {
  const [imageError, setImageError] = useState(false);
  const showPlaceholder = imageError;

  return (
    <section
      id="from-founder"
      className="container mx-auto px-4 py-16 md:py-24 bg-background"
    >
      <div className="mx-auto max-w-5xl">
        <RevealOnScroll once delay={80} disableAnimation>
          <div className="flex flex-col md:flex-row items-center gap-10 md:gap-12">
            {/* Left: founder image - full width on mobile so it doesn't collapse, then centered */}
            <div className="w-full md:w-[min(32%,220px)] shrink-0 flex flex-col items-center md:items-stretch">
              <div className="aspect-[3/4] w-full max-w-[180px] md:max-w-none rounded-2xl border-4 border-orange-500 bg-muted/50 overflow-hidden shadow-md relative">
                {showPlaceholder ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground p-6 text-center">
                    <User className="h-16 w-16 opacity-50" aria-hidden />
                    <span className="text-sm font-medium">Founder photo</span>
                    <span className="text-xs opacity-70">
                      Add your image to the public folder
                    </span>
                  </div>
                ) : (
                  <Image
                    src={FOUNDER_IMAGE}
                    alt="LeadRabbit founder"
                    fill
                    className="object-cover object-top"
                    onError={() => setImageError(true)}
                    sizes="(max-width: 768px) 180px, 220px"
                    unoptimized
                  />
                )}
              </div>
            </div>

            {/* Right: tag, title, quote */}
            <div className="flex-1 flex flex-col justify-center min-w-0">
              <span className="inline-flex w-fit items-center rounded-full border border-orange-500/60 bg-orange-500/10 px-3 py-1 text-xs font-medium text-orange-200 mb-4">
                From Founder
              </span>
              <div className="text-base sm:text-lg text-muted-foreground leading-relaxed border-l-4 border-orange-500 pl-5 pr-2 py-1 space-y-4">
                <p className="font-semibold text-foreground">
                  Hey, I&apos;m the founder of LeadRabbit.
                </p>
                <p>
                  Like you, I knew my customers were on Reddit, but finding them
                  meant spending hours scrolling every day. It was exhausting. I
                  realized I was too busy searching for leads to actually build
                  my business.
                </p>
                <p>
                  So, I built LeadRabbit to automate the hunt. It filters through
                  the noise and delivers high-quality leads, so you can focus on
                  closing deals instead of finding them.
                </p>
                <p className="font-semibold text-foreground">
                  Stop scrolling. Start closing.
                </p>
              </div>
              {/* Founder social links: X, LinkedIn, WhatsApp */}
              <div className="flex items-center gap-3 mt-6">
                <a
                  href={FOUNDER_SOCIAL.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded-md hover:bg-muted/50"
                  aria-label="Founder on X (Twitter)"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </a>
                <a
                  href={FOUNDER_SOCIAL.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-[#0A66C2] transition-colors p-1.5 rounded-md hover:bg-muted/50"
                  aria-label="Founder on LinkedIn"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                </a>
                <a
                  href={FOUNDER_SOCIAL.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-[#25D366] transition-colors p-1.5 rounded-md hover:bg-muted/50"
                  aria-label="Contact founder on WhatsApp"
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </RevealOnScroll>
      </div>
    </section>
  );
}
