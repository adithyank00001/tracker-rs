"use client";

import type { ReactNode } from "react";
import type { SetupIssue } from "@/lib/setup-health";
import { SetupReminderBanner } from "@/components/dashboard/SetupReminderBanner";
import { usePathname } from "next/navigation";

type Props = {
  children: ReactNode;
  setupIssues: SetupIssue[];
};

export function DashboardShell({ children, setupIssues }: Props) {
  const pathname = usePathname();
  const isDashboardRoot = pathname === "/dashboard";

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div
        className={
          isDashboardRoot
            ? "flex-1 overflow-hidden"
            : "flex-1 overflow-y-auto p-4 md:p-6"
        }
      >
        <div
          className={
            isDashboardRoot
              ? "flex h-full flex-col"
              : "mx-auto flex h-full max-w-6xl flex-col"
          }
        >
          <SetupReminderBanner issues={setupIssues} />
          <div className={isDashboardRoot ? "flex-1 min-h-0" : "flex-1"}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
