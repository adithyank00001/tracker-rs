"use client";

import Link from "next/link";
import Image from "next/image";
import {
  Home,
  Settings,
  LogOut,
  Bell,
  MessageSquare,
  MessageCircle,
  Building2,
  User as UserIcon,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { TrialCountdownBanner } from "@/components/dashboard/TrialCountdownBanner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { User } from "@supabase/supabase-js";

interface SidebarNavProps {
  pathname: string;
  user: User | null;
  onSignOut: () => void;
  /** When set, show trial countdown (free users only). */
  trialBanner?: { trialEndsAt: string } | null;
}

/**
 * Shared nav links and footer (theme, user, sign out) used by Sidebar and mobile Sheet.
 */
export function SidebarNav({
  pathname,
  user,
  onSignOut,
  trialBanner,
}: SidebarNavProps) {
  const isActive = (path: string) => pathname === path;

  return (
    <>
      <div className="p-4 flex-1 flex flex-col min-h-0">
        <Link href="/dashboard" className="block mb-4 shrink-0">
          <Image
            src="/logo/leadrabbit-header.png"
            alt="LeadRabbit"
            width={180}
            height={44}
            className="h-11 w-auto object-contain ml-1"
            priority
          />
        </Link>
        <nav className="mt-4">
          <ul className="space-y-2">
            <li>
              <Link
                href="/dashboard"
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                  isActive("/dashboard")
                    ? "bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
              >
                <Home className="h-4 w-4" />
                Home
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard/competitor-mentions"
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                  isActive("/dashboard/competitor-mentions")
                    ? "bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
              >
                <Building2 className="h-4 w-4" />
                Competitors
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard/settings"
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                  isActive("/dashboard/settings")
                    ? "bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
              >
                <Settings className="h-4 w-4" />
                Scraper Settings
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard/settings/notifications"
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                  isActive("/dashboard/settings/notifications")
                    ? "bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
              >
                <Bell className="h-4 w-4" />
                Notifications
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard/settings/reply-intelligence"
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                  isActive("/dashboard/settings/reply-intelligence")
                    ? "bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                Reply Intelligence
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard/talk-to-founder"
                className={`flex items-center gap-2 px-3 py-2 rounded-md transition-colors ${
                  isActive("/dashboard/talk-to-founder")
                    ? "bg-gradient-to-b from-[#E85D04] to-[#F48C06] text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-accent"
                }`}
              >
                <MessageCircle className="h-4 w-4 text-emerald-500" />
                Talk to Founder
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      {trialBanner && (
        <div className="px-4 pb-4 shrink-0">
          <TrialCountdownBanner
            trialEndsAt={trialBanner.trialEndsAt}
            variant="sidebar"
          />
        </div>
      )}

      <div className="p-4 border-t border-border">
        <div className="flex items-center gap-2 mb-3">
          <ThemeToggle />
        </div>
        {user?.email && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="mb-3 w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground group focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                title="Account options"
              >
                <p className="text-xs text-muted-foreground mb-0.5 group-hover:text-foreground">
                  Logged in as
                </p>
                <div className="flex items-center justify-between gap-1">
                  <p
                    className="text-sm font-medium text-card-foreground truncate"
                    title={user.email}
                  >
                    {user.email}
                  </p>
                  <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="min-w-56">
              <DropdownMenuItem asChild>
                <Link href="/dashboard/profile" className="flex items-center gap-2 cursor-pointer">
                  <UserIcon className="h-4 w-4" />
                  Profile
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={onSignOut}
          className="w-full flex items-center gap-2"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>
    </>
  );
}
