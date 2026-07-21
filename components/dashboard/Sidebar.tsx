"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { SidebarNav } from "@/components/dashboard/SidebarNav";
import { cn } from "@/lib/utils";
import type { User } from "@supabase/supabase-js";

interface SidebarProps {
  className?: string;
  /** When provided, parent controls user and sign-out (e.g. for layout client). */
  user?: User | null;
  onSignOut?: () => void;
  /** When set, show trial countdown in sidebar (free users only). */
  trialBanner?: { trialEndsAt: string } | null;
}

/**
 * Sidebar Component
 * Navigation component for dashboard pages. On md+ screens shown inline; on mobile use Sheet in layout.
 */
export function Sidebar({
  className,
  user: userProp,
  onSignOut: onSignOutProp,
  trialBanner,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [internalUser, setInternalUser] = useState<User | null>(null);
  const supabase = useMemo(() => createClient(), []);

  const user = userProp !== undefined ? userProp : internalUser;

  useEffect(() => {
    if (userProp !== undefined) return;

    async function fetchUser() {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      setInternalUser(currentUser);
    }

    fetchUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setInternalUser(session?.user ?? null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, userProp]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  const onSignOut = onSignOutProp ?? handleSignOut;

  return (
    <aside
      className={cn(
        "w-64 shrink-0 bg-card border-r border-border flex flex-col",
        className
      )}
    >
      <SidebarNav
        pathname={pathname}
        user={user}
        onSignOut={onSignOut}
        trialBanner={trialBanner}
      />
    </aside>
  );
}
