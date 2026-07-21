"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { createClient } from "@/utils/supabase/client";

const getStartedClassName =
  "rounded-xl font-medium transition-all flex items-center justify-center gap-2 bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-[0px_2px_10.1px_0px_#E85D0433] hover:shadow-[0px_2px_10.1px_0px_#E85D0444] relative overflow-hidden z-10 before:absolute before:inset-0 before:bg-gradient-to-b before:from-[#D35400] before:to-[#E67E22] before:opacity-0 hover:before:opacity-100 before:transition-opacity before:duration-200 before:z-0 text-sm py-2 px-4";

// Approximate header height (for manual scroll offset)
const HEADER_OFFSET = 100;

export function Header({
  hidePricing = false,
  freeMode = false,
}: {
  hidePricing?: boolean;
  freeMode?: boolean;
}) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const supabase = useMemo(() => createClient(), []);
  const pathname = usePathname();

  useEffect(() => {
    async function fetchUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setIsLoggedIn(!!user);
    }

    fetchUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsLoggedIn(!!session?.user);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase]);

  const ctaHref = isLoggedIn ? "/dashboard" : "/login?redirectTo=/dashboard";
  const ctaLabel = isLoggedIn ? "Dashboard" : freeMode ? "Get leads for free" : "Get started";

  // Handle navigation click with proper scrolling
  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    hash: string,
  ) => {
    // Close dropdown on mobile
    setIsDropdownOpen(false);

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
    // The useEffect below will handle scrolling after navigation
  };

  return (
    <header className="relative z-50 px-4 pt-4 md:px-6 md:pt-5">
      <div
        className="mx-auto flex h-14 md:h-16 items-center justify-between rounded-2xl border border-border/60 bg-background/80 px-4 md:px-6 shadow-lg shadow-black/5 dark:shadow-black/20 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70 max-w-7xl w-full"
        style={{
          boxShadow:
            "0 4px 24px -4px rgba(0,0,0,0.08), 0 8px 32px -8px rgba(0,0,0,0.06), 0 0 0 1px rgba(255,255,255,0.03) inset",
        }}
      >
        <Link href="/" className="flex items-center gap-2">
          <Image
            src="/logo/leadrabbit-header.png"
            alt="LeadRabbit"
            width={180}
            height={44}
            className="h-9 md:h-11 w-auto object-contain"
            priority
          />
        </Link>

        {/* Desktop nav: visible on lg and up */}
        <nav className="hidden lg:flex items-center gap-1 md:gap-2">
          <Link
            href="/#how-it-works"
            onClick={(e) => handleNavClick(e, "#how-it-works")}
          >
            <Button variant="ghost" className="rounded-xl text-sm">
              How it works
            </Button>
          </Link>
          <Link
            href="/#features"
            onClick={(e) => handleNavClick(e, "#features")}
          >
            <Button variant="ghost" className="rounded-xl text-sm">
              Features
            </Button>
          </Link>
          <Link
            href="/#testimonials"
            onClick={(e) => handleNavClick(e, "#testimonials")}
          >
            <Button variant="ghost" className="rounded-xl text-sm">
              Testimonials
            </Button>
          </Link>
          {!hidePricing && (
            <Link
              href="/#pricing"
              onClick={(e) => handleNavClick(e, "#pricing")}
            >
              <Button variant="ghost" className="rounded-xl text-sm">
                Pricing
              </Button>
            </Link>
          )}
          <Link href="/#faq" onClick={(e) => handleNavClick(e, "#faq")}>
            <Button variant="ghost" className="rounded-xl text-sm">
              FAQ
            </Button>
          </Link>
          <Link href="/contact">
            <Button variant="ghost" className="rounded-xl text-sm">
              Contact
            </Button>
          </Link>
          <Link
            href={ctaHref}
            className={`${getStartedClassName} ml-1 md:ml-2 text-[16px] py-[7px] px-[22px]`}
          >
            <span className="relative z-10">{ctaLabel}</span>
          </Link>
        </nav>

        {/* Mobile & tablet: hamburger opens dropdown */}
        <DropdownMenu open={isDropdownOpen} onOpenChange={setIsDropdownOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden rounded-xl"
              aria-label="Open menu"
            >
              <Menu className="h-6 w-6" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={8}
            className="min-w-[12rem] rounded-xl"
            onCloseAutoFocus={(e) => {
              // Prevent Radix from restoring focus to the trigger button.
              // On mobile this can scroll the page back toward the header/hero.
              e.preventDefault();
            }}
          >
            <DropdownMenuItem asChild>
              <Link
                href="/#how-it-works"
                onClick={(e) => handleNavClick(e, "#how-it-works")}
                className="cursor-pointer rounded-lg"
              >
                How it works
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                href="/#features"
                onClick={(e) => handleNavClick(e, "#features")}
                className="cursor-pointer rounded-lg"
              >
                Features
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                href="/#testimonials"
                onClick={(e) => handleNavClick(e, "#testimonials")}
                className="cursor-pointer rounded-lg"
              >
                Testimonials
              </Link>
            </DropdownMenuItem>
            {!hidePricing && (
              <DropdownMenuItem asChild>
                <Link
                  href="/#pricing"
                  onClick={(e) => handleNavClick(e, "#pricing")}
                  className="cursor-pointer rounded-lg"
                >
                  Pricing
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link
                href="/#faq"
                onClick={(e) => handleNavClick(e, "#faq")}
                className="cursor-pointer rounded-lg"
              >
                FAQ
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/contact" className="cursor-pointer rounded-lg">
                Contact
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                href={ctaHref}
                className="cursor-pointer rounded-lg bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white focus:bg-[#D35400] focus:text-white justify-center font-medium py-2"
              >
                {ctaLabel}
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
