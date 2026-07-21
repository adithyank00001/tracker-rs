"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import Link from "next/link";
import { LeadDetail } from "@/components/dashboard/LeadDetail";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export default function LeadDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string | undefined;

  useEffect(() => {
    if (!id) {
      router.replace("/dashboard");
    }
  }, [id, router]);

  if (!id) {
    return null;
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="border-b p-4 shrink-0">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Back to feed
          </Link>
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <LeadDetail leadId={id} />
      </div>
    </div>
  );
}
