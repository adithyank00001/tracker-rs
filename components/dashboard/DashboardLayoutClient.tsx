"use client";

import {
  useEffect,
  useState,
  useMemo,
  createContext,
  useContext,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import Image from "next/image";
import { Menu } from "lucide-react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { SidebarNav } from "@/components/dashboard/SidebarNav";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { BugReportFab } from "@/components/dashboard/BugReportFab";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { SetupIssue } from "@/lib/setup-health";
import type { User } from "@supabase/supabase-js";

interface DashboardLayoutClientProps {
  setupIssues: SetupIssue[];
  /** When set, show trial countdown banner (free users only). */
  trialBanner: { trialEndsAt: string } | null;
  /** Whether the current user is allowed to view leads (trial/subscription gating). */
  canViewLeads: boolean;
  /** Why leads are locked when canViewLeads is false (trial vs subscription). */
  lockedReason: "trial" | "subscription" | null;
  children: React.ReactNode;
}

type LeadsAccessContextValue = {
  canViewLeads: boolean;
  lockedReason: "trial" | "subscription" | null;
};

const LeadsAccessContext = createContext<LeadsAccessContextValue | undefined>(
  undefined,
);

export function useLeadsAccess(): LeadsAccessContextValue {
  const ctx = useContext(LeadsAccessContext);
  if (!ctx) {
    throw new Error("useLeadsAccess must be used within DashboardLayoutClient");
  }
  return ctx;
}

/**
 * Client wrapper for dashboard layout: mobile header + Sheet (drawer), desktop Sidebar.
 * Keeps server layout for auth/redirect; this only handles responsive sidebar UI.
 */
export function DashboardLayoutClient({
  setupIssues,
  trialBanner,
  canViewLeads,
  lockedReason,
  children,
}: DashboardLayoutClientProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    async function fetchUser() {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      setUser(currentUser);
    }
    fetchUser();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  // Close sheet when route changes (e.g. after nav link click)
  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="dashboard-theme flex flex-col md:flex-row h-screen overflow-hidden bg-background">
      {/* Mobile header: hamburger only on small screens */}
      <header className="md:hidden shrink-0 flex items-center gap-2 border-b border-border bg-card px-4 py-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSheetOpen(true)}
          aria-label="Open menu"
          className="touch-manipulation"
        >
          <Menu className="h-5 w-5" />
        </Button>
        <Image
          src="/logo/leadrabbit-header.png"
          alt="LeadRabbit"
          width={175}
          height={40}
          className="h-10 w-auto object-contain ml-2"
          priority
        />
      </header>

      {/* Desktop sidebar: hidden on mobile */}
      <div className="hidden md:flex shrink-0">
        <Sidebar
          user={user}
          onSignOut={handleSignOut}
          trialBanner={trialBanner}
        />
      </div>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
        <LeadsAccessContext.Provider value={{ canViewLeads, lockedReason }}>
          <DashboardShell setupIssues={setupIssues}>{children}</DashboardShell>
        </LeadsAccessContext.Provider>
        <BugReportFab />
      </div>

      {/* Mobile nav drawer */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="left"
          className="w-[min(theme(spacing.80),85vw)] p-0 flex flex-col"
        >
          <div className="flex flex-col h-full bg-card">
            <SidebarNav
              pathname={pathname}
              user={user}
              onSignOut={handleSignOut}
              trialBanner={trialBanner}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
