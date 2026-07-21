"use client";

import Link from "next/link";
import { CreditCard } from "lucide-react";
import { BillingSettings } from "@/components/dashboard/settings/BillingSettings";
import { Button } from "@/components/ui/button";

export default function ProfileBillingPage() {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="border-b p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <CreditCard className="h-6 w-6" />
            <div>
              <h1 className="text-2xl font-bold">Billing</h1>
              <p className="text-sm text-muted-foreground mt-1">
                Manage your subscription and billing details
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/dashboard/profile">← Back to Profile</Link>
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-2xl mx-auto">
          <BillingSettings />
        </div>
      </div>
    </div>
  );
}
